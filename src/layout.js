// layout.js — 스테이지별 순수 데이터(장애물·웨이포인트·스폰·파괴 가능 오브젝트). three.js 의존 없음
import { STAGES } from './config.js?v=16';
import { mulberry32, clamp } from './physics.js?v=16';

// 장애물의 대략 반경 — 원기둥은 o.r, 상자(o.box)는 외접 반지름
function obsRadius(o) { return o.box ? Math.hypot(o.hw, o.hd) : o.r; }

// 원형 충돌체(플레이어·더미)를 경계와 장애물 밖으로 밀어낸다 (원기둥 + 직사각 상자 장애물 지원)
export function resolveCircle(x, z, r, obstacles, halfX, halfZ) {
  let px = clamp(x, -halfX + r, halfX - r);
  let pz = clamp(z, -halfZ + r, halfZ - r);
  if (obstacles && obstacles.length) {
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
        if (o.enabled === false) continue;
        if (o.box) {
          // 원 ↔ 축 정렬 상자(AABB) 충돌
          const cx = clamp(px, o.x - o.hw, o.x + o.hw);
          const cz = clamp(pz, o.z - o.hd, o.z + o.hd);
          const dx = px - cx, dz = pz - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) continue;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            px = cx + (dx / d) * r; pz = cz + (dz / d) * r;
          } else {
            // 상자 안에 파고든 경우 가장 가까운 모서리로 밀어낸다
            const dl = px - (o.x - o.hw), dr = (o.x + o.hw) - px, dt = pz - (o.z - o.hd), db = (o.z + o.hd) - pz;
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) px = o.x - o.hw - r;
            else if (m === dr) px = o.x + o.hw + r;
            else if (m === dt) pz = o.z - o.hd - r;
            else pz = o.z + o.hd + r;
          }
          continue;
        }
        const dx = px - o.x, dz = pz - o.z;
        const rr = o.r + r;
        if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        let d = Math.sqrt(d2);
        let ux = dx, uz = dz;
        if (d < 1e-4) { d = 1; ux = 1; uz = 0; } // 정확히 중심에 있으면 오른쪽으로 밀어냄
        else { ux = dx / d; uz = dz / d; }
        px = o.x + ux * rr;
        pz = o.z + uz * rr;
      }
      px = clamp(px, -halfX + r, halfX - r);
      pz = clamp(pz, -halfZ + r, halfZ - r);
    }
  }
  return { x: px, z: pz };
}

function distToObstacles(x, z, obstacles) {
  let best = Infinity;
  for (const o of obstacles) {
    if (o.box || o.enabled === false) continue;
    const d = Math.hypot(x - o.x, z - o.z) - o.r;
    if (d < best) best = d;
  }
  return best;
}

// ── 맵 구역 상수 (v9: 3배 확대 + 도시 분리) ──────────────────
// 공원은 자체 350m×350m(반 175) + 서쪽 쥬라기 공원 84m → x -259..175. 동쪽 끝(x 175..259)은 울타리로 막아 비어 있는 경계 지대.
export const WORLD_HALF_X = 259;
export const CITY_ZONE = { x0: 102, x1: 149, z0: -98, z1: 98, roadZ0: -4.5, roadZ1: 4.5, streetX0: 118, streetX1: 124 };
export const JURASSIC_ZONE = { x0: -259, x1: -175, z0: -175, z1: 175, pathZ0: -3, pathZ1: 3 };
export const PARK_SCALE = 1.75;   // 기존 공원 100m 반경 → 175m (면적 약 3.06배)
// 도시 맵은 공원과 완전히 분리된 독립 맵 — 도시 구역 판정은 도시 스테이지에서만 참
export function isCityZone(x, z) {
  return Math.abs(x) <= 151 && Math.abs(z) <= 151;
}
export function isJurassicZone(x, z) {
  return x <= -175 && x >= -259 && z >= -176 && z <= 176;
}

// ── 쥬라기 공원 우리 배치(12개) ───────────────────────────────
// 서쪽 구역(x -148..-104)에 2열 × 6줄 우리, 가운데 복도(x -128..-124)로 연결.
//   기존 5줄(z -96..-8) 북쪽 절반 + v12 남쪽에 입구 길(z -3..3) 건너 새 1줄(z 8..24 — 사르코수쿠스·티타노보아).
const PEN_ROWS = [[8, 24], [-96, -80], [-78, -62], [-60, -44], [-42, -26], [-24, -8]];
// 종 순서: 입구에 가까운 남쪽 줄부터 (티라노·스피노·랩터·바리오닉스·카르노·기가·알로·딜로, 북쪽 두 우리가 잠긴 인도미누스/D-렉스, 가장 남쪽 새 줄이 사르코수쿠스/티타노보아)
export const PEN_SPECIES_ORDER = ['trex', 'spino', 'raptor', 'baryonyx', 'carno', 'giga', 'allo', 'dilo', 'indominus', 'drex', 'sarcosuchus', 'titanoboa'];

// ── 🌳 공원 (기본 맵, 200m × 200m) ───────────────────────────
// 중앙 분수 광장(반지름 9.6m) · 십자 산책로 · 둘레 산책로(42m) 밖으로 200m 확장.
// 광장과 둘레 산책로 사이 사방에 작은 위험지대 4곳(용암·산성·얼음·사자 출몰)이 있다.
export const PARK_HALF = 100 * 1.75;   // v9: 공원 반경 100m → 175m (생성 좌표는 기존 100m 기준 × 1.75)
const PATH_HALF = 2.4;    // 십자 산책로 반폭
const PLAZA_R = 9.6;      // 중앙 분수 광장 반지름
const RING_R = 42.0;      // 둘레 산책로 반지름
const RING_HALF = 1.8;

// 위험지대 (중앙 광장에서 25~41m — 걸어가거나 더미를 던져 넣기 좋은 거리)
export const PARK_HAZARDS = [
  { type: 'lava', name: '용암 지대', x: 22, z: 24, r: 6.5 },
  { type: 'acid', name: '산성 웅덩이', x: -22, z: 25, r: 6.0 },
  { type: 'ice', name: '얼음 지대', x: -20, z: -20, r: 8.5 },
  { type: 'lion', name: '사자 출몰 지역', x: 22, z: -22, hw: 6.5, hd: 6.5 },
];

