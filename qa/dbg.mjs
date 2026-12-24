import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const p = await (await b.newContext({ viewport: { width: 960, height: 640 } })).newPage();
await p.goto('http://127.0.0.1:8877/index.html?noshadow=1', { waitUntil: 'load' });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 60000 });
await p.evaluate(() => { const g = __ragdol; g.save.unlocked.push('bat', 'hammer'); g.ui.refreshAll(); g.audio.ensure(); });
for (const tool of ['bat', 'hammer']) {
  await p.evaluate(() => __ragdol.resetDummy());
  await p.waitForFunction(() => __ragdol.sandbox.ragdoll.state === 'stand', null, { timeout: 30000 }).catch(() => {});
  await p.click(`.tool[data-id="${tool}"]`); await p.waitForTimeout(150);
  const c = await p.evaluate(() => { const g = __ragdol; const n = g.sandbox.ragdoll.node('chest'); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: s.x, y: s.y }; });
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up();
  await p.waitForTimeout(tool === 'hammer' ? 150 : 120);
  await p.screenshot({ path: `/workspace/render-local/ragdol-vis/arc_${tool}_${Date.now() % 10000}.png` });
  await p.waitForTimeout(300);
}
await b.close();
