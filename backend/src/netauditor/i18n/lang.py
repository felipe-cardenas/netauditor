"""Resolucion del idioma de la peticion."""
from typing import Literal

from fastapi import Query, Request

Lang = Literal["es", "en"]
DEFAULT_LANG: Lang = "es"


def _as_lang(value: str | None) -> Lang | None:
    if value == "es":
        return "es"
    if value == "en":
        return "en"
    return None


def resolve_lang(query: str | None, accept_language: str | None) -> Lang:
    """`?lang=` valido > primera etiqueta de Accept-Language con subtag es/en > es."""
    found = _as_lang(query)
    if found:
        return found
    for part in (accept_language or "").split(","):
        tag = part.split(";")[0].strip().lower()
        found = _as_lang(tag.split("-")[0])
        if found:
            return found
    return DEFAULT_LANG


def get_lang(request: Request, lang: str | None = Query(None)) -> Lang:
    """Dependencia FastAPI que resuelve el idioma de la peticion."""
    return resolve_lang(lang, request.headers.get("accept-language"))
