// RAGDOL — 게임 설정, 무기·더미·스테이지 정의, 세이브/경제 로직 (three.js 의존 없음)

export const SAVE_KEY = 'ragdol_save_v1';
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

// ── 무기·도구 14종 ─────────────────────────────────────────
// kind: 'grab' | 'instant' | 'beam' | 'projectile' | 'place' | 'sky'
export const WEAPONS = [
  {
    id: 'grab', emoji: '✋', name: '잡기/던지기', short: '잡기', price: 0, kind: 'grab', cooldown: 0,
    desc: '부위를 꾹 잡아 휘두르고 벽·바닥에 내동댕이치기',
  },
  {
    id: 'punch', emoji: '👊', name: '주먹 펀치', short: '펀치', price: 0, kind: 'instant', cooldown: 0.14,
    damage: 11, impulse: 11, up: 3.0, radius: 0.5, shake: 0.22, hitstop: 0.028, fov: 0.9, swing: 0.16, contact: 0.055,
    desc: '빠르고 경쾌한 잽! 연타로 콤보를 쌓으세요',
  },
  {
    id: 'hammer', emoji: '🔨', name: '나무 망치', short: '망치', price: 0, kind: 'instant', cooldown: 0.4,
    damage: 25, impulse: 22, up: 8.0, radius: 0.65, shake: 0.5, hitstop: 0.06, fov: 1.6, swing: 0.3, contact: 0.115,
    desc: '묵직한 내려찍기 · 큰 충격과 파편',
  },
  {
    id: 'bat', emoji: '⚾', name: '야구 배트', short: '배트', price: 0, kind: 'instant', cooldown: 0.36,
    damage: 18, impulse: 32, up: 16.0, radius: 0.7, shake: 0.42, hitstop: 0.055, fov: 1.4, swing: 0.26, contact: 0.095,
    desc: '홈런 스윙! 더미를 멀리 날려 보내기',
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
    damage: 15, impulse: 8, radius: 0.42, shake: 0.18, hitstop: 0.025, fov: 0.7, speed: 46,
    desc: '빠르게 날아가 더미에 박히는 투척 무기',
  },
  {
    id: 'taser', emoji: '⚡', name: '전기 충격기', short: '전기', price: 380, kind: 'beam', cooldown: 0,
    dps: 30, shake: 0.1, desc: '지직거리는 번개로 더미를 경련시키기',
  },
  {
    id: 'freeze', emoji: '🧊', name: '냉동 광선', short: '냉동', price: 450, kind: 'beam', cooldown: 0,
    freezeRate: 0.62, dps: 5, desc: '얼려서 꽁꽁! 얼어붙은 더미는 한 방에 산산조각',
  },
  {
    id: 'flame', emoji: '🔥', name: '화염 방사기', short: '화염', price: 520, kind: 'beam', cooldown: 0,
    dps: 34, burnDps: 12, burnTime: 3.4, shake: 0.08, desc: '활활! 불을 붙여 계속 타오르게 하기',
  },
  {
    id: 'gun', emoji: '🔫', name: '권총/샷건', short: '샷건', price: 380, kind: 'instant', cooldown: 0.22,
    damage: 28, impulse: 18, up: 3.0, radius: 0.5, shake: 0.3, hitstop: 0.035, fov: 1.5, swing: 0.2, contact: 0.015,
    desc: '호쾌한 총성과 함께 강력한 한 방',
  },
  {
    id: 'blackhole', emoji: '🌀', name: '블랙홀', short: '블랙홀', price: 760, kind: 'place', cooldown: 3.4,
    damage: 55, radius: 3.8, impulse: 38, shake: 0.9, hitstop: 0.06, fov: 3.4, duration: 3.0, expSize: 1.15,
    desc: '모든 것을 빨아들였다가 강력하게 뿜어내는 특이점',
  },
  {
    id: 'meteor', emoji: '☄️', name: '운석', short: '운석', price: 900, kind: 'sky', cooldown: 2.8,
    damage: 118, radius: 4.3, impulse: 44, shake: 1.25, hitstop: 0.1, fov: 4.5, expSize: 1.35,
    desc: '우주에서 떨어지는 거대 운석! 초대형 폭발',
  },
  {
    id: 'rocket', emoji: '🚀', name: '로켓 발사기', short: '로켓', price: 650, kind: 'projectile', cooldown: 0.85,
    damage: 66, radius: 3.3, impulse: 37, shake: 0.9, hitstop: 0.07, fov: 3.2, speed: 17, expSize: 1.15,
    desc: '연기 궤적을 그리며 날아가 펑!',
  },
];
export const WEAPON_IDS = WEAPONS.map((w) => w.id);
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const FREE_WEAPONS = WEAPONS.filter((w) => w.price === 0).map((w) => w.id);

// ── 스테이지(방) ───────────────────────────────────────────
export const STAGES = {
  lab: {
    id: 'lab', name: '테스트 실험실', emoji: '🧪', gravity: 18, halfX: 5.2, halfZ: 5.2, height: 6.4,
    bounce: 0.34, friction: 0.42, sky: 0xdfe9f5, fog: 0xdfe9f5, desc: '밝고 깨끗한 표준 실험실 · 기본 중력',
  },
  arena: {
    id: 'arena', name: '철골 아레나', emoji: '🏟️', gravity: 18, halfX: 6.2, halfZ: 6.2, height: 7.4,
    bounce: 0.42, friction: 0.36, sky: 0x0d1117, fog: 0x0d1117, desc: '거친 철골 돔 · 탄성 높은 바닥',
  },
  space: {
    id: 'space', name: '우주기지', emoji: '🪐', gravity: 5.5, halfX: 5.8, halfZ: 5.8, height: 9.5,
    bounce: 0.52, friction: 0.3, sky: 0x03040c, fog: 0x03040c, desc: '저중력! 더미가 둥둥 떠다녀요',
  },
};
export const STAGE_IDS = Object.keys(STAGES);

// ── 부위별 파손 내구도 / 부위 배율 ──────────────────────────
export const PART_HP = { head: 44, armL: 40, armR: 40, legL: 56, legR: 56 };
export const ZONE_MULT = { head: 1.45, body: 1.0, armL: 0.82, armR: 0.82, legL: 0.9, legR: 0.9 };
export const PART_LABEL = {
  head: '머리', body: '몸통', armL: '왼팔', armR: '오른팔', legL: '왼다리', legR: '오른다리',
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
    v: 1,
    coins: START_COINS,
    unlocked: [...FREE_WEAPONS],
    skinsUnlocked: [...FREE_SKINS],
    skin: 'crash',
    stage: 'lab',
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
  out.stage = STAGES[src.stage] ? src.stage : 'lab';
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
