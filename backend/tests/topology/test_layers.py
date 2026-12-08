from netauditor.topology.layers import assign_layers


def _demo():
    nodes = {
        "fw-borde": "firewall", "rtr-wan01": "router",
        "core-sw01": "switch_l3", "core-sw02": "switch_l3",
        "acc-sw01": "switch_l2", "acc-sw02": "switch_l2", "acc-sw03": "switch_l2",
        "ap-piso2": "ap", "wlc-01": "wlc",
    }
    adj = {
        "fw-borde": {"rtr-wan01", "core-sw01", "core-sw02"},
        "rtr-wan01": {"fw-borde"},
        "core-sw01": {"fw-borde", "core-sw02", "acc-sw01", "acc-sw02", "wlc-01"},
        "core-sw02": {"fw-borde", "core-sw01", "acc-sw01", "acc-sw02", "acc-sw03"},
        "acc-sw01": {"core-sw01", "core-sw02"},
        "acc-sw02": {"core-sw01", "core-sw02"},
        "acc-sw03": {"core-sw02", "ap-piso2"},
        "ap-piso2": {"acc-sw03"},
        "wlc-01": {"core-sw01"},
    }
    audited = set(nodes) - {"ap-piso2"}
    return nodes, adj, audited


def test_demo_layers():
    nodes, adj, audited = _demo()
    r = assign_layers(nodes, adj, {"rtr-wan01"}, audited, {})
    assert r["fw-borde"] == "perimeter"
    assert r["rtr-wan01"] == "wan"
    assert r["core-sw01"] == r["core-sw02"] == "core"
    for n in ("acc-sw01", "acc-sw02", "acc-sw03", "ap-piso2"):
        assert r[n] == "access"
    assert r["wlc-01"] == "core"


def test_router_with_unaudited_neighbor_is_wan_else_core():
    nodes = {"r1": "router", "r2": "router", "x": "unknown"}
    adj = {"r1": {"x"}, "r2": {"r1"}, "x": {"r1"}}
    r = assign_layers(nodes, adj, set(), {"r1", "r2"}, {})
    assert r["r1"] == "wan" and r["r2"] == "core"


def test_wlc_without_l3_neighbor_is_access():
    r = assign_layers({"w": "wlc"}, {}, set(), {"w"}, {})
    assert r == {"w": "access"}


def test_no_router_or_firewall_core_by_l3_degree():
    nodes = {"a": "switch_l3", "b": "switch_l3", "c": "switch_l3", "s": "switch_l2"}
    adj = {"a": {"b", "c"}, "b": {"a"}, "c": {"a", "s"}, "s": {"c"}}
    r = assign_layers(nodes, adj, set(), set(nodes), {})
    assert r["a"] == "core"
    assert r["c"] == "distribution"
    assert r["b"] == "core"
    assert r["s"] == "access"


def test_override_wins_and_extra_adjacency_ignored():
    nodes, adj, audited = _demo()
    adj["ghost"] = {"fw-borde"}
    r = assign_layers(nodes, adj, set(), audited, {"acc-sw01": "distribution"})
    assert r["acc-sw01"] == "distribution"
    assert "ghost" not in r


def test_l3_fallback_tie_all_core():
    nodes = {"a": "switch_l3", "b": "switch_l3", "s": "switch_l2"}
    adj = {"a": {"b", "s"}, "b": {"a", "s"}, "s": {"a", "b"}}
    r = assign_layers(nodes, adj, set(), set(nodes), {})
    assert r["a"] == r["b"] == "core"


def test_override_on_switch_l3_router_firewall():
    nodes = {"c": "switch_l3", "r": "router", "f": "firewall"}
    adj = {"c": {"r", "f"}, "r": {"c"}, "f": {"c"}}
    r = assign_layers(nodes, adj, set(), set(nodes),
                      {"c": "access", "r": "perimeter", "f": "wan"})
    assert r == {"c": "access", "r": "perimeter", "f": "wan"}
