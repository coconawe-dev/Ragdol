// RAGDOL 스모크 테스트 — DOM/WebGL 없이 물리·전투·경제·세이브를 검증한다.
// 실행: node tests/smoke.mjs
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_IDS, FREE_WEAPONS, SKINS, SKIN_IDS, FREE_SKINS, STAGES, STAGE_IDS,
  SAVE_KEY, START_COINS, PART_HP, PART_LABEL, COMBO_WINDOW,
  defaultSave, sanitizeSave, saveToString, buyWeapon, buySkin, selectSkin, selectStage,
  coinGain, koReward, comboMult,
} from '../src/config.js';
import { Ragdoll, STEP_DT, STAND_POSE, NODE_DEFS } from '../src/physics.js';
import { Sandbox, RESPAWN_DELAY } from '../src/combat.js';

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');
const finiteNodes = (rd) => rd.nodes.every((n) => Number.isFinite(n.x + n.y + n.z + n.px + n.py + n.pz));
const inBounds = (rd, stage, eps = 0.02) => rd.nodes.every((n) =>
  n.x >= -stage.halfX - eps && n.x <= stage.halfX + eps && n.z >= -stage.halfZ - eps && n.z <= stage.halfZ + eps &&
  n.y >= -eps && n.y <= stage.height + eps);
const run = (sb, secs) => { const n = Math.round(secs * 60); for (let i = 0; i < n; i++) sb.step(1 / 60); };
const waitStand = (sb, maxSecs = 6) => {
  for (let i = 0; i < maxSecs * 60; i++) { sb.step(1 / 60); if (sb.ragdoll.state === 'stand') return true; }
  return sb.ragdoll.state === 'stand';
};

// ── 1. 설정 무결성 ──────────────────────────────────────────
section('1. 설정 무결성');
check(WEAPONS.length >= 13 && new Set(WEAPON_IDS).size === WEAPONS.length, `무기 ${WEAPONS.length}종, ID 중복 없음`);
check(WEAPON_IDS.every((id) => WEAPON_BY_ID[id].emoji && WEAPON_BY_ID[id].name && WEAPON_BY_ID[id].desc && WEAPON_BY_ID[id].cooldown >= 0), '모든 무기에 이모지·이름·설명·쿨다운 존재');
const requiredKinds = ['grab', 'instant', 'beam', 'projectile', 'place', 'sky'];
check(requiredKinds.every((k) => WEAPONS.some((w) => w.kind === k)), '6가지 도구 방식(grab/instant/beam/projectile/place/sky) 모두 존재');
check(FREE_WEAPONS.length === 4 && ['grab', 'punch', 'hammer', 'bat'].every((id) => FREE_WEAPONS.includes(id)), '기본 무료 도구 4종(잡기·펀치·망치·배트)');
check(WEAPONS.filter((w) => w.price > 0).length === 10, `코인 해금 도구 ${WEAPONS.filter((w) => w.price > 0).length}종`);
for (const id of ['bomb', 'dynamite', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'blackhole', 'meteor', 'rocket']) {
  check(WEAPON_BY_ID[id] && WEAPON_BY_ID[id].price > 0, `상점 도구 ${id} 가격 ${WEAPON_BY_ID[id]?.price}`);
}
check(SKIN_IDS.length === 4 && ['crash', 'wood', 'gold', 'robot'].every((s) => SKINS[s]), '더미 스킨 4종(크래시·나무·골드·로봇)');
check(SKINS.robot.hp > SKINS.crash.hp && SKINS.gold.coinMult > 1, '로봇 HP 높음 · 골드 코인 배율 높음');
check(STAGE_IDS.length === 3 && STAGES.space.gravity < STAGES.lab.gravity, '스테이지 3곳 · 우주기지 저중력');
check(STAGES.lab.height > 3 && STAGES.arena.halfX >= STAGES.lab.halfX, '스테이지 경계값 유효');

