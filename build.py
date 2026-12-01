#!/usr/bin/env python3
"""Rebuild the public, read-only typology map site.

Sources of truth:
  data/map.json  — patterns, threads, eras, confidence labels
  about.md       — approved About text (do not overwrite)

Writes index.html, styles.css, app.js, fonts/, og.png, favicon.svg,
and (by default) preview.png. Does not publish or deploy.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html
import http.server
import json
import os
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
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
DATA_PATH = ROOT / "data" / "map.json"
ABOUT_PATH = ROOT / "about.md"
FONTS_DIR = ROOT / "fonts"

FONT_CINZEL = Path("/usr/share/fonts/truetype/sand-box/google/Cinzel/Cinzel-VariableFont_wght.ttf")
FONT_EBG = Path("/usr/share/fonts/truetype/sand-box/google/EB Garamond/EBGaramond-VariableFont_wght.ttf")
FONT_EBG_IT = Path("/usr/share/fonts/truetype/sand-box/google/EB Garamond/EBGaramond-Italic-VariableFont_wght.ttf")

CREAM = (244, 234, 211)
CREAM_SOFT = (220, 205, 176)
GOLD = (212, 181, 122)
GOLD_DIM = (138, 115, 72)
GOLD_LINE = (196, 164, 104)


def load_map() -> dict:
    return json.loads(DATA_PATH.read_text(encoding="utf-8"))


def load_about() -> dict:
    """Parse about.md, keeping paragraph wording exactly as approved."""
    if not ABOUT_PATH.exists():
        raise SystemExit(f"Missing approved About text: {ABOUT_PATH}")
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


def collect_charset(data: dict, about: dict) -> str:
    chars = set(
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        " .,;:!?“”‘’'\"-–—…()[]/&@#*†·•→←+©®°"
        "\n"
    )
    blob = json.dumps(data, ensure_ascii=False) + about["raw"]
    blob += (
        "How to read this map Theme threads The map Pattern catalog About "
        "Search Reset view Pattern map OT to NT All threads All labels "
        "Overview Back to top Daily posts Explicit Strong Suggestive "
        "A living typology map"
    )
    chars.update(blob)
    return "".join(sorted(chars))


def subset_font(src: Path, dest: Path, weight: float, charset: str, italic: bool = False) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    font = TTFont(src)
    inst = instantiateVariableFont(font, {"wght": weight}, overlap=True)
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
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    subset_font(FONT_CINZEL, FONTS_DIR / "cinzel-700.woff", 700, charset)
    subset_font(FONT_EBG, FONTS_DIR / "ebgaramond-400.woff", 400, charset)
    subset_font(FONT_EBG, FONTS_DIR / "ebgaramond-500.woff", 500, charset)
    subset_font(FONT_EBG, FONTS_DIR / "ebgaramond-600.woff", 600, charset)
    subset_font(FONT_EBG_IT, FONTS_DIR / "ebgaramond-italic-400.woff", 400, charset)
    notice = FONTS_DIR / "LICENSE-OFL.txt"
    notice.write_text(
        "Cinzel and EB Garamond are licensed under the SIL Open Font License, Version 1.1.\n"
        "https://scripts.sil.org/OFL\n",
        encoding="utf-8",
    )


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def linkify_credit(escaped: str) -> str:
    return escaped.replace(
        "@InterDweller",
        '<a href="https://x.com/InterDweller">@InterDweller</a>',
    )


def render_about_html(about: dict) -> str:
    parts = [f'      <h2 id="about-heading">{esc(about["title"])}</h2>', '      <div class="about-body">']
    for para in about["paragraphs"]:
        text = linkify_credit(esc(para))
        if para.startswith('"') or para.startswith("“"):
            parts.append(f'        <blockquote class="about-quote"><p>{text}</p></blockquote>')
        else:
            parts.append(f"        <p>{text}</p>")
    parts.append("      </div>")
    return "\n".join(parts)


def badge(conf: str, label: str) -> str:
    return f'<span class="badge badge-{esc(conf)}">{esc(label)}</span>'


def render_html(data: dict, about: dict) -> str:
    conf = data["confidence"]
    eras = data["eras"]
    threads = data["threads"]
    patterns = sorted(data["patterns"], key=lambda p: p["order"])
    counts = {k: 0 for k in conf}
    for p in patterns:
        counts[p["confidence"]] += 1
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
    thread_rows = []
    for t in threads:
        thread_rows.append(
            "          <button type='button' class='thread-row' data-thread='{id}'>"
            "<span class='name'>{label}</span>"
            "<span class='count'>{n}</span>"
            "<p class='traces'>{traces}</p>"
            "</button>".format(
                id=esc(t["id"]),
                label=esc(t["label"]),
                n=thread_counts.get(t["id"], 0),
                traces=esc(t["traces"]),
            )
        )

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
            catalog.append(f'          <h3 class="group-h">{esc(p["canon"])}</h3>')
        label = conf[p["confidence"]]["label"]
        arrow = f'{esc(p["otShort"])} → {esc(p["ntShort"])}' if p["ntShort"] else esc(p["otShort"])
        quotes = []
        for q in p["quotes"]:
            quotes.append(
                f'            <blockquote class="quote">{esc(q["text"])}'
                f'<cite>{esc(q["cite"])}</cite></blockquote>'
            )
        notes = ""
        if p["notes"]:
            notes = f'            <p class="notes">{esc(" ".join(p["notes"]))}</p>'
        nt_refs = p["ntRefs"] or "No NT citation recorded yet on this pattern."
        thread_names = "; ".join(
            next((t["label"] for t in threads if t["id"] == tid), tid) for tid in p["threads"]
        )
        catalog.append(
            f'''          <details class="pattern" id="{esc(p["id"])}">
            <summary>
              <span class="pattern-title">{esc(p["title"])}</span>
              <span class="pattern-meta">{arrow}</span>
              {badge(p["confidence"], label)}
            </summary>
            <div class="pattern-body">
              <p class="summary">{esc(p["summary"])}</p>
              <div class="props">
                <div class="prop-label">Confidence</div>
                <div class="prop-val">{badge(p["confidence"], label)}</div>
                <div class="prop-label">Why this label</div>
                <div class="prop-val">{esc(p["confidenceNote"])}</div>
                <div class="prop-label">Old Testament</div>
                <div class="prop-val">{esc(p["otRefs"])}</div>
                <div class="prop-label">OT note</div>
                <div class="prop-val">{esc(p["otNote"])}</div>
                <div class="prop-label">New Testament</div>
                <div class="prop-val">{esc(nt_refs)}</div>
                <div class="prop-label">NT note</div>
                <div class="prop-val">{esc(p["ntNote"])}</div>
                <div class="prop-label">Theme threads</div>
                <div class="prop-val">{esc(thread_names)}</div>
                <div class="prop-label">Canonical place</div>
                <div class="prop-val">{esc(p["canon"])}</div>
                <div class="prop-label">Era map</div>
                <div class="prop-val">{esc(eras[p["era"]])}</div>
              </div>
{os.linesep.join(quotes)}
{notes}
            </div>
          </details>'''
        )
    if current_canon is not None:
        catalog.append("        </div>")

    conf_cards = []
    for key in ("explicit", "strong", "suggestive"):
        conf_cards.append(
            "          <div class='conf-card'>"
            f"{badge(key, conf[key]['label'])}"
            f"<p>{esc(conf[key]['meaning'])}</p>"
            "</div>"
        )

    title = data["title"]
    desc = about["first_sentence"]
    canonical = (data.get("canonicalUrl") or "").rstrip("/")
    og_image = f"{canonical}/og.png" if canonical else "og.png"
    canon_link = f'<link rel="canonical" href="{esc(canonical)}/">' if canonical else ""
    og_url = f'<meta property="og:url" content="{esc(canonical)}/">' if canonical else ""

    radial, ring_warnings = build_radial(data)
    for w in ring_warnings:
        print(f"  ring: {w}")
    ring_opts = "\n".join(
        f'          <option value="{i}">{esc(b[0])}</option>' for i, b in enumerate(RING_BOOKS)
    )
    map_json = json.dumps({**data, "radial": radial}, ensure_ascii=False, separators=(",", ":"))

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
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(desc)}">
  <meta name="theme-color" content="#0b0f16">
  <meta name="author" content="@InterDweller">
  {canon_link}
  <meta property="og:type" content="website">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:image" content="{esc(og_image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="675">
  {og_url}
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@InterDweller">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <meta name="twitter:image" content="{esc(og_image)}">
  <link rel="icon" href="favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header class="site-header">
    <div class="inner">
      <a class="brand" href="#top">
        <strong>Christ in All the Scriptures</strong>
        <span>A typology map</span>
      </a>
      <nav class="nav" aria-label="Sections">
        <a href="#about">About</a>
        <a href="#how-to-read">How to read</a>
        <a href="#theme-threads">Threads</a>
        <a href="#the-map">Map</a>
        <a href="#book-ring">Book ring</a>
        <a href="#catalog">Catalog</a>
      </nav>
    </div>
  </header>

  <main id="top">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-frame">{hero_svg}
      </div>
      <div class="hero-inner wrap">
        <p class="eyebrow">A living typology map</p>
        <h1 id="hero-title">Christ in All<br>the Scriptures</h1>
        <blockquote>
          “{esc(quote["text"])}”
          <cite>{esc(quote["cite"])}</cite>
        </blockquote>
        <p class="credit-line">A study by <a href="https://x.com/InterDweller">@InterDweller</a></p>
      </div>
    </section>

    <section class="about wrap-narrow" id="about" aria-labelledby="about-heading">
{render_about_html(about)}
    </section>

    <section class="wrap" id="how-to-read" aria-labelledby="how-to-read-h">
      <h2 class="section-h" id="how-to-read-h">How to read this map</h2>
      <p class="section-cap">Every pattern carries one of three confidence labels. References are ESV. Nothing is placed here without a source already covered in the study.</p>
      <div class="conf-grid">
{os.linesep.join(conf_cards)}
      </div>
      <aside class="callout">
        <strong>A living map</strong>
        <p>{esc(data["asOfNote"])}</p>
      </aside>
    </section>

    <section class="wrap" id="theme-threads" aria-labelledby="threads-h">
      <h2 class="section-h" id="threads-h">Theme threads</h2>
      <p class="section-cap">Open a thread to see only that line of connections on the map. A crowded thread can later become its own map.</p>
      <div class="thread-list">
{os.linesep.join(thread_rows)}
      </div>
    </section>

    <section class="wrap" id="the-map" aria-labelledby="map-h">
      <h2 class="section-h" id="map-h">The map</h2>
      <p class="map-caption" id="map-caption">Overview of the study so far.</p>
      <div class="filters">
        <div class="field grow">
          <label for="q">Search</label>
          <input id="q" type="search" placeholder="Pattern, reference, or word" autocomplete="off">
        </div>
        <div class="field">
          <label for="map-sel">Map</label>
          <select id="map-sel">
              <option value="overview">Overview</option>
{era_opts}
          </select>
        </div>
        <div class="field">
          <label for="thread-sel">Theme thread</label>
          <select id="thread-sel">
              <option value="all">All threads</option>
{thread_opts}
          </select>
        </div>
        <div class="field">
          <label for="conf-sel">Confidence</label>
          <select id="conf-sel">
              <option value="all">All labels</option>
              <option value="explicit">Explicit in NT ({counts["explicit"]})</option>
              <option value="strong">Strong/Reformed consensus ({counts["strong"]})</option>
              <option value="suggestive">Suggestive/speculative ({counts["suggestive"]})</option>
          </select>
        </div>
        <button type="button" class="btn" id="reset-view">Reset view</button>
      </div>
      <div class="seg" id="diag-mode" hidden>
        <button type="button" data-mode="patterns" aria-pressed="true">Pattern map</button>
        <button type="button" data-mode="fulfillment" aria-pressed="false">OT to NT</button>
      </div>
      <div class="diagram-wrap" id="diagram"></div>
      <p class="legend">
        <span><i class="l-ex"></i>Explicit in NT</span>
        <span><i class="l-st"></i>Strong/Reformed consensus</span>
        <span><i class="l-su"></i>Suggestive/speculative</span>
      </p>
    </section>

    <section class="wrap" id="book-ring" aria-labelledby="ring-h">
      <h2 class="section-h" id="ring-h">Book ring</h2>
      <p class="section-cap">Every book of the Bible on one wheel. The selected book sits at the bottom with a tick for each chapter. Curved lines run to the places in other books where this map connects it to Christ, in both directions. Use the arrows or the menu to move through the books from Genesis to Revelation. On a larger screen you can also click a book on the wheel.</p>
      <div class="ring-controls">
        <button type="button" class="btn" id="ring-prev" aria-label="Previous book">←</button>
        <select id="ring-sel" aria-label="Choose a book">
{ring_opts}
        </select>
        <button type="button" class="btn" id="ring-next" aria-label="Next book">→</button>
      </div>
      <p class="ring-meta" id="ring-meta" aria-live="polite"></p>
      <div class="ring-wrap" id="ring" tabindex="0" role="group" aria-label="Book ring. Left and right arrow keys change the book."></div>
      <p class="legend ring-legend">
        <span><i class="line l-ex"></i>Explicit in NT</span>
        <span><i class="line l-st"></i>Strong/Reformed consensus</span>
        <span><i class="line l-su"></i>Suggestive/speculative</span>
      </p>
      <div class="ring-detail" id="ring-detail" aria-live="polite"></div>
      <div id="ring-list"></div>
    </section>

    <section class="wrap" id="catalog" aria-labelledby="catalog-h">
      <h2 class="section-h" id="catalog-h">Pattern catalog</h2>
      <p class="section-cap">Open a pattern to read its references and notes. The list follows canonical order and respects the filters above.</p>
      <p class="count-line" id="catalog-count">{len(patterns)} patterns</p>
      <p class="empty" id="catalog-empty" hidden>No patterns match these filters.</p>
{os.linesep.join(catalog)}
    </section>
  </main>

  <footer class="site-footer">
    <div class="wrap-narrow">
      <p>Daily posts and updates are on X at <a href="https://x.com/InterDweller">@InterDweller</a>.</p>
      <p>Sources: {esc(sources)}. Scripture quotations are from the ESV.</p>
      <p>A public, read-only copy of a living typological study. Check everything against the Word (Acts 17:11).</p>
    </div>
  </footer>

  <button type="button" class="back-top" id="back-top" hidden>Back to top</button>
  <script>window.MAP = {map_json};</script>
  <script src="app.js" defer></script>
  <script src="radial.js" defer></script>
</body>
</html>
"""


