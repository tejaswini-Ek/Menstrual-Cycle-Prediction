
import { useState } from 'react';
import { Activity, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';

import FormField from '../components/FormField';
import { predictionApi, getErrorMessage } from '../services/api';
import {
  extractPrediction,
  formatPredictionWindow,
} from '../utils/prediction';

const ageGroups = {
  '18-24': { min: 18, max: 24 },
  '25-34': { min: 25, max: 34 },
  '35-45': { min: 35, max: 45 },
};

export default function AgeGroupPrediction() {
  const [group, setGroup] = useState('18-24');
  const [form, setForm] = useState({
    age: '',
    bmi: '',
    cycleStartDate: '',
    cycleLength: 28,
    periodLength: 5,
    stressLevel: 3,
    sleepHours: 7,
    exerciseFrequency: 'Moderate',
    diet: 'Balanced',
  });

  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setResult(null);
    setError('');
  }

  function changeGroup(value) {
    setGroup(value);
    setForm((previous) => ({
      ...previous,
      age: '',
    }));
    setResult(null);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setResult(null);

    const range = ageGroups[group];
    const age = Number(form.age);
    const bmi = Number(form.bmi);
    const cycleLength = Number(form.cycleLength);
    const periodLength = Number(form.periodLength);

    if (!Number.isInteger(age) || age < range.min || age > range.max) {
      setError(`Enter an age between ${range.min} and ${range.max}.`);
      return;
    }

    if (!Number.isFinite(bmi) || bmi <= 0 || bmi > 100) {
      setError('Enter a valid BMI value.');
      return;
    }

    if (!form.cycleStartDate) {
      setError('Please select your last cycle start date.');
      return;
    }

    if (
      !Number.isFinite(cycleLength) ||
      cycleLength < 18 ||
      cycleLength > 60 ||
      !Number.isFinite(periodLength) ||
      periodLength < 1 ||
      periodLength > 15 ||
      periodLength > cycleLength
    ) {
      setError('Please check the cycle length and period duration.');
      return;
    }

    const payload = {
      age,
      bmi,
      cycleStartDate: new Date(
        `${form.cycleStartDate}T12:00:00`
      ).toISOString(),
      cycleLength,
      periodLength,
      stressLevel: Number(form.stressLevel),
      sleepHours: Number(form.sleepHours),
      exerciseFrequency: form.exerciseFrequency,
      diet: form.diet,
      ageGroup: group,
    };

    setBusy(true);

    try {
      const response = await predictionApi.create(payload);
      setResult(extractPrediction(response.data));
      toast.success('Prediction request completed.');
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const predictedLength =
    result?.predictedCycleLength ??
    result?.predicted_cycle_length ??
    result?.cycleLengthPrediction;

  const predictionWindow = formatPredictionWindow(result?.predictionRange);
  const completedCyclesUsed = result?.completedCyclesUsed;

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">AGE-GROUP CYCLE ESTIMATE</span>
        <h1>Prediction by age group</h1>
        <p>
          Choose your age group and provide your cycle details to
          request an estimate from the existing model.
        </p>
      </header>

      <div className="notice-box">
        <Activity size={20} />
        <p>
          Your age group validates your age range. The existing
          model receives your exact age. This page does not yet
          compare separate models trained for different groups.
        </p>
      </div>

      {error && (
        <div className="form-alert" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <form onSubmit={submit}>
          <div className="form-field">
            <label htmlFor="age-group">Choose age group</label>
            <select
              id="age-group"
              value={group}
              onChange={(event) => changeGroup(event.target.value)}
            >
              <option value="18-24">18–24 years</option>
              <option value="25-34">25–34 years</option>
              <option value="35-45">35–45 years</option>
            </select>
          </div>

          <div className="form-grid">
            <FormField
              label="Your exact age"
              type="number"
              min={ageGroups[group].min}
              max={ageGroups[group].max}
              step="1"
              value={form.age}
              onChange={(event) => update('age', event.target.value)}
              required
            />

            <FormField
              label="BMI"
              type="number"
              min="1"
              max="100"
              step="0.1"
              value={form.bmi}
              onChange={(event) => update('bmi', event.target.value)}
              required
            />

            <FormField
              label="Last cycle start date"
              type="date"
              value={form.cycleStartDate}
              onChange={(event) =>
                update('cycleStartDate', event.target.value)
              }
              required
            />

            <FormField
              label="Usual cycle length (days)"
              type="number"
              min="18"
              max="60"
              value={form.cycleLength}
              onChange={(event) =>
                update('cycleLength', event.target.value)
              }
              required
            />

            <FormField
              label="Period duration (days)"
              type="number"
              min="1"
              max="15"
              value={form.periodLength}
              onChange={(event) =>
                update('periodLength', event.target.value)
              }
              required
            />

            <FormField
              label="Sleep hours"
              type="number"
              min="0"
              max="24"
              step="0.5"
              value={form.sleepHours}
              onChange={(event) =>
                update('sleepHours', event.target.value)
              }
              required
            />

            <div className="form-field">
              <label htmlFor="age-stress">
                Stress level: {form.stressLevel}/5
              </label>
              <input
                id="age-stress"
                type="range"
                min="1"
                max="5"
                value={form.stressLevel}
                onChange={(event) =>
                  update('stressLevel', event.target.value)
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="age-exercise">Exercise frequency</label>
              <select
                id="age-exercise"
                value={form.exerciseFrequency}
                onChange={(event) =>
                  update('exerciseFrequency', event.target.value)
                }
              >
                <option>Low</option>
                <option>Moderate</option>
                <option>High</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="age-diet">Diet</label>
              <select
                id="age-diet"
                value={form.diet}
                onChange={(event) => update('diet', event.target.value)}
              >
                <option>Balanced</option>
                <option>Low Carb</option>
                <option>Vegetarian</option>
                <option>Vegan</option>
                <option>High Protein</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy}
          >
            <Sparkles size={18} />
            {busy ? 'Predicting…' : 'Predict cycle for my age group'}
          </button>
        </form>
      </section>

      {result && (
        <section className="card prediction-result">
          <span className="eyebrow">PREDICTION RESPONSE</span>
          <h2>Estimate for age {form.age}</h2>
          <p className="subtitle">Selected group: {group} years</p>

          <div className="dashboard-metric-grid">
            <article className="dashboard-metric">
              <span className="metric-icon">
                <Activity size={21} />
              </span>
              <span className="metric-label">Cycle length</span>
              <strong className="metric-value">
                {predictedLength != null
                  ? `${predictedLength} days`
                  : 'Not returned'}
              </strong>
            </article>

            <article className="dashboard-metric">
              <span className="metric-icon">
                <Sparkles size={21} />
              </span>
              <span className="metric-label">Expected period window</span>
              <strong className="metric-value">
                {predictionWindow || 'Prediction window unavailable'}
              </strong>
              {Number.isInteger(completedCyclesUsed) &&
                completedCyclesUsed >= 0 && (
                  <span className="metric-caption">
                    Based on {completedCyclesUsed} completed cycles
                  </span>
                )}
            </article>
          </div>

          <p className="field-hint">
            Estimates are informational only and may be inaccurate.
          </p>
        </section>
      )}
    </div>
  );
}
