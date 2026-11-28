
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../services/api';
import { UserRound, ShieldCheck, Save } from 'lucide-react';

export default function Profile() {
  const { user, updateProfile } = useAuth();

  const [formData, setFormData] = useState({
    age: '',
    height: '',
    weight: '',
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setFormData({
      age: user?.age ?? '',
      height: user?.height ?? '',
      weight: user?.weight ?? '',
    });
  }, [user]);

  const name = user?.fullName || user?.name || 'Not provided';
  const email = user?.email || 'Not provided';

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    setError('');
    setSuccess('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError('');
    setSuccess('');

    const age = Number(formData.age);
    const height = Number(formData.height);
    const weight = Number(formData.weight);

    if (
      !formData.age ||
      !formData.height ||
      !formData.weight ||
      !Number.isFinite(age) ||
      !Number.isFinite(height) ||
      !Number.isFinite(weight)
    ) {
      setError('Please enter valid age, height and weight.');
      return;
    }

    if (age < 10 || age > 60) {
      setError('Age must be between 10 and 60 years.');
      return;
    }

    if (height < 100 || height > 250) {
      setError('Height must be between 100 and 250 cm.');
      return;
    }

    if (weight < 20 || weight > 300) {
      setError('Weight must be between 20 and 300 kg.');
      return;
    }

    try {
      setSaving(true);

      await updateProfile({
        age,
        height,
        weight,
      });

      setSuccess('Profile updated successfully!');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">YOUR ACCOUNT</span>
        <h1>Profile settings</h1>
        <p>Manage your personal and health information.</p>
      </header>

      <section className="card profile-card">
        <div className="profile-heading">
          <span className="profile-avatar">
            <UserRound size={32} />
          </span>

          <div>
            <h2>{name}</h2>
            <p>{email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="profile-details">
            <div>
              <label htmlFor="age">Age (years)</label>
              <input
                id="age"
                name="age"
                type="number"
                min="10"
                max="60"
                value={formData.age}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label htmlFor="height">Height (cm)</label>
              <input
                id="height"
                name="height"
                type="number"
                min="100"
                max="250"
                value={formData.height}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label htmlFor="weight">Weight (kg)</label>
              <input
                id="weight"
                name="weight"
                type="number"
                min="20"
                max="300"
                value={formData.weight}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {error && (
            <p role="alert" style={{ color: 'red' }}>
              {error}
            </p>
          )}

          {success && (
            <p role="status" style={{ color: 'green' }}>
              {success}
            </p>
          )}

          <button type="submit" disabled={saving}>
            <Save size={18} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="card-heading">
          <span className="feature-icon">
            <ShieldCheck size={22} />
          </span>

          <div>
            <h2>Privacy and health information</h2>
            <p>
              Share only information needed for the features you
              choose to use. Predictions may be inaccurate and
              are not a diagnosis.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
