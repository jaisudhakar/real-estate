import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick, mobile } from './shared';

/* everything green that you can walk up to: date-palm trunks, clipped hedges, loose shrubs */
const rnd = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const buffer = (P: number[], C: number[], N?: number[], I?: number[]) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  if (I) g.setIndex(I); if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); else g.computeVertexNormals(); return g;
};

/** leaves let some sun through: seen from the shaded side they glow a little */
export function leafMat(glow = 0) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide, envMapIntensity: .9 });
  m.customProgramCacheKey = () => 'leaf' + glow;      // or every leaf would share the first one's shader
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uSunDir', 'uSunCol', 'uNight'));
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWn = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWn; uniform vec3 uSunDir, uSunCol; uniform float uNight;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uSunCol * max(-dot(normalize(vWn) * (gl_FrontFacing ? 1. : -1.), uSunDir), 0.) * .22; totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .36) * uNight * ' + glow.toFixed(2) + ' * (.6 - .4 * normalize(vWn).y);');
  };
  return m;
}

/** a date palm's trunk: a dark core wrapped in a spiral of sawn-off leaf bases, worn low down, long and shaggy under the crown */
export function palmTrunk() {
  const H = 8.5, R = rnd(77), P: number[] = [], C: number[] = [], tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ...k: number[][]) => { for (const v of [a, b, c]) P.push(v.x, v.y, v.z); for (let i = 0; i < 3; i++) C.push(...(k[i] ?? k[0])); };
  const mid = (y: number) => .35 * (y / H) ** 2, rad = (y: number) => .205 + .15 * Math.exp(-y * 1.5) + .035 * Math.max(0, y / H - .8) * 5;
  const core = new THREE.CylinderGeometry(1, 1, H, 14, 24, true).toNonIndexed(), cp = core.attributes.position;
  for (let i = 0; i < cp.count; i++) { const y = cp.getY(i) + H / 2, r = rad(y); P.push(mid(y) + cp.getX(i) * r, y, cp.getZ(i) * r); C.push(.055, .036, .022); }
  const n = 9, rows = 58;
  for (let j = 0; j < rows; j++) for (let k = 0; k < n; k++) {
    const y0 = .02 + j / rows * (H - .12), t = y0 / H, crown = Math.max(0, (t - .86) / .14), worn = Math.min(1, .35 + t * 1.6), a = (k + (j % 2) * .5 + j * .035 + (R() - .5) * .12) / n * Math.PI * 2;
    const r = rad(y0), h = .235 + .05 * R() + crown * .16, w = Math.PI * r / n * 1.06, p = (.030 + .045 * R()) * worn + crown * .13, o = V(Math.cos(a), 0, Math.sin(a)), s = V(-o.z, 0, o.x), lean = (R() - .5) * .25;
    const at = (x: number, y: number, d: number) => V(mid(y0 + y), y0 + y, 0).addScaledVector(o, r + d).addScaledVector(s, x + lean * y);
    const b = at(0, -.02, -.012), l = at(-w, h * .5, p * .30), q = at(w, h * .5, p * .30), tl = at(-w * .56, h, p), tr = at(w * .56, h * (.94 + .1 * R()), p), kl = at(-w * .62, h * .96, -.03), kr = at(w * .62, h * .96, -.03), m = at(0, h * .62, p * .95);
    const g = (.72 + .5 * R()) * (1 - .22 * (1 - worn)), skin = [.25 * g, .178 * g, .115 * g], low = [.085 * g, .058 * g, .038 * g], cut = [.46 * g, .345 * g, .215 * g].map((v, i) => v + crown * [.02, .05, -.02][i]);
    tri(b, m, l, low, skin, low); tri(b, q, m, low, low, skin); tri(l, m, tl, low, skin, skin); tri(m, q, tr, skin, low, skin); tri(m, tr, tl, skin, cut, cut);
    tri(tl, tr, kr, cut, cut, low); tri(tl, kr, kl, cut, low, low); tri(l, tl, kl, low, skin, low); tri(q, kr, tr, low, low, skin);
  }
  return buffer(P, C);
}
export function trunkMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide, envMapIntensity: .8 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, pick('uNight'));
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vO; uniform float uNight; float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(1., 0.); return mix(mix(mix(h3(i), h3(i + e.xyy), f.x), mix(h3(i + e.yxy), h3(i + e.xxy), f.x), f.y), mix(mix(h3(i + e.yyx), h3(i + e.xyx), f.x), mix(h3(i + e.yxx), h3(i + e.xxx), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat fib = n3(vO * vec3(95., 9., 95.)), far = smoothstep(.02, .004, fwidth(vO.y)); diffuseColor.rgb *= mix(1., .55 + .9 * fib, far) * (.78 + .44 * n3(vO * 2.3));')
      /* a lamp in the soil shines up the trunk after dark */
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .66, .36) * uNight * (1.05 * exp(-vO.y * .42) + .07);');
  };
  return m;
}
/** the crown's bark mesh came with a plain pole for a trunk: keep the leaf stems, drop the pole */
export function stemsOnly(g: THREE.BufferGeometry) {
  const p = g.attributes.position, ix = g.index!, keep: number[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const t = [0, 1, 2].map(k => ix.getX(i + k)), y = t.map(k => p.getY(k)), d = t.map(k => Math.hypot(p.getX(k) - .35 * (p.getY(k) / 8.5) ** 2, p.getZ(k)));
    if (!(Math.max(...d) < .55 && Math.max(...y) < 8.53 && Math.max(...y) - Math.min(...y) > .17)) keep.push(...t);
  }
  g.setIndex(keep); return g;
}

