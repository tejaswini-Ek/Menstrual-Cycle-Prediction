
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

import AuthLayout from '../components/AuthLayout';
import FormField from '../components/FormField';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../services/api';
import { validateRegistration } from '../utils/validation';

export default function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    age: '',
  });

  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));

    setErrors((previous) => ({
      ...previous,
      [field]: undefined,
      server: undefined,
    }));
  }

  async function submit(event) {
    event.preventDefault();

    const validation = validateRegistration(form);
    setErrors(validation);

    if (Object.keys(validation).length > 0) {
      return;
    }

    setBusy(true);

    try {
      // Confirm these field names match your server's registration schema.
      await register({
        fullName: form.fullName.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        ...(form.age !== ''
          ? { age: Number(form.age) }
          : {}),
      });

      toast.success('Your account has been created.');
      navigate('/dashboard', { replace: true });
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ server: message });
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start building a personal record of your menstrual health."
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        {errors.server && (
          <div className="form-alert" role="alert">
            {errors.server}
          </div>
        )}

        <FormField
          label="Full name"
          name="fullName"
          autoComplete="name"
          placeholder="Enter your full name"
          value={form.fullName}
          onChange={(event) => update('fullName', event.target.value)}
          error={errors.fullName}
          required
        />

        <FormField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={(event) => update('email', event.target.value)}
          error={errors.email}
          required
        />

        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={form.password}
          onChange={(event) => update('password', event.target.value)}
          error={errors.password}
          hint="Use at least 8 characters and choose a unique password."
          required
        />

        <FormField
          label="Age (optional)"
          name="age"
          type="number"
          min="18"
          max="45"
          placeholder="Your age"
          value={form.age}
          onChange={(event) => update('age', event.target.value)}
          error={errors.age}
        />

        <p className="form-privacy-note">
          Health details should only be requested when needed.
          You can review the application's privacy and consent
          information before sharing optional health data.
        </p>

        <button
          className="btn btn-primary auth-submit"
          type="submit"
          disabled={busy}
        >
          {busy ? 'Creating account…' : 'Create account'}
        </button>

        <p className="auth-switch">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
