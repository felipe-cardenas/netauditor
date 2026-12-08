import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


AllowedCriticidad = Literal["Alta", "Media", "Baja", "Informativa"]
AllowedConfianza = Literal["Alta", "Media", "Baja"]
AllowedConditionType = Literal["regex", "absence", "threshold", "parsed_field", "comparison"]


class RuleCondition(BaseModel):
    model_config = ConfigDict(extra="allow")

    tipo: AllowedConditionType = "regex"
    comando: str = ""
    patron: str = ""
    section: str = ""
    field: str = ""
    operator: str = ""
    value: Any = ""
    threshold: Any = 0
    field_a: str = ""
    field_b: str = ""

    @model_validator(mode="after")
    def validate_regex_pattern(self):
        if self.tipo in ("regex", "absence") and self.patron:
            try:
                re.compile(self.patron)
            except re.error as exc:
                raise ValueError(f"Invalid regex pattern: {exc}") from exc
        return self


class AuditRule(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1)
    categoria: str = ""
    subcategoria: str = ""
    criticidad: AllowedCriticidad = "Media"
    descripcion: str = ""
    condicion: RuleCondition
    impacto: str = ""
    recomendacion: str = ""
    confianza: AllowedConfianza = "Media"
    requiere_validacion_manual: bool = False
    motivo_validacion: str = ""
    enabled: bool = True

    @field_validator("id")
    @classmethod
    def id_must_not_be_blank(cls, value: str) -> str:
        clean = value.strip()
        if not clean:
            raise ValueError("id must not be empty")
        return clean


def validate_rule_payload(payload: Any) -> AuditRule:
    if not isinstance(payload, dict):
        raise ValueError("Rule payload must be an object")
    return AuditRule.model_validate(payload)
