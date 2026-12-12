// Daily logs are stored by the backend as nested objects
// (mentalHealth, physicalHealth, lifestyle). These helpers read them
// safely, and fall back to flat fields for any older records.

export function getLogSymptoms(log) {
  const nested = log?.physicalHealth?.symptoms;
  if (Array.isArray(nested)) return nested;
  return Array.isArray(log?.symptoms) ? log.symptoms : [];
}

export function getLogStress(log) {
  const value = log?.mentalHealth?.stressLevel ?? log?.stressLevel;
  return value == null ? null : value;
}