# Lokjyot News API (`lokjyot-api`)

> **AI & Developer Guide**: Standalone Node.js + Fastify + MongoDB/Mongoose REST API powering the जालना लोकज्योत (Jalna Lokjyot) news platform.

---

## 1. Architecture & Tech Stack
- **Runtime**: Node.js (CommonJS) + **Fastify v5** (`src/app.js` factory + `src/index.js` entrypoint)
- **Database**: MongoDB via **Mongoose v8** (`src/utils/dbConnection.js`)
- **Security**: `@fastify/jwt` (HTTP-only cookie `lokjyot_token` + `Authorization: Bearer`), `@fastify/cookie`, `@fastify/rate-limit`, `@fastify/cors` (with `credentials: true`), `bcrypt`, `joi` validation
- **Services**: `nodemailer` (SMTP OTP/password reset), `web-push` (VAPID Web Push notifications), `google-auth-library` (Google ID token verification), `cloudinary` (image uploads)

---

## 2. Folder Structure
```
src/
├── app.js                  # Fastify app builder (plugins, CORS, JWT, rate-limit, routes)
├── index.js                # Server startup
├── middleware/
│   └── rbac.middleware.js  # requireRoles(...roles) & normalizeRole()
├── models/                 # Mongoose schemas & indexes
│   ├── user.model.js       # admin, writer, editor, reader (legacy publisher -> writer)
│   ├── news.model.js       # News & articles + State/District/SubDistrict refs, views, isBreaking, isFeatured
│   ├── location.model.js   # State -> District -> SubDistrict master tables
│   ├── faq.model.js        # Published/draft FAQs
│   ├── bookmark.model.js   # Unique (user, news) bookmarks
│   ├── otpToken.model.js   # HMAC-SHA256 hashed OTPs with TTL expiration
│   ├── pushSubscription.model.js & notificationLog.model.js
│   ├── newsletter.model.js, category.model.js, tag.model.js, submission.model.js
├── controllers/            # Request handlers
├── routes/                 # Fastify route plugins with RBAC preHandlers
├── services/               # email.service.js, otp.service.js, push.service.js, recommendation.service.js
├── schema-validation/      # Joi validation schemas
└── scripts/
    └── seedMasterData.js   # Seeds States, Districts, Sub-districts & default FAQs
tests/
└── api.test.js             # Node native test runner (node --test)
```

---

## 3. Roles & Access Control (RBAC)
- **`admin`**: Full access (users, writers/editors, news, FAQs, locations, push alerts, categories, tags, submissions).
- **`editor`**: Review, approve, reject, publish, delete news; manage categories, tags, submissions, push alerts.
- **`writer`** (or legacy `publisher`): Create and edit own news/articles (submitted as `pending`).
- **`reader`**: Publicly registered via `/api/v1/auth/signup`, `/api/v1/auth/google`, or `/api/v1/auth/otp/verify`. Can read, bookmark, manage profile/preferences, and subscribe to push notifications.

---

## 4. Key API Prefixes (`/api/v1`)
- `/auth`: `POST /login`, `POST /signup`, `POST /google`, `POST /otp/send`, `POST /otp/verify`, `POST /forgot-password`, `POST /reset-password`, `POST /logout`, `GET /me`
- `/reader`: `GET /profile`, `PUT /profile`, `PUT /preferences`, `PUT /change-password`, `DELETE /account`
- `/bookmarks`: `GET /`, `GET /check/:newsId`, `POST /:newsId`, `DELETE /:newsId`
- `/news`: `GET /` (paginated + `state`/`district`/`subDistrict`/`category`/`sort=popular`), `GET /:id`, `GET /:id/related`, `POST /:id/view`
- `/admin/news`: `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /change-status/:id`
- `/locations`: `GET /states`, `GET /districts`, `GET /sub-districts`, plus admin `POST` routes
- `/faqs`: `GET /` (published), `GET /admin`, `POST /`, `PUT /:id`, `DELETE /:id`
- `/push`: `GET /vapid-public-key`, `POST /subscribe`, `POST /unsubscribe`, `POST /admin/send`, `GET /admin/logs`
- `/newsletter`: `POST /subscribe`
- `/user`: `GET /writers` (public), admin-only CRUD on `/` and `/:id`

---

## 5. Setup, Seeding & Testing
Copy `.env.example` to `.env` and fill in `MONGODB_URI`, `JWT_SECRET_KEY`, `COOKIE_SECRET`, `GOOGLE_CLIENT_ID`, `SMTP_*`, and `VAPID_*` keys.

```bash
npm install
npm run seed    # Seed Maharashtra/India States, Districts, Sub-districts & default FAQs
npm run dev     # Start Fastify dev server
npm test        # Run unit & RBAC tests (node --test tests/*.test.js)
```
