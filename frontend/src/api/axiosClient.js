import axios from 'axios';
import {
  API_BASE_URL,
  REFRESH_EXPIRY_STORAGE_KEY,
  REFRESH_TOKEN_STORAGE_KEY,
  TOKEN_EXPIRY_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../utils/constants';

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

// Track single in-flight refresh to prevent concurrent refresh storms across pages
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, newToken = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(newToken);
    }
  });
  failedQueue = [];
};

const clearStoredAuth = () => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  localStorage.removeItem(TOKEN_EXPIRY_STORAGE_KEY);
  localStorage.removeItem(REFRESH_EXPIRY_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
};

// Request Interceptor: attach JWT Bearer Access Token to EVERY API call across all pages
axiosClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: silently refresh expired JWT access tokens and retry original request
axiosClient.interceptors.response.use(
  (response) => response.data,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const reqUrl = originalRequest?.url || '';

    const isAuthEndpoint =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/register') ||
      reqUrl.includes('/auth/refresh');

    if (status === 401 && !isAuthEndpoint && originalRequest && !originalRequest._retry) {
      const storedRefreshToken = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);

      if (storedRefreshToken) {
        if (isRefreshing) {
          return new Promise((resolve, reject) => {
            failedQueue.push({ resolve, reject });
          })
            .then((newToken) => {
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              return axiosClient(originalRequest);
            })
            .catch((err) => Promise.reject(err));
        }

        originalRequest._retry = true;
        isRefreshing = true;

        try {
          const refreshRes = await axios.post(`${API_BASE_URL}/auth/refresh`, {
            refreshToken: storedRefreshToken,
          });
          const payload = refreshRes.data?.data;
          const newAccessToken = payload?.accessToken || payload?.token;
          const newRefreshToken = payload?.refreshToken;
          const newExpiresAt = payload?.accessTokenExpiresAt;

          if (!newAccessToken) {
            throw new Error('Failed to refresh access token');
          }

          localStorage.setItem(TOKEN_STORAGE_KEY, newAccessToken);
          if (newRefreshToken) {
            localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, newRefreshToken);
          }
          if (newExpiresAt) {
            localStorage.setItem(TOKEN_EXPIRY_STORAGE_KEY, newExpiresAt);
          }
          if (payload?.refreshTokenExpiresAt) {
            localStorage.setItem(
              REFRESH_EXPIRY_STORAGE_KEY,
              payload.refreshTokenExpiresAt
            );
          }
          if (payload?.user) {
            localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(payload.user));
          }

          window.dispatchEvent(
            new CustomEvent('auth:tokens-refreshed', { detail: payload })
          );

          processQueue(null, newAccessToken);
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return axiosClient(originalRequest);
        } catch (refreshError) {
          processQueue(refreshError, null);
          clearStoredAuth();
          window.dispatchEvent(new CustomEvent('auth:session-expired'));
          return Promise.reject(
            new Error('Your session expired. Please sign in again.')
          );
        } finally {
          isRefreshing = false;
        }
      }
    }

    const message =
      error.response?.data?.message ||
      error.message ||
      'Unable to reach server. Please check if the backend is running.';
    const wrappedErr = new Error(message);
    wrappedErr.statusCode = error.response?.status;
    wrappedErr.code = error.response?.data?.code;
    wrappedErr.data = error.response?.data?.data;
    return Promise.reject(wrappedErr);
  }
);

export default axiosClient;
