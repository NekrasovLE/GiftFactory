// Copyright NekrasovLE. All Rights Reserved.
// Automated 15-Laptop Workshop Simulation Test (LOBBY -> PLAYING -> 75% FINAL_STORM -> 100% VICTORY)

const { spawn } = require('child_process');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const os = require('os');

const TEST_PORT = 18089;
const URL_BASE = `ws://127.0.0.1:${TEST_PORT}/ws`;
// Isolated data dir: the simulation must not touch the real daily_stats.json
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-sim15-'));

const NAMES = [
  'Илья', 'Маша', 'Тимур', 'София', 'Артём',
  'Лиза', 'Макс', 'Катя', 'Дима', 'Алиса',
  'Кирилл', 'Вика', 'Егор', 'Полина', 'Рома',
];
const COLORS = ['#ef4444', '#3b82f6', '#a855f7', '#10b981', '#f97316', '#ec4899'];
const PATTERNS = ['stars', 'stripes', 'dots', 'snow', 'zigzag', 'grid'];
const SHAPES = ['cube', 'cylinder', 'hex'];

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function runTest() {
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    env: { ...process.env, PORT: String(TEST_PORT), GF_DATA_DIR: TEST_DATA_DIR },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  // Wait until the server actually accepts upgrades on the test port.
  for (let attempt = 0; attempt < 40; attempt++) {
    await wait(100);
    const ok = await new Promise((resolve) => {
      const probe = new WebSocket(`${URL_BASE}?role=admin`);
      probe.once('open', () => {
        probe.close();
        resolve(true);
      });
      probe.once('error', () => resolve(false));
    });
    if (ok) break;
  }

  let ueMainGifts = 0;
  let ueMainBonusGifts = 0;
  let ueMainCalibrationGifts = 0;
  let sawVirusStealAmount = 0;
  let sawBonusEvent = false;
  let sawStealEvent = false;
  let sawSessionResetOnStart = false;
  let sawStorm = false;
  let sawVirusCleared = false;
  let sawAssistEvent = false;
  let sawTeamShieldHit = false;
  let sawSpecialOrder = false;
  let sawVictory = false;
  let sawOvertime = false;
  let finalState = null;
  let finalNominations = [];

  // Connect UE 5.9 Main Screen client
  const ueMain = new WebSocket(`${URL_BASE}?role=ue_main`);
  ueMain.on('message', (buf) => {
    const msg = JSON.parse(buf.toString());
    if (msg.type === 'GIFT_SPAWNED') {
      if (msg.isCalibration) {
        ueMainCalibrationGifts += 1;
      } else if (msg.gift && msg.gift.playerName === 'Фотон (Бонус)' && msg.gift.isGold) {
        ueMainBonusGifts += 1;
      } else {
        ueMainGifts += 1;
      }
    }
    if (msg.type === 'VIRUS_STEAL') {
      sawVirusStealAmount = Number(msg.amount || 0);
    }
    if (msg.type === 'SESSION_RESET' && msg.reason === 'shift_start') {
      sawSessionResetOnStart = true;
    }
    if (msg.type === 'VIRUS_CLEARED' && (msg.defeatedBy || msg.assistedBy)) {
      sawVirusCleared = true;
    }
    if (msg.type === 'VIRUS_HIT_FX' && msg.blockedByTeamShield) {
      sawTeamShieldHit = true;
    }
    if (msg.state) {
      finalState = msg.state;
      if (msg.state.phase === 'FINAL_STORM') sawStorm = true;
      if (msg.state.specialOrderActive) sawSpecialOrder = true;
      if (msg.state.overtimeActive && msg.state.phase === 'PLAYING') sawOvertime = true;
      if ((msg.state.events || []).some((e) => e.text && (e.text.includes('прикрыл команду Антивирус-щитом!') || e.text.includes('ударил щитом по Вирусу')))) {
        sawAssistEvent = true;
      }
      if ((msg.state.events || []).some((e) => e.text && e.text.includes('Фотон помог команде! +4 подарков к заряду колбы'))) {
        sawBonusEvent = true;
      }
      if ((msg.state.events || []).some((e) => e.text && e.text.includes('Вирус открыл портал и украл 4 подарков заряда!'))) {
        sawStealEvent = true;
      }
    }
    if (msg.type === 'VICTORY_EVENT') {
      sawVictory = true;
      finalNominations = msg.nominations || [];
    }
  });

  // Connect Teacher Admin client
  const admin = new WebSocket(`${URL_BASE}?role=admin`);
  await wait(250);

  // Connect 15 Kid Laptops (first 5 as UE5 -LaptopMode role=player, rest as Web role=laptop)
  const laptops = [];
  for (let i = 0; i < 15; i++) {
    const isUE5 = i < 5;
    const ws = new WebSocket(`${URL_BASE}?role=${isUE5 ? 'player' : 'laptop'}`);
    const pid = `sim_p_${i + 1}`;
    ws.on('open', () => {
      ws.send(
        JSON.stringify({
          type: isUE5 ? 'REGISTER' : 'REGISTER_PLAYER',
          playerId: pid,
          name: NAMES[i],
          wrapColor: COLORS[i % COLORS.length],
          wrapPattern: PATTERNS[i % PATTERNS.length],
          ...(isUE5 ? { client: 'ue5_laptop' } : {}),
        })
      );
    });
    laptops.push({ ws, pid, isUE5 });
  }

  await wait(400);

  // 1. Test LOBBY Calibration Gift (must drop in ue_main with isCalibration:true WITHOUT incrementing sessionCount)
  const dailyBeforeCal = finalState ? finalState.dailyTotal : 0;
  laptops[0].ws.send(
    JSON.stringify({
      type: 'GIFT_COMPLETED',
      playerId: laptops[0].pid,
      boxShape: 'cube',
      ribbonColor: '#F1C40F',
      isGold: false,
      countAdded: 1,
    })
  );
  await wait(200);
  const sessionAfterCal = finalState ? finalState.sessionCount : -1;
  const dailyAfterCal = finalState ? finalState.dailyTotal : -1;

  // 2. Admin sets custom shift duration (15 min), target to 40 gifts, and starts round
  admin.send(JSON.stringify({ type: 'ADMIN_SET_SETTINGS', targetCount: 40, autoTarget: false, durationMinutes: 15 }));
  await wait(100);
  const customDurMin = finalState ? finalState.durationMinutes : 0;
  const customDurSec = finalState ? finalState.durationSeconds : 0;
  admin.send(JSON.stringify({ type: 'ADMIN_START' }));
  await wait(200);

  // 2b. Test ADMIN_ADJUST_CHARGE (+10% = +4 gifts, then -10% = -4 gifts)
  admin.send(JSON.stringify({ type: 'ADMIN_ADJUST_CHARGE', deltaPct: 10 }));
  await wait(150);
  const sessionAfterPlus10 = finalState ? finalState.sessionCount : -1;
  admin.send(JSON.stringify({ type: 'ADMIN_ADJUST_CHARGE', deltaPct: -10 }));
  await wait(150);
  const sessionAfterMinus10 = finalState ? finalState.sessionCount : -1;

  // 3. Trigger 30s Santa Special Order
  admin.send(JSON.stringify({ type: 'ADMIN_SPECIAL_ORDER', durationSeconds: 30 }));
  await wait(100);

  // 4. Simulate 40 gifts across the 15 laptops + ASSIST_NEIGHBOR & VIRUS_FIXED during 75% storm!
  for (let g = 0; g < 40; g++) {
    const p = laptops[g % laptops.length];
    p.ws.send(
      JSON.stringify({
        type: p.isUE5 ? 'GIFT_COMPLETED' : 'SUBMIT_GIFT',
        playerId: p.pid,
        boxShape: SHAPES[g % SHAPES.length],
        innerToy: 'foton_mini',
        ribbonColor: '#fde047',
        sticker: 'snow',
        isGold: g % 4 === 0,
        combo: (g % 5) + 1,
        assemblyMs: 3200 + (g % 7) * 450,
      })
    );
    if (g === 31) {
      // Test ASSIST_NEIGHBOR deals shield damage (never solo-instakills!)
      laptops[1].ws.send(JSON.stringify({ type: 'ASSIST_NEIGHBOR', playerId: laptops[1].pid }));
    }
    if (g === 33) {
      // 15 laptops online => requiredContributors = 8, maxHp = 210 (15 * 14); send 5 volleys of damage 3 from all 15 laptops (225 >= 210)!
      for (let volley = 0; volley < 5; volley++) {
        for (let k = 0; k < 15; k++) {
          laptops[k].ws.send(JSON.stringify({ type: 'VIRUS_HIT', playerId: laptops[k].pid, damage: 3 }));
        }
      }
    }
    if (g === 35) {
      p.ws.send(JSON.stringify({ type: 'VIRUS_FIXED', playerId: p.pid }));
    }
    await wait(15);
  }

  await wait(300);

  // 5. Test +2 min Overtime after VICTORY
  admin.send(JSON.stringify({ type: 'ADMIN_OVERTIME', addedSeconds: 120 }));
  await wait(200);

  // Close sockets and kill test server
  ueMain.close();
  admin.close();
  laptops.forEach((l) => l.ws.close());
  srv.kill();
  try {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  } catch {
    // temp dir cleanup is best-effort
  }

  const ue5Count = finalState ? finalState.leaderboard.filter((p) => p.clientType === 'UE5').length : 0;
  const totalAssists = finalState ? finalState.assists : 0;

  console.log(`[SIM-15] Calibration gifts to UE5 Main: ${ueMainCalibrationGifts} (sessionCount=${sessionAfterCal}, dailyDelta=${dailyAfterCal - dailyBeforeCal})`);
  console.log(`[SIM-15] Custom durationMinutes=15: ${customDurMin} min (${customDurSec}s)`);
  console.log(`[SIM-15] ADMIN_ADJUST_CHARGE +10%/-10%: after+10=${sessionAfterPlus10}, after-10=${sessionAfterMinus10}, bonusGifts=${ueMainBonusGifts}, virusSteal=${sawVirusStealAmount}, events=(+${sawBonusEvent}/-${sawStealEvent})`);
  console.log(`[SIM-15] SESSION_RESET on ADMIN_START: ${sawSessionResetOnStart}`);
  console.log(`[SIM-15] UE5 Main received shift gifts: ${ueMainGifts}`);
  console.log(`[SIM-15] UE5 clients tracked: ${ue5Count}/5`);
  console.log(`[SIM-15] Saw 75% FINAL_STORM phase: ${sawStorm}`);
  console.log(`[SIM-15] Team defeated storm virus: ${sawVirusCleared} (assistEvent=${sawAssistEvent}, assists=${totalAssists}, shieldBlocked=${sawTeamShieldHit})`);
  console.log(`[SIM-15] Saw Special Order (30s): ${sawSpecialOrder}`);
  console.log(`[SIM-15] Saw 100% VICTORY event: ${sawVictory}`);
  console.log(`[SIM-15] Saw +2m OVERTIME after victory: ${sawOvertime}`);
  console.log(`[SIM-15] Nominations (${finalNominations.length}):`, finalNominations.map((n) => `${n.title}: ${n.playerName}`).join(' | '));

  if (
    ueMainCalibrationGifts !== 1 ||
    sessionAfterCal !== 0 ||
    dailyAfterCal !== dailyBeforeCal ||
    customDurMin !== 15 ||
    customDurSec !== 900 ||
    sessionAfterPlus10 !== 4 ||
    sessionAfterMinus10 !== 0 ||
    ueMainBonusGifts !== 1 ||
    sawVirusStealAmount !== 4 ||
    !sawBonusEvent ||
    !sawStealEvent ||
    !sawSessionResetOnStart ||
    ueMainGifts !== 40 ||
    ue5Count !== 5 ||
    !sawStorm ||
    !sawVirusCleared ||
    !sawAssistEvent ||
    totalAssists < 1 ||
    !sawSpecialOrder ||
    !sawVictory ||
    !sawOvertime ||
    finalNominations.length < 3
  ) {
    console.error('[SIM-15] FAILED assertions!');
    process.exit(1);
  }
  console.log('[SIM-15] ALL CHECKS PASSED!');
  process.exit(0);
}

runTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
