#!/usr/bin/env python3
"""Offline municipal PTA evidence utility: safe ZIP inventory, exact PDF/image crops.
Also stages reviewed public derivatives exported from Google Drive.
No network/Google access, OCR, automatic evidence finding or publication.
All crop coordinates are explicit and must be verified by a reviewer.
"""
import argparse
import hashlib
import html
import io
import json
from pathlib import Path
import re
import stat
import sys
import zipfile

SITE_ROOT = Path(__file__).resolve().parents[3]
PUBLIC_IMAGE_DIR = Path("assets/research/evidence")
MAX_INPUT_BYTES = 20_000_000
MAX_PUBLIC_BYTES = 10_000_000
MAX_PIXELS = 24_000_000

def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as inp:
        for chunk in iter(lambda: inp.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def relative_member(name):
    p = Path(name.replace("\\", "/"))
    if p.is_absolute() or not p.parts or any(x in (".", "..") for x in p.parts):
        raise ValueError("Unsafe ZIP entry path: " + name)
    if ":" in p.parts[0] or "\x00" in name:
        raise ValueError("Invalid ZIP entry name: " + name)
    return p

def extract_zip(source, outdir, max_files=2000, max_unpacked=400_000_000):
    source, outdir = Path(source), Path(outdir)
    if not source.is_file():
        raise FileNotFoundError(source)
    if outdir.exists() and any(outdir.iterdir()):
        raise ValueError("Output folder must be absent or empty (no overwrites)")
    manifest = {
        "input": str(source),
        "zipSha256": digest(source),
        "files": [],
        "note": "Inventory and hashes only. Content, school identity and public suitability unverified."
    }
    # Validate full central directory BEFORE writing any bytes.
    with zipfile.ZipFile(source) as z:
        entries = [m for m in z.infolist() if not m.is_dir()]
        if len(entries) > max_files or sum(m.file_size for m in entries) > max_unpacked:
            raise ValueError("Archive exceeds allowed count/uncompressed byte limits")
        used = set()
        for m in entries:
            p = relative_member(m.filename)
            if str(p).casefold() in used:
                raise ValueError("Duplicate ZIP path: " + m.filename)
            used.add(str(p).casefold())
            if m.flag_bits & 1:
                raise ValueError("Encrypted ZIP entry unsupported: " + m.filename)
            if stat.S_ISLNK((m.external_attr >> 16) & 0xffff):
                raise ValueError("ZIP symbolic link prohibited: " + m.filename)
            if m.file_size > max_unpacked:
                raise ValueError("Oversized ZIP entry: " + m.filename)
        outdir.mkdir(parents=True, exist_ok=True)
        for m in entries:
            rel = relative_member(m.filename)
            target = outdir / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            h = hashlib.sha256()
            size = 0
            with z.open(m) as inp, open(target, "xb") as out:
                while chunk := inp.read(1024 * 1024):
                    size += len(chunk)
                    if size > m.file_size or size > max_unpacked:
                        raise ValueError("ZIP expanded size limit exceeded: " + m.filename)
                    out.write(chunk)
                    h.update(chunk)
            if size != m.file_size:
                raise ValueError("Unpacked byte count differs from ZIP metadata")
            manifest["files"].append({
                "path": str(rel), "bytes": size, "sha256": h.hexdigest(),
                "sourceEntry": m.filename, "contentReviewed": False,
                "schoolId": None
            })
    output = outdir / "inventory.json"
    with open(output, "x", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return output

def crop_file(source, output, page, rect, scale=2):
    source, output = Path(source), Path(output)
    if source.resolve() == output.resolve() or output.exists():
        raise ValueError("Do not overwrite original or existing evidence")
    x0,y0,x1,y1 = rect
    if min(rect) < 0 or x1 <= x0 or y1 <= y0:
        raise ValueError("Invalid [x0,y0,x1,y1]")
    if scale < 1 or scale > 4:
        raise ValueError("Scale must be 1..4")
    if source.suffix.lower() == ".pdf":
        try:
            import fitz
        except ImportError as exc:
            raise RuntimeError("PyMuPDF is required for PDF cropping") from exc
        with fitz.open(source) as pdf:
            if page < 1 or page > len(pdf):
                raise ValueError("Page out of bounds (1-based)")
            pg = pdf[page - 1]
            boundary = pg.rect
            r = fitz.Rect(rect)
            if not boundary.contains(r):
                raise ValueError("Crop lies outside PDF page: " + str(boundary))
            pix = pg.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=r, alpha=False)
            if output.suffix.lower() != ".png":
                raise ValueError("PDF crops must use .png")
            output.parent.mkdir(parents=True, exist_ok=True)
            pix.save(str(output))
    else:
        try:
            from PIL import Image
        except ImportError as exc:
            raise RuntimeError("Pillow is required for image cropping") from exc
        if page != 1:
            raise ValueError("Raster images only have page 1")
        with Image.open(source) as im:
            if x1 > im.width or y1 > im.height:
                raise ValueError("Crop lies outside image")
            output.parent.mkdir(parents=True, exist_ok=True)
            im.crop((x0,y0,x1,y1)).save(output)
    record = {
        "sourcePath": str(source), "sourceSha256": digest(source),
        "page": page, "crop": rect, "unit": "PDF points" if source.suffix.lower()==".pdf" else "source pixels",
        "clipPath": str(output), "clipSha256": digest(output),
        "claim": None, "adoption": "held",
        "reviewedAgainstOriginal": False,
        "note": "Crop requires review of surrounding original text; no automatic legal finding."
    }
    manifest = output.with_suffix(output.suffix + ".json")
    with open(manifest, "x", encoding="utf-8") as f:
        json.dump(record, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return manifest

def stage_public_image(manifest, output_dir):
    """Build an upload-ready PNG and HTML fragment in a fresh folder outside Git."""
    from PIL import Image, ImageCms, ImageOps

    manifest, output_dir = Path(manifest).resolve(), Path(output_dir).resolve()
    if any(p.is_relative_to(SITE_ROOT) for p in (manifest, output_dir)):
        raise ValueError("Keep the Drive handoff and staging folder outside the site repository")
    record = json.loads(manifest.read_text(encoding="utf-8-sig"))
    if not isinstance(record, dict) or any(
        record.get(key) is not True
        for key in ("approvedForPublic", "reviewedAgainstOriginal", "privacyReviewed")
    ):
        raise ValueError("Publication, source match and privacy review must be recorded")

    def required_text(key, limit):
        value = record.get(key)
        if not isinstance(value, str) or not value.strip() or len(value) > limit:
            raise ValueError(f"Invalid public field: {key}")
        return value.strip()

    image_id = required_text("id", 120)
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)+", image_id):
        raise ValueError("Use a lowercase, hyphenated image ID")
    filename = required_text("file", 255)
    if re.search(r"[\\/:]", filename) or Path(filename).suffix.lower() not in {".png", ".jpg", ".jpeg"}:
        raise ValueError("Use a PNG or JPEG basename in the handoff folder")
    image_path = (manifest.parent / filename).resolve()
    if image_path.parent != manifest.parent or image_path.is_relative_to(SITE_ROOT):
        raise ValueError("The reviewed image must be in the external handoff folder")
    expected = required_text("sha256", 64)
    if "page" in record:
        page = record["page"]
        if type(page) is not int or page < 1 or "locator" in record:
            raise ValueError("Use a positive source page or a locator, not both")
        locator = f"{page}ページ"
    else:
        locator = required_text("locator", 120)
    alt = required_text("alt", 250)
    caption = required_text("caption", 500)
    source = required_text("source", 200)
    with image_path.open("rb") as stream:
        payload = stream.read(MAX_INPUT_BYTES + 1)
    if len(payload) > MAX_INPUT_BYTES:
        raise ValueError("Reviewed export exceeds the 20 MB input limit")
    if hashlib.sha256(payload).hexdigest() != expected:
        raise ValueError("Image SHA-256 does not match the reviewed export")

    raster = io.BytesIO()
    with Image.open(io.BytesIO(payload), formats=("PNG", "JPEG")) as image:
        if image.width * image.height > MAX_PIXELS or image.n_frames != 1:
            raise ValueError("Use a still image of no more than 24 megapixels")
        oriented = ImageOps.exif_transpose(image)
        width, height = oriented.size
        if width < 600 or height < 120:
            raise ValueError("Evidence crop must be at least 600×120 pixels")
        rgba = oriented.convert("RGBA")
        profile = oriented.info.get("icc_profile")
        if profile:
            colors = oriented if oriented.mode in {"L", "RGB", "CMYK"} else rgba.convert("RGB")
            srgb = ImageCms.profileToProfile(
                colors, io.BytesIO(profile), ImageCms.createProfile("sRGB"), outputMode="RGB"
            )
            srgb.putalpha(rgba.getchannel("A"))
            rgba = srgb
        # A fresh opaque canvas keeps hidden transparent pixels and input metadata out of the export.
        flattened = Image.alpha_composite(Image.new("RGBA", rgba.size, "white"), rgba)
        flattened.convert("RGB").save(raster, format="PNG", optimize=True)
    if raster.getbuffer().nbytes > MAX_PUBLIC_BYTES:
        raise ValueError("Publication PNG exceeds 10 MB. Use a tighter reviewed crop.")

    asset = PUBLIC_IMAGE_DIR / f"{image_id}.png"
    url = "/" + asset.as_posix()
    fragment = (
        f'<figure class="document" id="evidence-{image_id}">\n'
        f'  <a href="{url}"><img src="{url}" alt="{html.escape(alt)}" '
        f'width="{width}" height="{height}" loading="lazy" decoding="async" '
        f'style="max-width:100%;height:auto"></a>\n'
        f'  <figcaption>{html.escape(caption)}<br>出典　{html.escape(source)}（{html.escape(locator)}）</figcaption>\n'
        '</figure>\n'
    )
    public_image = output_dir / asset
    output_dir.mkdir(exist_ok=False)
    public_image.parent.mkdir(parents=True)
    public_image.write_bytes(raster.getbuffer())
    figure = output_dir / "figure.html"
    figure.write_text(fragment, encoding="utf-8", newline="\n")
    return figure

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    i = sub.add_parser("ingest", help="Extract ZIP without traversal/overwrite, record hashes")
    i.add_argument("zip")
    i.add_argument("output_dir")
    c = sub.add_parser("crop", help="Cut ONLY exact reviewer-selected passage")
    c.add_argument("source")
    c.add_argument("output")
    c.add_argument("--page", type=int, required=True, help="1-based PDF page")
    c.add_argument("--rect", nargs=4, type=float, required=True, metavar=("X0","Y0","X1","Y1"))
    c.add_argument("--scale", type=float, default=2.0)
    s = sub.add_parser("stage-public-image", help="Prepare a reviewed Drive export and site HTML")
    s.add_argument("manifest", help="Local JSON handoff outside the site repository")
    s.add_argument("output_dir", help="Fresh staging folder outside the site repository")
    args = parser.parse_args()
    try:
        if args.command == "ingest":
            result = extract_zip(args.zip, args.output_dir)
        elif args.command == "crop":
            result = crop_file(args.source, args.output, args.page, args.rect, args.scale)
        else:
            result = stage_public_image(args.manifest, args.output_dir)
        print(result)
    except Exception as exc:
        print("ERROR:", str(exc), file=sys.stderr)
        sys.exit(2)
if __name__ == "__main__":
    main()
