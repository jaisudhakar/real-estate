import * as THREE from 'three';
import { U, SKY, GLSL, tex, pick, A, mobile } from './shared';
import T from '../data/trees.json';

export const LAKE = -1;
export async function makeGround() {
  const [a, b, grass, sand] = await Promise.all([tex('land/map_a.webp', { mip: false }), tex('land/map_b.webp', { mip: false }), tex('tex/grass.webp', { repeat: true, aniso: 8 }), tex('tex/sand.webp', { repeat: true, srgb: true })]);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .75 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, SKY, pick('uTime', 'uEnv', 'uSunCol'), { mA: { value: a }, mB: { value: b }, tG: { value: grass }, tS: { value: sand } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL + `varying vec3 vW; uniform sampler2D mA, mB, tG, tS; uniform float uTime; uniform vec3 uSunCol; uniform samplerCube uEnv; float gWater; float gRough;
      float on(float v, float px){ return smoothstep(px, -px, (v - .5) * 32.); }`)
      .replace('#include <color_fragment>', `
        vec2 p = vW.xz, uv = p / 1640. + .5; float cd = distance(cameraPosition, vW), px = clamp(cd * .0016, .10, 3.);
        vec3 da = texture2D(mA, vec2(uv.x, 1. - uv.y)).rgb, db = texture2D(mB, vec2(uv.x, 1. - uv.y)).rgb;
        if (abs(uv.x - .5) > .497 || abs(uv.y - .5) > .497) { da = vec3(1.); db.xy = vec2(1.); }
        float n1 = vnoise(p * .021), n2 = vnoise(p * .085 + 7.), n3 = vnoise(p * .0062 + 3.), far = smoothstep(60., 420., cd);
        vec3 g = texture2D(tG, p / 2.3).rgb, g2 = texture2D(tG, p / 11.7 + .3).rgb; g = mix(g * g, g2 * g2, .45); vec3 mean = vec3(.095, .165, .042); g = mix(g, mean, far * .75) / mean;
        float fw = on(da.r, px), gr = on(db.r, px), bk = on(da.b, px), pa = on(db.g, px), rd = on(db.b, px);
        vec3 rough = mix(vec3(.050, .108, .022), vec3(.098, .148, .036), smoothstep(.25, .8, n1 * .6 + n3 * .5)) * (.72 + .5 * n2);
        vec2 q = mat2(.83, .56, -.56, .83) * p; float st = smoothstep(-.25, .25, sin(q.x * .52)) * .5 + smoothstep(-.25, .25, sin(q.y * .52)) * .5;
        vec3 fair = mix(vec3(.088, .165, .040), vec3(.122, .212, .056), st) * (.88 + .22 * n1);
        vec2 q2 = p * .9; vec3 green = mix(vec3(.112, .225, .070), vec3(.130, .252, .082), step(0., sin(q2.x + q2.y)));
        float semi = smoothstep(4.5, 0., (da.r - .5) * 32.); vec3 col = mix(rough, mix(vec3(.080, .140, .036), fair, .25), semi * .8); col = mix(col, fair, fw); col = mix(col, green, gr); col *= g;
        float lip = smoothstep(1.6, 0., abs((da.b - .5) * 32.)); col *= 1. - lip * .38 * (1. - bk); col = mix(col, texture2D(tS, p / 3.).rgb * (.78 + .22 * smoothstep(0., -4., (da.b - .5) * 32.)), bk);
        col = mix(col, vec3(.46, .40, .32) * (.9 + .2 * n2), pa); col = mix(col, vec3(.40, .37, .33), smoothstep(.55, .2, abs((db.b - .5) * 32. - .35)) ); col = mix(col, vec3(.048, .046, .046) * (.85 + .3 * vnoise(p * 3.)), rd);
        float ln = smoothstep(.12, .05, abs((db.b - .5) * 32. + 4.2)); 
        gWater = on(da.g, px); float bank = smoothstep(3.2, 0., (da.g - .5) * 32.); col = mix(col, vec3(.10, .095, .06) * (.7 + .6 * n2), bank * .55 * (1. - gWater)); col = mix(col, vec3(.010, .022, .022), gWater);
        /* desert and suburb beyond the course */
        float out1 = smoothstep(560., 900., length(p * vec2(1., 1.06)) + (n3 - .5) * 260.); col = mix(col, mix(vec3(.150, .145, .080), vec3(.072, .110, .038), n1) * (.75 + .4 * n2), out1 * .85 * (1. - rd));
        diffuseColor.rgb = col; `)
      .replace('#include <opaque_fragment>', `
        if (gWater > .002) { vec3 V = normalize(cameraPosition - vW); float t = uTime; vec2 w = vW.xz; float k = 1. / (1. + cd * .006);
          vec2 s1 = vec2(vnoise(w * .55 + t * .32) - vnoise(w * .55 + vec2(3.7) + t * .32), vnoise(w * vec2(.42, .9) - t * .27) - vnoise(w * vec2(.42, .9) + 5.1 - t * .27));
          vec2 s2 = vec2(vnoise(w * 1.9 - t * .6) - .5, vnoise(w * 2.3 + t * .5) - .5); vec3 N = normalize(vec3((s1 * .055 + s2 * .035) * (.25 + k), 1.).xzy);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + .004; float F = .022 + .978 * pow(1. - max(dot(N, V), 0.), 5.);
          vec3 rf = textureLod(uEnv, vec3(R.x, R.y, R.z), 1.2).rgb; float gl = pow(max(dot(R, uSunDir), 0.), 700.); outgoingLight = mix(outgoingLight, outgoingLight * (1. - F) + rf * F + uSunCol * gl * 3., gWater); }
        outgoingLight = haze(outgoingLight, vW, 1.);
        #include <opaque_fragment>`).replace('#include <fog_fragment>', '');
  };
  const g = new THREE.CircleGeometry(5200, 96); g.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
}

