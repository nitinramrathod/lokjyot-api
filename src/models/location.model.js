const mongoose = require('mongoose');

const StateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    code: { type: String, trim: true, uppercase: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const DistrictSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    state: { type: mongoose.Schema.Types.ObjectId, ref: 'State', required: true, index: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
DistrictSchema.index({ state: 1, name: 1 }, { unique: true });

const SubDistrictSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    district: { type: mongoose.Schema.Types.ObjectId, ref: 'District', required: true, index: true },
    state: { type: mongoose.Schema.Types.ObjectId, ref: 'State', required: true, index: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
SubDistrictSchema.index({ district: 1, name: 1 }, { unique: true });

const State = mongoose.model('State', StateSchema);
const District = mongoose.model('District', DistrictSchema);
const SubDistrict = mongoose.model('SubDistrict', SubDistrictSchema);

module.exports = { State, District, SubDistrict };
