require('dotenv').config();
require('./utils/dbConnection');
const { buildApp } = require('./app');

const port = Number(process.env.PORT) || 3000;

const start = async () => {
  const fastify = buildApp({ logger: true });
  try {
    await fastify.listen({ port, host: '0.0.0.0' });
    fastify.log.info(`Server started on port ${fastify.server.address().port}`);
  } catch (error) {
    fastify.log.error(error);
    process.exit(1);
  }
};

start();
