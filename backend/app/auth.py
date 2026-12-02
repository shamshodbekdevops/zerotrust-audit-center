import hashlib
from typing import Optional
import httpx
import jwt
from fastapi import Depends, Header, HTTPException, status

from app.config import get_settings

settings = get_settings()

_jwks_cache: dict[str, dict] = {}


async def _fetch_jwks(force_refresh: bool = False) -> dict[str, dict]:
    global _jwks_cache
    if _jwks_cache and not force_refresh:
        return _jwks_cache

    async with httpx.AsyncClient(timeout=8.0) as client:
        resp = await client.get(settings.keycloak_jwks_url)
        resp.raise_for_status()
        jwks = resp.json()

    keys_by_kid: dict[str, dict] = {}
    for key_dict in jwks.get("keys", []):
        kid = key_dict.get("kid")
        if kid:
            keys_by_kid[kid] = key_dict
    _jwks_cache = keys_by_kid
    return _jwks_cache


async def verify_keycloak_jwt(token: str) -> dict:
    """Validate RS256 JWT issued by Keycloak using JWKS public keys."""
    if not token or len(token) < 20:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="JWT token taqdim etilmagan yoki noto'g'ri formatda",
        )

    try:
        unverified_header = jwt.get_unverified_header(token)
        kid = unverified_header.get("kid")
        if not kid:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="JWT headerida 'kid' topilmadi")

        keys = await _fetch_jwks(force_refresh=False)
        jwk_data = keys.get(kid)
        if not jwk_data:
            keys = await _fetch_jwks(force_refresh=True)
            jwk_data = keys.get(kid)
        if not jwk_data:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Keycloak JWKS kaliti topilmadi")

        public_key = jwt.algorithms.RSAAlgorithm.from_jwk(jwk_data)
        payload = jwt.decode(
            token,
            public_key,
            algorithms=["RS256"],
            options={"verify_aud": False, "verify_exp": True},
        )
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="JWT token muddati tugagan")
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Yaroqsiz JWT token: {str(exc)}")
    except httpx.HTTPError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Identity Provider (Keycloak JWKS) bilan aloqa uzildi",
        )

    iss = payload.get("iss", "")
    if not iss.endswith(f"/realms/{settings.KEYCLOAK_REALM}"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="JWT issuer mos emas")

    roles = payload.get("realm_access", {}).get("roles", []) or []
    role = "employee"
    for candidate in ("admin", "auditor", "employee"):
        if candidate in roles:
            role = candidate
            break

    username = payload.get("preferred_username") or payload.get("sub") or ""
    if not username:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token ichida foydalanuvchi nomi topilmadi")

    jti_raw = payload.get("jti") or hashlib.sha256(token.encode()).hexdigest()
    token_ref = f"jti:{str(jti_raw)[:12]}"

    return {
        "username": username,
        "role": role,
        "roles": roles,
        "full_name": payload.get("name") or f"{payload.get('given_name', '')} {payload.get('family_name', '')}".strip() or username,
        "email": payload.get("email") or f"{username}@zt-audit.uz",
        "exp": payload.get("exp"),
        "token_ref": token_ref,
    }


async def authenticate_with_keycloak(username: str, password: str, totp: Optional[str] = None) -> dict:
    """Authenticate user credentials + optional TOTP MFA directly against Keycloak OIDC token endpoint."""
    form_data = {
        "grant_type": "password",
        "client_id": settings.KEYCLOAK_CLIENT_ID,
        "client_secret": settings.KEYCLOAK_CLIENT_SECRET,
        "username": username,
        "password": password,
    }
    if totp and totp.strip():
        form_data["totp"] = totp.strip()

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(settings.keycloak_token_url, data=form_data)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Keycloak Identity Provider ishlamayapti: {type(exc).__name__}",
        )

    if resp.status_code != 200:
        err_desc = "Autentifikatsiya rad etildi"
        try:
            body = resp.json()
            err = body.get("error_description") or body.get("error") or err_desc
            if "Invalid user credentials" in err or "Account disabled" in err:
                err_desc = "Login, parol yoki TOTP MFA kodi noto'g'ri"
            else:
                err_desc = err
        except Exception:
            pass
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=err_desc)

    token_payload = resp.json()
    access_token = token_payload["access_token"]
    user_claims = await verify_keycloak_jwt(access_token)
    return {
        "access_token": access_token,
        "refresh_token": token_payload.get("refresh_token"),
        "expires_in": token_payload.get("expires_in", 1800),
        "claims": user_claims,
    }


async def refresh_keycloak_token(refresh_token: str) -> dict:
    """Issue a fresh Keycloak JWT (with a new jti) using a valid refresh_token."""
    form_data = {
        "grant_type": "refresh_token",
        "client_id": settings.KEYCLOAK_CLIENT_ID,
        "client_secret": settings.KEYCLOAK_CLIENT_SECRET,
        "refresh_token": refresh_token,
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(settings.keycloak_token_url, data=form_data)
    if resp.status_code != 200:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token yaroqsiz")
    token_payload = resp.json()
    access_token = token_payload["access_token"]
    user_claims = await verify_keycloak_jwt(access_token)
    return {
        "access_token": access_token,
        "refresh_token": token_payload.get("refresh_token"),
        "expires_in": token_payload.get("expires_in", 1800),
        "claims": user_claims,
    }


async def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization Bearer token talab qilinadi",
        )
    token = authorization.split(" ", 1)[1].strip()
    return await verify_keycloak_jwt(token)


def require_roles(*allowed_roles: str):
    async def _dependency(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Least Privilege: ushbu amal faqat {', '.join(allowed_roles)} rollari uchun",
            )
        return user

    return _dependency
