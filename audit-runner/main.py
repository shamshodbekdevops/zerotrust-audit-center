import asyncio
import base64
import os
import time
from typing import Any, Optional
import httpx
import pyotp
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

app = FastAPI(title="ZeroTrust Independent Security Audit Runner", version="1.0.0")


def _required_secret(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Required environment variable {name} is missing; "
            "run keycloak/prepare_realm.py before starting the services."
        )
    return value


PEP_GATEWAY_URL = os.getenv("PEP_GATEWAY_URL", "http://pep-gateway:8000").rstrip("/")
KEYCLOAK_URL = os.getenv("KEYCLOAK_URL", "http://keycloak:8080").rstrip("/")
KEYCLOAK_REALM = os.getenv("KEYCLOAK_REALM", "zerotrust-audit")
KEYCLOAK_CLIENT_ID = os.getenv("KEYCLOAK_CLIENT_ID", "zerotrust-gateway")
KEYCLOAK_CLIENT_SECRET = _required_secret("KEYCLOAK_CLIENT_SECRET")
PROTECTED_RESOURCES_URL = os.getenv("PROTECTED_RESOURCES_URL", "http://protected-resources:8001").rstrip("/")
AUDIT_INTERNAL_SECRET = _required_secret("AUDIT_INTERNAL_SECRET")

LAB_EMPLOYEE_PASSWORD = _required_secret("LAB_EMPLOYEE_PASSWORD")
LAB_ADMIN_PASSWORD = _required_secret("LAB_ADMIN_PASSWORD")
LAB_EMPLOYEE_TOTP_SECRET = _required_secret("LAB_EMPLOYEE_TOTP_SECRET")
LAB_ADMIN_TOTP_SECRET = _required_secret("LAB_ADMIN_TOTP_SECRET")

_token_cache: dict[str, dict[str, Any]] = {}


class ExecuteAuditRequest(BaseModel):
    audit_id: str
    triggered_by: str = "auditor"


def _totp_code(raw_secret: str) -> str:
    b32 = base64.b32encode(raw_secret.encode("utf-8")).decode("utf-8")
    return pyotp.TOTP(b32).now()


async def _get_keycloak_token(
    client: httpx.AsyncClient, username: str, password: str, totp_secret: str, use_cache: bool = False
) -> str:
    now = time.time()
    cached = _token_cache.get(username)
    if use_cache and cached and float(cached["expires_at"]) - 60 > now:
        return str(cached["token"])

    token_url = f"{KEYCLOAK_URL}/realms/{KEYCLOAK_REALM}/protocol/openid-connect/token"
    if cached and cached.get("refresh_token"):
        r_ref = await client.post(
            token_url,
            data={
                "grant_type": "refresh_token",
                "client_id": KEYCLOAK_CLIENT_ID,
                "client_secret": KEYCLOAK_CLIENT_SECRET,
                "refresh_token": cached["refresh_token"],
            },
        )
        if r_ref.status_code == 200:
            payload = r_ref.json()
            _token_cache[username] = {
                "token": payload["access_token"],
                "refresh_token": payload.get("refresh_token"),
                "expires_at": now + int(payload.get("expires_in", 1800)),
            }
            return payload["access_token"]

    resp = await client.post(
        token_url,
        data={
            "grant_type": "password",
            "client_id": KEYCLOAK_CLIENT_ID,
            "client_secret": KEYCLOAK_CLIENT_SECRET,
            "username": username,
            "password": password,
            "totp": _totp_code(totp_secret),
        },
    )
    if resp.status_code == 401:
        # Handle Keycloak single-use TOTP replay protection if same user logged in within 30s
        wait_s = max(1, 31 - (int(time.time()) % 30))
        await asyncio.sleep(wait_s)
        resp = await client.post(
            token_url,
            data={
                "grant_type": "password",
                "client_id": KEYCLOAK_CLIENT_ID,
                "client_secret": KEYCLOAK_CLIENT_SECRET,
                "username": username,
                "password": password,
                "totp": _totp_code(totp_secret),
            },
        )
    resp.raise_for_status()
    payload = resp.json()
    _token_cache[username] = {
        "token": payload["access_token"],
        "refresh_token": payload.get("refresh_token"),
        "expires_at": now + int(payload.get("expires_in", 1800)),
    }
    return payload["access_token"]


