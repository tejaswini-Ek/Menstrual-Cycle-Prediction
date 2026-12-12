import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound, ShieldCheck, Save, Download, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

import { useAuth } from '../context/AuthContext.jsx';
import { accountApi, getErrorMessage } from '../services/api';
import { formatDate } from '../utils/date';

export default function Profile() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    fullName: '',
    age: '',
    height: '',
    weight: '',
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [downloading, setDownloading] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    setFormData({
      fullName: user?.fullName ?? '',
      age: user?.age ?? '',
      height: user?.height ?? '',
      weight: user?.weight ?? '',
    });
  }, [user]);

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

    const fullName = formData.fullName.trim();
    const age = Number(formData.age);
    const height = Number(formData.height);
    const weight = Number(formData.weight);

    if (!fullName || fullName.length > 100) {
      setError('Name must be 1 to 100 characters.');
      return;
    }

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

      await updateProfile({ fullName, age, height, weight });

      setSuccess('Profile updated successfully!');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  async function downloadData() {
    setDownloading(true);

    try {
      const response = await accountApi.exportData();
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');

      link.href = url;
      link.download = `cyclecare-my-data-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast.success('Your data file has been downloaded.');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDownloading(false);
    }
  }

  async function deleteAccount(event) {
    event.preventDefault();
    setDeleteError('');

    if (!deletePassword) {
      setDeleteError('Enter your password to confirm.');
      return;
    }

    if (
      !window.confirm(
        'This permanently deletes your account, cycles, logs and predictions. It cannot be undone. Continue?'
      )
    ) {
      return;
    }

    setDeleting(true);

    try {
      await accountApi.remove(deletePassword);
      toast.success('Your account has been deleted.');
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setDeleteError(getErrorMessage(err));
      setDeleting(false);
    }
  }

  const consent = user?.consent;

  return (
    <div className="page-stack profile-page">
      <header className="page-heading">
        <h1>Profile</h1>
        <p>Manage your personal information and account data</p>
      </header>

      <section className="card profile-card profile-details-card">
        <div className="profile-heading">
          <span className="profile-avatar">
            <UserRound size={32} />
          </span>

          <div className="profile-heading-text">
            <h2>{user?.fullName || user?.name || 'Not provided'}</h2>
            <p>{email}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="profile-details">
            <div>
              <label htmlFor="fullName">Name</label>
              <input
                id="fullName"
                name="fullName"
                type="text"
                maxLength="100"
                placeholder="Enter your name"
                value={formData.fullName}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label htmlFor="age">Age (years)</label>
              <input
                id="age"
                name="age"
                type="number"
                min="10"
                max="60"
                placeholder="Your age"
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
                placeholder="Height in cm"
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
                placeholder="Weight in kg"
                value={formData.weight}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          {error && (
            <p className="profile-form-message profile-form-error" role="alert">
              {error}
            </p>
          )}

          {success && (
            <p className="profile-form-message profile-form-success" role="status">
              {success}
            </p>
          )}
          <div className="profile-actions">
            <button className="btn btn-primary profile-save-button" type="submit" disabled={saving}>
              <Save size={18} />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </section>

      <section className="card profile-privacy-card">
        <div className="card-heading">
          <span className="feature-icon">
            <ShieldCheck size={22} />
          </span>

          <div>
            <h2>Privacy and your data</h2>
            <p>
              Share only information needed for the features you
              choose to use. Predictions may be inaccurate and
              are not a diagnosis.
            </p>
          </div>
        </div>

        <p className="profile-consent-status">
          {consent?.acceptedAt
            ? `You gave consent for health tracking and predictions on ${formatDate(
                consent.acceptedAt
              )}.`
            : 'No consent date is recorded for this account (it was created before consent was stored).'}
        </p>

        <div className="profile-data-actions">
          <div className="profile-action-block">
            <h3>Download your data</h3>
            <p>
              Get a copy of your profile, cycles, daily logs and predictions
              as a JSON file
            </p>
            <button
              className="btn btn-secondary profile-download-button"
              type="button"
              onClick={downloadData}
              disabled={downloading}
            >
              <Download size={18} />
              {downloading ? 'Preparing...' : 'Download my data'}
            </button>
          </div>

          <div className="profile-action-block profile-delete-block">
            <h3>Delete your account</h3>
            <p>
              Permanently removes your account and all associated records.
              This cannot be undone.
            </p>

            <form className="profile-delete-form" onSubmit={deleteAccount}>
              <div className="profile-password-field">
                <label htmlFor="deletePassword">Confirm with your password</label>
                <input
                  id="deletePassword"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError('');
                  }}
                />
              </div>

              {deleteError && (
                <p className="profile-form-message profile-form-error" role="alert">
                  {deleteError}
                </p>
              )}

              <button className="btn btn-danger" type="submit" disabled={deleting}>
                <Trash2 size={18} />
                {deleting ? 'Deleting...' : 'Delete my account'}
              </button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}