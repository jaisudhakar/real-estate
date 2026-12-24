import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MAT, railGlass, bushGeo } from './tower';
import { U, SKY, GLSL, pick, sweep, plate, box, tbox, A, mobile, tex } from './shared';
import { PODIUM } from '../data/residences';

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder as any);
export const COURT = { x: 0, z: 46, r: 8.2 };
const lathe = (p: number[][], n = 96) => new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n);

/* the round court: asphalt, stone bands and paving, drawn by distance so every edge stays clean */
function court() {
  const m = new THREE.MeshStandardMaterial({ roughness: .85, envMapIntensity: .55 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tP: { value: MAT.paving.map }, tA: { value: MAT.asphalt.map } }, pick('uNight', 'uLamp'));
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D tP, tA; uniform float uNight, uLamp; float gA, gR;
      float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float line(float d, float w){ float k = max(fwidth(d), .002); return smoothstep(w + k, w, abs(d)) * min(1., w / k * 1.4); }
      /* worn asphalt, in real reflectance. u runs along the lane, v across it, e is the distance in from the kerb */
      vec3 asphalt(vec2 p, float u, float v, float e){
        float far = max(fwidth(p.x), fwidth(p.y)), near = smoothstep(.016, .004, far);
        float g = texture2D(tA, p / 2.1).r * .62 + texture2D(tA, p.yx / 5.3 + .37).r * .38; g = clamp(g / .0163, .35, 2.4);
        float big = n2(p * .23) * .6 + n2(p * .71 + 9.) * .4, mid = n2(p * 2.3 + 3.);
        float a = .088 * mix(1., g, .85) * (.80 + .34 * big) * (.94 + .12 * mid);
        vec2 gp = p * 95.; float st = h2(floor(gp)); a *= 1. + near * (step(.90, st) * 1.1 - step(st, .22) * .42);          // the stones in it
        float tr = exp(-pow((abs(v) - .82) / .34, 2.)); a *= 1. - .20 * tr * (.6 + .4 * n2(vec2(u * .4, v * 3.)));             // where the wheels go
        a *= 1. - .30 * smoothstep(.35, .0, abs(v)) * smoothstep(.45, .8, n2(vec2(u * .55, 4.)));                               // drips between them
        a *= 1. - .42 * line(v + 1.9 + .05 * n2(vec2(u * .8, 1.)), .012) - .35 * line(fract(u / 13. + .31) * 13. - 6.5 + .06 * n2(vec2(v * 2., 7.)), .014);   // seams between two pours
        float cr = abs(p.x * .36 + p.y * .21 + 1.5 * n2(p * .35) + .35 * n2(p * 1.9) + .10 * n2(p * 7.) - 9.6); cr = min(cr, abs(p.y * .30 - p.x * .12 + 1.7 * n2(p * .30 + 5.) + .30 * n2(p * 2.1) + .09 * n2(p * 8.) - 17.4)); a *= 1. - .34 * smoothstep(max(fwidth(cr) * 1.3, .005), 0., cr) * smoothstep(.35, .6, n2(p * .5 + 30.)); // a few cracks
        vec2 q = p - vec2(-7.6, 29.4); float pt = max(abs(q.x) - 1.3, abs(q.y) - .8); a *= mix(1., .72, smoothstep(.02, -.02, pt)); a *= 1. - .4 * line(pt, .018);    // one repair
        float dust = smoothstep(.55, .0, e + .25 * mid); a = mix(a, .15, dust * .45); gR = .93 - .13 * tr;
        a *= 1. - .55 * exp(-e * 11.); return a * mix(vec3(1.07, 1.04, .74), vec3(1.14, 1.02, .72), dust); }
      float aa(float d){ float w = max(fwidth(d), .01); return smoothstep(w, -w, d); }`)
      .replace('#include <map_fragment>', `vec2 p = vW.xz, c = p - vec2(${COURT.x.toFixed(1)}, ${COURT.z.toFixed(1)}); float r = length(c); 
        vec3 pave = texture2D(tP, p / 4.8).rgb * vec3(1.12, 1.16, 1.20); 
        float ring = max(abs(r - 16.2) - 5.2, 0.); float exitD = max(abs(p.x) - 4.2, 62. - p.y), side = max(abs(p.y - 27.) - 3.6, abs(p.x) - 40.); float road = min(abs(r - 16.2) - 5.2, min(exitD, side)); 
        vec3 col = pave; float band = aa(abs(road - .28) - .28); col = mix(col, vec3(.66, .61, .54) * (.85 + .15 * step(.06, fract(atan(c.x, c.y) * 24.))), band); gA = aa(road); float onRing = step(abs(r - 16.2) - 5.2, min(exitD, side)), onSide = step(side, exitD); vec2 uv = onRing > .5 ? vec2(atan(c.x, c.y) * 16.2, (r - 16.2) * .72) : onSide > .5 ? vec2(p.x, p.y - 27.) : vec2(p.y, p.x);
        col *= 1. - .30 * smoothstep(.62, .50, road) * smoothstep(.44, .54, road);
        float cob = aa(abs(r - 10.4) - .62); vec2 cq = vec2(atan(c.x, c.y) * 34., r * 3.4); float cs = smoothstep(.0, .12, fract(cq.x + .5 * floor(cq.y))) * smoothstep(.0, .14, fract(cq.y)); col = mix(col, vec3(.40, .37, .34) * (.45 + .55 * cs) * (.8 + .4 * fract(sin(dot(floor(cq), vec2(12.9, 78.2))) * 437.)), cob);
        col = mix(col, vec3(.72, .68, .60), aa(abs(r - 16.2) - .07) * .0); vec3 lin = col * col * 1.15; diffuseColor.rgb = mix(lin, asphalt(p, uv.x, uv.y, max(-road, 0.)) * (1. - cob) + lin * cob, gA);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.72, gR, gA);')
      .replace('#include <emissivemap_fragment>', `vec3 warm = vec3(1., .60, .30) * uLamp; float e = exp(-max(vW.z - 17., 0.) * .19) * exp(-pow(abs(vW.x) / 22., 4.)) * .55 + exp(-abs(r - 9.2) * .75) * .34 + exp(-length(p - vec2(33., 27.)) * .19) * .42; vec2 gq = vec2(atan(c.x, c.y) / .5236, r); gq.x = (fract(gq.x) - .5) * .5236 * r; e += exp(-length(gq - vec2(0., 22.6)) * 1.15) * .9; totalEmissiveRadiance += diffuseColor.rgb * warm * e * 2.6;`);
  };
  const g = new THREE.PlaneGeometry(112, 120); g.rotateX(-Math.PI / 2); g.translate(0, .035, 28); const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o;
}

