// The server returns cycles newest first and stores the start date as
// "cycleStart". These helpers read that shape safely.

const toTime = (value) => {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

export function getCycleStart(cycle) {
  return cycle?.cycleStart ?? cycle?.startDate ?? cycle?.cycleStartDate ?? null;
}

// The cycle with the most recent start date, whatever the list order is.
export function getLatestCycle(cycles) {
  let best = null;
  let bestTime = null;

  for (const cycle of cycles || []) {
    const time = toTime(getCycleStart(cycle));
    if (time !== null && (bestTime === null || time > bestTime)) {
      best = cycle;
      bestTime = time;
    }
  }

  return best;
}