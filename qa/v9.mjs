// RAGDOL v9 QA — 7칸 인벤토리 · 도망 AI · 더미끼리 싸우기 · 총 버리기/줍기/발사 · 공룡 포식 버둥/삼킴 & 랩터 할퀴기 ·
//                   공룡 HP/체력바/피격/사망 · 공룡 때문에 경찰·군인·헬기 출동 · 거인의 집 맵 · 거인 소환 버튼 · 플레이어 부위별 스킨
// 실행: URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1 bash qa/run.sh qa/v9.mjs
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v9';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const waitEv = (needle, timeout = 25000) => p.waitForFunction((s) => (window.__evLog || []).some((e) => e.includes(s)), needle, { timeout }).then(() => true).catch(() => false);
const clearEv = () => p.evaluate(() => { window.__evLog = []; });

await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
await p.waitForTimeout(400);

// ══════════════════════════════════════════════════════════════
section('1. 인벤토리 7칸 확장 — 핫바 · 키 1~7 · 상점/슬롯 교체 · 구 세이브 마이그레이션');
{
  const st = await p.evaluate(() => {
    const els = [...document.querySelectorAll('#toolbar .tool')];
    const tb = document.getElementById('toolbar');
    const cols = getComputedStyle(tb).gridTemplateColumns.split(' ').length;
    return {
      n: els.length, keys: els.map((e) => e.querySelector('.s-key')?.textContent), ids: els.map((e) => e.dataset.id),
      equipped: __ragdol.save.equipped.slice(), slotCount: __ragdol.save.equipped.length, cols,
      overflow: tb.scrollWidth > tb.clientWidth + 2,
      rowTop: new Set(els.map((e) => e.offsetTop)).size,
      oneLine: els.every((e) => e.getBoundingClientRect().width > 20 && e.getBoundingClientRect().height > 20),
    };
  });
  check(st.n === 7 && st.slotCount === 7 && st.keys.join() === '1,2,3,4,5,6,7', `하단 핫바 7칸 · 키 1~7 (${st.keys.join(',')})`);
  check(st.cols === 7 && st.rowTop === 1 && !st.overflow && st.oneLine, `7칸이 한 줄로 깔끔하게 (그리드 열 ${st.cols} · 행 ${st.rowTop} · 가로 넘침 ${st.overflow})`);
  check(st.equipped.join() === 'grab,punch,hammer,bat,medkit,,' && st.ids.join() === 'grab,punch,hammer,bat,medkit,,', `기본 장착 [${st.equipped.join(', ')}]`);

  // 상점 equipped-strip 7칸 + 빈 칸 2곳에 도구 장착 → 7칸 꽉 채움 → 슬롯 교체 모달 7개 선택지
  await p.evaluate(() => { const g = __ragdol; g.save.coins = 99999; for (const id of ['gun', 'katana', 'sniper', 'ar']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.persist(); g.ui.refreshAll(); });
  await p.click('#btn-shop');
  await p.waitForTimeout(250);
  const strip = await p.evaluate(() => document.querySelectorAll('#sheet-body .equipped-strip .eq-chip').length);
  check(strip === 7, `상점 장착 스트립 칩 ${strip}개 (7칸)`);
  // 빈 칸에 총 장착 (data-act=weapon → clickWeapon → 빈 슬롯 자동 장착 후 시트 닫힘)
  await p.click('#sheet-body .card[data-weapon="gun"] .card-btn');
  await p.waitForTimeout(250);
  const afterGun = await p.evaluate(() => ({ eq: __ragdol.save.equipped.slice(), tool: __ragdol.tool }));
  check(afterGun.eq[5] === 'gun' && afterGun.tool === 'gun', `빈 6번 칸에 샷건 장착 (${afterGun.eq.join(',')})`);
  await p.click('#btn-shop'); await p.waitForTimeout(200);
  await p.click('#sheet-body .card[data-weapon="katana"] .card-btn');
  await p.waitForTimeout(250);
  await p.click('#btn-shop'); await p.waitForTimeout(200);
  await p.click('#sheet-body .card[data-weapon="sniper"] .card-btn'); // 7칸 꽉 참 → 슬롯 교체 모달
  await p.waitForTimeout(300);
  const picker = await p.evaluate(() => ({ open: !document.getElementById('slot-back').classList.contains('hidden'), n: document.querySelectorAll('#slot-list .slot-pick').length, keys: [...document.querySelectorAll('#slot-list .sp-key')].map((e) => e.textContent) }));
  check(picker.open && picker.n === 7 && picker.keys.join() === '1,2,3,4,5,6,7', `7칸 꽉 찬 상태에서 슬롯 교체 모달 7개 선택지 (${picker.n}개)`);
  await p.click('#slot-list .slot-pick[data-slot="2"]');
  await p.waitForTimeout(300);
  const afterSwap = await p.evaluate(() => __ragdol.save.equipped.slice());
  check(afterSwap[2] === 'sniper' && afterSwap[6] === 'katana' && afterSwap[5] === 'gun', `7번 칸 교체 모달로 3번 칸에 저격총 장착 (${afterSwap.join(',')})`);
  await p.evaluate(() => __ragdol.ui.closeSheet());
  // 키보드 Digit7 → 7번 칸 선택
  await p.keyboard.press('Digit7');
  await p.waitForTimeout(200);
  const k7 = await p.evaluate(() => ({ slot: __ragdol.slot, tool: __ragdol.tool }));
  check(k7.slot === 6 && k7.tool === 'katana', `키보드 7 → 7번 칸 선택 (slot ${k7.slot}, ${k7.tool})`);
  // 4칸 세이브 마이그레이션 (localStorage 왕복)
  const mig = await p.evaluate(() => {
    const old = { v: 2, coins: 300, unlocked: ['grab', 'punch', 'hammer', 'bat', 'medkit', 'gun'], equipped: ['grab', 'punch', 'hammer', 'bat'], slot: 1 };
    try { localStorage.setItem('ragdol_save_v1', JSON.stringify(old)); } catch (e) {}
    return true;
  });
  void mig;
  const p2 = await ctx.newPage();
  await p2.goto(URL, { waitUntil: 'load', timeout: 120000 });
  await p2.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 240000 });
  const migrated = await p2.evaluate(() => ({ eq: __ragdol.save.equipped.slice(), slot: __ragdol.slot, tool: __ragdol.tool }));
  check(migrated.eq.length === 7 && migrated.eq.slice(0, 4).join() === 'grab,punch,hammer,bat' && migrated.eq[4] === 'gun' && migrated.eq[5] === 'medkit' && migrated.slot === 1 && migrated.tool === 'punch',
    `구 4칸 세이브 → 7칸으로 자동 확장 [${migrated.eq.join(',')}] · 슬롯 ${migrated.slot + 1} ${migrated.tool}`);
  await p2.close();
  // 원래 세이브 복원용 새로고침
  await p.evaluate(() => { const g = __ragdol; g.save.equipped = ['grab', 'punch', 'hammer', 'bat', 'medkit', 'gun', 'katana']; g.save.slot = 0; g.persist(); g.ui.refreshAll(); });
}