function buildPark() {
  // v10: 여기서 만드는 좌표는 확대 전(100m 기준) — scaleParkLayout 이 마지막에 ×PARK_SCALE(1.75) 로 늘린다.
  //   (PARK_HALF(175)를 그대로 쓰면 나무·꽃밭·스폰·파괴물이 또 ×1.75 되어 공원 밖 최대 ±306m 까지 흩어졌다)
  const H = PARK_HALF / PARK_SCALE;
  const rng = mulberry32(20261225);
  const obstacles = [];
  const trees = [], lamps = [], benches = [], bins = [], flowerBeds = [], breakables = [];
  const waypoints = [], spawns = [];
  const addObs = (o) => { obstacles.push(o); return o; };
  const hazards = PARK_HAZARDS.map((h) => ({ ...h }));
  const hazardPad = (x, z, extra = 0) => {
    for (const h of hazards) {
      if (h.type === 'lion') {
        if (Math.abs(x - h.x) < h.hw + extra && Math.abs(z - h.z) < h.hd + extra) return true;
      } else if (Math.hypot(x - h.x, z - h.z) < h.r + extra) return true;
    }
    return false;
  };

  // 중앙 분수대
  addObs({ x: 0, z: 0, r: 3.15, h: 1.38, kind: 'fountain' });

  // 가로등 (십자 산책로 가장자리 + 둘레 산책로 바깥쪽 + 외곽 링)
  const lampPos = [];
  const lampEdge = PATH_HALF + 0.85;
  for (const d of [14, 26, 42, 58, 74, 90]) {
    lampPos.push([-d, lampEdge], [d, lampEdge], [-d, -lampEdge], [d, -lampEdge]);
    lampPos.push([lampEdge, d], [-lampEdge, d], [lampEdge, -d], [-lampEdge, -d]);
  }
  for (let k = 0; k < 16; k++) {
    const a = (k * 22.5 + 11.25) * Math.PI / 180;
    lampPos.push([Math.cos(a) * (RING_R + RING_HALF + 1.0), Math.sin(a) * (RING_R + RING_HALF + 1.0)]);
  }
  for (let k = 0; k < 16; k++) {
    const a = (k * 22.5) * Math.PI / 180;
    const lx = Math.cos(a) * 72, lz = Math.sin(a) * 72;
    if (!hazardPad(lx, lz, 1.0)) lampPos.push([lx, lz]);
  }
  for (const [x, z] of lampPos) { if (hazardPad(x, z, 0.6)) continue; lamps.push({ x, z }); addObs({ x, z, r: 0.26, h: 3.3, kind: 'lamp' }); }

  // 광장 둘레 벤치 8개 (광장 바깥 r=12, 중심을 바라봄)
  for (let k = 0; k < 8; k++) {
    const a = (22.5 + k * 45) * Math.PI / 180;
    const x = Math.cos(a) * 12.0, z = Math.sin(a) * 12.0;
    const yaw = Math.atan2(-x, -z);
    benches.push({ x, z, yaw });
    addObs({ x, z, r: 0.95, h: 0.85, kind: 'bench' });
  }
  // 둘레 산책로 바깥쪽 벤치 12개
  for (let k = 0; k < 12; k++) {
    const a = (30 + k * 30) * Math.PI / 180;
    const x = Math.cos(a) * (RING_R + RING_HALF + 2.4), z = Math.sin(a) * (RING_R + RING_HALF + 2.4);
    const yaw = Math.atan2(-x, -z);
    benches.push({ x, z, yaw });
    addObs({ x, z, r: 0.95, h: 0.85, kind: 'bench' });
  }
  // 외곽 링 벤치 12개
  for (let k = 0; k < 12; k++) {
    const a = (15 + k * 30) * Math.PI / 180;
    const x = Math.cos(a) * 68, z = Math.sin(a) * 68;
    if (hazardPad(x, z, 1.5)) continue;
    const yaw = Math.atan2(-x, -z);
    benches.push({ x, z, yaw });
    addObs({ x, z, r: 0.95, h: 0.85, kind: 'bench' });
  }

  // 쓰레기통
  for (const [x, z] of [[6.9, 6.9], [-6.9, 6.9], [6.9, -6.9], [-6.9, -6.9], [19.4, 3.6], [-19.4, -3.6], [38, 3.6], [-38, -3.6], [3.6, 46], [-3.6, -46], [3.6, -78], [-3.6, 78]]) {
    if (hazardPad(x, z, 0.6)) continue;
    bins.push({ x, z }); addObs({ x, z, r: 0.34, h: 0.95, kind: 'bin' });
  }

  // 정자(가제보) 기둥 — 외곽 남서쪽
  const gazebo = { x: -58, z: -30 };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addObs({ x: gazebo.x + sx * 1.9, z: gazebo.z + sz * 1.9, r: 0.3, h: 3.0, kind: 'gazebo' });
  }
  // 입구 아치 기둥 (남쪽 경계)
  const arch = { x: 0, z: -(H - 3.4) };
  for (const sx of [-1, 1]) addObs({ x: arch.x + sx * 2.7, z: arch.z, r: 0.32, h: 4.2, kind: 'arch' });

  // 파괴 가능 오브젝트 — 200m 공원 전역에 고르게 배치
  const addBreakable = (type, x, z, yaw, opt = {}) => {
    const def = {
      crateTower: { hp: 55, radius: 1.05, height: 3.0, pieces: 14 },
      scarecrow: { hp: 40, radius: 0.55, height: 2.2, pieces: 10 },
      sign: { hp: 30, radius: 0.6, height: 1.7, pieces: 8 },
      bench: { hp: 45, radius: 1.0, height: 0.85, pieces: 10 },
      fence: { hp: 18, radius: 0.95, height: 0.8, pieces: 8 },
    }[type];
    const b = { id: `b${breakables.length}`, type, x, z, yaw, hp: def.hp, maxHp: def.hp, radius: def.radius, height: def.height, pieces: def.pieces, ...opt };
    breakables.push(b);
    return b;
  };
  addBreakable('crateTower', 10.6, 9.6, 0.35);
  addBreakable('crateTower', -11.6, -9.6, -0.4);
  addBreakable('crateTower', 12.6, -10.6, 0.9);
  addBreakable('crateTower', 34.0, 13.0, 0.2);
  addBreakable('crateTower', -34.0, 14.0, -0.5);
  addBreakable('crateTower', 32.0, -38.0, 0.7);
  addBreakable('crateTower', -38.0, -24.0, 0.1);
  addBreakable('crateTower', 58.0, 24.0, -0.3);
  addBreakable('crateTower', -60.0, -58.0, 0.5);
  addBreakable('crateTower', 60.0, -58.0, -0.2);
  addBreakable('crateTower', -62.0, 58.0, 0.4);
  addBreakable('crateTower', 8.0, 70.0, -0.35);
  addBreakable('scarecrow', -17.6, 9.2, 0.5);
  addBreakable('scarecrow', 17.6, 12.2, -0.6);
  addBreakable('scarecrow', -44.0, -17.0, 0.3);
  addBreakable('scarecrow', 46.0, -18.0, -0.4);
  addBreakable('scarecrow', -68.0, 66.0, 0.6);
  addBreakable('scarecrow', 44.0, 62.0, -0.2);
  addBreakable('scarecrow', 72.0, -52.0, 0.25);
  addBreakable('scarecrow', -40.0, 68.0, -0.3);
  addBreakable('sign', 5.8, -13.8, 0.25);
  addBreakable('sign', -5.8, 15.4, -0.25);
  addBreakable('sign', 7.5, 58.0, 0.15);
  addBreakable('sign', -7.5, -58.0, -0.15);
  addBreakable('sign', 58.0, 6.0, 0.4);
  addBreakable('sign', -72.0, 6.0, -0.4);
  addBreakable('bench', 14.4, 5.4, Math.PI);
  addBreakable('bench', -14.4, -5.4, 0);
  addBreakable('bench', 40.0, 40.0, 0.6);
  addBreakable('bench', -34.0, -36.0, 2.2);
  addBreakable('bench', -16.0, 62.0, -1.0);
  addBreakable('bench', 44.0, 34.0, 1.4);
  addBreakable('bench', 0.0, 82.0, 0.2);
  addBreakable('bench', -64.0, -8.0, 1.7);

  // 나무 — v9: 3배 확대된 공원을 3배 촘촘히 채운다 (210그루)
  let guard = 0;
  while (trees.length < 210 && guard++ < 120000) {
    const x = (rng() * 2 - 1) * (H - 6), z = (rng() * 2 - 1) * (H - 6);
    const r = Math.hypot(x, z);
    if (r < 14.5) continue;
    if (Math.abs(x) < 5.6 || Math.abs(z) < 5.6) continue;
    if (Math.abs(r - RING_R) < 4.2) continue;
    if (hazardPad(x, z, 2.6)) continue;
    if (Math.hypot(x - gazebo.x, z - gazebo.z) < 7.4) continue;
    if (Math.hypot(x - arch.x, z - arch.z) < 6.0) continue;
    if (distToObstacles(x, z, obstacles) < 2.4) continue;
    if (breakables.some((b) => Math.hypot(b.x - x, b.z - z) < b.radius + 2.3)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 6.4)) continue;
    if (Math.abs(x - 0) < 6.0 && Math.abs(z - 12.5) < 4.0) continue; // 플레이어 시작 지점
    const scale = 0.88 + rng() * 0.5;
    trees.push({ x, z, scale, seed: rng() });
    addObs({ x, z, r: 0.62 * scale, h: 2.7 * scale, kind: 'tree' });
  }
  // 동쪽 경계 지대(및 확장 바깥)에도 나무를 그려 숲처럼 휑하지 않게
  for (let k = 0; k < 46; k++) {
    const x = (rng() * 2 - 1) * (H - 4), z = (rng() * 2 - 1) * (H - 4);
    if (Math.hypot(x, z) < 14.5 || Math.abs(x) < 5.6 || Math.abs(z) < 5.6) continue;
    if (distToObstacles(x, z, obstacles) < 1.8) continue;
    if (hazardPad(x, z, 1.8)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.2)) continue;
    const scale = 0.75 + rng() * 0.4;
    trees.push({ x, z, scale, seed: rng() });
  }

  // 꽃밭 — 48곳
  guard = 0;
  while (flowerBeds.length < 48 && guard++ < 80000) {
    const x = (rng() * 2 - 1) * (H - 5), z = (rng() * 2 - 1) * (H - 5);
    const r = Math.hypot(x, z);
    if (r < 15.0) continue;
    if (Math.abs(x) < 4.8 || Math.abs(z) < 4.8) continue;
    if (Math.abs(r - RING_R) < 5.0) continue;
    if (hazardPad(x, z, 2.6)) continue;
    if (distToObstacles(x, z, obstacles) < 2.6) continue;
    if (breakables.some((b) => Math.hypot(b.x - x, b.z - z) < b.radius + 2.8)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.4)) continue;
    if (flowerBeds.some((f) => Math.hypot(f.x - x, f.z - z) < 7.2)) continue;
    flowerBeds.push({ x, z, r: 1.9, seed: rng() });
  }
  // 첫 꽃밭은 울타리(파괴 가능)로 둘러싼다
  if (flowerBeds[0]) {
    const fb = flowerBeds[0]; const d = fb.r + 0.55;
    addBreakable('fence', fb.x, fb.z - d, 0);
    addBreakable('fence', fb.x, fb.z + d, 0);
    addBreakable('fence', fb.x - d, fb.z, Math.PI / 2);
    addBreakable('fence', fb.x + d, fb.z, Math.PI / 2);
  }

  // ── 웨이포인트 (200m 공원 전체를 활동 반경으로, 위험지대 안쪽은 피한다) ──
  const tryWay = (x, z) => {
    if (hazardPad(x, z, 1.2)) return;
    const res = resolveCircle(x, z, 0.7, obstacles, H - 2.5, H - 2.5);
    if (Math.hypot(res.x - x, res.z - z) < 1.2) waypoints.push({ x: res.x, z: res.z });
  };
  for (let k = 0; k < 8; k++) { const a = (22.5 + k * 45) * Math.PI / 180; tryWay(Math.cos(a) * 6.4, Math.sin(a) * 6.4); }
  for (let k = 0; k < 24; k++) { const a = (k * 15 + 7.5) * Math.PI / 180; tryWay(Math.cos(a) * RING_R, Math.sin(a) * RING_R); }
  for (let k = 0; k < 20; k++) { const a = (k * 18 + 9) * Math.PI / 180; tryWay(Math.cos(a) * 58, Math.sin(a) * 58); }
  for (let k = 0; k < 20; k++) { const a = (k * 18) * Math.PI / 180; tryWay(Math.cos(a) * 78, Math.sin(a) * 78); }
  for (let k = 0; k < 16; k++) { const a = (k * 22.5 + 11.25) * Math.PI / 180; tryWay(Math.cos(a) * 91, Math.sin(a) * 91); }
  for (const d of [10.2, 22, 30, 38, 46, 54, 62, 70, 78, 86, 94]) {
    for (const [x, z] of [[-d, 0], [d, 0], [0, -d], [0, d]]) tryWay(x, z);
  }
  for (const [rr, cnt] of [[18, 12], [30, 16], [50, 24], [66, 24], [84, 24], [94, 24]]) {
    for (let k = 0; k < cnt; k++) { const a = (k / cnt) * Math.PI * 2 + 0.13; tryWay(Math.cos(a) * rr, Math.sin(a) * rr); }
  }
  for (const [x, z] of [[-6.9, 0], [6.9, 0], [0, 6.9], [0, -6.9], [64, 64], [-64, 64], [64, -64], [-64, -64], [gazebo.x, gazebo.z], [arch.x, arch.z + 3]]) tryWay(x, z);

  // ── 스폰 지점 (28마리를 공원 전역에 골고루: 광장 둘레 · 위험지대 옆 · 산책로 · 외곽 링 · 십자 산책로 끝) ──
  const trySpawn = (x, z) => {
    if (hazardPad(x, z, 2.4)) return;
    const res = resolveCircle(x, z, 0.9, obstacles, H - 2, H - 2);
    if (Math.hypot(res.x - x, res.z - z) < 1.0) spawns.push({ x: res.x, z: res.z });
  };
  for (let k = 0; k < 8; k++) { const a = (k * 45) * Math.PI / 180; trySpawn(Math.cos(a) * 11.3, Math.sin(a) * 11.3); }
  for (let k = 0; k < 8; k++) { const a = (22.5 + k * 45) * Math.PI / 180; trySpawn(Math.cos(a) * 17.5, Math.sin(a) * 17.5); }
  for (let k = 0; k < 8; k++) { const a = (k * 45) * Math.PI / 180; trySpawn(Math.cos(a) * 27.5, Math.sin(a) * 27.5); }
  for (let k = 0; k < 12; k++) { const a = (k * 30 + 15) * Math.PI / 180; trySpawn(Math.cos(a) * RING_R, Math.sin(a) * RING_R); }
  for (let k = 0; k < 12; k++) { const a = (k * 30 + 15) * Math.PI / 180; trySpawn(Math.cos(a) * 58, Math.sin(a) * 58); }
  for (let k = 0; k < 12; k++) { const a = (k * 30) * Math.PI / 180; trySpawn(Math.cos(a) * 72, Math.sin(a) * 72); }
  for (let k = 0; k < 12; k++) { const a = (k * 30) * Math.PI / 180; trySpawn(Math.cos(a) * 86, Math.sin(a) * 86); }
  for (const d of [42, 58, 76, 92]) for (const [x, z] of [[-d, 0], [d, 0], [0, -d], [0, d]]) trySpawn(x, z);
  for (const [rr, cnt] of [[22, 16], [34, 20], [50, 24], [65, 24], [79, 24], [84, 20], [90, 24], [96, 24]]) {
    for (let k = 0; k < cnt; k++) { const a = (k / cnt) * Math.PI * 2 + 0.21; trySpawn(Math.cos(a) * rr, Math.sin(a) * rr); }
  }
  // v9: 확장 공원용 추가 파괴 가능 오브젝트(외곽까지 고르게)
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI * 2 + 0.37;
    const rr = (k % 2 ? 55 : 84) + rng() * 6;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (hazardPad(x, z, 2.2) || distToObstacles(x, z, obstacles) < 2.2) continue;
    if (breakables.some((b) => Math.hypot(b.x - x, b.z - z) < 5)) continue;
    addBreakable(['crateTower', 'sign', 'bench', 'scarecrow'][k % 4], x, z, rng() * 3);
  }

  // ══════════════════════════════════════════════════════════
  // 🏙️ 도시 구역 (동쪽 x 102..149) — 건물 54채 · 도로 · 인도 · 횡단보도 · 신호등 · 사람 26명
  // ══════════════════════════════════════════════════════════
  const cityBuildings = [], cityLamps = [], signals = [], citySpawns = [], cityWaypoints = [];
  {
    const CZ = CITY_ZONE;
    const blockDefs = []; // v9: 도시는 독립 맵(buildCity)으로 분리 — 공원에는 도시 구역이 없다
    const palette = ['#b8b0a2', '#a8b6c6', '#c9a98a'];
    const heights = [10];
    let bi = 0;
    for (let bIdx = 0; bIdx < blockDefs.length; bIdx++) {
      const bd = blockDefs[bIdx];
      const colXs = bd.cols === 1 ? [110.0] : [131.4, 141.6];
      const hw = bd.cols === 1 ? 4.7 : 4.6;
      const hd = 4.5;
      for (let col = 0; col < colXs.length; col++) {
        for (let r = 0; r < 9; r++) {
          const z = bd.south ? (10.6 + r * 10.1) : (-92.0 + r * 10.1);
          const h = heights[(r + col * 4 + bIdx * 3) % heights.length];
          let color = palette[(r * 3 + col * 5 + bIdx) % palette.length];
          if (bIdx === 0 && r === 4 && col === 0) color = '#3b5ba9'; // 경찰서 건물
          if (bIdx === 2 && r === 6 && col === 0) color = '#c95050'; // 소방서 건물
          const b = { x: colXs[col], z, hw, hd, h, color, tier: h <= 12 ? 0 : h <= 17 ? 1 : 2, seed: bi++ };
          cityBuildings.push(b);
          obstacles.push({ x: b.x, z: b.z, hw, hd, h, kind: 'building', box: true, r: 0 });
        }
      }
    }
    // 도시 가로등 (대로 양쪽 인도 + 남북 거리 양쪽)
    const streetLamps = [];
    for (const x of []) { streetLamps.push([x, -6.9], [x, 6.9]); }
    for (const z of []) { streetLamps.push([116.8, z], [125.2, z]); }
    for (const [x, z] of streetLamps) {
      cityLamps.push({ x, z });
      obstacles.push({ x, z, r: 0.24, h: 3.3, kind: 'lamp' });
    }
    // 신호등 (교차로 모서리 4개 + 공원 입구 2개)
    for (const [x, z] of []) {
      signals.push({ x, z });
      obstacles.push({ x, z, r: 0.22, h: 3.7, kind: 'signal' });
    }
    // 도시 사람 스폰 지점 (인도·대로변·남북 거리)
    const tryCitySpawn = (x, z) => {
      const res = resolveCircle(x, z, 0.6, obstacles, WORLD_HALF_X - 1.2, 99);
      if (Math.hypot(res.x - x, res.z - z) > 0.8) return;
      citySpawns.push({ x: res.x, z: res.z });
    };
    for (let x = 106; x <= 146; x += 4) { tryCitySpawn(x, -5.6); tryCitySpawn(x, 5.6); }
    for (let z = -86; z <= 86; z += 8) { tryCitySpawn(117.0, z); tryCitySpawn(125.0, z); }
    for (const z of [-70, -40, -12, 14, 44, 72]) { tryCitySpawn(121.0, z); tryCitySpawn(111.0, z + 3); }
    // 도시 웨이포인트 (인도·대로·남북 거리)
    const tryCityWay = (x, z) => {
      const res = resolveCircle(x, z, 0.6, obstacles, WORLD_HALF_X - 1.2, 99);
      if (Math.hypot(res.x - x, res.z - z) < 0.8) cityWaypoints.push({ x: res.x, z: res.z });
    };
    for (let x = 105; x <= 147; x += 4.2) { tryCityWay(x, -5.4); tryCityWay(x, 5.4); }
    for (let z = -90; z <= 90; z += 7.5) { tryCityWay(117.0, z); tryCityWay(125.0, z); tryCityWay(121, z); }
    for (const x of [105.5, 113.0, 128.0, 146.5]) for (const z of [-50, -20, 20, 50, 80]) tryCityWay(x, z);
    void CZ;
  }

  // ══════════════════════════════════════════════════════════
  // 🦖 쥬라기 공원 구역 (서쪽 x -149..-102) — 우리 12개 · 전기 울타리 · 게이트
  // ══════════════════════════════════════════════════════════
  const pens = [], gates = [], guardSpawns = [], guardWaypoints = [], dinoHomes = [];
  {
    const PEN_W = 20, GATE_HALF = 2.0;
    for (let row = 0; row < PEN_ROWS.length; row++) {
      for (let col = 0; col < 2; col++) {
        // col 0 = 서쪽 열(게이트가 동쪽 복도 쪽), col 1 = 동쪽 열(게이트가 서쪽 복도 쪽)
        const west = col === 0;
        const idx = row * 2 + col; // 남쪽 줄(row 4)이 먼저 번호를 갖도록 아래에서 뒤집는다
        void idx;
        const z0 = PEN_ROWS[PEN_ROWS.length - 1 - row][0], z1 = PEN_ROWS[PEN_ROWS.length - 1 - row][1];
        const x0 = west ? -148 : -124, x1 = west ? -128 : -104;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const penIdx = row * 2 + col;
        const speciesId = PEN_SPECIES_ORDER[penIdx];
        if (west) {
        }
        const gateX = west ? -128 : -124;
        const gateZ = cz;
        const outSign = west ? 1 : -1; // 게이트 밖(복도) 방향
        const gate = {
          penIdx, x: gateX, z: gateZ, yaw: west ? 0 : Math.PI, width: GATE_HALF * 2,
          outX: outSign, outZ: 0,
        };
        const pen = {
          idx: penIdx, speciesId, west, x0, x1, z0, z1, cx, cz, gate, locked: speciesId === 'indominus' || speciesId === 'drex',
        };
        pens.push(pen);
        // 울타리(상자 장애물) — 네 면, 복도 쪽 면은 게이트 자리를 비운 두 토막
        const addWall = (wx, wz, hw, hd) => obstacles.push({ x: wx, z: wz, hw, hd, h: 2.8, kind: 'fence', box: true, r: 0 });
        addWall(cx, z0, PEN_W / 2, 0.18); // 북벽
        addWall(cx, z1, PEN_W / 2, 0.18); // 남벽
        addWall(west ? x0 : x1, cz, 0.18, (z1 - z0) / 2); // 바깥벽
        const segA = (gateZ - GATE_HALF - z0) / 2;
        addWall(gateX, z0 + segA, 0.18, segA);
        const segB = (z1 - (gateZ + GATE_HALF)) / 2;
        addWall(gateX, gateZ + GATE_HALF + segB, 0.18, segB);
        // 게이트 문(닫혀 있을 때만 충돌 — 열면 enabled=false)
        const gateObs = { x: gateX, z: gateZ, hw: 0.22, hd: GATE_HALF, h: 2.9, kind: 'gate', gateIdx: penIdx, box: true, r: 0, enabled: true };
        obstacles.push(gateObs);
        gates.push({ penIdx, speciesId, locked: pen.locked, x: gateX, z: gateZ, width: GATE_HALF * 2, outX: outSign, outZ: 0, obstacle: gateObs });
        dinoHomes.push({ penIdx, cx, cz });
      }
    }
    // 보안요원 초소(남쪽) + 순찰 지점 — v12: 새 우리(사르코수쿠스·티타노보아, z 8..24) 남쪽 길로 옮김
    obstacles.push({ x: -140, z: 34, hw: 4.2, hd: 3.2, h: 4.2, kind: 'station', box: true, r: 0 });
    guardSpawns.push({ x: -112, z: 28 }, { x: -133, z: 28 }, { x: -126, z: -6 }, { x: -126, z: -46 });
    for (const p of [[-112, 28], [-120, 29], [-133, 28], [-138, 46], [-141, 66], [-128, 58], [-112, 52], [-108, 80], [-132, 86], [-126, 20], [-126, -8], [-126, -34], [-126, -62], [-126, -92]]) guardWaypoints.push({ x: p[0], z: p[1] });
  }

  // v9: 1.75배(면적 약 3.06배)로 확대한 공원 레이아웃 — 위치·반지름·문 폭까지 동일 배율
  return scaleParkLayout({
    id: 'park', half: H, halfX: WORLD_HALF_X, halfZ: PARK_HALF, plazaR: PLAZA_R, pathHalf: PATH_HALF, ringR: RING_R, ringHalf: RING_HALF,
    obstacles, waypoints, spawns, playerStart: { x: 0, z: 13.5 },
    trees, lamps, benches, bins, flowerBeds, gazebo, arch, breakables, hazards,
    cityBuildings, cityLamps, signals, citySpawns, cityWaypoints,
    pens, gates, guardSpawns, guardWaypoints, dinoHomes,
  }, PARK_SCALE);
}

