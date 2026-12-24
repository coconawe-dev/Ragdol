// RAGDOL 실제 플레이 QA — 상점 구매/스킨/방 전환 + 14종 도구 전수 사용 + 콘솔 오류 0
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-qa';
fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1';

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: false });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon/.test(t)) { errs.push('CERR ' + t.slice(0, 240)); console.log('CONSOLE', t.slice(0, 240)); } } });
let fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const sleep = (ms) => p.waitForTimeout(ms);
const shot = async (name) => { await p.screenshot({ path: `${OUT}/${name}.png` }); };
const evalG = (fn, arg) => p.evaluate(fn, arg);
const nodePos = (name) => evalG((name) => {
  const g = window.__ragdol; const n = g.sandbox.ragdoll.node(name); const s = g.ui.screenPos(n.x, n.y, n.z);
  return { x: s.x, y: s.y, behind: s.behind, wx: n.x, wy: n.y, wz: n.z };
}, name);
const waitFrames = (n = 3) => evalG((n) => new Promise((res) => { const g = window.__ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 30); }), n);
const clickXY = async (x, y) => { await p.mouse.move(x, y); await p.mouse.down(); await sleep(40); await p.mouse.up(); };
const selectTool = async (id) => { await p.click(`.tool[data-id="${id}"]`, { force: true }); await sleep(80); };
const gameTime = () => evalG(() => window.__ragdol.time);
const waitGame = async (sec, timeout = 30000) => {
  const t0 = await gameTime();
  await p.waitForFunction(([t0, sec]) => window.__ragdol.time - t0 >= sec, [t0, sec], { timeout, polling: 100 });
};
const waitFor = async (fnStr, timeout = 30000, arg) => { await p.waitForFunction(fnStr, arg, { timeout, polling: 100 }); };

await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5, null, { timeout: 60000 });
await sleep(600);
await shot('01-boot');

// ── 0. 기본 상태 ──
let st = await evalG(() => ({ frames: __ragdol._frames, state: __ragdol.sandbox.ragdoll.state, hp: __ragdol.sandbox.dummy.hp, coins: __ragdol.sandbox.save.coins, tool: __ragdol.tool }));
check(st.state === 'stand' && st.hp === 100, `부팅 후 더미 서 있음 (state=${st.state}, hp=${st.hp})`);
check(st.coins === 150, `시작 코인 150 (${st.coins})`);

