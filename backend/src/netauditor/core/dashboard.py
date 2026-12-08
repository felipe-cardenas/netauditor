"""Tablero de Inicio: auditorias que piden atencion y progreso por cliente."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from ..db.models import Audit
from ..db.repository import Repository
from .triage import PENDIENTES, estado_of

ATENCION_TOP = 5
ATENCION_DIAS = 30


@dataclass
class Attention:
    audit: Audit
    altas: int


@dataclass
class ClientProgress:
    client_id: int
    nombre: str
    actual: Audit
    anterior: Audit | None
    abiertos_actual: int
    abiertos_anterior: int | None


def _counts(repo: Repository, audit_id: int) -> tuple[int, int]:
    """(abiertos, altas) = hallazgos vigentes no aceptados, y de ellos los de criticidad Alta."""
    triage = repo.get_triage(audit_id)
    abiertos = altas = 0
    for f in repo.get_findings_by_audit(audit_id):
        if estado_of(triage, f.id) in PENDIENTES:
            abiertos += 1
            altas += f.criticidad == "Alta"
    return abiertos, altas


def _sort_key(a: Audit) -> tuple[str, int]:
    return (a.fecha, a.id)


def compute_dashboard(repo: Repository, now: datetime | None = None) -> tuple[list[Attention], list[ClientProgress]]:
    """`now` (UTC por defecto) es el reloj para la ventana de "ultimos 30 dias"."""
    now = now or datetime.now(timezone.utc).replace(tzinfo=None)
    cutoff = (now - timedelta(days=ATENCION_DIAS)).strftime("%Y-%m-%d")
    completed = [a for a in repo.list_audits() if a.estado == "completado"]

    latest: dict[int, Audit] = {}
    for a in completed:
        if a.client_id is not None and (a.client_id not in latest or _sort_key(a) > _sort_key(latest[a.client_id])):
            latest[a.client_id] = a

    candidates = list(latest.values()) + [
        a for a in completed if a.client_id is None and a.fecha[:10] >= cutoff
    ]
    attention = []
    for a in candidates:
        altas = _counts(repo, a.id)[1]
        if altas > 0:
            attention.append(Attention(a, altas))
    attention.sort(key=lambda x: (x.altas, x.audit.fecha, x.audit.id), reverse=True)

    progress = []
    for c in repo.list_clients():
        actual = latest.get(c.id)
        if actual is None:
            continue
        prev = repo.previous_audits(actual)
        anterior = prev[0] if prev else None
        progress.append(ClientProgress(
            client_id=c.id, nombre=c.nombre, actual=actual, anterior=anterior,
            abiertos_actual=_counts(repo, actual.id)[0],
            abiertos_anterior=_counts(repo, anterior.id)[0] if anterior else None,
        ))
    progress.sort(key=lambda p: _sort_key(p.actual), reverse=True)
    return attention[:ATENCION_TOP], progress
