
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';

import { cycleApi, getErrorMessage } from '../services/api';
import { formatDate } from '../utils/date';

function getCycles(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function dateKey(value) {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export default function CycleCalendar() {
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const response = await cycleApi.getAll();
        if (active) setCycles(getCycles(response.data));
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  const events = useMemo(() => {
    const map = new Map();

    for (const cycle of cycles) {
      const start =
        cycle.startDate ||
        cycle.cycleStartDate ||
        cycle.periodStartDate;

      const end =
        cycle.endDate ||
        cycle.cycleEndDate ||
        cycle.periodEndDate;

      const predicted =
        cycle.predictedNextPeriod ||
        cycle.predictedNextPeriodDate;

      if (start) {
        const key = dateKey(start);
        if (key) map.set(key, [...(map.get(key) || []), {
          type: 'start',
          label: 'Recorded period start',
        }]);
      }

      if (end) {
        const key = dateKey(end);
        if (key) map.set(key, [...(map.get(key) || []), {
          type: 'end',
          label: 'Recorded period end',
        }]);
      }

      if (predicted) {
        const key = dateKey(predicted);
        if (key) map.set(key, [...(map.get(key) || []), {
          type: 'predicted',
          label: 'Predicted next period',
        }]);
      }
    }

    return map;
  }, [cycles]);

  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  while (cells.length % 7 !== 0) cells.push(null);

  const todayKey = dateKey(new Date());

  function changeMonth(amount) {
    setMonth((previous) =>
      new Date(previous.getFullYear(), previous.getMonth() + amount, 1)
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">YOUR CYCLE CALENDAR</span>
        <h1>Cycle calendar</h1>
        <p>
          Review recorded cycle dates and any predicted dates returned
          by your backend.
        </p>
      </header>

      {error && <div className="form-alert" role="alert">{error}</div>}

      <section className="card">
        <div className="calendar-toolbar">
          <button
            type="button"
            className="icon-button"
            onClick={() => changeMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft />
          </button>

          <h2>
            {month.toLocaleDateString('en-IN', {
              month: 'long',
              year: 'numeric',
            })}
          </h2>

          <button
            type="button"
            className="icon-button"
            onClick={() => changeMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight />
          </button>
        </div>

        {loading ? (
          <p>Loading cycle dates…</p>
        ) : (
          <div className="calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(
              (day) => (
                <div className="calendar-weekday" key={day}>{day}</div>
              )
            )}

            {cells.map((day, index) => {
              if (!day) {
                return <div className="calendar-cell empty" key={`empty-${index}`} />;
              }

              const key = dateKey(new Date(year, monthIndex, day));
              const dayEvents = events.get(key) || [];

              return (
                <div
                  className={`calendar-cell ${key === todayKey ? 'calendar-today' : ''}`}
                  key={key}
                >
                  <span className="calendar-day-number">{day}</span>

                  <div className="calendar-event-dots">
                    {dayEvents.map((event, eventIndex) => (
                      <span
                        key={`${event.type}-${eventIndex}`}
                        className={`calendar-event-dot event-${event.type}`}
                        title={event.label}
                      />
                    ))}
                  </div>

                  {dayEvents.length > 0 && (
                    <span className="calendar-event-count">
                      {dayEvents.length} event{dayEvents.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="calendar-legend">
          <span><i className="event-start" /> Recorded start</span>
          <span><i className="event-end" /> Recorded end</span>
          <span><i className="event-predicted" /> Predicted date</span>
        </div>
      </section>

      <section className="card">
        <h2>Cycle dates this month</h2>

        {Array.from(events.entries())
          .filter(([key]) => key.startsWith(
            `${year}-${String(monthIndex + 1).padStart(2, '0')}-`
          ))
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, dayEvents]) => (
            <article className="record-row" key={key}>
              <span className="record-icon"><CalendarDays size={20} /></span>
              <div className="record-main">
                <strong>{formatDate(`${key}T12:00:00`)}</strong>
                <span>{dayEvents.map((event) => event.label).join(', ')}</span>
              </div>
            </article>
          ))}

        {Array.from(events.keys()).filter((key) =>
          key.startsWith(`${year}-${String(monthIndex + 1).padStart(2, '0')}-`)
        ).length === 0 && (
          <p className="subtitle">No recorded cycle events for this month.</p>
        )}
      </section>
    </div>
  );
}
