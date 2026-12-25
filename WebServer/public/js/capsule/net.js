// Copyright NekrasovLE. All Rights Reserved.
// Live WebSocket integration matching WebServer/server.js

import { appState, particles, setFotonPose } from './config.js';
import {
  setVirusState,
  spawnFloatingText,
  spawnGiftBox,
  triggerVirusHit,
  triggerVirusSteal,
} from './physics.js';
import { layout } from './config.js';

let ws = null;
let wsReconnectTimer = null;
let lastBootId = '';
let errHooksAttached = false;

function attachClientErrorReporter() {
  if (errHooksAttached) return;
  errHooksAttached = true;
  window.addEventListener('error', (ev) => {
    const err = ev && ev.error;
    sendWsMessage({
      type: 'CLIENT_ERROR',
      message: (ev && ev.message) || (err && err.message) || 'Window error',
      source: (ev && ev.filename) || '',
      line: Number(ev && ev.lineno) || 0,
      col: Number(ev && ev.colno) || 0,
      stack: err && err.stack ? String(err.stack).slice(0, 320) : '',
    });
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev && ev.reason;
    sendWsMessage({
      type: 'CLIENT_ERROR',
      message: reason ? String(reason.message || reason) : 'Unhandled rejection',
      source: 'unhandledrejection',
      line: 0,
      col: 0,
      stack: reason && reason.stack ? String(reason.stack).slice(0, 320) : '',
    });
  });
}
attachClientErrorReporter();

let netCallbacks = {
  updateHudDom: () => {},
  showAssistToast: () => {},
  triggerCelebration: () => {},
  clearCelebration: () => {},
  renderNominations: () => {},
  stopDemoTimers: () => {},
};

export function applyServerState(s) {
  if (!s) return;

  // Any state frame coming from the connected server is authoritative —
  // including a fresh LOBBY after a server restart. Showing stale demo data
  // just because the lobby is empty would hide the real state indefinitely.
  const hasLiveActivity = appState.connected || appState.demoMode === false ||
    (Array.isArray(s.leaderboard) && s.leaderboard.length > 0) ||
    Number(s.sessionCount || 0) > 0 ||
    s.phase === 'PLAYING' ||
    s.phase === 'FINAL_STORM' ||
    s.phase === 'VICTORY';

  if (hasLiveActivity) {
    const wasDemo = appState.demoMode;
    const prevSessionCount = appState.sessionCount;
    const prevVirusActive = appState.virusHook.active;
    const prevVirusHp = appState.virusHook.hp;

    if (appState.demoMode) {
      appState.demoMode = false;
      netCallbacks.stopDemoTimers();
      particles.giftBoxes.length = 0;
      particles.stolenBoxes.length = 0;
      appState.demoPlayers.clear();
      netCallbacks.clearCelebration();
      setVirusState(false, 0, 0, 'none', true);
    }
    appState.phase = s.phase || 'LOBBY';
    appState.sessionCount = Math.max(0, Number(s.sessionCount) || 0);
    const nextTarget = Number(s.targetCount);
    appState.targetCount = Number.isFinite(nextTarget) && nextTarget > 0 ? nextTarget : 60;
    appState.autoBalance = s.autoBalance !== false;
    if (Number.isFinite(Number(s.progressPct))) {
      appState.progressPct = Math.max(0, Math.min(100, Number(s.progressPct)));
    } else {
      appState.progressPct = appState.targetCount > 0 ? Math.min(100, Math.round((appState.sessionCount / appState.targetCount) * 100)) : 0;
    }
    const nextRemaining = Number(s.remainingSeconds);
    appState.remainingSeconds = Number.isFinite(nextRemaining) ? Math.max(0, nextRemaining) : 600;
    appState.specialOrderActive = Boolean(s.specialOrderActive);
    appState.teamChallenge = s.teamChallenge && s.teamChallenge.active ? s.teamChallenge : null;
    appState.leaderboard = Array.isArray(s.leaderboard) ? s.leaderboard : [];
    if (Array.isArray(s.nominations)) {
      appState.nominations = s.nominations;
    }

    // Detect charge drop (chargeDelta < 0) if VIRUS_STEAL event wasn't received directly
    const chargeDelta = appState.sessionCount - prevSessionCount;
    if (!wasDemo && chargeDelta < 0 && s.phase !== 'LOBBY' && performance.now() - appState.virusAnim.lastStealAt > 650) {
      triggerVirusSteal(Math.abs(chargeDelta));
    }

    if (s.virusAttack) {
      const nextHp = Math.max(0, Number(s.virusAttack.hp) || 0);
      const nextMaxHp = Math.max(0, Number(s.virusAttack.maxHp) || 0);
      // If Boss HP dropped via STATE_SYNC without a preceding VIRUS_HIT message, fire lightning VFX
      if (
        prevVirusActive &&
        s.virusAttack.active &&
        nextHp < prevVirusHp &&
        performance.now() - appState.virusAnim.lastHitAt > 250
      ) {
        triggerVirusHit(Math.max(1, prevVirusHp - nextHp), '', false);
      }
      setVirusState(Boolean(s.virusAttack.active), nextHp, nextMaxHp, s.virusAttack.reason, false, {
        bossPhase: s.virusAttack.bossPhase,
        contributorsCount: s.virusAttack.contributorsCount,
        requiredContributors: s.virusAttack.requiredContributors,
        teamReady: s.virusAttack.teamReady,
      });
    } else if (s.phase === 'FINAL_STORM') {
      setVirusState(true, 10, 10, 'storm');
    } else {
      setVirusState(false, 0, 0, 'none');
    }

    if (s.phase === 'VICTORY' && !appState.victoryActive) {
      netCallbacks.triggerCelebration(`Собрано ${appState.sessionCount} подарков — Новый год спасён!`, appState.nominations);
    } else if (s.phase === 'VICTORY' && appState.victoryActive && Array.isArray(s.nominations) && s.nominations.length > 0) {
      netCallbacks.renderNominations(s.nominations);
    } else if (s.phase !== 'VICTORY' && appState.victoryActive) {
      netCallbacks.clearCelebration();
    }

    netCallbacks.updateHudDom();
  }
}

