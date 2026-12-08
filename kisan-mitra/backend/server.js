
require("dotenv").config();
const GEMINI_MODEL = String(process.env.GEMINI_MODEL || "gemini-flash-lite-latest").trim();

const cors = require("cors");
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const { Pool } = require("pg");
const { OAuth2Client } = require("google-auth-library");
const nodemailer = require("nodemailer");

// ==========================================
// 1. ENVIRONMENT CONFIGURATION
// ==========================================

const SECRET = process.env.JWT_SECRET;

if (!SECRET) {
  console.error("Missing JWT_SECRET in backend/.env");
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error("Missing DATABASE_URL in backend/.env");
  process.exit(1);
}

if (!process.env.GEMINI_API_KEY) {
  console.warn("Warning: GEMINI_API_KEY is missing.");
}

const PROD = process.env.NODE_ENV === "production";
const COOKIE_SECURE = PROD || process.env.COOKIE_SECURE === "true";
const ALLOW_DEV_OTP =
  process.env.NODE_ENV === "development" &&
  process.env.ALLOW_DEV_OTP === "true";
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ACCESS_COOKIE = "km_access";
const REFRESH_COOKIE = "km_refresh";
const SMTP_HOST = String(process.env.SMTP_HOST || "").trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = process.env.SMTP_SECURE === "true";
const SMTP_USER = String(process.env.SMTP_USER || "");
const SMTP_PASS = String(process.env.SMTP_PASS || "");
const EMAIL_FROM = String(process.env.EMAIL_FROM || "").trim();
const APP_ORIGIN_TEXT = String(
  process.env.APP_ORIGIN || (!PROD ? "http://localhost:5173" : "")
).trim();
let APP_ORIGIN = "";
try {
  const parsedAppOrigin = new URL(APP_ORIGIN_TEXT);
  if (
    ["http:", "https:"].includes(parsedAppOrigin.protocol) &&
    !parsedAppOrigin.username &&
    !parsedAppOrigin.password &&
    parsedAppOrigin.pathname === "/" &&
    !parsedAppOrigin.search &&
    !parsedAppOrigin.hash &&
    (!PROD || parsedAppOrigin.protocol === "https:")
  ) {
    APP_ORIGIN = parsedAppOrigin.origin;
  }
} catch (error) {
  APP_ORIGIN = "";
}
const SMTP_AUTH_VALID = Boolean(SMTP_USER) === Boolean(SMTP_PASS);
const MAIL_CONFIGURED = Boolean(
  SMTP_HOST &&
  Number.isInteger(SMTP_PORT) &&
  SMTP_PORT > 0 &&
  SMTP_PORT <= 65535 &&
  SMTP_AUTH_VALID &&
  EMAIL_FROM &&
  APP_ORIGIN
);
const emailTransporter = MAIL_CONFIGURED
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      ...(SMTP_USER ? { auth: { user: SMTP_USER, pass: SMTP_PASS } } : {})
    })
  : null;
if (!MAIL_CONFIGURED) {
  console.warn("Password reset email is disabled; configure valid SMTP and APP_ORIGIN settings.");
}
const PROFILE_ENCRYPTION_KEY_TEXT = process.env.PROFILE_ENCRYPTION_KEY || "";
const PROFILE_ENCRYPTION_KEY = Buffer.from(PROFILE_ENCRYPTION_KEY_TEXT, "base64");

if (!/^[A-Za-z0-9._-]{1,80}$/.test(GEMINI_MODEL)) {
  console.error("Invalid GEMINI_MODEL. Use 1-80 letters, numbers, dots, underscores or hyphens.");
  process.exit(1);
}

if (
  PROFILE_ENCRYPTION_KEY.length !== 32 ||
  PROFILE_ENCRYPTION_KEY.toString("base64") !== PROFILE_ENCRYPTION_KEY_TEXT
) {
  console.error("PROFILE_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.PGSSL === "true" || process.env.PGSSL_CA
    ? {
        rejectUnauthorized: true,
        ...(process.env.PGSSL_CA ? { ca: fs.readFileSync(process.env.PGSSL_CA, "utf8") } : {})
      }
    : undefined
});

const q = (text, params) => pool.query(text, params);

// ==========================================
// 2. EXPRESS SETUP
// ==========================================

const app = express();
app.use(cors({
    origin: "https://kisannmitra-eight.vercel.app",
    credentials: true
}));

if (PROD) {
  app.set("trust proxy", 1);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://accounts.google.com", "https://www.gstatic.com"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https://www.gstatic.com", "https://*.googleusercontent.com"],
      connectSrc: [
        "'self'",
        "https://accounts.google.com",
        "https://oauth2.googleapis.com",
        ...(PROD ? [] : ["ws:", "http://localhost:5173"])
      ],
      frameSrc: ["https://accounts.google.com"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: PROD ? [] : null
    }
  },
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  crossOriginEmbedderPolicy: false,
  hsts: PROD ? { maxAge: 31536000, includeSubDomains: true } : false
}));

const configuredOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const invalidOrigin = configuredOrigins.find(origin => {
  try {
    const parsed = new URL(origin);
    return parsed.origin !== origin || (PROD && parsed.protocol !== "https:");
  } catch (error) {
    return true;
  }
});
if (invalidOrigin) {
  console.error("CORS_ORIGINS must contain valid origins; production origins must use HTTPS.");
  process.exit(1);
}
const allowedOrigins = new Set([
  ...configuredOrigins,
  ...(!PROD ? [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173"
  ] : [])
]);

app.use((req, res, next) => {
  const origin = req.get("Origin");
  if (origin) {
    const sameOrigin = origin === `${req.protocol}://${req.get("host")}`;
    if (!sameOrigin && !allowedOrigins.has(origin)) {
      return res.status(403).json({ error: "Origin is not allowed" });
    }

    res.vary("Origin");
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
    return res.sendStatus(204);
  }

  next();
});

app.use(express.json({ limit: "50kb" }));

