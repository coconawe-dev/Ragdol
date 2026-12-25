// layout.js — 스테이지별 순수 데이터(장애물·웨이포인트·스폰·파괴 가능 오브젝트). three.js 의존 없음
import { STAGES } from './config.js';
import { mulberry32, clamp } from './physics.js';

// 원형 충돌체(플레이어·더미)를 경계와 장애물 밖으로 밀어낸다
export function resolveCircle(x, z, r, obstacles, halfX, halfZ) {
  let px = clamp(x, -halfX + r, halfX - r);
  let pz = clamp(z, -halfZ + r, halfZ - r);
  if (obstacles && obstacles.length) {
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < obstacles.length; i++) {
        const o = obstacles[i];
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
    const d = Math.hypot(x - o.x, z - o.z) - o.r;
    if (d < best) best = d;
  }
  return best;
}

// ── 🌳 공원 (기본 맵, 140m × 140m — 기존 72m 의 약 2배) ──────
export const PARK_HALF = 70;
const PATH_HALF = 2.4;    // 십자 산책로 반폭
const PLAZA_R = 9.6;      // 중앙 분수 광장 반지름
const RING_R = 34.0;      // 둘레 산책로 반지름
const RING_HALF = 1.8;

function buildPark() {
  const H = PARK_HALF;
  const rng = mulberry32(20261225);
  const obstacles = [];
  const trees = [], lamps = [], benches = [], bins = [], flowerBeds = [], breakables = [];
  const waypoints = [], spawns = [];
  const addObs = (o) => { obstacles.push(o); return o; };

  // 중앙 분수대
  addObs({ x: 0, z: 0, r: 3.15, h: 1.38, kind: 'fountain' });

  // 가로등 (십자 산책로 가장자리 + 둘레 산책로 바깥쪽)
  const lampPos = [];
  const lampEdge = PATH_HALF + 0.85;
  for (const d of [14, 26, 42, 56]) {
    lampPos.push([-d, lampEdge], [d, lampEdge], [-d, -lampEdge], [d, -lampEdge]);
    lampPos.push([lampEdge, d], [-lampEdge, d], [lampEdge, -d], [-lampEdge, -d]);
  }
  for (let k = 0; k < 12; k++) {
    const a = (k * 30 + 15) * Math.PI / 180;
    lampPos.push([Math.cos(a) * (RING_R + RING_HALF + 1.0), Math.sin(a) * (RING_R + RING_HALF + 1.0)]);
  }
  for (const [x, z] of lampPos) { lamps.push({ x, z }); addObs({ x, z, r: 0.26, h: 3.3, kind: 'lamp' }); }

  // 광장 둘레 벤치 8개 (광장 바깥 r=12, 중심을 바라봄)
  for (let k = 0; k < 8; k++) {
    const a = (22.5 + k * 45) * Math.PI / 180;
    const x = Math.cos(a) * 12.0, z = Math.sin(a) * 12.0;
    const yaw = Math.atan2(-x, -z);
    benches.push({ x, z, yaw });
    addObs({ x, z, r: 0.95, h: 0.85, kind: 'bench' });
  }
  // 둘레 산책로 바깥쪽 벤치 12개 (중심을 바라봄)
  for (let k = 0; k < 12; k++) {
    const a = (30 + k * 30) * Math.PI / 180;
    const x = Math.cos(a) * (RING_R + RING_HALF + 2.4), z = Math.sin(a) * (RING_R + RING_HALF + 2.4);
    const yaw = Math.atan2(-x, -z);
    benches.push({ x, z, yaw });
    addObs({ x, z, r: 0.95, h: 0.85, kind: 'bench' });
  }

  // 쓰레기통
  for (const [x, z] of [[6.9, 6.9], [-6.9, 6.9], [6.9, -6.9], [-6.9, -6.9], [19.4, 3.6], [-19.4, -3.6], [38, 3.6], [-38, -3.6], [3.6, 46], [-3.6, -46]]) {
    bins.push({ x, z }); addObs({ x, z, r: 0.34, h: 0.95, kind: 'bin' });
  }

  // 정자(가제보) 기둥
  const gazebo = { x: 32, z: -32 };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addObs({ x: gazebo.x + sx * 1.9, z: gazebo.z + sz * 1.9, r: 0.3, h: 3.0, kind: 'gazebo' });
  }
  // 입구 아치 기둥 (남쪽 경계)
  const arch = { x: 0, z: -(H - 3.4) };
  for (const sx of [-1, 1]) addObs({ x: arch.x + sx * 2.7, z: arch.z, r: 0.32, h: 4.2, kind: 'arch' });

  // 파괴 가능 오브젝트 — 넓어진 공원 전역에 고르게 배치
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
  addBreakable('crateTower', 30.5, 15.5, 0.2);
  addBreakable('crateTower', -31.5, 14.5, -0.5);
  addBreakable('crateTower', 25.0, -32.0, 0.7);
  addBreakable('crateTower', -38.0, -24.0, 0.1);
  addBreakable('crateTower', 52.0, 24.0, -0.3);
  addBreakable('crateTower', -54.0, -44.0, 0.5);
  addBreakable('scarecrow', -17.6, 9.2, 0.5);
  addBreakable('scarecrow', 17.6, 12.2, -0.6);
  addBreakable('scarecrow', -22.0, -27.0, 0.3);
  addBreakable('scarecrow', 42.0, -16.0, -0.4);
  addBreakable('scarecrow', -50.0, 42.0, 0.6);
  addBreakable('scarecrow', 28.0, 48.0, -0.2);
  addBreakable('scarecrow', 56.0, -36.0, 0.25);
  addBreakable('sign', 5.8, -13.8, 0.25);
  addBreakable('sign', -5.8, 15.4, -0.25);
  addBreakable('sign', 7.5, 40.0, 0.15);
  addBreakable('sign', -7.5, -40.0, -0.15);
  addBreakable('sign', 46.0, 6.0, 0.4);
  addBreakable('bench', 14.4, 5.4, Math.PI);
  addBreakable('bench', -14.4, -5.4, 0);
  addBreakable('bench', 24.0, 24.0, 0.6);
  addBreakable('bench', -30.0, -8.0, 2.2);
  addBreakable('bench', -16.0, 44.0, -1.0);
  addBreakable('bench', 40.0, 34.0, 1.4);

  // 나무 46그루 (잔디밭에만)
  let guard = 0;
  while (trees.length < 46 && guard++ < 9000) {
    const x = (rng() * 2 - 1) * (H - 6), z = (rng() * 2 - 1) * (H - 6);
    const r = Math.hypot(x, z);
    if (r < 14.5) continue;
    if (Math.abs(x) < 5.6 || Math.abs(z) < 5.6) continue;
    if (Math.abs(r - RING_R) < 4.2) continue;
    if (Math.hypot(x - gazebo.x, z - gazebo.z) < 7.4) continue;
    if (Math.hypot(x - arch.x, z - arch.z) < 6.0) continue;
    if (distToObstacles(x, z, obstacles) < 2.2) continue;
    if (breakables.some((b) => Math.hypot(b.x - x, b.z - z) < b.radius + 2.3)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 8.0)) continue;
    if (Math.abs(x - 0) < 6.0 && Math.abs(z - 12.5) < 4.0) continue; // 플레이어 시작 지점
    const scale = 0.88 + rng() * 0.5;
    trees.push({ x, z, scale, seed: rng() });
    addObs({ x, z, r: 0.62 * scale, h: 2.7 * scale, kind: 'tree' });
  }

  // 꽃밭 12곳
  guard = 0;
  while (flowerBeds.length < 12 && guard++ < 6000) {
    const x = (rng() * 2 - 1) * (H - 5), z = (rng() * 2 - 1) * (H - 5);
    const r = Math.hypot(x, z);
    if (r < 15.0) continue;
    if (Math.abs(x) < 4.8 || Math.abs(z) < 4.8) continue;
    if (Math.abs(r - RING_R) < 5.0) continue;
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

  // ── 웨이포인트 (더미 AI 활동 반경을 넓어진 공원 전체로) ──
  const tryWay = (x, z) => {
    const res = resolveCircle(x, z, 0.7, obstacles, H - 2.5, H - 2.5);
    if (Math.hypot(res.x - x, res.z - z) < 1.2) waypoints.push({ x: res.x, z: res.z });
  };
  for (let k = 0; k < 8; k++) { const a = (22.5 + k * 45) * Math.PI / 180; tryWay(Math.cos(a) * 6.4, Math.sin(a) * 6.4); }
  for (let k = 0; k < 24; k++) { const a = (k * 15 + 7.5) * Math.PI / 180; tryWay(Math.cos(a) * RING_R, Math.sin(a) * RING_R); }
  for (let k = 0; k < 16; k++) { const a = (k * 22.5 + 11.25) * Math.PI / 180; tryWay(Math.cos(a) * 52, Math.sin(a) * 52); }
  for (let k = 0; k < 12; k++) { const a = (k * 30 + 15) * Math.PI / 180; tryWay(Math.cos(a) * 44, Math.sin(a) * 44); }
  for (const d of [10.2, 22, 38, 54, 64]) {
    for (const [x, z] of [[-d, 0], [d, 0], [0, -d], [0, d]]) tryWay(x, z);
  }
  for (const [x, z] of [[-6.9, 0], [6.9, 0], [0, 6.9], [0, -6.9], [44, 44], [-44, 44], [44, -44], [-44, -44], [gazebo.x, gazebo.z], [arch.x, arch.z + 3]]) tryWay(x, z);

  // ── 스폰 지점 ──
  const trySpawn = (x, z) => {
    const res = resolveCircle(x, z, 0.9, obstacles, H - 2, H - 2);
    if (Math.hypot(res.x - x, res.z - z) < 1.0) spawns.push({ x: res.x, z: res.z });
  };
  for (let k = 0; k < 8; k++) { const a = (k * 45) * Math.PI / 180; trySpawn(Math.cos(a) * 14.2, Math.sin(a) * 14.2); }
  for (let k = 0; k < 8; k++) { const a = (22.5 + k * 45) * Math.PI / 180; trySpawn(Math.cos(a) * 25.5, Math.sin(a) * 25.5); }
  for (let k = 0; k < 12; k++) { const a = (k * 30 + 15) * Math.PI / 180; trySpawn(Math.cos(a) * RING_R, Math.sin(a) * RING_R); }
  for (let k = 0; k < 12; k++) { const a = (k * 30) * Math.PI / 180; trySpawn(Math.cos(a) * 55, Math.sin(a) * 55); }
  for (const d of [42, 60]) for (const [x, z] of [[-d, 0], [d, 0], [0, -d], [0, d]]) trySpawn(x, z);

  return {
    id: 'park', half: H, plazaR: PLAZA_R, pathHalf: PATH_HALF, ringR: RING_R, ringHalf: RING_HALF,
    obstacles, waypoints, spawns, playerStart: { x: 0, z: 12.5 },
    trees, lamps, benches, bins, flowerBeds, gazebo, arch, breakables,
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
    id: stageId, half: m, obstacles, waypoints, spawns,
    playerStart: { x: 0, z: m * 0.62 },
    trees: [], lamps: [], benches: [], bins: [], flowerBeds: [], gazebo: null, arch: null, breakables: [],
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