/* water from time alone: nothing is simulated */
class Fountain {
  group = new THREE.Group();
  constructor() {
    const g = this.group; g.position.set(COURT.x, 0, COURT.z); const R = COURT.r; const add = (geo: THREE.BufferGeometry, m: THREE.Material, sh = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = sh; g.add(o); return o; };
    const stone = MAT.stone; add(lathe([[R + 1.15, 0], [R + 1.15, .16], [R + .55, .16], [R + .55, .24], [R + .42, .62], [R + .5, .68], [R + .5, .78], [R - .1, .78], [R - .1, .70], [R, .66], [R, .1]]), stone); add(lathe([[0, .12], [R, .12]]), MAT.render);
    add(lathe([[2.5, .1], [2.5, .8], [2.62, .86], [2.62, .98], [2.0, 1.0], [.9, 1.05], [.62, 1.3], [.55, 1.9], [.72, 2.15], [1.5, 2.36], [1.72, 2.55], [1.72, 2.64], [1.6, 2.64], [1.4, 2.5], [.2, 2.42], [0, 2.42]]), stone);
    const shade = GLSL + `uniform float uTime, uLamp, uNight; uniform vec3 uAmb, uSunCol; float n3(vec2 p){ return vnoise(p) * .6 + vnoise(p * 2.3 + 7.) * .4; }`, uni = { ...SKY, ...pick('uTime', 'uLamp', 'uAmb', 'uSunCol', 'uNight', 'uEnv') };
    // pool
    const pool = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2).translate(0, .6, 0), new THREE.ShaderMaterial({ uniforms: uni, vertexShader: `varying vec3 vW, vP; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: shade + `varying vec3 vW, vP; uniform samplerCube uEnv; float hgt(vec2 p){ float r = length(p), t = uTime, h = 0.; h += sin(r * 7. - t * 5.) * .020 * exp(-abs(r - 2.7) * .8); h += sin((r - 6.6) * 9. + t * 6.) * .016 * exp(-abs(r - 6.2) * 1.1); h += (n3(p * 1.7 + t * .5) + n3(p * 2.9 - t * .6) - 1.) * .035; h += (vnoise(p * 9. + t * 2.) - .5) * .012 * exp(-abs(r - 6.) * .7); return h; }
      void main(){ vec2 p = vP.xz; float e = .05, h = hgt(p); vec3 N = normalize(vec3(h - hgt(p + vec2(e, 0.)), e, h - hgt(p + vec2(0., e)))); vec3 V = normalize(cameraPosition - vW); float F = .025 + .975 * pow(1. - max(dot(N, V), 0.), 5.); vec3 R = reflect(-V, N); R.y = abs(R.y);
        float r = length(p), ca = pow(1. - abs(vnoise(p * 2.6 + uTime * .5) - .5) * 2., 6.); vec3 base = vec3(.10, .20, .20) * (uAmb * 1.6 + uSunCol * max(uSunDir.y, 0.) * (.5 + ca)); base += vec3(1., .66, .36) * uLamp * (exp(-abs(r - 6.3) * 1.2) * .9 + exp(-abs(r - 2.9) * 1.3) * 1.2) * (.45 + ca * .9) * .55;
        float foam = smoothstep(.50, .78, n3(p * 5. + vec2(uTime * .8, -uTime * .6))) * (exp(-abs(r - 6.05) * 2.6) + exp(-abs(r - 2.75) * 2.6)); vec3 c = mix(base, textureLod(uEnv, vec3(R.x, R.y, R.z), 0.).rgb, F); c += foam * (uAmb * 1.8 + uSunCol * .3 + vec3(1., .75, .5) * uLamp * .8); gl_FragColor = vec4(c, 1.); }` })); g.add(pool);
    // 16 arcs, a curtain over the drum, and the plume. aA: kind, seed
    const wm = (vert: string, frag: string) => new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: shade.replace('uniform vec3 uAmb, uSunCol;', 'uniform vec3 uAmb, uSunCol;') + vert, fragmentShader: shade + `uniform samplerCube uEnv; vec3 lit(float up){ return uAmb * 1.5 + uSunCol * .17 + vec3(1., .74, .50) * uLamp * 1.35 * up; }` + frag });
    const N = 40, jp: number[] = [], ji: number[] = []; for (let k = 0; k < 16; k++) for (let s = 0; s < 2; s++) { const b = jp.length / 4; for (let i = 0; i <= N; i++) jp.push(i / N, -1, k, s, i / N, 1, k, s); for (let i = 0; i < N; i++) { const q = b + i * 2; ji.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(jp.length / 4 * 3), 3)); jg.setAttribute('aJ', new THREE.Float32BufferAttribute(jp, 4)); jg.setIndex(ji);
    const jets = new THREE.Mesh(jg, wm(`attribute vec4 aJ; varying vec2 vU; varying float vK; void main(){ float t = aJ.x, a = aJ.z * .39269908 + .19; float R0 = 7.55, R1 = 2.95, H = 2.75 + .10 * sin(uTime * 1.7 + aJ.z); vec3 dir = vec3(cos(a), 0., sin(a)); float r = mix(R0, R1, t); float y = .72 + H * 4. * t * (1. - t) + (aJ.w > .5 ? -.06 * t : 0.); vec3 p = dir * r + vec3(0., y, 0.); vec3 tg = normalize(dir * (R1 - R0) + vec3(0., H * 4. * (1. - 2. * t), 0.)); vec4 w = modelMatrix * vec4(p, 1.); vec3 sd = normalize(cross(tg, normalize(cameraPosition - w.xyz))); w.xyz += sd * aJ.y * (.022 + .075 * t * t) * (aJ.w > .5 ? 1.7 : 1.); vU = vec2(t, aJ.y); vK = aJ.z + aJ.w * 40.; gl_Position = projectionMatrix * viewMatrix * w; }`,
      `varying vec2 vU; varying float vK; void main(){ float s = vU.x * 26. - uTime * 11. ; float n = vnoise(vec2(s + vK * 9., vU.y * 1.6 + vK)); float fr = vnoise(vec2(s * 3.1 + vK, vU.y * 4.)); float br = smoothstep(.25, 1., vU.x); float a = (1. - vU.y * vU.y) * mix(.95, smoothstep(.34, .72, n * .6 + fr * .5), br); a *= vK > 39. ? .22 * fr : .58; vec3 c = lit(.75 + .5 * (1. - vU.x)) * (.7 + .6 * n); gl_FragColor = vec4(c, a); }`)); jets.frustumCulled = false; jets.renderOrder = 4; g.add(jets);
    const cur = new THREE.Mesh(new THREE.CylinderGeometry(1.74, 2.05, 1.85, 72, 8, true).translate(0, 1.68, 0), wm(`varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, `varying vec2 vU; void main(){ float a = vU.x * 90.; float n = vnoise(vec2(a, vU.y * 5. + uTime * 5.5)), m = vnoise(vec2(a * 2.7, vU.y * 11. + uTime * 8.)); float k = smoothstep(.35, .8, n * .65 + m * .45); gl_FragColor = vec4(lit(1.) * (.6 + .7 * n), k * (.62 + .25 * (1. - vU.y))); }`)); cur.renderOrder = 4; g.add(cur);
    const M = 900, pp: number[] = []; for (let i = 0; i < M; i++) pp.push(Math.random(), Math.random(), Math.random()); const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
    const pl = new THREE.Points(pg, wm(`varying float vA; void main(){ float t = fract(position.x + uTime * .62), v = t * 1.55; float a = position.y * 6.2831; float h = 9.2 * v - 5.95 * v * v; float sp = (.03 + .52 * t * t) * (.3 + position.z); vec3 p = vec3(cos(a) * sp, 2.6 + max(h, -.1) * (.86 + .14 * position.z), sin(a) * sp); vA = smoothstep(1., .75, t) * step(0., h + .1); vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; gl_PointSize = clamp((44. + 120. * t) * (.5 + .7 * position.z) / -q.z, 1.2, 26.); }`, `varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(lit(1.1), vA * smoothstep(.5, .05, d) * .30); }`)); pl.frustumCulled = false; pl.renderOrder = 5; g.add(pl);
    add(lathe([[R - .42, .60], [R - .42, .64], [R - .34, .64], [R - .34, .60]]), MAT.glow, false);
  }
}

