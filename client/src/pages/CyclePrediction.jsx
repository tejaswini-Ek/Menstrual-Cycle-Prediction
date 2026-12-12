import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import toast from 'react-hot-toast';

import { cycleApi, predictionApi, getErrorMessage } from '../services/api';
import { formatDate, toDateInputValue } from '../utils/date';
import { formatPredictionWindow } from '../utils/prediction';
import PredictionTracker from '../components/PredictionTracker.jsx';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Plain-language names for the method chosen for the user's age group.
const METHOD_LABELS = {
  baseline_personal_mean: 'your own average cycle length',
  blend_extra_trees_with_personal_mean:
    'your own average combined with a model trained on research data',
  extra_trees: 'a model trained on research data',
};

function getCycles(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.cycles)) return data.cycles;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function formatServerDate(value) {
  if (typeof value !== 'string' || !value) return 'Not available';

  return DATE_ONLY.test(value.slice(0, 10))
    ? formatDate(`${value.slice(0, 10)}T12:00:00`)
    : formatDate(value);
}

// True when the whole predicted window is already in the past.
function windowHasPassed(range) {
  const latest =
    typeof range?.latest === 'string' ? range.latest.slice(0, 10) : '';

  return DATE_ONLY.test(latest) && latest < toDateInputValue();
}

function describeWindowMethod(method) {
  if (typeof method !== 'string' || !method) return null;

  if (method.startsWith('learned')) {
    return (
      'The range is learned from research data and is meant to cover ' +
      'most cycles. It is wider when recent cycles varied more.'
    );
  }

  return 'The range is the predicted date plus or minus 3 days.';
}

export function PredictionResult({ details }) {
  const range = details.predictionRange;
  const policy = details.ageGroupPolicy;
  const explanation = details.explanation;
  const anomaly = details.anomalyDetection;
  const windowText = formatPredictionWindow(range);
  const windowNote = describeWindowMethod(range?.method);
  const factors = Array.isArray(explanation?.factors)
    ? explanation.factors
    : [];
  const checks = Array.isArray(anomaly?.flaggedChecks)
    ? anomaly.flaggedChecks
    : [];
  const hasPatternResult =
    anomaly && !anomaly.error && typeof anomaly.cycleStatus === 'string';
  const showVariationLevel =
    hasPatternResult &&
    typeof anomaly.riskLevel === 'string' &&
    anomaly.riskLevel !== 'Unknown';

  return (
    <div className="page-stack" role="status">
      {windowHasPassed(range) && (
        <div className="notice-box">
          <Info size={18} />
          <p>
            This predicted window has already passed. If your period has
            started, add its start date in{' '}
            <Link className="text-link" to="/history">
              Cycle history
            </Link>{' '}
            so your next prediction uses it. If it has not started yet,
            cycles can run late, and the estimate will update once you record
            the new date.
          </p>
        </div>
      )}

      <section className="card prediction-result">
        <span className="eyebrow">YOUR ESTIMATE</span>
        <h2>Expected next period</h2>

        <div className="dashboard-metric-grid">
          <article className="dashboard-metric">
            <span className="metric-label">Most likely start date</span>
            <strong className="metric-value">
              {formatServerDate(details.predictedNextPeriod)}
            </strong>
          </article>

          <article className="dashboard-metric">
            <span className="metric-label">Expected window</span>
            <strong className="metric-value">
              {windowText || 'Not available'}
            </strong>
            {windowNote && (
              <span className="metric-caption">{windowNote}</span>
            )}
          </article>

          <article className="dashboard-metric">
            <span className="metric-label">Predicted cycle length</span>
            <strong className="metric-value">
              {Number.isFinite(details.predictedCycleLength)
                ? `${details.predictedCycleLength} days`
                : 'Not available'}
            </strong>
            {Number.isInteger(details.completedCyclesUsed) && (
              <span className="metric-caption">
                Based on {details.completedCyclesUsed} completed{' '}
                {details.completedCyclesUsed === 1 ? 'cycle' : 'cycles'}
              </span>
            )}
          </article>
        </div>
      </section>

      <section className="card">
        <span className="eyebrow">HOW THIS WAS WORKED OUT</span>
        <h2>About this estimate</h2>

        {details.ageGroup && (
          <p>
            <span className="prediction-chip">
              Age group {details.ageGroup}
            </span>
            {policy?.method && METHOD_LABELS[policy.method] && (
              <span className="prediction-inline">
                {' '}
                Method used: {METHOD_LABELS[policy.method]}.
              </span>
            )}
          </p>
        )}

        {factors.length > 0 && typeof explanation?.note === 'string' && (
          <p className="field-hint">{explanation.note}</p>
        )}

        {factors.length > 0 && (
          <ul className="prediction-list">
            {factors.map((factor) => (
              <li key={factor.factor}>{factor.text}</li>
            ))}
          </ul>
        )}

        {policy?.supportedByTrainingData === false &&
          typeof policy.note === 'string' && (
            <div className="notice-box">
              <Info size={18} />
              <p>{policy.note}</p>
            </div>
          )}

        {typeof explanation?.note === 'string' && (
          <p className="field-hint">{explanation.note}</p>
        )}
      </section>

      <section className="card">
        <span className="eyebrow">PATTERN CHECK</span>
        <h2>Your recent cycle pattern</h2>

        {!hasPatternResult && (
          <p>
            The pattern check is not available for this prediction right now.
          </p>
        )}

        {hasPatternResult && (
          <>
            <p>
              <span className="prediction-chip">{anomaly.cycleStatus}</span>
              {showVariationLevel && (
                <span className="prediction-inline">
                  {' '}
                  Variation level: {anomaly.riskLevel}
                </span>
              )}
            </p>

            {typeof anomaly.reason === 'string' && <p>{anomaly.reason}</p>}

            {checks.length > 0 && (
              <ul className="prediction-list">
                {checks.map((check) => (
                  <li key={check}>{check}</li>
                ))}
              </ul>
            )}

            {Number.isInteger(anomaly.cyclesUsed) && (
              <p className="field-hint">
                Based on your last {anomaly.cyclesUsed} recorded cycles. This
                simple check compares your cycles with each other and with a
                commonly used range. It is not a diagnosis.
              </p>
            )}
          </>
        )}
      </section>

      <p className="field-hint">
        {details.disclaimer ||
          'This is an estimated period date, not a medical diagnosis. ' +
          'Actual cycle dates may vary by a few days.'}
      </p>
    </div>
  );
}

