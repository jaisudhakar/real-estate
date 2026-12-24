/* 3D or the light version? Nobody should have to sit in front of a page that hangs. */
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } } };
const MODE = 'solstice-mode', START = 'solstice-start', LONG = 10000, ask = new URLSearchParams(location.search);
export type Why = 'asked' | 'saved' | 'none' | 'soft' | 'small' | 'hung' | 'slow' | 'failed';
export const remember = (m: '3d' | 'light') => store.set(MODE, m);
/** the visitor picked 3D by hand: then we may advise, but not switch */
export const forced = () => ask.has('3d') || store.get(MODE) === '3d';
/** a mark that stays behind when the 3D never got going, so the next visit does not hang again */
export const starting = () => { const t = Date.now(); store.set(START, String(t)); addEventListener('pagehide', () => { if (Date.now() - t < LONG) store.set(START, null); }); };
export const started = () => store.set(START, null);
function graphics(): 'none' | 'soft' | 'ok' {
  try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'none'; const x = g.getExtension('WEBGL_debug_renderer_info'), name = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) ? 'soft' : 'ok'; } catch { return 'none'; }
}
/** a reason to show the light version, or null for 3D */
export function reason(): Why | null {
  if (ask.has('light')) return 'asked'; if (ask.has('3d')) return null; const t = +(store.get(START) ?? 0); if (t) { store.set(START, null); if (Date.now() - t > LONG) { store.set(MODE, null); return 'hung'; } }
  const m = store.get(MODE); if (m === 'light') return 'saved'; const g = graphics(); if (g === 'none') return 'none'; if (m === '3d') return null; if (g === 'soft') return 'soft'; const n = navigator as any; return n.deviceMemory <= 2 || n.connection?.saveData ? 'small' : null;
}
