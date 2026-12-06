const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri:
    process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/support_ticket_system',
  jwtSecret:
    process.env.JWT_SECRET || 'dev_support_ticket_jwt_secret_change_in_prod',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ||
    `${process.env.JWT_SECRET || 'dev_support_ticket_jwt_secret'}_refresh`,
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5174',
  geminiApiKey: process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
};

module.exports = env;
