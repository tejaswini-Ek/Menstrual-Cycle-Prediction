// Turns saved records into chart series. Only real saved values are used:
// a record with a missing value is skipped, never filled in.

import { formatDate } from './date.js';
import { getLogStress } from './logFields.js';

const toTime = (value) => {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

const shortDate = (value) =>
  formatDate(value, { day: 'numeric', month: 'short', timeZone: 'UTC' });

// Days between each period start and the previous one.
export function cycleLengthSeries(cycles) {
  const rows = (cycles || [])
    .map((cycle) => ({
      start: cycle.cycleStart ?? cycle.startDate ?? cycle.cycleStartDate,
      length: Number(cycle.cycleLength ?? cycle.length),
    }))
    .filter(
      (row) =>
        toTime(row.start) !== null &&
        Number.isFinite(row.length) &&
        row.length > 0
    )
    .sort((a, b) => toTime(a.start) - toTime(b.start));

  return {
    labels: rows.map((row) => shortDate(row.start)),
    values: rows.map((row) => row.length),
  };
}

// Stress (1 to 10) from the most recent daily logs, oldest first.
export function stressSeries(logs, limit = 30) {
  const rows = (logs || [])
    .map((log) => ({
      date: log.date ?? log.createdAt,
      stress: getLogStress(log),
    }))
    .filter(
      (row) =>
        toTime(row.date) !== null &&
        typeof row.stress === 'number' &&
        Number.isFinite(row.stress)
    )
    .sort((a, b) => toTime(a.date) - toTime(b.date))
    .slice(-limit);

  return {
    labels: rows.map((row) => shortDate(row.date)),
    values: rows.map((row) => row.stress),
  };
}

// Signed error in days for each prediction the user has checked.
// Positive = the period started later than predicted.
export function predictionErrorSeries(predictions) {
  const rows = (predictions || [])
    .filter((p) => Number.isFinite(p?.feedback?.predictionError))
    .sort((a, b) => toTime(a.createdAt) - toTime(b.createdAt));

  return {
    labels: rows.map((p) => shortDate(p.predictedNextPeriod ?? p.createdAt)),
    values: rows.map((p) => p.feedback.predictionError),
  };
}

export function describeSeries(values, unit) {
  if (!values.length) return '';

  const min = Math.min(...values);
  const max = Math.max(...values);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;

  return (
    `${values.length} points. Lowest ${min} ${unit}, highest ${max} ${unit}, ` +
    `average ${Math.round(mean * 10) / 10} ${unit}.`
  );
}