import time

from netauditor.core.audit_runner import AuditRunner
from netauditor.db.models import (
    Audit,
    CommandOutput,
    Device,
    Finding,
    ParsedInterface,
    ParsedNeighbor,
)
from netauditor.db.repository import Repository
from netauditor.topology.builder import build_topology
from netauditor.topology.schema import LinkOrigin, TopoLink


def _audit(repo):
    return repo.create_audit(Audit(nombre="t"))


def _dev(repo, aid, name, tipo="switch"):
    return repo.save_device(Device(audit_id=aid, hostname=name, tipo_equipo=tipo))


def test_demo_graph(db, demo_zip):
    r = AuditRunner(Audit(nombre="d"), str(demo_zip))
    r.run()
    g = build_topology(Repository(), r.audit_id)
    n = {x.hostname.upper(): x for x in g.nodes}
    assert len(g.nodes) == 9
    assert n["AP-PISO2"].audited is False and n["AP-PISO2"].type == "ap"
    assert n["FW-BORDE"].layer == "perimeter" and n["RTR-WAN01"].layer == "wan"
    assert n["CORE-SW01"].layer == "core" and n["CORE-SW02"].layer == "core"
    assert n["WLC-01"].layer == "core"
    for name, node in n.items():
        if name.startswith("ACC-"):
            assert node.layer == "access"
    fw = n["FW-BORDE"].id
    linked = {x.target if x.source == fw else x.source
              for x in g.links if fw in (x.source, x.target)}
    assert {n["CORE-SW01"].id, n["CORE-SW02"].id} <= linked
    down = [lk for lk in g.links if "down" in (lk.source_status, lk.target_status)]
    assert len(down) == 1
    assert any(lk.bundle == "Po1" for lk in g.links)
    assert any("duplex" in i.texto.lower() for lk in g.links for i in lk.issues)
    assert n["ACC-SW03"].findings.get("Alta", 0) + n["ACC-SW03"].findings.get("Media", 0) >= 1


def test_neighbor_names_merge_case_and_domain(db):
    repo = Repository()
    aid = _audit(repo)
    d = _dev(repo, aid, "CORE1")
    repo.save_neighbors(d, [
        ParsedNeighbor(local_hostname="CORE1", local_interface="Gi1/0/1",
                       neighbor_hostname="SW1", neighbor_interface="Gi0/1"),
        ParsedNeighbor(local_hostname="CORE1", local_interface="Gi1/0/2",
                       neighbor_hostname="sw1.corp.example", neighbor_interface="Gi0/2"),
    ])
    g = build_topology(repo, aid)
    assert len(g.nodes) == 2
    assert len(g.links) == 2


def test_no_links_returns_nodes(db):
    repo = Repository()
    aid = _audit(repo)
    _dev(repo, aid, "A")
    _dev(repo, aid, "B")
    g = build_topology(repo, aid)
    assert len(g.nodes) > 0 and g.links == []


def test_legacy_device_without_tipo_visual(db):
    repo = Repository()
    aid = _audit(repo)
    did = _dev(repo, aid, "R1", tipo="router")
    repo.db.execute("UPDATE devices SET tipo_visual=NULL WHERE id=?", (did,))
    g = build_topology(repo, aid)
    assert g.nodes[0].type == "router"
    assert g.nodes[0].position is None


def test_dedupe_priority_and_self_links(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    b = _dev(repo, aid, "B")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="GigabitEthernet1/0/1",
                       neighbor_hostname="B", neighbor_interface="Gi0/1", protocol="lldp"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi1/0/9",
                       neighbor_hostname="a", neighbor_interface="Gi1/0/10", protocol="cdp"),
    ])
    repo.save_neighbors(b, [
        ParsedNeighbor(local_hostname="B", local_interface="Gi0/1",
                       neighbor_hostname="A", neighbor_interface="Gi1/0/1", protocol="cdp"),
    ])
    g = build_topology(repo, aid)
    assert len(g.links) == 1
    lk = g.links[0]
    assert lk.origin == "cdp"
    assert lk.id == "a|gi1/0/1--b|gi0/1"
    assert (lk.source, lk.target) == ("a", "b")


