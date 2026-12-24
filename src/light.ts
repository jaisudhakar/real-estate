import { get, on, current } from './store';
import { byId, RESIDENCES } from './data/residences';
import type { Show, Point } from './show';
import map from './data/light.json';
/* The light version: pictures taken from the 3D beforehand, four hours of the day for every view, so any computer can show them. */
const HOURS = [15.5, 17.67, 19.75, 21.67], SIZE = { w: [1600, 900], h: [720, 1480] } as const; type Shape = keyof typeof SIZE; const none: Point = { x: 0, y: 0, ok: false };
interface Scene { key: string; el: HTMLElement; img: (HTMLImageElement | undefined)[]; got: boolean[] }
export class Light implements Show {
  light = true; paused = false; compass = 0; tick: ((dt: number) => void)[] = []; still = false; rig = { held: false, vy: 0, vp: 0, ty: 0, tp: 0, tz: 1, idle: 0, drag() {}, wheel() {} };
  private el = document.createElement('div'); private band = document.createElement('i'); private now?: Scene; private next?: Scene; private off: () => void; private size = () => { this.want(); this.follow(); };
  constructor(host: HTMLElement) { this.el.className = 'pics'; this.el.append(this.band); host.append(this.el); document.body.classList.add('light', 'lite'); this.off = on(() => { this.want(); this.follow(); }); addEventListener('resize', this.size); }
  stop() { this.off(); removeEventListener('resize', this.size); this.el.remove(); document.body.classList.remove('light', 'lite'); }
  private get shape(): Shape { return innerWidth < innerHeight ? 'h' : 'w'; }
  /** the west tower is the east one in a mirror, so its rooms are too */
  private scene() { const s = get(), r = current(), room = s.view === 'room'; return { name: s.view === 'tower' ? 'tower' : s.view === 'arrival' ? `spot_${s.spot}` : room ? `${r.plan}_${s.room}` : `floor_${r.plan === 'penthouse' ? 'P' : r.tower}`, flip: room && r.tower === 'A' }; }
  private get across() { return get().view === 'floor' ? .85 : .5; }
  /** the hours either side of the clock, and how far it is between them */
  private hours() { const t = get().time; let i = 0; while (i < 2 && t >= HOURS[i + 1]) i++; const k = Math.min(1, Math.max(0, (t - HOURS[i]) / (HOURS[i + 1] - HOURS[i]))); return { i, k: k < .02 ? 0 : k > .98 ? 1 : k }; }
  /** bring up the right picture; resolves once it can be seen */
  async want(): Promise<void> {
    const { name, flip } = this.scene(), sh = this.shape, key = `${name}_${sh}${flip}`; let c = this.now?.key === key ? this.now : this.next?.key === key ? this.next : undefined;
    if (!c) { const el = document.createElement('div'); el.className = 'pic'; el.style.setProperty('--x', `${this.across * 100}%`); if (flip) el.style.transform = 'scaleX(-1)'; c = { key, el, img: [], got: [] }; }
    if (c !== this.next) this.next?.el.remove(); this.next = c === this.now ? undefined : c; if (this.next && !c.el.isConnected) this.el.insertBefore(c.el, this.band); this.still = c === this.now;
    const { i, k } = this.hours(), need = [k < 1 ? i : -1, k > 0 ? i + 1 : -1].filter(h => h >= 0); await Promise.all(need.map(h => this.load(c!, name, sh, h))); this.mix(c);
    if (this.next !== c || !need.some(h => c!.got[h])) return; const old = this.now; this.now = c; this.next = undefined; this.still = true; void c.el.offsetWidth; c.el.classList.add('on'); if (old) setTimeout(() => old !== this.now && old.el.remove(), 700); this.follow();
  }
  private async load(c: Scene, name: string, sh: Shape, h: number) {
    if (c.got[h]) return; let m = c.img[h]; if (!m) { m = c.img[h] = new Image(); m.alt = ''; m.draggable = false; m.style.opacity = '0'; m.src = `./assets/light/${name}_${sh}${h}.webp`; const later = c.img.findIndex((q, j) => q && j > h); c.el.insertBefore(m, later < 0 ? null : c.img[later]!); }
    try { await m.decode(); c.got[h] = true; } catch { m.remove(); c.img[h] = undefined; }
  }
  private mix(c: Scene) { const { i, k } = this.hours(); c.img.forEach((m, h) => m && (m.style.opacity = String(!c.got[h] ? 0 : h === i ? 1 : h === i + 1 ? (c.got[i] ? k : 1) : 0))); }
  private follow() { requestAnimationFrame(() => this.tick.forEach(f => f(0))); }
  /** from a place in the picture to a place on the screen: the picture always covers the window */
  private put(x: number, y: number): Point { const [w, h] = SIZE[this.shape], s = Math.max(innerWidth / w, innerHeight / h); return { x: (innerWidth - w * s) * this.across + x * w * s, y: (innerHeight - h * s) * .5 + y * h * s, ok: true }; }
  private box(id: string) { const r = byId(id)!, b = (map as any)[this.shape].tower[r.tower][r.index] as number[], p = this.put(b[0], b[1]), q = this.put(b[2], b[3]); return { x0: p.x, y0: p.y, x1: q.x, y1: q.y }; }
  pickFloor(x: number, y: number) { let best: string | null = null, d = 1e9; for (const r of RESIDENCES) { const b = this.box(r.id), m = Math.abs(y - (b.y0 + b.y1) / 2); if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && m < d) { d = m; best = r.id; } } return best; }
  hover(id: string | null) { this.band.classList.toggle('on', !!id); if (!id) return; const b = this.box(id); Object.assign(this.band.style, { left: `${b.x0}px`, top: `${b.y0}px`, width: `${b.x1 - b.x0}px`, height: `${b.y1 - b.y0}px` }); this.follow(); }
  tipAt(id: string) { const b = this.box(id), side = byId(id)!.tower === 'B' ? 1 : -1; return { x: side > 0 ? b.x1 : b.x0, y: (b.y0 + b.y1) / 2, ok: true, side }; }
  dotAt(i: number) { const p = (map as any)[this.shape][this.scene().name]?.[i] as number[]; return p && this.still ? this.put(p[0], p[1]) : none; }
  markAt() { return none; } spotAt() { return none; }
}
