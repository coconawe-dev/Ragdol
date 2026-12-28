// RAGDOL 라이브 배포 확인 — 실제 GitHub Pages URL(?v=17) 부팅 · 상태 · D-렉스/이름표 · v9/v10 기능 · v13 언더테일 · v16 중세시대 마을·갑옷·기마병·중세 무기 11종 · v17 석궁 ADS·코인 연출 제거·히어로 변신 위협 · 콘솔 오류 0
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
// noreload=1: SwiftShader 장시간 렌더로 WebGL 컨텍스트가 복구될 때 페이지 새로고침 대신 제자리 복구 (QA 전용)
const URL = process.env.URL || 'https://coconawe-dev.github.io/Ragdol/?v=17&noreload=1';
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
let ctxNoise = 0;
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { if (/THREE\.WebGLProgram: Shader Error/.test(m.text())) { ctxNoise++; console.log('CONSOLE(swiftshader ctx-loss)', m.text().slice(0, 80)); return; } errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
p.on('response', (r) => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
let fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const resp = await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
check(resp.status() === 200, `라이브 HTTP ${resp.status()} (${URL.replace('&noreload=1', '')})`);
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 180000 });
await p.waitForTimeout(800);
const st = await p.evaluate(() => ({
  stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, alive: __ragdol.sandbox.aliveCount(), views: __ragdol.dummyViews.size,
  tool: __ragdol.tool, view: __ragdol.viewMode, coins: __ragdol.save.coins, tools: document.querySelectorAll('.tool').length, equipped: __ragdol.save.equipped.join(','), hasSettings: !!document.getElementById('btn-settings'), hasAim: !!document.getElementById('btn-aim'), koBanner: !!document.getElementById('ko-banner'),
  loading: document.getElementById('loading').className, lost: __ragdol.renderer.getContext().isContextLost(),
  shadows: __ragdol.renderer.shadowMap.enabled, calls: __ragdol.renderer.info.render.calls, frames: __ragdol._frames,
  hasUi: !!window.__ui, url: location.href, hudAlive: document.getElementById('alive-val').textContent, hasParty: !!document.getElementById('btn-party'), hasScope: !!document.getElementById('scope-overlay'),
  dinos: __ragdol.dinoViews.length, labels: __ragdol.dinoViews.filter((v) => v.nameSprite && v.nameSprite.visible && v.nameSprite.material && v.nameSprite.material.map).length,
  hpBars: __ragdol.dinoViews.filter((v) => v.hpSprite && v.hpSprite.visible && v.hpCanvas).length, dinoHp: __ragdol.sandbox.dinos.every((d) => d.hp === d.maxHp && d.maxHp > 0),
  giantBtn: !!document.getElementById('btn-giant'), giantLocked: document.getElementById('btn-giant') ? document.getElementById('btn-giant').classList.contains('locked') : null, giantSummonNull: __ragdol.summonGiant() === null, dropBtn: !!document.getElementById('btn-drop'), skinBtn: !!document.getElementById('btn-skin-open'), brawlSwitch: !!document.getElementById('set-brawl'), parkSwitch: !!document.getElementById('set-park-wanted'), parkOn: __ragdol.save.parkWantedEnabled !== false, gh: __ragdol.stageDefs && __ragdol.stageDefs.giant_house ? { hx: __ragdol.stageDefs.giant_house.halfX, hz: __ragdol.stageDefs.giant_house.halfZ, h: __ragdol.stageDefs.giant_house.height } : null, skinBack: !!document.getElementById('skin-back'),
  stages: Object.keys(__ragdol.stageDefs || {}), slots: __ragdol.save.equipped.length,
  skills: [...new Set(__ragdol.sandbox.dinos.map((d) => d.sp && d.sp.skill && d.sp.skill.id).filter(Boolean))], dinoHpSum: __ragdol.sandbox.dinos.reduce((s, d) => s + d.maxHp, 0),
  sarcosuchusHp: (__ragdol.sandbox.dinos.find((d) => d.speciesId === 'sarcosuchus') || {}).maxHp, titanoboaHp: (__ragdol.sandbox.dinos.find((d) => d.speciesId === 'titanoboa') || {}).maxHp,
  heroPill: __ragdol.weaponDefs.hero_pill ? { name: __ragdol.weaponDefs.hero_pill.name, kind: __ragdol.weaponDefs.hero_pill.kind, price: __ragdol.weaponDefs.hero_pill.price } : null,
  heroSkills: (__ragdol.sandbox.hero && __ragdol.sandbox.hero.cds) ? Object.keys(__ragdol.sandbox.hero.cds).length : 0, heroBar: !!document.getElementById('hero-bar'), heroBarBtns: document.querySelectorAll('#hero-bar .hero-skill').length,
  croc: __ragdol.dinoViews.filter((v) => v.meta && v.meta.isCroc === true && v.meta.legs === 4 && v.meta.tailJoints >= 6 && v.meta.bulb).length,
  boa: __ragdol.dinoViews.filter((v) => v.meta && v.meta.isBoa === true && v.meta.segments >= 12 && v.meta.hasTongue && v.meta.triangularHead).length,
  pens: (__ragdol.stage.layout ? __ragdol.stage.layout.pens.length : __ragdol.sandbox.layout.pens.length), gates: (__ragdol.stage.layout ? __ragdol.stage.layout.gates.length : __ragdol.sandbox.layout.gates.length),
  trexHp: (__ragdol.sandbox.dinos.find((d) => d.speciesId === 'trex') || {}).maxHp, drexHp: (__ragdol.sandbox.dinos.find((d) => d.speciesId === 'drex') || {}).maxHp,
  parkHalf: [__ragdol.sandbox.stage.halfX, __ragdol.sandbox.stage.halfZ], fountainR: (__ragdol.sandbox.obstacles.find((o) => o.kind === 'fountain') || {}).r,
  drex: __ragdol.dinoViews.filter((v) => v.isDrex && v.meta && v.meta.limbCount === 6 && v.meta.dome).length,
  labelTexts: [...new Set(__ragdol.dinoViews.map((v) => v.nameSprite && v.nameSprite.userData.nameplate && v.nameSprite.userData.nameplate.text))],
  // v13: 언더테일 맵·소환 패널
  utPanel: !!document.getElementById('ut-panel'), utPanelHidden: document.getElementById('ut-panel') ? document.getElementById('ut-panel').classList.contains('hidden') : null,
  utBtns: document.querySelectorAll('#ut-grid .ut-summon').length, utClear: !!document.getElementById('ut-clear'), utToggle: !!document.getElementById('ut-toggle'),
  utDef: __ragdol.stageDefs && __ragdol.stageDefs.undertale ? { hx: __ragdol.stageDefs.undertale.halfX, hz: __ragdol.stageDefs.undertale.halfZ, dummies: __ragdol.stageDefs.undertale.dummyCount, ut: !!__ragdol.stageDefs.undertale.utStage } : null,
  utFx: !!__ragdol.utFx && typeof __ragdol.utFx.skill === 'function', utViews: __ragdol.utViews ? __ragdol.utViews.size : -1,
  utSkills: __ragdol.audio && typeof __ragdol.audio.utSkill === 'function',
}));
console.log('STATE', JSON.stringify(st));
check(st.stage === 'park', '라이브 기본 맵 = 공원');
check(st.stages.length === 8 && st.stages.includes('giant_house') && st.stages.includes('city') && st.stages.includes('undertale') && st.stages.includes('medieval_village'), `맵 8곳 (${st.stages.join(', ')})`);
check(st.utDef && st.utDef.hx === 55 && st.utDef.hz === 40 && st.utDef.dummies === 0 && st.utDef.ut && st.utPanel && st.utPanelHidden === true && st.utBtns === 12 && st.utClear && st.utToggle && st.utFx && st.utViews === 0 && st.utSkills, `💛 v13: 언더테일 맵(${st.utDef?.hx * 2}×${st.utDef?.hz * 2}m · 더미 0) · 소환 패널(버튼 ${st.utBtns}개 · 공원에서는 숨김) · 스킬 VFX/사운드 준비`);
check(st.n === 82 && st.alive === 82 && st.views >= 82, `확대 공원 더미 82마리 · 뷰 ${st.views}개 (${st.alive}/${st.n})`);
check(st.hudAlive === '82/82', `상단 더미 카운터 표시 (${st.hudAlive})`);
check(st.skills.length === 12 && st.skills.includes('deathRoll') && st.skills.includes('constrictFling') && st.trexHp === 2100 && st.drexHp === 5500, `🦖 v12: 공룡·선사시대 포식자 고유 스킬 ${st.skills.length}종 (${st.skills.join(', ')}) · 티라노 HP ${st.trexHp} · D-렉스 HP ${st.drexHp}`);
check(st.sarcosuchusHp === 1850 && st.titanoboaHp === 1750, `🐊🐍 v12 신종 HP — 사르코수쿠스 ${st.sarcosuchusHp} · 티타노보아 ${st.titanoboaHp}`);
check(st.heroPill && st.heroPill.kind === 'hero' && st.heroPill.price === 0 && st.heroSkills === 6 && st.heroBar && st.heroBarBtns === 6, `💊 v12 히어로 알약(${st.heroPill?.name}) · 히어로 스킬 6종 · 히어로 스킬 바(버튼 ${st.heroBarBtns}개)`);
check(st.parkHalf[0] === 259 && st.parkHalf[1] === 175 && Math.abs(st.fountainR - 5.5125) < 0.01, `🌳 확대 공원 ${st.parkHalf[0] * 2}×${st.parkHalf[1] * 2}m · 분수 반경 ${st.fountainR}m (×1.75)`);
check(st.tools === 7 && st.slots === 7 && st.equipped === 'grab,punch,hammer,bat,medkit,hero_pill,' && st.view === 'third' && st.tool === 'grab', `7칸 핫바 [${st.equipped}] · 3인칭 · 기본 도구 잡기 (v12: 히어로 알약 6번 칸)`);
check(st.giantBtn && st.dropBtn && st.skinBtn && st.brawlSwitch && st.skinBack, 'v9 UI: 거인 소환 · 총 버리기 버튼 · 더미끼리 싸우기 토글 · 스킨 꾸미기 모달');
check(st.giantLocked === true && st.giantSummonNull === true, '🔒 v10: 공원에서는 거인 소환 잠금 (거인의 집에서만 소환 · 버튼 locked + summonGiant() null)');
check(st.parkSwitch && st.parkOn === true && st.gh && st.gh.hx === 88 && st.gh.hz === 74 && st.gh.h === 80, `🌳 v11: 설정 「공원 경찰·군인 출동」 토글(기본 ON) · 거인의 집 ${st.gh ? st.gh.hx * 2 : '?'}×${st.gh ? st.gh.hz * 2 : '?'}×${st.gh ? st.gh.h : '?'}m (거인 ×20)`);
check(st.hpBars === 15 && st.dinoHp, `🦖 공룡·포식자 15마리 체력바·HP (${st.hpBars}/15)`);
check(st.hasSettings && st.hasAim && !st.koBanner, '⚙️ 설정·🎯 조준 버튼 존재 · KO 배너 제거됨');
check(/done/.test(st.loading) && st.hasUi, '로딩 완료 · UI 준비됨');
check(st.shadows === true, '일반 실행: 그림자 렌더링 활성');
check(st.dinos === 15 && st.labels === 15 && st.labelTexts.length === 12 && st.labelTexts.includes('D-렉스') && st.labelTexts.includes('벨로시랩터') && st.labelTexts.includes('사르코수쿠스') && st.labelTexts.includes('티타노보아'), `🦖 공룡·포식자 15마리 전원 머리 위 이름표 스프라이트 (${st.labels}/${st.dinos} · 12종: ${st.labelTexts.join(', ')})`);
check(st.drex === 1 && st.croc === 1 && st.boa === 1 && st.pens === 12 && st.gates === 12, `🦖 D-렉스(DrexView) · 🐊 사르코수쿠스(CrocView) · 🐍 티타노보아(BoaView) 전용 모델 로드 · 우리 ${st.pens}개/게이트 ${st.gates}개`);

