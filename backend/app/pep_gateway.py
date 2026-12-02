import hashlib
import hmac
import time
from datetime import datetime, timezone
from typing import Any, Optional
import httpx
from fastapi import HTTPException, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.auth import verify_keycloak_jwt
from app.config import get_settings
from app.events import emit_security_event, new_request_id
from app.models import UserSession
from app.policy_admin import (
    create_or_get_session,
    get_authoritative_device_posture,
    mark_session_first_blocked,
)
from app.policy_engine import evaluate_policy

settings = get_settings()

VALID_RESOURCES = {"employee-portal", "admin-portal", "audit-logs"}


def _sign_pep_internal_headers(username: str, role: str, resource: str) -> dict[str, str]:
    ts = str(int(time.time()))
    payload = f"{username}:{role}:{resource}:{ts}".encode()
    sig = hmac.new(settings.PEP_INTERNAL_SECRET.encode(), payload, hashlib.sha256).hexdigest()
    return {
        "X-PEP-User": username,
        "X-PEP-Role": role,
        "X-PEP-Resource": resource,
        "X-PEP-Timestamp": ts,
        "X-PEP-Signature": sig,
    }


def _build_trace(
    *,
    outcome: str,
    user_label: str,
    idp_ok: bool,
    device_ok: bool,
    pe_decision: str,
    pa_label: str,
    resource_reached: bool,
) -> dict[str, Any]:
    return {
        "outcome": outcome,
        "steps": [
            {"node": "user", "status": "ok", "label": user_label},
            {"node": "pep-gateway", "status": "ok" if idp_ok else "deny", "label": "So'rov qabul qilindi"},
            {"node": "idp", "status": "ok" if idp_ok else "deny", "label": "JWT tasdiqlandi" if idp_ok else "Token rad etildi"},
            {"node": "device-posture", "status": "ok" if device_ok else "deny", "label": "Qurilma holati tekshirildi" if device_ok else "Qurilma talabga javob bermaydi"},
            {"node": "policy-engine", "status": "ok" if pe_decision == "ALLOW" else "deny", "label": f"OPA qarori: {pe_decision}"},
            {"node": "policy-admin", "status": "revoke" if outcome == "REVOKE" else ("ok" if pe_decision == "ALLOW" else "deny"), "label": pa_label},
            {"node": "protected-resource", "status": "ok" if resource_reached else "blocked", "label": "Resurs taqdim etildi" if resource_reached else "Kirish bloklandi"},
        ],
    }


