// RAGDOL v17 QA — 🎯 석궁 ADS(1인칭·3인칭·모바일 조준 버튼) · 🪙 더미 코인 연출 제거 · 🦸 히어로 변신 위협(도망/중세 추격)
// 실행: bash qa/run.sh qa/v17.mjs   (URL=http://127.0.0.1:8877/index.html?net=local&noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v17';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);
const LAUNCH = { args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] };
const hookErr = (page, errs) => {
  page.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  page.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); });
};
const boot = async (ctx, errs) => {
  const p = await ctx.newPage();
  hookErr(p, errs);
  await p.goto(URL_LOCAL, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
  await p.evaluate(installHelpers);
  return p;
};
// 페이지 안 도우미 — 장애물 없는 빈 잔디에서 플레이어 → 앞쪽 dist m 더미 (조준선이 실제로 더미에 닿는 자리만)
function installHelpers() {
  window.__findSpot = (dist = 9, variant = 0) => {
    const g = __ragdol, sb = g.sandbox, obs = sb.obstacles, bks = sb.breakables;
    const clear = (x, z) => {
      for (const o of obs) {
        if (o.enabled === false) continue;
        if (o.box) { if (Math.abs(x - o.x) < o.hw + 1.6 && Math.abs(z - o.z) < o.hd + 1.6) return false; }
        else if (Math.hypot(x - o.x, z - o.z) < (o.r || 0) + 1.6) return false;
      }
      for (const k of bks) { if (k.alive && Math.hypot(x - k.x, z - k.z) < (k.radius || 1) + 1.2) return false; }
      return Math.abs(x) < sb.stage.halfX - 4 && Math.abs(z) < sb.stage.halfZ - 4;
    };
    const cand = [];
    for (let r = 10; r <= 130; r += 5) for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const px = Math.round(Math.cos(ang) * r), pz = Math.round(Math.sin(ang) * r) + 24;
      let ok = true;
      for (let k = 0; k <= dist; k += 0.75) if (!clear(px, pz - k)) { ok = false; break; }
      if (ok) cand.push({ px, pz, tx: px, tz: pz - dist });
    }
    if (!cand.length) return { px: 0, pz: 60, tx: 0, tz: 60 - dist };
    return cand[variant % cand.length];
  };
  window.__aimAt = (d) => {
    const g = __ragdol, c = d.rd.node('chest'), cam = g.camera.position;
    const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z, len = Math.hypot(dx, dy, dz) || 1;
    g.cam.yaw = Math.atan2(-dx, -dz);
    g.cam.pitch = Math.asin(Math.max(-1, Math.min(1, -dy / len)));
    g.cam.zoomMul = 1;
  };
  window.__aimLock = (d) => { // 카메라 → 더미 가슴을 향해 yaw/pitch 반복 보정 (1·3인칭·ADS 카메라 오프셋 모두 반영)
    const g = __ragdol;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let k = 0; k < 4; k++) { g.update(1 / 60); window.__aimAt(d); }
    g.update(1 / 60); g.renderer.render = orig;
    return !!(g.aimInfo && g.aimInfo.dummy && g.aimInfo.dummy.id === d.id);
  };
  window.__stageDuel = (dist = 9, tryAim = true) => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const d = sb.dummies[0];
    let last = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const sp = window.__findSpot(dist, attempt);
      last = sp;
      sb.dummies.forEach((x, i) => {
        if (i === 0) return;
        const px = 150 + (i % 10) * 3, pz = -90 - Math.floor(i / 10) * 3;
        x.rd.reset(px, pz, 0, false); x.rd.setKinematic(); x.ai.x = px; x.ai.z = pz; x.ai.state = 'idle'; x.ai.waitT = 999;
      });
      if (!d.alive) sb.reviveDummy(d);
      d.hp = d.maxHp = 100; d.grace = 0; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.fleeT = 0; d.ai.stuckT = 0; d.ai.exhaustT = 0; d.ai.sta = 1;
      d.rd.reset(sp.tx, sp.tz, 0, false); d.rd.setKinematic(); d.ai.x = sp.tx; d.ai.z = sp.tz; d.ai.facing = 0;
      pl.x = sp.px; pl.z = sp.pz; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.onGround = true;
      g.cam.target.set(pl.x, 1.42, pl.z); g.cam.zoomMul = 1;
      if (!tryAim) break;
      if (window.__aimLock(d)) return { ...sp, dummyId: d.id, attempts: attempt + 1 };
    }
    return { ...last, dummyId: d.id, attempts: 10 };
  };
}

