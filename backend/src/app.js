const express = require('express');
const cors = require('cors');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Customer Support Ticket Management API is running',
    timestamp: new Date().toISOString(),
  });
});

module.exports = app;
