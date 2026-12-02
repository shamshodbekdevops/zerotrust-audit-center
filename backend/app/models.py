from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, Text

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class LabUserProfile(Base):
    """Metadata for Keycloak realm users displayed in Identity & Devices."""
    __tablename__ = "lab_user_profiles"

    username = Column(String(64), primary_key=True, index=True)
    full_name = Column(String(128), nullable=False)
    email = Column(String(128), nullable=False)
    role = Column(String(32), nullable=False)  # employee | admin | auditor
    department = Column(String(64), nullable=False)
    mfa_enabled = Column(Boolean, default=True, nullable=False)
    allowed_resource = Column(String(64), nullable=False)


class Device(Base):
    """Managed/Observed endpoint posture stored in SQLite (explicitly flagged as lab simulation)."""
    __tablename__ = "devices"

    id = Column(String(64), primary_key=True, index=True)
    device_name = Column(String(128), nullable=False)
    owner_username = Column(String(64), nullable=False, index=True)
    ip_address = Column(String(45), nullable=False)
    registration_status = Column(String(32), nullable=False, default="Registered")  # Registered | Unknown
    compliance_status = Column(String(32), nullable=False, default="Compliant")  # Compliant | Non-compliant
    risk_level = Column(String(32), nullable=False, default="Low Risk")  # Low Risk | Medium Risk | High Risk
    antivirus_status = Column(String(32), nullable=False, default="Enabled")  # Enabled | Disabled
    is_blocked = Column(Boolean, nullable=False, default=False)
    is_simulated_lab_attribute = Column(Boolean, nullable=False, default=True)
    last_activity = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class UserSession(Base):
    """Sessions managed by Policy Administrator (PA)."""
    __tablename__ = "user_sessions"

    id = Column(String(64), primary_key=True, index=True)
    username = Column(String(64), nullable=False, index=True)
    role = Column(String(32), nullable=False)
    device_id = Column(String(64), nullable=False, index=True)
    status = Column(String(24), nullable=False, default="ACTIVE", index=True)  # ACTIVE | REVOKED | EXPIRED
    token_ref = Column(String(64), nullable=False)  # Non-sensitive hashed/short token ID (jti prefix)
    last_resource = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_seen_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    revocation_reason = Column(String(512), nullable=True)
    risk_changed_at = Column(DateTime(timezone=True), nullable=True)
    revocation_latency_ms = Column(Float, nullable=True)
    first_blocked_at = Column(DateTime(timezone=True), nullable=True)
    block_latency_ms = Column(Float, nullable=True)


class SecurityEvent(Base):
    """Sanitized real-time security & policy audit trail (never stores passwords, tokens, or MFA secrets)."""
    __tablename__ = "security_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    request_id = Column(String(64), nullable=False, index=True)
    timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    event_type = Column(String(64), nullable=False, index=True)
    username = Column(String(64), nullable=True, index=True)
    role = Column(String(32), nullable=True)
    device_id = Column(String(64), nullable=True)
    resource = Column(String(64), nullable=True)
    decision = Column(String(24), nullable=False, index=True)  # ALLOW | DENY | REVOKED | INFO
    reason = Column(String(512), nullable=False)
    http_status = Column(Integer, nullable=False, default=200)
    response_time_ms = Column(Float, nullable=False, default=0.0)
    details_json = Column(Text, nullable=True)


class AuditRun(Base):
    """Independent Security Audit execution results stored in SQLite."""
    __tablename__ = "audit_runs"

    id = Column(String(64), primary_key=True, index=True)
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    duration_ms = Column(Float, nullable=True)
    triggered_by = Column(String(64), nullable=False)
    overall_score = Column(Float, nullable=False, default=0.0)
    passed_count = Column(Integer, nullable=False, default=0)
    failed_count = Column(Integer, nullable=False, default=0)
    error_count = Column(Integer, nullable=False, default=0)
    total_tests = Column(Integer, nullable=False, default=0)
    status = Column(String(24), nullable=False, default="RUNNING")  # RUNNING | COMPLETED | ERROR
    results_json = Column(Text, nullable=False, default="[]")
    summary_json = Column(Text, nullable=False, default="{}")
