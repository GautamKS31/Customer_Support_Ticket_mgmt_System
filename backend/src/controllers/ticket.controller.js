const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const ticketService = require('../services/ticket.service');

const createTicket = asyncHandler(async (req, res) => {
  const ticket = await ticketService.createTicket(req.body, req.user);
  res
    .status(201)
    .json(
      new ApiResponse(
        201,
        { ticket },
        ticket.isPossibleDuplicate
          ? `Ticket ${ticket.ticketNumber} created (flagged as possible duplicate of ${ticket.duplicateOf?.ticketNumber})`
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

module.exports = {
  createTicket,
  listTickets,
  getTicketDetail,
  addReply,
};
