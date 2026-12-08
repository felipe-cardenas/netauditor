import logging
from pathlib import Path
from typing import Optional

from .normalizer import Normalizer

logger = logging.getLogger(__name__)


class FileReader:
    ENCODINGS = ['utf-8', 'latin-1', 'cp1252', 'iso-8859-1']

    @staticmethod
    def read_file(file_path: str, encoding: Optional[str] = None) -> str:
        path = Path(file_path)
        if not path.exists():
            raise FileNotFoundError(f"File not found: {file_path}")
        if path.stat().st_size == 0:
            logger.warning("Empty file: %s", file_path)
            return ""

        if encoding is None:
            encoding = Normalizer.detect_encoding(file_path)

        content = FileReader._try_read(file_path, encoding)
        if content is None:
            for enc in FileReader.ENCODINGS:
                if enc == encoding:
                    continue
                content = FileReader._try_read(file_path, enc)
                if content is not None:
                    logger.info("Read %s with encoding %s", file_path, enc)
                    encoding = enc
                    break

        if content is None:
            logger.warning("Falling back to latin-1 for %s", file_path)
            with open(file_path, 'rb') as f:
                raw = f.read()
            content = raw.decode('latin-1', errors='replace')

        return Normalizer.normalize(content)

    @staticmethod
    def _try_read(file_path: str, encoding: str) -> Optional[str]:
        try:
            with open(file_path, 'r', encoding=encoding, errors='strict') as f:
                return f.read()
        except (UnicodeDecodeError, UnicodeError, LookupError):
            return None
        except Exception as e:
            logger.error("Error reading %s with %s: %s", file_path, encoding, e)
            return None

    @staticmethod
    def read_lines(file_path: str, encoding: Optional[str] = None) -> list:
        content = FileReader.read_file(file_path, encoding)
        return content.split('\n')
