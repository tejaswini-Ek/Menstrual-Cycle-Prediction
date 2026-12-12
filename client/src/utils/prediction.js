import { formatDate } from './date.js';

export function extractPrediction(data) {
  return (
    data?.predictionDetails ??
    data?.data?.predictionDetails ??
    data?.prediction ??
    data?.data?.prediction ??
    data?.data ??
    data
  );
}

function parsePredictionDate(value) {
  if (typeof value !== 'string' || !value) return null;

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00.000Z` : value);

  if (Number.isNaN(date.getTime())) return null;

  if (dateOnly && date.toISOString().slice(0, 10) !== value) {
    return null;
  }

  return {
    date,
    displayValue: dateOnly ? `${value}T12:00:00` : date,
  };
}

export function formatPredictionWindow(predictionRange) {
  if (!predictionRange || typeof predictionRange !== 'object') return null;

  const earliest = parsePredictionDate(predictionRange.earliest);
  const latest = parsePredictionDate(predictionRange.latest);

  if (!earliest || !latest || earliest.date > latest.date) return null;

  return `${formatDate(earliest.displayValue)} to ${formatDate(
    latest.displayValue
  )}`;
}
