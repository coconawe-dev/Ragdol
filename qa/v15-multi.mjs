// RAGDOL v15 멀티 QA — 👥 2클라이언트(?net=local BroadcastChannel)
//  ① 지명수배 병력(경찰·SWAT·군인·특수부대·특수미군)·헬기·보안요원·의사 스냅샷 동기화 · 게스트 공격→호스트 HP/KO 수렴
//  ② 언더테일 12종 캐릭터 소환(게스트 패널 클릭→호스트 실행)·전체 제거·평타/스킬 모션·피격/KO·보스 페이즈(ph) 외형/이름표 동기화
// 실행: bash qa/run.sh qa/v15-multi.mjs
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v15';
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const section = (t) => console.log('\n── ' + t + ` ── [${((Date.now() - T0) / 1000).toFixed(0)}s]`);

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1100, height: 760 } });
const errs = [];
const openPage = async (url) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); });
  await p.goto(url, { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
  return p;
};
const ev = (p, fn, arg) => p.evaluate(fn, arg);
const pump = (p, n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
const rend = async (p, on) => p.evaluate((on) => { const g = __ragdol; if (!g.__origRender) g.__origRender = g.renderer.render.bind(g.renderer); g.renderer.render = on ? g.__origRender : () => {}; }, on);
const shotR = async (p, name, ms = 350) => { await rend(p, true); await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 20000 }); } catch { /* ignore */ } await rend(p, false); };

const A = await openPage(URL_LOCAL);
await ev(A, () => { const g = __ragdol; g.renderScale = 0.55; g.resize(); });
const B = await openPage(URL_LOCAL);
await ev(B, () => { const g = __ragdol; g.renderScale = 0.55; g.resize(); });
await rend(A, false); await rend(B, false);
// 호스트 스냅샷은 실제 시간 220ms(SNAP_MS) 간격 — sleep + 양쪽 pump 로 주고받는다
const sync = async (rounds = 2) => { for (let i = 0; i < rounds; i++) { await sleep(260); await pump(A, 4); await pump(B, 4); await sleep(120); await pump(A, 4); await pump(B, 4); } };

