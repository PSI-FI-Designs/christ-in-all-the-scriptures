"""Build-time data for the Book ring.

Derives a small payload (66 books + inter-book edges) from data/map.json.
Nothing here is hand-maintained: edges come from each pattern's otRefs/ntRefs.
"""

from __future__ import annotations

import re

# (name, short label, chapter count, testament) in canonical (Protestant) order.
BOOKS = [
    ("Genesis", "Gen", 50, "OT"), ("Exodus", "Exo", 40, "OT"), ("Leviticus", "Lev", 27, "OT"),
    ("Numbers", "Num", 36, "OT"), ("Deuteronomy", "Deu", 34, "OT"), ("Joshua", "Jos", 24, "OT"),
    ("Judges", "Jdg", 21, "OT"), ("Ruth", "Rut", 4, "OT"), ("1 Samuel", "1Sa", 31, "OT"),
    ("2 Samuel", "2Sa", 24, "OT"), ("1 Kings", "1Ki", 22, "OT"), ("2 Kings", "2Ki", 25, "OT"),
    ("1 Chronicles", "1Ch", 29, "OT"), ("2 Chronicles", "2Ch", 36, "OT"), ("Ezra", "Ezr", 10, "OT"),
    ("Nehemiah", "Neh", 13, "OT"), ("Esther", "Est", 10, "OT"), ("Job", "Job", 42, "OT"),
    ("Psalms", "Psa", 150, "OT"), ("Proverbs", "Pro", 31, "OT"), ("Ecclesiastes", "Ecc", 12, "OT"),
    ("Song of Solomon", "Son", 8, "OT"), ("Isaiah", "Isa", 66, "OT"), ("Jeremiah", "Jer", 52, "OT"),
    ("Lamentations", "Lam", 5, "OT"), ("Ezekiel", "Eze", 48, "OT"), ("Daniel", "Dan", 12, "OT"),
    ("Hosea", "Hos", 14, "OT"), ("Joel", "Joe", 3, "OT"), ("Amos", "Amo", 9, "OT"),
    ("Obadiah", "Oba", 1, "OT"), ("Jonah", "Jon", 4, "OT"), ("Micah", "Mic", 7, "OT"),
    ("Nahum", "Nah", 3, "OT"), ("Habakkuk", "Hab", 3, "OT"), ("Zephaniah", "Zep", 3, "OT"),
    ("Haggai", "Hag", 2, "OT"), ("Zechariah", "Zec", 14, "OT"), ("Malachi", "Mal", 4, "OT"),
    ("Matthew", "Mat", 28, "NT"), ("Mark", "Mar", 16, "NT"), ("Luke", "Luk", 24, "NT"),
    ("John", "Joh", 21, "NT"), ("Acts", "Act", 28, "NT"), ("Romans", "Rom", 16, "NT"),
    ("1 Corinthians", "1Co", 16, "NT"), ("2 Corinthians", "2Co", 13, "NT"), ("Galatians", "Gal", 6, "NT"),
    ("Ephesians", "Eph", 6, "NT"), ("Philippians", "Php", 4, "NT"), ("Colossians", "Col", 4, "NT"),
    ("1 Thessalonians", "1Th", 5, "NT"), ("2 Thessalonians", "2Th", 3, "NT"), ("1 Timothy", "1Ti", 6, "NT"),
    ("2 Timothy", "2Ti", 4, "NT"), ("Titus", "Tit", 3, "NT"), ("Philemon", "Phm", 1, "NT"),
    ("Hebrews", "Heb", 13, "NT"), ("James", "Jas", 5, "NT"), ("1 Peter", "1Pe", 5, "NT"),
    ("2 Peter", "2Pe", 3, "NT"), ("1 John", "1Jn", 5, "NT"), ("2 John", "2Jn", 1, "NT"),
    ("3 John", "3Jn", 1, "NT"), ("Jude", "Jud", 1, "NT"), ("Revelation", "Rev", 22, "NT"),
]
assert len(BOOKS) == 66

