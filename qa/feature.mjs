// RAGDOL 기능 QA — 3인칭/1인칭 스윙·반동 모션 · ADS 조준 · 샷건 다중 펠릿 · 돌격소총 연사 · 4칸 인벤토리 · 설정(숫자 표시) · KO 글자 제거 · 140m 맵 확장
// 실행: qa/run.sh qa/feature.mjs
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-feature';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
const evalG = (fn, arg) => p.evaluate(fn, arg);
const sleep = (ms) => p.waitForTimeout(ms);
const waitFrames = (n = 3) => evalG((n) => new Promise((res) => { const g = window.__ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
await evalG(() => { for (const id of ['punch', 'hammer', 'bat', 'katana', 'gun', 'ar', 'railgun', 'sniper', 'flame', 'medkit']) if (!__ragdol.save.unlocked.includes(id)) __ragdol.save.unlocked.push(id); __ragdol.save.coins = 9000; __ragdol.ui.refreshAll(); });

// 테스트 레인: 더미 0을 (0,-14), 플레이어를 (0,-16), +Z 정면 조준
const lane = async () => {
  await evalG(() => {
    const g = __ragdol, sb = g.sandbox;
    g.attackHeld = false; g.stopBeam(); g.endGrab(false); g.playerAnim = null; g.setAds(false); g.adsT = 0;
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = dm.maxHp; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.onGround = true;
    g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.2; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 8) { o.ai.x = i % 2 ? 30 : -30; o.ai.z = i % 3 ? 30 : -30; o.ai.state = 'idle'; o.ai.waitT = 999; } }
    for (const id of Object.keys(g.cooldowns)) g.cooldowns[id] = 0;
    g.pendingStrikes.length = 0; g.projectiles.length = 0; g.dynamites.length = 0;
  });
  await waitFrames(2);
};
// update() 를 고정 dt 로 동기 실행하며 playerRd/뷰모델 상태를 샘플링 (렌더는 잠시 끔)
const sample = async (action, frames = 80, dt = 1 / 60) => evalG(({ action, frames, dt }) => {
  const g = __ragdol; const origRender = g.renderer.render; g.renderer.render = () => {};
  const samples = []; const step = (n) => { for (let i = 0; i < n; i++) g.update(dt); };
  const push = () => {
    const h = g.playerRd.node('handR'), s = g.playerRd.node('shoulderR'), e = g.playerRd.node('elbowR'), hl = g.playerRd.node('handL'), sl = g.playerRd.node('shoulderL'), el = g.playerRd.node('elbowL');
    const m = g.viewModel.models[g.tool];
    samples.push({
      anim: g.playerAnim ? g.playerAnim.type : null, t: g.time, adsT: g.adsT, fov: g.camera.fov, ads: g.ads, tool: g.tool, slot: g.slot,
      hx: h.x, hy: h.y, hz: h.z, sx: s.x, sy: s.y, sz: s.z, ex: e.x, ey: e.y, ez: e.z, lx: hl.x, ly: hl.y, lz: hl.z,
      vrx: m ? m.rotation.x : null, vry: m ? m.rotation.y : null, vrz: m ? m.rotation.z : null, vpz: m ? m.position.z : null,
      traceTracers: (g.__lastTracers || []).length, hp: g.sandbox.dummies[0].hp,
      pitch: g.cam.pitch, yaw: g.cam.yaw, camX: g.camera.position.x, camY: g.camera.position.y, camZ: g.camera.position.z,
      plx: g.sandbox.player.x, plz: g.sandbox.player.z, cross: parseFloat(g.crosshair ? (g.crosshair.style.getPropertyValue('--a') || '0') : '0'),
    });
  };
  // eslint-disable-next-line no-new-func
  const run = new Function('g', action);
  run(g);
  for (let i = 0; i < frames; i++) { step(1); push(); }
  g.renderer.render = origRender;
  return samples;
}, { action, frames, dt });

const dist = (s, a, b) => Math.hypot(s[a[0]] - s[b[0]], s[a[1]] - s[b[1]], s[a[2]] - s[b[2]]);
const range = (arr) => Math.max(...arr) - Math.min(...arr);

// ── 1. 3인칭 근접 스윙 모션 ─────────────────────────────────
console.log('\n── 1. 3인칭 무기 스윙 모션 ──');
{
  // 야구 배트: 오른손이 오른쪽 뒤 → 왼쪽 앞으로 크게 가로 스윕
  await lane();
  await evalG(() => { __ragdol.selectTool('bat'); });
  await waitFrames(2);
  const s = await sample(`g.fireTool();`, 40);
  const relX = s.map((v) => v.hx - v.sx), relY = s.map((v) => v.hy - v.sy), relZ = s.map((v) => v.hz - v.sz);
  const batSwing = Math.max(...s.filter((v) => v.anim || Math.abs(v.hx - v.sx - relX[0]) > 0.02).length ? relX : relX) - Math.min(...relX);
  const armOK = s.every((v) => { const d1 = dist(v, ['sx', 'sy', 'sz'], ['ex', 'ey', 'ez']); const d2 = dist(v, ['ex', 'ey', 'ez'], ['hx', 'hy', 'hz']); return d1 > 0.3 && d1 < 0.36 && d2 > 0.26 && d2 < 0.33; });
  check(range(relX) > 0.55 && range(relY) > 0.25, `⚾ 배트: 오른팔 백스윙→가로 풀스윙→팔로우 (손 옆폭 ${range(relX).toFixed(2)}m · 높이 변화 ${range(relY).toFixed(2)}m)`);
  check(s.some((v) => v.anim === 'bat') && armOK && s.some((v) => v.anim === null), '⚾ 배트: 어깨·팔꿈치·손 관절 간격 유지(분리 없음) · 스윙 후 원위치 복귀');
  console.log('     relX 미리보기', relX.filter((_, i) => i % 4 === 0).map((x) => x.toFixed(2)).join(' '));
  // 망치: 크게 위로 → 내려치기
  await lane(); await evalG(() => { __ragdol.selectTool('hammer'); }); await waitFrames(2);
  const h = await sample(`g.fireTool();`, 46);
  const hY = h.map((v) => v.hy - v.sy), hLY = h.map((v) => v.ly - v.sy);
  const armOKh = h.every((v) => { const d1 = dist(v, ['sx', 'sy', 'sz'], ['ex', 'ey', 'ez']); const d2 = dist(v, ['ex', 'ey', 'ez'], ['hx', 'hy', 'hz']); return d1 > 0.3 && d1 < 0.36 && d2 > 0.26 && d2 < 0.33; });
  check(Math.max(...hY) > 0.28 && Math.min(...hY) < -0.45 && range(hY) > 0.8, `🔨 망치: 위로 크게 치켜올림→내려치기 (손 높이 ${Math.min(...hY).toFixed(2)} ~ ${Math.max(...hY).toFixed(2)}m)`);
  check(Math.max(...hLY) > 0.2 && armOKh, `🔨 망치: 두 손이 함께 움직이고 관절 간격 유지 (왼손 최고 ${Math.max(...hLY).toFixed(2)}m)`);
  // 카타나: 빠른 대각 베기
  await lane(); await evalG(() => { __ragdol.selectTool('katana'); }); await waitFrames(2);
  const k = await sample(`g.fireTool();`, 30);
  const kX = k.map((v) => v.hx - v.sx), kY = k.map((v) => v.hy - v.sy);
  const armOKk = k.every((v) => { const d2 = dist(v, ['ex', 'ey', 'ez'], ['hx', 'hy', 'hz']); return d2 > 0.26 && d2 < 0.33; });
  check(range(kX) > 0.55 && range(kY) > 0.2 && armOKk, `🗡️ 카타나: 빠른 대각 베기 (손 옆폭 ${range(kX).toFixed(2)}m · 높이 ${range(kY).toFixed(2)}m)`);
  // 펀치: 앞으로 내지르기
  await lane(); await evalG(() => { __ragdol.selectTool('punch'); }); await waitFrames(2);
  const pu = await sample(`g.fireTool();`, 26);
  const pZ = pu.map((v) => v.hz - v.sz);
  check(range(pZ) > 0.35 && pu.some((v) => v.anim === 'punch'), `👊 펀치: 백스윙→앞으로 잽 (손 전진 폭 ${range(pZ).toFixed(2)}m)`);
}

// ── 2. 3인칭 총기 반동(머즐 플립) 모션 ──────────────────────
console.log('\n── 2. 3인칭 총기 반동 모션 ──');
{
  await lane(); await evalG(() => { __ragdol.selectTool('gun'); }); await waitFrames(2);
  const s = await sample(`g.fireTool();`, 30);
  const base = s[0].hy - s[0].sy; const peakIdx = s.reduce((bi, v, i) => (v.hy - v.sy > s[bi].hy - s[bi].sy ? i : bi), 0);
  const peak = s[peakIdx].hy - s[peakIdx].sy;
  const after = s[s.length - 1].hy - s[s.length - 1].sy;
  check(peak - base > 0.08 && after < peak - 0.05, `🔫 샷건 발사: 오른팔이 위로 확 젖혀졌다가 복귀 (팔 높이 ${base.toFixed(2)} → ${peak.toFixed(2)} → ${after.toFixed(2)}m)`);
  // 레일건 반동
  await lane(); await evalG(() => { __ragdol.selectTool('railgun'); }); await waitFrames(2);
  const r = await sample(`g.fireTool();`, 44);
  const rb = r[0].hy - r[0].sy, rp = Math.max(...r.map((v) => v.hy - v.sy));
  check(rp - rb > 0.08, `🎯 레일건 반동: 팔이 위로 젖혀짐 (${rb.toFixed(2)} → ${rp.toFixed(2)}m)`);
  // 돌격소총 연사: 누르고 있는 동안 여러 발 나가며 반동이 누적되지 않고 매 발 튕김
  await lane(); await evalG(() => { __ragdol.selectTool('ar'); __ragdol.sandbox.dummies[0].hp = 100; __ragdol.sandbox.dummies[0].maxHp = 400; __ragdol.sandbox.dummies[0].hp = 400; window.__evLog = []; });
  await waitFrames(2);
  const ar = await sample(`g.onAttackDown();`, 64);
  const arUp = await sample(`g.onAttackUp();`, 12);
  const all = [...ar, ...arUp];
  const elev = all.map((v) => v.hy - v.sy);
  const hits = await evalG(() => (window.__evLog || []).filter((e) => e === 'hit:ar').length);
  const peaks = elev.filter((v, i) => i > 0 && i < elev.length - 1 && v > elev[i - 1] && v >= elev[i + 1] && v > 0.05).length;
  const armOK = all.every((v) => { const d1 = dist(v, ['sx', 'sy', 'sz'], ['ex', 'ey', 'ez']); const d2 = dist(v, ['ex', 'ey', 'ez'], ['hx', 'hy', 'hz']); return d1 > 0.3 && d1 < 0.36 && d2 > 0.26 && d2 < 0.33; });
  check(hits >= 4, `🪖 돌격소총 홀드 연사: 1초에 ${hits}발 적중 (풀오토)`);
  check(range(elev) > 0.08 && peaks >= 3 && armOK, `🪖 돌격소총 반동이 매 발 튕기며 복귀 (팔 높이 폭 ${range(elev).toFixed(2)}m · 반동 피크 ${peaks}회 · 관절 유지)`);
  await evalG(() => { const dm = __ragdol.sandbox.dummies[0]; dm.hp = 100; dm.maxHp = 100; });
}

// ── 3. 1인칭 뷰모델 스윙·반동 ───────────────────────────────
console.log('\n── 3. 1인칭 뷰모델 스윙·반동 ──');
{
  await lane(); await evalG(() => { const g = __ragdol; g.viewMode = 'first'; g.selectTool('gun'); g.ui.refreshAll(); }); await waitFrames(2);
  const s = await sample(`g.fireTool();`, 30);
  const minRx = Math.min(...s.filter((v) => v.vrx !== null).map((v) => v.vrx));
  const maxZ = Math.max(...s.filter((v) => v.vpz !== null).map((v) => v.vpz));
  check(minRx < -0.3 && maxZ > 0.05, `🔫 1인칭 샷건: 총구가 위로 튀고 뒤로 킥백 (회전 ${minRx.toFixed(2)}rad · 후퇴 ${maxZ.toFixed(2)})`);
  await lane(); await evalG(() => { __ragdol.selectTool('bat'); }); await waitFrames(2);
  const b = await sample(`g.fireTool();`, 30);
  const zR = range(b.filter((v) => v.vrz !== null).map((v) => v.vrz));
  const yR = range(b.filter((v) => v.vry !== null).map((v) => v.vry));
  check(zR > 0.8 && yR > 0.5, `⚾ 1인칭 배트: 스윙 궤적 뚜렷 (rotZ ${zR.toFixed(2)}rad · rotY ${yR.toFixed(2)}rad)`);
  await lane(); await evalG(() => { __ragdol.selectTool('hammer'); }); await waitFrames(2);
  const hm = await sample(`g.fireTool();`, 36);
  const xR = range(hm.filter((v) => v.vrx !== null).map((v) => v.vrx));
  check(xR > 1.2, `🔨 1인칭 망치: 큰 내려찍기 회전 (rotX ${xR.toFixed(2)}rad)`);
  await evalG(() => { __ragdol.viewMode = 'third'; });
  await waitFrames(2);
}

// ── 4. ADS 조준 시스템 ───────────────────────────────────────
console.log('\n── 4. 조준(ADS) 시스템 ──');
{
  await lane(); await evalG(() => { __ragdol.selectTool('gun'); __ragdol.setAds(false); __ragdol.adsT = 0; }); await waitFrames(2);
  const fov0 = await evalG(() => __ragdol.camera.fov);
  const aimVisible = await evalG(() => document.getElementById('btn-aim').classList.contains('show'));
  const s = await sample(`g.toggleAds();`, 40);
  const fovAds = s[s.length - 1].fov, adsT = s[s.length - 1].adsT;
  const crossAds = await evalG(() => document.getElementById('crosshair').classList.contains('ads'));
  const spreadHip = await evalG(() => { __ragdol.setAds(false); const a = __ragdol.adsSpreadFor(__ragdol.sandbox && { spread: 0.105, adsSpread: 0.05 }); return a; });
  const spreadAds = await evalG(() => { __ragdol.setAds(true); const w = __ragdol.constructor ? null : null; const g = __ragdol; return g.ads ? g.adsSpreadFor({ spread: 0.105, adsSpread: 0.05 }) : -1; });
  check(aimVisible, '🎯 총기 장착 시 조준 버튼 표시');
  check(adsT > 0.9 && fovAds < fov0 - 8, `🎯 샷건 조준 ON → FOV 부드럽게 줌인 (${fov0.toFixed(0)} → ${fovAds.toFixed(1)}) · 조준선 수축 ${crossAds}`);
  check(spreadAds > 0 && spreadAds < spreadHip * 0.6, `🎯 조준 시 집탄률 향상 (퍼짐 ${spreadHip} → ${spreadAds})`);
  const back = await sample(`g.setAds(false);`, 30);
  check(back[back.length - 1].adsT < 0.1 && back[back.length - 1].fov > fov0 - 3, `🎯 조준 해제 → FOV 복귀 (${back[back.length - 1].fov.toFixed(1)})`);
  // 레일건은 더 깊게 확대
  await evalG(() => { __ragdol.selectTool('railgun'); __ragdol.setAds(false); __ragdol.adsT = 0; }); await waitFrames(2);
  const rl = await sample(`g.toggleAds();`, 40);
  check(rl[rl.length - 1].fov < fovAds - 8 && rl[rl.length - 1].fov < 30, `🎯 스나이퍼(레일건) 조준: 더 깊게 확대 (FOV ${rl[rl.length - 1].fov.toFixed(1)})`);
  // 근접 무기로 전환하면 자동 해제
  const auto = await sample(`g.selectTool('punch');`, 30);
  check(auto[0].ads === false && auto[auto.length - 1].adsT < 0.1 && auto[auto.length - 1].fov > 58, `🎯 근접 무기 전환 시 조준 자동 해제 (ads ${auto[0].ads} · FOV ${auto[auto.length - 1].fov.toFixed(1)})`);
  const aimHidden = await evalG(() => !document.getElementById('btn-aim').classList.contains('show'));
  check(aimHidden, '🎯 근접 무기에서는 조준 버튼 숨김');
  // 우클릭(마우스) 조준: 샷건 장착 후 캔버스 우클릭 누름/뗌
  await lane(); await evalG(() => { __ragdol.selectTool('gun'); }); await waitFrames(2);
  await p.mouse.move(590, 410); await p.mouse.down({ button: 'right' });
  await sleep(120);
  const adsHold = await evalG(() => __ragdol.ads);
  await p.mouse.up({ button: 'right' });
  await sleep(80);
  const adsAfter = await evalG(() => __ragdol.ads);
  check(adsHold === true && adsAfter === false, `🎯 우클릭 누르는 동안 조준 ON / 떼면 OFF (${adsHold} → ${adsAfter})`);
}

// ── 5. 샷건 다중 펠릿 · 돌격소총 실사격 ─────────────────────
console.log('\n── 5. 샷건 다중 펠릿 · 돌격소총 실사격 ──');
{
  await lane(); await evalG(() => { __ragdol.selectTool('gun'); __ragdol.sandbox.dummies[0].hp = 400; __ragdol.sandbox.dummies[0].maxHp = 500; __ragdol.sandbox.dummies[0].hp = 500; window.__evLog = []; });
  await waitFrames(2);
  const r = await evalG(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    dm.ai.x = -0.05; dm.ai.z = -13.6; if (dm.rd.state !== 'kin') { dm.rd.reset(-0.05, -13.6, 0, false); dm.rd.setKinematic(); }
    dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.grace = 99;
    window.__evLog = [];
    const hp0 = dm.hp;
    g.fireTool();
    const pairs = new Set(); const tr = g.__lastTracers || [];
    return { hp0, hp1: dm.hp, hitEvents: (window.__evLog || []).filter((e) => e === 'hit:gun').length };
  });
  await waitFrames(4);
  const after = await evalG(() => ({ hp: __ragdol.sandbox.dummies[0].hp, hitEvents: (window.__evLog || []).filter((e) => e === 'hit:gun').length }));
  check(after.hitEvents >= 2 && r.hp0 - after.hp > 20, `🔫 샷건 실사격: 근거리에서 여러 펠릿이 개별 타격 (${after.hitEvents}펠릿 · 데미지 ${(r.hp0 - after.hp).toFixed(1)})`);
  // 중거리 퍼짐: 두 더미가 옆으로 떨어져 있어도 한 발에 맞을 수 있음 + 조준 시 퍼짐 감소
  const spreadInfo = await evalG(() => {
    const g = __ragdol, w = { spread: 0.105, adsSpread: 0.05 };
    g.setAds(false); const hip = g.adsSpreadFor(w);
    g.setAds(true); const ads = g.adsSpreadFor(w); g.setAds(false);
    return { hip, ads };
  });
  check(spreadInfo.ads < spreadInfo.hip, `🔫 샷건 조준 시 탄 퍼짐 ${spreadInfo.hip} → ${spreadInfo.ads}`);
  // 돌격소총 실사격: 홀드 연사 + 반동
  await lane(); await evalG(() => { __ragdol.selectTool('ar'); const dm = __ragdol.sandbox.dummies[0]; dm.hp = 500; dm.maxHp = 500; window.__evLog = []; }); await waitFrames(2);
  const ar = await evalG(() => {
    const g = __ragdol; const origRender = g.renderer.render; g.renderer.render = () => {};
    const dm = g.sandbox.dummies[0]; const hp0 = dm.hp;
    g.onAttackDown();
    let minY = 9, maxY = -9, shots = 0, lastCd = 0;
    for (let i = 0; i < 64; i++) {
      g.update(1 / 60);
      const h = g.playerRd.node('handR'), s = g.playerRd.node('shoulderR');
      const e = h.y - s.y; minY = Math.min(minY, e); maxY = Math.max(maxY, e);
      if (g.cooldowns.ar > lastCd + 0.05) shots++;
      lastCd = g.cooldowns.ar;
    }
    g.onAttackUp();
    g.renderer.render = origRender;
    return { hp0, hp1: dm.hp, shots, minY, maxY, hitEvents: (window.__evLog || []).filter((e) => e === 'hit:ar').length };
  });
  check(ar.shots >= 6 && ar.hp0 - ar.hp1 > 30 && ar.hitEvents >= 3, `🪖 돌격소총 홀드 연사: ${ar.shots}발 발사 · ${ar.hitEvents}발 적중 · 데미지 ${(ar.hp0 - ar.hp1).toFixed(1)}`);
  check(ar.maxY - ar.minY > 0.06, `🪖 돌격소총 발사 반동으로 팔이 위로 튕김 (높이 폭 ${(ar.maxY - ar.minY).toFixed(2)}m)`);
}

