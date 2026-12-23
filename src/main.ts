import '@fontsource-variable/bodoni-moda'; import '@fontsource-variable/figtree'; import './ui/style.css';
import { Stage } from './world/stage'; import { build, wire } from './ui/ui'; import { preloader } from './ui/preloader'; import { set, get, go } from './store';
const canvas = document.querySelector<HTMLCanvasElement>('#gl')!; build(document.querySelector('#ui')!); const pre = preloader(document.querySelector('#pre')!);
const fail = (e: unknown) => { console.error(e); document.querySelector('#pre')?.remove(); document.body.classList.add('up'); const p = document.createElement('div'); p.className = 'sorry'; p.innerHTML = '<h1>The 3D view could not start</h1><p>This site needs WebGL 2 and a graphics card. Reload the page, or switch on hardware acceleration in the browser settings.</p>'; document.body.append(p); };
const slow = () => { const p = document.createElement('div'); p.className = 'slow glass'; p.setAttribute('role', 'status'); p.innerHTML = '<p>This browser is drawing without the graphics card, so 3D will be slow. Turn on hardware acceleration in its settings, then restart it.</p><button>Got it</button>'; p.querySelector('button')!.onclick = () => p.remove(); document.body.append(p); };
(async () => {
  try {
    const stage = new Stage(canvas); if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) (window as any).app = { stage, set, get, go };
    let wired = false; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('context lost'); }); await stage.load(() => {}); if (!wired) { wire(stage, canvas); wired = true; } pre.ready(); await pre.folding; if (!new URLSearchParams(location.search).has('still')) requestAnimationFrame(stage.loop); else (window as any).still = true;
    await pre.over; set({ ready: true }); if (stage.q.soft) slow(); stage.rest();
  } catch (e) { fail(e); }
})();
