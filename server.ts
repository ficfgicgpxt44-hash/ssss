import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { MongoClient } from 'mongodb';
import type { Db } from 'mongodb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DOCTOR_DOC_ID = '7MI8gihA7CO7319M2S9MDpWfVHh1';
const ALLOWED_CATEGORIES = new Set([
  'Endodontics',
  'Prosthodontics',
  'Surgery',
  'Pedodontics',
  'Cosmetic Fillings',
]);

// Ephemeral fallback secret for token signing if SESSION_SECRET is unset
const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

interface AdminClaimRecord {
  salt: string;
  hash: string;
  claimedAt: number;
}

interface SanitizedCase {
  id: string;
  title: string;
  category: string;
  description: string;
  images: string[];
  createdAt: number;
  updatedAt?: number;
}

interface SanitizedProfile {
  name: string;
  title: string;
  summary: string;
  profileImage?: string;
  education: Array<{ degree: string; institution: string; year: string }>;
  experience: Array<{ role: string; clinic: string; period: string; description: string }>;
  skills: string[];
  languages: string[];
  courses: Array<{ name: string; details: string }>;
  updatedAt?: number;
}

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let mongoConnectPromise: Promise<Db | null> | null = null;
let lastMongoError: string | null = null;
let inMemoryAdminClaim: AdminClaimRecord | null = null;
let autoMigrationAttempted = false;

