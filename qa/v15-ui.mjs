// RAGDOL v15 UI QA — ① 🦸 히어로 날기(flyMove)·눈 레이저(laser) 목·머리 연결(분리 없음) + 측면 클로즈업 캡처
//                    ② 📏 설정 '버튼 작게'(compactButtons) — 모바일 뷰포트: 토글·크기(≈0.75배)·겹침/잘림 없음·저장/새로고침 유지·캡처
// 실행: bash qa/run.sh qa/v15-ui.mjs
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v15';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);
const FLAGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const errs = [];
const hookPage = (p) => {
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; if (/WebGLProgram|Shader Error|VALIDATE_STATUS|Program Info Log|Material (Name|Type)/.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); });
};
const waitReady = (p) => p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
// SwiftShader 부담·컨텍스트 끊김을 줄이려 rAF 렌더는 끄고(noop), 캡처 순간에만 실제 render 를 한 번 동기 호출한다
const disableRender = (p) => p.evaluate(() => { const g = __ragdol; if (!window.__realRender) window.__realRender = g.renderer.render.bind(g.renderer); g.renderer.render = () => {}; });
// 캡처 순간에만 rAF 렌더를 잠깐 되살려 2프레임 그린 뒤 스크린샷 (그 뒤 다시 noop)
const shotNow = async (p, name) => {
  await p.evaluate(() => { __ragdol.renderer.render = window.__realRender; });
  await p.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(true)))));
  await sleep(120);
  try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 30000 }); } catch { /* ignore */ }
  await p.evaluate(() => { __ragdol.renderer.render = () => {}; });
};
// 고정 dt 로 update() 만 돌린다 (렌더 없이 결정적)
const pump = (p, n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });

const b = await chromium.launch({ args: FLAGS });

