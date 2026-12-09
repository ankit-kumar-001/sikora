import { readToken } from '../utils/token.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.replace(/^Bearer\s+/i, '');

  if (!token) {
    return res.status(401).json({ message: 'Authentication required.' });
  }

  try {
    const payload = readToken(token);
    req.userId = String(payload.sub);
    next();
  } catch {
    res.status(401).json({ message: 'Your session is invalid or has expired.' });
  }
}
