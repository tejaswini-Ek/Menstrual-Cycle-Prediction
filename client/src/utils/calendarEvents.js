// Builds the calendar's day-by-day events from saved records only.
// Dates saved by the server are midnight UTC, so they are keyed by their
// UTC calendar day to avoid shifting by timezone.

const DAY = 86400000;

const utcKey = (time) => new Date(time).toISOString().slice(0, 10);

const toTime = (value) => {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

// 'YYYY-MM-DD' for any saved date (or null if it is not a valid date).
export function storedDateKey(value) {
  const time = toTime(value);
  return time === null ? null : utcKey(time);
}

// Local calendar day, used only for "today".
export function localDateKey(value = new Date()) {
  const d = new Date(value);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

export const EVENT_LABELS = {
  period: 'Recorded period day',
  logged: 'Bleeding in your daily log',
  predicted: 'Estimated next period',
  window: 'Within the likely date window',
  ovulation: 'Estimated ovulation (rule-based estimate)',
};

export function buildCalendarEvents({ cycles, logs, prediction, phase }) {
  const map = new Map();

  const add = (key, type, label) => {
    if (!key) return;
    const list = map.get(key) || [];
    if (!list.some((event) => event.type === type)) {
      list.push({ type, label: label || EVENT_LABELS[type] });
    }
    map.set(key, list);
  };

  // Recorded period days: start date plus the recorded bleeding days.
  // If bleeding days were not recorded, only the start day is marked.
  let latestStart = null;

  for (const cycle of cycles || []) {
    const start = toTime(cycle.cycleStart ?? cycle.startDate);
    if (start === null) continue;

    if (latestStart === null || start > latestStart) latestStart = start;

    const days = Number.isInteger(cycle.bleedingDays) && cycle.bleedingDays > 0
      ? Math.min(cycle.bleedingDays, 15)
      : 1;

    for (let i = 0; i < days; i += 1) {
      add(
        utcKey(start + i * DAY),
        'period',
        i === 0 ? 'Recorded period start' : undefined
      );
    }
  }

  // Days where a daily log says there was bleeding.
  for (const log of logs || []) {
    if (log?.physicalHealth?.bleeding === true) {
      add(storedDateKey(log.date), 'logged');
    }
  }

  // Latest saved prediction: the estimated day and its likely window.
  const predicted = toTime(prediction?.predictedNextPeriod);
  if (predicted !== null) {
    const earliest = toTime(prediction?.predictionRange?.earliest);
    const latest = toTime(prediction?.predictionRange?.latest);

    if (earliest !== null && latest !== null && earliest <= latest) {
      const span = Math.round((latest - earliest) / DAY);
      if (span <= 31) {
        for (let i = 0; i <= span; i += 1) {
          add(utcKey(earliest + i * DAY), 'window');
        }
      }
    }

    add(utcKey(predicted), 'predicted');
  }

  // Estimated ovulation for the current cycle (rule-based, from the
  // phase estimate). Shown only when the phase estimate exists.
  if (
    latestStart !== null &&
    Number.isInteger(phase?.estimatedOvulationDay) &&
    phase.estimatedOvulationDay > 0
  ) {
    add(
      utcKey(latestStart + (phase.estimatedOvulationDay - 1) * DAY),
      'ovulation'
    );
  }

  // Most specific marker first on days that have several.
  const order = ['period', 'logged', 'predicted', 'ovulation', 'window'];
  for (const list of map.values()) {
    list.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  }

  return map;
}

// Latest saved prediction that has an estimated date.
export function pickLatestPrediction(predictions) {
  return (predictions || [])
    .filter((p) => toTime(p?.predictedNextPeriod) !== null)
    .sort((a, b) => (toTime(b.createdAt) ?? 0) - (toTime(a.createdAt) ?? 0))[0] || null;
}