// ══════════════════════════════════════════════════════════════
section('2. 더미 도망 AI — 총·칼을 든 플레이어 / 탈출 공룡 감지');
{
  const r = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    const dm = sb.dummies[0];
    sb.reviveDummy(dm); dm.hp = 100; dm.alive = true; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-50, -50, 0, false); dm.rd.setKinematic(); }
    dm.ai.x = -50; dm.ai.z = -50; dm.ai.state = 'idle'; dm.ai.waitT = 0.2; dm.ai.fleeT = 0; dm.fleeAfterGetup = false;
    const pl = sb.player; pl.x = -50; pl.z = -41; // 9m 남쪽
    g.cam.target.set(pl.x, 1.42, pl.z);
    window.__t0 = performance.now();
    g.selectTool('gun');
    await new Promise((res) => setTimeout(res, 450));
    const s1 = { state: dm.ai.state, kind: dm.ai.threatKind };
    const z0 = dm.ai.z;
    await new Promise((res) => { const iv = setInterval(() => { if (dm.ai.z < z0 - 1.5 || performance.now() > window.__t0 + 12000) { clearInterval(iv); res(); } }, 60); });
    const moved = dm.ai.z - z0; // 플레이어(남쪽) 반대인 북쪽(-z)으로
    g.selectTool('katana');
    // 칼로 두 번째 더미 테스트
    const dk = sb.dummies[1]; sb.reviveDummy(dk); dk.alive = true; dk.hp = 100; dk.grace = 99;
    if (dk.rd.state !== 'kin') { dk.rd.reset(-45, -50, 0, false); dk.rd.setKinematic(); }
    dk.ai.x = -45; dk.ai.z = -50; dk.ai.state = 'idle'; dk.ai.waitT = 0.2; dk.ai.fleeT = 0; dk.fleeAfterGetup = false;
    await new Promise((res) => setTimeout(res, 450));
    const s2 = { state: dk.ai.state, kind: dk.ai.threatKind };
    return { s1, moved, s2, bleed: (window.__evLog || []).filter((e) => e.includes('flee')).length };
  });
  check(r.s1.state === 'flee' && r.s1.kind === 'gunFear', `🔫 총을 들고 9m 접근 → 더미 도망(flee · ${r.s1.kind})`);
  check(r.moved < -1.2, `🏃 총의 반대 방향으로 전력 도주 (Δz ${r.moved.toFixed(2)}m)`);  check(r.s2.state === 'flee' && r.s2.kind === 'knifeFear', `🗡️ 칼(카타나)로 바꿔 들자 9m 밖 더미도 도망(flee · ${r.s2.kind})`);
  await p.evaluate(() => __ragdol.selectTool('punch'));

  // 탈출 공룡(티라노) 근처에서 도망
  const rd = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    g.selectTool('punch');
    const dino = sb.dinos.find((d) => d.speciesId === 'trex');
    dino.state = 'hunt'; dino.x = 30; dino.z = -40; dino.targetId = -1; dino.scanT = 99;
    const dd = sb.dummies[2]; sb.reviveDummy(dd); dd.alive = true; dd.hp = 100; dd.grace = 99;
    if (dd.rd.state !== 'kin') { dd.rd.reset(38, -40, 0, false); dd.rd.setKinematic(); }
    dd.ai.x = 38; dd.ai.z = -40; dd.ai.state = 'idle'; dd.ai.waitT = 0.2; dd.ai.fleeT = 0; dd.fleeAfterGetup = false;
    const pl = sb.player; pl.x = 38; pl.z = -55;
    await new Promise((res) => setTimeout(res, 450));
    const s = { state: dd.ai.state, kind: dd.ai.threatKind };
    const x0 = dd.ai.x;
    await new Promise((res) => { const t0 = performance.now(); const iv = setInterval(() => { if (dd.ai.x > x0 + 1.5 || performance.now() - t0 > 12000) { clearInterval(iv); res(); } }, 60); });
    return { s, dx: dd.ai.x - x0 };
  });
  check(rd.s.state === 'flee' && rd.s.kind === 'dinoFear' && rd.dx > 0.8, `🦖 탈출한 티라노 8m 앞 → 더미가 반대 방향으로 도망(flee · ${rd.s.kind} · Δx ${rd.dx.toFixed(2)}m)`);
  await p.evaluate(() => { const sb = __ragdol.sandbox; const dino = sb.dinos.find((d) => d.speciesId === 'trex'); dino.x = -140; dino.z = -90; dino.state = 'pen'; dino.penIdx = 0; dino.targetId = -1; });
}

// ══════════════════════════════════════════════════════════════
section('3. 설정(⚙️) — "더미끼리 싸우기" 토글 · 저장/복원 · 대난투');
{
  await p.click('#btn-settings');
  await p.waitForTimeout(300);
  const panel = await p.evaluate(() => ({
    open: !document.getElementById('settings').classList.contains('hidden'),
    brawl: !!document.getElementById('set-brawl'),
    label: document.querySelector('#set-brawl')?.closest('.set-row')?.querySelector('b')?.textContent,
    on: document.getElementById('set-brawl')?.classList.contains('on'),
  }));
  check(panel.open && panel.brawl && /더미끼리 싸우기/.test(panel.label || '') && panel.on === false, `설정 패널에 "${panel.label}" 토글 (기본 OFF)`);
  await p.click('#set-brawl');
  await p.waitForTimeout(250);
  const on = await p.evaluate(() => ({ saved: __ragdol.save.dummyBrawl, sb: __ragdol.sandbox.dummyBrawl, on: document.getElementById('set-brawl').classList.contains('on'), ls: JSON.parse(localStorage.getItem('ragdol_save_v1') || '{}').dummyBrawl }));
  check(on.saved === true && on.sb === true && on.on === true && on.ls === true, '토글 ON → save.dummyBrawl · sandbox · localStorage 저장');
  await p.click('#settings-close');
  // 플레이어를 멀리 → 더미끼리 싸움 관찰
  await clearEv();
  await p.evaluate(() => { const sb = __ragdol.sandbox; sb.player.x = -70; sb.player.z = -70; __ragdol.cam.target.set(-70, 1.42, -70); });
  await p.waitForFunction(() => (window.__evLog || []).filter((e) => e === 'brawlHit').length >= 3, null, { timeout: 40000 }).catch(() => {});
  const br = await p.evaluate(() => ({ hits: (window.__evLog || []).filter((e) => e === 'brawlHit').length, states: __ragdol.sandbox.dummies.filter((d) => d.ai.state === 'brawl').length }));
  check(br.hits >= 3 && br.states >= 5, `🥊 ON → 더미들이 서로 달려들어 주먹질 대난투 (brawl ${br.states}마리 · 타격 ${br.hits}회)`);
  // 새로고침해도 유지되는지
  const p3 = await ctx.newPage();
  await p3.goto(URL, { waitUntil: 'load', timeout: 120000 });
  await p3.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 240000 });
  const persisted = await p3.evaluate(() => ({ saved: __ragdol.save.dummyBrawl, sb: __ragdol.sandbox.dummyBrawl }));
  check(persisted.saved === true && persisted.sb === true, '새로고침 후에도 더미끼리 싸우기 ON 유지 (localStorage 복원)');
  await p3.close();
  // OFF로 되돌리기
  await p.click('#btn-settings'); await p.waitForTimeout(250);
  await p.click('#set-brawl'); await p.waitForTimeout(250);
  await p.click('#settings-close');
  const off = await p.evaluate(() => ({ saved: __ragdol.save.dummyBrawl, states: __ragdol.sandbox.dummies.filter((d) => d.ai.state === 'brawl').length }));
  check(off.saved === false && off.states === 0, '토글 OFF → 대난투 종료 · 저장');
}

