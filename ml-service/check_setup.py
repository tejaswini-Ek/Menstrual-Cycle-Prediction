"""Quick check that the ML service can run on this computer.

Run from the project root or from the server folder:
    python ml-service/check_setup.py        (Windows)
    python3 ml-service/check_setup.py       (macOS / Linux)

It only reads files and imports libraries. It changes nothing.
"""
from __future__ import annotations

import importlib
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

REQUIRED_PACKAGES = ["numpy", "pandas", "sklearn", "joblib"]

# (file, needed?)  needed=False means the app has a documented fallback.
MODEL_FILES = [
    ("models/fehring_cycle_model.joblib", True),
    ("models/anomaly_model.joblib", True),
    ("models/interval_model.joblib", False),   # fixed +/-3 day window if missing
    ("models/age_group_policy.json", False),   # default age handling if missing
    ("models/feature_importance.json", False), # no factor explanation if missing
]


def main() -> int:
    problems = 0
    print(f"Python {sys.version.split()[0]} at {sys.executable}")

    if sys.version_info < (3, 9):
        print("  PROBLEM: Python 3.9 or newer is needed.")
        problems += 1

    print("\nLibraries")
    for name in REQUIRED_PACKAGES:
        try:
            module = importlib.import_module(name)
            print(f"  ok       {name} {getattr(module, '__version__', '')}")
        except Exception as error:  # noqa: BLE001 - report anything
            print(f"  MISSING  {name} ({error})")
            problems += 1

    print("\nModel files")
    for relative, needed in MODEL_FILES:
        exists = (BASE_DIR / relative).is_file()
        if exists:
            print(f"  ok       {relative}")
        elif needed:
            print(f"  MISSING  {relative}  (required)")
            problems += 1
        else:
            print(f"  missing  {relative}  (optional, a fallback is used)")

    print()
    if problems:
        print(f"{problems} problem(s) found. Fix the lines marked PROBLEM or MISSING.")
        return 1

    print("Everything needed is in place.")
    return 0


if __name__ == "__main__":
    sys.exit(main())