// RAGDOL v12 QA — 🐊 사르코수쿠스 · 🐍 티타노보아(외형·우리·문 열기·스킬 모션·포식 모션) +
//                  💊 히어로 알약 변신 · 전용 모션 6종(강력 펀치·공중 콤보·날기·눈 레이저·연속 펀치·진심 펀치) ·
//                  망토/오라 · 진심 펀치 건물 파괴와 리셋 복구 · 콘솔 오류 0
// 실행: bash qa/run.sh qa/v12.mjs   (URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v12';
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
const shot = async (name, ms = 250) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } };
const lookFrom = (px, pz, tx, tz, zoom = 2.2, pitch = 0.16) => p.evaluate(([px, pz, tx, tz, zoom, pitch]) => {
  const g = __ragdol, pl = g.sandbox.player; pl.x = px; pl.z = pz; pl.y = 0; pl.vx = 0; pl.vz = 0;
  g.cam.target.set(px, 1.42, pz); g.cam.yaw = Math.atan2(-(tx - px), -(tz - pz)); g.cam.pitch = pitch; g.cam.zoomMul = zoom;
}, [px, pz, tx, tz, zoom, pitch]);

await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
await p.waitForTimeout(400);
// QA 안정화: 공원 경찰·군인 출동 OFF (별 상승으로 경찰·의사가 끼어들어 공룡 테스트를 방해하지 않게)
await p.evaluate(() => { const g = __ragdol; g.save.parkWantedEnabled = false; g.sandbox.wanted.enabled = false; g.sandbox.wanted.score = 0; g.sandbox.wanted.star = 0; });

// ══════════════════════════════════════════════════════════════
section('1. 🐊🐍 공원 로드 — 우리 12개 · 사르코수쿠스/티타노보아 전용 모델 · 이름표 · 체력바');
{
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, L = sb.layout;
    const croc = sb.dinos.find((d) => d.speciesId === 'sarcosuchus'), boa = sb.dinos.find((d) => d.speciesId === 'titanoboa');
    const vc = g.dinoViews.find((v) => v.meta && v.meta.kind === 'croc'), vb = g.dinoViews.find((v) => v.meta && v.meta.kind === 'boa');
    const plate = (v) => v && v.nameSprite && v.nameSprite.userData && v.nameSprite.userData.nameplate ? v.nameSprite.userData.nameplate.text : '';
    return {
      stage: sb.stage.id, pens: L.pens.length, gates: L.gates.length, dinos: sb.dinos.length, views: g.dinoViews.length,
      p10: { sp: L.pens[10].speciesId, west: L.pens[10].west, x0: L.pens[10].x0, x1: L.pens[10].x1, z0: L.pens[10].z0, z1: L.pens[10].z1 },
      p11: { sp: L.pens[11].speciesId, west: L.pens[11].west, x0: L.pens[11].x0, x1: L.pens[11].x1, z0: L.pens[11].z0, z1: L.pens[11].z1 },
      g10: { sp: L.gates[10].speciesId, locked: L.gates[10].locked, x: L.gates[10].x, z: L.gates[10].z }, g11: { sp: L.gates[11].speciesId, locked: L.gates[11].locked },
      croc: croc ? { hp: croc.hp, maxHp: croc.maxHp, x: +croc.x.toFixed(1), z: +croc.z.toFixed(1), state: croc.state, penIdx: croc.penIdx, skill: croc.sp.skill.id, skillName: croc.sp.skill.name, cd: croc.sp.skill.cd, img: croc.sp.skill.impulse } : null,
      boa: boa ? { hp: boa.hp, maxHp: boa.maxHp, x: +boa.x.toFixed(1), z: +boa.z.toFixed(1), state: boa.state, penIdx: boa.penIdx, skill: boa.sp.skill.id, skillName: boa.sp.skill.name, cd: boa.sp.skill.cd, img: boa.sp.skill.impulse } : null,
      vc: vc ? { meta: vc.meta, plate: plate(vc), nameVisible: !!(vc.nameSprite && vc.nameSprite.visible), hpBar: !!(vc.hpSprite && vc.hpSprite.visible && vc.hpCanvas) } : null,
      vb: vb ? { meta: vb.meta, plate: plate(vb), nameVisible: !!(vb.nameSprite && vb.nameSprite.visible), hpBar: !!(vb.hpSprite && vb.hpSprite.visible && vb.hpCanvas) } : null,
    };
  });
  check(st.stage === 'park' && st.pens === 12 && st.gates === 12 && st.dinos === 15 && st.views === 15, `공원 · 우리 ${st.pens}개 · 게이트 ${st.gates}개 · 공룡·포식자 ${st.dinos}마리 (뷰 ${st.views})`);
  check(st.p10.sp === 'sarcosuchus' && st.p10.west === true && st.p11.sp === 'titanoboa' && st.p11.west === false && st.g10.sp === 'sarcosuchus' && st.g11.sp === 'titanoboa' && st.g10.locked === false && st.g11.locked === false,
    `새 우리 2개: pen10 사르코수쿠스(서쪽 열 ${st.p10.x0}..${st.p10.x1} · z ${st.p10.z0}..${st.p10.z1}) · pen11 티타노보아(동쪽 열 ${st.p11.x0}..${st.p11.x1}) · 문 열기 가능`);
  check(!!st.croc && st.croc.maxHp === 1850 && st.croc.state === 'pen' && st.croc.penIdx === 10 && st.croc.skill === 'deathRoll' && st.croc.skillName === '데스 롤' && st.croc.img >= 70,
    `🐊 사르코수쿠스 HP ${st.croc?.hp}/${st.croc?.maxHp} · 우리 안(pen10 ${st.croc?.x}, ${st.croc?.z}) · 스킬 "${st.croc?.skillName}" (쿨 ${st.croc?.cd}s · 임펄스 ${st.croc?.img})`);
  check(!!st.boa && st.boa.maxHp === 1750 && st.boa.state === 'pen' && st.boa.penIdx === 11 && st.boa.skill === 'constrictFling' && st.boa.skillName === '휘감아 날리기' && st.boa.img >= 70,
    `🐍 티타노보아 HP ${st.boa?.hp}/${st.boa?.maxHp} · 우리 안(pen11 ${st.boa?.x}, ${st.boa?.z}) · 스킬 "${st.boa?.skillName}" (쿨 ${st.boa?.cd}s · 임펄스 ${st.boa?.img})`);
  check(!!st.vc && st.vc.meta.isCroc && st.vc.meta.legs === 4 && st.vc.meta.tailJoints === 8 && st.vc.meta.bulb === true && st.vc.meta.osteoderms >= 20 && st.vc.plate === '사르코수쿠스' && st.vc.nameVisible && st.vc.hpBar,
    `🐊 CrocView 전용 모델 — 다리 ${st.vc?.meta.legs} · 꼬리 ${st.vc?.meta.tailJoints}관절 · 등 골판 ${st.vc?.meta.osteoderms}개 · 코끝 혹 · 길이 ≈${st.vc?.meta.approxLength}m · 이름표 "${st.vc?.plate}" · 체력바`);
  check(!!st.vb && st.vb.meta.isBoa && st.vb.meta.segments === 28 && st.vb.meta.hasTongue && st.vb.meta.triangularHead && st.vb.meta.diamondSkin && st.vb.plate === '티타노보아' && st.vb.nameVisible && st.vb.hpBar,
    `🐍 BoaView 전용 모델 — ${st.vb?.meta.segments}세그먼트(v15 길이 2배) · 삼각 머리 · 붉은 혀 · 다이아몬드 무늬 · 길이 ≈${st.vb?.meta.approxLength}m · 이름표 "${st.vb?.plate}" · 체력바`);
}

