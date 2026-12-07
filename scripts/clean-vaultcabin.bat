@echo off
chcp 65001 >nul
setlocal
title VaultCabin Cleanup

set "SCRIPT=%~dp0clean-vaultcabin.ps1"
set "CODE=0"

if not exist "%SCRIPT%" (
    echo Cleanup script not found: %SCRIPT%
    set "CODE=1"
    goto :done
)

where pwsh >nul 2>nul
if %errorlevel%==0 (
    pwsh -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
) else (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT%" %*
)
set "CODE=%errorlevel%"

:done
echo.
pause
endlocal & exit /b %CODE%