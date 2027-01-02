#!/usr/bin/env python3
"""Rebuild the public, read-only typology map site.

Sources of truth:
  data/map.json  — patterns, threads, eras, confidence labels
  about.md       — approved About text (do not overwrite)

Writes index.html, styles.css, app.js, fonts/, og-v2.png (and language variants), favicon.svg,
generated/boot-<lang>.js, generated/detail-<lang>.json, and (by default) preview.png.
Does not publish or deploy. data/map.json is read only and is never rewritten.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import http.server
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

from radial import BOOKS as RING_BOOKS, build_radial
import glassart
import og_card
import aboutpage
import i18n
import patternpages
import seo
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DATA_PATH = ROOT / "data" / "map.json"
ABOUT_PATH = ROOT / "about.md"
FONTS_DIR = ROOT / "fonts"

# GoatCounter site code (the subdomain in https://<code>.goatcounter.com).
# This is the only line that needs to change if the account code ever changes.
GOATCOUNTER_CODE = "christinallscriptures"

GF = Path("/usr/share/fonts/truetype/sand-box/google")
FONT_FRAUNCES = GF / "Fraunces" / "Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf"
FONT_FRAUNCES_IT = GF / "Fraunces" / "Fraunces-Italic-VariableFont_SOFT,WONK,opsz,wght.ttf"
FONT_GEIST = GF / "Geist" / "Geist-VariableFont_wght.ttf"

# Stained-glass palette (flat jewel tones on a deep aubergine-black ground)
BG = (10, 7, 18)
INK = (255, 246, 230)
INK_SOFT = (217, 205, 235)
MUTED = (163, 148, 188)
GOLD = (255, 184, 28)
GOLD_TEXT = (255, 211, 107)
LEAD = (8, 6, 14)
SEC_RGB = {
    "law": (42, 108, 255), "hist": (160, 60, 240), "poet": (243, 228, 190),
    "proph": (240, 30, 60), "gosp": (255, 184, 28), "let": (163, 180, 200),
}
DIM_RGB = {
    "law": (18, 41, 107), "hist": (51, 18, 87), "poet": (74, 64, 40),
    "proph": (90, 16, 32), "gosp": (79, 58, 8), "let": (40, 48, 60),
}
CONF_RGB = {"explicit": (77, 255, 160), "strong": (255, 210, 63), "suggestive": (201, 216, 255)}


def book_section(i: int) -> str:
    if i <= 4: return "law"
    if i <= 16: return "hist"
    if i <= 21: return "poet"
    if i <= 38: return "proph"
    if i <= 43: return "gosp"
    return "let"


def load_map() -> dict:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def load_about(lang: str = "en") -> dict:
    """Parse about.md (or its translation), keeping paragraph wording exactly as approved."""
    if not ABOUT_PATH.exists():
        raise SystemExit(f"Missing approved About text: {ABOUT_PATH}")
    raw = i18n.load_about_raw(lang)
    if raw is None:
        print(f"  [{lang}] no translated About; using English")
        raw = ABOUT_PATH.read_text(encoding="utf-8")
    text = raw.strip("\n")
    blocks = text.split("\n\n")
    if not blocks:
        raise SystemExit("about.md is empty")
    title = blocks[0]
    if title.startswith("**") and title.endswith("**") and len(title) >= 4:
        title = title[2:-2]
    paragraphs = blocks[1:]
    if not paragraphs:
        raise SystemExit("about.md has a title but no body")
    first = paragraphs[0]
    dot = first.find(". ")
    first_sentence = first[: dot + 1] if dot != -1 else first
    return {
        "title": title,
        "paragraphs": paragraphs,
        "first_sentence": first_sentence,
        "raw": raw,
    }


def collect_charset(blobs: list[str]) -> str:
    """Characters needed by every language (the subset fonts are shared)."""
    chars = set(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        " .,;:!?“”‘’'\"-–—…()[]/&@#*†·•→←+©®°«»„"
        "ÁÉÍÓÚÜÑáéíóúüñ¿¡ÆØÅæøå×"
        "\n"
    )
    for b in blobs:
        chars.update(b)
    chars.discard("\u201f")  # ‟ is normalised to “ at build time
    return "".join(sorted(chars))


def subset_font(src: Path, dest: Path, axes: dict, charset: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(src, recalcTimestamp=False)  # keep output byte-identical between builds
    inst = instantiateVariableFont(font, axes, overlap=True)
    options = Options()
    options.desubroutinize = True
    options.flavor = "woff"
    options.layout_features = ["*"]
    subsetter = Subsetter(options=options)
    subsetter.populate(text=charset)
    subsetter.subset(inst)
    inst.flavor = "woff"
    inst.save(str(dest))
    inst.close()
    print(f"  font {dest.name} ({dest.stat().st_size} bytes)")


def build_fonts(charset: str) -> None:
    if not FONT_FRAUNCES.is_file() or not FONT_GEIST.is_file() or not FONT_FRAUNCES_IT.is_file():
        existing = list(FONTS_DIR.glob("*.woff"))
        if not existing:
            raise SystemExit(f"Missing font sources ({FONT_FRAUNCES}) and no existing woff files")
        print(f"  font sources not installed; keeping {len(existing)} existing woff files")
        return
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    for old in FONTS_DIR.glob("*.woff"):
        old.unlink()
    disp = {"opsz": 48, "SOFT": 40, "WONK": 0}
    subset_font(FONT_FRAUNCES, FONTS_DIR / "fraunces-600.woff", {**disp, "wght": 600}, charset)
    subset_font(FONT_FRAUNCES_IT, FONTS_DIR / "fraunces-italic-400.woff", {**disp, "opsz": 30, "wght": 400}, charset)
    for w in (400, 500, 600):
        subset_font(FONT_GEIST, FONTS_DIR / f"geist-{w}.woff", {"wght": w}, charset)
    notice = FONTS_DIR / "LICENSE-OFL.txt"
    notice.write_text(
        "Fraunces and Geist are licensed under the SIL Open Font License, Version 1.1.\n"
        "https://scripts.sil.org/OFL\n",
        encoding="utf-8",
    )


def esc(s: str) -> str:
    return html.escape(s, quote=True)


# --- Theme-thread summaries ---------------------------------------------------
# A thread's "traces" text is a run of clauses, each ending in its references:
#   "X (Exod 1:1; Rom 2), and Y (Exod 3; Heb 4), ..."
# It grows every time a book is added, so it is never shown as one paragraph. The row shows a
# short teaser (capped below) and the rest goes in a collapsed list, whatever the thread's size.
TRACE_TEASER_MAX = 220      # characters shown before the "and N more" disclosure
TRACE_TEASER_CLAUSES = 2    # at most this many clauses in the teaser
TRACE_PARAGRAPH_MAX = 330   # build fails if any visible thread paragraph is longer than this
GENERATED_PARAGRAPH_WARN = 700  # warn about any non-catalog paragraph longer than this
_TRACE_SPLIT = re.compile(r"(?<=\)),\s+(?:(?:and|y|og)\s+)?")


def split_traces(text: str) -> list[str]:
    parts = [x.strip() for x in _TRACE_SPLIT.split(text.strip()) if x.strip()]
    return [x.rstrip(" .") for x in parts]


def trace_teaser(parts: list[str]) -> tuple[str, list[str]]:
    """(short text, clauses left for the collapsed list)."""
    shown, used = [], 0
    for c in parts[:TRACE_TEASER_CLAUSES]:
        if shown and used + len(c) > TRACE_TEASER_MAX:
            break
        shown.append(c)
        used += len(c) + 2
    text = ", ".join(shown)
    rest = parts[len(shown):]
    if len(text) > TRACE_TEASER_MAX:           # one very long clause: cut at a word, keep it all below
        cut = text[:TRACE_TEASER_MAX].rsplit(" ", 1)[0].rstrip(",;:( ")
        return cut + "…", parts
    if rest:
        text += "…"
    return text, rest


def thread_item_html(t: dict, n: int, more_tpl: str) -> str:
    parts = split_traces(t["traces"])
    teaser, rest = trace_teaser(parts)
    row = (
        "<button type='button' class='thread-row' data-thread='{id}'>"
        "<span class='name'>{label}</span>"
        "<span class='count'>{n}</span>"
        "<p class='traces'>{teaser}</p>"
        "</button>"
    ).format(id=esc(t["id"]), label=esc(t["label"]), n=n, teaser=esc(teaser))
    more = ""
    if rest:
        items = "".join("<li>{}</li>".format(esc(c[:1].upper() + c[1:])) for c in rest)
        more = "<details class='thread-more'><summary>{}</summary><ul>{}</ul></details>".format(
            esc(more_tpl.replace("{n}", str(len(rest)))), items)
    return "<div class='thread-item'>" + row + more + "</div>"


def check_generated_text(page_html: str, code: str) -> None:
    """Build-time guard: nothing generated may balloon into a wall of text."""
    body = page_html.split('id="catalog"', 1)[0]
    bad = []
    for m in re.finditer(r"<p([^>]*)>(.*?)</p>", body, re.S):
        txt = html.unescape(re.sub(r"<[^>]+>", "", m.group(2))).strip()
        if "traces" in m.group(1) and len(txt) > TRACE_PARAGRAPH_MAX:
            raise SystemExit(f"[{code}] thread summary paragraph is {len(txt)} chars (max {TRACE_PARAGRAPH_MAX}): {txt[:80]}...")
        if len(txt) > GENERATED_PARAGRAPH_WARN:
            bad.append((len(txt), txt[:70]))
    for n, head in bad:
        print(f"  WARNING [{code}] long paragraph ({n} chars): {head}...")



def linkify_credit(escaped: str) -> str:
    return escaped.replace(
        "@InterDweller",
        '<a href="https://x.com/InterDweller">@InterDweller</a>',
    )


def render_about_html(about: dict) -> str:
    parts = [f'      <h2 id="about-heading">{esc(about["title"])}</h2>', '      <div class="about-body">']
    for para in about["paragraphs"]:
        text = linkify_credit(esc(para))
        if para[:1] in ('"', "“", "«", "»", "„"):
            parts.append(f'        <blockquote class="about-quote"><p>{text}</p></blockquote>')
        else:
            parts.append(f"        <p>{text}</p>")
    parts.append("      </div>")
    return "\n".join(parts)


def emblem_svg(size: int = 28, cls: str = "emblem") -> str:
    """Twelve-pane rose, the site's mark (flat glass panes, fine lead)."""
    import math
    c = 32.0
    names = ["law", "hist", "proph", "gosp"]
    hexes = {k: "#%02x%02x%02x" % v for k, v in SEC_RGB.items()}
    parts = []
    for i in range(12):
        a0, a1 = math.radians(i * 30 + 1.5), math.radians(i * 30 + 28.5)
        r0, r1 = 11.0, 30.5
        P = lambda a, r: (c + r * math.sin(a), c - r * math.cos(a))
        x0, y0 = P(a0, r1); x1, y1 = P(a1, r1); x2, y2 = P(a1, r0); x3, y3 = P(a0, r0)
        parts.append(
            f'<path d="M{x0:.1f},{y0:.1f}A{r1},{r1} 0 0 1 {x1:.1f},{y1:.1f}L{x2:.1f},{y2:.1f}A{r0},{r0} 0 0 0 {x3:.1f},{y3:.1f}Z" '
            f'fill="{hexes[names[i % 4]]}" stroke="#08060e" stroke-width="1.6" stroke-linejoin="round"/>'
        )
    parts.append(f'<circle cx="32" cy="32" r="9" fill="{hexes["gosp"]}" stroke="#08060e" stroke-width="1.6"/>')
    parts.append('<circle cx="32" cy="32" r="31" fill="none" stroke="#08060e" stroke-width="2"/>')
    return f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 64 64" aria-hidden="true">{"".join(parts)}</svg>'