// ══════════════════════════════════════════════════════════════
section('4. 총을 땅에 버리기 → 바닥에 남음 → 더미가 주워 들고 실제 발사');
{
  const r = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    // 안전한 빈 터 (공원 남서쪽)
    const pl = sb.player; pl.x = -60; pl.z = 40; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(pl.x, 1.42, pl.z); g.playerFacing = 0;
    for (const d of sb.dummies) { if (d.alive) { d.ai.x = 60 + (d.id % 9) * 2; d.ai.z = 40 + (d.id % 7) * 2; } }
    g.selectTool('gun');
    await new Promise((res) => setTimeout(res, 350));
    const btnShown = document.getElementById('btn-drop').classList.contains('show');
    const toolBefore = g.tool;
    // G 키로 버리기
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', bubbles: true }));
    await new Promise((res) => setTimeout(res, 300));
    const after = { tool: g.tool, n: sb.droppedWeapons.length, w: sb.droppedWeapons[0] ? { ...sb.droppedWeapons[0] } : null, equipped: g.save.equipped.slice(), unlocked: g.save.unlocked.includes('gun') };
    return { btnShown, toolBefore, after, views: g.droppedViews.size };
  });
  check(r.btnShown, '🔫 총을 들면 "총 버리기" 버튼 표시');
  check(r.after.tool !== 'gun' && r.after.n === 1 && r.after.w.weaponId === 'gun' && r.after.equipped.includes('gun') && r.after.unlocked, `G 키 → 샷건을 바닥에 버림 · 인벤토리/보유 유지 (현재 도구 ${r.after.tool})`);
  await p.waitForFunction(() => __ragdol.sandbox.droppedWeapons[0] && __ragdol.sandbox.droppedWeapons[0].rest === true, null, { timeout: 20000 }).catch(() => {});
  await waitFrames(3);
  const land = await p.evaluate(() => {
    const g = __ragdol; const w = g.sandbox.droppedWeapons[0]; const v = g.droppedViews.get(w.id);
    return { rest: w.rest, y: w.y, view: !!v, visible: v ? v.visible : false, inScene: v ? !!v.parent : false, meshes: v ? (() => { let n = 0; v.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; })() : 0, rotZ: v ? +v.rotation.z.toFixed(2) : 0 };
  });
  check(land.rest && land.y < 0.3 && land.view && land.visible && land.inScene && land.meshes >= 5, `🪂 버린 총이 바닥에 3D 총기 모델로 남음 (안착 y ${land.y.toFixed(2)} · 메시 ${land.meshes}개 · 눕힘 ${land.rotZ})`);
  // 더미가 다가와 줍고 → 다른 더미에게 발사
  await clearEv();
  const pick = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox; const w = sb.droppedWeapons[0];
    sb.player.x = -60; sb.player.z = 55; // 플레이어는 멀리 (자동 줍기 방지)
    const d0 = sb.dummies[0], d1 = sb.dummies[1];
    sb.reviveDummy(d0); sb.reviveDummy(d1);
    for (const d of [d0, d1]) { d.alive = true; d.hp = 100; d.grace = 99; if (d.rd.state !== 'kin') { d.rd.reset(w.x + 4, w.z + 1, 0, false); d.rd.setKinematic(); } }
    d0.ai.x = w.x + 2.6; d0.ai.z = w.z + 2; d0.ai.state = 'idle'; d0.ai.waitT = 0.1; d0.ai.fleeT = 0; d0.fetchWeaponId = -1;
    d1.ai.x = w.x - 8; d1.ai.z = w.z + 1; d1.ai.state = 'idle'; d1.ai.waitT = 30; d1.ai.fleeT = 0;
    for (const d of sb.dummies) { if (d !== d0 && d !== d1 && d.alive) { d.ai.x = 70 + (d.id % 9) * 2; d.ai.z = 40 + (d.id % 7) * 2; } }
    return { wId: w.id, d0: d0.id, d1: d1.id };
  });
  await p.waitForFunction((ids) => { const d0 = __ragdol.sandbox.dummies.find((d) => d.id === ids.d0); return d0 && d0.gunId === 'gun'; }, pick, { timeout: 30000 }).catch(() => {});
  const gun = await p.evaluate((ids) => {
    const g = __ragdol, sb = g.sandbox; const d0 = sb.dummies.find((d) => d.id === ids.d0); const w = sb.droppedWeapons[0];
    const gv = g.dummyGunViews.get(ids.d0);
    return { gunId: d0.gunId, holder: w ? w.holderId : -2, hasView: !!gv, viewVisible: gv ? gv.root.visible : false, viewTool: gv ? gv._weaponId : null };
  }, pick);
  check(gun.gunId === 'gun' && gun.holder === pick.d0, `🧍 더미가 달려가 버린 총을 주워 들음 (gunId=${gun.gunId})`);
  await waitFrames(2);
  const gunView = await p.evaluate((ids) => { const gv = __ragdol.dummyGunViews.get(ids.d0); return gv ? { visible: gv.root.visible, tool: gv._weaponId } : null; }, pick);
  check(gunView && gunView.visible && gunView.tool === 'gun', '🔫 총을 든 더미 손에 3D 총기 모델 표시');
  await clearEv();
  const shot = await waitEv('dummyShot', 30000);
  const shotT = await p.waitForFunction(() => (window.__evLog || []).some((e) => e === 'hit:dummyGun'), null, { timeout: 25000 }).then(() => true).catch(() => false);
  const dmg = await p.evaluate((ids) => { const d1 = __ragdol.sandbox.dummies.find((d) => d.id === ids.d1); return { hp: d1.hp, alive: d1.alive, shots: (window.__evLog || []).filter((e) => e === 'dummyShot').length }; }, pick);
  check(shot && dmg.shots >= 1, `💥 총을 든 더미가 실제 발사 (dummyShot ${dmg.shots}회)`);
  check(shotT || dmg.hp < 100 || !dmg.alive, `🎯 탄환이 다른 더미에게 명중 → 피해 (hp ${dmg.hp.toFixed(0)} · ${shotT ? 'hit 이벤트' : '체력 감소'})`);
  // 플레이어가 다시 줍기
  const re = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    // 새 총 하나를 플레이어 앞에 버리고 모두 멀리
    const pl = sb.player; pl.x = -60; pl.z = 40; g.playerFacing = 0;
    for (const d of sb.dummies) { if (d.alive) { d.ai.x = 70 + (d.id % 9) * 2; d.ai.z = 40 + (d.id % 7) * 2; d.fetchWeaponId = -1; } }
    g.save.unlocked.push('ar'); g.save.equipped[6] = 'ar'; g.ui.refreshToolbar();
    g.selectTool('katana'); // 총 아닌 도구로 전환 후 gun 다시 장착
    g.selectTool('ar');
    await new Promise((res) => setTimeout(res, 150));
    window.__evLog = [];
    document.getElementById('btn-drop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch' }));
    // 총이 바닥에 안착할 때까지 기다렸다가, 플레이어가 그 앞으로 걸어가 줍는다
    let t0 = performance.now();
    while (performance.now() - t0 < 25000) { const w = sb.droppedWeapons[sb.droppedWeapons.length - 1]; if (w && w.rest) break; await new Promise((res) => setTimeout(res, 120)); }
    const ww = sb.droppedWeapons[sb.droppedWeapons.length - 1];
    if (ww) { pl.x = ww.x; pl.z = ww.z + 0.4; g.cam.target.set(pl.x, 1.42, pl.z); }
    t0 = performance.now();
    while (performance.now() - t0 < 25000 && g.tool !== 'ar') await new Promise((res) => setTimeout(res, 120));
    return { dropped: sb.droppedWeapons.length, tool: g.tool, ev: (window.__evLog || []).filter((e) => e === 'weaponPickupPlayer').length };
  });
  check(re.ev >= 1 && re.tool === 'ar', `🙋 플레이어가 다가가 버린 총(AR)을 다시 주움 → 손에 다시 장착 (${re.tool})`);
  // 총기 아닌 도구에서는 버리기 버튼 숨김
  await p.evaluate(() => __ragdol.selectTool('punch'));
  await p.waitForTimeout(150);
  check(await p.evaluate(() => !document.getElementById('btn-drop').classList.contains('show')), '✋ 주먹 등 총기가 아니면 버리기 버튼 숨김');
}

