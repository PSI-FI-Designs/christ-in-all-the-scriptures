"""Static, crawlable page for every pattern, in every language.

  /pattern/<id>/        English
  /es/pattern/<id>/     Español
  /da/pattern/<id>/     Dansk

Each page repeats what the catalog shows (title, summary, references, label, notes), lists the
patterns it is connected to (with links to their pages), and has an "Open in the map" link that
opens the Typewheel with that pattern selected (?pattern=<id>). Generated at build time from the
same data as the map; nothing here is edited by hand.
"""

from __future__ import annotations

import json
import re
import shutil
from html import escape as _esc
from pathlib import Path

import aboutpage
import i18n
import seo

ROOT = Path(__file__).resolve().parent
PAGE_BOOT = """<script>(function(){document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest(".lang a");if(!a||a.getAttribute("aria-current"))return;try{localStorage.setItem("lang",a.getAttribute("data-lang"));}catch(_){}});})();</script>"""


def esc(s) -> str:
    return _esc(str(s), quote=True)


def _up(code: str) -> str:
    """Path from a pattern page back to the site root."""
    return "../../" if code == "en" else "../../../"


def pattern_url(data: dict, code: str, pid: str) -> str:
    return seo.page_url(data, code, f"pattern/{pid}/")


def pattern_dir(code: str, pid: str) -> Path:
    return ROOT / i18n.LANG_META[code]["path"] / "pattern" / pid


def neighbours(data: dict) -> dict[str, list[str]]:
    order = {p["id"]: p["order"] for p in data["patterns"]}
    out: dict[str, set[str]] = {p["id"]: set() for p in data["patterns"]}
    for e in data.get("storyEdges", []):
        a, b = e["from"], e["to"]
        if a in out and b in out and a != b:
            out[a].add(b)
            out[b].add(a)
    return {k: sorted(v, key=lambda x: order[x]) for k, v in out.items()}


def short_desc(text: str, limit: int = 158) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    m = max(cut.rfind(". "), cut.rfind("; "))
    if m > 90:
        return cut[: m + 1]
    cut = cut[: cut.rfind(" ")]
    return cut.rstrip(",;:") + "…"


def refs_line(p: dict) -> str:
    return f'{p["otShort"]} → {p["ntShort"]}' if p.get("ntShort") else p["otShort"]


