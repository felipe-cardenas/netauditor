import io
import zipfile
from pathlib import Path

import pytest
from openpyxl import load_workbook

RAW = Path(__file__).resolve().parents[2] / "examples" / "demo-dataset" / "raw"
REMOVED = "ACC-SW03"


def _upload(client, wait_until, zip_path: Path, nombre: str) -> int:
    r = client.post(
        "/api/audits", data={"nombre": nombre},
        files={"file": ("d.zip", zip_path.read_bytes(), "application/zip")},
    )
    jid = r.json()["job_id"]
    st = wait_until(
        lambda: client.get(f"/api/jobs/{jid}").json(),
        lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60,
    )
    assert st["status"] == "done"
    return st["audit_id"]


@pytest.fixture
def pair(client, demo_audit, tmp_path, wait_until):
    """(a, b): demo completo y demo sin un equipo."""
    variant = tmp_path / "variant.zip"
    with zipfile.ZipFile(variant, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(RAW.glob("*.txt")):
            if f.stem != REMOVED:
                zf.write(f, arcname=f.name)
    return demo_audit, _upload(client, wait_until, variant, "Modificada")


def test_compare_demo_vs_modified(client, pair):
    a, b = pair
    r = client.get("/api/compare", params={"a": a, "b": b})
    assert r.status_code == 200
    c = r.json()
    assert c["devices_removed"] == [REMOVED]
    assert c["devices_new"] == []
    assert len(c["devices_common"]) == 7
    assert c["summary"]["findings_resolved_count"] > 0
    assert c["summary"]["devices_removed_count"] == 1
    assert c["audit_a"]["id"] == a and c["audit_b"]["id"] == b
    s = c["summary"]
    assert s["devices_a"] == 8 and s["devices_b"] == 7
    assert s["total_a"] == c["audit_a"]["finding_count"]
    assert s["total_b"] == c["audit_b"]["finding_count"]
    assert sum(r["audit_a_count"] for r in s["severity_breakdown"]) == s["total_a"]


def test_compare_deterministic(client, pair):
    a, b = pair
    one = client.get("/api/compare", params={"a": a, "b": b}).json()
    two = client.get("/api/compare", params={"a": a, "b": b}).json()
    assert one == two
    keys = [(f["hostname"], f["regla_id"], f["hallazgo"]) for f in one["findings_resolved"]]
    assert keys == sorted(keys)


def test_compare_same_audit_422(client, demo_audit):
    r = client.get("/api/compare", params={"a": demo_audit, "b": demo_audit})
    assert r.status_code == 422
    assert r.json()["detail"] == "Seleccione dos auditorías diferentes."
    r = client.get("/api/compare/export.xlsx", params={"a": demo_audit, "b": demo_audit})
    assert r.status_code == 422


def test_compare_unknown_audit_404(client, demo_audit):
    assert client.get("/api/compare", params={"a": demo_audit, "b": 9999}).status_code == 404
    assert client.get("/api/compare", params={"a": 9999, "b": demo_audit}).status_code == 404


def test_compare_breakdown_order(client, pair):
    a, b = pair
    s = client.get("/api/compare", params={"a": a, "b": b}).json()["summary"]
    sev = [r["criticidad"] for r in s["severity_breakdown"]]
    known = [x for x in sev if x in ("Alta", "Media", "Baja")]
    assert sev[: len(known)] == known
    assert known == [x for x in ("Alta", "Media", "Baja") if x in known]
    cats = [r["categoria"] for r in s["category_breakdown"]]
    assert cats == sorted(cats) and cats
    assert set(s["audit_a_severity"]) | set(s["audit_b_severity"]) == set(sev)
    assert sum(s["audit_a_category"].values()) == sum(r["audit_a_count"] for r in s["category_breakdown"])


def test_compare_xlsx_sheets(client, pair):
    a, b = pair
    r = client.get("/api/compare/export.xlsx", params={"a": a, "b": b})
    assert r.status_code == 200
    assert 'filename="Comparacion.xlsx"' in r.headers["content-disposition"]
    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["Resumen", "Criticidad", "Categorías", "Resueltos", "Persistentes", "Equipos"]

    def header(name):
        return [c.value for c in wb[name][1]]

    assert header("Resumen") == ["Métrica", "Valor"]
    assert [row[0].value for row in wb["Resumen"].iter_rows(min_row=2)] == [
        "Total hallazgos A", "Total hallazgos B", "Equipos A", "Equipos B",
        "Hallazgos nuevos en B", "Hallazgos resueltos", "Hallazgos persistentes",
        "Equipos nuevos en B", "Equipos eliminados de A",
    ]
    assert header("Criticidad") == ["Criticidad", "Auditoría A", "Auditoría B", "Diferencia"]
    assert header("Categorías") == ["Categoría", "Auditoría A", "Auditoría B", "Diferencia"]
    detail = ["Hostname", "Hallazgo", "Criticidad", "Categoría", "Recomendación", "Comando", "Evidencia"]
    assert header("Resueltos") == detail
    assert header("Persistentes") == detail
    assert header("Equipos") == ["Equipo", "Estado"]
    assert [c.value for c in wb["Equipos"][2]] == [REMOVED, "Eliminado de A"]
    # No se deja basura en el directorio de datos
    assert not list(Path(client.app.state.data_dir).glob("*.xlsx"))