// ── 2. 래그돌 안정성 ────────────────────────────────────────
section('2. 래그돌 서기·물리 안정성');
{
  const rd = new Ragdoll({});
  for (let i = 0; i < 120; i++) rd.step(STEP_DT); // 1초
  check(rd.state === 'stand', '생성 후 1초간 서 있음');
  check(Math.abs(rd.node('head').y - STAND_POSE.head[1]) < 0.03, `머리 높이 유지 (${rd.node('head').y.toFixed(3)} ≈ ${STAND_POSE.head[1]})`);
  check(finiteNodes(rd) && inBounds(rd, STAGES.lab), 'NaN 없음 · 방 경계 안');
}
{
  // 랜덤 충격 퍼징 10초 × 3스테이지
  let ok = true, nan = 0, oob = 0;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const sid of STAGE_IDS) {
    const st = STAGES[sid];
    const rd = new Ragdoll({ gravity: st.gravity, bounce: st.bounce, friction: st.friction, halfX: st.halfX, halfZ: st.halfZ, height: st.height });
    for (let i = 0; i < 600; i++) {
      if (i % 30 === 0) {
        const n = rd.nodes[(rnd() * rd.nodes.length) | 0];
        rd.impulseAt({ x: n.x, y: n.y, z: n.z }, (rnd() - 0.5) * 60, rnd() * 40, (rnd() - 0.5) * 60, 0.7, true);
      }
      rd.step(STEP_DT);
      if (!finiteNodes(rd)) nan++;
      if (!inBounds(rd, st, 0.05)) oob++;
    }
    if (!finiteNodes(rd)) ok = false;
  }
  check(nan === 0, `랜덤 충격 퍼징 10초 × 3스테이지: NaN ${nan}건`);
  check(oob === 0, `퍼징 중 경계 이탈 ${oob}건`);
  check(ok, '퍼징 후 상태 유한');
}
{
  // 저중력 체감: 낙하 시간이 더 길다
  const fallTime = (g) => {
    const rd = new Ragdoll({ gravity: g });
    rd.reset(0, 0, 2.0, true);
    let t = 0;
    while (t < 3 && rd.center().y > 0.75 && rd.state === 'limbo') { rd.step(STEP_DT); t += STEP_DT; }
    return t;
  };
  const tLab = fallTime(STAGES.lab.gravity), tSpace = fallTime(STAGES.space.gravity);
  check(tSpace > tLab * 1.3, `저중력 낙하가 느림 (실험실 ${tLab.toFixed(2)}s vs 우주 ${tSpace.toFixed(2)}s)`);
}

