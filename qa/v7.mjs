// RAGDOL v7 QA — 🦖 D-렉스 원작(쥬라기 월드: 리버스) 외형 재구성 · 🏷️ 공룡 머리 위 이름표(10종 13마리) · 🚨 지명수배 상승/출동 병력 상향
// 실행: bash qa/run.sh qa/v7.mjs   (URL 환경변수로 대상 지정 가능)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v7';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1000, height: 760 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const shot = async (name) => { try { await waitFrames(3); await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); return true; } catch (e) { console.log('  (스크린샷 실패: ' + name + ')'); return false; } };
const boot = async () => {
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3 && window.__ui, null, { timeout: 180000 });
  await p.waitForTimeout(500);
};
const adv = (secs) => p.evaluate((secs) => {
  const g = __ragdol, sb = g.sandbox;
  window.__tally = window.__tally || {};
  const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) { sb.step(1 / 60); const evs = sb.drainEvents(); for (const e of evs) window.__tally[e.type] = (window.__tally[e.type] || 0) + 1; if (evs.length) g.handleEvents(evs); }
  return true;
}, secs);
const tally = () => p.evaluate(() => { const t = window.__tally || {}; window.__tally = {}; return t; });

await boot();

// ══════════════════════════════════════════════════════════════
section('1. 🏷️ 공룡 13마리 머리 위 이름표 스프라이트 (10종 · 잠금 강조 · 머리 위 높이 · 거리 감쇠)');
{
  const st = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const info = g.dinoViews.map((v, i) => {
      const dn = sb.dinos[i], sp = v.nameSprite;
      const np = sp ? sp.userData.nameplate : null;
      return {
        species: dn.speciesId, name: np ? np.text : null, locked: np ? np.locked : null,
        inRoot: !!sp && sp.parent === v.root, visible: !!sp && sp.visible,
        hasMap: !!(sp && sp.material && sp.material.map && sp.material.map.image && sp.material.map.image.width > 0),
        transparent: !!(sp && sp.material && sp.material.transparent), depthWrite: sp && sp.material ? sp.material.depthWrite : null,
        attenuate: sp && sp.material ? sp.material.sizeAttenuation !== false : false, toneMapped: sp && sp.material ? sp.material.toneMapped : null,
        y: sp ? +sp.position.y.toFixed(2) : null, top: v.nameTopY ? +v.nameTopY.toFixed(2) : null, gap: sp && v.nameTopY ? +(sp.position.y - v.nameTopY).toFixed(2) : null,
        z: sp ? +sp.position.z.toFixed(2) : null, headZ: v.nameHeadZ !== undefined ? v.nameHeadZ : null,
        scaleX: sp ? +sp.scale.x.toFixed(2) : null, scaleY: sp ? +sp.scale.y.toFixed(2) : null, spScale: dn.scale,
        inScene: !!v.root.parent && v.root.parent === g.scene,
      };
    });
    return { n: g.dinoViews.length, info };
  });
  const by = (s) => st.info.filter((x) => x.species === s);
  const WANT = { trex: '티라노사우루스', spino: '스피노사우루스', raptor: '벨로시랩터', baryonyx: '바리오닉스', carno: '카르노타우루스', giga: '기가노토사우루스', allo: '알로사우루스', dilo: '딜로포사우루스', indominus: '인도미누스 렉스', drex: 'D-렉스' };
  check(st.n === 13 && st.info.every((x) => x.name === WANT[x.species]), `공룡 ${st.n}마리 전원 이름표 텍스트 일치 (${Object.values(WANT).join(' · ')})`);
  check(by('raptor').length === 4 && by('raptor').every((x) => x.name === '벨로시랩터'), `랩터 군단 4마리 모두 '벨로시랩터' 이름표`);
  check(st.info.every((x) => x.inRoot && x.inScene && x.visible && x.hasMap && x.transparent && x.depthWrite === false), `이름표 13개: 캔버스 텍스처·반투명·깊이쓰기 끔·씬에 표시됨`);
  check(by('indominus').every((x) => x.locked) && by('drex').every((x) => x.locked) && st.info.filter((x) => x.locked).length === 2, `잠금 공룡 2종(인도미누스 렉스·D-렉스)만 금색 테두리 강조`);
  check(st.info.every((x) => x.attenuate && x.toneMapped === false), `거리 감쇠(sizeAttenuation) 켜짐 · 톤매핑 예외(멀리서도 선명)`);
  check(st.info.every((x) => x.gap >= 0.5 && x.gap <= 0.75), `이름표가 모델 꼭대기보다 위에 뜸 (간격 ${[...new Set(st.info.map((x) => x.gap))].join('/')})`);
  check(st.info.every((x) => Math.abs(x.z) >= 0.3), `이름표 수평 위치가 머리 위 (z = ${[...new Set(st.info.map((x) => x.z))].join(', ')})`);
  const drex = by('drex')[0], raptor = by('raptor')[0];
  check(drex.scaleY * drex.spScale > raptor.scaleY * raptor.spScale * 2, `공룡 크기에 비례한 이름표 크기 (D-렉스 ${(drex.scaleY * drex.spScale).toFixed(2)} vs 벨로시랩터 ${(raptor.scaleY * raptor.spScale).toFixed(2)})`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🦖 D-렉스 6지 구조 · 돔형 머리 · 얼룩 피부 텍스처');
{
  const d = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const idx = sb.dinos.findIndex((x) => x.speciesId === 'drex');
    const v = g.dinoViews[idx];
    const mats = v.mats || {};
    let meshes = 0, teeth = 0, claws = 0, eyes = 0, domes = 0;
    v.root.traverse((o) => {
      if (!o.isMesh) return; meshes++;
      const m = o.material;
      if (m === mats.toothMat) teeth++;
      if (m === mats.clawMat) claws++;
      if (m === mats.eyeMat) eyes++;
      if (m === mats.domeMat) domes++;
    });
    const cl = (c) => c ? '#' + c.getHexString() : null;
    return {
      isDrex: !!v.isDrex, meta: v.meta || null,
      fore: v.foreLimbs ? v.foreLimbs.length : 0, small: v.smallArms ? v.smallArms.length : 0, hind: v.hindLegs ? v.hindLegs.length : 0,
      mapped: Object.values(mats).filter((m) => m && m.map).length,
      matNames: Object.keys(mats), meshes, teeth, claws, eyes, domes,
      eyeColor: cl(mats.eyeMat?.color), eyeEmissive: mats.eyeMat?.emissiveIntensity, pupilColor: cl(mats.pupilMat?.color),
      hasJaw: !!v.jaw, hasTailTip2: !!v.tailTip2, hasNameSprite: !!v.nameSprite, nameTopY: +(v.nameTopY || 0).toFixed(2), spriteY: +(v.nameSprite?.position.y || 0).toFixed(2),
    };
  });
  console.log('D-REX', JSON.stringify(d));
  check(d.isDrex && d.meta && d.meta.limbCount === 6 && d.fore === 2 && d.small === 2 && d.hind === 2, `6지 구조: 주 앞다리 ${d.fore} + 보조 작은 팔 ${d.small} + 뒷다리 ${d.hind} = ${d.meta?.limbCount}지`);
  check(d.meta?.foreClawsPerHand === 3 && d.meta?.hindClawsPerFoot === 3 && d.meta?.smallClawsPerHand === 2 && d.claws >= 2 * 4 + 2 * 2 + 2 * 4, `발톱: 주 앞다리 3개×2 · 뒷다리 3개×2 · 보조 팔 2개×2 (발톱 메시 ${d.claws}개)`);
  check(d.mapped >= 4 && d.domes >= 2, `피부 텍스처 ${d.mapped}종(몸·팔다리·배·이마 돔) · 벌집 비늘 돔 메시 ${d.domes}개`);
  check(d.eyeColor === '#ffa11f' && d.eyeEmissive >= 0.5 && d.pupilColor === '#0a0705' && d.eyes === 2, `작은 주황색 눈(${d.eyeColor}) + 검은 둥근 동공 2쌍`);
  check(d.teeth >= 20 && d.hasJaw && d.hasTailTip2, `들쭉날쭉한 이빨 ${d.teeth}개 · 여닫는 턱 · 3단 꼬리`);
  check(d.hasNameSprite && d.spriteY > d.nameTopY + 0.5, `D-렉스 머리 위 이름표 (꼭대기 ${d.nameTopY} → 이름표 ${d.spriteY})`);
  check(d.meshes >= 90, `D-렉스 전용 모델 구성 메시 ${d.meshes}개 (기존 단순 공룡 모델 대비 대폭 강화)`);
}