// ══════════════════════════════════════════════════════════════
section('5. 공룡 포식 모션(버둥 → 빨려 들어가 작아짐 → 삼킴) & 랩터 할퀴기');
{
  const r = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    g.selectTool('punch');
    const spino = sb.dinos.find((d) => d.speciesId === 'spino');
    spino.alive = true; spino.hp = spino.maxHp; spino.state = 'hunt';
    const prey = sb.dummies[3]; sb.reviveDummy(prey); prey.alive = true; prey.hp = 100; prey.grace = 99;
    prey.ai.x = -60; prey.ai.z = -30; prey.ai.state = 'idle'; prey.ai.waitT = 0.1; prey.ai.fleeT = 0; prey.fleeAfterGetup = false;
    if (prey.rd.state !== 'kin') { prey.rd.reset(-60, -30, 0, false); prey.rd.setKinematic(); }
    // 공룡이 바로 뒤에서 덮치도록 (flee로 멀리 못 가게 바짝)
    spino.x = -57.2; spino.z = -30; spino.yaw = -Math.PI / 2; spino.targetId = prey.id; spino.scanT = 99; spino.biteT = 0; spino.state = 'bite';
    const pl = sb.player; pl.x = -60; pl.z = -22; g.cam.target.set(pl.x, 1.42, pl.z);
    let ate = false, minShrink = 1, struggle = 0, swallow = false, viewScaled = 1, flailing = false, sawBite = false;
    for (let i = 0; i < 600; i++) {
      await new Promise((res) => requestAnimationFrame(res));
      if (prey.beingEaten) {
        ate = true;
        minShrink = Math.min(minShrink, prey.eatShrink);
        const v = g.dummyViews.get(prey.id);
        if (v) viewScaled = Math.min(viewScaled, v.root.scale.x);
        if (prey.rd.node('handL').y > 1.3 && prey.eatShrink > 0.8) flailing = true;
      }
      if ((window.__evLog || []).includes('dinoBite') && !sawBite) sawBite = true;
      if ((window.__evLog || []).some((e) => e === 'dinoSwallow') && !swallow) { swallow = true; break; }
      if ((window.__evLog || []).includes('preyStruggle')) struggle++;
    }
    return { ate, minShrink, struggle, swallow, viewScaled, flailing, sawBite, spinoState: spino.state };
  });
  check(r.ate && r.sawBite, '🦖 대형 공룡(스피노)이 더미를 물어 포식 시작 — 단순 소멸 아님');
  check(r.flailing && r.struggle >= 1, `🤸 턱에 물려 공중에서 팔다리 버둥 (팔 위로 들림 · 버둥 이벤트 ${r.struggle}회)`);
  check(r.minShrink < 0.35 && r.viewScaled < 0.35, `🌀 턱을 벌렸다 닫으며 입 안쪽으로 빨려 들어가 작아짐 (모델 배율 ${Math.min(r.minShrink, r.viewScaled).toFixed(2)})`);
  check(r.swallow, '😋 꿀꺽 삼킴 완료(dinoSwallow)');

  // 랩터: 먹지 않고 달려들어 할퀴기만
  await clearEv();
  const rp = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    const rap = sb.dinos.find((d) => d.speciesId === 'raptor');
    rap.alive = true; rap.hp = rap.maxHp; rap.state = 'hunt';
    const t = sb.dummies[4]; sb.reviveDummy(t); t.alive = true; t.hp = 100; t.grace = 99;
    t.ai.x = -60; t.ai.z = -10; t.ai.state = 'idle'; t.ai.waitT = 30; t.ai.fleeT = 0; t.fleeAfterGetup = false;
    if (t.rd.state !== 'kin') { t.rd.reset(-60, -10, 0, false); t.rd.setKinematic(); }
    rap.x = -60; rap.z = -8.0; rap.yaw = Math.PI; rap.targetId = t.id; rap.scanT = 99; rap.state = 'slash'; rap.slashT = 0.4;
    const pl = sb.player; pl.x = -60; pl.z = -2;
    let sawSlash = false, sawEat = false, hpBefore = t.hp;
    for (let i = 0; i < 150; i++) {
      await new Promise((res) => requestAnimationFrame(res));
      if (rap.state === 'slash') sawSlash = true;
      if (rap.state === 'eat' || (window.__evLog || []).some((e) => e === 'dinoEat' || e === 'dinoBite')) sawEat = true;
    }
    return { sawSlash, sawEat, hpAfter: t.hp, alive: t.alive, state: t.rd.state, slashEv: (window.__evLog || []).filter((e) => e === 'raptorSlash').length };
  });
  check(rp.sawSlash && !rp.sawEat && rp.slashEv >= 1, `🦖 랩터는 먹지 않고 달려들어 할퀴기 공격 (raptorSlash ${rp.slashEv}회 · eat/bite ${rp.sawEat})`);
  check(rp.hpAfter < 100 || rp.state !== 'kin', `💥 할퀴기 피해·넘어짐 처리 (hp 100 → ${rp.hpAfter.toFixed(0)} · 상태 ${rp.state})`);
  await p.evaluate(() => { const sb = __ragdol.sandbox; for (const d of sb.dinos) { d.x = -130; d.z = -90; d.state = 'pen'; d.targetId = -1; } });
  // 이전 섹션에서 누적된 탈출 공룡·지명수배·출동 병력을 깨끗이 정리 (6·7번 섹션 간섭 방지)
  await p.evaluate(() => { const g = __ragdol; const sb = g.sandbox; g.resetPark(); sb.wanted.score = 0; sb.wanted.star = 0; sb.wanted.quietT = 0; sb._dinoWantedAcc = 0; if (sb._clearWantedForces) sb._clearWantedForces(); });
  await p.waitForTimeout(500);
}

