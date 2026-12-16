require('dotenv').config();
const path = require('path');
const Fastify = require('fastify');
const cors = require('@fastify/cors');
const jwt = require('@fastify/jwt');
const cookie = require('@fastify/cookie');
const rateLimit = require('@fastify/rate-limit');
const fastifyStatic = require('@fastify/static');
const fastifyMultipart = require('@fastify/multipart');

const newsRoute = require('./routes/news.route');
const adminNewsRoute = require('./routes/dashboard/news.route');
const adminAiRoute = require('./routes/admin/ai.route');
const userRoute = require('./routes/user.route');
const submissionRoute = require('./routes/submission.route');
const tagRoute = require('./routes/tag.route');
const categoryRoute = require('./routes/category.route');
const gitlabRoute = require('./routes/gitlab.route');
const dashboardRoute = require('./routes/dashboard.route');
const loginRoute = require('./routes/login.route');
const authRoute = require('./routes/auth.route');
const readerRoute = require('./routes/reader.route');
const bookmarkRoute = require('./routes/bookmark.route');
const likeRoute = require('./routes/like.route');
const faqRoute = require('./routes/faq.route');
const locationRoute = require('./routes/location.route');
const pushRoute = require('./routes/push.route');
const newsletterRoute = require('./routes/newsletter.route');
const correctionRoute = require('./routes/correction.route');
const activityLogRoute = require('./routes/activityLog.route');
const citizenRoute = require('./routes/citizen.route');
const inAppNotificationRoute = require('./routes/inAppNotification.route');

function buildApp(opts = {}) {
  const fastify = Fastify({ logger: opts.logger ?? true });

  const allowedOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  fastify.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        cb(null, true);
        return;
      }
      cb(null, true);
    },
    credentials: true,
    methods: ['GET', 'PUT', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  fastify.register(cookie, {
    secret: process.env.COOKIE_SECRET || process.env.JWT_SECRET_KEY || 'lokjyot-cookie-secret',
  });

  fastify.register(rateLimit, {
    global: false,
  });

  fastify.register(fastifyStatic, {
    root: path.join(__dirname, '../public'),
    prefix: '/',
  });

  fastify.register(fastifyMultipart, {
    limits: {
      fileSize: 5 * 1024 * 1024,
      files: 1,
      headerPairs: 2000,
      parts: 1000,
    },
  });

  fastify.register(jwt, {
    secret: process.env.JWT_SECRET_KEY || 'hello',
    cookie: {
      cookieName: 'lokjyot_token',
      signed: false,
    },
  });

  fastify.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({ message: 'Unauthorized access', error: err.message });
    }
  });

  fastify.decorate('optionalAuthenticate', async (request) => {
    try {
      await request.jwtVerify();
    } catch {
      request.user = null;
    }
  });

  fastify.setErrorHandler((error, request, reply) => {
    if (error.statusCode === 429) {
      return reply.status(429).send({
        message: 'Too many requests. Please slow down and try again shortly.',
      });
    }
    request.log.error(error);
    const status = error.statusCode || 500;
    return reply.status(status).send({
      message: error.message || 'Internal server error',
    });
  });

  fastify.get('/', async (_req, reply) => {
    return reply.status(200).send({ message: 'Welcome to Lokjyot News API' });
  });

  fastify.get('/health', async (_req, reply) => {
    const mongoose = require('mongoose');
    return reply.status(200).send({
      status: 'ok',
      uptime: Math.round(process.uptime()),
      dbConnected: mongoose.connection.readyState === 1,
      timestamp: new Date().toISOString(),
    });
  });

  // Public & Core Routes
  fastify.register(newsRoute, { prefix: '/api/v1/news' });
  fastify.register(faqRoute, { prefix: '/api/v1/faqs' });
  fastify.register(locationRoute, { prefix: '/api/v1/locations' });
  fastify.register(pushRoute, { prefix: '/api/v1/push' });
  fastify.register(newsletterRoute, { prefix: '/api/v1/newsletter' });
  fastify.register(correctionRoute, { prefix: '/api/v1/corrections' });
  fastify.register(citizenRoute, { prefix: '/api/v1/citizen' });

  // Auth & Reader Routes
  fastify.register(loginRoute, { prefix: '/api/v1/login' });
  fastify.register(authRoute, { prefix: '/api/v1/auth' });
  fastify.register(readerRoute, { prefix: '/api/v1/reader' });
  fastify.register(bookmarkRoute, { prefix: '/api/v1/bookmarks' });
  fastify.register(likeRoute, { prefix: '/api/v1/likes' });
  fastify.register(inAppNotificationRoute, { prefix: '/api/v1/in-app-notifications' });

  // Staff / Admin Routes
  fastify.register(userRoute, { prefix: '/api/v1/user' });
  fastify.register(submissionRoute, { prefix: '/api/v1/submission' });
  fastify.register(tagRoute, { prefix: '/api/v1/tag' });
  fastify.register(categoryRoute, { prefix: '/api/v1/category' });
  fastify.register(gitlabRoute, { prefix: '/api/v1/gitlab' });
  fastify.register(dashboardRoute, { prefix: '/api/v1/dashboard' });
  fastify.register(adminNewsRoute, { prefix: '/api/v1/admin/news' });
  fastify.register(adminAiRoute, { prefix: '/api/v1/admin/ai' });
  fastify.register(activityLogRoute, { prefix: '/api/v1/activity-logs' });

  return fastify;
}

module.exports = { buildApp };