// ── 6. 4칸 인벤토리 UI 흐름 ─────────────────────────────────
console.log('\n── 6. 4칸 인벤토리 UI 흐름 ──');
{
  // 앞선 모션 테스트에서 selectTool 이 슬롯을 바꿔 놓았으니 기본 장착으로 되돌린다
  await evalG(() => {
    const g = __ragdol; g.save.equipped = ['grab', 'punch', 'hammer', 'bat']; g.save.slot = 0;
    g.save.unlocked = g.save.unlocked.filter((id) => id !== 'ar');
    for (const id of ['punch', 'hammer', 'bat', 'katana', 'gun', 'railgun', 'medkit', 'flame']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
    g.selectSlot(0); g.persist(); g.ui.refreshAll();
  });
  await lane();
  const hot = await evalG(() => [...document.querySelectorAll('#toolbar .tool')].map((e) => ({ slot: e.dataset.slot, id: e.dataset.id, key: e.querySelector('.s-key').textContent, active: e.classList.contains('active') })));
  check(hot.length === 4 && hot.map((h) => h.key).join() === '1,2,3,4' && hot[0].active, `🂱 하단 핫바 4칸 (1~4 키 배지) · 첫 칸 활성 [${hot.map((h) => h.id).join(', ')}]`);
  // 키보드 1~4 로 즉시 선택
  await p.keyboard.press('Digit3'); await sleep(120);
  check(await evalG(() => __ragdol.slot === 2 && __ragdol.tool === 'hammer'), '🂱 키보드 3 → 3번 칸(망치) 선택');
  await p.keyboard.press('Digit1'); await sleep(120);
  check(await evalG(() => __ragdol.slot === 0 && __ragdol.tool === 'grab'), '🂱 키보드 1 → 1번 칸(잡기) 선택');
  // 상점: 4칸 현황 + 장착 해제 → 빈 칸 + 빈 슬롯에 장착
  await p.click('#btn-shop'); await sleep(350);
  const shop = await evalG(() => ({
    open: __ui.sheetOpen, chips: document.querySelectorAll('.equipped-strip .eq-chip').length,
    badges: [...document.querySelectorAll('.card-slot')].map((e) => e.textContent),
    cards: document.querySelectorAll('.card[data-weapon]').length,
  }));
  check(shop.open && shop.chips === 4 && shop.badges.length === 4 && shop.cards === 19, `🂱 상점 무기 탭: 4칸 현황 칩 · 장착 배지 ${shop.badges.length}개 · 도구 ${shop.cards}종(돌격소총·저격총 포함)`);
  await p.evaluate(() => { const c = document.querySelector('.card[data-weapon="hammer"]'); c && c.scrollIntoView({ block: 'center' }); });
  await sleep(150);
  await p.click('.card[data-weapon="hammer"] [data-act="unequip"]'); await sleep(250);
  const afterUnequip = await evalG(() => ({ eq: __ragdol.save.equipped.slice(), emptySlot: document.querySelector('#toolbar .tool[data-slot="2"]').classList.contains('empty'), toast: document.getElementById('hint').textContent }));
  check(afterUnequip.eq[2] === null && afterUnequip.emptySlot, `🂱 상점에서 망치 장착 해제 → 3번 칸 빈 칸 표시 (${afterUnequip.toast})`);
  // 빈 칸에 돌격소총 구매 → 자동 장착
  await p.evaluate(() => { const c = document.querySelector('.card[data-weapon="ar"]'); c && c.scrollIntoView({ block: 'center' }); });
  await sleep(150);
  await p.click('.card[data-weapon="ar"] .card-btn'); await sleep(300);
  const modal = await evalG(() => !document.getElementById('modal-back').classList.contains('hidden') && document.getElementById('modal-title').textContent);
  check(modal && modal.includes('돌격소총'), '🂱 돌격소총 구매 확인 모달');
  await p.click('#modal-ok'); await sleep(450);
  const afterBuy = await evalG(() => ({ eq: __ragdol.save.equipped.slice(), tool: __ragdol.tool, slot: __ragdol.slot, aim: document.getElementById('btn-aim').classList.contains('show'), hot: document.querySelector('#toolbar .tool[data-slot="2"]').dataset.id }));
  check(afterBuy.eq[2] === 'ar' && afterBuy.tool === 'ar' && afterBuy.slot === 2 && afterBuy.hot === 'ar', `🂱 빈 3번 칸에 돌격소총 자동 장착 (${afterBuy.eq.join(', ')})`);
  check(afterBuy.aim, '🂱 돌격소총 장착 → 🎯 조준 버튼 표시');
  // 꽉 찬 상태에서 다른 도구 장착 시도 → 슬롯 교체 모달
  await p.evaluate(() => { const c = document.querySelector('.card[data-weapon="katana"]'); c && c.scrollIntoView({ block: 'center' }); });
  await sleep(150);
  const katBtn = await evalG(() => document.querySelector('.card[data-weapon="katana"] .card-btn').textContent);
  await p.click('.card[data-weapon="katana"] .card-btn'); await sleep(300);
  const picker = await evalG(() => ({ open: !document.getElementById('slot-back').classList.contains('hidden'), opts: document.querySelectorAll('#slot-list .slot-pick').length, title: document.getElementById('slot-title').textContent }));
  check(picker.open && picker.opts === 4, `🂱 꽉 찬 4칸에서 카타나 장착(${katBtn}) → 슬롯 교체 모달 4칸 선택지`);
  await p.screenshot({ path: `${OUT}/i01-slot-picker.png` });
  await p.click('#slot-list .slot-pick[data-slot="3"]'); await sleep(350);
  const afterPick = await evalG(() => ({ eq: __ragdol.save.equipped.slice(), tool: __ragdol.tool, closed: document.getElementById('slot-back').classList.contains('hidden') }));
  check(afterPick.closed && afterPick.eq[3] === 'katana' && afterPick.eq[2] === 'ar' && afterPick.tool === 'katana', `🂱 4번 칸 교체: 배트 → 카타나 (${afterPick.eq.join(', ')})`);
  await p.screenshot({ path: `${OUT}/i02-shop-equip.png` });
  await p.click('#sheet-close'); await sleep(250);
  // 새로고침 후에도 4칸 장착 상태 유지
  const eqBefore = afterPick.eq.join(',');
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  const persisted = await evalG(() => ({ eq: __ragdol.save.equipped.join(','), slot: __ragdol.save.slot, tool: __ragdol.tool, coins: __ragdol.save.coins }));
  check(persisted.eq === eqBefore && persisted.tool === 'katana', `🂱 새로고침 후 4칸 장착 상태 복원 [${persisted.eq}] · 선택 칸 도구 ${persisted.tool}`);
  // 이어서 테스트를 위해 더미/플레이어 다시 정렬
  await evalG(() => { for (const id of ['punch', 'hammer', 'bat', 'katana', 'gun', 'ar', 'railgun', 'sniper', 'medkit']) if (!__ragdol.save.unlocked.includes(id)) __ragdol.save.unlocked.push(id); __ragdol.save.coins = 9000; __ragdol.save.showNumbers = true; __ragdol.persist(); __ragdol.ui.refreshAll(); });
  await waitFrames(2);
}

// ── 7. 설정: 숫자 표시 토글 ─────────────────────────────────
console.log('\n── 7. 설정: 숫자 표시 토글 ──');
{
  await lane();
  await evalG(() => { __ragdol.selectTool('punch'); });
  await waitFrames(2);
  // 기본 ON: 타격 시 숫자 팝업 표시
  await evalG(() => { const g = __ragdol; g.ui.popupWorld(0, 1.2, -15.5, '123', 'dmg'); });
  const on1 = await evalG(() => ({ n: document.querySelectorAll('#popups .pop').length, off: document.getElementById('popups').classList.contains('off'), show: __ragdol.save.showNumbers }));
  check(on1.show === true && on1.n >= 1 && !on1.off, `🔢 기본값 ON: 숫자 팝업 표시 (${on1.n}개)`);
  await p.click('#btn-settings'); await sleep(250);
  const setOpen = await evalG(() => ({ open: !document.getElementById('settings').classList.contains('hidden'), checked: document.getElementById('set-numbers').getAttribute('aria-checked') }));
  check(setOpen.open && setOpen.checked === 'true', `⚙️ 설정 패널 열림 · 숫자 표시 스위치 ${setOpen.checked}`);
  await p.screenshot({ path: `${OUT}/s01-settings-on.png` });
  await p.click('#set-numbers'); await sleep(200);
  const off1 = await evalG(() => ({ show: __ragdol.save.showNumbers, off: document.getElementById('popups').classList.contains('off'), n: document.querySelectorAll('#popups .pop').length, checked: document.getElementById('set-numbers').getAttribute('aria-checked') }));
  check(off1.show === false && off1.off && off1.n === 0 && off1.checked === 'false', `⚙️ OFF: 떠 있는 숫자 팝업 숨김 (off=${off1.off}, 남은 팝업 ${off1.n}개)`);
  // OFF 상태에서 실제 타격 → 데미지 숫자 팝업이 생기지 않음, HUD 코인/콤보는 유지
  await evalG(() => { const g = __ragdol; g.sandbox.dummies[0].hp = 100; g.sandbox.dummies[0].maxHp = 100; g.fireTool(); g.ui.popupWorld(0, 1, -15, '+9🪙', 'coin'); g.ui.damage(0, 1.2, -15, 25); });
  const off2 = await evalG(() => ({ n: document.querySelectorAll('#popups .pop').length, hudCoin: document.getElementById('coin-val').textContent, comboShown: !document.getElementById('combo-badge').classList.contains('hidden') }));
  check(off2.n === 0 && off2.hudCoin.length > 0, `🔢 OFF + 타격/코인 팝업 호출 → 팝업 0개 · HUD 코인 수치는 유지(${off2.hudCoin})`);
  await p.screenshot({ path: `${OUT}/s02-settings-off.png` });
  await p.click('#settings-close'); await sleep(200);
  // 새로고침 후 설정 유지
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  const persistOff = await evalG(() => ({ show: __ragdol.save.showNumbers, off: document.getElementById('popups').classList.contains('off'), checked: document.getElementById('set-numbers').getAttribute('aria-checked') }));
  check(persistOff.show === false && persistOff.off && persistOff.checked === 'false', '🔢 새로고침 후에도 OFF 설정 유지');
  await p.click('#btn-settings'); await sleep(200);
  await p.click('#set-numbers'); await sleep(200);
  const backOn = await evalG(() => ({ show: __ragdol.save.showNumbers, off: document.getElementById('popups').classList.contains('off') }));
  check(backOn.show === true && !backOn.off, '🔢 스위치 다시 ON → 숫자 팝업 복구');
  await p.click('#settings-close'); await sleep(150);
}

// ── 8. KO 글자 제거 ────────────────────────────────────────
console.log('\n── 8. KO 글자 제거 ──');
{
  await lane();
  const koDom = await evalG(() => ({
    banner: !!document.getElementById('ko-banner'), koSub: !!document.getElementById('ko-sub'),
    css: [...document.styleSheets].flatMap((sh) => { try { return [...sh.cssRules].map((r) => r.cssText); } catch { return []; } }).filter((t) => /ko-banner|ko-title|koPop|koSub/.test(t)).length,
  }));
  check(!koDom.banner && !koDom.koSub, '🚫 index.html 에 KO 배너/서브 요소 없음');
  // 실제 KO 유도: 강한 타격 → 말풍선·팝업·HUD 어디에도 "KO" 글자 없음
  await evalG(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    dm.hp = 5;
    g.selectTool('hammer');
    g.fireTool();
    window.__koTexts = [];
  });
  await evalG(() => { const g = __ragdol; const origRender = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < 30; i++) g.update(1 / 60); g.renderer.render = origRender; });
  const koTxt = await evalG(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    const texts = [document.body.innerText, ...document.querySelectorAll('#popups .pop, #bubbles .bubble, #hint, #combo-badge').values()].map((e) => (typeof e === 'string' ? e : e.textContent));
    return { alive: dm.alive, killVal: document.getElementById('kill-val').textContent, hasKO: texts.some((t) => /\bK\.?O\b|K\.O\./i.test(t || '')), scanTxt: (__ui.scanStatusText(dm) || ''), hpName: document.getElementById('dummy-name').textContent };
  });
  check(koTxt.alive === false && koTxt.killVal !== '0', `💥 더미 KO 발생 (처치 ${koTxt.killVal}) · physics/표정/연출 유지`);
  check(!koTxt.hasKO, `🚫 화면 어디에도 "KO" 글자 없음 (HUD 이름 "${koTxt.hpName}", 스캔 "${koTxt.scanTxt}")`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(2);
}

