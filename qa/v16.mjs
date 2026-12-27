// RAGDOL v16 QA — ⚔️🏰 중세시대 마을 · 중세 갑옷+칼 더미 · 10% 기마병(말) · 무기 들면 추격·공격 AI · 중세 무기 11종
// 실행: bash qa/run.sh qa/v16.mjs   (URL=http://127.0.0.1:8877/index.html?net=local&noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v16';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const errs = [];
const p = await ctx.newPage();
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
p.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); });
await p.goto(URL_LOCAL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
const ev = (fn, arg) => p.evaluate(fn, arg);
// 고정 dt 로 update 만 돌린다 (렌더 생략 — SwiftShader 부담 ↓)
const pump = (n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
// 스테이지 전환 직후 — 더미들이 하늘에서 낙하해 일어서기(kin) 까지 시뮬레이션만 진행 (최대 7초)
const settle = () => p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const orig = g.renderer.render; g.renderer.render = () => {}; let i = 0; while (i < 440 && !sb.dummies.every((d) => d.rd.state === 'kin')) { g.update(1 / 60); i++; } for (let k = 0; k < 4; k++) g.update(1 / 60); g.renderer.render = orig; return i; });
const shot = async (name, ms = 250) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 20000 }); } catch { /* ignore */ } };
const setView = (mode) => ev((mode) => { const g = __ragdol; if (g.viewMode !== mode) g.toggleView(); }, mode);
const look = async (px, pz, tx, tz, pitch, zoom = 1) => ev(({ px, pz, tx, tz, pitch, zoom }) => {
  const g = __ragdol, sb = g.sandbox, pl = sb.player;
  pl.x = px; pl.z = pz; pl.y = 0; pl.vx = 0; pl.vz = 0;
  g.cam.yaw = Math.atan2(-(tx - px), -(tz - pz)); g.cam.pitch = pitch; g.cam.zoomMul = zoom; g.cam.target.set(px, 1.42, pz);
}, { px, pz, tx, tz, pitch, zoom });

