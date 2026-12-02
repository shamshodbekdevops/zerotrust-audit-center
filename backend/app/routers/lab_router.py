import asyncio
import base64
import time
import uuid
import httpx
import pyotp
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session

from app.auth import authenticate_with_keycloak, get_current_user, refresh_keycloak_token
from app.config import get_settings
from app.database import get_db
from app.models import UserSession
from app.schemas import ContinuousDemoStartRequest, LabAccessRequest

router = APIRouter(prefix="/api/v1/lab", tags=["Access Request & Continuous Evaluation Lab"])
settings = get_settings()

# Server-side ephemeral demo sessions & cached lab persona tokens
_continuous_demos: dict[str, dict[str, str]] = {}
_lab_token_cache: dict[str, dict[str, object]] = {}


def _lab_credentials_for(username: str) -> tuple[str, str]:
    mapping = {
        "aziza.karimova": (settings.LAB_EMPLOYEE_PASSWORD, settings.LAB_EMPLOYEE_TOTP_SECRET),
        "jamshid.alimov": (settings.LAB_ADMIN_PASSWORD, settings.LAB_ADMIN_TOTP_SECRET),
        "dilnoza.rustamova": (settings.LAB_AUDITOR_PASSWORD, settings.LAB_AUDITOR_TOTP_SECRET),
    }
    if username not in mapping:
        raise HTTPException(status_code=400, detail=f"Noma'lum laboratoriya foydalanuvchisi: {username}")
    return mapping[username]


def generate_totp_for_keycloak_secret(raw_secret: str) -> str:
    b32_secret = base64.b32encode(raw_secret.encode("utf-8")).decode("utf-8")
    return pyotp.TOTP(b32_secret).now()


async def _get_lab_persona_token(username: str, use_cache: bool = True) -> str:
    now = time.time()
    cached = _lab_token_cache.get(username)
    if use_cache and cached and float(cached["expires_at"]) - 60 > now:
        return str(cached["token"])

    # If a fresh JWT (new jti) is needed and we already have a refresh_token, exchange it instantly
    if cached and cached.get("refresh_token"):
        try:
            refreshed = await refresh_keycloak_token(str(cached["refresh_token"]))
            _lab_token_cache[username] = {
                "token": refreshed["access_token"],
                "refresh_token": refreshed.get("refresh_token"),
                "expires_at": now + int(refreshed.get("expires_in", 1800)),
            }
            return refreshed["access_token"]
        except HTTPException:
            pass

    password, totp_secret = _lab_credentials_for(username)
    totp_code = generate_totp_for_keycloak_secret(totp_secret)
    try:
        auth_res = await authenticate_with_keycloak(username, password, totp_code)
    except HTTPException as exc:
        if exc.status_code == 401:
            # Handle Keycloak 30s single-use TOTP replay window cleanly if user just logged in
            wait_s = max(1, 31 - (int(time.time()) % 30))
            await asyncio.sleep(wait_s)
            totp_code = generate_totp_for_keycloak_secret(totp_secret)
            auth_res = await authenticate_with_keycloak(username, password, totp_code)
        else:
            raise

    _lab_token_cache[username] = {
        "token": auth_res["access_token"],
        "refresh_token": auth_res.get("refresh_token"),
        "expires_at": now + int(auth_res.get("expires_in", 1800)),
    }
    return auth_res["access_token"]


@router.post("/access-request")
async def run_lab_access_request(
    payload: LabAccessRequest,
    authorization: str | None = Header(default=None),
    current_user: dict = Depends(get_current_user),
):
    """
    Authenticated lab mechanism to test real PEP -> OPA -> PA -> Resource pipeline.
    Regular employees cannot impersonate other users.
    """
    if current_user["role"] == "employee" and payload.target_username != current_user["username"]:
        raise HTTPException(
            status_code=403,
            detail="Oddiy foydalanuvchi (Employee) boshqa foydalanuvchi nomidan so'rov yubora olmaydi",
        )

    headers: dict[str, str] = {
        "X-Device-Id": payload.device_id,
        "X-Lab-Operator": current_user["username"],
    }
    if payload.session_id:
        headers["X-Session-Id"] = payload.session_id

    if payload.target_username != "anonymous":
        if payload.target_username == current_user["username"] and authorization:
            headers["Authorization"] = authorization
        else:
            token = await _get_lab_persona_token(payload.target_username)
            headers["Authorization"] = f"Bearer {token}"

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"http://127.0.0.1:8000/api/v1/resources/{payload.resource}",
            headers=headers,
        )

    body = resp.json()
    body["tested_as_user"] = payload.target_username
    body["tested_device_id"] = payload.device_id
    body["requested_resource"] = payload.resource
    return body


@router.post("/continuous-demo/start")
async def start_continuous_demo(
    payload: ContinuousDemoStartRequest,
    authorization: str | None = Header(default=None),
    current_user: dict = Depends(get_current_user),
):
    """Start a real Employee session on DEV-EMP-001 for Continuous Evaluation demonstration."""
    if current_user["role"] == "employee" and current_user["username"] != "aziza.karimova":
        raise HTTPException(status_code=403, detail="Ruxsat etilmagan")

    if current_user["username"] == "aziza.karimova" and authorization and authorization.startswith("Bearer "):
        token = authorization.split(" ", 1)[1].strip()
    else:
        token = await _get_lab_persona_token("aziza.karimova", use_cache=False)

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"http://127.0.0.1:8000/api/v1/resources/{payload.resource}",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Device-Id": payload.device_id,
                "X-Lab-Operator": current_user["username"],
            },
        )
    data = resp.json()
    session_id = data.get("session_id")
    if resp.status_code != 200 or not session_id:
        raise HTTPException(
            status_code=resp.status_code,
            detail=data.get("reason", "Demo sessiyasini boshlash uchun qurilma Compliant va Low Risk bo'lishi kerak"),
        )

    demo_id = f"DEMO-{uuid.uuid4().hex[:8].upper()}"
    _continuous_demos[demo_id] = {
        "token": token,
        "session_id": session_id,
        "device_id": payload.device_id,
        "resource": payload.resource,
        "operator": current_user["username"],
    }
    return {
        "demo_id": demo_id,
        "session_id": session_id,
        "device_id": payload.device_id,
        "resource": payload.resource,
        "initial_response": data,
    }


@router.post("/continuous-demo/{demo_id}/tick")
async def tick_continuous_demo(
    demo_id: str,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    """Send a real periodic HTTP request through PEP using the active demo session."""
    demo = _continuous_demos.get(demo_id)
    if not demo:
        raise HTTPException(status_code=404, detail="Live demo sessiyasi topilmadi")

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            f"http://127.0.0.1:8000/api/v1/resources/{demo['resource']}",
            headers={
                "Authorization": f"Bearer {demo['token']}",
                "X-Device-Id": demo["device_id"],
                "X-Session-Id": demo["session_id"],
                "X-Lab-Operator": current_user["username"],
            },
        )
    data = resp.json()
    sess = db.query(UserSession).filter(UserSession.id == demo["session_id"]).first()
    if sess:
        data["revocation_latency_ms"] = sess.revocation_latency_ms
        data["block_latency_ms"] = sess.block_latency_ms
        data["session_status"] = sess.status
    return data
