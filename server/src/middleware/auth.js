import jwt from 'jsonwebtoken';
import { HttpError } from '../lib/http.js';

export const signToken = (user, secret) =>
  jwt.sign({ sub: user.id }, secret, { algorithm: 'HS256', expiresIn: '12h' });

export const publicUser = ({ id, email, name, role }) => ({ id, email, name, role: role.toLowerCase() });

/** Verifies the bearer token and loads the user, so the role always comes from the database. */
export function authMiddleware(prisma, secret) {
  const requireAuth = async (req, _res, next) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Authentication required', 'UNAUTHENTICATED');
    let payload;
    try {
      payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    } catch {
      throw new HttpError(401, 'Invalid or expired token', 'UNAUTHENTICATED');
    }
    req.user = await prisma.user.findUnique({ where: { id: payload.sub } });
    if (!req.user) throw new HttpError(401, 'Account no longer exists', 'UNAUTHENTICATED');
    next();
  };

  const requireRole = (role) => [
    requireAuth,
    (req, _res, next) => {
      if (req.user.role !== role) throw new HttpError(403, `Requires the ${role.toLowerCase()} role`, 'FORBIDDEN');
      next();
    },
  ];

  return { requireAuth, requireRole };
}