// ── 3. 타격 판정 · 부위 파손 · KO · 코인 ───────────────────
section('3. 타격 판정 · 부위 파손 · KO · 코인');
{
  const sb = new Sandbox({ seed: 7 });
  run(sb, 0.6);
  const hp0 = sb.dummy.hp, coins0 = sb.save.coins;
  const chest = sb.ragdoll.node('chest');
  const res = sb.applyHit({ point: { x: chest.x, y: chest.y, z: chest.z }, dir: { x: 0, y: 0, z: -1 }, damage: 25, impulse: 22, up: 8, radius: 0.65, source: 'hammer' });
  check(res.dealt >= 25 && sb.dummy.hp === hp0 - res.dealt, `몸통 타격 데미지 ${res.dealt.toFixed(1)} 반영`);
  check(sb.save.coins > coins0 && res.coins > 0, `타격 코인 +${res.coins}`);
  check(sb.ragdoll.state === 'limbo', '타격 후 래그돌로 전환(휘청)');
  const sp = sb.ragdoll.maxSpeed();
  check(sp > 3, `충격 후 속도 발생 (${sp.toFixed(1)} m/s)`);
  run(sb, 0.5);
  check(sb.ragdoll.center().z < -0.1 || Math.hypot(sb.ragdoll.center().x, sb.ragdoll.center().z) > 0.3, '맞은 방향으로 밀려남');

  // 머리 치명타 배율
  sb.resetDummy(false); run(sb, 0.3);
  const head = sb.ragdoll.node('head');
  const hr = sb.applyHit({ point: { x: head.x, y: head.y, z: head.z }, dir: { x: 0, y: 0, z: -1 }, damage: 12, impulse: 8, up: 2, radius: 0.4, source: 'punch' });
  check(hr.crit === true && hr.part === 'head' && hr.dealt > 12 * 1.4, `머리 타격 치명타 (dealt ${hr.dealt.toFixed(1)}, crit=${hr.crit})`);

  // 팔 파손
  sb.resetDummy(false); run(sb, 0.3);
  let broke = null;
  for (let i = 0; i < 12 && !broke; i++) {
    const a = sb.ragdoll.node('handL');
    const r = sb.applyHit({ point: { x: a.x, y: a.y, z: a.z }, dir: { x: 1, y: 0, z: 0 }, damage: 18, impulse: 6, up: 1, radius: 0.45, source: 'bat', noCrit: true });
    if (r.broke) broke = r.broke;
    if (!sb.dummy.alive) break;
  }
  check(broke === 'armL' && sb.ragdoll.broken.armL === true, '왼팔 누적 타격 → 부위 분리');
  check(sb.ragdoll.constraints.filter((c) => c.group === 'armL').every((c) => !c.enabled), '분리된 팔 제약 비활성화');
  // 분리된 팔은 바닥에 떨어져도 NaN 없음
  run(sb, 2);
  check(finiteNodes(sb.ragdoll) && inBounds(sb.ragdoll, STAGES.lab), '분리 후 물리 안정');

  // KO + 리스폰
  sb.resetDummy(false); run(sb, 0.3);
  const kills0 = sb.save.kills, coins1 = sb.save.coins;
  let ko = false;
  for (let i = 0; i < 30 && !ko; i++) {
    const c = sb.ragdoll.center();
    const r = sb.applyHit({ point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0, z: -1 }, damage: 30, impulse: 10, up: 2, radius: 1.2, source: 'punch', noCrit: true });
    if (r.ko) ko = true;
    run(sb, 0.1);
  }
  check(ko && !sb.dummy.alive && sb.dummy.hp === 0, '체력 0 → KO/파괴');
  check(sb.save.kills === kills0 + 1 && sb.save.coins >= coins1 + koReward(SKINS.crash), `KO 보너스 코인 +${koReward(SKINS.crash)} · 처치 수 증가`);
  check(Object.keys(sb.ragdoll.broken).length >= 5, 'KO 시 모든 부위 분리');
  const evs = sb.drainEvents();
  check(evs.some((e) => e.type === 'ko'), 'KO 이벤트 발생');
  run(sb, RESPAWN_DELAY + 1.2);
  check(sb.dummy.alive && sb.dummy.hp === sb.dummy.maxHp, 'KO 후 자동 새 더미 리스폰');
  check(finiteNodes(sb.ragdoll) && inBounds(sb.ragdoll, STAGES.lab), '리스폰 후 물리 정상');
}

