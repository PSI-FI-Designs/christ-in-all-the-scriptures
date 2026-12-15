#!/usr/bin/env python3
"""Translations for the typology map (English / Español / Dansk).

Everything here runs at build time. The site is static: build.py renders one page
per language (/, /es/, /da/) from data/map.json plus the translation files in i18n/.

  i18n/en.json          English UI strings (the source for ui.html and ui.js)
  i18n/es.json, da.json UI strings, map-level text, book names, and one entry per
                        pattern id (title, summary, notes, quotes, ...)
  i18n/about.es.md, about.da.md   translations of about.md

Staleness: each language file stores `_src`, a set of short hashes of the English
text each translation was made from. If the English changes, the check below
reports it so the translation can be revisited (the old translation keeps being
used meanwhile; anything with no translation falls back to English).

  python3 i18n.py --check          report missing or stale translations
  python3 i18n.py --check --strict exit 1 if anything is missing or stale
  python3 i18n.py --todo es        print the English text still to translate (JSON)
  python3 i18n.py --stamp es da    record "these translations match the current English"
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
I18N_DIR = ROOT / "i18n"
DATA_PATH = ROOT / "data" / "map.json"
ABOUT_PATH = ROOT / "about.md"

LANGS = ("en", "es", "da")
LANG_META = {
    "en": {"name": "English", "html": "en", "path": "", "locale": "en_US"},
    "es": {"name": "Español", "html": "es", "path": "es/", "locale": "es_ES"},
    "da": {"name": "Dansk", "html": "da", "path": "da/", "locale": "da_DK"},
}

PATTERN_TEXT_FIELDS = ("title", "mapLabel", "summary", "otNote", "ntNote", "confidenceNote")
# Optional text field: "How it leads to Christ". Present only on entries that are not true
# types of Christ (see docs/how-the-map-is-built.md). Translated like the fields above, but
# only required when the English entry has it.
OPTIONAL_PATTERN_TEXT_FIELDS = ("leadsToChrist",)
# Fields that hold Bible references and are converted automatically (book names only).
REF_FIELDS = ("otRefs", "ntRefs", "otShort", "ntShort")
OVERRIDABLE = REF_FIELDS  # a translation may supply its own (e.g. prose inside otRefs)


def _h(obj) -> str:
    s = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, sort_keys=True)
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:10]


# --- source hashes (what the translation was made from) ---------------------

def pattern_source(p: dict) -> dict:
    src = {
        **{k: p.get(k, "") for k in PATTERN_TEXT_FIELDS},
        "notes": p.get("notes", []),
        "quotes": [q["text"] for q in p.get("quotes", [])],
    }
    # Optional field: only entries that are not true types carry it, so patterns without
    # it keep exactly the hash they had before it existed.
    if p.get("leadsToChrist"):
        src["leadsToChrist"] = p["leadsToChrist"]
    return src


def source_hashes(data: dict, about_raw: str) -> dict:
    structure = {
        k: data.get(k)
        for k in ("title", "subtitle", "quote", "sources", "confidence", "eras", "threads",
                  "overviewNodes", "storyEdges", "overviewEdges")
    }
    # Edge labels only (a new edge without a label needs no translation).
    structure["storyEdges"] = sorted({e["label"] for e in data.get("storyEdges", []) if e.get("label")})
    structure["overviewEdges"] = sorted({e["label"] for e in data.get("overviewEdges", []) if e.get("label")})
    return {
        "about": _h(about_raw.strip()),
        "asOfNote": _h(data.get("asOfNote", "")),
        "summary": _h(data.get("summary", "")),
        "structure": _h(structure),
        "patterns": {p["id"]: _h(pattern_source(p)) for p in data["patterns"]},
    }


# --- loading ----------------------------------------------------------------

def load_lang(code: str) -> dict:
    path = I18N_DIR / f"{code}.json"
    if not path.exists():
        raise SystemExit(f"Missing translation file: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def load_about_raw(code: str) -> str | None:
    if code == "en":
        return ABOUT_PATH.read_text(encoding="utf-8")
    path = I18N_DIR / f"about.{code}.md"
    return path.read_text(encoding="utf-8") if path.exists() else None


# --- references -------------------------------------------------------------

def _alias_regex():
    from radial import _ALIAS_LIST, BOOKS  # lowercase alias -> book index
    aliases = [re.escape(a) for a, _ in _ALIAS_LIST]
    rx = re.compile(r"(?<![A-Za-z0-9])(" + "|".join(aliases) + r")(?=\s*\d)", re.IGNORECASE)
    lookup = {a: i for a, i in _ALIAS_LIST}
    return rx, lookup, BOOKS


_RX = None


def localize_refs(text: str, books: list[dict], full: bool) -> str:
    """Replace English book names/abbreviations inside a reference string."""
    global _RX
    if _RX is None:
        _RX = _alias_regex()
    rx, lookup, en_books = _RX

    def sub(m):
        token = m.group(1)
        idx = lookup[token.lower()]
        b = books[idx]
        is_full_name = token.lower() == en_books[idx][0].lower()
        if full or is_full_name:
            return b.get("cite") or b["name"]
        return b["ref"]
    return rx.sub(sub, text)


def localize_date(s: str, months: list[str], lang: str) -> str:
    m = re.fullmatch(r"\s*([A-Z][a-z]+) (\d{1,2}), (\d{4})\s*", s or "")
    en = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]
    if not m or m.group(1) not in en:
        return s
    mon = months[en.index(m.group(1))]
    d, y = int(m.group(2)), m.group(3)
    return f"{d} de {mon} de {y}" if lang == "es" else f"{d}. {mon} {y}"


def _norm_quote_marks(s: str) -> str:
    return s.replace("\u201f", "\u201c")  # ‟ is missing from the web fonts; “ is the same mark


# --- localization -----------------------------------------------------------

def localize(data: dict, code: str, warnings: list[str]):
    """Return (localized data, ui dict {html, js}). English returns the data unchanged."""
    en_ui = load_lang("en")["ui"]
    if code == "en":
        return data, {"html": dict(en_ui["html"]), "js": dict(en_ui["js"])}, None, None

    tr = load_lang(code)
    out = copy.deepcopy(data)
    about_raw = ABOUT_PATH.read_text(encoding="utf-8")
    cur = source_hashes(data, about_raw)
    src = tr.get("_src", {})

    def warn(msg):
        warnings.append(f"[{code}] {msg}")

    # UI
    ui = {"html": dict(en_ui["html"]), "js": dict(en_ui["js"])}
    for part in ("html", "js"):
        for k in en_ui[part]:
            v = tr.get("ui", {}).get(part, {}).get(k)
            if v is None:
                warn(f"missing ui.{part}.{k} (English used)")
            else:
                ui[part][k] = v

    # Map-level text
    tm = tr.get("map", {})
    for key in ("title", "subtitle", "summary", "asOfNote"):
        if key in tm:
            out[key] = tm[key]
        else:
            warn(f"missing map.{key} (English used)")
    if "quote" in tm:
        out["quote"] = {"text": tm["quote"]["text"], "cite": ""}
    else:
        warn("missing map.quote (English used)")
    out["sources"] = tm.get("sources") or out["sources"]
    books = tr.get("books") or []
    if len(books) != 66:
        raise SystemExit(f"{code}.json needs 66 books, has {len(books)}")
    out["quote"]["cite"] = localize_refs(data["quote"]["cite"], books, full=True) if "quote" in tm else data["quote"]["cite"]
    out["asOf"] = localize_date(data.get("asOf", ""), tr.get("months", []), code) if tr.get("months") else data.get("asOf", "")
    out["coverage"] = localize_refs(data.get("coverage", ""), books, full=True)

    for key, label in (("about", "about"), ("asOfNote", "asOfNote"), ("summary", "summary"), ("structure", "structure")):
        if src.get(key) != cur[key]:
            warn(f"STALE {label}: English changed since this translation was stamped")

    # Confidence, eras, threads, overview
    for k, v in data["confidence"].items():
        t = tr.get("confidence", {}).get(k)
        if t:
            out["confidence"][k] = {**v, **t}
        else:
            warn(f"missing confidence.{k}")
    for k in data["eras"]:
        out["eras"][k] = tr.get("eras", {}).get(k) or (warn(f"missing eras.{k}") or data["eras"][k])
    for t in out["threads"]:
        x = tr.get("threads", {}).get(t["id"])
        if x:
            t["label"], t["traces"] = x["label"], x["traces"]
        else:
            warn(f"missing threads.{t['id']}")
    for n in out["overviewNodes"]:
        x = tr.get("overviewNodes", {}).get(n["id"])
        if x:
            n["label"], n["detail"] = x["label"], x["detail"]
        else:
            warn(f"missing overviewNodes.{n['id']}")
    edge_tr = tr.get("edgeLabels", {})
    for e in out["storyEdges"] + out["overviewEdges"]:
        if e.get("label"):
            if e["label"] in edge_tr:
                e["label"] = edge_tr[e["label"]]
            else:
                warn(f"missing edgeLabels[{e['label']!r}]")

    # Patterns
    words, phrases = tr.get("words", {}), tr.get("phrases", {})

    def short(s: str) -> str:
        if s in words:
            return words[s]
        return localize_refs(s, books, full=False)

    def refs(s: str) -> str:
        for a, b in phrases.items():
            s = s.replace(a, b)
        return localize_refs(s, books, full=False)

    pt = tr.get("patterns", {})
    for p in out["patterns"]:
        t = pt.get(p["id"])
        if not t:
            warn(f"missing pattern {p['id']} (English used)")
            p["canon"] = localize_refs(p["canon"], books, full=True)
            for f in REF_FIELDS:
                p[f] = refs(p[f])
            continue
        if src.get("patterns", {}).get(p["id"]) != cur["patterns"][p["id"]]:
            warn(f"STALE pattern {p['id']}: English changed since this translation was stamped")
        for f in PATTERN_TEXT_FIELDS:
            if t.get(f):
                p[f] = t[f]
            else:
                warn(f"pattern {p['id']}: missing {f} (English used)")
        for f in OPTIONAL_PATTERN_TEXT_FIELDS:
            if p.get(f):
                if t.get(f):
                    p[f] = t[f]
                else:
                    warn(f"pattern {p['id']}: missing {f} (English used)")
        en_notes, en_quotes = p["notes"], p["quotes"]
        if len(t.get("notes", [])) >= len(en_notes) and (t.get("notes") or not en_notes):
            p["notes"] = t.get("notes", [])
        else:
            warn(f"pattern {p['id']}: notes not translated (English used)")
        tq = t.get("quotes", [])
        if len(tq) == len(en_quotes):
            newq = []
            for q, x in zip(en_quotes, tq):
                text = x["text"] if isinstance(x, dict) else x
                cite = x.get("cite") if isinstance(x, dict) else None
                newq.append({"text": _norm_quote_marks(text),
                             "cite": cite or localize_refs(q["cite"], books, full=True)})
            p["quotes"] = newq
        else:
            warn(f"pattern {p['id']}: quotes not translated (English used)")
            p["quotes"] = [{"text": q["text"], "cite": localize_refs(q["cite"], books, full=True)} for q in en_quotes]
        p["canon"] = localize_refs(p["canon"], books, full=True)
        for f in REF_FIELDS:
            if t.get(f):
                p[f] = t[f]
            else:
                p[f] = short(p[f]) if f.endswith("Short") else refs(p[f])

    # Ring books: names/abbreviations in the reader's language; `key` stays the English
    # abbreviation so ?ring= links are the same in every language.
    return out, ui, books, tr


def apply_ring(radial: dict, books: list[dict]) -> dict:
    r = copy.deepcopy(radial)
    for i, b in enumerate(r["books"]):
        b["key"] = b["abbr"]
        b["en"] = b["name"]  # English name, kept so ?ring=Exodus also works on the Spanish and Danish pages
        b["name"] = books[i]["name"]
        b["abbr"] = books[i]["abbr"]
    return r


# --- CLI --------------------------------------------------------------------

def check(strict: bool = False, langs=("es", "da")) -> int:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    problems = 0
    for code in langs:
        warns: list[str] = []
        localize(data, code, warns)
        raw = load_about_raw(code)
        if raw is None:
            warns.append(f"[{code}] missing i18n/about.{code}.md")
        for w in warns:
            print(w)
        problems += len(warns)
        if not warns:
            print(f"[{code}] OK: all text translated and current")
    print(f"{problems} issue(s).")
    return 1 if (strict and problems) else 0


def todo(code: str) -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    tr = load_lang(code)
    cur = source_hashes(data, ABOUT_PATH.read_text(encoding="utf-8"))
    src = tr.get("_src", {})
    out: dict = {}
    if src.get("about") != cur["about"]:
        out["about"] = "re-translate i18n/about.%s.md from about.md" % code
    if src.get("asOfNote") != cur["asOfNote"]:
        out["asOfNote"] = data["asOfNote"]
    if src.get("summary") != cur["summary"]:
        out["summary"] = data["summary"]
    if src.get("structure") != cur["structure"]:
        out["structure"] = "title/subtitle/quote/sources/confidence/eras/threads/overview nodes or edge labels changed"
    pats = {}
    for p in data["patterns"]:
        if p["id"] not in tr.get("patterns", {}) or src.get("patterns", {}).get(p["id"]) != cur["patterns"][p["id"]]:
            pats[p["id"]] = {**pattern_source(p), "otRefs": p["otRefs"], "ntRefs": p["ntRefs"],
                             "quote_cites": [q["cite"] for q in p["quotes"]]}
    if pats:
        out["patterns"] = pats
    for part in ("html", "js"):
        for k, v in load_lang("en")["ui"][part].items():
            if k not in tr.get("ui", {}).get(part, {}):
                out.setdefault("ui", {}).setdefault(part, {})[k] = v
    print(json.dumps(out, ensure_ascii=False, indent=2))


def stamp(codes) -> None:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    cur = source_hashes(data, ABOUT_PATH.read_text(encoding="utf-8"))
    for code in codes:
        path = I18N_DIR / f"{code}.json"
        tr = json.loads(path.read_text(encoding="utf-8"))
        tr["_src"] = cur
        path.write_text(json.dumps(tr, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"stamped {path.name}")


def main() -> None:
    sys.path.insert(0, str(ROOT))
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--todo", metavar="LANG")
    ap.add_argument("--stamp", nargs="+", metavar="LANG")
    a = ap.parse_args()
    if a.todo:
        todo(a.todo)
    elif a.stamp:
        stamp(a.stamp)
    else:
        sys.exit(check(strict=a.strict))


if __name__ == "__main__":
    main()
