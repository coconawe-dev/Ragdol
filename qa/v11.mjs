// RAGDOL v11 QA — 공원 경찰·군인 출동 토글 · 거인 ×20 & 거인의 집 176×148×80 확대 · 고양이 집/강아지 집 & 거대 고양이·개 ·
//                  더미 먹는 모션 · 더미/ NPC 약한 피격 흔들림(jolt) · 거인 가슴 과녁 제거 · 콘솔 오류 0
// 실행: bash qa/run.sh qa/v11.mjs   (URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v11';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const clearEv = () => p.evaluate(() => { window.__evLog = []; });
const shot = async (name, ms = 300) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } };

await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
await p.waitForTimeout(400);

// ══════════════════════════════════════════════════════════════
section('1. ⚙️ 설정 — "🌳 공원 경찰·군인 출동" 토글 (저장 · 공원 OFF · 도시 ON)');
{
  await p.click('#btn-settings');
  await p.waitForTimeout(250);
  const ui = await p.evaluate(() => {
    const pw = document.getElementById('set-park-wanted');
    const w = document.getElementById('set-wanted');
    const rows = [...document.querySelectorAll('#settings .set-row')];
    const ri = rows.findIndex((r) => r.contains(w)), pi = rows.findIndex((r) => r.contains(pw));
    return {
      exists: !!pw, on: pw ? pw.classList.contains('on') : false, aria: pw ? pw.getAttribute('aria-checked') : '',
      label: pw ? pw.closest('.set-row').textContent.replace(/\s+/g, ' ').trim().slice(0, 70) : '',
      afterWanted: pi >= 0 && ri >= 0 && pi > ri, rows: rows.length, save: __ragdol.save.parkWantedEnabled,
    };
  });
  check(ui.exists && ui.on && ui.aria === 'true' && ui.afterWanted && ui.save === true, `⚙️ 설정에 "공원 경찰·군인 출동" 토글 (기존 경찰 토글 바로 아래 · 기본 ON · ${ui.label}…)`);
  await p.click('#set-park-wanted');
  await waitFrames(2);
  const off = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, pw = document.getElementById('set-park-wanted');
    sb._addWanted(60);
    return { save: g.save.parkWantedEnabled, enabled: sb.wanted.enabled, aria: pw.getAttribute('aria-checked'), on: pw.classList.contains('on'), star: sb.wanted.star, score: sb.wanted.score, units: sb.agents.filter((a) => a.unitDef).length, helis: sb.helis.length, stage: sb.stage.id };
  });
  check(off.save === false && off.enabled === false && off.aria === 'false' && !off.on, `🌳 공원 경찰·군인 출동 OFF → 저장 ${off.save} · 스위치 OFF`);
  check(off.stage === 'park' && off.star === 0 && off.score === 0 && off.units === 0 && off.helis === 0, `🚫 공원 OFF: 점수를 올려도 별 ${off.star} · 병력 ${off.units}명 · 헬기 ${off.helis}대`);
  await p.click('#settings-close');
  await p.waitForTimeout(200);
  const hud = await p.evaluate(() => document.getElementById('wanted-wrap').classList.contains('hidden'));
  check(hud, '🖥️ 공원 OFF 상태에서 지명수배 별 HUD 숨김');

  // 새로고침 후 유지
  await p.evaluate(() => { __ragdol.persist(); });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
  await p.waitForTimeout(300);
  const restored = await p.evaluate(() => ({ save: __ragdol.save.parkWantedEnabled, enabled: __ragdol.sandbox.wanted.enabled, aria: document.getElementById('set-park-wanted').getAttribute('aria-checked') }));
  check(restored.save === false && restored.enabled === false && restored.aria === 'false', '💾 새로고침 후에도 공원 OFF 유지 (localStorage · 스위치 OFF)');

  // 도시에서는 정상 출동
  await p.evaluate(() => { __ragdol.switchStage('city'); });
  await p.waitForTimeout(900);
  const city = await p.evaluate(() => {
    const sb = __ragdol.sandbox; sb._addWanted(60);
    return { stage: sb.stage.id, enabled: sb.wanted.enabled, star: sb.wanted.star, units: sb.agents.filter((a) => a.unitDef).length };
  });
  check(city.stage === 'city' && city.enabled === true && city.star > 0 && city.units > 0, `🏙️ 공원 OFF여도 도시는 정상 출동 (별 ★${city.star} · 병력 ${city.units}명)`);
  // 공원으로 돌아오면 다시 OFF
  await p.evaluate(() => { __ragdol.switchStage('park'); });
  await p.waitForTimeout(700);
  const backPark = await p.evaluate(() => { const sb = __ragdol.sandbox; sb._addWanted(40); return { stage: sb.stage.id, enabled: sb.wanted.enabled, star: sb.wanted.star, units: sb.agents.filter((a) => a.unitDef).length }; });
  check(backPark.stage === 'park' && backPark.enabled === false && backPark.star === 0 && backPark.units === 0, '🌳 도시 → 공원 복귀 시 다시 출동 OFF');
  // 다시 켜기
  await p.click('#btn-settings'); await p.waitForTimeout(200);
  await p.click('#set-park-wanted'); await waitFrames(2);
  const on2 = await p.evaluate(() => { const sb = __ragdol.sandbox; return { save: __ragdol.save.parkWantedEnabled, enabled: sb.wanted.enabled }; });
  await p.click('#settings-close'); await p.waitForTimeout(150);
  check(on2.save === true && on2.enabled === true, '🌳 공원 경찰·군인 출동 다시 ON → 공원에서도 지명수배·출동 활성');
}