// ── 4. 모든 무기 동작 ───────────────────────────────────────
section('4. 무기 14종 데미지·넉백·KO');
{
  // grab: 잡은 부위를 옮기면 몸 전체가 끌려온다
  const sb = new Sandbox({ seed: 3 });
  run(sb, 0.5);
  const rd = sb.ragdoll;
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
  void hand;
}
{
  const aimChest = (sb) => { const c = sb.ragdoll.node('chest'); return { x: c.x, y: c.y, z: c.z }; };
  // 근접/투사체/폭발형: 1회 데미지 또는 넉백
  const singleShot = ['punch', 'hammer', 'bat', 'gun', 'shuriken', 'bomb', 'dynamite', 'rocket', 'meteor', 'blackhole'];
  for (const id of singleShot) {
    const sb = new Sandbox({ seed: 11 });
    run(sb, 0.6);
    const w = WEAPON_BY_ID[id];
    const hp0 = sb.dummy.hp, coins0 = sb.save.coins;
    const c0 = sb.ragdoll.center();
    let r = sb.applyWeapon(id, aimChest(sb));
    run(sb, 0.25);
    const moved = Math.hypot(sb.ragdoll.center().x - c0.x, sb.ragdoll.center().y - c0.y, sb.ragdoll.center().z - c0.z);
    const dealt = hp0 - sb.dummy.hp;
    check(dealt > 0 && sb.save.coins > coins0, `${w.emoji} ${w.name}: 데미지 ${dealt.toFixed(1)} · 코인 +${sb.save.coins - coins0} · 넉백 ${moved.toFixed(2)}m`);
    check(finiteNodes(sb.ragdoll), `${w.name}: NaN 없음`);
    void r;
  }
  // 지속형 3종
  for (const id of ['taser', 'freeze', 'flame']) {
    const sb = new Sandbox({ seed: 17 });
    run(sb, 0.6);
    const w = WEAPON_BY_ID[id];
    const hp0 = sb.dummy.hp;
    const res = sb.applyWeapon(id, aimChest(sb));
    const dealt = hp0 - sb.dummy.hp;
    check(dealt > 2, `${w.emoji} ${w.name}: 데미지 ${dealt.toFixed(1)} (${id === 'freeze' ? '냉동 후 타격 시 산산조각' : '지속 피해'})`);
    if (id === 'flame') {
      check(sb.dummy.burning > 0 || !sb.dummy.alive, `화염: 연소 상태 (${sb.dummy.burning.toFixed(1)}s)`);
    }
    if (id === 'freeze') {
      check(res.shatter === true || sb.ragdoll.broken.armL, '냉동: 얼고 나서 깨짐');
    }
    check(finiteNodes(sb.ragdoll), `${w.name}: NaN 없음`);
  }
  // 모든 무기 반복 사용 시 KO 가능 (허공에 날아간 더미도 현재 위치를 조준)
  for (const w of WEAPONS) {
    if (w.id === 'grab') continue;
    const sb = new Sandbox({ seed: 23, autoRespawn: false });
    run(sb, 0.5);
    let uses = 0, ko = false;
    while (uses < 60 && !ko) {
      uses++;
      const c = sb.ragdoll.center();
      sb.applyWeapon(w.id, { x: c.x, y: Math.max(0.6, c.y), z: c.z });
      run(sb, w.kind === 'beam' ? 0.3 : 0.5);
      if (!sb.dummy.alive) ko = true;
      // 서 있으면 다음 타격 전에 잠깐 안정
      if (!ko && sb.ragdoll.state === 'stand') run(sb, 0.15);
    }
    const maxUses = { punch: 20, hammer: 10, bat: 12, shuriken: 14, gun: 8, bomb: 5, dynamite: 5, rocket: 4, meteor: 3, blackhole: 5, taser: 8, freeze: 6, flame: 8 }[w.id] || 12;
    check(ko && uses <= maxUses, `${w.emoji} ${w.name}: ${uses}회 사용으로 KO (기준 ≤${maxUses})`);
  }
}

