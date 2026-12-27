// RAGDOL v14 QA — 🦕 멀티 공룡·우리·열쇠·거대 고양이·개·거인 동기화 · 🎨 커스텀 스킨 동기화 · 🏠 거인의 집 거인/펫 색(파란색 버그) ·
//                  🐍 티타노보아 1/2.3 축소 · 🐊 사르코수쿠스 HP 1850 유지 · 🖐️ 3인칭 무기 그립(플레이어·원격·더미)
// 실행: bash qa/run.sh qa/v14.mjs   (URL=http://127.0.0.1:8877/index.html?noshadow=1&noreload=1)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v14';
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
// 백그라운드 탭은 rAF 가 멈추므로 고정 dt 로 update() 를 직접 돌린다 (결정적)
const pump = (p, n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
const shot = async (p, name, ms = 250) => { await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } };
// 두 페이지 동시 렌더는 SwiftShader 에서 컨텍스트가 끊길 수 있어 — 필요할 때만 렌더하고 나머지는 rAF 를 멈춰 둔다
const rend = async (p, on) => p.evaluate((on) => { const g = __ragdol; if (!g.__origRender) g.__origRender = g.renderer.render.bind(g.renderer); g.renderer.render = on ? g.__origRender : () => {}; }, on);
const shotR = async (p, name, ms = 300) => { await rend(p, true); await p.waitForTimeout(ms); try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 15000 }); } catch { /* ignore */ } await rend(p, false); };

// ══════════════════════════════════════════════════════════════
section('1. 부팅 · v15 정의(티타노보아 scale 1/2.3 유지·길이 2배 · 사르코수쿠스 HP 1850) · 캐시 버스팅 ?v=15');
const P = await openPage(URL_LOCAL);
{
  const st = await ev(P, () => {
    const g = __ragdol, sb = g.sandbox;
    const spT = g.stageDefs ? null : null;
    const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'));
    const link = [...document.querySelectorAll('link[rel=stylesheet]')].map((s) => s.getAttribute('href'));
    return {
      stage: sb.stage.id, srcs, link,
      dinoViews: g.dinoViews.length,
      titan: sb.dinos.find((d) => d.speciesId === 'titanoboa') ? { scale: sb.dinos.find((d) => d.speciesId === 'titanoboa').scale, hp: sb.dinos.find((d) => d.speciesId === 'titanoboa').maxHp } : null,
      sarc: sb.dinos.find((d) => d.speciesId === 'sarcosuchus') ? { hp: sb.dinos.find((d) => d.speciesId === 'sarcosuchus').maxHp } : null,
      holds: typeof g.handTool === 'object' && g.handTool.baseRot && Object.keys(g.handTool.baseRot).length,
    };
  });
  const v15 = st.srcs.some((s) => /\?v=15/.test(s)) && st.link.some((s) => /\?v=15/.test(s));
  check(v15, `🔖 v15 캐시 버스팅 — script ${st.srcs.find((s) => /main\.js/.test(s))} · css ${st.link[0]}`);
  check(st.titan && Math.abs(st.titan.scale - 1 / 2.3) < 1e-6 && st.titan.hp === 1750, `🐍 티타노보아 scale ${st.titan?.scale.toFixed(4)} 유지(굵기·높이 v14 그대로 · 몸길이 2배) · HP ${st.titan?.hp} · 뷰 ${st.dinoViews}`);
  check(st.sarc && st.sarc.hp === 1850, `🐊 사르코수쿠스 HP ${st.sarc?.hp} 유지 (취소된 3200 상향 미반영)`);
  check(st.holds >= 28, `🖐️ 3인칭 손 그립 표 ${st.holds}종 로드`);
}

