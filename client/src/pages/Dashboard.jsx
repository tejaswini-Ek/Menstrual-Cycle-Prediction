import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Heart,
} from 'lucide-react';

import { useAuth } from '../context/AuthContext.jsx';
import {
  cycleApi,
  predictionApi,
  recommendationApi,
  getErrorMessage,
} from '../services/api';
import { getCycleStart, getLatestCycle } from '../utils/cycleFields';
import { pickLatestPrediction } from '../utils/calendarEvents';
import { formatDate } from '../utils/date';
import { cycleLengthSeries } from '../utils/chartData';

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function daysUntil(value) {
  if (!value) return null;

  const target = new Date(value);
  const today = new Date();

  if (Number.isNaN(target.getTime())) return null;

  const targetDay = Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth(),
    target.getUTCDate()
  );
  const todayDay = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate()
  );

  return Math.round((targetDay - todayDay) / 86400000);
}

function normalizePhase(value) {
  if (typeof value !== 'string') return null;

  const phase = value.toLowerCase();
  if (phase.includes('menstrual') || phase === 'menstruation') {
    return 'Menstruation';
  }
  if (phase.includes('follicular')) return 'Follicular';
  if (phase.includes('ovulation')) return 'Ovulation';
  if (phase.includes('luteal')) return 'Luteal';
  return null;
}

function CycleHistoryChart({ cycles }) {
  const series = cycleLengthSeries(cycles);

  if (series.values.length === 0) {
    return (
      <div className="dashboard-history-empty">
        No cycle history available
      </div>
    );
  }

  const width = 1000;
  const height = 132;
  const left = 46;
  const right = 46;
  const top = 18;
  const bottom = 30;
  const values = series.values;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const points = values.map((value, index) => {
    const x =
      values.length === 1
        ? width / 2
        : left + (index / (values.length - 1)) * chartWidth;
    const y =
      top +
      ((max - value) / range) * chartHeight * 0.75 +
      chartHeight * 0.125;
    return { x, y, value };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <div
      className="dashboard-history-chart"
      role="img"
      aria-label={`Cycle history chart. ${series.values.length} cycle records.`}
    >
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {[0, 1, 2].map((line) => {
          const x = left + (line / 2) * chartWidth;
          return (
            <line
              key={line}
              className="dashboard-chart-grid"
              x1={x}
              y1={top}
              x2={x}
              y2={height - bottom}
            />
          );
        })}
        <polyline className="dashboard-chart-line" points={polyline} />
        {points.map((point, index) => (
          <circle
            key={`${series.labels[index]}-${index}`}
            className="dashboard-chart-point"
            cx={point.x}
            cy={point.y}
            r="7"
          />
        ))}
        {series.labels.map((label, index) => {
          const point = points[index];
          return (
            <text
              key={`${label}-${index}`}
              className="dashboard-chart-label"
              x={point.x}
              y={height - 8}
              textAnchor={
                index === 0
                  ? 'start'
                  : index === series.labels.length - 1
                    ? 'end'
                    : 'middle'
              }
            >
              {label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();

  const [cycles, setCycles] = useState([]);
  const [prediction, setPrediction] = useState(null);
  const [phase, setPhase] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const [
        cyclesResult,
        predictionResult,
        phaseResult,
        recommendationsResult,
      ] = await Promise.allSettled([
        cycleApi.getAll(),
        predictionApi.list(),
        cycleApi.getCurrentPhase(),
        recommendationApi.get(),
      ]);

      if (!active) return;

      if (cyclesResult.status === 'fulfilled') {
        setCycles(getList(cyclesResult.value.data));
      }

      if (predictionResult.status === 'fulfilled') {
        setPrediction(
          pickLatestPrediction(predictionResult.value.data?.predictions)
        );
      }

      if (phaseResult.status === 'fulfilled') {
        setPhase(phaseResult.value.data?.data || phaseResult.value.data || null);
      }

      if (recommendationsResult.status === 'fulfilled') {
        setRecommendations(recommendationsResult.value.data || null);
      }

      if (cyclesResult.status === 'rejected') {
        setError(getErrorMessage(cyclesResult.reason));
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

  const latestCycle = getLatestCycle(cycles);
  const cycleStart = getCycleStart(latestCycle);

  const nextPeriod = prediction?.predictedNextPeriod;
  const nextPeriodInDays = daysUntil(nextPeriod);

  let cycleDay = phase?.cycleDay ?? null;
  if (cycleDay == null && cycleStart) {
    const elapsed = daysUntil(cycleStart);
    if (elapsed != null) {
      cycleDay = elapsed < 0 ? null : elapsed + 1;
    }
  }

  const activePhase =
    normalizePhase(phase?.phase) ||
    normalizePhase(phase?.cyclePhase);
  const phaseNames = [
    'Menstruation',
    'Follicular',
    'Ovulation',
    'Luteal',
  ];
  const firstRecommendation =
    recommendations?.recommendations?.find((item) => item?.text);

  return (
    <div className="page-stack dashboard-page">
      <header className="dashboard-heading">
        <div>
          <h1>Welcome back, {name}!</h1>
          <p>
            Take care of yourself <Heart size={16} aria-hidden="true" />
          </p>
        </div>
      </header>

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
          <section className="cycle-summary-card" aria-label="Cycle summary">
            <div className="cycle-summary-item">
              <span>Today's Cycle Day</span>
              <strong>{cycleDay ?? '—'}</strong>
            </div>
            <div className="cycle-summary-divider" />
            <div className="cycle-summary-item">
              <span>Next Period</span>
              <strong>
                {nextPeriodInDays != null && nextPeriodInDays >= 0
                  ? `in ${nextPeriodInDays} ${nextPeriodInDays === 1 ? 'day' : 'days'}`
                  : 'Not available'}
              </strong>
              <small>{formatDate(nextPeriod)}</small>
            </div>
          </section>

          <section className="dashboard-card cycle-overview-card">
            <div className="dashboard-card-header">
              <h2>Your Cycle Overview</h2>
              <Link to="/calendar" className="dashboard-card-link">
                View Calendar <ArrowRight size={18} />
              </Link>
            </div>

            <div className="cycle-timeline">
              <div className="cycle-timeline-track">
                {phaseNames.map((phaseName) => (
                  <span
                    key={phaseName}
                    className={`cycle-timeline-point ${
                      activePhase === phaseName
                        ? 'cycle-timeline-point-active'
                        : ''
                    }`}
                  />
                ))}
              </div>
              <div className="cycle-timeline-labels">
                {phaseNames.map((phaseName) => (
                  <span
                    key={phaseName}
                    className={
                      activePhase === phaseName
                        ? 'cycle-timeline-label-active'
                        : ''
                    }
                  >
                    {phaseName}
                  </span>
                ))}
              </div>
            </div>
          </section>

          <section className="dashboard-card cycle-history-card">
            <div className="dashboard-card-header">
              <h2>Cycle History</h2>
              <Link to="/history" className="dashboard-card-link">
                View Details <ArrowRight size={18} />
              </Link>
            </div>
            <CycleHistoryChart cycles={cycles} />
          </section>

          <section className="dashboard-wellness-card">
            <div>
              <span>Wellness Tip</span>
              <h2>
                {firstRecommendation?.title || 'Your health recommendations'}
              </h2>
              <p>
                {firstRecommendation?.text ||
                  'Personal wellness suggestions will appear here once your records are available.'}
              </p>
            </div>
            <Link to="/recommendations" className="dashboard-card-link">
              Learn More <ArrowRight size={16} />
            </Link>
          </section>

        </>
      )}
    </div>
  );
}