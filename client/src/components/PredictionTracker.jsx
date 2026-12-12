import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Target } from 'lucide-react';
import toast from 'react-hot-toast';

import { predictionApi, getErrorMessage } from '../services/api';
import { formatDate, toDateInputValue } from '../utils/date';
import { formatPredictionWindow } from '../utils/prediction';

const utcDate = (value) => formatDate(value, { timeZone: 'UTC' });

function describeError(days) {
  if (days === 0) return 'Your period started on the predicted date.';
  const n = Math.abs(days);
  const unit = n === 1 ? 'day' : 'days';
  return days > 0
    ? `Your period started ${n} ${unit} later than predicted.`
    : `Your period started ${n} ${unit} earlier than predicted.`;
}

function biasText(mean) {
  if (mean == null || Math.abs(mean) < 0.5) {
    return 'No clear tendency to be early or late.';
  }
  const n = Math.abs(mean);
  return mean > 0
    ? `On average your periods started about ${n} days later than predicted.`
    : `On average your periods started about ${n} days earlier than predicted.`;
}

export function AccuracyCard({ accuracy, note, loaded }) {
  return (
    <section className="card">
      <span className="feature-icon"><Target size={22} /></span>
      <h2>How accurate were the estimates for you?</h2>

      {!loaded ? (
        <p className="field-hint">Loading...</p>
      ) : !accuracy ? (
        <p>
          No results yet. When your period starts, record the date below
          and this card will show how close the estimates were. Nothing
          is shown until you have recorded at least one result.
        </p>
      ) : (
        <>
          <div className="dashboard-metric-grid">
            <article className="dashboard-metric">
              <span className="metric-label">Results recorded</span>
              <strong className="metric-value">{accuracy.recordedResults}</strong>
            </article>
            <article className="dashboard-metric">
              <span className="metric-label">Average miss</span>
              <strong className="metric-value">
                {accuracy.meanAbsoluteErrorDays} days
              </strong>
            </article>
            <article className="dashboard-metric">
              <span className="metric-label">Within 3 days</span>
              <strong className="metric-value">{accuracy.within3DaysPct}%</strong>
            </article>
            <article className="dashboard-metric">
              <span className="metric-label">Inside the window</span>
              <strong className="metric-value">
                {accuracy.withinWindowPct == null
                  ? 'n/a'
                  : `${accuracy.withinWindowPct}%`}
              </strong>
            </article>
          </div>
          <p>{biasText(accuracy.meanSignedErrorDays)}</p>
          {note && <p className="field-hint">{note}</p>}
          <p className="field-hint">
            Calculated only from the dates you recorded. It describes past
            estimates and is not a medical measure.
          </p>
        </>
      )}
    </section>
  );
}

function PredictionRow({ prediction, onSaved }) {
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);
  const feedback = prediction.feedback;
  const recorded = feedback?.actualPeriodDate;
  const windowText = formatPredictionWindow(prediction.predictionRange);

  async function save(event) {
    event.preventDefault();
    if (!date) return;
    setSaving(true);
    try {
      const response = await predictionApi.recordActual(prediction._id, date);
      toast.success(response.data?.summary || 'Saved.');
      setDate('');
      await onSaved();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="record-row">
      <div className="record-main">
        <strong>Estimated start: {utcDate(prediction.predictedNextPeriod)}</strong>
        <span>
          {windowText ? `Window: ${windowText}. ` : ''}
          Made on {formatDate(prediction.createdAt)}.
        </span>

        {recorded && (
          <span>
            Actual start: {utcDate(recorded)}.{' '}
            {Number.isFinite(feedback.predictionError) &&
              describeError(feedback.predictionError)}
            {feedback.withinWindow === true && ' It was inside the window.'}
            {feedback.withinWindow === false && ' It was outside the window.'}
          </span>
        )}

        <form onSubmit={save} className="prediction-inline">
          <label htmlFor={`actual-${prediction._id}`} className="field-hint">
            {recorded ? 'Correct the actual start date' : 'My period started on'}
          </label>
          <input
            id={`actual-${prediction._id}`}
            type="date"
            value={date}
            max={toDateInputValue()}
            onChange={(event) => setDate(event.target.value)}
          />
          <button
            className="btn btn-secondary"
            type="submit"
            disabled={!date || saving}
          >
            {saving ? 'Saving…' : recorded ? 'Update' : 'Save'}
          </button>
        </form>
      </div>
    </article>
  );
}

export function TrackerView({ predictions, accuracy, note, loaded, error, onSaved }) {
  return (
    <>
      <AccuracyCard accuracy={accuracy} note={note} loaded={loaded} />

      <section className="card">
        <h2>Your recent estimates</h2>
        {error && <div className="form-alert" role="alert">{error}</div>}

        {loaded && predictions.length === 0 ? (
          <p>No estimates yet. Press “Get my prediction” above to make one.</p>
        ) : (
          <div className="record-list">
            {predictions.map((prediction) => (
              <PredictionRow
                key={prediction._id}
                prediction={prediction}
                onSaved={onSaved}
              />
            ))}
          </div>
        )}

        <p className="field-hint">
          After you record the real start date, also add that cycle in{' '}
          <Link to="/history" className="text-link">cycle history</Link> so
          future estimates use it.
        </p>
      </section>
    </>
  );
}

export default function PredictionTracker({ refreshKey = 0 }) {
  const [state, setState] = useState({
    predictions: [], accuracy: null, note: null, loaded: false, error: '',
  });

  const load = useCallback(async () => {
    const [listR, accR] = await Promise.allSettled([
      predictionApi.list(),
      predictionApi.accuracy(),
    ]);

    setState({
      predictions:
        listR.status === 'fulfilled'
          ? (listR.value.data?.predictions || [])
              .filter((p) => p?.predictedNextPeriod)
              .slice(0, 5)
          : [],
      accuracy:
        accR.status === 'fulfilled' ? accR.value.data?.accuracy || null : null,
      note: accR.status === 'fulfilled' ? accR.value.data?.note || null : null,
      loaded: true,
      error:
        listR.status === 'rejected' ? getErrorMessage(listR.reason) : '',
    });
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  return <TrackerView {...state} onSaved={load} />;
}