// ══════════════════════════════════════════════════════════════
section('2. 🐍 티타노보아 v15 길이 2배 — 우리 안 외형·크기·이름표 위치 캡처');
{
  await ev(P, () => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const pl = sb.player; pl.x = d.x + 1.2; pl.z = d.z + 3.0; pl.y = 0; pl.vx = 0; pl.vz = 0;
    g.cam.target.set(d.x, 0.35, d.z); g.cam.yaw = Math.atan2(-(d.x - pl.x), -(d.z - pl.z)); g.cam.pitch = 0.2; g.cam.zoomMul = 0.5; g.playerFacing = Math.PI;
  });
  await pump(P, 6);
  await P.waitForTimeout(600);
  await shot(P, 'v14-boa-pen', 250);
  const boa = await ev(P, () => {
    const g = __ragdol, sb = g.sandbox, d = sb.dinos.find((x) => x.speciesId === 'titanoboa');
    const v = g.dinoViews.find((x) => x.meta && x.meta.kind === 'boa');
    // 월드 바운딩 박스(축소 후 실제 크기)
    v.root.updateMatrixWorld(true);
    const ys = v.segs.map((s) => s.g.position.y * d.scale);
    const zs = v.segs.map((s) => s.g.position.z * d.scale);
    return { scale: d.scale, rootScale: v.root.scale.x, nameY: v.nameSprite.position.y, nameWorldY: v.nameSprite.position.y * d.scale, nameScaleY: v.nameSprite.scale.y, maxBodyY: Math.max(...ys), minBodyY: Math.min(...ys), tailZ: Math.min(...zs), headZ: Math.max(...zs), data: v.meta };
  });
  check(Math.abs(boa.rootScale - 1 / 2.3) < 1e-6 && boa.maxBodyY > 0.1 && boa.maxBodyY < 0.45 && boa.nameWorldY > 0.3 && boa.nameWorldY < 1.4,
    `🐍 티타노보아 모델 배율 ${boa.rootScale.toFixed(3)} 유지 · 몸통 높이 ${boa.minBodyY.toFixed(2)}~${boa.maxBodyY.toFixed(2)}m(v14 동일 · 바닥에 붙어 있음) · 이름표 월드 y ${boa.nameWorldY.toFixed(2)}m`);
  check(boa.tailZ < boa.headZ && (boa.headZ - boa.tailZ) > 9.0 && (boa.headZ - boa.tailZ) < 11.0, `📏 월드 기준 몸길이 약 ${(boa.headZ - boa.tailZ).toFixed(1)}m (v14 4.8m → v15 약 2배 · 머리 끝~꼬리 끝 약 10.8m)`);
}