function getMongoUri(): string {
  return (process.env.MONGODB_URI || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
}

function getMongoDbName(): string {
  return (process.env.MONGODB_DB_NAME || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim() || 'sami_portfolio';
}

function normalizePasscode(val: string): string {
  return val
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
}

function getEnvPasscode(): string {
  return normalizePasscode(process.env.ADMIN_PASSCODE || '');
}

function classifyMongoError(err: unknown, uri = ''): string {
  const atIdx = uri.lastIndexOf('@');
  if (atIdx !== -1) {
    const credsPart = uri.slice(0, atIdx);
    if (credsPart.includes('<') || credsPart.includes('>')) {
      return 'يبدو أن رابط MONGODB_URI يحتوي على علامتي < > حول كلمة المرور (مثل <password>). احذف علامتي < > واكتب كلمة المرور مباشرة.';
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('SSL alert number 80') || msg.includes('tlsv1 alert internal error')) {
    return 'تم رفض الاتصال من MongoDB Atlas (SSL Alert 80) — يرجى الدخول إلى MongoDB Atlas ثم Network Access وإضافة 0.0.0.0/0 للسماح بالاتصال.';
  }
  if (msg.includes('Authentication failed') || msg.includes('bad auth')) {
    return 'اسم المستخدم أو كلمة المرور داخل رابط MONGODB_URI غير صحيحة — راجع Database Access في MongoDB Atlas وأنشئ أو أعد تعيين كلمة مرور المستخدم (بدون رموز @ أو # أو علامتي < >).';
  }
  if (msg.includes('Invalid scheme') || msg.includes('MongoParseError')) {
    return 'صيغة رابط MONGODB_URI غير صحيحة — يجب أن يبدأ بـ mongodb+srv:// أو mongodb://';
  }
  return 'تعذر الاتصال بخادم MongoDB — تأكد من صحة رابط MONGODB_URI وإعدادات الشبكة (0.0.0.0/0).';
}

async function getDb(forceRetry = false): Promise<Db | null> {
  const uri = getMongoUri();
  if (!uri) {
    lastMongoError = null;
    return null;
  }
  if (mongoDb && !forceRetry) return mongoDb;
  if (forceRetry) {
    mongoDb = null;
    mongoConnectPromise = null;
    if (mongoClient) {
      try {
        await mongoClient.close();
      } catch {
        // Ignore close errors
      }
      mongoClient = null;
    }
  }
  if (mongoConnectPromise) return mongoConnectPromise;

  mongoConnectPromise = (async () => {
    try {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 12000,
        family: 4,
        autoSelectFamily: false,
      });
      await client.connect();
      mongoClient = client;
      const db = client.db(getMongoDbName());
      await db.collection('cases').createIndex({ createdAt: -1 });
      await db.collection('cases').createIndex({ id: 1 }, { unique: true });
      mongoDb = db;
      lastMongoError = null;

      if (!autoMigrationAttempted) {
        autoMigrationAttempted = true;
        runInitialAutoMigration(db).catch(() => {});
      }

      return db;
    } catch (err) {
      lastMongoError = classifyMongoError(err, uri);
      mongoConnectPromise = null;
      return null;
    }
  })();

  return mongoConnectPromise;
}

function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function sendJson(req: Request, res: Response, data: unknown) {
  const jsonStr = JSON.stringify(data);
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (jsonStr.length > 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    zlib.gzip(jsonStr, (err, compressed) => {
      if (err) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(jsonStr);
        return;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
    });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.send(jsonStr);
}

function isSafeImageUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  if (val.length === 0 || val.length > 5_000_000) return false;
  if (/^data:image\/(?:png|jpe?g|webp|gif|heic|heif|avif|bmp);base64,/i.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function sanitizeCaseInput(body: unknown, existingId?: string): Omit<SanitizedCase, 'createdAt'> & { createdAt?: number } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;

  const title = sanitizeString(raw.title, 200).trim();
  const category = sanitizeString(raw.category, 64).trim();
  const description = sanitizeString(raw.description, 5000);
  const imagesRaw = Array.isArray(raw.images) ? raw.images : [];
  const images = imagesRaw.filter(isSafeImageUrl).slice(0, 30);

  if (!title || !ALLOWED_CATEGORIES.has(category) || images.length === 0) {
    return null;
  }

  const rawIdStr = typeof raw.id === 'string' ? raw.id : '';
  const id = existingId && isSafeId(existingId)
    ? existingId
    : isSafeId(rawIdStr)
      ? rawIdStr.startsWith('local_')
        ? `migrated_${rawIdStr.slice(6)}`
        : rawIdStr
      : `case_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
    ? raw.createdAt
    : undefined;

  return {
    id,
    title,
    category,
    description,
    images,
    ...(createdAt ? { createdAt } : {}),
  };
}

function sanitizeProfileInput(body: unknown): SanitizedProfile | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;

  const name = sanitizeString(raw.name, 128).trim() || 'Sami Ali';
  const title = sanitizeString(raw.title, 128).trim() || 'General Dentist';
  const summary = sanitizeString(raw.summary, 5000);

  let profileImage: string | undefined;
  if (typeof raw.profileImage === 'string' && raw.profileImage.trim() !== '') {
    if (!isSafeImageUrl(raw.profileImage)) {
      return null;
    }
    profileImage = raw.profileImage;
  }

  const education = Array.isArray(raw.education)
    ? raw.education.slice(0, 50).map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          degree: sanitizeString(obj.degree, 200),
          institution: sanitizeString(obj.institution, 200),
          year: sanitizeString(obj.year, 64),
        };
      })
    : [];

  const experience = Array.isArray(raw.experience)
    ? raw.experience.slice(0, 50).map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          role: sanitizeString(obj.role, 200),
          clinic: sanitizeString(obj.clinic, 200),
          period: sanitizeString(obj.period, 64),
          description: sanitizeString(obj.description, 2000),
        };
      })
    : [];

  const skills = Array.isArray(raw.skills)
    ? raw.skills.slice(0, 100).filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 160))
    : [];

  const languages = Array.isArray(raw.languages)
    ? raw.languages.slice(0, 30).filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 100))
    : [];

  const courses = Array.isArray(raw.courses)
    ? raw.courses.slice(0, 50).map((item) => {
        const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        return {
          name: sanitizeString(obj.name, 200),
          details: sanitizeString(obj.details, 200),
        };
      })
    : [];

  return {
    name,
    title,
    summary,
    ...(profileImage !== undefined ? { profileImage } : {}),
    education,
    experience,
    skills,
    languages,
    courses,
  };
}

function hashPasscode(passcode: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function safeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

async function getStoredAdminClaim(db: Db | null): Promise<AdminClaimRecord | null> {
  if (db) {
    const doc = await db.collection('admin_config').findOne({ _id: 'admin_auth' as never });
    if (doc && typeof doc.salt === 'string' && typeof doc.hash === 'string') {
      return {
        salt: doc.salt,
        hash: doc.hash,
        claimedAt: typeof doc.claimedAt === 'number' ? doc.claimedAt : Date.now(),
      };
    }
  }
  return inMemoryAdminClaim;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!verifyAdminToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

// --- Firestore REST Parser for Data Migration ---
function parseFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return null;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) {
    const ms = Date.parse(String(v.timestampValue));
    return Number.isFinite(ms) ? ms : Date.now();
  }
  if ('arrayValue' in v && v.arrayValue && typeof v.arrayValue === 'object') {
    const arr = (v.arrayValue as { values?: unknown[] }).values;
    return Array.isArray(arr) ? arr.map(parseFirestoreValue) : [];
  }
  if ('mapValue' in v && v.mapValue && typeof v.mapValue === 'object') {
    const fields = (v.mapValue as { fields?: Record<string, unknown> }).fields;
    return fields ? parseFirestoreFields(fields) : {};
  }
  return null;
}

function parseFirestoreFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = parseFirestoreValue(v);
  }
  return out;
}

async function fetchFromLegacyFirestore(): Promise<{
  cases: Array<Record<string, unknown>>;
  profile: Record<string, unknown> | null;
  casesStatus: number;
  profileStatus: number;
}> {
  const configPath = path.join(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return { cases: [], profile: null, casesStatus: 404, profileStatus: 404 };
  }

  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId: string;
      firestoreDatabaseId: string;
      apiKey: string;
    };

    const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;

    const [casesRes, cvRes] = await Promise.all([
      fetch(`${base}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'cases' }],
            limit: 500,
          },
        }),
      }),
      fetch(`${base}/cv/${DOCTOR_DOC_ID}?key=${encodeURIComponent(cfg.apiKey)}`),
    ]);

    const cases: Array<Record<string, unknown>> = [];
    if (casesRes.ok) {
      const rows = (await casesRes.json()) as Array<{
        document?: { name?: string; fields?: Record<string, unknown> };
      }>;
      for (const row of Array.isArray(rows) ? rows : []) {
        const doc = row.document;
        if (!doc?.fields) continue;
        const parsed = parseFirestoreFields(doc.fields);
        const docId = doc.name ? doc.name.split('/').pop() : undefined;
        cases.push({ ...parsed, id: docId || parsed.id });
      }
    }

    let profile: Record<string, unknown> | null = null;
    if (cvRes.ok) {
      const cvJson = (await cvRes.json()) as { fields?: Record<string, unknown> };
      if (cvJson.fields) {
        profile = parseFirestoreFields(cvJson.fields);
      }
    }

    return {
      cases,
      profile,
      casesStatus: casesRes.status,
      profileStatus: cvRes.status,
    };
  } catch {
    return { cases: [], profile: null, casesStatus: 500, profileStatus: 500 };
  }
}

