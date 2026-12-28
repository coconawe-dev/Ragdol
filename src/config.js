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
// ── 특수 인물 외형 (상점 판매 스킨 아님 — 경찰·군인·의사·보안요원 등 내부용) ──
// style: 모자·헬멧·조끼 등 머리/몸통 장식을 결정한다 (models.js dummyTemplate)
export const EXTRA_LOOKS = {
  police: {
    id: 'police', name: '경찰', emoji: '👮', hp: 110, coinMult: 0.5, style: 'police',
    body: '#27428f', joint: '#16264f', pad: '#1b2f66', accent: '#ffd23f',
  },
  swat: {
    id: 'swat', name: '특수경찰', emoji: '🚓', hp: 220, coinMult: 0.6, style: 'swat',
    body: '#23272f', joint: '#15181d', pad: '#12151a', accent: '#9aa4b2',
  },
  soldier: {
    id: 'soldier', name: '군인', emoji: '🎖️', hp: 180, coinMult: 0.6, style: 'soldier',
    body: '#566a3e', joint: '#3c4a2b', pad: '#3f4f2e', accent: '#d9c98a',
  },
  special: {
    id: 'special', name: '특수부대', emoji: '🥷', hp: 260, coinMult: 0.7, style: 'special',
    body: '#2b2e35', joint: '#17191d', pad: '#1c1f24', accent: '#7ef0a0',
  },
  usforce: {
    id: 'usforce', name: '특수미군부대', emoji: '🦅', hp: 340, coinMult: 0.9, style: 'usforce',
    body: '#b59a6a', joint: '#7d6643', pad: '#8a7346', accent: '#c8102e',
  },
  doctor: {
    id: 'doctor', name: '의사', emoji: '👨‍⚕️', hp: 80, coinMult: 0.3, style: 'doctor',
    body: '#f1f5f9', joint: '#cbd5e1', pad: '#dbe4ec', accent: '#e11d48',
  },
  security: {
    id: 'security', name: '보안요원', emoji: '🛡️', hp: 130, coinMult: 0.6, style: 'security',
    body: '#3b414b', joint: '#20242b', pad: '#2a2f37', accent: '#fbbf24',
  },
};
export const SKIN_LOOKS = { ...SKINS, hero: HERO_SKIN, ...EXTRA_LOOKS };

// ── 카메라 시점 각도 제한 ─────────────────────────────────────
// pitch>0 = 아래를 내려다봄, pitch<0 = 위를 올려다봄. 위로는 180°(π)까지 돌려 머리 위를 지나 뒤쪽을 볼 수 있다.
export const CAMERA_PITCH = { min: -Math.PI, max: 1.12 };

