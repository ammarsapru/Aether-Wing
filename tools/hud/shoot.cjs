// Screenshot aircraft HUDs in the running game (headless Chromium, three@0.160.0 from a local folder).
//   npx http-server client -p 8123 &   THREE=/path/to/three node tools/hud/shoot.cjs outDir [id,id,...] [WxH]
// Poses the player in a banked climb with a target ahead, so every symbol is in use. Prints page errors.
const { chromium } = require('playwright'), path = require('path');
const [out, ids = '', size = '1280x760'] = process.argv.slice(2), [w, h] = size.split('x').map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: w, height: h } }), errs = new Set(); let cur = '';
  p.on('pageerror', e => errs.add(cur + ': ' + e.message));
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\//, r => r.fulfill({ path: path.join(process.env.THREE, r.request().url().match(/three@0\.160\.0\/(.*)$/)[1]), contentType: 'text/javascript' }));
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.fulfill({ body: '' }));
  await p.goto('http://localhost:8123/index.html?free'); await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await p.evaluate(() => { const g = window.__game; g.save.current = 'lance'; g.save.modeSel = 'sector'; g.setQuality?.('low'); g.startBattle(); });
  await p.waitForFunction(() => window.__game.battle?.player?.mesh, null, { timeout: 120000 }); await p.waitForTimeout(3000);
  await p.evaluate(() => { const B = __game.battle; document.querySelectorAll('#help,#menuBtn,#mapBtn').forEach(e => e.style.display = 'none'); B.state = 'live'; B.introT = 0; B.paused = true; });
  const all = ids ? ids.split(',') : await p.evaluate(async () => (await import(performance.getEntriesByType('resource').find(e => /\/data\.js/.test(e.name)).name)).AIRCRAFT.map(a => a.id));
  for (cur of all) {
    await p.evaluate(id => {
      const B = __game.battle, P = B.player, V = P.pos.constructor, Q = P.q.constructor;
      B.reequip(P, { ac: id, load: null });
      P.alive = true; P.hp = P.stats.hp * .8; P.boost = .7; P.stalled = false; B.popups = []; B.medalPops = []; B.toastMsg = null;
      P.pos.set(0, 1650, 0); const e = (ax, d) => new Q().setFromAxisAngle(new V(...ax), d * Math.PI / 180);
      P.q.copy(e([0, 1, 0], -35)).multiply(e([1, 0, 0], -7)).multiply(e([0, 0, 1], 25)); // heading 035, 7 up, 25 right
      P.speed = P.stats.speed * .75; const vq = e([0, 1, 0], -35).multiply(e([1, 0, 0], -3)); P.vel.set(0, 0, 1).applyQuaternion(vq).multiplyScalar(P.speed); P.gLoad = 3.4; P.aoa = 7 * Math.PI / 180; P._gmx = 6.1; B._hudAcc = 5;
      const t = B.planes.find(q => q.team !== P.team); for (const q of B.planes) if (q !== P) { q.alive = q === t; } t.pos.set(0, 1650, 0).add(new V(-.62, .16, .78).normalize().multiplyScalar(900)); t.mesh.position.copy(t.pos); P.target = t; B.aimYaw = null;
      B._camInit = false; B.camYaw = null; for (let i = 0; i < 90; i++) B.updateCamera(1 / 30);
      B._hudSp = P.speed - .08; P.mesh.position.copy(P.pos); P.mesh.quaternion.copy(P.q);
    }, cur);
    await p.waitForTimeout(500); await p.screenshot({ path: path.join(out, cur + '.png') });
  }
  console.log(errs.size ? [...errs].join('\n') : 'no page errors'); await b.close();
})();
