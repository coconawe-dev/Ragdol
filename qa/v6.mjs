// RAGDOL v6 QA — 도시 구역(건물·사람) · 지명수배 1~10별 출동 병력 · 설정 ON/OFF · 의사 소환 · 위로 180° 시점 · 쥬라기 공원
// 실행: bash qa/run.sh qa/v6.mjs   (URL 환경변수로 대상 지정 가능)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-qa';
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');

const boot = async () => {
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3 && window.__ui, null, { timeout: 180000 });
  await p.waitForTimeout(500);
};

// 시뮬레이션을 secs 초 진행하고(프레임 dt 캡과 무관하게) 발생한 이벤트를 게임 연출에 그대로 전달한다
const adv = (secs) => p.evaluate((secs) => {
  const g = __ragdol, sb = g.sandbox;
  window.__tally = window.__tally || {};
  const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) {
    sb.step(1 / 60);
    const evs = sb.drainEvents();
    for (const e of evs) window.__tally[e.type] = (window.__tally[e.type] || 0) + 1;
    if (evs.length) g.handleEvents(evs);
  }
  return true;
}, secs);
const tally = () => p.evaluate(() => { const t = window.__tally || {}; window.__tally = {}; return t; });

await boot();

// ── 1. 도시 구역 · 쥬라기 공원 레이아웃 ─────────────────────────
section('1. 도시 구역(건물·사람) · 쥬라기 공원 배치');
{
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, L = sb.layout;
    return {
      buildings: L.cityBuildings.length, cityLamps: L.cityLamps.length, signals: L.signals.length,
      dummies: sb.dummies.length, cityDummies: sb.dummies.filter((d) => d.city).length, parkDummies: sb.dummies.filter((d) => !d.city).length,
      cityInZone: sb.dummies.filter((d) => d.city).every((d) => d.ai.x >= 101 && d.ai.z >= -100 && d.ai.z <= 100),
      pens: L.pens.length, gates: sb.gates.length, lockedGates: sb.gates.filter((x) => x.locked).map((x) => x.penIdx),
      dinos: sb.dinos.length, species: [...new Set(sb.dinos.map((d) => d.speciesId))], dinoViews: g.dinoViews.length,
      guards: sb.agents.filter((a) => a.kind === 'security').length,
      wantedHidden: document.getElementById('wanted-wrap').classList.contains('hidden'),
      keyHidden: document.getElementById('key-pill').classList.contains('hidden'),
      interactHidden: document.getElementById('btn-interact').classList.contains('hidden'),
      half: [sb.stage.halfX, sb.stage.halfZ],
    };
  });
  console.log('STATE', JSON.stringify(st));
  check(st.half[0] === 150 && st.half[1] === 100, `맵 크기 ${st.half[0] * 2}m × ${st.half[1] * 2}m (공원 + 도시 + 쥬라기 공원)`);
  check(st.buildings >= 50 && st.cityLamps >= 20 && st.signals >= 4, `도시 건물 ${st.buildings}채 · 가로등 ${st.cityLamps} · 신호등 ${st.signals}`);
  check(st.parkDummies === 28 && st.cityDummies === 26 && st.cityInZone, `공원 더미 ${st.parkDummies} · 도시 사람 ${st.cityDummies} (전원 도시 구역 안)`);
  check(st.pens === 10 && st.gates === 10 && st.lockedGates.join() === '8,9', `쥬라기 공원 우리 ${st.pens}개 · 게이트 ${st.gates} (잠긴 우리: ${st.lockedGates.join(', ')} — 인도미누스·D-렉스)`);
  const need = ['trex', 'spino', 'raptor', 'baryonyx', 'carno', 'giga', 'allo', 'dilo', 'indominus', 'drex'];
  check(st.dinos === 13 && need.every((s) => st.species.includes(s)) && st.dinoViews === st.dinos, `육식공룡 10종 ${st.dinos}마리(랩터 군단 4 포함) · 3D 뷰 ${st.dinoViews}개`);
  check(st.guards === 4, `쥬라기 공원 보안요원 ${st.guards}명`);
  check(st.wantedHidden && st.keyHidden && st.interactHidden, '초기 HUD: 지명수배·열쇠·문 열기 버튼 숨김');
}

