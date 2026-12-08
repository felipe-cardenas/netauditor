import time
from io import BytesIO

from openpyxl import load_workbook

COLS = [{"key": "host", "label": "Equipo"}, {"key": "n", "label": "Cantidad"}]


def _post(client, **over):
    body = {"filename": "tabla", "sheet": "Datos", "columns": COLS, "rows": []}
    body.update(over)
    return client.post("/api/xlsx", json=body)


def _sheet(resp):
    assert resp.status_code == 200, resp.text
    return load_workbook(BytesIO(resp.content)).active


def test_xlsx_basic(client):
    ws = _sheet(_post(client, rows=[{"host": "sw1", "n": 3}, {"host": "sw2", "n": 4.5}, {"host": None, "n": 0}]))
    assert ws.title == "Datos"
    assert [c.value for c in ws[1]] == ["Equipo", "Cantidad"]
    assert [c.value for c in ws[2]] == ["sw1", 3]
    assert [c.value for c in ws[3]] == ["sw2", 4.5]
    assert ws.cell(4, 1).value is None


def test_xlsx_formula_text_is_literal(client):
    ws = _sheet(_post(client, rows=[{"host": "=1+1", "n": 1}, {"host": "@x", "n": 2}, {"host": "-a", "n": 3}]))
    for r, expected in ((2, "=1+1"), (3, "@x"), (4, "-a")):
        assert ws.cell(r, 1).value == expected
        assert ws.cell(r, 1).data_type == "s"


def test_xlsx_bool_si_no(client):
    ws = _sheet(_post(client, rows=[{"host": True, "n": False}]))
    assert [c.value for c in ws[2]] == ["Sí", "No"]


def test_xlsx_filename_sanitized(client):
    r = _post(client, filename='../ev"il/ñandú<>.txt')
    assert r.status_code == 200
    cd = r.headers["content-disposition"]
    assert cd.startswith("attachment;")
    assert cd.endswith('.xlsx"')
    name = cd.split('filename="')[1][:-1]
    assert name.isascii()
    assert all(ch.isalnum() or ch in " ._-" for ch in name)
    assert _post(client, filename="").headers["content-disposition"].endswith('.xlsx"')
    assert 'filename="mi tabla.xlsx"' in _post(client, filename="mi tabla.xlsx").headers["content-disposition"]


def test_xlsx_endpoint_large(client):
    rows = [{"host": f"sw{i}", "n": i} for i in range(2000)]
    t = time.perf_counter()
    r = _post(client, rows=rows)
    assert time.perf_counter() - t < 3
    assert _sheet(r).max_row == 2001


def test_xlsx_limits(client):
    assert _post(client, rows=[{"host": "a"}] * 50001).status_code == 422
    cols = [{"key": f"c{i}", "label": f"C{i}"} for i in range(101)]
    assert _post(client, columns=cols).status_code == 422


def test_xlsx_sheet_name_sanitized(client):
    assert _sheet(_post(client, sheet="a/b:c[d]" + "x" * 40)).title == "abcd" + "x" * 27
    assert _sheet(_post(client, sheet="")).title == "Datos"


def test_xlsx_illegal_characters_stripped(client):
    cols = [{"key": "host", "label": "Eq\x02uipo"}]
    ws = _sheet(_post(client, columns=cols, rows=[{"host": "a\x01b"}]))
    assert ws.cell(1, 1).value == "Equipo"
    assert ws.cell(2, 1).value == "ab"


def test_xlsx_sheet_name_no_edge_apostrophe(client):
    title = _sheet(_post(client, sheet="x" * 30 + "'y")).title
    assert title == "x" * 30
    assert not title.startswith("'") and not title.endswith("'")


def test_xlsx_sheet_name_control_chars(client):
    assert _sheet(_post(client, sheet="a\x01b")).title == "ab"
    assert _sheet(_post(client, sheet="\x01")).title == "Datos"


def test_xlsx_sheet_name_never_edge_apostrophe(client):
    for name in ("ab' '", "x" * 28 + "' '"):
        title = _sheet(_post(client, sheet=name)).title
        assert not title.startswith("'") and not title.endswith("'"), title
