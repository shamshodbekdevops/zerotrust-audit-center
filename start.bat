@echo off
setlocal enabledelayedexpansion
title ZeroTrust Audit Center - Start

cd /d "%~dp0"

echo ============================================================
echo   ZeroTrust Audit Center (NIST SP 800-207)
echo   Barcha xizmatlarni ishga tushirish...
echo ============================================================

if not exist ".env" (
    echo [INFO] .env fayli topilmadi. .env.example dan nusxa olinmoqda...
    copy /Y ".env.example" ".env" >nul
)

docker info >nul 2>&1
if errorlevel 1 (
    echo [XATO] Docker Desktop ishlamayapti! Iltimos, Docker Desktop ni ishga tushiring.
    pause
    exit /b 1
)

echo [1/4] Lokal .env va Keycloak realm credential'lari tayyorlanmoqda...
py -3 keycloak\prepare_realm.py
if errorlevel 1 (
    echo [XATO] Python 3 topilmadi yoki credential konfiguratsiyasini yaratib bo'lmadi.
    echo Python 3 ni o'rnating va qayta urinib ko'ring.
    pause
    exit /b 1
)

echo [2/4] Docker image'lar build qilinmoqda va konteynerlar ishga tushirilmoqda...
docker compose up -d --build
if errorlevel 1 (
    echo [XATO] docker compose up bajarilmadi.
    pause
    exit /b 1
)

echo [3/4] Xizmatlar tayyor bo'lishi kutilmoqda (Keycloak + OPA + PEP Gateway)...
set /a tries=0
:wait_loop
set /a tries+=1
powershell -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://localhost:8500/health' -TimeoutSec 3; if ($r.status -eq 'healthy' -and $r.components.identity_provider_keycloak -and $r.components.policy_engine_opa -and $r.components.protected_resources) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
if %errorlevel%==0 goto ready
if %tries% GEQ 36 (
    echo [OGOHLANTIRISH] Kutish vaqti tugadi. Holatni status.bat orqali tekshiring.
    goto ready
)
timeout /t 5 /nobreak >nul
goto wait_loop

:ready
echo [4/4] Tizim tayyor!
echo.
echo   Dashboard manzili: http://localhost:8500
echo   Hisob ma'lumotlari va TOTP kodlar: show-credentials.bat
echo.
start "" "http://localhost:8500"
pause
