// RAGDOL 모바일/아이패드 터치 QA — 레이아웃(겹침 없음) · 조이스틱 이동 · 카메라 드래그 · 공격/점프 버튼 · 홀드 빔 · 더블탭/핀치 방지 · HUD/시트
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-mobile';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
let fail = 0;
const shot = async (pg, o) => { try { await pg.screenshot(o); } catch { console.log('SHOT-SKIP', o && o.path); } };
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });

const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

async function open(viewport, name, ua = UA_IPAD) {
  const ctx = await b.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1, userAgent: ua });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(e.message); console.log(name, 'PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log(name, 'CONSOLE', m.text().slice(0, 160)); } });
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 4, null, { timeout: 120000 });
  await p.waitForTimeout(600);
  await p.evaluate(() => { window.__ctxLog = []; const cv = document.getElementById('scene'); cv.addEventListener('webglcontextlost', () => window.__ctxLog.push('lost@' + __ragdol.time.toFixed(1)), true); cv.addEventListener('webglcontextrestored', () => window.__ctxLog.push('restored@' + __ragdol.time.toFixed(1)), false); });
  const cdp = await ctx.newCDPSession(p);
  return { ctx, p, errs, name, cdp };
}
const tapAt = async (cdp, x, y, holdMs = 60) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await new Promise((r) => setTimeout(r, holdMs));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const dragAt = async (cdp, x0, y0, x1, y1, steps = 8, stepMs = 45) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps, id: 1 }] });
    await new Promise((r) => setTimeout(r, stepMs));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