// ══════════════════════════════════════════════════════════════
section('2. 🏠 거인의 집 확대(176×148×80m) · 거인 ×20 · 가슴 과녁 제거');
{
  await p.evaluate(() => { __ragdol.switchStage('giant_house'); });
  await p.waitForTimeout(1100);
  const gh = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    let meshes = 0; g.stage.group.traverse((o) => { if (o.isMesh) meshes++; });
    return { stage: sb.stage.id, halfX: sb.stage.halfX, halfZ: sb.stage.halfZ, height: sb.stage.height, n: sb.dummies.length, meshes, pl: { x: +sb.player.x.toFixed(1), z: +sb.player.z.toFixed(1) }, mounts: document.getElementById('stage-name').textContent };
  });
  check(gh.stage === 'giant_house' && gh.halfX === 88 && gh.halfZ === 74 && gh.height === 80 && gh.mounts === '거인의 집', `🏠 거인의 집 ${gh.halfX * 2}×${gh.halfZ * 2}×높이 ${gh.height}m · 더미 ${gh.n}마리 · 메시 ${gh.meshes}개`);
  await clearEv();
  await p.click('#btn-giant');
  await waitFrames(6);
  const g1 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const giants = sb.dummies.filter((d) => d.isGiant);
    const dm = giants[giants.length - 1];
    const v = g.dummyViews.get(dm.id);
    const head = dm.rd.node('head');
    return {
      n: giants.length, scale: dm.scale, bodyScale: v ? v._bodyScale : 0, headY: +head.y.toFixed(1),
      chestTargets: v && v._chestTarget ? v._chestTarget.length : -1,
      chestVisible: v && v._chestTarget ? v._chestTarget.some((m) => m.visible) : null,
      giantFace: v ? v.giantFace.visible : false, near: +Math.hypot(dm.ai.x - sb.player.x, dm.ai.z - sb.player.z).toFixed(1),
      inside: Math.abs(dm.ai.x) <= 88 && Math.abs(dm.ai.z) <= 74,
    };
  });
  check(g1.n === 1 && g1.scale === 20 && Math.abs(g1.bodyScale - 20) < 0.01 && g1.headY > 30 && g1.giantFace, `🗿 거인 소환 — 스케일 ×${g1.scale} · 몸체 배율 ${g1.bodyScale} · 머리 높이 ${g1.headY}m · 거인 얼굴 표시`);
  check(g1.chestTargets >= 2 && g1.chestVisible === false, `🎯 거인 가슴 과녁(빨간/흰 타깃 마크 ${g1.chestTargets}개) 숨김 — 거인에게 과녁 없음`);
  check(g1.near >= 15 && g1.near <= 60 && g1.inside, `📍 플레이어 앞 ${g1.near}m · 실내(±88×±74m) 안 스폰`);
  // 카메라를 멀리 당겨 초거대 거인을 볼 수 있는지 (거인의 집 전용 줌 한도)
  await p.evaluate(() => { const g = __ragdol; g.cam.zoomMul = 4.4; g.cam.pitch = 0.4; });
  await waitFrames(5);
  const cam = await p.evaluate(() => {
    const g = __ragdol; const c = g.camera.position, sb = g.sandbox;
    return { dist: +Math.hypot(c.x - sb.player.x, c.y - (sb.player.y + 1.42), c.z - sb.player.z).toFixed(1), zoom: g.cam.zoomMul, inside: Math.abs(c.x) <= 88.01 && Math.abs(c.z) <= 74.01 && c.y <= 80 };
  });
  check(cam.dist > 18 && cam.inside, `🎥 거인의 집 전용 카메라 줌 — 거리 ${cam.dist}m (최대 28m) · 실내 유지`);
  await p.evaluate(() => { __ragdol.cam.zoomMul = 1.6; __ragdol.cam.pitch = 0.3; });
  await shot('v11-giant-20-house');
  // 약한 피격에도 흔들림(jolt) — 더미·NPC
  const jolt = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    for (const d of sb.dummies) { if (d.alive && !d.isGiant) { d.ai.state = 'idle'; d.ai.waitT = 999; if (d.rd.state !== 'kin') { d.rd.reset(d.ai.x, d.ai.z, d.ai.facing, false); d.rd.setKinematic(); } } }
    const dm = sb.dummies.find((d) => d.alive && !d.isGiant && d.rd.state === 'kin');
    dm.grace = 99; dm.hp = dm.maxHp = 100;
    const c = dm.rd.node('chest');
    sb.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0.3, y: 0, z: 1 }, damage: 8, impulse: 5, up: 1.2, radius: 0.3, source: 'katana', noCrit: true });
    const opt = sb._joltOf(dm);
    return { state: dm.rd.state, joltT: +dm.joltT.toFixed(2), amt: +dm.joltAmt.toFixed(2), dur: +dm.joltDur.toFixed(2), opt: !!opt, f: opt ? +opt.f.toFixed(2) : 0, s: opt ? +opt.s.toFixed(2) : 0 };
  });
  check(jolt.state === 'kin' && jolt.joltT > 0 && jolt.amt > 0.3 && jolt.dur >= 0.18 && jolt.opt, `🔪 약한 칼 피격 → 넘어지지 않고 흔들림(jolt ${jolt.joltT}s · 강도 ${jolt.amt} · 앞뒤 ${jolt.f} 좌우 ${jolt.s})`);
  await waitFrames(3);
  await p.evaluate(() => { __ragdol.resetPark(); __ragdol.switchStage('giant_house'); });
  await p.waitForTimeout(950);
}

