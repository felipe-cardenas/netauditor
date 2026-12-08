import xml.etree.ElementTree as ET

import pytest

from netauditor.topology.schema import Position, TopoLink, TopologyGraph, TopoNode
from netauditor.topology.visio import build_vdx

NS = {"v": "urn:schemas-microsoft-com:office:visio"}


def _node(nid: str, hostname: str, model: str = "C9300") -> TopoNode:
    return TopoNode(
        id=nid, hostname=hostname, type="switch_l3", model=model, platform="ios",
        layer="core", layer_overridden=False, audited=True, device_id=1,
        findings={}, position=None,
    )


def _link(lid: str, a: str, b: str, pa: str, pb: str) -> TopoLink:
    return TopoLink(
        id=lid, source=a, target=b, source_port=pa, target_port=pb,
        source_status="up", target_status="up", medium="fiber", bundle=None,
        origin="cdp", issues=[],
    )


def _graph(hostname: str = "CORE-SW01") -> TopologyGraph:
    return TopologyGraph(
        audit_id=1,
        nodes=[_node("n1", hostname), _node("n2", "DIST-SW02"), _node("n3", "ACC-SW03", "")],
        links=[_link("l1", "n1", "n2", "Te1/0/10", "Te1/0/1"),
               _link("l2", "n2", "n3", "Gi1/0/2", "Gi1/0/48")],
    )


POS = {"n1": Position(x=0, y=0), "n2": Position(x=200, y=100), "n3": Position(x=400, y=300)}


def test_vdx_parses_with_shape_per_node_and_link():
    root = ET.fromstring(build_vdx(_graph(), POS))
    assert len(root.findall(".//v:Shape", NS)) == 5
    text = "".join(root.itertext())
    assert "CORE-SW01" in text
    assert "Te1/0/10" in text
    assert "Te1/0/10 — Te1/0/1" in text


def test_node_text_hostname_and_model():
    root = ET.fromstring(build_vdx(_graph(), POS))
    texts = [t.text for t in root.findall(".//v:Text", NS)]
    assert "CORE-SW01\nC9300" in texts
    assert "ACC-SW03" in texts  # empty model: hostname only


def test_node_ellipse_cells_are_child_elements():
    # VDX geometry rows carry their cells as child elements (like MoveTo/LineTo);
    # Visio ignores X/Y/A/B/C/D written as attributes and draws no node.
    root = ET.fromstring(build_vdx(_graph(), POS))
    ellipses = root.findall(".//v:Ellipse", NS)
    assert len(ellipses) == 3
    for el in ellipses:
        assert set(el.attrib) == {"IX"}
        cells = {c: float(el.find(f"v:{c}", NS).text) for c in "XYABCD"}
        assert cells == {"X": 0.75, "Y": 0.275, "A": 1.5, "B": 0.275, "C": 0.75, "D": 0.55}


def test_hostname_with_ampersand_is_escaped():
    out = build_vdx(_graph("R&D <core>"), POS)
    root = ET.fromstring(out)
    assert "R&D <core>\nC9300" in [t.text for t in root.findall(".//v:Text", NS)]


def test_y_axis_inverted():
    root = ET.fromstring(build_vdx(_graph(), POS))
    pins = {}
    for shape in root.findall(".//v:Shape", NS)[:3]:
        pins[shape.get("ID")] = float(shape.find("v:XForm/v:PinY", NS).text)
    assert pins["1"] > pins["3"]  # smallest scene y is top of page


def test_missing_position_raises():
    with pytest.raises(KeyError, match="n3"):
        build_vdx(_graph(), {"n1": POS["n1"], "n2": POS["n2"]})


def test_link_with_unknown_node_is_skipped():
    g = _graph()
    g.links.append(_link("l3", "n1", "ghost", "a", "b"))
    root = ET.fromstring(build_vdx(g, POS))
    assert len(root.findall(".//v:Shape", NS)) == 5


def test_empty_graph_is_valid():
    ET.fromstring(build_vdx(TopologyGraph(audit_id=1, nodes=[], links=[]), {}))
