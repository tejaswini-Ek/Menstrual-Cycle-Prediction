import { useEffect, useState } from 'react';
import { cycleApi, dailyLogApi, getErrorMessage } from '../services/api';
import { formatDate } from '../utils/date';
import { getLogSymptoms } from '../utils/logFields';
import { getCycleStart, getLatestCycle } from '../utils/cycleFields';
import HealthSnapshot from '../components/HealthSnapshot.jsx';
import InsightCharts from '../components/InsightCharts.jsx';

function getRecords(data, key) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.[key])) return data[key];
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function SummaryCard({ label, value, description }) {
  return (
    <article className="dashboard-metric">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-caption">{description}</span>
    </article>
  );
}

export default function Insights() {
  const [cycles, setCycles] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function load() {
      const [cycleResult, logResult] = await Promise.allSettled([
        cycleApi.getAll(),
        dailyLogApi.getAll(),
      ]);

      if (!active) return;

      if (cycleResult.status === 'fulfilled') {
        setCycles(getRecords(cycleResult.value.data, 'cycles'));
      }

      if (logResult.status === 'fulfilled') {
        setLogs(getRecords(logResult.value.data, 'logs'));
      }

      if (
        cycleResult.status === 'rejected' &&
        logResult.status === 'rejected'
      ) {
        setError(getErrorMessage(cycleResult.reason));
      }

      setLoading(false);
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  const recordedLengths = cycles
    .map((cycle) => Number(cycle.cycleLength ?? cycle.length))
    .filter((length) => Number.isFinite(length) && length > 0);

  const averageLength = recordedLengths.length
    ? Math.round(
        recordedLengths.reduce((total, length) => total + length, 0) /
          recordedLengths.length
      )
    : null;

  const latestStart = getCycleStart(getLatestCycle(cycles));

  const symptomCounts = {};

  logs.forEach((log) => {
    getLogSymptoms(log).forEach((symptom) => {
      symptomCounts[symptom] = (symptomCounts[symptom] || 0) + 1;
    });
  });

  const topSymptoms = Object.entries(symptomCounts)
    .sort((first, second) => second[1] - first[1])
    .slice(0, 5);

  return (
    <div className="page-stack insights-page">
      <header className="page-heading">
        <h1>Insights</h1>
      </header>

      {error && (
        <div className="form-alert" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <section className="card" role="status">
          Loading your records...
        </section>
      ) : (
        <>
          <section className="card insights-section-card">
            <h2>Saved Cycle History</h2>
            <div className="dashboard-metric-grid">
              <SummaryCard
                label="Saved cycles"
                value={cycles.length}
                description="Cycle records returned by your account"
              />

              <SummaryCard
                label="Average recorded length"
                value={averageLength == null ? 'Unavailable' : `${averageLength} days`}
                description="Calculated from saved cycle lengths"
              />

              <SummaryCard
                label="Daily logs"
                value={logs.length}
                description="Health log records available"
              />

              <SummaryCard
                label="Most recent cycle start"
                value={latestStart ? formatDate(latestStart) : 'Unavailable'}
                description="Based on the latest returned cycle record"
              />
            </div>
          </section>

          <HealthSnapshot detailed iconless heading="Cycle Summary" />

          <InsightCharts
            cycles={cycles}
            logs={logs}
            heading="Daily Health Trends"
          />

          <section className="card insights-section-card">
            <h2>Health Insights</h2>

            {topSymptoms.length === 0 ? (
              <div className="empty-state">
                <h3>No symptom patterns available</h3>
                <p>
                  Record symptoms in your daily health log to see
                  a summary here.
                </p>
              </div>
            ) : (
              <div className="record-list">
                {topSymptoms.map(([symptom, count]) => (
                  <div className="record-row" key={symptom}>
                    <div className="record-main">
                      <strong>{symptom}</strong>
                      <span>
                        Recorded {count} {count === 1 ? 'time' : 'times'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="field-hint">
              These are counts of submitted records, not proof of a
              medical condition or a prediction of future symptoms.
            </p>
          </section>

          <section className="card insights-section-card">
            <h2>Next Steps</h2>

            <div className="dashboard-action-grid">
              <a className="dashboard-action-card" href="/log">
                <strong>Record daily symptoms</strong>
                <span>
                  Keep a consistent record of your experience.
                </span>
              </a>

              <a className="dashboard-action-card" href="/history">
                <strong>Review cycle history</strong>
                <span>
                  Check which cycle dates are already recorded.
                </span>
              </a>

              <a className="dashboard-action-card" href="/prediction">
                <strong>Request a cycle estimate</strong>
                <span>
                  Use the existing prediction service when ready.
                </span>
              </a>
            </div>
          </section>
        </>
      )}
    </div>
  );
}