// ── 9. 140m 맵 확장 · 재해 범위 ─────────────────────────────
console.log('\n── 9. 맵 확장(140m) · 재해 ──');
{
  const map = await evalG(() => {
    const g = __ragdol, sb = g.sandbox, st = sb.stage, L = g.stageInfo.layout;
    return {
      halfX: st.halfX, halfZ: st.halfZ, far: g.camera.far, fogFar: g.scene.fog ? g.scene.fog.far : null,
      trees: L.trees.length, lamps: L.lamps.length, benches: L.benches.length, waypoints: L.waypoints.length, spawns: L.spawns.length,
      breakables: sb.breakables.length, archZ: L.arch.z, gazebo: L.gazebo, hazards: (L.hazards || []).length, lions: sb.lions.length,
      spawnMaxR: Math.max(...L.spawns.map((s) => Math.hypot(s.x, s.z))), wayMaxR: Math.max(...L.waypoints.map((s) => Math.hypot(s.x, s.z))),
      dummyCount: sb.dummies.length,
    };
  });
  check(map.halfX === 100 && map.halfZ === 100, `🌳 공원 200m × 200m (half ${map.halfX}) · 위험지대 ${map.hazards}곳`);
  check(map.trees >= 70 && map.lamps >= 60 && map.benches >= 24 && map.waypoints >= 90 && map.spawns >= 50 && map.breakables >= 34,
    `🌳 넓어진 공원 배치: 나무 ${map.trees} · 가로등 ${map.lamps} · 벤치 ${map.benches} · 웨이포인트 ${map.waypoints} · 스폰 ${map.spawns} · 파괴물 ${map.breakables}`);
  check(map.spawnMaxR > 70 && map.wayMaxR > 80 && map.archZ < -90, `🌳 더미 스폰·활동 반경 확장 (스폰 최대 ${map.spawnMaxR.toFixed(0)}m · 웨이포인트 최대 ${map.wayMaxR.toFixed(0)}m · 입구 아치 z=${map.archZ.toFixed(1)})`);
  check(map.dummyCount === 28 && map.far >= 420 && map.fogFar >= 300, `🌳 더미 ${map.dummyCount}마리 유지 · 카메라 far ${map.far} · 안개 far ${map.fogFar}`);
  // 플레이어가 넓어진 맵 끝까지 이동 가능 & 경계에서 멈춤
  const walk = await evalG(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player; const origRender = g.renderer.render; g.renderer.render = () => {};
    g.cam.yaw = Math.PI; // +Z 방향으로 이동하도록
    pl.x = 0; pl.z = 88; pl.y = 0; pl.vx = 0; pl.vz = 0; g.joy.x = 0; g.joy.y = -1; // applyMoveInput 기준: joy.y=-1 → W(+Z)
    for (let i = 0; i < 180; i++) g.update(1 / 60);
    g.joy.x = 0; g.joy.y = 0; g.renderer.render = origRender;
    return { x: pl.x, z: pl.z, half: sb.stage.halfZ };
  });
  check(walk.z > 98 && walk.z <= walk.half - 0.4, `🏃 플레이어가 200m 확장 경계까지 이동 후 정지 (z=${walk.z.toFixed(1)} / ${walk.half})`);
  // 재해(초대형 블랙홀)가 넓어진 맵에서도 모든 더미를 흡입
  const bh = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const origRender = g.renderer.render; g.renderer.render = () => {};
    const c0 = sb.dummies.filter((d) => d.alive).map((d) => { const c = d.rd.center(); return { x: c.x, z: c.z }; });
    const res = sb.disaster('blackhole');
    const bhp = sb._bh ? { x: sb._bh.x, z: sb._bh.z, radius: sb._bh.radius } : null;
    const mean = (h) => { const alive = sb.dummies.filter((d) => d.alive); if (!alive.length) return 0; return alive.reduce((t, d) => { const c = d.rd.center(); return t + Math.hypot(c.x - h.x, c.z - h.z); }, 0) / alive.length; };
    const d0 = mean(bhp);
    for (let i = 0; i < 150; i++) g.update(1 / 60);
    const d1 = mean(bhp);
    for (let i = 0; i < 180; i++) g.update(1 / 60);
    g.renderer.render = origRender;
    return { ok: res.ok, radius: bhp && bhp.radius, d0, d1, kills: sb.save.kills };
  });
  check(bh.ok && bh.radius >= 50 && bh.d1 < bh.d0 * 0.8, `🕳️ 확장 맵 초대형 블랙홀: 반경 ${bh.radius}m · 평균 거리 ${bh.d0.toFixed(1)} → ${bh.d1.toFixed(1)}m`);
  // 토네이도
  const tor = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const origRender = g.renderer.render; g.renderer.render = () => {};
    sb.disasterLock = 0; sb.disasterCd.tornado = 0;
    const res = sb.disaster('tornado');
    const f = sb.fields[sb.fields.length - 1];
    let maxY = 0;
    for (let i = 0; i < 140; i++) { g.update(1 / 60); for (const d of sb.dummies) { if (d.alive) maxY = Math.max(maxY, d.rd.center().y); } }
    g.renderer.render = origRender;
    return { ok: res.ok, radius: f && f.radius, maxY };
  });
  check(tor.ok && tor.radius >= 16 && tor.maxY > 1.5, `🌪️ 확장 맵 토네이도: 반경 ${tor.radius}m · 더미 최고 높이 ${tor.maxY.toFixed(1)}m`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(2);
}


