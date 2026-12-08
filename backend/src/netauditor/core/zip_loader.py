import zipfile
import hashlib
import shutil
import tempfile
import os
import logging
import posixpath
from pathlib import Path
from typing import List, Tuple

from ..settings import get_data_dir

logger = logging.getLogger(__name__)


class UnsafeZipPathError(ValueError):
    pass


class ZipLoader:
    def __init__(self, temp_base: str | Path | None = None):
        # Por defecto bajo la carpeta de datos de la app, nunca relativo al cwd.
        self.temp_base = Path(temp_base) if temp_base is not None else get_data_dir() / "temp"
        self.temp_base.mkdir(parents=True, exist_ok=True)

    def extract(self, zip_path: str) -> Tuple[str, List[dict]]:
        extract_dir = Path(tempfile.mkdtemp(dir=self.temp_base))
        logger.info("Extracting %s to %s", zip_path, extract_dir)

        files_info = []
        with zipfile.ZipFile(zip_path, 'r') as zf:
            self._safe_extract(zf, extract_dir)

            for item in extract_dir.rglob("*"):
                if item.is_file():
                    suffix = item.suffix.lower()
                    if suffix in ('.txt', '.log', '.cfg', '.conf', '.csv', ''):
                        file_hash = self._hash_file(item)
                        files_info.append({
                            "path": str(item),
                            "name": item.name,
                            "size": item.stat().st_size,
                            "hash": file_hash,
                            "extension": suffix,
                        })
                        logger.debug("Found file: %s (%d bytes, hash=%s)",
                                     item.name, item.stat().st_size, file_hash)

        logger.info("Extracted %d files from ZIP", len(files_info))
        return str(extract_dir), files_info

    def _safe_extract(self, zf: zipfile.ZipFile, extract_dir: Path) -> None:
        base_dir = extract_dir.resolve()
        for member in zf.infolist():
            name = member.filename
            normalized = name.replace("\\", "/")

            if not normalized or normalized in (".", "/"):
                continue

            if normalized.startswith("/"):
                raise UnsafeZipPathError(f"Unsafe ZIP path (absolute): {name}")

            normalized_path = posixpath.normpath(normalized)
            if normalized_path == ".." or normalized_path.startswith("../"):
                raise UnsafeZipPathError(f"Unsafe ZIP path (path traversal): {name}")

            target_path = (base_dir / normalized_path).resolve()
            if target_path != base_dir and base_dir not in target_path.parents:
                raise UnsafeZipPathError(f"Unsafe ZIP path (outside destination): {name}")

            if member.is_dir():
                target_path.mkdir(parents=True, exist_ok=True)
                continue

            target_path.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(member, "r") as source, open(target_path, "wb") as dest:
                shutil.copyfileobj(source, dest)

    def _hash_file(self, file_path: Path, algo: str = "sha256") -> str:
        h = hashlib.new(algo)
        with open(file_path, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()

    def cleanup(self, extract_dir: str):
        if os.path.exists(extract_dir):
            shutil.rmtree(extract_dir)
            logger.info("Cleaned up temp dir: %s", extract_dir)