// ══════════════════════════════════════════════════════════════
section('3. 📸 D-렉스 다각도 캡처 (정면·측면·후면·상단·머리 근접·주 앞다리·보조 팔 · 걷기/포효/먹기)');
{
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, dn = sb.dinos.find((d) => d.speciesId === 'drex');
    sb._updateDinos = function () { /* 캡처 중 고정 */ };
    Object.assign(dn, { state: 'pen', x: 0, z: -14, yaw: 0, anim: 'idle', phase: 0, roarT: 0, biteT: 0 });
    for (const d of sb.dinos) if (d !== dn) { d.x = -70; d.z = 80; }
    for (const a of sb.agents) { a.ai.x = -70; a.ai.z = 82; a.rd.reset(-70, 82, 0, false); a.rd.setKinematic(); }
    for (let i = 0; i < sb.dummies.length; i++) { const d = sb.dummies[i]; if (Math.hypot(d.ai.x, d.ai.z + 14) < 50) { d.ai.x = i % 2 ? 70 : -70; d.ai.z = 85; d.rd.reset(d.ai.x, d.ai.z, 0, false); d.rd.setKinematic(); } }
    g.viewMode = 'first'; g.tool = null; if (g.viewModel) g.viewModel.setTool(null); if (g.handTool) g.handTool.setTool(null);
    g.baseFov = 66;
    window.__freezeDrex = (o = {}) => Object.assign(dn, o);
    window.__look = (px, py, pz, tx, ty, tz) => {
      const dx = tx - px, dy = ty - py, dz = tz - pz, len = Math.hypot(dx, dy, dz);
      const pl = sb.player; pl.x = px; pl.z = pz; pl.y = py - 1.62; pl.vx = 0; pl.vz = 0;
      g.cam.yaw = Math.atan2(-dx / len, -dz / len); g.cam.pitch = -Math.asin(dy / len);
    };
  });
  const look = async (px, py, pz, tx, ty, tz) => { await p.evaluate(({ px, py, pz, tx, ty, tz }) => window.__look(px, py, pz, tx, ty, tz), { px, py, pz, tx, ty, tz }); await p.waitForTimeout(150); };
  const freeze = async (o) => { await p.evaluate((o) => window.__freezeDrex(o), o); };
  const C = [0, 2.35, -14.3];
  await look(0, 2.9, -2.6, ...C); await shot('v7-drex-front');
  await look(12.6, 2.9, -14.2, 0, 2.3, -14.3); await shot('v7-drex-side');
  await look(0, 3.2, -26.5, 0, 2.4, -14.6); await shot('v7-drex-back');
  await look(0, 21, -12.5, 0, 1.2, -15.0); await shot('v7-drex-top');
  await look(7.4, 3.1, -5.2, 0, 2.4, -13.8); await shot('v7-drex-front34');
  await look(2.4, 4.15, -7.6, 0, 3.72, -11.25); await shot('v7-drex-head');
  await look(3.2, 3.5, -7.4, 0, 3.6, -11.2); await shot('v7-drex-head34');
  await look(4.9, 2.0, -9.2, 0.55, 1.55, -12.1); await shot('v7-drex-arms');
  await look(2.1, 2.6, -8.4, 0.3, 1.9, -11.6); await shot('v7-drex-smallarms');
  await freeze({ anim: 'walk', phase: 1.1 }); await look(12.6, 2.9, -14.2, 0, 2.3, -14.3); await shot('v7-drex-walk-side');
  await freeze({ anim: 'walk', phase: 2.7 }); await look(7.4, 3.1, -5.2, 0, 2.4, -13.8); await shot('v7-drex-walk-34');
  await freeze({ anim: 'idle', phase: 0, roarT: 1.0 }); await look(3.2, 4.0, -6.2, 0, 3.9, -11.3); await shot('v7-drex-roar');
  await freeze({ anim: 'eat', phase: 0, roarT: 0 }); await look(4.2, 3.6, -5.8, 0, 3.2, -11.6); await shot('v7-drex-eat');
  // 걷기 포즈에서 주 앞다리·뒷다리·보조 팔이 실제로 움직이는지 수치 확인
  const anim = await p.evaluate(async () => {
    const wait = () => new Promise((res) => { const g = __ragdol; const t = g._frames + 2; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); });
    const sb = __ragdol.sandbox, idx = sb.dinos.findIndex((d) => d.speciesId === 'drex'), v = __ragdol.dinoViews[idx];
    const read = () => ({ fore: v.foreLimbs.map((L) => +L.sh.rotation.x.toFixed(3)), elbow: v.foreLimbs.map((L) => +L.elbow.rotation.x.toFixed(3)), hind: v.hindLegs.map((L) => +L.hip.rotation.x.toFixed(3)), small: v.smallArms.map((A) => +A.sh.rotation.x.toFixed(3)), bodyY: +v.body.position.y.toFixed(3), jaw: +v.jaw.rotation.x.toFixed(3) });
    __freezeDrex({ anim: 'walk', phase: 1.1 }); await wait(); const a = read();
    __freezeDrex({ anim: 'walk', phase: 0 }); await wait(); const c0 = read();
    __freezeDrex({ anim: 'walk', phase: Math.PI / 2 }); await wait(); const c1 = read();
    __freezeDrex({ anim: 'walk', phase: 4.2 }); await wait(); const b2 = read();
    __freezeDrex({ anim: 'idle', phase: 0, roarT: 1.0 }); await wait(); const r = read();
    __freezeDrex({ anim: 'eat', phase: 0, roarT: 0 }); await wait(); const e1 = read(); await wait(); const e2 = read(); await wait(); const e3 = read();
    return { a, b: b2, c0, c1, roar: r, eat: [e1, e2, e3] };
  });
  const opp = (x, y) => Math.sign(x) === -Math.sign(y) && Math.abs(x) > 0.2 && Math.abs(y) > 0.2;
  check(opp(anim.a.fore[0], anim.a.fore[1]) && opp(anim.a.hind[0], anim.a.hind[1]), `너클워크 사족보행: 왼/오른 주 앞다리·뒷다리 교대 스윙 (phase 1.1 앞다리 ${anim.a.fore} 뒷다리 ${anim.a.hind})`);
  check(Math.abs(anim.a.fore[0] - anim.b.fore[0]) > 0.3 && Math.abs(anim.a.hind[0] - anim.b.hind[0]) > 0.3 && Math.abs(anim.c0.bodyY - anim.c1.bodyY) > 0.005, `걸음 위상에 따라 다리·몸통이 묵직하게 흔들림 (몸높이 ${anim.c0.bodyY} ↔ ${anim.c1.bodyY})`);
  check(anim.a.small.some((x, i) => Math.abs(x - anim.b.small[i]) > 0.002), `가슴 보조 작은 팔이 걸을 때 살짝 흔들림 (${anim.a.small} → ${anim.b.small})`);
  const eatJaws = anim.eat.map((e) => e.jaw);
  check(anim.roar.jaw > 0.5 && Math.max(...eatJaws) > 0.3 && Math.max(...eatJaws) - Math.min(...eatJaws) > 0.05, `포효(턱 ${anim.roar.jaw} rad)·먹기(턱 ${eatJaws.join(' → ')} rad — 씹으며 흔들림) 애니메이션 동작`);
}

