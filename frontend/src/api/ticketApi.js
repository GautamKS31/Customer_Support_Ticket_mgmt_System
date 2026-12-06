import axiosClient from './axiosClient';

export const getTicketsApi = (params = {}) =>
  axiosClient.get('/tickets', { params });

export const createTicketApi = (payload) =>
  axiosClient.post('/tickets', payload);

export const getTicketByIdApi = (ticketId) =>
  axiosClient.get(`/tickets/${ticketId}`);

export const addTicketMessageApi = (ticketId, payload) =>
  axiosClient.post(`/tickets/${ticketId}/messages`, payload);
