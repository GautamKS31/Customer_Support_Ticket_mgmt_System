import axiosClient from './axiosClient';

export const getIncidentsOverviewApi = () => axiosClient.get('/incidents');

export const createIncidentApi = (payload) =>
  axiosClient.post('/incidents', payload);

export const updateIncidentApi = (incidentId, payload) =>
  axiosClient.patch(`/incidents/${incidentId}`, payload);

export const draftIncidentBroadcastApi = (incidentId) =>
  axiosClient.post(`/incidents/${incidentId}/draft-broadcast`);

export const resolveIncidentApi = (incidentId, payload) =>
  axiosClient.post(`/incidents/${incidentId}/resolve`, payload);
