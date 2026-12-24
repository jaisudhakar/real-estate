import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U, tex, clamp, mobile, lerp, upload, nextFrame } from './shared'; import { Quality } from './quality'; import { Shade } from './shade';
import { Sky } from './sky'; import { makeGround, makeTrees } from './land'; import { makeCity } from './city'; import { Tower, surfaces } from './tower'; import { makeArrival, nearTrees, makeCars } from './arrival'; import { Floor } from './floor'; import { Pano, type Size } from './pano'; import { Rig, SPOTS } from './rig';
import { get, on, current } from '../store'; import type { Show } from '../show';
import { TOWERS, PODIUM, FH, RESIDENCES, type PlanId } from '../data/residences';

export class Stage implements Show {
  light = false; private dead = false; /** called once when even the smallest picture comes too slowly */ slow = () => {};
  gl: THREE.WebGLRenderer; scene = new THREE.Scene(); rig = new Rig(); sky = new Sky(); towers: Record<'A' | 'B', Tower>; floors: Record<PlanId, Floor>; pano: Pano; comp: EffectComposer; bloom: UnrealBloomPass;
  private cube = new THREE.WebGLCubeRenderTarget(mobile ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private cubeCam = new THREE.CubeCamera(1, 9000, this.cube); private pm: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget; private envV = -1; private frame = 0;
  private lifts: any = { A: { want: -1 }, B: { want: -1 } }; private outside = new THREE.Group(); private exp = 1.6; private walkT = 1; private walkFrom = new THREE.Vector3(); private hFrom = 0; private hTo = 0; private roomTok = 0; private leaving = 0; inRoom = false; private melt = 0; private shadowKey = ''; private px = new THREE.Vector2(); private shade!: Shade; private shadeK = { value: 0 }; q: Quality; complete = false; private drawn = 0; private calm = 0; private rested = false; private dirty = false; private shadowWait = 0; private asked: Partial<Record<PlanId, Promise<void>>> = {}; tick: ((dt: number) => void)[] = []; private last = 0; paused = false;
  constructor(public el: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance', stencil: false }); const g = this.gl; g.shadowMap.enabled = true; g.shadowMap.type = THREE.PCFShadowMap; g.shadowMap.autoUpdate = false; g.toneMapping = THREE.AgXToneMapping; this.q = new Quality(g); this.manners();
    this.pm = new THREE.PMREMGenerator(g); U.uEnv.value = this.cube.texture as any; this.scene.add(this.outside);
  }
  async load(step: (p: number) => void) {
    let done = 0; const T = 5, t = <X>(p: Promise<X>) => p.then(x => { step(++done / T); return x; });
    const small = (n: string) => tex(`rooms/atlas_${n}.webp`); const S = this.scene, O = this.outside;
    await Promise.all([t(this.sky.load()), t(surfaces())]); const [la, sk, ma] = await t(Promise.all([small('lamps'), small('sky'), small('mask')])); const atlas = { lamps: la, sky: sk, mask: ma };
    this.towers = { A: new Tower('A', atlas), B: new Tower('B', atlas) }; const fl = { residence: new Floor(), penthouse: new Floor() }; this.floors = fl; this.pano = new Pano(this.gl);
    const [ground, trees] = await Promise.all([t(makeGround()), t(makeTrees())]); const arr = makeArrival();
    const city = makeCity(); O.add(ground, city, trees.group, arr); S.add(this.sky.mesh, this.sky.light, this.sky.light.target, this.towers.A.group, this.towers.B.group, fl.residence.group, fl.penthouse.group, this.pano.mesh, this.pano.wall);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uAmb: U.uAmb, uSunCol: U.uSunCol, uSunDir: U.uSunDir }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 uAmb, uSunCol, uSunDir; void main(){ gl_FragColor = vec4(vec3(.105, .115, .075) * (uAmb + uSunCol * max(uSunDir.y, 0.)), 1.); }' })); disc.layers.set(1); S.add(disc); [this.sky.mesh, city.children[0]].forEach(o => o.layers.enable(1)); this.cubeCam.layers.set(1); this.cubeCam.children.forEach(c => c.layers.set(1)); this.cubeCam.position.set(0, 34, 0);
    this.sky.light.shadow.mapSize.setScalar(this.q.shadow); this.compose(); this.resize(); addEventListener('resize', () => this.resize()); on((s, p) => this.change(s, p)); this.env(true); this.rig.update(.016); if (this.dead) return;
    await this.warm(S); if (this.dead) return; this.step(.001); step(1);
  }
  private compose() {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.samples, depthTexture: new THREE.DepthTexture(4, 4) }); this.comp = new EffectComposer(this.gl, rt); this.comp.addPass(new RenderPass(this.scene, this.rig.cam)); this.shade = new Shade(this.rig.cam); this.comp.addPass(this.shade); this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .17, .75, 1.0); const hp = (this.bloom as any).materialHighPassFilter as THREE.ShaderMaterial; hp.fragmentShader = hp.fragmentShader.replace('65504.0', '2.6'); this.comp.addPass(this.bloom); /* one glinting pixel must not become a lamp */ const o = new OutputPass(); this.comp.addPass(o);
    // a little of the photographer's work: contrast, warmth in the lights, a soft vignette and fine grain
    const m = (o as any).material as THREE.ShaderMaterial; m.uniforms.uPx = { value: this.px }; m.uniforms.tShade = { value: this.shade.b.texture }; m.uniforms.uShade = this.shadeK; m.fragmentShader = m.fragmentShader.replace('void main()', 'uniform vec2 uPx; uniform sampler2D tShade; uniform float uShade; void main()').replace('gl_FragColor = texture2D( tDiffuse, vUv );', `vec2 px = uPx; vec3 e = texture2D(tDiffuse, vUv).rgb, n1 = texture2D(tDiffuse, vUv + vec2(px.x, 0.)).rgb, n2 = texture2D(tDiffuse, vUv - vec2(px.x, 0.)).rgb, n3 = texture2D(tDiffuse, vUv + vec2(0., px.y)).rgb, n4 = texture2D(tDiffuse, vUv - vec2(0., px.y)).rgb;
      e = e / (1. + e); n1 = n1 / (1. + n1); n2 = n2 / (1. + n2); n3 = n3 / (1. + n3); n4 = n4 / (1. + n4); vec3 lo = min(e, min(min(n1, n2), min(n3, n4))), hi = max(e, max(max(n1, n2), max(n3, n4))); e = clamp(e + (e * 4. - n1 - n2 - n3 - n4) * .22, lo, hi); e = e / max(1. - e, .001); if (uShade > 0.) e *= mix(1., texture2D(tShade, vUv).r, uShade * (1. - .6 * smoothstep(.4, 1.6, dot(e, vec3(.33))))); gl_FragColor = vec4(e, 1.);`).replace(/}\s*$/, `vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.34); c = mix(c, c * c * (3. - 2. * c), .46); c *= mix(vec3(.985, .995, 1.02), vec3(1.02, 1., .97), l); vec2 v = vUv - .5; c *= 1. - dot(v, v) * .30; c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012; gl_FragColor = vec4(c, 1.); }`);
  }
  resize() { const w = innerWidth, h = innerHeight; this.rig.aspect = w / h; this.dirty = false; this.calm = 0; if (!this.comp) return; const rt = [this.comp.renderTarget1, this.comp.renderTarget2]; if (rt[0].samples !== this.q.samples) rt.forEach(r => { r.samples = this.q.samples; r.dispose(); }); this.bloom.enabled = this.q.tier > 0; const sh = this.sky.light.shadow; if (sh.mapSize.x !== this.q.shadow) { sh.mapSize.setScalar(this.q.shadow); sh.map?.dispose(); sh.map = null; this.shadowKey = ''; } this.gl.setPixelRatio(this.q.pr); this.gl.setSize(w, h, false); this.comp.setPixelRatio(this.q.pr); this.comp.setSize(w, h); this.px.set(1 / (w * this.q.pr), 1 / (h * this.q.pr)); }
  /** frosted glass and the slow drift are only for machines that have time to spare */
  private manners() { this.rig.drift = this.q.tier === 2; document.body.classList.toggle('lite', this.q.tier < 2); }
  /** compile for the off-screen picture the site really draws into; for the screen itself it would all be done twice */
  private async warm(o: THREE.Object3D) { this.gl.setRenderTarget(this.comp.renderTarget2); const p = this.gl.compileAsync(o, this.rig.cam, this.scene); this.gl.setRenderTarget(null); await p; await upload(this.gl); }
  /** the furnished floors arrive when wanted, or quietly once the page is up */
  private floorPlan(p: PlanId) { return (this.asked[p] ??= (async () => { const f = this.floors[p]; await f.load(p); f.group.traverse((o: any) => { const m = o.material; if (m) ['map', 'normalMap', 'emissiveMap'].forEach(k => m[k] && this.gl.initTexture(m[k])); }); await this.warm(f.group); f.ready = true; this.calm = 0; })().catch(e => { delete this.asked[p]; throw e; })); }
  /** everything the first picture can do without */
  async rest() {
    const add = async (g: Promise<THREE.Object3D>) => { const o = await g; await this.warm(o); this.outside.add(o); this.shadowKey = ''; this.calm = 0; };
    for (const f of [() => add(nearTrees()), () => add(makeCars()), () => this.sky.rest().then(() => upload(this.gl)), () => this.floorPlan('residence'), () => this.floorPlan('penthouse')]) { if (this.dead) return; try { await f(); } catch (e) { console.warn('left out:', e); } await nextFrame(); }
    this.complete = true;
  }
  private env(force = false) {
    if (this.envV === this.sky.version && !force) return; if (!force && this.sky.time !== this.sky.target && this.frame % (this.q.tier === 2 ? 5 : 12)) return; this.envV = this.sky.version; const g = this.gl, sh = g.shadowMap.needsUpdate; g.shadowMap.needsUpdate = false; this.cubeCam.update(g, this.scene); const n = this.pm.fromCubemap(this.cube.texture as any); this.envRT?.dispose(); this.envRT = n; this.scene.environment = n.texture; g.shadowMap.needsUpdate = sh;
  }
  // ---- what the store asks for ----
  private change(s: ReturnType<typeof get>, p: any) {
    if (this.dead) return; this.calm = 0; if (s.time !== p.time) this.sky.target = s.time; const moved = s.view !== p.view || s.residence !== p.residence || s.room !== p.room || s.spot !== p.spot; if (!moved) return; const wasRoom = p.view === 'room', tok = ++this.roomTok; const r = current();
    this.lifts.A.want = this.lifts.B.want = -1; if (s.view === 'floor' || s.view === 'room') this.lifts[r.tower].want = r.index;
    if (s.view === 'floor' || s.view === 'room') this.floorPlan(r.plan).catch(() => {}); if (s.view === 'floor') r.rooms.forEach(q => this.pano.load(r.plan, q.id, '_s').catch(() => {}));
    if (s.view === 'room' && wasRoom && this.inRoom && s.residence === p.residence) return void this.walk(tok);
    const start = () => {
      this.rig.roomPos = null; if (s.view === 'room') { const rm = r.rooms[s.room], T = TOWERS[r.tower]; this.rig.heading = rm.heading * T.mirror * Math.PI / 180; const eye = Pano.eye(r, rm); this.rig.fly(2.1, new THREE.Vector3(eye.x - Math.sin(this.rig.heading) * 1.5, eye.y + 11, eye.z + Math.cos(this.rig.heading) * 1.5)); this.rig.landed = () => this.enter(tok); if (p.view !== 'floor') { const t = this.towers[r.tower]; t.open = r.index; t.lift = t.slide = 1; this.floors[r.plan].reveal.value = 1; } }
      else this.rig.fly(p.view === 'floor' && s.view === 'floor' ? 2.3 : 2.5);
    };
    if (wasRoom && (this.inRoom || this.pano.fade > 0)) { this.inRoom = false; this.leaving = 1; start(); } else start();
  }
  private async enter(tok: number) {
    const s = get(), r = current(), rm = r.rooms[s.room]; const P = this.pano; let a; try { a = await P.load(r.plan, rm.id, '_s'); } catch { return; } if (tok !== this.roomTok) return; const eye = Pano.eye(r, rm); P.key = `${r.plan}_${rm.id}`; P.put('A', a, eye, Pano.lift(rm)); P.u.uPos.value.copy(eye); P.u.uMir.value = TOWERS[r.tower].mirror; P.u.uMix.value = 0; this.inRoom = true; this.sharp(tok);
  }
  private async sharp(tok: number) {
    const r = current(), rm = r.rooms[get().room]; const steps: Size[] = this.q.hd ? ['', '_hd'] : [''];
    try { for (const z of steps) { const f = await this.pano.load(r.plan, rm.id, z); while (this.melt && tok === this.roomTok) await nextFrame(); if (tok !== this.roomTok) return; this.pano.put('B', f, Pano.eye(r, rm), Pano.lift(rm)); this.melt = .001; this.calm = 0; } } catch { /* the picture we have stays */ }
  }
  private async walk(tok: number) {
    const r = current(), rm = r.rooms[get().room], P = this.pano; P.next = `${r.plan}_${rm.id}`; let b; try { b = await P.load(r.plan, rm.id, '_s'); } catch { return; } if (tok !== this.roomTok) return; if (this.melt) { P.swap(); this.melt = 0; }
    P.put('B', b, Pano.eye(r, rm), Pano.lift(rm)); this.walkFrom.copy(P.u.uPos.value); this.hFrom = this.rig.heading; const to = rm.heading * TOWERS[r.tower].mirror * Math.PI / 180, now = this.rig.heading - this.rig.yaw; let d = (to - now) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.rig.heading = this.hFrom = now; this.rig.yaw = this.rig.ty = 0; this.rig.vy = 0; this.hTo = now + d; this.walkT = 0; this.rig.tz = 1;
  }
  private motion(dt: number) {
    const s = get(), P = this.pano, u = P.u; const to = (v: number, t: number, d: number) => t > v ? Math.min(t, v + dt / d) : Math.max(t, v - dt / d); const io = (x: number) => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; let moving = false;
    // the building: furniture away, floors down, and only then open the next one
    for (const id of ['A', 'B'] as const) {
      const t = this.towers[id], L = this.lifts[id]; L.l ??= t.lift; L.s ??= 0; L.r ??= 0; if (t.lift === 1 && t.open === L.want && L.l < 1 && s.view === 'room') { L.l = L.s = L.r = 1; }
      if (t.open >= 0 && t.open !== L.want) { L.r = to(L.r, 0, .55); if (L.r < .35) { L.s = to(L.s, 0, .45); L.l = to(L.l, 0, 1.1); } if (L.r <= 0 && L.l <= 0 && L.s <= 0) t.open = -1; moving = true; } else if (L.want >= 0) { if (t.open < 0) { t.open = L.want; } if (L.r < 1) moving = true; L.l = to(L.l, 1, 1.75); if (L.l > .30) L.s = to(L.s, 1, .8); if (L.l > .42 && this.floors[RESIDENCES.find(r => r.tower === id && r.index === t.open)!.plan].ready) L.r = to(L.r, 1, 1.9); }
      t.lift = io(L.l); t.slide = io(L.s); L.plan = t.open >= 0 ? RESIDENCES.find(r => r.tower === id && r.index === t.open)!.plan : null; if (t.update(dt)) moving = true;
    }
    // one furnished floor of each plan exists; it goes to whichever tower needs it
    for (const plan of ['residence', 'penthouse'] as PlanId[]) { const f = this.floors[plan]; const c = (['A', 'B'] as const).filter(i => this.lifts[i].plan === plan).sort((a, b) => (this.lifts[b].r - this.lifts[a].r))[0]; f.group.visible = !!c && this.lifts[c].r > 0 && !(this.pano.fade >= 1); if (c) { const T = TOWERS[c], t = this.towers[c]; f.group.position.set(T.x, PODIUM + t.open * FH + .02, 0); f.group.scale.x = T.mirror; f.reveal.value = this.lifts[c].r; } }
    // rooms
    if (this.walkT < 1) { this.walkT = Math.min(1, this.walkT + dt / (this.rig.reduced ? .25 : 1.5)); const e = io(this.walkT) * .6 + this.walkT * .4 * (3 * this.walkT - 2 * this.walkT ** 2); u.uPos.value.lerpVectors(this.walkFrom, u.uEyeB.value, e); this.rig.roomPos = u.uPos.value; this.rig.heading = lerp(this.hFrom, this.hTo, io(this.walkT)); u.uMix.value = THREE.MathUtils.smoothstep(this.walkT, .22, .72); if (this.walkT >= 1) { P.swap(); P.key = P.next; P.next = ''; this.sharp(this.roomTok); } moving = true; }
    else if (this.melt > 0) { this.melt = Math.min(1, this.melt + dt / .45); u.uMix.value = this.melt; if (this.melt >= 1) { P.swap(); this.melt = 0; } }
    P.fade = to(P.fade, this.inRoom ? 1 : 0, this.leaving ? .35 : .55); if (P.fade === 0) this.leaving = 0; u.uFade.value = P.fade; P.mesh.visible = P.fade > 0; P.wall.visible = P.fade >= 1; const own = P.fade >= 1 ? current().tower : ''; this.towers.A.group.visible = own !== 'A'; this.towers.B.group.visible = own !== 'B';
    u.uSunIn.value = clamp(1 - Math.abs(this.sky.time - 17.4) / 1.9 ); return moving;
  }
  loop = (now: number) => {
    if (this.dead) return; requestAnimationFrame(this.loop); const raw = now - this.last; this.last = now; if (this.paused || document.hidden) { this.rested = true; return; }
    // nothing moves but water and fire: a few pictures a second will do, and the fan stays quiet
    const quiet = this.calm > .9 && !this.rig.moving; if (quiet && now - this.drawn < this.q.rest(get().view === 'room' || get().booking) - 4) { this.rested = true; return; }
    const dt = (now - this.drawn) / 1000; this.drawn = now; if (!quiet && !this.rested && this.q.frame(raw)) this.dirty = true; if (this.q.stuck) { this.q.stuck = false; this.slow(); if (this.dead) return; } this.rested = quiet; if (this.dirty) { this.manners(); const c = this.calm; this.resize(); this.calm = c; }
    this.step(Math.min(dt, quiet ? 1 : this.q.tier ? .05 : .2)); 
  };
  private twigs?: THREE.Object3D;
  step(dt: number) {
    this.frame++; U.uTime.value += dt; const glide = this.sky.update(dt), mv = this.motion(dt); this.rig.update(dt); const tw = (this.twigs ??= this.outside.getObjectByName('twigs')); if (tw) tw.visible = this.rig.cam.position.y < 14; /* from the air a twig is smaller than a pixel */ this.env(); const s = get(), room = this.pano.fade;
    // exposure: rooms are lit for the eye that stands in them
    const t = this.sky.time, ix = t < 19.75 ? lerp(1.25, 1.42, clamp((t - 15.5) / 4.25)) : lerp(1.42, 1.7, clamp((t - 19.75) / 2)); const want = lerp(this.sky.exposure * (s.view === 'floor' ? 1.12 : 1), ix, room); this.exp += (want - this.exp) * (1 - Math.exp(-dt * 5)); this.gl.toneMappingExposure = this.exp; this.bloom.strength = lerp(.17, .045, room);
    const sk = `${this.sky.version}|${s.view === 'arrival'}`; if (mv || glide || sk !== this.shadowKey) { this.shadowKey = sk; s.view === 'arrival' ? this.sky.aim(0, 12, 34, 62) : this.sky.aim(0, 34, 6, 92); this.shadowWait ||= 1; } if (this.shadowWait && room < 1 && (this.q.tier === 2 || this.shadowWait++ > 3 || !(mv || glide))) { this.shadowWait = 0; this.gl.shadowMap.needsUpdate = true; }
    this.shade.on = this.q.tier > 0 && room < 1; this.shadeK.value = this.shade.on ? .9 * (1 - room) : 0; this.tick.forEach(f => f(dt)); this.comp.render(dt); this.calm = mv || glide || this.rig.moving || this.pano.fade !== 0 && this.pano.fade !== 1 || this.towers.A.hover + this.towers.B.hover > -2 && this.towers.A.hv.concat(this.towers.B.hv).some(v => v > 0 && v < 1) ? 0 : this.calm + dt;
  }
  private ray = new THREE.Raycaster();
  pickFloor(x: number, y: number): string | null {
    this.ray.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), this.rig.cam); let b: any = null; for (const id of ['A', 'B'] as const) { const h = this.ray.intersectObject(this.towers[id].pick, false)[0]; if (h && (!b || h.distance < b.d)) b = { d: h.distance, id, i: h.instanceId }; } return b ? RESIDENCES.find(r => r.tower === b.id && r.index === b.i)!.id : null;
  }
  hover(id: string | null) { const r = id ? RESIDENCES.find(q => q.id === id) : null; this.towers.A.hover = r?.tower === 'A' ? r.index : -1; this.towers.B.hover = r?.tower === 'B' ? r.index : -1; }
  private v = new THREE.Vector3();
  project(p: THREE.Vector3) { this.v.copy(p).project(this.rig.cam); return { x: (this.v.x * .5 + .5) * innerWidth, y: (.5 - this.v.y * .5) * innerHeight, ok: this.v.z < 1 && this.v.z > -1 }; }
  get still() { return this.rig.k >= 1; } get compass() { return this.rig.compass; }
  /** give the graphics card its memory back */
  stop() { if (this.dead) return; this.dead = true; this.envRT?.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); this.el.remove(); }
  private w = new THREE.Vector3();
  tipAt(id: string) { const r = RESIDENCES.find(q => q.id === id)!, e = this.rig.cam.matrixWorld.elements, side = r.tower === 'B' ? 1 : -1, right = this.w.set(e[0], 0, e[2]).normalize(); return { ...this.project(right.set(TOWERS[r.tower].x + right.x * 14.5 * side, PODIUM + r.index * FH + 1.6, right.z * 14.5 * side)), side }; }
  dotAt(i: number) { const r = current(), q = r.rooms[i], p = this.project(Pano.eye(r, { ...q, eye: [(q.area[0] + q.area[1]) / 2, (q.area[2] + q.area[3]) / 2, 1.2] })); p.ok &&= this.rig.k > .92 && this.towers[r.tower].open === r.index; return p; }
  markAt(i: number) { const r = current(), e = Pano.eye(r, r.rooms[i]); e.y -= .15; const p = this.project(e); p.ok &&= this.inRoom; return p; }
  spotAt(i: number) { return this.project(SPOTS[i].at); }
  busy() { return this.rig.k < 1 || this.lifts.A.r > 0 && this.lifts.A.r < 1; }
}
