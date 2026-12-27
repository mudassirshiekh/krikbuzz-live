// Google sign-in. A one-time nonce, held both in an HttpOnly SameSite cookie and inside
// the signed ID token, ties the token to this browser and blocks login CSRF and replay.
// Tokens are never logged: library errors can contain the token payload.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { HttpError, parse, rateLimit } from '../lib/http.js';

const COOKIE = 'g_nonce';
const NONCE_TTL_MS = 10 * 60_000;
const schema = z.object({ credential: z.string().min(20).max(4096), password: z.string().min(1).max(200).optional() });

const readCookie = (req, name) =>
  req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([key]) => key === name)?.[1];

export function addGoogleRoutes(router, { prisma, config, verify, session, limiter }) {
  const clientId = verify ? config.googleClientId : undefined;
  const nonces = new Map(); // nonce -> expiry (single instance)
  const cookieOptions = (req) => ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api/auth/google' });

  router.get('/google/config', rateLimit({ max: 60, windowMs: 60_000 }), (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!clientId) return res.json({ enabled: false });

    for (const [value, expiry] of nonces) if (expiry < Date.now() || nonces.size > 10_000) nonces.delete(value);
    const nonce = randomBytes(24).toString('base64url');
    nonces.set(nonce, Date.now() + NONCE_TTL_MS);
    res.cookie(COOKIE, nonce, { ...cookieOptions(req), maxAge: NONCE_TTL_MS });
    res.json({ enabled: true, clientId, nonce });
  });

  async function verifiedClaims(req, credential) {
    let claims;
    try {
      claims = await verify(credential);
    } catch (error) {
      if (/retrieve verification certificates/i.test(error.message)) {
        throw new HttpError(503, 'Google sign-in is temporarily unavailable', 'GOOGLE_UNAVAILABLE');
      }
      throw new HttpError(401, 'Google sign-in could not be verified', 'GOOGLE_INVALID');
    }
    if (!claims?.sub || !claims.email || claims.email_verified !== true) {
      throw new HttpError(401, 'Your Google email address is not verified', 'GOOGLE_UNVERIFIED');
    }
    const nonce = readCookie(req, COOKIE);
    if (!nonce || claims.nonce !== nonce || !(nonces.get(nonce) > Date.now())) {
      throw new HttpError(401, 'Google sign-in expired. Please try again.', 'GOOGLE_NONCE');
    }
    return claims;
  }

  /** An existing email account is linked only after its owner proves the password. */
  async function linkAccount(existing, sub, password) {
    if (existing.role === 'ADMIN') {
      throw new HttpError(403, 'Admin accounts must sign in with a password', 'FORBIDDEN');
    }
    if (existing.googleSub) {
      throw new HttpError(409, 'This email is linked to a different Google account', 'GOOGLE_CONFLICT');
    }
    if (!password) {
      throw new HttpError(409, `An account already exists for ${existing.email}. Enter its password to link Google.`, 'ACCOUNT_EXISTS');
    }
    if (!existing.passwordHash || !(await bcrypt.compare(password, existing.passwordHash))) {
      throw new HttpError(401, 'Incorrect password', 'BAD_CREDENTIALS');
    }
    return prisma.user.update({ where: { id: existing.id }, data: { googleSub: sub } });
  }

  router.post('/google', limiter, async (req, res) => {
    if (!clientId) throw new HttpError(503, 'Google sign-in is not configured', 'GOOGLE_DISABLED');
    const { credential, password } = parse(schema, req.body);
    const claims = await verifiedClaims(req, credential);
    const email = claims.email.trim().toLowerCase();

    let status = 200;
    let user = await prisma.user.findUnique({ where: { googleSub: claims.sub } });
    if (!user) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        user = await linkAccount(existing, claims.sub, password);
      } else {
        const name = String(claims.name || email.split('@')[0]).trim().slice(0, 50) || 'Fan';
        try {
          // role is left to the database default (FAN); token claims cannot set it.
          user = await prisma.user.create({ data: { email, name, googleSub: claims.sub } });
          status = 201;
        } catch (error) {
          if (error.code !== 'P2002') throw error;
          user = await prisma.user.findUnique({ where: { googleSub: claims.sub } });
          if (!user) throw new HttpError(409, 'That email is already registered', 'EMAIL_TAKEN');
        }
      }
    }
    if (user.role === 'ADMIN') throw new HttpError(403, 'Admin accounts must sign in with a password', 'FORBIDDEN');

    nonces.delete(claims.nonce);
    res.clearCookie(COOKIE, cookieOptions(req));
    res.status(status).json(session(user));
  });
}
