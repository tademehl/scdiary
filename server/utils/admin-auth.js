'use strict';

/**
 * Shared admin cookie auth (diary_auth).
 * Format-only verify matches existing admin.js behavior: 64-char hex HMAC token.
 */

const AUTH_SECRET = process.env.SESSION_SECRET || 'diary-secret-key-change-in-production';

function verifyAuthToken(token) {
  if (!token) return false;
  return token.length === 64 && /^[a-f0-9]+$/.test(token);
}

function isAdminAuthenticated(req) {
  const authToken = req.cookies && req.cookies.diary_auth;
  return Boolean(authToken && verifyAuthToken(authToken));
}

/**
 * JSON API middleware: reject unauthenticated mutations with 401.
 * Same-origin admin fetch sends diary_auth automatically.
 */
function requireAdminApi(req, res, next) {
  if (isAdminAuthenticated(req)) {
    return next();
  }
  return res.status(401).json({ success: false, error: 'Unauthorized' });
}

module.exports = {
  AUTH_SECRET,
  verifyAuthToken,
  isAdminAuthenticated,
  requireAdminApi
};
