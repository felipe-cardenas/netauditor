from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request

from netauditor.api.audit_helpers import audit_to_out, finding_out, require_audit, to_model
from netauditor.api.deps import get_repo
from netauditor.api.schemas import (
    CoverageOut, DeviceOut, EvidenceLineOut, EvidenceOut, FindingOut, SummaryOut, TriageResult, TriageUpdate,
)
from netauditor.core import coverage_view, summary, user_rules
from netauditor.core.triage import EstadoFiltro, load_view
from netauditor.core.evidence_context import evidence_view, full_output_view
from netauditor.db.repository import Repository
from netauditor.i18n.rules import localize_rule
from netauditor.i18n import Lang, get_lang, t, translate_stored

router = APIRouter(prefix="/api/audits/{audit_id}", tags=["summary"])


@router.get("/summary", response_model=SummaryOut)
def get_summary(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)],
    estado: EstadoFiltro = "vigentes",
) -> SummaryOut:
    audit = require_audit(repo, audit_id, lang)
    data = summary.build_summary(repo, audit_id, estado)
    data["limitaciones"] = [translate_stored(x, lang) for x in data["limitaciones"]]
    return SummaryOut.model_validate({"audit": audit_to_out(repo, audit), **data})


@router.get("/devices", response_model=list[DeviceOut])
def list_devices(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> list[DeviceOut]:
    require_audit(repo, audit_id, lang)
    devices = sorted(repo.get_devices_by_audit(audit_id), key=lambda d: (d.hostname, d.id))
    return [to_model(DeviceOut, d) for d in devices]


@router.get("/findings", response_model=list[FindingOut])
def list_findings(
    audit_id: int,
    repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
    criticidad: str | None = None,
    categoria: str | None = None,
    device_id: int | None = None,
    estado: EstadoFiltro = "vigentes",
) -> list[FindingOut]:
    require_audit(repo, audit_id, lang)
    found = summary.filter_findings(repo, audit_id, criticidad, categoria, device_id, estado)
    view = load_view(repo, audit_id)
    return [finding_out(FindingOut, f, lang, view) for f in found]


@router.put("/triage", response_model=TriageResult)
def put_triage(
    audit_id: int, body: TriageUpdate,
    repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)],
) -> TriageResult:
    """Estado manual de varios hallazgos; 'abierto' revierte (borra la fila). Todo o nada."""
    require_audit(repo, audit_id, lang)
    if not set(body.finding_ids) <= repo.finding_ids(audit_id):
        raise HTTPException(status_code=404, detail=t("triage_finding_not_in_audit", lang))
    return TriageResult(updated=repo.set_triage(body.finding_ids, body.estado, body.nota))


@router.get("/findings/{finding_id}/evidence", response_model=EvidenceOut)
def get_finding_evidence(
    audit_id: int,
    finding_id: int,
    repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
    modo: Literal["contexto", "completo"] = "contexto",
) -> EvidenceOut:
    require_audit(repo, audit_id, lang)
    finding = next((f for f in repo.get_findings_by_audit(audit_id) if f.id == finding_id), None)
    if finding is None:
        raise HTTPException(status_code=404, detail=t("finding_not_found", lang))

    hostname, comando = finding.hostname, finding.comando_origen

    def missing(mensaje: str) -> EvidenceOut:
        lineas = evidence_view(translate_stored(finding.evidencia, lang), None, 3)
        return EvidenceOut(
            hostname=hostname, comando=comando, encontrado_salida=False, mensaje=mensaje,
            lineas=[EvidenceLineOut.model_validate(ln) for ln in lineas],
        )

    if not hostname or not comando:
        return missing(t("no_cmd_info", lang))

    device = None
    if finding.device_id:
        device = next((d for d in repo.get_devices_by_audit(audit_id) if d.id == finding.device_id), None)
    if device is None:
        device = repo.find_device_by_hostname(audit_id, hostname)
    if device is None:
        return missing(t("device_not_found", lang, hostname=hostname))

    output = repo.find_command_output(device.id, comando)
    if output is None or not output.contenido:
        return missing(t("output_not_found", lang, cmd=comando, hostname=hostname))

    if modo == "completo":
        lineas = full_output_view(finding.evidencia, output.contenido)
    else:
        lineas = evidence_view(finding.evidencia, output.contenido, 3)
    return EvidenceOut(
        hostname=hostname, comando=comando, encontrado_salida=True, mensaje=None,
        lineas=[EvidenceLineOut.model_validate(ln) for ln in lineas],
    )


@router.get("/coverage", response_model=CoverageOut, response_model_by_alias=True)
def get_coverage(
    audit_id: int,
    request: Request,
    repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> CoverageOut:
    require_audit(repo, audit_id, lang)
    # Mismas reglas (y flag enabled) que devuelve GET /api/rules
    rules = [localize_rule(r, lang) for r in user_rules.list_rules(request.app.state.data_dir)]
    return CoverageOut.model_validate(coverage_view.build_coverage(repo, audit_id, rules))