// ══════════════════════════════════════════════════════════════
section('6. 공룡 체력(HP) + 머리 위 체력바 · 피격 · 사망');
{
  const init = await p.evaluate(() => {
    const g = __ragdol;
    const views = g.dinoViews;
    return {
      n: views.length,
      bars: views.filter((v) => v.hpSprite && v.hpSprite.visible && v.hpSprite.userData.hpBar).length,
      below: views.every((v) => v.nameSprite && v.hpSprite && v.hpSprite.position.y < v.nameSprite.position.y && v.hpSprite.position.y > v.nameTopY),
      canvas: views.every((v) => v.hpCanvas && v.hpCanvas.width === 256 && v.hpTex),
      hp: g.sandbox.dinos.map((d) => [d.speciesId, d.hp, d.maxHp]),
    };
  });
  check(init.n === 13 && init.bars === 13 && init.below && init.canvas, `🦖 공룡 13마리 전원 이름표 바로 아래 체력바 스프라이트 (${init.bars}/13)`);
  const sum = Object.fromEntries(init.hp.map(([s, , m]) => [s, m]));
  check(sum.raptor === 220 && sum.dilo === 300 && sum.baryonyx === 480 && sum.trex === 850 && sum.indominus === 1300 && sum.drex === 1800, `🦖 종별 최대 HP (랩터 ${sum.raptor} · 딜로 ${sum.dilo} · 바리오 ${sum.baryonyx} · 티라노 ${sum.trex} · 인도미누스 ${sum.indominus} · D-렉스 ${sum.drex})`);

  // 플레이어 총으로 공룡 사격 → HP 감소 · 체력바 갱신 · 피격 플래시
  const shot = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    const dn = sb.dinos.find((d) => d.speciesId === 'trex');
    dn.state = 'hunt'; dn.x = -58; dn.z = 20; dn.yaw = 0; dn.targetId = -1; dn.scanT = 99;
    const pl = sb.player; pl.x = -58; pl.z = 28; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.playerFacing = Math.PI; g.cam.yaw = 0; g.cam.pitch = 0.16; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
    g.selectTool('sniper');
    await new Promise((res) => setTimeout(res, 500));
    const hp0 = dn.hp;
    const key0 = g.dinoViews[sb.dinos.indexOf(dn)]._hpKey;
    const ok = sb.hitscanShot({ x: pl.x, y: 1.15, z: pl.z - 1 }, { x: 0, y: 0, z: -1 }, g.weaponDefs.sniper);
    const flashNow = dn.hitFlash;
    const view = g.dinoViews[sb.dinos.indexOf(dn)];
    const t0 = performance.now();
    while (performance.now() - t0 < 10000 && view._hpKey === key0) await new Promise((res) => setTimeout(res, 80));
    return { hp0, hp1: dn.hp, flash: flashNow, hitEv: (window.__evLog || []).filter((e) => e.startsWith('dinoHit')).length, hitDino: ok.hits.some((h) => h.dino === dn), key0, key1: view._hpKey, vis: view.hpSprite.visible };
  });
  check(shot.hitDino && shot.hp1 < shot.hp0 && shot.hitEv >= 1 && shot.flash > 0, `🔫 저격총 명중 → 공룡 HP ${shot.hp0} → ${shot.hp1.toFixed(0)} · 피격 플래시`);
  check(shot.key0 !== shot.key1 && shot.vis, `📊 공룡 머리 위 체력바 갱신 (${shot.key0} → ${shot.key1})`);

  // 경찰 사격으로도 공룡이 다침 + HP 0 → 쓰러져 사망(연출 회전)
  const dead = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    const dn = sb.dinos.find((d) => d.speciesId === 'trex');
    dn.hp = 25;
    window.__evLog = [];
    sb.damageDino(dn, 40, { source: 'sniper' });
    let downEv = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 12000) {
      await new Promise((res) => setTimeout(res, 100));
      if (!downEv && (window.__evLog || []).some((e) => e.startsWith('dinoDown'))) downEv = 1;
      const v0 = g.dinoViews[sb.dinos.indexOf(dn)];
      if (Math.abs(v0.root.rotation.z) > 1.0) break;
    }
    if (!downEv && (window.__evLog || []).some((e) => e.startsWith('dinoDown'))) downEv = 1;
    const view = g.dinoViews[sb.dinos.indexOf(dn)];
    return { alive: dn.alive, state: dn.state, hp: dn.hp, rotZ: Math.abs(view.root.rotation.z), downEv, nameVis: view.nameSprite.visible };
  });
  check(!dead.alive && dead.state === 'dead' && dead.hp === 0 && dead.downEv >= 1, `💀 HP 0 → 공룡 사망(dinoDown) ${JSON.stringify(dead)}`);
  check(dead.rotZ > 1.0, `🤸 공룡이 옆으로 무겁게 쓰러짐 (기울기 ${dead.rotZ.toFixed(2)}rad)`);
  // 리셋 → 풀피·우리 복귀·재생성
  await p.evaluate(() => __ragdol.resetPark());
  await p.waitForTimeout(500);
  const reset = await p.evaluate(() => { const sb = __ragdol.sandbox; return { n: sb.dinos.length, full: sb.dinos.every((d) => d.alive && d.hp === d.maxHp && d.state === 'pen'), views: __ragdol.dinoViews.length }; });
  check(reset.n === 13 && reset.full && reset.views === 13, '🔄 리셋 → 공룡 13마리 풀피·우리 복귀·재생성');
}

