import re
from io import BytesIO

from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from openpyxl import Workbook  # type: ignore[import-untyped]
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE  # type: ignore[import-untyped]
from pydantic import BaseModel, Field

from netauditor.core.xlsx_safe import clean_text
from netauditor.i18n import Lang, doc, get_lang

router = APIRouter(prefix="/api/xlsx", tags=["xlsx"])

XLSX_MEDIA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_ROWS = 50_000
MAX_COLUMNS = 100
_UNSAFE_FILENAME = re.compile(r"[^A-Za-z0-9 ._-]")
_UNSAFE_SHEET = re.compile(r"[\[\]:*?/\\]")

CellValue = str | int | float | bool | None


class XlsxColumn(BaseModel):
    key: str
    label: str


class XlsxRequest(BaseModel):
    filename: str
    sheet: str
    columns: list[XlsxColumn] = Field(max_length=MAX_COLUMNS)
    rows: list[dict[str, CellValue]] = Field(max_length=MAX_ROWS)


def _safe_filename(name: str, lang: Lang = "es") -> str:
    base = _UNSAFE_FILENAME.sub("", name).strip()
    if base.lower().endswith(".xlsx"):
        base = base[:-5]
    base = base.strip(" .") or doc("xl_file", lang)
    return f"{base}.xlsx"


def _safe_sheet(name: str, lang: Lang = "es") -> str:
    return _UNSAFE_SHEET.sub("", ILLEGAL_CHARACTERS_RE.sub("", name))[:31].strip(" '") or doc("xl_sheet", lang)


def _put(ws, row: int, col: int, value: CellValue, lang: Lang = "es") -> None:
    if isinstance(value, bool):
        value = doc("xl_yes" if value else "xl_no", lang)
    if isinstance(value, str):
        value = clean_text(value)
    cell = ws.cell(row, col, value)
    if isinstance(value, str):
        cell.data_type = "s"  # texto literal: nunca fórmula (=, +, -, @)


@router.post("")
def export_xlsx(body: XlsxRequest, lang: Annotated[Lang, Depends(get_lang)]) -> Response:
    wb = Workbook()
    ws = wb.active
    ws.title = _safe_sheet(body.sheet, lang)
    for c, col in enumerate(body.columns, 1):
        _put(ws, 1, c, col.label, lang)
    for r, row in enumerate(body.rows, 2):
        for c, col in enumerate(body.columns, 1):
            _put(ws, r, c, row.get(col.key), lang)
    buf = BytesIO()
    wb.save(buf)
    return Response(
        buf.getvalue(),
        media_type=XLSX_MEDIA,
        headers={"Content-Disposition": f'attachment; filename="{_safe_filename(body.filename, lang)}"'},
    )
