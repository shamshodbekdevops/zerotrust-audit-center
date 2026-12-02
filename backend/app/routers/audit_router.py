import asyncio
import csv
import io
import json
import uuid
from datetime import datetime, timezone
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.config import get_settings
from app.database import SessionLocal, get_db
from app.events import emit_security_event, new_request_id, ws_manager
from app.models import AuditRun
from app.schemas import AuditCallbackEvent

router = APIRouter(prefix="/api/v1/audit", tags=["Independent Security Audit"])
settings = get_settings()


async def _trigger_audit_runner(audit_id: str, triggered_by: str):
    try:
        async with httpx.AsyncClient(timeout=90.0) as client:
            resp = await client.post(
                f"{settings.AUDIT_RUNNER_URL}/execute",
                json={"audit_id": audit_id, "triggered_by": triggered_by},
                headers={"X-Audit-Internal-Secret": settings.AUDIT_INTERNAL_SECRET},
            )
            resp.raise_for_status()
    except Exception as exc:
        db = SessionLocal()
        try:
            run = db.query(AuditRun).filter(AuditRun.id == audit_id).first()
            if run and run.status == "RUNNING":
                run.status = "ERROR"
                run.completed_at = datetime.now(timezone.utc)
                run.summary_json = json.dumps({"error": f"Audit Runner bilan aloqa xatosi: {type(exc).__name__}"})
                db.commit()
            await ws_manager.broadcast(
                {
                    "type": "audit_progress",
                    "audit_id": audit_id,
                    "event_kind": "error",
                    "payload": {"message": f"Audit Runner ishga tushmadi: {str(exc)}"},
                }
            )
        finally:
            db.close()


@router.post("/run")
async def start_audit(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("auditor", "admin")),
):
    now = datetime.now(timezone.utc)
    audit_id = f"AUD-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    run = AuditRun(
        id=audit_id,
        started_at=now,
        triggered_by=current_user["username"],
        overall_score=0.0,
        passed_count=0,
        failed_count=0,
        error_count=0,
        total_tests=9,
        status="RUNNING",
        results_json="[]",
        summary_json="{}",
    )
    db.add(run)
    db.commit()

    await emit_security_event(
        db,
        event_type="Audit Started",
        decision="INFO",
        reason=f"Mustaqil Zero Trust xavfsizlik auditi boshlandi ({audit_id})",
        http_status=200,
        request_id=new_request_id(),
        username=current_user["username"],
        role=current_user["role"],
        resource="audit-runner",
        details={"audit_id": audit_id},
    )

    asyncio.create_task(_trigger_audit_runner(audit_id, current_user["username"]))
    return {"audit_id": audit_id, "status": "RUNNING"}