// 공원(쥬라기 포함) 레이아웃을 K배 확대 — 위치·충돌 크기·우리·게이트·위험지대를 모두 같은 배율로.
function scaleParkLayout(L, K) {
  const s = (v) => v * K;
  for (const o of L.obstacles) {
    o.x = s(o.x); o.z = s(o.z);
    if (o.box) { o.hw = s(o.hw); o.hd = s(o.hd); } else o.r = s(o.r); // v10: 분수대도 3D 모델과 함께 ×1.75 (충돌 반경 3.15 → 5.51m)
  }
  for (const arr of [L.trees, L.lamps, L.benches, L.bins, L.breakables, L.waypoints, L.spawns, L.guardSpawns, L.guardWaypoints, L.gates, L.dinoHomes]) { // v10: L.gates 중복 스케일(게이트가 -392m 로 두 번 확대되던 버그) 제거
    for (const o of arr) { if (o.x !== undefined) { o.x = s(o.x); o.z = s(o.z); } if (o.cx !== undefined) { o.cx = s(o.cx); o.cz = s(o.cz); } }
  }
  for (const p of L.flowerBeds) { p.x = s(p.x); p.z = s(p.z); p.r = p.r * 1.25; }
  for (const h of L.hazards) { h.x = s(h.x); h.z = s(h.z); if (h.r) h.r = s(h.r); if (h.hw) { h.hw = s(h.hw); h.hd = s(h.hd); } }
  for (const p of L.pens) { p.x0 = s(p.x0); p.x1 = s(p.x1); p.z0 = s(p.z0); p.z1 = s(p.z1); p.cx = s(p.cx); p.cz = s(p.cz); }
  for (const g of L.gates) g.width = s(g.width);
  for (const p of L.pens) { if (p.gate) { p.gate.x = s(p.gate.x); p.gate.z = s(p.gate.z); p.gate.width = s(p.gate.width); } }
  L.plazaR = s(L.plazaR); L.pathHalf = s(L.pathHalf); L.ringR = s(L.ringR); L.ringHalf = s(L.ringHalf);
  if (L.gazebo) { L.gazebo.x = s(L.gazebo.x); L.gazebo.z = s(L.gazebo.z); }
  if (L.arch) { L.arch.x = s(L.arch.x); L.arch.z = s(L.arch.z); }
  L.playerStart = { x: 0, z: 13.5 };
  L.half = s(L.half);
  // 동쪽 경계 지대(x 175..259): 울타리 바깥은 출입 불가 — 큰 경계 상자 장애물로 막는다
  L.obstacles.push({ x: 217.5, z: 0, hw: 42.5, hd: 175, h: 30, kind: 'boundary', box: true, r: 0 });
  return L;
}

