const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const ticketService = require('../services/ticket.service');

const findSimilar = asyncHandler(async (req, res) => {
  const result = await ticketService.findSimilarBeforeCreate(req.query, req.user);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Similarity check completed'));
});

const createTicket = asyncHandler(async (req, res) => {
  const ticket = await ticketService.createTicket(req.body, req.user);
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { ticket },
        ticket.isPossibleDuplicate
          ? `Ticket ${ticket.ticketNumber} created (flagged ${ticket.duplicateScore}% duplicate of ${ticket.duplicateOf?.ticketNumber})`
          : ticket.autoEscalated
            ? `Ticket ${ticket.ticketNumber} created & auto-escalated to Priority ${ticket.priorityLevel}`
            : `Ticket ${ticket.ticketNumber} created successfully`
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

module.exports = {
  findSimilar,
  createTicket,
  listTickets,
  getTicketDetail,
  addReply,
  updateTicket,
  mergeDuplicate,
  dismissDuplicate,
};
