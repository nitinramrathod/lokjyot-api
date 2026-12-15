const Joi = require('joi');
const mongoose = require('mongoose');
const { State, District, SubDistrict } = require('../models/location.model');
const News = require('../models/news.model');
const SiteSetting = require('../models/siteSetting.model');
const { handleValidationError } = require('../utils/helper/validationErrorMessage');
const parseRequestBody = require('../utils/helper/parseRequestBody');

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const validateGeographicHierarchy = async ({ stateId, districtId, subDistrictId }) => {
  if (stateId && !mongoose.Types.ObjectId.isValid(stateId)) {
    return { valid: false, message: 'Invalid state ID format.' };
  }
  if (districtId && !mongoose.Types.ObjectId.isValid(districtId)) {
    return { valid: false, message: 'Invalid district ID format.' };
  }
  if (subDistrictId && !mongoose.Types.ObjectId.isValid(subDistrictId)) {
    return { valid: false, message: 'Invalid sub-district ID format.' };
  }

  let stateDoc = null;
  let districtDoc = null;
  let subDistrictDoc = null;

  if (stateId) {
    stateDoc = await State.findById(stateId);
    if (!stateDoc) return { valid: false, message: 'Selected state does not exist.' };
  }

  if (districtId) {
    districtDoc = await District.findById(districtId);
    if (!districtDoc) return { valid: false, message: 'Selected district does not exist.' };
    if (stateDoc && String(districtDoc.state) !== String(stateDoc._id)) {
      return { valid: false, message: 'Selected district does not belong to the selected state.' };
    }
  }

  if (subDistrictId) {
    subDistrictDoc = await SubDistrict.findById(subDistrictId);
    if (!subDistrictDoc) return { valid: false, message: 'Selected sub-district does not exist.' };
    if (districtDoc && String(subDistrictDoc.district) !== String(districtDoc._id)) {
      return {
        valid: false,
        message: 'Selected sub-district does not belong to the selected district.',
      };
    }
    if (stateDoc && String(subDistrictDoc.state) !== String(stateDoc._id)) {
      return {
        valid: false,
        message: 'Selected sub-district does not belong to the selected state.',
      };
    }
  }

  return { valid: true, stateDoc, districtDoc, subDistrictDoc };
};

const getStates = async (request, reply) => {
  try {
    const count = await State.countDocuments();
    if (count === 0) {
      const { LOCATION_SEED } = require('../scripts/seedMasterData');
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
    }

    const { search, page, limit } = request.query;
    const query = { isActive: true };
    if (search) query.name = { $regex: search, $options: 'i' };

    if (page || limit) {
      const pageNum = Math.max(1, Number(page) || 1);
      const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
      const skip = (pageNum - 1) * limitNum;
      const [states, total] = await Promise.all([
        State.find(query).sort({ name: 1 }).skip(skip).limit(limitNum).lean(),
        State.countDocuments(query),
      ]);
      return reply.status(200).send({
        message: 'States fetched successfully',
        data: states,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      });
    }

    const states = await State.find(query).sort({ name: 1 }).lean();
    return reply.status(200).send({ message: 'States fetched successfully', data: states });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch states.' });
  }
};

const getDistricts = async (request, reply) => {
  try {
    const { stateId, search, page, limit } = request.query;
    const query = { isActive: true };
    if (stateId) {
      if (!mongoose.Types.ObjectId.isValid(stateId)) {
        return reply.status(400).send({ message: 'Invalid stateId.' });
      }
      query.state = stateId;
    }
    if (search) query.name = { $regex: search, $options: 'i' };

    if (page || limit) {
      const pageNum = Math.max(1, Number(page) || 1);
      const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
      const skip = (pageNum - 1) * limitNum;
      const [districts, total] = await Promise.all([
        District.find(query).populate('state', 'name code').sort({ name: 1 }).skip(skip).limit(limitNum).lean(),
        District.countDocuments(query),
      ]);
      return reply.status(200).send({
        message: 'Districts fetched successfully',
        data: districts,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      });
    }

    const districts = await District.find(query)
      .populate('state', 'name code')
      .sort({ name: 1 })
      .lean();
    return reply.status(200).send({ message: 'Districts fetched successfully', data: districts });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch districts.' });
  }
};

