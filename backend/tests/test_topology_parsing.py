from netauditor.parsers.cisco_ios import CiscoIOSParser
from netauditor.core.parser_engine import ParserEngine


def test_cdp_table_without_platform_column_parses_neighbor():
    content = (
        "Device ID        Local Intrfce     Holdtme    Capability  Port ID\n"
        "R2               Gig 0/0           151        R S I       Gig 0/0\n"
    )
    parser = CiscoIOSParser()
    neighbors = parser._parse_cdp_neighbors(content)
    assert len(neighbors) == 1
    assert neighbors[0]["neighbor_hostname"] == "R2"
    assert neighbors[0]["local_interface"] == "Gig 0/0"
    assert neighbors[0]["neighbor_interface"] == "Gig 0/0"


def test_cdp_table_wrapped_device_id_parses_neighbor():
    content = (
        "Device ID        Local Intrfce     Holdtme    Capability  Platform  Port ID\n"
        "R2\n"
        "               Gig 0/0           151        R S I       ISR4451   Gig 0/0\n"
    )
    parser = CiscoIOSParser()
    neighbors = parser._parse_cdp_neighbors(content)
    assert len(neighbors) == 1
    assert neighbors[0]["neighbor_hostname"] == "R2"


def test_parser_engine_extracts_neighbors_without_detected_command():
    content = (
        "Device ID        Local Intrfce     Holdtme    Capability  Port ID\n"
        "SW02             Gig 1/0/1         131        S I         Gig 1/0/48\n"
    )
    engine = ParserEngine()
    result = engine.parse_all("Cisco IOS", [{"comando": "", "contenido": content}])
    assert len(result["neighbors"]) == 1
    assert result["neighbors"][0]["neighbor_hostname"] == "SW02"