/* the lobby and the canopies have lamps of their own: a chandelier, two coves, downlights, and light thrown back by the floor */
function indoors(m: THREE.MeshStandardMaterial) {
  const o = m.clone(); o.envMapIntensity = .35; o.onBeforeCompile = s => {
    s.uniforms.uLamp = U.uLamp; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vNw; uniform float uLamp;').replace('#include <emissivemap_fragment>', `float e;
      if (vW.z < 14.1) { vec3 l = vec3(clamp(vW.x, -3.5, 3.5), 5., 9.4) - vW; float d = length(l); e = .30 + 2.6 * max(dot(l / d, vNw) * .7 + .3, 0.) / (1. + d * d * .16); e += 1.15 * exp(-(7.9 - vW.y) * .42) * (smoothstep(5.6, 3.6, vW.z) + .35); e += .9 * exp(-pow(fract(vW.x / 2.8) - .5, 2.) * 34.) * smoothstep(4.4, 3.5, vW.z) * smoothstep(0., 7., vW.y); e *= .55 + .45 * smoothstep(0., .9, vW.y + step(.5, vNw.y) * 9.); e *= 1. - .35 * smoothstep(9., 17., abs(vW.x)); }
      else e = 1.15;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .74, .48) * uLamp * e * 1.55;`);
  }; return o;
}

export function makeArrival() {
  const g = new THREE.Group(), geo: Record<string, THREE.BufferGeometry[]> = {}; const put = (m: string, b: THREE.BufferGeometry) => { const n = b.index ? b.toNonIndexed() : b; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); (geo[m] ??= []).push(n); };
  g.add(court()); const F = new Fountain(); g.add(F.group);
  // podium: two storeys, stone and bronze fins, terrace on top
  const D: [number, number, number] = [37, 14.2, 5]; const pod = (p: number[][], m: string, b = 0) => put(m, sweep(p, b, 9, D));
  pod([[0, 8.0], [.9, 8.0], [.9, 9.0], [0, 9.0]], 'bronze'); pod([[0, 4.25], [.35, 4.25], [.35, 4.75], [0, 4.75]], 'bronze'); pod([[-.5, 8.9], [.2, 8.9], [.2, 9.12], [-.5, 9.12]], 'render'); put('deck', plate(-.3, 9.03, true, D)); put('soffit', plate(.8, 8.0, false, D));
  const step = 1.45; const wall = (x: number, front: number) => { const z = 14.2 * front; if (front > 0 && Math.abs(x) < 17) return; put('stone', tbox(x, 0, z - .35 * front, step, 8, .3)); };
  for (let x = -31; x <= 31; x += step) { wall(x, 1); wall(x, -1); } for (const s of [-1, 1]) for (let z = -8.6; z <= 8.6; z += step) { put('stone', tbox(37 * s - .35 * s, 0, z, .3, 8, step)); put('bronze', box(37 * s + .1 * s, 4.75, z, .34, 3.3, .07)); put('bronze', box(37 * s + .1 * s, .4, z + .7, .34, 3.85, .07)); }
  for (let x = -31.6; x <= 31.6; x += .48) for (const s of [-1, 1]) { if (s > 0 && Math.abs(x) < 17.2) continue; put('bronze', box(x, 4.75, 14.25 * s, .07, 3.3, .34)); put('bronze', box(x, .4, 14.25 * s, .07, 3.85, .34)); }
  put('render', sweep([[0, 0], [.12, 0], [.12, .4], [0, .4]], 0, 9, D));
  // lobby: glass front, stone walls behind, warm light
  for (let i = 0; i <= 12; i++) put('darkbronze', box(-16.8 + i * 2.8, 0, 14.0, .10, 8, .22)); put('darkbronze', box(0, 0, 14.0, 33.6, .12, .2)); put('darkbronze', box(0, 7.85, 14.0, 33.6, .15, .2));
  put('Lstone', tbox(0, 0, 3.4, 34, 8, .4)); put('Lstone', tbox(-17, 0, 8.8, .5, 8, 10.6)); put('Lstone', tbox(17, 0, 8.8, .5, 8, 10.6)); put('Lwhite', box(0, .02, 8.7, 34, .06, 10.4)); put('Lplaster', box(0, 7.9, 8.7, 34, .1, 10.4)); for (const x of [-11.2, -5.6, 5.6, 11.2]) put('Lstone', new THREE.CylinderGeometry(.42, .42, 8, 32).translate(x, 4, 10.6));
  put('Lsoffit', tbox(0, 0, 4.6, 9, 1.15, .9)); put('Lwhite', box(0, 1.15, 4.6, 9.3, .07, 1.1)); put('glow', box(0, 1.05, 5.1, 8.8, .03, .02)); put('Lsoffit', tbox(0, .1, 3.75, 11, 6.2, .2)); 
  for (let i = 0; i < 90; i++) { const a = i * 2.4, r = Math.sqrt(i / 90) * 3.1; put('glow', box(Math.cos(a) * r * 1.6, 4.6 + 1.1 * Math.sin(i * 1.7) + r * .25, 9.4 + Math.sin(a) * r * .55, .035, .42, .035)); }
  put('glow', box(0, 7.82, 5.0, 32, .05, .08)); put('glow', box(0, 7.82, 12.6, 32, .05, .08)); for (const x of [-13.6, -8.4, 8.4, 13.6]) { put('Lwhite', tbox(x, .08, 9.2, 2.2, .42, .9)); put('Lwhite', tbox(x, .5, 8.85, 2.2, .4, .22)); put('Lsoffit', tbox(x, .08, 11, 1.2, .32, .7)); }
  // revolving door
  put('bronze', new THREE.CylinderGeometry(1.75, 1.75, .5, 40).translate(0, 3.1, 14.5)); put('darkbronze', new THREE.CylinderGeometry(1.7, 1.7, .05, 40).translate(0, .06, 14.5)); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + .39; put('darkbronze', box(Math.cos(a) * 1.68, 0, 14.5 + Math.sin(a) * 1.68, .07, 2.9, .07)); }
  // canopy
  const cz = 21; const cp = new THREE.Shape(); const w = 15, d = 7.2, r = 3; cp.moveTo(-w + r, -d); cp.lineTo(w - r, -d); cp.absarc(w - r, -d + r, r, -Math.PI / 2, 0, false); cp.lineTo(w, d - r); cp.absarc(w - r, d - r, r, 0, Math.PI / 2, false); cp.lineTo(-w + r, d); cp.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI, false); cp.lineTo(-w, -d + r); cp.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5, false);
  const ex = (h: number, s = 1) => { const e = new THREE.ExtrudeGeometry(cp, { depth: h, bevelEnabled: false, curveSegments: 14 }); e.scale(s, s, 1); e.rotateX(-Math.PI / 2); return e; }; put('bronze', ex(.62).translate(0, 5.25, cz)); const so = ex(.02, .975); { const u = so.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 1.8, u.getY(i) / 1.8); } put('Lsoffit', so.translate(0, 5.225, cz));
  for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) put('glow', new THREE.CylinderGeometry(.075, .075, .02, 16).translate(-12.4 + i * 3.1, 5.215, cz - 5 + j * 3.3)); for (const x of [-11.5, 11.5]) put('bronze', new THREE.CylinderGeometry(.16, .16, 5.25, 24).translate(x, 2.62, cz + 4.6));
  // porte-cochere to the east
  put('bronze', tbox(33, 4.55, 27, 15, .5, 11)); put('Lsoffit', tbox(33, 4.52, 27, 14.6, .03, 10.6, 1.8)); for (const x of [27, 39]) for (const z of [22.6, 31.4]) put('stone', tbox(x, 0, z, .7, 4.55, .7)); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) put('glow', new THREE.CylinderGeometry(.075, .075, .02, 16).translate(28 + i * 2.5, 4.505, 24 + j * 3)); for (let i = 0; i < 30; i++) put('soffit', box(40.3, 0, 22 + i * .34, .1, 4.5, .12));
  // terrace with pool, cabanas and loungers
  put('render', box(-27, 9.03, 2.5, 8.6, .16, 16)); for (const x of [-34, -20.6]) for (const z of [-7, -2, 3, 8]) { put('white', tbox(x, 9.03, z, 1.9, .34, .7)); put('white', box(x - .8, 9.3, z, .5, .3, .7)); } for (const z of [-6, -1, 4]) { for (const a of [-1.5, 1.5]) for (const b of [-1.3, 1.3]) put('bronze', box(31 + a, 9.03, z + b, .09, 2.5, .09)); put('white', box(31, 11.5, z, 3.2, .1, 2.8)); put('white', box(31, 9.03, z, 2.3, .5, 1.9)); } put('hedge', box(24, 9.03, 10.6, 9, .7, .9)); put('hedge', box(-27, 9.03, 11.8, 9, .7, .8));
  // hedges, bollards, islands
  const hed = (x: number, z: number, w: number, d: number, h = .85) => { put('hedge', box(x, .03, z, w, h, d)); put('render', box(x, .03, z, w + .3, .14, d + .3)); }; for (const s of [-1, 1]) { hed(s * 25, 20.5, 14, 1.4); hed(s * 28.5, 42, 1.4, 16); hed(s * 28.5, 58, 1.4, 9); hed(s * 9.5, 70.5, 8, 1.4); hed(s * 9.5, 78, 8, 1.4); }
  for (let i = 0; i < 12; i++) { const a = (i + .5) * Math.PI / 6, x = Math.sin(a) * 22.6, z = COURT.z + Math.cos(a) * 22.6; put('darkbronze', new THREE.CylinderGeometry(.11, .11, .85, 20).translate(x, .45, z)); put('glow', new THREE.CylinderGeometry(.085, .085, .13, 20).translate(x, .80, z)); }
  // spine between the towers
  put('darkbronze', box(0, 9, 0, 2.6, 56.6, 13)); for (let i = 0; i < 9; i++) { put('bronze', box(-1.3 + i * .325, 9, 6.6, .07, 57.4, .5)); put('bronze', box(-1.3 + i * .325, 9, -6.6, .07, 57.4, .5)); }
  /* the flat bedrooms look at these two sides: timber-toned battens with a soft light between them */
  for (const s of [-1, 1]) for (let i = 0; i < 25; i++) { const z = -6 + i * .5; put('soffit', box(1.42 * s, 9, z, .22, 56.6, .26)); if (i % 6 === 3) put('glow', box(1.32 * s, 9, z + .25, .03, 56.4, .035)); }
  for (const [k, list] of Object.entries(geo)) { const o = new THREE.Mesh(mergeGeometries(list)!, k[0] === 'L' ? indoors(MAT[k.slice(1)]) : MAT[k]); o.castShadow = k !== 'glow'; o.receiveShadow = true; g.add(o); }
  // glass
  const gg = [new THREE.PlaneGeometry(33.6, 8).translate(0, 4, 14.02)]; const pg = plate(-.3, 0, true, D); pg.dispose(); const gm = new THREE.Mesh(gg[0], railGlass()); gm.renderOrder = 3; g.add(gm); const dr = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.68, 2.9, 40, 1, true).translate(0, 1.45, 14.5), railGlass()); dr.renderOrder = 3; g.add(dr); const rl = new THREE.Mesh(sweep([[.02, 9.1], [.02, 10.1]], 0, 9, D), railGlass()); rl.renderOrder = 3; g.add(rl);
  // terrace pool
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 14.8).rotateX(-Math.PI / 2).translate(-27, 9.2, 2.5), new THREE.ShaderMaterial({ uniforms: { ...SKY, ...pick('uTime', 'uAmb', 'uSunCol', 'uLamp', 'uEnv') }, vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: GLSL + `varying vec3 vW; uniform float uTime, uLamp; uniform vec3 uAmb, uSunCol; uniform samplerCube uEnv; void main(){ vec2 p = vW.xz; float a = vnoise(p * 1.3 + uTime * .4), b = vnoise(p * 1.3 + vec2(.2, 0.) + uTime * .4), c2 = vnoise(p * 1.3 + vec2(0., .2) + uTime * .4); vec3 N = normalize(vec3((a - b) * .22, 1., (a - c2) * .22)), V = normalize(cameraPosition - vW); float F = .02 + .98 * pow(1. - max(dot(N, V), 0.), 5.); vec3 R = reflect(-V, N); float ca = pow(1. - abs(vnoise(p * 2.2 + uTime * .5) - .5) * 2., 5.); vec3 c = vec3(.06, .42, .46) * (uAmb * 1.3 + uSunCol * max(uSunDir.y, 0.) * (.35 + .5 * ca)) + vec3(.10, .62, .62) * uLamp * (.55 + .6 * ca); gl_FragColor = vec4(mix(c, textureLod(uEnv, vec3(R.x, abs(R.y), R.z), 0.).rgb, F), 1.); }` })); g.add(pool);
  // shrubs along the hedges
  const bs: THREE.BufferGeometry[] = []; let sd = 3; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const b = bushGeo(90, .62, sd += 11); b.translate(s * (19.5 + i * 1.4), .5, 18.4 + (i % 2) * .5); bs.push(b); } const bm = new THREE.Mesh(mergeGeometries(bs)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide })); bm.castShadow = true; g.add(bm);
  MAT.hedge.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }').replace('#include <color_fragment>', 'float q = h3(floor(vW * 22.)) * .6 + h3(floor(vW * 41.) + 3.) * .6; diffuseColor.rgb *= .35 + 1.1 * q;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (vec3(h3(floor(vW * 22.) + 1.), h3(floor(vW * 22.) + 2.), h3(floor(vW * 22.) + 4.)) - .5) * .9);'); };
  return g;
}
/* real 3D trees near the entrance: they follow once the page is up */
export async function nearTrees() {
  const g = new THREE.Group();
  const near: Record<string, number[][]> = { palm: [[-19, 24.5, 1], [19, 24.5, 1.06], [-23.5, 34, .95], [23.5, 36, 1.02], [-9, 74, 1.1], [9, 74, 1.02], [-24.5, 58, 1], [24.5, 57, .93], [-9, 82, .95], [9, 82, 1]], ficus: [[-36, 34, 1.0], [36, 42, 1.05], [-37, 50, 1.15], [37.5, 56, .95], [-33, 66, 1.0], [30, 70, 1.1], [-46, 22, 1.1], [48, 12, 1.1], [47, 34, 1.2]], oak: [[-48, 60, .9], [46, 68, .95], [-50, -6, .9], [50, -10, .85]] };
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide, envMapIntensity: .9 }); lm.onBeforeCompile = s => { Object.assign(s.uniforms, pick('uSunDir', 'uSunCol')); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWn = mat3(modelMatrix) * normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn; uniform vec3 uSunDir, uSunCol;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * max(-dot(normalize(vWn) * (gl_FrontFacing ? 1. : -1.), uSunDir), 0.) * .22;'); };
  const bk = new THREE.MeshStandardMaterial({ color: '#5a4938', roughness: 1 });
  await Promise.all(Object.entries(near).map(async ([k, at]) => { const { scene } = await gltf.loadAsync(A + `trees/${k}.glb`); scene.updateMatrixWorld(true); scene.traverse((o: any) => { if (!o.isMesh) return; const leaf = !!o.geometry.attributes.color; o.geometry.applyMatrix4(o.matrixWorld); const I = new THREE.InstancedMesh(o.geometry, leaf ? lm : bk, at.length); at.forEach((p, i) => I.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p[0], 0, p[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.1), new THREE.Vector3().setScalar(p[2])))); I.castShadow = I.receiveShadow = true; I.frustumCulled = false; g.add(I); }); }));
  return g;
}
export async function makeCars() {
  const g = new THREE.Group(); const { scene } = await gltf.loadAsync(A + 'car.glb'); const bb = new THREE.Box3().setFromObject(scene, true);
  const at: [number, number, number, string][] = [[-13.6, 38.6, 2.45, '#e8e4dc'], [31.5, 27, -Math.PI / 2, '#2b1a12'], [12.4, 57.5, -.86, '#11201c']];
  at.forEach(([x, z, r, col]) => { const c = scene.clone(true); c.traverse((o: any) => { if (!o.isMesh) return; if (/License/.test(o.material.name)) { o.visible = false; return; } o.castShadow = o.receiveShadow = true; if (/^Paint/.test(o.material.name)) { o.material = new THREE.MeshPhysicalMaterial({ color: col, roughness: .38, metalness: .55, clearcoat: 1, clearcoatRoughness: .04 }); } else if (/Glass/.test(o.material.name)) { o.material = new THREE.MeshStandardMaterial({ color: '#07090a', roughness: .05, metalness: .2 }); } }); c.position.set(x, -bb.min.y + .04, z); c.rotation.y = r; g.add(c); }); return g;
}
