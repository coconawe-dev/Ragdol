// RAGDOL 더미·플레이어 외형 다각도 캡처 (내부 육안 검수용 — 사용자에게 전송하지 않음)
// 실행: qa/run.sh qa/dummy-shots.mjs   (OUT 환경변수로 저장 폴더 지정, 기본 /workspace/render-local/ragdol-dummy)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/render-local/ragdol-dummy';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const SKINS = (process.env.SKINS || 'crash,wood,gold,robot,hero').split(',');
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 900, height: 900 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push(e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 160)); } });
const sleep = (ms) => p.waitForTimeout(ms);
const evalG = (fn, arg) => p.evaluate(fn, arg);
const waitFrames = (n = 3) => evalG((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const shot = async (n) => { for (let i = 0; i < 4; i++) { try { await p.screenshot({ path: `${OUT}/${n}.png`, timeout: 15000 }); return; } catch { await sleep(500); } } };
await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 120000 });
await p.addStyleTag({ content: '#hud,#toolbar-wrap,#touch-controls,#cam-pad,#crosshair,#popups,#bubbles,#hint,#desk-hint,#vignette,#combo-badge,#ko-banner{display:none !important}' });

// 한 마리만 남기고 나머지는 멀리 보낸다 (더미는 (0,-14), yaw=0 → +Z 정면)
const isolate = async (skinId, hero) => {
  await evalG(({ skinId, hero }) => {
    const g = __ragdol, sb = g.sandbox;
    for (const id of ['wood', 'gold', 'robot']) if (!g.save.skinsUnlocked.includes(id)) g.save.skinsUnlocked.push(id);
    if (!hero) { g.save.skin = skinId; g.sandbox.setSkin(skinId); }
    for (let i = 0; i < sb.dummies.length; i++) {
      const dm = sb.dummies[i];
      if (i === 0) {
        dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.fleeT = 0; dm.ai.moveAmt = 0; dm.ai.facing = 0; dm.grace = 999;
        dm.ai.x = 0; dm.ai.z = -14;
        if (dm.rd.state !== 'kin') { dm.rd.reset(0, -14, 0, false); dm.rd.setKinematic(); }
      } else {
        dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = 30 + i * 2; dm.ai.z = 30; dm.ai.facing = 0;
        if (dm.rd.state !== 'kin') { dm.rd.reset(30 + i * 2, 30, 0, false); dm.rd.setKinematic(); }
      }
    }
    g.playerAnim = null; g.grab = null; g.stopBeam && g.stopBeam();
    g.viewModel.setTool(null); g.handTool.setTool(null);
  }, { skinId, hero });
  await sleep(240);
};
// 1인칭 카메라로 더미 다각도 (플레이어·뷰모델은 숨김)
const dummyView = async (name, px, pz, pitch) => {
  await evalG(({ px, pz, pitch }) => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    sb.dummies[0].ai.x = 0; sb.dummies[0].ai.z = -14; sb.dummies[0].ai.facing = 0;
    pl.x = px; pl.z = pz; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.speed = 0; pl.onGround = true;
    const dx = 0 - px, dz = -14 - pz;
    const yaw = Math.atan2(-dx, -dz);
    g.viewMode = 'first';
    g.cam.target.set(px, 1.42, pz); g.cam.yaw = yaw; g.cam.pitch = pitch; g.cam.zoomMul = 1;
    g.playerFacing = yaw + Math.PI;
    g.viewModel.setTool(null); g.handTool.setTool(null);
  }, { px, pz, pitch });
  await waitFrames(4);
  await shot(name);
};
for (const skin of SKINS) {
  if (skin === 'hero') {
    await isolate('crash', true);
    const heroView = async (name, camYaw, pitch, facing) => {
      await evalG(({ camYaw, pitch, facing }) => {
        const g = __ragdol, pl = g.sandbox.player;
        pl.x = 0; pl.z = 10; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.speed = 0; pl.onGround = true;
        g.viewMode = 'third'; g.baseDist = 2.2; g.cam.zoomMul = 1; g.cam.pitch = pitch; g.cam.yaw = camYaw;
        g.cam.target.set(0, 1.42, 10);
        g.playerFacing = facing;
        g.viewModel.setTool(null); g.handTool.setTool(null);
      }, { camYaw, pitch, facing });
      await waitFrames(6);
      await evalG((f) => { __ragdol.playerFacing = f; __ragdol.cam.target.set(0, 1.42, 10); __ragdol.cam.pitch = __ragdol.cam.pitch; }, facing);
      await waitFrames(2);
      await shot(name);
    };
    // camYaw 0 → 카메라가 +Z 쪽에서 -Z 를 봄 · facing 0 → +Z 를 봄 (정면)
    await heroView('hero-front', 0, 0.05, 0);
    await heroView('hero-side', Math.PI / 2, 0.05, 0);
    await heroView('hero-back', Math.PI, 0.05, 0);
    await heroView('hero-top', 0, 0.85, 0);
    continue;
  }
  await isolate(skin, false);
  await dummyView(`${skin}-front`, 0, -14 + 2.0, 0.16);
  await dummyView(`${skin}-side`, 2.0, -14, 0.16);
  await dummyView(`${skin}-back`, 0, -14 - 2.0, 0.16);
  await dummyView(`${skin}-top`, 0, -14 + 0.9, 1.0);
  await dummyView(`${skin}-closeup`, 0.55, -14 + 1.35, 0.2);
  await dummyView(`${skin}-head`, 0.3, -14 + 1.15, -0.22);
}
console.log('errors', errs.length);
await b.close();
process.exit(0);
