const ApiError = require('../utils/ApiError');

const authorizeRoles = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, 'Unauthorized: Please sign in first.'));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new ApiError(
        403,
        `Forbidden: Role '${req.user.role}' does not have permission for this action.`
      )
    );
  }

  return next();
};

module.exports = { authorizeRoles };
