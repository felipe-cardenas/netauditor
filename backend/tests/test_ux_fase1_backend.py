import re

from fastapi.testclient import TestClient

from netauditor.api.app import create_app
from netauditor.core.audit_runner import AuditRunner
from netauditor.core.rule_engine import RuleEngine
from netauditor.db.database import Database
from netauditor.db.models import Audit
from netauditor.db.repository import Repository

ESCAPE = re.compile(re.escape(chr(92)) + "u[0-9a-fA-F]{4}")


def _strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _strings(v)
    elif isinstance(value, (list, tuple)):
        for v in value:
            yield from _strings(v)


def test_rule_texts_have_no_literal_unicode_escapes():
    import os

    import yaml

    engine = RuleEngine()
    assert engine.rules
    for rule in engine.rules:
        for s in _strings(rule):
            assert not ESCAPE.search(s), f"{rule.get('id')}: {s}"
    i18n = os.path.join(os.path.dirname(engine._rules_dir + os.sep), "i18n")
    for fname in os.listdir(i18n):
        with open(os.path.join(i18n, fname), encoding="utf-8") as f:
            for s in _strings(yaml.safe_load(f)):
                assert not ESCAPE.search(s), f"{fname}: {s}"


def test_cancelled_run_marks_audit_cancelado(db, demo_zip):
    runner = AuditRunner(Audit(nombre="c"), str(demo_zip))

    def progress(pct, _msg):
        if pct == 70:
            runner.cancel()

    assert runner.run(progress_callback=progress) is False
    assert Repository().get_audit(runner.audit_id).estado == "cancelado"


def test_mark_interrupted_audits_only_touches_pendiente(db):
    repo = Repository()
    ids = {e: repo.create_audit(Audit(nombre=e, estado=e)) for e in ("pendiente", "completado", "error")}
    assert repo.mark_interrupted_audits() == 1
    assert {e: repo.get_audit(i).estado for e, i in ids.items()} == {
        "pendiente": "interrumpido", "completado": "completado", "error": "error",
    }


def test_app_startup_reconciles_pendiente(tmp_path):
    Database.reset_instance()
    Database(str(tmp_path / "auditor.db"))
    Repository().create_audit(Audit(nombre="p", estado="pendiente"))
    Database.reset_instance()
    with TestClient(create_app(data_dir=tmp_path)) as c:
        estados = [a["estado"] for a in c.get("/api/audits").json()]
    Database.reset_instance()
    assert estados == ["interrumpido"]
