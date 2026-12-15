import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Users, LayoutGrid, Trophy, History as HistoryIcon, Monitor, X, Plus, Minus, Lock, Unlock,
  Shuffle, Flame, Sun, SunDim, FileDown, Volume2, VolumeX, Save, FolderOpen, Play, Pause, RotateCcw, Download, Upload, Trash2, Check, ShieldCheck, Timer, Target, Copy, ChevronRight, AlertTriangle,
} from 'lucide-react';
import { generateDraw, verifyDraw, MAX_ROUNDS } from './draw.js';
import { roundsPdf } from './pdf.js';
import { primeSounds, playSound, soundsReady } from './sound.js';
import { keepAwake, allowSleep, awakeActive } from './awake.js';

const KEY = 'mixed-americano-v1';
const SAMPLE_MEN = ['Hugo', 'Kapil', 'Gareth', 'DB', 'Kavi', 'Krien', 'Raks', 'Colin'];
const SAMPLE_WOMEN = ['Juanita', 'Heike', 'Chi Chi', 'Bianca', 'Kym', 'Lindsay', 'Alex', 'Liz'];
const POINTS = [16, 21, 24, 32];
const MINUTES = [10, 12, 15, 20];
const SESSIONS = [60, 90, 120, 150, 180];
const CHANGEOVERS = [0, 1, 2, 3];
const clampR = (n) => Math.max(1, Math.min(MAX_ROUNDS, n));
const WARMUPS = [0, 5, 10];
const warm = (s) => (Number.isFinite(s.warmup) ? s.warmup : 5);
// Warm-up comes out of the session first; then rounds with a changeover between each.
export const wantRounds = (s) => (s.mode === 'timed' ? clampR(Math.floor((s.sessionMin - warm(s) + s.changeover) / (s.minutes + s.changeover))) : clampR(s.roundCount));
const hrs = (m) => `${m / 60}h`;

const newId = () => Math.random().toString(36).slice(2, 10);
const newDraw = (s) => ({ rounds: generateDraw(Math.floor(Math.random() * 1e9), wantRounds(s)), drawId: newId(), scores: {}, locked: {}, timer: { running: false, endAt: 0, left: s.minutes * 60, fresh: true } });
const blank = () => ({
  title: 'Friday Mixed Americano',
  men: [...SAMPLE_MEN], women: [...SAMPLE_WOMEN],
  mode: 'timed', target: 24, minutes: 12, sessionMin: 120, changeover: 0, roundCount: 8, warmup: 5,
  rounds: generateDraw(Math.floor(Math.random() * 1e9), 9), drawId: newId(),
  scores: {}, locked: {}, timer: { running: false, endAt: 0, left: 12 * 60 },
});

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && verifyDraw(s.rounds).ok) return { ...blank(), ...s };
  } catch (e) { /* storage unavailable */ }
  return blank();
}

const pname = (st, id) => (id < 8 ? st.men[id] : st.women[id - 8]) || (id < 8 ? `Man ${id + 1}` : `Woman ${id - 7}`);
const sk = (r, c) => `${r}-${c}`;
const done = (sc) => sc && Number.isFinite(sc.a) && Number.isFinite(sc.b);

function computeStats(st) {
  const P = [...Array(16)].map((_, id) => ({ id, pts: 0, diff: 0, w: 0, l: 0, d: 0, played: 0, log: [] }));
  st.rounds.forEach((rd, r) => rd.forEach((m) => {
    const sc = st.scores[sk(r, m.court)];
    if (!done(sc)) return;
    [[m.a, m.b, sc.a, sc.b], [m.b, m.a, sc.b, sc.a]].forEach(([mine, opp, f, a]) => mine.forEach((id) => {
      const p = P[id];
      p.pts += f; p.diff += f - a; p.played++;
      if (f > a) p.w++; else if (f < a) p.l++; else p.d++;
      p.log.push({ round: r, court: m.court, partner: mine.find((x) => x !== id), opp, f, a });
    }));
  }));
  return P;
}
const rank = (list) => [...list].sort((x, y) => y.pts - x.pts || y.diff - x.diff || y.w - x.w);

/* ---------- small UI pieces ---------- */
const Tag = ({ id, children, big }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-md ${big ? 'px-2.5 py-1.5 text-lg' : 'px-2 py-1 text-[15px]'} font-medium truncate max-w-full ${id < 8 ? 'bg-sky-400/10 text-sky-100' : 'bg-rose-400/10 text-rose-100'}`}>
    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${id < 8 ? 'bg-sky-400' : 'bg-rose-400'}`} />
    <span className="truncate">{children}</span>
  </span>
);
const Pill = ({ active, onClick, children, className = '' }) => (
  <button onClick={onClick} className={`h-10 px-4 rounded-full text-sm font-semibold border transition-colors ${active ? 'bg-lime text-ink border-lime' : 'bg-card text-white/70 border-line hover:text-white'} ${className}`}>{children}</button>
);
const Card = ({ children, className = '' }) => <div className={`bg-card border border-line rounded-2xl ${className}`}>{children}</div>;
const Btn = ({ children, onClick, primary, danger, className = '', ...p }) => (
  <button onClick={onClick} {...p} className={`h-11 px-4 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold border transition active:scale-[.98] disabled:opacity-40 ${primary ? 'bg-lime text-ink border-lime hover:brightness-105' : danger ? 'bg-rose-500/10 text-rose-200 border-rose-400/30 hover:bg-rose-500/20' : 'bg-white/[.04] text-white border-line hover:bg-white/[.08]'} ${className}`}>{children}</button>
);

/* ---------- keep the screen awake (per device) ---------- */
const AWAKE_KEY = 'mixed-americano-awake';
const awakePref = () => { try { return localStorage.getItem(AWAKE_KEY) !== 'off'; } catch (e) { return true; } };
function useAwake() {
  const [on, setOn] = useState(awakePref);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const tap = () => { if (on && !awakeActive()) keepAwake().then(() => setActive(awakeActive())); };
    window.addEventListener('pointerdown', tap);
    const iv = setInterval(() => setActive(awakeActive()), 3000);
    return () => { window.removeEventListener('pointerdown', tap); clearInterval(iv); };
  }, [on]);
  const toggle = () => {
    const v = !on; setOn(v);
    try { localStorage.setItem(AWAKE_KEY, v ? 'on' : 'off'); } catch (e) { /* ignore */ }
    if (v) keepAwake().then(() => setActive(awakeActive())); else { allowSleep(); setActive(false); }
  };
  return { on, active, toggle };
}
function AwakeButton({ aw, label }) {
  const lit = aw.on && aw.active;
  return (
    <button onClick={aw.toggle} aria-pressed={aw.on} aria-label={aw.on ? 'Screen kept awake, tap to allow sleep' : 'Keep screen awake'}
      title={aw.on ? (aw.active ? 'Screen stays on' : 'Tap anywhere to keep the screen on') : 'Screen may sleep'}
      className={`h-10 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 ${label ? 'px-3' : 'w-10'} ${lit ? 'border-lime/40 text-lime bg-lime/10' : aw.on ? 'border-amber-300/40 text-amber-200 bg-card' : 'border-line text-white/45 bg-card'}`}>
      {aw.on ? <Sun size={16} /> : <SunDim size={16} />}{label && (aw.on ? 'Awake' : 'Can sleep')}
    </button>
  );
}

