"""Stained-glass art helpers shared by the OG image and the daily post card.

Draws the Book ring (flat jewel-tone panes, fine lead, thin bright connection
lines) with PIL, from the same payload the website uses. Build-time only.
"""

from __future__ import annotations

import math

from PIL import Image, ImageDraw, ImageFilter

SEC = {
    "law": (42, 108, 255), "hist": (160, 60, 240), "poet": (243, 228, 190),
    "proph": (240, 30, 60), "gosp": (255, 184, 28), "let": (163, 180, 200),
}
DIM = {
    "law": (18, 41, 107), "hist": (51, 18, 87), "poet": (74, 64, 40),
    "proph": (90, 16, 32), "gosp": (79, 58, 8), "let": (40, 48, 60),
}
CONF = {"explicit": (77, 255, 160), "strong": (255, 210, 63), "suggestive": (201, 216, 255)}
LEAD = (8, 6, 14)
DISC = (12, 9, 20)


def section(i: int) -> str:
    if i <= 4: return "law"
    if i <= 16: return "hist"
    if i <= 21: return "poet"
    if i <= 38: return "proph"
    if i <= 43: return "gosp"
    return "let"


def ring_image(radial: dict, sel: int = 0, size: int = 720, ss: int = 3,
               only: set[str] | None = None, line_w: float = 1.4,
               chapters: tuple[int, int] | None = None) -> Image.Image:
    """Return an RGBA image (size x size) of the ring with `sel` at the bottom.

    `only`: if given, just these pattern ids are drawn bright; the rest are ghosted.
    `chapters`: if given, (lo, hi) inclusive on the selected book; links whose
    selected-book endpoint falls outside that range are omitted, and ticks
    in the range are highlighted. None keeps the full-book wheel.
    """
    S = size * ss
    books, edges = radial["books"], radial["edges"]
    N = len(books)
    cx = cy = S / 2
    rOut = S / 2 - 6 * ss
    band = max(20 * ss, min(40 * ss, S * 0.055))
    rIn = rOut - band
    rEnd = rIn - 4 * ss
    SEL_START, SEL_SPAN, REST_START, REST_SPAN = 120, 120, 240, 240
    REST_EACH = REST_SPAN / (N - 1)

    def pt(deg, r):
        a = math.radians(deg)
        return (cx + r * math.sin(a), cy - r * math.cos(a))

    def ring_poly(a0, a1, r0, r1):
        n = max(3, int(abs(a1 - a0) / 1.0) + 2)
        outer = [pt(a0 + (a1 - a0) * i / n, r1) for i in range(n + 1)]
        inner = [pt(a1 - (a1 - a0) * i / n, r0) for i in range(n + 1)]
        return outer + inner

    lines = []
    for e in edges:
        if e["a"]["b"] == sel:
            lines.append((e["p"], e["c"], e["a"], e["z"]))
        elif e["z"]["b"] == sel:
            lines.append((e["p"], e["c"], e["z"], e["a"]))
    if chapters is not None:
        lo_c, hi_c = chapters
        lines = [l for l in lines if not (l[2]["t"] < lo_c or l[2]["f"] > hi_c)]
    live = [l for l in lines if only is None or l[0] in only]
    connected = {l[3]["b"] for l in live}
    slot = {(sel + 1 + k) % N: REST_START + k * REST_EACH for k in range(N - 1)}

    base = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(base)
    d.ellipse((cx - rIn, cy - rIn, cx + rIn, cy + rIn), fill=DISC + (255,))
    for b in range(N):
        if b == sel:
            continue
        a0 = slot[b]
        col = SEC[section(b)] if b in connected else DIM[section(b)]
        d.polygon(ring_poly(a0, a0 + REST_EACH, rIn, rOut), fill=col + (255,), outline=LEAD + (255,))
    d.polygon(ring_poly(SEL_START, SEL_START + SEL_SPAN, rIn, rOut), fill=SEC["gosp"] + (255,), outline=LEAD + (255,))
    n = books[sel]["ch"]
    for c in range(1, n + 1):
        a = SEL_START + ((c - 0.5) / n) * SEL_SPAN
        x0, y0 = pt(a, rIn)
        x1, y1 = pt(a, rIn + band * 0.36)
        d.line((x0, y0, x1, y1), fill=LEAD + (255,), width=max(1, ss // 2))
    if chapters is not None:
        lo_c, hi_c = max(1, chapters[0]), min(n, chapters[1])
        if lo_c <= hi_c:
            cream = (255, 236, 180, 255)
            a0 = SEL_START + ((lo_c - 1) / n) * SEL_SPAN
            a1 = SEL_START + (hi_c / n) * SEL_SPAN
            npts = max(8, int(abs(a1 - a0)) + 2)
            arc = [pt(a0 + (a1 - a0) * i / (npts - 1), rIn + 1.2 * ss) for i in range(npts)]
            d.line(arc, fill=cream, width=max(2, ss), joint="curve")
            for c in range(lo_c, hi_c + 1):
                a = SEL_START + ((c - 0.5) / n) * SEL_SPAN
                x0, y0 = pt(a, rIn)
                x1, y1 = pt(a, rIn + band * 0.62)
                d.line((x0, y0, x1, y1), fill=cream, width=max(2, ss // 2 + 1))
    d.ellipse((cx - rOut, cy - rOut, cx + rOut, cy + rOut), outline=LEAD + (255,), width=2 * ss)
    d.ellipse((cx - rIn, cy - rIn, cx + rIn, cy + rIn), outline=LEAD + (255,), width=ss)

    lay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lay)
    ghost = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(ghost)
    order = {"suggestive": 0, "strong": 1, "explicit": 2}
    for p, c, s_, o_ in sorted(lines, key=lambda l: order[l[1]]):
        mid = lambda r: (r["f"] + r["t"]) / 2
        aS = SEL_START + ((mid(s_) - 0.5) / n) * SEL_SPAN
        oN = books[o_["b"]]["ch"]
        inset = 0.4
        aO = slot[o_["b"]] + inset + ((mid(o_) - 0.5) / oN) * (REST_EACH - 2 * inset)
        P1, P2 = pt(aS, rEnd), pt(aO, rEnd)
        dd = abs(aS - aO) % 360
        if dd > 180:
            dd = 360 - dd
        k = 0.85 - 0.68 * (dd / 180)
        C1 = (cx + (P1[0] - cx) * k, cy + (P1[1] - cy) * k)
        C2 = (cx + (P2[0] - cx) * k, cy + (P2[1] - cy) * k)
        pts = []
        for i in range(0, 121):
            t = i / 120
            u = 1 - t
            pts.append((u**3 * P1[0] + 3 * u * u * t * C1[0] + 3 * u * t * t * C2[0] + t**3 * P2[0],
                        u**3 * P1[1] + 3 * u * u * t * C1[1] + 3 * u * t * t * C2[1] + t**3 * P2[1]))
        bright = only is None or p in only
        col = CONF[c]
        w = int(round(line_w * ss * (1.5 if (only is not None and bright) else 1)))
        target, dr = (ld, lay) if bright else (gd, ghost)
        if c == "suggestive":
            for i in range(0, 120, 1):
                if (i // 6) % 2 == 0:
                    target.line((pts[i], pts[i + 1]), fill=col + (255,), width=w)
        else:
            target.line(pts, fill=col + (255,), width=w, joint="curve")
    ghost.putalpha(ghost.getchannel("A").point(lambda v: int(v * 0.14)))
    glow = lay.filter(ImageFilter.GaussianBlur(2.2 * ss))
    glow.putalpha(glow.getchannel("A").point(lambda v: int(v * 0.55)))
    out = Image.alpha_composite(base, ghost)
    out = Image.alpha_composite(out, glow)
    out = Image.alpha_composite(out, lay)
    return out.resize((size, size), Image.LANCZOS)


def emblem_image(size: int = 96, ss: int = 4) -> Image.Image:
    S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = S / 2
    names = ["law", "hist", "proph", "gosp"]
    for i in range(12):
        a0, a1 = i * 30 + 1.5, i * 30 + 28.5
        r0, r1 = S * 0.17, S * 0.48
        pts = []
        for j in range(9):
            a = math.radians(a0 + (a1 - a0) * j / 8)
            pts.append((c + r1 * math.sin(a), c - r1 * math.cos(a)))
        for j in range(9):
            a = math.radians(a1 - (a1 - a0) * j / 8)
            pts.append((c + r0 * math.sin(a), c - r0 * math.cos(a)))
        d.polygon(pts, fill=SEC[names[i % 4]] + (255,), outline=LEAD + (255,))
    d.ellipse((c - S * 0.14, c - S * 0.14, c + S * 0.14, c + S * 0.14), fill=SEC["gosp"] + (255,), outline=LEAD + (255,), width=ss)
    d.ellipse((c - S * 0.485, c - S * 0.485, c + S * 0.485, c + S * 0.485), outline=LEAD + (255,), width=2 * ss)
    return img.resize((size, size), Image.LANCZOS)
