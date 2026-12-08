import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile
from PIL import Image, PngImagePlugin

SCRIPT = Path(__file__).resolve().parents[1] / "ai-system/report-standards/scripts/evidence-tools.py"
spec = importlib.util.spec_from_file_location("pta_evidence", SCRIPT)
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)

class EvidenceToolTest(unittest.TestCase):
    def test_safe_zip_inventory_and_hash(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            source = base/"source.zip"
            with zipfile.ZipFile(source, "w") as z:
                z.writestr("school-a/pta.txt", "PTA entry")
                z.writestr("school-b/pta.txt", "another")
            manifest = evidence.extract_zip(source, base/"unpacked")
            obj = json.loads(manifest.read_text(encoding="utf-8"))
            self.assertEqual(len(obj["files"]),2)
            self.assertFalse(obj["files"][0]["contentReviewed"])
            self.assertIsNone(obj["files"][0]["schoolId"])
            self.assertEqual(obj["files"][0]["sha256"],evidence.digest(base/"unpacked/school-a/pta.txt"))
    def test_reject_zip_path_traversal_before_extracting(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            source = base/"malicious.zip"
            with zipfile.ZipFile(source,"w") as z:
                z.writestr("../escape.txt","bad")
            with self.assertRaises(ValueError):
                evidence.extract_zip(source,base/"unpacked")
            self.assertFalse((base/"escape.txt").exists())
    def test_reject_duplicate_zip_paths(self):
        with tempfile.TemporaryDirectory() as root:
            base = Path(root)
            source = base/"duplicate.zip"
            with zipfile.ZipFile(source,"w") as z:
                z.writestr("a.txt","first")
                z.writestr("a.txt","second")
            with self.assertRaises(ValueError):
                evidence.extract_zip(source,base/"unpacked")
    def test_no_overwrite_protection(self):
        with tempfile.TemporaryDirectory() as root:
            base=Path(root)
            source=base/"source.zip"
            with zipfile.ZipFile(source,"w") as z:z.writestr("file.txt","data")
            out=base/"unpacked"
            evidence.extract_zip(source,out)
            with self.assertRaises(ValueError):
                evidence.extract_zip(source,out)
    def test_pdf_crop_with_exact_coordinates_if_available(self):
        try:
            import fitz
        except ImportError:
            self.skipTest("PyMuPDF unavailable on runner")
        with tempfile.TemporaryDirectory() as root:
            base=Path(root)
            doc=fitz.open()
            pg=doc.new_page(width=200,height=200)
            pg.insert_text((20,40),"PTA")
            source=base/"input.pdf"
            doc.save(str(source))
            doc.close()
            manifest=evidence.crop_file(source,base/"out.png",1,[10,10,90,80])
            record=json.loads(manifest.read_text(encoding="utf-8"))
            self.assertEqual(record["page"],1)
            self.assertEqual(record["crop"],[10,10,90,80])
            self.assertFalse(record["reviewedAgainstOriginal"])
            with self.assertRaises(ValueError):
                evidence.crop_file(source,base/"out.png",1,[10,10,90,80])

class PublicImageTest(unittest.TestCase):
    def setUp(self):
        staging = tempfile.TemporaryDirectory()
        self.addCleanup(staging.cleanup)
        self.base = Path(staging.name)
        self.image = self.base / "レビュー済み.png"
        self.manifest = self.base / "handoff.json"
        self.output = self.base / "ready"
        self.make_image()
        self.record = {
            "id": "example-school-r7-fees",
            "file": self.image.name,
            "sha256": evidence.digest(self.image),
            "approvedForPublic": True,
            "reviewedAgainstOriginal": True,
            "privacyReviewed": True,
            "page": 2,
            "source": "令和7年度「会計資料」",
            "alt": '会費の欄 "<確認>"',
            "caption": "一人あたりの会費を記載した行",
        }

    def make_image(self, size=(720, 180)):
        image = Image.new("RGBA", size, (200, 10, 10, 0))
        image.putpixel((20, 20), (0, 0, 0, 255))
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text("Comment", "private fixture metadata")
        image.save(self.image, pnginfo=metadata)

    def stage(self, output=None):
        self.manifest.write_text(json.dumps(self.record), encoding="utf-8")
        return evidence.stage_public_image(self.manifest, output or self.output)

    def test_stages_only_an_opaque_png_and_escaped_figure(self):
        figure = self.stage().read_text(encoding="utf-8")
        asset = "assets/research/evidence/example-school-r7-fees.png"
        self.assertEqual(
            {p.relative_to(self.output).as_posix() for p in self.output.rglob("*") if p.is_file()},
            {asset, "figure.html"},
        )
        with Image.open(self.output / asset) as image:
            self.assertEqual(image.size, (720, 180))
            self.assertEqual(image.format, "PNG")
            self.assertEqual(image.mode, "RGB")
            self.assertEqual(image.getpixel((0, 0)), (255, 255, 255))
            self.assertEqual(image.getpixel((20, 20)), (0, 0, 0))
            self.assertEqual(image.info, {})
        self.assertIn(f'href="/{asset}"', figure)
        self.assertIn(f'src="/{asset}"', figure)
        self.assertIn('alt="会費の欄 &quot;&lt;確認&gt;&quot;"', figure)
        self.assertIn('width="720" height="180"', figure)
        self.assertIn("令和7年度「会計資料」（2ページ）", figure)
        self.assertNotIn(self.image.name, figure)
        with self.assertRaises(FileExistsError):
            self.stage()

    def test_requires_review_and_the_exact_approved_file(self):
        for key, value in (
            ("approvedForPublic", False),
            ("privacyReviewed", False),
            ("reviewedAgainstOriginal", "true"),
            ("sha256", "0" * 64),
            ("file", "../outside.png"),
            ("file", "original.pdf"),
        ):
            with self.subTest(key=key):
                valid = self.record[key]
                self.record[key] = value
                with self.assertRaises(ValueError):
                    self.stage()
                self.record[key] = valid
                self.assertFalse(self.output.exists())

    def test_source_locator_supports_email_without_a_fictitious_page(self):
        self.record["locator"] = "受信メール本文 <抜粋>"
        with self.assertRaises(ValueError):
            self.stage()
        self.record.pop("page")
        figure = self.stage().read_text(encoding="utf-8")
        self.assertIn("（受信メール本文 &lt;抜粋&gt;）", figure)

    def test_rejects_small_images_and_repository_output(self):
        with self.assertRaisesRegex(ValueError, "outside the site repository"):
            self.stage(evidence.SITE_ROOT / "test-evidence-output")
        self.make_image((300, 80))
        self.record["sha256"] = evidence.digest(self.image)
        with self.assertRaisesRegex(ValueError, "600×120"):
            self.stage()
        self.assertFalse(self.output.exists())

if __name__=="__main__":
    unittest.main()