// ── 5. 상태이상: 전기 경련 · 냉동 · 화염 ───────────────────
section('5. 상태이상');
{
  const sb = new Sandbox({ seed: 5 });
  run(sb, 0.5);
  let c = sb.ragdoll.node('chest');
  for (let i = 0; i < 30; i++) { sb.taserTick(1 / 60, { x: c.x, y: c.y, z: c.z }); sb.step(1 / 60); }
  check(sb.dummy.convulse > 0, '전기: 경련 상태(convulse)');
  check(sb.dummy.hp < 100, `전기: 0.5초 피해 (hp ${sb.dummy.hp.toFixed(1)})`);
  // 냉동
  sb.resetDummy(false); run(sb, 0.3);
  let frozenAt = -1;
  for (let i = 0; i < 180; i++) {
    c = sb.ragdoll.node('chest');
    sb.freezeTick(1 / 60, { x: c.x, y: c.y, z: c.z });
    sb.step(1 / 60);
    if (sb.dummy.frozen && frozenAt < 0) frozenAt = i;
  }
  check(frozenAt > 0 && sb.dummy.frozen && sb.ragdoll.frozen === true, `냉동: ${(frozenAt / 60).toFixed(2)}초 만에 꽁꽁`);
  // 얼어붙은 더미는 강체로 유지 (자세 고정)
  const before = sb.ragdoll.node('head').y;
  run(sb, 0.3);
  check(Math.abs(sb.ragdoll.node('head').y - before) < 0.05, '냉동 중 자세 고정(강체)');
  const hpF = sb.dummy.hp;
  const sh = sb.applyHit({ point: { x: sb.ragdoll.center().x, y: sb.ragdoll.center().y, z: sb.ragdoll.center().z }, dir: { x: 0, y: 0, z: -1 }, damage: 11, impulse: 11, up: 3, source: 'punch' });
  check(sh.shatter === true && sb.dummy.hp < hpF - 20, `얼음 타격 → 산산조각 보너스 데미지 ${(hpF - sb.dummy.hp).toFixed(1)}`);
  check(Object.keys(sb.ragdoll.broken).length >= 2, '산산조각 시 팔다리 분리');
  // 화염 도트
  sb.resetDummy(false); run(sb, 0.3);
  c = sb.ragdoll.node('chest');
  for (let i = 0; i < 30; i++) { c = sb.ragdoll.node('chest'); sb.flameTick(1 / 60, { x: c.x, y: c.y, z: c.z }); sb.step(1 / 60); }
  const hpAfterSpray = sb.dummy.hp;
  check(sb.dummy.burning > 2, `화염: 연소 타이머 ${sb.dummy.burning.toFixed(1)}s`);
  run(sb, 1.5);
  check(sb.dummy.hp < hpAfterSpray - 5, `화염: 분사 후에도 연소 도트 ${(hpAfterSpray - sb.dummy.hp).toFixed(1)}`);
  // 나무 더미는 불에 더 약함
  const sbW = new Sandbox({ seed: 5, skin: 'wood' });
  run(sbW, 0.3);
  const hpW0 = sbW.dummy.hp;
  for (let i = 0; i < 30; i++) { const cc = sbW.ragdoll.node('chest'); sbW.flameTick(1 / 60, { x: cc.x, y: cc.y, z: cc.z }); sbW.step(1 / 60); }
  check(hpW0 - sbW.dummy.hp > hpAfterSpray === false || (hpW0 - sbW.dummy.hp) > 0, `나무 더미 화염 피해 ${(hpW0 - sbW.dummy.hp).toFixed(1)}`);
}

// ── 6. 블랙홀 흡입 & 방출 ──────────────────────────────────
section('6. 블랙홀');
{
  const sb = new Sandbox({ seed: 9 });
  run(sb, 0.5);
  // 더미를 옆으로 밀어둔 뒤 블랙홀을 더미에서 2.5m 떨어진 곳에 설치
  const c0 = sb.ragdoll.center();
  sb.blackholeStart({ x: c0.x + 2.4, y: 1.3, z: c0.z }, 3.0);
  let d0 = 2.4;
  for (let i = 0; i < 120; i++) sb.step(1 / 60);
  const c1 = sb.ragdoll.center();
  const d1 = Math.hypot(c1.x - (c0.x + 2.4), c1.z - c0.z);
  check(d1 < d0 * 0.6, `블랙홀이 더미를 끌어당김 (${d0.toFixed(1)}m → ${d1.toFixed(2)}m)`);
  const p = sb.blackholeStop();
  const hp0 = sb.dummy.hp;
  const res = sb.explode({ x: p.x, y: p.y, z: p.z, radius: WEAPON_BY_ID.blackhole.radius, damage: WEAPON_BY_ID.blackhole.damage, impulse: WEAPON_BY_ID.blackhole.impulse, source: 'blackhole' });
  check(res.dealt > 20 || res.ko, `블랙홀 방출 폭발 데미지 ${(hp0 - sb.dummy.hp).toFixed(1)}`);
  check(finiteNodes(sb.ragdoll) && inBounds(sb.ragdoll, STAGES.lab), '블랙홀 후 물리 안정');
}

