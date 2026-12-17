const Joi = require('joi');
const mongoose = require('mongoose');
const Category = require('../models/category.model');
const Tag = require('../models/tag.model');
const Faq = require('../models/faq.model');
const News = require('../models/news.model');
const User = require('../models/user.model');
const { normalizeRole } = require('../middleware/rbac.middleware');
const { logActivity } = require('../utils/helper/activityLogger');
const { transliterateSlug } = require('../utils/helper/slugify');
const uploadCoudinary = require('../utils/uploadCloudinary');
const {
  CONTENT_LIMITS,
  researchTopic,
  generateContentItems,
  stripHtmlToPlainText,
} = require('../services/gemini.service');
const {
  MIN_ARTICLE_CHARS,
  MAX_ARTICLE_CHARS,
  matchAgainstList,
  matchFaqAgainstList,
  validateGeneratedItems,
} = require('../services/aiValidation.service');

const VALID_TYPES = Object.keys(CONTENT_LIMITS);

const requestSchema = Joi.object({
  contentType: Joi.string()
    .valid(...VALID_TYPES)
    .required(),
  description: Joi.string().trim().min(5).max(2000).required(),
  count: Joi.number().integer().min(1).max(50).required(),
  language: Joi.string().valid('Marathi', 'English', 'Marathi + English').default('Marathi'),
  researchContext: Joi.object().unknown(true).allow(null).optional(),
}).unknown(true);

function validateLimit(contentType, count) {
  const max = CONTENT_LIMITS[contentType];
  if (!max) {
    return `Invalid contentType. Allowed: ${VALID_TYPES.join(', ')}`;
  }
  const num = Number(count);
  if (!Number.isInteger(num) || num < 1 || num > max) {
    return `Quantity for "${contentType}" must be between 1 and ${max}.`;
  }
  return null;
}

const research = async (request, reply) => {
  try {
    const body = request.body || {};
    const { error, value } = requestSchema.validate(body, { abortEarly: false });
    if (error) {
      return reply.status(400).send({
        message: error.details.map((d) => d.message).join(' '),
      });
    }

    const limitErr = validateLimit(value.contentType, value.count);
    if (limitErr) {
      return reply.status(400).send({ message: limitErr });
    }

    const result = await researchTopic({
      description: value.description,
      contentType: value.contentType,
      count: value.count,
      language: value.language,
    });

    return reply.status(200).send({
      message: 'Research completed successfully.',
      data: result,
    });
  } catch (error) {
    request.log.error({ err: error.message }, 'AI research failed');
    return reply.status(error.statusCode || 500).send({
      message: error.message || 'Failed to complete AI research.',
    });
  }
};

const generate = async (request, reply) => {
  try {
    const body = request.body || {};
    const { error, value } = requestSchema.validate(body, { abortEarly: false });
    if (error) {
      return reply.status(400).send({
        message: error.details.map((d) => d.message).join(' '),
      });
    }

    const limitErr = validateLimit(value.contentType, value.count);
    if (limitErr) {
      return reply.status(400).send({ message: limitErr });
    }

    const [existingCategories, existingTags, existingFaqs] = await Promise.all([
      Category.find({}).select('_id name slug').lean(),
      Tag.find({}).select('_id name slug').lean(),
      value.contentType === 'faq'
        ? Faq.find({}).select('_id question').lean()
        : Promise.resolve([]),
    ]);

    const { items, failed, model } = await generateContentItems({
      contentType: value.contentType,
      description: value.description,
      count: value.count,
      language: value.language,
      researchContext: value.researchContext || null,
      existingCategories,
      existingTags,
      existingFaqs,
    });

    const validatedItems = await validateGeneratedItems({
      contentType: value.contentType,
      items,
    });

    return reply.status(200).send({
      message:
        validatedItems.length > 0
          ? `Generated ${validatedItems.length} ${value.contentType} item(s).`
          : 'No items were generated.',
      data: {
        contentType: value.contentType,
        model,
        items: validatedItems,
        failed,
      },
    });
  } catch (error) {
    request.log.error({ err: error.message }, 'AI generation failed');
    return reply.status(error.statusCode || 500).send({
      message: error.message || 'Failed to generate AI content.',
    });
  }
};

