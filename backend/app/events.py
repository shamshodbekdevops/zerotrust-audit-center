import json
import uuid
from datetime import datetime, timezone
from typing import Any, Optional
from fastapi import WebSocket
from sqlalchemy.orm import Session

from app.models import SecurityEvent


class WebSocketManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict[str, Any]):
        stale: list[WebSocket] = []
        payload = json.dumps(message, default=str)
        for conn in list(self.active_connections):
            try:
                await conn.send_text(payload)
            except Exception:
                stale.append(conn)
        for conn in stale:
            self.disconnect(conn)


ws_manager = WebSocketManager()


def new_request_id() -> str:
    return f"REQ-{uuid.uuid4().hex[:8].upper()}"


async def emit_security_event(
    db: Session,
    *,
    event_type: str,
    decision: str,
    reason: str,
    http_status: int = 200,
    response_time_ms: float = 0.0,
    request_id: Optional[str] = None,
    username: Optional[str] = None,
    role: Optional[str] = None,
    device_id: Optional[str] = None,
    resource: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    ws_channel: str = "security_event",
) -> SecurityEvent:
    req_id = request_id or new_request_id()
    now = datetime.now(timezone.utc)
    safe_details = details or {}

    record = SecurityEvent(
        request_id=req_id,
        timestamp=now,
        event_type=event_type,
        username=username,
        role=role,
        device_id=device_id,
        resource=resource,
        decision=decision,
        reason=reason[:512],
        http_status=http_status,
        response_time_ms=round(response_time_ms, 2),
        details_json=json.dumps(safe_details, default=str),
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    await ws_manager.broadcast(
        {
            "type": ws_channel,
            "event": {
                "id": record.id,
                "request_id": record.request_id,
                "timestamp": record.timestamp.isoformat(),
                "event_type": record.event_type,
                "username": record.username,
                "role": record.role,
                "device_id": record.device_id,
                "resource": record.resource,
                "decision": record.decision,
                "reason": record.reason,
                "http_status": record.http_status,
                "response_time_ms": record.response_time_ms,
                "details": safe_details,
            },
        }
    )
    return record
