@echo off
REM Double-click this to run FRANK on Windows with a replayed CAN log.
REM
REM Deliberately almost empty. Everything that could go wrong lives in
REM run_sim.py, which can be tested on any platform; a batch file can
REM only be tested on Windows. The only jobs here are finding Python
REM and keeping the window open long enough to read an error.
REM
REM Assignments are written as set "VAR=value" because the unquoted
REM form swallows any trailing space before the end of the line into
REM the value, which then breaks the command built from it.

setlocal

cd /d "%~dp0.."

REM The py launcher ships with the python.org installer and picks a
REM sane version. Fall back to python on PATH, which is what the
REM Microsoft Store build provides.
where /q py
if %errorlevel%==0 (
    set "PY=py -3"
) else (
    set "PY=python"
)

%PY% --version >nul 2>nul
if errorlevel 1 (
    echo.
    echo Python was not found.
    echo.
    echo Install it from https://www.python.org/downloads/ and tick
    echo "Add python.exe to PATH" in the installer, then close this
    echo window, open a new one, and try again.
    echo.
    pause
    exit /b 1
)

REM First run needs setup; after that this is a no-op fast path.
if not exist ".venv" (
    echo First run - installing dependencies. This needs internet, once.
    echo.
    %PY% sim\run_sim.py setup
    if errorlevel 1 (
        echo.
        echo Setup failed. The messages above say what went wrong.
        pause
        exit /b 1
    )
)

%PY% sim\run_sim.py run %*

if errorlevel 1 (
    echo.
    echo The dash did not start. The messages above say why.
    pause
    exit /b 1
)

endlocal
