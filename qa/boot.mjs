// RAGDOL 부팅 스모크 QA — 공원 부팅 후 상태·렌더 통계·스크린샷 확인
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-qa';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: false });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push('CERR ' + m.text().slice(0, 300)); console.log('CONSOLE', m.text().slice(0, 300)); } });
await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
await p.waitForTimeout(4000);
const st = await p.evaluate(() => {
  const g = window.__ragdol;
  if (!g) return { err: window.__ragdolError || 'no game' };
  return {
    frames: g._frames, tool: g.tool, stage: g.sandbox.stage.id, skin: g.sandbox.skin.id,
    dummies: g.sandbox.dummies.length, alive: g.sandbox.aliveCount(), views: g.dummyViews.size,
    player: { x: +g.sandbox.player.x.toFixed(2), z: +g.sandbox.player.z.toFixed(2) },
    coins: g.sandbox.save.coins, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
    gl: g.renderer.getContext().isContextLost(), loading: document.getElementById('loading').className,
    viewMode: g.viewMode,
  };
});
console.log('STATE', JSON.stringify(st), 'errs', errs.length);
const shot = await p.screenshot({ path: `${OUT}/boot.png` });
console.log('shot', shot.length);
await b.close();
process.exit(errs.length === 0 ? 0 : 1);
