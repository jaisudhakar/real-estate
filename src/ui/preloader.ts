import { logo, barPath } from './logo';
import { barBox } from './ui';
const c = (x: number) => Math.min(1, Math.max(0, x)), out = (t: number) => 1 - (1 - c(t)) ** 4, io = (t: number) => { t = c(t); return t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; }, mix = (a: number, b: number, t: number) => a + (b - a) * t;
/* a gold tile falls, splits into a window, the house is painted round it; then the white page folds up into the bar */
export function preloader(el: HTMLElement) {
  const soft = matchMedia('(prefers-reduced-motion:reduce)').matches; el.innerHTML = `<div class="page"></div>${logo()}`; const page = el.querySelector<HTMLElement>('.page')!, svg = el.querySelector<SVGSVGElement>('svg')!; const g = (s: string) => svg.querySelector<SVGElement>(s)!, panes = [...svg.querySelectorAll<SVGElement>('.l-win rect')], letters = [...svg.querySelectorAll<SVGElement>('.l-name text')];
  const [sun, a, b, line, sub] = ['.l-sun', '.l-a', '.l-b', '.l-line', '.l-sub'].map(g); let t0 = performance.now(), ready = 0, foldAt = 0, resolve: () => void, unfold: () => void; const over = new Promise<void>(r => (resolve = r)), folding = new Promise<void>(r => (unfold = r)); const L = 3.1;
  const frame = (now: number) => {
    const t = soft ? 99 : (now - t0) / 1000 * 1.7; const W = innerWidth, H = innerHeight;
    // the drawing window: close on the tile first, then the whole mark
    const z = io((t - 1.15) / 1.35), vw = mix(26, 200, z), vh = mix(15.1, 116, z), cx = mix(111.5, 100, z), cy = mix(21, 58, z); svg.setAttribute('viewBox', `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`);
    const fall = c(t / .52), y = -26 * (1 - fall * fall), land = t > .52 ? Math.exp(-(t - .52) * 7) * Math.sin((t - .52) * 22) : 0, turn = io((t - .60) / .45) * 90, split = out((t - .92) / .4);
    const spin = ready ? 0 : c((t - L) / .4); panes.forEach((p, i) => { const sx = i % 2 ? 1 : -1, sy = i > 1 ? 1 : -1, gap = mix(-.55, 0, split); p.setAttribute('transform', `translate(0 ${y - land * .5}) rotate(${turn} 111.45 22.45) translate(${sx * gap} ${sy * gap}) `); const k = (now / 260 + [0, 1, 3, 2][i]) % 4; p.style.opacity = String(1 - spin * .75 * c(1 - Math.abs(k - 1))); });
    const up = (e: SVGElement, s: number, d: number) => { const k = out((t - s) / d); e.style.clipPath = `inset(${(1 - k) * 100}% 0 0 0)`; }; up(b, 1.25, .9); up(a, 1.55, .85); const lk = out((t - 1.45) / .9); line.setAttribute('d', `M${mix(100, 42, lk)} 74H${mix(100, 158, lk)}`); line.style.opacity = String(c(lk * 9)); sun.setAttribute('cy', String(mix(98, 66, out((t - 1.9) / 1.1))));
    letters.forEach((e, i) => { const k = out((t - 1.95 - i * .055) / .7); e.setAttribute('transform', `translate(0 ${(1 - k) * 16})`); e.style.opacity = String(c(k * 1.4)); }); sub.style.opacity = String(c((t - 2.55) / .5));
    if (ready && !foldAt && t > L) { foldAt = now; unfold(); }
    const f = foldAt ? c((now - foldAt) / (soft ? 10 : 850)) : 0, e = io(f), bb = barBox(); page.style.clipPath = `path('${barPath(mix(0, bb.x, e), mix(0, bb.y, e), mix(W, bb.w, e), mix(H, bb.h, e), mix(0, bb.r, e), mix(W * .4, bb.sw, e), mix(0, bb.sh, e))}')`;
    const w0 = Math.min(W * .62, 380), h0 = w0 * .58, le = document.querySelector('.bar .logo')!.getBoundingClientRect(); svg.style.left = mix((W - w0) / 2, le.left, e) + 'px'; svg.style.top = mix((H - h0) / 2, le.top, e) + 'px'; svg.style.width = mix(w0, le.width, e) + 'px'; svg.style.height = mix(h0, le.height, e) + 'px';
    if (f >= 1) { document.body.classList.add('up'); requestAnimationFrame(() => requestAnimationFrame(() => { el.remove(); resolve(); })); return; } requestAnimationFrame(frame);
  };
  document.fonts.load("600 25px 'Bodoni Moda Variable'").finally(() => { t0 = performance.now(); requestAnimationFrame(frame); }); return { ready: () => { ready = 1; }, over, folding };
}
