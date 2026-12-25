// Copyright NekrasovLE. All Rights Reserved.
// Zero-dependency client unit test suite (Node 24 module.registerHooks + lightweight DOM/Canvas stubs).
// Covers:
//  1. Static ESM import/export integrity, re-export alias scope (prevents closeCyberDash-class bugs),
//     zero backdrop-filter / shadowBlur perf hygiene, and pure 7-bit ASCII + CRLF on all .bat files.
//  2. Phase 2 Mega-Boss lifecycle (startBossStorm -> endBossStorm + orphan overlay guard).
//  3. 4-game Boss Arcade (gd, flappy, arkanoid, dodge), anti-repeat deck, recharge -> ready -> next game.
//  4. Conveyor pace & overclock paradox fix (no belt speedup, tighter timer, more 2-tier, ice freeze 0.28x).
//  5. Ice Freeze micro-event (4 clickable shards -> unfreeze).
//  6. Victory lock (no btn-victory-close in HTML, victory-wait-note present) & new group name reset.
//  7. groupEpoch change detection in laptop/net.js.

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { pathToFileURL } = require('url');

const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const JS_DIR = path.join(PUBLIC_DIR, 'js');

// ==================== STATIC CHECKS (TEST 1) ====================

function walkJsFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJsFiles(full));
    else if (ent.isFile() && ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function resolveImportPath(fromFile, spec) {
  if (spec.startsWith('/')) {
    return path.join(PUBLIC_DIR, spec.slice(1));
  }
  if (spec.startsWith('.')) {
    return path.resolve(path.dirname(fromFile), spec);
  }
  return null;
}

function stripCommentsAndStrings(src) {
  // Keep code structure clean enough for regex export/import/call scanning.
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function parseExports(filePath, cache = new Map()) {
  if (cache.has(filePath)) return cache.get(filePath);
  const exports = new Set();
  cache.set(filePath, exports);
  if (!fs.existsSync(filePath)) return exports;
  const code = stripCommentsAndStrings(fs.readFileSync(filePath, 'utf8'));

  for (const m of code.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) {
    exports.add(m[1]);
  }
  for (const m of code.matchAll(/export\s+(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) {
    exports.add(m[1]);
  }
  for (const m of code.matchAll(/export\s*\{([^}]+)\}(?:\s*from\s*['"]([^'"]+)['"])?/g)) {
    const items = m[1].split(',');
    for (const raw of items) {
      const part = raw.trim();
      if (!part) continue;
      const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
      exports.add(asMatch ? asMatch[2] : part);
    }
  }
  for (const m of code.matchAll(/export\s*\*\s*from\s*['"]([^'"]+)['"]/g)) {
    const target = resolveImportPath(filePath, m[1]);
    if (target && fs.existsSync(target)) {
      for (const name of parseExports(target, cache)) exports.add(name);
    }
  }
  return exports;
}

function testStaticIntegrityAndHygiene() {
  const dirs = ['laptop', 'capsule', 'shared'].map((d) => path.join(JS_DIR, d));
  const files = dirs.flatMap(walkJsFiles);
  assert.ok(files.length >= 10, 'expected client ESM files to scan');

  const exportCache = new Map();
  for (const f of files) {
    parseExports(f, exportCache);
  }

  for (const f of files) {
    const rel = path.relative(ROOT_DIR, f);
    const code = stripCommentsAndStrings(fs.readFileSync(f, 'utf8'));
    const localDeclared = new Set();

    // Collect imports & verify resolution + exported symbol exists
    for (const m of code.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      const spec = m[2];
      const target = resolveImportPath(f, spec);
      assert.ok(target && fs.existsSync(target), `${rel}: missing import target ${spec}`);
      const targetExports = parseExports(target, exportCache);
      for (const raw of m[1].split(',')) {
        const part = raw.trim();
        if (!part) continue;
        const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
        const importedName = asMatch ? asMatch[1] : part;
        const localName = asMatch ? asMatch[2] : part;
        localDeclared.add(localName);
        assert.ok(
          targetExports.has(importedName),
          `${rel}: "${importedName}" is not exported by ${spec}`
        );
      }
    }

    // Collect local top-level function/const/let/var declarations
    for (const m of code.matchAll(/\b(?:function|class)\s+([A-Za-z_$][\w$]*)/g)) localDeclared.add(m[1]);
    for (const m of code.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) localDeclared.add(m[1]);

    // Check `export { local as alias }` does NOT leave bare `alias(...)` calls inside the same file
    for (const m of code.matchAll(/export\s*\{([^}]+)\}(?!\s*from)/g)) {
      for (const raw of m[1].split(',')) {
        const part = raw.trim();
        const asMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
        if (!asMatch) continue;
        const alias = asMatch[2];
        if (localDeclared.has(alias)) continue;
        const callRe = new RegExp(`(?<![.\\w$])${alias}\\s*\\(`);
        assert.ok(
          !callRe.test(code),
          `${rel}: calls re-export alias "${alias}()" which is NOT in local scope (use "${asMatch[1]}()")`
        );
      }
    }
  }

  // Zero backdrop-filter in laptop & capsule CSS
  for (const cssRel of ['css/workshop.css', 'css/capsule.css']) {
    const css = fs.readFileSync(path.join(PUBLIC_DIR, cssRel), 'utf8');
    assert.ok(!/backdrop-filter\s*:/i.test(css), `${cssRel} must not contain backdrop-filter`);
  }

  // Zero shadowBlur assignments in boss_arcade.js & capsule drawVirusWithPortal()
  {
    const arcadeCode = stripCommentsAndStrings(
      fs.readFileSync(path.join(PUBLIC_DIR, 'js/laptop/boss_arcade.js'), 'utf8')
    );
    assert.ok(!/\.shadowBlur\s*=/.test(arcadeCode), 'js/laptop/boss_arcade.js must not assign .shadowBlur');

    const capCode = stripCommentsAndStrings(
      fs.readFileSync(path.join(PUBLIC_DIR, 'js/capsule/renderer.js'), 'utf8')
    );
    const fnStart = capCode.indexOf('function drawVirusWithPortal');
    if (fnStart >= 0) {
      const fnSlice = capCode.slice(fnStart, fnStart + 2500);
      assert.ok(
        !/\.shadowBlur\s*=\s*[1-9]/.test(fnSlice),
        'capsule/renderer.js drawVirusWithPortal must not use heavy non-zero shadowBlur'
      );
    }
  }

  // All .bat files strictly pure 7-bit ASCII + CRLF
  const batFiles = [path.join(ROOT_DIR, 'Start_GiftFactory.bat')];
  const scriptsDir = path.join(ROOT_DIR, 'scripts');
  for (const name of fs.readdirSync(scriptsDir)) {
    if (name.toLowerCase().endsWith('.bat')) batFiles.push(path.join(scriptsDir, name));
  }
  for (const bf of batFiles) {
    const buf = fs.readFileSync(bf);
    const rel = path.relative(ROOT_DIR, bf);
    for (let i = 0; i < buf.length; i++) {
      assert.ok(buf[i] <= 127, `${rel} contains non-ASCII byte 0x${buf[i].toString(16)} at offset ${i}`);
    }
    const text = buf.toString('ascii');
    assert.ok(!/(?<!\r)\n/.test(text), `${rel} must use CRLF line endings`);
  }
}

// ==================== BROWSER GLOBALS STUB ====================

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(String(k)),
    clear: () => map.clear(),
    _map: map,
  };
}