def render_page(p: dict, data: dict, ui: dict, code: str, badge, emblem, nbrs: list[str], by_id: dict, site_title: str) -> str:
    meta = i18n.LANG_META[code]
    up = _up(code)
    maproot = "../../"
    u = {k: esc(v) for k, v in ui.items()}
    conf = data["confidence"]
    eras = data["eras"]
    threads = data["threads"]
    label = conf[p["confidence"]]["label"]
    pid = p["id"]
    url = pattern_url(data, code, pid)
    canonical = seo.base_url(data)
    refs = refs_line(p)
    title_full = f'{p["title"]} ({refs}) | {site_title}'
    if len(title_full) > 90:
        title_full = f'{p["title"]} | {site_title}'
    desc = short_desc(p["summary"])
    og_image = canonical + __import__("og_card").og_filename(code)
    alternates = "\n  ".join(
        f'<link rel="alternate" hreflang="{i18n.LANG_META[c]["html"]}" href="{esc(pattern_url(data, c, pid))}">' for c in i18n.LANGS
    ) + f'\n  <link rel="alternate" hreflang="x-default" href="{esc(pattern_url(data, "en", pid))}">'

    def lang_href(c: str) -> str:
        return up + i18n.LANG_META[c]["path"] + f"pattern/{pid}/"
    lang_links = "\n".join(
        f'        <a href="{lang_href(c)}" lang="{i18n.LANG_META[c]["html"]}" hreflang="{i18n.LANG_META[c]["html"]}" '
        f'data-lang="{c}"{" aria-current=\"true\"" if c == code else ""}>{esc(i18n.LANG_META[c]["name"])}</a>'
        for c in i18n.LANGS
    )

    leads = ""
    if p.get("leadsToChrist"):
        leads = (f'<div class="leads"><h2 class="leads-h">{u["p_leads"]}</h2><p>{esc(p["leadsToChrist"])}</p></div>')
    nt_refs = p["ntRefs"] or ui["p_no_nt"]
    thread_names = "; ".join(next((t["label"] for t in threads if t["id"] == tid), tid) for tid in p["threads"])
    quotes = "".join(f'<blockquote class="quote">{esc(q["text"])}<cite>{esc(q["cite"])}</cite></blockquote>' for q in p["quotes"])
    notes = f'<p class="notes">{esc(" ".join(p["notes"]))}</p>' if p["notes"] else ""
    items = []
    for nid in nbrs:
        q = by_id[nid]
        items.append(
            f'<li><a href="../{esc(nid)}/"><span class="pp-n-title">{esc(q["title"])}</span>'
            f'<span class="pp-n-meta">{esc(refs_line(q))}</span></a>{badge(q["confidence"], conf[q["confidence"]]["label"])}</li>'
        )
    connected = (f'<section class="pp-connected" aria-labelledby="pp-conn-h"><h2 class="pp-h" id="pp-conn-h">{u["pp_connected"]}</h2>'
                 f'<ul class="pp-list">{"".join(items)}</ul></section>') if items else ""

    graph = [
        {"@type": "Organization", "@id": canonical + "#publisher", "name": seo.PUBLISHER, "sameAs": [seo.X_URL]},
        {"@type": "WebSite", "@id": canonical + "#website", "name": site_title, "url": canonical + meta["path"], "inLanguage": meta["html"],
         "publisher": {"@id": canonical + "#publisher"}},
        {"@type": "WebPage", "@id": url, "url": url, "name": title_full, "description": desc, "inLanguage": meta["html"],
         "isPartOf": {"@id": canonical + "#website"}, "publisher": {"@id": canonical + "#publisher"},
         "license": seo.LICENSE_URL, "creditText": seo.PUBLISHER,
         "about": [{"@type": "Thing", "name": p["title"], "description": p["summary"]}]},
        {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": site_title, "item": canonical + meta["path"]},
            {"@type": "ListItem", "position": 2, "name": p["title"], "item": url}]},
    ]
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":")).replace("</", "<" + chr(92) + "/")

    return f"""<!DOCTYPE html>
<html lang="{meta["html"]}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  {PAGE_BOOT}
  <title>{esc(title_full)}</title>
  <meta name="description" content="{esc(desc)}">
  <meta name="theme-color" content="#0a0712">
  <meta name="author" content="PSI-FI Designs (@InterDweller)">
  <link rel="canonical" href="{esc(url)}">
  {alternates}
  <meta property="og:locale" content="{meta["locale"]}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Christ in All the Scriptures">
  <meta property="og:title" content="{esc(title_full)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{esc(url)}">
  <meta property="og:image" content="{esc(og_image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@InterDweller">
  <meta name="twitter:title" content="{esc(title_full)}">
  <meta name="twitter:description" content="{esc(desc)}">
  <meta name="twitter:image" content="{esc(og_image)}">
  <script type="application/ld+json">{ld}</script>
  <link rel="icon" href="{up}favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="{up}icons/apple-touch-icon.png">
  <link rel="stylesheet" href="{up}styles.css">
</head>
<body class="pp-body">
  <header class="site-header">
    <div class="inner">
      <a class="brand" href="{maproot}">
        {emblem(34)}
        <span class="brand-text"><strong>{esc(data["title"])}</strong>
        <span>{esc(data["subtitle"])}</span></span>
      </a>
      <nav class="nav" aria-label="{u["nav_aria"]}">
        <a href="{maproot}#about">{u["nav_about"]}</a>
        <a href="{maproot}#book-ring">{u["nav_ring"]}</a>
        <a href="{maproot}#how-to-read">{u["nav_how"]}</a>
        <a href="{maproot}#theme-threads">{u["nav_threads"]}</a>
        <a href="{maproot}#the-map">{u["nav_map"]}</a>
        <a href="{maproot}#catalog">{u["nav_catalog"]}</a>
      </nav>
      <div class="lang" role="group" aria-label="{u["lang_label"]}">
{lang_links}
      </div>
    </div>
  </header>

  <main class="wrap-narrow pp" id="top">
    <p class="eyebrow">{esc(p["canon"])}</p>
    <h1 class="pp-title">{esc(p["title"])}</h1>
    <p class="pp-refs">{esc(refs)} {badge(p["confidence"], label)}</p>
    <p class="summary">{esc(p["summary"])}</p>
    {leads}
    <p class="pp-open"><a class="btn" href="{maproot}?pattern={esc(pid)}#book-ring">{u["pp_open_map"]}</a></p>
    <div class="props">
      <div class="prop-label">{u["p_why"]}</div>
      <div class="prop-val">{esc(p["confidenceNote"])}</div>
      <div class="prop-label">{u["p_ot"]}</div>
      <div class="prop-val">{esc(p["otRefs"])}</div>
      <div class="prop-label">{u["p_ot_note"]}</div>
      <div class="prop-val">{esc(p["otNote"])}</div>
      <div class="prop-label">{u["p_nt"]}</div>
      <div class="prop-val">{esc(nt_refs)}</div>
      <div class="prop-label">{u["p_nt_note"]}</div>
      <div class="prop-val">{esc(p["ntNote"])}</div>
      <div class="prop-label">{u["p_threads"]}</div>
      <div class="prop-val">{esc(thread_names)}</div>
      <div class="prop-label">{u["p_era"]}</div>
      <div class="prop-val">{esc(eras[p["era"]])}</div>
    </div>
    {quotes}
    {notes}
    {connected}
  </main>

  <footer class="site-footer">
    <div class="wrap-narrow">
      <p>{u["footer_daily"]} <a href="https://x.com/InterDweller">@InterDweller</a>.</p>
      <p>{u["footer_public"]}</p>
      <p>{seo.footer_license_html(code)}</p>
      <p><a href="../../about/">{esc(aboutpage.FOOTER_LINK[code])}</a></p>
    </div>
  </footer>
  <script data-goatcounter="https://__GC__.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
</body>
</html>
"""


def write_all(pages: dict, data: dict, badge, emblem, gc_code: str) -> list[dict[str, str]]:
    """Writes every pattern page; returns sitemap groups (one per pattern)."""
    # Start clean so a removed or renamed pattern leaves no stale page behind.
    for code in i18n.LANGS:
        shutil.rmtree(ROOT / i18n.LANG_META[code]["path"] / "pattern", ignore_errors=True)
    nbrs = neighbours(data)
    groups = []
    total = 0
    for p in sorted(data["patterns"], key=lambda x: x["order"]):
        groups.append({c: pattern_url(data, c, p["id"]) for c in i18n.LANGS})
    for code in i18n.LANGS:
        pg = pages[code]
        ldata = pg["data"]
        by_id = {p["id"]: p for p in ldata["patterns"]}
        site_title = seo.title_for(code).split(":")[0]
        for p in ldata["patterns"]:
            html_text = render_page(p, ldata, pg["ui"]["html"], code, badge, emblem, nbrs[p["id"]], by_id, site_title)
            html_text = html_text.replace("__GC__", gc_code)
            d = pattern_dir(code, p["id"])
            d.mkdir(parents=True, exist_ok=True)
            (d / "index.html").write_text(html_text, encoding="utf-8")
            total += 1
    print(f"  wrote {total} pattern pages")
    return groups
