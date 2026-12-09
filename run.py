"""Run Sikora's Python matcher and Node web application together."""

from pathlib import Path
import os
import signal
import subprocess
import sys
import time


ROOT = Path(__file__).resolve().parent
MATCHING_DIRECTORY = ROOT / "skill-matching-fastapi"
environment = os.environ.copy()

subprocess.run(
    ["node", "db/migrate.js"],
    cwd=ROOT / "backend",
    env=environment,
    check=True,
)


processes = [
    subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--app-dir", str(MATCHING_DIRECTORY), "--host", "127.0.0.1", "--port", "8000"],
        cwd=ROOT,
        env=environment,
    ),
    subprocess.Popen(["node", "server.js"], cwd=ROOT / "backend", env=environment),
]


def stop(_signal=None, _frame=None):
    for process in processes:
        if process.poll() is None:
            process.terminate()
    for process in processes:
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()


signal.signal(signal.SIGINT, stop)
signal.signal(signal.SIGTERM, stop)

try:
    while all(process.poll() is None for process in processes):
        time.sleep(0.5)
    exit_code = next((process.returncode for process in processes if process.returncode is not None), 1)
finally:
    stop()

raise SystemExit(exit_code)
