// RAGDOL v13 QA — 💛 언더테일 스테이지(심판의 복도 외관·더미 0·경찰 0) + 캐릭터 12종 소환 패널·3D 외형·이름표/HP바·
//                  스킬 모션·12종 VFX·저음 사운드 호출·플레이어 무기/히어로 스킬 피격·KO·전체 제거·스테이지 전환 정리 · 콘솔 오류 0
// 실행: bash qa/run.sh qa/v13.mjs   (URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v13';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 260)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const shot = async (name, ms = 200) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } };
const UT_IDS = ['sans', 'papyrus', 'undyne', 'gaster', 'asgore', 'flowey', 'chara', 'asriel', 'alphys', 'muffet', 'napstablook', 'mettaton'];

await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
await p.waitForTimeout(300);

// ══════════════════════════════════════════════════════════════
section('1. 부팅(공원) — v13 정의·소환 패널 DOM(공원에서는 숨김)');
{
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    return {
      stage: sb.stage.id, stages: Object.keys(g.stageDefs || {}),
      utDef: g.stageDefs && g.stageDefs.undertale ? { hx: g.stageDefs.undertale.halfX, hz: g.stageDefs.undertale.halfZ, h: g.stageDefs.undertale.height, dummies: g.stageDefs.undertale.dummyCount, ut: !!g.stageDefs.undertale.utStage } : null,
      panel: !!document.getElementById('ut-panel'), panelHidden: document.getElementById('ut-panel') ? document.getElementById('ut-panel').classList.contains('hidden') : null,
      gridBtns: document.querySelectorAll('#ut-grid .ut-summon').length,
      btnIds: [...document.querySelectorAll('#ut-grid .ut-summon')].map((b) => b.dataset.ut),
      btnLabels: [...document.querySelectorAll('#ut-grid .ut-summon span')].map((x) => x.textContent),
      clearBtn: !!document.getElementById('ut-clear'), toggle: !!document.getElementById('ut-toggle'),
      hasUtFx: !!g.utFx && typeof g.utFx.skill === 'function', utViews: g.utViews ? g.utViews.size : -1,
      hasSummonFn: typeof g.summonUtChar === 'function' && typeof g.clearUtChars === 'function',
      sounds: ['utSummon', 'utCast', 'utHurt', 'utDown', 'utClear', 'utFrozen', 'utSkill'].every((k) => typeof g.audio[k] === 'function'),
      skills: ['utBlaster', 'utBone', 'utSpear', 'utVoid', 'utTrident', 'utPellet', 'utSlash', 'utStar', 'utZap', 'utWeb', 'utTear', 'utDisco'],
      v13: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')),
    };
  });
  check(st.stage === 'park' && st.stages.length === 7 && st.stages.includes('undertale'), `맵 7곳: ${st.stages.join(', ')}`);
  check(st.utDef && st.utDef.hx === 55 && st.utDef.hz === 40 && st.utDef.h === 30 && st.utDef.dummies === 0 && st.utDef.ut, `💛 언더테일 정의: ${st.utDef?.hx * 2}×${st.utDef?.hz * 2}×${st.utDef?.h}m · 더미 ${st.utDef?.dummies}마리 · utStage`);
  check(st.panel && st.panelHidden === true && st.clearBtn && st.toggle, '소환 패널 DOM 존재 · 공원에서는 숨김 (전체 제거·접기 버튼 포함)');
  check(st.gridBtns === 12 && st.btnIds.join() === UT_IDS.join(), `소환 버튼 12개: ${st.btnLabels.join(' · ')}`);
  check(st.hasUtFx && st.hasSummonFn && st.sounds && st.utViews === 0, 'UtSkillFx · summonUtChar/clearUtChars · 언더테일 저음 사운드 7종 메서드 준비');
  // 모든 스킬 사운드를 실제 호출해 예외 없음 확인 (AudioContext 없으면 무음 처리)
  const sndOk = await p.evaluate((list) => { try { for (const s of list) __ragdol.audio.utSkill(s); __ragdol.audio.utSummon(); __ragdol.audio.utCast(); __ragdol.audio.utHurt(); __ragdol.audio.utDown(); __ragdol.audio.utClear(); __ragdol.audio.utFrozen(); return true; } catch (e) { return String(e); } }, st.skills);
  check(sndOk === true, '12종 스킬 사운드 + 소환/시전/피격/KO/제거/냉동 사운드 호출 예외 없음');
}

