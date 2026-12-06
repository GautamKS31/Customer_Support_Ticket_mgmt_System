const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const authService = require('../services/auth.service');

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.body);
  res
    .status(201)
    .json(new ApiResponse(201, result, 'Account registered successfully'));
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.loginUser(req.body);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Signed in successfully'));
});

const getMe = asyncHandler(async (req, res) => {
  res
    .status(200)
    .json(new ApiResponse(200, { user: req.user }, 'Current user retrieved'));
});

module.exports = {
  register,
  login,
  getMe,
};
