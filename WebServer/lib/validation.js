// Copyright NekrasovLE. All Rights Reserved.
// Small input-sanitising helpers for untrusted WebSocket payloads.

function toFiniteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clampInt(value, min, max, fallback) {
  const n = toFiniteNumber(value);
  if (n === null) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampNumber(value, min, max, fallback) {
  const n = toFiniteNumber(value);
  if (n === null) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanString(value, maxLen, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const text = String(value).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!text) return fallback;
  return text.slice(0, maxLen);
}

function cleanToken(value) {
  const text = cleanString(value, 64);
  return /^[A-Za-z0-9_-]{1,64}$/.test(text) ? text : '';
}

// Safe CSS hex color (e.g. #3b82f6). Anything else becomes the fallback.
function cleanHexColor(value, fallback = '#3b82f6') {
  const text = cleanString(value, 9);
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(text) ? text : fallback;
}

// Safe identifier-like value (patterns, shapes, stickers...).
function cleanSlug(value, maxLen, fallback = '') {
  const text = cleanString(value, maxLen);
  return /^[A-Za-z0-9_-]+$/.test(text) ? text : fallback;
}

module.exports = {
  toFiniteNumber,
  clampInt,
  clampNumber,
  cleanString,
  cleanToken,
  cleanHexColor,
  cleanSlug,
};
