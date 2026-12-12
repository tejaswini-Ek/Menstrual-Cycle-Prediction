"""Quick check of the age-group behaviour (step A5).

Run from the ml-service folder:
    python test_ages.py
It runs predict_from_node.py three times with age 16, 22 and 30 and prints
what each age group got. It does not change any file.
"""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
base = json.loads((HERE / "test_updated.json").read_text())

for age in (16, 22, 30):
    payload = dict(base, age=age)
    run = subprocess.run(
        [sys.executable, str(HERE / "predict_from_node.py")],
        input=json.dumps(payload), capture_output=True, text=True,
    )
    try:
        out = json.loads(run.stdout)
    except json.JSONDecodeError:
        print(f"age {age}: FAILED\n{run.stdout}\n{run.stderr}")
        continue
    if "error" in out:
        print(f"age {age}: ERROR -> {out['error']}")
        continue
    window = out["predictionRange"]
    policy = out.get("ageGroupPolicy", {})
    print(f"\nAge {age} (group: {out['ageGroup']})")
    print(f"  Predicted next period : {out['predictedNextPeriod']}")
    print(f"  Window                : {window['earliest']} to {window['latest']}")
    print(f"  Window type           : {window.get('method')}")
    print(f"  Method                : {out['predictionStrategy']}")
    print(f"  Note                  : {policy.get('note')}")