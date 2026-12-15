"""Search and sharing metadata for the public map: titles, descriptions, JSON-LD,
sitemap.xml, robots.txt and llms.txt. Everything is generated at build time from
data/map.json and the localized page data. Nothing here publishes or deploys.
"""

from __future__ import annotations

import json
from html import escape as _esc
from pathlib import Path

import i18n

ROOT = Path(__file__).resolve().parent
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
PUBLISHER = "PSI-FI Designs"
X_URL = "https://x.com/InterDweller"

TITLES = {
    "en": "Christ in All the Scriptures: a Bible typology map (Typewheel)",
    "es": "Cristo en todas las Escrituras: mapa de tipología bíblica (Typewheel)",
    "da": "Kristus i alle Skrifterne: et typologikort over Bibelen (Typewheel)",
}
DESCRIPTIONS = {
    "en": "Christ-centered Bible typology: {n} patterns in {range}, each with Scripture references, a confidence label and its fulfillment in Christ.",
    "es": "Tipología bíblica centrada en Cristo: {n} patrones en {range}, cada uno con referencias bíblicas, una etiqueta de confianza y su cumplimiento en Cristo.",
    "da": "Kristuscentreret bibelsk typologi: {n} mønstre i {range}, hver med skriftsteder, en sikkerhedsmærkat og dens opfyldelse i Kristus.",
}
OG_ALT = {
    "en": "Christ in All the Scriptures, a Bible typology map",
    "es": "Cristo en todas las Escrituras, un mapa de tipología bíblica",
    "da": "Kristus i alle Skrifterne, et typologikort over Bibelen",
}
KEYWORDS = {
    "en": ["Bible typology", "Christ in the Old Testament", "types and shadows", "covenant theology", "Genesis", "Exodus", "typology map"],
    "es": ["tipología bíblica", "Cristo en el Antiguo Testamento", "tipos y sombras", "teología del pacto", "Génesis", "Éxodo", "mapa tipológico"],
    "da": ["bibelsk typologi", "Kristus i Det Gamle Testamente", "forbilleder og skygger", "pagtsteologi", "1 Mosebog", "2 Mosebog", "typologikort"],
}
FOOTER_LICENSE = {
    "en": 'Map data and notes by PSI-FI Designs, <a href="%s" rel="license">CC BY 4.0</a>.',
    "es": 'Datos y notas del mapa por PSI-FI Designs, <a href="%s" rel="license">CC BY 4.0</a>.',
    "da": 'Kortets data og noter af PSI-FI Designs, <a href="%s" rel="license">CC BY 4.0</a>.',
}
AND = {"en": "and", "es": "y", "da": "og"}


def esc(s: str) -> str:
    return _esc(str(s), quote=True)


def coverage_phrase(data: dict, code: str) -> str:
    parts = [x.strip() for x in str(data.get("coverage", "")).replace(",", ";").split(";") if x.strip()]
    if len(parts) < 2:
        return parts[0] if parts else ""
    return ", ".join(parts[:-1]) + f" {AND[code]} " + parts[-1]


def base_url(data: dict) -> str:
    return (data.get("canonicalUrl") or "").rstrip("/") + "/"


def title_for(code: str) -> str:
    return TITLES[code]


def description_for(data: dict, code: str) -> str:
    return DESCRIPTIONS[code].format(n=len(data["patterns"]), range=coverage_phrase(data, code))


def footer_license_html(code: str) -> str:
    return FOOTER_LICENSE[code] % LICENSE_URL


def verification_meta(data: dict) -> str:
    """Optional search-console tags. Add {"searchVerification": {"google": "...", "bing": "..."}}
    to data/map.json once the tokens exist; nothing is emitted until then."""
    v = data.get("searchVerification") or {}
    out = []
    if v.get("google"):
        out.append(f'<meta name="google-site-verification" content="{esc(v["google"])}">')
    if v.get("bing"):
        out.append(f'<meta name="msvalidate.01" content="{esc(v["bing"])}">')
    return "\n  ".join(out)


