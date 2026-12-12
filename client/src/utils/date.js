
export function toDateInputValue(value = new Date()) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function formatDate(value, options = {}) {
  if (!value) return 'Not available';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Not available';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
}

export function daysBetween(start, end) {
  const first = new Date(start);
  const second = new Date(end);

  if (
    Number.isNaN(first.getTime()) ||
    Number.isNaN(second.getTime())
  ) {
    return null;
  }

  const firstDay = Date.UTC(
    first.getFullYear(),
    first.getMonth(),
    first.getDate()
  );

  const secondDay = Date.UTC(
    second.getFullYear(),
    second.getMonth(),
    second.getDate()
  );

  return Math.round((secondDay - firstDay) / 86400000);
}

export function addDays(value, numberOfDays) {
  const date = new Date(value);

  if (
    Number.isNaN(date.getTime()) ||
    !Number.isFinite(Number(numberOfDays))
  ) {
    return null;
  }

  date.setDate(date.getDate() + Number(numberOfDays));

  return date;
}