// ── 🏠 v9: 거인의 집 (Giant's House) — 초거대 스케일의 사람 집 실내 ──────────
// 플레이어·더미(1.78m)가 개미·장난감처럼 보이는 52m × 44m × 26m 실내.
// 가구의 다리·받침만 충돌 장애물로 두고(식탁 아래를 걸어 다닐 수 있음), 상판·의자 시트는 머리 위로 높게 뜬다.
function buildGiantHouse() {
  const HX = 26, HZ = 22;
  const obstacles = [], waypoints = [], spawns = [], breakables = [];
  const addBox = (x, z, hw, hd, h, kind) => { const o = { x, z, hw, hd, h, kind, box: true, r: 0 }; obstacles.push(o); return o; };
  const addCyl = (x, z, r, h, kind) => { const o = { x, z, r, h, kind }; obstacles.push(o); return o; };

  // ── 거대한 식탁 (서쪽 위: 상판 16m × 9m, 높이 10.5m) ──
  const table = { x: -11, z: -8, hw: 8, hd: 4.5, topY: 10.5, leg: 0.7 };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(table.x + sx * (table.hw - 0.9), table.z + sz * (table.hd - 0.9), 0.62, 0.62, table.topY, 'tableLeg');
  // 식탁 위 거대한 접시·머그컵·포크 (시각 전용)
  table.plate = { x: table.x + 1.6, z: table.z - 0.4, r: 2.3 };
  table.mug = { x: table.x - 3.6, z: table.z + 1.4, r: 0.95, h: 2.6 };
  // ── 거대한 의자 3개 (식탁 남쪽 2, 북쪽 1) ──
  const chairs = [
    { x: -13.6, z: -1.2, yaw: 0 }, { x: -8.2, z: -1.2, yaw: 0 }, { x: -13.6, z: -14.8, yaw: Math.PI },
  ].map((c) => ({ ...c, seatY: 5.6, seatW: 3.8, seatD: 3.6, backH: 6.2 }));
  for (const c of chairs) {
    const s = Math.sin(c.yaw), co = Math.cos(c.yaw);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const lx = sx * (c.seatW / 2 - 0.35), lz = sz * (c.seatD / 2 - 0.35);
      addBox(c.x + lx * co + lz * s, c.z - lx * s + lz * co, 0.34, 0.34, c.seatY, 'chairLeg');
    }
  }
  // ── 거대한 소파 (서쪽 벽, x≈-22.8, z 3) ──
  const sofa = { x: -22.7, z: 3.0, hw: 2.1, hd: 5.2, seatY: 3.0, backY: 6.4 };
  addBox(sofa.x, sofa.z, sofa.hw, sofa.hd, sofa.backY, 'sofa');
  // ── 거실 테이블 (소파 앞: 상판 7m × 4.5m, 높이 5.2m) + 머그컵·책 ──
  const coffee = { x: -14.2, z: 3.2, hw: 3.5, hd: 2.25, topY: 5.2 };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(coffee.x + sx * (coffee.hw - 0.55), coffee.z + sz * (coffee.hd - 0.55), 0.45, 0.45, coffee.topY, 'coffeeLeg');
  coffee.mug = { x: coffee.x - 1.3, z: coffee.z - 0.3, r: 0.8, h: 2.1 };
  coffee.book = { x: coffee.x + 1.4, z: coffee.z + 0.4, w: 2.6, d: 1.9, h: 0.55 };
  // ── 거대한 책장 (북쪽 벽, x -17..-1) ──
  const shelf = { x: -9, z: -21.15, hw: 8, hd: 0.8, h: 21.5, shelves: 6 };
  addBox(shelf.x, shelf.z, shelf.hw, shelf.hd, shelf.h, 'bookshelf');
  // ── 스탠드 조명 (동쪽 위) ──
  const lamp = { x: 6.5, z: -17.5, baseR: 1.7, poleR: 0.2, h: 18.5, shadeR: 2.7, shadeH: 3.4 };
  addCyl(lamp.x, lamp.z, 0.65, lamp.h, 'floorLamp');
  // ── 장난감 블록 더미 (통행 장애물) ──
  const blockPiles = [
    { x: 15.5, z: 9.5, size: 2.3, n: 3, color: '#e63946' },
    { x: 8.0, z: 14.0, size: 1.9, n: 2, color: '#4f8ef7' },
    { x: 18.5, z: -4.5, size: 2.1, n: 2, color: '#4ade80' },
    { x: 2.0, z: 9.0, size: 1.7, n: 1, color: '#ffd23f' },
  ];
  for (const b of blockPiles) addBox(b.x, b.z, b.size * 0.5, b.size * 0.5, b.size * b.n, 'toyBlock');
  // ── 파괴 가능한 장난감 블록 탑 (v9 신규 타입 'blocks') ──
  const addBreakable = (type, x, z, yaw) => {
    const def = { blocks: { hp: 48, radius: 1.15, height: 2.9, pieces: 14 } }[type];
    const b = { id: `b${breakables.length}`, type, x, z, yaw, hp: def.hp, maxHp: def.hp, radius: def.radius, height: def.height, pieces: def.pieces };
    breakables.push(b); return b;
  };
  addBreakable('blocks', 12.0, 6.5, 0.3);
  addBreakable('blocks', -3.5, 9.0, -0.4);
  addBreakable('blocks', 20.0, 11.5, 0.8);
  addBreakable('blocks', -19.5, -15.5, 0.2);

  // ── v11: 고양이 집 · 강아지 집 (거인의 집마다 맞는 거대 펫 하우스 — 문으로 걸어 들어가 안의 소환 패드를 누른다) ──
  //   dir: +1 = 문이 +z(남쪽) 벽, -1 = 문이 -z(북쪽) 벽. pad = 집 안 소환 패드 위치.
  const petHouses = [
    { kind: 'cat', name: '고양이 집', x: 17.2, z: -13.8, w: 9.0, d: 7.2, h: 11.0, wall: 0.5, doorW: 3.2, doorH: 4.4, dir: 1, pad: { x: 17.2, z: -12.8, r: 1.45 } },
    { kind: 'dog', name: '강아지 집', x: -18.6, z: 16.4, w: 10.0, d: 7.6, h: 8.0, wall: 0.5, doorW: 3.4, doorH: 4.2, dir: -1, pad: { x: -18.6, z: 15.2, r: 1.45 } },
  ];
  for (const ph of petHouses) {
    const hw = ph.w / 2, hd = ph.d / 2, wk = ph.wall;
    const backZ = ph.z - ph.dir * (hd - wk / 2);
    const frontZ = ph.z + ph.dir * (hd - wk / 2);
    addBox(ph.x, backZ, hw, wk / 2, ph.h, 'petHouseWall');
    addBox(ph.x - (hw - wk / 2), ph.z, wk / 2, hd, ph.h, 'petHouseWall');
    addBox(ph.x + (hw - wk / 2), ph.z, wk / 2, hd, ph.h, 'petHouseWall');
    const seg = hw - ph.doorW / 2;
    if (seg > 0.05) {
      addBox(ph.x - (ph.doorW / 2 + seg / 2), frontZ, seg / 2, wk / 2, ph.h, 'petHouseWall');
      addBox(ph.x + (ph.doorW / 2 + seg / 2), frontZ, seg / 2, wk / 2, ph.h, 'petHouseWall');
    }
    // 문 위 상인방은 시각 전용(장애물은 2D라 문간을 막지 않게 장애물로 넣지 않는다)
  }

  // 웨이포인트 (가구 사이 빈 바닥)
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    const rx = 15.5 + (k % 2) * 4.5, rz = 12.5 + (k % 2) * 3.5;
    const x = Math.cos(a) * rx, z = Math.sin(a) * rz;
    const r = resolveCircle(x, z, 0.8, obstacles, HX - 2, HZ - 2);
    if (Math.hypot(r.x - x, r.z - z) < 1.2) waypoints.push({ x: r.x, z: r.z });
  }
  for (const [x, z] of [[-11, -1.5], [-11, -15.5], [-4, 3], [-18, 10], [2, 0], [10, -10], [20, 0], [-11, 15], [6, 17], [-6, 12], [13, 16], [-2, -17]]) {
    const r = resolveCircle(x, z, 0.8, obstacles, HX - 2, HZ - 2);
    if (Math.hypot(r.x - x, r.z - z) < 1.4) waypoints.push({ x: r.x, z: r.z });
  }
  // 스폰 지점 (18~20마리용 — 넉넉히 34곳)
  const trySpawn = (x, z) => {
    const r = resolveCircle(x, z, 1.0, obstacles, HX - 1.8, HZ - 1.8);
    if (Math.hypot(r.x - x, r.z - z) < 1.0) spawns.push({ x: r.x, z: r.z });
  };
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; trySpawn(Math.cos(a) * 8.5, Math.sin(a) * 8.5); }
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 + 0.2; trySpawn(Math.cos(a) * 17.5, Math.sin(a) * 12.5); }
  for (const [x, z] of [[-10.5, -7.5], [-11.5, -9.2], [-8.5, -6.4], [-13.0, -10.6], [-15.5, 3.4], [-12.6, 2.2], [4.5, 4], [12, 0], [16, 15], [3, -8], [-3, 16], [21, -8], [8, -13], [-22, 11]]) trySpawn(x, z);

  return {
    id: 'giant_house', half: Math.min(HX, HZ), halfX: HX, halfZ: HZ, obstacles, waypoints, spawns,
    playerStart: { x: 0, z: 13.4 }, petHouses,
    trees: [], lamps: [], benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables, hazards: [],
    cityBuildings: [], cityLamps: [], signals: [], citySpawns: [], cityWaypoints: [],
    pens: [], gates: [], guardSpawns: [], guardWaypoints: [], dinoHomes: [],
    house: { table, chairs, sofa, coffee, shelf, lamp, blockPiles },
  };
}

