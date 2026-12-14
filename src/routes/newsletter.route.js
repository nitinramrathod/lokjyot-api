const newsletterController = require('../controllers/newsletter.controller');

async function newsletterRoutes(fastify) {
  fastify.post(
    '/subscribe',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    newsletterController.subscribe
  );
}

module.exports = newsletterRoutes;