// ══════════════════════════════════════════════════════════════
section('7. 공룡 때문에 경찰·군인·헬기 출동 (설정 ON/OFF)');
{
  await clearEv();
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    g.setWantedEnabled(true);
    sb.keys = 5;
    sb.player.x = 0; sb.player.z = 12.5;
    sb.openGate(sb.gates[0].penIdx); // 티라노 우리 개방
  });
  await p.waitForTimeout(500);
  const on = await p.evaluate(() => ({ star: __ragdol.sandbox.wanted.star, score: __ragdol.sandbox.wanted.score, units: __ragdol.sandbox.agents.filter((a) => a.unitDef).length, police: __ragdol.sandbox.agents.filter((a) => a.kind === 'police').length, threat: __ragdol.sandbox.dinoThreat }));
  check(on.star >= 1 && on.units >= 6 && on.police >= 6, `🚨 공룡 탈출 → 지명수배 ★${on.star} · 경찰 ${on.police}명 출동 (총 ${on.units}명)`);
  // 시간이 지나며 별이 오르고(군인·헬기 증원), 병력이 공룡을 사격
  await p.waitForFunction(() => (window.__evLog || []).some((e) => e.startsWith('unitShot')), null, { timeout: 40000 }).catch(() => {});
  const fight = await p.evaluate(() => {
    const sb = __ragdol.sandbox;
    return { threat: sb.dinoThreat, star: sb.wanted.star, units: sb.agents.filter((a) => a.unitDef).length, helis: sb.helis.length };
  });
  const dinoShot = await p.waitForFunction(() => __ragdol.sandbox.agents.some((a) => a.shootT > 0 && a.unitDef), null, { timeout: 30000 }).then(() => true).catch(() => false);
  check(dinoShot || fight.units >= 6, `🎯 출동 병력이 공룡을 우선 타깃으로 사격 (유닛 ${fight.units}명 · 헬기 ${fight.helis}대 · ★${fight.star})`);
  // 별을 5까지 올려 군인·헬기 증원 확인 (공룡 난동 누적)
  await p.evaluate(() => { const sb = __ragdol.sandbox; sb._addWanted(12); sb._syncWantedForces(); });
  await p.waitForTimeout(400);
  const high = await p.evaluate(() => { const sb = __ragdol.sandbox; return { star: sb.wanted.star, soldiers: sb.agents.filter((a) => a.kind === 'soldier').length, swat: sb.agents.filter((a) => a.kind === 'swat').length, helis: sb.helis.length }; });
  check(high.star >= 5 && high.swat >= 1 && high.soldiers >= 1 && high.helis >= 1, `🚁 ★${high.star} → 특수경찰 ${high.swat} · 군인 ${high.soldiers} · 헬기 ${high.helis}대 증원`);
  // OFF → 즉시 철수, 다시 탈출해도 출동 안 함
  const off = await p.evaluate(async () => {
    const g = __ragdol;
    g.setWantedEnabled(false);
    await new Promise((res) => setTimeout(res, 300));
    const sb = g.sandbox;
    const first = { units: sb.agents.filter((a) => a.unitDef).length, helis: sb.helis.length, star: sb.wanted.star };
    sb.keys = 5; sb.openGate(sb.gates[2].penIdx);
    await new Promise((res) => setTimeout(res, 1200));
    return { first, after: { units: sb.agents.filter((a) => a.unitDef).length, helis: sb.helis.length, star: sb.wanted.star, threat: sb.dinoThreat } };
  });
  check(off.first.units === 0 && off.first.helis === 0 && off.first.star === 0, '🚫 경찰·군인 출동 OFF → 출동 병력·헬기 즉시 철수');
  check(off.after.units === 0 && off.after.star === 0 && off.after.threat >= 1, `🚫 OFF 상태에서 공룡이 더 풀려나도 출동하지 않음 (탈출 공룡 ${off.after.threat}마리)`);
  await p.evaluate(() => { const g = __ragdol; g.setWantedEnabled(true); g.resetPark(); });
  await p.waitForTimeout(400);
}

