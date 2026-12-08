import re

import pytest

from netauditor.i18n import MESSAGES, label, resolve_lang, t, translate_stored

_MARK = re.compile(r"\{(\w+)\}")


def test_resolve_lang():
    assert resolve_lang(None, None) == "es"
    assert resolve_lang(None, "en-US,es;q=0.8") == "en"
    assert resolve_lang("es", "en") == "es"
    assert resolve_lang("fr", "fr-FR") == "es"
    assert resolve_lang(None, "fr-FR, en;q=0.5") == "en"


def test_t_and_translate_stored():
    en = "Command 'show version' not found or no match"
    assert t("cmd_not_found", "en", cmd="show version") == en
    es = "Comando 'show version' no encontrado o sin coincidencia"
    assert translate_stored(es, "en") == en
    assert translate_stored("texto libre", "en") == "texto libre"
    assert translate_stored(es, "es") == es


def test_nested_reason_is_translated():
    es = t("cmd_missing_reason", "es", cmd="show version", reason=t("reason_no_version", "es"))
    en = t("cmd_missing_reason", "en", cmd="show version", reason=t("reason_no_version", "en"))
    assert translate_stored(es, "en") == en
    unknown = "No se encontró show x; razón libre"
    assert translate_stored(unknown, "en") == "show x not found; razón libre"


@pytest.mark.parametrize("key", sorted(MESSAGES))
def test_round_trip(key):
    names = _MARK.findall(MESSAGES[key]["es"])
    values = {n: f"val_{n}" for n in names}
    assert translate_stored(t(key, "es", **values), "en") == t(key, "en", **values)


@pytest.mark.parametrize("key", sorted(MESSAGES))
def test_same_placeholders(key):
    assert set(MESSAGES[key]) == {"es", "en"}
    assert _MARK.findall(MESSAGES[key]["es"]) == _MARK.findall(MESSAGES[key]["en"])


def test_labels():
    assert label("criticidad", "Alta", "en") == "High"
    assert label("confianza", "Baja", "en") == "Low"
    assert label("categoria", "Inventario", "en") == "Inventory"
    assert label("capa", "Núcleo", "en") == "Core"
    assert label("criticidad", "Rara", "en") == "Rara"
    assert label("criticidad", "Alta", "es") == "Alta"


def test_label_lowercase_confianza():
    from netauditor.i18n import label

    assert label("confianza", "alta", "en") == "High"
    assert label("confianza", "baja", "en") == "Low"
    assert label("confianza", "alta", "es") == "alta"
    assert label("confianza", "otra", "en") == "otra"


def test_labels_in_sync_with_frontend():
    import re
    from pathlib import Path

    from netauditor.i18n.labels import _EN

    ts = (Path(__file__).resolve().parents[2] / "frontend" / "src" / "i18n" / "labels.ts").read_text(encoding="utf-8")
    block = ts[ts.index("const EN:"):ts.index("/** Etiqueta visible")]
    for domain, mapping in _EN.items():
        m = re.search(rf"\b{domain}: \{{(.*?)\}},?\n?\s*(?:[a-z]+: \{{|\}})", block, re.S)
        assert m, domain
        pairs = dict(re.findall(r"(\w+): '([^']+)'", m.group(1)))
        assert pairs == mapping, domain