function makeCanvasCtx() {
  const grad = { addColorStop() {} };
  return new Proxy(
    {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      filter: 'none',
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      createPattern: () => ({}),
      measureText: (s) => ({ width: String(s || '').length * 8 }),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        return () => {};
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    }
  );
}

function makeElement(idOrTag = 'div') {
  const classes = new Set();
  const listeners = new Map();
  const styleProps = new Map();
  const children = [];
  let _innerHTML = '';
  const el = {
    id: idOrTag,
    tagName: String(idOrTag).toUpperCase(),
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    src: '',
    title: '',
    width: idOrTag === 'cyber-dash-canvas' ? 700 : 340,
    height: idOrTag === 'cyber-dash-canvas' ? 240 : 240,
    dataset: {},
    style: {
      setProperty(k, v) { styleProps.set(k, v); },
      getPropertyValue(k) { return styleProps.get(k) || ''; },
      left: '', top: '', width: '', height: '', opacity: '', transform: '', background: '', boxShadow: '',
    },
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      contains: (c) => classes.has(c),
      toggle(c, force) {
        const next = force === undefined ? !classes.has(c) : Boolean(force);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
    },
    children,
    parentNode: null,
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    remove() {
      if (el.parentNode) {
        const idx = el.parentNode.children.indexOf(el);
        if (idx >= 0) el.parentNode.children.splice(idx, 1);
      }
    },
    setAttribute() {},
    getAttribute: () => null,
    focus() {},
    blur() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, width: el.width, height: el.height }),
    getContext: () => makeCanvasCtx(),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(ev) {
      const e = { preventDefault() {}, stopPropagation() {}, button: 0, detail: 1, ...ev };
      const list = listeners.get(e.type) || [];
      for (const fn of list) fn.call(el, e);
      return true;
    },
    get innerHTML() { return _innerHTML; },
    set innerHTML(v) {
      _innerHTML = String(v);
      if (_innerHTML === '') children.length = 0;
    },
  };
  return el;
}

