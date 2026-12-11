#!/usr/bin/env python3
"""Run FRANK on a desktop, with CAN frames replayed from a log.

    python sim/run_sim.py check     # what is missing, and how to fix it
    python sim/run_sim.py setup     # one-time: venv + dependencies
    python sim/run_sim.py           # start the dash

Works the same on Windows, macOS and Linux. Nothing here is Pi-only
and nothing here touches the Pi's configuration.

That last point is the reason this script exists rather than a set of
instructions. The backend reads SIGNAL_SOURCE from backend/.env, and
python-dotenv does not override a variable already in the environment,
so passing SIGNAL_SOURCE to the child process wins without the file
being touched. A sim run therefore cannot leave the Pi configured to
replay a log the next time it starts in the car - which is exactly the
accident that writing .env would eventually cause.

The logic lives in Python rather than a .cmd file because a batch
script that sets an environment variable for a child process is easy
to get subtly wrong and impossible to test from anywhere but Windows.
run-windows.cmd just calls this.
"""

import argparse
import os
import platform
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BACKEND = REPO / "backend"
FRONTEND = REPO / "frontend"
VENV = REPO / ".venv"
DEFAULT_LOG = REPO / "sim" / "drive.log"

BACKEND_PORT = 8001
FRONTEND_PORT = 3000

IS_WINDOWS = platform.system() == "Windows"

# Minimum the backend needs to import and serve.
REQUIRED_MODULES = ["fastapi", "uvicorn", "pydantic", "dotenv"]


def venv_python() -> Path:
    return VENV / ("Scripts/python.exe" if IS_WINDOWS else "bin/python")


def find_npm():
    """Locate npm. On Windows it is npm.cmd, sometimes npm.bat."""
    for name in (("npm.cmd", "npm.bat", "npm") if IS_WINDOWS else ("npm",)):
        found = shutil.which(name)
        if found:
            return found
    return None


def npm_command(*args):
    """How to invoke npm so it runs on every platform.

    The resolved path to the shim, directly. On Windows that is
    npm.cmd, and CreateProcess runs a .cmd by prepending cmd /c itself,
    so this never reaches PowerShell.

    That is the whole point. node ships npm.ps1 beside npm.cmd, and
    PowerShell prefers the .ps1 - which Windows blocks by default with
    "running scripts is disabled on this system". Anything that
    resolves npm through a shell can land on the .ps1 and fail for
    reasons that have nothing to do with npm. An earlier version went
    through %COMSPEC%, which is cmd.exe on a stock machine but is not
    guaranteed to be.

    Passing the full path in list form also keeps "Program Files"
    quoted correctly. Running a batch file carries the same argument
    quoting caveats as shell=True; acceptable here only because every
    argument is a literal in this file, never a path and never anything
    the user typed.
    """
    return [find_npm() or "npm", *args]


def stop(process) -> None:
    """Shut a child down, taking its children with it.

    Console control events are not used. Sending CTRL_BREAK_EVENT needs
    a process group id, and the only way to have one is to spawn with
    CREATE_NEW_PROCESS_GROUP; passing a plain pid instead is documented
    as undefined behaviour and can signal unrelated processes - the
    script's own console included.

    terminate() is the portable call: SIGTERM on POSIX, TerminateProcess
    on Windows. But TerminateProcess only ends the one process, and
    `npm start` runs the dev server as a grandchild under cmd.exe. Kill
    the shim alone and node keeps running, still holding port 3000, so
    the next run fails with a port clash that looks like a bug in the
    dash. taskkill /T ends the tree.
    """
    if process.poll() is not None:
        return

    if IS_WINDOWS:
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(process.pid)],
            capture_output=True,
        )
    else:
        process.terminate()

    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()


def interpreter() -> Path:
    """The venv's Python if there is one, else whatever is running us."""
    candidate = venv_python()
    return candidate if candidate.exists() else Path(sys.executable)


def missing_modules(python: Path):
    """Ask the given interpreter which modules it cannot import."""
    probe = (
        "import importlib.util, sys;"
        "print(' '.join(m for m in sys.argv[1:] "
        "if importlib.util.find_spec(m) is None))"
    )
    try:
        result = subprocess.run(
            [str(python), "-c", probe, *REQUIRED_MODULES],
            capture_output=True, text=True, timeout=60,
        )
    except (OSError, subprocess.TimeoutExpired):
        return list(REQUIRED_MODULES)
    return result.stdout.split()


class Check:
    def __init__(self, label, ok, detail, fix=None):
        self.label = label
        self.ok = ok
        self.detail = detail
        self.fix = fix


