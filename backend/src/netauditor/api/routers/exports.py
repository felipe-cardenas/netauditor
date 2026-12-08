import shutil
import tempfile
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from netauditor.api.audit_helpers import require_audit
from netauditor.api.deps import get_repo
from netauditor.core.export_service import build_export_data
from netauditor.core.exporter import Exporter
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, get_lang

router = APIRouter(prefix="/api/audits", tags=["exports"])

MEDIA = {
    "json": "application/json",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "md": "text/markdown",
    "zip": "application/zip",
}


@router.get("/{audit_id}/export/{fmt}")
def export_audit(
    audit_id: int,
    fmt: Literal["json", "xlsx", "md", "zip"],
    request: Request,
    repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
    anonymize: bool = True,
) -> FileResponse:
    require_audit(repo, audit_id, lang)
    d = build_export_data(repo, audit_id, anonymize)
    tmp = Path(tempfile.mkdtemp(dir=request.app.state.data_dir, prefix="export_"))
    try:
        ex = Exporter(output_dir=str(tmp))
        if fmt == "json":
            path = ex.export_json(d.audit_info, d.devices, d.findings, d.confirmed, d.inferred,
                                  d.coverage, d.limitations, d.invalid_files, lang=lang)
        elif fmt == "xlsx":
            path = ex.export_excel(d.audit_info.get("nombre", "auditoria"), d.devices, d.findings,
                                   d.confirmed, d.inferred, d.coverage, d.limitations, lang=lang,
                                   accepted=d.accepted)
        elif fmt == "md":
            path = ex.export_markdown(d.audit_info, d.devices, d.confirmed, d.inferred,
                                      d.coverage, d.limitations, lang=lang, accepted=d.accepted)
        else:
            path = ex.export_full_package(d.audit_info, d.devices, d.findings, d.confirmed,
                                          d.inferred, d.coverage, d.limitations,
                                          d.invalid_files, lang=lang, accepted=d.accepted)["zip"]
    except BaseException:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    return FileResponse(
        path, media_type=MEDIA[fmt], filename=Path(path).name,
        background=BackgroundTask(shutil.rmtree, tmp, ignore_errors=True),
    )
