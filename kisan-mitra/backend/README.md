# Kisan Mitra – Backend (Node.js + Express + PostgreSQL)

## Files
- `server.js`      Express API (login, OTP, Google, profile, loans, checklist, BhoomiBot)
- `schema.sql`     PostgreSQL tables (created automatically when the server starts)
- `schemes.json`   scheme rules. Edit this file; no restart needed.
- `.env.example`   settings template
- `docker-compose.yml`  optional local PostgreSQL

## Run
1. Install Node.js 20+.
2. Database. With Docker: `docker compose up -d`.
   Without Docker: `psql -U postgres -c "CREATE USER kisan WITH PASSWORD 'kisan';" -c "CREATE DATABASE kisan OWNER kisan;"`
3. `npm install`
4. Copy `.env.example` to `.env` (Windows: `copy .env.example .env`). Set `JWT_SECRET` to a long random text, generate a base64 32-byte `PROFILE_ENCRYPTION_KEY` with the command in the example, check `DATABASE_URL`, and add `GEMINI_API_KEY` for BhoomiBot. Back up the encryption key securely and keep it stable. For local OTP testing only, set both `NODE_ENV=development` and `ALLOW_DEV_OTP=true`; staging and production never return demo OTPs.
5. To enable password recovery and email account linking, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional `SMTP_USER`/`SMTP_PASS`, `EMAIL_FROM`, and `APP_ORIGIN`. `APP_ORIGIN` must be the frontend origin (HTTPS in production). Reset and email-link confirmation links expire after 30 minutes and are single-use; email linking is completed only after the inbox is verified. Forgot-password responses do not disclose whether an email has an account. Without valid SMTP settings, these email flows are unavailable.
6. `npm run dev` (or `npm start`). API runs at http://localhost:3000. Check http://localhost:3000/api/health

Tables are created automatically from `schema.sql`. Phone sign-in and phone linking use the existing OTP sender; no production SMS provider is configured yet. Demo codes are printed and returned only when `NODE_ENV=development` and `ALLOW_DEV_OTP=true`. Production access/refresh cookies use `Secure`, `HttpOnly`, and `SameSite=Lax`; configure `CORS_ORIGINS` with HTTPS origins for any separate frontend. Bank-account values are encrypted at rest; preserve `PROFILE_ENCRYPTION_KEY` because changing or losing it makes stored account values unreadable. For PostgreSQL TLS, set `PGSSL=true`; provide `PGSSL_CA` to trust a private CA.

Existing browser sessions that stored bearer tokens in `localStorage` must sign in again after this cookie-based auth change.

## API
POST /api/auth/email/login · POST /api/auth/email/signup · POST /api/auth/password/forgot · POST /api/auth/password/reset
POST /api/auth/otp/send · POST /api/auth/otp/verify · POST /api/auth/google · POST /api/auth/refresh · POST /api/auth/logout
GET /api/account/links · POST /api/account/link/email · POST /api/account/link/email/confirm · POST /api/account/link/google
GET /api/config · GET /api/schemes · GET/PUT /api/profile · GET/POST /api/loans
PUT/DELETE /api/loans/:id · POST /api/loans/:id/payments · GET/PUT /api/checklist · POST /api/chat · DELETE /api/account
GET /api/applications · PUT/DELETE /api/applications/:schemeId

Loan `rate` is nominal annual APR; `interest_mode` is `simple` or `compound` (monthly compounding for compound loans). Scheme tracker records are scoped to the signed-in user and accept only scheme IDs present in `schemes.json`.

## Deploy
Use a managed PostgreSQL, put its connection string in `DATABASE_URL` (add `PGSSL=true` if it needs SSL), set `NODE_ENV=production`, start with `npm start`.