def preflight(log_path: Path):
    checks = []

    version = ".".join(str(n) for n in sys.version_info[:3])
    checks.append(Check(
        "Python 3.9+", sys.version_info >= (3, 9), version,
        "Install Python from python.org and tick 'Add python.exe to PATH'",
    ))

    node = shutil.which("node")
    checks.append(Check(
        "Node.js", node is not None, node or "not on PATH",
        "Install the LTS build from nodejs.org, then reopen your terminal",
    ))

    npm = find_npm()
    checks.append(Check(
        "npm", npm is not None, npm or "not on PATH",
        "Comes with Node.js - reinstall Node and reopen your terminal",
    ))

    python = interpreter()
    in_venv = python == venv_python()
    checks.append(Check(
        "Python environment", True,
        f"{python} ({'project venv' if in_venv else 'system'})",
    ))

    absent = missing_modules(python)
    checks.append(Check(
        "Backend packages", not absent,
        "all present" if not absent else "missing: " + ", ".join(absent),
        "python sim/run_sim.py setup",
    ))

    modules = FRONTEND / "node_modules"
    checks.append(Check(
        "Frontend packages", modules.is_dir(),
        "installed" if modules.is_dir() else "node_modules not found",
        "python sim/run_sim.py setup",
    ))

    checks.append(Check(
        "Replay log", log_path.exists(),
        f"{log_path} ({log_path.stat().st_size // 1024} KB)"
        if log_path.exists() else f"{log_path} not found",
        # Quoted, because this line is meant to be copy-pasted and a
        # project folder may well have a space in it. Unquoted,
        # "H:\FRAN Dash\..." reaches the script as two arguments.
        f'python scripts/make_candump.py -o "{log_path}"  (or pass --log)',
    ))

    return checks


def report(checks) -> bool:
    print()
    for check in checks:
        mark = "OK  " if check.ok else "FAIL"
        print(f"  [{mark}] {check.label:<20} {check.detail}")
    print()

    broken = [c for c in checks if not c.ok]
    if not broken:
        print("Everything needed is in place.")
        return True

    print("Fix these first:")
    for check in broken:
        if check.fix:
            print(f"  {check.label}: {check.fix}")
    print()
    return False


def run(cmd, cwd, env=None):
    """Run a command, streaming its output, and raise if it fails."""
    print(f"\n$ {' '.join(str(c) for c in cmd)}")
    merged = {**os.environ, **(env or {})}
    result = subprocess.run(cmd, cwd=str(cwd), env=merged)
    if result.returncode != 0:
        raise SystemExit(
            f"\n'{cmd[0]}' failed with exit code {result.returncode}. "
            "Nothing was started."
        )


def setup(args) -> int:
    print("Setting up. This needs an internet connection, once.")

    if not VENV.exists():
        run([sys.executable, "-m", "venv", str(VENV)], REPO)
    else:
        print(f"\nReusing the existing environment at {VENV}")

    python = venv_python()
    if not python.exists():
        raise SystemExit(
            f"The virtual environment did not appear at {python}. "
            "Delete the .venv folder and run setup again."
        )

    run([str(python), "-m", "pip", "install", "--upgrade", "pip"], REPO)
    run([str(python), "-m", "pip", "install", "-r",
         str(BACKEND / "requirements.txt")], REPO)

    # The log before npm, deliberately. Generating it takes a second and
    # needs no network, while npm install is the slow step and the one
    # that actually fails. Gated behind npm, a failure there left the
    # log missing too, so a single problem showed up as two - which is
    # exactly what happened the first time this ran on Windows.
    log = Path(args.log) if args.log else DEFAULT_LOG
    if not log.exists():
        run([str(python), str(REPO / "scripts" / "make_candump.py"),
             "--seconds", "120", "-o", str(log)], REPO)
    else:
        print(f"\nReusing the existing replay log at {log}")

    if find_npm() is None:
        raise SystemExit(
            "Node.js and npm are needed for the dash itself. "
            "Install the LTS build from nodejs.org, reopen your "
            "terminal, and run setup again."
        )

    # Skipped when already installed, so re-running setup after a
    # failure costs seconds rather than minutes.
    if (FRONTEND / "node_modules").is_dir():
        print("\nFrontend packages are already installed; skipping npm install.")
    else:
        # npm, not yarn - this project has a package-lock.json.
        try:
            run(npm_command("install"), FRONTEND)
        except SystemExit:
            raise SystemExit(
                "\nnpm install failed. Everything else is now in place, so\n"
                "this is the only step left. Run it on its own to see what\n"
                "npm is complaining about:\n"
                f'\n  cd "{FRONTEND}"\n'
                + ("  npm.cmd install\n" if IS_WINDOWS else "  npm install\n")
                + "\n"
                + (
                    "Note the .cmd. In PowerShell a bare 'npm' resolves to\n"
                    "npm.ps1, which Windows blocks by default with 'running\n"
                    "scripts is disabled on this system' - an error about\n"
                    "PowerShell, not about npm. Writing npm.cmd sidesteps it\n"
                    "without changing any security setting.\n\n"
                    if IS_WINDOWS else ""
                )
                + "Other common causes: no internet, a proxy or VPN in the\n"
                "way, or a half-written node_modules from an interrupted\n"
                "run - in which case delete node_modules and\n"
                "package-lock.json and try again."
            )

    print("\nSetup finished. Start the dash with:  python sim/run_sim.py")
    return 0


