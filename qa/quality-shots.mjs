// RAGDOL v8 화질·표지판·신규 무기 내부 스크린샷 (지우 님께 첨부하지 않음)
// 실행: PREFIX=after bash qa/run.sh qa/quality-shots.mjs   (ONLY=공원,표지판 처럼 일부만 찍기도 가능)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const PREFIX = process.env.PREFIX || 'shot';
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const SHOTS = (process.env.SHOTS || '').split(',').filter(Boolean);
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-quality';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noreload=1';
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 25); }), n);
const shot = async (name, group) => {
  if (ONLY.length && !ONLY.includes(group)) return;
  if (SHOTS.length && !SHOTS.includes(name)) return;
  try { await waitFrames(4); await p.screenshot({ path: `${OUT}/${PREFIX}-${name}.png`, timeout: 25000 }); console.log('shot', name); } catch (e) { console.log('  (스크린샷 실패: ' + name + ')'); }
};
// 플레이어를 (px,pz)에 두고 (tx,ty,tz)를 바라보게 카메라/시점 설정
// 1인칭으로 표지판을 정면으로 바라본다 (플레이어 모델에 가리지 않게)
const lookSign = (px, pz, tx, ty, tz) => p.evaluate((a) => {
  const g = __ragdol, pl = g.sandbox.player;
  if (g.viewMode !== 'first') g.toggleView();
  pl.x = a.px; pl.z = a.pz; pl.y = 0; pl.vx = 0; pl.vz = 0;
  // 시야를 가리지 않도록 근처 더미는 잠시 멀리 비켜 세운다
  for (const d of g.sandbox.dummies) { if (Math.hypot(d.ai.x - a.px, d.ai.z - a.pz) < 7) { d.ai.x = a.px + 30; d.ai.z = a.pz + 30; d.ai.state = 'idle'; d.ai.waitT = 6; } }
  const dx = a.tx - a.px, dz = a.tz - a.pz, hd = Math.hypot(dx, dz) || 1;
  g.cam.yaw = Math.atan2(-dx, -dz); g.cam.pitch = -Math.atan2(a.ty - 1.62, hd); g.cam.zoomMul = 1; g.cam.target.set(a.px, 1.42, a.pz);
  g.playerFacing = g.camFaceYaw();
}, { px, pz, tx, ty, tz });
const lookThird = () => p.evaluate(() => { const g = __ragdol; if (g.viewMode !== 'third') g.toggleView(); });
const look = (px, pz, tx, ty, tz, pitch, zoom) => p.evaluate((a) => {
  const g = __ragdol, pl = g.sandbox.player;
  pl.x = a.px; pl.z = a.pz; pl.y = 0; pl.vx = 0; pl.vz = 0;
  const dx = a.tx - a.px, dz = a.tz - a.pz;
  g.cam.yaw = Math.atan2(-dx, -dz); g.cam.pitch = a.pitch; g.cam.zoomMul = a.zoom; g.cam.target.set(a.px, 1.42, a.pz);
  g.playerFacing = g.camFaceYaw();
}, { px, pz, tx, ty, tz, pitch, zoom });

const t0 = Date.now();
await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 4, null, { timeout: 240000 });
console.log('boot ms', Date.now() - t0);
await p.waitForTimeout(500);

const info = await p.evaluate(() => {
  const g = __ragdol, r = g.renderer;
  return { dpr: r.getPixelRatio(), size: [r.domElement.width, r.domElement.height], aniso: r.capabilities.getMaxAnisotropy(), shadow: r.shadowMap.enabled, shadowSize: g.sun.shadow.mapSize.toArray(), env: !!g.scene.environment, envInt: g.scene.environmentIntensity, exposure: r.toneMappingExposure, rim: g.rim.intensity, frames: g._frames };
});
console.log('INFO', JSON.stringify(info));

// 1. 공원 전경
await look(0, 16, 0, 1.42, -30, 0.42, 2.0);
await shot('park-overview', '공원');
// 2. 산책로·잔디 저각
await look(-5.5, 18, -9, 1.3, 6, 0.24, 1.25);
await shot('park-path', '공원');
// 3. 공원 안내판(파괴 가능 표지판) 근접
await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const b = sb.breakables.find((x) => x.type === 'sign'); window.__signB = b ? { x: b.x, z: b.z, yaw: b.yaw } : null; });
const sbSign = await p.evaluate(() => window.__signB);
if (sbSign) { await lookSign(sbSign.x + Math.sin(sbSign.yaw) * 3.0, sbSign.z + Math.cos(sbSign.yaw) * 3.0, sbSign.x, 1.5, sbSign.z); await shot('park-sign', '표지판'); }
// 4. 공원 입구 아치
await lookSign(0, -88.5, 0, 4.4, -96.6);
await shot('park-arch', '표지판');

