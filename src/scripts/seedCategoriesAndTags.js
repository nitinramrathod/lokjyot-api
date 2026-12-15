require('dotenv').config();
const mongoose = require('mongoose');
const Category = require('../models/category.model');
const Tag = require('../models/tag.model');

const CATEGORIES_SEED = [
  'Roads & Highways',
  'Corruption & Vigilance',
  'Local News',
  'Jalna News',
  'Maharashtra',
  'National',
  'International',
  'Politics',
  'Elections',
  'Crime & Law',
  'Courts & Judiciary',
  'Civic Issues',
  'Municipal & Panchayat',
  'Water Supply & Irrigation',
  'Electricity & Power',
  'Agriculture & Farming',
  'Weather & Monsoon',
  'Education & Exams',
  'Jobs & Recruitment',
  'Health & Hospitals',
  'Public Transport',
  'Railways',
  'Traffic & Safety',
  'Business & Economy',
  'Markets & Mandi',
  'Real Estate & Housing',
  'Industry & MIDC',
  'Startups & MSME',
  'Technology',
  'Cyber Crime',
  'Environment & Climate',
  'Forest & Wildlife',
  'Sports',
  'Cricket',
  'Entertainment',
  'Marathi Cinema',
  'Culture & Festivals',
  'Heritage & Tourism',
  'Religion & Spirituality',
  'Lifestyle',
  'Food & Nutrition',
  'Women & Child Welfare',
  'Youth & Campus',
  'Senior Citizens',
  'Social Welfare & Schemes',
  'Defense & Security',
  'Science & Space',
  'Automobiles',
  'Opinion & Editorial',
  'Fact Check',
];

const TAGS_SEED = [
  'Roads',
  'Potholes',
  'Highway Construction',
  'Road Safety',
  'Traffic Jam',
  'Bridge Repair',
  'Toll Plaza',
  'Corruption',
  'Bribery',
  'Anti-Corruption Bureau',
  'Scam',
  'Tender Irregularities',
  'Audit Report',
  'Illegal Construction',
  'Encroachment',
  'Water Crisis',
  'Drought',
  'Crop Damage',
  'MSP & Mandi Rates',
  'Farmer Protest',
  'Power Cut',
  'Load Shedding',
  'Drainage & Sanitation',
  'Garbage Management',
  'Street Lights',
  'Police Action',
  'FIR & Arrest',
  'Cyber Fraud',
  'Court Verdict',
  'High Court',
  'Government Scheme',
  'Budget & Funds',
  'Gram Panchayat',
  'Municipal Council',
  'Collector Office',
  'School & College',
  'Board Exams',
  'Government Jobs',
  'Hospital & Ambulance',
  'Dengue & Health Alert',
  'Heavy Rain',
  'Weather Alert',
  'Train Schedule',
  'MSRTC Bus',
  'Fuel Prices',
  'Gold & Silver',
  'Breaking News',
  'Exclusive',
  'Investigation',
  'Viral',
];

/**
 * Checks existing records case-insensitively and inserts only non-duplicate items.
 */
async function insertUniqueByName(Model, label, names) {
  const existingDocs = await Model.find({}).select('name').lean();
  const existingSet = new Set(
    existingDocs.map((doc) => String(doc.name || '').trim().toLowerCase())
  );

  const toInsert = [];
  const skipped = [];

  for (const rawName of names) {
    const cleanName = String(rawName || '').trim();
    const key = cleanName.toLowerCase();
    if (!cleanName) continue;

    if (existingSet.has(key)) {
      skipped.push(cleanName);
    } else {
      existingSet.add(key);
      toInsert.push({ name: cleanName });
    }
  }

  let insertedCount = 0;
  if (toInsert.length > 0) {
    const created = await Model.insertMany(toInsert, { ordered: false });
    insertedCount = created.length;
  }

  console.log(
    `[${label}] Existing before: ${existingDocs.length} | Inserted: ${insertedCount} | Skipped duplicates: ${skipped.length}`
  );
  if (skipped.length > 0) {
    console.log(`[${label}] Skipped:`, skipped.join(', '));
  }
}

async function run() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set in environment or .env');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB.');
  await insertUniqueByName(Category, 'Category', CATEGORIES_SEED);
  await insertUniqueByName(Tag, 'Tag', TAGS_SEED);
  await mongoose.disconnect();
  console.log('Categories and tags seed completed successfully.');
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
