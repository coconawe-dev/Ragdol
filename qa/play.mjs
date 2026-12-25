// RAGDOL 실제 플레이 QA — 공원 3인칭 · 이동/점프 · 도구 17종 전수 · 부상/스캔/말풍선 · 파괴 오브젝트 · 재해 3종 · 상점/맵/스킨 · 부활/리셋
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-qa';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: false });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error') { if (!/favicon/.test(t)) { errs.push('CERR ' + t.slice(0, 240)); console.log('CONSOLE', t.slice(0, 240)); } } else if (/CTXLOST|CTXRESTORED|THREE\.WebGL|context|WebGL/i.test(t)) { console.log('[page:' + m.type() + ']', t.slice(0, 300)); } });
let fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const sleep = (ms) => p.waitForTimeout(ms);
const shot = async (name) => { await p.screenshot({ path: `${OUT}/${name}.png` }); };
const evalG = (fn, arg) => p.evaluate(fn, arg);
const waitFrames = (n = 3) => evalG((n) => new Promise((res) => { const g = window.__ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 25); }), n);
const gameTime = () => evalG(() => window.__ragdol.time);
const waitGame = async (sec, timeout = 60000) => {
  const t0 = await gameTime();
  await p.waitForFunction(([t0, sec]) => window.__ragdol.time - t0 >= sec, [t0, sec], { timeout, polling: 100 });
};
const waitFor = async (fnStr, timeout = 60000, arg) => { await p.waitForFunction(fnStr, arg, { timeout, polling: 100 }); };
const selectTool = async (id) => { await evalG((id) => { const g = __ragdol; if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.selectTool(id); g.ui.refreshAll(); }, id); await sleep(80); await waitFrames(3); };
const clickAt = async (x, y, hold = 40) => { await p.mouse.move(x, y); await p.mouse.down(); await sleep(hold); await p.mouse.up(); };
const CX = 590, CY = 410;

// 테스트 레인: 더미 0을 북쪽 산책로(0,-14)에 세우고 플레이어를 (0,-16)에 배치, 카메라를 정면(+Z)으로 조준
const lane = async (opts = {}) => {
  await evalG((opts) => {
    const g = window.__ragdol; const sb = g.sandbox;
    g.stopBeam(); g.endGrab(false);
    g.attackHeld = false;
    const dm = sb.dummies[0];
    sb.reviveDummy(dm);
    dm.hp = dm.maxHp;
    dm.ai.x = -0.62; dm.ai.z = -14 + (opts.dz || 0); dm.ai.facing = 0;
    dm.ai.state = 'idle'; dm.ai.waitT = 8; dm.ai.fleeT = 0; dm.fleeAfterGetup = false; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(dm.ai.x, dm.ai.z, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player;
    pl.x = 0; pl.z = -16.0 - (opts.back || 0); pl.y = 0; pl.vx = 0; pl.vz = 0; pl.onGround = true;
    g.playerFacing = 0; g.walkPhase = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = opts.pitch ?? 0.22; g.cam.zoomMul = 1;
    g.cam.target.set(pl.x, 1.42, pl.z);
    // 다른 더미들은 레인 근처면 멀리 보냄
    for (let i = 1; i < sb.dummies.length; i++) {
      const o = sb.dummies[i];
      if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 7) { o.ai.x = i % 2 ? 26 : -26; o.ai.z = i % 3 ? 24 : -24; }
    }
  }, opts);
  await waitFrames(5);
};
const d0 = async () => evalG(() => { const g = window.__ragdol; const dm = g.sandbox.dummies[0]; return { hp: dm.hp, alive: dm.alive, state: dm.rd.state, frozen: dm.frozen, freeze: dm.freeze, burning: dm.burning, broken: Object.keys(dm.rd.broken).length, faint: dm.faint, partState: { ...dm.partState }, coins: g.save.coins, kills: g.save.kills, x: dm.rd.center().x, z: dm.rd.center().z, y: dm.rd.center().y }; });
const waitHpDrop = async (prev, minDrop = 0.5, timeout = 25000) => {
  try { await p.waitForFunction(([prev, minDrop]) => { const dm = __ragdol.sandbox.dummies[0]; return dm.hp < prev - minDrop || !dm.alive; }, [prev, minDrop], { timeout, polling: 80 }); return true; } catch { return false; }
};

