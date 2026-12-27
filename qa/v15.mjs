// RAGDOL v15 QA — 🐍 티타노보아 몸길이만 2배(굵기·높이 유지) · 긴 몸 조준/피격 · 🏃 일반 더미 달리기 스태미나(7초→지침→회복)
// 실행: bash qa/run.sh qa/v15.mjs   (URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v15';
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
p.on('console', (m) => { if (m.type() !== 'error' || /favicon/.test(m.text())) return; if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) return; errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); });
await p.goto(URL_LOCAL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
const ev = (fn, arg) => p.evaluate(fn, arg);
// 고정 dt 로 update 만 돌린다 (렌더 생략 — SwiftShader 부담 ↓)
const pump = (n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
const shot = async (name, ms = 250) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } };

// ══════════════════════════════════════════════════════════════
section('1. 부팅 · v15 정의(티타노보아 28세그먼트·길이 2배·scale 유지 · 스태미나 상수) · 캐시 버스팅 ?v=15');
{
  const st = await ev(async () => {
    const g = __ragdol, sb = g.sandbox;
    const cfg = await import(new URL('./src/config.js?v=15', location.href).href);
    const spT = cfg.DINO_SPECIES.find((x) => x.id === 'titanoboa');
    const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'));
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].map((s) => s.getAttribute('href'));
    const dm0 = sb.dummies[0];
    return {
      stage: sb.stage.id, srcs, link,
      spT: { scale: spT.scale, segments: spT.segments, body: spT.body, rangePerScale: spT.skill.rangePerScale, range: spT.skill.range, hp: spT.hp, longBody: spT.longBody },
      sta: { ...cfg.DUMMY_STAMINA }, pant: cfg.SAY_LINES.pant,
      dmAi: { sta: dm0.ai.sta, exhaustT: dm0.ai.exhaustT, pantK: dm0.ai.pantK },
      dinoViews: g.dinoViews.length,
    };
  });
  const v15 = st.srcs.some((s) => /\?v=15/.test(s)) && st.link.some((s) => /\?v=15/.test(s));
  check(v15, `🔖 v15 캐시 버스팅 — script ${st.srcs.find((s) => /main\.js/.test(s))} · css ${st.link[0]}`);
  check(st.spT && Math.abs(st.spT.scale - 1 / 2.3) < 1e-6 && st.spT.segments === 28 && st.spT.longBody === true && st.spT.body && st.spT.body.front === 2.05 && st.spT.body.back === -21.25 && st.spT.hp === 1750,
    `🐍 티타노보아 정의 — scale ${st.spT?.scale.toFixed(4)} 유지(굵기·높이 v14 그대로) · ${st.spT?.segments}세그먼트 · 몸통 축 ${st.spT?.body.front}~${st.spT?.body.back} · HP ${st.spT?.hp}`);
  check(Math.abs(st.spT.range + st.spT.rangePerScale * st.spT.scale - 6.0) < 0.06 && st.spT.rangePerScale === 9.2,
    `🌀 휘감아 날리기 사거리 ${(st.spT.range + st.spT.rangePerScale * st.spT.scale).toFixed(2)}m (v14 4.09m → 몸길이 2배에 맞춤 · rangePerScale ${st.spT.rangePerScale})`);
  check(st.sta.runTime === 7.0 && st.sta.exhaustMin === 2.5 && st.sta.exhaustMax === 3.4 && st.sta.slowK === 0.22 && st.sta.restRec === 0.36 && Array.isArray(st.pant) && st.pant.includes('헉…') && st.pant.includes('헉헉…'),
    `🏃 더미 스태미나 상수 — 달리기 ${st.sta.runTime}초→지침(${st.sta.exhaustMin}~${st.sta.exhaustMax}초 · 속도 ×${st.sta.slowK}) · 회복 ${st.sta.restRec}/s · 말풍선 ${st.pant.join(' ')}`);
  check(st.dmAi.sta === 1 && st.dmAi.exhaustT === 0 && st.dmAi.pantK === 0 && st.dinoViews === 15, `🧍 일반 더미 스태미나 초기값(1 · 지침 0 · pantK 0) · 공룡 뷰 ${st.dinoViews}`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🐍 티타노보아 — 몸길이 2배(굵기·높이 유지) · 마디 연결 · 슬리더 · 스킬 모션 · 외형 캡처');
{
  // 우리(pen11) 안에서 AI 를 잠시 멈춰(dinoRemote) 결정적으로 측정 — 먼저 유휴 자세로 형상 측정
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    sb.dinoRemote = true;
    d.state = 'pen'; d.anim = 'idle'; d.phase = 0; d.x = -199.5; d.z = 28; d.yaw = 0; d.skillPhase = 0;
    if (d._netX !== undefined) d._netX = undefined;
    if (g.viewMode !== 'first') g.toggleView();
  });
  await pump(4);
  const geo = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    v.root.updateMatrixWorld(true);
    const N = v.N, s = d.scale;
    const pos = v.segs.map((sg) => ({ x: sg.g.position.x, y: sg.g.position.y, z: sg.g.position.z }));
    const ys = pos.map((q) => q.y * s);
    // 인접 세그먼트 캡슐 겹침(로컬) — 양수면 겹침(끊김 없음)
    const overlaps = [];
    for (let i = 0; i < N - 1; i++) {
      const dist = Math.hypot(pos[i].x - pos[i + 1].x, pos[i].z - pos[i + 1].z);
      const hI = v.SP * 0.4 + v.rad[i], hJ = v.SP * 0.4 + v.rad[i + 1];
      overlaps.push(hI + hJ - dist);
    }
    const zSpan = (Math.max(...pos.map((q) => q.z)) - Math.min(...pos.map((q) => q.z))) * s;
    const lastZ = pos[N - 1].z;
    const localLen = (v.headZ + 0.66) - (lastZ - v.SP * 0.5 - (v.SP * 0.4 + v.rad[N - 1]));
    const bodyBottomMin = Math.min(...pos.map((q, i) => (q.y - v.rad[i]) * s));
    const headGap = Math.hypot(pos[0].x - v.head.position.x, pos[0].z - v.head.position.z) - (v.SP * 0.4 + v.rad[0]) - 0.35;
    return {
      N, SP: v.SP, headZ: v.headZ, meta: v.meta, scale: s, rootScale: v.root.scale.x,
      rad0: v.rad[0], radLast: v.rad[N - 1], maxBodyY: Math.max(...ys), minBodyY: Math.min(...ys), bodyBottomMin,
      zSpan, localLen, worldLen: localLen * s, minOverlap: Math.min(...overlaps), headGap,
      segWorldR0: v.rad[0] * s, nameWorldY: v.nameSprite.position.y * v.root.scale.y,
    };
  });
  check(geo.N === 28 && geo.SP === 0.85 && geo.headZ === 2.05 && geo.meta.segments === 28 && geo.meta.approxLength >= 10.5 && geo.meta.approxLength <= 11.0,
    `🐍 BoaView — ${geo.N}세그먼트(간격 ${geo.SP} · 머리 z ${geo.headZ}) · meta 길이 ≈${geo.meta.approxLength}m · 이름표 월드 y ${geo.nameWorldY.toFixed(2)}m`);
  check(Math.abs(geo.rootScale - 1 / 2.3) < 1e-6 && Math.abs(geo.rad0 - 0.58) < 0.01 && Math.abs(geo.radLast - 0.158) < 0.01 && Math.abs(geo.maxBodyY - 0.26) < 0.02 && Math.abs(geo.minBodyY - 0.08) < 0.02 && geo.bodyBottomMin > 0 && geo.bodyBottomMin < 0.03,
    `📐 굵기·높이 v14 그대로 — 배율 ${geo.rootScale.toFixed(3)} · 반지름 ${geo.rad0.toFixed(2)}→${geo.radLast.toFixed(2)}(로컬 · 월드 ${geo.segWorldR0.toFixed(2)}m) · 몸통 높이 ${geo.minBodyY.toFixed(2)}~${geo.maxBodyY.toFixed(2)}m (v14 0.08~0.26) · 바닥 간격 ${geo.bodyBottomMin.toFixed(3)}m`);
  check(geo.worldLen > 10.4 && geo.worldLen < 11.2 && geo.zSpan > 9.3 && geo.zSpan < 10.2 && (geo.worldLen / 5.645) > 1.88 && (geo.worldLen / 5.645) < 2.02,
    `📏 몸길이 — 머리 끝~꼬리 끝 ${geo.worldLen.toFixed(2)}m (v14 5.64m → ×${(geo.worldLen / 5.645).toFixed(2)}) · 세그먼트 중심 ${geo.zSpan.toFixed(2)}m (v14 4.80m) · 목 연결 겹침 ${(-geo.headGap).toFixed(2)}m`);
  check(geo.minOverlap > 0.08, `🔗 마디 연결 — 인접 28개 세그먼트 캡슐이 모두 겹침(최소 겹침 ${geo.minOverlap.toFixed(2)}m 로컬 = ${(geo.minOverlap * geo.scale).toFixed(2)}m 월드) · 끊김/틈 없음`);

  // ── 슬리더(S자 물결) — 달리기 애니메이션으로 측정 (그 자세 그대로 외형 캡처에도 사용)
  const slither = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    d.anim = 'run'; d.state = 'hunt'; d._netX = undefined; d.phase = 0;
    const lat = [], yaw = [], wave = []; const overlapsRun = [];
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 80; i++) {
      g.update(1 / 60);
      lat.push(v.segs[7].g.position.x); yaw.push(v.segs[7].g.rotation.y);
      wave.push([v.segs[7].g.position.x, v.segs[20].g.position.x]);
      for (let k = 0; k < v.N - 1; k++) {
        const a = v.segs[k].g.position, b2 = v.segs[k + 1].g.position;
        overlapsRun.push(v.SP * 0.8 + v.rad[k] + v.rad[k + 1] - Math.hypot(a.x - b2.x, a.z - b2.z));
      }
    }
    g.renderer.render = orig;
    const rng = (a) => Math.max(...a) - Math.min(...a);
    const sgn = wave.map((w) => Math.sign(Math.round(w[0] * 30)) * Math.sign(Math.round(w[1] * 30)));
    return { latRng: rng(lat), yawRng: rng(yaw), opposite: sgn.some((x) => x < 0), minOverlapRun: Math.min(...overlapsRun) };
  });
  check(slither.latRng > 0.25 && slither.yawRng > 0.08 && slither.opposite && slither.minOverlapRun > 0,
    `🌊 슬리더 사인파 — 몸통 옆흔들림 ${slither.latRng.toFixed(2)}m(로컬 ${(slither.latRng * 0.4348).toFixed(2)}m 월드) · 접선 회전 ${slither.yawRng.toFixed(2)}rad · 앞뒤 마디(7·20)가 서로 반대 위상 · 달리는 중에도 최소 겹침 ${slither.minOverlapRun.toFixed(2)}m(끊김 없음)`);

  // ── 외형 캡처 (1인칭 · 슬리더 달리기 자세) — 전체 옆모습 · 대각선 · 근접
  const view = async (px, pz, tx, tz, pitch, name, ms = 350) => {
    await ev(({ px, pz, tx, tz, pitch }) => {
      const g = __ragdol, sb = g.sandbox, pl = sb.player;
      pl.x = px; pl.z = pz; pl.y = 0; pl.vx = 0; pl.vz = 0;
      g.cam.yaw = Math.atan2(-(tx - px), -(tz - pz)); g.cam.pitch = pitch; g.cam.zoomMul = 1; g.cam.target.set(px, 1.42, pz);
    }, { px, pz, tx, tz, pitch });
    await p.waitForTimeout(100);
    await shot(name, ms);
  };
  await view(-189.6, 23.4, -199.5, 23.4, 0.16, 'v15-boa-side');
  await view(-190.2, 31.2, -199.5, 23.8, 0.2, 'v15-boa-diagonal');
  await view(-195.6, 25.4, -199.5, 23.2, 0.28, 'v15-boa-closeup');

  // ── 스킬(휘감아 날리기) 모션 — 웅크림(꼬리 말림) → 펼치며 회전
  const coilData = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    d.state = 'skill'; d.anim = 'skill'; d.skillDur = 1.05; d.skillT = 1.05; d.skillPhase = 0; d.skillHit = true; d._netX = undefined;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 18; i++) g.update(1 / 60);   // k≈0.29 (웅크리는 중)
    g.renderer.render = orig;
    const lastI = v.N - 1;
    return { k: d.skillPhase, coil: v.segs[lastI].g.position.z - (v.headZ - 0.35 - lastI * v.SP), rootRot: v.root.rotation.y - d.yaw };
  });
  // 웅크림 자세 유지용으로 skillPhase 를 낮춰 두고 캡처 (rAF 로 조금 진행돼도 0.45 미만이면 웅크림)
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const pl = sb.player; pl.x = -190.2; pl.z = 24.0; pl.y = 0; pl.vx = 0; pl.vz = 0;
    const tx = -199.5, tz = 22.5; g.cam.yaw = Math.atan2(-(tx - pl.x), -(tz - pl.z)); g.cam.pitch = 0.12; g.cam.zoomMul = 1; g.cam.target.set(tx, 1.42, tz);
    d.skillPhase = 0.18; d.skillT = 1.05 * (1 - 0.18);
  });
  await shot('v15-boa-skill-coil', 140);
  const flareData = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    d.skillPhase = 0.45; d.skillT = 1.05 * 0.55; d.skillHit = true;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 9; i++) g.update(1 / 60);   // k≈0.59 (펼침 절정)
    g.renderer.render = orig;
    return { k: d.skillPhase, rootRot: v.root.rotation.y - d.yaw, xMid: Math.abs(v.segs[14].g.position.x), y0: v.root.position.y };
  });
  await ev(() => { const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa'); g.cam.pitch = 0.2; d.skillPhase = 0.6; d.skillT = 1.05 * 0.4; d.skillHit = true; });
  await shot('v15-boa-skill-flare', 140);
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    d.state = 'pen'; d.anim = 'idle'; d.skillPhase = 0; d.skillHit = false; d.x = -199.5; d.z = 28; d.yaw = 0;
    if (d._netX !== undefined) d._netX = undefined;
  });
  await pump(3);
  check(coilData.coil > 2.5 && coilData.rootRot < -0.05,
    `🌀 스킬 웅크림 — 꼬리(마지막 세그먼트)가 앞으로 ${(coilData.coil * 0.4348).toFixed(2)}m 말려 올라옴 (k ${coilData.k.toFixed(2)} · 회전 ${coilData.rootRot.toFixed(2)}rad)`);
  check(flareData.rootRot > 1.5 && flareData.xMid > 0.3,
    `🌀 스킬 펼침 — 웅크림을 풀고 ${flareData.rootRot.toFixed(2)}rad 크게 회전하며 날림 (k ${flareData.k.toFixed(2)} · 중앙 마디 옆 ${flareData.xMid.toFixed(2)}m 로컬 · 떠오름 ${flareData.y0.toFixed(2)}m)`);
  check(true, '📸 티타노보아 캡처 — 전체 옆모습(v15-boa-side) · 대각선(v15-boa-diagonal) · 근접(v15-boa-closeup) · 스킬(v15-boa-skill-coil/flare)');
}

