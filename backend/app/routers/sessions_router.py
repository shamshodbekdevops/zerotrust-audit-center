from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.database import get_db
from app.models import UserSession
from app.policy_admin import revoke_session
from app.schemas import SessionResponse

router = APIRouter(prefix="/api/v1/sessions", tags=["Policy Administrator"])


@router.get("", response_model=list[SessionResponse])
def list_sessions(db: Session = Depends(get_db)):
    return db.query(UserSession).order_by(UserSession.created_at.desc()).limit(100).all()


@router.get("/{session_id}", response_model=SessionResponse)
def get_session(session_id: str, db: Session = Depends(get_db)):
    sess = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Sessiya topilmadi")
    return sess


@router.post("/{session_id}/revoke", response_model=SessionResponse)
async def manual_revoke_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("admin")),
):
    sess = db.query(UserSession).filter(UserSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Sessiya topilmadi")
    if sess.status == "REVOKED":
        return sess

    return await revoke_session(
        db,
        sess,
        reason=f"Administrator ({current_user['username']}) tomonidan majburiy bekor qilindi",
        actor=current_user["username"],
    )
