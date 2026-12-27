// RAGDOL 멀티플레이어 QA — 방 만들기 · 방 코드 접속 · 아바타/공격/스냅샷/스테이지 동기화 · 방 나가기 · 실패 안내 · 공개 MQTT 시도
// 실행: qa/run.sh qa/party.mjs
//  · 같은 브라우저 컨텍스트의 두 페이지가 BroadcastChannel(?net=local) 로 만나 결정적으로 검증한다.
//  · 기본 모드(?net 없음 = 공개 WSS MQTT 중계)도 따로 시도해 성공/실패(친절 안내) 어느 쪽이든 콘솔 오류 0건을 확인한다.
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const OUT = '/workspace/render-local/ragdol-party';
fs.mkdirSync(OUT, { recursive: true });
const BASE = (process.env.BASE || 'http://127.0.0.1:8877/index.html');
const URL_LOCAL = `${BASE}?net=local&noshadow=1&noreload=1`;
const URL_MQTT = `${BASE}?noshadow=1&noreload=1`;
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
const errs = [], envLogs = [];
const openPage = async (url) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => {
    if (m.type() !== 'error' || /favicon/.test(m.text())) return;
    // 이 샌드박스는 외부 WSS 로 나가는 연결이 막혀 있어, 브라우저가 찍는 WebSocket 연결 거부 로그는 앱 오류가 아닌 환경 로그로 따로 센다
    if (/WebSocket connection to 'wss:\/\/broker\./.test(m.text())) { envLogs.push(m.text()); return; }
    errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200));
  });
  await p.goto(url, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  return p;
};
const A = await openPage(URL_LOCAL);
const B = await openPage(URL_LOCAL);
for (const pg of [A, B]) await pg.evaluate(() => { const g = __ragdol; for (const id of ['gun', 'katana', 'sniper', 'ar', 'hammer', 'bat']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.save.coins = 9000; g.ui.refreshAll(); });
const ev = (p, fn, arg) => p.evaluate(fn, arg);
// 백그라운드 탭은 rAF 가 멈추므로, 고정 dt 로 update() 를 직접 돌려 상태를 진행시킨다 (결정적)
const pump = (p, n = 30, dt = 1 / 60) => p.evaluate(({ n, dt }) => { const g = __ragdol; const orig = g.renderer.render; g.renderer.render = () => {}; for (let i = 0; i < n; i++) g.update(dt); g.renderer.render = orig; }, { n, dt });
// 상태 전송 주기(90ms)·스냅샷(220ms) 는 실제 시계 기준 → 잠깐 쉬며 pump 를 섞는다
const sync = async () => { await sleep(130); await pump(A, 3); await pump(B, 3); await sleep(130); await pump(A, 3); await pump(B, 3); };

// 두 페이지가 같은 공원(같은 더미 배치)을 시뮬레이션하는지 — 동기화 검증의 전제
const parkOf = (p) => ev(p, () => ({ n: __ragdol.sandbox.dummies.length, skins: __ragdol.sandbox.dummies.map((d) => d.skinId).join(',') }));
const parkA = await parkOf(A), parkB = await parkOf(B);
check(parkA.n === 82 && parkB.n === 82 && parkA.skins === parkB.skins, `두 클라이언트 모두 같은 공원(더미 ${parkA.n}마리 · 스킨 배치 동일 · v9.1 공원 82마리) — 결정적 시드`);

console.log('\n── 1. 방 만들기 · 방 코드 입장 UI ──');
await ev(A, () => { __ragdol.ui._nick = '지우'; });
await ev(B, () => { __ragdol.ui._nick = '친구'; });
await A.click('#btn-party'); await sleep(250);
check(await ev(A, () => !document.getElementById('party').classList.contains('hidden')), '👥 상단 👥 버튼 → 멀티플레이어 패널 열림');
await A.click('#party-host');
await A.waitForFunction(() => !document.getElementById('party-room').classList.contains('hidden'), null, { timeout: 8000 });
const hostInfo = await ev(A, () => ({ code: document.getElementById('party-code').textContent, count: document.getElementById('party-count').textContent, status: document.getElementById('party-status').textContent, role: __ragdol.party.role, active: __ragdol.party.active, pid: __ragdol.party.pid, nick: document.getElementById('party-players').textContent }));
check(/^[A-Z2-9]{4}$/.test(hostInfo.code) && hostInfo.active && hostInfo.role === 'host' && hostInfo.count === '1명', `🎉 방 만들기 → 4자리 방 코드 ${hostInfo.code} · 접속 인원 ${hostInfo.count} · 상태 "${hostInfo.status}"`);
check(hostInfo.nick.includes('지우') && hostInfo.nick.includes('방장'), `👑 참가자 목록에 방장 표시 (${hostInfo.nick.trim().replace(/\s+/g, ' ')})`);
const CODE = hostInfo.code;

await B.click('#btn-party'); await sleep(250);
await B.fill('#party-code-input', CODE.toLowerCase());
await B.click('#party-join');
await B.waitForFunction(() => !document.getElementById('party-room').classList.contains('hidden'), null, { timeout: 8000 });
await sleep(250);
const guestInfo = await ev(B, () => ({ code: document.getElementById('party-code').textContent, count: document.getElementById('party-count').textContent, status: document.getElementById('party-status').textContent, role: __ragdol.party.role, hostPid: __ragdol.party.hostPid, players: document.getElementById('party-players').textContent }));
check(guestInfo.code === CODE && guestInfo.role === 'guest' && guestInfo.hostPid === hostInfo.pid && guestInfo.count === '2명', `➡️ 방 코드(소문자 입력 "${CODE.toLowerCase()}")로 입장 → ${guestInfo.code} · 접속 인원 ${guestInfo.count} · 상태 "${guestInfo.status}"`);
const aAfter = await ev(A, () => ({ count: document.getElementById('party-count').textContent, players: document.getElementById('party-players').textContent }));
check(aAfter.count === '2명' && aAfter.players.includes('친구') && guestInfo.players.includes('지우'), `👥 양쪽 참가자 목록에 서로 표시 (방장 쪽: ${aAfter.players.trim().replace(/\s+/g, ' ')})`);
// 복사 버튼
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
await A.click('#party-copy'); await sleep(250);
const clipToast = await ev(A, () => document.getElementById('hint').textContent);
check(/복사|방 코드/.test(clipToast), `📋 방 코드 복사 버튼 → "${clipToast.trim()}"`);
await A.screenshot({ path: `${OUT}/p01-party-panel-host.png` });

console.log('\n── 2. 아바타 · 위치 · 무기 동기화 ──');
await ev(A, () => {
  const g = __ragdol, pl = g.sandbox.player;
  // A 를 고정 상태로: 더미 0 바로 앞으로 이동, 총을 들고 조준 자세
  g.attackHeld = false; g.endGrab(false); g.playerAnim = null;
  for (const id of ['gun', 'katana', 'sniper', 'ar']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
  const dm = g.sandbox.dummies[0]; g.sandbox.reviveDummy(dm); dm.hp = dm.maxHp; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.grace = 99;
  if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
  pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.onGround = true;
  g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.2; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
  for (const id of Object.keys(g.cooldowns)) g.cooldowns[id] = 0;
  g.selectTool('gun');
  // 나머지 더미들은 레인에서 멀리 고정 (시선을 가리거나 샷건에 같이 맞지 않게)
  for (let i = 1; i < g.sandbox.dummies.length; i++) { const o = g.sandbox.dummies[i]; const tx = (i % 2 ? 1 : -1) * (30 + (i % 5) * 4), tz = (Math.floor(i / 2) % 2 ? 1 : -1) * (42 + (i % 4) * 4); g.sandbox.reviveDummy(o); o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = tx; o.ai.z = tz; o.rd.reset(tx, tz, 0, false); o.rd.setKinematic(); }
});
await sleep(150); await pump(A, 3); await sleep(360); await pump(A, 3); await sleep(150); await pump(B, 50);
const av = await ev(B, () => { const list = [...__ragdol.remoteAvatars.values()]; const a = list[0]; return { n: list.length, nick: a?.nick, x: a?.x, z: a?.z, visible: a?.view.root.visible, tool: a?.tool, handTool: a?.hand.tool, hasTag: !!a?.tag, report: { px: __ragdol.sandbox.player.x, pz: __ragdol.sandbox.player.z } }; });
check(av.n === 1 && av.nick === '지우' && av.visible && av.hasTag, `🧍 게스트 화면에 방장 아바타 등장 (닉네임 "${av.nick}" · 3D 모델 visible=${av.visible} · 닉네임 태그)`);
check(av.tool === 'gun' && av.handTool === 'gun', `🔫 아바타가 든 무기 동기화 (${av.handTool})`);
check(Math.abs(av.x - 0) < 0.6 && Math.abs(av.z - (-16)) < 0.6, `📍 아바타 위치가 방장 플레이어와 일치 (${av.x.toFixed(2)}, ${av.z.toFixed(2)})`);
await B.screenshot({ path: `${OUT}/p02-guest-avatar.png` });

console.log('\n── 3. 공격 동기화 (게스트 샌드박스에 같은 타격 적용) ──');
// 호스트 스냅샷이 게스트의 더미 위치를 맞춰 준다 (방장이 옮겨 놓은 더미 0 → (-0.62,-14))
const bD0 = await ev(B, () => { const c = __ragdol.sandbox.dummies[0].rd.center(); return { x: +c.x.toFixed(2), z: +c.z.toFixed(2) }; });
const aD0 = await ev(A, () => { const c = __ragdol.sandbox.dummies[0].rd.center(); return { x: +c.x.toFixed(2), z: +c.z.toFixed(2) }; });
const d0Gap = Math.hypot(bD0.x - aD0.x, bD0.z - aD0.z);
check(d0Gap < 4.0, `📸 호스트 스냅샷으로 게스트 더미 위치 보정 (방장 더미0 ${aD0.x}, ${aD0.z} ↔ 게스트 ${bD0.x}, ${bD0.z} · 차이 ${d0Gap.toFixed(1)}m)`);
const hitRes = await ev(B, () => {
  const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
  dm.grace = 99; dm.hp = 100; dm.maxHp = 100; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = -0.62; dm.ai.z = -14;
  if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
  window.__actLog = [];
  const orig = g.applyRemoteAct.bind(g);
  g.applyRemoteAct = (a) => { window.__actLog.push(a.k + ':' + a.tool); return orig(a); };
  return { hp0: dm.hp };
});
const fireInfo = await ev(A, () => {
  // 한 번의 evaluate 안에서 원자적으로: 더미 0 → 레인 고정, 나머지 멀리, 조준 후 샷건 발사
  const g = __ragdol, sb = g.sandbox, orig = g.renderer.render; g.renderer.render = () => {};
  const dm0 = sb.dummies[0]; sb.reviveDummy(dm0); dm0.hp = dm0.maxHp; dm0.ai.state = 'idle'; dm0.ai.waitT = 999; dm0.ai.fleeT = 0; dm0.ai.x = -0.62; dm0.ai.z = -14; dm0.grace = 99;
  dm0.rd.reset(-0.62, -14, 0, false); dm0.rd.setKinematic();
  for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; const tx = (i % 2 ? 1 : -1) * (30 + (i % 5) * 4), tz = (Math.floor(i / 2) % 2 ? 1 : -1) * (42 + (i % 4) * 4); sb.reviveDummy(o); o.ai.state = 'idle'; o.ai.waitT = 999; o.ai.x = tx; o.ai.z = tz; o.rd.reset(tx, tz, 0, false); o.rd.setKinematic(); }
  const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0;
  g.cam.yaw = Math.PI; g.cam.pitch = 0.2; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
  g.selectTool('gun');
  for (let i = 0; i < 3; i++) g.update(1 / 60);
  const info = { aimKind: g.aimInfo && g.aimInfo.kind, aimDummy: g.aimInfo && g.aimInfo.dummy ? g.aimInfo.dummy.id : -1 };
  g.cooldowns.gun = 0; g.fireTool();
  for (let i = 0; i < 12; i++) g.update(1 / 60);
  g.renderer.render = orig;
  return info;
});
// 게스트 세계: act 가 먼저 적용돼 hp 가 깎이고, 곧이어 도착한 최신 호스트 스냅샷(KO)으로 마무리된다
await sleep(150); await pump(B, 10);
const afterAct = await ev(B, () => ({ hp: __ragdol.sandbox.dummies[0].hp, log: window.__actLog.slice(), state: __ragdol.sandbox.dummies[0].rd.state }));
await sleep(260); await pump(A, 3); await sleep(150); await pump(B, 15);
const hitRes2 = await ev(B, () => ({ hp: __ragdol.sandbox.dummies[0].hp, alive: __ragdol.sandbox.dummies[0].alive, log: window.__actLog.slice(), state: __ragdol.sandbox.dummies[0].rd.state }));
check(hitRes2.log.includes('hitscan:gun') && (afterAct.hp < hitRes.hp0 || hitRes2.hp < hitRes.hp0 || !hitRes2.alive), `💥 방장 샷건 발사 → 게스트 쪽 같은 더미에 같은 타격 적용 (act ${hitRes2.log.join(',')} · hp ${hitRes.hp0} → act 직후 ${afterAct.hp.toFixed(0)} · 스냅샷 후 ${hitRes2.alive ? hitRes2.hp.toFixed(0) : 'KO'})`);
// 게스트 → 방장 방향
await ev(A, () => {
  window.__hostAct = [];
  const g = __ragdol; g.onPartyAct = g.party.onAction;
  g.party.onAction = (a) => { window.__hostAct.push(a.k + ':' + a.tool); g.onPartyAct(a); };
  // 방장 쪽 더미 0 도 같은 자리(레인)에서 새 HP 로 (게스트가 베면 방장 쪽에도 같은 타격이 들어가야 한다)
  const sb = g.sandbox, dm = sb.dummies[0];
  sb.reviveDummy(dm); dm.hp = 100; dm.maxHp = 100; dm.grace = 999; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 999;
  if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
});
await ev(B, () => {
  // 게스트도 방장과 똑같은 레인 자세로: 더미 0 → (-0.62,-14) 고정, 플레이어 → (0,-16), +Z 정면
  const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
  sb.reviveDummy(dm); dm.hp = 100; dm.maxHp = 100; dm.grace = 999; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.fleeT = 0; dm.ai.facing = 0;
  dm.ai.x = -0.62; dm.ai.z = -14;
  if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
  const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0;
  g.selectTool('katana'); for (const id of Object.keys(g.cooldowns)) g.cooldowns[id] = 0;
  g.cam.yaw = Math.PI; g.cam.pitch = 0.2; g.cam.zoomMul = 1; g.cam.target.set(0, 1.42, -16);
  g.aimInfo = null;
});
await pump(B, 6); await sleep(120);
await ev(B, () => { __ragdol.cooldowns.katana = 0; __ragdol.aimInfo = null; __ragdol.fireTool(); });
await pump(B, 25); await sleep(180); await pump(A, 25);
const hostAfter = await ev(A, () => ({ hp: __ragdol.sandbox.dummies[0].hp, log: window.__hostAct.slice(), broken: Object.keys(__ragdol.sandbox.dummies[0].rd.broken) }));
check(hostAfter.log.includes('melee:katana') && hostAfter.hp < 100, `🗡️ 게스트 카타나 베기 → 방장 쪽 같은 더미에 같은 타격 적용 (act ${hostAfter.log.join(',')} · hp 100 → ${hostAfter.hp.toFixed(0)} · 절단 ${hostAfter.broken.join(',') || '없음'})`);

console.log('\n── 4. 호스트 스냅샷 보정 (KO · 절단 · 부활) ──');
await ev(A, () => {
  const g = __ragdol, sb = g.sandbox, dm = sb.dummies[2];
  dm.hp = 100; dm.maxHp = 100; dm.grace = 999; dm.ai.state = 'idle'; dm.ai.waitT = 999;
  const c = dm.rd.center();
  // 방장이 총으로 더미 2 를 확실히 KO (실제 샌드박스 타격 경로)
  sb.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 200, impulse: 24, up: 6, radius: 0.6, source: 'gun', noCrit: true });
});
await pump(A, 20); await sleep(330); await pump(A, 3); await sleep(150); await pump(B, 15);
const snapRes = await ev(B, () => ({ alive: __ragdol.sandbox.dummies[2].alive, hp: __ragdol.sandbox.dummies[2].hp, snaps: __ragdol.lastSnap ? 1 : 0, aAlive: __ragdol.sandbox.aliveCount() }));
check(snapRes.snaps === 1 && !snapRes.alive, `📸 방장이 더미를 KO → 게스트도 스냅샷으로 쓰러짐 동기화 (alive=${snapRes.alive}, hp=${snapRes.hp})`);
await ev(A, () => { __ragdol.reviveAllDummies(); });
await pump(A, 3); await sleep(330); await pump(A, 3); await sleep(150); await pump(B, 15);
const revRes = await ev(B, () => ({ alive: __ragdol.sandbox.aliveCount(), hp: __ragdol.sandbox.dummies[2].hp, broken: Object.keys(__ragdol.sandbox.dummies[2].rd.broken).length }));
check(revRes.alive === 82 && revRes.hp > 0 && revRes.broken === 0, `🩺 방장 전체 부활 → 게스트도 전원 부활 (${revRes.alive}/82)`);