const b = await chromium.launch(LAUNCH);
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const errs = [];
const p = await boot(ctx, errs);
const ev = (fn, arg) => p.evaluate(fn, arg);
// 고정 dt 로 update 만 돌린다 (렌더 생략 — SwiftShader 부담 ↓)
const pump = (n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
const shot = async (page, name, ms = 220) => { await page.waitForTimeout(ms); try { await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 20000 }); } catch { /* ignore */ } };

// ══════════════════════════════════════════════════════════════
section('1. 부팅 · v17 캐시 버스팅 · 석궁 ADS 설정 · 코인 연출 헬퍼 제거');
{
  const st = await ev(async () => {
    const g = __ragdol;
    const cfg = await import(new URL('./src/config.js?v=17', location.href).href);
    const scripts = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'));
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].map((s) => s.getAttribute('href'));
    const cb = cfg.WEAPON_BY_ID.crossbow;
    return {
      scripts, link, ads: cb.ads, kick: cb.adsKick, spread: cb.spread, adsSpread: cb.adsSpread, desc: cb.desc,
      ranged: cfg.RANGED_WEAPONS, isR: cfg.isRangedWeapon('crossbow'), bowAds: !!cfg.WEAPON_BY_ID.bow.ads, bowR: cfg.isRangedWeapon('bow'),
      coinBurst: typeof g.vfx.coinBurst, coinsPool: !!g.vfx.coins, coinPopup: typeof __ui.coinPopup,
      stage: g.sandbox.stage.id, view: g.viewMode, tool: g.tool, hasAimBtn: !!document.getElementById('btn-aim'),
    };
  });
  check(st.scripts.some((s) => /main\.js\?v=17/.test(s)) && st.link.some((s) => /styles\.css\?v=17/.test(s)), `🔖 v17 캐시 버스팅 — script ${st.scripts.find((s) => /main\.js/.test(s))} · css ${st.link[0]}`);
  check(st.ads && st.ads.fov === 46 && st.kick === 0.08 && st.adsSpread === 0 && st.isR && st.ranged.includes('crossbow') && /조준/.test(st.desc),
    `🎯 석궁 ADS: fov ${st.ads?.fov}° · adsKick ${st.kick}rad · adsSpread ${st.adsSpread} · RANGED [${st.ranged.join(',')}]`);
  check(!st.bowAds && !st.bowR, `활(bow)은 조준 미지원 유지 (bow.ads ${st.bowAds})`);
  check(st.coinBurst === 'undefined' && !st.coinsPool && st.coinPopup === 'undefined', `🪙 코인 연출 제거: vfx.coinBurst=${st.coinBurst} · vfx.coins=${st.coinsPool ? '있음' : '없음'} · ui.coinPopup=${st.coinPopup}`);
  check(st.stage === 'park' && st.view === 'third' && st.hasAimBtn, `기본 진입: 공원 · ${st.view} · 🎯 조준 버튼 존재`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🎯 1인칭 석궁 ADS — 우클릭 조준 · 줌 FOV 46° · 뷰모델 중앙 정렬 · 조준 사격 상향 반동/볼트 명중');
let duel;
{
  duel = await ev(() => {
    const g = __ragdol, sb = g.sandbox;
    // QA: 석궁(위협 무기)을 든 채로 조준 자세만 측정 — 기본 도망 AI는 섹션 5에서 따로 검증하므로 여기서는 고정
    window.__origFear = sb._fearCheck; sb._fearCheck = () => null;
    if (!g.save.unlocked.includes('crossbow')) g.save.unlocked.push('crossbow');
    g.selectTool('crossbow');
    if (g.viewMode !== 'first') g.toggleView();
    g.setAds(false);
    const sp = window.__stageDuel(9);
    return sp;
  });
  await pump(12);
  const hip = await ev(() => {
    const g = __ragdol, vm = g.viewModel, m = vm.models.crossbow, root = vm.root.position;
    return {
      tool: g.tool, view: g.viewMode, ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), aimKind: g.aimInfo?.kind, aimId: g.aimInfo?.dummy?.id,
      crossAdss: document.getElementById('crosshair').classList.contains('ads'),
      vmRot: [m.rotation.x, m.rotation.y, m.rotation.z].map((v) => +v.toFixed(3)), vmPos: [m.position.x, m.position.y, m.position.z].map((v) => +v.toFixed(3)),
      vmRoot: [root.x, root.y, root.z].map((v) => +v.toFixed(3)),
    };
  });
  check(hip.tool === 'crossbow' && hip.view === 'first' && hip.ads === false && Math.abs(hip.fov - 62) < 0.5 && !hip.crossAdss,
    `석궁 장착 · 1인칭 · 비조준 (FOV ${hip.fov}° · adsT ${hip.adsT.toFixed(2)} · 그립 y회전 ${hip.vmRot[1]})`);
  check(hip.aimKind === 'dummy' && hip.aimId === duel.dummyId, `조준선에 더미 적중 (aim ${hip.aimKind} #${hip.aimId} · 시도 ${duel.attempts}회)`);
  await shot(p, 'v17-crossbow-hip-1p', 260);

  // PC 우클릭 홀드 → ADS
  await p.mouse.move(550, 380);
  await p.mouse.down({ button: 'right' });
  await p.waitForTimeout(80);
  await pump(75);
  const ads1 = await ev(() => {
    const g = __ragdol, vm = g.viewModel, m = vm.models.crossbow, root = vm.root.position, ch = document.getElementById('crosshair');
    return {
      ads: g.ads, adsActive: g.adsActive, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), aimKind: g.aimInfo?.kind, aimId: g.aimInfo?.dummy?.id,
      crossAdss: ch.classList.contains('ads'), cssA: ch.style.getPropertyValue('--a'),
      vmRot: [m.rotation.x, m.rotation.y, m.rotation.z].map((v) => +v.toFixed(4)), vmPos: [m.position.x, m.position.y, m.position.z].map((v) => +v.toFixed(4)),
      vmRoot: [root.x, root.y, root.z].map((v) => +v.toFixed(3)), camFov: g.camera.fov,
    };
  });
  check(ads1.ads === true && ads1.adsActive === true && ads1.adsT > 0.95 && Math.abs(ads1.fov - 46) < 0.6,
    `🖱️ 우클릭 홀드 → 조준 ON (adsT ${ads1.adsT.toFixed(3)} · FOV ${ads1.fov}°)`);
  check(ads1.crossAdss && +ads1.cssA > 0.9, `🎯 크로스헤어 조준 모드 (crosshair.ads · --a ${ads1.cssA})`);
  check(Math.abs(ads1.vmRot[0]) < 1e-3 && Math.abs(ads1.vmRot[1]) < 1e-3 && Math.abs(ads1.vmRot[2]) < 1e-3 && Math.abs(ads1.vmPos[0] + 0.012) < 1e-3 && Math.abs(ads1.vmPos[1] - 0.135) < 1e-3 && Math.abs(ads1.vmRoot[0] - 0.01) < 0.02 && Math.abs(ads1.vmRoot[1] + 0.19) < 0.02 && Math.abs(ads1.vmRoot[2] + 0.78) < 0.02,
    `🎯 1인칭 뷰모델 중앙 정렬: 루트 (${ads1.vmRoot.join(', ')}) · 회전 (${ads1.vmRot.join(', ')}) · 모델 pos (${ads1.vmPos.join(', ')})`);
  check(ads1.aimKind === 'dummy' && ads1.aimId === duel.dummyId, `조준 중에도 조준선에 더미 유지 (aim ${ads1.aimKind} #${ads1.aimId})`);
  await shot(p, 'v17-crossbow-ads-1p', 260);

  // 조준 사격 — 발사 순간 미세 킥백 + 시선 상향 반동, 볼트가 조준한 더미에 명중
  const fire = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dummies[0];
    d.grace = 0;
    g.cooldowns.crossbow = 0; g.setAds(true);
    const hp0 = d.hp, pitch0 = g.cam.pitch;
    g.fireTool();
    const pr = g.projectiles[g.projectiles.length - 1];
    const res = {
      hp0, pitch0, anim: g.playerAnim && g.playerAnim.type, pitchRecoil: g.pitchRecoil, fovKick: g.fovKick,
      bolt: pr ? { kind: pr.kind, speed: Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z), x: pr.pos.x, y: pr.pos.y, z: pr.pos.z } : null,
    };
    const orig = g.renderer.render; g.renderer.render = () => {};
    let minPitch = pitch0;
    for (let i = 0; i < 60; i++) { g.update(1 / 60); minPitch = Math.min(minPitch, g.cam.pitch); }
    g.renderer.render = orig;
    res.minPitch = minPitch; res.pitchEnd = g.cam.pitch; res.hp1 = d.hp; res.alive = d.alive; res.pitchRecoilAfter = g.pitchRecoil;
    res.projLeft = g.projectiles.length;
    return res;
  });
  const recoilDeg = (fire.pitch0 - fire.minPitch) * 180 / Math.PI;
  const netUp = (fire.pitch0 - fire.pitchEnd) * 180 / Math.PI;
  check(fire.anim === 'adsRecoil' && fire.bolt && fire.bolt.kind === 'bolt' && Math.abs(fire.bolt.speed - 92) < 1 && fire.fovKick <= 2.2 * 0.22 + 0.01 && fire.pitchRecoil > 0,
    `🏹 조준 사격: 애니 ${fire.anim} · 볼트 발사(속도 ${fire.bolt?.speed.toFixed(1)}m/s) · fovKick ${fire.fovKick.toFixed(3)}`);
  check(recoilDeg > 3 && recoilDeg < 8 && Math.abs(netUp - 0.08 * 180 / Math.PI) < 0.6 && fire.pitchRecoilAfter < 1e-3,
    `📈 화면 상향 반동: 시선 pitch ${fire.pitch0.toFixed(3)} → ${fire.pitchEnd.toFixed(3)} (위로 ${netUp.toFixed(1)}° · 최대 ${recoilDeg.toFixed(1)}°) · 반동 잔여 ${fire.pitchRecoilAfter.toExponential(1)}`);
  check(fire.hp1 < fire.hp0 || !fire.alive, `🎯 볼트 명중: 9m 앞 더미 HP ${fire.hp0} → ${fire.hp1.toFixed(1)} (alive ${fire.alive} · 남은 투사체 ${fire.projLeft})`);
  await shot(p, 'v17-crossbow-ads-fire-1p', 200);

  // 우클릭 해제
  await p.mouse.up({ button: 'right' });
  await p.waitForTimeout(60);
  await pump(75);
  const off = await ev(() => { const g = __ragdol; return { ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), crossAdss: document.getElementById('crosshair').classList.contains('ads'), vmRotY: +g.viewModel.models.crossbow.rotation.y.toFixed(3), rootX: +g.viewModel.root.position.x.toFixed(3) }; });
  check(off.ads === false && off.adsT < 0.05 && off.fov > 60 && !off.crossAdss && Math.abs(off.vmRotY - 0.1) < 0.02 && off.rootX > 0.3,
    `🎯 우클릭 해제 → 비조준 복귀 (FOV ${off.fov}° · adsT ${off.adsT.toFixed(3)} · 그립 회전 y ${off.vmRotY} · root.x ${off.rootX})`);

  // Shift 홀드 ADS
  await p.keyboard.down('ShiftLeft');
  await p.waitForTimeout(60);
  await pump(50);
  const shiftOn = await ev(() => { const g = __ragdol; return { ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), canAds: g.canAds }; });
  await p.keyboard.up('ShiftLeft');
  await p.waitForTimeout(40);
  await pump(60);
  const shiftOff = await ev(() => { const g = __ragdol; return { ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2) }; });
  check(shiftOn.canAds && shiftOn.ads === true && shiftOn.adsT > 0.9 && Math.abs(shiftOn.fov - 46) < 1 && shiftOff.ads === false && shiftOff.fov > 60,
    `⌨️ Shift 홀드 조준 ON (FOV ${shiftOn.fov}°) → 떼면 해제 (FOV ${shiftOff.fov}°)`);
}