export function sendWsMessage(payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function scheduleWsReconnect() {
  if (wsReconnectTimer) return;
  wsReconnectTimer = setTimeout(() => {
    wsReconnectTimer = null;
    connectWebSocket();
  }, 3000);
}

export function connectWebSocket(callbacks) {
  if (callbacks) {
    netCallbacks = { ...netCallbacks, ...callbacks };
  }
  if (location.protocol === 'file:') return;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws?role=ue_main`;

  try {
    ws = new WebSocket(url);
  } catch {
    appState.connected = false;
    netCallbacks.updateHudDom();
    scheduleWsReconnect();
    return;
  }

  ws.addEventListener('open', () => {
    appState.connected = true;
    netCallbacks.updateHudDom();
  });

  ws.addEventListener('message', (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'FORCE_RELOAD':
        location.reload();
        return;

      case 'WELCOME':
        if (msg.state && msg.state.serverBootId) {
          const incomingBoot = String(msg.state.serverBootId);
          if (lastBootId && lastBootId !== incomingBoot && msg.state.phase === 'LOBBY') {
            location.reload();
            return;
          }
          lastBootId = incomingBoot;
        }
      case 'STATE_SYNC':
      case 'STATE_UPDATE':
        applyServerState(msg.state || msg);
        if (
          msg.type === 'WELCOME' &&
          particles.giftBoxes.length === 0 &&
          Array.isArray(msg.recentGifts) &&
          msg.recentGifts.length > 0
        ) {
          msg.recentGifts.forEach((g) => {
            spawnGiftBox({
              id: g.id,
              playerName: g.playerName || 'Инженер',
              wrapColor: g.wrapColor,
              wrapPattern: g.wrapPattern,
              ribbonColor: g.ribbonColor,
              bowStyle: g.bowStyle !== undefined ? g.bowStyle : g.bowShape !== undefined ? g.bowShape : g.bow,
              topper: g.topper !== undefined && g.topper !== null ? g.topper : g.sticker,
              innerToy: g.innerToy,
              isGold: Boolean(g.isGold),
            });
          });
        }
        break;

      case 'GIFT_SPAWNED':
      case 'GIFT_SENT': {
        if (appState.demoMode) {
          appState.demoMode = false;
          netCallbacks.stopDemoTimers();
          netCallbacks.clearCelebration();
          setVirusState(false, 0, 0, 'none', true);
          particles.giftBoxes.length = 0;
          particles.stolenBoxes.length = 0;
          appState.demoPlayers.clear();
        }
        const g = msg.gift || msg;
        spawnGiftBox({
          id: g.id,
          playerName: g.playerName || 'Инженер',
          wrapColor: g.wrapColor,
          wrapPattern: g.wrapPattern,
          ribbonColor: g.ribbonColor,
          bowStyle: g.bowStyle !== undefined ? g.bowStyle : g.bowShape !== undefined ? g.bowShape : g.bow,
          topper: g.topper !== undefined && g.topper !== null ? g.topper : g.sticker,
          innerToy: g.innerToy,
          isGold: Boolean(g.isGold),
        });
        if (typeof msg.sessionCount === 'number' && Number.isFinite(msg.sessionCount)) {
          appState.sessionCount = Math.max(0, msg.sessionCount);
        }
        if (typeof msg.targetCount === 'number' && Number.isFinite(msg.targetCount)) {
          appState.targetCount = Math.max(1, msg.targetCount);
        }
        if (Array.isArray(msg.leaderboard)) appState.leaderboard = msg.leaderboard;
        netCallbacks.updateHudDom();
        break;
      }

      case 'VIRUS_HIT_FX':
      case 'VIRUS_HIT': {
        const hasHp = typeof msg.hp === 'number' && Number.isFinite(msg.hp);
        const prevHp = Number(appState.virusHook.hp) || 0;
        const fallbackDmg = hasHp ? Math.max(1, prevHp - msg.hp) : 1;
        const dmg = Math.max(1, Number(msg.damage) || fallbackDmg);
        const hitter = msg.playerName || msg.name || '';
        const meta = {
          bossPhase: msg.bossPhase !== undefined ? msg.bossPhase : appState.virusHook.bossPhase,
          contributorsCount: msg.contributorsCount !== undefined ? msg.contributorsCount : appState.virusHook.contributorsCount,
          requiredContributors: msg.requiredContributors !== undefined ? msg.requiredContributors : appState.virusHook.requiredContributors,
          teamReady: msg.teamReady !== undefined ? msg.teamReady : appState.virusHook.teamReady,
        };
        if (msg.blockedByTeamShield) {
          spawnFloatingText(
            layout.virus.cx,
            layout.virus.cy - layout.virus.height * 0.42,
            `НУЖНА КОМАНДА! (${meta.contributorsCount}/${meta.requiredContributors})`,
            '#ffd54f'
          );
        } else {
          triggerVirusHit(dmg, hitter, !hasHp);
        }
        if (hasHp) {
          setVirusState(
            msg.hp > 0,
            Math.max(0, msg.hp),
            Number(msg.maxHp || appState.virusHook.maxHp || 10),
            appState.virusHook.reason || 'storm',
            false,
            meta
          );
        }
        break;
      }

      case 'VIRUS_STEAL': {
        const stolenAmt = Math.max(1, Number(msg.amount || 2));
        if (typeof msg.sessionCount === 'number') appState.sessionCount = msg.sessionCount;
        if (typeof msg.targetCount === 'number') appState.targetCount = Math.max(1, msg.targetCount);
        triggerVirusSteal(stolenAmt);
        netCallbacks.updateHudDom();
        break;
      }

      case 'ASSIST_NEIGHBOR': {
        netCallbacks.showAssistToast(msg.playerName || msg.assistedBy || msg.name || 'Инженер');
        break;
      }

      case 'VICTORY_EVENT':
      case 'VICTORY':
        if (typeof msg.sessionCount === 'number') appState.sessionCount = msg.sessionCount;
        netCallbacks.triggerCelebration(
          `Собрано ${appState.sessionCount} подарков — Новый год спасён!`,
          Array.isArray(msg.nominations) ? msg.nominations : appState.nominations
        );
        netCallbacks.updateHudDom();
        break;

      case 'SESSION_RESET':
        appState.demoMode = false;
        particles.giftBoxes.length = 0;
        particles.stolenBoxes.length = 0;
        appState.sessionCount = 0;
        appState.progressPct = 0;
        appState.teamChallenge = null;
        appState.nominations = [];
        netCallbacks.clearCelebration();
        setVirusState(false, 0, 0, 'none', true);
        netCallbacks.updateHudDom();
        break;

      case 'VIRUS_SABOTAGE': {
        const sabotageMax = Math.max(1, Number(msg.maxHp) || appState.virusHook.maxHp || 10);
        const sabotageHp = Number.isFinite(Number(msg.hp)) ? Math.max(1, Number(msg.hp)) : sabotageMax;
        setVirusState(true, sabotageHp, sabotageMax, msg.reason || 'storm', false, {
          bossPhase: msg.bossPhase,
          contributorsCount: msg.contributorsCount,
          requiredContributors: msg.requiredContributors,
          teamReady: Boolean(msg.teamReady),
        });
        break;
      }

      case 'VIRUS_CLEARED':
        if (msg.assistedBy) {
          netCallbacks.showAssistToast(msg.assistedBy);
        }
        setVirusState(false, 0, 0, 'none', true);
        setFotonPose('wave', 2.2);
        break;

      case 'SPECIAL_ORDER':
        appState.specialOrderActive = Boolean(msg.active);
        if (msg.active) setFotonPose('point', 3.0);
        break;

      case 'TEAM_CHALLENGE':
        appState.teamChallenge = msg.active && msg.challenge ? msg.challenge : null;
        if (msg.active) setFotonPose('point', 2.8);
        netCallbacks.updateHudDom();
        break;

      case 'TEAM_CHALLENGE_DONE':
        appState.teamChallenge = null;
        netCallbacks.showAssistToast(`Квест выполнен! +${Number(msg.bonus) || 1} подарков!`);
        setFotonPose('fly', 2.8);
        netCallbacks.updateHudDom();
        break;

      default:
        break;
    }
  });

  ws.addEventListener('close', () => {
    appState.connected = false;
    netCallbacks.updateHudDom();
    ws = null;
    scheduleWsReconnect();
  });

  ws.addEventListener('error', () => {
    try {
      ws.close();
    } catch {
      // ignore
    }
  });
}
