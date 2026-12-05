import 'dotenv/config';
import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { MongoClient } from 'mongodb';
import type { Db } from 'mongodb';

const DOCTOR_DOC_ID = '7MI8gihA7CO7319M2S9MDpWfVHh1';
const ALLOWED_CATEGORIES = new Set([
  'Endodontics',
  'Prosthodontics',
  'Surgery',
  'Pedodontics',
  'Cosmetic Fillings',
]);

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
  watermarkEnabled?: boolean;
  watermarkText?: string;
  watermarkOpacity?: number;
  updatedAt?: number;
}

interface GlobalMongoCache {
  client: MongoClient | null;
  db: Db | null;
  connectPromise: Promise<Db | null> | null;
  lastError: string | null;
  inMemoryClaim: AdminClaimRecord | null;
}

const g = globalThis as typeof globalThis & { __samiMongoCache?: GlobalMongoCache };
if (!g.__samiMongoCache) {
  g.__samiMongoCache = {
    client: null,
    db: null,
    connectPromise: null,
    lastError: null,
    inMemoryClaim: null,
  };
}
const cache = g.__samiMongoCache;

export function getMongoUri(): string {
  return (process.env.MONGODB_URI || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
}

export function getMongoDbName(): string {
  const explicit = (process.env.MONGODB_DB_NAME || '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .trim();
  if (explicit) return explicit;

  const uri = getMongoUri();
  if (uri) {
    const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]+)/i.exec(uri);
    if (match && match[1]) {
      return decodeURIComponent(match[1]).trim();
    }
  }
  return 'sami_portfolio';
}

function normalizePasscode(val: string): string {
  return val
    .trim()
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());
}

function getEnvPasscode(): string {
  return normalizePasscode(process.env.ADMIN_PASSCODE || '');
}

const SESSION_SECRET =
  (process.env.SESSION_SECRET || '').trim() ||
  (getMongoUri() || getEnvPasscode()
    ? crypto
        .createHash('sha256')
        .update(`sami-session:${getMongoUri()}:${getEnvPasscode()}`)
        .digest('hex')
    : crypto.randomBytes(32).toString('hex'));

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

export async function getDb(forceRetry = false): Promise<Db | null> {
  const uri = getMongoUri();
  if (!uri) {
    cache.lastError = null;
    return null;
  }
  if (cache.db && !forceRetry) return cache.db;
  if (forceRetry) {
    cache.db = null;
    cache.connectPromise = null;
    if (cache.client) {
      try {
        await cache.client.close();
      } catch {
        // Ignore close errors
      }
      cache.client = null;
    }
  }
  if (cache.connectPromise) return cache.connectPromise;

  cache.connectPromise = (async () => {
    try {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 7000,
        connectTimeoutMS: 7000,
        family: 4,
        autoSelectFamily: false,
      });
      await client.connect();
      cache.client = client;

      let db = client.db(getMongoDbName());
      if (!(process.env.MONGODB_DB_NAME || '').trim()) {
        try {
          const count = await db.collection('cases').estimatedDocumentCount();
          if (count === 0) {
            const userMatch = /^mongodb(?:\+srv)?:\/\/([^:/@]+):/i.exec(uri);
            if (userMatch && userMatch[1]) {
              const candidateName = decodeURIComponent(userMatch[1]).trim();
              if (candidateName && candidateName !== db.databaseName) {
                const candidateDb = client.db(candidateName);
                const candidateCount = await candidateDb.collection('cases').estimatedDocumentCount();
                if (candidateCount > 0) {
                  db = candidateDb;
                }
              }
            }
          }
        } catch {
          // Keep resolved db if fallback check fails
        }
      }

      Promise.allSettled([
        db.collection('cases').createIndex({ createdAt: -1 }),
        db.collection('cases').createIndex({ id: 1 }, { unique: true }),
        db.collection('visits').createIndex({ timestamp: -1 }),
      ]).catch(() => {});
      cache.db = db;
      cache.lastError = null;
      return db;
    } catch (err) {
      cache.lastError = classifyMongoError(err, uri);
      cache.connectPromise = null;
      return null;
    }
  })();

  return cache.connectPromise;
}