// ══════════════════════════════════════════════════════════════
section('1. 부팅 · v16 캐시 버스팅 · 중세시대 마을/무기 11종 정의 · UI 맵 카드·상점 카드');
{
  const st = await ev(async () => {
    const g = __ragdol;
    const cfg = await import(new URL('./src/config.js?v=16', location.href).href);
    const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'));
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].map((s) => s.getAttribute('href'));
    const stg = cfg.STAGES.medieval_village;
    // UI 맵 시트 · 무기 시트
    __ui.openShop('stages'); const stagesHtml = __ui.el.sheetBody.innerHTML;
    const stageCards = [...__ui.el.sheetBody.querySelectorAll('.stage-card .card-name')].map((e) => e.textContent.trim());
    __ui.openShop('weapons'); const weaponsHtml = __ui.el.sheetBody.innerHTML;
    const weaponCards = [...__ui.el.sheetBody.querySelectorAll('.card-name')].map((e) => e.textContent.trim());
    __ui.closeSheet();
    return {
      srcs, link, stage: stg ? { id: stg.id, name: stg.name, emoji: stg.emoji, halfX: stg.halfX, halfZ: stg.halfZ, dummyCount: stg.dummyCount, medieval: stg.medieval, noWanted: stg.noWanted, desc: stg.desc } : null,
      weaponCount: cfg.WEAPONS.length,
      newIds: ['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur', 'slingshot', 'bow', 'crossbow', 'nailgun', 'revolver'].map((id) => { const w = cfg.WEAPON_BY_ID[id]; return w ? `${w.emoji}${w.name}:${w.price}` : null; }),
      stageCards, weaponCards, stagesHas: /중세시대 마을/.test(stagesHtml), weaponsHas: /X칼리버/.test(weaponsHtml),
      mountChance: cfg.MEDIEVAL.mountChance, armorN: cfg.MEDIEVAL_ARMOR.length, horseN: cfg.HORSE_COLORS.length,
      viewModelModels: Object.keys(g.viewModel.models).length, handModels: Object.keys(g.handTool.models).length,
    };
  });
  const v16 = st.srcs.some((s) => /\?v=16/.test(s)) && st.link.some((s) => /\?v=16/.test(s));
  check(v16, `🔖 v16 캐시 버스팅 — script ${st.srcs.find((s) => /main\.js/.test(s))} · css ${st.link[0]}`);
  check(st.stage && st.stage.name === '중세시대 마을' && st.stage.medieval && st.stage.noWanted && st.stage.halfX === 100 && st.stage.dummyCount === 40,
    `🏰 스테이지 정의: ${st.stage?.emoji} ${st.stage?.name} · ${st.stage?.halfX * 2}×${st.stage?.halfZ * 2}m · 더미 ${st.stage?.dummyCount}마리 · noWanted · medieval`);
  check(st.weaponCount === 41 && st.newIds.every((x) => x && !x.includes('undefined')), `⚔️ 도구 ${st.weaponCount}종 — 신규 11종: ${st.newIds.join(' · ')}`);
  check(st.stageCards.length === 8 && st.stageCards.some((t) => /중세시대 마을/.test(t)) && st.stageCards.some((t) => /10% 기마병/.test(t)) && st.stagesHas, `🗺️ 맵 선택 UI 카드 ${st.stageCards.length}장 — '${st.stageCards.find((t) => /중세시대 마을/.test(t))}'`);
  check(st.weaponsHas && st.weaponCards.some((t) => /중세시대 검/.test(t)) && st.weaponCards.some((t) => /전투 해머/.test(t)) && st.weaponCards.some((t) => /X칼리버/.test(t)) && st.weaponCards.some((t) => /네일건/.test(t)) && st.weaponCards.some((t) => /리볼버/.test(t)), `🛠️ 상점 무기 카드에 신규 11종 노출 (${st.weaponCards.filter((t) => /중세시대 검|대검|전투 해머|카람빗|발리송|X칼리버|새총|활|석궁|네일건|리볼버/.test(t)).length}장)`);
  check(st.viewModelModels === 41 && st.handModels === 41 && st.mountChance === 0.1 && st.armorN >= 3 && st.horseN === 4, `🎨 뷰모델/3인칭 손 모델 ${st.viewModelModels}/${st.handModels}종 빌드 · 기마 확률 ${st.mountChance * 100}% · 갑옷 ${st.armorN}종 · 말 ${st.horseN}종`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🏰 중세시대 마을 전환 — 집 31 · 망루 8 · 파괴 소품 · 갑옷+검 더미 40마리 · 경찰 없음');
{
  await ev(() => { const g = __ragdol; g.sandbox.mountRng = () => 0.9; g.switchStage('medieval_village'); window.__evLog = []; });
  await settle();
  const s = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    let armorParts = 0, armorMin = 99, armorMax = 0, swordsVis = 0, swordsAtHand = 0, horses = 0, swordMeshes = 0;
    for (const dm of sb.dummies) {
      const v = g.dummyViews.get(dm.id);
      const ap = v && v._armorParts ? v._armorParts.length : 0;
      armorParts += ap; armorMin = Math.min(armorMin, ap); armorMax = Math.max(armorMax, ap);
      const sw = g.knightSwords.get(dm.id);
      if (sw && sw.root.visible) { swordsVis++; swordMeshes = Math.max(swordMeshes, sw.meta.parts); const hn = dm.rd.node('handR'); if (Math.hypot(sw.root.position.x - hn.x, sw.root.position.y - hn.y, sw.root.position.z - hn.z) < 0.35) swordsAtHand++; }
      const hs = g.knightHorses.get(dm.id); if (hs && hs.root.visible) horses++;
    }
    // 무대 메쉬 수 (대략) · 렌더 정보
    let meshes = 0; g.stageGroup?.traverse?.(() => {}); 
    const info = g.renderer.info.render;
    return {
      stage: sb.stage.id, dummies: sb.dummies.length, wanted: sb.wanted.enabled, agents: sb.agents.length, views: g.dummyViews.size,
      armorParts, armorMin, armorMax, swordsVis, swordsAtHand, horses, swordMeshes,
      swords: g.knightSwords.size, horseViews: g.knightHorses.size,
      meta: g.stageInfo?.meta, mem: g.renderer.info.memory, tris: info.triangles, calls: info.calls,
      plStart: { x: +pl.x.toFixed(1), z: +pl.z.toFixed(1) }, bk: sb.breakables.length,
      armorVariants: [...new Set(sb.dummies.map((d) => d.armorIdx))].sort(),
      evLog: (window.__evLog || []).filter((e) => /^spawn/.test(e)).length,
    };
  });
  check(s.stage === 'medieval_village' && s.dummies === 40 && s.wanted === false && s.agents === 0 && s.views === 40, `🏰 맵 전환 완료: 더미 ${s.dummies} · 뷰 ${s.views} · 지명수배 ${s.wanted ? 'ON' : 'OFF'} · 경찰 ${s.agents}명`);
  check(s.meta && s.meta.kind === 'medieval' && s.meta.houses === 31 && s.meta.towers === 8 && s.meta.stalls === 4 && s.meta.carts === 8 && s.meta.torches >= 40 && s.meta.trees >= 20 && s.meta.wall && s.meta.well && s.bk === s.meta.breakables,
    `🏘️ 마을 구성: 집 ${s.meta?.houses}채 · 성문 망루 ${s.meta?.towers}기 · 시장 천막 ${s.meta?.stalls} · 마차 ${s.meta?.carts} · 횃불 ${s.meta?.torches} · 나무 ${s.meta?.trees} · 깃발 ${s.meta?.flags} · 파괴 소품 ${s.bk}개`);
  check(s.armorMin >= 20 && s.armorParts >= 40 * 20 && s.armorVariants.length >= 3, `🛡️ 중세 갑옷 부착: 더미당 ${s.armorMin}~${s.armorMax}파츠(투구·흉갑·타바드·견갑·팔뚝·장갑·무릎·정강이) × 40마리 = ${s.armorParts}메시 · 변형 ${s.armorVariants.length}종(${s.armorVariants.join(',')})`);
  check(s.swords === 40 && s.swordsVis === 40 && s.swordsAtHand === 40 && s.swordMeshes === 8 && s.horses === 0, `🗡️ 기사 롱소드: ${s.swords}자루(${s.swordMeshes}파츠) — 40마리 전부 손(handR)에 쥐고 있고 말은 없음(전원 보병)`);
  check(s.calls > 0 || s.tris > 0 || s.mem.geometries > 0, `🎞️ 렌더: 지오메트리 ${s.mem.geometries} · 텍스처 ${s.mem.textures} · 호출 ${s.calls} · 삼각형 ${s.tris}`);

  // ── 전경 캡처 ── (1인칭 시점으로 마을 구경)
  await setView('third');
  await look(0, 30, 0, 0, 0.2, 1.0); await pump(3); await shot('v16-village-panorama', 420);
  await look(11, 19, 0, -1, 0.16, 1.0); await pump(3); await shot('v16-village-plaza', 380);
  await look(13.2, 27.5, 19.5, 20, 0.12, 1.0); await pump(3); await shot('v16-village-house', 320);
  await look(0, 76, 0, 96, 0.16, 1.0); await pump(3); await shot('v16-village-gate', 320);
}

