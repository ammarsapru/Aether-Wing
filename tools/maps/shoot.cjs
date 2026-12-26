const { chromium } = require('playwright');
const fs = require('fs');
const stage = process.argv[2] || 'kashmir', out = process.argv[3] || '/tmp/s', names = (process.argv[4] || '').split(',').filter(Boolean);
const src = fs.readFileSync('/home/claude/aether-wing/client/js/geodata.js', 'utf8'); const GEO = JSON.parse(src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@0\.160\.0\/(.*)/, (r) => { const m = r.request().url().match(/three@0\.160\.0\/(.*)$/); r.fulfill({ path: '/tmp/t3/node_modules/three/' + m[1], contentType: 'text/javascript' }); });
  await p.route(/fonts\.(googleapis|gstatic)/, r => r.fulfill({ body: '' }));
  await p.goto('http://localhost:8123/index.html?free', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
  const t0 = Date.now();
  await p.evaluate(([st, md]) => { const g = window.__game; g.save.stageSel = st; g.save.modeSel = md; g.save.current = 'thunder'; g.setQuality?.('medium'); g.startBattle(); }, [stage, process.env.MODE || 'sector']);
  await p.waitForFunction(() => window.__game.battle?.world, null, { timeout: 120000 });
  console.log('battle built in', Date.now() - t0, 'ms');
  await p.waitForTimeout(5000);
  await p.evaluate(() => { const b = window.__game.battle; b.paused = false; document.getElementById('help').style.display = 'none'; });
  const info = await p.evaluate(() => { const b = window.__game.battle; return { units: b.ground.units.map(u => u.type).join(' ') }; });
  console.log(JSON.stringify(info));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + '_play.png' });
  const G = GEO[stage];
  for (let [i, nm] of names.entries()) {
    let tx, tz;
    const wide = nm.endsWith('+'); if (wide) nm = nm.slice(0, -1);
    const close = (nm.startsWith('base') || nm === 'cbc') && nm.endsWith('c'); if (close) nm = nm.slice(0, -1);
    [tx, tz] = nm === 'base0' ? [0, -11200] : nm === 'base1' ? [0, 11200] : (nm === 'cb' || nm === 'cb') ? await p.evaluate(() => window.__game.battle.world.castleAt) : G.pts[nm];
    const dist = wide ? 5000 : close ? 420 : nm.startsWith('base') ? 1300 : 1100, alt = wide ? 1600 : close ? 260 : nm.startsWith('base') ? 700 : 300;
    await p.evaluate(([tx, tz, dist, alt]) => {
      const b = window.__game.battle, P = b.player, a = tz < -9000 ? 2.6 : tz > 9000 ? .5 : 2.3;
      const x = tx + Math.sin(a) * dist, z = tz + Math.cos(a) * dist, y = Math.max(b.world.height(x, z), b.world.height(tx, tz)) + alt;
      P.invuln = 1e9; P.hp = 1e9; P.pos.set(x, y, z);
      const yaw = Math.atan2(tx - x, tz - z), pit = Math.atan2(y - b.world.height(tx, tz), dist) * .8; b._freeze = { x, y, z, yaw, pit };
      P.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(60); P.speed = 60;
    }, [tx, tz, dist, alt]);
    for (let k = 0; k < 6; k++) { await p.waitForTimeout(250); await p.evaluate(() => { const b = window.__game.battle, P = b.player, f = b._freeze; P.pos.set(f.x, f.y, f.z); const sy = Math.sin(f.yaw / 2), cy = Math.cos(f.yaw / 2), sp = Math.sin(f.pit / 2), cp = Math.cos(f.pit / 2); P.q.set(cy * sp, sy * cp, -sy * sp, cy * cp); P.vel.set(Math.sin(f.yaw), 0, Math.cos(f.yaw)).multiplyScalar(60); }); }
    await p.screenshot({ path: `${out}_${names[i].replace('+','W')}.png` });
  }
  console.log(errs.slice(0, 10).join('\n'));
  await b.close();
})();