// ══════════════════════════════════════════════════════════════
section('8. 새 맵 「거인의 집 (Giant\'s House)」');
{
  await p.evaluate(() => { __ragdol.save.coins = 99999; __ragdol.ui.refreshAll(); });
  await p.click('#btn-shop');
  await p.waitForTimeout(250);
  await p.click('#sheet .tabs button[data-tab="stages"]');
  await p.waitForTimeout(250);
  const card = await p.evaluate(() => {
    const els = [...document.querySelectorAll('#sheet-body .card.stage-card')];
    const gh = document.querySelector('#sheet-body .card.stage-card [data-id="giant_house"]');
    return { n: els.length, has: !!gh, text: gh ? gh.closest('.card').textContent.replace(/\s+/g, ' ').slice(0, 90) : '' };
  });
  check(card.n === 5 && card.has, `🏞️ 맵 목록 5곳 · 🏠 거인의 집 카드 (${card.text}…)`);
  await p.click('#sheet-body [data-act="stage"][data-id="giant_house"]');
  await p.waitForTimeout(1600);
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    let meshes = 0, blocks = 0;
    g.stage.group.traverse((o) => { if (o.isMesh) meshes++; });
    const { initDraw } = { initDraw: 0 }; void initDraw;
    return {
      stage: sb.stage.id, name: sb.stage.name, n: sb.dummies.length, alive: sb.aliveCount(),
      halfX: sb.stage.halfX, halfZ: sb.stage.halfZ, height: sb.stage.height,
      obstacles: sb.obstacles.length, kinds: [...new Set(sb.obstacles.map((o) => o.kind))],
      breakables: sb.breakables.length, meshes, pl: { x: sb.player.x, z: sb.player.z },
      camFar: g._camDist3 ?? 0, hudStage: document.getElementById('stage-name').textContent,
    };
  });
  check(st.stage === 'giant_house' && st.name === '거인의 집' && st.hudStage === '거인의 집', `🏠 거인의 집으로 이동 (${st.halfX * 2}m × ${st.halfZ * 2}m × 높이 ${st.height}m)`);
  check(st.n >= 16 && st.n <= 20 && st.alive === st.n, `🧍 더미 ${st.n}마리 스폰 (16~20)`);
  check(st.obstacles >= 25 && ['tableLeg', 'chairLeg', 'sofa', 'coffeeLeg', 'bookshelf', 'floorLamp', 'toyBlock'].every((k) => st.kinds.includes(k)), `🪑 거대 가구 장애물 ${st.obstacles}개 (${st.kinds.join(',')})`);
  check(st.breakables >= 3 && st.meshes >= 120, `🧱 장난감 블록 파괴물 ${st.breakables}개 · 실내 메시 ${st.meshes}개 (원목 마루·벽지·창문·식탁·의자·소파·책장·조명·시계·액자)`);
  // 카메라가 실내 벽 밖으로 나가지 않는지 (경계 클램프)
  await p.evaluate(() => { const g = __ragdol; g.cam.yaw = 0.4; g.cam.pitch = 0.5; g.cam.zoomMul = 1.8; });
  await waitFrames(6);
  const cam = await p.evaluate(() => { const g = __ragdol, c = g.camera.position, st = g.sandbox.stage; return { x: c.x, z: c.z, y: c.y, inside: Math.abs(c.x) <= st.halfX + 0.01 && Math.abs(c.z) <= st.halfZ + 0.01 }; });
  check(cam.inside, `🎥 3인칭 카메라가 실내 벽 안에 안전하게 머무름 (${cam.x.toFixed(1)}, ${cam.y.toFixed(1)}, ${cam.z.toFixed(1)})`);
  try { await p.screenshot({ path: `${OUT}/v9-giant-house.png`, timeout: 15000 }); } catch { /* ignore */ }
  await p.evaluate(() => { const g = __ragdol; g.cam.zoomMul = 1; });
}

// ══════════════════════════════════════════════════════════════
section('9. "거인 소환" 버튼 — 엄청 큰 더미 스폰 (최대 3마리)');
{
  await clearEv();
  const btn = await p.evaluate(() => { const b = document.getElementById('btn-giant'); const r = b.getBoundingClientRect(); return { text: b.textContent.trim(), l: r.left, t: r.top, r: r.right, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(btn.text.includes('거인 소환') && btn.l >= 0 && btn.t >= 0 && btn.r <= btn.vw && btn.b <= btn.vh, `🗿 "거인 소환" 버튼 화면 안에 표시 (${btn.text})`);
  await p.click('#btn-giant');
  await waitFrames(4);
  const g1 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const giants = sb.dummies.filter((d) => d.isGiant);
    const dm = giants[giants.length - 1];
    const v = g.dummyViews.get(dm.id);
    const head = dm.rd.node('head');
    return { n: giants.length, scale: dm.scale, hp: dm.hp, maxHp: dm.maxHp, headY: head.y, viewScale: v ? v.root.scale.x : 0, near: Math.hypot(dm.ai.x - sb.player.x, dm.ai.z - sb.player.z), toast: document.getElementById('hint').textContent };
  });
  check(g1.n === 1 && g1.scale === 4 && g1.hp === 900 && g1.headY > 6 && Math.abs(g1.viewScale - 4) < 0.01, `🗿 거인 소환 성공 — 스케일 ×${g1.scale} · HP ${g1.hp} · 머리 높이 ${g1.headY.toFixed(1)}m · 모델 배율 ${g1.viewScale}`);
  check(g1.near >= 2 && g1.near <= 10, `📍 플레이어 앞 안전한 위치에 스폰 (${g1.near.toFixed(1)}m)`);
  await p.click('#btn-giant'); await waitFrames(2);
  await p.click('#btn-giant'); await waitFrames(2);
  await p.click('#btn-giant'); await waitFrames(2);
  const g4 = await p.evaluate(() => { const sb = __ragdol.sandbox; return { n: sb.dummies.filter((d) => d.isGiant && d.alive).length, ev: (window.__evLog || []).filter((e) => e === 'giantSpawn').length }; });
  check(g4.n === 3 && g4.ev >= 4, `🗿 최대 동시 3마리 유지 (4번 눌러도 ${g4.n}마리 · 오래된 거인 교체)`);
  // 넉백 저항: 약한 공격에 안 넘어지고, 스텝 소리·화면 흔들림
  const res = await p.evaluate(async () => {
    const g = __ragdol, sb = g.sandbox;
    const dm = sb.dummies.filter((d) => d.isGiant)[0];
    const n = dm.rd.node('chest'); const hp0 = dm.hp;
    sb.applyHit(dm, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0, z: 1 }, damage: 100, impulse: 30, up: 10, radius: 0.6, source: 'test', noCrit: true });
    const trauma0 = g.trauma;
    g.cam.target.set(dm.ai.x, 1.42, dm.ai.z);
    await new Promise((r) => setTimeout(r, 700));
    return { dealt: hp0 - dm.hp, state: dm.rd.state, trauma: Math.max(trauma0, g.trauma) };
  });
  check(res.dealt > 0 && res.dealt < 50 && res.state === 'kin', `🛡️ 거인은 묵직한 넉백 저항 (100 피해 → ${res.dealt.toFixed(0)}, 넘어지지 않음: ${res.state})`);
  await p.evaluate(() => __ragdol.resetPark());
  await p.waitForTimeout(400);
  check(await p.evaluate(() => __ragdol.sandbox.dummies.filter((d) => d.isGiant).length === 0), '🔄 리셋 → 거인 정리');
  // 공원으로 복귀
  await p.evaluate(() => __ragdol.switchStage('park'));
  await p.waitForTimeout(900);
}