// ══════════════════════════════════════════════════════════════
section('1. 👥 방 생성 · 입장 — 게스트 agentRemote/utRemote 모드');
{
  await ev(A, () => { if (__ragdol.sandbox.stage.id !== 'park') __ragdol.switchStage('park'); });
  await ev(B, () => { if (__ragdol.sandbox.stage.id !== 'park') __ragdol.switchStage('park'); });
  await sleep(500);
  await A.click('#btn-party'); await sleep(200); await A.click('#party-host');
  await A.waitForFunction(() => __ragdol.party.active, null, { timeout: 8000 });
  const code = await ev(A, () => __ragdol.party.roomCode);
  await B.click('#btn-party'); await sleep(200); await B.fill('#party-code-input', code); await B.click('#party-join');
  await B.waitForFunction(() => __ragdol.party.active, null, { timeout: 8000 });
  await sleep(200);
  await A.click('#party-close').catch(() => {}); await B.click('#party-close').catch(() => {});
  await sleep(250); await sync(1);
  const flags = await ev(B, () => { const sb = __ragdol.sandbox; return { host: __ragdol.party.isHost, guest: __ragdol.party.isGuest, dinoRemote: sb.dinoRemote, agentRemote: sb.agentRemote, utRemote: sb.utRemote }; });
  const hostFlags = await ev(A, () => { const sb = __ragdol.sandbox; return { dinoRemote: sb.dinoRemote, agentRemote: sb.agentRemote, utRemote: sb.utRemote }; });
  check(flags.guest && flags.dinoRemote && flags.agentRemote && flags.utRemote && !hostFlags.agentRemote && !hostFlags.utRemote,
    `👥 방 ${code} — 게스트 agentRemote/utRemote/dinoRemote=true · 호스트는 false(직접 시뮬레이션)`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🚨 지명수배 병력(경찰·SWAT·군인)·헬기·보안요원 스냅샷 동기화 · 게스트 공격/KO 수렴 · 철수');
{
  // 호스트: 지명수배 ★5 → 경찰 8 · SWAT 5 · 군인 6 · 보안요원 4 · 헬기 1대 출동
  await ev(A, () => {
    const g = __ragdol, sb = g.sandbox;
    sb.wanted.enabled = true; g.save.wantedEnabled = true; g.save.parkWantedEnabled = true;
    sb.player.x = 12; sb.player.z = -8;
    sb.wanted.score = 12; sb.wanted.star = 0; sb._refreshWanted();
    sb.drainEvents();
  });
  const hk = await ev(A, () => { const sb = __ragdol.sandbox; const k = {}; for (const a of sb.agents) k[a.kind] = (k[a.kind] || 0) + 1; return { k, helis: sb.helis.length, star: sb.wanted.star, n: sb.agents.length }; });
  check(hk.star === 5 && hk.k.police === 8 && hk.k.swat === 5 && hk.k.soldier === 6 && hk.k.security === 4 && hk.helis === 1,
    `🚨 호스트 지명수배 ★${hk.star} — 경찰 ${hk.k.police} · SWAT ${hk.k.swat} · 군인 ${hk.k.soldier} · 보안요원 ${hk.k.security} · 헬기 ${hk.helis}대 (총 ${hk.n}명)`);
  await sync(3);
  const gs = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox; const k = {}; let views = 0, same = 0;
    for (const a of sb.agents) { k[a.kind] = (k[a.kind] || 0) + 1; if (g.dummyViews.has(a.id)) views++; }
    return { k, helis: sb.helis.length, heliViews: g.heliViews.size, star: sb.wanted.star, score: sb.wanted.score, culprit: sb.wanted.culprit.kind, enabled: sb.wanted.enabled, n: sb.agents.length, views, netAll: sb.agents.every((a) => a._netAgent === true), wrapHidden: document.getElementById('wanted-wrap').classList.contains('hidden'), stars: document.getElementById('wanted-stars').textContent };
  });
  const idsSame = await ev(B, () => {
    const gb = __ragdol.sandbox;
    return gb.agents.map((a) => a.id + ':' + a.kind + ':' + a.skinId).sort().join(',');
  });
  const hostIds = await ev(A, () => __ragdol.sandbox.agents.map((a) => a.id + ':' + a.kind + ':' + a.skinId).sort().join(','));
  check(gs.n === hk.n && gs.k.police === 8 && gs.k.swat === 5 && gs.k.soldier === 6 && gs.k.security === 4 && gs.netAll && gs.views === gs.n && idsSame === hostIds,
    `👮 게스트 화면 NPC ${gs.n}명 — 경찰 ${gs.k.police} · SWAT ${gs.k.swat} · 군인 ${gs.k.soldier} · 보안요원 ${gs.k.security} · 3D 뷰 ${gs.views}개 · 호스트와 같은 id·종류·스킨(${gs.k.police > 0})`);
  check(gs.helis === 1 && gs.heliViews === 1 && gs.star === 5 && gs.score === 12 && gs.culprit === 'player' && gs.enabled === true && gs.wrapHidden === false && gs.stars === '★★★★★☆☆☆☆☆',
    `🚁 게스트 헬기 ${gs.helis}대(뷰 ${gs.heliViews}) · 지명수배 ★${gs.star}(${gs.stars}) · 점수 ${gs.score} · 범인 ${gs.culprit} · HUD 표시`);

  // 게스트 화면 캡처 — 가까운 경찰 1명 옆으로 시점을 옮겨 확인
  const tgtInfo = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox;
    const t = sb.agents.find((a) => a.kind === 'police' && a.alive);
    const pl = sb.player; pl.x = t.ai.x + 4.2; pl.z = t.ai.z + 1.2; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(t.ai.x, 1.25, t.ai.z); g.cam.yaw = Math.atan2(-(t.ai.x - pl.x), -(t.ai.z - pl.z)); g.cam.pitch = 0.1; g.cam.zoomMul = 0.7;
    return { id: t.id, hp: t.hp, x: +t.ai.x.toFixed(1), z: +t.ai.z.toFixed(1) };
  });
  await shotR(B, 'v15-multi-police-guest', 450);

  // 게스트 공격(act hitscan → 호스트에서 동일 사격) → 호스트 경찰 HP 감소 → 스냅샷으로 게스트 HP 수렴
  const hostPre = await ev(A, (id) => {
    const g = __ragdol, sb = g.sandbox;
    window.__agHits = [];
    if (!sb.__ahWrapped) { sb.__ahWrapped = true; const oa = sb.applyHit.bind(sb); sb.applyHit = function (dm, hit) { if (dm && (dm._netAgent || dm.kind !== 'civilian')) window.__agHits.push(dm.id + ':' + dm.kind + ':' + Math.round(hit.damage || 0) + ':' + (hit.source || '')); return oa(dm, hit); }; }
    const t = sb.agents.find((a) => a.id === id); const c = t.rd.center();
    return { hp: t.hp, cx: +c.x.toFixed(1), cz: +c.z.toFixed(1), alive: t.alive };
  }, tgtInfo.id);
  // 게스트가 조준하는 동안 호스트 경찰이 움직이지 않게 잠시 AI 를 멈춰 두고(위치 미러 일치) 사격 → 끝나면 복원
  await ev(A, (id) => { const sb = __ragdol.sandbox; const t = sb.agents.find((a) => a.id === id); window.__tgtUD = t.unitDef; t.unitDef = null; }, tgtInfo.id);
  await sync(1); await pump(B, 30);
  const atk = await ev(B, (id) => {
    const g = __ragdol, sb = g.sandbox; const t = sb.agents.find((a) => a.id === id); const c = t.rd.center();
    const ox = c.x - 5, oy = c.y, oz = c.z; const dx = 1, dy = 0, dz = 0;
    g._netAct({ k: 'hitscan', tool: 'ar', ox, oy, oz, dx, dy, dz, spread: 0 });
    return { hpBefore: t.hp, ox: +ox.toFixed(1), oy: +oy.toFixed(1), oz: +oz.toFixed(1), gx: +c.x.toFixed(1), gz: +c.z.toFixed(1) };
  }, tgtInfo.id);
  await sleep(150); await pump(A, 4); await sync(2);
  const afterAtk = await ev(A, (id) => { const t = __ragdol.sandbox.agents.find((a) => a.id === id); if (t && window.__tgtUD) t.unitDef = window.__tgtUD; return t ? { hp: t.hp, alive: t.alive, hits: (window.__agHits || []).slice(0, 5) } : null; }, tgtInfo.id);
  const gAfterAtk = await ev(B, (id) => { const t = __ragdol.sandbox.agents.find((a) => a.id === id); return t ? { hp: t.hp, alive: t.alive } : null; }, tgtInfo.id);
  check(afterAtk && afterAtk.hp < atk.hpBefore && Math.abs(gAfterAtk.hp - afterAtk.hp) <= 1,
    `🔫 게스트 총격(act hitscan) → 호스트 경찰 HP ${atk.hpBefore} → ${afterAtk?.hp} (hostPre ${hostPre.hp} · guest origin ${atk.ox},${atk.oy},${atk.oz} → target host ${hostPre.cx},${hostPre.cz} / guest ${atk.gx},${atk.gz} · hits ${JSON.stringify(afterAtk?.hits)}) · 게스트 경찰 HP ${gAfterAtk?.hp} 수렴`);

  // 호스트가 경찰 KO → 게스트도 쓰러짐(코인 중복 없음: 게스트 coins 변화 없음)
  const coinsBefore = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox;
    window.__coinLog = [];
    if (!sb.__gcWrapped) { sb.__gcWrapped = true; const o = sb._gainCoins.bind(sb); sb._gainCoins = function (a, x, y, z) { window.__coinLog.push(a + ' @ ' + ((new Error().stack || '').split('\n').slice(1, 4).join(' | ').replace(/\s+/g, ' ').slice(0, 300))); return o(a, x, y, z); }; }
    return sb.save.coins;
  });
  await ev(A, (id) => {
    const sb = __ragdol.sandbox; const t = sb.agents.find((a) => a.id === id); const c = t.rd.center();
    sb.applyHit(t, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 1, y: 0, z: 0 }, damage: 99999, impulse: 4, up: 0, radius: 0.4, source: 'qa', noCrit: true });
    sb.drainEvents();
  }, tgtInfo.id);
  await sync(2);
  await pump(B, 20);
  const koB = await ev(B, (id) => { const g = __ragdol, t = g.sandbox.agents.find((a) => a.id === id); return t ? { alive: t.alive, hp: t.hp, coins: g.sandbox.save.coins, view: g.dummyViews.has(id), log: (window.__coinLog || []).slice(0, 4) } : null; }, tgtInfo.id);
  check(koB && koB.alive === false && koB.hp === 0 && koB.view === true && koB.coins === coinsBefore,
    `💀 호스트 경찰 KO → 게스트도 쓰러짐(alive ${koB?.alive} · HP ${koB?.hp}) · 게스트 코인 ${coinsBefore}→${koB?.coins} (중복 보상 없음) · coinLog ${JSON.stringify(koB?.log)}`);

  // 호스트가 의사 소환(_notifyHurt) → 게스트에도 같은 id·모습의 의사
  const docH = await ev(A, () => {
    const sb = __ragdol.sandbox; const dm = sb.dummies.find((d) => d.kind === 'civilian' && d.alive);
    dm.hp = 30; sb._docCd = 0; sb._notifyHurt(dm); sb.drainEvents();
    const doc = sb.agents.find((a) => a.kind === 'doctor'); return doc ? { id: doc.id, x: +doc.ai.x.toFixed(1), z: +doc.ai.z.toFixed(1) } : null;
  });
  await sync(2);
  const docG = await ev(B, () => { const g = __ragdol, d = g.sandbox.agents.find((a) => a.kind === 'doctor'); return d ? { id: d.id, skin: d.skinId, view: g.dummyViews.has(d.id), x: +d.ai.x.toFixed(1), z: +d.ai.z.toFixed(1) } : null; });
  check(docH && docG && docG.id === docH.id && docG.skin === 'doctor' && docG.view === true && Math.abs(docG.x - docH.x) < 5 && Math.abs(docG.z - docH.z) < 5,
    `👨‍⚕️ 호스트 의사 소환(id ${docH?.id}) → 게스트에도 의사(id ${docG?.id}) 3D 뷰 표시 (${docG?.x}, ${docG?.z})`);

  // 지명수배 해제 → 호스트·게스트 모두 병력·헬기 철수 (보안요원 4명은 유지)
  await ev(A, () =>  { const sb = __ragdol.sandbox; sb.wanted.score = 0; sb._refreshWanted(); sb.drainEvents(); });
  await sync(3);
  const cleared = await ev(B, () => { const g = __ragdol, sb = g.sandbox; const k = {}, ka = {}; for (const a of sb.agents) { k[a.kind] = (k[a.kind] || 0) + 1; if (a.alive) ka[a.kind] = (ka[a.kind] || 0) + 1; } return { star: sb.wanted.star, helis: sb.helis.length, heliViews: g.heliViews.size, k, ka, wrapHidden: document.getElementById('wanted-wrap').classList.contains('hidden') }; });
  const clearedH = await ev(A, () => { const sb = __ragdol.sandbox; const ka = {}; for (const a of sb.agents) if (a.alive) ka[a.kind] = (ka[a.kind] || 0) + 1; return { star: sb.wanted.star, score: sb.wanted.score, helis: sb.helis.length, ka }; });
  check(cleared.star === 0 && cleared.helis === 0 && cleared.heliViews === 0 && !cleared.ka.police && !cleared.ka.swat && !cleared.ka.soldier && cleared.ka.security === 4 && cleared.wrapHidden === true && !clearedH.ka.police && clearedH.helis === 0,
    `🚓 지명수배 해제 → 게스트 살아 있는 경찰·SWAT·군인 0 · 헬기 0(뷰 0) · 보안요원 ${cleared.ka.security}명 유지 · HUD 별 숨김 (남은 시체 포함 ${JSON.stringify(cleared.k)} · 호스트 생존 ${JSON.stringify(clearedH.ka)})`);
  await ev(A, () => { const g = __ragdol, sb = g.sandbox; sb.wanted.enabled = true; sb.wanted.score = 0; sb._refreshWanted(); sb.drainEvents(); });
}