function buildArenaLike(stageId) {
  const st = STAGES[stageId] || STAGES.lab;
  const hx = st.halfX, hz = st.halfZ;
  const m = Math.min(hx, hz);
  const obstacles = [], waypoints = [], spawns = [];
  const n = st.dummyCount ?? 3;
  const nSpawn = Math.max(6, n + 2);
  for (let k = 0; k < nSpawn; k++) {
    const a = (k / nSpawn) * Math.PI * 2 + 0.4;
    spawns.push({ x: Math.cos(a) * m * 0.62, z: Math.sin(a) * m * 0.62 });
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    waypoints.push({ x: Math.cos(a) * m * 0.58, z: Math.sin(a) * m * 0.58 });
  }
  waypoints.push({ x: 0, z: 0 }, { x: m * 0.3, z: 0 }, { x: -m * 0.3, z: 0 }, { x: 0, z: m * 0.3 }, { x: 0, z: -m * 0.3 });
  return {
    id: stageId, half: m, halfX: hx, halfZ: hz, obstacles, waypoints, spawns,
    playerStart: { x: 0, z: m * 0.62 },
    trees: [], lamps: [], benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables: [], hazards: [],
    cityBuildings: [], cityLamps: [], signals: [], citySpawns: [], cityWaypoints: [],
    pens: [], gates: [], guardSpawns: [], guardWaypoints: [], dinoHomes: [],
  };
}