// ══════════════════════════════════════════════════════════════
section('2. 맵 전환 UI(상점 → 맵 탭 → 언더테일) — 심판의 복도 외관 · 더미 0 · 경찰 0');
{
  // 실제 UI 경로: 맵 칩 → 맵 탭 → 언더테일 카드 '이 맵으로'
  await p.click('#stage-btn');
  await p.waitForTimeout(250);
  await p.click('#sheet .tabs button[data-tab="stages"]');
  await p.waitForTimeout(300);
  const cardTxt = await p.evaluate(() => { const c = [...document.querySelectorAll('#sheet-body .stage-card')].find((x) => x.querySelector('[data-id="undertale"]')); return c ? c.textContent.replace(/\s+/g, ' ').trim().slice(0, 120) : ''; });
  check(/언더테일/.test(cardTxt) && /캐릭터 12종 소환/.test(cardTxt), `맵 카드에 언더테일 소개: "${cardTxt.slice(0, 90)}…"`);
  await p.click('#sheet-body [data-act="stage"][data-id="undertale"]');
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'undertale', null, { timeout: 30000 });
  await waitFrames(8);
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, inf = g.stageInfo, meta = inf && inf.meta ? inf.meta : null;
    const panel = document.getElementById('ut-panel');
    const hudAlive = document.getElementById('alive-val').textContent;
    return {
      stage: sb.stage.id, dummies: sb.dummies.length, dummyViews: g.dummyViews.size, alive: sb.aliveCount(),
      wantedEnabled: sb.wanted.enabled, wantedHidden: document.getElementById('wanted-wrap').classList.contains('hidden'), agents: sb.agents.length, dinos: sb.dinos.length,
      panelHidden: panel.classList.contains('hidden'), panelCollapsed: panel.classList.contains('collapsed'), count: document.getElementById('ut-count').textContent,
      clearDisabled: document.getElementById('ut-clear').disabled, hudAlive,
      meta, obstacles: sb.obstacles.length, start: { x: +sb.player.x.toFixed(1), z: +sb.player.z.toFixed(1) },
      bg: g.scene.background ? '#' + g.scene.background.getHexString() : null, fog: !!g.scene.fog, hemi: g.hemi.intensity, sunInt: +g.sun.intensity.toFixed(2), sunColor: '#' + g.sun.color.getHexString(),
      rays: inf && inf.meta ? inf.meta.rays : 0, lightsInGroup: (() => { let n = 0; g.stage.group.traverse((o) => { if (o.isMesh) n++; }); return n; })(),
      sheetHidden: document.getElementById('sheet').classList.contains('hidden'),
    };
  });
  console.log('STATE', JSON.stringify(st));
  check(st.stage === 'undertale' && st.dummies === 0 && st.dummyViews === 0 && st.alive === 0 && st.sheetHidden, '언더테일 전환 성공 · 일반 더미 0마리 · 뷰 0');
  check(st.wantedEnabled === false && st.wantedHidden === true && st.agents === 0 && st.dinos === 0, '경찰·지명수배 비활성 · 출동 병력 0 · 공룡 0');
  check(st.panelHidden === false && st.panelCollapsed === false && st.count === '0 / 24' && st.clearDisabled === true && st.hudAlive === '💛 0', `소환 패널 표시 · 카운터 "${st.count}" · 전체 제거 비활성 · HUD "${st.hudAlive}"`);
  check(st.meta && st.meta.kind === 'undertale' && st.meta.pillars === 36 && st.meta.windows >= 12 && st.meta.dust === 260 && st.meta.rays === 3 && st.obstacles === 36,
    `무대 구성: 금빛 기둥 ${st.meta?.pillars}개 · 스테인드글라스 창문 ${st.meta?.windows}개 · 황금 먼지 ${st.meta?.dust} · 광선 ${st.meta?.rays}줄기 · 메시 ${st.lightsInGroup}개`);
  check(st.fog && /^#/.test(st.bg || '') && st.sunInt > 1.5, `석양 조명: 배경 ${st.bg} · 안개 ${st.fog} · 태양 ${st.sunColor} ×${st.sunInt} · 헤미 ${st.hemi}`);
  // 경찰·의사·헬기 등이 시간이 지나도 생기지 않는지
  await p.waitForTimeout(1200);
  const later = await p.evaluate(() => { const sb = __ragdol.sandbox; return { agents: sb.agents.length, helis: sb.helis.length, star: sb.wanted.star, dummies: sb.dummies.length }; });
  check(later.agents === 0 && later.helis === 0 && later.star === 0 && later.dummies === 0, '시간이 지나도 출동 병력·지명수배·더미 0 유지');
  await shot('v13-corridor-overview', 350);
}