def badge(conf: str, label: str) -> str:
    return f'<span class="badge badge-{esc(conf)}">{esc(label)}</span>'


LANG_BOOT = """<script>(function(){var cur="%(cur)s",base="%(base)s",ok={en:1,es:1,da:1};
var q=location.search,m=/[?&]lang=([a-z]{2})(?=&|$)/.exec(q),want=null;
function strip(s){return s.replace(/([?&])lang=[^&]*&?/,"$1").replace(/[?&]$/,"");}
try{if(sessionStorage.getItem("langToggle")){sessionStorage.removeItem("langToggle");if("scrollRestoration"in history)history.scrollRestoration="manual";var toTop=function(){scrollTo(0,0);};toTop();addEventListener("DOMContentLoaded",toTop);addEventListener("load",toTop);}}catch(e){}
try{if(m&&ok[m[1]]){want=m[1];localStorage.setItem("lang",want);}else if(cur==="en"){want=localStorage.getItem("lang");}}catch(e){if(m&&ok[m[1]])want=m[1];}
if(want&&ok[want]&&want!==cur){location.replace(base+(want==="en"?"":want+"/")+strip(q)+location.hash);return;}
if(m){try{history.replaceState(null,"",location.pathname+strip(q)+location.hash);}catch(e){}}
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".lang a");if(!a)return;e.preventDefault();
if(a.getAttribute("aria-current"))return;try{localStorage.setItem("lang",a.getAttribute("data-lang"));}catch(_){}
try{sessionStorage.setItem("langToggle","1");}catch(_){}
location.href=a.getAttribute("href")+strip(location.search);});})();</script>"""



# The "Living map" callout note is generated from the data at build time, so it
# stays one short sentence no matter how many patterns are added.
ASOF_NOTE_TEMPLATES = {
    "en": "{n} connections across {range}. Browse them by book in the Catalog.",
    "es": "{n} conexiones en {range}. Explóralas por libro en el Catálogo.",
    "da": "{n} forbindelser i {range}. Se dem efter bog i kataloget.",
}
ASOF_NOTE_AND = {"en": "and", "es": "y", "da": "og"}


def living_map_note(data: dict, code: str) -> str:
    n = len(data["patterns"])
    parts = [x.strip() for x in str(data.get("coverage", "")).replace(",", ";").split(";") if x.strip()]
    conj = ASOF_NOTE_AND[code]
    rng = parts[0] if len(parts) < 2 else ", ".join(parts[:-1]) + f" {conj} " + parts[-1]
    return ASOF_NOTE_TEMPLATES[code].format(n=n, range=rng)

# "See in Scripture" links on the catalog's chapter headings. Each link is built from the
# English canon label (e.g. "Genesis 1–3", "Exodus 1–2; 4", "Exodus 7; Deuteronomy 18"),
# so every book works the same way, and the reference is kept whole (ranges and lists).
# English opens ESV.org; Spanish and Danish open BibleGateway in the Reina-Valera Antigua
# (the 1909 text) and the Danish 1933 Bible. BibleGateway reads English book names in every
# version, which keeps one reference format for all three languages.
SCRIPTURE_LINKS = {
    "en": ("https://www.esv.org/{ref}/", "ESV"),
    "es": ("https://www.biblegateway.com/passage/?search={ref}&version=RVA", "Reina-Valera"),
    "da": ("https://www.biblegateway.com/passage/?search={ref}&version=DN1933", "1933"),
}
_SCRIPTURE_BOOKS = sorted((b[0] for b in RING_BOOKS), key=len, reverse=True)


def scripture_ref(canon_en: str) -> str | None:
    """Turn an English canon label into a Bible reference both sites accept, or None."""
    text = (canon_en or "").replace("\u2013", "-").replace("\u2014", "-").strip()
    if not text:
        return None
    out, book = [], None
    for part in (x.strip() for x in text.split(";")):
        if not part:
            return None
        name = next((b for b in _SCRIPTURE_BOOKS if part == b or part.startswith(b + " ")), None)
        if name:
            book = name
            rest = part[len(name):].strip()
        else:
            rest = part
        if book is None:
            return None
        chapters = book if not rest else f"{book} {rest}"
        if rest and not re.fullmatch(r"\d+(?:-\d+)?", rest):
            return None  # anything that is not a chapter or chapter range
        if not rest and not name:
            return None
        out.append(chapters)
    return "; ".join(out)


