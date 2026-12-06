const express = require('express');
const incidentController = require('../controllers/incident.controller');
const { protect } = require('../middlewares/auth.middleware');
const { authorizeRoles } = require('../middlewares/role.middleware');

const router = express.Router();

router.use(protect);
router.use(authorizeRoles('support_agent', 'manager'));

router.get('/', incidentController.getOverview);
router.post('/', incidentController.createIncident);
router.patch('/:id', incidentController.updateIncident);
router.post('/:id/draft-broadcast', incidentController.draftBroadcast);
router.post('/:id/resolve', incidentController.resolveIncident);

module.exports = router;