// ── 2. 도시 구경(화면 확인용 스크린샷) ──────────────────────────
section('2. 도시 구역 이동 · 건물과 사람들');
{
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 121; pl.z = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(pl.x, 1.42, pl.z); g.cam.yaw = -Math.PI * 0.5; g.cam.pitch = 0.18;
  });
  await p.waitForTimeout(1400);
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    return {
      player: { x: +sb.player.x.toFixed(1), z: +sb.player.z.toFixed(1) },
      views: g.dummyViews.size,
      calls: g.renderer.info.render.calls,
      nearCityDummies: sb.dummies.filter((d) => d.city && Math.hypot(d.ai.x - sb.player.x, d.ai.z - sb.player.z) < 40).length,
    };
  });
  check(st.nearCityDummies >= 8, `도시 한복판에 사람이 다님 (플레이어 40m 안 도시 사람 ${st.nearCityDummies}명 · 전체 뷰 ${st.views})`);
  console.log('city state', JSON.stringify(st));
  await p.screenshot({ path: `${OUT}/v6-city.png` });
}

// ── 3. 지명수배: 도시 KO → 별 천천히 상승 → 단계별 출동 ────────
section('3. 지명수배 1~10별 · 출동 병력(경찰→SWAT→군인+헬기→특수부대→특수미군)');
{
  // 공원 더미 KO는 지명수배에 영향 없음
  const r0 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const d = sb.dummies.find((x) => !x.city && x.alive);
    for (let i = 0; i < 12 && d.alive; i++) { const n = d.rd.node('chest'); sb.applyHit(d, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 8, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    return { star: sb.wanted.star, score: sb.wanted.score };
  });
  check(r0.star === 0 && r0.score === 0, '공원 더미 KO → 지명수배 오르지 않음');

  const killCity = () => p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const d = sb.dummies.find((x) => x.city && x.alive);
    if (!d) return null;
    for (let i = 0; i < 14 && d.alive; i++) { const n = d.rd.node('chest'); sb.applyHit(d, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 8, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    const evs = sb.drainEvents(); for (const e of evs) (window.__tally = window.__tally || {})[e.type] = (window.__tally[e.type] || 0) + 1; g.handleEvents(evs);
    const cnt = (k) => sb.agents.filter((a) => a.kind === k && a.alive).length;
    return { killed: d.alive ? 0 : 1, star: sb.wanted.star, score: +sb.wanted.score.toFixed(2), police: cnt('police'), swat: cnt('swat'), soldier: cnt('soldier'), special: cnt('special'), usforce: cnt('usforce'), helis: sb.helis.length, heliViews: g.heliViews.size };
  });
  const hist = [];
  for (let k = 1; k <= 26; k++) { const r = await killCity(); if (!r) break; hist.push({ k, ...r }); }
  const at = (k) => hist.find((h) => h.k === k);
  const tot = (h) => h.police + h.swat + h.soldier + h.special + h.usforce;
  console.log('kill progression:', hist.filter((h) => [1, 2, 4, 6, 8, 11, 14, 17, 20, 23, 26].includes(h.k)).map((h) => `k${h.k}:★${h.star}(pol${h.police},swat${h.swat},mil${h.soldier},sf${h.special},us${h.usforce},heli${h.helis})`).join(' | '));
  check(at(1).star === 0 && at(2).star === 1, `별 상승 임계값 — 도시 1명 KO ★0, 2명째 ★1`);
  check(at(2).police === 6 && at(2).swat === 0, `★1 → 경찰 ${at(2).police}명 출동 (2 → 6명)`);
  check(at(4).star === 2 && at(4).police === 8, `★2 → 경찰 증원 ${at(4).police}명`);
  check(at(6).star === 3 && at(6).swat === 5 && at(6).police === 8, `★3 → 특수경찰(SWAT) ${at(6).swat}명 추가 (경찰 ${at(6).police}명 · 합계 ${tot(at(6))}명)`);
  check(at(8).star === 4, `★4 도달 (별이 1에서 멈추지 않고 계속 상승)`);
  check(at(11).star === 5 && at(11).soldier === 6 && at(11).helis === 1, `★5 → 군인 ${at(11).soldier}명 + 헬리콥터 ${at(11).helis}대`);
  check(at(14).star === 6, `★6 도달`);
  check(at(17).star === 7 && at(17).special === 6, `★7 → 특수부대 ${at(17).special}명`);
  check(at(20).star === 8 && at(23).star === 9, `★8 · ★9 도달`);
  check(at(26).star === 10 && at(26).usforce === 8 && at(26).helis === 2 && tot(at(26)) === 26, `★10 → 특수미군부대 ${at(26).usforce}명 + 헬리콥터 ${at(26).helis}대 · 동시 병력 상한 26명 (실제 ${tot(at(26))}명)`);
  // v7: 출동 병력(경찰·SWAT 등)을 KO해도 지명수배 점수가 오른다
  const unitKO = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const u = sb.agents.find((a) => a.kind === 'swat' && a.alive) || sb.agents.find((a) => a.unitDef && a.alive);
    if (!u) return null;
    const s0 = sb.wanted.score, kind = u.kind; sb.wanted.quietT = 5;
    for (let i = 0; i < 16 && u.alive; i++) { const n = u.rd.node('chest'); sb.applyHit(u, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 60, impulse: 6, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    const evs = sb.drainEvents(); for (const e of evs) (window.__tally = window.__tally || {})[e.type] = (window.__tally[e.type] || 0) + 1; g.handleEvents(evs);
    return { kind, dead: !u.alive, s0: +s0.toFixed(2), s1: +sb.wanted.score.toFixed(2), q1: sb.wanted.quietT, star: sb.wanted.star };
  });
  check(!!unitKO && unitKO.dead && unitKO.s1 > unitKO.s0 && unitKO.q1 === 0 && unitKO.star === 10, `출동 병력(${unitKO?.kind}) KO → 지명수배 점수 상승 (${unitKO?.s0} → ${unitKO?.s1} · 감쇠 타이머 초기화 · ★${unitKO?.star})`);

  await p.waitForTimeout(700);
  const heliViews = await p.evaluate(() => ({ views: __ragdol.heliViews.size, helis: __ragdol.sandbox.helis.length }));
  check(heliViews.helis === 2 && heliViews.views === 2, `헬리콥터 3D 뷰 ${heliViews.views}/${heliViews.helis}개 (회전 로터·스포트라이트 포함)`);
  const hud = await p.evaluate(() => ({
    hidden: document.getElementById('wanted-wrap').classList.contains('hidden'),
    stars: document.getElementById('wanted-stars').textContent,
    num: document.getElementById('wanted-num').textContent,
    hot: document.getElementById('wanted-wrap').classList.contains('hot'),
    on: document.getElementById('wanted-wrap').classList.contains('max'),
  }));
  check(!hud.hidden && hud.stars.length === 10 && hud.num === '★10' && hud.hot && hud.on, `상단 지명수배 HUD ★10 표시 (${hud.stars} · ${hud.num})`);

  // 병력 교전: 유닛·헬기가 플레이어를 추격·사격
  await tally();
  const hp0 = await p.evaluate(() => __ragdol.sandbox.player.hp);
  await adv(8);
  const t = await tally();
  const after = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const us = sb.agents.filter((a) => a.unitDef && a.alive);
    return { hp: pl.hp, dists: us.map((a) => +Math.hypot(a.ai.x - pl.x, a.ai.z - pl.z).toFixed(1)), views: us.map((a) => g.dummyViews.has(a.id)) };
  });
  check((t.unitShot || 0) + (t.heliShot || 0) > 0 && (t.playerHurt || 0) > 0, `출동 병력이 플레이어를 추격·사격 (유닛 발사 ${t.unitShot || 0} · 헬기 발사 ${t.heliShot || 0} · 피격 ${t.playerHurt || 0}, hp ${hp0.toFixed(0)}→${after.hp.toFixed(1)})`);
  check(after.dists.filter((d) => d < 30).length >= after.dists.length - 2 && after.views.every(Boolean), `병력이 플레이어에게 접근 (거리 ${after.dists.join(', ')}m) · 3D 뷰 ${after.views.filter(Boolean).length}/${after.views.length}`);
  await p.screenshot({ path: `${OUT}/v6-wanted.png` });

  // 한동안 조용하면 천천히 해제 (감쇠 대기 24초)
  const s0 = await p.evaluate(() => { __ragdol.sandbox.wanted.quietT = 0; return __ragdol.sandbox.wanted.score; });
  await adv(24 + 14);
  const dec = await p.evaluate(() => ({ score: +__ragdol.sandbox.wanted.score.toFixed(2), star: __ragdol.sandbox.wanted.star }));
  check(dec.score < s0 - 1 && dec.star < 10, `사건이 없으면 24초 뒤부터 조용히 지명수배가 서서히 내려감 (${s0.toFixed(1)}점 → ${dec.score}점 · ★10 → ★${dec.star})`);
}

