import zipfile

from netauditor.core.audit_runner import AuditRunner
from netauditor.db.models import Audit
from netauditor.db.repository import Repository

from tests.test_inventory_hostname_bug import DUMP


def test_completed_audit_is_persisted_as_completado(db, tmp_path):
    zpath = tmp_path / "t.zip"
    with zipfile.ZipFile(zpath, "w") as zf:
        zf.writestr("SW-TEST.txt", DUMP)
    runner = AuditRunner(Audit(nombre="t"), str(zpath))
    assert runner.run() is True
    saved = Repository().get_audit(runner.audit_id)
    assert saved is not None
    assert saved.estado == "completado"
    assert saved.zip_path == str(zpath)