// ══════════════════════════════════════════════════════════════
await boot(); // 캡처용 조작 초기화
section('4. 🏞️ 쥬라기 공원 실제 배치 — 우리 안 D-렉스·이름표 · 우리 문 열기 → D-렉스 해금/탈출/포식 회귀');
{
  // 우리(pen 9) 안 D-렉스 + 이름표 캡처
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, dn = sb.dinos.find((d) => d.speciesId === 'drex');
    sb._updateDinos = function () { /* 캡처 중 고정 */ };
    Object.assign(dn, { state: 'pen', x: -114, z: -88, yaw: -Math.PI * 0.5, anim: 'idle', phase: 0 });
    g.viewMode = 'first'; g.tool = null; if (g.viewModel) g.viewModel.setTool(null); if (g.handTool) g.handTool.setTool(null);
    const pl = sb.player; pl.x = -122.6; pl.z = -88; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = -Math.PI * 0.5; g.cam.pitch = -0.02; g.cam.zoomMul = 1;
  });
  await p.waitForTimeout(350); await shot('v7-drex-in-pen');
  const penInfo = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, idx = sb.dinos.findIndex((d) => d.speciesId === 'drex'), v = g.dinoViews[idx];
    const sp = v.nameSprite; sp.updateWorldMatrix(true, false);
    const w = sp.getWorldPosition(new (sp.position.constructor)());
    const dn = sb.dinos[idx];
    return { spriteWorldY: +w.y.toFixed(2), spriteWorldX: +w.x.toFixed(2), spriteWorldZ: +w.z.toFixed(2), labelOffset: +Math.hypot(w.x - dn.x, w.z - dn.z).toFixed(2), drexX: dn.x, drexZ: dn.z, pen: sb.layout.pens[9] };
  });
  check(penInfo.labelOffset > 2.0 && penInfo.labelOffset < 3.6 && penInfo.spriteWorldY > 5.0, `우리(pen 9) 안 D-렉스 머리 위에 이름표가 떠 있음 (머리 방향 오프셋 ${penInfo.labelOffset}m · 월드 y ${penInfo.spriteWorldY})`);
  await boot();

  // 다른 공룡들의 이름표가 우리 위로 보이는지(복도 시점) 캡처 + 상태
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = -126; pl.z = -24; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = 0.15; g.cam.pitch = 0.05; g.cam.zoomMul = 0.6;
  });
  await p.waitForTimeout(500); await shot('v7-nameplates-corridor');
  await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = -111; pl.z = -56; pl.vx = 0; pl.vz = 0;
    g.cam.yaw = Math.PI * 0.92; g.cam.pitch = 0.02; g.cam.zoomMul = 0.6;
  });
  await p.waitForTimeout(500); await shot('v7-nameplates-park');
  await boot();

  // 잠긴 D-렉스 우리(pen 9) — 열쇠 없이 못 엶 → 열쇠 사용 → 해금·탈출 → 포식
  const r0 = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const noKey = sb.openGate(9);
    const before = { ok: noKey.ok, reason: noKey.reason, locked: sb.gates[9].locked, dino: sb.dinos.filter((d) => d.penIdx === 9).map((d) => d.state) };
    sb.keys = 1;
    const withKey = sb.openGate(9);
    const evs = sb.drainEvents(); g.handleEvents(evs);
    return { before, withKey: { ok: withKey.ok, freed: withKey.freed }, keys: sb.keys, locked: sb.gates[9].locked, open: sb.gates[9].open, state: sb.dinos.find((d) => d.penIdx === 9).state, anim: sb.dinos.find((d) => d.penIdx === 9).anim };
  });
  check(!r0.before.ok && r0.before.reason === 'needKey' && r0.before.locked && r0.before.dino.every((s) => s === 'pen'), '열쇠 없이는 D-렉스 우리(pen 9)가 열리지 않음');
  check(r0.withKey.ok && r0.withKey.freed === 1 && r0.keys === 0 && !r0.locked && r0.open && r0.state === 'escape' && r0.anim === 'run', `열쇠 1개 소비 → D-렉스 우리 해금 · 탈출 시작 (state ${r0.state}/${r0.anim}, 남은 열쇠 ${r0.keys})`);
  await tally();
  let sawEat = false, sawBite = false;
  for (let i = 0; i < 30 && !sawEat; i++) {
    await adv(1.0);
    const t = await tally();
    if (t.dinoEat) sawEat = true;
    if (t.dinoBite) sawBite = true;
  }
  const hunt = await p.evaluate(() => {
    const sb = __ragdol.sandbox, dn = sb.dinos.find((d) => d.penIdx === 9), g = __ragdol, idx = sb.dinos.indexOf(dn), v = g.dinoViews[idx];
    v.update(0.016, dn);
    const sp = v.nameSprite; sp.updateWorldMatrix(true, false); const w = sp.getWorldPosition(new (sp.position.constructor)());
    return { state: dn.state, x: +dn.x.toFixed(1), z: +dn.z.toFixed(1), out: dn.x > -108 || dn.z > -4, rootX: +v.root.position.x.toFixed(1), labelWorldY: +w.y.toFixed(2), anim: dn.anim };
  });
  check(hunt.out && (sawEat || ['eat', 'bite', 'hunt'].includes(hunt.state)), `D-렉스가 우리를 빠져나와 더미를 추격·포식 (상태 ${hunt.state}/${hunt.anim} · 위치 ${hunt.x},${hunt.z} · 포식 이벤트 ${sawEat ? '발생' : '진행 중'})`);
  check(Math.abs(hunt.rootX - hunt.x) < 0.05 && hunt.labelWorldY > 5.0, `탈출 후에도 D-렉스 3D 뷰·이름표가 공룡을 따라감 (뷰 x ${hunt.rootX} = 공룡 x ${hunt.x} · 이름표 월드 y ${hunt.labelWorldY})`);
  await p.waitForTimeout(300); await shot('v7-drex-escape');
  await boot();
}

