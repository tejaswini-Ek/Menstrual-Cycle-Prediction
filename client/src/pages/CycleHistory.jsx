import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Plus, RefreshCw, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

import FormField from '../components/FormField';
import { cycleApi, getErrorMessage } from '../services/api';
import { daysBetween, formatDate } from '../utils/date';

function getCycles(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function todayString() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

const emptyForm = { cycleStart: '', bleedingDays: 5, notes: '' };

export default function CycleHistory() {
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadCycles = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await cycleApi.getAll();
      setCycles(getCycles(response.data));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCycles();
  }, [loadCycles]);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  async function addCycle(event) {
    event.preventDefault();
    setError('');

    if (!form.cycleStart) {
      setError('Please choose the period start date.');
      return;
    }

    const bleedingDays = Number(form.bleedingDays);

    if (!Number.isInteger(bleedingDays) || bleedingDays < 1 || bleedingDays > 15) {
      setError('Bleeding days must be a whole number from 1 to 15.');
      return;
    }

    setSaving(true);

    try {
      await cycleApi.create({
        cycleStart: new Date(`${form.cycleStart}T12:00:00`).toISOString(),
        bleedingDays,
        notes: form.notes.trim(),
      });

      toast.success('Cycle saved.');
      setForm(emptyForm);
      await loadCycles();
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function removeCycle(id) {
    if (!id || !window.confirm('Delete this cycle record?')) return;

    try {
      await cycleApi.remove(id);
      toast.success('Cycle deleted.');
      await loadCycles();
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toast.error(message);
    }
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">YOUR CYCLE RECORDS</span>
        <h1>Cycle history</h1>
        <p>
          Add the first day of each period. Add them oldest first: a new
          date must be later than the latest one you have saved.
        </p>
      </header>

      <section className="card">
        <h2>Add a period start date</h2>

        <form onSubmit={addCycle}>
          <div className="form-grid">
            <FormField
              label="Period start date"
              type="date"
              max={todayString()}
              value={form.cycleStart}
              onChange={(event) => update('cycleStart', event.target.value)}
              required
            />

            <FormField
              label="Bleeding days"
              type="number"
              min="1"
              max="15"
              step="1"
              value={form.bleedingDays}
              onChange={(event) => update('bleedingDays', event.target.value)}
              required
            />

            <FormField
              label="Notes (optional)"
              value={form.notes}
              maxLength={200}
              onChange={(event) => update('notes', event.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Plus size={18} />
            {saving ? 'Saving…' : 'Add cycle'}
          </button>
        </form>
      </section>

      <section className="card">
        <div className="section-title-row">
          <div>
            <h2>Saved cycles</h2>
            <p className="subtitle">
              {cycles.length} cycle records returned by your account
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadCycles}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="form-alert" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <p>Loading cycle history…</p>
        ) : cycles.length === 0 ? (
          <div className="empty-state">
            <CalendarDays size={30} />
            <h3>No cycle history available</h3>
            <p>Add your first period start date above.</p>
          </div>
        ) : (
          <div className="cycle-history-list">
            {cycles.map((cycle, index) => {
              const start =
                cycle.cycleStart ||
                cycle.startDate ||
                cycle.cycleStartDate ||
                cycle.periodStartDate;

              const end =
                cycle.cycleEnd ||
                cycle.endDate ||
                cycle.cycleEndDate ||
                cycle.periodEndDate;

              const length =
                cycle.cycleLength ??
                cycle.length ??
                (start && end ? daysBetween(start, end) : null);

              const id = cycle._id || cycle.id || index;

              return (
                <article className="cycle-history-card" key={id}>
                  <div className="cycle-history-top">
                    <span className="feature-icon">
                      <CalendarDays size={21} />
                    </span>

                    <div>
                      <h3>Cycle {cycles.length - index}</h3>
                      <span className="field-hint">Recorded cycle</span>
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => removeCycle(cycle._id)}
                      aria-label="Delete this cycle"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <div className="cycle-detail-grid">
                    <div>
                      <span>Start date</span>
                      <strong>{formatDate(start)}</strong>
                    </div>

                    <div>
                      <span>Days since previous start</span>
                      <strong>
                        {length != null ? `${length} days` : 'First record'}
                      </strong>
                    </div>

                    <div>
                      <span>Period duration</span>
                      <strong>
                        {cycle.bleedingDays != null
                          ? `${cycle.bleedingDays} days`
                          : cycle.periodLength != null
                            ? `${cycle.periodLength} days`
                            : 'Not available'}
                      </strong>
                    </div>
                  </div>

                  {cycle.cyclePhase && (
                    <p className="field-hint">
                      Recorded phase: {cycle.cyclePhase}
                    </p>
                  )}

                  {cycle.notes && (
                    <p className="cycle-notes">{cycle.notes}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}