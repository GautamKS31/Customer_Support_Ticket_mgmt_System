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
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      const expiredErr = new ApiError(
        401,
        'Access token expired. Refreshing session...'
      );
      expiredErr.code = 'TOKEN_EXPIRED';
      throw expiredErr;
    }
    throw new ApiError(401, 'Invalid authentication token.');
  }

  if (decoded.tokenType && decoded.tokenType !== 'access') {
    throw new ApiError(401, 'Invalid token type. Access token required.');
  }

  const user = await authService.getUserById(decoded.id);
  if (!user) {
    throw new ApiError(401, 'Unauthorized: User account no longer exists.');
  }

  req.user = user;
  req.tokenExp = decoded.exp ? new Date(decoded.exp * 1000).toISOString() : null;
  next();
});

module.exports = { protect };