@router.post("/internal/callback")
async def audit_callback(
    event: AuditCallbackEvent,
    x_audit_internal_secret: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    if x_audit_internal_secret != settings.AUDIT_INTERNAL_SECRET:
        raise HTTPException(status_code=403, detail="Noto'g'ri audit callback kaliti")

    run = db.query(AuditRun).filter(AuditRun.id == event.audit_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="AuditRun topilmadi")

    if event.event_kind == "test_progress":
        current_results = event.payload.get("results", [])
        run.results_json = json.dumps(current_results)
        db.commit()

    elif event.event_kind == "completed":
        results = event.payload.get("results", [])
        passed = sum(1 for r in results if r.get("status") == "PASS")
        failed = sum(1 for r in results if r.get("status") == "FAIL")
        errors = sum(1 for r in results if r.get("status") == "ERROR")
        total = len(results)
        executable = passed + failed
        score = round((passed / executable) * 100.0, 1) if executable > 0 else 0.0

        now = datetime.now(timezone.utc)
        started = run.started_at if run.started_at.tzinfo else run.started_at.replace(tzinfo=timezone.utc)
        duration_ms = round((now - started).total_seconds() * 1000.0, 2)

        run.completed_at = now
        run.duration_ms = event.payload.get("duration_ms", duration_ms)
        run.overall_score = score
        run.passed_count = passed
        run.failed_count = failed
        run.error_count = errors
        run.total_tests = total
        run.status = "COMPLETED"
        run.results_json = json.dumps(results)
        run.summary_json = json.dumps(event.payload.get("summary", {}))
        db.commit()

        await emit_security_event(
            db,
            event_type="Audit Completed",
            decision="ALLOW" if failed == 0 and errors == 0 else "DENY",
            reason=f"Audit yakunlandi ({run.id}): {passed}/{total} PASS, ball: {score}%",
            http_status=200,
            response_time_ms=run.duration_ms or 0.0,
            request_id=new_request_id(),
            username=run.triggered_by,
            role="auditor",
            resource="audit-runner",
            details={"audit_id": run.id, "score": score, "passed": passed, "failed": failed, "error": errors},
        )

    elif event.event_kind == "error":
        run.status = "ERROR"
        run.completed_at = datetime.now(timezone.utc)
        run.summary_json = json.dumps(event.payload)
        db.commit()

    await ws_manager.broadcast(
        {
            "type": "audit_progress",
            "audit_id": event.audit_id,
            "event_kind": event.event_kind,
            "payload": event.payload,
        }
    )
    return {"ok": True}


def _serialize_audit_run(run: AuditRun) -> dict:
    try:
        results = json.loads(run.results_json) if run.results_json else []
    except Exception:
        results = []
    try:
        summary = json.loads(run.summary_json) if run.summary_json else {}
    except Exception:
        summary = {}
    return {
        "id": run.id,
        "started_at": run.started_at.isoformat(),
        "completed_at": run.completed_at.isoformat() if run.completed_at else None,
        "duration_ms": run.duration_ms,
        "triggered_by": run.triggered_by,
        "overall_score": run.overall_score,
        "passed_count": run.passed_count,
        "failed_count": run.failed_count,
        "error_count": run.error_count,
        "total_tests": run.total_tests,
        "status": run.status,
        "results": results,
        "summary": summary,
    }


@router.get("/runs")
def list_audit_runs(db: Session = Depends(get_db)):
    runs = db.query(AuditRun).order_by(AuditRun.started_at.desc()).limit(50).all()
    return [_serialize_audit_run(r) for r in runs]


@router.get("/runs/{audit_id}")
def get_audit_run(audit_id: str, db: Session = Depends(get_db)):
    run = db.query(AuditRun).filter(AuditRun.id == audit_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Audit hisoboti topilmadi")
    return _serialize_audit_run(run)


@router.get("/runs/{audit_id}/export")
def export_audit_run(
    audit_id: str,
    format: str = Query(default="json", pattern="^(json|csv)$"),
    db: Session = Depends(get_db),
):
    run = db.query(AuditRun).filter(AuditRun.id == audit_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Audit hisoboti topilmadi")
    data = _serialize_audit_run(run)
    data["methodology_note"] = (
        "Ushbu audit natijalari amaliy Zero Trust mexanizmlariga (Keycloak JWT/TOTP, OPA Rego, "
        "Policy Administrator, PEP Gateway va Docker tarmoq izolyatsiyasi) yuborilgan real HTTP va "
        "tarmoq so'rovlari asosida olingan. Qurilma posture atributlari laboratoriya simulyatsiyasi hisoblanadi. "
        "Hisoblangan ball NIST tomonidan berilgan rasmiy sertifikat emas."
    )

    if format == "json":
        return Response(
            content=json.dumps(data, indent=2, ensure_ascii=False),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{audit_id}.json"'},
        )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Audit ID",
            "Test ID",
            "Test Nomi",
            "Zero Trust Tamoyili",
            "Holat",
            "HTTP Status",
            "Kutilgan Natija",
            "Haqiqiy Natija",
            "Javob Vaqti (ms)",
            "Policy Qarori",
            "Simulyatsiya Qatnashganmi",
            "Dalil (Evidence)",
            "Tavsiya (Remediation)",
        ]
    )
    for t in data["results"]:
        writer.writerow(
            [
                audit_id,
                t.get("test_id", ""),
                t.get("name", ""),
                t.get("zero_trust_principle", ""),
                t.get("status", ""),
                t.get("http_status", ""),
                t.get("expected_result", ""),
                t.get("actual_result", ""),
                t.get("response_time_ms", ""),
                t.get("policy_decision", ""),
                "Ha (Device Posture Simulation)" if t.get("uses_simulated_posture") else "Yo'q (Real Network/Auth)",
                t.get("evidence", ""),
                t.get("remediation", ""),
            ]
        )
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{audit_id}.csv"'},
    )
