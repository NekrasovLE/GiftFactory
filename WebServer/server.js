// Copyright NekrasovLE. All Rights Reserved.
// Local HTTP + WebSocket Coordinator Server for Foton Gift Factory.
// Entry point: wires HTTP static/api handling and WebSocket transport to lib/room.

const http = require('http');
const dgram = require('dgram');
const os = require('os');
const path = require('path');
const { URL } = require('url');
const { WebSocketServer } = require('ws');

const { PORT, DATA_DIR, STATS_FILE } = require('./lib/config');
const { createStatsStore } = require('./lib/stats');
const { createLogger } = require('./lib/logger');
const { createRoom } = require('./lib/room');
const { handleStaticRequest } = require('./lib/static');

const DISCOVERY_PORT = 41234;
const ADMIN_PIN = process.env.GF_ADMIN_PIN
  ? String(process.env.GF_ADMIN_PIN).trim()
  : String(1000 + Math.floor(Math.random() * 9000));

function isLoopback(req) {
  const addr = (req && req.socket && req.socket.remoteAddress) || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function buildLaptopLauncherBat(fallbackUrl) {
  const lines = [
    '@echo off',
    'setlocal EnableExtensions EnableDelayedExpansion',
    'title Gift Factory - Student Launcher',
    '',
    `set "FALLBACK_URL=${fallbackUrl}"`,
    'set "TARGET_URL="',
    '',
    'for /f "usebackq delims=" %%U in (`powershell -NoProfile -ExecutionPolicy Bypass -Command "$u=$null; try { $c=New-Object System.Net.Sockets.UdpClient; $c.EnableBroadcast=$true; $c.Client.ReceiveTimeout=1200; $b=[Text.Encoding]::ASCII.GetBytes(\'GF_DISCOVER\'); [void]$c.Send($b,$b.Length,\'255.255.255.255\',41234); $ep=New-Object System.Net.IPEndPoint([System.Net.IPAddress]::Any,0); $r=$c.Receive([ref]$ep); $s=[Text.Encoding]::ASCII.GetString($r); if($s.StartsWith(\'GF_SERVER|\')){ $u=$s.Substring(10).Trim() }; $c.Close() } catch {}; if($u){ Write-Output $u }"`) do set "TARGET_URL=%%U"',
    '',
    'if not defined TARGET_URL if exist "%~dp0server_ip.txt" (',
    '  set /p SAVED_IP=<"%~dp0server_ip.txt"',
    '  if defined SAVED_IP (',
    '    if /i "!SAVED_IP:~0,4!"=="http" (set "TARGET_URL=!SAVED_IP!") else (set "TARGET_URL=http://!SAVED_IP!:' + PORT + '")',
    '  )',
    ')',
    '',
    'if not defined TARGET_URL set "TARGET_URL=%FALLBACK_URL%"',
    '',
    'set "BROWSER="',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined BROWSER if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined BROWSER if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined BROWSER if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined BROWSER if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe"',
    '',
    'if defined BROWSER (',
    '  start "" "%BROWSER%" --app=%TARGET_URL% --start-fullscreen',
    ') else (',
    '  start "" "%TARGET_URL%"',
    ')',
    'exit /b 0',
    '',
  ];
  return lines.join('\r\n');
}

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const realIps = [];
  const allIps = [];
  const virtualRe = /vethernet|wsl|vmware|virtualbox|hyper-v|docker|loopback/i;
  for (const name of Object.keys(nets)) {
    const isVirtual = virtualRe.test(name);
    for (const net of nets[name] || []) {
      const isIPv4 = net.family === 'IPv4' || net.family === 4;
      if (isIPv4 && !net.internal && !net.address.startsWith('169.254.')) {
        allIps.push(net.address);
        if (!isVirtual) realIps.push(net.address);
      }
    }
  }
  const ips = realIps.length > 0 ? realIps : allIps;
  // Prefer typical private LAN subnets first (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
  const scoreIp = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    return 3;
  };
  ips.sort((a, b) => scoreIp(a) - scoreIp(b));
  return ips.length > 0 ? ips : ['127.0.0.1'];
}

const LOGS_DIR = process.env.GF_LOGS_DIR
  ? path.resolve(process.env.GF_LOGS_DIR)
  : path.join(DATA_DIR, '..', 'logs');
