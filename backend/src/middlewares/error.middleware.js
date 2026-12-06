const ApiError = require('../utils/ApiError');

const errorMiddleware = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errors = err.errors || [];

  if (err.code === 11000) {
    const duplicateField = Object.keys(err.keyValue || {})[0] || 'field';
    statusCode = 409;
    message = `An account with this ${duplicateField} already exists.`;
  }

  if (err.name === 'ValidationError') {
    statusCode = 400;
    errors = Object.values(err.errors).map((item) => item.message);
    message = errors[0] || 'Validation failed';
  }

  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token.';
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired. Please sign in again.';
  }

  if (!(err instanceof ApiError) && statusCode === 500) {
    console.error('[Server Error]:', err);
  }

  res.status(statusCode).json({
    success: false,
    statusCode,
    code: err.code || undefined,
    data: err.data || undefined,
    message,
    errors,
  });
};

module.exports = errorMiddleware;