// ── 무기·도구 18종 ─────────────────────────────────────────
// kind: 'grab' | 'instant' | 'beam' | 'projectile' | 'place' | 'sky' | 'heal'
// hitscan 총기: pellets(산탄 수) · spread(집탄 반경 rad) · adsSpread(조준 시 집탄 반경) · ads:{ fov }(조준 FOV) · auto(누르고 있으면 연사)
// v17: ads:{ fov } · adsKick(조준 중 상향 반동 rad)은 투사체 석궁(crossbow)도 지원
export const WEAPONS = [
  {
    id: 'grab', emoji: '✋', name: '잡기/던지기', short: '잡기', price: 0, kind: 'grab', cooldown: 0, cat: 'melee',
    range: 5.0,
    desc: '더미를 꾹 잡아 휘두르고 던지기 · 우클릭/점프 버튼으로 강하게 던지기',
  },
  {
    id: 'punch', emoji: '👊', name: '주먹 펀치', short: '펀치', price: 0, kind: 'instant', cooldown: 0.15, cat: 'melee',
    damage: 11, impulse: 11, up: 3.0, radius: 0.5, shake: 0.22, hitstop: 0.028, fov: 0.9, swing: 0.16, contact: 0.055,
    range: 2.25, cone: 0.8, maxTargets: 2,
    desc: '빠르고 경쾌한 잽! 연타로 콤보를 쌓으세요',
  },
  {
    id: 'hammer', emoji: '🔨', name: '나무 망치', short: '망치', price: 0, kind: 'instant', cooldown: 0.42, cat: 'melee',
    damage: 25, impulse: 22, up: 8.0, radius: 0.65, shake: 0.5, hitstop: 0.06, fov: 1.6, swing: 0.3, contact: 0.115,
    range: 2.55, cone: 0.85, maxTargets: 3,
    desc: '묵직한 내려찍기 · 큰 충격과 파편 · 머리 강타 시 기절',
  },
  {
    id: 'bat', emoji: '⚾', name: '야구 배트', short: '배트', price: 0, kind: 'instant', cooldown: 0.36, cat: 'melee',
    damage: 18, impulse: 32, up: 16.0, radius: 0.7, shake: 0.42, hitstop: 0.055, fov: 1.4, swing: 0.26, contact: 0.095,
    range: 2.9, cone: 1.1, maxTargets: 4,
    desc: '홈런 스윕! 여러 더미를 한꺼번에 멀리 날려 보내기',
  },
  {
    id: 'katana', emoji: '🗡️', name: '카타나', short: '카타나', price: 320, kind: 'instant', cooldown: 0.2, cat: 'melee',
    damage: 20, impulse: 14, up: 4.0, radius: 0.7, shake: 0.28, hitstop: 0.035, fov: 1.2, swing: 0.2, contact: 0.05,
    range: 2.85, cone: 0.95, maxTargets: 3, slash: true, dismember: true, // 맞은 부위(머리·팔·다리)를 베어 낸다
    desc: '날렵한 연속 베기 · 맞은 부위(머리·팔·다리)를 깔끔하게 절단 · 약한 넉백이라 팔이 잘려도 서서 움직임',
  },
  {
    id: 'bomb', emoji: '💣', name: '폭탄', short: '폭탄', price: 200, kind: 'projectile', cooldown: 0.42, cat: 'blast',
    damage: 50, radius: 2.9, impulse: 30, shake: 0.8, hitstop: 0.07, fov: 3, flight: 0.72, fuse: 0.5, expSize: 1.0,
    desc: '포물선으로 날아가 쾅! 범위 폭발',
  },
  {
    id: 'dynamite', emoji: '🧨', name: '다이너마이트', short: '다이너마이트', price: 330, kind: 'place', cooldown: 0.2, cat: 'blast',
    damage: 62, radius: 3.2, impulse: 34, shake: 0.85, hitstop: 0.075, fov: 3.2, fuse: 1.7, expSize: 1.1,
    desc: '여러 개를 놓고 연쇄 폭발!',
  },
  {
    id: 'shuriken', emoji: '🔪', name: '칼/수리검', short: '수리검', price: 260, kind: 'projectile', cooldown: 0.15, cat: 'melee',
    damage: 15, impulse: 8, radius: 0.42, shake: 0.18, hitstop: 0.025, fov: 0.7, speed: 46, life: 2.2,
    desc: '빠르게 날아가 더미에 박히는 투척 무기',
  },
  {
    id: 'taser', emoji: '⚡', name: '전기 충격기', short: '전기', price: 380, kind: 'beam', cooldown: 0, cat: 'special',
    dps: 30, range: 15, shake: 0.1, desc: '지직거리는 번개로 더미를 경련시키기',
  },
  {
    id: 'freeze', emoji: '🧊', name: '냉동 광선', short: '냉동', price: 450, kind: 'beam', cooldown: 0, cat: 'special',
    freezeRate: 0.62, dps: 5, range: 15, desc: '얼려서 꽁꽁! 얼어붙은 더미는 한 방에 산산조각',
  },
  {
    id: 'flame', emoji: '🔥', name: '화염 방사기', short: '화염', price: 520, kind: 'beam', cooldown: 0, cat: 'special',
    dps: 34, burnDps: 12, burnTime: 3.4, shake: 0.08, range: 5.2, cone: 0.42,
    desc: '활활! 불을 붙여 계속 타오르게 하기',
  },
  {
    id: 'gun', emoji: '🔫', name: '샷건', short: '샷건', price: 380, kind: 'instant', cooldown: 0.62, cat: 'gun',
    damage: 13, pellets: 8, spread: 0.105, adsSpread: 0.05, falloff: 0.45, pelletExpand: 1.28,
    impulse: 4.2, up: 1.1, radius: 0.4, shake: 0.68, hitstop: 0.065, fov: 2.4, swing: 0.24, contact: 0.015,
    range: 26, hitscan: true, ads: { fov: 48 }, adsKick: 0.092, topple: true, // 샷건 산탄은 한 방에 여럿 맞아 넘어뜨린다 · 조준 중 반동: 시선이 위로 크게 (약 5.3°)
    desc: '산탄 8발이 부채꼴로 퍼지는 샷건! 근거리 폭딜 · 조준하면 탄 퍼짐이 좁아짐 · 조준 사격 시 화면이 위로 크게 튀어 오름',
  },
  {
    id: 'ar', emoji: '🪖', name: '돌격소총', short: '소총', price: 560, kind: 'instant', cooldown: 0.105, cat: 'gun',
    damage: 11, impulse: 5.5, up: 1.2, radius: 0.4, shake: 0.14, hitstop: 0.018, fov: 0.7, swing: 0.11, contact: 0.012,
    range: 46, hitscan: true, auto: true, spread: 0.032, adsSpread: 0.0085, ads: { fov: 44 }, adsKick: 0.012, // 조준 중 반동: 발당 아주 살짝 (약 0.7°)
    desc: '누르고 있으면 풀오토 연사! 조준(ADS)으로 집탄률을 높이세요',
  },
  {
    id: 'railgun', emoji: '🎯', name: '스나이퍼 레일건', short: '레일건', price: 720, kind: 'instant', cooldown: 0.8, cat: 'gun',
    damage: 75, impulse: 24, up: 3.5, radius: 0.6, shake: 0.55, hitstop: 0.06, fov: 2.6, swing: 0.22, contact: 0.02,
    range: 60, pierceRadius: 0.55, maxPierce: 4, hitscan: true, rail: true, spread: 0, adsSpread: 0, ads: { fov: 26 }, adsKick: 0.105, // 조준 중 반동: 시선이 위로 아주 크게 (약 6°)
    desc: '강력한 관통 레이저! 일직선 위의 여러 더미를 꿰뚫기 · 조준 시 깊게 확대 · 조준 사격 시 화면이 위로 크게 튀어 오름',
  },
  {
    id: 'sniper', emoji: '🎯', name: '저격총', short: '저격', price: 660, kind: 'instant', cooldown: 1.08, cat: 'gun',
    damage: 120, impulse: 46, up: 9, radius: 0.55, shake: 0.95, hitstop: 0.085, fov: 3.4, swing: 0.3, contact: 0.02,
    range: 210, hitscan: true, topple: true, adsKick: 0.115, ads: { fov: 17 }, scope: true, // 조준 사격 시 화면이 크게 튀어 오름 (약 6.6°)
    desc: '정통 실탄 볼트액션 저격총! 조준하면 스코프로 깊게 확대(스코프 오버레이) · 맵 끝까지 한 방 · 헤드샷 특대 데미지 · 조준 사격 시 화면이 크게 튀어 오름',
  },
  {
    id: 'blackhole', emoji: '🌀', name: '블랙홀', short: '블랙홀', price: 760, kind: 'place', cooldown: 3.4, cat: 'blast',
    damage: 55, radius: 3.8, impulse: 38, shake: 0.9, hitstop: 0.06, fov: 3.4, duration: 3.0, expSize: 1.15,
    attract: { strength: 78, spin: 5.4, radius: 12 },
    desc: '모든 것을 빨아들였다가 강력하게 뿜어내는 특이점',
  },
  {
    id: 'meteor', emoji: '☄️', name: '운석', short: '운석', price: 900, kind: 'sky', cooldown: 2.8, cat: 'blast',
    damage: 118, radius: 4.3, impulse: 44, shake: 1.25, hitstop: 0.1, fov: 4.5, expSize: 1.35, fall: 0.72,
    desc: '하늘에서 떨어지는 거대 운석! 초대형 폭발',
  },
  {
    id: 'rocket', emoji: '🚀', name: '로켓 발사기', short: '로켓', price: 650, kind: 'projectile', cooldown: 0.85, cat: 'blast',
    damage: 66, radius: 3.3, impulse: 37, shake: 0.9, hitstop: 0.07, fov: 3.2, speed: 20, expSize: 1.15,
    desc: '연기 궤적을 그리며 날아가 펑!',
  },
  {
    id: 'medkit', emoji: '🩹', name: '구급상자', short: '구급상자', price: 0, kind: 'heal', cooldown: 0.7, cat: 'special',
    heal: 45, range: 3.4, cone: 0.9,
    desc: '다친 더미를 치료하고 일으켜 세우기 · 쓰러진 더미도 부활',
  },
  // ── v8: 개성 있는 신규 무기 10종 ──────────────────────────────
  {
    id: 'chainsaw', emoji: '🪚', name: '전기톱', short: '전기톱', price: 480, kind: 'instant', cooldown: 0.11, cat: 'melee',
    damage: 15, impulse: 5, up: 1.2, radius: 0.55, shake: 0.16, hitstop: 0.02, fov: 0.6, swing: 0.12, contact: 0.02,
    range: 2.7, cone: 0.95, maxTargets: 2, dismember: true, slash: true, grind: true, // 근접 지속 갈아대기 — 맞은 부위(머리·팔·다리)를 잘라 낸다
    desc: '누르고 있으면 윙윙 갈아대는 지속 절단! 닿은 부위(머리·팔·다리)를 잘라 냄 · 약한 넉백이라 서서 버팀',
  },
  {
    id: 'axe', emoji: '🪓', name: '양손 도끼', short: '도끼', price: 420, kind: 'instant', cooldown: 0.58, cat: 'melee',
    damage: 78, impulse: 34, up: 12, radius: 0.7, shake: 0.72, hitstop: 0.085, fov: 2.2, swing: 0.38, contact: 0.16,
    range: 2.95, cone: 0.9, maxTargets: 3, dismember: true, topple: true,
    desc: '양손으로 치켜들어 내려찍는 묵직한 도끼! 강한 넉백과 절단 · 머리 강타 시 기절',
  },
  {
    id: 'lightsaber', emoji: '⚔️', name: '광선검', short: '광선검', price: 620, kind: 'instant', cooldown: 0.27, cat: 'melee',
    damage: 34, impulse: 9, up: 2.5, radius: 0.65, shake: 0.24, hitstop: 0.035, fov: 1.2, swing: 0.24, contact: 0.06,
    range: 3.0, cone: 0.95, maxTargets: 4, slash: true, dismember: true, light: true, glow: 0x62e6ff,
    desc: '네온빛 발광 블레이드! 부드러운 웅웅 험과 함께 부위를 깔끔하게 절단 · 약한 넉백이라 서서 움직임',
  },
  {
    id: 'mace', emoji: '⚒️', name: '철퇴', short: '철퇴', price: 540, kind: 'instant', cooldown: 0.72, cat: 'melee',
    damage: 66, impulse: 46, up: 16, radius: 0.75, shake: 0.95, hitstop: 0.1, fov: 3.0, swing: 0.42, contact: 0.2,
    range: 3.05, cone: 0.95, maxTargets: 3, topple: true,
    desc: '뾰족 못이 박힌 철퇴! 강력한 골절과 거대한 날리기 넉백 · 닿으면 웬만하면 넘어짐',
  },
  {
    id: 'smg', emoji: '💢', name: '기관단총', short: '기관단총', price: 500, kind: 'instant', cooldown: 0.062, cat: 'gun',
    damage: 5.5, impulse: 2.4, up: 0.5, radius: 0.35, shake: 0.05, hitstop: 0.01, fov: 0.32, swing: 0.08, contact: 0.01,
    range: 38, hitscan: true, auto: true, spread: 0.05, adsSpread: 0.018, ads: { fov: 52 }, adsKick: 0.004, falloff: 0.35,
    desc: '초고속 연사 기관단총! 한 발은 약하지만 세차게 두들겨 움찔(플린치)만 반복 · 조준하면 집탄률 상승',
  },
  {
    id: 'minigun', emoji: '🛞', name: '미니건', short: '미니건', price: 980, kind: 'instant', cooldown: 0.055, cat: 'gun',
    damage: 7.5, impulse: 3.4, up: 0.7, radius: 0.35, shake: 0.085, hitstop: 0.008, fov: 0.3, swing: 0.06, contact: 0.01,
    range: 46, hitscan: true, auto: true, spread: 0.085, adsSpread: 0.045, ads: { fov: 56 }, adsKick: 0.004, falloff: 0.45, spin: true,
    desc: '6개 총열이 회전하며 쏟아내는 폭풍 연사! 초고속 탄막으로 주변을 갈아 버림',
  },
  {
    id: 'glauncher', emoji: '🎳', name: '유탄발사기', short: '유탄', price: 600, kind: 'projectile', cooldown: 0.85, cat: 'blast',
    damage: 72, radius: 3.4, impulse: 36, up: 10, shake: 0.85, hitstop: 0.07, fov: 2.8, expSize: 1.15, speed: 26, flight: 0.55, fuse: 0.95, bounces: 2,
    desc: '포물선으로 굴러 떨어지는 유탄! 바닥·더미에 튕긴 뒤 퍼엉 터짐',
  },
  {
    id: 'plasma', emoji: '🔮', name: '플라즈마 캐논', short: '플라즈마', price: 860, kind: 'projectile', cooldown: 0.95, cat: 'gun',
    damage: 88, radius: 3.8, impulse: 40, up: 12, shake: 0.9, hitstop: 0.075, fov: 3.4, expSize: 1.3, speed: 38, life: 3.0, glow: 0x62e6ff,
    desc: '번쩍이는 발광 에너지 구체를 발사! 적중하면 광역 충격파 폭발',
  },
  {
    id: 'airstrike', emoji: '🛩️', name: '공중 폭격 리모컨', short: '공중폭격', price: 720, kind: 'sky', cooldown: 3.2, cat: 'blast',
    damage: 85, radius: 3.2, impulse: 34, up: 10, shake: 0.9, hitstop: 0.06, fov: 3.0, expSize: 1.1, strikes: 5, spreadR: 2.2, delay: 0.9, interval: 0.22,
    desc: '조준 지점에 붉은 신호탄을 쏘아 연속 공중 폭격 5연발을 부름!',
  },
  {
    id: 'c4', emoji: '📟', name: 'C4 원격폭탄', short: 'C4', price: 580, kind: 'place', cooldown: 0.35, cat: 'blast',
    damage: 110, radius: 4.2, impulse: 44, up: 14, shake: 1.1, hitstop: 0.09, fov: 3.6, expSize: 1.35, max: 8,
    desc: '투척한 C4 폭탄을 한꺼번에 원격 기폭! 다시 누르면 설치한 C4가 일괄 대폭발',
  },
  // ── v12: 히어로 알약 — 사용하면 히어로로 변신 (전용 스킬 6종 해금) ──
  {
    id: 'hero_pill', emoji: '💊', name: '히어로 알약', short: '히어로', price: 0, kind: 'hero', cooldown: 0.8, cat: 'special',
    desc: '먹으면 히어로 변신! 붉은/황금 망토·오라와 함께 이동·점프가 빨라지고 전용 스킬 6종(강력 펀치·공중 콤보·날기·눈 레이저·연속 펀치·진심 펀치)이 열립니다 · 해제 버튼이나 같은 칸을 다시 누르면 일반 복귀',
  },
  // ── v16: ⚔️🏰 중세시대 무기 11종 (중세시대 검 · 대검 · 전투 해머 · 카람빗 · 발리송 · X칼리버 · 새총 · 활 · 석궁 · 네일건 · 리볼버) ──
  {
    id: 'medieval_sword', emoji: '🗡️', name: '중세시대 검', short: '중세검', price: 120, kind: 'instant', cooldown: 0.34, cat: 'melee',
    damage: 28, impulse: 16, up: 5.0, radius: 0.7, shake: 0.34, hitstop: 0.045, fov: 1.3, swing: 0.26, contact: 0.09,
    range: 2.95, cone: 0.95, maxTargets: 3, slash: true,
    desc: '중세 기사가 드는 표준 롱소드! 크로스가드와 강철 칼날의 묵직하고 깔끔한 베기 · 저렴한 첫 중세 무기',
  },
  {
    id: 'greatsword', emoji: '⚔️', name: '대검', short: '대검', price: 480, kind: 'instant', cooldown: 0.78, cat: 'melee',
    damage: 58, impulse: 38, up: 14, radius: 0.8, shake: 0.82, hitstop: 0.09, fov: 2.6, swing: 0.5, contact: 0.21,
    range: 3.5, cone: 1.15, maxTargets: 4, slash: true, topple: true,
    desc: '크고 묵직한 양손 대검! 넓은 수평·사선 베기로 여러 더미를 한 번에 날려 보낸다',
  },
  {
    id: 'warhammer', emoji: '⚒️', name: '전투 해머', short: '전투해머', price: 700, kind: 'instant', cooldown: 0.86, cat: 'melee',
    damage: 88, impulse: 52, up: 18, radius: 0.8, shake: 1.0, hitstop: 0.1, fov: 3.0, swing: 0.46, contact: 0.22,
    range: 3.1, cone: 0.95, maxTargets: 3, topple: true, dismember: true,
    desc: '양손으로 치켜들어 내려찍는 묵직한 전투 해머(워해머)! 강한 넉백·골절·파괴력 (기본 나무 망치와는 별개의 중세 강철 해머)',
  },
  {
    id: 'karambit', emoji: '🔪', name: '카람빗', short: '카람빗', price: 260, kind: 'instant', cooldown: 0.17, cat: 'melee',
    damage: 16, impulse: 8, up: 2.4, radius: 0.55, shake: 0.16, hitstop: 0.02, fov: 0.6, swing: 0.14, contact: 0.04,
    range: 2.2, cone: 0.9, maxTargets: 2, slash: true,
    desc: '휘어진 역수(리버스 그립) 전술 나이프! 손가락 링을 끼고 빠르게 연속 베기 · 짧지만 아주 빠른 공격',
  },
  {
    id: 'balisong', emoji: '🦋', name: '발리송', short: '발리송', price: 300, kind: 'instant', cooldown: 0.19, cat: 'melee',
    damage: 17, impulse: 9, up: 2.6, radius: 0.55, shake: 0.18, hitstop: 0.022, fov: 0.7, swing: 0.15, contact: 0.045,
    range: 2.35, cone: 0.9, maxTargets: 2, slash: true,
    desc: '나비칼(버터플라이 나이프)! 휘두를 때마다 손잡이 두 짝이 팔랑 돌며 플립 연출 · 가볍고 빠른 베기',
  },
  {
    id: 'excalibur', emoji: '✨', name: 'X칼리버', short: 'X칼리버', price: 940, kind: 'instant', cooldown: 0.52, cat: 'melee',
    damage: 52, impulse: 30, up: 10, radius: 0.75, shake: 0.7, hitstop: 0.075, fov: 2.4, swing: 0.36, contact: 0.14,
    range: 3.3, cone: 1.0, maxTargets: 4, slash: true, dismember: true, light: true, glow: 0xffd45a,
    waveDamage: 26, waveRange: 16, waveImpulse: 18, waveUp: 5,
    desc: '황금빛 성검 X칼리버! 빛나는 칼날 오라와 함께 강력한 베기 + 앞으로 날아가는 황금 검기(충격파)를 발사한다',
  },
  {
    id: 'slingshot', emoji: '🪨', name: '새총', short: '새총', price: 180, kind: 'projectile', cooldown: 0.34, cat: 'gun',
    proj: 'pebble', damage: 15, impulse: 8, up: 1.6, radius: 0.25, shake: 0.16, hitstop: 0.02, fov: 0.6,
    speed: 46, gravity: 9, life: 1.6, spread: 0.02, range: 30,
    desc: 'Y자 나무 새총! 고무줄을 탄성 있게 튕겨 빠른 자갈·쇠구슬을 연달아 날린다',
  },
  {
    id: 'bow', emoji: '🏹', name: '활', short: '활', price: 360, kind: 'projectile', cooldown: 0.72, cat: 'gun',
    proj: 'arrow', damage: 46, impulse: 20, up: 4.5, radius: 0.35, shake: 0.3, hitstop: 0.04, fov: 1.4,
    speed: 62, gravity: 5.5, life: 2.2, spread: 0.008, range: 60, stick: true,
    desc: '목재 곡궁! 시위를 당겨 화살을 중·원거리로 쏘아 보낸다 · 날아가는 화살이 더미에 꽂힌다',
  },
  {
    id: 'crossbow', emoji: '🎯', name: '석궁', short: '석궁', price: 560, kind: 'projectile', cooldown: 0.9, cat: 'gun',
    proj: 'bolt', damage: 82, impulse: 32, up: 8, radius: 0.4, shake: 0.55, hitstop: 0.055, fov: 2.2,
    speed: 92, gravity: 2.2, life: 1.5, spread: 0, adsSpread: 0, range: 90, pierce: 2, stick: true,
    ads: { fov: 46 }, adsKick: 0.08, // v17: 석궁 ADS 정밀 조준 — 시선이 위로 약 4.6° 튀어 오른다
    desc: '기계식 볼트 석궁! 빠르고 묵직한 단발 볼트가 일직선 위 여러 더미를 관통한다 · 조준(ADS)하면 볼트가 화면 중앙 조준선으로 곧게 날아가며 조준 사격 시 화면이 위로 튀어 오름',
  },
  {
    id: 'nailgun', emoji: '📌', name: '네일건', short: '네일건', price: 520, kind: 'projectile', cooldown: 0.075, cat: 'gun',
    proj: 'nail', damage: 7.5, impulse: 2.6, up: 0.6, radius: 0.22, shake: 0.06, hitstop: 0.008, fov: 0.3,
    speed: 86, gravity: 1.0, life: 0.75, spread: 0.03, range: 34, auto: true,
    desc: '공업용 타정기(못총)! 누르고 있으면 경쾌한 기계음과 함께 작은 금속 못을 빠르게 연사한다',
  },
  {
    id: 'revolver', emoji: '🔫', name: '리볼버', short: '리볼버', price: 600, kind: 'instant', cooldown: 0.52, cat: 'gun',
    damage: 64, impulse: 26, up: 6.5, radius: 0.42, shake: 0.72, hitstop: 0.065, fov: 2.8, swing: 0.26, contact: 0.015,
    range: 46, hitscan: true, spread: 0.006, adsSpread: 0.001, ads: { fov: 50 }, adsKick: 0.06, kick: 0.05,
    desc: '6연발 클래식 리볼버! 묵직한 단발 총성·높은 데미지 · 쏠 때마다 시선이 위로 크게 튀어 오르는 상향 반동',
  },
];
export const WEAPON_CATS = [
  { id: 'melee', label: '🥊 근접 · 도구' },
  { id: 'gun', label: '🔫 총기 · 에너지' },
  { id: 'blast', label: '💥 폭발 · 재해' },
  { id: 'special', label: '⚡ 특수' },
];
export const WEAPON_IDS = WEAPONS.map((w) => w.id);
export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));
export const FREE_WEAPONS = WEAPONS.filter((w) => w.price === 0).map((w) => w.id);
export const SLOT_COUNT = 7; // v9: 인벤토리 4 → 7칸
// 스코프/조준(ADS)을 지원하는 원거리 총기
export const RANGED_WEAPONS = WEAPONS.filter((w) => w.ads).map((w) => w.id);
export function isRangedWeapon(id) { return !!(WEAPON_BY_ID[id] && WEAPON_BY_ID[id].ads); }
// 총기류(버리고 더미가 주워 들 수 있는 무기) — 총기 카테고리 전체(샷건·AR·레일건·저격총·SMG·미니건·플라즈마)
export function isGunWeapon(id) { return !!(WEAPON_BY_ID[id] && WEAPON_BY_ID[id].cat === 'gun'); }
// v9.1: 버릴 수 있는 무기 — 맨손/잡기/구급상자/히어로 알약만 빼고 모든 무기(총·근접·폭발물)를 바닥에 버릴 수 있다
export function isDroppableWeapon(id) { return !!(WEAPON_BY_ID[id] && id !== 'punch' && id !== 'grab' && id !== 'medkit' && id !== 'hero_pill'); }
// v9.1: 더미가 주워 들었을 때 근접 무기로 휘둘러 칠 수 있는지 (총기·폭발물이 아닌 무기)
export function isMeleeWeapon(id) { const w = WEAPON_BY_ID[id]; return !!(w && w.cat === 'melee' && id !== 'punch' && id !== 'grab'); }
// v9: 더미가 겁에 질려 도망가는 무기 — 총기·칼·도끼·전기톱·광선검 등 위협적인 무기
export const SCARY_WEAPONS = ['gun', 'ar', 'railgun', 'sniper', 'smg', 'minigun', 'glauncher', 'rocket', 'plasma', 'katana', 'chainsaw', 'axe', 'lightsaber', 'shuriken', 'mace', 'taser', 'flame', 'bazooka',
  'greatsword', 'warhammer', 'excalibur', 'medieval_sword', 'karambit', 'balisong', 'slingshot', 'bow', 'crossbow', 'nailgun', 'revolver'];
