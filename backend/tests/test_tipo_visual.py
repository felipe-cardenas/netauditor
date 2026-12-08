import sqlite3

from netauditor.core.audit_runner import AuditRunner
from netauditor.db.database import Database
from netauditor.db.models import Audit
from netauditor.db.repository import Repository


def _run(demo_zip):
    r = AuditRunner(Audit(nombre="d"), str(demo_zip))
    assert r.run()
    return r


def test_demo_devices_get_visual_types(db, demo_zip):
    r = _run(demo_zip)
    t = {d.hostname: d.tipo_visual for d in Repository().get_devices_by_audit(r.audit_id)}
    assert t["FW-BORDE"] == "firewall" and t["RTR-WAN01"] == "router" and t["WLC-01"] == "wlc"
    assert t["CORE-SW01"] == "switch_l3" and t["ACC-SW03"] == "switch_l2"


def _snapshot(demo_zip):
    r = _run(demo_zip)
    repo = Repository()
    devs = repo.get_devices_by_audit(r.audit_id)
    names = {d.id: d.hostname for d in devs}
    findings = {(names.get(f.device_id, ""), f.regla_id) for f in repo.get_findings_by_audit(r.audit_id)}
    tipos = {(d.hostname, d.tipo_equipo) for d in devs}
    return findings, tipos


def test_tipo_equipo_unchanged_and_findings_identical(db, demo_zip, monkeypatch, tmp_path):
    real = _snapshot(demo_zip)
    assert real[0]
    Database.reset_instance()
    Database(str(tmp_path / "second.db"))
    monkeypatch.setattr("netauditor.core.audit_runner.classify_device", lambda *a: "unknown")
    fake = _snapshot(demo_zip)
    Database.reset_instance()
    assert real == fake


def test_migration_adds_column_to_old_db(tmp_path):
    path = str(tmp_path / "old.db")
    conn = sqlite3.connect(path)
    conn.execute(
        "CREATE TABLE devices (id INTEGER PRIMARY KEY AUTOINCREMENT, audit_id INTEGER NOT NULL, "
        "hostname TEXT DEFAULT '', hostname_original TEXT DEFAULT '', plataforma TEXT DEFAULT 'unknown', "
        "tipo_equipo TEXT DEFAULT 'unknown', confianza_hostname TEXT DEFAULT 'baja', "
        "fuente_hostname TEXT DEFAULT '', evidencia_hostname TEXT DEFAULT '')"
    )
    conn.execute("INSERT INTO devices (audit_id, hostname) VALUES (1, 'sw1')")
    conn.commit()
    conn.close()
    Database.reset_instance()
    try:
        Database(path)
        devs = Repository().get_devices_by_audit(1)
        assert len(devs) == 1 and devs[0].hostname == "sw1"
        assert devs[0].tipo_visual == "unknown"
    finally:
        Database.reset_instance()


def test_layer_overrides_roundtrip(db):
    repo = Repository()
    repo.save_layer_override(1, "core-sw01", "core")
    assert repo.load_layer_overrides(1) == {"core-sw01": "core"}
    repo.save_layer_override(1, "core-sw01", None)
    assert repo.load_layer_overrides(1) == {}
