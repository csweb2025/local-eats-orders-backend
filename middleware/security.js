const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const JSON_BODY_LIMIT = process.env.JSON_BODY_LIMIT || '100kb';

const helmetMiddleware = helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_API_MAX) || 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Prea multe cereri. Încearcă din nou în câteva momente.',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_AUTH_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Prea multe încercări de autentificare. Încearcă din nou mai târziu.',
  },
});

const ordersCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_ORDERS_MAX) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Prea multe comenzi trimise. Încearcă din nou în câteva momente.',
  },
});

module.exports = {
  JSON_BODY_LIMIT,
  helmetMiddleware,
  apiLimiter,
  authLimiter,
  ordersCreateLimiter,
};
