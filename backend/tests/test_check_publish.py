import hashlib
import importlib.util
import sys
from pathlib import Path

import pytest

_REPO = Path(__file__).resolve().parents[2]
_SCRIPT = _REPO / "scripts" / "check_publish.py"
_spec = importlib.util.spec_from_file_location("check_publish", _SCRIPT)
_mod = importlib.util.module_from_spec(_spec)
sys.modules["check_publish"] = _mod
_spec.loader.exec_module(_mod)
scan = _mod.scan

# Termino sintetico: los terminos reales solo existen como digests en el script.
_FAKE = "acmecorp"


@pytest.fixture
def fake_denylist(monkeypatch):
    monkeypatch.setattr(_mod, "FORBIDDEN_DIGESTS", frozenset({hashlib.sha256(_FAKE.encode()).hexdigest()}))


def test_script_has_no_plaintext_denylist():
    src = _SCRIPT.read_text(encoding="utf-8")
    assert "BRAND_RE" not in src
    assert "SELF_PATHS" not in src
    assert len(_mod.FORBIDDEN_DIGESTS) >= 1
    assert all(len(d) == 64 for d in _mod.FORBIDDEN_DIGESTS)


def test_flags_term_ip_and_instance(tmp_path, fake_denylist):
    # IP e instancia se arman en tiempo de ejecucion: el escaner tambien revisa este archivo.
    ip = ".".join(["172", "16", "5", "4"])
    host = "example." + "service-now" + ".com"
    (tmp_path / "a.py").write_text(f'x = "AcmeCorp"\nip = "{ip}"\nu = "{host}"\n')
    reasons = {v.reason for v in scan(tmp_path)}
    assert reasons == {"marca prohibida", "IP no documental", "instancia externa"}


def test_hit_in_file_exits_nonzero_and_reports_path(tmp_path, fake_denylist, capsys):
    (tmp_path / "sub").mkdir()
    (tmp_path / "sub" / "notes.md").write_text("hecho para ACMECORP\n")
    assert _mod.main(["check_publish.py", str(tmp_path)]) == 1
    assert "sub/notes.md:1: marca prohibida" in capsys.readouterr().out


def test_clean_tree_exits_zero(tmp_path, fake_denylist):
    (tmp_path / "ok.txt").write_text("nada que ver aqui\nacme corp separado\n")
    assert _mod.main(["check_publish.py", str(tmp_path)]) == 0


@pytest.mark.parametrize("text", [
    "url = https://acmecorp.example.net/x",
    "host acmecorp-prod.example.net",
    "dev_acmecorp_01",
    "ACMECORP.local",
])
def test_term_inside_compound_token_is_caught(tmp_path, fake_denylist, text):
    (tmp_path / "h.txt").write_text(text + "\n")
    assert [v.reason for v in scan(tmp_path)] == ["marca prohibida"]


def test_allows_doc_ips_and_ignores_skip_dirs(tmp_path, fake_denylist):
    (tmp_path / "ok.txt").write_text("192.0.2.1 198.51.100.7 203.0.113.9 10.1.1.1 127.0.0.1 255.255.255.0 0.0.0.0")
    for d in ("data", "node_modules", ".superpowers"):
        (tmp_path / d).mkdir()
        (tmp_path / d / "x.txt").write_text("acmecorp " + ".".join(["8"] * 4))
    assert scan(tmp_path) == []


def test_scanner_scans_its_own_files(tmp_path, fake_denylist):
    (tmp_path / "scripts").mkdir()
    (tmp_path / "scripts" / "check_publish.py").write_text('T = "acmecorp"\n')
    assert [v.path for v in scan(tmp_path)] == ["scripts/check_publish.py"]


def test_flags_forbidden_files(tmp_path):
    (tmp_path / "auditor.db").write_bytes(b"x")
    assert [v.reason for v in scan(tmp_path)] == ["archivo prohibido"]


def test_real_script_passes_on_repo():
    assert _mod.main(["check_publish.py", str(_REPO)]) == 0