const h = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((error) => {
    console.error("Route error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        error: "Server error"
      });
    }
  });

const limit = (max, mins) => rateLimit({
  windowMs: mins * 60 * 1000,
  max,
  message: {
    error: "Too many tries. Please wait and try again."
  }
});

const sign = id => jwt.sign(
  { id },
  SECRET,
  { expiresIn: "15m", issuer: "kisan-mitra", audience: "kisan-mitra-app" }
);

const cookieOptions = (cookiePath, maxAge) => ({
  httpOnly: true,
  secure: COOKIE_SECURE,
  sameSite: "lax",
  path: cookiePath,
  maxAge
});

const parseCookies = header => Object.fromEntries(
  String(header || "")
    .split(";")
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      const separator = part.indexOf("=");
      if (separator < 0) return [part, ""];
      try {
        return [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))];
      } catch (error) {
        return [part.slice(0, separator), ""];
      }
    })
);

const hashRefreshToken = token =>
  crypto.createHash("sha256").update(token).digest("hex");

const bankEncryptionKey = PROFILE_ENCRYPTION_KEY;

function encryptBank(value) {
  const bank = String(value || "");
  if (!bank) return bank;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", bankEncryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(bank, "utf8"), cipher.final()]);
  return `enc:v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
}

function decryptBank(value) {
  if (!value || !value.startsWith("enc:v1:")) return value || "";
  const [, version, ivText, tagText, encryptedText] = value.split(":");
  if (version !== "v1" || !ivText || !tagText || !encryptedText) {
    throw new Error("Stored bank account has an unsupported encryption format");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    bankEncryptionKey,
    Buffer.from(ivText, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64")),
    decipher.final()
  ]).toString("utf8");
}

async function encryptLegacyBankAccounts() {
  const rows = (await q(
    `SELECT user_id, bank FROM profiles
     WHERE bank IS NOT NULL AND bank <> '' AND bank NOT LIKE 'enc:v1:%'`
  )).rows;

  for (const row of rows) {
    await q(
      "UPDATE profiles SET bank=$1 WHERE user_id=$2 AND bank=$3",
      [encryptBank(row.bank), row.user_id, row.bank]
    );
  }
}

function setSessionCookies(res, userId, refreshToken) {
  res.cookie(ACCESS_COOKIE, sign(userId), cookieOptions("/api", ACCESS_TTL_MS));
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions("/api/auth", REFRESH_TTL_MS));
}

function clearSessionCookies(res) {
  res.clearCookie(ACCESS_COOKIE, cookieOptions("/api"));
  res.clearCookie(REFRESH_COOKIE, cookieOptions("/api/auth"));
}

async function createSession(req, res, userId) {
  const existingRefreshToken = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
  if (existingRefreshToken) {
    await q(
      "UPDATE refresh_tokens SET revoked_at=NOW() WHERE token_hash=$1 AND revoked_at IS NULL",
      [hashRefreshToken(existingRefreshToken)]
    );
  }
  const refreshToken = crypto.randomBytes(32).toString("base64url");
  await q(
    `INSERT INTO refresh_tokens(user_id,token_hash,expires_at)
     VALUES($1,$2,NOW() + INTERVAL '30 days')`,
    [userId, hashRefreshToken(refreshToken)]
  );
  setSessionCookies(res, userId, refreshToken);
}

// ==========================================
// 3. AUTHENTICATION MIDDLEWARE
// ==========================================

function auth(req, res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[ACCESS_COOKIE];
    if (!token) {
      return res.status(401).json({
        error: "Please log in"
      });
    }

    req.uid = jwt.verify(
      token,
      SECRET,
      { issuer: "kisan-mitra", audience: "kisan-mitra-app" }
    ).id;

    next();

  } catch (error) {
    return res.status(401).json({
      error: "Please log in"
    });
  }
}

const phone10 = (value) =>
  String(value || "").replace(/\D/g, "").slice(-10);
const normalizeEmail = value => String(value || "").trim().toLowerCase();
const isValidEmail = value =>
  value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isStrongPassword = value =>
  typeof value === "string" &&
  value.length >= 10 &&
  value.length <= 128 &&
  /[A-Za-z]/.test(value) &&
  /\d/.test(value);
const MAX_LOAN_AMOUNT = 100_000_000;
const MAX_ANNUAL_INTEREST_RATE = 100;

function parseLoanInput(body) {
  body = body && typeof body === "object" ? body : {};
  const who = String(body.who || "").trim().slice(0, 100);
  const principal = Number(body.principal);
  const rawRate = body.rate;
  const rate = rawRate === undefined || rawRate === null || rawRate === ""
    ? 0
    : Number(rawRate);
  const interestMode = body.interest_mode === undefined ? "simple" : body.interest_mode;

  if (
    !who ||
    !Number.isFinite(principal) ||
    principal <= 0 ||
    principal > MAX_LOAN_AMOUNT ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > MAX_ANNUAL_INTEREST_RATE ||
    !["simple", "compound"].includes(interestMode)
  ) {
    return null;
  }

  const parsedDate = typeof body.taken_on === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.taken_on)
    ? Date.parse(`${body.taken_on}T00:00:00.000Z`)
    : NaN;
  const date = Number.isFinite(parsedDate) &&
    new Date(parsedDate).toISOString().slice(0, 10) === body.taken_on
    ? body.taken_on
    : new Date().toISOString().slice(0, 10);

  return { who, principal, rate, interestMode, date };
}

// ==========================================
// 4. HEALTH CHECK
// ==========================================

app.get("/api/health", h(async (req, res) => {
  await q("SELECT 1");

  res.json({
    ok: true
  });
}));

// ==========================================
// 5. EMAIL LOGIN, SIGNUP, AND PASSWORD RESET
// ==========================================

const emailLogin = h(async (req, res) => {
  const body = req.body || {};
  const email = normalizeEmail(body.email);
  const password = String(body.password || "");

  if (!isValidEmail(email) || !password || password.length > 128) {
    return res.status(400).json({ error: "Enter a valid email and password" });
  }

  const user = (await q(
    "SELECT id,pass_hash FROM users WHERE email=$1",
    [email]
  )).rows[0];

  if (!user || !user.pass_hash || !(await bcrypt.compare(password, user.pass_hash))) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  await createSession(req, res, user.id);
  res.json({ isNew: false });
});

app.post(
  ["/api/auth/email", "/api/auth/email/login"],
  limit(20, 15),
  emailLogin
);

app.post(
  "/api/auth/email/signup",
  limit(10, 15),
  h(async (req, res) => {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");

    if (!isValidEmail(email) || !isStrongPassword(password)) {
      return res.status(400).json({
        error: "Use a valid email and a password with at least 10 characters, including a letter and a number"
      });
    }

    const existing = (await q("SELECT id FROM users WHERE email=$1", [email])).rows[0];
    if (existing) {
      return res.status(409).json({ error: "An account already uses this email" });
    }

    let user;
    try {
      user = (await q(
        `INSERT INTO users(email,pass_hash)
         VALUES($1,$2)
         RETURNING id`,
        [email, await bcrypt.hash(password, 12)]
      )).rows[0];
    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({ error: "An account already uses this email" });
      }
      throw error;
    }

    await createSession(req, res, user.id);
    res.json({ isNew: true });
  })
);

app.post(
  "/api/auth/password/forgot",
  limit(10, 15),
  h(async (req, res) => {
    const email = normalizeEmail((req.body || {}).email);
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Enter a valid email address" });
    }
    if (!emailTransporter) {
      return res.status(503).json({ error: "Password reset email is not configured" });
    }
    try {
      await emailTransporter.verify();
    } catch (error) {
      console.error("Password reset SMTP connection failed:", error.code || "unknown");
      return res.status(503).json({ error: "Password reset email is temporarily unavailable" });
    }

    const user = (await q("SELECT id FROM users WHERE email=$1", [email])).rows[0];
    if (user) {
      const token = crypto.randomBytes(32).toString("base64url");
      await q(
        `UPDATE password_reset_tokens
         SET used_at=NOW()
         WHERE user_id=$1 AND used_at IS NULL`,
        [user.id]
      );
      await q(
        `INSERT INTO password_reset_tokens(user_id,token_hash,expires_at)
         VALUES($1,$2,NOW() + INTERVAL '30 minutes')`,
        [user.id, hashRefreshToken(token)]
      );

      const resetUrl = new URL(APP_ORIGIN);
      resetUrl.hash = new URLSearchParams({ reset: token }).toString();
      try {
        await emailTransporter.sendMail({
          from: EMAIL_FROM,
          to: email,
          subject: "Reset your Kisan Mitra password",
          text: `Use this link within 30 minutes to reset your Kisan Mitra password:\n\n${resetUrl.href}\n\nIf you did not request this, you can ignore this email.`,
          html: `<p>Use this link within 30 minutes to reset your Kisan Mitra password:</p><p><a href="${resetUrl.href}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`
        });
      } catch (error) {
        console.error("Password reset email delivery failed:", error.code || "unknown");
      }
    }

    res.json({
      message: "If an account exists for that email, a reset link has been sent."
    });
  })
);

