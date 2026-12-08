"""Helpers compartidos por los routers de auditorias."""
import dataclasses
from typing import Any, TypeVar

from fastapi import HTTPException
from pydantic import BaseModel

from netauditor.api.schemas import AuditOut
from netauditor.core.triage import TriageView
from netauditor.db.models import Audit
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, t
from netauditor.i18n.rules import localize_finding

M = TypeVar("M", bound=BaseModel)


def count_rows(repo: Repository, table: str, audit_id: int) -> int:
    row = repo.db.fetchone(f"SELECT COUNT(*) AS n FROM {table} WHERE audit_id=?", (audit_id,))  # noqa: S608
    return int(row["n"])


def audit_to_out(repo: Repository, a: Audit) -> AuditOut:
    previous = repo.previous_audits(a)
    vigentes, descartados, heredados = repo.triage_counts(a.id)
    return AuditOut(
        client_id=a.client_id, previous_audit_id=previous[0].id if previous else None,
        id=a.id, nombre=a.nombre, cliente=a.cliente, fecha=a.fecha,
        descripcion=a.descripcion, estado=a.estado,
        device_count=count_rows(repo, "devices", a.id),
        finding_count=vigentes, descartados=descartados, heredados=heredados,
    )


def require_audit(repo: Repository, audit_id: int, lang: Lang = "es") -> Audit:
    audit = repo.get_audit(audit_id)
    if audit is None:
        raise HTTPException(status_code=404, detail=t("audit_not_found", lang))
    return audit


def to_model(model: type[M], obj: Any) -> M:
    """Dataclass -> modelo pydantic, descartando los campos None (usan el default del modelo)."""
    return model.model_validate({k: v for k, v in dataclasses.asdict(obj).items() if v is not None})


def finding_out(model: type[M], obj: Any, lang: Lang, triage: TriageView | None = None) -> M:
    """Hallazgo (dataclass o dict) -> modelo pydantic con textos en el idioma pedido.

    `triage` (cargado una vez por auditoria) agrega estado, nota, herencia y "Reapareció".
    """
    data = obj if isinstance(obj, dict) else dataclasses.asdict(obj)
    out = {k: v for k, v in localize_finding(data, lang).items() if v is not None}
    if triage is not None:
        out.update(triage.fields(data["id"]))
    return model.model_validate(out)
