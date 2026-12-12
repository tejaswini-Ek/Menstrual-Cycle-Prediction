from predict_from_node import run_anomaly_detection

payload = {"userId": "t", "age": 28, "bmi": 22.5, "stressLevel": 3,
           "exerciseFrequency": "Moderate", "sleepHours": 7, "diet": "Balanced",
           "cycleStartDate": "2026-11-01", "currentCycleLength": 36,
           "previousCycleLengths": [28, 29, 28, 29], "periodLength": 5,
           "symptoms": []}

result = run_anomaly_detection(payload)
print(result["cycleStatus"], "|", result["riskLevel"])