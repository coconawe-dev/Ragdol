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
await sleep(400);
await evalG(() => { const cv = document.getElementById('scene'); window.__ctxLog = []; cv.addEventListener('webglcontextlost', () => { const e = { ev: 'lost', t: +__ragdol.time.toFixed(2), f: __ragdol._frames, progs: __ragdol.renderer.info.programs?.length, tool: __ragdol.tool, scale: +__ragdol.renderScale.toFixed(2), dtl: __ragdol._dtLog.slice(-6), geo: __ragdol.renderer.info.memory.geometries, heap: performance.memory ? (performance.memory.usedJSHeapSize / 1e6 | 0) : -1 }; window.__ctxLog.push(e); console.log('CTXLOST ' + JSON.stringify(e)); }, true); cv.addEventListener('webglcontextrestored', () => { window.__ctxLog.push({ ev: 'restored', t: +__ragdol.time.toFixed(2) }); console.log('CTXRESTORED'); }, false); });
await evalG(() => { const g = __ragdol; for (const id of ['punch', 'hammer', 'bat', 'bomb', 'dynamite', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'railgun', 'blackhole', 'meteor', 'rocket', 'medkit']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.save.coins = 3000; g.ui.refreshAll(); });
// ── 4. 부상 상태 + 바디 스캔 패널 ──
console.log('\n── 부상 · 스캔 · 말풍선 ──');
{
  await lane();
  // 말풍선: 근접 타격
  await evalG(() => { window.__bubbleSeen = 0; const mo = new MutationObserver(() => { window.__bubbleSeen = Math.max(window.__bubbleSeen, document.querySelectorAll('#bubbles .bubble').length); }); mo.observe(document.getElementById('bubbles'), { childList: true }); });
  await selectTool('hammer'); await clickAt(CX, CY);
  await waitFor(() => window.__bubbleSeen > 0 || document.querySelectorAll('#bubbles .bubble').length > 0, 8000).catch(() => {});
  const bubbles = await evalG(() => ({ seen: window.__bubbleSeen, text: [...document.querySelectorAll('#bubbles .bubble')].map((b) => b.textContent), flee: __ragdol.sandbox.dummies[0].fleeAfterGetup === true }));
  check(bubbles.seen > 0 || bubbles.text.length > 0 || bubbles.flee, `더미 말풍선/도망 반응 표시 (${bubbles.text.join(' / ') || bubbles.seen + '개'}${bubbles.flee ? ' · fleeAfterGetup' : ''})`);
  await shot('20-say-bubble');
  // 스캔 패널 열기 (V키)
  await p.keyboard.press('KeyV'); await sleep(400);
  const scan = await evalG(() => ({ open: !document.getElementById('scan-panel').classList.contains('hidden'), items: document.querySelectorAll('#scan-list li').length, name: document.getElementById('scan-name').textContent, status: document.getElementById('scan-status').textContent }));
  check(scan.open && scan.items === 6, `🦴 V키 → 바디 스캔 패널 (부위 ${scan.items}곳, 대상 "${scan.name}")`);
  // 부위 상태 반영: 오른팔 골절 + 왼다리 골절
  await evalG(() => {
    const sb = __ragdol.sandbox; const dm = sb.dummies[0];
    const r = dm.rd.node('handR'); sb.applyHit(dm, { point: { x: r.x, y: r.y, z: r.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 32, impulse: 1, radius: 0.3, source: 'qa', noCrit: true, part: 'armR' });
    const l = dm.rd.node('kneeL'); sb.applyHit(dm, { point: { x: l.x, y: l.y, z: l.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 42, impulse: 1, radius: 0.3, source: 'qa', noCrit: true, part: 'legL' });
  });
  await waitFor(() => document.getElementById('sp-armR').getAttribute('class').includes('st-fractured'), 8000).catch(() => {});
  const scan2 = await evalG(() => ({ armR: document.getElementById('sp-armR').getAttribute('class'), legL: document.getElementById('sp-legL').getAttribute('class'), status: document.getElementById('scan-status').textContent, list: [...document.querySelectorAll('#scan-list li')].map((li) => li.textContent).join(',') }));
  check(scan2.armR.includes('st-fractured') && scan2.legL.includes('st-fractured'), `스캔 X-ray 색상 반영: 오른팔 골절·왼다리 골절 (${scan2.list})`);
  await shot('21-scan-panel');
  // 일어나서 절뚝이며 걷는지 (스캔 상태 텍스트)
  await evalG(() => { const dm = __ragdol.sandbox.dummies[0]; dm.grace = 99; });
  await waitGame(5.0);
  await sleep(400);
  const scan3 = await evalG(() => ({ status: document.getElementById('scan-status').textContent, st: __ragdol.sandbox.dummies[0].rd.state, ai: __ragdol.sandbox.dummies[0].ai.state }));
  check(/절뚝|기어|도망|산책|서 있음/.test(scan3.status) && scan3.st === 'kin', `부상 더미 회복 후 거동 표시: "${scan3.status}" (${scan3.ai})`);
  await shot('22-limp-walk');
  await p.keyboard.press('KeyV'); await sleep(150);
  check(await evalG(() => document.getElementById('scan-panel').classList.contains('hidden')), 'V키 → 스캔 패널 닫힘');
}

// ── 5. 파괴 가능 오브젝트 (상자 탑) ──
console.log('\n── 파괴 오브젝트 ──');
{
  await evalG(() => {
    const g = __ragdol; const sb = g.sandbox; const crate = sb.breakables.find((b) => b.type === 'crateTower');
    const pl = sb.player; pl.x = crate.x; pl.z = crate.z - 2.2; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = 0.3; g.cam.target.set(pl.x, 1.42, pl.z);
    // 상자 탑 근처의 더미(고정 시드의 광장 둘레 스폰 포함)는 멀리 치워 망치 스윙이 파괴물에만 맞게
    for (const d of sb.dummies) if (d.ai.x !== undefined && Math.hypot(d.ai.x - crate.x, d.ai.z - crate.z) < 14) { d.ai.x = -48; d.ai.z = 46; d.ai.state = 'idle'; d.ai.waitT = 999; d.rd.reset(-48, 46, 0, false); d.rd.setKinematic(); }
  });
  await waitFrames(6);
  await selectTool('hammer');
  for (let i = 0; i < 5; i++) {
    const alive = await evalG(() => __ragdol.sandbox.breakables.find((b) => b.type === 'crateTower').alive);
    if (!alive) break;
    await clickAt(CX, CY); await sleep(480);
  }
  await sleep(300);
  const br = await evalG(() => { const g = __ragdol; const b = g.sandbox.breakables.find((x) => x.type === 'crateTower'); const v = g.stageInfo.breakables.get(b.id); return { alive: b.alive, hp: b.hp, solid: v.solid.visible, rubble: v.rubble.visible, ev: (window.__evLog || []).filter((e) => e.startsWith('breakableBreak')).length }; });
  check(!br.alive && !br.solid && br.rubble && br.ev > 0, `🔨 망치로 나무 상자 탑 파괴 → 파편으로 변신 (hp ${br.hp}, 이벤트 ${br.ev})`);
  await shot('23-breakable-broken');
  // 메테오로 다른 파괴 오브젝트를 한 번에
  const before = await evalG(() => ({ alive: __ragdol.sandbox.breakables.filter((b) => b.alive).length, total: __ragdol.sandbox.breakables.length }));
  check(before.alive === before.total - 1 && before.total >= 30, `남은 파괴 오브젝트 ${before.alive}/${before.total} (하나 파괴됨)`);
}

// ── 6. 재해 이벤트 3종 ──
console.log('\n── 재해 이벤트 ──');
{
  // 리셋 후 공원 중앙 부근으로 이동해 재해 관람
  await p.click('#btn-reset'); await sleep(600);
  check(await evalG(() => __ragdol.sandbox.dummies.length === 28 && __ragdol.sandbox.aliveCount() === 28 && __ragdol.sandbox.breakables.every((b) => b.alive)), '🔄 리셋 → 더미 28마리·파괴 오브젝트 원상 복구');
  await evalG(() => { const g = __ragdol; const pl = g.sandbox.player; pl.x = 0; pl.z = 13; pl.vx = 0; pl.vz = 0; g.cam.yaw = 0; g.cam.pitch = 0.42; g.cam.zoomMul = 1.35; g.cam.target.set(pl.x, 1.42, pl.z); });
  await waitFrames(5);
  // 이벤트 메뉴 열기
  await p.click('#btn-event'); await sleep(250);
  check(await evalG(() => !document.getElementById('event-menu').classList.contains('hidden')), '⚡ 이벤트 메뉴 열림');
  await shot('24-event-menu');
  const ensureMenu = async () => { const open = await evalG(() => !document.getElementById('event-menu').classList.contains('hidden')); if (!open) { await p.click('#btn-event'); await sleep(220); } };
  const castEvent = async (ev) => { await ensureMenu(); await p.click(`#event-menu button[data-ev="${ev}"]`, { force: true }); await sleep(350); };
  const waitDiasterReady = async () => { await waitFor(() => __ragdol.sandbox.disasterLock <= 0 && __ragdol.sandbox.fields.length === 0 && __ragdol.sandbox.pendingMeteors.length === 0 && !__ragdol.sandbox._bh, 90000).catch(() => {}); };
  // 토네이도
  await castEvent('tornado');
  const t1 = await evalG(() => ({ fields: __ragdol.sandbox.fields.length, fx: !!__ragdol.tornado, closed: document.getElementById('event-menu').classList.contains('hidden') }));
  check(t1.fields === 1 && t1.fx && t1.closed, '🌪️ 토네이도 발동 + 회오리 비주얼 생성');
  // 쿨다운 중 연속 발동 거부
  await castEvent('meteor');
  const cd = await evalG(() => ({ pending: __ragdol.sandbox.pendingMeteors.length, lock: __ragdol.sandbox.disasterLock, menu: !document.getElementById('event-menu').classList.contains('hidden'), toast: document.getElementById('hint').textContent }));
  check(cd.pending === 0 && cd.lock > 0, `⏳ 재해 쿨다운 중 연속 발동 거부 ("${cd.toast}")`);
  if (cd.menu) { await p.click('#btn-event'); await sleep(150); }
  let maxY = 0;
  for (let i = 0; i < 16; i++) {
    await sleep(350);
    const y = await evalG(() => Math.max(...__ragdol.sandbox.dummies.map((d) => (d.alive ? d.rd.center().y : 0))));
    maxY = Math.max(maxY, y);
    if (i === 6) await shot('25-tornado');
  }
  check(maxY > 1.6, `🌪️ 토네이도에 더미가 빨려 올라감 (최고 ${maxY.toFixed(1)}m)`);
  await waitDiasterReady();
  // 운석 비
  await castEvent('meteor');
  const m2 = await evalG(() => ({ pending: __ragdol.sandbox.pendingMeteors.length, kills0: __ragdol.save.kills }));
  check(m2.pending > 0 && m2.pending <= 8, `☄️ 운석 비 발동 (예약 ${m2.pending}개)`);
  await sleep(900); await shot('26-meteor-rain');
  await sleep(1800); await shot('27-meteor-rain-2');
  await waitDiasterReady();
  await sleep(300);
  const m3 = await evalG(() => ({ kills: __ragdol.save.kills, hp: __ragdol.sandbox.dummies.reduce((a, d) => a + (d.alive ? d.hp : 0), 0) }));
  check(m3.hp < 2400 || m3.kills > m2.kills0, `☄️ 운석 비 피해 (남은 HP ${m3.hp.toFixed(0)}, 처치 ${m3.kills})`);
  // 초대형 블랙홀
  if (m3.kills >= 6) { await p.click('#btn-reset'); await sleep(500); }
  await castEvent('blackhole'); await sleep(600);
  await shot('28-giant-blackhole');
  const b1 = await evalG(() => ({ bh: !!__ragdol.blackhole, big: __ragdol.blackhole?.big, sb: !!__ragdol.sandbox._bh }));
  check(b1.bh && b1.big && b1.sb, '🕳️ 초대형 블랙홀 비주얼 + 흡입 시작');
  await waitFor(() => __ragdol.blackhole === null, 70000).catch(() => {});
  await sleep(250);
  await shot('29-giant-blackhole-burst');
  const b2 = await evalG(() => ({ bh: !!__ragdol.blackhole, kills: __ragdol.save.kills, ev: (window.__evLog || []).filter((e) => e.startsWith('blackholeBurst')).length }));
  check(!b2.bh && b2.ev > 0, `🕳️ 초대형 블랙홀 방출 폭발 (처치 누적 ${b2.kills})`);
  await waitDiasterReady();
}

// ── 7. 전체 부활 ──
console.log('\n── 전체 부활 ──');
{
  await p.click('#btn-reset'); await sleep(500);
  await evalG(() => {
    const sb = __ragdol.sandbox;
    for (const dm of sb.dummies.slice(0, 2)) {
      for (let i = 0; i < 30 && dm.alive; i++) { const c = dm.rd.node('chest'); sb.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 3, radius: 0.6, source: 'qa', noCrit: true, part: 'body' }); }
    }
  });
  await sleep(300);
  const dead = await evalG(() => __ragdol.sandbox.aliveCount());
  check(dead === 26, `더미 2마리 KO → 남은 더미 ${dead}/28`);
  await p.click('#btn-revive'); await sleep(600);
  const rev = await evalG(() => ({ alive: __ragdol.sandbox.aliveCount(), hp: __ragdol.sandbox.dummies.every((d) => d.alive && d.hp === d.maxHp), hud: document.getElementById('alive-val').textContent }));
  check(rev.alive === 28 && rev.hp && rev.hud === '28/28', `🩺 전체 부활 → ${rev.alive}/28 전원 만HP`);
  await shot('30-revive-all');
}

// ── 8. 상점 · 스킨 · 맵 전환 · 시점 전환 · 음소거 ──
console.log('\n── 상점 · 맵 · 시점 ──');
{
  await evalG(() => { const g = __ragdol; g.save.coins = 3000; g.ui.refreshAll(); });
  await p.click('#btn-shop'); await sleep(400);
  check(await evalG(() => window.__ui.sheetOpen), '상점 시트 열림');
  await shot('31-shop');
  await p.click('#sheet-body [data-act="weapon"][data-id="katana"]'); await sleep(300);
  check(await evalG(() => !document.getElementById('modal-back').classList.contains('hidden')), '카타나 구매 확인 모달');
  await p.click('#modal-ok'); await sleep(400);
  const pickerOpen = await evalG(() => !document.getElementById('slot-back').classList.contains('hidden'));
  check(pickerOpen, '🂱 4칸 꽉 참 → 슬롯 교체 모달 열림');
  await shot('31b-slot-picker');
  await p.click('#slot-list .slot-pick[data-slot="2"]'); await sleep(400);
  const st1 = await evalG(() => ({ un: __ragdol.save.unlocked.includes('katana'), coins: __ragdol.save.coins, tool: __ragdol.tool, eq: __ragdol.save.equipped.join(',') }));
  check(st1.un && st1.coins === 2680 && st1.tool === 'katana' && st1.eq === 'grab,punch,katana,bat', `카타나 해금·3번 칸 교체 장착 (코인 ${st1.coins}, [${st1.eq}])`);
  // 스킨: 골드
  await p.click('#sheet .tabs button[data-tab="skins"]'); await sleep(250);
  await p.click('#sheet-body [data-act="skin"][data-id="gold"]'); await sleep(250);
  await p.click('#modal-ok'); await sleep(600);
  const st2 = await evalG(() => ({ skin: __ragdol.save.skin, maxHp: __ragdol.sandbox.dummies[0].maxHp, n: __ragdol.sandbox.dummies.length }));
  check(st2.skin === 'gold' && st2.maxHp === 95 && st2.n === 28, `골드 더미 스킨 전환 (28마리 모두 HP ${st2.maxHp})`);
  await shot('32-gold-dummies');
  // 맵: 아레나 → 다시 공원
  await p.click('#sheet .tabs button[data-tab="stages"]'); await sleep(250);
  await shot('33-stages-tab');
  await p.click('#sheet-body [data-act="stage"][data-id="arena"]'); await sleep(1200);
  const st3 = await evalG(() => ({ stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, saved: __ragdol.save.stage }));
  check(st3.stage === 'arena' && st3.saved === 'arena' && st3.n === 14, `아레나 맵 전환 (더미 ${st3.n}마리)`);
  await shot('34-arena');
  await p.click('#stage-btn'); await sleep(400);
  await p.click('#sheet .tabs button[data-tab="stages"]').catch(() => {}); await sleep(150);
  await p.click('#sheet-body [data-act="stage"][data-id="park"]'); await sleep(1400);
  const st4 = await evalG(() => ({ stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, views: __ragdol.dummyViews.size }));
  check(st4.stage === 'park' && st4.n === 28 && st4.views === 28, '공원 맵 복귀 (더미 28마리)');
  await shot('35-park-return');
  // 시점 전환
  await p.click('#btn-view'); await sleep(500);
  const v1 = await evalG(() => ({ mode: __ragdol.viewMode, pv: __ragdol.playerView.root.visible, vm: __ragdol.viewModel.root.visible, hand: __ragdol.handTool.root.visible }));
  check(v1.mode === 'first' && !v1.pv && v1.vm && !v1.hand, '👁️ 1인칭 전환 (플레이어 숨김·뷰모델 표시)');
  await shot('36-first-person');
  await p.click('#btn-view'); await sleep(400);
  check(await evalG(() => __ragdol.viewMode === 'third' && __ragdol.playerView.root.visible), '👁️ 3인칭 복귀');
  // 음소거
  await p.click('#btn-mute'); await sleep(150);
  check(await evalG(() => __ragdol.save.mute === true && __ragdol.audio.muted === true), '🔇 음소거 ON');
  await p.click('#btn-mute'); await sleep(150);
  check(await evalG(() => __ragdol.save.mute === false), '🔊 음소거 OFF');
}

// ── 9. 최종 점검 ──
{
  const glst = await evalG(() => ({ lost: __ragdol.renderer.getContext().isContextLost(), frames: __ragdol._frames, calls: __ragdol.renderer.info.render.calls, tris: __ragdol.renderer.info.render.triangles, ctxLog: window.__ctxLog }));
  console.log('gl', JSON.stringify(glst), 'ctxLost', JSON.stringify(await evalG(() => window.__ctxLost || null)));
  console.log('INFO SwiftShader(소프트웨어 GL) 컨텍스트 손실/복구 횟수:', glst.ctxLog.length, JSON.stringify(glst.ctxLog.map((e) => e.ev + '@' + e.t)));
  check(!glst.lost, 'WebGL 컨텍스트 정상');
  const nan = await evalG(() => { let n = 0; for (const d of __ragdol.sandbox.dummies) for (const x of d.rd.nodes) if (!isFinite(x.x + x.y + x.z)) n++; const p = __ragdol.sandbox.player; if (!isFinite(p.x + p.z + p.y)) n++; return n; });
  check(nan === 0, '물리 노드·플레이어 NaN 0건');
  await shot('37-final');
  console.log('CONSOLE ERRORS:', errs.length);
  check(errs.length === 0, '콘솔/페이지 오류 0건');
}
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
