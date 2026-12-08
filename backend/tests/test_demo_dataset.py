from netauditor.core.audit_runner import AuditRunner
from netauditor.db.models import Audit
from netauditor.db.repository import Repository

HOSTS = {"FW-BORDE", "RTR-WAN01", "CORE-SW01", "CORE-SW02",
         "ACC-SW01", "ACC-SW02", "ACC-SW03", "WLC-01"}


def test_demo_dataset_runs_end_to_end(db, demo_zip):
    runner = AuditRunner(Audit(nombre="Demo", cliente="Demo S.A."), str(demo_zip))
    assert runner.run() is True
    repo = Repository()
    devices = repo.get_devices_by_audit(runner.audit_id)
    assert {d.hostname for d in devices} == HOSTS

    nb = repo.get_all_neighbors(runner.audit_id)
    assert any(n.neighbor_hostname == "AP-PISO2" for n in nb)
    assert len(nb) >= 9
    allowed = {h.lower() for h in HOSTS} | {"ap-piso2"}
    for n in nb:
        assert n.neighbor_hostname.split(".")[0].lower() in allowed, n.neighbor_hostname

    fw = next(d for d in devices if d.hostname == "FW-BORDE")
    fw_nb = {n.neighbor_hostname.split(".")[0].upper()
             for n in nb if n.device_id == fw.id}
    assert {"CORE-SW01", "CORE-SW02"} <= fw_nb

    assert any("duplex" in f.hallazgo.lower() for f in repo.get_findings_by_audit(runner.audit_id))

    acc1 = next(d for d in devices if d.hostname == "ACC-SW01")
    gi111 = [i for i in repo.get_interfaces(acc1.id)
             if i.nombre.lower().replace("gigabitethernet", "gi") == "gi1/1/1"]
    assert gi111, "Gi1/1/1 de ACC-SW01 no fue parseada"
    assert all(i.estado_oper.lower() in ("down", "notconnect") for i in gi111)
