// The ready-made pictures of the light version, taken from the 3D itself.
// npm run build && npm run preview, then:  node tools/pictures.cjs http://localhost:4173 [shape:time ...]
// Needs Playwright. Writes public/assets/light/*.webp and src/data/light.json (where the rooms and floors sit in each picture).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [, , url, ...want] = process.argv, OUT = path.join(__dirname, '../public/assets/light'), MAP = path.join(__dirname, '../src/data/light.json');
const TIMES = [15.5, 17.67, 19.75, 21.67], SHAPE = { w: [1600, 900], h: [720, 1480] };
const VIEWS = ['tower', 'floor_A', 'floor_B', 'floor_P', ...[0, 1, 2, 3, 4].map(i => `residence_${i}`), ...[0, 1, 2, 3].map(i => `penthouse_${i}`), 'spot_0', 'spot_1', 'spot_2'];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const job of want.length ? want : Object.keys(SHAPE).flatMap(s => TIMES.map((_, i) => `${s}:${i}`))) {
    const [shape, ti] = job.split(':'), [width, height] = SHAPE[shape];
    const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' }); p.setDefaultTimeout(180000);
    await p.goto(`${url}/?still&debug&q=2&3d`); await p.waitForFunction(() => window.app && app.stage.complete, null, { polling: 300 });
    await p.evaluate(async t => { app.set({ time: t }); for (let i = 0; i < 12; i++) app.stage.step(1.2); app.stage.env(true); }, TIMES[ti]);
    for (const v of VIEWS) {
      const [data, map] = await p.evaluate(async v => {
        const { stage: S, go, get } = app, [k, n] = v.split('_'), wait = ms => new Promise(r => setTimeout(r, ms));
        if (k === 'tower') go.tower(); else if (k === 'floor') go.floor({ A: '9A', B: '9B', P: 'PH 20' }[n]); else if (k === 'spot') go.arrival(+n); else { go.floor(k === 'penthouse' ? 'PH 20' : '9B'); go.room(+n); }
        for (let i = 0; i < 7; i++) { S.step(1.2); await wait(30); }
        if (get().view === 'room') { const id = ['', '_s', '_hd']; void id; for (let i = 0; i < 9; i++) { await wait(350); S.step(1.2); } }
        S.step(.03); const data = S.el.toDataURL('image/webp', .84);
        const at = q => { const e = S.project(q); return [+(e.x / innerWidth).toFixed(4), +(e.y / innerHeight).toFixed(4)]; };
        let map = null;
        if (k === 'tower') { map = {}; for (const id of ['A', 'B']) { const m = S.towers[id].pick, V = S.rig.cam.position.constructor; m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox, M = m.matrixWorld.clone(); map[id] = []; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); M.premultiply(m.matrixWorld); const c = []; for (let j = 0; j < 8; j++) c.push(at(new V(j & 1 ? bb.max.x : bb.min.x, j & 2 ? bb.max.y : bb.min.y, j & 4 ? bb.max.z : bb.min.z).applyMatrix4(M))); const x = c.map(q => q[0]), y = c.map(q => q[1]); map[id].push([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]); } } }
        if (k === 'floor') map = [...document.querySelectorAll('.dots button')].map(d => { const [, x, y] = d.style.transform.match(/translate\(([-\d.]+)px, ?([-\d.]+)px/); return [+(x / innerWidth).toFixed(4), +(y / innerHeight).toFixed(4)]; });
        return [data, map];
      }, v);
      fs.writeFileSync(path.join(OUT, `${v}_${shape}${ti}.webp`), Buffer.from(data.split(',')[1], 'base64'));
      if (map && ti === '1') { const j = fs.existsSync(MAP) ? JSON.parse(fs.readFileSync(MAP)) : {}; (j[shape] ??= {})[v] = map; fs.writeFileSync(MAP, JSON.stringify(j)); }
    }
    console.log(job, 'done'); await b.close();
  }
})();