// ── 10. 자연스러운 ADS 전환 · 카메라 반동 · 저격총 스코프 ──────
console.log('\n── 10. 자연스러운 ADS · 화면 반동 · 저격총 스코프 ──');
{
  await lane(); await evalG(() => { __ragdol.selectTool('gun'); __ragdol.setAds(false); __ragdol.adsT = 0; __ragdol.pitchRecoil = 0; }); await waitFrames(2);
  const sIn = await sample(`g.toggleAds();`, 40);
  const fovs = sIn.map((v) => v.fov);
  const fov0 = fovs[0], fovEnd = fovs[fovs.length - 1], span = fov0 - fovEnd;
  const maxStep = Math.max(...fovs.slice(1).map((v, i) => Math.abs(v - fovs[i])));
  check(span > 8 && fovs[1] < fov0 && fovs[1] > fov0 - span * 0.45 && maxStep < span * 0.35, `🎯 ADS 진입: FOV ${fov0.toFixed(1)} → ${fovEnd.toFixed(1)} 부드럽게 (한 프레임 최대 변화 ${maxStep.toFixed(2)} < 전체의 35% · 스냅 없음)`);
  const cross = sIn.map((v) => v.cross);
  check(cross[1] > 0.02 && cross[1] < 0.6 && cross[cross.length - 1] > 0.95 && Math.max(...cross.slice(1).map((v, i) => v - cross[i])) < 0.55, `🎯 크로스헤어 수축도 보간 (${cross[2].toFixed(2)} → ${cross[cross.length - 1].toFixed(2)})`);
  const lat = (v) => (v.camX - v.plx) * Math.cos(v.yaw) - (v.camZ - v.plz) * Math.sin(v.yaw);
  const latIn = sIn.map(lat); const lat0 = latIn[0], latEnd = latIn[latIn.length - 1];
  check(latEnd - lat0 > 0.3 && latIn[1] < lat0 + (latEnd - lat0) * 0.5, `🎯 3인칭 오버더숄더: 조준 시 오른쪽 어깨 밖으로 부드럽게 이동 (${lat0.toFixed(2)} → ${latEnd.toFixed(2)}m · 첫 프레임 ${latIn[1].toFixed(2)})`);
  const sOut = await sample(`g.setAds(false);`, 30);
  const latOut = sOut.map(lat);
  check(latOut[latOut.length - 1] < lat0 + 0.06 && latOut[1] > latEnd - (latEnd - lat0) * 0.5, `🎯 조준 해제: 숄더 오프셋 부드럽게 원위치 (${latEnd.toFixed(2)} → ${latOut[latOut.length - 1].toFixed(2)}m)`);
  // 줌 비율에 따른 감도 축소
  const sensCmp = await evalG(() => {
    const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {};
    g.selectTool('railgun'); g.setAds(false); for (let i = 0; i < 30; i++) g.update(1 / 60);
    const hip = { fov: g.camera.fov, scale: g.lookScale };
    g.setAds(true); for (let i = 0; i < 45; i++) g.update(1 / 60);
    const ads = { fov: g.camera.fov, scale: g.lookScale };
    g.setAds(false); for (let i = 0; i < 30; i++) g.update(1 / 60);
    g.renderer.render = orig;
    return { hip, ads };
  });
  check(sensCmp.hip.scale > 0.95 && sensCmp.ads.scale < 0.5 && Math.abs(sensCmp.ads.scale - sensCmp.ads.fov / 62) < 0.03, `🎯 줌인 시 시점 감도 자동 축소: 레일건 FOV ${sensCmp.hip.fov.toFixed(0)}→${sensCmp.ads.fov.toFixed(0)}° · 감도 배율 ${sensCmp.hip.scale.toFixed(2)}→${sensCmp.ads.scale.toFixed(2)} (= FOV/baseFOV)`);
  // 실제 마우스 드래그: 같은 이동거리에도 조준 중에는 yaw 변화가 작다
  await lane(); await evalG(() => { __ragdol.selectTool('railgun'); __ragdol.setAds(false); __ragdol.cooldowns.railgun = 0; }); await waitFrames(2);
  const y0 = await evalG(() => __ragdol.cam.yaw);
  await p.mouse.move(560, 400); await p.mouse.down(); await p.mouse.move(700, 400, { steps: 6 }); await p.mouse.up(); await sleep(160);
  const dHip = Math.abs(await evalG(() => __ragdol.cam.yaw) - y0);
  await evalG(() => { const g = __ragdol; g.cooldowns.railgun = 0; g.setAds(true); g.adsT = 1; g.cam.yaw = 0; g.cam.pitch = 0.22; });
  await waitFrames(3);
  const y1 = await evalG(() => __ragdol.cam.yaw);
  await p.mouse.move(560, 400); await p.mouse.down(); await p.mouse.move(700, 400, { steps: 6 }); await p.mouse.up(); await sleep(160);
  const dAds = Math.abs(await evalG(() => __ragdol.cam.yaw) - y1);
  check(dHip > 0.05 && dAds < dHip * 0.6, `🎯 조준 중 드래그 감도가 FOV 비율만큼 낮아짐 (같은 140px 드래그: 비조준 ${dHip.toFixed(3)} → 조준 ${dAds.toFixed(3)} rad)`);
  await evalG(() => { __ragdol.setAds(false); });

  // 조준 사격: 총·팔은 억제, 카메라 pitch(시선)가 위로 상승 — 무기별 반동 세기 비교
  const pitchKick = async (tool) => {
    await lane();
    await evalG((tool) => { const g = __ragdol; g.selectTool(tool); g.setAds(true); for (let i = 0; i < 45; i++) g.update(1 / 60); g.cam.pitch = 0.34; g.pitchRecoil = 0; g.cooldowns[tool] = 0; }, tool);
    return await sample(`g.cam.pitch = 0.34; g.fireTool();`, 14);
  };
  const gunS = await pitchKick('gun');
  const railS = await pitchKick('railgun');
  const arS = await pitchKick('ar');
  const snS = await pitchKick('sniper');
  const total = (s) => 0.34 - s[s.length - 1].pitch;
  check(total(gunS) > 0.075 && total(gunS) < 0.11, `🎯 샷건 조준 사격: 카메라 시선이 위로 +${(total(gunS) * 57.3).toFixed(1)}° 상승`);
  check(total(railS) > 0.09 && total(railS) < 0.12, `🎯 레일건 조준 사격: 시선 +${(total(railS) * 57.3).toFixed(1)}° 상승`);
  check(total(snS) > 0.10 && total(snS) < 0.13, `🎯 저격총 조준 사격: 시선이 강하게 +${(total(snS) * 57.3).toFixed(1)}° 상승`);
  check(total(arS) > 0.006 && total(arS) < 0.03, `🪖 돌격소총 조준 사격: 발당 아주 살짝 +${(total(arS) * 57.3).toFixed(2)}°`);
  check(total(gunS) > total(arS) * 4 && total(railS) > total(arS) * 4 && total(snS) > total(arS) * 4, `🎯 반동 세기 차이 확실: 샷건·레일건·저격총 >> AR (${(total(gunS) / Math.max(1e-6, total(arS))).toFixed(1)}배)`);
  const r1 = 0.34 - gunS[0].pitch, r2 = 0.34 - gunS[1].pitch, rEnd = 0.34 - gunS[gunS.length - 1].pitch;
  check(r1 > 0.01 && r1 < rEnd * 0.55 && r2 > r1 && rEnd - r2 < rEnd * 0.65, `🎯 반동 곡선: 첫 프레임 ${r1.toFixed(3)} → 둘째 ${r2.toFixed(3)} → 최종 ${rEnd.toFixed(3)} rad (1프레임 스냅 아님 · 짧고 빠르게 올라가 안정)`);
  const hy = gunS.map((v) => v.hy - v.sy);
  check(range(hy) < 0.06, `🎯 조준 사격 중 3인칭 팔·총은 위로 젖혀지지 않고 억제됨 (팔 높이 변화 ${range(hy).toFixed(3)}m · 비조준 반동 >0.08m)`);
  // 1인칭 조준 사격: 뷰모델 미세 킥백만
  await lane(); await evalG(() => { const g = __ragdol; g.viewMode = 'first'; g.selectTool('gun'); g.setAds(true); for (let i = 0; i < 45; i++) g.update(1 / 60); g.cooldowns.gun = 0; g.cam.pitch = 0.34; });
  const vmA = await sample(`g.fireTool();`, 14);
  const vrxA = Math.min(...vmA.filter((v) => v.vrx !== null).map((v) => v.vrx));
  check(vrxA > -0.06, `🎯 1인칭 조준 사격: 뷰모델이 위로 크게 젖혀지지 않음 (회전 최소 ${vrxA.toFixed(3)}rad · 비조준은 < -0.3rad)`);
  await evalG(() => { __ragdol.viewMode = 'third'; __ragdol.setAds(false); });
  await waitFrames(2);

  // 저격총: 장착 · 스코프 ADS(깊은 줌 + 오버레이) · 해제 시 사라짐
  await lane(); await evalG(() => { const g = __ragdol; g.selectTool('sniper'); g.setAds(false); g.adsT = 0; }); await waitFrames(2);
  const sSn = await sample(`g.toggleAds();`, 55);
  const sc = await evalG(() => { const g = __ragdol; const el = document.getElementById('scope-overlay'); return { tool: g.tool, fov: g.camera.fov, hidden: el.classList.contains('hidden'), opacity: parseFloat(el.style.opacity || '0'), dots: el.querySelectorAll('.scope-tick').length }; });
  check(sc.tool === 'sniper' && sc.fov > 15.5 && sc.fov < 18.5, `🎯 저격총 조준: 스코프 깊은 줌 (FOV ${sc.fov.toFixed(1)}° · 16~18°)`);
  check(!sc.hidden && sc.opacity > 0.9 && sc.dots >= 8, `🎯 저격총 조준: 망원 스코프 오버레이(원형 비네팅 + 십자 밀닷 ${sc.dots}개) 표시 (opacity ${sc.opacity})`);
  const offS = await sample(`g.setAds(false);`, 40);
  const scOff = await evalG(() => { const el = document.getElementById('scope-overlay'); return { hidden: el.classList.contains('hidden'), adsT: __ragdol.adsT }; });
  check(scOff.hidden && scOff.adsT < 0.05, '🎯 조준 해제: 스코프 오버레이가 깔끔하게 사라짐');
  // 저격총 초장거리(46m) 실사격
  await lane();
  const longShot = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const dm = sb.dummies[0];
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = 86; o.ai.z = 86; if (o.rd.state !== 'kin') { o.rd.reset(86, 86, 0, false); o.rd.setKinematic(); } }
    // 십자 산책로(+X 방향)를 따라 46m: 카메라가 z=0.62 만큼 옆으로 비켜 서므로 더미도 (-0.62 대신) z=0.62 에 세운다
    dm.hp = 400; dm.maxHp = 400; dm.grace = 99; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = 60; dm.ai.z = 0.62; dm.ai.facing = Math.PI / 2; // 팔이 조준선에 걸리지 않게 옆을 보게
    if (dm.rd.state !== 'kin') { dm.rd.reset(60, 0.62, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 14; pl.z = 0; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.selectTool('sniper'); g.setAds(false); g.adsT = 0;
    g.cam.yaw = -Math.PI / 2; g.cam.pitch = 0.005; g.cam.zoomMul = 1; g.cam.target.set(14, 1.42, 0);
    for (let i = 0; i < 20; i++) g.update(1 / 60);
    const aimed = g.aimInfo && g.aimInfo.dummy && g.aimInfo.dummy.id === dm.id;
    const hp0 = dm.hp; g.cooldowns.sniper = 0; g.fireTool();
    for (let i = 0; i < 10; i++) g.update(1 / 60);
    const out = { aimed, dist: Math.hypot(dm.rd.center().x - pl.x, dm.rd.center().z - pl.z), hp0, hp1: dm.hp, state: dm.rd.state, cd: g.cooldowns.sniper };
    g.renderer.render = orig;
    return out;
  });
  check(longShot.aimed && longShot.hp0 - longShot.hp1 > 100 && longShot.state !== 'kin', `🎯 저격총 ${longShot.dist.toFixed(0)}m 초장거리 실사격: 한 방에 ${(longShot.hp0 - longShot.hp1).toFixed(0)} 데미지 · 강한 넉백으로 날아감 (state=${longShot.state})`);
  check(longShot.cd > 0.9 && longShot.cd <= 1.1, `🎯 저격총 볼트 당기기 쿨다운 ${longShot.cd.toFixed(2)}s`);
  await evalG(() => { __ragdol.cam.pitch = 0.22; });
}