/* every tree: one flat picture, lit by mixing six photographs of it */
export async function makeTrees() {
  const [al, la, lb, ap, buf] = await Promise.all([tex('trees/albedo.webp'), tex('trees/lit_a.webp'), tex('trees/lit_b.webp'), tex('trees/alpha.webp', { red: true }), fetch(A + 'land/trees.bin').then(r => r.arrayBuffer())]);
  let d = new Float32Array(buf); const list: number[][] = []; for (let i = 0; i < d.length; i += 4) { const r = Math.hypot(d[i], d[i + 1]); if (mobile && r > 380 && i % 8) continue; list.push([d[i], d[i + 1], d[i + 2], d[i + 3]]); }
  const q = new THREE.PlaneGeometry(1, 1); q.translate(0, .5, 0); const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4)); g.instanceCount = list.length;
  const sp = T.species as any, sizes = ['oak', 'ficus', 'ghaf', 'palm', 'bush'].map(k => sp[k].size * (k === 'bush' ? 1 : 1));
  const uni = { ...SKY, ...pick('uSunCol', 'uAmb', 'uGnd', 'uLamp', 'uNight'), tC: { value: al }, tL: { value: la }, tM: { value: lb }, tA: { value: ap }, uSize: { value: sizes } };
  const head = `attribute vec4 aT; uniform float uSize[5]; varying vec2 vA, vB; varying float vF; varying vec3 vW;`;
  const cell = `vec2 cell(float a, float e, float s, vec2 u){ return vec2((mod(a, 8.) + u.x) / 8., 1. - (s * 2. + e + 1. - u.y) / 10.); }`;
  const m = new THREE.ShaderMaterial({
    uniforms: uni, alphaToCoverage: true, side: THREE.DoubleSide,
    vertexShader: GLSL + head + cell + `varying vec3 vR, vU, vT; varying float vH;
      void main(){ float s = floor(aT.w), rot = fract(aT.w) * 6.2831; float sz = uSize[int(s)] * aT.z; vec3 b = vec3(aT.x, 0., aT.y); vec3 to = cameraPosition - b; float dh = length(to.xz); vec2 h = to.xz / dh;
        vec3 r = vec3(h.y, 0., -h.x); float el = atan(to.y - sz * .4, dh); float tilt = clamp(el, 0., .75) * .85; vec3 up = vec3(-h.x * sin(tilt), cos(tilt), -h.y * sin(tilt));
        vec3 p = b + r * position.x * sz + up * position.y * sz; vW = p; vR = r; vU = up; vT = normalize(cross(r, up)); vH = position.y;
        float a = atan(h.x, h.y) + rot; float f = mod(a / .7853982, 8.); float fl = floor(f); vF = smoothstep(.25, .75, f - fl); float e = el > .38 ? 1. : 0.; vA = cell(fl, e, s, uv); vB = cell(fl + 1., e, s, uv);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: GLSL + `varying vec2 vA, vB; varying float vF, vH; varying vec3 vW, vR, vU, vT; uniform sampler2D tC, tL, tM, tA; uniform vec3 uSunCol, uAmb, uGnd; uniform float uLamp, uNight;
      vec4 pic(sampler2D t){ return mix(texture2D(t, vA), texture2D(t, vB), vF); }
      void main(){ float a = pic(tA).r; float w = max(fwidth(a), 1e-3); a = clamp((a - .42) / w + .5, 0., 1.); if (a < .02) discard;
        vec3 c = pic(tC).rgb; c = c * c * .4; vec3 L = pic(tL).rgb, M = pic(tM).rgb; L = L * L * 1.6; M = M * M * 1.6;      /* L: right up front, M: left down back */
        vec3 s = vec3(dot(uSunDir, vR), dot(uSunDir, vU), dot(uSunDir, vT)); vec3 sp = max(s, 0.), sn = max(-s, 0.); float k = (dot(L, sp * sp) + dot(M, sn * sn)) / max(dot(s, s), 1e-3);
        vec3 col = c * (uSunCol * k + uAmb * (L.g * 1.5 + (L.r + M.r + L.b + M.b) * .42) + uGnd * M.g * 1.2) * 1.15;
        col += c * vec3(1., .62, .30) * exp(-length(vW.xz - vec2(0., 34.)) * .040) * (1. - vH) * uNight * .55;
        gl_FragColor = vec4(haze(col, vW, 1.), a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  const sm = new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: GLSL + head + cell + `varying float vK; varying vec2 vQ; void main(){ float s = floor(aT.w); float sz = uSize[int(s)] * aT.z; vec2 l = -uSunDir.xz / max(length(uSunDir.xz), 1e-3); float len = min(length(uSunDir.xz) / max(uSunDir.y, .05), 4.2);
        vec2 r = vec2(-l.y, l.x); vec2 p = aT.xy + r * position.x * sz + l * (position.y - .03) * sz * len; vW = vec3(p.x, .06, p.y); vA = cell(floor(fract(aT.w) * 8.), 0., s, uv); vK = dot(uSunDir, vec3(0,1,0)); vQ = uv; vF = 0.; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `varying vec2 vA, vQ; varying vec3 vW; uniform sampler2D tA; uniform vec3 uSunCol, uAmb; void main(){ float a = textureLod(tA, vA, 1.5).r * (1. - vQ.y * .35); float d = distance(cameraPosition, vW);
        float k = dot(uSunCol, vec3(.33)) ; k = k / (k + 3.2 * dot(uAmb, vec3(.33))); a *= clamp(k * 1.05, .22, .86) * exp(-d * .0011); gl_FragColor = vec4(vec3(1. - a), 1.); }`,
  });
  const sh = new THREE.Mesh(g, sm); sh.frustumCulled = false; sh.renderOrder = 1; const gr = new THREE.Group(); gr.add(sh, mesh); return { group: gr, list };
}