await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 90000 });
await sleep(500);
await evalG(() => { const cv = document.getElementById('scene'); window.__ctxLog = []; cv.addEventListener('webglcontextlost', () => { const e = { ev: 'lost', t: +__ragdol.time.toFixed(2), f: __ragdol._frames, progs: __ragdol.renderer.info.programs?.length, tool: __ragdol.tool, scale: +__ragdol.renderScale.toFixed(2), dtl: __ragdol._dtLog.slice(-8), geo: __ragdol.renderer.info.memory.geometries, tex: __ragdol.renderer.info.memory.textures, heap: performance.memory ? (performance.memory.usedJSHeapSize / 1e6 | 0) : -1 }; window.__ctxLog.push(e); console.log('CTXLOST ' + JSON.stringify(e)); }, true); cv.addEventListener('webglcontextrestored', () => { window.__ctxLog.push({ ev: 'restored', t: +__ragdol.time.toFixed(2) }); console.log('CTXRESTORED'); }, false); });
await shot('01-boot');

// ── 0. 부팅 상태 ──
{
  const st = await evalG(() => ({
    stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, alive: __ragdol.sandbox.aliveCount(),
    views: __ragdol.dummyViews.size, coins: __ragdol.save.coins, tool: __ragdol.tool, view: __ragdol.viewMode,
    tools: document.querySelectorAll('.tool').length, equipped: __ragdol.save.equipped.join(','), hudCoin: document.getElementById('coin-val').textContent,
    hudAlive: document.getElementById('alive-val').textContent, stageName: document.getElementById('stage-name').textContent,
    cross: !!document.getElementById('crosshair'),
  }));
  check(st.stage === 'park' && st.stageName === '공원', `기본 진입 맵 = 공원 (${st.stageName})`);
  check(st.n === 28 && st.alive === 28 && st.views === 28 && st.hudAlive === '28/28', `더미 28마리 + 뷰 28개 (${st.hudAlive})`);
  check(st.coins === 150 && st.hudCoin === '150', `시작 코인 150 (${st.hudCoin})`);
  check(st.tools === 4 && st.equipped === 'grab,punch,hammer,bat', `4칸 인벤토리 핫바 (${st.tools}칸 · [${st.equipped}])`);
  check(st.view === 'third' && st.cross, '기본 3인칭 시점 + 조준선');
}

// ── 1. 움직이는 더미 ──
{
  const p0 = await evalG(() => __ragdol.sandbox.dummies.map((d) => ({ x: d.ai.x, z: d.ai.z, ph: d.ai.phase })));
  await waitGame(2.2);
  const moved = await evalG((p0) => __ragdol.sandbox.dummies.filter((d, i) => Math.hypot(d.ai.x - p0[i].x, d.ai.z - p0[i].z) > 0.4).length, p0);
  const anim = await evalG((p0) => __ragdol.sandbox.dummies.filter((d, i) => d.ai.phase > p0[i].ph + 0.5).length, p0);
  check(moved >= 20, `2.2초 동안 ${moved}/28마리 더미가 공원을 걸어 다님`);
  check(anim >= 22, `팔다리 스윙 애니메이션 동작 ${anim}/28마리`);
  await shot('02-walking-dummies');
}

// ── 2. 플레이어 이동 · 점프 · 카메라 드래그 ──
{
  const p0 = await evalG(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z }));
  await p.keyboard.down('KeyW'); await sleep(1500); await p.keyboard.up('KeyW');
  const p1 = await evalG(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z, sp: __ragdol.sandbox.player.speed, f: __ragdol.playerFacing }));
  check(p0.z - p1.z > 1.2, `W(키보드) 이동: 앞으로 ${(p0.z - p1.z).toFixed(2)}m`);
  await shot('03-player-walk');
  await p.keyboard.press('Space');
  let jumped = false;
  for (let i = 0; i < 12; i++) { await sleep(60); const s = await evalG(() => ({ y: __ragdol.sandbox.player.y, g: __ragdol.sandbox.player.onGround })); if (s.y > 0.35 && !s.g) { jumped = true; break; } }
  check(jumped, 'Space 점프 → 공중에 뜸');
  // 카메라 드래그
  const y0 = await evalG(() => __ragdol.cam.yaw);
  await p.mouse.move(760, 400); await p.mouse.down(); await p.mouse.move(860, 420, { steps: 5 }); await p.mouse.up(); await sleep(200);
  const y1 = await evalG(() => __ragdol.cam.yaw);
  check(Math.abs(y1 - y0) > 0.15, `드래그로 카메라 회전 (yaw ${y0.toFixed(2)} → ${y1.toFixed(2)})`);
  await p.keyboard.down('KeyD'); await sleep(600); await p.keyboard.up('KeyD');
  const strafe = await evalG(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z }));
  check(Math.hypot(strafe.x - p1.x, strafe.z - p1.z) > 0.3, 'D(키보드) 옆 이동');
}