export const SCARY_SET = new Set(SCARY_WEAPONS);
export function isScaryWeapon(id) { return SCARY_SET.has(id); }

// ── 맵(스테이지) — 기본 진입 맵은 공원 ─────────────────────
export const STAGES = {
  park: {
    id: 'park', name: '공원', emoji: '🌳', gravity: 18, halfX: 259, halfZ: 175, height: 24,
    bounce: 0.3, friction: 0.46, sky: 0x9fd4f5, fog: 0xcfe8fa, dummyCount: 82, cityPeople: 0, open: true,
    desc: '공원 350m×350m + 서쪽 🦖 쥬라기 공원(선사시대 포식자 12우리 — 공룡 10종 + 사르코수쿠스·티타노보아) — 동쪽은 울타리로 막힌 독립 맵 · 공원 더미 82마리 (도시·거인의 집은 맵 선택으로 순간이동)',
  },
  city: {
    id: 'city', name: '도시', emoji: '🏙️', gravity: 18, halfX: 150, halfZ: 150, height: 30,
    bounce: 0.3, friction: 0.46, sky: 0x9fc6ea, fog: 0xc9dcf0, dummyCount: 78, cityPeople: 0, cityStage: true, open: true,
    desc: '공원과 완전히 분리된 독립 도시 맵 · 건물 70여 채 · 대로·횡단보도·가로등·신호등 · 도시 사람 78명 · 지명수배 ★1~10 경찰·특수경찰·군인·헬기·특수부대·특수미군부대 출동 (300m × 300m)',
  },
  lab: {
    id: 'lab', name: '테스트 실험실', emoji: '🧪', gravity: 18, halfX: 11, halfZ: 11, height: 9,
    bounce: 0.34, friction: 0.42, sky: 0xdfe9f5, fog: 0xdfe9f5, dummyCount: 8,
    desc: '밝고 깨끗한 표준 실험실 · 더미 8마리 (22m × 22m)',
  },
  arena: {
    id: 'arena', name: '철골 아레나', emoji: '🏟️', gravity: 18, halfX: 20, halfZ: 20, height: 12,
    bounce: 0.42, friction: 0.36, sky: 0x0d1117, fog: 0x0d1117, dummyCount: 34,
    desc: '거친 철골 돔 · 탄성 높은 바닥 · 더미 34마리 (40m × 40m)',
  },
  space: {
    id: 'space', name: '우주기지', emoji: '🪐', gravity: 5.5, halfX: 18, halfZ: 18, height: 13,
    bounce: 0.52, friction: 0.3, sky: 0x03040c, fog: 0x03040c, dummyCount: 28,
    desc: '저중력! 더미가 둥둥 떠다녀요 · 더미 28마리 (36m × 36m)',
  },
  giant_house: {
    id: 'giant_house', name: '거인의 집', emoji: '🏠', gravity: 18, halfX: 88, halfZ: 74, height: 80,
    bounce: 0.3, friction: 0.46, sky: 0xffe9c4, fog: 0xf6e2c2, dummyCount: 48,
    desc: '공원과 분리된 독립 맵 · 거인의 집 안! 초거대 식탁·소파·책장·장난감 블록 사이에서 개미처럼 작아진 더미 48마리 · 거인 ×20 소환 (176m × 148m · 높이 80m)',
  },
  // ── v13: 언더테일 — 심판의 복도(Last Corridor) 분위기의 독립 스테이지 ──
  //   일반 더미 0마리 · 경찰/지명수배 출동 없음 · 소환 버튼으로 언더테일 캐릭터 12종을 불러 스킬을 감상한다
  undertale: {
    id: 'undertale', name: '언더테일', emoji: '💛', gravity: 18, halfX: 55, halfZ: 40, height: 30,
    bounce: 0.3, friction: 0.46, sky: 0xffb45e, fog: 0xffb060, dummyCount: 0, utStage: true, noWanted: true, open: true,
    desc: '심판의 복도(Last Corridor) — 따뜻한 황금빛 스테인드글라스 창문 · 체커보드 대리석 바닥 · 양쪽 금빛 기둥 · 은은한 황금 먼지 · 일반 더미 0마리(경찰 출동 없음) · 12종 언더테일 캐릭터를 버튼으로 소환해 스킬을 감상! (110m × 80m)',
  },
  // ── v16: ⚔️🏰 중세시대 마을 — 자갈길 광장·목조/석조 중세 집·성문/망루/돌담·우물·시장 천막의 독립 맵 ──
  //   더미는 중세시대 갑옷 + 롱소드를 들고 · 10% 확률로 말을 탄 기마병 · 경찰/지명수배 출동 없음
  //   플레이어가 무기를 들면 도망가지 않고 추격해 칼을 휘두른다 (무장하지 않으면 평소처럼 배회, 맞으면 반격)
  medieval_village: {
    id: 'medieval_village', name: '중세시대 마을', emoji: '🏰', gravity: 18, halfX: 100, halfZ: 100, height: 36,
    bounce: 0.3, friction: 0.46, sky: 0x9fd4f5, fog: 0xd9e6f2, dummyCount: 40, noWanted: true, medieval: true, open: true,
    desc: '자갈길 광장·목조/석조 중세 집·성문과 망루·돌담·중앙 우물·시장 천막·수레·술통의 독립 중세 마을 (200m × 200m) · 중세 갑옷과 칼을 든 더미 40마리(10% 확률로 말을 탄 기마병) · 경찰 출동 없음 · 플레이어가 무기를 들면 도망가지 않고 쫓아와 칼로 공격!',
  },
};
// ── v16: ⚔️ 중세시대 마을 — 갑옷 · 기사 검 · 기마병 · 전투 AI 상수 ──────────────
// armor: 3D 갑옷 색 바리에이션(철기/청동/흑철/은빛 + 타바드·깃 색)
export const MEDIEVAL_ARMOR = [
  { id: 'steel', name: '강철 기사', metal: 0xc3ccd8, trim: 0xd9b04a, cloth: 0xa81f24, plume: 0xd92b2b, leather: 0x5a3a22, dark: 0x3a3f48 },
  { id: 'bronze', name: '청동 기사', metal: 0xc28a4c, trim: 0xf0d060, cloth: 0x1f4fa8, plume: 0x2f6fe0, leather: 0x5a3a22, dark: 0x4a3a26 },
  { id: 'iron', name: '흑철 기사', metal: 0x565c66, trim: 0xc9a038, cloth: 0x26262c, plume: 0xe0b23a, leather: 0x2e2620, dark: 0x20242a },
  { id: 'silver', name: '은빛 기사', metal: 0xe2e7ee, trim: 0x8fb06a, cloth: 0x2f6b2f, plume: 0x49a04a, leather: 0x4a3524, dark: 0x3c4448 },
];
// 말 털색 바리에이션(갈색 · 백마 · 흑마 · 밤색)
export const HORSE_COLORS = [
  { id: 'brown', name: '갈색', coat: 0x7a4a26, mane: 0x2a1b10, hoof: 0x2a2622, saddle: 0x6b3f22, cloth: 0xa81f24 },
  { id: 'white', name: '백마', coat: 0xe8e2d6, mane: 0xb9b2a6, hoof: 0x4a4640, saddle: 0x4a3524, cloth: 0x1f4fa8 },
  { id: 'black', name: '흑마', coat: 0x24242a, mane: 0x121216, hoof: 0x16161a, saddle: 0x2a2a30, cloth: 0xc9a038 },
  { id: 'bay', name: '밤색', coat: 0x9a5a2c, mane: 0x1a120c, hoof: 0x2a2622, saddle: 0x3c2a1a, cloth: 0x2f6b2f },
];
export const MEDIEVAL = {
  mountChance: 0.1,          // v16 추가 요청: 10% 확률로 말을 탄 기마병 더미
  footHpMul: 1.0,            // 보병 기사 HP 배율 (기본 더미 HP 그대로)
  mountedHpMul: 1.5,         // 기마병은 말과 함께 더 튼튼하게 (HP ×1.5)
  footSpeed: 4.7,            // 추격 달리기 속도 (일반 도망 더미와 같음 · 스태미나 7초 제한)
  mountedSpeed: 6.6,         // 말을 탄 돌진 추격 속도 (보병보다 빠름 · 스태미나 7초 제한)
  mountedWalk: 2.2,          // 기마 순찰 속보
  rideY: 1.72,               // 기마 자세 골반 높이(안장 위 · 말 등 높이와 맞춤)
  patrolWalk: 1.55,          // 보병 순찰 걷기
  aggroTime: 6.0,            // 맞아서 반격 상태 유지 시간(초)
  hitGrace: 0.32,            // 플레이어가 여러 기사에게 둘러싸여도 초당 피해가 과하지 않게 하는 전역 피격 간격(초)
  sword: {
    dur: 0.55,               // 칼 휘두르기 모션 길이(초)
    hitAt: 0.24,             // 타격 판정 시점(초)
    cooldownMin: 1.15, cooldownMax: 1.55,   // 보병 휘두르기 후 쿨타임
    mountedCdMin: 1.3, mountedCdMax: 1.7,   // 기마병 쿨타임
    range: 2.05, mountedRange: 2.55,        // 공격 사거리
    arc: 0.75,                              // 정면 부채꼴 반각(rad) cos 기준
    damage: 8, mountedDamage: 11,           // 1회 피해(플레이어 HP 100 기준)
    knock: 3.4, mountedKnock: 5.2,          // 약한 넉백(플레이어 속도에 더함)
    up: 0.0, mountedUp: 1.6,
  },
  introDelay: 0.0,           // 스폰 직후 바로 반응
};
// v11: 거인 소환 — 엄청 큰 더미 (최대 동시 3마리) — ×20 (약 36m, 약 7.2m의 5배)
export const GIANT = { max: 3, scale: 20.0, hp: 900, speedMul: 0.5, damageTaken: 0.32, knockbackResist: 0.14 };
// ── v15: 일반 더미 달리기 스태미나 ─────────────────────────────
//  연속으로 빠르게 달리면(runAmt ≥ 0.6 · 실제 이동 속도 ≥ 1.2m/s) 7초에 스태미나 0 → 지침(exhausted) 2.5~3.4초
//  지친 동안에는 달리기 속도 ×0.22 · 가쁜 숨(헉…) 모션/말풍선, 스태미나는 서서히 회복. 거인은 별도 밸런스라 제외.
export const DUMMY_STAMINA = {
  runTime: 7.0,        // 가득 찬 스태미나(1)가 0이 되는 연속 달리기 시간(초)
  exhaustMin: 2.5,     // 지침 상태 최소 시간(초)
  exhaustMax: 3.4,     // 지침 상태 최대 시간(초)
  slowK: 0.22,         // 지친 동안 달리기 속도 배율 (4.7 → 약 1.0m/s)
  restRec: 0.36,       // 쉬거나 걸을 때 스태미나 회복량(초당) — 약 2.8초에 가득
  resumeSta: 0.8,      // 지침 종료 시 최소 회복 보장값
  runAmtMin: 0.6,      // 이 이상이면 달리기로 간주
  runSpeedMin: 1.2,    // 실제로 이 속도(m/s) 이상 움직여야 소모
};
// ── v12: 히어로 모드 (히어로 알약 변신) — 이동·점프 상승 · 비행 · 전용 스킬 6종 ──
export const HERO = {
  speedMul: 1.65,        // 이동속도 대폭 상승 (5.2 → 8.6m/s)
  jumpVel: 11.6,         // 점프력 대폭 상승 (기본 7.6)
  transformDur: 0.85,    // 변신 포즈 길이
  flySpeed: 13.5,        // 비행 수평 속도
  flySpeedY: 8.5,        // 비행 상승·하강 속도
  flyClearY: 4.0,        // 이 높이 위로 날면 장애물과 부딪히지 않고 날아간다
  skills: [
    { id: 'heroPunch', key: 'Z', name: '강력 펀치', emoji: '👊', cd: 0.85, dur: 0.52, hitAt: 0.24, range: 4.4, halfArc: 0.8, damage: 62, impulse: 72, up: 24, dinoDamage: 150, dinoPush: 5.0, breakDmg: 90, desc: '팔을 크게 휘둘러 정면·부근 대상에게 강한 피해 + 초강력 넉백' },
    { id: 'heroCombo', key: 'X', name: '공중 콤보', emoji: '🌪️', cd: 6.0, dur: 1.75, grabAt: 0.22, grabRange: 6.5, riseEnd: 0.95, smashAt: 1.18, landAt: 1.5, height: 22, damage: 55, dinoDamage: 160, slamRadius: 7.5, slamDamage: 36, slamImpulse: 46, slamUp: 16, slamDino: 90, slamBreak: 130, desc: '가장 가까운 더미·경찰·NPC를 움켜잡고 하늘로 솟구쳤다가 아래로 강하게 내던지기 + 착지 충격파' },
    { id: 'heroFly', key: 'C', name: '날기', emoji: '🕊️', cd: 0.4, toggle: true, desc: '비행 모드 ON/OFF — 중력 해제, 상승·하강 버튼(Space/Shift 또는 모바일 ⬆⬇)으로 하늘을 자유롭게 비행' },
    { id: 'heroLaser', key: 'F', name: '눈 레이저', emoji: '👁️', cd: 0.0, range: 70, tick: 0.08, dps: 85, dinoDps: 110, petDps: 90, breakDps: 60, push: 5, burn: 1.3, width: 0.5, desc: '눈에서 두 줄기 붉은/주황 레이저 빔을 카메라 조준 방향으로 발사 — 맞은 더미·공룡·장애물을 태우고 밀어냄 (홀드 연속 발사)' },
    { id: 'heroBarrage', key: 'R', name: '연속 펀치', emoji: '🥊', cd: 4.5, dur: 0.96, startAt: 0.1, interval: 0.075, range: 3.4, halfArc: 0.8, damage: 13, impulse: 7, up: 2.4, lastImpulse: 46, lastUp: 16, dinoDamage: 26, breakDmg: 22, desc: '짧은 시간 초고속 펀치 난타 — 다단히트 + 주먹 잔상 이펙트' },
    { id: 'heroFinisher', key: 'T', name: '진심 펀치', emoji: '💥', cd: 13.0, dur: 1.25, hitAt: 0.5, range: 26, halfArc: 0.55, damage: 170, impulse: 96, up: 30, dinoDamage: 300, dinoPush: 9.0, petDamage: 200, breakDmg: 260, desc: '차징 후 초대형 원뿔 충격파! 넓은 범위의 더미·경찰·공룡 극대 넉백 + 범위 안 파괴 가능 장애물·도시 건물 파괴' },
  ],
};
export const HERO_SKILL_BY_ID = Object.fromEntries(HERO.skills.map((s) => [s.id, s]));
export const HERO_SKILL_IDS = HERO.skills.map((s) => s.id);
// v11: 거대 고양이 · 거대 개 — 거인의 집 전용 (고양이 집 · 강아지 집 안 소환 패드에서 소환)
//   height(약 14m)는 1.8m 더미의 7~8배 · 거인(×20, 약 36m)보다는 작고 거인의 집 가구와 어울리는 규모
export const PET_DEFS = {
  cat: {
    kind: 'cat', name: '거대 고양이', hp: 1500, speed: 7.6, walk: 3.4, senseR: 140, eatReach: 15,
    bodyR: 5.4, height: 14, viewScale: 7.0, biteDur: 0.55, chewDur: 1.7, swallowDur: 0.45,
    mouthFwd: 9.6, mouthY: 9.7, mouthLowY: 3.0, mouthSway: 1.5,
  },
  dog: {
    kind: 'dog', name: '거대 개', hp: 1700, speed: 8.6, walk: 3.9, senseR: 140, eatReach: 15,
    bodyR: 5.7, height: 13.2, viewScale: 6.6, biteDur: 0.5, chewDur: 1.5, swallowDur: 0.4,
    mouthFwd: 9.2, mouthY: 9.0, mouthLowY: 2.8, mouthSway: 1.8,
  },
};
// ── v13: 💛 언더테일 캐릭터 12종 (언더테일 스테이지 전용 · 버튼 소환 · 고유 3D 외형 + 스킬 모션·이펙트·저음 사운드) ──
// skill: 자동 시전 주기(cd) · 모션 길이(dur) · 타격 시점(hitAt) · 다른 캐릭터/플레이어에게 주는 피해(damage) · 영향 반경(radius) · 넉백(knock) · 사운드 키(sound)
export const UT_CHARS = [
  {
    id: 'sans', name: '샌즈', emoji: '💀', hp: 520, height: 1.75, color: '#3b82f6',
    desc: '파란 후드티 · 흰 티 · 반바지 · 슬리퍼 · 해골 머리 · 한쪽 눈 파란 빛',
    basic: { id: 'smallBone', name: '작은 뼈 던지기', kind: 'ranged', cd: 1.25, dur: 0.46, hitAt: 0.22, range: 16, damage: 24, knock: 4, color: '#ffffff', sound: 'utBone' },
    skill: { id: 'blasterBones', name: '가스터 블래스터 + 뼈 폭풍', cd: 4.2, dur: 1.75, hitAt: 0.7, damage: 54, radius: 6.5, knock: 16, sound: 'utBlaster', desc: '공중에 해골 대포를 소환해 파란 레이저 발사 + 바닥에서 흰 뼈가 솟아오릅니다' },
  },
  {
    id: 'papyrus', name: '파피루스', emoji: '🦴', hp: 680, height: 2.15, color: '#ef4444',
    desc: '붉은 망토 · 흰 전투갑옷 · 부츠 · 해골 머리',
    basic: { id: 'boneSwing', name: '뼈 휘두르기', kind: 'melee', cd: 1.5, dur: 0.55, hitAt: 0.26, range: 3.4, arc: 1.15, damage: 30, knock: 8, color: '#5aa8ff', sound: 'utBone' },
    skill: { id: 'blueBoneBarrage', name: '파란 뼈 세례 & 거대 뼈 휘두르기', cd: 4.4, dur: 1.6, hitAt: 0.65, damage: 58, radius: 6.2, knock: 18, sound: 'utBone', desc: '파란/흰 뼈 파동을 뿜고 거대한 뼈를 당당하게 휘두릅니다' },
  },
  {
    id: 'undyne', name: '언다인', emoji: '🐟', hp: 820, height: 2.0, color: '#22d3ee',
    desc: '파란 피부 · 붉은 포니테일 · 안대 · 은색 갑옷',
    basic: { id: 'spearThrust', name: '창 찌르기', kind: 'melee', cd: 1.3, dur: 0.5, hitAt: 0.22, range: 3.9, arc: 0.6, damage: 32, knock: 7, color: '#5fe8ff', sound: 'utSpear' },
    skill: { id: 'spearStorm', name: '빛나는 하늘색 창 폭풍', cd: 4.0, dur: 1.8, hitAt: 0.55, damage: 62, radius: 7.0, knock: 14, sound: 'utSpear', desc: '하늘에서 수많은 에너지 창을 소환해 일제히 투하합니다' },
  },
  {
    id: 'gaster', name: '가스터', emoji: '🕳️', hp: 950, height: 2.25, color: '#a855f7',
    desc: '검은 코트 · 갈라진 흰 해골 가면 · 떠다니는 구멍 뚫린 양손',
    basic: { id: 'gasterBolt', name: '작은 가스터 탄', kind: 'ranged', cd: 1.6, dur: 0.5, hitAt: 0.26, range: 18, damage: 30, knock: 5, color: '#b46bff', sound: 'utBlaster' },
    skill: { id: 'blasterVoid', name: '가스터 블래스터 포위 + 공허 구체', cd: 5.2, dur: 2.0, hitAt: 0.85, damage: 74, radius: 7.5, knock: 20, sound: 'utVoid', desc: '다수의 블래스터가 동시에 포격하고 보라/검정 공허 구체가 폭발합니다' },
  },
  {
    id: 'asgore', name: '아스고어', emoji: '👑', hp: 1100, height: 2.45, color: '#f97316',
    desc: '황금 왕관 · 자주빛 왕 망토 · 흰 갈기 · 거대 붉은 삼지창',
    basic: { id: 'tridentJab', name: '삼지창 베기', kind: 'melee', cd: 1.6, dur: 0.6, hitAt: 0.3, range: 4.1, arc: 1.05, damage: 36, knock: 11, color: '#ff6a3a', sound: 'utTrident' },
    skill: { id: 'tridentSweep', name: '붉은 삼지창 휩쓸기 + 화염 링', cd: 4.8, dur: 1.7, hitAt: 0.7, damage: 76, radius: 7.0, knock: 24, sound: 'utTrident', desc: '거대 붉은 삼지창을 휘두르고 주황 불꽃 파동이 퍼집니다' },
  },
  {
    id: 'flowey', name: '플라위', emoji: '🌼', hp: 420, height: 1.05, color: '#facc15',
    desc: '황금 꽃잎 · 초록 줄기 · 웃는 얼굴과 사악한 표정 변화',
    basic: { id: 'pellet', name: '펠릿 탄', kind: 'ranged', cd: 1.2, dur: 0.45, hitAt: 0.22, range: 15, damage: 20, knock: 3, color: '#facc15', sound: 'utPellet' },
    skill: { id: 'friendlyPellets', name: '친근한 알갱이 원형 탄막', cd: 3.3, dur: 1.3, hitAt: 0.42, damage: 40, radius: 6.0, knock: 8, sound: 'utPellet', desc: '하얀 꽃잎/구슬이 사방으로 퍼져 날아가며 폭발합니다' },
  },
  {
    id: 'chara', name: '차라', emoji: '🔪', hp: 880, height: 1.85, color: '#ef4444',
    desc: '초록/노란 줄무늬 스웨터 · 갈색 머리 · 붉은 눈 · 빛나는 칼',
    basic: { id: 'knifeSlash', name: '단검 베기', kind: 'melee', cd: 1.1, dur: 0.42, hitAt: 0.18, range: 3.0, arc: 1.35, damage: 32, knock: 6, color: '#ef4444', sound: 'utSlash' },
    skill: { id: 'redSlash', name: '붉은 참격(슬래시) 파동', cd: 3.9, dur: 1.35, hitAt: 0.55, damage: 82, radius: 7.5, knock: 20, sound: 'utSlash', desc: '거대한 붉은 초승달 검기를 베고 화면이 미세하게 흔들립니다' },
  },
  {
    id: 'asriel', name: '아스리엘', emoji: '🐐', hp: 1000, height: 2.2, color: '#c084fc',
    desc: '흰 염소 머리와 뿔 · 검은/자주 로브 · 날개와 무지개 오라',
    basic: { id: 'starShot', name: '별 탄', kind: 'ranged', cd: 1.4, dur: 0.48, hitAt: 0.24, range: 17, damage: 26, knock: 5, color: '#c084fc', sound: 'utStar' },
    skill: { id: 'starBlazing', name: '스타 블레이징 & 무지개 광선', cd: 5.0, dur: 2.1, hitAt: 0.9, damage: 70, radius: 8.0, knock: 18, sound: 'utStar', desc: '별빛 유성 낙하 + 무지개색 에너지 빔을 쏩니다' },
  },
  {
    id: 'alphys', name: '알피스', emoji: '🦎', hp: 500, height: 1.7, color: '#fde047',
    desc: '노란 도마뱀 · 흰 연구 가운 · 안경',
    basic: { id: 'zapBolt', name: '작은 전기 탄', kind: 'ranged', cd: 1.5, dur: 0.45, hitAt: 0.22, range: 14, damage: 22, knock: 4, color: '#fde047', sound: 'utZap' },
    skill: { id: 'droneLaser', name: '미니 로봇 드론 지원 & 전기 레이저', cd: 4.2, dur: 1.8, hitAt: 0.7, damage: 50, radius: 6.4, knock: 10, sound: 'utZap', desc: '떠다니는 노란 구체 드론에서 번개와 레이저를 방출합니다' },
  },
  {
    id: 'muffet', name: '머팻', emoji: '🕷️', hp: 640, height: 1.8, color: '#c084fc',
    desc: '보라 피부 · 분홍 리본 · 다수의 팔 · 치마',
    basic: { id: 'webBullet', name: '작은 거미줄 탄', kind: 'ranged', cd: 1.35, dur: 0.44, hitAt: 0.22, range: 15, damage: 21, knock: 4, color: '#c084fc', sound: 'utWeb' },
    skill: { id: 'webTeapot', name: '거미줄 트랩 & 보라 찻주전자 탄막', cd: 4.0, dur: 1.6, hitAt: 0.6, damage: 46, radius: 6.2, knock: 12, sound: 'utWeb', desc: '보라색 거미줄 함정과 탄막 웨이브를 발사합니다' },
  },
  {
    id: 'napstablook', name: '냅스타블록', emoji: '👻', hp: 360, height: 1.6, color: '#67e8f9',
    desc: '하얗게 떠다니는 유령 · 검은 눈 · 울상',
    basic: { id: 'tearDrop', name: '눈물 방울', kind: 'ranged', cd: 1.3, dur: 0.46, hitAt: 0.24, range: 14, damage: 19, knock: 3, color: '#67e8f9', sound: 'utTear' },
    skill: { id: 'tearShower', name: '눈물 탄막 샤워', cd: 3.6, dur: 1.7, hitAt: 0.55, damage: 38, radius: 5.6, knock: 6, sound: 'utTear', desc: '공중에 떠서 반짝이는 파란 눈물 구슬 비를 내립니다' },
  },
  {
    id: 'mettaton', name: '메타톤', emoji: '📺', hp: 860, height: 2.2, color: '#f472b6',
    desc: '분홍/검정 메탈 로봇 바디 · 빛나는 스크린과 하트 · 화려한 어깨',
    basic: { id: 'waveSpark', name: '작은 음파 스파크', kind: 'ranged', cd: 1.25, dur: 0.42, hitAt: 0.2, range: 16, damage: 25, knock: 4, color: '#f472b6', sound: 'utDisco' },
    skill: { id: 'spotlightShow', name: '스포트라이트 쇼 & 디스코 레이저 빔', cd: 4.6, dur: 1.9, hitAt: 0.75, damage: 66, radius: 7.2, knock: 16, sound: 'utDisco', desc: '조명 기둥이 내려오고 분홍/하얀 스타 레이저를 난사합니다' },
  },
];
export const UT_BY_ID = Object.fromEntries(UT_CHARS.map((c) => [c.id, c]));
export const UT_IDS = UT_CHARS.map((c) => c.id);
export const UT_SKILLS = Object.fromEntries(UT_CHARS.map((c) => [c.id, c.skill]));
export const UT_SKILL_IDS = UT_CHARS.map((c) => c.skill.id);
// 최대 동시 소환 수 · 이동/충돌 · 자동 스킬 피해 배율(다른 캐릭터 0.24 · 플레이어 0.14)
export const UT = {
  max: 24, collideR: 0.72, walkSpeed: 3.0, castRange: 7.0, aggroRange: 18,
  utDamageScale: 0.24, playerDamageScale: 0.14, rewardBase: 90,
};
// v15: 언더테일 보스 변신·페이즈 — 샌즈 1→2(50%) · 2→3(근처에 살아 있는 가스터) · 언다인 1대1 → 불사의 언다인
export const UT_PHASE = {
  sansP2Chance: 0.5, sansP3GasterR: 28, awakenInvuln: 1.1,
  sansP2HpK: 1.35, sansP3HpK: 1.8, sansP2DmgK: 1.35, sansP3DmgK: 1.7, sansP2CdK: 0.72, sansP3CdK: 0.52,
  sansP2SpeedK: 1.15, sansP3SpeedK: 1.32, sansP2RadiusK: 1.12, sansP3RadiusK: 1.28, sansP2Shots: 2, sansP3Shots: 3,
  undyneUndyingHpK: 1.8, undyneUndyingDmgK: 1.5, undyneUndyingCdK: 0.62, undyneUndyingSpeedK: 1.3, undyneUndyingRadiusK: 1.15,
};

