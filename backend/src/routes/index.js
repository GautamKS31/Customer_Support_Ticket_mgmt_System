const express = require('express');
const { isDbConnected } = require('../config/db');
const authRoutes = require('./auth.routes');
const ticketRoutes = require('./ticket.routes');
const kbRoutes = require('./kb.routes');
const dashboardRoutes = require('./dashboard.routes');
const aiRoutes = require('./ai.routes');
const incidentRoutes = require('./incident.routes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Customer Support Ticket Management API is running',
    database: isDbConnected() ? 'connected' : 'memory-fallback',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/tickets', ticketRoutes);
router.use('/kb', kbRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/ai', aiRoutes);
router.use('/incidents', incidentRoutes);

module.exports = router;
