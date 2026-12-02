import json
from collections import defaultdict
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditRun, Device, SecurityEvent, UserSession

router = APIRouter(prefix="/api/v1/dashboard", tags=["Dashboard"])


@router.get("/overview")
def get_overview(db: Session = Depends(get_db)):
    devices = db.query(Device).all()
    sessions = db.query(UserSession).all()
    events = db.query(SecurityEvent).order_by(SecurityEvent.timestamp.asc()).all()
    latest_audit = (
        db.query(AuditRun)
        .filter(AuditRun.status == "COMPLETED")
        .order_by(AuditRun.started_at.desc())
        .first()
    )

    active_sessions = sum(1 for s in sessions if s.status == "ACTIVE")
    revoked_sessions = sum(1 for s in sessions if s.status == "REVOKED")
    registered_devices = sum(1 for d in devices if d.registration_status == "Registered")
    high_risk_devices = sum(1 for d in devices if d.risk_level == "High Risk")

    access_events = [
        e for e in events if e.event_type in ("Access Allowed", "Access Denied", "Authentication Failed")
    ]
    total_requests = len(access_events)
    allowed_requests = sum(1 for e in access_events if e.event_type == "Access Allowed")
    denied_requests = sum(1 for e in access_events if e.event_type in ("Access Denied", "Authentication Failed"))

    # 1. Access Traffic (grouped by HH:MM)
    buckets: dict[str, dict[str, int]] = defaultdict(lambda: {"allowed": 0, "denied": 0})
    for ev in access_events[-120:]:
        label = ev.timestamp.strftime("%H:%M")
        if ev.event_type == "Access Allowed":
            buckets[label]["allowed"] += 1
        else:
            buckets[label]["denied"] += 1
    access_traffic = [
        {"time": k, "allowed": v["allowed"], "denied": v["denied"]}
        for k, v in buckets.items()
    ]

    # 2. ALLOW vs DENY
    allow_vs_deny = []
    if allowed_requests > 0 or denied_requests > 0:
        allow_vs_deny = [
            {"name": "ALLOW", "value": allowed_requests},
            {"name": "DENY", "value": denied_requests},
        ]

    # 3. Device Risk Distribution
    risk_counts = {"Low Risk": 0, "Medium Risk": 0, "High Risk": 0}
    for d in devices:
        risk_counts[d.risk_level] = risk_counts.get(d.risk_level, 0) + 1
    device_risk_distribution = [
        {"risk": "Low Risk", "count": risk_counts["Low Risk"]},
        {"risk": "Medium Risk", "count": risk_counts["Medium Risk"]},
        {"risk": "High Risk", "count": risk_counts["High Risk"]},
    ]

    # 4 & 5. Audit Results & Zero Trust Controls Radar (only from real AuditRun)
    audit_results = None
    zero_trust_controls = []
    security_audit_score = None

    if latest_audit:
        security_audit_score = round(latest_audit.overall_score, 1)
        audit_results = {
            "audit_id": latest_audit.id,
            "score": security_audit_score,
            "passed": latest_audit.passed_count,
            "failed": latest_audit.failed_count,
            "error": latest_audit.error_count,
            "total": latest_audit.total_tests,
            "completed_at": latest_audit.completed_at.isoformat() if latest_audit.completed_at else None,
        }
        try:
            tests = json.loads(latest_audit.results_json)
            pillar_map: dict[str, list[float]] = defaultdict(list)
            for t in tests:
                pillar = t.get("principle_short") or t.get("zero_trust_principle", "Control")
                val = 100.0 if t.get("status") == "PASS" else 0.0
                pillar_map[pillar].append(val)
            zero_trust_controls = [
                {"control": p, "score": round(sum(vals) / len(vals), 1), "fullMark": 100}
                for p, vals in pillar_map.items()
            ]
        except Exception:
            zero_trust_controls = []

    # 6. Recent Security Events Timeline
    timeline = []
    for r in reversed(events[-12:]):
        timeline.append(
            {
                "id": r.id,
                "request_id": r.request_id,
                "timestamp": r.timestamp.isoformat(),
                "event_type": r.event_type,
                "username": r.username,
                "device_id": r.device_id,
                "resource": r.resource,
                "decision": r.decision,
                "reason": r.reason,
                "http_status": r.http_status,
            }
        )

    return {
        "kpis": {
            "security_audit_score": security_audit_score,
            "active_sessions": active_sessions,
            "total_requests": total_requests,
            "allowed_requests": allowed_requests,
            "denied_requests": denied_requests,
            "revoked_sessions": revoked_sessions,
            "registered_devices": registered_devices,
            "high_risk_devices": high_risk_devices,
        },
        "charts": {
            "access_traffic": access_traffic,
            "allow_vs_deny": allow_vs_deny,
            "device_risk_distribution": device_risk_distribution,
            "audit_results": audit_results,
            "zero_trust_controls": zero_trust_controls,
            "security_events_timeline": timeline,
        },
    }
