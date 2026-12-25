// Copyright NekrasovLE. All Rights Reserved.
// Lightweight non-blocking session logger writing to WebServer/logs/session-YYYY-MM-DD.log.

const fs = require('fs');
const path = require('path');

function pad2(n) {
  return String(n).padStart(2, '0');
}

function pad3(n) {
  return String(n).padStart(3, '0');
}

function formatDate(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatTime(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`;
}

function createLogger({ logsDir, enabled = true } = {}) {
  let stream = null;
  let currentDate = '';
  let closed = false;

  function ensureStream(now) {
    if (!enabled || closed || !logsDir) return null;
    const dateKey = formatDate(now);
    if (stream && currentDate === dateKey) return stream;
    if (stream) {
      try {
        stream.end();
      } catch {
        // ignore
      }
      stream = null;
    }
    try {
      if (!fs.existsSync(logsDir)) {
        fs.mkdirSync(logsDir, { recursive: true });
      }
      const logFile = path.join(logsDir, `session-${dateKey}.log`);
      stream = fs.createWriteStream(logFile, { flags: 'a', encoding: 'utf8' });
      stream.on('error', () => {
        // Logging must never crash the workshop server.
        stream = null;
      });
      currentDate = dateKey;
      return stream;
    } catch {
      return null;
    }
  }

  function write(level, tag, message, data) {
    if (!enabled || closed) return;
    const now = new Date();
    const s = ensureStream(now);
    if (!s) return;
    let suffix = '';
    if (data !== undefined && data !== null) {
      try {
        suffix = ' ' + JSON.stringify(data);
      } catch {
        suffix = '';
      }
    }
    const line = `[${formatTime(now)}] [${level}] [${tag}] ${String(message)}${suffix}\n`;
    try {
      s.write(line);
    } catch {
      // ignore single write failures
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    if (stream) {
      try {
        stream.end();
      } catch {
        // ignore
      }
      stream = null;
    }
  }

  return {
    info: (tag, message, data) => write('INFO', tag, message, data),
    warn: (tag, message, data) => write('WARN', tag, message, data),
    error: (tag, message, data) => write('ERROR', tag, message, data),
    close,
    getLogFile: () => (logsDir ? path.join(logsDir, `session-${formatDate(new Date())}.log`) : null),
  };
}

module.exports = { createLogger };
