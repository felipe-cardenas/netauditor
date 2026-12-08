from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from netauditor.api.audit_helpers import audit_to_out, finding_out, require_audit
from netauditor.api.deps import get_repo
from netauditor.api.schemas import AuditOut, FindingOut
from netauditor.core.comparison_engine import ComparisonEngine
from netauditor.core.comparison_xlsx import build_comparison_xlsx
from netauditor.core.triage import load_view
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, doc, get_lang, t

router = APIRouter(prefix="/api/compare", tags=["compare"])

XLSX_MEDIA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


class SeverityRow(BaseModel):
    criticidad: str
    audit_a_count: int
    audit_b_count: int


class CategoryRow(BaseModel):
    categoria: str
    audit_a_count: int
    audit_b_count: int


class CompareSummary(BaseModel):
    findings_new_count: int
    findings_resolved_count: int
    findings_persistent_count: int
    devices_new_count: int
    devices_removed_count: int
    audit_a_severity: dict[str, int]
    audit_b_severity: dict[str, int]
    audit_a_category: dict[str, int]
    audit_b_category: dict[str, int]
    devices_a: int
    devices_b: int
    severity_breakdown: list[SeverityRow]
    category_breakdown: list[CategoryRow]
    total_a: int
    total_b: int
    estado_b: dict[str, int]
    falsos_positivos_excluidos: int


class CompareOut(BaseModel):
    audit_a: AuditOut
    audit_b: AuditOut
    summary: CompareSummary
    devices_new: list[str]
    devices_removed: list[str]
    devices_common: list[str]
    findings_new: list[FindingOut]
    findings_resolved: list[FindingOut]
    findings_persistent: list[FindingOut]


def _enriched(repo: Repository, a: int, b: int, lang: Lang = "es") -> dict:
    if a == b:
        raise HTTPException(status_code=422, detail=t("same_audit", lang))
    require_audit(repo, a, lang)
    require_audit(repo, b, lang)
    engine = ComparisonEngine()
    return engine.enrich(engine.compare(a, b))


@router.get("", response_model=CompareOut)
def compare(
    a: int, b: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> CompareOut:
    data = _enriched(repo, a, b, lang)
    view_a, view_b = load_view(repo, a), load_view(repo, b)
    return CompareOut(
        audit_a=audit_to_out(repo, require_audit(repo, a, lang)),
        audit_b=audit_to_out(repo, require_audit(repo, b, lang)),
        summary=CompareSummary.model_validate(data["summary"]),
        devices_new=data["devices_new"],
        devices_removed=data["devices_removed"],
        devices_common=data["devices_common"],
        findings_new=[finding_out(FindingOut, f, lang, view_b) for f in data["findings_new"]],
        findings_resolved=[finding_out(FindingOut, f, lang, view_a) for f in data["findings_resolved"]],
        findings_persistent=[finding_out(FindingOut, f, lang, view_b) for f in data["findings_persistent"]],
    )


@router.get("/export.xlsx")
def export_xlsx(
    a: int, b: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> Response:
    content = build_comparison_xlsx(_enriched(repo, a, b, lang), lang)
    return Response(
        content,
        media_type=XLSX_MEDIA,
        headers={"Content-Disposition": f'attachment; filename="{doc("fn_compare", lang)}.xlsx"'},
    )
