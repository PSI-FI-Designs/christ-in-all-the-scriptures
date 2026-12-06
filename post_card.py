#!/usr/bin/env python3
"""Daily X verse card (1200x675) in the public map's stained-glass Typewheel style.

Usage:
  python3 post_card.py "Quote text" "Hebrews 7:25 (ESV)" out.png
  python3 post_card.py --book Genesis "Quote text" "Hebrews 7:25 (ESV)" out.png
  python3 post_card.py --chapters 24-35 "Quote text" "John 1:51 (ESV)" out.png
  python3 post_card.py --book Genesis --chapters 22 "Quote" "Genesis 22:8 (ESV)" out.png

--chapters A-B (or a single chapter N) draws only Typewheel links whose
OT source in the selected book falls in that chapter range. Other links
are omitted. The outer book ring stays; chapter ticks in the range are
highlighted, and a small "Genesis 24–35" label sits in the Typewheel credit.
Without --chapters the card is unchanged.

The Typewheel is drawn from public-map/data/map.json (same payload as the site).
Typography is Fraunces + Geist, never raster-generated lettering.
Footer is "Christ in All the Scriptures" plus a tiny "© PSI-FI Designs".
Do not put personal names or accounts on the card.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import glassart
from radial import BOOKS, build_radial

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "data" / "map.json"
GF = Path("/usr/share/fonts/truetype/sand-box/google")
FRAUNCES_IT = GF / "Fraunces" / "Fraunces-Italic-VariableFont_SOFT,WONK,opsz,wght.ttf"
GEIST = GF / "Geist" / "Geist-VariableFont_wght.ttf"

W, H = 1200, 675
BG, INK, INK_SOFT = (10, 7, 18), (255, 246, 230), (217, 205, 235)
GOLD, GOLD_TEXT = (255, 184, 28), (255, 211, 107)
MUTED, FAINT, LEAD = (163, 148, 188), (117, 105, 140), (8, 6, 14)
# Slim clerestory band: Law, History, Poetry, Prophets, Gospels, Letters.
BAND = [
    glassart.SEC["law"],
    glassart.SEC["hist"],
    glassart.SEC["poet"],
    glassart.SEC["proph"],
    glassart.SEC["gosp"],
    glassart.SEC["let"],
]


def font(path: Path, size: float, axes: list[float]) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(path), size=size)
    try:
        f.set_variation_by_axes(axes)
    except Exception:
        pass
    return f


def wrap(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.FreeTypeFont, width: int) -> list[str]:
    out, line = [], ""
    for w in text.split():
        t = f"{line} {w}".strip()
        if draw.textlength(t, font=fnt) <= width:
            line = t
        else:
            if line:
                out.append(line)
            line = w
    if line:
        out.append(line)
    return out


def book_index(name: str) -> int:
    key = name.strip().lower()
    for i, (n, abbr, *_rest) in enumerate(BOOKS):
        if n.lower() == key or abbr.lower() == key:
            return i
    raise SystemExit(f"unknown book: {name}")


def parse_chapters(spec: str) -> tuple[int, int]:
    raw = spec.strip().replace("–", "-").replace("—", "-").replace("−", "-")
    try:
        if "-" in raw:
            a, b = raw.split("-", 1)
            lo, hi = int(a.strip()), int(b.strip())
        else:
            lo = hi = int(raw)
    except ValueError:
        raise SystemExit(f"invalid --chapters: {spec}")
    if lo < 1 or hi < lo:
        raise SystemExit(f"invalid --chapters: {spec}")
    return lo, hi


def chapter_label(book: str, chapters: tuple[int, int]) -> str:
    lo, hi = chapters
    if lo == hi:
        return f"{book} {lo}"
    return f"{book} {lo}–{hi}"


def load_radial() -> dict:
    data = json.loads(DATA_PATH.read_text())
    radial, _warns = build_radial(data)
    return radial


def count_filtered_links(radial: dict, sel: int, chapters: tuple[int, int]) -> int:
    lo, hi = chapters
    n = 0
    for e in radial["edges"]:
        for end in (e["a"], e["z"]):
            if end["b"] == sel and not (end["t"] < lo or end["f"] > hi):
                n += 1
                break
    return n


def fit_quote(draw: ImageDraw.ImageDraw, quote: str, width: int) -> tuple[ImageFont.FreeTypeFont, list[str], int]:
    # Prefer two large lines for phone readability; allow three, then shrink.
    for size, max_lines in ((60, 2), (58, 2), (56, 2), (54, 2), (54, 3), (50, 3), (46, 3), (42, 4)):
        fnt = font(FRAUNCES_IT, size, [min(size, 72), 450, 30, 0])
        lines = wrap(draw, quote, fnt, width)
        if len(lines) <= max_lines:
            return fnt, lines, size
    fnt = font(FRAUNCES_IT, 40, [40, 450, 30, 0])
    return fnt, wrap(draw, quote, fnt, width), 40


def draw_glass_band(d: ImageDraw.ImageDraw, x0: int, y0: int, x1: int, y1: int, panes: int = 24) -> None:
    """A fine-leaded modern clerestory of jewel-tone panes."""
    lead = 2
    d.rectangle((x0 - lead, y0 - lead, x1 + lead, y1 + lead), fill=LEAD)
    inner_w = x1 - x0
    pane = (inner_w - lead * (panes - 1)) / panes
    x = float(x0)
    for i in range(panes):
        xa, xb = round(x), round(x + pane)
        d.rectangle((xa, y0, xb, y1), fill=BAND[i % len(BAND)])
        x = xb + lead


def draw_frame(img: Image.Image) -> None:
    d = ImageDraw.Draw(img)
    # Outer lead came and a slim inner gold hairline.
    d.rectangle((0, 0, W - 1, H - 1), outline=LEAD, width=8)
    d.rectangle((8, 8, W - 9, H - 9), outline=(48, 36, 18), width=1)
    d.rectangle((10, 10, W - 11, H - 11), outline=GOLD, width=1)
    d.rectangle((12, 12, W - 13, H - 13), outline=LEAD, width=2)
    # Top and bottom stained-glass bands, inset from the came.
    draw_glass_band(d, 18, 16, W - 18, 30, panes=28)
    draw_glass_band(d, 18, H - 30, W - 18, H - 16, panes=28)


def make_card(
    quote: str,
    cite: str,
    out: Path,
    book: str = "Genesis",
    chapters: tuple[int, int] | None = None,
) -> None:
    quote = quote.strip()
    if not (quote.startswith("“") or quote.startswith('"') or quote.startswith("‘")):
        quote = "“" + quote + "”"
    quote = quote.replace('"', "“", 1).replace('"', "”")

    sel = book_index(book)
    radial = load_radial()

    img = Image.new("RGB", (W, H), BG)
    glow = Image.new("RGB", (W, H), BG)
    gd = ImageDraw.Draw(glow)
    gd.ellipse((560, 20, 1200, 680), fill=(48, 22, 86))
    gd.ellipse((760, 400, 1100, 640), fill=(56, 40, 10))  # warm lift under the Genesis arc
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(90)), 0.88)

    ring_size = 496
    ring = glassart.ring_image(radial, sel=sel, size=ring_size, chapters=chapters)
    # A soft violet drop-shadow, like the live Typewheel.
    shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    rx, ry = 668, 86
    sd.ellipse((rx + 20, ry + 20, rx + ring_size - 20, ry + ring_size - 20), fill=(142, 70, 210, 70))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28))
    img = Image.alpha_composite(img.convert("RGBA"), shadow).convert("RGB")
    img.paste(ring, (rx, ry), ring)

    draw_frame(img)
    d = ImageDraw.Draw(img)

    # Left column typography, sized to sit beside the Typewheel.
    col_x, col_w = 52, 600
    qfont, lines, qsize = fit_quote(d, quote, col_w)
    line_gap = int(qsize * 1.24)
    block_h = (len(lines) - 1) * line_gap + qsize
    # Quote + rule + citation, vertically centered against the wheel, above the footer.
    extra = 18 + 3 + 28 + 24
    avail_top, avail_bot = 64, 560
    y = avail_top + max(0, ((avail_bot - avail_top) - (block_h + extra)) // 2)

    for ln in lines:
        d.text((col_x, y), ln, font=qfont, fill=INK, anchor="ls")
        y += line_gap

    rule_y = y + 22
    d.line((col_x, rule_y, col_x + 88, rule_y), fill=GOLD, width=3)

    cfont = font(GEIST, 22, [600])
    d.text((col_x, rule_y + 28), cite.upper(), font=cfont, fill=GOLD, anchor="ls")

    # Footer: site emblem + title, plus a discreet Typewheel credit.
    emb = glassart.emblem_image(36)
    foot_y = 598
    img.paste(emb, (col_x, foot_y - 6), emb)
    ffont = font(GEIST, 18, [500])
    d.text((col_x + 48, foot_y + 12), "Christ in All the Scriptures", font=ffont, fill=MUTED, anchor="ls")

    name_f = font(GEIST, 12, [400])
    mark_f = font(GEIST, 10, [400])
    # Right-aligned under the wheel, inside the glass band, matching the Typewheel credit.
    credit_y = 598
    mark = "© PSI-FI Designs"
    name = "Typewheel"
    mark_w = d.textlength(mark, font=mark_f)
    name_x = W - 40 - mark_w - 8
    d.text((W - 40, credit_y + 16), mark, font=mark_f, fill=FAINT, anchor="rs")
    d.text((name_x, credit_y + 15), name, font=name_f, fill=MUTED, anchor="rs")
    if chapters is not None:
        label = chapter_label(book, chapters)
        name_w = d.textlength(name, font=name_f)
        d.text((name_x - name_w - 14, credit_y + 15), label, font=name_f, fill=MUTED, anchor="rs")

    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    extra = ""
    if chapters is not None:
        n_links = count_filtered_links(radial, sel, chapters)
        extra = f" · {n_links} links ({chapter_label(book, chapters)})"
    print(f"wrote {out} {img.size[0]}x{img.size[1]} {out.stat().st_size} bytes{extra}")


def main(argv: list[str]) -> None:
    args = argv[1:]
    book = "Genesis"
    chapters = None
    rest: list[str] = []
    i = 0
    while i < len(args):
        if args[i] == "--book":
            if i + 1 >= len(args):
                raise SystemExit(__doc__)
            book, i = args[i + 1], i + 2
        elif args[i] == "--chapters":
            if i + 1 >= len(args):
                raise SystemExit(__doc__)
            chapters, i = parse_chapters(args[i + 1]), i + 2
        elif args[i].startswith("--"):
            raise SystemExit(__doc__)
        else:
            rest.append(args[i])
            i += 1
    if len(rest) != 3:
        raise SystemExit(__doc__)
    make_card(rest[0], rest[1], Path(rest[2]), book=book, chapters=chapters)


if __name__ == "__main__":
    main(sys.argv)
