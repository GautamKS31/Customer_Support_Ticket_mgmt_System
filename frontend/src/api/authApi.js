import axiosClient from './axiosClient';

export const loginApi = (credentials) =>
  axiosClient.post('/auth/login', credentials);

export const registerApi = (payload) =>
  axiosClient.post('/auth/register', payload);

export const refreshTokenApi = (refreshToken) =>
  axiosClient.post('/auth/refresh', { refreshToken });

export const logoutApi = () => axiosClient.post('/auth/logout');

export const getMeApi = () => axiosClient.get('/auth/me');
