// Loud timer sounds rendered to WAV and played through <audio> elements.
// <audio> keeps playing with the iPhone ring/silent switch on, unlike Web Audio.
const RATE = 22050;
function wav(segments) {
  // segments: [{f, d, gap, wave}] in seconds
  const total = segments.reduce((t, s) => t + s.d + (s.gap || 0), 0);
  const n = Math.ceil(total * RATE), pcm = new Int16Array(n);
  let i = 0;
  for (const s of segments) {
    const len = Math.floor(s.d * RATE);
    for (let k = 0; k < len && i < n; k++, i++) {
      const t = k / RATE, env = Math.min(1, k / 200, (len - k) / 400);
      let v = Math.sin(2 * Math.PI * s.f * t) + 0.5 * Math.sin(2 * Math.PI * s.f * 2 * t) + 0.3 * Math.sin(2 * Math.PI * s.f * 3 * t);
      if (s.wave === 'buzz') v = Math.sign(Math.sin(2 * Math.PI * s.f * t)) * 0.7 + 0.3 * Math.sin(2 * Math.PI * s.f * 1.5 * t);
      pcm[i] = Math.max(-1, Math.min(1, v * 0.55 * env)) * 32767;
    }
    i += Math.floor((s.gap || 0) * RATE);
  }
  const buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
  const str = (o, x) => [...x].forEach((c, j) => dv.setUint8(o + j, c.charCodeAt(0)));
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, RATE, true); dv.setUint32(28, RATE * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
const SOUNDS = {
  // end of round: three long horn blasts
  end: () => wav([{ f: 330, d: 0.7, gap: 0.18, wave: 'buzz' }, { f: 330, d: 0.7, gap: 0.18, wave: 'buzz' }, { f: 330, d: 1.3, wave: 'buzz' }]),
  // one minute left: two bright pips
  warn: () => wav([{ f: 1320, d: 0.16, gap: 0.1 }, { f: 1320, d: 0.16 }]),
  // final seconds 3, 2, 1
  tick: () => wav([{ f: 990, d: 0.12 }]),
};
const els = {};
let primed = false;
function el(name) {
  if (!els[name]) { try { els[name] = new Audio(SOUNDS[name]()); els[name].preload = 'auto'; } catch (e) { return null; } }
  return els[name];
}
// Must run inside a tap: lets the browser play these sounds later without a tap.
export function primeSounds() {
  if (primed) return; primed = true;
  Object.keys(SOUNDS).forEach((k) => {
    const a = el(k); if (!a) return;
    a.muted = true;
    const p = a.play();
    const done = () => { a.pause(); a.currentTime = 0; a.muted = false; };
    if (p && p.then) p.then(done, () => { a.muted = false; primed = false; }); else done();
  });
}
export const soundsReady = () => primed;
export function playSound(name) {
  const a = el(name); if (!a) return Promise.resolve(false);
  try { a.muted = false; a.currentTime = 0; const p = a.play(); return p && p.then ? p.then(() => true, () => false) : Promise.resolve(true); } catch (e) { return Promise.resolve(false); }
}
