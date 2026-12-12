
import {
  Bell,
  CalendarDays,
  ClipboardList,
  Home,
  LogOut,
  Menu,
  Settings,
  Lightbulb,
  BookOpen,
  BarChart3,
  TrendingUp,
} from 'lucide-react';

import { useAuth } from "../context/AuthContext.jsx";
import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
// import { useAuth } from "../context/AuthContext.jsx";

const navigation = [
  { label: 'Dashboard', path: '/dashboard', icon: Home },
  { label: 'Daily Log', path: '/log', icon: ClipboardList },
  { label: 'Cycle Calendar', path: '/calendar', icon: CalendarDays },
  { label: 'Prediction', path: '/prediction', icon: TrendingUp },
  { label: 'Insights', path: '/insights', icon: BarChart3 },
  { label: 'Recommendations', path: '/recommendations', icon: Lightbulb },
  { label: 'Learn', path: '/learn', icon: BookOpen },
  { label: 'Profile', path: '/profile', icon: Settings },
];

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth > 760
  );
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function toggleSidebar() {
    setSidebarOpen((open) => !open);
  }

  function handleNavClick() {
    if (typeof window !== 'undefined' && window.innerWidth <= 760) {
      setSidebarOpen(false);
    }
  }

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  const displayName =
    user?.fullName || user?.name || user?.email || 'Your account';

  return (
    <div className={`app-layout ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
      {sidebarOpen && typeof window !== 'undefined' && window.innerWidth <= 760 && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`app-sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand-row">
          <NavLink to="/dashboard" className="brand">
            <span>Cycle</span><strong>Care</strong>
          </NavLink>
        </div>

        <nav className="sidebar-nav" aria-label="Application navigation">
          {navigation.map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              onClick={handleNavClick}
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
            className="icon-button sidebar-toggle"
            aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            aria-expanded={sidebarOpen}
            onClick={toggleSidebar}
          >
            <Menu size={22} />
          </button>

          <div className="topbar-spacer" />

          <div className="topbar-actions">
            <NavLink
              to="/notifications"
              className="topbar-notification"
              aria-label="Notifications"
            >
              <Bell size={20} />
            </NavLink>
            <NavLink
              to="/profile"
              className="topbar-avatar"
              aria-label="Open profile"
              title={displayName}
            >
              {displayName.charAt(0).toUpperCase()}
            </NavLink>
          </div>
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
