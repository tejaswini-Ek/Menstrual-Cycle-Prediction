import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

import FormField from '../components/FormField';
import { dailyLogApi, getErrorMessage } from '../services/api';
import { formatDate, toDateInputValue } from '../utils/date';
import { getLogSymptoms } from '../utils/logFields';

const initialForm = () => ({
  date: toDateInputValue(),
  mood: 'Neutral',
  stressLevel: 5,
  bleeding: 'No',
  flow: 'None',
  painLevel: 0,
  symptoms: [],
  sleepHours: 7,
  waterIntake: 2,
  exerciseMinutes: 0,
  notes: '',
});

const symptomOptions = [
  'Cramps',
  'Bloating',
  'Headache',
  'Fatigue',
  'Acne',
  'Mood Swings',
  'Backache',
];

// Mood is stored as a number from 1 (worst) to 10 (best).
const MOOD_SCORES = {
  'Very low': 2,
  Low: 4,
  Neutral: 6,
  Good: 8,
  'Very good': 10,
};

function normalizeLogs(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.logs)) return data.logs;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

export default function DailyLog() {
  const [form, setForm] = useState(initialForm);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await dailyLogApi.getAll();
      setLogs(normalizeLogs(response.data));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  function toggleSymptom(symptom) {
    setForm((previous) => ({
      ...previous,
      symptoms: previous.symptoms.includes(symptom)
        ? previous.symptoms.filter((item) => item !== symptom)
        : [...previous.symptoms, symptom],
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');

    const payload = {
      date: form.date,
      mentalHealth: {
        mood: MOOD_SCORES[form.mood] ?? 6,
        stressLevel: Number(form.stressLevel),
      },
      physicalHealth: {
        bleeding: form.bleeding === 'Yes',
        flow: form.bleeding === 'Yes' ? form.flow : 'None',
        painLevel: Number(form.painLevel),
        symptoms: form.symptoms,
      },
      lifestyle: {
        sleepHours: Number(form.sleepHours),
        waterIntake: Number(form.waterIntake),
        exerciseMinutes: Number(form.exerciseMinutes),
      },
      notes: form.notes,
    };

    try {
      await dailyLogApi.create(payload);
      toast.success('Daily health log saved.');
      setForm(initialForm());
      await loadLogs();
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function removeLog(id) {
    if (!id) {
      toast.error('This record does not have an identifiable ID.');
      return;
    }

    if (!window.confirm('Delete this daily health log?')) {
      return;
    }

    try {
      await dailyLogApi.remove(id);
      toast.success('Health log deleted.');
      await loadLogs();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  }

  return (
    <div className="page-stack daily-log-page">
      <header className="page-heading">
        <span className="eyebrow">DAILY WELLBEING</span>
        <h1>Daily health log</h1>
      </header>

      {error && (
        <div className="form-alert" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="card-heading">
          <span className="feature-icon">
            <Plus size={22} />
          </span>
          <div>
            <h2>Add today's information</h2>
          </div>
        </div>

        <form onSubmit={submit}>
          <div className="form-grid">
            <FormField
              label="Log date"
              type="date"
              value={form.date}
              onChange={(event) => update('date', event.target.value)}
              required
            />

            <div className="form-field">
              <label htmlFor="log-mood">Mood</label>
              <select
                id="log-mood"
                value={form.mood}
                onChange={(event) => update('mood', event.target.value)}
              >
                {[
                  'Very low',
                  'Low',
                  'Neutral',
                  'Good',
                  'Very good',
                ].map((mood) => (
                  <option key={mood}>{mood}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="log-stress">
                Stress level: {form.stressLevel}/10
              </label>
              <input
                id="log-stress"
                type="range"
                min="1"
                max="10"
                value={form.stressLevel}
                onChange={(event) =>
                  update('stressLevel', event.target.value)
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="log-bleeding">Bleeding today?</label>
              <select
                id="log-bleeding"
                value={form.bleeding}
                onChange={(event) => {
                  const bleeding = event.target.value;
                  update('bleeding', bleeding);
                  if (bleeding === 'No') update('flow', 'None');
                }}
              >
                <option>No</option>
                <option>Yes</option>
              </select>
            </div>

            {form.bleeding === 'Yes' && (
              <div className="form-field">
                <label htmlFor="log-flow">Flow intensity</label>
                <select
                  id="log-flow"
                  value={form.flow}
                  onChange={(event) => update('flow', event.target.value)}
                >
                  <option>Light</option>
                  <option>Medium</option>
                  <option>Heavy</option>
                </select>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="log-pain">
                Pain level: {form.painLevel}/10
              </label>
              <input
                id="log-pain"
                type="range"
                min="0"
                max="10"
                value={form.painLevel}
                onChange={(event) =>
                  update('painLevel', event.target.value)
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
            />

            <FormField
              label="Water intake (litres)"
              type="number"
              min="0"
              max="20"
              step="0.25"
              value={form.waterIntake}
              onChange={(event) =>
                update('waterIntake', event.target.value)
              }
            />

            <FormField
              label="Exercise (minutes)"
              type="number"
              min="0"
              max="1440"
              value={form.exerciseMinutes}
              onChange={(event) =>
                update('exerciseMinutes', event.target.value)
              }
            />
          </div>

          <fieldset className="symptom-fieldset">
            <legend>Symptoms (optional)</legend>

            <div className="symptom-grid">
              {symptomOptions.map((symptom) => (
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

          <div className="form-field">
            <label htmlFor="log-notes">Notes (optional)</label>
            <textarea
              id="log-notes"
              rows="3"
              maxLength="1000"
              placeholder="Anything else you would like to record?"
              value={form.notes}
              onChange={(event) => update('notes', event.target.value)}
            />
          </div>

          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save daily log'}
          </button>
        </form>
      </section>

      <section className="dashboard-section">
        <div className="section-title-row">
          <div>
            <span className="eyebrow">YOUR RECORDS</span>
            <h2>Previous health logs</h2>
          </div>
          <span className="record-count">{logs.length} records</span>
        </div>

        {loading ? (
          <div className="card">Loading your records…</div>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={30} />
            <h3>No records yet</h3>
            <p>Your saved daily logs will appear here.</p>
          </div>
        ) : (
          <div className="record-list">
            {logs.map((log, index) => {
              const id = log._id || log.id;

              return (
                <article
                  className="record-row"
                  key={id || index}
                >
                  <span className="record-icon">
                    <ClipboardList size={20} />
                  </span>

                  <div className="record-main">
                    <strong>
                      {formatDate(log.date || log.logDate || log.createdAt)}
                    </strong>
                    <span>
                      {getLogSymptoms(log).length
                        ? getLogSymptoms(log).join(', ')
                        : 'No symptoms recorded'}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="icon-button danger-icon"
                    aria-label="Delete health log"
                    onClick={() => removeLog(id)}
                  >
                    <Trash2 size={18} />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}