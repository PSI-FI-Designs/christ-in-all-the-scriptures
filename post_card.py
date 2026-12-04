#!/usr/bin/env python3
"""Daily post card (1200x675) in the stained-glass style. Draft artwork only.

Usage: python3 post_card.py "Quote text" "Genesis 15:6 (ESV)" out.png
Text is drawn with the bundled-style fonts (Fraunces + Geist), never generated as pixels.
Credit line is "Christ in All the Scriptures" only.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import glassart

GF = Path("/usr/share/fonts/truetype/sand-box/google")
FRAUNCES = GF / "Fraunces" / "Fraunces-VariableFont_SOFT,WONK,opsz,wght.ttf"
FRAUNCES_IT = GF / "Fraunces" / "Fraunces-Italic-VariableFont_SOFT,WONK,opsz,wght.ttf"
GEIST = GF / "Geist" / "Geist-VariableFont_wght.ttf"
BG, INK, GOLD = (10, 7, 18), (255, 246, 230), (255, 184, 28)


def font(path, size, axes):
    f = ImageFont.truetype(str(path), size=size)
    f.set_variation_by_axes(axes)
    return f


def wrap(draw, text, fnt, width):
    out, line = [], ""
    for w in text.split():
        t = f"{line} {w}".strip()
        if draw.textlength(t, font=fnt) <= width:
            line = t
        else:
            out.append(line)
            line = w
    return out + [line]


def make_card(quote: str, cite: str, out: Path) -> None:
    W, H = 1200, 675
    img = Image.new("RGB", (W, H), BG)
    glow = Image.new("RGB", (W, H), BG)
    ImageDraw.Draw(glow).ellipse((380, 120, 820, 560), fill=(44, 20, 80))
    img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(110)), 0.9)
    d = ImageDraw.Draw(img)
    q = font(FRAUNCES_IT, 52, [40, 400, 40, 0])
    c = font(GEIST, 21, [600])
    lines = wrap(d, "\u201c" + quote + "\u201d", q, 900)
    y = 270 - (len(lines) - 1) * 36
    for ln in lines:
        d.text((W / 2, y), ln, font=q, fill=INK, anchor="mm")
        y += 72
    d.line((W / 2 - 40, y + 14, W / 2 + 40, y + 14), fill=GOLD, width=3)
    d.text((W / 2, y + 56), cite.upper(), font=c, fill=GOLD, anchor="mm")
    emb = glassart.emblem_image(44)
    img.paste(emb, (W // 2 - 22, 566), emb)
    d.text((W / 2 + 40, 588), "Christ in All the Scriptures", font=font(GEIST, 18, [500]), fill=(163, 148, 188), anchor="lm")
    img.save(out, "PNG", optimize=True)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    make_card(sys.argv[1], sys.argv[2], Path(sys.argv[3]))
