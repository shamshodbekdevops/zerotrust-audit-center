import hashlib
import hmac
import os
import time
from datetime import datetime, timezone
from fastapi import FastAPI, Header, HTTPException

app = FastAPI(title="ZeroTrust Protected Resource Service", version="1.0.0")

PEP_INTERNAL_SECRET = os.getenv("PEP_INTERNAL_SECRET")
if not PEP_INTERNAL_SECRET:
    raise RuntimeError(
        "Required environment variable PEP_INTERNAL_SECRET is missing; "
        "run keycloak/prepare_realm.py before starting the services."
    )


def verify_pep_signature(
    x_pep_user: str | None,
    x_pep_role: str | None,
    x_pep_resource: str | None,
    x_pep_timestamp: str | None,
    x_pep_signature: str | None,
    expected_resource: str,
):
    """Defense-in-depth: even inside internal Docker network, require signed PEP assertion."""
    if not all([x_pep_user, x_pep_role, x_pep_resource, x_pep_timestamp, x_pep_signature]):
        raise HTTPException(status_code=403, detail="Direct access denied: PEP Gateway assertion missing")
    if x_pep_resource != expected_resource:
        raise HTTPException(status_code=403, detail="Resource mismatch in PEP assertion")

    try:
        ts = int(x_pep_timestamp)
    except ValueError:
        raise HTTPException(status_code=403, detail="Invalid PEP timestamp")

    if abs(int(time.time()) - ts) > 30:
        raise HTTPException(status_code=403, detail="Expired PEP assertion")

    payload = f"{x_pep_user}:{x_pep_role}:{x_pep_resource}:{x_pep_timestamp}".encode()
    expected_sig = hmac.new(PEP_INTERNAL_SECRET.encode(), payload, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_sig, x_pep_signature):
        raise HTTPException(status_code=403, detail="Invalid PEP internal HMAC signature")


@app.get("/health")
def health():
    return {"status": "healthy", "service": "protected-resources", "network": "zt_internal"}


@app.get("/resources/employee-portal")
def employee_portal(
    x_pep_user: str | None = Header(default=None),
    x_pep_role: str | None = Header(default=None),
    x_pep_resource: str | None = Header(default=None),
    x_pep_timestamp: str | None = Header(default=None),
    x_pep_signature: str | None = Header(default=None),
):
    verify_pep_signature(x_pep_user, x_pep_role, x_pep_resource, x_pep_timestamp, x_pep_signature, "employee-portal")
    return {
        "resource": "employee-portal",
        "title": "Employee Portal — Korporativ Xodimlar Tizimi",
        "accessed_by": x_pep_user,
        "role": x_pep_role,
        "served_at": datetime.now(timezone.utc).isoformat(),
        "classification": "INTERNAL",
        "data": {
            "announcements": [
                {"id": "ANN-101", "title": "NIST SP 800-207 Zero Trust siyosati yangilandi", "date": "2026-11-28"},
                {"id": "ANN-102", "title": "Barcha qurilmalarda EDR va shifrlash majburiy", "date": "2026-11-30"},
            ],
            "assigned_tasks": [
                {"id": "TSK-41", "name": "Q4 Xavfsizlik treningini yakunlash", "status": "In Progress"},
                {"id": "TSK-42", "name": "TOTP MFA kalitini tekshirish", "status": "Completed"},
            ],
            "shift_status": "Faol ish vaqti",
        },
    }


@app.get("/resources/admin-portal")
def admin_portal(
    x_pep_user: str | None = Header(default=None),
    x_pep_role: str | None = Header(default=None),
    x_pep_resource: str | None = Header(default=None),
    x_pep_timestamp: str | None = Header(default=None),
    x_pep_signature: str | None = Header(default=None),
):
    verify_pep_signature(x_pep_user, x_pep_role, x_pep_resource, x_pep_timestamp, x_pep_signature, "admin-portal")
    return {
        "resource": "admin-portal",
        "title": "Admin Portal — Infratuzilma va Siyosat Boshqaruvi",
        "accessed_by": x_pep_user,
        "role": x_pep_role,
        "served_at": datetime.now(timezone.utc).isoformat(),
        "classification": "RESTRICTED",
        "data": {
            "policy_engine": {"engine": "Open Policy Agent", "mode": "Fail-Closed", "bundle": "zerotrust.authz v1.0.0"},
            "microsegmentation": {"internal_network": "zt_internal", "isolation": "Docker Internal Bridge"},
            "security_controls": [
                {"control": "Default Deny", "state": "Enforced"},
                {"control": "Continuous Session Re-evaluation", "state": "Active"},
                {"control": "Keycloak TOTP MFA", "state": "Required"},
            ],
        },
    }


@app.get("/resources/audit-logs")
def audit_logs(
    x_pep_user: str | None = Header(default=None),
    x_pep_role: str | None = Header(default=None),
    x_pep_resource: str | None = Header(default=None),
    x_pep_timestamp: str | None = Header(default=None),
    x_pep_signature: str | None = Header(default=None),
):
    verify_pep_signature(x_pep_user, x_pep_role, x_pep_resource, x_pep_timestamp, x_pep_signature, "audit-logs")
    return {
        "resource": "audit-logs",
        "title": "Audit Logs — Himoyalangan Xavfsizlik Dalillari Ombori",
        "accessed_by": x_pep_user,
        "role": x_pep_role,
        "served_at": datetime.now(timezone.utc).isoformat(),
        "classification": "CONFIDENTIAL_AUDIT",
        "data": {
            "evidence_vault_status": "Integrity Verified (HMAC-Protected PEP Channel)",
            "framework_reference": "NIST SP 800-207 Zero Trust Architecture",
            "retention_policy": "Immutable SQLite Audit Trail",
            "verified_trust_boundaries": [
                "Identity Provider (Keycloak OIDC + TOTP)",
                "Policy Engine (OPA Rego Default Deny)",
                "Policy Administrator (Dynamic Revocation)",
                "Microsegmentation (zt_internal isolation)",
            ],
        },
    }