// ── 4. 설정: 경찰·군인 출동 ON/OFF ─────────────────────────────
section('4. 설정 ⚙️ — 경찰·군인 출동 OFF → 즉시 철수 · 별 0 · 상승 차단 · 저장/복원');
{
  await p.evaluate(() => { if (__ragdol.sandbox.wanted.score < 26) __ragdol.sandbox._addWanted(99 - __ragdol.sandbox.wanted.score); });
  await p.waitForTimeout(300);
  const before = await p.evaluate(() => ({ star: __ragdol.sandbox.wanted.star, units: __ragdol.sandbox.agents.filter((a) => a.unitDef).length, helis: __ragdol.sandbox.helis.length }));
  check(before.star === 10 && before.units > 0 && before.helis > 0, `OFF 전환 직전: ★${before.star} · 병력 ${before.units}명 · 헬기 ${before.helis}대`);
  await p.evaluate(() => { document.getElementById('btn-settings').click(); });
  await p.waitForTimeout(250);
  const sw0 = await p.evaluate(() => ({ on: document.getElementById('set-wanted').classList.contains('on'), aria: document.getElementById('set-wanted').getAttribute('aria-checked') }));
  check(sw0.on && sw0.aria === 'true', '설정에 "경찰·군인 출동" 스위치 ON 상태');
  await p.screenshot({ path: `${OUT}/v6-settings.png` });
  await p.evaluate(() => { document.getElementById('set-wanted').click(); });
  await p.waitForTimeout(500);
  const off = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    let saved = null; try { saved = JSON.parse(localStorage.getItem('ragdol_save_v1')); } catch (e) { /* ignore */ }
    return {
      enabled: sb.wanted.enabled, star: sb.wanted.star, score: sb.wanted.score,
      units: sb.agents.filter((a) => a.unitDef).length, helis: sb.helis.length, heliViews: g.heliViews.size,
      views: [...g.dummyViews.keys()].length, on: document.getElementById('set-wanted').classList.contains('on'),
      savedWanted: saved ? saved.wantedEnabled : 'none', hudHidden: document.getElementById('wanted-wrap').classList.contains('hidden'),
    };
  });
  check(!off.enabled && off.star === 0 && off.score === 0 && off.units === 0 && off.helis === 0 && off.heliViews === 0, `OFF → 즉시 철수: 병력 ${off.units} · 헬기 ${off.helis} · 별 ${off.star} · 점수 ${off.score}`);
  check(off.hudHidden && !off.on && off.savedWanted === false, `HUD 별 숨김 · 스위치 OFF · localStorage 저장 (wantedEnabled=${off.savedWanted})`);
  // OFF 상태에서 도시 더미 KO → 별 안 오름
  const offKill = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const d = sb.dummies.find((x) => x.city && x.alive);
    for (let i = 0; i < 14 && d.alive; i++) { const n = d.rd.node('chest'); sb.applyHit(d, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 8, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    return { dead: !d.alive, star: sb.wanted.star, score: sb.wanted.score, units: sb.agents.filter((a) => a.unitDef).length };
  });
  check(offKill.dead && offKill.star === 0 && offKill.score === 0 && offKill.units === 0, 'OFF 중에는 도시 더미를 KO해도 별이 차지 않고 병력도 안 나옴');

  // 새로고침 후 저장 복원 확인
  await boot();
  const restored = await p.evaluate(() => {
    document.getElementById('btn-settings').click();
    const g = __ragdol;
    return { enabled: g.sandbox.wanted.enabled, saved: g.save.wantedEnabled, on: document.getElementById('set-wanted').classList.contains('on'), aria: document.getElementById('set-wanted').getAttribute('aria-checked'), star: g.sandbox.wanted.star };
  });
  check(restored.saved === false && restored.enabled === false && !restored.on && restored.aria === 'false', '새로고침 후 OFF 상태 복원 (save.wantedEnabled=false · 스위치 OFF)');
  // 다시 ON → 정상 작동 + 저장
  await p.evaluate(() => { document.getElementById('set-wanted').click(); });
  await p.waitForTimeout(300);
  const onAgain = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    let saved = null; try { saved = JSON.parse(localStorage.getItem('ragdol_save_v1')); } catch (e) { /* ignore */ }
    sb._addWanted(5);
    return { enabled: sb.wanted.enabled, saved: saved ? saved.wantedEnabled : null, star: sb.wanted.star, police: sb.agents.filter((a) => a.kind === 'police').length, on: document.getElementById('set-wanted').classList.contains('on') };
  });
  check(onAgain.enabled && onAgain.saved === true && onAgain.star === 2 && onAgain.police === 8 && onAgain.on, `다시 ON → 저장 복원 · 별이 차면 경찰 ${onAgain.police}명 정상 출동 (★${onAgain.star})`);
  await p.evaluate(() => { document.getElementById('settings-close').click(); });
}

