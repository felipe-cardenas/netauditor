import math
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, field_validator

from netauditor.api.deps import get_repo
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, doc, get_lang, t
from netauditor.topology.builder import build_topology
from netauditor.topology.schema import Layer, Position, TopologyGraph
from netauditor.topology.visio import build_vdx

router = APIRouter(prefix="/api/audits/{audit_id}/topology", tags=["topology"])

GRID_STEP = 200.0


class FinitePosition(BaseModel):
    x: float
    y: float

    @field_validator("x", "y")
    @classmethod
    def _finite(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("el valor debe ser finito")
        return v


class PositionsIn(BaseModel):
    positions: dict[str, FinitePosition]


class LayerIn(BaseModel):
    layer: Layer | None


def _require_audit(repo: Repository, audit_id: int, lang: Lang = "es") -> None:
    if repo.get_audit(audit_id) is None:
        raise HTTPException(status_code=404, detail=t("audit_not_found", lang))


@router.get("", response_model=TopologyGraph)
def get_topology(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> TopologyGraph:
    _require_audit(repo, audit_id, lang)
    return build_topology(repo, audit_id)


@router.put("/positions", status_code=204)
def put_positions(
    audit_id: int, body: PositionsIn, repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> Response:
    _require_audit(repo, audit_id, lang)
    repo.save_topology_positions(audit_id, {k: (p.x, p.y) for k, p in body.positions.items()})
    return Response(status_code=204)


@router.put("/layers/{node_id}", status_code=204)
def put_layer(
    audit_id: int, node_id: str, body: LayerIn, repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> Response:
    _require_audit(repo, audit_id, lang)
    if node_id not in {n.id for n in build_topology(repo, audit_id).nodes}:
        raise HTTPException(status_code=404, detail=t("node_not_found", lang))
    repo.save_layer_override(audit_id, node_id, body.layer)
    return Response(status_code=204)


@router.get("/export.vdx")
def export_vdx(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> Response:
    _require_audit(repo, audit_id, lang)
    graph = build_topology(repo, audit_id)
    positions = {n.id: n.position for n in graph.nodes if n.position is not None}
    missing = sorted(n.id for n in graph.nodes if n.position is None)
    cols = max(1, math.ceil(math.sqrt(len(missing))))
    for i, nid in enumerate(missing):
        positions[nid] = Position(x=(i % cols) * GRID_STEP, y=(i // cols) * GRID_STEP)
    xml = build_vdx(graph, positions, lang)
    return Response(
        content=xml,
        media_type="application/vnd.visio",
        headers={"Content-Disposition": f'attachment; filename="{doc("fn_topology", lang)}_{audit_id}.vdx"'},
    )
