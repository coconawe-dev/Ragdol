// RAGDOL — 게임 설정, 무기·더미·맵 정의, 부상 규칙, 세이브/경제 로직 (three.js 의존 없음)

export const SAVE_KEY = 'ragdol_save_v1';
export const SAVE_VERSION = 2;
export const START_COINS = 150;

// ── 더미 스킨 ──────────────────────────────────────────────
export const SKINS = {
  crash: {
    id: 'crash', name: '크래시 더미', emoji: '🧍', hp: 100, coinMult: 1.0, price: 0,
    body: '#ffc233', joint: '#2d3142', pad: '#ff6b35', accent: '#ffffff',
    desc: '표준 테스트 더미 · 균형 잡힌 체력과 코인',
  },
  wood: {
    id: 'wood', name: '나무 더미', emoji: '🪵', hp: 135, coinMult: 1.25, price: 0,
    body: '#b07a45', joint: '#6b4423', pad: '#8a5a2b', accent: '#f1d7a8',
    desc: '단단한 나무 훈련 인형 · 코인 +25%',
  },
  gold: {
    id: 'gold', name: '골드 더미', emoji: '👑', hp: 95, coinMult: 3.0, price: 500,
    body: '#ffd24a', joint: '#b8860b', pad: '#ffb300', accent: '#fff8d6',
    desc: '반짝이는 황금 더미 · 코인 3배!',
  },
  robot: {
    id: 'robot', name: '강화 로봇', emoji: '🤖', hp: 340, coinMult: 2.0, price: 900,
    body: '#b8c2d0', joint: '#394152', pad: '#22d3ee', accent: '#22d3ee',
    desc: '두꺼운 장갑 로봇 · 체력 340 · 코인 2배',
  },
};
export const SKIN_IDS = Object.keys(SKINS);
export const FREE_SKINS = SKIN_IDS.filter((id) => SKINS[id].price === 0);

// 플레이어(주인공) 외형 — 상점 판매 스킨 아님
export const HERO_SKIN = {
  id: 'hero', name: '주인공', emoji: '🧑', hp: 100, coinMult: 1, price: 0,
  body: '#4f8ef7', joint: '#1e2a44', pad: '#ffd23f', accent: '#ffffff',
  desc: '공원을 누비는 주인공',
};
export const SKIN_LOOKS = { ...SKINS, hero: HERO_SKIN };

