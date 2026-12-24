import type { WebGLRenderer } from 'three';
import { clamp, mobile } from './shared';
/* How much drawing this machine can take. Start modest, measure, climb only when there is room.
   tier 2: a real graphics card, 1: built-in graphics and phones, 0: no graphics chip at all (the processor draws every pixel) */
export class Quality {
  tier: 0 | 1 | 2; pr: number; soft: boolean; private cap: number; private big: boolean; private seen: number[] = []; private sum = 0; private good = 0; private hold = 0; private wait = 15; private before: [number, number] | null = null; private poor = 0; /** true once when nothing more can be saved and it still crawls */ stuck = false;
  constructor(gl: WebGLRenderer) {
    const g = gl.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), name = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); this.big = g.getParameter(g.MAX_TEXTURE_SIZE) >= 6144; this.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    this.tier = this.soft ? 0 : mobile || /intel(?!.*\barc\b)|mali|adreno|powervr|videocore|radeon(\(tm\))? graphics|vega \d/i.test(name) ? 1 : 2; const ask = new URLSearchParams(location.search).get('q'); if (ask && /^[012]$/.test(ask)) this.tier = +ask as 0;      // ?q=0, 1 or 2 to try another machine's picture
    this.pr = Math.min(this.max, [.45, 1.25, 2][this.tier]); this.cap = this.max;
  }
  get max() { return Math.min(devicePixelRatio, [.6, mobile ? 1.75 : 1.5, 2][this.tier]); }
  get floor() { return Math.min(devicePixelRatio, [.3, .6, .75][this.tier]); }
  /** double-size room pictures need a desktop machine with a graphics chip */
  get hd() { return this.tier > 0 && !mobile && this.big; }
  get samples() { return [0, 2, 4][this.tier]; }
  get shadow() { return [1024, 2048, 4096][this.tier]; }
  /** milliseconds between pictures when nothing but water and fire moves */
  rest(room: boolean) { return room ? [1000, 120, 66][this.tier] : [600, 50, 33][this.tier]; }
  /** one frame took this long; true when the picture size or the tier has to change */
  frame(ms: number): boolean {
    this.hold -= ms / 1000; this.seen.push(Math.min(ms, 1500)); this.sum += Math.min(ms, 1500); if (this.seen.length < 14 && !(this.sum > 800 && this.seen.length >= 3)) return false;
    const ft = this.seen.sort((a, b) => a - b)[this.seen.length >> 1]; this.seen = []; this.sum = 0; const pr = this.pr, tier = this.tier; if (ft > 250 || (tier === 0 && ft > 90 && pr <= this.floor * 1.02)) { if (++this.poor === 4) this.stuck = true; } else this.poor = 0;
    if (ft > 27) {
      this.good = 0; if (this.before && ft > this.before[0] * .93 && ft < 37) { this.pr = this.before[1]; this.before = null; this.hold = 1e9; this.cap = this.pr; return this.pr !== pr; }      // the screen itself runs at 30: smaller pictures do not help
      if (this.hold > 1e8 && ft < 37) return false; this.before = [ft, pr];
      if (pr <= this.floor * 1.02) { if (this.tier === 0) return false; this.tier--; this.pr = Math.min(this.floor * 1.4, pr); this.cap = this.max; return true; }
      this.pr = Math.max(this.floor, pr * clamp(Math.sqrt(17 / ft), .55, .88)); this.cap = this.pr; this.hold = this.wait; this.wait *= 2;
    } else {
      this.before = null; if (this.hold < 0) this.cap = this.max; if (ft < 19 && this.pr < this.cap && ++this.good >= 3) { this.good = 0; this.pr = Math.min(this.cap, this.pr * 1.25); }
    }
    return this.pr !== pr || this.tier !== tier;
  }
}
