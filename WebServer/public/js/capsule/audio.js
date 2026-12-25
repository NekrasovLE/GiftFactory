// Copyright NekrasovLE. All Rights Reserved.
// Optional classroom projector WebAudio SFX (unlocked on first click)

let audioCtx = null;
let enabled = false;

function ensureContext() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) audioCtx = new AudioCtx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, endFreq, duration, type = 'sine', gainVal = 0.14, delay = 0) {
  if (!enabled) return;
  const ac = ensureContext();
  if (!ac) return;
  const now = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playNoise(duration, filterFreq, gainVal = 0.14, delay = 0) {
  if (!enabled) return;
  const ac = ensureContext();
  if (!ac) return;
  const now = ac.currentTime + delay;
  const bufferSize = Math.max(1, Math.floor(ac.sampleRate * duration));
  const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.4);
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, now);
  filter.Q.setValueAtTime(1.2, now);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(gainVal, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ac.destination);
  src.start(now);
}

let lastGiftDropAt = 0;
let lastGoldFanfareAt = 0;
let lastLightningAt = 0;

export const SoundFX = {
  isEnabled: () => enabled,
  toggle() {
    enabled = !enabled;
    if (enabled) {
      ensureContext();
      playTone(587.33, 880, 0.14, 'triangle', 0.12, 0);
      playTone(880, 1174.66, 0.18, 'sine', 0.10, 0.08);
    }
    return enabled;
  },
  giftDrop() {
    const now = performance.now();
    if (now - lastGiftDropAt < 90) return;
    lastGiftDropAt = now;
    playTone(523.25, 659.25, 0.14, 'triangle', 0.11, 0);
    playTone(783.99, 1046.5, 0.18, 'sine', 0.09, 0.06);
  },
  goldFanfare() {
    const now = performance.now();
    if (now - lastGoldFanfareAt < 220) return;
    lastGoldFanfareAt = now;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      playTone(n, n * 1.01, 0.24, 'triangle', 0.12, idx * 0.055);
    });
  },
  bossAlarm() {
    playTone(190, 135, 0.26, 'sawtooth', 0.10, 0);
    playTone(165, 115, 0.30, 'sawtooth', 0.10, 0.28);
  },
  lightningZap() {
    const now = performance.now();
    if (now - lastLightningAt < 70) return;
    lastLightningAt = now;
    playTone(1450, 220, 0.14, 'sawtooth', 0.13, 0);
    playTone(980, 160, 0.12, 'square', 0.08, 0.02);
    playNoise(0.11, 2400, 0.12, 0);
  },
  virusDefeat() {
    playTone(440, 110, 0.35, 'sawtooth', 0.11, 0);
    playTone(523.25, 523.25, 0.18, 'triangle', 0.12, 0.18);
    playTone(659.25, 659.25, 0.18, 'triangle', 0.12, 0.28);
    playTone(1046.5, 1046.5, 0.36, 'sine', 0.14, 0.38);
  },
  stealBeam() {
    playTone(620, 180, 0.55, 'sawtooth', 0.09, 0);
    playTone(420, 140, 0.60, 'triangle', 0.08, 0.12);
  },
  assistChime() {
    playTone(659.25, 659.25, 0.15, 'sine', 0.11, 0);
    playTone(987.77, 1318.5, 0.26, 'triangle', 0.12, 0.09);
  },
  fireworkBoom() {
    playNoise(0.28, 720 + Math.random() * 500, 0.13, 0);
    playTone(130, 42, 0.24, 'sine', 0.13, 0);
  },
};