// ── 1. 상점 구매 흐름 ──
await evalG(() => { const g = window.__ragdol; g.save.coins = 3000; g.ui.refreshAll(); });
await p.click('#btn-shop'); await sleep(350);
check(await evalG(() => window.__ui.sheetOpen), '상점 시트 열림');
await shot('02-shop');
await p.click('#sheet-body [data-act="weapon"][data-id="bomb"]'); await sleep(300);
check(await evalG(() => !document.getElementById('modal-back').classList.contains('hidden')), '폭탄 구매 확인 모달 열림');
await shot('03-buy-modal');
await p.click('#modal-ok'); await sleep(400);
st = await evalG(() => ({ un: __ragdol.save.unlocked.includes('bomb'), coins: __ragdol.save.coins, tool: __ragdol.tool }));
check(st.un && st.coins === 2800, `폭탄 해금·코인 차감 (unlocked=${st.un}, coins=${st.coins})`);
check(st.tool === 'bomb', `해금 후 폭탄 자동 장착 (tool=${st.tool})`);
check(await evalG(() => JSON.parse(localStorage.getItem('ragdol_save_v1')).unlocked.includes('bomb')), 'localStorage 에 즉시 저장됨');
// 스킨 탭 → 골드 해금·장착
await p.click('#sheet .tabs button[data-tab="skins"]'); await sleep(250);
await p.click('#sheet-body [data-act="skin"][data-id="gold"]'); await sleep(250);
await shot('04-skin-modal');
await p.click('#modal-ok'); await sleep(500);
st = await evalG(() => ({ skin: __ragdol.save.skin, un: __ragdol.save.skinsUnlocked.includes('gold'), coins: __ragdol.save.coins, maxHp: __ragdol.sandbox.dummy.maxHp, skinView: __ragdol.sandbox.skin.id }));
check(st.un && st.skin === 'gold' && st.maxHp === 95 && st.skinView === 'gold', `골드 더미 해금·투입 (skin=${st.skin}, maxHp=${st.maxHp}, coins=${st.coins})`);
await shot('05-gold-skin');
// 방 탭 → 아레나
await p.click('#sheet .tabs button[data-tab="stages"]'); await sleep(250);
await shot('06-stages');
await p.click('#sheet-body [data-act="stage"][data-id="arena"]'); await sleep(900);
st = await evalG(() => ({ stage: __ragdol.sandbox.stage.id, saved: __ragdol.save.stage, g: __ragdol.sandbox.stage.gravity }));
check(st.stage === 'arena' && st.saved === 'arena', `아레나 전환 (${st.stage}, g=${st.g})`);
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 30000);
await shot('07-arena');
// 우주기지
await p.click('#stage-btn'); await sleep(300);
await p.click('#sheet .tabs button[data-tab="stages"]').catch(() => {});
await sleep(150);
await p.click('#sheet-body [data-act="stage"][data-id="space"]'); await sleep(900);
st = await evalG(() => ({ stage: __ragdol.sandbox.stage.id, g: __ragdol.sandbox.stage.gravity, grav: __ragdol.sandbox.ragdoll.gravity }));
check(st.stage === 'space' && st.g === 5.5 && st.grav === 5.5, `우주기지 저중력 (${st.stage}, g=${st.grav})`);
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 30000);
await shot('08-space');
// 다시 실험실 + 기본 더미
await evalG(() => { __ragdol.switchStage('lab'); __ragdol.equipSkin('crash'); });
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 30000);
await sleep(300);

// ── 2. 잡기/던지기 ──
await selectTool('grab');
let hp0 = await evalG(() => __ragdol.sandbox.dummy.hp);
let chest = await nodePos('chest');
await p.mouse.move(chest.x, chest.y); await p.mouse.down(); await sleep(120);
check(await evalG(() => !!__ragdol.grab), '잡기: 더미 부위를 잡음');
const grabbedNode = await evalG(() => __ragdol.grab && __ragdol.grab.nodeIdx);
let c0 = await evalG(() => { const c = __ragdol.sandbox.ragdoll.center(); return { x: c.x, y: c.y, z: c.z }; });
for (let i = 1; i <= 10; i++) { await p.mouse.move(chest.x + i * 26, chest.y - i * 18); await sleep(45); }
await shot('09-grab');
for (let i = 1; i <= 4; i++) { await p.mouse.move(chest.x + 260 - i * 40, chest.y - 180 + i * 30); await sleep(35); }
await p.mouse.up(); await sleep(120);
check(await evalG(() => !__ragdol.grab), '잡기: 손을 뗌');
let c1 = await evalG(() => { const c = __ragdol.sandbox.ragdoll.center(); return { x: c.x, y: c.y, z: c.z }; });
check(Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z) > 0.25, `잡기: 더미가 끌려 이동 (Δ=${Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z).toFixed(2)}m)`);
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000).catch(() => {});
await sleep(200);
void grabbedNode; void hp0;

// ── 3. 도구 14종 전수 ──
await evalG(() => { const g = window.__ragdol; for (const id of ['punch', 'hammer', 'bat', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'blackhole', 'meteor', 'rocket', 'dynamite']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.save.coins = 99999; g.ui.refreshAll(); g.resetDummy(); });
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000);
await sleep(300);