// ── 무기·도구 17종 ─────────────────────────────────────────
// kind: 'grab' | 'instant' | 'beam' | 'projectile' | 'place' | 'sky' | 'heal'
export const WEAPONS = [
  {
    id: 'grab', emoji: '✋', name: '잡기/던지기', short: '잡기', price: 0, kind: 'grab', cooldown: 0,
    range: 5.0,
    desc: '더미를 꾹 잡아 휘두르고 던지기 · 우클릭/점프 버튼으로 강하게 던지기',
  },
  {
    id: 'punch', emoji: '👊', name: '주먹 펀치', short: '펀치', price: 0, kind: 'instant', cooldown: 0.15,
    damage: 11, impulse: 11, up: 3.0, radius: 0.5, shake: 0.22, hitstop: 0.028, fov: 0.9, swing: 0.16, contact: 0.055,
    range: 2.25, cone: 0.8, maxTargets: 2,
    desc: '빠르고 경쾌한 잽! 연타로 콤보를 쌓으세요',
  },
  {
    id: 'hammer', emoji: '🔨', name: '나무 망치', short: '망치', price: 0, kind: 'instant', cooldown: 0.42,
    damage: 25, impulse: 22, up: 8.0, radius: 0.65, shake: 0.5, hitstop: 0.06, fov: 1.6, swing: 0.3, contact: 0.115,
    range: 2.55, cone: 0.85, maxTargets: 3,
    desc: '묵직한 내려찍기 · 큰 충격과 파편 · 머리 강타 시 기절',
  },
  {
    id: 'bat', emoji: '⚾', name: '야구 배트', short: '배트', price: 0, kind: 'instant', cooldown: 0.36,
    damage: 18, impulse: 32, up: 16.0, radius: 0.7, shake: 0.42, hitstop: 0.055, fov: 1.4, swing: 0.26, contact: 0.095,
    range: 2.9, cone: 1.1, maxTargets: 4,
    desc: '홈런 스윕! 여러 더미를 한꺼번에 멀리 날려 보내기',
  },
  {
    id: 'katana', emoji: '🗡️', name: '카타나', short: '카타나', price: 320, kind: 'instant', cooldown: 0.2,
    damage: 20, impulse: 14, up: 4.0, radius: 0.7, shake: 0.28, hitstop: 0.035, fov: 1.2, swing: 0.2, contact: 0.05,
    range: 2.85, cone: 0.95, maxTargets: 3, slash: true,
    desc: '날렵한 연속 베기 · 번쩍이는 참격 이펙트',
  },
  {
    id: 'bomb', emoji: '💣', name: '폭탄', short: '폭탄', price: 200, kind: 'projectile', cooldown: 0.42,
    damage: 50, radius: 2.9, impulse: 30, shake: 0.8, hitstop: 0.07, fov: 3, flight: 0.72, fuse: 0.5, expSize: 1.0,
    desc: '포물선으로 날아가 쾅! 범위 폭발',
  },
  {
    id: 'dynamite', emoji: '🧨', name: '다이너마이트', short: '다이너마이트', price: 330, kind: 'place', cooldown: 0.2,
    damage: 62, radius: 3.2, impulse: 34, shake: 0.85, hitstop: 0.075, fov: 3.2, fuse: 1.7, expSize: 1.1,
    desc: '여러 개를 놓고 연쇄 폭발!',
  },
  {
    id: 'shuriken', emoji: '🔪', name: '칼/수리검', short: '수리검', price: 260, kind: 'projectile', cooldown: 0.15,
    damage: 15, impulse: 8, radius: 0.42, shake: 0.18, hitstop: 0.025, fov: 0.7, speed: 46, life: 2.2,
    desc: '빠르게 날아가 더미에 박히는 투척 무기',
  },
  {
    id: 'taser', emoji: '⚡', name: '전기 충격기', short: '전기', price: 380, kind: 'beam', cooldown: 0,
    dps: 30, range: 15, shake: 0.1, desc: '지직거리는 번개로 더미를 경련시키기',
  },
  {
    id: 'freeze', emoji: '🧊', name: '냉동 광선', short: '냉동', price: 450, kind: 'beam', cooldown: 0,
    freezeRate: 0.62, dps: 5, range: 15, desc: '얼려서 꽁꽁! 얼어붙은 더미는 한 방에 산산조각',
  },
  {
    id: 'flame', emoji: '🔥', name: '화염 방사기', short: '화염', price: 520, kind: 'beam', cooldown: 0,
    dps: 34, burnDps: 12, burnTime: 3.4, shake: 0.08, range: 5.2, cone: 0.42,
    desc: '활활! 불을 붙여 계속 타오르게 하기',
  },
  {
    id: 'gun', emoji: '🔫', name: '권총/샷건', short: '샷건', price: 380, kind: 'instant', cooldown: 0.22,
    damage: 28, impulse: 18, up: 3.0, radius: 0.5, shake: 0.3, hitstop: 0.035, fov: 1.5, swing: 0.2, contact: 0.015,
    range: 42, hitscan: true,
    desc: '호쾌한 총성과 함께 강력한 한 방',
  },
  {
    id: 'railgun', emoji: '🎯', name: '스나이퍼 레일건', short: '레일건', price: 720, kind: 'instant', cooldown: 0.8,
    damage: 75, impulse: 24, up: 3.5, radius: 0.6, shake: 0.55, hitstop: 0.06, fov: 2.6, swing: 0.22, contact: 0.02,
    range: 60, pierceRadius: 0.55, maxPierce: 4, hitscan: true, rail: true,
    desc: '강력한 관통 레이저! 일직선 위의 여러 더미를 꿰뚫기',
  },
  {
    id: 'blackhole', emoji: '🌀', name: '블랙홀', short: '블랙홀', price: 760, kind: 'place', cooldown: 3.4,
    damage: 55, radius: 3.8, impulse: 38, shake: 0.9, hitstop: 0.06, fov: 3.4, duration: 3.0, expSize: 1.15,
    attract: { strength: 78, spin: 5.4, radius: 12 },
    desc: '모든 것을 빨아들였다가 강력하게 뿜어내는 특이점',
  },
  {
    id: 'meteor', emoji: '☄️', name: '운석', short: '운석', price: 900, kind: 'sky', cooldown: 2.8,
    damage: 118, radius: 4.3, impulse: 44, shake: 1.25, hitstop: 0.1, fov: 4.5, expSize: 1.35, fall: 0.72,
    desc: '하늘에서 떨어지는 거대 운석! 초대형 폭발',
  },
  {
    id: 'rocket', emoji: '🚀', name: '로켓 발사기', short: '로켓', price: 650, kind: 'projectile', cooldown: 0.85,
    damage: 66, radius: 3.3, impulse: 37, shake: 0.9, hitstop: 0.07, fov: 3.2, speed: 20, expSize: 1.15,
    desc: '연기 궤적을 그리며 날아가 펑!',
  },
  {
    id: 'medkit', emoji: '🩹', name: '구급상자', short: '구급상자', price: 0, kind: 'heal', cooldown: 0.7,
    heal: 45, range: 3.4, cone: 0.9,
    desc: '다친 더미를 치료하고 일으켜 세우기 · 쓰러진 더미도 부활',
  },
];
export const WEAPON_IDS = WEAPONS.map((w) => w.id);
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const FREE_WEAPONS = WEAPONS.filter((w) => w.price === 0).map((w) => w.id);