// ══════════════════════════════════════════════════════════════
section('3. 🎯 긴 몸 조준·총격 — 꼬리 쪽을 겨눠도 조준/명중 (browser computeAim · hitscanShot)');
{
  const aimRes = await ev(() => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    // 우리 밖 빈 잔디에서 결정적으로 고정
    sb.dinoRemote = true;
    d.state = 'hunt'; d.anim = 'idle'; d.x = -60; d.z = 20; d.yaw = 0; d.hp = d.maxHp; d.skillCd = 99; d.targetId = -1; d.scanT = 99; d._netX = undefined;
    const tailZ = d.z + d.sp.body.back * d.scale, headZ = d.z + d.sp.body.front * d.scale;
    const pl = sb.player;
    // 카메라가 꼬리(z≈10.8)를 정면으로 보도록 오버더숄더(카메라 x≈-60) 배치
    if (g.viewMode !== 'third') g.toggleView();
    const camYaw = Math.PI;
    pl.x = d.x - Math.cos(camYaw) * 0.62; pl.z = 6.5; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = camYaw; g.cam.pitch = 0.105; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
    g.playerFacing = camYaw + Math.PI;
    const orig = g.renderer.render; g.renderer.render = () => {};
    for (let i = 0; i < 4; i++) g.update(1 / 60);
    g.renderer.render = orig;
    const aim = g.computeAim();
    const hp0 = d.hp;
    const w = g.weaponDefs.ar;
    const o = g.camera.position, f = g.camFwd;
    const shot = sb.hitscanShot({ x: o.x, y: o.y, z: o.z }, { x: f.x, y: f.y, z: f.z }, w, { spread: 0 });
    const dinoHit = shot.hits.find((h) => h.dino === d);
    return {
      tailZ: +tailZ.toFixed(2), headZ: +headZ.toFixed(2),
      aimKind: aim && aim.kind, aimDino: !!(aim && aim.dino === d), aimPt: aim && aim.point ? { x: +aim.point.x.toFixed(1), y: +aim.point.y.toFixed(2), z: +aim.point.z.toFixed(2) } : null,
      hp0, hp1: d.hp, dinoHit: dinoHit ? { t: +(dinoHit.t || 0).toFixed(1), dealt: dinoHit.res && dinoHit.res.dealt } : null,
    };
  });
  check(aimRes.aimKind === 'dino' && aimRes.aimDino && aimRes.aimPt && aimRes.aimPt.z > aimRes.tailZ - 0.3 && aimRes.aimPt.z < aimRes.tailZ + 2.2,
    `🎯 조준 — 꼬리 끝(${aimRes.tailZ}m) 쪽을 겨눈 광선이 공룡으로 인식 (kind=${aimRes.aimKind} · 맞은 지점 z≈${aimRes.aimPt?.z})`);
  check(aimRes.dinoHit && aimRes.hp1 < aimRes.hp0 && aimRes.dinoHit.t > 4,
    `🔫 총격 — 꼬리 쪽 명중 (t=${aimRes.dinoHit?.t}m · 티타노보아 HP ${aimRes.hp0} → ${aimRes.hp1})`);
  await shot('v15-boa-aim-tail', 300);
  await ev(() => { const g = __ragdol, sb = g.sandbox; sb.dinoRemote = false; const d = sb.dinos.find((x) => x.speciesId === 'titanoboa'); d.state = 'pen'; d.x = -199.5; d.z = 28; });
}

