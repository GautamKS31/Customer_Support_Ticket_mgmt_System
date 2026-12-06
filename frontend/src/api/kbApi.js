import axiosClient from './axiosClient';

export const getKbArticlesApi = (params = {}) =>
  axiosClient.get('/kb', { params });

export const createKbArticleApi = (payload) =>
  axiosClient.post('/kb', payload);
