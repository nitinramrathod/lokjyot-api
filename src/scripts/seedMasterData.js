require('dotenv').config();
const mongoose = require('mongoose');
const { connectDB } = require('../utils/dbConnection');
const { State, District, SubDistrict } = require('../models/location.model');
const Faq = require('../models/faq.model');
const News = require('../models/news.model');

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const LOCATION_SEED = [
  {
    name: 'Maharashtra',
    code: 'MH',
    districts: [
      {
        name: 'Jalna',
        subDistricts: [
          'Jalna',
          'Ambad',
          'Badnapur',
          'Bhokardan',
          'Ghansawangi',
          'Jafrabad',
          'Mantha',
          'Partur',
        ],
      },
      {
        name: 'Chhatrapati Sambhajinagar',
        subDistricts: [
          'Chhatrapati Sambhajinagar',
          'Paithan',
          'Gangapur',
          'Vaijapur',
          'Kannad',
          'Khuldabad',
          'Sillod',
          'Soegaon',
          'Phulambri',
        ],
      },
      {
        name: 'Pune',
        subDistricts: ['Pune City', 'Haveli', 'Baramati', 'Maval', 'Mulshi', 'Shirur', 'Junnar'],
      },
      {
        name: 'Mumbai',
        subDistricts: ['Mumbai City', 'Andheri', 'Borivali', 'Kurla'],
      },
      {
        name: 'Nagpur',
        subDistricts: ['Nagpur Urban', 'Nagpur Rural', 'Kamptee', 'Hingna', 'Ramtek'],
      },
      {
        name: 'Nashik',
        subDistricts: ['Nashik', 'Igatpuri', 'Sinnar', 'Malegaon', 'Niphad'],
      },
      {
        name: 'Beed',
        subDistricts: ['Beed', 'Georai', 'Majalgaon', 'Ambajogai', 'Parli'],
      },
      {
        name: 'Parbhani',
        subDistricts: ['Parbhani', 'Jintur', 'Sailu', 'Gangakhed', 'Pathri'],
      },
      {
        name: 'Nanded',
        subDistricts: ['Nanded', 'Kinwat', 'Hadgaon', 'Deglur', 'Bhokar'],
      },
      {
        name: 'Latur',
        subDistricts: ['Latur', 'Udgir', 'Ausa', 'Nilanga', 'Ahmadpur'],
      },
    ],
  },
  {
    name: 'Delhi',
    code: 'DL',
    districts: [
      { name: 'New Delhi', subDistricts: ['Chanakyapuri', 'Connaught Place', 'Vasant Vihar'] },
      { name: 'South Delhi', subDistricts: ['Hauz Khas', 'Mehrauli', 'Saket'] },
    ],
  },
  {
    name: 'Karnataka',
    code: 'KA',
    districts: [
      { name: 'Bengaluru Urban', subDistricts: ['Bengaluru North', 'Bengaluru South', 'Yelahanka'] },
      { name: 'Mysuru', subDistricts: ['Mysuru', 'Nanjangud', 'Hunsur'] },
    ],
  },
  {
    name: 'Gujarat',
    code: 'GJ',
    districts: [
      { name: 'Ahmedabad', subDistricts: ['Ahmedabad City', 'Daskroi', 'Sanand'] },
      { name: 'Surat', subDistricts: ['Surat City', 'Choryasi', 'Olpad'] },
    ],
  },
];

const FAQ_SEED = [
  {
    question: 'How do I create a reader account on Lokjyot News?',
    answer:
      'You can sign up or sign in instantly using Google OAuth or your email address with a one-time verification code (OTP). Public registration always creates a Reader account.',
    category: 'Account & Login',
    displayOrder: 1,
    status: 'published',
  },
  {
    question: 'How can I customize news for my district and sub-district?',
    answer:
      'Once signed in, open your Reader Profile Dashboard and navigate to News Preferences. Select your preferred State, District, Sub-district, Categories, and Topics to personalize your feed and notifications.',
    category: 'Personalization',
    displayOrder: 2,
    status: 'published',
  },
  {
    question: 'How do I enable or disable breaking news push notifications?',
    answer:
      'You can enable browser push notifications from the Reader Dashboard or when prompted on the website. You can revoke permission at any time from your Account Settings or your browser site settings.',
    category: 'Notifications',
    displayOrder: 3,
    status: 'published',
  },
  {
    question: 'Can readers submit local news or community stories?',
    answer:
      'Yes! Use the "Post Your News" banner or Contact Us page to submit a story tip or local report. All submissions are reviewed by our editorial team before publication.',
    category: 'Editorial & Submissions',
    displayOrder: 4,
    status: 'published',
  },
  {
    question: 'How do I save articles to read later?',
    answer:
      'Click the bookmark icon on any news article while signed in. Your saved articles remain accessible across sessions inside your Reader Profile Dashboard.',
    category: 'Reading Experience',
    displayOrder: 5,
    status: 'published',
  },
];

async function seedMasterData() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is required to run the seed script.');
    process.exit(1);
  }

  await connectDB(process.env.MONGODB_URI);

  for (const stateData of LOCATION_SEED) {
    const state = await State.findOneAndUpdate(
      { slug: slugify(stateData.name) },
      { name: stateData.name, code: stateData.code, slug: slugify(stateData.name), isActive: true },
      { upsert: true, new: true }
    );

    for (const distData of stateData.districts) {
      const district = await District.findOneAndUpdate(
        { state: state._id, name: distData.name },
        {
          name: distData.name,
          state: state._id,
          slug: slugify(`${stateData.code}-${distData.name}`),
          isActive: true,
        },
        { upsert: true, new: true }
      );

      for (const subName of distData.subDistricts) {
        await SubDistrict.findOneAndUpdate(
          { district: district._id, name: subName },
          {
            name: subName,
            district: district._id,
            state: state._id,
            slug: slugify(`${distData.name}-${subName}`),
            isActive: true,
          },
          { upsert: true, new: true }
        );
      }
    }
  }

  const faqCount = await Faq.countDocuments();
  if (faqCount === 0) {
    await Faq.insertMany(FAQ_SEED);
    console.log(`Seeded ${FAQ_SEED.length} default FAQs.`);
  }

  // Backfill transliterated slugs for any existing News without a slug
  const newsWithoutSlug = await News.find({ $or: [{ slug: { $exists: false } }, { slug: '' }, { slug: null }] });
  for (const item of newsWithoutSlug) {
    await item.save();
  }
  if (newsWithoutSlug.length > 0) {
    console.log(`Backfilled slugs for ${newsWithoutSlug.length} existing news items.`);
  }

  console.log('Master geographic data & FAQs seeded successfully.');
  await mongoose.disconnect();
}

if (require.main === module) {
  seedMasterData().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { seedMasterData, LOCATION_SEED, FAQ_SEED };
