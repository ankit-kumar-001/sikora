"""Run every Sikora automated test with one simple command."""

from pathlib import Path
import os
import subprocess
import sys


ROOT = Path(__file__).resolve().parent


def run(command: list[str], directory: Path, environment=None) -> None:
    print(f"\nRunning: {' '.join(command)}", flush=True)
    subprocess.run(command, cwd=directory, env=environment, check=True)


run(["npm", "test"], ROOT / "backend")

python_environment = os.environ.copy()
python_environment["PYTHONPATH"] = str(ROOT / "skill-matching-fastapi")
run(
    [
        sys.executable,
        "-m",
        "unittest",
        "discover",
        "-s",
        "skill-matching-fastapi/tests",
        "-v",
    ],
    ROOT,
    python_environment,
)

run(["node", "--check", "sikora-frontend/app.js"], ROOT)
print("\nAll Sikora tests passed.")
