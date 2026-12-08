"""Nucleo de internacionalizacion del backend (es/en)."""
from netauditor.i18n.labels import key_from_label, label
from netauditor.i18n.lang import Lang, get_lang, resolve_lang
from netauditor.i18n.messages import DOC, MESSAGES, doc, doc_or, t, translate_stored

__all__ = [
    "DOC", "Lang", "MESSAGES", "doc", "doc_or", "get_lang", "key_from_label", "label", "resolve_lang", "t", "translate_stored",
]
