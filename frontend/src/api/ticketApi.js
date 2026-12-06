import axiosClient from './axiosClient';

export const findSimilarTicketsApi = (params = {}) =>
  axiosClient.get('/tickets/similar', { params });

export const getTicketsApi = (params = {}) =>
  axiosClient.get('/tickets', { params });

export const createTicketApi = (payload) =>
  axiosClient.post('/tickets', payload);

export const getTicketByIdApi = (ticketId) =>
  axiosClient.get(`/tickets/${ticketId}`);

export const addTicketMessageApi = (ticketId, payload) =>
  axiosClient.post(`/tickets/${ticketId}/messages`, payload);

export const updateTicketApi = (ticketId, payload) =>
  axiosClient.patch(`/tickets/${ticketId}`, payload);

export const mergeDuplicateApi = (ticketId, payload = {}) =>
  axiosClient.post(`/tickets/${ticketId}/merge-duplicate`, payload);

export const mergeSpamDuplicatesApi = () =>
  axiosClient.post('/tickets/merge-spam-duplicates');

export const dismissDuplicateApi = (ticketId) =>
  axiosClient.post(`/tickets/${ticketId}/dismiss-duplicate`);

export const splitTicketApi = (ticketId) =>
  axiosClient.post(`/tickets/${ticketId}/split`);
