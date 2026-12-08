"""Clientes: normalizacion de nombres y resolucion contra el repositorio."""
from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ..db.repository import Repository


def normalize_client(nombre: str) -> tuple[str, str]:
    """Devuelve (nombre_limpio, nombre_norm): strip + espacios colapsados, y casefold (conserva acentos)."""
    limpio = " ".join(nombre.split())
    return limpio, limpio.casefold()


def resolve_client(repo: Repository, client_id: int | None, cliente: str) -> int | None:
    """client_id si existe (LookupError si no); si no, busca o crea por nombre normalizado."""
    if client_id is not None:
        if repo.get_client(client_id) is None:
            raise LookupError("client_not_found")
        return client_id
    limpio, norm = normalize_client(cliente or "")
    if not norm:
        return None
    found = repo.get_client_by_norm(norm)
    return found.id if found else repo.create_client(limpio)