// ══════════════════════════════════════════════════════════════
section('3. 소환 패널 — 접기/펼치기 · 12종 버튼 클릭 소환 · 3D 외형/이름표/HP바');
{
  // 접기 → 펼치기
  await p.click('#ut-toggle'); await p.waitForTimeout(120);
  const col = await p.evaluate(() => ({ c: document.getElementById('ut-panel').classList.contains('collapsed'), bodyDisp: getComputedStyle(document.getElementById('ut-body')).display, exp: document.getElementById('ut-toggle').getAttribute('aria-expanded') }));
  await p.click('#ut-toggle'); await p.waitForTimeout(120);
  const exp = await p.evaluate(() => ({ c: document.getElementById('ut-panel').classList.contains('collapsed'), bodyDisp: getComputedStyle(document.getElementById('ut-body')).display, exp: document.getElementById('ut-toggle').getAttribute('aria-expanded') }));
  check(col.c === true && col.bodyDisp === 'none' && col.exp === 'false' && exp.c === false && exp.bodyDisp !== 'none' && exp.exp === 'true', '소환 패널 접기 → 본문 숨김 · 펼치기 → 다시 표시');
  // 12개 버튼을 차례로 클릭
  for (const id of UT_IDS) { await p.click(`#ut-grid .ut-summon[data-ut="${id}"]`, { timeout: 8000 }); await p.waitForTimeout(70); }
  await waitFrames(10);
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const views = [...g.utViews.values()];
    const ents = sb.utChars;
    const names = views.map((v) => v.nameSprite && v.nameSprite.userData.nameplate ? v.nameSprite.userData.nameplate.text : '');
    return {
      n: ents.length, views: views.length, count: document.getElementById('ut-count').textContent,
      hasBtns: document.querySelectorAll('#ut-grid .ut-summon.has').length,
      clearDisabled: document.getElementById('ut-clear').disabled,
      ids: ents.map((e) => e.charId), hps: ents.map((e) => `${e.hp}/${e.maxHp}`),
      viewChars: views.map((v) => v.charId), metas: views.map((v) => ({ id: v.charId, parts: v.meta.parts, skill: v.meta.skillId, hover: !!v.meta.hover, multiArm: !!v.meta.multiArm, wings: !!v.meta.wings, cape: !!v.meta.cape, trident: !!v.meta.trident, knife: !!v.meta.knife, screen: !!v.meta.screen })),
      names, hpBars: views.filter((v) => v.hpSprite && v.hpSprite.visible && v.hpCanvas && v.hpTex).length,
      nameSprites: views.filter((v) => v.nameSprite && v.nameSprite.visible && v.nameSprite.material && v.nameSprite.material.map).length,
      roots: views.map((v) => ({ x: +v.root.position.x.toFixed(1), z: +v.root.position.z.toFixed(1) })), ents: ents.map((e) => ({ x: +e.x.toFixed(1), z: +e.z.toFixed(1), yaw: +e.yaw.toFixed(2) })),
      inBounds: ents.every((e) => Math.abs(e.x) < 54 && Math.abs(e.z) < 39),
      distinct: new Set(ents.map((e) => `${Math.round(e.x)}:${Math.round(e.z)}`)).size,
      panelFull: document.getElementById('ut-panel').classList.contains('full'),
    };
  });
  console.log('VIEWS', JSON.stringify(st.metas));
  check(st.n === 12 && st.views === 12 && st.count === '12 / 24' && st.hasBtns === 12 && st.clearDisabled === false, `버튼 클릭 소환 12종 성공 · 뷰 ${st.views}개 · 카운터 "${st.count}" · 버튼 12개 활성`);
  check(st.ids.join() === UT_IDS.join() && st.viewChars.join() === UT_IDS.join() && new Set(st.names).size === 12 && st.names.join() === '샌즈,파피루스,언다인,가스터,아스고어,플라위,차라,아스리엘,알피스,머팻,냅스타블록,메타톤',
    `캐릭터 12종 전원 등장 · 머리 위 이름표: ${st.names.join(' · ')}`);
  check(st.hpBars === 12 && st.nameSprites === 12 && st.hps.every((h) => h.split('/')[0] === h.split('/')[1]), `12종 전원 이름표 스프라이트 + 체력바(HP 가득) ${st.hpBars}/12`);
  check(st.metas.every((m) => m.parts >= 14) && st.metas.find((m) => m.id === 'muffet').multiArm && st.metas.find((m) => m.id === 'asriel').wings && st.metas.find((m) => m.id === 'mettaton').screen && st.metas.find((m) => m.id === 'chara').knife && st.metas.find((m) => m.id === 'asgore').trident && st.metas.find((m) => m.id === 'papyrus').cape && st.metas.find((m) => m.id === 'gaster').hover && st.metas.find((m) => m.id === 'napstablook').hover,
    `전용 3D 외형: 파츠 ${Math.min(...st.metas.map((m) => m.parts))}~${Math.max(...st.metas.map((m) => m.parts))}개 · 머팻 6팔 · 아스리엘 날개 · 메타톤 스크린 · 차라 칼 · 아스고어 삼지창 · 파피루스 망토 · 가스터/냅스타블록 부양`);
  check(st.inBounds && st.distinct === 12 && st.roots.every((r, i) => Math.abs(r.x - st.ents[i].x) < 2.5 && Math.abs(r.z - st.ents[i].z) < 2.5), `12종이 겹치지 않는 자리(${st.ents.map((e) => e.x + ',' + e.z).join(' ')}) · 뷰 위치 동기화`);
  // 시점을 전체가 보이게 옮겨 그룹 캡처(자체 확인용)
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, ents = sb.utChars;
    const cx = ents.reduce((s, e) => s + e.x, 0) / ents.length, cz = ents.reduce((s, e) => s + e.z, 0) / ents.length;
    const pl = sb.player; pl.x = cx; pl.z = cz + 13; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(cx, 1.42, pl.z); g.cam.yaw = 0; g.cam.pitch = 0.2; g.cam.zoomMul = 4.2;
  });
  await waitFrames(14);
  await shot('v13-group-12', 250);
  // 각 캐릭터 근접 클로즈업 캡처(자체 확인용 12장) — 1인칭 시점으로 플레이어 몸을 숨기고 정면에서 촬영
  await p.evaluate(() => { const g = __ragdol; for (const e of g.sandbox.utChars) { e.cd = 999; e.state = 'idle'; e.castT = 0; } g.selectTool('grab'); if (g.viewMode !== 'first') g.toggleView(); });
  for (let idx = 0; idx < 12; idx++) {
    await p.evaluate((idx) => {
      const g = __ragdol, e = g.sandbox.utChars[idx]; if (!e) return;
      const pl = g.sandbox.player; pl.x = e.x + 0.9; pl.z = e.z + 4.4; pl.y = 0; pl.vx = 0; pl.vz = 0;
      g.cam.target.set(pl.x, 1.42, pl.z); g.cam.yaw = Math.atan2(-(e.x - pl.x), -(e.z - pl.z)); g.cam.pitch = 0.02; g.cam.zoomMul = 1.0; g.playerFacing = Math.PI;
    }, idx);
    await waitFrames(10);
    await shot(`v13-close-${UT_IDS[idx]}`, 120);
  }
  await p.evaluate(() => { const g = __ragdol; if (g.viewMode !== 'third') g.toggleView(); });
  await waitFrames(4);
}