// ══════════════════════════════════════════════════════════════
section('2. 외형 캡처(자체 확인용) · 배회 모션 — 꼬리 S자 · 슬리더 물결 · 혀 날름');
{
  // 사르코수쿠스 우리 — 남쪽 밖에서 우리 안을 바라봄
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'sarcosuchus');
    const pl = sb.player; pl.x = d.x + 1.5; pl.z = 47; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(d.x, 1.42, 47); g.cam.yaw = Math.atan2(-(d.x - pl.x), -(d.z - pl.z)); g.cam.pitch = 0.2; g.cam.zoomMul = 2.6;
  });
  await waitFrames(14);
  await shot('v12-croc-pen', 200);
  const crocAnim = await p.evaluate(() => new Promise((res) => {
    const g = __ragdol, v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'croc');
    const out = { tail: [], legs: [], y: [], jaw: [] }; let n = 0;
    const tick = () => {
      out.tail.push(+v.tailJoints[3].rotation.y.toFixed(3)); out.tail.push(+v.tailJoints[6].rotation.y.toFixed(3));
      out.legs.push(+v.legs[0].root.rotation.y.toFixed(3)); out.y.push(+(v.body.position.y).toFixed(3)); out.jaw.push(+v.jaw.rotation.x.toFixed(3));
      if (++n < 30) requestAnimationFrame(tick); else res(out);
    };
    requestAnimationFrame(tick);
  }));
  const rng = (a) => Math.max(...a) - Math.min(...a);
  check(rng(crocAnim.tail) > 0.02, `🐊 사르코수쿠스 배회 중 꼬리 S자 흔들림 (꼬리 관절 회전폭 ${rng(crocAnim.tail).toFixed(3)}rad · 몸통 상하 ${rng(crocAnim.y).toFixed(3)}m)`);

  // 티타노보아 우리
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const pl = sb.player; pl.x = d.x + 1.5; pl.z = 50; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(d.x, 1.42, 50); g.cam.yaw = Math.atan2(-(d.x - pl.x), -(d.z - pl.z)); g.cam.pitch = 0.22; g.cam.zoomMul = 2.8;
  });
  await waitFrames(14);
  await shot('v12-boa-pen', 200);
  const boaAnim = await p.evaluate(() => new Promise((res) => {
    const g = __ragdol, v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    const out = { lat: [], yaw: [], tongue: false, y: [] }; let n = 0;
    const tick = () => {
      out.lat.push(+v.segs[5].g.position.x.toFixed(3)); out.yaw.push(+v.segs[5].g.rotation.y.toFixed(3)); out.y.push(+v.segs[2].g.position.y.toFixed(3));
      if (v.tongue.visible) out.tongue = true;
      if (++n < 50) requestAnimationFrame(tick); else res(out);
    };
    requestAnimationFrame(tick);
  }));
  check(rng(boaAnim.lat) > 0.04 && rng(boaAnim.yaw) > 0.04, `🐍 티타노보아 슬리더(slither) 사인파 물결 — 몸통 옆흔들림 ${rng(boaAnim.lat).toFixed(2)}m · 접선 회전 ${rng(boaAnim.yaw).toFixed(2)}rad`);
  check(boaAnim.tongue === true, '🐍 붉은 두갈래 혀가 주기적으로 날름(flick)');
}