function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function sendJson(req: Request, res: Response, data: unknown) {
  const jsonStr = JSON.stringify(data);
  if (process.env.VERCEL) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(jsonStr);
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (jsonStr.length > 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    try {
      const compressed = zlib.gzipSync(jsonStr);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
      return;
    } catch {
      // Fallback to plain JSON
    }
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

function sanitizeCaseInput(
  body: unknown,
  existingId?: string
): (Omit<SanitizedCase, 'createdAt'> & { createdAt?: number }) | null {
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

  const watermarkEnabled =
    typeof raw.watermarkEnabled === 'boolean' ? raw.watermarkEnabled : true;
  const watermarkText =
    typeof raw.watermarkText === 'string'
      ? sanitizeString(raw.watermarkText, 80).trim()
      : 'Dr sami ali';
  const watermarkOpacity =
    typeof raw.watermarkOpacity === 'number' && Number.isFinite(raw.watermarkOpacity)
      ? Math.min(0.8, Math.max(0.04, Number(raw.watermarkOpacity.toFixed(2))))
      : 0.16;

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
    watermarkEnabled,
    watermarkText,
    watermarkOpacity,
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
  return cache.inMemoryClaim;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!verifyAdminToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

export function createApiApp(): Express {
  const app = express();
  const jsonParser = express.json({ limit: '50mb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body !== undefined && typeof req.body === 'object') {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  // --- Health & Status ---
  app.get('/api/health', async (_req: Request, res: Response) => {
    const db = await getDb();
    res.json({
      ok: true,
      mongoConfigured: Boolean(getMongoUri()),
      mongoConnected: Boolean(db),
      mongoError: db ? null : cache.lastError,
      database: db ? db.databaseName : null,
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
      mongoError: db ? null : cache.lastError,
      database: db ? db.databaseName : null,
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
    cache.inMemoryClaim = record;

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

  // --- Site Visits Tracking & Hourly Analytics ---
  app.post('/api/visits', async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(202).json({ ok: false });
      return;
    }

    const ua = String(req.headers['user-agent'] || '');
    const device: 'mobile' | 'desktop' = /mobile|iphone|ipad|ipod|android/i.test(ua)
      ? 'mobile'
      : 'desktop';
    const pathVal = sanitizeString(req.body?.path, 120).trim() || '/';

    try {
      await db.collection('visits').insertOne({
        timestamp: Date.now(),
        device,
        path: pathVal,
      });
      res.status(201).json({ ok: true });
    } catch {
      res.status(202).json({ ok: false });
    }
  });

  app.get('/api/admin/visits', requireAdmin, async (req: Request, res: Response) => {
    const db = await getDb();
    if (!db) {
      res.status(503).json({ error: 'MongoDB is not configured or unreachable.' });
      return;
    }

    const requestedTz = typeof req.query.tz === 'string' ? req.query.tz.trim() : '';
    let timeZone = 'Africa/Cairo';
    if (requestedTz) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: requestedTz }).format(new Date());
        timeZone = requestedTz;
      } catch {
        // Fallback to Africa/Cairo if invalid timezone provided
      }
    }

    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const hourFmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hourCycle: 'h23',
    });
    const timeFmt = new Intl.DateTimeFormat('ar-EG', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });

    const formatHourRangeAr = (hour24: number): string => {
      const formatSingle = (h: number) => {
        const mod = ((h % 24) + 24) % 24;
        const period = mod < 12 ? 'ص' : 'م';
        const h12 = mod % 12 === 0 ? 12 : mod % 12;
        return `${h12}:00 ${period}`;
      };
      return `${formatSingle(hour24)} - ${formatSingle(hour24 + 1)}`;
    };

    try {
      const now = Date.now();
      const targetDateKey = dateFmt.format(new Date(now));
      const lookbackMs = 48 * 60 * 60 * 1000;

      const [recentDocs, totalCount] = await Promise.all([
        db
          .collection('visits')
          .find({ timestamp: { $gte: now - lookbackMs } }, { projection: { _id: 0 } })
          .sort({ timestamp: -1 })
          .limit(5000)
          .toArray(),
        db.collection('visits').countDocuments(),
      ]);

      const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        count: 0,
        label: formatHourRangeAr(hour),
      }));

      const recentToday: Array<{
        timestamp: number;
        hour: number;
        hourLabel: string;
        timeFormatted: string;
        device: 'mobile' | 'desktop';
      }> = [];

      let todayCount = 0;
      for (const doc of recentDocs) {
        const ts = typeof doc.timestamp === 'number' ? doc.timestamp : 0;
        if (!ts) continue;
        const d = new Date(ts);
        if (dateFmt.format(d) !== targetDateKey) continue;

        todayCount++;
        const hourNum = Number.parseInt(hourFmt.format(d), 10) % 24;
        if (hourNum >= 0 && hourNum < 24) {
          hourlyCounts[hourNum].count++;
        }

        if (recentToday.length < 150) {
          recentToday.push({
            timestamp: ts,
            hour: hourNum,
            hourLabel: formatHourRangeAr(hourNum),
            timeFormatted: timeFmt.format(d),
            device: doc.device === 'mobile' ? 'mobile' : 'desktop',
          });
        }
      }

      let peakHour: { hour: number; count: number; label: string } | null = null;
      for (const bucket of hourlyCounts) {
        if (bucket.count > 0 && (!peakHour || bucket.count > peakHour.count)) {
          peakHour = bucket;
        }
      }

      res.json({
        dateKey: targetDateKey,
        timeZone,
        todayCount,
        totalCount,
        peakHour,
        hourlyCounts,
        recentToday,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load visit analytics' });
    }
  });

  return app;
}

let vercelApp: Express | null = null;

export default function handler(req: Request, res: Response): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    res.once('finish', done);
    res.once('close', done);

    try {
      if (!vercelApp) {
        vercelApp = createApiApp();
      }

      const rawUrl = req.url || '/';
      const parsed = new URL(rawUrl, 'http://localhost');
      const routeParam = parsed.searchParams.get('__route');
      if (routeParam !== null) {
        parsed.searchParams.delete('__route');
        const qs = parsed.searchParams.toString();
        const cleanRoute = routeParam.replace(/^\/+/, '');
        req.url = `/api/${cleanRoute}${qs ? `?${qs}` : ''}`;
      }

      vercelApp(req, res);
    } catch (err) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Serverless handler error',
          })
        );
      }
      done();
    }
  });
}
