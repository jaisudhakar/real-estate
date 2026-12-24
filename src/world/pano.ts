import * as THREE from 'three';
import { U, GLSL, SKY, pick, mobile, A } from './shared';
import type { Residence, Room } from '../data/residences';
import { TOWERS, PODIUM, FH } from '../data/residences';

type Set4 = { lamps: THREE.Texture; sky: THREE.Texture; sun: THREE.Texture; mask: THREE.Texture };
/** quick look, normal, and double size for a full-HD screen */
export type Size = '_s' | '' | '_hd';
const KEYS = ['lamps', 'sky', 'sun', 'mask'] as const;
const SHELL = /* glsl */`uniform vec3 uEyeA, uEyeB, uPos; uniform float uMir;
        vec3 shell(vec3 d, vec3 eye){ vec3 o = uPos - eye; float R = 4.6, b = dot(o, d), c = dot(o, o) - R * R; if (c > -.5) { o *= .9 * R / length(o); b = dot(o, d); c = dot(o, o) - R * R; } return normalize(o + d * (-b + sqrt(max(b * b - c, 0.)))); }
        vec2 uvOf(vec3 d){ return vec2(atan(d.x * uMir, -d.z) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); }
`;
/* Each room was rendered once per light: lamps, sky and sun apart. Mixing them here gives every hour, not just four.
   The window glass is see-through: the live world outside shows behind it. */
export class Pano {
  mesh: THREE.Mesh; wall: THREE.Mesh; cache = new Map<string, Promise<Set4>>(); u: Record<string, THREE.IUniform>; key = ''; next = ''; walk = 1; fade = 0; private busy = 0;
  constructor(private gl: THREE.WebGLRenderer) {
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true; const slot = () => [blank, blank, blank, blank];
    this.u = { ...SKY, ...pick('uLamp', 'uAmb', 'uSunCol', 'uNight', 'uTime'), tA0: { value: blank }, tA1: { value: blank }, tA2: { value: blank }, tA3: { value: blank }, tB0: { value: blank }, tB1: { value: blank }, tB2: { value: blank }, tB3: { value: blank }, uEyeA: { value: new THREE.Vector3() }, uEyeB: { value: new THREE.Vector3() }, uPos: { value: new THREE.Vector3() }, uMix: { value: 0 }, uLiftA: { value: 0 }, uLiftB: { value: 0 }, uFade: { value: 0 }, uMir: { value: 1 }, uSunIn: { value: 0 } }; slot();
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: this.u,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: GLSL + SHELL + `varying vec3 vD; uniform sampler2D tA0, tA1, tA2, tA3, tB0, tB1, tB2, tB3; uniform vec3 uAmb, uSunCol; uniform float uMix, uFade, uLiftA, uLiftB, uLamp, uSunIn, uNight, uTime;
        // dark-walled rooms: the eye opens up and stops seeing the sky light as blue
        vec4 get(sampler2D l, sampler2D s, sampler2D u, sampler2D m, vec3 d, float lift){ vec2 uv = uvOf(d); vec2 dx = dFdx(uv), dy = dFdy(uv); dx.x -= floor(dx.x + .5); dy.x -= floor(dy.x + .5);
          float a = textureGrad(m, uv, dx, dy).r; vec3 c = dec(textureGrad(l, uv, dx, dy).rgb) * vec3(.80, 1., 1.30) * uLamp * (1.5 + .8 * lift) + dec(textureGrad(s, uv, dx, dy).rgb) * mix(uAmb * 2.4, vec3(1.05, 1., .92) * dot(uAmb, vec3(.3, .5, .2)) * 5.2, lift) + dec(textureGrad(u, uv, dx, dy).rgb) * uSunCol * .22 * uSunIn; return vec4(c, a); }
        void main(){ vec3 d = normalize(vD); vec4 c = vec4(0.);
          if (uMix < 1.) c += get(tA0, tA1, tA2, tA3, shell(d, uEyeA), uLiftA) * (1. - uMix); if (uMix > 0.) c += get(tB0, tB1, tB2, tB3, shell(d, uEyeB), uLiftB) * uMix;
          c.rgb += (hash(gl_FragCoord.xy) - .5) * .006 * (c.rgb + .01); gl_FragColor = c * uFade; }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); this.wall = this.gate(m.vertexShader); this.wall.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.visible = false;
  }
  /** where the room is solid, the world behind it need not be drawn at all */
  private gate(vs: string) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth, uniforms: this.u, vertexShader: vs.replace('p.xyww', 'vec4(p.xy, -p.w * .999, p.w)'),
      fragmentShader: SHELL + `varying vec3 vD; uniform sampler2D tA3, tB3; uniform float uMix; float solid(sampler2D m, vec3 d){ return textureLod(m, uvOf(d), 0.).r; }
        void main(){ vec3 d = normalize(vD); if (uMix < 1. && solid(tA3, shell(d, uEyeA)) < .985 || uMix > 0. && solid(tB3, shell(d, uEyeB)) < .985) discard; gl_FragColor = vec4(0.); }` });
    const g = new THREE.Mesh(this.mesh.geometry, m); g.frustumCulled = false; g.renderOrder = -100; return g;
  }
  private async pic(name: string, size: Size) {
    const b = await fetch(`${A}rooms/${name}${size}.webp`).then(r => { if (!r.ok) throw new Error(name); return r.blob(); }); const bmp = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp); t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = size === '_hd' ? 8 : 4; t.needsUpdate = true; return t;
  }
  load(plan: string, room: string, size: Size): Promise<Set4> {
    const k = `${plan}_${room}${size}`; if (!this.cache.has(k)) this.cache.set(k, (async () => {
      const o: any = {}; for (const n of KEYS) { o[n] = await this.pic(`${plan}_${room}_${n}`, size); while (this.busy) await new Promise(requestAnimationFrame); this.busy = 1; this.gl.initTexture(o[n]); await new Promise(requestAnimationFrame); this.busy = 0; }      // one picture per frame, so a drag never stops
      return o; })().catch(e => { this.cache.delete(k); throw e; })); 
    const kin = [...this.cache.keys()].filter(q => size !== '_s' && q.endsWith('_hd') === (size === '_hd') && !q.endsWith('_s')); if (kin.length > (mobile || size === '_hd' ? 2 : 4)) { const old = kin.find(q => { const id = q.replace('_hd', ''); return q !== k && this.key !== id && this.next !== id; }); if (old) { this.cache.get(old)!.then(s => KEYS.forEach(n => s[n].dispose())); this.cache.delete(old); } }
    return this.cache.get(k)!;
  }
  /** the walnut bedrooms need more light than the pale rooms */
  static lift(room: Room) { return ['master', 'suite', 'guest'].includes(room.id) ? 1 : 0; }
  static eye(r: Residence, room: Room) { const T = TOWERS[r.tower]; return new THREE.Vector3(T.x + room.eye[0] * T.mirror, PODIUM + r.index * FH + room.eye[2], -room.eye[1]); }
  put(slot: 'A' | 'B', s: Set4, eye: THREE.Vector3, lift = 0) { this.u[`uLift${slot}`].value = lift; KEYS.forEach((n, i) => (this.u[`t${slot}${i}`].value = s[n])); this.u[slot === 'A' ? 'uEyeA' : 'uEyeB'].value.copy(eye); }
  swap() { for (let i = 0; i < 4; i++) this.u[`tA${i}`].value = this.u[`tB${i}`].value; this.u.uEyeA.value.copy(this.u.uEyeB.value); this.u.uLiftA.value = this.u.uLiftB.value; this.u.uMix.value = 0; }
}