app.post(
  "/api/auth/password/reset",
  limit(10, 15),
  h(async (req, res) => {
    const body = req.body || {};
    const token = String(body.token || "");
    const password = String(body.password || "");
    if (!/^[A-Za-z0-9_-]{43}$/.test(token) || !isStrongPassword(password)) {
      return res.status(400).json({
        error: "The reset link or password is invalid. Passwords need at least 10 characters, including a letter and a number."
      });
    }

    const client = await pool.connect();
    let transactionOpen = false;
    try {
      await client.query("BEGIN");
      transactionOpen = true;
      const reset = (await client.query(
        `SELECT id,user_id
         FROM password_reset_tokens
         WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW()
         FOR UPDATE`,
        [hashRefreshToken(token)]
      )).rows[0];
      if (!reset) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(400).json({ error: "This reset link is invalid or has expired" });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      await client.query(
        "UPDATE users SET pass_hash=$1 WHERE id=$2",
        [passwordHash, reset.user_id]
      );
      await client.query(
        "UPDATE password_reset_tokens SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL",
        [reset.user_id]
      );
      await client.query(
        "UPDATE refresh_tokens SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL",
        [reset.user_id]
      );
      await client.query("COMMIT");
      transactionOpen = false;
      clearSessionCookies(res);
      return res.json({ ok: true });
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// ==========================================
// 6. PHONE OTP LOGIN
// ==========================================

async function sendSms(phone, otp) {
  if (!ALLOW_DEV_OTP) {
    throw new Error("SMS delivery is not configured");
  }
  console.log(`[DEV ONLY] OTP for ${phone}: ${otp}`);
}

const phoneLinkAuth = (req, res, next) => {
  if ((req.body || {}).purpose === "link") return auth(req, res, next);
  next();
};

app.post(
  "/api/auth/otp/send",
  limit(100, 60),
  phoneLinkAuth,
  h(async (req, res) => {

    const body = req.body || {};
    const phone = phone10(body.phone);

    if (phone.length !== 10) {
      return res.status(400).json({
        error: "Enter a 10-digit phone number"
      });
    }

    if (body.purpose === "link") {
      const current = (await q("SELECT phone FROM users WHERE id=$1", [req.uid])).rows[0];
      if (!current || (current.phone && current.phone !== phone)) {
        return res.status(409).json({ error: "This account already has a different phone number linked" });
      }
      const existing = (await q("SELECT id FROM users WHERE phone=$1", [phone])).rows[0];
      if (existing && Number(existing.id) !== Number(req.uid)) {
        return res.status(409).json({ error: "This phone number is linked to another account" });
      }
    }

    if (!ALLOW_DEV_OTP) {
      return res.status(503).json({
        error: "OTP sign-in is unavailable until an SMS provider is configured"
      });
    }

    const cooldown = (await q(
      `INSERT INTO otp_send_limits(phone,next_allowed_at)
       VALUES($1,NOW() + INTERVAL '60 seconds')
       ON CONFLICT (phone) DO UPDATE
       SET next_allowed_at=EXCLUDED.next_allowed_at
       WHERE otp_send_limits.next_allowed_at <= NOW()
       RETURNING phone`,
      [phone]
    )).rows[0];

    if (!cooldown) {
      return res.status(429).json({
        error: "Please wait 60 seconds before requesting another OTP"
      });
    }

    const code = String(
      crypto.randomInt(100000, 1000000)
    );

    await q(
      `INSERT INTO otps(phone,code_hash,expires,tries)
       VALUES($1,$2,$3,0)
       ON CONFLICT (phone) DO UPDATE
       SET code_hash=EXCLUDED.code_hash,
           expires=EXCLUDED.expires,
           tries=0`,
      [
        phone,
        await bcrypt.hash(code, 8),
        Date.now() + 5 * 60000
      ]
    );

    await sendSms(phone, code);

    res.json({
      ok: true,
      ...(ALLOW_DEV_OTP ? { devOtp: code } : {})
    });

  })
);

app.post(
  "/api/auth/otp/verify",
  limit(100, 15),
  phoneLinkAuth,
  h(async (req, res) => {

    const body = req.body || {};
    const phone = phone10(body.phone);
    const otp = String(body.otp || "");
    const linking = body.purpose === "link";

    if (phone.length !== 10 || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: "Enter a valid phone number and 6-digit OTP" });
    }

    const row = (await q(
      "SELECT * FROM otps WHERE phone=$1",
      [phone]
    )).rows[0];

    if (
      !row ||
      Number(row.expires) < Date.now() ||
      row.tries >= 5
    ) {
      return res.status(400).json({
        error: "OTP expired. Request a new one."
      });
    }

    if (linking) {
      const current = (await q("SELECT phone FROM users WHERE id=$1", [req.uid])).rows[0];
      const existing = (await q("SELECT id FROM users WHERE phone=$1", [phone])).rows[0];
      if (
        !current ||
        (current.phone && current.phone !== phone) ||
        (existing && Number(existing.id) !== Number(req.uid))
      ) {
        return res.status(409).json({ error: "This phone number cannot be linked to this account" });
      }
    }

    if (!(await bcrypt.compare(otp, row.code_hash))) {

      await q(
        "UPDATE otps SET tries = tries + 1 WHERE phone=$1 AND tries < 5",
        [phone]
      );

      return res.status(400).json({
        error: "Wrong OTP"
      });
    }

    const consumed = await q(
      `DELETE FROM otps
       WHERE phone=$1 AND code_hash=$2 AND tries < 5 AND expires >= $3
       RETURNING phone`,
      [phone, row.code_hash, Date.now()]
    );
    if (!consumed.rowCount) {
      return res.status(400).json({ error: "OTP expired or already used. Request a new one." });
    }

    if (linking) {
      let linked;
      try {
        linked = (await q(
          "UPDATE users SET phone=$1 WHERE id=$2 AND (phone IS NULL OR phone=$1) RETURNING id",
          [phone, req.uid]
        )).rows[0];
      } catch (error) {
        if (error.code === "23505") {
          return res.status(409).json({ error: "This phone number is linked to another account" });
        }
        throw error;
      }
      if (!linked) {
        return res.status(409).json({ error: "This account already has a different phone number linked" });
      }
      await q(
        `INSERT INTO profiles(user_id,phone) VALUES($1,$2)
         ON CONFLICT (user_id) DO UPDATE SET phone=EXCLUDED.phone`,
        [req.uid, phone]
      );
      return res.json({ ok: true, phone });
    }

    let user = (await q(
      "SELECT * FROM users WHERE phone=$1",
      [phone]
    )).rows[0];

    let isNew = false;

    if (!user) {

      user = (await q(
        `INSERT INTO users(phone)
         VALUES($1)
         RETURNING id`,
        [phone]
      )).rows[0];

      isNew = true;
    }

    await createSession(req, res, user.id);
    res.json({ isNew, phone });

  })
);

// ==========================================
// 7. GOOGLE LOGIN
// ==========================================

const gclient = process.env.GOOGLE_CLIENT_ID
  ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
  : null;

app.get("/api/config", (req, res) => {

  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || ""
  });

});

