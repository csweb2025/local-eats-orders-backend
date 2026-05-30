/* eslint-disable no-console */
require('dotenv').config();

const mongoose = require('mongoose');
const connectDB = require('../config/database');
const Order = require('../models/Order');
const User = require('../models/User');

async function main() {
  await connectDB();

  console.log('[sync-indexes] syncing Order...');
  await Order.syncIndexes();
  console.log('[sync-indexes] Order indexes:', await Order.collection.indexes());

  console.log('[sync-indexes] syncing User...');
  await User.syncIndexes();
  console.log('[sync-indexes] User indexes:', await User.collection.indexes());

  console.log('[sync-indexes] done');
  await mongoose.connection.close();
}

main().catch((err) => {
  console.error('[sync-indexes] failed:', err);
  process.exit(1);
});