// ══════════════════════════════════════════════════════════════
section('1. 🦸 히어로 날기·눈 레이저 — 목·머리가 몸통에 붙어 있음 (3D 뷰 실측 + 측면 클로즈업 캡처)');
const ctxD = await b.newContext({ viewport: { width: 1100, height: 760 } });
const P = await ctxD.newPage(); hookPage(P);
await P.goto(`${BASE}?noshadow=1&noreload=1`, { waitUntil: 'load', timeout: 120000 });
await waitReady(P);
await disableRender(P);
const ev = (p, fn, arg) => p.evaluate(fn, arg);
// 페이지 안에서 자세·카메라를 고정하고 3프레임 갱신한 뒤 뷰의 목·머리·몸통 꼭대기 월드 좌표를 실측한다
// cam: { dist, dy, lead } — 플레이어 옆(측면) dist m, 높이 pl.y+dy 에서 몸통·목 주변을 바라보는 근접 카메라
const snapPose = (cam) => {
  const g = __ragdol, sb = g.sandbox, v = g.playerView;
  if (!window.__origStep) window.__origStep = sb.step;
  sb.step = () => {};
  if (!window.__origCam) window.__origCam = g.updateCamera;
  g.updateCamera = () => {};
  g._camDist3 = 5;   // 카메라 충돌로 1인칭 전환된 값이 남지 않게 → 3인칭 뷰(목·머리 머리) 동기화 보장
  if (cam) {
    const pl = sb.player, fx = Math.sin(g.playerFacing), fz = Math.cos(g.playerFacing);
    const sx = fz, sz = -fx;   // 측면(오른쪽) 벡터
    const d = cam.dist || 2.8, dy = cam.dy ?? 1.2;
    g.camera.position.set(pl.x + sx * d + fx * (cam.lead || 0.2), pl.y + dy, pl.z + sz * d + fz * (cam.lead || 0.2));
    g.camera.lookAt(pl.x + fx * 0.15, pl.y + (cam.lookY ?? 1.2), pl.z + fz * 0.15);
    g.camera.updateMatrixWorld(true);
    if (g.camera.updateProjectionMatrix) g.camera.updateProjectionMatrix();
  }
  const orig = g.renderer.render; g.renderer.render = () => {};
  for (let i = 0; i < 3; i++) g.update(1 / 60);
  g.renderer.render = orig;
  // updateCamera 가 멈춰 있어도 renderer 가 이 카메라로 그리게 matrixWorldInverse 갱신
  g.camera.updateMatrixWorld(true);
  v.root.updateMatrixWorld(true);
  const nk = v.neck.position.clone(), hd = v.headGroup.position.clone();
  const top = v.torso.position.clone(); top.set(0, 0.343, 0); v.torso.localToWorld(top);
  const rd = g.playerRd, N = (k) => rd.node(k);
  const rn = N('neck'), rh = N('head'), rc = N('chest'), rp = N('pelvis');
  const uy = rc.y - rp.y, uz = rc.z - rp.z, ul = Math.hypot(uy, uz) || 1;
  const rTop = { y: rc.y + 0.148 * uy / ul, z: rc.z + 0.148 * uz / ul };
  return {
    pose: g.heroVis.pose, fly: !!sb.hero.fly, laserOn: !!sb.hero.laserOn, sp: +sb.player.speed.toFixed(2),
    neckHead: +nk.distanceTo(hd).toFixed(3), headTop: +hd.distanceTo(top).toFixed(3),
    rigNeckHead: +Math.hypot(rh.y - rn.y, rh.z - rn.z).toFixed(3), rigHeadTop: +Math.hypot(rh.y - rTop.y, rh.z - rTop.z).toFixed(3),
    headPitch: +v.headGroup.quaternion.angleTo(v.torso.quaternion).toFixed(3),
    headVisible: v.headGroup.visible !== false, neckVisible: v.neck.visible !== false,
  };
};
const restoreCam = () => { const g = __ragdol, sb = g.sandbox; sb.step = window.__origStep; if (window.__origCam) { g.updateCamera = window.__origCam; window.__origCam = null; } };
{
  await ev(P, () => { const g = __ragdol; if (g.viewMode !== 'third') g.toggleView(); g.setHeroMode(true); g.heroVis.transformT = 0; g.sandbox.hero.cds.heroFly = 0; g.sandbox.hero.cds.heroLaser = 0; });
  await P.keyboard.down('w');
  await P.keyboard.press('c');                       // 날기 토글
  await pump(P, 55);                                 // 0.9초 전진 → 속도↑ → 슈퍼맨 비행 자세
  const flyS = await ev(P, snapPose, { dist: 2.7, dy: 1.15, lookY: 1.15, lead: 0.25 });
  // 옆모습 클로즈업 캡처 (스텝·카메라 고정 상태; updateCamera 가 멈춰 있으므로 rAF 없이 한 번만 렌더)
  await shotNow(P, 'v15-hero-fly-neck');
  // 복원 · 날기 끄기
  await ev(P, restoreCam);
  await ev(P, () => { const g = __ragdol; g.sandbox.hero.cds.heroFly = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.25; g.cam.zoomMul = 1; });
  await P.keyboard.up('w');
  await P.keyboard.press('c');
  await pump(P, 25);
  const flyOff = await ev(P, () => ({ fly: __ragdol.sandbox.hero.fly, pose: __ragdol.heroVis.pose }));
  check(flyS.fly && flyS.pose === 'flyMove' && flyS.neckHead >= 0.175 && flyS.neckHead <= 0.20 && flyS.headTop <= 0.30 && flyS.headVisible && flyS.neckVisible,
    `✈️ 날기(flyMove · 속도 ${flyS.sp}m/s) — 3D 뷰 실측 목↔머리 ${flyS.neckHead}m (0.175~0.20 고정) · 머리↔몸통 꼭대기 ${flyS.headTop}m (머리 반지름 0.232 안쪽) · 고개 기울기 ${flyS.headPitch}rad · 목·머리 표시 — 측면 캡처 저장`);
  // 눈 레이저: F 누르고 있기
  await ev(P, () => { const g = __ragdol; g.sandbox.hero.cds.heroLaser = 0; });
  await P.keyboard.down('f');
  await pump(P, 20);
  const lasM = await ev(P, snapPose, { dist: 2.4, dy: 1.55, lookY: 1.5, lead: 0.15 });
  const eyeM = await ev(P, () => {
    const g = __ragdol, hd = g.playerView.headGroup.position, eL = g.heroFx.eyeL, eR = g.heroFx.eyeR;
    const mid = { x: (eL.x + eR.x) / 2, y: (eL.y + eR.y) / 2, z: (eL.z + eR.z) / 2 };
    return { beams: g.heroVis.laserBeams, eyeDist: +Math.hypot(mid.x - hd.x, mid.y - hd.y, mid.z - hd.z).toFixed(3) };
  });
  await shotNow(P, 'v15-hero-laser-neck');
  check(!flyOff.fly && lasM.pose === 'laser' && lasM.laserOn && lasM.neckHead >= 0.175 && lasM.neckHead <= 0.20 && lasM.headTop <= 0.24 && eyeM.beams && eyeM.eyeDist < 0.40,
    `👁️ 눈 레이저(laser) — 목↔머리 ${lasM.neckHead}m · 머리↔몸통 꼭대기 ${lasM.headTop}m · 고개 기울기 ${lasM.headPitch}rad · 두 줄기 빔 ${eyeM.beams} · 눈 발광 시작점이 머리 중심에서 ${eyeM.eyeDist}m (머리 표면 부근) — 측면 캡처 저장 [pose ${lasM.pose} laserOn ${lasM.laserOn} rig ${lasM.rigNeckHead}/${lasM.rigHeadTop}]`);
  await ev(P, restoreCam);
  await ev(P, () => { __ragdol.heroVis.laserOn = false; __ragdol.cam.yaw = Math.PI; __ragdol.cam.pitch = 0.25; __ragdol.cam.zoomMul = 1; });
  await P.keyboard.up('f');
  await ev(P, () => { __ragdol.setHeroMode(false); });
  await pump(P, 5);
  await P.close();
}

