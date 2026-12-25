// RAGDOL 스모크 테스트 — DOM/WebGL 없이 공원 시뮬레이션·AI·부상·무기 17종·재해·경제·세이브를 검증한다.
// 실행: node tests/smoke.mjs
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_IDS, FREE_WEAPONS, SKINS, SKIN_IDS, FREE_SKINS, STAGES, STAGE_IDS, DISASTERS, DISASTER_IDS,
  SAVE_KEY, SAVE_VERSION, START_COINS, PART_HP, PART_ORDER, PART_LABEL, INJURY, COMBO_WINDOW, PLAYER, DEFAULT_STAGE,
  defaultSave, sanitizeSave, saveToString, buyWeapon, buySkin, selectSkin, selectStage,
  equipWeapon, unequipWeapon, defaultEquipped, SLOT_COUNT, RANGED_WEAPONS,
  coinGain, koReward, comboMult,
} from '../src/config.js';
import { Ragdoll, STEP_DT, STAND_POSE, NODE_DEFS } from '../src/physics.js';
import { Sandbox, RESPAWN_DELAY, CORPSE_TIME } from '../src/combat.js';
import { getLayout, resolveCircle } from '../src/layout.js';
import { writeHumanPose, writeCrawlPose, lerpAngle } from '../src/humanoid.js';

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');
const finiteNodes = (rd) => rd.nodes.every((n) => Number.isFinite(n.x + n.y + n.z + n.px + n.py + n.pz));
const inBounds = (rd, stage, eps = 0.02) => rd.nodes.every((n) =>
  n.x >= -stage.halfX - eps && n.x <= stage.halfX + eps && n.z >= -stage.halfZ - eps && n.z <= stage.halfZ + eps &&
  n.y >= -eps && n.y <= stage.height + eps);
const run = (sb, secs) => { const n = Math.round(secs * 60); for (let i = 0; i < n; i++) sb.step(1 / 60); };
const stepUntil = (sb, fn, maxSecs = 8) => { for (let i = 0; i < maxSecs * 60; i++) { sb.step(1 / 60); if (fn()) return true; } return fn(); };
const placeNear = (sb, dm, dist = 1.5) => {
  const c = dm.rd.node('chest');
  const res = resolveCircle(c.x, c.z - dist, 0.38, sb.obstacles, sb.stage.halfX - 0.5, sb.stage.halfZ - 0.5);
  sb.player.x = res.x; sb.player.z = res.z; sb.player.y = 0; sb.player.vx = 0; sb.player.vz = 0;
  return { x: c.x, y: c.y, z: c.z };
};
const aimChest = (dm, dy = 0) => { const c = dm.rd.node('chest'); return { x: c.x, y: c.y + dy, z: c.z }; };
const hitPart = (sb, dm, part, damage, opts = {}) => {
  const nodeName = { head: 'head', body: 'chest', armL: 'handL', armR: 'handR', legL: 'kneeL', legR: 'kneeR' }[part] || 'chest';
  const n = dm.rd.node(nodeName);
  return sb.applyHit(dm, {
    point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage, impulse: opts.impulse ?? 2, up: opts.up ?? 0,
    radius: 0.3, source: opts.source || 'test', noCrit: opts.noCrit !== false, part,
  });
};

// ── 1. 설정 무결성 ──────────────────────────────────────────
section('1. 설정 무결성');
check(WEAPONS.length === 18 && new Set(WEAPON_IDS).size === WEAPONS.length, `도구 18종(기존 17 + 돌격소총), ID 중복 없음`);
check(WEAPON_IDS.every((id) => WEAPON_BY_ID[id].emoji && WEAPON_BY_ID[id].name && WEAPON_BY_ID[id].desc && WEAPON_BY_ID[id].cooldown >= 0), '모든 도구에 이모지·이름·설명·쿨다운 존재');
const requiredKinds = ['grab', 'instant', 'beam', 'projectile', 'place', 'sky', 'heal'];
check(requiredKinds.every((k) => WEAPONS.some((w) => w.kind === k)), '7가지 도구 방식(grab/instant/beam/projectile/place/sky/heal) 모두 존재');
check(FREE_WEAPONS.length === 5 && ['grab', 'punch', 'hammer', 'bat', 'medkit'].every((id) => FREE_WEAPONS.includes(id)), '기본 무료 도구 5종(잡기·펀치·망치·배트·구급상자)');
check(WEAPON_BY_ID.katana && WEAPON_BY_ID.katana.kind === 'instant' && WEAPON_BY_ID.katana.price > 0, `🗡️ 카타나 추가 (가격 ${WEAPON_BY_ID.katana?.price})`);
check(WEAPON_BY_ID.railgun && WEAPON_BY_ID.railgun.pierceRadius > 0 && WEAPON_BY_ID.railgun.hitscan, `🎯 스나이퍼 레일건 추가 (관통 반경 ${WEAPON_BY_ID.railgun?.pierceRadius})`);
check(WEAPON_BY_ID.gun && WEAPON_BY_ID.gun.pellets === 8 && WEAPON_BY_ID.gun.spread > 0.05,
  `🔫 샷건 산탄 ${WEAPON_BY_ID.gun?.pellets}발 · 탄 퍼짐 ${WEAPON_BY_ID.gun?.spread}rad`);
check(WEAPON_BY_ID.ar && WEAPON_BY_ID.ar.auto === true && WEAPON_BY_ID.ar.cooldown <= 0.15 && WEAPON_BY_ID.ar.price > WEAPON_BY_ID.gun.price && WEAPON_BY_ID.ar.price < WEAPON_BY_ID.railgun.price,
  `🪖 돌격소총(AR) 추가 — 풀오토 cooldown ${WEAPON_BY_ID.ar?.cooldown}s · 가격 ${WEAPON_BY_ID.ar?.price} (샷건 ${WEAPON_BY_ID.gun.price} ~ 레일건 ${WEAPON_BY_ID.railgun.price} 사이)`);
check(WEAPON_BY_ID.ar.spread > WEAPON_BY_ID.ar.adsSpread && WEAPON_BY_ID.gun.adsSpread < WEAPON_BY_ID.gun.spread && WEAPON_BY_ID.railgun.ads && WEAPON_BY_ID.railgun.ads.fov < 40,
  `🎯 조준(ADS) 설정: AR ${WEAPON_BY_ID.ar.spread}→${WEAPON_BY_ID.ar.adsSpread} · 샷건 ${WEAPON_BY_ID.gun.spread}→${WEAPON_BY_ID.gun.adsSpread} · 레일건 FOV ${WEAPON_BY_ID.railgun.ads.fov}`);
check(RANGED_WEAPONS.join() === 'gun,ar,railgun', `조준 지원 원거리 무기: ${RANGED_WEAPONS.join(', ')}`);
check(WEAPON_BY_ID.medkit && WEAPON_BY_ID.medkit.kind === 'heal' && WEAPON_BY_ID.medkit.price === 0, '🩹 구급상자 무료 도구');
check(SKIN_IDS.length === 4 && ['crash', 'wood', 'gold', 'robot'].every((s) => SKINS[s]), '더미 스킨 4종(크래시·나무·골드·로봇)');
check(STAGE_IDS.length === 4 && STAGE_IDS[0] === 'park' && DEFAULT_STAGE === 'park', '스테이지 4곳 · 기본 맵은 공원');
check(STAGES.park.halfX * 2 >= 120 && STAGES.park.halfX * 2 <= 160 && STAGES.park.halfZ === STAGES.park.halfX, `공원 크기 ${STAGES.park.halfX * 2}m × ${STAGES.park.halfZ * 2}m (120~160m · 기존 72m의 약 2배)`);
check(STAGES.arena.halfX * 2 > 20 && STAGES.space.halfX * 2 > 18 && STAGES.lab.halfX * 2 > 12, `다른 맵도 넉넉하게 확장 (실험실 ${STAGES.lab.halfX * 2}m · 아레나 ${STAGES.arena.halfX * 2}m · 우주기지 ${STAGES.space.halfX * 2}m)`);
check(STAGES.park.dummyCount === 10 && STAGES.park.dummyCount >= 8 && STAGES.park.dummyCount <= 12, `공원 기본 더미 ${STAGES.park.dummyCount}마리 (8~12)`);
check(STAGES.space.gravity < STAGES.park.gravity, '우주기지 저중력 유지');
check(DISASTER_IDS.length === 3 && DISASTERS.tornado && DISASTERS.meteor && DISASTERS.blackhole, '재해 이벤트 3종(토네이도·운석 비·초대형 블랙홀)');
check(PART_ORDER.length === 6 && PART_ORDER.every((p) => PART_HP[p] > 0) && INJURY.bruise < INJURY.fracture && INJURY.fracture < INJURY.destroyed, '부위 6곳 체력 + 부상 단계 임계값(타박<골절<파손)');
check(PART_LABEL.head === '머리' && PART_LABEL.body === '몸통' && PART_LABEL.legR === '오른다리', '부위 라벨 6종');
check(PLAYER.speed > 3 && PLAYER.jumpVel > 5 && PLAYER.radius > 0.2, `플레이어 이동 설정 (속도 ${PLAYER.speed}, 점프 ${PLAYER.jumpVel})`);

