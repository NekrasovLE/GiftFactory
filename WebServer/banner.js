// Copyright NekrasovLE. All Rights Reserved.
//
// Русский баннер для Start_GiftFactory.bat.
//
// Файл намеренно вынесен отдельно: сам .bat остаётся чистым ASCII,
// поэтому он не может показать «кракозябры» на компьютере с другой
// кодовой страницей. Node.js всегда выводит UTF-8, а .bat включает
// в консоли код 65001.
//
// Использование: node banner.js [start|install] [port]

const os = require('os');

const MODE = String(process.argv[2] || 'start').toLowerCase();
const PORT = process.argv[3] || process.env.PORT || '8080';

// Тот же выбор адреса, что и в get_ip.js: первый реальный IPv4,
// предпочитая 192.168.*, затем 10.*.
function detectLanIp() {
  const candidates = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vethernet|wsl|vmware|virtualbox|loopback/i.test(name)) continue;
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        candidates.push(info.address);
      }
    }
  }
  return (
    candidates.find((ip) => ip.startsWith('192.168.')) ||
    candidates.find((ip) => ip.startsWith('10.')) ||
    candidates[0] ||
    'localhost'
  );
}

const LINE = '='.repeat(68);

function printStartBanner() {
  const ip = detectLanIp();
  const base = `http://${ip}:${PORT}`;

  console.log(LINE);
  console.log('          ФАБРИКА ПОДАРКОВ ФОТОНА — СЕРВЕР ЗАПУЩЕН!');
  console.log(LINE);
  console.log();
  console.log('  НОУТБУКИ ДЕТЕЙ (открыть в Chrome, F11):');
  console.log(`    ${base}`);
  console.log();
  console.log('  ДОП. ЭКРАН НА ВХОДЕ (Таймер до НГ + Номинации):');
  console.log(`    ${base}/entrance`);
  console.log();
  console.log('  ГЛАВНЫЙ ЭКРАН В КЛАССЕ (Энерго-колба — открывается сам):');
  console.log(`    ${base}/capsule`);
  console.log();
  console.log('  ПУЛЬТ ПРЕПОДАВАТЕЛЯ (ПК или телефон — открывается сам):');
  console.log(`    ${base}/admin`);
  console.log();
  console.log(LINE);
  console.log('  Сейчас автоматически откроются Пульт (/admin) и Колба (/capsule).');
  console.log('  НЕ ЗАКРЫВАЙТЕ это окно во время проведения мастер-класса!');
  console.log(LINE);
  console.log();
}

function printInstallBanner() {
  console.log('[Установка] Первый запуск: ставлю зависимости сервера...');
  console.log('             Это займёт 1–2 минуты, нужен доступ в интернет.');
  console.log();
}

if (MODE === 'install') {
  printInstallBanner();
} else {
  printStartBanner();
}