const logger = createLogger({
  logsDir: LOGS_DIR,
  enabled: process.env.GF_DISABLE_LOGS !== '1',
});
const statsStore = createStatsStore(STATS_FILE);
const room = createRoom({ stats: statsStore, adminPin: ADMIN_PIN, logger });

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }

  if (pathname === '/api/info') {
    const lanIps = getLanAddresses();
    const ip = lanIps[0] || '127.0.0.1';
    const baseUrl = `http://${ip}:${PORT}`;
    const payload = {
      ip,
      port: PORT,
      lanIps,
      laptopUrl: baseUrl,
      capsuleUrl: `${baseUrl}/capsule`,
      entranceUrl: `${baseUrl}/entrance`,
      adminUrl: `${baseUrl}/admin`,
      state: room.buildPublicState(),
    };
    if (isLoopback(req)) {
      payload.adminPin = ADMIN_PIN;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(payload));
    return;
  }

  if (pathname === '/api/laptop-launcher.bat') {
    const lanIps = getLanAddresses();
    const ip = lanIps[0] || '127.0.0.1';
    const fallbackUrl = `http://${ip}:${PORT}`;
    const batBody = buildLaptopLauncherBat(fallbackUrl);
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="Play_GiftFactory.bat"',
      'Cache-Control': 'no-store',
    });
    res.end(batBody, 'ascii');
    return;
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204, { 'Cache-Control': 'public, max-age=86400' });
    res.end();
    return;
  }

  handleStaticRequest(req, res);
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  // Sockets must never crash the server on protocol errors.
  ws.on('error', (err) => {
    logger.warn('WS', 'Socket error', { role: ws.role, error: err && err.message });
  });

  let role = 'laptop';
  let pin = '';
  try {
    const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    role = parsed.searchParams.get('role') || 'laptop';
    pin = (parsed.searchParams.get('pin') || '').trim();
  } catch {
    // keep default role
  }

  room.addClient(ws, role, { isLocal: isLoopback(req), pin });
  logger.info('WS', 'Client connected', { role: ws.role, clients: wss.clients.size });

  ws.on('message', (rawBuf) => {
    let msg;
    try {
      msg = JSON.parse(rawBuf.toString('utf8'));
    } catch {
      return;
    }
    try {
      room.handleMessage(ws, msg);
    } catch (err) {
      logger.error('WS', 'Message handler failed', { role: ws.role, error: err && err.message ? err.message : String(err) });
      console.error('[WS] Message handler failed:', err && err.message ? err.message : err);
    }
  });

  ws.on('close', () => {
    room.removeClient(ws);
    logger.info('WS', 'Client disconnected', { role: ws.role, clients: wss.clients.size });
  });
});

// 1-second shift timer & 30s Santa Special Order countdown
setInterval(() => {
  room.tick();
}, 1000).unref();

// Lightweight 30-second server health heartbeat + event-loop lag probe
let lastLagProbe = Date.now();
setInterval(() => {
  const now = Date.now();
  const expected = lastLagProbe + 30000;
  const lagMs = Math.max(0, now - expected);
  lastLagProbe = now;
  const mem = process.memoryUsage();
  const metrics = room.getMetrics();
  const payload = {
    lagMs,
    rssMb: Math.round((mem.rss / 1048576) * 10) / 10,
    heapMb: Math.round((mem.heapUsed / 1048576) * 10) / 10,
    ...metrics,
  };
  if (lagMs > 150) {
    logger.warn('HEALTH', 'High event-loop lag detected', payload);
  } else {
    logger.info('HEALTH', 'Heartbeat', payload);
  }
}, 30000).unref();

function gracefulShutdown(signal) {
  logger.info('SERVER', 'Shutting down', { signal });
  if (typeof statsStore.flushSync === 'function') statsStore.flushSync();
  logger.close();
  process.exit(0);
}
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[ERROR] Порт ${PORT} уже занят. Закройте другой запущенный сервер Gift Factory и повторите попытку.`);
    process.exit(1);
  }
  throw err;
});

// UDP LAN auto-discovery responder for Play_GiftFactory.bat
try {
  const discoverySocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  discoverySocket.on('error', () => {});
  discoverySocket.on('message', (msg, rinfo) => {
    try {
      const text = msg.toString('ascii').trim();
      if (text === 'GF_DISCOVER') {
        const ip = getLanAddresses()[0] || '127.0.0.1';
        const reply = Buffer.from(`GF_SERVER|http://${ip}:${PORT}`, 'ascii');
        discoverySocket.send(reply, rinfo.port, rinfo.address, () => {});
      }
    } catch {
      // Ignore malformed packets
    }
  });
  discoverySocket.bind(DISCOVERY_PORT, '0.0.0.0', () => {
    discoverySocket.unref();
  });
} catch {
  // Discovery is optional — fallback URL / server_ip.txt still work
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanAddresses();
  const primary = ips[0] || '127.0.0.1';
  const base = `http://${primary}:${PORT}`;
  const line = '='.repeat(64);
  console.log(line);
  console.log('        ФАБРИКА ПОДАРКОВ ФОТОНА — СЕРВЕР ЗАПУЩЕН!');
  console.log(line);
  console.log(`  PIN для входа в /admin с телефона/LAN: ${ADMIN_PIN}`);
  console.log('-'.repeat(64));
  console.log(`  Ноутбуки детей:        ${base}`);
  console.log(`  Главный экран (Колба): ${base}/capsule`);
  console.log(`  Пульт преподавателя:   ${base}/admin`);
  console.log(`  Экран на входе:        ${base}/entrance`);
  if (ips.length > 1) {
    console.log(`  Запасные LAN IP:       ${ips.slice(1).join(', ')}`);
  }
  console.log(line);
  console.log(`  Логи: ${logger.getLogFile()}`);
  console.log('  НЕ ЗАКРЫВАЙТЕ это окно во время проведения мастер-класса!');
  console.log(line);
  logger.info('SERVER', 'Server started', { port: PORT, primaryIp: primary, allIps: ips });
});