export const STAGE_IDS = Object.keys(STAGES);
export const DEFAULT_STAGE = 'park';
// v9: 맵별 독립 구성 — 공원(+쥬라기) · 도시 · 거인의 집은 서로 연결되지 않고 맵 선택/순간이동으로만 이동한다
export const TELEPORT_ONLY_STAGES = ['city', 'giant_house', 'undertale', 'medieval_village'];
export const CITY_HALF = 150;
export const PARK_PROPER_HALF = 175;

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

// ── 🚨 지명수배 (도시 구역 전용, 0~10별) ─────────────────────
export const WANTED = {
  maxStars: 10,
  scorePerKill: 1.0,     // 도시에서 더미 1명 KO당 점수
  // v7: 별 1에서 멈추지 않고 꾸준히 오르도록 누적 점수 임계값 표 (★1..★10)
  starThresholds: [2, 4, 6, 8, 11, 14, 17, 20, 23, 26],
  decayDelay: 24.0,      // 마지막 사건 뒤 이 시간(초) 동안 조용하면 감쇠 시작 (v7: 10 → 24초)
  decayRate: 0.25,       // 초당 점수 감소 (아주 천천히 해제)
  maxUnits: 26,          // 동시 활성 출동 병력 상한 (성능 보호)
};
export function wantedStarForScore(score) {
  const th = WANTED.starThresholds;
  let s = 0;
  for (let i = 0; i < th.length; i++) if (score >= th[i] - 1e-6) s = i + 1;
  return Math.min(WANTED.maxStars, s);
}
// 별 단계별 출동 인원 (bonus: 더 높은 별에서 증원되는 인원)
export function unitCountForStar(def, star) {
  if (!def || star < def.minStar) return 0;
  return def.bonus && star >= def.bonus.minStar ? def.bonus.count : def.count;
}
// 출동 병력 단계 — star 이상이 되면 출동 (누적). heat = 처치 시 오르는 지명수배 점수
// v7: 병력 대폭 상향 (경찰 6→8 · SWAT 5 · 군인 6 · 특수부대 6 · 특수미군 8, 동시 상한 26명)
export const UNIT_TYPES = {
  police: { id: 'police', name: '경찰', emoji: '👮', look: 'police', minStar: 1, count: 6, bonus: { minStar: 2, count: 8 }, hp: 110, speed: 4.3, range: 15, fireCd: 1.45, damage: 5, accuracy: 0.5, score: 55, heat: 1.0 },
  swat: { id: 'swat', name: '특수경찰', emoji: '🚓', look: 'swat', minStar: 3, count: 5, hp: 230, speed: 4.1, range: 13, fireCd: 1.8, damage: 9, accuracy: 0.56, score: 110, heat: 1.5 },
  soldier: { id: 'soldier', name: '군인', emoji: '🎖️', look: 'soldier', minStar: 5, count: 6, hp: 180, speed: 4.5, range: 23, fireCd: 1.25, damage: 8, accuracy: 0.58, score: 120, heat: 1.5 },
  special: { id: 'special', name: '특수부대', emoji: '🥷', look: 'special', minStar: 7, count: 6, hp: 260, speed: 4.9, range: 19, fireCd: 0.7, damage: 12, accuracy: 0.64, score: 170, heat: 2.0 },
  usforce: { id: 'usforce', name: '특수미군부대', emoji: '🦅', look: 'usforce', minStar: 10, count: 8, hp: 340, speed: 5.1, range: 25, fireCd: 0.6, damage: 14, accuracy: 0.7, score: 220, heat: 2.5 },
};
export const UNIT_ORDER = ['police', 'swat', 'soldier', 'special', 'usforce'];
// 헬리콥터: 별 5 이상 1대, 별 10 이상 추가 1대 (총 2대)
export const HELI_TIERS = [{ minStar: 5, count: 1 }, { minStar: 10, count: 2 }];

