
import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, RefreshCw } from 'lucide-react';

import { cycleApi, getErrorMessage } from '../services/api';
import { daysBetween, formatDate } from '../utils/date';

function getCycles(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

export default function CycleHistory() {
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">YOUR CYCLE RECORDS</span>
        <h1>Cycle history</h1>
        <p>
          Review the menstrual cycle information you have saved.
          Recorded dates and predicted dates are different.
        </p>
      </header>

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
            <p>
              When cycle records are saved, they will appear here.
            </p>
          </div>
        ) : (
          <div className="cycle-history-list">
            {cycles.map((cycle, index) => {
              const start =
                cycle.startDate ||
                cycle.cycleStartDate ||
                cycle.periodStartDate;

              const end =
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
                      <span className="field-hint">
                        Recorded cycle
                      </span>
                    </div>
                  </div>

                  <div className="cycle-detail-grid">
                    <div>
                      <span>Start date</span>
                      <strong>{formatDate(start)}</strong>
                    </div>

                    <div>
                      <span>End date</span>
                      <strong>{formatDate(end)}</strong>
                    </div>

                    <div>
                      <span>Cycle length</span>
                      <strong>
                        {length != null ? `${length} days` : 'Not available'}
                      </strong>
                    </div>

                    <div>
                      <span>Period duration</span>
                      <strong>
                        {cycle.periodLength != null
                          ? `${cycle.periodLength} days`
                          : cycle.bleedingDays != null
                            ? `${cycle.bleedingDays} days`
                            : 'Not available'}
                      </strong>
                    </div>
                  </div>

                  {cycle.phase && (
                    <p className="field-hint">
                      Recorded phase: {cycle.phase}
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