// ══════════════════════════════════════════════════════════════
section('4. 자동 스킬 — 12종 전원 시전 모션 + 고유 VFX 발동 (실시간 관찰)');
{
  // 모션 샘플러: 각 캐릭터의 시전 중 castK 와 팔 회전·상체 이동량 기록
  await p.evaluate(() => {
    const g = __ragdol;
    window.__utMotion = {};
    window.__utPeakItems = 0; window.__utSkillLog = [];
    const tick = () => {
      for (const e of g.sandbox.utChars) {
        const v = g.utViews.get(e.id); if (!v) continue;
        const m = window.__utMotion[e.charId] || (window.__utMotion[e.charId] = { maxK: 0, armMax: 0, headMax: 0, partMax: 0, moveMax: 0, casts: 0 });
        m.maxK = Math.max(m.maxK, v.castK || 0);
        const arm = v.parts.armR || (v.parts.arms && v.parts.arms[v.parts.arms.length - 1]) || v.parts.armL;
        if (arm) m.armMax = Math.max(m.armMax, Math.abs(arm.rotation.x), Math.abs(arm.rotation.z));
        m.moveMax = Math.max(m.moveMax, Math.abs(v.inner.position.y), Math.abs(v.inner.rotation.y));
        if (v.parts.head) m.headMax = Math.max(m.headMax, Math.abs(v.parts.head.rotation.x), Math.abs(v.parts.head.rotation.z), Math.abs(v.parts.head.rotation.y), Math.abs(v.parts.head.scale.x - 1));
        if (v.parts.petals) m.partMax = Math.max(m.partMax, Math.abs(v.parts.petals.rotation.y));
        if (v.parts.ghost) m.partMax = Math.max(m.partMax, v.parts.ghost.position.y - 0.1);
        if (v.parts.wings) m.partMax = Math.max(m.partMax, v.parts.wings.children[0].scale.x - 1);
      }
      if (g.utFx) window.__utPeakItems = Math.max(window.__utPeakItems, g.utFx.items.length);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // 모두 시전 직후 상태로: 쿨타임 0 → 12종이 차례로 스킬 발동
  await p.evaluate(() => { const sb = __ragdol.sandbox; sb.utChars.forEach((e, i) => { e.cd = 0.15 + i * 0.12; e.castT = 0; }); __ragdol.utFx.stats.skills = {}; __ragdol.utFx.stats.casts = {}; window.__evLog = []; });
  // 스킬이 터지는 동안 잠깐 간격으로 캡처(자체 확인용)
  let shotN = 0;
  const tStart = Date.now();
  let seen = {};
  while (Date.now() - tStart < 45000) {
    await p.waitForTimeout(420);
    const st = await p.evaluate(() => { const fx = __ragdol.utFx; return { skills: { ...fx.stats.skills }, casts: { ...fx.stats.casts }, items: fx.items.length, castK: __ragdol.sandbox.utChars.map((e) => +(e.castT || 0).toFixed(2)), states: __ragdol.sandbox.utChars.map((e) => e.state), ev: (window.__evLog || []).slice(-6) }; });
    seen = st;
    if (shotN < 12 && (shotN === 0 || Object.keys(st.skills).length >= shotN)) { await shot(`v13-skill-${String(++shotN).padStart(2, '0')}`, 60); }
    if (Object.keys(st.skills).length >= 12 && Object.keys(st.casts).length >= 12) break;
  }
  const fin = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, fx = g.utFx;
    const hp = sb.utChars.map((e) => ({ id: e.charId, hp: +e.hp.toFixed(0), max: e.maxHp, alive: e.alive, state: e.state, skillCount: e.skillCount, hurt: +(e.hurtT || 0).toFixed(2) }));
    const evLog = window.__evLog || [];
    return { skills: { ...fx.stats.skills }, casts: { ...fx.stats.casts }, summons: fx.stats.summons, peakItems: fx.stats.peakItems, nowItems: fx.items.length, timers: fx.timers.length, motion: window.__utMotion, peakItemsSampler: window.__utPeakItems, hp, utHurt: evLog.filter((x) => x.startsWith('utHurt')).length, evLog: evLog.slice(-30), stats: { events: fx.stats.events } };
  });
  console.log('SKILLS', JSON.stringify(fin.skills));
  const skillKeys = Object.keys(fin.skills); const castKeys = Object.keys(fin.casts);
  check(skillKeys.length === 12 && UT_IDS.every((id) => fin.skills[id] >= 1), `고유 스킬 12종 전원 VFX 발동: ${UT_IDS.map((id) => `${id}×${fin.skills[id] || 0}`).join(' ')}`);
  check(castKeys.length === 12 && UT_IDS.every((id) => fin.casts[id] >= 1), '12종 전원 시전(차지) 이펙트 발동');
  check(fin.motion && UT_IDS.every((id) => { const m = fin.motion[id]; return m && m.maxK > 0.2 && (m.armMax > 0.15 || m.headMax > 0.1 || m.partMax > 0.05); }),
    `12종 전원 시전 모션 동작: ${UT_IDS.map((id) => { const m = fin.motion?.[id] || {}; return `${id} K${(m.maxK || 0).toFixed(2)}/팔${(m.armMax || 0).toFixed(1)}/머리${(m.headMax || 0).toFixed(1)}/파츠${(m.partMax || 0).toFixed(1)}`; }).join(' ')}`);
  check(fin.summons === 12 && fin.stats.events >= 24 && (fin.peakItemsSampler > 6 || fin.peakItems > 6), `소환 이펙트 12회 · VFX 이벤트 ${fin.stats.events}건 · 동시 임시 이펙트 최대 ${Math.max(fin.peakItems, fin.peakItemsSampler)}개 · 현재 잔여 ${fin.nowItems}`);
  check(fin.utHurt > 0 && fin.hp.some((h) => h.hp < h.max || !h.alive), `서로 가까운 캐릭터끼리 스킬 타격(utHurt ${fin.utHurt}건): ${fin.hp.map((h) => h.id + ' ' + h.hp + '/' + h.max).join(' · ')}`);
  check(fin.hp.every((h) => h.skillCount >= 1), `12종 모두 자동 스킬 1회 이상 발동 (${fin.hp.map((h) => h.skillCount).join(',')})`);
  // 추가 시전을 멈추고 이펙트가 스스로 정리되는지 확인
  await p.evaluate(() => { for (const e of __ragdol.sandbox.utChars) { e.cd = 999; e.state = 'idle'; e.castT = 0; } });
  const cleanedOk = await p.waitForFunction(() => { const fx = __ragdol.utFx; return fx.items.length <= 2 && fx.timers.length === 0; }, null, { timeout: 25000 }).then(() => true).catch(() => false);
  const cleaned = await p.evaluate(() => { const fx = __ragdol.utFx; return { items: fx.items.length, timers: fx.timers.length }; });
  check(cleanedOk, `스킬 이펙트 자연 정리 (임시 오브젝트 ${cleaned.items} · 타이머 ${cleaned.timers})`);
}

// ══════════════════════════════════════════════════════════════
section('5. 플레이어 무기·히어로 스킬 피해 + 피격 흔들림 + KO');
{
  // 대상: 살아있는 첫 캐릭터를 플레이어 앞(+z)으로 → 펀치 실제 클릭 타격
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    let e = sb.utChars.find((x) => x.alive && x.charId === 'asgore') || sb.utChars.find((x) => x.alive);
    for (const o of sb.utChars) { if (o === e) { o.x = 25; o.z = 22; o.homeX = 25; o.homeZ = 22; } else { o.x = -40; o.z = -30; o.homeX = -40; o.homeZ = -30; } o.cd = 999; o.castT = 0; o.state = 'idle'; }
    e.cd = 999; e.hp = e.maxHp;
    const pl = sb.player; pl.x = 25; pl.z = 20.2; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.2; g.cam.zoomMul = 1.2; g.cam.target.set(25, 1.42, 20.2);
    g.selectTool('punch'); window.__targetUt = e.id; window.__evLog = [];
  });
  await waitFrames(10);
  const aim = await p.evaluate(() => ({ kind: __ragdol.aimInfo?.kind, ut: __ragdol.aimInfo?.ut?.id, id: window.__targetUt }));
  check(aim.kind === 'ut' && aim.ut === aim.id, `조준선이 언더테일 캐릭터를 겨냥 (aimInfo.kind=${aim.kind})`);
  // 펀치 여러 번 클릭
  const hpBefore = await p.evaluate(() => __ragdol.sandbox.utChars.find((x) => x.id === window.__targetUt).hp);
  for (let i = 0; i < 3; i++) { await p.mouse.move(550, 380); await p.mouse.down(); await p.waitForTimeout(45); await p.mouse.up(); await p.waitForTimeout(260); }
  await p.waitForTimeout(200);
  const hit1 = await p.evaluate(() => { const g = __ragdol, e = g.sandbox.utChars.find((x) => x.id === window.__targetUt); const v = g.utViews.get(e.id); const log = window.__evLog || []; return { hp: e.hp, max: e.maxHp, hurtT: e.hurtT, joltT: e.joltT, utHurt: log.filter((x) => x === 'utHurt' || x.startsWith('utHurt')).length, ev: log.slice(-12), popups: document.querySelectorAll('#popups .pop').length }; });
  check(hit1.hp < hpBefore && (hit1.utHurt > 0 || hit1.hurtT > 0), `👊 펀치 클릭 타격 성공 (HP ${hpBefore.toFixed(0)} → ${hit1.hp.toFixed(0)}) · 피격 흔들림(hurtT ${hit1.hurtT.toFixed(2)} · joltT ${hit1.joltT.toFixed(2)}) · 이벤트 ${hit1.ev.join(',')}`);
  // 총기(샷건 등) 대신 AR은 미보유일 수 있으니 샌드박스 hitscan 경로 호출로 확인
  const gunHit = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, e = sb.utChars.find((x) => x.id === window.__targetUt); const hp0 = e.hp;
    const o = { x: 25, y: 1.3, z: 20.2 }, d = { x: 0, y: 0, z: 1 };
    const r = sb.hitscanShot(o, d, g.weaponDefs.ar);
    return { hit: r.hits.some((h) => h.ut === e), hp0, hp: e.hp };
  });
  check(gunHit.hit && gunHit.hp < gunHit.hp0, `🔫 총기 탄환이 언더테일 캐릭터 명중 (HP ${gunHit.hp0.toFixed(1)} → ${gunHit.hp.toFixed(1)})`);
  await shot('v13-punch-hit', 120);
  // 히어로 변신 → 강력 펀치
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, e = sb.utChars.find((x) => x.id === window.__targetUt);
    e.x = 25; e.z = 22.2; e.hp = Math.max(e.hp, 400); e.knockT = 0; e.kvx = 0; e.kvz = 0;
    const pl = sb.player; pl.x = 25; pl.z = 20.2; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.setHeroMode(true);
  });
  await waitFrames(4);
  const heroBar = await p.evaluate(() => ({ on: __ragdol.sandbox.hero.on, bar: !document.getElementById('hero-bar').classList.contains('hidden'), btns: document.querySelectorAll('#hero-bar .hero-skill').length }));
  check(heroBar.on && heroBar.bar && heroBar.btns === 6, '💊 히어로 변신 · 히어로 스킬 바 표시(6버튼)');
  const hpPreHero = await p.evaluate(() => __ragdol.sandbox.utChars.find((x) => x.id === window.__targetUt).hp);
  await p.evaluate(() => { const g = __ragdol; g.sandbox.hero.cds.heroPunch = 0; g.heroVis.transformT = 0; g.heroSkillDown('heroPunch'); });
  await p.waitForTimeout(420);
  await shot('v13-hero-punch', 60);
  await p.waitForTimeout(700);
  const heroHit = await p.evaluate(() => { const e = __ragdol.sandbox.utChars.find((x) => x.id === window.__targetUt); return { hp: e.hp, alive: e.alive }; });
  check(heroHit.hp <= hpPreHero - 100 || !heroHit.alive, `🦸 히어로 강력 펀치가 언더테일 캐릭터 강타 (HP ${hpPreHero.toFixed(0)} → ${heroHit.hp.toFixed(0)})`);
  // 히어로 해제 후 KO (utDown 이벤트·코인·뷰 정리)
  const ko = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, e = sb.utChars.find((x) => x.id === window.__targetUt);
    g.setHeroMode(false);
    const coins0 = sb.save.coins; window.__evLog = [];
    sb.damageUtChar(e, 99999, { source: 'qa' });
    return { coins0, alive: e.alive };
  });
  await p.waitForTimeout(500);
  const ko2 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; return { coins: sb.save.coins, ev: (window.__evLog || []).join(','), views: g.utViews.size, uts: sb.utChars.length, toast: document.getElementById('hint').textContent }; });
  check(ko.alive === false && ko2.coins > ko.coins0 && /utDown/.test(ko2.ev), `💀 언더테일 캐릭터 KO → utDown · 코인 +${ko2.coins - ko.coins0} · "${ko2.toast}"`);
  await p.waitForFunction(() => __ragdol.sandbox.utChars.length === 11 && __ragdol.utViews.size === 11, null, { timeout: 25000 }).catch(() => {});
  const ko3 = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; return { uts: sb.utChars.length, views: g.utViews.size, count: document.getElementById('ut-count').textContent }; });
  check(ko3.uts === 11 && ko3.views === 11 && ko3.count === '11 / 24', `KO 후 잠시 뒤 제거 → 남은 캐릭터 11 · 뷰 ${ko3.views} · 카운터 "${ko3.count}"`);
}

