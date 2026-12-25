// RAGDOL 비주얼 투어 — 공원·플레이어·더미·무기 VFX·재해·스캔·스킨·맵 4곳을 스크린샷으로 점검 (내부 검수용)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-visual';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
let fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push(e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 160)); } });
const sleep = (ms) => p.waitForTimeout(ms);
const shot = async (n, tries = 5) => { for (let i = 0; i < tries; i++) { try { await p.screenshot({ path: `${OUT}/${n}.png`, timeout: 12000 }); return true; } catch (e) { await p.waitForTimeout(600); } } console.log('  (스크린샷 실패: ' + n + ')'); return false; };
const evalG = (fn, arg) => p.evaluate(fn, arg);
const waitFrames = (n = 3) => evalG((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 25); }), n);
await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 120000 });
await evalG(() => { const g = __ragdol; for (const id of ['punch', 'hammer', 'bat', 'katana', 'bomb', 'dynamite', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'railgun', 'blackhole', 'meteor', 'rocket', 'medkit']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.ui.refreshAll(); });

// 1. 공원 전경 (높게 내려다보기)
await evalG(() => { const g = __ragdol, pl = g.sandbox.player; pl.x = 0; pl.z = 12; g.cam.yaw = 0; g.cam.pitch = 0.62; g.cam.zoomMul = 1.9; g.cam.target.set(0, 1.42, 12); });
await waitFrames(6);
await shot('v01-park-overview');

const lane = async (opts = {}) => {
  await evalG((opts) => {
    const g = __ragdol, sb = g.sandbox; g.attackHeld = false; g.stopBeam(); g.endGrab(false);
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = dm.maxHp; dm.ai.x = -0.62; dm.ai.z = -14 + (opts.dz || 0); dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.fleeAfterGetup = false; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; g.playerFacing = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = opts.pitch ?? 0.16; g.cam.zoomMul = opts.zoom ?? 1.15; g.cam.target.set(0, 1.42, -16);
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 7) { o.ai.x = i % 2 ? 26 : -26; o.ai.z = i % 3 ? 24 : -24; } }
  }, opts);
  await waitFrames(5);
};
// 2. 더미 & 플레이어 클로즈업 (산책하는 더미)
await lane({ zoom: 1.5, pitch: 0.12 });
await shot('v02-player-and-dummy');
// 3. 망치 휘두르기 → 래그돌 날아가기
await evalG(() => { const g = __ragdol; if (!g.save.unlocked.includes('hammer')) g.save.unlocked.push('hammer'); g.selectTool('hammer'); g.ui.refreshAll(); }); await waitFrames(3);
await p.mouse.move(640, 360); await p.mouse.down(); await sleep(60);
await shot('v03-hammer-swing');
await p.mouse.up(); await sleep(260);
await shot('v04-hammer-hit');
await sleep(450);
await shot('v05-ragdoll-flying');
// 4. 화염
await lane(); await evalG(() => { const g = __ragdol; g.selectTool('flame'); g.ui.refreshAll(); }); await waitFrames(3);
await p.mouse.move(640, 360); await p.mouse.down(); await sleep(900);
await shot('v06-flame');
await p.mouse.up(); await sleep(250);
// 5. 냉동 → 얼음
await lane(); await evalG(() => { const g = __ragdol; g.selectTool('freeze'); g.ui.refreshAll(); }); await waitFrames(3);
await p.mouse.move(640, 360); await p.mouse.down();
for (let i = 0; i < 40; i++) { await sleep(250); if (await evalG(() => __ragdol.sandbox.dummies[0].frozen)) break; }
await shot('v07-frozen');
await p.mouse.up(); await sleep(150);
await evalG(() => { const g = __ragdol; g.selectTool('bat'); g.ui.refreshAll(); }); await waitFrames(3);
await p.mouse.move(640, 360); await p.mouse.down(); await sleep(50); await p.mouse.up(); await sleep(280);
await shot('v08-shatter');
await sleep(400);
// 6. 스캔 패널 (부상 더미)
await evalG(() => {
  const sb = __ragdol.sandbox, dm = sb.dummies[1];
  sb.reviveDummy(dm); const c = dm.rd.center();
  for (const [part, node, dmg] of [['armR', 'handR', 34], ['legL', 'kneeL', 42], ['legR', 'kneeR', 20]]) { const n = dm.rd.node(node); sb.applyHit(dm, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: dmg, impulse: 1, radius: 0.3, source: 'qa', noCrit: true, part }); }
  void c;
});
await sleep(1200);
await p.keyboard.press('KeyV'); await sleep(500);
await shot('v09-scan-panel');
await p.keyboard.press('KeyV'); await sleep(100);
// 7. 재해: 토네이도 · 운석 비 · 초대형 블랙홀
await evalG(() => { const g = __ragdol; g.resetPark(); const pl = g.sandbox.player; pl.x = 0; pl.z = 13; g.cam.yaw = 0; g.cam.pitch = 0.36; g.cam.zoomMul = 1.5; g.cam.target.set(0, 1.42, 13); });
await waitFrames(6);
await p.click('#btn-event'); await sleep(200);
await shot('v10-event-menu');
await p.click('#event-menu button[data-ev="tornado"]'); await sleep(2600);
await shot('v11-tornado');
await sleep(1800);
await shot('v12-tornado-2');
await p.waitForFunction(() => __ragdol.sandbox.fields.length === 0 && __ragdol.sandbox.disasterLock <= 0, null, { timeout: 60000 }).catch(() => {});
await p.click('#btn-event'); await sleep(220); await p.click('#event-menu button[data-ev="meteor"]');
await sleep(1700); await shot('v13-meteor-rain');
await sleep(900); await shot('v14-meteor-rain-2');
await p.waitForFunction(() => __ragdol.sandbox.pendingMeteors.length === 0 && __ragdol.sandbox.disasterLock <= 0, null, { timeout: 60000 }).catch(() => {});
await p.click('#btn-reset'); await sleep(500);
await evalG(() => { const g = __ragdol; const pl = g.sandbox.player; pl.x = 0; pl.z = 13; g.cam.yaw = 0; g.cam.pitch = 0.34; g.cam.zoomMul = 1.6; g.cam.target.set(0, 1.42, 13); });
await waitFrames(5);
await p.click('#btn-event'); await sleep(220); await p.click('#event-menu button[data-ev="blackhole"]');
await sleep(2200); await shot('v15-giant-blackhole');
await p.waitForFunction(() => __ragdol.blackhole === null, null, { timeout: 60000 }).catch(() => {});
await sleep(200); await shot('v16-giant-blackhole-burst');
await p.waitForFunction(() => __ragdol.sandbox.disasterLock <= 0, null, { timeout: 30000 }).catch(() => {});
// 8. 스킨(골드) & 맵 3곳
await p.click('#btn-reset'); await sleep(400);
await evalG(() => { const g = __ragdol; g.save.coins = 99999; if (!g.save.skinsUnlocked.includes('gold')) g.save.skinsUnlocked.push('gold'); g.equipSkin('gold'); });
await sleep(900); await shot('v17-gold-dummies');
await evalG(() => { const g = __ragdol; g.save.skinsUnlocked.push('robot'); g.equipSkin('robot'); });
await sleep(900); await shot('v18-robot-dummies');
for (const sid of ['arena', 'lab', 'space']) {
  await evalG((sid) => { const g = __ragdol; g.equipSkin('crash'); g.switchStage(sid); g.cam.zoomMul = 1.35; g.cam.pitch = 0.34; }, sid);
  await sleep(1400);
  const st = await evalG(() => ({ id: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, alive: __ragdol.sandbox.aliveCount(), views: __ragdol.dummyViews.size }));
  check(st.id === sid && st.views === st.n && st.alive >= 1, `맵 ${sid}: 더미 ${st.alive}/${st.n} 정상 렌더`);
  await shot(`v19-stage-${sid}`);
}
await evalG(() => __ragdol.switchStage('park')); await sleep(1200);
check(errs.length === 0, `오류 0건 (${errs.length})`);
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
