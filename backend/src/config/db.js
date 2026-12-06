const mongoose = require('mongoose');
const env = require('./env');

let dbConnected = false;

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 10000,
    });
    dbConnected = true;
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return true;
  } catch (error) {
    dbConnected = false;
    console.warn(
      `MongoDB connection unavailable (${error.message}). Running in fallback memory mode for auth until MONGO_URI is configured.`
    );
    return false;
  }
};

const isDbConnected = () => dbConnected && mongoose.connection.readyState === 1;

module.exports = { connectDB, isDbConnected };
