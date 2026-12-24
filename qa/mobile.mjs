// RAGDOL 모바일/아이패드 터치 QA — 레이아웃 · 터치 도구 · 잡기 드래그 · 확대/더블탭 방지
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-mobile';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1';
let fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });

async function open(viewport, name) {
  const ctx = await b.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log(name, 'PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log(name, 'CONSOLE', m.text().slice(0, 160)); } });
  await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 4, null, { timeout: 60000 });
  await p.waitForTimeout(500);
  return { ctx, p, errs, name };
}

async function touchDrag(p, x0, y0, x1, y1, steps = 10) {
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps, y = y0 + ((y1 - y0) * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
    await p.waitForTimeout(40);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

// ── 1. 아이패드 세로 (820×1180) ────────────────────────────
{
  const { ctx, p, errs, name } = await open({ width: 820, height: 1180 }, 'ipad');
  const meta = await p.evaluate(() => document.querySelector('meta[name=viewport]').content);
  check(/user-scalable=no/.test(meta) && /maximum-scale=1/.test(meta), 'ipad: viewport 확대 금지 메타');
  const css = await p.evaluate(() => ({ cv: getComputedStyle(document.getElementById('scene')).touchAction, body: getComputedStyle(document.body).touchAction, dvh: innerHeight, vh: visualViewport.height }));
  check(css.cv === 'none' && css.body === 'manipulation', `ipad: touch-action (canvas=${css.cv}, body=${css.body})`);
  await p.screenshot({ path: `${OUT}/ipad-portrait-boot.png` });
  // 레이아웃: 툴바가 화면 밖으로 넘치지 않고 가로 스크롤 가능
  const lay = await p.evaluate(() => { const g = __ragdol; const tb = document.getElementById('toolbar'); const hud = document.getElementById('hud').getBoundingClientRect(); const wrap = document.getElementById('toolbar-wrap').getBoundingClientRect(); const cv = g.canvas.getBoundingClientRect(); return { tbScroll: tb.scrollWidth > tb.clientWidth, tbBottom: wrap.bottom, vh: innerHeight, hudTop: hud.top, hudH: hud.height, canvas: [cv.width, cv.height], dpr: g.renderer.getPixelRatio(), aspect: g.camera.aspect }; });
  check(lay.tbScroll && lay.tbBottom <= lay.vh + 1 && lay.hudTop >= -1, `ipad: HUD/툴바 레이아웃 정상 (canvas ${lay.canvas.join('x')}, dpr ${lay.dpr}, aspect ${lay.aspect.toFixed(2)})`);
  // 도구 선택(터치 탭)
  await p.tap('.tool[data-id="hammer"]');
  await p.waitForTimeout(200);
  check(await p.evaluate(() => __ragdol.tool === 'hammer'), 'ipad: 툴바 터치로 망치 선택');
  // 더미 터치 타격
  const c = await p.evaluate(() => { const g = __ragdol; const n = g.sandbox.ragdoll.node('chest'); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: s.x, y: s.y }; });
  const hp0 = await p.evaluate(() => __ragdol.sandbox.dummy.hp);
  await p.touchscreen.tap(c.x, c.y);
  await p.waitForFunction((hp0) => __ragdol.sandbox.dummy.hp < hp0, hp0, { timeout: 12000 }).catch(() => {});
  const hp1 = await p.evaluate(() => __ragdol.sandbox.dummy.hp);
  check(hp1 < hp0, `ipad: 더미 터치 타격 성공 (hp ${hp0} → ${hp1.toFixed(1)})`);
  // 더블탭 확대 방지: 연속 두 번 탭 후에도 시각 배율 1
  const c2 = await p.evaluate(() => { const g = __ragdol; const n = g.sandbox.ragdoll.node('chest'); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: Math.min(800, Math.max(10, s.x)), y: s.y }; });
  await p.touchscreen.tap(c2.x, c2.y);
  await p.waitForTimeout(90);
  await p.touchscreen.tap(c2.x, c2.y);
  await p.waitForTimeout(500);
  const zoom = await p.evaluate(() => ({ scale: visualViewport.scale, dpr: devicePixelRatio }));
  check(zoom.scale === 1, `ipad: 더블탭 후에도 확대 안 됨 (visualViewport.scale=${zoom.scale})`);
  await p.waitForTimeout(700);
  // 잡기 드래그 (터치 드래그)
  await p.evaluate(() => __ragdol.resetDummy());
  await p.waitForFunction(() => __ragdol.sandbox.ragdoll.state === 'stand', null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector('.tool[data-id="grab"]').scrollIntoView({ inline: 'center' }));
  await p.tap('.tool[data-id="grab"]'); await p.waitForTimeout(200);
  const c3 = await p.evaluate(() => { const g = __ragdol; const n = g.sandbox.ragdoll.node('chest'); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: s.x, y: s.y }; });
  const ctr0 = await p.evaluate(() => { const c = __ragdol.sandbox.ragdoll.center(); return { x: c.x, y: c.y, z: c.z }; });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c3.x, y: c3.y, id: 1 }] });
  await p.waitForTimeout(120);
  const grabbed = await p.evaluate(() => !!__ragdol.grab);
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c3.x + i * 16, y: c3.y - i * 20, id: 1 }] }); await p.waitForTimeout(45); }
  await p.screenshot({ path: `${OUT}/ipad-portrait-grab.png` });
  for (let i = 1; i <= 3; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: c3.x + 160 - i * 30, y: c3.y - 200 + i * 40, id: 1 }] }); await p.waitForTimeout(40); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await p.waitForTimeout(300);
  const ctr1 = await p.evaluate(() => { const c = __ragdol.sandbox.ragdoll.center(); return { x: c.x, y: c.y, z: c.z }; });
  check(grabbed && Math.hypot(ctr1.x - ctr0.x, ctr1.y - ctr0.y, ctr1.z - ctr0.z) > 0.25, `ipad: 터치 드래그로 잡기·이동 (Δ=${Math.hypot(ctr1.x - ctr0.x, ctr1.y - ctr0.y, ctr1.z - ctr0.z).toFixed(2)}m)`);
  // 카메라 패드
  const yaw0 = await p.evaluate(() => __ragdol.cam.yaw);
  await p.tap('#cam-pad button[data-cam="right"]'); await p.waitForTimeout(200);
  const yaw1 = await p.evaluate(() => __ragdol.cam.yaw);
  check(Math.abs(yaw1 - yaw0) > 0.2, 'ipad: 카메라 회전 버튼');
  // 상점 시트
  await p.tap('#btn-shop'); await p.waitForTimeout(900);
  const sheet = await p.evaluate(() => { const r = document.getElementById('sheet').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight, open: window.__ui.sheetOpen }; });
  check(sheet.open && sheet.bottom <= sheet.h + 1 && sheet.top > 40, `ipad: 상점 시트 화면 안에 표시 (top ${sheet.top.toFixed(0)}, bottom ${sheet.bottom.toFixed(0)}/${sheet.h})`);
  await p.screenshot({ path: `${OUT}/ipad-portrait-shop.png` });
  await p.tap('#sheet-close'); await p.waitForTimeout(250);
  // 방 전환 시트
  await p.tap('#stage-btn'); await p.waitForTimeout(350);
  await p.screenshot({ path: `${OUT}/ipad-portrait-stages.png` });
  await p.tap('#sheet .tabs button[data-tab="stages"]').catch(() => {});
  await p.waitForTimeout(200);
  await p.tap('#sheet-body [data-act="stage"][data-id="space"]').catch(() => {});
  await p.waitForTimeout(1200);
  check(await p.evaluate(() => __ragdol.sandbox.stage.id === 'space'), 'ipad: 터치로 우주기지 전환');
  await p.waitForFunction(() => __ragdol.sandbox.ragdoll.state === 'stand', null, { timeout: 30000 }).catch(() => {});
  await p.screenshot({ path: `${OUT}/ipad-portrait-space.png` });
  check(errs.length === 0, `ipad: 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 2. 폰 세로 (390×844) ───────────────────────────────────
{
  const { ctx, p, errs } = await open({ width: 390, height: 844 }, 'phone');
  await p.screenshot({ path: `${OUT}/phone-boot.png` });
  const lay = await p.evaluate(() => {
    const g = __ragdol; const tb = document.getElementById('toolbar'); const hud = document.getElementById('hud');
    const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
    return { hud: r(hud), tb: r(document.getElementById('toolbar-wrap')), tools: document.querySelectorAll('.tool').length, overflowX: document.documentElement.scrollWidth > innerWidth + 1, aspect: g.camera.aspect, dist: g.cam.dist };
  });
  check(!lay.overflowX && lay.hud.l >= -1 && lay.hud.r <= 391, `phone: 가로 넘침 없음 · HUD 폭 ${lay.hud.r.toFixed(0)}px`);
  check(lay.tools === 14 && lay.tb.b <= 845, `phone: 도구 14개 · 툴바 하단 고정 (bottom ${lay.tb.b.toFixed(0)})`);
  // 툴바 가로 스크롤 후 맨 끝 도구 선택
  await p.evaluate(() => { const tb = document.getElementById('toolbar'); tb.scrollLeft = tb.scrollWidth; });
  await p.waitForTimeout(150);
  const lastVisible = await p.evaluate(() => { const b = document.querySelector('.tool[data-id="rocket"]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1; });
  check(lastVisible, 'phone: 툴바 스크롤로 마지막 도구(로켓) 보임');
  await p.tap('.tool[data-id="rocket"]'); await p.waitForTimeout(200);
  const lockedOpened = await p.evaluate(() => ({ locked: document.querySelector('.tool[data-id="rocket"]').classList.contains('locked'), modal: !document.getElementById('modal-back').classList.contains('hidden'), title: document.getElementById('modal-title').textContent }));
  check(lockedOpened.modal && lockedOpened.title.includes('로켓'), 'phone: 잠긴 도구 탭 → 구매 모달');
  await p.screenshot({ path: `${OUT}/phone-buy-modal.png` });
  await p.tap('#modal-ok').catch(() => {});
  await p.tap('#modal-cancel'); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.getElementById('modal-back').classList.contains('hidden')), 'phone: 모달 취소 닫힘');
  // 펀치(무료)로 타격
  await p.evaluate(() => { const tb = document.getElementById('toolbar'); tb.scrollLeft = 0; });
  await p.tap('.tool[data-id="punch"]'); await p.waitForTimeout(200);
  const c = await p.evaluate(() => { const g = __ragdol; const n = g.sandbox.ragdoll.node('chest'); const s = g.ui.screenPos(n.x, n.y, n.z); return { x: s.x, y: s.y }; });
  const hp0 = await p.evaluate(() => __ragdol.sandbox.dummy.hp);
  await p.touchscreen.tap(c.x, c.y); await p.waitForTimeout(800);
  const hp1 = await p.evaluate(() => __ragdol.sandbox.dummy.hp);
  check(hp1 < hp0, `phone: 펀치 터치 타격 (hp ${hp0} → ${hp1.toFixed(1)})`);
  await p.screenshot({ path: `${OUT}/phone-punch.png` });
  check(errs.length === 0, `phone: 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 3. 아이패드 가로 (1180×820) ────────────────────────────
{
  const { ctx, p, errs } = await open({ width: 1180, height: 820 }, 'ipad-land');
  await p.screenshot({ path: `${OUT}/ipad-landscape-boot.png` });
  const lay = await p.evaluate(() => { const tb = document.getElementById('toolbar'); const r = tb.getBoundingClientRect(); return { fits: tb.scrollWidth <= tb.clientWidth + 2, left: r.left, right: r.right, w: innerWidth }; });
  check(lay.fits, 'ipad-land: 툴바 14종 한 화면에 표시');
  // 두 손가락 핀치 줌 → 카메라 줌 (페이지 확대 아님)
  const cdp = await p.context().newCDPSession(p);
  const z0 = await p.evaluate(() => __ragdol.cam.zoomMul);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 500, y: 500, id: 1 }, { x: 680, y: 500, id: 2 }] });
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 500 - i * 12, y: 500, id: 1 }, { x: 680 + i * 12, y: 500, id: 2 }] }); await p.waitForTimeout(40); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  await p.waitForTimeout(200);
  const z = await p.evaluate(() => ({ zoomMul: __ragdol.cam.zoomMul, scale: visualViewport.scale }));
  check(z.zoomMul < z0 - 0.05 && z.scale === 1, `ipad-land: 핀치 → 게임 카메라 줌 (${z0.toFixed(2)} → ${z.zoomMul.toFixed(2)}), 페이지 확대 ${z.scale}`);
  check(errs.length === 0, `ipad-land: 오류 0건 (${errs.length})`);
  await ctx.close();
}
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
