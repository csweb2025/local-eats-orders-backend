require('dotenv').config();
const { requireEnv } = require('../config/env');
requireEnv('MONGODB_URI');
requireEnv('JWT_SECRET');

const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const connectDB = require('../config/database');
const ordersRouter = require('../routes/orders');

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));

// Debug: log incoming requests to understand paths from Nginx/mobile
app.use((req, res, next) => {
  console.log('[orders-backend] incoming:', req.method, req.url);
  next();
});

app.use(
  cors({
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000', 'http://localhost'],
    credentials: true,
  })
);

connectDB();

// Orders router mounted at `/orders`.
// Nginx maps `/api/orders/*` to `/orders/*` (see nginx.conf).
app.use('/', ordersRouter);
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