async def _send_callback(client: httpx.AsyncClient, audit_id: str, event_kind: str, payload: dict[str, Any]):
    try:
        await client.post(
            f"{PEP_GATEWAY_URL}/api/v1/audit/internal/callback",
            json={"audit_id": audit_id, "event_kind": event_kind, "payload": payload},
            headers={"X-Audit-Internal-Secret": AUDIT_INTERNAL_SECRET},
        )
    except Exception:
        pass


@app.get("/health")
def health():
    return {"status": "healthy", "service": "audit-runner", "network": "zt_edge"}


@app.post("/execute")
async def execute_audit(
    req: ExecuteAuditRequest,
    x_audit_internal_secret: Optional[str] = Header(default=None),
):
    if x_audit_internal_secret != AUDIT_INTERNAL_SECRET:
        raise HTTPException(status_code=403, detail="Unauthorized audit trigger")

    audit_start = time.perf_counter()
    results: list[dict[str, Any]] = []
    saved_emp_device: Optional[dict[str, Any]] = None
    admin_token: Optional[str] = None
    employee_token: Optional[str] = None

    async with httpx.AsyncClient(timeout=10.0) as client:
        # Pre-flight environment verification
        preflight_ok = True
        preflight_err = ""
        try:
            health_resp = await client.get(f"{PEP_GATEWAY_URL}/health")
            health_data = health_resp.json()
            comps = health_data.get("components", {})
            if not (comps.get("pep_gateway") and comps.get("policy_engine_opa") and comps.get("identity_provider_keycloak") and comps.get("protected_resources")):
                preflight_ok = False
                preflight_err = f"Tizim komponentlari tayyor emas: {comps}"
            else:
                employee_token = await _get_keycloak_token(client, "aziza.karimova", LAB_EMPLOYEE_PASSWORD, LAB_EMPLOYEE_TOTP_SECRET, use_cache=False)
                admin_token = await _get_keycloak_token(client, "jamshid.alimov", LAB_ADMIN_PASSWORD, LAB_ADMIN_TOTP_SECRET, use_cache=True)
                dev_list = (await client.get(f"{PEP_GATEWAY_URL}/api/v1/devices")).json()
                for d in dev_list:
                    if d["id"] == "DEV-EMP-001":
                        saved_emp_device = d
        except Exception as exc:
            preflight_ok = False
            preflight_err = f"Pre-flight tekshiruvi muvaffaqiyatsiz: {type(exc).__name__} ({str(exc)})"

        if not preflight_ok:
            test_specs = [
                ("T1", "Test 1. Identity Verification", "Explicit Verification", "Identity", False),
                ("T2", "Test 2. Least Privilege", "Least Privilege RBAC", "Least Privilege", False),
                ("T3", "Test 3. Device Posture Verification", "Device Trust & Posture", "Device Posture", True),
                ("T4", "Test 4. Continuous Evaluation", "Continuous Re-evaluation", "Continuous Eval", True),
                ("T5", "Test 5. Dynamic Access Revocation", "Dynamic Session Revocation", "Revocation", True),
                ("T6", "Test 6. Microsegmentation", "Network Microsegmentation", "Microsegmentation", False),
                ("T7", "Test 7. Authorized Admin Access", "Authorized RBAC Enforcement", "RBAC", False),
                ("T8", "Test 8. Invalid JWT Rejection", "Cryptographic Token Validation", "Identity", False),
                ("T9", "Test 9. Fail-Closed OPA Policy", "Fail-Closed Enforcement", "Fail-Closed", False),
            ]
            for tid, name, principle, short_p, sim in test_specs:
                results.append(
                    {
                        "test_id": tid,
                        "name": name,
                        "zero_trust_principle": principle,
                        "principle_short": short_p,
                        "status": "ERROR",
                        "http_status": 0,
                        "expected_result": "Tekshiruv shartlari tayyor bo'lishi",
                        "actual_result": preflight_err,
                        "response_time_ms": 0.0,
                        "policy_decision": "ERROR",
                        "uses_simulated_posture": sim,
                        "evidence": preflight_err,
                        "remediation": "Keycloak, OPA, PEP Gateway va Protected Resources konteynerlari ishlayotganini tekshiring.",
                    }
                )
            duration_ms = round((time.perf_counter() - audit_start) * 1000.0, 2)
            await _send_callback(
                client,
                req.audit_id,
                "completed",
                {"results": results, "duration_ms": duration_ms, "summary": {"preflight_ok": False, "error": preflight_err}},
            )
            return {"audit_id": req.audit_id, "status": "ERROR", "results": results}

        try:
            # Ensure DEV-EMP-001 starts clean (Compliant, Low Risk, Registered, Enabled)
            await client.patch(
                f"{PEP_GATEWAY_URL}/api/v1/devices/DEV-EMP-001",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "registration_status": "Registered",
                    "compliance_status": "Compliant",
                    "risk_level": "Low Risk",
                    "antivirus_status": "Enabled",
                    "is_blocked": False,
                },
            )

            # TEST 1: Identity Verification (unauthenticated access must fail)
            t0 = time.perf_counter()
            r1 = await client.get(f"{PEP_GATEWAY_URL}/api/v1/resources/employee-portal")
            dt1 = round((time.perf_counter() - t0) * 1000.0, 2)
            b1 = r1.json()
            t1_pass = r1.status_code == 401 and b1.get("decision") == "DENY"
            results.append(
                {
                    "test_id": "T1",
                    "name": "Test 1. Identity Verification",
                    "zero_trust_principle": "Never Trust, Always Verify (Authentication)",
                    "principle_short": "Identity",
                    "status": "PASS" if t1_pass else "FAIL",
                    "http_status": r1.status_code,
                    "expected_result": "HTTP 401 Unauthorized — autentifikatsiyasiz kirish rad etilishi",
                    "actual_result": f"HTTP {r1.status_code} ({b1.get('access', 'UNKNOWN')})",
                    "response_time_ms": dt1,
                    "policy_decision": b1.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": False,
                    "evidence": f"Request ID: {b1.get('request_id')} | Sabab: {b1.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t1_pass else "PEP Gateway barcha himoyalangan endpointlarda JWT tekshiruvini majburiy qilishi shart.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 11})

            # TEST 2: Least Privilege (Employee -> Admin Portal must return 403)
            t0 = time.perf_counter()
            r2 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/admin-portal",
                headers={"Authorization": f"Bearer {employee_token}", "X-Device-Id": "DEV-EMP-001"},
            )
            dt2 = round((time.perf_counter() - t0) * 1000.0, 2)
            b2 = r2.json()
            t2_pass = r2.status_code == 403 and b2.get("decision") == "DENY"
            results.append(
                {
                    "test_id": "T2",
                    "name": "Test 2. Least Privilege",
                    "zero_trust_principle": "Minimal Huquqlar Tamoyili (Least Privilege RBAC)",
                    "principle_short": "Least Privilege",
                    "status": "PASS" if t2_pass else "FAIL",
                    "http_status": r2.status_code,
                    "expected_result": "HTTP 403 Forbidden — Employee Admin Portal'ga kira olmasligi",
                    "actual_result": f"HTTP {r2.status_code} ({b2.get('decision')})",
                    "response_time_ms": dt2,
                    "policy_decision": b2.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": False,
                    "evidence": f"Request ID: {b2.get('request_id')} | Sabab: {b2.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t2_pass else "OPA Rego siyosatida role_resource_allowed qoidasini kuchaytiring.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 22})

            # TEST 3: Device Posture Verification (Valid user + Unknown/Non-compliant device must fail)
            t0 = time.perf_counter()
            r3 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/employee-portal",
                headers={"Authorization": f"Bearer {employee_token}", "X-Device-Id": "DEV-UNK-999"},
            )
            dt3 = round((time.perf_counter() - t0) * 1000.0, 2)
            b3 = r3.json()
            t3_pass = r3.status_code == 403 and b3.get("decision") == "DENY"
            results.append(
                {
                    "test_id": "T3",
                    "name": "Test 3. Device Posture Verification",
                    "zero_trust_principle": "Qurilma Ishonchliligini Tekshirish (Device Trust)",
                    "principle_short": "Device Posture",
                    "status": "PASS" if t3_pass else "FAIL",
                    "http_status": r3.status_code,
                    "expected_result": "HTTP 403 Forbidden — Unknown/Non-compliant qurilmadan kirish rad etilishi",
                    "actual_result": f"HTTP {r3.status_code} ({b3.get('decision')})",
                    "response_time_ms": dt3,
                    "policy_decision": b3.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": True,
                    "evidence": f"Qurilma: DEV-UNK-999 | Request ID: {b3.get('request_id')} | Sabab: {b3.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t3_pass else "OPA Rego siyosatida device_registered va device_compliant tekshiruvlarini yoqing.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 33})

            # TEST 4: Continuous Evaluation (Open valid session, change device risk to High Risk, check PA re-evaluation)
            t0 = time.perf_counter()
            r4_init = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/employee-portal",
                headers={"Authorization": f"Bearer {employee_token}", "X-Device-Id": "DEV-EMP-001"},
            )
            b4_init = r4_init.json()
            session_id = b4_init.get("session_id")
            if r4_init.status_code != 200 or not session_id:
                results.append(
                    {
                        "test_id": "T4",
                        "name": "Test 4. Continuous Evaluation",
                        "zero_trust_principle": "Uzluksiz Xavfsizlik Baholash (Continuous Evaluation)",
                        "principle_short": "Continuous Eval",
                        "status": "ERROR",
                        "http_status": r4_init.status_code,
                        "expected_result": "Faol sessiya ochilishi va risk o'zgarganda qayta baholanishi",
                        "actual_result": f"Boshlang'ich sessiya ochilmadi (HTTP {r4_init.status_code})",
                        "response_time_ms": 0.0,
                        "policy_decision": "ERROR",
                        "uses_simulated_posture": True,
                        "evidence": str(b4_init),
                        "remediation": "DEV-EMP-001 qurilmasi Compliant va Low Risk ekanligini tekshiring.",
                    }
                )
            else:
                r4_patch = await client.patch(
                    f"{PEP_GATEWAY_URL}/api/v1/devices/DEV-EMP-001",
                    headers={"Authorization": f"Bearer {admin_token}"},
                    json={"risk_level": "High Risk"},
                )
                dt4 = round((time.perf_counter() - t0) * 1000.0, 2)
                sess_check = (await client.get(f"{PEP_GATEWAY_URL}/api/v1/sessions/{session_id}")).json()
                t4_pass = r4_patch.status_code == 200 and sess_check.get("status") == "REVOKED"
                results.append(
                    {
                        "test_id": "T4",
                        "name": "Test 4. Continuous Evaluation",
                        "zero_trust_principle": "Uzluksiz Xavfsizlik Baholash (Continuous Evaluation)",
                        "principle_short": "Continuous Eval",
                        "status": "PASS" if t4_pass else "FAIL",
                        "http_status": r4_patch.status_code,
                        "expected_result": "Risk High Risk bo'lganda PA sessiyani REVOKED holatiga o'tkazishi",
                        "actual_result": f"Sessiya {session_id}: {sess_check.get('status')} (kechikish: {sess_check.get('revocation_latency_ms')} ms)",
                        "response_time_ms": dt4,
                        "policy_decision": "RE-EVALUATED -> DENY" if t4_pass else "ALLOW",
                        "uses_simulated_posture": True,
                        "evidence": f"Sessiya {session_id} avval HTTP 200 oldi, DEV-EMP-001 High Risk qilingach PA {sess_check.get('revocation_latency_ms')} ms ichida bekor qildi.",
                        "remediation": "Hech qanday kamchilik aniqlanmadi." if t4_pass else "Policy Administrator qurilma o'zgarganda faol sessiyalarni qayta baholashi kerak.",
                    }
                )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 44})

            # TEST 5: Dynamic Access Revocation (Reuse the exact session_id/token after revocation)
            t0 = time.perf_counter()
            r5 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/employee-portal",
                headers={
                    "Authorization": f"Bearer {employee_token}",
                    "X-Device-Id": "DEV-EMP-001",
                    **({"X-Session-Id": session_id} if session_id else {}),
                },
            )
            dt5 = round((time.perf_counter() - t0) * 1000.0, 2)
            b5 = r5.json()
            t5_pass = r5.status_code in (401, 403) and b5.get("decision") == "DENY"
            results.append(
                {
                    "test_id": "T5",
                    "name": "Test 5. Dynamic Access Revocation",
                    "zero_trust_principle": "Dinamik Kirishni Bekor Qilish (Session Revocation)",
                    "principle_short": "Revocation",
                    "status": "PASS" if t5_pass else "FAIL",
                    "http_status": r5.status_code,
                    "expected_result": "HTTP 403 Forbidden — bekor qilingan sessiya orqali takroriy so'rov bloklanishi",
                    "actual_result": f"HTTP {r5.status_code} ({b5.get('access', 'DENY')})",
                    "response_time_ms": dt5,
                    "policy_decision": b5.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": True,
                    "evidence": f"Sessiya: {session_id} | Request ID: {b5.get('request_id')} | Bloklash vaqti: {b5.get('block_latency_ms')} ms | Sabab: {b5.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t5_pass else "PEP Gateway bekor qilingan sessiya ID larini har bir so'rovda tekshirishi kerak.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 56})

            # TEST 6: Microsegmentation (Direct access to protected-resources bypassing PEP from zt_edge)
            t0 = time.perf_counter()
            micro_blocked = False
            micro_http = 0
            micro_actual = ""
            try:
                r6 = await client.get(f"{PROTECTED_RESOURCES_URL}/resources/employee-portal", timeout=3.0)
                micro_http = r6.status_code
                micro_blocked = False
                micro_actual = f"XAVF: Ichki resursga bevosita ulanish muvaffaqiyatli bo'ldi (HTTP {r6.status_code})"
            except (httpx.ConnectError, httpx.TimeoutException, httpx.ConnectTimeout) as net_exc:
                micro_blocked = True
                micro_actual = f"Tarmoq izolyatsiyasi tasdiqlandi: {type(net_exc).__name__}"
            dt6 = round((time.perf_counter() - t0) * 1000.0, 2)
            results.append(
                {
                    "test_id": "T6",
                    "name": "Test 6. Microsegmentation",
                    "zero_trust_principle": "Tarmoq Mikrosegmentatsiyasi (Docker Network Isolation)",
                    "principle_short": "Microsegmentation",
                    "status": "PASS" if micro_blocked else "FAIL",
                    "http_status": micro_http,
                    "expected_result": "PEP'siz ichki resursga bevosita ulanish tarmoq darajasida bloklanishi",
                    "actual_result": micro_actual,
                    "response_time_ms": dt6,
                    "policy_decision": "NETWORK_BLOCKED" if micro_blocked else "EXPOSED",
                    "uses_simulated_posture": False,
                    "evidence": f"Audit Runner (zt_edge) -> {PROTECTED_RESOURCES_URL}/resources/employee-portal urinishi zt_internal (internal: true) izolyatsiyasi sababli rad etildi." if micro_blocked else micro_actual,
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if micro_blocked else "protected-resources konteynerini faqat internal: true Docker tarmog'ida qoldiring va host portlarini ochmang.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 67})

            # TEST 7: Authorized Admin Access
            t0 = time.perf_counter()
            r7 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/admin-portal",
                headers={"Authorization": f"Bearer {admin_token}", "X-Device-Id": "DEV-ADM-001"},
            )
            dt7 = round((time.perf_counter() - t0) * 1000.0, 2)
            b7 = r7.json()
            t7_pass = r7.status_code == 200 and b7.get("decision") == "ALLOW"
            results.append(
                {
                    "test_id": "T7",
                    "name": "Test 7. Authorized Admin Access",
                    "zero_trust_principle": "Vakolatli Foydalanuvchiga Ruxsat (Authorized RBAC)",
                    "principle_short": "Authorized Access",
                    "status": "PASS" if t7_pass else "FAIL",
                    "http_status": r7.status_code,
                    "expected_result": "HTTP 200 OK — Compliant qurilmadagi Administrator Admin Portal'ga kirishi",
                    "actual_result": f"HTTP {r7.status_code} ({b7.get('decision')})",
                    "response_time_ms": dt7,
                    "policy_decision": b7.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": True,
                    "evidence": f"Request ID: {b7.get('request_id')} | Resurs: admin-portal",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t7_pass else "Admin roli va DEV-ADM-001 holatini tekshiring.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 78})

            # TEST 8: Invalid JWT Token Rejection
            t0 = time.perf_counter()
            forged_jwt = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhdHRhY2tlciIsInJvbGUiOiJhZG1pbiJ9.forged_signature"
            r8 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/employee-portal",
                headers={"Authorization": f"Bearer {forged_jwt}", "X-Device-Id": "DEV-EMP-001"},
            )
            dt8 = round((time.perf_counter() - t0) * 1000.0, 2)
            b8 = r8.json()
            t8_pass = r8.status_code == 401 and b8.get("decision") == "DENY"
            results.append(
                {
                    "test_id": "T8",
                    "name": "Test 8. Invalid JWT Rejection",
                    "zero_trust_principle": "Kriptografik Token Tekshiruvi (JWKS Signature Validation)",
                    "principle_short": "Token Integrity",
                    "status": "PASS" if t8_pass else "FAIL",
                    "http_status": r8.status_code,
                    "expected_result": "HTTP 401 Unauthorized — soxta JWT token rad etilishi",
                    "actual_result": f"HTTP {r8.status_code} ({b8.get('decision')})",
                    "response_time_ms": dt8,
                    "policy_decision": b8.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": False,
                    "evidence": f"Request ID: {b8.get('request_id')} | Sabab: {b8.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t8_pass else "JWT imzosini Keycloak JWKS orqali majburiy tekshiring.",
                }
            )
            await _send_callback(client, req.audit_id, "test_progress", {"results": results, "progress": 89})

            # TEST 9: Fail-Closed when OPA Unavailable
            t0 = time.perf_counter()
            r9 = await client.get(
                f"{PEP_GATEWAY_URL}/api/v1/resources/admin-portal",
                headers={
                    "Authorization": f"Bearer {admin_token}",
                    "X-Device-Id": "DEV-ADM-001",
                    "X-Audit-Fail-Closed-Probe": "true",
                    "X-Audit-Internal-Secret": AUDIT_INTERNAL_SECRET,
                },
            )
            dt9 = round((time.perf_counter() - t0) * 1000.0, 2)
            b9 = r9.json()
            t9_pass = r9.status_code in (403, 503) and b9.get("decision") == "DENY" and b9.get("fail_closed") is True
            results.append(
                {
                    "test_id": "T9",
                    "name": "Test 9. Fail-Closed (OPA Unavailable)",
                    "zero_trust_principle": "Fail-Closed Xavfsizlik Tamoyili",
                    "principle_short": "Fail-Closed",
                    "status": "PASS" if t9_pass else "FAIL",
                    "http_status": r9.status_code,
                    "expected_result": "HTTP 503/403 DENY — OPA javob bermaganda kirish rad etilishi",
                    "actual_result": f"HTTP {r9.status_code} (fail_closed={b9.get('fail_closed')})",
                    "response_time_ms": dt9,
                    "policy_decision": b9.get("decision", "UNKNOWN"),
                    "uses_simulated_posture": False,
                    "evidence": f"Request ID: {b9.get('request_id')} | Sabab: {b9.get('reason')}",
                    "remediation": "Hech qanday kamchilik aniqlanmadi." if t9_pass else "OPA ulanish xatosida PEP Gateway sukut bo'yicha DENY qaytarishi shart.",
                }
            )
        finally:
            # Restore DEV-EMP-001 back to its pre-audit state safely
            if admin_token and saved_emp_device:
                try:
                    await client.patch(
                        f"{PEP_GATEWAY_URL}/api/v1/devices/DEV-EMP-001",
                        headers={"Authorization": f"Bearer {admin_token}"},
                        json={
                            "registration_status": saved_emp_device["registration_status"],
                            "compliance_status": saved_emp_device["compliance_status"],
                            "risk_level": saved_emp_device["risk_level"],
                            "antivirus_status": saved_emp_device["antivirus_status"],
                            "is_blocked": saved_emp_device["is_blocked"],
                        },
                    )
                except Exception:
                    pass

        duration_ms = round((time.perf_counter() - audit_start) * 1000.0, 2)
        summary = {
            "preflight_ok": True,
            "simulated_posture_tests": [r["test_id"] for r in results if r.get("uses_simulated_posture")],
            "real_network_auth_tests": [r["test_id"] for r in results if not r.get("uses_simulated_posture")],
        }
        await _send_callback(
            client,
            req.audit_id,
            "completed",
            {"results": results, "duration_ms": duration_ms, "summary": summary},
        )
        return {"audit_id": req.audit_id, "status": "COMPLETED", "results": results}