async function runInitialAutoMigration(db: Db) {
  const fullMeta = await db
    .collection('migration_meta')
    .findOne({ _id: 'firestore_full_migration_v2' as never });
  if (fullMeta) return;

  const existingCvDoc = await db.collection('cv').findOne({ _id: DOCTOR_DOC_ID as never });
  const legacy = await fetchFromLegacyFirestore();
  let migratedCases = 0;

  for (const rawCase of legacy.cases) {
    const clean = sanitizeCaseInput(rawCase);
    if (!clean) continue;
    await db.collection('cases').updateOne(
      { id: clean.id },
      {
        $set: {
          title: clean.title,
          category: clean.category,
          description: clean.description,
          images: clean.images,
          updatedAt: Date.now(),
        },
        $setOnInsert: {
          id: clean.id,
          createdAt: clean.createdAt || Date.now(),
        },
      },
      { upsert: true }
    );
    migratedCases += 1;
  }

  let migratedProfile = false;
  if (legacy.profile && (!existingCvDoc || !existingCvDoc.profileImage)) {
    const cleanProfile = sanitizeProfileInput(legacy.profile);
    if (cleanProfile) {
      await db.collection('cv').updateOne(
        { _id: DOCTOR_DOC_ID as never },
        { $set: { ...cleanProfile, updatedAt: Date.now() } },
        { upsert: true }
      );
      migratedProfile = true;
    }
  }

  if (legacy.casesStatus === 200 && migratedCases > 0) {
    await db.collection('migration_meta').updateOne(
      { _id: 'firestore_full_migration_v2' as never },
      {
        $set: {
          migratedAt: Date.now(),
          casesCount: migratedCases,
          hasProfile: Boolean(existingCvDoc) || migratedProfile,
          source: 'auto_firestore_rest_v2',
        },
      },
      { upsert: true }
    );
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  // Eagerly attempt DB connection on boot (non-fatal if MONGODB_URI is not yet set)
  getDb().catch(() => {});

  // --- Health & Status ---
  app.get('/api/health', async (_req: Request, res: Response) => {
    const db = await getDb();
    res.json({
      ok: true,
      mongoConfigured: Boolean(getMongoUri()),
      mongoConnected: Boolean(db),
      database: db ? getMongoDbName() : null,
    });
  });

  // --- Admin Auth Routes ---
  app.get('/api/admin/status', async (req: Request, res: Response) => {
    const forceRetry = req.query.retry === '1';
    const db = await getDb(forceRetry);
    const envSet = Boolean(getEnvPasscode());
    const claim = await getStoredAdminClaim(db);
    let mongoCasesCount = 0;
    let mongoHasProfile = false;
    if (db) {
      try {
        mongoCasesCount = await db.collection('cases').countDocuments();
        mongoHasProfile = (await db.collection('cv').countDocuments()) > 0;
      } catch {
        // Ignore count error
      }
    }
    res.json({
      envConfigured: envSet,
      claimed: Boolean(claim),
      configured: envSet || Boolean(claim),
      mongoConfigured: Boolean(getMongoUri()),
      mongoConnected: Boolean(db),
      mongoError: db ? null : lastMongoError,
      database: db ? getMongoDbName() : null,
      mongoCasesCount,
      mongoHasProfile,
    });
  });

  app.post('/api/admin/claim', async (req: Request, res: Response) => {
    const db = await getDb();
    if (getEnvPasscode()) {
      res.status(403).json({ error: 'Admin passcode is already managed via environment secret.' });
      return;
    }
    const existingClaim = await getStoredAdminClaim(db);
    if (existingClaim) {
      res.status(409).json({ error: 'Admin passcode has already been claimed.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? normalizePasscode(req.body.passcode) : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    const { salt, hash } = hashPasscode(passcode);
    const record: AdminClaimRecord = { salt, hash, claimedAt: Date.now() };
    inMemoryAdminClaim = record;

    if (db) {
      await db.collection('admin_config').updateOne(
        { _id: 'admin_auth' as never },
        { $setOnInsert: record },
        { upsert: true }
      );
    }

    res.status(201).json({ token: signAdminToken() });
  });

  app.post('/api/admin/login', async (req: Request, res: Response) => {
    const db = await getDb();
    const passcode = typeof req.body?.passcode === 'string' ? normalizePasscode(req.body.passcode) : '';
    if (!passcode || passcode.length > 128) {
      res.status(400).json({ error: 'Invalid passcode format.' });
      return;
    }

    const envPass = getEnvPasscode();
    if (envPass) {
      if (!safeEqualStrings(passcode, envPass)) {
        res.status(401).json({ error: 'Invalid passcode' });
        return;
      }
      res.json({ token: signAdminToken() });
      return;
    }

    const claim = await getStoredAdminClaim(db);
    if (!claim) {
      res.status(409).json({ error: 'Admin passcode not yet configured', needsClaim: true });
      return;
    }

    const attempt = hashPasscode(passcode, claim.salt);
    if (!safeEqualStrings(attempt.hash, claim.hash)) {
      res.status(401).json({ error: 'Invalid passcode' });
      return;
    }

    res.json({ token: signAdminToken() });
  });

  app.get('/api/admin/verify', requireAdmin, (_req: Request, res: Response) => {
    res.json({ valid: true });
  });

  // --- Portfolio Cases API (MongoDB) ---
  app.get('/api/cases', async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({
        error: 'MongoDB is not configured or unreachable.',
        mongoConfigured: Boolean(getMongoUri()),
      });
      return;
    }

    try {
      if (req.query.mode === 'light') {
        const lightRows = await db
          .collection('cases')
          .aggregate([
            { $sort: { createdAt: -1 } },
            { $limit: 500 },
            {
              $project: {
                _id: 0,
                id: 1,
                title: 1,
                category: 1,
                description: 1,
                createdAt: 1,
                updatedAt: 1,
                images: {
                  $map: {
                    input: { $ifNull: ['$images', []] },
                    as: 'img',
                    in: {
                      $cond: [
                        { $regexMatch: { input: '$$img', regex: '^https?://', options: 'i' } },
                        '$$img',
                        null,
                      ],
                    },
                  },
                },
              },
            },
          ])
          .toArray();

        const lightCases = lightRows.map((c) => {
          const version = Number(c.updatedAt || c.createdAt || 0);
          const imgs = Array.isArray(c.images) ? c.images : [];
          const lightImgs = imgs.map((img: unknown, idx: number) =>
            typeof img === 'string' && img
              ? img
              : `/api/cases/${encodeURIComponent(String(c.id))}/image/${idx}?v=${version}`
          );
          return { ...c, images: lightImgs };
        });
        sendJson(req, res, { cases: lightCases });
        return;
      }

      const cases = await db
        .collection('cases')
        .find({}, { projection: { _id: 0 } })
        .sort({ createdAt: -1 })
        .limit(500)
        .toArray();

      sendJson(req, res, { cases });
    } catch {
      res.status(500).json({ error: 'Failed to load cases from MongoDB' });
    }
  });

  app.get('/api/cases/:id/image/:index', async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).send('Database unavailable');
      return;
    }

    const id = req.params.id;
    const idx = Number.parseInt(req.params.index, 10);
    if (!isSafeId(id) || !Number.isInteger(idx) || idx < 0 || idx >= 30) {
      res.status(400).send('Invalid image reference');
      return;
    }

    try {
      const doc = await db
        .collection('cases')
        .findOne({ id }, { projection: { images: { $slice: [idx, 1] }, _id: 0 } });
      const rawImg = Array.isArray(doc?.images) ? doc.images[0] : null;
      if (typeof rawImg !== 'string' || !rawImg) {
        res.status(404).send('Image not found');
        return;
      }

      if (/^https?:\/\//i.test(rawImg)) {
        res.redirect(302, rawImg);
        return;
      }

      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/i.exec(rawImg);
      if (!match) {
        res.status(415).send('Unsupported image encoding');
        return;
      }

      const mime = match[1].toLowerCase();
      const buf = Buffer.from(match[2], 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(500).send('Failed to load image');
    }
  });

  app.post('/api/cases', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: 'MongoDB is not configured or unreachable.' });
      return;
    }

    const clean = sanitizeCaseInput(req.body);
    if (!clean) {
      res.status(400).json({ error: 'Invalid case payload.' });
      return;
    }

    const doc: SanitizedCase = {
      ...clean,
      createdAt: clean.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    try {
      await db.collection('cases').insertOne({ ...doc });
      res.status(201).json({ case: doc });
    } catch {
      res.status(500).json({ error: 'Failed to save case to MongoDB' });
    }
  });

  app.put('/api/cases/:id', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: 'MongoDB is not configured or unreachable.' });
      return;
    }

    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid case ID' });
      return;
    }

    let incomingBody = req.body;
    if (incomingBody && typeof incomingBody === 'object' && Array.isArray(incomingBody.images)) {
      const hasProxyRef = incomingBody.images.some(
        (u: unknown) => typeof u === 'string' && u.startsWith('/api/cases/')
      );
      if (hasProxyRef) {
        try {
          const existing = await db.collection('cases').findOne({ id }, { projection: { images: 1, _id: 0 } });
          const existingImages = Array.isArray(existing?.images) ? existing.images : [];
          incomingBody = {
            ...incomingBody,
            images: incomingBody.images.map((u: unknown) => {
              if (typeof u !== 'string') return u;
              const m = /^\/api\/cases\/([^/]+)\/image\/(\d+)(?:\?.*)?$/.exec(u);
              if (m && decodeURIComponent(m[1]) === id) {
                const idx = Number.parseInt(m[2], 10);
                return existingImages[idx] ?? u;
              }
              return u;
            }),
          };
        } catch {
          // Proceed with original payload
        }
      }
    }

    const clean = sanitizeCaseInput(incomingBody, id);
    if (!clean) {
      res.status(400).json({ error: 'Invalid case payload' });
      return;
    }

    try {
      const now = Date.now();
      const result = await db.collection('cases').findOneAndUpdate(
        { id },
        {
          $set: {
            title: clean.title,
            category: clean.category,
            description: clean.description,
            images: clean.images,
            updatedAt: now,
          },
          $setOnInsert: {
            id,
            createdAt: clean.createdAt || now,
          },
        },
        { upsert: true, returnDocument: 'after', projection: { _id: 0 } }
      );
      res.json({ case: result });
    } catch {
      res.status(500).json({ error: 'Failed to update case in MongoDB' });
    }
  });

  app.delete('/api/cases/:id', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: 'MongoDB is not configured or unreachable.' });
      return;
    }

    const id = req.params.id;
    if (!isSafeId(id)) {
      res.status(400).json({ error: 'Invalid case ID' });
      return;
    }

    try {
      await db.collection('cases').deleteOne({ id });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to delete case from MongoDB' });
    }
  });

  // --- Profile / CV API (MongoDB) ---
  app.get('/api/profile', async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({
        error: 'MongoDB is not configured or unreachable.',
        mongoConfigured: Boolean(getMongoUri()),
      });
      return;
    }

    try {
      const profile = await db
        .collection('cv')
        .findOne({ _id: DOCTOR_DOC_ID as never }, { projection: { _id: 0 } });
      sendJson(req, res, { profile: profile || null });
    } catch {
      res.status(500).json({ error: 'Failed to load profile from MongoDB' });
    }
  });

  app.put('/api/profile', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: 'MongoDB is not configured or unreachable.' });
      return;
    }

    const clean = sanitizeProfileInput(req.body);
    if (!clean) {
      res.status(400).json({ error: 'Invalid profile payload' });
      return;
    }

    try {
      const updated = { ...clean, updatedAt: Date.now() };
      await db.collection('cv').updateOne(
        { _id: DOCTOR_DOC_ID as never },
        { $set: updated },
        { upsert: true }
      );
      res.json({ ok: true, profile: updated });
    } catch {
      res.status(500).json({ error: 'Failed to save profile to MongoDB' });
    }
  });

  // --- Migration API (Legacy Firestore + Browser Cache -> MongoDB) ---
  app.post('/api/migrate', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({
        error: 'MongoDB is not connected yet. Set MONGODB_URI in AI Studio Secrets first.',
      });
      return;
    }

    try {
      const legacy = await fetchFromLegacyFirestore();

      const localCasesRaw = Array.isArray(req.body?.localCases) ? req.body.localCases : [];
      const localProfileRaw = req.body?.localProfile && typeof req.body.localProfile === 'object'
        ? req.body.localProfile
        : null;

      // Merge cases from Firestore + Browser local cache (Firestore takes priority if non-empty, local fills in any additional/quota-blocked items)
      const caseMap = new Map<string, SanitizedCase>();

      for (const raw of localCasesRaw) {
        const clean = sanitizeCaseInput(raw);
        if (clean) {
          caseMap.set(clean.id, {
            ...clean,
            createdAt: clean.createdAt || Date.now(),
            updatedAt: Date.now(),
          });
        }
      }

      for (const raw of legacy.cases) {
        const clean = sanitizeCaseInput(raw);
        if (clean) {
          caseMap.set(clean.id, {
            ...clean,
            createdAt: clean.createdAt || Date.now(),
            updatedAt: Date.now(),
          });
        }
      }

      let migratedCasesCount = 0;
      for (const item of caseMap.values()) {
        await db.collection('cases').updateOne(
          { id: item.id },
          {
            $set: {
              title: item.title,
              category: item.category,
              description: item.description,
              images: item.images,
              updatedAt: item.updatedAt,
            },
            $setOnInsert: {
              id: item.id,
              createdAt: item.createdAt,
            },
          },
          { upsert: true }
        );
        migratedCasesCount += 1;
      }

      // Merge profile (prefer Firestore if present, or localProfile if Firestore unavailable)
      let migratedProfile = false;
      const chosenProfileRaw = legacy.profile || localProfileRaw;
      if (chosenProfileRaw) {
        const cleanProfile = sanitizeProfileInput(chosenProfileRaw);
        if (cleanProfile) {
          // If Firestore profile lacks profileImage but localProfile has one, preserve it
          if (!cleanProfile.profileImage && localProfileRaw && isSafeImageUrl((localProfileRaw as Record<string, unknown>).profileImage)) {
            cleanProfile.profileImage = String((localProfileRaw as Record<string, unknown>).profileImage);
          }
          await db.collection('cv').updateOne(
            { _id: DOCTOR_DOC_ID as never },
            { $set: { ...cleanProfile, updatedAt: Date.now() } },
            { upsert: true }
          );
          migratedProfile = true;
        }
      }

      await db.collection('migration_meta').updateOne(
        { _id: 'firestore_migration' as never },
        {
          $set: {
            migratedAt: Date.now(),
            casesCount: migratedCasesCount,
            hasProfile: migratedProfile,
            firestoreCasesStatus: legacy.casesStatus,
            firestoreProfileStatus: legacy.profileStatus,
            source: 'manual_or_hybrid',
          },
        },
        { upsert: true }
      );

      res.json({
        ok: true,
        migratedCasesCount,
        migratedProfile,
        firestoreCasesStatus: legacy.casesStatus,
        firestoreProfileStatus: legacy.profileStatus,
      });
    } catch {
      res.status(500).json({ error: 'Migration failed' });
    }
  });

  const httpServer = http.createServer(app);

  // --- Vite Dev Middleware or Static Production Build ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    let resolvedHmrDisabled = disableHmr;

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false } : {}),
      },
      plugins: [
        {
          name: 'disable-vite-client-ws-when-hmr-off',
          configResolved(config) {
            resolvedHmrDisabled = disableHmr || config.server.hmr === false;
          },
          transform(code, id) {
            if (!resolvedHmrDisabled) return;
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
              return code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR disabled: WebSocket connection skipped */'
              );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
