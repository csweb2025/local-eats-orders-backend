const mongoose = require('mongoose');
const { requireEnv } = require('./env');

const connectDB = async () => {
  try {
    const uri = requireEnv('MONGODB_URI');
    const conn = await mongoose.connect(uri);

    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
