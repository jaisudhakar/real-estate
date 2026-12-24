import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
/* Soft contact shadow: corners, joints and the ground under things get a little less sky.
   Worked out at half size from the depth picture; the last pass multiplies it in. */
export class Shade extends Pass {
  a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; on = true; private quad = new FullScreenQuad(); private find: THREE.ShaderMaterial; private soft: THREE.ShaderMaterial;
  constructor(private cam: THREE.PerspectiveCamera) {
    super(); this.needsSwap = false; const o = { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false } as const; this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = new THREE.WebGLRenderTarget(4, 4, o);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', flat = { depthTest: false, depthWrite: false, blending: THREE.NoBlending };
    this.find = new THREE.ShaderMaterial({
      ...flat, vertexShader: vs, defines: { N: 12 }, uniforms: { tD: { value: null }, uInv: { value: cam.projectionMatrixInverse }, uScale: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform highp sampler2D tD; uniform mat4 uInv; uniform vec2 uScale, uPx;
        vec3 at(vec2 u){ vec4 p = uInv * vec4(vec3(u, texture2D(tD, u).r) * 2. - 1., 1.); return p.xyz / p.w; }
        void main(){ if (texture2D(tD, vUv).r >= .99999) { gl_FragColor = vec4(1., 1e4, 0., 1.); return; }
          vec3 p = at(vUv); float d = -p.z; vec3 r = at(vUv + vec2(uPx.x, 0.)) - p, l = p - at(vUv - vec2(uPx.x, 0.)), u = at(vUv + vec2(0., uPx.y)) - p, w = p - at(vUv - vec2(0., uPx.y));
          vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(w.z) ? u : w)); float R = clamp(d * .022, .45, 3.2), sum = 0.;
          float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
          for (int i = 0; i < N; i++) { float k = (float(i) + .5) / float(N), a = turn + float(i) * 2.3999632; vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * R / d * uScale) - p; float q = dot(v, v), f = max(1. - q / (R * R), 0.); sum += f * max(dot(v, n) - .004 * d, 0.) / (sqrt(q) + .02); }
          float ao = clamp(1. - sum * 2.6 / float(N), 0., 1.); gl_FragColor = vec4(mix(ao, 1., smoothstep(260., 620., d)), d, 0., 1.); }` });
    this.soft = new THREE.ShaderMaterial({
      ...flat, vertexShader: vs, uniforms: { tA: { value: this.a.texture }, uPx: this.find.uniforms.uPx },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; void main(){ vec2 c = texture2D(tA, vUv).rg; float s = 0., w = 0.;
        for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) { vec2 t = texture2D(tA, vUv + vec2(x, y) * uPx).rg; float k = max(0., 1. - abs(t.g - c.g) / (.03 * c.g + .05)); s += t.r * k; w += k; } gl_FragColor = vec4(s / max(w, .001), c.g, 0., 1.); }` });
  }
  setSize(w: number, h: number) { const x = Math.max(1, w >> 1), y = Math.max(1, h >> 1); this.a.setSize(x, y); this.b.setSize(x, y); this.find.uniforms.uPx.value.set(1 / x, 1 / y); }
  render(gl: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, r: THREE.WebGLRenderTarget) {
    if (!this.on || !r.depthTexture) return; const u = this.find.uniforms, m = this.cam.projectionMatrix.elements; u.tD.value = r.depthTexture; u.uScale.value.set(m[0] / 2, m[5] / 2);
    this.quad.material = this.find; gl.setRenderTarget(this.a); this.quad.render(gl); this.quad.material = this.soft; gl.setRenderTarget(this.b); this.quad.render(gl);
  }
}
