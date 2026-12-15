// Keep the screen on: Screen Wake Lock where the frame allows it, otherwise a
// tiny silent looping video (the classic iPad/iPhone trick). Must start from a tap.
import media from 'nosleep.js/src/media.js';
let lock = null, video = null, want = false;
function makeVideo() {
  const v = document.createElement('video');
  v.setAttribute('playsinline', ''); v.setAttribute('muted', ''); v.muted = true; v.loop = true;
  v.setAttribute('title', 'Keep screen awake');
  Object.assign(v.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0.01', pointerEvents: 'none', left: '0', bottom: '0' });
  for (const [type, src] of [['webm', media.webm], ['mp4', media.mp4]]) { const s = document.createElement('source'); s.src = src; s.type = `video/${type}`; v.appendChild(s); }
  document.body.appendChild(v);
  return v;
}
async function tryLock() {
  try {
    if (!('wakeLock' in navigator)) return false;
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
    return true;
  } catch (e) { lock = null; return false; }
}
async function tryVideo() {
  try { video = video || makeVideo(); await video.play(); return true; } catch (e) { return false; }
}
export async function keepAwake() {
  want = true;
  if (lock) return 'lock';
  if (await tryLock()) return 'lock';
  return (await tryVideo()) ? 'video' : 'failed';
}
export function allowSleep() {
  want = false;
  if (lock) { lock.release().catch(() => {}); lock = null; }
  if (video) video.pause();
}
export const awakeActive = () => !!lock || (!!video && !video.paused);
// Locks drop when the page is hidden; take it back when it returns.
document.addEventListener('visibilitychange', () => { if (want && document.visibilityState === 'visible') { tryLock().then((ok) => { if (!ok) tryVideo(); }); } });
