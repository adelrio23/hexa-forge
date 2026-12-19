// ---------------------------------------------------------------------------
// Hexa Forge — Procedural WebAudio Forge SFX + Capacitor Haptics
// Metallic ingot clinks, escalating flip cascades, molten slag sizzle,
// resonant Forge Hammer anvil slam, and victory fanfare.
// ---------------------------------------------------------------------------

let ctx = null;
let muted = false;
let adPaused = false;
let hapticsEnabled = true;

try {
  muted = localStorage.getItem('hexaforge_muted') === '1';
  hapticsEnabled = localStorage.getItem('hexaforge_haptics') !== '0';
} catch {}

function ensureCtx() {
  if (muted || adPaused) return null;
  if (!ctx && typeof window !== 'undefined') {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

export function isMuted() { return muted; }
export function isHapticsEnabled() { return hapticsEnabled; }

export function setMuted(val) {
  muted = !!val;
  try { localStorage.setItem('hexaforge_muted', muted ? '1' : '0'); } catch {}
}

export function setHapticsEnabled(val) {
  hapticsEnabled = !!val;
  try { localStorage.setItem('hexaforge_haptics', hapticsEnabled ? '1' : '0'); } catch {}
}

export function setAdPaused(paused) {
  adPaused = !!paused;
  if (ctx) {
    if (adPaused && ctx.state === 'running') ctx.suspend().catch(() => {});
    else if (!adPaused && !muted && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
}

function haptic(kind = 'light') {
  if (!hapticsEnabled) return;
  try {
    const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (!H) return;
    if (kind === 'selection') H.selectionChanged().catch(() => {});
    else if (kind === 'success') H.notification({ type: 'SUCCESS' }).catch(() => {});
    else if (kind === 'warning') H.notification({ type: 'WARNING' }).catch(() => {});
    else if (kind === 'heavy') H.impact({ style: 'HEAVY' }).catch(() => {});
    else if (kind === 'medium') H.impact({ style: 'MEDIUM' }).catch(() => {});
    else H.impact({ style: 'LIGHT' }).catch(() => {});
  } catch {}
}

function tone(freq, dur, type = 'triangle', gainVal = 0.14, delay = 0, slideTo = null) {
  const c = ensureCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gainVal, now + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export function playPickup() {
  tone(340, 0.07, 'triangle', 0.1, 0, 520);
  haptic('selection');
}

export function playPlace() {
  // Deep forged-iron socket thud + crisp metallic ring
  tone(150, 0.11, 'sine', 0.22, 0, 82);
  tone(640, 0.08, 'triangle', 0.09, 0.01, 480);
  haptic('light');
}

export function playFlip(step = 0) {
  const scale = [440, 494, 554, 659, 740, 880, 988, 1108];
  const f = scale[Math.min(scale.length - 1, step)];
  tone(f, 0.09, 'triangle', 0.11, 0, f * 1.12);
  tone(f * 2, 0.05, 'sine', 0.05, 0.01);
  haptic('selection');
}

export function playMerge(combo = 1) {
  // Bright metallic forge chime chord
  const base = 523.25 * Math.pow(1.06, Math.min(8, combo - 1));
  tone(base, 0.22, 'triangle', 0.16, 0);
  tone(base * 1.25, 0.24, 'triangle', 0.14, 0.04);
  tone(base * 1.5, 0.28, 'sine', 0.15, 0.08);
  tone(base * 2, 0.18, 'sine', 0.08, 0.1);
  haptic('medium');
}

export function playSlagCrack() {
  tone(220, 0.18, 'sawtooth', 0.12, 0, 95);
  tone(880, 0.14, 'triangle', 0.1, 0.03, 1320);
  haptic('medium');
}

export function playAnvilSlam() {
  // Heavy resonant anvil strike + bright overtone shimmer
  tone(110, 0.38, 'sine', 0.3, 0, 54);
  tone(293.66, 0.42, 'triangle', 0.18, 0.01);
  tone(587.33, 0.36, 'sine', 0.14, 0.02);
  tone(1174.66, 0.32, 'sine', 0.1, 0.03);
  haptic('heavy');
}

export function playWin() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, i) => {
    tone(n, 0.32, 'triangle', 0.15, i * 0.08);
    tone(n * 2, 0.2, 'sine', 0.06, i * 0.08 + 0.02);
  });
  haptic('success');
}

export function playError() {
  tone(190, 0.12, 'sawtooth', 0.1, 0, 130);
  haptic('warning');
}

export function playCoin() {
  tone(987.77, 0.09, 'sine', 0.12, 0);
  tone(1318.51, 0.16, 'sine', 0.12, 0.06);
  haptic('light');
}