/* one square of clipped foliage, drawn leaf over leaf: its colour, and which way each half of each leaf faces */
function foliage() {
  const N = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c.getContext('2d')!; }, a = mk(), b = mk(), R = rnd(4242); a.fillStyle = '#060b04'; a.fillRect(0, 0, N, N); b.fillStyle = 'rgb(128,128,255)'; b.fillRect(0, 0, N, N);
  const M = 2600; for (let i = 0; i < M; i++) {
    const z = i / M, x = R() * N, y = R() * N, th = R() * 6.283, L = 21 + R() * 13, W = L * (.24 + .08 * R()), tx = (R() - .5) * .9, ty = (R() - .5) * .9 - .15, lit = .30 + .70 * z ** 1.4, young = R() > .86 ? 1 : 0, v = (.8 + .4 * R()) * lit;
    const col = [58 + 44 * young, 88 + 34 * young, 34 + 8 * young].map(q => q * v), cs = Math.cos(th), sn = Math.sin(th);
    for (const ox of x < L ? [0, N] : x > N - L ? [0, -N] : [0]) for (const oy of y < L ? [0, N] : y > N - L ? [0, -N] : [0]) for (const c of [a, b]) {
      c.setTransform(cs, sn, -sn, cs, x + ox, y + oy);
      for (const s of [-1, 1]) {
        if (c === a) c.fillStyle = `rgb(${col.map(q => q * (s > 0 ? 1.10 : .90) | 0).join()})`; else { const lx = 0, ly = s * .42, nx = lx * cs - ly * sn + tx, ny = lx * sn + ly * cs + ty, l = Math.hypot(nx, ny, 1); c.fillStyle = `rgb(${128 + 127 * nx / l | 0},${128 - 127 * ny / l | 0},${128 + 127 / l | 0})`; }
        c.beginPath(); c.moveTo(-L / 2, 0); c.quadraticCurveTo(-L * .05, s * W * 1.9, L / 2, 0); c.closePath(); c.fill();
      }
      if (c === a) { c.strokeStyle = `rgba(${col.map(q => q * 1.5 | 0).join()},.55)`; c.lineWidth = .8; c.beginPath(); c.moveTo(-L / 2, 0); c.lineTo(L * .42, 0); c.stroke(); }
    }
  }
  return [a, b].map((c, i) => { const t = new THREE.CanvasTexture(c.canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = mobile ? 4 : 8; if (!i) t.colorSpace = THREE.SRGBColorSpace; return t; });
}
const wob = (x: number, y: number, z: number) => Math.sin(x * 2.1 + z * 1.3) * .5 + Math.sin(x * 5.3 - y * 4.1 + z * 4.7) * .3 + Math.sin(x * 9.7 + y * 8.3 - z * 10.1) * .2;