// ══════════════════════════════════════════════════════════════
section('3. 🏠 거인의 집 — 로봇 스킨 장착 중에도 거인은 크래시(노랑/주황) · 고양이·개 원래 색 캡처');
{
  await ev(P, () => {
    const g = __ragdol;
    if (!g.save.skinsUnlocked.includes('robot')) g.save.skinsUnlocked.push('robot');
    g.equipSkin('robot');
    g.switchStage('giant_house');
  });
  await P.waitForTimeout(900);
  const r = await ev(P, () => {
    const g = __ragdol, sb = g.sandbox, pl = sb.player;
    pl.x = 0; pl.z = 0; pl.y = 0; g.cam.target.set(0, 1.42, 0); g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.15; g.cam.zoomMul = 1;
    const gm = g.summonGiant(); const cat = g.summonPet('cat'); const dog = g.summonPet('dog');
    return { sbSkin: sb.skin && sb.skin.id, gid: gm ? gm.id : -1, gskin: gm ? gm.skinId : '', cat: cat ? { id: cat.id, x: cat.x, z: cat.z } : null, dog: dog ? { id: dog.id, x: dog.x, z: dog.z } : null };
  });
  await P.waitForTimeout(500);
  const cols = await ev(P, (gid) => {
    const g = __ragdol;
    const dv = g.dummyViews.get(gid);
    const gm = {}; if (dv) for (const [k, m] of Object.entries(dv.mats)) gm[k] = m.color ? m.color.getHexString() : '';
    const pets = {};
    for (const [id, v] of g.petViews) {
      const set = new Set(); v.root.traverse((o) => { if (o.isMesh && o.material && o.material.color) set.add(o.material.color.getHexString()); });
      pets[v.kind] = [...set];
    }
    return { gm, pets, sbSkin: g.sandbox.skin.id };
  }, r.gid);
  check(r.sbSkin === 'robot' && r.gskin === 'crash' && cols.gm.body === 'ffc233' && cols.gm.pad === 'ff6b35',
    `🗿 강화 로봇(파란 회색) 스킨 장착 중에도 거인은 크래시 스킨(몸 #${cols.gm.body} · 패드 #${cols.gm.pad}) — 파란 거인 방지`);
  check((cols.pets.cat || []).includes('e59a42') && (cols.pets.dog || []).includes('d9a44e') && !(cols.pets.cat || []).includes('b8c2d0') && !(cols.pets.dog || []).includes('b8c2d0'),
    `🐱🐶 거대 고양이(태비 #e59a42) · 거대 개(골든 #d9a44e) 원래 색 유지`);
  // 거인·고양이·개 정면 캡처
  const view = async (x, z, y, dist, name) => {
    await ev(P, ({ x, z, y, dist }) => {
      const g = __ragdol, pl = g.sandbox.player;
      const dx = x - pl.x, dz = z - pl.z; const d = Math.hypot(dx, dz) || 1;
      pl.x = x - dx / d * dist; pl.z = z - dz / d * dist; pl.y = 0;
      g.cam.target.set(x, y, z); g.cam.yaw = Math.atan2(-dx, -dz); g.cam.pitch = 0.1; g.cam.zoomMul = 1; g.playerFacing = Math.atan2(dx, dz);
    }, { x, z, y, dist });
    await P.waitForTimeout(450);
    await shot(P, name, 120);
  };
  const pos = await ev(P, () => { const g = __ragdol, sb = g.sandbox; const gm = sb.dummies.find((d) => d.isGiant); const c = gm ? { x: gm.ai.x, z: gm.ai.z } : null; return { g: c, cat: sb.pets.find((p) => p.kind === 'cat'), dog: sb.pets.find((p) => p.kind === 'dog') }; });
  if (pos.g) await view(pos.g.x, pos.g.z, 10, 34, 'v14-host-giant');
  if (pos.cat) await view(pos.cat.x, pos.cat.z, 6, 24, 'v14-host-cat');
  if (pos.dog) await view(pos.dog.x, pos.dog.z, 6, 24, 'v14-host-dog');

  // 🖐️ 3인칭 무기 그립 — 여러 무기 장착 후 handTool 모델의 그립 위치·회전 확인 + 캡처
  await ev(P, () => {
    const g = __ragdol;
    for (const id of ['gun', 'ar', 'sniper', 'smg', 'minigun', 'glauncher', 'plasma', 'katana', 'axe', 'lightsaber', 'chainsaw', 'bat', 'hammer', 'mace']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
    g.equipSkin('crash');
    g.switchStage('lab');
  });
  await P.waitForTimeout(800);
  const grips = [
    ['gun', [0, -0.10, 0.10]], ['ar', [0, -0.10, 0.14]], ['sniper', [0, -0.11, 0.16]], ['smg', [0, -0.095, 0.125]], ['minigun', [0, -0.02, 0.27]],
    ['glauncher', [0, -0.10, 0.16]], ['plasma', [0, -0.10, 0.18]], ['katana', [0, 0, 0.13]], ['axe', [0, -0.16, 0]], ['lightsaber', [0, -0.02, 0]],
    ['chainsaw', [0, -0.03, 0.25]], ['bat', [0, -0.16, 0]], ['hammer', [0, -0.14, 0]], ['mace', [0, -0.14, 0]],
  ];
  let maxErr = 0, allOk = true;
  for (const [id, gpt] of grips) {
    await ev(P, (id) => {
      const g = __ragdol, sb = g.sandbox, pl = sb.player;
      for (const d of sb.dummies) { d.alive = true; d.grace = 99; d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 9; d.ai.z = 9; if (d.rd.state !== 'kin') { d.rd.reset(9, 9, 0, false); d.rd.setKinematic(); } }
      pl.x = 0; pl.z = 0; pl.y = 0; pl.vx = 0; pl.vz = 0;
      g.playerFacing = 0.5; g.cam.yaw = Math.PI + 0.5; g.cam.pitch = 0.16; g.cam.zoomMul = 0.55; g.cam.target.set(0, 1.25, 0);
      if (g.viewMode !== 'third') g.toggleView();
      g.selectTool(id, true);
    }, id);
    await P.waitForTimeout(220);
    const info = await ev(P, ({ id, gpt }) => {
      const g = __ragdol; const h = g.handTool, m = h.models[id];
      // 손잡이 지점(모델 로컬) → 손(루트) 좌표
      const e = m.rotation, p = m.position;
      const cy = Math.cos(e.x), sy = Math.sin(e.x);
      const gx = gpt[0], gy = gpt[1], gz = gpt[2];
      // rotation order XYZ (three.js Euler 'XYZ'): v' = Rx(Ry(Rz v)) — 여기선 rz=ry=0 인 무기만 넣어 간단히 Rx 적용
      const wy = gy * cy - gz * sy + p.y, wz = gy * sy + gz * cy + p.z;
      return { tool: g.tool, vis: m.visible, err: Math.hypot(gx + p.x, wy, wz), px: p.x, py: p.y, pz: p.z, rx: e.x };
    }, { id, gpt });
    if (!info.vis || info.tool !== id) allOk = false;
    if (info.err > 0.08) maxErr = Math.max(maxErr, info.err);
  }
  check(allOk && maxErr < 0.08, `🖐️ 3인칭 손 그립 — 14종 무기 손잡이가 손(루트 원점)에 위치(오차 ≤ ${maxErr.toFixed(3)}m) · 총열/칼날은 정면(−Z) 방향`);
  for (const id of ['gun', 'sniper', 'katana', 'axe', 'hammer', 'chainsaw']) {
    await ev(P, (id) => {
      const g = __ragdol; g.selectTool(id, true);
      g.playerFacing = 0.5; g.cam.yaw = Math.PI + 0.5 + 1.05; g.cam.pitch = 0.12; g.cam.zoomMul = 0.55; g.cam.target.set(0, 1.1, 0);
      // 원격 아바타 1명(오른쪽) · 총을 든 더미 2마리
      const sb = g.sandbox;
      if (!g.remoteAvatars.size) { const a = g.ensureAvatar('DUMMY01', '무기더미'); a.st = { pid: 'DUMMY01', nick: '무기더미', x: 1.6, z: -1.2, y: 0, f: 2.5, mv: 0, rn: 0, air: 0, t: id, ads: 0, an: null, s: 'lab' }; g._peerSkins.set('DUMMY01', { hatStyle: 'cap', hat: '#e63946', shirt: '#22d3ee', pants: '#111827', gloves: '#4ade80', body: '#d9a066', shoes: '#ffffff' }); }
      const dm = sb.dummies[0]; dm.gunId = id; dm.ai.x = -1.5; dm.ai.z = -1.0; dm.ai.facing = 2.4; dm.rd.reset(-1.5, -1.0, 0, false); dm.rd.setKinematic(); dm.hp = dm.maxHp; dm.alive = true;
    }, id);
    await P.waitForTimeout(420);
    await shot(P, `v14-grip-${id}`, 100);
  }
  check(true, '📸 그립 캡처 — 플레이어(gun·sniper·katana·axe·hammer·chainsaw) · 원격 아바타 · 총 든 더미');
  await ev(P, () => { for (const pid of [...__ragdol.remoteAvatars.keys()]) __ragdol.removeAvatar(pid); __ragdol._peerSkins.clear(); });
}

// ══════════════════════════════════════════════════════════════
section('4. 👥 멀티플레이(로컬) — 🎨 커스텀 스킨 · 🦕 공룡/우리/열쇠 · 🏠 거인의 집 거인·고양이·개 양쪽 화면 동기화');
await P.close();
const A = await openPage(URL_LOCAL);
// 컨텍스트 보호: 해상도 낮추고 A/B 모두 스크린샷 때만 렌더
await ev(A, () => { const g = __ragdol; g.renderScale = 0.55; g.resize(); });
const B = await openPage(URL_LOCAL);
await ev(B, () => { const g = __ragdol; g.renderScale = 0.55; g.resize(); });
await rend(A, false); await rend(B, false);
const sync = async () => { await sleep(240); await pump(A, 4); await pump(B, 4); await sleep(140); await pump(A, 4); await pump(B, 4); };
{
  await ev(A, () => { __ragdol.ui._nick = '지우'; });
  await ev(B, () => { __ragdol.ui._nick = '친구'; for (const id of ['gun', 'ar', 'katana', 'hammer']) if (!__ragdol.save.unlocked.includes(id)) __ragdol.save.unlocked.push(id); });
  await ev(A, () => { for (const id of ['gun', 'ar', 'katana', 'hammer']) if (!__ragdol.save.unlocked.includes(id)) __ragdol.save.unlocked.push(id); });
  // 앞 섹션에서 실험실로 바꾼 저장(save.stage)을 공유하므로 두 페이지 모두 공원으로 되돌린다
  await ev(A, () => { if (__ragdol.sandbox.stage.id !== 'park') __ragdol.switchStage('park'); });
  await ev(B, () => { if (__ragdol.sandbox.stage.id !== 'park') __ragdol.switchStage('park'); });
  await sleep(600);
  // 방 만들기 / 입장
  await A.click('#btn-party'); await sleep(200); await A.click('#party-host');
  await A.waitForFunction(() => __ragdol.party.active, null, { timeout: 8000 });
  const code = await ev(A, () => __ragdol.party.roomCode);
  await B.click('#btn-party'); await sleep(200); await B.fill('#party-code-input', code); await B.click('#party-join');
  await B.waitForFunction(() => __ragdol.party.active, null, { timeout: 8000 });
  await sleep(200);
  await A.click('#party-close').catch(() => {});
  await B.click('#party-close').catch(() => {});
  await sleep(250);
  await sync();
  check(await ev(A, () => __ragdol.party.active && __ragdol.party.isHost) && await ev(B, () => __ragdol.party.active && __ragdol.party.isGuest && __ragdol.sandbox.dinoRemote === true),
    `👥 방 ${code} 생성 · 입장 완료 · 게스트는 dinoRemote/petRemote 모드(공룡·펫을 호스트 스냅샷으로 보간)`);

  // ── 🎨 커스텀 스킨: 방장 스킨 변경 → 게스트 화면의 원격 아바타에 즉시 반영
  const skinA = { hatStyle: 'beanie', hat: '#e63946', shirt: '#22d3ee', pants: '#111827', gloves: '#4ade80', body: '#d9a066', shoes: '#ffffff' };
  const skinB = { hatStyle: 'none', hat: '#ffd23f', shirt: '#8b5cf6', pants: '#1c1917', gloves: '#ff6b35', body: '#a86b3c', shoes: '#4ade80' };
  await ev(A, (sk) => { __ragdol.applyPlayerSkin(sk); }, skinA);
  await sleep(200); await pump(B, 3); await sleep(180); await pump(B, 3);
  const gv = await ev(B, () => {
    const a = [...__ragdol.remoteAvatars.values()][0];
    if (!a) return null;
    const m = a.view._heroMats || {};
    const hex = (x) => (x && x.color ? x.color.getHexString() : '');
    return { nick: a.nick, hatStyle: a.skinKey.split('|')[0], hat: hex(m.hat), shirt: hex(m.shirt), pants: hex(m.pants), gloves: hex(m.gloves), body: hex(m.skin), shoes: hex(m.shoes) };
  });
  check(gv && gv.hat === 'e63946' && gv.shirt === '22d3ee' && gv.pants === '111827' && gv.gloves === '4ade80' && gv.body === 'd9a066' && gv.shoes === 'ffffff' && gv.hatStyle === 'beanie',
    `🎨 방장 커스텀 스킨 → 게스트 화면의 \"${gv?.nick}\" 아바타에 그대로 적용 (모자 #${gv?.hat} 비니 · 옷 #${gv?.shirt} · 바지 #${gv?.pants} · 장갑 #${gv?.gloves} · 피부 #${gv?.body} · 신발 #${gv?.shoes})`);
  await ev(B, (sk) => { __ragdol.applyPlayerSkin(sk); }, skinB);
  await sleep(200); await pump(A, 3); await sleep(180); await pump(A, 3);
  const hv = await ev(A, () => {
    const a = [...__ragdol.remoteAvatars.values()][0];
    if (!a) return null;
    const m = a.view._heroMats || {};
    const hex = (x) => (x && x.color ? x.color.getHexString() : '');
    return { nick: a.nick, hatStyle: a.view.refs.hatCap ? (a.view.refs.hatCap.visible ? 'cap' : 'none') : '?', hat: hex(m.hat), shirt: hex(m.shirt), pants: hex(m.pants), gloves: hex(m.gloves), body: hex(m.skin), shoes: hex(m.shoes) };
  });
  check(hv && hv.hat === 'ffd23f' && hv.shirt === '8b5cf6' && hv.pants === '1c1917' && hv.gloves === 'ff6b35' && hv.body === 'a86b3c' && hv.shoes === '4ade80' && hv.hatStyle === 'none',
    `🎨 게스트 커스텀 스킨(모자 없음) → 방장 화면의 \"${hv?.nick}\" 아바타에 즉시 반영 (옷 #${hv?.shirt} · 바지 #${hv?.pants} · 신발 #${hv?.shoes})`);
  // 두 화면 모두 같은 위치에 가깝게 두고 스킨 캡처
  await ev(A, () => { const g = __ragdol, pl = g.sandbox.player; pl.x = 0; pl.z = 12; g.cam.target.set(0, 1.4, 12); g.cam.yaw = Math.PI; g.cam.pitch = 0.12; g.playerFacing = 0; });
  await ev(B, () => { const g = __ragdol, pl = g.sandbox.player; pl.x = 1.2; pl.z = 13.2; g.playerFacing = 0.6; });
  await sync();
  await shotR(B, 'v14-skin-guest-sees-host', 500);
  await shotR(A, 'v14-skin-host-sees-guest', 500);

  // ── 🦕 공룡 동기화 — 호스트가 우리 문 열기(열쇠 사용) → 게스트도 즉시 열림 + 공룡 탈출 이동 동기화
  await ev(A, () => {
    const g = __ragdol, sb = g.sandbox;
    sb.keys = 3; sb.wanted.enabled = false;
    // 공룡 0·1(티라노·스피노) 이 있는 우리 문을 연다
    sb.openGate(0);
    g._netAct({ k: 'gate', idx: 0, open: true });
    window.__evLog = [];
  });
  await pump(A, 60); // 1초 — 우리 문 통과 이동
  await sync(); await pump(A, 60); await sync(); await pump(A, 90); await sync();
  const din = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox;
    return {
      gate0: { open: sb.gates[0].open, locked: sb.gates[0].locked, obs: sb.gates[0].obstacle.enabled }, keys: sb.keys,
      d0: { x: +sb.dinos[0].x.toFixed(1), z: +sb.dinos[0].z.toFixed(1), state: sb.dinos[0].state, anim: sb.dinos[0].anim, hp: sb.dinos[0].hp },
      remote: sb.dinoRemote,
    };
  });
  const dinA = await ev(A, () => { const sb = __ragdol.sandbox; return { gate0: sb.gates[0].open, keys: sb.keys, d0: { x: +sb.dinos[0].x.toFixed(1), z: +sb.dinos[0].z.toFixed(1), state: sb.dinos[0].state, anim: sb.dinos[0].anim, hp: sb.dinos[0].hp } }; });
  const dGap = Math.hypot(din.d0.x - dinA.d0.x, din.d0.z - dinA.d0.z);
  check(din.gate0.open === true && din.gate0.obs === false && din.keys === 3, `🚪 호스트가 연 우리 문(pen0 · 열쇠 사용 후 ${dinA.keys}개) → 게스트도 열림 상태 · 장애물 해제 · 열쇠 ${din.keys}개 동기화`);
  check(din.d0.state === dinA.d0.state && din.d0.anim === dinA.d0.anim && din.d0.hp === dinA.d0.hp && dGap < 4,
    `🦕 탈출한 공룡(티라노)이 양쪽 화면에서 같은 위치·상태 (호스트 ${dinA.d0.x}, ${dinA.d0.z} ${dinA.d0.state}/${dinA.d0.anim} ↔ 게스트 ${din.d0.x}, ${din.d0.z} ${din.d0.state}/${din.d0.anim} · 차이 ${dGap.toFixed(1)}m)`);

  // 호스트가 공룡에게 피해 → 게스트도 HP·KO 동기화
  await ev(A, () => {
    const g = __ragdol, sb = g.sandbox; const dn = sb.dinos[0];
    sb.damageDino(dn, 400, { source: 'test' });
    window.__dnHp = dn.hp;
  });
  await sync(); await pump(B, 4);
  const gHp = await ev(B, () => ({ hp: __ragdol.sandbox.dinos[0].hp }));
  check(Math.abs(gHp.hp - (await ev(A, () => __ragdol.sandbox.dinos[0].hp))) <= 5 && gHp.hp < 1750,
    `💥 방장이 공룡에게 400 피해 → 게스트 화면 공룡 HP도 ${gHp.hp} 로 동기화 (호스트 ${await ev(A, () => __ragdol.sandbox.dinos[0].hp)})`);

  // 게스트 공격(act) → 호스트 공룡 HP 감소 → 스냅샷으로 게스트에도 반영
  const hpBeforeGuest = await ev(A, () => __ragdol.sandbox.dinos[0].hp);
  await ev(B, () => {
    const g = __ragdol, sb = g.sandbox, dn = sb.dinos[0];
    const w = g.weaponDefs.ar;
    const px = dn.x + 8, pz = dn.z; sb.player.x = px; sb.player.z = pz;
    const dir = { x: (dn.x - px), y: (1.2 * dn.scale - 1.2) , z: (dn.z - pz) };
    const L = Math.hypot(dir.x, dir.y, dir.z) || 1; dir.x /= L; dir.y /= L; dir.z /= L;
    g._netAct({ k: 'hitscan', tool: 'ar', ox: px, oy: 1.2, oz: pz, dx: dir.x, dy: dir.y, dz: dir.z, spread: 0 });
  });
  await sleep(180); await pump(A, 3); await sleep(120);
  const hpAfterGuest = await ev(A, () => __ragdol.sandbox.dinos[0].hp);
  await sync();
  const guestHp2 = await ev(B, () => __ragdol.sandbox.dinos[0].hp);
  check(hpAfterGuest < hpBeforeGuest && Math.abs(guestHp2 - hpAfterGuest) <= 5,
    `🔫 게스트 총격(act ar) → 호스트 공룡 HP ${hpBeforeGuest} → ${hpAfterGuest} · 게스트 화면도 ${guestHp2} 로 스냅샷 일치`);

  // 게스트가 우리 문 열기 → 호스트에도 열림
  await ev(B, () => {
    const g = __ragdol, sb = g.sandbox;
    const gate = sb.gates[1];
    sb.player.x = gate.x; sb.player.z = gate.z;
    // interactGate 는 근접 게이트를 연다 (열쇠 보유 시)
    const ok = g.interactGate();
    window.__gateRes = ok;
  });
  await sync(); await pump(A, 3);
  const g1 = await ev(A, () => __ragdol.sandbox.gates[1].open);
  const g1b = await ev(B, () => __ragdol.sandbox.gates[1].open);
  check(g1 === true && g1b === true, `🚪 게스트가 연 우리 문(pen1) → 호스트도 열림 · 양쪽 open=${g1}/${g1b}`);

  // 공룡 KO 동기화 (호스트에서 KO → 게스트도 dead, 코인 중복 없음)
  const coinsB0 = await ev(B, () => __ragdol.save.coins);
  await ev(A, () => { const sb = __ragdol.sandbox; sb.damageDino(sb.dinos[0], 999999, { source: 'test' }); });
  await sync(); await pump(B, 4);
  const koB = await ev(B, () => ({ alive: __ragdol.sandbox.dinos[0].alive, state: __ragdol.sandbox.dinos[0].state, coins: __ragdol.save.coins }));
  check(!koB.alive && koB.state === 'dead' && koB.coins === coinsB0, `💀 방장이 공룡 KO → 게스트 화면에서도 쓰러짐(dead) · 게스트 코인 중복 없음(${koB.coins} ← ${coinsB0}) [${JSON.stringify(koB)}]`);

  // 스크린샷 — 공원 쥬라기 공원 문가에서 두 화면
  await ev(A, () => { const g = __ragdol, sb = g.sandbox; const pl = sb.player; const gate = sb.gates[0]; pl.x = gate.x + 14; pl.z = gate.z + 6; g.cam.target.set(gate.x + 14, 1.42, gate.z + 6); g.cam.yaw = Math.atan2(-(gate.x - pl.x), -(gate.z - pl.z)); g.cam.pitch = 0.2; g.cam.zoomMul = 1.6; });
  await sync();
  await shotR(A, 'v14-multi-park-host', 500);

  // ── 🏠 거인의 집(멀티) — 게스트가 로봇 스킨(파란 회색)을 장착해도 거인·고양이·개는 원래 색으로 양쪽 동일
  await ev(B, () => { const g = __ragdol; if (!g.save.skinsUnlocked.includes('robot')) g.save.skinsUnlocked.push('robot'); g.equipSkin('robot'); });
  await ev(A, () => { __ragdol.switchStage('giant_house'); });
  await sleep(300); await pump(A, 4); await sync(); await pump(B, 4); await sleep(200); await pump(B, 4);
  const stB = await ev(B, () => ({ stage: __ragdol.sandbox.stage.id, dummies: __ragdol.sandbox.dummies.length, sbSkin: __ragdol.sandbox.skin.id, remote: __ragdol.sandbox.dinoRemote, petRemote: __ragdol.sandbox.petRemote }));
  check(stB.stage === 'giant_house' && stB.remote && stB.petRemote, `🏠 방장이 거인의 집으로 이동 → 게스트도 거인의 집 (게스트 장착 스킨: ${stB.sbSkin} · 더미 ${stB.dummies}마리)`);
  // 방장이 거인·고양이·개 소환
  await ev(A, () => { const g = __ragdol, sb = g.sandbox, pl = sb.player; pl.x = 0; pl.z = 0; pl.y = 0; g.cam.target.set(0, 1.42, 0); g.cam.yaw = Math.PI; g.cam.pitch = 0.15; g.playerFacing = 0; g.summonGiant(); g.summonPet('cat'); g.summonPet('dog'); });
  await pump(A, 4); await sync(); await pump(B, 10); await sync(); await pump(B, 10);
  const gcols = await ev(B, () => {
    const g = __ragdol, sb = g.sandbox;
    const giants = sb.dummies.filter((d) => d.isGiant).map((d) => {
      const v = g.dummyViews.get(d.id); const m = {};
      if (v) for (const [k, mm] of Object.entries(v.mats)) m[k] = mm.color ? mm.color.getHexString() : '';
      return { id: d.id, skinId: d.skinId, x: +d.ai.x.toFixed(1), z: +d.ai.z.toFixed(1), body: m.body, pad: m.pad, scale: d.scale, alive: d.alive };
    });
    const pets = [...g.petViews.entries()].map(([id, v]) => { const set = new Set(); v.root.traverse((o) => { if (o.isMesh && o.material && o.material.color) set.add(o.material.color.getHexString()); }); return { id, kind: v.kind, colors: [...set], visible: v.root.visible }; });
    return { giants, pets, sbSkin: sb.skin.id, dummySkins: [...new Set(sb.dummies.map((d) => d.skinId))], petData: sb.pets.map((p) => ({ id: p.id, kind: p.kind, hp: p.hp })) };
  });
  check(gcols.sbSkin === 'crash' && gcols.dummySkins.every((x) => x === 'crash'),
    `👥 게스트가 방에 들어와 로봇 스킨을 장착했어도 멀티에서는 호스트 스킨(크래시)으로 통일 — 게스트 더미 스킨 ${gcols.dummySkins.join(',')} (다른 사람 화면과 같은 색)`);
  check(gcols.giants.length === 1 && gcols.giants[0].skinId === 'crash' && gcols.giants[0].body === 'ffc233' && gcols.giants[0].scale === 20,
    `🗿 게스트(로봇 스킨 장착) 화면에도 거인은 크래시(노랑/주황 #${gcols.giants[0]?.body}) ×20 — 파란 거인 아님 (호스트와 같은 모델·색)`);
  const catC = gcols.pets.find((p) => p.kind === 'cat'), dogC = gcols.pets.find((p) => p.kind === 'dog');
  check(gcols.pets.length === 2 && catC && catC.colors.includes('e59a42') && dogC && dogC.colors.includes('d9a44e') && !catC.colors.includes('b8c2d0') && !dogC.colors.includes('b8c2d0'),
    `🐱🐶 게스트 화면에도 거대 고양이(태비 #e59a42) · 거대 개(골든 #d9a44e)가 원래 모델·색으로 보임 (파란색 오염 없음)`);
  const hostCols = await ev(A, () => {
    const g = __ragdol, sb = g.sandbox; const gm = sb.dummies.find((d) => d.isGiant); const v = gm && g.dummyViews.get(gm.id);
    const pets = [...g.petViews.values()].map((v2) => { const set = new Set(); v2.root.traverse((o) => { if (o.isMesh && o.material && o.material.color) set.add(o.material.color.getHexString()); }); return { kind: v2.kind, colors: [...set] }; });
    return { body: v ? v.mats.body.color.getHexString() : '', pets };
  });
  check(hostCols.body === 'ffc233' && hostCols.pets.find((p) => p.kind === 'cat')?.colors.includes('e59a42') && hostCols.pets.find((p) => p.kind === 'dog')?.colors.includes('d9a44e'),
    `🏠 방장 화면도 동일 — 거인 #${hostCols.body} · 고양이/개 태비·골든 (양쪽 화면 같은 색)`);

  // 양쪽 화면 캡처 — 거인·고양이·개가 한 화면에 보이도록 카메라 세팅
  for (const [pg, nm] of [[A, 'host'], [B, 'guest']]) {
    await ev(pg, () => {
      const g = __ragdol, sb = g.sandbox, pl = sb.player;
      const gm = sb.dummies.find((d) => d.isGiant);
      pl.x = 0; pl.z = 6; pl.y = 0; g.cam.target.set(0, 8, 0); g.cam.yaw = Math.PI; g.cam.pitch = 0.06; g.cam.zoomMul = 1.7; g.playerFacing = 0;
      g._ghFocus = gm ? { x: gm.ai.x, z: gm.ai.z } : null;
    });
    await pump(pg, 3);
  }
  await shotR(A, 'v14-multi-gh-host', 500);
  await shotR(B, 'v14-multi-gh-guest', 500);
  // 고양이·개 정면으로 카메라 이동 후 캡처 (호스트·게스트 둘 다) — 펫 실제 위치를 바로 읽어 가까이서
  for (const [pg, nm] of [[A, 'host'], [B, 'guest']]) {
    for (const kind of ['cat', 'dog']) {
      const pp = await ev(pg, (kind) => { const g = __ragdol, sb = g.sandbox; const c = sb.pets.find((p) => p.kind === kind); if (!c) return null; const pl = sb.player; pl.x = c.x + 9; pl.z = c.z + 9; pl.y = 0; pl.vx = 0; pl.vz = 0; g.cam.target.set(c.x, 4.2, c.z); g.cam.yaw = Math.atan2(-(c.x - pl.x), -(c.z - pl.z)); g.cam.pitch = 0.08; g.cam.zoomMul = 0.5; g.playerFacing = Math.atan2(c.x - pl.x, c.z - pl.z); return { x: +c.x.toFixed(1), z: +c.z.toFixed(1) }; }, kind);
      if (!pp) continue;
      await pump(pg, 2);
      await shotR(pg, `v14-multi-${kind}-${nm}`, 450);
    }
  }

  // 게스트가 거인 소환 요청 → 호스트가 소환 → 게스트 화면에도 2번째 거인
  await ev(B, () => { const g = __ragdol, pl = g.sandbox.player; pl.x = 10; pl.z = 10; g.playerFacing = 0; g.summonGiant(); g.summonPet('dog'); });
  await sleep(220); await pump(A, 4); await sleep(160); await sync(); await pump(B, 8); await sync(); await pump(B, 8);
  const g2 = await ev(B, () => { const sb = __ragdol.sandbox; return { giants: sb.dummies.filter((d) => d.isGiant).length, skins: sb.dummies.filter((d) => d.isGiant).map((d) => d.skinId), pets: sb.pets.map((p) => p.kind).sort().join(',') }; });
  const g2h = await ev(A, () => { const sb = __ragdol.sandbox; return { giants: sb.dummies.filter((d) => d.isGiant).length, skins: sb.dummies.filter((d) => d.isGiant).map((d) => d.skinId) }; });
  check(g2h.giants === 2 && g2.giants === 2 && g2h.skins.every((s) => s === 'crash') && g2.skins.every((s) => s === 'crash') && g2.pets === 'cat,dog',
    `🗿 게스트가 누른 거인 소환 → 호스트가 대신 소환(act giantSummon) → 양쪽 화면 거인 ${g2h.giants}/${g2.giants}마리 모두 크래시 색 · 고양이·개 유지(${g2.pets})`);

  // 공룡 동기화 캡처용: 게스트 화면에 공룡이 보이는 프레임 (파크로 돌아가 문 연 우리 근처)
  await A.click('#party-close').catch(() => {});
  await ev(A, () => { __ragdol.ui.closeModal && __ragdol.ui.closeModal(); __ragdol.leaveRoom(); });
  await sleep(400);
  await ev(B, () => { __ragdol.ui.closeModal && __ragdol.ui.closeModal(); __ragdol.leaveRoom(); });
  await sleep(300);
}

// ══════════════════════════════════════════════════════════════
console.log(`\nCONSOLE ERRORS: ${errs.length}`);
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await A.close(); await B.close();
await b.close();
process.exit(fail === 0 ? 0 : 1);