def scripture_book_aliases() -> list[list[str]]:
    """[alias, English book name] pairs, longest alias first, for the inline Scripture links."""
    from radial import _ALIASES
    pairs = [(a, name) for name, *_ in RING_BOOKS for a in [name, *_ALIASES.get(name, [])]]
    pairs.sort(key=lambda x: len(x[0]), reverse=True)
    return [[a, n] for a, n in pairs]


def scripture_link_html(canon_en: str, shown: str, code: str, ui: dict) -> str:
    ref = scripture_ref(canon_en)
    if not ref or "see_scripture" not in ui:
        return ""
    template, _version = SCRIPTURE_LINKS[code]
    href = template.format(ref=urllib.parse.quote(ref, safe="").replace("%20", "+"))
    label = ui["see_scripture"]
    aria = ui.get("see_scripture_aria", "{label}: {chapter}").format(label=label, chapter=shown)
    return (
        f'<a class="see-scripture" href="{esc(href)}" target="_blank" rel="noopener noreferrer"'
        f' aria-label="{esc(aria)}">{esc(label)}<span class="see-scripture-ext" aria-hidden="true">&#8599;</span></a>'
    )


def render_html(
data: dict, about: dict, ctx: dict) -> str:
    code = ctx["code"]
    meta = i18n.LANG_META[code]
    pfx = "" if code == "en" else "../"
    ui = ctx["ui"]["html"]
    u = {k: esc(v) for k, v in ui.items()}
    covenant_label = next((th["label"] for th in data["threads"] if th["id"] == "covenant"), "Covenant promise")
    how_filters = u["how_filters"].replace("{thread}", esc(covenant_label))
    conf = data["confidence"]
    eras = data["eras"]
    threads = data["threads"]
    patterns = sorted(data["patterns"], key=lambda p: p["order"])
    thread_counts = {t["id"]: 0 for t in threads}
    for p in patterns:
        for tid in p["threads"]:
            thread_counts[tid] = thread_counts.get(tid, 0) + 1

    thread_opts = "\n".join(
        f'              <option value="{esc(t["id"])}">{esc(t["label"])}</option>'
        for t in threads
    )
    era_opts = "\n".join(
        f'              <option value="{esc(eid)}">{esc(label)}</option>'
        for eid, label in eras.items()
    )
    thread_rows = [
        "          " + thread_item_html(t, thread_counts.get(t["id"], 0), u["threads_more"])
        for t in threads
    ]

    catalog = []
    current_canon = None
    for p in patterns:
        if p["canon"] != current_canon:
            if current_canon is not None:
                catalog.append("        </div>")
            current_canon = p["canon"]
            catalog.append(
                f'        <div class="canon-group" data-canon="{esc(p["canon"])}">'
            )
            link = scripture_link_html(
                ctx.get("canon_en", {}).get(p["id"], p["canon"]), p["canon"], code, ui
            )
            catalog.append(
                f'          <div class="group-row"><h3 class="group-h">{esc(p["canon"])}</h3>{link}</div>'
            )
        label = conf[p["confidence"]]["label"]
        arrow = f'{esc(p["otShort"])} → {esc(p["ntShort"])}' if p["ntShort"] else esc(p["otShort"])
        # Bodies (summary, notes, quotes) are not in the first HTML. app.js fills them from
        # generated/detail-<lang>.json the first time a pattern is opened.
        kind = "l" if p.get("leadsToChrist") else "t"
        catalog.append(
            f'''          <details class="pattern" id="{esc(p["id"])}" data-kind="{kind}">
            <summary>
              <span class="pattern-title">{esc(p["title"])}</span>
              <span class="pattern-meta">{arrow}</span>
              {badge(p["confidence"], label)}
            </summary>
          </details>'''
        )
    if current_canon is not None:
        catalog.append("        </div>")

    title = seo.title_for(code)
    desc = seo.description_for(data, code)
    og_alt = seo.OG_ALT[code]
    verify_meta = seo.verification_meta(data)
    canonical = (data.get("canonicalUrl") or "").rstrip("/")
    og_name = og_card.og_filename(code)
    og_image = f"{canonical}/{og_name}" if canonical else f"{pfx}{og_name}"
    page_url = f"{canonical}/{meta['path']}"
    canon_link = f'<link rel="canonical" href="{esc(page_url)}">' if canonical else ""
    og_url = f'<meta property="og:url" content="{esc(page_url)}">' if canonical else ""
    alternates = ""
    if canonical:
        alternates = "\n  ".join(
            f'<link rel="alternate" hreflang="{i18n.LANG_META[c]["html"]}" href="{esc(canonical)}/{i18n.LANG_META[c]["path"]}">'
            for c in i18n.LANGS
        ) + f'\n  <link rel="alternate" hreflang="x-default" href="{esc(canonical)}/">'
    og_locale = f'<meta property="og:locale" content="{meta["locale"]}">'
    boot = LANG_BOOT % {"cur": code, "base": pfx}
    ld_json = seo.jsonld(data, code, page_url) if canonical else ""

    def lang_href(c: str) -> str:
        if c == code:
            return "./"
        target = i18n.LANG_META[c]["path"]
        return (pfx + target) if pfx else (target or "./")
    lang_links = "\n".join(
        f'        <a href="{lang_href(c)}" lang="{i18n.LANG_META[c]["html"]}" hreflang="{i18n.LANG_META[c]["html"]}" '
        f'data-lang="{c}"{" aria-current=\"true\"" if c == code else ""}>{esc(i18n.LANG_META[c]["name"])}</a>'
        for c in i18n.LANGS
    )
    radial = ctx["radial"]
    ring_opts = "\n".join(
        f'          <option value="{i}">{esc(b["name"])}</option>' for i, b in enumerate(radial["books"])
    )
    add_map_index(data, load_map())
    write_client_payload(data, radial, ctx, code)

    hero_svg = """
      <svg viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
        <path fill="none" stroke="#c4a468" stroke-opacity="0.45" stroke-width="1"
          d="M80,70 L160,40 L400,55 L620,32 L840,60 L930,90 L950,210 L920,340 L780,380 L500,360 L240,385 L80,330 L50,200 Z" />
        <g fill="#d4b57a">
          <circle cx="80" cy="70" r="2.2"/><circle cx="160" cy="40" r="2.2"/>
          <circle cx="400" cy="55" r="2.2"/><circle cx="620" cy="32" r="2.2"/>
          <circle cx="840" cy="60" r="2.2"/><circle cx="930" cy="90" r="2.2"/>
          <circle cx="950" cy="210" r="2.2"/><circle cx="920" cy="340" r="2.2"/>
          <circle cx="780" cy="380" r="2.2"/><circle cx="500" cy="360" r="2.2"/>
          <circle cx="240" cy="385" r="2.2"/><circle cx="80" cy="330" r="2.2"/>
          <circle cx="50" cy="200" r="2.2"/>
        </g>
      </svg>"""

    quote = data["quote"]
    sources = " · ".join(data["sources"])

    return f"""<!DOCTYPE html>
<html lang="{meta["html"]}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {boot}
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">
  <meta name="theme-color" content="#0a0712">
  <meta name="author" content="PSI-FI Designs (@InterDweller)">
  {canon_link}
  {alternates}
  {verify_meta}
  {og_locale}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Christ in All the Scriptures">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:image" content="{esc(og_image)}">
  <meta property="og:image:alt" content="{esc(og_alt)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  {og_url}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@InterDweller">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <meta name="twitter:image" content="{esc(og_image)}">
  <meta name="twitter:image:alt" content="{esc(og_alt)}">
  {ld_json}
  <link rel="icon" href="{pfx}favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" href="{pfx}icons/apple-touch-icon.png">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Typewheel">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <link rel="stylesheet" href="{pfx}styles.css">
</head>
<body>
  <header class="site-header">
    <div class="inner">
      <a class="brand" href="#top">
        {emblem_svg(34)}
        <span class="brand-text"><strong>{esc(data["title"])}</strong>
        <span>{esc(data["subtitle"])}</span></span>
      </a>
      <nav class="nav" aria-label="{u["nav_aria"]}">
        <a href="#about">{u["nav_about"]}</a>
        <a href="#book-ring">{u["nav_ring"]}</a>
        <a href="#how-to-read">{u["nav_how"]}</a>
        <a href="#theme-threads">{u["nav_threads"]}</a>
        <a href="#the-map">{u["nav_map"]}</a>
        <a href="#catalog">{u["nav_catalog"]}</a>
      </nav>
      <div class="lang" role="group" aria-label="{u["lang_label"]}">
{lang_links}
      </div>
    </div>
  </header>

  <main id="top">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-inner wrap">
        <p class="eyebrow">{u["eyebrow"]}</p>
        <h1 id="hero-title">{u["hero_line1"]}<br>{u["hero_line2"]}</h1>
        <blockquote>
          “{esc(quote["text"])}”
          <cite>{esc(quote["cite"])}</cite>
        </blockquote>
        <p class="credit-line">{u["credit_line"]} <a href="https://x.com/InterDweller">@InterDweller</a></p>
        <div class="install" id="install" hidden>
          <button type="button" class="btn install-btn" id="install-btn" aria-expanded="false" aria-controls="install-panel">{u["install_btn"]}</button>
          <div class="install-panel" id="install-panel" role="region" aria-labelledby="install-h" hidden>
            <h2 id="install-h">{u["install_h"]}</h2>
            <p>{u["install_lead"]}</p>
            <dl>
              <dt data-for="android">{u["install_android_h"]}</dt><dd data-for="android">{u["install_android"]}</dd>
              <dt data-for="ios">{u["install_ios_h"]}</dt><dd data-for="ios">{u["install_ios"]}</dd>
              <dt data-for="desktop">{u["install_desktop_h"]}</dt><dd data-for="desktop">{u["install_desktop"]}</dd>
            </dl>
            <button type="button" class="btn" id="install-close">{u["install_close"]}</button>
          </div>
        </div>
      </div>
    </section>

    <section class="about wrap-narrow" id="about" aria-labelledby="about-heading">
{render_about_html(about)}
    </section>

    <section class="wrap" id="book-ring" aria-labelledby="ring-h">
      <h2 class="section-h" id="ring-h">{u["ring_h"]}</h2>
      <div class="tw-bar">
        <div class="tw-primary">
          <div class="ring-controls">
            <button type="button" class="btn" id="ring-prev" aria-label="{u["ring_prev"]}">←</button>
            <select id="ring-sel" aria-label="{u["ring_choose"]}">
{ring_opts}
            </select>
            <button type="button" class="btn" id="ring-next" aria-label="{u["ring_next"]}">→</button>
          </div>
          <div class="ring-scope view-pick">
            <span class="scope-l" id="view-l">{u["view_label"]}</span>
            <div class="seg" role="group" aria-labelledby="view-l">
              <button type="button" id="view-wheel" aria-pressed="true">{u["view_wheel"]}</button>
              <button type="button" id="view-list" aria-pressed="false">{u["view_list"]}</button>
            </div>
          </div>
          <button type="button" class="filters-toggle" id="ring-filters-toggle" aria-expanded="false" aria-controls="tw-filters"><span class="ft-label">{u["filters_toggle"]}</span><span class="ft-dot" aria-hidden="true"></span></button>
        </div>
        <p class="ring-meta" id="ring-meta" aria-live="polite"></p>
        <div class="tw-filters" id="tw-filters">
          <div class="filters">
            <div class="field grow">
              <label for="q">{u["search"]}</label>
              <input id="q" type="search" placeholder="{u["search_ph"]}" autocomplete="off">
            </div>
            <div class="field">
              <label for="map-sel">{u["map_label"]}</label>
              <select id="map-sel">
                  <option value="overview">{u["overview"]}</option>
{era_opts}
              </select>
            </div>
            <div class="field">
              <label for="thread-sel">{u["thread_label"]}</label>
              <select id="thread-sel">
                  <option value="all">{u["all_threads"]}</option>
{thread_opts}
              </select>
            </div>
            <button type="button" class="btn" id="reset-view">{u["reset"]}</button>
          </div>
          <div class="line-filters" id="ring-line-filters">
            <div class="lf-row" role="group" aria-labelledby="lf-strength">
              <span class="scope-l" id="lf-strength">{u["filter_strength"]}</span>
              <button type="button" data-str="explicit" aria-pressed="true">{esc(conf["explicit"]["label"])}</button>
              <button type="button" data-str="strong" aria-pressed="true">{esc(conf["strong"]["label"])}</button>
              <button type="button" data-str="suggestive" aria-pressed="true">{esc(conf["suggestive"]["label"])}</button>
            </div>
            <div class="lf-row" role="group" aria-labelledby="lf-kind">
              <span class="scope-l" id="lf-kind">{u["filter_kind"]}</span>
              <button type="button" data-kind="t" aria-pressed="true">{u["kind_type"]}</button>
              <button type="button" data-kind="l" aria-pressed="true">{u["kind_leads"]}</button>
            </div>
            <div class="lf-row" role="group" aria-labelledby="lf-edges">
              <span class="scope-l" id="lf-edges">{u["filter_edges"]}</span>
              <button type="button" data-edges="shared" aria-pressed="true">{u["edges_shared"]}</button>
              <button type="button" data-edges="story" aria-pressed="false">{u["edges_story"]}</button>
              <button type="button" data-edges="both" aria-pressed="false">{u["edges_both"]}</button>
            </div>
            <div class="lf-row" role="group" aria-labelledby="lf-orient">
              <span class="scope-l" id="lf-orient">{u["orient_label"]}</span>
              <button type="button" data-orient-pick="auto" aria-pressed="true">{u["orient_auto"]}</button>
              <button type="button" data-orient-pick="side" aria-pressed="false">{u["orient_side"]}</button>
              <button type="button" data-orient-pick="stack" aria-pressed="false">{u["orient_stack"]}</button>
            </div>
          </div>
          <p class="ring-chip" id="ring-chip" aria-live="polite"></p>
        </div>
      </div>
      <p class="visually-hidden" id="ring-status" aria-live="polite"></p>
      <div class="ring-layout" id="ring-layout">
        <div class="ring-main">
          <div class="pair-layout" id="pair-layout" data-orient="stack">
            <div class="pair-col pair-figure8" role="region" aria-label="{u["pair_figure8"]}">
              <div class="fig8-stage">
                <div class="fig8-wrap" id="fig8-wrap"><div id="fig8"></div></div>
                <div class="fig8-legend" id="fig8-legend" aria-label="{u["fig8_legend"]}"></div>
                <p class="fig8-note">{u["fig8_note"]}</p>
                <p class="fig8-note">{u["fig8_size_note"]}</p>
              </div>
            </div>
            <div class="pair-col pair-typewheel">
              <p class="pair-label">{u["pair_typewheel"]}</p>
              <div class="ring-stage">
                <div class="ring-wrap" id="ring" tabindex="0" role="group" aria-label="{u["ring_group"]}"></div>
                <p class="ring-credit"><span class="ring-credit-name">{u["ring_credit_name"]}</span><span class="ring-credit-sep"> · </span><span class="ring-credit-mark">{u["ring_credit_mark"]}</span></p>
              </div>
            </div>
          </div>
          <div id="book-list" class="book-list" hidden></div>
          <p class="legend ring-legend">
            <span><i class="line l-ex"></i>{esc(conf["explicit"]["label"])}</span>
            <span><i class="line l-st"></i>{esc(conf["strong"]["label"])}</span>
            <span><i class="line l-su"></i>{esc(conf["suggestive"]["label"])}</span>
          </p>
        </div>
        <button type="button" class="sheet-backdrop" id="sheet-backdrop" hidden aria-label="{u["sheet_close"]}"></button>
        <aside id="book-panel" class="book-panel" hidden aria-labelledby="book-panel-h">
          <button type="button" class="sheet-handle" id="book-panel-handle" aria-label="{u["sheet_close"]}"></button>
          <div class="book-panel-bar">
            <h3 id="book-panel-h"></h3>
            <button type="button" class="btn" id="book-panel-close">{u["panel_close"]}</button>
          </div>
          <div class="ring-detail" id="ring-detail"></div>
          <div id="ring-list"></div>
        </aside>
      </div>
    </section>

    <section class="wrap" id="how-to-read" aria-labelledby="how-to-read-h">
      <h2 class="section-h" id="how-to-read-h">{u["how_h"]}</h2>
      <p class="how-lead">{u["how_lead"]}</p>
      <ol class="how-list">
        <li>
          <strong>{u["how_fig8_h"]}</strong>
          <p>{u["how_fig8"]}</p>
        </li>
        <li>
          <strong>{u["how_wheel_h"]}</strong>
          <p>{u["how_wheel"]}</p>
        </li>
        <li>
          <strong>{u["how_lines_h"]}</strong>
          <ul class="how-lines">
            <li><i class="line l-ex" aria-hidden="true"></i><span><b>{esc(conf["explicit"]["label"])}.</b> {esc(conf["explicit"]["meaning"])}</span></li>
            <li><i class="line l-st" aria-hidden="true"></i><span><b>{esc(conf["strong"]["label"])}.</b> {esc(conf["strong"]["meaning"])}</span></li>
            <li><i class="line l-su" aria-hidden="true"></i><span><b>{esc(conf["suggestive"]["label"])}.</b> {esc(conf["suggestive"]["meaning"])}</span></li>
          </ul>
        </li>
        <li>
          <strong>{u["how_rim_h"]}</strong>
          <ul class="how-rim">
            <li><i class="r-gosp" aria-hidden="true"></i>{u["fig8_gosp"]}</li>
            <li><i class="r-paul" aria-hidden="true"></i>{u["fig8_paul"]}</li>
            <li><i class="r-gen" aria-hidden="true"></i>{u["fig8_gen"]}</li>
            <li><i class="r-maj" aria-hidden="true"></i>{u["fig8_maj"]}</li>
            <li><i class="r-wis" aria-hidden="true"></i>{u["fig8_wis"]}</li>
            <li><i class="r-pent" aria-hidden="true"></i>{u["fig8_pent"]}</li>
            <li><i class="r-min" aria-hidden="true"></i>{u["fig8_min"]}</li>
            <li><i class="r-hist" aria-hidden="true"></i>{u["fig8_hist"]}</li>
          </ul>
        </li>
        <li>
          <strong>{u["how_filters_h"]}</strong>
          <p>{how_filters}</p>
        </li>
        <li>
          <p>{u["how_sources"]}</p>
        </li>
      </ol>
      <aside class="callout">
        <strong>{u["living_map"]}</strong>
        <p>{esc(data["asOfNote"])}</p>
      </aside>
    </section>

    <section class="wrap" id="theme-threads" aria-labelledby="threads-h">
      <h2 class="section-h" id="threads-h">{u["threads_h"]}</h2>
      <p class="section-cap">{u["threads_cap"]}</p>
      <div class="thread-list">
{os.linesep.join(thread_rows)}
      </div>
    </section>

    <section class="wrap" id="the-map" aria-labelledby="map-h">
      <h2 class="section-h" id="map-h">{u["map_h"]}</h2>
      <p class="map-caption" id="map-caption">{u["map_caption_initial"]}</p>
      <div class="reset-bar" data-reset-bar hidden>
        <span class="reset-note" data-reset-note aria-live="polite"></span>
        <button type="button" class="btn btn-show-all" data-reset-all>{u["show_all"]}</button>
      </div>
      <div class="seg" id="diag-mode">
        <button type="button" data-mode="overview" aria-pressed="true">{u["overview"]}</button>
        <button type="button" data-mode="patterns" aria-pressed="false">{u["pattern_map"]}</button>
        <button type="button" data-mode="fulfillment" aria-pressed="false">{u["ot_to_nt"]}</button>
      </div>
      <div class="diagram-wrap" id="diagram"></div>
      <p class="legend">
        <span><i class="l-ex"></i>{esc(conf["explicit"]["label"])}</span>
        <span><i class="l-st"></i>{esc(conf["strong"]["label"])}</span>
        <span><i class="l-su"></i>{esc(conf["suggestive"]["label"])}</span>
      </p>
    </section>

    <section class="wrap" id="catalog" aria-labelledby="catalog-h">
      <h2 class="section-h" id="catalog-h">{u["catalog_h"]}</h2>
      <p class="section-cap">{u["catalog_cap"]}</p>
      <div class="count-row">
        <p class="count-line" id="catalog-count">{esc(ctx["ui"]["js"]["count_other"].replace("{n}", str(len(patterns))))}</p>
        <div class="reset-bar" data-reset-bar hidden>
          <button type="button" class="btn btn-show-all" data-reset-all>{u["show_all"]}</button>
        </div>
      </div>
      <p class="empty" id="catalog-empty" hidden>{esc(ctx["ui"]["js"]["no_match"])}</p>
{os.linesep.join(catalog)}
    </section>
  </main>

  <footer class="site-footer">
    <div class="wrap-narrow">
      <p>{u["footer_daily"]} <a href="https://x.com/InterDweller">@InterDweller</a>.</p>
      <p>{u["footer_sources"]} {esc(sources)}. {u["footer_quotes"]}</p>
      <p>{u["footer_public"]}</p>
      <p>{seo.footer_license_html(code)}</p>
      <p><a href="about/" data-abs>{esc(aboutpage.FOOTER_LINK[code])}</a></p>
    </div>
  </footer>

  <button type="button" class="back-top" id="back-top" hidden aria-label="{esc(u['back_top'])}" title="{esc(u['back_top'])}"><span class="back-top-text">{u["back_top"]}</span><span class="back-top-icon" aria-hidden="true">↑</span></button>
  <script src="{pfx}generated/boot-{code}.js" defer></script>
  <script src="{pfx}app.js" defer></script>
  <script src="{pfx}radial.js" defer></script>
  <script src="{pfx}figure8.js" defer></script>
  <script data-goatcounter="https://{GOATCOUNTER_CODE}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</body>
</html>
"""




