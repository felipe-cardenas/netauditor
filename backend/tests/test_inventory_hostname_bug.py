import zipfile

from netauditor.core.audit_runner import AuditRunner
from netauditor.db.models import Audit
from netauditor.db.repository import Repository

DUMP = """SW-TEST#show version
Cisco IOS XE Software, Version 17.09.04a
Cisco IOS Software [Cupertino], Catalyst L3 Switch Software, Version 17.9.4a, RELEASE SOFTWARE (fc3)
SW-TEST uptime is 22 weeks, 4 days, 1 hour, 30 minutes
System image file is "flash:cat9k_lite_iosxe.17.09.04a.SPA.bin"
cisco C9200L-48P-4G (X86) processor with 1331234K/6147K bytes of memory.
Processor board ID DEMOTS01
System Serial Number          : DEMOTS01

SW-TEST#show running-config
Building configuration...
Current configuration : 1000 bytes
!
version 17.9
hostname SW-TEST
!
end
"""


def test_hostname_line_in_running_config_does_not_lose_inventory(db, tmp_path):
    zpath = tmp_path / "t.zip"
    with zipfile.ZipFile(zpath, "w") as zf:
        zf.writestr("SW-TEST.txt", DUMP)
    runner = AuditRunner(Audit(nombre="t"), str(zpath))
    assert runner.run() is True
    repo = Repository()
    devices = repo.get_devices_by_audit(runner.audit_id)
    assert len(devices) == 1
    inv = repo.get_inventory(devices[0].id)
    assert inv is not None
    assert inv.modelo