// ── 5. 의사 소환 · 무릎 굽혀 치료 ──────────────────────────────
section('5. 다친 더미 → 의사(구급요원) 소환 · 무릎 굽혀 치료 · 복귀');
{
  await p.evaluate(() => { const sb = __ragdol.sandbox; sb.wanted.score = 0; sb.wanted.star = 0; sb._clearWantedForces(); });
  const hurt = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const d = sb.dummies.find((x) => !x.city && x.alive && Math.hypot(x.ai.x, x.ai.z) < 60);
    const n = d.rd.node('chest');
    window.__docId = d.id;
    sb.applyHit(d, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.06, z: 1 }, damage: 12, impulse: 24, up: 6, radius: 0.5, source: 'bat', noCrit: true, part: 'body' });
    return { id: d.id, hp: d.hp, maxHp: d.maxHp, state: d.rd.state, x: +d.ai.x.toFixed(1), z: +d.ai.z.toFixed(1) };
  });
  check(hurt.hp < hurt.maxHp && hurt.state !== 'kin', `더미 부상 (hp ${hurt.hp.toFixed(0)}/${hurt.maxHp}, state=${hurt.state})`);
  await adv(1.0);
  const called = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const docs = sb.agents.filter((a) => a.kind === 'doctor');
    return { n: docs.length, states: docs.map((d) => d.docState), target: docs.map((d) => d.docTargetId), views: docs.map((d) => g.dummyViews.has(d.id) && g.dummyViews.get(d.id).skin.id) };
  });
  check(called.n >= 1 && called.target.includes(hurt.id) && called.views.some((v) => v === 'doctor'), `부상 더미에게 의사 소환 (의사 ${called.n}명 · 상태 ${called.states.join(',')} · 뷰 의사복)`);
  // 치료 자세(무릎 굽힘) 확인
  const kneel = await p.evaluate(() => {
    const sb = __ragdol.sandbox;
    const doc = sb.agents.find((a) => a.kind === 'doctor');
    if (!doc) return null;
    for (let i = 0; i < 60 * 8 && doc.docState !== 'treat'; i++) { sb.step(1 / 60); const evs = sb.drainEvents(); __ragdol.handleEvents(evs); }
    if (doc.docState !== 'treat') return { state: doc.docState };
    const pel = doc.rd.node('pelvis'), hd = doc.rd.node('head');
    return { state: doc.docState, pelvisY: +pel.y.toFixed(2), headY: +hd.y.toFixed(2) };
  });
  check(kneel && kneel.state === 'treat' && kneel.pelvisY < 0.75 && kneel.headY < 1.4, `의사가 더미 앞에서 무릎 굽혀 치료 (골반 높이 ${kneel?.pelvisY}m · 머리 ${kneel?.headY}m)`);
  await p.screenshot({ path: `${OUT}/v6-doctor.png` });
  await adv(3.0);
  const healed = await p.evaluate(() => {
    const sb = __ragdol.sandbox;
    const d = sb.dummies.find((x) => x.id === window.__docId);
    return { hp: d ? d.hp : -1, maxHp: d ? d.maxHp : -1, alive: d ? d.alive : false, docs: sb.agents.filter((a) => a.kind === 'doctor').map((x) => x.docState) };
  });
  check(healed.alive && healed.hp >= healed.maxHp, `치료 완료 → 더미 HP 회복 (${healed.hp}/${healed.maxHp}) · 의사 상태 ${healed.docs.join(',')}`);
  await adv(5.0);
  const gone = await p.evaluate(() => __ragdol.sandbox.agents.filter((a) => a.kind === 'doctor').length);
  check(gone === 0, '치료가 끝난 의사는 복귀(퇴장)');
}

