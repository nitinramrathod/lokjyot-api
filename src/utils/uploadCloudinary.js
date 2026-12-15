const cloudinary = require('./cloudinaryConfig');
const fs = require('fs');
const path = require('path');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

const uploadCoudinary = async (part) => {
  if (part.mimetype && !ALLOWED_MIME_TYPES.has(part.mimetype.toLowerCase())) {
    const err = new Error(
      `Unsupported file type (${part.mimetype}). Allowed: JPEG, PNG, WebP, GIF, MP4, WebM.`
    );
    err.statusCode = 400;
    throw err;
  }

  const tempDir = path.join(__dirname, 'tmp');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  const safeName = `${Date.now()}-${(part.filename || 'upload.jpg').replace(
    /[^a-zA-Z0-9._-]/g,
    '_'
  )}`;
  const filePath = path.join(tempDir, safeName);

  await new Promise((resolve, reject) => {
    const writeStream = fs.createWriteStream(filePath);
    part.file.pipe(writeStream);
    part.file.on('error', reject);
    writeStream.on('finish', resolve);
    writeStream.on('error', reject);
  });

  try {
    if (
      !process.env.CLOUDINARY_CLOUD_NAME ||
      !process.env.CLOUDINARY_API_KEY ||
      !process.env.CLOUDINARY_API_SECRET
    ) {
      throw new Error(
        'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are not configured in backend environment variables.'
      );
    }

    const isVideo = part.mimetype && part.mimetype.startsWith('video/');
    const result = await cloudinary.uploader.upload(filePath, {
      folder: 'lokjyot_news_images',
      resource_type: isVideo ? 'video' : 'image',
    });

    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return result.secure_url;
  } catch (err) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    console.error('Cloudinary upload failed:', err);
    throw new Error(`Upload failed: ${err?.message || 'Cloudinary error'}`);
  }
};

module.exports = uploadCoudinary;