# Pattern prose is not needed to draw the wheel, the filters, or the catalog titles.
DETAIL_FIELDS = ("summary", "notes", "quotes", "confidenceNote", "otNote", "ntNote", "leadsToChrist")
LABEL_KEYS = (
    "p_confidence", "p_why", "p_ot", "p_ot_note", "p_nt", "p_nt_note",
    "p_threads", "p_canon", "p_era", "p_leads", "p_no_nt", "share_pattern",
)


def write_client_payload(loc: dict, radial: dict, ctx: dict, code: str) -> None:
    """Write the boot script (first load) and the lazy pattern-detail JSON.

    data/map.json is never modified. These files are derivatives of the localized page data.
    """
    detail: dict = {}
    slim = []
    for p in loc["patterns"]:
        extra = {k: p[k] for k in DETAIL_FIELDS if p.get(k)}
        if extra:
            detail[p["id"]] = extra
        row = {k: v for k, v in p.items() if k not in DETAIL_FIELDS}
        row["kind"] = "l" if p.get("leadsToChrist") else "t"
        slim.append(row)
    ui_html = ctx["ui"]["html"]
    boot = {k: v for k, v in loc.items() if k not in ("patterns", "threads")}
    boot["patterns"] = slim
    boot["threads"] = [{k: v for k, v in t.items() if k != "traces"} for t in loc["threads"]]
    boot["radial"] = radial
    boot["ui"] = ctx["ui"]["js"]
    boot["labels"] = {k: ui_html[k] for k in LABEL_KEYS if k in ui_html}
    boot["lang"] = code
    boot["booksEn"] = [b[0] for b in RING_BOOKS]
    # Inline Scripture links: the same destinations as the catalog's "See in Scripture" links
    # (English ESV.org, Spanish BibleGateway RVA, Danish BibleGateway DN1933). Links are built
    # from the English references, which both sites read in every language.
    _en_refs = {p["id"]: p for p in load_map()["patterns"]}
    for row in slim:
        src = _en_refs.get(row["id"], {})
        row["refEn"] = [src.get(f) or "" for f in ("otRefs", "ntRefs", "otShort", "ntShort")]
    _aria = ui_html.get("see_scripture_aria", "{label}: {chapter}")
    boot["scripture"] = {
        "href": SCRIPTURE_LINKS[code][0],
        "aria": _aria.replace("{label}: ", "").replace("{label}", ""),
        "books": scripture_book_aliases(),
    }
    boot["detailUrl"] = f"generated/detail-{code}.json"
    raw = json.dumps(boot, ensure_ascii=False, separators=(",", ":"))
    raw = raw.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    out = ROOT / "generated"
    out.mkdir(parents=True, exist_ok=True)
    boot_path = out / f"boot-{code}.js"
    detail_path = out / f"detail-{code}.json"
    boot_path.write_text("window.MAP=" + raw + ";\n", encoding="utf-8")
    detail_path.write_text(json.dumps(detail, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  wrote {boot_path.relative_to(ROOT)} ({boot_path.stat().st_size} bytes), "
          f"{detail_path.name} ({detail_path.stat().st_size} bytes)")


def add_map_index(loc: dict, data: dict) -> None:
    """Language-neutral indexes the Map uses (book numbers, chapter spans, cluster members).

    Everything is derived from the English data so the Spanish and Danish pages group the
    same way. Pattern IDs are never changed; the fields are added to the page payload only.
    """
    from radial import parse_refs, BOOKS
    clusters = {k: list(v) for k, v in (data.get("overviewClusters") or {}).items()}
    by_id = {p["id"]: p for p in data["patterns"]}
    canon = {}
    for p in data["patterns"]:
        anchors, _ = parse_refs(p.get("canon") or p.get("otRefs") or "")
        if not anchors:
            anchors, _ = parse_refs(p.get("otRefs") or "")
        canon[p["id"]] = anchors
    nt = {}
    for p in data["patterns"]:
        anchors, _ = parse_refs(p.get("ntRefs") or "")
        seen = []
        for b, _a, _c in anchors:
            if b not in seen:
                seen.append(b)
        nt[p["id"]] = seen

    nodes = data.get("overviewNodes") or []
    claimed = {pid for ids in clusters.values() for pid in ids}
    # Nodes without an explicit cluster list take the unclaimed patterns whose chapters
    # overlap the node's own Old Testament references, so later books need no JS edits.
    for n in nodes:
        if clusters.get(n["id"]):
            continue
        refs, _ = parse_refs(n.get("detail") or "")
        refs = [r for r in refs if BOOKS[r[0]][3] == "OT"]
        ids = []
        for p in data["patterns"]:
            if p["id"] in claimed:
                continue
            if any(b == rb and not (c < ra or a > rc) for b, a, c in canon[p["id"]] for rb, ra, rc in refs):
                ids.append(p["id"])
        clusters[n["id"]] = ids
        claimed.update(ids)
    # Anything still unclaimed joins the nearest earlier cluster of the same book.
    order = {p["id"]: p.get("order", 0) for p in data["patterns"]}
    for p in data["patterns"]:
        if p["id"] in claimed or not nodes:
            continue
        book = canon[p["id"]][0][0] if canon[p["id"]] else None
        best = None
        for n in nodes:
            for pid in clusters.get(n["id"], []):
                if canon.get(pid) and canon[pid][0][0] == book and order.get(pid, 0) <= order[p["id"]]:
                    if best is None or order.get(pid, 0) >= best[0]:
                        best = (order.get(pid, 0), n["id"])
        target = best[1] if best else nodes[0]["id"]
        clusters.setdefault(target, []).append(p["id"])
        claimed.add(p["id"])

    info = {}
    for n in nodes:
        ids = [pid for pid in clusters.get(n["id"], []) if pid in by_id]
        ids.sort(key=lambda pid: order.get(pid, 0))
        counts = {}
        for pid in ids:
            if canon[pid]:
                b = canon[pid][0][0]
                counts[b] = counts.get(b, 0) + 1
        book = max(counts, key=lambda b: (counts[b], -b)) if counts else None
        chs = [c for pid in ids for b, a, z in canon[pid] if b == book for c in (a, z)]
        info[n["id"]] = {
            "patterns": ids,
            "book": book,
            "ch": [min(chs), max(chs)] if chs else None,
        }

    loc["overviewClusters"] = {n["id"]: info[n["id"]]["patterns"] for n in nodes}
    for n in loc.get("overviewNodes") or []:
        x = info.get(n["id"])
        if x:
            n["book"] = x["book"]
            n["ch"] = x["ch"]
    for p in loc["patterns"]:
        p["ntBooks"] = nt.get(p["id"], [])
        a = canon.get(p["id"]) or []
        p["book"] = a[0][0] if a else None



def write_favicon() -> None:
    inner = emblem_svg(64, "x").split(">", 1)[1].rsplit("</svg>", 1)[0]
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
           '<rect width="64" height="64" rx="12" fill="#0a0712"/>'
           '<g transform="translate(6 6) scale(0.8125)">' + inner + "</g></svg>\n")
    (ROOT / "favicon.svg").write_text(svg, encoding="utf-8")