const validate = async (request, reply) => {
  try {
    const { contentType, items } = request.body || {};
    if (!VALID_TYPES.includes(contentType)) {
      return reply.status(400).send({
        message: `Invalid contentType. Allowed: ${VALID_TYPES.join(', ')}`,
      });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ message: 'Items array is required.' });
    }
    if (items.length > CONTENT_LIMITS[contentType]) {
      return reply.status(400).send({
        message: `Cannot validate more than ${CONTENT_LIMITS[contentType]} ${contentType} items at once.`,
      });
    }

    const validatedItems = await validateGeneratedItems({ contentType, items });
    return reply.status(200).send({
      message: 'Validation completed.',
      data: {
        contentType,
        items: validatedItems,
      },
    });
  } catch (error) {
    request.log.error({ err: error.message }, 'AI validation failed');
    return reply.status(500).send({
      message: error.message || 'Failed to validate content.',
    });
  }
};

async function ensureUniqueNewsSlug(desiredSlug, fallbackName) {
  const base = transliterateSlug(desiredSlug || fallbackName) || `ai-news-${Date.now()}`;
  let candidate = base;
  let counter = 2;
  while (await News.exists({ slug: candidate })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

const save = async (request, reply) => {
  try {
    const { contentType, items } = request.body || {};
    if (!VALID_TYPES.includes(contentType)) {
      return reply.status(400).send({
        message: `Invalid contentType. Allowed: ${VALID_TYPES.join(', ')}`,
      });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return reply.status(400).send({ message: 'Select at least one item to save.' });
    }
    if (items.length > CONTENT_LIMITS[contentType]) {
      return reply.status(400).send({
        message: `Cannot save more than ${CONTENT_LIMITS[contentType]} ${contentType} items at once.`,
      });
    }

    const role = normalizeRole(request.user?.role);
    if (contentType === 'faq' && role !== 'admin') {
      return reply.status(403).send({ message: 'Forbidden: only admins can save FAQs.' });
    }
    if ((contentType === 'category' || contentType === 'tag') && !['admin', 'editor'].includes(role)) {
      return reply.status(403).send({
        message: 'Forbidden: only admins or editors can save categories or tags.',
      });
    }

    const authUser = await User.findById(request.user?.userId).select('_id name email').lean();
    if (!authUser) {
      return reply.status(401).send({ message: 'Authenticated user record not found.' });
    }
    const authorName = authUser.name || authUser.email || 'Admin';

    const saved = [];
    const skipped = [];
    const failed = [];

    if (contentType === 'news' || contentType === 'article') {
      const existingCategories = await Category.find({}).select('_id name slug').lean();
      const existingTags = await Tag.find({}).select('_id name slug').lean();
      const canCreateTaxonomy = ['admin', 'editor'].includes(role);

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        try {
          const name = String(item.name || '').trim();
          const shortDesc = String(item.short_description || '').trim();
          const longDesc = String(item.long_description || '').trim();
          const plainLen = stripHtmlToPlainText(longDesc).length;

          if (name.length < 3 || name.length > 200) {
            failed.push({ index: i, name, reason: 'Title must be between 3 and 200 characters.' });
            continue;
          }
          if (plainLen < MIN_ARTICLE_CHARS) {
            failed.push({
              index: i,
              name,
              reason: `Content body is ${plainLen} chars; minimum ${MIN_ARTICLE_CHARS} chars required.`,
            });
            continue;
          }
          if (plainLen > MAX_ARTICLE_CHARS) {
            failed.push({
              index: i,
              name,
              reason: `Content body is ${plainLen} chars; maximum ${MAX_ARTICLE_CHARS} chars allowed.`,
            });
            continue;
          }

          // Resolve Category (reuse existing or create new inactive)
          let categoryId = null;
          if (item.categoryId && mongoose.Types.ObjectId.isValid(item.categoryId)) {
            const exists = existingCategories.find((c) => String(c._id) === String(item.categoryId));
            if (exists) categoryId = exists._id;
          }
          if (!categoryId && item.suggestedCategory) {
            const catMatch = matchAgainstList(item.suggestedCategory, '', existingCategories);
            if (catMatch.isDuplicate && catMatch.matchedExisting) {
              categoryId = catMatch.matchedExisting._id;
            } else if (canCreateTaxonomy) {
              const newCat = await Category.create({
                name: String(item.suggestedCategory).trim(),
                status: 'inactive',
              });
              existingCategories.push({ _id: newCat._id, name: newCat.name, slug: newCat.slug });
              categoryId = newCat._id;
            }
          }
          if (!categoryId && existingCategories.length > 0) {
            categoryId = existingCategories[0]._id;
          }
          if (!categoryId) {
            failed.push({ index: i, name, reason: 'No valid category available.' });
            continue;
          }

          // Resolve Tags (reuse existing or create new inactive)
          const resolvedTagIds = [];
          const seenTagIds = new Set();

          if (Array.isArray(item.tagIds)) {
            for (const tid of item.tagIds) {
              if (mongoose.Types.ObjectId.isValid(tid) && !seenTagIds.has(String(tid))) {
                seenTagIds.add(String(tid));
                resolvedTagIds.push(tid);
              }
            }
          }

          if (Array.isArray(item.suggestedTags)) {
            for (const rawTagName of item.suggestedTags) {
              const tagName = String(rawTagName || '').trim();
              if (tagName.length < 3) continue;
              const tagMatch = matchAgainstList(tagName, '', existingTags);
              if (tagMatch.isDuplicate && tagMatch.matchedExisting) {
                const eid = String(tagMatch.matchedExisting._id);
                if (!seenTagIds.has(eid)) {
                  seenTagIds.add(eid);
                  resolvedTagIds.push(eid);
                }
              } else if (canCreateTaxonomy) {
                const newTag = await Tag.create({ name: tagName, status: 'inactive' });
                existingTags.push({ _id: newTag._id, name: newTag.name, slug: newTag.slug });
                const nid = String(newTag._id);
                seenTagIds.add(nid);
                resolvedTagIds.push(nid);
              }
            }
          }

          const uniqueSlug = await ensureUniqueNewsSlug(item.slug, name);

          const created = await News.create({
            name,
            slug: uniqueSlug,
            short_description: shortDesc,
            long_description: longDesc,
            type: contentType,
            status: 'inactive', // ALWAYS inactive by default
            category: categoryId,
            tags: resolvedTagIds,
            publisher: authUser._id,
            author_name: authorName,
            publish_date: new Date(),
            location: String(item.location || 'Jalna, Maharashtra').trim().slice(0, 100),
            country: String(item.country || 'India').trim(),
            taluka: String(item.taluka || '').trim(),
            seoTitle: String(item.seoTitle || name).trim(),
            seoDescription: String(item.seoDescription || shortDesc).trim(),
            entities: Array.isArray(item.entities) ? item.entities : [],
            contentLabel: ['news', 'opinion', 'sponsored', 'press_release', 'fact_check'].includes(
              item.contentLabel
            )
              ? item.contentLabel
              : 'news',
            sourceInfo: String(item.sourceInfo || '').trim(),
            researchNotes: String(item.researchNotes || '').trim(),
            sourceUrls: Array.isArray(item.sourceUrls) ? item.sourceUrls : [],
            image: String(item.image || '').trim() || undefined,
            isAiGenerated: true,
          });

          await logActivity({
            user: request.user,
            action: 'create',
            entityType: 'news',
            entityId: created._id,
            summary: `AI-generated ${contentType} saved as inactive draft: ${created.name}`,
          });

          saved.push({
            _id: created._id,
            name: created.name,
            slug: created.slug,
            status: created.status,
            type: created.type,
          });
        } catch (err) {
          failed.push({
            index: i,
            name: item?.name || `Item ${i + 1}`,
            reason: err.message || 'Database save failed.',
          });
        }
      }
    } else if (contentType === 'category') {
      const existingCategories = await Category.find({}).select('_id name slug').lean();

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const name = String(item.name || '').trim();
        if (name.length < 3 || name.length > 200) {
          failed.push({ index: i, name, reason: 'Category name must be 3-200 characters.' });
          continue;
        }
        const dup = matchAgainstList(name, item.slug, existingCategories);
        if (dup.isDuplicate) {
          skipped.push({
            index: i,
            name,
            reason: dup.reason,
            existing: dup.matchedExisting,
          });
          continue;
        }
        try {
          const created = await Category.create({
            name,
            slug: transliterateSlug(item.slug || name),
            description: String(item.description || '').trim(),
            seoTitle: String(item.seoTitle || name).trim(),
            seoDescription: String(item.seoDescription || '').trim(),
            status: 'inactive',
          });
          existingCategories.push({ _id: created._id, name: created.name, slug: created.slug });
          saved.push({ _id: created._id, name: created.name, slug: created.slug, status: created.status });
        } catch (err) {
          failed.push({ index: i, name, reason: err.message });
        }
      }
    } else if (contentType === 'tag') {
      const existingTags = await Tag.find({}).select('_id name slug').lean();

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const name = String(item.name || '').trim();
        if (name.length < 3 || name.length > 200) {
          failed.push({ index: i, name, reason: 'Tag name must be 3-200 characters.' });
          continue;
        }
        const dup = matchAgainstList(name, item.slug, existingTags);
        if (dup.isDuplicate) {
          skipped.push({
            index: i,
            name,
            reason: dup.reason,
            existing: dup.matchedExisting,
          });
          continue;
        }
        try {
          const created = await Tag.create({
            name,
            slug: transliterateSlug(item.slug || name),
            description: String(item.description || '').trim(),
            status: 'inactive',
          });
          existingTags.push({ _id: created._id, name: created.name, slug: created.slug });
          saved.push({ _id: created._id, name: created.name, slug: created.slug, status: created.status });
        } catch (err) {
          failed.push({ index: i, name, reason: err.message });
        }
      }
    } else if (contentType === 'faq') {
      const existingFaqs = await Faq.find({}).select('_id question').lean();

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const question = String(item.question || '').trim();
        const answer = String(item.answer || '').trim();
        if (question.length < 5 || answer.length < 5) {
          failed.push({ index: i, question, reason: 'Question and answer must be at least 5 characters.' });
          continue;
        }
        const dup = matchFaqAgainstList(question, existingFaqs);
        if (dup.isDuplicate) {
          skipped.push({
            index: i,
            question,
            reason: dup.reason,
            existing: dup.matchedExisting,
          });
          continue;
        }
        try {
          const created = await Faq.create({
            question,
            answer,
            category: String(item.category || 'General').trim(),
            displayOrder: Number(item.displayOrder) || 0,
            status: 'draft', // ALWAYS inactive/draft by default
            createdBy: authUser._id,
          });
          existingFaqs.push({ _id: created._id, question: created.question });
          saved.push({ _id: created._id, question: created.question, status: created.status });
        } catch (err) {
          failed.push({ index: i, question, reason: err.message });
        }
      }
    }

    return reply.status(200).send({
      message: `Saved ${saved.length} ${contentType} record(s) as inactive drafts.`,
      data: {
        contentType,
        saved,
        skipped,
        failed,
      },
    });
  } catch (error) {
    request.log.error({ err: error.message }, 'AI save failed');
    return reply.status(500).send({
      message: error.message || 'Failed to save AI-generated content.',
    });
  }
};

const uploadImage = async (request, reply) => {
  try {
    if (!request.isMultipart || !request.isMultipart()) {
      return reply.status(400).send({ message: 'Multipart form-data with an image file is required.' });
    }
    const part = await request.file();
    if (!part) {
      return reply.status(400).send({ message: 'No image file provided.' });
    }
    const url = await uploadCoudinary(part);
    return reply.status(200).send({
      message: 'Image uploaded successfully.',
      data: { url },
    });
  } catch (error) {
    request.log.error({ err: error.message }, 'AI featured image upload failed');
    return reply.status(error.statusCode || 500).send({
      message: error.message || 'Failed to upload image.',
    });
  }
};

module.exports = {
  research,
  generate,
  validate,
  save,
  uploadImage,
};
