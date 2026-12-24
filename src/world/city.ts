import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKY, GLSL, pick, U } from './shared';
/* about 400 towers in one single model: stacked boxes, setbacks and spires, windows drawn by the shader */
export function makeCity() {
  let s = 77; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647); const parts: THREE.BufferGeometry[] = []; const lamps: number[] = [];
  const add = (x: number, z: number, y: number, w: number, h: number, d: number, rot: number, seed: number, kind: number, taper = 1, n = 4) => {
    const g = n === 4 ? new THREE.BoxGeometry(w, h, d) : new THREE.CylinderGeometry(w / 2 * taper, w / 2, h, n, 1).toNonIndexed(); if (n !== 4) g.computeVertexNormals();
    const p = g.attributes.position as THREE.BufferAttribute, nn = g.attributes.normal, uv = new Float32Array(p.count * 2), a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const Y = p.getY(i) / h + .5; if (n === 4 && taper !== 1) { const k = 1 + (taper - 1) * Y; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      uv[i * 2] = n !== 4 ? Math.atan2(p.getZ(i), p.getX(i)) * w / 2 : Math.abs(nn.getX(i)) > .5 ? p.getZ(i) + 500 : p.getX(i) + 200; uv[i * 2 + 1] = Y * h + y; a[i * 3] = seed; a[i * 3 + 1] = kind; a[i * 3 + 2] = Math.abs(nn.getY(i)) > .9 ? 1 : 0;
    }
    const g2 = n === 4 ? g.toNonIndexed() : g; if (n === 4) { const re = (arr: Float32Array, k: number) => { const o = new Float32Array(g.index!.count * k); for (let i = 0; i < g.index!.count; i++) for (let j = 0; j < k; j++) o[i * k + j] = arr[g.index!.getX(i) * k + j]; return o; }; g2.setAttribute('uv', new THREE.BufferAttribute(re(uv, 2), 2)); g2.setAttribute('aS', new THREE.BufferAttribute(re(a, 3), 3)); } else { g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g2.setAttribute('aS', new THREE.BufferAttribute(a, 3)); }
    g2.rotateY(rot); g2.translate(x, y + h / 2, z); parts.push(g2);
  };
  const tower = (x: number, z: number, H: number, w: number) => {
    const rot = Math.round(R() * 3) * .26 + R() * .1, seed = R(), kind = Math.floor(R() * 4), type = R(), d = w * (.7 + R() * .5);
    if (type < .30) { let y = 0, W = w, D = d; const n = 2 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const h = H * (i === 0 ? .45 : .55 / (n - 1)); add(x, z, y, W, h, D, rot, seed, kind); y += h; W *= .78; D *= .78; } if (H > 130) { add(x, z, y, W * .4, H * .06, W * .4, rot, seed, 4); add(x, z, y + H * .06, 1.8, H * .20, 1.8, rot, seed, 4, .15); lamps.push(x, y + H * .26, z); } }
    else if (type < .46) { add(x, z, 0, w, H, w, rot, seed, kind, .93, 16); add(x, z, H, w * .5, 5, w * .5, rot, seed, 4, .9, 16); if (H > 140) { add(x, z, H + 5, 1.6, H * .15, 1.6, 0, seed, 4, .15); lamps.push(x, H * 1.15 + 5, z); } }
    else if (type < .62) { add(x - w * .27, z, 0, w * .5, H, d, rot, seed, kind); add(x + w * .27, z + 2, 0, w * .48, H * (.78 + R() * .15), d * .9, rot, seed + .13, kind); add(x, z, 0, w * .3, H * .85, d * .5, rot, seed, 4); if (H > 120) lamps.push(x - w * .27, H + 1, z); }
    else { add(x, z, 0, w, H, d, rot, seed, kind, R() < .3 ? .8 : 1); add(x, z, H, w * .55, 4 + R() * 6, d * .55, rot, seed, 4); if (R() < .4) add(x + w * .1, z, H, 1, 14 + R() * 22, 1, 0, seed, 4, .3); if (H > 150) lamps.push(x, H + 10, z); }
  };
  const landmark = (x: number, z: number, H: number, w: number) => { let y = 0, W = w; const sd = R(); [.30, .22, .17, .13, .08].forEach((f, i) => { add(x, z, y, W, H * f, W, i * .39, sd, 1, .94, 12); y += H * f; W *= .74; }); add(x, z, y, W * .7, H * .18, W * .7, 0, sd, 4, .06, 8); lamps.push(x, y + H * .18, z); };
  landmark(-980, -1960, 420, 60); landmark(-420, -2250, 330, 52); landmark(1240, -1700, 330, 50);
  const C = [[-960, -1960, 330, 190], [420, -2200, 360, 120], [1330, -1620, 320, 165], [-1950, -1240, 300, 110], [2150, -840, 280, 105]];
  let n = 0, tries = 0; const used: number[][] = [];
  while (n < 400 && tries++ < 6000) {
    const c = C[Math.floor(R() * C.length)], ang = R() * 6.283, r = Math.sqrt(-2 * Math.log(R() + 1e-6)) * c[2] * .62, x = c[0] + Math.cos(ang) * r * 1.5, z = c[1] + Math.sin(ang) * r * .75; if (Math.hypot(x, z) < 1500) continue;
    const w = 20 + R() * 20; if (used.some(u => Math.hypot(u[0] - x, u[1] - z) < (u[2] + w) * .62)) continue; used.push([x, z, w]);
    const H = 26 + (c[3] * Math.exp(-((r / c[2]) ** 2) * .8)) * (.35 + R() * .85); tower(x, z, H, w * (H > 150 ? 1.15 : 1)); n++;
  }
  for (let i = 0; i < 1500; i++) { const a = -2.35 + R() * 4.7, r = 1420 + R() * R() * 1500, w = 14 + R() * 26; add(Math.sin(a) * r, -Math.cos(a) * r, 0, w, 6 + R() * R() * 26, 14 + R() * 20, R() * 3, R(), Math.floor(R() * 4)); }
  const g = mergeGeometries(parts)!;
  const m = new THREE.ShaderMaterial({
    uniforms: { ...SKY, ...pick('uSunCol', 'uAmb', 'uGnd', 'uCity', 'uNight', 'uTime') },
    vertexShader: `attribute vec3 aS; varying vec3 vS, vN, vW; varying vec2 vU; void main(){ vS = aS; vN = normal; vU = uv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: GLSL + `varying vec3 vS, vN, vW; varying vec2 vU; uniform vec3 uSunCol, uAmb, uGnd; uniform float uCity, uNight, uTime;
      void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float kd = vS.y, sd = vS.x;
        float pk = fract(sd * 7.31); vec3 wall = pk < .24 ? vec3(.58,.55,.50) : pk < .42 ? vec3(.44,.35,.25) : pk < .56 ? vec3(.30,.29,.28) : pk < .70 ? vec3(.36,.22,.15) : pk < .84 ? vec3(.10,.12,.14) : vec3(.62,.62,.62);
        bool glassy = kd > .5 && kd < 1.5 || pk > .70 && pk < .84; vec3 tint = mix(vec3(.62,.84,1.), vec3(.70,.95,.88), fract(sd * 23.)); tint = mix(tint, vec3(1.,.82,.60), step(.8, fract(sd * 11.7)));
        vec2 cs = kd < .5 ? vec2(3.2, 3.7) : kd < 1.5 ? vec2(1.7, 3.8) : kd < 2.5 ? vec2(7., 3.6) : vec2(2.4, 7.4); vec2 q = vU / cs, id = floor(q), f = fract(q); vec2 fw = fwidth(q);
        vec2 lo = glassy ? vec2(.05, .13) : kd < 1.5 ? vec2(.20, .26) : vec2(.07, .32); float win = smoothstep(lo.x - fw.x, lo.x + fw.x, f.x) * smoothstep(1. - lo.x + fw.x, 1. - lo.x - fw.x, f.x) * smoothstep(lo.y - fw.y, lo.y + fw.y, f.y) * smoothstep(.96 + fw.y, .96 - fw.y, f.y);
        float av = (1. - 2. * lo.x) * (.96 - lo.y), md = clamp(max(fw.x, fw.y) * 1.3 - .35, 0., 1.); win = mix(win, av, md);
        // the big parts of a front, which still show from far away: piers, plant floors, a crown, dark and light bays
        float bay = 6. + 7. * fract(sd * 13.7), bu = vU.x / bay, bw = fwidth(bu), pier = 1. - smoothstep(.09, .09 + bw, abs(fract(bu) - .5) * 2. < 1. ? min(fract(bu), 1. - fract(bu)) : 1.); pier = mix(pier, .18, clamp(bw * 1.4 - .3, 0., 1.)) * (glassy ? .45 : 1.);
        float pl = 38. + 30. * fract(sd * 29.), py = fract(vW.y / pl + .2), pw = fwidth(vW.y / pl), plant = smoothstep(.0, pw, py) * smoothstep(5.5 / pl + pw, 5.5 / pl, py) * step(30., vW.y);
        vec2 bl = vec2(floor(bu), floor(vW.y / (cs.y * 3.))); float tone = hash(bl + sd * 71.), dark = hash(vec2(floor(bu * .5), sd * 37.));
        win *= 1. - pier * .85; win = mix(win, .0, plant); wall *= (.86 + .22 * tone) * (1. - .16 * step(.6, dark)); wall = mix(wall, wall * .30, plant);
        wall *= .88 + .16 * vnoise(vec2(vU.x * .35, vW.y * .05) + sd * 40.);     // rain marks
        if (vS.z > .5 || kd > 3.5) win = 0.; if (vS.z > .5) wall = vec3(.26,.25,.24) * (.7 + .5 * hash(floor(vW.xz / 5.)));
        float nl = max(dot(N, uSunDir), 0.); vec3 sk = mix(uGnd, uAmb, N.y * .5 + .5);
        // neighbours throw their shadow on the lower floors
        vec2 sq = vec2(dot(vW.xz, vec2(uSunDir.z, -uSunDir.x)) / 34. + sd * 9., sd * 17.); float sh = mix(vnoise(sq), step(.5, hash(floor(sq * 1.3))), .45) * 95. - 12.; nl *= mix(.10, 1., smoothstep(sh - 3., sh + 3., vW.y));
        vec3 c = wall * (uSunCol * nl * .95 + sk * .85); c *= .42 + .58 * smoothstep(0., 70., vW.y);
        float h0 = hash(id + sd * 91.); float F = .06 + .75 * pow(1. - max(dot(N, V), 0.), 4.); vec3 R = reflect(-V, N); R.y = abs(R.y); float pane = hash(id + sd * 13.); vec3 rf = skyLod(normalize(R + (vec3(pane, hash(id + 3.), 0.) - .5) * .05 * (1. - md)), 2.5) * mix(.18, 1., smoothstep(-.05, .30, R.y + (vW.y - 60.) / 400.));
        vec3 gl = vec3(.035,.045,.055) * sk * 2. + rf * tint * (glassy ? max(F, .34) : max(F * .8, .14)) * (.72 + .5 * mix(pane, .5, md)); gl += uSunCol * pow(max(dot(reflect(-V, N), uSunDir), 0.), 220.) * 2.5;
        gl = mix(gl, wall * sk * 1.1 + vec3(.05), step(.80, fract(h0 * 7.)) * .55 * (1. - md) * (1. - uNight)); c = mix(c, gl, win);
        float h = h0, fl = hash(vec2(id.y, sd * 53.)), on = step(1. - mix(.20, .40, fract(sd * 5.7)), h) ; on = max(on, step(.965, fl) * .8); vec3 lc = mix(vec3(1., .66, .34), vec3(.92, .90, .85), step(.72, fract(h * 17.))); 
        c += lc * mix(on * (.25 + 1.1 * fract(h * 31.)), .15, md) * win * uCity * 1.5; c += vec3(1., .72, .42) * uCity * .05 * exp(-vW.y * .035);
        gl_FragColor = vec4(haze(c, vW, 1.02), 1.); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3));
  const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: pick('uTime', 'uNight'), vertexShader: `varying float vB; uniform float uTime; void main(){ vB = .3 + .7 * smoothstep(.2, .9, sin(uTime * 2.2 + position.x)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = 5.; }`, fragmentShader: `varying float vB; uniform float uNight; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1.4, .06, .03) * vB * uNight * smoothstep(.5, .1, d), 1.); }` })); pts.frustumCulled = false;
  const gr = new THREE.Group(); gr.add(mesh, pts); return gr;
}
