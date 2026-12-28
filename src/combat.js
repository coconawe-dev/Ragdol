// combat.js — three.js 없이 돌아가는 공원 샌드박스 시뮬레이션 (게임과 테스트가 함께 사용)
// 다수 AI 더미(걷기·절뚝임·기어가기·도망·기절·래그돌) + 플레이어 이동/점프 + 부위별 부상 + 파괴 오브젝트 + 재해
import {
  SKINS, SKIN_LOOKS, STAGES, WEAPON_BY_ID, WEAPONS, PART_HP, INJURY, ZONE_MULT, COMBO_WINDOW,
  PLAYER, DISASTERS, DISASTER_LOCK, SAY_LINES,
  WANTED, UNIT_TYPES, UNIT_ORDER, HELI_TIERS, DINO_SPECIES, SECURITY_KEY_DROP, DINO_WANTED, GIANT, PET_DEFS,
  HERO, HERO_SKILL_BY_ID, HERO_SKILL_IDS, UT_CHARS, UT_BY_ID, UT_IDS, UT, UT_PHASE, DUMMY_STAMINA,
  MEDIEVAL, MEDIEVAL_ARMOR, HORSE_COLORS,
  isScaryWeapon, isGunWeapon, isDroppableWeapon, isMeleeWeapon,
  coinGain, koReward, comboMult, defaultSave, sanitizeSave, wantedStarForScore, unitCountForStar,
} from './config.js?v=17';
import { Ragdoll, STEP_DT, clamp, mulberry32, lerp } from './physics.js?v=17';
import { getLayout, resolveCircle, isCityZone } from './layout.js?v=17';
import { writeHumanPose, writeCrawlPose, writeKneelPose, writeFlailPose, writeRidePose, lerpAngle } from './humanoid.js?v=17';

export const RESPAWN_DELAY = 2.6;  // KO 후 같은 자리에 새 더미가 나타나기까지(초)
// v15: 멀티 동기화 — NPC(지명수배 병력·보안요원·의사) 종류 코드와 지명수배 범인 종류 코드 (스냅샷 인덱스)
export const AGENT_NET_KINDS = ['security', 'doctor', ...UNIT_ORDER];
export const WANTED_CULPRIT_KINDS = ['player', 'dino', 'dummy'];
// v15: 호스트 → 게스트 압축 스냅샷 패킹 (game.buildSnapshot 과 테스트가 같은 함수를 쓴다)
const _n1 = (v) => Math.round((+v || 0) * 10) / 10;
const _n2 = (v) => Math.round((+v || 0) * 100) / 100;
// NPC(지명수배 병력·보안요원·의사) — [id, kindIdx, x, z, yaw, hp, alive, flags]
//   flags: bit0 조준(사격) · bit1 치료(무릎) · bit2 걷기 · bit3 달리기 · bit4 래그돌(호스트 kin 아님)
export function packAgentsSnapshot(sb) {
  return (sb.agents || []).map((a) => {
    const rag = a.alive && a.rd && a.rd.state !== 'kin';
    const c = rag ? a.rd.center() : a.ai;
    const flags = (a.shootT > 0.001 ? 1 : 0) | ((a.kind === 'doctor' && a.docState === 'treat') ? 2 : 0) | ((a.ai.moveAmt || 0) > 0.15 ? 4 : 0) | ((a.ai.runAmt || 0) > 0.45 ? 8 : 0) | (rag ? 16 : 0);
    return [a.id, AGENT_NET_KINDS.indexOf(a.kind), _n1(c.x), _n1(c.z), _n2(a.ai.facing), Math.round(a.hp), a.alive ? 1 : 0, flags];
  });
}
// 헬리콥터 — [id, x, y, z, yaw]
export function packHelisSnapshot(sb) {
  return (sb.helis || []).map((h) => [h.id, _n1(h.x), _n1(h.y), _n1(h.z), _n2(h.yaw)]);
}
// 지명수배 — [score, star, enabled, culpritKindIdx, culpritId]
export function packWantedSnapshot(sb) {
  const w = sb.wanted || {};
  return [_n1(w.score || 0), w.star | 0, w.enabled ? 1 : 0,
    Math.max(0, WANTED_CULPRIT_KINDS.indexOf((w.culprit && w.culprit.kind) || 'player')), (w.culprit && w.culprit.id) ?? -1];
}
// 언더테일 캐릭터 — [id, charIdx, x, z, yaw, hp, maxHp, alive, stIdx(0 idle·1 cast(스킬)·2 dead·3 basic(평타)), castT, castDur, mv(1/0), atkT, atkDur, hitX, hitZ, phase(ph: 샌즈 1/2/3 · 언다인 1/2), shots(평타 탄 수)]
export function packUtSnapshot(sb) {
  return (sb.utChars || []).map((e) => [e.id, Math.max(0, UT_IDS.indexOf(e.charId)), _n1(e.x), _n1(e.z), _n2(e.yaw), Math.round(e.hp), Math.round(e.maxHp || e.def?.hp || 0), e.alive ? 1 : 0,
    e.alive ? (e.state === 'cast' ? 1 : e.state === 'basic' ? 3 : 0) : 2, _n2(e.castT || 0), _n2(e.castDur || 0), (e.moveAmt || 0) > 0.15 ? 1 : 0,
    _n2(e.atkT || 0), _n2(e.atkDur || 0), _n1(e.atkHitX ?? e.x), _n1(e.atkHitZ ?? e.z), e.phase || 1, e.atkShots || 1, e.basicCount || 0]);
}
export const CORPSE_TIME = 6.0;    // KO 시체가 남아 있는 시간(초)
// ── 원거리 LOD ───────────────────────────────────────────
// 플레이어와 이 거리보다 멀고 '평온한'(포즈=kin · 기절/냉동/연소/경련 없음) 더미는
// AI·포즈 갱신을 LOD_FAR_INTERVAL 간격으로 솎아낸다. 가까운 더미는 매 프레임 그대로 풀 갱신.
// 피격·폭발·블랙홀·토네이도로 래그돌(limbo)이 되거나 상태이상에 걸리면 거리와 무관하게 즉시 풀 활성화된다.
export const LOD_FAR_DIST = 68;
export const LOD_FAR_INTERVAL = 0.1;
export const LOD_NEAR_DIST = 30;   // v9.1: 30m 밖 조용한 더미는 2프레임에 한 번만
// (110m 밖은 0.25초 간격으로 더 크게 솎아낸다)
export const LOD_FAR2_DIST = 110;
const STA = DUMMY_STAMINA;   // v15: 일반 더미 달리기 스태미나 상수
// ── 넘어짐 vs 움찔 ─────────────────────────────────────────
// 이 크기(충격량 벡터 크기 = √(impulse² + up²)) 미만의 약한 타격은 더미를 넘어뜨리지 않고
// 서서 움찔(플린치)만 하게 한다. 강한 무기·폭발·재해는 이 값 이상이라 그대로 래그돌로 넘어진다.
export const TOPPLE_IMPULSE = 18;
export const FLINCH_TIME = 0.36;   // 움찔 지속 시간(초)
export const DISMEMBER_GROUPS = ['head', 'armL', 'armR', 'legL', 'legR'];

const _tmpDir = { x: 0, y: 0, z: 0 };
function norm3(x, y, z) { const l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; }
// v9: 거인 등 비율이 큰 더미의 포즈 노드를 (cx, 0, cz) 기준으로 sc 배 확대
function scaleKinPose(rd, cx, cz, sc) {
  if (sc === 1) return;
  for (const n of rd.nodes) {
    n.x = cx + (n.x - cx) * sc; n.y *= sc; n.z = cz + (n.z - cz) * sc;
    n.px = n.x; n.py = n.y; n.pz = n.z;
  }
}
// v9: 무서운 무기를 든 플레이어·탈출 공룡에게서 도망치는 감지 거리
export const FEAR_DIST_GUN = 15;
export const FEAR_DIST_MELEE = 13;
export const FEAR_DIST_DINO = 20;

export class Sandbox {
  constructor(opts = {}) {
    this.save = opts.save ? sanitizeSave(opts.save) : defaultSave();
    this.rng = mulberry32(opts.seed ?? 20261225);
    this.stage = STAGES[opts.stage ?? this.save.stage] || STAGES.park;
    this.layout = getLayout(this.stage.id);
    this.obstacles = this.layout.obstacles;
    this.petHouses = this.layout.petHouses || []; // v11: 거인의 집 고양이 집 · 강아지 집 (소환 패드 포함)
    this.skin = SKINS[opts.skin ?? this.save.skin] || SKINS.crash;
    this.autoRespawn = opts.autoRespawn !== false;
    this.autoGetUp = true;
    this.events = [];
    this.acc = 0;
    this.time = 0;
    this.combo = 0; this.comboTimer = 0; this.bestCombo = 0; this.kills = this.save.kills || 0;
    this.dummies = []; this._nextId = 1;
    this.grabbedId = -1;
    const ps = this.layout.playerStart || { x: 0, z: 0 };
    this.player = {
      x: ps.x, z: ps.z, y: 0, vy: 0, vx: 0, vz: 0, speed: 0, facing: Math.PI,
      onGround: true, jumpQueued: false, radius: PLAYER.radius, hp: 100,
    };
    this.moveInput = { x: 0, z: 0 };
    this.breakables = this.layout.breakables.map((b) => ({ ...b, alive: true }));
    this.hazards = this.layout.hazards || [];
    this.lions = [];
    this.playerHazard = null;
    this._initHazards();
    this.fields = []; // 토네이도 { type, x, z, radius, pull, spin, lift, age, dur, seed }
    this._bh = null;  // 블랙홀
    this.pendingMeteors = [];
    this.disasterCd = { tornado: 0, meteor: 0, blackhole: 0 };
    this.disasterLock = 0;
    // ── v6: 특수 인물(경찰·군인·의사·보안요원) · 공룡 · 우리/게이트 · 열쇠 · 헬기 · 지명수배 ──
    this.agents = [];        // kind: 'police'|'swat'|'soldier'|'special'|'usforce'|'doctor'|'security'
    this.dinos = [];
    this.pets = [];          // v11: 거대 고양이 · 거대 개 (거인의 집 전용)
    this._petId = 0;
    this.utChars = [];       // v13: 언더테일 캐릭터 소환 목록 (언더테일 스테이지 전용)
    this._utId = 0;
    // v14: 멀티플레이 게스트 — 공룡·펫 상태는 호스트 스냅샷이 기준(로컬 AI 이동 중지, 스냅샷 보간)
    this.dinoRemote = false; this.petRemote = false;
    // v15: 멀티플레이 게스트 — 지명수배 병력·보안요원·의사(agents) · 헬기 · 지명수배 · 언더테일 캐릭터도 호스트 스냅샷이 기준
    this.agentRemote = false; this.utRemote = false;
    this.gates = [];
    this.helis = [];
    this.keyDrops = []; this.keys = 0; this._keyId = 1;
    this.wanted = { enabled: this._wantedEffective(), score: 0, star: 0, quietT: 0, culprit: { kind: 'player', id: -1, t: -99 } };
    this._docCd = 0;
    this._guardQueue = [];
    this._dinoScanT = 0;
    // ── v9: 7칸 인벤토리 연계 · 더미끼리 싸우기 · 바닥에 버린 총 · 거인 소환 · 공룡 HP/경찰 출동 ──
    this.playerTool = null;               // 플레이어가 현재 든 도구 (무서운 무기 감지용)
    this.dummyBrawl = this.save.dummyBrawl === true;
    // v16: 중세시대 마을 — 기마병 10% 확률 주입용 RNG (기본 Math.random, 테스트에서 주입 가능) · 플레이어 피격 전역 간격
    this.mountRng = typeof opts.mountRng === 'function' ? opts.mountRng : Math.random;
    this._knightHitGrace = 0;
    this.droppedWeapons = []; this._weaponId = 1; this._weaponClaimT = 0;
    this.dinoThreat = 0; this._dinoWantedAcc = 0;
    // ── v12: 히어로 알약 변신 · 스킬 6종 · 파괴된 도시 건물 ──
    this.destroyedBuildings = new Set();
    this.hero = {
      on: false, fly: false, flyUp: false, flyDown: false, action: null, t: 0, dur: 0, hitDone: false,
      dir: { x: 0, z: 1 }, facing: 0, targetId: -1, thrownId: -1, lock: false, hits: 0, ko: false,
      cds: Object.fromEntries(HERO_SKILL_IDS.map((id) => [id, 0])),
      laserOn: false, laserT: 0, barrageNext: 0, barrageCount: 0, phase: '', thrown: false, slamDone: false, slamX: 0, slamZ: 0, apexY: 0, grabEv: false,
    };
    this._spawnInitial();
    this._initSpecial();
  }

  // 모든 사람형 개체 (일반 더미 + 특수 인물) — 무기·폭발·물리 등 타격 대상 순회용
  allHumans() { return this.agents.length ? this.dummies.concat(this.agents) : this.dummies; }

  // ── 무대(월드) 설정 ─────────────────────────────────────────
  _world() {
    const st = this.stage;
    return {
      gravity: st.gravity, bounce: st.bounce, friction: st.friction,
      halfX: st.halfX, halfZ: st.halfZ, height: st.height, obstacles: this.obstacles,
    };
  }
  _initHazards() {
    this.lions = [];
    for (const h of this.hazards) {
      if (h.type !== 'lion') continue;
      this.lions.push({
        id: this.lions.length + 1, hx: h.x, hz: h.z, hw: h.hw, hd: h.hd,
        x: h.x - 1.8, z: h.z + 1.8, yaw: 0.6, state: 'patrol', tx: h.x, tz: h.z, waitT: 0.8,
        targetId: -1, targetPlayer: false, biteCd: 0, roarT: 0, pounce: 0, phase: 0, anim: 'idle',
      });
    }
  }
  dummyCount() { return this.stage.dummyCount ?? 6; }
  aliveCount() { let n = 0; for (const d of this.dummies) if (d.alive) n++; return n; }

  _freshDummy(x, z, opts = {}) {
    const skin = opts.skin || this.skin;
    const sc = opts.scale ?? 1;
    // v16: ⚔️🏰 중세시대 마을 — 일반 더미는 중세 갑옷+칼을 들고, 10% 확률로 말을 탄 기마병 (HP ×1.5)
    const med = opts.medieval !== undefined ? !!opts.medieval : (!!this.stage.medieval && (opts.kind || 'civilian') === 'civilian');
    let armorIdx = -1, mounted = false, horseColor = 0;
    let hpBase = opts.hp ?? skin.hp;
    if (med) {
      armorIdx = opts.armorIdx !== undefined ? (opts.armorIdx | 0) : ((this.rng() * MEDIEVAL_ARMOR.length) | 0);
      mounted = opts.mounted !== undefined ? !!opts.mounted : (this.mountRng() < MEDIEVAL.mountChance);
      horseColor = opts.horseColor !== undefined ? (opts.horseColor | 0) : ((this.rng() * HORSE_COLORS.length) | 0);
      hpBase = Math.round(hpBase * (mounted ? MEDIEVAL.mountedHpMul : MEDIEVAL.footHpMul));
    }
    const rd = new Ragdoll({ ...this._world(), x, z, scale: sc });
    rd.setWorld(this._world());
    rd.setKinematic();
    const seed = this.rng() * 10;
    const dm = {
      id: this._nextId++, alive: true, hp: hpBase, maxHp: hpBase, skin, skinId: skin.id, rd,
      medieval: med, armorIdx, mounted, horseColor, knightCd: med ? (0.4 + this.rng() * 0.6) : 0.5, knightAggroT: 0, knightHitDone: true, knightSwings: 0,
      kind: opts.kind || 'civilian', city: !!opts.city, docTargetId: -1, docState: '', treatT: 0, shootT: 0, fireCd: 0, leaveT: 0,
      docCd: 0, docSeen: 0, homeIdx: opts.homeIdx ?? -1, respawnT: 0,
      partDmg: { head: 0, body: 0, armL: 0, armR: 0, legL: 0, legR: 0 },
      partState: { head: 'normal', body: 'normal', armL: 'normal', armR: 'normal', legL: 'normal', legR: 'normal' },
      freeze: 0, freezeHold: 0, frozen: false, frozenTime: 0, burning: 0, convulse: 0, shake: 0,
      faint: 0, flinch: 0, flinchDir: { x: 0, z: 0 }, joltT: 0, joltDur: 0.28, joltAmt: 0, joltF: 1, joltS: 0, koTimer: 0, corpseT: 0, hitFlash: 0, spawnAnim: opts.drop ? 1 : 0, grace: opts.grace ?? 0.9,
      hurtTimer: 0, dropIn: !!opts.drop, spawnDrop: !!opts.drop, wasRagdoll: false, fleeAfterGetup: false, threatX: 0, threatZ: 0,
      lodFar: false, lodAcc: 0, lodSkip: false,
      hz: null, hzTick: 0, iceT: 0, onIce: false, slideVx: 0, slideVz: 0,
      lastImpact: new Float64Array(16).fill(-10), lastAnyImpact: -10,
      // v9: 거인 · 총 든 더미 · 더미끼리 싸우기 · 먹히는 중
      scale: sc, isGiant: !!opts.giant, gunId: null, gunCd: 0, fetchWeaponId: -1, brawlTargetId: -1, brawlScanT: 0,
      attackCd: 0, attackAnim: 0, beingEaten: false, eatShrink: 1, lastStepPhase: 0, heldByDino: 0,
      // v10: 거인 전투 AI — 도망 금지 · 잡고 던지기 스킬 · 피격 시 공격자 기억
      giantCd: 0, giantT: 0, giantPhase: '', giantGrabId: -1, giantTargetId: -1, giantTargetKind: '', giantAttacker: null,
      ai: {
        state: 'idle', tx: x, tz: z, waitT: 0.25 + this.rng() * 1.6, phase: this.rng() * 6.28,
        facing: this.rng() * 6.28, x, z, moveAmt: 0, runAmt: 0, look: 0, fleeT: 0,
        threatX: 0, threatZ: 0, threatKind: '', sayCd: 0.4 + this.rng(), seed, stuckT: 0, wasRagdoll: false, city: !!opts.city,
        // v15: 달리기 스태미나(1=가득) · 지침 남은 시간(초, >0 이면 지침) · 가쁜 숨 포즈 보간(0..1)
        sta: 1, exhaustT: 0, pantK: 0,
      },
    };
    writeHumanPose(rd, { x, z, yaw: dm.ai.facing, phase: dm.ai.phase, time: 0 });
    scaleKinPose(rd, x, z, sc);
    if (this._bh) rd.attractors.push(this._bh.at);
    if (opts.drop) {
      const lift = Math.min(2.6, this.stage.height - 3.0);
      for (const n of rd.nodes) { n.y += lift; n.px = n.x; n.py = n.y + 0.0035; n.pz = n.z; }
      rd.state = 'limbo'; rd.stillTime = 0; rd.autoGetUp = true;
      dm.grace = Math.max(dm.grace, 1.3);
    }
    return dm;
  }

  // 초기·리셋 스폰: 후보 지점을 시드 RNG로 섞어 최소 간격을 두고 고르므로
  // 광장 둘레·근거리·산책로·외곽 링에 골고루(플레이어 바로 주변에도 보이게) 배치된다.
  _pickSpawns(n, minGap = 3.0, playerClear = 2.6, pts = null) {
    const pts0 = pts || this.layout.spawns;
    if (!pts0.length) return [];
    const pl = this.player;
    const cand = pts0.filter((p) => Math.hypot(p.x - pl.x, p.z - pl.z) >= playerClear);
    for (let i = cand.length - 1; i > 0; i--) {
      const j = (this.rng() * (i + 1)) | 0;
      const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
    }
    const chosen = [];
    for (const gap of [minGap, 1.6, 0]) {
      for (const p of cand) {
        if (chosen.length >= n) break;
        if (chosen.includes(p)) continue;
        if (gap > 0 && chosen.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < gap)) continue;
        chosen.push(p);
      }
      if (chosen.length >= n) break;
    }
    let k = 0;
    while (chosen.length < n) {
      const p = pts0[k % pts0.length]; k++;
      chosen.push({ x: p.x + (this.rng() - 0.5) * 2, z: p.z + (this.rng() - 0.5) * 2 });
    }
    return chosen;
  }

  _spawnInitial() {
    const n = this.dummyCount();
    const cityStage0 = !!this.stage.cityStage;
    const chosen = cityStage0 ? this._pickSpawns(n, 2.4, 0, this.layout.citySpawns || []) : this._pickSpawns(n);
    for (const p of chosen) {
      const res = resolveCircle(p.x, p.z, 0.6, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
      const dm = this._freshDummy(res.x, res.z, { grace: 1.0, city: cityStage0 });
      this.dummies.push(dm);
      this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: false, initial: true, city: cityStage0, medieval: dm.medieval, armor: dm.armorIdx, mounted: dm.mounted, horse: dm.horseColor });
    }
    // 🏙️ 도시 사람들 (도시 구역에만 산다 · city=true → 도시에서 KO 시 지명수배 상승)
    const cn = this.stage.cityPeople || 0;
    if (cn > 0) {
      const cpts = this.layout.citySpawns || [];
      const chosenC = this._pickSpawns(cn, 2.4, 0, cpts);
      for (const p of chosenC) {
        const res = resolveCircle(p.x, p.z, 0.6, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
        const dm = this._freshDummy(res.x, res.z, { grace: 1.0, city: true });
        this.dummies.push(dm);
        this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: false, initial: true, city: true });
      }
    }
  }

  // ── v6: 공룡 우리 / 게이트 / 공룡 / 보안요원 초기화 (park 스테이지 전용) ──
  _initSpecial() {
    for (const p of this.pets) this.events.push({ type: 'petGone', id: p.id, kind: p.kind, stage: true });
    this.agents.length = 0; this.dinos.length = 0; this.gates.length = 0; this.helis.length = 0; this.pets.length = 0;
    this.keyDrops.length = 0; this.keys = 0; this._guardQueue.length = 0;
    this.wanted.score = 0; this.wanted.star = 0; this.wanted.quietT = 0;
    this.wanted.enabled = this._wantedEffective();
    this.dinoThreat = 0; this._dinoWantedAcc = 0;
    const L = this.layout;
    if (!L.pens || !L.pens.length) return;
    for (const g0 of L.gates) {
      if (g0.obstacle) g0.obstacle.enabled = true;
      this.gates.push({ penIdx: g0.penIdx, speciesId: g0.speciesId, locked: !!g0.locked, x: g0.x, z: g0.z, outX: g0.outX, outZ: g0.outZ, open: false, obstacle: g0.obstacle });
    }
    const spById = Object.fromEntries(DINO_SPECIES.map((s) => [s.id, s]));
    for (const pen of L.pens) {
      const sp = spById[pen.speciesId] || DINO_SPECIES[0];
      const count = sp.count || 1;
      for (let k = 0; k < count; k++) {
        const ox = count > 1 ? (k - (count - 1) / 2) * 2.2 : 0;
        const oz = count > 1 ? ((k % 2) * 2 - 1) * 1.6 : 0;
        const hx = clamp(pen.cx + ox, pen.x0 + 2.5, pen.x1 - 2.5), hz = clamp(pen.cz + oz, pen.z0 + 2.5, pen.z1 - 2.5);
        this.dinos.push({
          id: this.dinos.length + 1, sp, speciesId: sp.id, name: sp.name, penIdx: pen.idx, locked: !!pen.locked,
          x: hx, z: hz, yaw: Math.PI * (k % 2), tx: hx, tz: hz, homeX: hx, homeZ: hz, state: 'pen',
          phase: this.rng() * 6.28, anim: 'idle', biteT: 0, eatT: 0, targetId: -1, preyId: -1, scanT: 0, waitT: 1 + this.rng() * 2,
          gateStep: 0, scale: sp.scale, speed: sp.speed, eatDur: sp.eat || 2.2, roarT: 0,
          // v9: 공룡 체력·피격·사망·먹이 삼킴 · 랩터 할퀴기
          hp: sp.hp ?? 500, maxHp: sp.hp ?? 500, alive: true, hitFlash: 0, deadT: 0, slashT: 0, slashOnly: !!sp.slashOnly,
          eatPhase: 0, lastHurtT: -10, deathSide: this.rng() < 0.5 ? 1 : -1,
          // v10: 종별 고유 스킬 상태 — 쿨타임 · 발동 중 애니메이션 · 잡기(D-렉스)
          skillCd: 2 + this.rng() * 2.5, skillId: null, skillT: 0, skillDur: 0, skillHit: false, skillPhase: 0,
          grabPreyId: -1, skillCount: 0, skillHits: 0,
        });
      }
    }
    // 보안요원 배치 (보안요원 초소·쥬라기 공원 순찰) — v15: 게스트는 호스트 스냅샷의 NPC 목록으로 맞추므로 로컬 생성하지 않는다
    const gs = L.guardSpawns || [];
    if (!this.agentRemote) for (let i = 0; i < gs.length; i++) this._spawnAgent('security', 'security', gs[i].x, gs[i].z, { homeIdx: i });
  }

  // 특수 인물(경찰·군인·의사·보안요원) 생성 — 일반 더미와 같은 래그돌·부상 시스템을 쓴다
  _spawnAgent(kind, lookId, x, z, opts = {}) {
    if (this.agentRemote) return null;   // v15: 게스트는 로컬에 NPC 를 새로 만들지 않는다 (호스트 스냅샷 전용)
    const look = SKIN_LOOKS[lookId] || SKIN_LOOKS.police;
    const hp = opts.hp ?? look.hp ?? 100;
    const res = resolveCircle(x, z, 0.45, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
    const dm = this._freshDummy(res.x, res.z, { grace: 0.6, hp, skin: look, kind, homeIdx: opts.homeIdx ?? -1 });
    dm.ai.waitT = 9;
    if (kind === 'doctor') { dm.docTargetId = opts.targetId ?? -1; dm.docState = 'run'; }
    if (UNIT_TYPES[kind]) { dm.fireCd = 0.8 + this.rng() * 0.8; dm.unitDef = UNIT_TYPES[kind]; }
    if (kind === 'security') { dm.ai.waitT = 0.5 + this.rng() * 1.5; dm.patrolIdx = (opts.homeIdx ?? 0) % Math.max(1, (this.layout.guardWaypoints || []).length); }
    this.agents.push(dm);
    this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: look.id, drop: false, agent: kind });
    return dm;
  }

  _removeAgent(dm) {
    const i = this.agents.indexOf(dm);
    if (i >= 0) this.agents.splice(i, 1);
    this.events.push({ type: 'remove', id: dm.id, x: dm.ai.x, z: dm.ai.z, agent: dm.kind });
  }

  // ── 전체 리셋 / 스킨·맵 전환 ─────────────────────────────────
  resetAll(opts = {}) {
    const drop = opts.drop !== false;
    this._restoreBuildings(); // v12: 히어로 진심 펀치로 무너뜨린 도시 건물 원상 복구
    this._heroCancel();
    this.clearUtChars(); // v13: 언더테일 소환 캐릭터 정리 (스테이지 전환·리셋)

    for (const dm of this.dummies) this.events.push({ type: 'remove', id: dm.id, x: dm.rd.center().x, z: dm.rd.center().z });
    this.dummies.length = 0;
    for (const a of this.agents) this.events.push({ type: 'remove', id: a.id, x: a.ai.x, z: a.ai.z });
    // 블랙홀·토네이도·예약 운석 정리
    if (this._bh) this.blackholeStop();
    this.fields.length = 0; this.pendingMeteors.length = 0;
    this._bh = null;
    for (const b of this.breakables) { b.alive = true; b.hp = b.maxHp; }
    this.combo = 0; this.comboTimer = 0;
    this._knightHitGrace = 0;
    this.grabbedId = -1;
    // v9: 바닥에 버린 총 정리 · 총을 들고 있던 더미의 총 해제
    for (const w of this.droppedWeapons) this.events.push({ type: 'weaponGone', id: w.id });
    this.droppedWeapons.length = 0;
    this.hazards = this.layout.hazards || [];
    this.playerHazard = null;
    this._initHazards();
    const ps = this.layout.playerStart || { x: 0, z: 0 };
    Object.assign(this.player, { x: ps.x, z: ps.z, y: 0, vx: 0, vz: 0, vy: 0, speed: 0, onGround: true, jumpQueued: false, facing: Math.PI, hp: 100 });
    this.moveInput.x = 0; this.moveInput.z = 0;
    this.events.push({ type: 'resetAll', x: ps.x, z: ps.z, drop });
    // 새 더미들 (떨어져 등장)
    const n = this.dummyCount();
    const cityStage = !!this.stage.cityStage;
    const chosen = cityStage ? this._pickSpawns(n, 2.4, 0, this.layout.citySpawns || []) : this._pickSpawns(n);
    for (let i = 0; i < n; i++) {
      const p = chosen[i] || { x: 0, z: 0 };
      const jx = p.x + (this.rng() - 0.5) * 1.2, jz = p.z + (this.rng() - 0.5) * 1.2;
      const res = resolveCircle(jx, jz, 0.6, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
      const dm = this._freshDummy(res.x, res.z, { drop: true, city: cityStage });
      this.dummies.push(dm);
      this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: true, city: cityStage, medieval: dm.medieval, armor: dm.armorIdx, mounted: dm.mounted, horse: dm.horseColor });
    }
    const cn = this.stage.cityPeople || 0;
    if (cn > 0) {
      const chosenC = this._pickSpawns(cn, 2.4, 0, this.layout.citySpawns || []);
      for (let i = 0; i < cn; i++) {
        const p = chosenC[i];
        const jx = p.x + (this.rng() - 0.5) * 1.2, jz = p.z + (this.rng() - 0.5) * 1.2;
        const res = resolveCircle(jx, jz, 0.6, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
        const dm = this._freshDummy(res.x, res.z, { drop: true, city: true });
        this.dummies.push(dm);
        this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: true, city: true });
      }
    }
    // 공룡·게이트·보안요원·지명수배도 처음 상태로
    this._initSpecial();
  }

  setSkin(skinId) {
    if (!SKINS[skinId]) return false;
    this.skin = SKINS[skinId];
    this.resetAll({ drop: true });
    this.events.push({ type: 'skin', skin: skinId });
    return true;
  }

  setStage(stageId) {
    if (!STAGES[stageId]) return false;
    this._restoreBuildings(); // v12: 이전 맵에서 무너뜨린 건물 되돌리기 (레이아웃 캐시 공유)
    this.stage = STAGES[stageId];
    this.layout = getLayout(stageId);
    this.obstacles = this.layout.obstacles;
    // v16 수정: 맵을 바꾸면 그 맵의 파괴 소품(나무 통·상자·가판대 등)으로 교체 — 이전 맵 소품이 남아 있던 문제
    this.breakables = this.layout.breakables.map((b) => ({ ...b, alive: true }));
    this.petHouses = this.layout.petHouses || [];
    this.resetAll({ drop: true });
    this.events.push({ type: 'stage', stage: stageId });
    return true;
  }

  // v9: 플레이어가 든 도구 통지 (무서운 무기 감지) · 더미끼리 싸우기 토글
  setPlayerTool(id) { this.playerTool = id || null; }
  setDummyBrawl(on) {
    const en = !!on;
    this.dummyBrawl = en; this.save.dummyBrawl = en;
    for (const dm of this.dummies) {
      if (!dm.alive || dm.kind !== 'civilian') continue;
      if (!en && dm.ai.state === 'brawl') { dm.ai.state = 'idle'; dm.ai.waitT = 0.2 + this.rng() * 0.5; }
      dm.brawlTargetId = -1; dm.brawlScanT = 0;
    }
    this.events.push({ type: 'brawlToggle', on: en });
  }

  // ── 플레이어 입력 ────────────────────────────────────────────
  setMoveInput(x, z) { this.moveInput.x = x; this.moveInput.z = z; }
  requestJump() { this.player.jumpQueued = true; }

  _updatePlayer(dt) {
    const pl = this.player, P = PLAYER;
    const hero = !!(this.hero && this.hero.on);
    // v12: 히어로 공중 콤보 시퀀스 중 — 플레이어 위치는 _updateHero 가 직접 제어
    if (hero && this.hero.lock) {
      pl.vx = 0; pl.vz = 0; pl.vy = 0; pl.speed = 0; pl.jumpQueued = false;
      pl.onGround = pl.y <= 0.001;
      return;
    }
    let ix = this.moveInput.x, iz = this.moveInput.z;
    const l = Math.hypot(ix, iz);
    if (l > 1) { ix /= l; iz /= l; }
    const has = l > 0.02;
    const flying = hero && this.hero.fly;
    const spd = flying ? HERO.flySpeed : P.speed * (hero ? HERO.speedMul : 1);
    const tvx = has ? ix * spd : 0, tvz = has ? iz * spd : 0;
    if (flying) {
      // ── v12: 히어로 비행 — 중력 해제, 이동 방향 비행 + 상승·하강(flyUp/flyDown) ──
      const acc = 36 * dt;
      const dvx = tvx - pl.vx, dvz = tvz - pl.vz; const dl = Math.hypot(dvx, dvz);
      if (dl <= acc || dl < 1e-6) { pl.vx = tvx; pl.vz = tvz; } else { pl.vx += (dvx / dl) * acc; pl.vz += (dvz / dl) * acc; }
      const want = (this.hero.flyUp ? 1 : 0) - (this.hero.flyDown ? 1 : 0);
      const tvy = want * HERO.flySpeedY;
      pl.vy += (tvy - pl.vy) * Math.min(1, dt * 7);
      const maxY = Math.max(3, this.stage.height - 1.6);
      pl.y = clamp(pl.y + pl.vy * dt, 0, maxY);
      if (pl.y <= 0 && pl.vy < 0) pl.vy = 0;
      pl.onGround = pl.y <= 0.001;
      let nx = pl.x + pl.vx * dt, nz = pl.z + pl.vz * dt;
      if (pl.y > HERO.flyClearY) {
        // 이 높이 위로 날면 건물·나무 등을 넘어 자유롭게 비행
        nx = clamp(nx, -this.stage.halfX + 1.2, this.stage.halfX - 1.2); nz = clamp(nz, -this.stage.halfZ + 1.2, this.stage.halfZ - 1.2);
      } else {
        const res = resolveCircle(nx, nz, P.radius, this.obstacles, this.stage.halfX - 0.5, this.stage.halfZ - 0.5);
        nx = res.x; nz = res.z;
      }
      pl.x = nx; pl.z = nz; pl.speed = Math.hypot(pl.vx, pl.vz); pl.jumpQueued = false;
      return;
    }
    if (this._playerOnIce && pl.onGround) {
      // 얼음판: 가속·정지가 아주 느려져 쭈욱 미끄러진다
      const k = Math.min(1, dt * 1.5);
      pl.vx += (tvx - pl.vx) * k; pl.vz += (tvz - pl.vz) * k;
    } else {
      const acc = pl.onGround ? P.accel : P.airAccel;
      const dvx = tvx - pl.vx, dvz = tvz - pl.vz;
      const dl = Math.hypot(dvx, dvz), step = acc * dt;
      if (dl <= step || dl < 1e-6) { pl.vx = tvx; pl.vz = tvz; }
      else { pl.vx += (dvx / dl) * step; pl.vz += (dvz / dl) * step; }
    }
    if (pl.onGround && pl.jumpQueued) { pl.vy = hero ? HERO.jumpVel : P.jumpVel; pl.onGround = false; }
    pl.jumpQueued = false;
    if (!pl.onGround || pl.y > 0) {
      pl.vy -= P.gravity * dt;
      pl.y += pl.vy * dt;
      if (pl.y <= 0) { pl.y = 0; pl.vy = 0; pl.onGround = true; }
    }
    const nx = pl.x + pl.vx * dt, nz = pl.z + pl.vz * dt;
    const res = resolveCircle(nx, nz, P.radius, this.obstacles, this.stage.halfX - 0.5, this.stage.halfZ - 0.5);
    if (dt > 0) {
      const mvx = (res.x - pl.x) / dt, mvz = (res.z - pl.z) / dt;
      if (Math.abs(mvx) < Math.abs(pl.vx) - 0.01) pl.vx = mvx;
      if (Math.abs(mvz) < Math.abs(pl.vz) - 0.01) pl.vz = mvz;
    }
    pl.x = res.x; pl.z = res.z;
    pl.speed = Math.hypot(pl.vx, pl.vz);
  }

  // ── 부상 시스템 ──────────────────────────────────────────────
  partMax(dm, part) {
    const base = PART_HP[part] || 50;
    const scale = Math.max(0.6, dm.maxHp / 100) * (dm.scale || 1);
    const skinMul = dm.skinId === 'robot' ? 1.7 : dm.skinId === 'wood' ? 1.15 : 1;
    return base * scale * skinMul;
  }

  partStatus(dm, part) {
    if (part !== 'body' && dm.rd.broken[part]) return 'destroyed';
    const r = (dm.partDmg[part] || 0) / this.partMax(dm, part);
    // v8: 부위 내구도가 다 닳아도 자동 분리·파괴되지 않는다 → '골절'까지만 (분리(destroyed)는 절단 무기로 베어낸 경우만)
    if (part === 'body') return r >= INJURY.fracture ? 'fractured' : r >= INJURY.bruise ? 'bruised' : 'normal';
    if (r >= INJURY.fracture) return 'fractured';
    if (r >= INJURY.bruise) return 'bruised';
    return 'normal';
  }

  _refreshPartState(dm, part, node, opts = {}) {
    let nw = this.partStatus(dm, part);
    if (part === 'head' && dm.rd.broken.head) nw = 'destroyed';
    const prev = dm.partState[part];
    if (nw === prev) return false;
    dm.partState[part] = nw;
    const c = dm.rd.center();
    this.events.push({
      type: 'injury', id: dm.id, part, prev, state: nw,
      x: node ? node.x : c.x, y: (node ? node.y : c.y) + 0.25, z: node ? node.z : c.z,
    });
    if (!opts.silent && nw === 'fractured') {
      const kind = part.startsWith('leg') ? 'leg' : part.startsWith('arm') ? 'arm' : 'head';
      this._say(dm, kind, undefined, true);
      if (part === 'head' && dm.alive && !dm.frozen && !opts.noFaint) this._faint(dm, 2.3 + this.rng() * 1.0);
    }
    return true;
  }

  _faint(dm, secs) {
    if (!dm.alive || dm.frozen) return;
    const c = dm.rd.center();
    if (dm.faint <= 0) {
      dm.faint = secs;
      this.events.push({ type: 'faint', id: dm.id, x: c.x, y: c.y + 0.6, z: c.z });
      this._say(dm, 'faint', undefined, true);
    } else dm.faint = Math.max(dm.faint, secs);
    dm.rd.wake();
  }

  resetPartDmg(dm) {
    for (const k of Object.keys(dm.partDmg)) dm.partDmg[k] = 0;
    for (const k of Object.keys(dm.partState)) dm.partState[k] = 'normal';
  }

  // ── 말풍선 / 도망 ────────────────────────────────────────────
  _say(dm, kind, textOverride, force = false) {
    if (!force && dm.ai.sayCd > 0) return;
    const lines = SAY_LINES[kind];
    if (!lines || !lines.length) return;
    const text = textOverride || lines[(this.rng() * lines.length) | 0];
    dm.ai.sayCd = 1.7 + this.rng() * 1.7;
    const c = dm.rd.center();
    this.events.push({ type: 'say', id: dm.id, text, kind, x: c.x, y: c.y + 0.95, z: c.z });
  }

  // ── v16: ⚔️🏰 중세시대 마을 기사 AI ───────────────────────────
  //   플레이어가 무기(버리고 들 수 있는 무기류) 또는 v17 히어로 변신 상태면 → 도망가지 않고 추격·칼 공격
  //   빈손·구급상자·히어로 알약(미변신)처럼 비전투 상태면 → 평소처럼 배회 (맞으면 aggroTime 동안 반격)
  _medArmed() { return !!(this.stage && this.stage.medieval && (isDroppableWeapon(this.playerTool) || (this.hero && this.hero.on))); }
  _medHostile(dm) { return !!(dm && dm.medieval && (this._medArmed() || (dm.knightAggroT || 0) > 0)); }
  _knightProvoke(dm, tx, tz, opts = {}) {
    if (!dm.medieval || dm.isGiant || !dm.alive || dm.frozen) return false;
    const ai = dm.ai, rd = dm.rd;
    if (rd.state !== 'kin' && rd.state !== 'stand') { dm.fleeAfterGetup = true; dm.threatX = tx; dm.threatZ = tz; return true; }
    if (dm.faint > 0) { dm.fleeAfterGetup = true; dm.threatX = tx; dm.threatZ = tz; return true; }
    if (ai.state === 'flee') { ai.fleeT = 0; ai.threatKind = ''; }
    if (ai.state !== 'knightChase') {
      ai.state = 'knightChase'; ai.stuckT = 0; ai.moveAmt = 0; ai.runAmt = 0;
      if (!opts.silent) this._say(dm, 'knight');
      this.events.push({ type: 'knightChase', id: dm.id, x: ai.x, z: ai.z, mounted: !!dm.mounted });
    }
    return true;
  }
  // 기사 칼 타격 판정 — 휘두르기 모션의 hitAt 시점에 호출된다
  _knightStrike(dm, o = {}) {
    const S = MEDIEVAL.sword, pl = this.player, ai = dm.ai;
    const dx = pl.x - ai.x, dz = pl.z - ai.z;
    const dist = Math.hypot(dx, dz) || 1e-3;
    const fx = Math.sin(ai.facing), fz = Math.cos(ai.facing);
    const dot = (dx * fx + dz * fz) / dist;
    const range = (o.mounted ? S.mountedRange : S.range) + 0.35;
    let hit = false;
    const hx = ai.x + fx * Math.min(dist, range - 0.2), hz = ai.z + fz * Math.min(dist, range - 0.2);
    if (dist <= range && dot >= Math.cos(S.arc)) {
      if ((this._knightHitGrace || 0) <= 0) {
        const dmg = o.mounted ? S.mountedDamage : S.damage;
        pl.hp = Math.max(5, (pl.hp ?? 100) - dmg);
        const kn = (o.mounted ? S.mountedKnock : S.knock) / Math.max(0.5, Math.min(1.5, dist * 0.6));
        pl.vx += (dx / dist) * kn; pl.vz += (dz / dist) * kn;
        if (o.mounted && S.mountedUp > 0) { pl.vy = Math.max(pl.vy || 0, S.mountedUp); pl.onGround = false; }
        this._knightHitGrace = MEDIEVAL.hitGrace;
        this.events.push({ type: 'playerHurt', source: 'knight', hp: pl.hp, x: pl.x, z: pl.z, mounted: !!o.mounted, dmg });
        hit = true;
      }
    }
    this.events.push({ type: 'knightHit', id: dm.id, hit, x: hx, y: 1.15, z: hz, yaw: ai.facing, mounted: !!o.mounted });
    return hit;
  }

  flee(dm, tx, tz, opts = {}) {
    if (!dm.alive || dm.frozen) return;
    if (dm.isGiant) return; // v10: 거인은 도망치지 않는다 — 맞으면 오히려 공격자를 향해 싸운다
    // v16: 중세 기사는 플레이어가 무기를 들었거나(또는 맞아 반격 중이면) 도망 대신 추격 반격 (화염만은 예외)
    if (dm.medieval && opts.kind !== 'burn' && this._medHostile(dm)) { this._knightProvoke(dm, tx, tz, opts); return; }
    dm.threatX = tx; dm.threatZ = tz;
    const rd = dm.rd;
    if (rd.state !== 'kin' && rd.state !== 'stand') { dm.fleeAfterGetup = true; return; }
    if (dm.faint > 0) { dm.fleeAfterGetup = true; return; }
    const ai = dm.ai;
    const was = ai.state;
    ai.threatX = tx; ai.threatZ = tz;
    ai.state = 'flee';
    ai.threatKind = opts.kind || '';
    ai.fleeT = Math.max(ai.fleeT, opts.dur || (2.6 + this.rng() * 2.0));
    if (was !== 'flee' && !opts.silent) this._say(dm, opts.kind || 'flee');
    if (was !== 'flee') this.events.push({ type: 'flee', id: dm.id });
  }

  _alertNear(x, z, radius, silentChance = 0.5) {
    for (const dm of this.dummies) {
      if (!dm.alive || dm.frozen) continue;
      const d = Math.hypot(dm.ai.x - x, dm.ai.z - z);
      if (d < radius) this.flee(dm, x, z, { silent: this.rng() < silentChance });
    }
  }

  // ── AI 이동 ──────────────────────────────────────────────────
  _pickWaypoint(dm) {
    const ai = dm.ai;
    const wps = (ai.city && this.layout.cityWaypoints && this.layout.cityWaypoints.length) ? this.layout.cityWaypoints : this.layout.waypoints;
    const maxR = ai.state === 'walk' ? (dm.partState.legL === 'fractured' && dm.partState.legR === 'fractured' ? 7 : (ai.city ? 22 : 14)) : 14;
    let best = null, bestScore = -1;
    for (let k = 0; k < 10; k++) {
      const p = wps[(this.rng() * wps.length) | 0];
      if (!p) continue;
      const d = Math.hypot(p.x - ai.x, p.z - ai.z);
      if (d < 2.4 || d > maxR) continue;
      const score = this.rng();
      if (score > bestScore) { bestScore = score; best = p; }
    }
    if (!best) best = wps[(this.rng() * wps.length) | 0] || { x: 0, z: 0 };
    ai.tx = best.x; ai.tz = best.z; ai.stuckT = 0;
  }

  _moveAI(dm, dirX, dirZ, speed, dt, wide = false) {
    const ai = dm.ai;
    const sc = dm.scale || 1;
    const lim = 1.2 + 0.5 * sc;
    const colR = (wide ? 0.66 : 0.42) * sc; // v16: 말을 탄 기사는 더 넓은 충돌 반경
    const halfX = this.stage.halfX - lim, halfZ = this.stage.halfZ - lim;
    let mx = dirX, mz = dirZ;
    // 장애물 회피 스티어링 (원기둥 + 상자 건물·울타리)
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (o.enabled === false) continue;
      const or = o.box ? Math.min(7, Math.hypot(o.hw, o.hd) * 0.8) : o.r;
      const ox = ai.x - o.x, oz = ai.z - o.z;
      const rr = or + 1.25 * sc;
      if (Math.abs(ox) > rr || Math.abs(oz) > rr) continue;
      const d = Math.hypot(ox, oz);
      if (d < rr && d > 1e-3) {
        const w = (rr - d) / rr;
        mx += (ox / d) * w * 2.0; mz += (oz / d) * w * 2.0;
      }
    }
    // 다른 더미와 겹치지 않게
    for (const od of this.dummies) {
      if (od === dm || !od.alive || od.rd.state !== 'kin') continue;
      const minD = 1.05 + 0.5 * ((od.scale || 1) - 1) * 0.5;
      const dx = ai.x - od.ai.x, dz = ai.z - od.ai.z;
      if (Math.abs(dx) > minD + 0.3 || Math.abs(dz) > minD + 0.3) continue;
      const d = Math.hypot(dx, dz);
      if (d < minD && d > 1e-3) { mx += (dx / d) * (minD - d) * 1.8; mz += (dz / d) * (minD - d) * 1.8; }
    }
    // 경계 근처면 안쪽으로
    if (ai.x > halfX - 1.2) mx -= (ai.x - (halfX - 1.2)) * 1.2;
    if (ai.x < -halfX + 1.2) mx -= (ai.x + (halfX - 1.2)) * 1.2;
    if (ai.z > halfZ - 1.2) mz -= (ai.z - (halfZ - 1.2)) * 1.2;
    if (ai.z < -halfZ + 1.2) mz -= (ai.z + (halfZ - 1.2)) * 1.2;
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const nx = ai.x + mx * speed * dt, nz = ai.z + mz * speed * dt;
    const res = resolveCircle(nx, nz, colR, this.obstacles, this.stage.halfX - 0.8 * sc, this.stage.halfZ - 0.8 * sc);
    const movedX = res.x - ai.x, movedZ = res.z - ai.z;
    const moved = Math.hypot(movedX, movedZ);
    ai.x = res.x; ai.z = res.z;
    if (moved > 1e-5) ai.facing = lerpAngle(ai.facing, Math.atan2(movedX, movedZ), Math.min(1, dt * 8));
    return moved;
  }

  // ── 위험지대: 용암 · 산성 · 얼음 · 사자 ──────────────────────
  _updateHazards(dt) {
    if (!this.hazards || !this.hazards.length) { this._playerOnIce = false; this.playerHazard = null; return; }
    const pl = this.player;
    if (pl.hp === undefined) pl.hp = 100;
    let onIceP = false, inCorr = false;
    this.playerHazard = null;

    for (const h of this.hazards) {
      if (h.type === 'lava' || h.type === 'acid') {
        const isLava = h.type === 'lava';
        const pdx = pl.x - h.x, pdz = pl.z - h.z;
        if (pdx * pdx + pdz * pdz < h.r * h.r) {
          inCorr = true; this.playerHazard = h.type;
          pl.hp = Math.max(5, pl.hp - (isLava ? 20 : 14) * dt); // 플레이어는 즉사하지 않는다
        }
        for (const dm of this.allHumans()) {
          if (!dm.alive) continue;
          if (dm.frozen) continue;
          const c = dm.rd.center();
          const dx = c.x - h.x, dz = c.z - h.z;
          if (dx * dx + dz * dz > h.r * h.r) continue;
          dm.hz = h.type; dm.hzTick = (dm.hzTick || 0) + dt;
          const rd = dm.rd;
          if (rd.state === 'kin' || rd.state === 'stand') {
            // 들어가면 펄펄! 래그돌로 쓰러지며 튀어 오른다 (용암은 더 세게)
            rd.wake(); dm.wasRagdoll = true; dm.ai.moveAmt = 0; dm.ai.state = 'idle';
            rd.addVelocity((this.rng() - 0.5) * 2.5, isLava ? 4.4 : 2.2, (this.rng() - 0.5) * 2.5);
            this.events.push({ type: 'hazardTick', zone: h.type, id: dm.id, x: c.x, y: c.y, z: c.z, enter: true });
          }
          if (dm.hzTick >= 0.25) {
            dm.hzTick = 0;
            if (isLava) {
              dm.burning = Math.max(dm.burning, 1.5);
              this._damageDirect(dm, 44 * 0.25, 'body', { source: 'lava', noCombo: true });
            } else {
              this._damageDirect(dm, 30 * 0.25, 'body', { source: 'acid', noCombo: true });
              dm.convulse = Math.max(dm.convulse, 0.25);
            }
            this.events.push({ type: 'hazardTick', zone: h.type, id: dm.id, x: c.x, y: c.y, z: c.z });
          }
        }
      } else if (h.type === 'ice') {
        const pdx = pl.x - h.x, pdz = pl.z - h.z;
        if (pdx * pdx + pdz * pdz < h.r * h.r) { onIceP = true; }
        for (const dm of this.allHumans()) {
          if (!dm.alive) continue;
          const c = dm.rd.center();
          const dx = c.x - h.x, dz = c.z - h.z;
          const within = dx * dx + dz * dz < h.r * h.r;
          dm.rd.friction = within ? 0.02 : this.stage.friction; // 얼음 위에서는 마찰력 급감 → 쭈욱 미끄러짐
          if (!within) { dm.onIce = false; dm.iceT = 0; continue; }
          if (dm.rd.state === 'kin') {
            if (!dm.onIce) {
              dm.onIce = true;
              const f = dm.ai.facing;
              dm.slideVx = Math.sin(f) * 2.6 + (this.rng() - 0.5) * 0.8; dm.slideVz = Math.cos(f) * 2.6 + (this.rng() - 0.5) * 0.8;
            }
            dm.iceT += dt;
            const res = resolveCircle(dm.ai.x + dm.slideVx * dt, dm.ai.z + dm.slideVz * dt, 0.42, this.obstacles, this.stage.halfX - 0.8, this.stage.halfZ - 0.8);
            dm.ai.x = res.x; dm.ai.z = res.z;
            dm.slideVx *= (1 - 0.5 * dt); dm.slideVz *= (1 - 0.5 * dt);
            if (dm.iceT > 2.2) dm.freeze = Math.max(dm.freeze, Math.min(0.85, (dm.iceT - 2.2) * 0.22)); // 오래 있으면 서서히 얼어붙음
          } else {
            dm.onIce = true;
          }
        }
      } else if (h.type === 'lion') {
        this._updateLion(h, dt);
      }
    }
    this._playerOnIce = onIceP;
    if (!inCorr) pl.hp = Math.min(100, pl.hp + (this.wanted.star > 0 ? 2.5 : 14) * dt); // 위험지대 밖에서는 서서히 회복 (지명수배 중에는 회복이 느려짐)
  }

  _updateLion(h, dt) {
    const pl = this.player;
    const inZone = (x, z, pad = 0) => Math.abs(x - h.x) <= h.hw + pad && Math.abs(z - h.z) <= h.hd + pad;
    for (const lion of this.lions) {
      lion.biteCd = Math.max(0, lion.biteCd - dt);
      lion.roarT = Math.max(0, lion.roarT - dt);
      lion.pounce = Math.max(0, lion.pounce - dt);
      let tgt = null, td = 1e9;
      for (const dm of this.allHumans()) {
        if (!dm.alive) continue;
        const c = dm.rd.center();
        if (!inZone(c.x, c.z, 0.6)) continue;
        const d = Math.hypot(c.x - lion.x, c.z - lion.z);
        if (d < td) { td = d; tgt = { x: c.x, z: c.z, dm }; }
      }
      const pd = Math.hypot(pl.x - lion.x, pl.z - lion.z);
      if (inZone(pl.x, pl.z, 0.3) && pd < td && pd < 26) { tgt = { x: pl.x, z: pl.z, player: true }; td = pd; }
      if (tgt) {
        if (lion.state !== 'chase') {
          lion.state = 'chase';
          if (lion.roarT <= 0) { lion.roarT = 1.3; this.events.push({ type: 'lionRoar', id: lion.id, x: lion.x, z: lion.z }); }
        }
        lion.targetId = tgt.dm ? tgt.dm.id : -1; lion.targetPlayer = !!tgt.player;
        const dx = tgt.x - lion.x, dz = tgt.z - lion.z, dl = Math.hypot(dx, dz) || 1;
        lion.yaw = lerpAngle(lion.yaw, Math.atan2(dx, dz), Math.min(1, dt * 10));
        if (dl > 1.15) { lion.x += (dx / dl) * 7.2 * dt; lion.z += (dz / dl) * 7.2 * dt; lion.anim = 'run'; }
        else lion.anim = 'pounce';
        lion.x = clamp(lion.x, h.x - h.hw - 0.4, h.x + h.hw + 0.4);
        lion.z = clamp(lion.z, h.z - h.hd - 0.4, h.z + h.hd + 0.4);
        if (dl <= 1.8 && lion.biteCd <= 0) {
          lion.biteCd = 1.35; lion.pounce = 0.32;
          this.events.push({ type: 'lionPounce', id: lion.id, x: lion.x, z: lion.z, hit: true });
          if (tgt.dm) {
            const c = tgt.dm.rd.center();
            this.applyHit(tgt.dm, {
              point: { x: c.x, y: c.y, z: c.z }, dir: { x: dx / dl, y: 0.32, z: dz / dl },
              damage: 34, impulse: 34, up: 12, radius: 0.9, source: 'lion', alwaysTopple: true,
              fromX: lion.x, fromZ: lion.z, alertRadius: 0,
            });
            this._say(tgt.dm, 'pain', undefined, true);
          } else if (tgt.player) {
            pl.vx += (dx / dl) * 9.5; pl.vz += (dz / dl) * 9.5; pl.vy = Math.max(pl.vy, 4.2); pl.onGround = false;
            pl.hp = Math.max(5, pl.hp - 18);
            this.playerHazard = 'lion';
            this.events.push({ type: 'playerHurt', source: 'lion', hp: pl.hp, x: pl.x, z: pl.z });
          }
        }
      } else {
        lion.state = 'patrol';
        lion.waitT -= dt;
        if (lion.waitT <= 0) {
          lion.waitT = 1.2 + this.rng() * 2.2;
          lion.tx = h.x + (this.rng() * 2 - 1) * (h.hw - 1.2);
          lion.tz = h.z + (this.rng() * 2 - 1) * (h.hd - 1.2);
        }
        const dx = lion.tx - lion.x, dz = lion.tz - lion.z, dl = Math.hypot(dx, dz);
        if (dl > 0.3) { lion.yaw = lerpAngle(lion.yaw, Math.atan2(dx, dz), Math.min(1, dt * 5)); lion.x += (dx / dl) * 1.7 * dt; lion.z += (dz / dl) * 1.7 * dt; lion.anim = 'walk'; }
        else lion.anim = 'idle';
      }
      lion.phase += dt * (lion.anim === 'run' ? 11 : lion.anim === 'walk' ? 5.5 : 1.5);
    }
  }

  // ═════════════════════ v9: 무서운 무기·공룡 공포 · 더미끼리 싸우기 · 총 줍기 ═════════════════════
  _nearestEscapedDino(x, z, maxDist = 999) {
    let best = null, bd = maxDist;
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen' || dn.state === 'escape') continue;
      const dd = Math.hypot(dn.x - x, dn.z - z);
      if (dd < bd) { bd = dd; best = dn; }
    }
    return best;
  }

  // 무서운 무기를 든 플레이어 · 탈출한 공룡 감지 → 겁에 질려 도망칠 위협
  _fearCheck(dm) {
    if (dm.isGiant) return null;
    const pl = this.player, ai = dm.ai;
    const wt = this.playerTool;
    const heroOn = !!(this.hero && this.hero.on); // v17: 히어로 변신 상태도 무기를 든 것과 똑같이 위협으로 취급
    const pd = Math.hypot(ai.x - pl.x, ai.z - pl.z);
    // v16: 중세 기사는 플레이어의 무기를 무서워하지 않는다 (대신 플레이어가 무기를 들면 되려 달려든다)
    if ((isScaryWeapon(wt) || heroOn) && !dm.medieval) {
      const isGun = isGunWeapon(wt) || heroOn;
      const lim = isGun ? FEAR_DIST_GUN : FEAR_DIST_MELEE;
      if (pd < lim) return { kind: isGun ? 'gunFear' : 'knifeFear', tx: pl.x, tz: pl.z, dist: pd, hold: true };
    }
    // 총을 든 더미는 공룡을 무서워하지 않고 오히려 쏴서 맞선다
    if (!dm.gunId) {
      const dn = this._nearestEscapedDino(ai.x, ai.z, FEAR_DIST_DINO);
      if (dn) {
        const dd = Math.hypot(ai.x - dn.x, ai.z - dn.z);
        if (dd < FEAR_DIST_DINO) return { kind: 'dinoFear', tx: dn.x, tz: dn.z, dist: dd, hold: true };
      }
    }
    return null;
  }

  _pickBrawlTarget(dm) {
    let best = null, bd = 34;
    const ai = dm.ai;
    for (const od of this.dummies) {
      if (od === dm || !od.alive || od.frozen || od.beingEaten) continue;
      if (od.rd.state !== 'kin' && od.rd.state !== 'stand') continue;
      const d = Math.hypot(od.ai.x - ai.x, od.ai.z - ai.z);
      if (d < bd) { bd = d; best = od; }
    }
    return best;
  }

  _nearestOtherHuman(dm, maxDist = 18) {
    let best = null, bd = maxDist;
    for (const od of this.dummies) {
      if (od === dm || !od.alive || od.isGiant) continue;
      const d = Math.hypot(od.ai.x - dm.ai.x, od.ai.z - dm.ai.z);
      if (d < bd) { bd = d; best = od; }
    }
    return best;
  }

  // 총을 든 더미의 실제 발사 — 탄환 트레이서 이벤트 + 명중 시 피해·넉백 (공룡·더미 모두 대상)
  _dummyShoot(dm, target) {
    const w = WEAPON_BY_ID[dm.gunId] || WEAPON_BY_ID.gun;
    const c = dm.rd.center();
    const sc = dm.scale || 1;
    const fx = c.x + Math.sin(dm.ai.facing) * 0.5 * sc, fy = c.y + 0.28 * sc, fz = c.z + Math.cos(dm.ai.facing) * 0.5 * sc;
    const tc = target.dino ? { x: target.dino.x, y: 1.1 * target.dino.scale, z: target.dino.z } : target.dm.rd.center();
    const dx = tc.x - dm.ai.x, dz = tc.z - dm.ai.z;
    const dist = Math.hypot(dx, dz) || 1;
    dm.ai.facing = Math.atan2(dx, dz);
    const hitRoll = this.rng() < clamp(0.82 - dist / 46, 0.22, 0.82);
    const tx = tc.x + (hitRoll ? 0 : (this.rng() - 0.5) * 2.4), ty = tc.y + (hitRoll ? 0 : (this.rng() - 0.4) * 1.5), tz = tc.z + (hitRoll ? 0 : (this.rng() - 0.5) * 2.4);
    dm.attackAnim = Math.max(dm.attackAnim || 0, 0.22);
    this.events.push({ type: 'dummyShot', id: dm.id, weaponId: w.id, fx, fy, fz, tx, ty, tz, hit: hitRoll });
    if (!hitRoll) return;
    const pellets = w.pellets ? 0.45 : 1;
    const dmg = Math.max(4, Math.min(26, (w.damage || 10) * 0.85)) * pellets;
    if (target.dino) {
      this.damageDino(target.dino, dmg, { source: 'dummyGun', x: tx, y: ty, z: tz });
    } else if (target.dm && target.dm.alive) {
      const dir = norm3(tx - fx, ty - fy + 0.04, tz - fz);
      this.applyHit(target.dm, {
        point: { x: tx, y: ty, z: tz }, dir, damage: dmg, impulse: (w.impulse || 4) * 0.85, up: 1.2, radius: 0.45,
        source: 'dummyGun', fromX: fx, fromZ: fz, alertRadius: 6, byDummyId: dm.id,
      });
    }
  }

  // ── 바닥에 버린 총 (v9) ────────────────────────────────────────
  dropWeapon(weaponId, x, z, dirX = 0, dirZ = 1) {
    if (!isDroppableWeapon(weaponId)) return null;
    const res = resolveCircle(x, z, 0.35, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
    const w = {
      id: this._weaponId++, weaponId, x: res.x, y: 1.05, z: res.z,
      vx: dirX * 3.2, vy: 2.0, vz: dirZ * 3.2, rot: 0, spin: (this.rng() - 0.5) * 7,
      holderId: -1, rest: false, t: 0,
    };
    this.droppedWeapons.push(w);
    // 상한(12개) 초과 시 오래된 것부터 정리 — 들고 있던 더미가 있으면 총을 놓는다
    while (this.droppedWeapons.length > 12) {
      const old = this.droppedWeapons.shift();
      if (old.holderId >= 0) { const h = this.dummies.find((d) => d.id === old.holderId); if (h && h.gunId === old.weaponId) h.gunId = null; }
      this.events.push({ type: 'weaponGone', id: old.id });
    }
    this.events.push({ type: 'weaponDrop', id: w.id, weaponId, x: res.x, z: res.z });
    return w;
  }

  _updateWeaponClaim(dt) {
    this._weaponClaimT = (this._weaponClaimT || 0) - dt;
    if (this._weaponClaimT > 0) return;
    this._weaponClaimT = 0.35;
    for (const w of this.droppedWeapons) {
      if (w.holderId >= 0 || !w.rest || w.t < 0.5) continue;
      if (w.fetchDummyId && this.dummies.some((d) => d.id === w.fetchDummyId && d.alive && d.fetchWeaponId === w.id)) continue;
      let best = null, bd = 13;
      for (const d of this.dummies) {
        if (!d.alive || d.frozen || d.isGiant || d.gunId || d.beingEaten) continue;
        if (d.kind !== 'civilian') continue;
        if (d.fetchWeaponId >= 0) continue;
        if (d.rd.state !== 'kin' && d.rd.state !== 'stand') continue;
        const dd = Math.hypot(d.ai.x - w.x, d.ai.z - w.z);
        if (dd < bd) { bd = dd; best = d; }
      }
      if (!best) continue;
      best.fetchWeaponId = w.id; w.fetchDummyId = best.id;
      if (best.ai.state !== 'flee') { best.ai.state = 'fetch'; best.ai.stuckT = 0; }
    }
  }

  _updateDroppedWeapons(dt) {
    for (let i = this.droppedWeapons.length - 1; i >= 0; i--) {
      const w = this.droppedWeapons[i];
      w.t += dt;
      if (w.holderId >= 0) {
        const h = this.dummies.find((d) => d.id === w.holderId);
        if (h && h.alive && h.gunId === w.weaponId) {
          const c = h.rd.center();
          w.x = c.x; w.z = c.z; w.y = c.y;
          continue;
        }
        // 든 더미가 죽었다 → 그 자리에 떨어뜨린다
        if (h) { h.gunId = null; w.x = h.ai.x; w.z = h.ai.z; } else { w.x = h ? w.x : clamp(w.x, -this.stage.halfX + 1, this.stage.halfX - 1); }
        w.y = 1.0; w.vx = (this.rng() - 0.5) * 2.4; w.vy = 1.4; w.vz = (this.rng() - 0.5) * 2.4; w.rest = false; w.holderId = -1; w.t = 0.4; w.fetchDummyId = -1;
        this.events.push({ type: 'weaponDrop', id: w.id, weaponId: w.weaponId, x: w.x, z: w.z, droppedAgain: true });
        continue;
      }
      if (!w.rest) {
        w.vy -= 18 * dt;
        w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt; w.rot += w.spin * dt;
        const res = resolveCircle(w.x, w.z, 0.3, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
        if (Math.abs(res.x - w.x) > 1e-4 || Math.abs(res.z - w.z) > 1e-4) { w.vx *= -0.35; w.vz *= -0.35; }
        w.x = res.x; w.z = res.z;
        if (w.y <= 0.14) {
          w.y = 0.14;
          if (Math.abs(w.vy) > 1.6) { w.vy = -w.vy * 0.32; w.vx *= 0.55; w.vz *= 0.55; w.spin *= 0.6; }
          else { w.vy = 0; w.vx *= Math.max(0, 1 - 4 * dt); w.vz *= Math.max(0, 1 - 4 * dt); if (Math.hypot(w.vx, w.vz) < 0.18) { w.rest = true; w.vx = 0; w.vz = 0; } }
        }
        continue;
      }
      // 플레이어가 다가가면 다시 줍기 (버린 직후 1.2초는 자동 줍기 방지)
      if (w.t > 1.2) {
        const pd = Math.hypot(this.player.x - w.x, this.player.z - w.z);
        if (pd < 1.55) {
          if (w.fetchDummyId >= 0) { const fd = this.dummies.find((d) => d.id === w.fetchDummyId); if (fd && fd.fetchWeaponId === w.id) fd.fetchWeaponId = -1; }
          this.droppedWeapons.splice(i, 1);
          this.events.push({ type: 'weaponPickupPlayer', id: w.id, weaponId: w.weaponId, x: w.x, z: w.z });
        }
      }
    }
  }

  // ── 거인 소환 (v9) ───────────────────────────────────────────
  summonGiant(x, z) {
    if (this.stage.id !== 'giant_house') return null; // v10: 거인은 '거인의 집' 스테이지에서만 소환된다
    const giants = this.dummies.filter((d) => d.isGiant && d.alive);
    if (giants.length >= GIANT.max) {
      const old = giants[0];
      const oi = this.dummies.indexOf(old);
      if (oi >= 0) {
        this.events.push({ type: 'remove', id: old.id, x: old.ai.x, z: old.ai.z });
        this.dummies.splice(oi, 1);
        this.events.push({ type: 'giantGone', id: old.id, replaced: true });
      }
    }
    const res = resolveCircle(x, z, 0.9 * GIANT.scale, this.obstacles, this.stage.halfX - 1.4 * GIANT.scale, this.stage.halfZ - 1.4 * GIANT.scale);
    // v14: 거인 외형 고정 — 장착한 더미 스킨(예: 강회 로봇=푸른 회색)을 따라가지 않고 항상 기본 크래시(노랑/주황)으로
    //   소환해 내 화면·다른 사람 화면 모두 같은 색으로 보이게 한다 (멀티에서 거인이 파랗게 보이던 원인)
    const dm = this._freshDummy(res.x, res.z, { skin: SKIN_LOOKS.crash, hp: GIANT.hp, scale: GIANT.scale, giant: true, grace: 1.4 });
    dm.ai.waitT = 0.3 + this.rng() * 0.5;
    this.dummies.push(dm);
    this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: false, giant: true });
    this.events.push({ type: 'giantSpawn', id: dm.id, x: res.x, z: res.z, count: this.dummies.filter((d) => d.isGiant && d.alive).length });
    return dm;
  }

  // ══════════════════════ v11: 거대 고양이 · 거대 개 (거인의 집 전용) ══════════════════════
  // 고양이 집 · 강아지 집 안 소환 패드에서 소환된다. 같은 종은 한 마리만 (다시 소환하면 교체).
  summonPet(kind, x, z) {
    if (this.stage.id !== 'giant_house') return null;
    const def = PET_DEFS[kind];
    if (!def) return null;
    for (let i = this.pets.length - 1; i >= 0; i--) {
      if (this.pets[i].kind === kind) { this.events.push({ type: 'petGone', id: this.pets[i].id, kind, replaced: true }); this.pets.splice(i, 1); }
    }
    const lim = def.bodyR + 2;
    const res = resolveCircle(x, z, def.bodyR, this.obstacles, this.stage.halfX - lim, this.stage.halfZ - lim);
    const p = {
      id: (this._petId = (this._petId || 0) + 1), kind, name: def.name, x: res.x, z: res.z, yaw: Math.atan2(this.player.x - res.x, this.player.z - res.z),
      hp: def.hp, maxHp: def.hp, alive: true, hurtT: 0, dieT: 0,
      state: 'idle', anim: 'idle', phase: 0, tx: res.x, tz: res.z, waitT: 0.5 + this.rng() * 0.8,
      attackCd: 0.6, preyId: -1, preyKind: '', stateT: 0, biteT: 0, chewT: 0, swallowT: 0,
      biteFrom: null, stepIdx: 0, chewTick: 0, bodyR: def.bodyR, height: def.height, viewScale: def.viewScale,
    };
    this.pets.push(p);
    this.events.push({ type: 'petSpawn', id: p.id, kind, name: def.name, x: p.x, z: p.z });
    return p;
  }

  _petPreyById(id) {
    if (id < 0) return null;
    return this.dummies.find((d) => d.id === id) || this.agents.find((d) => d.id === id) || null;
  }

  // 입(먹이를 문 자리)의 월드 좌표 — 상태(물기·씹기·삼키기)에 따라 머리가 숙거나 좌우로 흔들린다
  _petMouth(p) {
    const def = PET_DEFS[p.kind] || PET_DEFS.cat;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let fwd = def.mouthFwd, y = def.mouthY, sway = 0;
    if (p.state === 'bite') {
      const k = clamp(p.biteT / def.biteDur, 0, 1);
      fwd = lerp(def.mouthFwd * 0.74, def.mouthFwd, k);
      y = lerp(def.mouthLowY, def.mouthY, Math.sin(k * Math.PI * 0.5));
    } else if (p.state === 'chew') {
      sway = Math.sin(this.time * 11) * def.mouthSway;
      y = def.mouthY + Math.sin(this.time * 12) * 0.45;
    } else if (p.state === 'swallow') {
      fwd = def.mouthFwd * 0.92; y = def.mouthY + 0.5;
    }
    return { x: p.x + fx * fwd + fz * sway, y, z: p.z + fz * fwd - fx * sway };
  }

  _startPetEating(p, prey) {
    if (!prey || !prey.alive || p.preyId >= 0) return false;
    const def = PET_DEFS[p.kind] || PET_DEFS.cat;
    const c = prey.rd.center();
    prey._lastByDummy = -1;
    this._kill(prey, { x: c.x, y: c.y, z: c.z }, 'dino'); // 공룡 포식과 같은 처리 (보상·지명수배 없음, 자동 리스폰은 연출 끝에)
    prey.koTimer = 0;
    prey.beingEaten = true; prey.eatShrink = 1;
    prey.rd.setKinematic(); prey.ai.state = 'idle'; prey.ai.moveAmt = 0; prey.ai.runAmt = 0; prey.ai.fleeT = 0;
    p.preyId = prey.id; p.preyKind = prey.kind || 'civilian';
    p.state = 'bite'; p.stateT = 0; p.biteT = 0; p.chewT = 0; p.chewTick = 0; p.swallowT = 0; p.attackCd = def.biteDur + def.chewDur + def.swallowDur + 1.4;
    p.biteFrom = { x: c.x, y: c.y, z: c.z };
    p.anim = 'eat';
    this.events.push({ type: 'petGrab', id: p.id, kind: p.kind, preyId: prey.id, x: p.x, z: p.z });
    return true;
  }

  _petHoldPrey(p, prey) {
    const m = this._petMouth(p);
    const def = PET_DEFS[p.kind] || PET_DEFS.cat;
    let x = m.x, y = m.y, z = m.z, shrink = 1, flail = 1;
    if (p.state === 'bite' && p.biteFrom) {
      const k = clamp(p.biteT / def.biteDur, 0, 1);
      const e = k * k * (3 - 2 * k);
      x = lerp(p.biteFrom.x, m.x, e); y = lerp(p.biteFrom.y, m.y, e); z = lerp(p.biteFrom.z, m.z, e);
      flail = 1 - 0.4 * k;
    } else if (p.state === 'chew') {
      const k = clamp(p.chewT / def.chewDur, 0, 1);
      shrink = k < 0.55 ? 1 : lerp(1, 0.62, (k - 0.55) / 0.45);
      flail = Math.max(0.25, 1 - k * 0.9);
    } else if (p.state === 'swallow') {
      const k = clamp(1 - p.swallowT / def.swallowDur, 0, 1);
      shrink = lerp(0.62, 0.05, k); flail = 0.12;
    }
    prey.eatShrink = shrink;
    prey.ai.x = x; prey.ai.z = z;
    writeFlailPose(prey.rd, {
      x, y, z, yaw: p.yaw + Math.PI + Math.sin(this.time * 9) * 0.5, time: this.time,
      flail, shrink, headUp: 0,
    });
  }

  _updatePets(dt) {
    if (!this.pets.length) return;
    if (this.petRemote) { this._updatePetsPassive(dt); return; }
    const pl = this.player;
    for (let i = this.pets.length - 1; i >= 0; i--) {
      const p = this.pets[i];
      if (!p.alive) {
        p.dieT -= dt;
        if (p.dieT <= 0) { this.events.push({ type: 'petGone', id: p.id, kind: p.kind }); this.pets.splice(i, 1); }
        continue;
      }
      const def = PET_DEFS[p.kind];
      if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - dt);
      if (p.attackCd > 0) p.attackCd = Math.max(0, p.attackCd - dt);
      if (p.stateT >= 0) p.stateT += dt;
      // ① 먹이를 물고 있는 중 — 물기 → 씹기 → 삼키기
      if (p.preyId >= 0) {
        const prey = this._petPreyById(p.preyId);
        if (!prey || !prey.beingEaten) { p.preyId = -1; p.preyKind = ''; p.state = 'idle'; p.anim = 'idle'; p.biteFrom = null; }
        else {
          if (p.state === 'bite') {
            p.biteT += dt;
            this._petHoldPrey(p, prey);
            if (p.biteT >= def.biteDur) {
              p.state = 'chew'; p.chewT = 0; p.chewTick = 0;
              this.events.push({ type: 'petBite', id: p.id, kind: p.kind, preyId: prey.id, x: p.x, z: p.z });
            }
          } else if (p.state === 'chew') {
            p.chewT += dt; p.chewTick += dt;
            this._petHoldPrey(p, prey);
            if (p.chewTick >= 0.36) { p.chewTick -= 0.36; this.events.push({ type: 'petChew', id: p.id, kind: p.kind, x: p.x, z: p.z }); }
            if (p.chewT >= def.chewDur) {
              p.state = 'swallow'; p.swallowT = def.swallowDur;
              this.events.push({ type: 'petSwallow', id: p.id, kind: p.kind, preyId: prey.id, x: p.x, y: def.mouthY, z: p.z });
            }
          } else if (p.state === 'swallow') {
            p.swallowT -= dt;
            this._petHoldPrey(p, prey);
            if (p.swallowT <= 0) {
              prey.beingEaten = false; prey.eatShrink = 1;
              this._releasePrey(prey); // 더미는 부활(자동 리스폰) · 경찰 등 병력은 목록에서 제거
              p.preyId = -1; p.preyKind = ''; p.biteFrom = null; p.state = 'idle'; p.anim = 'idle';
              p.waitT = 0.5 + this.rng() * 0.9;
            }
          }
          p.phase += dt * (p.state === 'chew' ? 6 : 2.5);
          continue;
        }
      }
      // ② 다음 먹잇감 탐색 — 가까운 더미 · 경찰·군인·보안요원 등 NPC
      let tgt = null, bd = def.senseR;
      for (const dm of this.dummies) {
        if (!dm.alive || dm.isGiant || dm.beingEaten || dm.heldByDino) continue;
        const d = Math.hypot(dm.ai.x - p.x, dm.ai.z - p.z);
        if (d < bd) { bd = d; tgt = { kind: 'dummy', id: dm.id, o: dm }; }
      }
      for (const a of this.agents) {
        if (!a.alive || a.beingEaten || a.heldByDino) continue;
        const d = Math.hypot(a.ai.x - p.x, a.ai.z - p.z);
        if (d < bd) { bd = d; tgt = { kind: 'agent', id: a.id, o: a }; }
      }
      const lim = def.bodyR + 1;
      if (tgt) {
        const tx = tgt.o.ai.x, tz = tgt.o.ai.z;
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
        p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 4.5));
        if (d > def.eatReach) {
          const sp = d > 14 ? def.speed : def.walk * 1.6;
          const res = resolveCircle(p.x + (dx / d) * sp * dt, p.z + (dz / d) * sp * dt, def.bodyR, this.obstacles, this.stage.halfX - lim, this.stage.halfZ - lim);
          const moved = Math.hypot(res.x - p.x, res.z - p.z);
          p.x = res.x; p.z = res.z;
          p.anim = d > 16 ? 'run' : 'walk';
          p.stuckT = moved < sp * dt * 0.25 ? (p.stuckT || 0) + dt : 0;
        } else {
          p.anim = 'idle';
          p.stuckT = 0;
          if (p.attackCd <= 0) this._startPetEating(p, tgt.o);
        }
        // 오래 진압되지 않으면 다른 먹잇감으로
        if ((p.stuckT || 0) > 2.2) { p.stuckT = 0; p.attackCd = Math.max(p.attackCd, 0.4); p.waitT = 0; }
      } else {
        // 먹잇감이 없으면 집 근처를 느긋하게 배회
        p.waitT -= dt;
        if (p.waitT <= 0 || Math.hypot(p.tx - p.x, p.tz - p.z) < 2.0) {
          p.waitT = 1.6 + this.rng() * 2.6;
          const ang = this.rng() * Math.PI * 2, rr = 10 + this.rng() * 22;
          const res = resolveCircle(clamp(p.x + Math.cos(ang) * rr, -this.stage.halfX + lim, this.stage.halfX - lim), clamp(p.z + Math.sin(ang) * rr, -this.stage.halfZ + lim, this.stage.halfZ - lim), def.bodyR, this.obstacles, this.stage.halfX - lim, this.stage.halfZ - lim);
          p.tx = res.x; p.tz = res.z;
        }
        const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
        if (d > 1.2) {
          p.yaw = lerpAngle(p.yaw, Math.atan2(dx, dz), Math.min(1, dt * 2.6));
          const res = resolveCircle(p.x + (dx / d) * def.walk * dt, p.z + (dz / d) * def.walk * dt, def.bodyR, this.obstacles, this.stage.halfX - lim, this.stage.halfZ - lim);
          p.x = res.x; p.z = res.z; p.anim = 'walk';
        } else p.anim = 'idle';
      }
      // 걸음 주기 — 무거운 걸음마다 발소리 이벤트
      const rate = p.anim === 'run' ? 6.2 : p.anim === 'walk' ? 3.4 : 1.3;
      p.phase += dt * rate;
      const sIdx = Math.floor(p.phase / Math.PI);
      if (sIdx !== p.stepIdx) { p.stepIdx = sIdx; if (p.anim !== 'idle') this.events.push({ type: 'petStep', id: p.id, kind: p.kind, x: p.x, z: p.z }); }
      // 가끔 울음소리 (고양이 = 낮은 야옹 · 개 = 낮은 멍멍)
      p.voiceT = (p.voiceT ?? (2 + this.rng() * 3)) - dt;
      if (p.voiceT <= 0) { p.voiceT = 4.5 + this.rng() * 5; this.events.push({ type: 'petVoice', id: p.id, kind: p.kind, x: p.x, z: p.z, mode: p.state === 'chew' ? 'chew' : (p.anim === 'run' ? 'angry' : 'idle') }); }
    }
  }

  _petBody(p) {
    return { x: p.x, z: p.z, y0: 0.2 * p.height, y1: p.height, r: (p.bodyR || 5.4) * 0.92 };
  }

  // 광선 vs 거대 고양이·개 몸통(수직 원통) — 명중 목록을 t 순으로 반환
  raycastPets(origin, dir, maxDist = 60, expandR = 0) {
    const out = [];
    for (const p of this.pets) {
      if (!p.alive) continue;
      const b = this._petBody(p);
      const R = b.r + expandR;
      const ox = origin.x - b.x, oz = origin.z - b.z;
      const a = dir.x * dir.x + dir.z * dir.z;
      let hitT = -1;
      if (a > 1e-7) {
        const hb = ox * dir.x + oz * dir.z;
        const cc = ox * ox + oz * oz - R * R;
        const disc = hb * hb - a * cc;
        if (disc >= 0) {
          const sq = Math.sqrt(disc);
          const t1 = (-hb - sq) / a, t2 = (-hb + sq) / a;
          for (const t of [t1, t2]) {
            if (t < 0.05 || t > maxDist) continue;
            const y = origin.y + dir.y * t;
            if (y >= b.y0 && y <= b.y1) { hitT = t; break; }
          }
        }
      }
      if (hitT < 0 && Math.abs(dir.y) > 1e-4) {
        for (const yp of [b.y0, b.y1]) {
          const t = (yp - origin.y) / dir.y;
          if (t < 0.05 || t > maxDist) continue;
          const px = origin.x + dir.x * t - b.x, pz = origin.z + dir.z * t - b.z;
          if (px * px + pz * pz <= R * R) { hitT = t; break; }
        }
      }
      if (hitT < 0) continue;
      out.push({ pet: p, t: hitT, point: { x: origin.x + dir.x * hitT, y: Math.min(b.y1, Math.max(b.y0, origin.y + dir.y * hitT)), z: origin.z + dir.z * hitT } });
    }
    out.sort((x, y) => x.t - y.t);
    return out;
  }

  damagePet(pet, amount, opts = {}) {
    if (!pet || !pet.alive || !(amount > 0)) return 0;
    const dmg = Math.max(1, Math.round(amount));
    pet.hp = Math.max(0, pet.hp - dmg);
    pet.hurtT = 0.28;
    this.events.push({ type: 'petHurt', id: pet.id, kind: pet.kind, x: pet.x, z: pet.z, hp: pet.hp, amount: dmg, source: opts.source || 'hit' });
    if (pet.hp <= 0) {
      pet.alive = false; pet.dieT = 2.6; pet.state = 'dead'; pet.anim = 'dead';
      if (pet.preyId >= 0) { const prey = this._petPreyById(pet.preyId); if (prey) this._releasePrey(prey); pet.preyId = -1; }
      const reward = 180 + (pet.kind === 'cat' ? 40 : 0);
      this.save.kills = (this.save.kills || 0) + 1; this.kills = this.save.kills;
      this._gainCoins(reward, pet.x, pet.height * 0.6, pet.z);
      this.events.push({ type: 'petDown', id: pet.id, kind: pet.kind, name: pet.name, x: pet.x, z: pet.z, reward, source: opts.source || 'hit' });
    }
    return dmg;
  }

  // ══════════════════════ v13: 💛 언더테일 캐릭터 12종 (소환 · 자동 스킬 · 피격 · 제거) ══════════════════════
  //  · 언더테일 스테이지(utStage) 전용 — 일반 더미 0마리 상태에서 버튼으로 소환한다
  //  · 각 캐릭터는 HP·자동 스킬(쿨타임마다 스킬 모션 → 반경 내 다른 캐릭터/플레이어 타격 + 넉백)을 가진다
  summonUtChar(charId, x, z, opts = {}) {
    if (!this.stage || !this.stage.utStage) return null;
    const def = UT_BY_ID[charId];
    if (!def) return null;
    if (this.utChars.length >= UT.max) return null;
    const r = resolveCircle(x, z, UT.collideR, this.obstacles, this.stage.halfX - 1.4, this.stage.halfZ - 1.4);
    const ent = {
      id: (this._utId = (this._utId || 0) + 1), charId, def, name: def.name, emoji: def.emoji,
      x: r.x, z: r.z, y: 0, yaw: Math.atan2(this.player.x - r.x, this.player.z - r.z),
      homeX: r.x, homeZ: r.z, hp: def.hp, maxHp: def.hp, alive: true, deadT: 0,
      state: 'idle', castT: 0, castDur: 0, castFired: false, castTarget: '', hits: 0,
      cd: opts.cd ?? (1.1 + this.rng() * 1.1), skillCount: 0,
      // v15: 기본 평타 — 스킬 쿨타임 사이에도 가까운 적에게 짧은 쿨타임의 평타를 쓴다
      atkCd: opts.atkCd ?? (0.45 + this.rng() * 0.7), atkT: 0, atkDur: 0, atkHitFired: true, atkHitX: r.x, atkHitZ: r.z, basicCount: 0, atkShots: 1,
      // v15: 보스 변신 페이즈 — 샌즈 1/2/3 · 언다인 1=일반, 2=불사의 언다인 · awakenT 는 각성 직후 짧은 무적 시간
      phase: 1, awakenT: 0, phaseFxT: 0, phaseCount: 0, gasterLinkId: -1,
      hurtT: 0, hitFlash: 0, joltT: 0, knockT: 0, kvx: 0, kvz: 0,
      walkPhase: this.rng() * 6.28, moveAmt: 0, summonT: 0.55,
      freeze: 0, frozen: false, frozenT: 0, convulse: 0,
    };
    this.utChars.push(ent);
    this.events.push({ type: 'utSpawn', id: ent.id, charId, name: def.name, x: ent.x, z: ent.z });
    return ent;
  }

  clearUtChars(opts = {}) {
    if (!this.utChars || !this.utChars.length) return 0;
    const n = this.utChars.length;
    for (const e of this.utChars) this.events.push({ type: 'utGone', id: e.id, charId: e.charId, x: e.x, z: e.z, clear: opts.clear !== false });
    this.utChars.length = 0;
    return n;
  }

  // 언더테일 캐릭터 피격 — hp 감소 · 흔들림(hurtT) · 넉백 속도 · KO 연출
  damageUtChar(ent, amount, opts = {}) {
    if (!ent || !ent.alive || !(amount > 0)) return 0;
    if ((ent.awakenT || 0) > 0 && !opts.ignoreInvuln) return 0;   // v15: 각성 직후 짧은 무적
    const dmg = Math.max(1, amount);
    ent.hp = Math.max(0, ent.hp - dmg);
    ent.hurtT = 0.28; ent.hitFlash = 1; ent.joltT = 0.3;
    if (opts.dir) {
      const l = Math.hypot(opts.dir.x, opts.dir.z) || 1;
      const k = opts.knock ?? 1;
      ent.kvx = (ent.kvx || 0) + (opts.dir.x / l) * 3.8 * k; ent.kvz = (ent.kvz || 0) + (opts.dir.z / l) * 3.8 * k;
      ent.knockT = Math.max(ent.knockT || 0, 0.24);
    }
    this.events.push({ type: 'utHurt', id: ent.id, charId: ent.charId, x: ent.x, y: 1.15, z: ent.z, hp: ent.hp, dealt: dmg, source: opts.source || 'hit', crit: !!opts.crit });
    if (ent.hp <= 0) {
      // v15: 보스 변신 — 샌즈 1→2(50%) · 2→3(근처 가스터) · 언다인 1대1 → 불사의 언다인. 변신하면 죽지 않는다.
      if (!opts.noRevive && this._utTryTransform(ent, opts)) return dmg;
      ent.alive = false; ent.state = 'dead'; ent.deadT = 1.5; ent.castFired = true;
      const reward = opts.reward ?? Math.round(UT.rewardBase + ent.maxHp * 0.08);
      this._gainCoins(reward, ent.x, 1.4, ent.z);
      this.events.push({ type: 'utDown', id: ent.id, charId: ent.charId, name: ent.name, x: ent.x, z: ent.z, reward, source: opts.source || 'hit' });
    }
    return dmg;
  }
  // v15: 페이즈별 표시 이름 — 샌즈 (2페이즈)/(3페이즈) · 불사의 언다인
  _utNameFor(charId, ph) {
    const def = UT_BY_ID[charId];
    if (!def) return '';
    if (charId === 'sans') return ph >= 3 ? '샌즈 (3페이즈)' : ph === 2 ? '샌즈 (2페이즈)' : def.name;
    if (charId === 'undyne' && ph >= 2) return '불사의 언다인';
    return def.name;
  }
  // v15: 보스 변신 판정 — 랜덤 주입 가능(opts.phaseRoll 0..1 · opts.forcePhase2 true/false, 기본은 이 샌드박스의 rng())
  _utTryTransform(ent, opts = {}) {
    const P = UT_PHASE, kind = ent.charId, ph = ent.phase || 1;
    if (kind === 'sans') {
      if (ph === 1) {
        const roll = opts.forcePhase2 === true ? 0 : opts.forcePhase2 === false ? 1 : (Number.isFinite(opts.phaseRoll) ? opts.phaseRoll : this.rng());
        if (roll < P.sansP2Chance) { this._utEnterPhase(ent, 2, opts); return true; }
        return false;
      }
      if (ph === 2) {
        // 2→3: 반경 sansP3GasterR(28m) 안에 살아 있는 가스터가 있으면 확정 각성
        const g = (this.utChars || []).find((o) => o !== ent && o.alive && o.charId === 'gaster' && Math.hypot(o.x - ent.x, o.z - ent.z) <= P.sansP3GasterR);
        if (g) { this._utEnterPhase(ent, 3, opts, { gaster: g }); return true; }
        return false;
      }
      return false;
    }
    if (kind === 'undyne' && ph === 1) {
      // 1대1 판정: 살아 있는 언더테일 캐릭터가 언다인 혼자뿐 (다른 아군 캐릭터가 함께 살아 있으면 변신하지 않는다)
      const others = (this.utChars || []).filter((o) => o !== ent && o.alive);
      if (others.length === 0) { this._utEnterPhase(ent, 2, opts); return true; }
      return false;
    }
    return false;
  }
  // v15: 페이즈 각성 — HP 재충전 · 강화 수치 · 짧은 무적 · utPhase 이벤트(연출·이름표·오라)
  _utEnterPhase(ent, ph, opts = {}, extra = {}) {
    const P = UT_PHASE;
    ent.phase = ph; ent.phaseCount = (ent.phaseCount || 0) + 1;
    ent.state = 'idle'; ent.castT = 0; ent.castFired = true; ent.atkT = 0; ent.atkHitFired = true; ent.knockT = 0; ent.kvx = 0; ent.kvz = 0;
    ent.name = this._utNameFor(ent.charId, ph);
    if (ent.charId === 'sans') {
      if (ph === 2) { ent.maxHp = Math.round(ent.def.hp * P.sansP2HpK); ent.cd = 1.0; ent.atkCd = 0.5; ent.awakenT = P.awakenInvuln; }
      else { ent.maxHp = Math.round(ent.def.hp * P.sansP3HpK); ent.cd = 0.7; ent.atkCd = 0.35; ent.awakenT = P.awakenInvuln * 1.15; ent.gasterLinkId = extra.gaster ? extra.gaster.id : -1; }
    } else if (ent.charId === 'undyne') {
      ent.maxHp = Math.round(ent.def.hp * P.undyneUndyingHpK); ent.cd = 0.9; ent.atkCd = 0.4; ent.awakenT = P.awakenInvuln * 1.15;
    }
    ent.hp = ent.maxHp; ent.phaseFxT = 1.5; ent.hurtT = 0; ent.hitFlash = 0;
    this.events.push({
      type: 'utPhase', id: ent.id, charId: ent.charId, phase: ph, prevPhase: ph - 1, name: ent.name, x: ent.x, z: ent.z, yaw: ent.yaw,
      hp: ent.hp, maxHp: ent.maxHp, gasterId: ent.gasterLinkId,
      gx: extra.gaster ? extra.gaster.x : undefined, gz: extra.gaster ? extra.gaster.z : undefined,
    });
  }
  // 페이즈 강화 계수
  _utDmgK(e) {
    const P = UT_PHASE, ph = e.phase || 1;
    if (e.charId === 'sans') return ph >= 3 ? P.sansP3DmgK : ph === 2 ? P.sansP2DmgK : 1;
    if (e.charId === 'undyne' && ph >= 2) return P.undyneUndyingDmgK;
    return 1;
  }
  _utCdK(e) {
    const P = UT_PHASE, ph = e.phase || 1;
    if (e.charId === 'sans') return ph >= 3 ? P.sansP3CdK : ph === 2 ? P.sansP2CdK : 1;
    if (e.charId === 'undyne' && ph >= 2) return P.undyneUndyingCdK;
    return 1;
  }
  _utSpeedK(e) {
    const P = UT_PHASE, ph = e.phase || 1;
    if (e.charId === 'sans') return ph >= 3 ? P.sansP3SpeedK : ph === 2 ? P.sansP2SpeedK : 1;
    if (e.charId === 'undyne' && ph >= 2) return P.undyneUndyingSpeedK;
    return 1;
  }
  _utRadiusK(e) {
    const P = UT_PHASE, ph = e.phase || 1;
    if (e.charId === 'sans') return ph >= 3 ? P.sansP3RadiusK : ph === 2 ? P.sansP2RadiusK : 1;
    if (e.charId === 'undyne' && ph >= 2) return P.undyneUndyingRadiusK;
    return 1;
  }
  _utShotCount(e) {
    const P = UT_PHASE, ph = e.phase || 1;
    if (e.charId === 'sans') return ph >= 3 ? P.sansP3Shots : ph === 2 ? P.sansP2Shots : 1;
    return 1;
  }

  // 언더테일 캐릭터 몸통(원기둥 근사) — 레이캐스트 명중 판정
  raycastUtChars(origin, dir, maxDist = 60, expandR = 0) {
    const out = [];
    for (const e of this.utChars) {
      if (!e.alive) continue;
      let bestT = -1;
      for (const [cy, fr] of [[1.0, 0.56], [1.62, 0.42]]) {
        const R = fr + expandR;
        const ox = origin.x - e.x, oy = origin.y - cy, oz = origin.z - e.z;
        const b = ox * dir.x + oy * dir.y + oz * dir.z;
        const cc = ox * ox + oy * oy + oz * oz - R * R;
        const disc = b * b - cc; if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        let t = -b - sq; if (t < 0.02) t = -b + sq;
        if (t < 0.02 || t > maxDist) continue;
        if (bestT < 0 || t < bestT) bestT = t;
      }
      if (bestT >= 0) out.push({ ent: e, t: bestT, point: { x: origin.x + dir.x * bestT, y: origin.y + dir.y * bestT, z: origin.z + dir.z * bestT } });
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  // 테이저 · 냉동 빔이 언더테일 캐릭터에게 닿았을 때 (DOT/냉동)
  taserTickUt(ent, dt) {
    if (!ent || !ent.alive) return 0;
    ent.convulse = 0.22;
    return this.damageUtChar(ent, 30 * dt, { source: 'taser' });
  }
  freezeTickUt(ent, dt) {
    if (!ent || !ent.alive) return 0;
    let dealt = 0;
    if (!ent.frozen) {
      ent.freeze = Math.min(1, (ent.freeze || 0) + 0.62 * dt);
      dealt = this.damageUtChar(ent, 5 * dt, { source: 'freeze' });
      if (ent.freeze >= 1 && ent.alive) {
        ent.frozen = true; ent.frozenT = 3.0;
        this.events.push({ type: 'utFrozen', id: ent.id, x: ent.x, y: 1.1, z: ent.z });
      }
    } else ent.frozenT = Math.max(ent.frozenT || 0, 0.6);
    return dealt;
  }

  _utCastStrike(e, sk) {
    const dk = this._utDmgK(e), rk = this._utRadiusK(e), ph = e.phase || 1;
    const R = (sk.radius || 6) * rk, R2 = R * 1.12;
    let hits = 0, ko = false;
    for (const o of this.utChars) {
      if (o === e || !o.alive) continue;
      const dx = o.x - e.x, dz = o.z - e.z, d = Math.hypot(dx, dz);
      const fall = clamp(1 - d / R2, 0, 1); if (fall <= 0.02) continue;
      const f = Math.pow(fall, 0.75); const dl = d || 1;
      this.damageUtChar(o, sk.damage * dk * UT.utDamageScale * (0.35 + 0.65 * f), { source: 'utSkill:' + e.charId, dir: { x: dx / dl, z: dz / dl }, knock: (sk.knock || 12) * 0.42 * f });
      hits++; if (!o.alive) ko = true;
    }
    // 플레이어도 반경 안이면 살짝 피해 + 화면 흔들림용 playerHurt 이벤트
    const pl = this.player;
    const pdx = pl.x - e.x, pdz = pl.z - e.z, pd = Math.hypot(pdx, pdz);
    if (pd < R2) {
      const fall = clamp(1 - pd / R2, 0, 1);
      const dmg = Math.max(3, Math.round(sk.damage * dk * UT.playerDamageScale * (0.4 + 0.6 * fall)));
      pl.hp = Math.max(5, (pl.hp ?? 100) - dmg);
      this.events.push({ type: 'playerHurt', source: 'utSkill', hp: pl.hp, x: pl.x, z: pl.z });
      hits++;
    }
    e.hits = hits;
    this.events.push({ type: 'utSkill', id: e.id, charId: e.charId, skillId: sk.id, name: sk.name, x: e.x, z: e.z, yaw: e.yaw, dirX: Math.sin(e.yaw), dirZ: Math.cos(e.yaw), radius: R, damage: sk.damage, hits, ko, sound: sk.sound, target: e.castTarget || '', enhanced: ph >= 2 ? ph : 0, phase: ph });
    return hits;
  }

  // v15: 기본 평타 — 대상 선택(기존 언더테일 타깃 규칙과 동일: 가장 가까운 다른 캐릭터, 플레이어가 더 가까우면 플레이어)
  _utBasicTarget(e) {
    const pl = this.player;
    let tx = 0, tz = 0, td = 1e9, tkind = '', tEnt = null;
    for (const o of this.utChars) {
      if (o === e || !o.alive) continue;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < td) { td = d; tx = o.x; tz = o.z; tkind = 'ut'; tEnt = o; }
    }
    const pd = Math.hypot(pl.x - e.x, pl.z - e.z);
    if (!tkind || td > 15 || (pd < td * 0.75 && pd < 17)) { td = pd; tx = pl.x; tz = pl.z; tkind = 'player'; tEnt = null; }
    return { tx, tz, td, tkind, tEnt };
  }
  _utBasicFire(e, b) {
    if (!b) return 0;
    if (b.kind === 'melee') return this._utBasicStrike(e, b);
    return this._utBasicShot(e, b);
  }
  // 근접 평타 — 부채꼴(b.arc) 안의 다른 캐릭터·플레이어 타격 + 약한 넉백
  _utBasicStrike(e, b) {
    const dk = this._utDmgK(e);
    const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), cosArc = Math.cos(b.arc ?? 1.0), R = b.range;
    let hits = 0, ko = false, toX = e.x + fx * R * 0.75, toZ = e.z + fz * R * 0.75, nearD = R * 0.75;
    const inArc = (ox, oz) => {
      const dx = ox - e.x, dz = oz - e.z, d = Math.hypot(dx, dz);
      if (d > R + 0.35) return -1;
      if (d > 0.08 && (dx * fx + dz * fz) / d < cosArc) return -1;
      return d;
    };
    for (const o of this.utChars) {
      if (o === e || !o.alive) continue;
      const d = inArc(o.x, o.z); if (d < 0) continue;
      const fall = clamp(1 - d / (R * 1.25), 0.35, 1); const dl = d || 1;
      this.damageUtChar(o, b.damage * dk * UT.utDamageScale * fall, { source: 'utBasic:' + e.charId, dir: { x: (o.x - e.x) / dl, z: (o.z - e.z) / dl }, knock: (b.knock || 4) * 0.35 * fall });
      hits++; if (!o.alive) ko = true;
      if (d < nearD) { nearD = d; toX = o.x; toZ = o.z; }
    }
    const pl = this.player; const pd = inArc(pl.x, pl.z);
    if (pd >= 0) {
      const fall = clamp(1 - pd / (R * 1.25), 0.35, 1);
      const dmg = Math.max(2, Math.round(b.damage * dk * UT.playerDamageScale * fall));
      pl.hp = Math.max(5, (pl.hp ?? 100) - dmg);
      this.events.push({ type: 'playerHurt', source: 'utBasic', hp: pl.hp, x: pl.x, z: pl.z });
      hits++; if (pd < nearD) { nearD = pd; toX = pl.x; toZ = pl.z; }
    }
    e.atkHitX = toX; e.atkHitZ = toZ; e.hits = hits;
    this.events.push({ type: 'utBasicHit', id: e.id, charId: e.charId, basicId: b.id, name: b.name, kind: 'melee', x: e.x, z: e.z, yaw: e.yaw, tx: toX, tz: toZ, hits, ko, color: b.color, sound: b.sound, phase: e.phase || 1 });
    return hits;
  }
  // 원거리 평타 — 조준 방향의 가는 탄 1발(즉시 명중 판정) + 명중 지점 이벤트
  _utBasicShot(e, b) {
    const dk = this._utDmgK(e);
    const tgt = this._utBasicTarget(e);
    let ux = Math.sin(e.yaw), uz = Math.cos(e.yaw);
    if (tgt.tkind) { const dx = tgt.tx - e.x, dz = tgt.tz - e.z, dl = Math.hypot(dx, dz) || 1; ux = dx / dl; uz = dz / dl; e.yaw = Math.atan2(ux, uz); }
    const nShot = Math.max(1, Math.min(5, e.atkShots || this._utShotCount(e)));
    const baseYaw = Math.atan2(ux, uz);
    let hits = 0, ko = false, cToX = e.x + ux * b.range, cToZ = e.z + uz * b.range;
    const mid = (nShot - 1) / 2;
    for (let si = 0; si < nShot; si++) {
      const off = nShot === 1 ? 0 : (si - mid) * 0.16;
      const ang = baseYaw + off, sx = Math.sin(ang), sz = Math.cos(ang);
      let bt = b.range, hitEnt = null, hitPlayer = false;
      const along = (px, pz, rad) => { const tx = px - e.x, tz = pz - e.z; const t = tx * sx + tz * sz; if (t < 0.15 || t > b.range) return -1; const perp = Math.abs(tx * sz - tz * sx); return perp <= rad ? t : -1; };
      for (const o of this.utChars) { if (o === e || !o.alive) continue; const t = along(o.x, o.z, 0.78); if (t > 0 && t < bt) { bt = t; hitEnt = o; hitPlayer = false; } }
      const pl = this.player; const tp = along(pl.x, pl.z, 0.72); if (tp > 0 && tp <= bt) { bt = tp; hitEnt = null; hitPlayer = true; }
      const tx = e.x + sx * bt, tz = e.z + sz * bt;
      if (si === Math.floor(mid)) { cToX = tx; cToZ = tz; }
      if (hitEnt) { this.damageUtChar(hitEnt, b.damage * dk * UT.utDamageScale, { source: 'utBasic:' + e.charId, dir: { x: sx, z: sz }, knock: (b.knock || 4) * 0.35 }); hits++; if (!hitEnt.alive) ko = true; }
      else if (hitPlayer) {
        const dmg = Math.max(2, Math.round(b.damage * dk * UT.playerDamageScale));
        pl.hp = Math.max(5, (pl.hp ?? 100) - dmg);
        this.events.push({ type: 'playerHurt', source: 'utBasic', hp: pl.hp, x: pl.x, z: pl.z });
        hits++;
      }
    }
    e.atkHitX = cToX; e.atkHitZ = cToZ; e.hits = hits;
    this.events.push({ type: 'utBasicHit', id: e.id, charId: e.charId, basicId: b.id, name: b.name, kind: 'ranged', x: e.x, z: e.z, yaw: e.yaw, tx: cToX, tz: cToZ, hits, ko, shots: nShot, color: b.color, sound: b.sound, phase: e.phase || 1 });
    return hits;
  }
  _updateUtChars(dt) {
    const list = this.utChars;
    if (!list.length) return;
    if (this.utRemote) { this._updateUtCharsPassive(dt); return; }   // v15: 게스트는 호스트 스냅샷 보간만
    const pl = this.player;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      e.hurtT = Math.max(0, e.hurtT - dt); e.hitFlash = Math.max(0, e.hitFlash - dt * 4); e.joltT = Math.max(0, e.joltT - dt); e.convulse = Math.max(0, (e.convulse || 0) - dt);
      e.summonT = Math.max(0, e.summonT - dt);
      e.awakenT = Math.max(0, (e.awakenT || 0) - dt); e.phaseFxT = Math.max(0, (e.phaseFxT || 0) - dt);
      if (!e.alive) {
        e.deadT -= dt;
        if (e.deadT <= 0) { this.events.push({ type: 'utGone', id: e.id, charId: e.charId, x: e.x, z: e.z, dead: true }); list.splice(i, 1); }
        continue;
      }
      if (e.frozen) {
        e.frozenT = (e.frozenT || 0) - dt;
        if (e.frozenT <= 0) { e.frozen = false; e.freeze = 0; }
        else { e.moveAmt = Math.max(0, e.moveAmt - dt * 5); continue; }
      }
      if (e.freeze > 0.02) e.freeze = Math.max(0, e.freeze - dt * 0.12);
      // 넉백 이동
      if (e.knockT > 0) {
        e.knockT = Math.max(0, e.knockT - dt);
        const r = resolveCircle(e.x + e.kvx * dt, e.z + e.kvz * dt, UT.collideR * 0.8, this.obstacles, this.stage.halfX - 1.4, this.stage.halfZ - 1.4);
        e.x = r.x; e.z = r.z;
        e.kvx *= Math.pow(0.015, dt); e.kvz *= Math.pow(0.015, dt);
      }
      const sk = e.def.skill;
      const bsc = e.def.basic;
      if (e.state === 'cast') {
        e.castT += dt; e.moveAmt = Math.max(0, e.moveAmt - dt * 6);
        if (!e.castFired && e.castT >= (sk.hitAt ?? 0.6)) { e.castFired = true; this._utCastStrike(e, sk); }
        if (e.castT >= e.castDur) { e.state = 'idle'; e.cd = sk.cd * (0.85 + this.rng() * 0.3) * this._utCdK(e); e.atkCd = Math.max(e.atkCd || 0, 0.4); }
        continue;
      }
      // v15: 기본 평타 모션 — hitAt 에 타격/발사, dur 이 지나면 idle 로 복귀하고 평타 쿨타임 시작
      if (e.state === 'basic') {
        e.atkT = (e.atkT || 0) + dt; e.moveAmt = Math.max(0, e.moveAmt - dt * 7);
        if (bsc && !e.atkHitFired && e.atkT >= (bsc.hitAt ?? 0.2)) { e.atkHitFired = true; this._utBasicFire(e, bsc); }
        if (bsc && e.atkT >= (e.atkDur || bsc.dur)) { e.state = 'idle'; e.atkT = 0; e.atkCd = bsc.cd * (0.9 + this.rng() * 0.2) * this._utCdK(e); }
        continue;
      }
      // 대기: 가까운 다른 캐릭터(또는 플레이어)를 향해 다가가 스킬 시전 · 스킬 쿨타임 사이엔 기본 평타
      e.cd -= dt;
      e.atkCd = Math.max(0, (e.atkCd || 0) - dt);
      let tx = 0, tz = 0, td = 1e9, tkind = '';
      for (const o of list) {
        if (o === e || !o.alive) continue;
        const d = Math.hypot(o.x - e.x, o.z - e.z);
        if (d < td) { td = d; tx = o.x; tz = o.z; tkind = 'ut'; }
      }
      const pd = Math.hypot(pl.x - e.x, pl.z - e.z);
      if (!tkind || td > 15 || (pd < td * 0.75 && pd < 17)) { td = pd; tx = pl.x; tz = pl.z; tkind = 'player'; }
      if (td < 60) e.yaw = Math.atan2(tx - e.x, tz - e.z);
      // v15: 근접 평타 캐릭터는 평타 사거리 안까지 더 가까이 붙는다
      const wantDist = (bsc && bsc.kind === 'melee') ? Math.min(UT.castRange, bsc.range * 0.72) : UT.castRange;
      let moving = false;
      if (td > wantDist && tkind) {
        const dl = td || 1; const dirx = (tx - e.x) / dl, dirz = (tz - e.z) / dl;
        const sp = UT.walkSpeed * this._utSpeedK(e) * (tkind === 'player' && td > 12 ? 1.1 : 1);
        let nx = e.x + dirx * sp * dt, nz = e.z + dirz * sp * dt;
        // 다른 캐릭터와 겹치지 않게 분리
        for (const o of list) {
          if (o === e || !o.alive) continue;
          const dx = nx - o.x, dz = nz - o.z, d = Math.hypot(dx, dz);
          if (d < 2.1 && d > 0.01) { const push = (2.1 - d) * Math.min(1, dt * 8); nx += (dx / d) * push; nz += (dz / d) * push; }
        }
        const r = resolveCircle(nx, nz, UT.collideR, this.obstacles, this.stage.halfX - 1.4, this.stage.halfZ - 1.4);
        if (Math.hypot(r.x - e.x, r.z - e.z) > 0.005) moving = true;
        e.x = r.x; e.z = r.z;
        if (moving) { e.walkPhase += dt * 7.8; e.moveAmt = Math.min(1, e.moveAmt + dt * 6); }
      }
      if (!moving) e.moveAmt = Math.max(0, e.moveAmt - dt * 6);
      // 자동 스킬(스킬 시연) — 쿨타임마다 반드시 터진다
      if (e.cd <= 0) {
        e.state = 'cast'; e.castT = 0; e.castDur = sk.dur; e.castFired = false; e.castTarget = tkind; e.skillCount++;
        if (tkind) e.yaw = Math.atan2(tx - e.x, tz - e.z);
        e.cd = sk.cd;
        this.events.push({ type: 'utCast', id: e.id, charId: e.charId, skillId: sk.id, name: sk.name, x: e.x, z: e.z, yaw: e.yaw, target: tkind, phase: 'start', dur: sk.dur, hitAt: sk.hitAt });
      } else if (bsc && e.atkCd <= 0 && tkind) {
        // v15: 기본 평타 시작 (스킬 시전 중에는 발동하지 않음)
        const inRange = bsc.kind === 'melee' ? td <= bsc.range + 0.1 : td <= bsc.range + 0.5;
        if (inRange) {
          e.state = 'basic'; e.atkT = 0; e.atkDur = bsc.dur; e.atkHitFired = false; e.basicCount = (e.basicCount || 0) + 1;
          e.atkShots = bsc.kind === 'ranged' ? this._utShotCount(e) : 1;
          e.yaw = Math.atan2(tx - e.x, tz - e.z);
          const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);
          const aimD = Math.min(td, bsc.range);
          e.atkHitX = e.x + fx * aimD; e.atkHitZ = e.z + fz * aimD;
          e.atkCd = 0.05;   // 쿨타임은 모션 종료 시 재설정 (모션 중 중복 발동 방지)
          this.events.push({ type: 'utBasic', id: e.id, charId: e.charId, basicId: bsc.id, name: bsc.name, kind: bsc.kind, x: e.x, z: e.z, yaw: e.yaw, tx: e.atkHitX, tz: e.atkHitZ, target: tkind, dur: bsc.dur, hitAt: bsc.hitAt, color: bsc.color, sound: bsc.sound, shots: e.atkShots, phase: e.phase || 1 });
        }
      }
    }
  }

  _updateAI(dt) {
    const pl = this.player;
    for (const dm of this.dummies) {
      const ai = dm.ai, rd = dm.rd;
      if (ai.sayCd > 0) ai.sayCd -= dt;
      if (!dm.alive) continue;
      if (dm.frozen) continue;
      if (dm.heldByDino) continue; // v10: D-렉스에게 움켜잡혀 들린 중 — AI·포즈 정지
      // ── 원거리 LOD ──
      // 플레이어와 멀고 평온한(포즈=kin, 기절·냉동·연소·경련 없음, 잡혀 있지 않음) 더미는
      // AI·포즈 갱신을 LOD_FAR_INTERVAL 간격으로 솎아낸다. 
      // 피격·폭발·블랙홀·토네이도로 래그돌이 되면 calm=false → 다음 프레임부터 즉시 풀 활성화.
      const pdx = ai.x - pl.x, pdz = ai.z - pl.z;
      const d2 = pdx * pdx + pdz * pdz;
      const far = d2 > LOD_NEAR_DIST * LOD_NEAR_DIST;
      const calm = rd.state === 'kin' && dm.faint <= 0 && dm.burning <= 0 && dm.convulse <= 0 && dm.freeze <= 0.01 && dm.id !== this.grabbedId;
      let adt = dt;
      if (far && calm) {
        dm.lodFar = d2 > LOD_FAR_DIST * LOD_FAR_DIST; dm.lodAcc += dt;
        // v9.1: 3배로 늘어난 더미 — 거리별 3단계 LOD (30m↑ 완화 · 68m↑ 0.1초 · 110m↑ 0.25초)
        const iv = d2 > LOD_FAR2_DIST * LOD_FAR2_DIST ? 0.25 : d2 > LOD_FAR_DIST * LOD_FAR_DIST ? LOD_FAR_INTERVAL : 0.05;
        if (dm.lodAcc < iv) { dm.lodSkip = true; continue; }
        adt = Math.min(0.25, dm.lodAcc); dm.lodAcc = 0;
      } else { dm.lodFar = false; dm.lodAcc = 0; }
      dm.lodSkip = false;
      if (rd.state === 'stand') {
        // 일어나기 완료 → 포즈(kin) 상태로 전환
        ai.x = rd.baseX; ai.z = rd.baseZ; ai.facing = 0;
        rd.setKinematic();
        if (dm.medieval && dm.mounted && dm.alive && !dm.spawnDrop) dm.mounted = false; // v16: 쓰러져 말에서 떨어졌다 일어나면 보병으로 (스폰 낙하 착지 때는 기마 유지)
        dm.spawnDrop = false;
        if (dm.wasRagdoll) {
          dm.wasRagdoll = false;
          if (this.rng() < 0.6) this._say(dm, 'wake');
        }
        // 맞아서 쓰러졌다 일어났으면 놀라서 도망
        if (dm.fleeAfterGetup && dm.faint <= 0) {
          dm.fleeAfterGetup = false;
          this.flee(dm, dm.threatX, dm.threatZ, { silent: false });
        }
      }
      if (rd.state !== 'kin') continue;
      if (dm.isGiant) { this._updateGiantAI(dm, adt); continue; } // v10: 거인 전용 전투 AI (LOD 보정된 adt 사용)

      const st = dm.partState;
      const legBadL = st.legL === 'fractured' || st.legL === 'destroyed';
      const legBadR = st.legR === 'fractured' || st.legR === 'destroyed';
      const badLegs = (legBadL ? 1 : 0) + (legBadR ? 1 : 0);
      // 다리가 하나라도 절단(파손)되면 서서 걷지 못하고 기어 다닌다 · 골절 하나는 절뚝임 · 골절 둘은 기어감
      const crawl = badLegs >= 2 || st.legL === 'destroyed' || st.legR === 'destroyed' || !!rd.broken.legL || !!rd.broken.legR;
      let limpSide = 0, limpAmt = 0;
      if (!crawl) {
        if (badLegs === 1) { limpSide = legBadL ? -1 : 1; limpAmt = 1; }
        else if (st.legL === 'bruised') { limpSide = -1; limpAmt = 0.45; }
        else if (st.legR === 'bruised') { limpSide = 1; limpAmt = 0.45; }
      }
      const limping = limpAmt > 0.5;
      const armBadL = st.armL === 'fractured' || st.armL === 'destroyed';
      const armBadR = st.armR === 'fractured' || st.armR === 'destroyed';
      const headBad = st.head === 'fractured';
      const gMul = dm.isGiant ? GIANT.speedMul : 1;
      // ── v15: 달리기 스태미나 — 지친 상태면 달리기 속도를 크게 줄이고(×slowK) 걷기 달리기값으로 전환 ──
      if (ai.sta === undefined) ai.sta = 1;
      if (ai.exhaustT === undefined) ai.exhaustT = 0;
      const wind = ai.exhaustT > 0;
      const windK = wind ? STA.slowK : 1;
      const startX = ai.x, startZ = ai.z;

      // 화염: 불붙으면 허우적 도망
      if (dm.burning > 0 && ai.state !== 'flee') {
        ai.state = 'flee'; ai.fleeT = Math.max(ai.fleeT, 1.2);
        ai.threatX = pl.x; ai.threatZ = pl.z; ai.threatKind = '';
        this._say(dm, 'burn', undefined, true);
      }

      // ── v9: 무서운 무기(총·칼·도끼·광선검…)를 든 플레이어 · 탈출 공룡 감지 → 겁에 질려 반대 방향으로 전력 도주 ──
      let fear = null;
      if (dm.burning <= 0) {
        fear = this._fearCheck(dm);
        if (ai.state === 'flee' && ai.threatKind) {
          if (fear) { ai.threatX = fear.tx; ai.threatZ = fear.tz; ai.fleeT = Math.max(ai.fleeT, 0.7); ai.threatKind = fear.kind; }
          else ai.threatKind = '';
        } else if (fear && ai.state !== 'flee') {
          ai.threatKind = fear.kind; ai.threatX = fear.tx; ai.threatZ = fear.tz;
          const wasF = ai.state;
          ai.state = 'flee'; ai.fleeT = Math.max(ai.fleeT, 1.8); ai.fleeAfterGetup = false;
          this._say(dm, fear.kind, undefined, true);
          if (wasF !== 'flee') this.events.push({ type: 'flee', id: dm.id, kind: fear.kind });
        }
      }

      // ── v9: 더미끼리 싸우기 — 위협이 없으면 서로 달려들어 주먹질·총격 ──
      if (this.dummyBrawl && !dm.isGiant && !(fear && ai.state === 'flee') && dm.burning <= 0 && ai.state !== 'brawl' && ai.state !== 'flee' && ai.state !== 'fetch' && ai.state !== 'knightChase') {
        ai.state = 'brawl'; ai.brawlScanT = 0; ai.brawlTargetId = -1;
      }
      // ── v16: 중세 기사 — 플레이어가 무기를 들면(또는 반격 중이면) 도망 대신 추격·칼 공격 상태로 ──
      if (dm.medieval && dm.burning <= 0 && ai.state === 'knightChase' && !this._medHostile(dm)) {
        // 무기를 집어넣고 시간이 지나면 추격을 멈추고 다시 마을을 배회한다
        ai.state = 'idle'; ai.waitT = 0.25 + this.rng() * 0.5; ai.moveAmt = 0; ai.runAmt = 0; ai.stuckT = 0;
        dm.knightHitDone = true; dm.attackAnim = 0;
      }
      if (dm.medieval && dm.burning <= 0 && this._medHostile(dm) && ai.state !== 'knightChase' && rd.state === 'kin') {
        this._knightProvoke(dm, pl.x, pl.z, { silent: true });
      }
      // 주우러 가던 총이 사라졌으면 포기
      if (dm.fetchWeaponId >= 0) {
        const fw = this.droppedWeapons.find((x) => x.id === dm.fetchWeaponId);
        if (!fw || fw.holderId >= 0) { dm.fetchWeaponId = -1; if (ai.state === 'fetch') ai.state = 'idle'; }
      }

      if (ai.state === 'flee') {
        ai.fleeT -= adt;
        let dx = ai.x - ai.threatX, dz = ai.z - ai.threatZ;
        let d = Math.hypot(dx, dz);
        if (d < 0.25) { const a = this.rng() * 6.28; dx = Math.sin(a); dz = Math.cos(a); d = 1; }
        let dirX = dx / d, dirZ = dz / d;
        // 허둥지둥 좌우로 살짝 휘청
        const wob = Math.sin(this.time * 3.1 + ai.seed) * 0.35;
        const cs = Math.cos(wob), sn = Math.sin(wob);
        const rx = dirX * cs - dirZ * sn, rz = dirX * sn + dirZ * cs;
        const baseRun = (crawl ? 0.85 : limping ? 2.35 : 4.7) * gMul;
        // 약한 타격을 맞아 움찔(플린치)하는 동안에는 발이 붙어 제자리에서 상체만 휘청 ★
        const stag = dm.flinch > 0.08 ? 0.12 : 1;
        const sp = baseRun * (headBad ? 0.88 : 1) * stag * windK;   // v15: 지치면 크게 느려짐
        const moved = this._moveAI(dm, rx, rz, sp, adt);
        if (moved < sp * adt * 0.25 && d < 6) {
          // 막히면 살짝 옆으로
          ai.threatX += (this.rng() - 0.5) * 2.5; ai.threatZ += (this.rng() - 0.5) * 2.5;
        }
        ai.moveAmt = stag < 1 ? 0.3 : (wind ? 0.6 : 1); ai.runAmt = wind ? 0.15 : (stag < 1 ? 0 : (crawl ? 0.25 : limping ? 0.55 : 1));
        ai.look = 0;
        if (!wind && ai.sayCd <= 0 && this.rng() < adt * 0.45) this._say(dm, ai.threatKind || 'flee');
        if (ai.fleeT <= 0) { ai.state = (this.dummyBrawl && !dm.isGiant) ? 'brawl' : 'idle'; ai.waitT = 0.4 + this.rng() * 0.9; ai.threatKind = ''; }
      } else if (ai.state === 'knightChase') {
        // ── v16: 중세 기사 — 무기를 든 플레이어를 향해 달려들어 칼을 휘두른다 (보병 4.7 · 기마 6.6 m/s · 스태미나 공통) ──
        const S = MEDIEVAL.sword;
        const mounted = !!dm.mounted;
        const atkRange = mounted ? S.mountedRange : S.range;
        if (dm.attackAnim > 0 && !dm.knightHitDone) {
          const k = 1 - dm.attackAnim / S.dur;
          if (k >= S.hitAt / S.dur) { dm.knightHitDone = true; this._knightStrike(dm, { mounted }); }
        }
        const kdx = pl.x - ai.x, kdz = pl.z - ai.z;
        const kdist = Math.hypot(kdx, kdz) || 1e-3;
        ai.facing = lerpAngle(ai.facing, Math.atan2(kdx, kdz), Math.min(1, adt * 10));
        dm.knightCd = Math.max(0, (dm.knightCd || 0) - adt);
        if (dm.attackAnim > 0) {
          // 휘두르는 동안: 보병은 제자리, 기병은 속도를 줄여 말을 몰며 베기
          ai.moveAmt = mounted ? 0.45 : 0.12; ai.runAmt = 0; ai.look = 0;
          if (mounted) this._moveAI(dm, kdx / kdist, kdz / kdist, MEDIEVAL.mountedSpeed * 0.32 * windK, adt, true);
        } else if (kdist > atkRange) {
          const baseSp = mounted ? MEDIEVAL.mountedSpeed : MEDIEVAL.footSpeed;
          const sp = baseSp * (headBad ? 0.88 : 1) * (crawl ? 0.2 : limping ? 0.55 : 1) * windK * (dm.flinch > 0.08 ? 0.25 : 1);
          const moved = this._moveAI(dm, kdx / kdist, kdz / kdist, sp, adt, mounted);
          ai.stuckT += moved < sp * adt * 0.3 ? adt : -adt * 2;
          if (ai.stuckT > 1.0) {
            // 막히면 옆으로 비켜 돌아간다
            const side = (dm.id % 2) ? 1 : -1;
            const ox = kdx / kdist - (kdz / kdist) * side * 0.8, oz = kdz / kdist + (kdx / kdist) * side * 0.8;
            const ol = Math.hypot(ox, oz) || 1;
            this._moveAI(dm, ox / ol, oz / ol, sp, adt, mounted);
            if (ai.stuckT > 2.4) ai.stuckT = 0;
          }
          ai.moveAmt = 1; ai.runAmt = wind ? 0.15 : (dm.flinch > 0.08 ? 0 : (crawl ? 0.25 : limping ? 0.55 : 1)); ai.look = 0;
          if (!wind && dm.flinch <= 0.08 && ai.sayCd <= 0 && this.rng() < adt * 0.22) this._say(dm, 'knight');
        } else {
          // 사거리 안 — 멈춰 서서(기병은 말 위에서) 칼을 휘두른다
          ai.moveAmt = 0; ai.runAmt = 0; ai.look = 0;
          if (dm.knightCd <= 0 && dm.flinch <= 0.08) {
            dm.knightCd = mounted ? (S.mountedCdMin + this.rng() * (S.mountedCdMax - S.mountedCdMin)) : (S.cooldownMin + this.rng() * (S.cooldownMax - S.cooldownMin));
            dm.attackAnim = S.dur; dm.knightHitDone = false; dm.knightSwings = (dm.knightSwings || 0) + 1;
            this.events.push({ type: 'knightSwing', id: dm.id, x: ai.x, z: ai.z, yaw: ai.facing, mounted, n: dm.knightSwings });
          }
        }
      } else if (ai.state === 'fetch') {
        // 바닥의 총으로 달려가 주워 든다
        const w = this.droppedWeapons.find((x) => x.id === dm.fetchWeaponId);
        if (!w) { ai.state = 'idle'; }
        else {
          const dx = w.x - ai.x, dz = w.z - ai.z, dist = Math.hypot(dx, dz);
          if (dist < 1.15) {
            w.holderId = dm.id; dm.gunId = w.weaponId; dm.fetchWeaponId = -1; dm.gunCd = 0.8 + this.rng() * 0.6;
            ai.state = (this.dummyBrawl && !dm.isGiant) ? 'brawl' : 'idle'; ai.waitT = 0.3 + this.rng() * 0.6; ai.moveAmt = 0; ai.runAmt = 0;
            this.events.push({ type: 'weaponPickup', id: w.id, weaponId: w.weaponId, dummyId: dm.id, x: w.x, z: w.z });
          } else {
            const sp = (crawl ? 0.85 : limping ? 2.1 : 3.85) * gMul * windK;
            const moved = this._moveAI(dm, dx / dist, dz / dist, sp, adt);
            ai.stuckT += moved < sp * adt * 0.3 ? adt : -adt * 2;
            if (ai.stuckT > 1.3) { dm.fetchWeaponId = -1; w.fetchDummyId = -1; ai.stuckT = 0; ai.state = 'idle'; }
            ai.moveAmt = 1; ai.runAmt = wind ? 0.15 : (crawl ? 0.2 : 0.85); ai.look = 0;
          }
        }
      } else if (ai.state === 'brawl') {
        // ── 더미끼리 싸우기: 가까운 다른 더미를 타깃으로 삼아 달려들어 주먹질(총을 들었으면 사격) ──
        ai.brawlScanT -= adt;
        let tgt = dm.brawlTargetId >= 0 ? this.dummies.find((d) => d.id === dm.brawlTargetId) : null;
        if (tgt && (!tgt.alive || tgt.frozen || tgt.beingEaten || tgt === dm)) tgt = null;
        if (!tgt || ai.brawlScanT <= 0) { ai.brawlScanT = 0.9 + this.rng() * 0.8; tgt = this._pickBrawlTarget(dm); dm.brawlTargetId = tgt ? tgt.id : -1; }
        if (!tgt) {
          ai.moveAmt = 0; ai.runAmt = 0;
          ai.waitT -= adt; ai.look = Math.sin(this.time * 1.5 + ai.seed) * 0.6;
          if (ai.waitT <= 0) { this._pickWaypoint(dm); ai.state = 'walk'; } // 타겟이 없으면 잠깐 산책
        } else {
          const dx = tgt.ai.x - ai.x, dz = tgt.ai.z - ai.z, dist = Math.hypot(dx, dz) || 1;
          if (dm.gunId && isGunWeapon(dm.gunId) && dist > 2.0) {
            // 총을 든 더미: 거리를 두고 서서 사격
            ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, adt * 9));
            dm.gunCd -= adt;
            if (dm.gunCd <= 0) { dm.gunCd = 0.8 + this.rng() * 0.35; this._dummyShoot(dm, { dm: tgt }); }
            ai.moveAmt = 0; ai.runAmt = 0; ai.look = 0;
          } else if (dist > 1.35 * (1 + 0.5 * ((tgt.scale || 1) - 1))) {
            const sp = (crawl ? 0.85 : limping ? 2.2 : 4.0) * gMul * windK;
            this._moveAI(dm, dx / dist, dz / dist, sp * (dm.flinch > 0.08 ? 0.2 : 1), adt);
            ai.moveAmt = 1; ai.runAmt = wind ? 0.15 : (crawl ? 0.25 : limping ? 0.55 : 0.92); ai.look = 0;
          } else {
            ai.moveAmt = 0; ai.runAmt = 0;
            ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, adt * 12));
            dm.attackCd = Math.max(0, (dm.attackCd || 0) - adt);
            if (dm.attackCd <= 0 && dm.flinch <= 0.08) {
              dm.attackCd = 0.62 + this.rng() * 0.32; dm.attackAnim = 0.26;
              const tc = tgt.rd.center();
              const mw = dm.gunId && !isGunWeapon(dm.gunId) ? WEAPON_BY_ID[dm.gunId] : null;
              this.applyHit(tgt, {
                point: { x: tc.x, y: tc.y, z: tc.z }, dir: { x: dx / dist, y: 0.12, z: dz / dist },
                damage: mw ? Math.min(40, (mw.damage || 10) * 0.62) : 6.5 + this.rng() * 3.5,
                impulse: mw ? 14 : 9, up: 2.2, radius: 0.5, source: mw ? 'dummyMelee' : 'brawl', fromX: ai.x, fromZ: ai.z, alertRadius: 0,
                byDummyId: dm.id, dismember: !!(mw && ['katana', 'chainsaw', 'axe', 'lightsaber'].includes(mw.id)) && this.rng() < 0.35,
              });
              this.events.push({ type: 'brawlHit', id: dm.id, x: tc.x, y: tc.y, z: tc.z, hit: true });
              if (this.rng() < 0.3) this._say(dm, 'brawl');
            }
          }
        }
      } else if (ai.state === 'walk') {
        const dx = ai.tx - ai.x, dz = ai.tz - ai.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.55) { ai.state = 'idle'; ai.waitT = 1.0 + this.rng() * 2.4; ai.moveAmt = 0; ai.runAmt = 0; }
        else {
          const dirX = dx / dist, dirZ = dz / dist;
          const walkSp = (crawl ? 0.68 : limping ? 1.05 : (dm.mounted ? MEDIEVAL.mountedWalk : MEDIEVAL.patrolWalk)) * (headBad ? 0.86 : 1) * (dm.flinch > 0.08 ? 0.25 : 1) * gMul;
          const moved = this._moveAI(dm, dirX, dirZ, walkSp, adt);
          ai.stuckT += moved < walkSp * adt * 0.3 ? adt : -adt * 2;
          if (ai.stuckT > 0.9) { this._pickWaypoint(dm); ai.stuckT = 0; }
          ai.moveAmt = 1; ai.runAmt = crawl ? 0.12 : limping ? 0.25 : (dm.mounted ? 0.5 : 0.15);
          ai.look = lerp(ai.look, 0, Math.min(1, adt * 4));
        }
      } else {
        ai.waitT -= adt; ai.moveAmt = 0; ai.runAmt = 0;
        ai.look = Math.sin(this.time * 1.5 + ai.seed) * 0.75;
        if (ai.waitT <= 0) { this._pickWaypoint(dm); ai.state = 'walk'; }
      }

      // 총/무기를 든 일반 더미: 총이면 사격, 근접 무기면 달려들어 휘두른다 (v9.1: 모든 무기 줍기)
      if (dm.gunId && isMeleeWeapon(dm.gunId) && dm.kind === 'civilian' && !dm.isGiant && ai.state !== 'brawl' && ai.state !== 'flee' && ai.state !== 'fetch' && dm.burning <= 0) {
        const mw = WEAPON_BY_ID[dm.gunId];
        const dinoM = this._nearestEscapedDino(ai.x, ai.z, 12);
        const odM = dinoM ? null : this._nearestOtherHuman(dm, 11);
        const mx = dinoM ? dinoM.x : odM ? odM.ai.x : null, mz = dinoM ? dinoM.z : odM ? odM.ai.z : null;
        if (mx !== null) {
          const mdx = mx - ai.x, mdz = mz - ai.z, md = Math.hypot(mdx, mdz) || 1;
          ai.facing = lerpAngle(ai.facing, Math.atan2(mdx, mdz), Math.min(1, adt * 9));
          if (md > 1.7) { this._moveAI(dm, mdx / md, mdz / md, 4.2 * gMul * windK, adt); ai.moveAmt = 1; ai.runAmt = wind ? 0.15 : 0.7; }
          else {
            ai.moveAmt = 0; ai.runAmt = 0; dm.gunCd -= adt;
            if (dm.gunCd <= 0) {
              dm.gunCd = 0.85 + this.rng() * 0.3; dm.attackAnim = 0.24;
              if (dinoM) { this.damageDino(dinoM, Math.min(34, (mw.damage || 10) * 0.5), { source: 'dummyMelee', x: mx, y: 1.0, z: mz }); }
              else if (odM) {
                const tc2 = odM.rd.center();
                this.applyHit(odM, { point: { x: tc2.x, y: tc2.y, z: tc2.z }, dir: { x: mdx / md, y: 0.12, z: mdz / md }, damage: Math.min(40, (mw.damage || 10) * 0.62), impulse: 14, up: 2.4, radius: 0.5, source: 'dummyMelee', fromX: ai.x, fromZ: ai.z, alertRadius: 0, byDummyId: dm.id, dismember: ['katana', 'chainsaw', 'axe', 'lightsaber'].includes(mw.id) && this.rng() < 0.35 });
              }
              this.events.push({ type: 'brawlHit', id: dm.id, x: mx, y: 1.0, z: mz, hit: true, weaponId: mw.id });
            }
          }
        }
      }
      if (dm.gunId && isGunWeapon(dm.gunId) && dm.kind === 'civilian' && !dm.isGiant && ai.state !== 'brawl' && ai.state !== 'flee' && ai.state !== 'fetch' && dm.burning <= 0) {
        let gt = null;
        const dino = this._nearestEscapedDino(ai.x, ai.z, 28);
        if (dino) gt = { dino };
        else if (!this.dummyBrawl) { const od = this._nearestOtherHuman(dm, 16); if (od) gt = { dm: od }; }
        if (gt) {
          const gx = gt.dino ? gt.dino.x : gt.dm.ai.x, gz = gt.dino ? gt.dino.z : gt.dm.ai.z;
          const gdx = gx - ai.x, gdz = gz - ai.z, gd = Math.hypot(gdx, gdz) || 1;
          if (gd > 1.8) {
            ai.facing = lerpAngle(ai.facing, Math.atan2(gdx, gdz), Math.min(1, adt * 9));
            dm.gunCd -= adt;
            if (dm.gunCd <= 0) { dm.gunCd = 1.05 + this.rng() * 0.55; this._dummyShoot(dm, gt); }
            ai.moveAmt = 0; ai.runAmt = 0; ai.look = 0;
          }
        }
      }

      // 플레이어가 바짝 다가오면 살짝 놀라 도망 (더미끼리 싸우기 중에는 계속 싸운다)
      if (ai.state !== 'flee' && dm.burning <= 0 && !(this.dummyBrawl && !dm.isGiant)) {
        const pd = Math.hypot(ai.x - pl.x, ai.z - pl.z);
        if (pd < 1.55) { this.flee(dm, pl.x, pl.z); }
      }

      // ── v15: 달리기 스태미나 갱신 — 실제로 빠르게 달린 시간만 소모(7초 → 지침 2.5~3.4초) ──
      {
        const movedSpd = Math.hypot(ai.x - startX, ai.z - startZ) / Math.max(adt, 1e-4);
        const sprinting = ai.exhaustT <= 0 && ai.moveAmt > 0 && (ai.runAmt || 0) >= STA.runAmtMin && movedSpd >= STA.runSpeedMin;
        if (ai.exhaustT > 0) {
          ai.exhaustT = Math.max(0, ai.exhaustT - adt);
          ai.sta = Math.min(1, ai.sta + STA.restRec * adt);
          if (ai.exhaustT <= 0) { ai.sta = Math.max(ai.sta, STA.resumeSta); ai.sayCd = Math.min(ai.sayCd, 0.5); }
        } else if (sprinting) {
          ai.sta = Math.max(0, ai.sta - adt / STA.runTime);
          if (ai.sta <= 0) {
            ai.exhaustT = STA.exhaustMin + this.rng() * (STA.exhaustMax - STA.exhaustMin);
            ai.pantK = Math.max(ai.pantK || 0, 0.35);
            this._say(dm, 'pant', undefined, true);
            this.events.push({ type: 'exhaust', id: dm.id, x: ai.x, z: ai.z });
          }
        } else {
          ai.sta = Math.min(1, ai.sta + STA.restRec * adt);   // 서 있거나 천천히 걸을 때 서서히 회복
        }
        const tgtK = ai.exhaustT > 0 ? 1 : 0;
        ai.pantK = (ai.pantK || 0) + (tgtK - (ai.pantK || 0)) * Math.min(1, adt * 7);
        if (ai.exhaustT > 0 && ai.sayCd <= 0 && this.rng() < adt * 0.9) this._say(dm, 'pant');
      }

      // ── 포즈 ──
      const moving = ai.moveAmt > 0;
      const gPhase = dm.isGiant ? 0.52 : (dm.mounted ? 0.55 : 1); // 거인은 묵직하고 느린 걸음걸이 · 말은 긴 다리의 갤롭 리듬
      ai.phase += adt * (moving ? lerp(7.2, 11.5, ai.runAmt || 0) : 1.5) * (crawl ? 0.85 : 1) * gPhase;
      if (dm.attackAnim > 0) dm.attackAnim = Math.max(0, dm.attackAnim - adt);
      // 약한 타격을 맞으면 서서 움찔(플린치): 맞은 방향으로 상체가 튕기고 팔이 휘청
      const fl = dm.flinch > 0 ? Math.min(1, dm.flinch / (FLINCH_TIME * 0.55)) : 0;
      const flBack = fl ? -(Math.sin(ai.facing) * dm.flinchDir.x + Math.cos(ai.facing) * dm.flinchDir.z) : 0;
      let poseArmR = armBadR ? 'limp' : undefined, poseArmL = armBadL ? 'limp' : undefined;
      if (!armBadR) {
        if (dm.medieval && dm.attackAnim > 0.02) {
          // v16: 중세 기사 칼 휘두르기 — 머리 위로 치켜들었다가(0~0.4) 앞아래로 크게 내리베기
          const ak = clamp(1 - dm.attackAnim / MEDIEVAL.sword.dur, 0, 1);
          const sw2 = ak < 0.4 ? 1.05 + (ak / 0.4) * 1.55 : 2.6 - ((ak - 0.4) / 0.6) * 1.85;
          poseArmR = { swing: sw2, spread: 0.26, bend: 0.32 };
          if (!armBadL && !dm.mounted) poseArmL = { swing: ak < 0.4 ? 1.3 : 0.8, spread: 0.3, bend: 0.7 };
        } else if (dm.medieval) {
          // 칼을 든 자세 — 추격 중엔 앞으로 들고, 배회 중엔 살짝 내려 쥔다
          const chasing = ai.state === 'knightChase';
          poseArmR = chasing ? { swing: 0.96 + Math.sin(ai.phase) * 0.1, spread: 0.28, bend: 0.6 } : { swing: 0.58 + Math.sin(ai.phase * 0.5) * 0.05, spread: 0.3, bend: 0.92 };
          if (dm.mounted && !armBadL) poseArmL = undefined;
        } else if (dm.attackAnim > 0.02) {
          // 주먹질(또는 총 발사 반동) 팔 동작
          const ak = 1 - dm.attackAnim / 0.26;
          const ext = Math.sin(clamp(ak, 0, 1) * Math.PI);
          if (ai.state === 'brawl' && dm.gunId) poseArmR = { swing: 1.38 + ext * 0.12, spread: 0.14, bend: 0.34 };
          else poseArmR = { swing: 0.5 + ext * 1.0, spread: 0.2, bend: 0.9 - ext * 0.85 };
        } else if (dm.gunId && ai.state !== 'flee' && ai.state !== 'fetch') {
          poseArmR = { swing: 1.36, spread: 0.16, bend: 0.36 };
          if (!armBadL) poseArmL = { swing: 1.4, spread: 0.24, bend: 0.5 };
        }
      }
      if (dm.medieval && dm.mounted && !crawl) {
        // v16: 말을 탄 기사 — 안장 위 승마 자세(다리를 벌리고 왼손은 고삐, 오른손은 칼)
        writeRidePose(rd, {
          x: ai.x, y: 0, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time,
          walk: ai.moveAmt, run: ai.runAmt || 0, seatY: MEDIEVAL.rideY,
          armR: poseArmR && typeof poseArmR === 'object' ? poseArmR : undefined,
          leanAdd: dm.attackAnim > 0.02 ? 0.14 : (ai.state === 'knightChase' ? 0.08 : 0),
          flinch: fl, flinchBack: flBack, jolt: this._joltOf(dm),
        });
      } else if (crawl) {
        writeCrawlPose(rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, look: ai.look * 0.5, armL: armBadL, armR: armBadR });
      } else {
        writeHumanPose(rd, {
          x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time,
          walk: ai.moveAmt, run: ai.runAmt || 0, look: ai.look * (1 - 0.65 * (ai.pantK || 0)),
          limpSide, limpAmt,
          panic: ai.state === 'flee' && !crawl && (ai.pantK || 0) < 0.5,
          armL: poseArmL,
          armR: poseArmR,
          flinch: fl, flinchBack: flBack,
          jolt: this._joltOf(dm),
          pant: ai.pantK || 0,   // v15: 지친 더미의 가쁜 숨(상체 숙임·어깨 들썩임·무릎에 손)
        });
      }
      scaleKinPose(rd, ai.x, ai.z, dm.scale || 1);
    }
  }

  // ── 데미지 / 타격 ────────────────────────────────────────────
  nearestNode(dm, point) {
    const rd = dm.rd;
    let bi = 0, bd = 1e9;
    for (let i = 0; i < rd.nodes.length; i++) {
      const n = rd.nodes[i];
      const d = Math.hypot(n.x - point.x, n.y - point.y, n.z - point.z) - n.r;
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: Math.max(0, bd), node: rd.nodes[bi] };
  }

  nearestDummyTo(point, maxDist = 99) {
    let best = null, bd = maxDist;
    for (const dm of this.allHumans()) {
      const near = this.nearestNode(dm, point);
      if (near.d < bd) { bd = near.d; best = dm; }
    }
    return best;
  }

  _addCombo() {
    this.combo++;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (this.combo > this.save.bestCombo) this.save.bestCombo = this.combo;
    if (this.combo >= 2 && [3, 5, 8, 12, 16, 20, 30, 40, 50].includes(this.combo)) {
      this.events.push({ type: 'combo', combo: this.combo, mult: comboMult(this.combo) });
    }
  }

  _gainCoins(amount, x, y, z) {
    if (!(amount > 0)) return 0;
    this.save.coins += amount;
    this.events.push({ type: 'coins', amount, x, y, z });
    return amount;
  }

  // 직접 HP 데미지 (도트·빔 등)
  _damageDirect(dm, amount, part, opts = {}) {
    if (!dm.alive || !(amount > 0)) return 0;
    const dealt = Math.min(dm.hp, amount);
    dm.hp = Math.max(0, dm.hp - dealt);
    this.save.totalDamage += dealt;
    dm.hurtTimer = 0.5;
    if (dm.medieval && opts.source && opts.source !== 'burn' && opts.source !== 'dot') dm.knightAggroT = Math.max(dm.knightAggroT || 0, MEDIEVAL.aggroTime);
    const coins = this._gainCoins(coinGain(dealt, opts.noCombo ? 1 : this.combo, dm.skin.coinMult), null, null, null);
    if (!opts.noCombo) this._addCombo();
    if (opts.addPartDmg && part && dm.partDmg[part] !== undefined) {
      dm.partDmg[part] += amount;
      // v8: 지우 님 요청 — 부위 내구도가 닳아도 몸이 자동으로 분리되지 않는다 (절단 무기의 dismember 만 예외).
      //   타박 → 골절 상태(절뚝임·기어가기 등 부상 연출)까지만 적용된다.
      this._refreshPartState(dm, part);
    }
    const c = dm.rd.center();
    if (dealt > 0.4) this.events.push({ type: 'dot', id: dm.id, amount: dealt, x: c.x, y: c.y + 0.6, z: c.z, source: opts.source });
    if (dm.hp <= 0) this._kill(dm, { x: c.x, y: c.y, z: c.z }, opts.source);
    else if (dealt > 0) this._notifyHurt(dm);
    return dealt;
  }

  // 다친 더미 → 의사(구급요원) 소환 예약 (일반 더미만 · 생존 중인 더미만)
  _notifyHurt(dm) {
    if (!dm || !dm.alive || dm.kind !== 'civilian') return;
    if (this.agentRemote) return;   // v15: 의사 소환은 호스트 권위 (게스트는 스냅샷으로 의사를 본다)
    dm.docSeen = this.time;
    if (this._docCd > 0) return;
    if (this.agents.length > 40) return;
    let docs = 0;
    for (const a of this.agents) if (a.kind === 'doctor' && a.alive) { docs++; if (a.docTargetId === dm.id) return; }
    if (docs >= 3) return;
    // 근처(6~11m) 빈 자리를 찾아 의사 소환
    let sx = 0, sz = 0, ok = false;
    for (let k = 0; k < 10 && !ok; k++) {
      const ang = this.rng() * Math.PI * 2, rad = 6 + this.rng() * 5;
      const tx = dm.ai.x + Math.cos(ang) * rad, tz = dm.ai.z + Math.sin(ang) * rad;
      const res = resolveCircle(tx, tz, 0.45, this.obstacles, this.stage.halfX - 1.5, this.stage.halfZ - 1.5);
      if (Math.hypot(res.x - tx, res.z - tz) < 1.5) { sx = res.x; sz = res.z; ok = true; }
    }
    if (!ok) { const res = resolveCircle(dm.ai.x + 4, dm.ai.z + 4, 0.45, this.obstacles, this.stage.halfX - 1.5, this.stage.halfZ - 1.5); sx = res.x; sz = res.z; }
    this._docCd = 0.7;
    this._spawnAgent('doctor', 'doctor', sx, sz, { targetId: dm.id });
    this.events.push({ type: 'doctorCalled', id: dm.id, x: sx, z: sz });
  }

  applyHit(dm, hit) {
    const rd = dm.rd;
    const point = hit.point;
    const dir = hit.dir || { x: 0, y: 1, z: 0 };
    const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const d = { x: dir.x / dl, y: dir.y / dl, z: dir.z / dl };
    const imp = hit.impulse || 0;
    const up = hit.up || 0;

    // v9: 거인은 단단한 피부·묵직한 무게 — 받는 피해가 확 줄고 넉백을 거의 흘려버린다
    if (dm.isGiant) {
      hit = { ...hit, damage: (hit.damage || 0) * GIANT.damageTaken, impulse: imp * GIANT.knockbackResist, up: up * GIANT.knockbackResist, alwaysTopple: hit.alwaysTopple && (hit.damage || 0) >= 90 ? true : false };
      // v10: 나를 때린 공격자를 기억 → 거인이 그쪽으로 당당히 다가가 싸운다
      const src = hit.source || '';
      if (src === 'dino' || src === 'dinoSkill' || src === 'raptor') { const dn = this._nearestEscapedDino(dm.ai.x, dm.ai.z, 80); if (dn) dm.giantAttacker = { kind: 'dino', id: dn.id, t: this.time }; }
      else if (UNIT_TYPES[src] || src === 'security') { let best = null, bd = 60; for (const a of this.agents) { if (a.alive && a.kind === src) { const dd = Math.hypot(a.ai.x - dm.ai.x, a.ai.z - dm.ai.z); if (dd < bd) { bd = dd; best = a; } } } if (best) dm.giantAttacker = { kind: 'agent', id: best.id, t: this.time }; }
      else if (src && src !== 'giantSwing' && src !== 'giantSkill') dm.giantAttacker = { kind: 'player', id: -1, t: this.time };
    }
    // 강한 넉백인지 판정 (충격량 벡터 크기 · 무기 topple 플래그 · 무게 충격 hit.alwaysTopple)
    const impPow = Math.hypot(imp, up);
    const heavyHit = dm.isGiant ? false : (hit.alwaysTopple === true || impPow >= TOPPLE_IMPULSE || hit.topple === true);
    let impulseApplied = 0;
    const impA = hit.impulse || 0, upA = hit.up || 0;
    if (!hit.silentImpulse && (impA > 0 || upA > 0)) {
      if (dm.frozen) {
        if (impA > 0 && rd.rigid) {
          const dv = impA / 6.5;
          rd.rigid.vx += d.x * dv; rd.rigid.vy += d.y * dv + upA / 6.5; rd.rigid.vz += d.z * dv;
        }
      } else {
        // 약한 넉백이면 아직 깨우지 않는다(wake=false): 아래에서 HP·부위 상태를 보고 넘어질지 결정.
        // 임펄스 자체는 노드에 전해 두므로, 머리·다리 절단이나 KO 로 넘어지면 그 속도가 실린다.
        impulseApplied = rd.impulseAt(point, d.x * impA, d.y * impA + upA, d.z * impA, hit.radius ?? 0.55, heavyHit);
      }
    }
    if (!dm.alive) return { dealt: 0, ko: false, dead: true, coins: 0, impulseApplied };

    const near = this.nearestNode(dm, point);
    const part = hit.part || near.node.group;
    const zone = ZONE_MULT[part] ?? 1;
    const dmg = hit.damage || 0;

    // 얼어붙은 더미 → 깨짐!
    if (dm.frozen && !hit.noShatter && (dmg >= 6 || imp >= 6 || up >= 6)) {
      return this._shatter(dm, point, d, hit.source || 'shatter', dmg, part, hit);
    }

    let crit = false;
    if (!hit.noCrit && dmg >= 8) {
      if (part === 'head' && dmg >= 11) crit = true;
      else if (dmg >= 18 && this.rng() < 0.14) crit = true;
    }
    // 저격총 헤드샷은 특대 데미지 (×2.0) · 그 외 치명타 ×1.5
    let dealt = dmg * zone * (crit ? (hit.source === 'sniper' && part === 'head' ? 2.0 : 1.5) : 1);
    const wasAlive = dm.alive;
    dealt = Math.min(dm.hp, dealt);
    if (dealt <= 0 && !hit.noCombo && dmg <= 0) return { dealt: 0, ko: false, coins: 0, impulseApplied };

    dm.hp = Math.max(0, dm.hp - dealt);
    if (hit && hit.byDummyId !== undefined) dm._lastByDummy = hit.byDummyId;
    dm.hitFlash = Math.min(0.8, 0.32 + dealt / 75);
    dm.hurtTimer = 0.55;
    // v16: 중세 기사는 플레이어에게 맞으면 반격 상태가 된다 (빈손이어도 맞으면 달려든다)
    if (dm.medieval && dmg > 0 && hit.byDummyId === undefined && hit.source !== 'sync' && hit.source !== 'burn') dm.knightAggroT = Math.max(dm.knightAggroT || 0, MEDIEVAL.aggroTime);
    dm.shake = Math.max(dm.shake, Math.min(1, (dmg + imp * 0.4) / 60));
    this.save.totalDamage += dealt;

    // 부위 피해 누적 → 부상 단계 / 부위 분리 (카타나 절단 dismember 는 내구도와 무관하게 즉시 분리)
    let broke = null;
    if (dmg > 0) {
      dm.partDmg[part] = (dm.partDmg[part] || 0) + dmg;
      // v8: 부위 분리(절단)는 절단 전용 무기(dismember: 카타나·전기톱·양손 도끼·광선검)로 직접 베어낸 경우에만!
      //   폭발·총격·해머 같은 충격 피해로는 부위 내구도가 닳아도 몸이 떨어져 나가지 않는다.
      if (part !== 'body' && !rd.broken[part] && hit.dismember === true && DISMEMBER_GROUPS.includes(part)) {
        if (rd.breakGroup(part)) {
          broke = part;
          dm.partDmg[part] = Math.max(dm.partDmg[part], this.partMax(dm, part));
        }
      }
      this._refreshPartState(dm, part, near.node, { noFaint: !heavyHit });
      if (broke) {
        dm.partState[part] = 'destroyed';
        this.events.push({ type: 'injury', id: dm.id, part, prev: 'fractured', state: 'destroyed', x: near.node.x, y: near.node.y + 0.25, z: near.node.z, cut: !!hit.dismember || undefined });
      }
    }

    // ── 넘어짐(래그돌) vs 움찔(플린치) ──
    // 강한 넉백 · HP 0 · 다리 절단/골절 · 머리 절단 · 기절일 때만 풀 래그돌로 쓰러진다.
    // 약한 넉백(돌격소총 · 카타나 날 · 가벼운 펀치)은 HP 가 남고 다리가 멀쩡하면 서서 움찔만 한다 (팔 절단도 서서 계속 이동).
    const upright = rd.state === 'kin' || rd.state === 'stand';
    if (dmg > 0 && upright && dm.alive && !rd.frozen) {
      const legHurt = dm.partState.legL === 'fractured' || dm.partState.legL === 'destroyed' || dm.partState.legR === 'fractured' || dm.partState.legR === 'destroyed' || !!rd.broken.legL || !!rd.broken.legR;
      const shouldTopple = heavyHit || legHurt || dm.hp <= 0 || !!rd.broken.head || dm.faint > 0;
      if (shouldTopple) {
        rd.wake(); dm.wasRagdoll = true;
        dm.ai.moveAmt = 0; dm.ai.state = 'idle'; dm.ai.fleeT = 0;
        // v16: 중세 기마병이 강한 타격으로 말에서 떨어지면(생존 시) 보병으로 재정식
        if (dm.medieval && dm.mounted && dm.hp > 0 && !rd.broken.head) { dm.mounted = false; dm.knightAggroT = Math.max(dm.knightAggroT || 0, MEDIEVAL.aggroTime); }
      } else {
        dm.flinch = Math.max(dm.flinch, FLINCH_TIME * (0.7 + Math.min(0.6, dmg / 40)));
        dm.flinchDir.x = d.x; dm.flinchDir.z = d.z;
        // v11: 칼·총 등 넘어지지 않는 약한 피격에도 몸이 분명하게 흔들리도록 스프링 진동(jolt) 부여
        //   맞은 방향을 더미의 몸통 기준 앞뒤(f)·좌우(s) 성분으로 나눠 상체·머리가 그 방향으로 젖혀졌다가 진동하며 감쇠
        //   연타 시에는 기존 진동 위에 중첩하툘 강도는 1로 클램프 (과도하게 쪼그러지는 것 방지)
        const jYaw = dm.ai.facing, jcy = Math.cos(jYaw), jsy = Math.sin(jYaw);
        const jNew = Math.min(1, 0.55 + (dmg + Math.abs(imp) * 0.4) / 60);
        const jOld = dm.joltT > 0 ? dm.joltAmt * (dm.joltT / (dm.joltDur || 0.28)) : 0;
        dm.joltAmt = Math.min(1, Math.max(jNew, jOld + 0.1));
        dm.joltDur = 0.2 + 0.14 * dm.joltAmt; // 0.2~0.34초 감쇠 진동
        dm.joltT = dm.joltDur;
        dm.joltF = d.x * jsy + d.z * jcy;
        dm.joltS = d.x * jcy - d.z * jsy;
        this.flee(dm, hit.fromX ?? this.player.x, hit.fromZ ?? this.player.z, { silent: true });
      }
    }
    // v16: 기마 중세 기사가 생존 상태로 어떤 경로로든 래그돌이 되면 말에서 떨어져 보병으로 재정식
    if (dm.medieval && dm.mounted && dm.alive && dm.hp > 0 && rd.state !== 'kin' && rd.state !== 'stand' && rd.state !== 'getup') {
      dm.mounted = false; dm.knightAggroT = Math.max(dm.knightAggroT || 0, MEDIEVAL.aggroTime);
    }

    if (dealt > 0) {
      if (!hit.noCombo) this._addCombo();
      const comboMultNow = comboMult(this.combo);
      let coins = coinGain(dealt, hit.noCombo ? 1 : this.combo, dm.skin.coinMult);
      if (broke) coins += Math.round(12 * dm.skin.coinMult);
      this._gainCoins(coins, point.x, point.y, point.z);

      this.events.push({
        type: 'hit', id: dm.id, skinId: dm.skinId, x: point.x, y: point.y, z: point.z,
        dx: d.x, dy: d.y, dz: d.z, dealt, damage: dmg, crit, part, group: part, broke, coins,
        source: hit.source || 'hit', impulse: imp, combo: this.combo, comboMult: comboMultNow,
        hp: dm.hp, maxHp: dm.maxHp,
      });
      if (broke) this.events.push({ type: 'break', id: dm.id, skinId: dm.skinId, part: broke, x: near.node.x, y: near.node.y, z: near.node.z, coins: Math.round(12 * dm.skin.coinMult) });

      let ko = false;
      if ((dm.hp <= 0 || broke === 'head') && wasAlive) {
        if (broke && part === 'head') this._addCombo();
        ko = this._kill(dm, point, hit.source || 'hit', dmg);
      } else {
        // 맞은 순간 짧은 비명 말풍선 (골절·기절·연소 등 이미 외친 경우는 sayCd로 걸러짐)
        if (dm.alive && !dm.frozen && this.rng() < 0.55) this._say(dm, 'pain');
        // 머리 강타(강한 넉백에 한함) → 잠시 기절
        if (part === 'head' && dmg >= 15 && heavyHit && dm.alive && !dm.frozen) this._faint(dm, 2.4 + this.rng() * 1.4);
        // 살아있으면 도망 준비
        if (dm.alive) {
          dm.fleeAfterGetup = true;
          dm.threatX = hit.fromX ?? this.player.x;
          dm.threatZ = hit.fromZ ?? this.player.z;
        }
      }
      // 주변 더미 놀라 도망
      this._alertNear(point.x, point.z, hit.alertRadius ?? 5.5, 0.55);
      if (dm.alive) this._notifyHurt(dm);
      return { dealt, crit, part, broke, ko, coins, impulseApplied, combo: this.combo };
    }
    // 순수 넉백(데미지 0)
    if (hit.alertRadius) this._alertNear(point.x, point.z, hit.alertRadius, 0.6);
    return { dealt: 0, ko: false, coins: 0, impulseApplied };
  }

  _shatter(dm, point, dir, source, baseDmg = 0, part = 'body', hit = {}) {
    const rd = dm.rd;
    rd.unfreezeRigid(); rd.frozenShake = 0;
    dm.frozen = false; dm.freeze = 0; dm.frozenTime = 0;
    if (!dm.alive) return { dealt: 0, ko: false, coins: 0, shatter: true };
    const bonus = 20 + baseDmg * 1.9;
    const dealt = Math.min(dm.hp, bonus);
    dm.hp = Math.max(0, dm.hp - dealt);
    this.save.totalDamage += dealt;
    dm.hitFlash = 1;
    this._addCombo();
    const coins = this._gainCoins(coinGain(dealt, this.combo, dm.skin.coinMult) + Math.round(25 * dm.skin.coinMult), point.x, point.y, point.z);
    // v8: 얼음이 깨질 때도 팔다리가 자동으로 분리되지 않는다 — 보너스 데미지와 함께 온몸이 그대로 무너진다.
    dm.wasRagdoll = true;
    this.events.push({
      type: 'shatter', id: dm.id, skinId: dm.skinId, x: point.x, y: point.y, z: point.z, dx: dir.x, dy: dir.y, dz: dir.z,
      dealt, coins, combo: this.combo, source,
    });
    let ko = false;
    if (dm.hp <= 0) ko = this._kill(dm, point, 'shatter');
    else { dm.fleeAfterGetup = true; dm.threatX = this.player.x; dm.threatZ = this.player.z; }
    return { dealt, ko, coins, shatter: true, combo: this.combo, impulseApplied: 0 };
  }

  _kill(dm, point, source, overkill = 0) {
    const rd = dm.rd;
    if (!dm.alive) return false;
    dm.alive = false;
    dm.hp = 0;
    dm.frozen = false; dm.burning = 0; dm.freeze = 0; dm.faint = 0;
    rd.unfreezeRigid();
    rd.autoGetUp = false;
    // v8: 지우 님 요청 "죽었을 때 몸이 분리되지 않게" — KO 순간 breakAll() 로 머리·팔·다리를 떼어내지 않고
    //   온전한 한 덩어리 래그돌로 힘없이 쓰러진다. (절단 무기로 이미 베어낸 부위만 그대로 분리 상태 유지)
    if (this.grabbedId === dm.id) this.grabbedId = -1;
    // KO 순간 위로 튀기는 과한 넉백 임펄스 없음 — 힘이 풀려 그대로 쓰러지는 래그돌
    const reward = source === 'dino' ? 0 : koReward(dm.skin);
    if (source !== 'dino') {
      this.save.kills = (this.save.kills || 0) + 1;
      this.kills = this.save.kills;
      this._gainCoins(reward, point.x, point.y + 0.3, point.z);
      this.comboTimer = COMBO_WINDOW;
    }
    const kind = dm.kind || 'civilian';
    if (kind === 'civilian') {
      // v9: 공룡에게 먹히는 더미(source 'dino')·거인은 자동 리스폰하지 않는다 (먹히는 연출이 끝난 뒤 _updateDinos 가 처리)
      dm.koTimer = (this.autoRespawn && source !== 'dino' && !dm.isGiant) ? RESPAWN_DELAY : 0;
      // 🚨 도시 구역에서 더미를 KO(공룡에게 먹힌 것은 제외) → 지명수배 점수 상승
      if (dm.city && source !== 'dino' && this.wanted.enabled) {
        const cul = (dm._lastByDummy >= 0) ? { kind: 'dummy', id: dm._lastByDummy } : { kind: 'player', id: -1 };
        this._addWanted(WANTED.scorePerKill, cul);
      }
    } else {
      dm.koTimer = 0;
      // 🚨 v7: 출동 병력(경찰·SWAT·군인·특수부대·특수미군)을 KO해도 지명수배 점수가 오른다 (전투 중 별이 멈추거나 내려가지 않게)
      const udef = UNIT_TYPES[kind];
      if (udef && source !== 'dino' && this.wanted.enabled) {
        const cul = (dm._lastByDummy >= 0) ? { kind: 'dummy', id: dm._lastByDummy } : { kind: 'player', id: -1 };
        this._addWanted(udef.heat ?? 1.0, cul);
      }
      if (kind === 'security') {
        const gs = this.layout.guardSpawns || [];
        const slot = dm.homeIdx >= 0 && gs[dm.homeIdx] ? dm.homeIdx : 0;
        this._guardQueue.push({ t: 14 + this.rng() * 4, slot });
        // 🗝️ 확률적 황금 보안 열쇠 드롭
        if (this.rng() < SECURITY_KEY_DROP) this._dropKey(point.x, point.z);
      }
    }
    dm.corpseT = 0;
    this.events.push({
      type: 'ko', id: dm.id, skinId: dm.skinId, x: point.x, y: point.y, z: point.z,
      reward, combo: this.combo, comboMult: comboMult(this.combo), source, kind,
      wantedStar: this.wanted.star,
    });
    return true;
  }

  // ── 파괴 가능 오브젝트 ───────────────────────────────────────
  damageBreakable(b, dmg, dx = 0, dz = 0, source = 'hit') {
    if (!b.alive || !(dmg > 0)) return false;
    b.hp = Math.max(0, b.hp - dmg);
    const l = Math.hypot(dx, dz) || 1;
    this.events.push({ type: 'breakableHit', id: b.id, type: b.type, x: b.x, y: b.height * 0.6, z: b.z, dx: dx / l, dz: dz / l, hp: b.hp, maxHp: b.maxHp, damage: dmg, source });
    if (b.hp <= 0) {
      b.alive = false;
      this._gainCoins(4, b.x, b.height, b.z);
      this.events.push({ type: 'breakableBreak', id: b.id, btype: b.type, x: b.x, y: b.height * 0.5, z: b.z, dx: dx / l, dz: dz / l, pieces: b.pieces, source });
      return true;
    }
    return false;
  }

  // ══════════════════════ v12: 히어로 알약 — 변신 · 비행 · 스킬 6종 ══════════════════════
  // 방향·시점은 game.js 가 넘겨준다(샌드박스는 three.js·카메라를 모른다).
  setHero(on) {
    const h = this.hero; on = !!on;
    if (h.on === on) return h.on;
    const pl = this.player; h.on = on;
    if (!on) { this._heroCancel(); }
    this.events.push({ type: 'heroToggle', on, x: pl.x, y: pl.y, z: pl.z });
    return h.on;
  }
  setHeroFly(on) {
    const h = this.hero; if (!h.on) return false;
    h.fly = !!on;
    if (!h.fly) { h.flyUp = false; h.flyDown = false; }
    if (h.fly) { h.laserOn = false; }
    this.events.push({ type: 'heroFly', on: h.fly, x: this.player.x, y: this.player.y, z: this.player.z });
    return h.fly;
  }
  setHeroFlyInput(up, down) { const h = this.hero; h.flyUp = !!up && h.on && h.fly; h.flyDown = !!down && h.on && h.fly; }
  setHeroLaser(on) {
    const h = this.hero; if (!h.on) return false;
    on = !!on;
    if (on && (h.action || h.cds.heroLaser > 0)) return false;
    h.laserOn = on; if (on) h.laserT = 0;
    this.events.push({ type: 'heroLaser', on, x: this.player.x, y: this.player.y, z: this.player.z });
    return h.laserOn;
  }
  _heroCancel() {
    const h = this.hero;
    if (h.targetId >= 0) {
      const t = this._dinoPreyById(h.targetId);
      if (t) { if (t.heldByDino === -2) t.heldByDino = 0; if (t.rd.state === 'kin' || t.rd.state === 'stand') { t.rd.wake(); t.wasRagdoll = true; } }
    }
    h.action = null; h.t = 0; h.lock = false; h.hitDone = false; h.laserOn = false; h.fly = false; h.flyUp = false; h.flyDown = false;
    h.barrageNext = 0; h.barrageCount = 0; h.targetId = -1; h.thrownId = -1; h.phase = ''; h.thrown = false; h.slamDone = false;
  }
  // 스킬 발동 — dir: {x,z} (보고 있는 방향)
  heroCast(id, dir) {
    const h = this.hero, pl = this.player;
    if (!h.on) return { ok: false, reason: 'off' };
    const sk = HERO_SKILL_BY_ID[id]; if (!sk) return { ok: false, reason: 'unknown' };
    if (h.action) return { ok: false, reason: 'busy' };
    if (h.cds[id] > 0) return { ok: false, reason: 'cd', cd: h.cds[id] };
    if (sk.toggle) { const on = this.setHeroFly(!h.fly); h.cds[id] = sk.cd; return { ok: true, id, toggled: on }; }
    let dx = dir && Number.isFinite(dir.x) ? dir.x : Math.sin(h.facing || 0);
    let dz = dir && Number.isFinite(dir.z) ? dir.z : Math.cos(h.facing || 0);
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    h.dir.x = dx; h.dir.z = dz; h.facing = Math.atan2(dx, dz);
    h.lock = true; h.laserOn = false;
    h.cds[id] = sk.cd; h.action = id; h.t = 0; h.dur = sk.dur; h.hitDone = false; h.hits = 0; h.ko = false;
    h.barrageNext = sk.startAt ?? 0; h.barrageCount = 0; h.thrownId = -1; h.thrown = false; h.slamDone = false;
    h.slamX = 0; h.slamZ = 0; h.startY = pl.y; h.apexY = 0; h.phase = ''; h.grabEv = false;
    if (id === 'heroCombo') {
      h.targetId = -1;
      let best = null, bs = 1e9;
      for (const dm of this.allHumans()) {
        if (!dm.alive || dm.isGiant || dm.beingEaten || dm.heldByDino) continue;
        const c = dm.rd.center(); const ox = c.x - pl.x, oz = c.z - pl.z; const d = Math.hypot(ox, oz);
        if (d > sk.grabRange) continue;
        const dot = d > 0.05 ? (ox * dx + oz * dz) / d : 1;
        const sc = d - dot * 1.6;
        if (sc < bs) { bs = sc; best = dm; }
      }
      if (best) {
        h.targetId = best.id; best.heldByDino = -2; best.rd.setKinematic(); best.ai.state = 'idle'; best.ai.moveAmt = 0; best.ai.runAmt = 0; best.ai.fleeT = 0;
      }
      h.apexY = Math.min(sk.height, Math.max(4, this.stage.height - 2.2));
    }
    this.events.push({ type: 'heroSkill', skill: id, phase: 'start', x: pl.x, y: pl.y, z: pl.z, dirX: dx, dirZ: dz, yaw: h.facing, targetId: h.targetId, cd: sk.cd, dur: sk.dur });
    return { ok: true, id, targetId: h.targetId, dur: h.dur };
  }
  _updateHero(dt) {
    const h = this.hero; if (!h) return;
    for (const k of Object.keys(h.cds)) if (h.cds[k] > 0) h.cds[k] = Math.max(0, h.cds[k] - dt);
    if (!h.on) return;
    const pl = this.player;
    if (h.action === 'heroPunch' || h.action === 'heroFinisher') {
      const sk = HERO_SKILL_BY_ID[h.action];
      const prev = h.t; h.t += dt;
      if (prev <= 0 && h.t > 0) this.events.push({ type: 'heroSkill', skill: h.action, phase: 'charge', x: pl.x, y: pl.y, z: pl.z, yaw: h.facing, chargeDur: sk.hitAt });
      if (!h.hitDone && h.t >= sk.hitAt) { h.hitDone = true; if (h.action === 'heroPunch') this._heroPunchStrike(); else this._heroFinisherStrike(); }
      if (h.t >= h.dur) { h.action = null; h.lock = false; pl.vy = 0; pl.onGround = pl.y <= 0.001; }
      return;
    }
    if (h.action === 'heroBarrage') {
      const sk = HERO_SKILL_BY_ID.heroBarrage;
      h.t += dt;
      let guard = 0;
      while (h.t >= h.barrageNext && h.barrageCount < 12 && guard++ < 4) {
        h.barrageCount++;
        const last = h.barrageNext + sk.interval >= h.dur - 0.02;
        this._heroBarrageStrike(last, h.barrageCount);
        h.barrageNext += sk.interval;
      }
      if (h.t >= h.dur) { h.action = null; h.lock = false; }
      return;
    }
    if (h.action === 'heroCombo') { this._heroComboUpdate(dt); return; }
  }
  _heroComboUpdate(dt) {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroCombo;
    h.t += dt; const t = h.t;
    const fx = h.dir.x, fz = h.dir.z;
    let tgt = h.targetId >= 0 ? this._dinoPreyById(h.targetId) : null;
    if (tgt && !tgt.alive) { tgt.heldByDino = 0; tgt = null; h.targetId = -1; }
    const phase = t < sk.grabAt ? 'grab' : t < sk.riseEnd ? 'rise' : t < sk.smashAt ? 'apex' : t < sk.landAt ? 'smash' : 'land';
    if (phase !== h.phase) {
      h.phase = phase;
      this.events.push({ type: 'heroSkill', skill: 'heroCombo', phase, x: pl.x, y: pl.y, z: pl.z, yaw: h.facing, targetId: h.targetId, apexY: h.apexY });
    }
    const holdPose = (tx, ty, tz) => {
      if (!tgt) return;
      tgt.ai.x = tx; tgt.ai.z = tz;
      writeFlailPose(tgt.rd, { x: tx, y: ty, z: tz, yaw: h.facing + Math.PI + Math.sin(this.time * 9) * 0.5, time: this.time, flail: 1, shrink: 1, headUp: 0 });
    };
    if (phase === 'grab') {
      pl.y = 0;
      if (tgt) holdPose(pl.x + fx * 1.35, 1.15, pl.z + fz * 1.35);
    } else if (phase === 'rise') {
      const u = clamp((t - sk.grabAt) / Math.max(0.05, sk.riseEnd - sk.grabAt), 0, 1);
      const e = u * u * (3 - 2 * u);
      pl.y = lerp(0, h.apexY, e);
      if (tgt) holdPose(pl.x + fx * 0.32, pl.y + 2.2 + 0.12 * Math.sin(t * 10), pl.z + fz * 0.32);
    } else if (phase === 'apex') {
      pl.y = h.apexY + 0.15 * Math.sin(t * 8);
      if (tgt) holdPose(pl.x + fx * 0.2, pl.y + 2.45, pl.z + fz * 0.2);
    } else if (phase === 'smash') {
      if (!h.thrown) { h.thrown = true; if (tgt) { tgt.heldByDino = 0; this._heroThrowDown(tgt); } }
      const u = clamp((t - sk.smashAt) / Math.max(0.05, sk.landAt - sk.smashAt), 0, 1);
      pl.y = lerp(h.apexY, 0, u * u);
      // 내던져진 대상이 바닥에 부딪히면 그 지점에 착지 충격파
      if (h.thrownId >= 0) {
        const v = this._dinoPreyById(h.thrownId);
        if (!v) h.thrownId = -1;
        else {
          const c = v.rd.center();
          if (c.y <= 1.2 || !v.alive || v.rd.state !== 'limbo') {
            const sx = clamp(c.x, -this.stage.halfX + 1, this.stage.halfX - 1), sz = clamp(c.z, -this.stage.halfZ + 1, this.stage.halfZ - 1);
            this._heroSlam(sx, sz); h.thrownId = -1; h.slamDone = true;
          }
        }
      }
    } else { // land
      pl.y = 0; pl.vy = 0; pl.onGround = true;
      if (h.thrownId >= 0) {
        const v = this._dinoPreyById(h.thrownId);
        if (v) { const c = v.rd.center(); this._heroSlam(clamp(c.x, -this.stage.halfX + 1, this.stage.halfX - 1), clamp(c.z, -this.stage.halfZ + 1, this.stage.halfZ - 1)); h.thrownId = -1; h.slamDone = true; }
      }
      if (!h.slamDone) {
        const sx = clamp(pl.x + fx * 4.2, -this.stage.halfX + 1, this.stage.halfX - 1), sz = clamp(pl.z + fz * 4.2, -this.stage.halfZ + 1, this.stage.halfZ - 1);
        this._heroSlam(sx, sz); h.slamDone = true;
      }
      if (t >= sk.dur) { h.action = null; h.lock = false; h.targetId = -1; h.thrownId = -1; h.phase = ''; }
    }
    if (t >= sk.dur + 0.01) { h.action = null; h.lock = false; pl.y = 0; pl.vy = 0; pl.onGround = true; h.targetId = -1; h.thrownId = -1; h.phase = ''; }
  }
  _heroThrowDown(tgt) {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroCombo;
    const fx = h.dir.x, fz = h.dir.z, sc = tgt.scale || 1;
    tgt.heldByDino = 0; tgt.wasRagdoll = true; tgt.rd.autoGetUp = false;
    const tx = clamp(pl.x + fx * 0.9, -this.stage.halfX + 1, this.stage.halfX - 1), tz = clamp(pl.z + fz * 0.9, -this.stage.halfZ + 1, this.stage.halfZ - 1);
    tgt.rd.reset(tx, tz, pl.y + 1.9 * sc, true);
    const c = tgt.rd.center();
    tgt.rd.addVelocity(fx * 7.5, -30, fz * 7.5);
    tgt.rd.impulseAt({ x: c.x, y: c.y, z: c.z }, fx * 46, -78, fz * 46, 0.85, true);
    this._damageDirect(tgt, sk.damage, 'body', { source: 'heroCombo' });
    tgt.ai.state = 'idle'; tgt.ai.moveAmt = 0; tgt.ai.runAmt = 0;
    h.targetId = -1; h.thrownId = tgt.id;
    this.events.push({ type: 'heroSkill', skill: 'heroCombo', phase: 'throw', x: pl.x, y: pl.y, z: pl.z, yaw: h.facing, preyId: tgt.id });
  }
  _heroSlam(x, z) {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroCombo;
    const R = sk.slamRadius, R2 = R * 1.12;
    let hits = 0, ko = false, broke = 0;
    for (const dm of this.allHumans()) {
      if (!dm.alive || dm.beingEaten || dm.heldByDino) continue;
      const c = dm.rd.center(); const dx = c.x - x, dz = c.z - z; const d = Math.hypot(dx, dz);
      const fall = clamp(1 - d / R2, 0, 1); if (fall <= 0.02) continue;
      const f = Math.pow(fall, 0.75);
      const nx = d > 0.05 ? dx / d : 1, nz = d > 0.05 ? dz / d : 0;
      const r = this.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: 0.5, z: nz }, damage: sk.slamDamage * (0.35 + 0.65 * f), impulse: sk.slamImpulse * (0.4 + 0.6 * f), up: sk.slamUp * (0.5 + 0.5 * f), radius: 0.9, source: 'heroCombo', fromX: x, fromZ: z, alertRadius: 16, alwaysTopple: true, noCrit: true });
      hits++; ko = ko || r.ko;
    }
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen') continue;
      const near = this._dinoNearest(dn, x, z);
      const d = near.d - 0.8 * dn.scale; const ff = clamp(1 - d / R2, 0, 1); if (ff <= 0.02) continue;
      const f = Math.pow(ff, 0.75);
      this.damageDino(dn, sk.slamDino * (0.4 + 0.6 * f), { source: 'heroCombo', x: near.x, y: 1.2 * dn.scale, z: near.z });
      const dxn = near.x - x, dzn = near.z - z, dl = Math.hypot(dxn, dzn) || 1;
      const nr = resolveCircle(dn.x + (dxn / dl) * 2.5 * f, dn.z + (dzn / dl) * 2.5 * f, Math.max(0.5, 0.85 * dn.scale), this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
      dn.x = nr.x; dn.z = nr.z; hits++;
    }
    for (const pet of this.pets) {
      if (!pet.alive) continue; const d = Math.hypot(pet.x - x, pet.z - z) - (pet.bodyR || 5.4) * 0.8; const ff = clamp(1 - d / R2, 0, 1); if (ff <= 0.02) continue;
      this.damagePet(pet, 60 * (0.4 + 0.6 * ff), { source: 'heroCombo' }); hits++;
    }
    // v13: 착지 충격파가 언더테일 캐릭터도 날린다
    for (const ut of this.utChars) {
      if (!ut.alive) continue; const dx = ut.x - x, dz = ut.z - z; const d = Math.hypot(dx, dz) - 0.5; const ff = clamp(1 - d / R2, 0, 1); if (ff <= 0.02) continue;
      this.damageUtChar(ut, 120 * (0.4 + 0.6 * ff), { source: 'heroCombo', dir: { x: dx, z: dz }, knock: 2.2 * ff }); hits++;
    }
    for (const b of this.breakables) {
      if (!b.alive) continue; const d = Math.hypot(b.x - x, b.z - z) - b.radius * 0.4; const ff = clamp(1 - d / R2, 0, 1); if (ff <= 0.02) continue;
      if (this.damageBreakable(b, sk.slamBreak * (0.4 + 0.6 * ff), b.x - x, b.z - z, 'heroCombo')) broke++;
    }
    this.events.push({ type: 'heroSkill', skill: 'heroCombo', phase: 'slam', x, y: 0.1, z, radius: R, hits, ko, broke });
    h.hits = (h.hits || 0) + hits;
    return hits;
  }
  _heroPunchStrike() {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroPunch;
    const dx0 = h.dir.x, dz0 = h.dir.z, cosArc = Math.cos(sk.halfArc);
    // 스텝 — 앞으로 살짝 파고들며 강타
    const res = resolveCircle(pl.x + dx0 * 1.1, pl.z + dz0 * 1.1, PLAYER.radius, this.obstacles, this.stage.halfX - 0.5, this.stage.halfZ - 0.5);
    pl.x = res.x; pl.z = res.z;
    const origin = { x: pl.x, y: 1.1 + pl.y, z: pl.z };
    let hits = 0, ko = false, broke = 0;
    for (const dm of this.allHumans()) {
      if (!dm.alive || dm.beingEaten || dm.heldByDino) continue;
      const c = dm.rd.center(); const dx = c.x - origin.x, dz = c.z - origin.z; const d = Math.hypot(dx, dz);
      const reach = sk.range + (dm.scale > 1.2 ? dm.scale * 0.8 : 0);
      if (d > reach) continue;
      if (d > 0.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const nx = d > 0.05 ? dx / d : dx0, nz = d > 0.05 ? dz / d : dz0;
      const r = this.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: 0.35, z: nz }, damage: sk.damage * (0.92 + this.rng() * 0.16), impulse: sk.impulse, up: sk.up, radius: 0.95, source: 'heroPunch', fromX: origin.x, fromZ: origin.z, alertRadius: 14, alwaysTopple: true, noCrit: true });
      hits++; ko = ko || r.ko;
    }
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen') continue;
      const near = this._dinoNearest(dn, origin.x, origin.z);
      const dx = near.x - origin.x, dz = near.z - origin.z, d = near.d;
      const reach = sk.range + 0.9 * dn.scale;
      if (d > reach) continue;
      if (d > 0.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const nx = d > 0.05 ? dx / d : dx0, nz = d > 0.05 ? dz / d : dz0;
      this.damageDino(dn, sk.dinoDamage, { source: 'heroPunch', x: near.x, y: 1.2 * dn.scale, z: near.z });
      const nr = resolveCircle(dn.x + nx * sk.dinoPush * dn.scale, dn.z + nz * sk.dinoPush * dn.scale, Math.max(0.5, 0.85 * dn.scale), this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
      dn.x = nr.x; dn.z = nr.z; hits++;
    }
    for (const pet of this.pets) {
      if (!pet.alive) continue; const dx = pet.x - origin.x, dz = pet.z - origin.z, d = Math.hypot(dx, dz) - (pet.bodyR || 5.4) * 0.8; if (d > sk.range + 2) continue;
      if (d > 0.6 && (dx * dx0 + dz * dz0) / Math.max(0.01, Math.hypot(dx, dz)) < cosArc) continue;
      this.damagePet(pet, sk.dinoDamage, { source: 'heroPunch' }); hits++;
    }
    // v13: 히어로 스킬도 언더테일 캐릭터를 강타한다
    for (const ut of this.utChars) {
      if (!ut.alive) continue; const dx = ut.x - origin.x, dz = ut.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range + 0.6) continue;
      if (d > 0.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const dl = d || 1;
      this.damageUtChar(ut, sk.dinoDamage, { source: 'heroPunch', dir: { x: dx / dl, z: dz / dl }, knock: 3.2 }); hits++;
    }
    for (const b of this.breakables) {
      if (!b.alive) continue; const dx = b.x - origin.x, dz = b.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range + b.radius * 0.6) continue;
      if (d > 0.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      if (this.damageBreakable(b, sk.breakDmg, dx, dz, 'heroPunch')) broke++;
    }
    this.events.push({ type: 'heroSkill', skill: 'heroPunch', phase: 'hit', x: origin.x, y: origin.y, z: origin.z, yaw: h.facing, dirX: dx0, dirZ: dz0, range: sk.range, hits, ko, broke });
    h.hits = (h.hits || 0) + hits; h.ko = ko;
    return hits;
  }
  _heroBarrageStrike(last, count) {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroBarrage;
    const dx0 = h.dir.x, dz0 = h.dir.z, cosArc = Math.cos(sk.halfArc);
    const origin = { x: pl.x, y: 1.1 + pl.y, z: pl.z };
    const imp = last ? sk.lastImpulse : sk.impulse, up = last ? sk.lastUp : sk.up;
    let hits = 0, ko = false, broke = 0;
    for (const dm of this.allHumans()) {
      if (!dm.alive || dm.beingEaten || dm.heldByDino) continue;
      const c = dm.rd.center(); const dx = c.x - origin.x, dz = c.z - origin.z; const d = Math.hypot(dx, dz);
      if (d > sk.range + (dm.scale > 1.2 ? dm.scale : 0)) continue;
      if (d > 0.5 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const nx = d > 0.05 ? dx / d : dx0, nz = d > 0.05 ? dz / d : dz0;
      const r = this.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: last ? 0.35 : 0.12, z: nz }, damage: sk.damage * (0.9 + this.rng() * 0.2), impulse: imp, up, radius: 0.7, source: 'heroBarrage', fromX: origin.x, fromZ: origin.z, alertRadius: 10, alwaysTopple: !!last, noCrit: !last });
      hits++; ko = ko || r.ko;
    }
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen') continue;
      const near = this._dinoNearest(dn, origin.x, origin.z);
      const dx = near.x - origin.x, dz = near.z - origin.z, d = near.d;
      if (d > sk.range + 0.9 * dn.scale) continue;
      if (d > 0.5 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      this.damageDino(dn, sk.dinoDamage, { source: 'heroBarrage', x: near.x, y: 1.2 * dn.scale, z: near.z }); hits++;
    }
    // v13: 연속 펀치도 언더테일 캐릭터를 두들긴다
    for (const ut of this.utChars) {
      if (!ut.alive) continue; const dx = ut.x - origin.x, dz = ut.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range + 0.5) continue;
      if (d > 0.5 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const dl = d || 1;
      this.damageUtChar(ut, sk.damage * 2.2, { source: 'heroBarrage', dir: { x: dx / dl, z: dz / dl }, knock: last ? 2.6 : 0.3 }); hits++;
    }
    for (const b of this.breakables) {
      if (!b.alive) continue; const dx = b.x - origin.x, dz = b.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range + b.radius * 0.6) continue;
      if (d > 0.5 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      if (this.damageBreakable(b, sk.breakDmg, dx, dz, 'heroBarrage')) broke++;
    }
    this.events.push({ type: 'heroSkill', skill: 'heroBarrage', phase: 'hit', count, last: !!last, x: origin.x, y: origin.y, z: origin.z, yaw: h.facing, hits, ko, broke });
    h.hits = (h.hits || 0) + hits; h.ko = h.ko || ko;
    return hits;
  }
  _heroFinisherStrike() {
    const h = this.hero, pl = this.player, sk = HERO_SKILL_BY_ID.heroFinisher;
    const dx0 = h.dir.x, dz0 = h.dir.z, cosArc = Math.cos(sk.halfArc);
    const res = resolveCircle(pl.x + dx0 * 2.2, pl.z + dz0 * 2.2, PLAYER.radius, this.obstacles, this.stage.halfX - 0.5, this.stage.halfZ - 0.5);
    pl.x = res.x; pl.z = res.z;
    const origin = { x: pl.x, y: 1.1 + pl.y, z: pl.z };
    let hits = 0, ko = false, broke = 0, buildings = 0;
    for (const dm of this.allHumans()) {
      if (!dm.alive || dm.beingEaten || dm.heldByDino) continue;
      const c = dm.rd.center(); const dx = c.x - origin.x, dz = c.z - origin.z; const d = Math.hypot(dx, dz);
      const reach = sk.range + (dm.scale > 1.2 ? dm.scale * 2 : 0);
      if (d > reach) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const nx = d > 0.05 ? dx / d : dx0, nz = d > 0.05 ? dz / d : dz0;
      const fall = d < 8 ? 1 : Math.max(0.55, 1 - (d - 8) / 40);
      const r = this.applyHit(dm, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: 0.42, z: nz }, damage: sk.damage * fall, impulse: sk.impulse * fall, up: sk.up * fall, radius: 1.0, source: 'heroFinisher', fromX: origin.x, fromZ: origin.z, alertRadius: 24, alwaysTopple: true, noCrit: true });
      hits++; ko = ko || r.ko;
    }
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen') continue;
      const near = this._dinoNearest(dn, origin.x, origin.z);
      const dx = near.x - origin.x, dz = near.z - origin.z, d = near.d;
      const reach = sk.range + 0.9 * dn.scale;
      if (d > reach) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const nx = d > 0.05 ? dx / d : dx0, nz = d > 0.05 ? dz / d : dz0;
      this.damageDino(dn, sk.dinoDamage, { source: 'heroFinisher', x: near.x, y: 1.2 * dn.scale, z: near.z });
      const nr = resolveCircle(dn.x + nx * sk.dinoPush * dn.scale, dn.z + nz * sk.dinoPush * dn.scale, Math.max(0.5, 0.85 * dn.scale), this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
      dn.x = nr.x; dn.z = nr.z; hits++;
    }
    for (const pet of this.pets) {
      if (!pet.alive) continue; const dx = pet.x - origin.x, dz = pet.z - origin.z, d = Math.hypot(dx, dz) - (pet.bodyR || 5.4) * 0.8; if (d > sk.range) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / Math.max(0.01, Math.hypot(dx, dz)) < cosArc) continue;
      this.damagePet(pet, sk.petDamage, { source: 'heroFinisher' }); hits++;
    }
    // v13: 진심 펀치 원뿔이 언더테일 캐릭터도 크게 날린다
    for (const ut of this.utChars) {
      if (!ut.alive) continue; const dx = ut.x - origin.x, dz = ut.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      const dl = d || 1; const fall = d < 8 ? 1 : Math.max(0.55, 1 - (d - 8) / 40);
      this.damageUtChar(ut, sk.petDamage * fall, { source: 'heroFinisher', dir: { x: dx / dl, z: dz / dl }, knock: 5.5 * fall }); hits++;
    }
    for (const b of this.breakables) {
      if (!b.alive) continue; const dx = b.x - origin.x, dz = b.z - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range + b.radius * 0.6) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      if (this.damageBreakable(b, sk.breakDmg, dx, dz, 'heroFinisher')) broke++;
    }
    // 도시 건물 파괴 — 원뿔 범위 안의 건물(상자에서 가장 가까운 점 기준)이 무너진다
    const bs = this.layout.cityBuildings || [];
    for (let i = 0; i < bs.length; i++) {
      if (this.destroyedBuildings.has(i)) continue;
      const b = bs[i];
      const nx0 = clamp(origin.x, b.x - b.hw, b.x + b.hw), nz0 = clamp(origin.z, b.z - b.hd, b.z + b.hd);
      const dx = nx0 - origin.x, dz = nz0 - origin.z, d = Math.hypot(dx, dz);
      if (d > sk.range) continue;
      if (d > 1.6 && (dx * dx0 + dz * dz0) / d < cosArc) continue;
      if (this.destroyBuilding(i)) buildings++;
    }
    this.events.push({ type: 'heroSkill', skill: 'heroFinisher', phase: 'hit', x: origin.x, y: origin.y, z: origin.z, yaw: h.facing, dirX: dx0, dirZ: dz0, range: sk.range, halfArc: sk.halfArc, hits, ko, broke, buildings });
    h.hits = (h.hits || 0) + hits; h.ko = h.ko || ko;
    return hits;
  }
  destroyBuilding(i) {
    const bs = this.layout.cityBuildings || []; const b = bs[i];
    if (!b || this.destroyedBuildings.has(i)) return false;
    this.destroyedBuildings.add(i);
    if (b.obs) b.obs.enabled = false;
    this._gainCoins(30, b.x, b.h, b.z);
    this.events.push({ type: 'buildingDestroyed', index: i, x: b.x, z: b.z, hw: b.hw, hd: b.hd, h: b.h, hh: b.h, color: b.color, seed: b.seed });
    return true;
  }
  _restoreBuildings() {
    if (!this.destroyedBuildings || !this.destroyedBuildings.size) return 0;
    const bs = (this.layout && this.layout.cityBuildings) || [];
    const idx = [...this.destroyedBuildings];
    for (const i of idx) { const b = bs[i]; if (b && b.obs) b.obs.enabled = true; }
    this.destroyedBuildings.clear();
    this.events.push({ type: 'buildingsRestored', indices: idx });
    return idx.length;
  }
  // 눈 레이저 — 카메라 조준 방향의 광선 위 대상(더미·경찰·공룡·장갑·파괴물)을 태우고 밀어낸다 (tick마다 묶어서 피해)
  heroLaserTick(origin, dir, dt) {
    const h = this.hero;
    if (!h.on || !h.laserOn) return { hits: 0, end: null, ticked: false };
    const sk = HERO_SKILL_BY_ID.heroLaser;
    const o = origin || { x: this.player.x, y: this.player.y + 1.62, z: this.player.z };
    let dx = dir.x, dy = dir.y || 0, dz = dir.z; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const maxR = sk.range;
    let end = { x: o.x + dx * maxR, y: o.y + dy * maxR, z: o.z + dz * maxR };
    if (dy < -1e-4) { const tG = -o.y / dy; if (tG > 0 && tG < maxR) end = { x: o.x + dx * tG, y: 0.03, z: o.z + dz * tG }; }
    const rayT = (px, py, pz, r) => { const ox = px - o.x, oy = py - o.y, oz = pz - o.z; const tt = ox * dx + oy * dy + oz * dz; if (tt < 0.25 || tt > maxR) return -1; const cx = ox - dx * tt, cy = oy - dy * tt, cz = oz - dz * tt; const d2 = cx * cx + cy * cy + cz * cz; return d2 <= r * r ? tt : -1; };
    let hits = 0, bestT = Infinity, bestPt = null;
    const hitList = [];
    for (const dm of this.allHumans()) {
      if (!dm.alive || dm.beingEaten || dm.heldByDino) continue;
      let bt = -1, bn = null;
      for (const n of dm.rd.nodes) { const tt = rayT(n.x, n.y, n.z, 0.52); if (tt >= 0 && (bt < 0 || tt < bt)) { bt = tt; bn = n; } }
      if (bt < 0) continue;
      hits++; hitList.push({ kind: 'human', dm, t: bt, node: bn });
      if (bt < bestT) { bestT = bt; bestPt = { x: bn.x, y: bn.y, z: bn.z }; }
    }
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen' || dn.state === 'dead') continue;
      // v15: 긴 몸(티타노보아)은 몸통 축을 따라 뻗은 캡슐로 판정 (v14 구체 반경 1.0s는 확장 0.2s 로 유지)
      const tt = this._rayDino(dn, o, { x: dx, y: dy, z: dz }, maxR, 0.2 * (dn.scale || 1), 0.25);
      if (tt < 0) continue;
      hits++; hitList.push({ kind: 'dino', dn, t: tt });
      if (tt < bestT) { bestT = tt; bestPt = { x: o.x + dx * tt, y: o.y + dy * tt, z: o.z + dz * tt }; }
    }
    for (const pet of this.pets) {
      if (!pet.alive) continue; const tt = rayT(pet.x, (pet.height || 12) * 0.5, pet.z, (pet.bodyR || 5.4) * 0.9);
      if (tt < 0) continue; hits++; hitList.push({ kind: 'pet', pet, t: tt }); if (tt < bestT) { bestT = tt; bestPt = { x: o.x + dx * tt, y: o.y + dy * tt, z: o.z + dz * tt }; }
    }
    // v13: 눈 레이저가 언더테일 캐릭터도 태운다
    for (const ut of this.utChars) {
      if (!ut.alive) continue; const tt = rayT(ut.x, 1.15, ut.z, 0.72);
      if (tt < 0) continue; hits++; hitList.push({ kind: 'ut', ut, t: tt }); if (tt < bestT) { bestT = tt; bestPt = { x: o.x + dx * tt, y: o.y + dy * tt, z: o.z + dz * tt }; }
    }
    for (const b of this.breakables) {
      if (!b.alive) continue; const tt = rayT(b.x, b.height * 0.5, b.z, Math.max(0.7, b.radius));
      if (tt < 0) continue; hits++; hitList.push({ kind: 'break', b, t: tt }); if (tt < bestT) { bestT = tt; bestPt = { x: o.x + dx * tt, y: o.y + dy * tt, z: o.z + dz * tt }; }
    }
    if (bestPt) end = bestPt;
    // 타격은 tick 간격으로 묶어서 피해·콤보 이벤트가 매 프레임 쏟아지지 않게 한다
    h.laserT += dt;
    let ticked = false;
    if (h.laserT >= sk.tick) {
      const step = h.laserT; h.laserT = 0; ticked = true;
      const wdt = Math.min(step, 0.2);
      for (const hl of hitList) {
        if (hl.kind === 'human') {
          const bn = hl.node;
          this.applyHit(hl.dm, { point: { x: bn.x, y: bn.y, z: bn.z }, dir: { x: dx, y: Math.max(0.12, dy + 0.3), z: dz }, damage: sk.dps * wdt, impulse: sk.push, up: 0.6, radius: 0.5, source: 'heroLaser', fromX: o.x, fromZ: o.z, alertRadius: 0, noCrit: true });
          hl.dm.burning = Math.max(hl.dm.burning || 0, sk.burn);
        } else if (hl.kind === 'dino') {
          this.damageDino(hl.dn, sk.dinoDps * wdt, { source: 'heroLaser', x: hl.dn.x, y: 1.1 * hl.dn.scale, z: hl.dn.z });
        } else if (hl.kind === 'pet') {
          this.damagePet(hl.pet, sk.petDps * wdt, { source: 'heroLaser' });
        } else if (hl.kind === 'ut') {
          this.damageUtChar(hl.ut, sk.petDps * wdt, { source: 'heroLaser', dir: { x: dx, z: dz }, knock: 0.1 });
        } else if (hl.kind === 'break') {
          this.damageBreakable(hl.b, sk.breakDps * wdt, dx, dz, 'heroLaser');
        }
      }
      this.events.push({ type: 'heroSkill', skill: 'heroLaser', phase: 'tick', x: end.x, y: end.y, z: end.z, fromX: o.x, fromY: o.y, fromZ: o.z, hits, ticked: true });
    }
    return { hits, end, ticked, from: o };
  }

  // ── 범위 폭발 ────────────────────────────────────────────────
  explode(opts) {
    const c = opts;
    const radius = opts.radius || 2.6;
    let totalDealt = 0, anyKo = false, hits = 0, broke = 0, coins = 0;
    for (const dm of this.allHumans()) {
      const near = this.nearestNode(dm, { x: c.x, y: c.y, z: c.z });
      const dist = near.d;
      const falloff = clamp(1 - dist / (radius * 1.12), 0, 1);
      if (falloff <= 0.02) continue;
      const f = Math.pow(falloff, 0.8);
      const ctr = dm.rd.center();
      let dx = ctr.x - c.x, dy = ctr.y - c.y + 0.45, dz = ctr.z - c.z;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      const p = { x: near.node.x, y: near.node.y, z: near.node.z };
      const dmg = Math.max(3, (opts.damage || 40) * (0.25 + 0.75 * f));
      const imp = (opts.impulse || 20) * (0.35 + 0.65 * f);
      const up = (opts.impulse || 20) * 0.3 * f;
      const res = this.applyHit(dm, {
        point: p, dir: { x: dx, y: dy, z: dz }, damage: dmg, impulse: imp, up,
        radius: Math.max(0.6, radius * 0.45), source: opts.source || 'explosion', noCrit: false,
        fromX: c.x, fromZ: c.z, alertRadius: 0,
      });
      totalDealt += res.dealt || 0; anyKo = anyKo || res.ko; hits++;
      coins += res.coins || 0;
    }
    // v9: 폭발 범위 안의 공룡도 피해 (v15: 긴 몸은 몸통 축 최근접점까지의 거리)
    for (const dn of this.dinos) {
      if (!dn.alive) continue;
      const near = this._dinoNearest(dn, c.x, c.z);
      const dd = near.d - 0.8 * dn.scale;
      const falloff = clamp(1 - dd / (radius * 1.12), 0, 1);
      if (falloff <= 0.02) continue;
      const f = Math.pow(falloff, 0.8);
      const dmg = Math.max(3, (opts.damage || 40) * (0.25 + 0.75 * f));
      const dealt = this.damageDino(dn, dmg, { source: opts.source || 'explosion', x: near.x, y: 1.2 * dn.scale, z: near.z });
      totalDealt += dealt; hits++;
    }
    // v11: 폭발 범위 안의 거대 고양이·개도 피해
    for (const pet of this.pets) {
      if (!pet.alive) continue;
      const dd = Math.hypot(pet.x - c.x, pet.z - c.z) - (pet.bodyR || 5.4) * 0.8;
      const falloff = clamp(1 - dd / (radius * 1.12), 0, 1);
      if (falloff <= 0.02) continue;
      const f = Math.pow(falloff, 0.8);
      const dmg = Math.max(3, (opts.damage || 40) * (0.25 + 0.75 * f));
      totalDealt += this.damagePet(pet, dmg, { source: opts.source || 'explosion' }); hits++;
    }
    // v13: 폭발 범위 안의 언더테일 캐릭터도 피해
    for (const ut of this.utChars) {
      if (!ut.alive) continue;
      const dd = Math.hypot(ut.x - c.x, ut.z - c.z) - 0.5;
      const falloff = clamp(1 - dd / (radius * 1.12), 0, 1);
      if (falloff <= 0.02) continue;
      const f = Math.pow(falloff, 0.8);
      const dmg = Math.max(3, (opts.damage || 40) * (0.25 + 0.75 * f));
      totalDealt += this.damageUtChar(ut, dmg, { source: opts.source || 'explosion', dir: { x: ut.x - c.x, z: ut.z - c.z }, knock: 1 }); hits++;
    }
    // 파괴 가능 오브젝트
    for (const b of this.breakables) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - c.x, b.z - (c.z)) - b.radius * 0.4;
      if (d > radius) continue;
      const f = clamp(1 - d / radius, 0, 1);
      const dmg = (opts.damage || 40) * (0.55 + 0.45 * f);
      if (this.damageBreakable(b, dmg, b.x - c.x, b.z - c.z, opts.source || 'explosion')) broke++;
    }
    // 주변 더미·사람들 놀라 도망
    this._alertNear(c.x, c.z, radius + 4.5, 0.55);
    const ev = { type: 'blast', x: c.x, y: c.y, z: c.z, radius: radius * 1.12, dealt: totalDealt, hits, ko: anyKo, broke, source: opts.source };
    this.events.push(ev);
    return { dealt: totalDealt, ko: anyKo, coins, hits, broke };
  }

  // ── 근접 부채꼴 타격 ──────────────────────────────────────────
  meleeStrike(origin, dir, w, opts = {}) {
    const range = w.range ?? 2.3;
    const cosCone = Math.cos(w.cone ?? 0.85);
    const dl = Math.hypot(dir.x, dir.z) || 1;
    const dx0 = dir.x / dl, dz0 = dir.z / dl;
    const cands = [];
    for (const dm of this.allHumans()) {
      if (!dm.alive && !opts.hitDead) continue;
      const near = this.nearestNode(dm, origin);
      const nx = near.node.x - origin.x, ny = near.node.y - origin.y, nz = near.node.z - origin.z;
      const dist3 = Math.hypot(nx, ny, nz) - near.node.r;
      const hl = Math.hypot(nx, nz) || 1;
      const dot = (nx * dx0 + nz * dz0) / hl;
      if (dist3 > range || dot < cosCone) continue;
      cands.push({ dm, near, dist: Math.max(0, dist3), dot, part: near.node.group });
    }
    cands.sort((a, b) => a.dist - b.dist);
    const maxT = w.maxTargets ?? 3;
    const results = [];
    if (w.damage !== undefined) {
      for (let i = 0; i < Math.min(maxT, cands.length); i++) {
        const c = cands[i];
        const res = this.applyHit(c.dm, {
          point: { x: c.near.node.x, y: c.near.node.y, z: c.near.node.z },
          dir: { x: dir.x, y: (dir.y || 0) + 0.06, z: dir.z },
          damage: w.damage, impulse: w.impulse, up: w.up || 0, radius: w.radius, source: w.source || w.id,
          fromX: origin.x, fromZ: origin.z,
          dismember: !!w.dismember, topple: !!w.topple || undefined,
        });
        results.push({ dm: c.dm, res, point: { x: c.near.node.x, y: c.near.node.y, z: c.near.node.z }, part: c.part });
      }
      // v9: 공룡도 근접 무기 사거리·부채꼴 안에 있으면 맞는다 (v15: 긴 몸은 몸통 축의 최근접점 기준)
      for (const dn of this.dinos) {
        if (!dn.alive) continue;
        const b = this._dinoBody(dn);
        const nr = this._dinoNearest(dn, origin.x, origin.z);
        const nx = nr.x - origin.x, nz = nr.z - origin.z;
        const hl = nr.d;
        const dot = hl > 0.05 ? (nx * dx0 + nz * dz0) / hl : 1;
        if (hl - b.r > range + 0.6 || dot < cosCone) continue;
        const py = clamp(origin.y || 1.1, b.y0, b.y1);
        const res = this.damageDino(dn, w.damage * (w.slash ? 1.15 : 1), { source: w.source || w.id, x: origin.x + dx0 * Math.min(hl, range), y: py, z: origin.z + dz0 * Math.min(hl, range) });
        results.push({ dino: dn, res: { dealt: res, dino: dn, ko: dn.hp <= 0 }, point: { x: nr.x, y: py, z: nr.z } });
      }
      // v11: 거대 고양이·개도 근접 무기 사거리·부채꼴 안에 있으면 맞는다
      for (const pet of this.pets) {
        if (!pet.alive) continue;
        const b = this._petBody(pet);
        const nx = pet.x - origin.x, nz = pet.z - origin.z;
        const hl = Math.hypot(nx, nz) || 1;
        const dot = (nx * dx0 + nz * dz0) / hl;
        if (hl - b.r > range + 0.6 || dot < cosCone) continue;
        const py = clamp(origin.y || 1.1, b.y0, b.y1);
        const res = this.damagePet(pet, w.damage * 0.5, { source: w.source || w.id });
        results.push({ pet, res: { dealt: res, pet, ko: !pet.alive }, point: { x: pet.x, y: py, z: pet.z } });
      }
      // v13: 언더테일 캐릭터도 근접 무기 사거리·부채꼴 안에 있으면 맞는다
      for (const ut of this.utChars) {
        if (!ut.alive) continue;
        const nx = ut.x - origin.x, nz = ut.z - origin.z;
        const hl = Math.hypot(nx, nz) || 1;
        const dot = (nx * dx0 + nz * dz0) / hl;
        if (hl - 0.55 > range + 0.5 || dot < cosCone) continue;
        const res = this.damageUtChar(ut, w.damage, { source: w.source || w.id, dir: { x: dx0, z: dz0 }, knock: 1 });
        results.push({ ut, res: { dealt: res, ut, ko: !ut.alive }, point: { x: ut.x, y: 1.1, z: ut.z } });
      }
    }
    // 파괴 가능 오브젝트
    for (const b of this.breakables) {
      if (!b.alive) continue;
      const bx = b.x - origin.x, bz = b.z - origin.z;
      const hl = Math.hypot(bx, bz) || 1;
      const dot = (bx * dx0 + bz * dz0) / hl;
      if (hl - b.radius > range + 0.4 || dot < cosCone) continue;
      const dmg = (w.damage ?? 10) * 0.9;
      if (this.damageBreakable(b, dmg, dx0, dz0, w.source || w.id)) results.push({ breakable: b, broke: true });
      else results.push({ breakable: b, broke: false, point: { x: b.x, y: b.height * 0.6, z: b.z } });
      break;
    }
    return results;
  }

  // ── 레이캐스트(더미 노드 구체) ───────────────────────────────
  raycastDummies(origin, dir, maxDist = 60, expand = 1.3, opts = {}) {
    const out = [];
    for (const dm of this.allHumans()) {
      if (!dm.alive && !opts.includeDead) continue;
      const rd = dm.rd;
      let best = null;
      for (let i = 0; i < rd.nodes.length; i++) {
        const n = rd.nodes[i];
        const r = n.r * expand;
        const ox = origin.x - n.x, oy = origin.y - n.y, oz = origin.z - n.z;
        const b = ox * dir.x + oy * dir.y + oz * dir.z;
        const cc = ox * ox + oy * oy + oz * oz - r * r;
        const disc = b * b - cc;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        let t = -b - sq; if (t < 0.02) t = -b + sq;
        if (t < 0.02 || t > maxDist) continue;
        if (!best || t < best.t) {
          best = { t, nodeIndex: i, point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t } };
        }
      }
      if (best) out.push({ dm, ...best });
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  // ═════════════════════ v9: 공룡 체력·피격·사망 · 포식(버둥 삼킴) · 랩터 할퀴기 ═════════════════════
  // v15: 공룡 몸통 판정 — 일반 공룡은 중심의 수직 원통(A=B=중심), 긴 몸(티타노보아: sp.body)은
  //   머리 쪽(front) → 마지막 세그먼트(back) 축을 따라 뻗은 수평 캡슐(두께·높이는 v14 그대로)로 판정한다.
  //   sp.body.front/back 은 스케일 전 로컬 z(전방 +z)이며 BoaView 의 headZ(2.05)·마지막 세그먼트(-21.25)와 일치.
  _dinoBody(dn) {
    const s = dn.scale || 1;
    const r = 0.82 * s, y0 = 0.25 * s, y1 = 2.15 * s;
    const fx = Math.sin(dn.yaw || 0), fz = Math.cos(dn.yaw || 0);
    const body = dn.sp && dn.sp.body;
    if (!body) return { x: dn.x, z: dn.z, ax: dn.x, az: dn.z, bx: dn.x, bz: dn.z, r, y0, y1, fx, fz, s };
    return {
      x: dn.x, z: dn.z,
      ax: dn.x + fx * body.front * s, az: dn.z + fz * body.front * s,
      bx: dn.x + fx * body.back * s, bz: dn.z + fz * body.back * s,
      r, y0, y1, fx, fz, s,
    };
  }
  // 점 (px,pz) → 몸통 축 선분의 최근접점과 그 거리 (긴 몸이면 꼬리 쪽이든 머리 쪽이든 가까운 곳)
  _dinoNearest(dn, px, pz) {
    const b = this._dinoBody(dn);
    const vx = b.bx - b.ax, vz = b.bz - b.az;
    const l2 = vx * vx + vz * vz;
    let t = l2 > 1e-9 ? ((px - b.ax) * vx + (pz - b.az) * vz) / l2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const qx = b.ax + vx * t, qz = b.az + vz * t;
    return { x: qx, z: qz, d: Math.hypot(px - qx, pz - qz) };
  }
  // 점 → 공룡 몸통(수평) 거리 — 중심 기준 v14 반경 0.8*scale 을 그대로 빼서 기존 호출부와 동일한 의미
  _dinoGap(dn, px, pz, rk = 0.8) {
    return this._dinoNearest(dn, px, pz).d - rk * (dn.scale || 1);
  }
  // 광선 vs 공룡 몸통(수직 원통/긴 캡슐) — 명중 거리 t (없으면 -1)
  _rayDino(dn, origin, dir, maxDist = 60, expandR = 0, minT = 0.05) {
    const b = this._dinoBody(dn);
    const R = b.r + expandR;
    const ox = origin.x, oz = origin.z, dx = dir.x, dz = dir.z;
    const a2 = dx * dx + dz * dz;
    const vx = b.bx - b.ax, vz = b.bz - b.az;
    const L2 = vx * vx + vz * vz;
    const cands = [];
    if (L2 < 1e-9) {
      // 원(일반 공룡)
      if (a2 > 1e-9) {
        const cx = b.ax - ox, cz = b.az - oz;
        const hb = cx * dx + cz * dz;
        const cc = cx * cx + cz * cz - R * R;
        const disc = hb * hb - a2 * cc;
        if (disc >= 0) { const sq = Math.sqrt(disc); cands.push((hb - sq) / a2, (hb + sq) / a2); }
      }
    } else {
      const L = Math.sqrt(L2), ux = vx / L, uz = vz / L;   // 축 방향
      const nx = -uz, nz = ux;                              // 축 수직
      const wx = b.ax - ox, wz = b.az - oz;
      const dn0 = wx * nx + wz * nz, dd = dx * nx + dz * nz;
      if (Math.abs(dd) > 1e-7) {
        // 옆면(축 방향 s∈[0,L], 수직 거리 ±R)
        for (const side of [-R, R]) {
          const t = (side + dn0) / dd;
          if (t < minT || t > maxDist) continue;
          const px = ox + dx * t - b.ax, pz = oz + dz * t - b.az;
          const sp = px * ux + pz * uz;
          if (sp >= 0 && sp <= L) cands.push(t);
        }
      }
      // 양 끝 반원(반지름 R)
      if (a2 > 1e-9) {
        for (const [cx0, cz0] of [[b.ax, b.az], [b.bx, b.bz]]) {
          const cx = cx0 - ox, cz = cz0 - oz;
          const hb = cx * dx + cz * dz;
          const cc = cx * cx + cz * cz - R * R;
          const disc = hb * hb - a2 * cc;
          if (disc >= 0) { const sq = Math.sqrt(disc); cands.push((hb - sq) / a2, (hb + sq) / a2); }
        }
      }
    }
    cands.sort((p, q) => p - q);
    let hitT = -1;
    for (const t of cands) {
      if (t < minT || t > maxDist) continue;
      const y = origin.y + dir.y * t;
      if (y >= b.y0 && y <= b.y1) { hitT = t; break; }
    }
    // 위/아래 원판(y=y0, y1) — 수평 교점이 높이 범위를 벗어난 경우(위에서 내려다보며 사격 등)
    if (hitT < 0 && Math.abs(dir.y) > 1e-4) {
      for (const yp of [b.y0, b.y1]) {
        const t = (yp - origin.y) / dir.y;
        if (t < minT || t > maxDist) continue;
        const px = origin.x + dx * t, pz = origin.z + dz * t;
        if (this._dinoNearest(dn, px, pz).d <= R) { hitT = t; break; }
      }
    }
    return hitT;
  }
  // v15: 조준 판정(카메라 광선 → 공룡 몸통) — game.js computeAim 이 사용. v14 구체 반경(0.92s)과 비슷한 여유(확장 0.10s)
  dinoRayHit(dn, origin, dir, minT = 0, maxDist = 75) {
    return this._rayDino(dn, origin, dir, maxDist, 0.10 * (dn.scale || 1), Math.max(0.05, minT));
  }
  // 광선 vs 공룡 몸통(원통/긴 캡슐) — 명중 목록을 t 순으로 반환
  raycastDinos(origin, dir, maxDist = 60, expandR = 0) {
    const out = [];
    for (const dn of this.dinos) {
      if (!dn.alive) continue;
      const hitT = this._rayDino(dn, origin, dir, maxDist, expandR);
      if (hitT >= 0) out.push({ dn, t: hitT, point: { x: origin.x + dir.x * hitT, y: origin.y + dir.y * hitT, z: origin.z + dir.z * hitT } });
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  // 공룡 피해 — 피격 플래시·움찔·체력바 갱신, 0 이하이면 무겁게 쓰러져 사망
  damageDino(dn, amount, opts = {}) {
    if (!dn || !dn.alive || !(amount > 0)) return 0;
    const dealt = Math.min(dn.hp, amount);
    dn.hp = Math.max(0, dn.hp - dealt);
    dn.hitFlash = 1; dn.lastHurtT = this.time;
    if (dn.state === 'pen') {
      // 우리 안의 공룡이 맞으면 놀라서 그 자리에서 고개를 돌린다
      dn.waitT = Math.min(dn.waitT, 0.4);
    }
    const c = { x: dn.x, y: 1.25 * dn.scale, z: dn.z };
    this.events.push({
      type: 'dinoHit', id: dn.id, speciesId: dn.speciesId, x: opts.x ?? c.x, y: opts.y ?? c.y, z: opts.z ?? c.z,
      dealt, hp: dn.hp, maxHp: dn.maxHp, source: opts.source || 'hit', crit: !!opts.crit,
    });
    if (opts.crit) {
      const coins = coinGain(dealt, this.combo, 1);
      this._gainCoins(coins, opts.x ?? c.x, (opts.y ?? c.y) + 0.3, opts.z ?? c.z);
    }
    if (dn.hp <= 0) this._killDino(dn, opts.source || 'hit');
    return dealt;
  }

  // ── v10: 공룡의 먹잇감·습격 대상 — 일반 더미 + 출동 병력(경찰·특수경찰·군인·특수부대·특수미군부대) + 보안요원 ──
  _isDinoPrey(d) {
    if (!d || !d.alive || d.beingEaten) return false;
    if (d.isGiant) return false; // v10: 거인은 공룡의 먹잇감이 아니다 — 거인이 오히려 맞서 싸운다
    if (d.kind === 'civilian' || d.kind === 'security') return true;
    return !!UNIT_TYPES[d.kind];
  }
  _dinoPreyById(id) {
    if (id < 0) return null;
    return this.dummies.find((d) => d.id === id) || this.agents.find((d) => d.id === id) || null;
  }
  _dinoPreyCandidates() {
    return this.agents.length ? this.dummies.concat(this.agents) : this.dummies;
  }

  _releasePrey(prey) {
    if (!prey) return;
    prey.beingEaten = false; prey.eatShrink = 1;
    if (prey.alive) return;
    // v10: 출동 병력·보안요원은 삼켜지면 시체를 남기지 않고 제거한다 (일반 더미처럼 다시 스폰되지 않음 — 병력은 지명수배에 따라 새로 출동)
    if (this.agents.includes(prey)) {
      this.events.push({ type: 'remove', id: prey.id, x: prey.ai.x, z: prey.ai.z, agent: prey.kind, eaten: true });
      const ai = this.agents.indexOf(prey);
      if (ai >= 0) this.agents.splice(ai, 1);
      return;
    }
    if (this.autoRespawn) this._respawnDummy(prey);
    else { const i = this.dummies.indexOf(prey); if (i >= 0) { this.events.push({ type: 'remove', id: prey.id, x: prey.ai.x, z: prey.ai.z }); this.dummies.splice(i, 1); } }
  }

  _killDino(dn, source = 'hit') {
    if (!dn.alive) return;
    dn.alive = false; dn.hp = 0; dn.state = 'dead'; dn.anim = 'dead'; dn.deadT = 0; dn.roarT = 0;
    // v10: D-렉스가 잡고 있던 먹잇감은 쓰러질 때 풀어 준다
    if (dn.grabPreyId >= 0) {
      const gp = this._dinoPreyById(dn.grabPreyId);
      if (gp) { gp.heldByDino = 0; if (gp.rd.state === 'kin' || gp.rd.state === 'stand') { gp.rd.wake(); gp.wasRagdoll = true; } }
      dn.grabPreyId = -1;
    }
    if (dn.preyId >= 0) {
      const prey = this._dinoPreyById(dn.preyId);
      if (prey) this._releasePrey(prey);
      dn.preyId = -1; dn.eatPhase = 0;
    }
    const reward = Math.round(60 * (dn.scale || 1) * 2.2);
    this.save.kills = (this.save.kills || 0) + 1;
    this.kills = this.save.kills;
    this._gainCoins(reward, dn.x, 1.6 * dn.scale, dn.z);
    this.events.push({ type: 'dinoDown', id: dn.id, speciesId: dn.speciesId, name: dn.name, x: dn.x, z: dn.z, scale: dn.scale, reward, source });
  }

  // 포식 시작 — 더미를 죽은 것으로 표시하되 자동 리스폰은 막고, 연출(버둥·삼킴)을 eat 상태에서 진행
  _startEating(dn, prey) {
    if (!prey || !prey.alive) return;
    const c = prey.rd.center();
    prey._eatenBy = dn.id; prey._lastByDummy = -1;
    this._kill(prey, { x: c.x, y: c.y, z: c.z }, 'dino');
    prey.koTimer = 0;
    prey.beingEaten = true; prey.eatShrink = 1;
    prey.rd.setKinematic();
    prey.ai.state = 'idle'; prey.ai.moveAmt = 0;
    dn.state = 'eat'; dn.eatT = dn.eatDur; dn.preyId = prey.id; dn.eatPhase = 0; dn.anim = 'eat';
    this.events.push({ type: 'dinoBite', id: dn.id, preyId: prey.id, x: dn.x, z: dn.z, species: dn.speciesId });
    this.events.push({ type: 'dinoEat', id: dn.id, preyId: prey.id, x: dn.x, z: dn.z, species: dn.speciesId });
    this._addWanted(DINO_WANTED.attackScore, { kind: 'dino', id: dn.id });
  }

  // 빔 무기(전기·냉동)가 공룡을 향할 때 — 지속 피해
  dinoTick(dn, dt, w) {
    if (!dn || !dn.alive) return 0;
    const dps = (w && w.dps) || 12;
    return this.damageDino(dn, dps * dt * (w && w.id === 'freeze' ? 0.8 : 1), { source: (w && w.id) || 'beam', x: dn.x, y: 1.2 * dn.scale, z: dn.z });
  }

  // 원뿔형 탄 퍼짐: dir 주위 반각 halfAngle 안의 임의 방향 (균등 디스크 샘플링)
  _spreadDir(dir, halfAngle) {
    const a = this.rng() * Math.PI * 2, rad = Math.sqrt(this.rng()) * halfAngle;
    let ux, uy, uz;
    if (Math.abs(dir.y) < 0.95) { ux = -dir.z; uy = 0; uz = dir.x; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
    else { ux = 1; uy = 0; uz = 0; }
    const vx = dir.y * uz - dir.z * uy, vy = dir.z * ux - dir.x * uz, vz = dir.x * uy - dir.y * ux;
    const ox = ux * Math.cos(a) + vx * Math.sin(a), oy = uy * Math.cos(a) + vy * Math.sin(a), oz = uz * Math.cos(a) + vz * Math.sin(a);
    const dx = dir.x + ox * rad, dy = dir.y + oy * rad, dz = dir.z + oz * rad;
    const l = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / l, y: dy / l, z: dz / l };
  }

  // 총기 레이캐스트 — pellets(산탄 수)가 있으면 펠릿마다 개별 레이·데미지·넉백, 각 펠릿의 끝점(tracers)을 돌려줌
  hitscanShot(origin, dir, w, opts = {}) {
    const range = w.range ?? 42;
    const pellets = Math.max(1, Math.floor(w.pellets || 1));
    const spread = Math.max(0, opts.spread ?? w.spread ?? 0);
    const expand = w.pelletExpand ?? 1.28;
    const hits = [], tracers = [];
    let firstRes = null, mainEnd = null;
    const missDist = Math.min(range, pellets > 1 ? 20 : 30);
    for (let i = 0; i < pellets; i++) {
      const d = spread > 0 ? this._spreadDir(dir, spread) : dir;
      const list = this.raycastDummies(origin, d, range, expand);
      const dlist = this.raycastDinos(origin, d, range, 0.12);
      const plist = this.raycastPets(origin, d, range, 0.3);
      const ulist = this.raycastUtChars(origin, d, range, 0.3);
      let end = { x: origin.x + d.x * missDist, y: origin.y + d.y * missDist, z: origin.z + d.z * missDist };
      const h0 = list[0];
      const d0 = dlist[0];
      const p0 = plist[0];
      const u0 = ulist[0];
      const bestT = Math.min(h0 ? h0.t : Infinity, d0 ? d0.t : Infinity, p0 ? p0.t : Infinity, u0 ? u0.t : Infinity);
      if (u0 && u0.t === bestT) {
        // v13: 언더테일 캐릭터 명중
        let dmg = w.damage;
        if (w.falloff) dmg = Math.max(w.damage * 0.2, w.damage * (1 - w.falloff * (u0.t / range)));
        const dealt = this.damageUtChar(u0.ent, dmg, { source: w.id, dir: d, knock: 1 });
        const res = { dealt, ut: u0.ent, ko: !u0.ent.alive };
        hits.push({ ut: u0.ent, t: u0.t, point: u0.point, res, pellet: i });
        if (!firstRes) firstRes = res;
        end = u0.point;
      } else if (p0 && p0.t === bestT) {
        // v11: 거대 고양이·개가 앞에 있으면 명중
        let dmg = w.damage;
        if (w.falloff) dmg = Math.max(w.damage * 0.2, w.damage * (1 - w.falloff * (p0.t / range)));
        const dealt = this.damagePet(p0.pet, dmg, { source: w.id });
        const res = { dealt, pet: p0.pet, ko: !p0.pet.alive };
        hits.push({ pet: p0.pet, t: p0.t, point: p0.point, res, pellet: i });
        if (!firstRes) firstRes = res;
        end = p0.point;
      } else if (d0 && d0.t === bestT) {
        // v9: 공룡이 더미보다 앞에 있으면 공룡 명중
        let dmg = w.damage;
        if (w.falloff) dmg = Math.max(w.damage * 0.2, w.damage * (1 - w.falloff * (d0.t / range)));
        const dealt = this.damageDino(d0.dn, dmg, { source: w.id, x: d0.point.x, y: d0.point.y, z: d0.point.z });
        const res = { dealt, dino: d0.dn, ko: d0.dn.hp <= 0 };
        hits.push({ dino: d0.dn, t: d0.t, point: d0.point, res, pellet: i });
        if (!firstRes) firstRes = res;
        end = d0.point;
      } else if (list.length) {
        const h = list[0];
        let dmg = w.damage;
        if (w.falloff) dmg = Math.max(w.damage * 0.2, w.damage * (1 - w.falloff * (h.t / range)));
        const res = this.applyHit(h.dm, {
          point: h.point, dir: { x: d.x, y: d.y + 0.03, z: d.z },
          damage: dmg, impulse: w.impulse, up: w.up || 0, radius: w.radius, source: w.id,
          fromX: origin.x, fromZ: origin.z, topple: w.topple || undefined,
        });
        hits.push({ ...h, res, pellet: i });
        if (!firstRes) firstRes = res;
        end = h.point;
      }
      tracers.push(end);
      if (!mainEnd) mainEnd = end;
    }
    return { hits, end: mainEnd, tracers, res: firstRes, pellets };
  }

  // v16: X칼리버 검기 — 전방 일직선의 관통 충격파 (경로 위의 모든 더미를 차례로 타격 · 최대 6명)
  waveStrike(origin, dir, w) {
    const range = w.range ?? 16, rad = w.radius ?? 0.6;
    const dl = Math.hypot(dir.x, dir.z) || 1; const dx = dir.x / dl, dz = dir.z / dl;
    const list = [];
    for (const dm of this.allHumans()) {
      if (!dm.alive) continue;
      const rd = dm.rd;
      for (let i = 0; i < rd.nodes.length; i++) {
        const n = rd.nodes[i];
        const ox = n.x - origin.x, oz = n.z - origin.z;
        const t = ox * dx + oz * dz;
        if (t < 0.05 || t > range) continue;
        const perp = Math.abs(ox * dz - oz * dx);
        if (perp <= n.r + rad) { list.push({ dm, t, point: { x: n.x, y: n.y, z: n.z } }); break; }
      }
    }
    list.sort((a, b) => a.t - b.t);
    const hits = [];
    for (const h of list) {
      const res = this.applyHit(h.dm, { point: h.point, dir: { x: dx, y: 0.05, z: dz }, damage: w.damage, impulse: w.impulse, up: w.up || 0, radius: 0.55, source: w.id || 'excaliburWave', fromX: origin.x, fromZ: origin.z });
      hits.push({ ...h, res });
      if (hits.length >= 6) break;
    }
    const last = hits[hits.length - 1];
    const end = last ? { x: last.point.x, y: origin.y + 0.02, z: last.point.z } : { x: origin.x + dx * range, y: origin.y + 0.02, z: origin.z + dz * range };
    return { hits, end };
  }

  // 레일건: 직선 관통
  railgunShot(origin, dir, w) {
    const range = w.range ?? 60;
    const pr = w.pierceRadius ?? 0.55;
    const perDummy = [];
    for (const dm of this.allHumans()) {
      if (!dm.alive) continue;
      const rd = dm.rd; let best = null;
      for (let i = 0; i < rd.nodes.length; i++) {
        const n = rd.nodes[i];
        const ox = n.x - origin.x, oy = n.y - origin.y, oz = n.z - origin.z;
        const t = ox * dir.x + oy * dir.y + oz * dir.z;
        if (t < 0.05 || t > range) continue;
        const px = ox - dir.x * t, py = oy - dir.y * t, pz = oz - dir.z * t;
        const perp = Math.hypot(px, py, pz);
        if (perp <= n.r + pr) { if (!best || t < best.t) best = { t, nodeIndex: i, point: { x: n.x, y: n.y, z: n.z } }; }
      }
      if (best) perDummy.push({ dm, ...best });
    }
    // v9: 공룡도 관통 대상
    for (const dh of this.raycastDinos(origin, dir, range, pr + 0.4)) perDummy.push({ dino: dh.dn, t: dh.t, point: dh.point });
    // v13: 언더테일 캐릭터도 관통
    for (const uh of this.raycastUtChars(origin, dir, range, pr + 0.2)) perDummy.push({ ut: uh.ent, t: uh.t, point: uh.point });
    perDummy.sort((a, b) => a.t - b.t);
    const maxP = w.maxPierce ?? 4;
    const hits = [];
    for (let i = 0; i < Math.min(maxP, perDummy.length); i++) {
      const h = perDummy[i];
      if (h.ut) {
        const dealt = this.damageUtChar(h.ut, w.damage, { source: w.id, dir, knock: 1.2 });
        hits.push({ ...h, res: { dealt, ut: h.ut, ko: !h.ut.alive } });
        continue;
      }
      if (h.dino) {
        const dealt = this.damageDino(h.dino, w.damage, { source: w.id, x: h.point.x, y: h.point.y, z: h.point.z });
        hits.push({ ...h, res: { dealt, dino: h.dino, ko: h.dino.hp <= 0 } });
        continue;
      }
      const res = this.applyHit(h.dm, {
        point: h.point, dir: { x: dir.x, y: dir.y + 0.02, z: dir.z },
        damage: w.damage, impulse: w.impulse, up: w.up || 0, radius: w.radius, source: w.id,
        fromX: origin.x, fromZ: origin.z, topple: w.topple || undefined,
      });
      hits.push({ ...h, res });
    }
    const endT = hits.length ? hits[hits.length - 1].t : Math.min(range, 45);
    return { hits, end: { x: origin.x + dir.x * endT, y: origin.y + dir.y * endT, z: origin.z + dir.z * endT }, res: hits[0]?.res || null };
  }

  // ── 지속 무기 ────────────────────────────────────────────────
  taserTick(dm, dt, point) {
    const rd = dm.rd;
    const near = this.nearestNode(dm, point);
    if (near.d > 1.25) { dm.taserOn = false; return 0; }
    dm.taserOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.taser;
    dm.convulse = 0.22;
    if (rd.state === 'stand' || rd.state === 'rest' || rd.state === 'kin') { rd.wake(); dm.wasRagdoll = true; }
    const jit = 0.9 * dt * 120;
    const n = near.node;
    const j = () => (this.rng() - 0.5);
    rd.impulseAt({ x: n.x, y: n.y, z: n.z }, j() * 0.55 * jit, (0.25 + j() * 0.8) * jit, j() * 0.55 * jit, 0.75, true);
    for (let i = 0; i < rd.nodes.length; i++) {
      const nn = rd.nodes[i];
      if (this.rng() < 0.5) rd.impulseAt({ x: nn.x, y: nn.y, z: nn.z }, j() * 0.25 * jit, j() * 0.3 * jit, j() * 0.25 * jit, 0.18, false);
    }
    this._zapAcc = (this._zapAcc || 0) + dt;
    if (this._zapAcc > 0.09) {
      this._zapAcc = 0;
      this.events.push({ type: 'zap', id: dm.id, x: n.x, y: n.y, z: n.z, node: near.i });
    }
    const dps = (w.dps || 20) * (dm.skinId === 'robot' ? 1.25 : 1);
    if (dm.frozen) return 0;
    return this._damageDirect(dm, dps * dt, near.node.group, { source: 'taser', addPartDmg: true });
  }

  freezeTick(dm, dt, point) {
    const rd = dm.rd;
    const near = this.nearestNode(dm, point);
    if (near.d > 1.25) { dm.freezeOn = false; return 0; }
    dm.freezeOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.freeze;
    let dealt = 0;
    if (!dm.frozen) {
      dm.freeze = Math.min(1, dm.freeze + (w.freezeRate || 0.6) * dt);
      dm.freezeHold = 0.3;
      // 아직 얼기 전에는 서 있는 자세(kin) 그대로 얼어붙도록 래그돌로 깨우지 않는다 (빔이 조준을 잃지 않게)
      dealt += this._damageDirect(dm, (w.dps || 4) * dt, near.node.group, { source: 'freeze', addPartDmg: true });
      if (dm.freeze >= 1 && dm.alive) {
        dm.frozen = true; dm.frozenTime = 0; dm.burning = 0;
        rd.freezeRigid();
        const c = rd.center();
        this.events.push({ type: 'frozen', id: dm.id, x: c.x, y: c.y, z: c.z });
      }
    } else {
      dm.freezeHold = 0.3;
    }
    return dealt;
  }

  flameTick(dm, dt, point) {
    const rd = dm.rd;
    const near = this.nearestNode(dm, point);
    if (near.d > 2.0) { dm.flameOn = false; return 0; }
    dm.flameOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.flame;
    if (dm.frozen) { dm.frozenTime += dt * 2; return 0; }
    dm.burning = Math.max(dm.burning, w.burnTime || 3.2);
    if (rd.state === 'kin' || rd.state === 'stand') { rd.wake(); dm.wasRagdoll = true; }
    rd.addVelocity(0, 0.8 * dt * 8, 0);
    const dps = (w.dps || 30) * (dm.skinId === 'wood' ? 1.45 : 1);
    return this._damageDirect(dm, dps * dt, near.node.group, { source: 'flame', addPartDmg: true });
  }

  flameCone(origin, dir, w, dt) {
    const range = w.range ?? 5.2;
    const cosC = Math.cos(w.cone ?? 0.42);
    const dl = Math.hypot(dir.x, dir.z) || 1;
    const dx0 = dir.x / dl, dz0 = dir.z / dl;
    let dealt = 0;
    for (const dm of this.allHumans()) {
      if (!dm.alive) continue;
      const c = dm.rd.center();
      const dx = c.x - origin.x, dz = c.z - origin.z;
      const horiz = Math.hypot(dx, dz);
      const d = Math.hypot(dx, c.y - (origin.y ?? 1)) - 0.4;
      if (d > range) continue;
      if (horiz > 0.6) {
        const dot = (dx * dx0 + dz * dz0) / horiz;
        if (dot < cosC) continue;
      }
      const near = this.nearestNode(dm, { x: origin.x + dx0 * Math.min(horiz, range), y: origin.y ?? 1.1, z: origin.z + dz0 * Math.min(horiz, range) });
      dealt += this.flameTick(dm, dt, { x: near.node.x, y: near.node.y, z: near.node.z });
    }
    // v9: 화염이 공룡에게도 닿는다
    for (const dn of this.dinos) {
      if (!dn.alive) continue;
      const near = this._dinoNearest(dn, origin.x, origin.z);
      const dx = near.x - origin.x, dz = near.z - origin.z;
      const horiz = near.d;
      if (horiz - 0.8 * dn.scale > range) continue;
      if (horiz > 0.8) { const dot = (dx * dx0 + dz * dz0) / horiz; if (dot < cosC) continue; }
      dealt += this.damageDino(dn, (w.dps || 30) * dt, { source: 'flame', x: near.x, y: 1.2 * dn.scale, z: near.z });
    }
    // v13: 화염이 언더테일 캐릭터에게도 닿는다
    for (const ut of this.utChars) {
      if (!ut.alive) continue;
      const dx = ut.x - origin.x, dz = ut.z - origin.z; const horiz = Math.hypot(dx, dz);
      if (horiz - 0.55 > range) continue;
      if (horiz > 0.6) { const dot = (dx * dx0 + dz * dz0) / horiz; if (dot < cosC) continue; }
      dealt += this.damageUtChar(ut, (w.dps || 30) * dt, { source: 'flame', dir: { x: dx0, z: dz0 }, knock: 0.05 });
    }
    return dealt;
  }

  // ── 블랙홀 ───────────────────────────────────────────────────
  blackholeStart(point, opts = {}) {
    if (this._bh) this.blackholeStop();
    const o = {
      duration: 3.0, strength: 78, spin: 5.4, radius: 12, damage: 55, impulse: 38,
      expRadius: 3.8, source: 'blackhole', big: false, ...opts,
    };
    const at = { x: point.x, y: point.y, z: point.z, strength: o.strength, spin: o.spin, radius: o.radius, kind: 'bh' };
    for (const dm of this.allHumans()) {
      if (!dm.rd.attractors.includes(at)) dm.rd.attractors.push(at);
      if (dm.alive && !dm.frozen) { if (dm.rd.state === 'kin' || dm.rd.state === 'stand' || dm.rd.state === 'rest') { dm.rd.wake(); dm.wasRagdoll = true; } }
    }
    this._bh = { at, ...o, remain: o.duration, x: point.x, y: point.y, z: point.z };
    this.events.push({ type: 'blackholeStart', x: point.x, y: point.y, z: point.z, duration: o.duration, big: o.big, radius: o.radius });
    if (o.big) {
      for (const dm of this.dummies) {
        if (dm.alive && Math.hypot(dm.ai.x - point.x, dm.ai.z - point.z) < o.radius) this._say(dm, 'tornado', undefined, true);
      }
    }
    return this._bh;
  }

  blackholeStop() {
    if (!this._bh) return null;
    const at = this._bh.at;
    for (const dm of this.allHumans()) {
      const i = dm.rd.attractors.indexOf(at);
      if (i >= 0) dm.rd.attractors.splice(i, 1);
    }
    const p = { x: this._bh.x, y: this._bh.y, z: this._bh.z };
    this._bh = null;
    return p;
  }

  // ── 재해 이벤트 ──────────────────────────────────────────────
  disaster(type) {
    const d = DISASTERS[type];
    if (!d) return { ok: false, reason: 'unknown' };
    if (this.disasterLock > 0 || this.disasterCd[type] > 0) return { ok: false, reason: 'cooldown', cd: Math.max(this.disasterLock, this.disasterCd[type] || 0) };
    const H = this.stage.halfX;
    if (type === 'tornado') {
      // 살아있는 더미 한가운데에 회오리 생성 → 바로 휘말리기 시작하고 주변을 쫓아다닌다
      const alive = this.dummies.filter((dm) => dm.alive);
      let cx = 0, cz = 0;
      if (alive.length) {
        const pick = alive[(this.rng() * alive.length) | 0];
        cx = pick.ai.x; cz = pick.ai.z;
      }
      cx = clamp(cx, -this.stage.halfX * 0.9, this.stage.halfX * 0.9);
      cz = clamp(cz, -this.stage.halfZ * 0.9, this.stage.halfZ * 0.9);
      this.fields.push({ type: 'tornado', x: cx, z: cz, radius: d.radius, pull: d.pull, spin: d.spin, lift: d.lift, age: 0, dur: d.duration, seed: this.rng() * 6 });
      this.events.push({ type: 'tornadoStart', x: cx, z: cz, radius: d.radius, duration: d.duration });
      for (const dm of this.dummies) {
        if (dm.alive && Math.hypot(dm.ai.x - cx, dm.ai.z - cz) < d.radius * 1.4) this._say(dm, 'tornado', undefined, true);
      }
      this.disasterCd.tornado = d.cooldown; this.disasterLock = DISASTER_LOCK;
    } else if (type === 'meteor') {
      const w = WEAPON_BY_ID.meteor;
      const alive = this.dummies.filter((dm) => dm.alive);
      for (let i = 0; i < d.count; i++) {
        let bx, bz;
        if (alive.length && i < alive.length + 2) {
          const dm = alive[i % alive.length];
          bx = dm.ai.x + (this.rng() - 0.5) * 3.4; bz = dm.ai.z + (this.rng() - 0.5) * 3.4;
        } else {
          bx = (this.rng() * 2 - 1) * (H * 0.62); bz = (this.rng() * 2 - 1) * (H * 0.62);
        }
        bx = clamp(bx, -this.stage.halfX + 2, this.stage.halfX - 2);
        bz = clamp(bz, -this.stage.halfZ + 2, this.stage.halfZ - 2);
        const delay = 0.95 + i * 0.34;
        this.pendingMeteors.push({ t: delay, x: bx, z: bz, w, source: 'meteorRain' });
        this.events.push({ type: 'meteorFall', x: bx, z: bz, delay, dur: w.fall ?? 0.72, index: i });
      }
      for (const dm of alive) { if (this.rng() < 0.6) this._say(dm, 'meteor', undefined, true); }
      this.disasterCd.meteor = d.cooldown; this.disasterLock = DISASTER_LOCK;
    } else if (type === 'blackhole') {
      // 넓어진 공원에서도 모든 더미를 빨아들이도록 살아있는 더미들의 무게중심에 특이점을 연다
      const alive = this.dummies.filter((dm) => dm.alive);
      let cx = 0, cz = 0;
      if (alive.length) {
        const c = alive.reduce((t, d) => { const c0 = d.rd.center(); return { x: t.x + c0.x, z: t.z + c0.z }; }, { x: 0, z: 0 });
        cx = c.x / alive.length; cz = c.z / alive.length;
      }
      cx = clamp(cx, -this.stage.halfX * 0.35, this.stage.halfX * 0.35);
      cz = clamp(cz, -this.stage.halfZ * 0.35, this.stage.halfZ * 0.35);
      this.blackholeStart({ x: cx, y: 1.9, z: cz }, {
        duration: d.duration, strength: d.strength, radius: d.radius, spin: d.spin, pullAccel: d.pullAccel ?? 26,
        damage: d.damage, impulse: d.impulse, expRadius: d.expRadius, source: 'disasterBlackhole', big: true,
      });
      this.disasterCd.blackhole = d.cooldown; this.disasterLock = DISASTER_LOCK;
    }
    return { ok: true, type };
  }

  // ── 구급상자 / 부활 ──────────────────────────────────────────
  reviveDummy(dm) {
    if (!dm) return false;
    if (dm.beingEaten) { dm.beingEaten = false; dm.eatShrink = 1; }
    const world = this._world();
    if (!dm.alive) {
      const c = dm.rd.center();
      const res = resolveCircle(c.x, c.z, 0.5, this.obstacles, this.stage.halfX - 0.8, this.stage.halfZ - 0.8);
      dm.alive = true; dm.hp = dm.maxHp; dm.koTimer = 0; dm.corpseT = 0;
      dm.rd.setWorld(world);
      dm.rd.reset(res.x, res.z, 0, false);
      dm.rd.setKinematic();
      this.resetPartDmg(dm);
      Object.assign(dm.ai, { x: res.x, z: res.z, facing: 0, state: 'idle', waitT: 0.5 + this.rng() * 0.5, moveAmt: 0, runAmt: 0, fleeT: 0, stuckT: 0, sta: 1, exhaustT: 0, pantK: 0 });
      Object.assign(dm, { faint: 0, flinch: 0, joltT: 0, joltAmt: 0, burning: 0, frozen: false, freeze: 0, freezeHold: 0, frozenTime: 0, convulse: 0, wasRagdoll: false, fleeAfterGetup: false, grace: 1.1, hitFlash: 0.8, shake: 0, knightAggroT: 0, knightCd: 0.6, knightHitDone: true, knightSwings: 0 });
      dm.lastImpact.fill(-10); dm.lastAnyImpact = -10;
      writeHumanPose(dm.rd, { x: res.x, z: res.z, yaw: dm.ai.facing, phase: 0, time: this.time });
      if (this._bh) dm.rd.attractors.push(this._bh.at);
      // KO로 분리됐던 부위 복구
      dm.rd.clearBroken();
      this.events.push({ type: 'revive', id: dm.id, x: res.x, z: res.z, full: true });
      return true;
    }
    // 살아있음: 체력·부상 회복 + 끊긴 부위 재접합
    dm.hp = dm.maxHp;
    this.resetPartDmg(dm);
    dm.brokenBefore = { ...dm.rd.broken };
    dm.rd.clearBroken();
    dm.faint = 0; dm.burning = 0; dm.convulse = 0;
    if (dm.frozen) { dm.rd.unfreezeRigid(); dm.rd.frozenShake = 0; dm.frozen = false; dm.freeze = 0; dm.frozenTime = 0; }
    if (dm.rd.state === 'rest' || dm.rd.state === 'limbo') { dm.rd.autoGetUp = true; dm.wasRagdoll = true; }
    else if (dm.rd.state === 'kin') { dm.wasRagdoll = false; }
    dm.fleeAfterGetup = false;
    dm.knightAggroT = 0; dm.knightHitDone = true;
    dm.grace = 1.0;
    this.events.push({ type: 'revive', id: dm.id, x: dm.ai.x, z: dm.ai.z, full: false });
    return true;
  }

  reviveAll() {
    let n = 0;
    for (const dm of this.dummies) { if (this.reviveDummy(dm)) n++; }
    this.events.push({ type: 'reviveAll', count: n });
    return n;
  }

  healAt(origin, dir, w = WEAPON_BY_ID.medkit) {
    const range = w.range ?? 3.4;
    const cosC = Math.cos(w.cone ?? 0.9);
    const dl = Math.hypot(dir.x, dir.z) || 1;
    const dx0 = dir.x / dl, dz0 = dir.z / dl;
    let best = null, bd = 1e9;
    for (const dm of this.allHumans()) {
      const c = dm.alive ? dm.rd.center() : dm.rd.center();
      const dx = c.x - origin.x, dz = c.z - origin.z;
      const hl = Math.hypot(dx, dz);
      const lim = dm.alive ? range : range + 1.4;
      if (hl - 0.5 > lim) continue;
      if (hl > 0.9 && (dx * dx0 + dz * dz0) / hl < cosC) continue;
      // 다쳤거나 쓰러진 더미 우선
      const need = (!dm.alive ? 0 : (dm.hp < dm.maxHp || dm.faint > 0 || dm.frozen || dm.burning > 0 || Object.values(dm.partState).some((s) => s !== 'normal'))) ? -2 : 0;
      const score = hl + need;
      if (score < bd) { bd = score; best = dm; }
    }
    if (!best) return { ok: false };
    this.reviveDummy(best);
    return { ok: true, dm: best };
  }

  // ── 헤드리스 무기 사용 (테스트/시뮬레이션용 — 게임과 같은 핵심 로직 호출) ──
  useWeapon(id, aim) {
    const w = WEAPON_BY_ID[id];
    if (!w) return { dealt: 0 };
    const pl = this.player;
    const origin = { x: pl.x, y: 1.15 + pl.y, z: pl.z };
    const target = { x: aim?.x ?? pl.x, y: aim?.y ?? 1.0, z: aim?.z ?? pl.z + 2 };
    const hx = target.x - origin.x, hz = target.z - origin.z;
    const hl = Math.hypot(hx, hz) || 1;
    const dirH = { x: hx / hl, z: hz / hl };
    const dir3 = norm3(target.x - origin.x, target.y - origin.y, target.z - origin.z);
    const hpBefore = () => this.dummies.reduce((s, d) => s + (d.alive ? d.hp : 0), 0);
    const h0 = hpBefore();
    switch (w.kind) {
      case 'grab':
        return { dealt: 0 };
      case 'instant': {
        if (w.hitscan) {
          if (w.rail) { const r = this.railgunShot(origin, dir3, w); return { dealt: h0 - hpBefore(), hits: r.hits.length }; }
          const r = this.hitscanShot(origin, dir3, w); return { dealt: h0 - hpBefore(), hits: r.hits.length, res: r.res, pellets: r.pellets };
        }
        const hits = this.meleeStrike(origin, dirH, w);
        return { dealt: h0 - hpBefore(), hits: hits.length, results: hits };
      }
      case 'projectile': {
        if (w.id === 'shuriken') {
          const r = this.raycastDummies(origin, dir3, (w.speed || 40) * (w.life || 2), 1.25);
          const h = r[0];
          if (!h) return { dealt: 0, hits: 0 };
          const res = this.applyHit(h.dm, { point: h.point, dir: { x: dir3.x, y: dir3.y + 0.1, z: dir3.z }, damage: w.damage, impulse: w.impulse, radius: w.radius, source: 'shuriken', fromX: origin.x, fromZ: origin.z });
          return { dealt: h0 - hpBefore(), hits: 1, res };
        }
        const res = this.explode({ x: target.x, y: Math.max(0.2, target.y), z: target.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source: w.id });
        return { dealt: res.dealt, ko: res.ko, hits: res.hits, broke: res.broke };
      }
      case 'place': {
        if (w.id === 'blackhole') {
          this.blackholeStart({ x: target.x, y: Math.max(1.0, target.y), z: target.z }, {
            duration: w.duration, ...(w.attract || {}), damage: w.damage, impulse: w.impulse, expRadius: w.radius, source: 'blackhole',
          });
          return { dealt: 0, started: true };
        }
        const res = this.explode({ x: target.x, y: Math.max(0.2, target.y), z: target.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source: w.id });
        return { dealt: res.dealt, ko: res.ko, hits: res.hits };
      }
      case 'sky': {
        const res = this.explode({ x: target.x, y: 0.2, z: target.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source: w.id });
        return { dealt: res.dealt, ko: res.ko, hits: res.hits };
      }
      case 'beam': {
        if (id === 'flame') {
          let dealt = 0; const n = 60, dt = 1 / n;
          for (let i = 0; i < n; i++) dealt += this.flameCone(origin, dirH, w, dt);
          return { dealt };
        }
        const near = this.nearestDummyTo(target, 6);
        if (!near) return { dealt: 0 };
        let dealt = 0; const n = id === 'freeze' ? 120 : 60; const dt = id === 'freeze' ? 2.0 / n : 1.0 / n;
        for (let i = 0; i < n; i++) {
          const nn = this.nearestNode(near, target).node;
          const p = { x: nn.x, y: nn.y, z: nn.z };
          const before = near.hp;
          if (id === 'taser') this.taserTick(near, dt, p); else this.freezeTick(near, dt, p);
          dealt += before - near.hp;
          if (!near.alive) break;
        }
        if (id === 'freeze' && near.alive && near.frozen) {
          const nn = near.rd.node('chest');
          const r = this.applyHit(near, { point: { x: nn.x, y: nn.y, z: nn.z }, dir: { x: 0, y: -1, z: 0 }, damage: 20, impulse: 10, source: 'shatter' });
          return { dealt: dealt + (r.dealt || 0), shatter: true, ko: r.ko };
        }
        return { dealt, shatter: false, ko: !near.alive };
      }
      case 'heal': {
        const r = this.healAt(origin, dirH, w);
        return { dealt: 0, healed: !!r.ok, dummyId: r.dm?.id };
      }
      default: return { dealt: 0 };
    }
  }

  // ══════════════════════ v6: 지명수배 · 출동 병력 · 헬리콥터 ══════════════════════
  // v11: 현재 스테이지에서 지명수배·출동이 허용되는지 — 전체 토글(wantedEnabled) AND 공원 토글(parkWantedEnabled)
  _wantedEffective() {
    if (this.save.wantedEnabled === false) return false;
    if (this.stage && this.stage.noWanted) return false; // v13: 언더테일 등 — 경찰·지명수배 없음
    if (this.stage && this.stage.id === 'park' && this.save.parkWantedEnabled === false) return false;
    return true;
  }

  _applyWantedEffective() {
    const en = this._wantedEffective();
    const was = this.wanted.enabled;
    this.wanted.enabled = en;
    if (!en && (was || this.wanted.star > 0 || this.wanted.score > 0)) {
      const prev = this.wanted.star;
      this.wanted.score = 0; this.wanted.quietT = 0; this.wanted.star = 0;
      this._dinoWantedAcc = 0;
      this._clearWantedForces();
      this.events.push({ type: 'wanted', star: 0, prev, off: true, x: this.player.x, z: this.player.z });
    }
  }

  setWantedEnabled(on) {
    const en = !!on;
    this.save.wantedEnabled = en;
    this._applyWantedEffective();
  }

  // v11: 공원에서도 경찰·군인 출동 ON/OFF — 도시 등 다른 맵은 전체 토글(wantedEnabled)을 따른다
  setParkWantedEnabled(on) {
    const en = !!on;
    this.save.parkWantedEnabled = en;
    this._applyWantedEffective();
  }

  _clearWantedForces() {
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (UNIT_TYPES[a.kind]) { this.events.push({ type: 'remove', id: a.id, x: a.ai.x, z: a.ai.z, agent: a.kind }); this.agents.splice(i, 1); }
    }
    for (const h of this.helis) this.events.push({ type: 'heliLeave', id: h.id });
    this.helis.length = 0;
  }

  _addWanted(score, culprit) {
    if (!this.wanted.enabled || this.agentRemote) return;   // v15: 게스트는 지명수배를 올리지 않는다 (호스트가 act 로 받아 올린다)
    // v9: 지명수배 귀속 — 누가 별을 올렸는지(플레이어 / 공룡 / 더미) 기억한다. 경찰은 그 범인을 쫓는다.
    if (culprit) this.wanted.culprit = { kind: culprit.kind || 'player', id: culprit.id ?? -1, t: this.time };
    else if (!this.wanted.culprit) this.wanted.culprit = { kind: 'player', id: -1, t: this.time };
    this.wanted.score = Math.min(99, this.wanted.score + score);
    this.wanted.quietT = 0;
    this._refreshWanted();
  }

  // v9: 현재 활성 범인 — 살아 있으면 그 대상, 없으면 null(대기·철수)
  _activeCulprit() {
    const c = this.wanted.culprit;
    if (!c) return { kind: 'player', id: -1 };
    if (c.kind === 'dino') {
      const d = this.dinos.find((x) => x.id === c.id && x.alive && x.state !== 'pen');
      return d ? { kind: 'dino', id: c.id, dino: d } : null;
    }
    if (c.kind === 'dummy') {
      const d = this.dummies.find((x) => x.id === c.id && x.alive);
      return d ? { kind: 'dummy', id: c.id, dummy: d } : null;
    }
    return { kind: 'player', id: -1 };
  }

  _refreshWanted() {
    const star = wantedStarForScore(this.wanted.score);
    if (star === this.wanted.star) return;
    const prev = this.wanted.star;
    this.wanted.star = star;
    this.events.push({ type: 'wanted', star, prev, x: this.player.x, z: this.player.z });
    if (!this.agentRemote) this._syncWantedForces();
  }

  _syncWantedForces() {
    if (this.agentRemote) return;   // v15: 게스트는 호스트 스냅샷(ag·hl)으로 출동 병력을 맞춘다
    const star = this.wanted.enabled ? this.wanted.star : 0;
    // 단계별 목표 병력을 먼저 계산 → 동시 활성 상한(WANTED.maxUnits)을 넘으면 낮은 단계(경찰)부터 줄인다
    const wantByType = {}; let total = 0;
    for (const type of UNIT_ORDER) { const n = unitCountForStar(UNIT_TYPES[type], star); wantByType[type] = n; total += n; }
    const cap = WANTED.maxUnits || 26;
    for (let i = 0; i < UNIT_ORDER.length && total > cap; i++) {
      const cut = Math.min(wantByType[UNIT_ORDER[i]], total - cap);
      wantByType[UNIT_ORDER[i]] -= cut; total -= cut;
    }
    for (const type of UNIT_ORDER) {
      const def = UNIT_TYPES[type];
      const want = wantByType[type];
      const list = this.agents.filter((a) => a.kind === type && a.alive);
      if (list.length > want) {
        list.sort((a, b) => Math.hypot(b.ai.x - this.player.x, b.ai.z - this.player.z) - Math.hypot(a.ai.x - this.player.x, a.ai.z - this.player.z));
        for (let k = 0; k < list.length - want; k++) this._removeAgent(list[k]);
      } else if (list.length < want) {
        for (let k = 0; k < want - list.length; k++) {
          const p = this._pickSpawnAroundPlayer(32 + this.rng() * 12);
          this._spawnAgent(type, def.look, p.x, p.z, { hp: def.hp });
        }
      }
    }
    let wantHeli = 0;
    for (const t of HELI_TIERS) if (star >= t.minStar) wantHeli = Math.max(wantHeli, t.count);
    while (this.helis.length > wantHeli) { const h = this.helis.pop(); this.events.push({ type: 'heliLeave', id: h.id }); }
    while (this.helis.length < wantHeli) {
      const ang = this.rng() * Math.PI * 2;
      const h = {
        id: (this._heliId = (this._heliId || 0) + 1), t: 0, a0: ang, angSpeed: 0.32 + this.rng() * 0.06,
        radius: 24 + this.rng() * 5, alt: 15 + this.rng() * 3,
        x: this.player.x + Math.cos(ang) * 24, y: 17, z: this.player.z + Math.sin(ang) * 24, yaw: 0, fireCd: 2.4, shots: 0, kind: 'heli',
      };
      this.helis.push(h);
      this.events.push({ type: 'heliCalled', id: h.id, x: h.x, z: h.z });
    }
  }

  _pickSpawnAroundPlayer(dist) {
    for (let k = 0; k < 16; k++) {
      const a = this.rng() * Math.PI * 2;
      const tx = this.player.x + Math.cos(a) * dist, tz = this.player.z + Math.sin(a) * dist;
      const res = resolveCircle(tx, tz, 0.5, this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
      if (Math.hypot(res.x - tx, res.z - tz) < 2.5) return res;
    }
    return resolveCircle(clamp(this.player.x + 10, -this.stage.halfX + 2, this.stage.halfX - 2), this.player.z, 0.5, this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
  }

  _updateWanted(dt) {
    const w = this.wanted;
    if (this.agentRemote) return;   // v15: 지명수배 점수·감쇠는 호스트 권위
    if (!w.enabled) return;
    if (w.score <= 0) return;
    w.quietT += dt;
    if (w.quietT > WANTED.decayDelay) {
      w.score = Math.max(0, w.score - WANTED.decayRate * dt);
      this._refreshWanted();
    }
    this._topUpT = (this._topUpT || 0) - dt;
    if (this._topUpT <= 0) {
      this._topUpT = 4.0;
      if (w.star > 0) this._syncWantedForces();
    }
  }

  _unitFire(a) {
    const def = a.unitDef || UNIT_TYPES[a.kind];
    const pl = this.player;
    const c = a.rd.center();
    const fx = c.x + Math.sin(a.ai.facing) * 0.45, fy = c.y + 0.22, fz = c.z + Math.cos(a.ai.facing) * 0.45;
    const dist = Math.hypot(pl.x - a.ai.x, pl.z - a.ai.z);
    const chance = clamp(def.accuracy * (1.25 - dist / (def.range * 1.8)), 0.15, 0.92);
    const hit = this.rng() < chance;
    const tx = pl.x + (hit ? 0 : (this.rng() - 0.5) * 2.4), ty = 1.15 + (hit ? 0 : (this.rng() - 0.2) * 1.2), tz = pl.z + (hit ? 0 : (this.rng() - 0.5) * 2.4);
    a.shootT = 0.22;
    this.events.push({ type: 'unitShot', id: a.id, kind: a.kind, fx, fy, fz, tx, ty, tz, hit });
    if (hit) {
      pl.hp = Math.max(5, (pl.hp ?? 100) - def.damage);
      this.events.push({ type: 'playerHurt', source: a.kind, hp: pl.hp, x: pl.x, z: pl.z });
    }
  }

  // v9: 경찰·군인이 탈출한 공룡을 향해 사격 (의심 시 공룡 우선 타깃)
  _unitFireDino(a, dn) {
    const def = a.unitDef || UNIT_TYPES[a.kind];
    const c = a.rd.center();
    const fx = c.x + Math.sin(a.ai.facing) * 0.45, fy = c.y + 0.22, fz = c.z + Math.cos(a.ai.facing) * 0.45;
    const dist = Math.hypot(dn.x - a.ai.x, dn.z - a.ai.z);
    const chance = clamp(def.accuracy * (1.25 - dist / (def.range * 1.8)), 0.15, 0.92);
    const hit = this.rng() < chance;
    const s = dn.scale || 1;
    const tx = dn.x + (hit ? (this.rng() - 0.5) * 0.6 * s : (this.rng() - 0.5) * 3.2);
    const ty = hit ? (0.6 + this.rng() * 1.2) * s : 1.2 * s + (this.rng() - 0.5) * 2.2;
    const tz = dn.z + (hit ? (this.rng() - 0.5) * 0.6 * s : (this.rng() - 0.5) * 3.2);
    a.shootT = 0.22;
    this.events.push({ type: 'unitShot', id: a.id, kind: a.kind, fx, fy, fz, tx, ty, tz, hit, dinoId: dn.id });
    if (hit) this.damageDino(dn, def.damage * 1.7 + this.rng() * 3, { source: a.kind, x: tx, y: ty, z: tz });
  }

  // v9: 범인 더미를 향해 사격
  _unitFireDummy(a, dm) {
    const def = a.unitDef || UNIT_TYPES[a.kind];
    const c = a.rd.center();
    const fx = c.x + Math.sin(a.ai.facing) * 0.45, fy = c.y + 0.22, fz = c.z + Math.cos(a.ai.facing) * 0.45;
    const tc = dm.rd.center();
    const dist = Math.hypot(dm.ai.x - a.ai.x, dm.ai.z - a.ai.z);
    const chance = clamp(def.accuracy * (1.25 - dist / (def.range * 1.8)), 0.15, 0.92);
    const hit = this.rng() < chance;
    const tx = tc.x + (hit ? 0 : (this.rng() - 0.5) * 2.4), ty = tc.y + (hit ? 0 : (this.rng() - 0.3) * 1.2), tz = tc.z + (hit ? 0 : (this.rng() - 0.5) * 2.4);
    a.shootT = 0.22;
    this.events.push({ type: 'unitShot', id: a.id, kind: a.kind, fx, fy, fz, tx, ty, tz, hit, dummyId: dm.id });
    if (hit) this.applyHit(dm, { point: { x: tx, y: ty, z: tz }, dir: { x: 0, y: 0.02, z: 1 }, damage: def.damage * 1.15, impulse: 10, up: 2, radius: 0.45, source: a.kind, fromX: a.ai.x, fromZ: a.ai.z });
  }

  _updateUnitAI(a, dt) {
    const def = a.unitDef || UNIT_TYPES[a.kind];
    const pl = this.player, ai = a.ai;
    a.fireCd = Math.max(0, a.fireCd - dt); a.shootT = Math.max(0, (a.shootT || 0) - dt);
    // ── v9: 별을 올린 범인을 추적한다 — 공룡 범인이면 공룡, 더미 범인이면 그 더미, 플레이어 범인이면 플레이어 ──
    const cul = this._activeCulprit();
    if (!cul) {
      // 범인이 제압됨 → 대기
      ai.moveAmt = 0; ai.runAmt = 0; ai.look = Math.sin(this.time * 1.5 + ai.seed) * 0.4;
      writeHumanPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 0, run: 0, look: ai.look , jolt: this._joltOf(a) });
      return;
    }
    if (cul.kind === 'dummy' && cul.dummy) {
      const td = cul.dummy;
      const dx = td.ai.x - ai.x, dz = td.ai.z - ai.z, dist = Math.hypot(dx, dz) || 1;
      ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, dt * 8));
      let moving = 0;
      if (dist > def.range * 0.8) { moving = 1; this._moveUnitToward(a, dx / dist, dz / dist, def.speed, dt); }
      else if (dist < def.range * 0.4) { moving = 0.6; this._moveUnitToward(a, -dx / dist, -dz / dist, def.speed * 0.6, dt); }
      else ai.look = Math.sin(this.time * 2 + ai.seed) * 0.4;
      if (dist <= def.range * 1.05 && a.fireCd <= 0) { a.fireCd = def.fireCd * (0.85 + this.rng() * 0.3); this._unitFireDummy(a, td); }
      if (moving > 0) ai.phase += dt * lerp(7.5, 11, moving); else ai.phase += dt * 1.6;
      ai.moveAmt = moving; ai.runAmt = moving > 0.9 ? 0.7 : 0;
      const aiming = a.shootT > 0.001;
      writeHumanPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: moving > 0 ? 1 : 0, run: moving > 0.9 ? 0.6 : 0, look: aiming ? 0 : ai.look, armR: aiming ? { swing: 1.38, spread: 0.14, bend: 0.34 } : undefined, armL: aiming ? { swing: 1.42, spread: 0.22, bend: 0.5 } : undefined , jolt: this._joltOf(a) });
      return;
    }
    const dn = cul.kind === 'dino' ? cul.dino : null;
    if (dn && dn.alive) {
      const dx = dn.x - ai.x, dz = dn.z - ai.z, dist = Math.hypot(dx, dz) || 1;
      ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, dt * 8));
      const stopR = Math.max(def.range * 0.72, 4.0 + 0.9 * dn.scale);
      let moving = 0;
      if (dist > stopR) { moving = 1; this._moveUnitToward(a, dx / dist, dz / dist, def.speed, dt); }
      else if (dist < stopR * 0.45) { moving = 0.6; this._moveUnitToward(a, -dx / dist, -dz / dist, def.speed * 0.6, dt); }
      else ai.look = Math.sin(this.time * 2 + ai.seed) * 0.4;
      if (dist <= def.range * 1.05 + dn.scale && a.fireCd <= 0) {
        a.fireCd = def.fireCd * (0.85 + this.rng() * 0.3);
        this._unitFireDino(a, dn);
      }
      if (moving > 0) ai.phase += dt * lerp(7.5, 11, moving); else ai.phase += dt * 1.6;
      ai.moveAmt = moving; ai.runAmt = moving > 0.9 ? 0.7 : 0;
      const aiming = a.shootT > 0.001;
      writeHumanPose(a.rd, { jolt: this._joltOf(a),
        x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time,
        walk: moving > 0 ? 1 : 0, run: moving > 0.9 ? 0.6 : 0, look: aiming ? 0 : ai.look,
        armR: aiming ? { swing: 1.38, spread: 0.14, bend: 0.34 } : undefined,
        armL: aiming ? { swing: 1.42, spread: 0.22, bend: 0.5 } : undefined,
      });
      return;
    }
    const dx = pl.x - ai.x, dz = pl.z - ai.z, dist = Math.hypot(dx, dz) || 1;
    ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, dt * 8));
    let moving = 0;
    if (dist > def.range * 0.92) { moving = 1; this._moveAI(a, dx / dist, dz / dist, def.speed, dt); }
    else if (dist < def.range * 0.42) { moving = 0.6; this._moveAI(a, -dx / dist, -dz / dist, def.speed * 0.6, dt); }
    else ai.look = Math.sin(this.time * 2 + ai.seed) * 0.4;
    if (dist <= def.range * 1.05 && a.fireCd <= 0) {
      a.fireCd = def.fireCd * (0.85 + this.rng() * 0.3);
      this._unitFire(a);
    }
    if (moving > 0) ai.phase += dt * lerp(7.5, 11, moving);
    else ai.phase += dt * 1.6;
    ai.moveAmt = moving; ai.runAmt = moving > 0.9 ? 0.7 : 0;
    const aiming = a.shootT > 0.001;
    writeHumanPose(a.rd, { jolt: this._joltOf(a),
      x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time,
      walk: moving > 0 ? 1 : 0, run: moving > 0.9 ? 0.6 : 0, look: aiming ? 0 : ai.look,
      armR: aiming ? { swing: 1.38, spread: 0.14, bend: 0.34 } : undefined,
      armL: aiming ? { swing: 1.42, spread: 0.22, bend: 0.5 } : undefined,
    });
  }

  // 출동 병력이 공룡 주위를 맴돌 때는 큰 공룡 몸통을 피해 장애물만 피한다
  _moveUnitToward(a, dirX, dirZ, speed, dt) {
    const ai = a.ai;
    const lim = 1.2, halfX = this.stage.halfX - lim, halfZ = this.stage.halfZ - lim;
    let mx = dirX, mz = dirZ;
    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (o.enabled === false) continue;
      const or = o.box ? Math.min(7, Math.hypot(o.hw, o.hd) * 0.8) : o.r;
      const ox = ai.x - o.x, oz = ai.z - o.z, rr = or + 1.25;
      if (Math.abs(ox) > rr || Math.abs(oz) > rr) continue;
      const d = Math.hypot(ox, oz);
      if (d < rr && d > 1e-3) { const w = (rr - d) / rr; mx += (ox / d) * w * 2.0; mz += (oz / d) * w * 2.0; }
    }
    const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const res = resolveCircle(ai.x + mx * speed * dt, ai.z + mz * speed * dt, 0.42, this.obstacles, this.stage.halfX - 0.8, this.stage.halfZ - 0.8);
    const movedX = res.x - ai.x, movedZ = res.z - ai.z;
    ai.x = res.x; ai.z = res.z;
    if (Math.hypot(movedX, movedZ) > 1e-5) ai.facing = lerpAngle(ai.facing, Math.atan2(movedX, movedZ), Math.min(1, dt * 8));
    void halfX; void halfZ;
  }

  _updateGuardAI(a, dt) {
    const ai = a.ai;
    const wps = this.layout.guardWaypoints || [];
    if (!wps.length) return;
    if (!ai.patrol) ai.patrol = { state: 'idle', waitT: 0.5 + this.rng() * 1.5, tx: ai.x, tz: ai.z };
    const p = ai.patrol;
    let moving = 0;
    if (p.state === 'walk') {
      const dx = p.tx - ai.x, dz = p.tz - ai.z, d = Math.hypot(dx, dz);
      if (d < 0.8) { p.state = 'idle'; p.waitT = 0.8 + this.rng() * 2.0; }
      else { moving = 1; this._moveAI(a, dx / d, dz / d, 1.75, dt); }
    } else {
      p.waitT -= dt;
      ai.look = Math.sin(this.time * 1.2 + ai.seed) * 0.7;
      if (p.waitT <= 0) {
        let best = null, bd = 1e9;
        for (let k = 0; k < 5; k++) {
          const w = wps[(this.rng() * wps.length) | 0];
          const d = Math.hypot(w.x - ai.x, w.z - ai.z);
          if (d > 2 && d < 26 && d < bd) { bd = d; best = w; }
        }
        if (best) { p.tx = best.x; p.tz = best.z; p.state = 'walk'; } else p.waitT = 0.5;
      }
    }
    ai.moveAmt = moving; ai.runAmt = 0;
    ai.phase += dt * (moving ? 6.2 : 1.4);
    writeHumanPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: moving, run: 0, look: moving ? 0 : ai.look , jolt: this._joltOf(a) });
  }

  _updateDoctorAI(a, dt) {
    const ai = a.ai;
    if (a.docState === 'treat') {
      const tgt = this.dummies.find((d) => d.id === a.docTargetId);
      if (!tgt || !tgt.alive) { a.docState = 'leave'; a.leaveT = 2.4; a.leaveX = ai.x + 10; a.leaveZ = ai.z; return; }
      const c = tgt.rd.center();
      const dx = c.x - ai.x, dz = c.z - ai.z;
      ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, dt * 8));
      a.treatT -= dt;
      writeKneelPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, time: this.time });
      if (a.treatT <= 0) {
        this._treatDummy(tgt);
        a.docState = 'leave'; a.leaveT = 2.6;
        a.leaveX = ai.x - Math.sin(ai.facing) * 9; a.leaveZ = ai.z - Math.cos(ai.facing) * 9;
      }
      return;
    }
    if (a.docState === 'leave') {
      a.leaveT -= dt;
      const lx = a.leaveX ?? ai.x + 10, lz = a.leaveZ ?? ai.z;
      const dx = lx - ai.x, dz = lz - ai.z, d = Math.hypot(dx, dz) || 1;
      let moving = 0;
      if (d > 0.8 && a.leaveT > 0.5) { moving = 1; this._moveAI(a, dx / d, dz / d, 3.6, dt); }
      ai.phase += dt * (moving ? 8.5 : 1.5);
      writeHumanPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: moving, run: moving ? 0.5 : 0 , jolt: this._joltOf(a) });
      if (a.leaveT <= 0) this._removeAgent(a);
      return;
    }
    // run: 다친 더미에게 달려간다
    let tgt = this.dummies.find((d) => d.id === a.docTargetId && d.alive);
    const isHurt = (d) => d.alive && (d.hp < d.maxHp * 0.85 || d.faint > 0 || d.rd.state !== 'kin' || d.burning > 0 || d.frozen || d.partState.legL === 'fractured' || d.partState.legR === 'fractured' || d.partState.armL === 'fractured' || d.partState.armR === 'fractured');
    if (!tgt || !isHurt(tgt)) {
      tgt = null; let bd = 1e9;
      for (const d of this.dummies) {
        if (!isHurt(d)) continue;
        if (d.docTreatedAt && this.time - d.docTreatedAt < 8) continue;
        const dd = Math.hypot(d.ai.x - ai.x, d.ai.z - ai.z);
        if (dd < bd) { bd = dd; tgt = d; }
      }
      if (!tgt) { a.docState = 'leave'; a.leaveT = 2.0; a.leaveX = ai.x + (this.rng() - 0.5) * 18; a.leaveZ = ai.z + (this.rng() - 0.5) * 18; return; }
      a.docTargetId = tgt.id;
    }
    const c = tgt.rd.center();
    const dx = c.x - ai.x, dz = c.z - ai.z, d = Math.hypot(dx, dz) || 1;
    if (d > 1.75) {
      this._moveAI(a, dx / d, dz / d, 4.3, dt);
      ai.moveAmt = 1; ai.runAmt = 0.8; ai.phase += dt * 10;
      writeHumanPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 1, run: 0.8 , jolt: this._joltOf(a) });
    } else {
      a.docState = 'treat'; a.treatT = 1.8; ai.facing = Math.atan2(dx, dz);
      writeKneelPose(a.rd, { x: ai.x, z: ai.z, yaw: ai.facing, time: this.time });
    }
  }

  _treatDummy(dm) {
    if (!dm || !dm.alive) return;
    dm.hp = dm.maxHp;
    dm.faint = 0; dm.burning = 0; dm.convulse = 0; dm.burnTick = 0;
    if (dm.frozen) { dm.rd.unfreezeRigid(); dm.rd.frozenShake = 0; dm.frozen = false; dm.freeze = 0; dm.frozenTime = 0; }
    if (dm.rd.state === 'rest') dm.rd.beginGetUp();
    else if (dm.rd.state === 'limbo') { dm.rd.autoGetUp = true; dm.wasRagdoll = true; }
    dm.hurtTimer = 0; dm.docTreatedAt = this.time; dm.docSeen = 0;
    const c = dm.rd.center();
    this.events.push({ type: 'revive', id: dm.id, x: c.x, z: c.z, full: false, doctor: true });
  }

  _updateAgents(dt) {
    if (this._docCd > 0) this._docCd = Math.max(0, this._docCd - dt);
    if (this.agentRemote) { this._updateAgentsPassive(dt); return; }
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const ai = a.ai, rd = a.rd;
      if (!a.alive) {
        if (a.beingEaten) continue; // v10: 공룡이 먹는 중 — 삼켜질 때까지 시체를 치우지 않는다
        a.corpseT += dt;
        if (a.corpseT > 7.5) this._removeAgent(a);
        continue;
      }
      if (a.heldByDino) continue; // v10: D-렉스에게 움켜잡혀 들린 중 — AI 정지
      if (rd.state === 'stand') { ai.x = rd.baseX; ai.z = rd.baseZ; rd.setKinematic(); }
      if (rd.state !== 'kin') continue;
      if (a.kind === 'doctor') this._updateDoctorAI(a, dt);
      else if (a.kind === 'security') this._updateGuardAI(a, dt);
      else if (a.unitDef) this._updateUnitAI(a, dt);
    }
  }

  _updateHelis(dt) {
    if (!this.helis.length) return;
    if (this.agentRemote) {
      // v15: 게스트 — 호스트 스냅샷의 헬기 위치·고도를 보간 (AI·사격 없음)
      for (const h of this.helis) {
        h.t = (h.t || 0) + dt;
        if (h._netX === undefined) continue;
        const k = Math.min(1, dt * 8);
        h.x += (h._netX - h.x) * k; h.y += (h._netY - h.y) * k; h.z += (h._netZ - h.z) * k;
        h.yaw = lerpAngle(h.yaw || 0, h._netYaw || 0, k);
      }
      return;
    }
    const pl = this.player;
    for (const h of this.helis) {
      h.t += dt;
      // v9: 탈출한 공룡이 있으면 헬기가 공룡 주위를 돌며 기총·미사일을 퍼붓는다
      const dn = this._escapedDinoNearForHeli(pl, 100);
      const cx = dn ? dn.x : pl.x, cz = dn ? dn.z : pl.z;
      const ang = h.a0 + h.t * h.angSpeed;
      h.x = clamp(cx + Math.cos(ang) * h.radius, -this.stage.halfX + 4, this.stage.halfX - 4);
      h.z = clamp(cz + Math.sin(ang) * h.radius, -this.stage.halfZ + 4, this.stage.halfZ - 4);
      h.y = h.alt + Math.sin(h.t * 1.4) * 0.9;
      h.yaw = Math.atan2(-Math.sin(ang), Math.cos(ang));
      h.fireCd -= dt;
      if (h.t > 2.5 && h.fireCd <= 0) {
        h.fireCd = 1.1 + this.rng() * 0.5;
        h.shots = (h.shots || 0) + 1;
        if (dn) {
          const hit = this.rng() < 0.55;
          const tx = dn.x + (hit ? 0 : (this.rng() - 0.5) * 3.8), tz = dn.z + (hit ? 0 : (this.rng() - 0.5) * 3.8);
          this.events.push({ type: 'heliShot', id: h.id, fx: h.x, fy: h.y - 1.2, fz: h.z, tx, ty: 0.6 * dn.scale, tz, hit, missile: h.shots % 3 === 0, dinoId: dn.id });
          if (hit) this.damageDino(dn, h.shots % 3 === 0 ? 30 : 13, { source: 'heli', x: tx, y: 1.2 * dn.scale, z: tz });
          continue;
        }
        const hit = this.rng() < 0.42;
        const tx = pl.x + (hit ? 0 : (this.rng() - 0.5) * 3.6), tz = pl.z + (hit ? 0 : (this.rng() - 0.5) * 3.6);
        this.events.push({ type: 'heliShot', id: h.id, fx: h.x, fy: h.y - 1.2, fz: h.z, tx, ty: 0.5, tz, hit, missile: h.shots % 3 === 0 });
        if (hit) {
          pl.hp = Math.max(5, (pl.hp ?? 100) - 6);
          this.events.push({ type: 'playerHurt', source: 'heli', hp: pl.hp, x: pl.x, z: pl.z });
        }
      }
    }
  }

  _escapedDinoNearForHeli(pl, maxDist) {
    let best = null, bd = maxDist;
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen' || dn.state === 'escape') continue;
      const dd = Math.hypot(dn.x - pl.x, dn.z - pl.z);
      if (dd < bd) { bd = dd; best = dn; }
    }
    return best;
  }

  _updateGuardQueue(dt) {
    if (this.agentRemote) { this._guardQueue.length = 0; return; }   // v15: 보안요원 재배치는 호스트 권위
    for (let i = this._guardQueue.length - 1; i >= 0; i--) {
      const q = this._guardQueue[i];
      q.t -= dt;
      if (q.t > 0) continue;
      const gs = this.layout.guardSpawns || [];
      if (!gs.length) { this._guardQueue.splice(i, 1); continue; }
      let guards = 0;
      for (const a of this.agents) if (a.kind === 'security' && a.alive) guards++;
      if (guards >= gs.length) continue;
      const p = gs[q.slot % gs.length];
      this._guardQueue.splice(i, 1);
      this._spawnAgent('security', 'security', p.x, p.z, { homeIdx: q.slot });
    }
  }

  // ══════════════════════ v6: 쥬라기 공원 — 게이트 · 열쇠 · 공룡 ══════════════════════
  openGate(penIdx) {
    const g = this.gates[penIdx];
    if (!g) return { ok: false, reason: 'none' };
    if (g.open) return { ok: false, reason: 'open' };
    if (g.locked) {
      if (this.keys < 1) return { ok: false, reason: 'needKey', keys: this.keys };
      this.keys -= 1;
      g.locked = false;
      this.events.push({ type: 'keyUsed', penIdx, keys: this.keys, x: g.x, z: g.z });
    }
    g.open = true;
    if (g.obstacle) g.obstacle.enabled = false;
    this.events.push({ type: 'gateOpen', penIdx, x: g.x, z: g.z, outX: g.outX, outZ: g.outZ });
    let freed = 0;
    for (const dn of this.dinos) {
      if (dn.penIdx === penIdx && dn.state === 'pen') {
        dn.state = 'escape'; dn.gateStep = 0; dn.anim = 'run'; dn.roarT = 1.0; freed++;
      }
    }
    if (freed) {
      this.events.push({ type: 'dinoRoar', penIdx, count: freed, x: g.x, z: g.z });
      // v9: 공룡 탈출 → 경찰·군인 출동 (지명수배 ★1 이상)
      if (this.wanted.enabled) { const _f = this.dinos.find((x) => x.penIdx === penIdx && x.state !== 'pen' && x.alive); this._addWanted(DINO_WANTED.escapeScore, { kind: 'dino', id: _f ? _f.id : -1 }); }
    }
    return { ok: true, penIdx, freed };
  }

  closeGate(penIdx) {
    const g = this.gates[penIdx];
    if (!g || !g.open) return { ok: false };
    g.open = false;
    if (g.obstacle) g.obstacle.enabled = true;
    this.events.push({ type: 'gateClose', penIdx, x: g.x, z: g.z });
    return { ok: true };
  }

  _dropKey(x, z) {
    const res = resolveCircle(x, z, 0.35, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
    const k = { id: this._keyId++, x: res.x, z: res.z, t: 0 };
    this.keyDrops.push(k);
    this.events.push({ type: 'keyDrop', id: k.id, x: k.x, z: k.z });
  }

  _updateKeys(dt) {
    for (let i = this.keyDrops.length - 1; i >= 0; i--) {
      const k = this.keyDrops[i];
      k.t += dt;
      if (Math.hypot(this.player.x - k.x, this.player.z - k.z) < 1.7) {
        this.keys += 1;
        this.keyDrops.splice(i, 1);
        this.events.push({ type: 'keyPickup', x: k.x, z: k.z, keys: this.keys });
        continue;
      }
      if (k.t > 90) this.keyDrops.splice(i, 1);
    }
  }

  _moveDino(dn, tx, tz, speed, dt) {
    const dx = tx - dn.x, dz = tz - dn.z, d = Math.hypot(dx, dz);
    if (d < 0.03) return 0;
    const ux = dx / d, uz = dz / d;
    dn.yaw = lerpAngle(dn.yaw, Math.atan2(ux, uz), Math.min(1, dt * 6));
    const r = Math.max(0.5, 0.85 * dn.scale);
    const res = resolveCircle(dn.x + ux * speed * dt, dn.z + uz * speed * dt, r, this.obstacles, this.stage.halfX - 1.5, this.stage.halfZ - 1.5);
    const moved = Math.hypot(res.x - dn.x, res.z - dn.z);
    dn.x = res.x; dn.z = res.z;
    return moved;
  }

  // ── v10: 거인 전투 AI — 도망 금지 · 다가가서 싸움 · 잡고 던지기 스킬(쿨타임 6초) ──────
  _updateGiantAI(dm, dt) {
    const ai = dm.ai, pl = this.player, sc = dm.scale || 4;
    // v11: 몸집 비례 배율 — 이동 속도(×4 → 0.99, ×20 → 2.75) · 던지기 위력(×4 → 1, ×20 → 1.96) · 탐지 반경(×4 → 1, ×20 → 5)
    const spdK = 0.55 + 0.11 * sc;
    const gk = 1 + (sc - 4) * 0.045;
    const rangeK = sc / 4;
    const fx = Math.sin(ai.facing), fz = Math.cos(ai.facing);
    if (dm.giantCd > 0) dm.giantCd = Math.max(0, dm.giantCd - dt);
    if (dm.attackCd > 0) dm.attackCd = Math.max(0, dm.attackCd - dt);
    if (dm.giantT > 0) dm.giantT -= dt;
    // ① 잡고 던지기 진행 중 — 머리 위로 들어 올렸다가 멀리 내던진다
    if (dm.giantGrabId >= 0) {
      const prey = this._dinoPreyById(dm.giantGrabId);
      if (!prey || !prey.alive) { dm.giantGrabId = -1; dm.giantPhase = ''; }
      else {
        const dur = 0.95;
        const k = clamp(1 - Math.max(0, dm.giantT) / dur, 0, 1);
        const lift = Math.sin(k * Math.PI * 0.5);
        const wob = Math.sin(this.time * 15) * 0.16 * sc;
        const hx = ai.x + Math.sin(ai.facing) * (0.42 * sc) + Math.cos(ai.facing) * wob * 0.4, hz = ai.z + Math.cos(ai.facing) * (0.42 * sc) - Math.sin(ai.facing) * wob * 0.4;
        const hy = (2.0 + 0.55 * lift) * sc * 0.86;
        prey.ai.x = hx; prey.ai.z = hz;
        writeFlailPose(prey.rd, { x: hx, y: hy, z: hz, yaw: ai.facing + Math.PI + Math.sin(this.time * 9) * 0.5, time: this.time, flail: 1, shrink: 1, headUp: 0 });
        ai.moveAmt = 0; ai.runAmt = 0;
        writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 0, run: 0, armL: { swing: 2.0, spread: 0.3, bend: 0.3 }, armR: { swing: 2.0, spread: 0.3, bend: 0.3 } });
        scaleKinPose(dm.rd, ai.x, ai.z, sc);
        if (dm.giantT <= 0) {
          // 던지기! 초강력 넉백 + 묵직한 피해
          prey.heldByDino = 0;
          if (prey.rd.state === 'kin' || prey.rd.state === 'stand' || prey.rd.state === 'rest') prey.rd.wake();
          prey.wasRagdoll = true; prey.rd.autoGetUp = false;
          prey.ai.state = 'idle'; prey.ai.moveAmt = 0; prey.ai.runAmt = 0;
          const c = prey.rd.center();
          const f2x = Math.sin(ai.facing), f2z = Math.cos(ai.facing);
          prey.rd.addVelocity(f2x * 24 * gk, 11 * Math.sqrt(gk), f2z * 24 * gk);
          prey.rd.impulseAt({ x: c.x, y: c.y, z: c.z }, f2x * 86 * gk, 30 * gk, f2z * 86 * gk, 1.6, true);
          this._damageDirect(prey, 42, 'body', { source: 'giantSkill' });
          prey.fleeAfterGetup = true; prey.threatX = ai.x; prey.threatZ = ai.z;
          dm.giantPhase = ''; dm.giantT = 0; dm.giantGrabId = -1;
          this.events.push({ type: 'giantSkill', phase: 'throw', id: dm.id, preyId: prey.id, x: ai.x, z: ai.z, yaw: ai.facing, scale: sc });
        }
        return;
      }
    }
    // ② 근접 휘두르기 모션 중
    if (dm.giantPhase === 'swing') {
      const k = clamp(1 - Math.max(0, dm.giantT) / 0.55, 0, 1);
      writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 0, run: 0, armR: { swing: 1.9 - Math.min(1, k / 0.6) * 2.7, spread: 0.2, bend: 0.2 }, armL: { swing: -0.4, spread: 0.35, bend: 0.4 } });
      scaleKinPose(dm.rd, ai.x, ai.z, sc);
      if (dm.giantT <= 0) { dm.giantPhase = ''; this._giantStrike(dm); }
      return;
    }
    // ③ 적대 대상 선택 — 때린 상대 → 탈출 공룡 → 경찰·군인·보안요원 → 다른 더미 → 플레이어
    const px = ai.x, pz = ai.z;
    const cand = [];
    if (dm.giantAttacker && dm.giantAttacker.t > this.time - 5) {
      const a = dm.giantAttacker;
      if (a.kind === 'player') cand.push({ kind: 'player', id: -1, x: pl.x, z: pl.z, d: Math.hypot(pl.x - px, pl.z - pz), pri: 0 });
      else if (a.kind === 'dino') { const dn = this.dinos.find((q) => q.id === a.id && q.alive && q.state !== 'pen'); if (dn) cand.push({ kind: 'dino', id: dn.id, dn, x: dn.x, z: dn.z, d: Math.hypot(dn.x - px, dn.z - pz), pri: 0 }); }
      else { const o = this._dinoPreyById(a.id); if (o && o.alive && !o.heldByDino) cand.push({ kind: o.kind === 'civilian' ? 'dummy' : 'agent', id: o.id, o, x: o.ai.x, z: o.ai.z, d: Math.hypot(o.ai.x - px, o.ai.z - pz), pri: 0 }); }
    }
    for (const dn of this.dinos) { if (dn.alive && dn.state !== 'pen' && dn.state !== 'escape') { const d = Math.hypot(dn.x - px, dn.z - pz); if (d < 50 * rangeK) cand.push({ kind: 'dino', id: dn.id, dn, x: dn.x, z: dn.z, d, pri: 1 }); } }
    for (const a of this.agents) { if (a.alive && (a.unitDef || a.kind === 'security') && a !== dm && !a.heldByDino) { const d = Math.hypot(a.ai.x - px, a.ai.z - pz); if (d < 42 * rangeK) cand.push({ kind: 'agent', id: a.id, o: a, x: a.ai.x, z: a.ai.z, d, pri: 2 }); } }
    for (const o of this.dummies) { if (o === dm || !o.alive || o.isGiant || o.beingEaten || o.heldByDino) continue; const d = Math.hypot(o.ai.x - px, o.ai.z - pz); if (d < 26 * rangeK) cand.push({ kind: 'dummy', id: o.id, o, x: o.ai.x, z: o.ai.z, d, pri: 3 }); }
    { const d = Math.hypot(pl.x - px, pl.z - pz); if (d < 40 * rangeK) cand.push({ kind: 'player', id: -1, x: pl.x, z: pl.z, d, pri: 4 }); }
    let tgt = null;
    for (const c of cand) { const score = c.d + c.pri * 6; if (!tgt || score < tgt.score) tgt = { ...c, score }; }
    if (!tgt) {
      // 대상이 없으면 근처를 당당히 배회
      if (Math.hypot(ai.tx - ai.x, ai.tz - ai.z) < 1.5 * sc / 4) { const ang = this.rng() * Math.PI * 2; const res = resolveCircle(pl.x + Math.cos(ang) * 2.5 * sc, pl.z + Math.sin(ang) * 2.5 * sc, 0.3 * sc, this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2); ai.tx = res.x; ai.tz = res.z; }
      const wx = ai.tx - ai.x, wz = ai.tz - ai.z, wd = Math.hypot(wx, wz) || 1;
      this._moveAI(dm, wx / wd, wz / wd, 1.8 * spdK, dt);
      ai.moveAmt = 1; ai.runAmt = 0; ai.phase += dt * 5;
      writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 1, run: 0 });
      scaleKinPose(dm.rd, ai.x, ai.z, sc);
      return;
    }
    dm.giantTargetKind = tgt.kind; dm.giantTargetId = tgt.id;
    const dx = tgt.x - px, dz = tgt.z - pz, d = Math.hypot(dx, dz) || 1;
    ai.facing = lerpAngle(ai.facing, Math.atan2(dx, dz), Math.min(1, dt * 6));
    const reach = 1.1 * sc * 0.85 + 0.9; // 스케일 비례 — ×4 약 4.6m · ×20 약 19.6m
    if (d > reach) {
      this._moveAI(dm, dx / d, dz / d, 2.5 * spdK, dt);
      ai.moveAmt = 1; ai.runAmt = 0.35; ai.phase += dt * 6.5;
      writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 1, run: 0.35 });
      scaleKinPose(dm.rd, ai.x, ai.z, sc);
      return;
    }
    ai.moveAmt = 0; ai.runAmt = 0;
    // 사거리 안 — 더미·경찰·보안요원은 잡고 던지기(쿨타임), 그 외에는 근접 휘두르기
    const grabbable = tgt.kind === 'dummy' || tgt.kind === 'agent';
    if (grabbable && dm.giantCd <= 0) {
      const prey = tgt.o || this._dinoPreyById(tgt.id);
      if (prey && prey.alive) {
        dm.giantGrabId = prey.id; prey.heldByDino = dm.id; prey.rd.setKinematic(); prey.ai.state = 'idle'; prey.ai.moveAmt = 0; prey.ai.runAmt = 0; prey.ai.fleeT = 0;
        dm.giantT = 0.95; dm.giantCd = 6.0 * (0.9 + this.rng() * 0.2); dm.giantPhase = 'grab';
        this.events.push({ type: 'giantSkill', phase: 'grab', id: dm.id, preyId: prey.id, x: ai.x, z: ai.z, yaw: ai.facing, scale: sc });
        writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 0, run: 0, armL: { swing: 1.6, spread: 0.3, bend: 0.3 }, armR: { swing: 1.6, spread: 0.3, bend: 0.3 } });
        scaleKinPose(dm.rd, ai.x, ai.z, sc);
        return;
      }
    }
    if (dm.attackCd <= 0) { dm.giantPhase = 'swing'; dm.giantT = 0.55; dm.attackCd = 99; }
    writeHumanPose(dm.rd, { x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time, walk: 0, run: 0 });
    scaleKinPose(dm.rd, ai.x, ai.z, sc);
  }

  // 거인 근접 휘두르기 — 전방 부채꼴의 모든 사람을 강하게 날린다
  _giantStrike(dm) {
    const sc = dm.scale || 4, fx = Math.sin(dm.ai.facing), fz = Math.cos(dm.ai.facing);
    const swk = 1 + (sc - 4) * 0.08; // v11: 몸집 비례 위력 (×4 → 1 · ×20 → 2.28)
    const range = 1.1 * sc * 0.85 + 1.3, cosArc = Math.cos(1.05);
    let hits = 0;
    for (const d of this.allHumans()) {
      if (d === dm || !d.alive || d.beingEaten || d.heldByDino || d.isGiant) continue;
      const c = d.rd.center();
      const dx = c.x - dm.ai.x, dz = c.z - dm.ai.z, dist = Math.hypot(dx, dz);
      if (dist > range) continue;
      if (dist > 0.1 && (dx * fx + dz * fz) / dist < cosArc) continue;
      const nx = dist > 0.1 ? dx / dist : fx, nz = dist > 0.1 ? dz / dist : fz;
      this.applyHit(d, { point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: 0.35, z: nz }, damage: 24 + this.rng() * 6, impulse: 34 * swk, up: 11 * Math.sqrt(swk), radius: 0.8, source: 'giantSwing', fromX: dm.ai.x, fromZ: dm.ai.z, alertRadius: 10 * swk, alwaysTopple: true, noCrit: true });
      hits++;
    }
    // 공룡도 거인의 휘두르기에 맞아 뒤로 밀린다
    for (const dn of this.dinos) {
      if (!dn.alive || dn.state === 'pen' || dn.state === 'escape') continue;
      const near = this._dinoNearest(dn, dm.ai.x, dm.ai.z);
      const dx = near.x - dm.ai.x, dz = near.z - dm.ai.z, dist = near.d;
      if (dist > range + 2.0 * (dn.scale || 1)) continue;
      if (dist > range * 0.7 && (dx * fx + dz * fz) / Math.max(dist, 0.01) < Math.cos(1.45)) continue;
      const nx = dist > 0.1 ? dx / dist : fx, nz = dist > 0.1 ? dz / dist : fz;
      this.damageDino(dn, 30 + this.rng() * 8, { source: 'giantSwing', x: near.x, y: 1.4 * (dn.scale || 1), z: near.z });
      const nr = resolveCircle(dn.x + nx * 2.4 * swk, dn.z + nz * 2.4 * swk, 0.8 * (dn.scale || 1), this.obstacles, this.stage.halfX - 2, this.stage.halfZ - 2);
      dn.x = nr.x; dn.z = nr.z;
      hits++;
    }
    const pl = this.player; const pdx = pl.x - dm.ai.x, pdz = pl.z - dm.ai.z, pd = Math.hypot(pdx, pdz);
    if (pd < range && (pd < 0.1 || ((pdx * fx + pdz * fz) / pd) >= cosArc)) {
      const nx = pd > 0.1 ? pdx / pd : fx, nz = pd > 0.1 ? pdz / pd : fz;
      pl.vx += nx * 8.5 * swk; pl.vz += nz * 8.5 * swk; pl.vy = Math.max(pl.vy, 4.5 * Math.sqrt(swk)); pl.onGround = false;
      pl.hp = Math.max(5, (pl.hp ?? 100) - 8);
      this.events.push({ type: 'playerHurt', source: 'giantSwing', hp: pl.hp, x: pl.x, z: pl.z });
      hits++;
    }
    dm.attackCd = 1.35;
    this.events.push({ type: 'giantSkill', phase: 'hit', id: dm.id, x: dm.ai.x, z: dm.ai.z, yaw: dm.ai.facing, scale: sc, hits, range });
    return hits;
  }

  // ── v10: 공룡 고유 스킬 ──────────────────────────────────────
  _dinoSkillPick(dn, sk) {
    const sc = dn.scale, fx = Math.sin(dn.yaw), fz = Math.cos(dn.yaw);
    const range = sk.range + sk.rangePerScale * sc;
    let best = null, bd = range + 0.8;
    for (const d of this._dinoPreyCandidates()) {
      if (!this._isDinoPrey(d)) continue;
      const c = d.rd.center();
      const dx = c.x - dn.x, dz = c.z - dn.z, dist = Math.hypot(dx, dz);
      if (dist > bd) continue;
      const dot = dist > 0.05 ? (dx * fx + dz * fz) / dist : 1;
      if (dot < Math.cos(sk.halfArc)) continue;
      bd = dist; best = d;
    }
    return best;
  }
  // 광역(aoe: 티라노 꼬리 치기) 또는 전방 부채꼴(cone) — 범위 안 모든 더미·경찰·보안요원을 초강력 넉백으로 날린다
  _dinoSkillStrike(dn, sk) {
    const sc = dn.scale, fx = Math.sin(dn.yaw), fz = Math.cos(dn.yaw);
    const range = sk.range + sk.rangePerScale * sc;
    const cosArc = Math.cos(sk.halfArc);
    let hits = 0;
    for (const d of this._dinoPreyCandidates()) {
      if (!this._isDinoPrey(d)) continue;
      const c = d.rd.center();
      const dx = c.x - dn.x, dz = c.z - dn.z, dist = Math.hypot(dx, dz);
      if (dist > range + 0.6) continue;
      let nx, nz;
      if (sk.kind === 'aoe') {
        if (dist > 0.08) { nx = dx / dist; nz = dz / dist; } else { nx = fx; nz = fz; }
      } else {
        const dot = dist > 0.08 ? (dx * fx + dz * fz) / dist : 1;
        if (dot < cosArc) continue;
        nx = dist > 0.08 ? dx / dist : fx; nz = dist > 0.08 ? dz / dist : fz;
      }
      this.applyHit(d, {
        point: { x: c.x, y: c.y, z: c.z }, dir: { x: nx, y: 0.4, z: nz },
        damage: sk.damage * (0.92 + this.rng() * 0.16), impulse: sk.impulse * (0.9 + 0.2 * this.rng()), up: sk.up,
        radius: 0.85, source: 'dinoSkill', fromX: dn.x, fromZ: dn.z, alertRadius: 12, alwaysTopple: true, noCrit: true,
      });
      hits++;
      this._addWanted(DINO_WANTED.attackScore * 2, { kind: 'dino', id: dn.id });
    }
    // 플레이어도 범위 안이면 크게 날아간다
    const pl = this.player;
    const pdx = pl.x - dn.x, pdz = pl.z - dn.z, pd = Math.hypot(pdx, pdz);
    if (pd < range + 0.4 && (sk.kind === 'aoe' || pd < 0.08 || ((pdx * fx + pdz * fz) / pd) >= cosArc)) {
      const nx = pd > 0.08 ? pdx / pd : fx, nz = pd > 0.08 ? pdz / pd : fz;
      const push = Math.min(18, sk.impulse * 0.26);
      pl.vx += nx * push; pl.vz += nz * push; pl.vy = Math.max(pl.vy, 6.5); pl.onGround = false;
      pl.hp = Math.max(5, (pl.hp ?? 100) - Math.round(sk.damage * 0.3));
      this.events.push({ type: 'playerHurt', source: 'dinoSkill', hp: pl.hp, x: pl.x, z: pl.z });
      hits++;
    }
    dn.skillHits = (dn.skillHits || 0) + hits;
    this.events.push({ type: 'dinoSkill', phase: 'hit', id: dn.id, speciesId: dn.speciesId, skill: sk.id, name: sk.name, x: dn.x, z: dn.z, yaw: dn.yaw, scale: sc, hits, range, sound: sk.sound });
    return hits;
  }
  // D-렉스 잡고 던지기 — 움켜잡아 들어 올린 뒤 멀리 내던진다 (플레이어 강던지기보다 더 세게)
  _dinoSkillThrow(dn, prey, sk) {
    const sc = dn.scale, fx = Math.sin(dn.yaw), fz = Math.cos(dn.yaw);
    prey.heldByDino = 0;
    if (prey.rd.state === 'kin' || prey.rd.state === 'stand' || prey.rd.state === 'rest') prey.rd.wake();
    prey.wasRagdoll = true; prey.rd.autoGetUp = false;
    prey.ai.state = 'idle'; prey.ai.moveAmt = 0; prey.ai.runAmt = 0;
    const c = prey.rd.center();
    const speed = (sk.throwSpeed ?? 22) * (0.9 + 0.2 * this.rng());
    prey.rd.addVelocity(fx * speed, 10 + 4 * sc, fz * speed);
    prey.rd.impulseAt({ x: c.x, y: c.y, z: c.z }, fx * sk.impulse * 1.25, sk.up * 1.2, fz * sk.impulse * 1.25, 1.3, true);
    this._damageDirect(prey, sk.damage, 'body', { source: 'dinoSkill' });
    prey.fleeAfterGetup = true; prey.threatX = dn.x; prey.threatZ = dn.z;
    this._addWanted(DINO_WANTED.attackScore * 2, { kind: 'dino', id: dn.id });
    dn.skillHits = (dn.skillHits || 0) + 1;
    this.events.push({ type: 'dinoSkill', phase: 'throw', id: dn.id, speciesId: dn.speciesId, skill: sk.id, name: sk.name, x: dn.x, z: dn.z, yaw: dn.yaw, scale: sc, preyId: prey.id, hits: 1, sound: sk.sound });
    return 1;
  }

  // ══════════════════════ v15: 멀티플레이 — 게스트 측 호스트 스냅샷 반영 (NPC 경찰·군인·헬기·지명수배 · 언더테일 캐릭터) ══════════════════════
  // 호스트 지명수배 [score, star, enabled, culpritKindIdx, culpritId] → 게스트 wanted (HUD·범인 맞춤). 별이 바뀌면 wanted 이벤트.
  syncWantedFromHost(wn, kinds) {
    if (!Array.isArray(wn)) return { changed: false, star: this.wanted ? this.wanted.star : 0 };
    const w = this.wanted; if (!w) return { changed: false, star: 0 };
    const K = kinds || WANTED_CULPRIT_KINDS;
    const score = +wn[0] || 0, star = Math.max(0, Math.min(10, wn[1] | 0)), en = !!wn[2];
    const ck = K[wn[3] | 0] || 'player', cid = wn[4] ?? -1;
    const prevStar = w.star | 0;
    w.enabled = en; w.score = score;
    if (w.culprit) { w.culprit.kind = ck; w.culprit.id = cid; w.culprit.t = this.time; } else w.culprit = { kind: ck, id: cid, t: this.time };
    if (prevStar !== star) {
      w.star = star;
      this.events.push({ type: 'wanted', star, prev: prevStar, x: this.player.x, z: this.player.z, remote: true });
      return { changed: true, star, prevStar };
    }
    return { changed: false, star };
  }
  // 호스트 헬기 목록 [id, x, y, z, yaw] → 게스트 helis 생성/보간/제거
  syncHelisFromHost(list) {
    if (!Array.isArray(list)) return 0;
    const seen = new Set();
    let changed = 0;
    for (const it of list) {
      if (!Array.isArray(it)) continue;
      const id = it[0] | 0, x = +it[1], y = +it[2], z = +it[3], yaw = +it[4];
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      seen.add(id);
      let h = this.helis.find((q) => q.id === id);
      if (!h) {
        h = { id, t: 0.001, a0: 0, angSpeed: 0, radius: 24, alt: y, x, y, z, yaw, fireCd: 99, shots: 0, kind: 'heli', _net: true, _netX: x, _netY: y, _netZ: z, _netYaw: yaw };
        this.helis.push(h);
        this.events.push({ type: 'heliCalled', id, x, z, remote: true });
        changed++;
      }
      h._netX = x; h._netY = y; h._netZ = z; h._netYaw = yaw;
    }
    for (let i = this.helis.length - 1; i >= 0; i--) {
      const h = this.helis[i];
      if (!seen.has(h.id)) { this.helis.splice(i, 1); this.events.push({ type: 'heliLeave', id: h.id }); changed++; }
    }
    return changed;
  }
  // 게스트에 호스트와 같은 모습의 NPC 를 만든다 (보안요원·의사·경찰·SWAT·군인·특수부대·특수미군부대)
  _makeRemoteAgent(id, kind, x, z, yaw, hp) {
    const lookId = UNIT_TYPES[kind] ? UNIT_TYPES[kind].look : kind;
    const look = SKIN_LOOKS[lookId] || SKIN_LOOKS.police;
    const maxHp = (UNIT_TYPES[kind] ? UNIT_TYPES[kind].hp : look.hp) ?? 100;
    const dm = this._freshDummy(x, z, { skin: look, hp: Number.isFinite(hp) ? hp : maxHp, kind, grace: 0.6 });
    dm.id = id; dm.maxHp = maxHp; dm._netAgent = true;
    if (UNIT_TYPES[kind]) dm.unitDef = UNIT_TYPES[kind];
    if (kind === 'security') dm.patrolIdx = 0;
    dm.ai.state = 'idle'; dm.ai.waitT = 999; dm.ai.facing = yaw || 0; dm.ai.x = x; dm.ai.z = z;
    dm.rd.reset(x, z, yaw || 0, false); dm.rd.setKinematic();
    writeHumanPose(dm.rd, { x, z, yaw: yaw || 0, phase: dm.ai.phase, time: this.time });
    this._nextId = Math.max(this._nextId || 1, id + 1);
    this.agents.push(dm);
    this.events.push({ type: 'spawn', id: dm.id, x, z, skinId: dm.skinId, drop: false, agent: kind, remote: true });
    return dm;
  }
  // 호스트 스냅샷의 NPC 목록 [id, kindIdx, x, z, yaw, hp, alive, flags] 을 게스트 agents 에 반영.
  //   flags: bit0 조준(사격) · bit1 치료(무릎) · bit2 걷기 · bit3 달리기 · bit4 래그돌(호스트 kin 아님)
  syncAgentsFromHost(list, kinds) {
    if (!Array.isArray(list)) return 0;
    const K = kinds || AGENT_NET_KINDS;
    const seen = new Set();
    const now = this.time;
    let changed = 0;
    for (const it of list) {
      if (!Array.isArray(it)) continue;
      const id = it[0] | 0, kind = K[it[1] | 0] || 'police';
      const x = +it[2], z = +it[3], yaw = +it[4], hp = +it[5], alive = !!it[6], fl = it[7] | 0;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      seen.add(id);
      let a = this.agents.find((q) => q.id === id && q.kind === kind);
      if (!a) {
        a = this._makeRemoteAgent(id, kind, x, z, yaw, hp);
        changed++;
      }
      a._netAgent = true;
      a._netX = x; a._netZ = z; a._netYaw = yaw; a._netAt = now;
      a._netAim = !!(fl & 1); a._netTreat = !!(fl & 2); a._netWalk = !!(fl & 4); a._netRun = !!(fl & 8);
      const hostRag = !!(fl & 16);
      if (alive) {
        if (!a.alive) {
          // 게스트가 먼저 KO 로 봤지만 호스트는 생존 → 조용히 부활(다시 키네마틱)
          a.alive = true; a.hp = Number.isFinite(hp) ? hp : a.maxHp; a.rd.autoGetUp = true;
          a.ai.x = x; a.ai.z = z; a.ai.facing = yaw; a.rd.reset(x, z, yaw, false); a.rd.setKinematic();
          writeHumanPose(a.rd, { x, z, yaw, phase: a.ai.phase, time: now });
          this.events.push({ type: 'revive', id: a.id, x, z, full: false, remote: true });
          changed++;
        } else if (Number.isFinite(hp) && Math.abs(hp - a.hp) > 4) {
          a.hp = clamp(hp, 0, a.maxHp);
        }
        if (a.alive) {
          if (a.rd.state !== 'kin') {
            // 호스트가 다시 서면(kin) 그 자리에서 키네마틱 복귀, 아직 래그돌이면 로컬 물리 계속
            if (!hostRag) {
              a.ai.x = x; a.ai.z = z; a.ai.facing = yaw; a.rd.reset(x, z, yaw, false); a.rd.setKinematic();
              writeHumanPose(a.rd, { x, z, yaw, phase: a.ai.phase, time: now });
              changed++;
            }
          } else {
            if (Math.hypot(a.ai.x - x, a.ai.z - z) > 12) { a.ai.x = x; a.ai.z = z; a.ai.facing = yaw; changed++; }
            if (hostRag) { a.rd.wake(); a.wasRagdoll = true; }   // 호스트가 넉다운 → 게스트도 넘어짐
          }
        }
      } else {
        a.rd.autoGetUp = false;
        if (a.alive) {
          // 호스트에서 KO → 게스트도 쓰러짐 (보상·지명수배 중복 없음)
          a.alive = false; a.hp = 0; a.koTimer = 0; a.corpseT = 0; a.ai.moveAmt = 0; a.ai.runAmt = 0;
          if (a.rd.state === 'kin') { a.rd.wake(); a.rd.addVelocity((this.rng() - 0.5) * 1.4, 1.0, (this.rng() - 0.5) * 1.4); }
          const c = a.rd.center();
          this.events.push({ type: 'ko', id: a.id, skinId: a.skinId, x: c.x, y: 0.8, z: c.z, reward: 0, source: 'sync', kind });
          changed++;
        }
      }
    }
    // 호스트 목록에 없는 NPC(로컬 보안요원 · 철수한 병력 · 제거된 의사 · 시체)는 정리
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (!seen.has(a.id)) {
        this.agents.splice(i, 1);
        this.events.push({ type: 'remove', id: a.id, x: a.ai.x, z: a.ai.z, agent: a.kind });
        changed++;
      }
    }
    return changed;
  }
  _updateAgentsPassive(dt) {
    for (const a of this.agents) {
      const ai = a.ai, rd = a.rd;
      if (a.hitFlash > 0) a.hitFlash = Math.max(0, a.hitFlash - dt * 2.6);
      if (a.shootT > 0) a.shootT = Math.max(0, a.shootT - dt);
      if (a._netX === undefined) continue;
      if (!a.alive) continue;
      if (rd.state !== 'kin') continue;   // 래그돌은 로컬 물리(step)가 굴리고, 호스트가 서면 스냅샷이 키네마틱으로 되돌린다
      const k = Math.min(1, dt * 14);
      ai.x += (a._netX - ai.x) * k; ai.z += (a._netZ - ai.z) * k;
      ai.facing = lerpAngle(ai.facing, a._netYaw || 0, k);
      const walking = !!a._netWalk, running = !!a._netRun, aiming = !!a._netAim, treating = !!a._netTreat;
      ai.moveAmt = (walking || running) ? 1 : 0; ai.runAmt = running ? 0.85 : walking ? 0.25 : 0;
      ai.phase += dt * (running ? 10.5 : walking ? 6.4 : 1.4);
      if (treating) {
        writeKneelPose(rd, { x: ai.x, z: ai.z, yaw: ai.facing, time: this.time });
      } else {
        ai.look = aiming ? 0 : Math.sin(this.time * 1.4 + ai.seed) * 0.4;
        writeHumanPose(rd, {
          x: ai.x, z: ai.z, yaw: ai.facing, phase: ai.phase, time: this.time,
          walk: ai.moveAmt, run: ai.runAmt, look: ai.look,
          armR: aiming ? { swing: 1.38, spread: 0.14, bend: 0.34 } : undefined,
          armL: aiming ? { swing: 1.42, spread: 0.22, bend: 0.5 } : undefined,
          jolt: this._joltOf(a),
        });
      }
    }
  }
  // 호스트 스냅샷의 언더테일 캐릭터 [id, charIdx, x, z, yaw, hp, maxHp, alive, stIdx(0 idle·1 cast·2 dead), castT, castDur, mv] 을 게스트 utChars 에 반영
  syncUtCharsFromHost(list, charIds) {
    if (!Array.isArray(list)) return 0;
    const ids = charIds || UT_IDS;
    const seen = new Set();
    const now = this.time;
    let changed = 0;
    for (const it of list) {
      if (!Array.isArray(it)) continue;
      const id = it[0] | 0, charId = ids[it[1] | 0] || 'sans';
      const def = UT_BY_ID[charId]; if (!def) continue;
      const x = +it[2], z = +it[3], yaw = +it[4], hp = +it[5], maxHp = +it[6] || def.hp, alive = !!it[7];
      const stIdx = it[8] | 0, hostCastT = +it[9] || 0, castDur = +it[10] || 0, mv = !!(it[11] | 0);
      const hostAtkT = +it[12] || 0, atkDur = +it[13] || 0, hitX = Number.isFinite(+it[14]) ? +it[14] : x, hitZ = Number.isFinite(+it[15]) ? +it[15] : z;
      const ph = Math.max(1, Math.min(3, it[16] | 0 || 1)), shots = Math.max(1, Math.min(5, it[17] | 0 || 1)), bc = it[18] | 0;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      seen.add(id);
      let e = this.utChars.find((q) => q.id === id);
      if (!e) {
        e = {
          id, charId, def, name: this._utNameFor(charId, ph), emoji: def.emoji, x, z, y: 0, yaw, homeX: x, homeZ: z,
          hp: Number.isFinite(hp) ? Math.min(hp, maxHp) : def.hp, maxHp, alive: true, deadT: 1.5,
          state: 'idle', castT: 0, castDur: 0, castFired: true, castTarget: '', hits: 0, cd: 1 + this.rng(),
          skillCount: 0, hurtT: 0, hitFlash: 0, joltT: 0, knockT: 0, kvx: 0, kvz: 0, walkPhase: this.rng() * 6.28,
          moveAmt: mv ? 1 : 0, summonT: 0.55, freeze: 0, frozen: false, frozenT: 0, convulse: 0,
          atkCd: 1, atkT: 0, atkDur: 0, atkHitFired: true, atkHitX: hitX, atkHitZ: hitZ, basicCount: bc, atkShots: shots, _netBasicCount: bc,
          phase: ph, awakenT: 0, phaseFxT: 0, phaseCount: ph > 1 ? 1 : 0, gasterLinkId: -1, _netPhase: ph,
          _net: true, _netX: x, _netZ: z, _netYaw: yaw, _netAt: now, _netCastT: hostCastT, _netCastDur: castDur, _netMv: mv, _castHitSent: true, _atkHitSent: true,
        };
        this.utChars.push(e); this._utId = Math.max(this._utId || 0, id);
        this.events.push({ type: 'utSpawn', id, charId, name: def.name, x, z, remote: true });
        changed++;
      }
      e._netX = x; e._netZ = z; e._netYaw = yaw; e._netAt = now; e._netMv = mv; e.atkShots = shots;
      // v15: 페이즈(ph) 동기화 — 호스트에서 변신하면 게스트도 같은 이름표·오라·HP 로 각성
      if (alive && ph !== (e.phase || 1)) {
        const prevPh = e.phase || 1;
        e.phase = ph; e.name = this._utNameFor(e.charId, ph); e.maxHp = maxHp; e.hp = Number.isFinite(hp) ? hp : maxHp;
        e.awakenT = UT_PHASE.awakenInvuln; e.phaseFxT = 1.5; e.phaseCount = (e.phaseCount || 0) + (ph > prevPh ? 1 : 0);
        e.state = 'idle'; e.castT = 0; e.atkT = 0;
        const g = (this.utChars || []).find((o) => o !== e && o.alive && o.charId === 'gaster');
        if (e.charId === 'sans' && ph >= 3 && g) e.gasterLinkId = g.id;
        this.events.push({ type: 'utPhase', id: e.id, charId: e.charId, phase: ph, prevPhase: prevPh, name: e.name, x: e.x, z: e.z, yaw: e.yaw, hp: e.hp, maxHp: e.maxHp, gasterId: e.gasterLinkId, gx: g ? g.x : undefined, gz: g ? g.z : undefined, remote: true });
        changed++;
      }
      if (alive) {
        if (!e.alive) { e.alive = true; e.deadT = 1.5; e.state = 'idle'; e.hp = Number.isFinite(hp) ? hp : e.maxHp; changed++; }
        // HP 보정 — 호스트가 더 많이 닳았으면 맞추고(피격 연출), 회복됐으면 되돌린다
        if (Number.isFinite(hp) && Math.abs(hp - e.hp) > 1.5) {
          const dealt = e.hp - hp; e.hp = clamp(hp, 0, e.maxHp);
          if (dealt > 0.5) {
            e.hurtT = 0.28; e.hitFlash = 1; e.joltT = 0.3;
            this.events.push({ type: 'utHurt', id: e.id, charId: e.charId, x: e.x, y: 1.15, z: e.z, hp: e.hp, dealt: Math.round(dealt), source: 'sync' });
          }
        }
        if (stIdx === 1) {
          if (e.state !== 'cast') {
            // 호스트가 스킬 시전 시작 → 게스트도 같은 시전 모션·VFX
            e.state = 'cast'; e.castT = Math.max(0, hostCastT); e.castDur = castDur || def.skill.dur; e.castFired = false; e._castHitSent = false; e.atkT = 0;
            this.events.push({ type: 'utCast', id: e.id, charId: e.charId, skillId: def.skill.id, name: def.skill.name, x: e.x, z: e.z, yaw: e.yaw, target: 'player', phase: 'start', dur: e.castDur, hitAt: def.skill.hitAt });
          } else {
            e.castDur = castDur || e.castDur; e.castT = Math.max(e.castT || 0, hostCastT);
          }
          if (!e._castHitSent && (e.castT || 0) >= (def.skill.hitAt ?? 0.6)) {
            e._castHitSent = true; e.castFired = true;
            this.events.push({ type: 'utSkill', id: e.id, charId: e.charId, skillId: def.skill.id, name: def.skill.name, x: e.x, z: e.z, yaw: e.yaw, dirX: Math.sin(e.yaw), dirZ: Math.cos(e.yaw), radius: def.skill.radius || 6, damage: def.skill.damage, hits: 0, ko: false, sound: def.skill.sound, target: '' });
          }
        } else if (stIdx === 3) {
          // v15: 호스트가 기본 평타 시작 → 게스트도 같은 평타 모션·이펙트
          const b = def.basic;
          let atx = hitX, atz = hitZ;
          if (Math.hypot(atx - e.x, atz - e.z) < 0.4) { const ad = b.kind === 'melee' ? b.range * 0.75 : Math.min(b.range, 7); atx = e.x + Math.sin(e.yaw) * ad; atz = e.z + Math.cos(e.yaw) * ad; }
          // basicCount 가 바뀌면 짧은 유휴 틈을 스냅샷이 놓쳐도 새 평타로 인식한다
          if (e.state !== 'basic' || (bc && e._netBasicCount !== bc)) {
            e.state = 'basic'; e.atkT = Math.max(0, hostAtkT); e.atkDur = atkDur || b.dur; e.atkHitFired = false; e._atkHitSent = false; e.basicCount = Math.max(e.basicCount || 0, bc); e.castT = 0;
            e.atkHitX = hitX; e.atkHitZ = hitZ;
            this.events.push({ type: 'utBasic', id: e.id, charId: e.charId, basicId: b.id, name: b.name, kind: b.kind, x: e.x, z: e.z, yaw: e.yaw, tx: atx, tz: atz, dur: e.atkDur, hitAt: b.hitAt, color: b.color, sound: b.sound, shots, phase: e.phase || 1, remote: true });
          } else {
            e.atkDur = atkDur || e.atkDur; e.atkT = Math.max(e.atkT || 0, hostAtkT); e.atkHitX = hitX; e.atkHitZ = hitZ;
          }
          if (bc) e._netBasicCount = bc;
          if (!e._atkHitSent && (e.atkT || 0) >= (b.hitAt ?? 0.2)) {
            e._atkHitSent = true; e.atkHitFired = true;
            this.events.push({ type: 'utBasicHit', id: e.id, charId: e.charId, basicId: b.id, name: b.name, kind: b.kind, x: e.x, z: e.z, yaw: e.yaw, tx: hitX, tz: hitZ, hits: 0, ko: false, color: b.color, sound: b.sound, remote: true });
          }
        } else if (e.state === 'cast' || e.state === 'basic') {
          e.state = 'idle'; e.castT = 0; e.atkT = 0; e.castFired = true; e.atkHitFired = true;
        }
      } else {
        e.hp = 0; e.state = 'dead'; e.castFired = true;
        if (e.alive) {
          e.alive = false; e.deadT = 1.5;
          this.events.push({ type: 'utDown', id: e.id, charId: e.charId, name: e.name, x: e.x, z: e.z, reward: 0, source: 'sync' });
          changed++;
        }
      }
    }
    for (let i = this.utChars.length - 1; i >= 0; i--) {
      const e = this.utChars[i];
      if (seen.has(e.id)) continue;
      this.utChars.splice(i, 1);
      this.events.push({ type: 'utGone', id: e.id, charId: e.charId, x: e.x, z: e.z, clear: e.alive, dead: !e.alive });
      changed++;
    }
    return changed;
  }
  _updateUtCharsPassive(dt) {
    for (const e of this.utChars) {
      e.hurtT = Math.max(0, e.hurtT - dt); e.hitFlash = Math.max(0, e.hitFlash - dt * 4); e.joltT = Math.max(0, e.joltT - dt); e.convulse = Math.max(0, (e.convulse || 0) - dt);
      e.summonT = Math.max(0, e.summonT - dt);
      e.awakenT = Math.max(0, (e.awakenT || 0) - dt); e.phaseFxT = Math.max(0, (e.phaseFxT || 0) - dt);
      if (!e.alive) continue;
      if (e._netX !== undefined) {
        const k = Math.min(1, dt * 12);
        e.x += (e._netX - e.x) * k; e.z += (e._netZ - e.z) * k;
        e.yaw = lerpAngle(e.yaw, e._netYaw || 0, k);
      }
      const mvT = e._netMv ? 1 : 0;
      e.moveAmt = (e.moveAmt || 0) + (mvT - (e.moveAmt || 0)) * Math.min(1, dt * 8);
      if ((e.moveAmt || 0) > 0.05) e.walkPhase = (e.walkPhase || 0) + dt * 7.8;
      if (e.state === 'cast') {
        e.castT = Math.min(e.castDur || 9, (e.castT || 0) + dt);
        e.moveAmt = Math.max(0, e.moveAmt - dt * 6);
      } else if (e.state === 'basic') {
        e.atkT = Math.min(e.atkDur || e.def?.basic?.dur || 9, (e.atkT || 0) + dt);
        e.moveAmt = Math.max(0, e.moveAmt - dt * 7);
      }
      if (e.freeze > 0.02) e.freeze = Math.max(0, e.freeze - dt * 0.12);
      if (e.frozen) e.frozenT = Math.max(0, (e.frozenT || 0) - dt);
    }
  }

  // ══════════════════════ v14: 멀티플레이 — 게스트 측 호스트 스냅샷 반영 (공룡 · 우리 · 펫 · 거인) ══════════════════════
  // 호스트가 보낸 공룡 상태 [x, z, yaw, hp, alive, stateIdx, animIdx, skillPhase, deadT] 배열을 그대로 맞춘다.
  // 게스트는 dinoRemote=true 라 _updateDinos 가 AI 이동 대신 보간만 수행하므로 양쪽이 같은 위치/체력/행동을 본다.
  syncDinosFromHost(list, states, anims) {
    if (!Array.isArray(list)) return 0;
    const S = states || [], A = anims || [];
    let changed = 0;
    const n = Math.min(list.length, this.dinos.length);
    for (let i = 0; i < n; i++) {
      const it = list[i]; if (!Array.isArray(it)) continue;
      const x = +it[0], z = +it[1], yaw = +it[2], hp = +it[3], alive = !!it[4];
      const st = S[it[5]] || 'pen', an = A[it[6]] || 'idle', skp = +it[7] || 0, dt0 = +it[8] || 0;
      const dn = this.dinos[i];
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const now = this.time;
      if (dn._netX !== undefined) {
        const dts = Math.max(0.05, now - (dn._netAt || now));
        dn._nvx = clamp((x - dn._netX) / dts, -30, 30); dn._nvz = clamp((z - dn._netZ) / dts, -30, 30);
      } else { dn._nvx = 0; dn._nvz = 0; }
      dn._netX = x; dn._netZ = z; dn._netYaw = yaw; dn._netAt = now; dn._netSnap = true;
      if (alive) {
        if (!dn.alive) {
          // 호스트에서 다시 살아남 → 조용히 부활
          dn.alive = true; dn.deadT = 0; dn.hp = Number.isFinite(hp) ? hp : dn.maxHp;
          dn.state = st; dn.anim = an; dn.skillPhase = skp; dn.targetId = -1; dn.preyId = -1; dn.grabPreyId = -1; dn.roarT = 0;
          dn.x = x; dn.z = z; dn.yaw = yaw;
          this.events.push({ type: 'dinoSyncRevive', id: dn.id, speciesId: dn.speciesId });
          changed++;
        } else {
          if (Number.isFinite(hp) && Math.abs(hp - dn.hp) > 5) dn.hp = clamp(hp, 0, dn.maxHp);
          if (dn.state !== st) { dn.state = st; dn.targetId = -1; dn.biteT = 0.42; dn.slashT = 0.4; }
          if (dn.anim !== an) dn.anim = an;
          if (st === 'skill') dn.skillPhase = skp;
        }
      } else if (dn.alive) {
        // 호스트에서 쓰러짐 → 게스트도 조용히 KO (코인·지명수배 중복 없음)
        dn.alive = false; dn.hp = 0; dn.state = 'dead'; dn.anim = 'dead'; dn.deadT = dt0; dn.roarT = 0;
        dn.grabPreyId = -1; dn.preyId = -1; dn.x = x; dn.z = z; dn.yaw = yaw;
        this.events.push({ type: 'dinoDown', id: dn.id, speciesId: dn.speciesId, name: dn.name, x, z, scale: dn.scale, reward: 0, source: 'sync' });
        changed++;
      } else { dn.deadT = dt0 || dn.deadT; }
      if (dn._netSnap && Math.hypot(dn.x - x, dn.z - z) > 60) { dn.x = x; dn.z = z; dn.yaw = yaw; } // 순간이동 보정
    }
    return changed;
  }
  // 우리 문 열림/잠금 상태 — [open(1)/locked(2) 비트]
  syncGatesFromHost(list) {
    if (!Array.isArray(list)) return 0;
    let changed = 0;
    const n = Math.min(list.length, this.gates.length);
    for (let i = 0; i < n; i++) {
      const g = this.gates[i]; const bits = list[i] | 0;
      const open = !!(bits & 1), locked = !!(bits & 2);
      if (g.open !== open) {
        g.open = open;
        if (g.obstacle) g.obstacle.enabled = !open;
        this.events.push({ type: 'gateSync', penIdx: g.penIdx, open, x: g.x, z: g.z });
        changed++;
      }
      g.locked = locked;
    }
    return changed;
  }
  // 거대 고양이·개 (거인의 집) — 호스트 펫 목록을 게스트 목록에 반영 (없으면 생성, 사라지면 제거)
  syncPetsFromHost(list, states, anims) {
    if (!Array.isArray(list)) return 0;
    const S = states || [], A = anims || [];
    const seen = new Set();
    let changed = 0;
    for (const it of list) {
      if (!Array.isArray(it)) continue;
      const id = it[0] | 0, kind = (it[1] | 0) === 0 ? 'cat' : 'dog';
      const def = PET_DEFS[kind] || PET_DEFS.cat;
      const x = +it[2], z = +it[3], yaw = +it[4], hp = +it[5], alive = !!it[6];
      const st = S[it[7]] || 'idle', an = A[it[8]] || 'idle';
      seen.add(id);
      let p = this.pets.find((q) => q.id === id && q.kind === kind);
      if (!p) {
        // 같은 id 의 다른 종이 남아 있으면 정리
        for (let i = this.pets.length - 1; i >= 0; i--) if (this.pets[i].id === id) this.pets.splice(i, 1);
        p = {
          id, kind, name: def.name, x, z, yaw, hp: Number.isFinite(hp) ? hp : def.hp, maxHp: def.hp, alive, hurtT: 0, dieT: 2.6,
          state: st, anim: an, phase: Math.random() * 6.28, tx: x, tz: z, waitT: 1, attackCd: 1, preyId: -1, preyKind: '', stateT: 0, biteT: 0, chewT: 0, swallowT: 0,
          biteFrom: null, stepIdx: 0, chewTick: 0, bodyR: def.bodyR, height: def.height, viewScale: def.viewScale, _net: true, _netX: x, _netZ: z, _netYaw: yaw,
        };
        this.pets.push(p); changed++;
      } else {
        p._netX = x; p._netZ = z; p._netYaw = yaw;
        if (alive !== p.alive) {
          p.alive = alive;
          if (!alive) { p.hp = 0; p.state = 'dead'; p.anim = 'dead'; p.dieT = 2.6; p.preyId = -1; this.events.push({ type: 'petDown', id: p.id, kind: p.kind, name: p.name, x: p.x, z: p.z, reward: 0, source: 'sync' }); }
          else { p.hp = def.hp; }
          changed++;
        }
        if (alive) {
          if (Number.isFinite(hp) && Math.abs(hp - p.hp) > 15) p.hp = clamp(hp, 0, def.hp);
          if (p.state !== st) { p.state = st; p.biteT = 0; p.chewT = 0; }
          if (p.anim !== an) p.anim = an;
        }
      }
    }
    for (let i = this.pets.length - 1; i >= 0; i--) {
      const p = this.pets[i];
      if (!seen.has(p.id) || !list.some((it) => Array.isArray(it) && (it[0] | 0) === p.id && ((it[1] | 0) === 0 ? 'cat' : 'dog') === p.kind)) {
        this.events.push({ type: 'petGone', id: p.id, kind: p.kind }); this.pets.splice(i, 1); changed++;
      }
    }
    return changed;
  }
  _updatePetsPassive(dt) {
    for (let i = this.pets.length - 1; i >= 0; i--) {
      const p = this.pets[i];
      if (!p.alive) {
        p.dieT -= dt;
        if (p.dieT <= 0) { this.events.push({ type: 'petGone', id: p.id, kind: p.kind }); this.pets.splice(i, 1); }
        continue;
      }
      if (p.hurtT > 0) p.hurtT = Math.max(0, p.hurtT - dt);
      const run = p.anim === 'run' ? 1 : p.anim === 'walk' ? 0.45 : 0;
      p.phase = (p.phase || 0) + dt * (run ? 8.2 : 1.5);
      if (p.state === 'bite') p.biteT = Math.min(0.55, (p.biteT || 0) + dt);
      if (p._netX !== undefined) {
        const k = Math.min(1, dt * 12);
        p.x += (p._netX - p.x) * k; p.z += (p._netZ - p.z) * k;
        p.yaw = lerpAngle(p.yaw, p._netYaw || 0, k);
      }
    }
  }
  _updateDinosPassive(dt) {
    for (const dn of this.dinos) {
      if (dn.hitFlash > 0) dn.hitFlash = Math.max(0, dn.hitFlash - dt * 2.6);
      if (dn.roarT > 0) dn.roarT -= dt;
      if (!dn.alive) { dn.deadT = (dn.deadT || 0) + dt; dn.anim = 'dead'; continue; }
      const anim = dn.anim || 'idle';
      const rate = (dn.state === 'skill' || dn.state === 'bite' || dn.state === 'slash') ? 9 : anim === 'run' ? (6 + dn.scale * 3) : anim === 'walk' ? 4 : anim === 'eat' ? 4 : 1.2;
      dn.phase = (dn.phase || 0) + dt * rate;
      if (dn.state === 'skill') dn.skillPhase = Math.min(1, (dn.skillPhase || 0) + dt / Math.max(0.05, dn.skillDur || dn.sp?.skill?.dur || 1));
      if (dn.state === 'slash') dn.slashT = Math.max(0, (dn.slashT || 0.4) - dt);
      if (dn.state === 'bite') dn.biteT = Math.max(0, (dn.biteT || 0.42) - dt);
      if (dn._netX !== undefined) {
        const ext = Math.min(0.45, Math.max(0, this.time - (dn._netAt || this.time)));
        const px = dn._netX + (dn._nvx || 0) * ext, pz = dn._netZ + (dn._nvz || 0) * ext;
        const k = Math.min(1, dt * 16);
        dn.x += (px - dn.x) * k; dn.z += (pz - dn.z) * k;
        dn.yaw = lerpAngle(dn.yaw, dn._netYaw || 0, k);
      }
    }
    this.dinoThreat = 0;
  }

  _updateDinos(dt) {
    if (!this.dinos.length) return;
    if (this.dinoRemote) { this._updateDinosPassive(dt); return; }
    let escapedAlive = 0;
    for (const dn of this.dinos) {
      if (dn.hitFlash > 0) dn.hitFlash = Math.max(0, dn.hitFlash - dt * 2.6);
      if (!dn.alive) {
        dn.deadT = (dn.deadT || 0) + dt;
        dn.anim = 'dead';
        continue;
      }
      if (dn.state !== 'pen') escapedAlive++;
      if (dn.roarT > 0) dn.roarT -= dt;
      if (dn.skillCd > 0) dn.skillCd = Math.max(0, dn.skillCd - dt);
      const gate = this.gates[dn.penIdx];
      if (dn.state === 'pen') {
        dn.anim = 'idle';
        dn.waitT -= dt;
        dn.phase += dt * 1.2;
        if (dn.waitT <= 0 || Math.hypot(dn.tx - dn.x, dn.tz - dn.z) < 0.6) {
          dn.waitT = 1.5 + this.rng() * 2.5;
          const pen = this.layout.pens[dn.penIdx];
          // D-렉스·v12 사르코수쿠스·티타노보아처럼 아주 큰/긴 공룡은 우리 벽을 뚫지 않게 중앙 부근만 배회
          const big = dn.scale >= 1.25 || (dn.sp && dn.sp.longBody);
          dn.tx = pen.cx + (this.rng() * 2 - 1) * (big ? 3.0 : 6); dn.tz = pen.cz + (this.rng() * 2 - 1) * (big ? 2.0 : 5);
        }
        const bx = dn.x, bz = dn.z;
        this._moveDino(dn, dn.tx, dn.tz, 1.6 * (0.6 + dn.scale * 0.4), dt);
        const pen = this.layout.pens[dn.penIdx];
        dn.x = clamp(dn.x, pen.x0 + 1.5, pen.x1 - 1.5); dn.z = clamp(dn.z, pen.z0 + 1.5, pen.z1 - 1.5);
        if (Math.hypot(dn.x - bx, dn.z - bz) > 0.003) dn.anim = 'walk';
        continue;
      }
      if (dn.state === 'escape') {
        dn.anim = 'run'; dn.phase += dt * (6 + dn.scale * 3);
        if (dn.gateStep === 0) {
          // 1) 우리 안에서 게이트 앞으로
          const gx = gate.x - gate.outX * 1.8, gz = gate.z;
          if (Math.hypot(gx - dn.x, gz - dn.z) < 1.2) dn.gateStep = 1;
          else this._moveDino(dn, gx, gz, 6.4, dt);
        } else if (dn.gateStep === 1) {
          // 2) 게이트 통과 → 4m 복도 안
          const gx = gate.x + gate.outX * 2.0, gz = gate.z;
          if (Math.hypot(gx - dn.x, gz - dn.z) < 1.3) dn.gateStep = 2;
          else this._moveDino(dn, gx, gz, 6.4, dt);
        } else if (dn.gateStep === 2) {
          // 3) 복도를 따라 남쪽 출구(입구 길)로
          const jx = -220.5, jz = -1.5;
          if (Math.hypot(jx - dn.x, jz - dn.z) < 1.8) dn.gateStep = 3;
          else this._moveDino(dn, jx, jz, 6.4, dt);
        } else {
          // 4) 입구 광장으로 빠져나와 사냥 시작
          const ex = -108, ez = 0;
          if (Math.hypot(ex - dn.x, ez - dn.z) < 2.2) { dn.state = 'hunt'; dn.targetId = -1; }
          else this._moveDino(dn, ex, ez, 6.4, dt);
        }
        continue;
      }
      if (dn.state === 'skill') {
        // v10: 공룡 종별 고유 스킬 — 쿨타임마다 자연스럽게 발동 (전부 초강력 넉백)
        const sk = (dn.sp && dn.sp.skill) || null;
        if (!sk) { dn.state = 'hunt'; dn.targetId = -1; continue; }
        dn.anim = 'skill'; dn.skillT -= dt; dn.phase += dt * 9;
        const dur = Math.max(0.05, dn.skillDur || sk.dur);
        const k = clamp(1 - dn.skillT / dur, 0, 1);
        dn.skillPhase = k;
        if (sk.kind === 'grab') {
          if (dn.grabPreyId >= 0) {
            const prey = this._dinoPreyById(dn.grabPreyId);
            if (prey && prey.alive) {
              const sc = dn.scale, fx = Math.sin(dn.yaw), fz = Math.cos(dn.yaw);
              const lift = Math.sin(Math.min(1, k / Math.max(0.05, sk.hit)) * Math.PI * 0.5);
              const wob = Math.sin(this.time * 15) * 0.14 * sc;
              const hx = dn.x + fx * (2.2 * sc) + fz * wob, hz = dn.z + fz * (2.2 * sc) - fx * wob;
              const hy = (2.5 + 0.45 * lift) * sc;
              prey.ai.x = hx; prey.ai.z = hz;
              writeFlailPose(prey.rd, { x: hx, y: hy, z: hz, yaw: dn.yaw + Math.PI + Math.sin(this.time * 9) * 0.5, time: this.time, flail: 1, shrink: 1, headUp: 0 });
              if (!dn.skillHit && k >= sk.hit) { dn.skillHit = true; this._dinoSkillThrow(dn, prey, sk); dn.grabPreyId = -1; }
            } else dn.grabPreyId = -1;
          } else if (!dn.skillHit && k >= sk.hit) {
            dn.skillHit = true;
            this._dinoSkillStrike(dn, { ...sk, kind: 'cone' });
          }
        } else {
          if (sk.dash && k <= (sk.hit ?? 0.4)) {
            const sp = sk.dash / Math.max(0.08, sk.hit ?? 0.4);
            const res = resolveCircle(dn.x + Math.sin(dn.yaw) * sp * dt, dn.z + Math.cos(dn.yaw) * sp * dt, Math.max(0.5, 0.85 * dn.scale), this.obstacles, this.stage.halfX - 1.5, this.stage.halfZ - 1.5);
            dn.x = res.x; dn.z = res.z;
          }
          if (!dn.skillHit && k >= sk.hit) { dn.skillHit = true; this._dinoSkillStrike(dn, sk); }
        }
        if (dn.skillT <= 0) {
          if (dn.grabPreyId >= 0) {
            const gp = this._dinoPreyById(dn.grabPreyId);
            if (gp) { gp.heldByDino = 0; if (gp.rd.state === 'kin') { gp.rd.wake(); gp.wasRagdoll = true; } }
            dn.grabPreyId = -1;
          }
          dn.state = 'hunt'; dn.targetId = -1; dn.skillId = null; dn.skillHit = false; dn.scanT = 0.15;
        }
        continue;
      }
      if (dn.state === 'bite') {
        dn.biteT -= dt; dn.anim = 'bite'; dn.phase += dt * 4;
        // v14: 작아진 티타노보아(×1/2.3)도 도망가는 먹이를 잡을 수 있게 돌진 속도·물기 판정에 하한을 둔다
        const biteLunge = 2.4 * Math.max(1, dn.scale);
        dn.x += Math.sin(dn.yaw) * biteLunge * dt; dn.z += Math.cos(dn.yaw) * biteLunge * dt;
        if (dn.biteT <= 0) {
          const tgt = this._dinoPreyById(dn.targetId);
          if (tgt && this._isDinoPrey(tgt)) {
            const c = tgt.rd.center();
            if (Math.hypot(c.x - dn.x, c.z - dn.z) < Math.max(1.6, 3.6 * dn.scale) + 1.2) {
              // v9: 먹지 않고 할퀴기만 하는 랩터(slashOnly)는 여기 들어오지 않는다
              this._startEating(dn, tgt);
              continue;
            }
          }
          dn.state = 'hunt'; dn.targetId = -1;
        }
        continue;
      }
      if (dn.state === 'slash') {
        // v9: 랩터 — 달려들어 점프하며 앞발톱으로 할퀴고 차는 공격 (절대 먹지 않음)
        dn.slashT -= dt; dn.anim = 'slash'; dn.phase += dt * 11;
        dn.x = clamp(dn.x + Math.sin(dn.yaw) * 4.8 * dt, -this.stage.halfX + 1.5, this.stage.halfX - 1.5);
        dn.z = clamp(dn.z + Math.cos(dn.yaw) * 4.8 * dt, -this.stage.halfZ + 1.5, this.stage.halfZ - 1.5);
        if (dn.slashT <= 0) {
          let hitAny = false;
          const tgt = this._dinoPreyById(dn.targetId);
          if (tgt && this._isDinoPrey(tgt)) {
            const c = tgt.rd.center();
            if (Math.hypot(c.x - dn.x, c.z - dn.z) < 2.9 * dn.scale + 1.15) {
              this.applyHit(tgt, {
                point: { x: c.x, y: c.y, z: c.z }, dir: { x: Math.sin(dn.yaw), y: 0.28, z: Math.cos(dn.yaw) },
                damage: 19 + this.rng() * 7, impulse: 15, up: 5.5, radius: 0.75, source: 'raptor',
                fromX: dn.x, fromZ: dn.z, alertRadius: 7, alwaysTopple: true,
              });
              hitAny = true;
              this._addWanted(DINO_WANTED.attackScore, { kind: 'dino', id: dn.id });
            }
          }
          // 플레이어도 랩터의 발톱 사거리에 있으면 피해
          const pl = this.player;
          if (Math.hypot(pl.x - dn.x, pl.z - dn.z) < 2.6 * dn.scale + 0.8) {
            const ddx = pl.x - dn.x, ddz = pl.z - dn.z, dl = Math.hypot(ddx, ddz) || 1;
            pl.vx += (ddx / dl) * 6.5; pl.vz += (ddz / dl) * 6.5; pl.vy = Math.max(pl.vy, 2.6); pl.onGround = false;
            pl.hp = Math.max(5, (pl.hp ?? 100) - 11);
            this.events.push({ type: 'playerHurt', source: 'raptor', hp: pl.hp, x: pl.x, z: pl.z });
            hitAny = true;
          }
          this.events.push({ type: 'raptorSlash', id: dn.id, x: dn.x, y: 0.9 * dn.scale, z: dn.z, hit: hitAny, targetId: dn.targetId });
          dn.state = 'hunt'; dn.targetId = -1; dn.scanT = 0.1;
        }
        continue;
      }
      if (dn.state === 'eat') {
        // v9: 먹히는 모션 — ① 턱에 물려 공중에서 팔다리를 버둥버둥 ② 턱을 크게 벌렸다 닫으며 입 안쪽으로 빨려 들어가며 작아져 삼켜짐
        dn.eatT -= dt; dn.anim = 'eat';
        const dur = Math.max(1.6, dn.eatDur);
        const k = clamp(1 - dn.eatT / dur, 0, 1);
        dn.eatPhase = k;
        const prey = this._dinoPreyById(dn.preyId);
        if (prey && prey.beingEaten) {
          const sc = dn.scale;
          const wob = Math.sin(this.time * 16) * 0.28 * sc * (1 - k);
          const fwd = (2.05 + 0.35 * k) * sc;
          const hx = dn.x + Math.sin(dn.yaw) * fwd + Math.cos(dn.yaw) * wob;
          const hy = (1.22 + 0.42 * k) * sc + Math.cos(this.time * 9) * 0.07 * sc;
          const hz = dn.z + Math.cos(dn.yaw) * fwd - Math.sin(dn.yaw) * wob;
          // 앞 절반: 버둥버둥, 뒤 절반: 입 안쪽으로 빨려 들어가며 작아짐
          const shrink = k < 0.5 ? 1 : lerp(1, 0.12, (k - 0.5) / 0.5);
          prey.eatShrink = shrink;
          prey.ai.x = hx; prey.ai.z = hz;
          writeFlailPose(prey.rd, {
            x: hx, y: hy, z: hz, yaw: dn.yaw + Math.PI + Math.sin(this.time * 8) * 0.5, time: this.time,
            flail: k < 0.5 ? 1 : Math.max(0.15, 1 - (k - 0.5) * 1.8), shrink, headUp: Math.sin(this.time * 20) * 0.05 * (k < 0.5 ? 1 : 0),
          });
          if (k < 0.52 && this.rng() < dt * 5) this.events.push({ type: 'preyStruggle', id: prey.id, x: hx, y: hy + 0.6 * sc, z: hz });
        }
        if (dn.eatT <= 0) {
          dn.preyId = -1; dn.state = 'hunt'; dn.targetId = -1; dn.eatPhase = 0;
          if (prey) {
            prey.beingEaten = false;
            this.events.push({ type: 'dinoSwallow', id: dn.id, preyId: prey.id, x: dn.x, y: 1.45 * dn.scale, z: dn.z, species: dn.speciesId });
            this._releasePrey(prey);
          }
        }
        continue;
      }
      // 'hunt' — 가장 가까운 살아있는 먹잇감(일반 더미 · 출동 병력 · 보안요원) 추격
      dn.scanT -= dt;
      if (dn.scanT <= 0) {
        dn.scanT = 0.35;
        let best = null, bd = 140;
        for (const d of this._dinoPreyCandidates()) {
          if (!this._isDinoPrey(d)) continue;
          const dd = Math.hypot(d.ai.x - dn.x, d.ai.z - dn.z);
          if (dd < bd) { bd = dd; best = d; }
        }
        dn.targetId = best ? best.id : -1;
      }
      const tgt = dn.targetId >= 0 ? this._dinoPreyById(dn.targetId) : null;
      if (tgt && this._isDinoPrey(tgt)) {
        const dx = tgt.ai.x - dn.x, dz = tgt.ai.z - dn.z, d = Math.hypot(dx, dz) || 1;
        // v10: 쿨타임이 돌면 사거리 안에서 고유 스킬 발동 (D-렉스 잡고 던지기 · 티라노 꼬리 치기 등)
        const sk = dn.sp && dn.sp.skill;
        const skillReach = sk ? sk.range + sk.rangePerScale * dn.scale + 1.4 : 0;
        if (sk && dn.skillCd <= 0 && d < skillReach) {
          dn.state = 'skill'; dn.skillId = sk.id; dn.skillDur = sk.dur; dn.skillT = sk.dur; dn.skillHit = false; dn.skillPhase = 0;
          dn.skillCd = sk.cd * (0.9 + this.rng() * 0.2);
          dn.yaw = Math.atan2(dx, dz); dn.anim = 'skill'; dn.grabPreyId = -1;
          dn.skillCount = (dn.skillCount || 0) + 1;
          if (sk.kind === 'grab') {
            const g = this._dinoSkillPick(dn, sk);
            if (g) { dn.grabPreyId = g.id; g.heldByDino = dn.id; g.rd.setKinematic(); g.ai.state = 'idle'; g.ai.moveAmt = 0; g.ai.runAmt = 0; g.ai.fleeT = 0; }
          }
          this.events.push({ type: 'dinoSkill', phase: 'start', id: dn.id, speciesId: dn.speciesId, skill: sk.id, name: sk.name, x: dn.x, z: dn.z, yaw: dn.yaw, scale: dn.scale, sound: sk.sound, preyId: dn.grabPreyId });
          continue;
        }
        if (d < 2.6 * dn.scale + 0.9) {
          if (dn.slashOnly) { dn.state = 'slash'; dn.slashT = 0.4; dn.yaw = Math.atan2(dx, dz); dn.anim = 'slash'; }
          else { dn.state = 'bite'; dn.biteT = 0.42; dn.yaw = Math.atan2(dx, dz); dn.anim = 'bite'; }
        } else {
          dn.anim = 'run'; dn.phase += dt * (6 + dn.scale * 3);
          this._moveDino(dn, tgt.ai.x, tgt.ai.z, dn.speed, dt);
        }
      } else {
        dn.anim = 'walk'; dn.phase += dt * 4;
        if (Math.hypot(dn.tx - dn.x, dn.tz - dn.z) < 2) { dn.tx = 60 + this.rng() * 80; dn.tz = (this.rng() * 2 - 1) * 80; }
        this._moveDino(dn, dn.tx, dn.tz, 2.4, dt);
      }
    }
    // v9: 탈출한 공룡이 돌아다니는 동안 지명수배가 천천히 오른다 → 경찰·특수경찰·군인·헬기 출동 (설정 OFF면 출동 안 함)
    this.dinoThreat = escapedAlive;
    if (escapedAlive > 0 && this.wanted.enabled) {
      this._dinoWantedAcc += dt;
      if (this._dinoWantedAcc >= 1.0) {
        const add = Math.min(DINO_WANTED.rampagePerSec * this._dinoWantedAcc, Math.max(0, DINO_WANTED.maxStarScore - this.wanted.score));
        this._dinoWantedAcc = 0;
        if (add > 0.0001) { const fd = this.dinos.find((x) => x.alive && x.state !== 'pen'); this._addWanted(add, { kind: 'dino', id: fd ? fd.id : -1 }); }
      }
    } else this._dinoWantedAcc = 0;
  }

  // ── 서브스텝 ─────────────────────────────────────────────────
  _substep(dt) {
    // 토네이도
    for (let fi = this.fields.length - 1; fi >= 0; fi--) {
      const f = this.fields[fi];
      f.age += dt;
      const R = f.radius;
      if (f.age >= f.dur) {
        // 마지막에 바깥으로 강하게 방출
        for (const dm of this.allHumans()) {
          if (!dm.alive || dm.rd.frozen) continue;
          const c = dm.rd.center();
          const dx = c.x - f.x, dz = c.z - f.z; const d = Math.hypot(dx, dz) || 1;
          if (d < R * 1.6) {
            const k = clamp(1 - d / (R * 1.6), 0.15, 1);
            dm.rd.addVelocity((dx / d) * 11 * k, 7 * k + 2.5, (dz / d) * 11 * k);
            dm.fleeAfterGetup = true; dm.threatX = f.x; dm.threatZ = f.z;
          }
        }
        this.events.push({ type: 'tornadoEnd', x: f.x, z: f.z });
        this.fields.splice(fi, 1);
        continue;
      }
      const limit = R * 1.28;
      // 가장 가까운 살아있는 더미를 향해 천천히 굴러가는 회오리
      {
        let best = null, bd = 1e9;
        for (const dm of this.allHumans()) {
          if (!dm.alive || dm.rd.frozen) continue;
          const c = dm.rd.nodes[1];
          const d = Math.hypot(c.x - f.x, c.z - f.z);
          if (d < bd) { bd = d; best = c; }
        }
        if (best && bd > R * 0.3) {
          const dx = best.x - f.x, dz = best.z - f.z; const d = Math.hypot(dx, dz) || 1;
          const sp = 4.6 * dt;
          const step = Math.min(sp, d - R * 0.25);
          f.x += (dx / d) * step; f.z += (dz / d) * step;
          f.x = clamp(f.x, -this.stage.halfX + 3, this.stage.halfX - 3);
          f.z = clamp(f.z, -this.stage.halfZ + 3, this.stage.halfZ - 3);
        }
      }
      const vBase = Math.max(4, f.pull * 0.36);       // 안쪽으로 빨아들이는 속도
      const vSpin = Math.max(5, f.spin * 0.3);        // 접선(소용돌이) 속도
      const vLiftBase = Math.max(4, f.lift * 0.14);   // 목표 상승 높이 계수
      for (const dm of this.allHumans()) {
        if (!dm.alive) continue;
        const rd = dm.rd;
        if (rd.frozen) continue;
        const chest = rd.nodes[1];
        const dx = chest.x - f.x, dz = chest.z - f.z;
        const d = Math.hypot(dx, dz);
        if (d > limit) continue;
        const fall = clamp(1 - d / limit, 0.06, 1);
        if (rd.state !== 'limbo' && rd.state !== 'rest' && rd.state !== 'getup') { rd.wake(); dm.wasRagdoll = true; }
        const nx = dx / (d || 1), nz = dz / (d || 1);
        // 회오리 안쪽으로 나선 흡입 + 위로 끌어올림 (속도 제어 방식이라 튀어나가지 않음)
        const nearK = clamp((d - 0.9) / 2.2, 0.12, 1);
        const vIn = vBase * (0.35 + 0.65 * fall) * (d > 0.9 ? 1 : 0.1) * nearK;
        const vTan = vSpin * (0.3 + 0.7 * fall) * clamp(d / 2.4, 0.45, 1);
        const targetY = 1.4 + 6.2 * fall;
        const vDesX = nx * vIn - nz * vTan, vDesZ = nz * vIn + nx * vTan;
        const vyDes = clamp((targetY - chest.y) * 1.8, -4, 8) + Math.sin(f.age * 5 + chest.x * 0.7) * 1.2;
        let vx = 0, vy = 0, vz = 0;
        for (let i = 0; i < rd.nodes.length; i++) { const n = rd.nodes[i]; vx += (n.x - n.px); vy += (n.y - n.py); vz += (n.z - n.pz); }
        vx = vx / rd.nodes.length / STEP_DT; vy = vy / rd.nodes.length / STEP_DT; vz = vz / rd.nodes.length / STEP_DT;
        const k = Math.min(1, 5.5 * dt);
        rd.addVelocity((vDesX - vx) * k, (vyDes - vy) * k, (vDesZ - vz) * k);
      }
      // 토네이도에 휩쓸린 파괴 오브젝트
      for (const b of this.breakables) {
        if (!b.alive) continue;
        if (Math.hypot(b.x - f.x, b.z - f.z) < R && this.rng() < dt * 1.3) this.damageBreakable(b, 12, b.x - f.x, b.z - f.z, 'tornado');
      }
    }

    // 블랙홀: 먼 거리에서도 강하게 끌어당김 (초대형은 공원 전체)
    if (this._bh) {
      const bh = this._bh;
      const big = !!bh.big;
      const vBase = bh.vortexSpeed ?? (big ? 14 : 9);
      const vSpin = bh.vortexSpin ?? (big ? 6.5 : 4.5);
      const coreR = bh.coreR ?? (big ? 3.6 : 1.6);
      const reach = bh.radius * 1.15;
      for (const dm of this.allHumans()) {
        if (!dm.alive || dm.rd.frozen) continue;
        const rd = dm.rd, chest = rd.nodes[1];
        const dx = bh.x - chest.x, dz = bh.z - chest.z; const d = Math.hypot(dx, dz);
        if (d > reach) continue;
        const fall = clamp(1 - d / reach, 0.1, 1);
        if (rd.state !== 'limbo' && rd.state !== 'rest' && rd.state !== 'getup') { rd.wake(); dm.wasRagdoll = true; }
        const nx = dx / (d || 1), nz = dz / (d || 1);
        const nearK = clamp((d - coreR) / Math.max(0.6, coreR), 0.12, 1);
        const vIn = vBase * (0.45 + 0.55 * fall) * nearK * (d > coreR ? 1 : 0.1);
        const vTan = vSpin * (0.35 + 0.65 * fall) * clamp(d / coreR, 0.4, 1);
        const vDesX = nx * vIn - nz * vTan, vDesZ = nz * vIn + nx * vTan;
        const vDesY = d < 9 && chest.y < bh.y + 0.5 ? 2.4 * fall : 0;
        let vx = 0, vy = 0, vz = 0;
        for (let i = 0; i < rd.nodes.length; i++) { const n = rd.nodes[i]; vx += (n.x - n.px); vy += (n.y - n.py); vz += (n.z - n.pz); }
        vx = vx / rd.nodes.length / STEP_DT; vy = vy / rd.nodes.length / STEP_DT; vz = vz / rd.nodes.length / STEP_DT;
        const k = Math.min(1, 7 * dt);
        rd.addVelocity((vDesX - vx) * k, (vDesY - vy) * k * 0.5, (vDesZ - vz) * k);
      }
    }

    // 더미 물리
    for (const dm of this.allHumans()) {
      const rd = dm.rd;
      if (rd.state === 'kin') {
        // 서 있는 채로 잘려 나간 팔 등의 부위만 따로 떨어뜨린다 (남은 몸은 포즈 유지)
        if (rd._loose) {
          rd.stepLoose(dt);
          if (rd.impacts.length) for (const im of rd.impacts) this.events.push({ type: 'collision', id: dm.id, x: im.x, y: im.y, z: im.z, nx: im.nx, ny: im.ny, nz: im.nz, speed: im.speed, node: im.node, frozen: false, obstacle: null });
        }
        continue;
      }
      rd.autoGetUp = dm.alive && dm.faint <= 0 && !dm.frozen && dm.freeze < 0.25 && dm.convulse <= 0 && dm.id !== this.grabbedId && this.autoGetUp !== false;
      rd.step(dt);
      if (!rd.impacts.length) continue;
      for (const im of rd.impacts) {
        dm.shake = Math.max(dm.shake, Math.min(1, im.speed / 14));
        this.events.push({ type: 'collision', id: dm.id, x: im.x, y: im.y, z: im.z, nx: im.nx, ny: im.ny, nz: im.nz, speed: im.speed, node: im.node, frozen: !!im.frozen, obstacle: im.obstacle || null });
        if (im.speed > 6.5) {
          if (dm.frozen && im.speed > 8.5) {
            this._shatter(dm, { x: im.x, y: im.y, z: im.z }, { nx: im.nx, ny: im.ny, nz: im.nz }, 'wall');
            continue;
          }
          if (dm.alive && dm.grace <= 0) {
            const lastNode = dm.lastImpact[im.node] ?? -10;
            if (rd.time - lastNode > 0.28 && rd.time - (dm.lastAnyImpact ?? -10) > 0.12) {
              dm.lastImpact[im.node] = rd.time;
              dm.lastAnyImpact = rd.time;
              const dmg = Math.min(16, (im.speed - 6.5) * 0.9);
              if (dmg >= 1) {
                this.applyHit(dm, {
                  point: { x: im.x, y: im.y + 0.05, z: im.z },
                  dir: { x: -im.nx, y: 0.05, z: -im.nz },
                  damage: dmg, impulse: 0, up: 0, radius: 0.35, source: 'collision', silentImpulse: true, noCrit: true,
                  part: rd.nodes[im.node].group, alertRadius: 0,
                });
              }
            }
          }
        }
      }
    }
  }

  // ── 프레임 상태 갱신 ─────────────────────────────────────────
  _status(dt) {
    // 타이머
    if (this._knightHitGrace > 0) this._knightHitGrace = Math.max(0, this._knightHitGrace - dt);
    for (const k of Object.keys(this.disasterCd)) if (this.disasterCd[k] > 0) this.disasterCd[k] = Math.max(0, this.disasterCd[k] - dt);
    if (this.disasterLock > 0) this.disasterLock = Math.max(0, this.disasterLock - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.combo = 0; this.comboTimer = 0; this.events.push({ type: 'comboEnd' }); }
    }
    // 블랙홀 종료 → 방출 폭발
    if (this._bh) {
      this._bh.remain -= dt;
      if (this._bh.remain <= 0) {
        const bh = this._bh;
        const p = this.blackholeStop();
        const res = this.explode({ x: p.x, y: p.y, z: p.z, radius: bh.expRadius, damage: bh.damage, impulse: bh.impulse, source: bh.source });
        this.events.push({ type: 'blackholeBurst', x: p.x, y: p.y, z: p.z, big: bh.big, size: bh.big ? 1.95 : 1.15, dealt: res.dealt, ko: res.ko, hits: res.hits });
      }
    }
    // 운석 비 예약 폭발
    for (let i = this.pendingMeteors.length - 1; i >= 0; i--) {
      const m = this.pendingMeteors[i];
      m.t -= dt;
      if (m.t <= 0) {
        this.pendingMeteors.splice(i, 1);
        const res = this.explode({ x: m.x, y: 0.2, z: m.z, radius: m.w.radius, damage: m.w.damage, impulse: m.w.impulse, source: m.source });
        this.events.push({ type: 'meteorImpact', x: m.x, y: 0.2, z: m.z, size: m.w.expSize ?? 1.35, dealt: res.dealt, ko: res.ko, hits: res.hits });
      }
    }

    for (const dm of this.allHumans()) {
      const rd = dm.rd;
      if (dm.hitFlash > 0) dm.hitFlash = Math.max(0, dm.hitFlash - dt * 5);
      if (dm.shake > 0) dm.shake = Math.max(0, dm.shake - dt * 2.4);
      if (dm.spawnAnim > 0) dm.spawnAnim = Math.max(0, dm.spawnAnim - dt * 1.6);
      if (dm.convulse > 0) dm.convulse = Math.max(0, dm.convulse - dt);
      if (dm.hurtTimer > 0) dm.hurtTimer = Math.max(0, dm.hurtTimer - dt);
      if (dm.knightAggroT > 0) dm.knightAggroT = Math.max(0, dm.knightAggroT - dt);
      if (dm.flinch > 0) dm.flinch = Math.max(0, dm.flinch - dt);
      if (dm.joltT > 0) { dm.joltT = Math.max(0, dm.joltT - dt); if (dm.joltT <= 0) dm.joltAmt = 0; }
      if (dm.grace > 0) dm.grace = Math.max(0, dm.grace - dt);
      // 래그돌 상태면 AI 위치를 몸통 중심으로 추적 (거리 계산·도망 방향용)
      if (dm.alive && dm.rd.state !== 'kin') {
        const cc = dm.rd.center();
        dm.ai.x = cc.x; dm.ai.z = cc.z;
      }

      if (dm.alive) {
        // 기절 타이머
        if (dm.faint > 0) {
          dm.faint -= dt;
          if (dm.faint <= 0) {
            dm.faint = 0;
            if (rd.state === 'rest') rd.beginGetUp();
            this._say(dm, 'wake');
            this.events.push({ type: 'wakeup', id: dm.id });
          }
        }
        // 냉동
        if (dm.freezeHold > 0) dm.freezeHold -= dt;
        else if (!dm.frozen && dm.freeze > 0) dm.freeze = Math.max(0, dm.freeze - dt * 0.28);
        else if (dm.frozen) {
          dm.frozenTime += dt;
          if (dm.frozenTime > 6.0) {
            dm.frozen = false; dm.freeze = 0.25; dm.frozenTime = 0;
            rd.unfreezeRigid(); rd.frozenShake = 0;
            dm.wasRagdoll = true; dm.fleeAfterGetup = true; dm.threatX = this.player.x; dm.threatZ = this.player.z;
            this._say(dm, 'thaw', undefined, true);
            this.events.push({ type: 'thaw', id: dm.id, x: rd.center().x, y: rd.center().y, z: rd.center().z });
          }
        }
        if (dm.frozen) rd.frozenShake = Math.max(0, 1 - dm.frozenTime * 0.25) + (dm.shake || 0);
        if (!dm.frozen && dm.freeze > 0.15 && rd.state !== 'kin') {
          // 반쯤 얼었을 때 둔화
          const k = 1 - Math.min(0.75, dm.freeze * 0.75) * 0.25;
          for (const n of rd.nodes) { n.px += (n.x - n.px) * (1 - k) * 2.2; n.pz += (n.z - n.pz) * (1 - k) * 2.2; n.py += (n.y - n.py) * (1 - k) * 2.2; }
        }
        // 연소 도트
        if (dm.burning > 0) {
          dm.burning -= dt;
          dm.burnTick = (dm.burnTick || 0) + dt;
          if (dm.burnTick >= 0.25) {
            dm.burnTick -= 0.25;
            const dps = (WEAPON_BY_ID.flame.burnDps * 0.25) * (dm.skinId === 'wood' ? 1.6 : 1.0);
            this._damageDirect(dm, dps, 'body', { source: 'burn', noCombo: true });
          }
          dm.shake = Math.max(dm.shake, 0.35);
        }
        if (dm.burning > 0 && rd.state === 'limbo') {
          // 불붙은 채 바닥에 뒹굴 때 위로 살짝 튀며 허우적
          rd.addVelocity((this.rng() - 0.5) * 1.2 * dt * 4, 2.2 * dt * 4, (this.rng() - 0.5) * 1.2 * dt * 4);
        }
        if ((dm.convulse > 0 || dm.burning > 0) && (rd.state === 'kin' || rd.state === 'stand')) {
          // 경련/화염 중 포즈 상태면 래그돌로
          rd.wake(); dm.wasRagdoll = true;
        }
      } else {
        // 쓰러진 더미: 부활/새 더미
        dm.corpseT += dt;
        if (dm.koTimer > 0) {
          dm.koTimer -= dt;
          if (dm.koTimer <= 0 && this.autoRespawn) this._respawnDummy(dm);
        }
      }
    }

    this._updateHazards(dt);
    this._updateHero(dt); // v12: 히어로 스킬 시퀀스(공중 콤보·차징 등) — 플레이어 위치를 먼저 갱신
    this._updatePlayer(dt);
    this._updateAI(dt);
    // ── v6: 특수 인물 · 헬기 · 지명수배 · 공룡 · 열쇠 ──
    this._updateAgents(dt);
    this._updateHelis(dt);
    this._updateWanted(dt);
    this._updateDinos(dt);
    this._updatePets(dt);
    this._updateUtChars(dt); // v13: 언더테일 캐릭터 이동·스킬 시전
    this._updateKeys(dt);
    this._updateGuardQueue(dt);
    // v9: 버린 총 물리·줍기 · 총 줍기 배정
    this._updateDroppedWeapons(dt);
    this._updateWeaponClaim(dt);
  }

  _respawnDummy(oldDm) {
    const idx = this.dummies.indexOf(oldDm);
    if (idx < 0) return;
    const pl = this.player;
    const pts = ((oldDm.city || this.stage.cityStage) && this.layout.citySpawns && this.layout.citySpawns.length) ? this.layout.citySpawns : this.layout.spawns;
    // 후보 전체를 섞어 훑으며 플레이어·다른 더미에게서 떨어진 곳 위주로 고른다 (28마리에서도 자리를 찾기 쉽게)
    const order = pts.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = (this.rng() * (i + 1)) | 0; const t = order[i]; order[i] = order[j]; order[j] = t; }
    let pick = null, bestScore = -1;
    for (const p of order) {
      const dp = Math.hypot(p.x - pl.x, p.z - pl.z);
      if (dp < 9) continue;
      let near = Infinity;
      for (const od of this.dummies) {
        if (od === oldDm || !od.alive) continue;
        const d = Math.hypot(od.ai.x - p.x, od.ai.z - p.z);
        if (d < near) near = d;
      }
      if (near < 3.2) continue;
      const score = Math.min(dp, 44) + Math.min(near, 12) * 1.5 + this.rng() * 8;
      if (score > bestScore) { bestScore = score; pick = p; }
    }
    // 여유 자리가 없으면 플레이어와 가장 먼 후보로
    if (!pick) pick = order.reduce((a, b) => (Math.hypot(b.x - pl.x, b.z - pl.z) > Math.hypot(a.x - pl.x, a.z - pl.z) ? b : a), order[0]) || { x: 0, z: 0 };
    const res = resolveCircle(pick.x + (this.rng() - 0.5) * 1.5, pick.z + (this.rng() - 0.5) * 1.5, 0.6, this.obstacles, this.stage.halfX - 1, this.stage.halfZ - 1);
    this.events.push({ type: 'remove', id: oldDm.id, x: res.x, z: res.z, respawn: true });
    const dm = this._freshDummy(res.x, res.z, { drop: true, city: !!oldDm.city || !!this.stage.cityStage });
    this.dummies[idx] = dm;
    this.events.push({ type: 'spawn', id: dm.id, x: res.x, z: res.z, skinId: dm.skinId, drop: true, respawn: true, city: dm.city, medieval: dm.medieval, armor: dm.armorIdx, mounted: dm.mounted, horse: dm.horseColor });
  }

  // ── 프레임 스텝 ──────────────────────────────────────────────
  // v11: 피격 흔들림(jolt) 포즈 옵션 — 남은 시간이 있을 때만 넘긴다
  _joltOf(dm) {
    if (!(dm.joltT > 0) || !(dm.joltAmt > 0.01)) return undefined;
    return { t: dm.joltT / (dm.joltDur || 0.28), amt: dm.joltAmt, f: dm.joltF || 1, s: dm.joltS || 0 };
  }

  step(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP_DT && steps < 8) {
      this.acc -= STEP_DT;
      steps++;
      this._substep(STEP_DT);
    }
    if (steps === 8) this.acc = 0;
    this._status(dt);
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }
}
