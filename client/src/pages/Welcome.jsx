
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  HeartPulse,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

const features = [
  {
    icon: CalendarDays,
    title: 'Cycle tracking',
    description:
      'Keep period dates and cycle history organized in one place.',
  },
  {
    icon: Activity,
    title: 'Cycle predictions',
    description:
      'Explore cycle estimates using the information you record.',
  },
  {
    icon: HeartPulse,
    title: 'Daily wellbeing',
    description:
      'Record symptoms, bleeding, stress, sleep, and mood.',
  },
  {
    icon: Sparkles,
    title: 'Personal insights',
    description:
      'Review your saved records and explore patterns over time.',
  },
];

export default function Welcome() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <Link to="/" className="brand">
          <span className="brand-icon">
            <HeartPulse size={23} />
          </span>
          CycleCare
        </Link>

        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#features">Features</a>
          <a href="#privacy">Privacy</a>
          <Link to="/login" className="nav-login">Log in</Link>
          <Link to="/register" className="btn btn-primary">
            Get started <ArrowRight size={17} />
          </Link>
        </nav>
      </header>

      <section className="hero-section">
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={15} />
            YOUR PERSONAL MENSTRUAL HEALTH COMPANION
          </div>

          <h1>
            Understand your cycle.
            <span> Care for yourself.</span>
          </h1>

          <p className="hero-description">
            Track menstrual health, record daily symptoms, and
            explore cycle patterns with AI-assisted insights
            designed to help you understand your body.
          </p>

          <div className="hero-actions">
            <Link to="/register" className="btn btn-primary">
              Start your journey <ArrowRight size={18} />
            </Link>
            <a href="#features" className="btn btn-secondary">
              Explore features
            </a>
          </div>

          <div className="trust-note" id="privacy">
            <ShieldCheck size={19} />
            <span>
              You choose what information to share. Predictions
              are estimates, not medical diagnoses.
            </span>
          </div>
        </div>

        <div className="hero-visual">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />

          <div className="cycle-preview">
            <div className="preview-top">
              <div>
                <span className="preview-label">YOUR CYCLE</span>
                <h2>Your health, your journey</h2>
              </div>
              <span className="preview-icon">
                <HeartPulse size={22} />
              </span>
            </div>

            <div className="cycle-circle">
              <div className="circle-inner">
                <span className="circle-small">YOUR WELLBEING</span>
                <strong>One day</strong>
                <span className="circle-caption">at a time</span>
              </div>
            </div>

            <div className="preview-bottom">
              <span className="preview-dot" />
              <span>
                Start tracking to build your personal cycle history.
              </span>
            </div>
          </div>

          <div className="floating-note floating-note-top">
            <CalendarDays size={18} />
            <div>
              <strong>Cycle calendar</strong>
              <span>Keep your dates organized</span>
            </div>
          </div>

          <div className="floating-note floating-note-bottom">
            <Sparkles size={18} />
            <div>
              <strong>Personal insights</strong>
              <span>Explore your recorded patterns</span>
            </div>
          </div>
        </div>
      </section>

      <section className="features-section" id="features">
        <div className="section-heading">
          <span className="eyebrow">MADE FOR YOUR WELLBEING</span>
          <h2>Everything in one caring space</h2>
          <p>
            Simple tools to record your experience and understand
            your cycle over time.
          </p>
        </div>

        <div className="feature-grid">
          {features.map(({ icon: Icon, title, description }) => (
            <article className="feature-card" key={title}>
              <span className="feature-icon">
                <Icon size={23} />
              </span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="closing-section">
        <div>
          <span className="eyebrow">YOUR HEALTH, YOUR JOURNEY</span>
          <h2>Start with what you know.</h2>
          <p>
            Begin with your account and add cycle information
            when you are ready.
          </p>
        </div>

        <Link to="/register" className="btn btn-primary">
          Create your account <ArrowRight size={18} />
        </Link>
      </section>

      <footer className="landing-footer">
        <Link to="/" className="brand">
          <span className="brand-icon">
            <HeartPulse size={19} />
          </span>
          CycleCare
        </Link>

        <p>
          Health estimates are informational only and do not
          replace advice from a qualified healthcare professional.
        </p>

        <span>© {new Date().getFullYear()} CycleCare</span>
      </footer>
    </main>
  );
}