export default function CyclePrediction() {
  const [cycleCount, setCycleCount] = useState(null);
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadCycleCount() {
      try {
        const response = await cycleApi.getAll();

        if (!cancelled) {
          setCycleCount(getCycles(response.data).length);
        }
      } catch {
        // Not critical: the server checks this again when predicting.
        if (!cancelled) setCycleCount(null);
      }
    }

    loadCycleCount();

    return () => {
      cancelled = true;
    };
  }, []);

  async function requestPrediction() {
    setBusy(true);
    setError('');
    setDetails(null);

    try {
      // The server uses your saved profile and cycle history.
      const response = await predictionApi.create({});
      const data = response.data?.predictionDetails;

      if (!data || typeof data !== 'object') {
        throw new Error('The server did not return usable prediction data.');
      }

      setDetails(data);
      toast.success('Prediction ready.');
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const needsMoreCycles = cycleCount !== null && cycleCount < 2;

  return (
    <div className="page-stack cycle-prediction-page">
      <header className="page-heading">
        <span className="eyebrow">CYCLE ESTIMATE</span>
        <h1>Cycle prediction</h1>
      </header>

      {error && (
        <div className="form-alert" role="alert">
          {error}{' '}
          <Link className="text-link" to="/history">
            Cycle history
          </Link>{' '}
          ·{' '}
          <Link className="text-link" to="/profile">
            Profile settings
          </Link>
        </div>
      )}

      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Get your estimate</h2>
            <p>
              {cycleCount === null
                ? 'Uses your saved cycle history.'
                : `You have ${cycleCount} saved period start ${cycleCount === 1 ? 'date' : 'dates'
                }.`}
            </p>
          </div>
        </div>

        {needsMoreCycles && (
          <div className="notice-box">
            <Info size={18} />
            <p>
              Add at least two period start dates in{' '}
              <Link className="text-link" to="/history">
                Cycle history
              </Link>{' '}
              to get an estimate.
            </p>
          </div>
        )}

        {!needsMoreCycles && cycleCount !== null && cycleCount < 4 && (
          <p className="field-hint">
            With four or more saved dates you also get a check of your
            recent cycle pattern.
          </p>
        )}

        <button
          className="btn btn-primary prediction-request-button"
          type="button"
          onClick={requestPrediction}
          disabled={busy || needsMoreCycles}
        >
          {busy ? 'Working it out…' : 'Get my prediction'}
        </button>
      </section>

      {details && <PredictionResult details={details} />}
      <PredictionTracker refreshKey={details} />
    </div>
  );
}