const mongoose = require('mongoose');

const SiteSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default_news_area' },
    state: { type: mongoose.Schema.Types.ObjectId, ref: 'State', default: null },
    districts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'District' }],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.SiteSetting || mongoose.model('SiteSetting', SiteSettingSchema);