// ══════════════════════════════════════════════════════════════
section('3. 🎯 3인칭 석궁 ADS — 오버더숄더 붙기 · 팔 조준 자세 · 발사 반동');
{
  await ev(() => {
    const g = __ragdol;
    if (g.viewMode !== 'third') g.toggleView();
    g.setAds(false);
    window.__stageDuel(9);
  });
  await pump(15);
  const hip3 = await ev(() => { const g = __ragdol; g.update(1 / 60); return { view: g.viewMode, fov: +g.camera.fov.toFixed(2), dist: +g.cam.dist.toFixed(2), handVis: g.handTool.root.visible, vmVis: g.viewModel.root.visible, ads: g.ads, aim: g.aimInfo?.kind }; });
  await shot(p, 'v17-crossbow-hip-3p', 240);
  await ev(() => { const g = __ragdol; g.setAds(true); });
  await pump(70);
  await ev(() => { window.__aimLock(__ragdol.sandbox.dummies[0]); });
  await pump(3);
  const ads3 = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dummies[0];
    return { view: g.viewMode, ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), dist: +g.cam.dist.toFixed(2), handVis: g.handTool.root.visible, vmVis: g.viewModel.root.visible, aimId: g.aimInfo?.dummy?.id, dummyId: d.id };
  });
  check(hip3.view === 'third' && hip3.ads === false && hip3.handVis && !hip3.vmVis && Math.abs(hip3.fov - 62) < 0.5,
    `3인칭 비조준: FOV ${hip3.fov}° · 카메라 거리 ${hip3.dist}m · 3인칭 손 모델 표시 (aim ${hip3.aim})`);
  check(ads3.ads === true && ads3.adsT > 0.95 && Math.abs(ads3.fov - 46) < 0.6 && ads3.dist < hip3.dist * 0.75 && ads3.handVis && !ads3.vmVis,
    `🎯 3인칭 ADS: FOV ${ads3.fov}° · 카메라 ${hip3.dist} → ${ads3.dist}m (오버더숄더 붙기) · adsT ${ads3.adsT.toFixed(3)}`);
  await shot(p, 'v17-crossbow-ads-3p', 240);
  const f3 = await ev(() => {
    const g = __ragdol, d = g.sandbox.dummies[0], hp0 = d.hp, p0 = g.cam.pitch;
    d.grace = 0; g.cooldowns.crossbow = 0; g.fireTool();
    const r = { anim: g.playerAnim && g.playerAnim.type, pr: g.pitchRecoil, hp0 };
    const orig = g.renderer.render; g.renderer.render = () => {}; let minP = p0;
    for (let i = 0; i < 50; i++) { g.update(1 / 60); minP = Math.min(minP, g.cam.pitch); }
    g.renderer.render = orig;
    r.minP = minP; r.p0 = p0; r.hp1 = d.hp;
    return r;
  });
  check(f3.anim === 'adsRecoil' && f3.pr > 0 && (f3.p0 - f3.minP) > 0.03 && f3.hp1 < f3.hp0,
    `🎯 3인칭 조준 사격: 애니 ${f3.anim} · 시선 상향 ${((f3.p0 - f3.minP) * 180 / Math.PI).toFixed(1)}° · 더미 HP ${f3.hp0} → ${f3.hp1.toFixed(1)}`);
  await ev(() => { const g = __ragdol; g.setAds(false); if (g.viewMode !== 'first') g.toggleView(); const sb = g.sandbox; if (window.__origFear) sb._fearCheck = window.__origFear; });
  await pump(40);
}

