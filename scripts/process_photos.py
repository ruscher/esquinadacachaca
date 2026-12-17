"""Grade and encode the site photographs listed in scripts/photos.json.

Originals are only read. Each entry is decoded (HEIC through ImageMagick),
oriented from EXIF, converted to sRGB, optionally cropped, graded with its
profile and written as AVIF and WebP at a width ladder into public/images/photos/.
File names carry a hash of the source and its settings, so they can be served
with an immutable cache; src/data/photos.json maps each id to its variants.

Usage: python3 -I scripts/process_photos.py [--force]
"""

import hashlib
import io
import json
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageCms, ImageEnhance, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "scripts" / "photos.json"
OUT_DIR = ROOT / "public" / "images" / "photos"
MANIFEST = ROOT / "src" / "data" / "photos.json"
WIDTHS = (480, 768, 1080, 1440, 1920, 2400)
# Longest edge of the largest variant: 2400 px covers a full-bleed hero on a
# 1200 px wide 2x screen; archive phone photos only reach the lightbox.
LONG_EDGE = {"archive": 1600}
DEFAULT_LONG_EDGE = 2400
# Bump when the grading or encoding below changes, so every file is rebuilt.
PIPELINE_VERSION = "3"

# Logos ("logo") keep their pixels and transparency. The rest get gentle adjustments
# per lighting: the shoot is already warm and saturated, the phone photos are flat.
PROFILES = {
    "interior": {"lift": 0.06, "contrast": 1.04, "color": 0.95, "red": 0.99, "blue": 1.03, "autocontrast": 0.0},
    "food": {"lift": 0.03, "contrast": 1.07, "color": 1.04, "red": 1.01, "blue": 0.99, "autocontrast": 0.0},
    "portrait": {"lift": 0.05, "contrast": 1.03, "color": 0.97, "red": 1.0, "blue": 1.01, "autocontrast": 0.0},
    "phone": {"lift": 0.03, "contrast": 1.05, "color": 1.06, "red": 1.02, "blue": 0.97, "autocontrast": 0.4},
    "archive": {"lift": 0.02, "contrast": 1.02, "color": 1.02, "red": 1.0, "blue": 1.0, "autocontrast": 0.3},
    # Images delivered already edited: any extra contrast or red clips their saturated reds.
    "finished": {"lift": 0.0, "contrast": 1.0, "color": 1.0, "red": 1.0, "blue": 1.0, "autocontrast": 0.0},
}

SRGB = ImageCms.createProfile("sRGB")


def decode(path: Path, keep_alpha: bool) -> Image.Image:
    if path.suffix.lower() == ".heic":
        png = subprocess.run(
            ["magick", str(path), "-auto-orient", "-colorspace", "sRGB", "-strip", "png:-"],
            check=True,
            capture_output=True,
            timeout=300,
        ).stdout
        return Image.open(io.BytesIO(png)).convert("RGB")
    image = Image.open(path)
    image = ImageOps.exif_transpose(image)
    icc = image.info.get("icc_profile")
    if icc:
        source = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        image = ImageCms.profileToProfile(image, source, SRGB, outputMode="RGBA" if keep_alpha else "RGB")
    return image.convert("RGBA" if keep_alpha else "RGB")


def scale_lut(factor: float) -> list[int]:
    return [min(255, round(v * factor)) for v in range(256)]


def grade(image: Image.Image, profile: dict[str, float]) -> Image.Image:
    if profile["autocontrast"]:
        image = ImageOps.autocontrast(image, cutoff=profile["autocontrast"], preserve_tone=True)
    lift = profile["lift"]
    shadows = [min(255, round(255 * (x + lift * (1 - x) ** 3))) for x in (v / 255 for v in range(256))]
    red, green, blue = image.point(shadows * 3).split()
    image = Image.merge("RGB", (red.point(scale_lut(profile["red"])), green, blue.point(scale_lut(profile["blue"]))))
    image = ImageEnhance.Contrast(image).enhance(profile["contrast"])
    return ImageEnhance.Color(image).enhance(profile["color"])


def entry_hash(entry: dict, source: Path) -> str:
    stat = source.stat()
    key = json.dumps([entry, stat.st_size, stat.st_mtime_ns, PIPELINE_VERSION], sort_keys=True)
    return hashlib.sha256(key.encode()).hexdigest()[:10]


def render(entry: dict, source: Path, digest: str) -> dict:
    is_logo = entry["grade"] == "logo"
    image = decode(source, keep_alpha=is_logo)
    if crop := entry.get("crop"):
        width, height = image.size
        image = image.crop((round(crop[0] * width), round(crop[1] * height), round(crop[2] * width), round(crop[3] * height)))
    if not is_logo:
        image = grade(image, PROFILES[entry["grade"]])
    width, height = image.size
    largest = min(width, LONG_EDGE.get(entry["grade"], DEFAULT_LONG_EDGE) * width // max(width, height))
    ladder = sorted({w for w in WIDTHS if w < largest} | {largest})
    for target in ladder:
        resized = image if target == width else image.resize((target, round(height * target / width)), Image.Resampling.LANCZOS)
        if target != width and not is_logo:
            resized = resized.filter(ImageFilter.UnsharpMask(radius=0.6, percent=45, threshold=2))
        stem = f"{entry['id']}-{digest}-{target}"
        resized.save(OUT_DIR / f"{stem}.avif", quality=50, speed=4)
        resized.save(OUT_DIR / f"{stem}.webp", quality=80, method=6)
    return {
        "hash": digest,
        "width": ladder[-1],
        "height": round(height * ladder[-1] / width),
        "widths": ladder,
        "alt": entry["alt"],
        "category": entry["category"],
        "focal": entry["focal"],
    }


def main() -> None:
    force = "--force" in sys.argv[1:]
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    roots = {name: (ROOT / rel).resolve() for name, rel in catalog["roots"].items()}
    previous = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict] = {}
    jobs = {}
    with ProcessPoolExecutor(max_workers=8) as pool:
        for entry in catalog["photos"]:
            root_name, rel = entry["src"].split("/", 1)
            source = roots[root_name] / rel
            digest = entry_hash(entry, source)
            kept = previous.get(entry["id"])
            if not force and kept and kept["hash"] == digest:
                manifest[entry["id"]] = kept
                continue
            jobs[entry["id"]] = pool.submit(render, entry, source, digest)
        for photo_id, job in jobs.items():
            manifest[photo_id] = job.result()
            print(f"{photo_id}: {manifest[photo_id]['width']}x{manifest[photo_id]['height']}")

    ordered = {entry["id"]: manifest[entry["id"]] for entry in catalog["photos"]}
    live = {f"{pid}-{data['hash']}-{w}{ext}" for pid, data in ordered.items() for w in data["widths"] for ext in (".avif", ".webp")}
    for stale in OUT_DIR.iterdir():
        if stale.name not in live:
            stale.unlink()
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(ordered, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tmp.replace(MANIFEST)
    print(f"{len(ordered)} photos, {len(jobs)} rebuilt")


if __name__ == "__main__":
    main()