def jsonld(data: dict, code: str, page_url: str) -> str:
    base = base_url(data)
    meta = i18n.LANG_META[code]
    publisher = {"@type": "Organization", "@id": base + "#publisher", "name": PUBLISHER, "sameAs": [X_URL]}
    graph = [
        publisher,
        {
            "@type": "WebSite", "@id": base + "#website", "name": TITLES[code], "url": page_url,
            "inLanguage": meta["html"], "publisher": {"@id": base + "#publisher"},
        },
        {
            "@type": "Dataset", "@id": base + "#dataset", "name": TITLES[code],
            "description": description_for(data, code), "url": page_url,
            "license": LICENSE_URL, "creditText": PUBLISHER,
            "inLanguage": [i18n.LANG_META[c]["html"] for c in i18n.LANGS],
            "keywords": KEYWORDS[code],
            "about": [
                {"@type": "Thing", "name": {"en": "Biblical typology", "es": "Tipología bíblica", "da": "Bibelsk typologi"}[code]},
                {"@type": "Person", "name": {"en": "Jesus Christ", "es": "Jesucristo", "da": "Jesus Kristus"}[code]},
            ],
            "creator": {"@id": base + "#publisher"},
            "isPartOf": {"@id": base + "#website"},
            "distribution": [{"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": base + "data/map.json"}],
        },
    ]
    blob = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":"))
    return '<script type="application/ld+json">' + blob.replace('</', '<' + chr(92) + '/') + '</' + 'script>'


def page_url(data: dict, code: str, rel: str = "") -> str:
    return base_url(data) + i18n.LANG_META[code]["path"] + rel


def write_sitemap(data: dict, groups: list[dict[str, str]]) -> None:
    """groups: one dict per page, mapping language code -> absolute URL (the language alternates)."""
    base = base_url(data)
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for g in groups:
        for code in i18n.LANGS:
            if code not in g:
                continue
            lines.append("  <url>")
            lines.append(f"    <loc>{esc(g[code])}</loc>")
            for c in i18n.LANGS:
                if c in g:
                    lines.append(f'    <xhtml:link rel="alternate" hreflang="{i18n.LANG_META[c]["html"]}" href="{esc(g[c])}"/>')
            if "en" in g:
                lines.append(f'    <xhtml:link rel="alternate" hreflang="x-default" href="{esc(g["en"])}"/>')
            lines.append("  </url>")
    lines.append("</urlset>")
    (ROOT / "sitemap.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (ROOT / "robots.txt").write_text(f"User-agent: *\nAllow: /\n\nSitemap: {base}sitemap.xml\n", encoding="utf-8")
    print(f"  wrote sitemap.xml ({sum(len([c for c in i18n.LANGS if c in g]) for g in groups)} URLs), robots.txt")


def write_llms(data: dict, extra: str = "", patterns: bool = False) -> None:
    base = base_url(data)
    n = len(data["patterns"])
    e = len(data.get("storyEdges", []))
    counts = {}
    for p in data["patterns"]:
        counts[p["confidence"]] = counts.get(p["confidence"], 0) + 1
    cov = coverage_phrase(data, "en")
    if patterns:
        extra = (extra + f"""- [Pattern pages]({base}pattern/<id>/): every pattern has its own page with its title, summary, Scripture references, confidence label and the patterns it connects to (also {base}es/pattern/<id>/ and {base}da/pattern/<id>/). Example: {base}pattern/{data["patterns"][0]["id"]}/
""")
    txt = f"""# Christ in All the Scriptures (Typewheel)

> A Christ-centered Bible typology map. It traces how the Old Testament types, shadows and patterns point to Jesus Christ and are fulfilled in him, with Scripture references, a confidence label on every link, and notes. Read through covenant theology, one book at a time, from Genesis toward Revelation. By {PUBLISHER} (@InterDweller on X).

## Coverage

- Studied so far: {cov}.
- {n} patterns, joined by {e} story connections. Labels: {counts.get("explicit", 0)} explicit in the New Testament, {counts.get("strong", 0)} strong historic Reformed reading, {counts.get("suggestive", 0)} suggestive or speculative.
- The map grows one book at a time.
- Available in English, Spanish (Reina-Valera 1909) and Danish (1871/1907). English quotations are from the ESV.

## Confidence labels

- Explicit in the New Testament: a New Testament author makes the link.
- Strong Reformed reading: a well-established reading, including where the 1689 London Baptist Confession speaks, even when the New Testament does not cite the verse.
- Suggestive / speculative: a fitting or traditional reading, offered cautiously and not settled doctrine.

## Key pages

- [Map, English]({base}): the interactive Typewheel, theme threads and full pattern catalog.
- [Map, Spanish]({base}es/)
- [Map, Danish]({base}da/)
- [Data (JSON)]({base}data/map.json): every pattern, thread and connection in one file.
- [Sitemap]({base}sitemap.xml)
{extra}
## Licence and credit

The map's data and notes are licensed under Creative Commons Attribution 4.0 (CC BY 4.0, {LICENSE_URL}). Credit: "Christ in All the Scriptures (Typewheel), {PUBLISHER}, {base}". Scripture quotations remain under their own publishers' copyright (the ESV is copyright Crossway) and are not covered by this licence.
"""
    (ROOT / "llms.txt").write_text(txt, encoding="utf-8")
    print("  wrote llms.txt")