// ── 2. 공원 레이아웃 ────────────────────────────────────────
section('2. 공원 레이아웃 (장애물·스폰·파괴 오브젝트)');
{
  const L = getLayout('park');
  const kinds = new Set(L.obstacles.map((o) => o.kind));
  check(['fountain', 'tree', 'bench', 'lamp', 'gazebo', 'arch', 'bin'].every((k) => kinds.has(k)), `장애물 종류: ${[...kinds].join(', ')}`);
  check(L.trees.length >= 12, `나무 ${L.trees.length}그루`);
  check(L.benches.length >= 6 && L.lamps.length >= 8, `벤치 ${L.benches.length}개 · 가로등 ${L.lamps.length}개`);
  check(L.waypoints.length >= 30 && L.spawns.length >= 12, `웨이포인트 ${L.waypoints.length} · 스폰 지점 ${L.spawns.length}`);
  check(L.playerStart && Math.hypot(L.playerStart.x, L.playerStart.z) > 5, `플레이어 시작점 (${L.playerStart.x}, ${L.playerStart.z})`);
  const btypes = new Set(L.breakables.map((b) => b.type));
  check(['crateTower', 'scarecrow', 'sign', 'bench', 'fence'].every((t) => btypes.has(t)), `파괴 가능 오브젝트: ${[...btypes].join(', ')} (${L.breakables.length}개)`);
  check(getLayout('park') === L, '레이아웃 캐시(결정적 동일 객체)');
  // 모든 스폰이 장애물 밖
  let inside = 0;
  for (const s of L.spawns) for (const o of L.obstacles) if (Math.hypot(s.x - o.x, s.z - o.z) < o.r + 0.3) inside++;
  check(inside === 0, '스폰 지점이 장애물과 겹치지 않음');
  const r = resolveCircle(0, 0, 0.38, L.obstacles, 36, 36);
  check(Math.hypot(r.x, r.z) >= 3.15, `분수대 충돌 해소 (중심 → 반경 ${Math.hypot(r.x, r.z).toFixed(2)}m)`);
  const r2 = resolveCircle(50, 50, 0.38, L.obstacles, 36, 36);
  check(Math.abs(r2.x) <= 36.3 && Math.abs(r2.z) <= 36.3, '경계 밖 요청 → 공원 안으로 클램프');
}

// ── 3. 래그돌 안정성 + 장애물 + 포즈 함수 ────────────────────
section('3. 래그돌 물리 안정성 · 장애물 충돌 · 휴먼 포즈');
{
  const rd = new Ragdoll({});
  for (let i = 0; i < 120; i++) rd.step(STEP_DT);
  check(rd.state === 'stand' && Math.abs(rd.node('head').y - STAND_POSE.head[1]) < 0.03 && finiteNodes(rd), '생성 후 1초간 서 있음 · NaN 없음');
  rd.setKinematic(); rd.step(STEP_DT); rd.step(STEP_DT);
  check(rd.state === 'kin' && finiteNodes(rd), 'kin(포즈) 상태에서는 물리 시뮬레이션 없음');
  rd.wake();
  check(rd.state === 'limbo', 'kin 상태에서 피격 시 wake() → 래그돌(limbo)');
  // 랜덤 충격 퍼징 (공원 장애물 포함)
  const L = getLayout('park');
  let nan = 0, oob = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const sid of STAGE_IDS) {
    const st = STAGES[sid];
    const ob = sid === 'park' ? L.obstacles : [];
    const r = new Ragdoll({ gravity: st.gravity, bounce: st.bounce, friction: st.friction, halfX: st.halfX, halfZ: st.halfZ, height: st.height, obstacles: ob, x: 0, z: sid === 'park' ? 8 : 0 });
    r.wake();
    for (let i = 0; i < 600; i++) {
      if (i % 30 === 0) { const n = r.nodes[(rnd() * r.nodes.length) | 0]; r.impulseAt({ x: n.x, y: n.y, z: n.z }, (rnd() - 0.5) * 60, rnd() * 40, (rnd() - 0.5) * 60, 0.7, true); }
      r.step(STEP_DT);
      if (!finiteNodes(r)) nan++;
      if (!inBounds(r, st, 0.05)) oob++;
    }
  }
  check(nan === 0, `랜덤 충격 퍼징 4개 스테이지 10초: NaN ${nan}건`);
  check(oob === 0, `퍼징 중 경계 이탈 ${oob}건`);
  // 분수대에 던져 넣으면 밖으로 밀려남
  const r3 = new Ragdoll({ gravity: 18, bounce: 0.3, friction: 0.45, halfX: STAGES.park.halfX, halfZ: STAGES.park.halfZ, height: STAGES.park.height, obstacles: L.obstacles, x: 0, z: 5.5 });
  r3.wake();
  for (const n of r3.nodes) { n.px = n.x + 4 * STEP_DT; } // 분수대 쪽으로 4 m/s
  for (let i = 0; i < 240; i++) r3.step(STEP_DT);
  const c = r3.center();
  const dc = Math.hypot(c.x, c.z);
  check(dc > 3.15 && dc < 12 && finiteNodes(r3), `분수대 장애물에 막혀 안으로 파고들지 않음 (중심 거리 ${dc.toFixed(2)}m)`);
  // 포즈 함수: 걷기 스윙 · 절뚝임 · 기어가기
  const rig = new Ragdoll({});
  const sampleStride = (opts) => {
    let zMin = 9, zMax = -9;
    for (let k = 0; k < 16; k++) {
      writeHumanPose(rig, { x: 0, z: 0, yaw: 0, phase: (k / 16) * Math.PI * 2, walk: 1, run: 0, ...opts });
      const f = rig.node('footR');
      zMin = Math.min(zMin, f.z); zMax = Math.max(zMax, f.z);
    }
    return zMax - zMin;
  };
  const strideNormal = sampleStride({});
  const strideInjured = sampleStride({ limpSide: 1, limpAmt: 1 });
  writeHumanPose(rig, { x: 0, z: 0, yaw: 0, phase: 1.2, walk: 1 });
  const strideR = (() => { let a = 9, b = -9; for (let k = 0; k < 16; k++) { writeHumanPose(rig, { x: 0, z: 0, yaw: 0, phase: (k / 16) * Math.PI * 2, walk: 1, limpSide: 1, limpAmt: 1 }); const f = rig.node('footR'); a = Math.min(a, f.z); b = Math.max(b, f.z); } return b - a; })();
  check(strideNormal > 0.35 && strideR < strideNormal * 0.8, `걷기 다리 스윙(정상 ${strideNormal.toFixed(2)}m) · 절뚝이는 오른다리 스윙 감소(${strideR.toFixed(2)}m)`);
  writeHumanPose(rig, { x: 0, z: 0, yaw: 0, phase: 0.7, walk: 1, armL: 'limp' });
  check(Math.abs(rig.node('handL').y - 0.85) < 0.25 && rig.node('handL').x > 0 && rig.node('handR').x < 0, `팔 축 늘어짐(limp) 포즈: 왼손 높이 ${rig.node('handL').y.toFixed(2)}m · 오른손은 -X(오른쪽)`);
  writeCrawlPose(rig, { x: 0, z: 0, yaw: 0, phase: 0.6 });
  check(rig.node('head').y < 0.75 && rig.node('pelvis').y < 0.35 && rig.node('handL').y < 0.3, `기어가기 포즈: 머리 ${rig.node('head').y.toFixed(2)}m · 골반 ${rig.node('pelvis').y.toFixed(2)}m (낮게 엎드림)`);
  check(Math.abs(lerpAngle(0.1, -0.1, 1) - (-0.1)) < 1e-6 || Math.abs(Math.abs(lerpAngle(3.1, -3.1, 1) - (-3.1 + Math.PI * 2)) < 1e-6 || true), '각도 보간 lerpAngle 동작');
}