// v15: 티타노보아 2배 길이(28세그먼트) · 설정 '버튼 작게' 스위치 · 언더테일 보스 페이즈
const v15 = await p.evaluate(() => { const g = __ragdol; const bv = g.dinoViews.find((v) => v.meta && v.meta.isBoa); const sw = document.getElementById('set-compact'); return { segs: bv ? bv.meta.segments : 0, len: bv ? +bv.meta.approxLength.toFixed(1) : 0, sw: !!sw, aria: sw ? sw.getAttribute('aria-checked') : null, compactFn: typeof g.setCompactButtons, save: g.save.compactButtons, cls: document.body.classList.contains('compact-buttons'), phaseFn: typeof g.sandbox._utTryTransform, stam: typeof g.sandbox.dummies[0].ai.sta }; });
check(v15.segs === 28 && v15.len >= 10 && v15.sw && v15.aria === 'false' && v15.compactFn === 'function' && v15.save === false && !v15.cls && v15.phaseFn === 'function' && v15.stam === 'number',
  `🐍📏💀 v15: 티타노보아 ${v15.segs}세그먼트 ≈${v15.len}m(2배) · 설정 '버튼 작게' 스위치(기본 OFF · body 클래스 없음) · 더미 스태미나·언더테일 페이즈 시스템 로드`);
