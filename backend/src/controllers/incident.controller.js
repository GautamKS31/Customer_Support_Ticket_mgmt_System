const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const incidentService = require('../services/incident.service');

const getOverview = asyncHandler(async (req, res) => {
  const data = await incidentService.listIncidentsOverview();
  res
    .status(200)
    .json(new ApiResponse(200, data, 'Major incidents overview retrieved'));
});

const createIncident = asyncHandler(async (req, res) => {
  const incident = await incidentService.createIncidentFromCluster(
    req.body,
    req.user
  );
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { incident },
        `Created Master Incident ${incident.incidentNumber} linking ${incident.linkedTickets.length} tickets across ${incident.affectedCustomersCount} customers.`
      )
    );
});

const updateIncident = asyncHandler(async (req, res) => {
  const incident = await incidentService.updateIncident(
    req.params.id,
    req.body,
    req.user
  );
  res
    .status(200)
    .json(new ApiResponse(200, { incident }, 'Incident progress updated'));
});

const draftBroadcast = asyncHandler(async (req, res) => {
  const result = await incidentService.draftIncidentBroadcast(req.params.id);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Broadcast resolution message drafted'));
});

const resolveIncident = asyncHandler(async (req, res) => {
  const result = await incidentService.resolveIncidentAndBroadcast(
    req.params.id,
    req.body,
    req.user
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        `Resolved ${result.incident.incidentNumber} — notified & closed ${result.resolvedCount} linked customer ticket(s) in 1 click!`
      )
    );
});

module.exports = {
  getOverview,
  createIncident,
  updateIncident,
  draftBroadcast,
  resolveIncident,
};
