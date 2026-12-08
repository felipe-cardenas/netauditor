import pytest

from netauditor.topology.keys import node_key
from netauditor.topology.links import (
    bundle_name,
    link_medium,
    normalize_ifname,
    port_status,
)


def test_normalize_variants():
    assert normalize_ifname("GigabitEthernet1/0/1") == normalize_ifname("Gi1/0/1") == "gi1/0/1"
    assert normalize_ifname("Te1/0/12") == "te1/0/12" and normalize_ifname("Port-channel1") == "po1"


@pytest.mark.parametrize("raw,exp", [
    ("TwentyFiveGigE1/0/1", "twe1/0/1"),
    ("Twe1/0/1", "twe1/0/1"),
    ("TwoGigabitEthernet1/0/1", "tw1/0/1"),
    ("Tw1/0/1", "tw1/0/1"),
    ("HundredGigabitEthernet1/0/1", "hu1/0/1"),
    ("HundredGigE1/0/1", "hu1/0/1"),
    ("Hu1/0/1", "hu1/0/1"),
    ("FortyGigabitEthernet1/1", "fo1/1"),
    ("Fo1/1", "fo1/1"),
    ("FastEthernet0/1", "fa0/1"),
    ("Fa0/1", "fa0/1"),
    ("Po10", "po10"),
    ("Ethernet1/1", "et1/1"),
    ("Eth1/1", "et1/1"),
    ("", ""),
    ("  Gi1/0/1 ", "gi1/0/1"),
])
def test_normalize_more(raw, exp):
    assert normalize_ifname(raw) == exp


def test_node_key_strips_domain_and_case():
    assert node_key("SW1.corp.example") == node_key("sw1") == "sw1"


def test_node_key_ip_mac():
    assert node_key("SW1", "10.0.0.1", "AAAA.BBBB.CCCC") == "sw1|10.0.0.1|aaaa.bbbb.cccc"
    assert node_key("sw1", "0.0.0.0", "0000.0000.0000") == "sw1"


def test_port_status():
    assert port_status("up", "up") == "up"
    assert port_status("", "notconnect") == "down"
    assert port_status("administratively down", "down") == "down"
    assert port_status("", "") == "unknown"
    assert port_status("", "connected") == "up"
    assert port_status("", "err-disabled") == "down"
    assert port_status("administratively down", "") == "down"


def test_medium_and_bundle():
    assert link_medium("Te1/0/1") == "fiber" and link_medium("Gi1/0/1") == "unknown"
    assert link_medium("Fa0/1") == "copper" and link_medium("") == "unknown"
    assert link_medium("Ethernet1/1") == "unknown" and link_medium("Po1") == "unknown"
    assert link_medium("Twe1/0/1") == "fiber" and link_medium("Tw1/0/1") == "unknown"
    assert bundle_name("Port-channel1", "Po1") == "Po1" and bundle_name("Gi1", "Gi2") is None
    assert bundle_name("Gi1", "Port-channel7") == "Po7"


def test_node_key_ip_named_host_not_cut():
    assert node_key("10.0.0.1") == "10.0.0.1"
    assert node_key("10.0.0.2") != node_key("10.0.0.1")


def test_normalize_cdp_table_names():
    assert normalize_ifname("Gig 1/0/49") == "gi1/0/49"
    assert normalize_ifname("Ten 1/0/12") == "te1/0/12"
    assert normalize_ifname("Po 1") == "po1" and bundle_name("Po 1", "Po 1") == "Po1"
    assert normalize_ifname("Fas 0/1") == "fa0/1" and normalize_ifname("Gig 0") == "gi0"
