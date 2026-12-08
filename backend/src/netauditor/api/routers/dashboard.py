from typing import Annotated

from fastapi import APIRouter, Depends

from netauditor.api.audit_helpers import audit_to_out
from netauditor.api.deps import get_repo
from netauditor.api.schemas import AttentionOut, ClientProgressOut, DashboardOut
from netauditor.core.dashboard import compute_dashboard
from netauditor.db.repository import Repository

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardOut)
def get_dashboard(repo: Annotated[Repository, Depends(get_repo)]) -> DashboardOut:
    attention, progress = compute_dashboard(repo)
    return DashboardOut(
        atencion=[AttentionOut(audit=audit_to_out(repo, x.audit), altas=x.altas) for x in attention],
        progreso_clientes=[
            ClientProgressOut(
                client_id=p.client_id, nombre=p.nombre, actual=audit_to_out(repo, p.actual),
                anterior=audit_to_out(repo, p.anterior) if p.anterior else None,
                abiertos_actual=p.abiertos_actual, abiertos_anterior=p.abiertos_anterior,
            )
            for p in progress
        ],
    )
