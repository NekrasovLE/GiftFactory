// Copyright NekrasovLE. All Rights Reserved.
// Workshop room: authoritative game state, players, and WebSocket protocol.
// Transport-agnostic: server.js wires raw sockets and the HTTP server to it.

const { DIFFICULTY_PRESETS, KNOWN_ROLES, LAPTOP_ROLES, MAIN_SCREEN_ROLES } = require('./config');
const { clampInt, cleanString, cleanToken, cleanHexColor, cleanSlug } = require('./validation');

const PLAYER_MESSAGE_TYPES = new Set([
  'REGISTER',
  'REGISTER_PLAYER',
  'GIFT_COMPLETED',
  'SUBMIT_GIFT',
  'ASSIST_NEIGHBOR',
  'VIRUS_BROKEN_STATE',
  'VIRUS_HIT',
  'VIRUS_CLEARED',
  'VIRUS_FIXED',
  'ORDER_EXPIRED',
]);

const NO_VIRUS_ATTACK = () => ({
  active: false,
  hp: 0,
  maxHp: 0,
  reason: 'none',
  bossPhase: 0,
  contributorsCount: 0,
  requiredContributors: 1,
  teamReady: false,
});
const NO_DIRECTOR = () => ({
  mode: 'normal', // normal | heat | overclock | boost
  intensity: 1.0,
  paceLead: 0,
  label: 'В темпе',
});
const NO_TEAM_CHALLENGE = () => ({
  active: false,
  kind: 'gifts', // gifts | gold
  target: 0,
  progress: 0,
  remainingSeconds: 0,
  title: '',
  rewardPct: 8,
});
const AUTO_TARGET_RATE_PER_MIN = {
  junior: 2.5,
  middle: 3.8,
  senior: 5.0,
  overdrive: 6.0,
};
const NOOP_LOGGER = { info() {}, warn() {}, error() {}, close() {} };

function makeGroupEpoch() {
  return 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
}