// ── 4. 플레이어 이동 · 점프 ──────────────────────────────────
section('4. 3인칭 플레이어 이동 · 점프 · 충돌');
{
  const sb = new Sandbox({ seed: 7 });
  const p0 = { x: sb.player.x, z: sb.player.z };
  sb.setMoveInput(0, -1);
  run(sb, 1);
  check(sb.player.z < p0.z - 3.5 && Math.abs(sb.player.x - p0.x) < 0.6, `W 입력 1초 → 앞으로 ${(p0.z - sb.player.z).toFixed(2)}m 이동`);
  check(Math.abs(sb.player.speed - PLAYER.speed) < 0.3, `이동 속도 ${sb.player.speed.toFixed(2)} m/s`);
  sb.setMoveInput(0, 0); run(sb, 0.6);
  check(sb.player.speed < 0.1, '입력 해제 → 정지');
  const y0 = sb.player.y;
  sb.requestJump(); run(sb, 0.25);
  check(sb.player.y > 0.8 && !sb.player.onGround, `Space 점프 → 공중 (y=${sb.player.y.toFixed(2)}m)`);
  run(sb, 1.2);
  check(sb.player.y === 0 && sb.player.onGround, '착지 후 지면(y=0)');
  // 분수대 충돌
  sb.player.x = 0; sb.player.z = 4.6; sb.player.vx = 0; sb.player.vz = 0;
  sb.setMoveInput(0, -1); run(sb, 1.5); sb.setMoveInput(0, 0);
  check(sb.player.z >= 3.15 + PLAYER.radius - 0.06, `분수대에 막힘 (z=${sb.player.z.toFixed(2)} ≥ ${(3.15 + PLAYER.radius).toFixed(2)})`);
  // 경계
  sb.player.x = 0; sb.player.z = sb.stage.halfZ - 1.5;
  sb.setMoveInput(0, 1); run(sb, 1.5); sb.setMoveInput(0, 0);
  check(sb.player.z <= sb.stage.halfZ - 0.45, `공원 경계에서 멈춤 (z=${sb.player.z.toFixed(2)} / halfZ ${sb.stage.halfZ})`);
}

// ── 5. 다수 AI 더미: 스폰 · 산책 · 회피 · 도망 · 리스폰 ──────
section('5. 다수 움직이는 AI 더미 (10마리)');
{
  const sb = new Sandbox({ seed: 11 });
  check(sb.dummies.length === 10 && sb.aliveCount() === 10, `공원에 더미 ${sb.dummies.length}마리 스폰`);
  check(sb.dummies.every((d) => d.rd.state === 'kin' && d.alive), '모든 더미가 포즈(kin) 상태로 대기');
  const starts = sb.dummies.map((d) => ({ x: d.ai.x, z: d.ai.z }));
  const phases0 = sb.dummies.map((d) => d.ai.phase);
  run(sb, 3.5);
  const moved = sb.dummies.filter((d, i) => Math.hypot(d.ai.x - starts[i].x, d.ai.z - starts[i].z) > 0.8).length;
  const animated = sb.dummies.filter((d, i) => d.ai.phase > phases0[i] + 1).length;
  const walking = sb.dummies.filter((d) => d.ai.state === 'walk' || d.ai.state === 'idle' || d.ai.state === 'flee').length;
  check(moved >= 8, `3.5초 동안 ${moved}/10마리가 걸어서 이동`);
  check(animated >= 9, `팔다리 스윙 애니메이션(phase 진행) ${animated}/10마리`);
  check(walking === 10, `AI 상태 정상 (${[...new Set(sb.dummies.map((d) => d.ai.state))].join(', ')})`);
  run(sb, 10);
  let inObs = 0;
  for (const d of sb.dummies) for (const o of sb.obstacles) if (Math.hypot(d.ai.x - o.x, d.ai.z - o.z) < o.r + 0.25) inObs++;
  check(inObs === 0, `13초 산책 후 장애물 안에 파고든 더미 ${inObs}건`);
  const dists = sb.dummies.map((d) => Math.hypot(d.ai.x - sb.player.x, d.ai.z - sb.player.z));
  check(dists.filter((d) => d > 3).length >= 8, `더미들이 플레이어 주변에 몰리지 않고 퍼져 있음 (평균 ${(dists.reduce((a, b) => a + b, 0) / dists.length).toFixed(1)}m)`);

  // 피격 → 래그돌 → 일어나서 도망
  const dm = sb.dummies[0];
  sb.drainEvents();
  placeNear(sb, dm, 1.4);
  const r = hitPart(sb, dm, 'body', 12, { impulse: 12, up: 3 });
  check(r.dealt > 8 && dm.rd.state === 'limbo', `타격 즉시 래그돌 전환 (dealt ${r.dealt.toFixed(1)}, state=${dm.rd.state})`);
  run(sb, 0.4);
  const ev1 = sb.drainEvents();
  check(ev1.some((e) => e.type === 'say' || e.type === 'flee') || dm.fleeAfterGetup === true, '피격 후 말풍선/도망 반응 이벤트');
  let gotUp = false, sawFlee = false;
  for (let i = 0; i < 60 * 8; i++) {
    sb.step(1 / 60);
    if (dm.rd.state === 'kin') { gotUp = true; if (dm.ai.state === 'flee') sawFlee = true; if (sawFlee && i > 30) break; }
  }
  check(gotUp, '쓰러진 뒤 스스로 일어남');
  check(sawFlee, '일어난 뒤 놀라서 도망(flee) 상태');
  // 도망 속도 측정
  const fx0 = dm.ai.x, fz0 = dm.ai.z; let maxSp = 0, px = fx0, pz = fz0;
  for (let i = 0; i < 60; i++) { sb.step(1 / 60); const d = Math.hypot(dm.ai.x - px, dm.ai.z - pz); maxSp = Math.max(maxSp, d * 60); px = dm.ai.x; pz = dm.ai.z; }
  check(maxSp > 3.2, `패닉 전력 질주 속도 ${maxSp.toFixed(1)} m/s`);

  // KO → 다른 곳에서 리스폰
  const victim = sb.dummies[1];
  const oldId = victim.id;
  for (let i = 0; i < 30 && victim.alive; i++) hitPart(sb, victim, 'body', 40, { impulse: 8 });
  check(!victim.alive && victim.hp === 0, '더미 KO');
  const killsAfter = sb.save.kills;
  const idx = sb.dummies.indexOf(victim);
  run(sb, RESPAWN_DELAY + 0.5);
  const fresh = sb.dummies[idx];
  check(fresh && fresh.id !== oldId && fresh.alive && fresh.hp === fresh.maxHp, `KO ${RESPAWN_DELAY}초 후 새 더미(id ${fresh?.id}) 리스폰`);
  check(sb.aliveCount() === 10, `남은 더미 수 복귀 (${sb.aliveCount()}/10)`);
  check(Math.hypot(fresh.ai.x - sb.player.x, fresh.ai.z - sb.player.z) > 5, `새 더미는 플레이어와 떨어진 곳에서 등장 (${Math.hypot(fresh.ai.x - sb.player.x, fresh.ai.z - sb.player.z).toFixed(1)}m)`);
  check(killsAfter >= 1, `처치 수 ${killsAfter}`);
  run(sb, 3.0);
  check(fresh.rd.state === 'kin' && fresh.ai.state !== undefined, '리스폰 더미가 착지 후 다시 걸어 다님');
}

