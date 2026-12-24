import '@fontsource-variable/bodoni-moda'; import '@fontsource-variable/figtree'; import './ui/style.css';
import { build, wire } from './ui/ui'; import { preloader } from './ui/preloader'; import { set, get, go } from './store'; import { reason, remember, forced, starting, started, type Why } from './ui/choose';
import type { Show } from './show'; import type { Stage } from './world/stage';
const $ = (s: string) => document.querySelector<HTMLElement>(s)!, body = document.body, ask = new URLSearchParams(location.search), hand = $('#hand'); build($('#ui')); const pre = preloader($('#pre')); const app: any = { set, get, go }; if (import.meta.env.DEV || ask.has('debug')) (window as any).app = app;
let show: Show | null = null, page: ReturnType<typeof wire> | null = null, used = false, turn = 0;
const open = async (s: Show) => { show?.stop(); show = s; page ? page.use(s) : (page = wire(s, hand)); pre.ready(); await pre.over; set({ ready: true }); };
/** a short word in the corner */
const say = (text: string, act?: [string, () => void]) => { $('.slow')?.remove(); const p = document.createElement('div'); p.className = 'slow glass'; p.setAttribute('role', 'status'); p.innerHTML = '<p></p><button>OK</button>'; p.firstElementChild!.textContent = text; const ok = p.querySelector('button')!; ok.onclick = () => p.remove(); if (act) { const b = document.createElement('button'); b.className = 'also'; b.textContent = act[0]; b.onclick = () => { p.remove(); act[1](); }; ok.after(b); } body.append(p); };
const WORDS: Partial<Record<Why, string>> = { none: 'This browser cannot draw in 3D, so you are seeing the light version.', soft: 'You are seeing the light version, because this browser is not using the graphics card. Turn on hardware acceleration in its settings to see the 3D run well.', small: 'You are seeing the light version, which suits this device.', hung: 'The 3D did not finish loading last time, so this is the light version.', slow: 'The 3D was running slowly here, so we switched to the light version.', failed: 'The 3D could not start, so you are seeing the light version.' };
async function light(why: Why) {
  const me = ++turn; started(); const { Light } = await import('./light'); if (me !== turn) return; const s = new Light(hand); app.show = s; app.stage = null; await s.want(); await open(s); if (me !== turn) return; const w = WORDS[why]; if (w) say(w, why === 'none' ? undefined : ['Try 3D', to3d]);
}
async function live() {
  const me = ++turn; used = true; starting(); const mine = () => me === turn; const late = setTimeout(() => mine() && !forced() && light('slow'), 15000);
  try {
    const { Stage: S } = await import('./world/stage'); if (!mine()) return; const el = document.createElement('canvas'); el.id = 'gl'; const s: Stage = new S(el); el.addEventListener('webglcontextlost', e => { e.preventDefault(); if (mine()) light('failed'); }); s.slow = () => { if (!mine()) return; if (forced()) say('The 3D is running slowly here. The light version shows the same homes in pictures.', ['Light version', toLight]); else light('slow'); };
    app.stage = app.show = s; await s.load(() => {}); clearTimeout(late); if (!mine()) return s.stop(); hand.append(el); if (ask.has('still')) (window as any).still = true;
    const up = open(s); await pre.folding; if (!ask.has('still')) requestAnimationFrame(s.loop); await up; $('.wait')?.remove(); await s.rest(); if (mine()) started();
  } catch (e) { clearTimeout(late); console.error(e); if (mine()) light('failed'); }
}
const toLight = () => { remember('light'); light('asked'); };
/** a page that has already closed its 3D starts afresh; otherwise the pictures stay until the 3D is ready */
const to3d = () => { remember('3d'); if (used) { const u = new URL(location.href); u.searchParams.delete('light'); if (!forced()) u.searchParams.set('3d', ''); u.href === location.href ? location.reload() : location.replace(u); return; } const w = document.createElement('div'); w.className = 'wait glass'; w.setAttribute('role', 'status'); w.textContent = 'Loading the 3D…'; body.append(w); live(); };
$('.mode').addEventListener('click', e => { const m = (e.target as Element).closest<HTMLElement>('[data-mode]')?.dataset.mode; if (m === '3d') to3d(); if (m === 'light') toLight(); });
const why = reason(); why ? light(why) : live();
