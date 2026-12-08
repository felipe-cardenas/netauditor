from netauditor.core.evidence_context import build_evidence_context, evidence_view
from netauditor.db.models import Audit, CommandOutput, Device, Finding
from netauditor.db.repository import Repository

OUTPUT = "\n".join(f"line {i}" for i in range(1, 11)) + "\nshutdown here\nline 12\nshutdown here"


def _seed(output: str = OUTPUT, evidencia: str = "shutdown here", comando: str = "show run",
          hostname: str = "sw-a", with_output: bool = True, with_device: bool = True):
    repo = Repository()
    aid = repo.create_audit(Audit(nombre="E", fecha="2026-01-01", estado="completado"))
    did = 0
    if with_device:
        did = repo.save_device(Device(audit_id=aid, hostname=hostname))
        if with_output:
            repo.save_command_output(CommandOutput(device_id=did, comando=comando, contenido=output))
    fid = repo.save_finding(Finding(
        audit_id=aid, device_id=did, hostname=hostname, regla_id="R1", hallazgo="h",
        evidencia=evidencia, comando_origen=comando,
    ))
    return aid, fid


def _get(client, aid, fid, modo="contexto"):
    return client.get(f"/api/audits/{aid}/findings/{fid}/evidence", params={"modo": modo})


def test_evidence_context_marks_lines(client):
    aid, fid = _seed()
    body = _get(client, aid, fid).json()
    assert body["encontrado_salida"] is True and body["mensaje"] is None
    assert body["hostname"] == "sw-a" and body["comando"] == "show run"
    lines = body["lineas"]
    # coincidencias en lineas 11 y 13 (1-based); contexto +-3 -> 8..16 (13+3 = 16 > 13 total)
    assert [ln["numero"] for ln in lines] == [8, 9, 10, 11, 12, 13]
    assert [ln["coincide"] for ln in lines] == [False, False, False, True, False, True]
    assert lines[3]["texto"] == "shutdown here"


def test_evidence_full_marks_all_occurrences(client):
    aid, fid = _seed(evidencia="shutdown here\n\n  line 2  ")
    lines = _get(client, aid, fid, "completo").json()["lineas"]
    assert len(lines) == 13
    assert [ln["numero"] for ln in lines] == list(range(1, 14))
    assert {ln["numero"] for ln in lines if ln["coincide"]} == {2, 11, 13}


def test_evidence_missing_output_message(client):
    aid, fid = _seed(with_output=False, evidencia="a\nb")
    body = _get(client, aid, fid).json()
    assert body["encontrado_salida"] is False
    assert body["mensaje"] == "No se encontró la salida del comando 'show run' para sw-a."
    assert body["lineas"] == [
        {"numero": None, "texto": "a", "coincide": True},
        {"numero": None, "texto": "b", "coincide": True},
    ]

    aid, fid = _seed(with_device=False)
    body = _get(client, aid, fid).json()
    assert body["mensaje"] == "No se encontró el equipo sw-a en la base de datos."
    assert body["encontrado_salida"] is False

    aid, fid = _seed(comando="")
    body = _get(client, aid, fid).json()
    assert body["mensaje"] == "No hay información de comando original para este hallazgo."
    assert body["encontrado_salida"] is False


def test_evidence_long_line_truncated(client):
    long = "x" * 300
    aid, fid = _seed(output=f"a\n{long}\nb", evidencia="x" * 10)
    lines = _get(client, aid, fid).json()["lineas"]
    hit = next(ln for ln in lines if ln["coincide"])
    assert hit["texto"] == "x" * 200 + "..."
    assert hit["numero"] == 2


def test_evidence_404(client):
    aid, fid = _seed()
    assert _get(client, 9999, fid).status_code == 404
    assert _get(client, aid, 9999).status_code == 404
    other_aid, _ = _seed()
    assert _get(client, other_aid, fid).status_code == 404
    assert client.get(f"/api/audits/{aid}/findings/{fid}/evidence", params={"modo": "x"}).status_code == 422


def test_evidence_view_matches_html_builder():
    html = build_evidence_context("shutdown here", OUTPUT, context_lines=2)
    view = evidence_view("shutdown here", OUTPUT, 2)
    assert html.count("&gt;&gt; ") == sum(1 for ln in view if ln["coincide"])
    assert evidence_view("a\nb", None, 3)[0] == {"numero": None, "texto": "a", "coincide": True}
    assert len(evidence_view("\n".join(str(i) for i in range(20)), "", 3)) == 8
