import zipfile
from pathlib import Path

import pytest

from netauditor.core.zip_loader import UnsafeZipPathError, ZipLoader


class TestZipLoader:
    def _build_zip(self, zip_path: Path, entries):
        with zipfile.ZipFile(zip_path, "w") as zf:
            for name, content in entries:
                zf.writestr(name, content)

    def test_extract_valid_simple_zip(self, tmp_path: Path):
        zip_path = tmp_path / "simple.zip"
        self._build_zip(zip_path, [("show_version.txt", "SW01#show version\n")])

        loader = ZipLoader(temp_base=str(tmp_path / "temp"))
        extract_dir, files_info = loader.extract(str(zip_path))

        try:
            extracted = Path(extract_dir) / "show_version.txt"
            assert extracted.exists()
            assert len(files_info) == 1
            assert files_info[0]["name"] == "show_version.txt"
        finally:
            loader.cleanup(extract_dir)

    def test_extract_valid_nested_zip(self, tmp_path: Path):
        zip_path = tmp_path / "nested.zip"
        self._build_zip(
            zip_path,
            [
                ("logs/core/router.log", "log data\n"),
                ("configs/site/a.conf", "hostname SW01\n"),
            ],
        )

        loader = ZipLoader(temp_base=str(tmp_path / "temp"))
        extract_dir, files_info = loader.extract(str(zip_path))

        try:
            assert (Path(extract_dir) / "logs" / "core" / "router.log").exists()
            assert (Path(extract_dir) / "configs" / "site" / "a.conf").exists()
            assert len(files_info) == 2
        finally:
            loader.cleanup(extract_dir)

    def test_rejects_zip_with_path_traversal(self, tmp_path: Path):
        zip_path = tmp_path / "traversal.zip"
        self._build_zip(zip_path, [("../../archivo.txt", "pwnd\n")])

        loader = ZipLoader(temp_base=str(tmp_path / "temp"))
        with pytest.raises(UnsafeZipPathError, match="path traversal"):
            loader.extract(str(zip_path))

    def test_rejects_zip_with_absolute_path(self, tmp_path: Path):
        zip_path = tmp_path / "absolute.zip"
        self._build_zip(zip_path, [("/tmp/archivo.txt", "pwnd\n")])

        loader = ZipLoader(temp_base=str(tmp_path / "temp"))
        with pytest.raises(UnsafeZipPathError, match="absolute"):
            loader.extract(str(zip_path))

    def test_extract_empty_zip(self, tmp_path: Path):
        zip_path = tmp_path / "empty.zip"
        with zipfile.ZipFile(zip_path, "w"):
            pass

        loader = ZipLoader(temp_base=str(tmp_path / "temp"))
        extract_dir, files_info = loader.extract(str(zip_path))

        try:
            assert Path(extract_dir).exists()
            assert files_info == []
            assert list(Path(extract_dir).iterdir()) == []
        finally:
            loader.cleanup(extract_dir)


def test_default_temp_base_is_under_data_dir(tmp_path, monkeypatch):
    from netauditor.core.exporter import Exporter

    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("NETAUDITOR_DATA_DIR", str(tmp_path / "appdata"))
    assert ZipLoader().temp_base == tmp_path / "appdata" / "temp"
    Exporter()
    assert (tmp_path / "appdata" / "exports").is_dir()
    assert not (tmp_path / "data").exists()
