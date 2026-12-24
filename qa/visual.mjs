// RAGDOL 비주얼 QA — 지정한 도구/장면을 짧게 실행하고 스크린샷 저장 (SHOTS=melee|boom|beam|special)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-vis';
fs.mkdirSync(OUT, { recursive: true });
const SET = process.env.SHOTS || 'melee';
const SHADOW = process.env.SHADOW === '1' ? '' : '?noshadow=1';
const W = +(process.env.VW || 960), H = +(process.env.VH || 640);
const URL = process.env.URL || `http://127.0.0.1:8877/index.html${SHADOW}`;
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push(e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon/.test(t)) { errs.push(t); console.log('CONSOLE', t.slice(0, 200)); } } });
const sleep = (ms) => p.waitForTimeout(ms);
const shot = async (n) => { await p.screenshot({ path: `${OUT}/${n}.png` }); const l = await p.evaluate(() => window.__ctxLost || null); console.log('shot', n, l ? 'CTX_LOST' : 'ok'); };
const ev = (fn, arg) => p.evaluate(fn, arg);
const waitStand = () => p.waitForFunction(() => __ragdol.sandbox.ragdoll.state === 'stand', null, { timeout: 40000 }).catch(() => {});
const nodeXY = (name = 'chest') => ev((name) => { const g = __ragdol; const n = g.sandbox.ragdoll.node(name); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: s.x, y: s.y }; }, name);
const select = async (id) => { await p.click(`.tool[data-id="${id}"]`, { force: true }); await sleep(120); };
const click = async (x, y, hold = 40) => { await p.mouse.move(x, y); await p.mouse.down(); await sleep(hold); await p.mouse.up(); };
const prep = async (id, holder = 250) => {
  await ev(() => { __ragdol.resetDummy(); __ragdol.stopBeam(); });
  await waitStand(); await sleep(300);
  await select(id);
  if (holder) await ev((h) => { const g = __ragdol; const c = g.canvas.getBoundingClientRect(); const R = g.canvas; void h; }, holder);
};

await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 60000 });
await ev(() => { const g = __ragdol; for (const id of ['punch', 'hammer', 'bat', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'blackhole', 'meteor', 'rocket', 'dynamite', 'bomb']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.save.coins = 9999; g.ui.refreshAll(); g.audio.ensure(); });
await sleep(500);
console.log('booted, frames', await ev(() => __ragdol._frames));

if (SET === 'melee') {
  for (const id of ['punch', 'hammer', 'bat', 'gun', 'shuriken']) {
    await prep(id);
    const c = await nodeXY('chest');
    await click(c.x, c.y);
    await sleep(id === 'hammer' ? 200 : 150);
    await shot(`melee-${id}-a`);
    await sleep(id === 'hammer' ? 130 : 90);
    await shot(`melee-${id}-b`);
    await sleep(400);
  }
} else if (SET === 'boom') {
  // 폭탄
  await prep('bomb'); let c = await nodeXY('chest'); await click(c.x, c.y);
  await sleep(500); await shot('boom-bomb-fly');
  await sleep(700); await shot('boom-bomb-exp1');
  await sleep(220); await shot('boom-bomb-exp2');
  await sleep(900);
  // 다이너마이트 2개 연쇄
  await prep('dynamite'); let c1 = await nodeXY('chest'); await click(c1.x, c1.y);
  await sleep(300); let c2 = await nodeXY('pelvis'); await click(c2.x, c2.y);
  await sleep(500); await shot('boom-dyn-fuse');
  await sleep(1400); await shot('boom-dyn-exp1');
  await sleep(250); await shot('boom-dyn-exp2');
  await sleep(1200);
  // 로켓
  await prep('rocket'); c = await nodeXY('chest'); await click(c.x, c.y);
  await sleep(260); await shot('boom-rocket-fly');
  await sleep(600); await shot('boom-rocket-exp1');
  await sleep(250); await shot('boom-rocket-exp2');
  await sleep(1000);
  // 운석
  await prep('meteor'); c = await nodeXY('chest'); await click(c.x, c.y);
  await sleep(500); await shot('boom-meteor-fall');
  await sleep(600); await shot('boom-meteor-impact1');
  await sleep(260); await shot('boom-meteor-impact2');
  await sleep(300); await shot('boom-meteor-impact3');
} else if (SET === 'beam') {
  // 전기
  await prep('taser'); let c = await nodeXY('chest');
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await sleep(700); await shot('beam-taser'); await sleep(200); await shot('beam-taser2'); await p.mouse.up(); await sleep(300);
  // 냉동
  await prep('freeze');
  let c3 = await nodeXY('chest');
  await p.mouse.move(c3.x, c3.y); await p.mouse.down();
  await sleep(900); await shot('beam-freeze-mid');
  for (let i = 0; i < 40; i++) { await sleep(200); const fz = await ev(() => __ragdol.sandbox.dummy.frozen); if (fz) break; const cc = await nodeXY('chest'); await p.mouse.move(cc.x, cc.y); }
  await sleep(300); await shot('beam-freeze-frozen'); await p.mouse.up(); await sleep(250);
  await select('punch'); let c4 = await nodeXY('chest'); await click(c4.x, c4.y);
  await sleep(260); await shot('beam-shatter1'); await sleep(220); await shot('beam-shatter2'); await sleep(700);
  // 화염
  await prep('flame'); c = await nodeXY('chest');
  await p.mouse.move(c.x, c.y); await p.mouse.down(); await sleep(800); await shot('beam-flame'); await sleep(700); await shot('beam-flame2'); await p.mouse.up();
  await sleep(600); await shot('beam-burning');
} else if (SET === 'special') {
  // 블랙홀
  await prep('blackhole'); let c = await nodeXY('chest'); await click(c.x, c.y);
  await sleep(900); await shot('special-blackhole1');
  await sleep(900); await shot('special-blackhole2');
  await sleep(1200); await shot('special-blackhole-burst');
  await sleep(1200);
  // KO 배너까지: 망치 연타
  await prep('hammer');
  let killed = false;
  for (let i = 0; i < 10; i++) {
    const cc = await nodeXY('chest');
    await click(cc.x, cc.y); await sleep(420);
    const alive = await ev(() => __ragdol.sandbox.dummy.alive);
    if (!alive) { killed = true; break; }
  }
  await sleep(220); await shot('special-ko1'); await sleep(350); await shot('special-ko2');
  await sleep(1500); await shot('special-respawn');
  await sleep(1400); await shot('special-respawn2');
}
console.log('errors', errs.length, 'lost', JSON.stringify(await ev(() => window.__ctxLost || null)), 'time', await ev(() => +__ragdol.time.toFixed(1)));
await b.close();
