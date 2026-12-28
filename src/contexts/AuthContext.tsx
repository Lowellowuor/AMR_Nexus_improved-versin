import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, configureApiClient } from '@/src/api/client';
import { API_ENDPOINTS } from '@/src/api/endpoints';
import { queryClient } from '@/src/lib/queryClient';
import { clearOfflineQueue } from '@/src/lib/offlineQueue';
import type {
  AuthUser,
  BootstrapAdminRequest,
  ChangePasswordRequest,
  ForceChangePasswordRequest,
  LoginRequest,
  LoginResponse,
  LoginResult,
} from '@/src/types/auth';

const SESSION_ENDED_MESSAGE = 'Your session ended. Please sign in again.';

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessionMessage: string | null;
  clearSessionMessage: () => void;
  login: (credentials: LoginRequest) => Promise<LoginResult>;
  bootstrapAdmin: (payload: BootstrapAdminRequest) => Promise<AuthUser>;
  logout: () => void;
  logoutAll: () => Promise<void>;
  forceChangePassword: (payload: ForceChangePasswordRequest) => Promise<void>;
  changePassword: (payload: ChangePasswordRequest) => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  // Bearer token held strictly in memory (never written to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const handleUnauthorized = useCallback(() => {
    const hadSession = Boolean(tokenRef.current);
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    queryClient.clear();
    if (hadSession) {
      setSessionMessage(SESSION_ENDED_MESSAGE);
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    configureApiClient({
      getToken: () => tokenRef.current,
      onUnauthorized: handleUnauthorized,
    });
  }, [handleUnauthorized]);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    if (!tokenRef.current) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const me = await apiClient.get<AuthUser>(API_ENDPOINTS.auth.me);
      setUser(me);
      return me;
    } catch {
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const clearSessionMessage = useCallback(() => {
    setSessionMessage(null);
  }, []);

  const applyLoginResponse = useCallback(async (response: LoginResponse): Promise<AuthUser> => {
    if (!response.access_token) {
      throw new Error('Authentication response did not include an access token.');
    }
    tokenRef.current = response.access_token;
    setToken(response.access_token);
    queryClient.clear();

    if (response.user) {
      const mergedUser: AuthUser = {
        ...response.user,
        must_change_password:
          response.must_change_password ?? response.user.must_change_password ?? false,
      };
      setUser(mergedUser);
      return mergedUser;
    }

    const me = await apiClient.get<AuthUser>(API_ENDPOINTS.auth.me);
    const resolvedUser: AuthUser = {
      ...me,
      must_change_password: response.must_change_password ?? me.must_change_password ?? false,
    };
    setUser(resolvedUser);
    return resolvedUser;
  }, []);

  const login = useCallback(
    async (credentials: LoginRequest): Promise<LoginResult> => {
      setSessionMessage(null);
      setIsLoading(true);
      try {
        const response = await apiClient.post<LoginResponse>(
          API_ENDPOINTS.auth.login,
          credentials,
          { skipAuthRedirect: true }
        );
        if (response.mfa_required && !response.access_token) {
          return {
            mfaRequired: true,
            message: response.detail || 'Enter your 6-digit authenticator code or recovery code.',
          };
        }
        const authedUser = await applyLoginResponse(response);
        return { mfaRequired: false, user: authedUser };
      } finally {
        setIsLoading(false);
      }
    },
    [applyLoginResponse]
  );

  const bootstrapAdmin = useCallback(
    async (payload: BootstrapAdminRequest): Promise<AuthUser> => {
      setSessionMessage(null);
      setIsLoading(true);
      try {
        const response = await apiClient.post<LoginResponse>(
          API_ENDPOINTS.auth.bootstrapAdmin,
          payload,
          { skipAuthRedirect: true }
        );
        return await applyLoginResponse(response);
      } finally {
        setIsLoading(false);
      }
    },
    [applyLoginResponse]
  );

  const logout = useCallback(() => {
    tokenRef.current = null;
    setToken(null);
    setUser(null);
    setSessionMessage(null);
    queryClient.clear();
    void clearOfflineQueue();
    navigate('/login', { replace: true });
  }, [navigate]);

  const logoutAll = useCallback(async () => {
    try {
      if (tokenRef.current) {
        await apiClient.post(API_ENDPOINTS.auth.logoutAll);
      }
    } finally {
      tokenRef.current = null;
      setToken(null);
      setUser(null);
      queryClient.clear();
      void clearOfflineQueue();
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  const forceChangePassword = useCallback(
    async (payload: ForceChangePasswordRequest) => {
      await apiClient.post(API_ENDPOINTS.auth.forceChangePassword, payload);
      const updated = await refreshUser();
      if (updated) {
        setUser({ ...updated, must_change_password: false });
      } else {
        setUser((prev) => (prev ? { ...prev, must_change_password: false } : prev));
      }
      navigate('/dashboard', { replace: true });
    },
    [navigate, refreshUser]
  );

  const changePassword = useCallback(async (payload: ChangePasswordRequest) => {
    await apiClient.post(API_ENDPOINTS.auth.changePassword, payload);
  }, []);

  // Auto-lock shared clinical/lab workstations after 15 minutes of inactivity
  useEffect(() => {
    if (!token || !user) return;
    const IDLE_LIMIT_MS = 15 * 60 * 1000;
    let timer = window.setTimeout(() => {
      tokenRef.current = null;
      setToken(null);
      setUser(null);
      queryClient.clear();
      void clearOfflineQueue();
      setSessionMessage('Session locked after 15 minutes of inactivity. Please sign in again.');
      navigate('/login', { replace: true });
    }, IDLE_LIMIT_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        tokenRef.current = null;
        setToken(null);
        setUser(null);
        queryClient.clear();
        void clearOfflineQueue();
        setSessionMessage('Session locked after 15 minutes of inactivity. Please sign in again.');
        navigate('/login', { replace: true });
      }, IDLE_LIMIT_MS);
    };

    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [token, user, navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(token && user),
      isLoading,
      sessionMessage,
      clearSessionMessage,
      login,
      bootstrapAdmin,
      logout,
      logoutAll,
      forceChangePassword,
      changePassword,
      refreshUser,
    }),
    [
      user,
      token,
      isLoading,
      sessionMessage,
      clearSessionMessage,
      login,
      bootstrapAdmin,
      logout,
      logoutAll,
      forceChangePassword,
      changePassword,
      refreshUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
