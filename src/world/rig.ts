import * as THREE from 'three';
import { get, current } from '../store';
import { Pano } from './pano';
import { TOWERS, PODIUM, FH } from '../data/residences';
import { clamp, lerp } from './shared';
import { COURT } from './arrival';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
export const SPOTS = [
  { name: 'Entrance', note: 'Double-height lobby', at: V(0, 3.4, 15), pos: V(-9.5, 1.9, 37.5), look: V(1.2, 4.4, 14), fov: 50 },
  { name: 'Fountain court', note: 'Drop-off by the water', at: V(COURT.x, 5.4, COURT.z), pos: V(16.5, 3.1, 70), look: V(-3.2, 7.4, 26), fov: 46 },
  { name: 'Porte-cochère', note: 'Covered private drive', at: V(33, 5.6, 27), pos: V(13.5, 2.1, 40.5), look: V(33, 3.2, 25), fov: 46 },
];
/* the visitor's own turn and zoom are part of every pose, also in flight, so nothing snaps on landing */
export class Rig {
  cam = new THREE.PerspectiveCamera(30, 1, .1, 9000); yaw = 0; pitch = 0; zoom = 1; vy = 0; vp = 0; ty = 0; tp = 0; tz = 1; held = false; idle = 0; drift = true; k = 1; private dur = 2; private from = { p: V(), q: new THREE.Quaternion(), f: 30, s: 0 }; private mid = V(); private sx = 0;
  roomPos: THREE.Vector3 | null = null; heading = 0; aspect = 1; reduced = matchMedia('(prefers-reduced-motion:reduce)').matches; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); landed: (() => void) | null = null;
  pose() {
    const s = get(), a = this.aspect, port = a < 1; const orbit = (t: THREE.Vector3, r: number, az: number, el: number, f: number, sx = 0) => { const p = V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(r).add(t); return { p, look: t, f, sx }; };
    if (s.view === 'tower') { const el = clamp(.075 + this.pitch, -.02, .62), r = (port ? 125 / Math.max(a, .42) * .92 : 194) / this.zoom; const t = V(0, lerp(port ? 36 : 46.5, 42, clamp(this.zoom - 1)), 0); const o = orbit(t, r, .16 + this.yaw, el, 31); o.p.y = Math.max(o.p.y, 4); return o; }
    if (s.view === 'floor') { const r = current(), T = TOWERS[r.tower]; return orbit(V(T.x, PODIUM + r.index * FH + .4, port ? 5.5 : .6), (port ? 34 / Math.max(a, .45) : a < 1.4 ? 50 : 39) / this.zoom, .20 * T.mirror + this.yaw, clamp(.90 + this.pitch, .42, 1.42), 36, port ? 0 : .13); }
    if (s.view === 'arrival') { const S = SPOTS[s.spot], d = S.look.clone().sub(S.pos); const y = Math.atan2(d.x, -d.z) + clamp(this.yaw, -1.15, 1.15) * -1, e = clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)) + this.pitch * .8, -.35, .75); return { p: S.pos.clone(), look: V(Math.sin(y) * Math.cos(e), Math.sin(e), -Math.cos(y) * Math.cos(e)).add(S.pos), f: (port ? S.fov * 1.3 : S.fov) / this.zoom, sx: 0 }; }
    const r = current(), rm = r.rooms[s.room], p = this.roomPos ?? Pano.eye(r, rm), y = this.heading - this.yaw, e = clamp(this.pitch, -1.35, 1.35); return { p: p.clone(), look: V(Math.sin(y) * Math.cos(e), Math.sin(e), -Math.cos(y) * Math.cos(e)).add(p), f: (port ? 74 : 60) / this.zoom, sx: 0 };
  }
  fly(dur: number, over?: THREE.Vector3) {
    this.from.p.copy(this.cam.position); this.from.q.copy(this.cam.quaternion); this.from.f = this.cam.fov; this.from.s = this.sx; this.k = 0; this.dur = this.reduced ? .01 : dur; this.yaw = this.pitch = this.ty = this.tp = this.vy = this.vp = 0; this.zoom = this.tz = 1;
    const e = this.pose().p; this.mid.copy(over ?? this.from.p.clone().add(e).multiplyScalar(.5)); if (!over) { const out = V(this.mid.x, 0, this.mid.z); if (out.length() < 45) out.setLength(45).setY(0); this.mid.set(out.x, this.mid.y + Math.min(12, this.from.p.distanceTo(e) * .12), out.z); }
  }
  /** drag in pixels: the picture sticks to the finger */
  drag(dx: number, dy: number, h: number) {
    const v = get().view, inside = v === 'room' || v === 'arrival', g = inside ? this.cam.fov * Math.PI / 180 / h : .0046, s = v === 'arrival' ? 1 : 1; this.ty += (inside ? dx * g : -dx * g) * s; this.tp += dy * g * (inside ? 1 : .8); this.lim(); this.idle = 0;
  }
  private lim() { const v = get().view; this.tp = v === 'tower' ? clamp(this.tp, -.09, .5) : v === 'floor' ? clamp(this.tp, -.45, .5) : v === 'arrival' ? clamp(this.tp, -.25, .6) : clamp(this.tp, -1.3, 1.3); if (v === 'arrival') this.ty = clamp(this.ty, -1.15, 1.15); }
  wheel(f: number) { const v = get().view, [a, b] = v === 'tower' ? [.8, 2.6] : v === 'floor' ? [.8, 1.8] : [.75, 2.3]; this.tz = clamp(this.tz * f, a, b); this.idle = 0; }
  update(dt: number) {
    const v = get().view; if (!this.held) { this.ty += this.vy * dt; this.tp += this.vp * dt; const f = Math.exp(-dt * 2.6); this.vy *= f; this.vp *= f; this.lim(); this.idle += dt; if (this.idle > (v === 'room' ? 7 : 5) && this.drift && !this.reduced && this.k >= 1) { const w = clamp((this.idle - 5) / 3); this.ty += dt * w * (v === 'room' ? -.028 : v === 'tower' ? .024 : 0); } }
    const c = 1 - Math.exp(-dt * (this.held ? 26 : 11)); const oy = this.yaw, op = this.pitch; this.yaw += (this.ty - this.yaw) * c; this.pitch += (this.tp - this.pitch) * c; this.zoom += (this.tz - this.zoom) * (1 - Math.exp(-dt * 8)); void oy; void op;
    if (this.k < 1) { this.k = Math.min(1, this.k + dt / this.dur); if (this.k >= 1 && this.landed) { const f = this.landed; this.landed = null; queueMicrotask(f); } }
    const P = this.pose(), e = this.k < .5 ? 4 * this.k ** 3 : 1 - (-2 * this.k + 2) ** 3 / 2, u = 1 - e, cam = this.cam; this.m.lookAt(P.p, P.look, cam.up); this.q.setFromRotationMatrix(this.m);
    if (this.k < 1) { cam.position.set(0, 0, 0).addScaledVector(this.from.p, u * u).addScaledVector(this.mid, 2 * u * e).addScaledVector(P.p, e * e); cam.quaternion.copy(this.from.q).slerp(this.q, e); cam.fov = lerp(this.from.f, P.f, e); this.sx = lerp(this.from.s, P.sx, e); }
    else { cam.position.copy(P.p); cam.quaternion.copy(this.q); cam.fov = P.f; this.sx = P.sx; }
    cam.aspect = this.aspect; cam.near = v === 'room' && this.k > .9 ? .2 : clamp(cam.position.y * .02, .15, 2); if (Math.abs(this.sx) > .001) { cam.setViewOffset(1000, 1000, -this.sx * 1000, 0, 1000, 1000); cam.aspect = this.aspect; /* the call above resets it to a square and stretches the picture */ } else if (cam.view) cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  /** still on its way somewhere? */
  get moving() { return this.k < 1 || this.held || Math.abs(this.ty - this.yaw) + Math.abs(this.tp - this.pitch) + Math.abs(this.tz - this.zoom) > .0015; }
  get compass() { const s = get(); const h = s.view === 'room' ? -this.yaw : 0; return ((Math.round(h * 360 / TAU) % 360) + 360) % 360; }
}