/* ---------- timer sounds ---------- */
const SOUND_KEY = 'mixed-americano-sound';
const soundOn = () => { try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; } };
const unlockAudio = () => primeSounds();
// Round 1's clock includes the warm-up (e.g. 5 + 12 = 17:00) until Round 1 has all its scores in.
function useTimer(st, set) {
  const T = st.timer || { running: false, endAt: 0, left: st.minutes * 60, fresh: true };
  const roundSec = st.minutes * 60;
  // The warm-up is used once: after the first clock passes into play, or once any score beyond Round 1 exists.
  const r1Done = (st.rounds[0] || []).every((m) => done(st.scores[sk(0, m.court)]));
  const laterScores = Object.keys(st.scores).some((k) => !k.startsWith('0-') && st.scores[k] && (Number.isFinite(st.scores[k].a) || Number.isFinite(st.scores[k].b)));
  const warmUsed = !!T.warmUsed || r1Done || laterScores;
  const warmSec = warmUsed ? 0 : warm(st) * 60;
  const full = roundSec + warmSec;
  const fresh = !T.running && (T.fresh || T.left === roundSec || T.left === full);
  const [, tick] = useState(0);
  const left = T.running ? Math.max(0, Math.round((T.endAt - Date.now()) / 1000)) : fresh ? full : T.left;
  const prev = useRef(left);
  useEffect(() => {
    if (!T.running) return;
    const iv = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(iv);
  }, [T.running, T.endAt]);
  useEffect(() => {
    if (T.running && left < prev.current && soundOn()) {
      if (left === 0) playSound('end');
      else if (left <= 3) playSound('tick');
      else if (T.warm && left === roundSec && prev.current > roundSec) playSound('warn'); // warm-up over, play starts
      else if (left === 60 && prev.current > 60) playSound('warn');
    }
    if (T.running && T.warm && !T.warmUsed && left <= roundSec) set((s) => (s.timer && !s.timer.warmUsed ? { ...s, timer: { ...s.timer, warmUsed: true } } : s));
    if (T.running && left === 0) set((s) => (s.timer && s.timer.running ? { ...s, timer: { running: false, endAt: 0, left: 0, warmUsed: true } } : s));
    prev.current = left;
  }, [left, T.running]);
  const put = (timer) => set((s) => ({ ...s, timer }));
  const inWarm = T.running && !!T.warm && left > roundSec;
  return {
    left, running: T.running, inWarm, warmMin: fresh ? warmSec / 60 : 0,
    total: T.running ? T.total || full : full,
    start() {
      unlockAudio();
      const base = left === 0 ? full : left;
      const w = left === 0 || fresh ? warmSec : T.warm || 0;
      put({ running: true, endAt: Date.now() + base * 1000, left: base, warm: w, warmUsed: T.warmUsed, total: (left === 0 || fresh) ? full : T.total || full });
    },
    pause() { put({ ...T, running: false, endAt: 0, left, fresh: false }); },
    reset() { put({ running: false, endAt: 0, left: full, fresh: true, warmUsed: T.warmUsed || (T.warm > 0 && left <= roundSec) }); },
  };
}
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  const [ready, setReady] = useState(soundsReady());
  useEffect(() => { const u = () => setTimeout(() => setReady(soundsReady()), 300); window.addEventListener('pointerdown', u); return () => window.removeEventListener('pointerdown', u); }, []);
  const flip = () => { const v = !on; setOn(v); try { localStorage.setItem(SOUND_KEY, v ? 'on' : 'off'); } catch (e) { /* ignore */ } if (v) { primeSounds(); setTimeout(() => playSound('warn'), 150); } };
  return (
    <button onClick={flip} aria-label={on ? 'Mute timer sound' : 'Turn on timer sound'} title={on ? (ready ? 'Sound on' : 'Tap anywhere to enable sound') : 'Sound off'}
      className={`h-11 w-11 rounded-xl border grid place-items-center shrink-0 ${on ? 'border-lime/40 text-lime bg-lime/10' : 'border-line text-white/45 bg-white/[.04]'}`}>
      {on ? <Volume2 size={18} /> : <VolumeX size={18} />}
    </button>
  );
}
function TimerBar({ t, minutes, big, readonly }) {
  const pct = (t.left / t.total) * 100, wu = t.inWarm;
  return (
    <Card className={`${big ? 'p-5' : 'p-4'} overflow-hidden relative`}>
      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/5"><div className={`h-full ${wu ? 'bg-amber-200' : 'bg-lime'} transition-[width] duration-300`} style={{ width: `${pct}%` }} /></div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-white/50 flex items-center gap-1.5"><Timer size={14} /> {t.inWarm ? `Warm-up, then ${minutes}-min round` : t.warmMin > 0 ? `${t.warmMin}-min warm-up + ${minutes}-min round` : `${minutes}-minute round`}</div>
          <div className={`tnum font-bold leading-none mt-1 ${big ? 'text-6xl' : 'text-4xl'} ${t.left === 0 ? 'text-rose-300' : wu ? 'text-amber-200' : t.running ? 'text-lime' : 'text-white'}`}>{fmt(t.left)}</div>
        </div>
        {readonly && <SoundToggle />}
        <div className={`flex gap-2 ${readonly ? 'hidden' : ''}`}>
          <SoundToggle />
          {t.running
            ? <Btn className="!px-0 w-11" onClick={t.pause} aria-label="Pause"><Pause size={18} /></Btn>
            : <Btn primary className="!px-0 w-11" onClick={t.start} aria-label="Start"><Play size={18} /></Btn>}
          <Btn className="!px-0 w-11" onClick={t.reset} aria-label="Reset timer"><RotateCcw size={18} /></Btn>
        </div>
      </div>
    </Card>
  );
}

