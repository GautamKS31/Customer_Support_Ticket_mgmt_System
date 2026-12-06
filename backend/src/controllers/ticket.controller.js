const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const ticketService = require('../services/ticket.service');
const incidentService = require('../services/incident.service');
const supportAgent = require('../agents/supportAgent');

const findSimilar = asyncHandler(async (req, res) => {
  const result = await ticketService.findSimilarBeforeCreate(req.query, req.user);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Similarity check completed'));
});

const createTicket = asyncHandler(async (req, res) => {
  let ticket = await ticketService.createTicket(req.body, req.user);

  // 1. Auto-Trigger 5-Agent Deterministic Pipeline immediately on ticket intake
  // 2. Auto-Check Cross-Customer Incident / Regression Spike (real-time P1 escalation!)
  try {
    await supportAgent.runSupportAgentOnTicket(ticket._id, req.user);
    await incidentService.checkAndHandleIncidentOnTicketArrival(ticket._id);
    const refreshed = await ticketService.getTicketById(ticket._id, req.user);
    if (refreshed?.ticket) {
      ticket = refreshed.ticket;
    }
  } catch (aiErr) {
    console.warn('Auto-triage/incident check skipped on ticket creation:', aiErr.message);
  }

  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { ticket },
        ticket.isPossibleDuplicate
          ? `Ticket ${ticket.ticketNumber} created & AI-triaged (flagged ${ticket.duplicateScore}% duplicate of ${ticket.duplicateOf?.ticketNumber})`
          : ticket.autoEscalated
            ? `Ticket ${ticket.ticketNumber} created, AI-triaged & auto-escalated to Priority ${ticket.priorityLevel}`
            : `Ticket ${ticket.ticketNumber} created & automatically triaged by AI`
      )
    );
});

const listTickets = asyncHandler(async (req, res) => {
  const result = await ticketService.getTickets(req.query, req.user);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Tickets retrieved successfully'));
});

const getTicketDetail = asyncHandler(async (req, res) => {
  const result = await ticketService.getTicketById(req.params.id, req.user);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Ticket detail retrieved successfully'));
});

const addReply = asyncHandler(async (req, res) => {
  const message = await ticketService.addReplyToTicket(
    req.params.id,
    req.body,
    req.user
  );
  res
    .status(201)
    .json(new ApiResponse(201, { message }, 'Reply added successfully'));
});

const updateTicket = asyncHandler(async (req, res) => {
  const ticket = await ticketService.updateTicket(
    req.params.id,
    req.body,
    req.user
  );
  res
    .status(200)
    .json(new ApiResponse(200, { ticket }, 'Ticket updated successfully'));
});

const mergeDuplicate = asyncHandler(async (req, res) => {
  const ticket = await ticketService.mergeDuplicateTicket(
    req.params.id,
    req.body,
    req.user
  );
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        { ticket },
        `Ticket ${ticket.ticketNumber} merged & closed as duplicate`
      )
    );
});

const dismissDuplicate = asyncHandler(async (req, res) => {
  const ticket = await ticketService.dismissDuplicateFlag(
    req.params.id,
    req.user
  );
  res
    .status(200)
    .json(new ApiResponse(200, { ticket }, 'Duplicate flag dismissed'));
});

const splitTicket = asyncHandler(async (req, res) => {
  const result = await ticketService.splitMultiIssueTicket(
    req.params.id,
    req.user
  );
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        result,
        `Split into ${result.subTickets.length} linked sub-tickets: ${result.subTickets
          .map((t) => t.ticketNumber)
          .join(', ')}`
      )
    );
});

const mergeSpamDuplicates = asyncHandler(async (req, res) => {
  const result = await ticketService.mergeAllSpamDuplicates(req.user);
  res
    .status(200)
    .json(
      new ApiResponse(
        200,
        result,
        result.totalMerged > 0
          ? `Merged ${result.totalMerged} duplicate spam ticket(s) into ${result.groupsConsolidated} single ticket(s) (same name & email verified).`
          : 'No active duplicate spam tickets found to merge.'
      )
    );
});

module.exports = {
  findSimilar,
  createTicket,
  listTickets,
  getTicketDetail,
  addReply,
  updateTicket,
  mergeDuplicate,
  mergeSpamDuplicates,
  dismissDuplicate,
  splitTicket,
};