function installBrowserGlobals() {
  const byId = new Map();
  const getById = (id) => {
    if (id === 'btn-victory-close') return null; // intentionally removed in index.html
    if (!byId.has(id)) byId.set(id, makeElement(id));
    return byId.get(id);
  };

  global.localStorage = makeStorage();
  global.sessionStorage = makeStorage();
  global.document = {
    getElementById: getById,
    createElement: (tag) => makeElement(tag),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    elementFromPoint: () => null,
    activeElement: null,
    body: makeElement('body'),
    documentElement: makeElement('html'),
  };
  global.location = {
    protocol: 'http:',
    host: 'localhost:8080',
    hostname: 'localhost',
    pathname: '/',
    search: '',
    reload() {},
  };
  global.window = global;
  global.innerWidth = 1366;
  global.innerHeight = 768;
  global.devicePixelRatio = 1;
  global.addEventListener = () => {};
  global.requestAnimationFrame = () => 0;
  global.Image = class MockImage {
    constructor() {
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this.complete = false;
      this.src = '';
    }
  };
  global.AudioContext = class MockAudioContext {
    constructor() { this.state = 'suspended'; this.currentTime = 0; }
    resume() { return Promise.resolve(); }
  };
  global.WebSocket = class MockWebSocket {
    constructor() { this.readyState = 3; }
    addEventListener() {}
    send() {}
    close() {}
  };
  global.WebSocket.CONNECTING = 0;
  global.WebSocket.OPEN = 1;
  global.WebSocket.CLOSED = 3;

  // Map root-relative `/js/...` browser ES module specifiers to local disk files
  assert.strictEqual(typeof Module.registerHooks, 'function', 'Node 22.15+/24 module.registerHooks is required');
  Module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('/js/')) {
        return {
          url: pathToFileURL(path.join(PUBLIC_DIR, specifier.slice(1))).href,
          shortCircuit: true,
        };
      }
      return nextResolve(specifier, context);
    },
  });
}

// ==================== CLIENT UNIT TESTS ====================