// 테스트 레인: 더미 0을 (-0.62,-14)에, 플레이어를 (0,-16)에, 카메라 정면(+Z)으로
const lane = async (p) => {
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox; g.attackHeld = false; g.stopBeam(); g.endGrab(false);
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = dm.maxHp; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.fleeAfterGetup = false; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; g.playerFacing = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = 0.22; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 7) { o.ai.x = i % 2 ? 26 : -26; o.ai.z = i % 3 ? 24 : -24; } }
  });
  await p.waitForFunction(() => { const g = __ragdol; return g.aimInfo && g.aimInfo.dummy && g.aimInfo.dummy.id === g.sandbox.dummies[0].id; }, null, { timeout: 8000 }).catch(() => {});
};
const layoutRects = (p) => p.evaluate(() => {
  const R = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || b.width === 0 || b.height === 0) return null; return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  return {
    vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth,
    hud: R('#hud'), toolbar: R('#toolbar'), toolbarWrap: R('#toolbar-wrap'), joy: R('#joystick'), actions: R('#action-btns'), jump: R('#btn-jump'), attack: R('#btn-attack'),
    cam: R('#cam-pad'), scan: R('#scan-panel'), hint: R('#hint'), stageBtn: R('#stage-btn'), hpWrap: R('#hp-wrap'), combo: R('#combo-badge'),
    touchDisplay: getComputedStyle(document.getElementById('touch-controls')).display,
  };
});
const overlap = (a, b2, pad = 2) => !!a && !!b2 && a.l < b2.r - pad && a.r > b2.l + pad && a.t < b2.b - pad && a.b > b2.t + pad;
const settleSheet = async (p) => { await p.waitForFunction(() => { const s = document.getElementById('sheet'); if (!s || s.classList.contains('hidden')) return true; return parseFloat(getComputedStyle(s).opacity) > 0.985; }, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(120); };
const inView = (r, L) => !r || (r.l >= -1 && r.t >= -1 && r.r <= L.vw + 1 && r.b <= L.vh + 1);

// ── 1. 아이패드 세로 (820×1180) ────────────────────────────
{
  const { ctx, p, errs, cdp } = await open({ width: 820, height: 1180 }, 'ipad');
  const meta = await p.evaluate(() => document.querySelector('meta[name=viewport]').content);
  check(/user-scalable=no/.test(meta) && /maximum-scale=1/.test(meta) && /minimum-scale=1/.test(meta) && /viewport-fit=cover/.test(meta), 'ipad: viewport 확대 금지 메타(maximum/minimum-scale=1 · user-scalable=no · viewport-fit=cover)');
  const css = await p.evaluate(() => ({ cv: getComputedStyle(document.getElementById('scene')).touchAction, body: getComputedStyle(document.body).touchAction, html: getComputedStyle(document.documentElement).touchAction, htmlAdjust: getComputedStyle(document.documentElement).webkitTextSizeAdjust, bodySel: getComputedStyle(document.body).userSelect, sheetBody: getComputedStyle(document.getElementById('sheet-body')).touchAction }));
  check(css.cv === 'none' && css.body === 'none' && css.html === 'none', `ipad: touch-action (canvas=${css.cv}, html=${css.html}, body=${css.body})`);
  check(css.sheetBody === 'pan-y' && css.bodySel === 'none' && String(css.htmlAdjust) === '100%', `ipad: text-size-adjust ${css.htmlAdjust} · user-select ${css.bodySel} · 시트 스크롤 pan-y (${css.sheetBody})`);
  // 투터치 가드: gesture 이벤트·dblclick·멀티터치 touchmove·빠른 연속 touchend 차단 + 버튼 탭 유지
  const guard = await p.evaluate(() => {
    const mk = (type, init = {}) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.assign(e, init); return e; };
    const g1 = mk('gesturestart'); document.dispatchEvent(g1);
    const g2 = mk('gesturechange'); document.dispatchEvent(g2);
    const g3 = mk('gestureend'); document.dispatchEvent(g3);
    const dbl = mk('dblclick'); document.body.dispatchEvent(dbl);
    const tm = mk('touchmove', { touches: [{}, {}] }); document.body.dispatchEvent(tm);
    const tm1 = mk('touchmove', { touches: [{}] }); document.body.dispatchEvent(tm1);
    // 빠른 연속 touchend (canvas 배경) vs 버튼
    const cv = document.getElementById('scene');
    const t1 = mk('touchend', { changedTouches: [{ clientX: 500, clientY: 400 }], touches: [] }); cv.dispatchEvent(t1);
    const t2 = mk('touchend', { changedTouches: [{ clientX: 500, clientY: 400 }], touches: [] }); cv.dispatchEvent(t2);
    const btn = document.getElementById('btn-shop');
    const b1 = mk('touchend', { changedTouches: [{ clientX: 700, clientY: 20 }], touches: [] }); btn.dispatchEvent(b1);
    const b2 = mk('touchend', { changedTouches: [{ clientX: 700, clientY: 20 }], touches: [] }); btn.dispatchEvent(b2);
    return { g1: g1.defaultPrevented, g2: g2.defaultPrevented, g3: g3.defaultPrevented, dbl: dbl.defaultPrevented, tm: tm.defaultPrevented, tm1: tm1.defaultPrevented, cvDouble: t2.defaultPrevented, btnDouble: b2.defaultPrevented };
  });
  check(guard.g1 && guard.g2 && guard.g3 && guard.dbl, `ipad: 제스처(핀치)·더블클릭 확대 차단 (gesture=${guard.g1}/${guard.g2}/${guard.g3}, dblclick=${guard.dbl})`);
  check(guard.tm === true && guard.tm1 === false, `ipad: 두 손가락 touchmove 차단 · 한 손가락은 통과 (2손가락=${guard.tm}, 1손가락=${guard.tm1})`);
  check(guard.cvDouble === true && guard.btnDouble === false, `ipad: 배경 더블탭은 차단 · 버튼 더블탭은 허용 (canvas=${guard.cvDouble}, button=${guard.btnDouble})`);
  await shot(p, { path: `${OUT}/ipad-portrait-boot.png` });
  const L = await layoutRects(p);
  check(L.touchDisplay !== 'none' && L.joy && L.attack && L.jump, 'ipad: 터치 컨트롤(조이스틱·공격·점프) 표시');
  check(inView(L.hud, L) && inView(L.toolbar, L) && inView(L.joy, L) && inView(L.actions, L) && inView(L.cam, L), 'ipad: HUD·툴바·조이스틱·공격버튼·카메라패드 모두 화면 안');
  check(!overlap(L.joy, L.toolbar) && !overlap(L.actions, L.toolbar) && !overlap(L.joy, L.actions) && !overlap(L.cam, L.actions) && !overlap(L.cam, L.toolbar) && !overlap(L.joy, L.cam) && !overlap(L.actions, L.cam), `ipad: 조이스틱·공격/점프·카메라패드·툴바 서로 겹치지 않음 (toolbar ${L.toolbar.l.toFixed(0)}–${L.toolbar.r.toFixed(0)}×${L.toolbar.t.toFixed(0)}–${L.toolbar.b.toFixed(0)}, joy ${L.joy.l.toFixed(0)}–${L.joy.r.toFixed(0)}×${L.joy.t.toFixed(0)}–${L.joy.b.toFixed(0)}, actions ${L.actions.l.toFixed(0)}–${L.actions.r.toFixed(0)}×${L.actions.t.toFixed(0)}–${L.actions.b.toFixed(0)}, cam ${L.cam.l.toFixed(0)}–${L.cam.r.toFixed(0)}×${L.cam.t.toFixed(0)}–${L.cam.b.toFixed(0)})`);
  check(!overlap(L.hud, L.toolbar) && !overlap(L.stageBtn, L.hpWrap), 'ipad: 상단 HUD(코인/처치/더미 · 맵/체력) 겹침 없음');
  check(L.sw <= L.vw + 1, 'ipad: 가로 스크롤 넘침 없음');
  // 맵/체력 줄이 상단 아이콘과 겹치지 않는지
  const topRow = await p.evaluate(() => { const ids = ['coin-val', 'kill-val', 'alive-val', 'btn-scan', 'btn-event', 'btn-view', 'btn-shop', 'btn-revive', 'btn-reset', 'btn-settings', 'btn-mute']; const out = []; for (const id of ids) { const el = document.getElementById(id); if (!el) continue; const r = el.closest('button') || el.parentElement; const b = r.getBoundingClientRect(); out.push({ id, l: b.left, r: b.right, t: b.top, b: b.bottom }); } const sb = document.getElementById('stage-btn').getBoundingClientRect(), hp = document.getElementById('hp-wrap').getBoundingClientRect(); return { out, sb: { l: sb.left, r: sb.right, t: sb.top, b: sb.bottom }, hp: { l: hp.left, r: hp.right, t: hp.top, b: hp.bottom } }; });
  const overlapTop = overlap(topRow.sb, topRow.hp);
  let hitTop = overlapTop;
  for (const a of topRow.out) for (const c of [...topRow.out]) { if (a === c) continue; if (overlap(a, c, 3)) hitTop = true; }
  for (const a of topRow.out) if (overlap(a, topRow.sb, 2) || overlap(a, topRow.hp, 2)) hitTop = true;
  check(!hitTop, 'ipad: 상단 1행(코인·처치·더미 + 아이콘 8개)과 2행(맵·체력) 겹침 없음');
  // 7칸 핫바: 슬롯 7개가 한 줄·한 화면에 들어오고 가로 스크롤 없음
  const slotInfo = await p.evaluate(() => { const tb = document.getElementById('toolbar'); const els = [...document.querySelectorAll('#toolbar .tool')]; return { n: els.length, slots: els.map((e) => e.dataset.slot), ids: els.map((e) => e.dataset.id), overflow: tb.scrollWidth > tb.clientWidth + 2, keys: els.map((e) => e.querySelector('.s-key')?.textContent), rows: new Set(els.map((e) => e.offsetTop)).size, minW: Math.min(...els.map((e) => e.getBoundingClientRect().width)) }; });
  check(slotInfo.n === 7 && slotInfo.keys.join() === '1,2,3,4,5,6,7' && slotInfo.ids.join() === 'grab,punch,hammer,bat,medkit,,' && !slotInfo.overflow && slotInfo.rows === 1 && slotInfo.minW >= 36, `ipad: 7칸 핫바 [${slotInfo.ids.join(', ')}] · 키 1~7 · ${slotInfo.rows}줄 · 최소 폭 ${slotInfo.minW.toFixed(0)}px · 가로 넘침 없음`);
  const giantBtn = await p.evaluate(() => { const b = document.getElementById('btn-giant').getBoundingClientRect(); const tb = document.getElementById('toolbar').getBoundingClientRect(); const ov = !(b.right < tb.left || b.left > tb.right || b.bottom < tb.top || b.top > tb.bottom); return { inView: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, text: document.getElementById('btn-giant').textContent.trim(), overlapToolbar: ov }; });
  check(giantBtn.inView && giantBtn.text.includes('거인 소환') && !giantBtn.overlapToolbar, `ipad: 🗿 거인 소환 버튼 화면 안 · 툴바와 안 겹침`);

  // 도구 터치 선택 (2번 칸 = 망치)
  await p.tap('.tool[data-slot="2"]'); await p.waitForTimeout(250);
  check(await p.evaluate(() => __ragdol.tool === 'hammer' && __ragdol.slot === 2), 'ipad: 툴바 터치로 3번 칸 🔨 망치 선택');
  // 조이스틱 이동
  await lane(p);
  const p0 = await p.evaluate(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z }));
  const jc = await p.evaluate(() => { const b = document.getElementById('joystick').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jc.x, y: jc.y, id: 1 }] });
  for (let i = 1; i <= 5; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jc.x, y: jc.y - i * jc.r * 0.25, id: 1 }] }); await p.waitForTimeout(60); }
  await p.waitForTimeout(700);
  const p1 = await p.evaluate(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z, joy: { ...__ragdol.joy } }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(250);
  check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.5, `ipad: 조이스틱 밀어 이동 (Δ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)}m, joy.y=${p1.joy.y.toFixed(2)})`);
  check(await p.evaluate(() => Math.hypot(__ragdol.joy.x, __ragdol.joy.y) < 0.05), 'ipad: 조이스틱 손을 떼면 중립 복귀');
  // 빈 화면 드래그 → 카메라 회전
  const yaw0 = await p.evaluate(() => __ragdol.cam.yaw);
  await dragAt(cdp, 560, 420, 680, 440, 6);
  await p.waitForTimeout(200);
  const yaw1 = await p.evaluate(() => __ragdol.cam.yaw);
  check(Math.abs(yaw1 - yaw0) > 0.2, `ipad: 빈 화면 드래그로 카메라 회전 (${yaw0.toFixed(2)} → ${yaw1.toFixed(2)})`);
  // 공격 버튼(망치) 탭 → 더미 타격
  await lane(p);
  const hp0 = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  const ab = await p.evaluate(() => { const b = document.getElementById('btn-attack').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await tapAt(cdp, ab.x, ab.y, 80);
  await p.waitForFunction((hp0) => { const dm = __ragdol.sandbox.dummies[0]; return dm.hp < hp0 - 5 || !dm.alive; }, hp0, { timeout: 15000 }).catch(() => {});
  const hp1 = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  check(hp1 < hp0 - 5, `ipad: 공격 버튼 탭 + 망치 타격 (hp ${hp0.toFixed(0)} → ${hp1.toFixed(1)})`);
  await shot(p, { path: `${OUT}/ipad-portrait-attack.png` });
  // 점프 버튼
  await lane(p);
  const jb = await p.evaluate(() => { const b = document.getElementById('btn-jump').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await tapAt(cdp, jb.x, jb.y, 60);
  let jumped = false;
  for (let i = 0; i < 14; i++) { await p.waitForTimeout(70); const s = await p.evaluate(() => ({ y: __ragdol.sandbox.player.y, g: __ragdol.sandbox.player.onGround })); if (s.y > 0.3 && !s.g) { jumped = true; break; } }
  check(jumped, 'ipad: 점프 버튼 → 공중에 뜸');
  // 홀드 빔(전기 충격기) — 공격 버튼 길게 누르기 (현재 칸에 장착 후 슬롯 탭)
  await p.evaluate(() => { const g = __ragdol; if (!g.save.unlocked.includes('taser')) g.save.unlocked.push('taser'); g.selectTool('taser'); g.ui.refreshAll(); });
  await p.waitForTimeout(200);
  await p.tap('.tool[data-id="taser"]'); await p.waitForTimeout(250);
  await lane(p);
  const hpT = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ab.x, y: ab.y, id: 1 }] });
  await p.waitForTimeout(900);
  const beamOn = await p.evaluate(() => ({ beam: __ragdol.beam?.tool || null, held: __ragdol.attackHeld, conv: __ragdol.sandbox.dummies[0].convulse }));
  await shot(p, { path: `${OUT}/ipad-portrait-taser-hold.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(300);
  const hpT2 = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  check(beamOn.beam === 'taser' && beamOn.held, 'ipad: 공격 버튼 홀드 → ⚡ 전기 빔 유지');
  check(hpT2 < hpT && beamOn.conv > 0, `ipad: 홀드 빔 피해 (${(hpT - hpT2).toFixed(1)}) · 경련`);
  check(await p.evaluate(() => __ragdol.beam === null && __ragdol.attackHeld === false), 'ipad: 손을 떼면 빔 종료');
  // 잡기 → 강던지기(점프 버튼이 강던지기로 바뀜)
  await p.tap('.tool[data-id="grab"]'); await p.waitForTimeout(250);
  await lane(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ab.x, y: ab.y, id: 1 }] });
  await p.waitForTimeout(700);
  const grabbed = await p.evaluate(() => ({ grab: !!__ragdol.grab, label: document.getElementById('jump-label').textContent, strong: document.getElementById('btn-jump').classList.contains('strong') }));
  check(grabbed.grab && grabbed.label === '강던지기' && grabbed.strong, 'ipad: 공격 버튼 홀드 → 더미 붙잡기 · 점프 버튼 "강던지기"로 변경');
  await shot(p, { path: `${OUT}/ipad-portrait-grab.png` });
  const before = await p.evaluate(() => { const c = __ragdol.sandbox.dummies[0].rd.center(); return { x: c.x, y: c.y, z: c.z }; });
  // 두 번째 손가락으로 점프 버튼(강던지기)을 누른 것과 같은 pointerdown을 보냄 (CDP 단일 터치 시퀀스로는 동시 두 손가락 추가가 불가)
  await p.evaluate(() => document.getElementById('btn-jump').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch' })));
  await p.waitForTimeout(600);
  const after = await p.evaluate(() => { const c = __ragdol.sandbox.dummies[0].rd.center(); return { x: c.x, y: c.y, z: c.z, grab: !!__ragdol.grab }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(!after.grab && Math.hypot(after.x - before.x, after.z - before.z) > 0.6, `ipad: 강던지기 → 더미 날아감 (Δ${Math.hypot(after.x - before.x, after.z - before.z).toFixed(2)}m)`);
  // 더블탭 확대 방지
  await tapAt(cdp, 420, 500, 40); await p.waitForTimeout(90); await tapAt(cdp, 420, 500, 40); await p.waitForTimeout(500);
  check((await p.evaluate(() => visualViewport.scale)) === 1, 'ipad: 더블탭 후에도 페이지 확대 안 됨');
  // 핀치 → 게임 카메라 줌
  const z0 = await p.evaluate(() => __ragdol.cam.zoomMul);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 380, y: 560, id: 1 }, { x: 520, y: 560, id: 2 }] });
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 380 - i * 10, y: 560, id: 1 }, { x: 520 + i * 10, y: 560, id: 2 }] }); await p.waitForTimeout(45); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(250);
  const z = await p.evaluate(() => ({ zoomMul: __ragdol.cam.zoomMul, scale: visualViewport.scale }));
  check(z.zoomMul < z0 - 0.05 && z.scale === 1, `ipad: 핀치 → 게임 카메라 줌 (${z0.toFixed(2)} → ${z.zoomMul.toFixed(2)}), 페이지 확대 ${z.scale}`);
  // 상단 버튼: 스캔 · 이벤트 메뉴 · 시점 · 상점 · 음소거
  await p.tap('#btn-scan'); await p.waitForTimeout(400);
  const scanR = await p.evaluate(() => { const r = document.getElementById('scan-panel').getBoundingClientRect(); return { open: !document.getElementById('scan-panel').classList.contains('hidden'), l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight, items: document.querySelectorAll('#scan-list li').length }; });
  check(scanR.open && scanR.items === 6 && scanR.l >= 0 && scanR.r <= scanR.vw + 1 && scanR.t >= 0 && scanR.b <= scanR.vh, `ipad: 🦴 스캔 패널 화면 안에 표시 (${scanR.l.toFixed(0)},${scanR.t.toFixed(0)}–${scanR.r.toFixed(0)},${scanR.b.toFixed(0)})`);
  await shot(p, { path: `${OUT}/ipad-portrait-scan.png` });
  await p.tap('#btn-scan'); await p.waitForTimeout(150);
  await p.tap('#btn-event'); await p.waitForTimeout(300);
  const evR = await p.evaluate(() => { const m = document.getElementById('event-menu'); const r = m.getBoundingClientRect(); return { open: !m.classList.contains('hidden'), l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(evR.open && evR.l >= 0 && evR.r <= evR.vw + 1 && evR.t >= 0 && evR.b <= evR.vh, 'ipad: ⚡ 이벤트 메뉴 화면 안에 표시');
  await shot(p, { path: `${OUT}/ipad-portrait-event-menu.png` });
  await p.tap('#btn-event'); await p.waitForTimeout(150);
  await p.tap('#btn-view'); await p.waitForTimeout(300);
  check(await p.evaluate(() => __ragdol.viewMode === 'first'), 'ipad: 👁️ 시점 버튼 → 1인칭 전환');
  await p.tap('#btn-view'); await p.waitForTimeout(250);
  // 상점 시트
  await p.tap('#btn-shop'); await settleSheet(p);
  const sheet = await p.evaluate(() => { const r = document.getElementById('sheet').getBoundingClientRect(); return { open: window.__ui.sheetOpen, l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(sheet.open && sheet.l >= -1 && sheet.r <= sheet.vw + 1 && sheet.b <= sheet.vh + 1 && sheet.t > 20, `ipad: 상점 시트 화면 안에 표시 (t ${sheet.t.toFixed(0)}, b ${sheet.b.toFixed(0)}/${sheet.vh})`);
  await shot(p, { path: `${OUT}/ipad-portrait-shop.png` });
  await p.tap('#sheet .tabs button[data-tab="stages"]'); await p.waitForTimeout(250);
  await p.tap('#sheet-body [data-act="stage"][data-id="arena"]'); await p.waitForTimeout(1200);
  check(await p.evaluate(() => __ragdol.sandbox.stage.id === 'arena' && __ragdol.sandbox.dummies.length === 14), 'ipad: 터치로 아레나 맵 전환 (더미 14마리)');
  await shot(p, { path: `${OUT}/ipad-portrait-arena.png` });
  await p.tap('#stage-btn'); await p.waitForTimeout(400);
  await p.tap('#sheet .tabs button[data-tab="stages"]').catch(() => {}); await p.waitForTimeout(150);
  await p.tap('#sheet-body [data-act="stage"][data-id="park"]'); await p.waitForTimeout(1300);
  check(await p.evaluate(() => __ragdol.sandbox.stage.id === 'park' && __ragdol.sandbox.dummies.length === 28 + __ragdol.sandbox.stage.cityPeople), `ipad: 터치로 공원 맵 복귀 (더미 ${await p.evaluate(() => __ragdol.sandbox.dummies.length)}마리 — 공원 28 + 도시 ${await p.evaluate(() => __ragdol.sandbox.stage.cityPeople)})`);
  console.log('INFO ipad-portrait ctx:', JSON.stringify(await p.evaluate(() => window.__ctxLog)));
  check(errs.length === 0, `ipad-portrait: 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 2. 아이패드 가로 (1180×820) ────────────────────────────
{
  const { ctx, p, errs, cdp } = await open({ width: 1180, height: 820 }, 'ipad-land');
  await shot(p, { path: `${OUT}/ipad-landscape-boot.png` });
  const L = await layoutRects(p);
  check(L.touchDisplay !== 'none', 'ipad-land: 터치 컨트롤 표시');
  check(inView(L.hud, L) && inView(L.toolbar, L) && inView(L.joy, L) && inView(L.actions, L) && inView(L.cam, L), 'ipad-land: 주요 UI 모두 화면 안');
  check(!overlap(L.joy, L.toolbar) && !overlap(L.actions, L.toolbar) && !overlap(L.joy, L.actions) && !overlap(L.cam, L.actions) && !overlap(L.cam, L.toolbar), 'ipad-land: 조이스틱·공격/점프·카메라패드·툴바 겹침 없음');
  check(!overlap(L.hud, L.toolbar), 'ipad-land: HUD와 툴바 겹침 없음');
  const tb = await p.evaluate(() => { const tb = document.getElementById('toolbar'); const els = [...document.querySelectorAll('#toolbar .tool')]; const first = els[0].getBoundingClientRect(), last = els[els.length - 1].getBoundingClientRect(); return { scrollable: tb.scrollWidth > tb.clientWidth + 2, firstVisible: first.left >= 0, lastVisible: last.right <= innerWidth + 1, n: els.length }; });
  check(tb.firstVisible && tb.lastVisible && tb.n === 7, `ipad-land: 7칸 핫바 모두 화면 안 · 가로 스크롤 ${tb.scrollable ? '가능' : '없음'}`);
  // 조이스틱 이동
  await lane(p);
  const p0 = await p.evaluate(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z }));
  const jc = await p.evaluate(() => { const b = document.getElementById('joystick').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }; });
  await dragAt(cdp, jc.x, jc.y, jc.x, jc.y - jc.r * 0.9, 5, 60);
  await p.waitForTimeout(300);
  // dragAt이 바로 touchEnd 하므로 이동 확인은 hold 버전으로 다시
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jc.x, y: jc.y, id: 1 }] });
  for (let i = 1; i <= 4; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jc.x, y: jc.y - i * jc.r * 0.25, id: 1 }] }); await p.waitForTimeout(50); }
  await p.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const p1 = await p.evaluate(() => ({ x: __ragdol.sandbox.player.x, z: __ragdol.sandbox.player.z }));
  check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.5, `ipad-land: 조이스틱 이동 (Δ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)}m)`);
  // 가로모드 핀치 줌
  const z0 = await p.evaluate(() => __ragdol.cam.zoomMul);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 500, y: 420, id: 1 }, { x: 680, y: 420, id: 2 }] });
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 500 - i * 12, y: 420, id: 1 }, { x: 680 + i * 12, y: 420, id: 2 }] }); await p.waitForTimeout(40); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(200);
  const z = await p.evaluate(() => ({ zoomMul: __ragdol.cam.zoomMul, scale: visualViewport.scale }));
  check(z.zoomMul < z0 - 0.05 && z.scale === 1, `ipad-land: 핀치 → 카메라 줌 (${z0.toFixed(2)} → ${z.zoomMul.toFixed(2)}) · 페이지 확대 ${z.scale}`);
  // 공격 버튼으로 화염 방사기 홀드
  await p.evaluate(() => { const g = __ragdol; for (const id of ['flame', 'freeze']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.selectTool('flame'); g.ui.refreshAll(); });
  await p.waitForTimeout(250);
  await p.tap('.tool[data-id="flame"]'); await p.waitForTimeout(300);
  await lane(p);
  const hpF = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  const ab = await p.evaluate(() => { const b = document.getElementById('btn-attack').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ab.x, y: ab.y, id: 1 }] });
  await p.waitForTimeout(900);
  await shot(p, { path: `${OUT}/ipad-landscape-flame.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(250);
  const hpF2 = await p.evaluate(() => ({ hp: __ragdol.sandbox.dummies[0].hp, burn: __ragdol.sandbox.dummies[0].burning }));
  check(hpF2.hp < hpF - 5, `ipad-land: 🔥 화염 방사기 홀드 (데미지 ${(hpF - hpF2.hp).toFixed(1)}, 연소 ${hpF2.burn.toFixed(1)}s)`);
  check(errs.length === 0, `ipad-land: 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 3. 아이폰 세로 (390×844) ───────────────────────────────
{
  const { ctx, p, errs, cdp } = await open({ width: 390, height: 844 }, 'phone', UA_IPHONE);
  await shot(p, { path: `${OUT}/phone-boot.png` });
  const L = await layoutRects(p);
  check(L.sw <= L.vw + 1, 'phone: 가로 넘침 없음');
  check(inView(L.hud, L) && inView(L.toolbar, L) && inView(L.joy, L) && inView(L.actions, L) && inView(L.cam, L), 'phone: 주요 UI 모두 화면 안');
  check(!overlap(L.joy, L.toolbar) && !overlap(L.actions, L.toolbar) && !overlap(L.joy, L.actions) && !overlap(L.cam, L.actions) && !overlap(L.cam, L.toolbar), `phone: 조이스틱·공격/점프·카메라패드·툴바 겹침 없음 (joy.b ${L.joy.b.toFixed(0)}, actions.b ${L.actions.b.toFixed(0)}, toolbar.t ${L.toolbar.t.toFixed(0)})`);
  check(!overlap(L.hud, L.toolbar), 'phone: HUD와 툴바 겹침 없음');
  // 상단 1행/2행 겹침 (좁은 화면)
  const topOk = await p.evaluate(() => { const r = (id) => { const el = document.getElementById(id); const b = (el.closest('button') || el.parentElement).getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; }; const sb = document.getElementById('stage-btn').getBoundingClientRect(), hp = document.getElementById('hp-wrap').getBoundingClientRect(); const ids = ['coin-val', 'kill-val', 'alive-val', 'btn-scan', 'btn-event', 'btn-view', 'btn-shop', 'btn-revive', 'btn-reset', 'btn-settings', 'btn-mute']; const o = (a, c) => a.l < c.r - 2 && a.r > c.l + 2 && a.t < c.b - 2 && a.b > c.t + 2; let bad = false; const rects = ids.map(r); for (let i = 0; i < rects.length; i++) { if (o(rects[i], { l: sb.left, r: sb.right, t: sb.top, b: sb.bottom }) || o(rects[i], { l: hp.left, r: hp.right, t: hp.top, b: hp.bottom })) bad = true; for (let j = i + 1; j < rects.length; j++) if (o(rects[i], rects[j])) bad = true; } return { bad, sbR: sb.right, w: innerWidth, hpW: hp.width }; });
  check(!topOk.bad && topOk.hpW > 60, `phone: 상단 HUD 두 줄 겹침 없음 (체력바 폭 ${topOk.hpW.toFixed(0)}px)`);
  // 스캔 패널·이벤트 메뉴 화면 안
  await p.tap('#btn-scan'); await p.waitForTimeout(350);
  const scanR = await p.evaluate(() => { const r = document.getElementById('scan-panel').getBoundingClientRect(); return { open: !document.getElementById('scan-panel').classList.contains('hidden'), l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(scanR.open && scanR.l >= 0 && scanR.r <= scanR.vw + 1 && scanR.t >= 0 && scanR.b <= scanR.vh, 'phone: 🦴 스캔 패널 화면 안');
  await shot(p, { path: `${OUT}/phone-scan.png` });
  await p.tap('#btn-scan'); await p.waitForTimeout(120);
  await p.tap('#btn-event'); await p.waitForTimeout(300);
  const evR = await p.evaluate(() => { const m = document.getElementById('event-menu'); const r = m.getBoundingClientRect(); return { open: !m.classList.contains('hidden'), l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(evR.open && evR.l >= 0 && evR.r <= evR.vw + 1, 'phone: ⚡ 이벤트 메뉴 화면 안');
  await shot(p, { path: `${OUT}/phone-event-menu.png` });
  await p.tap('#btn-event'); await p.waitForTimeout(120);
  // 상점에서 잠긴 도구(로켓) 탭 → 구매 모달
  await p.tap('#btn-shop'); await settleSheet(p);
  await p.evaluate(() => { const el = document.querySelector('.card[data-weapon="rocket"]'); el && el.scrollIntoView({ block: 'center' }); });
  await p.waitForTimeout(250);
  await p.tap('.card[data-weapon="rocket"] .card-btn'); await p.waitForTimeout(300);
  const lockedOpened = await p.evaluate(() => ({ modal: !document.getElementById('modal-back').classList.contains('hidden'), title: document.getElementById('modal-title').textContent }));
  check(lockedOpened.modal && lockedOpened.title.includes('로켓'), 'phone: 잠긴 도구 탭 → 구매 모달');
  await shot(p, { path: `${OUT}/phone-buy-modal.png` });
  await p.tap('#modal-cancel'); await p.waitForTimeout(200);
  check(await p.evaluate(() => document.getElementById('modal-back').classList.contains('hidden')), 'phone: 모달 취소 닫힘');
  await p.tap('#sheet-close'); await p.waitForTimeout(200);
  // 펀치로 타격 (2번 칸)
  await p.tap('.tool[data-slot="1"]'); await p.waitForTimeout(250);
  await lane(p);
  const hp0 = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  const ab = await p.evaluate(() => { const b = document.getElementById('btn-attack').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await tapAt(cdp, ab.x, ab.y, 70);
  await p.waitForFunction((hp0) => { const dm = __ragdol.sandbox.dummies[0]; return dm.hp < hp0 - 3 || !dm.alive; }, hp0, { timeout: 15000 }).catch(() => {});
  const hp1 = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
  check(hp1 < hp0 - 3, `phone: 공격 버튼 탭 + 👊 펀치 타격 (hp ${hp0.toFixed(0)} → ${hp1.toFixed(1)})`);
  await shot(p, { path: `${OUT}/phone-punch.png` });
  // 상점 시트 화면 안
  await p.tap('#btn-shop'); await settleSheet(p);
  const sheet = await p.evaluate(() => { const r = document.getElementById('sheet').getBoundingClientRect(); return { open: window.__ui.sheetOpen, l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight }; });
  check(sheet.open && sheet.l >= -1 && sheet.r <= sheet.vw + 1 && sheet.b <= sheet.vh + 1 && sheet.t >= 0, `phone: 상점 시트 화면 안 (t ${sheet.t.toFixed(0)}–b ${sheet.b.toFixed(0)}/${sheet.vh})`);
  await shot(p, { path: `${OUT}/phone-shop.png` });
  await p.tap('#sheet-close'); await p.waitForTimeout(200);
  console.log('INFO phone ctx:', JSON.stringify(await p.evaluate(() => window.__ctxLog)));
  check(errs.length === 0, `phone: 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 4. 아이폰 가로 (844×390) ───────────────────────────────
{
  const { ctx, p, errs } = await open({ width: 844, height: 390 }, 'phone-land', UA_IPHONE);
  await shot(p, { path: `${OUT}/phone-landscape-boot.png` });
  const L = await layoutRects(p);
  check(L.sw <= L.vw + 1, 'phone-land: 가로 넘침 없음');
  check(inView(L.hud, L) && inView(L.toolbar, L) && inView(L.joy, L) && inView(L.actions, L), 'phone-land: 주요 UI 화면 안');
  check(!overlap(L.joy, L.toolbar) && !overlap(L.actions, L.toolbar), 'phone-land: 조이스틱·공격버튼·툴바 겹침 없음');
  check(errs.length === 0, `phone-land: 오류 0건 (${errs.length})`);
  await ctx.close();
}

console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