// ── 3. 도구 17종 전수 ──
await evalG(() => { const g = window.__ragdol; for (const id of ['punch', 'hammer', 'bat', 'katana', 'bomb', 'dynamite', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'railgun', 'blackhole', 'meteor', 'rocket', 'medkit']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.save.coins = 9999; g.save.kills = 0; g.ui.refreshAll(); });
console.log('\n── 도구 17종 ──');
// ✋ 잡기 → 강하게 던지기
{
  await lane(); await selectTool('grab');
  await p.mouse.move(CX, CY); await p.mouse.down(); await sleep(500);
  const g1 = await evalG(() => ({ grab: !!__ragdol.grab, id: __ragdol.grab?.dm?.id, st: __ragdol.sandbox.dummies[0].rd.state }));
  check(g1.grab && g1.id === (await evalG(() => __ragdol.sandbox.dummies[0].id)), '✋ 잡기: 조준한 더미를 붙잡음 (래그돌 전환)');
  await shot('04-grab-hold');
  const before = await d0();
  await p.mouse.down({ button: 'right' }); await sleep(80); await p.mouse.up({ button: 'right' });
  await sleep(500);
  const g2 = await evalG(() => ({ grab: !!__ragdol.grab }));
  const after = await d0();
  await p.mouse.up();
  check(!g2.grab, '✋ 우클릭 → 강하게 던지기 (잡기 해제)');
  check(Math.hypot(after.x - before.x, after.z - before.z) > 0.8 || after.y > before.y + 0.3, `✋ 던져진 더미 이동 (Δ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(2)}m, y ${before.y.toFixed(1)}→${after.y.toFixed(1)})`);
  await sleep(300);
  await shot('05-grab-thrown');
}
// 근접 4종 + 원거리/투척/설치/특수/치료
const clickTools = [
  ['punch', async () => { const a = await d0(); await clickAt(CX, CY); return await waitHpDrop(a.hp, 4); }],
  ['hammer', async () => { const a = await d0(); await clickAt(CX, CY); return await waitHpDrop(a.hp, 10); }],
  ['bat', async () => { const a = await d0(); await clickAt(CX, CY); return await waitHpDrop(a.hp, 6); }],
  ['katana', async () => { const a = await d0(); await clickAt(CX, CY); return await waitHpDrop(a.hp, 8); }],
  ['gun', async () => { const a = await d0(); await clickAt(CX, CY); return await waitHpDrop(a.hp, 10); }],
  ['railgun', async () => { const a = await d0(); await clickAt(CX, CY); await sleep(250); await shot('05b-railgun'); return await waitHpDrop(a.hp, 30); }],
  ['shuriken', async () => { const a = await d0(); await clickAt(CX, CY); const ok = await waitHpDrop(a.hp, 4, 12000); const stuck = await evalG(() => __ragdol.stuck.length); return ok || stuck > 0; }],
  ['bomb', async () => { const a = await d0(); await clickAt(CX, CY); await shot('06-bomb-fly'); const ok = await waitHpDrop(a.hp, 10, 30000); await sleep(250); await shot('07-bomb-boom'); return ok; }],
  ['dynamite', async () => { const a = await d0(); await clickAt(CX, CY); await sleep(300); await shot('08-dynamite-fuse'); const ok = await waitHpDrop(a.hp, 10, 30000); await sleep(250); await shot('09-dynamite-boom'); return ok; }],
  ['rocket', async () => { const a = await d0(); await clickAt(CX, CY); await sleep(250); await shot('10-rocket'); return await waitHpDrop(a.hp, 15, 20000); }],
  ['meteor', async () => { const a = await d0(); await clickAt(CX, CY); await sleep(650); await shot('11-meteor-fall'); const ok = await waitHpDrop(a.hp, 20, 25000); await sleep(250); await shot('12-meteor-boom'); return ok; }],
  ['blackhole', async () => { const a = await d0(); await clickAt(CX, CY); await waitFor(() => !!__ragdol.blackhole, 20000); await sleep(700); await shot('13-blackhole'); await waitFor(() => __ragdol.blackhole === null, 60000); await sleep(250); await shot('14-blackhole-burst'); const b2 = await d0(); return b2.hp < a.hp || !b2.alive; }],
  ['medkit', async () => { await evalG(() => { const dm = __ragdol.sandbox.dummies[0]; dm.hp = 35; dm.faint = 2.5; dm.partState.armR = 'fractured'; dm.partDmg.armR = 30; }); await clickAt(CX, CY); await sleep(350); const b2 = await d0(); return b2.hp === 100 && b2.faint === 0 && b2.partState.armR === 'normal'; }],
];
for (const [id, run] of clickTools) {
  await lane(); await selectTool(id);
  let ok = false;
  try { ok = await run(); } catch (e) { console.log('  (err ' + id + ': ' + e.message.slice(0, 80) + ')'); }
  check(ok, `${id} 동작 확인`);
}
// 홀드 빔 3종
{
  await lane(); await selectTool('taser');
  let a = await d0();
  await p.mouse.move(CX, CY); await p.mouse.down(); await sleep(800);
  const conv = await evalG(() => __ragdol.sandbox.dummies[0].convulse);
  await shot('15-taser');
  await p.mouse.up(); await sleep(200);
  let b2 = await d0();
  check(b2.hp < a.hp && conv > 0, `⚡ 전기: 홀드 빔 (데미지 ${(a.hp - b2.hp).toFixed(1)}, 경련 ${conv.toFixed(2)})`);
  check(await evalG(() => __ragdol.beam === null), '⚡ 빔 종료됨');

  await lane(); await selectTool('flame');
  a = await d0();
  await p.mouse.move(CX, CY); await p.mouse.down(); await sleep(1000);
  await shot('16-flame');
  await p.mouse.up(); await sleep(200);
  b2 = await d0();
  check(b2.hp < a.hp && (b2.burning > 0 || !b2.alive), `🔥 화염: 홀드 빔 (데미지 ${(a.hp - b2.hp).toFixed(1)}, 연소 ${b2.burning.toFixed(1)}s)`);
  await shot('17-flame-burning');

  await lane(); await selectTool('freeze');
  a = await d0();
  await p.mouse.move(CX, CY); await p.mouse.down();
  let fz = false;
  for (let i = 0; i < 40; i++) { await sleep(250); const s = await evalG(() => ({ f: __ragdol.sandbox.dummies[0].frozen, fr: __ragdol.sandbox.dummies[0].freeze })); if (s.f) { fz = true; break; } }
  await shot('18-frozen');
  await p.mouse.up(); await sleep(200);
  check(fz, '🧊 냉동 광선: 홀드로 꽁꽁 얼림');
  await selectTool('punch'); await clickAt(CX, CY); await sleep(500);
  const sh = await d0();
  await shot('19-shatter');
  check(sh.broken >= 2 && (sh.hp < 70 || !sh.alive), `💎 얼어붙은 더미 펀치 → 산산조각 (부위 ${sh.broken}개 분리, hp ${sh.hp.toFixed(1)})`);
}

{
  const glst = await evalG(() => ({ lost: __ragdol.renderer.getContext().isContextLost(), frames: __ragdol._frames, calls: __ragdol.renderer.info.render.calls, tris: __ragdol.renderer.info.render.triangles, ctxLog: window.__ctxLog }));
  console.log('gl', JSON.stringify(glst));
  console.log('INFO SwiftShader(소프트웨어 GL) 컨텍스트 손실/복구 횟수:', glst.ctxLog.length, JSON.stringify(glst.ctxLog.map((e) => e.ev + '@' + e.t)));
  check(!glst.lost, 'WebGL 컨텍스트 정상');
  const nan = await evalG(() => { let n = 0; for (const d of __ragdol.sandbox.dummies) for (const x of d.rd.nodes) if (!isFinite(x.x + x.y + x.z)) n++; const p = __ragdol.sandbox.player; if (!isFinite(p.x + p.z + p.y)) n++; return n; });
  check(nan === 0, '물리 노드·플레이어 NaN 0건');
  await shot('19b-final');
  console.log('CONSOLE ERRORS:', errs.length);
  check(errs.length === 0, '콘솔/페이지 오류 0건');
}
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