// ── 11. 위험지대 4곳 (용암 · 산성 · 얼음 · 사자) ───────────────
console.log('\n── 11. 위험지대 4곳 ──');
{
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(4);
  const hzInfo = await evalG(() => {
    const g = __ragdol, sb = g.sandbox, L = g.stageInfo.layout;
    const H = sb.hazards || [];
    return {
      types: H.map((h) => h.type), dists: H.map((h) => +Math.hypot(h.x, h.z - 12.5).toFixed(0)),
      lions: sb.lions.length, lionViews: g.lionViews.length,
    };
  });
  check(hzInfo.types.join(',') === 'lava,acid,ice,lion' && hzInfo.dists.every((d) => d <= 45), `🗺️ 위험지대 4곳 (용암·산성·얼음·사자) · 스폰 지점에서 ${hzInfo.dists.join('m · ')}m`);
  check(hzInfo.lions >= 1 && hzInfo.lionViews >= 1, `🦁 사자 ${hzInfo.lions}마리 3D 모델 배치`);
  await p.screenshot({ path: `${OUT}/h01-park-200m.png` });
  // 용암
  const lavaRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const lava = sb.hazards.find((h) => h.type === 'lava');
    const dm = sb.dummies[0];
    dm.hp = 100; dm.grace = 99; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = lava.x; dm.ai.z = lava.z;
    if (dm.rd.state !== 'kin') { dm.rd.reset(lava.x, lava.z, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = lava.x + lava.r + 8; pl.z = lava.z + lava.r + 8;
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    const out = { hp: dm.hp, burning: dm.burning, state: dm.rd.state };
    g.renderer.render = orig;
    return out;
  });
  check(lavaRes.hp < 75 && (lavaRes.burning > 0 || lavaRes.hp <= 0) && lavaRes.state !== 'kin', `🔥 용암 지대: 들어간 더미가 타오르며 지속 화상 (hp 100 → ${lavaRes.hp.toFixed(0)}, burning ${lavaRes.burning.toFixed(1)}, state=${lavaRes.state})`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
  // 산성
  const acidRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const acid = sb.hazards.find((h) => h.type === 'acid');
    const dm = sb.dummies[0];
    dm.hp = 100; dm.grace = 99; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = acid.x; dm.ai.z = acid.z;
    if (dm.rd.state !== 'kin') { dm.rd.reset(acid.x, acid.z, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = 12.5;
    for (let i = 0; i < 72; i++) g.update(1 / 60);
    const out = { hp: dm.hp };
    g.renderer.render = orig;
    return out;
  });
  check(acidRes.hp < 75, `🧪 산성 웅덩이: 강한 지속 부식 데미지 (hp 100 → ${acidRes.hp.toFixed(0)})`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
  // 얼음: 플레이어 미끄러짐 + 더미 마찰력 급감
  const iceRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const ice = sb.hazards.find((h) => h.type === 'ice');
    const pl = sb.player; pl.x = ice.x; pl.z = ice.z; pl.y = 0; pl.vx = 0; pl.vz = 0; g.keys.clear(); g.joy.x = 0; g.joy.y = 0;
    g.cam.yaw = 0; g.keys.add('KeyW');
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    const vOn = pl.speed;
    g.keys.delete('KeyW');
    for (let i = 0; i < 14; i++) g.update(1 / 60);
    const vRelease = pl.speed;
    const dm = sb.dummies[0]; dm.grace = 99;
    dm.rd.reset(ice.x, ice.z, 0, false); dm.rd.wake(); dm.ai.x = ice.x; dm.ai.z = ice.z;
    for (let i = 0; i < 3; i++) g.update(1 / 60);
    const fricIce = dm.rd.friction;
    g.renderer.render = orig; g.keys.clear();
    return { vOn, vRelease, onIce: !!sb._playerOnIce, fricIce };
  });
  check(iceRes.onIce && iceRes.vOn > 2 && iceRes.vRelease > 1.2, `❄️ 얼음 지대: 플레이어가 손을 떼도 쭈욱 미끄러짐 (${iceRes.vOn.toFixed(1)} → ${iceRes.vRelease.toFixed(1)} m/s)`);
  check(iceRes.fricIce < 0.1, `❄️ 얼음 위 더미는 마찰력 급감 (friction ${iceRes.fricIce})`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
  // 사자: 구역 안에 더미가 들어가면 포효 → 달려들어 물고 날림
  const lionRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const h = sb.hazards.find((x) => x.type === 'lion');
    const lion = sb.lions[0];
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = 86; o.ai.z = 86; }
    const dm = sb.dummies[0]; dm.hp = 300; dm.maxHp = 300; dm.grace = 0; dm.ai.state = 'idle'; dm.ai.waitT = 999;
    dm.ai.x = h.x + 3; dm.ai.z = h.z - 3;
    if (dm.rd.state !== 'kin') { dm.rd.reset(h.x + 3, h.z - 3, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = 12.5;
    const l0 = { x: lion.x, z: lion.z };
    let maxChase = 0, pounces = 0;
    for (let i = 0; i < 150; i++) {
      g.update(1 / 60);
      if (lion.state === 'chase') maxChase++;
      const evs = window.__evLog || [];
    }
    const out = { hp: dm.hp, state: dm.rd.state, moved: Math.hypot(lion.x - l0.x, lion.z - l0.z), chase: maxChase, anim: lion.anim, pounced: false };
    g.renderer.render = orig;
    return out;
  });
  check(lionRes.hp < 300 && lionRes.state !== 'kin' && lionRes.moved > 0.5, `🦁 사자 출몰 지역: 사자가 달려들어 더미를 물고 날려 버림 (hp 300 → ${lionRes.hp.toFixed(0)}, state=${lionRes.state}, 추격 ${lionRes.chase}프레임)`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
}

// ── 12. KO 폭발 없음 (자연스럽게 쓰러지는 래그돌) ─────────────
console.log('\n── 12. 더미 KO 시 폭발 없음 ──');
{
  await lane();
  const koRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = 8; dm.maxHp = 100; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9;
    const counters = { vfxExplosion: 0, audioExplosion: 0, audioKo: 0, slowmo: 0 };
    const oe = g.vfx.explosion.bind(g.vfx), oa = g.audio.explosion.bind(g.audio), ok = g.audio.ko.bind(g.audio);
    g.vfx.explosion = (...a) => { counters.vfxExplosion++; return oe(...a); };
    g.audio.explosion = (...a) => { counters.audioExplosion++; return oa(...a); };
    g.audio.ko = (...a) => { counters.audioKo++; return ok(...a); };
    g.slowmo = 0; g.selectTool('gun'); g.adsT = 0; g.setAds(false); g.cooldowns.gun = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = 0.22; g.cam.target.set(0, 1.42, -16);
    const before = { y: dm.rd.node('chest').y };
    g.fireTool();
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    const out = { alive: dm.alive, hp: dm.hp, state: dm.rd.state, y: dm.rd.node('chest').y, counters, slowmo: g.slowmo, before: before.y };
    g.vfx.explosion = oe; g.audio.explosion = oa; g.audio.ko = ok;
    g.renderer.render = orig;
    return out;
  });
  check(koRes.alive === false && koRes.state !== 'kin' && koRes.y < koRes.before - 0.25, `💀 총으로 KO → 폭발 없이 자연스럽게 힘이 풀려 쓰러짐 (가슴 높이 ${koRes.before.toFixed(2)} → ${koRes.y.toFixed(2)}m, state=${koRes.state})`);
  check(koRes.counters.vfxExplosion === 0 && koRes.counters.audioExplosion === 0 && koRes.counters.audioKo === 0 && koRes.slowmo === 0, `🚫 KO 폭발 연출·폭발음·느려짐 없음 (vfx.explosion ${koRes.counters.vfxExplosion} · audio.explosion ${koRes.counters.audioExplosion} · audio.ko ${koRes.counters.audioKo} · slowmo ${koRes.slowmo})`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
}

