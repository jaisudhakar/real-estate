import * as THREE from 'three';
import { U, GLSL, SKY, pick, tex, A } from './shared';
import { gltf } from './arrival';
import plans from '../data/plans.json';

/* name: colour, roughness, metalness, picture, metres per picture, emission */
const M: Record<string, [string, number, number, string?, number?]> = {
  marble: ['#ffffff', .16, 0, 'marble'], herringbone: ['#ffffff', .30, 0, 'herringbone'], walnut: ['#ffffff', .34, 0, 'walnut'], deck: ['#ffffff', .5, 0, 'deck'], onyx_green: ['#ffffff', .12, 0, 'onyx_green'], onyx_amber: ['#ffffff', .3, 0, 'onyx_amber'], travertine: ['#ffffff', .55, 0, 'travertine'],
  boucle: ['#ffffff', .95, 0, 'boucle'], rug: ['#ffffff', .98, 0, 'rug'], art_sienna: ['#ffffff', .7, 0, 'art_sienna'], art_green: ['#ffffff', .6, 0, 'art_green'],
  plaster: ['#e6ddd0', .8, 0], ceiling: ['#efe9e0', .9, 0], white: ['#ece7de', .5, 0], linen: ['#ebe5da', .9, 0], throw: ['#b0703f', .95, 0], taupe: ['#6f5f50', .95, 0], curtain: ['#ddd5c8', .95, 0], sienna: ['#a8431b', .95, 0], emerald: ['#0d4a38', .85, 0], cognac: ['#8a4522', .4, 0], blackleather: ['#191614', .4, 0],
  bronze: ['#6d472c', .32, 1], brass: ['#c79a55', .22, 1], frame: ['#2a1d15', .4, .7], black: ['#0c0b0b', .08, 0], dark: ['#1c1815', .5, 0], ceramic: ['#efebe3', .15, 0], clay: ['#b9ab98', .8, 0], mirror: ['#f2f2f2', .03, 1], steel: ['#c9c9c9', .2, 1], concrete: ['#c9beb0', .7, 0], pooltile: ['#4fb3b0', .2, 0], water: ['#2f9c9c', .05, 0], led: ['#000000', 1, 0], glow: ['#000000', 1, 0], fire: ['#000000', 1, 0],
};
const EMIT: Record<string, [string, number]> = { onyx_amber: ['#ffffff', 1.5], led: ['#ffe9cf', 6], glow: ['#ffcf95', 5], fire: ['#ff7a22', 11], water: ['#1fb5b0', .55], pooltile: ['#1fb5b0', .8] };
const LIFT = new THREE.Vector2(plans.lift[0], -plans.lift[1]);
const shared: Record<string, Promise<THREE.Texture>> = {};     // both plans use the same marble and wood
export class Floor {
  group = new THREE.Group(); ready = false; reveal = { value: 0 }; private mats: THREE.Material[] = [];
  async load(id: string) {
    const [g, lm, sk] = await Promise.all([gltf.loadAsync(`${A}floors/${id}.glb`), tex(`floors/${id}_lamps.webp`, { flip: false }), tex(`floors/${id}_sky.webp`, { flip: false })]);
    const pics: Record<string, THREE.Texture> = {}; await Promise.all(Object.entries(M).filter(e => e[1][3]).map(async ([k, v]) => { pics[k] = await (shared[k] ??= tex(`tex/${v[3]}.webp`, { srgb: true, repeat: true, aniso: 4 })); }));
    g.scene.traverse((o: any) => {
      if (!o.isMesh) return; const src = o.material as THREE.MeshStandardMaterial, n = src.name.replace(/^S_/, ''), d = src.name.startsWith('S_') ? M[n] : null; let m: THREE.MeshStandardMaterial;
      if (d) { m = new THREE.MeshStandardMaterial({ color: d[0], roughness: d[1], metalness: d[2], map: pics[n] ?? null, side: ['curtain', 'glow', 'fire', 'rug', 'marble', 'herringbone', 'travertine'].includes(n) ? THREE.DoubleSide : THREE.FrontSide }); if (EMIT[n]) { m.emissive.set(EMIT[n][0]); m.emissiveIntensity = EMIT[n][1]; if (pics[n]) m.emissiveMap = pics[n]; } if (n === 'water') { m.transparent = true; m.opacity = .72; } }
      else { m = new THREE.MeshStandardMaterial({ map: src.map, color: src.color, roughness: Math.max(.3, src.roughness), metalness: src.metalness, side: THREE.DoubleSide, normalMap: src.normalMap }); if (/glass/i.test(n)) { m.transparent = true; m.opacity = .25; m.color.set('#ffffff'); } else if (src.alphaTest || src.transparent) m.alphaTest = .5; }
      m.envMapIntensity = d && (d[2] > .5 || d[1] < .35) ? .8 : .25; m.customProgramCacheKey = () => 'floor'; const geo = o.geometry as THREE.BufferGeometry; const w = geo.getAttribute('_wave') ?? geo.getAttribute('_WAVE'); if (w) geo.setAttribute('aW', w); if (geo.getAttribute('uv1')) geo.setAttribute('aLM', geo.getAttribute('uv1'));
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, { uRev: this.reveal, tLm: { value: lm }, tSk: { value: sk } }, pick('uLamp', 'uAmb', 'uTime'));
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aW; attribute vec2 aLM; uniform float uRev; varying vec2 vLM; varying float vGo; varying float vD;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vLM = aLM; float kd = aW.z; vec2 c0 = kd < .5 ? transformed.xz : aW.xy; float dl = distance(c0, vec2(${LIFT.x.toFixed(2)}, ${LIFT.y.toFixed(2)})) / 25.; float tt = clamp((uRev * 1.62 - dl * .72 - (kd < .5 ? 0. : kd < 1.5 ? .10 : .26)) / .42, 0., 1.); vGo = tt; vD = kd;
            if (kd > .5 && kd < 1.5) { float e = 1. - pow(1. - tt, 3.); transformed.y *= e; } else if (kd > 1.5) { float e = 1. - pow(1. - tt, 3.); transformed.y += (1. - e) * 3.2; transformed.xz = mix(c0, transformed.xz, .55 + .45 * e); }`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vLM; varying float vGo, vD; uniform sampler2D tLm, tSk; uniform float uLamp; uniform vec3 uAmb; vec3 dec2(vec3 v){ v = pow(v, vec3(2.2)); return v / (1.004 - min(v, .97)); }`)
          .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n if (vGo <= .001) discard; if (vD > 1.5 && vGo < .55 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5) > vGo * 1.9) discard;`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uLamp;')
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse = BRDF_Lambert(diffuseColor.rgb) * (dec2(texture2D(tLm, vLM).rgb) * vec3(.84, 1., 1.22) * uLamp * 1.6 + dec2(texture2D(tSk, vLM).rgb) * uAmb * 1.55) * PI; float occ = clamp(dot(dec2(texture2D(tSk, vLM).rgb), vec3(.5)), 0., 1.); reflectedLight.indirectSpecular *= .25 + .75 * occ;`);
      }; o.material = m; o.castShadow = !d || !['curtain', 'led', 'glow', 'fire', 'water'].includes(n); o.receiveShadow = true; o.frustumCulled = false; this.mats.push(m);
    });
    this.group.add(g.scene); this.group.visible = false;
  }
}