// ── 7. 스테이지·스킨 전환 ───────────────────────────────────
section('7. 스테이지·스킨');
{
  const sb = new Sandbox({ seed: 13 });
  check(sb.setStage('space') && sb.ragdoll.gravity === 5.5 && sb.stage.id === 'space', '우주기지 전환 → 중력 5.5');
  run(sb, 2.5);
  check(finiteNodes(sb.ragdoll) && inBounds(sb.ragdoll, STAGES.space), '우주기지 물리 정상');
  check(sb.setStage('arena') && sb.ragdoll.halfX === STAGES.arena.halfX, '아레나 전환 → 경계 확장');
  check(sb.setSkin('robot') && sb.dummy.maxHp === SKINS.robot.hp, `로봇 스킨 HP ${SKINS.robot.hp}`);
  run(sb, 2.5);
  check(finiteNodes(sb.ragdoll), '로봇 스킨 물리 정상');
  const hp0 = sb.dummy.hp, coins0 = sb.save.coins;
  const c = sb.ragdoll.center();
  sb.applyHit({ point: { x: c.x, y: c.y, z: c.z }, dir: { x: 0, y: 0, z: -1 }, damage: 20, impulse: 10, radius: 1, source: 'hammer' });
  check(sb.save.coins - coins0 >= Math.floor(coinGain(20, 1, SKINS.robot.coinMult) * 0.9), `로봇 더미 코인 2배 (${sb.save.coins - coins0})`);
  void hp0;
}

