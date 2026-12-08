from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from netauditor.api.deps import get_repo
from netauditor.api.schemas import ClientCreate, ClientOut, ClientRename
from netauditor.core.clients import normalize_client
from netauditor.db.models import Client
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, get_lang, t

router = APIRouter(prefix="/api/clients", tags=["clients"])


def _out(repo: Repository, c: Client) -> ClientOut:
    count, last = repo.client_stats().get(c.id, (0, None))
    return ClientOut(id=c.id, nombre=c.nombre, audit_count=count, last_audit_fecha=last)


def _clean_name(nombre: str, lang: Lang) -> str:
    limpio, _ = normalize_client(nombre)
    if not limpio:
        raise HTTPException(status_code=422, detail=t("name_empty", lang))
    return limpio


@router.get("", response_model=list[ClientOut])
def list_clients(repo: Annotated[Repository, Depends(get_repo)]) -> list[ClientOut]:
    stats = repo.client_stats()
    return [
        ClientOut(id=c.id, nombre=c.nombre, audit_count=stats.get(c.id, (0, None))[0],
                  last_audit_fecha=stats.get(c.id, (0, None))[1])
        for c in repo.list_clients()
    ]


@router.post("", response_model=ClientOut, status_code=201)
def create_client(
    body: ClientCreate, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> ClientOut:
    limpio = _clean_name(body.nombre, lang)
    if repo.get_client_by_norm(normalize_client(limpio)[1]) is not None:
        raise HTTPException(status_code=409, detail=t("client_exists", lang))
    new_id = repo.create_client(limpio)
    client = repo.get_client(new_id)
    assert client is not None
    return _out(repo, client)


@router.patch("/{client_id}", response_model=ClientOut)
def rename_client(
    client_id: int, body: ClientRename, repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> ClientOut:
    if repo.get_client(client_id) is None:
        raise HTTPException(status_code=404, detail=t("client_not_found", lang))
    limpio = _clean_name(body.nombre, lang)
    try:
        repo.rename_client(client_id, limpio)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=t("client_exists", lang)) from exc
    client = repo.get_client(client_id)
    assert client is not None
    return _out(repo, client)