app.post(
  "/api/auth/google",
  limit(20, 15),
  h(async (req, res) => {

    if (!gclient) {
      return res.status(503).json({
        error: "Google sign-in is not set up yet"
      });
    }

    let payload;

    try {

      const ticket = await gclient.verifyIdToken({
        idToken: String((req.body || {}).credential || ""),
        audience: process.env.GOOGLE_CLIENT_ID
      });

      payload = ticket.getPayload();

    } catch (error) {

      return res.status(401).json({
        error: "Google sign-in failed"
      });
    }

    if (!payload.sub || !payload.email || !payload.email_verified) {
      return res.status(401).json({
        error: "Google email is not verified"
      });
    }

    const email = normalizeEmail(payload.email);
    let user = (await q(
      "SELECT id FROM users WHERE google_sub=$1",
      [payload.sub]
    )).rows[0];

    let isNew = false;

    if (!user) {
      const emailUser = (await q(
        "SELECT id,google_sub FROM users WHERE email=$1",
        [email]
      )).rows[0];

      if (emailUser && emailUser.google_sub && emailUser.google_sub !== payload.sub) {
        return res.status(409).json({ error: "This email is already linked to another Google account" });
      }

      try {
        if (emailUser) {
          user = (await q(
            "UPDATE users SET google_sub=$1,google_email=$2 WHERE id=$3 RETURNING id",
            [payload.sub, email, emailUser.id]
          )).rows[0];
        } else {
          user = (await q(
            `INSERT INTO users(email,google_sub,google_email)
             VALUES($1,$2,$3)
             RETURNING id`,
            [email, payload.sub, email]
          )).rows[0];
          isNew = true;
        }
      } catch (error) {
        if (error.code === "23505") {
          return res.status(409).json({ error: "This Google account could not be linked to the email" });
        }
        throw error;
      }
    } else {
      await q(
        "UPDATE users SET google_email=$1 WHERE id=$2",
        [email, user.id]
      );
    }

    await createSession(req, res, user.id);
    res.json({ isNew });

  })
);