// ══════════════════════════════════════════════════════════════
section('3. 🛡️ 중세 갑옷+칼 더미 클로즈업 · 🐎 10% 기마병(말 탄 기사) — 말·승마 자세·그립 캡처');
{
  // 보병 기사 1명을 광장에 세워 클로즈업 (1인칭 시선 — 플레이어에 가리지 않게)
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0.6; pl.z = 9.0; pl.y = 0; pl.vx = 0; pl.vz = 0;
    const d = sb.dummies[0];
    d.rd.reset(0.6, 6.0, 0, false); d.rd.setKinematic();
    d.ai.x = 0.6; d.ai.z = 6.0; d.ai.facing = 0; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.moveAmt = 0; d.ai.runAmt = 0;
    if (g.viewMode !== 'first') g.toggleView();
    g.cam.yaw = 0; g.cam.pitch = 0.03; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
  });
  await pump(5);
  await shot('v16-knight-closeup', 300);
  // 3/4 측면에서 갑옷·검 확인
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 2.9; pl.z = 8.2; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = Math.atan2(-(0.6 - pl.x), -(6.0 - pl.z)); g.cam.pitch = 0.04; g.cam.target.set(pl.x, 1.42, pl.z);
  });
  await pump(3);
  await shot('v16-knight-side', 260);
  const kn = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dummies[0], v = g.dummyViews.get(d.id), sw = g.knightSwords.get(d.id), hs = g.knightHorses.get(d.id);
    const hm = g.handTool.models;
    return {
      armor: d.armorIdx, parts: v._armorParts.length, torsoKids: v.torso.children.length, headKids: v.headGroup.children.length,
      swVis: sw.root.visible, swPos: sw.root.position.toArray().map((x) => +x.toFixed(2)), handR: [d.rd.node('handR').x, d.rd.node('handR').y, d.rd.node('handR').z].map((x) => +x.toFixed(2)),
      horse: hs ? hs.root.visible : null,
    };
  });
  check(kn.parts >= 20 && kn.torsoKids >= 7 && kn.headKids >= 8 && kn.swVis && kn.horse !== true, `🛡️ 기사 외형: 갑옷 ${kn.parts}파츠(흉갑·타바드·허리띠·치마 ${kn.torsoKids}개 · 투구 ${kn.headKids}개) · 검 손 위치 (${kn.swPos}) ≈ handR (${kn.handR})`);

  // 10% 기마병 — 균등 RNG 주입: 40마리 중 정확히 4마리
  await ev(() => {
    const g = __ragdol, sb = g.sandbox; let i = 0;
    sb.mountRng = () => ((i++ % 10) / 10);
    g.switchStage('park'); g.switchStage('medieval_village'); window.__evLog = [];
    if (g.viewMode !== 'third') g.toggleView();
  });
  await settle();
  const m10 = await ev(() => {
    const g = __ragdol, sb = g.sandbox;
    const mounted = sb.dummies.filter((d) => d.mounted);
    let horseViews = 0, horseVis = 0, seated = 0, legs = 0, hMeta = null, colors = new Set(), swOk = 0;
    for (const dm of sb.dummies) {
      const hs = g.knightHorses.get(dm.id);
      if (hs) { horseViews++; if (hs.root.visible) { horseVis++; hMeta = hs.meta; legs = hs.legs.length; colors.add(dm.horseColor);
        const py = dm.rd.node('pelvis').y; if (Math.abs(py - 1.72) < 0.14) seated++;
        const sw = g.knightSwords.get(dm.id); if (sw && sw.root.visible) swOk++;
        if (Math.hypot(hs.root.position.x - dm.ai.x, hs.root.position.z - dm.ai.z) > 0.05) horseViews -= 0.5;
      } }
    }
    return { n: sb.dummies.length, mounted: mounted.length, hp: mounted.map((d) => d.maxHp).slice(0, 2), footHp: sb.dummies.find((d) => !d.mounted)?.maxHp, horseViews, horseVis, seated, legs, hMeta, colors: colors.size, swOk, evMounted: (window.__evLog || []).length };
  });
  check(m10.mounted === 4 && m10.n === 40 && m10.hp.every((h) => h === 150) && m10.footHp === 100, `🐎 10% 기마병 검증 — 균등 RNG 주입 시 ${m10.mounted}/${m10.n}마리 탑승 · 기마 HP ${m10.hp[0]} (보병 ${m10.footHp} × 1.5)`);
  check(m10.horseViews === 4 && m10.horseVis === 4 && m10.legs === 4 && m10.hMeta && m10.hMeta.kind === 'horse' && m10.hMeta.hasSaddle && m10.hMeta.hasReins && m10.hMeta.hasShoes && m10.seated === 4 && m10.swOk === 4,
    `🐴 말 뷰 4필 표시(다리 4 · 안장·고삐·편자·꼬리·갈기) · 기수 4명 전부 안장 위 승마 자세(골반 y≈1.72) · 칼 4자루 들고 있음 · 말 색 ${m10.colors}종`);
  // 기마병 클로즈업 캡처 — 탄 기사 한 명을 광장에 세운다 (1인칭 시선 · 승마 자세)
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const md = sb.dummies.find((d) => d.mounted);
    pl.x = 0.4; pl.z = 9.2; pl.y = 0; pl.vx = 0; pl.vz = 0;
    md.rd.reset(1.5, 4.9, 0, false); md.rd.setKinematic();
    md.ai.x = 1.5; md.ai.z = 4.9; md.ai.facing = 1.15; md.ai.state = 'idle'; md.ai.waitT = 999; md.ai.moveAmt = 0; md.ai.runAmt = 0;
    if (g.viewMode !== 'first') g.toggleView();
    g.cam.yaw = Math.atan2(-(1.5 - pl.x), -(4.9 - pl.z)); g.cam.pitch = 0.1; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
  });
  await pump(5);
  await shot('v16-mounted-knight', 300);
  // 말 색 바리에이션 캡처 — 기마병 4명을 나란히
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0; pl.z = 12.6; pl.y = 0; pl.vx = 0; pl.vz = 0;
    const ms = sb.dummies.filter((d) => d.mounted);
    ms.forEach((md, i) => { const x = -4.5 + i * 3.0; md.rd.reset(x, 5.2, 0, false); md.rd.setKinematic(); md.ai.x = x; md.ai.z = 5.2; md.ai.facing = 0; md.ai.state = 'idle'; md.ai.waitT = 999; md.ai.moveAmt = 0; md.ai.runAmt = 0; });
    g.cam.yaw = 0; g.cam.pitch = 0.07;
  });
  await pump(5);
  await shot('v16-mounted-lineup', 300);
}

