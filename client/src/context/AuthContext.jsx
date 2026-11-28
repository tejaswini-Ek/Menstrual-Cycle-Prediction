
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { authApi } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(
    () => sessionStorage.getItem('cycle-health-token')
  );

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));

  const logout = useCallback(() => {
    sessionStorage.removeItem('cycle-health-token');
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  // Refresh logged-in user
  const refreshUser = useCallback(async () => {
    const savedToken = sessionStorage.getItem('cycle-health-token');

    if (!savedToken) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return null;
    }

    try {
      const response = await authApi.me();
      const currentUser = response.data.user ?? response.data;

      setUser(currentUser);
      setToken(savedToken);

      return currentUser;
    } catch (error) {
      if (
        error.response?.status === 401 ||
        error.response?.status === 403
      ) {
        sessionStorage.removeItem('cycle-health-token');
        setToken(null);
        setUser(null);
      }

      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  // Initialize authentication
  useEffect(() => {
    let active = true;

    async function initialize() {
      if (!sessionStorage.getItem('cycle-health-token')) {
        setLoading(false);
        return;
      }

      try {
        const response = await authApi.me();

        if (active) {
          setUser(response.data.user ?? response.data);
        }
      } catch (error) {
        if (
          active &&
          [401, 403].includes(error.response?.status)
        ) {
          sessionStorage.removeItem('cycle-health-token');
          setToken(null);
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, []);

  // Login
  const login = useCallback(async (credentials) => {
    const response = await authApi.login(credentials);
    const data = response.data;

    if (!data.token) {
      throw new Error(
        'The server did not return an authentication token.'
      );
    }

    sessionStorage.setItem('cycle-health-token', data.token);
    setToken(data.token);
    setUser(data.user ?? null);

    return data;
  }, []);

  // Register
  const register = useCallback(async (details) => {
    const response = await authApi.register(details);
    const data = response.data;

    if (!data.token) {
      throw new Error(
        'Registration succeeded without returning a token.'
      );
    }

    sessionStorage.setItem('cycle-health-token', data.token);
    setToken(data.token);
    setUser(data.user ?? null);

    return data;
  }, []);

  // Update profile
  const updateProfile = useCallback(async (profileData) => {
    const response = await authApi.updateProfile(profileData);

    const updatedUser = response.data.user;

    if (!updatedUser) {
      throw new Error('Updated user information was not returned.');
    }

    setUser(updatedUser);

    return updatedUser;
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      login,
      register,
      logout,
      refreshUser,
      updateProfile,
      isAuthenticated: Boolean(token),
    }),
    [
      token,
      user,
      loading,
      login,
      register,
      logout,
      refreshUser,
      updateProfile,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
