// Tiny WebAudio synth — no assets. Muted by default; toggled from the nav.
let ctx: AudioContext | null = null;
let enabled = false;

export const setSoundEnabled = (on: boolean) => {
  enabled = on;
  if (on && !ctx) ctx = new AudioContext();
};
export const soundEnabled = () => enabled;

function ac(): AudioContext | null {
  if (!enabled) return null;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Heavy rubber-stamp thump. */
export function playStamp() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.6, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + 0.32);
  // noise click
  const buf = a.createBuffer(1, a.sampleRate * 0.05, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const n = a.createBufferSource();
  const ng = a.createGain();
  ng.gain.value = 0.25;
  n.buffer = buf;
  n.connect(ng).connect(a.destination);
  n.start(t);
}

/** Two-note chime: up for correct, down for a miss. */
export function playChime(good: boolean) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const notes = good ? [660, 990] : [440, 311];
  notes.forEach((f, i) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    const s = t + i * 0.09;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(0.18, s + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, s + 0.35);
    o.connect(g).connect(a.destination);
    o.start(s);
    o.stop(s + 0.4);
  });
}
