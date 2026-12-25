// Copyright NekrasovLE. All Rights Reserved.
// Lightweight synthesized WebAudio SFX engine for Foton Gift Factory Workshop

const MUTE_STORAGE_KEY = 'gf_audio_muted';

function readMutedFlag() {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMutedFlag(muted) {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // storage may be unavailable (private mode) — mute simply won't persist
  }
}

class WorkshopAudio {
  constructor() {
    this.ctx = null;
    this.muted = readMutedFlag();
    this._chargeOsc = null;
    this._chargeGain = null;

    // Browsers keep a lazily-created AudioContext suspended until a user
    // gesture. Unlock it on the first pointer/key gesture so sounds triggered
    // by server pushes do not pile up at t=0 and burst all at once later.
    if (typeof window !== 'undefined' && window.addEventListener) {
      const unlock = () => {
        const ctx = this._ensureCtx();
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
      };
      window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
      window.addEventListener('keydown', unlock, { capture: true, passive: true });
    }
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(val) {
    this.muted = Boolean(val);
    writeMutedFlag(this.muted);
    if (this.muted) this.stopChargeHum(false);
    return this.muted;
  }

  toggleMute() {
    const next = this.setMuted(!this.muted);
    if (!next) this.click();
    return next;
  }

  _tone(freq, startOffset, duration, type = 'sine', peakGain = 0.08, endFreq = null) {
    const ctx = this._ensureCtx();
    // Do not schedule notes into a frozen/suspended timeline: they would all
    // accumulate at ctx.currentTime and fire together on the first click.
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  click() {
    this._tone(680, 0, 0.045, 'triangle', 0.055, 520);
  }

  select() {
    this._tone(587.33, 0, 0.06, 'sine', 0.06, 783.99);
    this._tone(880, 0.035, 0.08, 'triangle', 0.04);
  }

  startShift() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this._tone(n, i * 0.065, 0.22, 'triangle', 0.075);
      this._tone(n * 2, i * 0.065, 0.14, 'sine', 0.025);
    });
  }

  stationHit(stepIndex = 0, isPerfect = false) {
    const baseNotes = [523.25, 659.25, 783.99];
    const base = baseNotes[stepIndex % baseNotes.length];

    // Soft pneumatic holo-beam sweep
    this._tone(240, 0, 0.11, 'sine', 0.05, 480);
    // Crisp confirmation chime
    this._tone(base, 0.02, 0.16, 'triangle', 0.08);
    this._tone(base * 1.5, 0.06, 0.18, 'sine', 0.055);

    if (isPerfect) {
      // Extra golden sparkle chord
      this._tone(base * 2, 0.09, 0.24, 'sine', 0.06);
      this._tone(base * 2.5, 0.14, 0.22, 'triangle', 0.04);
    }
  }

  wrong() {
    this._tone(220, 0, 0.11, 'sawtooth', 0.045, 165);
    this._tone(160, 0.07, 0.14, 'triangle', 0.06, 125);
  }

  shred() {
    this._tone(180, 0, 0.14, 'sawtooth', 0.05, 85);
    this._tone(130, 0.08, 0.2, 'sawtooth', 0.04, 60);
  }

  portalSend(isGold = false) {
    // Sci-fi teleport shimmer
    this._tone(420, 0, 0.18, 'sine', 0.06, 1260);
    this._tone(630, 0.04, 0.22, 'triangle', 0.05, 1480);

    if (isGold) {
      const fanfare = [783.99, 987.77, 1174.66, 1567.98];
      fanfare.forEach((f, idx) => {
        this._tone(f, 0.08 + idx * 0.055, 0.26, 'triangle', 0.065);
      });
    } else {
      this._tone(880, 0.09, 0.2, 'sine', 0.055);
      this._tone(1174.66, 0.15, 0.22, 'sine', 0.05);
    }
  }

  shield() {
    this._tone(330, 0, 0.18, 'sine', 0.07, 660);
    this._tone(495, 0.06, 0.24, 'triangle', 0.065, 990);
    this._tone(880, 0.14, 0.3, 'sine', 0.055);
  }

  fotonChirp() {
    this._tone(740, 0, 0.06, 'sine', 0.04, 980);
    this._tone(980, 0.055, 0.08, 'sine', 0.04, 1220);
  }

  jam() {
    this._tone(148, 0, 0.16, 'sawtooth', 0.065, 92);
    this._tone(112, 0.09, 0.22, 'square', 0.045, 76);
    this._tone(84, 0.2, 0.18, 'sawtooth', 0.04, 62);
  }

  early() {
    this._tone(360, 0, 0.055, 'triangle', 0.045, 310);
    this._tone(310, 0.06, 0.055, 'triangle', 0.035, 270);
  }

  startChargeHum() {
    this.stopChargeHum(false);
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    this._chargeOsc = osc;
    this._chargeGain = gain;
  }

  updateChargeHum(progress) {
    if (!this._chargeOsc || !this.ctx) return;
    const p = Math.max(0, Math.min(1, progress));
    const freq = 240 + p * 560;
    this._chargeOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.025);
  }

  stopChargeHum(completed = false) {
    if (this._chargeOsc && this._chargeGain && this.ctx) {
      const now = this.ctx.currentTime;
      try {
        this._chargeGain.gain.cancelScheduledValues(now);
        this._chargeGain.gain.setValueAtTime(Math.max(0.0001, this._chargeGain.gain.value), now);
        this._chargeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        this._chargeOsc.stop(now + 0.07);
      } catch {
        // ignore if already stopped
      }
    }
    this._chargeOsc = null;
    this._chargeGain = null;
    if (completed) {
      this._tone(880, 0, 0.14, 'sine', 0.065, 1320);
    }
  }

  urgentOrder() {
    this._tone(659.25, 0, 0.09, 'triangle', 0.055);
    this._tone(880, 0.075, 0.11, 'triangle', 0.06);
    this._tone(1174.66, 0.15, 0.16, 'sine', 0.055);
  }

  wireSnap(index = 0) {
    const notes = [523.25, 659.25, 880];
    const f = notes[index % notes.length];
    this._tone(f * 0.5, 0, 0.05, 'sawtooth', 0.035, f);
    this._tone(f, 0.025, 0.14, 'triangle', 0.07);
    this._tone(f * 1.5, 0.06, 0.16, 'sine', 0.045);
  }

  wireError() {
    this._tone(190, 0, 0.09, 'sawtooth', 0.055, 110);
    this._tone(140, 0.05, 0.11, 'square', 0.035, 95);
  }

  virusAlarm() {
    this._tone(540, 0, 0.13, 'sawtooth', 0.05, 340);
    this._tone(580, 0.15, 0.14, 'sawtooth', 0.055, 310);
    this._tone(240, 0.3, 0.18, 'square', 0.04, 150);
  }

  virusHit() {
    this._tone(960, 0, 0.075, 'sawtooth', 0.06, 260);
    this._tone(1420, 0.015, 0.09, 'triangle', 0.05, 620);
  }

  virusDefeat() {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((f, idx) => {
      this._tone(f, idx * 0.05, 0.22, 'triangle', 0.065);
    });
  }

  laserScan() {
    this._tone(260, 0, 0.24, 'sine', 0.05, 840);
    this._tone(520, 0.04, 0.22, 'triangle', 0.04, 1120);
    this._tone(783.99, 0.16, 0.18, 'sine', 0.06);
  }

  dotHit(index = 0) {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    const f = notes[index % notes.length];
    this._tone(f, 0, 0.11, 'triangle', 0.075);
    this._tone(f * 1.5, 0.025, 0.09, 'sine', 0.04);
  }

  jamBump() {
    this._tone(210, 0, 0.07, 'triangle', 0.055, 145);
    this._tone(340, 0.04, 0.09, 'sine', 0.04, 290);
  }

  giftSelect() {
    this._tone(520, 0, 0.055, 'sine', 0.05, 760);
    this._tone(780, 0.03, 0.07, 'triangle', 0.04, 920);
  }

  bowSnap() {
    this._tone(587.33, 0, 0.09, 'sine', 0.06, 880);
    this._tone(880, 0.05, 0.16, 'triangle', 0.075);
    this._tone(1174.66, 0.1, 0.22, 'sine', 0.06);
  }

  tractorBeam() {
    this._tone(740, 0, 0.22, 'sine', 0.045, 340);
    this._tone(523.25, 0.14, 0.16, 'triangle', 0.07);
    this._tone(783.99, 0.18, 0.18, 'sine', 0.055);
  }

  pixelNote(index = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    const f = scale[index % scale.length];
    this._tone(f, 0, 0.09, 'triangle', 0.065);
    this._tone(f * 2, 0.01, 0.06, 'sine', 0.025);
  }

  stampSeal() {
    const notes = [659.25, 783.99, 987.77, 1318.51];
    notes.forEach((f, idx) => {
      this._tone(f, idx * 0.055, 0.24, 'triangle', 0.07);
      this._tone(f * 1.5, idx * 0.055 + 0.02, 0.16, 'sine', 0.03);
    });
  }

  victoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((f, idx) => {
      this._tone(f, idx * 0.07, 0.34, 'triangle', 0.07);
      this._tone(f * 0.5, idx * 0.07, 0.32, 'sine', 0.04);
    });
  }

  beltReverse() {
    // Mechanical servo reverse whirr
    this._tone(420, 0, 0.14, 'sawtooth', 0.04, 210);
    this._tone(320, 0.07, 0.18, 'triangle', 0.06, 175);
    this._tone(210, 0.18, 0.22, 'sine', 0.055, 290);
    this._tone(520, 0.28, 0.11, 'triangle', 0.045, 640);
  }

  popupPop(index = 0) {
    const notes = [480, 560, 640, 740, 860, 980];
    const f = notes[index % notes.length];
    this._tone(f * 0.65, 0, 0.05, 'triangle', 0.065, f * 1.45);
    this._tone(f * 1.5, 0.02, 0.08, 'sine', 0.045, f * 1.9);
  }

  simonNote(padIdx = 0) {
    const padFreqs = [523.25, 659.25, 783.99, 1046.5];
    const f = padFreqs[padIdx % padFreqs.length];
    this._tone(f, 0, 0.22, 'triangle', 0.085);
    this._tone(f * 2, 0.01, 0.16, 'sine', 0.032);
  }
}

export const sfx = new WorkshopAudio();
