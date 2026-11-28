
import { useState } from 'react';
import { CalendarDays, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';

import FormField from '../components/FormField';
import { predictionApi, getErrorMessage } from '../services/api';
import { toDateInputValue } from '../utils/date';
import {
  extractPrediction,
  formatPredictionWindow,
} from '../utils/prediction';
import { validateCycleInput } from '../utils/validation';

const symptomsList = [
  'Cramps',
  'Bloating',
  'Headache',
  'Fatigue',
  'Acne',
  'Mood changes',
];

export default function CyclePrediction() {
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
    symptoms: [],
  });

  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setResult(null);
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function toggleSymptom(symptom) {
    setForm((previous) => ({
      ...previous,
      symptoms: previous.symptoms.includes(symptom)
        ? previous.symptoms.filter((item) => item !== symptom)
        : [...previous.symptoms, symptom],
    }));
    setResult(null);
  }

  async function submit(event) {
    event.preventDefault();

    const validation = validateCycleInput(form);

    if (
      !Number.isInteger(Number(form.age)) ||
      Number(form.age) < 18 ||
      Number(form.age) > 45
    ) {
      validation.age = 'Enter an age between 18 and 45.';
    }

    if (!Number.isFinite(Number(form.bmi)) || Number(form.bmi) <= 0) {
      validation.bmi = 'Enter a valid BMI value.';
    }

    setErrors(validation);
    setResult(null);

    if (Object.keys(validation).length > 0) {
      return;
    }

    const payload = {
      age: Number(form.age),
      bmi: Number(form.bmi),
      cycleStartDate: new Date(
        `${form.cycleStartDate}T12:00:00`
      ).toISOString(),
      cycleLength: Number(form.cycleLength),
      periodLength: Number(form.periodLength),
      stressLevel: Number(form.stressLevel),
      sleepHours: Number(form.sleepHours),
      exerciseFrequency: form.exerciseFrequency,
      diet: form.diet,
      symptoms: form.symptoms,
    };

    setBusy(true);

    try {
      const response = await predictionApi.create(payload);
      const prediction = extractPrediction(response.data);

      if (!prediction || typeof prediction !== 'object') {
        throw new Error('The server did not return usable prediction data.');
      }

      setResult(prediction);
      toast.success('Prediction request completed.');
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors({ server: message });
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

  const phase = result?.currentPhase ?? result?.phase;
  const explanation = result?.explanation ?? result?.message;

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">AI-ASSISTED CYCLE ESTIMATE</span>
        <h1>Cycle prediction</h1>
        <p>
          Enter your cycle and lifestyle information to request
          an estimate from the existing prediction service.
        </p>
      </header>

      {errors.server && (
        <div className="form-alert" role="alert">
          {errors.server}
        </div>
      )}

      <section className="card">
        <div className="card-heading">
          <span className="feature-icon">
            <Sparkles size={22} />
          </span>
          <div>
            <h2>Your cycle information</h2>
            <p>Use your best available information.</p>
          </div>
        </div>

        <form onSubmit={submit}>
          <div className="form-grid">
            <FormField
              label="Age"
              type="number"
              min="18"
              max="45"
              value={form.age}
              onChange={(event) => update('age', event.target.value)}
              error={errors.age}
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
              error={errors.bmi}
              hint="Enter BMI if required by your existing model."
              required
            />

            <FormField
              label="Last cycle start date"
              type="date"
              value={form.cycleStartDate}
              onChange={(event) =>
                update('cycleStartDate', event.target.value)
              }
              error={errors.cycleStartDate}
              max={toDateInputValue()}
              required
            />

            <FormField
              label="Typical cycle length (days)"
              type="number"
              min="18"
              max="60"
              value={form.cycleLength}
              onChange={(event) =>
                update('cycleLength', event.target.value)
              }
              error={errors.cycleLength}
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
              error={errors.periodLength}
              required
            />

            <div className="form-field">
              <label htmlFor="prediction-stress">
                Stress level: {form.stressLevel}/5
              </label>
              <input
                id="prediction-stress"
                type="range"
                min="1"
                max="5"
                value={form.stressLevel}
                onChange={(event) =>
                  update('stressLevel', event.target.value)
                }
              />
            </div>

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
              <label htmlFor="prediction-exercise">
                Exercise frequency
              </label>
              <select
                id="prediction-exercise"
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
              <label htmlFor="prediction-diet">Diet category</label>
              <select
                id="prediction-diet"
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

          <fieldset className="symptom-fieldset">
            <legend>Symptoms (optional)</legend>

            <div className="symptom-grid">
              {symptomsList.map((symptom) => (
                <label className="symptom-option" key={symptom}>
                  <input
                    type="checkbox"
                    checked={form.symptoms.includes(symptom)}
                    onChange={() => toggleSymptom(symptom)}
                  />
                  <span>{symptom}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <button
            className="btn btn-primary"
            type="submit"
            disabled={busy}
          >
            <Sparkles size={18} />
            {busy ? 'Requesting prediction…' : 'Predict my cycle'}
          </button>
        </form>
      </section>

      {result && (
        <section className="card prediction-result">
          <span className="eyebrow">SERVER RESPONSE</span>
          <h2>Your cycle estimate</h2>

          <div className="dashboard-metric-grid">
            <article className="dashboard-metric">
              <span className="metric-icon">
                <CalendarDays size={21} />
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

            <article className="dashboard-metric">
              <span className="metric-icon">
                <ActivityIcon />
              </span>
              <span className="metric-label">
                Predicted cycle length
              </span>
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
              <span className="metric-label">Cycle phase</span>
              <strong className="metric-value">
                {phase || 'Not returned'}
              </strong>
            </article>
          </div>

          {explanation && <p className="result-explanation">{explanation}</p>}

          <p className="field-hint">
            This is an estimate, not a diagnosis. Results depend on
            the available data and the existing prediction model.
          </p>
        </section>
      )}
    </div>
  );
}

function ActivityIcon() {
  return <CalendarDays size={21} />;
}