// 5. 위험지대 표지판 (용암·사자)
const hz = await p.evaluate(() => __ragdol.sandbox.hazards.map((h) => ({ ...h })));
for (const [i, h] of hz.entries()) {
  const ang = Math.atan2(h.z, h.x);
  if (h.type === 'lion') {
    const sx = h.x + Math.cos(ang) * (h.hw + 1.6), sz = h.z + Math.sin(ang) * (h.hd + 1.6);
    await lookSign(sx - Math.cos(ang) * 3.0, sz - Math.sin(ang) * 3.0, sx, 1.62, sz);
    await shot('sign-lion', '표지판');
  } else if (h.type === 'lava' || h.type === 'acid') {
    const sx = h.x + Math.cos(ang) * (h.r + 1.4), sz = h.z + Math.sin(ang) * (h.r + 1.4);
    await lookSign(sx - Math.cos(ang) * 3.0, sz - Math.sin(ang) * 3.0, sx, 1.62, sz);
    await shot('sign-' + h.type, '표지판');
  } else if (h.type === 'ice') {
    const sx = h.x + Math.cos(ang) * (h.r + 1.4), sz = h.z + Math.sin(ang) * (h.r + 1.4);
    await lookSign(sx - Math.cos(ang) * 3.0, sz - Math.sin(ang) * 3.0, sx, 1.62, sz);
    await shot('sign-ice', '표지판');
  }
  void i;
}

// 6. 도시 거리
await lookThird(); await look(104, 0, 150, 1.42, 0, 0.12, 1.3);
await shot('city-street', '도시');
// 7. 도시 방향 표지판 (공원→도시 입구)
await lookSign(98.0, 6.9, 100.9, 2.45, 7.6);
await shot('city-road-sign1', '표지판');
// 8. 도시 횡단보도 표지판
await lookSign(102.3, 8.8, 102.3, 2.2, 5.9);
await shot('city-cross-sign', '표지판');
// 9. 도시 가로명판
await lookSign(113.4, 11.4, 116.9, 2.72, 9.45);
await shot('city-street-sign', '표지판');

// 10. 쥬라기 공원 아치
await lookSign(-96.5, 1.5, -102.5, 6.3, 0);
await shot('jurassic-arch', '표지판');
// 11. 우리 게이트 이름판
const gate = await p.evaluate(() => { const g = __ragdol.stageInfo.layout; const gt = g.gates[0]; return { x: gt.x, z: gt.z, outX: gt.outX }; });
await lookSign(gate.x + gate.outX * 5.0, gate.z, gate.x, 3.36, gate.z);
await shot('jurassic-gate', '표지판');
await lookThird();
// 12. D-렉스
await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const dn = sb.dinos.find((d) => d.speciesId === 'drex'); const pl = sb.player; pl.x = dn.x + 6.5; pl.z = dn.z + 0.5; pl.vx = 0; pl.vz = 0; g.cam.yaw = Math.PI / 2; g.cam.pitch = 0.08; g.cam.zoomMul = 1.35; g.cam.target.set(dn.x, 2.4, dn.z); });
await shot('jurassic-drex', '공룡');
// 13. 티라노 이름표
await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const dn = sb.dinos.find((d) => d.speciesId === 'trex'); const pl = sb.player; pl.x = dn.x + 7.5; pl.z = dn.z + 0.5; pl.vx = 0; pl.vz = 0; g.cam.yaw = Math.PI / 2; g.cam.pitch = -0.06; g.cam.zoomMul = 1.1; g.cam.target.set(dn.x, 5.2, dn.z); });
await shot('trex-nameplate', '공룡');

// 14. 1인칭 신규 무기 뷰모델 (전기톱·미니건·광선검·플라즈마) + 기존 저격총
await p.evaluate(() => {
  const g = __ragdol;
  g.save.unlocked = [...new Set([...g.save.unlocked, 'sniper', 'chainsaw', 'minigun', 'lightsaber', 'plasma', 'axe', 'mace'])];
  if (g.viewMode !== 'first') g.toggleView();
});
for (const id of ['sniper', 'chainsaw', 'minigun', 'lightsaber', 'plasma', 'axe']) {
  await p.evaluate((id) => { const g = __ragdol; g.save.equipped[0] = id; g._applySlot(0); const pl = g.sandbox.player; pl.x = 0; pl.z = 16; pl.vx = 0; pl.vz = 0; g.cam.yaw = 0; g.cam.pitch = 0.16; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, 16); }, id);
  await shot('wm-' + id, '무기');
}
// 15. 3인칭 손 무기(미니건) + 전기톱 발사 순간
await p.evaluate(() => { const g = __ragdol; if (g.viewMode === 'first') g.toggleView(); g.save.equipped[0] = 'minigun'; g._applySlot(0); const pl = g.sandbox.player; pl.x = 0; pl.z = 16; g.cam.yaw = 0; g.cam.pitch = 0.2; g.cam.zoomMul = 1.2; g.cam.target.set(0, 1.42, 16); });
await shot('tp-minigun', '무기');

console.log('errs', errs.length, 'done', Date.now() - t0, 'ms');
await b.close();
process.exit(0);
