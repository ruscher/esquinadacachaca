"""Extract the official brand vectors from the identity PDFs into public/brand/.

The PDFs are the source of truth: pages are converted with pdftocairo, cropped to
their drawing with Inkscape, coordinates rounded to 0.1 user units (about 0.05 px
at the largest size the site uses) and the brand greens (Inkscape writes them as
hex) replaced by `currentColor`, so one file serves every color variant.

Usage: python3 -I scripts/extract_brand.py <logo.pdf> <manual.pdf>
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public" / "brand"

# (pdf index, page, output name). Pages verified by rendering both PDFs.
PAGES = [
    (0, 1, "logo-casarao"),
    (0, 5, "pattern-tile"),
    (0, 9, "alambique"),
    (1, 12, "logo-wordmark"),
]

GREEN_FILLS = re.compile(r"#1e(3926|4b26)", re.IGNORECASE)
LONG_DECIMAL = re.compile(r"-?\d+\.\d{2,}")


def run(argv: list[str]) -> None:
    subprocess.run(argv, check=True, capture_output=True, timeout=120)


def compact(svg: str) -> str:
    svg = GREEN_FILLS.sub("currentColor", svg)
    svg = LONG_DECIMAL.sub(lambda m: f"{float(m.group()):.1f}".rstrip("0").rstrip("."), svg)
    svg = re.sub(r"<\?xml[^>]*>\s*", "", svg)
    svg = re.sub(r"<metadata.*?</metadata>", "", svg, flags=re.DOTALL)
    svg = re.sub(r"\n\s*", "\n", svg)
    return svg.strip() + "\n"


def pattern_unit(block_svg: Path, tmp: Path) -> None:
    """Cut one repeat of the 8x4 motif block into a small alpha mask for CSS tiling.

    At 300 dpi the block measures 2802x1620 px: two motif columns repeat every
    703 px and rows every 417 px (measured on the rendered alpha channel).
    """
    raster = tmp / "pattern.png"
    run(["magick", "-background", "none", "-density", "300", str(block_svg), str(raster)])
    with Image.open(raster) as block:
        unit = block.getchannel("A").crop((0, 0, 703, 417)).resize((352, 209), Image.Resampling.LANCZOS)
    mask = Image.new("LA", unit.size, 0)
    mask.putalpha(unit)
    mask.save(OUT / "pattern-unit.webp", lossless=True, method=6)


def icons(alambique_svg: Path, wordmark_svg: Path) -> None:
    """Favicon, touch icons and the default share image, all from the official vectors."""
    symbol = alambique_svg.read_text(encoding="utf-8")
    view_box = re.search(r'viewBox="([^"]+)"', symbol)
    if view_box is None:
        sys.exit("alambique.svg has no viewBox")
    _, _, width, height = (float(v) for v in view_box.group(1).split())
    body = re.sub(r"^.*?<svg[^>]*>|</svg>\s*$", "", symbol, flags=re.DOTALL)
    side = max(width, height) * 1.5
    favicon = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side:.2f} {side:.2f}">'
        f'<rect width="100%" height="100%" rx="{side * 0.18:.2f}" fill="#1e3926"/>'
        f'<g color="#f5f0e6" transform="translate({(side - width) / 2:.2f} {(side - height) / 2:.2f})">{body}</g></svg>\n'
    )
    (OUT / "favicon.svg").write_text(favicon, encoding="utf-8")
    for size, name in ((180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png")):
        run(["magick", "-background", "none", "-density", "600", str(OUT / "favicon.svg"), "-resize", f"{size}x{size}", str(OUT / name)])
    share = OUT / "og-default.jpg"
    run(
        [
            "magick", "-size", "1200x630", "xc:#1e3926",
            "(", "-background", "none", "-density", "400", str(wordmark_svg), "-fill", "#f5f0e6", "-colorize", "100",
            "-resize", "760x", ")", "-gravity", "center", "-composite", "-quality", "88", str(share),
        ]
    )


def main() -> None:
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    pdfs = [Path(sys.argv[1]), Path(sys.argv[2])]
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp_name:
        tmp = Path(tmp_name)
        for pdf_index, page, name in PAGES:
            raw = tmp / f"{name}.raw.svg"
            cropped = tmp / f"{name}.svg"
            run(["pdftocairo", "-svg", "-f", str(page), "-l", str(page), "--", str(pdfs[pdf_index]), str(raw)])
            run(["inkscape", str(raw), "--export-area-drawing", "--export-plain-svg", f"--export-filename={cropped}"])
            target = tmp / f"{name}.compact.svg" if name == "pattern-tile" else OUT / f"{name}.svg"
            target.write_text(compact(cropped.read_text(encoding="utf-8")), encoding="utf-8")
        pattern_unit(tmp / "pattern-tile.compact.svg", tmp)
    icons(OUT / "alambique.svg", OUT / "logo-wordmark.svg")
    for path in sorted(OUT.iterdir()):
        print(f"{path.name}: {path.stat().st_size} bytes")


if __name__ == "__main__":
    main()