// ── 6. 화면을 위로 180° (pitch) ─────────────────────────────────
section('6. 화면 위로 180° 회전 — 짐벌락/뒤집힘/NaN 없음');
{
  const res = await p.evaluate(() => {
    const g = __ragdol, c = g.cam, cam = g.camera;
    g.orbitBy(0, -50);
    const minPitch = c.pitch;
    g.orbitBy(0, +50);
    const maxPitch = c.pitch;
    const V = cam.position.constructor;
    const dir = new V();
    const out = [];
    for (const mode of ['third', 'first']) {
      g.viewMode = mode;
      for (const pitch of [0.3, 0.0, -0.6, -1.2, -Math.PI / 2, -2.2, -Math.PI + 0.001, -Math.PI]) {
        c.pitch = pitch;
        g.updateCamera(0.016);
        cam.getWorldDirection(dir);
        const f = g.camFwd;
        const dot = dir.x * f.x + dir.y * f.y + dir.z * f.z;
        const q = cam.quaternion;
        const fin = [q.x, q.y, q.z, q.w, cam.position.x, cam.position.y, cam.position.z, dir.x, dir.y, dir.z].every(Number.isFinite);
        out.push({ mode, pitchRaw: pitch, pitch: +pitch.toFixed(3), dot: +dot.toFixed(4), fy: +dir.y.toFixed(3), fin });
      }
    }
    g.viewMode = 'third';
    c.pitch = 0.34;
    g.updateCamera(0.016);
    return { minPitch, maxPitch, out };
  });
  check(Math.abs(res.minPitch - (-Math.PI)) < 1e-6, `위로 회전 한계 = -π (180°) — orbitBy(0,-50) → pitch ${res.minPitch.toFixed(4)}`);
  check(Math.abs(res.maxPitch - 1.12) < 1e-6, `아래 회전 한계 유지 (${res.maxPitch.toFixed(2)})`);
  const bad = res.out.filter((r) => !r.fin || r.dot < 0.999);
  check(bad.length === 0, `3인칭·1인칭 모두 모든 피치(-90° 통과 포함)에서 카메라 방향 일치 · NaN 0 (검사 ${res.out.length}개)`);
  const up = res.out.find((r) => r.mode === 'first' && Math.abs(r.pitchRaw + Math.PI / 2) < 1e-6);
  const back = res.out.find((r) => r.mode === 'first' && r.pitchRaw === -Math.PI);
  check(up && Math.abs(up.fy - 1) < 0.001, `피치 -90° → 정확히 하늘을 올려다봄 (dir.y=${up?.fy})`);
  check(back && Math.abs(back.fy) < 0.01 && back.dot > 0.999, `피치 -180° → 머리 위를 지나 뒤쪽 수평 시점 (dir.y=${back?.fy})`);
  // 실제 드래그(터치/마우스) 입력으로도 180°까지
  await p.evaluate(() => { const g = __ragdol; g.cam.pitch = 0.34; g.cam.yaw = 0; });
  await p.mouse.move(400, 640); await p.mouse.down();
  await p.mouse.move(400, 200, { steps: 8 }); await p.mouse.move(400, 30, { steps: 6 }); await p.mouse.move(400, 30);
  await p.mouse.up();
  await p.waitForTimeout(400);
  const dragged = await p.evaluate(() => ({ pitch: +__ragdol.cam.pitch.toFixed(3), fwdY: +__ragdol.camFwd.y.toFixed(3), fin: Number.isFinite(__ragdol.camera.quaternion.w) }));
  check(dragged.pitch < -1.2 && dragged.fin, `마우스 드래그로 위로 크게 회전 (pitch ${dragged.pitch} · 시선 y ${dragged.fwdY})`);
  await p.screenshot({ path: `${OUT}/v6-pitch-up.png` });
  await p.evaluate(() => { const g = __ragdol; g.cam.pitch = 0.34; g.cam.yaw = 0; g.updateCamera(0.016); });
}

