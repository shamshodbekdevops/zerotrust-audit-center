import time
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import authenticate_with_keycloak, get_current_user
from app.database import get_db
from app.events import emit_security_event, new_request_id
from app.models import LabUserProfile
from app.policy_admin import create_or_get_session, get_authoritative_device_posture
from app.schemas import AuthUserInfo, LoginRequest, LoginResponse

router = APIRouter(prefix="/api/v1/auth", tags=["Identity Provider"])


@router.post("/login", response_model=LoginResponse)
async def login(payload: LoginRequest, db: Session = Depends(get_db)):
    start = time.perf_counter()
    req_id = new_request_id()
    try:
        auth_res = await authenticate_with_keycloak(payload.username, payload.password, payload.totp)
    except HTTPException as exc:
        elapsed = (time.perf_counter() - start) * 1000.0
        await emit_security_event(
            db,
            event_type="Authentication Failed",
            decision="DENY",
            reason=str(exc.detail),
            http_status=exc.status_code,
            response_time_ms=elapsed,
            request_id=req_id,
            username=payload.username,
            device_id=payload.device_id,
            resource="keycloak-idp",
        )
        raise

    claims = auth_res["claims"]
    elapsed = (time.perf_counter() - start) * 1000.0

    default_device = payload.device_id or (
        "DEV-ADM-001" if claims["role"] == "admin" else "DEV-AUD-001" if claims["role"] == "auditor" else "DEV-EMP-001"
    )
    _, posture = get_authoritative_device_posture(db, default_device)
    session_obj = None
    if posture.get("registration_status") == "Registered" and not posture.get("is_blocked", True):
        session_obj = create_or_get_session(
            db,
            username=claims["username"],
            role=claims["role"],
            device_id=default_device,
            token_ref=claims["token_ref"],
        )

    await emit_security_event(
        db,
        event_type="Authentication Success",
        decision="ALLOW",
        reason="Keycloak OIDC autentifikatsiyasi va TOTP MFA muvaffaqiyatli tasdiqlandi",
        http_status=200,
        response_time_ms=elapsed,
        request_id=req_id,
        username=claims["username"],
        role=claims["role"],
        device_id=default_device,
        resource="keycloak-idp",
        details={"session_id": session_obj.id if session_obj else None, "token_ref": claims["token_ref"]},
    )

    return LoginResponse(
        access_token=auth_res["access_token"],
        expires_in=auth_res["expires_in"],
        user=AuthUserInfo(
            username=claims["username"],
            full_name=claims["full_name"],
            email=claims["email"],
            role=claims["role"],
            token_exp=claims.get("exp"),
        ),
        session_id=session_obj.id if session_obj else None,
        device_id=default_device,
    )


@router.get("/me", response_model=AuthUserInfo)
async def me(user: dict = Depends(get_current_user)):
    return AuthUserInfo(
        username=user["username"],
        full_name=user["full_name"],
        email=user["email"],
        role=user["role"],
        token_exp=user.get("exp"),
    )


@router.get("/profiles")
def list_profiles(db: Session = Depends(get_db)):
    profiles = db.query(LabUserProfile).all()
    return [
        {
            "username": p.username,
            "full_name": p.full_name,
            "email": p.email,
            "role": p.role,
            "department": p.department,
            "mfa_enabled": p.mfa_enabled,
            "allowed_resource": p.allowed_resource,
        }
        for p in profiles
    ]
