const mongoose = require('mongoose');
const { mongoUri, nodeEnv } = require('./env');

async function connectDb() {
  if (!mongoUri) {
    if (nodeEnv === 'production') {
      throw new Error('MONGODB_URI is required in production; refusing to start without persistent storage.');
    }

    console.log('MongoDB not configured; running with in-memory demo data.');
    return false;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log('MongoDB connected');
    return true;
  } catch (error) {
    if (nodeEnv === 'production') {
      console.error('MongoDB connection failed in production; refusing to start without persistent storage.');
      throw error;
    }

    console.warn('MongoDB connection failed. Falling back to in-memory mode:', error.message);
    return false;
  }
}

module.exports = { connectDb };
