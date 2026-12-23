import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, SKY, GLSL, pick, tex, sweep, plate, outline, box, tbox, smooth, clamp } from './shared';
import { TOWERS, PODIUM, FH, EYE_PLANS } from '../data/residences';

export const MAT: Record<string, THREE.MeshStandardMaterial> = {};
const std = (n: string, color: string, roughness: number, metalness = 0, o: any = {}) => (MAT[n] = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o }));
export async function surfaces() {
  const t = async (n: string, r = 1) => { const x = await tex(`tex/${n}.webp`, { srgb: true, repeat: true, aniso: 8 }); x.repeat.set(r, r); return x; };
  const [trav, pave, deck, asph] = await Promise.all([t('travertine'), t('paving'), t('deck'), t('asphalt')]);
  std('stone', '#ffffff', .62, 0, { map: trav }); std('paving', '#d4dcdc', .85, 0, { map: pave }); std('deck', '#a9b3ad', .6, 0, { map: deck }); std('asphalt', '#ffffff', .92, 0, { map: asph });
  std('bronze', '#9b8568', .38, 1); std('darkbronze', '#33291f', .42, .7); std('render', '#cfc5b8', .7); std('plaster', '#d8cfc2', .8); std('black', '#0d0c0b', .3); std('hedge', '#26401a', .95); std('soil', '#2a2018', 1); std('white', '#efeae1', .7);
  std('glow', '#000000', 1, 0, { emissive: '#ffb469', emissiveIntensity: 1 }); std('soffit', '#5a3a26', .55, 0, { map: deck });
  MAT.glow.onBeforeCompile = s => { s.uniforms.uLamp = U.uLamp; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLamp;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= uLamp * 6.;'); };
}
const FLOORATTR = `attribute vec4 aF; varying vec4 vFl;`;   // seed, hover, open, plan

const slabMat = () => {
  const m = new THREE.MeshStandardMaterial({ color: '#d6ccbf', roughness: .58 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uLamp', 'uNight')); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FLOORATTR} varying vec2 vO; varying float vNy;`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFl = aF; vO = uv; vNy = normal.y;').replace('#include <common>', '#include <common>\n#define USE_UV\n');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFl; varying vec2 vO; varying float vNy; uniform float uLamp, uNight;')
      .replace('#include <color_fragment>', `float under = step(vNy, -.6), top = step(.6, vNy); diffuseColor.rgb *= 1. - under * .50 - top * .30 * smoothstep(1.4, 0., vO.x);`)
      .replace('#include <emissivemap_fragment>', `float hi = 1. + vFl.y * 3.5; vec3 warm = vec3(1., .63, .33);
        totalEmissiveRadiance += warm * uLamp * hi * (under * (.62 * exp(-abs(vO.x - .42) * 3.4) + .06) + top * .16 * exp(-vO.x * 1.3) + (1. - under) * (1. - top) * (.012 + vFl.y * .22)) + warm * vFl.y * (1. - under) * (1. - top) * .75;`);
  }; return m;
};
const ledMat = () => { const m = new THREE.ShaderMaterial({ uniforms: pick('uLamp'), vertexShader: `${FLOORATTR} void main(){ vFl = aF; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec4 vFl; uniform float uLamp; void main(){ gl_FragColor = vec4(vec3(1., .66, .36) * (uLamp * 2.0 + vFl.y * 7.), 1.); }` }); return m; };

/* behind every pane a real room, read from the small 360 pictures of our own rooms */
const glassMat = (mirror: number, at: { lamps: THREE.Texture; sky: THREE.Texture; mask: THREE.Texture }) => {
  const rooms: THREE.Vector4[] = [], eyes: THREE.Vector4[] = []; let k = 0;
  for (const p of ['residence', 'penthouse']) { const R = EYE_PLANS[p].rooms; for (let i = 0; i < 5; i++) { const r = R[i] ?? R[0]; rooms.push(new THREE.Vector4(...r.area)); eyes.push(new THREE.Vector4(r.eye[0], r.eye[1], r.eye[2], R[i] ? k++ : -1)); } }
  return new THREE.ShaderMaterial({
    uniforms: { ...SKY, ...pick('uLamp', 'uAmb', 'uSunCol', 'uEnv', 'uNight'), uR: { value: rooms }, uE: { value: eyes }, uMir: { value: mirror }, tLa: { value: at.lamps }, tSk: { value: at.sky }, tMa: { value: at.mask } },
    vertexShader: `${FLOORATTR} varying vec3 vL, vN, vW, vC; varying vec2 vU; void main(){ vFl = aF; vec3 p = position; p.y *= 1. - aF.z; vL = p; vN = normal; vU = uv; vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vW = w.xyz; vC = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: GLSL + `varying vec4 vFl; varying vec3 vL, vN, vW, vC; varying vec2 vU; uniform vec4 uR[10], uE[10]; uniform float uMir, uLamp, uNight; uniform sampler2D tLa, tSk, tMa; uniform vec3 uAmb, uSunCol; uniform samplerCube uEnv;
      vec4 look(int i, vec3 h){ vec4 e = uE[i]; vec3 d = normalize(h - e.xyz); vec2 uv = vec2(atan(d.x, d.y) * .15915494 + .5, asin(clamp(d.z, -1., 1.)) * .31830989 + .5); uv = clamp(uv, vec2(.003, .006), vec2(.997, .994));
        vec2 c = vec2(mod(e.w, 3.), floor(e.w / 3.)); uv = vec2((c.x + uv.x) / 3., 1. - (c.y + 1. - uv.y) / 3.); float m = textureLod(tMa, uv, 1.).r; float s = fract(vFl.x * 13.7 + float(i) * .377); float lit = s < .17 ? .035 : .55 + .75 * fract(s * 7.1);
        return vec4(dec(textureLod(tLa, uv, .5).rgb) * uLamp * lit * 1.7 + dec(textureLod(tSk, uv, .5).rgb) * uAmb * 2.1, m); }
      void main(){ vec3 V = normalize(vC), N = normalize(vN); vec3 p = vec3(vL.x * uMir, -vL.z, vL.y), d = vec3(-V.x * uMir, V.z, -V.y);
        int b = vFl.w > .5 ? 5 : 0; int id = b; vec3 q = p + vec3(-N.x * uMir, N.z, 0.) * .6; float best = 1e9;
        for (int i = b; i < b + 5; i++) { if (uE[i].w < 0.) continue; vec4 r = uR[i]; vec2 o = max(max(vec2(r.x, r.z) - q.xy, q.xy - vec2(r.y, r.w)), 0.); float l = dot(o, o); if (l < best) { best = l; id = i; } }
        vec4 r = uR[id]; vec3 lo = vec3(r.x, r.z, 0.) - .02, hi = vec3(r.y, r.w, 3.05) + .02; vec3 o = clamp(p, lo + .02, hi - .02); vec3 t = max((lo - o) / d, (hi - o) / d); float tt = min(t.x, min(t.y, t.z)); vec3 h = o + d * tt;
        vec4 rm = look(id, h); vec3 beyond = skyLod(normalize(vec3(d.x * uMir, max(d.z, .02), -d.y)), 3.) * .5; vec3 inside = rm.rgb + beyond * (1. - rm.a);
        /* some panes are dressed with sheer curtains */
        float bay = floor(vU.x / 1.55), bx = fract(vU.x / 1.55), cu = hash(vec2(bay, vFl.x * 71.)), run = vnoise(vec2(vU.x * .19 + vFl.x * 53., vFl.x * 31.)); float ph = vU.x * 34. + sin(vU.x * 5. + bay) * 1.6, fold = .80 + .20 * sin(ph);
        /* the low sun falls on the cloth through the glass; the balcony above throws its shadow on the top of it */
        float sunny = max(dot(normalize(N + vec3(-N.z, 0., N.x) * cos(ph) * .22), uSunDir), 0.) * smoothstep(0., .25, 3.0 - vL.y - .95 * uSunDir.y / max(dot(N, uSunDir), .12));
        vec3 cloth = mix(vec3(.84, .74, .58), vec3(.62, .58, .50), fract(cu * 5.3)) * fold * (.82 + .3 * run) * (uAmb * .80 + uSunCol * sunny * .30 + vec3(1., .70, .42) * uLamp * .42 * (.4 + .6 * fract(cu * 9.)));
        float drawn = run + (cu - .5) * .42, hang = drawn > .56 ? .94 : drawn > .42 ? .93 * step(.48, bx) : drawn > .32 ? .9 * step(.78, bx) : 0.; inside = mix(inside, cloth, hang);
        inside *= 1. + vFl.y * 1.3; inside += vec3(1., .66, .36) * vFl.y * .22; inside *= .80 + .2 * smoothstep(0., .4, vL.y);
        /* each pane sits a hair differently in its frame, so the mirrored sky breaks from pane to pane */
        vec3 n2 = normalize(N + (vec3(hash(vec2(bay, vFl.x * 9.)), hash(vec2(bay, vFl.x * 5. + 3.)), hash(vec2(bay, vFl.x * 7. + 6.))) - .5) * .022); vec3 R = reflect(-V, n2); float F = .075 + .925 * pow(1. - clamp(dot(N, V), 0., 1.), 5.);
        vec3 rf = textureLod(uEnv, vec3(R.x, R.y, R.z), 0.).rgb; float gl = pow(max(dot(R, uSunDir), 0.), 1800.);
        float shade = mix(1., .45, smoothstep(2.2, 3.1, vL.y) * step(.0, R.y));   /* the balcony above hides part of the sky */
        vec3 c = inside * (1. - F) * .92 + rf * F * shade * 1.15 + uSunCol * gl * 5.; gl_FragColor = vec4(c, 1.); }`,
  });
};
export const railGlass = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...SKY, ...pick('uEnv', 'uAmb') },
  vertexShader: `varying vec3 vN, vC; void main(){ mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
    m = m * instanceMatrix;
    #endif
    vec4 w = m * vec4(position, 1.); vN = mat3(m) * normal; vC = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `varying vec3 vN, vC; uniform samplerCube uEnv; uniform vec3 uAmb; void main(){ vec3 V = normalize(vC), N = normalize(vN); if (dot(N, V) < 0.) N = -N; float F = .05 + .8 * pow(1. - dot(N, V), 5.); vec3 R = reflect(-V, N); gl_FragColor = vec4(textureLod(uEnv, vec3(R.x, R.y, R.z), 1.).rgb * F + uAmb * .012, F * .8 + .05); }`,
});
export function bushGeo(n = 70, r = .34, seed = 3) {
  let s = seed; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [];
  for (let i = 0; i < n; i++) { const a = R() * 6.28, e = R() * 1.5, q = r * (.5 + .5 * R()), o = new THREE.Vector3(Math.cos(a) * Math.cos(e) * q * 1.5, Math.sin(e) * q * 1.25 + .08, Math.sin(a) * Math.cos(e) * q), t = new THREE.Vector3(R() - .5, R() * .8, R() - .5).normalize(), n2 = o.clone().normalize().add(new THREE.Vector3(R() - .5, .4, R() - .5)).normalize(), b = t.clone().cross(n2).normalize().multiplyScalar(.045), k = i * 4, l = .16 + R() * .14;
    [o, o.clone().addScaledVector(t, l * .5).add(b), o.clone().addScaledVector(t, l), o.clone().addScaledVector(t, l * .5).sub(b)].forEach(v => { P.push(v.x, v.y, v.z); N.push(n2.x, n2.y, n2.z); const g = .5 + .9 * (q / r) * R(); C.push(.055 * g, .125 * g, .035 * g); }); I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}

export class Tower {
  group = new THREE.Group(); parts: THREE.InstancedMesh[] = []; roof = new THREE.Group(); pick: THREE.InstancedMesh; attr: THREE.InstancedBufferAttribute; n: number; plants: THREE.InstancedMesh; plantAt: { f: number; m: THREE.Matrix4 }[] = [];
  open = -1; lift = 0; slide = 0; hover = -1; private key = ''; hv: number[];
  constructor(public id: 'A' | 'B', atlas: any) {
    const T = TOWERS[id]; this.n = T.floors; this.group.position.x = T.x; this.hv = Array(this.n).fill(0); this.attr = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
    for (let i = 0; i < this.n; i++) this.attr.setXYZW(i, ((i * 37 + (id === 'A' ? 11 : 0)) % 101) / 101, 0, 0, id === 'B' && i >= 15 ? 1 : 0);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true, attr = true) => { if (attr) g.setAttribute('aF', this.attr); const o = new THREE.InstancedMesh(g, m, this.n); o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = cast; this.group.add(o); this.parts.push(o); return o; };
    const slab = mergeGeometries([sweep([[0, 0], [1.42, 0], [1.54, -.05], [1.61, -.16], [1.61, -.30], [1.52, -.42], [1.36, -.47], [0, -.47]], 0, 5), plate(.02, 0), plate(.02, -.47, false)])!; add(slab, slabMat());
    add(sweep([[.40, -.49], [.46, -.49], [.46, -.46], [.40, -.46]], 0, 5), ledMat(), false);
    const gl = new THREE.BufferGeometry(), o = outline(0, 5), P: number[] = [], N: number[] = [], V: number[] = [], I: number[] = []; o.forEach((p, i) => { P.push(p.x, 0, p.z, p.x, 3.13, p.z); N.push(p.nx, 0, p.nz, p.nx, 0, p.nz); V.push(p.s, 0, p.s, 1); if (i) { const k = i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
    gl.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); gl.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); gl.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); gl.setIndex(I); const gm = add(gl, glassMat(T.mirror, atlas)); gm.receiveShadow = false;
    const bars: THREE.BufferGeometry[] = [sweep([[.05, 0], [.05, .07], [-.05, .07], [-.05, 0]], 0, 6), sweep([[.05, 3.0], [.05, 3.13], [-.05, 3.13], [-.05, 3.0]], 0, 6), sweep([[1.50, 1.04], [1.50, 1.085], [1.44, 1.085], [1.44, 1.04]], 0, 5)];
    const along = (off: number, sp: number) => { const q = outline(off, 3), L = q[q.length - 1].s, n = Math.round(L / sp); return Array.from({ length: n }, (_, i) => { const s = L * i / n; let j = 0; while (q[j + 1].s < s) j++; const t = (s - q[j].s) / (q[j + 1].s - q[j].s || 1), a = q[j], b = q[j + 1]; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, r: Math.atan2(a.nx + (b.nx - a.nx) * t, a.nz + (b.nz - a.nz) * t) }; }); };
    along(.02, 1.55).forEach(p => bars.push(box(p.x, 0, p.z, .055, 3.13, .15, p.r))); along(1.47, 1.55).forEach(p => bars.push(box(p.x, 0, p.z, .025, 1.05, .03, p.r)));
    const fm = new THREE.MeshStandardMaterial({ color: '#4a3323', roughness: .4, metalness: .75 }); add(mergeGeometries(bars)!, fm, true, false);
    add(sweep([[1.47, .06], [1.47, 1.03]], 0, 5), railGlass(), false, false).renderOrder = 3;
    // planters on some balconies
    const pl = mergeGeometries([bushGeo(80, .36, id === 'A' ? 5 : 9), (() => { const b = box(0, 0, 0, 1.25, .34, .36).toNonIndexed(); b.deleteAttribute('uv'); const c = new Float32Array(b.attributes.position.count * 3).fill(.035); b.setAttribute('color', new THREE.BufferAttribute(c, 3)); const i = Array.from({ length: b.attributes.position.count }, (_, k) => k); b.setIndex(i); return b; })()].map((g, i) => { if (!i) g.translate(0, .3, 0); return g; }))!;
    const spots = along(1.12, 2.6); let q = id === 'A' ? 5 : 1; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    for (let f = 0; f < this.n; f++) spots.forEach(p => { if (rnd() < .17 && Math.abs(p.x + T.x) > 4) this.plantAt.push({ f, m: new THREE.Matrix4().compose(new THREE.Vector3(p.x, 0, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.r), new THREE.Vector3(1, .8 + rnd() * .8, 1)) }); });
    this.plants = new THREE.InstancedMesh(pl, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), this.plantAt.length); this.plants.frustumCulled = false; this.plants.castShadow = true; this.group.add(this.plants);
    this.pick = new THREE.InstancedMesh(sweep([[1.6, -.4], [1.6, 3.15], [0, 3.15], [0, -.4]], 0, 15), new THREE.MeshBasicMaterial({ visible: false }), this.n); this.pick.frustumCulled = false; this.group.add(this.pick);
    this.makeRoof(); this.group.add(this.roof); this.write(true);
  }
  private makeRoof() {
    const a = (g: THREE.BufferGeometry, m: string) => { const o = new THREE.Mesh(g, MAT[m]); o.castShadow = o.receiveShadow = true; this.roof.add(o); return o; };
    const sl = sweep([[-.6, .0], [1.45, .0], [1.61, -.12], [1.61, -.32], [1.45, -.47], [-.6, -.47]], 0, 5); a(sl, 'render'); a(plate(0, -.01), 'paving'); a(plate(0, -.46, false), 'plaster');
    if (this.id === 'B') {
      const f: THREE.BufferGeometry[] = []; const o = outline(.3, 2); for (let s = 0; s < o[o.length - 1].s; s += .62) { let j = 0; while (o[j + 1].s < s) j++; const t = (s - o[j].s) / (o[j + 1].s - o[j].s || 1); f.push(box(o[j].x + (o[j + 1].x - o[j].x) * t, 0, o[j].z + (o[j + 1].z - o[j].z) * t, .07, 6.2, .34, Math.atan2(o[j].nx, o[j].nz))); }
      a(mergeGeometries(f)!, 'bronze'); a(sweep([[.62, 6.0], [.62, 6.5], [.0, 6.5], [.0, 6.0]], 0, 4), 'bronze'); a(sweep([[.56, 3.0], [.56, 3.16], [.05, 3.16], [.05, 3.0]], 0, 4), 'bronze'); a(sweep([[-.1, .05], [-.04, .05], [-.04, .1], [-.1, .1]], 0, 4), 'glow').castShadow = false; a(sweep([[0, 5.92], [.05, 5.92], [.05, 5.98], [0, 5.98]], 0, 4), 'glow').castShadow = false;
      a(tbox(-1, 0, 0, 11, 3.6, 7), 'darkbronze'); a(box(4, 3.6, 0, .12, 9, .12), 'black');
    } else {
      a(sweep([[1.2, 0], [1.2, .75], [.75, .75], [.75, 0]], 0, 5), 'render'); const h: THREE.BufferGeometry[] = []; const o = outline(.95, 5); let s = 13; o.forEach((p, i) => { if (i % 2) return; const b = bushGeo(60, .5, s += 7); b.translate(p.x, .7, p.z); h.push(b); }); const b = new THREE.Mesh(mergeGeometries(h)!, this.plants.material); b.castShadow = true; this.roof.add(b);
      const pg: THREE.BufferGeometry[] = []; for (const x of [-8, -3]) for (const z of [-4, 1]) pg.push(box(x, 0, z, .16, 2.9, .16)); for (let i = 0; i < 16; i++) pg.push(box(-5.5, 2.9, -4.4 + i * .39, 5.8, .16, .06)); a(mergeGeometries(pg)!, 'bronze'); a(tbox(-5.5, 0, -1.5, 6, .12, 6), 'deck'); a(box(-5.5, .12, -3.3, 4, .42, .9), 'white'); a(box(-7.4, .12, -1.6, .9, .42, 2.4), 'white'); a(box(5.6, 0, 0, 6, 2.6, 6), 'darkbronze'); a(box(0, 0, 4.2, 5, .5, 2), 'render'); a(box(-8, 0, 5, 1.6, .5, 1.6), 'render');
    }
  }
  yOf(i: number) { return PODIUM + i * FH + (this.open >= 0 && i > this.open ? this.lift * (62 + (i - this.open) * 1.6) : 0); }
  /** rewrite the heights only when something moved: a resting building costs nothing */
  write(force = false) {
    const k = `${this.open}|${this.lift.toFixed(4)}|${this.slide.toFixed(3)}|${this.hv.map(v => v.toFixed(2)).join()}`; if (k === this.key && !force) return false; this.key = k; const m = new THREE.Matrix4(), gone = this.lift > .985;
    for (let i = 0; i < this.n; i++) { const off = gone && i > this.open; m.makeTranslation(0, this.yOf(i), 0); if (off) m.makeScale(0, 0, 0); this.parts.forEach(p => p.setMatrixAt(i, m)); this.pick.setMatrixAt(i, m); this.attr.setY(i, this.hv[i]); this.attr.setZ(i, i === this.open ? this.slide : 0); }
    this.plantAt.forEach((p, i) => { const off = gone && p.f > this.open; m.copy(p.m); m.elements[13] = this.yOf(p.f); if (off) m.makeScale(0, 0, 0); this.plants.setMatrixAt(i, m); });
    [...this.parts, this.pick, this.plants].forEach(p => (p.instanceMatrix.needsUpdate = true)); this.pick.boundingSphere = null; this.attr.needsUpdate = true; this.roof.position.y = this.yOf(this.n); this.roof.visible = !(gone && this.open >= 0); return true;
  }
  update(dt: number) { this.hv = this.hv.map((v, i) => { const t = i === this.hover ? 1 : 0; const n = v + (t - v) * (1 - Math.exp(-dt * 9)); return Math.abs(n - t) < .004 ? t : n; }); return this.write(); }
}
export { smooth, clamp };
