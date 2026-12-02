@echo off
setlocal
title ZeroTrust Audit Center - Credentials & TOTP
cd /d "%~dp0"

py -3 keycloak\prepare_realm.py >nul
if errorlevel 1 (
    echo [ERROR] Python 3 is required to generate local lab credentials.
    pause
    exit /b 1
)

echo ============================================================
echo   ZeroTrust Audit Center - Lab Users and TOTP MFA
echo ============================================================
echo.
echo   Dashboard URL: http://localhost:8500
echo.
echo   Device / resource:
echo   Employee     DEV-EMP-001 / employee-portal
echo   Administrator DEV-ADM-001 / admin-portal
echo   Auditor      DEV-AUD-001 / audit-logs
echo.
echo === Current 6-digit TOTP codes (valid for 30 seconds) ===
docker exec zt-pep-gateway python -c "import base64, os, pyotp; users=[('Employee','aziza.karimova','LAB_EMPLOYEE'),('Administrator','jamshid.alimov','LAB_ADMIN'),('Auditor','dilnoza.rustamova','LAB_AUDITOR')]; [print('  {} ({}) Password: {}  TOTP: {}'.format(role, username, os.environ[key + '_PASSWORD'], pyotp.TOTP(base64.b32encode(os.environ[key + '_TOTP_SECRET'].encode()).decode()).now())) for role, username, key in users]" 2>nul
if errorlevel 1 (
    echo   [INFO] Start the services with start.bat before requesting live TOTP codes.
)
echo.
pause