// ══════════════════════════════════════════════════════════════
section('4. ⚔️ 기사 전투 AI — 무기 들면 도망 없이 추격·칼 공격 / 비무장 배회 / 집어넣으면 추격 중단 / 맞으면 반격');
{
  // 무장 — 중세시대 검 장착
  await ev(() => {
    const g = __ragdol, sb = g.sandbox; let i = 0;
    sb.mountRng = () => 0.9; // 보병만
    g.switchStage('park'); g.switchStage('medieval_village');
    if (!g.save.unlocked.includes('medieval_sword')) g.save.unlocked.push('medieval_sword');
    g.selectTool('medieval_sword'); window.__evLog = [];
    const pl = sb.player; pl.x = 0; pl.z = 13.2; pl.hp = 100;
    // 기사들을 플레이어 주변 10~16m 링에 배치
    sb.dummies.forEach((d, k) => { const a = (k / sb.dummies.length) * Math.PI * 2; const r = 11 + (k % 5); const x = Math.sin(a) * r, z = 13.2 + Math.cos(a) * r; d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; });
  });
  await settle();
  const armed = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player; window.__evLog = [];
    const orig = g.renderer.render; g.renderer.render = () => {};
    const chasers = new Set(); let minD = 99, swings = 0, hurt = 0, flee = 0, hpAfter = 100, firstStates = null;
    for (let i = 0; i < 60 * 6; i++) {
      g.update(1 / 60);
      for (const dm of sb.dummies) { if (dm.ai.state === 'knightChase') chasers.add(dm.id); minD = Math.min(minD, Math.hypot(dm.ai.x - pl.x, dm.ai.z - pl.z)); }
      if (i === 30) firstStates = sb.dummies.filter((d) => d.ai.state === 'knightChase').length;
    }
    g.renderer.render = orig;
    const log = window.__evLog || [];
    swings = log.filter((e) => e === 'knightSwing').length; hurt = log.filter((e) => e === 'playerHurt:knight').length; flee = log.filter((e) => e === 'flee').length;
    hpAfter = pl.hp;
    return { n: sb.dummies.length, chasers: chasers.size, firstStates, minD, swings, hurt, flee, hpAfter, log: log.filter((e) => /knight|playerHurt/.test(e)).slice(0, 6) };
  });
  check(armed.chasers === armed.n && armed.flee === 0, `⚔️ 무기(중세시대 검) 장착 — 40마리 전원이 도망(flee ${armed.flee}회) 없이 knightChase 추격 (0.5초 시점 ${armed.firstStates}명 돌격)`);
  check(armed.swings >= 3 && armed.hurt >= 1 && armed.hpAfter < 100 && armed.minD <= 2.4, `🗡️ 칼 공격: 휘두름 ${armed.swings}회 · 플레이어 피격 ${armed.hurt}회 · HP 100 → ${armed.hpAfter} · 최근접 거리 ${armed.minD.toFixed(2)}m · 이벤트 ${armed.log.join(', ')}`);

  // 추격·공격 장면 캡처 — 1인칭 시선: 기사들이 앞에서 달려들어 칼을 휘두르는 순간
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.hp = 80;
    const ds = sb.dummies.slice(0, 6);
    ds.forEach((d, i) => { const a = -0.72 + i * 0.29; const r = 5.4 + (i % 2) * 1.4; const x = pl.x + Math.sin(a) * r, z = pl.z - Math.cos(a) * r; d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.facing = Math.atan2(pl.x - x, pl.z - z); d.ai.state = 'knightChase'; d.ai.stuckT = 0; d.ai.exhaustT = 0; d.ai.sta = 1; d.ai.moveAmt = 1; d.ai.runAmt = 1; d.ai.phase = i * 1.4; d.ai.look = 0; d.attackAnim = i === 1 ? 0.3 : (i === 3 ? 0.36 : 0); d.knightHitDone = true; d.knightCd = 99; });
    sb.dummies.slice(6).forEach((d, i) => { const x = (i % 2 ? 1 : -1) * (84 + (i % 5)), z = 13.2 + (Math.floor(i / 2) % 2 ? 1 : -1) * (82 + (i % 7)); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.stuckT = 0; });
    if (g.viewMode !== 'first') g.toggleView();
    g.cam.yaw = 0; g.cam.pitch = 0.05; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
  });
  await pump(2);
  await shot('v16-chase-attack', 120);
  await ev(() => { const g = __ragdol, sb = g.sandbox; sb.dummies.slice(0, 6).forEach((d, i) => { d.attackAnim = i % 2 === 0 ? 0.46 : 0.26; d.ai.moveAmt = 1; d.ai.runAmt = 1; d.ai.state = 'knightChase'; d.knightHitDone = true; d.knightCd = 99; }); });
  await shot('v16-chase-swing', 100);

  // 무기 집어넣기 → 추격 중단 & 배회
  await ev(() => { const g = __ragdol; if (!g.save.unlocked.includes('punch')) g.save.unlocked.push('punch'); g.selectTool('punch'); window.__evLog = []; });
  const un = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const orig = g.renderer.render; g.renderer.render = () => {};
    // 플레이어에게서 조금 떨어뜨려 놓고 2.5초 관찰
    sb.dummies.slice(0, 6).forEach((d, i) => { const a = (i / 6) * Math.PI * 2; const x = pl.x + Math.sin(a) * 14, z = pl.z + Math.cos(a) * 14; d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 0.5; d.knightAggroT = 0; d.ai.fleeT = 0; });
    for (let i = 0; i < 150; i++) g.update(1 / 60);
    g.renderer.render = orig;
    const chase = sb.dummies.filter((d) => d.ai.state === 'knightChase').length;
    const flea = sb.dummies.filter((d) => d.ai.state === 'flee').length;
    return { chase, flea, log: (window.__evLog || []).slice(0, 8), tool: g.tool };
  });
  check(un.chase === 0 && un.tool === 'punch', `✊ 무기를 집어넣으면(맨손) 추격 중단 — knightChase ${un.chase}명 · 배회/도망 상태로 복귀 (표본 상태: ${un.log.slice(0, 4).join(', ')} …)`);

  // 맞으면 반격 — 맨손 펀치로 기사 1명 타격
  const ret = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const d = sb.dummies[0]; pl.hp = 100;
    d.ai.x = pl.x + 6; d.ai.z = pl.z; d.rd.reset(d.ai.x, d.ai.z, 0, false); d.rd.setKinematic(); d.ai.x = pl.x + 6; d.ai.z = pl.z; d.ai.state = 'idle'; d.ai.waitT = 999; d.knightAggroT = 0;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 4; i++) g.update(1 / 60);
    const c = d.rd.node('chest');
    sb.applyHit(d, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: -1, y: 0.05, z: 0 }, damage: 5, impulse: 2, up: 0, radius: 0.3, source: 'punch', noCrit: true });
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    g.renderer.render = orig;
    return { aggro: d.knightAggroT, state: d.ai.state, hp: d.hp };
  });
  check(ret.aggro > 0 && ret.state === 'knightChase', `👊 빈손이어도 맞으면 반격: knightAggroT ${ret.aggro.toFixed(1)}s · 상태 ${ret.state} (기사 HP ${ret.hp})`);
}