// ══════════════════════════════════════════════════════════════
section('3. 🐱 고양이 집 · 🐶 강아지 집 — 배치 · 소환 패드 · 거대 고양이/개 소환');
{
  const info = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const hs = sb.petHouses || [];
    const L = g.stage.layout || {};
    return {
      n: hs.length,
      pets: hs.map((h) => ({ kind: h.kind, name: h.name, w: Math.round(h.w), d: Math.round(h.d), h: Math.round(h.h), pad: { x: +h.pad.x.toFixed(1), z: +h.pad.z.toFixed(1), r: +h.pad.r.toFixed(1) }, dir: h.dir })),
      walls: sb.obstacles.filter((o) => o.kind === 'petHouseWall').length,
    };
  });
  check(info.n === 2 && info.pets[0].kind === 'cat' && info.pets[1].kind === 'dog' && info.pets[0].name === '고양이 집' && info.pets[1].name === '강아지 집', `🏠 고양이 집(${info.pets[0].w}×${info.pets[0].d}×${info.pets[0].h}m) · 강아지 집(${info.pets[1].w}×${info.pets[1].d}×${info.pets[1].h}m) 배치`);
  check(info.walls >= 10 && info.pets.every((h) => h.pad.r > 3), `🧱 펫 하우스 벽 장애물 ${info.walls}개 · 소환 패드 반지름 ${info.pets[0].pad.r}m`);

  // 고양이 집 안 소환 패드로 이동 → 상호작용 버튼 표시 → 클릭 → 거대 고양이 소환
  const catPad = info.pets[0].pad;
  await p.evaluate(([x, z]) => { const g = __ragdol, pl = g.sandbox.player; pl.x = x; pl.z = z; pl.vx = 0; pl.vz = 0; g.cam.target.set(x, 1.42, z); g.cam.yaw = 0.7; g.cam.pitch = 0.22; g.cam.zoomMul = 1.6; }, [catPad.x, catPad.z]);
  await waitFrames(6);
  const catNear = await p.evaluate(() => { const g = __ragdol, b = document.getElementById('btn-interact'); return { near: g._nearPet ? g._nearPet.kind : null, hidden: b.classList.contains('hidden'), label: document.getElementById('interact-label').textContent }; });
  check(catNear.near === 'cat' && !catNear.hidden && /거대 고양이/.test(catNear.label), `🔘 고양이 집 패드 위 → 상호작용 버튼 "${catNear.label}" 표시`);
  await shot('v11-cat-house-pad');
  await p.click('#btn-interact');
  await waitFrames(6);
  const cat = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const pet = sb.pets.find((x) => x.kind === 'cat');
    const v = pet ? g.petViews.get(pet.id) : null;
    return pet ? {
      n: sb.pets.length, kind: pet.kind, name: pet.name, hp: pet.hp, maxHp: pet.maxHp, x: +pet.x.toFixed(1), z: +pet.z.toFixed(1),
      view: !!v, plate: v && v.nameSprite ? v.nameSprite.userData.nameplate.text : '', hpBar: !!(v && v.hpSprite), heightH: v ? +v.heightH.toFixed(1) : 0, scale: pet.viewScale,
    } : { n: 0 };
  });
  check(cat.n >= 1 && cat.kind === 'cat' && cat.name === '거대 고양이' && cat.view && cat.plate === '거대 고양이' && cat.hpBar && cat.heightH >= 10,
    `🐱 고양이 집 버튼 → 거대 고양이 소환 (높이 ${cat.heightH}m · ${cat.scale}배 모델 · HP ${cat.hp}/${cat.maxHp} · 이름표 "${cat.plate}" · 체력바)`);

  // 강아지 집 패드 → 거대 개 소환
  const dogPad = info.pets[1].pad;
  await p.evaluate(([x, z]) => { const g = __ragdol, pl = g.sandbox.player; pl.x = x; pl.z = z; pl.vx = 0; pl.vz = 0; g.cam.target.set(x, 1.42, z); g.cam.yaw = 2.5; g.cam.pitch = 0.22; g.cam.zoomMul = 1.6; }, [dogPad.x, dogPad.z]);
  await waitFrames(6);
  const dogNear = await p.evaluate(() => { const g = __ragdol, b = document.getElementById('btn-interact'); return { near: g._nearPet ? g._nearPet.kind : null, hidden: b.classList.contains('hidden'), label: document.getElementById('interact-label').textContent }; });
  check(dogNear.near === 'dog' && !dogNear.hidden && /거대 개/.test(dogNear.label), `🔘 강아지 집 패드 위 → 상호작용 버튼 "${dogNear.label}" 표시`);
  await shot('v11-dog-house-pad');
  await p.click('#btn-interact');
  await waitFrames(6);
  const dog = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const pet = sb.pets.find((x) => x.kind === 'dog');
    const v = pet ? g.petViews.get(pet.id) : null;
    return pet ? { n: sb.pets.length, kind: pet.kind, name: pet.name, hp: pet.hp, view: !!v, plate: v && v.nameSprite ? v.nameSprite.userData.nameplate.text : '', hpBar: !!(v && v.hpSprite), heightH: v ? +v.heightH.toFixed(1) : 0 } : { n: 0 };
  });
  check(dog.n >= 2 && dog.kind === 'dog' && dog.name === '거대 개' && dog.view && dog.plate === '거대 개' && dog.hpBar && dog.heightH >= 10,
    `🐶 강아지 집 버튼 → 거대 개 소환 (높이 ${dog.heightH}m · HP ${dog.hp} · 이름표 "${dog.plate}" · 체력바)`);

  // 거대 고양이·개 화면에 보이게 시점 잡아 스크린샷
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const cat2 = sb.pets.find((x) => x.kind === 'cat');
    const pl = sb.player;
    if (cat2) { pl.x = cat2.x + 10; pl.z = cat2.z + 26; g.cam.target.set(pl.x, 1.42, pl.z); g.cam.yaw = Math.atan2(-(cat2.x - pl.x), -(cat2.z - pl.z)); g.cam.pitch = 0.05; g.cam.zoomMul = 2.6; }
  });
  await waitFrames(6);
  await shot('v11-giant-cat-dog');
}

