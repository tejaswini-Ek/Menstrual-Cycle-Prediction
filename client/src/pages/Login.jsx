
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';


import AuthLayout from '../components/AuthLayout';
import FormField from '../components/FormField';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../services/api';
import { validateLogin } from '../utils/validation';

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [form, setForm] = useState({
    email: '',
    password: '',
  });

  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [field]: undefined,
      server: undefined,
    }));
  }

  async function submit(event) {
    event.preventDefault();

    const validation = validateLogin(form);
    setErrors(validation);

    if (Object.keys(validation).length > 0) {
      return;
    }

    setBusy(true);

    try {
      await login({
        email: form.email.trim().toLowerCase(),
        password: form.password,
      });

      toast.success('Welcome back!');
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
      title="Welcome back"
      subtitle="Log in to continue tracking your menstrual health."
    >
      <form className="auth-form" onSubmit={submit} noValidate>
        {errors.server && (
          <div className="form-alert" role="alert">
            {errors.server}
          </div>
        )}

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
          autoComplete="current-password"
          placeholder="Enter your password"
          value={form.password}
          onChange={(event) => update('password', event.target.value)}
          error={errors.password}
          required
        />

        <button
          type="submit"
          className="btn btn-primary auth-submit"
          disabled={busy}
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>

        <p className="auth-switch">
          New to CycleCare? <Link to="/register">Create an account</Link>
        </p>

        <p className="auth-legal">
          By using CycleCare, you agree to use its health estimates
          as informational guidance rather than medical diagnosis.
        </p>
      </form>
    </AuthLayout>
  );
}
