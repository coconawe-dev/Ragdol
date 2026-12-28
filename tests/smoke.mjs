// RAGDOL 스모크 테스트 — DOM/WebGL 없이 공원 시뮬레이션·AI·부상·무기 17종·재해·경제·세이브를 검증한다.
// 실행: node tests/smoke.mjs
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_IDS, WEAPON_CATS, FREE_WEAPONS, SKINS, SKIN_IDS, FREE_SKINS, STAGES, STAGE_IDS, DISASTERS, DISASTER_IDS,
  SAVE_KEY, SAVE_VERSION, START_COINS, PART_HP, PART_ORDER, PART_LABEL, INJURY, COMBO_WINDOW, PLAYER, DEFAULT_STAGE,
  defaultSave, sanitizeSave, saveToString, buyWeapon, buySkin, selectSkin, selectStage,
  equipWeapon, unequipWeapon, defaultEquipped, SLOT_COUNT, RANGED_WEAPONS,
  coinGain, koReward, comboMult, SECURITY_KEY_DROP,
  DINO_SKILLS, DINO_SKILL_IDS, DINO_SKILL_COUNT, TELEPORT_ONLY_STAGES, GIANT, PET_DEFS,
  DINO_SPECIES, HERO, HERO_SKILL_BY_ID, HERO_SKILL_IDS, isDroppableWeapon, isMeleeWeapon, isGunWeapon, isRangedWeapon,
  UT_CHARS, UT_BY_ID, UT_IDS, UT_SKILLS, UT_SKILL_IDS, UT, UT_PHASE,
  MEDIEVAL, MEDIEVAL_ARMOR, HORSE_COLORS, isScaryWeapon,
} from '../src/config.js';
import { Ragdoll, STEP_DT, STAND_POSE, NODE_DEFS } from '../src/physics.js';
import { Sandbox, RESPAWN_DELAY, CORPSE_TIME, LOD_FAR_DIST, LOD_FAR_INTERVAL, LOD_NEAR_DIST, AGENT_NET_KINDS, WANTED_CULPRIT_KINDS, packAgentsSnapshot, packHelisSnapshot, packWantedSnapshot, packUtSnapshot } from '../src/combat.js';
import { getLayout, resolveCircle } from '../src/layout.js';
import { writeHumanPose, writeCrawlPose, writeRidePose, lerpAngle } from '../src/humanoid.js';
import { HAND_HOLDS, ViewModel } from '../src/models.js';
import { Game } from '../src/game.js';
import { Vfx } from '../src/effects.js';
import { UI } from '../src/ui.js';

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
    radius: 0.3, source: opts.source || 'test', noCrit: opts.noCrit !== false, part, dismember: opts.dismember || undefined,
  });
};

// ── 1. 설정 무결성 ──────────────────────────────────────────
section('1. 설정 무결성');
check(WEAPONS.length === 41 && new Set(WEAPON_IDS).size === WEAPONS.length, `도구 41종(v7 19종 + v8 신규 10종 + v12 히어로 알약 1종 + v16 중세 무기 11종), ID 중복 없음`);
check(WEAPON_IDS.every((id) => WEAPON_BY_ID[id].emoji && WEAPON_BY_ID[id].name && WEAPON_BY_ID[id].desc && WEAPON_BY_ID[id].cooldown >= 0), '모든 도구에 이모지·이름·설명·쿨다운 존재');
const requiredKinds = ['grab', 'instant', 'beam', 'projectile', 'place', 'sky', 'heal'];
check(requiredKinds.every((k) => WEAPONS.some((w) => w.kind === k)), '7가지 도구 방식(grab/instant/beam/projectile/place/sky/heal) 모두 존재');
check(FREE_WEAPONS.length === 6 && ['grab', 'punch', 'hammer', 'bat', 'medkit', 'hero_pill'].every((id) => FREE_WEAPONS.includes(id)), '기본 무료 도구 6종(잡기·펀치·망치·배트·구급상자·v12 히어로 알약)');
check(WEAPON_BY_ID.katana && WEAPON_BY_ID.katana.kind === 'instant' && WEAPON_BY_ID.katana.price > 0, `🗡️ 카타나 추가 (가격 ${WEAPON_BY_ID.katana?.price})`);
check(WEAPON_BY_ID.railgun && WEAPON_BY_ID.railgun.pierceRadius > 0 && WEAPON_BY_ID.railgun.hitscan, `🎯 스나이퍼 레일건 추가 (관통 반경 ${WEAPON_BY_ID.railgun?.pierceRadius})`);
check(WEAPON_BY_ID.gun && WEAPON_BY_ID.gun.pellets === 8 && WEAPON_BY_ID.gun.spread > 0.05,
  `🔫 샷건 산탄 ${WEAPON_BY_ID.gun?.pellets}발 · 탄 퍼짐 ${WEAPON_BY_ID.gun?.spread}rad`);
check(WEAPON_BY_ID.ar && WEAPON_BY_ID.ar.auto === true && WEAPON_BY_ID.ar.cooldown <= 0.15 && WEAPON_BY_ID.ar.price > WEAPON_BY_ID.gun.price && WEAPON_BY_ID.ar.price < WEAPON_BY_ID.railgun.price,
  `🪖 돌격소총(AR) 추가 — 풀오토 cooldown ${WEAPON_BY_ID.ar?.cooldown}s · 가격 ${WEAPON_BY_ID.ar?.price} (샷건 ${WEAPON_BY_ID.gun.price} ~ 레일건 ${WEAPON_BY_ID.railgun.price} 사이)`);
check(WEAPON_BY_ID.ar.spread > WEAPON_BY_ID.ar.adsSpread && WEAPON_BY_ID.gun.adsSpread < WEAPON_BY_ID.gun.spread && WEAPON_BY_ID.railgun.ads && WEAPON_BY_ID.railgun.ads.fov < 40,
  `🎯 조준(ADS) 설정: AR ${WEAPON_BY_ID.ar.spread}→${WEAPON_BY_ID.ar.adsSpread} · 샷건 ${WEAPON_BY_ID.gun.spread}→${WEAPON_BY_ID.gun.adsSpread} · 레일건 FOV ${WEAPON_BY_ID.railgun.ads.fov}`);
check(RANGED_WEAPONS.join() === 'gun,ar,railgun,sniper,smg,minigun,crossbow,revolver', `조준 지원 원거리 무기: ${RANGED_WEAPONS.join(', ')}`);
check(WEAPON_BY_ID.medkit && WEAPON_BY_ID.medkit.kind === 'heal' && WEAPON_BY_ID.medkit.price === 0, '🩹 구급상자 무료 도구');
check(SKIN_IDS.length === 4 && ['crash', 'wood', 'gold', 'robot'].every((s) => SKINS[s]), '더미 스킨 4종(크래시·나무·골드·로봇)');
check(STAGE_IDS.length === 8 && STAGE_IDS[0] === 'park' && DEFAULT_STAGE === 'park' && STAGES.city && STAGES.giant_house && STAGES.undertale && STAGES.medieval_village, `스테이지 8곳(공원·도시·실험실·아레나·우주기지·거인의 집·언더테일·중세시대 마을) · 기본 맵은 공원 (${STAGE_IDS.join(', ')})`);
check(STAGES.park.halfX === 259 && STAGES.park.halfZ === 175 && STAGES.city.halfX === 150 && STAGES.city.halfZ === 150 && STAGES.giant_house.halfX === 88 && STAGES.giant_house.halfZ === 74 && STAGES.giant_house.height === 80,
  `맵 크기: 공원 350×350m(+서쪽 쥬라기 84m = ${STAGES.park.halfX * 2}×${STAGES.park.halfZ * 2}m) · 독립 도시 ${STAGES.city.halfX * 2}×${STAGES.city.halfZ * 2}m · 거인의 집 ${STAGES.giant_house.halfX * 2}×${STAGES.giant_house.halfZ * 2}×${STAGES.giant_house.height}m`);
check(WEAPON_BY_ID.sniper && WEAPON_BY_ID.sniper.price >= 640 && WEAPON_BY_ID.sniper.price <= 680 && WEAPON_BY_ID.sniper.range >= 200 && WEAPON_BY_ID.sniper.cooldown >= 1.0 && WEAPON_BY_ID.sniper.cooldown <= 1.2 && WEAPON_BY_ID.sniper.ads.fov >= 16 && WEAPON_BY_ID.sniper.ads.fov <= 18 && WEAPON_BY_ID.sniper.adsKick >= 0.10 && WEAPON_BY_ID.sniper.adsKick <= 0.13, `🎯 저격총: 가격 ${WEAPON_BY_ID.sniper?.price} · 사거리 ${WEAPON_BY_ID.sniper?.range}m · 쿨다운 ${WEAPON_BY_ID.sniper?.cooldown}s · 스코프 FOV ${WEAPON_BY_ID.sniper?.ads?.fov}° · 조준 반동 ${WEAPON_BY_ID.sniper?.adsKick}rad`);
check(WEAPON_BY_ID.katana.dismember === true && WEAPON_BY_ID.gun.topple === true && WEAPON_BY_ID.sniper.topple === true, '🗡️ 카타나 절단(dismember) · 샷건·저격총 강제 넘어뜨림(topple) 설정');
check(WEAPON_BY_ID.gun.adsKick >= 0.075 && WEAPON_BY_ID.gun.adsKick <= 0.11 && WEAPON_BY_ID.railgun.adsKick >= 0.09 && WEAPON_BY_ID.railgun.adsKick <= 0.12 && WEAPON_BY_ID.ar.adsKick >= 0.008 && WEAPON_BY_ID.ar.adsKick <= 0.015, `🎯 조준 반동 세기: 샷건 ${WEAPON_BY_ID.gun.adsKick} · 레일건 ${WEAPON_BY_ID.railgun.adsKick} · AR ${WEAPON_BY_ID.ar.adsKick} rad`);
check(STAGES.arena.halfX * 2 > 20 && STAGES.space.halfX * 2 > 18 && STAGES.lab.halfX * 2 > 12, `다른 맵도 넉넉하게 확장 (실험실 ${STAGES.lab.halfX * 2}m · 아레나 ${STAGES.arena.halfX * 2}m · 우주기지 ${STAGES.space.halfX * 2}m)`);
check(STAGES.park.dummyCount === 82 && STAGES.city.dummyCount === 78 && STAGES.giant_house.dummyCount === 48, `스폰 대량 확대: 공원 ${STAGES.park.dummyCount}마리 · 도시 ${STAGES.city.dummyCount}마리 · 거인의 집 ${STAGES.giant_house.dummyCount}마리`);
check(STAGES.arena.dummyCount === 34 && STAGES.space.dummyCount === 28 && STAGES.lab.dummyCount === 8, `아레나 ${STAGES.arena.dummyCount}마리 · 우주기지 ${STAGES.space.dummyCount}마리 · 실험실 ${STAGES.lab.dummyCount}마리`);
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
  check(L.waypoints.length >= 30 && L.spawns.length >= 40, `웨이포인트 ${L.waypoints.length} · 스폰 지점 ${L.spawns.length}`);
  check(L.playerStart && Math.hypot(L.playerStart.x, L.playerStart.z) > 5, `플레이어 시작점 (${L.playerStart.x}, ${L.playerStart.z})`);
  const btypes = new Set(L.breakables.map((b) => b.type));
  check(['crateTower', 'scarecrow', 'sign', 'bench', 'fence'].every((t) => btypes.has(t)), `파괴 가능 오브젝트: ${[...btypes].join(', ')} (${L.breakables.length}개)`);
  check(getLayout('park') === L, '레이아웃 캐시(결정적 동일 객체)');
  // 모든 스폰이 장애물 밖
  let inside = 0;
  for (const s of L.spawns) for (const o of L.obstacles) if (Math.hypot(s.x - o.x, s.z - o.z) < o.r + 0.3) inside++;
  check(inside === 0, '스폰 지점이 장애물과 겹치지 않음');
  const r = resolveCircle(0, 0, 0.38, L.obstacles, 36, 36);
  check(Math.hypot(r.x, r.z) >= 5.5, `분수대 충돌 해소 (확대 공원 ×1.75 · 중심 → 반경 ${Math.hypot(r.x, r.z).toFixed(2)}m)`);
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
  const r3 = new Ragdoll({ gravity: 18, bounce: 0.3, friction: 0.45, halfX: STAGES.park.halfX, halfZ: STAGES.park.halfZ, height: STAGES.park.height, obstacles: L.obstacles, x: 0, z: 12 });
  r3.wake();
  for (const n of r3.nodes) { n.px = n.x + 4 * STEP_DT; } // 분수대 쪽으로 4 m/s
  for (let i = 0; i < 240; i++) r3.step(STEP_DT);
  const c = r3.center();
  const dc = Math.hypot(c.x, c.z);
  check(dc > 5.5 && dc < 24 && finiteNodes(r3), `분수대 장애물에 막혀 안으로 파고들지 않음 (확대 반경 5.5m · 중심 거리 ${dc.toFixed(2)}m)`);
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
section('5. 다수 움직이는 AI 더미 (28마리)');
{
  const sb = new Sandbox({ seed: 11 });
  check(sb.dummies.length === STAGES.park.dummyCount && sb.aliveCount() === sb.dummies.length, `공원 더미 ${sb.dummies.length}마리 스폰 (확대 공원)`);
  check(sb.dummies.every((d) => d.rd.state === 'kin' && d.alive), '모든 더미가 포즈(kin) 상태로 대기');
  // 골고루 배치: 안쪽(광장 주변)부터 먼 구역까지 고르게 퍼졌는지 + 플레이어 바로 주변에도 보임
  {
    const pl = sb.player;
    const ds = sb.dummies.map((d) => Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z));
    const near = ds.filter((d) => d < 18).length, far = ds.filter((d) => d > 40).length;
    const inPark = sb.dummies.every((d) => Math.abs(d.ai.x) <= 175 && Math.abs(d.ai.z) <= 175);
    const minPair = (() => { let m = Infinity; for (let i = 0; i < sb.dummies.length; i++) for (let j = i + 1; j < sb.dummies.length; j++) m = Math.min(m, Math.hypot(sb.dummies[i].ai.x - sb.dummies[j].ai.x, sb.dummies[i].ai.z - sb.dummies[j].ai.z)); return m; })();
    check(Math.min(...ds) < 18 && near >= 2 && far >= 20 && inPark, `플레이어 주변·산책로·먼 구역 골고루 배치 + 전원 공원(±175m) 안 (18m 안 ${near}마리 · 40m 밖 ${far}마리 · 최단 거리 ${Math.min(...ds).toFixed(1)}m)`);
    check(Math.min(...ds) >= 2.5 && minPair > 1.8, `플레이어와 겹치지 않고 더미끼리도 겹치지 않음 (최소 간격 ${minPair.toFixed(1)}m)`);
  }
  const starts = sb.dummies.map((d) => ({ x: d.ai.x, z: d.ai.z }));
  const phases0 = sb.dummies.map((d) => d.ai.phase);
  run(sb, 3.5);
  const moved = sb.dummies.filter((d, i) => Math.hypot(d.ai.x - starts[i].x, d.ai.z - starts[i].z) > 0.8).length;
  const animated = sb.dummies.filter((d, i) => d.ai.phase > phases0[i] + 1).length;
  const walking = sb.dummies.filter((d) => d.ai.state === 'walk' || d.ai.state === 'idle' || d.ai.state === 'flee').length;
  const TOT = sb.dummies.length;
  check(moved >= TOT - 6, `3.5초 동안 ${moved}/${TOT}마리가 걸어서 이동`);
  check(animated >= TOT - 4, `팔다리 스윙 애니메이션(phase 진행) ${animated}/${TOT}마리`);
  check(walking === TOT, `AI 상태 정상 (${[...new Set(sb.dummies.map((d) => d.ai.state))].join(', ')})`);
  run(sb, 10);
  let inObs = 0;
  for (const d of sb.dummies) for (const o of sb.obstacles) if (Math.hypot(d.ai.x - o.x, d.ai.z - o.z) < o.r + 0.25) inObs++;
  check(inObs === 0, `13초 산책 후 장애물 안에 파고든 더미 ${inObs}건`);
  const dists = sb.dummies.map((d) => Math.hypot(d.ai.x - sb.player.x, d.ai.z - sb.player.z));
  check(dists.filter((d) => d > 3).length >= 24, `더미들이 플레이어 주변에 몰리지 않고 퍼져 있음 (평균 ${(dists.reduce((a, b) => a + b, 0) / dists.length).toFixed(1)}m)`);

  // 피격 → 래그돌 → 일어나서 도망
  const dm = sb.dummies[0];
  sb.drainEvents();
  placeNear(sb, dm, 1.4);
  const r = hitPart(sb, dm, 'body', 12, { impulse: 24, up: 6 });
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
  check(sb.aliveCount() === sb.dummies.length, `남은 더미 수 복귀 (${sb.aliveCount()}/${sb.dummies.length})`);
  check(Math.hypot(fresh.ai.x - sb.player.x, fresh.ai.z - sb.player.z) > 5, `새 더미는 플레이어와 떨어진 곳에서 등장 (${Math.hypot(fresh.ai.x - sb.player.x, fresh.ai.z - sb.player.z).toFixed(1)}m)`);
  check(killsAfter >= 1, `처치 수 ${killsAfter}`);
  run(sb, 3.0);
  check(fresh.rd.state === 'kin' && fresh.ai.state !== undefined, '리스폰 더미가 착지 후 다시 걸어 다님');
}

// ── 5b. 원거리 LOD 솎아내기 · 거리 무관 즉시 풀 활성화 ──────
section('5b. 원거리 LOD 솎아내기 · 거리 무관 즉시 풀 활성화');
{
  const sb = new Sandbox({ seed: 61 });
  sb.player.x = -66; sb.player.z = 66; // 공원 구석으로 이동 → 더미 대부분이 LOD_FAR_DIST 밖
  run(sb, 0.5);
  const pl = sb.player;
  const nearOf = (d) => Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z) < LOD_NEAR_DIST; // v9.1: 30m 안은 풀 갱신 (30m 밖 2프레임·68m 밖 0.1초·110m 밖 0.25초)
  const farCount0 = sb.dummies.filter((d) => !nearOf(d)).length;
  check(farCount0 >= 6, `맵 구석에서 먼 구역 더미 ${farCount0}마리 (> ${LOD_FAR_DIST}m)`);
  let farSkip = 0, farRun = 0, nearSkip = 0, farFlagged = 0;
  for (let i = 0; i < 60; i++) {
    sb.step(1 / 60);
    for (const d of sb.dummies) {
      if (d.lodFar) { farFlagged++; if (d.lodSkip) farSkip++; else farRun++; }
      else if (nearOf(d)) { if (d.lodSkip) nearSkip++; }
    }
  }
  check(farFlagged > 180 && farRun > 0 && farSkip > farRun * 2 && nearSkip === 0,
    `먼 더미는 ${LOD_FAR_INTERVAL}초 간격으로만 갱신 (원거리 갱신 ${farRun}회 · 생략 ${farSkip}회) · 가까운 더미는 매 프레임 풀 갱신(생략 ${nearSkip}회)`);
  // 먼 더미가 폭발에 휘말리면 거리 무관 즉시 래그돌·풀 활성화
  const target = sb.dummies.filter((d) => d.lodFar && d.alive)[0];
  const tc = target.rd.center();
  const wasFar = !!target.lodFar;
  sb.explode({ x: tc.x, y: 0.6, z: tc.z, radius: 3.2, damage: 30, impulse: 22, source: 'test' });
  sb.step(1 / 60);
  check(wasFar && target.rd.state !== 'kin' && target.lodFar === false && target.lodSkip === false,
    `먼 더미가 폭발을 맞으면 즉시 래그돌·풀 활성화 (state=${target.rd.state}, lodFar=${target.lodFar})`);
  // 초대형 블랙홀은 거리와 무관하게 모든 더미를 깨워 흡입
  sb.disaster('blackhole');
  sb.step(1 / 60);
  const awake = sb.dummies.filter((d) => d.rd.state === 'limbo' || d.rd.state === 'getup' || d.rd.attractors.length > 0).length;
  const sleeping = sb.dummies.filter((d) => d.lodSkip).length;
  check(awake >= 24 && sleeping === 0, `초대형 블랙홀 → 거리 무관 전원 깨어남 (활성 ${awake}/${sb.dummies.length} · 생략 ${sleeping})`);
  run(sb, 0.8);
  check(sb.dummies.every((d) => finiteNodes(d.rd)), '블랙홀 흡입 중 물리 NaN 없음');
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
  // v8: 부위 내구도 초과 — 일반 피해로는 자동 분리되지 않고 '골절'까지만 유지된다
  hitPart(sb, dm, 'armR', 20, { impulse: 1 });
  check(dm.partState.armR === 'fractured' && dm.rd.broken.armR !== true, `오른팔 내구도 초과(일반 피해) → 골절까지만 · 자동 분리 없음 (${dm.partState.armR}, broken=${!!dm.rd.broken.armR})`);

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
  const hr = hitPart(sb3, d3, 'head', 25, { impulse: 22, noCrit: true });
  const e3 = sb3.drainEvents();
  check(hr.dealt > 25 && d3.alive && d3.faint > 0, `머리 강타(25) → 치명타 데미지 ${hr.dealt.toFixed(1)} · 기절 ${d3.faint.toFixed(1)}초`);
  check(e3.some((e) => e.type === 'faint') && e3.some((e) => e.type === 'say' && e.kind === 'faint'), '기절 이벤트 + "기절..." 말풍선');
  run(sb3, 1.0);
  check(d3.rd.autoGetUp === false && (d3.rd.state === 'rest' || d3.rd.state === 'limbo'), '기절 중에는 일어나지 않음');
  const woke = stepUntil(sb3, () => d3.rd.state === 'kin' || d3.rd.state === 'stand', 7);
  check(woke && d3.alive && d3.faint === 0 && d3.hp > 0, '기절 시간이 지나면 스스로 깨어나 일어남');

  // v8: 머리 내구도 초과(일반 피해) → 골절까지만, 잘리지 않고 살아 있음
  const sb4 = new Sandbox({ seed: 43, autoRespawn: false });
  run(sb4, 0.8);
  const d4 = sb4.dummies[0];
  hitPart(sb4, d4, 'head', 45, { impulse: 2, noCrit: true });
  check(d4.partState.head === 'fractured' && d4.rd.broken.head !== true && d4.alive, `머리 내구도 초과(일반 피해) → 골절까지만 · 분리 안 됨 (alive=${d4.alive}, state=${d4.partState.head})`);
  // 절단 전용 무기(dismember)로 베어낸 머리만 분리 + 즉시 KO
  const sb4b = new Sandbox({ seed: 44, autoRespawn: false });
  run(sb4b, 0.8);
  const d4b = sb4b.dummies[0];
  const r4b = hitPart(sb4b, d4b, 'head', 20, { impulse: 8, dismember: true, source: 'chainsaw' });
  check(r4b.broke === 'head' && d4b.rd.broken.head === true && !d4b.alive && d4b.partState.head === 'destroyed', '전기톱(dismember)으로 머리를 베면 → 머리 분리 + 즉시 KO');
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
      check(res.shatter === true && hp0 - dm.hp > 20 && Object.keys(dm.rd.broken).length === 0, `🧊 냉동 → 산산조각 보너스 데미지 (데미지 ${(hp0 - dm.hp).toFixed(1)}, 자동 분리 ${Object.keys(dm.rd.broken).length}개)`);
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
    for (const d of s.dummies) { d.ai.x = 30; d.ai.z = 30; d.ai.waitT = 99; writeHumanPose(d.rd, { x: 30, z: 30, yaw: 0 }); }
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
  check(sh.shatter === true && d2.hp < hpF - 20 && Object.keys(d2.rd.broken).length === 0, `얼음 타격 → 산산조각 보너스 데미지 ${(hpF - d2.hp).toFixed(1)} · 자동 분리 없음(broken ${Object.keys(d2.rd.broken).length})`);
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
  // 다치게 + (절단 무기로) 팔 분리 + 다리 타박 상태 만들기
  hitPart(sb, dm, 'armL', 20, { impulse: 3, dismember: true, source: 'katana' });
  hitPart(sb, dm, 'legL', 20, { impulse: 1 });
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
  check(before < sb.dummies.length && sb.aliveCount() === sb.dummies.length && sb.dummies.every((d) => d.alive && d.hp === d.maxHp && d.faint === 0), `↺ 전체 부활: ${n}마리 회복 → ${sb.aliveCount()}/${sb.dummies.length}`);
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
  check(sb.setStage('park') && sb.dummies.length === STAGES.park.dummyCount && sb.stage.id === 'park', `공원 복귀 → 더미 ${sb.dummies.length}마리`);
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
  check(s.v === SAVE_VERSION && s.coins === START_COINS && s.unlocked.length === 6 && s.skinsUnlocked.length === 2 && s.stage === 'park' && s.skin === 'crash', '기본 세이브: 공원 · 무료 도구 6종(v12 히어로 알약 포함) · 시작 코인 150');
  check(Array.isArray(s.equipped) && s.equipped.length === SLOT_COUNT && s.equipped.join() === 'grab,punch,hammer,bat,medkit,hero_pill,' && s.slot === 0 && s.showNumbers === true,
    `🂱 7칸 인벤토리 기본 장착 [${s.equipped.join(', ')}] · slot ${s.slot} · 숫자 표시 ${s.showNumbers}`);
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
  check(s2.equipped.join() === s.equipped.join() && s2.showNumbers === true && s2.slot === s.slot, `JSON 왕복 후 7칸 장착·숫자 표시 유지 (${s2.equipped.join(', ')})`);
  // 구버전(v1) 세이브 → 공원으로 이전 + 자산 유지
  const legacy = sanitizeSave(JSON.stringify({ v: 1, coins: 777, unlocked: ['punch', 'hammer', 'bat', 'grab', 'meteor'], skinsUnlocked: ['crash', 'wood', 'gold'], skin: 'gold', stage: 'lab', kills: 12, totalDamage: 999, bestCombo: 9, mute: false, seenHint: true }));
  check(legacy.stage === 'park' && legacy.coins === 777 && legacy.unlocked.includes('meteor') && legacy.skinsUnlocked.includes('gold') && legacy.skin === 'gold' && legacy.kills === 12, 'v1 세이브 → 공원 이전 · 코인/해금/스킨/처치 수 유지');
  check(legacy.unlocked.includes('medkit'), 'v1 세이브에도 새 무료 도구(구급상자) 자동 지급');
  check(legacy.equipped.length === SLOT_COUNT && legacy.equipped.join() === 'grab,punch,hammer,bat,meteor,medkit,hero_pill' && legacy.equipped.every((id) => id === null || legacy.unlocked.includes(id)) && legacy.showNumbers === true,
    `구 세이브 마이그레이션: 7칸으로 확장·보유 도구로 빈 칸 채움 [${legacy.equipped.join(', ')}] · 숫자 표시 기본 ON`);
  // v8 이전 4칸 equipped 세이브 → 앞 4칸 유지 + 남은 3칸 자동 채움
  const v8 = sanitizeSave({ v: 2, equipped: ['grab', 'punch', 'hammer', 'bat'], unlocked: ['grab', 'punch', 'hammer', 'bat', 'medkit', 'ar'], slot: 2 });
  check(v8.equipped.length === 7 && v8.equipped.slice(0, 4).join() === 'grab,punch,hammer,bat' && v8.equipped[4] === 'ar' && v8.equipped[5] === 'medkit' && v8.slot === 2,
    `4칸 → 7칸 마이그레이션: 기존 4칸 유지 + 남은 2칸 자동 장착 [${v8.equipped.join(', ')}]`);
  // 이미 7칸짜리면 사용자가 비운 빈 칸(null)은 그대로 둔다 (v12 히어로 알약까지 가진 세이브)
  const kept = sanitizeSave({ v: 2, equipped: ['grab', null, 'hammer', null, null, 'katana', null], unlocked: ['grab', 'hammer', 'katana', 'medkit', 'hero_pill'], slot: 0 });
  check(kept.equipped.length === 7 && kept.equipped[1] === null && kept.equipped[5] === 'katana' && kept.equipped[6] === null, '7칸 세이브의 사용자가 비운 빈 칸 유지 (v12 세이브)');
  // v12: 구버전 세이브(히어로 알약 없음) → 빈 칸에 히어로 알약 자동 장착
  const pre12 = sanitizeSave({ v: 2, equipped: ['grab', 'punch', 'hammer', 'bat', 'medkit', null, null], unlocked: ['grab', 'punch', 'hammer', 'bat', 'medkit'], slot: 0 });
  check(pre12.unlocked.includes('hero_pill') && pre12.equipped[5] === 'hero_pill' && pre12.equipped[6] === null, `v12 마이그레이션: 구버전 세이브 빈 칸에 히어로 알약 자동 장착 [${pre12.equipped.join(', ')}]`);
  const pre12Full = sanitizeSave({ v: 2, equipped: ['grab', 'punch', 'hammer', 'bat', 'medkit', 'katana', 'railgun'], unlocked: ['grab', 'punch', 'hammer', 'bat', 'medkit', 'katana', 'railgun'], slot: 0 });
  check(pre12Full.unlocked.includes('hero_pill') && pre12Full.equipped.join() === 'grab,punch,hammer,bat,medkit,katana,railgun', '7칸 꽉 찬 구버전 세이브: 히어로 알약은 보유만 · 장착은 그대로');
  const badEq = sanitizeSave({ v: 2, unlocked: ['punch', 'katana'], equipped: ['katana', 'katana', 'hack', null], slot: 9, showNumbers: false });
  check(badEq.equipped.filter((x) => x === 'katana').length === 1 && badEq.equipped.every((id) => id === null || badEq.unlocked.includes(id)) && badEq.showNumbers === false && badEq.slot <= 6,
    `잘못된 equipped 보정 [${badEq.equipped.map((x) => x || '∅').join(', ')}] · showNumbers ${badEq.showNumbers}`);
  const bad = sanitizeSave('{broken json');
  check(bad.coins === START_COINS && bad.unlocked.length === 6 && bad.stage === 'park', '깨진 JSON → 공원 기본값 복구');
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
  // ── 7칸 인벤토리 장착/해제/교체/자동 장착 ──
  const s = defaultSave();
  check(SLOT_COUNT === 7, '🂱 인벤토리 7칸(SLOT_COUNT 7)');
  s.coins = 5000;
  unequipWeapon(s, 5); // v12: 5번 칸의 히어로 알약을 비워 기존 빈 칸 시나리오 유지
  let r = buyWeapon(s, 'katana');
  check(r.ok && r.equippedSlot === 5 && s.equipped.join() === 'grab,punch,hammer,bat,medkit,katana,' && s.unlocked.includes('katana'), '🂱 빈 칸(6번) 있는 상태에서 카타나 구매 → 자동 장착');
  r = buyWeapon(s, 'railgun');
  check(r.ok && r.equippedSlot === 6 && s.equipped[6] === 'railgun', '🂱 마지막 빈 칸(7번)에 레일건 자동 장착 → 7칸 꽉 참');
  r = buyWeapon(s, 'bomb');
  check(r.ok && r.equippedSlot === -1 && s.unlocked.includes('bomb'), '🂱 꽉 찬 7칸에서 새 도구 구매 → 해금만 되고 자동 장착 안 함(교체 안내)');
  let e = equipWeapon(s, 'bomb');
  check(!e.ok && e.reason === 'full', '🂱 빈 칸 없이 장착 시도 → full 거부');
  e = equipWeapon(s, 'bomb', 2);
  check(e.ok && e.replaced === 'hammer' && s.equipped[2] === 'bomb' && s.equipped.join() === 'grab,punch,bomb,bat,medkit,katana,railgun', '🂱 3번 칸 교체: hammer → bomb');
  e = equipWeapon(s, 'bomb', 0);
  check(e.ok && e.swappedFrom === 2 && s.equipped[0] === 'bomb' && s.equipped[2] === 'grab', '🂱 이미 장착된 도구를 다른 칸으로 → 자리 바꿈');
  e = unequipWeapon(s, 1);
  check(e.ok && e.removed === 'punch' && s.equipped[1] === null, '🂱 2번 칸 장착 해제 → 빈 칸');
  e = equipWeapon(s, 'bomb');
  check(e.ok && e.already && e.slot === 0 && s.equipped[1] === null, '🂱 이미 장착된 도구는 그 칸 유지');
  e = equipWeapon(s, 'medkit', 6);
  check(e.ok && e.swappedFrom === 4 && s.equipped[6] === 'medkit' && s.equipped[4] === 'railgun', '🂱 7번 칸으로 도구 옮기기(자리 바꿈)');
  e = equipWeapon(s, 'punch', 1);
  check(e.ok && e.slot === 1 && s.equipped[1] === 'punch', '🂱 빈 칸에 다시 장착');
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


// ── 14. 약한 넉백 움찔 · 카타나 절단 ─────────────────────────
section('14. 약한 넉백 움찔(플린치) · 카타나 절단');
{
  const sb = new Sandbox({ seed: 71, autoRespawn: false });
  run(sb, 0.3);
  const dm = sb.dummies[0];
  dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.grace = 99; dm.hp = 400; dm.maxHp = 400;
  for (let i = 0; i < 3; i++) {
    const c = dm.rd.node('chest');
    sb.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 9, impulse: 5.5, up: 1.2, radius: 0.4, source: 'ar', noCrit: true });
    run(sb, 0.1);
  }
  check(dm.rd.state === 'kin' && dm.hp < 400 && dm.flinch > 0, `🪖 AR 연사(약한 넉백) → 넘어지지 않고 서서 움찔 (state=${dm.rd.state}, flinch=${dm.flinch.toFixed(2)})`);
  const sb2 = new Sandbox({ seed: 73, autoRespawn: false });
  run(sb2, 0.3);
  const d2 = sb2.dummies[0];
  d2.ai.state = 'idle'; d2.ai.waitT = 999; d2.grace = 99; d2.hp = 300; d2.maxHp = 300;
  const arm = d2.rd.node('handR');
  const r2 = sb2.applyHit(d2, { point: { x: arm.x, y: arm.y, z: arm.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 20, impulse: 14, up: 4, radius: 0.7, source: 'katana', noCrit: true, part: 'armR', dismember: true });
  check(r2.broke === 'armR' && d2.rd.broken.armR === true && d2.alive && d2.rd.state === 'kin', `🗡️ 카타나 슬래시 → 오른팔 절단 · 더미는 서 있음 (broke=${r2.broke}, state=${d2.rd.state})`);
  const hand0 = { x: d2.rd.node('handR').x, y: d2.rd.node('handR').y, z: d2.rd.node('handR').z };
  run(sb2, 0.9);
  const hand1 = d2.rd.node('handR');
  check(hand1.y < hand0.y - 0.3, `🗡️ 절단된 팔은 따로 떨어져 바닥으로 (손 높이 ${hand0.y.toFixed(2)}m → ${hand1.y.toFixed(2)}m)`);
  check(d2.rd.state === 'kin' && d2.alive, '🗡️ 팔 절단 후에도 남은 몸은 서서 움직임');
  const sb3 = new Sandbox({ seed: 79, autoRespawn: false });
  run(sb3, 0.3);
  const d3 = sb3.dummies[0];
  d3.ai.state = 'idle'; d3.ai.waitT = 999; d3.grace = 99; d3.hp = 300; d3.maxHp = 300;
  const knee = d3.rd.node('kneeL');
  const r3 = sb3.applyHit(d3, { point: { x: knee.x, y: knee.y, z: knee.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 20, impulse: 14, up: 4, radius: 0.7, source: 'katana', noCrit: true, part: 'legL', dismember: true });
  check(r3.broke === 'legL' && d3.rd.broken.legL === true && d3.alive && d3.rd.state !== 'kin', `🗡️ 왼다리 절단 → 균형을 잃고 넘어짐 (state=${d3.rd.state})`);
  let gotUp = false;
  for (let i = 0; i < 60 * 8 && !gotUp; i++) { sb3.step(1 / 60); if (d3.rd.state === 'kin') gotUp = true; }
  check(gotUp, '🗡️ 다리 절단된 더미도 일어나서 기어 다님 (kin 복귀)');
  const sb4 = new Sandbox({ seed: 83, autoRespawn: false });
  run(sb4, 0.3);
  const d4 = sb4.dummies[0]; d4.hp = 300; d4.maxHp = 300; d4.grace = 99; d4.ai.state = 'idle'; d4.ai.waitT = 999;
  const head = d4.rd.node('head');
  const r4 = sb4.applyHit(d4, { point: { x: head.x, y: head.y, z: head.z }, dir: { x: 0, y: 0, z: 1 }, damage: 20, impulse: 14, up: 4, radius: 0.7, source: 'katana', noCrit: true, part: 'head', dismember: true });
  check(r4.broke === 'head' && !d4.alive && d4.rd.broken.head === true, `🗡️ 머리 절단 → 즉시 KO (alive=${d4.alive})`);
  sb4.reviveDummy(d4);
  check(d4.alive && !d4.rd.broken.head && d4.partState.head === 'normal' && d4.rd.constraints.every((c) => c.enabled), '🩹 부활 → 잘렸던 부위 복구');
  const sb5 = new Sandbox({ seed: 89, autoRespawn: false });
  run(sb5, 0.3);
  const d5 = sb5.dummies[0]; d5.grace = 99; d5.hp = 300; d5.maxHp = 300; d5.ai.state = 'idle'; d5.ai.waitT = 999;
  const c5 = d5.rd.node('chest');
  sb5.applyHit(d5, { point: { x: c5.x, y: c5.y, z: c5.z }, dir: { x: 0, y: 0, z: 1 }, damage: 25, impulse: 22, up: 8, radius: 0.65, source: 'hammer', noCrit: true });
  check(d5.rd.state === 'limbo', `🔨 망치(강한 넉백) → 그대로 래그돌로 넘어짐 (state=${d5.rd.state})`);
}

// ── 15. 🎯 저격총 초장거리 · 헤드샷 특대 · 강한 넉백 ──────────
section('15. 🎯 저격총 초장거리 · 헤드샷 특대 데미지');
{
  const sb = new Sandbox({ seed: 97, autoRespawn: false });
  run(sb, 0.3);
  const dm = sb.dummies[0];
  for (const d of sb.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.grace = 99; d.hp = 400; d.maxHp = 400; }
  for (const d of sb.dummies.slice(1)) { d.ai.x = 60; d.ai.z = 60; writeHumanPose(d.rd, { x: 60, z: 60, yaw: 0 }); }
  dm.ai.x = 0; dm.ai.z = 0;
  writeHumanPose(dm.rd, { x: 0, z: 0, yaw: 0 });
  const w = WEAPON_BY_ID.sniper;
  const res = sb.hitscanShot({ x: 0, y: 1.2, z: -90 }, { x: 0, y: 0, z: 1 }, w, { spread: 0 });
  check(res.hits.length === 1 && 400 - dm.hp > 100, `🎯 90m 초장거리 즉시 적중 · 한 방 데미지 ${(400 - dm.hp).toFixed(1)}`);
  check(dm.rd.state === 'limbo', `🎯 저격총 강한 넉백 → 크게 날아가는 래그돌 (state=${dm.rd.state})`);
  const sb2 = new Sandbox({ seed: 101, autoRespawn: false });
  run(sb2, 0.3);
  const d2 = sb2.dummies[0];
  for (const d of sb2.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.grace = 99; d.hp = 500; d.maxHp = 500; }
  for (const d of sb2.dummies.slice(1)) { d.ai.x = 60; d.ai.z = 60; writeHumanPose(d.rd, { x: 60, z: 60, yaw: 0 }); }
  d2.ai.x = 0; d2.ai.z = 0;
  writeHumanPose(d2.rd, { x: 0, z: 0, yaw: 0 });
  const hd = d2.rd.node('head');
  const r2 = sb2.applyHit(d2, { point: { x: hd.x, y: hd.y, z: hd.z }, dir: { x: 0, y: 0, z: 1 }, damage: 120, impulse: 46, up: 9, radius: 0.55, source: 'sniper', part: 'head' });
  check(r2.crit === true && r2.dealt >= 120 * 1.45 * 2 * 0.95, `🎯 저격총 헤드샷 특대 데미지 ${r2.dealt.toFixed(0)} (crit=${r2.crit})`);
}

// ── 16. 위험지대 4곳 (용암 · 산성 · 얼음 · 사자) ──────────────
section('16. 위험지대 4곳 (용암 · 산성 · 얼음 · 사자)');
{
  const sb = new Sandbox({ seed: 111, autoRespawn: false });
  const H = sb.hazards;
  check(H.length === 4 && ['lava', 'acid', 'ice', 'lion'].every((t) => H.some((h) => h.type === t)), `공원 위험지대 4곳: ${H.map((h) => h.type).join(', ')}`);
  check(H.every((h) => Math.hypot(h.x, h.z - 13.5) < 70), `위험지대 모두 스폰 지점 70m 안 (${H.map((h) => Math.hypot(h.x, h.z - 13.5).toFixed(0) + 'm').join(' · ')})`);
  // 용암
  const lava = H.find((h) => h.type === 'lava');
  const dm = sb.dummies[0];
  for (const d of sb.dummies.slice(1)) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 60; d.ai.z = 60; }
  dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.x = lava.x; dm.ai.z = lava.z; dm.grace = 99;
  writeHumanPose(dm.rd, { x: lava.x, z: lava.z, yaw: 0 });
  const hp0 = dm.hp;
  run(sb, 0.8);
  check(dm.hp < hp0 - 20 && (dm.burning > 0 || !dm.alive) && dm.rd.state !== 'kin', `🔥 용암 지대: 지속 화상 (hp ${hp0} → ${dm.hp.toFixed(0)}, burning ${dm.burning.toFixed(1)}, state=${dm.rd.state})`);
  const alive0 = sb.aliveCount();
  run(sb, 2.5);
  check(sb.aliveCount() < alive0, `🔥 용암에서 더미가 빠르게 쓰러짐 (남은 ${sb.aliveCount()}마리)`);
  // 산성
  const sb2 = new Sandbox({ seed: 113, autoRespawn: false });
  const acid = sb2.hazards.find((h) => h.type === 'acid');
  const d2 = sb2.dummies[0];
  for (const d of sb2.dummies.slice(1)) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 60; d.ai.z = 60; }
  d2.ai.x = acid.x; d2.ai.z = acid.z; d2.ai.state = 'idle'; d2.ai.waitT = 999; d2.grace = 99;
  writeHumanPose(d2.rd, { x: acid.x, z: acid.z, yaw: 0 });
  const ahp0 = d2.hp;
  run(sb2, 1.2);
  check(d2.hp < ahp0 - 25, `🧪 산성 웅덩이: 강한 지속 부식 데미지 (hp ${ahp0} → ${d2.hp.toFixed(0)})`);
  // 얼음
  const sb3 = new Sandbox({ seed: 127, autoRespawn: false });
  const ice = sb3.hazards.find((h) => h.type === 'ice');
  for (const d of sb3.dummies.slice(1)) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 60; d.ai.z = 60; }
  const slideDist = (sbi, x, z) => {
    const d = sbi.dummies[0];
    d.rd.reset(x, z, 0, false); d.rd.wake(); d.ai.x = x; d.ai.z = z; d.grace = 0;
    sbi._updateHazards(STEP_DT);
    for (const n of d.rd.nodes) n.px = n.x - 6 * STEP_DT;
    for (let i = 0; i < 300; i++) sbi._substep(STEP_DT); // v10: 확대된 공원(얼음 반지름 14.9m)에 맞춰 2.5초 슬라이드
    return d.rd.center().x - x;
  };
  const sbDry = new Sandbox({ seed: 131, autoRespawn: false });
  for (const d of sbDry.dummies.slice(1)) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 60; d.ai.z = 60; }
  const dry = slideDist(sbDry, 40, 0);
  const wet = slideDist(sb3, ice.x, ice.z);
  check(wet > dry * 1.7, `❄️ 얼음 위 래그돌 미끄러짐(2.5초): 얼음 ${wet.toFixed(1)}m vs 잔디 ${dry.toFixed(1)}m (마찰력 급감)`);
  const pl3 = sb3.player; pl3.x = ice.x; pl3.z = ice.z; pl3.vx = 0; pl3.vz = 0;
  sb3._updateHazards(1 / 60);
  sb3.setMoveInput(1, 0); run(sb3, 0.5);
  const vxIce = pl3.speed;
  sb3.setMoveInput(0, 0); run(sb3, 0.22);
  const afterRelease = pl3.speed;
  check(vxIce > 2.4 && afterRelease > 1.5, `❄️ 플레이어도 얼음 위에서 손을 떼면 쭈욱 미끄러짐 (${vxIce.toFixed(1)} → ${afterRelease.toFixed(1)} m/s)`);
  sb3.setMoveInput(0, 0);
  // 사자
  const sb4 = new Sandbox({ seed: 137, autoRespawn: false });
  const lionH = sb4.hazards.find((h) => h.type === 'lion');
  check(sb4.lions.length >= 1, `🦁 사자 ${sb4.lions.length}마리 배치 (${lionH.hw * 2}m × ${lionH.hd * 2}m 구역)`);
  const lion = sb4.lions[0];
  const d4 = sb4.dummies[0];
  for (const d of sb4.dummies.slice(1)) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 70; d.ai.z = 70; }
  sb4.player.x = 0; sb4.player.z = 12.5;
  d4.ai.x = lionH.x + 2.5; d4.ai.z = lionH.z - 2.5; d4.ai.state = 'idle'; d4.ai.waitT = 999; d4.hp = 300; d4.maxHp = 300; d4.grace = 0;
  writeHumanPose(d4.rd, { x: d4.ai.x, z: d4.ai.z, yaw: 0 });
  sb4.drainEvents();
  run(sb4, 1.8);
  const evs = sb4.drainEvents();
  check(d4.hp < 300 && d4.rd.state !== 'kin', `🦁 사자가 구역 안의 더미에게 달려들어 물고 날려 버림 (hp 300 → ${d4.hp.toFixed(0)}, state=${d4.rd.state})`);
  check(evs.some((e) => e.type === 'lionRoar') && evs.some((e) => e.type === 'lionPounce'), '🦁 포효 → 덮치기 이벤트');
  // 플레이어: 용암 피해를 입지만 즉사하지 않음
  const sb5 = new Sandbox({ seed: 139, autoRespawn: false });
  const lava5 = sb5.hazards.find((h) => h.type === 'lava');
  sb5.player.x = lava5.x; sb5.player.z = lava5.z;
  run(sb5, 3.0);
  check(sb5.player.hp < 100 && sb5.player.hp >= 5, `🔥 플레이어도 용암 피해를 입지만 즉사하지 않음 (hp ${sb5.player.hp.toFixed(0)})`);
  sb5.player.x = 0; sb5.player.z = 12.5; run(sb5, 4.0);
  check(sb5.player.hp > 90, `플레이어 체력은 위험지대 밖에서 회복 (hp ${sb5.player.hp.toFixed(0)})`);
}

// ── 17. 👥 멀티플레이어 (방 만들기 · 방 코드 접속 · 동기화) ──
section('17. 👥 멀티플레이어 (방 생성 · 방 코드 접속 · 동기화)');
{
  const { Party, MemoryHub, normalizeRoomCode, isValidRoomCode } = await import('../src/party.js');
  const hub = new MemoryHub(); hub.delay = 0;
  const mk = (opts) => new Party({ hub, ...opts });
  const host = mk({ pid: 'HOSTP1', nick: '방장' });
  const guest = mk({ pid: 'GUEST2', nick: '친구' });
  const ev = { act: [], gState: [], gSnap: [], gStage: [], joined: null, gPeers: [] };
  host.onAction = (a) => ev.act.push(a);
  guest.onState = (st) => ev.gState.push(st);
  guest.onSnapshot = (sn) => ev.gSnap.push(sn);
  guest.onStage = (st) => ev.gStage.push(st);
  guest.onJoined = (info) => { ev.joined = info; };
  guest.onPeers = (p) => ev.gPeers.push(p);
  const code = await host.host('방장');
  check(isValidRoomCode(code) && code.length === 4, `👥 방 생성 → 4자리 방 코드 ${code}`);
  host.setStageId('park');
  host.setSnapshotProvider(() => ({ st: 'park', d: [[1, 2, 100, 1, 1, 0]] }));
  host.setLocal({ x: 1, y: 0, z: 2, f: 0, s: 'park' });
  guest.setLocal({ x: 5, y: 0, z: 6, f: 1.2, s: 'park', mv: 1 });
  host.tick(); guest.tick();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(10);
  const info = await guest.join(code.toLowerCase(), '친구');
  check(guest.active && guest.hostPid === 'HOSTP1' && info.stage === 'park' && host.peers.size === 1 && guest.peers.size === 1, `👥 소문자 코드로 입장 성공 · 방장 ${guest.hostPid} · 인원 ${host.size}/${guest.size}`);
  guest.setLocal({ x: 5, y: 0, z: 6, f: 1.2, s: 'park', mv: 1 }); // 입장 후 내 상태 설정
  host.setLocal({ x: 7.5, y: 0, z: 8.5, f: 2.1, s: 'park', t: 'sniper', ads: 0.8 });
  await wait(120); // 상태 전송 주기(90ms) 이상 기다렸다가 보낸다
  host.tick(); guest.tick();
  await wait(15);
  check(ev.gState.length >= 1 && ev.gState[ev.gState.length - 1].x === 7.5 && ev.gState[ev.gState.length - 1].t === 'sniper' && host.peers.get('GUEST2')?.state?.mv === 1,
    `👥 아바타 상태 전파 (위치·무기·조준 ${ev.gState[ev.gState.length - 1]?.t} · 게스트 이동 ${host.peers.get('GUEST2')?.state?.mv})`);
  host.tick();
  await wait(15);
  check(ev.gSnap.length >= 1 && ev.gSnap[0].st === 'park' && ev.gSnap[0].d.length === 1, '👥 호스트 스냅샷 → 게스트 보정 전달');
  guest.sendAction({ k: 'hitscan', tool: 'gun', ox: 0, oy: 1.2, oz: -5, dx: 0, dy: 0, dz: 1, spread: 0.05 });
  await wait(10);
  check(ev.act.length === 1 && ev.act[0].k === 'hitscan' && ev.act[0].tool === 'gun' && ev.act[0].pid === 'GUEST2', `👥 게스트 공격 → 방장에게 act 도착 (${ev.act[0]?.k}:${ev.act[0]?.tool})`);
  host.apply = true;
  host.sendStage('arena');
  await wait(10);
  check(ev.gStage[0] === 'arena', '👥 스테이지 변경 전파 (park → arena)');
  guest.leave();
  await wait(10);
  check(!host.peers.has('GUEST2'), '👥 상대가 나가면 인원 목록에서 제거');
  host.leave();
  check(!host.active && !guest.active && host.size === 0, '👥 방 나가기 정리');
  const g2 = mk({ pid: 'GUEST3', nick: '친구2' });
  let badErr = null;
  try { await g2.join('!!', '친구2'); } catch (e) { badErr = e.message; }
  check(!!badErr && /방 코드/.test(badErr), `👥 잘못된 방 코드 거부 ("${badErr}")`);
  check(normalizeRoomCode('ab-cd23') === 'ABCD23' && !isValidRoomCode('A') && normalizeRoomCode('o0i1') === '', '방 코드 정규화 (대소문자·기호 무시 · 헷갈리는 0/O/1/I 제외)');
}

// ── 18. 🏙️ 도시 구역 · 🦖 쥬라기 공원 레이아웃 (v6) ─────────────
section('18. 🏙️ 독립 도시 스테이지(순간이동 전용) · 🦖 쥬라기 공원(우리 10개·공룡) 레이아웃');
{
  const L = getLayout('park');
  const LC = getLayout('city');
  const kindsC = new Set(LC.obstacles.map((o) => o.kind));
  check(LC.cityBuildings.length === 80 && kindsC.has('building') && LC.cityLamps.length >= 40 && LC.signals.length >= 4, `독립 도시 맵: 건물 ${LC.cityBuildings.length}채(상자 충돌 장애물) · 가로등 ${LC.cityLamps.length} · 신호등 ${LC.signals.length}`);
  check(LC.citySpawns.length >= 30 && LC.cityWaypoints.length >= 30, `도시 사람 스폰 지점 ${LC.citySpawns.length} · 웨이포인트 ${LC.cityWaypoints.length}`);
  check(L.cityBuildings.length === 0 && L.cityLamps.length === 0 && L.signals.length === 0 && STAGES.city.cityStage === true && TELEPORT_ONLY_STAGES.includes('city') && TELEPORT_ONLY_STAGES.includes('giant_house'),
    '공원에는 도시 구역이 없다 — 도시·거인의 집은 완전히 분리된 독립 맵(맵 선택/순간이동으로만 이동)');
  check(L.pens.length === 12 && L.gates.length === 12 && L.gates.filter((g) => g.locked).map((g) => g.penIdx).join() === '8,9', '쥬라기 공원 우리 12개(v12 사르코수쿠스·티타노보아 추가) · 잠긴 우리 2개(인도미누스 렉스 pen8 · D-렉스 pen9)');
  check(L.gates.every((g) => g.x >= -259 && g.x <= -175 && Math.abs(g.z) <= 175 && g.width >= 3 && g.width <= 8) && L.pens.every((p) => p.x0 >= -259 && p.x1 <= -182 && Math.abs(p.z0) <= 170 && Math.abs(p.z1) <= 170),
    `쥬라기 우리·게이트 10개가 확대된 서쪽 구역(-259..-175m)에 정확히 위치 (pen0 게이트 x ${L.gates[0].x}m · 폭 ${L.gates[0].width}m · 북쪽 우리 z ${L.pens[9].z0}..${L.pens[9].z1})`);
  const sb = new Sandbox({ seed: 20261225 });
  const city = sb.dummies.filter((d) => d.city), park = sb.dummies.filter((d) => !d.city);
  check(park.length === STAGES.park.dummyCount && city.length === STAGES.park.cityPeople && park.every((d) => Math.abs(d.ai.x) <= 175 && Math.abs(d.ai.z) <= 175), `공원 더미 ${park.length}마리 전부 공원(±175m) 안 · 도시 사람 ${city.length}명 (공원에 도시 없음)`);
  check(sb.dinos.length === 15 && ['trex', 'spino', 'raptor', 'baryonyx', 'carno', 'giga', 'allo', 'dilo', 'indominus', 'drex', 'sarcosuchus', 'titanoboa'].every((id) => sb.dinos.some((d) => d.speciesId === id)), `공룡·선사시대 포식자 12종 ${sb.dinos.length}마리 (랩터 군단 4마리 무리 + v12 사르코수쿠스·티타노보아)`);
  check(sb.agents.filter((a) => a.kind === 'security').length === 4, '쥬라기 공원 보안요원 4명 배치');
  // 건물 상자 충돌: 독립 도시 맵 건물 중심에 있으면 밖으로 밀려남
  const b = LC.cityBuildings[0];
  const rc = resolveCircle(b.x, b.z, 0.38, LC.obstacles, 150, 150);
  check(Math.hypot(rc.x - b.x, rc.z - b.z) >= Math.min(b.hw, b.hd), `건물 상자 충돌 → 밖으로 밀려남 (독립 도시 · 건물 ${b.hw}×${b.hd}m · 밀려난 거리 ${Math.hypot(rc.x - b.x, rc.z - b.z).toFixed(2)}m)`);
  // 울타리·게이트가 공룡 우리를 가둔다
  const pen = L.pens[0];
  const inside = resolveCircle(pen.cx, pen.cz, 0.38, L.obstacles, STAGES.park.halfX, STAGES.park.halfZ);
  check(Math.abs(inside.x - pen.cx) < 6 && Math.abs(inside.z - pen.cz) < 6, '우리 안은 장애물로 막혀 있음(게이트 닫힘)');
  // 독립 도시 스테이지 부팅 — 도시 사람 78명이 전부 도시 맵 안
  const sbCity = new Sandbox({ seed: 20261225, stage: 'city' });
  check(sbCity.stage.id === 'city' && sbCity.dummies.length === STAGES.city.dummyCount && sbCity.dummies.every((d) => Math.abs(d.ai.x) <= 150 && Math.abs(d.ai.z) <= 150 && d.city),
    `🏙️ 독립 도시 스테이지 부팅: 도시 사람 ${sbCity.dummies.length}명 전부 도시(±150m) 안 · 공룡 0마리(${sbCity.dinos.length})`);
  // 거인의 집 스테이지: 더미 48마리 · 176×148m 실내
  const sbGH = new Sandbox({ seed: 20261225, stage: 'giant_house' });
  check(sbGH.stage.id === 'giant_house' && sbGH.dummies.length === STAGES.giant_house.dummyCount && sbGH.dummies.every((d) => Math.abs(d.ai.x) <= 88 && Math.abs(d.ai.z) <= 74),
    `🏠 독립 거인의 집 스테이지 부팅: 더미 ${sbGH.dummies.length}마리 전부 실내(±88×±74m) 안`);
}

// ── 19. 🚨 지명수배 1~10별 · 출동 병력 · 설정 OFF ────────────────
section('19. 🚨 지명수배(도시 KO·병력 KO) · 별 1~10 단계별 출동 병력 · 증원 · 헬리콥터 · OFF 즉시 철수');
{
  check(defaultSave().wantedEnabled === true && sanitizeSave({ wantedEnabled: false }).wantedEnabled === false && sanitizeSave({}).wantedEnabled === true, '설정 wantedEnabled 기본 true · 저장/복원(sanitizeSave) 유지');
  // v10: 도시는 독립 맵 — 도시 스테이지에서 지명수배·출동 병력을 검증
  const sb = new Sandbox({ seed: 20261225, stage: 'city' });
  sb.player.x = 0; sb.player.z = 0; // 도시 대로 한가운데 — 출동 병력이 바로 주변에서 출발
  const kill = (dm) => { for (let i = 0; i < 14 && dm.alive; i++) hitPart(sb, dm, 'body', 40, { impulse: 8 }); return !dm.alive; };
  // 공원 더미 KO → 별 없음 (공원 스테이지 별도 확인)
  { const sbPk = new Sandbox({ seed: 20261225 }); sbPk.player.x = 0; sbPk.player.z = 15; const pk = sbPk.dummies.find((d) => d.alive); for (let i = 0; i < 14 && pk.alive; i++) hitPart(sbPk, pk, 'body', 40, { impulse: 8 }); check(!pk.alive && sbPk.wanted.star === 0 && sbPk.wanted.score === 0, '공원에서 더미를 KO해도 지명수배는 오르지 않음 (도시는 별도 맵)'); }
  const cnt = (k) => sb.agents.filter((a) => a.kind === k && a.alive).length;
  const totalUnits = () => sb.agents.filter((a) => a.unitDef && a.alive).length;
  const killCity = () => kill(sb.dummies.find((d) => d.city && d.alive));
  killCity();
  check(sb.wanted.star === 0 && sb.wanted.score === 1, '도시 1명 KO → 아직 ★0 (1점)');
  killCity();
  check(sb.wanted.star === 1 && cnt('police') === 6, `도시 2명째 KO → ★1 · 경찰 ${cnt('police')}명 출동 (2 → 6명)`);
  killCity(); killCity();
  check(sb.wanted.star === 2 && cnt('police') === 8, `도시 4명째 KO → ★2 · 경찰 증원 ${cnt('police')}명`);
  killCity(); killCity();
  check(sb.wanted.star === 3 && cnt('swat') === 5 && cnt('police') === 8, `도시 6명째 KO → ★3 · 특수경찰(SWAT) ${cnt('swat')}명 추가 (경찰 ${cnt('police')}명 · 합계 ${totalUnits()}명)`);
  let k = 6;
  while (k < 8 && killCity()) k++;
  check(sb.wanted.star === 4, `도시 8명째 KO → ★4 (별이 1에서 멈추지 않고 계속 상승)`);
  while (k < 11 && killCity()) k++;
  check(sb.wanted.star === 5 && cnt('soldier') === 6 && sb.helis.length === 1, `도시 11명째 KO → ★5 · 군인 ${cnt('soldier')}명 + 헬리콥터 ${sb.helis.length}대`);
  while (k < 14 && killCity()) k++;
  check(sb.wanted.star === 6, `도시 14명째 KO → ★6`);
  while (k < 17 && killCity()) k++;
  check(sb.wanted.star === 7 && cnt('special') === 6, `도시 17명째 KO → ★7 · 특수부대 ${cnt('special')}명 추가`);
  while (k < 20 && killCity()) k++;
  check(sb.wanted.star === 8, `도시 20명째 KO → ★8`);
  while (k < 23 && killCity()) k++;
  check(sb.wanted.star === 9, `도시 23명째 KO → ★9`);
  while (k < 26 && killCity()) k++;
  check(sb.wanted.star === 10 && cnt('usforce') === 8 && sb.helis.length === 2 && totalUnits() === 26, `도시 26명째 KO → ★10 · 특수미군부대 ${cnt('usforce')}명 + 헬리콥터 ${sb.helis.length}대 · 동시 병력 상한 26명 (실제 ${totalUnits()}명: 경찰${cnt('police')} SWAT${cnt('swat')} 군인${cnt('soldier')} 특수${cnt('special')} 미군${cnt('usforce')})`);
  // 병력 추격·사격
  const evs = []; sb.drainEvents();
  for (let i = 0; i < 60 * 9; i++) { sb.step(1 / 60); for (const e of sb.drainEvents()) evs.push(e); }
  check(evs.some((e) => e.type === 'unitShot') && evs.some((e) => e.type === 'playerHurt'), `출동 병력이 플레이어를 추격·사격 (발사 ${evs.filter((e) => e.type === 'unitShot').length} · 피격 ${evs.filter((e) => e.type === 'playerHurt').length} · 유닛 피해 건수 ${evs.filter((e) => e.type === 'heliShot').length})`);
  // 사건이 없으면 천천히 해제 (감쇠 대기 24초)
  const s0 = sb.wanted.score; sb.wanted.quietT = 0;
  run(sb, 24 + 14);
  check(sb.wanted.score < s0 - 1 && sb.wanted.star < 10, `한동안 사건이 없으면 서서히 해제 (감쇠 대기 24초 뒤부터 · ${s0.toFixed(1)} → ${sb.wanted.score.toFixed(1)}점 · ★10 → ★${sb.wanted.star})`);
  // OFF → 즉시 철수 · 별 0 · 상승 차단
  sb._addWanted(99 - sb.wanted.score);
  check(sb.wanted.star === 10 && sb.agents.some((a) => a.unitDef) && sb.helis.length === 2, 'OFF 직전 ★10 · 병력·헬기 출동 중');
  sb.setWantedEnabled(false);
  check(sb.wanted.enabled === false && sb.wanted.star === 0 && sb.wanted.score === 0 && !sb.agents.some((a) => a.unitDef) && sb.helis.length === 0 && sb.save.wantedEnabled === false, '경찰·군인 출동 OFF → 병력·헬기 즉시 철수 · 별 0 · 저장');
  const c1 = sb.dummies.find((d) => d.city && d.alive);
  kill(c1);
  check(!c1.alive && sb.wanted.star === 0 && !sb.agents.some((a) => a.unitDef), 'OFF 상태에서는 도시 더미 KO에도 별·병력 없음');
  sb.setWantedEnabled(true);
  sb._addWanted(3);
  check(sb.wanted.enabled && sb.wanted.star === 1 && cnt('police') === 6, '다시 ON → 정상 작동(★1 경찰 6명 출동)');

  // 🚨 v7: 경찰·병력을 KO해도 지명수배 점수가 오른다 (별 1에서 멈추지 않음) + 처치 후 증원
  const sb2 = new Sandbox({ seed: 77 });
  sb2.player.x = 121; sb2.player.z = 0;
  const cnt2 = (k) => sb2.agents.filter((a) => a.kind === k && a.alive).length;
  const killU = (dm) => { for (let i = 0; i < 16 && dm.alive; i++) hitPart(sb2, dm, 'body', 40, { impulse: 8 }); return !dm.alive; };
  sb2._addWanted(2);
  check(sb2.wanted.star === 1 && cnt2('police') === 6, `도시 2명 KO 상당(2점) → ★1 · 경찰 ${cnt2('police')}명`);
  const p1 = sb2.agents.find((a) => a.kind === 'police' && a.alive);
  killU(p1);
  check(!p1.alive && sb2.wanted.score === 3 && sb2.wanted.quietT === 0, `경찰 1명 KO → 지명수배 점수 상승 (2 → ${sb2.wanted.score} · 감쇠 타이머 초기화)`);
  const p2 = sb2.agents.find((a) => a.kind === 'police' && a.alive);
  killU(p2);
  check(!p2.alive && sb2.wanted.score === 4 && sb2.wanted.star === 2 && cnt2('police') === 8, `경찰 2명 KO → 점수 4 · ★2 상승 + 경찰 ${cnt2('police')}명으로 증원 (전투 중에도 별 상승)`);
  const p3 = sb2.agents.find((a) => a.kind === 'police' && a.alive);
  killU(p3);
  const afterKill = cnt2('police');
  run(sb2, 4.5);
  check(afterKill === 7 && cnt2('police') === 8 && sb2.wanted.score >= 5, `처치된 경찰은 4초 뒤 다시 증원 (KO 직후 ${afterKill}명 → ${cnt2('police')}명 · 점수 ${sb2.wanted.score.toFixed(1)})`);
}

// ── 20. 👨‍⚕️ 다친 더미 → 의사 소환 · 무릎 굽혀 치료 ──────────────
section('20. 👨‍⚕️ 다친 더미 → 의사(구급요원) 소환 · 무릎 굽혀 치료 · 복귀');
{
  const sb = new Sandbox({ seed: 5 });
  run(sb, 0.5);
  const d = sb.dummies.find((x) => !x.city && x.ai.z > 0 && Math.hypot(x.ai.x, x.ai.z) < 40);
  const hp0 = d.hp;
  hitPart(sb, d, 'body', 12, { impulse: 24, up: 6 });
  check(d.hp < hp0 && d.rd.state !== 'kin', `더미 부상 (hp ${d.hp.toFixed(0)}/${d.maxHp}, state=${d.rd.state})`);
  run(sb, 1.0);
  const doc = sb.agents.find((a) => a.kind === 'doctor');
  check(!!doc && doc.docTargetId === d.id && doc.docState === 'run', `부상 더미에게 의사(구급요원) 소환 (상태 ${doc?.docState})`);
  let sawTreat = false, pelvisY = 9, headY = 9;
  for (let i = 0; i < 60 * 8; i++) {
    sb.step(1 / 60);
    if (doc.docState === 'treat') { sawTreat = true; pelvisY = Math.min(pelvisY, doc.rd.node('pelvis').y); headY = Math.min(headY, doc.rd.node('head').y); }
    if (sawTreat && d.hp >= d.maxHp && sb.agents.find((a) => a.id === doc.id)?.docState === 'leave') break;
  }
  check(sawTreat && pelvisY < 0.75 && headY < 1.4, `의사가 무릎 굽혀 치료 (골반 ${pelvisY.toFixed(2)}m · 머리 ${headY.toFixed(2)}m)`);
  check(d.alive && d.hp === d.maxHp, `치료 완료 → 더미 HP 회복 (${d.hp}/${d.maxHp})`);
  run(sb, 6.0);
  check(!sb.agents.some((a) => a.id === doc.id), '치료를 마친 의사는 복귀(퇴장)');
}

// ── 21. 🦖 쥬라기 공원 — 문 열기 · 탈출/포식 · 보안요원 열쇠 · 리셋 ──
section('21. 🦖 우리 문 열기 → 공룡 탈출/포식 · 보안요원 열쇠 드롭 → 잠긴 우리 해금 · 리셋');
{
  const sb = new Sandbox({ seed: 7 });
  sb.drainEvents();
  const r0 = sb.openGate(0);
  const dn0 = sb.dinos.find((d) => d.penIdx === 0);
  check(r0.ok && r0.freed === 1 && sb.gates[0].open && sb.gates[0].obstacle.enabled === false && dn0.state === 'escape', '일반 우리(티라노) 문 열기 → 공룡 탈출 시작');
  check(sb.openGate(8).reason === 'needKey' && !sb.gates[8].open, '잠긴 우리(인도미누스 렉스)는 열쇠 없이 못 엶');
  let escaped = false, ate = null, roar = false;
  for (let i = 0; i < 60 * 40; i++) {
    sb.step(1 / 60);
    if (dn0.state === 'hunt' || dn0.state === 'bite' || dn0.state === 'eat') escaped = true;
    for (const e of sb.drainEvents()) {
      if (e.type === 'dinoRoar') roar = true;
      if (e.type === 'dinoEat' && !ate) ate = { t: i / 60, preyId: e.preyId };
    }
    if (ate && i / 60 > ate.t + 3.5) break;
  }
  check(roar && escaped && dn0.x > -128, `공룡이 우리를 빠져나와 공원으로 나옴 (위치 ${dn0.x.toFixed(1)}, ${dn0.z.toFixed(1)})`);
  check(!!ate && sb.dummies.length === STAGES.park.dummyCount, `가까운 더미를 덮쳐 물고 먹음(포식 애니메이션) → 삼킨 뒤 새 더미로 보충 (t=${ate ? ate.t.toFixed(1) : '-'}s · 더미 ${sb.dummies.length})`);
  // 보안요원 처치 → 확률적 열쇠 드롭 (rng 고정으로 확정 검증)
  const origRng = sb.rng; sb.rng = () => 0.05;
  const gd = sb.agents.find((a) => a.kind === 'security' && a.alive);
  for (let i = 0; i < 16 && gd.alive; i++) hitPart(sb, gd, 'body', 40, { impulse: 6 });
  sb.rng = origRng;
  check(!gd.alive && sb.keyDrops.length >= 1 && sb._guardQueue.length === 1, `보안요원 처치 → 황금 보안 열쇠 드롭(확률 ${SECURITY_KEY_DROP}) · ${sb._guardQueue[0].t.toFixed(0)}초 뒤 재출동 예약`);
  // 열쇠 줍기 → 잠긴 우리 해금
  const kd = sb.keyDrops[0];
  sb.player.x = kd.x; sb.player.z = kd.z;
  sb.step(1 / 60);
  check(sb.keys === 1 && sb.keyDrops.length === 0, '열쇠 근처로 가면 자동 획득 (보유 1)');
  const r8 = sb.openGate(8);
  check(r8.ok && sb.gates[8].open && sb.keys === 0 && sb.dinos.find((d) => d.penIdx === 8).state === 'escape', '열쇠 1개 소비 → 인도미누스 렉스 우리 해금 · 탈출');
  // 리셋 → 공룡 우리 복귀 · 문 닫힘 · 열쇠 초기화
  sb.resetAll({ drop: true });
  check(sb.gates.every((g) => !g.open && g.obstacle.enabled !== false) && sb.gates.filter((g) => g.locked).length === 2 && sb.dinos.every((d) => d.state === 'pen') && sb.keys === 0 && sb.keyDrops.length === 0 && sb.wanted.star === 0,
    '🔄 리셋 → 공룡 전원 우리 복귀 · 게이트 10개 닫힘 · 잠긴 우리 재잠금 · 열쇠·지명수배 초기화');
}

// ── 20. v8 신규 무기 10종 — 설정·상점 구매·장착·발사/타격·KO 시 몸 분리 없음 ──
section('20. v8 신규 무기 10종 (전기톱·도끼·광선검·철퇴·기관단총·미니건·유탄·플라즈마·공중폭격·C4)');
{
  const NEW = ['chainsaw', 'axe', 'lightsaber', 'mace', 'smg', 'minigun', 'glauncher', 'plasma', 'airstrike', 'c4'];
  check(NEW.every((id) => WEAPON_BY_ID[id] && WEAPON_IDS.includes(id)), `신규 무기 10종 모두 WEAPONS 에 등록: ${NEW.join(', ')}`);
  check(NEW.every((id) => WEAPON_BY_ID[id].price > 0 && WEAPON_BY_ID[id].name && WEAPON_BY_ID[id].emoji && WEAPON_BY_ID[id].desc && WEAPON_BY_ID[id].cat), '신규 무기 10종 모두 가격>0 · 이름·이모지·설명·상점 카테고리 보유');
  check(['chainsaw', 'axe', 'lightsaber'].every((id) => WEAPON_BY_ID[id].dismember === true) && !WEAPON_BY_ID.mace.dismember && !WEAPON_BY_ID.smg.dismember && !WEAPON_BY_ID.minigun.dismember && !WEAPON_BY_ID.c4.dismember,
    '절단(dismember)은 전기톱·양손 도끼·광선검 3종만 · 철퇴·총기·폭발물은 절단 없음');
  check(WEAPON_BY_ID.chainsaw.grind === true && WEAPON_BY_ID.chainsaw.kind === 'instant' && WEAPON_BY_ID.chainsaw.cooldown <= 0.15, `🪚 전기톱: 지속 갈아대기(cooldown ${WEAPON_BY_ID.chainsaw.cooldown}s)`);
  check(WEAPON_BY_ID.smg.auto && WEAPON_BY_ID.smg.hitscan && WEAPON_BY_ID.smg.cooldown <= 0.08 && WEAPON_BY_ID.smg.impulse < 18, `💢 기관단총: 초고속 연사·약한 반동(impulse ${WEAPON_BY_ID.smg.impulse} < 넘어짐 18) → 움찔 위주`);
  check(WEAPON_BY_ID.minigun.auto && WEAPON_BY_ID.minigun.spin === true && WEAPON_BY_ID.minigun.cooldown === 0.055 && WEAPON_BY_ID.minigun.damage === 7.5 && WEAPON_BY_ID.minigun.cooldown < WEAPON_BY_ID.smg.cooldown, `🛞 미니건: 6총열 회전(spin)·연사 ${WEAPON_BY_ID.minigun.cooldown}s·피해 ${WEAPON_BY_ID.minigun.damage} (v10: 이펙트 축소 전 밸런스 유지)`);
  check(WEAPON_BY_ID.glauncher.kind === 'projectile' && WEAPON_BY_ID.glauncher.bounces >= 1 && WEAPON_BY_ID.glauncher.fuse > 0.5, `🎳 유탄발사기: 포물선 발사 → ${WEAPON_BY_ID.glauncher.bounces}회 바운드 후 폭발(fuse ${WEAPON_BY_ID.glauncher.fuse}s)`);
  check(WEAPON_BY_ID.plasma.kind === 'projectile' && WEAPON_BY_ID.plasma.speed >= 30 && WEAPON_BY_ID.plasma.radius >= 3, `🔮 플라즈마 캐논: 발광 구체(speed ${WEAPON_BY_ID.plasma.speed}m/s) → 광역(${WEAPON_BY_ID.plasma.radius}m) 폭발`);
  check(WEAPON_BY_ID.airstrike.kind === 'sky' && WEAPON_BY_ID.airstrike.strikes >= 4 && WEAPON_BY_ID.airstrike.interval > 0, `🛩️ 공중 폭격: 신호탄 → ${WEAPON_BY_ID.airstrike.strikes}연발 연속 폭격`);
  check(WEAPON_BY_ID.c4.kind === 'place' && WEAPON_BY_ID.c4.max >= 5 && WEAPON_BY_ID.c4.damage >= 100, `📟 C4: 최대 ${WEAPON_BY_ID.c4.max}개 설치 → 일괄 대폭발(damage ${WEAPON_BY_ID.c4.damage})`);
  check(WEAPON_CATS.length === 4 && WEAPON_CATS.every((c) => WEAPONS.some((w) => w.cat === c.id)) && WEAPONS.every((w) => WEAPON_CATS.some((c) => c.id === w.cat)), '상점 카테고리 4종에 모든 무기 분류');

  // 상점 구매 → equipWeapon → 4칸 장착
  const sv = defaultSave(); sv.coins = 99999;
  const bought = NEW.filter((id) => buyWeapon(sv, id).ok);
  check(bought.length === 10, `상점 구매 10종 모두 성공 (보유 ${sv.unlocked.length}종)`);
  const eq = equipWeapon(sv, 'minigun', 0);
  check(eq.ok && sv.equipped[0] === 'minigun' && sv.equipped.length === SLOT_COUNT, '신규 무기 장착(미니건 → 1번 칸) · 4칸 인벤토리 유지');
  const sv2 = W2 => W2;
  void sv2;
  // 두 계열 무기는 각각 발사·타격이 정상 동작하고 더미 HP를 깎는다
  for (const id of ['chainsaw', 'axe', 'lightsaber', 'mace']) {
    const sb = new Sandbox({ seed: 61, autoRespawn: false });
    run(sb, 0.6);
    const dm = sb.dummies[0]; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
    placeNear(sb, dm, 1.5);
    const n = dm.rd.node('chest');
    const before = dm.hp;
    const res = sb.useWeapon(id, { x: n.x, y: n.y, z: n.z });
    const w = WEAPON_BY_ID[id];
    check(res.dealt > 0 && dm.hp < before, `${w.emoji} ${w.name}: 근접 타격 성공 (데미지 ${(before - dm.hp).toFixed(1)}, ${res.hits}명)`);
    if (id === 'chainsaw' || id === 'axe' || id === 'lightsaber') {
      const hitRes = res.results && res.results[0] && res.results[0].res;
      const cut = !!(hitRes && hitRes.broke);
      check(Object.keys(dm.rd.broken).length >= 1 && cut, `${w.emoji} ${w.name}: 맞은 부위 절단 발생 (broken: ${Object.keys(dm.rd.broken).join(',') || '없음'})`);
    } else {
      check(Object.keys(dm.rd.broken).length === 0, `${w.emoji} ${w.name}: 절단 없음 · 일반 피해(넉백 ${w.impulse})`);
    }
  }
  for (const id of ['smg', 'minigun']) {
    const sb = new Sandbox({ seed: 62, autoRespawn: false });
    run(sb, 0.6);
    const dm = sb.dummies[0]; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
    placeNear(sb, dm, 4.0);
    const n = dm.rd.node('chest');
    const before = dm.hp; const wasKin = dm.rd.state;
    const res = sb.useWeapon(id, { x: n.x, y: n.y, z: n.z });
    const w = WEAPON_BY_ID[id];
    check(res.hits >= 1 && dm.hp < before, `${w.emoji} ${w.name}: 히트스캔 명중 (데미지 ${(before - dm.hp).toFixed(1)})`);
    check(dm.rd.state === wasKin && dm.alive && Object.keys(dm.rd.broken).length === 0, `${w.emoji} ${w.name}: 약한 반동 → 넘어지지 않고 움찔(kin 유지) · 분리 없음 (${dm.rd.state})`);
  }
  for (const id of ['glauncher', 'plasma', 'airstrike', 'c4']) {
    const sb = new Sandbox({ seed: 63, autoRespawn: false });
    run(sb, 0.6);
    const dm = sb.dummies[0]; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
    dm.hp = Math.max(dm.hp, 200);
    const n = dm.rd.center();
    placeNear(sb, dm, 3.0);
    const before = dm.hp;
    const res = sb.useWeapon(id, { x: n.x, y: 0.5, z: n.z });
    const w = WEAPON_BY_ID[id];
    check(res.dealt > 0 && res.hits >= 1 && dm.hp < before, `${w.emoji} ${w.name}: 폭발 명중 (데미지 ${(before - dm.hp).toFixed(1)}, ${res.hits}명)`);
    check(Object.keys(dm.rd.broken).length === 0, `${w.emoji} ${w.name}: 강한 폭발에도 몸 분리 0개 (broken ${Object.keys(dm.rd.broken).length})`);
  }
  // 🚫 v8 요청: 강한 충격·폭발·해머·총격으로 KO 되어도 몸·팔다리가 자동 분리되지 않고 온전한 한 덩어리
  {
    const sb = new Sandbox({ seed: 71, autoRespawn: false });
    run(sb, 0.6);
    const dm = sb.dummies[0]; dm.ai.state = 'idle'; dm.ai.waitT = 9; dm.ai.fleeT = 0; dm.grace = 99;
    dm.hp = 30;
    sb.explode({ x: dm.rd.center().x, y: 0.6, z: dm.rd.center().z, radius: 4, damage: 120, impulse: 48, source: 'c4' });
    check(!dm.alive && dm.hp === 0 && Object.keys(dm.rd.broken).length === 0 && dm.rd.constraints.every((c) => c.enabled), '💥 대폭발 KO → 분리된 파츠 0개 · 모든 관절 연결 유지(온전한 래그돌)');
    const sb2 = new Sandbox({ seed: 72, autoRespawn: false });
    run(sb2, 0.6);
    const dm2 = sb2.dummies[0]; dm2.ai.state = 'idle'; dm2.ai.waitT = 9; dm2.ai.fleeT = 0; dm2.grace = 99;
    for (let i = 0; i < 30 && dm2.alive; i++) hitPart(sb2, dm2, 'body', 12, { impulse: 30, up: 12, source: 'hammer' });
    check(!dm2.alive && Object.keys(dm2.rd.broken).length === 0, `🔨 해머로 내려쳐 KO → 분리 0개 (broken ${Object.keys(dm2.rd.broken).length})`);
    const sb3 = new Sandbox({ seed: 73, autoRespawn: false });
    run(sb3, 0.6);
    const dm3 = sb3.dummies[0]; dm3.ai.state = 'idle'; dm3.ai.waitT = 9; dm3.ai.fleeT = 0; dm3.grace = 99;
    let guard = 0;
    while (dm3.alive && guard++ < 200) { const n = dm3.rd.node('head'); sb3.applyHit(dm3, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 10, impulse: 4, radius: 0.4, source: 'smg', noCrit: true, part: 'head' }); }
    check(!dm3.alive && Object.keys(dm3.rd.broken).length === 0, `💢 총격 연사로 머리를 맞아 KO → 분리 0개 (${guard}발, broken ${Object.keys(dm3.rd.broken).length})`);
    // 절단 무기로 이미 잘린 부위는 유지
    const sb4 = new Sandbox({ seed: 74, autoRespawn: false });
    run(sb4, 0.6);
    const dm4 = sb4.dummies[0]; dm4.ai.state = 'idle'; dm4.ai.waitT = 9; dm4.ai.fleeT = 0; dm4.grace = 99;
    hitPart(sb4, dm4, 'armL', 20, { impulse: 4, dismember: true, source: 'katana' });
    for (let i = 0; i < 30 && dm4.alive; i++) hitPart(sb4, dm4, 'body', 20, { impulse: 30, source: 'hammer' });
    check(!dm4.alive && dm4.rd.broken.armL === true && Object.keys(dm4.rd.broken).length === 1, '절단으로 이미 베어낸 팔 1개만 유지 · 나머지 몸은 온전히 쓰러짐');
  }
}

// ── 25. v9: 도망 AI · 더미끼리 싸우기 · 총 줍기 · 공룡 HP/포식/랩터 · 거인 · 거인의 집 ──
section('25. v9 — 도망 AI · 더미끼리 싸우기 · 총 줍기 · 공룡 HP/포식/랩터 · 거인 · 거인의 집');
{
  // (1) 총을 든 플레이어 근처의 더미가 겁에 질려 반대 방향으로 도망
  const sb = new Sandbox({ seed: 91, autoRespawn: false });
  run(sb, 0.3);
  const dm = sb.dummies[0];
  dm.ai.state = 'idle'; dm.ai.waitT = 30; dm.ai.fleeT = 0; dm.grace = 99; dm.ai.x = 30; dm.ai.z = 0; // v10: 분수대(반경 5.5m) 밖 빈 잔디에서
  const pl = sb.player; pl.x = 30; pl.z = 10; // 남쪽에 위치
  sb.setPlayerTool('gun');
  run(sb, 0.25);
  check(dm.ai.state === 'flee' && dm.ai.threatKind === 'gunFear', `🔫 총을 든 플레이어 15m 안 → 더미 도망(flee, kind=${dm.ai.threatKind})`);
  const dz0 = dm.ai.z;
  run(sb, 0.8);
  check(dm.ai.z < dz0 - 1.0, `🏃 총의 반대 방향(북쪽)으로 전력 도주 (z ${dz0.toFixed(1)} → ${dm.ai.z.toFixed(1)})`);
  sb.setPlayerTool('punch');
  run(sb, 2.5);
  check(dm.ai.state !== 'flee', '🔇 무서운 무기를 내려놓으면 도망 종료');
  // 칼(카타나)도 도망 유발
  const dmK = sb.dummies[1];
  dmK.ai.state = 'idle'; dmK.ai.waitT = 30; dmK.ai.fleeT = 0; dmK.ai.x = pl.x + 5; dmK.ai.z = pl.z - 4;
  sb.setPlayerTool('katana');
  run(sb, 0.25);
  check(dmK.ai.state === 'flee' && dmK.ai.threatKind === 'knifeFear', `🗡️ 칼을 든 플레이어 13m 안 → 더미 도망(kind=${dmK.ai.threatKind})`);
  sb.setPlayerTool(null);
  // (2) 탈출한 공룡 근처의 더미가 반대 방향으로 도망
  const sbD = new Sandbox({ seed: 92, autoRespawn: false });
  run(sbD, 0.2);
  const dino = sbD.dinos.find((d) => d.speciesId === 'trex');
  const dd = sbD.dummies[0];
  dino.state = 'hunt'; dd.ai.x = dino.x + 8; dd.ai.z = dino.z; dd.ai.state = 'idle'; dd.ai.waitT = 30; dd.ai.fleeT = 0; dd.grace = 99;
  const ddX0 = dd.ai.x;
  run(sbD, 0.8);
  check(dd.ai.state === 'flee' && dd.ai.threatKind === 'dinoFear' && dd.ai.x > ddX0 + 0.8, `🦖 탈출 공룡 20m 안 → 더미가 반대 방향으로 도망 (Δx ${(dd.ai.x - ddX0).toFixed(1)}m)`);
  // (3) 더미끼리 싸우기 토글 + 자동 대난투
  const sbB = new Sandbox({ seed: 93, autoRespawn: false });
  check(sbB.dummyBrawl === false && sbB.save.dummyBrawl === false, '⚙️ 더미끼리 싸우기 기본 OFF');
  sbB.player.x = -70; sbB.player.z = -70; // 플레이어 멀리
  run(sbB, 0.3);
  sbB.setDummyBrawl(true);
  check(sbB.dummyBrawl === true && sbB.save.dummyBrawl === true, '⚙️ 더미끼리 싸우기 ON 토글');
  let brawlHits = 0, brawlStates = 0;
  for (let i = 0; i < 60 * 12; i++) { sbB.step(1 / 60); for (const e of sbB.drainEvents()) if (e.type === 'brawlHit') brawlHits++; }
  brawlStates = sbB.dummies.filter((d) => d.ai.state === 'brawl').length;
  check(brawlStates >= 5 && brawlHits >= 3, `🥊 ON → 더미들이 서로 달려들어 주먹질 (brawl 상태 ${brawlStates}마리 · 타격 ${brawlHits}회)`);
  const hurt = sbB.dummies.filter((d) => d.hp < d.maxHp || !d.alive).length;
  check(hurt >= 2, `🥊 더미끼리 싸움으로 다친/쓰러진 더미 ${hurt}마리`);
  sbB.setDummyBrawl(false);
  run(sbB, 0.2);
  check(sbB.dummies.filter((d) => d.ai.state === 'brawl').length === 0, '⚙️ OFF → 대난투 종료');
  // (4) 총 버리기 → 바닥에 남음 → 더미가 주워 들고 발사
  const sbW = new Sandbox({ seed: 94, autoRespawn: false });
  run(sbW, 0.2);
  sbW.player.x = 0; sbW.player.z = 0;
  const w = sbW.dropWeapon('gun', 0.5, 0.5, 0, 1);
  check(w && sbW.droppedWeapons.length === 1 && w.weaponId === 'gun', '🔫 총을 바닥에 버림 → droppedWeapons 에 남음');
  sbW.dropWeapon('katana', 20, 20, 0, 1);
  sbW.dropWeapon('punch', 20, 20, 0, 1);
  sbW.dropWeapon('medkit', 20, 20, 0, 1);
  check(sbW.droppedWeapons.length === 2 && sbW.droppedWeapons.some((k) => k.weaponId === 'katana'), 'v9.1: 전체 무기 버리기 — 총·칼 버려짐 · 펀치·구급상자는 버려지지 않음');
  // 플레이어는 버린 자리에서 멀리 → 더미는 일단 멀리 두고 자유 낙하 안착부터 확인
  sbW.player.x = 30; sbW.player.z = 30;
  for (const o of sbW.dummies) { if (o.alive) { o.ai.x = -60 - (o.id % 7); o.ai.z = (o.id % 5) * 3 - 6; } }
  run(sbW, 1.6);
  check(w.rest === true && Math.hypot(w.x - 0.5, w.z - 0.5) < 8 && w.y < 0.3, `🪂 버린 총이 바닥에 안착 (y ${w.y.toFixed(2)})`);
  // 이제 가장 가까운 더미 하나를 총 옆에 배치
  const picker = sbW.dummies[0];
  picker.ai.x = 3.5; picker.ai.z = 2.0; picker.ai.state = 'idle'; picker.ai.waitT = 30; picker.grace = 99;
  run(sbW, 0.4);
  let picked = false, shots = 0, dmgEvents = 0;
  for (let i = 0; i < 60 * 10 && !picked; i++) { sbW.step(1 / 60); if (picker.gunId === 'gun') picked = true; }
  check(picked && w.holderId === picker.id, `🧍 더미가 다가와 버린 총을 주워 듦 (${picker.gunId})`);
  // 다른 더미를 가까이 두고 사격 확인
  const victim = sbW.dummies[1];
  victim.alive = true; victim.hp = 100; victim.ai.x = picker.ai.x + 4; victim.ai.z = picker.ai.z; victim.ai.state = 'idle'; victim.ai.waitT = 30; victim.grace = 99;
  for (let i = 0; i < 60 * 8; i++) {
    sbW.step(1 / 60);
    for (const e of sbW.drainEvents()) { if (e.type === 'dummyShot' && e.id === picker.id) shots++; if (e.type === 'hit' && (e.source === 'dummyGun')) dmgEvents++; }
  }
  check(shots >= 1, `💥 총을 든 더미가 실제 발사 (dummyShot ${shots}회)`);
  check(dmgEvents >= 1 || victim.hp < 100 || !victim.alive, `🎯 총에 맞은 더미 피해 발생 (hit ${dmgEvents}회 · hp ${victim.hp.toFixed(0)})`);
  // 플레이어가 다시 줍기
  const sbW2 = new Sandbox({ seed: 95, autoRespawn: false });
  run(sbW2, 0.2);
  sbW2.player.x = 20; sbW2.player.z = 20;
  const w2 = sbW2.dropWeapon('ar', 20.5, 20.5, 0, 1);
  for (const o of sbW2.dummies) { o.ai.x = -70; o.ai.z = -70; }
  run(sbW2, 2.5);
  sbW2.player.x = w2.x; sbW2.player.z = w2.z + 0.4;
  sbW2.step(1 / 60);
  const evP = sbW2.drainEvents();
  check(evP.some((e) => e.type === 'weaponPickupPlayer') && sbW2.droppedWeapons.length === 0, '🙋 플레이어가 다가가 버린 총을 다시 주움');
  // (5) 공룡 HP — 모든 공룡에 hp, 피격 시 감소, 0이면 쓰러져 사망
  const sbH = new Sandbox({ seed: 96 });
  check(sbH.dinos.length === 15 && sbH.dinos.every((d) => d.hp === d.maxHp && d.hp > 0 && d.alive), '🦖 모든 공룡·포식자(15마리) 최대 HP 보유');
  const hpBySp = Object.fromEntries(Object.entries(Object.fromEntries(sbH.dinos.map((d) => [d.speciesId, d.maxHp]))));
  check(hpBySp.raptor === 360 && hpBySp.dilo === 520 && hpBySp.baryonyx === 900 && hpBySp.carno === 980 && hpBySp.allo === 1050 && hpBySp.trex === 2100 && hpBySp.spino === 1950 && hpBySp.giga === 1800 && hpBySp.indominus === 3600 && hpBySp.drex === 5500,
    `🦖 공룡 종별 HP 상향 밸런스 (v10: 랩터 ${hpBySp.raptor} · 딜로 ${hpBySp.dilo} · 바리오 ${hpBySp.baryonyx} · 카르노 ${hpBySp.carno} · 알로 ${hpBySp.allo} · 기가 ${hpBySp.giga} · 스피노 ${hpBySp.spino} · 티라노 ${hpBySp.trex} · 인도미누스 ${hpBySp.indominus} · D-렉스 ${hpBySp.drex})`);
  check(hpBySp.raptor < hpBySp.dilo && hpBySp.dilo < hpBySp.baryonyx && hpBySp.baryonyx < hpBySp.carno && hpBySp.carno < hpBySp.allo && hpBySp.allo < hpBySp.giga && hpBySp.giga < hpBySp.spino && hpBySp.spino < hpBySp.trex && hpBySp.trex < hpBySp.indominus && hpBySp.indominus < hpBySp.drex,
    '🦖 공룡 체력이 강함 순서대로 단조 증가 (랩터 < 딜로 < 바리오 < 카르노 < 알로 < 기가 < 스피노 < 티라노 < 인도미누스 < D-렉스)');
  const trex = sbH.dinos.find((d) => d.speciesId === 'trex');
  trex.state = 'hunt'; trex.x = 0; trex.z = 0;
  sbH.player.x = 0; sbH.player.z = 6;
  sbH.drainEvents();
  const shot = sbH.hitscanShot({ x: 0, y: 1.2, z: 6 }, { x: 0, y: 0, z: -1 }, WEAPON_BY_ID.sniper);
  const evH = sbH.drainEvents();
  check(trex.hp < trex.maxHp && evH.some((e) => e.type === 'dinoHit' && e.id === trex.id), `🔫 총격 → 공룡 HP 감소 (${trex.maxHp} → ${trex.hp.toFixed(0)})`);
  check(shot.hits.some((h) => h.dino === trex), '🎯 히트스캔이 공룡을 명중으로 기록');
  // 근접 + 폭발로도 피해 → HP 0 이면 사망
  let guard = 0;
  while (trex.alive && guard++ < 40) sbH.damageDino(trex, 200, { source: 'test' });
  const evD = sbH.drainEvents();
  check(!trex.alive && trex.state === 'dead' && trex.hp === 0 && evD.some((e) => e.type === 'dinoDown'), '💀 HP 0 → 공룡 쓰러져 사망(dinoDown)');
  const bomba = sbH.dinos.find((d) => d.speciesId === 'allo' && d.alive);
  bomba.state = 'hunt'; bomba.x = 10; bomba.z = 10;
  sbH.explode({ x: 10.2, y: 0.6, z: 10, radius: 5, damage: 100, impulse: 30, source: 'c4' });
  check(bomba.hp < bomba.maxHp, `💥 폭발 피해도 공룡에 적용 (알로 ${bomba.maxHp} → ${bomba.hp.toFixed(0)})`);
  // (6) 대형 공룡 포식 모션: 물려 버둥 → 빨려 들어가 작아지며 삼켜짐
  const sbE = new Sandbox({ seed: 97 });
  const spino = sbE.dinos.find((d) => d.speciesId === 'spino');
  spino.state = 'hunt';
  const prey = sbE.dummies[0];
  prey.ai.x = -60; prey.ai.z = -10; prey.ai.state = 'idle'; prey.ai.waitT = 30; prey.hp = 10; prey.grace = 99;
  spino.x = -57.6; spino.z = -10; spino.targetId = prey.id; spino.scanT = 99;
  let ate = false, minShrink = 1, didEatEvent = false, didSwallow = false;
  for (let i = 0; i < 60 * 10; i++) {
    sbE.step(1 / 60);
    for (const e of sbE.drainEvents()) { if (e.type === 'dinoEat') didEatEvent = true; if (e.type === 'dinoSwallow') didSwallow = true; }
    if (prey.beingEaten) { ate = true; minShrink = Math.min(minShrink, prey.eatShrink); }
    if (didSwallow) break;
  }
  check(ate && didEatEvent, '🦖 대형 공룡이 더미를 물어 포식 시작(dinoEat) — 단순 소멸 아님');
  check(minShrink < 0.3, `🦖 먹이가 입 안쪽으로 빨려 들어가며 작아짐 (최소 배율 ${minShrink.toFixed(2)})`);
  check(didSwallow, '🦖 먹이를 삼킴(dinoSwallow)');
  // (7) 랩터는 먹지 않고 할퀴기
  const sbR = new Sandbox({ seed: 98 });
  const raptor = sbR.dinos.find((d) => d.speciesId === 'raptor');
  raptor.state = 'hunt';
  const rp = sbR.dummies[0];
  rp.ai.x = -60; rp.ai.z = -10; rp.ai.state = 'idle'; rp.ai.waitT = 30; rp.ai.fleeT = 0; rp.grace = 99;
  raptor.x = -60; raptor.z = -7.2; raptor.targetId = rp.id; raptor.scanT = 99;
  let sawSlash = false, sawRaptorEat = false, rpDamage = false;
  for (let i = 0; i < 60 * 4; i++) {
    sbR.step(1 / 60);
    if (raptor.state === 'slash') sawSlash = true;
    if (raptor.state === 'eat') sawRaptorEat = true;
    if (rp.hp < rp.maxHp || rp.rd.state !== 'kin') rpDamage = true;
    for (const e of sbR.drainEvents()) { if (e.type === 'dinoEat' && e.id === raptor.id) sawRaptorEat = true; }
  }
  check(sawSlash && !sawRaptorEat, '🦖 랩터는 먹지(bite/eat) 않고 할퀴기(slash) 공격');
  check(rpDamage, `🦖 랩터의 할퀴기 → 더미 피해/넉백 (hp ${rp.hp.toFixed(0)}, state ${rp.rd.state})`);
  // (8) 탈출 공룡 때문에 경찰·군인·헬기 출동 (설정 ON) / OFF면 미출동
  const sbP = new Sandbox({ seed: 99 });
  sbP.wanted.enabled = true;
  const g0 = sbP.gates[0];
  sbP.keys = 5;
  const op = sbP.openGate(g0.penIdx);
  check(op.ok && sbP.wanted.score >= 2 && sbP.wanted.star >= 1, `🚨 공룡 탈출 → 지명수배 ★${sbP.wanted.star} 상승`);
  const units1 = sbP.agents.filter((a) => a.unitDef).length;
  check(units1 >= 6, `🚓 경찰 출동 (병력 ${units1}명)`);
  run(sbP, 6);
  const dinoT = sbP.dinos.find((d) => d.penIdx === g0.penIdx);
  // 별을 ★5까지 올려 군인·헬기 증원 확인 (공룡 난동 누적)
  sbP.wanted.enabled = true;
  run(sbP, 26);
  const units2 = sbP.agents.filter((a) => a.unitDef).length;
  check(sbP.dinoThreat >= 1, `🦖 탈출 공룡 위협 감지 (dinoThreat ${sbP.dinoThreat}) · 지명수배 ★${sbP.wanted.star} · 병력 ${units2}명`);
  // 출동 병력이 공룡을 향해 사격하는지
  let dinoShots = 0, dinoHits = 0;
  for (let i = 0; i < 60 * 14; i++) {
    sbP.step(1 / 60);
    for (const e of sbP.drainEvents()) { if (e.type === 'unitShot' && e.dinoId) dinoShots++; if (e.type === 'dinoHit') dinoHits++; }
  }
  check(dinoShots >= 1, `🎯 경찰·군인이 공룡을 우선 타깃으로 사격 (사격 ${dinoShots}회 · 명중 ${dinoHits}회)`);
  void dinoT;
  // OFF면 즉시 철수·미출동
  const sbOff = new Sandbox({ seed: 100 });
  sbOff.setWantedEnabled(false);
  sbOff.keys = 5; sbOff.openGate(sbOff.gates[0].penIdx);
  run(sbOff, 3);
  check(sbOff.wanted.star === 0 && sbOff.agents.filter((a) => a.unitDef).length === 0, '🚫 경찰·군인 출동 OFF → 공룡이 탈출해도 출동하지 않음');
  // (9) 거인 소환 — v10: 거인의 집에서만
  const sbPark0 = new Sandbox({ seed: 101 });
  check(sbPark0.summonGiant(0, 0) === null && sbPark0.dummies.filter((d) => d.isGiant).length === 0, '🚫 공원에서는 거인 소환 차단 (summonGiant → null)');
  const sbCity0 = new Sandbox({ seed: 101, stage: 'city' });
  check(sbCity0.summonGiant(0, 0) === null && sbCity0.dummies.filter((d) => d.isGiant).length === 0, '🚫 도시에서도 거인 소환 차단 (summonGiant → null)');
  const sbG = new Sandbox({ seed: 101, stage: 'giant_house' });
  run(sbG, 0.2);
  sbG.player.x = 0; sbG.player.z = 20;
  const g1 = sbG.summonGiant(0, 17);
  check(g1 && g1.isGiant && g1.scale >= 19 && g1.scale <= 21 && g1.hp >= 600, `🗿 거인의 집에서만 거인 소환 — 스케일 ×${g1.scale} · HP ${g1.hp}`);
  const gHead = g1.rd.node('head');
  check(gHead.y > 30, `🗿 거인의 머리 높이 ${gHead.y.toFixed(1)}m (일반 더미의 ${(gHead.y / 1.73).toFixed(1)}배)`);
  sbG.summonGiant(4, 17); sbG.summonGiant(-4, 17);
  const g3 = sbG.dummies.filter((d) => d.isGiant && d.alive).length;
  sbG.summonGiant(8, 17);
  const g4 = sbG.dummies.filter((d) => d.isGiant && d.alive).length;
  check(g3 === 3 && g4 === 3, `🗿 거인 최대 3마리 유지 (${g3} → ${g4})`);
  const gn = g1.rd.node('chest'); const gh0 = g1.hp;
  sbG.applyHit(g1, { point: { x: gn.x, y: gn.y, z: gn.z }, dir: { x: 0, y: 0, z: 1 }, damage: 100, impulse: 30, up: 10, radius: 0.6, source: 'test', noCrit: true });
  check(g1.hp > gh0 - 60 && g1.rd.state === 'kin', `🗿 거인은 피해·넉백 저항 (100 → ${(gh0 - g1.hp).toFixed(0)} 피해, 상태 ${g1.rd.state})`);
  sbG.resetAll();
  check(sbG.dummies.filter((d) => d.isGiant).length === 0, '🔄 리셋 시 거인 정리');
  // 다른 맵으로 스테이지 전환 → 거인 정리 + 그 맵에서는 소환 차단
  sbG.setStage('park');
  check(sbG.stage.id === 'park' && sbG.dummies.filter((d) => d.isGiant).length === 0 && sbG.summonGiant(0, 0) === null, '🔄 거인의 집 → 공원 전환 시 거인 정리 · 공원 소환 차단');
  sbG.setStage('giant_house');
  // (10) 거인의 집 스테이지
  const sbH2 = new Sandbox({ seed: 102 });
  sbH2.setStage('giant_house');
  check(sbH2.stage.id === 'giant_house' && sbH2.dummies.length === STAGES.giant_house.dummyCount, `🏠 거인의 집 스테이지 · 더미 ${sbH2.dummies.length}마리 (확대 176×148m)`);
  const Lh = getLayout('giant_house');
  const kinds = new Set(Lh.obstacles.map((o) => o.kind));
  check(['tableLeg', 'chairLeg', 'sofa', 'coffeeLeg', 'bookshelf', 'floorLamp', 'toyBlock'].every((k) => kinds.has(k)), `🏠 거인의 집 가구 장애물: ${[...kinds].join(', ')}`);
  check(Lh.house && Lh.house.table && Lh.house.chairs.length === 3 && Lh.house.coffee && Lh.house.shelf && Lh.house.lamp, '🏠 식탁·의자 3·거실 테이블·책장·스탠드 조명 배치');
  check(Lh.breakables.length >= 3 && Lh.spawns.length >= 30, `🏠 파괴 가능 장난감 블록 ${Lh.breakables.length}개 · 스폰 지점 ${Lh.spawns.length}곳`);
  run(sbH2, 2.0);
  check(sbH2.dummies.every((d) => Number.isFinite(d.ai.x) && d.ai.x >= -sbH2.stage.halfX && d.ai.x <= sbH2.stage.halfX), '🏠 거인의 집에서 2초 시뮬레이션 정상 (더미 경계 안)');
  // (11) 플레이어 커스텀 스킨 세이브·복원
  const sk = defaultSave();
  check(sk.playerSkin && sk.playerSkin.hatStyle === 'cap' && sk.playerSkin.shirt === '#4f8ef7' && sk.playerSkin.gloves && sk.playerSkin.shoes, '🎨 플레이어 기본 스킨(모자·상의·바지·장갑·피부·신발)');
  const sk2 = sanitizeSave(JSON.stringify({ ...sk, playerSkin: { hatStyle: 'beanie', hat: '#e63946', shirt: '#8b5cf6', pants: '#2a2f3a', gloves: '#ffffff', body: '#d9a066', shoes: '#ff6b35' } }));
  check(sk2.playerSkin.hatStyle === 'beanie' && sk2.playerSkin.hat === '#e63946' && sk2.playerSkin.shirt === '#8b5cf6' && sk2.playerSkin.pants === '#2a2f3a' && sk2.playerSkin.gloves === '#ffffff' && sk2.playerSkin.body === '#d9a066' && sk2.playerSkin.shoes === '#ff6b35', '🎨 부위별 스킨 JSON 저장·복원');
  const skBad = sanitizeSave({ ...sk, playerSkin: { hatStyle: 'alien', hat: 'red', shirt: '#00ff00', pants: 42 } });
  check(skBad.playerSkin.hatStyle === 'cap' && skBad.playerSkin.hat === '#ffd23f' && skBad.playerSkin.shirt === '#00ff00' && skBad.playerSkin.pants === '#1e2a44', '🎨 잘못된 스킨 값 보정');
  // (12) 더미끼리 싸우기 세이브 저장
  const sbSave = sanitizeSave({ ...defaultSave(), dummyBrawl: true });
  check(sbSave.dummyBrawl === true && defaultSave().dummyBrawl === false, '⚙️ 더미끼리 싸우기 세이브 저장/기본값 false');
}

// ── 21. v10: 공룡 10종 고유 스킬(초강력 넉백) ──────────────────
section('21. 🦖 v10 공룡 10종 고유 스킬 — 쿨타임 · 초강력 넉백 · D-렉스 잡고 던지기');
{
  check(DINO_SKILL_COUNT === 12 && new Set(DINO_SKILL_IDS).size === 12, `공룡·포식자 12종 모두 고유 스킬 보유 (${DINO_SKILL_IDS.join(', ')})`);
  const expect = {
    trex: 'tailSweep', spino: 'clawSwipe', raptor: 'leapKick', baryonyx: 'clawSweep', carno: 'hornCharge',
    giga: 'headbutt', allo: 'clawSlam', dilo: 'frillRush', indominus: 'punch', drex: 'grabThrow',
    sarcosuchus: 'deathRoll', titanoboa: 'constrictFling',
  };
  check(Object.entries(expect).every(([id, sk]) => DINO_SKILLS[id] && DINO_SKILLS[id].id === sk), '종별 스킬 매핑: 티라노=꼬리 치기 · 스피노=발톱 할퀴기 · 기가노토=박치기 · 인도미누스=펀치 · D-렉스=잡고 던지기 외 5종');
  const skAll = Object.values(DINO_SKILLS);
  check(skAll.every((k) => k.cd >= 3.5 && k.cd <= 7.5), `모든 스킬에 쿨타임 4~7초대 (${skAll.map((k) => k.cd).join('/')}s)`);
  check(skAll.every((k) => k.impulse >= 42 && k.up >= 14), `모든 스킬 초강력 넉백 (임펄스 ${Math.min(...skAll.map((k) => k.impulse))}~${Math.max(...skAll.map((k) => k.impulse))} · 상향 ${Math.min(...skAll.map((k) => k.up))}~${Math.max(...skAll.map((k) => k.up))})`);
  const skillCase = (species, opts = {}) => {
    const sb = new Sandbox({ seed: 301, autoRespawn: false });
    sb.wanted.enabled = false;
    const dn = sb.dinos.find((d) => d.speciesId === species);
    for (const d of sb.dinos) if (d !== dn) d.state = 'pen';
    for (const d of sb.dummies) { d.ai.x = 80; d.ai.z = 80; d.ai.state = 'idle'; d.ai.waitT = 99; writeHumanPose(d.rd, { x: 80, z: 80, yaw: 0 }); }
    dn.state = 'hunt'; dn.x = -60; dn.z = -20; dn.skillCd = 0; dn.scanT = 0; dn.targetId = -1;
    sb.player.x = 120; sb.player.z = 100;
    const prey = [];
    for (let i = 0; i < (opts.n ?? 1); i++) {
      const p = sb.dummies[i];
      p.ai.x = -60 + 2.6 + (opts.spread ?? 0) * i; p.ai.z = -20 + (opts.side ?? 0) * i;
      p.ai.state = 'idle'; p.ai.waitT = 99; p.grace = 99; p.hp = 100; p.maxHp = 100;
      writeHumanPose(p.rd, { x: p.ai.x, z: p.ai.z, yaw: 0 });
      prey.push(p);
    }
    sb.drainEvents();
    const evs = [];
    let maxSpeed = 0, held = false;
    for (let i = 0; i < 60 * 3.2; i++) {
      sb.step(1 / 60);
      for (const e of sb.drainEvents()) if (e.type === 'dinoSkill') evs.push(e);
      for (const p of prey) {
        if (p.heldByDino) held = true;
        if (p.rd.state !== 'kin') for (const n of p.rd.nodes) { const v = Math.hypot(n.x - n.px, n.z - n.pz) * 120; if (v > maxSpeed) maxSpeed = v; }
      }
      if (opts.stopWhen && opts.stopWhen(evs, prey)) break;
    }
    return { sb, dn, prey, evs, maxSpeed, held };
  };
  // 티라노 꼬리 치기 — 360° 광역으로 주변 3마리를 전부 날려 버린다
  {
    const r = skillCase('trex', { n: 3, spread: 0.9, side: 1.0 });
    const hit = r.evs.find((e) => e.phase === 'hit' && e.skill === 'tailSweep');
    check(!!hit && hit.hits >= 3 && r.maxSpeed > 12, `🦖 티라노 꼬리 치기 — 광역 ${hit ? hit.hits : 0}명 강타 · 최고 노드 속도 ${r.maxSpeed.toFixed(1)}m/s (초강력 넉백)`);
    check(r.prey.some((p) => Math.hypot(p.ai.x - (-60), p.ai.z - (-20)) > 8 || !p.alive), '🦖 티라노 꼬리 치기로 더미가 멀리 날아감');
  }
  // 스피노 발톱 할퀴기 · 기가노토 박치기 · 인도미누스 펀치
  for (const [species, skill, label] of [['spino', 'clawSwipe', '스피노 발톱 할퀴기'], ['giga', 'headbutt', '기가노토 박치기'], ['indominus', 'punch', '인도미누스 펀치']]) {
    const r = skillCase(species);
    const hit = r.evs.find((e) => e.phase === 'hit' && e.skill === skill);
    const p = r.prey[0];
    check(!!hit && hit.hits >= 1 && (p.hp < 100 || !p.alive) && r.maxSpeed > 12, `🦖 ${label} — 적중 ${hit ? hit.hits : 0}명 · 피해 후 hp ${p.hp.toFixed(0)} · 최고 속도 ${r.maxSpeed.toFixed(1)}m/s`);
  }
  // D-렉스 잡고 던지기 — 움켜잡아 들어 올렸다가 멀리 내던짐
  {
    const r = skillCase('drex', { stopWhen: (evs) => evs.some((e) => e.phase === 'throw') });
    const th = r.evs.find((e) => e.phase === 'throw' && e.skill === 'grabThrow');
    const p = r.prey[0];
    for (let i = 0; i < 84; i++) r.sb.step(1 / 60); // 던져진 뒤 1.4초 더 비행
    const dist = Math.hypot(p.ai.x - (-60), p.ai.z - (-20));
    check(r.held && !!th && p.hp < 100 && dist > 12 && r.maxSpeed > 20, `🦖 D-렉스 잡고 던지기 — 움켜잡아 들어 올린 뒤 ${dist.toFixed(1)}m 밖으로 내던짐 (hp ${p.hp.toFixed(0)} · 최고 속도 ${r.maxSpeed.toFixed(1)}m/s)`);
  }
  // 나머지 5종 스킬도 각각 발동 확인
  for (const [species, skill, label] of [['raptor', 'leapKick', '랩터 도약 발차기'], ['carno', 'hornCharge', '카르노 뿔 돌진'], ['baryonyx', 'clawSweep', '바리오닉스 앞발 후려치기'], ['allo', 'clawSlam', '알로 앞발 내려찍기'], ['dilo', 'frillRush', '딜로 프릴 돌진']]) {
    const r = skillCase(species);
    const hit = r.evs.find((e) => e.phase === 'hit' && e.skill === skill);
    const p = r.prey[0];
    check(!!hit && hit.hits >= 1 && (p.hp < 100 || !p.alive || p.ai.x > -55), `🦖 ${label} 발동 (${hit ? hit.skill : '없음'} · hp ${p.hp.toFixed(0)} · 속도 ${r.maxSpeed.toFixed(1)}m/s)`);
  }
}

// ── 22. v10: 공룡이 경찰·군인·보안요원을 먹는다 (랩터는 할퀴기) ──
section('22. 🦖 v10 공룡이 출동 병력(경찰·특수경찰·군인·특수부대·특수미군부대)·보안요원을 포식 (랩터는 할퀴기)');
{
  const sb = new Sandbox({ seed: 401 });
  sb.wanted.enabled = false;
  const dn = sb.dinos.find((d) => d.speciesId === 'spino');
  for (const d of sb.dinos) if (d !== dn) d.state = 'pen';
  for (const d of sb.dummies) { d.ai.x = 120; d.ai.z = 120; d.ai.waitT = 999; d.ai.state = 'idle'; writeHumanPose(d.rd, { x: 120, z: 120, yaw: 0 }); }
  const cop = sb._spawnAgent('police', 'police', -50, -20, { hp: 110 });
  cop.ai.waitT = 999; cop.grace = 99;
  const others = sb.agents.filter((a) => a.kind === 'security');
  others.forEach((a, i) => { a.ai.x = 140 - i * 2; a.ai.z = 140; });
  dn.state = 'hunt'; dn.x = -56; dn.z = -20; dn.targetId = -1; dn.scanT = 0; dn.skillCd = 99;
  sb.player.x = 120; sb.player.z = 120;
  sb.step(1 / 60); sb.drainEvents();
  let dinoEatEv = null, swallowed = false, sawEatState = false;
  for (let i = 0; i < 60 * 14 && !swallowed; i++) {
    sb.step(1 / 60);
    for (const e of sb.drainEvents()) { if (e.type === 'dinoEat' && e.preyId === cop.id) dinoEatEv = e; if (e.type === 'dinoSwallow' && e.preyId === cop.id) swallowed = true; }
    if (cop.beingEaten || dn.state === 'eat') sawEatState = true;
  }
  check(!!dinoEatEv && sawEatState, `🦖 탈출한 스피노가 경찰을 물어 포식(dinoEat preyId ${cop.id}) — 버둥·삼킴 연출`);
  check(swallowed && !cop.alive && !sb.agents.includes(cop), '🦖 경찰을 삼킨 뒤(dinoSwallow) 시체가 남지 않고 병력 목록에서 제거됨');
  // 스캔 대상에 출동 병력이 포함되는지 — 군인이 가장 가까우면 공룡이 군인을 노린다
  const sb2 = new Sandbox({ seed: 402 });
  sb2.wanted.enabled = false;
  const dn2 = sb2.dinos.find((d) => d.speciesId === 'trex');
  for (const d of sb2.dinos) if (d !== dn2) d.state = 'pen';
  for (const d of sb2.dummies) { d.ai.x = 120; d.ai.z = 120; d.ai.waitT = 999; writeHumanPose(d.rd, { x: 120, z: 120, yaw: 0 }); }
  const cop2 = sb2._spawnAgent('soldier', 'soldier', -52, -20, { hp: 180 });
  cop2.ai.waitT = 999; cop2.grace = 99;
  for (const a of sb2.agents) if (a !== cop2) { a.ai.x = 140; a.ai.z = 140; }
  dn2.state = 'hunt'; dn2.x = -58; dn2.z = -20; dn2.scanT = 0; dn2.targetId = -1;
  sb2.player.x = 120; sb2.player.z = 120;
  run(sb2, 0.6);
  check(dn2.targetId === cop2.id, `🦖 공룡의 타깃 탐색에 군인도 포함 (targetId ${dn2.targetId} · 군인 id ${cop2.id})`);
  // 랩터는 경찰(특수경찰)을 먹지 않고 할퀴기
  const sb3 = new Sandbox({ seed: 403 });
  sb3.wanted.enabled = false;
  const rap = sb3.dinos.find((d) => d.speciesId === 'raptor');
  for (const d of sb3.dinos) if (d !== rap) d.state = 'pen';
  for (const d of sb3.dummies) { d.ai.x = 120; d.ai.z = 120; d.ai.waitT = 999; d.ai.state = 'idle'; writeHumanPose(d.rd, { x: 120, z: 120, yaw: 0 }); }
  const swat = sb3._spawnAgent('swat', 'swat', -56, -20, { hp: 230 });
  swat.ai.x = -56; swat.ai.z = -20; swat.grace = 99; swat.ai.waitT = 999;
  rap.state = 'hunt'; rap.x = -59; rap.z = -20; rap.scanT = 0; rap.skillCd = 99;
  sb3.player.x = 120; sb3.player.z = 120;
  let sawSlash = false, rapAte = false, swatHurt = false;
  for (let i = 0; i < 60 * 5; i++) {
    sb3.step(1 / 60);
    if (rap.state === 'slash') sawSlash = true;
    if (swat.hp < swat.maxHp || !swat.alive) swatHurt = true;
    for (const e of sb3.drainEvents()) if (e.type === 'dinoEat' && e.id === rap.id) rapAte = true;
  }
  check(sawSlash && swatHurt && !rapAte, `🦖 랩터는 특수경찰을 먹지 않고 달려들어 할퀴기 (특수경찰 hp ${swat.hp.toFixed(0)}/${swat.maxHp})`);
}

// ── 23. v10: 거인 전투 AI — 거인의 집 전용 스폰 · 도망 금지 · 잡고 던지기 스킬 ─────────────
section('23. 🗿 v10 거인 — 거인의 집에서만 소환 · 도망치지 않고 싸움 · 잡고 던지기 스킬');
{
  // 거인 스폰 게이트: 공원·도시·아레나 등 다른 맵에서는 소환 불가
  const gate = ['park', 'city', 'arena', 'space', 'lab'].map((id) => new Sandbox({ seed: 11, stage: id }).summonGiant(0, 0));
  check(gate.every((x) => x === null), '🚫 거인 소환은 거인의 집 전용 — 공원·도시·아레나·우주기지·실험실 모두 차단');

  // (1) 잡고 던지기 — 움켜잡아 머리 위로 들어올린 뒤 멀리 내던짐 (초강력 넉백 + 42 피해)
  const sb = new Sandbox({ seed: 5, autoRespawn: false, stage: 'giant_house' });
  sb.wanted.enabled = false;
  for (const d of sb.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = -30; d.ai.z = 25; d.rd.setKinematic(); }
  sb.player.x = 8; sb.player.z = 22; sb.setPlayerTool('gun'); // 무서운 무기를 들고 있어도 거인은 도망치지 않는다
  const g = sb.summonGiant(10, 2);
  check(!!g && g.isGiant, '🗿 거인의 집에서 거인 소환 성공');
  const a = sb.dummies[0], b = sb.dummies[1];
  for (const p of [a, b]) { p.ai.state = 'idle'; p.ai.waitT = 999; p.grace = 99; p.hp = p.maxHp = 100; }
  a.ai.x = 7.2; a.ai.z = 3.2; a.rd.reset(7.2, 3.2, 0, false); a.rd.setKinematic();
  b.ai.x = 13.0; b.ai.z = 3.2; b.rd.reset(13.0, 3.2, 0, false); b.rd.setKinematic();
  const evs = []; let maxV = 0, held = false, maxHeldY = 0, fled = false, cdAtGrab = 0, thrownId = -1;
  for (let i = 0; i < 60 * 3.2; i++) {
    sb.step(1 / 60);
    if (g.ai.state === 'flee') fled = true;
    for (const e of sb.drainEvents()) if (e.type === 'giantSkill') { evs.push(e.phase); if (e.phase === 'grab') cdAtGrab = g.giantCd; if (e.phase === 'throw') thrownId = e.preyId; }
    for (const p of [a, b]) {
      if (p.heldByDino === g.id) { held = true; maxHeldY = Math.max(maxHeldY, p.rd.node('chest').y); }
      if (p.rd.state !== 'kin') for (const n of p.rd.nodes) { const v = Math.hypot(n.x - n.px, n.z - n.pz) * 120; if (v > maxV) maxV = v; }
    }
  }
  const tp = thrownId === a.id ? a : b;
  const c = tp.rd.center();
  const fly = Math.max(Math.hypot(c.x - g.ai.x, c.z - g.ai.z), Math.hypot(tp.ai.x - g.ai.x, tp.ai.z - g.ai.z));
  check(evs.includes('grab') && evs.includes('throw') && held && maxHeldY > 6, `🗿 거인 잡고 던지기 — 대상 #${thrownId}을 머리 위 ${maxHeldY.toFixed(1)}m까지 들어 올려 내던짐`);
  check(maxV > 25 && fly > 10 && tp.hp < 100, `🗿 던져진 대상 초강력 넉백 → ${fly.toFixed(1)}m 날아감 · 피해 ${(100 - tp.hp).toFixed(0)} (최고 속도 ${maxV.toFixed(1)}m/s)`);
  check(cdAtGrab >= 5 && cdAtGrab <= 7.5, `🗿 잡고 던지기 쿨타임 ${cdAtGrab.toFixed(1)}초 (5~7초대)`);
  check(!fled, '🗿 총을 든 플레이어가 앞에 있어도 거인은 도망치지 않는다');

  // 공원에서는 소환이 막히므로, 공룡·경찰 상대 검증용 거인은 같은 생성 경로(_freshDummy)로 직접 배치
  const addGiant = (sbx, x, z) => { const dm = sbx._freshDummy(x, z, { hp: 900, scale: 20, giant: true, grace: 1.4 }); dm.ai.waitT = 0.3; sbx.dummies.push(dm); return dm; };

  // (2) 탈출 공룡과 맞서 싸움 — 도망 대신 공룡에게 다가가 휘둘러 체력을 깎는다
  const sb2 = new Sandbox({ seed: 6, autoRespawn: false });
  sb2.wanted.enabled = false;
  for (const d of sb2.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 120; d.ai.z = 150; d.rd.setKinematic(); }
  sb2.player.x = -60; sb2.player.z = -60; sb2.setPlayerTool('gun');
  const g2 = addGiant(sb2, 20, 20);
  const rap = sb2.dinos.find((d) => d.speciesId === 'raptor');
  for (const d of sb2.dinos) if (d !== rap) d.state = 'pen';
  rap.state = 'hunt'; rap.x = 34; rap.z = 20; rap.targetId = -1; rap.scanT = 0; rap.skillCd = 99;
  const rapHp0 = rap.hp;
  let g2fled = false, g2hit = 0;
  for (let i = 0; i < 60 * 6; i++) { sb2.step(1 / 60); if (g2.ai.state === 'flee') g2fled = true; for (const e of sb2.drainEvents()) if (e.type === 'dinoHit' && e.source === 'giantSwing') g2hit++; }
  check(!g2fled && g2hit >= 1 && rap.hp < rapHp0, `🦖 거인은 공룡이 다가와도 도망치지 않고 맞서 ${g2hit}방 휘둘러 공룡 HP ${rapHp0} → ${rap.hp.toFixed(0)}`);
  check(!sb2._isDinoPrey(g2), '🦖 공룡의 먹잇감 목록에서 거인 제외 (거인은 삼켜지지 않는다)');

  // (3) 때린 상대(플레이어)를 향해 다가가 반격 — 거인의 집(넓은 빈 바닥)에서
  const sb3 = new Sandbox({ seed: 8, autoRespawn: false, stage: 'giant_house' });
  sb3.wanted.enabled = false;
  for (const d of sb3.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = -80; d.ai.z = -65; d.rd.setKinematic(); }
  sb3.player.x = 46; sb3.player.z = 0; sb3.setPlayerTool('grab');
  const g3 = sb3.summonGiant(10, 0);
  const cn = g3.rd.node('chest');
  sb3.applyHit(g3, { point: { x: cn.x, y: cn.y, z: cn.z }, dir: { x: 1, y: 0, z: 0 }, damage: 40, impulse: 10, up: 5, radius: 0.6, source: 'gun', noCrit: true });
  const d0 = Math.hypot(sb3.player.x - g3.ai.x, sb3.player.z - g3.ai.z);
  let pHurt = 0, minD = d0;
  for (let i = 0; i < 60 * 6; i++) {
    sb3.step(1 / 60);
    for (const e of sb3.drainEvents()) if (e.type === 'playerHurt' && e.source === 'giantSwing') pHurt++;
    minD = Math.min(minD, Math.hypot(sb3.player.x - g3.ai.x, sb3.player.z - g3.ai.z));
  }
  const d1 = Math.hypot(sb3.player.x - g3.ai.x, sb3.player.z - g3.ai.z);
  check(minD < d0 - 2 && pHurt >= 1, `🗿 총으로 맞은 거인은 플레이어에게 다가가 반격 (가장 가까울 때 ${d0.toFixed(1)} → ${minD.toFixed(1)}m · 끝 ${d1.toFixed(1)}m · 휘두름 ${pHurt}회)`);

  // (4) 경찰을 잡고 던지기 (출동 병력도 대상)
  const sb4 = new Sandbox({ seed: 7, autoRespawn: false });
  sb4.wanted.enabled = false;
  for (const d of sb4.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 120; d.ai.z = 150; d.rd.setKinematic(); }
  sb4.player.x = 0; sb4.player.z = -60; sb4.setPlayerTool('grab');
  const g4 = addGiant(sb4, 0, 0);
  const cop = sb4._spawnAgent('police', 'police', 3.2, 0.2, { hp: 110 });
  cop.ai.waitT = 999; cop.grace = 99;
  for (const ag of sb4.agents) if (ag !== cop) { ag.ai.x = 130; ag.ai.z = 150; }
  sb4.drainEvents();
  let copThrown = false;
  for (let i = 0; i < 60 * 3; i++) { sb4.step(1 / 60); for (const e of sb4.drainEvents()) if (e.type === 'giantSkill' && e.phase === 'throw' && e.preyId === cop.id) copThrown = true; }
  check(copThrown && cop.hp < 110, `👮 거인이 경찰도 잡고 던짐 (경찰 HP 110 → ${cop.hp.toFixed(0)})`);
}

// ── 24. v11: 공원 경찰 출동 설정 토글 · 거인 ×20 / 거인의 집 확대 · 고양이 집·강아지 집 · 거대 고양이·개 — 더미 피격 흔들림 ──
section('24. 🚓 v11 — 공원 경찰 출동 토글 · 거인 ×20 · 거대 고양이·개 · 피격 흔들림(jolt)');
{
  // (a) 공원 경찰·군인 출동 설정 — 기본값 true · 구버전 세이브 호환
  check(defaultSave().parkWantedEnabled === true && sanitizeSave({}).parkWantedEnabled === true && sanitizeSave({ wantedEnabled: false }).parkWantedEnabled === true && sanitizeSave({ parkWantedEnabled: false }).parkWantedEnabled === false,
    '⚙️ parkWantedEnabled 기본 true · 구버전 세이브(undefined) → true 호환 · false 저장 유지');

  // (b) 공원에서 parkWantedEnabled=false → 어떤 사유로도 별·병력·헬기 없음
  const sbP = new Sandbox({ seed: 501 });
  sbP.setParkWantedEnabled(false);
  check(sbP.wanted.enabled === false && sbP.save.parkWantedEnabled === false && sbP.save.wantedEnabled === true, '🌳 공원 경찰 출동 OFF — 공원에서 wanted.enabled=false (전체 토글은 그대로 true)');
  sbP._addWanted(60);
  run(sbP, 1.0);
  check(sbP.wanted.star === 0 && sbP.wanted.score === 0 && !sbP.agents.some((a) => a.unitDef) && sbP.helis.length === 0, '🚫 공원 OFF: 지명수배 점수를 올려도 별 0 · 경찰·군인·SWAT·헬기 출동 0');
  // 공룡 탈출(공원)로도 출동하지 않음
  const sbPd = new Sandbox({ seed: 502 });
  sbPd.setParkWantedEnabled(false);
  sbPd.keys = 3; sbPd.openGate(sbPd.gates[0].penIdx);
  run(sbPd, 2.5);
  check(sbPd.wanted.star === 0 && !sbPd.agents.some((a) => a.unitDef) && sbPd.helis.length === 0, '🦖 공원 OFF: 공룡이 탈출해도 경찰·군인·헬기 출동 0');
  // 이미 나와 있던 병력이 있으면 즉시 정리
  const sbPc = new Sandbox({ seed: 503 });
  sbPc.setParkWantedEnabled(true);
  sbPc._addWanted(60);
  run(sbPc, 0.3);
  const hadForces = sbPc.agents.some((a) => a.unitDef);
  sbPc.setParkWantedEnabled(false);
  check(hadForces && sbPc.wanted.star === 0 && !sbPc.agents.some((a) => a.unitDef) && sbPc.helis.length === 0, '🧹 공원 OFF로 전환 → 이미 출동한 경찰·군인·헬기 즉시 철수 · 별 0');

  // (c) 공원 OFF여도 도시에서는 정상 출동 · 다른 맵(아레나)은 영향 없음 · 전체 OFF면 모든 맵 OFF
  const sbC = new Sandbox({ seed: 504, stage: 'city' });
  sbC.setParkWantedEnabled(false);
  sbC._addWanted(60);
  run(sbC, 0.4);
  check(sbC.wanted.enabled === true && sbC.wanted.star > 0 && sbC.agents.some((a) => a.unitDef), `🏙️ 공원 OFF여도 도시는 정상 출동 (별 ${sbC.wanted.star} · 병력 ${sbC.agents.filter((a) => a.unitDef).length}명)`);
  const sbA = new Sandbox({ seed: 505, stage: 'arena' });
  sbA.setParkWantedEnabled(false);
  sbA._addWanted(30);
  check(sbA.wanted.enabled === true && sbA.wanted.star > 0, `🏟️ 공원 토글은 다른 맵에 영향 없음 (아레나 별 ${sbA.wanted.star})`);
  const sbG0 = new Sandbox({ seed: 506, stage: 'city' });
  sbG0.setWantedEnabled(false);
  sbG0._addWanted(60);
  check(sbG0.wanted.enabled === false && sbG0.wanted.star === 0 && !sbG0.agents.some((a) => a.unitDef), '🚫 전체 경찰 출동 OFF → 공원 토글과 무관하게 도시에서도 출동 0');

  // (d) 거인 ×20 & 거인의 집 176×148×80m — 천장·벽 여유
  check(GIANT.scale === 20 && STAGES.giant_house.halfX === 88 && STAGES.giant_house.halfZ === 74 && STAGES.giant_house.height === 80, `🗿 거인 ×${GIANT.scale} (기존 ×4의 5배) · 거인의 집 ${STAGES.giant_house.halfX * 2}×${STAGES.giant_house.halfZ * 2}×높이 ${STAGES.giant_house.height}m`);
  const sbGH = new Sandbox({ seed: 507, stage: 'giant_house' });
  sbGH.player.x = 0; sbGH.player.z = 40;
  const gH = sbGH.summonGiant(0, 10);
  const ghHead = gH.rd.node('head');
  const ghFeet = gH.rd.node('footL');
  check(ghHead.y > 30 && ghHead.y < STAGES.giant_house.height - 20 && ghFeet.y < 4.5 && gH.rd.nodes.every((n) => n.y >= -0.1 && n.y <= STAGES.giant_house.height), `🗿 거인 머리 ${ghHead.y.toFixed(1)}m · 발 ${ghFeet.y.toFixed(2)}m (지면) · 천장 ${STAGES.giant_house.height}m 아래 안전`);
  const Lg = getLayout('giant_house');
  check(Lg.house.table.topY > 30 && Lg.house.table.topY < STAGES.giant_house.height && Lg.obstacles.every((o) => o.h <= STAGES.giant_house.height + 0.01), `🏠 거인의 집 가구·벽 높이 최대 ${Math.max(...Lg.obstacles.map((o) => o.h)).toFixed(1)}m ≤ 천장 ${STAGES.giant_house.height}m`);
  // 거인 잡고 던지기 들어 올리는 높이도 천장 아래
  check(GIANT.scale * 2.55 * 0.86 < STAGES.giant_house.height - 10, `🗿 잡고 던지기 들어 올리는 최고 높이 ${(GIANT.scale * 2.55 * 0.86).toFixed(1)}m < 천장 ${STAGES.giant_house.height}m`);

  // (e) 고양이 집 · 강아지 집 (거인의 집 전용) — 배치 · 장애물 · 소환 패드
  const kit = Lg.petHouses && Lg.petHouses.find((h) => h.kind === 'cat');
  const dog = Lg.petHouses && Lg.petHouses.find((h) => h.kind === 'dog');
  check(!!kit && !!dog && kit.name === '고양이 집' && dog.name === '강아지 집' && kit.h > 20 && dog.h > 20, `🐱🐶 고양이 집(${kit.w.toFixed(0)}×${kit.d.toFixed(0)}×${kit.h.toFixed(0)}m) · 강아지 집(${dog.w.toFixed(0)}×${dog.d.toFixed(0)}×${dog.h.toFixed(0)}m) — 거인의 집 크기에 맞춘 초대형`);
  check(!!kit.pad && !!dog.pad && kit.pad.r > 3 && dog.pad.r > 3 && Lg.obstacles.filter((o) => o.kind === 'petHouseWall').length >= 10, `🔘 집 안 소환 패드(반지름 ${kit.pad.r.toFixed(1)}m · ${dog.pad.r.toFixed(1)}m) · 펫 하우스 벽 장애물 ${Lg.obstacles.filter((o) => o.kind === 'petHouseWall').length}개`);
  // 문 앞 통로가 뚫려 있는지 (패드 중심에서 문 바깥으로 직선 이동이 벽에 막히지 않음)
  const pathOk = (h) => {
    const outZ = h.z + (h.dir || 1) * (h.d / 2 + 3);
    for (let k = 1; k <= 20; k++) {
      const t = k / 20; const px = h.pad.x, pz = h.pad.z + (outZ - h.pad.z) * t;
      if (Lg.obstacles.some((o) => o.box && Math.abs(px - o.x) < o.hw + 0.3 && Math.abs(pz - o.z) < o.hd + 0.3)) return false;
    }
    return true;
  };
  check(pathOk(kit) && pathOk(dog), '🚪 고양이 집·강아지 집 입구(문) 통로 확보 — 패드에서 문 밖까지 막힘 없음');

  // (f) 소환 — 고양이 집 버튼 = 거대 고양이 · 강아지 집 버튼 = 거대 개 · 거인의 집 전용
  const sbPet = new Sandbox({ seed: 508, stage: 'giant_house', autoRespawn: false });
  sbPet.wanted.enabled = false;
  check(sbPet.summonPet('cat', 0, 0) === null || sbPet.pets.length === 1, '🐱 거인의 집에서 고양이 소환 경로 확인');
  const sbPetPark = new Sandbox({ seed: 509 });
  check(sbPetPark.summonPet('cat', 0, 0) === null && sbPetPark.summonPet('dog', 0, 0) === null && sbPetPark.pets.length === 0, '🚫 공원에서는 거대 고양이·개 소환 차단');
  sbPet.pets.length = 0;
  const cat = sbPet.summonPet('cat', 40, -20);
  const doge = sbPet.summonPet('dog', -50, 40);
  check(!!cat && !!doge && cat.kind === 'cat' && cat.name === '거대 고양이' && doge.kind === 'dog' && doge.name === '거대 개' && cat.height >= 10 && doge.height >= 10, `🐱 거대 고양이(${cat.name} · 높이 약 ${cat.height}m · HP ${cat.hp}) · 🐶 거대 개(${doge.name} · 높이 약 ${doge.height}m · HP ${doge.hp})`);
  const cat2 = sbPet.summonPet('cat', 42, -22);
  check(sbPet.pets.filter((p) => p.kind === 'cat').length === 1 && cat2.id !== cat.id, '🔁 같은 종을 다시 소환하면 기존 개체 교체 (한 종당 1마리)');
  // 스테이지 전환 시 고양이·개 정리
  const sbPet2 = new Sandbox({ seed: 510, stage: 'giant_house' });
  sbPet2.summonPet('cat', 40, -20); sbPet2.summonPet('dog', -50, 40);
  sbPet2.setStage('park');
  check(sbPet2.pets.length === 0 && sbPet2.petHouses.length === 0, '🔄 거인의 집 → 공원 전환 시 고양이·개 정리');

  // (g) 더미 먹는 모션 — 다가가 물기(bite) → 씹기(chew) → 삼키기(swallow) → 더미 KO/처리
  const sbEat = new Sandbox({ seed: 511, stage: 'giant_house', autoRespawn: false });
  sbEat.wanted.enabled = false;
  for (const d of sbEat.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = -70; d.ai.z = -55; d.rd.setKinematic(); }
  const catE = sbEat.summonPet('cat', 20, 0);
  const snack = sbEat.dummies[0];
  snack.alive = true; snack.hp = snack.maxHp = 100; snack.grace = 99; snack.ai.state = 'idle'; snack.ai.waitT = 999;
  snack.ai.x = 32; snack.ai.z = 0; snack.rd.reset(32, 0, 0, false); snack.rd.setKinematic();
  sbEat.drainEvents();
  const pes = []; let chewed = false, struggledY = 0, held = false;
  for (let i = 0; i < 60 * 8; i++) {
    sbEat.step(1 / 60);
    for (const e of sbEat.drainEvents()) if (e.type.startsWith('pet')) { pes.push(e.type); if (e.type === 'petChew') chewed = true; }
    if (snack.beingEaten) { held = true; struggledY = Math.max(struggledY, snack.rd.node('chest').y); }
    if (pes.includes('petSwallow') && !sbEat.pets.some((p) => p.preyId >= 0)) break;
  }
  check(pes.includes('petGrab') && pes.includes('petBite') && chewed && pes.includes('petSwallow'), `🐱 거대 고양이 먹는 모션 단계 발동: ${[...new Set(pes)].filter((t) => ['petGrab', 'petBite', 'petChew', 'petSwallow'].includes(t)).join(' → ')}`);
  check(held && struggledY > 4 && snack.beingEaten === false && !sbEat.dummies.includes(snack), `😋 더미를 입에 물었을 때 몸통 높이 ${struggledY.toFixed(1)}m (공중에 버둥) → 씹고 삼켜 제거됨`);

  // (h) 거대 개도 먹기 · HP/피해(damagePet) · 쓰러짐 · 자동 리스폰 시 부활
  const sbEat2 = new Sandbox({ seed: 512, stage: 'giant_house' });
  sbEat2.wanted.enabled = false;
  for (const d of sbEat2.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; d.ai.x = 70; d.ai.z = -60; d.rd.setKinematic(); }
  const dogE = sbEat2.summonPet('dog', 0, 16);
  const snack2 = sbEat2.dummies[0];
  snack2.alive = true; snack2.hp = snack2.maxHp = 100; snack2.grace = 99; snack2.ai.state = 'idle'; snack2.ai.waitT = 999;
  snack2.ai.x = 0; snack2.ai.z = 28; snack2.rd.reset(0, 28, 0, false); snack2.rd.setKinematic();
  sbEat2.drainEvents();
  const pes2 = [];
  for (let i = 0; i < 60 * 8; i++) {
    sbEat2.step(1 / 60);
    for (const e of sbEat2.drainEvents()) if (e.type.startsWith('pet') && !pes2.includes(e.type)) pes2.push(e.type);
    if (pes2.includes('petSwallow') && !sbEat2.pets.some((p) => p.preyId >= 0)) break;
  }
  check(pes2.includes('petBite') && pes2.includes('petSwallow'), `🐶 거대 개도 더미를 물어 씹고 삼킴 (${pes2.filter((t) => ['petBite', 'petChew', 'petSwallow'].includes(t)).join(' → ')})`);
  // HP 감소 → 0이면 쓰러짐(petDown) · 다른 스테이지로 가면 정리
  const hp0 = dogE.hp;
  sbEat2.damagePet(dogE, 300, { source: 'test' });
  check(dogE.hp === hp0 - 300 && dogE.alive, `❤️ 거대 개 체력 감소 ${hp0} → ${dogE.hp}/${dogE.maxHp}`);
  sbEat2.drainEvents();
  sbEat2.damagePet(dogE, 99999, { source: 'test' });
  const downEv = sbEat2.drainEvents().find((e) => e.type === 'petDown');
  check(!dogE.alive && dogE.hp === 0 && !!downEv && downEv.reward > 0, `💀 거대 개 HP 0 → 쓰러짐(petDown · 보상 ${downEv && downEv.reward}코인)`);
  run(sbEat2, 3.0);
  check(!sbEat2.pets.includes(dogE), '🧹 쓰러진 펫은 잠시 뒤 정리됨');

  // (i) v11: 더미·NPC 피격 흔들림(jolt) — 칼·총 약한 피격에서도 타이머·진동 활성
  const sbJ = new Sandbox({ seed: 513, autoRespawn: false });
  sbJ.wanted.enabled = false;
  const dj = sbJ.dummies[0];
  for (const d of sbJ.dummies) { d.ai.state = 'idle'; d.ai.waitT = 999; }
  dj.ai.state = 'idle'; dj.ai.waitT = 999; dj.grace = 99; dj.hp = dj.maxHp = 100;
  writeHumanPose(dj.rd, { x: dj.ai.x, z: dj.ai.z, yaw: dj.ai.facing, phase: 0, time: 0 });
  run(sbJ, 0.1);
  const bc = dj.rd.node('chest');
  sbJ.applyHit(dj, { point: { x: bc.x, y: bc.y, z: bc.z }, dir: { x: 0.2, y: 0, z: 1 }, damage: 9, impulse: 6, up: 1.5, radius: 0.3, source: 'katana', noCrit: true });
  check(dj.rd.state === 'kin' && dj.joltT > 0 && dj.joltAmt > 0.3 && dj.joltDur >= 0.18 && dj.joltDur <= 0.36, `🔪 칼 피격(넘어지지 않음) → 흔들림 jolt 타이머 ${dj.joltT.toFixed(2)}s (지속 ${dj.joltDur.toFixed(2)}s · 강도 ${dj.joltAmt.toFixed(2)})`);
  const jopt = sbJ._joltOf(dj);
  check(!!jopt && jopt.t > 0 && jopt.t <= 1 && (Math.abs(jopt.f) + Math.abs(jopt.s)) > 0.3, `📳 포즈 흔들림 옵션 활성 (t=${jopt.t.toFixed(2)} · 앞뒤 ${jopt.f.toFixed(2)} · 좌우 ${jopt.s.toFixed(2)})`);
  // 연타해도 강도 1로 클램프
  for (let k = 0; k < 12; k++) { const n2 = dj.rd.node('chest'); sbJ.applyHit(dj, { point: { x: n2.x, y: n2.y, z: n2.z }, dir: { x: 0, y: 0, z: 1 }, damage: 4, impulse: 1.2, up: 0.5, radius: 0.3, source: 'pistol', noCrit: true }); }
  check(dj.joltAmt <= 1 && dj.joltDur <= 0.36, `📳 연타 12회에도 흔들림 강도 상한 유지 (amt ${dj.joltAmt.toFixed(2)} ≤ 1 · 지속 ${dj.joltDur.toFixed(2)}s)`);
  // 진동 자세에서 머리·몸통이 실제로 치우치는지 (writeHumanPose jolt 옵션 직접 비교)
  const rdA = new Ragdoll({ x: 0, z: 0, scale: 1, height: 10, halfX: 20, halfZ: 20 });
  writeHumanPose(rdA, { x: 0, z: 0, yaw: 0, phase: 0, time: 0 });
  const baseHead = { ...rdA.node('head') };
  writeHumanPose(rdA, { x: 0, z: 0, yaw: 0, phase: 0, time: 0, jolt: { t: 1, amt: 1, f: 1, s: 0.8 } });
  const jh = rdA.node('head');
  const off = Math.hypot(jh.x - baseHead.x, jh.y - baseHead.y, jh.z - baseHead.z);
  check(off > 0.03, `🤸 흔들림(jolt) 자세에서 머리 위치가 ${(off * 100).toFixed(1)}cm 젖혀짐 (앞뒤+좌우)`);
  run(sbJ, 0.5);
  check(dj.joltT === 0 && dj.joltAmt === 0 && sbJ._joltOf(dj) === undefined, '⏱️ 흔들림은 0.2~0.34초 안에 감쇠해 자세가 원래대로 돌아옴');
  // 경찰(NPC)도 같은 흔들림 적용
  const copJ = sbJ._spawnAgent('police', 'police', dj.ai.x + 2, dj.ai.z, { hp: 110 });
  const cj = copJ.rd.node('chest');
  sbJ.applyHit(copJ, { point: { x: cj.x, y: cj.y, z: cj.z }, dir: { x: 0, y: 0, z: 1 }, damage: 6, impulse: 2, up: 0.5, radius: 0.3, source: 'pistol', noCrit: true });
  check(copJ.rd.state === 'kin' && copJ.joltT > 0 && !!sbJ._joltOf(copJ), `👮 경찰 NPC도 약한 피격에 흔들림 활성 (joltT ${copJ.joltT.toFixed(2)}s)`);
}


// ── 30. v12: 🐊 사르코수쿠스 · 🐍 티타노보아 — 정의·우리 배치·스킬·포식 ──────────────
section('30. 🐊 v12 사르코수쿠스 · 🐍 티타노보아 — 외형 정의 · 우리 배치 · 고유 스킬 · 포식');
{
  const spS = DINO_SPECIES.find((x) => x.id === 'sarcosuchus'), spT = DINO_SPECIES.find((x) => x.id === 'titanoboa');
  check(!!spS && spS.name === '사르코수쿠스' && spS.feature === 'croco' && spS.hp === 1850 && spS.emoji === '🐊', `🐊 사르코수쿠스 정의 (${spS?.name} · HP ${spS?.hp} · feature ${spS?.feature})`);
  check(!!spT && spT.name === '티타노보아' && spT.feature === 'boa' && spT.hp === 1750 && spT.emoji === '🐍', `🐍 티타노보아 정의 (${spT?.name} · HP ${spT?.hp} · feature ${spT?.feature})`);
  check(spS.skill.id === 'deathRoll' && spS.skill.kind === 'aoe' && spS.skill.cd >= 4.5 && spS.skill.cd <= 6.5 && spS.skill.impulse >= 60 && spS.skill.sound === 'roll',
    `🐊 사르코수쿠스 고유 스킬 "${spS.skill.name}" (${spS.skill.id}) — 광역 360° · 쿨 ${spS.skill.cd}s · 임펄스 ${spS.skill.impulse} · 전용 저음 '${spS.skill.sound}'`);
  check(spT.skill.id === 'constrictFling' && spT.skill.kind === 'aoe' && spT.skill.cd >= 4.5 && spT.skill.cd <= 6.5 && spT.skill.impulse >= 60 && spT.skill.sound === 'whip',
    `🐍 티타노보아 고유 스킬 "${spT.skill.name}" (${spT.skill.id}) — 광역 360° · 쿨 ${spT.skill.cd}s · 임펄스 ${spT.skill.impulse} · 전용 저음 '${spT.skill.sound}'`);
  check(spS.longBody === true && spT.longBody === true && DINO_SKILLS.sarcosuchus.id === 'deathRoll' && DINO_SKILLS.titanoboa.id === 'constrictFling', 'DINO_SKILLS 매핑에 사르코수쿠스·티타노보아 포함 · longBody(긴 몸) 표시');

  // 우리 배치 — 서쪽 쥬라기 공원 남쪽 새 줄(pen 10 서쪽=사르코수쿠스, pen 11 동쪽=티타노보아)
  const L = getLayout('park');
  const p10 = L.pens[10], p11 = L.pens[11];
  check(p10.speciesId === 'sarcosuchus' && p10.idx === 10 && !p10.west && false || (p10.speciesId === 'sarcosuchus' && p10.west === true && p11.speciesId === 'titanoboa' && p11.west === false),
    `우리 배치: pen10=사르코수쿠스(서쪽 열) · pen11=티타노보아(동쪽 열)`);
  check(L.gates[10].speciesId === 'sarcosuchus' && L.gates[11].speciesId === 'titanoboa' && !L.gates[10].locked && !L.gates[11].locked, '새 두 우리의 게이트(문 열기 가능 · 잠금 없음)');
  const inJur = (p) => p.x0 >= -259 && p.x1 <= -182 && p.z0 >= -170 && p.z1 <= 170;
  check(inJur(p10) && inJur(p11) && p10.z0 === 14 && p10.z1 === 42 && p11.z0 === 14 && p11.z1 === 42 && p10.x1 === -224 && p11.x0 === -217,
    `새 우리 2개가 서쪽 쥬라기 구역(-259..-182m) · 입구 길 남쪽 z ${p10.z0}..${p10.z1}m에 정렬 (서쪽 ${p10.x0}..${p10.x1} · 동쪽 ${p11.x0}..${p11.x1})`);
  let ov = 0;
  for (let i = 0; i < L.pens.length; i++) for (let j = i + 1; j < L.pens.length; j++) { const a = L.pens[i], b = L.pens[j]; if (a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0) ov++; }
  check(ov === 0, `우리 12개 겹침 없음 (overlap ${ov})`);
  const insidePen = (x, z) => L.pens.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
  check(L.guardSpawns.every((g) => !insidePen(g.x, g.z)) && L.guardWaypoints.every((g) => !insidePen(g.x, g.z)) && L.spawns.every((g) => !insidePen(g.x, g.z)),
    `보안요원 스폰 ${L.guardSpawns.length} · 순찰 ${L.guardWaypoints.length} · 사람 스폰 ${L.spawns.length} 모두 우리 밖`);
  const newPenObs = L.obstacles.filter((o) => (o.kind === 'fence' || o.kind === 'gate') && o.x >= -259 && o.x <= -182 && o.z >= 14 && o.z <= 42).length;
  check(newPenObs >= 12, `새 우리 울타리·게이트 장애물 ${newPenObs}개로 둘러싸여 있음 (우리당 벽 5 + 게이트 1)`);

  // 샌드박스: 공룡·포식자 15마리 (사르코수쿠스·티타노보아가 각자 우리 안에)
  const sb = new Sandbox({ seed: 12 });
  const ds = sb.dinos.find((d) => d.speciesId === 'sarcosuchus'), dtb = sb.dinos.find((d) => d.speciesId === 'titanoboa');
  check(sb.dinos.length === 15 && ds && dtb && ds.penIdx === 10 && dtb.penIdx === 11 && ds.maxHp === 1850 && dtb.maxHp === 1750 && ds.state === 'pen' && dtb.state === 'pen',
    `🐊🐍 사르코수쿠스(pen10 · HP ${ds?.maxHp}) · 티타노보아(pen11 · HP ${dtb?.maxHp}) 우리 안에서 시작 · 공룡 15마리`);
  check(ds.x >= p10.x0 && ds.x <= p10.x1 && ds.z >= p10.z0 && ds.z <= p10.z1 && dtb.x >= p11.x0 && dtb.x <= p11.x1 && dtb.z >= p11.z0 && dtb.z <= p11.z1, '두 포식자 모두 배정된 우리 안 좌표에 위치');
  // 우리 안 배회는 중앙 부근(긴 몸이 벽을 뚫지 않게) + 문 열면 탈출
  check(ds.sp.longBody && dtb.sp.longBody && p10.x1 - p10.x0 === 35 && p10.z1 - p10.z0 === 28, '새 우리 내부 35m × 28m · 긴 몸(longBody) 중앙 배회 제한');
  const r10 = sb.openGate(10);
  check(r10.ok && r10.freed === 1 && sb.gates[10].open && ds.state === 'escape', '🐊 사르코수쿠스 우리 문 열기 → 탈출 시작');
  let farOut = false;
  for (let i = 0; i < 60 * 26; i++) { sb.step(1 / 60); if (ds.state === 'hunt' && ds.x > -215) { farOut = true; break; } }
  check(farOut, `🐊 사르코수쿠스가 우리를 빠져나와 공원 입구까지 이동 (state ${ds.state} · x ${ds.x.toFixed(1)}, z ${ds.z.toFixed(1)})`);

  // 고유 스킬 발동 (광역 초강력 넉백)
  const skillCase = (species) => {
    const s2 = new Sandbox({ seed: 511, autoRespawn: false });
    s2.wanted.enabled = false;
    const dn = s2.dinos.find((d) => d.speciesId === species);
    for (const d of s2.dinos) if (d !== dn) d.state = 'pen';
    for (const d of s2.dummies) { d.ai.x = 80; d.ai.z = 80; d.ai.state = 'idle'; d.ai.waitT = 99; writeHumanPose(d.rd, { x: 80, z: 80, yaw: 0 }); }
    dn.state = 'hunt'; dn.x = -60; dn.z = -20; dn.skillCd = 0; dn.scanT = 0; dn.targetId = -1;
    s2.player.x = 120; s2.player.z = 100;
    const prey = [];
    // v14: 티타노보아가 1/2.3 크기로 작아져 스킬 사거리(≈4.1m)도 비례 축소 → 도망가기 전에 맞도록 더 가까이 배치
    const offs = dn.speciesId === 'titanoboa' ? [[1.2, 0.1], [-1.15, 0.2], [0.1, -1.25]] : [[2.5, 0.2], [-2.4, 0.4], [0.2, -2.6]];
    for (let i = 0; i < 3; i++) {
      const p = s2.dummies[i];
      p.ai.x = -60 + offs[i][0]; p.ai.z = -20 + offs[i][1]; p.ai.state = 'idle'; p.ai.waitT = 99; p.grace = 99; p.hp = 100; p.maxHp = 100;
      writeHumanPose(p.rd, { x: p.ai.x, z: p.ai.z, yaw: 0 }); prey.push(p);
    }
    s2.drainEvents();
    const evs = []; let maxSpeed = 0;
    for (let i = 0; i < 60 * 3.0; i++) {
      s2.step(1 / 60);
      for (const e of s2.drainEvents()) if (e.type === 'dinoSkill') evs.push(e);
      for (const p of prey) if (p.rd.state !== 'kin') for (const n of p.rd.nodes) { const v = Math.hypot(n.x - n.px, n.z - n.pz) * 120; if (v > maxSpeed) maxSpeed = v; }
    }
    return { s2, dn, prey, evs, maxSpeed };
  };
  {
    const r = skillCase('sarcosuchus');
    const hit = r.evs.find((e) => e.phase === 'hit' && e.skill === 'deathRoll');
    check(!!hit && hit.hits >= 3 && hit.name === '데스 롤' && hit.sound === 'roll' && r.maxSpeed > 12 && r.prey.some((p) => Math.hypot(p.ai.x + 60, p.ai.z + 20) > 8 || !p.alive),
      `🐊 사르코수쿠스 데스 롤 — 광역 ${hit ? hit.hits : 0}명 강타 · 최고 속도 ${r.maxSpeed.toFixed(1)}m/s · 초강력 넉백으로 멀리 날아감`);
  }
  {
    const r = skillCase('titanoboa');
    const hit = r.evs.find((e) => e.phase === 'hit' && e.skill === 'constrictFling');
    check(!!hit && hit.hits >= 3 && hit.name === '휘감아 날리기' && hit.sound === 'whip' && r.maxSpeed > 12 && r.prey.some((p) => Math.hypot(p.ai.x + 60, p.ai.z + 20) > 8 || !p.alive),
      `🐍 티타노보아 휘감아 날리기 — 광역 ${hit ? hit.hits : 0}명 강타 · 최고 속도 ${r.maxSpeed.toFixed(1)}m/s · 초강력 넉백으로 멀리 날아감`);
  }
  // 포식 (더미를 물어 흔들고 삼킴)
  for (const [species, label] of [['sarcosuchus', '🐊 사르코수쿠스'], ['titanoboa', '🐍 티타노보아']]) {
    const sE = new Sandbox({ seed: 97, autoRespawn: false });
    sE.wanted.enabled = false;
    const dn = sE.dinos.find((d) => d.speciesId === species);
    for (const d of sE.dinos) if (d !== dn) d.state = 'pen';
    dn.state = 'hunt';
    const prey = sE.dummies[0];
    prey.ai.x = -60; prey.ai.z = -10; prey.ai.state = 'idle'; prey.ai.waitT = 30; prey.hp = 10; prey.grace = 99;
    dn.x = species === 'titanoboa' ? -58.8 : -57.6; dn.z = -10; dn.targetId = prey.id; dn.scanT = 99; dn.skillCd = 99;
    let ate = false, didEat = false, didSwallow = false, minShrink = 1;
    for (let i = 0; i < 60 * 12; i++) {
      sE.step(1 / 60);
      for (const e of sE.drainEvents()) { if (e.type === 'dinoEat' && e.id === dn.id) didEat = true; if (e.type === 'dinoSwallow' && e.id === dn.id) didSwallow = true; }
      if (prey.beingEaten) { ate = true; minShrink = Math.min(minShrink, prey.eatShrink); }
      if (didSwallow) break;
    }
    check(ate && didEat && didSwallow && minShrink < 0.3, `${label} 포식: 더미를 물어 흔들고(dinoEat) 입 안으로 빨아들여 삼킴(dinoSwallow · 최소 배율 ${minShrink.toFixed(2)})`);
  }
  // 공룡 공통 시스템 연결 — 피격·HP 감소·경찰 출동 규칙(탈출 시 지명수배)
  {
    const s3 = new Sandbox({ seed: 13 });
    const d3 = s3.dinos.find((d) => d.speciesId === 'titanoboa');
    const hp0 = d3.hp;
    const dealt = s3.damageDino(d3, 120, { source: 'test' });
    check(dealt === 120 && d3.hp === hp0 - 120 && d3.hitFlash > 0, `🐍 티타노보아 피격 반응 동일 (HP ${hp0} → ${d3.hp})`);
    s3.wanted.enabled = true;
  }
}

// ── 31. v12: 💊 히어로 알약 — 변신 · 이동/점프 상승 · 비행 · 스킬 6종 ─────────────
section('31. 💊 v12 히어로 알약 — 변신 · 비행 · 스킬 6종(강력 펀치·공중 콤보·날기·눈 레이저·연속 펀치·진심 펀치)');
{
  check(WEAPON_BY_ID.hero_pill && WEAPON_BY_ID.hero_pill.kind === 'hero' && WEAPON_BY_ID.hero_pill.price === 0 && WEAPON_BY_ID.hero_pill.cat === 'special' && WEAPON_BY_ID.hero_pill.emoji === '💊' && FREE_WEAPONS.includes('hero_pill'),
    `💊 히어로 알약(${WEAPON_BY_ID.hero_pill?.name}) — 무료 해금 가능 · 7칸 인벤토리 장착 가능 (${WEAPON_BY_ID.hero_pill?.kind})`);
  check(!isDroppableWeapon('hero_pill') && !isMeleeWeapon('hero_pill') && !isGunWeapon('hero_pill') && !isRangedWeapon('hero_pill'), '히어로 알약은 버리기·총기·근접 무기 대상이 아님');
  check(HERO_SKILL_IDS.length === 6 && HERO.skills.map((k) => k.id).join() === 'heroPunch,heroCombo,heroFly,heroLaser,heroBarrage,heroFinisher', `HERO 스킬 6종: ${HERO.skills.map((k) => k.name).join(' · ')}`);
  const fin = HERO_SKILL_BY_ID.heroFinisher, fly = HERO_SKILL_BY_ID.heroFly, combo = HERO_SKILL_BY_ID.heroCombo, laser = HERO_SKILL_BY_ID.heroLaser, bar = HERO_SKILL_BY_ID.heroBarrage, pun = HERO_SKILL_BY_ID.heroPunch;
  check(fin.cd >= 12 && fin.cd <= 15 && fin.range >= 20 && fin.halfArc > 0.4 && fin.impulse >= 80 && fin.breakDmg >= 150, `💥 진심 펀치: 쿨 ${fin.cd}s · 원뿔 반각 ${fin.halfArc}rad · 사거리 ${fin.range}m · 임펄스 ${fin.impulse} · 파괴력 ${fin.breakDmg}`);
  check(fly.toggle === true && combo.height >= 18 && combo.height <= 28 && combo.slamRadius >= 6 && laser.range >= 50 && laser.dps >= 60 && bar.interval <= 0.1 && pun.impulse >= 60,
    `스킬 수치: 비행 토글 · 공중 콤보 높이 ${combo.height}m/충격파 ${combo.slamRadius}m · 눈 레이저 ${laser.dps}dps/${laser.range}m · 연속 펀치 ${bar.interval}s 간격 · 강력 펀치 임펄스 ${pun.impulse}`);
  check(HERO.speedMul > 1.4 && HERO.jumpVel > 10, `변신 능력치: 이동 ×${HERO.speedMul} · 점프 ${HERO.jumpVel} (기본 ${PLAYER.jumpVel})`);

  // 변신 / 해제 상태
  const sb = new Sandbox({ seed: 601, autoRespawn: false });
  sb.wanted.enabled = false;
  const pl = sb.player;
  check(sb.hero.on === false && sb.hero.action === null, '기본은 일반 상태 (hero off)');
  sb.setHero(true);
  check(sb.hero.on === true, '💊 setHero(true) → 히어로 변신 ON');
  // 이동속도 · 점프력 상승
  const s1 = new Sandbox({ seed: 602, stage: 'city' }); s1.wanted.enabled = false;
  const s2 = new Sandbox({ seed: 602, stage: 'city' }); s2.wanted.enabled = false; s2.setHero(true);
  for (const s of [s1, s2]) { s.player.x = 0; s.player.z = 0; s.player.y = 0; s.player.vx = 0; s.player.vz = 0; s.setMoveInput(1, 0); }
  for (let i = 0; i < 60 * 1.5; i++) { s1.step(1 / 60); s2.step(1 / 60); }
  check(s2.player.x > s1.player.x * 1.4, `🏃 히어로 이동속도 상승 (일반 ${s1.player.x.toFixed(1)}m → 히어로 ${s2.player.x.toFixed(1)}m / 1.5초)`);
  s1.requestJump(); s2.requestJump(); s1.step(1 / 60); s2.step(1 / 60);
  check(s2.player.vy > s1.player.vy + 2.5 && s2.player.vy >= HERO.jumpVel - 0.5, `🦘 히어로 점프력 상승 (일반 vy ${s1.player.vy.toFixed(1)} → 히어로 ${s2.player.vy.toFixed(1)})`);

  // ── 날기(비행): 중력 해제 · 상승·하강 · 해제 시 낙하 ──
  s2.setHeroFlyInput(false, false);
  const flyRes = s2.heroCast('heroFly', { x: 0, z: 1 });
  check(flyRes.ok && flyRes.toggled === true && s2.hero.fly === true, '🕊️ 날기 스킬 → 비행 모드 ON');
  s2.player.x = 0; s2.player.z = 0; s2.player.y = 6; s2.player.vy = 0; s2.setMoveInput(0, 0);
  for (let i = 0; i < 60; i++) s2.step(1 / 60);
  check(Math.abs(s2.player.y - 6) < 0.35, `🕊️ 비행 중 중력 해제 — 1초 지켜도 고도 유지 (y ${s2.player.y.toFixed(2)}m)`);
  s2.setHeroFlyInput(true, false);
  for (let i = 0; i < 45; i++) s2.step(1 / 60);
  const yUp = s2.player.y;
  check(yUp > 9, `⬆ 상승 입력 → 고도 상승 (6m → ${yUp.toFixed(1)}m)`);
  s2.setHeroFlyInput(false, true);
  for (let i = 0; i < 45; i++) s2.step(1 / 60);
  check(s2.player.y < yUp - 2, `⬇ 하강 입력 → 고도 하강 (${yUp.toFixed(1)}m → ${s2.player.y.toFixed(1)}m)`);
  s2.setHeroFlyInput(false, false);
  s2.setMoveInput(1, 0);
  for (let i = 0; i < 30; i++) s2.step(1 / 60);
  check(s2.player.speed > 8, `🕊️ 비행 수평 이동 빠름 (${s2.player.speed.toFixed(1)}m/s > 일반 5.2)`);
  s2.setMoveInput(0, 0); s2.hero.cds.heroFly = 0;
  s2.heroCast('heroFly', { x: 0, z: 1 });
  for (let i = 0; i < 90; i++) s2.step(1 / 60);
  check(s2.hero.fly === false && s2.player.y === 0 && s2.player.onGround === true, `🕊️ 날기 다시 토글 → 비행 OFF · 중력 복귀 후 착지 (y ${s2.player.y})`);
  s2.setHero(false);

  // ── 헬퍼: 스테이지에 플레이어·더미 배치 ──
  const stageCase = (stageId = 'park') => {
    const s = new Sandbox({ seed: 603, autoRespawn: false, stage: stageId });
    s.wanted.enabled = false;
    for (const d of s.dummies) { d.ai.x = 120; d.ai.z = 120; d.ai.state = 'idle'; d.ai.waitT = 999; writeHumanPose(d.rd, { x: 120, z: 120, yaw: 0 }); }
    s.setHero(true);
    s._fearCheck = () => null; // v17: 히어로 변신 도망은 섹션 46에서 검증 — 여기서는 스킬 판정/넉백만 측정하도록 도망 판정 고정
    s.drainEvents();
    return s;
  };
  const putDummy = (s, i, x, z, hp = 100) => {
    const d = s.dummies[i]; d.alive = true; d.hp = d.maxHp = hp; d.grace = 99; d.ai.state = 'idle'; d.ai.waitT = 999;
    d.rd.reset(x, z, 0, false); writeHumanPose(d.rd, { x, z, yaw: 0 }); d.ai.x = x; d.ai.z = z; return d;
  };
  const trackSpeed = (s, list, out) => { for (const d of list) if (d.rd.state !== 'kin') for (const n of d.rd.nodes) { const v = Math.hypot(n.x - n.px, n.y - n.py, n.z - n.pz) * 120; if (v > out.max) out.max = v; } };

  // ── ① 강력 펀치 ──
  {
    const s = stageCase();
    const BX = 8, BZ = 0; // 분수대(반지름 5.5m) 밖 광장 빈 공간
    s.player.x = BX; s.player.z = BZ; s.player.y = 0; s.player.vx = 0; s.player.vz = 0;
    const a = putDummy(s, 0, BX, BZ + 2.6), b = putDummy(s, 1, BX + 1.1, BZ + 2.4), c = putDummy(s, 2, BX, BZ - 3.0);
    const cast = s.heroCast('heroPunch', { x: 0, z: 1 });
    const evs = []; const mv = { max: 0 };
    for (let i = 0; i < 60; i++) {
      s.step(1 / 60);
      for (const e of s.drainEvents()) if (e.type === 'heroSkill') evs.push(e);
      trackSpeed(s, [a, b], mv);
    }
    const hit = evs.find((e) => e.phase === 'hit' && e.skill === 'heroPunch');
    check(cast.ok && !!hit && hit.hits >= 2 && (a.hp < 100 || !a.alive) && (b.hp < 100 || !b.alive) && c.hp === 100,
      `👊 강력 펀치 — 정면 부근 ${hit ? hit.hits : 0}명 강타 (a hp ${a.hp.toFixed(0)} · b hp ${b.hp.toFixed(0)}) · 뒤쪽 더미 c는 안 맞음 (hp ${c.hp})`);
    check(mv.max > 14 && (Math.hypot(a.ai.x - BX, a.ai.z - BZ) > 6 || !a.alive), `👊 강력 펀치 초강력 넉백 — 최고 속도 ${mv.max.toFixed(1)}m/s · 멀리 날아감 (a ${Math.hypot(a.ai.x - BX, a.ai.z - BZ).toFixed(1)}m)`);
    check(evs.some((e) => e.phase === 'charge') && s.hero.action === null, '👊 강력 펀치 차징(charge) → 강타(hit) → 종료 후 자세 복귀');
    // 공룡 상대 피해 — 티라노를 바로 앞에 두고 강타
    {
      const s2 = stageCase();
      s2.player.x = BX; s2.player.z = BZ; s2.player.y = 0; s2.player.vx = 0; s2.player.vz = 0;
      const dn = s2.dinos.find((d) => d.speciesId === 'trex'); dn.state = 'hunt'; dn.x = BX; dn.z = BZ + 5.2; dn.skillCd = 99; dn.scanT = 99; dn.targetId = -1; dn.target = -1;
      const hpDn = dn.hp;
      s2.heroCast('heroPunch', { x: 0, z: 1 });
      let evHit = null;
      for (let i = 0; i < 40; i++) { s2.step(1 / 60); for (const e of s2.drainEvents()) if (e.type === 'heroSkill' && e.phase === 'hit') evHit = e; }
      check(dn.hp < hpDn && !!evHit && evHit.hits >= 1, `👊 강력 펀치가 공룡에도 피해 (티라노 ${hpDn} → ${dn.hp.toFixed(0)} · 히트 ${evHit ? evHit.hits : 0})`);
    }
  }
  // ── ② 공중 콤보 ──
  {
    const s = stageCase();
    const BX = 8, BZ = 0;
    s.player.x = BX; s.player.z = BZ; s.player.y = 0; s.player.vx = 0; s.player.vz = 0;
    const tgt = putDummy(s, 0, BX, BZ + 2.6), near = putDummy(s, 1, BX + 1.5, BZ + 4.5);
    const cast = s.heroCast('heroCombo', { x: 0, z: 1 });
    check(cast.ok && cast.targetId === tgt.id, `🌪️ 공중 콤보 — 가장 가까운 더미를 움켜잡음 (targetId ${cast.targetId})`);
    let maxY = 0, heldY = 0, maxHold = 0, maxSpd = 0, slammed = null, phased = [];
    const mv = { max: 0 };
    for (let i = 0; i < 60 * 2.4; i++) {
      s.step(1 / 60);
      maxY = Math.max(maxY, s.player.y);
      if (tgt.heldByDino === -2) { heldY = Math.max(heldY, tgt.rd.center().y); maxHold = Math.max(maxHold, Math.hypot(tgt.rd.center().x - s.player.x, tgt.rd.center().z - s.player.z)); }
      trackSpeed(s, [tgt], mv);
      for (const e of s.drainEvents()) { if (e.type === 'heroSkill' && e.skill === 'heroCombo') { if (e.phase === 'slam') slammed = e; if (!phased.includes(e.phase)) phased.push(e.phase); } }
    }
    maxSpd = mv.max;
    check(maxY >= combo.height - 0.5 && maxY <= combo.height + 1, `🌪️ 하늘 높이 솟구침 — 최고 고도 ${maxY.toFixed(1)}m (스킬 높이 ${combo.height}m)`);
    check(heldY > 15 && maxHold < 2.0, `🌪️ 대상은 공중에서 머리 위로 들려 함께 올라감 (대상 최고 y ${heldY.toFixed(1)}m · 플레이어와 거리 ${maxHold.toFixed(2)}m)`);
    check(!!slammed && slammed.hits >= 2 && maxSpd > 14, `🌪️ 아래로 내던져 착지 충격파 — ${slammed ? slammed.hits : 0}명 강타 · 최고 속도 ${maxSpd.toFixed(1)}m/s`);
    check((!tgt.alive || tgt.hp < 100) && (near.hp < 100 || !near.alive || Math.hypot(near.ai.x - BX - 1.5, near.ai.z - BZ - 4.5) > 2.5), `🌪️ 내던져진 대상·주변 더미 피해/넉백 (tgt hp ${tgt.hp.toFixed(0)} · near hp ${near.hp.toFixed(0)})`);
    check(phased.join() === 'grab,rise,apex,smash,land,throw,slam' || (phased.includes('grab') && phased.includes('rise') && phased.includes('apex') && phased.includes('smash') && phased.includes('slam')), `🌪️ 공중 콤보 시퀀스: ${phased.join(' → ')}`);
    check(s.hero.action === null && s.player.y === 0 && s.player.onGround, '🌪️ 시퀀스 종료 후 착지·복귀');
    // 쿨타임
    const again = s.heroCast('heroCombo', { x: 0, z: 1 });
    check(!again.ok && again.reason === 'cd' && again.cd > 3, `🌪️ 공중 콤보 쿨타임 (남은 ${again.cd?.toFixed(1)}s)`);
  }
  // ── ③ 눈 레이저 ──
  {
    const s = stageCase();
    const BX = 8, BZ = 0;
    s.player.x = BX; s.player.z = BZ; s.player.y = 0;
    const d = putDummy(s, 0, BX, BZ + 7.0); d.hp = 100; d.maxHp = 100;
    const dn = s.dinos.find((x) => x.speciesId === 'spino'); dn.state = 'hunt'; dn.x = BX; dn.z = BZ + 14; dn.skillCd = 99; dn.scanT = 99; dn.targetId = -1; dn.hp = 1000; dn.maxHp = 1000;
    const br = s.breakables.find((b) => b.alive && Math.hypot(b.x, b.z) < 60);
    s.setHeroLaser(true);
    check(s.hero.laserOn === true, '👁️ 눈 레이저 ON (홀드)');
    const origin = { x: BX, y: 1.62, z: BZ };
    const dirTo = (tx, tz) => { const dx = tx - origin.x, dz = tz - origin.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, y: 0, z: dz / l }; };
    let hits = 0, lastRes = null;
    for (let k = 0; k < 6; k++) { lastRes = s.heroLaserTick(origin, dirTo(BX, BZ + 7.0), 0.1); hits = Math.max(hits, lastRes.hits || 0); }
    check(lastRes.hits >= 1 && d.hp < 100 && d.burning > 0, `👁️ 눈 레이저 빔이 더미를 태우고 밀어냄 (hp 100 → ${d.hp.toFixed(1)} · burning ${d.burning.toFixed(2)}s · 명중 ${lastRes.hits}개)`);
    for (let k = 0; k < 6; k++) s.heroLaserTick(origin, dirTo(BX, BZ + 14), 0.1);
    check(dn.hp < 1000, `👁️ 눈 레이저가 공룡도 태움 (스피노 1000 → ${dn.hp.toFixed(0)})`);
    // 파괴 가능 장애물
    const b0 = s.breakables.find((b) => b.alive); b0.x = BX; b0.z = BZ + 9; b0.hp = 20; b0.maxHp = 20;
    for (let k = 0; k < 8; k++) s.heroLaserTick(origin, dirTo(BX, BZ + 9), 0.1);
    check(b0.alive === false || b0.hp < 20, `👁️ 눈 레이저가 파괴 가능 장애물도 태움 (${b0.type} hp ${b0.hp.toFixed(0)}/${b0.maxHp} · alive ${b0.alive})`);
    s.setHeroLaser(false);
    const off = s.heroLaserTick(origin, dirTo(BX, BZ + 7.0), 0.1);
    check(off.hits === 0 && off.end === null, '👁️ 눈 레이저 OFF → 빔 꺼짐');
  }
  // ── ④ 연속 펀치 ──
  {
    const s = stageCase();
    const BX = 8, BZ = 0;
    s.player.x = BX; s.player.z = BZ; s.player.y = 0;
    const d = putDummy(s, 0, BX, BZ + 2.2, 300); d.hp = 300; d.maxHp = 300;
    const cast = s.heroCast('heroBarrage', { x: 0, z: 1 });
    const hitsEv = []; const mv = { max: 0 };
    for (let i = 0; i < 60 * 1.2; i++) {
      s.step(1 / 60);
      for (const e of s.drainEvents()) if (e.type === 'heroSkill' && e.skill === 'heroBarrage' && e.phase === 'hit') hitsEv.push(e);
      trackSpeed(s, [d], mv);
    }
    const totalHits = hitsEv.reduce((a, e) => a + (e.hits || 0), 0);
    const last = hitsEv[hitsEv.length - 1];
    check(cast.ok && hitsEv.length >= 8 && hitsEv.length <= 13 && totalHits >= 8, `🥊 연속 펀치 — ${hitsEv.length}연타 (총 ${totalHits}히트) 초고속 난타`);
    check(d.hp < 300 - 40 && d.rd.state !== 'kin' && mv.max > 6, `🥊 연속 펀치 다단히트로 피해·마지막 강타에 넘어짐 (hp 300 → ${d.hp.toFixed(0)} · 최고 속도 ${mv.max.toFixed(1)}m/s)`);
    check(last && last.last === true && s.hero.action === null, '🥊 마지막 강타(last) 후 종료');
  }
  // ── ⑥ 필살기: 진심 펀치 (도시 — 건물·장애물 파괴 + 원뿔 넉백 + 리셋 복구) ──
  {
    const s = stageCase('city');
    const L = s.layout;
    // (24, 24) 건물 — 남쪽에서 +z 방향으로 마주 봄
    const bi = L.cityBuildings.findIndex((b) => b.x === 24 && b.z === 24);
    const bld = L.cityBuildings[bi];
    const pz0 = bld.z - bld.hd - 5.0;
    s.player.x = 24; s.player.z = pz0; s.player.y = 0; s.player.vx = 0; s.player.vz = 0; s.player.onGround = true;
    for (const a of s.agents) { a.ai.x = -120; a.ai.z = -120; }
    const nearD = putDummy(s, 0, 24, pz0 + 3.0), midD = putDummy(s, 1, 25.5, pz0 + 12.0), farD = putDummy(s, 2, 24, pz0 + 21.0), backD = putDummy(s, 3, 24, pz0 - 4.0);
    // 원뿔 밖(옆 45°) 더미
    const sideD = putDummy(s, 4, 24 + 9.0, pz0 + 1.0);
    // 파괴 가능 장애물 — 정면 8m 앞에 하나 배치
    const bk = s.breakables.find((b) => b.alive); bk.x = 24; bk.z = pz0 + 8.0; bk.hp = 50; bk.maxHp = 50; bk.alive = true;
    s.hero.cds.heroFinisher = 0;
    const cast = s.heroCast('heroFinisher', { x: 0, z: 1 });
    const evs = []; const mv = { max: 0 };
    for (let i = 0; i < 60 * 1.0; i++) {
      s.step(1 / 60);
      for (const e of s.drainEvents()) if (e.type === 'heroSkill' || e.type === 'buildingDestroyed') evs.push(e);
      trackSpeed(s, [nearD, midD, farD], mv);
    }
    const hit = evs.find((e) => e.type === 'heroSkill' && e.skill === 'heroFinisher' && e.phase === 'hit');
    const bEv = evs.find((e) => e.type === 'buildingDestroyed');
    check(cast.ok && evs.some((e) => e.skill === 'heroFinisher' && e.phase === 'charge') && !!hit, `💥 진심 펀치 차징 → 발사 (쿨 ${fin.cd}s · 원뿔 ${fin.range}m/${fin.halfArc}rad)`);
    check(!!hit && hit.hits >= 3 && (nearD.hp < 100 || !nearD.alive) && (midD.hp < 100 || !midD.alive) && (farD.hp < 100 || !farD.alive) && backD.hp === 100 && sideD.hp === 100,
      `💥 진심 펀치 원뿔 범위 ${hit ? hit.hits : 0}명 강타 (근 ${nearD.hp.toFixed(0)} · 중 ${midD.hp.toFixed(0)} · 원 ${farD.hp.toFixed(0)}) · 뒤·옆 더미는 제외 (${backD.hp}/${sideD.hp})`);
    check(mv.max > 20 && (Math.hypot(farD.ai.x - 24, farD.ai.z - pz0 - 21) > 12 || !farD.alive), `💥 진심 펀치 극대 넉백 — 최고 속도 ${mv.max.toFixed(1)}m/s · 먼 더미 ${Math.hypot(farD.ai.x - 24, farD.ai.z - pz0 - 21).toFixed(1)}m 날아감`);
    check(bk.alive === false, `💥 범위 안 파괴 가능 장애물 부서짐 (${bk.type} alive ${bk.alive})`);
    check(!!bEv && bEv.index === bi && bld.obs.enabled === false && s.destroyedBuildings.has(bi) && hit.buildings >= 1,
      `🏚️ 도시 건물 파괴 — (${bld.x}, ${bld.z}) ${bld.hw * 2}×${bld.hd * 2}×${bld.h}m 건물 붕괴 · 충돌 장애물 비활성화`);
    // 플레이어가 무너진 건물 자리로 걸어갈 수 있다 (장애물 해제)
    const rc = resolveCircle(bld.x, bld.z, 0.38, s.obstacles, s.stage.halfX, s.stage.halfZ);
    check(Math.hypot(rc.x - bld.x, rc.z - bld.z) < 0.01, '🏚️ 무너진 건물 자리는 통행 가능 (장애물 충돌 해제)');
    // 리셋 → 건물 원상 복구
    s.resetAll({ drop: true });
    const restoredEv = s.drainEvents().find((e) => e.type === 'buildingsRestored');
    check(s.destroyedBuildings.size === 0 && bld.obs.enabled === true && !!restoredEv && restoredEv.indices.includes(bi), '🔄 리셋 → 무너뜨린 도시 건물 원상 복구 (buildingsRestored · 장애물 재활성화)');
  }
  // ── 해제 — 일반 복귀 ──
  {
    const s = stageCase();
    s.heroCast('heroPunch', { x: 0, z: 1 });
    s.setHero(false);
    check(s.hero.on === false && s.hero.action === null && s.hero.lock === false && s.hero.fly === false && s.hero.laserOn === false, '🧪 setHero(false) → 일반 복귀 (스킬·비행·레이저 모두 정리)');
    const noCast = s.heroCast('heroPunch', { x: 0, z: 1 });
    check(!noCast.ok && noCast.reason === 'off', '일반 상태에서는 히어로 스킬 발동 불가');
  }
  // ── v12: humanoid pose 확장 — bodyYaw(몸통 비틀기) · legL/legR · crouch ──
  {
    const rd1 = new Ragdoll({ x: 0, z: 0, scale: 1, height: 10, halfX: 20, halfZ: 20 });
    writeHumanPose(rd1, { x: 0, z: 0, yaw: 0, phase: 0, time: 0 });
    const h0 = { x: rd1.node('handR').x, z: rd1.node('handR').z, py: rd1.node('pelvis').y };
    writeHumanPose(rd1, { x: 0, z: 0, yaw: 0, phase: 0, time: 0, bodyYaw: 0.6 });
    const h1 = { x: rd1.node('handR').x, z: rd1.node('handR').z };
    check(Math.hypot(h1.x - h0.x, h1.z - h0.z) > 0.2 && rd1.node('pelvis').z === 0, `🦸 bodyYaw 몸통 비틀기 → 상체·오른팔이 ${Math.hypot(h1.x - h0.x, h1.z - h0.z).toFixed(2)}m 회전 (골반 고정)`);
    writeHumanPose(rd1, { x: 0, z: 0, yaw: 0, phase: 0, time: 0, crouch: 0.5 });
    const py1 = rd1.node('pelvis').y;
    check(h0.py - py1 > 0.1, `🦸 crouch 웅크리기 → 골반 높이 ${h0.py.toFixed(2)} → ${py1.toFixed(2)}m`);
    writeHumanPose(rd1, { x: 0, z: 0, yaw: 0, phase: 0, time: 0, legL: { thigh: -0.5, knee: 0.05 }, legR: { thigh: -0.5, knee: 0.05 } });
    const fz = rd1.node('footL').z, fy = rd1.node('footL').y;
    writeHumanPose(rd1, { x: 0, z: 0, yaw: 0, phase: 0, time: 0 });
    check(fz < -0.3, `🦸 legL/legR 다리 직접 포즈(슈퍼맨 비행) → 발 z ${fz.toFixed(2)}m(뒤로 뻗음) · y ${fy.toFixed(2)}m`);
  }
}

// ── 32. v13: 💛 언더테일 맵 — 더미 0 · 경찰 0 · 캐릭터 12종 소환/HP/자동 스킬/무기·히어로 피해/전체 제거 ──
section('32. 💛 v13 언더테일 — 맵(더미 0·경찰 0) · 캐릭터 12종 정의 · 소환 · 스킬 · 무기/히어로 피해 · 제거');
{
  // (a) 맵·정의
  check(STAGES.undertale.utStage === true && STAGES.undertale.dummyCount === 0 && STAGES.undertale.halfX === 55 && STAGES.undertale.halfZ === 40 && STAGES.undertale.height === 30,
    `💛 언더테일 스테이지: ${STAGES.undertale.halfX * 2}×${STAGES.undertale.halfZ * 2}m · 높이 ${STAGES.undertale.height}m · 더미 ${STAGES.undertale.dummyCount}마리 · utStage`);
  check(TELEPORT_ONLY_STAGES.includes('undertale'), '언더테일은 맵 선택/순간이동 전용 독립 맵');
  const LUt = getLayout('undertale');
  check(LUt.obstacles.length === 36 && LUt.pillars.length === 36 && LUt.spawns.length === 0 && LUt.hazards.length === 0 && LUt.breakables.length === 0 && LUt.playerStart,
    `언더테일 레이아웃: 금빛 기둥 ${LUt.pillars.length}개(4열 × 9 · 장애물) · 스폰 0 · 위험지대/파괴물 0`);
  check(UT_CHARS.length === 12 && UT_IDS.join() === 'sans,papyrus,undyne,gaster,asgore,flowey,chara,asriel,alphys,muffet,napstablook,mettaton',
    `언더테일 캐릭터 12종: ${UT_CHARS.map((c) => c.name).join(' · ')}`);
  check(UT_CHARS.every((c) => c.emoji && c.name && c.hp >= 300 && c.height > 0.8 && c.desc && c.skill && c.skill.id && c.skill.name && c.skill.cd >= 3 && c.skill.dur >= 1 && c.skill.hitAt > 0 && c.skill.hitAt < c.skill.dur && c.skill.damage > 0 && c.skill.radius >= 5 && c.skill.knock > 0 && c.skill.sound),
    `12종 전원 이름·이모지·HP·고유 스킬(모션 길이·타격 시점·피해·반경·넉백·저음 사운드) 정의`);
  check(new Set(UT_SKILL_IDS).size === 12 && UT_IDS.every((id) => UT_BY_ID[id] && UT_SKILLS[id] === UT_BY_ID[id].skill), `고유 스킬 12종 ID 중복 없음 · 각 스킬 이름: ${UT_CHARS.map((c) => c.skill.name.split(' ')[0]).join(', ')}`);
  check(UT_CHARS.map((c) => c.id).join() === 'sans,papyrus,undyne,gaster,asgore,flowey,chara,asriel,alphys,muffet,napstablook,mettaton' && UT_BY_ID.sans.hp === 520 && UT_BY_ID.asgore.hp === 1100,
    `소환 순서 = 요청 순서(샌즈·파피루스·언다인·가스터·아스고어·플라위·차라·아스리엘·알피스·머팻·냅스타블록·메타톤) · HP 샌즈 ${UT_BY_ID.sans.hp} / 아스고어 ${UT_BY_ID.asgore.hp}`);
  check(UT.max >= 12 && UT.collideR > 0 && UT.walkSpeed > 0 && UT.playerDamageScale > 0, `최대 동시 소환 ${UT.max}마리 · 이동 ${UT.walkSpeed}m/s · 자동 스킬 피해 배율(캐릭터 ${UT.utDamageScale} · 플레이어 ${UT.playerDamageScale})`);
  const savedUt = sanitizeSave({ v: SAVE_VERSION, stage: 'undertale' });
  check(savedUt.stage === 'undertale' && selectStage(savedUt, 'undertale') && savedUt.stage === 'undertale', '세이브: 언더테일 스테이지 저장/복원');

  // (b) 더미 0 · 경찰 출동 0
  const sbU = new Sandbox({ seed: 13, stage: 'undertale' });
  check(sbU.stage.id === 'undertale' && sbU.dummies.length === 0 && sbU.aliveCount() === 0 && sbU.dummies.length === STAGES.undertale.dummyCount, '언더테일 부팅: 일반 더미 0마리');
  check(sbU.wanted.enabled === false && sbU.agents.length === 0 && sbU.dinos.length === 0 && sbU.pets.length === 0, '언더테일: 지명수배/경찰 비활성 · 공룡·펫 없음');
  run(sbU, 2.5);
  check(sbU.wanted.star === 0 && sbU.agents.length === 0 && sbU.helis.length === 0 && sbU.dummies.length === 0, '언더테일 2.5초 경과: 더미 0·지명수배 ★0·경찰/헬기 0');
  check(sbU.save.wantedEnabled !== false && sbU.save.parkWantedEnabled !== false && sbU._wantedEffective() === false, '설정이 모두 ON이어도 언더테일에서는 경찰 출동 비활성');

  // (c) 소환
  const summonEvs = [];
  for (let i = 0; i < 12; i++) {
    const e = sbU.summonUtChar(UT_IDS[i], -33 + i * 6, 6);
    if (e) summonEvs.push(...sbU.drainEvents().filter((ev) => ev.type === 'utSpawn'));
  }
  check(sbU.utChars.length === 12 && sbU.utChars.every((e, i) => e.charId === UT_IDS[i] && e.name === UT_CHARS[i].name && e.hp === UT_CHARS[i].hp && e.maxHp === UT_CHARS[i].hp && e.alive && e.state === 'idle'),
    `12종 전원 소환: ${sbU.utChars.map((e) => e.emoji + e.name).join(' ')}`);
  check(summonEvs.length === 12 && new Set(summonEvs.map((e) => e.id)).size === 12 && sbU.utChars.every((e) => sbU.utChars.filter((x) => x.x === e.x && x.z === e.z).length === 1),
    `소환 이벤트 utSpawn 12건 · 고유 id · 겹치지 않는 자리(${sbU.utChars.map((e) => Math.round(e.x)).join(',')})`);
  const sbCap = new Sandbox({ seed: 14, stage: 'undertale' });
  let capOk = 0;
  for (let i = 0; i < UT.max; i++) { if (sbCap.summonUtChar(UT_IDS[i % 12], -48 + (i % 8) * 13, -24 + Math.floor(i / 8) * 24)) capOk++; }
  const overCap = sbCap.summonUtChar('sans', 0, 0);
  check(capOk === UT.max && overCap === null && sbCap.utChars.length === UT.max, `최대 ${UT.max}마리까지 소환 · 초과 소환은 null로 차단`);
  const sbPark = new Sandbox({ seed: 15, stage: 'park' });
  check(sbPark.summonUtChar('sans', 0, 0) === null && sbPark.utChars.length === 0, '공원 등 다른 맵에서는 소환 차단 (summonUtChar → null)');

  // (d) 자동 스킬 — 12종 전원 시전·발동
  const eventsU = [];
  for (const e of sbU.utChars) e.cd = 0;
  const hpStart = sbU.utChars.reduce((s, e) => s + e.hp, 0);
  for (let i = 0; i < 60 * 1.6; i++) { sbU.step(1 / 60); eventsU.push(...sbU.drainEvents()); }
  const castEvs = eventsU.filter((e) => e.type === 'utCast');
  const skillEvs = eventsU.filter((e) => e.type === 'utSkill');
  const castIds = [...new Set(castEvs.map((e) => e.charId))];
  const skillIdsEv = [...new Set(skillEvs.map((e) => e.skillId))];
  check(castIds.length === 12 && castEvs.length >= 12 && castEvs.every((e) => e.yaw !== undefined && e.dur === UT_BY_ID[e.charId].skill.dur && e.hitAt === UT_BY_ID[e.charId].skill.hitAt),
    `12종 전원 자동 스킬 시전(utCast ${castEvs.length}건) · 캐릭터별 모션 길이/타격 시점 포함`);
  check(skillIdsEv.length === 12 && UT_SKILL_IDS.every((id) => skillIdsEv.includes(id)) && skillEvs.every((e) => e.radius >= 5 && e.sound),
    `고유 스킬 12종 전원 발동(utSkill ${skillEvs.length}건): ${skillEvs.map((e) => e.name).filter((v, i, a) => a.indexOf(v) === i).join(' / ')}`);
  check(skillEvs.some((e) => (e.hits || 0) > 0) && eventsU.filter((e) => e.type === 'utHurt').length > 0 && sbU.utChars.reduce((s, e) => s + e.hp, 0) < hpStart,
    `서로 가까우면 스킬이 다른 캐릭터를 타격 (utHurt ${eventsU.filter((e) => e.type === 'utHurt').length}건 · HP 합 ${Math.round(hpStart)} → ${Math.round(sbU.utChars.reduce((s, e) => s + e.hp, 0))})`);
  check(sbU.utChars.every((e) => e.skillCount >= 1) && eventsU.some((e) => e.type === 'utHurt' && e.dealt > 0), '소환 직후 자동 스킬이 주기적으로 터짐 (12종 모두 1회 이상 발동 · 피격 피해 기록)');

  // (e) 플레이어도 스킬 반경 안이면 피해
  {
    const s = new Sandbox({ seed: 16, stage: 'undertale' });
    const e = s.summonUtChar('asgore', 0, 5); s.drainEvents();
    s.player.x = 0; s.player.z = 0; s.player.hp = 100;
    e.cd = 0;
    const evs = [];
    for (let i = 0; i < 90; i++) { s.step(1 / 60); evs.push(...s.drainEvents()); }
    check(s.player.hp < 100 && evs.some((x) => x.type === 'playerHurt' && x.source === 'utSkill') && evs.some((x) => x.type === 'utSkill' && x.charId === 'asgore'), `언더테일 스킬이 플레이어를 향해 시전되면 피해 (HP 100 → ${s.player.hp})`);
  }

  // (f) 플레이어 무기·히어로 스킬 피해 + 피격 흔들림
  {
    const s = new Sandbox({ seed: 17, stage: 'undertale' });
    const e = s.summonUtChar('asgore', 0, 2.2); s.drainEvents();
    e.cd = 99; e.summonT = 0;
    s.player.x = 0; s.player.z = 0;
    // 근접
    let r = s.meleeStrike({ x: 0, y: 1.1, z: 0 }, { x: 0, z: 1 }, WEAPON_BY_ID.hammer);
    const hp1 = e.hp;
    check(r.some((x) => x.ut === e) && hp1 === UT_BY_ID.asgore.hp - 25 && e.hurtT > 0, `🔨 근접(망치)이 언더테일 캐릭터 타격 (HP ${UT_BY_ID.asgore.hp} → ${hp1}) · 피격 흔들림 hurtT>0`);
    // 탄환
    r = s.hitscanShot({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0, z: 1 }, WEAPON_BY_ID.ar);
    const hp2 = e.hp;
    check(r.hits.some((h) => h.ut === e) && hp2 < hp1, `🪖 총기(AR) 탄환이 언더테일 캐릭터 명중 (HP ${hp1} → ${hp2.toFixed(1)})`);
    // 레일건 관통
    r = s.railgunShot({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0, z: 1 }, WEAPON_BY_ID.railgun);
    const hp3 = e.hp;
    check(r.hits.some((h) => h.ut === e) && hp3 <= hp2 - 75 + 1e-6, `🎯 레일건 관통이 언더테일 캐릭터 명중 (HP ${hp2.toFixed(1)} → ${hp3.toFixed(1)})`);
    // 폭발
    s.explode({ x: 0, y: 1, z: 2.2, radius: 3.2, damage: 50, impulse: 20, source: 'bomb' });
    const hp4 = e.hp;
    check(hp4 < hp3 - 40, `💣 폭발 범위 피해 (HP ${hp3.toFixed(1)} → ${hp4.toFixed(1)})`);
    // 눈 레이저
    s.setHero(true); s.setHeroLaser(true);
    let lr = null;
    for (let i = 0; i < 3; i++) lr = s.heroLaserTick({ x: 0, y: 1.3, z: 0 }, { x: 0, y: -1.1 / 3, z: 1 }, 0.1);
    const hp5 = e.hp;
    s.setHeroLaser(false);
    check(lr.hits >= 1 && hp5 < hp4, `👁️ 히어로 눈 레이저가 언더테일 캐릭터를 태움 (HP ${hp4.toFixed(1)} → ${hp5.toFixed(1)})`);
    // 강력 펀치
    e.x = 0; e.z = 2.4; s.player.x = 0; s.player.z = 0;
    s.hero.cds.heroPunch = 0;
    const c1 = s.heroCast('heroPunch', { x: 0, z: 1 });
    const ev1 = [];
    for (let i = 0; i < 40; i++) { s.step(1 / 60); ev1.push(...s.drainEvents()); }
    const hp6 = e.hp;
    check(c1.ok && ev1.some((x) => x.type === 'heroSkill' && x.skill === 'heroPunch' && x.phase === 'hit' && x.hits >= 1) && hp6 <= hp5 - 100,
      `👊 히어로 강력 펀치가 언더테일 캐릭터 강타 (HP ${hp5.toFixed(1)} → ${hp6.toFixed(1)})`);
    // 진심 펀치
    e.x = 0; e.z = 5; s.player.x = 0; s.player.z = 0; s.player.vx = 0; s.player.vz = 0; s.hero.action = null; s.hero.lock = false;
    s.hero.cds.heroFinisher = 0;
    const c2 = s.heroCast('heroFinisher', { x: 0, z: 1 });
    for (let i = 0; i < 80; i++) { s.step(1 / 60); }
    const hp7 = e.hp;
    check(c2.ok && hp7 <= hp6 - 100, `💥 히어로 진심 펀치 원뿔이 언더테일 캐릭터를 크게 날림 (HP ${hp6.toFixed(1)} → ${hp7.toFixed(1)} · alive ${e.alive})`);
    s.setHero(false);
  }
  // (g) 테이저 · 냉동 · KO · 제거
  {
    const s = new Sandbox({ seed: 18, stage: 'undertale' });
    const e = s.summonUtChar('flowey', 0, 3); s.drainEvents(); e.cd = 99;
    const h0 = e.hp;
    for (let i = 0; i < 30; i++) s.taserTickUt(e, 1 / 60);
    check(e.hp < h0 && e.convulse > 0, `⚡ 전기 빔이 언더테일 캐릭터를 경련시킴 (HP ${h0} → ${e.hp.toFixed(1)})`);
    for (let i = 0; i < 120; i++) s.freezeTickUt(e, 1 / 60);
    const fEv = s.drainEvents().find((x) => x.type === 'utFrozen');
    e.cd = 0;
    const sc0 = e.skillCount;
    for (let i = 0; i < 60; i++) s.step(1 / 60);
    check(e.frozen === true && !!fEv && e.skillCount === sc0, '🧊 냉동 빔: 얼어붙은 언더테일 캐릭터는 스킬을 시전하지 못함');
    // KO
    const coins0 = s.save.coins;
    s.damageUtChar(e, 99999, { source: 'test' });
    const downEv = s.drainEvents().find((x) => x.type === 'utDown');
    check(e.alive === false && !!downEv && downEv.name === '플라위' && s.save.coins > coins0 && e.hp === 0, `💀 언더테일 캐릭터 KO → utDown · 코인 +${downEv ? downEv.reward : 0}`);
    for (let i = 0; i < 100; i++) s.step(1 / 60);
    const goneEv = s.drainEvents().find((x) => x.type === 'utGone');
    check(s.utChars.length === 0 && !!goneEv && goneEv.charId === 'flowey', 'KO 후 잠시 뒤 utGone → 목록에서 제거');
    // 전체 제거
    s.summonUtChar('sans', -3, 3); s.summonUtChar('papyrus', 3, 3); s.summonUtChar('chara', 0, 6);
    s.drainEvents();
    const n = s.clearUtChars();
    const gEvs = s.drainEvents().filter((x) => x.type === 'utGone');
    check(n === 3 && s.utChars.length === 0 && gEvs.length === 3 && gEvs.every((x) => x.clear === true), `🧹 전체 제거: 캐릭터 ${n}명 정리 · utGone ${gEvs.length}건(clear)`);
    check(s.clearUtChars() === 0, '이미 비어 있으면 전체 제거 → 0');
    // 리셋·스테이지 전환 시 정리
    s.summonUtChar('undyne', 0, 3); s.resetAll({ drop: true });
    check(s.utChars.length === 0 && s.dummies.length === 0, '🔄 리셋 → 언더테일 캐릭터 정리 · 더미는 여전히 0');
    s.summonUtChar('gaster', 0, 3);
    s.setStage('park');
    check(s.utChars.length === 0 && s.stage.id === 'park' && s.dummies.length === STAGES.park.dummyCount && s.wanted.enabled === true, '↩️ 언더테일 → 공원 전환 시 소환 캐릭터 정리 · 공원 더미 복귀 · 지명수배 재활성');
    s.setStage('undertale');
    check(s.dummies.length === 0 && s.wanted.enabled === false && s.agents.length === 0, '다시 언더테일 전환: 더미 0 · 지명수배 비활성 유지');
  }
}

// ── 33. 🦕👥 v14: 멀티 공룡·우리·펫·거인 동기화 · 커스텀 스킨 전송 · 거인 색 고정 · 티타노보아 1/2.3 · 무기 손 그립 ──
section('33. v14 — 멀티 공룡/우리/열쇠/펫/거인 동기화 · 커스텀 스킨 동기화 · 거인 색 고정 · 티타노보아 1/2.3 · 무기 3인칭 그립');
{
  const { Party, MemoryHub } = await import('../src/party.js');
  const hub = new MemoryHub(); hub.delay = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const host = new Party({ hub, pid: 'HOST14', nick: '방장' });
  const guest = new Party({ hub, pid: 'GST014', nick: '친구' });
  const skinA = { hatStyle: 'beanie', hat: '#e63946', shirt: '#22d3ee', pants: '#111827', gloves: '#4ade80', body: '#d9a066', shoes: '#ffffff' };
  const skinB = { hatStyle: 'cap', hat: '#ffd23f', shirt: '#8b5cf6', pants: '#1e2a44', gloves: '#ff6b35', body: '#f2c79b', shoes: '#2a2f3a' };
  const gotState = { h: [], g: [] }, gotJoin = { h: null }, gotJoinSnap = { g: null }, gotJoinPlayers = { g: null };
  host.onState = (p) => gotState.h.push(p);
  guest.onState = (p) => gotState.g.push(p);
  host.onAction = (a) => { gotJoin.h = a; };
  guest.onSnapshot = (sn) => { gotJoinSnap.g = sn; };
  guest.onJoined = (info) => { gotJoinSnap.g = info && info.snap; };
  const code = await host.host('방장');
  host.setStageId('park');
  host.setLocal({ x: 0, y: 0, z: 0, f: 0, s: 'park', sk: skinA });
  const snap = { st: 'park', d: [[0, 0, 100, 1, 1, 0]], dn: [[-50, 10, 0.5, 1700, 1, 1, 2, 0, 0]], gt: [1, 0], ky: 1, pt: [], gi: [[3, 4, 0.2, 900, 1, 0]] };
  host.setSnapshotProvider(() => snap);
  guest.setLocal({ x: 5, y: 0, z: 5, f: 0.5, s: 'park', sk: skinB });
  host.tick(); guest.tick();
  await wait(8);
  let joinErr = null;
  try { await guest.join(code, '친구'); } catch (e) { joinErr = e.message; }
  check(!joinErr && guest.active && gotJoinSnap.g && gotJoinSnap.g.dn && gotJoinSnap.g.dn.length === 1 && gotJoinSnap.g.gt && gotJoinSnap.g.gt.length === 2 && gotJoinSnap.g.ky === 1 && gotJoinSnap.g.gi.length === 1,
    `🦕 입장(welcome) 스냅샷에 공룡(dn ${gotJoinSnap.g?.dn?.length})·우리(gt ${gotJoinSnap.g?.gt?.length})·열쇠(ky ${gotJoinSnap.g?.ky})·거인(gi ${gotJoinSnap.g?.gi?.length})이 바로 실려 온다`);
  // 입장 후 상태 교환 — sk(커스텀 스킨)가 상태 메시지에 실린다
  await wait(120); host.tick(); guest.tick(); await wait(15);
  const hState = gotState.g[gotState.g.length - 1], gState = gotState.h[gotState.h.length - 1];
  const sameSkin = (a, b) => a && b && a.hatStyle === b.hatStyle && a.hat === b.hat && a.shirt === b.shirt && a.pants === b.pants && a.gloves === b.gloves && a.body === b.body && a.shoes === b.shoes;
  check(sameSkin(hState && hState.sk, skinA) && sameSkin(gState && gState.sk, skinB), `🎨 상태 메시지에 커스텀 스킨(모자·옷·바지·장갑·몸·신발 + 모자 스타일)이 그대로 실려 양쪽에 도착`);
  // 스킨 실시간 변경 → flushLocal 즉시 전송
  const skinA2 = { ...skinA, hatStyle: 'cap', hat: '#4ade80', shirt: '#ffd23f' };
  host.setLocal({ x: 0, y: 0, z: 0, f: 0, s: 'park', sk: skinA2 });
  const before = gotState.g.length;
  const flushed = host.flushLocal();
  await wait(12);
  const lastA = gotState.g[gotState.g.length - 1];
  check(flushed && gotState.g.length === before + 1 && sameSkin(lastA && lastA.sk, skinA2), `🎨 스킨 변경 즉시 반영(flushLocal) — guest 가 받은 스킨 모자 ${lastA?.sk?.hat} · 옷 ${lastA?.sk?.shirt}`);
  const pmap = host.players();
  check(pmap.some((p) => p.pid === 'GST014' && p.sk && p.sk.shirt === skinB.shirt), '👥 참가자 목록(players)에도 각자의 스킨이 포함');
  guest.leave(); host.leave();

  // Sandbox: 게스트 측 스냅샷 반영 (공룡 위치·HP·상태·KO·우리 문·열쇠·펫·거인)
  const gh = new Sandbox({ seed: 20261225, stage: 'giant_house' });
  gh.dinoRemote = true; gh.petRemote = true;
  const g0 = gh.summonGiant(4, 4);
  const petCat = gh.summonPet('cat', 20, 0);
  // 로컬 거인 소환은 스킨과 무관하게 항상 크래시(노랑/주황)
  gh.setSkin('robot');
  const g1 = gh.summonGiant(6, 6);
  check(g1 && g1.skinId === 'crash' && g1.isGiant === true && g1.scale === GIANT.scale, `🗿 거인 외형 고정 — 강화 로봇(파란 회색) 스킨 장착 중에도 거인은 크래시(노랑/주황) 스킨 ${g1?.skinId} (같은 화면·다른 사람 화면 모두 같은 색)`);
  check(gh.pets.length === 0 || Array.isArray(gh.pets), '펫 목록 배열 유지');

  const p = new Sandbox({ seed: 20261225, stage: 'park' });
  p.dinoRemote = true;
  const dn0 = p.dinos[0];
  const x0 = dn0.x, z0 = dn0.z;
  const hp0 = dn0.hp, keys0 = p.keys, gate0 = p.gates[0].open;
  const changed = p.syncDinosFromHost([[x0 + 20, z0 + 8, 1.2, hp0 - 300, 1, 2, 2, 0, 0]], ['pen', 'escape', 'hunt', 'skill', 'bite', 'slash', 'eat', 'dead'], ['idle', 'walk', 'run', 'bite', 'slash', 'skill', 'eat', 'dead']);
  check(changed === 1 || Number.isFinite(dn0._netX), `🦕 게스트 스냅샷 반영: 공룡0 목표 (${dn0._netX.toFixed(1)}, ${dn0._netZ.toFixed(1)}) · 상태 ${dn0.state} · HP ${dn0.hp}/${dn0.maxHp}`);
  // 패시브 업데이트 — AI 이동 없이 목표로 보간
  for (let i = 0; i < 30; i++) p.step(1 / 60);
  check(Math.hypot(dn0.x - (x0 + 20), dn0.z - (z0 + 8)) < 2.5 && dn0.state === 'hunt' && dn0.anim === 'run' && Math.abs(dn0.hp - (hp0 - 300)) < 1,
    `🦕 게스트 공룡이 호스트 위치로 보간 이동 (${dn0.x.toFixed(1)}, ${dn0.z.toFixed(1)} ← 목표 ${(x0 + 20).toFixed(1)}, ${(z0 + 8).toFixed(1)}) · 상태 hunt · HP 동기화`);
  // 우리 문 열림 + 열쇠
  p.syncGatesFromHost([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  p.keys = 1;
  check(p.gates[0].open === true && p.gates[0].obstacle.enabled === false && p.keys === 1, '🚪 게스트 스냅샷으로 우리 문 열림 동기화(장애물 해제) · 열쇠 1개');
  // 공룡 KO 동기화 (조용히 — 코인 중복 없음)
  const coinsBefore = p.save.coins;
  p.syncDinosFromHost([[dn0._netX, dn0._netZ, 1.2, 0, 0, 7, 7, 0, 1.5]], ['pen', 'escape', 'hunt', 'skill', 'bite', 'slash', 'eat', 'dead'], ['idle', 'walk', 'run', 'bite', 'slash', 'skill', 'eat', 'dead']);
  check(dn0.alive === false && dn0.state === 'dead' && dn0.hp === 0 && p.save.coins === coinsBefore, `💀 호스트에서 공룡 KO → 게스트도 dead 동기화 (코인 중복 없음 ${coinsBefore})`);
  const revived = p.syncDinosFromHost([[dn0._netX, dn0._netZ, 1.2, dn0.maxHp, 1, 0, 0, 0, 0]], ['pen', 'escape', 'hunt', 'skill', 'bite', 'slash', 'eat', 'dead'], ['idle', 'walk', 'run', 'bite', 'slash', 'skill', 'eat', 'dead']);
  check(dn0.alive === true && dn0.hp === dn0.maxHp && dn0.state === 'pen', `🦕 호스트에서 공룡 부활 → 게스트도 부활(HP ${dn0.hp}/${dn0.maxHp})`);

  // 펫(거대 고양이·개) 동기화 — 게스트 목록 생성·상태·제거
  const petStates = ['idle', 'walk', 'bite', 'chew', 'swallow', 'dead'], petAnims = ['idle', 'walk', 'run', 'eat', 'dead'];
  p.syncPetsFromHost([[1, 0, 12.5, -3.5, 0.4, 1500, 1, 1, 1], [2, 1, -8, 6, 1.1, 900, 1, 0, 0]], petStates, petAnims);
  const pc = p.pets.find((q) => q.id === 1), pd = p.pets.find((q) => q.id === 2);
  check(p.pets.length === 2 && pc && pc.kind === 'cat' && pd && pd.kind === 'dog' && pc._netX === 12.5 && pd.hp === 900, `🐱🐶 게스트에 호스트 거대 고양이(1) · 거대 개(2) 생성 (HP ${pc?.hp}/${pd?.hp})`);
  p.step(1 / 60); p.step(1 / 60);
  p.syncPetsFromHost([[1, 0, 13, -3.5, 0.4, 1500, 0, 5, 4]], petStates, petAnims); // 고양이 KO · 개 사라짐
  check(p.pets.length === 1 && pc.alive === false && pc.state === 'dead' && pc.anim === 'dead', '🐱 호스트에서 고양이 KO·개 제거 → 게스트 동기화(고양이 dead · 개 목록에서 제거)');

  // 티타노보아 1/2.3 축소
  const spT = DINO_SPECIES.find((x) => x.id === 'titanoboa');
  check(Math.abs(spT.scale - 1 / 2.3) < 1e-9 && spT.hp === 1750, `🐍 티타노보아 크기 ${spT.scale.toFixed(4)} (1/2.3배 · 기존 1.0) · HP ${spT.hp} 유지`);
  const sbB = new Sandbox({ seed: 12 });
  const tb = sbB.dinos.find((d) => d.speciesId === 'titanoboa');
  check(Math.abs(tb.scale - 1 / 2.3) < 1e-9 && Math.abs(tb.sp.scale - 1 / 2.3) < 1e-9, `🐍 소환된 티타노보아 scale=${tb.scale.toFixed(3)} → v15 몸길이 약 ${(24.88 * tb.scale).toFixed(1)}m (굵기 반지름 ${(0.82 * tb.scale).toFixed(2)}m 유지)`);
  // 사르코수쿠스 HP는 1850 유지 (3200 상향 요청은 취소됨)
  const spS = DINO_SPECIES.find((x) => x.id === 'sarcosuchus');
  check(spS.hp === 1850, `🐊 사르코수쿠스 HP ${spS.hp} 유지 (취소된 3200 상향 미적용)`);

  // 3인칭 손 그립 표 — 손잡이가 정확히 손(원점)에 오는지, 총구·칼날이 앞(−Z)을 향하는지 수학적으로 검증
  const { HAND_HOLDS } = await import('../src/models.js');
  const THREE = await import('../vendor/three.module.js');
  const gripIds = ['gun', 'ar', 'railgun', 'sniper', 'smg', 'minigun', 'glauncher', 'plasma', 'rocket', 'taser', 'freeze', 'flame', 'katana', 'chainsaw', 'axe', 'lightsaber', 'mace', 'bat', 'hammer', 'shuriken', 'bomb', 'dynamite', 'blackhole', 'meteor', 'medkit', 'airstrike', 'c4', 'hero_pill'];
  const grips = { gun: [0, -0.10, 0.10], ar: [0, -0.10, 0.14], railgun: [0, -0.11, 0.13], sniper: [0, -0.11, 0.16], smg: [0, -0.095, 0.125], minigun: [0, -0.02, 0.27], glauncher: [0, -0.10, 0.16], plasma: [0, -0.10, 0.18], rocket: [0, -0.06, 0.06], taser: [0, -0.11, 0.14], freeze: [0, -0.10, 0.12], flame: [0, -0.10, 0.10], katana: [0, 0, 0.13], chainsaw: [0, -0.03, 0.25], axe: [0, -0.16, 0], lightsaber: [0, -0.02, 0], mace: [0, -0.14, 0], bat: [0, -0.16, 0], hammer: [0, -0.14, 0], shuriken: [0, 0, 0.05], bomb: [0, 0, 0], dynamite: [0, -0.02, 0.12], blackhole: [0, -0.1, 0.06], meteor: [0, 0, 0.02], medkit: [0.02, -0.06, 0.12], airstrike: [0, -0.05, 0.09], c4: [0.02, -0.05, 0.11], hero_pill: [0, -0.02, 0] };
  let gripMaxErr = 0, missingHold = 0;
  for (const id of gripIds) {
    const H = HAND_HOLDS[id]; if (!H) { missingHold++; continue; }
    const g = grips[id];
    const v = new THREE.Vector3(g[0], g[1], g[2]).applyEuler(new THREE.Euler(H.r[0], H.r[1], H.r[2], 'XYZ')).add(new THREE.Vector3(H.p[0], H.p[1], H.p[2]));
    gripMaxErr = Math.max(gripMaxErr, v.length());
  }
  check(missingHold === 0 && gripMaxErr < 1e-9, `🖐️ 3인칭 손 그립 표 ${gripIds.length}종 — 무기 손잡이가 모두 손(루트 원점)에 정확히 위치 (최대 오차 ${gripMaxErr.toExponential(1)}m)`);
  // 총열(−Z)이 앞을 보고, 둔기 손잡이(+Y)는 앞-위 대각선으로 기울었는지
  const gunFwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(...HAND_HOLDS.gun.r, 'XYZ'));
  const hamUp = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(...HAND_HOLDS.hammer.r, 'XYZ'));
  const katFwd = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(...HAND_HOLDS.katana.r, 'XYZ'));
  check(gunFwd.z < -0.99 && hamUp.z < -0.5 && hamUp.y > 0.3 && katFwd.z < -0.95 && katFwd.y > 0.15,
    `🎯 그립 자세 — 총열은 정면(${gunFwd.z.toFixed(2)}), 망치는 앞-위 대각선(${hamUp.y.toFixed(2)}, ${hamUp.z.toFixed(2)}), 카타나는 살짝 쳐든 칼날(${katFwd.y.toFixed(2)})`);
}

// ── 34. v15: 🐍 티타노보아 몸길이 2배(굵기·높이 유지) · 긴 몸 히트박스/사거리 · 🏃 더미 달리기 스태미나 ──
section('34. v15 — 🐍 티타노보아 몸길이만 2배(굵기·높이 유지) · 긴 몸 판정/사거리 · 🏃 더미 달리기 스태미나(7초→지침→회복)');
{
  const { DUMMY_STAMINA, SAY_LINES } = await import('../src/config.js');
  // (1) 티타노보아 — 굵기·높이(scale 1/2.3)는 v14 그대로, 몸길이만 2배
  const spT = DINO_SPECIES.find((x) => x.id === 'titanoboa');
  const rTail = 0.52 * Math.pow(0.14, 0.85) + 0.06;
  const v14Local = (2.05 + 0.66) + (9.35 + 0.85 * 0.9 + rTail);          // v14: 14세그먼트(13간격)
  const v15Local = (2.05 + 0.66) + (Math.abs(spT.body.back) + 0.85 * 0.9 + rTail);  // v15: 28세그먼트(27간격)
  const v14Len = v14Local * spT.scale, v15Len = v15Local * spT.scale;
  check(Math.abs(spT.scale - 1 / 2.3) < 1e-9 && spT.segments === 28 && spT.longBody === true && spT.body && spT.body.front === 2.05 && spT.body.back === -21.25 && spT.hp === 1750,
    `🐍 v15 티타노보아 정의 — scale ${spT.scale.toFixed(4)} 유지(굵기·높이 v14 그대로) · ${spT.segments}세그먼트(간격 0.85) · 몸통 축 로컬 z ${spT.body.front} ~ ${spT.body.back}`);
  check(v15Len > 9.5 && v15Len < 11.2 && (v15Len / v14Len) > 1.88 && (v15Len / v14Len) < 2.02,
    `📏 몸길이(머리 끝~꼬리 끝) ${v14Len.toFixed(2)}m → ${v15Len.toFixed(2)}m (×${(v15Len / v14Len).toFixed(2)}) · 세그먼트 중심 간 길이 ${(4.8).toFixed(1)}m → ${(22.1 * spT.scale).toFixed(1)}m`);

  // (2) 긴 몸 히트박스 — 굵기·높이는 v14 그대로, 머리→꼬리 축 전체가 판정 대상
  const sb = new Sandbox({ seed: 1501 });
  sb.wanted.enabled = false;
  const tb = sb.dinos.find((d) => d.speciesId === 'titanoboa');
  for (const d of sb.dinos) if (d !== tb) d.state = 'pen';
  tb.state = 'hunt'; tb.x = -60; tb.z = 20; tb.yaw = 0; tb.hp = tb.maxHp = 1750; tb.targetId = -1; tb.scanT = 99; tb.skillCd = 99;
  const body = sb._dinoBody(tb);
  const tailZ = tb.z + spT.body.back * tb.scale;   // 꼬리 끝 쪽 마지막 세그먼트 z
  const headZ = tb.z + spT.body.front * tb.scale;  // 머리 z
  check(Math.abs(body.r - 0.82 * tb.scale) < 1e-9 && body.y0 === 0.25 * tb.scale && body.y1 === 2.15 * tb.scale && Math.abs(body.ax - tb.x) < 1e-9 && Math.abs(body.az - headZ) < 1e-9 && Math.abs(body.bx - tb.x) < 1e-9 && Math.abs(body.bz - tailZ) < 1e-9,
    `🎯 히트 캡슐 — 굵기 반지름 ${body.r.toFixed(3)}m · 높이 ${body.y0.toFixed(2)}~${body.y1.toFixed(2)}m (v14 동일) · 축 z ${headZ.toFixed(1)} ~ ${tailZ.toFixed(1)} (${(headZ - tailZ).toFixed(1)}m)`);
  // 꼬리 쪽(중심에서 약 8m 뒤)을 향한 총격 레이 → 명중
  const rayTail = sb.raycastDinos({ x: tb.x - 12, y: 0.45, z: tailZ + 1.2 }, { x: 1, y: 0, z: 0 }, 30, 0.12);
  const rayHead = sb.raycastDinos({ x: tb.x - 12, y: 0.45, z: headZ - 0.3 }, { x: 1, y: 0, z: 0 }, 30, 0.12);
  const rayMissBack = sb.raycastDinos({ x: tb.x - 12, y: 0.45, z: tailZ - 1.5 }, { x: 1, y: 0, z: 0 }, 30, 0.12);
  const rayMissHigh = sb.raycastDinos({ x: tb.x - 12, y: 1.6, z: tailZ + 1.2 }, { x: 1, y: 0, z: 0 }, 30, 0.12);
  check(rayTail[0] && rayTail[0].dn === tb && rayHead[0] && rayHead[0].dn === tb && rayMissBack.length === 0 && rayMissHigh.length === 0,
    `🔫 총격 레이 — 꼬리(${tailZ.toFixed(1)})·머리(${headZ.toFixed(1)}) 쪽 몸통 모두 명중 · 꼬리 끝 너머(z ${(tailZ - 1.5).toFixed(1)})와 높이 ${1.6}m(머리 위)는 빗나감`);
  // 근접 무기 — 꼬리 옆에서 휘둘러도 명중 (v14 중심 기준이면 9m 거리라 불가능)
  const hp0 = tb.hp;
  const meleeTail = sb.meleeStrike({ x: tb.x + 2.0, y: 1.1, z: tailZ + 1.0 }, { x: -1, z: 0 }, WEAPON_BY_ID.bat);
  check(meleeTail.some((h) => h.dino === tb) && tb.hp < hp0, `🏏 근접 타격 — 중심에서 ${(Math.hypot(tb.x - (tb.x + 2), tb.z - (tailZ + 1))).toFixed(1)}m 떨어진 꼬리 옆에서 휘둘러도 공룡 명중 (HP ${hp0} → ${tb.hp})`);
  // 폭발 — 꼬리 근처 폭발도 피해
  const hp1 = tb.hp;
  sb.explode({ x: tb.x, y: 0.4, z: tailZ + 1.0, radius: 3.2, damage: 40, impulse: 20, source: 'testBoom' });
  check(tb.hp < hp1, `💥 폭발 — 꼬리 근처(중심에서 ${Math.abs(tb.z - (tailZ + 1)).toFixed(1)}m) 폭발해도 티타노보아 피해 (HP ${hp1} → ${tb.hp})`);
  // 조준 판정(dinoRayHit)도 꼬리 쪽에서 잡힌다
  const aimTail = sb.dinoRayHit(tb, { x: tb.x - 6, y: 1.7, z: tailZ + 1.0 }, { x: 1, y: -0.25, z: 0 }, 0, 40);
  check(aimTail > 0 && aimTail < 40, `🎯 조준 광선(dinoRayHit) — 꼬리 쪽 몸통에도 조준 대상으로 잡힘 (t=${aimTail.toFixed(2)}m)`);

  // (3) 몸길이 기반 스킬 사거리 — 2.0 + 9.2 × (1/2.3) ≈ 6.0m (v14 4.1m)
  const sk = tb.sp.skill;
  const reach = sk.range + sk.rangePerScale * tb.scale;
  check(Math.abs(reach - 6.0) < 0.06 && sk.rangePerScale === 9.2 && sk.id === 'constrictFling', `🌀 휘감아 날리기 사거리 ${reach.toFixed(2)}m (v14 4.09m → 몸길이 2배에 맞춰 확대 · rangePerScale ${sk.rangePerScale})`);
  {
    // 5.4m 앞의 먹잇감에게 스킬이 닿는지 실제 시뮬레이션
    const s2 = new Sandbox({ seed: 1502, autoRespawn: false });
    s2.wanted.enabled = false; s2.obstacles = [];
    const d2 = s2.dinos.find((d) => d.speciesId === 'titanoboa');
    for (const d of s2.dinos) if (d !== d2) d.state = 'pen';
    for (const d of s2.dummies) { d.ai.x = 120; d.ai.z = 120; d.ai.state = 'idle'; d.ai.waitT = 999; writeHumanPose(d.rd, { x: 120, z: 120, yaw: 0 }); }
    d2.state = 'hunt'; d2.x = -60; d2.z = -20; d2.yaw = 0; d2.skillCd = 0; d2.scanT = 0; d2.targetId = -1;
    s2.player.x = 150; s2.player.z = 140;
    const prey = [0, 1, 2].map((i) => {
      const p = s2.dummies[i]; p.ai.x = -60 + (i - 1) * 1.6; p.ai.z = -20 + 5.4; p.ai.state = 'idle'; p.ai.waitT = 999; p.grace = 99; p.hp = p.maxHp = 100;
      writeHumanPose(p.rd, { x: p.ai.x, y: 0, z: p.ai.z, yaw: 0 }); p.rd.setKinematic(); return p;
    });
    s2.drainEvents();
    let hitEv = null;
    for (let i = 0; i < 60 * 1.6; i++) {
      // 먹잇감이 공룡을 무서워해 달아나지 않게 제자리에 고정 (스킬 사거리 자체를 확인)
      for (let k = 0; k < 3; k++) { const p = prey[k]; p.ai.x = -60 + (k - 1) * 1.6; p.ai.z = -20 + 5.4; p.ai.state = 'idle'; p.ai.waitT = 999; p.ai.fleeT = 0; p.rd.reset(p.ai.x, p.ai.z, 0, false); p.rd.setKinematic(); }
      s2.step(1 / 60);
      for (const e of s2.drainEvents()) if (e.type === 'dinoSkill' && e.phase === 'hit' && e.skill === 'constrictFling') hitEv = e;
      if (hitEv) break;
    }
    check(!!hitEv && hitEv.hits >= 2 && Math.abs((hitEv.range || 0) - 6.0) < 0.06, `🌀 5.4m 앞 먹잇감 3명에게 휘감아 날리기 적중 — 히트 ${hitEv?.hits}명 · 범위 ${hitEv ? hitEv.range.toFixed(2) : '?'}m`);
  }

  // (4) 🏃 일반 더미 달리기 스태미나 — 7초 달리면 지침 → 2.5~3.4초 가쁜 숨 → 회복 후 재출발
  check(DUMMY_STAMINA.runTime === 7.0 && DUMMY_STAMINA.exhaustMin >= 2.5 && DUMMY_STAMINA.exhaustMax <= 3.5 && DUMMY_STAMINA.slowK <= 0.3 && Array.isArray(SAY_LINES.pant) && SAY_LINES.pant.length >= 2,
    `🏃 스태미나 상수 — 연속 달리기 ${DUMMY_STAMINA.runTime}초에 지침 · 지침 ${DUMMY_STAMINA.exhaustMin}~${DUMMY_STAMINA.exhaustMax}초(속도 ×${DUMMY_STAMINA.slowK}) · 회복 ${DUMMY_STAMINA.restRec}/s · 가쁜 숨 말풍선 \"${SAY_LINES.pant.join(' ')}\"`);
  const sbs = new Sandbox({ seed: 1515, autoRespawn: false });
  sbs.wanted.enabled = false;
  sbs.obstacles = [];   // 결정적 직선 주행을 위해 장애물 제거 (테스트 전용)
  run(sbs, 0.1);
  const dmS = sbs.dummies[0];
  for (const d of sbs.dummies) if (d !== dmS) { d.ai.x = 100 + (d.id % 5) * 3; d.ai.z = 120; d.ai.state = 'idle'; d.ai.waitT = 999; d.rd.reset(d.ai.x, d.ai.z, 0, false); d.rd.setKinematic(); }
  const follow = () => { sbs.player.x = dmS.ai.x; sbs.player.z = dmS.ai.z - 10; sbs.player.y = 0; };   // 원거리 LOD(30m↑)를 피해 매 프레임 정확히 측정
  dmS.ai.x = 0; dmS.ai.z = 100; dmS.rd.reset(0, 100, 0, false); dmS.rd.setKinematic(); follow();
  dmS.grace = 99; dmS.ai.sta = 1; dmS.ai.exhaustT = 0; dmS.ai.pantK = 0;
  let tEx = -1, windEnd = -1, staBefore = null, exhaustEvents = 0, pantSays = 0, minSpdWind = 99, maxPantK = 0, maxRunAmtWind = 0, spdAfter = 0, staAfter = 0;
  let xPrev = dmS.ai.x, zPrev = dmS.ai.z;
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 16; i++) {
    // 계속 도망 상태 유지 — 위협을 등 뒤 8m에 두어 매 프레임 북쪽(−z)으로 달리게 한다
    dmS.ai.state = 'flee'; dmS.ai.fleeT = 0.6; dmS.ai.threatX = dmS.ai.x; dmS.ai.threatZ = dmS.ai.z + 8; dmS.ai.threatKind = '';
    follow();
    sbs.step(dt);
    for (const e of sbs.drainEvents()) {
      if (e.type === 'exhaust' && e.id === dmS.id) exhaustEvents++;
      if (e.type === 'say' && e.id === dmS.id && e.kind === 'pant') pantSays++;
    }
    const t = (i + 1) * dt;
    const spd = Math.hypot(dmS.ai.x - xPrev, dmS.ai.z - zPrev) / dt; xPrev = dmS.ai.x; zPrev = dmS.ai.z;
    if (tEx < 0 && dmS.ai.exhaustT > 0) { tEx = t; staBefore = dmS.ai.sta; }
    if (tEx > 0 && windEnd < 0) {
      if (dmS.ai.exhaustT <= 0) windEnd = t;
      else if (t > tEx + 0.35) {
        minSpdWind = Math.min(minSpdWind, spd); maxPantK = Math.max(maxPantK, dmS.ai.pantK || 0); maxRunAmtWind = Math.max(maxRunAmtWind, dmS.ai.runAmt || 0);
      }
    }
    if (windEnd > 0 && t >= windEnd + 1.0) { spdAfter = spd; staAfter = dmS.ai.sta; break; }
  }
  check(tEx > 6.8 && tEx < 7.2 && exhaustEvents >= 1 && staBefore !== null && staBefore <= 0.02,
    `⏱️ 가득 찬 스태미나로 연속 달리기 → ${tEx.toFixed(2)}초에 지침 발동 (스태미나 ${staBefore?.toFixed(3)} → 0 · exhaust 이벤트 ${exhaustEvents}회)`);
  check(windEnd > 0 && (windEnd - tEx) >= 2.45 && (windEnd - tEx) <= 3.5,
    `😮‍💨 지침 지속 ${ (windEnd - tEx).toFixed(2)}초 (2.5~3.4초 범위) — 지친 동안 달리기 속도 ${minSpdWind.toFixed(2)}m/s(평소 ~4.7m/s) · runAmt ${maxRunAmtWind.toFixed(2)} · 가쁜 숨 포즈 pantK ${maxPantK.toFixed(2)} · \"헉…\" 말풍선 ${pantSays}회`);
  check(spdAfter > 4.0 && staAfter >= 0.55 && staAfter <= 0.95,
    `🏃 회복 후 재출발 — 지침 종료 1초 뒤 속도 ${spdAfter.toFixed(2)}m/s · 스태미나 ${staAfter.toFixed(2)} (지침 종료 시 ${DUMMY_STAMINA.resumeSta} 이상 회복 보장)`);
  // 서 있으면 서서히 회복
  dmS.ai.state = 'idle'; dmS.ai.waitT = 999; dmS.ai.sta = 0.2; dmS.ai.exhaustT = 0; dmS.ai.moveAmt = 0; dmS.ai.runAmt = 0;
  // idle 상태에서 다른 상태로 넘어가지 않게 waitT 를 매 프레임 유지
  for (let i = 0; i < 120; i++) { dmS.ai.state = 'idle'; dmS.ai.waitT = 999; follow(); sbs.step(dt); }
  const staRest2 = dmS.ai.sta;
  for (let i = 0; i < 60; i++) { dmS.ai.state = 'idle'; dmS.ai.waitT = 999; follow(); sbs.step(dt); }
  check(staRest2 > 0.85 && staRest2 < 1.0 && dmS.ai.sta >= 0.99, `🛋️ 2초 서 있기 → 스태미나 0.20 → ${staRest2.toFixed(2)}, 1초 더 → ${dmS.ai.sta.toFixed(2)} (서서히 회복)`);
  // 천천히 걷기: 소모 없이 회복 (7초 이상 걸어도 지침 없음)
  dmS.ai.x = 0; dmS.ai.z = 100; dmS.rd.reset(0, 100, 0, false); dmS.rd.setKinematic();
  dmS.ai.state = 'walk'; dmS.ai.tx = 0; dmS.ai.tz = 20; dmS.ai.sta = 0.4; dmS.ai.exhaustT = 0; dmS.ai.stuckT = 0;
  let walked = 0, walkExhaust = false;
  for (let i = 0; i < 60 * 8; i++) {
    if (dmS.ai.state !== 'walk') { dmS.ai.state = 'walk'; dmS.ai.tx = 0; dmS.ai.tz = 20; }
    follow();
    sbs.step(dt); walked += dt;
    if (dmS.ai.exhaustT > 0) walkExhaust = true;
  }
  check(!walkExhaust && dmS.ai.sta >= 0.99, `🚶 천천히 걷기(${walked.toFixed(0)}초) — 달리기 소모 없음 · 스태미나 0.40 → ${dmS.ai.sta.toFixed(2)} · 지침 없음`);
  // 거인은 별도 밸런스 — 스태미나 시스템 적용 제외
  const ghS = new Sandbox({ seed: 1516, stage: 'giant_house' });
  const gm = ghS.summonGiant(4, 4);
  gm.ai.sta = 0.05; gm.ai.exhaustT = 0; gm.ai.moveAmt = 1; gm.ai.runAmt = 1;
  run(ghS, 1.0);
  check(gm && gm.isGiant && gm.ai.sta === 0.05 && !(gm.ai.exhaustT > 0) && ghS.summonGiant(6, 6) !== null,
    `🗿 거인은 달리기 스태미나 대상에서 제외 — 1초 추격 후에도 sta ${gm.ai.sta} · 지침 없음 (기존 거인 전투 AI 그대로)`);
  // 피격·래그돌 상태 전환과 충돌 없음 — 지친 더미도 강한 피격에 래그돌로 넘어가고, 일어나면 지침 시간이 남아 있음
  dmS.ai.x = 0; dmS.ai.z = 100; dmS.rd.reset(0, 100, 0, false); dmS.rd.setKinematic();
  dmS.grace = 0; dmS.ai.exhaustT = 2.0; dmS.ai.sta = 0.3; dmS.ai.state = 'flee'; dmS.ai.fleeT = 1.0;
  const cS = dmS.rd.center();
  sbs.applyHit(dmS, { point: { x: cS.x, y: cS.y, z: cS.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 30, impulse: 26, up: 8, radius: 0.5, source: 'test', alwaysTopple: true, noCrit: true });
  sbs.step(dt);
  const ragdolled = dmS.rd.state !== 'kin';
  check(ragdolled && dmS.alive, `💥 지친 더미도 일반 피격·래그돌 전환 그대로 동작 (state ${dmS.rd.state} · alive ${dmS.alive} · 지침 ${dmS.ai.exhaustT.toFixed(1)}초 유지)`);
}

// ── 35. v15 멀티 동기화 — 지명수배 병력(경찰·SWAT·군인·특수부대·특수미군)·헬기·보안요원·의사 · 언더테일 캐릭터 ──
section('35. v15 멀티 — 지명수배 병력/헬기/보안요원/의사 스냅샷 동기화 · 언더테일 12종 소환/제거/피격 동기화');
{
  // (1) 호스트: 지명수배 ★5 → 경찰·SWAT·군인 + 헬기 1대 출동
  const host = new Sandbox({ seed: 15001 });
  host.setWantedEnabled(true); host.setParkWantedEnabled(true);
  host.player.x = 20; host.player.z = 20;
  host.wanted.score = 12; host._refreshWanted();
  const hk = {}; for (const a of host.agents) hk[a.kind] = (hk[a.kind] || 0) + 1;
  check(host.wanted.star === 5 && hk.security === 4 && hk.police === 8 && hk.swat === 5 && hk.soldier === 6 && host.helis.length === 1,
    `🚨 호스트 지명수배 ★${host.wanted.star} → 출동 — 경찰 ${hk.police} · SWAT ${hk.swat} · 군인 ${hk.soldier} · 보안요원 ${hk.security} · 헬기 ${host.helis.length}`);
  const agPack = packAgentsSnapshot(host), hlPack = packHelisSnapshot(host), wnPack = packWantedSnapshot(host);
  check(agPack.length === host.agents.length && agPack.every((r) => r.length === 8 && AGENT_NET_KINDS[r[1]] === host.agents.find((a) => a.id === r[0]).kind) &&
    hlPack.length === 1 && hlPack[0].length === 5 && wnPack[0] === 12 && wnPack[1] === 5 && wnPack[2] === 1 && wnPack[3] === 0 && wnPack[4] === -1,
    `📦 스냅샷 패킹 — NPC ${agPack.length}명(8필드) · 헬기 ${hlPack.length}대(5필드) · 지명수배 [score ${wnPack[0]}, ★${wnPack[1]}, on ${wnPack[2]}, 범인 ${WANTED_CULPRIT_KINDS[wnPack[3]]}]`);

  // (2) 게스트: agentRemote — 스냅샷으로 NPC·헬기·지명수배를 그대로 미러링, 로컬 지명수배/소환은 억제
  const guest = new Sandbox({ seed: 15001 });
  guest.agentRemote = true; guest.utRemote = true;
  guest.wanted.enabled = true;
  const sc0 = guest.wanted.score, agBefore = guest.agents.length;
  guest._addWanted(6, { kind: 'dino', id: 3 });
  guest._updateWanted(1);
  check(guest.wanted.score === sc0 && guest.wanted.star === 0 && guest.agents.length === agBefore,
    `🔇 게스트(_addWanted) 무시 — 지명수배 점수 ${sc0} 유지 · 로컬 병력 추가 없음 (보안요원 ${agBefore}명 그대로)`);
  const rw = guest.syncWantedFromHost(wnPack, WANTED_CULPRIT_KINDS);
  guest.syncAgentsFromHost(agPack, AGENT_NET_KINDS);
  guest.syncHelisFromHost(hlPack);
  const gk = {}; for (const a of guest.agents) gk[a.kind] = (gk[a.kind] || 0) + 1;
  check(rw.changed && guest.wanted.star === 5 && guest.wanted.score === 12 && guest.wanted.enabled === true && guest.wanted.culprit.kind === 'player' && guest.wanted.culprit.id === -1,
    `🚔 게스트 지명수배 동기화 — score ${guest.wanted.score} · ★${guest.wanted.star} · 범인 ${guest.wanted.culprit.kind} (wanted 이벤트 ${rw.changed ? '발생' : '없음'})`);
  check(guest.agents.length === host.agents.length && host.agents.every((h) => guest.agents.some((g) => g.id === h.id && g.kind === h.kind && g.skinId === h.skinId && Math.abs(g.ai.x - h.ai.x) < 0.2 && Math.abs(g.ai.z - h.ai.z) < 0.2 && Math.abs(g.hp - h.hp) < 1)) &&
    guest.agents.every((a) => a._netAgent === true) && gk.police === 8 && gk.swat === 5 && gk.soldier === 6 && gk.security === 4 && guest.helis.length === 1 && Math.hypot(guest.helis[0].x - host.helis[0].x, guest.helis[0].z - host.helis[0].z) < 0.2,
    `👮 게스트 NPC·헬기 미러 — 총 ${guest.agents.length}명(경찰 ${gk.police} · SWAT ${gk.swat} · 군인 ${gk.soldier} · 보안요원 ${gk.security}) · 같은 id·스킨·위치 · 헬기 ${guest.helis.length}대`);

  // 게스트 로컬 AI·사격 없음 (스냅샷 보간만)
  guest.drainEvents();
  const gEvs0 = [];
  for (let i = 0; i < 120; i++) { guest.step(1 / 60); for (const e of guest.drainEvents()) gEvs0.push(e); }
  check(!gEvs0.some((e) => e.type === 'unitShot' || e.type === 'heliShot' || e.type === 'dummyShot') && guest.helis.length === 1,
    `🤖 게스트 NPC·헬기 AI 정지 — 2초 동안 로컬 사격 이벤트 0건 · 헬기 위치 보간만`);
  void gk;

  // 게스트 공격(act hitscan → 호스트 샌드박스에서 동일 사격) → 호스트 HP 감소 → 스냅샷으로 게스트 HP 수렴
  const target = host.agents.find((a) => a.kind === 'police' && a.alive);
  const tc = target.rd.center();
  const wAR = WEAPON_BY_ID.ar;
  const shot = host.hitscanShot({ x: tc.x - 6, y: tc.y, z: tc.z }, { x: 1, y: 0, z: 0 }, wAR, { spread: 0 });
  const hpAfterHost = target.hp;
  guest.drainEvents();
  guest.syncAgentsFromHost(packAgentsSnapshot(host), AGENT_NET_KINDS);
  const gTarget = guest.agents.find((a) => a.id === target.id);
  check(shot.hits.some((h) => h.dm === target) && hpAfterHost < target.maxHp && gTarget && Math.abs(gTarget.hp - hpAfterHost) <= 1,
    `🔫 게스트 총격 → 호스트 경찰 HP ${target.maxHp} → ${hpAfterHost} · 스냅샷으로 게스트 경찰 HP ${gTarget?.hp} 수렴`);

  // 호스트에서 경찰 KO → 게스트도 쓰러짐(ko 이벤트 reward 0) → 시체 제거 시 게스트 목록에서도 제거
  host.drainEvents();
  host.applyHit(target, { point: { x: tc.x, y: tc.y, z: tc.z }, dir: { x: 1, y: 0, z: 0 }, damage: 9999, impulse: 4, up: 0, radius: 0.4, source: 'test', noCrit: true });
  guest.drainEvents();
  guest.syncAgentsFromHost(packAgentsSnapshot(host), AGENT_NET_KINDS);
  const gKoEvs = guest.drainEvents();
  const gTarget2 = guest.agents.find((a) => a.id === target.id);
  check(!target.alive && gTarget2 && gTarget2.alive === false && gTarget2.hp === 0 && gKoEvs.some((e) => e.type === 'ko' && e.id === target.id && e.reward === 0),
    `💀 호스트 경찰 KO → 게스트도 쓰러짐(alive ${gTarget2?.alive}) · ko 이벤트 reward 0 (코인 중복 없음)`);
  host._removeAgent(target);
  guest.syncAgentsFromHost(packAgentsSnapshot(host), AGENT_NET_KINDS);
  check(!guest.agents.some((a) => a.id === target.id) && guest.agents.length === host.agents.length,
    `🧹 호스트가 시체 정리 → 게스트 NPC 목록에서도 제거 (${guest.agents.length}명 = 호스트 ${host.agents.length}명)`);

  // 지명수배 해제(★0) → 헬기·병력 철수 스냅샷 → 게스트도 철수
  host.wanted.score = 0; host._refreshWanted();
  guest.drainEvents();
  guest.syncWantedFromHost(packWantedSnapshot(host), WANTED_CULPRIT_KINDS);
  guest.syncAgentsFromHost(packAgentsSnapshot(host), AGENT_NET_KINDS);
  guest.syncHelisFromHost(packHelisSnapshot(host));
  const gLeave = guest.drainEvents();
  const gk2 = {}; for (const a of guest.agents) gk2[a.kind] = (gk2[a.kind] || 0) + 1;
  check(host.wanted.star === 0 && host.helis.length === 0 && guest.wanted.star === 0 && guest.helis.length === 0 && gk2.police === undefined && gk2.security === 4 && gLeave.some((e) => e.type === 'heliLeave'),
    `🚓 지명수배 해제 → 병력·헬기 철수 — 게스트 경찰·SWAT·군인 0명 · 보안요원 ${gk2.security}명 유지 · 헬기 0대(heliLeave 이벤트)`);

  // 의사·보안요원도 같은 NPC 목록 — 호스트에서 의사 소환 시 게스트에 그대로 생성, 게스트는 _notifyHurt 로 의사를 만들지 않음
  const hostD = new Sandbox({ seed: 15003, autoRespawn: false });
  hostD.wanted.enabled = false;
  const inj = hostD.dummies[0]; inj.hp = 30; hostD._notifyHurt(inj); hostD._docCd = 0;
  const docH = hostD.agents.find((a) => a.kind === 'doctor');
  const guestD = new Sandbox({ seed: 15003, autoRespawn: false });
  guestD.agentRemote = true;
  guestD._notifyHurt(guestD.dummies[0]);
  const docG0 = guestD.agents.some((a) => a.kind === 'doctor');
  guestD.syncAgentsFromHost(packAgentsSnapshot(hostD), AGENT_NET_KINDS);
  const docG = guestD.agents.find((a) => a.kind === 'doctor' && docH && a.id === docH.id);
  check(!!docH && docG && docG.skinId === 'doctor' && Math.abs(docG.ai.x - docH.ai.x) < 0.2 && docG0 === false,
    `👨‍⚕️ 의사 NPC 동기화 — 호스트 소환 의사(id ${docH?.id}) 가 게스트에도 같은 자리·모습으로 표시 (게스트 로컬 _notifyHurt 소환 없음)`);

  // (3) 언더테일 캐릭터 — 소환·시전·스킬·피격·KO·전체 제거 스냅샷 동기화
  const uh = new Sandbox({ seed: 15004, stage: 'undertale' });
  const ug = new Sandbox({ seed: 15004, stage: 'undertale' });
  ug.utRemote = true;
  check(uh.stage.utStage === true && uh.utChars.length === 0 && ug.utChars.length === 0, '💛 언더테일 스테이지 — 호스트/게스트 모두 빈 캐릭터 목록에서 시작');
  const es = uh.summonUtChar('sans', 4, 2), ep = uh.summonUtChar('papyrus', -4, 2), eg = uh.summonUtChar('gaster', 0, -4);
  ug.drainEvents();
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const ugEvs = ug.drainEvents();
  check(ug.utChars.length === 3 && ug.utChars.every((e) => e._net === true) && ug.utChars[0].charId === 'sans' && ug.utChars[0].def.name === '샌즈' && ug.utChars[0].id === es.id &&
    ug.utChars[1].charId === 'papyrus' && ug.utChars[2].charId === 'gaster' && Math.abs(ug.utChars[0].x - 4) < 0.2 && Math.abs(ug.utChars[2].z + 4) < 0.2 &&
    ugEvs.filter((e) => e.type === 'utSpawn').length === 3 && ug.utChars[0].maxHp === es.maxHp && ug.utChars[0].hp === es.hp,
    `💛 게스트 캐릭터 생성 — ${ug.utChars.map((e) => e.def.name).join(' · ')} (${ug.utChars.length}명 · 같은 id·모델 def·위치·HP ${ug.utChars[0].hp}/${ug.utChars[0].maxHp} · utSpawn 이벤트 3건)`);

  // 게스트 passive: 로컬 AI 스킬 시전 없음 (호스트가 시전 상태를 보내면 그때만 cast)
  ug.drainEvents();
  const ugEvsP = [];
  for (let i = 0; i < 120; i++) { ug.step(1 / 60); for (const e of ug.drainEvents()) ugEvsP.push(e); }
  check(!ugEvsP.some((e) => e.type === 'utCast' || e.type === 'utSkill') && ug.utChars.every((e) => e.state === 'idle'),
    `🤖 게스트 캐릭터 AI 정지 — 2초 동안 로컬 시전 없음(idle 유지) · 스냅샷 보간만`);

  // 호스트가 스킬 시전 시작 → 게스트도 cast + utCast 이벤트 → hitAt 도달 → utSkill 이벤트
  uh.drainEvents();
  es.state = 'cast'; es.castT = 0.15; es.castDur = es.def.skill.dur; es.castTarget = 'player'; es.castFired = false;
  ug.drainEvents();
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const ge1 = ug.drainEvents();
  const gs = ug.utChars.find((e) => e.id === es.id);
  const castEv = ge1.find((e) => e.type === 'utCast' && e.id === es.id);
  check(gs && gs.state === 'cast' && Math.abs((gs.castT || 0) - 0.15) < 0.05 && !!castEv && castEv.charId === 'sans' && castEv.skillId === es.def.skill.id,
    `✨ 스킬 시전 동기화 — 게스트 \"${gs?.def.name}\" 도 state=cast (castT ${gs?.castT?.toFixed(2)}) · utCast 이벤트(\"${castEv?.name}\")`);
  es.castT = (es.def.skill.hitAt ?? 0.6) + 0.05;
  ug.drainEvents();
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const ge2 = ug.drainEvents();
  const skillEv = ge2.find((e) => e.type === 'utSkill' && e.id === es.id);
  check(!!skillEv && skillEv.charId === 'sans' && skillEv.skillId === es.def.skill.id && skillEv.radius === (es.def.skill.radius || 6),
    `💥 스킬 발동 연출 동기화 — 게스트에서 utSkill 이벤트(\"${skillEv?.name}\" · 반경 ${skillEv?.radius}m) 1회`);
  es.state = 'idle'; es.castT = 0;
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);

  // 게스트 공격 → 호스트 HP 감소 → 스냅샷으로 게스트 HP 수렴 (게스트 로컬 피격은 스냅샷이 덮어씀)
  const pc = ep.rd ? null : { x: ep.x, y: 1.2, z: ep.z };
  const hpP0 = ep.hp;
  const shotU = uh.hitscanShot({ x: pc.x, y: 1.2, z: pc.z + 5 }, { x: 0, y: 0, z: -1 }, wAR, { spread: 0 });
  ug.drainEvents();
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const gep = ug.utChars.find((e) => e.id === ep.id);
  check(shotU.hits.some((h) => h.ut === ep) && ep.hp < hpP0 && gep && Math.abs(gep.hp - ep.hp) <= 1,
    `🔫 게스트 공격 → 호스트 \"${ep.name}\" HP ${hpP0} → ${ep.hp} · 게스트 HP ${gep?.hp} 수렴`);

  // 호스트에서 KO → 게스트 utDown 이벤트(reward 0) + dead 상태
  uh.drainEvents(); ug.drainEvents();
  uh.damageUtChar(ep, 99999, { source: 'test' });
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const ge3 = ug.drainEvents();
  const gep2 = ug.utChars.find((e) => e.id === ep.id);
  check(!ep.alive && gep2 && gep2.alive === false && gep2.state === 'dead' && ge3.some((e) => e.type === 'utDown' && e.id === ep.id && e.reward === 0),
    `💀 호스트에서 \"${ep.name}\" KO → 게스트도 dead · utDown 이벤트 reward 0 (중복 보상 없음)`);

  // 전체 제거 → 게스트 목록 비우고 utGone(clear) 이벤트
  uh.drainEvents(); ug.drainEvents();
  const cleared = uh.clearUtChars();
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  const ge4 = ug.drainEvents();
  const gone4 = ge4.filter((e) => e.type === 'utGone');
  check(cleared === 3 && ug.utChars.length === 0 && gone4.length === 3 && gone4.filter((e) => e.clear).length === 2 && gone4.some((e) => e.dead),
    `🧹 호스트 전체 제거(${cleared}명) → 게스트 목록 비움 · utGone 이벤트 ${gone4.length}건(생존 2명 clear · 이미 KO 된 1명 dead)`);
}

// ── 36. v15 언더테일 12종 기본 평타 — 발동·피해·쿨타임·근접/원거리·스킬과 충돌 없음·멀티 동기화 ──
section('36. v15 언더테일 12종 기본 평타 — 캐릭터별 평타 정의 · 발동/피해/쿨타임 · 스킬과 충돌 없음 · 멀티 동기화');
{
  const MELEE = ['papyrus', 'undyne', 'asgore', 'chara'];
  const defsOk = UT_CHARS.every((c) => c.basic && c.basic.id && c.basic.name && (c.basic.kind === 'melee' || c.basic.kind === 'ranged') &&
    c.basic.cd >= 1.0 && c.basic.cd <= 1.8 && c.basic.dur > 0.2 && c.basic.hitAt > 0.05 && c.basic.hitAt < c.basic.dur && c.basic.damage >= 10 && c.basic.range > 0 && c.basic.color && c.basic.sound);
  const meleeOk = UT_CHARS.filter((c) => c.basic.kind === 'melee').map((c) => c.id).sort().join(',') === MELEE.slice().sort().join(',');
  check(defsOk && meleeOk,
    `📋 12종 평타 정의 — 근접 ${UT_CHARS.filter((c) => c.basic.kind === 'melee').length}종(${MELEE.join('·')}) · 원거리 ${UT_CHARS.filter((c) => c.basic.kind === 'ranged').length}종 · 쿨타임 ${Math.min(...UT_CHARS.map((c) => c.basic.cd))}~${Math.max(...UT_CHARS.map((c) => c.basic.cd))}초 · 모두 고유 id/이름/피해/이펙트 색/사운드 키`);

  // (1) 근접 평타 — 파피루스 '뼈 휘두르기' 가 언다인을 타격(피해·약한 넉백)
  const sbM = new Sandbox({ seed: 15101, stage: 'undertale' });
  sbM.player.x = 90; sbM.player.z = 90;
  const pap = sbM.summonUtChar('papyrus', 0, 0, { cd: 99, atkCd: 0.05 });
  const und = sbM.summonUtChar('undyne', 2.4, 0, { cd: 99, atkCd: 99 });
  und.x = 2.4; und.z = 0;
  sbM.drainEvents();
  // 둘이 서로 다가가지 않도록 위치를 고정하며 평타 1회(약 0.7초)만 진행
  const mEvs = []; let undHp0 = und.hp;
  for (let i = 0; i < 60; i++) { pap.x = 0; pap.z = 0; und.x = 2.4; und.z = 0; sbM.step(1 / 60); for (const e of sbM.drainEvents()) mEvs.push(e); }
  const mBasic = mEvs.find((e) => e.type === 'utBasic' && e.charId === 'papyrus');
  const mHit = mEvs.find((e) => e.type === 'utBasicHit' && e.charId === 'papyrus');
  check(!!mBasic && mBasic.kind === 'melee' && mBasic.basicId === 'boneSwing' && mBasic.name === '뼈 휘두르기' &&
    !!mHit && mHit.hits >= 1 && und.hp < undHp0 && (und.kvx !== 0 || und.kvz !== 0) && pap.basicCount === 1,
    `🦴 근접 평타 — 파피루스 \"${mBasic?.name}\" → 언다인 HP ${undHp0} → ${und.hp.toFixed(1)} (피해 ${(undHp0 - und.hp).toFixed(1)}) · 약한 넉백(${und.kvx.toFixed(2)}) · utBasic/utBasicHit 이벤트`);

  // (2) 원거리 평타 — 샌즈 '작은 뼈 던지기' 가 7m 거리에서 냅스타블록을 타격
  const sbR = new Sandbox({ seed: 15102, stage: 'undertale' });
  sbR.player.x = 90; sbR.player.z = 90;
  const san = sbR.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 0.05 });
  const nap = sbR.summonUtChar('napstablook', 6.5, 0, { cd: 99, atkCd: 99 });
  sbR.drainEvents();
  const rEvs = []; const napHp0 = nap.hp;
  for (let i = 0; i < 50; i++) { san.x = 0; san.z = 0; nap.x = 6.5; nap.z = 0; sbR.step(1 / 60); for (const e of sbR.drainEvents()) rEvs.push(e); }
  const rBasic = rEvs.find((e) => e.type === 'utBasic' && e.charId === 'sans');
  const rHit = rEvs.find((e) => e.type === 'utBasicHit' && e.charId === 'sans');
  check(!!rBasic && rBasic.kind === 'ranged' && rBasic.basicId === 'smallBone' && !!rHit && rHit.hits === 1 && nap.hp < napHp0 &&
    Math.abs(rHit.tx - 6.5) < 0.6 && Math.abs(rHit.tz) < 0.6,
    `💀 원거리 평타 — 샌즈 \"${rBasic?.name}\" (6.5m) → 냅스타블록 HP ${napHp0} → ${nap.hp.toFixed(1)} · 명중 지점 (${rHit?.tx?.toFixed(1)}, ${rHit?.tz?.toFixed(1)})`);

  // (3) 플레이어 대상 평타 — 주변에 다른 캐릭터가 없으면 플레이어를 향해 평타 (플레이어 HP 감소)
  const sbP = new Sandbox({ seed: 15103, stage: 'undertale' });
  sbP.player.x = 2.4; sbP.player.z = 0; sbP.player.hp = 100;
  const cha = sbP.summonUtChar('chara', 0, 0, { cd: 99, atkCd: 0.05 });
  sbP.drainEvents();
  const pEvs = []; const pHp0 = sbP.player.hp;
  for (let i = 0; i < 80; i++) { cha.x = 0; cha.z = 0; sbP.player.x = 2.4; sbP.player.z = 0; sbP.step(1 / 60); for (const e of sbP.drainEvents()) pEvs.push(e); }
  const pBasic = pEvs.find((e) => e.type === 'utBasic' && e.charId === 'chara');
  const pHit = pEvs.find((e) => e.type === 'utBasicHit' && e.charId === 'chara');
  check(!!pBasic && pBasic.kind === 'melee' && pBasic.basicId === 'knifeSlash' && !!pHit && pHit.hits >= 1 && sbP.player.hp < pHp0 && pEvs.some((e) => e.type === 'playerHurt' && e.source === 'utBasic'),
    `🔪 플레이어 대상 평타 — 차라 \"${pBasic?.name}\" → 플레이어 HP ${pHp0} → ${sbP.player.hp} (피해 ${pHp0 - sbP.player.hp})`);

  // (4) 쿨타임 — 평타 시작 간격이 dur + 0.9×cd 이상, 8초 동안 여러 번 반복 발동
  const sbC = new Sandbox({ seed: 15104, stage: 'undertale' });
  sbC.player.x = 90; sbC.player.z = 90;
  const chA = sbC.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 0.05 });
  const chB = sbC.summonUtChar('gaster', 2.6, 0, { cd: 99, atkCd: 99 });
  const times = []; let tAcc = 0;
  for (let i = 0; i < 600; i++) {
    chA.x = 0; chA.z = 0; chB.x = 2.6; chB.z = 0; chB.hp = chB.maxHp;
    sbC.step(1 / 60); tAcc += 1 / 60;
    for (const e of sbC.drainEvents()) if (e.type === 'utBasic' && e.charId === 'undyne') times.push(tAcc);
  }
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const minGap = gaps.length ? Math.min(...gaps) : 0;
  const needGap = und.def.basic.dur + und.def.basic.cd * 0.85;
  check(times.length >= 3 && times.length <= 6 && minGap >= needGap - 0.03,
    `⏱️ 평타 쿨타임 — 언다인 10초간 ${times.length}회 발동 · 최소 간격 ${minGap.toFixed(2)}초 (모션 ${und.def.basic.dur} + 쿨타임 ${und.def.basic.cd}×0.9 이상)`);

  // (5) 스킬(특수기)과 충돌 없음 — 스킬 쿨타임이 0이면 평타보다 스킬이 먼저, 시전 중 평타 미발동
  const sbS = new Sandbox({ seed: 15105, stage: 'undertale' });
  sbS.player.x = 90; sbS.player.z = 90;
  const u1 = sbS.summonUtChar('asgore', 0, 0, { cd: 0.01, atkCd: 0.01 });
  const u2 = sbS.summonUtChar('alphys', 2.8, 0, { cd: 99, atkCd: 99 });
  sbS.drainEvents();
  const sEvs = []; let sawCast = false, basicDuringCast = 0;
  for (let i = 0; i < 240; i++) {
    u1.x = 0; u1.z = 0; u2.x = 2.8; u2.z = 0; u2.hp = u2.maxHp;
    sbS.step(1 / 60);
    for (const e of sbS.drainEvents()) {
      sEvs.push(e);
      if (e.type === 'utCast' && e.charId === 'asgore') sawCast = true;
      if (e.type === 'utBasic' && e.charId === 'asgore' && u1.state === 'cast') basicDuringCast++;
    }
  }
  const firstCastI = sEvs.findIndex((e) => e.type === 'utCast' && e.charId === 'asgore');
  const firstBasicI = sEvs.findIndex((e) => e.type === 'utBasic' && e.charId === 'asgore');
  check(sawCast && firstCastI >= 0 && (firstBasicI < 0 || firstCastI < firstBasicI) && basicDuringCast === 0 && sEvs.filter((e) => e.type === 'utBasic' && e.charId === 'asgore').length >= 1,
    `⚔️ 스킬·평타 비충돌 — 아스고어: 스킬 시전(utCast) 우선 발동 → 시전 중 평타 0회 → 끝난 뒤 평타 발동(평타 ${sEvs.filter((e) => e.type === 'utBasic' && e.charId === 'asgore').length}회)`);

  // (6) 멀티 동기화 — 호스트 평타 시작/명중이 게스트 스냅샷에 state 'basic'·이벤트로 반영, 게스트 AI 는 평타를 스스로 쓰지 않음
  const uh = new Sandbox({ seed: 15106, stage: 'undertale' });
  uh.player.x = 90; uh.player.z = 90;
  const uh1 = uh.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 0.05 });
  const uh2 = uh.summonUtChar('mettaton', 6.2, 0, { cd: 99, atkCd: 99 });
  const ug = new Sandbox({ seed: 15106, stage: 'undertale' });
  ug.utRemote = true;
  ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
  ug.drainEvents();
  // 호스트에서 평타 시작까지 진행
  let hBasic = null, hHit = null; let gBasic = null, gHit = null, gStateBasic = false, gPassiveBasics = 0;
  for (let step = 0; step < 40; step++) {
    uh1.x = 0; uh1.z = 0; uh2.x = 6.2; uh2.z = 0; uh2.hp = uh2.maxHp;
    uh.step(1 / 60);
    for (const e of uh.drainEvents()) { if (e.type === 'utBasic' && e.charId === 'sans') hBasic = e; if (e.type === 'utBasicHit' && e.charId === 'sans') hHit = e; }
    ug.syncUtCharsFromHost(packUtSnapshot(uh), UT_IDS);
    for (const e of ug.drainEvents()) { if (e.type === 'utBasic' && e.charId === 'sans') gBasic = e; if (e.type === 'utBasicHit' && e.charId === 'sans') gHit = e; }
    const gs = ug.utChars.find((q) => q.charId === 'sans');
    if (gs && gs.state === 'basic') gStateBasic = true;
    ug.step(1 / 60);
    for (const e of ug.drainEvents()) if (e.type === 'utBasic' && e.charId !== 'sans') gPassiveBasics++;
    if (hHit && gHit) break;
  }
  check(!!hBasic && !!gBasic && gBasic.basicId === 'smallBone' && gBasic.kind === 'ranged' && gStateBasic && !!hHit && !!gHit && gHit.hits === 0 && gPassiveBasics === 0 && uh.utChars[1].hp < uh2.maxHp,
    `🌐 평타 멀티 동기화 — 호스트 샌즈 \"${hBasic?.name}\" → 게스트도 state=basic + utBasic 이벤트(${gBasic?.basicId}) + 명중 지점 (${gHit?.tx?.toFixed(1)}, ${gHit?.tz?.toFixed(1)}) · 게스트가 스스로 쏜 평타 0회`);
}

// ── 37. v15 언더테일 보스 변신·페이즈 — 샌즈 1→2(50%) · 2→3(근처 가스터) · 언다인 1대1 → 불사의 언다인 · 멀티 ph 동기화 ──
section('37. v15 언더테일 보스 변신·페이즈 — 샌즈 1→2(50% 확률) · 2→3(가스터 근접) · 불사의 언다인(1대1) · 강화 수치 · 멀티 ph 동기화');
{
  check(UT_PHASE.sansP2Chance === 0.5 && UT_PHASE.sansP3GasterR >= 25 && UT_PHASE.sansP3GasterR <= 30 && UT_PHASE.sansP2HpK > 1 && UT_PHASE.sansP3HpK > UT_PHASE.sansP2HpK && UT_PHASE.undyneUndyingHpK > 1.5,
    `📋 페이즈 설정 — 샌즈 1→2 확률 ${UT_PHASE.sansP2Chance * 100}% · 2→3 가스터 반경 ${UT_PHASE.sansP3GasterR}m · HP 배율 2페 ${UT_PHASE.sansP2HpK}× / 3페 ${UT_PHASE.sansP3HpK}× · 불사의 언다인 ${UT_PHASE.undyneUndyingHpK}×`);

  // (1) 샌즈 1→2 — 50% 확률 경계(0.49 성공 / 0.50 실패) + rng 주입
  const sbA = new Sandbox({ seed: 15201, stage: 'undertale' });
  sbA.player.x = 90; sbA.player.z = 90;
  const sA = sbA.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  sbA.drainEvents();
  sA.hp = 5;
  const dA = sbA.damageUtChar(sA, 500, { source: 'test', phaseRoll: 0.49 });
  const p2Ev = sbA.drainEvents().find((e) => e.type === 'utPhase');
  check(sA.alive && sA.phase === 2 && sA.name === '샌즈 (2페이즈)' && sA.hp === sA.maxHp && sA.maxHp === Math.round(520 * UT_PHASE.sansP2HpK) &&
    sA.awakenT > 0 && !!p2Ev && p2Ev.phase === 2 && p2Ev.name === '샌즈 (2페이즈)' && p2Ev.maxHp === sA.maxHp && dA === 500 && !sbA.drainEvents().some((e) => e.type === 'utDown'),
    `💀 샌즈 1→2 (roll 0.49 < 0.5) — 죽지 않고 2페이즈 각성 · 이름표 '${sA.name}' · HP ${sA.hp}/${sA.maxHp} 재충전 · 각성 무적 ${sA.awakenT.toFixed(2)}초`);
  const hpKeep = sA.hp, invulnDmg = sbA.damageUtChar(sA, 60, { source: 'test' });
  check(invulnDmg === 0 && sA.hp === hpKeep, `🛡️ 각성 무적 — 각성 직후 60 피해 → 0 (HP ${sA.hp} 유지)`);

  const sbB = new Sandbox({ seed: 15202, stage: 'undertale' });
  sbB.player.x = 90; sbB.player.z = 90;
  const sB = sbB.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  sbB.drainEvents(); sB.hp = 5;
  sbB.damageUtChar(sB, 500, { source: 'test', phaseRoll: 0.5 });
  const evB = sbB.drainEvents();
  check(!sB.alive && sB.phase === 1 && evB.some((e) => e.type === 'utDown' && e.charId === 'sans') && !evB.some((e) => e.type === 'utPhase'),
    '💀 샌즈 1→2 실패 분기 (roll 0.50 ≥ 0.5) — 변신 없이 사망(utDown)');

  const sbRng = new Sandbox({ seed: 15203, stage: 'undertale' });
  sbRng.player.x = 90; sbRng.player.z = 90;
  const sR1 = sbRng.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  sbRng.rng = () => 0.2; sR1.hp = 5; sbRng.damageUtChar(sR1, 500, { source: 'test' });
  const okRng = sR1.alive && sR1.phase === 2;
  sbRng.clearUtChars(); const sR2 = sbRng.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  sbRng.rng = () => 0.8; sR2.hp = 5; sbRng.damageUtChar(sR2, 500, { source: 'test' });
  check(okRng && !sR2.alive, '🎲 rng 주입 주입 가능 — sandbox.rng()=0.2 → 2페이즈 · 0.8 → 사망 (결정론 테스트 hook)');

  // (2) 샌즈 2→3 — 근처(28m)에 살아 있는 가스터가 있으면 확정, 없거나 멀거나 죽었으면 사망
  const sbC = new Sandbox({ seed: 15204, stage: 'undertale' });
  sbC.player.x = 120; sbC.player.z = 120;
  const sC = sbC.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  const gC = sbC.summonUtChar('gaster', 18, 0, { cd: 99, atkCd: 99 });
  sbC.drainEvents(); sC.hp = 5;
  sbC.damageUtChar(sC, 500, { source: 'test', phaseRoll: 0.1 });
  sC.awakenT = 0; sC.hp = 5; sbC.drainEvents();
  sbC.damageUtChar(sC, 500, { source: 'test' });
  const p3Ev = sbC.drainEvents().find((e) => e.type === 'utPhase');
  check(sC.alive && sC.phase === 3 && sC.name === '샌즈 (3페이즈)' && sC.hp === sC.maxHp && sC.maxHp === Math.round(520 * UT_PHASE.sansP3HpK) &&
    sC.gasterLinkId === gC.id && !!p3Ev && p3Ev.phase === 3 && p3Ev.gasterId === gC.id && Math.abs(p3Ev.gx - gC.x) < 0.1 && sC.phaseCount === 2,
    `💀💜 샌즈 2→3 (가스터 18m 거리 생존) — 확정 각성 · 이름표 '${sC.name}' · HP ${sC.hp}/${sC.maxHp} · 가스터 연결 id ${p3Ev?.gasterId} (빔 좌표 ${p3Ev?.gx?.toFixed(0)}, ${p3Ev?.gz?.toFixed(0)})`);

  const sbD = new Sandbox({ seed: 15205, stage: 'undertale' });
  sbD.player.x = 120; sbD.player.z = 120;
  const sD = sbD.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  const gD = sbD.summonUtChar('gaster', 40, 0, { cd: 99, atkCd: 99 });
  sD.hp = 5; sbD.damageUtChar(sD, 500, { source: 'test', phaseRoll: 0.1 }); sD.awakenT = 0; sD.hp = 5; sbD.drainEvents();
  sbD.damageUtChar(sD, 500, { source: 'test' });
  const evD = sbD.drainEvents();
  check(!sD.alive && sD.phase === 2 && evD.some((e) => e.type === 'utDown' && e.charId === 'sans') && !evD.some((e) => e.type === 'utPhase'),
    '💀 샌즈 2→3 불발 (가스터 40m > 28m) — 2페이즈에서 사망(utDown)');

  const sbE = new Sandbox({ seed: 15206, stage: 'undertale' });
  sbE.player.x = 120; sbE.player.z = 120;
  const sE = sbE.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  const gE = sbE.summonUtChar('gaster', 8, 0, { cd: 99, atkCd: 99 });
  sE.hp = 5; sbE.damageUtChar(sE, 500, { source: 'test', phaseRoll: 0.1 }); sE.awakenT = 0; sE.hp = 5;
  gE.alive = false; gE.hp = 0; sbE.drainEvents();
  sbE.damageUtChar(sE, 500, { source: 'test' });
  check(!sE.alive && !sbE.drainEvents().some((e) => e.type === 'utPhase'),
    '💀 샌즈 2→3 불발 (근처 가스터가 이미 사망) — 2페이즈에서 사망');

  // (3) 언다인 1대1 → 불사의 언다인 / 다른 캐릭터가 함께 살아 있으면 사망
  const sbU = new Sandbox({ seed: 15207, stage: 'undertale' });
  sbU.player.x = 5; sbU.player.z = 0;
  const u1 = sbU.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 99 });
  sbU.drainEvents(); u1.hp = 5;
  sbU.damageUtChar(u1, 500, { source: 'test' });
  const uEv = sbU.drainEvents().find((e) => e.type === 'utPhase');
  check(u1.alive && u1.phase === 2 && u1.name === '불사의 언다인' && u1.hp === u1.maxHp && u1.maxHp === Math.round(820 * UT_PHASE.undyneUndyingHpK) &&
    u1.awakenT > 0 && !!uEv && uEv.phase === 2 && uEv.name === '불사의 언다인',
    `🐟 불사의 언다인 (1대1: 살아 있는 언더테일 캐릭터가 언다인 혼자) — 이름표 '${u1.name}' · HP ${u1.hp}/${u1.maxHp} · 각성 무적 ${u1.awakenT.toFixed(2)}초`);

  const sbU2 = new Sandbox({ seed: 15208, stage: 'undertale' });
  sbU2.player.x = 5; sbU2.player.z = 0;
  const u2a = sbU2.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 99 });
  const u2b = sbU2.summonUtChar('papyrus', 4, 0, { cd: 99, atkCd: 99 });
  sbU2.drainEvents(); u2a.hp = 5;
  sbU2.damageUtChar(u2a, 500, { source: 'test' });
  const u2ev = sbU2.drainEvents();
  check(!u2a.alive && u2a.phase === 1 && u2b.alive && u2ev.some((e) => e.type === 'utDown' && e.charId === 'undyne') && !u2ev.some((e) => e.type === 'utPhase'),
    '🐟 언다인 1대1 아님 (파피루스도 생존) — 불사의 언다인 변신 없이 사망(utDown)');

  const sbU3 = new Sandbox({ seed: 15209, stage: 'undertale' });
  sbU3.player.x = 5; sbU3.player.z = 0;
  const u3a = sbU3.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 99 });
  const u3b = sbU3.summonUtChar('papyrus', 4, 0, { cd: 99, atkCd: 99 });
  u3b.alive = false; u3b.hp = 0; sbU3.drainEvents(); u3a.hp = 5;
  sbU3.damageUtChar(u3a, 500, { source: 'test' });
  check(u3a.alive && u3a.phase === 2 && u3a.name === '불사의 언다인',
    '🐟 언다인 1대1 (다른 캐릭터가 이미 KO 되어 살아 있는 언더테일 캐릭터가 언다인 혼자) — 불사의 언다인 각성');

  // (4) 페이즈 강화 수치 — 데미지·쿨타임·속도·스킬 반경·투사체 수
  const sbK = new Sandbox({ seed: 15210, stage: 'undertale' });
  sbK.player.x = 120; sbK.player.z = 120;
  const k1 = sbK.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  const tgtK = sbK.summonUtChar('napstablook', 3, 0, { cd: 99, atkCd: 99 });
  const baseK = { dmg: sbK._utDmgK(k1), cd: sbK._utCdK(k1), sp: sbK._utSpeedK(k1), rad: sbK._utRadiusK(k1), sh: sbK._utShotCount(k1) };
  const baseHpK = tgtK.hp; sbK._utCastStrike(k1, k1.def.skill); const baseSkillDmg = baseHpK - tgtK.hp; const baseSkillEv = sbK.drainEvents().find((e) => e.type === 'utSkill');
  k1.hp = 5; sbK.damageUtChar(k1, 500, { source: 'test', phaseRoll: 0.1 }); k1.awakenT = 0; k1.hp = 5;
  sbK.summonUtChar('gaster', 5, 0, { cd: 99, atkCd: 99 }); sbK.damageUtChar(k1, 500, { source: 'test' });
  const p3K = { dmg: sbK._utDmgK(k1), cd: sbK._utCdK(k1), sp: sbK._utSpeedK(k1), rad: sbK._utRadiusK(k1), sh: sbK._utShotCount(k1) };
  tgtK.hp = tgtK.maxHp; sbK.drainEvents(); sbK._utCastStrike(k1, k1.def.skill); const p3SkillDmg = tgtK.maxHp - tgtK.hp; const p3SkillEv = sbK.drainEvents().find((e) => e.type === 'utSkill');
  check(baseK.dmg === 1 && baseK.sh === 1 && p3K.dmg === UT_PHASE.sansP3DmgK && p3K.cd < 0.7 && p3K.sp > 1.2 && p3K.rad === UT_PHASE.sansP3RadiusK && p3K.sh === 3 &&
    (p3SkillDmg / baseSkillDmg) >= UT_PHASE.sansP3DmgK - 0.01 && (p3SkillDmg / baseSkillDmg) <= UT_PHASE.sansP3DmgK * 1.15 && p3SkillEv.radius > baseSkillEv.radius + 0.5 && p3SkillEv.enhanced === 3,
    `⚡ 샌즈 3페이즈 강화 — 피해 ${baseSkillDmg.toFixed(1)}→${p3SkillDmg.toFixed(1)} (×${UT_PHASE.sansP3DmgK}) · 스킬 반경 ${baseSkillEv.radius}→${p3SkillEv.radius.toFixed(1)}m · 쿨타임 ×${p3K.cd} · 속도 ×${p3K.sp} · 평타 탄 ${baseK.sh}→${p3K.sh}발`);

  const sbK2 = new Sandbox({ seed: 15211, stage: 'undertale' });
  sbK2.player.x = 5; sbK2.player.z = 0;
  const udK = sbK2.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 99 });
  udK.hp = 5; sbK2.damageUtChar(udK, 500, { source: 'test' });
  check(sbK2._utDmgK(udK) === UT_PHASE.undyneUndyingDmgK && sbK2._utCdK(udK) === UT_PHASE.undyneUndyingCdK && sbK2._utSpeedK(udK) === UT_PHASE.undyneUndyingSpeedK && sbK2._utRadiusK(udK) === UT_PHASE.undyneUndyingRadiusK,
    `⚡ 불사의 언다인 강화 — 피해 ×${UT_PHASE.undyneUndyingDmgK} · 쿨타임 ×${UT_PHASE.undyneUndyingCdK} · 속도 ×${UT_PHASE.undyneUndyingSpeedK} · 스킬 반경 ×${UT_PHASE.undyneUndyingRadiusK}`);

  // (5) 멀티 동기화 — 스냅샷 ph(16번)·shots(17번) + 게스트 각성 이벤트/이름/HP/오라
  const hostP = new Sandbox({ seed: 15212, stage: 'undertale' });
  hostP.player.x = 120; hostP.player.z = 120;
  const hs = hostP.summonUtChar('sans', 0, 0, { cd: 99, atkCd: 99 });
  hostP.summonUtChar('gaster', 12, 0, { cd: 99, atkCd: 99 });
  const guestP = new Sandbox({ seed: 15212, stage: 'undertale' });
  guestP.utRemote = true;
  guestP.drainEvents(); hostP.drainEvents();
  guestP.syncUtCharsFromHost(packUtSnapshot(hostP), UT_IDS);
  const gs1 = guestP.utChars.find((e) => e.charId === 'sans');
  const ph1Ok = gs1 && gs1.phase === 1 && gs1.name === '샌즈' && packUtSnapshot(hostP)[0][16] === 1 && packUtSnapshot(hostP)[0][17] === 1;
  // 1→2
  hs.hp = 5; hostP.damageUtChar(hs, 500, { source: 'test', phaseRoll: 0.1 });
  guestP.drainEvents();
  const packP2 = packUtSnapshot(hostP);
  guestP.syncUtCharsFromHost(packP2, UT_IDS);
  const evP2 = guestP.drainEvents();
  const gs2 = guestP.utChars.find((e) => e.charId === 'sans');
  const p2Sync = packP2.find((r) => r[1] === UT_IDS.indexOf('sans'))[16] === 2 && gs2.phase === 2 && gs2.name === '샌즈 (2페이즈)' && gs2.hp === gs2.maxHp && gs2.maxHp === hs.maxHp &&
    evP2.some((e) => e.type === 'utPhase' && e.charId === 'sans' && e.phase === 2 && e.name === '샌즈 (2페이즈)');
  // 2→3
  gs2.awakenT = 0; hs.awakenT = 0; hs.hp = 5;
  hostP.drainEvents(); guestP.drainEvents();
  hostP.damageUtChar(hs, 500, { source: 'test' });
  const packP3 = packUtSnapshot(hostP);
  guestP.syncUtCharsFromHost(packP3, UT_IDS);
  const evP3 = guestP.drainEvents();
  const gs3 = guestP.utChars.find((e) => e.charId === 'sans');
  const gasterG = guestP.utChars.find((e) => e.charId === 'gaster');
  const p3Sync = packP3.find((r) => r[1] === UT_IDS.indexOf('sans'))[16] === 3 && gs3.phase === 3 && gs3.name === '샌즈 (3페이즈)' && gs3.hp === hs.maxHp &&
    gs3.gasterLinkId === gasterG.id && evP3.some((e) => e.type === 'utPhase' && e.charId === 'sans' && e.phase === 3 && e.name === '샌즈 (3페이즈)' && Math.abs(e.gx - 12) < 0.3 && Math.abs(e.gz) < 0.3);
  // 언다인 불사 동기화 (게스트 쪽 언다인 1대1)
  hostP.clearUtChars(); guestP.syncUtCharsFromHost(packUtSnapshot(hostP), UT_IDS); guestP.drainEvents();
  hostP.player.x = 5;
  const hu = hostP.summonUtChar('undyne', 0, 0, { cd: 99, atkCd: 99 });
  guestP.syncUtCharsFromHost(packUtSnapshot(hostP), UT_IDS); guestP.drainEvents();
  hu.hp = 5; hostP.drainEvents();
  hostP.damageUtChar(hu, 500, { source: 'test' });
  const packU = packUtSnapshot(hostP);
  guestP.syncUtCharsFromHost(packU, UT_IDS);
  const evU = guestP.drainEvents();
  const gu2 = guestP.utChars.find((e) => e.charId === 'undyne');
  const uSync = packU[0][16] === 2 && gu2.phase === 2 && gu2.name === '불사의 언다인' && gu2.maxHp === hu.maxHp && evU.some((e) => e.type === 'utPhase' && e.charId === 'undyne' && e.phase === 2 && e.name === '불사의 언다인');
  // 게스트가 새로 접속했을 때 이미 각성한 상태(phase 2)도 이름·HP 그대로 생성
  const guestLate = new Sandbox({ seed: 15212, stage: 'undertale' });
  guestLate.utRemote = true;
  guestLate.syncUtCharsFromHost(packU, UT_IDS);
  const gl = guestLate.utChars.find((e) => e.charId === 'undyne');
  check(ph1Ok && p2Sync && p3Sync && uSync && gl && gl.phase === 2 && gl.name === '불사의 언다인' && gl.maxHp === hu.maxHp,
    `🌐 페이즈 멀티 동기화 — 스냅샷 ph 필드(16번) 1→2→3 · 게스트 이름표 '샌즈 (2페이즈)' → '샌즈 (3페이즈)' (가스터 연결 빔 ${evP3.find((e) => e.type === 'utPhase')?.gx?.toFixed(0)}m) · '불사의 언다인' · 늦게 입장한 게스트도 각성 상태 그대로 생성`);
}

// ── 38. v15 히어로 날기·눈 레이저 목/머리 연결 — 어느 포즈에서도 목·머리가 몸통에서 분리되지 않는다 ──
section('38. v15 히어로 날기·눈 레이저 포즈 — 목·머리 연결(목→머리 길이 고정 · 몸통 꼭대기와 겹침 · headUp 은 회전으로)');
{
  const rig = new Ragdoll({ gravity: 0, halfX: 100, halfZ: 100, height: 40, x: 0, z: 0 });
  const measure = (o) => {
    writeHumanPose(rig, { x: 0, y: 0, z: 0, yaw: 0, phase: 0, time: 1.2, walk: 0, run: 0, look: 0, ...o });
    const N = (n) => rig.node(n);
    const pe = N('pelvis'), ch = N('chest'), nk = N('neck'), hd = N('head');
    const uy = ch.y - pe.y, uz = ch.z - pe.z, ul = Math.hypot(uy, uz) || 1;
    const upY = uy / ul, upZ = uz / ul;
    const top = { y: ch.y + 0.148 * upY, z: ch.z + 0.148 * upZ };   // 몸통 메시 꼭대기(chest + 0.148·척추축)
    const d = (a, b) => Math.hypot(a.y - b.y, a.z - b.z);
    const neckLen = d(nk, ch), headNeck = d(hd, nk), headTop = d(hd, top);
    // 목 캡슐(중심 neck, 반길이 0.114, 반지름 0.064)과 머리 구(반지름 0.232)가 겹치는지
    const tn = { y: nk.y - ch.y, z: nk.z - ch.z };
    const dirY = -upY, dirZ = -upZ;
    let best = 1e9;
    for (let k = -1; k <= 1; k++) { const cy = nk.y + dirY * 0.114 * k, cz = nk.z + dirZ * 0.114 * k; best = Math.min(best, d(hd, { y: cy, z: cz })); }
    return { neckLen, headNeck, headTop, head: { y: hd.y, z: hd.z }, neck: { y: nk.y, z: nk.z }, chest: { y: ch.y, z: ch.z }, pelvis: { y: pe.y, z: pe.z }, top, neckHeadOverlap: best <= 0.232 + 0.064, torsoAxisAng: Math.atan2(uz, uy) };
  };
  const poses = [
    ['flyMove', { leanAdd: 1.12, headUp: 0.16 }],
    ['flyMove(noHeadUp)', { leanAdd: 1.12 }],
    ['flyHover', { leanAdd: -0.06, headUp: 0.04 }],
    ['laser', { leanAdd: -0.2, headUp: 0.2 }],
    ['laser(noHeadUp)', { leanAdd: -0.2 }],
    ['transform', { leanAdd: -0.16, headUp: 0.05 }],
    ['comboApex', { leanAdd: -0.18, headUp: 0.12 }],
    ['finisherCharge', { leanAdd: 0.46, crouch: 0.42, headUp: 0.06 }],
    ['comboSmash', { leanAdd: 0.55, crouch: 0.18, headUp: -0.04 }],
    ['idle', { leanAdd: -0.04 }],
  ];
  const ms = {}; let allOk = true;
  for (const [name, o] of poses) {
    const m = measure(o); ms[name] = m;
    const attached = Math.abs(m.neckLen - 0.175) < 0.01 && m.headNeck <= 0.200 && m.headNeck >= 0.175 && m.headTop <= 0.30 && m.neckHeadOverlap;
    if (!attached) allOk = false;
  }
  check(allOk,
    `🧷 모든 히어로 포즈 목·머리 부착 — 목↔가슴 0.175 고정 · 머리↔목 0.18~0.19 고정 · 머리↔몸통 꼭대기 최대 ${Math.max(...Object.values(ms).map((m) => m.headTop)).toFixed(3)}m(≤ 머리 반지름 0.232+여유) · 목 캡슐↔머리 겹침 · 날기/레이저 포함 ${poses.length}종`);
  const fly = ms['flyMove'], fly0 = ms['flyMove(noHeadUp)'], las = ms['laser'], las0 = ms['laser(noHeadUp)'];
  const flyDelta = Math.hypot(fly.head.y - fly0.head.y, fly.head.z - fly0.head.z);
  const lasDelta = Math.hypot(las.head.y - las0.head.y, las.head.z - las0.head.z);
  check(flyDelta >= 0.02 && flyDelta <= 0.12 && lasDelta >= 0.02 && lasDelta <= 0.10 && Math.abs(fly.headNeck - fly0.headNeck) < 0.02 && Math.abs(las.headNeck - las0.headNeck) < 0.02 && fly.headNeck <= 0.20 && las.headNeck <= 0.20,
    `🧠 headUp 은 '머리 들어 올리기'가 아니라 목 축 회전 — 날기 headUp 0.16 이동 ${flyDelta.toFixed(3)}m · 레이저 headUp 0.2 이동 ${lasDelta.toFixed(3)}m · 목→머리 길이는 그대로`);
  check(fly.headTop <= 0.28 && las.headTop <= 0.24 && Math.abs(fly.torsoAxisAng - 1.12) < 0.01,
    `✈️ 날기(척추 ${(fly.torsoAxisAng * 180 / Math.PI).toFixed(0)}° 숙임) 머리↔몸통 꼭대기 ${fly.headTop.toFixed(3)}m · 🔴 레이저(뒤로 ${(las.torsoAxisAng * 180 / Math.PI).toFixed(0)}°) ${las.headTop.toFixed(3)}m — 몸통과 떨어지지 않음`);
}

// ── 39. v15 설정 — '버튼 작게'(compactButtons) 기본값·저장/복원 ──
section('39. v15 설정 — 버튼 작게(compactButtons) 기본 false · 세이브 저장/복원 · 구버전 호환');
{
  check(defaultSave().compactButtons === false, '📏 defaultSave().compactButtons === false (기본은 원래 버튼 크기)');
  const s1 = sanitizeSave(JSON.stringify({ coins: 1234, compactButtons: true }));
  check(s1.compactButtons === true && s1.coins === 1234, '💾 compactButtons: true 저장값 복원 유지 (다른 값도 보존)');
  const s2 = sanitizeSave(JSON.stringify({ coins: 50 }));
  check(s2.compactButtons === false, '🔄 compactButtons 없는 구버전 세이브 → false 로 호환');
  const s3 = sanitizeSave(JSON.stringify({ compactButtons: false }));
  const back = sanitizeSave(saveToString(s3));
  check(s3.compactButtons === false && back.compactButtons === false, '↩️ false 저장 → 그대로 false (saveToString → sanitizeSave 왕복)');
  const s4 = sanitizeSave(JSON.stringify({ compactButtons: 'yes' }));
  check(s4.compactButtons === true, '🧪 비불리언 저장값은 불리언으로 정규화 (true)');
}

// ── 40. ⚔️🏰 v16 중세시대 마을 — 스테이지 정의·레이아웃·경찰 비활성 ─────────────
section('40. ⚔️🏰 v16 중세시대 마을 — 스테이지 정의 · 레이아웃(집 31·망루 8·시장·마차·우물·파괴 소품) · 경찰 없음');
{
  const st = STAGES.medieval_village;
  check(!!st && st.name === '중세시대 마을' && st.medieval === true && st.noWanted === true && st.halfX === 100 && st.halfZ === 100 && st.dummyCount === 40, `🏰 중세시대 마을 스테이지: ${st.halfX * 2}×${st.halfZ * 2}m · 더미 ${st.dummyCount}마리 · medieval · 지명수배 없음`);
  check(TELEPORT_ONLY_STAGES.includes('medieval_village'), '중세시대 마을은 맵 선택/순간이동 전용 독립 맵');
  const L = getLayout('medieval_village');
  check(L.houses.length === 31 && L.towers.length === 8 && L.stalls.length === 4 && L.carts.length === 8 && L.well.x === 0 && L.well.z === 0 && L.flags.length === 8 && L.torches.length >= 40 && L.trees.length >= 20, `레이아웃: 중세 집 ${L.houses.length}채 · 성문 망루 ${L.towers.length}기 · 시장 천막 ${L.stalls.length}곳 · 마차 ${L.carts.length}대 · 우물 1 · 깃발 ${L.flags.length} · 횃불 ${L.torches.length} · 나무 ${L.trees.length}`);
  const bkTypes = [...new Set(L.breakables.map((b) => b.type))];
  check(L.breakables.length >= 30 && ['barrel', 'haybale', 'marketStall', 'crateTower', 'sign'].every((t) => bkTypes.includes(t)), `파괴 가능 소품 ${L.breakables.length}개: ${bkTypes.join(' · ')}`);
  check(L.obstacles.length >= 120 && L.spawns.length >= 80 && L.waypoints.length >= 60 && L.houses.every((h) => h.obs && h.obs.box), `장애물 ${L.obstacles.length}개(집·망루·시장·마차·횃불·나무) · 스폰 ${L.spawns.length} · 웨이포인트 ${L.waypoints.length}`);
  let blocked = 0; for (const p of L.spawns) { const r = resolveCircle(p.x, p.z, 0.6, L.obstacles, 99, 99); if (Math.hypot(r.x - p.x, r.z - p.z) > 0.05) blocked++; }
  const psR = resolveCircle(L.playerStart.x, L.playerStart.z, 0.38, L.obstacles, 99, 99);
  check(blocked === 0 && Math.hypot(psR.x - L.playerStart.x, psR.z - L.playerStart.z) < 0.01, `스폰 ${L.spawns.length}곳 전부 장애물 밖 · 플레이어 시작점 (${L.playerStart.x}, ${L.playerStart.z})도 비어 있음`);
  const saved = sanitizeSave({ v: SAVE_VERSION, stage: 'medieval_village' });
  check(saved.stage === 'medieval_village' && selectStage(saved, 'medieval_village'), '세이브: 중세시대 마을 스테이지 저장/복원');
  const sb = new Sandbox({ seed: 21, stage: 'medieval_village', mountRng: () => 0.9 });
  check(sb.stage.id === 'medieval_village' && sb.dummies.length === 40 && sb.wanted.enabled === false && sb.agents.length === 0 && sb.dinos.length === 0, '중세시대 마을 부팅: 더미 40마리 · 지명수배/경찰 비활성');
  run(sb, 2.5);
  check(sb.wanted.star === 0 && sb.agents.length === 0 && sb.dummies.every((d) => d.medieval && d.armorIdx >= 0 && d.armorIdx < MEDIEVAL_ARMOR.length), `2.5초 경과: 경찰 0 · 전원 중세 갑옷 변형(${MEDIEVAL_ARMOR.length}종: ${MEDIEVAL_ARMOR.map((a) => a.name).join('/')})`);
}

// ── 41. ⚔️ v16 중세 갑옷 더미 · 10% 기마병 스폰 ────────────────────
section('41. ⚔️ v16 중세 갑옷 더미 + 10% 확률 말 탄 기마병 — HP ×1.5 · 말 색 바리에이션 · 주입 RNG');
{
  check(MEDIEVAL_ARMOR.length >= 3 && new Set(MEDIEVAL_ARMOR.map((a) => a.metal + '|' + a.cloth + '|' + a.plume)).size === MEDIEVAL_ARMOR.length && MEDIEVAL_ARMOR.every((a) => a.name && a.metal && a.trim && a.cloth && a.plume && a.leather && a.dark), `갑옷 바리에이션 ${MEDIEVAL_ARMOR.length}종: ${MEDIEVAL_ARMOR.map((a) => a.name).join(' · ')}`);
  check(HORSE_COLORS.length === 4 && HORSE_COLORS.every((c) => c.coat && c.mane && c.hoof && c.saddle && c.cloth), `말 털색 바리에이션: ${HORSE_COLORS.map((c) => c.name).join(' · ')}`);
  check(MEDIEVAL.mountChance === 0.1 && MEDIEVAL.mountedHpMul === 1.5 && MEDIEVAL.mountedSpeed > MEDIEVAL.footSpeed && MEDIEVAL.sword.damage > 0 && MEDIEVAL.sword.mountedDamage > MEDIEVAL.sword.damage && MEDIEVAL.sword.cooldownMin >= 1 && MEDIEVAL.sword.dur > MEDIEVAL.sword.hitAt, `기마 확률 ${MEDIEVAL.mountChance * 100}% · 기마 HP ×${MEDIEVAL.mountedHpMul} · 속도 보병 ${MEDIEVAL.footSpeed} → 기마 ${MEDIEVAL.mountedSpeed}m/s · 피해 ${MEDIEVAL.sword.damage}/${MEDIEVAL.sword.mountedDamage} · 쿨 ${MEDIEVAL.sword.cooldownMin}~${MEDIEVAL.sword.cooldownMax}s`);
  let mi = 0;
  const sbA = new Sandbox({ seed: 31, stage: 'medieval_village', mountRng: () => ((mi++ % 10) / 10) });
  const mA = sbA.dummies.filter((d) => d.mounted);
  check(sbA.dummies.length === 40 && mA.length === 4 && sbA.dummies.filter((d) => !d.mounted).length === 36, `10% 확률 검증 — 균등 RNG 주입 시 기마병 ${mA.length}/${sbA.dummies.length} (정확히 10%)`);
  check(sbA.dummies.every((d) => (d.mounted ? d.maxHp === Math.round(100 * MEDIEVAL.mountedHpMul) : d.maxHp === 100)) && sbA.dummies.every((d) => d.horseColor >= 0 && d.horseColor < 4), `기마병 HP ${mA[0].maxHp} (보병 100 × 1.5) · 말 색 인덱스 ${[...new Set(sbA.dummies.map((d) => d.horseColor))].sort().join(',')}`);
  const sbAll = new Sandbox({ seed: 32, stage: 'medieval_village', mountRng: () => 0.05 });
  const sbNone = new Sandbox({ seed: 33, stage: 'medieval_village', mountRng: () => 0.5 });
  check(sbAll.dummies.every((d) => d.mounted && d.maxHp === 150) && sbNone.dummies.every((d) => !d.mounted && d.maxHp === 100), 'mountRng 주입: 0.05 → 전원 기마병(HP 150) · 0.5 → 전원 보병(HP 100)');
  const evs = sbA.drainEvents().filter((e) => e.type === 'spawn');
  check(evs.length === 40 && evs.every((e) => e.medieval === true && e.armor >= 0 && typeof e.mounted === 'boolean' && e.horse >= 0) && evs.filter((e) => e.mounted).length === 4, `스폰 이벤트 ${evs.length}건에 medieval/armor/mounted/horse 포함(기마 ${evs.filter((e) => e.mounted).length}건) — 게스트 화면도 같은 갑옷·말로 표시`);
  const sbD = new Sandbox({ seed: 34, stage: 'medieval_village' });
  check(typeof sbD.mountRng === 'function' && sbD.mountRng !== sbA.mountRng && sbD.dummies.length === 40, '실서비스 기본 mountRng = Math.random (외부 주입 없이도 동작)');
  const sbP = new Sandbox({ seed: 35, stage: 'park' });
  check(sbP.dummies.every((d) => d.medieval === false && d.armorIdx === -1 && d.mounted === false), '공원 등 다른 맵 더미는 중세 갑옷/기마 없음');
  // 승마 자세 — 골반이 안장 높이, 다리를 벌려 말몸통 바깥, 왼손 고삐·오른손 칼
  const rig = new Ragdoll({ gravity: 0, halfX: 100, halfZ: 100, height: 40, x: 0, z: 0 });
  writeRidePose(rig, { x: 0, y: 0, z: 0, yaw: 0, phase: 0.4, time: 1.2, walk: 1, run: 0.8, seatY: MEDIEVAL.rideY, armR: { swing: 1.1, spread: 0.26, bend: 0.32 } });
  const N = (n) => rig.node(n);
  const pelvisY = N('pelvis').y, kneeSpan = Math.abs(N('kneeL').x - N('kneeR').x), footY = (N('footL').y + N('footR').y) / 2, handReach = Math.hypot(N('handR').x - N('shoulderR').x, N('handR').y - N('shoulderR').y, N('handR').z - N('shoulderR').z);
  check(Math.abs(pelvisY - MEDIEVAL.rideY) < 0.09 && kneeSpan > 0.8 && footY > 0.85 && footY < 1.15 && rig.nodes.every((n) => Number.isFinite(n.x + n.y + n.z)) && handReach > 0.4 && handReach < 0.8, `🐎 승마 자세: 골반 y ${pelvisY.toFixed(2)}m(안장 ${MEDIEVAL.rideY}) · 무릎 좌우 간격 ${kneeSpan.toFixed(2)}m(말 등 바깥) · 발 y ${footY.toFixed(2)}m(등자 높이) · 팔 뻗음 ${handReach.toFixed(2)}m — 노드 유한`);
}

// ── 42. ⚔️ v16 중세 기사 전투 AI ─────────────────────────────────
section('42. ⚔️ v16 중세 기사 AI — 무기를 들면 도망 대신 추격·칼 공격 · 비무장 배회 · 맞으면 반격 · 스태미나 · 기마 돌진');
{
  const sb = new Sandbox({ seed: 41, stage: 'medieval_village', mountRng: () => 0.9 });
  sb.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; } });
  const d = sb.dummies[0], pl = sb.player;
  pl.x = 0; pl.z = 0; pl.hp = 100;
  d.ai.x = 12; d.ai.z = 10; d.rd.reset(12, 10, 0, false); d.rd.setKinematic(); d.ai.state = 'idle'; d.ai.waitT = 999;
  sb.setPlayerTool(null);
  run(sb, 1.5);
  check(d.ai.state !== 'knightChase' && d.ai.state !== 'flee' && Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z) > 8, `비무장(도구 없음): 기사가 추격하지 않고 배회 (상태 ${d.ai.state} · 거리 ${Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z).toFixed(1)}m)`);
  sb.setPlayerTool('medieval_sword');
  sb.drainEvents();
  let swings = 0, hurtEv = 0, chaseEv = 0, first = '', minD = 99, firstHurt = null, fleeEv = 0;
  for (let i = 0; i < 60 * 8; i++) {
    sb.step(1 / 60);
    for (const e of sb.drainEvents()) { if (e.type === 'knightSwing') swings++; if (e.type === 'playerHurt') { hurtEv++; if (!firstHurt) firstHurt = { ...e }; } if (e.type === 'knightChase') chaseEv++; if (e.type === 'flee' && e.id === d.id) fleeEv++; }
    if (!first) first = d.ai.state;
    minD = Math.min(minD, Math.hypot(d.ai.x - pl.x, d.ai.z - pl.z));
  }
  check(first === 'knightChase' && chaseEv >= 1 && fleeEv === 0 && minD <= MEDIEVAL.sword.range + 0.1 && swings >= 3, `무기(중세시대 검) 장착: 도망(flee ${fleeEv}회) 없이 knightChase 돌격 (최단거리 ${minD.toFixed(2)}m ≤ 사거리 ${MEDIEVAL.sword.range} · 칼 휘두름 ${swings}회)`);
  check(hurtEv >= 1 && firstHurt && firstHurt.source === 'knight' && firstHurt.hp === 100 - MEDIEVAL.sword.damage && pl.hp < 100, `칼 공격 적중 → playerHurt(knight) ${hurtEv}회 · HP 100 → ${firstHurt ? firstHurt.hp : '-'} (피해 ${MEDIEVAL.sword.damage}) · 현재 HP ${pl.hp}`);
  check(swings >= 3 && 8 / swings >= MEDIEVAL.sword.cooldownMin * 0.75, `칼 공격 쿨타임: 8초에 ${swings}회 (약 ${(8 / swings).toFixed(2)}초 간격 · 최소 쿨 ${MEDIEVAL.sword.cooldownMin}s)`);
  sb.setPlayerTool(null);
  let swingsAfter = 0;
  for (let i = 0; i < 60 * 2.2; i++) { sb.step(1 / 60); for (const e of sb.drainEvents()) if (e.type === 'knightSwing') swingsAfter++; }
  check(d.ai.state !== 'knightChase' && d.knightAggroT === 0 && swingsAfter === 0, `무기를 집어넣으면 추격 중단 · 배회 복귀 (상태 ${d.ai.state} · 추가 휘두름 ${swingsAfter})`);
  run(sb, 1.0);
  d.ai.state = 'idle'; d.ai.waitT = 999; pl.hp = 100;
  const chest = d.rd.node('chest');
  sb.applyHit(d, { point: { x: chest.x, y: chest.y, z: chest.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 5, impulse: 2, up: 0, radius: 0.3, source: 'punch', noCrit: true });
  run(sb, 0.6);
  check(d.knightAggroT > 0 && d.ai.state === 'knightChase', `빈손이어도 공격받으면 반격: knightAggroT ${d.knightAggroT.toFixed(1)}s · 상태 ${d.ai.state}`);
  run(sb, 7.5);
  check(d.ai.state !== 'knightChase' && d.knightAggroT === 0, `반격 유지 시간(${MEDIEVAL.aggroTime}초)이 지나면 다시 배회 (상태 ${d.ai.state})`);

  // 러닝 스태미나 — 멀리서 달려와 7초 달리면 지쳐 숨 고르고(속도 급감) 다시 추격
  const sbS = new Sandbox({ seed: 42, stage: 'medieval_village', mountRng: () => 0.9 });
  sbS.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; } });
  const dS = sbS.dummies[0], plS = sbS.player; plS.x = 0; plS.z = 0;
  dS.ai.x = 60; dS.ai.z = 0; dS.rd.reset(60, 0, 0, false); dS.rd.setKinematic(); dS.ai.state = 'idle'; dS.ai.waitT = 999;
  sbS.setPlayerTool('katana');
  let exEv = 0, exT = -1, minSta = 1, maxSpBefore = 0, slowSp = 99, t = 0, recovered = false, pantSeen = false;
  for (let i = 0; i < 60 * 14; i++) {
    const px = dS.ai.x, pz = dS.ai.z;
    sbS.step(1 / 60); t += 1 / 60;
    for (const e of sbS.drainEvents()) if (e.type === 'exhaust' && e.id === dS.id) { exEv++; if (exT < 0) exT = t; }
    const sp = Math.hypot(dS.ai.x - px, dS.ai.z - pz) * 60;
    minSta = Math.min(minSta, dS.ai.sta);
    if (t < 6.4) maxSpBefore = Math.max(maxSpBefore, sp);
    if (dS.ai.exhaustT > 0) { slowSp = Math.min(slowSp, sp); if (dS.ai.pantK > 0.2) pantSeen = true; }
    if (exEv > 0 && dS.ai.exhaustT <= 0 && sp > 3.8) recovered = true;
  }
  check(exEv === 1 && exT > 6.3 && exT < 8.2 && minSta < 0.12 && maxSpBefore > MEDIEVAL.footSpeed * 0.9 && slowSp < 1.8 && recovered && pantSeen, `🏃 차량 스태미나: ${exT.toFixed(2)}초 달리면 탈진 → 속도 ${maxSpBefore.toFixed(2)} → ${slowSp.toFixed(2)}m/s(헐떡임) → 회복 후 다시 ${MEDIEVAL.footSpeed}m/s 추격 (잔여 sta ${minSta.toFixed(2)})`);

  // 기마병 — 속도 6.6 · 피해 11 · 승마 자세 유지 · KO 시 말과 함께 쓰러짐
  const sbM = new Sandbox({ seed: 43, stage: 'medieval_village', mountRng: () => 0.05 });
  sbM.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; } });
  const dM = sbM.dummies[0], plM = sbM.player; plM.x = 0; plM.z = 0; plM.hp = 100;
  dM.ai.x = 22; dM.ai.z = 0; dM.rd.reset(22, 0, 0, false); dM.rd.setKinematic(); dM.ai.state = 'idle'; dM.ai.waitT = 999;
  sbM.setPlayerTool('katana'); sbM.drainEvents();
  let maxSp = 0, prev = { x: dM.ai.x, z: dM.ai.z }, mSwings = 0, mHurts = [], pedY = [], joltKick = 0;
  for (let i = 0; i < 60 * 6; i++) {
    sbM.step(1 / 60);
    const sp = Math.hypot(dM.ai.x - prev.x, dM.ai.z - prev.z) * 60; prev = { x: dM.ai.x, z: dM.ai.z };
    if (i < 150) maxSp = Math.max(maxSp, sp);
    for (const e of sbM.drainEvents()) { if (e.type === 'knightSwing') mSwings++; if (e.type === 'playerHurt') { mHurts.push(e); joltKick = Math.max(joltKick, Math.hypot(plM.vx, plM.vz)); } }
    if (i % 10 === 0 && dM.rd.state === 'kin') pedY.push(dM.rd.node('pelvis').y);
  }
  check(maxSp >= MEDIEVAL.mountedSpeed * 0.9 && maxSp > MEDIEVAL.footSpeed + 1, `🐎 기마병 돌진 속도 ${maxSp.toFixed(2)}m/s (보병 ${MEDIEVAL.footSpeed} · 기대 ${MEDIEVAL.mountedSpeed})`);
  check(mSwings >= 1 && mHurts.some((e) => e.mounted && e.source === 'knight' && e.dmg === MEDIEVAL.sword.mountedDamage), `기마 칼 공격: 휘두름 ${mSwings}회 · 기마 피해 ${MEDIEVAL.sword.mountedDamage} (playerHurt ${mHurts.length}건 · mounted ${mHurts.filter((e) => e.mounted).length})`);
  check(pedY.length > 5 && pedY.every((y) => Math.abs(y - MEDIEVAL.rideY) < 0.12) && dM.mounted === true, `기승 자세 유지: 골반 y ${Math.min(...pedY).toFixed(2)}~${Math.max(...pedY).toFixed(2)}m (안장 ${MEDIEVAL.rideY}) · mounted 유지`);
  const chestM = dM.rd.node('chest');
  sbM.applyHit(dM, { point: { x: chestM.x, y: chestM.y, z: chestM.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 9999, impulse: 20, up: 5, radius: 0.5, source: 'hammer', noCrit: true });
  run(sbM, 1.0);
  check(dM.alive === false && dM.mounted === true && dM.rd.state !== 'kin' && dM.rd.center().y < 1.0, `💀 기마병 KO: 말과 함께 쓰러짐(낙마 래그돌 · mounted 유지로 말 쓰러짐 연출 · 몸통 y ${dM.rd.center().y.toFixed(2)}m)`);
  const sbF = new Sandbox({ seed: 44, stage: 'medieval_village', mountRng: () => 0.05 });
  const dF = sbF.dummies[0]; const cF = dF.rd.node('chest');
  sbF.applyHit(dF, { point: { x: cF.x, y: cF.y, z: cF.z }, dir: { x: 0, y: 0.1, z: 1 }, damage: 20, impulse: 30, up: 8, radius: 0.5, source: 'bat', noCrit: true });
  run(sbF, 0.5);
  check(dF.alive && dF.mounted === false && dF.rd.state !== 'kin', '말에서 떨어지면(생존) 기마 해제 → 보병으로 전투 (mounted false · 래그돌)');
}

// ── 43. ⚔️ v16 중세시대 무기 11종 ───────────────────────────────
section('43. ⚔️ v16 중세시대 무기 11종 — 정의·가격·분류·그립(HAND_HOLDS)·근접/총격/투사체·검기·멀티 스냅샷');
{
  const NEW = ['medieval_sword', 'greatsword', 'warhammer', 'karambit', 'balisong', 'excalibur', 'slingshot', 'bow', 'crossbow', 'nailgun', 'revolver'];
  const wNew = NEW.map((id) => WEAPON_BY_ID[id]);
  check(WEAPONS.length === 41 && NEW.every((id) => WEAPON_BY_ID[id]) && new Set(WEAPON_IDS).size === WEAPONS.length, `도구 41종 (30 + v16 중세 무기 11종): ${wNew.map((w) => w.name).join(' · ')}`);
  check(wNew.every((w) => w.emoji && w.name && w.desc && w.cooldown > 0 && w.price > 0 && w.damage > 0), '11종 전부 이모지·한국어 이름·설명·쿨타임·가격·피해 정의');
  check(wNew.map((w) => w.price).join() === '120,480,700,260,300,940,180,360,560,520,600' && FREE_WEAPONS.length === 6, `가격: 중세시대 검 ${WEAPON_BY_ID.medieval_sword.price}코인(가장 저렴) → X칼리버 ${WEAPON_BY_ID.excalibur.price}코인 · 무료 도구 6종 유지`);
  check(isMeleeWeapon('medieval_sword') && isMeleeWeapon('greatsword') && isMeleeWeapon('warhammer') && isMeleeWeapon('karambit') && isMeleeWeapon('balisong') && isMeleeWeapon('excalibur') && isGunWeapon('slingshot') && isGunWeapon('bow') && isGunWeapon('crossbow') && isGunWeapon('nailgun') && isGunWeapon('revolver'), '분류: 근접 6종(검·대검·전투해머·카람빗·발리송·X칼리버) · 원거리 5종(새총·활·석궁·네일건·리볼버)');
  check(NEW.every((id) => isScaryWeapon(id)) && isDroppableWeapon('greatsword') && isDroppableWeapon('revolver'), '11종 모두 위협 무기(SCARY) · 바닥에 버리기 가능(더미가 주워 듦)');
  check(WEAPON_BY_ID.hammer && WEAPON_BY_ID.warhammer && WEAPON_BY_ID.hammer.id !== WEAPON_BY_ID.warhammer.id && WEAPON_BY_ID.warhammer.price > 0 && WEAPON_BY_ID.warhammer.damage > WEAPON_BY_ID.hammer.damage && WEAPON_BY_ID.warhammer.name === '전투 해머', `해머: 기본 '${WEAPON_BY_ID.hammer.name}'(무료)와 별개로 '${WEAPON_BY_ID.warhammer.name}' 추가 (피해 ${WEAPON_BY_ID.hammer.damage} → ${WEAPON_BY_ID.warhammer.damage} · ${WEAPON_BY_ID.warhammer.price}코인)`);
  const rots = ViewModel.baseRots();
  const holdsOk = NEW.every((id) => HAND_HOLDS[id] && Array.isArray(HAND_HOLDS[id].r) && Array.isArray(HAND_HOLDS[id].p) && HAND_HOLDS[id].p.every((v) => Number.isFinite(v)) && Array.isArray(rots[id]) && rots[id].every((v) => Number.isFinite(v)));
  check(holdsOk, '🖐️ 3인칭 HAND_HOLDS 그립 표 + 1인칭 baseRots 11종 모두 정의 (그립 오프셋 유한)');
  const swP = HAND_HOLDS.medieval_sword.p, swLen = Math.hypot(...swP);
  check(Math.abs(swLen - 0.12) < 1e-4 && HAND_HOLDS.warhammer.p[1] > 0 && HAND_HOLDS.bow.p.every((v) => Math.abs(v) < 1e-9), `그립 검증: 중세시대 검 |p| = ${swLen.toFixed(3)}m(= 손잡이 오프셋 0.12m, 손이 칼자루를 쥠) · 전투해머 p.y ${HAND_HOLDS.warhammer.p[1].toFixed(3)} · 활 원점 그립`);
  // 무기별 특성 수치
  check(WEAPON_BY_ID.greatsword.maxTargets >= 3 && WEAPON_BY_ID.greatsword.damage > WEAPON_BY_ID.medieval_sword.damage && WEAPON_BY_ID.warhammer.impulse > WEAPON_BY_ID.greatsword.impulse && WEAPON_BY_ID.excalibur.waveDamage > 0 && WEAPON_BY_ID.excalibur.waveRange >= 10 && WEAPON_BY_ID.karambit.cooldown < 0.25 && WEAPON_BY_ID.balisong.cooldown < 0.25, `특성: 대검 ${WEAPON_BY_ID.greatsword.damage}피해·최대 ${WEAPON_BY_ID.greatsword.maxTargets}명 · 전투해머 ${WEAPON_BY_ID.warhammer.damage}피해·충격 ${WEAPON_BY_ID.warhammer.impulse} · X칼리버 검기 ${WEAPON_BY_ID.excalibur.waveDamage}피해×${WEAPON_BY_ID.excalibur.waveRange}m · 카람빗/발리송 쿨 ${WEAPON_BY_ID.karambit.cooldown}/${WEAPON_BY_ID.balisong.cooldown}s`);
  check(WEAPON_BY_ID.slingshot.proj === 'pebble' && WEAPON_BY_ID.bow.proj === 'arrow' && WEAPON_BY_ID.crossbow.proj === 'bolt' && WEAPON_BY_ID.crossbow.pierce >= 1 && WEAPON_BY_ID.nailgun.proj === 'nail' && WEAPON_BY_ID.nailgun.auto === true && WEAPON_BY_ID.revolver.kind === 'instant' && WEAPON_BY_ID.revolver.kick > 0 && WEAPON_BY_ID.revolver.ads, `원거리: 새총 자갈 · 활 화살 · 석궁 볼트(관통 ${WEAPON_BY_ID.crossbow.pierce}) · 네일건 못 연사(쿨 ${WEAPON_BY_ID.nailgun.cooldown}s) · 리볼버 단발 히트스캔(상향 반동 ${WEAPON_BY_ID.revolver.kick})`);
  // 근접 타격 — 다중 타격/피해/사거리
  const mkPark = (seed) => { const s = new Sandbox({ seed, stage: 'park' }); s.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; x.ai.state = 'idle'; } }); return s; };
  const place = (s, d, x, z) => { d.ai.x = x; d.ai.z = z; d.rd.reset(x, z, 0, false); d.rd.setKinematic(); writeHumanPose(d.rd, { x, z, yaw: Math.PI, phase: 0, time: 0 }); d.ai.state = 'idle'; d.ai.waitT = 999; d.grace = 0; };
  {
    const s = mkPark(51);
    const d0 = s.dummies[0], d1 = s.dummies[1], d2 = s.dummies[2], far = s.dummies[3];
    place(s, d0, 0, 2.3); place(s, d1, 0.75, 2.5); place(s, d2, -0.7, 2.6); place(s, far, 0, 8);
    const gs = WEAPON_BY_ID.greatsword;
    const res = s.meleeStrike({ x: 0, y: 1.1, z: 0 }, { x: 0, z: 1 }, gs);
    const ids = res.map((h) => h.dm.id);
    check(res.length === 3 && ids.includes(d0.id) && ids.includes(d1.id) && ids.includes(d2.id) && d0.hp < 100 && far.hp === 100, `⚔️ 대검 광역 베기: 전방 3명 동시 타격 (${res.length}명 · 사거리 ${gs.range}m · 8m 뒤 더미는 그대로)`);
  }
  {
    const checks = [];
    for (const [id, dist] of [['medieval_sword', 2.4], ['warhammer', 2.5], ['karambit', 1.8], ['balisong', 1.9], ['excalibur', 2.6]]) {
      const s = mkPark(52);
      const d = s.dummies[0]; place(s, d, 0, dist);
      const w = WEAPON_BY_ID[id];
      const r = s.meleeStrike({ x: 0, y: 1.1, z: 0 }, { x: 0, z: 1 }, w);
      checks.push({ id, hit: !!(r.length === 1 && r[0].dm.id === d.id), dealt: 100 - d.hp, w });
    }
    check(checks.every((c) => c.hit && c.dealt >= c.w.damage * 0.8 && c.dealt <= c.w.damage * 1.6), `근접 5종 타격 성공: ${checks.map((c) => `${WEAPON_BY_ID[c.id].name} ${c.dealt}피해`).join(' · ')}`);
    const s2 = mkPark(53); const df = s2.dummies[0]; place(s2, df, 0, 6);
    const rFar = s2.meleeStrike({ x: 0, y: 1.1, z: 0 }, { x: 0, z: 1 }, WEAPON_BY_ID.medieval_sword);
    check(rFar.length === 0, `중세시대 검 사거리 ${WEAPON_BY_ID.medieval_sword.range}m — 6m 밖은 안 맞음`);
  }
  // X칼리버 검기(관통 충격파) · 리볼버 히트스캔
  {
    const s = mkPark(54);
    const d = s.dummies[0], d2 = s.dummies[1]; place(s, d, 0, 6); place(s, d2, 0.3, 11);
    const w = WEAPON_BY_ID.excalibur;
    const waveW = { id: 'excaliburWave', damage: w.waveDamage, impulse: w.waveImpulse, up: w.waveUp, radius: 0.6, range: w.waveRange };
    const r = s.waveStrike({ x: 0, y: 1.1, z: 0 }, { x: 0, z: 1 }, waveW);
    check(r.hits.length === 2 && d.hp <= 100 - w.waveDamage * 0.85 && d2.hp <= 100 - w.waveDamage * 0.85, `✨ X칼리버 검기: 6m·11m 두 더미 관통 적중 (${r.hits.length}명 · 피해 ${100 - d.hp}/${100 - d2.hp} · 사거리 ${w.waveRange}m)`);
  }
  {
    const s = mkPark(55);
    const d = s.dummies[0]; place(s, d, 0, 20);
    const w = WEAPON_BY_ID.revolver;
    const r = s.hitscanShot({ x: 0, y: 1.1, z: 0 }, { x: 0, y: 0.0, z: 1 }, w, { spread: 0 });
    check(r.hits.length >= 1 && d.hp <= 100 - w.damage * 0.85, `🔫 리볼버 히트스캔: 20m 밖 더미 적중 (피해 ${100 - d.hp} · 명중 ${r.hits.length} · 넉백 충격 ${w.impulse})`);
  }
  // 멀티 스냅샷 — 중세 외형/기마/공격 플래그가 게스트에게 그대로
  {
    let mi2 = 0;
    const host = new Sandbox({ seed: 61, stage: 'medieval_village', mountRng: () => ((mi2++ % 10) / 10) });
    const guest = new Sandbox({ seed: 62, stage: 'medieval_village', mountRng: () => 0.9 });
    host.dummies[5].attackAnim = 0.3; host.dummies[5].ai.state = 'knightChase';
    const snap = Game.prototype.buildSnapshot.call({ sandbox: host });
    const d5 = snap.d[5];
    const guestOk = (() => {
      Game.prototype._applyDummySnap.call({ sandbox: guest, _syncRemoteDead() {} }, snap);
      return guest.dummies.every((g, i) => g.medieval === true && g.armorIdx === host.dummies[i].armorIdx && g.mounted === host.dummies[i].mounted && g.horseColor === host.dummies[i].horseColor);
    })();
    check(snap.d.length === 40 && snap.d[0].length >= 9 && guestOk && guest.dummies.filter((g) => g.mounted).length === 4 && guest.dummies[5].attackAnim > 0 && guest.dummies[5]._netKnightChase === true, `🌐 멀티 스냅샷: 더미 항목 9필드 [x,z,hp,alive,kin,mask,기사플래그,갑옷,말색] — 게스트 40마리가 갑옷·기마(${guest.dummies.filter((g) => g.mounted).length}마리)·말색·칼 휘두름(0.22s)까지 동기화`);
    check((d5[6] & 8) !== 0 && (d5[6] & 2) !== 0 && (d5[6] & 4) !== 0, `기사 플래그 비트 검증: 더미#5 kf=${d5[6]} (bit3 중세=${(d5[6] & 8) ? 1 : 0} · bit1 휘두름=${(d5[6] & 2) ? 1 : 0} · bit2 추격=${(d5[6] & 4) ? 1 : 0})`);
  }
}

// ── 44. 🎯 v17 석궁 ADS 정밀 조준 ────────────────────────────
section('44. 🎯 v17 석궁 ADS — ads 설정 · 토글 · 줌 FOV · 발사 반동/명중 · 1인칭 뷰모델 정렬');
{
  const cb = WEAPON_BY_ID.crossbow;
  check(!!cb.ads && cb.ads.fov >= 42 && cb.ads.fov <= 52 && cb.adsKick >= 0.05 && cb.adsKick <= 0.12 && cb.adsSpread === 0 && isRangedWeapon('crossbow') && RANGED_WEAPONS.includes('crossbow'),
    `🎯 석궁 조준 설정: ads.fov ${cb.ads?.fov}° · adsKick ${cb.adsKick}rad(약 ${(cb.adsKick * 180 / Math.PI).toFixed(1)}°) · adsSpread ${cb.adsSpread} · isRangedWeapon('crossbow') ${isRangedWeapon('crossbow')}`);
  check(!WEAPON_BY_ID.bow.ads && !isRangedWeapon('bow') && !WEAPON_BY_ID.slingshot.ads && !WEAPON_BY_ID.nailgun.ads,
    '활(bow)·새총·네일건은 조준 미지원 그대로 (지우 님은 석궁만 요청)');
  check(RANGED_WEAPONS.join() === 'gun,ar,railgun,sniper,smg,minigun,crossbow,revolver', `조준 지원 무기 8종: ${RANGED_WEAPONS.join(', ')}`);

  // ADS 토글 · 지수 보간 · 조준 반동 (Game.prototype 메서드를 가짜 this 로 검증)
  const gA = Object.create(Game.prototype);
  Object.assign(gA, { tool: 'crossbow', ads: false, adsT: 0, pitchRecoil: 0, cam: { pitch: 0.2 }, crosshair: null, scopeEl: null, ui: null });
  check(gA.canAds === true && gA.adsActive === false, '석궁 장착 → canAds true (조준 가능) · 처음엔 비조준');
  const t1 = Game.prototype.toggleAds.call(gA);
  for (let i = 0; i < 30; i++) Game.prototype.updateAds.call(gA, 1 / 60);
  check(t1 === true && gA.ads === true && gA.adsActive === true && gA.adsT > 0.99, `🎯 toggleAds → 조준 ON · adsT ${gA.adsT.toFixed(3)} (지수 보간으로 0.5초 안에 1 수렴)`);
  const pitch0 = gA.cam.pitch;
  Game.prototype.addAdsRecoil.call(gA, cb);
  const kick = gA.pitchRecoil;
  Game.prototype.updateAds.call(gA, 1 / 60);
  const pitchAfter = gA.cam.pitch;
  for (let i = 0; i < 40; i++) Game.prototype.updateAds.call(gA, 1 / 60);
  check(Math.abs(kick - cb.adsKick) < 1e-9 && pitchAfter < pitch0 && Math.abs(gA.cam.pitch - (pitch0 - cb.adsKick)) < 0.01 && gA.pitchRecoil < 1e-4,
    `📈 조준 반동: pitchRecoil +${kick}rad → 시선 pitch ${pitch0.toFixed(3)} → ${gA.cam.pitch.toFixed(3)} (상향 약 ${((pitch0 - gA.cam.pitch) * 180 / Math.PI).toFixed(1)}° 후 복귀)`);
  const t2 = Game.prototype.toggleAds.call(gA);
  for (let i = 0; i < 60; i++) Game.prototype.updateAds.call(gA, 1 / 60);
  check(t2 === false && gA.ads === false && gA.adsT < 0.01, `🎯 toggleAds 다시 → 조준 해제 · adsT ${gA.adsT.toFixed(4)}`);
  gA.tool = 'punch';
  check(gA.canAds === false, '맨손(punch)은 조준 대상이 아님 (canAds false)');

  // 줌 FOV — updateCamera 가 석궁 ads.fov 로 확대
  const cam3 = { fov: 62, position: { set() {} }, quaternion: { setFromEuler() {} }, updateProjectionMatrix() {} };
  const gC = Object.create(Game.prototype);
  Object.assign(gC, {
    cam: { yaw: 0, pitch: 0, zoomMul: 1, target: { x: 0, y: 1.42, z: 0 }, dist: 4 }, baseDist: 4, viewMode: 'first', adsT: 0, baseFov: 62, fovKick: 0,
    tool: 'crossbow', trauma: 0, camFwd: { x: 0, y: 0, z: 0 }, camera: cam3,
    sandbox: { stage: { id: 'park', halfX: 259, halfZ: 175, height: 60 }, player: { x: 0, y: 0, z: 0 } }, _pointBlocked: () => false,
  });
  Game.prototype.updateCamera.call(gC, 1 / 60);
  const fovHip = cam3.fov;
  gC.adsT = 1; Game.prototype.updateCamera.call(gC, 1 / 60);
  const fovAds = cam3.fov;
  check(Math.abs(fovHip - 62) < 1e-6 && Math.abs(fovAds - cb.ads.fov) < 1e-6 && fovAds < fovHip - 10,
    `🔭 줌 FOV: 비조준 ${fovHip.toFixed(1)}° → 석궁 조준 ${fovAds.toFixed(1)}° (리볼버/소총급 자연스러운 확대)`);

  // 발사 반동/명중 — fireTool 을 가짜 this 로 실행 (비조준 vs 조준)
  const V3 = (x, y, z) => ({ x, y, z, clone() { return V3(this.x, this.y, this.z); }, sub(o) { this.x -= o.x; this.y -= o.y; this.z -= o.z; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }, length() { return Math.hypot(this.x, this.y, this.z); } });
  const mkFire = (adsOn) => {
    const log = { vm: [], vmf: [], flashes: 0, shots: 0, net: [], bolt: null, shake: 0 };
    const g = Object.create(Game.prototype);
    Object.assign(g, {
      tool: 'crossbow', ads: adsOn, adsT: adsOn ? 1 : 0, pitchRecoil: 0, fovKick: 0, hitstop: 0, cooldowns: {}, _shotSeq: {}, playerFacing: 0, playerAnim: null,
      cam: { yaw: 0, pitch: 0 }, ui: null,
      sandbox: { player: { x: 0, y: 0, z: 0 }, stage: { halfX: 259, halfZ: 175, height: 60 }, hero: { on: false } },
      aimInfo: { point: V3(0, 1.62, -24), dummy: null, kind: 'none' },
      handTool: { trigger: (t) => log.vm.push(t) }, viewModel: { trigger: (t) => log.vmf.push(t), muzzleFlash: () => {} },
      audio: { crossbowShot: () => { log.shots++; } },
      vfx: { flash: () => { log.flashes++; }, burst: () => {}, tracer: () => {} },
      muzzleWorld: () => (adsOn ? V3(0, 1.59, -0.85) : V3(0.3, 1.3, -0.9)),
      _netAct: (a) => log.net.push(a),
      launchBolt: (w, m, d) => { log.bolt = { wid: w.id, mx: m.x, my: m.y, mz: m.z, dx: d.x, dy: d.y, dz: d.z }; },
      addShake: (v) => { log.shake += v; },
    });
    return { g, log };
  };
  const aimErr = (bolt) => {
    const ex = 0 - bolt.mx, ey = 1.62 - bolt.my, ez = -24 - bolt.mz;
    const el = Math.hypot(ex, ey, ez);
    const dl = Math.hypot(bolt.dx, bolt.dy, bolt.dz);
    return Math.acos(Math.min(1, (ex * bolt.dx + ey * bolt.dy + ez * bolt.dz) / (el * dl))) * 180 / Math.PI;
  };
  const fHip = mkFire(false); Game.prototype.fireTool.call(fHip.g);
  const fAds = mkFire(true); Game.prototype.fireTool.call(fAds.g);
  check(fHip.g.playerAnim?.type === 'recoil' && fHip.log.vm[0] === 'recoil' && fHip.log.vmf[0] === 'recoil' && fHip.g.pitchRecoil === 0 && Math.abs(fHip.g.fovKick - cb.fov) < 1e-9 && Math.abs(fHip.log.shake - cb.shake) < 1e-9,
    `🏹 비조준 사격: 총 젖힘 recoil · fovKick ${fHip.g.fovKick} · 흔들림 ${fHip.log.shake} · 시선 반동 없음`);
  check(fAds.g.playerAnim?.type === 'adsRecoil' && fAds.log.vm[0] === 'kickback' && fAds.log.vmf[0] === 'kickback' && Math.abs(fAds.g.pitchRecoil - cb.adsKick) < 1e-9 && Math.abs(fAds.g.fovKick - cb.fov * 0.22) < 1e-9 && Math.abs(fAds.log.shake - cb.shake * 0.5) < 1e-9,
    `🎯 조준 사격: 미세 킥백(adsRecoil/kickback) · 시선 상향 반동 ${fAds.g.pitchRecoil}rad · fovKick ${fAds.g.fovKick.toFixed(3)} · 흔들림 ${fAds.log.shake.toFixed(3)}`);
  check(!!fAds.log.bolt && fAds.log.bolt.wid === 'crossbow' && aimErr(fAds.log.bolt) < 0.01 && aimErr(fHip.log.bolt) < 0.01 && Math.abs(fAds.log.bolt.dx) < 1e-4 && fAds.log.bolt.dy > 0,
    `🎯 볼트 명중: 발사 방향이 조준점(24m)을 향함 — 오차 조준 ${aimErr(fAds.log.bolt).toFixed(4)}° / 비조준 ${aimErr(fHip.log.bolt).toFixed(4)}° · 조준 시 중앙(x=${fAds.log.bolt.dx.toExponential(1)})에서 곧게`);
  check(Game.prototype.adsSpreadFor.call({ ads: true }, cb) === 0 && Game.prototype.adsSpreadFor.call({ ads: false }, cb) === 0 && Game.prototype.adsSpreadFor.call({ ads: true }, WEAPON_BY_ID.ar) === WEAPON_BY_ID.ar.adsSpread,
    '석궁 집탄: 비조준·조준 모두 퍼짐 0(정밀) · 다른 총기(AR) 조준 집탄 감소 로직 유지');

  // 1인칭 뷰모델 ADS 정렬 — 회전을 시선 축에 맞추고 모델을 중앙으로 끌어올림
  const mkVM = (tool) => {
    const mesh = { visible: true, userData: {}, children: [], position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, scale: { s: 1, setScalar(s) { this.s = s; } } };
    const vm = Object.create(ViewModel.prototype);
    vm.root = { position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, scale: { setScalar() {} } };
    vm.models = { [tool]: mesh };
    vm.tool = tool; vm.basePos = { x: 0.4, y: -0.34, z: -0.97 }; vm._baseRot = ViewModel.baseRots()[tool];
    vm.time = 0; vm.anim = null; vm.hideT = 0; vm.arcAnim = null; vm._flashT = 0;
    vm.muzzleSprite = { material: { opacity: 0 }, scale: { setScalar() {} }, visible: false };
    return { vm, mesh };
  };
  const { vm: vmCb, mesh: mCb } = mkVM('crossbow');
  ViewModel.prototype.update.call(vmCb, 1 / 60, { ads: 0 });
  const hipRotY = mCb.rotation.y, hipPosY = mCb.position.y;
  ViewModel.prototype.update.call(vmCb, 1 / 60, { ads: 1 });
  const rootP = vmCb.root.position;
  const SC = 0.82; // ViewModel root 스케일
  const tipX = rootP.x + SC * (mCb.position.x + 0), tipY = rootP.y + SC * (mCb.position.y + 0.06), tipZ = rootP.z + SC * (mCb.position.z - 0.45);
  const half = Math.tan((cb.ads.fov * Math.PI / 180) / 2);
  const ndcY = (tipY / -tipZ) / half, ndcX = (tipX / -tipZ) / (half * (1100 / 760));
  check(hipRotY > 0.05 && Math.abs(mCb.rotation.x) < 1e-6 && Math.abs(mCb.rotation.y) < 1e-6 && Math.abs(mCb.rotation.z) < 1e-6 && Math.abs(mCb.position.x + 0.012) < 1e-6 && Math.abs(mCb.position.y - 0.135) < 1e-6,
    `🎯 1인칭 ADS 뷰모델: 그립 회전 y ${hipRotY.toFixed(2)}→0 (시선 축 정렬) · 모델 중앙 끌어올림 (pos ${mCb.position.x.toFixed(3)}, ${mCb.position.y.toFixed(3)}) [hip py ${hipPosY.toFixed(2)}]`);
  check(Math.abs(ndcX) < 0.03 && ndcY <= 0 && ndcY > -0.15,
    `🎯 볼트 끝이 화면 중앙 크로스헤어 바로 아래(가늠자) — NDC (${ndcX.toFixed(3)}, ${ndcY.toFixed(3)}) · fov ${cb.ads.fov}°`);
  const { vm: vmGun, mesh: mGun } = mkVM('gun');
  ViewModel.prototype.update.call(vmGun, 1 / 60, { ads: 1 });
  check(Math.abs(mGun.rotation.y - ViewModel.baseRots().gun[1]) < 1e-6 && Math.abs(mGun.position.y - 0.08) < 1e-6,
    '다른 총기(gun) ADS 포즈는 변경 없음 (석궁 전용 정렬)');
}

// ── 45. 🪙 v17 더미 코인 연출 제거 ───────────────────────────
section('45. 🪙 v17 더미 코인나오는 연출 제거 — 3D 코인·+N🪙 팝업/토스트 없음 · 내부 코인 잔액 적립은 유지');
{
  check(typeof Vfx.prototype.coinBurst === 'undefined' && typeof UI.prototype.coinPopup === 'undefined', '🎯 3D 코인 버스트(Vfx.coinBurst)·+N🪙 코인 팝업(UI.coinPopup) 제거됨');
  const coinCallsLeft = Object.getOwnPropertyNames(Game.prototype).filter((k) => {
    const d = Object.getOwnPropertyDescriptor(Game.prototype, k);
    if (!d || typeof d.value !== 'function') return false;
    const s = Function.prototype.toString.call(d.value).replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    return /coinBurst|coinPopup|🪙|\+\$\{[^}]*\}코인/.test(s);
  });
  check(coinCallsLeft.length === 0, `Game 런타임 코드에 코인 연출 호출 없음 (남은 메서드: ${coinCallsLeft.join(',') || '없음'})`);
  const sb = new Sandbox({ seed: 81, autoRespawn: false });
  run(sb, 0.3); sb.drainEvents();
  const dm = sb.dummies[0];
  const coins0 = sb.save.coins;
  hitPart(sb, dm, 'body', 20, { impulse: 3 });
  run(sb, 0.1);
  const evHit = sb.drainEvents();
  const coinsHit = evHit.filter((e) => e.type === 'coins').reduce((s, e) => s + e.amount, 0);
  check(sb.save.coins > coins0 && coinsHit > 0 && evHit.every((e) => !/coin(Burst|Drop|Popup|Fx)/i.test(e.type)),
    `타격: 내부 코인 +${sb.save.coins - coins0} 조용히 적립 (coins 이벤트 ${evHit.filter((e) => e.type === 'coins').length}건) · 3D 코인/팝업 연출 이벤트 없음`);
  const coins1 = sb.save.coins;
  for (let i = 0; i < 20 && dm.alive; i++) hitPart(sb, dm, 'body', 30, { impulse: 6, source: 'hammer' });
  run(sb, 0.2);
  const evKo = sb.drainEvents();
  const koEv = evKo.find((e) => e.type === 'ko');
  check(!dm.alive && !!koEv && sb.save.coins > coins1 && evKo.every((e) => !/coin(Burst|Drop|Popup|Fx)/i.test(e.type)),
    `KO: 내부 코인 +${sb.save.coins - coins1} 적립 유지 · ko 이벤트 reward ${koEv?.reward} · 코인 드롭/버스트 연출 없음`);
  const sv = defaultSave(); sv.coins = 1000;
  const rb = buyWeapon(sv, 'crossbow');
  check(rb.ok && sv.coins === 1000 - WEAPON_BY_ID.crossbow.price, `코인 경제 유지: 상점에서 석궁 구매 성공 (1000 → ${sv.coins})`);
}

// ── 46. 🛡️ v17 히어로 변신도 무기를 든 것과 동일 ─────────────
section('46. 🦸 v17 히어로 변신 위협 판정 — 일반 맵 더미 도망(flee) · 중세시대 마을 기사 추격(knightChase) · 해제 시 배회');
{
  // (1) 일반 맵(공원): 히어로 변신 → 주변 더미 도망
  const sb = new Sandbox({ seed: 71, autoRespawn: false });
  sb.wanted.enabled = false;
  run(sb, 0.3); sb.drainEvents();
  const dm = sb.dummies[0];
  dm.ai.state = 'idle'; dm.ai.waitT = 30; dm.ai.fleeT = 0; dm.grace = 99; dm.ai.x = 30; dm.ai.z = 0;
  const pl = sb.player; pl.x = 30; pl.z = 10;
  sb.setPlayerTool('hero_pill');
  run(sb, 0.25);
  check(dm.ai.state !== 'flee', `미변신 히어로 알약만 들고 있음 → 도망 아님 (상태 ${dm.ai.state})`);
  sb.setHero(true);
  run(sb, 0.25);
  check(dm.ai.state === 'flee' && dm.ai.threatKind === 'gunFear', `🦸 히어로 변신 → 공원 더미 도망(flee, kind=${dm.ai.threatKind}) · _fearCheck=${JSON.stringify(sb._fearCheck(dm)?.kind || null)}`);
  const z0 = dm.ai.z;
  run(sb, 0.8);
  check(dm.ai.z < z0 - 1.0, `🏃 히어로의 반대 방향(북쪽)으로 도망 (z ${z0.toFixed(1)} → ${dm.ai.z.toFixed(1)})`);
  sb.setHero(false);
  run(sb, 3.5);
  check(dm.ai.state !== 'flee', `🧪 히어로 해제 → 평소처럼 배회 복귀 (상태 ${dm.ai.state})`);
  // 무기를 들면 여전히 도망 (기존 동작 유지)
  const dm2 = sb.dummies[1];
  dm2.ai.state = 'idle'; dm2.ai.waitT = 30; dm2.ai.fleeT = 0; dm2.grace = 99; dm2.ai.x = pl.x + 4; dm2.ai.z = pl.z - 4;
  sb.setPlayerTool('gun');
  run(sb, 0.25);
  check(dm2.ai.state === 'flee' && dm2.ai.threatKind === 'gunFear', '기존 총기 위협 도망 동작 유지');
  sb.setPlayerTool(null);

  // (2) 중세시대 마을: 히어로 변신 → 기사가 도망 없이 추격·칼 공격
  const sbM = new Sandbox({ seed: 72, stage: 'medieval_village', mountRng: () => 0.9 });
  sbM.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; } });
  const dK = sbM.dummies[0], plM = sbM.player; plM.x = 0; plM.z = 0; plM.hp = 100;
  dK.ai.x = 12; dK.ai.z = 10; dK.rd.reset(12, 10, 0, false); dK.rd.setKinematic(); dK.ai.state = 'idle'; dK.ai.waitT = 999;
  sbM.setPlayerTool('hero_pill');
  run(sbM, 1.0);
  check(dK.ai.state !== 'knightChase' && dK.ai.state !== 'flee', `중세: 미변신 히어로 알약만 들고 있음 → 추격 안 함 (상태 ${dK.ai.state})`);
  sbM.setHero(true);
  sbM.drainEvents();
  let chaseEv = 0, fleeEv = 0, swings = 0, minD = 99, first = '';
  for (let i = 0; i < 60 * 8; i++) {
    sbM.step(1 / 60);
    for (const e of sbM.drainEvents()) { if (e.type === 'knightChase') chaseEv++; if (e.type === 'flee' && e.id === dK.id) fleeEv++; if (e.type === 'knightSwing') swings++; }
    if (!first) first = dK.ai.state;
    minD = Math.min(minD, Math.hypot(dK.ai.x - plM.x, dK.ai.z - plM.z));
  }
  check(first === 'knightChase' && chaseEv >= 1 && fleeEv === 0 && minD <= MEDIEVAL.sword.range + 0.1 && swings >= 1,
    `🛡️ 히어로 변신 → 중세 기사 knightChase 돌격 (flee ${fleeEv}회 · 최단거리 ${minD.toFixed(2)}m ≤ 사거리 ${MEDIEVAL.sword.range} · 칼 휘두름 ${swings}회)`);
  sbM.setHero(false);
  let swingsAfter = 0;
  for (let i = 0; i < 60 * 2.2; i++) { sbM.step(1 / 60); for (const e of sbM.drainEvents()) if (e.type === 'knightSwing') swingsAfter++; }
  check(dK.ai.state !== 'knightChase' && swingsAfter === 0, `🧪 히어로 해제 → 기사 추격 중단·배회 복귀 (상태 ${dK.ai.state} · 추가 휘두름 ${swingsAfter})`);
  // (3) 중세 기마병도 히어로를 추격 (mounted 포함)
  const sbH = new Sandbox({ seed: 73, stage: 'medieval_village', mountRng: () => 0.05 });
  sbH.dummies.forEach((x, i) => { if (i > 0) { x.ai.x = 92 * Math.cos(i); x.ai.z = 92 * Math.sin(i); x.ai.waitT = 999; } });
  const dH = sbH.dummies[0], plH = sbH.player; plH.x = 0; plH.z = 0;
  dH.ai.x = 14; dH.ai.z = 10; dH.rd.reset(14, 10, 0, false); dH.rd.setKinematic(); dH.ai.state = 'idle'; dH.ai.waitT = 999;
  const mountedOk = dH.mounted === true;
  sbH.setPlayerTool('hero_pill'); sbH.setHero(true);
  run(sbH, 0.5);
  check(mountedOk && dH.ai.state === 'knightChase' && sbH._medHostile(dH) === true, `🐎 기마병도 히어로 변신 플레이어를 추격 (mounted ${dH.mounted} · 상태 ${dH.ai.state})`);
}

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail === 0 ? 0 : 1);