// ══════════════════════════════════════════════════════════════
section('4. 😋 거대 고양이·개 — 더미 물고 씹고 삼키는 모션');
{
  // 단계를 깨끗이 다시 시작 (고양이·개 새로 소환 · 다른 더미는 멀리 치워 둔다)
  await p.evaluate(() => { __ragdol.switchStage('giant_house'); });
  await p.waitForTimeout(900);
  await clearEv();
  // 고양이 소환 직후 바로 앞에 먹잇감 하나만 두기
  const setup = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    for (const o of sb.dummies) { o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = -82; o.ai.z = -68; o.rd.setKinematic(); }
    const cat = g.summonPet('cat');
    if (!cat) return { ok: false };
    const d = sb.dummies[0];
    d.alive = true; d.hp = d.maxHp = 100; d.grace = 99; d.ai.state = 'idle'; d.ai.waitT = 999;
    const fx = Math.sin(cat.yaw), fz = Math.cos(cat.yaw);
    d.ai.x = cat.x + fx * (cat.bodyR + 8); d.ai.z = cat.z + fz * (cat.bodyR + 8);
    d.rd.reset(d.ai.x, d.ai.z, 0, false); d.rd.setKinematic();
    cat.attackCd = 0;
    return { ok: true, dist: +Math.hypot(d.ai.x - cat.x, d.ai.z - cat.z).toFixed(1), catId: cat.id, snackId: d.id };
  });
  check(setup.ok, `🎯 거대 고양이 앞 ${setup.dist}m에 더미 배치`);
  // 이벤트가 쌓일 때까지 대기 (물기 → 씹기 → 삼키기)
  const eaten = await p.waitForFunction(() => (window.__evLog || []).some((e) => e.startsWith('petSwallow')), null, { timeout: 90000 }).then(() => true).catch(() => false);
  const log1 = await p.evaluate(() => ({ ev: (window.__evLog || []).filter((e) => e.startsWith('pet')), pets: __ragdol.sandbox.pets.map((x) => ({ kind: x.kind, state: x.state, preyId: x.preyId })), hasOld: __ragdol.sandbox.dummies.some((d) => d.id === window.__snackId) }));
  const has = (t) => log1.ev.some((e) => e.startsWith(t));
  check(eaten && has('petGrab') && has('petBite') && has('petChew') && has('petSwallow'), `🐱 거대 고양이 먹는 모션 발동: ${[...new Set(log1.ev.map((e) => e.split(':')[0]))].join(' → ')}`);
  // 씹는 중간 스크린샷 (고양이 시점으로)
  await shot('v11-cat-eat');
  // 개도 같은 흐름 — 단계를 다시 시작해 강아지 집 버튼으로 소환
  await p.evaluate(() => { __ragdol.switchStage('giant_house'); });
  await p.waitForTimeout(900);
  await clearEv();
  const setup2 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    for (const o of sb.dummies) { o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = 82; o.ai.z = 68; o.rd.setKinematic(); }
    const dog = g.summonPet('dog');
    if (!dog) return { ok: false };
    const d = sb.dummies[0];
    d.alive = true; d.hp = d.maxHp = 100; d.grace = 99; d.ai.state = 'idle'; d.ai.waitT = 999;
    const fx = Math.sin(dog.yaw), fz = Math.cos(dog.yaw);
    d.ai.x = dog.x + fx * (dog.bodyR + 8); d.ai.z = dog.z + fz * (dog.bodyR + 8);
    d.rd.reset(d.ai.x, d.ai.z, 0, false); d.rd.setKinematic();
    dog.attackCd = 0;
    return { ok: true, dist: +Math.hypot(d.ai.x - dog.x, d.ai.z - dog.z).toFixed(1) };
  });
  const eaten2 = await p.waitForFunction(() => (window.__evLog || []).some((e) => e.startsWith('petSwallow')), null, { timeout: 90000 }).then(() => true).catch(() => false);
  const log2 = await p.evaluate(() => (window.__evLog || []).filter((e) => e.startsWith('pet')));
  check(setup2.ok && eaten2 && log2.some((e) => e.startsWith('petGrab')) && log2.some((e) => e.startsWith('petBite')) && log2.some((e) => e.startsWith('petChew')) && log2.some((e) => e.startsWith('petSwallow')), `🐶 거대 개도 더미를 물어 씹고 삼킴 (${[...new Set(log2.map((e) => e.split(':')[0]))].join(' → ')})`);
}