console.log('\n── 5. 스테이지 동기화 · 방 나가기 ──');
await ev(A, () => { __ragdol.switchStage('arena'); });
await pump(A, 3); await sleep(180); await pump(B, 6);
const stSync = await ev(B, () => ({ stage: __ragdol.sandbox.stage.id, n: __ragdol.sandbox.dummies.length, code: __ragdol.party.roomCode }));
check(stSync.stage === 'arena' && stSync.n === 34 && stSync.code === CODE, `🏞️ 방장이 맵 전환(arena) → 게스트도 아레나로 이동 (더미 ${stSync.n}마리 · 방 코드 유지 ${stSync.code})`);
await ev(A, () => { __ragdol.switchStage('park'); });
await pump(A, 3); await sleep(180); await pump(B, 6);
check(await ev(B, () => __ragdol.sandbox.stage.id === 'park' && __ragdol.sandbox.dummies.length === 82), '🏞️ 방장이 공원 복귀 → 게스트도 공원으로 복귀 (더미 82마리)');
await pump(A, 3); await pump(B, 3); await sync();
await B.click('#party-leave'); await sleep(600);
const leftRes = await ev(A, () => ({ peers: __ragdol.party.peers.size, avatars: __ragdol.remoteAvatars.size, count: document.getElementById('party-count').textContent }));
check(leftRes.peers === 0 && leftRes.avatars === 0 && leftRes.count === '1명', `🚪 게스트 방 나가기 → 방장 쪽 인원 ${leftRes.count} · 아바타 제거 (${leftRes.avatars}개)`);
await ev(A, () => __ragdol.closeParty && 0);
await B.click('#party-close').catch(() => {});
await ev(A, () => { __ragdol.ui.closeModal && __ragdol.ui.closeModal(); __ragdol.leaveRoom(); }); await sleep(300);
check(await ev(A, () => !__ragdol.party.active && document.getElementById('party-room').classList.contains('hidden')), '🚪 방장 방 닫기 → 방 상태 정리');

