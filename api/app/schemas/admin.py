"""Schémas de l'administration du personnel (A-ADM-02) et du journal d'audit (A-ADM-04)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import UserRole
from app.schemas.auth import Email, Name

StaffRole = Literal[UserRole.CLERK, UserRole.MANAGER, UserRole.ADMIN]


class _Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StaffCreate(_Input):
    email: Email
    first_name: Name
    last_name: Name
    language: Literal["fr", "en"] = "fr"
    role: StaffRole
    store_ids: list[uuid.UUID] = Field(default_factory=list, max_length=20)


class StaffUpdate(_Input):
    role: StaffRole | None = None
    store_ids: list[uuid.UUID] | None = Field(default=None, max_length=20)
    first_name: Name | None = None
    last_name: Name | None = None


class StaffOut(BaseModel):
    id: uuid.UUID
    email: str
    first_name: str
    last_name: str
    language: str
    role: UserRole
    store_ids: list[uuid.UUID]
    is_active: bool
    mfa_enabled: bool
    last_login_at: datetime | None
    created_at: datetime


class AuditEventOut(BaseModel):
    id: uuid.UUID
    action: str
    actor_id: uuid.UUID | None
    actor_name: str | None = Field(description="Auteur (null : système).")
    target_type: str
    target_id: uuid.UUID | None
    details: dict
    created_at: datetime