// ══════════════════════════════════════════════════════════════
section('3. 💛 언더테일 캐릭터 — 게스트 소환/전체 제거 → 호스트 실행 · 평타/스킬 · 피격/KO · 보스 페이즈(ph) 외형·이름표 동기화');
{
  // 호스트가 언더테일 맵으로 전환 → 게스트도 따라옴
  await ev(A, () => { __ragdol.switchStage('undertale'); });
  await sleep(700); await pump(A, 3); await pump(B, 3); await sync(2);
  const stg = await ev(B, () => ({ stage: __ragdol.sandbox.stage.id, utStage: !!__ragdol.sandbox.stage.utStage, utRemote: __ragdol.sandbox.utRemote, panelHidden: document.getElementById('ut-panel').classList.contains('hidden') }));
  check(stg.stage === 'undertale' && stg.utStage && stg.utRemote && stg.panelHidden === false,
    `🗺️ 방장이 언더테일 맵으로 이동 → 게스트도 언더테일 · utRemote ${stg.utRemote} · 소환 패널 표시`);

  // 게스트 소환 패널에서 '샌즈' 클릭 → 호스트에 utSummon 전달 → 호스트가 소환 → 스냅샷으로 양쪽 표시
  await B.click('#ut-panel .ut-summon[data-ut="sans"]');
  await sleep(250); await pump(A, 4); await sync(3); await pump(B, 30);
  const s1 = await ev(A, () => { const g = __ragdol, sb = g.sandbox; const e = sb.utChars[0]; return e ? { n: sb.utChars.length, id: e.id, charId: e.charId, x: +e.x.toFixed(1), z: +e.z.toFixed(1), ph: e.phase, name: e.name, hp: e.hp, maxHp: e.maxHp, summonFx: g.utFx.stats.summons } : { n: 0 }; });
  const s1g = await ev(B, () => { const g = __ragdol, sb = g.sandbox; const e = sb.utChars[0]; const v = e ? g.utViews.get(e.id) : null; return e ? { n: sb.utChars.length, id: e.id, charId: e.charId, x: +e.x.toFixed(1), z: +e.z.toFixed(1), net: e._net === true, view: !!v, label: v ? v.nameSprite?.userData?.nameplate?.text : '', hp: e.hp, maxHp: e.maxHp } : { n: 0 }; });
  check(s1.n === 1 && s1.charId === 'sans' && s1g.n === 1 && s1g.charId === 'sans' && s1g.id === s1.id && Math.abs(s1g.x - s1.x) < 1.5 && Math.abs(s1g.z - s1.z) < 1.5 && s1g.net && s1g.view && s1g.label === '샌즈' && s1g.hp === s1.hp,
    `💛 게스트가 패널에서 샌즈 소환 → 호스트가 실제 소환(id ${s1.id} @ ${s1.x}, ${s1.z}) → 게스트 화면에도 샌즈(id ${s1g.id} @ ${s1g.x}, ${s1g.z} · net ${s1g.net} · view ${s1g.view}) 3D 뷰·이름표 '${s1g.label}' · HP ${s1g.hp}/${s1g.maxHp} · 호스트 소환 이펙트 ${s1.summonFx}회`);

  // 호스트가 가스터를 샌즈 가까이 소환(패널 버튼) → 게스트에도 표시
  await A.click('#ut-panel .ut-summon[data-ut="gaster"]');
  await sleep(150); await pump(A, 4);
  await ev(A, () => { const sb = __ragdol.sandbox; const san = sb.utChars.find((e) => e.charId === 'sans'); const gas = sb.utChars.find((e) => e.charId === 'gaster'); if (san && gas) { gas.x = san.x + 6; gas.z = san.z; } });
  await sync(3);
  const g1 = await ev(B, () => { const g = __ragdol, sb = g.sandbox; const gas = sb.utChars.find((e) => e.charId === 'gaster'); const v = gas ? g.utViews.get(gas.id) : null; return gas ? { id: gas.id, view: !!v, label: v?.nameSprite?.userData?.nameplate?.text, dist: +Math.hypot(gas.x - sb.utChars.find((e) => e.charId === 'sans').x, gas.z - sb.utChars.find((e) => e.charId === 'sans').z).toFixed(1) } : null; });
  check(g1 && g1.view && g1.label === '가스터' && g1.dist <= 8,
    `🕳️ 호스트가 가스터 소환(샌즈 옆 ${g1?.dist}m) → 게스트 화면에도 가스터 3D 뷰·이름표 '${g1?.label}'`);

  // 샌즈 1→2페이즈 (호스트에서 50% 성공 roll 주입) → 게스트 화면 이름표 '샌즈 (2페이즈)'·붉은 베임·안광·HP 재충전
  const p2 = await ev(A, () => {
    const sb = __ragdol.sandbox; const san = sb.utChars.find((e) => e.charId === 'sans'); san.hp = 5;
    sb.damageUtChar(san, 500, { source: 'qa', phaseRoll: 0.1 }); sb.drainEvents();
    return { alive: san.alive, ph: san.phase, name: san.name, hp: san.hp, maxHp: san.maxHp };
  });
  await sync(2); await pump(B, 10);
  const p2g = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox; const san = sb.utChars.find((e) => e.charId === 'sans'); const v = g.utViews.get(san.id);
    const hex = (m) => (m && m.color ? '#' + m.color.getHexString() : '');
    return { ph: san.phase, name: san.name, hp: san.hp, maxHp: san.maxHp, label: v?.nameSprite?.userData?.nameplate?.text, metaPh: v?.meta?.phase, slash: !!v?.parts?.slash?.visible, eyeGlow: hex(v?.parts?.eyeGlow?.material), eyeHalo: hex(v?.parts?.eyeHalo?.material), haloScale: v?.parts?.eyeHalo?.scale?.x };
  });
  check(p2.alive && p2.ph === 2 && p2g.ph === 2 && p2g.name === '샌즈 (2페이즈)' && p2g.label === '샌즈 (2페이즈)' && p2g.metaPh === 2 && p2g.hp === p2.hp && p2g.maxHp === p2.maxHp && p2g.slash === true && p2g.eyeGlow === '#ffd23a',
    `💀 샌즈 1→2페이즈 — 게스트 이름표 '${p2g.label}' · HP ${p2g.hp}/${p2g.maxHp} · 가슴 붉은 베임 표시 · 노란 눈 안광(${p2g.eyeGlow}) · 오라 확대(${p2g.haloScale})`);
  await shotR(B, 'v15-multi-sans-phase2-guest', 450);

  // 샌즈 2→3페이즈 (근처 가스터 생존 → 확정) → 게스트 이름표 '샌즈 (3페이즈)' · 보라/청록 오라·베임
  const p3 = await ev(A, () => {
    const sb = __ragdol.sandbox; const san = sb.utChars.find((e) => e.charId === 'sans'); san.awakenT = 0; san.hp = 5;
    sb.damageUtChar(san, 500, { source: 'qa' }); sb.drainEvents();
    return { alive: san.alive, ph: san.phase, name: san.name, hp: san.hp, maxHp: san.maxHp, gasterId: san.gasterLinkId };
  });
  await sync(2); await pump(B, 10);
  const p3g = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox; const san = sb.utChars.find((e) => e.charId === 'sans'); const v = g.utViews.get(san.id); const gas = sb.utChars.find((e) => e.charId === 'gaster');
    const hex = (m) => (m && m.color ? '#' + m.color.getHexString() : '');
    return { ph: san.phase, name: san.name, hp: san.hp, maxHp: san.maxHp, label: v?.nameSprite?.userData?.nameplate?.text, metaPh: v?.meta?.phase, slash: !!v?.parts?.slash?.visible, aura: !!v?.parts?.phaseAura?.visible, aura2: !!v?.parts?.phaseAura2?.visible, eyeGlow: hex(v?.parts?.eyeGlow?.material), linkId: san.gasterLinkId, gasterId: gas?.id, fx: g.utFx.stats.events };
  });
  check(p3.alive && p3.ph === 3 && p3g.ph === 3 && p3g.name === '샌즈 (3페이즈)' && p3g.label === '샌즈 (3페이즈)' && p3g.metaPh === 3 && p3g.hp === p3.hp && p3g.maxHp === p3.maxHp && p3g.slash && p3g.aura && p3g.aura2 && p3g.eyeGlow === '#5fe8ff' && p3g.linkId === p3g.gasterId,
    `💀💜 샌즈 2→3페이즈 — 게스트 이름표 '${p3g.label}' · HP ${p3g.hp}/${p3g.maxHp} · 보라/청록 오라 2겹 · 청록 눈 안광(${p3g.eyeGlow}) · 가스터 연결 id ${p3g.linkId} (각성 이펙트 누적 ${p3g.fx})`);
  await shotR(B, 'v15-multi-sans-phase3-guest', 450);

  // 호스트: 전체 제거 → 게스트도 목록·뷰 비움
  await ev(A, () => { __ragdol.clearUtChars(); });
  await sync(2); await pump(B, 6);
  const clr = await ev(B, () => ({ n: __ragdol.sandbox.utChars.length, views: __ragdol.utViews.size }));
  check(clr.n === 0 && clr.views === 0, `🧹 호스트 전체 제거 → 게스트 캐릭터 ${clr.n}명 · 뷰 ${clr.views}개`);

  // 언다인 불사의 언다인 (1대1: 살아 있는 언더테일 캐릭터가 언다인 혼자) → 게스트 이름표·오라·갑옷 발광
  await A.click('#ut-panel .ut-summon[data-ut="undyne"]');
  await sleep(150); await pump(A, 4); await sync(2);
  const und = await ev(A, () => {
    const sb = __ragdol.sandbox; const u = sb.utChars.find((e) => e.charId === 'undyne'); u.hp = 5; sb.damageUtChar(u, 500, { source: 'qa' }); sb.drainEvents();
    return { alive: u.alive, ph: u.phase, name: u.name, hp: u.hp, maxHp: u.maxHp };
  });
  await sync(2); await pump(B, 10);
  const undG = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox; const u = sb.utChars.find((e) => e.charId === 'undyne'); const v = u ? g.utViews.get(u.id) : null;
    const hex = (m) => (m && m.color ? '#' + m.color.getHexString() : '');
    return u ? { ph: u.phase, name: u.name, hp: u.hp, maxHp: u.maxHp, label: v?.nameSprite?.userData?.nameplate?.text, metaPh: v?.meta?.phase, aura: !!v?.parts?.undyingAura?.visible, glow: !!v?.parts?.undyingGlow?.visible, armor: hex(v?.parts?.armorMat), eyeR: hex(v?.parts?.eyeR?.material) } : null;
  });
  check(und.alive && und.ph === 2 && undG && undG.ph === 2 && undG.name === '불사의 언다인' && undG.label === '불사의 언다인' && undG.metaPh === 2 && undG.hp === und.hp && undG.maxHp === und.maxHp && undG.aura && undG.glow && undG.armor === '#d6fff2' && undG.eyeR === '#7fffe0',
    `🐟 불사의 언다인(1대1) — 게스트 이름표 '${undG?.label}' · HP ${undG?.hp}/${undG?.maxHp} · 민트 결의 오라·발광 껍질 · 갑옷 ${undG?.armor} · 창/눈 발광 ${undG?.eyeR}`);
  await shotR(B, 'v15-multi-undyne-undying-guest', 450);

  // 파피루스를 추가해 1대1이 아닌 상태에서 언다인이 죽으면 그대로 사망 (게스트도 dead)
  await A.click('#ut-panel .ut-summon[data-ut="papyrus"]');
  await sleep(150); await pump(A, 4);
  await ev(A, () => { const sb = __ragdol.sandbox; const u = sb.utChars.find((e) => e.charId === 'undyne'); const p = sb.utChars.find((e) => e.charId === 'papyrus'); if (u && p) { p.x = u.x + 4; p.z = u.z; p.alive = true; p.hp = p.maxHp; } });
  await sync(2);
  const und2 = await ev(A, () => { const sb = __ragdol.sandbox; const u = sb.utChars.find((e) => e.charId === 'undyne'); u.awakenT = 0; u.hp = 5; sb.damageUtChar(u, 500, { source: 'qa' }); sb.drainEvents(); return { alive: u.alive, phase: u.phase }; });
  await sync(2); await pump(B, 6);
  const und2G = await ev(B, () => { const u = __ragdol.sandbox.utChars.find((e) => e.charId === 'undyne'); return u ? { alive: u.alive, hp: u.hp, state: u.state, name: u.name } : null; });
  check(und2.alive === false && und2.phase === 2 && und2G && und2G.alive === false && und2G.hp === 0,
    `🐟 불사의 언다인이 이미 각성한 뒤 파피루스와 함께(1대1 아님) HP 0 → 재각성 없이 사망 · 게스트도 dead (host ${JSON.stringify(und2)} · guest ${JSON.stringify(und2G)})`);

  // 평타/스킬 모션·이펙트 동기화 — 호스트 파피루스가 샌즈? 없으니 파피루스 vs (근처) 언다인 시체 → 플레이어 대상 평타
  //   호스트에서 파피루스 평타가 발동하도록 atkCd=0·cd=99 → 게스트 utFx.stats.basics.papyrus 도 증가
  const pb0 = await ev(A, () => { const g = __ragdol, sb = g.sandbox; const p = sb.utChars.find((e) => e.charId === 'papyrus'); p.cd = 99; p.atkCd = 0; p.x = sb.player.x + 2.5; p.z = sb.player.z; return { a: g.utFx.stats.basics.papyrus || 0, b: 0 }; });
  const gb0 = await ev(B, () => ({ a: __ragdol.utFx.stats.basics.papyrus || 0, sk: __ragdol.utFx.stats.skills.papyrus || 0 }));
  // 호스트 파피루스가 평타를 쓰는 동안(0.55초) 실제 시간 간격으로 스냅샷이 나가도록 잘게 진행
  for (let i = 0; i < 12; i++) {
    await ev(A, (i) => { const sb = __ragdol.sandbox; const p = sb.utChars.find((e) => e.charId === 'papyrus'); if (p) { p.cd = 99; if (i === 0) p.atkCd = 0; p.x = sb.player.x + 2.5; p.z = sb.player.z; } }, i);
    await pump(A, 3); await sleep(95); await pump(B, 4);
  }
  const pb1 = await ev(A, () => ({ host: __ragdol.utFx.stats.basics.papyrus || 0, hostSk: __ragdol.utFx.stats.skills.papyrus || 0 }));
  const gb1 = await ev(B, () => ({ guest: __ragdol.utFx.stats.basics.papyrus || 0, guestSk: __ragdol.utFx.stats.skills.papyrus || 0 }));
  check(pb1.host > pb0.a && gb1.guest > gb0.a,
    `💥 평타 모션·이펙트 동기화 — 호스트 파피루스 평타 ${pb1.host}회(이펙트 ${pb0.a}→${pb1.host}) → 게스트 화면도 평타 이펙트 ${gb0.a}→${gb1.guest}회`);

  // 게스트 공격(act hitscan) → 호스트 파피루스 HP 감소 → 스냅샷으로 게스트 HP 수렴
  const papAtk = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox; const p = sb.utChars.find((e) => e.charId === 'papyrus'); if (!p || !p.alive) return null;
    const ox = p.x, oy = 1.2, oz = p.z + 5, dx = 0, dy = 0, dz = -1;
    g._netAct({ k: 'hitscan', tool: 'ar', ox, oy, oz, dx, dy, dz, spread: 0 });
    return { hpBefore: p.hp, id: p.id };
  });
  await sleep(120); await pump(A, 4); await sync(2);
  const papH = await ev(A, (id) => { const p = __ragdol.sandbox.utChars.find((e) => e.id === id); return p ? { hp: p.hp, alive: p.alive } : null; }, papAtk?.id);
  const papG = await ev(B, (id) => { const p = __ragdol.sandbox.utChars.find((e) => e.id === id); return p ? { hp: p.hp, alive: p.alive } : null; }, papAtk?.id);
  check(papAtk && papH && papH.hp < papAtk.hpBefore && papG && Math.abs(papG.hp - papH.hp) <= 1,
    `🔫 게스트 공격 → 호스트 파피루스 HP ${papAtk?.hpBefore} → ${papH?.hp} · 게스트 파피루스 HP ${papG?.hp} 수렴`);

  // 호스트에서 파피루스 KO → 게스트도 dead (파피루스는 변신 없음)
  await ev(A, (id) => { const sb = __ragdol.sandbox; const p = sb.utChars.find((e) => e.id === id); if (p) { p.awakenT = 0; sb.damageUtChar(p, 99999, { source: 'qa', noRevive: true }); sb.drainEvents(); } }, papAtk?.id);
  await sync(2); await pump(B, 8);
  const papDeadG = await ev(B, (id) => { const g = __ragdol, p = g.sandbox.utChars.find((e) => e.id === id); const v = p ? g.utViews.get(p.id) : null; return p ? { hp: p.hp, state: p.state, alive: p.alive, deadK: v ? v.deadK : -1 } : null; }, papAtk?.id);
  check(papDeadG && papDeadG.alive === false && papDeadG.hp === 0 && papDeadG.state === 'dead' && papDeadG.deadK > 0.5,
    `💀 호스트 파피루스 KO → 게스트도 dead(HP 0 · 사망 연출 ${papDeadG?.deadK?.toFixed(2)})`);

  // 게스트가 '전체 제거' 버튼 클릭 → 호스트에 utClear 전달 → 호스트·게스트 모두 비움
  await B.click('#ut-panel #ut-clear');
  await sleep(200); await pump(A, 4); await sync(2); await pump(B, 6);
  const clr2 = await ev(A, () => ({ host: __ragdol.sandbox.utChars.length, hostViews: __ragdol.utViews.size }));
  const clr2g = await ev(B, () => ({ guest: __ragdol.sandbox.utChars.length, guestViews: __ragdol.utViews.size }));
  check(clr2.host === 0 && clr2.hostViews === 0 && clr2g.guest === 0 && clr2g.guestViews === 0,
    `🧹 게스트가 '전체 제거' 클릭 → 호스트 ${clr2.host}명(뷰 ${clr2.hostViews}) · 게스트 ${clr2g.guest}명(뷰 ${clr2g.guestViews})`);
}

section('4. 정리 — 콘솔/페이지 오류 0건');
check(errs.length === 0, `✅ 콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
