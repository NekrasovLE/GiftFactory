// Copyright NekrasovLE. All Rights Reserved.
// Persistence for the daily workshop counters (daily_stats.json).
// Debounces rapid bursts into non-blocking async writes so 500-gift shifts
// never stall the Node.js event loop on Windows disk I/O.

const fs = require('fs');
const path = require('path');

function createStatsStore(statsFile, { debounceMs = 2000 } = {}) {
  const dir = path.dirname(statsFile);
  let pendingStats = null;
  let debounceTimer = null;
  let writing = false;
  let writeAgain = false;

  function serialize(stats) {
    return JSON.stringify(
      {
        dailyTotal: stats.dailyTotal,
        shiftsCompleted: stats.shiftsCompleted,
        lastUpdated: new Date().toISOString(),
      },
      null,
      2
    );
  }

  async function performAsyncWrite() {
    if (writing) {
      writeAgain = true;
      return;
    }
    if (!pendingStats) return;
    const payload = serialize(pendingStats);
    pendingStats = null;
    writing = true;
    try {
      await fs.promises.mkdir(dir, { recursive: true });
      const tmpFile = statsFile + '.tmp';
      await fs.promises.writeFile(tmpFile, payload, 'utf8');
      await fs.promises.rename(tmpFile, statsFile);
    } catch (err) {
      console.warn('[Stats] Could not write daily_stats.json:', err.message);
    } finally {
      writing = false;
      if (writeAgain || pendingStats) {
        writeAgain = false;
        if (pendingStats) {
          performAsyncWrite();
        }
      }
    }
  }

  function load() {
    try {
      if (fs.existsSync(statsFile)) {
        const raw = JSON.parse(fs.readFileSync(statsFile, 'utf8'));
        return {
          dailyTotal: Number(raw.dailyTotal || 0),
          shiftsCompleted: Number(raw.shiftsCompleted || 0),
          lastUpdated: raw.lastUpdated || new Date().toISOString(),
        };
      }
    } catch (err) {
      console.warn('[Stats] Could not read daily_stats.json, starting fresh:', err.message);
    }
    return { dailyTotal: 0, shiftsCompleted: 0, lastUpdated: new Date().toISOString() };
  }

  function save(stats) {
    pendingStats = {
      dailyTotal: stats.dailyTotal,
      shiftsCompleted: stats.shiftsCompleted,
    };
    if (debounceTimer) return;
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      performAsyncWrite();
    }, debounceMs);
    if (debounceTimer.unref) debounceTimer.unref();
  }

  function flushSync(explicitStats = null) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const target = explicitStats || pendingStats;
    pendingStats = null;
    if (!target) return;
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpFile = statsFile + '.tmp';
      fs.writeFileSync(tmpFile, serialize(target), 'utf8');
      fs.renameSync(tmpFile, statsFile);
    } catch (err) {
      console.warn('[Stats] Could not flush daily_stats.json:', err.message);
    }
  }

  return { load, save, flushSync };
}

module.exports = { createStatsStore };
