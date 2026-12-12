import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';

import {
  cycleApi,
  dailyLogApi,
  predictionApi,
  getErrorMessage,
} from '../services/api';
import { formatDate } from '../utils/date';
import {
  EVENT_LABELS,
  buildCalendarEvents,
  localDateKey,
  pickLatestPrediction,
} from '../utils/calendarEvents';

function getList(data, key) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.[key])) return data[key];
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

// Which kinds of marker the calendar shows. The other kinds
// ('logged', 'window', 'ovulation') still exist in calendarEvents.js; add
// them to this list to show them again.
const SHOWN_TYPES = ['period', 'predicted'];
const LEGEND = SHOWN_TYPES;

export function CalendarView({ events, month, onChangeMonth, loading }) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;

  const cells = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  while (cells.length % 7 !== 0) cells.push(null);

  const todayKey = localDateKey();

  const monthEntries = Array.from(events.entries())
    .filter(([key]) => key.startsWith(prefix))
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
      <section className="card">
        <div className="calendar-toolbar">
          <button
            type="button"
            className="icon-button"
            onClick={() => onChangeMonth(-1)}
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
            onClick={() => onChangeMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight />
          </button>
        </div>

        {loading ? (
          <p>Loading cycle dates…</p>
        ) : (
          <div className="calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
              <div className="calendar-weekday" key={day}>{day}</div>
            ))}

            {cells.map((day, index) => {
              if (!day) {
                return (
                  <div className="calendar-cell empty" key={`empty-${index}`} />
                );
              }

              const key = `${prefix}${String(day).padStart(2, '0')}`;
              const dayEvents = events.get(key) || [];

              return (
                <div
                  className={`calendar-cell ${key === todayKey ? 'calendar-today' : ''}`}
                  key={key}
                  aria-label={
                    dayEvents.length
                      ? `${key}: ${dayEvents.map((e) => e.label).join(', ')}`
                      : undefined
                  }
                >
                  <span className="calendar-day-number">{day}</span>

                  <div className="calendar-event-dots">
                    {dayEvents.map((event) => (
                      <span
                        key={event.type}
                        className={`calendar-event-dot event-${event.type}`}
                        title={event.label}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="calendar-legend">
          {LEGEND.map((type) => (
            <span key={type}>
              <i className={`event-${type}`} /> {EVENT_LABELS[type]}
            </span>
          ))}
        </div>

        <p className="field-hint">
          Estimated dates are estimates from your own records, not
          medical results. Do not use this calendar to avoid or plan a
          pregnancy.
        </p>
      </section>

      <section className="card">
        <h2>Dates this month</h2>

        {monthEntries.length === 0 ? (
          <p className="subtitle">Nothing recorded or estimated for this month.</p>
        ) : (
          monthEntries.map(([key, dayEvents]) => (
            <article className="record-row" key={key}>
              <span className="record-icon"><CalendarDays size={20} /></span>
              <div className="record-main">
                <strong>{formatDate(`${key}T12:00:00`)}</strong>
                <span>{dayEvents.map((event) => event.label).join(', ')}</span>
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}

export default function CycleCalendar() {
  const [cycles, setCycles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [prediction, setPrediction] = useState(null);
  const [phase, setPhase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  useEffect(() => {
    let active = true;

    async function load() {
      const [cyclesR, logsR, predR, phaseR] = await Promise.allSettled([
        cycleApi.getAll(),
        dailyLogApi.getAll(),
        predictionApi.list(),
        cycleApi.getCurrentPhase(),
      ]);

      if (!active) return;

      if (cyclesR.status === 'fulfilled') {
        setCycles(getList(cyclesR.value.data, 'cycles'));
      } else {
        setError(getErrorMessage(cyclesR.reason));
      }

      if (logsR.status === 'fulfilled') {
        setLogs(getList(logsR.value.data, 'logs'));
      }

      if (predR.status === 'fulfilled') {
        setPrediction(
          pickLatestPrediction(getList(predR.value.data, 'predictions'))
        );
      }

      if (phaseR.status === 'fulfilled') {
        setPhase(phaseR.value.data?.data || null);
      }

      setLoading(false);
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  const events = useMemo(() => {
    const all = buildCalendarEvents({ cycles, logs, prediction, phase });
    const shown = new Map();

    for (const [key, list] of all) {
      const kept = list.filter((event) => SHOWN_TYPES.includes(event.type));
      if (kept.length) shown.set(key, kept);
    }

    return shown;
  }, [cycles, logs, prediction, phase]);

  function changeMonth(amount) {
    setMonth(
      (previous) =>
        new Date(previous.getFullYear(), previous.getMonth() + amount, 1)
    );
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <span className="eyebrow">YOUR CYCLE CALENDAR</span>
        <h1>Cycle calendar</h1>
        <p>
          Your recorded period days (red) and your estimated next
          period (green).
        </p>
      </header>

      {error && <div className="form-alert" role="alert">{error}</div>}

      <CalendarView
        events={events}
        month={month}
        onChangeMonth={changeMonth}
        loading={loading}
      />
    </div>
  );
}