// ══════════════════════════════════════════════════════════════
section('5. 🚨 지명수배 — 도시 KO로 별 1→2→3→4→5→6→7→8→9→10 상승 · 상향 출동 병력 · 병력 KO도 점수 상승');
{
  const killCity = () => p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const d = sb.dummies.find((x) => x.city && x.alive);
    if (!d) return null;
    for (let i = 0; i < 14 && d.alive; i++) { const n = d.rd.node('chest'); sb.applyHit(d, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 8, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    const evs = sb.drainEvents(); g.handleEvents(evs);
    const cnt = (k) => sb.agents.filter((a) => a.kind === k && a.alive).length;
    return { killed: d.alive ? 0 : 1, star: sb.wanted.star, score: +sb.wanted.score.toFixed(2), police: cnt('police'), swat: cnt('swat'), soldier: cnt('soldier'), special: cnt('special'), usforce: cnt('usforce'), helis: sb.helis.length };
  });
  await p.evaluate(() => { const sb = __ragdol.sandbox; sb.player.x = 121; sb.player.z = 0; });
  const hist = [];
  for (let k = 1; k <= 26; k++) { const r = await killCity(); if (!r) break; hist.push({ k, ...r }); }
  const at = (k) => hist.find((h) => h.k === k);
  const tot = (h) => h.police + h.swat + h.soldier + h.special + h.usforce;
  console.log('progression:', hist.filter((h) => [2, 4, 6, 8, 11, 14, 17, 20, 23, 26].includes(h.k)).map((h) => `k${h.k}:★${h.star}(pol${h.police},swat${h.swat},mil${h.soldier},sf${h.special},us${h.usforce},heli${h.helis})`).join(' | '));
  check(at(2).star === 1 && at(4).star === 2 && at(6).star === 3 && at(8).star === 4, `별이 1에서 멈추지 않고 상승: 2명★1 → 4명★2 → 6명★3 → 8명★4`);
  check(at(11).star === 5 && at(14).star === 6 && at(17).star === 7 && at(20).star === 8 && at(23).star === 9 && at(26).star === 10, `★5(11명) → ★6(14) → ★7(17) → ★8(20) → ★9(23) → ★10(26) 도달`);
  check(at(2).police === 6 && at(4).police === 8, `★1 경찰 ${at(2).police}명 → ★2 경찰 ${at(4).police}명`);
  check(at(6).swat === 5 && tot(at(6)) === 13, `★3 특수경찰(SWAT) ${at(6).swat}명 추가 (합계 ${tot(at(6))}명)`);
  check(at(11).soldier === 6 && at(11).helis === 1, `★5 군인 ${at(11).soldier}명 + 헬리콥터 ${at(11).helis}대`);
  check(at(17).special === 6, `★7 특수부대 ${at(17).special}명 추가`);
  check(at(26).usforce === 8 && at(26).helis === 2 && tot(at(26)) === 26, `★10 특수미군부대 ${at(26).usforce}명 + 헬리콥터 ${at(26).helis}대 · 동시 병력 상한 26명 (실제 ${tot(at(26))}명)`);
  const unitKO = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox;
    const u = sb.agents.find((a) => a.kind === 'swat' && a.alive) || sb.agents.find((a) => a.unitDef && a.alive);
    if (!u) return null;
    const s0 = sb.wanted.score, kind = u.kind; sb.wanted.quietT = 5;
    for (let i = 0; i < 16 && u.alive; i++) { const n = u.rd.node('chest'); sb.applyHit(u, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 60, impulse: 6, up: 0, radius: 0.3, source: 'test', noCrit: true, part: 'body' }); }
    const evs = sb.drainEvents(); g.handleEvents(evs);
    return { kind, dead: !u.alive, s0: +s0.toFixed(2), s1: +sb.wanted.score.toFixed(2), q1: sb.wanted.quietT, star: sb.wanted.star };
  });
  check(!!unitKO && unitKO.dead && unitKO.s1 > unitKO.s0 && unitKO.q1 === 0, `출동 병력(${unitKO?.kind}) KO → 지명수배 점수 상승 (${unitKO?.s0} → ${unitKO?.s1} · 감쇠 타이머 초기화)`);
  await p.waitForTimeout(500); await shot('v7-wanted');
}

section('6. 콘솔/페이지 오류');
check(errs.length === 0, `콘솔·페이지 오류 ${errs.length}건`);

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
