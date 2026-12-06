const express = require('express');
const ticketController = require('../controllers/ticket.controller');
const { protect } = require('../middlewares/auth.middleware');
const { authorizeRoles } = require('../middlewares/role.middleware');

const router = express.Router();

router.use(protect);

// Jira Stage 1: Real-time pre-submission duplicate & help-article deflection (Customers only)
router.get('/similar', authorizeRoles('customer'), ticketController.findSimilar);

// Bulk consolidate spam duplicate tickets from the exact same Name + Email into ONE ticket
router.post(
  '/merge-spam-duplicates',
  authorizeRoles('support_agent', 'manager'),
  ticketController.mergeSpamDuplicates
);

// Core ticket routes
router.post('/', authorizeRoles('customer'), ticketController.createTicket);
router.get('/', ticketController.listTickets);
router.get('/:id', ticketController.getTicketDetail);
router.post('/:id/messages', ticketController.addReply);

// Support Agent & Manager operations
router.patch(
  '/:id',
  authorizeRoles('support_agent', 'manager'),
  ticketController.updateTicket
);
router.post(
  '/:id/merge-duplicate',
  authorizeRoles('support_agent', 'manager'),
  ticketController.mergeDuplicate
);
router.post(
  '/:id/dismiss-duplicate',
  authorizeRoles('support_agent', 'manager'),
  ticketController.dismissDuplicate
);
router.post(
  '/:id/split',
  authorizeRoles('support_agent', 'manager'),
  ticketController.splitTicket
);

module.exports = router;
