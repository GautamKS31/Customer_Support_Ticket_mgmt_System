const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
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

// Fallback in-memory user store used only when MongoDB is not running
const memoryUsers = [];

const sanitizeUser = (user) => ({
  id: user._id ? user._id.toString() : user.id,
  fullName: user.fullName,
  username: user.username,
  email: user.email,
  role: user.role,
  isDefaultAdmin: Boolean(user.isDefaultAdmin || user.username === DEFAULT_ADMIN.username),
  createdAt: user.createdAt || new Date().toISOString(),
});

const generateToken = (user) => {
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
  };

  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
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
      console.log(`Seeded default admin account (${DEFAULT_ADMIN.username}) in MongoDB`);
    }
  } catch (error) {
    console.warn('Could not seed default admin in MongoDB:', error.message);
  }
};

const registerUser = async ({ fullName, username, email, password, role = 'customer' }) => {
  const trimmedName = (fullName || '').trim();
  const trimmedUsername = (username || '').trim();
  const normalizedEmail = (email || '').trim().toLowerCase();

  if (!trimmedName || !trimmedUsername || !normalizedEmail || !password) {
    throw new ApiError(400, 'Full name, username, email, and password are required.');
  }

  if (password.length < 6) {
    throw new ApiError(400, 'Password must be at least 6 characters long.');
  }

  const assignedRole = USER_ROLES.includes(role) ? role : 'customer';

  if (
    trimmedUsername.toLowerCase() === DEFAULT_ADMIN.username.toLowerCase() ||
    normalizedEmail === DEFAULT_ADMIN.email
  ) {
    throw new ApiError(409, 'This username or email is reserved for the default admin account.');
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

  const token = generateToken(createdUser);

  return {
    user: createdUser,
    token,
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
    (loginKey === DEFAULT_ADMIN.username || loginKey.toLowerCase() === DEFAULT_ADMIN.email) &&
    password === DEFAULT_ADMIN.password
  ) {
    let adminUser = sanitizeUser(DEFAULT_ADMIN);

    if (isDbConnected()) {
      const dbAdmin = await User.findOne({ username: DEFAULT_ADMIN.username });
      if (dbAdmin) {
        adminUser = sanitizeUser(dbAdmin);
      }
    }

    const token = generateToken(adminUser);
    return {
      user: adminUser,
      token,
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
    const token = generateToken(sanitized);

    return {
      user: sanitized,
      token,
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
  const token = generateToken(sanitized);

  return {
    user: sanitized,
    token,
    storageMode: 'memory-fallback',
  };
};

const getUserById = async (userId) => {
  if (userId === DEFAULT_ADMIN.id) {
    return sanitizeUser(DEFAULT_ADMIN);
  }

  if (isDbConnected()) {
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
  getUserById,
};