def write_favicon() -> None:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="10" fill="#0b0f16"/>
  <text x="32" y="44" text-anchor="middle" font-family="Cinzel, serif" font-size="34" fill="#f4ead3">C</text>
  <circle cx="14" cy="14" r="1.6" fill="#d4b57a"/>
  <circle cx="50" cy="12" r="1.6" fill="#d4b57a"/>
  <circle cx="52" cy="50" r="1.6" fill="#d4b57a"/>
  <circle cx="12" cy="50" r="1.6" fill="#d4b57a"/>
</svg>
"""
    (ROOT / "favicon.svg").write_text(svg, encoding="utf-8")


def pil_font(path: str | Path, size: float, weight: float | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(path), size=size)
    if weight is not None and hasattr(f, "set_variation_by_axes"):
        try:
            f.set_variation_by_axes([weight])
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


def make_og(about: dict, data: dict) -> None:
    W, H = 1200, 675
    img = Image.new("RGB", (W, H), (11, 15, 22))
    px = img.load()
    # Soft vertical gradient and vignette
    for y in range(H):
        t = y / (H - 1)
        r = int(11 + 6 * t)
        g = int(15 + 4 * t)
        b = int(22 + 2 * (1 - t))
        for x in range(W):
            vx = abs(x - W / 2) / (W / 2)
            vy = abs(y - H / 2) / (H / 2)
            v = 1 - 0.22 * (vx * vx + vy * vy)
            px[x, y] = (int(r * v), int(g * v), int(b * v))

    draw = ImageDraw.Draw(img)
    # Constellation frame
    frame = [
        (70, 60), (200, 32), (420, 48), (700, 28), (990, 58), (1130, 110),
        (1150, 330), (1120, 540), (980, 630), (600, 650), (220, 635),
        (70, 550), (40, 300),
    ]
    draw.line(frame + [frame[0]], fill=GOLD_LINE, width=1)
    for x, y in frame:
        draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=GOLD)

    display = pil_font(FONT_CINZEL, 68, 700)
    italic = pil_font(FONT_EBG_IT, 28, 400)
    small = pil_font(FONT_CINZEL, 18, 600)
    credit_f = pil_font(FONT_EBG, 26, 500)

    draw.text((W / 2, 95), "A LIVING TYPOLOGY MAP", font=small, fill=GOLD, anchor="ms")

    title_lines = ["Christ in All", "the Scriptures"]
    y = 175
    for i, ln in enumerate(title_lines):
        draw.text((W / 2, y), ln, font=display, fill=CREAM, anchor="ms")
        y += 78 if i == 0 else 72

    # gold rule
    draw.line((520, y + 6, 680, y + 6), fill=GOLD_LINE, width=1)
    y += 40

    # First sentence of the approved About text, used as the share description
    desc_lines = wrap_text(draw, about["first_sentence"], italic, 860)
    for ln in desc_lines:
        draw.text((W / 2, y), ln, font=italic, fill=CREAM_SOFT, anchor="ms")
        y += 36

    coverage = f"{data.get('coverage', 'Genesis 1–9')}  ·  {data.get('patternCount', 35)} patterns  ·  @InterDweller"
    draw.text((W / 2, 580), coverage, font=credit_f, fill=GOLD, anchor="ms")

    out = ROOT / "og.png"
    img.save(out, "PNG", optimize=True)
    print(f"  wrote {out} ({out.stat().st_size} bytes)")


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


def _wait_http(url: str, tries: int = 50) -> None:
    for _ in range(tries):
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
    chrome = shutil.which("google-chrome") or shutil.which("google-chrome-stable")
    if not chrome:
        raise RuntimeError("google-chrome is not installed")
    cmd = [
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--hide-scrollbars",
        f"--remote-debugging-port={debug_port}",
        f"--user-data-dir={profile}",
        "about:blank",
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        _wait_http(f"http://127.0.0.1:{debug_port}/json/version")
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


def copy_static() -> None:
    shutil.copy2(SRC / "styles.css", ROOT / "styles.css")
    shutil.copy2(SRC / "app.js", ROOT / "app.js")
    shutil.copy2(SRC / "radial.js", ROOT / "radial.js")


def build(skip_preview: bool = False) -> None:
    print("Loading sources…")
    data = load_map()
    about = load_about()
    print(f"  {len(data['patterns'])} patterns, about title: {about['title']!r}")
    print(f"  meta description: {about['first_sentence']}")

    print("Building fonts…")
    build_fonts(collect_charset(data, about))

    print("Writing site…")
    copy_static()
    write_favicon()
    html_out = ROOT / "index.html"
    html_out.write_text(render_html(data, about), encoding="utf-8")
    print(f"  wrote {html_out} ({html_out.stat().st_size} bytes)")

    print("Rendering og.png…")
    make_og(about, data)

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
    args = parser.parse_args()
    build(skip_preview=args.skip_preview)


if __name__ == "__main__":
    main()
