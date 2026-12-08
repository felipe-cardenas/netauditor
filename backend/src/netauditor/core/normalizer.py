import re
import logging

logger = logging.getLogger(__name__)


class Normalizer:
    @staticmethod
    def detect_encoding(file_path: str) -> str:
        import chardet
        try:
            with open(file_path, "rb") as f:
                raw = f.read(4096)
                result = chardet.detect(raw)
                return result.get("encoding", "utf-8") or "utf-8"
        except ImportError:
            return "utf-8"
        except Exception as e:
            logger.warning("Encoding detection failed for %s: %s", file_path, e)
            return "utf-8"

    @staticmethod
    def remove_ansi(text: str) -> str:
        ansi_pattern = re.compile(r'\x1b\[[0-9;]*[a-zA-Z]')
        return ansi_pattern.sub('', text)

    @staticmethod
    def remove_control_chars(text: str) -> str:
        return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', text)

    @staticmethod
    def normalize_newlines(text: str) -> str:
        return text.replace('\r\n', '\n').replace('\r', '\n')

    @staticmethod
    def clean_line(line: str) -> str:
        line = Normalizer.remove_ansi(line)
        line = Normalizer.remove_control_chars(line)
        return line.rstrip('\n').rstrip()

    @staticmethod
    def normalize(text: str) -> str:
        text = Normalizer.remove_ansi(text)
        text = Normalizer.remove_control_chars(text)
        text = Normalizer.normalize_newlines(text)
        return text

    @staticmethod
    def is_binary(data: bytes) -> bool:
        try:
            data.decode('utf-8')
            return False
        except UnicodeDecodeError:
            return True