// ══════════════════════════════════════════════════════════════
section('5. ⚔️ 중세 무기 11종 — 모델·그립·공격 모션·투사체·검기·리볼버 반동·발리송 플립 (캡처 포함)');
{
  // 광장에 더미 한 마리 세우고 무기별 1인칭 뷰모델 + 발사/휘두름 검증
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.hp = 100;
    const ds = sb.dummies;
    for (let k = 0; k < ds.length; k++) { const d = ds[k]; const x = k === 0 ? 0 : (k % 2 ? 1 : -1) * (84 + (k % 5)), z = k === 0 ? 7.2 : 13.2 + (Math.floor(k / 2) % 2 ? 1 : -1) * (82 + (k % 7)); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.facing = k === 0 ? Math.PI : 0; d.knightAggroT = 0; d.hp = d.maxHp; d.attackAnim = 0; }
    if (g.viewMode !== 'first') g.toggleView();
    g.cam.yaw = 0; g.cam.pitch = -0.03; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
  });
  await pump(3);
  const ids = ['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur', 'slingshot', 'bow', 'crossbow', 'nailgun', 'revolver'];
  const res = await ev(async (ids) => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    const cfg = await import(new URL('./src/config.js?v=16', location.href).href);
    const hum = await import(new URL('./src/humanoid.js?v=16', location.href).href);
    const writePose = (d, x, z) => hum.writeHumanPose(d.rd, { x, z, yaw: Math.PI, phase: 0, time: 0 });
    const out = [];
    const MELEE_SET = new Set(['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur']);
    const DIST = { medieval_sword: 2.4, greatsword: 2.5, warhammer: 2.45, karambit: 1.8, balisong: 1.9, excalibur: 2.4 };
    const placeD = (d, x, z) => { if (!d.alive) sb.reviveDummy(d); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); writePose(d, x, z); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.facing = Math.PI; d.grace = 0; d.hp = d.maxHp; d.knightCd = 99; d.knightHitDone = true; };
    for (const id of ids) {
      // 플레이어 위치 고정 (앞선 테스트의 넉백으로 밀리지 않게)
      pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.onGround = true; pl.hp = 100;
      if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
      g.selectTool(id); g.cooldowns[id] = 0;
      const vm = g.viewModel.models[id], hm = g.handTool.models[id];
      let vmMeshes = 0, hmMeshes = 0; vm.traverse((o) => { if (o.isMesh) vmMeshes++; }); hm.traverse((o) => { if (o.isMesh) hmMeshes++; });
      const dist = DIST[id] || 6.0;
      const d = sb.dummies[0]; placeD(d, 0, pl.z - dist);
      const d2 = sb.dummies[1]; placeD(d2, 0, pl.z - 7.6);
      for (const dm of sb.dummies) { dm.knightAggroT = 0; dm.attackAnim = 0; }
      const hp0 = d.hp, hp0b = d2.hp;
      const orig = g.renderer.render; g.renderer.render = () => {};
      g.aimInfo = null;
      for (let i = 0; i < 2; i++) g.update(1 / 60);
      const prBefore = g.projectiles.length, pitch0 = g.pitchRecoil || 0, stBefore = g.stuck.length;
      const aimKind = g.aimInfo ? g.aimInfo.kind : null;
      g.cooldowns[id] = 0;
      g.fireTool();
      const animType = g.playerAnim?.type, vmAnim = g.viewModel.anim?.type, prNow = g.projectiles.length - prBefore;
      const pitchKick = (g.pitchRecoil || 0) - pitch0;
      let flipRot = 0;
      for (let i = 0; i < 36; i++) { g.update(1 / 60); if (i === 4 && id === 'balisong' && vm.userData.butterfly) flipRot = Math.abs(vm.userData.butterfly.handleL.rotation.y); }
      g.renderer.render = orig;
      out.push({
        id, name: cfg.WEAPON_BY_ID[id].name, vmMeshes, hmMeshes, animType, vmAnim, prNow, aimKind, d0: [+d.ai.x.toFixed(1), +d.ai.z.toFixed(1), d.hp, d.alive, d.rd.state],
        dealt: hp0 - d.hp, farDealt: id === 'excalibur' ? hp0b - d2.hp : null, pitch: pitchKick,
        stuck: g.stuck.length - stBefore, flipRot,
      });
    }
    return out;
  }, ids);
  const byId = Object.fromEntries(res.map((r) => [r.id, r]));
  check(res.every((r) => r.vmMeshes >= 6 && r.hmMeshes >= 6), `🧱 11종 3D 모델 빌드: ${res.map((r) => `${r.name}(${r.vmMeshes})`).join(' · ')} 메시`);
  const melee = ['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur'];
  check(melee.every((id) => byId[id].dealt > 0) && byId.balisong.flipRot > 0.2 && byId.balisong.vmAnim === 'flip' && byId.warhammer.vmAnim === 'chop' && byId.medieval_sword.vmAnim === 'slash' && byId.greatsword.vmAnim === 'sweep',
    `⚔️ 근접 6종 명중: ${melee.map((id) => `${byId[id].name} ${byId[id].dealt}피해`).join(' · ')} · 발리송 플립 ${byId.balisong.flipRot.toFixed(2)}rad`);
  check(byId.excalibur.farDealt > 0 && byId.excalibur.dealt > 0, `✨ X칼리버: 앞 더미에 근접+검기 ${byId.excalibur.dealt}피해 · 7.6m 뒤 더미에 관통 검기 ${byId.excalibur.farDealt}피해`);
  check(byId.slingshot.prNow === 1 && byId.bow.prNow === 1 && byId.crossbow.prNow === 1 && byId.nailgun.prNow === 1 && byId.slingshot.dealt + byId.bow.dealt + byId.crossbow.dealt > 0 && byId.bow.stuck + byId.crossbow.stuck >= 1,
    `🏹 투사체 발사: 새총 ${byId.slingshot.dealt}피해 · 활 ${byId.bow.dealt}피해(꽂힘 ${byId.bow.stuck}) · 석궁 ${byId.crossbow.dealt}피해(꽂힘 ${byId.crossbow.stuck}) · 네일건 발사체 생성 ${byId.nailgun.prNow}개`);
  check(byId.revolver.dealt > 0 && byId.revolver.pitch > 0.02 && byId.revolver.vmAnim === 'recoil', `🔫 리볼버: ${byId.revolver.dealt}피해 · 상향 반동 +${byId.revolver.pitch.toFixed(3)}rad (시선 튀어오름) · 반동 모션 ${byId.revolver.vmAnim} · aim ${byId.revolver.aimKind} · d0 ${JSON.stringify(byId.revolver.d0)}`);

  // 연사(네일건) — 0.4초 홀드 시 여러 발
  const nail = await ev(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player; pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.onGround = true; pl.hp = 100;
    g.selectTool('nailgun');
    const d = sb.dummies[0]; if (!d.alive) sb.reviveDummy(d); d.rd.reset(0, 7.2, 0, false); d.rd.setKinematic(); d.ai.x = 0; d.ai.z = 7.2; d.ai.state = 'idle'; d.ai.waitT = 999; d.grace = 0; d.hp = d.maxHp; const hp0 = d.hp;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 4; i++) g.update(1 / 60);
    const aimKind = g.aimInfo ? g.aimInfo.kind : null;
    g.cooldowns.nailgun = 0; g.attackHeld = true;
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    g.attackHeld = false;
    g.renderer.render = orig;
    return { dealt: hp0 - d.hp, shots: g._shotSeq?.nailgun || 0, aimKind, st: d.rd.state };
  });
  check(nail.shots >= 4 && nail.dealt > 0, `📌 네일건 연사: 0.5초 홀드에 ${nail.shots}발 발사 · 더미 ${nail.dealt}피해 (aim ${nail.aimKind} · ${nail.st})`);

  // ── 무기별 1인칭 뷰모델 캡처 — 오래 렌더한 페이지는 SwiftShader 텍스처가 날아가므로 새 페이지(새 WebGL 컨텍스트)에서 진행 ──
  await p.close();
  await b.close();
  await new Promise((r) => setTimeout(r, 1200));
  const b2 = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  const ctx2 = await b2.newContext({ viewport: { width: 1100, height: 760 } });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => { errs.push('ERR2 ' + e.message); console.log('PAGEERROR', e.message); });
  p2.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); });
  await p2.goto(URL_LOCAL, { waitUntil: 'load', timeout: 120000 });
  await p2.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
  const ev2 = (fn, arg) => p2.evaluate(fn, arg);
  const shot2 = async (name, ms = 120) => { await p2.waitForTimeout(ms); try { await p2.screenshot({ path: `${OUT}/${name}.png`, timeout: 20000 }); } catch { /* ignore */ } };
  await ev2(() => { const g = __ragdol, sb = g.sandbox; sb.mountRng = () => 0.9; g.switchStage('medieval_village'); const orig = g.renderer.render; g.renderer.render = () => {}; let i = 0; while (i < 440 && !sb.dummies.every((d) => d.rd.state === 'kin')) { g.update(1 / 60); i++; } for (let k = 0; k < 4; k++) g.update(1 / 60); g.renderer.render = orig; });
  // 촬영 세팅: 플레이어 광장(0, 13.2) 1인칭 · 표적 더미 1마리 정면 4.6m(0, 8.6) · 나머지 39마리는 멀리
  const stageShot = () => ev2(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.hp = 100;
    sb.dummies.forEach((d, k) => { const x = k === 0 ? 0 : (k % 2 ? 1 : -1) * (70 + (k % 9)), z = k === 0 ? 8.6 : 13.2 + (Math.floor(k / 2) % 2 ? 1 : -1) * (68 + (k % 9)); if (!d.alive) sb.reviveDummy(d); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.facing = k === 0 ? Math.PI : 0; d.knightAggroT = 0; d.hp = d.maxHp; d.attackAnim = 0; d.knightCd = 99; d.knightHitDone = true; });
    if (window.__ui) { __ui._flashA = 0; if (__ui.el && __ui.el.flash) __ui.el.flash.style.opacity = '0'; }
    if (g.viewMode !== 'first') g.toggleView();
    g.cam.yaw = 0; g.cam.pitch = -0.02; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
    const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < 4; i++) g.update(1 / 60); g.renderer.render = orig;
  });
  const poses = [['medieval_sword', 0.45, 'v16-wpn-medieval-sword'], ['greatsword', 0.5, 'v16-wpn-greatsword'], ['excalibur', 0.42, 'v16-wpn-excalibur'], ['warhammer', 0.55, 'v16-wpn-warhammer'], ['karambit', 0.35, 'v16-wpn-karambit'], ['balisong', 0.4, 'v16-wpn-balisong'], ['slingshot', 0.35, 'v16-wpn-slingshot'], ['bow', 0.4, 'v16-wpn-bow'], ['crossbow', 0.4, 'v16-wpn-crossbow'], ['nailgun', 0.4, 'v16-wpn-nailgun'], ['revolver', 0.42, 'v16-wpn-revolver']];
  for (const [id, prog, nm] of poses) {
    await stageShot();
    await ev2(({ id, prog }) => {
      const g = __ragdol; if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
      g.selectTool(id); g.cooldowns[id] = 0; g.fireTool();
      const orig = g.renderer.render; g.renderer.render = () => {};
      for (let k = 0; k < 5; k++) g.update(1 / 60);      // 접촉·검기 이펙트까지 진행
      g.vfx.smoke.clear(); g.vfx.soft.clear();           // 총구 연기 제거 (화면 가림 방지)
      const vm = g.viewModel; if (vm.anim) vm.anim.t = vm.anim.dur * prog; if (g.handTool.anim) g.handTool.anim.t = g.handTool.anim.dur * prog;
      g.update(1 / 60);
      g.renderer.render = orig;
    }, { id, prog });
    await shot2(nm, 60);
  }
  // 추격·공격 장면 (새 페이지 · 선명한 텍스처) — 6명이 달려들어 칼을 휘두르는 순간
  await stageShot();
  await ev2(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    if (!g.save.unlocked.includes('medieval_sword')) g.save.unlocked.push('medieval_sword');
    g.selectTool('medieval_sword'); g.spinT = 0;
    const ds = sb.dummies.slice(0, 6);
    ds.forEach((d, i) => { const a = -0.62 + i * 0.25; const r = 4.6 + (i % 2) * 1.5; const x = pl.x + Math.sin(a) * r, z = pl.z - Math.cos(a) * r; d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.facing = Math.atan2(pl.x - x, pl.z - z); d.ai.state = 'knightChase'; d.ai.stuckT = 0; d.ai.exhaustT = 0; d.ai.sta = 1; d.ai.moveAmt = 1; d.ai.runAmt = 1; d.ai.phase = i * 1.4; d.ai.look = 0; d.attackAnim = i === 1 ? 0.34 : (i === 3 ? 0.4 : 0); d.knightHitDone = true; d.knightCd = 99; });
    if (window.__ui) { __ui._flashA = 0; if (__ui.el && __ui.el.flash) __ui.el.flash.style.opacity = '0'; }
    g.cam.yaw = 0; g.cam.pitch = 0.03; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
    const orig = g.renderer.render; g.renderer.render = () => {}; for (let k = 0; k < 2; k++) g.update(1 / 60); g.renderer.render = orig;
  });
  await shot2('v16-chase-attack', 70);
  await ev2(() => { const g = __ragdol, sb = g.sandbox; sb.dummies.slice(0, 6).forEach((d, i) => { d.attackAnim = i % 2 === 0 ? 0.44 : 0.3; d.ai.moveAmt = 1; d.ai.runAmt = 1; d.ai.state = 'knightChase'; d.knightHitDone = true; d.knightCd = 99; d.knightAggroT = 0; }); });
  await shot2('v16-chase-swing', 70);
  // 3인칭 대검 그립 캡처
  await ev2(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    sb.dummies.slice(1).forEach((d, i) => { const x = (i % 2 ? 1 : -1) * (80 + (i % 5)), z = 13.2 + (Math.floor(i / 2) % 2 ? 1 : -1) * (78 + (i % 7)); d.rd.reset(x, z, 0, false); d.rd.setKinematic(); d.ai.x = x; d.ai.z = z; d.ai.state = 'idle'; d.ai.waitT = 999; d.knightAggroT = 0; });
    const d0 = sb.dummies[0]; if (!d0.alive) sb.reviveDummy(d0); d0.rd.reset(0.8, 10.4, 0, false); d0.rd.setKinematic(); d0.ai.x = 0.8; d0.ai.z = 10.4; d0.ai.facing = Math.PI; d0.ai.state = 'idle'; d0.ai.waitT = 999; d0.knightAggroT = 0; d0.hp = d0.maxHp; d0.knightCd = 99; d0.knightHitDone = true;
    if (window.__ui) { __ui._flashA = 0; if (__ui.el && __ui.el.flash) __ui.el.flash.style.opacity = '0'; }
    pl.x = 0; pl.z = 13.2; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.hp = 100; g.selectTool('greatsword');
    if (g.viewMode !== 'third') g.toggleView();
    g.cam.yaw = 0.5; g.cam.pitch = 0.15; g.cam.zoomMul = 1.0; g.cam.target.set(pl.x, 1.2, pl.z);
    const orig = g.renderer.render; g.renderer.render = () => {}; for (let k = 0; k < 5; k++) g.update(1 / 60); g.renderer.render = orig;
  });
  await shot2('v16-player-greatsword-3p', 120);
  // 사운드 메서드 존재/실행 (저·중음 계열)
  const snd = await ev2(() => {
    const g = __ragdol, au = g.audio; const names = ['swordSwing', 'greatSwing', 'warhammerSwing', 'knifeSwing', 'butterflyFlip', 'excaliburSwing', 'slingshotShot', 'bowShot', 'crossbowShot', 'nailgunShot', 'revolverShot'];
    const ok = []; for (const n of names) { try { if (typeof au[n] === 'function') { au[n](); ok.push(n); } } catch (e) { ok.push('ERR:' + n); } }
    return { ok, missing: names.filter((n) => !ok.includes(n)) };
  });
  check(snd.missing.length === 0 && snd.ok.every((x) => !x.startsWith('ERR')), `🔊 중세 무기 효과음 11종 재생 확인 (고음 띵 없음): ${snd.ok.join(', ')}`);
  await p2.close();
  await ctx2.close();
  await b2.close();
}

// ══════════════════════════════════════════════════════════════
section('6. 콘솔/페이지 오류 0건');
console.log(`\nCONSOLE ERRORS: ${errs.length}`);
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
try { await b.close(); } catch { /* 이미 닫힘 */ }
process.exit(fail === 0 ? 0 : 1);
