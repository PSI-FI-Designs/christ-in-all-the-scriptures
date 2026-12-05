#!/usr/bin/env python3
"""Link-preview (og:image) cards for the public map, 1200x630.

Stained-glass style: dark nocturne field, jewel-tone leaded frame, site fonts.
No Typewheel, ring, or other circular motif — typography only.

Usage:
  python3 og_card.py              # write og-v2.png, og-es-v2.png, og-da-v2.png
  python3 og_card.py --out path.png --title "Christ in All" "the Scriptures" \\
      --tagline "Following Christ through every book of the Bible"
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
GF = Path("/usr/share/fonts/truetype/sand-box/google")
FRAUNCES = GF / "Fraunces" / "Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf"
FRAUNCES_IT = GF / "Fraunces" / "Fraunces-Italic-VariableFont_SOFT,WONK,opsz,wght.ttf"
GEIST = GF / "Geist" / "Geist-VariableFont_wght.ttf"

# Twitter summary_large_image
W, H = 1200, 630
OG_VERSION = "v2"
BG, INK, INK_SOFT = (10, 7, 18), (255, 246, 230), (217, 205, 235)
GOLD, MUTED, FAINT, LEAD = (255, 184, 28), (163, 148, 188), (117, 105, 140), (8, 6, 14)
BAND = [
    (42, 108, 255),   # law
    (160, 60, 240),   # hist
    (243, 228, 190),  # poet
    (240, 30, 60),    # proph
    (255, 184, 28),   # gosp
    (163, 180, 200),  # let (silver)
]


def og_filename(code: str = "en") -> str:
    return "og-v2.png" if code == "en" else f"og-{code}-v2.png"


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


def draw_glass_band(d: ImageDraw.ImageDraw, x0: int, y0: int, x1: int, y1: int, panes: int = 28) -> None:
    lead = 2
    d.rectangle((x0 - lead, y0 - lead, x1 + lead, y1 + lead), fill=LEAD)
    pane = (x1 - x0 - lead * (panes - 1)) / panes
    x = float(x0)
    for i in range(panes):
        xa, xb = round(x), round(x + pane)
        d.rectangle((xa, y0, xb, y1), fill=BAND[i % len(BAND)])
        x = xb + lead


def draw_frame(img: Image.Image) -> None:
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), outline=LEAD, width=8)
    d.rectangle((8, 8, W - 9, H - 9), outline=(48, 36, 18), width=1)
    d.rectangle((10, 10, W - 11, H - 11), outline=GOLD, width=1)
    d.rectangle((12, 12, W - 13, H - 13), outline=LEAD, width=2)
    draw_glass_band(d, 18, 16, W - 18, 30, panes=28)
    draw_glass_band(d, 18, H - 30, W - 18, H - 16, panes=28)


def fit_title(draw: ImageDraw.ImageDraw, lines: list[str], width: int) -> tuple[ImageFont.FreeTypeFont, int]:
    for size in (92, 86, 80, 74, 68, 62, 56):
        fnt = font(FRAUNCES, size, [min(size, 96), 600, 40, 0])
        if all(draw.textlength(ln, font=fnt) <= width for ln in lines):
            return fnt, size
    return font(FRAUNCES, 52, [52, 600, 40, 0]), 52


def make_og(
    out: Path,
    title_lines: list[str],
    tagline: str,
    eyebrow: str | None = None,
) -> None:
    title_lines = [ln.strip() for ln in title_lines if ln and ln.strip()]
    tagline = tagline.strip()

    img = Image.new("RGB", (W, H), BG)
    glow = Image.new("RGB", (W, H), BG)
    gd = ImageDraw.Draw(glow)
    # Soft field glow only — not a ring or wheel.
    gd.ellipse((180, 80, 1020, 560), fill=(48, 22, 86))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(110)), 0.88)

    draw_frame(img)
    d = ImageDraw.Draw(img)

    col_w = 1000
    title_f, tsize = fit_title(d, title_lines, col_w)
    title_gap = int(tsize * 1.12)
    tag_f = font(FRAUNCES_IT, 30, [30, 400, 40, 0])
    tag_lines = wrap(d, tagline, tag_f, 920)
    if len(tag_lines) > 2:
        tag_f = font(FRAUNCES_IT, 26, [26, 400, 40, 0])
        tag_lines = wrap(d, tagline, tag_f, 920)
    brow_f = font(GEIST, 16, [600]) if eyebrow else None

    title_h = (len(title_lines) - 1) * title_gap + tsize
    tag_h = (len(tag_lines) - 1) * 40 + 30
    brow_h = 28 if eyebrow else 0
    block_h = brow_h + title_h + 22 + 3 + 28 + tag_h
    y = 48 + max(0, ((H - 48 - 52) - block_h) // 2)

    cx = W / 2
    if eyebrow:
        d.text((cx, y), eyebrow.upper(), font=brow_f, fill=GOLD, anchor="mt")
        y += brow_h

    for ln in title_lines:
        d.text((cx, y), ln, font=title_f, fill=INK, anchor="mt")
        y += title_gap

    rule_y = y + 18
    d.line((cx - 44, rule_y, cx + 44, rule_y), fill=GOLD, width=3)
    y = rule_y + 26
    for ln in tag_lines:
        d.text((cx, y), ln, font=tag_f, fill=INK_SOFT, anchor="mt")
        y += 40

    credit_f = font(GEIST, 12, [400])
    d.text((W - 40, H - 48), "© PSI-FI Designs", font=credit_f, fill=FAINT, anchor="rs")

    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"wrote {out} {img.size[0]}x{img.size[1]} {out.stat().st_size} bytes")


def render_from_i18n(root: Path | None = None) -> list[Path]:
    root = root or ROOT
    written = []
    for code in ("en", "es", "da"):
        ui = json.loads((root / "i18n" / f"{code}.json").read_text())["ui"]["html"]
        path = root / og_filename(code)
        make_og(
            path,
            [ui["hero_line1"], ui["hero_line2"]],
            ui["og_tagline"],
            ui.get("og_eyebrow"),
        )
        written.append(path)
    return written


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out", type=Path)
    p.add_argument("--title", nargs="+")
    p.add_argument("--tagline")
    p.add_argument("--eyebrow")
    args = p.parse_args(argv[1:])
    if args.out or args.title or args.tagline:
        if not (args.out and args.title and args.tagline):
            raise SystemExit("use --out, --title, and --tagline together, or no args to render all languages")
        make_og(args.out, args.title, args.tagline, args.eyebrow)
    else:
        render_from_i18n()


if __name__ == "__main__":
    main(sys.argv)