const results = {};
const hitOnce = async (id, opts = {}) => {
  await evalG(() => { __ragdol.resetDummy(); });
  await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000);
  await sleep(250);
  await selectTool(id);
  await sleep(650); // 카메라 타깃 안정화 대기 (클릭 좌표 정확도)
  const before = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, coins: __ragdol.save.coins, kills: __ragdol.save.kills }));
  const c = await nodePos(opts.part || 'chest');
  if (opts.hold) {
    await p.mouse.move(c.x, c.y); await p.mouse.down();
    await sleep(opts.hold);
    if (opts.shotMid) await shot(opts.shotMid);
    await p.mouse.up();
  } else {
    await clickXY(c.x, c.y);
    if (opts.shotAfter) { await sleep(opts.shotDelay || 250); await shot(opts.shotAfter); }
  }
  await sleep(opts.wait ?? 300);
  const after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, coins: __ragdol.save.coins, kills: __ragdol.save.kills, frozen: __ragdol.sandbox.dummy.frozen, frozenComplete: __ragdol.sandbox.dummy.frozen, burning: __ragdol.sandbox.dummy.burning, state: __ragdol.sandbox.ragdoll.state }));
  results[id] = { before, after };
  return { before, after };
};

// 펀치
let r = await hitOnce('punch', { shotAfter: '10-punch', shotDelay: 90, wait: 400 });
check(r.after.hp < r.before.hp && r.after.coins > r.before.coins, `👊 펀치: 데미지 ${ (r.before.hp - r.after.hp).toFixed(1)} · 코인 +${r.after.coins - r.before.coins}`);
// 망치
r = await hitOnce('hammer', { shotAfter: '11-hammer', shotDelay: 110, wait: 600 });
check(r.before.hp - r.after.hp >= 12 && r.after.coins > r.before.coins, `🔨 망치: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · 코인 +${r.after.coins - r.before.coins}`);
// 배트
r = await hitOnce('bat', { shotAfter: '12-bat', shotDelay: 100, wait: 700 });
check(r.before.hp - r.after.hp >= 8, `⚾ 배트: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)}`);
// 샷건
r = await hitOnce('gun', { shotAfter: '13-gun', shotDelay: 60, wait: 400 });
check(r.before.hp - r.after.hp >= 15, `🔫 샷건: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)}`);
// 수리검
r = await hitOnce('shuriken', { shotAfter: '14-shuriken', shotDelay: 120, wait: 500 });
check(r.before.hp - r.after.hp >= 8 || r.after.hp < r.before.hp, `🔪 수리검: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)}`);
check(await evalG(() => __ragdol.stuck.length) >= 1, `🔪 수리검이 더미에 박힘 (${await evalG(() => __ragdol.stuck.length)}개)`);
// 폭탄
r = await hitOnce('bomb', { wait: 500 });
await sleep(600); await shot('15-bomb');
await waitGame(2.4, 40000);
r.after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, coins: __ragdol.save.coins, kills: __ragdol.save.kills }));
check(r.before.hp - r.after.hp >= 12 || r.after.kills > r.before.kills, `💣 폭탄: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · KO ${r.after.kills > r.before.kills}`);
// 다이너마이트
r = await hitOnce('dynamite', { wait: 500 });
await shot('16-dynamite-fuse');
await waitGame(2.6, 40000);
r.after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, coins: __ragdol.save.coins, kills: __ragdol.save.kills }));
await shot('17-dynamite-boom');
check(r.before.hp - r.after.hp >= 15 || r.after.kills > r.before.kills, `🧨 다이너마이트: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · KO ${r.after.kills > r.before.kills}`);
// 로켓
r = await hitOnce('rocket', { wait: 500 });
await shot('18-rocket');
await waitGame(1.6, 40000);
r.after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, coins: __ragdol.save.coins, kills: __ragdol.save.kills }));
await shot('19-rocket-boom');
check(r.before.hp - r.after.hp >= 15 || r.after.kills > r.before.kills, `🚀 로켓: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · KO ${r.after.kills > r.before.kills}`);
// 운석
r = await hitOnce('meteor', { wait: 400 });
await shot('20-meteor-fall');
await waitGame(2.2, 40000);
r.after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, coins: __ragdol.save.coins, kills: __ragdol.save.kills }));
await shot('21-meteor-boom');
check(r.before.hp - r.after.hp >= 25 || r.after.kills > r.before.kills, `☄️ 운석: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · KO ${r.after.kills > r.before.kills}`);
// 전기
r = await hitOnce('taser', { hold: 900, shotMid: '22-taser', wait: 100 });
check(r.after.hp < r.before.hp, `⚡ 전기: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)}`);
check(await evalG(() => window.__ragdol.beam === null), '⚡ 빔 종료됨');
// 화염
r = await hitOnce('flame', { hold: 900, shotMid: '23-flame', wait: 300 });
await sleep(300); await shot('24-flame-burning');
check(r.after.hp < r.before.hp && r.after.burning > 0, `🔥 화염: 데미지 ${(r.before.hp - r.after.hp).toFixed(1)} · 연소 ${r.after.burning.toFixed(1)}s`);
await waitGame(1.2, 30000);
// 냉동 — 누른 채 더미를 계속 추적하며 얼리기
{
  await evalG(() => { __ragdol.resetDummy(); });
  await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000);
  await sleep(250);
  await selectTool('freeze');
  const before = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp }));
  let c = await nodePos('chest');
  await p.mouse.move(c.x, c.y); await p.mouse.down();
  for (let i = 0; i < 90; i++) {
    await sleep(220);
    const fz = await evalG(() => __ragdol.sandbox.dummy.frozen);
    if (fz) break;
    c = await nodePos('chest');
    await p.mouse.move(c.x, c.y);
  }
  const fz1 = await evalG(() => ({ frozen: __ragdol.sandbox.dummy.frozen, freeze: __ragdol.sandbox.dummy.freeze }));
  await shot('25-frozen');
  await p.mouse.up(); await sleep(150);
  r = { before, after: await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, frozen: __ragdol.sandbox.dummy.frozen })) };
  results.freeze = r;
  check(fz1.frozen || fz1.freeze > 0.8, `🧊 냉동: 얼음 상태 (frozen=${fz1.frozen}, freeze=${fz1.freeze.toFixed(2)})`);
  check(r.after.hp < r.before.hp, `🧊 냉동 광선 데미지 ${(r.before.hp - r.after.hp).toFixed(1)}`);
}
const fz = await evalG(() => ({ frozen: __ragdol.sandbox.dummy.frozen, freeze: __ragdol.sandbox.dummy.freeze }));
check(fz.frozen || fz.freeze > 0.8, `🧊 냉동: 얼음 상태 (frozen=${fz.frozen}, freeze=${fz.freeze.toFixed(2)})`);
// 얼어붙은 더미를 펀치로 깨기
const hpBeforeShatter = await evalG(() => __ragdol.sandbox.dummy.hp);
await selectTool('punch');
let cc = await nodePos('chest');
await clickXY(cc.x, cc.y);
await sleep(500);
await shot('26-shatter');
const sh = await evalG(() => ({ alive: __ragdol.sandbox.dummy.alive, hp: __ragdol.sandbox.dummy.hp, kills: __ragdol.save.kills, frozen: __ragdol.sandbox.dummy.frozen, broken: Object.keys(__ragdol.sandbox.ragdoll.broken).length }));
check((!sh.alive || hpBeforeShatter - sh.hp >= 25) && !sh.frozen && sh.broken >= 2, `💎 얼음 산산조각: 데미지 ${(hpBeforeShatter - sh.hp).toFixed(1)} · 부위 분리 ${sh.broken} · alive=${sh.alive}`);
// 블랙홀
await evalG(() => __ragdol.resetDummy());
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000);
await sleep(200);
await selectTool('blackhole');
{
  const before = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, kills: __ragdol.save.kills }));
  const c = await nodePos('chest'); await clickXY(c.x, c.y);
  await p.waitForFunction(() => !!__ragdol.blackhole, null, { timeout: 15000 }).catch(() => {});
  check(await evalG(() => !!__ragdol.blackhole), '🌀 블랙홀 생성됨');
  await sleep(1600); await shot('27-blackhole');
  await waitFor(() => __ragdol.blackhole === null, 40000).catch(() => {});
  await sleep(200); await shot('28-blackhole-burst');
  const after = await evalG(() => ({ hp: __ragdol.sandbox.dummy.hp, alive: __ragdol.sandbox.dummy.alive, kills: __ragdol.save.kills, bh: !!__ragdol.blackhole }));
  check(!after.bh && (before.hp - after.hp >= 10 || after.kills > before.kills), `🌀 블랙홀 방출 폭발: 데미지 ${(before.hp - after.hp).toFixed(1)} · KO ${after.kills > before.kills}`);
}