# Aliases used in map.json references (plus common variants), case-insensitive.
_ALIASES = {
    "Genesis": ["Gen", "Gn"], "Exodus": ["Exod", "Ex"], "Leviticus": ["Lev"],
    "Numbers": ["Num"], "Deuteronomy": ["Deut", "Dt"], "Joshua": ["Josh"],
    "Judges": ["Judg"], "Ruth": [], "1 Samuel": ["1 Sam", "1Sam"], "2 Samuel": ["2 Sam", "2Sam"],
    "1 Kings": ["1 Kgs", "1Kgs"], "2 Kings": ["2 Kgs", "2Kgs"],
    "1 Chronicles": ["1 Chron", "1 Chr"], "2 Chronicles": ["2 Chron", "2 Chr"],
    "Ezra": [], "Nehemiah": ["Neh"], "Esther": ["Esth"], "Job": [],
    "Psalms": ["Psalm", "Ps", "Pss"], "Proverbs": ["Prov"], "Ecclesiastes": ["Eccl"],
    "Song of Solomon": ["Song of Songs", "Song"], "Isaiah": ["Isa"], "Jeremiah": ["Jer"],
    "Lamentations": ["Lam"], "Ezekiel": ["Ezek"], "Daniel": ["Dan"], "Hosea": ["Hos"],
    "Joel": [], "Amos": [], "Obadiah": ["Obad"], "Jonah": [], "Micah": ["Mic"],
    "Nahum": ["Nah"], "Habakkuk": ["Hab"], "Zephaniah": ["Zeph"], "Haggai": ["Hag"],
    "Zechariah": ["Zech"], "Malachi": ["Mal"], "Matthew": ["Matt", "Mt"], "Mark": ["Mk"],
    "Luke": ["Lk"], "John": ["Jn"], "Acts": [], "Romans": ["Rom"],
    "1 Corinthians": ["1 Cor", "1Cor"], "2 Corinthians": ["2 Cor", "2Cor"],
    "Galatians": ["Gal"], "Ephesians": ["Eph"], "Philippians": ["Phil"],
    "Colossians": ["Col"], "1 Thessalonians": ["1 Thess", "1Thess"],
    "2 Thessalonians": ["2 Thess", "2Thess"], "1 Timothy": ["1 Tim", "1Tim"],
    "2 Timothy": ["2 Tim", "2Tim"], "Titus": [], "Philemon": ["Phlm"], "Hebrews": ["Heb"],
    "James": ["Jas"], "1 Peter": ["1 Pet", "1Pet"], "2 Peter": ["2 Pet", "2Pet"],
    "1 John": ["1 Jn", "1Jn"], "2 John": ["2 Jn", "2Jn"], "3 John": ["3 Jn", "3Jn"],
    "Jude": [], "Revelation": ["Rev"],
}

_ALIAS_LIST = sorted(
    ((a.lower(), i) for i, (name, *_rest) in enumerate(BOOKS) for a in [name, *_ALIASES[name]]),
    key=lambda x: len(x[0]),
    reverse=True,
)

_CV = re.compile(r"(\d+)(?:\s*:\s*(\d+)(?:\s*-\s*(\d+))?|\s*-\s*(\d+))?")


def _match_book(s: str, pos: int):
    low = s[pos:].lower()
    for alias, idx in _ALIAS_LIST:
        if low.startswith(alias):
            end = pos + len(alias)
            if end == len(s) or not s[end].isalpha():
                return idx, end
    return None, pos


