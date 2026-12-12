import axios from 'axios';

const baseURL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '');

export const api = axios.create({
  baseURL,
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Automatically attach JWT token
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem('cycle-health-token');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

// Error message helper
export function getErrorMessage(error) {
  if (error.response?.data?.message) {
    return error.response.data.message;
  }

  if (error.response?.data?.error) {
    return error.response.data.error;
  }

  if (error.code === 'ECONNABORTED') {
    return 'The server took too long to respond. Please try again.';
  }

  if (!error.response) {
    return 'Cannot connect to the backend. Check whether your server is running.';
  }

  return error.message || 'Something went wrong.';
}

// Authentication APIs
export const authApi = {
  status: () => api.get('/api/auth/status'),
  register: (payload) => api.post('/api/auth/register', payload),
  login: (payload) => api.post('/api/auth/login', payload),
  me: () => api.get('/api/auth/me'),
  profile: () => api.get('/api/auth/profile'),

  // Update user profile
  updateProfile: (payload) =>
    api.put('/api/auth/profile', payload),
};

// Cycle APIs
export const cycleApi = {
  create: (payload) => api.post('/api/cycles', payload),
  getAll: () => api.get('/api/cycles'),
  getLatest: () => api.get('/api/cycles/latest'),
  getCurrentPhase: () => api.get('/api/cycles/current-phase'),
  update: (id, payload) => api.put(`/api/cycles/${id}`, payload),
  remove: (id) => api.delete(`/api/cycles/${id}`),
};

// Daily Log APIs
export const dailyLogApi = {
  create: (payload) => api.post('/api/logs', payload),
  getAll: () => api.get('/api/logs'),
  getToday: () => api.get('/api/logs/today'),
  getStressIntelligence: () =>
    api.get('/api/logs/stress-intelligence'),
  update: (id, payload) => api.put(`/api/logs/${id}`, payload),
  remove: (id) => api.delete(`/api/logs/${id}`),
};

// Prediction APIs
export const predictionApi = {
  create: (payload) => api.post('/api/predictions', payload),
  list: () => api.get('/api/predictions'),
  accuracy: () => api.get('/api/predictions/accuracy'),
  recordActual: (id, actualPeriodDate) =>
    api.patch(`/api/predictions/${id}/actual`, { actualPeriodDate }),
};

// Recommendation APIs
export const recommendationApi = {
  get: () => api.get('/api/recommendations'),
};

// Account APIs (data export and deletion)
export const accountApi = {
  exportData: () => api.get('/api/account/export', { responseType: 'blob' }),
  remove: (password) => api.delete('/api/account', { data: { password } }),
};