// ── v11: 거인의 집 3.4배 확대 (176m × 148m × 80m) — 거인 ×20(약 36m)에도 천장·벽 여유 ──
function scaleGiantLayout(L, K) {
  const s = (v) => v * K;
  for (const o of L.obstacles) { o.x = s(o.x); o.z = s(o.z); if (o.box) { o.hw = s(o.hw); o.hd = s(o.hd); } else o.r = s(o.r); o.h = s(o.h); }
  for (const arr of [L.waypoints, L.spawns]) for (const o of arr) { o.x = s(o.x); o.z = s(o.z); }
  for (const o of L.breakables) { o.x = s(o.x); o.z = s(o.z); o.radius = s(o.radius); o.height = s(o.height); }
  const h = L.house;
  const sc = (o, keys) => { o.x = s(o.x); o.z = s(o.z); for (const k of keys) if (o[k] !== undefined) o[k] = s(o[k]); };
  sc(h.table, ['hw', 'hd', 'topY', 'leg']); sc(h.table.plate, ['r']); sc(h.table.mug, ['r', 'h']);
  for (const c of h.chairs) { c.x = s(c.x); c.z = s(c.z); for (const k of ['seatY', 'seatW', 'seatD', 'backH']) c[k] = s(c[k]); }
  sc(h.sofa, ['hw', 'hd', 'seatY', 'backY']); sc(h.coffee, ['hw', 'hd', 'topY']); sc(h.coffee.mug, ['r', 'h']); sc(h.coffee.book, ['w', 'd', 'h']);
  sc(h.shelf, ['hw', 'hd', 'h']); sc(h.lamp, ['baseR', 'poleR', 'h', 'shadeR', 'shadeH']);
  for (const b of h.blockPiles) { b.x = s(b.x); b.z = s(b.z); b.size = s(b.size); }
  for (const ph of (L.petHouses || [])) {
    ph.x = s(ph.x); ph.z = s(ph.z); ph.w = s(ph.w); ph.d = s(ph.d); ph.h = s(ph.h);
    ph.wall = s(ph.wall); ph.doorW = s(ph.doorW); ph.doorH = s(ph.doorH);
    ph.pad.x = s(ph.pad.x); ph.pad.z = s(ph.pad.z); ph.pad.r = s(ph.pad.r);
  }
  L.playerStart = { x: 0, z: 13.4 * K };
  return L;
}

// ── 🏙️ v9.1: 독립 도시 맵 (공원과 완전히 분리 — 맵 선택/순간이동으로만 이동) ──────
// 300m × 300m · 건물 80채(특수 경찰서·소방서 포함) · 십자 대로 · 횡단보도 · 가로등 · 신호등 · 도시 사람 78명
function buildCity() {
  const HX = 150, HZ = 150;
  const obstacles = [], waypoints = [], spawns = [], breakables = [], trees = [], lamps = [];
  const cityBuildings = [], cityLamps = [], signals = [], citySpawns = [], cityWaypoints = [];
  const rng = mulberry32(20261227);
  const addB = (x, z, hw, hd, h, kind) => { const o = { x, z, hw, hd, h, kind, box: true, r: 0 }; obstacles.push(o); return o; };
  const addC = (x, z, r, h, kind) => { obstacles.push({ x, z, r, h, kind }); };
  const ROAD_HALF = 6.5, SIDE = 2.4;
  // 도로: 동서 대로(z -6.5..6.5) + 남북 대로(x -6.5..6.5)
  // 블록 4사분면에 건물 4열×5줄 = 20채씩 (총 80채)
  const palette = ['#b8b0a2', '#a8b6c6', '#c9a98a', '#9fb7a5', '#c4b7c9', '#d3c3a3', '#a9a5a0', '#8ea6b8', '#bfa48d', '#b2c1b0'];
  const heights = [12, 18, 24, 28, 14, 20, 26, 16, 11, 22];
  let bi = 0;
  const colsOff = [24, 56, 88, 124]; // 중심에서의 거리
  const rowsOff = [24, 57, 90, 122, 141];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let ci = 0; ci < colsOff.length; ci++) for (let ri = 0; ri < rowsOff.length; ri++) {
      const x = sx * colsOff[ci], z = sz * rowsOff[ri];
      const hw = ci === 3 ? 8.5 : 9.5, hd = ri === 4 ? 5.5 : 8.0;
      const h = heights[(bi * 3 + ci + ri) % heights.length] + ((bi % 3) * 2);
      let color = palette[(bi * 7 + ci * 3 + ri) % palette.length];
      if (sx > 0 && sz < 0 && ci === 0 && ri === 0) color = '#3b5ba9';   // 경찰서
      if (sx < 0 && sz > 0 && ci === 1 && ri === 1) color = '#c95050';   // 소방서
      const b = { x, z, hw, hd, h, color, tier: h <= 16 ? 0 : h <= 22 ? 1 : 2, seed: bi++ };
      b.obs = addB(x, z, hw, hd, h, 'building'); // v12: 히어로 '진심 펀치'로 건물이 무너지면 이 장애물을 비활성화한다
      cityBuildings.push(b);
    }
  }
  // 가로등: 대로 양쪽 인도 + 블록 가장자리
  for (let x = -144; x <= 144; x += 12) { if (Math.abs(x) < 9) continue; cityLamps.push({ x, z: -(ROAD_HALF + SIDE * 0.5) }, { x, z: ROAD_HALF + SIDE * 0.5 }); }
  for (let z = -144; z <= 144; z += 12) { if (Math.abs(z) < 9) continue; cityLamps.push({ x: -(ROAD_HALF + SIDE * 0.5), z }, { x: ROAD_HALF + SIDE * 0.5, z }); }
  for (const l of cityLamps) addC(l.x, l.z, 0.24, 3.3, 'lamp');
  // 신호등: 중앙 교차로 4모서리 + 외곽 교차로 느낌의 모서리 4곳
  for (const [x, z] of [[-(ROAD_HALF + 1.6), -(ROAD_HALF + 1.6)], [ROAD_HALF + 1.6, ROAD_HALF + 1.6], [-(ROAD_HALF + 1.6), ROAD_HALF + 1.6], [ROAD_HALF + 1.6, -(ROAD_HALF + 1.6)]]) {
    signals.push({ x, z }); addC(x, z, 0.22, 3.7, 'signal');
  }
  // 도시 가로수 (인도 가장자리 여유 공간)
  for (let x = -138; x <= 138; x += 24) { if (Math.abs(x) < 12) continue; for (const sz of [-1, 1]) { const tx = x + 7, tz = sz * (ROAD_HALF + SIDE + 2.2); if (Math.abs(Math.abs(tx) - 56) > 8 || true) { if (!obstacles.some((o) => o.box && Math.abs(o.x - tx) < o.hw + 1.4 && Math.abs(o.z - tz) < o.hd + 1.4)) { trees.push({ x: tx, z: tz, scale: 0.9 + rng() * 0.25, seed: rng() }); addC(tx, tz, 0.56, 2.6, 'tree'); } } } }
  // 사람 스폰·웨이포인트: 인도(대로·남북 대로) + 블록 사이 골목
  const tryPt = (x, z, arr) => {
    const res = resolveCircle(x, z, 0.6, obstacles, HX - 1.2, HZ - 1.2);
    if (Math.hypot(res.x - x, res.z - z) > 0.9) return;
    arr.push({ x: res.x, z: res.z });
  };
  for (let x = -146; x <= 146; x += 4) { tryPt(x, -(ROAD_HALF + 1.2), citySpawns); tryPt(x, ROAD_HALF + 1.2, citySpawns); tryPt(x + 2, -(ROAD_HALF + 1.2), cityWaypoints); tryPt(x + 2, ROAD_HALF + 1.2, cityWaypoints); }
  for (let z = -146; z <= 146; z += 4) { tryPt(-(ROAD_HALF + 1.2), z, citySpawns); tryPt(ROAD_HALF + 1.2, z, citySpawns); tryPt(-(ROAD_HALF + 1.2), z + 2, cityWaypoints); tryPt(ROAD_HALF + 1.2, z + 2, cityWaypoints); }
  for (const [x, z] of [[-40, 40], [40, -40], [-40, -40], [40, 40], [-100, 0], [100, 0], [0, -100], [0, 100], [-74, 74], [74, -74], [-74, -74], [74, 74]]) { tryPt(x, z, citySpawns); tryPt(x + 1.5, z + 1.5, cityWaypoints); }
  // 골목 웨이포인트 (건물 사이 통로)
  for (const x of [-40, 40, -72, 72, -106, 106, -140, 140]) for (const z of [-140, -106, -73, -42, 42, 73, 106, 140]) tryPt(x, z, cityWaypoints);
  // 스폰 = 사람 스폰 전체
  spawns.push(...citySpawns.slice(0, 160));
  // 파괴 가능 오브젝트 (인도·골목에 고르게)
  const addBk = (type, x, z, yaw) => {
    const def = { crateTower: { hp: 55, radius: 1.05, height: 3.0, pieces: 14 }, sign: { hp: 30, radius: 0.6, height: 1.7, pieces: 8 }, bench: { hp: 45, radius: 1.0, height: 0.85, pieces: 10 }, fence: { hp: 18, radius: 0.95, height: 0.8, pieces: 8 } }[type];
    breakables.push({ id: 'b' + breakables.length, type, x, z, yaw, hp: def.hp, maxHp: def.hp, radius: def.radius, height: def.height, pieces: def.pieces });
  };
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2;
    const rr = 20 + (k % 4) * 26;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (Math.abs(x) < 11 || Math.abs(z) < 11) continue;
    if (obstacles.some((o) => o.box && Math.abs(o.x - x) < o.hw + 2.4 && Math.abs(o.z - z) < o.hd + 2.4)) continue;
    addBk(['crateTower', 'sign', 'bench', 'crateTower', 'sign', 'bench'][k % 6], x, z, rng() * 3);
  }
  // 맵 경계 바깥은 도시 외곽 벽처럼 보이게 (장애물은 경계 클램프로 처리)
  return {
    id: 'city', half: HX, halfX: HX, halfZ: HZ, obstacles, waypoints, spawns,
    playerStart: { x: 0, z: ROAD_HALF + 1.4 },
    trees, lamps, benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables, hazards: [],
    cityBuildings, cityLamps, signals, citySpawns, cityWaypoints,
    pens: [], gates: [], guardSpawns: [], guardWaypoints: [], dinoHomes: [],
    city: { roadHalf: ROAD_HALF, sidewalk: SIDE, colsOff, rowsOff },
  };
}

