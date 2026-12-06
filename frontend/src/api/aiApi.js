import axiosClient from './axiosClient';

export const runAiTriageApi = (ticketId) =>
  axiosClient.post(`/ai/tickets/${ticketId}/triage`);

export const approveAiDraftApi = (messageId, body) =>
  axiosClient.post(`/ai/messages/${messageId}/approve`, { body });

export const rejectAiDraftApi = (messageId) =>
  axiosClient.post(`/ai/messages/${messageId}/reject`);

export const runBulkAiTriageApi = () =>
  axiosClient.post('/ai/triage-queue');

export const getDashboardStatsApi = () =>
  axiosClient.get('/dashboard/stats');
