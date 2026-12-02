"""Offline upload/archive security tests. Run with Python + Pillow; no external data."""
import importlib.util
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location('docking_ingest', Path(__file__).parents[1] / 'scripts/docking/ingest.py')
ingest = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ingest)


class PrivateExtractionTests(unittest.TestCase):
    def test_safe_nested_member_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with zipfile.ZipFile(root / 'source.zip', 'w') as archive:
                archive.writestr('pages/test.jpg', b'synthetic-image-test')
            ingest.safe_extract(root / 'source.zip', root / 'out')
            self.assertEqual((root / 'out/pages/test.jpg').read_bytes(), b'synthetic-image-test')
            with self.assertRaises(ValueError):
                ingest.safe_extract(root / 'source.zip', root / 'out')

    def test_unsafe_members_rejected_before_any_write(self):
        names = ['../outside.jpg', '/absolute.jpg', 'C:/drive.jpg', '..\\outside.jpg', 'code.js', 'drawing.svg']
        for name in names:
            with self.subTest(name=name), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                with zipfile.ZipFile(root / 'source.zip', 'w') as archive:
                    archive.writestr('safe.jpg', b'test')
                    archive.writestr(name, b'test')
                with self.assertRaises(ValueError):
                    ingest.safe_extract(root / 'source.zip', root / 'out')
                self.assertFalse((root / 'out/safe.jpg').exists())

    def test_symlinks_and_compression_bombs_rejected(self):
        for bomb in [False, True]:
            with tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                with zipfile.ZipFile(root / 'source.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
                    info = zipfile.ZipInfo('link.jpg')
                    info.create_system = 3
                    info.external_attr = 0o120777 << 16
                    if bomb:
                        archive.writestr('bomb.jpg', b'0' * 2_000_000)
                    else:
                        archive.writestr(info, b'../private')
                with self.assertRaises(ValueError):
                    ingest.safe_extract(root / 'source.zip', root / 'out')


if __name__ == '__main__':
    unittest.main()
