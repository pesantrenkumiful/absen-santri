import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

// Load Firebase projectId from config (public identifier, not a secret)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    firebaseProjectId = firebaseProjectId || cfg.projectId || '';
  }
} catch (err) {
  console.warn('Could not load firebase-applet-config.json:', err);
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));

// Cached Google public X.509 certificates for Firebase ID token verification (no IAM required)
let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status})`);
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  const certs = (await res.json()) as Record<string, string>;

  cachedCerts = {
    certs,
    expiresAt: now + maxAgeMs,
  };
  return certs;
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  if (!firebaseProjectId) {
    throw new Error('Firebase project ID is not configured on the server.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecodeToBuffer(headerB64).toString('utf-8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    throw new Error('Invalid token header');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signatureValid = verifier.verify(certPem, base64UrlDecodeToBuffer(signatureB64));
  if (!signatureValid) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(base64UrlDecodeToBuffer(payloadB64).toString('utf-8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${firebaseProjectId}`;

  if (payload.aud !== firebaseProjectId) throw new Error('Invalid audience');
  if (payload.iss !== expectedIssuer) throw new Error('Invalid issuer');
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    throw new Error('Token issued in the future');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 60) {
    throw new Error('Invalid auth time');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
  };
}

interface AuthenticatedRequest extends Request {
  firebaseUser?: VerifiedFirebaseUser;
}

// Middleware: Require valid Firebase Authentication ID token
async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Akses ditolak. Silakan login terlebih dahulu untuk menggunakan fitur AI.',
    });
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return res.status(401).json({
      error: 'Token login tidak valid.',
    });
  }

  try {
    const user = await verifyFirebaseIdToken(idToken);
    req.firebaseUser = user;
    next();
  } catch (err) {
    console.warn('Auth verification failed:', err instanceof Error ? err.message : 'invalid token');
    return res.status(401).json({
      error: 'Sesi login tidak valid atau telah kedaluwarsa. Silakan login kembali.',
    });
  }
}

// In-memory sliding-window rate limiter per authenticated UID (and IP guard)
const RATE_WINDOW_MINUTE_MS = 60 * 1000;
const RATE_WINDOW_HOUR_MS = 60 * 60 * 1000;
const MAX_REQ_PER_MINUTE = 10;
const MAX_REQ_PER_HOUR = 60;

const requestLogByKey = new Map<string, number[]>();

// Periodically prune stale entries so memory stays bounded
setInterval(() => {
  const cutoff = Date.now() - RATE_WINDOW_HOUR_MS;
  for (const [key, timestamps] of requestLogByKey.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) {
      requestLogByKey.delete(key);
    } else {
      requestLogByKey.set(key, fresh);
    }
  }
}, 5 * 60 * 1000).unref?.();

function geminiRateLimiter(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const now = Date.now();
  const uid = req.firebaseUser?.uid;
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const key = uid ? `uid:${uid}` : `ip:${ip}`;

  const history = (requestLogByKey.get(key) || []).filter((ts) => ts > now - RATE_WINDOW_HOUR_MS);
  const lastMinuteCount = history.filter((ts) => ts > now - RATE_WINDOW_MINUTE_MS).length;

  if (lastMinuteCount >= MAX_REQ_PER_MINUTE) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({
      error: 'Terlalu banyak permintaan AI dalam 1 menit. Harap tunggu sebentar lalu coba lagi.',
    });
  }

  if (history.length >= MAX_REQ_PER_HOUR) {
    res.setHeader('Retry-After', '600');
    return res.status(429).json({
      error: 'Batas penggunaan AI per jam telah tercapai. Silakan coba lagi nanti.',
    });
  }

  history.push(now);
  requestLogByKey.set(key, history);
  next();
}

// Google Search Console HTML file verification (served verbatim in dev & prod)
app.get('/googleb7d3f7a3137d115c.html', (_req, res) => {
  res.type('text/html').send('google-site-verification: googleb7d3f7a3137d115c.html');
});

// Protected API route for Google Gemini 3.8 Flash proxy (Auth + Rate Limit + Server-only Key)
app.post('/api/gemini', requireFirebaseAuth, geminiRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Format permintaan tidak valid.' });
    }

    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const systemInstruction =
      typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : undefined;

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt tidak boleh kosong.' });
    }
    if (prompt.length > 4000) {
      return res.status(400).json({ error: 'Prompt terlalu panjang (maksimal 4000 karakter).' });
    }
    if (systemInstruction && systemInstruction.length > 1500) {
      return res.status(400).json({ error: 'Instruksi sistem terlalu panjang (maksimal 1500 karakter).' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: 'Layanan AI server belum dikonfigurasi.',
        fallback: true,
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: systemInstruction ? { systemInstruction } : undefined,
    });

    return res.json({ text: response.text });
  } catch (error: any) {
    console.error('Gemini API Error:', error?.message || error);
    return res.status(500).json({ error: 'Gagal memproses permintaan Gemini AI.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, () => {
    console.log(`SIPONDOK Full-Stack Server running at http://localhost:${port}`);
  });
}

startServer();
