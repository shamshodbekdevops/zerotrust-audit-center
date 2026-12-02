from typing import Optional
from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.database import get_db
from app.pep_gateway import enforce_resource_access

router = APIRouter(prefix="/api/v1/resources", tags=["PEP Gateway"])


@router.get("/{resource}")
async def access_protected_resource(
    resource: str,
    db: Session = Depends(get_db),
    authorization: Optional[str] = Header(default=None),
    x_device_id: Optional[str] = Header(default=None),
    x_session_id: Optional[str] = Header(default=None),
    x_audit_fail_closed_probe: Optional[str] = Header(default=None),
    x_audit_internal_secret: Optional[str] = Header(default=None),
    x_lab_operator: Optional[str] = Header(default=None),
):
    return await enforce_resource_access(
        db,
        resource=resource,
        authorization=authorization,
        device_id=x_device_id,
        session_id=x_session_id,
        fail_closed_probe=(x_audit_fail_closed_probe or "").lower() == "true",
        audit_internal_secret=x_audit_internal_secret,
        lab_operator=x_lab_operator,
    )