/* ---------- saved games: shared when live, else on this device ---------- */
const SAVES_KEY = 'mixed-americano-saves';
const readLocalSaves = () => { try { return JSON.parse(localStorage.getItem(SAVES_KEY)) || []; } catch (e) { return []; } };
const writeLocalSaves = (list) => { try { localStorage.setItem(SAVES_KEY, JSON.stringify(list)); return true; } catch (e) { return false; } };
const SNAP_KEYS = [...CFG_KEYS_LIST(), 'scores', 'locked'];
function CFG_KEYS_LIST() { return ['title', 'men', 'women', 'mode', 'target', 'minutes', 'sessionMin', 'changeover', 'roundCount', 'rounds', 'drawId', 'warmup']; }
const snapshot = (st) => { const o = {}; SNAP_KEYS.forEach((k) => { o[k] = st[k]; }); return o; };
const progress = (st) => `${Object.values(st.scores || {}).filter(done).length}/${(st.rounds || []).length * 4} games`;
const defaultName = (st) => `${st.title || 'Mixed Americano'} · ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
function useSaves(shared) {
  const [list, setList] = useState(readLocalSaves);
  const db = useRef(null);
  useEffect(() => {
    if (!shared || !window.claude) { setList(readLocalSaves()); return; }
    let unsub = null, alive = true;
    window.claude.use('db').then((d) => {
      if (!d || !alive) return; db.current = d;
      unsub = d.collection('saves').onSnapshot((qs) => {
        setList(qs.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => b.savedAt - a.savedAt));
      }, () => {});
    });
    return () => { alive = false; if (typeof unsub === 'function') unsub(); };
  }, [shared]);
  return {
    list,
    async save(st, name) {
      const item = { id: newId(), name: (name || defaultName(st)).slice(0, 80), savedAt: Date.now(), info: progress(st), json: JSON.stringify(snapshot(st)) };
      if (shared && db.current) { await db.current.doc(`saves/${item.id}`).set({ name: item.name, savedAt: item.savedAt, info: item.info, json: item.json }); return; }
      const next = [item, ...readLocalSaves()].slice(0, 30);
      if (!writeLocalSaves(next)) throw new Error('storage');
      setList(next);
    },
    async remove(id) {
      if (shared && db.current) { await db.current.doc(`saves/${id}`).delete(); return; }
      const next = readLocalSaves().filter((x) => x.id !== id); writeLocalSaves(next); setList(next);
    },
  };
}
function SavedGames({ st, set, saves, shared }) {
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const doSave = async () => {
    try { await saves.save(st, name.trim()); setName(''); setMsg('Game saved.'); } catch (e) { setMsg('Could not save the game.'); }
  };
  const resume = (item) => {
    try {
      const d = JSON.parse(item.json);
      if (!verifyDraw(d.rounds).ok) throw new Error('bad');
      set((s) => ({ ...s, ...d, drawId: newId(), timer: { running: false, endAt: 0, left: (d.minutes || s.minutes) * 60, fresh: true } }));
      setConfirm(null); setMsg(`Resumed "${item.name}".`);
    } catch (e) { setMsg('That save could not be opened.'); }
  };
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between"><h2 className="font-semibold">Saved games</h2><span className="text-xs text-white/40">{shared ? 'Shared with all your devices' : 'On this device'}</span></div>
      <div className="flex gap-2">
        <input aria-label="Save name" value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName(st)} className="field flex-1" />
        <Btn primary onClick={doSave}><Save size={16} />Save</Btn>
      </div>
      {saves.list.length === 0 && <p className="text-sm text-white/45">No saved games yet. Save one to pick it up later.</p>}
      <div className="space-y-2">
        {saves.list.map((item) => (
          <div key={item.id} className="rounded-xl border border-line bg-ink p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium truncate">{item.name}</div>
                <div className="text-xs text-white/45 tnum">{new Date(item.savedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {item.info}</div>
              </div>
              {confirm === item.id ? (
                <div className="flex gap-1.5 shrink-0"><Btn onClick={() => setConfirm(null)}>Cancel</Btn><Btn primary onClick={() => resume(item)}>Resume</Btn></div>
              ) : (
                <div className="flex gap-1.5 shrink-0">
                  <Btn onClick={() => setConfirm(item.id)} aria-label="Resume"><FolderOpen size={16} /></Btn>
                  <Btn onClick={() => saves.remove(item.id).catch(() => setMsg('Could not delete.'))} aria-label="Delete save"><Trash2 size={16} /></Btn>
                </div>
              )}
            </div>
            {confirm === item.id && <p className="text-xs text-amber-200 mt-2">Resuming replaces the current game{shared ? ' on every screen' : ''}. Save it first if you need it.</p>}
          </div>
        ))}
      </div>
      {msg && <p className="text-sm text-lime/90">{msg}</p>}
    </Card>
  );
}

/* ---------- PDF download ---------- */
function useDownloads() {
  const [dl, setDl] = useState(null);
  useEffect(() => {
    if (window.claude && window.claude.use) { window.claude.use('downloads').then((d) => d && setDl(d)).catch(() => {}); return; }
    // standalone / offline copy: a normal browser download
    setDl({ save: async ({ filename, data }) => { const u = URL.createObjectURL(data); const a = document.createElement('a'); a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); } });
  }, []);
  return dl;
}
function PdfButton({ st, dl, className = '' }) {
  const [msg, setMsg] = useState('');
  if (!dl) return null;
  const slug = (st.title || 'mixed-americano').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mixed-americano';
  const go = async () => {
    setMsg('');
    try {
      const blob = roundsPdf(st, pname);
      await dl.save({ filename: `${slug}-rounds.pdf`, data: blob });
    } catch (e) { setMsg('Download was cancelled or blocked.'); }
  };
  return (
    <div className={className}>
      <Btn className="w-full" onClick={go}><FileDown size={16} />Download rounds (PDF)</Btn>
      {msg && <p className="text-xs text-white/50 mt-1.5">{msg}</p>}
    </div>
  );
}

/* ---------- Setup ---------- */
function Setup({ st, set, verify, hasScores, openReset, dl, saves, shared }) {
  const mismatch = st.rounds.length !== wantRounds(st);
  const [confirmGen, setConfirmGen] = useState(false);
  const [io, setIo] = useState(null); // 'export' | 'import'
  const [txt, setTxt] = useState('');
  const [msg, setMsg] = useState('');
  const editName = (g, i, v) => set((s) => ({ ...s, [g]: s[g].map((n, j) => (j === i ? v : n)) }));
  const regen = () => { set((s) => ({ ...s, ...newDraw(s) })); setConfirmGen(false); };
  const doImport = (raw) => {
    try {
      const d = JSON.parse(raw);
      const v = verifyDraw(d.rounds);
      if (!v.ok || !Array.isArray(d.men) || d.men.length !== 8 || !Array.isArray(d.women) || d.women.length !== 8) throw new Error(v.errors[0] || 'Roster must have 8 men and 8 women');
      set({ ...blank(), roundCount: d.rounds.length, ...d, drawId: newId(), scores: d.scores || {}, locked: d.locked || {} });
      setMsg('Tournament imported.'); setIo(null); setTxt('');
    } catch (e) { setMsg(`Import failed: ${e.message}`); }
  };
  const exportText = JSON.stringify(st, null, 1);
  return (
    <div className="space-y-4">
      <SavedGames st={st} set={set} saves={saves} shared={shared} />
      <Card className="p-4 space-y-2">
        <label htmlFor="title" className="text-xs text-white/50">Tournament title</label>
        <input id="title" value={st.title} onChange={(e) => set((s) => ({ ...s, title: e.target.value }))} className="field text-lg font-semibold" />
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Scoring</h2>
          <div className="flex bg-ink rounded-full p-1 border border-line">
            {[['points', 'Points', Target], ['timed', 'Timed', Timer]].map(([k, l, I]) => (
              <button key={k} onClick={() => set((s) => ({ ...s, mode: k }))} className={`h-9 px-3.5 rounded-full text-sm font-semibold inline-flex items-center gap-1.5 ${st.mode === k ? 'bg-lime text-ink' : 'text-white/60'}`}><I size={15} />{l}</button>
            ))}
          </div>
        </div>
        {st.mode === 'points' ? (
          <>
            <div className="grid grid-cols-4 gap-2">{POINTS.map((p) => <Pill key={p} active={st.target === p} onClick={() => set((s) => ({ ...s, target: p }))} className="tnum">{p}</Pill>)}</div>
            <p className="text-sm text-white/50">Each match is played to {st.target} total points. Enter Team A and Team B fills itself in.</p>
            <div className="flex items-center justify-between gap-3">
              <div><div className="text-sm font-semibold">Rounds</div><div className="text-xs text-white/50 tnum">{st.roundCount * 4} games · 8 gives every partner pairing once</div></div>
              <div className="flex items-center gap-2">
                <button aria-label="Fewer rounds" onClick={() => set((s) => ({ ...s, roundCount: clampR(s.roundCount - 1) }))} className="h-11 w-11 rounded-xl bg-white/[.05] border border-line grid place-items-center"><Minus size={18} /></button>
                <span className="tnum text-2xl font-bold w-8 text-center">{st.roundCount}</span>
                <button aria-label="More rounds" onClick={() => set((s) => ({ ...s, roundCount: clampR(s.roundCount + 1) }))} className="h-11 w-11 rounded-xl bg-white/[.05] border border-line grid place-items-center"><Plus size={18} /></button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="text-xs text-white/50">Round length</div>
            <div className="grid grid-cols-4 gap-2">{MINUTES.map((m) => <Pill key={m} active={st.minutes === m} onClick={() => set((s) => ({ ...s, minutes: m, timer: { running: false, endAt: 0, left: m * 60, fresh: true } }))} className="tnum !px-0 whitespace-nowrap">{m} min</Pill>)}</div>
            <div className="text-xs text-white/50">Session length</div>
            <div className="grid grid-cols-5 gap-2">{SESSIONS.map((m) => <Pill key={m} active={st.sessionMin === m} onClick={() => set((s) => ({ ...s, sessionMin: m }))} className="tnum !px-0 whitespace-nowrap">{hrs(m)}</Pill>)}</div>
            <div className="text-xs text-white/50">Changeover between rounds</div>
            <div className="grid grid-cols-4 gap-2">{CHANGEOVERS.map((m) => <Pill key={m} active={st.changeover === m} onClick={() => set((s) => ({ ...s, changeover: m }))} className="tnum !px-0 whitespace-nowrap">{m ? `${m} min` : 'None'}</Pill>)}</div>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line p-3">
              <div className="text-sm"><div className="font-semibold">Timer sound</div><div className="text-xs text-white/50">Turn your phone's volume up. Each screen plays its own sound.</div></div>
              <Btn onClick={() => { primeSounds(); setTimeout(() => playSound('end'), 150); }}><Volume2 size={16} />Test</Btn>
            </div>
            <div className="text-xs text-white/50">Warm-up (added to Round 1's clock)</div>
            <div className="grid grid-cols-3 gap-2">{WARMUPS.map((m) => <Pill key={m} active={warm(st) === m} onClick={() => set((s) => ({ ...s, warmup: m }))} className="tnum !px-0 whitespace-nowrap">{m ? `${m} min` : 'None'}</Pill>)}</div>
            <div className="rounded-xl bg-lime/10 border border-lime/25 p-3 text-sm">
              <div className="font-semibold text-lime tnum">{wantRounds(st)} rounds × {st.minutes} min = {wantRounds(st) * 4} games</div>
              <div className="text-white/60 tnum">Uses {warm(st) + wantRounds(st) * st.minutes + (wantRounds(st) - 1) * st.changeover} of {st.sessionMin} minutes{warm(st) ? `, including a ${warm(st)}-minute warm-up` : ''}. Round 1's countdown includes the warm-up. Buzzer at 00:00, beeps when the warm-up ends, at 1:00 left and on the last 3 seconds.</div>
            </div>
          </>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        {[['men', 'Men', 0], ['women', 'Women', 8]].map(([g, label, off]) => (
          <Card key={g} className="p-3 space-y-2">
            <h2 className="font-semibold text-sm flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${off ? 'bg-rose-400' : 'bg-sky-400'}`} />{label}</h2>
            {st[g].map((n, i) => (
              <input key={i} aria-label={`${label} ${i + 1}`} value={n} placeholder={`${label.slice(0, -2) || label} ${i + 1}`} onChange={(e) => editName(g, i, e.target.value)}
                className={`field h-10 text-[15px] ${off ? 'focus:border-rose-300/60' : 'focus:border-sky-300/60'}`} />
            ))}
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-[1.5fr_1fr] gap-3">
        <Btn className="whitespace-nowrap" onClick={() => set((s) => ({ ...s, men: [...SAMPLE_MEN], women: [...SAMPLE_WOMEN] }))}><Users size={16} />Load club players</Btn>
        <Btn onClick={() => set((s) => ({ ...s, men: Array(8).fill(''), women: Array(8).fill('') }))}><X size={16} />Clear names</Btn>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <ShieldCheck className={verify.ok ? 'text-lime shrink-0' : 'text-rose-300 shrink-0'} size={22} />
          <div className="text-sm">
            <div className="font-semibold">{verify.ok ? 'Draw verified' : 'Draw has problems'}</div>
            {verify.ok ? (
              <p className="text-white/55">{verify.rounds} rounds × 4 courts. Every team is 1 man + 1 woman{verify.rounds >= 8 ? ', every man partners every woman at least once' : ', no partner pairing repeats'}{verify.rounds > 8 ? ' (rounds 9+ repeat partners evenly)' : verify.rounds === 8 ? ' (exactly once)' : ''}, and no two players meet as opponents more than {verify.maxMeet === 1 ? 'once' : `${verify.maxMeet} times`}.</p>
            ) : <ul className="text-rose-200/80 list-disc pl-4">{verify.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        </div>
        {mismatch && <p className="text-sm text-amber-200">Your settings call for {wantRounds(st)} rounds but the draw has {st.rounds.length}. Generate a new draw to apply them (this clears scores).</p>}
        {confirmGen ? (
          <div className="flex gap-2 items-center"><span className="text-sm text-amber-200 flex-1">This clears all entered scores.</span><Btn onClick={() => setConfirmGen(false)}>Cancel</Btn><Btn primary onClick={regen}>Generate</Btn></div>
        ) : <Btn primary className="w-full" onClick={() => (hasScores ? setConfirmGen(true) : regen())}><Shuffle size={16} />Generate new draw</Btn>}
      </Card>

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Save & restore</h2>
        <p className="text-sm text-white/50">Everything saves to this browser automatically. Export a backup to move the tournament to another device.</p>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => { setIo(io === 'export' ? null : 'export'); setMsg(''); }}><Download size={16} />Export JSON</Btn>
          <Btn onClick={() => { setIo(io === 'import' ? null : 'import'); setMsg(''); }}><Upload size={16} />Import JSON</Btn>
        </div>
        {io === 'export' && (
          <div className="space-y-2">
            <textarea readOnly value={exportText} className="field h-32 font-mono text-xs py-2" onFocus={(e) => e.target.select()} />
            <Btn className="w-full" onClick={() => navigator.clipboard.writeText(exportText).then(() => setMsg('Copied to clipboard.'), () => setMsg('Copy blocked: select the text and copy it manually.'))}><Copy size={16} />Copy backup</Btn>
          </div>
        )}
        {io === 'import' && (
          <div className="space-y-2">
            <textarea value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Paste exported JSON here" className="field h-28 font-mono text-xs py-2" />
            <div className="grid grid-cols-2 gap-2">
              <label className="h-11 rounded-xl border border-line bg-white/[.04] inline-flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer hover:bg-white/[.08]">
                <Upload size={16} />Choose file
                <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files[0]; if (f) f.text().then(doImport); }} />
              </label>
              <Btn primary disabled={!txt.trim()} onClick={() => doImport(txt)}>Import</Btn>
            </div>
          </div>
        )}
        {msg && <p className="text-sm text-lime/90">{msg}</p>}
        <PdfButton st={st} dl={dl} />
        <Btn danger className="w-full" onClick={openReset}><Trash2 size={16} />Reset tournament</Btn>
      </Card>
    </div>
  );
}