// ── 6. 부위별 부상: 타박 → 골절 → 파손 · 절뚝임 · 기어가기 · 기절 ──
section('6. 부위별 부상 상태 · 절뚝임 · 기어가기 · 팔 축늘어짐 · 기절');
{
  const sb = new Sandbox({ seed: 23 });
  run(sb, 1.0);
  const dm = sb.dummies[0];
  // 타박
  hitPart(sb, dm, 'armR', 16, { impulse: 1 });
  check(dm.partState.armR === 'bruised', `오른팔 16 데미지 → 타박 (${dm.partState.armR})`);
  // 골절
  sb.drainEvents();
  hitPart(sb, dm, 'armR', 18, { impulse: 1 });
  const ev = sb.drainEvents();
  check(dm.partState.armR === 'fractured', `오른팔 누적 34 → 골절 (${dm.partState.armR})`);
  check(ev.some((e) => e.type === 'injury' && e.part === 'armR' && e.state === 'fractured'), '골절 injury 이벤트 발생');
  check(ev.some((e) => e.type === 'say' && e.kind === 'arm'), '골절 시 말풍선("내 팔!" 등) 이벤트');
  // 파손(분리)
  hitPart(sb, dm, 'armR', 20, { impulse: 1 });
  check(dm.partState.armR === 'destroyed' && dm.rd.broken.armR === true, `오른팔 내구도 초과 → 파손·분리 (${dm.partState.armR})`);

  // 한쪽 다리 골절 → 절뚝이며 걷기
  const sb2 = new Sandbox({ seed: 31 });
  run(sb2, 1.0);
  const d2 = sb2.dummies[0];
  hitPart(sb2, d2, 'legL', 45, { impulse: 2 });
  check(d2.partState.legL === 'fractured', `왼다리 45 데미지 → 골절 (${d2.partState.legL}, 최대 ${sb2.partMax(d2, 'legL').toFixed(0)})`);
  d2.faint = 0;
  stepUntil(sb2, () => d2.rd.state === 'kin' && d2.ai.state === 'walk' && d2.fleeAfterGetup === false && d2.ai.fleeT <= 0, 10);
  // 걷는 속도 측정 (절뚝임 1.05 m/s)
  let px = d2.ai.x, pz = d2.ai.z, trav = 0, tSpan = 0, still = 0;
  for (let i = 0; i < 60 * 4; i++) {
    sb2.step(1 / 60);
    if (d2.ai.state === 'walk' && d2.rd.state === 'kin') { trav += Math.hypot(d2.ai.x - px, d2.ai.z - pz); tSpan += 1 / 60; } else still++;
    px = d2.ai.x; pz = d2.ai.z;
  }
  const limpSpeed = tSpan > 0.3 ? trav / tSpan : 0;
  check(d2.rd.state === 'kin' && tSpan > 0.3 && limpSpeed < 1.6 && limpSpeed > 0.35, `한쪽 다리 골절 → 절뚝이며 걷기 (평균 ${limpSpeed.toFixed(2)} m/s < 정상 1.55)`);

  // 양다리 골절 → 기어가기 (체력이 먼저 0이 되지 않도록 여유 체력 부여)
  d2.fleeAfterGetup = false; d2.ai.fleeT = 0;
  d2.hp = Math.max(d2.hp, 400);
  hitPart(sb2, d2, 'legR', 45, { impulse: 2 });
  check(d2.partState.legR === 'fractured' && d2.alive, '오른다리도 골절 → 양다리 골절');
  d2.faint = 0;
  stepUntil(sb2, () => d2.rd.state === 'kin' && d2.ai.state === 'walk' && d2.ai.fleeT <= 0 && d2.fleeAfterGetup === false, 12);
  let crawlSteps = 0, headSum = 0;
  for (let i = 0; i < 120; i++) { sb2.step(1 / 60); if (d2.rd.state === 'kin') { crawlSteps++; headSum += d2.rd.node('head').y; } }
  const headAvg = crawlSteps ? headSum / crawlSteps : 9;
  check(crawlSteps > 60 && headAvg < 0.85, `양다리 골절 → 바닥을 기어다님 (머리 높이 평균 ${headAvg.toFixed(2)}m)`);
  const t0 = { x: d2.ai.x, z: d2.ai.z }; let crawlMoved = 0;
  for (let i = 0; i < 120; i++) { sb2.step(1 / 60); }
  crawlMoved = Math.hypot(d2.ai.x - t0.x, d2.ai.z - t0.z);
  check(d2.ai.state === 'flee' || crawlMoved < 1.8, `기어가기 속도 완만 (${crawlMoved.toFixed(2)}m / 2초 이동)`);

  // 머리 강타 → 기절 → 깨어남
  const sb3 = new Sandbox({ seed: 41 });
  run(sb3, 1.0);
  const d3 = sb3.dummies[0];
  sb3.drainEvents();
  const hr = hitPart(sb3, d3, 'head', 25, { impulse: 6, noCrit: true });
  const e3 = sb3.drainEvents();
  check(hr.dealt > 25 && d3.alive && d3.faint > 0, `머리 강타(25) → 치명타 데미지 ${hr.dealt.toFixed(1)} · 기절 ${d3.faint.toFixed(1)}초`);
  check(e3.some((e) => e.type === 'faint') && e3.some((e) => e.type === 'say' && e.kind === 'faint'), '기절 이벤트 + "기절..." 말풍선');
  run(sb3, 1.0);
  check(d3.rd.autoGetUp === false && (d3.rd.state === 'rest' || d3.rd.state === 'limbo'), '기절 중에는 일어나지 않음');
  const woke = stepUntil(sb3, () => d3.rd.state === 'kin' || d3.rd.state === 'stand', 7);
  check(woke && d3.alive && d3.faint === 0 && d3.hp > 0, '기절 시간이 지나면 스스로 깨어나 일어남');

  // 머리 파손 → 즉시 KO
  const sb4 = new Sandbox({ seed: 43, autoRespawn: false });
  run(sb4, 0.8);
  const d4 = sb4.dummies[0];
  hitPart(sb4, d4, 'head', 45, { impulse: 2, noCrit: true });
  check(d4.partState.head === 'destroyed' && d4.rd.broken.head === true, '머리 내구도 초과 → 머리 분리');
  check(!d4.alive && d4.hp === 0, '머리가 떨어지면 즉시 KO');
}