// ── 💛 v13: 언더테일 — 심판의 복도(Last Corridor) 독립 스테이지 (110m × 80m) ──────
// 일반 더미 스폰 0 · 양쪽 금빛 기둥 2열(4줄)이 장애물로 서 있다 · 파괴물/위험지대/우리 없음
function buildUndertale() {
  const HX = 55, HZ = 40;
  const obstacles = [], pillars = [], waypoints = [];
  // 금빛 기둥 2열: 안쪽 x=±24 · 바깥쪽 x=±44, z=-32..32 (8m 간격) — 통로를 따라 긴 회랑
  for (const x of [-44, -24, 24, 44]) {
    for (let z = -32; z <= 32; z += 8) {
      pillars.push({ x, z, r: 1.55, h: 22 });
      obstacles.push({ x, z, r: 1.55, h: 22, kind: 'pillar' });
    }
  }
  for (let z = -28; z <= 28; z += 8) { waypoints.push({ x: 0, z }, { x: -12, z }, { x: 12, z }, { x: -34, z }, { x: 34, z }); }
  return {
    id: 'undertale', half: Math.min(HX, HZ), halfX: HX, halfZ: HZ, obstacles, waypoints, spawns: [],
    playerStart: { x: 0, z: 29 }, pillars,
    trees: [], lamps: [], benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables: [], hazards: [],
    cityBuildings: [], cityLamps: [], signals: [], citySpawns: [], cityWaypoints: [],
    pens: [], gates: [], guardSpawns: [], guardWaypoints: [], dinoHomes: [],
  };
}

