"""Rutas de datos de usuario. Nunca junto al codigo."""
import os
from pathlib import Path

from platformdirs import user_data_dir


def get_data_dir() -> Path:
    override = os.environ.get("NETAUDITOR_DATA_DIR")
    path = Path(override) if override else Path(user_data_dir("NetAuditor", appauthor=False))
    path.mkdir(parents=True, exist_ok=True)
    return path


def get_db_path() -> Path:
    return get_data_dir() / "auditor.db"


DEFAULT_MAX_UPLOAD_MB = 512


def get_max_upload_bytes() -> int:
    raw = os.environ.get("NETAUDITOR_MAX_UPLOAD_MB")
    try:
        mb = float(raw) if raw else DEFAULT_MAX_UPLOAD_MB
    except ValueError:
        mb = DEFAULT_MAX_UPLOAD_MB
    return int(mb * 1024 * 1024)
