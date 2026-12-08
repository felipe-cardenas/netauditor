import xml.etree.ElementTree as ET

import pytest


@pytest.fixture
def audit_id(client, demo_zip, wait_until):
    r = client.post(
        "/api/audits", data={"nombre": "Demo"},
        files={"file": ("d.zip", demo_zip.read_bytes(), "application/zip")},
    )
    jid = r.json()["job_id"]
    st = wait_until(
        lambda: client.get(f"/api/jobs/{jid}").json(),
        lambda s: s["status"] in ("done", "error", "cancelled"), timeout=60,
    )
    assert st["status"] == "done"
    return st["audit_id"]


def _nodes(client, aid):
    return {n["id"]: n for n in client.get(f"/api/audits/{aid}/topology").json()["nodes"]}


def test_demo_has_nine_nodes(client, audit_id):
    assert len(_nodes(client, audit_id)) == 9


def test_positions_roundtrip(client, audit_id):
    nid = next(iter(_nodes(client, audit_id)))
    r = client.put(f"/api/audits/{audit_id}/topology/positions",
                   json={"positions": {nid: {"x": 10.5, "y": 20}}})
    assert r.status_code == 204
    assert _nodes(client, audit_id)[nid]["position"] == {"x": 10.5, "y": 20.0}


def test_positions_reject_non_finite(client, audit_id):
    r = client.put(f"/api/audits/{audit_id}/topology/positions",
                   content='{"positions": {"a": {"x": NaN, "y": 1}}}',
                   headers={"content-type": "application/json"})
    assert r.status_code == 422
    r = client.put(f"/api/audits/{audit_id}/topology/positions",
                   content='{"positions": {"a": {"x": Infinity, "y": 1}}}',
                   headers={"content-type": "application/json"})
    assert r.status_code == 422


def test_layer_override(client, audit_id):
    nodes = _nodes(client, audit_id)
    nid, node = next(iter(nodes.items()))
    new = "wan" if node["layer"] != "wan" else "core"
    url = f"/api/audits/{audit_id}/topology/layers/{nid}"
    assert client.put(url, json={"layer": new}).status_code == 204
    n = _nodes(client, audit_id)[nid]
    assert n["layer"] == new and n["layer_overridden"] is True
    assert client.put(url, json={"layer": None}).status_code == 204
    n = _nodes(client, audit_id)[nid]
    assert n["layer"] == node["layer"] and n["layer_overridden"] is False


def test_layer_invalid_and_unknown_node(client, audit_id):
    nid = next(iter(_nodes(client, audit_id)))
    assert client.put(f"/api/audits/{audit_id}/topology/layers/{nid}",
                      json={"layer": "bogus"}).status_code == 422
    assert client.put(f"/api/audits/{audit_id}/topology/layers/nope",
                      json={"layer": "core"}).status_code == 404


def test_export_vdx(client, audit_id):
    r = client.get(f"/api/audits/{audit_id}/topology/export.vdx")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/vnd.visio")
    assert r.headers["content-disposition"] == f'attachment; filename="topologia_{audit_id}.vdx"'
    ET.fromstring(r.content)


def test_export_vdx_partial_positions(client, audit_id):
    nid = next(iter(_nodes(client, audit_id)))
    client.put(f"/api/audits/{audit_id}/topology/positions",
               json={"positions": {nid: {"x": 5, "y": 5}}})
    r = client.get(f"/api/audits/{audit_id}/topology/export.vdx")
    assert r.status_code == 200
    ET.fromstring(r.content)


def test_missing_audit_404(client):
    assert client.get("/api/audits/999/topology").status_code == 404
    assert client.put("/api/audits/999/topology/positions", json={"positions": {}}).status_code == 404
    assert client.put("/api/audits/999/topology/layers/x", json={"layer": None}).status_code == 404
    assert client.get("/api/audits/999/topology/export.vdx").status_code == 404