// KO → 자동 리스폰 확인
await evalG(() => __ragdol.resetDummy());
await waitFor(() => __ragdol.sandbox.ragdoll.state === 'stand', 40000);
await selectTool('hammer');
for (let i = 0; i < 8; i++) {
  const c = await nodePos('chest');
  if (c.behind) break;
  await clickXY(c.x, c.y); await sleep(450);
  const alive = await evalG(() => __ragdol.sandbox.dummy.alive);
  if (!alive) break;
  if (i === 2) await shot('29-ko-moment');
}
await sleep(400);
await shot('30-ko');
const ko = await evalG(() => ({ alive: __ragdol.sandbox.dummy.alive, kills: __ragdol.save.kills, koTimer: __ragdol.sandbox.dummy.koTimer }));
check(ko.kills >= 1, `💥 KO 발생 (kills=${ko.kills})`);
await waitFor(() => __ragdol.sandbox.dummy.alive && __ragdol.sandbox.ragdoll.state === 'stand', 40000).catch(() => {});
const rs = await evalG(() => ({ alive: __ragdol.sandbox.dummy.alive, hp: __ragdol.sandbox.dummy.hp, state: __ragdol.sandbox.ragdoll.state }));
check(rs.alive && rs.hp === rs.hp && rs.state === 'stand', `🔄 자동 새 더미 리스폰 후 서 있음 (state=${rs.state})`);

