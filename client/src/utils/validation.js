
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    String(email ?? '').trim()
  );
}

export function validatePassword(password) {
  const value = String(password ?? '');

  if (value.length < 8) {
    return 'Password must contain at least 8 characters.';
  }

  return '';
}

export function validateRegistration(form) {
  const errors = {};

  if (!String(form.fullName ?? '').trim()) {
    errors.fullName = 'Full name is required.';
  }

  if (!isValidEmail(form.email)) {
    errors.email = 'Enter a valid email address.';
  }

  const passwordError = validatePassword(form.password);

  if (passwordError) {
    errors.password = passwordError;
  }

  if (
    form.age !== '' &&
    form.age !== undefined &&
    (!Number.isInteger(Number(form.age)) ||
      Number(form.age) < 18 ||
      Number(form.age) > 45)
  ) {
    errors.age = 'Age must be between 18 and 45.';
  }

  return errors;
}

export function validateLogin(form) {
  const errors = {};

  if (!isValidEmail(form.email)) {
    errors.email = 'Enter a valid email address.';
  }

  if (!String(form.password ?? '')) {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateCycleInput(form) {
  const errors = {};

  const cycleLength = Number(form.cycleLength);
  const periodLength = Number(form.periodLength);

  if (
    !Number.isFinite(cycleLength) ||
    cycleLength < 18 ||
    cycleLength > 60
  ) {
    errors.cycleLength = 'Enter a cycle length between 18 and 60 days.';
  }

  if (
    !Number.isFinite(periodLength) ||
    periodLength < 1 ||
    periodLength > 15
  ) {
    errors.periodLength = 'Enter a period duration between 1 and 15 days.';
  } else if (
    Number.isFinite(cycleLength) &&
    periodLength > cycleLength
  ) {
    errors.periodLength = 'Period duration cannot exceed cycle length.';
  }

  if (!form.cycleStartDate) {
    errors.cycleStartDate = 'Cycle start date is required.';
  } else if (
    Number.isNaN(new Date(form.cycleStartDate).getTime())
  ) {
    errors.cycleStartDate = 'Enter a valid cycle start date.';
  }

  return errors;
}