console.log('\n── 6. 잘못된 코드 · 접속 실패 안내 ──');
await ev(B, () => { __ragdol.ui.closeModal && __ragdol.ui.closeModal(); });
await B.click('#party-close').catch(() => {});
await B.click('#btn-party'); await sleep(200);
await B.fill('#party-code-input', '!!').catch(() => {});
await B.click('#party-join'); await sleep(300);
const badMsg = await ev(B, () => document.getElementById('party-status').textContent);
check(/방 코드를 확인/.test(badMsg), `⚠️ 잘못된 방 코드 → 친절한 안내 ("${badMsg}")`);
// 중계 서버 접속 실패 시나리오 (실패하는 전송 계층을 주입)
const failMsg = await ev(B, async () => {
  const g = __ragdol; g.party.leave(true);
  const p = g._ensureParty();
  p.mode = 'mqtt'; // 실패하는 전송 계층을 주입해 중계 서버 접속 실패 시나리오를 재현
  p.brokers = [{ id: 'bad', name: 'bad', url: 'wss://127.0.0.1:9/mqtt' }];
  p.transportFactory = () => ({ connect: async () => { throw new Error('연결 실패'); }, close() {}, subscribe() {}, publish() { return false; } });
  const res = await g.joinRoom('ABCD');
  return { res, status: document.getElementById('party-status').textContent, btnDisabled: document.getElementById('party-join').disabled };
});
check(failMsg.res === false && /접속하지 못했|연결|찾지 못/.test(failMsg.status) && failMsg.status.length > 8 && !failMsg.btnDisabled, `⚠️ 중계 서버 접속 실패 → 상태 표시 "${failMsg.status}" (버튼 다시 활성)`);