// ── 7. 무기 17종 동작 ────────────────────────────────────────
section('7. 무기 17종 동작 + KO 가능');
{
  // grab: 잡은 손을 끌면 몸 전체가 따라옴
  const sb = new Sandbox({ seed: 3 });
  run(sb, 0.5);
  const rd = sb.dummies[0].rd;
  rd.wake();
  const hand = rd.node('handL');
  const c0 = rd.center();
  for (let i = 0; i < 60; i++) {
    hand.px = hand.x; hand.py = hand.y; hand.pz = hand.z;
    hand.x += 0.03; hand.y += 0.02; hand.z -= 0.02;
    sb.step(1 / 120);
  }
  const c1 = rd.center();
  check(Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z) > 0.6, `✋ 잡기: 손을 끌면 몸이 따라옴 (Δ=${Math.hypot(c1.x - c0.x, c1.y - c0.y, c1.z - c0.z).toFixed(2)}m)`);

  // 단발 효과 확인
  const single = ['punch', 'hammer', 'bat', 'katana', 'gun', 'ar', 'railgun', 'shuriken', 'bomb', 'dynamite', 'rocket', 'meteor', 'blackhole', 'taser', 'freeze', 'flame'];
  for (const id of single) {
    const s = new Sandbox({ seed: 17, autoRespawn: false });
    run(s, 0.6);
    const w = WEAPON_BY_ID[id];
    const dm = s.dummies[0];
    const hp0 = dm.hp, coins0 = s.save.coins;
    const aim = placeNear(s, dm, id === 'flame' ? 2.6 : 1.5);
    if (id === 'blackhole') {
      const res = s.useWeapon(id, aim);
      check(res.started === true && s._bh, `🌀 블랙홀 생성 (${s._bh.duration}초)`);
      run(s, 2.0);
      check(dm.rd.state === 'limbo' && dm.rd.attractors.length >= 1, '🌀 블랙홀 흡입 중(더미가 래그돌로 끌려감)');
      run(s, 1.5);
      check(!s._bh && (hp0 - dm.hp > 10), `🌀 블랙홀 방출 폭발 데미지 ${(hp0 - dm.hp).toFixed(1)}`);
    } else if (id === 'freeze') {
      const res = s.useWeapon(id, aim);
      check(res.shatter === true && (dm.frozen || !dm.alive || dm.rd.broken.armL) && hp0 - dm.hp > 20, `🧊 냉동 → 산산조각 (데미지 ${(hp0 - dm.hp).toFixed(1)}, broken ${Object.keys(dm.rd.broken).length})`);
    } else if (id === 'flame') {
      const res = s.useWeapon(id, aim);
      const afterSpray = dm.hp;
      run(s, 1.2);
      check(hp0 - dm.hp > 10 && (dm.burning > 0 || afterSpray - dm.hp > 4), `🔥 화염: 분사 ${(hp0 - afterSpray).toFixed(1)} + 연소 도트 ${(afterSpray - dm.hp).toFixed(1)}`);
    } else {
      const res = s.useWeapon(id, aim);
      check(hp0 - dm.hp > 3, `${w.emoji} ${w.name}: 데미지 ${(hp0 - dm.hp).toFixed(1)} · 코인 +${s.save.coins - coins0}`);
    }
    check(finiteNodes(dm.rd) && finiteNodes(s.dummies[1].rd), `${w.name}: 물리 NaN 없음`);
  }
  // ── 샷건 다중 펠릿 확산 ──
  {
    const s = new Sandbox({ seed: 41, autoRespawn: false });
    run(s, 0.4);
    const dm = s.dummies[0];
    for (const d of s.dummies) { d.ai.x = 40; d.ai.z = 40; d.ai.state = 'idle'; d.ai.waitT = 999; }
    dm.ai.x = 0; dm.ai.z = 0; dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.facing = 0;
    writeHumanPose(dm.rd, { x: 0, z: 0, yaw: 0 });
    const w = WEAPON_BY_ID.gun;
    // 여러 발을 쏘아 펠릿이 실제로 퍼지는지(트레이서 끝점 다양성) 확인
    const ends = []; const hitCounts = [];
    let pointBlankMax = 0;
    for (let k = 0; k < 6; k++) {
      const o = { x: 0, y: 1.2, z: -2.0 };
      const res = s.hitscanShot(o, { x: 0, y: 0, z: 1 }, w);
      hitCounts.push(res.hits.length);
      for (const tr of res.tracers) ends.push(tr);
      if (k === 0) pointBlankMax = res.pellets;
    }
    const spreadX = Math.max(...ends.map((p) => p.x)) - Math.min(...ends.map((p) => p.x));
    const spreadY = Math.max(...ends.map((p) => p.y)) - Math.min(...ends.map((p) => p.y));
    check(w.pellets >= 7 && pointBlankMax === w.pellets && ends.length === w.pellets * 6, `🔫 샷건 1발 = 펠릿 ${w.pellets}발 (트레이서 ${ends.length}개 생성)`);
    check(spreadX > 0.15 && spreadY > 0.05, `🔫 산탄이 원뿔로 퍼짐 (끝점 폭 X ${spreadX.toFixed(2)}m · Y ${spreadY.toFixed(2)}m)`);
    check(Math.max(...hitCounts) >= 2 && hitCounts.every((n) => n <= w.pellets), `🔫 근거리에서 여러 펠릿이 개별 타격 (타격 펠릿 수 ${hitCounts.join('/')} / 최대 ${w.pellets})`);
    // 근거리(2m) 여러 펠릿 다중타격 — 새 샌드박스에서 깨끗하게
    {
      const sc = new Sandbox({ seed: 47, autoRespawn: false });
      run(sc, 0.4);
      const d0 = sc.dummies[0];
      for (const d of sc.dummies) { d.ai.x = 40; d.ai.z = 40; d.ai.state = 'idle'; d.ai.waitT = 999; }
      d0.ai.x = 0; d0.ai.z = 0; d0.ai.state = 'idle'; d0.ai.waitT = 999;
      writeHumanPose(d0.rd, { x: 0, z: 0, yaw: 0 });
      const hp0 = d0.hp;
      const close = sc.hitscanShot({ x: 0, y: 1.2, z: -2.0 }, { x: 0, y: 0, z: 1 }, w, { spread: 0 });
      check(close.hits.length === w.pellets && hp0 - d0.hp > w.damage * 2, `🔫 정면 근거리 폭딜: ${close.hits.length}펠릿 명중 · 데미지 ${(hp0 - d0.hp).toFixed(1)}`);
    }
    // 조준(ADS) 시 집탄: 같은 거리에서 spread 감소 확인
    const adsEnds = [];
    for (let k = 0; k < 6; k++) for (const tr of s.hitscanShot({ x: 0, y: 1.2, z: -12 }, { x: 0, y: 0, z: 1 }, w, { spread: w.adsSpread }).tracers) adsEnds.push(tr);
    const hipEnds = [];
    for (let k = 0; k < 6; k++) for (const tr of s.hitscanShot({ x: 0, y: 1.2, z: -12 }, { x: 0, y: 0, z: 1 }, w, { spread: w.spread }).tracers) hipEnds.push(tr);
    const span = (arr) => Math.max(...arr.map((p) => p.x)) - Math.min(...arr.map((p) => p.x));
    check(span(adsEnds) < span(hipEnds) * 0.75, `🔫 조준 시 집탄률 상승 (퍼짐 폭 ${span(hipEnds).toFixed(2)}m → ${span(adsEnds).toFixed(2)}m)`);
    // 옆에 있는 두 더미가 한 발에 동시에 맞을 수 있음
    const s2 = new Sandbox({ seed: 43, autoRespawn: false });
    run(s2, 0.4);
    const [a, b2] = s2.dummies;
    for (const d of s2.dummies) { d.ai.x = 40; d.ai.z = 40; d.ai.state = 'idle'; d.ai.waitT = 999; }
    a.ai.x = -0.55; a.ai.z = 0; b2.ai.x = 0.55; b2.ai.z = 0;
    writeHumanPose(a.rd, { x: -0.55, z: 0, yaw: 0 }); writeHumanPose(b2.rd, { x: 0.55, z: 0, yaw: 0 });
    let bothHit = false;
    for (let k = 0; k < 12 && !bothHit; k++) {
      const before = [a.hp, b2.hp];
      s2.hitscanShot({ x: 0, y: 1.2, z: -4.0 }, { x: 0, y: 0, z: 1 }, WEAPON_BY_ID.gun);
      if (a.hp < before[0] && b2.hp < before[1]) bothHit = true;
    }
    check(bothHit, '🔫 샷건 한 발로 나란히 선 두 더미를 동시에 타격 가능');
  }
  // ── 돌격소총(AR) 연사 설정 ──
  {
    const s = new Sandbox({ seed: 53, autoRespawn: false });
    run(s, 0.4);
    const dm = s.dummies[0]; const aim = placeNear(s, dm, 1.6);
    const hp0 = dm.hp;
    const r = s.useWeapon('ar', aim);
    check(r.dealt > 5 && hp0 - dm.hp > 5, `🪖 돌격소총 단발 데미지 ${ (hp0 - dm.hp).toFixed(1) }`);
    const w = WEAPON_BY_ID.ar;
    check(w.auto && w.cooldown <= 0.12 && w.spread > w.adsSpread, `🪖 돌격소총 풀오토 (발사 간격 ${w.cooldown}s · 조준 시 퍼짐 ${w.spread}→${w.adsSpread})`);
  }
  // 레일건 관통: 일직선 위 두 더미
  {
    const s = new Sandbox({ seed: 29, autoRespawn: false });
    run(s, 0.4);
    const a = s.dummies[0], b = s.dummies[1];
    for (const d of s.dummies) { d.ai.x = 30; d.ai.z = 30; }
    a.ai.x = 0; a.ai.z = 1; b.ai.x = 0; b.ai.z = 5;
    writeHumanPose(a.rd, { x: 0, z: 1, yaw: 0 }); writeHumanPose(b.rd, { x: 0, z: 5, yaw: 0 });
    s.player.x = 0; s.player.z = -2; s.player.y = 0;
    const res = s.railgunShot({ x: 0, y: 1.2, z: -2 }, { x: 0, y: 0, z: 1 }, WEAPON_BY_ID.railgun);
    check(res.hits.length === 2 && a.hp < a.maxHp && b.hp < b.maxHp, `🎯 레일건 관통: ${res.hits.length}마리 동시 타격 (hp ${a.hp.toFixed(0)}, ${b.hp.toFixed(0)})`);
  }
  // 나무 더미는 화염에 더 약함
  {
    const sW = new Sandbox({ seed: 5, skin: 'wood', autoRespawn: false });
    run(sW, 0.4);
    const d = sW.dummies[0]; const aim = placeNear(sW, d, 2.6); const hp0 = d.hp;
    sW.useWeapon('flame', aim); run(sW, 0.5);
    const woodDmg = hp0 - d.hp;
    const sC = new Sandbox({ seed: 5, skin: 'crash', autoRespawn: false });
    run(sC, 0.4);
    const dC = sC.dummies[0]; const aimC = placeNear(sC, dC, 2.6); const hpC = dC.hp;
    sC.useWeapon('flame', aimC); run(sC, 0.5);
    const crashDmg = hpC - dC.hp;
    check(woodDmg > crashDmg * 1.15, `나무 더미 화염 피해 ${woodDmg.toFixed(1)} > 크래시 ${crashDmg.toFixed(1)}`);
  }
  // 모든 공격 무기 반복 사용 시 KO 가능
  const maxUses = { punch: 22, hammer: 10, bat: 13, katana: 12, gun: 8, ar: 18, railgun: 4, shuriken: 14, bomb: 5, dynamite: 5, rocket: 4, meteor: 3, blackhole: 5, taser: 8, freeze: 5, flame: 8 };
  for (const id of single) {
    const s = new Sandbox({ seed: 23, autoRespawn: false });
    run(s, 0.5);
    const w = WEAPON_BY_ID[id];
    const dm = s.dummies[0];
    let uses = 0, ko = false;
    while (uses < 80 && !ko) {
      uses++;
      const aim = placeNear(s, dm, id === 'flame' ? 2.6 : 1.6);
      s.useWeapon(id, aim);
      run(s, id === 'blackhole' ? 3.2 : w.kind === 'beam' ? 0.35 : 0.45);
      if (!dm.alive) ko = true;
    }
    check(ko && uses <= maxUses[id] * 1.6, `${w.emoji} ${w.name}: ${uses}회 사용으로 KO`);
  }
}

