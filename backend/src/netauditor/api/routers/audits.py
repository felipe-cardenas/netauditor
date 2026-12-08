import uuid
import zipfile
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import ValidationError

from netauditor.api.audit_helpers import audit_to_out, finding_out, require_audit, to_model
from netauditor.api.deps import get_job_manager, get_repo
from netauditor.api.jobs import JobManager
from netauditor.api.schemas import (
    AuditCreate, AuditOut, AuditPatch, DeviceDetail, DeviceOut, FindingOut, InterfaceOut, InventoryOut, JobCreated,
)
from netauditor.core.audit_profile import load_profile
from netauditor.core.clients import resolve_client
from netauditor.core.triage import load_view
from netauditor.db.repository import Repository
from netauditor.i18n import Lang, get_lang, t
from netauditor.settings import get_max_upload_bytes

router = APIRouter(prefix="/api/audits", tags=["audits"])


@router.get("", response_model=list[AuditOut])
def list_audits(
    repo: Annotated[Repository, Depends(get_repo)], client_id: int | None = None
) -> list[AuditOut]:
    found = [a for a in repo.list_audits() if client_id is None or a.client_id == client_id]
    audits = sorted(found, key=lambda a: (a.fecha, a.id), reverse=True)
    return [audit_to_out(repo, a) for a in audits]


@router.post("", response_model=JobCreated, status_code=202)
def create_audit(
    request: Request,
    jobs: Annotated[JobManager, Depends(get_job_manager)],
    lang: Annotated[Lang, Depends(get_lang)],
    repo: Annotated[Repository, Depends(get_repo)],
    nombre: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
    cliente: Annotated[str, Form()] = "",
    descripcion: Annotated[str, Form()] = "",
    client_id: Annotated[int | None, Form()] = None,
) -> JobCreated:
    try:
        meta = AuditCreate(nombre=nombre.strip(), cliente=cliente, descripcion=descripcion, client_id=client_id)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False)) from exc
    if client_id is not None and repo.get_client(client_id) is None:
        raise HTTPException(status_code=404, detail=t("client_not_found", lang))

    uploads = request.app.state.data_dir / "uploads"
    uploads.mkdir(parents=True, exist_ok=True)
    dest = uploads / f"{uuid.uuid4().hex}.zip"
    limit = get_max_upload_bytes()
    try:
        written = 0
        with dest.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                written += len(chunk)
                if written > limit:
                    raise HTTPException(status_code=413, detail=t("file_too_large", lang))
                out.write(chunk)
        if not zipfile.is_zipfile(dest):
            raise HTTPException(status_code=422, detail=t("invalid_zip", lang))
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    return JobCreated(job_id=jobs.submit(meta, dest, load_profile(request.app.state.data_dir), lang))


@router.get("/{audit_id}", response_model=AuditOut)
def get_audit(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> AuditOut:
    return audit_to_out(repo, require_audit(repo, audit_id, lang))


@router.patch("/{audit_id}", response_model=AuditOut)
def patch_audit(
    audit_id: int, body: AuditPatch, repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> AuditOut:
    audit = require_audit(repo, audit_id, lang)
    fields = body.model_fields_set
    if body.nombre is not None:
        nombre = body.nombre.strip()
        if not nombre:
            raise HTTPException(status_code=422, detail=t("name_empty", lang))
        audit.nombre = nombre
    if body.descripcion is not None:
        audit.descripcion = body.descripcion
    if "client_id" in fields or "cliente" in fields:
        # client_id gana sobre cliente; sin ninguno de los dos, se desvincula.
        try:
            new_id = resolve_client(repo, body.client_id, body.cliente or "")
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=t("client_not_found", lang)) from exc
        client = repo.get_client(new_id) if new_id is not None else None
        audit.client_id = new_id
        audit.cliente = client.nombre if client else ""
    repo.update_audit(audit)
    return audit_to_out(repo, audit)


@router.delete("/{audit_id}", status_code=204)
def delete_audit(
    audit_id: int, repo: Annotated[Repository, Depends(get_repo)], lang: Annotated[Lang, Depends(get_lang)]
) -> None:
    require_audit(repo, audit_id, lang)
    repo.delete_audit(audit_id)


@router.get("/{audit_id}/devices/{device_id}", response_model=DeviceDetail)
def get_device_detail(
    audit_id: int, device_id: int, repo: Annotated[Repository, Depends(get_repo)],
    lang: Annotated[Lang, Depends(get_lang)],
) -> DeviceDetail:
    require_audit(repo, audit_id, lang)
    device = next((d for d in repo.get_devices_by_audit(audit_id) if d.id == device_id), None)
    if device is None:
        raise HTTPException(status_code=404, detail=t("device_not_in_audit", lang))
    inventory = repo.get_inventory(device_id)
    view = load_view(repo, audit_id)
    return DeviceDetail(
        device=to_model(DeviceOut, device),
        inventory=to_model(InventoryOut, inventory) if inventory else None,
        interfaces=[to_model(InterfaceOut, i) for i in repo.get_interfaces(device_id)],
        findings=[finding_out(FindingOut, f, lang, view) for f in repo.get_findings_by_audit(audit_id)
                  if f.device_id == device_id],
    )
