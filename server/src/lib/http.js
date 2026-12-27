export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `${issue.path.join('.') || 'body'}: ${issue.message}`, 'INVALID_INPUT');
  }
  return result.data;
}

/** In-memory sliding window limiter (single instance). */
export function rateLimit({ max, windowMs, key = (req) => req.ip }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, times] of hits) if (times.at(-1) <= cutoff) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const now = Date.now();
    const id = key(req);
    const recent = (hits.get(id) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= max) {
      res.set('Retry-After', String(Math.ceil((recent[0] + windowMs - now) / 1000)));
      return next(new HttpError(429, 'Too many requests, please slow down', 'RATE_LIMITED'));
    }
    recent.push(now);
    hits.set(id, recent);
    next();
  };
}
