from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)
    totp: Optional[str] = Field(default=None, max_length=12)
    device_id: Optional[str] = Field(default=None, max_length=64)


class AuthUserInfo(BaseModel):
    username: str
    full_name: str
    email: str
    role: str
    token_exp: Optional[int] = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "Bearer"
    expires_in: int
    user: AuthUserInfo
    session_id: Optional[str] = None
    device_id: Optional[str] = None


class DeviceUpdateRequest(BaseModel):
    registration_status: Optional[Literal["Registered", "Unknown"]] = None
    compliance_status: Optional[Literal["Compliant", "Non-compliant"]] = None
    risk_level: Optional[Literal["Low Risk", "Medium Risk", "High Risk"]] = None
    antivirus_status: Optional[Literal["Enabled", "Disabled"]] = None
    is_blocked: Optional[bool] = None


class DeviceResponse(BaseModel):
    id: str
    device_name: str
    owner_username: str
    ip_address: str
    registration_status: str
    compliance_status: str
    risk_level: str
    antivirus_status: str
    is_blocked: bool
    is_simulated_lab_attribute: bool
    last_activity: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class LabAccessRequest(BaseModel):
    target_username: str
    device_id: str
    resource: Literal["employee-portal", "admin-portal", "audit-logs"]
    session_id: Optional[str] = None


class ContinuousDemoStartRequest(BaseModel):
    device_id: str = "DEV-EMP-001"
    resource: Literal["employee-portal", "admin-portal", "audit-logs"] = "employee-portal"


class SessionResponse(BaseModel):
    id: str
    username: str
    role: str
    device_id: str
    status: str
    token_ref: str
    last_resource: Optional[str] = None
    created_at: datetime
    last_seen_at: datetime
    revoked_at: Optional[datetime] = None
    revocation_reason: Optional[str] = None
    revocation_latency_ms: Optional[float] = None
    block_latency_ms: Optional[float] = None

    model_config = {"from_attributes": True}


class AuditCallbackEvent(BaseModel):
    audit_id: str
    event_kind: Literal["started", "test_progress", "completed", "error"]
    payload: dict[str, Any]