def write_manifests(data: dict, pages: dict) -> None:
    """Web app manifests (one per language so the app opens in the language it was installed from).
    All URLs are relative, so the app works under the GitHub Pages subpath."""
    for code in i18n.LANGS:
        meta = i18n.LANG_META[code]
        up = "" if code == "en" else "../"
        icons = [
            {"src": f"{up}icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": f"{up}icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": f"{up}icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ]
        manifest = {
            "id": "./",
            "name": pages[code]["data"]["title"],
            "short_name": "Typewheel",
            "description": pages[code]["about"]["first_sentence"],
            "lang": meta["html"],
            "dir": "ltr",
            "start_url": "./",
            "scope": up or "./",
            "display": "standalone",
            "orientation": "any",
            "theme_color": "#0a0712",
            "background_color": "#0a0712",
            "categories": ["education", "books"],
            "icons": icons,
        }
        out = ROOT / meta["path"] / "manifest.webmanifest"
        out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"  wrote {out.relative_to(ROOT)}")


SW_TEMPLATE = """/* Service worker for the typology map (generated by build.py; do not edit by hand).
 * Cache name carries a hash of everything shipped, so each publish makes a new cache and
 * the old one is deleted on activate. Pages and data are fetched network-first (revalidated),
 * so installed copies pick up new publishes as soon as they are online;
 * the cache is only the offline fallback. */
const CACHE = "typewheel-__VERSION__";
const PRECACHE = __PRECACHE__;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("typewheel-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // leave GoatCounter (gc.zgo.at, goatcounter.com) uncached
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(req, { cache: "no-cache" });
    if (fresh && fresh.ok) cache.put(req, fresh.clone());
    return fresh;
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === "navigate" ? await cache.match(new URL("./", self.registration.scope).href) : undefined);
    if (hit) return hit;
    throw err;
  }
}
"""


def write_service_worker() -> None:
    """sw.js at the site root (scope covers /, /es/, /da/). Versioned by a hash of the shipped files."""
    files = ["index.html", "es/index.html", "da/index.html", "styles.css", "app.js", "radial.js", "figure8.js",
             "favicon.svg", "manifest.webmanifest", "es/manifest.webmanifest", "da/manifest.webmanifest"]
    files += [f"generated/boot-{code}.js" for code in i18n.LANGS]
    files += [f"generated/detail-{code}.json" for code in i18n.LANGS]
    files += sorted(f"fonts/{p.name}" for p in FONTS_DIR.glob("*.woff"))
    files += sorted(f"icons/{p.name}" for p in (ROOT / "icons").glob("*.png"))
    h = hashlib.sha1(SW_TEMPLATE.encode())
    for f in files:
        h.update(f.encode())
        h.update((ROOT / f).read_bytes())
    precache = ["./", "es/", "da/"] + [f for f in files if not f.endswith("index.html")]
    sw = SW_TEMPLATE.replace("__VERSION__", h.hexdigest()[:12]).replace("__PRECACHE__", json.dumps(precache))
    (ROOT / "sw.js").write_text(sw, encoding="utf-8")
    print(f"  wrote sw.js (cache typewheel-{h.hexdigest()[:12]}, {len(precache)} files precached)")


def pil_font(path: str | Path, size: float, axes: list[float] | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(path), size=size)
    if axes and hasattr(f, "set_variation_by_axes"):
        try:
            f.set_variation_by_axes(axes)
        except Exception:
            pass
    return f


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    line = ""
    for w in words:
        trial = f"{line} {w}".strip()
        if draw.textlength(trial, font=font) <= max_width:
            line = trial
        else:
            if line:
                lines.append(line)
            line = w
    if line:
        lines.append(line)
    return lines


def make_og(about: dict, data: dict, ui: dict, radial: dict, out_name: str = "og-v2.png") -> None:
    """Write a 1200x630 stained-glass link-preview card. No Typewheel."""
    out = ROOT / out_name
    og_card.make_og(
        out,
        [ui["hero_line1"], ui["hero_line2"]],
        ui["og_tagline"],
        ui.get("og_eyebrow"),
    )


# --- Headless Chrome screenshot (CDP over a tiny WebSocket client) ---

def _ws_connect(ws_url: str) -> socket.socket:
    u = urllib.parse.urlparse(ws_url)
    host, port = u.hostname, u.port or 80
    sock = socket.create_connection((host, port), timeout=30)
    key = base64.b64encode(os.urandom(16)).decode()
    path = u.path + (("?" + u.query) if u.query else "")
    req = (
        f"GET {path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\n"
        "Sec-WebSocket-Version: 13\r\n"
        "\r\n"
    )
    sock.sendall(req.encode())
    buf = b""
    while b"\r\n\r\n" not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            raise RuntimeError("Chrome closed during WebSocket handshake")
        buf += chunk
    return sock


def _ws_send(sock: socket.socket, text: str) -> None:
    data = text.encode()
    mask = os.urandom(4)
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
    header = bytearray([0x81])
    n = len(data)
    if n < 126:
        header.append(0x80 | n)
    elif n < 65536:
        header.append(0x80 | 126)
        header.extend(struct.pack("!H", n))
    else:
        header.append(0x80 | 127)
        header.extend(struct.pack("!Q", n))
    header.extend(mask)
    sock.sendall(header + masked)


def _readexact(sock: socket.socket, n: int) -> bytes:
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise RuntimeError("Chrome WebSocket closed")
        buf += chunk
    return buf


def _ws_recv(sock: socket.socket) -> str:
    assembled = b""
    while True:
        hdr = _readexact(sock, 2)
        b1, b2 = hdr[0], hdr[1]
        fin = b1 & 0x80
        opcode = b1 & 0x0F
        masked = b2 & 0x80
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack("!H", _readexact(sock, 2))[0]
        elif n == 127:
            n = struct.unpack("!Q", _readexact(sock, 8))[0]
        mask = _readexact(sock, 4) if masked else None
        payload = _readexact(sock, n)
        if mask:
            payload = bytes(p ^ mask[i % 4] for i, p in enumerate(payload))
        if opcode == 0x8:
            raise RuntimeError("Chrome WebSocket close")
        if opcode == 0x9:
            # pong
            continue
        if opcode in (0x0, 0x1, 0x2):
            assembled += payload
            if fin:
                return assembled.decode("utf-8")


class Cdp:
    def __init__(self, sock: socket.socket):
        self.sock = sock
        self._id = 0

    def call(self, method: str, params: dict | None = None, timeout: float = 30.0) -> dict:
        self._id += 1
        mid = self._id
        msg = {"id": mid, "method": method}
        if params:
            msg["params"] = params
        _ws_send(self.sock, json.dumps(msg))
        deadline = time.time() + timeout
        while time.time() < deadline:
            self.sock.settimeout(max(0.1, deadline - time.time()))
            data = json.loads(_ws_recv(self.sock))
            if data.get("id") == mid:
                if "error" in data:
                    raise RuntimeError(f"CDP {method} error: {data['error']}")
                return data.get("result") or {}
        raise TimeoutError(f"CDP {method} timed out")


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_http(url: str, tries: int = 50, proc: subprocess.Popen | None = None) -> None:
    for _ in range(tries):
        if proc is not None and proc.poll() is not None:
            raise RuntimeError(f"Browser exited with {proc.returncode} before {url} became ready")
        try:
            urllib.request.urlopen(url, timeout=0.3)
            return
        except Exception:
            time.sleep(0.1)
    raise RuntimeError(f"Timed out waiting for {url}")


def capture_preview(site_port: int) -> None:
    debug_port = _free_port()
    profile = Path("/tmp/public-map-chrome-profile")
    if profile.exists():
        shutil.rmtree(profile, ignore_errors=True)
    profile.mkdir(parents=True, exist_ok=True)
    chrome = (
        shutil.which("google-chrome")
        or shutil.which("google-chrome-stable")
        or shutil.which("chromium")
        or shutil.which("chromium-browser")
    )
    if not chrome:
        raise RuntimeError("google-chrome is not installed")
    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        "--remote-debugging-address=127.0.0.1",
        "--remote-allow-origins=*",
        f"--remote-debugging-port={debug_port}",
        f"--user-data-dir={profile}",
        "about:blank",
    ]
    chrome_log = Path("/tmp/public-map-chrome.log")
    log_fh = chrome_log.open("wb")
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=log_fh)
    try:
        # GitHub-hosted runners can take longer than a few seconds to open CDP.
        try:
            _wait_http(f"http://127.0.0.1:{debug_port}/json/version", tries=300, proc=proc)
        except Exception:
            log_fh.flush()
            err = chrome_log.read_text(encoding="utf-8", errors="replace").strip()
            if err:
                print(err)
            raise
        page_url = f"http://127.0.0.1:{site_port}/"
        # Attach to a page target, not the browser target, so Page/Emulation exist.
        try:
            urllib.request.urlopen(
                f"http://127.0.0.1:{debug_port}/json/new?{urllib.parse.quote(page_url, safe='')}",
                timeout=5,
            ).read()
        except Exception:
            pass
        targets = []
        for _ in range(40):
            targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{debug_port}/json/list", timeout=5))
            pages = [x for x in targets if x.get("type") in ("page", "background_page") and x.get("webSocketDebuggerUrl")]
            if pages:
                # Prefer a page already on our site, else any page.
                pages.sort(key=lambda x: 0 if page_url in (x.get("url") or "") else 1)
                break
            time.sleep(0.1)
        else:
            pages = [x for x in targets if x.get("webSocketDebuggerUrl")]
        if not pages:
            raise RuntimeError(f"No Chrome page target. Targets: {targets!r}")
        ws_url = pages[0]["webSocketDebuggerUrl"]
        sock = _ws_connect(ws_url)
        cdp = Cdp(sock)
        cdp.call("Page.enable")
        cdp.call("Emulation.setDeviceMetricsOverride", {
            "width": 390,
            "height": 844,
            "deviceScaleFactor": 2,
            "mobile": True,
        })
        if page_url not in (pages[0].get("url") or ""):
            cdp.call("Page.navigate", {"url": page_url}, timeout=30)
        # Wait for load + fonts
        time.sleep(1.6)
        cdp.call(
            "Runtime.evaluate",
            {"expression": "document.fonts ? document.fonts.ready.then(() => true) : true", "awaitPromise": True},
            timeout=15,
        )
        time.sleep(0.4)
        metrics = cdp.call(
            "Runtime.evaluate",
            {
                "expression": """(() => {
                  const about = document.getElementById('about');
                  const how = document.getElementById('how-to-read');
                  const aboutBottom = about ? about.getBoundingClientRect().bottom + window.scrollY : 900;
                  const howBottom = how ? how.getBoundingClientRect().bottom + window.scrollY : aboutBottom;
                  // Show the hero, the full About section, and How to read so the
                  // approved description is visible in the preview image.
                  const height = Math.ceil(Math.max(howBottom, aboutBottom) + 24);
                  return {height, aboutBottom, howBottom, width: document.documentElement.clientWidth};
                })()""",
                "returnByValue": True,
            },
        )
        val = metrics.get("result", {}).get("value") or {}
        clip_h = max(int(val.get("height") or 1400), 1100)
        clip_w = 390
        print(f"  preview clip {clip_w}x{clip_h} css px (about bottom {val.get('aboutBottom')})")
        shot = cdp.call(
            "Page.captureScreenshot",
            {
                "format": "png",
                "fromSurface": True,
                "captureBeyondViewport": True,
                "clip": {"x": 0, "y": 0, "width": clip_w, "height": clip_h, "scale": 1},
            },
            timeout=60,
        )
        out = ROOT / "preview.png"
        out.write_bytes(base64.b64decode(shot["data"]))
        print(f"  wrote {out} ({out.stat().st_size} bytes)")
        sock.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
        log_fh.close()


class RootHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def serve_root() -> tuple[threading.Thread, int, http.server.HTTPServer]:
    port = _free_port()

    class Handler(RootHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(ROOT), **k)

    httpd = http.server.HTTPServer(("127.0.0.1", port), Handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return t, port, httpd


def _esbuild() -> str | None:
    for cand in ("esbuild", "/tmp/tools/node_modules/.bin/esbuild"):
        if cand.startswith("/") and Path(cand).is_file():
            return cand
        found = shutil.which(cand)
        if found:
            return found
    return None


def minify_to(src: Path, dest: Path) -> None:
    """Minify JS or CSS with esbuild when it is installed. Otherwise copy the source."""
    exe = _esbuild()
    if not exe:
        shutil.copy2(src, dest)
        print(f"  esbuild not on PATH; copied {src.name} without minify")
        return
    subprocess.check_call([exe, str(src), "--minify", f"--outfile={dest}", "--legal-comments=none"])
    print(f"  minified {dest.name} ({dest.stat().st_size} bytes)")


def minify_html(page: str) -> str:
    """Collapse whitespace outside <script> blocks. Text nodes keep single spaces."""
    parts: list[str] = []
    idx = 0
    for m in re.finditer(r"<script\b[^>]*>.*?</script>", page, flags=re.S | re.I):
        parts.append(_squash_html(page[idx:m.start()]))
        parts.append(m.group(0))
        idx = m.end()
    parts.append(_squash_html(page[idx:]))
    return "".join(parts)


def _squash_html(s: str) -> str:
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r">\s+<", "><", s)
    return s.strip()