/** boxes [x, y, z, width, height, depth] become clipped hedges: soft corners, an uneven face, loose twigs standing proud */
export function makeHedges(boxes: number[][]) {
  const out = new THREE.Group(), geo: THREE.BufferGeometry[] = [], T = .8, R = rnd(911), dens = mobile ? 14 : 34, M: THREE.Matrix4[] = [], q = new THREE.Quaternion(), up = V(0, 1, 0);
  const skin = (p: THREE.Vector3, [x, y, z, w, h, d]: number[], n: THREE.Vector3) => {       // p on a sharp box round its own middle
    const r = .13, c = V(Math.max(-w / 2 + r, Math.min(w / 2 - r, p.x)), Math.max(-h / 2, Math.min(h / 2 - r, p.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, p.z)));
    n.copy(p).sub(c); if (n.lengthSq() < 1e-9) n.set(0, -1, 0); n.normalize(); p.copy(c).addScaledVector(n, r); p.x += x; p.y += y + h / 2; p.z += z; p.addScaledVector(n, wob(p.x, p.y, p.z) * .035 - .01);
  };
  for (const b of boxes) {
    const [, , , w, h, d] = b, g = new THREE.BoxGeometry(w, h, d, Math.ceil(w / .28), Math.ceil(h / .16), Math.ceil(d / .16)), P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, p = V(0, 0, 0), n = V(0, 0, 0), f = V(0, 0, 0); g.clearGroups();
    for (let i = 0; i < P.count; i++) {
      f.fromBufferAttribute(N, i); p.fromBufferAttribute(P, i); const o = p.clone(); skin(p, b, n); P.setXYZ(i, p.x, p.y, p.z); N.setXYZ(i, n.x, n.y, n.z);
      const X = o.x + b[0], Y = o.y + b[1], Z = o.z + b[2]; if (Math.abs(f.y) > .5) UV.setXY(i, X / T, -Z / T); else if (Math.abs(f.x) > .5) UV.setXY(i, -f.x * Z / T, Y / T); else UV.setXY(i, f.z * X / T, Y / T);
    }
    geo.push(g);
    const faces: [number, () => THREE.Vector3][] = [[w * d, () => V((R() - .5) * w, h / 2, (R() - .5) * d)], [w * h * 2, () => V((R() - .5) * w, (R() - .5) * h, R() < .5 ? d / 2 : -d / 2)], [d * h * 2, () => V(R() < .5 ? w / 2 : -w / 2, (R() - .5) * h, (R() - .5) * d)]];
    for (const [area, pickAt] of faces) for (let i = 0, k = area * dens; i < k; i++) { p.copy(pickAt()); skin(p, b, n); n.add(V((R() - .5) * 1.1, R() * .7, (R() - .5) * 1.1)).normalize(); q.setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, R() * 6.28)); M.push(new THREE.Matrix4().compose(p.addScaledVector(n, -.03), q, V(1, 1, 1).multiplyScalar(.7 + .6 * R()))); }
  }
  const [map, nm] = foliage(), body = new THREE.Mesh(mergeGeometries(geo)!, new THREE.MeshStandardMaterial({ map, normalMap: nm, normalScale: new THREE.Vector2(1.1, 1.1), roughness: .72, envMapIntensity: .8 })); body.castShadow = body.receiveShadow = true; out.add(body);
  // a twig: seven small leaves up a short stem
  const P: number[] = [], C: number[] = [], N: number[] = [], I: number[] = []; for (let i = 0; i < 7; i++) {
    const a = i * 2.4, y = .012 + i * .0115, e = i === 6 ? 1.4 : .35 + i * .08, dr = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), s = V(-Math.sin(a), 0, Math.cos(a)), L = .040 + .008 * (i % 3), o = V(0, y, 0), k = P.length / 3, nn = dr.clone().cross(s).negate().lerp(up, .4).normalize(), g = .55 + i * .085;
    for (const v of [o, o.clone().addScaledVector(dr, L * .5).addScaledVector(s, .0105), o.clone().addScaledVector(dr, L), o.clone().addScaledVector(dr, L * .5).addScaledVector(s, -.0105)]) { P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); C.push(.075 * g, .150 * g, .030 * g); } I.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const tw = new THREE.InstancedMesh(buffer(P, C, N, I), leafMat(.10), M.length), c = new THREE.Color(); M.forEach((m, i) => { tw.setMatrixAt(i, m); const g = .65 + .7 * R(), y = R() > .85 ? .35 : 0; tw.setColorAt(i, c.setRGB(g * (1 + y), g * (1 + y * .6), g)); }); tw.receiveShadow = true; tw.frustumCulled = false; out.add(tw);
  tw.name = 'twigs'; return out;
}

/** a loose, rounded shrub: small leaves, dark inside, bright at the tips */
export function shrub(at: number[][]) {
  const R = rnd(31), P: number[] = [], C: number[] = [], N: number[] = [], I: number[] = [], n = mobile ? 260 : 620;
  for (let i = 0; i < n; i++) {
    const a = R() * 6.283, e = Math.asin(R() * 1.12 - .12), lump = 1 + .16 * Math.sin(a * 3 + 1) + .12 * Math.sin(a * 5 + e * 4), k = .55 + .45 * Math.sqrt(R()), o = V(Math.cos(a) * Math.cos(e) * .62, Math.sin(e) * .58 + .1, Math.sin(a) * Math.cos(e) * .55).multiplyScalar(k * lump), out = o.clone().normalize();
    const d = out.clone().add(V(R() - .5, R() * .7, R() - .5).multiplyScalar(1.3)).normalize(), s = d.clone().cross(V(R() - .5, R(), R() - .5)).normalize(), L = .075 + .05 * R(), nn = s.clone().cross(d); if (nn.dot(out) < 0) nn.negate(); nn.lerp(out, .45).normalize(); const q = P.length / 3, g = (.16 + 1.0 * ((k - .55) / .45) ** 1.6) * (.75 + .5 * R());
    for (const v of [o, o.clone().addScaledVector(d, L * .5).addScaledVector(s, L * .24), o.clone().addScaledVector(d, L), o.clone().addScaledVector(d, L * .5).addScaledVector(s, -L * .24)]) { P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); C.push(.085 * g, .150 * g, .045 * g); } I.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }
  const m = new THREE.InstancedMesh(buffer(P, C, N, I), leafMat(), at.length); at.forEach(([x, y, z], i) => m.setMatrixAt(i, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), i * 1.7), V(1, .85 + .3 * ((i * 7) % 5) / 5, 1).multiplyScalar(.9 + .3 * ((i * 3) % 4) / 4)))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
}
