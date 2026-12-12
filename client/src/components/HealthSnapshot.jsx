import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brain, ShieldCheck, Sun } from 'lucide-react';

import {
  cycleApi,
  dailyLogApi,
  predictionApi,
  getErrorMessage,
} from '../services/api';

// Loads the three "estimate" cards. Each one is fetched separately, so
// one failing (or having no data yet) never hides the others.
function useSnapshot() {
  const [state, setState] = useState({
    loading: true,
    phase: { status: 'loading' },
    stress: { status: 'loading' },
    pattern: { status: 'loading' },
  });

  useEffect(() => {
    let active = true;

    async function load() {
      const [phaseR, stressR, predR] = await Promise.allSettled([
        cycleApi.getCurrentPhase(),
        dailyLogApi.getStressIntelligence(),
        predictionApi.list(),
      ]);

      if (!active) return;

      // 404 / 400 from these endpoints mean "no data yet", not a failure.
      const toResult = (r, pick) => {
        if (r.status === 'fulfilled') {
          const value = pick(r.value.data);
          return value ? { status: 'ok', value } : { status: 'empty' };
        }
        const code = r.reason?.response?.status;
        if (code === 404 || code === 400) return { status: 'empty' };
        return { status: 'error', message: getErrorMessage(r.reason) };
      };

      setState({
        loading: false,
        phase: toResult(phaseR, (d) => d?.data || null),
        stress: toResult(stressR, (d) =>
          d && d.stressLevel != null ? d : null
        ),
        pattern: toResult(predR, (d) => {
          const list = Array.isArray(d)
            ? d
            : d?.predictions || d?.data || [];
          const withPattern = list
            .filter((p) => p?.anomalyDetection?.status)
            .sort(
              (a, b) =>
                new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
            );
          return withPattern[0]?.anomalyDetection || null;
        }),
      });
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  return state;
}

function Placeholder({ result, emptyText, linkTo, linkLabel }) {
  if (result.status === 'loading') return <p className="field-hint">Loading...</p>;
  if (result.status === 'error') {
    return <p className="field-hint">Could not load this right now.</p>;
  }
  return (
    <>
      <p className="field-hint">{emptyText}</p>
      <Link to={linkTo} className="text-link">{linkLabel}</Link>
    </>
  );
}

function SnapshotCard({ icon: Icon, label, value, children, iconless = false }) {
  return (
    <article className="dashboard-metric">
      {!iconless && <span className="metric-icon"><Icon size={21} /></span>}
      <span className="metric-label">{label}</span>
      {value != null && <strong className="metric-value">{value}</strong>}
      {children}
    </article>
  );
}

const PATTERN_HINT = {
  Regular: 'Your recent cycle lengths look consistent.',
  'Some variation': 'Your recent cycles vary somewhat.',
  'Irregular pattern': 'Your recent cycle lengths vary a lot.',
  'Not enough data': 'Record at least 3 cycles to see this.',
};

export default function HealthSnapshot({
  detailed = false,
  iconless = false,
  heading = 'Phase, stress and cycle pattern',
}) {
  const { phase, stress, pattern } = useSnapshot();
  return (
    <SnapshotView
      phase={phase}
      stress={stress}
      pattern={pattern}
      detailed={detailed}
      iconless={iconless}
      heading={heading}
    />
  );
}

export function SnapshotView({
  phase,
  stress,
  pattern,
  detailed,
  iconless = false,
  heading = 'Phase, stress and cycle pattern',
}) {
  const p = phase.value;
  const s = stress.value;
  const a = pattern.value;

  return (
    <section className="dashboard-section">
      <div className="section-title-row">
        <div>
          {!iconless && <span className="eyebrow">YOUR CURRENT ESTIMATES</span>}
          <h2>{heading}</h2>
        </div>
      </div>

      <div className="dashboard-metric-grid">
        <SnapshotCard
          icon={Sun}
          label="Estimated cycle phase"
          value={phase.status === 'ok' ? p.phase : null}
          iconless={iconless}
        >
          {phase.status === 'ok' ? (
            <span className="metric-caption">
              Cycle day {p.cycleDay} · confidence {Math.round(p.confidence * 100)}%
            </span>
          ) : (
            <Placeholder
              result={phase}
              emptyText="Add a cycle to see your estimated phase."
              linkTo="/history"
              linkLabel="Add a cycle"
            />
          )}
        </SnapshotCard>

        <SnapshotCard
          icon={Brain}
          label="Estimated stress"
          value={stress.status === 'ok' ? s.category : null}
          iconless={iconless}
        >
          {stress.status === 'ok' ? (
            <span className="metric-caption">
              Score {s.stressLevel} · trend: {s.trend}
            </span>
          ) : (
            <Placeholder
              result={stress}
              emptyText="Record a daily log with a stress level to see this."
              linkTo="/log"
              linkLabel="Add a daily log"
            />
          )}
        </SnapshotCard>

        <SnapshotCard
          icon={ShieldCheck}
          label="Cycle pattern"
          value={pattern.status === 'ok' ? a.status : null}
          iconless={iconless}
        >
          {pattern.status === 'ok' ? (
            <span className="metric-caption">
              {PATTERN_HINT[a.status] || a.reason}
            </span>
          ) : (
            <Placeholder
              result={pattern}
              emptyText="Get a cycle prediction to see your pattern check."
              linkTo="/prediction"
              linkLabel="Get a prediction"
            />
          )}
        </SnapshotCard>
      </div>

      {detailed && (
        <div className="card">
          {phase.status === 'ok' && (
            <>
              <h3>About your phase estimate</h3>
              <p>{p.explanation}</p>
              <p className="field-hint">
                Assumed cycle length {p.estimatedCycleLength} days, period
                length {p.estimatedPeriodLength} days, ovulation around day{' '}
                {p.estimatedOvulationDay}. This is a rule-based calculation
                from your own records, not a machine-learning prediction.
              </p>
            </>
          )}

          {stress.status === 'ok' && (
            <>
              <h3>About your stress estimate</h3>
              {stress.value.factors?.length > 0 && (
                <p>Contributing factors: {stress.value.factors.join(', ')}.</p>
              )}
              {stress.value.recommendations?.length > 0 && (
                <ul className="prediction-list">
                  {stress.value.recommendations.map((r, i) => (
                    <li key={i}>{typeof r === 'string' ? r : r.text || r.message}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {pattern.status === 'ok' && (
            <>
              <h3>About your pattern check</h3>
              <p>{a.reason}</p>
              {a.flaggedChecks?.length > 0 && (
                <ul className="prediction-list">
                  {a.flaggedChecks.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <p className="field-hint">
        These are estimates from the information you have recorded. They
        are suggestions, not a medical diagnosis. If something worries you,
        please speak to a doctor.
      </p>
    </section>
  );
}