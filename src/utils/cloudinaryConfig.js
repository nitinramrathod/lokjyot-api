const cloudinary = require('cloudinary').v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'dhbdyzowd',
  api_key: process.env.CLOUDINARY_API_KEY || '962655817922994',
  api_secret: process.env.CLOUDINARY_API_SECRET || 'gQxSU_ncFEBcgBWUkcVqmqk3i98',
});

module.exports = cloudinary;
