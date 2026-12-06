const express = require('express');
const aiController = require('../controllers/ai.controller');
const { protect } = require('../middlewares/auth.middleware');
const { authorizeRoles } = require('../middlewares/role.middleware');

const router = express.Router();

router.use(protect);
router.use(authorizeRoles('support_agent', 'manager'));

router.post('/tickets/:id/triage', aiController.triageTicket);
router.get('/tickets/:id/context', aiController.getContext);
router.post('/messages/:messageId/approve', aiController.approveDraft);
router.post('/messages/:messageId/reject', aiController.rejectDraft);
router.post('/triage-queue', aiController.bulkTriageQueue);

module.exports = router;