// ── 🦖 쥬라기 공원 — 육식공룡 10종 + 선사시대 포식자 2종(v12) = 12종(우리) ─────────────────────
// feature: models.js DinoView 가 등·머리 장식을 만드는 데 사용
// v9: 공룡 체력(hp) — 크기·등급별 밸런스. 랩터 220 · 딜로포 300 · 바리오닉스/카르노/알로 480 · 스피노/기가노/티라노 850 · 인도미누스 1300 · D-렉스 1800
export const DINO_SPECIES = [
  { id: 'trex', name: '티라노사우루스', emoji: '🦖', feature: 'rex', color: '#7a5230', belly: '#c9a86a', accent: '#3d2a18', scale: 1.0, speed: 6.2, eat: 2.6, hp: 2100, locked: false, count: 1, skill: { id: 'tailSweep', name: '꼬리 치기', kind: 'aoe', cd: 5.5, dur: 0.95, hit: 0.5, range: 2.0, rangePerScale: 3.4, halfArc: 3.15, damage: 48, impulse: 68, up: 22, sound: 'tail' } },
  { id: 'spino', name: '스피노사우루스', emoji: '🦖', feature: 'sail', color: '#4f6b57', belly: '#a9c39a', accent: '#c2553a', scale: 0.96, speed: 5.8, eat: 2.5, hp: 1950, locked: false, count: 1, skill: { id: 'clawSwipe', name: '발톱 할퀴기', kind: 'cone', cd: 5.0, dur: 0.85, hit: 0.42, range: 2.2, rangePerScale: 3.0, halfArc: 1.15, damage: 56, impulse: 64, up: 18, sound: 'claw' } },
  { id: 'raptor', name: '랩터 군단', emoji: '🦖', feature: 'raptor', color: '#8a6b3c', belly: '#d9c08a', accent: '#3a2a16', scale: 0.42, speed: 8.4, eat: 2.1, hp: 360, locked: false, count: 4, slashOnly: true, skill: { id: 'leapKick', name: '도약 발차기', kind: 'cone', cd: 4.0, dur: 0.62, hit: 0.32, range: 1.8, rangePerScale: 3.2, halfArc: 0.95, damage: 26, impulse: 44, up: 14, dash: 3.2, sound: 'claw' } },
  { id: 'baryonyx', name: '바리오닉스', emoji: '🦖', feature: 'longsnout', color: '#5d6f4a', belly: '#c2c78f', accent: '#2f3a22', scale: 0.78, speed: 6.4, eat: 2.3, hp: 900, locked: false, count: 1, skill: { id: 'clawSweep', name: '앞발 후려치기', kind: 'cone', cd: 4.5, dur: 0.8, hit: 0.4, range: 2.0, rangePerScale: 2.8, halfArc: 1.05, damage: 44, impulse: 54, up: 15, sound: 'claw' } },
  { id: 'carno', name: '카르노타우루스', emoji: '🦖', feature: 'horns', color: '#8f3f2c', belly: '#e2b78a', accent: '#4a1e12', scale: 0.76, speed: 7.0, eat: 2.2, hp: 980, locked: false, count: 1, skill: { id: 'hornCharge', name: '뿔 돌진 박치기', kind: 'cone', cd: 4.5, dur: 0.78, hit: 0.38, range: 1.9, rangePerScale: 3.0, halfArc: 0.85, damage: 52, impulse: 60, up: 16, dash: 3.8, sound: 'ram' } },
  { id: 'giga', name: '기가노토사우루스', emoji: '🦖', feature: 'giga', color: '#6b5a44', belly: '#cdbb96', accent: '#352a1d', scale: 0.95, speed: 6.6, eat: 2.5, hp: 1800, locked: false, count: 1, skill: { id: 'headbutt', name: '박치기', kind: 'cone', cd: 5.2, dur: 0.88, hit: 0.46, range: 2.2, rangePerScale: 3.0, halfArc: 0.85, damage: 62, impulse: 70, up: 16, dash: 3.6, sound: 'ram' } },
  { id: 'allo', name: '알로사우루스', emoji: '🦖', feature: 'crest', color: '#7d6a3f', belly: '#d6c690', accent: '#b3402c', scale: 0.78, speed: 6.8, eat: 2.2, hp: 1050, locked: false, count: 1, skill: { id: 'clawSlam', name: '앞발 내려찍기', kind: 'cone', cd: 5.0, dur: 0.9, hit: 0.48, range: 2.0, rangePerScale: 2.8, halfArc: 1.0, damage: 50, impulse: 56, up: 18, sound: 'claw' } },
  { id: 'dilo', name: '딜로포사우루스', emoji: '🦖', feature: 'frill', color: '#4f7a4a', belly: '#cfd98a', accent: '#d9483b', scale: 0.52, speed: 6.9, eat: 2.0, hp: 520, locked: false, count: 1, skill: { id: 'frillRush', name: '프릴 위협 돌진', kind: 'cone', cd: 4.5, dur: 0.7, hit: 0.34, range: 1.8, rangePerScale: 2.8, halfArc: 1.0, damage: 24, impulse: 48, up: 14, dash: 3.2, sound: 'ram' } },
  { id: 'indominus', name: '인도미누스 렉스', emoji: '🦖', feature: 'indominus', color: '#d8d8d2', belly: '#f1efe6', accent: '#6b6f78', scale: 1.14, speed: 6.6, eat: 2.8, hp: 3600, locked: true, count: 1, skill: { id: 'punch', name: '펀치', kind: 'cone', cd: 5.0, dur: 0.8, hit: 0.36, range: 2.0, rangePerScale: 2.8, halfArc: 0.9, damage: 66, impulse: 68, up: 24, sound: 'punch' } },
  { id: 'drex', name: 'D-렉스', emoji: '🦖', feature: 'drex', color: '#76664e', belly: '#c9ba98', accent: '#3c2e1e', scale: 1.32, speed: 6.0, eat: 3.0, hp: 5500, locked: true, count: 1, skill: { id: 'grabThrow', name: '잡고 던지기', kind: 'grab', cd: 7.0, dur: 1.55, hit: 0.78, range: 2.2, rangePerScale: 2.4, halfArc: 1.2, damage: 70, impulse: 78, up: 26, throwSpeed: 24, sound: 'punch' } },
  // ── v12: 선사시대 거대 포식자 2종 — 사르코수쿠스(거대 악어 · 약 11.5m) · 티타노보아(초대형 뱀 · 약 13m) ──
  //   longBody: 몸이 아주 길어 우리 안에서도 가운데 부근만 배회(벽 뚫음 방지)
  { id: 'sarcosuchus', name: '사르코수쿠스', emoji: '🐊', feature: 'croco', color: '#55622f', belly: '#c2b37a', accent: '#2b3218', scale: 1.06, speed: 5.4, eat: 2.8, hp: 1850, locked: false, count: 1, longBody: true, skill: { id: 'deathRoll', name: '데스 롤', kind: 'aoe', cd: 5.4, dur: 1.15, hit: 0.55, range: 2.0, rangePerScale: 5.0, halfArc: 3.15, damage: 54, impulse: 74, up: 24, sound: 'roll' } },
  // v14: 티타노보아 전체 크기 1/2.3배 (4.35m) — 길이·굵기·히트박스·이름표 높이·스킬 사거리가 dn.scale 에 비례해 함께 줄어든다
  // v15: 굵기·높이(scale 1/2.3)는 v14 그대로, 몸길이만 약 2배(약 10.8m) — BoaView 28세그먼트(간격 0.85 유지)
  //   body: 머리·마지막 세그먼트의 로컬 z(스케일 전) — 히트박스(긴 캡슐)·근접/폭발 판정이 이 축을 따라간다
  //   rangePerScale 9.2 → 휘감아 날리기 사거리 2.0 + 9.2×(1/2.3) ≈ 6.0m (길어진 몸길이에 맞춤, v14는 4.1m)
  { id: 'titanoboa', name: '티타노보아', emoji: '🐍', feature: 'boa', color: '#6f5b2c', belly: '#d6c48c', accent: '#30261a', scale: 1 / 2.3, speed: 5.8, eat: 3.0, hp: 1750, locked: false, count: 1, longBody: true, body: { front: 2.05, back: -21.25 }, segments: 28, skill: { id: 'constrictFling', name: '휘감아 날리기', kind: 'aoe', cd: 5.0, dur: 1.05, hit: 0.56, range: 2.0, rangePerScale: 9.2, halfArc: 3.15, damage: 50, impulse: 72, up: 23, sound: 'whip' } },
];
// 🚨 v9: 공룡 난동으로 인한 경찰·군인 출동 — 탈출한 공룡이 돌아다니는 동안 천천히 오르는 지명수배 점수(초당)·탈출 순간 점수
// v10: 공룡 고유 스킬(전부 초강력 넉백) — 종별 쿨타임·사거리·피해·임펄스·상향 (v12: 사르코수쿠스·티타노보아 추가로 12종)
const _dinoSkills = DINO_SPECIES.map((x) => x.skill).filter(Boolean);
export const DINO_SKILLS = Object.fromEntries(DINO_SPECIES.map((x) => [x.id, x.skill]));
export const DINO_SKILL_IDS = _dinoSkills.map((k) => k.id);
export const DINO_SKILL_COUNT = _dinoSkills.length;
export const DINO_WANTED = { escapeScore: 2.2, rampagePerSec: 0.085, maxStarScore: 14, attackScore: 0.35 };
export const SECURITY_KEY_DROP = 0.4; // 보안요원 처치 시 열쇠 드롭 확률