// ══════════════════════════════════════════════════════════════
section('5. 정리 — 다른 맵 전환 시 거인·고양이·개 정리 · 콘솔 오류');
{
  await p.evaluate(() => { __ragdol.switchStage('park'); });
  await p.waitForTimeout(800);
  const after = await p.evaluate(() => ({ stage: __ragdol.sandbox.stage.id, pets: __ragdol.sandbox.pets.length, petViews: __ragdol.petViews.size, giants: __ragdol.sandbox.dummies.filter((d) => d.isGiant).length }));
  check(after.stage === 'park' && after.pets === 0 && after.petViews === 0 && after.giants === 0, `🔄 공원 전환 → 거인·고양이·개 모두 정리 (pets ${after.pets} · 뷰 ${after.petViews})`);
  await waitFrames(4);
  // 헤드리스 SwiftShader 는 장시간 실행 뒤 WebGL 컨텍스트가 끊기며 THREE.WebGLProgram 셰이더 오류를 뱉는다 (기기 무관) — 컨텍스트 끊김 때만 그 오류를 제외
  const glLost = await p.evaluate(() => { try { return __ragdol.renderer.getContext().isContextLost(); } catch { return false; } });
  const shaderOnly = (s) => /WebGLProgram|Shader Error|VALIDATE_STATUS|Program Info Log/.test(s);
  const realErrs = glLost ? errs.filter((e) => !shaderOnly(e)) : errs;
  check(realErrs.length === 0, `✅ 콘솔/페이지 오류 0건 (${realErrs.length}${glLost ? ` · SwiftShader 컨텍스트 끊김으로 인한 셰이더 로그 ${errs.length - realErrs.length}건 제외` : ` / ${errs.length}`})`);
}
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