app.get(
  "/api/auth/session",
  auth,
  (req, res) => res.json({ ok: true })
);

app.post(
  "/api/auth/refresh",
  limit(60, 15),
  h(async (req, res) => {
    const refreshToken = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
    if (!refreshToken) {
      return res.status(401).json({ error: "Please log in" });
    }

    const client = await pool.connect();
    let transactionOpen = false;
    try {
      await client.query("BEGIN");
      transactionOpen = true;
      const current = (await client.query(
        `SELECT id,user_id,expires_at,revoked_at
         FROM refresh_tokens
         WHERE token_hash=$1
         FOR UPDATE`,
        [hashRefreshToken(refreshToken)]
      )).rows[0];

      if (!current || current.revoked_at || new Date(current.expires_at).getTime() <= Date.now()) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(401).json({ error: "Please log in" });
      }

      const nextRefreshToken = crypto.randomBytes(32).toString("base64url");
      await client.query(
        "UPDATE refresh_tokens SET revoked_at=NOW() WHERE id=$1",
        [current.id]
      );
      await client.query(
        `INSERT INTO refresh_tokens(user_id,token_hash,expires_at)
         VALUES($1,$2,NOW() + INTERVAL '30 days')`,
        [current.user_id, hashRefreshToken(nextRefreshToken)]
      );
      await client.query("COMMIT");
      transactionOpen = false;
      setSessionCookies(res, current.user_id, nextRefreshToken);
      return res.json({ ok: true });
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

app.post(
  "/api/auth/logout",
  limit(60, 15),
  h(async (req, res) => {
    const refreshToken = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
    if (refreshToken) {
      await q(
        "UPDATE refresh_tokens SET revoked_at=NOW() WHERE token_hash=$1 AND revoked_at IS NULL",
        [hashRefreshToken(refreshToken)]
      );
    }
    clearSessionCookies(res);
    res.json({ ok: true });
  })
);

app.get(
  "/api/account/links",
  auth,
  h(async (req, res) => {
    const user = (await q(
      "SELECT email,phone,pass_hash,google_sub,google_email FROM users WHERE id=$1",
      [req.uid]
    )).rows[0];
    if (!user) return res.status(404).json({ error: "Account not found" });
    res.json({
      email: user.email || "",
      phone: user.phone || "",
      hasPassword: Boolean(user.pass_hash),
      hasGoogle: Boolean(user.google_sub),
      googleEmail: user.google_email || ""
    });
  })
);

app.post(
  "/api/account/link/email",
  auth,
  limit(10, 15),
  h(async (req, res) => {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");
    if (!isValidEmail(email) || !isStrongPassword(password)) {
      return res.status(400).json({
        error: "Use a valid email and a password with at least 10 characters, including a letter and a number"
      });
    }
    if (!emailTransporter) {
      return res.status(503).json({ error: "Email linking is not configured" });
    }
    try {
      await emailTransporter.verify();
    } catch (error) {
      console.error("Email-link SMTP connection failed:", error.code || "unknown");
      return res.status(503).json({ error: "Email verification is temporarily unavailable" });
    }

    const current = (await q(
      "SELECT email,pass_hash FROM users WHERE id=$1",
      [req.uid]
    )).rows[0];
    if (!current) return res.status(404).json({ error: "Account not found" });
    if (current.pass_hash) return res.status(409).json({ error: "Email and password are already linked" });
    if (current.email && current.email !== email) {
      return res.status(409).json({ error: "Use the email already linked to this account" });
    }

    const other = (await q(
      "SELECT id FROM users WHERE email=$1 AND id<>$2",
      [email, req.uid]
    )).rows[0];
    if (other) return res.status(409).json({ error: "This email is linked to another account" });

    const token = crypto.randomBytes(32).toString("base64url");
    const passwordHash = await bcrypt.hash(password, 12);
    await q(
      "UPDATE email_link_tokens SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL",
      [req.uid]
    );
    await q(
      `INSERT INTO email_link_tokens(user_id,email,pass_hash,token_hash,expires_at)
       VALUES($1,$2,$3,$4,NOW() + INTERVAL '30 minutes')`,
      [req.uid, email, passwordHash, hashRefreshToken(token)]
    );

    const verifyUrl = new URL(APP_ORIGIN);
    verifyUrl.hash = new URLSearchParams({ "link-email": token }).toString();
    try {
      await emailTransporter.sendMail({
        from: EMAIL_FROM,
        to: email,
        subject: "Confirm your Kisan Mitra email",
        text: `Confirm this email address for your Kisan Mitra account within 30 minutes:\n\n${verifyUrl.href}\n\nIf you did not request this, you can ignore this email.`,
        html: `<p>Confirm this email address for your Kisan Mitra account within 30 minutes:</p><p><a href="${verifyUrl.href}">Confirm email</a></p><p>If you did not request this, you can ignore this email.</p>`
      });
    } catch (error) {
      await q(
        "UPDATE email_link_tokens SET used_at=NOW() WHERE token_hash=$1",
        [hashRefreshToken(token)]
      );
      console.error("Email-link delivery failed:", error.code || "unknown");
      return res.status(503).json({ error: "Could not send the verification email. Please try again later." });
    }
    res.json({ ok: true });
  })
);

app.post(
  "/api/account/link/email/confirm",
  limit(10, 15),
  h(async (req, res) => {
    const token = String((req.body || {}).token || "");
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return res.status(400).json({ error: "This email confirmation link is invalid or expired" });
    }

    const client = await pool.connect();
    let transactionOpen = false;
    try {
      await client.query("BEGIN");
      transactionOpen = true;
      const link = (await client.query(
        `SELECT id,user_id,email,pass_hash
         FROM email_link_tokens
         WHERE token_hash=$1 AND used_at IS NULL AND expires_at > NOW()
         FOR UPDATE`,
        [hashRefreshToken(token)]
      )).rows[0];
      if (!link) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(400).json({ error: "This email confirmation link is invalid or expired" });
      }

      const conflict = (await client.query(
        "SELECT id FROM users WHERE email=$1 AND id<>$2",
        [link.email, link.user_id]
      )).rows[0];
      if (conflict) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(409).json({ error: "This email is linked to another account" });
      }

      let updated;
      try {
        updated = (await client.query(
          `UPDATE users SET email=$1,pass_hash=$2
           WHERE id=$3 AND (email IS NULL OR email=$1) AND pass_hash IS NULL
           RETURNING id`,
          [link.email, link.pass_hash, link.user_id]
        )).rows[0];
      } catch (error) {
        if (error.code !== "23505") throw error;
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(409).json({ error: "This email is linked to another account" });
      }
      if (!updated) {
        await client.query("ROLLBACK");
        transactionOpen = false;
        return res.status(409).json({ error: "Email and password could not be linked to this account" });
      }

      await client.query(
        "UPDATE email_link_tokens SET used_at=NOW() WHERE user_id=$1 AND used_at IS NULL",
        [link.user_id]
      );
      await client.query("COMMIT");
      transactionOpen = false;
      res.json({ ok: true });
    } catch (error) {
      if (transactionOpen) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

app.post(
  "/api/account/link/google",
  auth,
  limit(20, 15),
  h(async (req, res) => {
    if (!gclient) {
      return res.status(503).json({ error: "Google sign-in is not set up yet" });
    }

    let payload;
    try {
      const ticket = await gclient.verifyIdToken({
        idToken: String((req.body || {}).credential || ""),
        audience: process.env.GOOGLE_CLIENT_ID
      });
      payload = ticket.getPayload();
    } catch (error) {
      return res.status(401).json({ error: "Google account verification failed" });
    }

    if (!payload || !payload.sub || !payload.email || !payload.email_verified) {
      return res.status(401).json({ error: "Google email is not verified" });
    }

    const existing = (await q(
      "SELECT id FROM users WHERE google_sub=$1",
      [payload.sub]
    )).rows[0];
    if (existing && Number(existing.id) !== Number(req.uid)) {
      return res.status(409).json({ error: "This Google account is linked to another account" });
    }

    await q(
      "UPDATE users SET google_sub=$1,google_email=$2 WHERE id=$3",
      [payload.sub, normalizeEmail(payload.email), req.uid]
    );
    res.json({ ok: true });
  })
);

// ==========================================
// 8. DELETE ACCOUNT
// ==========================================

app.delete(
  "/api/account",
  auth,
  h(async (req, res) => {

    await q(
      "DELETE FROM users WHERE id=$1",
      [req.uid]
    );

    clearSessionCookies(res);
    res.json({
      ok: true
    });

  })
);

// ==========================================
// 9. GOVERNMENT SCHEMES
// ==========================================

const readSchemes = () =>
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "schemes.json"),
      "utf8"
    )
  );

app.get(
  "/api/applications",
  auth,
  h(async (req, res) => {
    const applications = (await q(
      `SELECT scheme_id,status,reference,
              to_char(renewal_date,'YYYY-MM-DD') AS renewal_date
       FROM scheme_applications
       WHERE user_id=$1
       ORDER BY updated_at DESC,scheme_id`,
      [req.uid]
    )).rows;
    res.json(applications);
  })
);

app.put(
  "/api/applications/:schemeId",
  auth,
  h(async (req, res) => {
    const schemeId = String(req.params.schemeId || "");
    const body = req.body || {};
    const status = String(body.status || "saved");
    const reference = String(body.reference || "").trim();
    const renewalText = String(body.renewal_date || "");
    const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(renewalText)
      ? Date.parse(`${renewalText}T00:00:00.000Z`)
      : NaN;
    const validDate = !renewalText || (
      Number.isFinite(dateValue) &&
      new Date(dateValue).toISOString().slice(0, 10) === renewalText
    );

    if (
      !readSchemes().some(scheme => scheme.id === schemeId) ||
      !["saved", "applied", "approved"].includes(status) ||
      reference.length > 100 ||
      !validDate
    ) {
      return res.status(400).json({ error: "Enter a valid scheme, application status, reference, and renewal date" });
    }

    const application = (await q(
      `INSERT INTO scheme_applications(user_id,scheme_id,status,reference,renewal_date,updated_at)
       VALUES($1,$2,$3,$4,$5,NOW())
       ON CONFLICT (user_id,scheme_id) DO UPDATE
       SET status=EXCLUDED.status,reference=EXCLUDED.reference,
           renewal_date=EXCLUDED.renewal_date,updated_at=NOW()
       RETURNING scheme_id,status,reference,to_char(renewal_date,'YYYY-MM-DD') AS renewal_date`,
      [req.uid, schemeId, status, reference, renewalText || null]
    )).rows[0];
    res.json(application);
  })
);

app.delete(
  "/api/applications/:schemeId",
  auth,
  h(async (req, res) => {
    const schemeId = String(req.params.schemeId || "");
    if (!readSchemes().some(scheme => scheme.id === schemeId)) {
      return res.status(400).json({ error: "Invalid scheme" });
    }
    await q(
      "DELETE FROM scheme_applications WHERE user_id=$1 AND scheme_id=$2",
      [req.uid, schemeId]
    );
    res.json({ ok: true });
  })
);

app.get("/api/schemes", (req, res) => {

  res.json(readSchemes());

});

// ==========================================
// 10. FARMER PROFILE
// ==========================================

const FIELDS = [
  "name",
  "phone",
  "state",
  "district",
  "village",
  "occ",
  "land",
  "landdoc",
  "age",
  "inc",
  "tax",
  "govt",
  "bank"
];

app.get(
  "/api/profile",
  auth,
  h(async (req, res) => {

    const profile = (await q(
      "SELECT * FROM profiles WHERE user_id=$1",
      [req.uid]
    )).rows[0] || {};

    delete profile.user_id;
    profile.bank = decryptBank(profile.bank);

    if (!profile.phone) {

      const user = (await q(
        "SELECT phone FROM users WHERE id=$1",
        [req.uid]
      )).rows[0];

      if (user && user.phone) {
        profile.phone = user.phone;
      }
    }

    res.json(profile);

  })
);

app.put(
  "/api/profile",
  auth,
  h(async (req, res) => {

    const values = FIELDS.map((field) =>
      String(req.body[field] ?? "").slice(0, 200)
    );
    values[FIELDS.indexOf("bank")] = encryptBank(values[FIELDS.indexOf("bank")]);

    const columns = FIELDS.join(",");

    const placeholders = FIELDS.map(
      (_, index) => `$${index + 2}`
    ).join(",");

    const updates = FIELDS.map(
      (field) => `${field}=EXCLUDED.${field}`
    ).join(",");

    await q(
      `INSERT INTO profiles(user_id,${columns})
       VALUES($1,${placeholders})
       ON CONFLICT (user_id)
       DO UPDATE SET ${updates}`,
      [req.uid, ...values]
    );

    res.json({
      ok: true
    });

  })
);

// ==========================================
// 11. LOANS AND REPAYMENTS
// ==========================================

app.get(
  "/api/loans",
  auth,
  h(async (req, res) => {

    const loans = (await q(
      `SELECT id, who, principal AS p, rate AS r, interest_mode,
              to_char(taken_on,'YYYY-MM-DD') AS date
       FROM loans
       WHERE user_id=$1
       ORDER BY id`,
      [req.uid]
    )).rows;

    const ids = loans.map((loan) => loan.id);

    const payments = ids.length
      ? (await q(
          `SELECT id, loan_id, amount,
                  to_char(paid_on,'YYYY-MM-DD') AS paid_on
           FROM payments
           WHERE loan_id = ANY($1::int[])
           ORDER BY paid_on, id`,
          [ids]
        )).rows
      : [];

    res.json(
      loans.map((loan) => ({
        ...loan,
        payments: payments
          .filter((payment) => payment.loan_id === loan.id)
          .map(({ id, amount, paid_on }) => ({ id, amount, paid_on }))
      }))
    );

  })
);

app.put(
  "/api/loans/:id",
  auth,
  h(async (req, res) => {

    const id = Number(req.params.id);
    const loan = parseLoanInput(req.body);

    if (!Number.isInteger(id) || !loan) {
      return res.status(400).json({ error: "Enter a lender, valid amount and interest rate" });
    }

    const result = await q(
      `UPDATE loans
       SET who=$1, principal=$2, rate=$3, interest_mode=$4, taken_on=$5
       WHERE id=$6 AND user_id=$7`,
      [loan.who, loan.principal, loan.rate, loan.interestMode, loan.date, id, req.uid]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: "Loan not found" });
    }

    res.json({ ok: true });

  })
);