console.log('\n── 7. 실제 공개 WSS MQTT 중계 시도 (기본 모드) ──');
{
  await A.close(); await B.close(); // swiftshader WebGL 컨텍스트 절약 — 새 페이지만 연다
  const C = await openPage(URL_MQTT);
  await ev(C, () => { __ragdol.ui._nick = '릴레이'; });
  await C.click('#btn-party'); await sleep(200);
  await C.click('#party-host');
  const t0 = Date.now();
  let outcome = 'timeout';
  while (Date.now() - t0 < 22000) {
    const st = await ev(C, () => ({ active: __ragdol.party && __ragdol.party.active, code: __ragdol.party ? __ragdol.party.roomCode : '', status: document.getElementById('party-status').textContent, connected: __ragdol.party ? __ragdol.party.connected : false, transports: __ragdol.party ? __ragdol.party.transports.length : 0 }));
    if (st.active && st.code) { outcome = 'connected'; console.log('     MQTT 연결 성공:', JSON.stringify(st)); break; }
    if (/접속하지 못했/.test(st.status)) { outcome = 'failed'; console.log('     MQTT 연결 실패(안내 표시):', JSON.stringify(st)); break; }
    await sleep(500);
  }
  if (outcome === 'connected') {
    const code = await ev(C, () => __ragdol.party.roomCode);
    check(/^[A-Z2-9]{4}$/.test(code), `🌐 실제 공개 MQTT 중계 연결 성공 — 방 코드 ${code} 발급`);
    // 두 번째 클라이언트로 실제 방 입장 시도 (같은 중계)
    const D = await openPage(URL_MQTT);
    await ev(D, () => { __ragdol.ui._nick = '릴레이2'; });
    await D.click('#btn-party'); await sleep(200);
    await D.fill('#party-code-input', code);
    await D.click('#party-join');
    let joined = 'timeout';
    const t1 = Date.now();
    while (Date.now() - t1 < 12000) {
      const st = await ev(D, () => ({ active: __ragdol.party && __ragdol.party.active && __ragdol.party.role === 'guest', count: document.getElementById('party-count').textContent, status: document.getElementById('party-status').textContent }));
      if (st.active) { joined = 'ok'; break; }
      if (/찾지 못했/.test(st.status)) { joined = 'notfound'; break; }
      await sleep(400);
    }
    if (joined === 'ok') {
      await sleep(600);
      const c2 = await ev(C, () => document.getElementById('party-count').textContent);
      check(c2 === '2명', `🌐 실제 MQTT 릴레이로 두 번째 클라이언트 입장 성공 (방장 화면 인원 ${c2})`);
      await D.click('#party-leave'); await sleep(800);
    } else {
      console.log(`     (실제 릴레이 두 번째 클라이언트 입장: ${joined} — 보조 확인)`);
    }
    await C.click('#party-leave').catch(() => {}); await sleep(500);
    await D.close();
  } else if (outcome === 'failed') {
    const msg = await ev(C, () => document.getElementById('party-status').textContent);
    check(/접속하지 못했/.test(msg), `🌐 실제 공개 MQTT 연결 불가(네트워크 제한 등) → 친절한 안내 표시 "${msg}" · 앱 정상 동작`);
  } else {
    console.log('     (실제 공개 MQTT: 22초 안에 응답 없음 — 이 환경에서 외부 WSS 차단 가능. 로컬 BroadcastChannel 검증은 위에서 완료)');
  }
  await C.close();
}

console.log('\nENV (샌드박스 외부망 차단 WebSocket 로그):', envLogs.length);
console.log('\nCONSOLE ERRORS:', errs.length);
if (errs.length) console.log(errs.slice(0, 5));
check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
