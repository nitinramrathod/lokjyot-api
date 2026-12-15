const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';

const { buildApp } = require('../src/app');
const { hashOtp, generateNumericOtp } = require('../src/services/otp.service');
const { scoreCandidateArticle } = require('../src/services/recommendation.service');
const { transliterateSlug } = require('../src/utils/helper/slugify');
const { buildOtpEmailHtml } = require('../src/services/email.service');

describe('Lokjyot API - Security, RBAC & Core Services', () => {
  let app;
  let readerToken;
  let writerToken;
  let adminToken;

  before(async () => {
    app = buildApp({ logger: false });
    await app.ready();

    readerToken = app.jwt.sign({ userId: '507f1f77bcf86cd799439011', email: 'reader@test.com', role: 'reader' });
    writerToken = app.jwt.sign({ userId: '507f1f77bcf86cd799439012', email: 'writer@test.com', role: 'writer' });
    adminToken = app.jwt.sign({ userId: '507f1f77bcf86cd799439013', email: 'admin@test.com', role: 'admin' });
  });

  after(async () => {
    await app.close();
  });

  it('GET / returns 200 welcome message', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.match(body.message, /Lokjyot/);
  });

  it('GET /health returns 200 ok status', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.status, 'ok');
    assert.ok('uptime' in body);
  });

  it('GET /api/v1/push/vapid-public-key returns 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/push/vapid-public-key' });
    assert.equal(res.statusCode, 200);
    assert.ok('publicKey' in res.json());
  });

  it('Rejects unauthenticated access to protected routes with 401', async () => {
    const protectedEndpoints = [
      { method: 'GET', url: '/api/v1/auth/me' },
      { method: 'GET', url: '/api/v1/reader/profile' },
      { method: 'GET', url: '/api/v1/bookmarks' },
      { method: 'GET', url: '/api/v1/faqs/admin' },
      { method: 'POST', url: '/api/v1/faqs' },
      { method: 'GET', url: '/api/v1/user' },
      { method: 'GET', url: '/api/v1/admin/news' },
      { method: 'GET', url: '/api/v1/push/admin/logs' },
      { method: 'GET', url: '/api/v1/dashboard/stats' },
    ];

    for (const ep of protectedEndpoints) {
      const res = await app.inject(ep);
      assert.equal(res.statusCode, 401, `Expected 401 for ${ep.method} ${ep.url}`);
    }
  });

  it('Blocks reader role from staff/admin endpoints with 403', async () => {
    const staffEndpoints = [
      { method: 'GET', url: '/api/v1/admin/news' },
      { method: 'POST', url: '/api/v1/faqs' },
      { method: 'GET', url: '/api/v1/user' },
      { method: 'POST', url: '/api/v1/push/admin/send' },
      { method: 'GET', url: '/api/v1/dashboard/stats' },
    ];

    for (const ep of staffEndpoints) {
      const res = await app.inject({
        ...ep,
        headers: { Authorization: `Bearer ${readerToken}` },
      });
      assert.equal(res.statusCode, 403, `Expected 403 for reader on ${ep.method} ${ep.url}`);
    }
  });

  it('Blocks writer role from admin-only and editorial-only endpoints with 403', async () => {
    const restricted = [
      { method: 'POST', url: '/api/v1/faqs' },
      { method: 'GET', url: '/api/v1/user' },
      { method: 'DELETE', url: '/api/v1/admin/news/507f1f77bcf86cd799439011' },
      { method: 'POST', url: '/api/v1/admin/news/change-status/507f1f77bcf86cd799439011' },
    ];

    for (const ep of restricted) {
      const res = await app.inject({
        ...ep,
        headers: { Authorization: `Bearer ${writerToken}` },
      });
      assert.equal(res.statusCode, 403, `Expected 403 for writer on ${ep.method} ${ep.url}`);
    }
  });

  it('OTP service generates 6-digit codes and deterministic HMAC hashes', () => {
    const otp = generateNumericOtp();
    assert.match(otp, /^\d{6}$/);

    const h1 = hashOtp('Reader@Example.com ', otp);
    const h2 = hashOtp('reader@example.com', otp);
    assert.equal(h1, h2);
    assert.notEqual(h1, otp);
  });

  it('Recommendation scoring ranks highly related regional & tagged articles above unrelated ones', () => {
    const now = Date.now();
    const source = {
      _id: 'src1',
      name: 'Jalna water supply project approved',
      category: 'cat1',
      tags: ['tag1', 'tag2'],
      state: 'st1',
      district: 'dist1',
      subDistrict: 'sub1',
      entities: ['Jalna Municipal Council'],
      relatedArticles: ['candRelated'],
    };

    const related = {
      _id: 'candRelated',
      name: 'Jalna Municipal Council begins water pipeline work',
      category: 'cat1',
      tags: ['tag1', 'tag2'],
      state: 'st1',
      district: 'dist1',
      subDistrict: 'sub1',
      entities: ['Jalna Municipal Council'],
      publish_date: new Date(now - 2 * 24 * 3600 * 1000),
    };

    const unrelated = {
      _id: 'candUnrelated',
      name: 'Cricket tournament finals in Mumbai',
      category: 'cat2',
      tags: ['tag9'],
      state: 'st1',
      district: 'dist9',
      entities: ['Cricket'],
      publish_date: new Date(now),
    };

    const relatedScore = scoreCandidateArticle(source, related, now);
    const unrelatedScore = scoreCandidateArticle(source, unrelated, now);

    assert.ok(
      relatedScore > unrelatedScore + 100,
      `Expected relatedScore (${relatedScore}) >> unrelatedScore (${unrelatedScore})`
    );
  });

  it('Admin token passes RBAC middleware (reaches validation instead of 401/403)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/faqs',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      payload: { question: 'ab' }, // Invalid short question -> should hit 422 validation
    });
    assert.equal(res.statusCode, 422);
  });

  it('Transliterates Marathi titles into clean phonetic Roman URL slugs', () => {
    const marathi = transliterateSlug('एक नवीन बातमी आली आहे जालन्यातून');
    assert.equal(marathi, 'ek-navin-batami-aali-aahe-jalanyatun');

    const mixed = transliterateSlug('जालना जिल्ह्यात पाणीपुरवठा योजना मंजूर 2026');
    assert.equal(mixed, 'jalana-jilhyat-panipuravatha-yojana-manjur-2026');
  });

  it('Builds branded OTP email HTML template with logo, code, website & social links', () => {
    const html = buildOtpEmailHtml({ otp: '654321', purpose: 'signup' });
    assert.match(html, /654321/);
    assert.match(html, /jalna-lokjyot\.png/);
    assert.match(html, /Account Verification/);
    assert.match(html, /Facebook/);
    assert.match(html, /privacy-policy/);
  });

  it('Citizen submission validates mobile number & consent and rejects unauthenticated admin access', async () => {
    const badSubmit = await app.inject({
      method: 'POST',
      url: '/api/v1/citizen',
      headers: { 'Content-Type': 'application/json' },
      payload: {
        submissionType: 'citizen_story',
        fullName: 'Test Citizen',
        mobile: '123',
        taluka: 'Jalna',
        consentAccepted: false,
      },
    });
    assert.equal(badSubmit.statusCode, 400);

    const unauthCitizen = await app.inject({
      method: 'GET',
      url: '/api/v1/citizen/admin',
    });
    assert.equal(unauthCitizen.statusCode, 401);

    const readerCitizen = await app.inject({
      method: 'GET',
      url: '/api/v1/citizen/admin',
      headers: { Authorization: `Bearer ${readerToken}` },
    });
    assert.equal(readerCitizen.statusCode, 403);
  });

  it('Corrections & Activity Logs admin endpoints reject unauthenticated and reader access', async () => {
    const badCorrection = await app.inject({
      method: 'POST',
      url: '/api/v1/corrections',
      headers: { 'Content-Type': 'application/json' },
      payload: { description: 'short' },
    });
    assert.equal(badCorrection.statusCode, 422);

    const readerCorrections = await app.inject({
      method: 'GET',
      url: '/api/v1/corrections/admin',
      headers: { Authorization: `Bearer ${readerToken}` },
    });
    assert.equal(readerCorrections.statusCode, 403);

    const readerLogs = await app.inject({
      method: 'GET',
      url: '/api/v1/activity-logs',
      headers: { Authorization: `Bearer ${readerToken}` },
    });
    assert.equal(readerLogs.statusCode, 403);
  });
});
