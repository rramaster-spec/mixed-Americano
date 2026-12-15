// Balanced Mixed Americano draw: 8 men, 8 women, 4 courts, 8 rounds.
export function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (arr, r) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const N = 8, ROUNDS = 8;
// player index: men 0..7, women 8..15
function oppCounts(teams, pairs, R) {
  const c = new Int8Array(256);
  for (let r = 0; r < R; r++) for (let k = 0; k < 8; k += 2) {
    const A = teams[r][pairs[r][k]], B = teams[r][pairs[r][k + 1]];
    for (const x of A) for (const y of B) { c[x * 16 + y]++; c[y * 16 + x]++; }
  }
  return c;
}
function cost(teams, pairs, R) {
  const c = oppCounts(teams, pairs, R);
  let s = 0;
  for (let x = 0; x < 16; x++) for (let y = x + 1; y < 16; y++) { const v = c[x * 16 + y]; s += v * v + (v > 2 ? 3 * (v - 2) * (v - 2) : 0); }
  return s;
}
export const MAX_ROUNDS = 16;
export function generateDraw(seed = Date.now(), R = 8) {
  R = Math.max(1, Math.min(MAX_ROUNDS, R | 0));
  const r = rng32(seed);
  const mp = shuffle([...Array(N).keys()], r), wp = shuffle([...Array(N).keys()], r);
  // Latin square rows: in row k, man mp[i] partners woman wp[(i+k)%8]. Rounds 1-8 use each row once,
  // so every man partners every woman exactly once; rounds 9+ reuse rows in a shuffled order.
  const extra = shuffle([...Array(N).keys()], r);
  const row = k => (k < N ? k : extra[(k - N) % N]);
  const teams = [...Array(R)].map((_, k) => [...Array(N)].map((_, i) => [mp[i], 8 + wp[(i + row(k)) % N]]));
  let best = null, bestCost = Infinity;
  const iters = 3000 + 500 * R;
  for (let restart = 0; restart < 6; restart++) {
    const pairs = teams.map(() => shuffle([...Array(N).keys()], r));
    let cur = cost(teams, pairs, R), T = 2;
    for (let it = 0; it < iters; it++) {
      const k = Math.floor(r() * R), i = Math.floor(r() * 8), j = Math.floor(r() * 8);
      if ((i >> 1) === (j >> 1)) continue;
      const p = pairs[k];[p[i], p[j]] = [p[j], p[i]];
      const nc = cost(teams, pairs, R);
      if (nc <= cur || r() < Math.exp((cur - nc) / T)) cur = nc; else[p[i], p[j]] = [p[j], p[i]];
      T *= 0.9993;
    }
    if (cur < bestCost) { bestCost = cur; best = pairs.map(p => [...p]); }
  }
  return teams.map((tr, k) => {
    const matches = [0, 2, 4, 6].map(x => ({ a: tr[best[k][x]], b: tr[best[k][x + 1]] }));
    // rotate court order so players move around the venue
    return matches.map((_, c) => ({ court: c + 1, ...matches[(c + k) % 4] }));
  });
}
// Invariant checks. Player ids: 0..7 men, 8..15 women.
export function verifyDraw(rounds) {
  const errors = [];
  if (!Array.isArray(rounds) || rounds.length < 1 || rounds.length > MAX_ROUNDS) return { ok: false, errors: [`Draw must have 1-${MAX_ROUNDS} rounds`], repeats: 0, maxMeet: 0 };
  const R = rounds.length, lo = Math.floor(R / 8), hi = Math.ceil(R / 8);
  const partner = new Int8Array(256), opp = new Int8Array(256);
  rounds.forEach((rd, k) => {
    if (rd.length !== 4) errors.push(`R${k + 1} needs 4 courts`);
    const seen = new Set();
    rd.forEach(m => {
      for (const t of [m.a, m.b]) {
        if (!(t[0] < 8 && t[1] >= 8)) errors.push(`R${k + 1} Court ${m.court}: team is not 1 man + 1 woman`);
        partner[t[0] * 16 + t[1]]++;
        t.forEach(p => { if (seen.has(p)) errors.push(`R${k + 1}: player used twice`); seen.add(p); });
      }
      for (const x of m.a) for (const y of m.b) { opp[x * 16 + y]++; opp[y * 16 + x]++; }
    });
    if (seen.size !== 16) errors.push(`R${k + 1}: not all 16 players play`);
  });
  for (let m = 0; m < 8; m++) for (let w = 8; w < 16; w++) { const v = partner[m * 16 + w]; if (v < lo || v > hi) errors.push(`Man ${m + 1} + Woman ${w - 7} partner ${v}×`); }
  let repeats = 0, maxMeet = 0;
  for (let x = 0; x < 16; x++) for (let y = x + 1; y < 16; y++) { const v = opp[x * 16 + y]; if (v > 1) repeats += v - 1; if (v > maxMeet) maxMeet = v; }
  return { ok: errors.length === 0, errors: [...new Set(errors)].slice(0, 6), repeats, maxMeet, rounds: R };
}
