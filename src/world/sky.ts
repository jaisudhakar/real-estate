import * as THREE from 'three';
import { U, SKY, GLSL, tex, dirFrom, SUN_AZ, clamp, lerp, pick, smooth } from './shared';

/* one clock for all light. Hours: 15.5 afternoon, 17.67 golden, 19.75 dusk, 21.67 night */
const HOURS = [15.5, 17.67, 19.75, 21.67], c = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const K = [
  { sun: c(5.0, 4.5, 3.8), el: 36, amb: c(.32, .42, .60), gnd: c(.12, .13, .08), exp: 1.0, lamp: .10, city: 0, night: 0, haze: .27, env: 1 },
  { sun: c(5.0, 3.45, 2.10), el: 14, amb: c(.35, .42, .55), gnd: c(.12, .125, .07), exp: 1.16, lamp: .16, city: .02, night: .04, haze: .36, env: 1 },
  { sun: c(.34, .16, .10), el: 5, amb: c(.185, .205, .30), gnd: c(.03, .028, .03), exp: 1.62, lamp: .50, city: .55, night: .55, haze: .43, env: 1 },
  { sun: c(.060, .078, .118), el: 34, amb: c(.026, .036, .062), gnd: c(.008, .009, .010), exp: 2.35, lamp: .42, city: .32, night: 1, haze: .55, env: 1 },
];
export class Sky {
  mesh: THREE.Mesh; private names = ['afternoon', 'golden', 'dusk', 'night']; time = 17.67; target = 17.67; exposure = 1.6; pics: THREE.Texture[] = []; version = 0;
  light = new THREE.DirectionalLight(0xffffff, 1);
  async load() {
    await Promise.all([1, 2].map(i => this.pic(i)));       // the site opens at dusk: the other two skies follow later
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...SKY, ...pick('uDisc', 'uSunCol', 'uMoon', 'uMoonDir') },
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: GLSL + `varying vec3 vD; uniform float uDisc, uMoon; uniform vec3 uSunCol, uMoonDir;
        void main(){ vec3 d = normalize(vD); vec3 c = skyLod(vec3(d.x, max(d.y, 0.), d.z), 0.);
          c += (hash(gl_FragCoord.xy) - .5) * .008 * (c + .02);
          float s = dot(d, uSunDir); c += uSunCol * uDisc * (smoothstep(.99990, .99997, s) * 12. + pow(max(s, 0.), 900.) * .5);
          float a = acos(clamp(dot(d, uMoonDir), -1., 1.)); vec3 r = normalize(cross(uMoonDir, vec3(0,1,0))), u = cross(r, uMoonDir); vec2 q = vec2(dot(d, r), dot(d, u)) / .012;
          float disc = smoothstep(1., .93, length(q)); c += uMoon * (disc * (.75 + .25 * vnoise(q * 2.3 + 4.) - .28 * smoothstep(.45, .75, vnoise(q * 1.6 + 9.))) * vec3(.62,.62,.56) + exp(-a * 24.) * vec3(.020,.024,.034));
          c = mix(c, c * .55, smoothstep(0., -.25, d.y)); gl_FragColor = vec4(c, 1.); }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    const l = this.light; l.castShadow = true; l.shadow.bias = -.0004; l.shadow.normalBias = .12; l.shadow.radius = 3;
    this.apply();
  }
  private async pic(i: number) { const t = await tex(`sky/${this.names[i]}.webp`); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 1; this.pics[i] = t; }
  async rest() { await Promise.all([0, 3].map(i => this.pic(i))); this.apply(); }
  /** returns true while the light is still gliding */
  update(dt: number) {
    const d = this.target - this.time; if (Math.abs(d) < .002) { if (d) { this.time = this.target; this.apply(); return true; } return false; }
    this.time += d * (1 - Math.exp(-dt * 3.2)); this.apply(); return true;
  }
  apply() {
    this.version++; const t = clamp(this.time, HOURS[0], 22); let i = 0; while (i < 2 && t > HOURS[i + 1]) i++;
    const f = clamp((t - HOURS[i]) / (HOURS[i + 1] - HOURS[i])), a = K[i], b = K[i + 1];
    U.uSkyA.value = this.pics[i] ?? this.pics[1]; U.uSkyB.value = this.pics[i + 1] ?? this.pics[2]; U.uSkyMix.value = smooth(.12, .88, f);        // hold each painted hour for a while
    const m = (k: string) => lerp((a as any)[k], (b as any)[k], f); this.exposure = m('exp'); U.uLamp.value = m('lamp'); U.uCity.value = m('city'); U.uNight.value = m('night'); U.uHaze.value = m('haze');
    U.uAmb.value.lerpColors(a.amb, b.amb, f); U.uGnd.value.lerpColors(a.gnd, b.gnd, f);
    // after dusk the moon takes over as the light that casts shadows; the swap happens while both are weak
    const night = t > 20.6, k = i === 2 ? Math.abs(f - .443) / .5 : 1;
    if (night) { dirFrom(-.75, .62, U.uSunDir.value); U.uSunCol.value.copy(K[3].sun).multiplyScalar(clamp(k * 1.4)); }
    else { const e = i === 2 ? 5 : lerp(a.el, b.el, f); dirFrom(SUN_AZ, e * Math.PI / 180, U.uSunDir.value); U.uSunCol.value.lerpColors(a.sun, i === 2 ? a.sun : b.sun, f); if (i === 2) U.uSunCol.value.multiplyScalar(clamp(1 - f / .443)); }
    U.uDisc.value = t < 18.4 ? 1 : 0; U.uMoon.value = smooth(20, 21.4, t);
    this.light.color.copy(U.uSunCol.value); this.light.intensity = 1;
  }
  aim(x: number, y: number, z: number, r: number) {
    const l = this.light, s = l.shadow.camera; l.target.position.set(x, y, z); l.position.copy(U.uSunDir.value).multiplyScalar(260).add(l.target.position); l.target.updateMatrixWorld();
    s.left = s.bottom = -r; s.right = s.top = r; s.near = 20; s.far = 520; s.updateProjectionMatrix();
  }
}