// ══════════════════════════════════════════════════════════════
section('3. 🚪 우리 문 열기 → 탈출 · 보행 모션 · 데스 롤 · 휘감아 날리기 · 포식 모션');
{
  const gate = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const r = sb.openGate(10);
    const d = sb.dinos.find((x) => x.speciesId === 'sarcosuchus');
    return { ok: r.ok, freed: r.freed, open: sb.gates[10].open, state: d.state, gateOpenView: !!(g.stageInfo && g.stageInfo.gates) };
  });
  await waitFrames(4);
  check(gate.ok && gate.open === true && gate.freed === 1 && gate.state === 'escape', '🐊 사르코수쿠스 우리 문 열기 → 탈출 시작 (게이트 열림)');
  // 탈출 달리기 — 4다리 교대 보행 + 꼬리 흔들림
  const runAnim = await p.evaluate(() => new Promise((res) => {
    const g = __ragdol, v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'croc');
    const out = { legs: [], tail: [], anim: [] }; let n = 0;
    const tick = () => {
      out.legs.push(+v.legs[0].root.rotation.y.toFixed(3)); out.legs.push(+v.legs[1].root.rotation.y.toFixed(3));
      out.tail.push(+v.tailJoints[5].rotation.y.toFixed(3));
      out.anim.push(__ragdol.sandbox.dinos.find((x) => x.speciesId === 'sarcosuchus').anim || '');
      if (++n < 24) requestAnimationFrame(tick); else res(out);
    };
    requestAnimationFrame(tick);
  }));
  check(runAnim.legs.some((v) => Math.abs(v) > 0.15) && runAnim.anim.includes('run'), `🐊 탈출 보행 모션 — 4다리 교대 스윙 ${runAnim.anim.includes('run') ? '(run)' : '(walk)'} · 꼬리 흔들림`);
  // 티타노보아 문 열고 슬리더 이동
  await p.evaluate(() => { __ragdol.sandbox.openGate(11); });
  await waitFrames(10);
  const boaRun = await p.evaluate(() => {
    const sb = __ragdol.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    return { state: d.state, anim: d.anim, x: +d.x.toFixed(1), z: +d.z.toFixed(1), moving: Math.hypot(d.vx || 0, d.vz || 0) > 0.3 || d.state === 'escape' };
  });
  check(boaRun.state === 'escape' && boaRun.open !== true && boaRun.moving, `🐍 티타노보아 우리 문 열기 → 탈출 이동 (state ${boaRun.state} · anim ${boaRun.anim} · ${boaRun.x}, ${boaRun.z})`);

  // ── 데스 롤 (사르코수쿠스) — 광역 회전 스킬 모션 + 시각 연출
  await clearEv();
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'sarcosuchus');
    for (const o of sb.dummies) { if (o.alive && o.rd.state === 'kin' && Math.hypot(o.ai.x - 8, o.ai.z) < 60) { o.ai.x = 120; o.ai.z = 120; o.ai.waitT = 500; } }
    for (const o of sb.dinos) if (o !== d && o.state !== 'pen') { o.state = 'pen'; }
    sb.agents.length = 0; sb.dinoThreat = 0;
    d.x = 8; d.z = 26; d.state = 'hunt'; d.skillCd = 0; d.scanT = 0; d.targetId = -1;
    for (let i = 0; i < 3; i++) { const o = sb.dummies[i]; o.alive = true; o.hp = o.maxHp = 100; o.grace = 99; o.ai.state = 'idle'; o.ai.waitT = 999; const a = i * 2.1; o.ai.x = 8 + Math.cos(a) * 2.4; o.ai.z = 26 + Math.sin(a) * 2.4; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic(); }
    const pl = sb.player; pl.x = 8; pl.z = 40; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(8, 1.42, 40); g.cam.yaw = 0; g.cam.pitch = 0.42; g.cam.zoomMul = 1.9;
    window.__crocSpin = { max: 0, sawSkill: false, jaw: 0 };
    const iv = setInterval(() => {
      const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'croc');
      const d2 = g.sandbox.dinos.find((x) => x.speciesId === 'sarcosuchus');
      if (d2.state === 'skill') { window.__crocSpin.sawSkill = true; window.__crocSpin.max = Math.max(window.__crocSpin.max, Math.abs(v.root.rotation.y - d2.yaw)); window.__crocSpin.jaw = Math.max(window.__crocSpin.jaw, v.jaw.rotation.x); }
    }, 16);
    window.__crocSpinIv = iv;
    // 추격 중 도망가지 않게 스킬 발동 전까지 더미를 옆에 고정
    window.__crocPinIv && clearInterval(window.__crocPinIv);
    window.__crocPinIv = setInterval(() => { if (!window.__crocSpin.sawSkill && d.state === 'hunt') { for (let i = 0; i < 3; i++) { const o = sb.dummies[i]; const a = i * 2.1; o.ai.x = 8 + Math.cos(a) * 2.4; o.ai.z = 26 + Math.sin(a) * 2.4; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.fleeT = 0; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic(); } } }, 30);
  });
  const sawSkill = await p.waitForFunction(() => { const d = __ragdol.sandbox.dinos.find((x) => x.speciesId === 'sarcosuchus'); return d.state === 'skill'; }, null, { timeout: 40000 }).then(() => true).catch(() => false);
  if (sawSkill) await shot('v12-croc-deathroll', 250);
  await p.waitForFunction(() => { const d = __ragdol.sandbox.dinos.find((x) => x.speciesId === 'sarcosuchus'); return d.state !== 'skill' && window.__crocSpin.sawSkill; }, null, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(200);
  const crocSkill = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox; clearInterval(window.__crocSpinIv); clearInterval(window.__crocPinIv);
    const d = sb.dinos.find((x) => x.speciesId === 'sarcosuchus'); const vs = sb.dummies.slice(0, 3);
    return { spin: +window.__crocSpin.max.toFixed(2), jaw: +window.__crocSpin.jaw.toFixed(2), sawSkill: window.__crocSpin.sawSkill, ev: (window.__evLog || []).filter((e) => e.startsWith('dinoSkill')), dist: vs.map((o) => +Math.hypot(o.ai.x - 8, o.ai.z - 26).toFixed(1)), dstate: d.state };
  });
  check(crocSkill.sawSkill && crocSkill.spin > 1.5 && crocSkill.jaw > 0.3, `🐊 데스 롤 모션 — 몸통·꼬리 ${crocSkill.spin}rad 초고속 회전(데스 롤 구르기) · 입 벌림 ${crocSkill.jaw}rad`);
  check(crocSkill.ev.length >= 1 && crocSkill.dist.some((d) => d > 5), `🐊 데스 롤 발동 — 이벤트 ${crocSkill.ev.length}건 · 주변 더미 멀리 날아감 (거리 ${crocSkill.dist.join(', ')}m)`);

  // ── 휘감아 날리기 (티타노보아)
  await clearEv();
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    for (const dn of sb.dinos) if (dn !== d && dn.state !== 'pen') dn.state = 'pen';
    sb.agents.length = 0; sb.dinoThreat = 0;
    d.x = 20; d.z = 30; d.state = 'hunt'; d.skillCd = 0; d.scanT = 0; d.targetId = -1;
    for (let i = 0; i < 3; i++) { const o = sb.dummies[i]; o.alive = true; o.hp = o.maxHp = 100; o.grace = 99; o.ai.state = 'idle'; o.ai.waitT = 999; const a = i * 2.1 + 0.4; o.ai.x = 20 + Math.cos(a) * 1.2; o.ai.z = 30 + Math.sin(a) * 1.2; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic(); }
    const pl = sb.player; pl.x = 20; pl.z = 46; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(20, 1.42, 46); g.cam.yaw = 0; g.cam.pitch = 0.42; g.cam.zoomMul = 1.9;
    window.__boaSkill = { coil: 0, spread: 0, sawSkill: false };
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    const lastI = v.N - 1, midI = Math.floor(v.N / 2);
    const baseZ = v.headZ - 0.35 - lastI * v.SP;   // v15: 28세그먼트 기준 마지막 세그먼트의 펼친 위치
    const iv = setInterval(() => {
      if (d.state === 'skill') {
        window.__boaSkill.sawSkill = true;
        const zLast = v.segs[lastI].g.position.z; const xMid = Math.abs(v.segs[midI].g.position.x);
        window.__boaSkill.coil = Math.max(window.__boaSkill.coil, zLast - baseZ);        // 웅크릴 때 꼬리가 앞으로 말려 올라옴
        window.__boaSkill.spread = Math.max(window.__boaSkill.spread, Math.abs(v.root.rotation.y - d.yaw)); // 펼치며 회전
        window.__boaSkill.xMid = Math.max(window.__boaSkill.xMid || 0, xMid);
      }
    }, 16);
    window.__boaSkillIv = iv;
    window.__boaPinIv && clearInterval(window.__boaPinIv);
    window.__boaPinIv = setInterval(() => { if (!window.__boaSkill.sawSkill && d.state === 'hunt') { for (let i = 0; i < 3; i++) { const o = sb.dummies[i]; const a = i * 2.1 + 0.4; o.ai.x = 20 + Math.cos(a) * 1.2; o.ai.z = 30 + Math.sin(a) * 1.2; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.fleeT = 0; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic(); } } }, 30);
  });
  const sawBoaSkill = await p.waitForFunction(() => __ragdol.sandbox.dinos.find((x) => x.speciesId === 'titanoboa').state === 'skill', null, { timeout: 40000 }).then(() => true).catch(() => false);
  if (sawBoaSkill) await shot('v12-boa-fling', 250);
  await p.waitForFunction(() => { const d = __ragdol.sandbox.dinos.find((x) => x.speciesId === 'titanoboa'); return d.state !== 'skill' && window.__boaSkill.sawSkill; }, null, { timeout: 90000 }).catch(() => {});
  await p.waitForTimeout(200);
  const boaSkill = await p.evaluate(() => {
    const sb = __ragdol.sandbox; clearInterval(window.__boaSkillIv); clearInterval(window.__boaPinIv);
    const vs = sb.dummies.slice(0, 3);
    return { ...window.__boaSkill, ev: (window.__evLog || []).filter((e) => e.startsWith('dinoSkill')), dist: vs.map((o) => +Math.hypot(o.ai.x - 20, o.ai.z - 30).toFixed(1)) };
  });
  check(boaSkill.sawSkill && boaSkill.coil > 2.0 && boaSkill.spread > 1.5, `🐍 휘감아 날리기 모션 — 웅크려 감김(꼬리 ${boaSkill.coil.toFixed(1)}m 앞으로 말림) → 강하게 펼치며 ${boaSkill.spread.toFixed(1)}rad 회전`);
  check(boaSkill.ev.length >= 1 && boaSkill.dist.some((d) => d > 5), `🐍 휘감아 날리기 발동 — 이벤트 ${boaSkill.ev.length}건 · 주변 더미 멀리 튕겨남 (거리 ${boaSkill.dist.join(', ')}m)`);

  // ── 포식 모션 (사르코수쿠스 — 물고 흔들며 씹기 → 꿀꺽)
  await clearEv();
  const eatSetup = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'sarcosuchus');
    for (const dn of sb.dinos) if (dn !== d && dn.state !== 'pen') dn.state = 'pen';
    sb.agents.length = 0; sb.dinoThreat = 0; sb._docCd = 99999;
    d.x = -30; d.z = 30; d.state = 'hunt'; d.skillCd = 99; d.scanT = 0; d.targetId = -1;
    const o = sb.dummies[0]; o.alive = true; o.hp = o.maxHp = 100; o.grace = 99; o.ai.state = 'idle'; o.ai.waitT = 999;
    o.ai.x = -30; o.ai.z = 30 - 2.6 * d.scale; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic();
    const pl = sb.player; pl.x = -30; pl.z = 44; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(-30, 1.42, 44); g.cam.yaw = 0; g.cam.pitch = 0.36; g.cam.zoomMul = 1.9;
    window.__eat = { shake: 0, gulp: 0, shrink: 1, jawMax: 0 };
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'croc');
    const iv = setInterval(() => {
      if (o.beingEaten) {
        window.__eat.jawMax = Math.max(window.__eat.jawMax, v.jaw.rotation.x);
        if (o.eatShrink < window.__eat.shrink) window.__eat.shrink = o.eatShrink;
        window.__eat.shake = Math.max(window.__eat.shake, Math.abs(v.head.rotation.y));
        window.__eat.gulp = Math.max(window.__eat.gulp, Math.max(0, -v.head.rotation.x));
      }
    }, 16);
    window.__eatIv = iv;
    window.__eatPinIv && clearInterval(window.__eatPinIv);
    window.__eatPinIv = setInterval(() => { if (d.state === 'hunt' && !o.beingEaten) { o.ai.x = -30; o.ai.z = 30 - 2.6 * d.scale; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.fleeT = 0; o.rd.reset(o.ai.x, o.ai.z, 0, false); o.rd.setKinematic(); } }, 30);
    return { id: o.id, dist: +Math.hypot(o.ai.x - d.x, o.ai.z - d.z).toFixed(1) };
  });
  const eating = await p.waitForFunction(() => __ragdol.sandbox.dummies[0].beingEaten === true, null, { timeout: 40000 }).then(() => true).catch(() => false);
  if (eating) await shot('v12-croc-eat', 300);
  const eaten = await p.waitForFunction(() => (window.__evLog || []).some((e) => e.startsWith('dinoSwallow')), null, { timeout: 90000 }).then(() => true).catch(() => false);
  await p.waitForTimeout(300);
  const eatRes = await p.evaluate(() => { clearInterval(window.__eatIv); clearInterval(window.__eatPinIv); const o = __ragdol.sandbox.dummies[0]; return { ...window.__eat, alive: o.alive, beingEaten: !!o.beingEaten, jawMax: +window.__eat.jawMax.toFixed(2), shake: +window.__eat.shake.toFixed(2), gulp: +window.__eat.gulp.toFixed(2) }; });
  check(eating && eaten && eatRes.shake > 0.2 && eatRes.jawMax > 0.5 && eatRes.shrink < 0.75, `🐊 사르코수쿠스 포식 모션 — 입${eatRes.jawMax}rad 벌려 물고 좌우로 흔들며(${eatRes.shake}rad) 빨아들여 삼킴 (배율 ${eatRes.shrink.toFixed(2)} · dinoSwallow ${eaten})`);
}