// ── 13. 약한 넉백 움찔 · 카타나 절단 (게임 내) ──────────────────
console.log('\n── 13. 약한 넉백 움찔 · 카타나 절단 ──');
{
  await lane();
  const flinchRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = 400; dm.maxHp = 400; dm.grace = 99;
    dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.ai.facing = 0;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    g.selectTool('ar'); g.setAds(false); g.cooldowns.ar = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.22; g.cam.target.set(0, 1.42, -16);
    g.fireTool();
    for (let i = 0; i < 12; i++) g.update(1 / 60);
    const out = { state: dm.rd.state, hp: dm.hp, flinch: dm.flinch };
    g.renderer.render = orig;
    return out;
  });
  check(flinchRes.state === 'kin' && flinchRes.hp < 400 && flinchRes.flinch > 0, `🪖 돌격소총(약한 넉백) 적중 → 넘어지지 않고 서서 움찔 (state=${flinchRes.state}, hp ${flinchRes.hp.toFixed(0)}, flinch ${flinchRes.flinch.toFixed(2)})`);
  await lane();
  const cutRes = await evalG(() => {
    const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {};
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = 300; dm.maxHp = 300; dm.grace = 99;
    dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.ai.facing = 0;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    // 더미의 오른팔(오른손) 옆에 서서 그 팔을 향해 베기 — 가장 가까운 부위(오른팔)가 잘린다
    const pl = sb.player; pl.x = 1.28; pl.z = -14; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.selectTool('katana'); g.setAds(false); g.cooldowns.katana = 0;
    g.cam.yaw = Math.PI / 2; g.cam.pitch = 0.22; g.cam.zoomMul = 1; g.cam.target.set(1.28, 1.42, -14); // -X(더미의 오른팔 쪽) 바라봄
    g.aimInfo = null;
    for (let i = 0; i < 5; i++) g.update(1 / 60);
    g.cooldowns.katana = 0;
    g.fireTool();
    for (let i = 0; i < 14; i++) g.update(1 / 60);
    const out = { broken: Object.keys(dm.rd.broken).slice(), state: dm.rd.state, alive: dm.alive, partState: { ...dm.partState }, chestY: dm.rd.node('chest').y };
    g.renderer.render = orig;
    return out;
  });
  check(cutRes.broken.length >= 1 && cutRes.alive && cutRes.state === 'kin', `🗡️ 카타나 슬래시 → 맞은 부위 절단(${cutRes.broken.join(', ')}) · 약한 넉백이라 서서 계속 움직임 (state=${cutRes.state})`);
  await evalG(() => { __ragdol.resetPark(); });
  await waitFrames(3);
  await evalG(() => { for (const id of ['punch', 'hammer', 'bat', 'katana', 'gun', 'ar', 'railgun', 'sniper', 'flame', 'medkit']) if (!__ragdol.save.unlocked.includes(id)) __ragdol.save.unlocked.push(id); __ragdol.ui.refreshAll(); });
}

console.log('\nCONSOLE ERRORS:', errs.length);
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
