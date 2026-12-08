from netauditor.db.models import Audit, CommandOutput, Device
from netauditor.db.repository import Repository


def _device(repo):
    aid = repo.create_audit(Audit(nombre="t"))
    return repo.save_device(Device(audit_id=aid, hostname="SW1"))


def _save(repo, did, comando, contenido):
    repo.save_command_output(CommandOutput(device_id=did, comando=comando, contenido=contenido))


def test_prefers_exact_match_over_longer_command(db):
    repo = Repository()
    did = _device(repo)
    _save(repo, did, "show interfaces status", "status-output")
    _save(repo, did, "show interfaces", "interfaces-output")
    assert repo.find_command_output(did, "show interfaces").contenido == "interfaces-output"
    assert repo.find_command_output(did, "show interfaces status").contenido == "status-output"


def test_exact_match_ignores_case_and_spaces(db):
    repo = Repository()
    did = _device(repo)
    _save(repo, did, "show interfaces status", "status-output")
    _save(repo, did, " Show Interfaces ", "interfaces-output")
    assert repo.find_command_output(did, "show interfaces").contenido == "interfaces-output"


def test_prefix_before_substring_then_none(db):
    repo = Repository()
    did = _device(repo)
    _save(repo, did, "do show running-config", "substring")
    _save(repo, did, "show running-config all", "prefix")
    assert repo.find_command_output(did, "show running-config").contenido == "prefix"
    assert repo.find_command_output(did, "show vlan") is None


def test_falls_back_to_substring(db):
    repo = Repository()
    did = _device(repo)
    _save(repo, did, "do show running-config", "substring")
    assert repo.find_command_output(did, "show running-config").contenido == "substring"