// ══════════════════════════════════════════════════════════════
section('4. 💊 히어로 알약 — 실제 입력(6번 칸 + 공격 클릭)으로 변신 · 히어로 바 · 망토/오라');
{
  await p.evaluate(() => { __ragdol.resetPark(); });
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    for (const o of sb.dummies) { o.ai.x = 130; o.ai.z = 130; o.ai.waitT = 999; }
    for (const o of sb.dinos) if (o.state !== 'pen') o.state = 'pen';
    sb.player.x = 8; sb.player.z = 0; sb.player.y = 0; sb.player.vx = 0; sb.player.vz = 0;
    g.cam.target.set(8, 1.42, 0); g.cam.yaw = 0; g.cam.pitch = 0.2; g.cam.zoomMul = 1.5;
    window.__poses = []; window.__maxY = 0;
    let _pose = g.heroVis.pose;
    Object.defineProperty(g.heroVis, 'pose', { get() { return _pose; }, set(v) { if (v !== _pose) window.__poses.push(v); _pose = v; }, configurable: true });
  });
  await waitFrames(3);
  await p.keyboard.press('Digit6');
  await waitFrames(3);
  const sel = await p.evaluate(() => ({ tool: __ragdol.tool, hero: __ragdol.sandbox.hero.on, barHidden: document.getElementById('hero-bar').classList.contains('hidden') }));
  check(sel.tool === 'hero_pill' && sel.hero === false && sel.barHidden === true, `6번 칸 선택 → 💊 히어로 알약 장착 (아직 변신 전 · 히어로 바 숨김)`);
  // 공격 클릭 → 알약 사용 → 변신
  await p.mouse.move(550, 380); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
  const trans = await p.waitForFunction(() => __ragdol.sandbox.hero.on === true, null, { timeout: 8000 }).then(() => true).catch(() => false);
  await shot('v12-hero-transform', 120);
  const t1 = await p.evaluate(() => {
    const g = __ragdol; return { on: g.sandbox.hero.on, poses: window.__poses.slice(), fx: g.heroFx.group.visible, cape: g.heroFx.cape.visible, aura: g.heroFx.aura.visible, barHidden: document.getElementById('hero-bar').classList.contains('hidden'), btns: [...document.querySelectorAll('#hero-bar .hero-skill')].map((b) => b.textContent.replace(/\s+/g, ' ').trim().slice(0, 14)), state: document.getElementById('hero-state').textContent, tool: g.tool };
  });
  check(trans && t1.on && t1.barHidden === false && t1.state.includes('변신'), `💊 공격 클릭으로 알약 사용 → 히어로 변신 ON · 히어로 바 표시 ("${t1.state}")`);
  check(t1.poses.includes('transform'), `🦸 변신 전용 모션 실행 (heat pose: ${t1.poses.join(' → ')})`);
  check(t1.fx && t1.cape && t1.aura && t1.btns.length === 6 && t1.btns.join('|').includes('강력 펀치') && t1.btns.join('|').includes('진심 펀치'), `🦸 히어로 망토·오라 표시 · 스킬 버튼 6개 (${t1.btns.join(' · ')})`);
  await waitFrames(8);
}

