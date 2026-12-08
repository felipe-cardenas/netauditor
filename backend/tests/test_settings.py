from netauditor.db.database import Database
from netauditor.settings import get_data_dir, get_db_path


def test_data_dir_env_override(tmp_path, monkeypatch):
    monkeypatch.setenv("NETAUDITOR_DATA_DIR", str(tmp_path / "d"))
    assert get_data_dir() == tmp_path / "d" and (tmp_path / "d").is_dir()
    assert get_db_path() == tmp_path / "d" / "auditor.db"


def test_database_reset_instance(tmp_path):
    Database.reset_instance()
    a = Database(str(tmp_path / "a.db"))
    Database.reset_instance()
    b = Database(str(tmp_path / "b.db"))
    assert a is not b and b.db_path.endswith("b.db")
    Database.reset_instance()
