import bcrypt from 'bcrypt';
import { Router } from 'express';
import { z } from 'zod';
import { HttpError, parse, rateLimit } from '../lib/http.js';
import { publicUser, signToken } from '../middleware/auth.js';
import { addGoogleRoutes } from './google.js';

export const BCRYPT_ROUNDS = 11;

const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
// bcrypt only reads the first 72 bytes, so longer passwords are refused.
const password = z
  .string()
  .min(8, 'must be at least 8 characters')
  .refine((p) => Buffer.byteLength(p) <= 72, 'must be at most 72 bytes');

// Unknown keys (such as "role") are stripped: public signup always creates a fan.
const signupSchema = z.object({ email, password, name: z.string().trim().min(1).max(50) });
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

export function authRoutes({ prisma, config, auth, googleVerifier }) {
  const router = Router();
  const limiter = rateLimit({ max: 60, windowMs: 60_000 });
  const dummyHash = bcrypt.hashSync('timing-equaliser', BCRYPT_ROUNDS);
  const session = (user) => ({ token: signToken(user, config.jwtSecret), user: publicUser(user) });

  router.post('/signup', limiter, async (req, res) => {
    const data = parse(signupSchema, req.body);
    const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    try {
      const user = await prisma.user.create({ data: { email: data.email, name: data.name, passwordHash } });
      res.status(201).json(session(user));
    } catch (error) {
      if (error.code === 'P2002') throw new HttpError(409, 'That email is already registered', 'EMAIL_TAKEN');
      throw error;
    }
  });

  router.post('/login', limiter, async (req, res) => {
    const data = parse(loginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    const valid = await bcrypt.compare(data.password, user?.passwordHash ?? dummyHash);
    // Google-only accounts have no hash and can never pass a password check.
    if (!user?.passwordHash || !valid) throw new HttpError(401, 'Incorrect email or password', 'BAD_CREDENTIALS');
    res.json(session(user));
  });

  addGoogleRoutes(router, { prisma, config, verify: googleVerifier, session, limiter });

  router.get('/me', auth.requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

  return router;
}