// ══════════════════════════════════════════════════════════════
section('5. 🦸 전용 모션 — ① 강력 펀치(Z) ② 공중 콤보(X) ③ 날기(C) ④ 눈 레이저(F) ⑤ 연속 펀치(R)');
const putDummyAt = (i, x, z) => p.evaluate(([i, x, z]) => {
  const sb = __ragdol.sandbox, o = sb.dummies[i];
  o.alive = true; o.hp = o.maxHp = 100; o.grace = 99; o.heldByDino = 0; o.beingEaten = false;
  o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = x; o.ai.z = z;
  o.rd.reset(x, z, 0, false); o.rd.setKinematic();
  const h = document.getElementById('hero-bar');
  return { id: o.id, hp: o.hp };
}, [i, x, z]);
const clearPoses = () => p.evaluate(() => { window.__poses = []; window.__maxY = 0; });
{
  // ── ① 강력 펀치 ──
  await p.evaluate(() => { const g = __ragdol; g.sandbox.hero.cds.heroPunch = 0; g.sandbox.player.x = 8; g.sandbox.player.z = 0; g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.target.set(8, 1.42, 0); });
  await putDummyAt(0, 8, 2.7);
  await clearPoses();
  await p.keyboard.press('z');
  await p.waitForFunction(() => window.__poses.includes('punchStrike'), null, { timeout: 6000 }).catch(() => {});
  const punchCd = await p.evaluate(() => { const g = __ragdol; return { cd: +g.sandbox.hero.cds.heroPunch.toFixed(2), cooling: document.querySelector('[data-hero="heroPunch"]').classList.contains('cooling'), pose: g.heroVis.pose }; });
  await shot('v12-hero-punch', 60);
  await p.waitForFunction(() => __ragdol.sandbox.hero.action !== 'heroPunch', null, { timeout: 8000 }).catch(() => {});
  await p.waitForTimeout(300);
  const punch = await p.evaluate(() => { const g = __ragdol, o = g.sandbox.dummies[0]; return { poses: window.__poses.slice(), hp: o.hp, alive: o.alive, rd: o.rd.state, pos: +Math.hypot(o.ai.x - 8, o.ai.z - 2.7).toFixed(1), cd: +g.sandbox.hero.cds.heroPunch.toFixed(2), cooling: document.querySelector('[data-hero="heroPunch"]').classList.contains('cooling'), action: g.sandbox.hero.action }; });
  check(punch.poses.includes('punchWind') && punch.poses.includes('punchStrike'), `👊 Z 강력 펀치 모션: ${punch.poses.join(' → ')} (뒤로 젖혔다가 전신 강타)`);
  check((punch.hp < 100 || !punch.alive) && punch.pos > 4 && punch.action === null && punchCd.cd > 0 && punchCd.cooling, `👊 강력 펀치 명중 — 더미 hp ${punch.hp.toFixed(0)} · ${punch.pos}m 날아감 · 쿨타임 ${punchCd.cd}s · 버튼 쿨 표시 ${punchCd.cooling}`);

  // ── ② 공중 콤보 ──
  await p.evaluate(() => { const g = __ragdol; g.sandbox.hero.cds.heroCombo = 0; g.sandbox.player.x = 8; g.sandbox.player.z = 0; g.sandbox.player.y = 0; g.sandbox.player.vx = 0; g.sandbox.player.vz = 0; g.sandbox.hero.dir.x = 0; g.sandbox.hero.dir.z = 1; g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.target.set(8, 1.42, 0); g.cam.zoomMul = 1.2; });
  await putDummyAt(1, 8, 2.6);
  await putDummyAt(2, 9.5, 4.5);
  await clearPoses();
  await p.evaluate(() => { window.__maxY = 0; window.__yIv && clearInterval(window.__yIv); window.__yIv = setInterval(() => { window.__maxY = Math.max(window.__maxY, __ragdol.sandbox.player.y); }, 16); });
  await p.keyboard.press('x');
  const hitApex = await p.waitForFunction(() => window.__poses.includes('comboApex'), null, { timeout: 10000 }).then(() => true).catch(() => false);
  if (hitApex) await shot('v12-hero-combo-apex', 60);
  await p.keyboard.down('w'); await p.waitForTimeout(350); await p.keyboard.up('w'); // 공중에서 약간 이동해 망토 펄럭임 확인
  await p.waitForFunction(() => window.__poses.includes('comboLand') || __ragdol.sandbox.hero.action === null, null, { timeout: 12000 }).catch(() => {});
  await shot('v12-hero-combo-slam', 80);
  await p.waitForTimeout(700);
  const combo = await p.evaluate(() => { const g = __ragdol, o = g.sandbox.dummies[1], n = g.sandbox.dummies[2]; clearInterval(window.__yIv); return { poses: window.__poses.slice(), maxY: +window.__maxY.toFixed(1), hp: o.hp, nearHp: n.hp, alive: o.alive, y: +g.sandbox.player.y.toFixed(2), onGround: g.sandbox.player.onGround, action: g.sandbox.hero.action, cd: +g.sandbox.hero.cds.heroCombo.toFixed(1) }; });
  const cneed = ['comboGrab', 'comboRise', 'comboApex', 'comboSmash', 'comboLand'].filter((k) => combo.poses.includes(k));
  check(cneed.length >= 4 && combo.maxY >= 18, `🌪️ X 공중 콤보 모션: ${combo.poses.join(' → ')} · 최고 고도 ${combo.maxY}m`);
  check((combo.hp < 100 || !combo.alive) && combo.y === 0 && combo.onGround && combo.action === null && combo.cd > 0, `🌪️ 공중 콤보 완료 — 내던진 더미 hp ${combo.hp.toFixed(0)} · 착지 · 쿨타임 ${combo.cd}s`);

  // ── ③ 날기 ──
  await p.evaluate(() => { const g = __ragdol; g.sandbox.hero.cds.heroFly = 0; g.sandbox.player.x = 8; g.sandbox.player.z = 0; g.sandbox.player.y = 0; g.sandbox.player.vx = 0; g.sandbox.player.vz = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.12; g.cam.zoomMul = 1.6; });
  await clearPoses();
  await p.keyboard.press('c');
  await waitFrames(3);
  const flyOn = await p.evaluate(() => ({ fly: __ragdol.sandbox.hero.fly, onCls: document.getElementById('hero-fly-btn').classList.contains('on'), padHidden: document.getElementById('hero-fly-pad').classList.contains('hidden'), state: document.getElementById('hero-state').textContent, cape0: Array.from(__ragdol.heroFx._capePos.slice(0, 12)) }));
  check(flyOn.fly === true && flyOn.onCls && flyOn.padHidden === false && flyOn.state.includes('비행'), `🕊️ C 날기 → 비행 ON · 버튼 강조 · 상승/하강 패드 표시 ("${flyOn.state}")`);
  await p.keyboard.down('w'); await p.keyboard.down(' ');
  await p.waitForFunction(() => window.__poses.includes('flyMove'), null, { timeout: 8000 }).catch(() => {});
  await shot('v12-hero-fly', 60);
  const yMid = await p.evaluate(() => +__ragdol.sandbox.player.y.toFixed(2));
  await p.waitForTimeout(500);
  const flyMove = await p.evaluate(() => { const g = __ragdol; return { poses: window.__poses.slice(), y: +g.sandbox.player.y.toFixed(2), cape: Array.from(g.heroFx._capePos.slice(0, 12)), flap: Math.hypot(...Array.from(g.heroFx._capePos.slice(0, 12)).map((v, i) => v - 0)) }; });
  await p.keyboard.up(' ');
  await p.waitForFunction(() => window.__poses.includes('flyHover'), null, { timeout: 8000 }).catch(() => {});
  await shot('v12-hero-fly-hover', 60);
  const yHover = await p.evaluate(() => +__ragdol.sandbox.player.y.toFixed(2));
  check(flyMove.poses.includes('flyMove') && flyMove.y > yMid + 0.8, `🕊️ 비행 모션: ${flyMove.poses.join(' → ')} — Space 상승으로 고도 ${yMid}m → ${flyMove.y}m (슈퍼맨 자세)`);
  check(flyMove.poses.includes('flyHover') && Math.abs(yHover - flyMove.y) < 2.0, `🕊️ 상승 키를 떼면 호버링 자세(flyHover)로 ${yHover}m 부근에 떠 있음`);
  const capeMoved = flyMove.cape.some((v, i) => Math.abs(v - flyOn.cape0[i]) > 0.05);
  check(capeMoved, '🦸 비행 중 망토 메쉬(리본)가 뒤로 길게 펄럭이며 매 프레임 변형됨');
  await p.keyboard.up('w');
  // 비행 해제 → 낙하 착지
  await p.evaluate(() => { __ragdol.sandbox.hero.cds.heroFly = 0; });
  await p.keyboard.press('c');
  await p.waitForFunction(() => __ragdol.sandbox.hero.fly === false && __ragdol.sandbox.player.onGround === true, null, { timeout: 12000 }).then(() => true).catch(() => false);
  const flyOff = await p.evaluate(() => ({ fly: __ragdol.sandbox.hero.fly, y: +__ragdol.sandbox.player.y.toFixed(2), onGround: __ragdol.sandbox.player.onGround, padHidden: document.getElementById('hero-fly-pad').classList.contains('hidden'), onCls: document.getElementById('hero-fly-btn').classList.contains('on') }));
  check(flyOff.fly === false && flyOff.onGround === true && flyOff.padHidden === true && flyOff.onCls === false, `🕊️ 날기 해제 → 중력 복귀 후 착지 (y ${flyOff.y} · 패드 숨김)`);

  // ── ④ 눈 레이저 ──
  await p.evaluate(() => {
    const g = __ragdol; g.sandbox.player.x = 8; g.sandbox.player.z = 0; g.sandbox.player.y = 0; g.sandbox.player.vx = 0; g.sandbox.player.vz = 0;
    g.cam.yaw = -Math.PI / 2; g.cam.pitch = 0.05; g.cam.zoomMul = 1.5; g.cam.target.set(8, 1.42, 0); g.playerFacing = Math.PI / 2;
  });
  await putDummyAt(3, 17, 0);
  await clearPoses();
  await waitFrames(3);
  await p.keyboard.down('f');
  await p.waitForFunction(() => __ragdol.sandbox.hero.laserOn === true && window.__poses.includes('laser'), null, { timeout: 6000 }).then(() => true).catch(() => false);
  await shot('v12-hero-laser', 300);
  await p.waitForTimeout(500);
  const laser = await p.evaluate(() => { const g = __ragdol, o = g.sandbox.dummies[3]; const sp = g.heroFx.eyeSprites.map((s) => ({ vis: s.visible, op: +s.material.opacity.toFixed(2) })); return { on: g.sandbox.hero.laserOn, poses: window.__poses.slice(), beams: g.heroVis.laserBeams, end: g.heroVis.laserEnd, hp: o.hp, burning: +(o.burning || 0).toFixed(2), eyes: sp, btnOn: document.getElementById('hero-laser-btn').classList.contains('on') }; });
  check(laser.on === true && laser.poses.includes('laser') && laser.beams === true && !!laser.end, `👁️ F 홀드 눈 레이저 — 자세 'laser' · 두 줄기 빔 표시 (도달점 ${laser.end ? laser.end.x.toFixed(1) + ', ' + laser.end.z.toFixed(1) : '-'}) · 버튼 강조 ${laser.btnOn}`);
  check(laser.hp < 100 && laser.burning > 0 && laser.eyes.every((e) => e.vis && e.op > 0.3), `👁️ 눈 레이저가 더미를 태움 (hp ${laser.hp.toFixed(1)} · burning ${laser.burning}s) · 두 눈 발광 스프라이트 켜짐 (${laser.eyes.map((e) => e.op).join(', ')})`);
  await p.keyboard.up('f');
  await waitFrames(4);
  const laserOff = await p.evaluate(() => ({ on: __ragdol.sandbox.hero.laserOn, beams: __ragdol.heroVis.laserBeams, vis: __ragdol.heroFx.eyeSprites[0].material.opacity }));
  check(laserOff.on === false && laserOff.beams === false, '👁️ F 키를 떼면 눈 레이저 꺼짐 (빔 제거)');

  // ── ⑤ 연속 펀치 ──
  await p.evaluate(() => { const g = __ragdol; g.sandbox.hero.cds.heroBarrage = 0; g.sandbox.player.x = 8; g.sandbox.player.z = 0; g.sandbox.player.y = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.14; g.cam.target.set(8, 1.42, 0); g.playerFacing = 0; });
  await putDummyAt(4, 8, 2.3);
  await p.evaluate(() => { const o = __ragdol.sandbox.dummies[4]; o.hp = o.maxHp = 300; });
  await clearPoses();
  await p.keyboard.press('r');
  await p.waitForFunction(() => window.__poses.includes('barrage'), null, { timeout: 6000 }).catch(() => {});
  await shot('v12-hero-barrage', 160);
  await p.waitForFunction(() => __ragdol.sandbox.hero.action !== 'heroBarrage', null, { timeout: 8000 }).catch(() => {});
  const barr = await p.evaluate(() => { const g = __ragdol, o = g.sandbox.dummies[4]; return { poses: window.__poses.slice(), hp: o.hp, rd: o.rd.state, cd: +g.sandbox.hero.cds.heroBarrage.toFixed(1), action: g.sandbox.hero.action }; });
  check(barr.poses.includes('barrage') && barr.hp < 200 && barr.action === null && barr.cd > 0, `🥊 R 연속 펀치 — 자세 'barrage' (좌우 팔 고속 교대) · 300 → ${barr.hp.toFixed(0)} · 마지막 강타로 넘어짐(${barr.rd}) · 쿨 ${barr.cd}s`);
  await p.evaluate(() => { const o = __ragdol.sandbox.dummies[4]; o.ai.x = 130; o.ai.z = 130; });
}