function createRoom({ stats, adminPin = null, logger = NOOP_LOGGER }) {
  const log = logger || NOOP_LOGGER;
  const serverBootId = 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  let broadcastCountSinceTick = 0;
  let lastMilestoneLogged = 0;
  let challengeCooldownSec = 105;
  let lastDirectorBoostSec = -90;
  let lastDirectorHeatBossSec = -120;
  let shiftElapsedSec = 0;
  let pureKidGiftPoints = 0;
  let nextChallengeKind = 'gifts';
  const bossContributors = new Set();
  const persisted = stats.load();
  const state = {
    phase: 'LOBBY', // LOBBY | PLAYING | FINAL_STORM | VICTORY
    paused: false,
    globalDifficulty: 'middle',
    autoTarget: true,
    autoBalance: true,
    groupEpoch: makeGroupEpoch(),
    director: NO_DIRECTOR(),
    teamChallenge: NO_TEAM_CHALLENGE(),
    targetCount: 60,
    effectiveTarget: 60,
    chargeEnergy: 0,
    energyAdapted: false,
    sessionCount: 0,
    dailyTotal: persisted.dailyTotal,
    shiftsCompleted: persisted.shiftsCompleted,
    durationMinutes: 10,
    durationSeconds: 600,
    remainingSeconds: 600,
    specialOrderActive: false,
    specialOrderRemainingSeconds: 0,
    overtimeActive: false,
    assists: 0,
    virusEnabled: true,
    urgentOrdersEnabled: true,
    stormThresholdPct: 0.75,
    stormTriggered: false,
    stormPhase1Triggered: false,
    stormPhase2Triggered: false,
    virusAttack: NO_VIRUS_ATTACK(),
    virusStealTick: 0,
    fotonMonitorClip: 'F_Idle',
    recentEvents: [],
    recentGifts: [],
    nominations: [],
    giftSeq: 1,
  };

  // Map<playerId, PlayerRecord>
  const players = new Map();
  // Connected sockets with metadata
  const clients = new Set();

  // ---------- transport helpers ----------

  function sendSafe(ws, payload) {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Broken socket: close handler will clean it up.
    }
  }

  function broadcast(payload, filterFn = null) {
    const raw = JSON.stringify(payload);
    broadcastCountSinceTick += 1;
    for (const ws of clients) {
      if (ws.readyState !== 1) continue;
      if (ws.role === 'admin' && !ws.adminAuthed) continue;
      if (filterFn && !filterFn(ws)) continue;
      try {
        ws.send(raw);
      } catch {
        // Ignore single-socket send failures.
      }
    }
  }

  function pushRecentGift(gift) {
    if (!gift || gift.isCalibration) return;
    state.recentGifts.push(gift);
    if (state.recentGifts.length > 24) {
      state.recentGifts.splice(0, state.recentGifts.length - 24);
    }
  }

  function broadcastState() {
    broadcast({ type: 'STATE_SYNC', state: buildPublicState() });
  }

  // ---------- state helpers ----------

  function persistDaily(immediate = false) {
    const snap = { dailyTotal: state.dailyTotal, shiftsCompleted: state.shiftsCompleted };
    if (immediate && typeof stats.flushSync === 'function') {
      stats.flushSync(snap);
    } else {
      stats.save(snap);
    }
  }

  function pushEvent(text, kind = 'info') {
    const entry = {
      id: 'ev_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      time: new Date().toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      text,
      kind, // info | gold | virus | storm | victory
    };
    state.recentEvents.unshift(entry);
    if (state.recentEvents.length > 16) {
      state.recentEvents.length = 16;
    }
    return entry;
  }

  function syncExactChargeFromSession() {
    state.chargeEnergy =
      state.targetCount > 0
        ? Math.max(0, Math.min(100, (state.sessionCount / state.targetCount) * 100))
        : 0;
  }

  function applyChargeEnergyDelta(deltaPct) {
    state.chargeEnergy = Math.max(0, Math.min(100, state.chargeEnergy + deltaPct));
  }

  function computeAutoTargetForOnline() {
    const activeCount = Math.max(
      1,
      Array.from(players.values()).filter((p) => p.registered && p.online).length
    );
    const rate = AUTO_TARGET_RATE_PER_MIN[state.globalDifficulty] || 3.8;
    const durMin = Math.max(1, Number(state.durationMinutes) || 10);
    return Math.max(25, Math.min(5000, Math.round((activeCount * durMin * rate) / 5) * 5));
  }

  function recalcAutoTarget() {
    if (!state.autoTarget) return;
    const computed = computeAutoTargetForOnline();
    if (state.phase === 'LOBBY' || (state.phase === 'PLAYING' && state.sessionCount === 0)) {
      state.targetCount = computed;
      state.effectiveTarget = computed;
    }
  }

  function serializePlayer(p) {
    return {
      ...p,
      fastestMs: Number.isFinite(p.fastestMs) ? p.fastestMs : 0,
    };
  }

  function getSortedLeaderboard() {
    return Array.from(players.values())
      .filter((p) => p.registered)
      .sort((a, b) => {
        if (b.giftsSent !== a.giftsSent) return b.giftsSent - a.giftsSent;
        if (b.goldGifts !== a.goldGifts) return b.goldGifts - a.goldGifts;
        return b.virusesFixed - a.virusesFixed;
      })
      .map((p, index) => ({
        rank: index + 1,
        id: p.id,
        name: p.name,
        wrapColor: p.wrapColor,
        wrapPattern: p.wrapPattern,
        difficulty: p.difficulty,
        customDifficulty: p.customDifficulty,
        giftsSent: p.giftsSent,
        goldGifts: p.goldGifts,
        virusesFixed: p.virusesFixed,
        assists: p.assists || 0,
        clientType: p.clientType || 'Web',
        maxCombo: p.maxCombo,
        fastestMs: Number.isFinite(p.fastestMs) ? p.fastestMs : 0,
        broken: p.broken,
        online: p.online,
      }));
  }

  function computeNominations() {
    const list = Array.from(players.values()).filter((p) => p.registered && p.giftsSent > 0);
    if (list.length === 0) {
      return [
        {
          key: 'trophy',
          title: 'Главный инженер',
          icon: '🏆',
          playerName: 'Команда Фотона',
          value: `${state.sessionCount} подарков`,
          wrapColor: '#38bdf8',
        },
      ];
    }

    const used = new Set();
    const noms = [];

    const pickBest = (key, title, icon, scoreFn, formatFn, allowDuplicate = false) => {
      const sorted = list.slice().sort((a, b) => scoreFn(b) - scoreFn(a));
      let winner = sorted.find((p) => !used.has(p.id) && scoreFn(p) > 0);
      if (!winner && allowDuplicate) {
        winner = sorted.find((p) => scoreFn(p) > 0);
      }
      if (winner) {
        used.add(winner.id);
        noms.push({
          key,
          title,
          icon,
          playerId: winner.id,
          playerName: winner.name,
          wrapColor: winner.wrapColor,
          wrapPattern: winner.wrapPattern,
          value: formatFn(winner),
        });
      }
    };

    pickBest('trophy', 'Главный инженер', '🏆', (p) => p.giftsSent, (p) => `${p.giftsSent} подарков`, true);
    pickBest('shield', 'Гроза вирусов', '🛡️', (p) => p.virusesFixed, (p) => `${p.virusesFixed} побед над Вирусом`, true);
    pickBest(
      'combo',
      'Мастер комбо',
      '✨',
      (p) => p.goldGifts * 100 + p.maxCombo,
      (p) => `комбо x${p.maxCombo} (${p.goldGifts} золотых)`,
      true
    );
    pickBest(
      'team',
      'Командный дух',
      '🤝',
      (p) =>
        p.assists > 0
          ? p.assists * 1000 + p.giftsSent
          : p.fastestMs < Infinity
            ? Math.max(1, 60000 - p.fastestMs)
            : p.giftsSent,
      (p) =>
        p.assists > 0
          ? `${p.assists} щитов команде`
          : p.fastestMs < Infinity
            ? `${(p.fastestMs / 1000).toFixed(1)} сек / подарок`
            : `${p.giftsSent} подарков`,
      true
    );

    return noms;
  }

  function countRoles(predicate) {
    let n = 0;
    for (const c of clients) if (predicate(c)) n += 1;
    return n;
  }

  function buildPublicState() {
    const progressPct =
      state.chargeEnergy >= 99.999
        ? 100
        : Math.min(99, Math.max(0, Math.floor(state.chargeEnergy + 1e-6)));
    const ueLaptops = countRoles((c) => c.role === 'player');
    const webLaptops = countRoles((c) => c.role === 'laptop');
    return {
      phase: state.phase,
      paused: state.paused,
      globalDifficulty: state.globalDifficulty,
      difficultyPresets: DIFFICULTY_PRESETS,
      autoTarget: state.autoTarget,
      autoBalance: state.autoBalance,
      serverBootId,
      groupEpoch: state.groupEpoch,
      director: state.director,
      teamChallenge: state.teamChallenge,
      targetCount: state.targetCount,
      effectiveTarget: Math.round(state.effectiveTarget),
      energyAdapted: Boolean(state.energyAdapted),
      sessionCount: state.sessionCount,
      progressPct,
      dailyTotal: state.dailyTotal,
      shiftsCompleted: state.shiftsCompleted,
      durationMinutes: state.durationMinutes,
      durationSeconds: state.durationSeconds,
      remainingSeconds: state.remainingSeconds,
      specialOrderActive: state.specialOrderActive,
      specialOrderRemainingSeconds: state.specialOrderRemainingSeconds,
      overtimeActive: state.overtimeActive,
      assists: state.assists,
      virusEnabled: state.virusEnabled,
      urgentOrdersEnabled: state.urgentOrdersEnabled,
      stormThresholdPct: state.stormThresholdPct,
      virusAttack: state.virusAttack,
      bVirusActive: Boolean(state.virusAttack && state.virusAttack.active),
      fotonMonitorClip: state.fotonMonitorClip,
      leaderboard: getSortedLeaderboard(),
      recentEvents: state.recentEvents,
      events: state.recentEvents,
      nominations: state.nominations,
      onlineRoles: {
        laptops: ueLaptops + webLaptops,
        ueLaptops,
        webLaptops,
        ueMain: countRoles((c) => c.role === 'ue_main' || c.role === 'capsule'),
        ueEntrance: countRoles(
          (c) => c.role === 'ue_entrance' || c.role === 'entrance' || c.role === 'entrance_web'
        ),
        admins: countRoles((c) => c.role === 'admin' && c.adminAuthed),
      },
    };
  }

  // ---------- game flow ----------

  function syncBossTeamMeta() {
    if (!state.virusAttack || !state.virusAttack.active) return;
    const req = Math.max(1, state.virusAttack.requiredContributors || 1);
    state.virusAttack.contributorsCount = bossContributors.size;
    state.virusAttack.teamReady = bossContributors.size >= req;
  }

  function applyBossDamage({ damage, actorId, actorName, source = 'hit' }) {
    if (!state.virusAttack.active) return { handled: false };
    const safeDmg = clampInt(damage, 1, 5, 1);
    if (actorId) {
      bossContributors.add(actorId);
    }
    syncBossTeamMeta();

    const prevHp = state.virusAttack.hp;
    const teamReady = Boolean(state.virusAttack.teamReady);
    const nextHp = teamReady ? Math.max(0, prevHp - safeDmg) : Math.max(1, prevHp - safeDmg);
    const blockedByTeamShield = !teamReady && nextHp === 1;
    state.virusAttack.hp = nextHp;

    const { maxHp, bossPhase, contributorsCount, requiredContributors } = state.virusAttack;

    broadcast({
      type: 'VIRUS_HIT_FX',
      playerName: actorName,
      hp: nextHp,
      maxHp,
      damage: safeDmg,
      bossPhase: bossPhase || 1,
      contributorsCount,
      requiredContributors,
      teamReady,
      blockedByTeamShield,
    });

    if (nextHp <= 0 && teamReady) {
      resolveVirusDefeat(actorName);
    } else if (blockedByTeamShield) {
      pushEvent(
        `🛡️ Босс на 1 HP! Нужна команда: ${contributorsCount}/${requiredContributors} инженеров!`,
        'virus'
      );
      broadcastState();
    } else {
      const label =
        source === 'repair'
          ? `🔧 ${actorName} починил линию! Щит Вируса: ${nextHp}/${maxHp}`
          : source === 'assist'
            ? `🛡 ${actorName} ударил щитом по Вирусу (−${safeDmg} HP)! (${nextHp}/${maxHp})`
            : `⚡ ${actorName} нанёс удар по Вирусу! (${nextHp}/${maxHp})`;
      pushEvent(label, 'virus');
      broadcastState();
    }
    return { handled: true, hp: nextHp, teamReady, blockedByTeamShield };
  }

  function triggerGlobalVirusAttack(reason = 'manual', bossPhase = 1) {
    const activeLaptops = Math.max(
      1,
      Array.from(players.values()).filter((p) => p.registered && p.online).length
    );
    const phaseNum = bossPhase === 2 ? 2 : 1;
    const requiredContributors = activeLaptops <= 1 ? 1 : Math.max(2, Math.ceil(activeLaptops * 0.5));
    const maxHp = phaseNum === 2 ? Math.max(12, activeLaptops * 12) : Math.max(14, activeLaptops * 14);
    bossContributors.clear();
    state.virusAttack = {
      active: true,
      hp: maxHp,
      maxHp,
      reason,
      bossPhase: phaseNum,
      contributorsCount: 0,
      requiredContributors,
      teamReady: false,
    };
    state.virusStealTick = 0;
    state.fotonMonitorClip = reason === 'storm' || phaseNum === 2 ? 'V_Knock_Glass' : 'V_Appear_Laugh';
    log.info('VIRUS', 'Global attack started', {
      reason,
      bossPhase: phaseNum,
      maxHp,
      activeLaptops,
      requiredContributors,
      sessionCount: state.sessionCount,
    });

    pushEvent(
      phaseNum === 2
        ? `🔥 ТРАНСФОРМАЦИЯ! МЕГА-ВИРУС ОМЕГА (Фаза 2): «Кибер-Рывок» (−3 HP) — нужна команда ${requiredContributors} чел.!`
        : reason === 'storm'
          ? `⚠️ ФИНАЛЬНЫЙ ШТУРМ: Вирус захватил экран Фотона! Нужна команда: ${requiredContributors} чел.!`
          : `👾 ВНИМАНИЕ: Вирус взломал монитор Фотона! Нужна команда: ${requiredContributors} чел.!`,
      reason === 'storm' || phaseNum === 2 ? 'storm' : 'virus'
    );

    // Tell laptops to trigger a conveyor glitch / Phase 2 transformation immediately
    const glitchTypes = ['catch_virus', 'wipe_glitch', 'fuses'];
    broadcast(
      {
        type: 'VIRUS_SABOTAGE',
        reason,
        bossPhase: phaseNum,
        glitchType: glitchTypes[Math.floor(Math.random() * glitchTypes.length)],
        intensity: phaseNum === 2 ? 1.2 : reason === 'storm' ? 1.0 : 0.75,
        hp: maxHp,
        maxHp,
        contributorsCount: 0,
        requiredContributors,
      },
      (ws) => ws.role !== 'admin'
    );

    broadcastState();
  }

  function resetDirectorAndChallenge() {
    challengeCooldownSec = 105;
    lastDirectorBoostSec = -90;
    lastDirectorHeatBossSec = -120;
    shiftElapsedSec = 0;
    pureKidGiftPoints = 0;
    state.director = state.autoBalance ? NO_DIRECTOR() : { mode: 'normal', intensity: 1.0, paceLead: 0, label: 'Выкл' };
    state.teamChallenge = NO_TEAM_CHALLENGE();
  }

  function updateDirector() {
    const dur = Math.max(1, Number(state.durationSeconds) || 600);
    const rem = Math.max(0, Number(state.remainingSeconds) || 0);
    const elapsedFrac = Math.max(0, Math.min(1, 1 - rem / dur));

    // Variant B: smooth hidden adaptive energy capacity after 90s so the group
    // lands near 100% in the final stretch without jumping progress backwards.
    let effChanged = false;
    if (
      state.autoBalance &&
      shiftElapsedSec >= 90 &&
      state.phase === 'PLAYING' &&
      !state.paused &&
      rem > 20 &&
      state.chargeEnergy < 96
    ) {
      const remEnergy = Math.max(2, 100 - state.chargeEnergy);
      const observedRate = Math.max(0.05, pureKidGiftPoints / Math.max(1, shiftElapsedSec));
      const targetRemSec = Math.max(30, rem * 0.9);
      const projectedRemGifts = observedRate * targetRemSec;
      const minEff = Math.max(25, Math.round(state.targetCount * 0.55));
      const liveBaseline = computeAutoTargetForOnline();
      const maxEff = Math.min(6000, Math.round(Math.max(state.targetCount, liveBaseline) * 3.5));
      const desiredEff = Math.max(minEff, Math.min(maxEff, (projectedRemGifts * 100) / remEnergy));
      const prevEff = state.effectiveTarget;
      state.effectiveTarget = state.effectiveTarget + (desiredEff - state.effectiveTarget) * 0.08;
      state.energyAdapted = true;
      effChanged = Math.round(prevEff) !== Math.round(state.effectiveTarget);
    }

    const chargeFrac = Math.max(0, Math.min(1, state.chargeEnergy / 100));
    const paceLead = +(chargeFrac - elapsedFrac).toFixed(3);
    const prev = state.director || NO_DIRECTOR();

    let next;
    if (!state.autoBalance) {
      next = { mode: 'normal', intensity: 1.0, paceLead, label: 'Выкл' };
    } else if (shiftElapsedSec < 25) {
      next = { mode: 'normal', intensity: 1.0, paceLead, label: 'В темпе' };
    } else if (paceLead >= 0.2) {
      const intensity = Math.min(1.55, +(1.25 + (paceLead - 0.2) * 1.1).toFixed(2));
      next = { mode: 'overclock', intensity, paceLead, label: `🔥 Оверклок ×${intensity.toFixed(2)}` };
    } else if (paceLead >= 0.09) {
      const intensity = +(1.1 + (paceLead - 0.09) * 1.15).toFixed(2);
      next = { mode: 'heat', intensity, paceLead, label: `⚡ Ускорение ×${intensity.toFixed(2)}` };
    } else if (paceLead <= -0.12) {
      const intensity = Math.max(0.76, +(0.92 + (paceLead + 0.12) * 0.6).toFixed(2));
      next = { mode: 'boost', intensity, paceLead, label: `✨ Поддержка ×${intensity.toFixed(2)}` };
    } else {
      next = { mode: 'normal', intensity: 1.0, paceLead, label: 'В темпе' };
    }

    const changed =
      effChanged || prev.mode !== next.mode || prev.intensity !== next.intensity || prev.paceLead !== next.paceLead;
    const modeChanged = prev.mode !== next.mode;
    state.director = next;

    if (modeChanged && state.autoBalance && shiftElapsedSec >= 25) {
      if (next.mode === 'overclock') {
        pushEvent(`🎛 ИИ-директор: команда сильно опережает график! Включён ${next.label}`, 'storm');
      } else if (next.mode === 'heat') {
        pushEvent(`🎛 ИИ-директор: ускоряем конвейеры (${next.label})`, 'info');
      } else if (next.mode === 'boost') {
        pushEvent(`🎛 ИИ-директор: помогаем команде нагнать темп (${next.label})`, 'gold');
      } else {
        pushEvent('🎛 ИИ-директор: команда вернулась в идеальный темп!', 'info');
      }
      log.info('DIRECTOR', 'Director mode changed', next);
    }

    if (state.autoBalance && shiftElapsedSec >= 25) {
      if (
        paceLead >= 0.28 &&
        state.virusEnabled &&
        !state.virusAttack.active &&
        chargeFrac < 0.88 &&
        shiftElapsedSec - lastDirectorHeatBossSec >= 120
      ) {
        lastDirectorHeatBossSec = shiftElapsedSec;
        const bossPhase = state.globalDifficulty === 'overdrive' && state.stormPhase1Triggered ? 2 : 1;
        pushEvent('🎛 ИИ-директор выпустил внеочередного Босса для драйва!', 'storm');
        triggerGlobalVirusAttack('director_heat', bossPhase);
      } else if (
        paceLead <= -0.18 &&
        !state.specialOrderActive &&
        !state.virusAttack.active &&
        shiftElapsedSec - lastDirectorBoostSec >= 90
      ) {
        lastDirectorBoostSec = shiftElapsedSec;
        pushEvent('🎛 ИИ-директор запускает золотую помощь (Спецзаказ ×2 на 20с)!', 'gold');
        handleAdminSpecialOrder({ durationSeconds: 20 });
      }
    }

    return changed;
  }

  function triggerVictory(manual = false) {
    if (state.phase === 'VICTORY') return;
    state.phase = 'VICTORY';
    state.paused = false;
    state.overtimeActive = false;
    state.specialOrderActive = false;
    state.specialOrderRemainingSeconds = 0;
    state.virusAttack = NO_VIRUS_ATTACK();
    bossContributors.clear();
    state.virusStealTick = 0;
    resetDirectorAndChallenge();
    state.fotonMonitorClip = 'F_Happy';
    state.shiftsCompleted += 1;
    persistDaily(true);
    state.nominations = computeNominations();
    log.info('SHIFT', 'Victory reached', {
      manual,
      sessionCount: state.sessionCount,
      targetCount: state.targetCount,
      dailyTotal: state.dailyTotal,
      shiftsCompleted: state.shiftsCompleted,
    });

    pushEvent(
      manual
        ? `🎉 Смена завершена! Команда собрала ${state.sessionCount} подарков!`
        : `🎆 КОЛБА ЗАРЯЖЕНА НА 100%! Собрано ${state.sessionCount} подарков — Новый год спасён!`,
      'victory'
    );

    const publicState = buildPublicState();
    broadcast({
      type: 'VICTORY_EVENT',
      sessionCount: state.sessionCount,
      dailyTotal: state.dailyTotal,
      nominations: state.nominations,
      state: publicState,
    });
    broadcast({ type: 'STATE_SYNC', state: publicState });
  }

  // Called after chargeEnergy/sessionCount increases: handles 2-phase overdrive boss
  // (45% & 80%), classic 75% storm, 100% victory, or a plain state broadcast.
  function afterChargeGain() {
    const progressPct = Math.max(0, Math.min(1, state.chargeEnergy / 100));

    if (state.phase === 'PLAYING' && state.virusEnabled && progressPct < 0.99999) {
      if (state.globalDifficulty === 'overdrive') {
        if (!state.stormPhase1Triggered && progressPct >= 0.45 && progressPct < 0.8) {
          state.stormPhase1Triggered = true;
          state.phase = 'FINAL_STORM';
          triggerGlobalVirusAttack('storm', 1);
        } else if (!state.stormPhase2Triggered && progressPct >= 0.8) {
          state.stormPhase1Triggered = true;
          state.stormPhase2Triggered = true;
          state.phase = 'FINAL_STORM';
          triggerGlobalVirusAttack('mega_storm', 2);
        }
      } else if (!state.stormTriggered && progressPct >= state.stormThresholdPct) {
        state.phase = 'FINAL_STORM';
        state.stormTriggered = true;
        triggerGlobalVirusAttack('storm', 1);
      }
    }

    if (progressPct >= 0.99999 && state.phase !== 'VICTORY' && !state.overtimeActive) {
      triggerVictory(false);
    } else {
      broadcastState();
    }
  }

  function buildGiftPayload(player, msg, overrides) {
    return {
      id: overrides.id,
      playerId: player.id,
      playerName: player.name,
      wrapColor: cleanHexColor(msg.wrapColor, player.wrapColor),
      wrapPattern: cleanSlug(msg.wrapPattern, 32, player.wrapPattern),
      boxShape: cleanSlug(msg.boxShape, 32, 'cube'),
      bowShape: cleanSlug(msg.bowShape, 32, 'classic'),
      topper: cleanString(msg.topper, 40, 'none') || 'none',
      pixelStampName: cleanString(msg.pixelStampName, 60, ''),
      innerToy: cleanSlug(msg.innerToy, 40, 'foton_mini'),
      ribbonColor: cleanHexColor(msg.ribbonColor, '#fde047'),
      sticker: cleanSlug(msg.sticker, 32, 'snow'),
      isGold: Boolean(overrides.isGold),
      combo: overrides.combo,
      countAdded: overrides.countAdded,
      isCalibration: Boolean(overrides.isCalibration),
    };
  }

  function giftSpawnedPayload(gift) {
    return {
      type: 'GIFT_SPAWNED',
      isCalibration: gift.isCalibration,
      gift,
      sessionCount: state.sessionCount,
      targetCount: state.targetCount,
      dailyTotal: state.dailyTotal,
      phase: state.phase,
      leaderboard: getSortedLeaderboard(),
    };
  }

  // Final blow to the global Virus boss (by VIRUS_HIT or VIRUS_CLEARED).
  function resolveVirusDefeat(defeatedBy) {
    const defeatedPhase = state.virusAttack.bossPhase || 1;
    const defeatedReason = state.virusAttack.reason || 'manual';
    state.virusAttack = NO_VIRUS_ATTACK();
    bossContributors.clear();
    state.virusStealTick = 0;
    state.fotonMonitorClip = 'F_Happy';
    if (state.phase === 'FINAL_STORM') {
      state.phase = 'PLAYING';
    }

    // Only story bosses ('storm' / 'mega_storm') award a +5% bonus.
    // Manual / director bosses award 0 so teachers/director can pace the shift without accelerating the bar.
    const isStoryBoss = defeatedReason === 'storm' || defeatedReason === 'mega_storm';
    const isOverdriveP1 = state.globalDifficulty === 'overdrive' && defeatedPhase === 1;
    let actualAdded = 0;
    if (isStoryBoss) {
      const bonusPct = 5;
      const bonus = Math.max(1, Math.round(state.effectiveTarget * (bonusPct / 100)));
      if (!state.energyAdapted) {
        const nextCount = Math.min(state.targetCount, state.sessionCount + bonus);
        actualAdded = Math.max(0, nextCount - state.sessionCount);
        state.sessionCount = nextCount;
        syncExactChargeFromSession();
      } else {
        actualAdded = bonus;
        state.sessionCount += bonus;
        applyChargeEnergyDelta(bonusPct);
      }
      if (actualAdded > 0) {
        state.dailyTotal += actualAdded;
        persistDaily();
      }
    }

    pushEvent(
      actualAdded > 0
        ? isOverdriveP1
          ? `🛡️ ${defeatedBy} отбил 1-ю волну Вируса (+${actualAdded})! Он отступил... готовьтесь к трансформации!`
          : defeatedPhase === 2
            ? `🔥 ${defeatedBy} и команда сокрушили МЕГА-ВИРУСА ОМЕГА (+${actualAdded} к заряду колбы)!`
            : `🛡️ ${defeatedBy} добил Вируса! Босс побеждён (+${actualAdded} к заряду колбы)!`
        : `🛡️ ${defeatedBy} и команда отбросили Босса! Конвейер свободен!`,
      actualAdded > 0 ? 'gold' : 'info'
    );
    log.info('VIRUS', 'Boss defeated', {
      defeatedBy,
      defeatedPhase,
      defeatedReason,
      bonusAdded: actualAdded,
      sessionCount: state.sessionCount,
    });
    broadcast({
      type: 'VIRUS_CLEARED',
      defeatedBy,
      defeatedPhase,
      bonusAdded: actualAdded,
    });

    afterChargeGain();
  }

  function resetPlayerProgress() {
    for (const p of players.values()) {
      p.giftsSent = 0;
      p.goldGifts = 0;
      p.virusesFixed = 0;
      p.assists = 0;
      p.currentCombo = 0;
      p.maxCombo = 0;
      p.fastestMs = Infinity;
      p.broken = false;
    }
  }

  // ---------- message handlers ----------

  function handleRegister(ws, msg) {
    const token = cleanToken(msg.playerId || ws.playerId) || 'p_' + Math.random().toString(36).slice(2, 10);
    const cleanName = cleanString(msg.name, 16, 'Инженер') || 'Инженер';
    const wrapColor = cleanHexColor(msg.wrapColor, '#3b82f6');
    const wrapPattern = cleanSlug(msg.wrapPattern, 32, 'stars');
    const clientType =
      ws.role === 'player' || msg.client === 'ue5_laptop' || msg.clientType === 'UE5' ? 'UE5' : 'Web';

    let existing = players.get(token);
    let reclaimed = false;
    if (!existing) {
      const targetName = cleanName.trim().toLowerCase();
      for (const p of players.values()) {
        if (p.registered && !p.online && p.name.trim().toLowerCase() === targetName) {
          players.delete(p.id);
          p.id = token;
          existing = p;
          reclaimed = true;
          break;
        }
      }
    }

    const record = existing || {
      id: token,
      name: cleanName,
      wrapColor,
      wrapPattern,
      clientType,
      difficulty: state.globalDifficulty,
      customDifficulty: false,
      registered: true,
      giftsSent: 0,
      goldGifts: 0,
      virusesFixed: 0,
      assists: 0,
      currentCombo: 0,
      maxCombo: 0,
      fastestMs: Infinity,
      broken: false,
      online: true,
    };

    record.name = cleanName;
    record.wrapColor = wrapColor;
    record.wrapPattern = wrapPattern;
    record.clientType = clientType;
    record.registered = true;
    record.online = true;
    if (!record.customDifficulty) {
      record.difficulty = state.globalDifficulty;
    }

    players.set(token, record);
    ws.playerId = token;

    recalcAutoTarget();
    if (!existing) {
      pushEvent(`👋 К линии подключился инженер ${record.name} (${clientType})`, 'info');
    } else if (reclaimed) {
      pushEvent(`🔄 Инженер ${record.name} вернулся на линию (прогресс сохранён: ${record.giftsSent} 🎁)`, 'info');
    }

    sendSafe(ws, {
      type: 'PLAYER_REGISTERED',
      player: serializePlayer(record),
      preset: DIFFICULTY_PRESETS[record.difficulty] || DIFFICULTY_PRESETS.middle,
      state: buildPublicState(),
    });
    broadcastState();
  }

  function handleGiftCompleted(ws, msg) {
    const p = getPlayerFor(ws);
    if (!p || state.paused) return;

    const countAdded = clampInt(
      Number(msg.countAdded) || (msg.doubleClone ? 2 : 1),
      1,
      2,
      1
    );

    // Calibration Mode during LOBBY: drop a test box into ue_main without
    // incrementing sessionCount or dailyTotal.
    if (state.phase === 'LOBBY') {
      const calGift = buildGiftPayload(p, msg, {
        id: 'cal_' + state.giftSeq++,
        isGold: Boolean(msg.isGold),
        combo: clampInt(msg.combo, 1, 999, 1),
        countAdded,
        isCalibration: true,
      });

      broadcast(
        giftSpawnedPayload(calGift),
        (client) => MAIN_SCREEN_ROLES.has(client.role)
      );

      pushEvent(`🧪 ${p.name} проверил телепорт (калибровка)`, 'info');
      broadcastState();
      return;
    }

    p.giftsSent += 1;
    p.currentCombo = clampInt(msg.combo || p.currentCombo + 1, 1, 999, p.currentCombo + 1);
    if (p.currentCombo > p.maxCombo) p.maxCombo = p.currentCombo;

    const isGold = Boolean(msg.isGold) || p.currentCombo >= 3;
    if (isGold) p.goldGifts += 1;

    const assemblyMs = Number(msg.assemblyMs || 0);
    if (Number.isFinite(assemblyMs) && assemblyMs > 800 && assemblyMs < p.fastestMs) {
      p.fastestMs = assemblyMs;
    }

    pureKidGiftPoints += countAdded;
    state.sessionCount += countAdded;
    state.dailyTotal += countAdded;
    if (!state.energyAdapted) {
      syncExactChargeFromSession();
    } else {
      applyChargeEnergyDelta((countAdded / Math.max(1, state.effectiveTarget)) * 100);
    }
    persistDaily();

    // Advance active Team Mini-Challenge from Foton
    if (state.teamChallenge.active) {
      const countsForChallenge =
        state.teamChallenge.kind === 'gifts' || (state.teamChallenge.kind === 'gold' && isGold);
      if (countsForChallenge) {
        state.teamChallenge.progress += 1;
        if (state.teamChallenge.progress >= state.teamChallenge.target) {
          const rewardPct = state.teamChallenge.rewardPct || 8;
          const kind = state.teamChallenge.kind;
          const bonus = Math.max(1, Math.round(state.effectiveTarget * (rewardPct / 100)));
          state.teamChallenge = NO_TEAM_CHALLENGE();
          state.sessionCount += bonus;
          state.dailyTotal += bonus;
          if (!state.energyAdapted) {
            syncExactChargeFromSession();
          } else {
            applyChargeEnergyDelta(rewardPct);
          }
          persistDaily();
          pushEvent(`🎉 Командный квест Фотона выполнен! Бонус +${bonus} (+${rewardPct}% к колбе)!`, 'gold');
          log.info('CHALLENGE', 'Team challenge completed', { kind, bonus, rewardPct, sessionCount: state.sessionCount });
          broadcast({
            type: 'TEAM_CHALLENGE_DONE',
            kind,
            bonus,
            rewardPct,
          });
        }
      }
    }

    const milestone = Math.floor(state.sessionCount / 50) * 50;
    if (milestone >= 50 && milestone > lastMilestoneLogged) {
      lastMilestoneLogged = milestone;
      log.info('GIFTS', 'Shift gift milestone reached', {
        sessionCount: state.sessionCount,
        targetCount: state.targetCount,
        dailyTotal: state.dailyTotal,
        onlineClients: clients.size,
      });
    }

    const giftPayload = buildGiftPayload(p, msg, {
      id: 'g_' + state.giftSeq++,
      isGold,
      combo: p.currentCombo,
      countAdded,
      isCalibration: false,
    });

    if (!state.virusAttack.active) {
      state.fotonMonitorClip = isGold ? 'F_Happy' : 'F_Wave';
    }

    if (isGold) {
      pushEvent(`✨ ${p.name} отправил ЗОЛОТОЙ подарок (комбо x${p.currentCombo})!`, 'gold');
    } else if (p.giftsSent % 3 === 1) {
      pushEvent(`🎁 ${p.name} телепортировал подарок в колбу!`, 'info');
    }

    pushRecentGift(giftPayload);
    broadcast(giftSpawnedPayload(giftPayload));
    afterChargeGain();
  }

  function handleAssistNeighbor(ws) {
    const helper = getPlayerFor(ws);
    if (!helper) return;

    let clearedSomething = false;
    for (const other of players.values()) {
      if (other.id !== helper.id && other.broken) {
        other.broken = false;
        clearedSomething = true;
      }
    }

    if (state.virusAttack.active) {
      helper.assists = (helper.assists || 0) + 1;
      state.assists += 1;
      pushEvent(`🛡 ${helper.name} прикрыл команду Антивирус-щитом!`, 'info');
      broadcast({ type: 'ASSIST_NEIGHBOR', assistedBy: helper.name, playerName: helper.name });
      // Assist shield never solo-instakills any boss: deals 3 dmg and obeys the Teamwork Shield lock.
      applyBossDamage({ damage: 3, actorId: helper.id, actorName: helper.name, source: 'assist' });
      return;
    }

    if (clearedSomething) {
      helper.assists = (helper.assists || 0) + 1;
      state.assists += 1;
      pushEvent(`🛡 ${helper.name} прикрыл команду Антивирус-щитом!`, 'info');
      broadcast({ type: 'VIRUS_CLEARED', assistedBy: helper.name });
      broadcastState();
    }
  }

  function handleVirusHit(ws, msg) {
    let playerName = 'Экран класса';
    let actorId = null;
    if (MAIN_SCREEN_ROLES.has(ws.role)) {
      if (!state.virusAttack.active) return;
    } else {
      const p = getPlayerFor(ws);
      if (!p) return;
      playerName = p.name;
      actorId = p.id;
      p.broken = false;
      p.virusesFixed += 1;

      if (!state.virusAttack.active) {
        broadcastState();
        return;
      }
    }

    const dmg = clampInt(msg.damage, 1, 3, 1);
    applyBossDamage({ damage: dmg, actorId, actorName: playerName, source: 'hit' });
  }

  function handleVirusCleared(ws) {
    const p = getPlayerFor(ws);
    if (!p) return;
    p.broken = false;
    p.virusesFixed += 1;

    if (state.virusAttack.active) {
      applyBossDamage({ damage: 2, actorId: p.id, actorName: p.name, source: 'repair' });
    } else {
      pushEvent(`🔧 ${p.name} прогнал Вируса со своего конвейера!`, 'info');
      broadcastState();
    }
  }

  function handleAdminStart(msg) {
    // Start is only meaningful from LOBBY (calibration) or after VICTORY.
    if (state.phase !== 'LOBBY' && state.phase !== 'VICTORY') return;

    const reqDur = Number(msg.durationMinutes);
    if (Number.isFinite(reqDur) && reqDur >= 1 && reqDur <= 60) {
      state.durationMinutes = Math.round(reqDur);
      state.durationSeconds = state.durationMinutes * 60;
    }

    // Broadcast SESSION_RESET first so screens clear calibration / previous shift boxes
    broadcast({ type: 'SESSION_RESET', kickPlayers: false, reason: 'shift_start' });

    if (state.phase === 'VICTORY') {
      state.sessionCount = 0;
      state.stormTriggered = false;
      state.stormPhase1Triggered = false;
      state.stormPhase2Triggered = false;
      bossContributors.clear();
      state.nominations = [];
      state.recentGifts = [];
      state.assists = 0;
      resetPlayerProgress();
    }
    state.remainingSeconds = state.durationSeconds;
    state.overtimeActive = false;
    state.specialOrderActive = false;
    state.specialOrderRemainingSeconds = 0;
    state.effectiveTarget = state.targetCount;
    state.chargeEnergy = 0;
    state.energyAdapted = false;
    pureKidGiftPoints = 0;
    resetDirectorAndChallenge();
    state.phase = 'PLAYING';
    state.paused = false;
    state.fotonMonitorClip = 'F_Wave';
    lastMilestoneLogged = Math.floor(state.sessionCount / 50) * 50;
    log.info('SHIFT', 'Shift started', {
      durationMinutes: state.durationMinutes,
      targetCount: state.targetCount,
      difficulty: state.globalDifficulty,
      onlineLaptops: countRoles((c) => LAPTOP_ROLES.has(c.role)),
    });
    pushEvent(`🚀 Конвейеры запущены (${state.durationMinutes} мин)! Начинаем сборку подарков!`, 'info');
    broadcastState();
  }

  function handleAdminSpecialOrder(msg) {
    const dur = clampInt(msg.durationSeconds, 5, 600, 30);
    state.specialOrderActive = true;
    state.specialOrderRemainingSeconds = dur;
    pushEvent(`🎅 СПЕЦЗАКАЗ ДЕДА МОРОЗА (${dur}с): Командный бонус на срочные подарки!`, 'gold');
    broadcast({
      type: 'SPECIAL_ORDER',
      active: true,
      durationSeconds: dur,
      text: `🎅 СПЕЦЗАКАЗ ДЕДА МОРОЗА (${dur}с)!`,
    });
    broadcastState();
  }

  function handleAdminOvertime(msg) {
    if (state.phase !== 'PLAYING' && state.phase !== 'FINAL_STORM' && state.phase !== 'VICTORY') return;
    const addedSec = clampInt(msg.addedSeconds, 30, 3600, 120);
    if (state.phase === 'VICTORY') {
      state.overtimeActive = true;
      state.phase = 'PLAYING';
      state.remainingSeconds = addedSec;
    } else {
      state.remainingSeconds += addedSec;
    }
    // Overtime is bonus time only: durationSeconds/durationMinutes (the base
    // shift length shown in admin) is intentionally NOT inflated.
    state.paused = false;
    state.fotonMonitorClip = 'F_Happy';
    pushEvent(`⏱ ОВЕРТАЙМ +${Math.round(addedSec / 60)} МИН! Бонусная гонка за рекордом!`, 'gold');
    broadcast({
      type: 'OVERTIME_STARTED',
      addedSeconds: addedSec,
      remainingSeconds: state.remainingSeconds,
    });
    broadcastState();
  }

  function sendDifficultyToLaptops(playerId, difficulty) {
    const payload = JSON.stringify({
      type: 'DIFFICULTY_UPDATED',
      difficulty,
      preset: DIFFICULTY_PRESETS[difficulty],
    });
    for (const client of clients) {
      if (!LAPTOP_ROLES.has(client.role) || client.readyState !== 1) continue;
      if (playerId !== null && client.playerId !== playerId) continue;
      try {
        client.send(payload);
      } catch {
        // ignore
      }
    }
  }

  function handleAdminGlobalDifficulty(msg) {
    const diff = DIFFICULTY_PRESETS[msg.difficulty] ? msg.difficulty : 'middle';
    state.globalDifficulty = diff;
    for (const p of players.values()) {
      if (!p.customDifficulty || msg.overrideAll) {
        p.difficulty = diff;
        p.customDifficulty = false;
      }
    }
    // Push updated preset to each laptop (both Web and UE5 -LaptopMode)
    for (const client of clients) {
      if (!LAPTOP_ROLES.has(client.role) || client.readyState !== 1) continue;
      const p = client.playerId ? players.get(client.playerId) : null;
      const eff = p ? p.difficulty : diff;
      sendSafe(client, {
        type: 'DIFFICULTY_UPDATED',
        difficulty: eff,
        preset: DIFFICULTY_PRESETS[eff],
      });
    }
    if (state.autoTarget) recalcAutoTarget();
    pushEvent(`⚙️ Сложность группы: ${DIFFICULTY_PRESETS[diff].label}`, 'info');
    log.info('ADMIN', 'Global difficulty changed', { difficulty: diff, overrideAll: Boolean(msg.overrideAll) });
    broadcastState();
  }

  function handleAdminPlayerDifficulty(msg) {
    const p = players.get(String(msg.playerId));
    if (!p) return;
    const diff = DIFFICULTY_PRESETS[msg.difficulty] ? msg.difficulty : 'middle';
    p.difficulty = diff;
    p.customDifficulty = diff !== state.globalDifficulty;
    sendDifficultyToLaptops(p.id, diff);
    broadcastState();
  }

  function handleAdminSettings(msg) {
    let targetChanged = false;
    if (typeof msg.autoTarget === 'boolean') state.autoTarget = msg.autoTarget;
    if (typeof msg.targetCount === 'number' && Number.isFinite(msg.targetCount) && msg.targetCount >= 5) {
      const nextTarget = clampInt(msg.targetCount, 5, 100000, 60);
      targetChanged = nextTarget !== state.targetCount;
      state.targetCount = nextTarget;
      state.effectiveTarget = nextTarget;
      state.energyAdapted = false;
      state.autoTarget = false;
      syncExactChargeFromSession();
    }
    const setDur = Number(msg.durationMinutes);
    if (Number.isFinite(setDur) && setDur >= 1 && setDur <= 60) {
      state.durationMinutes = Math.round(setDur);
      state.durationSeconds = state.durationMinutes * 60;
      if (state.phase === 'LOBBY') {
        state.remainingSeconds = state.durationSeconds;
      }
    }
    if (state.autoTarget) recalcAutoTarget();
    if (typeof msg.autoBalance === 'boolean') {
      state.autoBalance = msg.autoBalance;
      if (!state.autoBalance) {
        state.director = { mode: 'normal', intensity: 1.0, paceLead: state.director.paceLead || 0, label: 'Выкл' };
      } else {
        updateDirector();
      }
    }
    if (typeof msg.virusEnabled === 'boolean') state.virusEnabled = msg.virusEnabled;
    if (typeof msg.urgentOrdersEnabled === 'boolean') state.urgentOrdersEnabled = msg.urgentOrdersEnabled;

    // Lowering the target mid-shift may cross the storm/victory thresholds.
    if (targetChanged && (state.phase === 'PLAYING' || state.phase === 'FINAL_STORM') && !state.paused) {
      afterChargeGain();
    } else {
      broadcastState();
    }
  }

  function handleAdminAdjustCharge(msg) {
    if (state.phase !== 'PLAYING' && state.phase !== 'FINAL_STORM') return;
    const baseTarget = Math.max(1, Math.round(state.effectiveTarget || state.targetCount));
    let amount = 0;
    let deltaPctVal = null;
    if (typeof msg.deltaGifts === 'number' && Number.isFinite(msg.deltaGifts) && msg.deltaGifts !== 0) {
      amount = clampInt(msg.deltaGifts, -100000, 100000, 0);
    } else if (typeof msg.deltaPct === 'number' && Number.isFinite(msg.deltaPct) && msg.deltaPct !== 0) {
      const pct = Math.min(100, Math.max(-100, msg.deltaPct));
      deltaPctVal = pct;
      const mag = Math.max(1, Math.round((baseTarget * Math.abs(pct)) / 100));
      amount = pct > 0 ? mag : -mag;
    }
    if (amount === 0) return;

    if (amount > 0) {
      state.sessionCount += amount;
      state.dailyTotal += amount;
      if (!state.energyAdapted) {
        syncExactChargeFromSession();
      } else {
        applyChargeEnergyDelta(deltaPctVal !== null ? deltaPctVal : (amount / baseTarget) * 100);
      }
      persistDaily();

      const bonusGift = {
        id: 'bonus_' + state.giftSeq++,
        playerId: 'foton_bonus',
        playerName: 'Фотон (Бонус)',
        wrapColor: '#38bdf8',
        wrapPattern: 'stars',
        boxShape: 'cube',
        innerToy: 'foton_mini',
        ribbonColor: '#fde047',
        sticker: 'star',
        isGold: true,
        combo: 3,
        countAdded: amount,
        isCalibration: false,
      };

      if (!state.virusAttack.active) {
        state.fotonMonitorClip = 'F_Happy';
      }

      pushEvent(`✨ Фотон помог команде! +${amount} подарков к заряду колбы`, 'gold');

      pushRecentGift(bonusGift);
      broadcast(giftSpawnedPayload(bonusGift), (client) => MAIN_SCREEN_ROLES.has(client.role));
      afterChargeGain();
    } else {
      const stolen = Math.abs(amount);
      state.sessionCount = Math.max(0, state.sessionCount - stolen);
      if (!state.energyAdapted) {
        syncExactChargeFromSession();
      } else {
        applyChargeEnergyDelta(deltaPctVal !== null ? deltaPctVal : -(stolen / baseTarget) * 100);
      }
      pushEvent(`👾 Вирус открыл портал и украл ${stolen} подарков заряда!`, 'virus');

      broadcast(
        {
          type: 'VIRUS_STEAL',
          amount: stolen,
          count: 2,
          sessionCount: state.sessionCount,
          targetCount: state.targetCount,
        },
        (client) => MAIN_SCREEN_ROLES.has(client.role) || LAPTOP_ROLES.has(client.role)
      );
      broadcastState();
    }
  }

  function handleAdminResetSession(ws, msg) {
    state.phase = 'LOBBY';
    state.paused = false;
    state.sessionCount = 0;
    state.effectiveTarget = state.targetCount;
    state.chargeEnergy = 0;
    state.energyAdapted = false;
    pureKidGiftPoints = 0;
    state.stormTriggered = false;
    state.stormPhase1Triggered = false;
    state.stormPhase2Triggered = false;
    state.remainingSeconds = state.durationSeconds;
    state.specialOrderActive = false;
    state.specialOrderRemainingSeconds = 0;
    state.overtimeActive = false;
    state.assists = 0;
    state.virusAttack = NO_VIRUS_ATTACK();
    bossContributors.clear();
    state.virusStealTick = 0;
    resetDirectorAndChallenge();
    state.fotonMonitorClip = 'F_Idle';
    state.nominations = [];
    state.recentEvents = [];
    state.recentGifts = [];
    lastMilestoneLogged = 0;
    log.info('SHIFT', 'Session reset', { kickPlayers: Boolean(msg.kickPlayers) });

    if (msg.kickPlayers) {
      state.groupEpoch = makeGroupEpoch();
      players.clear();
      for (const c of clients) c.playerId = null;
      broadcast({ type: 'SESSION_RESET', kickPlayers: true, groupEpoch: state.groupEpoch });
    } else {
      resetPlayerProgress();
      broadcast({ type: 'SESSION_RESET', kickPlayers: false });
    }
    recalcAutoTarget();
    pushEvent('🔄 Готовы к новой смене инженеров! Дневной счёт сохранён.', 'info');
    broadcastState();
  }

  function getPlayerFor(ws) {
    return ws.playerId ? players.get(ws.playerId) : undefined;
  }

  function handleMessage(ws, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    const type = msg.type;

    if (type === 'CLIENT_PERF') {
      const nowMs = Date.now();
      if (ws.lastPerfLogAt && nowMs - ws.lastPerfLogAt < 10000) return;
      ws.lastPerfLogAt = nowMs;
      log.warn('CLIENT_PERF', `Low FPS reported by ${ws.role}`, {
        role: ws.role,
        playerId: ws.playerId || undefined,
        fps: clampInt(msg.fps, 0, 240, 0),
        frameMs: Math.round(clampInt(Number(msg.frameMs) * 10, 0, 50000, 0)) / 10,
        physicsMs: Math.round(clampInt(Number(msg.physicsMs) * 10, 0, 50000, 0)) / 10,
        renderMs: Math.round(clampInt(Number(msg.renderMs) * 10, 0, 50000, 0)) / 10,
        boxes: clampInt(msg.boxes, 0, 500, 0),
        particles: clampInt(msg.particles, 0, 10000, 0),
        sessionCount: state.sessionCount,
      });
      return;
    }

    if (type === 'CLIENT_ERROR') {
      const nowMs = Date.now();
      if (ws.lastClientErrAt && nowMs - ws.lastClientErrAt < 1500) return;
      ws.lastClientErrAt = nowMs;
      log.error('CLIENT_ERROR', cleanString(msg.message, 220, 'Client error'), {
        role: ws.role,
        playerId: ws.playerId || undefined,
        source: cleanString(msg.source, 160, ''),
        line: clampInt(msg.line, 0, 100000, 0),
        col: clampInt(msg.col, 0, 100000, 0),
        stack: cleanString(msg.stack, 320, ''),
      });
      return;
    }

    // Only the authenticated teacher panel (role=admin) may issue admin commands.
    if (type.startsWith('ADMIN_')) {
      if (ws.role !== 'admin' || !ws.adminAuthed) return;
    } else if (type === 'VIRUS_HIT') {
      if (!LAPTOP_ROLES.has(ws.role) && !MAIN_SCREEN_ROLES.has(ws.role)) return;
    } else if (PLAYER_MESSAGE_TYPES.has(type)) {
      if (!LAPTOP_ROLES.has(ws.role)) return;
    }

    switch (type) {
      case 'REGISTER':
      case 'REGISTER_PLAYER':
        handleRegister(ws, msg);
        break;
      case 'GIFT_COMPLETED':
      case 'SUBMIT_GIFT':
        handleGiftCompleted(ws, msg);
        break;
      case 'ASSIST_NEIGHBOR':
        handleAssistNeighbor(ws);
        break;
      case 'VIRUS_BROKEN_STATE': {
        const p = getPlayerFor(ws);
        if (!p) return;
        p.broken = Boolean(msg.broken);
        broadcastState();
        break;
      }
      case 'VIRUS_HIT':
        handleVirusHit(ws, msg);
        break;
      case 'VIRUS_CLEARED':
      case 'VIRUS_FIXED':
        handleVirusCleared(ws);
        break;
      case 'ORDER_EXPIRED': {
        const p = getPlayerFor(ws);
        if (!p || state.paused || (state.phase !== 'PLAYING' && state.phase !== 'FINAL_STORM')) break;
        const baseTarget = Math.max(1, state.effectiveTarget || state.targetCount);
        const penalty = Math.max(1, Math.min(4, Math.round(baseTarget * 0.01)));
        const prev = state.sessionCount;
        state.sessionCount = Math.max(0, state.sessionCount - penalty);
        const lost = prev - state.sessionCount;
        if (lost > 0) {
          if (!state.energyAdapted) {
            syncExactChargeFromSession();
          } else {
            applyChargeEnergyDelta(-(lost / baseTarget) * 100);
          }
          pushEvent(`⏰ ${p.name} не успел собрать заказ (−${lost} к заряду колбы)`, 'virus');
          log.info('ORDER', 'Order expired penalty', { playerName: p.name, lost, sessionCount: state.sessionCount });
        }
        p.currentCombo = 0;
        broadcastState();
        break;
      }

      // === TEACHER ADMIN COMMANDS ===
      case 'ADMIN_START':
        handleAdminStart(msg);
        break;
      case 'ADMIN_SPECIAL_ORDER':
        handleAdminSpecialOrder(msg);
        break;
      case 'ADMIN_OVERTIME':
        handleAdminOvertime(msg);
        break;
      case 'ADMIN_TOGGLE_PAUSE':
        // Pause only makes sense while a shift is actually running.
        if (state.phase !== 'PLAYING' && state.phase !== 'FINAL_STORM') break;
        state.paused = !state.paused;
        log.info('SHIFT', state.paused ? 'Shift paused' : 'Shift resumed', { sessionCount: state.sessionCount });
        pushEvent(state.paused ? '⏸ Игра поставлена на паузу преподавателем' : '▶️ Игра продолжена!', 'info');
        broadcastState();
        break;
      case 'ADMIN_SET_GLOBAL_DIFFICULTY':
        handleAdminGlobalDifficulty(msg);
        break;
      case 'ADMIN_SET_PLAYER_DIFFICULTY':
        handleAdminPlayerDifficulty(msg);
        break;
      case 'ADMIN_SET_SETTINGS':
        handleAdminSettings(msg);
        break;
      case 'ADMIN_TRIGGER_VIRUS':
        if (state.phase === 'PLAYING' || state.phase === 'FINAL_STORM') {
          const reqPhase = msg.bossPhase === 2 ? 2 : 1;
          if (!state.virusAttack.active || (reqPhase === 2 && state.virusAttack.bossPhase !== 2)) {
            triggerGlobalVirusAttack(reqPhase === 2 ? 'mega_storm' : 'manual', reqPhase);
          }
        }
        break;
      case 'ADMIN_TRIGGER_VICTORY':
        triggerVictory(true);
        break;
      case 'ADMIN_ADJUST_CHARGE':
        handleAdminAdjustCharge(msg);
        break;
      case 'ADMIN_RESET_SESSION':
        handleAdminResetSession(ws, msg);
        break;
      case 'ADMIN_RESET_DAILY':
        state.dailyTotal = 0;
        state.shiftsCompleted = 0;
        persistDaily(true);
        log.info('ADMIN', 'Daily counters reset');
        broadcastState();
        break;
      case 'ADMIN_RELOAD_CLIENTS':
        log.info('ADMIN', 'Reloading all client screens', { clients: clients.size });
        pushEvent('🔄 Преподаватель обновил экраны класса', 'info');
        broadcast({ type: 'FORCE_RELOAD', reason: 'admin' }, (c) => c.role !== 'admin');
        broadcastState();
        break;
      default:
        break;
    }
  }

  // ---------- connection lifecycle ----------

  function addClient(ws, rawRole, meta = {}) {
    const role = rawRole || 'laptop';
    ws.role = KNOWN_ROLES.has(role) ? role : 'unknown';
    ws.playerId = null;
    ws.adminAuthed =
      ws.role !== 'admin'
        ? false
        : Boolean(!adminPin || meta.isLocal || (meta.pin && String(meta.pin) === String(adminPin)));
    clients.add(ws);

    if (ws.role === 'admin' && !ws.adminAuthed) {
      sendSafe(ws, { type: 'ADMIN_AUTH_REQUIRED' });
      return;
    }

    const welcomePayload = {
      type: 'WELCOME',
      role: ws.role,
      state: buildPublicState(),
    };
    if (MAIN_SCREEN_ROLES.has(ws.role)) {
      welcomePayload.recentGifts = state.recentGifts;
    }
    sendSafe(ws, welcomePayload);
    broadcastState();
  }

  function removeClient(ws) {
    clients.delete(ws);
    if (ws.playerId && players.has(ws.playerId)) {
      let stillConnected = false;
      for (const c of clients) {
        if (c.playerId === ws.playerId) {
          stillConnected = true;
          break;
        }
      }
      if (!stillConnected) {
        players.get(ws.playerId).online = false;
        recalcAutoTarget();
      }
    }
    broadcastState();
  }

  // 1-second shift timer & Santa Special Order countdown.
  function tick() {
    let dirty = false;

    if ((state.phase === 'PLAYING' || state.phase === 'FINAL_STORM') && !state.paused) {
      shiftElapsedSec += 1;

      if (state.virusAttack.active) {
        const stealInterval = state.virusAttack.bossPhase === 2 ? 9 : 11;
        state.virusStealTick += 1;
        if (state.virusStealTick >= stealInterval) {
          state.virusStealTick = 0;
          const stealAmount = Math.max(1, Math.round(state.effectiveTarget * 0.015));
          if (state.sessionCount > 0) {
            const actualStolen = Math.min(state.sessionCount, stealAmount);
            state.sessionCount = Math.max(0, state.sessionCount - actualStolen);
            if (!state.energyAdapted) {
              syncExactChargeFromSession();
            } else {
              applyChargeEnergyDelta(-1.5);
            }
            log.info('VIRUS', 'Auto-steal triggered', {
              amount: actualStolen,
              bossPhase: state.virusAttack.bossPhase || 1,
              sessionCount: state.sessionCount,
            });
            pushEvent(`👾 Вирус потянул −${actualStolen} подарков из колбы! Добейте его!`, 'virus');
            broadcast({
              type: 'VIRUS_STEAL',
              amount: actualStolen,
              count: Math.min(3, Math.max(1, Math.round(actualStolen / 3))),
              sessionCount: state.sessionCount,
              targetCount: state.targetCount,
            });
            dirty = true;
          }
        }
      }

      if (state.remainingSeconds > 0) {
        state.remainingSeconds -= 1;
        dirty = true;
        if (state.remainingSeconds <= 0) {
          triggerVictory(true);
          return;
        }
      }

      if (updateDirector()) {
        dirty = true;
      }

      // Team Mini-Challenge lifecycle
      if (state.teamChallenge.active) {
        state.teamChallenge.remainingSeconds = Math.max(0, state.teamChallenge.remainingSeconds - 1);
        dirty = true;
        if (state.teamChallenge.remainingSeconds <= 0) {
          state.teamChallenge = NO_TEAM_CHALLENGE();
          pushEvent('⏰ Командный квест Фотона истёк. Скоро будет новый!', 'info');
          broadcast({ type: 'TEAM_CHALLENGE', active: false });
        }
      } else if (state.phase === 'PLAYING' && !state.virusAttack.active && state.remainingSeconds > 45) {
        challengeCooldownSec -= 1;
        if (challengeCooldownSec <= 0) {
          challengeCooldownSec = 155;
          const kind = nextChallengeKind;
          nextChallengeKind = kind === 'gifts' ? 'gold' : 'gifts';
          const activeLaptops = Math.max(
            1,
            Array.from(players.values()).filter((p) => p.registered && p.online).length
          );
          const target =
            kind === 'gifts'
              ? Math.max(3, Math.round(activeLaptops * 1.4))
              : Math.max(2, Math.round(activeLaptops * 0.7));
          const title =
            kind === 'gifts'
              ? `🎯 Квест Фотона: ${target} подарков за 30с (+8%!)`
              : `✨ Золотой квест: ${target} золотых за 30с (+8%!)`;
          state.teamChallenge = {
            active: true,
            kind,
            target,
            progress: 0,
            remainingSeconds: 30,
            title,
            rewardPct: 8,
          };
          pushEvent(title, 'gold');
          log.info('CHALLENGE', 'Team challenge started', state.teamChallenge);
          broadcast({
            type: 'TEAM_CHALLENGE',
            active: true,
            challenge: { ...state.teamChallenge },
          });
          dirty = true;
        }
      }
    }

    if (state.specialOrderActive && !state.paused) {
      if (state.specialOrderRemainingSeconds > 0) {
        state.specialOrderRemainingSeconds -= 1;
        dirty = true;
      }
      if (state.specialOrderRemainingSeconds <= 0) {
        state.specialOrderActive = false;
        state.specialOrderRemainingSeconds = 0;
        pushEvent('✅ Спецзаказ Деда Мороза завершён!', 'info');
        broadcast({ type: 'SPECIAL_ORDER', active: false });
        dirty = true;
      }
    }

    if (dirty) {
      broadcastState();
    }
  }

  function getMetrics() {
    const broadcasts = broadcastCountSinceTick;
    broadcastCountSinceTick = 0;
    return {
      phase: state.phase,
      clients: clients.size,
      players: players.size,
      sessionCount: state.sessionCount,
      dailyTotal: state.dailyTotal,
      broadcasts,
    };
  }

  return {
    addClient,
    removeClient,
    handleMessage,
    tick,
    buildPublicState,
    getMetrics,
  };
}

module.exports = { createRoom };
