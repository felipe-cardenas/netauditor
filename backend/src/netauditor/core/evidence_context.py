"""Contexto de evidencia para mostrar lineas detectadas dentro de la salida completa."""
from typing import TypedDict

from netauditor.i18n import t

MAX_LINE = 200
FALLBACK_LINES = 8


class EvidenceLine(TypedDict):
    numero: int | None
    texto: str
    coincide: bool


def _evidence_lines(evidencia: str) -> list[str]:
    return [ln.strip() for ln in evidencia.split('\n') if ln.strip()]


def _matched_indices(ev_lines: list[str], content_lines: list[str]) -> set[int]:
    """Indices (0-based) de las lineas de salida que contienen alguna linea de evidencia."""
    return {
        idx
        for ev_line in ev_lines
        for idx, cl in enumerate(content_lines)
        if ev_line in cl.strip()
    }


def _truncate(line: str) -> str:
    line = line.rstrip()
    return line[:MAX_LINE] + "..." if len(line) > MAX_LINE else line


def build_evidence_context(evidencia: str, contenido: str, context_lines: int = 2) -> str:
    """Build a contextual snippet showing evidence lines within full command output.

    Returns HTML with surrounding context lines. Matching lines are prefixed with '>> '.
    If no match is found in contenido, returns a fallback showing raw evidence.
    """
    ev_lines = _evidence_lines(evidencia)
    if not ev_lines or not contenido:
        parts = [f"<b>{t('lines_detected', 'es')}</b>"]
        for line in ev_lines:
            parts.append(f"<span>  {line}</span>")
        return "<br>".join(parts)

    content_lines = contenido.split('\n')
    matched_indices = _matched_indices(ev_lines, content_lines)

    if not matched_indices:
        parts = [f"<b>{t('lines_detected_noctx', 'es')}</b>"]
        for line in ev_lines:
            parts.append(f"<span>  {line}</span>")
        return "<br>".join(parts)

    min_idx = max(0, min(matched_indices) - context_lines)
    max_idx = min(len(content_lines) - 1, max(matched_indices) + context_lines)

    parts = [f"<b>{t('context_extracted', 'es', n=len(matched_indices))}</b>"]
    for idx in range(min_idx, max_idx + 1):
        prefix = "&gt;&gt; " if idx in matched_indices else "   "
        line = _truncate(content_lines[idx])
        color = "#ff6b6b" if idx in matched_indices else "#f0f0f0"
        parts.append(f"<span style='color:{color}'>  {prefix}{line}</span>")
    return "<br>".join(parts)


def _fallback(ev_lines: list[str]) -> list[EvidenceLine]:
    return [{"numero": None, "texto": ln, "coincide": True} for ln in ev_lines[:FALLBACK_LINES]]


def evidence_view(evidencia: str, contenido: str | None, context_lines: int) -> list[EvidenceLine]:
    """Version estructurada de build_evidence_context: lineas con numero (1-based) y bandera de coincidencia."""
    ev_lines = _evidence_lines(evidencia)
    if not ev_lines or not contenido:
        return _fallback(ev_lines)

    content_lines = contenido.split('\n')
    matched = _matched_indices(ev_lines, content_lines)
    if not matched:
        return _fallback(ev_lines)

    min_idx = max(0, min(matched) - context_lines)
    max_idx = min(len(content_lines) - 1, max(matched) + context_lines)
    return [
        {"numero": idx + 1, "texto": _truncate(content_lines[idx]), "coincide": idx in matched}
        for idx in range(min_idx, max_idx + 1)
    ]


def full_output_view(evidencia: str, contenido: str) -> list[EvidenceLine]:
    """Salida completa; marca toda linea que contiene alguna linea de evidencia no vacia."""
    ev_lines = _evidence_lines(evidencia)
    content_lines = contenido.split('\n')
    matched = _matched_indices(ev_lines, content_lines)
    return [
        {"numero": idx + 1, "texto": line.rstrip(), "coincide": idx in matched}
        for idx, line in enumerate(content_lines)
    ]
