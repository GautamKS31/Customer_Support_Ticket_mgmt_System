const jwt = require('jsonwebtoken');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');

const protect = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Unauthorized: Missing authentication token.');
  }

  const token = authHeader.split(' ')[1];
  const decoded = jwt.verify(token, env.jwtSecret);

  const user = await authService.getUserById(decoded.id);
  if (!user) {
    throw new ApiError(401, 'Unauthorized: User account no longer exists.');
  }

  req.user = user;
  next();
});

module.exports = { protect };