// ── ⚔️🏰 v16: 중세시대 마을 — 독립 스테이지 (200m × 200m) ──────────────────
//  십자 자갈 대로 + 중앙 돌 광장(우물) · 목조/석조/벽돌 중세 집 30채(박공지붕·굴뚝·창문·문)
//  · 사방 성문 망루 8기 + 성벽 · 시장 천막 4곳 · 마차 8대 · 횃불 · 과수/마을 나무 · 파괴 가능 소품(나무 통·상자 탑·시장 가판대·건초 더미)
//  · 경찰/지명수배 없음 (noWanted) · 플레이어가 무기를 들면 기사 더미가 도망가지 않고 추격해 칼로 싸운다
export function buildMedievalVillage() {
  const HX = 100, HZ = 100;
  const obstacles = [], waypoints = [], spawns = [], breakables = [], trees = [], torches = [];
  const houses = [], towers = [], stalls = [], carts = [], flags = [];
  const well = { x: 0, z: 0, r: 1.9, h: 3.7 };
  const rng = mulberry32(20261228);
  const ROAD = 5.5, PLAZA = 15.5;
  const addBox = (x, z, hw, hd, h, kind) => { const o = { x, z, hw, hd, h, kind, box: true, r: 0 }; obstacles.push(o); return o; };
  const addCyl = (x, z, r, h, kind) => { const o = { x, z, r, h, kind }; obstacles.push(o); return o; };
  // 중앙 우물
  addCyl(well.x, well.z, well.r, well.h, 'well');
  // ── 중세 집 30채 — 사분면마다 9자리 중 일부를 비워 광장·골목 여유를 둔다 ──
  const slots = [
    { x: 19.5, z: 20.0, w: 11.5, d: 9.0, h: 6.4, wall: 0, roof: 0 },
    { x: 45.0, z: 20.5, w: 12.0, d: 9.0, h: 5.8, wall: 1, roof: 1 },
    { x: 71.0, z: 20.5, w: 11.0, d: 8.5, h: 7.0, wall: 2, roof: 0 },
    { x: 20.5, z: 47.0, w: 12.0, d: 10.0, h: 7.4, wall: 0, roof: 2 },
    { x: 47.0, z: 50.0, w: 13.0, d: 10.0, h: 6.2, wall: 1, roof: 0 },
    { x: 75.0, z: 47.5, w: 11.0, d: 9.0, h: 5.8, wall: 2, roof: 1 },
    { x: 24.0, z: 75.5, w: 12.0, d: 10.0, h: 6.6, wall: 1, roof: 2 },
    { x: 54.0, z: 80.0, w: 10.0, d: 8.5, h: 5.4, wall: 0, roof: 1 },
    { x: 80.0, z: 78.0, w: 12.0, d: 9.0, h: 7.2, wall: 2, roof: 0 },
  ];
  const skip = [[5], [7], [3], [5, 7]]; // 사분면(+,+), (−,+), (−,−), (+,−)
  let hi = 0;
  for (let qi = 0; qi < 4; qi++) {
    const sx = qi === 0 || qi === 3 ? 1 : -1;
    const sz = qi === 0 || qi === 1 ? 1 : -1;
    for (let k = 0; k < slots.length; k++) {
      if (skip[qi].includes(k)) continue;
      const s = slots[k];
      const x = sx * s.x, z = sz * s.z;
      const yaw = Math.abs(x) > Math.abs(z) ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : (z > 0 ? Math.PI : 0);
      const turned = Math.abs(Math.sin(yaw)) > 0.5;
      const hw = (turned ? s.d : s.w) / 2, hd = (turned ? s.w : s.d) / 2;
      const roofH = s.d * 0.42 + (s.h > 6.5 ? 0.8 : 0);
      const hs = {
        id: 'h' + hi, x, z, w: s.w, d: s.d, h: s.h, roofH, yaw, wall: s.wall, roof: s.roof, seed: hi + 1,
        chimney: hi % 3 !== 1, floors: s.h > 6.5 ? 2 : 1, sign: hi % 4 === 2, banner: hi % 3 === 0,
      };
      hs.obs = addBox(x, z, hw + 0.25, hd + 0.25, s.h + roofH, 'house');
      houses.push(hs); hi++;
    }
  }
  // ── 성문 망루 8기 (동/서/남/북 대로 끝) — 성벽은 stages.js 가 시각적으로 두른다 ──
  for (const [gx, gz, ax] of [[8.6, 95.6, 'z'], [-8.6, 95.6, 'z'], [8.6, -95.6, 'z'], [-8.6, -95.6, 'z'], [95.6, 8.6, 'x'], [95.6, -8.6, 'x'], [-95.6, 8.6, 'x'], [-95.6, -8.6, 'x']]) {
    const t = { x: gx, z: gz, r: 3.6, h: 15.5, gate: gx === 0 ? '' : (Math.abs(gz) > 90 ? (gz > 0 ? 'south' : 'north') : (gx > 0 ? 'east' : 'west')), side: ax };
    t.obs = addCyl(gx, gz, 3.6, 15.5, 'tower');
    towers.push(t);
  }
  // ── 시장 천막 4곳 (광장 대각선 가장자리) ──
  for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const x = sx * 8.3, z = sz * 8.3, yaw = Math.atan2(-x, -z);
    stalls.push({ x, z, yaw, w: 3.4, d: 2.4, h: 2.85, cloth: (sx * sz > 0 ? 0 : 1), seed: stalls.length + 1 });
    addBox(x, z, 1.75, 1.75, 2.85, 'stall');
  }
  // ── 마차 8대 (대로 가장자리) ──
  for (const [cx, cz, yaw] of [[8.6, 18.5, 0.15], [-8.6, -18.5, 3.05], [18.5, -8.6, 1.42], [-18.5, 8.6, 1.72], [8.6, 58, 0.08], [-8.6, -58, 3.1], [58, -8.6, 1.5], [-58, 8.6, 1.64]]) {
    carts.push({ x: cx, z: cz, yaw, seed: carts.length + 1, hay: carts.length % 2 === 0 });
    addBox(cx, cz, 1.15, 1.25, 1.9, 'cart');
  }
  // ── 횃불 기둥 (대로·광장 가장자리, 작은 원기둥 장애물) ──
  const addTorch = (x, z, yaw = 0) => {
    const res = resolveCircle(x, z, 0.9, obstacles, HX - 1, HZ - 1);
    if (Math.hypot(res.x - x, res.z - z) > 0.5) return;
    torches.push({ x: res.x, z: res.z, yaw }); addCyl(res.x, res.z, 0.24, 2.7, 'torch');
  };
  for (const t of [22, 36, 50, 64, 78]) {
    addTorch(6.9, t); addTorch(-6.9, -t); addTorch(-6.9, t + 1.5); addTorch(6.9, -t - 1.5);
    addTorch(t, -6.9); addTorch(-t, 6.9); addTorch(t + 1.5, 6.9); addTorch(-t - 1.5, -6.9);
  }
  for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) addTorch(Math.cos(a) * 14.6, Math.sin(a) * 14.6);
  // ── 마을 나무 (건물·길이 아닌 여유 공간) ──
  for (const [tx, tz] of [[33, 34], [-33, 34], [-33, -34], [33, -34], [61, 35], [-61, 35], [61, -35], [-61, -35], [35, 62], [-35, 62], [35, -62], [-35, -62], [69, 64], [-69, 64], [69, -64], [-69, -64], [90, 34], [-90, 34], [90, -34], [-90, -34], [33, 90], [-33, 90], [33, -90], [-33, -90]]) {
    const res = resolveCircle(tx, tz, 1.4, obstacles, HX - 2, HZ - 2);
    if (Math.hypot(res.x - tx, res.z - tz) > 0.8) continue;
    trees.push({ x: res.x, z: res.z, scale: 1.0 + rng() * 0.35, seed: rng() });
    addCyl(res.x, res.z, 0.62, 3.4, 'tree');
  }
  // ── 깃발 장대 (광장 입구 4곳 · 성문 앞) ──
  for (const [fx, fz] of [[7.0, 18.0], [-7.0, -18.0], [-7.0, 18.0], [7.0, -18.0], [7.2, 88], [-7.2, -88], [88, -7.2], [-88, 7.2]]) {
    const res = resolveCircle(fx, fz, 0.8, obstacles, HX - 1, HZ - 1);
    if (Math.hypot(res.x - fx, res.z - fz) > 0.5) continue;
    flags.push({ x: res.x, z: res.z, h: 6.5, color: flags.length % 2 }); addCyl(res.x, res.z, 0.22, 6.5, 'flag');
  }
  // ── 웨이포인트 · 스폰 (대로 · 광장 둘레 · 골목) ──
  const tryPt = (x, z, arr, r = 0.7) => {
    const res = resolveCircle(x, z, r, obstacles, HX - 1.5, HZ - 1.5);
    if (Math.hypot(res.x - x, res.z - z) > 0.9) return;
    arr.push({ x: res.x, z: res.z });
  };
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2 + 0.2; tryPt(Math.cos(a) * 10.5, Math.sin(a) * 10.5, waypoints); tryPt(Math.cos(a) * 12.8, Math.sin(a) * 12.8, spawns); }
  for (let t = -88; t <= 88; t += 8) {
    if (Math.abs(t) < 15) continue;
    tryPt(-3.2, t, waypoints); tryPt(3.2, t, waypoints); tryPt(-2.4, t + 4, spawns); tryPt(2.4, t + 4, spawns);
    tryPt(t, -3.2, waypoints); tryPt(t, 3.2, waypoints); tryPt(t + 4, -2.4, spawns); tryPt(t + 4, 2.4, spawns);
  }
  for (const [ax, az] of [[33, 34], [-33, 34], [-33, -34], [33, -34], [61, 35], [-61, 35], [61, -35], [-61, -35], [35, 62], [-35, 62], [35, -62], [-35, -62], [69, 64], [-69, 64], [69, -64], [-69, -64], [18, 34], [-18, 34], [18, -34], [-18, -34], [91, 18], [91, -18], [-91, 18], [-91, -18], [18, 91], [-18, 91], [18, -91], [-18, -91]]) {
    tryPt(ax, az, waypoints); tryPt(ax + 2.2, az + 1.4, spawns); tryPt(ax - 2.2, az - 1.4, spawns);
  }
  // ── 파괴 가능 소품 (나무 통 · 상자 탑 · 시장 가판대 · 건초 더미 · 마을 표지판) ──
  const BK = {
    barrel: { hp: 34, radius: 0.55, height: 1.15, pieces: 8 },
    crateTower: { hp: 55, radius: 1.05, height: 3.0, pieces: 14 },
    marketStall: { hp: 62, radius: 1.6, height: 2.6, pieces: 16 },
    haybale: { hp: 40, radius: 0.95, height: 1.15, pieces: 10 },
    sign: { hp: 30, radius: 0.6, height: 1.9, pieces: 8 },
  };
  const addBk = (type, x, z, yaw) => {
    const d = BK[type];
    const res = resolveCircle(x, z, 0.7, obstacles, HX - 1, HZ - 1);
    breakables.push({ id: 'b' + breakables.length, type, x: res.x, z: res.z, yaw, hp: d.hp, maxHp: d.hp, radius: d.radius, height: d.height, pieces: d.pieces, ...(type === 'sign' ? { village: true } : {}) });
  };
  addBk('marketStall', 13.4, 6.0, -0.4); addBk('marketStall', -13.4, -6.0, 2.7); addBk('marketStall', -6.0, 13.4, 1.9); addBk('marketStall', 6.0, -13.4, 1.2);
  for (const [bx, bz] of [[12.5, 2.8], [12.9, 3.9], [-12.5, -2.8], [2.8, -12.5], [-2.8, 12.5], [15.2, 22.6], [-15.2, -22.6], [41.5, 26.5], [-41.5, 26.5], [41.5, -26.5], [-41.5, -26.5], [53.0, 56.0], [-53.0, 56.0], [86.5, 72.5], [-86.5, -72.5]]) addBk('barrel', bx, bz, rng() * 3);
  for (const [bx, bz] of [[9.8, 9.8], [-9.8, 9.8], [-9.8, -9.8], [9.8, -9.8], [36.0, 28.5], [-36.0, 28.5], [36.0, -28.5], [-36.0, -28.5], [57.0, -42.0], [-57.0, -42.0]]) addBk('haybale', bx, bz, rng() * 3);
  for (const [bx, bz] of [[26.5, 30.5], [-26.5, -30.5], [55.0, 29.5], [-55.0, 29.5], [36.5, 68.5], [-36.5, 68.5], [68.0, 62.5], [-68.0, 62.5]]) addBk('crateTower', bx, bz, rng() * 3);
  addBk('sign', 7.2, 19.5, 0.2); addBk('sign', -7.2, -19.5, 3.3); addBk('sign', 19.5, -7.2, 1.7); addBk('sign', -19.5, 7.2, 1.45);
  // 스폰 후보가 모자라면 광장·대로 위에 격자로 보충
  for (let k = 0; spawns.length < 90 && k < 240; k++) {
    const a = k * 2.399963, rr = 4 + (k % 30) * 0.85;
    tryPt(Math.cos(a) * rr, Math.sin(a) * rr + 0.5, spawns);
  }
  return {
    id: 'medieval_village', half: HX, halfX: HX, halfZ: HZ, obstacles, waypoints, spawns,
    playerStart: { x: 0, z: 13.2 },
    trees, lamps: [], benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables, hazards: [],
    cityBuildings: [], cityLamps: [], signals: [], citySpawns: [], cityWaypoints: [],
    pens: [], gates: [], guardSpawns: [], guardWaypoints: [], dinoHomes: [],
    houses, towers, stalls, carts, torches, flags, well, plazaR: PLAZA, roadHalf: ROAD,
  };
}

const cache = new Map();
export function getLayout(stageId) {
  const id = STAGES[stageId] ? stageId : 'park';
  if (cache.has(id)) return cache.get(id);
  const L = id === 'park' ? buildPark() : id === 'city' ? buildCity() : id === 'giant_house' ? scaleGiantLayout(buildGiantHouse(), 3.4) : id === 'undertale' ? buildUndertale() : id === 'medieval_village' ? buildMedievalVillage() : buildArenaLike(id);
  cache.set(id, L);
  return L;
}