// ── 맵(스테이지) — 기본 진입 맵은 공원 ─────────────────────
export const STAGES = {
  park: {
    id: 'park', name: '공원', emoji: '🌳', gravity: 18, halfX: 36, halfZ: 36, height: 20,
    bounce: 0.3, friction: 0.46, sky: 0x9fd4f5, fog: 0xcfe8fa, dummyCount: 10, open: true,
    desc: '넓은 잔디밭·분수대·산책로가 있는 햇살 가득한 공원 (72m × 72m) · 더미 10마리',
  },
  lab: {
    id: 'lab', name: '테스트 실험실', emoji: '🧪', gravity: 18, halfX: 5.2, halfZ: 5.2, height: 6.4,
    bounce: 0.34, friction: 0.42, sky: 0xdfe9f5, fog: 0xdfe9f5, dummyCount: 4,
    desc: '밝고 깨끗한 표준 실험실 · 더미 4마리',
  },
  arena: {
    id: 'arena', name: '철골 아레나', emoji: '🏟️', gravity: 18, halfX: 6.2, halfZ: 6.2, height: 7.4,
    bounce: 0.42, friction: 0.36, sky: 0x0d1117, fog: 0x0d1117, dummyCount: 4,
    desc: '거친 철골 돔 · 탄성 높은 바닥 · 더미 4마리',
  },
  space: {
    id: 'space', name: '우주기지', emoji: '🪐', gravity: 5.5, halfX: 5.8, halfZ: 5.8, height: 9.5,
    bounce: 0.52, friction: 0.3, sky: 0x03040c, fog: 0x03040c, dummyCount: 3,
    desc: '저중력! 더미가 둥둥 떠다녀요 · 더미 3마리',
  },
};
export const STAGE_IDS = Object.keys(STAGES);
export const DEFAULT_STAGE = 'park';

