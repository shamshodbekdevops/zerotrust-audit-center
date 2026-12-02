import json
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SecurityEvent

router = APIRouter(prefix="/api/v1/events", tags=["Live Security Monitoring"])


@router.get("")
def list_events(
    event_type: Optional[str] = Query(default=None),
    decision: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    q = db.query(SecurityEvent)
    if event_type and event_type != "ALL":
        q = q.filter(SecurityEvent.event_type == event_type)
    if decision and decision != "ALL":
        q = q.filter(SecurityEvent.decision == decision)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(
            (SecurityEvent.request_id.ilike(term))
            | (SecurityEvent.username.ilike(term))
            | (SecurityEvent.device_id.ilike(term))
            | (SecurityEvent.resource.ilike(term))
            | (SecurityEvent.reason.ilike(term))
        )

    rows = q.order_by(SecurityEvent.id.desc()).limit(limit).all()
    items = []
    for r in rows:
        try:
            details = json.loads(r.details_json) if r.details_json else {}
        except Exception:
            details = {}
        items.append(
            {
                "id": r.id,
                "request_id": r.request_id,
                "timestamp": r.timestamp.isoformat(),
                "event_type": r.event_type,
                "username": r.username,
                "role": r.role,
                "device_id": r.device_id,
                "resource": r.resource,
                "decision": r.decision,
                "reason": r.reason,
                "http_status": r.http_status,
                "response_time_ms": r.response_time_ms,
                "details": details,
            }
        )
    return items
