@echo off
title ZeroTrust Audit Center - Reset Lab
cd /d "%~dp0"

echo Laboratoriya ma'lumotlari (sessiyalar, hodisalar, auditlar va qurilma holatlari) tozalanmoqda...
docker exec zt-pep-gateway python -c "from app.database import SessionLocal; from app.models import AuditRun, SecurityEvent, UserSession; from app.seed import restore_default_devices; db=SessionLocal(); restore_default_devices(db); db.query(UserSession).delete(); db.query(SecurityEvent).delete(); db.query(AuditRun).delete(); db.commit(); db.close(); print('Reset OK')"
if errorlevel 1 (
    echo [OGOHLANTIRISH] Konteyner ishlamayapti. Volume bilan to'liq qayta tiklash bajarilmoqda...
    docker compose down -v
    docker compose up -d
) else (
    echo [OK] Barcha qurilmalar standart holatga qaytarildi va loglar tozalandi.
)
pause
