import uuid
from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy.orm import Session

from app.events import emit_security_event, new_request_id
from app.models import Device, UserSession
from app.policy_engine import evaluate_policy


def get_authoritative_device_posture(db: Session, device_id: Optional[str]) -> tuple[Optional[Device], dict[str, Any]]:
    """Fetch authoritative device attributes from SQLite DB. Never trust client-supplied posture."""
    if not device_id:
        return None, {
            "device_id": "UNSPECIFIED",
            "registration_status": "Unknown",
            "compliance_status": "Non-compliant",
            "risk_level": "High Risk",
            "antivirus_status": "Disabled",
            "is_blocked": True,
        }

    device = db.query(Device).filter(Device.id == device_id).first()
    if not device:
        return None, {
            "device_id": device_id,
            "registration_status": "Unknown",
            "compliance_status": "Non-compliant",
            "risk_level": "High Risk",
            "antivirus_status": "Disabled",
            "is_blocked": False,
        }

    return device, {
        "device_id": device.id,
        "device_name": device.device_name,
        "owner_username": device.owner_username,
        "ip_address": device.ip_address,
        "registration_status": device.registration_status,
        "compliance_status": device.compliance_status,
        "risk_level": device.risk_level,
        "antivirus_status": device.antivirus_status,
        "is_blocked": device.is_blocked,
        "is_simulated_lab_attribute": device.is_simulated_lab_attribute,
    }


def create_or_get_session(
    db: Session,
    *,
    username: str,
    role: str,
    device_id: str,
    token_ref: str,
    resource: Optional[str] = None,
    session_id: Optional[str] = None,
) -> UserSession:
    if session_id:
        existing = db.query(UserSession).filter(UserSession.id == session_id).first()
        if existing:
            return existing

    # Reuse latest active session for same user + device + token_ref if present
    active = (
        db.query(UserSession)
        .filter(
            UserSession.username == username,
            UserSession.device_id == device_id,
            UserSession.token_ref == token_ref,
            UserSession.status == "ACTIVE",
        )
        .order_by(UserSession.created_at.desc())
        .first()
    )
    if active:
        active.last_seen_at = datetime.now(timezone.utc)
        if resource:
            active.last_resource = resource
        db.commit()
        db.refresh(active)
        return active

    new_sess = UserSession(
        id=f"SES-{uuid.uuid4().hex[:10].upper()}",
        username=username,
        role=role,
        device_id=device_id,
        status="ACTIVE",
        token_ref=token_ref,
        last_resource=resource,
        created_at=datetime.now(timezone.utc),
        last_seen_at=datetime.now(timezone.utc),
    )
    db.add(new_sess)
    db.commit()
    db.refresh(new_sess)
    return new_sess


def mark_session_first_blocked(db: Session, session: UserSession) -> Optional[float]:
    if session.status != "REVOKED" or session.first_blocked_at is not None:
        return session.block_latency_ms

    now = datetime.now(timezone.utc)
    session.first_blocked_at = now
    if session.risk_changed_at:
        rc = session.risk_changed_at
        if rc.tzinfo is None:
            rc = rc.replace(tzinfo=timezone.utc)
        session.block_latency_ms = round((now - rc).total_seconds() * 1000.0, 2)
    db.commit()
    db.refresh(session)
    return session.block_latency_ms


async def revoke_session(
    db: Session,
    session: UserSession,
    *,
    reason: str,
    actor: str = "policy-administrator",
    change_timestamp: Optional[datetime] = None,
) -> UserSession:
    now = datetime.now(timezone.utc)
    session.status = "REVOKED"
    session.revoked_at = now
    session.revocation_reason = reason[:512]
    if change_timestamp:
        session.risk_changed_at = change_timestamp
        ct = change_timestamp if change_timestamp.tzinfo else change_timestamp.replace(tzinfo=timezone.utc)
        session.revocation_latency_ms = round((now - ct).total_seconds() * 1000.0, 2)
    else:
        session.revocation_latency_ms = 0.0

    db.commit()
    db.refresh(session)

    await emit_security_event(
        db,
        event_type="Session Revoked",
        decision="REVOKED",
        reason=reason,
        http_status=403,
        response_time_ms=session.revocation_latency_ms or 0.0,
        request_id=new_request_id(),
        username=session.username,
        role=session.role,
        device_id=session.device_id,
        resource=session.last_resource or "active-session",
        details={
            "session_id": session.id,
            "revoked_by": actor,
            "revocation_latency_ms": session.revocation_latency_ms,
            "architecture_trace": {
                "outcome": "REVOKE",
                "steps": [
                    {"node": "device-posture", "status": "warning", "label": "Xavf/Holat o'zgardi"},
                    {"node": "policy-engine", "status": "deny", "label": "Qayta baholash: DENY"},
                    {"node": "policy-admin", "status": "revoke", "label": "Sessiya bekor qilindi"},
                    {"node": "pep-gateway", "status": "revoke", "label": "Keyingi so'rovlar bloklanadi"},
                ],
            },
        },
    )
    return session


async def reevaluate_sessions_for_device(
    db: Session,
    device: Device,
    *,
    changed_by: str,
    change_timestamp: datetime,
) -> list[dict[str, Any]]:
    """
    Continuous Evaluation (NIST SP 800-207):
    Re-evaluate all ACTIVE sessions bound to a modified device via OPA Policy Engine.
    """
    active_sessions = (
        db.query(UserSession)
        .filter(UserSession.device_id == device.id, UserSession.status == "ACTIVE")
        .all()
    )
    _, posture = get_authoritative_device_posture(db, device.id)
    results: list[dict[str, Any]] = []

    for sess in active_sessions:
        target_res = sess.last_resource or (
            "admin-portal" if sess.role == "admin" else "audit-logs" if sess.role == "auditor" else "employee-portal"
        )
        pe_decision = await evaluate_policy(
            username=sess.username,
            role=sess.role,
            authenticated=True,
            token_valid=True,
            device_posture=posture,
            resource=target_res,
            session_status="ACTIVE",
        )

        await emit_security_event(
            db,
            event_type="Policy Re-evaluated",
            decision=pe_decision["decision"],
            reason=pe_decision["reason"],
            http_status=200 if pe_decision["allow"] else 403,
            request_id=new_request_id(),
            username=sess.username,
            role=sess.role,
            device_id=device.id,
            resource=target_res,
            details={
                "session_id": sess.id,
                "triggered_by": changed_by,
                "evaluated_checks": pe_decision.get("evaluated_checks", {}),
            },
        )

        revoked = False
        if not pe_decision["allow"]:
            await revoke_session(
                db,
                sess,
                reason=f"Continuous Evaluation: {pe_decision['reason']}",
                actor="policy-administrator",
                change_timestamp=change_timestamp,
            )
            revoked = True

        results.append(
            {
                "session_id": sess.id,
                "username": sess.username,
                "decision": pe_decision["decision"],
                "revoked": revoked,
                "revocation_latency_ms": sess.revocation_latency_ms,
                "reason": pe_decision["reason"],
            }
        )

    return results
