const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('../config/env');
const { isDbConnected } = require('../config/db');
const { User, USER_ROLES } = require('../models/User.model');
const ApiError = require('../utils/ApiError');

// Hardcoded default reviewer demo accounts for all 3 roles as requested
const DEFAULT_DEMO_ACCOUNTS = Object.freeze([
  {
    id: 'default-admin-001',
    fullName: 'System Admin',
    username: 'Admin@123',
    email: 'admin@supportdesk.local',
    password: 'Admin@123',
    role: 'manager',
    isDefaultAdmin: true,
  },
  {
    id: 'default-agent-001',
    fullName: 'Support Agent',
    username: 'Agent@123',
    email: 'agent@supportdesk.local',
    password: 'Agent@123',
    role: 'support_agent',
    isDefaultAdmin: false,
  },
  {
    id: 'default-customer-001',
    fullName: 'Demo Customer',
    username: 'Customer@123',
    email: 'customer@supportdesk.local',
    password: 'Customer@123',
    role: 'customer',
    isDefaultAdmin: false,
  },
]);

const DEFAULT_ADMIN = DEFAULT_DEMO_ACCOUNTS[0];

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

  for (const acct of DEFAULT_DEMO_ACCOUNTS) {
    try {
      const existing = await User.findOne({ username: acct.username });
      if (!existing) {
        await User.create({
          fullName: acct.fullName,
          username: acct.username,
          email: acct.email,
          password: acct.password,
          role: acct.role,
        });
        console.log(
          `Seeded default ${acct.role} account (${acct.username}) in MongoDB`
        );
      }
    } catch (error) {
      console.warn(
        `Could not seed default ${acct.username} in MongoDB:`,
        error.message
      );
    }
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

  const isReserved = DEFAULT_DEMO_ACCOUNTS.some(
    (a) =>
      trimmedUsername.toLowerCase() === a.username.toLowerCase() ||
      normalizedEmail === a.email
  );
  if (isReserved) {
    throw new ApiError(
      409,
      'This username or email is reserved for a default demo account.'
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

  // 1. Check hardcoded default reviewer demo accounts (Admin@123, Agent@123, Customer@123)
  const matchedDemo = DEFAULT_DEMO_ACCOUNTS.find(
    (acct) =>
      (loginKey === acct.username || loginKey.toLowerCase() === acct.email) &&
      password === acct.password
  );

  if (matchedDemo) {
    let demoUser = sanitizeUser(matchedDemo);

    if (isDbConnected()) {
      let dbUser = await User.findOne({ username: matchedDemo.username });
      if (!dbUser) {
        dbUser = await User.create({
          fullName: matchedDemo.fullName,
          username: matchedDemo.username,
          email: matchedDemo.email,
          password: matchedDemo.password,
          role: matchedDemo.role,
        });
      }
      demoUser = sanitizeUser(dbUser);
    }

    const tokens = await issueTokenPair(demoUser);
    return {
      user: demoUser,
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
  const demoMatch = DEFAULT_DEMO_ACCOUNTS.find((a) => a.id === userId);
  if (demoMatch) {
    return sanitizeUser(demoMatch);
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
