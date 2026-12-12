
import { HeartPulse, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function AuthLayout({
  children,
  title,
  subtitle,
  className = '',
  showFooter = true,
}) {
  return (
    <main className={`auth-layout ${className}`.trim()}>
      <aside className="auth-aside">
        <Link to="/" className="brand">
          <span className="brand-icon">
            <HeartPulse size={23} />
          </span>
          CycleCare
        </Link>

        <div className="auth-aside-content">
          <span className="eyebrow">YOUR WELLBEING MATTERS</span>

          <h1>
            A more thoughtful way to understand your cycle.
          </h1>

          <p>
            Keep your cycle history, daily logs, and personal
            health insights together in one place.
          </p>

          <div className="auth-trust">
            <ShieldCheck size={21} />
            <span>
              You control the information you choose to share.
            </span>
          </div>
        </div>

        <p className="auth-aside-footer">
          CycleCare provides informational estimates, not medical
          diagnoses.
        </p>
      </aside>

      <section className="auth-main">
        <div className="auth-mobile-brand">
          <Link to="/" className="brand">
            <span className="brand-icon">
              <HeartPulse size={21} />
            </span>
            CycleCare
          </Link>
        </div>

        <div className="auth-form-card">
          <div className="eyebrow">WELCOME TO CYCLECARE</div>
          <h2>{title}</h2>
          <p className="auth-subtitle">{subtitle}</p>
          {children}
        </div>

        {showFooter && (
          <p className="auth-footer">
            Your health journey deserves care and understanding.
          </p>
        )}
      </section>
    </main>
  );
}
