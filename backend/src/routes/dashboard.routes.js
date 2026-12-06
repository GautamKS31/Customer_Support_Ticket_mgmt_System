const express = require('express');
const dashboardController = require('../controllers/dashboard.controller');
const { protect } = require('../middlewares/auth.middleware');
const { authorizeRoles } = require('../middlewares/role.middleware');

const router = express.Router();

router.use(protect);
router.use(authorizeRoles('support_agent', 'manager'));

router.get('/stats', dashboardController.getDashboardStats);

module.exports = router;
