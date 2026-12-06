import axiosClient from './axiosClient';

export const loginApi = (credentials) =>
  axiosClient.post('/auth/login', credentials);

export const registerApi = (payload) =>
  axiosClient.post('/auth/register', payload);

export const getMeApi = () => axiosClient.get('/auth/me');
