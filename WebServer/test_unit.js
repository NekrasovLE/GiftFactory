// Copyright NekrasovLE. All Rights Reserved.
// Fast unit checks for room logic: role enforcement and input validation.

const assert = require('assert');
const { createRoom } = require('./lib/room');

function makeStats(initial = {}) {
  const data = { dailyTotal: 0, shiftsCompleted: 0, ...initial };
  return {
    data,
    load: () => ({ ...data }),
    save: (s) => {
      data.dailyTotal = s.dailyTotal;
      data.shiftsCompleted = s.shiftsCompleted;
    },
  };
}

function makeWs(role) {
  return {
    role,
    readyState: 1,
    playerId: null,
    sent: [],
    send(raw) {
      this.sent.push(JSON.parse(raw));
    },
  };
}

function stateFrom(ws) {
  const msgs = ws.sent.filter((m) => m.type === 'STATE_SYNC' || m.type === 'WELCOME');
  return msgs[msgs.length - 1].state;
}

function register(room, ws, id, name = 'Тест') {
  room.handleMessage(ws, { type: 'REGISTER', playerId: id, name, wrapColor: '#fff', wrapPattern: 'stars' });
}

function tests() {
  // 1. Non-admin clients cannot issue admin commands
  {
    const stats = makeStats();
    const room = createRoom({ stats });
    const laptop = makeWs('laptop');
    room.addClient(laptop, 'laptop');
    register(room, laptop, 'kid_1');
    room.handleMessage(laptop, { type: 'ADMIN_START', durationMinutes: 5 });
    room.handleMessage(laptop, { type: 'ADMIN_TRIGGER_VICTORY' });
    room.handleMessage(laptop, { type: 'ADMIN_RESET_DAILY' });
    const s = stateFrom(laptop);
    assert.strictEqual(s.phase, 'LOBBY', 'laptop must not start the shift');
    assert.strictEqual(s.shiftsCompleted, 0, 'laptop must not issue admin reset');
  }

  // 2. Admin commands work from role=admin
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    room.addClient(admin, 'admin');
    room.handleMessage(admin, { type: 'ADMIN_START', durationMinutes: 5 });
    assert.strictEqual(stateFrom(admin).phase, 'PLAYING');
    assert.strictEqual(stateFrom(admin).durationMinutes, 5);
  }

  // 3. Gift countAdded is clamped to 1..2 and cannot go negative
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kid = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kid, 'laptop');
    register(room, kid, 'kid_2');
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 500, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });

    room.handleMessage(kid, { type: 'GIFT_COMPLETED', countAdded: 9999, isGold: false });
    assert.strictEqual(stateFrom(admin).sessionCount, 2, 'huge countAdded must be clamped to 2');

    room.handleMessage(kid, { type: 'GIFT_COMPLETED', countAdded: -50, isGold: false });
    assert.strictEqual(stateFrom(admin).sessionCount, 3, 'negative countAdded must add 1, not subtract');

    room.handleMessage(kid, { type: 'GIFT_COMPLETED', countAdded: 1, isGold: false });
    assert.strictEqual(stateFrom(admin).sessionCount, 4);
  }

  // 4. Player cannot act without registering / as another player id
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kidA = makeWs('laptop');
    const kidB = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kidA, 'laptop');
    room.addClient(kidB, 'laptop');
    register(room, kidA, 'kid_a', 'Аня');
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 500, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    // kidB is not registered but knows kid_a's player id
    room.handleMessage(kidB, { type: 'GIFT_COMPLETED', playerId: 'kid_a', countAdded: 2 });
    assert.strictEqual(stateFrom(admin).sessionCount, 0, 'unregistered socket must be ignored');
  }

  // 5. VIRUS_HIT damage is clamped; manual boss grants 0 bonus so teachers can pace the shift
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kid = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kid, 'laptop');
    register(room, kid, 'kid_3');
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 40, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    room.handleMessage(admin, { type: 'ADMIN_TRIGGER_VIRUS' });
    // 1 active laptop => maxHp = 14; 4 clamped hits (12 dmg) leave 2 HP, 5th hit defeats
    assert.strictEqual(stateFrom(admin).virusAttack.maxHp, 14, 'Phase 1 maxHp must be laptops * 14');
    for (let i = 0; i < 4; i++) {
      room.handleMessage(kid, { type: 'VIRUS_HIT', damage: 999 });
    }
    assert.strictEqual(stateFrom(admin).virusAttack.active, true, 'boss still has 2 HP after 4 clamped hits');
    room.handleMessage(kid, { type: 'VIRUS_HIT', damage: 999 });
    const s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, false, 'boss must be defeated');
    assert.strictEqual(s.phase, 'PLAYING');
    assert.strictEqual(s.sessionCount, 0, 'manual boss must grant 0 bonus');
  }

  // 6. VIRUS_CLEARED killing the 75% story boss returns PLAYING and grants +5% story bonus
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kid = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kid, 'laptop');
    register(room, kid, 'kid_4');
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 40, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    for (let i = 0; i < 30; i++) room.handleMessage(kid, { type: 'GIFT_COMPLETED', countAdded: 1 });
    assert.strictEqual(stateFrom(admin).phase, 'FINAL_STORM');
    // boss hp is 14 (one laptop * 14) => seven VIRUS_CLEARED (-2 each) defeat it
    for (let i = 0; i < 7; i++) {
      room.handleMessage(kid, { type: 'VIRUS_CLEARED' });
    }
    const s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, false);
    assert.strictEqual(s.phase, 'PLAYING', 'phase must return to PLAYING after boss defeat');
    assert.strictEqual(s.sessionCount, 32, '30 gifts + 2 (+5% of 40) story boss bonus');
  }

  // 7. Stats are persisted only into the injected store
  {
    const stats = makeStats();
    const room = createRoom({ stats });
    const admin = makeWs('admin');
    const kid = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kid, 'laptop');
    register(room, kid, 'kid_5');
    room.handleMessage(admin, { type: 'ADMIN_TRIGGER_VICTORY' });
    assert.strictEqual(stats.data.shiftsCompleted, 1);
    room.handleMessage(admin, { type: 'ADMIN_RESET_DAILY' });
    assert.strictEqual(stats.data.dailyTotal, 0);
    assert.strictEqual(stats.data.shiftsCompleted, 0);
  }

  // 8. Invalid/unknown roles are isolated from admin commands
  {
    const room = createRoom({ stats: makeStats() });
    const bogus = makeWs('admin ');
    room.addClient(bogus, 'admin ');
    room.handleMessage(bogus, { type: 'ADMIN_TRIGGER_VICTORY' });
    assert.strictEqual(stateFrom(bogus).phase, 'LOBBY');
  }

  // 9. Mandatory Teamwork Shield: single laptop cannot solo-kill boss when 4 laptops are online
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kids = [0, 1, 2, 3].map(() => makeWs('laptop'));
    room.addClient(admin, 'admin');
    kids.forEach((ws, i) => {
      room.addClient(ws, 'laptop');
      register(room, ws, `team_${i}`, `Kid${i}`);
    });
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 100, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    room.handleMessage(admin, { type: 'ADMIN_TRIGGER_VIRUS' });
    // 4 active laptops => requiredContributors = 2, maxHp = 56
    assert.strictEqual(stateFrom(admin).virusAttack.requiredContributors, 2);
    assert.strictEqual(stateFrom(admin).virusAttack.maxHp, 56);

    // kid 0 spams enough damage to wipe HP solo — boss MUST stay alive at 1 HP!
    for (let i = 0; i < 25; i++) {
      room.handleMessage(kids[0], { type: 'VIRUS_HIT', damage: 5 });
    }
    let s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, true, 'single player must NOT defeat boss solo');
    assert.strictEqual(s.virusAttack.hp, 1, 'HP must lock at 1 until team participates');
    assert.strictEqual(s.virusAttack.contributorsCount, 1);
    assert.strictEqual(s.virusAttack.teamReady, false);

    // 2nd distinct laptop joins in -> shield breaks -> boss defeated!
    room.handleMessage(kids[1], { type: 'VIRUS_HIT', damage: 1 });
    s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, false, 'boss must fall once teamwork requirement is met');
    assert.strictEqual(s.phase, 'PLAYING');
  }

  // 10. Overdrive 2-phase boss progression: 45% Phase 1 (+5%) & 80% Phase 2 Mega-Boss (maxHp = laptops * 18, assist -3 HP, +5%)
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kids = [0, 1, 2, 3].map(() => makeWs('laptop'));
    room.addClient(admin, 'admin');
    kids.forEach((ws, i) => {
      room.addClient(ws, 'laptop');
      register(room, ws, `od_${i}`, `Pro${i}`);
    });
    room.handleMessage(admin, { type: 'ADMIN_SET_GLOBAL_DIFFICULTY', difficulty: 'overdrive', overrideAll: true });
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 100, autoTarget: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });

    // Reach 45% -> Phase 1 boss triggers
    for (let i = 0; i < 45; i++) {
      room.handleMessage(kids[i % kids.length], { type: 'GIFT_COMPLETED', countAdded: 1 });
    }
    let s = stateFrom(admin);
    assert.strictEqual(s.phase, 'FINAL_STORM');
    assert.strictEqual(s.virusAttack.bossPhase, 1, 'overdrive must trigger Phase 1 at 45%');
    assert.strictEqual(s.virusAttack.maxHp, 56, 'Phase 1 maxHp must be laptops * 14');

    // Defeat Phase 1 with 4 players (maxHp = 56; 19 hits * 3 = 57 HP) -> +5% story bonus (45 + 5 = 50)
    for (let i = 0; i < 19; i++) {
      room.handleMessage(kids[i % kids.length], { type: 'VIRUS_HIT', damage: 5 });
    }
    s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, false);
    assert.strictEqual(s.sessionCount, 50, 'Phase 1 overdrive story boss bonus must be +5%');

    // Reach 80% -> Phase 2 Mega-Boss triggers with maxHp = 4 * 12 = 48
    for (let i = 0; i < 30; i++) {
      room.handleMessage(kids[i % kids.length], { type: 'GIFT_COMPLETED', countAdded: 1 });
    }
    s = stateFrom(admin);
    assert.strictEqual(s.phase, 'FINAL_STORM');
    assert.strictEqual(s.virusAttack.bossPhase, 2, 'overdrive must trigger Phase 2 at 80%');
    assert.strictEqual(s.virusAttack.maxHp, 48, 'Phase 2 maxHp must be laptops * 12');

    // ASSIST_NEIGHBOR must NOT solo-instakill Phase 2 Mega-Boss (deals -3 HP)
    room.handleMessage(kids[0], { type: 'ASSIST_NEIGHBOR' });
    s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, true, 'ASSIST_NEIGHBOR must not insta-kill boss');
    assert.strictEqual(s.virusAttack.hp, 45, 'ASSIST_NEIGHBOR must deal 3 damage');

    // Team finishes Phase 2 (15 hits * 3 = 45) -> +5% story bonus (80 + 5 = 85)
    for (let i = 0; i < 15; i++) {
      room.handleMessage(kids[i % kids.length], { type: 'VIRUS_HIT', damage: 3 });
    }
    s = stateFrom(admin);
    assert.strictEqual(s.virusAttack.active, false, 'team must defeat Phase 2 Mega-Boss');
    assert.strictEqual(s.sessionCount, 85, 'Phase 2 story boss bonus must be +5%');
  }

  // 11. Progress caps at 99% until target met, ADMIN_OVERTIME mid-shift keeps auto-victory, autoTarget calibrated formula
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kids = [0, 1, 2, 3].map(() => makeWs('laptop'));
    room.addClient(admin, 'admin');
    kids.forEach((ws, i) => {
      room.addClient(ws, 'laptop');
      register(room, ws, `on_${i}`, `Kid${i}`);
    });
    // 4 online * 10 min * 3.8 (middle) = 152 -> rounded to 5 = 150
    assert.strictEqual(stateFrom(admin).targetCount, 150, '4 online middle 10m autoTarget must be 150');
    // disconnect 2 => 2 online * 10 min * 3.8 = 76 -> rounded to 5 = 75
    room.removeClient(kids[2]);
    room.removeClient(kids[3]);
    assert.strictEqual(stateFrom(admin).targetCount, 75, 'autoTarget must ignore offline registered players');

    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 200, autoTarget: false, virusEnabled: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    // Adding +2 min during PLAYING must NOT block automatic 100% victory!
    room.handleMessage(admin, { type: 'ADMIN_OVERTIME', addedSeconds: 120 });
    assert.strictEqual(stateFrom(admin).overtimeActive, false, 'mid-shift +2m must not set post-victory overtime flag');

    for (let i = 0; i < 199; i++) {
      room.handleMessage(kids[0], { type: 'GIFT_COMPLETED', countAdded: 1 });
    }
    let s = stateFrom(admin);
    assert.strictEqual(s.sessionCount, 199);
    assert.strictEqual(s.progressPct, 99, '199/200 must display 99%, never false 100%');
    assert.strictEqual(s.phase, 'PLAYING');

    room.handleMessage(kids[0], { type: 'GIFT_COMPLETED', countAdded: 1 });
    s = stateFrom(admin);
    assert.strictEqual(s.progressPct, 100);
    assert.strictEqual(s.phase, 'VICTORY', 'reaching targetCount before timer must trigger VICTORY even after mid-shift +2m');
  }

  // 12. AI Balance Director (overclock & boost), Team Mini-Challenge (+8% bonus), and VICTORY_EVENT.state
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kids = [0, 1, 2, 3].map(() => makeWs('laptop'));
    room.addClient(admin, 'admin');
    kids.forEach((ws, i) => {
      room.addClient(ws, 'laptop');
      register(room, ws, `dir_${i}`, `Dir${i}`);
    });
    room.handleMessage(admin, {
      type: 'ADMIN_SET_SETTINGS',
      targetCount: 100,
      autoTarget: false,
      durationMinutes: 10,
      autoBalance: true,
      virusEnabled: true,
    });
    room.handleMessage(admin, { type: 'ADMIN_START' });

    // Ahead of pace -> overclock + auto boss
    for (let i = 0; i < 40; i++) room.handleMessage(kids[i % 4], { type: 'GIFT_COMPLETED', countAdded: 1 });
    for (let t = 0; t < 26; t++) room.tick();
    let s = stateFrom(admin);
    assert.strictEqual(s.director.mode, 'overclock', 'far ahead of timer must trigger overclock');
    assert.ok(s.director.intensity >= 1.25, 'overclock intensity must be >= 1.25');
    assert.strictEqual(s.virusAttack.active, true, 'overclock >= +28% must auto-trigger a heat boss');

    // Behind pace -> boost + auto golden special order
    room.handleMessage(admin, { type: 'ADMIN_RESET_SESSION', kickPlayers: false });
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 100, autoTarget: false, durationMinutes: 10, autoBalance: true });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    for (let i = 0; i < 2; i++) room.handleMessage(kids[i], { type: 'GIFT_COMPLETED', countAdded: 1 });
    let challengeSeen = null;
    let boostOrderSeen = false;
    for (let t = 0; t < 180; t++) {
      room.tick();
      const cur = stateFrom(admin);
      if (cur.specialOrderActive) boostOrderSeen = true;
      if (cur.teamChallenge && cur.teamChallenge.active && !challengeSeen) {
        challengeSeen = { ...cur.teamChallenge };
      }
    }
    s = stateFrom(admin);
    assert.strictEqual(s.director.mode, 'boost', 'far behind timer must trigger boost');
    assert.ok(s.director.intensity < 1.0, 'boost intensity must be < 1.0');
    assert.strictEqual(boostOrderSeen, true, 'boost <= -18% must auto-trigger Golden Special Order');
    assert.ok(challengeSeen, 'teamChallenge must activate during a shift');

    // Complete a live Team Mini-Challenge -> verify +8% bonus & TEAM_CHALLENGE_DONE
    room.handleMessage(admin, { type: 'ADMIN_RESET_SESSION', kickPlayers: false });
    room.handleMessage(admin, {
      type: 'ADMIN_SET_SETTINGS',
      targetCount: 100,
      autoTarget: false,
      autoBalance: false,
      durationMinutes: 10,
      virusEnabled: false,
    });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    for (let t = 0; t < 110; t++) {
      room.tick();
      if (stateFrom(admin).teamChallenge.active) break;
    }
    const ch = stateFrom(admin).teamChallenge;
    assert.strictEqual(ch.active, true, 'teamChallenge must activate around 105s');
    const before = stateFrom(admin).sessionCount;
    for (let i = 0; i < ch.target; i++) {
      room.handleMessage(kids[i % 4], { type: 'GIFT_COMPLETED', countAdded: 1, isGold: true });
    }
    s = stateFrom(admin);
    assert.strictEqual(s.teamChallenge.active, false, 'completed challenge must deactivate');
    assert.strictEqual(s.sessionCount, before + ch.target + 8, 'teamChallenge must award +8% of 100 (+8)');
    assert.ok(admin.sent.some((m) => m.type === 'TEAM_CHALLENGE_DONE' && m.bonus === 8), 'TEAM_CHALLENGE_DONE must be broadcast');

    // VICTORY_EVENT must embed authoritative state with phase === 'VICTORY'
    room.handleMessage(admin, { type: 'ADMIN_TRIGGER_VICTORY' });
    const vicMsg = admin.sent.filter((m) => m.type === 'VICTORY_EVENT').pop();
    assert.ok(vicMsg && vicMsg.state && vicMsg.state.phase === 'VICTORY', 'VICTORY_EVENT must embed state.phase === VICTORY');
  }

  // 13. Variant B hidden adaptive energy capacity + softer ORDER_EXPIRED penalty (1% clamped 1..4)
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kids = [0, 1, 2, 3].map(() => makeWs('laptop'));
    room.addClient(admin, 'admin');
    kids.forEach((ws, i) => {
      room.addClient(ws, 'laptop');
      register(room, ws, `vb_${i}`, `Vb${i}`);
    });
    room.handleMessage(admin, {
      type: 'ADMIN_SET_SETTINGS',
      targetCount: 300,
      autoTarget: false,
      durationMinutes: 15,
      autoBalance: true,
      virusEnabled: false,
    });
    room.handleMessage(admin, { type: 'ADMIN_START' });

    // Fast group completes 120 gifts in first 95s -> effectiveTarget scales up smoothly without dropping progressPct!
    for (let i = 0; i < 120; i++) {
      room.handleMessage(kids[i % 4], { type: 'GIFT_COMPLETED', countAdded: 1 });
    }
    let prevPct = stateFrom(admin).progressPct;
    assert.strictEqual(prevPct, 40, 'before 90s adaptation, 120/300 must be 40%');
    for (let t = 0; t < 100; t++) {
      room.tick();
      const cur = stateFrom(admin);
      assert.ok(cur.progressPct >= prevPct, 'progressPct must NEVER drop backward when effectiveTarget adapts upward');
      prevPct = cur.progressPct;
    }
    let s = stateFrom(admin);
    assert.strictEqual(s.energyAdapted, true, 'energyAdapted must turn true after 90s with autoBalance');
    assert.ok(s.effectiveTarget > 300, `fast group must scale effectiveTarget above 300 (got ${s.effectiveTarget})`);
    assert.strictEqual(s.targetCount, 300, 'base targetCount stays untouched');

    // ORDER_EXPIRED penalty must be soft (1% clamped to 1..4 gifts, NOT -5% = -15)
    const beforeExpire = s.sessionCount;
    room.handleMessage(kids[0], { type: 'ORDER_EXPIRED' });
    s = stateFrom(admin);
    const lost = beforeExpire - s.sessionCount;
    assert.ok(lost >= 1 && lost <= 4, `ORDER_EXPIRED must lose 1..4 gifts, got ${lost}`);
  }

  // 14. groupEpoch rotates ONLY on kickPlayers=true, and late-joiners raise adaptive maxEff cap
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const firstKid = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(firstKid, 'laptop');
    register(room, firstKid, 'lj_0', 'First');
    const ep0 = stateFrom(admin).groupEpoch;
    assert.ok(ep0 && typeof ep0 === 'string', 'groupEpoch must be initialized');

    room.handleMessage(admin, { type: 'ADMIN_RESET_SESSION', kickPlayers: false });
    assert.strictEqual(stateFrom(admin).groupEpoch, ep0, 'kickPlayers=false must keep groupEpoch unchanged');

    room.handleMessage(admin, { type: 'ADMIN_RESET_SESSION', kickPlayers: true });
    const ep1 = stateFrom(admin).groupEpoch;
    assert.notStrictEqual(ep1, ep0, 'kickPlayers=true must rotate groupEpoch');

    // Start with 1 kid and small target 40; then 9 late-joiners arrive and deliver gifts!
    register(room, firstKid, 'lj_0', 'First');
    room.handleMessage(admin, {
      type: 'ADMIN_SET_SETTINGS',
      targetCount: 40,
      autoTarget: false,
      durationMinutes: 10,
      autoBalance: true,
      virusEnabled: false,
    });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    const extraKids = [];
    for (let i = 1; i <= 9; i++) {
      const ws = makeWs('laptop');
      room.addClient(ws, 'laptop');
      register(room, ws, `lj_${i}`, `Late${i}`);
      extraKids.push(ws);
    }
    const allKids = [firstKid, ...extraKids];
    // Keep charge below 100% until 90s, then 10-kid crowd surges -> effectiveTarget scales well above 40*3.5=140
    for (let t = 0; t < 130; t++) {
      if (t >= 85 && t < 115) {
        room.handleMessage(allKids[t % allKids.length], { type: 'GIFT_COMPLETED', countAdded: 1 });
      }
      room.tick();
    }
    const s = stateFrom(admin);
    assert.ok(
      s.effectiveTarget > 140,
      `late-joiner liveBaseline must allow effectiveTarget > 40*3.5=140 (got ${s.effectiveTarget})`
    );
  }

  // 15. serverBootId exposed, ADMIN_RELOAD_CLIENTS sends FORCE_RELOAD to non-admins only, CLIENT_ERROR logged & rate-limited
  {
    const errCalls = [];
    const logger = {
      info() {},
      warn() {},
      error(cat, msg, meta) {
        errCalls.push({ cat, msg, meta });
      },
      close() {},
    };
    const room = createRoom({ stats: makeStats(), logger });
    const admin = makeWs('admin');
    const laptop = makeWs('laptop');
    const capsule = makeWs('ue_main');
    room.addClient(admin, 'admin');
    room.addClient(laptop, 'laptop');
    room.addClient(capsule, 'ue_main');
    assert.ok(stateFrom(admin).serverBootId && typeof stateFrom(admin).serverBootId === 'string', 'serverBootId must be exposed');

    // Non-admin must NOT trigger reload
    room.handleMessage(laptop, { type: 'ADMIN_RELOAD_CLIENTS' });
    assert.strictEqual(laptop.sent.some((m) => m.type === 'FORCE_RELOAD'), false, 'laptop must not trigger ADMIN_RELOAD_CLIENTS');

    // Admin triggers reload -> laptop & capsule receive FORCE_RELOAD, admin does NOT
    room.handleMessage(admin, { type: 'ADMIN_RELOAD_CLIENTS' });
    assert.strictEqual(laptop.sent.some((m) => m.type === 'FORCE_RELOAD'), true, 'laptop must receive FORCE_RELOAD');
    assert.strictEqual(capsule.sent.some((m) => m.type === 'FORCE_RELOAD'), true, 'capsule must receive FORCE_RELOAD');
    assert.strictEqual(admin.sent.some((m) => m.type === 'FORCE_RELOAD'), false, 'admin must NOT receive FORCE_RELOAD');

    // CLIENT_ERROR logs sanitized payload and rate-limits rapid duplicates
    room.handleMessage(laptop, {
      type: 'CLIENT_ERROR',
      message: 'ReferenceError: boom',
      source: 'minigames.js',
      line: 123,
      col: 4,
      stack: 'at endBossStorm',
    });
    room.handleMessage(laptop, {
      type: 'CLIENT_ERROR',
      message: 'Duplicate flood error',
      source: 'minigames.js',
      line: 124,
    });
    assert.strictEqual(errCalls.length, 1, 'rapid second CLIENT_ERROR must be rate-limited');
    assert.strictEqual(errCalls[0].cat, 'CLIENT_ERROR');
    assert.strictEqual(errCalls[0].msg, 'ReferenceError: boom');
    assert.strictEqual(errCalls[0].meta.role, 'laptop');
    assert.strictEqual(errCalls[0].meta.line, 123);
  }

  // 16. Offline same-name reclaim preserves personal gifts & avoids duplicate leaderboard rows on tab reopen
  {
    const room = createRoom({ stats: makeStats() });
    const admin = makeWs('admin');
    const kidA = makeWs('laptop');
    room.addClient(admin, 'admin');
    room.addClient(kidA, 'laptop');
    register(room, kidA, 'old_tok', 'Алиса');
    room.handleMessage(admin, { type: 'ADMIN_SET_SETTINGS', targetCount: 200, autoTarget: false, virusEnabled: false });
    room.handleMessage(admin, { type: 'ADMIN_START' });
    for (let i = 0; i < 5; i++) {
      room.handleMessage(kidA, { type: 'GIFT_COMPLETED', countAdded: 1 });
    }
    assert.strictEqual(stateFrom(admin).sessionCount, 5);
    room.removeClient(kidA);

    // Same kid reopens browser with a fresh token and lowercase same name
    const kidB = makeWs('laptop');
    room.addClient(kidB, 'laptop');
    register(room, kidB, 'new_tok', 'алиса');
    const regMsg = kidB.sent.filter((m) => m.type === 'PLAYER_REGISTERED').pop();
    assert.ok(regMsg && regMsg.player, 'PLAYER_REGISTERED must be sent');
    assert.strictEqual(regMsg.player.giftsSent, 5, 'reclaimed player must keep giftsSent === 5');
    assert.strictEqual(stateFrom(admin).leaderboard.length, 1, 'no duplicate leaderboard row allowed');
    assert.strictEqual(stateFrom(admin).leaderboard[0].giftsSent, 5);
    assert.strictEqual(stateFrom(admin).sessionCount, 5, 'sessionCount must stay untouched');

    // Editing name & wrap color/pattern mid-shift updates the same record without duplicates or losing progress
    room.handleMessage(kidB, {
      type: 'REGISTER',
      playerId: 'new_tok',
      name: 'Алиса-Про',
      wrapColor: '#22c55e',
      wrapPattern: 'rocket',
      clientType: 'Web',
    });
    const edited = stateFrom(admin).leaderboard;
    assert.strictEqual(edited.length, 1, 'profile edit must not duplicate leaderboard row');
    assert.strictEqual(edited[0].name, 'Алиса-Про', 'profile edit must update name');
    assert.strictEqual(edited[0].wrapColor, '#22c55e', 'profile edit must update wrapColor');
    assert.strictEqual(edited[0].wrapPattern, 'rocket', 'profile edit must update wrapPattern');
    assert.strictEqual(edited[0].giftsSent, 5, 'profile edit must keep giftsSent === 5');
  }
}

try {
  tests();
  console.log('[UNIT] ALL CHECKS PASSED!');
} catch (err) {
  console.error('[UNIT] FAILED:', err.message);
  process.exit(1);
}