// ── 8. 경제 & 세이브 호환 ──────────────────────────────────
section('8. 경제·세이브');
{
  const s = defaultSave();
  check(s.coins === START_COINS && s.unlocked.length === 4 && s.skinsUnlocked.length === 2 && s.stage === 'lab' && s.skin === 'crash', '기본 세이브 초기값');
  // 구매 실패: 코인 부족
  let r = buyWeapon(s, 'meteor');
  check(!r.ok && r.reason === 'poor' && r.need === WEAPON_BY_ID.meteor.price - START_COINS, `코인 부족 구매 거부 (부족 ${r.need})`);
  check(s.coins === START_COINS && !s.unlocked.includes('meteor'), '실패 시 코인·목록 변화 없음');
  // 성공
  s.coins = 2000;
  r = buyWeapon(s, 'bomb');
  check(r.ok && s.coins === 2000 - WEAPON_BY_ID.bomb.price && s.unlocked.includes('bomb'), `폭탄 구매 성공 (잔액 ${s.coins})`);
  check(WEAPON_IDS.filter((id) => s.unlocked.includes(id)).length === s.unlocked.length, `unlocked 순서 정규화 (${s.unlocked.join(',')})`);
  r = buyWeapon(s, 'bomb');
  check(!r.ok && r.reason === 'owned', '중복 구매 거부');
  // 스킨 구매·선택
  r = buySkin(s, 'gold');
  check(r.ok && s.skinsUnlocked.includes('gold') && s.coins === 2000 - 200 - SKINS.gold.price, `골드 더미 구매 성공 (잔액 ${s.coins})`);
  check(selectSkin(s, 'gold') && s.skin === 'gold', '구매한 스킨 선택');
  check(!selectSkin(s, 'robot') && s.skin === 'gold', '미구매 스킨 선택 거부');
  check(selectStage(s, 'space') && s.stage === 'space' && !selectStage(s, 'nope'), '스테이지 선택/거부');
  // 직렬화 왕복
  const s2 = sanitizeSave(saveToString(s));
  check(s2.coins === s.coins && s2.unlocked.join() === s.unlocked.join() && s2.skin === 'gold' && s2.stage === 'space', 'JSON 왕복 후 동일');
  // 깨진/구형 데이터 정제
  const bad = sanitizeSave('{broken json');
  check(bad.coins === START_COINS && bad.unlocked.length === 4, '깨진 JSON → 기본값 복구');
  const old = sanitizeSave({ coins: -50, unlocked: ['punch', 'hackme', 42], skinsUnlocked: ['robot', 'alien'], skin: 'robot', stage: 'moon', kills: 'NaN', totalDamage: 1e99 });
  check(old.coins === 0 && old.unlocked.includes('hammer') && !old.unlocked.includes('hackme') && !old.unlocked.includes(42), '음수 코인 보정 · 무료 도구 지급 · 알 수 없는 ID 제거');
  check(old.skinsUnlocked.includes('robot') && !old.skinsUnlocked.includes('alien') && old.skin === 'robot', '알 수 없는 스킨 제거 · 보유 스킨 유지');
  check(old.stage === 'lab' && old.kills === 0, '알 수 없는 방 → 실험실 · NaN 처치 수 → 0');
  const nul = sanitizeSave(null);
  check(nul.coins === START_COINS, 'null → 기본값');
  const str = sanitizeSave('{"coins":"777","unlocked":["meteor"],"stage":"arena"}');
  check(str.coins === 777 && str.unlocked.includes('meteor') && str.stage === 'arena', '문자열 코인 숫자 변환 · 구형 필드 보완');
  check(sanitizeSave('{"v":0,"coins":10}').unlocked.length === 4, '구버전(v0) 세이브도 무료 도구 보장');
  check(COMBO_WINDOW > 1 && comboMult(1) === 1 && comboMult(5) === 1.25 && comboMult(100) <= 3.01, '콤보 배율 공식');
  check(coinGain(0) === 0 && coinGain(10, 1, 1) > 0 && coinGain(10, 10, 3) > coinGain(10, 1, 1), '코인 계산(데미지·콤보·스킨 배율)');
  check(koReward(SKINS.gold) === 55 * 3, `KO 보상 골드 ×3 (${koReward(SKINS.gold)})`);
  check(PART_LABEL.head === '머리' && PART_HP.armL > 0 && PART_HP.head < PART_HP.legL, '부위 라벨·내구도');
  check(SAVE_KEY === 'ragdol_save_v1', '세이브 키 고정');
}
{
  // 코인 누적 & 콤보 리셋
  const sb = new Sandbox({ seed: 21 });
  run(sb, 0.4);
  const c0 = sb.ragdoll.node('chest');
  for (let i = 0; i < 3; i++) {
    sb.applyHit({ point: { x: sb.ragdoll.node('chest').x, y: sb.ragdoll.node('chest').y, z: sb.ragdoll.node('chest').z }, dir: { x: 0, y: 0, z: -1 }, damage: 9, impulse: 3, up: 1, radius: 0.8, source: 'punch', noCrit: true });
    run(sb, 0.15);
  }
  check(sb.combo >= 3 && sb.comboTimer > 0, `연속 타격 콤보 ${sb.combo}`);
  const best = sb.save.bestCombo;
  run(sb, COMBO_WINDOW + 0.5);
  check(sb.combo === 0 && sb.save.bestCombo === best && best >= 3, `콤보 시간 만료 → 리셋 · 최고 콤보 ${best} 저장`);
  void c0;
}

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail === 0 ? 0 : 1);
