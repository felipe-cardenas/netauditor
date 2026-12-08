import io
import zipfile
from pathlib import Path

import pytest
from openpyxl import load_workbook

from netauditor.db.models import Audit, Finding
from netauditor.db.repository import Repository

RAW = Path(__file__).resolve().parents[2] / "examples" / "demo-dataset" / "raw"
SECRETS = ["demo-community-x", "0822455D0A16", "demo-psk-secret"]
EXTRA = (
    "snmp-server community demo-community-x RO\n"
    "username opdemo password 7 0822455D0A16\n"
    "crypto isakmp key demo-psk-secret address 0.0.0.0\n"
    "pre-shared-key demo-psk-secret\n"
)


@pytest.fixture
def secret_audit(client, tmp_path, wait_until):
    # Reglas de usuario cuya evidencia captura la linea completa, para que los secretos
    # lleguen a los hallazgos exportados.
    for i, pat in enumerate([r"(snmp-server community \S+ \S+)", r"(username \S+ password 7 \S+)",
                             r"(pre-shared-key \S+)"], start=1):
        rule = {"id": f"USR-00{i}", "categoria": "Seguridad", "criticidad": "Alta",
                "descripcion": f"Secreto expuesto {i}",
                "condicion": {"tipo": "regex", "comando": "show running-config", "patron": pat}}
        assert client.post("/api/rules", json=rule).status_code == 201
    zp = tmp_path / "secrets.zip"
    with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(RAW.glob("*.txt")):
            text = f.read_text(encoding="utf-8")
            if f.stem == "ACC-SW01":
                text = text.replace("hostname ACC-SW01\n", "hostname ACC-SW01\n" + EXTRA, 1)
            zf.writestr(f.name, text)
    r = client.post("/api/audits", data={"nombre": "Secretos"},
                    files={"file": ("s.zip", zp.read_bytes(), "application/zip")})
    jid = r.json()["job_id"]
    st = wait_until(lambda: client.get(f"/api/jobs/{jid}").json(),
                    lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60)
    assert st["status"] == "done"
    return st["audit_id"]


def _text(fmt: str, body: bytes) -> str:
    if fmt in ("json", "md"):
        return body.decode("utf-8")
    if fmt == "xlsx":
        return _xlsx_text(body)
    out = []
    with zipfile.ZipFile(io.BytesIO(body)) as zf:
        for n in zf.namelist():
            data = zf.read(n)
            out.append(_xlsx_text(data) if n.endswith(".xlsx") else data.decode("utf-8"))
    return "\n".join(out)


def _xlsx_text(body: bytes) -> str:
    wb = load_workbook(io.BytesIO(body))
    return "\n".join(str(c.value) for ws in wb for row in ws.iter_rows() for c in row
                     if c.value is not None)


@pytest.mark.parametrize("fmt", ["json", "xlsx", "md", "zip"])
def test_export_anonymized_has_no_secrets(client, secret_audit, fmt):
    r = client.get(f"/api/audits/{secret_audit}/export/{fmt}")
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    text = _text(fmt, r.content)
    assert text
    for s in SECRETS:
        assert s not in text


@pytest.mark.parametrize("fmt", ["json", "xlsx", "zip"])
def test_export_plain_keeps_secrets(client, secret_audit, fmt):
    r = client.get(f"/api/audits/{secret_audit}/export/{fmt}", params={"anonymize": "false"})
    assert r.status_code == 200
    text = _text(fmt, r.content)
    for s in SECRETS:
        assert s in text


def test_zip_contents(client, secret_audit):
    r = client.get(f"/api/audits/{secret_audit}/export/zip")
    assert "paquete_auditoria_completo.zip" in r.headers["content-disposition"]
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert sorted(n.rsplit(".", 1)[1] for n in names) == ["json", "md", "xlsx"]


def test_grouped_inferred_not_empty(client, secret_audit):
    repo = Repository()
    grouped = repo.get_findings_grouped(secret_audit)
    assert any(g["requiere_validacion_manual"] for g in grouped)
    data = client.get(f"/api/audits/{secret_audit}/export/json").json()
    assert data["hallazgos_inferidos"]
    assert data["hallazgos_confirmados"]
    assert all(g["requiere_validacion_manual"] for g in data["hallazgos_inferidos"])
    assert not any(g["requiere_validacion_manual"] for g in data["hallazgos_confirmados"])


def test_export_coverage_matches_endpoint(client, demo_audit):
    cov = client.get(f"/api/audits/{demo_audit}/coverage").json()
    data = client.get(f"/api/audits/{demo_audit}/export/json").json()
    assert cov["global"]["porcentaje"] > 0
    assert data["cobertura"]["global_score"] == cov["global"]["porcentaje"]
    assert data["resumen"]["completitud_global"] == cov["global"]["porcentaje"]
    assert len(data["cobertura"]["device_scores"]) == len(cov["equipos"])


def test_export_limitations_present(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="L", fecha="2026-01-01", estado="completado"))
    repo.save_audit_notes(aid, ["falta show version"], ["a.txt: vacio"])
    data = client.get(f"/api/audits/{aid}/export/json").json()
    assert data["limitaciones"] == ["falta show version"]
    assert data["archivos_descartados"] == ["a.txt: vacio"]
    assert data["resumen"]["limitaciones"] == 1


def test_export_evidencia_rep_redacted(client):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="E", fecha="2026-01-01", estado="completado"))
    repo.save_finding(Finding(audit_id=aid, hostname="h", regla_id="R1", hallazgo="x",
                              evidencia="snmp-server community demo-community-x RO"))
    plain = client.get(f"/api/audits/{aid}/export/json", params={"anonymize": "false"}).text
    anon = client.get(f"/api/audits/{aid}/export/json").text
    assert "demo-community-x" in plain
    assert "demo-community-x" not in anon


def test_export_tmp_cleaned(client, tmp_path, secret_audit):
    for fmt in ("json", "xlsx", "md", "zip"):
        assert client.get(f"/api/audits/{secret_audit}/export/{fmt}").status_code == 200
    assert not list(tmp_path.glob("export_*"))
    assert not [p for p in tmp_path.iterdir() if p.name.startswith("tmp")]


def test_export_unknown_format_422(client, demo_audit):
    assert client.get(f"/api/audits/{demo_audit}/export/pdf").status_code == 422


def test_export_missing_audit_404(client):
    assert client.get("/api/audits/9999/export/json").status_code == 404


def test_export_device_evidencia_hostname_redacted(client):
    from netauditor.db.models import Device
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="D", fecha="2026-01-01", estado="completado"))
    repo.save_device(Device(audit_id=aid, hostname="h1",
                            evidencia_hostname="snmp-server community demo-community-x RO"))
    anon = _xlsx_text(client.get(f"/api/audits/{aid}/export/xlsx").content)
    plain = _xlsx_text(client.get(f"/api/audits/{aid}/export/xlsx",
                                  params={"anonymize": "false"}).content)
    assert "demo-community-x" not in anon and "demo-community-x" in plain


def test_export_metadata_branding(client, demo_audit):
    from netauditor import __version__
    meta = client.get(f"/api/audits/{demo_audit}/export/json").json()["metadata"]
    assert meta["app"] == "NetAuditor" and meta["version"] == __version__
    md = client.get(f"/api/audits/{demo_audit}/export/md").text
    assert "Generado por NetAuditor" in md
