// layout.js — 스테이지별 순수 데이터(장애물·웨이포인트·스폰·파괴 가능 오브젝트). three.js 의존 없음
import { STAGES } from './config.js?v=6';
import { mulberry32, clamp } from './physics.js?v=6';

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

// ── 맵 구역 상수 (공원 200m + 동쪽 도시 48m + 서쪽 쥬라기 공원 48m = 300m × 200m) ──
export const WORLD_HALF_X = 150;
export const CITY_ZONE = { x0: 102, x1: 149, z0: -98, z1: 98, roadZ0: -4.5, roadZ1: 4.5, streetX0: 118, streetX1: 124 };
export const JURASSIC_ZONE = { x0: -149, x1: -102, z0: -98, z1: 98, pathZ0: -3, pathZ1: 3 };
// 도시 구역 안인지 (지명수배는 도시에서 더미를 KO했을 때만 오른다)
export function isCityZone(x, z) {
  return x >= 101 && x <= WORLD_HALF_X && z >= -100 && z <= 100;
}
export function isJurassicZone(x, z) {
  return x <= -101 && x >= -WORLD_HALF_X && z >= -100 && z <= 100;
}

// ── 쥬라기 공원 우리 배치(10개) ───────────────────────────────
// 서쪽 구역(x -148..-104) 북쪽 절반(z -96..-8)에 2열 × 5줄 우리, 가운데 복도(x -128..-124)로 연결.
const PEN_ROWS = [[-96, -80], [-78, -62], [-60, -44], [-42, -26], [-24, -8]];
// 종 순서: 입구에 가까운 남쪽 줄부터 (티라노·스피노·랩터·바리오닉스·카르노·기가·알로·딜로, 가장 북쪽 두 우리가 잠긴 인도미누스/D-렉스)
export const PEN_SPECIES_ORDER = ['trex', 'spino', 'raptor', 'baryonyx', 'carno', 'giga', 'allo', 'dilo', 'indominus', 'drex'];

// ── 🌳 공원 (기본 맵, 200m × 200m) ───────────────────────────
// 중앙 분수 광장(반지름 9.6m) · 십자 산책로 · 둘레 산책로(42m) 밖으로 200m 확장.
// 광장과 둘레 산책로 사이 사방에 작은 위험지대 4곳(용암·산성·얼음·사자 출몰)이 있다.
export const PARK_HALF = 100;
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
  const H = PARK_HALF;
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

  // 나무 84그루 (잔디밭에만, 위험지대·산책로·광장 피해서)
  let guard = 0;
  while (trees.length < 84 && guard++ < 40000) {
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
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 8.5)) continue;
    if (Math.abs(x - 0) < 6.0 && Math.abs(z - 12.5) < 4.0) continue; // 플레이어 시작 지점
    const scale = 0.88 + rng() * 0.5;
    trees.push({ x, z, scale, seed: rng() });
    addObs({ x, z, r: 0.62 * scale, h: 2.7 * scale, kind: 'tree' });
  }

  // 꽃밭 18곳
  guard = 0;
  while (flowerBeds.length < 18 && guard++ < 30000) {
    const x = (rng() * 2 - 1) * (H - 5), z = (rng() * 2 - 1) * (H - 5);
    const r = Math.hypot(x, z);
    if (r < 15.0) continue;
    if (Math.abs(x) < 4.8 || Math.abs(z) < 4.8) continue;
    if (Math.abs(r - RING_R) < 5.0) continue;
    if (hazardPad(x, z, 2.6)) continue;
    if (distToObstacles(x, z, obstacles) < 2.6) continue;
    if (breakables.some((b) => Math.hypot(b.x - x, b.z - z) < b.radius + 2.8)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.8)) continue;
    if (flowerBeds.some((f) => Math.hypot(f.x - x, f.z - z) < 9.0)) continue;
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
  for (const d of [10.2, 22, 38, 54, 70, 86]) {
    for (const [x, z] of [[-d, 0], [d, 0], [0, -d], [0, d]]) tryWay(x, z);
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

  // ══════════════════════════════════════════════════════════
  // 🏙️ 도시 구역 (동쪽 x 102..149) — 건물 54채 · 도로 · 인도 · 횡단보도 · 신호등 · 사람 26명
  // ══════════════════════════════════════════════════════════
  const cityBuildings = [], cityLamps = [], signals = [], citySpawns = [], cityWaypoints = [];
  {
    const CZ = CITY_ZONE;
    const blockDefs = [
      { x0: 104, x1: 116, z0: -96, z1: -6.5, cols: 1, south: false },
      { x0: 126, x1: 148, z0: -96, z1: -6.5, cols: 2, south: false },
      { x0: 104, x1: 116, z0: 6.5, z1: 96, cols: 1, south: true },
      { x0: 126, x1: 148, z0: 6.5, z1: 96, cols: 2, south: true },
    ];
    const palette = ['#b8b0a2', '#a8b6c6', '#c9a98a', '#9fb7a5', '#c4b7c9', '#d3c3a3', '#a9a5a0', '#8ea6b8', '#bfa48d', '#b2c1b0'];
    const heights = [10, 15, 20, 25, 12, 17, 22, 13, 9];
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
    for (const x of [106, 114, 128, 136, 144]) { streetLamps.push([x, -6.9], [x, 6.9]); }
    for (const z of [-90, -75, -60, -45, -30, -15, 15, 30, 45, 60, 75, 90]) { streetLamps.push([116.8, z], [125.2, z]); }
    for (const [x, z] of streetLamps) {
      cityLamps.push({ x, z });
      obstacles.push({ x, z, r: 0.24, h: 3.3, kind: 'lamp' });
    }
    // 신호등 (교차로 모서리 4개 + 공원 입구 2개)
    for (const [x, z] of [[117.1, -5.6], [124.9, 5.6], [116.8, 5.6], [125.2, -5.6], [103.2, -5.8], [103.2, 5.8]]) {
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
  // 🦖 쥬라기 공원 구역 (서쪽 x -149..-102) — 우리 10개 · 전기 울타리 · 게이트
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
    // 보안요원 초소(남쪽) + 순찰 지점
    obstacles.push({ x: -140, z: 34, hw: 4.2, hd: 3.2, h: 4.2, kind: 'station', box: true, r: 0 });
    guardSpawns.push({ x: -112, z: 14 }, { x: -133, z: 22 }, { x: -126, z: -6 }, { x: -126, z: -46 });
    for (const p of [[-112, 14], [-120, 26], [-132, 14], [-138, 46], [-141, 66], [-128, 58], [-112, 52], [-108, 80], [-132, 86], [-126, 20], [-126, -8], [-126, -34], [-126, -62], [-126, -92]]) guardWaypoints.push({ x: p[0], z: p[1] });
  }

  return {
    id: 'park', half: H, halfX: WORLD_HALF_X, halfZ: H, plazaR: PLAZA_R, pathHalf: PATH_HALF, ringR: RING_R, ringHalf: RING_HALF,
    obstacles, waypoints, spawns, playerStart: { x: 0, z: 12.5 },
    trees, lamps, benches, bins, flowerBeds, gazebo, arch, breakables, hazards,
    cityBuildings, cityLamps, signals, citySpawns, cityWaypoints,
    pens, gates, guardSpawns, guardWaypoints, dinoHomes,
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

const cache = new Map();
export function getLayout(stageId) {
  const id = STAGES[stageId] ? stageId : 'park';
  if (cache.has(id)) return cache.get(id);
  const L = id === 'park' ? buildPark() : buildArenaLike(id);
  cache.set(id, L);
  return L;
}