// ══════════════════════════════════════════════════════════════
section('6. 전체 제거 버튼 · 리셋 · 스테이지 전환 정리');
{
  await p.click('#ut-clear');
  await waitFrames(6);
  const cleared = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; return { uts: sb.utChars.length, views: g.utViews.size, count: document.getElementById('ut-count').textContent, disabled: document.getElementById('ut-clear').disabled, hasBtns: document.querySelectorAll('#ut-grid .ut-summon.has').length, fxItems: g.utFx.items.length, toast: document.getElementById('hint').textContent }; });
  check(cleared.uts === 0 && cleared.views === 0 && cleared.count === '0 / 24' && cleared.disabled && cleared.hasBtns === 0, `🧹 전체 제거 클릭: 캐릭터 0 · 뷰 0 · 카운터 "${cleared.count}" · 버튼 비활성 "${cleared.toast}"`);
  // 다시 소환 → 🔄 리셋 버튼으로 정리
  await p.evaluate(() => { __ragdol.summonUtChar('sans'); __ragdol.summonUtChar('undyne'); });
  await waitFrames(6);
  const beforeReset = await p.evaluate(() => ({ uts: __ragdol.sandbox.utChars.length, views: __ragdol.utViews.size }));
  await p.click('#btn-reset');
  await waitFrames(8);
  const afterReset = await p.evaluate(() => ({ uts: __ragdol.sandbox.utChars.length, views: __ragdol.utViews.size, dummies: __ragdol.sandbox.dummies.length, stage: __ragdol.sandbox.stage.id }));
  check(beforeReset.uts === 2 && beforeReset.views === 2 && afterReset.uts === 0 && afterReset.views === 0 && afterReset.dummies === 0 && afterReset.stage === 'undertale', '🔄 리셋 버튼 → 소환 캐릭터 정리 · 언더테일 더미 0 유지');
  // 언더테일 → 공원 전환: 캐릭터 정리 · 패널 숨김 · 공원 더미 복귀
  await p.evaluate(() => { __ragdol.sandbox.save.stage = 'undertale'; __ragdol.summonUtChar('papyrus'); });
  await waitFrames(5);
  await p.click('#stage-btn'); await p.waitForTimeout(250);
  await p.click('#sheet .tabs button[data-tab="stages"]'); await p.waitForTimeout(250);
  await p.click('#sheet-body [data-act="stage"][data-id="park"]');
  await p.waitForFunction(() => __ragdol.sandbox.stage.id === 'park' && __ragdol.sandbox.dummies.length > 0, null, { timeout: 30000 });
  await waitFrames(8);
  const back = await p.evaluate(() => { const g = __ragdol, sb = g.sandbox; return { stage: sb.stage.id, uts: sb.utChars.length, views: g.utViews.size, dummies: sb.dummies.length, panelHidden: document.getElementById('ut-panel').classList.contains('hidden'), wanted: sb.wanted.enabled, fxItems: g.utFx.items.length, hud: document.getElementById('alive-val').textContent }; });
  check(back.stage === 'park' && back.uts === 0 && back.views === 0 && back.dummies === 82 && back.panelHidden === true && back.wanted === true && back.fxItems === 0, `↩️ 공원 복귀: 소환 캐릭터 0 · 뷰 0 · 더미 ${back.dummies} · 패널 숨김 · 지명수배 재활성 · HUD "${back.hud}"`);
  // 다시 언더테일 전환 → 소환 차단 확인 (다른 맵에서 소환 버튼 동작 없음)
  const parkSummon = await p.evaluate(() => __ragdol.summonUtChar('sans') === null && __ragdol.sandbox.utChars.length === 0);
  check(parkSummon, '🚫 공원에서는 summonUtChar 호출이 차단됨');
}

// ══════════════════════════════════════════════════════════════
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})${errs.length ? ' — ' + errs.slice(0, 3).join(' | ') : ''}`);
check(!(await p.evaluate(() => __ragdol.renderer.getContext().isContextLost())), 'WebGL 컨텍스트 정상');
console.log(`\n결과: ${pass} 통과 / ${fail} 실패  (${((Date.now() - T0) / 1000).toFixed(0)}s)`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
