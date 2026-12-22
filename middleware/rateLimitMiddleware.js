import { wantsJson } from './authMiddleware.js';

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 10,
  maxKeys = 10000,
  message = 'Too many attempts. Please try again later.',
  viewName = null,
} = {}) {
  const attempts = new Map();

  function cleanup(now) {
    for (const [key, timestamps] of attempts.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        attempts.delete(key);
      } else {
        attempts.set(key, fresh);
      }
    }
  }

  const cleanupTimer = setInterval(() => cleanup(Date.now()), Math.min(windowMs, 5 * 60 * 1000));
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  function middleware(req, res, next) {
    const now = Date.now();
    if (attempts.size > maxKeys) {
      cleanup(now);
      while (attempts.size >= maxKeys) {
        const oldestKey = attempts.keys().next().value;
        if (oldestKey === undefined) break;
        attempts.delete(oldestKey);
      }
    }

    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const existing = (attempts.get(key) || []).filter((ts) => now - ts < windowMs);

    const resetEpochSeconds =
      existing.length > 0 ? Math.ceil((existing[0] + windowMs) / 1000) : Math.ceil((now + windowMs) / 1000);

    res.setHeader('X-RateLimit-Limit', String(maxAttempts));
    res.setHeader('X-RateLimit-Reset', String(resetEpochSeconds));

    if (existing.length >= maxAttempts) {
      const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - existing[0])) / 1000));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSeconds));

      if (wantsJson(req)) {
        return res.status(429).json({ success: false, message });
      }
      if (viewName) {
        return res.status(429).render(viewName, {
          error: message,
          values: {
            email: typeof req.body?.email === 'string' ? req.body.email.trim() : '',
            name: typeof req.body?.name === 'string' ? req.body.name.trim() : '',
          },
        });
      }
      return res.status(429).send(message);
    }

    existing.push(now);
    attempts.set(key, existing);
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxAttempts - existing.length)));
    return next();
  }

  middleware.reset = () => {
    attempts.clear();
  };

  return middleware;
}
