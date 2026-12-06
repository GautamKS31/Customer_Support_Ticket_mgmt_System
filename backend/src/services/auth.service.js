const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('../config/env');
const { isDbConnected } = require('../config/db');
const { User, USER_ROLES } = require('../models/User.model');
const ApiError = require('../utils/ApiError');

// Hardcoded default reviewer Admin credentials as requested
const DEFAULT_ADMIN = Object.freeze({
  id: 'default-admin-001',
  fullName: 'System Admin',
  username: 'Admin@123',
  email: 'admin@supportdesk.local',
  password: 'Admin@123',
  role: 'manager',
  isDefaultAdmin: true,
});

// Fallback in-memory stores used only when MongoDB is offline
const memoryUsers = [];
const memoryRefreshTokens = new Map();

const hashToken = (token) =>
  crypto.createHash('sha256').update(String(token)).digest('hex');

const sanitizeUser = (user) => ({
  id: user._id ? user._id.toString() : user.id,
  fullName: user.fullName,
  username: user.username,
  email: user.email,
  role: user.role,
  isDefaultAdmin: Boolean(
    user.isDefaultAdmin || user.username === DEFAULT_ADMIN.username
  ),
  createdAt: user.createdAt || new Date().toISOString(),
});

const issueTokenPair = async (user, fixedRefreshExpiresAt = null) => {
  const basePayload = {
    id: user.id,
    username: user.username,
    role: user.role,
  };

  let refreshExpiresInOption = env.jwtRefreshExpiresIn;
  if (fixedRefreshExpiresAt) {
    const remainingSec = Math.floor(
      (new Date(fixedRefreshExpiresAt).getTime() - Date.now()) / 1000
    );
    if (remainingSec <= 1) {
      throw new ApiError(401, 'Session expired. Please sign in again.');
    }
    refreshExpiresInOption = remainingSec;
  }

  const refreshToken = jwt.sign(
    { ...basePayload, tokenType: 'refresh', jti: crypto.randomUUID() },
    env.jwtRefreshSecret,
    { expiresIn: refreshExpiresInOption }
  );

  const decodedRefresh = jwt.decode(refreshToken);
  const refreshTokenExpiresAt = fixedRefreshExpiresAt
    ? new Date(fixedRefreshExpiresAt)
    : decodedRefresh?.exp
      ? new Date(decodedRefresh.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  // Never let a newly rotated access token outlive the absolute refresh session expiry
  const tempAccess = jwt.sign(
    { ...basePayload, tokenType: 'access' },
    env.jwtSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
  const decodedTempAccess = jwt.decode(tempAccess);
  const remainingSessionSec = Math.max(
    1,
    Math.floor((refreshTokenExpiresAt.getTime() - Date.now()) / 1000)
  );
  const accessExpMs = decodedTempAccess?.exp
    ? decodedTempAccess.exp * 1000
    : Date.now() + 15 * 60 * 1000;

  const accessToken =
    accessExpMs > refreshTokenExpiresAt.getTime()
      ? jwt.sign({ ...basePayload, tokenType: 'access' }, env.jwtSecret, {
          expiresIn: remainingSessionSec,
        })
      : tempAccess;

  const decodedAccess = jwt.decode(accessToken);
  const accessTokenExpiresAt = decodedAccess?.exp
    ? new Date(decodedAccess.exp * 1000).toISOString()
    : null;

  const refreshHash = hashToken(refreshToken);

  if (isDbConnected() && mongoose.Types.ObjectId.isValid(user.id)) {
    await User.findByIdAndUpdate(user.id, {
      refreshTokenHash: refreshHash,
      refreshTokenExpiresAt,
    });
  } else {
    memoryRefreshTokens.set(user.id, {
      hash: refreshHash,
      expiresAt: refreshTokenExpiresAt,
    });
  }

  return {
    token: accessToken, // backward-compatible alias
    accessToken,
    refreshToken,
    accessTokenExpiresAt,
    refreshTokenExpiresAt: refreshTokenExpiresAt.toISOString(),
  };
};

const ensureDefaultAdminInDb = async () => {
  if (!isDbConnected()) return;

  try {
    const existing = await User.findOne({ username: DEFAULT_ADMIN.username });
    if (!existing) {
      await User.create({
        fullName: DEFAULT_ADMIN.fullName,
        username: DEFAULT_ADMIN.username,
        email: DEFAULT_ADMIN.email,
        password: DEFAULT_ADMIN.password,
        role: DEFAULT_ADMIN.role,
      });
      console.log(
        `Seeded default admin account (${DEFAULT_ADMIN.username}) in MongoDB`
      );
    }
  } catch (error) {
    console.warn('Could not seed default admin in MongoDB:', error.message);
  }
};

const registerUser = async ({
  fullName,
  username,
  email,
  password,
  role = 'customer',
}) => {
  const trimmedName = (fullName || '').trim();
  const trimmedUsername = (username || '').trim();
  const normalizedEmail = (email || '').trim().toLowerCase();

  if (!trimmedName || !trimmedUsername || !normalizedEmail || !password) {
    throw new ApiError(
      400,
      'Full name, username, email, and password are required.'
    );
  }

  if (password.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters long.');
  }

  const assignedRole = USER_ROLES.includes(role) ? role : 'customer';

  if (
    trimmedUsername.toLowerCase() === DEFAULT_ADMIN.username.toLowerCase() ||
    normalizedEmail === DEFAULT_ADMIN.email
  ) {
    throw new ApiError(
      409,
      'This username or email is reserved for the default admin account.'
    );
  }

  let createdUser;

  if (isDbConnected()) {
    const existing = await User.findOne({
      $or: [{ email: normalizedEmail }, { username: trimmedUsername }],
    });

    if (existing) {
      const field = existing.email === normalizedEmail ? 'email' : 'username';
      throw new ApiError(409, `An account with this ${field} already exists.`);
    }

    const doc = await User.create({
      fullName: trimmedName,
      username: trimmedUsername,
      email: normalizedEmail,
      password,
      role: assignedRole,
    });

    createdUser = sanitizeUser(doc);
  } else {
    const duplicate = memoryUsers.find(
      (u) =>
        u.email === normalizedEmail ||
        u.username.toLowerCase() === trimmedUsername.toLowerCase()
    );

    if (duplicate) {
      const field = duplicate.email === normalizedEmail ? 'email' : 'username';
      throw new ApiError(409, `An account with this ${field} already exists.`);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const memUser = {
      id: `mem-${crypto.randomUUID()}`,
      fullName: trimmedName,
      username: trimmedUsername,
      email: normalizedEmail,
      password: passwordHash,
      role: assignedRole,
      createdAt: new Date().toISOString(),
    };

    memoryUsers.push(memUser);
    createdUser = sanitizeUser(memUser);
  }

  const tokens = await issueTokenPair(createdUser);

  return {
    user: createdUser,
    ...tokens,
    storageMode: isDbConnected() ? 'mongodb' : 'memory-fallback',
  };
};

const loginUser = async ({ identifier, username, email, password }) => {
  const loginKey = (identifier || username || email || '').trim();

  if (!loginKey || !password) {
    throw new ApiError(400, 'Username/email and password are required.');
  }

  // 1. Check hardcoded default Admin credentials (Admin@123 / Admin@123)
  if (
    (loginKey === DEFAULT_ADMIN.username ||
      loginKey.toLowerCase() === DEFAULT_ADMIN.email) &&
    password === DEFAULT_ADMIN.password
  ) {
    let adminUser = sanitizeUser(DEFAULT_ADMIN);

    if (isDbConnected()) {
      const dbAdmin = await User.findOne({ username: DEFAULT_ADMIN.username });
      if (dbAdmin) {
        adminUser = sanitizeUser(dbAdmin);
      }
    }

    const tokens = await issueTokenPair(adminUser);
    return {
      user: adminUser,
      ...tokens,
      storageMode: isDbConnected() ? 'mongodb' : 'memory-fallback',
    };
  }

  // 2. Authenticate against MongoDB or fallback memory store
  if (isDbConnected()) {
    const userDoc = await User.findOne({
      $or: [{ username: loginKey }, { email: loginKey.toLowerCase() }],
    }).select('+password');

    if (!userDoc) {
      throw new ApiError(401, 'Invalid username/email or password.');
    }

    const isMatch = await userDoc.comparePassword(password);
    if (!isMatch) {
      throw new ApiError(401, 'Invalid username/email or password.');
    }

    const sanitized = sanitizeUser(userDoc);
    const tokens = await issueTokenPair(sanitized);

    return {
      user: sanitized,
      ...tokens,
      storageMode: 'mongodb',
    };
  }

  const memUser = memoryUsers.find(
    (u) =>
      u.username === loginKey ||
      u.username.toLowerCase() === loginKey.toLowerCase() ||
      u.email === loginKey.toLowerCase()
  );

  if (!memUser) {
    throw new ApiError(401, 'Invalid username/email or password.');
  }

  const isMatch = await bcrypt.compare(password, memUser.password);
  if (!isMatch) {
    throw new ApiError(401, 'Invalid username/email or password.');
  }

  const sanitized = sanitizeUser(memUser);
  const tokens = await issueTokenPair(sanitized);

  return {
    user: sanitized,
    ...tokens,
    storageMode: 'memory-fallback',
  };
};

/**
 * Verifies refresh token, checks against stored hash, and rotates both access + refresh tokens.
 */
const refreshSession = async (incomingRefreshToken) => {
  if (!incomingRefreshToken) {
    throw new ApiError(401, 'Refresh token is required.');
  }

  let decoded;
  try {
    decoded = jwt.verify(incomingRefreshToken, env.jwtRefreshSecret);
  } catch {
    throw new ApiError(401, 'Refresh token is invalid or expired. Please sign in again.');
  }

  if (decoded.tokenType !== 'refresh') {
    throw new ApiError(401, 'Invalid token type for refresh.');
  }

  const incomingHash = hashToken(incomingRefreshToken);
  let user;
  let originalSessionExpiresAt = decoded.exp
    ? new Date(decoded.exp * 1000)
    : null;

  if (isDbConnected() && mongoose.Types.ObjectId.isValid(decoded.id)) {
    const userDoc = await User.findById(decoded.id).select(
      '+refreshTokenHash +refreshTokenExpiresAt'
    );

    if (!userDoc || !userDoc.refreshTokenHash) {
      throw new ApiError(401, 'Session has been logged out. Please sign in again.');
    }

    if (userDoc.refreshTokenHash !== incomingHash) {
      throw new ApiError(401, 'Refresh token was revoked or rotated. Please sign in again.');
    }

    if (
      userDoc.refreshTokenExpiresAt &&
      userDoc.refreshTokenExpiresAt.getTime() <= Date.now()
    ) {
      throw new ApiError(401, 'Refresh token expired. Please sign in again.');
    }

    originalSessionExpiresAt =
      userDoc.refreshTokenExpiresAt || originalSessionExpiresAt;
    user = sanitizeUser(userDoc);
  } else {
    const stored = memoryRefreshTokens.get(decoded.id);
    if (!stored || stored.hash !== incomingHash || stored.expiresAt <= new Date()) {
      throw new ApiError(401, 'Refresh token is invalid or expired. Please sign in again.');
    }
    originalSessionExpiresAt = stored.expiresAt;
    user = await getUserById(decoded.id);
    if (!user) {
      throw new ApiError(401, 'User account not found.');
    }
  }

  // Rotate token values while preserving the ORIGINAL absolute session deadline
  const rotatedTokens = await issueTokenPair(user, originalSessionExpiresAt);

  return {
    user,
    ...rotatedTokens,
  };
};

const logoutUser = async (userId) => {
  if (!userId) return;

  if (isDbConnected() && mongoose.Types.ObjectId.isValid(userId)) {
    await User.findByIdAndUpdate(userId, {
      refreshTokenHash: null,
      refreshTokenExpiresAt: null,
    });
  }
  memoryRefreshTokens.delete(userId);
};

const getUserById = async (userId) => {
  if (userId === DEFAULT_ADMIN.id) {
    return sanitizeUser(DEFAULT_ADMIN);
  }

  if (isDbConnected() && mongoose.Types.ObjectId.isValid(userId)) {
    try {
      const doc = await User.findById(userId);
      return doc ? sanitizeUser(doc) : null;
    } catch {
      return null;
    }
  }

  const memUser = memoryUsers.find((u) => u.id === userId);
  return memUser ? sanitizeUser(memUser) : null;
};

module.exports = {
  DEFAULT_ADMIN,
  ensureDefaultAdminInDb,
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  getUserById,
};
