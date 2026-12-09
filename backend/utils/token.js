import jwt from 'jsonwebtoken';

function secret() {
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required in production.');
  }

  return process.env.JWT_SECRET || 'local-development-secret';
}

export function createToken(user) {
  return jwt.sign(
    { sub: user.id, name: user.name },
    secret(),
    { expiresIn: '7d' },
  );
}

export function readToken(token) {
  return jwt.verify(token, secret());
}