const getSubDistricts = async (request, reply) => {
  try {
    const { districtId, stateId, search, page, limit } = request.query;
    const query = { isActive: true };
    if (districtId) {
      if (!mongoose.Types.ObjectId.isValid(districtId)) {
        return reply.status(400).send({ message: 'Invalid districtId.' });
      }
      query.district = districtId;
    }
    if (stateId) {
      if (!mongoose.Types.ObjectId.isValid(stateId)) {
        return reply.status(400).send({ message: 'Invalid stateId.' });
      }
      query.state = stateId;
    }
    if (search) query.name = { $regex: search, $options: 'i' };

    if (page || limit) {
      const pageNum = Math.max(1, Number(page) || 1);
      const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
      const skip = (pageNum - 1) * limitNum;
      const [subDistricts, total] = await Promise.all([
        SubDistrict.find(query)
          .populate('district', 'name')
          .populate('state', 'name code')
          .sort({ name: 1 })
          .skip(skip)
          .limit(limitNum)
          .lean(),
        SubDistrict.countDocuments(query),
      ]);
      return reply.status(200).send({
        message: 'Sub-districts fetched successfully',
        data: subDistricts,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
      });
    }

    const subDistricts = await SubDistrict.find(query)
      .populate('district', 'name')
      .populate('state', 'name code')
      .sort({ name: 1 })
      .lean();
    return reply
      .status(200)
      .send({ message: 'Sub-districts fetched successfully', data: subDistricts });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to fetch sub-districts.' });
  }
};

const createState = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      name: Joi.string().min(2).max(100).required(),
      code: Joi.string().min(2).max(10).optional().allow(''),
    }).unknown(true);
    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const state = await State.create({
      name: fields.name.trim(),
      code: (fields.code || fields.name.slice(0, 2)).toUpperCase(),
      slug: slugify(fields.name),
    });
    return reply.status(201).send({ message: 'State created successfully', data: state });
  } catch (error) {
    if (error.code === 11000) {
      return reply.status(409).send({ message: 'State already exists.' });
    }
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to create state.' });
  }
};

const createDistrict = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      name: Joi.string().min(2).max(100).required(),
      state: Joi.string().required(),
    }).unknown(true);
    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const check = await validateGeographicHierarchy({ stateId: fields.state });
    if (!check.valid) return reply.status(400).send({ message: check.message });

    const district = await District.create({
      name: fields.name.trim(),
      state: fields.state,
      slug: slugify(`${check.stateDoc.code || check.stateDoc.name}-${fields.name}`),
    });
    return reply.status(201).send({ message: 'District created successfully', data: district });
  } catch (error) {
    if (error.code === 11000) {
      return reply.status(409).send({ message: 'District already exists in this state.' });
    }
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to create district.' });
  }
};

const createSubDistrict = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const schema = Joi.object({
      name: Joi.string().min(2).max(100).required(),
      district: Joi.string().required(),
      state: Joi.string().optional(),
    }).unknown(true);
    const invalid = await handleValidationError(fields, reply, schema);
    if (invalid) return;

    const check = await validateGeographicHierarchy({
      stateId: fields.state,
      districtId: fields.district,
    });
    if (!check.valid) return reply.status(400).send({ message: check.message });

    const subDistrict = await SubDistrict.create({
      name: fields.name.trim(),
      district: fields.district,
      state: check.districtDoc.state,
      slug: slugify(`${check.districtDoc.name}-${fields.name}`),
    });
    return reply
      .status(201)
      .send({ message: 'Sub-district created successfully', data: subDistrict });
  } catch (error) {
    if (error.code === 11000) {
      return reply.status(409).send({ message: 'Sub-district already exists in this district.' });
    }
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to create sub-district.' });
  }
};