/* ---------- score stepper ---------- */
function Score({ value, onChange, disabled, lead, big }) {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <button disabled={disabled} onClick={() => onChange(Math.max(0, (value ?? 0) - 1))} aria-label="Minus one" className="h-11 w-11 rounded-xl bg-white/[.05] border border-line grid place-items-center disabled:opacity-30 active:bg-white/10"><Minus size={18} /></button>
      <input disabled={disabled} inputMode="numeric" value={value ?? ''} placeholder="–" aria-label="Score"
        onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); onChange(v === '' ? null : Math.min(99, +v)); }}
        className={`tnum text-center font-bold bg-transparent rounded-lg outline-none focus:ring-2 focus:ring-lime/50 disabled:opacity-90 ${big ? 'w-20 text-5xl h-16' : 'w-14 text-3xl h-12'} ${lead ? 'text-lime' : 'text-white'}`} />
      <button disabled={disabled} onClick={() => onChange((value ?? 0) + 1)} aria-label="Plus one" className="h-11 w-11 rounded-xl bg-white/[.05] border border-line grid place-items-center disabled:opacity-30 active:bg-white/10"><Plus size={18} /></button>
    </div>
  );
}

function CourtCard({ st, r, m, setScore, locked, tv }) {
  const sc = st.scores[sk(r, m.court)] || {};
  const fin = done(sc);
  const lead = (x, y) => Number.isFinite(x) && Number.isFinite(y) && x > y;
  const row = (team, side, other) => (
    <div className="flex items-center justify-between gap-2">
      <div className="flex flex-col gap-1 min-w-0">{team.map((id) => <Tag key={id} id={id} big={tv}>{pname(st, id)}</Tag>)}</div>
      {tv
        ? <div className={`tnum text-6xl font-bold ${lead(sc[side], sc[other]) ? 'text-lime' : 'text-white'}`}>{sc[side] ?? '–'}</div>
        : <Score value={sc[side]} lead={lead(sc[side], sc[other])} disabled={locked} onChange={(v) => setScore(r, m.court, side, v)} />}
    </div>
  );
  return (
    <Card className={`p-4 ${tv ? 'p-5' : ''}`}>
      <div className="flex items-center justify-between mb-3">
        <h3 className={`font-semibold ${tv ? 'text-xl' : ''}`}>Court {m.court}</h3>
        <span className={`text-xs font-semibold inline-flex items-center gap-1 ${fin ? 'text-lime' : 'text-white/40'}`}>{fin ? <><Check size={14} />Final</> : 'In play'}</span>
      </div>
      <div className="space-y-2">
        {row(m.a, 'a', 'b')}
        <div className="flex items-center gap-3 text-[11px] text-white/35 font-semibold"><div className="h-px flex-1 bg-line" />VS<div className="h-px flex-1 bg-line" /></div>
        {row(m.b, 'b', 'a')}
      </div>
    </Card>
  );
}

