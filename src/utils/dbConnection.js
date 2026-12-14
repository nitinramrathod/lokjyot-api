const mongoose = require('mongoose');

const connectDB = async (uri = process.env.MONGODB_URI) => {
  if (!uri) {
    console.warn('MONGODB_URI is not set. Skipping automatic database connection.');
    return null;
  }
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  try {
    const conn = await mongoose.connect(uri, {});
    console.log('Connected to Mongo Database Successfully...');
    return conn;
  } catch (err) {
    console.error('Error connecting to MongoDB:', err.message);
    return null;
  }
};

if (process.env.NODE_ENV !== 'test' && process.env.MONGODB_URI) {
  connectDB();
}

module.exports = { connectDB };