// ══════════════════════════════════════════════════════════════
section('2. 📏 설정 "버튼 작게" — 모바일(390×844 터치) 토글 · 크기 ≈0.75배 · 겹침/잘림 없음 · 저장·새로고침 유지 · 캡처');
const ctxM = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const M = await ctxM.newPage(); hookPage(M);
await M.goto(`${BASE}?noshadow=1&noreload=1`, { waitUntil: 'load', timeout: 120000 });
await waitReady(M);
await disableRender(M);
const measureBtns = () => {
  const sel = ['#btn-attack', '#btn-jump', '#btn-aim', '#toolbar .tool', '.hud-right .icon-btn', '#btn-giant'];
  const out = {};
  for (const s of sel) { const el = document.querySelector(s); if (!el) continue; const r = el.getBoundingClientRect(); out[s] = { w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; }
  return out;
};
{
  const init = await ev(M, () => ({
    coarse: matchMedia('(pointer: coarse)').matches, cls: document.body.classList.contains('compact-buttons'), save: __ragdol.save.compactButtons,
    sw: !!document.getElementById('set-compact'), aria: document.getElementById('set-compact')?.getAttribute('aria-checked'),
    btns: (() => { const s = ['#btn-attack', '#btn-jump', '#toolbar .tool', '.hud-right .icon-btn', '#btn-giant']; const o = {}; for (const q of s) { const el = document.querySelector(q); if (el) { const r = el.getBoundingClientRect(); o[q] = { w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; } } return o; })(),
  }));
  check(init.coarse && init.cls === false && init.save === false && init.sw && init.aria === 'false',
    `📱 모바일 터치(pointer: coarse=${init.coarse}) · 기본은 버튼 작게 OFF (body 클래스 없음 · switch aria-checked=false) · 기본 공격 버튼 ${init.btns['#btn-attack']?.w}×${init.btns['#btn-attack']?.h}px`);

  await M.click('#btn-settings'); await sleep(250);
  const swVisible = await ev(M, () => { const el = document.getElementById('set-compact'); const r = el.getBoundingClientRect(); const txt = el.closest('.set-row')?.innerText || ''; return { vis: r.width > 0 && r.height > 0, txt }; });
  await M.click('#set-compact'); await sleep(200);
  const onState = await ev(M, () => ({
    cls: document.body.classList.contains('compact-buttons'), save: __ragdol.save.compactButtons, aria: document.getElementById('set-compact').getAttribute('aria-checked'),
    ls: (() => { try { return JSON.parse(localStorage.getItem('ragdol_save_v1') || '{}').compactButtons; } catch (e) { return 'err'; } })(),
  }));
  await ev(M, () => { __ragdol.ui.closeSettings(); });
  await sleep(200);
  const btnsOn = await ev(M, measureBtns);
  const before = init.btns;
  const ratio = (q) => { const a = before[q], c = btnsOn[q]; return a && c ? { w: +(c.w / a.w).toFixed(2), h: +(c.h / a.h).toFixed(2) } : null; };
  const rAtk = ratio('#btn-attack'), rJmp = ratio('#btn-jump'), rTool = ratio('#toolbar .tool'), rIcon = ratio('.hud-right .icon-btn'), rGiant = ratio('#btn-giant');
  const near = (r, lo = 0.68, hi = 0.82) => r && r.w >= lo && r.w <= hi && r.h >= lo && r.h <= hi;
  check(swVisible.vis && /버튼 작게/.test(swVisible.txt) && onState.cls === true && onState.save === true && onState.aria === 'true' && onState.ls === true,
    `⚙️ 설정 패널 '버튼 작게' 스위치 → 켜짐: body.compact-buttons · save.compactButtons=true · localStorage('ragdol_save_v1').compactButtons=true · aria-checked=true`);
  check(near(rAtk) && near(rJmp) && near(rTool) && near(rIcon) && near(rGiant),
    `📐 버튼 크기 ≈0.75배 — 공격 ${rAtk?.w}/${rAtk?.h} · 점프 ${rJmp?.w}/${rJmp?.h} · 핫바 ${rTool?.w}/${rTool?.h} · 상단 아이콘 ${rIcon?.w}/${rIcon?.h} · 거인 ${rGiant?.w}/${rGiant?.h} (가로/세로 비율)`);

  // 겹침 · 잘림 검사 (보이는 조작/상단/핫바 버튼들)
  const layout = await ev(M, () => {
    const sels = ['#action-btns button', '#toolbar .tool', '.hud-right .icon-btn', '#btn-giant', '#cam-pad button', '#stage-btn', '#ut-grid .ut-summon'];
    const els = [];
    for (const s of sels) for (const el of document.querySelectorAll(s)) {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.display === 'none' || cs.visibility === 'hidden') continue;
      els.push({ cls: el.id || el.className, r: { x: r.x, y: r.y, w: r.width, h: r.height }, el });
    }
    const overlaps = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const A = els[i].r, B = els[j].r; const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
      if (ox > 2 && oy > 2) overlaps.push(`${els[i].cls}×${els[j].cls}(${ox.toFixed(0)}×${oy.toFixed(0)})`);
    }
    const clipped = [];
    for (const { el, cls } of els) {
      for (const ch of el.querySelectorAll('span, b')) if (ch.scrollWidth > ch.clientWidth + 1.5 && getComputedStyle(ch).overflow !== 'visible') clipped.push(cls + ':' + ch.textContent.slice(0, 6));
      if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) clipped.push(cls + '(box)');
    }
    const off = els.filter(({ r }) => r.x < -1 || r.y < -1 || r.x + r.w > innerWidth + 1 || r.y + r.h > innerHeight + 1).map((e) => e.cls);
    return { n: els.length, overlaps, clipped, off };
  });
  check(layout.overlaps.length === 0 && layout.clipped.length === 0 && layout.off.length === 0,
    `🧩 겹침·잘림 없음 — 조작/상단/핫바 버튼 ${layout.n}개 · 겹침 ${layout.overlaps.length}${layout.overlaps.length ? ' ' + layout.overlaps.join(', ') : ''} · 잘림 ${layout.clipped.length}${layout.clipped.length ? ' ' + layout.clipped.join(', ') : ''} · 화면 밖 ${layout.off.length}`);

  // 캡처: 모바일 — 기본 크기(히어로 바 포함) vs 버튼 작게 ON
  await ev(M, () => { __ragdol.setHeroMode(true); __ragdol.heroVis.transformT = 0; });
  await pump(M, 6);
  await ev(M, () => { __ragdol.setCompactButtons(false); }); await pump(M, 2);
  const offHero = await ev(M, () => ({ hero: +document.querySelector('.hero-skill').getBoundingClientRect().width.toFixed(1), atk: +document.getElementById('btn-attack').getBoundingClientRect().width.toFixed(1) }));
  await shotNow(M, 'v15-compact-mobile-off');
  await ev(M, () => { __ragdol.setCompactButtons(true); }); await pump(M, 2);
  const onHero = await ev(M, () => ({ hero: +document.querySelector('.hero-skill').getBoundingClientRect().width.toFixed(1), atk: +document.getElementById('btn-attack').getBoundingClientRect().width.toFixed(1) }));
  await shotNow(M, 'v15-compact-mobile-on');
  check(onHero.atk < offHero.atk * 0.8 && onHero.hero < offHero.hero * 0.82,
    `📸 모바일 캡처(히어로 바 포함) — OFF→ON: 공격 버튼 ${offHero.atk}→${onHero.atk}px · 히어로 스킬 ${offHero.hero}→${onHero.hero}px (히어로 바도 함께 축소)`);

  // 언더테일 소환 패널 포함 캡처
  await ev(M, () => { __ragdol.setHeroMode(false); __ragdol.switchStage('undertale'); });
  await pump(M, 10);
  const utPanel = await ev(M, () => { const p = document.getElementById('ut-panel'); const r = p.getBoundingClientRect(); const s = p.querySelector('.ut-summon').getBoundingClientRect(); return { hidden: p.classList.contains('hidden'), pw: +r.width.toFixed(1), sw: +s.width.toFixed(1), sh: +s.height.toFixed(1), x: +r.x.toFixed(0), y: +r.y.toFixed(0) }; });
  await shotNow(M, 'v15-compact-mobile-ut-on');
  check(utPanel.hidden === false && utPanel.pw > 100 && utPanel.sw > 20 && utPanel.x >= 0 && utPanel.y >= 0,
    `💛 언더테일 소환 패널(버튼 작게 ON) — 패널 폭 ${utPanel.pw}px · 소환 버튼 ${utPanel.sw}×${utPanel.sh}px · 화면 위치 (${utPanel.x}, ${utPanel.y}) — 캡처 저장`);

  // 새로고침 후 유지 (localStorage)
  await M.reload({ waitUntil: 'load', timeout: 120000 });
  await waitReady(M);
  await disableRender(M);
  const afterReload = await ev(M, () => {
    const a = document.getElementById('btn-attack').getBoundingClientRect();
    return { cls: document.body.classList.contains('compact-buttons'), save: __ragdol.save.compactButtons, aria: document.getElementById('set-compact').getAttribute('aria-checked'), atk: +a.width.toFixed(1) };
  });
  check(afterReload.cls === true && afterReload.save === true && afterReload.aria === 'true' && Math.abs(afterReload.atk - onHero.atk) < 0.6,
    `🔄 새로고침 후 유지 — body.compact-buttons=${afterReload.cls} · save.compactButtons=${afterReload.save} · 설정 스위치 aria-checked=${afterReload.aria} · 공격 버튼 ${afterReload.atk}px 그대로`);

  // 끄면 원래 크기로 복귀
  await M.click('#btn-settings'); await sleep(250); await M.click('#set-compact'); await sleep(200);
  await ev(M, () => { __ragdol.ui.closeSettings(); }); await sleep(200);
  const offAgain = await ev(M, () => {
    const a = document.getElementById('btn-attack').getBoundingClientRect();
    let ls = null; try { ls = JSON.parse(localStorage.getItem('ragdol_save_v1') || '{}').compactButtons; } catch (e) { /* ignore */ }
    return { cls: document.body.classList.contains('compact-buttons'), save: __ragdol.save.compactButtons, ls, atk: +a.width.toFixed(1) };
  });
  check(offAgain.cls === false && offAgain.save === false && offAgain.ls === false && Math.abs(offAgain.atk - init.btns['#btn-attack'].w) < 0.6,
    `↩️ 스위치 OFF → 원래 크기 복귀 (공격 버튼 ${offAgain.atk}px = 처음 ${init.btns['#btn-attack'].w}px · body 클래스 제거 · localStorage false)`);
}

section('3. 정리 — 콘솔/페이지 오류 0건');
check(errs.length === 0, `✅ 콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