function RoundPills({ st, round, setRound }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-bar -mx-4 px-4 pb-1">
      {st.rounds.map((rd, r) => {
        const n = rd.filter((m) => done(st.scores[sk(r, m.court)])).length;
        return (
          <button key={r} onClick={() => setRound(r)} className={`relative shrink-0 h-12 w-14 rounded-2xl text-sm font-bold border tnum ${round === r ? 'bg-lime text-ink border-lime' : 'bg-card border-line text-white/75'}`}>
            R{r + 1}
            <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-0.5">{rd.map((_, i) => <span key={i} className={`h-1 w-1 rounded-full ${i < n ? (round === r ? 'bg-ink' : 'bg-lime') : (round === r ? 'bg-ink/25' : 'bg-white/15')}`} />)}</span>
            {st.locked[r] && <Lock size={10} className="absolute top-1 right-1 opacity-70" />}
          </button>
        );
      })}
    </div>
  );
}

function Matches({ st, set, round, setRound, timer, readonly, dl, saves }) {
  const [saved, setSaved] = useState('');
  const roundLocked = !!st.locked[round], locked = roundLocked || readonly;
  const setScore = (r, c, side, v) => set((s) => {
    const cur = { ...(s.scores[sk(r, c)] || {}) };
    cur[side] = v;
    if (s.mode === 'points') {
      const o = side === 'a' ? 'b' : 'a';
      if (v === null) cur[o] = null;
      else { cur[side] = Math.min(v, s.target); cur[o] = s.target - cur[side]; }
    }
    return { ...s, scores: { ...s.scores, [sk(r, c)]: cur } };
  });
  return (
    <div className="space-y-4">
      <RoundPills st={st} round={round} setRound={setRound} />
      {st.mode === 'timed' && <TimerBar t={timer} minutes={st.minutes} readonly={readonly} />}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold">Round {round + 1}</h2>
          <p className="text-xs text-white/45">{st.mode === 'points' ? `Played to ${st.target} points` : `${st.minutes} minutes · ${st.rounds.length} rounds`}</p>
        </div>
        <button onClick={() => set((s) => ({ ...s, locked: { ...s.locked, [round]: !roundLocked } }))} disabled={readonly}
          className={`h-10 px-3.5 rounded-full border text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 ${roundLocked ? 'bg-lime/10 border-lime/40 text-lime' : 'border-line text-white/70 bg-card'}`}>
          {roundLocked ? <Lock size={15} /> : <Unlock size={15} />}{roundLocked ? 'Locked' : 'Lock round'}
        </button>
      </div>
      {st.rounds[round].map((m) => <CourtCard key={m.court} st={st} r={round} m={m} setScore={setScore} locked={locked} />)}
      {round < st.rounds.length - 1 && <Btn className="w-full" onClick={() => setRound(round + 1)}>Next round<ChevronRight size={16} /></Btn>}
      {!readonly && <Btn className="w-full" onClick={() => saves.save(st).then(() => setSaved('Game saved. Resume it any time from Setup.'), () => setSaved('Could not save the game.'))}><Save size={16} />Save game</Btn>}
      {saved && <p className="text-xs text-lime/90 -mt-2">{saved}</p>}
      <PdfButton st={st} dl={dl} />
    </div>
  );
}

