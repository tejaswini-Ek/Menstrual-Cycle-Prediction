import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lightbulb, UserRound } from 'lucide-react';

import { recommendationApi, getErrorMessage } from '../services/api';

export function RecommendationsView({ data }) {
  const based = data.basedOn || {};

  return (
    <>
      <section className="card">
        <span className="feature-icon"><UserRound size={22} /></span>
        <span className="eyebrow">FOR YOUR AGE GROUP</span>
        <h2>
          {data.ageGroup ? `Age group: ${data.ageGuidance?.title}` : data.ageGuidance?.title}
        </h2>
        <p>{data.ageGuidance?.text}</p>
        {!data.ageGroup && (
          <Link to="/profile" className="text-link">Open profile settings</Link>
        )}
      </section>

      <section className="card">
        <span className="feature-icon"><Lightbulb size={22} /></span>
        <span className="eyebrow">BASED ON YOUR RECORDS</span>
        <h2>Suggestions for you</h2>
        <p className="field-hint">
          Built from {based.recentLogs ?? 0} daily log(s) in the last{' '}
          {based.logWindowDays ?? 14} days
          {based.hasCycleHistory ? ', your cycle history' : ''}
          {based.hasPatternCheck ? ' and your latest pattern check' : ''}.
        </p>

        <div className="record-list">
          {(data.recommendations || []).map((item) => (
            <article className="record-row" key={item.id}>
              <div className="record-main">
                <strong>{item.title}</strong>
                <span>{item.text}</span>
                <span className="field-hint">Why: {item.because}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

    </>
  );
}

export default function Recommendations() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    recommendationApi
      .get()
      .then((response) => active && setData(response.data))
      .catch((err) => active && setError(getErrorMessage(err)));

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="page-stack recommendations-page">
      <header className="page-heading">
        <span className="eyebrow">PERSONAL SUGGESTIONS</span>
        <h1>Recommendations</h1>
        <p>
          General wellness suggestions based on what you have recorded.
          They are not medical advice.
        </p>
      </header>

      {error && <div className="form-alert" role="alert">{error}</div>}
      {!data && !error && <section className="card" role="status">Loading...</section>}
      {data && <RecommendationsView data={data} />}
    </div>
  );
}