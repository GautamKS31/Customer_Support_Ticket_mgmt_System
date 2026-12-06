const env = require('./src/config/env');
const { connectDB } = require('./src/config/db');
const { ensureDefaultAdminInDb } = require('./src/services/auth.service');
const { seedDefaultKnowledgeArticles } = require('./src/services/kb.service');
const app = require('./src/app');

const startServer = async () => {
  await connectDB();
  await ensureDefaultAdminInDb();
  await seedDefaultKnowledgeArticles();

  const server = app.listen(env.port, (err) => {
    if (err) {
      console.error(`Failed to start server on port ${env.port}:`, err.message);
      process.exit(1);
    }
    console.log(`Backend server running on http://localhost:${env.port}`);
  });

  server.on('error', (err) => {
    console.error(`Server error on port ${env.port}:`, err.message);
    process.exit(1);
  });
};

startServer();
