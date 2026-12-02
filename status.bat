@echo off
title ZeroTrust Audit Center - Status
cd /d "%~dp0"

echo === Docker Konteynerlar Holati ===
docker compose ps
echo.
echo === Backend Health Check (http://localhost:8500/health) ===
powershell -NoProfile -Command "try { Invoke-RestMethod -Uri 'http://localhost:8500/health' -TimeoutSec 4 | ConvertTo-Json -Depth 4 } catch { Write-Host 'Backend javob bermadi' -ForegroundColor Red }"
pause
