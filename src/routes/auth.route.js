const authController = require('../controllers/auth.controller');

async function authRoutes(fastify) {
  const authRateLimit = {
    config: {
      rateLimit: {
        max: 15,
        timeWindow: '1 minute',
      },
    },
  };

  const otpRateLimit = {
    config: {
      rateLimit: {
        max: 5,
        timeWindow: '1 minute',
      },
    },
  };

  fastify.post('/login', authRateLimit, authController.login);
  fastify.post('/signup', authRateLimit, authController.signup);
  fastify.post('/google', authRateLimit, authController.googleAuth);
  fastify.post('/otp/send', otpRateLimit, authController.sendOtp);
  fastify.post('/otp/verify', authRateLimit, authController.verifyOtp);
  fastify.post('/forgot-password', otpRateLimit, authController.forgotPassword);
  fastify.post('/reset-password', authRateLimit, authController.resetPassword);
  fastify.post('/logout', authController.logout);
  fastify.get('/me', { preHandler: [fastify.authenticate] }, authController.me);
}

module.exports = authRoutes;