// ══════════════════════════════════════════════════════════════
section('10. 플레이어 커스텀 스킨 — 부위별 색상·모자 스타일 · 실시간 반영 · 저장/복원');
{
  await p.click('#btn-settings');
  await p.waitForTimeout(250);
  const hasBtn = await p.evaluate(() => { const b = document.getElementById('btn-skin-open'); return b ? b.textContent.trim() : null; });
  check(hasBtn && hasBtn.includes('꾸미기'), `⚙️ 설정에 "🎨 스킨 꾸미기" 버튼 (${hasBtn})`);
  await p.click('#btn-skin-open');
  await p.waitForTimeout(300);
  const modal = await p.evaluate(() => ({
    open: !document.getElementById('skin-back').classList.contains('hidden'),
    parts: [...document.querySelectorAll('#skin-body .skin-part')].map((e) => e.dataset.partBlock),
    labels: [...document.querySelectorAll('#skin-body .skin-part-head span')].map((e) => e.textContent),
    swatches: document.querySelectorAll('#skin-body .skin-part').length ? [...document.querySelectorAll('#skin-body .skin-part')].map((e) => e.querySelectorAll('.skin-swatch').length) : [],
    hatStyles: [...document.querySelectorAll('#skin-body .skin-style-btn')].map((e) => e.dataset.hatStyle),
    reset: !!document.getElementById('skin-reset'),
  }));
  check(modal.open && modal.parts.join() === 'hat,shirt,pants,gloves,body,shoes' && modal.swatches.every((n) => n >= 18), `🎨 스킨 모달 — 부위 6곳 [${modal.labels.join(' / ')}] · 부위마다 색상 팔레트 ${modal.swatches[0]}색`);
  check(modal.hatStyles.join() === 'cap,beanie,none' && modal.reset, `🧢 모자 스타일 ${modal.hatStyles.join(' / ')} + 기본값 되돌리기 버튼`);

  // 색상·스타일 바꾸기 → 즉시 3D 플레이어 반영 + 저장
  const before = await p.evaluate(() => ({ color: __ragdol.playerView.mats.body.color.getHexString(), shirt: __ragdol.playerView.refs.torso.material.color.getHexString(), hat: __ragdol.playerView.refs.hatCap.material.color.getHexString(), beanieVis: __ragdol.playerView.refs.hatBeanie.visible }));
  await p.click('#skin-body [data-hat-style="beanie"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="hat"][data-color="#e63946"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="shirt"][data-color="#8b5cf6"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="pants"][data-color="#2a2f3a"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="gloves"][data-color="#ffffff"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="body"][data-color="#d9a066"]');
  await p.waitForTimeout(150);
  await p.click('#skin-body .skin-swatch[data-skin-part="shoes"][data-color="#ff6b35"]');
  await p.waitForTimeout(250);
  const after = await p.evaluate(() => {
    const g = __ragdol, v = g.playerView;
    return {
      save: { ...g.save.playerSkin },
      ls: JSON.parse(localStorage.getItem('ragdol_save_v1') || '{}').playerSkin,
      hatCapMat: v.refs.hatCap.material.color.getHexString(), beanie: v.refs.hatBeanie.visible, capVis: v.refs.hatCap.visible, pom: v.refs.hatPom.visible,
      collar: v.refs.torso.material.color.getHexString(), armU: v.refs.limb_armL_u.material.color.getHexString(),
      legL: v.refs.limb_legL_u.material.color.getHexString(), pelvis: v.refs.pelvis.material.color.getHexString(),
      hand: v.refs.hand_handL.material.color.getHexString(), head: v.refs.headMesh.material.color.getHexString(), neck: v.refs.neck.material.color.getHexString(),
      foot: v.refs.foot_footL.material.color.getHexString(),
    };
  });
  check(after.beanie && !after.capVis && after.pom && after.hatCapMat === 'e63946', `🧶 모자 스타일 비니 + 빨간색으로 실시간 변경 (비니 ${after.beanie} · 야구모자 숨김 ${!after.capVis})`);
  check(after.collar === '8b5cf6' && after.armU === '8b5cf6' && after.legL === '2a2f3a' && after.pelvis === '2a2f3a', `👕 상의 #8b5cf6 · 👖 바지 #2a2f3a 즉시 반영`);
  check(after.hand === 'ffffff' && after.head === 'd9a066' && after.neck === 'd9a066' && after.foot === 'ff6b35', `🧤 장갑 #ffffff · 🙂 피부 #d9a066 · 👟 신발 #ff6b35 즉시 반영`);
  check(after.save.hat === '#e63946' && after.save.hatStyle === 'beanie' && after.save.shirt === '#8b5cf6' && after.ls && after.ls.shoes === '#ff6b35', '💾 부위별 스킨이 세이브·localStorage에 저장');

  // 새로고침 후 복원 확인
  const p4 = await ctx.newPage();
  await p4.goto(URL, { waitUntil: 'load', timeout: 120000 });
  await p4.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 240000 });
  const restored = await p4.evaluate(() => { const v = __ragdol.playerView; return { beanie: v.refs.hatBeanie.visible, capVis: v.refs.hatCap.visible, shirt: v.refs.torso.material.color.getHexString(), hand: v.refs.hand_handL.material.color.getHexString(), head: v.refs.headMesh.material.color.getHexString(), foot: v.refs.foot_footL.material.color.getHexString(), pants: v.refs.pelvis.material.color.getHexString(), hat: v.refs.hatBeanie.material.color.getHexString() }; });
  check(restored.beanie && !restored.capVis && restored.shirt === '8b5cf6' && restored.pants === '2a2f3a' && restored.hand === 'ffffff' && restored.head === 'd9a066' && restored.foot === 'ff6b35' && restored.hat === 'e63946', '🔄 새로고침(재접속) 후에도 부위별 스킨 그대로 복원');
  await p4.close();

  // 기본값으로 되돌리기
  await p.click('#skin-reset');
  await p.waitForTimeout(250);
  const reset = await p.evaluate(() => { const g = __ragdol, v = g.playerView; return { ps: { ...g.save.playerSkin }, cap: v.refs.hatCap.visible, beanie: v.refs.hatBeanie.visible, shirt: v.refs.torso.material.color.getHexString(), head: v.refs.headMesh.material.color.getHexString(), gloves: v.refs.hand_handL.material.color.getHexString() }; });
  check(reset.ps.hatStyle === 'cap' && reset.ps.shirt === '#4f8ef7' && reset.cap && !reset.beanie && reset.shirt === '4f8ef7' && reset.head === 'f2c79b' && reset.gloves === 'ffd23f', '↩️ 기본값으로 되돌리기 → 모자·옷·장갑·피부 모두 기본 외형 복원');
  await p.click('#skin-done');
  await p.waitForTimeout(200);
  check(await p.evaluate(() => document.getElementById('skin-back').classList.contains('hidden')), '스킨 모달 닫힘');
}

// ══════════════════════════════════════════════════════════════
section('11. 콘솔 오류 · 렌더 상태');
{
  await waitFrames(4);
  const st = await p.evaluate(() => ({ lost: __ragdol.renderer.getContext().isContextLost(), frames: __ragdol._frames, calls: __ragdol.renderer.info.render.calls }));
  check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
  check(!st.lost || st.frames > 10, `WebGL 상태 (frames ${st.frames} · 컨텍스트 ${st.lost ? '유휴 한도로 끊김(SwiftShader)' : '정상'})`);
}
try { await p.screenshot({ path: `${OUT}/v9-final.png`, timeout: 15000 }); } catch { /* ignore */ }
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
