from typing import Any, Optional
import httpx

from app.config import get_settings

settings = get_settings()


async def evaluate_policy(
    *,
    username: str,
    role: str,
    authenticated: bool,
    token_valid: bool,
    device_posture: dict[str, Any],
    resource: str,
    session_status: str = "ACTIVE",
    opa_url_override: Optional[str] = None,
) -> dict[str, Any]:
    """
    Query Open Policy Agent (OPA) Policy Engine.
    Enforces Fail-Closed: any OPA connectivity, timeout, or schema error results in DENY.
    """
    target_opa_url = (opa_url_override or settings.OPA_URL).rstrip("/")
    opa_endpoint = f"{target_opa_url}/v1/data/zerotrust/authz/decision"

    opa_input = {
        "authenticated": authenticated,
        "token_valid": token_valid,
        "user": {
            "username": username,
            "role": role,
        },
        "device": {
            "device_id": device_posture.get("device_id", "UNKNOWN"),
            "registration_status": device_posture.get("registration_status", "Unknown"),
            "compliance_status": device_posture.get("compliance_status", "Non-compliant"),
            "risk_level": device_posture.get("risk_level", "High Risk"),
            "antivirus_status": device_posture.get("antivirus_status", "Disabled"),
            "is_blocked": bool(device_posture.get("is_blocked", True)),
        },
        "resource": resource,
        "session_status": session_status,
    }

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.post(opa_endpoint, json={"input": opa_input})
            resp.raise_for_status()
            body = resp.json()
    except Exception as exc:
        # FAIL-CLOSED GUARANTEE
        return {
            "allow": False,
            "decision": "DENY",
            "reason": f"Fail-Closed: Policy Engine (OPA) bilan aloqa xatosi ({type(exc).__name__}) — kirish avtomatik rad etildi",
            "reasons": ["Policy Engine (OPA) unreachable - Fail-Closed enforced"],
            "policy_version": "fail-closed",
            "fail_closed": True,
            "evaluated_checks": {
                "authentication": authenticated and token_valid,
                "session_active": session_status == "ACTIVE",
                "device_registered": False,
                "device_not_blocked": False,
                "device_compliant": False,
                "antivirus_enabled": False,
                "device_risk_acceptable": False,
                "least_privilege_role": False,
                "opa_available": False,
            },
            "opa_input": opa_input,
        }

    result = body.get("result")
    if not isinstance(result, dict) or "allow" not in result:
        return {
            "allow": False,
            "decision": "DENY",
            "reason": "Fail-Closed: Policy Engine (OPA) noto'g'ri qaror formati qaytardi",
            "reasons": ["Invalid OPA response"],
            "policy_version": "fail-closed",
            "fail_closed": True,
            "evaluated_checks": {"opa_available": False},
            "opa_input": opa_input,
        }

    allow = bool(result.get("allow", False))
    checks = result.get("evaluated_checks", {})
    checks["opa_available"] = True
    return {
        "allow": allow,
        "decision": "ALLOW" if allow else "DENY",
        "reason": result.get("reason", "Default Deny"),
        "reasons": result.get("reasons", []),
        "policy_version": result.get("policy_version", "1.0.0"),
        "fail_closed": False,
        "evaluated_checks": checks,
        "opa_input": opa_input,
    }