// ── 재해 이벤트 ─────────────────────────────────────────────
export const DISASTERS = {
  tornado: {
    id: 'tornado', emoji: '🌪️', name: '토네이도', duration: 7.0, radius: 18.0,
    pull: 26, spin: 34, lift: 58, cooldown: 4,
    desc: '공원을 누비는 거대한 회오리! 더미들을 빙글빙글 빨아 올렸다가 내던집니다',
  },
  meteor: {
    id: 'meteor', emoji: '☄️', name: '운석 비', count: 8, cooldown: 4,
    desc: '하늘에서 운석이 줄줄이 연속 낙하!',
  },
  blackhole: {
    id: 'blackhole', emoji: '🕳️', name: '초대형 블랙홀', duration: 4.5, strength: 200, radius: 230,
    pullAccel: 34, spin: 5.5, expRadius: 14.0, damage: 70, impulse: 46, cooldown: 4,
    desc: '확장된 맵(공원+도시+쥬라기 공원) 전체를 흡입하는 초대형 특이점 · 모든 더미를 빨아들인 뒤 대폭발',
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
  // v9: 무서운 무기를 든 플레이어·공룡을 보고 겁에 질린 더미
  gunFear: ['❗ 총이다!!', '❗ 으악 총!', '❗ 총 들었다!', '❗ 살려줘!'],
  knifeFear: ['❗ 칼이다!!', '❗ 으악 칼!', '❗ 도망쳐!', '❗ 무서워!'],
  dinoFear: ['❗ 공룡이다!!', '❗ 도망쳐!!', '❗ 으아악!', '❗ 살려줘!'],
  brawl: ['한판 붙자!', '죽어라!', '맞아라!', '덤벼!'],
  // v15: 7초 달리고 지친 더미의 가쁜 숨
  pant: ['헉…', '헉헉…', '허억…', '숨… 차…', '헉헉…'],
  // v16: 중세시대 마을 기사 더미의 외침
  knight: ['돌격!!', '받아라!', '적이다!!', '가자!!', '토벌하라!', '칼을 들어라!'],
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
// 기본 장착(4칸): 무료 도구 중 앞의 4개(잡기·펀치·망치·배트)를 자동 장착
export function defaultEquipped(unlocked = FREE_WEAPONS) {
  const own = new Set(unlocked);
  const eq = new Array(SLOT_COUNT).fill(null);
  const order = WEAPON_IDS.filter((id) => own.has(id));
  for (let i = 0; i < SLOT_COUNT && i < order.length; i++) eq[i] = order[i];
  return eq;
}

export function defaultSave() {
  return {
    v: SAVE_VERSION,
    coins: START_COINS,
    unlocked: [...FREE_WEAPONS],
    equipped: defaultEquipped(FREE_WEAPONS),
    slot: 0,
    skinsUnlocked: [...FREE_SKINS],
    skin: 'crash',
    stage: DEFAULT_STAGE,
    kills: 0,
    totalDamage: 0,
    bestCombo: 0,
    mute: false,
    showNumbers: true,
    showCombo: true,
    compactButtons: false, // v15: 설정 — 게임 조작/상단/핫바 버튼을 작게 (기본 false = 원래 크기)
    wantedEnabled: true,
    parkWantedEnabled: true, // v11: 설정 — 공원에서도 경찰·군인 출동 (기본 true = 기존 동작 유지)
    dummyBrawl: false, // v9: 설정 — 더미들끼리 서로 싸우기
    playerSkin: defaultPlayerSkin(), // v9: 플레이어 부위별 커스텀 스킨
    seenHint: false,
  };
}

// ── v9: 플레이어 커스텀 스킨 (부위별 개별 색상·모자 스타일) ──────────
export const PLAYER_SKIN_DEFAULT = {
  hatStyle: 'cap', // 'cap' 야구모자 | 'beanie' 비니 | 'none' 없음
  hat: '#ffd23f',
  shirt: '#4f8ef7',
  pants: '#1e2a44',
  gloves: '#ffd23f',
  body: '#f2c79b',
  shoes: '#2a2f3a',
};
export const PLAYER_SKIN_PARTS = [
  { key: 'hat', label: '🧢 모자', hasStyle: true },
  { key: 'shirt', label: '👕 옷(상의)' },
  { key: 'pants', label: '👖 바지' },
  { key: 'gloves', label: '🧤 장갑' },
  { key: 'body', label: '🙂 몸(피부)' },
  { key: 'shoes', label: '👟 신발' },
];
export const PLAYER_SKIN_PALETTE = [
  '#ffd23f', '#ff6b35', '#e63946', '#ff8fab', '#c084fc', '#8b5cf6',
  '#4f8ef7', '#38bdf8', '#22d3ee', '#2dd4bf', '#4ade80', '#a3e635',
  '#ffffff', '#cbd5e1', '#94a3b8', '#64748b', '#2a2f3a', '#1e2a44',
  '#f2c79b', '#d9a066', '#a86b3c', '#6b4423', '#b07a45', '#8a5a2b',
];
export const HAT_STYLES = [
  { id: 'cap', label: '🧢 야구모자' },
  { id: 'beanie', label: '🧶 비니' },
  { id: 'none', label: '🚫 없음' },
];
export function defaultPlayerSkin() { return { ...PLAYER_SKIN_DEFAULT }; }
export function sanitizePlayerSkin(raw) {
  const out = defaultPlayerSkin();
  if (!raw || typeof raw !== 'object') return out;
  if (HAT_STYLES.some((h) => h.id === raw.hatStyle)) out.hatStyle = raw.hatStyle;
  for (const k of ['hat', 'shirt', 'pants', 'gloves', 'body', 'shoes']) {
    if (typeof raw[k] === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw[k])) out[k] = raw[k].toLowerCase();
  }
  return out;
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
  // v9: 7칸 인벤토리(equipped) — 구 세이브(v8 이하 4칸)는 앞 4칸을 그대로 옮기고 남은 3칸을 보유 도구로 자동으로 채운다.
  // 이미 7칸짜리 equipped 배열이 있으면 사용자가 비워 둔 빈 칸(null)은 그대로 둔다.
  const owned = new Set(out.unlocked);
  const eq = new Array(SLOT_COUNT).fill(null);
  const used = new Set();
  const hasEqArray = Array.isArray(src.equipped);
  if (hasEqArray) {
    for (let i = 0; i < SLOT_COUNT; i++) {
      const id = src.equipped[i];
      if (typeof id === 'string' && owned.has(id) && !used.has(id)) { eq[i] = id; used.add(id); }
    }
  }
  // 구버전(4칸)에서 확장된 경우 · 장착 정보가 아예 없는 경우 → 빈 칸을 보유 도구로 채운다
  if (!hasEqArray || !eq.some((x) => !!x) || src.equipped.length < SLOT_COUNT) {
    const pool = WEAPON_IDS.filter((id) => owned.has(id) && !used.has(id));
    for (let i = 0; i < SLOT_COUNT; i++) {
      if (!eq[i] && pool.length) { const id = pool.shift(); eq[i] = id; }
    }
  }
  // v12: 새 무료 도구 '히어로 알약' — 구버전 세이브(raw.unlocked 에 hero_pill 없음)에서 빈 칸이 있으면 자동 장착한다.
  //   이미 hero_pill 을 가진(v12 이후) 세이브의 빈 칸(null)은 사용자가 버워 둔 그대로 둔다.
  const rawUnlocked = Array.isArray(src.unlocked) ? src.unlocked : [];
  if (!rawUnlocked.includes('hero_pill') && !eq.includes('hero_pill')) {
    const empty = eq.indexOf(null);
    if (empty >= 0) eq[empty] = 'hero_pill';
  }
  out.equipped = eq;
  let slot = Number.isFinite(+src.slot) ? Math.floor(+src.slot) : 0;
  if (slot < 0 || slot >= SLOT_COUNT || !eq[slot]) slot = Math.max(0, eq.findIndex((x) => !!x));
  out.slot = slot;
  // 숫자 팝업 표시 (기본 true)
  out.showNumbers = src.showNumbers === undefined ? true : !!src.showNumbers;
  out.showCombo = src.showCombo === undefined ? true : !!src.showCombo;
  out.compactButtons = src.compactButtons === undefined ? false : !!src.compactButtons; // v15: 버튼 작게 (기본 false)
  // 경찰·군인 출동 (지명수배) ON/OFF — 기본 true
  out.wantedEnabled = src.wantedEnabled === undefined ? true : !!src.wantedEnabled;
  // v11: 공원 경찰·군인 출동 ON/OFF — 기본 true (구버전 세이브는 undefined → true로 호환)
  out.parkWantedEnabled = src.parkWantedEnabled === undefined ? true : !!src.parkWantedEnabled;
  // v9: 더미끼리 싸우기 (기본 false) · 플레이어 커스텀 스킨
  out.dummyBrawl = !!src.dummyBrawl;
  out.playerSkin = sanitizePlayerSkin(src.playerSkin);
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
  // 빈 슬롯이 있으면 자동 장착 (꽉 찼으면 교체 안내 — equippedSlot: -1)
  let equippedSlot = -1;
  if (!Array.isArray(save.equipped) || save.equipped.length !== SLOT_COUNT) save.equipped = defaultEquipped(save.unlocked);
  const empty = save.equipped.indexOf(null);
  if (empty >= 0) { save.equipped[empty] = id; equippedSlot = empty; }
  return { ok: true, item: w, spent: w.price, equippedSlot };
}

// 도구를 지정 슬롯(0..3)에 장착. slotIndex 생략 시: 이미 장착돼 있으면 그 슬롯, 빈 슬롯 우선, 없으면 실패(reason:'full').
export function equipWeapon(save, id, slotIndex = null) {
  const w = WEAPON_BY_ID[id];
  if (!w) return { ok: false, reason: 'unknown' };
  if (!save.unlocked.includes(id)) return { ok: false, reason: 'locked' };
  if (!Array.isArray(save.equipped) || save.equipped.length !== SLOT_COUNT) save.equipped = defaultEquipped(save.unlocked);
  const eq = save.equipped;
  const cur = eq.indexOf(id);
  if (slotIndex === null || slotIndex === undefined) {
    if (cur >= 0) return { ok: true, slot: cur, replaced: null, already: true };
    const empty = eq.indexOf(null);
    if (empty < 0) return { ok: false, reason: 'full' };
    eq[empty] = id;
    return { ok: true, slot: empty, replaced: null };
  }
  slotIndex = Math.floor(slotIndex);
  if (slotIndex < 0 || slotIndex >= SLOT_COUNT) return { ok: false, reason: 'badSlot' };
  if (cur === slotIndex) return { ok: true, slot: slotIndex, replaced: null, already: true };
  const prev = eq[slotIndex];
  if (cur >= 0) {
    // 다른 슬롯에 이미 있던 도구 → 두 슬롯을 맞바꾼다
    eq[cur] = prev;
    eq[slotIndex] = id;
    return { ok: true, slot: slotIndex, replaced: prev, swappedFrom: cur };
  }
  eq[slotIndex] = id;
  return { ok: true, slot: slotIndex, replaced: prev };
}

// 슬롯(0..3)의 도구를 장착 해제
export function unequipWeapon(save, slotIndex) {
  if (!Array.isArray(save.equipped) || save.equipped.length !== SLOT_COUNT) return { ok: false, reason: 'badSlot' };
  slotIndex = Math.floor(slotIndex);
  if (slotIndex < 0 || slotIndex >= SLOT_COUNT || !save.equipped[slotIndex]) return { ok: false, reason: 'badSlot' };
  const removed = save.equipped[slotIndex];
  save.equipped[slotIndex] = null;
  return { ok: true, removed, slot: slotIndex };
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
