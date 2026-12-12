import random
from collections import Counter
from predict_from_node import run_anomaly_detection

random.seed(1)

def payload(cur, prev):
    return {"userId": "t", "age": 28, "bmi": 22.5, "stressLevel": 3,
            "exerciseFrequency": "Moderate", "sleepHours": 7, "diet": "Balanced",
            "cycleStartDate": "2026-11-01", "currentCycleLength": cur,
            "previousCycleLengths": prev, "periodLength": 5, "symptoms": []}

def run(name, low, high, n=200):
    status, risk = Counter(), Counter()
    for _ in range(n):
        lengths = [random.randint(low, high) for _ in range(5)]
        r = run_anomaly_detection(payload(lengths[-1], lengths[:-1]))
        status[r.get("cycleStatus", "error")] += 1
        risk[r.get("riskLevel", "error")] += 1
    print(f"{name:34} status={dict(status)} risk={dict(risk)}")

run("clearly regular (27-30 days)", 27, 30)
run("regular range (26-32 days)", 26, 32)
run("clearly irregular (20-45 days)", 20, 45)
run("very short cycles (18-22 days)", 18, 22)
run("very long cycles (42-55 days)", 42, 55)