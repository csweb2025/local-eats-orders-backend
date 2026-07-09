require('dotenv').config();
const { requireEnv } = require('../config/env');
requireEnv('MONGODB_URI');
requireEnv('JWT_SECRET');

const express = require('express');
const cors = require('cors');
const connectDB = require('../config/database');
const { getCorsOrigins } = require('../config/cors');
const {
  JSON_BODY_LIMIT,
  helmetMiddleware,
  apiLimiter,
} = require('../middleware/security');
const ordersRouter = require('../routes/orders');

const app = express();

app.set('trust proxy', 1);
app.use(helmetMiddleware);
app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: JSON_BODY_LIMIT }));
app.use(
  cors({
    origin: getCorsOrigins(),
    credentials: true,
  })
);
app.use(apiLimiter);

connectDB();

app.use('/orders', ordersRouter);

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    message: 'Internal Server Error',
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Not Found',
  });
});

module.exports = app;
