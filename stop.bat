@echo off
title ZeroTrust Audit Center - Stop
cd /d "%~dp0"

echo Barcha ZeroTrust Audit Center konteynerlari to'xtatilmoqda...
docker compose down
echo [OK] Barcha xizmatlar to'xtatildi.
pause