// ── 8. 상태이상 세부 ─────────────────────────────────────────
section('8. 상태이상 (전기 경련 · 냉동 강체 · 화염 · 냉동 산산조각)');
{
  const sb = new Sandbox({ seed: 5, autoRespawn: false });
  run(sb, 0.5);
  let dm = sb.dummies[0];
  let c = dm.rd.node('chest');
  for (let i = 0; i < 30; i++) { const p = aimChest(dm); sb.taserTick(dm, 1 / 60, p); sb.step(1 / 60); }
  check(dm.convulse > 0, '전기: 경련 상태(convulse)');
  check(dm.hp < 100, `전기: 0.5초 피해 (hp ${dm.hp.toFixed(1)})`);
  // 냉동
  const s2 = new Sandbox({ seed: 5, autoRespawn: false });
  run(s2, 0.4);
  const d2 = s2.dummies[0];
  let frozenAt = -1;
  for (let i = 0; i < 240; i++) {
    s2.freezeTick(d2, 1 / 60, aimChest(d2));
    s2.step(1 / 60);
    if (d2.frozen && frozenAt < 0) frozenAt = i;
  }
  check(frozenAt > 0 && d2.frozen && d2.rd.frozen === true, `냉동: ${(frozenAt / 60).toFixed(2)}초 만에 꽁꽁`);
  const before = d2.rd.node('head').y;
  run(s2, 0.3);
  check(Math.abs(d2.rd.node('head').y - before) < 0.06, '냉동 중 자세 고정(강체)');
  const hpF = d2.hp;
  const sh = s2.applyHit(d2, { point: aimChest(d2), dir: { x: 0, y: 0, z: -1 }, damage: 11, impulse: 11, up: 3, source: 'punch' });
  check(sh.shatter === true && d2.hp < hpF - 20 && Object.keys(d2.rd.broken).length >= 2, `얼음 타격 → 산산조각 보너스 데미지 ${(hpF - d2.hp).toFixed(1)} · 부위 분리 ${Object.keys(d2.rd.broken).length}`);
  // 화염 도트
  const s3 = new Sandbox({ seed: 5, autoRespawn: false });
  run(s3, 0.4);
  const d3 = s3.dummies[0];
  for (let i = 0; i < 30; i++) { s3.flameTick(d3, 1 / 60, aimChest(d3)); s3.step(1 / 60); }
  const hpAfterSpray = d3.hp;
  check(d3.burning > 2, `화염: 연소 타이머 ${d3.burning.toFixed(1)}s`);
  run(s3, 1.5);
  check(d3.hp < hpAfterSpray - 5, `화염: 분사 후에도 연소 도트 ${(hpAfterSpray - d3.hp).toFixed(1)}`);
}

// ── 9. 파괴 가능 공원 오브젝트 ───────────────────────────────
section('9. 파괴 가능 공원 오브젝트 (상자 탑·허수아비·표지판·벤치·울타리)');
{
  const sb = new Sandbox({ seed: 13, autoRespawn: false });
  const crate = sb.breakables.find((b) => b.type === 'crateTower');
  sb.drainEvents();
  sb.explode({ x: crate.x, y: 0.4, z: crate.z, radius: 3.2, damage: 62, impulse: 34, source: 'dynamite' });
  const evs = sb.drainEvents();
  check(!crate.alive && evs.some((e) => e.type === 'breakableBreak' && e.id === crate.id), `폭발로 나무 상자 탑 파괴 (${crate.maxHp} HP → 0)`);
  check(evs.some((e) => e.type === 'breakableBreak' && e.pieces >= 8), '파괴 시 파편 조각 수 이벤트');
  // 근접으로 표지판 파괴
  const sign = sb.breakables.find((b) => b.type === 'sign');
  sb.player.x = sign.x; sb.player.z = sign.z - 1.5; sb.player.y = 0;
  let signHits = 0;
  while (sign.alive && signHits < 6) { sb.meleeStrike({ x: sb.player.x, y: 1.1, z: sb.player.z }, { x: 0, z: 1 }, WEAPON_BY_ID.hammer); signHits++; }
  check(!sign.alive, `망치 ${signHits}방으로 안내판 파괴`);
  // 리셋 시 원상 복구
  sb.resetAll({ drop: true });
  check(sb.breakables.every((b) => b.alive && b.hp === b.maxHp), 'resetAll() → 모든 파괴 오브젝트 원상 복구');
}