// ── 플레이어(사람) 이동 설정 ────────────────────────────────
export const PLAYER = {
  speed: 5.2, accel: 40, airAccel: 16, jumpVel: 7.6, gravity: 18,
  radius: 0.38, height: 1.78,
};

// ── 부위별 체력 / 부상 단계 ─────────────────────────────────
// 상태: normal → bruised(타박) → fractured(골절) → destroyed(파손·분리)
export const PART_ORDER = ['head', 'body', 'armL', 'armR', 'legL', 'legR'];
export const PART_HP = { head: 44, body: 150, armL: 40, armR: 40, legL: 56, legR: 56 };
export const INJURY = { bruise: 0.35, fracture: 0.7, destroyed: 1.0 };
export const PART_STATE_LABEL = { normal: '정상', bruised: '타박', fractured: '골절', destroyed: '파손' };
export const ZONE_MULT = { head: 1.45, body: 1.0, armL: 0.82, armR: 0.82, legL: 0.9, legR: 0.9 };
export const PART_LABEL = {
  head: '머리', body: '몸통', armL: '왼팔', armR: '오른팔', legL: '왼다리', legR: '오른다리',
};

// ── 재해 이벤트 ─────────────────────────────────────────────
export const DISASTERS = {
  tornado: {
    id: 'tornado', emoji: '🌪️', name: '토네이도', duration: 7.0, radius: 14.0,
    pull: 22, spin: 34, lift: 55, cooldown: 4,
    desc: '공원을 누비는 거대한 회오리! 더미들을 빙글빙글 빨아 올렸다가 내던집니다',
  },
  meteor: {
    id: 'meteor', emoji: '☄️', name: '운석 비', count: 8, cooldown: 4,
    desc: '하늘에서 운석이 줄줄이 연속 낙하!',
  },
  blackhole: {
    id: 'blackhole', emoji: '🕳️', name: '초대형 블랙홀', duration: 4.5, strength: 115, radius: 26,
    pullAccel: 26, spin: 5.5, expRadius: 8.0, damage: 70, impulse: 46, cooldown: 4,
    desc: '공원 중앙에 열린 초대형 특이점 · 모든 더미를 흡입한 뒤 대폭발',
  },
};
export const DISASTER_IDS = Object.keys(DISASTERS);
export const DISASTER_LOCK = 2.0; // 재해 연속 사용 최소 간격(초)

// ── 더미 말풍선 ─────────────────────────────────────────────
export const SAY_LINES = {
  pain: ['아야!', '아앗!', '으악!', '아파!', '윽!', '앗!'],
  flee: ['으악!', '도망쳐!', '앗!', '살려줘!', '으아아!', '튀어!'],
  faint: ['기절...', '으윽...', '눈앞이...'],
  leg: ['내 다리!', '다리가!', '으윽, 다리...'],
  arm: ['내 팔!', '팔이!', '아악, 팔!'],
  head: ['내 머리!', '아파!', '머리가...'],
  burn: ['뜨거워!', '불이야!', '아야!'],
  thaw: ['살았다...', '으... 춥다...'],
  wake: ['크윽...', '아직 살아있어!', '어질어질...'],
  tornado: ['으악! 회오리다!', '날아가!', '살려줘!'],
  meteor: ['하늘을 봐!', '으악! 운석!', '피해!'],
};

// ── 콤보 / 코인 경제 ─────────────────────────────────────────
export const COMBO_WINDOW = 2.4; // 초
export function comboMult(combo) {
  if (!Number.isFinite(combo) || combo <= 1) return 1;
  return 1 + Math.min(2.0, Math.floor(combo / 5) * 0.25);
}
export function coinGain(damage, combo = 1, skinCoinMult = 1) {
  if (!(damage > 0)) return 0;
  return Math.max(1, Math.round(damage * 0.36 * comboMult(combo) * skinCoinMult));
}
export function koReward(skinDef) {
  const s = typeof skinDef === 'string' ? SKINS[skinDef] : skinDef;
  const mult = s ? s.coinMult : 1;
  return Math.round(55 * mult);
}

