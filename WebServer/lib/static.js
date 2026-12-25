// Copyright NekrasovLE. All Rights Reserved.
// Static file handler with path traversal protection and safe byte ranges.

const fs = require('fs');
const path = require('path');
const { MIME_TYPES, PAGE_ROUTES, PUBLIC_DIR } = require('./config');

const resolvedPublicDir = path.resolve(PUBLIC_DIR);

function sendText(res, status, text) {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function parseRange(rangeHeader, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;

  let start;
  let end;
  if (rawStart === '') {
    // Suffix range: last N bytes
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Number(rawEnd);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end < start || start >= size) return null;
  end = Math.min(end, size - 1);
  return { start, end };
}

function serveFile(req, res, safePath, stat, options = {}) {
  const ext = path.extname(safePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isMedia = ext === '.mp4' || ext === '.webm';
  const range = isMedia && req.headers.range ? parseRange(req.headers.range, stat.size) : null;

  if (isMedia && req.headers.range && !range) {
    res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
    res.end();
    return;
  }

  const baseHeaders = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': options.cacheControl || 'no-cache',
  };

  let status = 200;
  const headers = { ...baseHeaders };
  const streamOptions = {};
  if (range) {
    status = 206;
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${stat.size}`;
    headers['Content-Length'] = range.end - range.start + 1;
    streamOptions.start = range.start;
    streamOptions.end = range.end;
  } else {
    headers['Content-Length'] = stat.size;
  }

  res.writeHead(status, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(safePath, streamOptions);
  stream.on('error', () => {
    // File vanished or became unreadable after stat() — never crash the server.
    if (!res.headersSent) {
      sendText(res, 500, '500 Internal Server Error');
    } else {
      res.destroy();
    }
  });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

function handleStaticRequest(req, res) {
  let parsed;
  try {
    parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    sendText(res, 400, '400 Bad Request');
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    sendText(res, 400, '400 Bad Request');
    return;
  }

  if (PAGE_ROUTES[pathname]) pathname = PAGE_ROUTES[pathname];

  const safePath = path.resolve(resolvedPublicDir, pathname.replace(/^\/+/, ''));
  if (safePath !== resolvedPublicDir && !safePath.startsWith(resolvedPublicDir + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      sendText(res, 404, '404 Not Found');
      return;
    }
    serveFile(req, res, safePath, stat);
  });
}

module.exports = { handleStaticRequest };