function StandingsTable({ st, stats, filter, onPick, tv }) {
  const rows = rank(stats.filter((p) => filter === 'all' || (filter === 'men' ? p.id < 8 : p.id >= 8)));
  return (
    <Card className="overflow-hidden">
      <table className={`w-full tnum ${tv ? 'text-lg' : 'text-sm'}`}>
        <thead><tr className="text-white/45 text-xs border-b border-line">
          <th className="text-left font-medium py-2.5 pl-3 w-10">#</th><th className="text-left font-medium">Player</th>
          <th className="text-right font-medium">Pts</th><th className="text-right font-medium">+/−</th><th className="text-right font-medium pr-3">W-L</th>
        </tr></thead>
        <tbody>{rows.map((p, i) => (
          <tr key={p.id} onClick={() => onPick && onPick(p.id)} className={`border-b border-line last:border-0 ${onPick ? 'cursor-pointer hover:bg-white/[.03]' : ''}`}>
            <td className={`pl-3 ${tv ? 'py-1.5' : 'py-2'} font-bold ${i === 0 && p.played ? 'text-lime' : 'text-white/40'}`}>{i + 1}</td>
            <td className="max-w-0 w-full pr-2"><div className="flex items-center gap-2 truncate"><span className={`h-1.5 w-1.5 rounded-full shrink-0 ${p.id < 8 ? 'bg-sky-400' : 'bg-rose-400'}`} /><span className="truncate font-medium">{pname(st, p.id)}</span></div></td>
            <td className={`text-right font-bold ${i === 0 && p.played ? 'text-lime' : ''}`}>{p.pts}</td>
            <td className={`text-right pl-3 ${p.diff > 0 ? 'text-lime/80' : p.diff < 0 ? 'text-rose-300/80' : 'text-white/40'}`}>{p.diff > 0 ? '+' : ''}{p.diff}</td>
            <td className="text-right pr-3 pl-3 text-white/70 whitespace-nowrap">{p.w}-{p.l}{p.d ? `-${p.d}` : ''}</td>
          </tr>))}
        </tbody>
      </table>
    </Card>
  );
}

function Standings({ st, stats, onPick }) {
  const [filter, setFilter] = useState('all');
  const played = st.rounds.flat().length && Object.values(st.scores).filter(done).length;
  return (
    <div className="space-y-4">
      <div className="flex gap-2">{[['all', 'All'], ['men', 'Men'], ['women', 'Women']].map(([k, l]) => <Pill key={k} active={filter === k} onClick={() => setFilter(k)}>{l}</Pill>)}</div>
      <StandingsTable st={st} stats={stats} filter={filter} onPick={onPick} />
      <p className="text-xs text-white/40">{played} of {st.rounds.length * 4} matches scored. Ranked by total points, then +/−, then wins. Tap a player for their match history.</p>
    </div>
  );
}