def start(args) -> int:
    log = Path(args.log) if args.log else DEFAULT_LOG

    checks = preflight(log)
    if not report(checks):
        return 1

    python = interpreter()

    backend_env = {
        # Passed to the child only. backend/.env is never written, so a
        # sim run cannot change how the Pi starts in the car.
        "SIGNAL_SOURCE": "replay",
        "REPLAY_LOG": str(log),
        "REPLAY_LOOP": "0" if args.once else "1",
        # Keep the sim's saved devices out of the real data directory.
        "FRANK_DATA_DIR": str(REPO / "sim" / "data"),
    }
    frontend_env = {
        # 127.0.0.1 rather than localhost, deliberately. uvicorn binds
        # 127.0.0.1, and on Windows with Node 17+ "localhost" can
        # resolve to ::1 first - at which point the dash loads and every
        # gauge sits dead because nothing is listening on the v6 address.
        # The literal address removes the ambiguity.
        "REACT_APP_BACKEND_URL": f"http://127.0.0.1:{args.backend_port}",
        "PORT": str(args.frontend_port),
    }
    if args.no_browser:
        # Only set it when it means something. BROWSER="" is not the
        # same as unset to react-scripts.
        frontend_env["BROWSER"] = "none"

    print(f"Replaying {log}")
    print(f"  backend   http://127.0.0.1:{args.backend_port}")
    print(f"  dash      http://localhost:{args.frontend_port}")
    print("\nCtrl+C stops both.\n")

    processes = []
    try:
        processes.append(subprocess.Popen(
            [str(python), "-m", "uvicorn", "server:app",
             "--host", "127.0.0.1", "--port", str(args.backend_port)],
            cwd=str(BACKEND), env={**os.environ, **backend_env},
        ))

        # Give uvicorn a moment to bind, so a port clash shows up as an
        # error here rather than as a dash that loads and stays blank.
        time.sleep(2)
        if processes[0].poll() is not None:
            raise SystemExit(
                f"The backend exited immediately (code {processes[0].returncode}). "
                f"Most often port {args.backend_port} is already in use - "
                "pass --backend-port to pick another."
            )

        processes.append(subprocess.Popen(
            npm_command("start"), cwd=str(FRONTEND),
            env={**os.environ, **frontend_env},
        ))

        # Wait on whichever stops first, then take the other down too:
        # a dash with no backend is a window full of dead gauges.
        while all(p.poll() is None for p in processes):
            time.sleep(0.5)

        stopped = next(p for p in processes if p.poll() is not None)
        print(f"\nA process exited (code {stopped.returncode}); stopping the other.")

    except KeyboardInterrupt:
        print("\nStopping.")
    finally:
        for process in reversed(processes):
            stop(process)

    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("mode", nargs="?", default="run",
                        choices=["run", "check", "setup"])
    parser.add_argument("--log", help=f"candump log to replay (default {DEFAULT_LOG})")
    parser.add_argument("--once", action="store_true",
                        help="play the log once instead of looping")
    parser.add_argument("--backend-port", type=int, default=BACKEND_PORT)
    parser.add_argument("--frontend-port", type=int, default=FRONTEND_PORT)
    parser.add_argument("--no-browser", action="store_true",
                        help="do not open a browser window")
    args = parser.parse_args()

    if args.mode == "check":
        return 0 if report(preflight(Path(args.log) if args.log else DEFAULT_LOG)) else 1
    if args.mode == "setup":
        return setup(args)
    return start(args)


if __name__ == "__main__":
    raise SystemExit(main())