def parse_refs(field: str):
    """Parse 'Gen 12:1, 4; 11:4; Isa 61:10' into [(book_idx, ch_from, ch_to)] (unique).

    Verse detail is dropped: the ring places endpoints by chapter. Returns
    (anchors, notes) where notes lists anything that could not be parsed.
    """
    s = (field or "").replace("–", "-").replace("—", "-").replace("−", "-")
    n = len(s)
    anchors, notes = [], []
    book = None
    last_ch = None
    last_verse = False
    i = 0

    def skip(i):
        while i < n and s[i] in " \t\r\n;,":
            i += 1
        return i

    def skip_to_semicolon(i):
        j = s.find(";", i)
        return n if j == -1 else j + 1

    i = skip(0)
    while i < n:
        if s[i] == "(":
            j = s.find(")", i)
            i = skip(n if j == -1 else j + 1)
            continue
        idx, end = _match_book(s, i)
        if idx is not None:
            book, last_ch, last_verse = idx, None, False
            i = skip(end)
            continue
        m = _CV.match(s, i)
        if m and book is not None:
            a = int(m.group(1))
            if m.group(2) is None and last_verse and last_ch is not None:
                # additional verse(s) in the previous chapter ("15:22, 45-49")
                pass
            elif m.group(2) is not None:
                anchors.append((book, a, a))
                last_ch, last_verse = a, True
            elif BOOKS[book][2] == 1:
                # one-chapter book (Jude 14-15): bare numbers are verses
                anchors.append((book, 1, 1))
                last_ch, last_verse = 1, True
            elif m.group(4) is not None:
                anchors.append((book, a, int(m.group(4))))
                last_ch, last_verse = a, False
            else:
                anchors.append((book, a, a))
                last_ch, last_verse = a, False
            i = skip(m.end())
            continue
        # Prose inside a reference field: note it and skip to the next ';'.
        j = skip_to_semicolon(i)
        notes.append(s[i:j].strip(" ;,."))
        i = skip(j)
    seen, uniq = set(), []
    for a in anchors:
        if a not in seen:
            seen.add(a)
            uniq.append(a)
    return uniq, [x for x in notes if x]


def build_radial(data: dict) -> tuple[dict, list[str]]:
    warnings: list[str] = []
    edges = []
    seen = set()
    for p in data["patterns"]:
        a_refs, a_notes = parse_refs(p.get("otRefs", ""))
        b_refs, b_notes = parse_refs(p.get("ntRefs", ""))
        for note in a_notes + b_notes:
            warnings.append(f"{p['id']}: ignored text in refs: {note!r}")
        for field, refs in (("otRefs", a_refs), ("ntRefs", b_refs)):
            for (bk, c0, c1) in refs:
                top = BOOKS[bk][2]
                if c0 < 1 or c1 > top or c1 < c0:
                    warnings.append(f"{p['id']}: {BOOKS[bk][0]} {c0}-{c1} outside 1-{top} ({field})")
        # A ref that repeats a "fulfillment" anchor on the first side adds nothing.
        b_keys = {(bk, c0, c1) for (bk, c0, c1) in b_refs}
        a_refs = [r for r in a_refs if r not in b_keys]
        if not a_refs or not b_refs:
            if not b_refs:
                warnings.append(f"{p['id']}: no second end (empty ntRefs); no ring line")
        pairs = [(a, b) for a in a_refs for b in b_refs]
        # Within the first side, different books also relate (Gen 14 and Ps 110).
        pairs += [(a, b) for i, a in enumerate(a_refs) for b in a_refs[i + 1:] if a[0] != b[0]]
        for a, b in pairs:
            if a[0] == b[0]:
                continue  # same book: not an inter-book line
            key = (p["id"], *sorted([a, b]))
            if key in seen:
                continue
            seen.add(key)
            edges.append({
                "p": p["id"], "c": p["confidence"],
                # t = a type of Christ (no leadsToChrist note); l = another kind of line to him.
                "k": "l" if p.get("leadsToChrist") else "t",
                "a": {"b": a[0], "f": a[1], "t": a[2]},
                "z": {"b": b[0], "f": b[1], "t": b[2]},
            })
    radial = {
        "books": [{"name": n, "abbr": ab, "ch": ch, "t": t} for (n, ab, ch, t) in BOOKS],
        "edges": edges,
    }
    return radial, warnings