app.delete(
  "/api/loans/:id",
  auth,
  h(async (req, res) => {

    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid loan" });
    }

    const result = await q(
      "DELETE FROM loans WHERE id=$1 AND user_id=$2",
      [id, req.uid]
    );

    if (!result.rowCount) {
      return res.status(404).json({ error: "Loan not found" });
    }

    res.json({ ok: true });

  })
);

app.post(
  "/api/loans",
  auth,
  h(async (req, res) => {

    const loan = parseLoanInput(req.body);
    if (!loan) {
      return res.status(400).json({
        error: "Enter a lender, valid amount and interest rate"
      });
    }

    await q(
      `INSERT INTO loans(
        user_id,who,principal,rate,interest_mode,taken_on
      )
      VALUES($1,$2,$3,$4,$5,$6)`,
      [req.uid, loan.who, loan.principal, loan.rate, loan.interestMode, loan.date]
    );

    res.json({
      ok: true
    });

  })
);

app.post(
  "/api/loans/:id/payments",
  auth,
  h(async (req, res) => {

    const id = Number(req.params.id);
    const amount = Number(req.body?.amount);

    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_LOAN_AMOUNT) {
      return res.status(400).json({ error: "Enter a valid repayment amount" });
    }

    const loan = Number.isInteger(id)
      ? (await q(
          `SELECT id
           FROM loans
           WHERE id=$1 AND user_id=$2`,
          [id, req.uid]
        )).rows[0]
      : null;

    if (!loan) {
      return res.status(400).json({
        error: "Invalid payment"
      });
    }

    await q(
      `INSERT INTO payments(loan_id,amount)
       VALUES($1,$2)`,
      [loan.id, amount]
    );

    res.json({
      ok: true
    });

  })
);