const deleteState = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid state ID.' });
    }
    const usedInDistrict = await District.exists({ state: id });
    if (usedInDistrict) {
      return reply.status(400).send({ message: 'Delete districts in this state first.' });
    }
    const usedInNews = await News.exists({ state: id });
    if (usedInNews) {
      return reply.status(400).send({ message: 'State is referenced by existing news.' });
    }
    await State.findByIdAndDelete(id);
    return reply.status(200).send({ message: 'State deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to delete state.' });
  }
};

const deleteDistrict = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid district ID.' });
    }
    const usedInSub = await SubDistrict.exists({ district: id });
    if (usedInSub) {
      return reply.status(400).send({ message: 'Delete sub-districts in this district first.' });
    }
    const usedInNews = await News.exists({ district: id });
    if (usedInNews) {
      return reply.status(400).send({ message: 'District is referenced by existing news.' });
    }
    await District.findByIdAndDelete(id);
    return reply.status(200).send({ message: 'District deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to delete district.' });
  }
};

const deleteSubDistrict = async (request, reply) => {
  try {
    const { id } = request.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return reply.status(400).send({ message: 'Invalid sub-district ID.' });
    }
    const usedInNews = await News.exists({ subDistrict: id });
    if (usedInNews) {
      return reply.status(400).send({ message: 'Sub-district is referenced by existing news.' });
    }
    await SubDistrict.findByIdAndDelete(id);
    return reply.status(200).send({ message: 'Sub-district deleted successfully.' });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to delete sub-district.' });
  }
};

const getNewsArea = async (request, reply) => {
  try {
    const doc = await SiteSetting.findOne({ key: 'default_news_area' })
      .populate('state', 'name code')
      .populate('districts', 'name state')
      .lean();

    if (doc?.districts?.length > 0) {
      return reply.status(200).send({
        data: {
          state: doc.state || null,
          districts: doc.districts.slice(0, 3),
        },
      });
    }

    // Default to Jalna district when no custom area is configured
    const jalnaDistrict = await District.findOne({ name: /^jalna$/i })
      .populate('state', 'name code')
      .lean();

    return reply.status(200).send({
      data: {
        state: jalnaDistrict?.state || null,
        districts: jalnaDistrict
          ? [{ _id: jalnaDistrict._id, name: jalnaDistrict.name, state: jalnaDistrict.state?._id }]
          : [],
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to load news area settings.' });
  }
};

const updateNewsArea = async (request, reply) => {
  try {
    const fields = await parseRequestBody(request);
    const stateId = fields.state && mongoose.Types.ObjectId.isValid(fields.state) ? fields.state : null;
    const rawDistricts = Array.isArray(fields.districts) ? fields.districts : [];
    const districtIds = rawDistricts
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .slice(0, 3);

    if (rawDistricts.length > 3) {
      return reply.status(400).send({ message: 'Maximum 3 districts can be selected for the homepage news area.' });
    }

    const updated = await SiteSetting.findOneAndUpdate(
      { key: 'default_news_area' },
      {
        $set: {
          key: 'default_news_area',
          state: stateId,
          districts: districtIds,
          updatedBy: request.user?.userId || null,
        },
      },
      { new: true, upsert: true }
    )
      .populate('state', 'name code')
      .populate('districts', 'name state')
      .lean();

    return reply.status(200).send({
      message: 'Homepage news area updated successfully.',
      data: {
        state: updated?.state || null,
        districts: updated?.districts || [],
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({ message: 'Failed to update news area settings.' });
  }
};

module.exports = {
  validateGeographicHierarchy,
  getStates,
  getDistricts,
  getSubDistricts,
  createState,
  createDistrict,
  createSubDistrict,
  deleteState,
  deleteDistrict,
  deleteSubDistrict,
  getNewsArea,
  updateNewsArea,
};