async function main() {
  // Test 1: Static integrity & hygiene (before importing modules)
  testStaticIntegrityAndHygiene();

  installBrowserGlobals();

  const toUrl = (rel) => pathToFileURL(path.join(PUBLIC_DIR, rel)).href;
  const state = await import(toUrl('js/laptop/state.js'));
  const minigames = await import(toUrl('js/laptop/minigames.js'));
  const arcade = await import(toUrl('js/laptop/boss_arcade.js'));
  const conveyor = await import(toUrl('js/laptop/conveyor.js'));
  const ui = await import(toUrl('js/laptop/ui.js'));
  const net = await import(toUrl('js/laptop/net.js'));

  const { el, game, profile, serverState } = state;

  // Test 2: Phase 2 Mega-Boss lifecycle (startBossStorm -> endBossStorm + orphan overlay guard)
  {
    game.started = true;
    serverState.paused = false;
    serverState.virusAttack.active = true;
    serverState.virusAttack.bossPhase = 2;
    serverState.virusAttack.hp = 12;
    serverState.virusAttack.maxHp = 12;

    minigames.startBossStorm(false, 2);
    assert.strictEqual(game.bossStorm.active, true, 'Phase 2 bossStorm must be active');
    assert.strictEqual(game.cyberDash.active, true, 'Phase 2 cyberDash arcade must open');
    assert.strictEqual(el.cyberDashOverlay.hidden, false, '#cyber-dash-overlay must be visible');

    // Exact reported crash path: defeating Phase 2 calls endBossStorm(true, true)
    minigames.endBossStorm(true, true);
    assert.strictEqual(game.bossStorm.active, false, 'bossStorm must close on defeat');
    assert.strictEqual(game.cyberDash.active, false, 'cyberDash must close on defeat');
    assert.strictEqual(el.cyberDashOverlay.hidden, true, '#cyber-dash-overlay must hide on defeat');

    // Orphaned overlay safety guard
    game.bossStorm.active = false;
    game.cyberDash.active = true;
    el.cyberDashOverlay.hidden = false;
    minigames.endBossStorm(true, true);
    assert.strictEqual(game.cyberDash.active, false, 'endBossStorm must close orphaned arcade');
    assert.strictEqual(el.cyberDashOverlay.hidden, true, 'endBossStorm must hide orphaned overlay');
  }

  // Test 3: 4-game Boss Arcade + anti-repeat deck + recharge -> ready -> next different game
  {
    localStorage.clear();
    const history = [];
    for (let i = 0; i < 12; i++) {
      arcade.startBossArcade();
      const g = game.cyberDash.gameType;
      if (history.length > 0) {
        assert.notStrictEqual(g, history[history.length - 1], `anti-repeat violated at step ${i}: ${g}`);
      }
      history.push(g);
    }
    for (let w = 0; w < 12; w += 4) {
      const unique = new Set(history.slice(w, w + 4));
      assert.strictEqual(unique.size, 4, `window ${w}..${w + 3} must contain all 4 games, got ${[...unique]}`);
    }

    for (const g of ['gd', 'flappy', 'arkanoid', 'dodge']) {
      arcade.startBossArcade(g);
      assert.strictEqual(game.cyberDash.gameType, g);
      if (g === 'gd') {
        const zones = new Set(game.cyberDash.obstacles.map((o) => o.zoneId));
        for (let z = 1; z <= 5; z++) {
          assert.ok(zones.has(z), `procedural GD track must include zone ${z}`);
        }
      }
      arcade.updateBossArcade(0.016);
      arcade.renderBossArcade(1.0);
      arcade.handleBossArcadePointerMove(320, 110);
      arcade.handleBossArcadeCanvasClick(320, 110);
      arcade.handleBossArcadeActionClick();

      // Recharge -> ready -> next different game
      game.cyberDash.stage = 'recharge';
      game.cyberDash.rechargeClicks = 0;
      game.cyberDash.rechargeTarget = 6;
      game.cyberDash.virusX = 350;
      game.cyberDash.virusY = 120;
      for (let c = 0; c < 6; c++) {
        arcade.handleBossArcadeCanvasClick(350, 120);
      }
      assert.strictEqual(game.cyberDash.stage, 'ready', `${g}: 6 virus clicks must reach ready stage`);
      arcade.handleBossArcadeActionClick();
      assert.notStrictEqual(game.cyberDash.gameType, g, `${g}: next game must differ`);
    }
    arcade.closeBossArcade();
  }

  // Test 4: Conveyor pace & overclock paradox fix
  {
    serverState.difficulty = 'senior';
    serverState.onlineLaptops = 10;
    serverState.durationMinutes = 10;
    serverState.targetCount = 500;
    serverState.progressPct = 30;
    game.iceFreeze.active = false;

    serverState.directorIntensity = 1.0;
    const normal = conveyor.getDynamicPace();
    serverState.directorIntensity = 1.55;
    const overclock = conveyor.getDynamicPace();

    assert.strictEqual(overclock.beltSpeed, normal.beltSpeed, 'overclock must NOT speed up conveyor belt');
    assert.ok(
      overclock.orderTimeLimit({}) < normal.orderTimeLimit({}),
      'overclock must tighten order timer'
    );
    assert.ok(
      overclock.twoTierChance > normal.twoTierChance,
      'overclock must raise 2-tier gift frequency'
    );

    serverState.directorIntensity = 1.0;
    game.iceFreeze.active = true;
    const frozen = conveyor.getDynamicPace();
    assert.ok(
      Math.abs(frozen.beltSpeed / normal.beltSpeed - 0.28) < 0.01,
      `iceFreeze must slow belt to ~0.28x (got ${frozen.beltSpeed / normal.beltSpeed})`
    );
    game.iceFreeze.active = false;
  }

  // Test 5: Ice Freeze micro-event (4 clickable shards -> unfreeze)
  {
    game.started = true;
    serverState.paused = false;
    game.bossStorm.active = false;
    game.stationHack.active = false;
    game.pixelModal.active = false;
    minigames.closeIceFreeze();

    minigames.startIceFreeze();
    assert.strictEqual(game.iceFreeze.active, true, 'iceFreeze must activate');
    assert.strictEqual(game.iceFreeze.shardsLeft, 4, 'iceFreeze must spawn 4 shards');
    assert.strictEqual(el.iceFreezeLayer.hidden, false, '#ice-freeze-layer must be visible');
    assert.strictEqual(el.iceShardsStage.children.length, 4, '4 shard buttons must be mounted');

    const shards = el.iceShardsStage.children.slice();
    shards.forEach((btn) => btn.dispatchEvent({ type: 'pointerdown' }));
    assert.strictEqual(game.iceFreeze.active, false, 'breaking all 4 shards must deactivate iceFreeze');
    assert.strictEqual(game.iceFreeze.shardsLeft, 0);
    assert.strictEqual(el.iceFreezeLayer.hidden, true, '#ice-freeze-layer must hide after breaking all shards');
  }

  // Test 6: Victory lock (HTML + showVictory) & New Group name reset
  {
    const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    assert.ok(!indexHtml.includes('id="btn-victory-close"'), 'index.html must NOT have btn-victory-close');
    assert.ok(indexHtml.includes('victory-wait-note'), 'index.html must include victory-wait-note');

    game.iceFreeze.active = true;
    el.iceFreezeLayer.hidden = false;
    ui.showVictory(123);
    assert.strictEqual(game.victoryShown, true);
    assert.strictEqual(el.victoryOverlay.hidden, false);
    assert.strictEqual(el.iceFreezeLayer.hidden, true, 'showVictory must hide ice freeze');
    assert.strictEqual(game.iceFreeze.active, false, 'showVictory must clear iceFreeze state');

    profile.name = 'Алиса';
    el.regName.value = 'Алиса';
    localStorage.setItem('gf_last_name', 'Алиса');
    sessionStorage.setItem('gf_last_name', 'Алиса');
    const prevPid = state.playerId;

    ui.resetRegistrationFormForNewGroup();
    assert.strictEqual(profile.name, '', 'profile.name must be cleared');
    assert.strictEqual(el.regName.value, '', '#reg-name input must be empty');
    assert.strictEqual(localStorage.getItem('gf_last_name'), null, 'localStorage gf_last_name must be removed');
    assert.strictEqual(sessionStorage.getItem('gf_last_name'), null, 'sessionStorage gf_last_name must be removed');
    assert.notStrictEqual(state.playerId, prevPid, 'playerId live binding must rotate');
    assert.strictEqual(el.regGreeting.textContent, 'ПРИВЕТ, ИНЖЕНЕР!');
  }

  // Test 7: groupEpoch change detection in laptop/net.js
  {
    let epochChangedCount = 0;
    net.setNetHandlers({
      onGroupEpochChanged: () => { epochChangedCount += 1; },
      onServerStateApplied: () => {},
      onVirusAttackState: () => {},
    });
    state.setKnownGroupEpoch('');
    net.applyServerState({ phase: 'LOBBY', groupEpoch: 'g_a' });
    assert.strictEqual(epochChangedCount, 0, 'initial epoch must not trigger reset');
    assert.strictEqual(serverState.groupEpoch, 'g_a');

    net.applyServerState({ phase: 'LOBBY', groupEpoch: 'g_b' });
    assert.strictEqual(epochChangedCount, 1, 'changed groupEpoch must trigger onGroupEpochChanged');
    assert.strictEqual(serverState.groupEpoch, 'g_b');
  }

  // Test 8: Personal progress restore across reload (applyServerState) & gf_registered cleanup
  {
    game.giftsSent = 0;
    game.maxCombo = 0;
    game.virusesDefeated = 0;
    net.applyServerState({
      phase: 'PLAYING',
      groupEpoch: 'g_b',
      leaderboard: [
        {
          id: state.playerId,
          giftsSent: 14,
          maxCombo: 5,
          virusesFixed: 3,
          currentCombo: 2,
          difficulty: 'senior',
        },
      ],
    });
    assert.strictEqual(game.giftsSent, 14, 'giftsSent must be restored from leaderboard record');
    assert.strictEqual(game.maxCombo, 5, 'maxCombo must be restored from leaderboard record');
    assert.strictEqual(game.virusesDefeated, 3, 'virusesDefeated must be restored from leaderboard record');
    assert.strictEqual(serverState.difficulty, 'senior', 'personal difficulty must be restored');

    sessionStorage.setItem('gf_registered', '1');
    sessionStorage.setItem('gf_wrap_color', 'azure');
    sessionStorage.setItem('gf_wrap_pattern', 'rocket');
    ui.resetRegistrationFormForNewGroup();
    assert.strictEqual(sessionStorage.getItem('gf_registered'), null, 'gf_registered must be cleared on new group');
    assert.strictEqual(sessionStorage.getItem('gf_wrap_color'), null, 'gf_wrap_color must be cleared on new group');
    assert.strictEqual(sessionStorage.getItem('gf_wrap_pattern'), null, 'gf_wrap_pattern must be cleared on new group');
  }

  console.log('[CLIENT] ALL CHECKS PASSED!');
}

main().catch((err) => {
  console.error('[CLIENT] FAILED:', err && err.stack ? err.stack : err);
  process.exit(1);
});