// ══════════════════════════════════════════════════════════════
section('4. 🪙 더미 타격/KO 시 코인 드롭·팝업 없음 (내부 코인 잔액은 적립)');
{
  const r = await ev(() => {
    const g = __ragdol, sb = g.sandbox, ui = __ui;
    window.__popups = []; window.__toasts = [];
    if (!ui.__qaHook) {
      const op = ui.popupWorld.bind(ui), ot = ui.toast.bind(ui);
      ui.popupWorld = (x, y, z, text, kind, opts) => { window.__popups.push({ text: String(text), kind: kind || '' }); return op(x, y, z, text, kind, opts); };
      ui.toast = (t, ms) => { window.__toasts.push(String(t)); return ot(t, ms); };
      ui.__qaHook = true;
    }
    window.__stageDuel(3.2, false);
    const d = sb.dummies[0];
    g.save.showNumbers = true; // 숫자 표시 ON 상태에서도 코인 팝업이 없어야 한다
    const coins0 = g.save.coins;
    window.__evLog = [];
    for (let k = 0; k < 3 && d.alive; k++) {
      const c = d.rd.node('chest');
      sb.applyHit(d, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 45, impulse: 6, up: 1, radius: 0.4, source: 'hammer', noCrit: true });
      const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < 4; i++) g.update(1 / 60); g.renderer.render = orig;
    }
    const coins1 = g.save.coins;
    const popups = window.__popups.slice();
    const dom = [...document.querySelectorAll('#popups *')].map((e) => ({ cls: e.className, text: (e.textContent || '').trim() })).filter((x) => /coin/i.test(String(x.cls)) || /🪙/.test(x.text));
    return { coins0, coins1, alive: d.alive, hp: d.hp, popups, dom, evLog: (window.__evLog || []).slice(), toasts: window.__toasts.slice(), coinsPool: !!g.vfx.coins, coinBurst: typeof g.vfx.coinBurst };
  });
  const coinPopups = r.popups.filter((x) => x.kind === 'coin' || /🪙/.test(x.text));
  check(!r.alive && r.coins1 > r.coins0, `💀 더미 KO 완료 · 내부 코인 +${r.coins1 - r.coins0} 적립 (${r.coins0} → ${r.coins1})`);
  check(coinPopups.length === 0 && r.dom.length === 0 && !/coinb/i.test(r.evLog.join(',')),
    `🪙 코인 팝업 0건 (popupWorld ${r.popups.length}건 중 coin ${coinPopups.length} · DOM .k-coin ${r.dom.length} · 이벤트 [${[...new Set(r.evLog)].join(',')}])`);
  check(r.coinsPool === false && r.coinBurst === 'undefined' && r.toasts.every((t) => !/🪙|코인/.test(t)),
    `🪙 3D 코인 풀/버스트 없음 · 토스트에 코인 표기 없음 (토스트 ${r.toasts.length}건)`);
}