// 리셋 버튼
await p.click('#btn-reset'); await sleep(400);
check(await evalG(() => __ragdol.sandbox.dummy.alive && __ragdol.sandbox.dummy.hp === 100), '🔄 리셋 버튼으로 새 더미');

// 음소거 토글
await p.click('#btn-mute'); await sleep(150);
check(await evalG(() => __ragdol.save.mute === true && __ragdol.audio.muted === true), '🔇 음소거 ON');
await p.click('#btn-mute'); await sleep(150);
check(await evalG(() => __ragdol.save.mute === false), '🔊 음소거 OFF');

// 오디오 노드 동작 확인 (컨텍스트 상태)
const au = await evalG(() => ({ ready: __ragdol.audio.ready, state: __ragdol.audio.ctx && __ragdol.audio.ctx.state, loops: Object.keys(__ragdol.audio.loops).length }));
console.log('audio', JSON.stringify(au));

const glst = await evalG(() => ({ lost: __ragdol.renderer.getContext().isContextLost(), frames: __ragdol._frames, programs: __ragdol.renderer.info.programs.length }));
console.log('gl', JSON.stringify(glst), 'ctxLost', JSON.stringify(await evalG(() => window.__ctxLost || null)));
check(!glst.lost, 'WebGL 컨텍스트 정상');
// NaN 점검
const nan = await evalG(() => { let n = 0; for (const x of __ragdol.sandbox.ragdoll.nodes) if (!isFinite(x.x + x.y + x.z)) n++; return n; });
check(nan === 0, '물리 노드 NaN 0건');
console.log('CONSOLE ERRORS:', errs.length);
check(errs.length === 0, '콘솔/페이지 오류 0건');
console.log(fail === 0 ? '\nALL PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
