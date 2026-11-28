
import {
  Activity,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  History,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from "../context/AuthContext.jsx";
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
// import { useAuth } from "../context/AuthContext.jsx";

const navigation = [
  { label: 'Dashboard', path: '/dashboard', icon: Home },
  { label: 'Daily health log', path: '/log', icon: ClipboardList },
  { label: 'Cycle history', path: '/history', icon: History },
  { label: 'Cycle prediction', path: '/prediction', icon: Sparkles },
  {
    label: 'Age-group prediction',
    path: '/age-group-prediction',
    icon: Activity,
  },
  { label: 'Cycle calendar', path: '/calendar', icon: CalendarDays },
  { label: 'Insights', path: '/insights', icon: HeartPulse },
  { label: 'Health assistant', path: '/chat', icon: MessageCircle },
  { label: 'Profile settings', path: '/profile', icon: Settings },
];

export default function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  const displayName =
    user?.fullName || user?.name || user?.email || 'Your account';

  return (
    <div className="app-layout">
      {mobileOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`app-sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand-row">
          <NavLink to="/dashboard" className="brand">
            <span className="brand-icon">
              <HeartPulse size={22} />
            </span>
            CycleCare
          </NavLink>

          <button
            type="button"
            className="icon-button mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-caption">YOUR HEALTH SPACE</div>

        <nav className="sidebar-nav" aria-label="Application navigation">
          {navigation.map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `sidebar-link ${isActive ? 'sidebar-link-active' : ''}`
              }
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="user-avatar">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="sidebar-user-text">
              <strong>{displayName}</strong>
              <span>Personal account</span>
            </div>
          </div>

          <button className="sidebar-link logout-button" onClick={signOut}>
            <LogOut size={19} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={22} />
          </button>

          <div className="topbar-title">
            <span>YOUR PERSONAL HEALTH SPACE</span>
            <strong>Care for yourself, one day at a time.</strong>
          </div>

          <NavLink to="/calendar" className="topbar-calendar">
            <CalendarDays size={18} />
            <span>Cycle calendar</span>
          </NavLink>
        </header>

        <main className="app-content">
          <Outlet />
        </main>

        <footer className="app-footer">
          CycleCare provides informational estimates, not medical diagnoses.
        </footer>
      </div>
    </div>
  );
}
