"""Visio Drawing XML (VDX) export, ported from the legacy desktop app.

Scene coordinates have the origin top-left with Y growing downward; VDX page
coordinates have the origin bottom-left, so Y is flipped. Distances are inches.
"""

from xml.sax.saxutils import escape

from netauditor.i18n import Lang, doc
from netauditor.topology.schema import Position, TopologyGraph

PAGE_W, PAGE_H = 17.0, 11.0  # tabloid landscape
MARGIN = 0.75
NW, NH = 1.5, 0.55  # node ellipse bounding box


def build_vdx(graph: TopologyGraph, positions: dict[str, Position], lang: Lang = "es") -> str:
    missing = [n.id for n in graph.nodes if n.id not in positions]
    if missing:
        raise KeyError(f"missing positions for nodes: {', '.join(missing)}")

    xs = [positions[n.id].x for n in graph.nodes] or [0.0]
    ys = [positions[n.id].y for n in graph.nodes] or [0.0]
    xlo, xhi = min(xs), max(xs)
    ylo, yhi = min(ys), max(ys)
    uw = PAGE_W - 2 * MARGIN - NW
    uh = PAGE_H - 2 * MARGIN - NH

    def vi(p: Position) -> tuple[float, float]:
        vx = MARGIN + NW / 2 + (p.x - xlo) / max(xhi - xlo, 1.0) * uw
        vy = MARGIN + NH / 2 + (1.0 - (p.y - ylo) / max(yhi - ylo, 1.0)) * uh
        return round(vx, 4), round(vy, 4)

    cx, cy = round(NW / 2, 4), round(NH / 2, 4)
    el_a, el_b, el_c, el_d = round(NW, 4), cy, cx, round(NH, 4)

    node_id: dict[str, int] = {}
    node_xy: dict[str, tuple[float, float]] = {}
    parts: list[str] = []
    sid = 1

    for node in graph.nodes:
        vx, vy = vi(positions[node.id])
        node_id[node.id] = sid
        node_xy[node.id] = (vx, vy)
        label = escape(node.hostname)
        if node.model:
            label += f"\n{escape(node.model)}"
        parts.append(
            f'        <Shape ID="{sid}" Type="Shape">\n'
            f"          <XForm>\n"
            f"            <PinX>{vx}</PinX><PinY>{vy}</PinY>\n"
            f"            <Width>{NW}</Width><Height>{NH}</Height>\n"
            f"            <Angle>0</Angle>\n"
            f"          </XForm>\n"
            f"          <Fill>\n"
            f"            <FillForegnd>#0077cc</FillForegnd>\n"
            f"            <FillBkgnd>#ffffff</FillBkgnd>\n"
            f"            <FillPattern>1</FillPattern>\n"
            f"          </Fill>\n"
            f"          <Line>\n"
            f"            <LineColor>#004a80</LineColor>\n"
            f"            <LineWeight>0.02</LineWeight>\n"
            f"            <LinePattern>1</LinePattern>\n"
            f"          </Line>\n"
            f"          <Char>\n"
            f"            <Color>#ffffff</Color>\n"
            f"            <Size>0.1</Size>\n"
            f"            <Style>1</Style>\n"
            f"          </Char>\n"
            f"          <Para><HorzAlign>1</HorzAlign></Para>\n"
            f'          <Geom IX="0">\n'
            f'            <Ellipse IX="1"><X>{cx}</X><Y>{cy}</Y><A>{el_a}</A>'
            f"<B>{el_b}</B><C>{el_c}</C><D>{el_d}</D></Ellipse>\n"
            f"          </Geom>\n"
            f"          <Text>{label}</Text>\n"
            f"        </Shape>"
        )
        sid += 1

    # Edges are plain 2-D shapes enclosing the segment (XForm1D needs formula
    # evaluation by Visio); local coords = page coords - bounding box origin.
    for link in graph.links:
        if link.source not in node_id or link.target not in node_id:
            continue
        ax, ay = node_xy[link.source]
        bx, by = node_xy[link.target]

        x_min = min(ax, bx)
        y_min = min(ay, by)
        sw = round(max(abs(bx - ax), 0.001), 4)
        sh = round(max(abs(by - ay), 0.001), 4)
        pcx = round((ax + bx) / 2, 4)
        pcy = round((ay + by) / 2, 4)
        lpx = round(sw / 2, 4)
        lpy = round(sh / 2, 4)
        lax, lay = round(ax - x_min, 4), round(ay - y_min, 4)
        lbx, lby = round(bx - x_min, 4), round(by - y_min, 4)
        label = escape(f"{link.source_port} — {link.target_port}")

        parts.append(
            f'        <Shape ID="{sid}" Type="Shape">\n'
            f"          <XForm>\n"
            f"            <PinX>{pcx}</PinX><PinY>{pcy}</PinY>\n"
            f"            <Width>{sw}</Width><Height>{sh}</Height>\n"
            f"            <Angle>0</Angle>\n"
            f"            <LocPinX>{lpx}</LocPinX>\n"
            f"            <LocPinY>{lpy}</LocPinY>\n"
            f"          </XForm>\n"
            f"          <Fill><FillPattern>0</FillPattern></Fill>\n"
            f"          <Line>\n"
            f"            <LineColor>#0077cc</LineColor>\n"
            f"            <LineWeight>0.015</LineWeight>\n"
            f"            <LinePattern>1</LinePattern>\n"
            f"          </Line>\n"
            f'          <Geom IX="0">\n'
            f'            <MoveTo IX="1"><X>{lax}</X><Y>{lay}</Y></MoveTo>\n'
            f'            <LineTo IX="2"><X>{lbx}</X><Y>{lby}</Y></LineTo>\n'
            f"          </Geom>\n"
            f"          <Text>{label}</Text>\n"
            f"        </Shape>"
        )
        sid += 1

    shapes_xml = "\n".join(parts)

    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<VisioDocument xmlns="urn:schemas-microsoft-com:office:visio"\n'
        '    DocLangID="1033" MeasureUnits="19" BuildNumberCreated="1897828">\n'
        "  <DocumentProperties>\n"
        f"    <Creator>{doc('vdx_creator', lang)}</Creator>\n"
        f"    <Title>{doc('vdx_title', lang)}</Title>\n"
        "  </DocumentProperties>\n"
        '  <DocumentSheet UniqueID="{00000000-0000-0000-0000-000000000001}"'
        ' NameU="TheDoc">\n'
        "    <StyleSheets>\n"
        '      <StyleSheet ID="0" NameU="Normal" Type="3">\n'
        "        <Line><LineWeight>0.01</LineWeight><LineColor>0</LineColor>"
        "<LinePattern>1</LinePattern></Line>\n"
        "        <Fill><FillPattern>0</FillPattern></Fill>\n"
        "        <Char><Color>0</Color><Size>0.1388</Size></Char>\n"
        "      </StyleSheet>\n"
        "    </StyleSheets>\n"
        "  </DocumentSheet>\n"
        "  <Pages>\n"
        f'    <Page ID="1" Name="{doc("vdx_page", lang)}">\n'
        "      <PageSheet>\n"
        "        <PageProps>\n"
        f"          <PageWidth>{PAGE_W}</PageWidth>\n"
        f"          <PageHeight>{PAGE_H}</PageHeight>\n"
        "          <PageScale>1</PageScale>\n"
        "          <DrawingScale>1</DrawingScale>\n"
        "        </PageProps>\n"
        "      </PageSheet>\n"
        "      <Shapes>\n"
        f"{shapes_xml}\n"
        "      </Shapes>\n"
        "    </Page>\n"
        "  </Pages>\n"
        "</VisioDocument>\n"
    )
