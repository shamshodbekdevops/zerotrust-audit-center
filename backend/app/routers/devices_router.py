from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.database import get_db
from app.events import emit_security_event, new_request_id
from app.models import Device
from app.policy_admin import reevaluate_sessions_for_device
from app.schemas import DeviceResponse, DeviceUpdateRequest
from app.seed import restore_default_devices

router = APIRouter(prefix="/api/v1/devices", tags=["Device Posture Service"])


@router.get("", response_model=list[DeviceResponse])
def list_devices(db: Session = Depends(get_db)):
    return db.query(Device).order_by(Device.id.asc()).all()


@router.patch("/{device_id}")
async def update_device_posture(
    device_id: str,
    payload: DeviceUpdateRequest,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("admin")),
):
    device = db.query(Device).filter(Device.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail=f"Qurilma topilmadi: {device_id}")

    changes: list[str] = []
    if payload.registration_status is not None and payload.registration_status != device.registration_status:
        changes.append(f"registration: {device.registration_status} -> {payload.registration_status}")
        device.registration_status = payload.registration_status
    if payload.compliance_status is not None and payload.compliance_status != device.compliance_status:
        changes.append(f"compliance: {device.compliance_status} -> {payload.compliance_status}")
        device.compliance_status = payload.compliance_status
    if payload.risk_level is not None and payload.risk_level != device.risk_level:
        changes.append(f"risk: {device.risk_level} -> {payload.risk_level}")
        device.risk_level = payload.risk_level
    if payload.antivirus_status is not None and payload.antivirus_status != device.antivirus_status:
        changes.append(f"antivirus: {device.antivirus_status} -> {payload.antivirus_status}")
        device.antivirus_status = payload.antivirus_status
    if payload.is_blocked is not None and payload.is_blocked != device.is_blocked:
        changes.append(f"blocked: {device.is_blocked} -> {payload.is_blocked}")
        device.is_blocked = payload.is_blocked

    change_ts = datetime.now(timezone.utc)
    device.updated_at = change_ts
    db.commit()
    db.refresh(device)

    change_summary = ", ".join(changes) if changes else "Holat qayta tasdiqlandi"
    await emit_security_event(
        db,
        event_type="Device Risk Changed",
        decision="INFO",
        reason=f"Qurilma holati o'zgartirildi ({device.id}): {change_summary}",
        http_status=200,
        request_id=new_request_id(),
        username=current_user["username"],
        role=current_user["role"],
        device_id=device.id,
        resource="device-posture-service",
        details={
            "changes": changes,
            "new_posture": {
                "registration_status": device.registration_status,
                "compliance_status": device.compliance_status,
                "risk_level": device.risk_level,
                "antivirus_status": device.antivirus_status,
                "is_blocked": device.is_blocked,
            },
        },
    )

    reeval_results = await reevaluate_sessions_for_device(
        db,
        device,
        changed_by=current_user["username"],
        change_timestamp=change_ts,
    )

    return {
        "device": DeviceResponse.model_validate(device),
        "reevaluated_sessions": reeval_results,
    }


@router.post("/reset")
async def reset_devices(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("admin")),
):
    restore_default_devices(db)
    await emit_security_event(
        db,
        event_type="Device Risk Changed",
        decision="INFO",
        reason="Barcha laboratoriya qurilmalari standart holatga tiklandi",
        http_status=200,
        request_id=new_request_id(),
        username=current_user["username"],
        role=current_user["role"],
        resource="device-posture-service",
    )
    return {"status": "ok", "devices": [DeviceResponse.model_validate(d) for d in db.query(Device).all()]}