// ── 7. 쥬라기 공원 — 우리 문 열기 · 공룡 탈출/포식 · 보안요원 열쇠 · 잠긴 우리 ──
section('7. 🦖 쥬라기 공원 — 문 열기 → 공룡 탈출 → 더미 추격/포식 · 보안요원 열쇠 → 인도미누스/D-렉스 해금');
{
  // 일반 우리(티라노, penIdx 0) 게이트 앞으로 이동
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox, pl = sb.player; pl.x = -126.5; pl.z = -16; pl.vx = 0; pl.vz = 0; g.cam.target.set(pl.x, 1.42, pl.z); g.cam.yaw = Math.PI * 0.5; g.cam.pitch = 0.2; });
  await p.waitForTimeout(900);
  const near = await p.evaluate(() => ({
    pen: __ragdol._nearGate ? __ragdol._nearGate.penIdx : -1,
    label: document.getElementById('interact-label').textContent,
    hidden: document.getElementById('btn-interact').classList.contains('hidden'),
  }));
  check(near.pen === 0 && !near.hidden && near.label.includes('문 열기'), `우리 문 앞 → "${near.label}" 버튼 표시 (pen ${near.pen})`);
  await p.screenshot({ path: `${OUT}/v6-jurassic-gate.png` });
  // PC E 키로 문 열기
  await p.keyboard.press('KeyE');
  await p.waitForTimeout(600);
  const opened = await p.evaluate(() => ({
    open: __ragdol.sandbox.gates[0].open, dino: __ragdol.sandbox.dinos.filter((d) => d.penIdx === 0).map((d) => d.state),
    blocked: __ragdol.sandbox.gates[0].obstacle.enabled, label: document.getElementById('interact-label').textContent,
  }));
  check(opened.open && !opened.blocked && opened.dino.every((s) => s === 'escape'), `E 키로 티라노 우리 문 열기 → 공룡 탈출 시작 (${opened.dino.join(',')})`);
  // 탈출 → 추격 → 물기 → 먹기 애니메이션
  await tally();
  let sawEat = null;
  for (let i = 0; i < 24 && !sawEat; i++) {
    await adv(1.0);
    const t = await tally();
    if (t.dinoEat) sawEat = t.dinoEat;
    const skip = await p.evaluate(() => { window.__tally = window.__tally || {}; for (const k of Object.keys(window.__tally)) {} return true; });
    void skip;
  }
  const hunt = await p.evaluate(() => {
    const sb = __ragdol.sandbox, dn = sb.dinos.find((d) => d.penIdx === 0);
    return { state: dn.state, x: +dn.x.toFixed(1), z: +dn.z.toFixed(1), outOfPen: dn.x > -128 || dn.z > -8, dummies: sb.dummies.length, alive: sb.aliveCount() };
  });
  check(hunt.outOfPen && (sawEat || hunt.state === 'eat' || hunt.state === 'bite' || hunt.state === 'hunt'), `티라노가 우리를 빠져나와 더미를 추격·포식 (상태 ${hunt.state} · 위치 ${hunt.x},${hunt.z} · 포식 이벤트 ${sawEat ? '발생' : '진행 중'})`);
  await p.screenshot({ path: `${OUT}/v6-dino-out.png` });
  // 잠긴 우리(인도미누스, penIdx 8) — 열쇠 없이 못 엶
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox, pl = sb.player; pl.x = -126.5; pl.z = -88; pl.vx = 0; pl.vz = 0; g.cam.target.set(pl.x, 1.42, pl.z); });
  await p.waitForTimeout(900);
  const lockInfo = await p.evaluate(() => ({ pen: __ragdol._nearGate ? __ragdol._nearGate.penIdx : -1, label: document.getElementById('interact-label').textContent, locked: document.getElementById('btn-interact').classList.contains('locked') }));
  check(lockInfo.pen === 8 && lockInfo.label.includes('보안 열쇠 필요') && lockInfo.locked, `잠긴 우리 앞 → "${lockInfo.label}" (열쇠 없음)`);
  await p.evaluate(() => { document.getElementById('btn-interact').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); });
  await p.waitForTimeout(400);
  const stillLocked = await p.evaluate(() => ({ open: __ragdol.sandbox.gates[8].open, locked: __ragdol.sandbox.gates[8].locked, dino: __ragdol.sandbox.dinos.filter((d) => d.penIdx === 8).map((d) => d.state) }));
  check(!stillLocked.open && stillLocked.locked && stillLocked.dino.every((s) => s === 'pen'), '열쇠 없이는 인도미누스 렉스 우리가 열리지 않음');
  // 보안요원 처치 → 열쇠 드롭 (드롭 확률 판정을 위해 rng 고정)
  const guardKill = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const orig = sb.rng;
    sb.rng = () => 0.05;
    const gd = sb.agents.find((a) => a.kind === 'security' && a.alive);
    for (let i = 0; i < 16 && gd.alive; i++) { const n = gd.rd.node('chest'); sb.applyHit(gd, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0, z: 1 }, damage: 40, impulse: 6, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    sb.rng = orig;
    const evs = sb.drainEvents(); for (const e of evs) (window.__tally = window.__tally || {})[e.type] = (window.__tally[e.type] || 0) + 1; g.handleEvents(evs);
    return { dead: !gd.alive, drops: sb.keyDrops.length, keyViews: g.keyViews.size, queued: sb._guardQueue.length };
  });
  check(guardKill.dead && guardKill.drops >= 1 && guardKill.keyViews >= 1, `보안요원 처치 → 황금 보안 열쇠 드롭 (드롭 ${guardKill.drops}개 · 3D 열쇠 뷰 ${guardKill.keyViews}개 · 재출동 예약 ${guardKill.queued})`);
  // 열쇠 줍기
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox, k = sb.keyDrops[0]; sb.player.x = k.x; sb.player.z = k.z; g.cam.target.set(k.x, 1.42, k.z); });
  await adv(0.3);
  await p.waitForTimeout(400);
  const picked = await p.evaluate(() => ({ keys: __ragdol.sandbox.keys, hidden: document.getElementById('key-pill').classList.contains('hidden'), val: document.getElementById('key-val').textContent, label: document.getElementById('interact-label').textContent }));
  check(picked.keys === 1 && !picked.hidden && picked.val === '1', `다가가면 열쇠 자동 획득 (보유 ${picked.keys}개 · HUD 열쇠 표시 "${picked.val}")`);
  // 열쇠로 잠긴 우리 해금
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox, pl = sb.player; pl.x = -126.5; pl.z = -88; pl.vx = 0; pl.vz = 0; g.cam.target.set(pl.x, 1.42, pl.z); });
  await p.waitForTimeout(700);
  const unlockLabel = await p.evaluate(() => document.getElementById('interact-label').textContent);
  check(unlockLabel.includes('열쇠로 해금'), `열쇠 보유 시 버튼 → "${unlockLabel}"`);
  await p.keyboard.press('KeyE');
  await p.waitForTimeout(500);
  const unlocked = await p.evaluate(() => ({
    open: __ragdol.sandbox.gates[8].open, keys: __ragdol.sandbox.keys, dino: __ragdol.sandbox.dinos.filter((d) => d.penIdx === 8).map((d) => d.state),
    hidden: document.getElementById('key-pill').classList.contains('hidden'),
  }));
  check(unlocked.open && unlocked.keys === 0 && unlocked.dino.every((s) => s === 'escape') && unlocked.hidden, `열쇠 1개 소비 → 인도미누스 렉스 우리 해금 · 탈출 (${unlocked.dino.join(',')} · 남은 열쇠 ${unlocked.keys})`);
  await adv(2.5);
  await p.screenshot({ path: `${OUT}/v6-indominus.png` });

  // 🔄 리셋 → 공룡 우리로 복귀 + 문 닫힘 + 열쇠 초기화
  await p.evaluate(() => { document.getElementById('btn-reset').click(); });
  await p.waitForTimeout(800);
  const reset = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    return {
      gatesClosed: sb.gates.every((x) => !x.open && x.obstacle.enabled !== false), locked: sb.gates.filter((x) => x.locked).map((x) => x.penIdx).join(','),
      dinosInPen: sb.dinos.every((d) => d.state === 'pen'), keys: sb.keys, drops: sb.keyDrops.length, views: g.keyViews.size, dinoViews: g.dinoViews.length, star: sb.wanted.star,
      gateViewsClosed: sb.layout.gates.every((x) => x.penIdx >= 0),
    };
  });
  check(reset.gatesClosed && reset.locked === '8,9' && reset.dinosInPen && reset.keys === 0 && reset.drops === 0 && reset.views === 0 && reset.star === 0, `🔄 리셋 → 공룡 13마리 우리 복귀 · 게이트 10개 닫힘 · 잠긴 우리 재잠금(${reset.locked}) · 열쇠 초기화`);
  await p.waitForTimeout(700);
  const gateAnim = await p.evaluate(() => { const g = __ragdol; return { doorY: g.stageInfo ? [...(g.stageInfo.__gates || [])] : null }; });
  void gateAnim;
}

// ── 8. 콘솔 오류 0건 ───────────────────────────────────────────
section('8. 콘솔/페이지 오류');
check(errs.length === 0, `콘솔·페이지 오류 ${errs.length}건`);

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