async def enforce_resource_access(
    db: Session,
    *,
    resource: str,
    authorization: Optional[str],
    device_id: Optional[str],
    session_id: Optional[str] = None,
    fail_closed_probe: bool = False,
    audit_internal_secret: Optional[str] = None,
    lab_operator: Optional[str] = None,
) -> JSONResponse:
    start = time.perf_counter()
    req_id = new_request_id()

    if resource not in VALID_RESOURCES:
        raise HTTPException(status_code=404, detail=f"Noma'lum himoyalangan resurs: {resource}")

    # 1. Identity & JWT verification at PEP
    if not authorization or not authorization.startswith("Bearer "):
        elapsed = (time.perf_counter() - start) * 1000.0
        trace = _build_trace(
            outcome="DENY",
            user_label="Anonim so'rov",
            idp_ok=False,
            device_ok=False,
            pe_decision="DENY",
            pa_label="Autentifikatsiya yo'q",
            resource_reached=False,
        )
        await emit_security_event(
            db,
            event_type="Authentication Failed",
            decision="DENY",
            reason="Bearer JWT token taqdim etilmagan — Identity Verification rad etildi",
            http_status=401,
            response_time_ms=elapsed,
            request_id=req_id,
            username="anonymous",
            role="none",
            device_id=device_id or "UNSPECIFIED",
            resource=resource,
            details={"architecture_trace": trace, "lab_operator": lab_operator},
        )
        return JSONResponse(
            status_code=status.HTTP_401_UNAUTHORIZED,
            content={
                "access": "ACCESS DENIED",
                "decision": "DENY",
                "http_status": 401,
                "request_id": req_id,
                "reason": "Bearer JWT token taqdim etilmagan — Identity Verification rad etildi",
                "response_time_ms": round(elapsed, 2),
                "evaluated_checks": {"authentication": False},
                "architecture_trace": trace,
            },
        )

    token = authorization.split(" ", 1)[1].strip()
    try:
        claims = await verify_keycloak_jwt(token)
    except HTTPException as auth_exc:
        elapsed = (time.perf_counter() - start) * 1000.0
        trace = _build_trace(
            outcome="DENY",
            user_label="Tasdiqlanmagan token",
            idp_ok=False,
            device_ok=False,
            pe_decision="DENY",
            pa_label="Token yaroqsiz",
            resource_reached=False,
        )
        await emit_security_event(
            db,
            event_type="Authentication Failed",
            decision="DENY",
            reason=str(auth_exc.detail),
            http_status=auth_exc.status_code,
            response_time_ms=elapsed,
            request_id=req_id,
            username="unverified",
            role="none",
            device_id=device_id or "UNSPECIFIED",
            resource=resource,
            details={"architecture_trace": trace, "lab_operator": lab_operator},
        )
        return JSONResponse(
            status_code=auth_exc.status_code,
            content={
                "access": "ACCESS DENIED",
                "decision": "DENY",
                "http_status": auth_exc.status_code,
                "request_id": req_id,
                "reason": str(auth_exc.detail),
                "response_time_ms": round(elapsed, 2),
                "evaluated_checks": {"authentication": False},
                "architecture_trace": trace,
            },
        )

    username = claims["username"]
    role = claims["role"]
    token_ref = claims["token_ref"]

    # 2. Authoritative Device Posture lookup (DB only)
    effective_device_id = device_id or (
        "DEV-ADM-001" if role == "admin" else "DEV-AUD-001" if role == "auditor" else "DEV-EMP-001"
    )
    device_obj, posture = get_authoritative_device_posture(db, effective_device_id)

    # 3. Session state check via Policy Administrator
    existing_session: Optional[UserSession] = None
    if session_id:
        existing_session = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not existing_session:
        existing_session = (
            db.query(UserSession)
            .filter(
                UserSession.username == username,
                UserSession.device_id == effective_device_id,
                UserSession.token_ref == token_ref,
            )
            .order_by(UserSession.created_at.desc())
            .first()
        )

    session_status = existing_session.status if existing_session else "ACTIVE"
    if existing_session and existing_session.status == "REVOKED":
        mark_session_first_blocked(db, existing_session)

    # Optional authorized fail-closed probe for independent audit
    opa_override = None
    if (
        fail_closed_probe
        and settings.ALLOW_AUDIT_FAIL_CLOSED_PROBE
        and audit_internal_secret == settings.AUDIT_INTERNAL_SECRET
    ):
        opa_override = "http://127.0.0.1:59999"

    # 4. Policy Engine (OPA) evaluation
    pe_result = await evaluate_policy(
        username=username,
        role=role,
        authenticated=True,
        token_valid=True,
        device_posture=posture,
        resource=resource,
        session_status=session_status,
        opa_url_override=opa_override,
    )

    device_ok = (
        posture.get("registration_status") == "Registered"
        and posture.get("compliance_status") == "Compliant"
        and posture.get("antivirus_status") == "Enabled"
        and posture.get("risk_level") != "High Risk"
        and not posture.get("is_blocked", True)
    )

    if not pe_result["allow"]:
        elapsed = (time.perf_counter() - start) * 1000.0
        is_revoked = session_status == "REVOKED"
        is_fail_closed = pe_result.get("fail_closed", False)
        http_code = status.HTTP_503_SERVICE_UNAVAILABLE if is_fail_closed else status.HTTP_403_FORBIDDEN

        trace = _build_trace(
            outcome="REVOKE" if is_revoked else "DENY",
            user_label=f"{username} ({role})",
            idp_ok=True,
            device_ok=device_ok,
            pe_decision="DENY",
            pa_label="Sessiya bekor qilingan" if is_revoked else "Kirish rad etildi",
            resource_reached=False,
        )

        await emit_security_event(
            db,
            event_type="Access Denied",
            decision="REVOKED" if is_revoked else "DENY",
            reason=pe_result["reason"],
            http_status=http_code,
            response_time_ms=elapsed,
            request_id=req_id,
            username=username,
            role=role,
            device_id=effective_device_id,
            resource=resource,
            details={
                "session_id": existing_session.id if existing_session else None,
                "block_latency_ms": existing_session.block_latency_ms if existing_session else None,
                "evaluated_checks": pe_result.get("evaluated_checks", {}),
                "device_posture": posture,
                "fail_closed": is_fail_closed,
                "lab_operator": lab_operator,
                "architecture_trace": trace,
            },
        )
        return JSONResponse(
            status_code=http_code,
            content={
                "access": "ACCESS REVOKED" if is_revoked else "ACCESS DENIED",
                "decision": "DENY",
                "session_status": session_status,
                "session_id": existing_session.id if existing_session else None,
                "block_latency_ms": existing_session.block_latency_ms if existing_session else None,
                "http_status": http_code,
                "request_id": req_id,
                "reason": pe_result["reason"],
                "fail_closed": is_fail_closed,
                "response_time_ms": round(elapsed, 2),
                "evaluated_checks": pe_result.get("evaluated_checks", {}),
                "device_posture": posture,
                "architecture_trace": trace,
            },
        )

    # 5. PA creates/updates ACTIVE session and PEP proxies to internal Protected Resource Service
    active_session = create_or_get_session(
        db,
        username=username,
        role=role,
        device_id=effective_device_id,
        token_ref=token_ref,
        resource=resource,
        session_id=existing_session.id if existing_session else None,
    )
    if device_obj:
        device_obj.last_activity = datetime.now(timezone.utc)
        db.commit()

    internal_headers = _sign_pep_internal_headers(username, role, resource)
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res_resp = await client.get(
                f"{settings.PROTECTED_RESOURCES_URL}/resources/{resource}",
                headers=internal_headers,
            )
            res_resp.raise_for_status()
            resource_data = res_resp.json()
    except Exception as exc:
        elapsed = (time.perf_counter() - start) * 1000.0
        await emit_security_event(
            db,
            event_type="Access Denied",
            decision="DENY",
            reason=f"Himoyalangan resurs xizmati javob bermadi: {type(exc).__name__}",
            http_status=502,
            response_time_ms=elapsed,
            request_id=req_id,
            username=username,
            role=role,
            device_id=effective_device_id,
            resource=resource,
            details={"session_id": active_session.id},
        )
        return JSONResponse(
            status_code=502,
            content={
                "access": "ACCESS DENIED",
                "decision": "DENY",
                "http_status": 502,
                "request_id": req_id,
                "reason": f"Protected Resource Service bilan aloqa xatosi: {type(exc).__name__}",
                "response_time_ms": round(elapsed, 2),
            },
        )

    elapsed = (time.perf_counter() - start) * 1000.0
    trace = _build_trace(
        outcome="ALLOW",
        user_label=f"{username} ({role})",
        idp_ok=True,
        device_ok=True,
        pe_decision="ALLOW",
        pa_label=f"Sessiya faol ({active_session.id})",
        resource_reached=True,
    )

    await emit_security_event(
        db,
        event_type="Access Allowed",
        decision="ALLOW",
        reason=pe_result["reason"],
        http_status=200,
        response_time_ms=elapsed,
        request_id=req_id,
        username=username,
        role=role,
        device_id=effective_device_id,
        resource=resource,
        details={
            "session_id": active_session.id,
            "evaluated_checks": pe_result.get("evaluated_checks", {}),
            "device_posture": posture,
            "lab_operator": lab_operator,
            "architecture_trace": trace,
        },
    )

    return JSONResponse(
        status_code=200,
        content={
            "access": "ACCESS GRANTED",
            "decision": "ALLOW",
            "session_status": "ACTIVE",
            "session_id": active_session.id,
            "http_status": 200,
            "request_id": req_id,
            "reason": pe_result["reason"],
            "response_time_ms": round(elapsed, 2),
            "evaluated_checks": pe_result.get("evaluated_checks", {}),
            "device_posture": posture,
            "architecture_trace": trace,
            "resource_payload": resource_data,
        },
    )
