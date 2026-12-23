import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U, tex, clamp, mobile, lerp } from './shared';
import { Sky } from './sky'; import { makeGround, makeTrees } from './land'; import { makeCity } from './city'; import { Tower, surfaces } from './tower'; import { makeArrival, makeCars } from './arrival'; import { Floor } from './floor'; import { Pano } from './pano'; import { Rig, SPOTS } from './rig';
import { get, set, on, current, go } from '../store';
import { TOWERS, PODIUM, FH, RESIDENCES, type PlanId } from '../data/residences';

export class Stage {
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); rig = new Rig(); sky = new Sky(); towers: Record<'A' | 'B', Tower>; floors: Record<PlanId, Floor>; pano: Pano; comp: EffectComposer; bloom: UnrealBloomPass;
  private cube = new THREE.WebGLCubeRenderTarget(mobile ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private cubeCam = new THREE.CubeCamera(1, 9000, this.cube); private pm: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget; private envV = -1; private frame = 0;
  private lifts: any = { A: { want: -1 }, B: { want: -1 } }; private outside = new THREE.Group(); private exp = 1.6; private walkT = 1; private walkFrom = new THREE.Vector3(); private hFrom = 0; private hTo = 0; private roomTok = 0; private leaving = 0; inRoom = false; private melt = 0; private shadowKey = ''; pr = 1; private maxPr: number; private ft = 16; private still = 0; private cool = 0; tick: ((dt: number) => void)[] = []; private last = 0; paused = false;
  constructor(public el: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance', stencil: false }); const g = this.gl; g.shadowMap.enabled = true; g.shadowMap.type = THREE.PCFShadowMap; g.shadowMap.autoUpdate = false; g.toneMapping = THREE.AgXToneMapping; this.maxPr = Math.min(devicePixelRatio, mobile ? 1.75 : 2); this.pr = this.maxPr;
    this.pm = new THREE.PMREMGenerator(g); U.uEnv.value = this.cube.texture as any; this.scene.add(this.outside);
  }
  async load(step: (p: number) => void) {
    let done = 0; const T = 9, t = <X>(p: Promise<X>) => p.then(x => { step(++done / T); return x; });
    const small = (n: string) => tex(`rooms/atlas_${n}.webp`); const S = this.scene, O = this.outside;
    await Promise.all([t(this.sky.load()), t(surfaces())]); const [la, sk, ma] = await t(Promise.all([small('lamps'), small('sky'), small('mask')])); const atlas = { lamps: la, sky: sk, mask: ma };
    this.towers = { A: new Tower('A', atlas), B: new Tower('B', atlas) }; const fl = { residence: new Floor(), penthouse: new Floor() }; this.floors = fl; this.pano = new Pano(this.gl);
    const [ground, trees, arr, cars] = await Promise.all([t(makeGround()), t(makeTrees()), t(makeArrival([])), t(makeCars()), t(fl.residence.load('residence')), t(fl.penthouse.load('penthouse'))]);
    const city = makeCity(); O.add(ground, city, trees.group, arr, cars); S.add(this.sky.mesh, this.sky.light, this.sky.light.target, this.towers.A.group, this.towers.B.group, fl.residence.group, fl.penthouse.group, this.pano.mesh);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uAmb: U.uAmb, uSunCol: U.uSunCol, uSunDir: U.uSunDir }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 uAmb, uSunCol, uSunDir; void main(){ gl_FragColor = vec4(vec3(.105, .115, .075) * (uAmb + uSunCol * max(uSunDir.y, 0.)), 1.); }' })); disc.layers.set(1); S.add(disc); [this.sky.mesh, city.children[0]].forEach(o => o.layers.enable(1)); this.cubeCam.layers.set(1); this.cubeCam.children.forEach(c => c.layers.set(1)); this.cubeCam.position.set(0, 34, 0);
    this.sky.light.shadow.mapSize.setScalar(mobile ? 2048 : 4096); this.compose(); this.resize(); addEventListener('resize', () => this.resize()); on((s, p) => this.change(s, p)); this.env(true); this.rig.update(.016);
    // draw each furnished floor once, tiny and unseen, so the first click is as smooth as the tenth
    for (const f of Object.values(fl)) { f.group.visible = true; f.reveal.value = 1; f.group.position.set(0, 60, 0); } this.gl.setSize(64, 64, false); await this.gl.compileAsync(S, this.rig.cam); this.gl.shadowMap.needsUpdate = true; this.gl.render(S, this.rig.cam); for (const f of Object.values(fl)) { f.group.visible = false; f.reveal.value = 0; } this.resize(); this.shadowKey = ''; step(1);
  }
  private compose() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: mobile ? 2 : 4 }); this.comp = new EffectComposer(this.gl, rt); this.comp.addPass(new RenderPass(this.scene, this.rig.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .17, .75, 1.0); const hp = (this.bloom as any).materialHighPassFilter as THREE.ShaderMaterial; hp.fragmentShader = hp.fragmentShader.replace('65504.0', '5.0'); this.comp.addPass(this.bloom); /* one glinting pixel must not become a lamp */ const o = new OutputPass(); this.comp.addPass(o);
    // a little of the photographer's work: contrast, warmth in the lights, a soft vignette and fine grain
    const m = (o as any).material as THREE.ShaderMaterial; m.fragmentShader = m.fragmentShader.replace(/}\s*$/, `vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.34); c = mix(c, c * c * (3. - 2. * c), .34); c *= mix(vec3(.985, .995, 1.02), vec3(1.02, 1., .97), l); vec2 v = vUv - .5; c *= 1. - dot(v, v) * .30; c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012; gl_FragColor = vec4(c, 1.); }`);
  }
  resize() { const w = innerWidth, h = innerHeight; this.rig.aspect = w / h; this.gl.setPixelRatio(this.pr); this.gl.setSize(w, h, false); this.comp?.setPixelRatio(this.pr); this.comp?.setSize(w, h); }
  private env(force = false) {
    if (this.envV === this.sky.version && !force) return; if (!force && this.sky.time !== this.sky.target && this.frame % 5) return; this.envV = this.sky.version; const g = this.gl, sh = g.shadowMap.needsUpdate; g.shadowMap.needsUpdate = false; this.cubeCam.update(g, this.scene); const n = this.pm.fromCubemap(this.cube.texture as any); this.envRT?.dispose(); this.envRT = n; this.scene.environment = n.texture; g.shadowMap.needsUpdate = sh;
  }
  // ---- what the store asks for ----
  private change(s: ReturnType<typeof get>, p: any) {
    if (s.time !== p.time) this.sky.target = s.time; const moved = s.view !== p.view || s.residence !== p.residence || s.room !== p.room || s.spot !== p.spot; if (!moved) return; const wasRoom = p.view === 'room', tok = ++this.roomTok; const r = current();
    this.lifts.A.want = this.lifts.B.want = -1; if (s.view === 'floor' || s.view === 'room') this.lifts[r.tower].want = r.index;
    if (s.view === 'floor') r.rooms.forEach(q => this.pano.load(r.plan, q.id, true).catch(() => {}));
    if (s.view === 'room' && wasRoom && this.inRoom && s.residence === p.residence) return void this.walk(tok);
    const start = () => {
      this.rig.roomPos = null; if (s.view === 'room') { const rm = r.rooms[s.room], T = TOWERS[r.tower]; this.rig.heading = rm.heading * T.mirror * Math.PI / 180; const eye = Pano.eye(r, rm); this.rig.fly(2.1, new THREE.Vector3(eye.x - Math.sin(this.rig.heading) * 1.5, eye.y + 11, eye.z + Math.cos(this.rig.heading) * 1.5)); this.rig.landed = () => this.enter(tok); if (p.view !== 'floor') { const t = this.towers[r.tower]; t.open = r.index; t.lift = t.slide = 1; this.floors[r.plan].reveal.value = 1; } }
      else this.rig.fly(p.view === 'floor' && s.view === 'floor' ? 2.3 : 2.5);
    };
    if (wasRoom && (this.inRoom || this.pano.fade > 0)) { this.inRoom = false; this.leaving = 1; start(); } else start();
  }
  private async enter(tok: number) {
    const s = get(), r = current(), rm = r.rooms[s.room]; const P = this.pano; let a; try { a = await P.load(r.plan, rm.id, true); } catch { return; } if (tok !== this.roomTok) return; const eye = Pano.eye(r, rm); P.key = `${r.plan}_${rm.id}`; P.put('A', a, eye); P.u.uPos.value.copy(eye); P.u.uMir.value = TOWERS[r.tower].mirror; P.u.uMix.value = 0; this.inRoom = true; this.sharp(tok);
  }
  private async sharp(tok: number) {
    const r = current(), rm = r.rooms[get().room]; try { const f = await this.pano.load(r.plan, rm.id, false); if (tok !== this.roomTok) return; this.pano.put('B', f, Pano.eye(r, rm)); this.melt = .001; } catch { /* the small picture stays */ }
  }
  private async walk(tok: number) {
    const r = current(), rm = r.rooms[get().room], P = this.pano; P.next = `${r.plan}_${rm.id}`; let b; try { b = await P.load(r.plan, rm.id, true); } catch { return; } if (tok !== this.roomTok) return; if (this.melt) { P.swap(); this.melt = 0; }
    P.put('B', b, Pano.eye(r, rm)); this.walkFrom.copy(P.u.uPos.value); this.hFrom = this.rig.heading; const to = rm.heading * TOWERS[r.tower].mirror * Math.PI / 180, now = this.rig.heading - this.rig.yaw; let d = (to - now) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.rig.heading = this.hFrom = now; this.rig.yaw = this.rig.ty = 0; this.rig.vy = 0; this.hTo = now + d; this.walkT = 0; this.rig.tz = 1;
  }
  private motion(dt: number) {
    const s = get(), P = this.pano, u = P.u; const to = (v: number, t: number, d: number) => t > v ? Math.min(t, v + dt / d) : Math.max(t, v - dt / d); const io = (x: number) => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; let moving = false;
    // the building: furniture away, floors down, and only then open the next one
    for (const id of ['A', 'B'] as const) {
      const t = this.towers[id], L = this.lifts[id]; L.l ??= t.lift; L.s ??= 0; L.r ??= 0; if (t.lift === 1 && t.open === L.want && L.l < 1 && s.view === 'room') { L.l = L.s = L.r = 1; }
      if (t.open >= 0 && t.open !== L.want) { L.r = to(L.r, 0, .55); if (L.r < .35) { L.s = to(L.s, 0, .45); L.l = to(L.l, 0, 1.1); } if (L.r <= 0 && L.l <= 0 && L.s <= 0) t.open = -1; moving = true; } else if (L.want >= 0) { if (t.open < 0) { t.open = L.want; } if (L.r < 1) moving = true; L.l = to(L.l, 1, 1.75); if (L.l > .30) L.s = to(L.s, 1, .8); if (L.l > .42) L.r = to(L.r, 1, 1.9); }
      t.lift = io(L.l); t.slide = io(L.s); L.plan = t.open >= 0 ? RESIDENCES.find(r => r.tower === id && r.index === t.open)!.plan : null; if (t.update(dt)) moving = true;
    }
    // one furnished floor of each plan exists; it goes to whichever tower needs it
    for (const plan of ['residence', 'penthouse'] as PlanId[]) { const f = this.floors[plan]; const c = (['A', 'B'] as const).filter(i => this.lifts[i].plan === plan).sort((a, b) => (this.lifts[b].r - this.lifts[a].r))[0]; f.group.visible = !!c && this.lifts[c].r > 0 && !(this.pano.fade >= 1); if (c) { const T = TOWERS[c], t = this.towers[c]; f.group.position.set(T.x, PODIUM + t.open * FH + .02, 0); f.group.scale.x = T.mirror; f.reveal.value = this.lifts[c].r; } }
    // rooms
    if (this.walkT < 1) { this.walkT = Math.min(1, this.walkT + dt / (this.rig.reduced ? .25 : 1.5)); const e = io(this.walkT) * .6 + this.walkT * .4 * (3 * this.walkT - 2 * this.walkT ** 2); u.uPos.value.lerpVectors(this.walkFrom, u.uEyeB.value, e); this.rig.roomPos = u.uPos.value; this.rig.heading = lerp(this.hFrom, this.hTo, io(this.walkT)); u.uMix.value = THREE.MathUtils.smoothstep(this.walkT, .22, .72); if (this.walkT >= 1) { P.swap(); P.key = P.next; P.next = ''; this.sharp(this.roomTok); } moving = true; }
    else if (this.melt > 0) { this.melt = Math.min(1, this.melt + dt / .45); u.uMix.value = this.melt; if (this.melt >= 1) { P.swap(); this.melt = 0; } }
    P.fade = to(P.fade, this.inRoom ? 1 : 0, this.leaving ? .35 : .55); if (P.fade === 0) this.leaving = 0; u.uFade.value = P.fade; P.mesh.visible = P.fade > 0; const own = P.fade >= 1 ? current().tower : ''; this.towers.A.group.visible = own !== 'A'; this.towers.B.group.visible = own !== 'B';
    u.uSunIn.value = clamp(1 - Math.abs(this.sky.time - 17.4) / 1.9 ); return moving;
  }
  loop = (now: number) => {
    requestAnimationFrame(this.loop); const raw = (now - this.last) / 1000; this.last = now; if (this.paused) return; this.step(Math.min(raw, .05), raw);
  };
  step(dt: number, raw = dt) {
    this.frame++; U.uTime.value += dt; const glide = this.sky.update(dt), mv = this.motion(dt); this.rig.update(dt); this.env(); const s = get(), room = this.pano.fade;
    // exposure: rooms are lit for the eye that stands in them
    const t = this.sky.time, ix = t < 19.75 ? lerp(1.25, 1.42, clamp((t - 15.5) / 4.25)) : lerp(1.42, 1.7, clamp((t - 19.75) / 2)); const want = lerp(this.sky.exposure * (s.view === 'floor' ? 1.12 : 1), ix, room); this.exp += (want - this.exp) * (1 - Math.exp(-dt * 5)); this.gl.toneMappingExposure = this.exp; this.bloom.strength = lerp(.17, .045, room);
    const sk = `${this.sky.version}|${s.view === 'arrival'}`; if (mv || glide || sk !== this.shadowKey) { this.shadowKey = sk; s.view === 'arrival' ? this.sky.aim(0, 12, 34, 62) : this.sky.aim(0, 34, 6, 92); this.gl.shadowMap.needsUpdate = room < 1; }
    this.tick.forEach(f => f(dt)); this.comp.render(dt); this.adapt(raw, mv || glide || this.rig.k < 1 || this.rig.held || Math.abs(this.rig.vy) > .02);
  }
  /** sharp at rest, a little lighter in motion, and only where the graphics chip needs it */
  private adapt(raw: number, moving: boolean) {
    if (raw > .5) return; this.ft += (raw * 1000 - this.ft) * .08; this.cool -= raw; if (moving) { this.still = 0; if (this.cool < 0) { if (this.ft > 24 && this.pr > .7) { this.pr = Math.max(.7, this.pr * .84); this.resize(); this.cool = .5; } } }
    else { this.still += raw; const top = this.ft > 60 ? Math.min(1, this.maxPr) : this.maxPr; if (this.still > .5 && this.pr < top && this.cool < 0) { this.pr = top; this.resize(); this.cool = 1.5; this.ft = 16; } }
  }
  private ray = new THREE.Raycaster();
  pickFloor(x: number, y: number): string | null {
    this.ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.rig.cam); let b: any = null; for (const id of ['A', 'B'] as const) { const h = this.ray.intersectObject(this.towers[id].pick, false)[0]; if (h && (!b || h.distance < b.d)) b = { d: h.distance, id, i: h.instanceId }; } return b ? RESIDENCES.find(r => r.tower === b.id && r.index === b.i)!.id : null;
  }
  hover(id: string | null) { const r = id ? RESIDENCES.find(q => q.id === id) : null; this.towers.A.hover = r?.tower === 'A' ? r.index : -1; this.towers.B.hover = r?.tower === 'B' ? r.index : -1; }
  private v = new THREE.Vector3();
  project(p: THREE.Vector3) { this.v.copy(p).project(this.rig.cam); return { x: (this.v.x * .5 + .5) * innerWidth, y: (.5 - this.v.y * .5) * innerHeight, ok: this.v.z < 1 && this.v.z > -1 }; }
  busy() { return this.rig.k < 1 || this.lifts.A.r > 0 && this.lifts.A.r < 1; }
}
export { SPOTS, go, set };
