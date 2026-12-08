import io
import tempfile
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

from netauditor.core import user_rules
from netauditor.core.user_rules import RuleStoreError, RuleValidationError
from netauditor.i18n import Lang, doc, get_lang, t, translate_stored
from netauditor.i18n.rules import localize_rule
from netauditor.settings import get_max_upload_bytes

router = APIRouter(prefix="/api/rules", tags=["rules"])

_XLSX_MEDIA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _data_dir(request: Request) -> Path:
    return request.app.state.data_dir


DataDir = Annotated[Path, Depends(_data_dir)]


class EnabledBody(BaseModel):
    ids: list[str]
    enabled: bool


class PatternBody(BaseModel):
    pattern: str


class PatternResult(BaseModel):
    valid: bool
    error: str | None = None


class NextId(BaseModel):
    id: str


class ImportOut(BaseModel):
    count: int
    errors: list[str]


def _save(data_dir: Path, rule: dict[str, Any], lang: Lang) -> dict:
    try:
        return user_rules.upsert_rule(data_dir, rule)
    except RuleValidationError as exc:
        raise HTTPException(status_code=422, detail=translate_stored(str(exc), lang)) from exc
    except RuleStoreError as exc:
        raise HTTPException(status_code=409, detail=translate_stored(str(exc), lang)) from exc


@router.get("")
def list_rules(data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]) -> list[dict]:
    return [localize_rule(r, lang) for r in user_rules.list_rules(data_dir)]


@router.post("", status_code=201)
def create_rule(rule: dict[str, Any], data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]) -> dict:
    rule_id = str(rule.get("id", "")).strip()
    if any(r["id"] == rule_id for r in user_rules.list_rules(data_dir)):
        raise HTTPException(status_code=409, detail=t("rule_exists", lang, rule_id=rule_id))
    return _save(data_dir, rule, lang)


@router.post("/enabled")
def set_enabled(body: EnabledBody, data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]) -> list[dict]:
    try:
        user_rules.set_enabled(data_dir, body.ids, body.enabled)
    except RuleStoreError as exc:
        raise HTTPException(status_code=409, detail=translate_stored(str(exc), lang)) from exc
    return [localize_rule(r, lang) for r in user_rules.list_rules(data_dir)]


@router.post("/reset")
def reset_rules(data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]) -> list[dict]:
    user_rules.reset_rules(data_dir)
    return [localize_rule(r, lang) for r in user_rules.list_rules(data_dir)]


@router.get("/next-id", response_model=NextId)
def next_id(data_dir: DataDir, categoria: str = "") -> NextId:
    return NextId(id=user_rules.next_rule_id(user_rules.list_rules(data_dir), categoria))


@router.post("/validate-pattern", response_model=PatternResult)
def validate_pattern(body: PatternBody) -> PatternResult:
    error = user_rules.validate_pattern(body.pattern)
    return PatternResult(valid=error is None, error=error)


@router.get("/template.xlsx")
def template_xlsx(data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]) -> Response:
    buffer = io.BytesIO()
    user_rules.export_rules_xlsx(user_rules.list_rules(data_dir), buffer, lang)
    return Response(
        buffer.getvalue(), media_type=_XLSX_MEDIA,
        headers={"Content-Disposition": f'attachment; filename="{doc("fn_rules", lang)}.xlsx"'},
    )


@router.post("/import", response_model=ImportOut)
def import_xlsx(
    data_dir: DataDir, file: Annotated[UploadFile, File()], lang: Annotated[Lang, Depends(get_lang)]
) -> ImportOut:
    limit = get_max_upload_bytes()
    tmp_dir = data_dir / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".xlsx", dir=tmp_dir, delete=False) as out:
        tmp = Path(out.name)
        written = 0
        try:
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > limit:
                    raise HTTPException(status_code=413, detail=t("file_too_large", lang))
                out.write(chunk)
        except BaseException:
            out.close()
            tmp.unlink(missing_ok=True)
            raise
    try:
        result = user_rules.import_rules_xlsx(data_dir, tmp, lang)
    except RuleValidationError as exc:
        raise HTTPException(status_code=422, detail=translate_stored(str(exc), lang)) from exc
    except RuleStoreError as exc:
        raise HTTPException(status_code=409, detail=translate_stored(str(exc), lang)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=t("file_read_error", lang, error=exc)) from exc
    finally:
        tmp.unlink(missing_ok=True)
    return ImportOut(count=result.count, errors=result.errors)


@router.put("/{rule_id}")
def put_rule(
    rule_id: str, rule: dict[str, Any], data_dir: DataDir, lang: Annotated[Lang, Depends(get_lang)]
) -> dict:
    return _save(data_dir, {**rule, "id": rule_id}, lang)