// ── 세이브 ───────────────────────────────────────────────────
export function defaultSave() {
  return {
    v: SAVE_VERSION,
    coins: START_COINS,
    unlocked: [...FREE_WEAPONS],
    skinsUnlocked: [...FREE_SKINS],
    skin: 'crash',
    stage: DEFAULT_STAGE,
    kills: 0,
    totalDamage: 0,
    bestCombo: 0,
    mute: false,
    seenHint: false,
  };
}

export function sanitizeSave(raw) {
  const base = defaultSave();
  let src = raw;
  if (typeof raw === 'string') {
    try { src = JSON.parse(raw); } catch { src = null; }
  }
  if (!src || typeof src !== 'object') return base;
  const out = { ...base };
  out.coins = Number.isFinite(+src.coins) ? Math.max(0, Math.floor(+src.coins)) : base.coins;
  out.kills = Number.isFinite(+src.kills) ? Math.max(0, Math.floor(+src.kills)) : 0;
  out.totalDamage = Number.isFinite(+src.totalDamage) ? Math.max(0, Math.round(+src.totalDamage)) : 0;
  out.bestCombo = Number.isFinite(+src.bestCombo) ? Math.max(0, Math.floor(+src.bestCombo)) : 0;
  out.mute = !!src.mute;
  out.seenHint = !!src.seenHint;
  const unlocked = new Set(FREE_WEAPONS);
  if (Array.isArray(src.unlocked)) for (const id of src.unlocked) if (WEAPON_BY_ID[id]) unlocked.add(id);
  out.unlocked = WEAPON_IDS.filter((id) => unlocked.has(id));
  const skins = new Set(FREE_SKINS);
  if (Array.isArray(src.skinsUnlocked)) for (const id of src.skinsUnlocked) if (SKINS[id]) skins.add(id);
  out.skinsUnlocked = SKIN_IDS.filter((id) => skins.has(id));
  out.skin = out.skinsUnlocked.includes(src.skin) ? src.skin : 'crash';
  // 구버전(v1) 세이브의 방(실험실 등)은 새 기본 맵인 공원으로 이전한다
  const ver = Number.isFinite(+src.v) ? +src.v : 1;
  if (ver < SAVE_VERSION) out.stage = DEFAULT_STAGE;
  else out.stage = STAGES[src.stage] ? src.stage : DEFAULT_STAGE;
  return out;
}

export function saveToString(save) {
  return JSON.stringify(save);
}

export function buyWeapon(save, id) {
  const w = WEAPON_BY_ID[id];
  if (!w) return { ok: false, reason: 'unknown' };
  if (save.unlocked.includes(id)) return { ok: false, reason: 'owned' };
  if (save.coins < w.price) return { ok: false, reason: 'poor', need: w.price - save.coins };
  save.coins -= w.price;
  save.unlocked = WEAPON_IDS.filter((x) => x === id || save.unlocked.includes(x));
  return { ok: true, item: w, spent: w.price };
}

export function buySkin(save, id) {
  const s = SKINS[id];
  if (!s) return { ok: false, reason: 'unknown' };
  if (save.skinsUnlocked.includes(id)) return { ok: false, reason: 'owned' };
  if (save.coins < s.price) return { ok: false, reason: 'poor', need: s.price - save.coins };
  save.coins -= s.price;
  save.skinsUnlocked = SKIN_IDS.filter((x) => x === id || save.skinsUnlocked.includes(x));
  if (save.skin === id) save.skin = id;
  return { ok: true, item: s, spent: s.price };
}

export function selectSkin(save, id) {
  if (!SKINS[id] || !save.skinsUnlocked.includes(id)) return false;
  save.skin = id;
  return true;
}
export function selectStage(save, id) {
  if (!STAGES[id]) return false;
  save.stage = id;
  return true;
}