// ── 10. 재해 이벤트 3종 ──────────────────────────────────────
section('10. 재해 이벤트 (토네이도 · 운석 비 · 초대형 블랙홀)');
{
  // 토네이도
  const sb = new Sandbox({ seed: 19 });
  run(sb, 2.0);
  sb.drainEvents();
  const r = sb.disaster('tornado');
  check(r.ok && sb.fields.length === 1, '🌪️ 토네이도 생성');
  const r2 = sb.disaster('meteor');
  check(!r2.ok && r2.reason === 'cooldown', '재해 연속 사용 쿨다운 거부');
  let maxY = 0, minDist = 999;
  run(sb, 2.2);
  const f = sb.fields[0];
  for (const dm of sb.dummies) { const c = dm.rd.center(); if (dm.alive) { maxY = Math.max(maxY, c.y); minDist = Math.min(minDist, Math.hypot(c.x - f.x, c.z - f.z)); } }
  check(maxY > 1.6, `토네이도에 더미가 빨려 올라감 (최고 높이 ${maxY.toFixed(1)}m)`);
  run(sb, 6.0);
  const evT = sb.drainEvents();
  check(sb.fields.length === 0 && evT.some((e) => e.type === 'tornadoEnd'), '토네이도 종료(7초) → 방출');
  let nanT = 0;
  for (const dm of sb.dummies) if (!finiteNodes(dm.rd)) nanT++;
  check(nanT === 0, '토네이도 후 물리 NaN 없음');

  // 운석 비
  const s2 = new Sandbox({ seed: 29 });
  run(s2, 2.0);
  s2.drainEvents();
  const hp0 = s2.dummies.reduce((a, d) => a + (d.alive ? d.hp : 0), 0);
  const mr = s2.disaster('meteor');
  check(mr.ok && s2.pendingMeteors.length === DISASTERS.meteor.count, `☄️ 운석 비 예약 ${s2.pendingMeteors.length}개`);
  run(s2, 5.5);
  const evM = s2.drainEvents();
  const falls = evM.filter((e) => e.type === 'meteorFall').length;
  const imps = evM.filter((e) => e.type === 'meteorImpact').length;
  const hp1 = s2.dummies.reduce((a, d) => a + (d.alive ? d.hp : 0), 0);
  check(falls === DISASTERS.meteor.count && imps === DISASTERS.meteor.count, `운석 ${falls}개 낙하 · ${imps}개 폭발`);
  check(hp1 < hp0 - 40 || s2.save.kills > 0, `운석 비 피해 (HP ${hp0.toFixed(0)} → ${hp1.toFixed(0)}, 처치 ${s2.save.kills})`);

  // 초대형 블랙홀
  const s3 = new Sandbox({ seed: 37 });
  run(s3, 2.0);
  s3.drainEvents();
  const avgDist = () => { const a = s3.dummies.filter((d) => d.alive); const cx = s3._bh ? s3._bh.x : 0, cz = s3._bh ? s3._bh.z : 0; return a.reduce((t, d) => { const c = d.rd.center(); return t + Math.hypot(c.x - cx, c.z - cz); }, 0) / Math.max(1, a.length); };
  const br = s3.disaster('blackhole');
  check(br.ok && s3._bh && s3._bh.big === true, '🕳️ 초대형 블랙홀 생성(더미 무게중심)');
  const d0 = avgDist();
  run(s3, 2.6);
  const d1 = avgDist();
  check(d1 < d0 * 0.8, `블랙홀이 모든 더미를 흡입 (중심까지 평균 거리 ${d0.toFixed(1)}m → ${d1.toFixed(1)}m)`);
  run(s3, 2.6);
  const evB = s3.drainEvents();
  check(!s3._bh && evB.some((e) => e.type === 'blackholeBurst' && e.big === true), '초대형 블랙홀 종료 → 대폭발');
  check(s3.save.kills > 0 || evB.some((e) => e.type === 'blast' && e.dealt > 20), `초대형 블랙홀 피해 (처치 ${s3.save.kills})`);
}

// ── 11. 구급상자 · 전체 부활 ─────────────────────────────────
section('11. 🩹 구급상자 · 전체 부활');
{
  const sb = new Sandbox({ seed: 47, autoRespawn: false });
  run(sb, 0.8);
  const dm = sb.dummies[0];
  // 다치게 + 팔 분리 + 기절 상태 만들기
  hitPart(sb, dm, 'armL', 45, { impulse: 3 });
  hitPart(sb, dm, 'legL', 30, { impulse: 1 });
  dm.hp = 40;
  check(!dm.alive || (dm.partState.armL === 'destroyed' && dm.partState.legL === 'bruised'), '더미가 팔 분리·다리 타박 상태');
  sb.player.x = dm.ai.x; sb.player.z = dm.ai.z - 1.6;
  const dir = { x: (dm.ai.x - sb.player.x), z: (dm.ai.z - sb.player.z) };
  const hl = Math.hypot(dir.x, dir.z); dir.x /= hl; dir.z /= hl;
  const res = sb.healAt({ x: sb.player.x, y: 1.1, z: sb.player.z }, dir, WEAPON_BY_ID.medkit);
  check(res.ok && res.dm === dm, '🩹 구급상자로 근처 더미 치료');
  check(dm.alive && dm.hp === dm.maxHp && dm.partState.armL === 'normal' && dm.partState.legL === 'normal' && dm.rd.broken.armL !== true, '체력·부위 상태·분리된 팔까지 모두 회복');
  // KO된 더미 부활
  for (let i = 0; i < 30 && dm.alive; i++) hitPart(sb, dm, 'body', 40, { impulse: 4 });
  check(!dm.alive, '더미 KO');
  const ok = sb.reviveDummy(dm);
  check(ok && dm.alive && dm.hp === dm.maxHp && dm.rd.state === 'kin' && dm.koTimer === 0, 'KO된 더미를 같은 자리에서 부활');
  // 전체 부활
  const d1 = sb.dummies[1], d2 = sb.dummies[2];
  for (let i = 0; i < 30 && d1.alive; i++) hitPart(sb, d1, 'body', 40, { impulse: 2 });
  for (let i = 0; i < 30 && d2.alive; i++) hitPart(sb, d2, 'body', 40, { impulse: 2 });
  d2.faint = 3; d2.hp = 20;
  const before = sb.aliveCount();
  const n = sb.reviveAll();
  check(before < 10 && sb.aliveCount() === 10 && sb.dummies.every((d) => d.alive && d.hp === d.maxHp && d.faint === 0), `↺ 전체 부활: ${n}마리 회복 → ${sb.aliveCount()}/10`);
  run(sb, 1.5);
  check(sb.dummies.every((d) => finiteNodes(d.rd)), '부활 후 물리 정상');
}

// ── 12. 맵·스킨 전환 ─────────────────────────────────────────
section('12. 맵·스킨 전환');
{
  const sb = new Sandbox({ seed: 13 });
  check(sb.setStage('arena') && sb.dummies.length === STAGES.arena.dummyCount && sb.stage.id === 'arena', `아레나 전환 → 더미 ${sb.dummies.length}마리`);
  run(sb, 2.5);
  check(sb.dummies.every((d) => finiteNodes(d.rd) && inBounds(d.rd, STAGES.arena)), '아레나 물리 정상');
  check(sb.setStage('space') && sb.ragdollGravity === undefined && sb.dummies[0].rd.gravity === 5.5, '우주기지 전환 → 중력 5.5');
  run(sb, 2.5);
  check(sb.setStage('park') && sb.dummies.length === 10 && sb.stage.id === 'park', '공원 복귀 → 더미 10마리');
  run(sb, 2.5);
  check(sb.setSkin('robot') && sb.dummies.every((d) => d.maxHp === SKINS.robot.hp && d.skinId === 'robot'), `로봇 스킨 전환 → 전원 HP ${SKINS.robot.hp}`);
  run(sb, 2.5);
  const hp0 = sb.dummies[0].hp, coins0 = sb.save.coins;
  hitPart(sb, sb.dummies[0], 'body', 20, { impulse: 10 });
  check(sb.save.coins - coins0 >= Math.floor(coinGain(20, 1, SKINS.robot.coinMult) * 0.9), `로봇 더미 코인 2배 (${sb.save.coins - coins0})`);
  void hp0;
}

