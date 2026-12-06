const express = require('express');
const ticketController = require('../controllers/ticket.controller');
const { protect } = require('../middlewares/auth.middleware');

const router = express.Router();

router.use(protect);

router.post('/', ticketController.createTicket);
router.get('/', ticketController.listTickets);
router.get('/:id', ticketController.getTicketDetail);
router.post('/:id/messages', ticketController.addReply);

module.exports = router;
