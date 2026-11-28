
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  Sparkles,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import { cycleApi, dailyLogApi, getErrorMessage } from '../services/api';
import { formatDate } from '../utils/date';

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.logs)) return data.logs;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function MetricCard({ icon: Icon, title, value, caption }) {
  return (
    <article className="dashboard-metric">
      <span className="metric-icon">
        <Icon size={21} />
      </span>
      <span className="metric-label">{title}</span>
      <strong className="metric-value">{value}</strong>
      <span className="metric-caption">{caption}</span>
    </article>
  );
}

export default function Dashboard() {
  const { user } = useAuth();

  const [logs, setLogs] = useState([]);
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const [logsResult, cyclesResult] = await Promise.allSettled([
        dailyLogApi.getAll(),
        cycleApi.getAll(),
      ]);

      if (!active) return;

      if (logsResult.status === 'fulfilled') {
        setLogs(getList(logsResult.value.data));
      }

      if (cyclesResult.status === 'fulfilled') {
        setCycles(getList(cyclesResult.value.data));
      }

      if (
        logsResult.status === 'rejected' &&
        cyclesResult.status === 'rejected'
      ) {
        setError(getErrorMessage(logsResult.reason));
      }

      setLoading(false);
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  const name =
    user?.fullName || user?.name || user?.email?.split('@')[0] || 'there';

  const latestCycle = cycles[cycles.length - 1];
  const latestLog = logs[0];

  const cycleStart =
    latestCycle?.startDate ||
    latestCycle?.cycleStartDate ||
    latestCycle?.periodStartDate;

  const cycleLength =
    latestCycle?.cycleLength ||
    latestCycle?.length;

  const nextPeriod =
    latestCycle?.predictedNextPeriod ||
    latestCycle?.nextPeriodDate;

  return (
    <div className="page-stack">
      <section className="dashboard-welcome">
        <div>
          <span className="eyebrow">YOUR PERSONAL OVERVIEW</span>
          <h1>Hello, {name}.</h1>
          <p>
            Take a moment to check in with yourself and review
            the information you have recorded.
          </p>
        </div>

        <div className="welcome-decoration">
          <HeartPulse size={38} />
        </div>
      </section>

      {error && (
        <div className="form-alert" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <section className="card" role="status">
          Loading your dashboard...
        </section>
      ) : (
        <>
          <section className="dashboard-metric-grid">
            <MetricCard
              icon={CalendarDays}
              title="Last cycle started"
              value={formatDate(cycleStart)}
              caption="Based on your saved cycle history"
            />

            <MetricCard
              icon={Activity}
              title="Recorded cycle length"
              value={cycleLength ? `${cycleLength} days` : 'Not available'}
              caption="From your latest cycle record"
            />

            <MetricCard
              icon={Sparkles}
              title="Next period estimate"
              value={formatDate(nextPeriod)}
              caption="Only available if a prediction was saved"
            />

            <MetricCard
              icon={ClipboardList}
              title="Health logs"
              value={String(logs.length)}
              caption="Records returned by the backend"
            />
          </section>

          <section className="dashboard-section">
            <div className="section-title-row">
              <div>
                <span className="eyebrow">QUICK ACTIONS</span>
                <h2>What would you like to do?</h2>
              </div>
            </div>

            <div className="dashboard-action-grid">
              <Link to="/log" className="dashboard-action-card">
                <span className="feature-icon">
                  <ClipboardList size={23} />
                </span>
                <strong>Record daily health</strong>
                <span>Log symptoms, bleeding, mood, and stress.</span>
                <ArrowRight size={18} />
              </Link>

              <Link to="/prediction" className="dashboard-action-card">
                <span className="feature-icon">
                  <Sparkles size={23} />
                </span>
                <strong>Predict your cycle</strong>
                <span>Submit cycle details for an estimate.</span>
                <ArrowRight size={18} />
              </Link>

              <Link to="/history" className="dashboard-action-card">
                <span className="feature-icon">
                  <CalendarDays size={23} />
                </span>
                <strong>Review cycle history</strong>
                <span>View the cycle records you have saved.</span>
                <ArrowRight size={18} />
              </Link>
            </div>
          </section>

          <section className="dashboard-section">
            <div className="section-title-row">
              <div>
                <span className="eyebrow">RECENT ACTIVITY</span>
                <h2>Your latest health logs</h2>
              </div>
              <Link to="/log" className="text-link">
                View logs <ArrowRight size={16} />
              </Link>
            </div>

            {logs.length === 0 ? (
              <div className="empty-state">
                <ClipboardList size={30} />
                <h3>No health logs yet</h3>
                <p>
                  Your saved health records will appear here when
                  the backend returns them.
                </p>
                <Link to="/log" className="btn btn-primary">
                  Add a health log
                </Link>
              </div>
            ) : (
              <div className="record-list">
                {logs.slice(0, 5).map((log, index) => (
                  <article
                    className="record-row"
                    key={log._id || log.id || index}
                  >
                    <span className="record-icon">
                      <HeartPulse size={20} />
                    </span>
                    <div className="record-main">
                      <strong>
                        {formatDate(log.date || log.logDate || log.createdAt)}
                      </strong>
                      <span>
                        {log.symptoms?.length
                          ? (Array.isArray(log.symptoms)
                              ? log.symptoms.join(', ')
                              : log.symptoms)
                          : 'No symptoms recorded'}
                      </span>
                    </div>
                    <span className="record-detail">
                      {log.stressLevel != null
                        ? `Stress: ${log.stressLevel}`
                        : ''}
                    </span>
                  </article>
                ))}
              </div>
            )}
          </section>

          {latestLog && (
            <p className="field-hint">
              Recent information is based on records available from
              your account. Missing records may mean that no data
              has been saved yet.
            </p>
          )}
        </>
      )}
    </div>
  );
}