// ══════════════════════════════════════════════════════════════
section('6. 💥 필살기 진심 펀치(T) — 차징 모션 · 도시 건물/장애물 파괴 · 리셋 복구');
{
  await p.evaluate(() => { __ragdol.switchStage('city'); });
  await p.waitForTimeout(1000);
  const prep = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, L = sb.layout;
    for (const o of sb.dummies) { o.ai.x = -120; o.ai.z = -120; o.rd.setKinematic(); }
    for (const a of sb.agents) { a.ai.x = -125; a.ai.z = -125; }
    for (const d of sb.dinos) d.state = 'pen';
    const bi = L.cityBuildings.findIndex((b) => b.x === 24 && b.z === 24);
    const bld = L.cityBuildings[bi];
    const pz0 = bld.z - bld.hd - 5.0;
    const pl = sb.player; pl.x = 24; pl.z = pz0; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(24, 1.42, pz0); g.cam.yaw = Math.PI; g.cam.pitch = 0.14; g.cam.zoomMul = 1.4; g.playerFacing = 0;
    // 정면 더미 2 + 파괴 가능 장애물 1
    const put = (i, x, z) => { const o = sb.dummies[i]; o.alive = true; o.hp = o.maxHp = 100; o.grace = 99; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = x; o.ai.z = z; o.rd.reset(x, z, 0, false); o.rd.setKinematic(); };
    put(0, 24, pz0 + 3.0); put(1, 25.2, pz0 + 12.0);
    const bk = sb.breakables.find((x) => x.alive && !x.broken); bk.x = 24; bk.z = pz0 + 8.0; bk.hp = 50; bk.maxHp = 50; bk.alive = true;
    sb.hero.cds.heroFinisher = 0;
    window.__pz0 = pz0; window.__bkId = bk.id; window.__bi = bi;
    // 차징 동안 도망가지 않게 — 강타 직전까지 더미를 제자리에 고정 (헤드리스 저프레임에서 도망 방지)
    window.__pinIv && clearInterval(window.__pinIv);
    window.__pinIv = setInterval(() => { const h = sb.hero; if (h.action === 'heroFinisher' && !h.hitDone) { for (const [i, x, z] of [[0, 24, pz0 + 3.0], [1, 25.2, pz0 + 12.0]]) { const o = sb.dummies[i]; o.ai.x = x; o.ai.z = z; o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.fleeT = 0; o.rd.reset(x, z, 0, false); o.rd.setKinematic(); } } }, 30);
    return { bi, bld: { x: bld.x, z: bld.z, hw: bld.hw, hd: bld.hd, h: bld.h }, pz0, stage: sb.stage.id, heroOn: sb.hero.on, bkId: bk.id, bkType: bk.type };
  });
  check(prep.stage === 'city' && prep.heroOn === true && prep.bi >= 0, `도시 전환 후에도 히어로 변신 유지 · 대상 건물 (${prep.bld.x}, ${prep.bld.z}) ${prep.bld.hw * 2}×${prep.bld.hd * 2}×${prep.bld.h}m`);
  await p.evaluate(() => { window.__poses = []; window.__maxY = 0; });
  await p.keyboard.press('t');
  const charged = await p.waitForFunction(() => window.__poses.includes('finisherCharge'), null, { timeout: 6000 }).then(() => true).catch(() => false);
  if (charged) await shot('v12-finisher-charge', 140);
  const struck = await p.waitForFunction(() => window.__poses.includes('finisherStrike') || window.__poses.includes('finisherHold'), null, { timeout: 8000 }).then(() => true).catch(() => false);
  await shot('v12-finisher-hit', 120);
  await p.waitForTimeout(900);
  const fin = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox; clearInterval(window.__pinIv);
    const bi = sb.destroyedBuildings.size ? [...sb.destroyedBuildings][0] : -1;
    const r = bi >= 0 ? g.stageInfo.buildingInst[bi] : null;
    const A = sb.dummies[0], B = sb.dummies[1];
    return {
      poses: window.__poses.slice(), destroyed: [...sb.destroyedBuildings], obsOn: r ? r.b.obs.enabled : null, rubbleVis: r && r.rubble ? r.rubble.visible : null, rubbleExists: !!(r && r.rubble),
      hpA: A.hp, hpB: B.hp, aliveA: A.alive, aliveB: B.alive, posA: +Math.hypot(A.ai.x - 24, A.ai.z - (window.__pz0 || 0)).toFixed(1), bkAlive: sb.breakables.find((x) => x.id === window.__bkId) ? sb.breakables.find((x) => x.id === window.__bkId).alive : null,
      ev: (window.__evLog || []).filter((e) => e.startsWith('heroSkill') || e.startsWith('buildingDestroyed')), action: sb.hero.action, cd: +sb.hero.cds.heroFinisher.toFixed(1), camDist: +Math.hypot(g.camera.position.x - 24, g.camera.position.z - (window.__pz0 || 0)).toFixed(1),
    };
  });
  check(fin.poses.includes('finisherCharge') && (fin.poses.includes('finisherStrike') || fin.poses.includes('finisherHold')), `💥 T 진심 펀치 모션: ${fin.poses.join(' → ')} (깊게 웅크려 주먹 뒤로 차징 → 전신 강타)`);
  check(fin.destroyed.length >= 1 && fin.obsOn === false && fin.rubbleExists && fin.rubbleVis === true && fin.ev.some((e) => e.startsWith('buildingDestroyed')), `🏚️ 진심 펀치로 도시 건물 ${fin.destroyed.length}채 붕괴 — 충돌 해제 · 잔해 더미 표시 · buildingDestroyed 이벤트`);
  check((fin.hpA < 100 || !fin.aliveA) && (fin.hpB < 100 || !fin.aliveB) && fin.bkAlive === false, `💥 원뿔 범위의 더미 2명(${fin.hpA.toFixed(0)}, ${fin.hpB.toFixed(0)} · alive ${fin.aliveA}/${fin.aliveB})과 파괴 가능 장애물(${prep.bkType}) 분쇄 (bkAlive ${fin.bkAlive})`);
  check(fin.action === null && fin.cd > 5, `💥 진심 펀치 종료 · 쿨타임 ${fin.cd}s`);
  // 리셋 → 건물 복구 (도시는 헤드리스 프레임이 느려 복구 프레임까지 대기)
  await p.evaluate(() => { __ragdol.resetPark(); });
  await p.waitForFunction(() => __ragdol.sandbox.destroyedBuildings.size === 0, null, { timeout: 40000 }).catch(() => {});
  await waitFrames(2);
  const rest = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox; const r = g.stageInfo.buildingInst[window.__bi];
    const m4 = new r.im.matrixWorld.constructor(); r.im.getMatrixAt(r.ii, m4); const el = m4.elements;
    return { idx: window.__bi, destroyed: sb.destroyedBuildings.size, obsOn: r.b.obs.enabled, rubbleVis: r.rubble ? r.rubble.visible : false, y: +el[13].toFixed(2), sy: +Math.hypot(el[0], el[1], el[2]).toFixed(1), h: r.b.h, hw: r.b.hw };
  });
  check(rest.destroyed === 0 && rest.obsOn === true && rest.rubbleVis === false && Math.abs(rest.y - rest.h / 2) < 0.05 && Math.abs(rest.sy - rest.hw * 2) < 0.05, `🔄 리셋 → 무너진 건물 원상 복구 (건물 #${rest.idx} 인스턴스 복원 y ${rest.y}/${rest.h / 2} · 폭 ${rest.sy}/${rest.hw * 2} · 잔해 숨김 · 충돌 재활성화 · destroyed ${rest.destroyed})`);

  // ── 히어로 바 버튼(터치)으로 조작 + 일반 복귀(B / 버튼)
  await p.evaluate(() => { __ragdol.sandbox.hero.cds.heroPunch = 0; });
  await waitFrames(3);
  const btnVisible = await p.evaluate(() => !document.getElementById('hero-bar').classList.contains('hidden') && getComputedStyle(document.querySelector('#hero-bar .hero-skills')).display !== 'none');
  check(btnVisible, '📱 히어로 스킬 바가 화면에 표시됨 (6개 버튼)');
  await p.click('#hero-bar [data-hero="heroPunch"]');
  await waitFrames(4);
  const btnPress = await p.evaluate(() => ({ cd: +__ragdol.sandbox.hero.cds.heroPunch.toFixed(2), poses: window.__poses.slice() }));
  check(btnPress.cd > 0, `📱 히어로 바의 👊 강력 펀치 버튼 클릭 → 스킬 발동 (쿨 ${btnPress.cd}s)`);
  await p.click('#hero-back');
  await waitFrames(4);
  const off = await p.evaluate(() => ({ on: __ragdol.sandbox.hero.on, hidden: document.getElementById('hero-bar').classList.contains('hidden'), fx: __ragdol.heroFx.group.visible, pose: __ragdol.heroVis.pose }));
  check(off.on === false && off.hidden === true && off.fx === false && off.pose === 'normal', '🧪 히어로 바의 "일반 복귀" 버튼 → 변신 해제 · 히어로 바 숨김 · 망토/오라 꺼짐');
  // 다시 변신 → B 키로 복귀
  await p.evaluate(() => { __ragdol.setHeroMode(true); }); await waitFrames(3);
  const on2 = await p.evaluate(() => ({ on: __ragdol.sandbox.hero.on, hidden: document.getElementById('hero-bar').classList.contains('hidden') }));
  await p.keyboard.press('b'); await waitFrames(3);
  const off2 = await p.evaluate(() => ({ on: __ragdol.sandbox.hero.on, hidden: document.getElementById('hero-bar').classList.contains('hidden') }));
  check(on2.on === true && on2.hidden === false && off2.on === false && off2.hidden === true, '⌨️ B 키로도 일반 복귀 (변신 ON ↔ OFF · 바 표시 연동)');
}

// ══════════════════════════════════════════════════════════════
section('7. 정리 — 콘솔 오류 0 · WebGL 상태');
{
  await p.evaluate(() => { __ragdol.switchStage('park'); });
  await p.waitForTimeout(700);
  await waitFrames(3);
  const glLost = await p.evaluate(() => { try { return __ragdol.renderer.getContext().isContextLost(); } catch { return false; } });
  const shaderOnly = (s) => /WebGLProgram|Shader Error|VALIDATE_STATUS|Program Info Log/.test(s);
  const realErrs = glLost ? errs.filter((e) => !shaderOnly(e)) : errs;
  check(realErrs.length === 0, `✅ 콘솔/페이지 오류 0건 (${realErrs.length}${glLost ? ` · SwiftShader 컨텍스트 끊김으로 인한 셰이더 로그 ${errs.length - realErrs.length}건 제외` : ` / ${errs.length}`})`);
}
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
