from typing import Literal

from pydantic import BaseModel

VisualType = Literal["router", "switch_l2", "switch_l3", "firewall", "wlc", "ap", "unknown"]
Layer = Literal["perimeter", "wan", "core", "distribution", "access"]
PortStatus = Literal["up", "down", "unknown"]
Medium = Literal["fiber", "copper", "unknown"]
LinkOrigin = Literal["cdp", "lldp", "description", "stp", "trunk"]

class Position(BaseModel):
    x: float
    y: float


class LinkIssue(BaseModel):
    finding_id: int
    criticidad: str
    texto: str
    side: Literal["source", "target"]


class TopoNode(BaseModel):
    id: str
    hostname: str
    type: VisualType
    model: str
    platform: str
    layer: Layer
    layer_overridden: bool
    audited: bool
    device_id: int | None
    findings: dict[str, int]
    position: Position | None


class TopoLink(BaseModel):
    id: str
    source: str
    target: str
    source_port: str
    target_port: str
    source_status: PortStatus
    target_status: PortStatus
    medium: Medium
    bundle: str | None
    origin: LinkOrigin
    issues: list[LinkIssue]


class TopologyGraph(BaseModel):
    audit_id: int
    nodes: list[TopoNode]
    links: list[TopoLink]