def copy_static() -> None:
    minify_to(SRC / "styles.css", ROOT / "styles.css")
    minify_to(SRC / "app.js", ROOT / "app.js")
    minify_to(SRC / "radial.js", ROOT / "radial.js")
    minify_to(SRC / "figure8.js", ROOT / "figure8.js")


def build(skip_preview: bool = False) -> None:
    print("Loading sources…")
    data = load_map()
    about = load_about("en")
    print(f"  {len(data['patterns'])} patterns, about title: {about['title']!r}")
    print(f"  meta description: {about['first_sentence']}")

    # English ring payload is derived from the references (language-neutral).
    radial_en, ring_warnings = build_radial(data)
    for w in ring_warnings:
        print(f"  ring: {w}")

    print("Localizing (en, es, da)…")
    i18n_warnings: list[str] = []
    pages = {}
    blobs = []
    for code in i18n.LANGS:
        loc, ui, books, _tr = i18n.localize(data, code, i18n_warnings)
        pg_about = about if code == "en" else load_about(code)
        radial = radial_en if code == "en" else i18n.apply_ring(radial_en, books)
        if code == "en":
            radial = i18n.apply_ring(radial_en, [{"name": b[0], "abbr": b[1]} for b in RING_BOOKS])
        pages[code] = {"data": loc, "ui": ui, "about": pg_about, "radial": radial}
        blobs.append(json.dumps(loc, ensure_ascii=False) + pg_about["raw"] + json.dumps(ui, ensure_ascii=False)
                     + json.dumps(radial["books"], ensure_ascii=False))
    for w in i18n_warnings:
        print(f"  i18n: {w}")
    if i18n_warnings:
        print(f"  i18n: {len(i18n_warnings)} issue(s): English text is shown where a translation is missing."
              " Run `python3 i18n.py --check` for the list.")

    print("Building fonts…")
    build_fonts(collect_charset(blobs))

    print("Writing site…")
    copy_static()
    write_favicon()
    for code in i18n.LANGS:
        pg = pages[code]
        ctx = {"code": code, "ui": pg["ui"], "radial": pg["radial"],
               "canon_en": {p["id"]: p["canon"] for p in data["patterns"]}}
        pg["data"] = {**pg["data"], "asOfNote": living_map_note(pg["data"], code)}
        out_dir = ROOT / i18n.LANG_META[code]["path"]
        out_dir.mkdir(parents=True, exist_ok=True)
        html_out = out_dir / "index.html"
        page_html = minify_html(render_html(pg["data"], pg["about"], ctx))
        check_generated_text(page_html, code)
        html_out.write_text(page_html, encoding="utf-8")
        print(f"  wrote {html_out} ({html_out.stat().st_size} bytes)")

    print("Writing app manifests and service worker…")
    write_manifests(data, pages)
    write_service_worker()

    print("Writing search files…")
    base = seo.base_url(data)
    groups = [{c: seo.page_url(data, c) for c in i18n.LANGS}]
    groups += aboutpage.write_all(pages, data, emblem_svg, GOATCOUNTER_CODE)
    groups += patternpages.write_all(pages, data, badge, emblem_svg, GOATCOUNTER_CODE)
    seo.write_sitemap(data, groups)
    seo.write_llms(data, extra=f"- [About, method and credits]({base}about/): what the map is, how patterns are chosen and sourced, coverage, how to cite and reuse, and credit to Chris Harrison and Christoph Römhild's Bible cross-reference chart (also {base}es/about/ and {base}da/about/).\n", patterns=True)

    if FONT_FRAUNCES.is_file():
        print("Rendering og images…")
        for code in i18n.LANGS:
            pg = pages[code]
            make_og(pg["about"], pg["data"], pg["ui"]["html"], pg["radial"], og_card.og_filename(code))
    else:
        print("  font sources not installed; keeping existing og images")

    if skip_preview:
        print("Skipping preview.png")
        return

    print("Rendering preview.png (mobile width, including About)…")
    _, port, httpd = serve_root()
    try:
        capture_preview(port)
    finally:
        httpd.shutdown()


def main() -> None:
    parser = argparse.ArgumentParser(description="Rebuild the public typology map site. Does not deploy.")
    parser.add_argument("--skip-preview", action="store_true", help="Do not capture preview.png")
    parser.add_argument("--check-i18n", action="store_true", help="Only report missing/stale ES/DA translations")
    parser.add_argument("--strict-i18n", action="store_true", help="Fail the build if any translation is missing or stale")
    args = parser.parse_args()
    if args.check_i18n:
        raise SystemExit(i18n.check(strict=args.strict_i18n))
    if args.strict_i18n and i18n.check(strict=True):
        raise SystemExit("Translations are missing or stale (see above).")
    build(skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
