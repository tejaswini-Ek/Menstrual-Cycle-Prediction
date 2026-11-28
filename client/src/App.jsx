
import { Navigate, Route, Routes } from 'react-router-dom';

import { useAuth } from './context/AuthContext.jsx';
import AppLayout from './components/AppLayout';

import WelcomePage from './pages/Welcome';
import Login from './pages/Login';
import Register from './pages/Register';
import Consent from './pages/Consent';
import Dashboard from './pages/Dashboard';
import DailyLog from './pages/DailyLog';
import CycleHistory from './pages/CycleHistory';
import CyclePrediction from './pages/CyclePrediction';
import AgeGroupPrediction from './pages/AgeGroupPrediction';
import CycleCalendar from './pages/CycleCalendar';
import Profile from './pages/Profile';
import Insights from './pages/Insights';

function LoadingScreen() {
  return (
    <main className="loading-screen" role="status">
      <div className="loading-spinner" />
      <p>Loading your health space...</p>
    </main>
  );
}

function ProtectedLayout() {
  const { token, loading } = useAuth();

  if (loading) return <LoadingScreen />;

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return <AppLayout />;
}

function NotFound() {
  return (
    <main className="placeholder-page">
      <section className="placeholder-card">
        <h1>Page not found</h1>
        <p>The page you requested does not exist.</p>
        <a href="/" className="btn btn-primary">Back to home</a>
      </section>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<WelcomePage />} />
      <Route path="/consent" element={<Consent />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />

      <Route element={<ProtectedLayout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/log" element={<DailyLog />} />
        <Route path="/history" element={<CycleHistory />} />
        <Route path="/prediction" element={<CyclePrediction />} />
        <Route
          path="/age-group-prediction"
          element={<AgeGroupPrediction />}
        />
        <Route path="/calendar" element={<CycleCalendar />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/insights" element={<Insights />} />

        <Route path="/recommendations" element={<Insights />} />
        <Route path="/stress" element={<Insights />} />
      </Route>

      <Route path="/chat" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/notifications"
        element={<Navigate to="/dashboard" replace />}
      />
      <Route path="/learn" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
