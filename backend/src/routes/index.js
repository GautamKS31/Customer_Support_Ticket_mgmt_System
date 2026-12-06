const express = require('express');
const { isDbConnected } = require('../config/db');
const authRoutes = require('./auth.routes');
const ticketRoutes = require('./ticket.routes');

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

module.exports = router;
