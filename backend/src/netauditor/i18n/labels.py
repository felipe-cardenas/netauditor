"""Etiquetas visibles de valores clave (las claves siguen en espanol)."""
from typing import Literal

from netauditor.i18n.lang import Lang

Domain = Literal["criticidad", "categoria", "confianza", "capa"]

_CRITICIDAD = {"Alta": "High", "Media": "Medium", "Baja": "Low"}
_EN: dict[str, dict[str, str]] = {
    "criticidad": _CRITICIDAD,
    "confianza": _CRITICIDAD,
    "categoria": {
        "Seguridad": "Security", "Interfaces": "Interfaces", "STP": "STP",
        "Routing": "Routing", "Hardware": "Hardware", "Inventario": "Inventory",
        "Monitoreo": "Monitoring", "Wireless": "Wireless",
    },
    "capa": {
        "Perímetro": "Perimeter", "WAN": "WAN", "Núcleo": "Core",
        "Distribución": "Distribution", "Acceso": "Access",
    },
}


def label(domain: Domain, key: str, lang: Lang) -> str:
    """Etiqueta traducida de `key`; clave desconocida o `es` devuelve la misma clave."""
    if lang == "es":
        return key
    table = _EN[domain]
    if key in table:
        return table[key]
    wanted = key.casefold()  # p. ej. confianza_hostname se guarda en minusculas
    for known, english in table.items():
        if known.casefold() == wanted:
            return english
    return key


def key_from_label(domain: Domain, value: str) -> str:
    """Clave espanola de una etiqueta en cualquier idioma (sin distinguir mayusculas); si no
    se reconoce, devuelve `value` sin cambios."""
    wanted = value.strip().casefold()
    for key, english in _EN[domain].items():
        if wanted in (key.casefold(), english.casefold()):
            return key
    return value
