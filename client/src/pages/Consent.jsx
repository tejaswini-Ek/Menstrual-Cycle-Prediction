
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, HeartPulse, Sparkles } from 'lucide-react';

export default function Consent() {
  const navigate = useNavigate();

  const [healthData, setHealthData] = useState(false);
  const [predictions, setPredictions] = useState(false);

  function continueToRegister() {
    sessionStorage.setItem(
      'cycle-health-consent',
      JSON.stringify({
        healthData,
        predictions,
        acceptedAt: new Date().toISOString(),
      })
    );

    navigate('/register');
  }

  return (
    <main className="consent-page">
      <section className="consent-card">
        <Link to="/" className="brand">
          <span className="brand-icon">
            <HeartPulse size={22} />
          </span>
          CycleCare
        </Link>

        <div className="consent-heading">
          <span className="consent-icon">
            <ShieldCheck size={28} />
          </span>

          <span className="eyebrow">YOUR PRIVACY MATTERS</span>

          <h1>You're in control of your health information.</h1>

          <p>
            Before you continue, review how your information may
            be used by the application.
          </p>
        </div>

        <div className="consent-item">
          <div className="consent-item-icon">
            <HeartPulse size={21} />
          </div>

          <div className="consent-item-content">
            <h2>Health tracking information</h2>

            <p>
              Cycle dates, symptoms, and daily wellbeing details
              can help you maintain a record of your experience.
            </p>

            <label className="consent-checkbox">
              <input
                type="checkbox"
                checked={healthData}
                onChange={(event) =>
                  setHealthData(event.target.checked)
                }
              />
              <span>
                I consent to providing health information for
                tracking features.
              </span>
            </label>
          </div>
        </div>

        <div className="consent-item">
          <div className="consent-item-icon">
            <Sparkles size={21} />
          </div>

          <div className="consent-item-content">
            <h2>Cycle estimates and insights</h2>

            <p>
              Information you submit may be processed by the
              application's prediction service to estimate cycle
              patterns and provide insights.
            </p>

            <label className="consent-checkbox">
              <input
                type="checkbox"
                checked={predictions}
                onChange={(event) =>
                  setPredictions(event.target.checked)
                }
              />
              <span>
                I consent to processing my submitted information
                for cycle estimates and insights.
              </span>
            </label>
          </div>
        </div>

        <div className="consent-notice">
          <ShieldCheck size={19} />

          <p>
            This page stores your choices in the current browser
            session only. Permanent consent records, data deletion,
            and privacy controls must be implemented and verified
            on the backend.
          </p>
        </div>

        <button
          className="btn btn-primary consent-continue"
          type="button"
          disabled={!healthData || !predictions}
          onClick={continueToRegister}
        >
          Continue to registration
        </button>

        <Link to="/" className="consent-back">
          Back to home
        </Link>
      </section>
    </main>
  );
}