function HistoryView({ st, stats, player, setPlayer }) {
  const p = stats[player];
  return (
    <div className="space-y-4">
      <select value={player} onChange={(e) => setPlayer(+e.target.value)} className="field h-12 text-base font-semibold" aria-label="Player">
        <optgroup label="Men">{st.men.map((_, i) => <option key={i} value={i}>{pname(st, i)}</option>)}</optgroup>
        <optgroup label="Women">{st.women.map((_, i) => <option key={i} value={i + 8}>{pname(st, i + 8)}</option>)}</optgroup>
      </select>
      <div className="grid grid-cols-3 gap-2">
        {[['Points', p.pts], ['+/−', `${p.diff > 0 ? '+' : ''}${p.diff}`], ['Record', `${p.w}-${p.l}${p.d ? `-${p.d}` : ''}`]].map(([l, v]) => (
          <Card key={l} className="p-3"><div className="text-xs text-white/45">{l}</div><div className="tnum text-2xl font-bold mt-0.5">{v}</div></Card>
        ))}
      </div>
      {p.log.length === 0 && <Card className="p-6 text-center text-white/50 text-sm">No completed matches yet for {pname(st, player)}.</Card>}
      {[...p.log].sort((a, b) => a.round - b.round).map((g) => {
        const res = g.f > g.a ? 'W' : g.f < g.a ? 'L' : 'D';
        return (
          <Card key={g.round} className="p-4">
            <div className="flex items-center justify-between text-xs text-white/45 mb-2"><span className="font-semibold text-white/70">Round {g.round + 1} · Court {g.court}</span>
              <span className={`h-6 w-6 rounded-md grid place-items-center font-bold text-xs ${res === 'W' ? 'bg-lime text-ink' : res === 'L' ? 'bg-rose-400/20 text-rose-200' : 'bg-white/10'}`}>{res}</span></div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1.5 text-sm">
                <div className="flex items-center gap-2"><span className="text-white/40 w-16 shrink-0">Partner</span><Tag id={g.partner}>{pname(st, g.partner)}</Tag></div>
                <div className="flex items-center gap-2 flex-wrap"><span className="text-white/40 w-16 shrink-0">Against</span>{g.opp.map((id) => <Tag key={id} id={id}>{pname(st, id)}</Tag>)}</div>
              </div>
              <div className="tnum text-2xl font-bold whitespace-nowrap"><span className={res === 'W' ? 'text-lime' : ''}>{g.f}</span><span className="text-white/30">–</span>{g.a}</div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function TVBoard({ st, stats, timer, exit, sync, aw }) {
  const [manual, setManual] = useState(null);
  const live = Math.max(0, st.rounds.findIndex((rd, i) => rd.some((m) => !done(st.scores[sk(i, m.court)]))));
  const liveRound = st.rounds.every((rd, i) => rd.every((m) => done(st.scores[sk(i, m.court)]))) ? st.rounds.length - 1 : live;
  const round = manual === null ? liveRound : Math.min(manual, st.rounds.length - 1);
  const setRound = setManual;
  const [filter, setFilter] = useState('all');
  return (
    <div className="min-h-screen p-6 lg:p-8 flex flex-col gap-6">
      <header className="flex items-center justify-between gap-4 flex-wrap">
        <div><div className="text-sm text-lime font-semibold">Mixed Americano · Round {round + 1} of {st.rounds.length}{sync === 'live' ? ' · Live' : ''}</div><h1 className="text-4xl font-bold tracking-tight">{st.title}</h1></div>
        <div className="flex items-center gap-3">
          <div className="flex flex-wrap gap-1.5">{st.rounds.map((_, r) => <button key={r} onClick={() => setRound(r)} className={`h-10 w-12 rounded-xl text-sm font-bold tnum border ${r === round ? 'bg-lime text-ink border-lime' : 'border-line text-white/60'}`}>R{r + 1}</button>)}</div>
          <button onClick={() => setManual(null)} className={`h-10 px-3 rounded-xl text-sm font-bold border inline-flex items-center gap-1.5 ${manual === null ? 'bg-lime/15 border-lime/50 text-lime' : 'border-line text-white/60'}`}><span className={`h-2 w-2 rounded-full ${manual === null ? 'bg-lime animate-pulse' : 'bg-white/30'}`} />Follow live</button>
          <AwakeButton aw={aw} label />
          <Btn onClick={exit}><X size={18} />Exit TV</Btn>
        </div>
      </header>
      <div className="grid lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-6 flex-1">
        <section className="space-y-4">
          {st.mode === 'timed' && <TimerBar t={timer} minutes={st.minutes} big readonly={sync === 'readonly'} />}
          <div className="grid md:grid-cols-2 gap-4">{st.rounds[round].map((m) => <CourtCard key={m.court} st={st} r={round} m={m} tv />)}</div>
        </section>
        <section className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="text-2xl font-bold flex items-center gap-2"><Trophy className="text-lime" />Live standings</h2>
            <div className="flex gap-1.5">{[['all', 'All'], ['men', 'Men'], ['women', 'Women']].map(([k, l]) => <Pill key={k} active={filter === k} onClick={() => setFilter(k)}>{l}</Pill>)}</div></div>
          <StandingsTable st={st} stats={stats} filter={filter} tv />
        </section>
      </div>
    </div>
  );
}

function ResetDialog({ close, set }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-4" role="dialog" aria-modal="true">
      <Card className="p-5 w-full max-w-sm space-y-4">
        <div className="flex gap-3"><AlertTriangle className="text-rose-300 shrink-0" /><div><h2 className="font-bold text-lg">Reset tournament?</h2><p className="text-sm text-white/55">This cannot be undone. Export a backup first if you might need it.</p></div></div>
        <div className="grid gap-2">
          <Btn onClick={() => { set((s) => ({ ...s, drawId: newId(), scores: {}, locked: {}, timer: { running: false, endAt: 0, left: s.minutes * 60, fresh: true } })); close(); }}>Clear scores, keep players & draw</Btn>
          <Btn danger onClick={() => { set(blank()); close(); }}>Reset everything</Btn>
          <Btn onClick={close}>Cancel</Btn>
        </div>
      </Card>
    </div>
  );
}

/* ---------- live sync through the artifact database ---------- */
const CFG_KEYS = ['title', 'men', 'women', 'mode', 'target', 'minutes', 'sessionMin', 'changeover', 'roundCount', 'rounds', 'drawId', 'warmup'];
const cfgJson = (s) => JSON.stringify(CFG_KEYS.map((k) => s[k]));
const locksJson = (s) => JSON.stringify({ drawId: s.drawId, locked: s.locked });
const timerJson = (s) => JSON.stringify(s.timer || null);
const scoreJson = (s, k) => JSON.stringify({ a: s.scores[k]?.a ?? null, b: s.scores[k]?.b ?? null, drawId: s.drawId });
const num = (v) => (Number.isFinite(v) ? v : null);
function scoresFor(map, drawId) {
  const out = {};
  for (const k in map) { try { const v = JSON.parse(map[k]); if (v.drawId === drawId) out[k] = { a: num(v.a), b: num(v.b) }; } catch (e) { /* skip */ } }
  return out;
}
function useLiveSync(st, set, sync, setSync) {
  const dbRef = useRef(null);
  const remote = useRef({ config: null, locks: null, timer: null, scores: {}, seen: {} });
  const pending = useRef({});
  const io = useRef({ inflight: {}, latest: {} });
  const goReadonly = () => {
    setSync('readonly');
    set((s) => ({ ...s, scores: scoresFor(remote.current.scores, s.drawId) }));
  };
  const put = (path, json) => {
    const { inflight, latest } = io.current;
    latest[path] = json;
    if (inflight[path]) return;
    const go = () => {
      const v = latest[path]; delete latest[path];
      inflight[path] = dbRef.current.doc(path).set({ json: v })
        .catch((e) => {
          if (/grant|writer|permission|denied|forbidden/i.test(String((e && (e.code || e.message)) || e))) goReadonly();
          else setSync('error');
        })
        .finally(() => { inflight[path] = null; if (path in latest) go(); });
    };
    go();
  };
  useEffect(() => {
    if (!window.claude || !window.claude.use) return;
    setSync('connecting');
    let gotConfig = false;
    const to = setTimeout(() => { if (!gotConfig) setSync((s) => (s === 'connecting' ? 'error' : s)); }, 10000);
    window.claude.use('db').then((db) => {
      if (!db) { clearTimeout(to); setSync('signedout'); return; }
      dbRef.current = db;
      window.claude.use('user').then((u) => u && u.can && u.can('data.write')).then((ok) => { if (ok === false) setSync('readonly'); }).catch(() => {});
      const fail = () => setSync('error');
      db.doc('meta/config').onSnapshot((snap) => {
        if (!snap.exists) {
          if (!(snap.metadata && snap.metadata.fromCache)) { gotConfig = true; clearTimeout(to); setSync((s) => (s === 'live' || s === 'readonly' ? s : 'empty')); }
          return;
        }
        gotConfig = true; clearTimeout(to);
        const json = snap.data().json; remote.current.config = json;
        try {
          const vals = JSON.parse(json); const cfg = {};
          CFG_KEYS.forEach((k, i) => { cfg[k] = vals[i]; });
          if (!verifyDraw(cfg.rounds).ok) return;
          set((s) => ({ ...s, ...cfg, scores: cfg.drawId === s.drawId ? s.scores : scoresFor(remote.current.scores, cfg.drawId), locked: cfg.drawId === s.drawId ? s.locked : {} }));
          setSync((x) => (x === 'readonly' ? x : 'live'));
        } catch (e) { fail(); }
      }, fail);
      db.doc('meta/locks').onSnapshot((snap) => {
        remote.current.seen.locks = true;
        if (!snap.exists) return;
        const json = snap.data().json; remote.current.locks = json;
        try { const v = JSON.parse(json); set((s) => (v.drawId === s.drawId ? { ...s, locked: v.locked || {} } : s)); } catch (e) { /* ignore */ }
      }, fail);
      db.doc('meta/timer').onSnapshot((snap) => {
        remote.current.seen.timer = true;
        if (!snap.exists) return;
        const json = snap.data().json; remote.current.timer = json;
        try { const v = JSON.parse(json); if (v) set((s) => ({ ...s, timer: v })); } catch (e) { /* ignore */ }
      }, fail);
      db.collection('scores').onSnapshot((qs) => {
        remote.current.seen.scores = true;
        const map = {};
        qs.docs.forEach((d) => { map[d.id] = d.data().json; });
        remote.current.scores = map;
        set((s) => {
          const fresh = scoresFor(map, s.drawId), scores = { ...s.scores };
          const keys = new Set([...Object.keys(fresh), ...Object.keys(s.scores)]);
          keys.forEach((k) => {
            const p = pending.current[k];
            if (p) {
              if (map[k] === p.json || Date.now() - p.t > 1200) delete pending.current[k];
              else return; // our own newer write is still landing
            }
            if (fresh[k]) scores[k] = fresh[k]; else if (map[k] === undefined || JSON.parse(map[k]).drawId !== s.drawId) { /* keep local */ } else delete scores[k];
          });
          return { ...s, scores };
        });
      }, fail);
    }).catch(() => setSync('error'));
    return () => clearTimeout(to);
  }, []);
  // push local changes
  useEffect(() => {
    if (sync !== 'live' || !dbRef.current) return;
    const r = remote.current;
    const c = cfgJson(st); if (c !== r.config) { r.config = c; put('meta/config', c); }
    const l = locksJson(st); if (r.seen.locks && l !== r.locks) { r.locks = l; put('meta/locks', l); }
    const t = timerJson(st); if (r.seen.timer && t !== r.timer && st.timer) { r.timer = t; put('meta/timer', t); }
    if (r.seen.scores) Object.keys(st.scores).forEach((k) => {
      const j = scoreJson(st, k);
      if (j !== r.scores[k]) { r.scores = { ...r.scores, [k]: j }; pending.current[k] = { json: j, t: Date.now() }; put(`scores/${k}`, j); }
    });
  }, [st, sync]);
}

const SYNC_LABEL = { live: 'Live · synced to all screens', readonly: 'Live · view only', connecting: 'Connecting live sync…', empty: 'Live sync ready · not started', signedout: 'Sign in to claude.ai for live sync', error: 'Sync problem · saved on this device' };

function App() {
  const [st, set] = useState(load);
  const [tab, setTab] = useState('matches');
  const [round, setRound] = useState(() => {
    const r = st.rounds.findIndex((rd, i) => rd.some((m) => !done(st.scores[sk(i, m.court)])));
    return r < 0 ? st.rounds.length - 1 : r;
  });
  const [tv, setTv] = useState(false);
  const [player, setPlayer] = useState(0);
  const [resetOpen, setResetOpen] = useState(false);
  const [saved, setSaved] = useState(true);
  const [sync, setSync] = useState('local');
  useLiveSync(st, set, sync, setSync);
  const timer = useTimer(st, set);
  const dl = useDownloads();
  const aw = useAwake();
  const saves = useSaves(sync === 'live');
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(st)); setSaved(true); } catch (e) { setSaved(false); }
  }, [st]);
  const stats = useMemo(() => computeStats(st), [st]);
  const verify = useMemo(() => verifyDraw(st.rounds), [st.rounds]);
  const hasScores = Object.values(st.scores).some((s) => s && (Number.isFinite(s.a) || Number.isFinite(s.b)));
  useEffect(() => {
    if (st.rounds.length !== wantRounds(st) && !hasScores && sync !== 'connecting') set((s) => ({ ...s, ...newDraw(s) }));
  }, [st.mode, st.minutes, st.sessionMin, st.changeover, st.roundCount, st.warmup, sync]);
  useEffect(() => { if (round > st.rounds.length - 1) setRound(st.rounds.length - 1); }, [st.rounds.length]);
  useEffect(() => { const u = () => unlockAudio(); window.addEventListener('pointerdown', u); return () => window.removeEventListener('pointerdown', u); }, []);
  const pick = (id) => { setPlayer(id); setTab('history'); };

  if (tv) return <TVBoard st={st} stats={stats} timer={timer} sync={sync} aw={aw} exit={() => setTv(false)} />;

  const tabs = [['setup', 'Setup', Users], ['matches', 'Matches', LayoutGrid], ['standings', 'Standings', Trophy], ['history', 'History', HistoryIcon]];
  return (
    <div className="md:py-8 min-h-screen">
      <div className="device mx-auto max-w-md min-h-screen md:min-h-[calc(100vh-4rem)] relative flex flex-col bg-ink">
        <header className="sticky top-0 z-20 bg-ink/90 backdrop-blur border-b border-line px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] text-white/45 flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${sync === 'live' ? 'bg-lime animate-pulse' : sync === 'error' ? 'bg-rose-400' : sync === 'connecting' || sync === 'empty' ? 'bg-amber-300' : saved ? 'bg-white/50' : 'bg-rose-400'}`} />{SYNC_LABEL[sync] || (saved ? 'Saved on this device' : 'Not saving: storage unavailable')}</div>
            <h1 className="text-lg font-bold truncate">{st.title || 'Mixed Americano'}</h1>
          </div>
          <div className="flex gap-2 shrink-0"><AwakeButton aw={aw} />
          <button onClick={() => setTv(true)} className="h-10 px-3 rounded-xl border border-line bg-card text-sm font-semibold inline-flex items-center gap-2 shrink-0 hover:border-lime/50"><Monitor size={16} className="text-lime" />TV Board</button></div>
        </header>
        <main className="flex-1 px-4 py-4 pb-28">
          {sync === 'readonly' && <p className="text-xs text-white/50 mb-3">You're watching live. Only the organiser and invited scorers can change scores.</p>}
          {sync === 'empty' && (
            <Card className="p-4 mb-4 border-lime/30 space-y-3">
              <p className="text-sm text-white/70">No live tournament is running yet. Start one from this device and every screen with the link will follow it.</p>
              <Btn primary className="w-full" onClick={() => setSync('live')}>Start live tournament</Btn>
            </Card>
          )}
          {tab === 'setup' && <fieldset disabled={sync === 'readonly'} className="min-w-0 disabled:opacity-60"><Setup st={st} set={set} verify={verify} hasScores={hasScores} openReset={() => setResetOpen(true)} dl={dl} saves={saves} shared={sync === 'live'} /></fieldset>}
          {tab === 'matches' && <Matches st={st} set={set} readonly={sync === 'readonly'} dl={dl} saves={saves} round={round} setRound={setRound} timer={timer} />}
          {tab === 'standings' && <Standings st={st} stats={stats} onPick={pick} />}
          {tab === 'history' && <HistoryView st={st} stats={stats} player={player} setPlayer={setPlayer} />}
        </main>
        <nav className="sticky bottom-0 z-20 bg-ink/95 backdrop-blur border-t border-line grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
          {tabs.map(([k, l, I]) => (
            <button key={k} onClick={() => setTab(k)} className={`h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${tab === k ? 'text-lime' : 'text-white/45 hover:text-white/75'}`}>
              <I size={20} strokeWidth={tab === k ? 2.4 : 1.8} />{l}
            </button>
          ))}
        </nav>
      </div>
      {resetOpen && <ResetDialog close={() => setResetOpen(false)} set={set} />}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
