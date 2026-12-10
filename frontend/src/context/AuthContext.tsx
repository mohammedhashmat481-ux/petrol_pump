import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { User } from '../types/index.js';
import { api, clearApiCache, isAbortError, subscribeUnauthorized } from '../api/client.js';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('ppms_token'));
  const [loading, setLoading] = useState<boolean>(Boolean(localStorage.getItem('ppms_token')));
  const skipNextFetchRef = useRef<boolean>(false);

  const logout = useCallback(() => {
    clearApiCache();
    localStorage.removeItem('ppms_token');
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  const fetchProfile = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await api.get<User>('/auth/me', { signal });
      if (!signal?.aborted) {
        setUser(data);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      console.warn('Failed to fetch user profile:', err);
      logout();
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [logout]);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      logout();
    });
  }, [logout]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    // Login already returns the authenticated user profile; avoid redundant /auth/me fetch
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    fetchProfile(controller.signal);
    return () => controller.abort();
  }, [token, fetchProfile]);

  const login = useCallback((newToken: string, newUser: User) => {
    clearApiCache();
    skipNextFetchRef.current = true;
    localStorage.setItem('ppms_token', newToken);
    setUser(newUser);
    setToken(newToken);
    setLoading(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    await fetchProfile();
  }, [fetchProfile]);

  const contextValue = useMemo<AuthContextType>(
    () => ({
      user,
      token,
      loading,
      login,
      logout,
      refreshProfile
    }),
    [user, token, loading, login, logout, refreshProfile]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