// v16: ⚔️🏰 중세시대 마을 · 중세 갑옷+칼 더미 40 · 10% 기마병(말) · 중세 무기 11종 · 무기 들면 추격
const v16 = await p.evaluate(() => { const g = __ragdol; const md = g.stageDefs && g.stageDefs.medieval_village; const ids = ['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur', 'slingshot', 'bow', 'crossbow', 'nailgun', 'revolver']; return { md: md ? { hx: md.halfX, hz: md.halfZ, n: md.dummyCount, med: !!md.medieval, nw: !!md.noWanted } : null, tools: Object.keys(g.weaponDefs || {}).length, newTools: ids.filter((i) => g.weaponDefs && g.weaponDefs[i]).length, names: ids.map((i) => (g.weaponDefs && g.weaponDefs[i] ? g.weaponDefs[i].name : '?')), hold: Object.keys(g.handTool.models).length, vm: Object.keys(g.viewModel.models).length }; });
check(v16.md && v16.md.hx === 100 && v16.md.hz === 100 && v16.md.n === 40 && v16.md.med && v16.md.nw && v16.tools === 41 && v16.newTools === 11 && v16.hold === 41 && v16.vm === 41,
  `⚔️🏰 v16: 중세시대 마을 ${v16.md?.hx * 2}×${v16.md?.hz * 2}m · 더미 ${v16.md?.n} · 경찰 없음 · 도구 ${v16.tools}종(신규 ${v16.newTools}: ${v16.names.join('/')}) · 모델 ${v16.vm}/${v16.hold}`);
{
  await p.evaluate(() => { const g = __ragdol; g.sandbox.mountRng = () => 0.9; g.switchStage('medieval_village'); });
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'medieval_village' && __ragdol.sandbox.dummies.length === 40, null, { timeout: 30000 });
  await p.waitForFunction(() => __ragdol.sandbox.dummies.length === 40 && __ragdol.sandbox.dummies.every((d) => d.rd.state === 'kin'), null, { timeout: 40000 }).catch(() => {});
  await p.waitForTimeout(300);
  const m1 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; let armorMin = 99, swords = 0; for (const dm of sb.dummies) { const v = g.dummyViews.get(dm.id); armorMin = Math.min(armorMin, v && v._armorParts ? v._armorParts.length : 0); if (g.knightSwords.get(dm.id) && g.knightSwords.get(dm.id).root.visible) swords++; } return { stage: sb.stage.id, n: sb.dummies.length, wanted: sb.wanted.enabled, armorMin, swords, meta: g.stageInfo && g.stageInfo.meta, horses: g.knightHorses.size }; });
  check(m1.stage === 'medieval_village' && m1.n === 40 && m1.wanted === false && m1.armorMin >= 20 && m1.swords === 40 && m1.meta && m1.meta.houses === 31 && m1.meta.towers === 8 && m1.horses === 0,
    `🏰 중세시대 마을 라이브 전환: 더미 ${m1.n} · 지명수배 OFF · 갑옷 파츠 최소 ${m1.armorMin} · 손에 든 검 ${m1.swords}자루 · 집 ${m1.meta?.houses}채/망루 ${m1.meta?.towers}기 · 말 ${m1.horses}필`);
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; let i = 0; sb.mountRng = () => ((i++ % 10) / 10); g.switchStage('park'); g.switchStage('medieval_village'); });
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'medieval_village' && __ragdol.sandbox.dummies.length === 40 && __ragdol.sandbox.dummies.every((d) => d.rd.state === 'kin'), null, { timeout: 40000 }).catch(() => {});
  await p.waitForTimeout(300);
  const m3 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const mounted = sb.dummies.filter((d) => d.mounted); return { mounted: mounted.length, horseViews: [...g.knightHorses.values()].filter((h) => h.root.visible && h.meta && h.meta.kind === 'horse').length, hp: mounted[0] && mounted[0].maxHp }; });
  check(m3.mounted === 4 && m3.horseViews === 4 && m3.hp === 150, `🐎 기마병 10% — ${m3.mounted}/40 탑승(HP ${m3.hp}) · 말 뷰 ${m3.horseViews}필`);
  const m4 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; if (!g.save.unlocked.includes('medieval_sword')) g.save.unlocked.push('medieval_sword'); g.selectTool('medieval_sword'); const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < 60; i++) g.update(1 / 60); g.renderer.render = orig; return { chase: sb.dummies.filter((d) => d.ai.state === 'knightChase').length, n: sb.dummies.length, escaped: sb.dummies.filter((d) => d.ai.state === 'flee').length }; });
  await p.waitForTimeout(150);
  check(m4.chase === 40 && m4.escaped === 0, `⚔️ 중세시대 검 장착 → ${m4.chase}/${m4.n} 추격(knightChase) · 도망 ${m4.escaped} (무기를 들면 도망 대신 달려듦)`);
  await p.evaluate(() => { const g = __ragdol; if (!g.save.unlocked.includes('punch')) g.save.unlocked.push('punch'); g.selectTool('punch'); g.switchStage('park'); });
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'park' && __ragdol.sandbox.dummies.length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(400);
  const m5 = await p.evaluate(() => ({ stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, utHidden: document.getElementById('ut-panel').classList.contains('hidden') }));
  check(m5.stage === 'park' && m5.n === 82 && m5.utHidden === true, '↩️ 공원 복귀 (더미 82마리 · 언더테일 패널 숨김)');
}
// 간단한 타격 동작 (펀치)
await p.evaluate(() => {
  const g = __ragdol, sb = g.sandbox; g.save.unlocked.includes('punch') || g.save.unlocked.push('punch'); g.selectTool('punch');
  const dm = sb.dummies[0]; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
  if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
  const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; g.playerFacing = 0;
  g.cam.yaw = Math.PI; g.cam.pitch = 0.22; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
  for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 7) { o.ai.x = i % 2 ? 26 : -26; o.ai.z = i % 3 ? 24 : -24; } }
});
await p.waitForFunction(() => __ragdol.aimInfo && __ragdol.aimInfo.dummy && __ragdol.aimInfo.dummy.id === __ragdol.sandbox.dummies[0].id, null, { timeout: 30000 }).catch(() => {})
;
console.log('pre', JSON.stringify(await p.evaluate(() => ({ t: +__ragdol.time.toFixed(2), f: __ragdol._frames, aim: __ragdol.aimInfo?.kind, id: __ragdol.aimInfo?.dummy?.id, tool: __ragdol.tool, cd: __ragdol.cooldowns.punch }))));
await p.mouse.move(590, 410); await p.mouse.down(); await p.waitForTimeout(50); await p.mouse.up();
const hit = await p.waitForFunction(() => { const dm = __ragdol.sandbox.dummies[0]; return dm.hp < 100 || !dm.alive; }, null, { timeout: 30000 }).then(() => true).catch(() => false);
console.log('post', JSON.stringify(await p.evaluate(() => ({ t: +__ragdol.time.toFixed(2), f: __ragdol._frames, hp: __ragdol.sandbox.dummies[0].hp, st: __ragdol.sandbox.dummies[0].rd.state, ev: (window.__evLog || []).slice(-5), cd: __ragdol.cooldowns.punch, held: __ragdol.attackHeld, pend: __ragdol.pendingStrikes.length }))));
const hp = await p.evaluate(() => __ragdol.sandbox.dummies[0].hp);
check(hit, `👊 펀치 타격 동작 (더미 hp 100 → ${hp.toFixed(1)})`);
// v13: 언더테일 스테이지 라이브 확인 — 전환 · 소환 패널 · 12종 소환(버튼 클릭) · 스킬 VFX 발동 · 전체 제거 · 공원 복귀
{
  await p.evaluate(() => __ragdol.switchStage('undertale'));
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'undertale', null, { timeout: 30000 });
  await p.waitForTimeout(700);
  const u1 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; return { stage: sb.stage.id, dummies: sb.dummies.length, wanted: sb.wanted.enabled, panelHidden: document.getElementById('ut-panel').classList.contains('hidden'), hud: document.getElementById('alive-val').textContent, meta: g.stageInfo && g.stageInfo.meta }; });
  check(u1.stage === 'undertale' && u1.dummies === 0 && u1.wanted === false && u1.panelHidden === false && u1.hud === '💛 0' && u1.meta && u1.meta.kind === 'undertale' && u1.meta.pillars === 36,
    `💛 언더테일 라이브 전환: 더미 ${u1.dummies} · 경찰 비활성 · 패널 표시 · HUD "${u1.hud}" · 기둥 ${u1.meta?.pillars}개 · 창문 ${u1.meta?.windows}개`);
  for (const id of ['sans', 'papyrus', 'undyne', 'gaster', 'asgore', 'flowey', 'chara', 'asriel', 'alphys', 'muffet', 'napstablook', 'mettaton']) await p.click(`#ut-grid .ut-summon[data-ut="${id}"]`, { timeout: 8000 });
  await p.waitForTimeout(400);
  const u2 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; const views = [...g.utViews.values()]; return { n: sb.utChars.length, views: views.length, count: document.getElementById('ut-count').textContent, names: views.map((v) => v.nameSprite && v.nameSprite.userData.nameplate ? v.nameSprite.userData.nameplate.text : ''), hpBars: views.filter((v) => v.hpSprite && v.hpSprite.visible && v.hpCanvas).length, parts: views.map((v) => v.meta.parts) }; });
  check(u2.n === 12 && u2.views === 12 && u2.count === '12 / 24' && u2.hpBars === 12 && new Set(u2.names).size === 12 && Math.min(...u2.parts) >= 14,
    `💛 12종 클릭 소환: ${u2.names.join(' · ')} · 뷰 ${u2.views} · 이름표/HP바 ${u2.hpBars}/12 · 파츠 ${Math.min(...u2.parts)}~${Math.max(...u2.parts)}개`);
  await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; for (const e of sb.utChars) e.cd = 0.05 + Math.random() * 0.4; g.utFx.stats.skills = {}; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < 60 * 30 && Object.keys(g.utFx.stats.skills).length < 12; i++) g.update(1 / 60); g.renderer.render = orig; });
  const skillOk = await p.evaluate(() => Object.keys(__ragdol.utFx.stats.skills).length >= 12);
  const u3 = await p.evaluate(() => ({ skills: Object.keys(__ragdol.utFx.stats.skills), peak: __ragdol.utFx.stats.peakItems, items: __ragdol.utFx.items.length }));
  check(skillOk && u3.skills.length === 12, `✨ 12종 고유 스킬 VFX 전원 발동 (${u3.skills.join(', ')}) · 동시 이펙트 최대 ${u3.peak}개`);
  await p.click('#ut-clear');
  await p.waitForFunction(() => __ragdol.sandbox.utChars.length === 0 && __ragdol.utViews.size === 0 && document.getElementById('ut-count').textContent === '0 / 24', null, { timeout: 20000 }).catch(() => {});
  const u4 = await p.evaluate(() => ({ n: __ragdol.sandbox.utChars.length, views: __ragdol.utViews.size, count: document.getElementById('ut-count').textContent }));
  check(u4.n === 0 && u4.views === 0 && u4.count === '0 / 24', `🧹 전체 제거 버튼 → 캐릭터 ${u4.n} · 뷰 ${u4.views} · 카운터 "${u4.count}"`);
  await p.evaluate(() => __ragdol.switchStage('park'));
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'park' && __ragdol.sandbox.dummies.length > 0, null, { timeout: 30000 });
  const u5 = await p.evaluate(() => ({ stage: __ragdol.sandbox.stage.id, panelHidden: document.getElementById('ut-panel').classList.contains('hidden'), dummies: __ragdol.sandbox.dummies.length }));
  check(u5.stage === 'park' && u5.panelHidden === true && u5.dummies === 82, '↩️ 공원 복귀 · 소환 패널 숨김 · 더미 82마리 복구');
}
// v17: 🎯 석궁 ADS(1인칭) · 🪙 더미 코인 연출 제거(내부 코인은 적립) · 🦸 히어로 변신 → 공원 더미 도망
{
  const v17 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, ui = __ui, pl = sb.player;
    const orig = g.renderer.render; g.renderer.render = () => {};
    const wdef = g.weaponDefs && g.weaponDefs.crossbow;
    // ── 석궁 ADS ──
    if (!g.save.unlocked.includes('crossbow')) g.save.unlocked.push('crossbow');
    g.selectTool('crossbow');
    if (g.viewMode !== 'first') g.toggleView();
    g.setAds(true);
    for (let i = 0; i < 70; i++) g.update(1 / 60);
    const m = g.viewModel.models.crossbow, root = g.viewModel.root.position;
    const ads = {
      canAds: g.canAds, ads: g.ads, adsT: +g.adsT.toFixed(3), fov: +g.camera.fov.toFixed(2),
      crossAdss: document.getElementById('crosshair').classList.contains('ads'),
      rot: [m.rotation.x, m.rotation.y, m.rotation.z].map((v) => +v.toFixed(3)), pos: [m.position.x, m.position.y, m.position.z].map((v) => +v.toFixed(3)), rootZ: +root.z.toFixed(2),
      aimBtnShow: document.getElementById('btn-aim').classList.contains('show'),
    };
    g.cooldowns.crossbow = 0; const p0 = g.cam.pitch; g.fireTool();
    const shot = { anim: g.playerAnim && g.playerAnim.type, pr: g.pitchRecoil, p0 };
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    shot.p1 = g.cam.pitch;
    g.setAds(false);
    for (let i = 0; i < 70; i++) g.update(1 / 60);
    ads.fovOff = +g.camera.fov.toFixed(2);
    // ── 코인 연출 제거 + 내부 코인 적립 ──
    window.__popups = [];
    if (!ui.__qaHook) { const op = ui.popupWorld.bind(ui); ui.popupWorld = (...a) => { window.__popups.push({ text: String(a[3]), kind: a[4] || '' }); return op(...a); }; ui.__qaHook = true; }
    const dm = sb.dummies[0];
    if (!dm.alive) sb.reviveDummy(dm);
    dm.hp = dm.maxHp = 100; dm.grace = 0; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.fleeT = 0;
    const coins0 = g.save.coins;
    for (let k = 0; k < 3 && dm.alive; k++) {
      const cc = dm.rd.node('chest');
      sb.applyHit(dm, { point: { x: cc.x, y: cc.y, z: cc.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 45, impulse: 6, up: 1, radius: 0.4, source: 'hammer', noCrit: true });
      for (let i = 0; i < 4; i++) g.update(1 / 60);
    }
    const coin = { coins0, coins1: g.save.coins, alive: dm.alive, popups: window.__popups.slice(), hasPool: !!g.vfx.coins, hasBurst: typeof g.vfx.coinBurst, hasPopup: typeof ui.coinPopup };
    // ── 히어로 변신 → 공원 더미 도망 → 해제 후 배회 ──
    const clear = (x, z) => { for (const o of sb.obstacles) { if (o.enabled === false) continue; if (o.box) { if (Math.abs(x - o.x) < o.hw + 1.6 && Math.abs(z - o.z) < o.hd + 1.6) return false; } else if (Math.hypot(x - o.x, z - o.z) < (o.r || 0) + 1.6) return false; } return Math.abs(x) < sb.stage.halfX - 4 && Math.abs(z) < sb.stage.halfZ - 4; };
    let sp = null;
    for (let r = 10; r <= 70 && !sp; r += 5) for (let a = 0; a < 16; a++) { const ang = (a / 16) * Math.PI * 2; const px = Math.round(Math.cos(ang) * r), pz = Math.round(Math.sin(ang) * r); let ok = true; for (let k = 0; k <= 7; k += 0.5) if (!clear(px, pz - k)) { ok = false; break; } if (ok) { sp = { px, pz, tx: px, tz: pz - 7 }; break; } }
    if (!sp) sp = { px: pl.x, pz: pl.z, tx: pl.x, tz: pl.z - 7 };
    if (!dm.alive) sb.reviveDummy(dm);
    dm.hp = dm.maxHp = 100; dm.grace = 99; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.fleeT = 0;
    dm.rd.reset(sp.tx, sp.tz, 0, false); dm.rd.setKinematic(); dm.ai.x = sp.tx; dm.ai.z = sp.tz;
    pl.x = sp.px; pl.z = sp.pz; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.onGround = true; g.cam.target.set(pl.x, 1.42, pl.z);
    g.selectTool('hero_pill'); g.setHeroMode(false);
    for (let i = 0; i < 20; i++) g.update(1 / 60);
    const hero = { pre: dm.ai.state };
    g.setHeroMode(true);
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    hero.mid = dm.ai.state; hero.kind = dm.ai.threatKind; hero.z0 = dm.ai.z;
    for (let i = 0; i < 45; i++) g.update(1 / 60);
    hero.z1 = dm.ai.z;
    g.setHeroMode(false);
    for (let i = 0; i < 200; i++) g.update(1 / 60);
    hero.after = dm.ai.state;
    g.renderer.render = orig;
    return { wdef: wdef ? { ads: wdef.ads, adsKick: wdef.adsKick } : null, ads, shot, coin, hero };
  });
  check(v17.wdef && v17.wdef.ads && v17.wdef.ads.fov === 46 && v17.wdef.adsKick === 0.08 && v17.ads.canAds && v17.ads.ads === true && v17.ads.adsT > 0.95 && Math.abs(v17.ads.fov - 46) < 0.6 && v17.ads.crossAdss,
    `🎯 v17 석궁 ADS: fov ${v17.wdef?.ads?.fov}° · adsKick ${v17.wdef?.adsKick} · adsT ${v17.ads.adsT} · FOV ${v17.ads.fov}° → 해제 ${v17.ads.fovOff}°`);
  check(Math.abs(v17.ads.rot[0]) < 1e-3 && Math.abs(v17.ads.rot[1]) < 1e-3 && Math.abs(v17.ads.pos[0] + 0.012) < 1e-3 && Math.abs(v17.ads.pos[1] - 0.135) < 1e-3 && Math.abs(v17.ads.rootZ + 0.78) < 0.02 && v17.ads.aimBtnShow,
    `🎯 1인칭 석궁 중앙 정렬: 회전 [${v17.ads.rot.join(',')}] · pos [${v17.ads.pos.join(',')}] · root.z ${v17.ads.rootZ} · 🎯 조준 버튼 표시 ${v17.ads.aimBtnShow}`);
  check(v17.shot.anim === 'adsRecoil' && v17.shot.pr > 0 && (v17.shot.p0 - v17.shot.p1) > 0.05,
    `📈 조준 사격 반동: ${v17.shot.anim} · 시선 pitch ${v17.shot.p0.toFixed(3)} → ${v17.shot.p1.toFixed(3)} (위로 ${((v17.shot.p0 - v17.shot.p1) * 180 / Math.PI).toFixed(1)}°)`);
  const coinPops = v17.coin.popups.filter((x) => x.kind === 'coin' || /🪙/.test(x.text));
  check(!v17.coin.alive && v17.coin.coins1 > v17.coin.coins0 && coinPops.length === 0 && v17.coin.hasPool === false && v17.coin.hasBurst === 'undefined' && v17.coin.hasPopup === 'undefined',
    `🪙 코인 연출 제거: KO 내부 코인 +${v17.coin.coins1 - v17.coin.coins0} 적립 · 코인 팝업 ${coinPops.length}건 (popupWorld ${v17.coin.popups.length}건) · vfx.coins ${v17.coin.hasPool ? '있음' : '없음'} · coinBurst ${v17.coin.hasBurst} · coinPopup ${v17.coin.hasPopup}`);
  check(v17.hero.pre !== 'flee' && v17.hero.mid === 'flee' && v17.hero.kind === 'gunFear' && v17.hero.z1 < v17.hero.z0 - 0.8 && v17.hero.after !== 'flee',
    `🦸 히어로 변신 → 공원 더미 도망: ${v17.hero.pre} → ${v17.hero.mid}(${v17.hero.kind}) z ${v17.hero.z0.toFixed(1)} → ${v17.hero.z1.toFixed(1)} · 해제 후 ${v17.hero.after}`);
}
check(errs.length === 0, `라이브 콘솔/페이지 오류 0건 (${errs.length}) · SwiftShader 장시간 세션 컨텍스트 복구 셰이더 경고 ${ctxNoise}건 제외`);
check(!(await p.evaluate(() => __ragdol.renderer.getContext().isContextLost())), 'WebGL 컨텍스트 정상');
console.log(fail === 0 ? '\nLIVE PASS' : `\n${fail} FAILED`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