// ==========================================
// 12. DOCUMENT CHECKLIST
// ==========================================

app.get(
  "/api/checklist",
  auth,
  h(async (req, res) => {

    const result = {};

    (await q(
      "SELECT item FROM checklist WHERE user_id=$1",
      [req.uid]
    )).rows.forEach((row) => {
      result[row.item] = true;
    });

    res.json(result);

  })
);

app.put(
  "/api/checklist",
  auth,
  h(async (req, res) => {

    const item = String(
      req.body?.item || ""
    ).slice(0, 80);

    const knownItem = readSchemes().some(scheme =>
      scheme.docs.some(document => `${scheme.id}${document}` === item)
    );
    if (!knownItem) {
      return res.status(400).json({ error: "Unknown checklist item" });
    }

    if (req.body.done) {

      await q(
        `INSERT INTO checklist(user_id,item)
         VALUES($1,$2)
         ON CONFLICT DO NOTHING`,
        [req.uid, item]
      );

    } else {

      await q(
        `DELETE FROM checklist
         WHERE user_id=$1 AND item=$2`,
        [req.uid, item]
      );

    }

    res.json({
      ok: true
    });

  })
);

// ==========================================
// 13. BHOOMIBOT - GOOGLE GEMINI
// ==========================================

const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

app.post(
  "/api/chat",
  auth,
  limit(30, 15),
  h(async (req, res) => {

    // Check API key
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: "Add GEMINI_API_KEY to the .env file."
      });
    }

    // Get message
    const msg = String(
      req.body.message || ""
    ).slice(0, 1000);

    if (!msg.trim()) {
      return res.status(400).json({
        error: "Empty message"
      });
    }

    // Select language
    const lang = {
      te: "Telugu",
      hi: "Hindi"
    }[req.body.lang] || "English";

    // Get farmer profile
    const profile = (await q(
      `SELECT occ,state,land,age,tax,govt
       FROM profiles
       WHERE user_id=$1`,
      [req.uid]
    )).rows[0] || {};

    // Get government scheme information
    const schemes = readSchemes().map((scheme) => ({
      name: scheme.name.en,
      about: scheme.desc.en,
      rules: scheme.rules,
      docs: scheme.docs,
      link: scheme.link,
      verified: scheme.verified
    }));

    // System instructions
    const system = `
You are BhoomiBot, a friendly assistant for Indian farmers.

Reply in ${lang}, using short and simple sentences under 120 words.

Answer farming questions about:
crops, pests, soil, irrigation, weather, markets and agriculture.

For government scheme facts, use ONLY the scheme data below.

If unsure, or a scheme has verified:false, say so and tell the farmer
to confirm on the official portal or at the local agriculture office.

For pesticide doses, medicine, legal or financial advice,
ask the farmer to confirm with a qualified local expert.

Never ask for Aadhaar numbers, OTPs or passwords.

Government schemes:
${JSON.stringify(schemes)}

Farmer profile:
${JSON.stringify(profile)}
`;

    // Conversation history
    const history = (
      Array.isArray(req.body.history)
        ? req.body.history
        : []
    )
      .slice(-8)
      .filter((message) =>
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string"
      )
      .map((message) => ({
        role: message.role,
        content: message.content.slice(0, 1500)
      }));

    while (
      history.length &&
      history[0].role !== "user"
    ) {
      history.shift();
    }

    const contents = history.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }]
    }));

    contents.push({
      role: "user",
      parts: [{ text: msg }]
    });

    // Gemini request body
    const requestBody = {
      systemInstruction: {
        parts: [{ text: system }]
      },
      contents,
      generationConfig: {
        maxOutputTokens: 500,
        temperature: 0.7
      }
    };

    // Retry temporary Gemini errors
    let response = null;
    let data = null;
    let lastError = null;

    for (let attempt = 1; attempt <= 3; attempt++) {

      try {

        response = await fetch(
          GEMINI_API_URL,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": process.env.GEMINI_API_KEY
            },
            body: JSON.stringify(requestBody),
            signal: AbortSignal.timeout(15000)
          }
        );

        data = await response.json();

        // Success
        if (response.ok) {
          break;
        }

        // Retry only temporary errors
        const retryableErrors = [
          429,
          500,
          502,
          503,
          504
        ];

        if (!retryableErrors.includes(response.status)) {
          break;
        }

        console.error(
          `Gemini error ${response.status}. Attempt ${attempt}/3`
        );

      } catch (error) {

        lastError = error;
        response = null;

        console.error(
          "Gemini connection error:",
          error.message
        );
        if (error.name === "TimeoutError" || error.name === "AbortError") {
          break;
        }
      }

      // Wait before retry
      if (attempt < 3) {
        await new Promise((resolve) =>
          setTimeout(resolve, attempt * 2000)
        );
      }
    }

    // Connection failure
    if (!response) {

      console.error(
        "Gemini connection failed:",
        lastError?.message
      );

      return res.status(502).json({
        error: "Unable to connect to Gemini. Please try again."
      });
    }

    // Handle Gemini API errors
    if (!response.ok) {

      console.error(
        "Gemini API error:",
        response.status,
        JSON.stringify(data)
      );

      return res.status(502).json({
        error: response.status === 503
          ? "Gemini is currently busy. Please try again in a minute."
          : "BhoomiBot could not answer now. Please try again."
      });
    }

    // Extract answer
    const reply = (
      data.candidates?.[0]?.content?.parts || []
    )
      .map((part) => part.text || "")
      .join("")
      .trim();

    // Check empty response
    if (!reply) {

      console.error(
        "Gemini returned no text:",
        JSON.stringify(data)
      );

      return res.status(502).json({
        error: "Gemini returned an empty answer. Please try again."
      });
    }

    // Send response to frontend
    return res.json({
      reply
    });

  })
);

// ==========================================
// 14. UNKNOWN API ROUTE
// ==========================================

app.use("/api", (req, res) => {

  res.status(404).json({
    error: "Not found"
  });

});

// ==========================================
// 15. SERVE FRONTEND BUILD
// ==========================================

const dist = path.join(
  __dirname,
  "..",
  "frontend",
  "dist"
);

if (fs.existsSync(dist)) {

  app.use(express.static(dist));

  app.get("*", (req, res) => {
    res.sendFile(
      path.join(dist, "index.html")
    );
  });

}

// ==========================================
// 16. START SERVER
// ==========================================

const port = process.env.PORT || 3000;

(async () => {

  try {

    await q(
      fs.readFileSync(
        path.join(__dirname, "schema.sql"),
        "utf8"
      )
    );
    await encryptLegacyBankAccounts();

  } catch (error) {

    console.error(
      "Cannot connect to PostgreSQL / create tables:",
      error.message
    );

    process.exit(1);
  }

  app.listen(port, () => {

    console.log(
      `Kisan Mitra API running at http://localhost:${port}`
    );

  });

})();
