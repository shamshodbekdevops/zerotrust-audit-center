from contextlib import asynccontextmanager
import httpx
from fastapi import Depends, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.auth import require_roles
from app.config import get_settings
from app.database import Base, SessionLocal, engine, get_db
from app.events import ws_manager
from app.models import AuditRun, SecurityEvent, UserSession
from app.routers import (
    audit_router,
    auth_router,
    dashboard_router,
    devices_router,
    events_router,
    lab_router,
    resources_router,
    sessions_router,
)
from app.seed import restore_default_devices, seed_initial_data

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="ZeroTrust Audit Center API",
    version="1.0.0",
    description="NIST SP 800-207 Zero Trust Architecture & Independent Security Audit Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(devices_router.router)
app.include_router(resources_router.router)
app.include_router(sessions_router.router)
app.include_router(dashboard_router.router)
app.include_router(events_router.router)
app.include_router(lab_router.router)
app.include_router(audit_router.router)


@app.get("/health")
async def health():
    opa_ok = False
    kc_ok = False
    res_ok = False
    async with httpx.AsyncClient(timeout=2.5) as client:
        try:
            r = await client.get(f"{settings.OPA_URL}/health")
            opa_ok = r.status_code == 200
        except Exception:
            pass
        try:
            r = await client.get(settings.keycloak_jwks_url)
            kc_ok = r.status_code == 200
        except Exception:
            pass
        try:
            r = await client.get(f"{settings.PROTECTED_RESOURCES_URL}/health")
            res_ok = r.status_code == 200
        except Exception:
            pass

    return {
        "status": "healthy",
        "components": {
            "pep_gateway": True,
            "policy_engine_opa": opa_ok,
            "identity_provider_keycloak": kc_ok,
            "protected_resources": res_ok,
        },
    }


@app.post("/api/v1/system/reset-lab")
def reset_lab(
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_roles("admin")),
):
    restore_default_devices(db)
    db.query(UserSession).delete()
    db.query(SecurityEvent).delete()
    db.query(AuditRun).delete()
    db.commit()
    return {"status": "ok", "message": "Laboratoriya holati tozalandi va qurilmalar tiklandi"}


@app.websocket("/ws/events")
async def websocket_events(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive; handle ping/pong frames cleanly
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
