import * as THREE from 'three';
export const SUN_AZ = Math.atan2(0.72, -0.62);           // where the sun stands in the painted skies (clockwise from north)
export const dirFrom = (az: number, el: number, v = new THREE.Vector3()) => v.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
/** one set of uniforms for every shader: change it once and all light follows */
export const U = {
  uTime: { value: 0 }, uSkyA: { value: null as THREE.Texture }, uSkyB: { value: null as THREE.Texture }, uSkyMix: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() },
  uLamp: { value: 1 }, uCity: { value: 1 }, uNight: { value: 0 }, uHaze: { value: 1 }, uMoon: { value: 0 }, uMoonDir: { value: dirFrom(-0.75, 0.62) }, uEnv: { value: null as THREE.CubeTexture }, uDisc: { value: 1 },
};
export const pick = (...k: (keyof typeof U)[]) => Object.fromEntries(k.map(n => [n, U[n]]));
export const SKY = pick('uSkyA', 'uSkyB', 'uSkyMix', 'uSunDir', 'uHaze');
export const GLSL = /* glsl */`
uniform sampler2D uSkyA, uSkyB; uniform float uSkyMix, uHaze; uniform vec3 uSunDir;
vec3 dec(vec3 v){ v = pow(v, vec3(2.2)); return v / (1.004 - min(v, .97)); }
vec3 skyLod(vec3 d, float l){
  vec2 uv = vec2(atan(d.x, -d.z) * .15915494 + .5, clamp(asin(clamp(d.y, -1., 1.)) * .63661977, .0015, .998));
  return mix(dec(textureLod(uSkyA, uv, l).rgb), dec(textureLod(uSkyB, uv, l).rgb), uSkyMix);
}
/* far things melt into the colour of the sky right behind them */
vec3 haze(vec3 c, vec3 p, float k){
  vec3 v = p - cameraPosition; float d = length(v); vec3 h = skyLod(normalize(vec3(v.x, d * .035, v.z)), 4.);
  float f = 1. - exp(-pow(d * .00042 * k * uHaze, 1.35)); return mix(c, h, f);
}
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
`;
export const A = './assets/';
/** decoded away from the main thread, so the page keeps moving */
export const bitmap = (url: string, flip = true) => fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.blob(); }).then(b => createImageBitmap(b, { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
const fresh: THREE.Texture[] = []; export const nextFrame = () => new Promise<void>(r => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
/** hand new pictures to the graphics chip one per frame */
export async function upload(gl: THREE.WebGLRenderer) { while (fresh.length) { gl.initTexture(fresh.shift()!); await nextFrame(); } }
export function tex(path: string, o: { srgb?: boolean; repeat?: boolean; aniso?: number; mip?: boolean; flip?: boolean; red?: boolean } = {}): Promise<THREE.Texture> {
  return bitmap(A + path, o.flip !== false).then(b => {
    const t = new THREE.Texture(b); t.flipY = false; t.needsUpdate = true; if (o.red) t.format = THREE.RedFormat; fresh.push(t);
    if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (o.mip === false) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; } t.anisotropy = o.aniso ?? (mobile ? 4 : 8); return t;
  });
}
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 720;
/** rounded rectangle, `off` metres outside the glass: x, z, normal, and distance along it */
export function outline(off: number, step = 6, w = 12, d = 8.5, r = 7) {
  w += off; d += off; r = Math.max(.01, r + off); const o: { x: number; z: number; nx: number; nz: number; s: number }[] = [];
  for (const [cx, cz, a] of [[w - r, -(d - r), -90], [w - r, d - r, 0], [-(w - r), d - r, 90], [-(w - r), -(d - r), 180]])
    for (let i = 0; i <= 90 / step; i++) { const t = (a + i * step) * Math.PI / 180; o.push({ x: cx + r * Math.cos(t), z: cz + r * Math.sin(t), nx: Math.cos(t), nz: Math.sin(t), s: 0 }); }
  o.push({ ...o[0] }); for (let i = 1; i < o.length; i++) o[i].s = o[i - 1].s + Math.hypot(o[i].x - o[i - 1].x, o[i].z - o[i - 1].z);
  return o;
}
/** sweep a closed profile (outwards, up) round the building */
export function sweep(prof: number[][], base = 0, step = 6, dims?: [number, number, number]) {
  const P: number[] = [], N: number[] = [], I: number[] = [], T: number[] = []; const o = outline(base, step, ...(dims ?? [12, 8.5, 7])), m = prof.length;
  let ar = 0; prof.forEach((q, i) => { const n = prof[(i + 1) % m]; ar += q[0] * n[1] - n[0] * q[1]; }); if (ar < -1e-6) prof = prof.slice().reverse();
  for (let j = 0; j < m; j++) {
    const [a, y0] = prof[j], [b, y1] = prof[(j + 1) % m], l = Math.hypot(b - a, y1 - y0) || 1, on = (y1 - y0) / l, un = -(b - a) / l, k = P.length / 3;
    o.forEach(p => { P.push(p.x + p.nx * a, y0, p.z + p.nz * a, p.x + p.nx * b, y1, p.z + p.nz * b); T.push(a, y0, b, y1); for (let q = 0; q < 2; q++) N.push(p.nx * on, un, p.nz * on); });
    for (let i = 0; i < o.length - 1; i++) { const q = k + i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g;
}
/** flat plate with the building's outline */
export function plate(off: number, y: number, up = true, dims?: [number, number, number]) {
  const o = outline(off, 6, ...(dims ?? [12, 8.5, 7])), P = [0, y, 0], N = [0, up ? 1 : -1, 0], I: number[] = [];
  o.forEach(p => { P.push(p.x, y, p.z); N.push(0, up ? 1 : -1, 0); });
  for (let i = 1; i < o.length; i++) up ? I.push(0, i + 1, i) : I.push(0, i, i + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.filter((_, i) => i % 3 !== 1).map(v => v / 4), 2)); g.setIndex(I); return g;
}
export function box(x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y + h / 2, z); return g; }
/** box with uv in metres / tile */
export function tbox(x: number, y: number, z: number, w: number, h: number, d: number, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < u.count; i++) { const sx = Math.abs(n.getX(i)) > .5 ? d : w, sy = Math.abs(n.getY(i)) > .5 ? d : h; u.setXY(i, u.getX(i) * sx / tile, u.getY(i) * sy / tile); } g.translate(x, y + h / 2, z); return g;
}
