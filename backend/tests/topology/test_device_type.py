import pytest

from netauditor.topology.device_type import classify_device, classify_neighbor_platform


@pytest.mark.parametrize("plat,tipo,modelo,cfg,exp", [
    ("ios", "unknown", "ASA5516", "", "firewall"),
    ("wlc", "unknown", "AIR-CT3504", "", "wlc"),
    ("ios-xe", "router", "ISR4331", "", "router"),
    ("ios-xe", "switch", "C9500-24Y4C", "", "switch_l3"),
    ("ios", "switch", "WS-C2960X-48", "", "switch_l2"),
    ("ios", "switch", "WS-C2960X-48", "ip routing\ninterface Vlan10\n ip address 10.0.10.1 255.255.255.0\n", "switch_l3"),
    ("nxos", "switch", "", "", "switch_l3"),
    ("", "unknown", "", "", "unknown"),
    # real engine strings
    ("Cisco NX-OS", "switch", "", "", "switch_l3"),
    ("Cisco WLC", "WLC", "", "", "wlc"),
    ("Cisco IOS-XE", "Router", "", "", "router"),
    ("Cisco IOS", "switch", "", "", "switch_l2"),
])
def test_classify_device(plat, tipo, modelo, cfg, exp):
    assert classify_device(plat, tipo, modelo, cfg) == exp


@pytest.mark.parametrize("p,exp", [
    ("cisco AIR-AP2802I", "ap"),
    ("Cisco ISR4331", "router"),
    ("cisco WS-C2960X-48TS-L", "switch_l2"),
    ("cisco C9800-L-F-K9", "wlc"),
    ("N9K-C93180YC-FX", "switch_l3"),
    ("Linux", "unknown"),
])
def test_classify_neighbor_platform(p, exp):
    assert classify_neighbor_platform(p) == exp


_SVI = "interface Vlan10\n ip address 10.0.10.1 255.255.255.0\n"


@pytest.mark.parametrize("cfg,exp", [
    ("! ASA migrated\ninterface Gi1/0/1\n description to ASA 5\n", "switch_l2"),
    ("ip routing \r\ninterface Vlan10\r\n ip address 10.0.10.1 255.255.255.0\r\n", "switch_l3"),
    ("no ip routing\n" + _SVI, "switch_l2"),
    ("ip routing\ninterface Vlan10\n no ip address\n", "switch_l2"),
])
def test_classify_device_config_hardening(cfg, exp):
    assert classify_device("ios", "switch", "WS-C2960X-48", cfg) == exp