// ══════════════════════════════════════════════════════════════
section('5. 🦸 히어로 변신 위협 — 공원 더미 도망 · 중세시대 마을 기사 추격 · 해제 시 배회');
{
  const r1 = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    window.__stageDuel(7, false);
    g.selectTool('hero_pill');
    g.setHeroMode(false);
    const d = sb.dummies[0];
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 20; i++) g.update(1 / 60);
    const pre = { state: d.ai.state, kind: d.ai.threatKind };
    g.setHeroMode(true);
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    const mid = { state: d.ai.state, kind: d.ai.threatKind, z: d.ai.z, z0: d.ai.z };
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    mid.z1 = d.ai.z;
    const dz = d.ai.z - pl.z;
    g.setHeroMode(false);
    for (let i = 0; i < 210; i++) g.update(1 / 60);
    const after = { state: d.ai.state };
    g.renderer.render = orig;
    return { hero: sb.hero.on, pre, mid, after, tool: g.tool, dz: +dz.toFixed(1) };
  });
  check(r1.pre.state !== 'flee' && r1.mid.state === 'flee' && r1.mid.kind === 'gunFear' && (r1.mid.z1 < r1.mid.z - 0.8),
    `🦸 공원: 미변신 ${r1.pre.state} → 히어로 변신 flee(${r1.mid.kind}) · z ${r1.mid.z.toFixed(1)} → ${r1.mid.z1.toFixed(1)} (도망 · 플레이어와 ${r1.dz}m)`);
  check(r1.after.state !== 'flee', `🧪 히어로 해제 → 평소 배회 복귀 (상태 ${r1.after.state})`);

  await ev(() => { const g = __ragdol; g.setHeroMode(false); g.switchStage('medieval_village'); window.__evLog = []; });
  await pump(20);
  const m = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const orig = g.renderer.render; g.renderer.render = () => {};
    let i = 0; while (i < 440 && !sb.dummies.every((d) => d.rd.state === 'kin')) { g.update(1 / 60); i++; }
    g.renderer.render = orig;
    sb.dummies.forEach((d, k) => { if (k > 0) { const x = 92 * Math.cos(k), z = 92 * Math.sin(k); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; } });
    const d = sb.dummies[0];
    d.rd.reset(12, 10, 0, false); d.rd.setKinematic(); d.ai.x = 12; d.ai.z = 10; d.ai.state = 'idle'; d.ai.waitT = 999; d.knightAggroT = 0; d.mounted = false; d.hp = d.maxHp = 100;
    pl.x = 0; pl.z = 0; pl.hp = 100;
    g.selectTool('hero_pill');
    g.setHeroMode(false);
    const r = { stage: sb.stage.id, n: sb.dummies.length };
    const o2 = g.renderer.render; g.renderer.render = () => {};
    for (let t = 0; t < 45; t++) g.update(1 / 60);
    r.pre = d.ai.state;
    g.setHeroMode(true);
    window.__evLog = [];
    let minD = 99;
    for (let t = 0; t < 60 * 5; t++) { g.update(1 / 60); minD = Math.min(minD, Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z)); }
    r.mid = { state: d.ai.state, alive: d.alive };
    r.minD = +minD.toFixed(2); r.log = (window.__evLog || []).slice();
    g.setHeroMode(false);
    for (let t = 0; t < 160; t++) g.update(1 / 60);
    r.after = d.ai.state;
    g.renderer.render = o2;
    return r;
  });
  check(m.stage === 'medieval_village' && m.pre !== 'knightChase' && m.mid.state === 'knightChase' && m.minD <= 2.5 && !m.log.some((x) => /flee/.test(x)),
    `🛡️ 중세: 미변신 ${m.pre} → 히어로 변신 knightChase (최단거리 ${m.minD}m · 이벤트 [${[...new Set(m.log)].filter((x) => /knight|flee|playerHurt/.test(x)).join(',')}])`);
  check(m.after !== 'knightChase', `🧪 히어로 해제 → 기사 추격 중단 (상태 ${m.after})`);
}