def test_positions_issues_and_overrides(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    b = _dev(repo, aid, "B")
    repo.save_interfaces(a, [ParsedInterface(device_id=a, nombre="GigabitEthernet0/1",
                                             estado_admin="up", estado_oper="down")])
    repo.save_neighbors(a, [ParsedNeighbor(local_hostname="A", local_interface="Gi0/1",
                                           neighbor_hostname="B", neighbor_interface="Gi0/2")])
    repo.save_finding(Finding(audit_id=aid, device_id=a, hostname="A", criticidad="Alta",
                              hallazgo="Duplex mismatch", evidencia="Gi0/1 half duplex"))
    repo.save_command_output(CommandOutput(device_id=a, comando="show running-config",
                                           contenido="interface Gi0/1\n shutdown\n"))
    repo.save_topology_positions(aid, {"a": (1.0, 2.0), "legacy-x": (5.0, 5.0)})
    repo.save_layer_override(aid, "b", "core")
    g = build_topology(repo, aid)
    n = {x.id: x for x in g.nodes}
    assert (n["a"].position.x, n["a"].position.y) == (1.0, 2.0)
    assert n["b"].position is None
    assert n["a"].findings == {"Alta": 1}
    assert n["b"].layer == "core" and n["b"].layer_overridden
    lk = g.links[0]
    assert lk.source_status == "down" and lk.target_status == "unknown"
    assert [(i.side, i.texto) for i in lk.issues] == [("source", "Duplex mismatch")]
    assert b


def test_build_topology_100_nodes_fast(db):
    repo = Repository()
    aid = _audit(repo)
    ids = [_dev(repo, aid, f"SW{i:03d}") for i in range(100)]
    for i, did in enumerate(ids):
        repo.save_interfaces(did, [ParsedInterface(device_id=did, nombre=f"Gi0/{p}",
                                                   estado_oper="up") for p in range(1, 5)])
        repo.save_finding(Finding(audit_id=aid, device_id=did, hostname=f"SW{i:03d}",
                                  criticidad="Media", hallazgo="x", evidencia="Gi0/1"))
    for i, did in enumerate(ids):
        nb = []
        for k, port in ((1, 1), (2, 2)):
            j = (i + k) % 100
            if i * 2 + k - 1 >= 150:
                continue
            nb.append(ParsedNeighbor(local_hostname=f"SW{i:03d}", local_interface=f"Gi0/{port}",
                                     neighbor_hostname=f"SW{j:03d}",
                                     neighbor_interface=f"Gi0/{port + 2}"))
        repo.save_neighbors(did, nb)
    t = time.perf_counter()
    g = build_topology(repo, aid)
    assert time.perf_counter() - t < 2.0
    assert len(g.nodes) == 100 and len(g.links) >= 100


def test_origin_normalized_to_spec_enum(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="", protocol="desc:uplink a B"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/2", neighbor_hostname="C",
                       neighbor_interface="", protocol="stp-root"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/3", neighbor_hostname="D",
                       neighbor_interface="Gi0/9", protocol="LLDP"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/4", neighbor_hostname="E",
                       neighbor_interface="Gi0/9", protocol="inferred"),
    ])
    g = build_topology(repo, aid)
    by_target = {lk.target if lk.source == "a" else lk.source: lk.origin for lk in g.links}
    assert by_target == {"b": "description", "c": "stp", "d": "lldp", "e": "description"}
    assert TopoLink.model_fields["origin"].annotation == LinkOrigin


def test_half_known_link_merges_into_known_link_with_same_port(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    _dev(repo, aid, "B")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="Gi0/2", protocol="cdp"),
        ParsedNeighbor(local_hostname="A", local_interface="GigabitEthernet0/1", neighbor_hostname="B",
                       neighbor_interface="", protocol="desc:to B"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="", protocol="stp-root"),
    ])
    g = build_topology(repo, aid)
    assert [(lk.source_port, lk.target_port, lk.origin) for lk in g.links] == [("Gi0/1", "Gi0/2", "cdp")]


def test_half_known_link_without_ports_merges_into_single_known_link(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    b = _dev(repo, aid, "B")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="Gi0/2", protocol="lldp"),
    ])
    repo.save_neighbors(b, [
        ParsedNeighbor(local_hostname="B", local_interface="", neighbor_hostname="A",
                       neighbor_interface="", protocol="desc:to A"),
    ])
    g = build_topology(repo, aid)
    assert [(lk.source_port, lk.target_port, lk.origin) for lk in g.links] == [("Gi0/1", "Gi0/2", "lldp")]


def test_half_known_link_on_other_port_is_kept(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    _dev(repo, aid, "B")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="Gi0/2", protocol="cdp"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/5", neighbor_hostname="B",
                       neighbor_interface="", protocol="desc:to B"),
    ])
    g = build_topology(repo, aid)
    assert sorted((lk.source_port, lk.target_port) for lk in g.links) == [("Gi0/1", "Gi0/2"), ("Gi0/5", "")]


def test_half_known_ambiguous_without_port_match_is_kept(db):
    repo = Repository()
    aid = _audit(repo)
    a = _dev(repo, aid, "A")
    b = _dev(repo, aid, "B")
    repo.save_neighbors(a, [
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/1", neighbor_hostname="B",
                       neighbor_interface="Gi0/2", protocol="cdp"),
        ParsedNeighbor(local_hostname="A", local_interface="Gi0/3", neighbor_hostname="B",
                       neighbor_interface="Gi0/4", protocol="cdp"),
    ])
    repo.save_neighbors(b, [
        ParsedNeighbor(local_hostname="B", local_interface="", neighbor_hostname="A",
                       neighbor_interface="", protocol="desc:to A"),
    ])
    g = build_topology(repo, aid)
    assert len(g.links) == 3