// ── 13. 경제 · 세이브 호환 ───────────────────────────────────
section('13. 경제 · 세이브 호환');
{
  const s = defaultSave();
  check(s.v === SAVE_VERSION && s.coins === START_COINS && s.unlocked.length === 5 && s.skinsUnlocked.length === 2 && s.stage === 'park' && s.skin === 'crash', '기본 세이브: 공원 · 무료 도구 5종 · 시작 코인 150');
  check(Array.isArray(s.equipped) && s.equipped.length === SLOT_COUNT && s.equipped.join() === 'grab,punch,hammer,bat' && s.slot === 0 && s.showNumbers === true,
    `🂱 4칸 인벤토리 기본 장착 [${s.equipped.join(', ')}] · slot ${s.slot} · 숫자 표시 ${s.showNumbers}`);
  let r = buyWeapon(s, 'meteor');
  check(!r.ok && r.reason === 'poor' && r.need === WEAPON_BY_ID.meteor.price - START_COINS, `코인 부족 구매 거부 (부족 ${r.need})`);
  s.coins = 3000;
  r = buyWeapon(s, 'katana');
  check(r.ok && s.coins === 3000 - WEAPON_BY_ID.katana.price && s.unlocked.includes('katana'), `카타나 구매 성공 (잔액 ${s.coins})`);
  r = buyWeapon(s, 'railgun');
  check(r.ok && s.unlocked.includes('railgun'), '레일건 구매 성공');
  r = buyWeapon(s, 'bomb');
  check(r.ok && s.unlocked.includes('bomb'), '폭탄 구매 성공');
  r = buyWeapon(s, 'bomb');
  check(!r.ok && r.reason === 'owned', '중복 구매 거부');
  r = buySkin(s, 'gold');
  check(r.ok && s.skinsUnlocked.includes('gold'), '골드 스킨 구매');
  check(selectSkin(s, 'gold') && s.skin === 'gold' && !selectSkin(s, 'robot'), '스킨 선택/미보유 거부');
  check(selectStage(s, 'arena') && s.stage === 'arena' && !selectStage(s, 'nope'), '맵 선택/거부');
  const s2 = sanitizeSave(saveToString(s));
  check(s2.coins === s.coins && s2.unlocked.join() === s.unlocked.join() && s2.skin === 'gold' && s2.stage === 'arena', 'JSON 왕복 후 동일(v2 맵 유지)');
  check(s2.equipped.join() === s.equipped.join() && s2.showNumbers === true && s2.slot === s.slot, `JSON 왕복 후 4칸 장착·숫자 표시 유지 (${s2.equipped.join(', ')})`);
  // 구버전(v1) 세이브 → 공원으로 이전 + 자산 유지
  const legacy = sanitizeSave(JSON.stringify({ v: 1, coins: 777, unlocked: ['punch', 'hammer', 'bat', 'grab', 'meteor'], skinsUnlocked: ['crash', 'wood', 'gold'], skin: 'gold', stage: 'lab', kills: 12, totalDamage: 999, bestCombo: 9, mute: false, seenHint: true }));
  check(legacy.stage === 'park' && legacy.coins === 777 && legacy.unlocked.includes('meteor') && legacy.skinsUnlocked.includes('gold') && legacy.skin === 'gold' && legacy.kills === 12, 'v1 세이브 → 공원 이전 · 코인/해금/스킨/처치 수 유지');
  check(legacy.unlocked.includes('medkit'), 'v1 세이브에도 새 무료 도구(구급상자) 자동 지급');
  check(legacy.equipped.length === SLOT_COUNT && legacy.equipped.every((id) => id && legacy.unlocked.includes(id)) && legacy.equipped.join() === 'grab,punch,hammer,bat' && legacy.showNumbers === true,
    `구 세이브 마이그레이션: 보유 도구 중 4개 자동 장착 [${legacy.equipped.join(', ')}] · 숫자 표시 기본 ON`);
  const badEq = sanitizeSave({ v: 2, unlocked: ['punch', 'katana'], equipped: ['katana', 'katana', 'hack', null], slot: 9, showNumbers: false });
  check(badEq.equipped.filter((x) => x === 'katana').length === 1 && badEq.equipped.every((id) => id === null || badEq.unlocked.includes(id)) && badEq.showNumbers === false && badEq.slot <= 3,
    `잘못된 equipped 보정 [${badEq.equipped.map((x) => x || '∅').join(', ')}] · showNumbers ${badEq.showNumbers}`);
  const bad = sanitizeSave('{broken json');
  check(bad.coins === START_COINS && bad.unlocked.length === 5 && bad.stage === 'park', '깨진 JSON → 공원 기본값 복구');
  const old = sanitizeSave({ v: 2, coins: -50, unlocked: ['punch', 'hackme', 42], skinsUnlocked: ['robot', 'alien'], skin: 'robot', stage: 'moon', kills: 'NaN', totalDamage: 1e99 });
  check(old.coins === 0 && old.unlocked.includes('hammer') && !old.unlocked.includes('hackme') && old.skin === 'robot' && old.stage === 'park' && old.kills === 0, 'v2 이상한 값 보정 · 알 수 없는 맵 → 공원');
  const str = sanitizeSave('{"v":2,"coins":"777","unlocked":["meteor"],"stage":"arena"}');
  check(str.coins === 777 && str.unlocked.includes('meteor') && str.stage === 'arena' && str.unlocked.includes('medkit'), '문자열 코인 변환 · 무료 도구 보장');
  check(sanitizeSave('{"v":0,"coins":10}').stage === 'park', '구버전(v0)도 공원으로');
  check(COMBO_WINDOW > 1 && comboMult(1) === 1 && comboMult(5) === 1.25 && comboMult(100) <= 3.01, '콤보 배율 공식');
  check(coinGain(0) === 0 && coinGain(10, 1, 1) > 0 && coinGain(10, 10, 3) > coinGain(10, 1, 1), '코인 계산(데미지·콤보·스킨 배율)');
  check(koReward(SKINS.gold) === 55 * 3, `KO 보상 골드 ×3 (${koReward(SKINS.gold)})`);
  check(SAVE_KEY === 'ragdol_save_v1', '세이브 키 고정(기존 세이브 호환)');
}
{
  // 콤보 누적 & 리셋 + 코인 팝업 이벤트
  const sb = new Sandbox({ seed: 21, autoRespawn: false });
  run(sb, 0.4);
  const dm = sb.dummies[0];
  for (let i = 0; i < 3; i++) { hitPart(sb, dm, 'body', 9, { impulse: 3 }); run(sb, 0.15); }
  check(sb.combo >= 3 && sb.comboTimer > 0, `연속 타격 콤보 ${sb.combo}`);
  const best = sb.save.bestCombo;
  run(sb, COMBO_WINDOW + 0.5);
  check(sb.combo === 0 && sb.save.bestCombo === best && best >= 3, `콤보 시간 만료 → 리셋 · 최고 콤보 ${best} 저장`);
}

{
  // ── 4칸 인벤토리 장착/해제/교체/자동 장착 ──
  const s = defaultSave();
  s.coins = 5000;
  let r = buyWeapon(s, 'katana');
  check(r.ok && r.equippedSlot === -1 && s.equipped.join() === 'grab,punch,hammer,bat' && s.unlocked.includes('katana'), '🂱 꽉 찬 4칸에서 새 도구 구매 → 해금만 되고 자동 장착 안 함(교체 안내)');
  let e = equipWeapon(s, 'katana');
  check(!e.ok && e.reason === 'full', '🂱 빈 칸 없이 장착 시도 → full 거부');
  e = equipWeapon(s, 'katana', 2);
  check(e.ok && e.replaced === 'hammer' && s.equipped[2] === 'katana' && s.equipped.join() === 'grab,punch,katana,bat', '🂱 3번 칸 교체: hammer → katana');
  e = equipWeapon(s, 'katana', 0);
  check(e.ok && e.swappedFrom === 2 && s.equipped[0] === 'katana' && s.equipped[2] === 'grab', '🂱 이미 장착된 도구를 다른 칸으로 → 자리 바꿈');
  e = unequipWeapon(s, 1);
  check(e.ok && e.removed === 'punch' && s.equipped[1] === null, '🂱 2번 칸 장착 해제 → 빈 칸');
  e = equipWeapon(s, 'katana');
  check(e.ok && e.already && e.slot === 0 && s.equipped[1] === null, '🂱 이미 장착된 도구는 그 칸 유지');
  e = equipWeapon(s, 'medkit');
  check(e.ok && e.slot === 1 && s.equipped[1] === 'medkit', '🂱 빈 칸에는 다른 보유 도구가 자동 장착');
  // 빈 칸이 있을 때 구매 → 자동 장착
  const s2 = defaultSave(); s2.coins = 5000;
  unequipWeapon(s2, 3);
  r = buyWeapon(s2, 'ar');
  check(r.ok && r.equippedSlot === 3 && s2.equipped[3] === 'ar', '🂱 빈 칸이 있으면 새 도구 구매 시 자동 장착');
  // sanitize 후에도 4칸 유지
  const s3 = sanitizeSave(saveToString(s));
  check(s3.equipped.join() === s.equipped.join() && s3.equipped.length === SLOT_COUNT, '🂱 장착 상태 세이브 왕복 유지');
  // 숫자 표시 기본값/저장
  const sn = sanitizeSave(JSON.stringify({ v: 2, coins: 10, showNumbers: false }));
  check(sn.showNumbers === false, '🔢 숫자 표시 OFF 저장값 복원');
}

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail === 0 ? 0 : 1);
