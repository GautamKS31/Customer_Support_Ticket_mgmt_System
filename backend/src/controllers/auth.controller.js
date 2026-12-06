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

const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refreshSession(req.body?.refreshToken);
  res
    .status(200)
    .json(new ApiResponse(200, result, 'Session token refreshed successfully'));
});

const logout = asyncHandler(async (req, res) => {
  await authService.logoutUser(req.user?.id);
  res
    .status(200)
    .json(new ApiResponse(200, null, 'Signed out and refresh token revoked'));
});

const getMe = asyncHandler(async (req, res) => {
  res.status(200).json(
    new ApiResponse(
      200,
      { user: req.user, accessTokenExpiresAt: req.tokenExp },
      'Current user retrieved'
    )
  );
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
};