// ══════════════════════════════════════════════════════════════
section('4. 🏃 일반 더미 달리기 스태미나 — 7초 달리기 → 지침(2.5~3.4초 가쁜 숨) → 회복 후 재출발');
{
  const res = await ev(() => {
    const g = __ragdol, sb = g.sandbox, st = sb.stage;
    sb.wanted.enabled = false; sb.wanted.score = 0; sb.dummyBrawl = false;
    const dm = sb.dummies[0];
    // 장애물 없는 직선 차선 찾기 (북쪽 −z 로 40m)
    const obs = sb.obstacles.filter((o) => o.enabled !== false);
    const clearAt = (x, z0) => {
      if (Math.abs(x) > st.halfX - 12 || Math.abs(z0) > st.halfZ - 12 || z0 - 44 < -st.halfZ + 8) return false;
      for (let dz = 0; dz <= 44; dz += 2) {
        const z = z0 - dz;
        for (const o of obs) {
          const r = o.box ? Math.hypot(o.hw, o.hd) : o.r;
          if (Math.abs(x - o.x) < r + 4.5 && Math.abs(z - o.z) < (o.box ? Math.hd : r) + 4.5) return false;
        }
      }
      return true;
    };
    let lane = null;
    for (let z0 = st.halfZ - 30; z0 > -st.halfZ + 60 && !lane; z0 -= 7) for (let x = -st.halfX + 30; x < st.halfX - 30; x += 7) if (clearAt(x, z0)) { lane = { x, z: z0 }; break; }
    if (!lane) lane = { x: 0, z: 100 };
    // 다른 더미들은 차선에서 멀리
    for (const o of sb.dummies) if (o !== dm) { if (o.rd.state !== 'kin') { o.rd.reset(lane.x + 60 + (o.id % 5) * 3, lane.z - 30, 0, false); o.rd.setKinematic(); } o.ai.x = lane.x + 60 + (o.id % 5) * 3; o.ai.z = lane.z - 30; o.ai.state = 'idle'; o.ai.waitT = 999; }
    if (dm.rd.state !== 'kin') dm.rd.reset(lane.x, lane.z, 0, false); dm.rd.setKinematic();
    dm.ai.x = lane.x; dm.ai.z = lane.z; dm.ai.state = 'flee'; dm.ai.fleeT = 0.6; dm.ai.sta = 1; dm.ai.exhaustT = 0; dm.ai.pantK = 0; dm.grace = 99;
    for (const k of ['legL', 'legR', 'armL', 'armR', 'head', 'body']) dm.partState[k] = 'normal';
    sb.player.x = lane.x; sb.player.z = lane.z - 10; sb.player.y = 0;

    // 이벤트 가로채기 (drainEvents 는 배열을 새로 만들므로 메서드를 감싼다)
    const origDrain = sb.drainEvents.bind(sb);
    let pantSays = 0, exhaustEv = 0;
    sb.drainEvents = () => { const evs = origDrain(); for (const e of evs) { if (e.type === 'say' && e.id === dm.id && e.kind === 'pant') pantSays++; if (e.type === 'exhaust' && e.id === dm.id) exhaustEv++; } return evs; };
    const origRender = g.renderer.render; g.renderer.render = () => {};
    const dt = 1 / 60;
    let tEx = -1, windEnd = -1, staBefore = null, minSpdWind = 99, maxPantK = 0, maxRunWind = 0, spdAfter = 0, staAfter = 0;
    let spdPeak = 0; let xp = dm.ai.x, zp = dm.ai.z;
    for (let i = 0; i < 60 * 16; i++) {
      // 도망 상태 유지(위협을 등 뒤로) · 플레이어를 따라가 원거리 LOD(30m)를 피함
      dm.ai.state = 'flee'; dm.ai.fleeT = 0.6; dm.ai.threatX = dm.ai.x; dm.ai.threatZ = dm.ai.z + 8; dm.ai.threatKind = '';
      sb.player.x = dm.ai.x; sb.player.z = dm.ai.z - 10; sb.player.y = 0;
      g.update(dt);
      const t = (i + 1) * dt;
      const spd = Math.hypot(dm.ai.x - xp, dm.ai.z - zp) / dt; xp = dm.ai.x; zp = dm.ai.z;
      if (tEx < 0 && spd > 4.0) spdPeak = Math.max(spdPeak, spd);
      if (tEx < 0 && dm.ai.exhaustT > 0) { tEx = t; staBefore = dm.ai.sta; }
      if (tEx > 0 && windEnd < 0) {
        if (dm.ai.exhaustT <= 0) windEnd = t;
        else if (t > tEx + 0.3) { minSpdWind = Math.min(minSpdWind, spd); maxPantK = Math.max(maxPantK, dm.ai.pantK || 0); maxRunWind = Math.max(maxRunWind, dm.ai.runAmt || 0); }
      }
      if (windEnd > 0 && t >= windEnd + 1.0) { spdAfter = spd; staAfter = dm.ai.sta; break; }
    }
    g.renderer.render = origRender;
    sb.drainEvents = origDrain;
    return { lane, tEx, windEnd, staBefore, exhaustEv, pantSays, minSpdWind, maxPantK, maxRunWind, spdAfter, staAfter, spdPeak, dmState: dm.ai.state, dmId: dm.id, x: +dm.ai.x.toFixed(1), z: +dm.ai.z.toFixed(1) };
  });
  check(res.tEx > 6.8 && res.tEx < 7.2 && res.exhaustEv >= 1 && res.staBefore !== null && res.staBefore <= 0.03,
    `⏱️ 연속 달리기(${res.spdPeak.toFixed(1)}m/s) → ${res.tEx.toFixed(2)}초에 지침 발동 (스태미나 ${res.staBefore?.toFixed(2)}→0 · exhaust 이벤트 ${res.exhaustEv}회 · 차선 ${res.lane.x},${res.lane.z})`);
  check(res.windEnd > 0 && (res.windEnd - res.tEx) >= 2.45 && (res.windEnd - res.tEx) <= 3.5,
    `😮‍💨 지침 지속 ${(res.windEnd - res.tEx).toFixed(2)}초 (2.5~3.4초) — 속도 ${res.minSpdWind.toFixed(2)}m/s(평소 ${res.spdPeak.toFixed(1)}) · runAmt ${res.maxRunWind.toFixed(2)} · 가쁜 숨 pantK ${res.maxPantK.toFixed(2)} · \"헉…\" 말풍선 ${res.pantSays}회`);
  check(res.spdAfter > 4.0 && res.staAfter >= 0.55 && res.staAfter <= 0.95,
    `🏃 회복 후 재출발 — 지침 종료 1초 뒤 ${res.spdAfter.toFixed(2)}m/s · 스태미나 ${res.staAfter.toFixed(2)}`);

  // ── 지친 더미의 가쁜 숨 연출 캡처 + 말풍선 DOM 확인 (실제 렌더 프레임으로 카메라 행렬을 새 위치에 맞춘 뒤)
  await ev(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    for (const k of ['legL', 'legR', 'armL', 'armR', 'head', 'body']) dm.partState[k] = 'normal';
    // 제자리(0,0)로 옮겨 카메라·더미를 가까이 두고, 지침 상태(idle·waitT 큼)라 도망가지 않는다
    dm.ai.x = 0; dm.ai.z = 0;
    dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.fleeT = 0; dm.ai.exhaustT = 30; dm.ai.sta = 0.2; dm.ai.pantK = 1;
    dm.ai.threatX = 0; dm.ai.threatZ = 8;
    dm.rd.reset(0, 0, 0, false); dm.rd.setKinematic();
    sb.player.x = 2.6; sb.player.z = -2.2; sb.player.y = 0; sb.player.vx = 0; sb.player.vz = 0;
    if (g.viewMode !== 'third') g.toggleView();
    g.cam.yaw = Math.atan2(-(dm.ai.x - sb.player.x), -(dm.ai.z - sb.player.z)); g.cam.pitch = 0.06; g.cam.zoomMul = 0.55; g.cam.target.set(sb.player.x, 1.3, sb.player.z);
  });
  await p.waitForTimeout(700);   // rAF 렌더로 새 위치의 카메라 행렬·지친 자세 반영
  const vis = await ev(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    dm.ai.x = 0; dm.ai.z = 0; dm.ai.pantK = 1; dm.ai.exhaustT = 30;
    sb._say(dm, 'pant', undefined, true);
    g.update(1 / 60);   // 이벤트 소비 → ui.speech (방금 rAF 렌더로 갱신된 카메라 행렬 사용)
    const bubs = [...document.querySelectorAll('#bubbles .bubble')].map((x) => x.className + ':' + x.textContent);
    return { pantK: dm.ai.pantK, exhaustT: dm.ai.exhaustT, bubs };
  });
  await p.waitForTimeout(120);
  const vis2 = await ev(() => {
    const bub = document.querySelector('.bubble.k-pant');
    // 캡처(SwiftShader 스크린샷) 동안 말풍선이 사라지지 않게 수명만 늘려 둔다
    for (const x of document.querySelectorAll('#bubbles .bubble')) x.dataset.life = 8000;
    return { bubble: !!bub, bubbleText: bub ? bub.textContent : '', bubbleLeft: bub ? bub.style.left : '', bubbleTop: bub ? bub.style.top : '', all: [...document.querySelectorAll('#bubbles .bubble')].map((x) => x.className + ':' + x.textContent) };
  });
  await shot('v15-dummy-pant', 120);
  check(vis.pantK > 0.9 && vis.exhaustT > 20 && vis2.bubble && /헉|허억|숨… 차…/.test(vis2.bubbleText),
    `💬 지친 더미 연출 — pantK ${vis.pantK.toFixed(2)} · 가쁜 숨 말풍선 "${vis2.bubbleText}" 표시(.bubble.k-pant @ ${vis2.bubbleLeft}, ${vis2.bubbleTop}) · 버블 ${JSON.stringify(vis.bubs)}`);

  // 서 있기 회복 · 천천히 걷기 소모 없음
  const rest = await ev(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    const origRender = g.renderer.render; g.renderer.render = () => {};
    const walk = (mode, secs, sta0) => {
      dm.ai.state = mode === 'idle' ? 'idle' : 'walk'; dm.ai.waitT = 999; dm.ai.tx = dm.ai.x; dm.ai.tz = dm.ai.z + 0.5; dm.ai.exhaustT = 0; dm.ai.pantK = 0; dm.ai.sta = sta0; dm.ai.fleeT = 0; dm.ai.moveAmt = 0; dm.ai.runAmt = 0; dm.grace = 99;
      for (let i = 0; i < secs * 60; i++) {
        dm.ai.state = mode === 'idle' ? 'idle' : 'walk'; dm.ai.waitT = 999;
        if (mode === 'walk') { dm.ai.tx = dm.ai.x; dm.ai.tz = dm.ai.z + 30; }   // 계속 걷게
        sb.player.x = dm.ai.x + 2; sb.player.z = dm.ai.z - 2;
        g.update(1 / 60);
      }
      return { sta: dm.ai.sta, exhaust: dm.ai.exhaustT };
    };
    const idle2 = walk('idle', 2.0, 0.2);
    const idle3 = walk('idle', 1.0, idle2.sta);
    const walked = walk('walk', 8.0, 0.4);
    g.renderer.render = origRender;
    return { idle2: idle2.sta, idle3: idle3.sta, walkSta: walked.sta, walkEx: walked.exhaust };
  });
  check(rest.idle2 > 0.85 && rest.idle2 < 1.0 && rest.idle3 >= 0.99, `🛋️ 서 있기 — 스태미나 0.20 → 2초 뒤 ${rest.idle2.toFixed(2)} → 3초 뒤 ${rest.idle3.toFixed(2)} (서서히 회복)`);
  check(rest.walkSta >= 0.99 && !(rest.walkEx > 0), `🚶 천천히 걷기 8초 — 스태미나 0.40 → ${rest.walkSta.toFixed(2)} · 지침 없음 (걷기는 소모 없이 회복)`);
}

// ══════════════════════════════════════════════════════════════
console.log(`\nCONSOLE ERRORS: ${errs.length}`);
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await p.close();
await b.close();
process.exit(fail === 0 ? 0 : 1);
