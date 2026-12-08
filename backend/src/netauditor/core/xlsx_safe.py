"""Escritura segura de .xlsx: los textos nunca se interpretan como formulas.

Los datos de equipos (hostnames, evidencias, limitaciones) son no confiables: una celda que
empiece por "=", "+", "-" o "@" se abriria como formula en Excel, y los caracteres de control
rompen la escritura (IllegalCharacterError).
"""
from typing import Any

import pandas as pd  # type: ignore[import-untyped]
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE  # type: ignore[import-untyped]


def clean_text(value: Any) -> Any:
    return ILLEGAL_CHARACTERS_RE.sub("", value) if isinstance(value, str) else value


def safe_to_excel(df: pd.DataFrame, writer: Any, sheet_name: str) -> None:
    """df.to_excel sin caracteres ilegales (valores y encabezados)."""
    df = df.copy()
    df.columns = [clean_text(c) for c in df.columns]
    for col in df.columns:
        if not pd.api.types.is_numeric_dtype(df[col]):
            df[col] = df[col].map(clean_text)
    df.to_excel(writer, sheet_name=sheet_name, index=False)


def literalize(workbook: Any) -> None:
    """Marca como texto toda celda que openpyxl haya inferido como formula."""
    for ws in workbook.worksheets:
        for row in ws.iter_rows():
            for cell in row:
                if cell.data_type == "f":
                    cell.data_type = "s"
