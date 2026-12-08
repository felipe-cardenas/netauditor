"""Triage de hallazgos: identidad de instancia, filtro de estado y herencia por cliente."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Literal

from ..db.models import Audit, Finding, TriageRow

if TYPE_CHECKING:
    from ..db.repository import Repository

ESTADOS = ("aceptado", "falso_positivo", "corregido")
ABIERTO = "abierto"
HEREDABLES = ("aceptado", "falso_positivo")
EstadoTriage = Literal["abierto", "aceptado", "falso_positivo", "corregido"]
PENDIENTES = ("abierto", "corregido")  # vigentes no aceptados: lo que aun pide atencion
EstadoFiltro = Literal["vigentes", "todos", "pendientes", "abierto", "aceptado", "falso_positivo", "corregido"]


def instance_key(f: Finding | dict[str, Any]) -> str:
    """Clave de instancia de un hallazgo: regla|equipo|objeto."""
    if isinstance(f, dict):
        regla, host, objeto = f.get("regla_id", ""), f.get("hostname", ""), f.get("objeto", "")
    else:
        regla, host, objeto = f.regla_id, f.hostname, f.objeto
    return f"{regla}|{host}|{objeto or ''}"


def matches_estado(estado: str, filtro: EstadoFiltro) -> bool:
    """`estado` es el efectivo ('abierto' cuando no hay fila)."""
    if filtro == "todos":
        return True
    if filtro == "vigentes":
        return estado != "falso_positivo"
    if filtro == "pendientes":
        return estado in PENDIENTES
    return estado == filtro


def estado_of(triage: dict[int, TriageRow], finding_id: int) -> str:
    row = triage.get(finding_id)
    return row.estado if row else ABIERTO


def _resolve_keys(repo: Repository, audit: Audit, keys: set[str]) -> dict[str, tuple[Audit, TriageRow | None]]:
    """Para cada clave, la auditoria anterior mas reciente donde aparece y su fila de triage vigente alli.

    La fila es la de updated_at mayor entre los hallazgos con esa clave; None si la clave estaba abierta.
    """
    resolved: dict[str, tuple[Audit, TriageRow | None]] = {}
    pending = set(keys)
    for prev in repo.previous_audits(audit):
        if not pending:
            break
        triage = repo.get_triage(prev.id)
        found: dict[str, TriageRow | None] = {}
        for f in repo.get_findings_by_audit(prev.id):
            key = instance_key(f)
            if key not in pending:
                continue
            row = triage.get(f.id)
            best = found.get(key)
            if key not in found or (row is not None and (best is None or row.updated_at > best.updated_at)):
                found[key] = row
        for key, row in found.items():
            resolved[key] = (prev, row)
        pending -= found.keys()
    return resolved


def _open_by_key(repo: Repository, audit_id: int) -> dict[str, list[int]]:
    triage = repo.get_triage(audit_id)
    groups: dict[str, list[int]] = {}
    for f in repo.get_findings_by_audit(audit_id):
        if f.id not in triage:
            groups.setdefault(instance_key(f), []).append(f.id)
    return groups


def inherit_triage(repo: Repository, audit_id: int) -> int:
    """Copia aceptado/falso_positivo de la auditoria anterior que resuelve cada clave. Devuelve cuantos heredaron."""
    audit = repo.get_audit(audit_id)
    if audit is None or audit.client_id is None:
        return 0
    pending = _open_by_key(repo, audit_id)
    if not pending:
        return 0
    rows: list[tuple[int, str, str, int]] = []
    for key, (prev, row) in _resolve_keys(repo, audit, set(pending)).items():
        if row is not None and row.estado in HEREDABLES:
            rows.extend((fid, row.estado, row.nota, prev.id) for fid in pending[key])
    return repo.insert_inherited_triage(rows) if rows else 0


def reappeared(repo: Repository, audit_id: int) -> dict[int, tuple[int, str]]:
    """finding_id abierto -> (audit_id, nombre) de la auditoria anterior donde su clave estaba 'corregido'."""
    audit = repo.get_audit(audit_id)
    if audit is None or audit.client_id is None:
        return {}
    pending = _open_by_key(repo, audit_id)
    if not pending:
        return {}
    out: dict[int, tuple[int, str]] = {}
    for key, (prev, row) in _resolve_keys(repo, audit, set(pending)).items():
        if row is not None and row.estado == "corregido":
            out.update({fid: (prev.id, prev.nombre) for fid in pending[key]})
    return out


@dataclass
class TriageView:
    """Datos de triage de una auditoria, cargados una vez para serializar sus hallazgos sin N+1."""
    rows: dict[int, TriageRow] = field(default_factory=dict)
    reappeared: dict[int, tuple[int, str]] = field(default_factory=dict)
    audit_names: dict[int, str] = field(default_factory=dict)

    def fields(self, finding_id: int) -> dict[str, Any]:
        row = self.rows.get(finding_id)
        re = self.reappeared.get(finding_id)
        origen = row.origen_audit_id if row else None
        return {
            "estado": row.estado if row else ABIERTO,
            "nota": row.nota if row else "",
            "heredado": row.heredado if row else False,
            "origen_audit_id": origen,
            "origen_audit_nombre": self.audit_names.get(origen) if origen is not None else None,
            "reaparecido_de": {"audit_id": re[0], "nombre": re[1]} if re else None,
        }


def load_view(repo: Repository, audit_id: int) -> TriageView:
    rows = repo.get_triage(audit_id)
    origins = {r.origen_audit_id for r in rows.values() if r.origen_audit_id is not None}
    names: dict[int, str] = {}
    for oid in origins:
        a = repo.get_audit(oid)
        if a is not None:
            names[oid] = a.nombre
    return TriageView(rows=rows, reappeared=reappeared(repo, audit_id), audit_names=names)
