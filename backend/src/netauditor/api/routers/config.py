from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from netauditor.core import audit_profile

router = APIRouter(prefix="/api/config", tags=["config"])


class RulesProfile(BaseModel):
    security: bool = True
    interfaces: bool = True
    stp: bool = True
    routing: bool = True
    hardware: bool = True
    inventory: bool = True
    logging: bool = True
    wireless: bool = True


class AnalysisProfile(BaseModel):
    redact_sensitive: bool = True
    skip_invalid_files: bool = True
    parse_tech_support: bool = False


class CoverageProfile(BaseModel):
    expected_commands: list[str] = []


class AuditProfile(BaseModel):
    rules: RulesProfile = RulesProfile()
    analysis: AnalysisProfile = AnalysisProfile()
    coverage: CoverageProfile = CoverageProfile()


def _data_dir(request: Request) -> Path:
    return request.app.state.data_dir


DataDir = Annotated[Path, Depends(_data_dir)]


@router.get("/audit-profile", response_model=AuditProfile)
def get_audit_profile(data_dir: DataDir) -> dict:
    return audit_profile.load_profile(data_dir)


@router.put("/audit-profile", response_model=AuditProfile)
def put_audit_profile(body: AuditProfile, data_dir: DataDir) -> dict:
    return audit_profile.save_profile(data_dir, body.model_dump())


@router.post("/audit-profile/reset", response_model=AuditProfile)
def reset_audit_profile(data_dir: DataDir) -> dict:
    return audit_profile.reset_profile(data_dir)


@router.get("/module-commands")
def get_module_commands() -> dict[str, list[str]]:
    return audit_profile.MODULE_COMMANDS_MAP