// ══════════════════════════════════════════════════════════════
section('6. 콘솔/페이지 오류 0건 (데스크톱)');
console.log(`\nCONSOLE ERRORS: ${errs.length}`);
check(errs.length === 0, `데스크톱 콘솔/페이지 오류 0건 (${errs.length})`);
try { await p.close(); await ctx.close(); await b.close(); } catch { /* 이미 닫힘 */ }

// ══════════════════════════════════════════════════════════════
section('7. 📱 모바일(iPad 820×1180 터치) — 석궁 장착 시 🎯 조준 버튼 표시 · 탭 토글 ADS');
{
  const bM = await chromium.launch(LAUNCH);
  const ctxM = await bM.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: false });
  const errsM = [];
  const pM = await boot(ctxM, errsM);
  const evM = (fn, arg) => pM.evaluate(fn, arg);
  const pumpM = (n = 30, dt = 1 / 60) => pM.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
  const m0 = await evM(() => {
    const g = __ragdol, sb = g.sandbox;
    sb._fearCheck = () => null; // QA: 석궁 장착 직후 도망 대신 조준 자세만 측정
    if (!g.save.unlocked.includes('crossbow')) g.save.unlocked.push('crossbow');
    g.selectTool('crossbow');
    if (g.viewMode !== 'first') g.toggleView();
    g.setAds(false);
    const sp = window.__stageDuel(8);
    const btn = document.getElementById('btn-aim'), cs = getComputedStyle(btn), rc = btn.getBoundingClientRect();
    return { tool: g.tool, showClass: btn.classList.contains('show'), display: cs.display, vis: rc.width > 0 && rc.height > 0, rect: [Math.round(rc.x), Math.round(rc.y), Math.round(rc.width), Math.round(rc.height)], ads: g.ads, view: g.viewMode, aimId: g.aimInfo?.dummy?.id, dId: sb.dummies[0].id, att: sp.attempts };
  });
  await pumpM(15);
  check(m0.tool === 'crossbow' && m0.showClass && m0.display === 'flex' && m0.vis && m0.aimId === m0.dId,
    `📱 석궁 장착 → 🎯 조준 버튼 표시 (display ${m0.display} · ${m0.rect.join(',')}) · 조준선 더미 #${m0.aimId} (시도 ${m0.att}회)`);
  await shot(pM, 'v17-mobile-crossbow-hip', 280);
  await pM.tap('#btn-aim');
  await pM.waitForTimeout(80);
  await pumpM(70);
  const m1 = await evM(() => {
    const g = __ragdol, btn = document.getElementById('btn-aim');
    return { ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), on: btn.classList.contains('on'), pressed: btn.getAttribute('aria-pressed'), crossAdss: document.getElementById('crosshair').classList.contains('ads'), vmRotY: +g.viewModel.models.crossbow.rotation.y.toFixed(3), vmPosY: +g.viewModel.models.crossbow.position.y.toFixed(3), aimId: g.aimInfo?.dummy?.id, dId: g.sandbox.dummies[0].id };
  });
  check(m1.ads === true && m1.adsT > 0.95 && Math.abs(m1.fov - 46) < 0.6 && m1.on && m1.pressed === 'true' && m1.crossAdss,
    `📱 🎯 조준 버튼 탭 → ADS ON (FOV ${m1.fov}° · adsT ${m1.adsT.toFixed(3)} · 버튼 on · aria-pressed ${m1.pressed})`);
  check(Math.abs(m1.vmRotY) < 1e-3 && Math.abs(m1.vmPosY - 0.135) < 1e-3 && m1.aimId === m1.dId, `📱 1인칭 뷰모델 중앙 정렬 (회전 y ${m1.vmRotY} · pos.y ${m1.vmPosY}) · 조준선에 더미 #${m1.aimId}`);
  await shot(pM, 'v17-mobile-crossbow-ads', 280);
  await pM.tap('#btn-aim');
  await pM.waitForTimeout(60);
  await pumpM(70);
  const m2 = await evM(() => {
    const g = __ragdol, btn = document.getElementById('btn-aim');
    g.save.unlocked.includes('bow') || g.save.unlocked.push('bow');
    const r = { ads: g.ads, adsT: g.adsT, fov: +g.camera.fov.toFixed(2), on: btn.classList.contains('on') };
    g.selectTool('bow');
    r.bowTool = g.tool; r.bowShow = btn.classList.contains('show'); r.bowCanAds = g.canAds;
    return r;
  });
  check(m2.ads === false && m2.adsT < 0.05 && m2.fov > 60 && !m2.on, `📱 다시 탭 → ADS OFF (FOV ${m2.fov}° · adsT ${m2.adsT.toFixed(3)})`);
  check(m2.bowTool === 'bow' && m2.bowShow === false && m2.bowCanAds === false, '📱 활(bow) 선택 시 🎯 조준 버튼 숨김 · 조준 불가 (석궁만 적용)');
  check(errsM.length === 0, `📱 모바일 콘솔 오류 0건 (${errsM.length})`);
  try { await pM.close(); await ctxM.close(); await bM.close(); } catch { /* ignore */ }
}

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail === 0 ? 0 : 1);
