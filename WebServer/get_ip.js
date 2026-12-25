// Copyright NekrasovLE. All Rights Reserved.
const os = require('os');

const nets = os.networkInterfaces();
const candidates = [];
for (const [name, list] of Object.entries(nets)) {
  if (/vethernet|wsl|vmware|virtualbox|loopback/i.test(name)) continue;
  for (const info of list || []) {
    if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
      candidates.push(info.address);
    }
  }
}

const best =
  candidates.find((ip) => ip.startsWith('192.168.')) ||
  candidates.find((ip) => ip.startsWith('10.')) ||
  candidates[0] ||
  'localhost';

console.log(best);
