from netauditor.db.models import Finding
from netauditor.topology.issues import match_port_findings


def F(ev, txt="x"):
    return Finding(evidencia=ev, hallazgo=txt)


def test_matches_long_and_short_names():
    fs = [F("interface GigabitEthernet1/0/49 duplex half"), F("Gi1/0/4 err"), F("nada")]
    assert match_port_findings(fs, "Gi1/0/49") == [fs[0]]


def test_no_prefix_collision():
    assert match_port_findings([F("Gi1/0/10 down")], "Gi1/0/1") == []


def test_empty_texts_do_not_crash():
    assert match_port_findings([F(""), Finding()], "Gi1/0/1") == []


def test_matches_hallazgo_text_and_keeps_order():
    a = Finding(evidencia="", hallazgo="Puerto Gi1/0/2 sin descripcion")
    b = F("Gi1/0/2 down")
    assert match_port_findings([a, b], "GigabitEthernet1/0/2") == [a, b]


CFG = "interface GigabitEthernet1/0/5\n duplex half\n!\ninterface GigabitEthernet1/0/6\n duplex auto\n!\n"


def test_block_match_without_interface_name():
    f = F("duplex half")
    assert match_port_findings([f], "Gi1/0/5", CFG) == [f]
    assert match_port_findings([f], "Gi1/0/6", CFG) == []
    assert match_port_findings([f], "Gi1/0/5", "") == []


def test_no_duplicates_when_both_match():
    f = F("Gi1/0/5 duplex half")
    assert match_port_findings([f], "Gi1/0/5", CFG) == [f]


def test_whole_line_not_substring():
    cfg = "interface GigabitEthernet1/0/5\n no shutdown\n!\n"
    assert match_port_findings([F("shutdown")], "Gi1/0/5", cfg) == []
    f = F("no shutdown")
    assert match_port_findings([f], "Gi1/0/5", cfg) == [f]


def test_wrong_port_named_in_evidence_does_not_block_match():
    cfg = (
        "interface GigabitEthernet1/0/5\n switchport mode access\n!\n"
        "interface GigabitEthernet1/0/6\n switchport mode access\n!\n"
    )
    f = F("interface Gi1/0/6\n switchport mode access")
    assert match_port_findings([f], "Gi1/0/5", cfg) == []
    assert match_port_findings([f], "Gi1/0/6", cfg) == [f]


def test_crlf_config():
    cfg = "interface GigabitEthernet1/0/5\r\n duplex half\r\n!\r\n"
    f = F("duplex half")
    assert match_port_findings([f], "Gi1/0/5", cfg) == [f]


def test_subinterface_block_not_parent():
    cfg = "interface GigabitEthernet1/0/1.10\n encapsulation dot1Q 10\n!\n"
    f = F("encapsulation dot1Q 10")
    assert match_port_findings([f], "Gi1/0/1", cfg) == []
    assert match_port_findings([f], "Gi1/0/1.10", cfg) == [f]


def test_non_interface_tokens_do_not_disable_block_match():
    cfg = "interface GigabitEthernet1/0/5\n description uplink-core2\n!\n"
    f = Finding(evidencia="description uplink-core2", hallazgo="sin descripcion en acc01")
    assert match_port_findings([f], "Gi1/0/5", cfg) == [f]
