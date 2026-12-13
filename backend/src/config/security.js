const PLACEHOLDER_SECRET = /(?:replace|change.?me|placeholder|your.?secret|example|default.?secret|password|development.?secret)/i;
const COMMON_SECRET = /^(?:secret|test|changeme|change-me|jwt-secret|test-secret|dev-secret)$/i;

export function validateJwtSecret(secret, nodeEnv = process.env.NODE_ENV) {
  if (typeof secret !== 'string' || !secret || secret.trim() !== secret || PLACEHOLDER_SECRET.test(secret) || COMMON_SECRET.test(secret)) {
    throw new Error('JWT_SECRET is missing or is a placeholder; configure a private random secret');
  }

  if (nodeEnv === 'production') {
    const entropyShape = new Set(secret).size >= 8;
    if (Buffer.byteLength(secret, 'utf8') < 32 || !entropyShape) {
      throw new Error('Production JWT_SECRET must contain at least 32 bytes and varied characters');
    }
  }

  return true;
}
