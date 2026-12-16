const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';

const { buildApp } = require('../src/app');
const {
  matchAgainstList,
  matchFaqAgainstList,
  matchNewsAgainstList,
  MIN_ARTICLE_CHARS,
} = require('../src/services/aiValidation.service');
const { CONTENT_LIMITS } = require('../src/services/gemini.service');

describe('AI Content Generator - RBAC, Limits, Duplicate & Length Validation', () => {
  let app;
  let readerToken;
  let writerToken;
  let adminToken;

  before(async () => {
    app = buildApp({ logger: false });
    await app.ready();

    readerToken = app.jwt.sign({
      userId: '507f1f77bcf86cd799439011',
      email: 'reader@test.com',
      role: 'reader',
    });
    writerToken = app.jwt.sign({
      userId: '507f1f77bcf86cd799439012',
      email: 'writer@test.com',
      role: 'writer',
    });
    adminToken = app.jwt.sign({
      userId: '507f1f77bcf86cd799439013',
      email: 'admin@test.com',
      role: 'admin',
    });
  });

  after(async () => {
    await app.close();
  });

  it('Rejects unauthenticated and reader requests to AI endpoints', async () => {
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/research',
      payload: { contentType: 'news', description: 'Jalna news', count: 2 },
    });
    assert.equal(unauth.statusCode, 401);

    const readerRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/generate',
      headers: { Authorization: `Bearer ${readerToken}` },
      payload: { contentType: 'news', description: 'Jalna news', count: 2 },
    });
    assert.equal(readerRes.statusCode, 403);
  });

  it('Enforces maximum generation limits for news (10), article (10), category (50), tag (50), faq (50)', async () => {
    assert.equal(CONTENT_LIMITS.news, 10);
    assert.equal(CONTENT_LIMITS.article, 10);
    assert.equal(CONTENT_LIMITS.category, 50);
    assert.equal(CONTENT_LIMITS.tag, 50);
    assert.equal(CONTENT_LIMITS.faq, 50);

    const overNews = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/generate',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { contentType: 'news', description: 'Top news from Jalna', count: 11 },
    });
    assert.equal(overNews.statusCode, 400);

    const overFaq = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/research',
      headers: { Authorization: `Bearer ${adminToken}` },
      payload: { contentType: 'faq', description: 'Govt schemes FAQ', count: 51 },
    });
    assert.equal(overFaq.statusCode, 400);
  });

  it('Enforces role-based restrictions on saving FAQs and Categories/Tags', async () => {
    const writerFaq = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/save',
      headers: { Authorization: `Bearer ${writerToken}` },
      payload: {
        contentType: 'faq',
        items: [{ question: 'What is PM Kisan?', answer: 'A central farmer support scheme.' }],
      },
    });
    assert.equal(writerFaq.statusCode, 403);

    const writerCat = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai/save',
      headers: { Authorization: `Bearer ${writerToken}` },
      payload: {
        contentType: 'category',
        items: [{ name: 'AgriTech' }],
      },
    });
    assert.equal(writerCat.statusCode, 403);
  });

  it('Detects duplicate categories and tags regardless of case, hyphens, or whitespace', () => {
    const existingCats = [{ _id: '1', name: 'Agriculture', slug: 'agriculture' }];
    const catMatch = matchAgainstList('agriculture', '', existingCats);
    assert.equal(catMatch.isDuplicate, true);
    assert.equal(catMatch.matchedExisting.name, 'Agriculture');

    const existingTags = [{ _id: '2', name: 'Maharashtra Politics', slug: 'maharashtra-politics' }];
    const tagMatch = matchAgainstList('Maharashtra-Politics', '', existingTags);
    assert.equal(tagMatch.isDuplicate, true);
    assert.equal(tagMatch.matchedExisting.name, 'Maharashtra Politics');

    const freshTag = matchAgainstList('Jalna Cotton Market', '', existingTags);
    assert.equal(freshTag.isDuplicate, false);
  });

  it('Detects duplicate FAQs and duplicate News headlines/slugs', () => {
    const existingFaqs = [
      { _id: '10', question: 'How do farmers apply for crop insurance in Jalna?' },
    ];
    const dupFaq = matchFaqAgainstList('how do farmers apply for crop insurance in jalna', existingFaqs);
    assert.equal(dupFaq.isDuplicate, true);

    const existingNews = [
      { _id: '20', name: 'Jalna MIDC Industrial Expansion Announced', slug: 'jalna-midc-industrial-expansion-announced' },
    ];
    const dupNews = matchNewsAgainstList(
      'Jalna MIDC Industrial Expansion Announced',
      'jalna-midc-industrial-expansion-announced',
      existingNews
    );
    assert.equal(dupNews.isDuplicate, true);
  });

  it('Requires minimum 2,000 characters for news/articles', () => {
    assert.equal(MIN_ARTICLE_CHARS, 2000);
  });
});
