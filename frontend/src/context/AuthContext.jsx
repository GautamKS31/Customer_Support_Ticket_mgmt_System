import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  getMeApi,
  loginApi,
  logoutApi,
  refreshTokenApi,
  registerApi,
} from '../api/authApi';
import {
  REFRESH_EXPIRY_STORAGE_KEY,
  REFRESH_TOKEN_STORAGE_KEY,
  TOKEN_EXPIRY_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../utils/constants';

const AuthContext = createContext(null);

const decodeJwtExp = (token) => {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    return json.exp ? new Date(json.exp * 1000).toISOString() : null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(USER_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [accessToken, setAccessToken] = useState(
    () => localStorage.getItem(TOKEN_STORAGE_KEY) || null
  );
  const [refreshToken, setRefreshToken] = useState(
    () => localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) || null
  );
  const [accessTokenExpiresAt, setAccessTokenExpiresAt] = useState(() => {
    const savedExp = localStorage.getItem(TOKEN_EXPIRY_STORAGE_KEY);
    if (savedExp) return savedExp;
    const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    return savedToken ? decodeJwtExp(savedToken) : null;
  });
  const [refreshTokenExpiresAt, setRefreshTokenExpiresAt] = useState(() => {
    const savedExp = localStorage.getItem(REFRESH_EXPIRY_STORAGE_KEY);
    if (savedExp) return savedExp;
    const savedRefresh = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    return savedRefresh ? decodeJwtExp(savedRefresh) : null;
  });
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [refreshingToken, setRefreshingToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState('');

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_EXPIRY_STORAGE_KEY);
    localStorage.removeItem(REFRESH_EXPIRY_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setAccessToken(null);
    setRefreshToken(null);
    setAccessTokenExpiresAt(null);
    setRefreshTokenExpiresAt(null);
    setRemainingSeconds(null);
    setUser(null);
    setStorageMode('');
  }, []);

  const persistSession = useCallback((data) => {
    const nextAccess = data.accessToken || data.token;
    const nextExp =
      data.accessTokenExpiresAt || (nextAccess ? decodeJwtExp(nextAccess) : null);
    const nextRefreshExp =
      data.refreshTokenExpiresAt ||
      (data.refreshToken ? decodeJwtExp(data.refreshToken) : null);

    if (nextAccess) {
      localStorage.setItem(TOKEN_STORAGE_KEY, nextAccess);
      setAccessToken(nextAccess);
    }
    if (data.refreshToken) {
      localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, data.refreshToken);
      setRefreshToken(data.refreshToken);
    }
    if (nextExp) {
      localStorage.setItem(TOKEN_EXPIRY_STORAGE_KEY, nextExp);
      setAccessTokenExpiresAt(nextExp);
    }
    if (nextRefreshExp) {
      localStorage.setItem(REFRESH_EXPIRY_STORAGE_KEY, nextRefreshExp);
      setRefreshTokenExpiresAt(nextRefreshExp);
    }
    if (data.user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(data.user));
      setUser(data.user);
    }
    if (data.storageMode) {
      setStorageMode(data.storageMode);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const storedRefresh = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (!storedRefresh) return null;

    setRefreshingToken(true);
    try {
      const res = await refreshTokenApi(storedRefresh);
      if (res.data) {
        persistSession(res.data);
        return res.data;
      }
      return null;
    } catch {
      clearLocalSession();
      return null;
    } finally {
      setRefreshingToken(false);
    }
  }, [persistSession, clearLocalSession]);

  // Verify session on initial app load (Axios interceptor auto-refreshes if access token expired!)
  useEffect(() => {
    const verifySession = async () => {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      const refresh = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
      if (!token && !refresh) {
        setLoading(false);
        return;
      }

      try {
        const res = await getMeApi();
        const currentUser = res.data?.user;
        if (currentUser) {
          setUser(currentUser);
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(currentUser));
        }
        if (res.data?.accessTokenExpiresAt) {
          setAccessTokenExpiresAt(res.data.accessTokenExpiresAt);
          localStorage.setItem(
            TOKEN_EXPIRY_STORAGE_KEY,
            res.data.accessTokenExpiresAt
          );
        }
      } catch {
        clearLocalSession();
      } finally {
        setLoading(false);
      }
    };

    verifySession();
  }, [clearLocalSession]);

  // Sync with Axios silent refresh & session expiration events across all pages
  useEffect(() => {
    const handleRefreshed = (event) => {
      if (event.detail) {
        persistSession(event.detail);
      }
    };
    const handleExpired = () => {
      clearLocalSession();
    };

    window.addEventListener('auth:tokens-refreshed', handleRefreshed);
    window.addEventListener('auth:session-expired', handleExpired);
    return () => {
      window.removeEventListener('auth:tokens-refreshed', handleRefreshed);
      window.removeEventListener('auth:session-expired', handleExpired);
    };
  }, [persistSession, clearLocalSession]);

  // Live JWT countdown + proactive refresh + hard auto-logout when refresh session expires
  useEffect(() => {
    if (!accessTokenExpiresAt || !user) {
      setRemainingSeconds(null);
      return undefined;
    }

    const tick = () => {
      const now = Date.now();
      const accessDiffSec = Math.max(
        0,
        Math.floor((new Date(accessTokenExpiresAt).getTime() - now) / 1000)
      );
      const refreshDiffSec = refreshTokenExpiresAt
        ? Math.floor((new Date(refreshTokenExpiresAt).getTime() - now) / 1000)
        : null;

      // Hard logout the moment the refresh session reaches its absolute expiry (e.g., 3m)
      if (refreshDiffSec !== null && refreshDiffSec <= 0) {
        clearLocalSession();
        return;
      }

      setRemainingSeconds(accessDiffSec);

      // Proactively refresh access token 15s before expiry ONLY while refresh session still has >10s left
      if (
        accessDiffSec <= 15 &&
        !refreshingToken &&
        localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY) &&
        (refreshDiffSec === null || refreshDiffSec > 10)
      ) {
        refreshSession();
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [
    accessTokenExpiresAt,
    refreshTokenExpiresAt,
    user,
    refreshingToken,
    refreshSession,
    clearLocalSession,
  ]);

  const login = async ({ identifier, password }) => {
    const res = await loginApi({ identifier, password });
    persistSession(res.data);
    return res.data;
  };

  const register = async (payload) => {
    const res = await registerApi(payload);
    persistSession(res.data);
    return res.data;
  };

  const logout = async () => {
    try {
      if (localStorage.getItem(TOKEN_STORAGE_KEY)) {
        await logoutApi();
      }
    } catch {
      // Proceed with local cleanup even if token already expired
    } finally {
      clearLocalSession();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        refreshToken,
        accessTokenExpiresAt,
        refreshTokenExpiresAt,
        remainingSeconds,
        refreshingToken,
        loading,
        storageMode,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
