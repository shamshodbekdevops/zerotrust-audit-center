from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.models import Device, LabUserProfile


DEFAULT_PROFILES = [
    {
        "username": "aziza.karimova",
        "full_name": "Aziza Karimova",
        "email": "aziza.karimova@zt-audit.uz",
        "role": "employee",
        "department": "Moliya va Operatsiyalar",
        "mfa_enabled": True,
        "allowed_resource": "employee-portal",
    },
    {
        "username": "jamshid.alimov",
        "full_name": "Jamshid Alimov",
        "email": "jamshid.alimov@zt-audit.uz",
        "role": "admin",
        "department": "Axborot Texnologiyalari",
        "mfa_enabled": True,
        "allowed_resource": "admin-portal",
    },
    {
        "username": "dilnoza.rustamova",
        "full_name": "Dilnoza Rustamova",
        "email": "dilnoza.rustamova@zt-audit.uz",
        "role": "auditor",
        "department": "Axborot Xavfsizligi Auditi",
        "mfa_enabled": True,
        "allowed_resource": "audit-logs",
    },
]

DEFAULT_DEVICES = [
    {
        "id": "DEV-EMP-001",
        "device_name": "MacBook-Pro-Aziza",
        "owner_username": "aziza.karimova",
        "ip_address": "10.20.1.15",
        "registration_status": "Registered",
        "compliance_status": "Compliant",
        "risk_level": "Low Risk",
        "antivirus_status": "Enabled",
        "is_blocked": False,
        "is_simulated_lab_attribute": True,
    },
    {
        "id": "DEV-ADM-001",
        "device_name": "ThinkPad-Admin-Jamshid",
        "owner_username": "jamshid.alimov",
        "ip_address": "10.20.0.10",
        "registration_status": "Registered",
        "compliance_status": "Compliant",
        "risk_level": "Low Risk",
        "antivirus_status": "Enabled",
        "is_blocked": False,
        "is_simulated_lab_attribute": True,
    },
    {
        "id": "DEV-AUD-001",
        "device_name": "Workstation-Auditor-Dilnoza",
        "owner_username": "dilnoza.rustamova",
        "ip_address": "10.20.2.22",
        "registration_status": "Registered",
        "compliance_status": "Compliant",
        "risk_level": "Low Risk",
        "antivirus_status": "Enabled",
        "is_blocked": False,
        "is_simulated_lab_attribute": True,
    },
    {
        "id": "DEV-UNK-999",
        "device_name": "Unknown-BYOD-Android",
        "owner_username": "aziza.karimova",
        "ip_address": "192.168.45.88",
        "registration_status": "Unknown",
        "compliance_status": "Non-compliant",
        "risk_level": "High Risk",
        "antivirus_status": "Disabled",
        "is_blocked": False,
        "is_simulated_lab_attribute": True,
    },
]


def seed_initial_data(db: Session) -> None:
    """Seed lab user profiles and simulated endpoint devices only. Never creates fake events or audit stats."""
    for p in DEFAULT_PROFILES:
        if not db.query(LabUserProfile).filter(LabUserProfile.username == p["username"]).first():
            db.add(LabUserProfile(**p))

    now = datetime.now(timezone.utc)
    for d in DEFAULT_DEVICES:
        if not db.query(Device).filter(Device.id == d["id"]).first():
            db.add(Device(**d, last_activity=now, updated_at=now))

    db.commit()


def restore_default_devices(db: Session) -> None:
    now = datetime.now(timezone.utc)
    for d in DEFAULT_DEVICES:
        existing = db.query(Device).filter(Device.id == d["id"]).first()
        if existing:
            existing.registration_status = d["registration_status"]
            existing.compliance_status = d["compliance_status"]
            existing.risk_level = d["risk_level"]
            existing.antivirus_status = d["antivirus_status"]
            existing.is_blocked = d["is_blocked"]
            existing.updated_at = now
        else:
            db.add(Device(**d, last_activity=now, updated_at=now))
    db.commit()
