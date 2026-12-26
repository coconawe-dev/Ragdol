// physics.js — 순수 JS Verlet 래그돌 물리 (three.js 의존 없음)
// 관절 16개(머리·목·몸통·골반·어깨·팔꿈치·손·엉덩이·무릎·발) + 거리 제약 + 바닥/벽/천장 충돌

export const STEP_DT = 1 / 120; // 고정 서브스텝 (1초에 120회, 장애물 충돌은 서브스텝마다 해소)

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 서 있는 자세 (발바닥 y=0, 정면 +Z)
// 로컬 좌표계: +Z=얼굴/앞, +Y=위, +X=캐릭터의 왼쪽 (오른손·오른발은 -X 쪽)
export const STAND_POSE = {
  footL: [0.17, 0.095, 0.02], footR: [-0.17, 0.095, 0.02],
  kneeL: [0.17, 0.53, 0.015], kneeR: [-0.17, 0.53, 0.015],
  hipL: [0.145, 0.94, 0.0], hipR: [-0.145, 0.94, 0.0],
  pelvis: [0, 0.98, 0.0], chest: [0, 1.37, 0.0], neck: [0, 1.545, 0.0], head: [0, 1.73, 0.0],
  shoulderL: [0.31, 1.45, 0.0], shoulderR: [-0.31, 1.45, 0.0],
  elbowL: [0.45, 1.14, 0.06], elbowR: [-0.45, 1.14, 0.06],
  handL: [0.48, 0.85, 0.13], handR: [-0.48, 0.85, 0.13],
};

export const NODE_DEFS = [
  // name, group(부위), mass, radius
  ['pelvis', 'body', 1.35, 0.19],
  ['chest', 'body', 1.75, 0.23],
  ['neck', 'body', 0.35, 0.085],
  ['head', 'head', 1.0, 0.21],
  ['shoulderL', 'armL', 0.5, 0.1], ['elbowL', 'armL', 0.42, 0.085], ['handL', 'armL', 0.36, 0.095],
  ['shoulderR', 'armR', 0.5, 0.1], ['elbowR', 'armR', 0.42, 0.085], ['handR', 'armR', 0.36, 0.095],
  ['hipL', 'legL', 0.72, 0.12], ['kneeL', 'legL', 0.56, 0.1], ['footL', 'legL', 0.52, 0.1],
  ['hipR', 'legR', 0.72, 0.12], ['kneeR', 'legR', 0.56, 0.1], ['footR', 'legR', 0.52, 0.1],
];
export const NODE_NAMES = NODE_DEFS.map((d) => d[0]);
export const NODE_INDEX = Object.fromEntries(NODE_NAMES.map((n, i) => [n, i]));

// 뼈 제약: [a, b, stiff, group, mode, restScale]
const BONES = [
  // 몸통
  ['pelvis', 'chest', 1.0, 'body', 'eq', 1],
  ['chest', 'neck', 1.0, 'body', 'eq', 1],
  // 머리 (분리 가능)
  ['neck', 'head', 1.0, 'head', 'eq', 1],
  ['chest', 'head', 0.55, 'head', 'max', 1.8],
  // 왼팔
  ['chest', 'shoulderL', 1.0, 'armL', 'eq', 1],
  ['shoulderL', 'elbowL', 1.0, 'armL', 'eq', 1],
  ['elbowL', 'handL', 1.0, 'armL', 'eq', 1],
  ['shoulderL', 'handL', 0.9, 'armL', 'min', 0.3],
  // 오른팔
  ['chest', 'shoulderR', 1.0, 'armR', 'eq', 1],
  ['shoulderR', 'elbowR', 1.0, 'armR', 'eq', 1],
  ['elbowR', 'handR', 1.0, 'armR', 'eq', 1],
  ['shoulderR', 'handR', 0.9, 'armR', 'min', 0.3],
  // 왼다리
  ['pelvis', 'hipL', 1.0, 'legL', 'eq', 1],
  ['chest', 'hipL', 0.85, 'legL', 'eq', 1],
  ['hipL', 'kneeL', 1.0, 'legL', 'eq', 1],
  ['kneeL', 'footL', 1.0, 'legL', 'eq', 1],
  ['pelvis', 'kneeL', 0.9, 'legL', 'min', 0.5],
  ['hipL', 'footL', 0.9, 'legL', 'min', 0.38],
  // 오른다리
  ['pelvis', 'hipR', 1.0, 'legR', 'eq', 1],
  ['chest', 'hipR', 0.85, 'legR', 'eq', 1],
  ['hipR', 'kneeR', 1.0, 'legR', 'eq', 1],
  ['kneeR', 'footR', 1.0, 'legR', 'eq', 1],
  ['pelvis', 'kneeR', 0.9, 'legR', 'min', 0.5],
  ['hipR', 'footR', 0.9, 'legR', 'min', 0.38],
];

export const BREAKABLE_GROUPS = ['head', 'armL', 'armR', 'legL', 'legR'];
const FOOT_IDX = [NODE_INDEX.footL, NODE_INDEX.footR];

function poseDist(a, b) {
  const pa = STAND_POSE[a], pb = STAND_POSE[b];
  return Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
}

export class Ragdoll {
  constructor(opts = {}) {
    this.gravity = opts.gravity ?? 18;
    this.bounce = opts.bounce ?? 0.34;
    this.friction = opts.friction ?? 0.42;
    this.halfX = opts.halfX ?? 5.2;
    this.halfZ = opts.halfZ ?? 5.2;
    this.height = opts.height ?? 6.4;
    this.obstacles = opts.obstacles || []; // { x, z, r, h, kind }
    this.floorY = 0;
    this.scale = opts.scale ?? 1; // v9: 거인 더미 등 전체 비율 (노드 반지름·제약 길이·기본 자세 좌표를 모두 배율만큼 키운다)

    this.nodes = NODE_DEFS.map(([name, group, mass, r]) => ({
      name, group, mass, invMass: 1 / mass, r: r * this.scale,
      x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0,
      fix: false,
    }));
    this.idx = NODE_INDEX;

    this.constraints = BONES.map(([a, b, stiff, group, mode, scale]) => ({
      a: NODE_INDEX[a], b: NODE_INDEX[b], rest: poseDist(a, b) * scale * this.scale,
      stiff, group, mode, enabled: true,
      // 몸통과 이어 주는 관절(cross) — 절단 시 이 제약만 끊어 팔·다리·머리가 한 덩어리째 떨어져 나간다
      cross: NODE_DEFS[NODE_INDEX[a]][1] !== NODE_DEFS[NODE_INDEX[b]][1],
    }));

    // 셀프 콜리전 쌍 (직접 연결되지 않고 다른 부위끼리만)
    const direct = new Set();
    for (const c of this.constraints) { direct.add(c.a + ',' + c.b); direct.add(c.b + ',' + c.a); }
    this.pairs = [];
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        if (direct.has(i + ',' + j)) continue;
        if (this.nodes[i].group === this.nodes[j].group) continue;
        this.pairs.push([i, j]);
      }
    }

    this.broken = {};
    this._loose = false;   // 서 있는(kin) 채로 잘려 나간 부위가 있어 따로 물리 업데이트가 필요한지
    this.state = 'stand'; // 'stand' | 'limbo' | 'rest' | 'getup' | 'ko'
    this.baseX = 0; this.baseZ = 0;
    this.frozen = false;
    this.rigid = null;
    this.rigidVel = { x: 0, y: 0, z: 0 };
    this.stillTime = 0;
    this.getupT = 0;
    this.getupDur = 0.42;
    this.autoGetUp = true;
    this.look = 0; // 머리 좌우 시선 (-1..1)
    this.time = 0;
    this.impacts = []; // 이번 step 에서 발생한 충돌 이벤트
    this.attractors = []; // { x,y,z,strength,swirl,radius,dx?,dy?,dz? }
    this.extraAccel = { x: 0, y: 0, z: 0 };
    this.damp = 0.9985;
    this.grabbed = -1;
    this.grabTarget = null;

    this.reset(opts.x ?? 0, opts.z ?? 0, 0, false);
  }

  setWorld(stage) {
    this.gravity = stage.gravity;
    this.bounce = stage.bounce;
    this.friction = stage.friction;
    this.halfX = stage.halfX;
    this.halfZ = stage.halfZ;
    this.height = stage.height;
    if (stage.obstacles) this.obstacles = stage.obstacles;
  }

  // 포즈 애니메이션(걷기·기어가기·플레이어) 상태 — 물리 시뮬레이션 없이 외부에서 노드를 채운다
  setKinematic() {
    this.state = 'kin';
    this.stillTime = 0;
    this.grabbed = -1; this.grabTarget = null;
  }

  reset(x = 0, z = 0, dropY = 0, drop = false) {
    this.baseX = x; this.baseZ = z;
    this.broken = {}; this._loose = false;
    this.frozen = false; this.rigid = null;
    this.grabbed = -1; this.grabTarget = null;
    this.stillTime = 0; this.getupT = 0;
    this.attractors.length = 0;
    this.impacts.length = 0;
    for (const c of this.constraints) c.enabled = true;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const p = STAND_POSE[n.name];
      const s = this.scale;
      this.placeNode(n, x + p[0] * s, p[1] * s + dropY, z + p[2] * s);
      n.fix = false;
    }
    if (drop || dropY > 0.01) {
      // 위에서 떨어뜨려 착지 후 일어나는 연출
      this.state = 'limbo';
      this.autoGetUp = true;
      for (const n of this.nodes) { n.py = n.y + 0.002; n.px = n.x; n.pz = n.z; }
    } else {
      this.state = 'stand';
    }
  }

  placeNode(n, x, y, z) { n.x = x; n.y = y; n.z = z; n.px = x; n.py = y; n.pz = z; }

  node(name) { return this.nodes[typeof name === 'string' ? NODE_INDEX[name] : name]; }

  center() {
    let x = 0, y = 0, z = 0;
    for (const n of this.nodes) { x += n.x; y += n.y; z += n.z; }
    const k = 1 / this.nodes.length;
    return { x: x * k, y: y * k, z: z * k };
  }

  velocityOf(i, out = { x: 0, y: 0, z: 0 }) {
    const n = this.nodes[i];
    out.x = (n.x - n.px) / STEP_DT; out.y = (n.y - n.py) / STEP_DT; out.z = (n.z - n.pz) / STEP_DT;
    return out;
  }

  maxSpeed() {
    let m = 0;
    for (const n of this.nodes) {
      const s = Math.hypot(n.x - n.px, n.y - n.py, n.z - n.pz) / STEP_DT;
      if (s > m) m = s;
    }
    return m;
  }

  // 모든 노드에 속도 변화량(dv) 적용 (Verlet: prev 조정)
  addVelocity(dvx, dvy, dvz) {
    if (this.frozen) return;
    for (const n of this.nodes) {
      if (n.invMass === 0) continue;
      n.px -= dvx * STEP_DT; n.py -= dvy * STEP_DT; n.pz -= dvz * STEP_DT;
    }
  }

  // 지점 주변 노드들에 충격량 J(질량·속도) 전달 — 질량 가중 분배로 덩어리가 함께 날아가되 맞은 곳이 더 휘어짐
  impulseAt(point, jx, jy, jz, radius = 0.55, wake = true) {
    if (this.frozen) return 0;
    let meff = 0;
    const weights = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.invMass === 0) { weights.push(0); continue; }
      const d = Math.hypot(n.x - point.x, n.y - point.y, n.z - point.z);
      const reach = radius + n.r;
      const w = d < reach ? Math.pow(1 - d / reach, 0.65) + 0.18 : 0;
      weights.push(w);
      meff += w * n.mass;
    }
    let eff = meff;
    if (eff <= 1e-4) {
      // 가장 가까운 노드에라도
      let best = 0, bd = 1e9;
      for (let i = 0; i < this.nodes.length; i++) {
        const n = this.nodes[i];
        const d = Math.hypot(n.x - point.x, n.y - point.y, n.z - point.z);
        if (d < bd) { bd = d; best = i; }
      }
      weights[best] = 1; eff = this.nodes[best].mass;
    }
    // dv_i = J * w_i / M_eff × (가벼운 말단일수록 살짝 더 휘어지게)
    for (let i = 0; i < this.nodes.length; i++) {
      if (weights[i] <= 0) continue;
      const n = this.nodes[i];
      const whip = 0.75 + 0.5 * n.invMass; // chest(0.57)→1.04, hand(2.78)→2.14
      const k = (weights[i] / eff) * whip * STEP_DT;
      n.px -= jx * k; n.py -= jy * k; n.pz -= jz * k;
    }
    if (wake && (Math.abs(jx) + Math.abs(jy) + Math.abs(jz)) > 0.8) this.wake();
    return eff;
  }

  wake() {
    if (this.frozen) return;
    if (this.state === 'stand' || this.state === 'rest' || this.state === 'getup' || this.state === 'kin') {
      this.state = 'limbo';
      this.stillTime = 0;
      this.getupT = 0;
    }
  }

  // 부위 분리 (머리/팔/다리) — 몸통과 이어 주는 관절만 끊어, 잘린 부위가 한 덩어리째 떨어져 나간다
  breakGroup(group) {
    if (!BREAKABLE_GROUPS.includes(group) || this.broken[group]) return false;
    this.broken[group] = true;
    for (const c of this.constraints) if (c.group === group && c.cross) c.enabled = false;
    // 머리·다리는 균형을 잃어 래그돌로. 팔이 잘려도 서 있는 자세(kin/stand)는 유지된다.
    if ((group === 'head' || group === 'legL' || group === 'legR') && (this.state === 'stand' || this.state === 'getup' || this.state === 'rest' || this.state === 'kin')) {
      this.state = 'limbo';
    } else if (this.state === 'kin') {
      this._loose = true; // 서 있는 채로 잘린 팔만 따로 떨어뜨린다
    }
    return true;
  }

  clearBroken() {
    this.broken = {}; this._loose = false;
    for (const c of this.constraints) c.enabled = true;
  }

  // kin(포즈) 상태에서 잘려 나간 부위만 따로 떨어뜨린다 (남은 몸은 서서 계속 걷는다)
  stepLoose(dt = STEP_DT) {
    const G = this.gravity, hx = this.halfX, hz = this.halfZ, nodes = this.nodes;
    this.impacts.length = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!this.broken[n.group]) continue;
      const vx = (n.x - n.px) * 0.997, vy = (n.y - n.py) * 0.997, vz = (n.z - n.pz) * 0.997;
      n.px = n.x; n.py = n.y; n.pz = n.z;
      n.x += vx; n.y += vy - G * dt * dt; n.z += vz;
    }
    // 잘린 부위 내부 뼈 제약(같은 그룹)은 유지 → 팔·다리 한 덩어리로 회전하며 떨어짐
    for (let it = 0; it < 4; it++) {
      for (let k = 0; k < this.constraints.length; k++) {
        const c = this.constraints[k];
        if (!c.enabled || c.cross || !this.broken[c.group]) continue;
        const a = nodes[c.a], b = nodes[c.b];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (c.mode === 'min' && dist >= c.rest) continue;
        if (c.mode === 'max' && dist <= c.rest) continue;
        const wsum = a.invMass + b.invMass; if (wsum === 0) continue;
        const corr = ((dist - c.rest) * c.stiff) / wsum / dist;
        a.x += dx * corr * a.invMass; a.y += dy * corr * a.invMass; a.z += dz * corr * a.invMass;
        b.x -= dx * corr * b.invMass; b.y -= dy * corr * b.invMass; b.z -= dz * corr * b.invMass;
      }
    }
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (!this.broken[n.group]) continue;
      const r = n.r;
      if (n.y < r) {
        const vy = (n.y - n.py) / dt;
        n.y = r;
        if (vy < -3.2) this.impacts.push({ node: i, x: n.x, y: 0, z: n.z, nx: 0, ny: 1, nz: 0, speed: -vy, vx: (n.x - n.px) / dt, vz: (n.z - n.pz) / dt });
        n.py = n.y + (vy < -3.2 ? vy * this.bounce * dt : 0);
        const f = vy < -3.2 ? 0.86 : (1 - 0.03);
        n.px = n.x - (n.x - n.px) * f; n.pz = n.z - (n.z - n.pz) * f;
      }
      if (n.x < -hx + r) { n.x = -hx + r; n.px = n.x + (n.x - n.px) * this.bounce; } else if (n.x > hx - r) { n.x = hx - r; n.px = n.x + (n.x - n.px) * this.bounce; }
      if (n.z < -hz + r) { n.z = -hz + r; n.pz = n.z + (n.z - n.pz) * this.bounce; } else if (n.z > hz - r) { n.z = hz - r; n.pz = n.z + (n.z - n.pz) * this.bounce; }
    }
    if (this._loose) {
      // 잘린 부위가 모두 멈추면 추가 비용 없이 종료
      let moving = false;
      for (const n of nodes) if (this.broken[n.group] && Math.hypot(n.x - n.px, n.y - n.py, n.z - n.pz) > 0.0008) { moving = true; break; }
      if (!moving) this._loose = false;
    }
  }

  breakAll() {
    for (const g of BREAKABLE_GROUPS) this.breakGroup(g);
  }

  // 꽁꽁 얼었을 때: 현재 자세를 그대로 굳힌 강체
  freezeRigid() {
    if (this.frozen) return;
    const c = this.center();
    this.frozen = true;
    const offs = [];
    for (const n of this.nodes) offs.push({ x: n.x - c.x, y: n.y - c.y, z: n.z - c.z });
    // 평균 속도
    const v = { x: 0, y: 0, z: 0 };
    for (const n of this.nodes) { v.x += n.x - n.px; v.y += n.y - n.py; v.z += n.z - n.pz; }
    const k = 1 / this.nodes.length / STEP_DT;
    this.rigid = { cx: c.x, cy: c.y, cz: c.z, offs, vx: v.x * k, vy: v.y * k, vz: v.z * k };
    if (this.state !== 'limbo') this.state = 'limbo';
  }

  unfreezeRigid() {
    if (!this.frozen) return;
    this.frozen = false;
    this.rigid = null;
  }

  // ── 한 서브스텝 ──────────────────────────────────────────
  step(dt = STEP_DT) {
    this.time += dt;
    this.impacts.length = 0;
    if (this.frozen) { this.stepRigid(dt); return; }
    if (this.state === 'kin') return; // 포즈 상태(외부에서 노드 갱신)
    if (this.state === 'rest') {
      // 정지(휴식) 상태: 충격·재해(wake/impulse)로 깨워질 때까지 물리 비용 없음
      for (let i = 0; i < this.nodes.length; i++) { const n = this.nodes[i]; n.px = n.x; n.py = n.y; n.pz = n.z; }
      return;
    }
    if (this.state === 'getup') { this.stepGetUp(dt); return; }

    const G = this.gravity;
    const nodes = this.nodes;
    const standing = this.state === 'stand';

    // 1) Verlet 적분
    const acc = this.extraAccel;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.fix || n.invMass === 0) { n.px = n.x; n.py = n.y; n.pz = n.z; continue; }
      if (standing && (i === FOOT_IDX[0] || i === FOOT_IDX[1])) {
        // 서 있을 때 발은 고정
        const p = STAND_POSE[n.name];
        const tx = this.baseX + p[0] * this.scale, ty = p[1] * this.scale, tz = this.baseZ + p[2] * this.scale;
        n.x += (tx - n.x) * 0.65; n.y += (ty - n.y) * 0.65; n.z += (tz - n.z) * 0.65;
        n.px = n.x; n.py = n.y; n.pz = n.z;
        continue;
      }
      let ax = acc.x, ay = -G + acc.y, az = acc.z;
      let spinA = 0;
      for (let k = 0; k < this.attractors.length; k++) {
        const at = this.attractors[k];
        const dx = at.x - n.x, dy = at.y - n.y, dz = at.z - n.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const d = Math.sqrt(d2) || 1e-4;
        if (at.radius && d > at.radius) continue;
        const f = at.strength / (d2 + 0.35);
        ax += (dx / d) * f; ay += (dy / d) * f; az += (dz / d) * f;
        // 소용돌이: 속도 벡터를 회전시켜 나선 흡입 (에너지를 더하지 않아 튕겨나가지 않음)
        if (at.spin) spinA += at.spin * dt * Math.min(1, 4 / (d + 1.0));
        n._inAt = at.radius || 99;
      }
      let vx = (n.x - n.px) * this.damp;
      let vy = (n.y - n.py) * this.damp;
      let vz = (n.z - n.pz) * this.damp;
      if (spinA) {
        const c = Math.cos(spinA), sn = Math.sin(spinA);
        const nvx = vx * c - vz * sn, nvz = vx * sn + vz * c;
        vx = nvx * (1 - dt * 0.5); vz = nvz * (1 - dt * 0.5); vy = vy * (1 - dt * 0.35);
      }
      n.px = n.x; n.py = n.y; n.pz = n.z;
      n.x += vx + ax * dt * dt;
      n.y += vy + ay * dt * dt;
      n.z += vz + az * dt * dt;
    }

    // 2) 제약 반복
    const iters = 7;
    for (let it = 0; it < iters; it++) {
      this.solveConstraints();
      if (it === 1 || it === 4) this.solveSelf();
    }

    // 3) 서 있는 자세 보정(균형)
    if (standing) {
      const wob = Math.sin(this.time * 1.9) * 0.006;
      const lookShift = this.look * 0.035;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (i === FOOT_IDX[0] || i === FOOT_IDX[1]) continue;
        const p = STAND_POSE[n.name];
        let tx = this.baseX + p[0] * this.scale, ty = p[1] * this.scale + wob, tz = this.baseZ + p[2] * this.scale;
        if (n.name === 'head') { tx += lookShift; tz += Math.abs(lookShift) * 0.25; }
        if (n.name === 'neck') { tx += lookShift * 0.5; }
        const k = 0.22;
        n.x += (tx - n.x) * k; n.y += (ty - n.y) * k; n.z += (tz - n.z) * k;
      }
      // 속도 제거
      for (const n of nodes) { n.px = n.x; n.py = n.y; n.pz = n.z; }
    }

    // 4) 경계 충돌
    this.solveBounds(dt);

    // 5) 휴식 감지 → 일어나기
    if (this.state === 'limbo') {
      const sp = this.maxSpeed();
      if (sp < 0.55) this.stillTime += dt; else this.stillTime = 0;
      if (this.stillTime > 0.85) {
        if (this.autoGetUp) this.beginGetUp();
        else this.state = 'rest';
      }
    } else if (this.state === 'rest') {
      for (const n of nodes) { n.px = n.x; n.py = n.y; n.pz = n.z; }
    }
  }

  solveConstraints() {
    const nodes = this.nodes;
    for (let k = 0; k < this.constraints.length; k++) {
      const c = this.constraints[k];
      if (!c.enabled) continue;
      const a = nodes[c.a], b = nodes[c.b];
      let dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const dist = Math.sqrt(d2) || 1e-6;
      if (c.mode === 'eq') {
        // nothing
      } else if (c.mode === 'min' && dist >= c.rest) continue;
      else if (c.mode === 'max' && dist <= c.rest) continue;
      const wa = a.invMass, wb = b.invMass;
      const wsum = wa + wb;
      if (wsum === 0) continue;
      const diff = dist - c.rest;
      const corr = (diff * c.stiff) / wsum / dist;
      a.x += dx * corr * wa; a.y += dy * corr * wa; a.z += dz * corr * wa;
      b.x -= dx * corr * wb; b.y -= dy * corr * wb; b.z -= dz * corr * wb;
    }
  }

  solveSelf() {
    const nodes = this.nodes;
    for (let k = 0; k < this.pairs.length; k++) {
      const [i, j] = this.pairs[k];
      const a = nodes[i], b = nodes[j];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
      const min = (a.r + b.r) * 0.9;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= min * min || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      const wa = a.invMass, wb = b.invMass, wsum = wa + wb;
      if (wsum === 0) continue;
      const corr = ((min - d) * 0.55) / wsum / d;
      a.x -= dx * corr * wa; a.y -= dy * corr * wa; a.z -= dz * corr * wa;
      b.x += dx * corr * wb; b.y += dy * corr * wb; b.z += dz * corr * wb;
    }
  }

  solveBounds(dt) {
    const nodes = this.nodes;
    const hx = this.halfX, hz = this.halfZ, top = this.height, fy = this.floorY;
    const rest = this.bounce, fric = this.friction;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.invMass === 0) continue;
      const r = n.r;
      // 바닥
      if (n.y < fy + r) {
        const vy = (n.y - n.py) / dt; // m/s (음수)
        const vx = (n.x - n.px) / dt, vz = (n.z - n.pz) / dt;
        n.y = fy + r;
        if (vy < -3.2) {
          this.impacts.push({ node: i, x: n.x, y: fy, z: n.z, nx: 0, ny: 1, nz: 0, speed: -vy, vx, vz });
          n.py = n.y + (vy * rest) * dt;
        } else {
          n.py = n.y; // 데굴데굴 굴러가도록 수직 속도만 0
        }
        const f = vy < -3.2 ? 0.84 : (1 - fric * 0.024);
        n.px = n.x - vx * f * dt;
        n.pz = n.z - vz * f * dt;
      }
      // 천장
      if (n.y > top - r) {
        const vy = (n.y - n.py) / dt;
        n.y = top - r;
        if (vy > 4) this.impacts.push({ node: i, x: n.x, y: top, z: n.z, nx: 0, ny: -1, nz: 0, speed: vy, vx: (n.x - n.px) / dt, vz: (n.z - n.pz) / dt });
        n.py = n.y + vy * rest * dt;
      }
      // 벽 X
      if (n.x < -hx + r) {
        const vx = (n.x - n.px) / dt;
        n.x = -hx + r;
        if (vx < -3.2) this.impacts.push({ node: i, x: -hx, y: n.y, z: n.z, nx: 1, ny: 0, nz: 0, speed: -vx, vx: 0, vz: (n.z - n.pz) / dt });
        n.px = n.x + vx * rest * dt;
        const vz = (n.z - n.pz) / dt; n.pz = n.z - vz * (1 - fric * 0.024) * dt;
      } else if (n.x > hx - r) {
        const vx = (n.x - n.px) / dt;
        n.x = hx - r;
        if (vx > 3.2) this.impacts.push({ node: i, x: hx, y: n.y, z: n.z, nx: -1, ny: 0, nz: 0, speed: vx, vx: 0, vz: (n.z - n.pz) / dt });
        n.px = n.x + vx * rest * dt;
        const vz = (n.z - n.pz) / dt; n.pz = n.z - vz * (1 - fric * 0.024) * dt;
      }
      // 벽 Z
      if (n.z < -hz + r) {
        const vz = (n.z - n.pz) / dt;
        n.z = -hz + r;
        if (vz < -3.2) this.impacts.push({ node: i, x: n.x, y: n.y, z: -hz, nx: 0, ny: 0, nz: 1, speed: -vz, vx: (n.x - n.px) / dt, vz: 0 });
        n.pz = n.z + vz * rest * dt;
        const vx = (n.x - n.px) / dt; n.px = n.x - vx * (1 - fric * 0.024) * dt;
      } else if (n.z > hz - r) {
        const vz = (n.z - n.pz) / dt;
        n.z = hz - r;
        if (vz > 3.2) this.impacts.push({ node: i, x: n.x, y: n.y, z: hz, nx: 0, ny: 0, nz: -1, speed: vz, vx: (n.x - n.px) / dt, vz: 0 });
        n.pz = n.z + vz * rest * dt;
        const vx = (n.x - n.px) / dt; n.px = n.x - vx * (1 - fric * 0.024) * dt;
      }
    }
    // 장애물(분수·나무·벤치·가로등 등) 원기둥 충돌
    const obs = this.obstacles;
    if (obs && obs.length) {
      // 브로드페이즈: 몸 전체 경계 상자에 걸치는 장애물만 추린다 (결과는 동일, 28마리 확장 시 비용 절감)
      const near = this._nearObs || (this._nearObs = []);
      near.length = 0;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]; if (n.invMass === 0) continue;
        if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
        if (n.z < minZ) minZ = n.z; if (n.z > maxZ) maxZ = n.z;
      }
      if (maxX >= minX) {
        const M = 0.35; // 노드 최대 반경(0.23) 여유분
        for (let k = 0; k < obs.length; k++) {
          const o = obs[k];
          if (o.enabled === false) continue;
          const orad = o.box ? Math.hypot(o.hw, o.hd) : o.r;
          if (o.x + orad + M < minX || o.x - orad - M > maxX || o.z + orad + M < minZ || o.z - orad - M > maxZ) continue;
          near.push(o);
        }
      }
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (n.invMass === 0) continue;
        const r = n.r;
        for (let k = 0; k < near.length; k++) {
          const o = near[k];
          if (n.y - r > o.h) continue;
          if (o.box) {
            // 상자(건물·울타리) 장애물 — 원 ↔ AABB
            const cx = clamp(n.x, o.x - o.hw, o.x + o.hw), cz = clamp(n.z, o.z - o.hd, o.z + o.hd);
            let dx = n.x - cx, dz = n.z - cz;
            const rr = r * 0.85;
            const d2 = dx * dx + dz * dz;
            if (d2 >= rr * rr) continue;
            let nx, nz;
            if (d2 > 1e-8) {
              const d = Math.sqrt(d2); nx = dx / d; nz = dz / d;
              n.x = cx + nx * rr; n.z = cz + nz * rr;
            } else {
              const dl = n.x - (o.x - o.hw), dr = (o.x + o.hw) - n.x, dtp = n.z - (o.z - o.hd), db = (o.z + o.hd) - n.z;
              const m = Math.min(dl, dr, dtp, db);
              if (m === dl) { nx = -1; nz = 0; n.x = o.x - o.hw - rr; }
              else if (m === dr) { nx = 1; nz = 0; n.x = o.x + o.hw + rr; }
              else if (m === dtp) { nx = 0; nz = -1; n.z = o.z - o.hd - rr; }
              else { nx = 0; nz = 1; n.z = o.z + o.hd + rr; }
            }
            const vx = (n.x - n.px) / dt, vz = (n.z - n.pz) / dt;
            const vn = vx * nx + vz * nz;
            if (vn < -3.2) {
              this.impacts.push({ node: i, x: n.x - nx * rr, y: n.y, z: n.z - nz * rr, nx, ny: 0, nz, speed: -vn, vx, vz, obstacle: o.kind || 'obstacle' });
              const tvx = vx - vn * nx, tvz = vz - vn * nz;
              const nvx = tvx * 0.86 + (-vn * rest) * nx, nvz = tvz * 0.86 + (-vn * rest) * nz;
              n.px = n.x - nvx * dt; n.pz = n.z - nvz * dt;
            } else if (vn < 0) {
              n.px = n.x - (vx - vn * nx) * dt; n.pz = n.z - (vz - vn * nz) * dt;
            }
            continue;
          }
          const dx = n.x - o.x, dz = n.z - o.z;
          const rr = o.r + r * 0.85;
          if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || 1e-4;
          const nx = dx / d, nz = dz / d;
          const vx = (n.x - n.px) / dt, vz = (n.z - n.pz) / dt;
          const vn = vx * nx + vz * nz; // 바깥쪽이 +
          n.x = o.x + nx * rr; n.z = o.z + nz * rr;
          if (vn < -3.2) {
            this.impacts.push({ node: i, x: o.x + nx * o.r, y: n.y, z: o.z + nz * o.r, nx, ny: 0, nz, speed: -vn, vx, vz, obstacle: o.kind || 'obstacle' });
            const tvx = vx - vn * nx, tvz = vz - vn * nz;
            const nvx = tvx * 0.86 + (-vn * rest) * nx, nvz = tvz * 0.86 + (-vn * rest) * nz;
            n.px = n.x - nvx * dt; n.pz = n.z - nvz * dt;
          } else if (vn < 0) {
            n.px = n.x - (vx - vn * nx) * dt; n.pz = n.z - (vz - vn * nz) * dt;
          }
        }
      }
    }
  }

  beginGetUp() {
    // 현재 위치 근처에서 일어서기
    let fx = 0, fz = 0;
    for (const i of FOOT_IDX) { fx += this.nodes[i].x; fz += this.nodes[i].z; }
    fx *= 0.5; fz *= 0.5;
    const m = 0.55;
    let bx = clamp(fx, -this.halfX + m, this.halfX - m);
    let bz = clamp(fz, -this.halfZ + m, this.halfZ - m);
    // 장애물 안에서 일어나지 않도록 밖으로
    const obs = this.obstacles;
    if (obs && obs.length) {
      for (let it = 0; it < 2; it++) {
        for (const o of obs) {
          const dx = bx - o.x, dz = bz - o.z, rr = o.r + 0.55;
          const d = Math.hypot(dx, dz);
          if (d < rr) { bx = o.x + (dx / (d || 1)) * rr; bz = o.z + (dz / (d || 1)) * rr; }
        }
      }
      bx = clamp(bx, -this.halfX + m, this.halfX - m);
      bz = clamp(bz, -this.halfZ + m, this.halfZ - m);
    }
    this.baseX = bx;
    this.baseZ = bz;
    this.state = 'getup';
    this.getupT = 0;
  }

  stepGetUp(dt) {
    this.getupT += dt;
    const k = Math.min(1, this.getupT / this.getupDur);
    const e = k * k * (3 - 2 * k); // smoothstep
    const blend = Math.min(1, dt * (6 + e * 16));
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const p = STAND_POSE[n.name];
      const s = this.scale;
      const tx = this.baseX + p[0] * s, ty = p[1] * s, tz = this.baseZ + p[2] * s;
      n.x += (tx - n.x) * blend; n.y += (ty - n.y) * blend; n.z += (tz - n.z) * blend;
      n.px = n.x; n.py = n.y; n.pz = n.z;
    }
    this.solveBounds(dt);
    for (const n of this.nodes) { n.px = n.x; n.py = n.y; n.pz = n.z; }
    if (k >= 1) {
      this.state = 'stand';
      this.stillTime = 0;
    }
  }

  stepRigid(dt) {
    const R = this.rigid;
    if (!R) return;
    // 강체: 중심에 중력 + 끌림
    let ax = this.extraAccel.x, ay = -this.gravity + this.extraAccel.y, az = this.extraAccel.z;
    let spinA = 0;
    for (const at of this.attractors) {
      const dx = at.x - R.cx, dy = at.y - R.cy, dz = at.z - R.cz;
      const d2 = dx * dx + dy * dy + dz * dz; const d = Math.sqrt(d2) || 1e-4;
      if (at.radius && d > at.radius) continue;
      const f = at.strength / (d2 + 0.35);
      ax += (dx / d) * f; ay += (dy / d) * f; az += (dz / d) * f;
      if (at.spin) spinA += at.spin * dt * Math.min(1, 4 / (d + 1.0));
    }
    R.vx += ax * dt; R.vy += ay * dt; R.vz += az * dt;
    if (spinA) {
      const c = Math.cos(spinA), sn = Math.sin(spinA);
      const nvx = R.vx * c - R.vz * sn, nvz = R.vx * sn + R.vz * c;
      R.vx = nvx * (1 - dt * 0.5); R.vz = nvz * (1 - dt * 0.5); R.vy *= (1 - dt * 0.35);
    }
    R.cx += R.vx * dt; R.cy += R.vy * dt; R.cz += R.vz * dt;
    // 경계(중심 기준 반경 0.5 근사)
    const hx = this.halfX - 0.35, hz = this.halfZ - 0.35, top = this.height - 0.6;
    let bounced = false; let speed = 0, nx = 0, ny = 1, nz = 0;
    if (R.cy < 0.55) { speed = -R.vy; if (speed > 3.2) { bounced = true; ny = 1; nx = 0; nz = 0; } R.cy = 0.55; R.vy = -R.vy * this.bounce; R.vx *= 0.86; R.vz *= 0.86; }
    if (R.cy > top) { R.cy = top; R.vy = -Math.abs(R.vy) * this.bounce; }
    if (R.cx < -hx) { speed = -R.vx; if (speed > 3.2) { bounced = true; nx = 1; ny = 0; nz = 0; } R.cx = -hx; R.vx = -R.vx * this.bounce; }
    else if (R.cx > hx) { speed = R.vx; if (speed > 3.2) { bounced = true; nx = -1; ny = 0; nz = 0; } R.cx = hx; R.vx = -R.vx * this.bounce; }
    if (R.cz < -hz) { speed = -R.vz; if (speed > 3.2) { bounced = true; nx = 0; ny = 0; nz = 1; } R.cz = -hz; R.vz = -R.vz * this.bounce; }
    else if (R.cz > hz) { speed = R.vz; if (speed > 3.2) { bounced = true; nx = 0; ny = 0; nz = -1; } R.cz = hz; R.vz = -R.vz * this.bounce; }
    if (bounced) this.impacts.push({ node: 1, x: R.cx, y: R.cy, z: R.cz, nx, ny, nz, speed, vx: R.vx, vz: R.vz, frozen: true });
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i], o = R.offs[i];
      n.px = n.x; n.py = n.y; n.pz = n.z;
      n.x = R.cx + o.x; n.y = R.cy + o.y; n.z = R.cz + o.z;
      // 흔들림(떨림) 미세 진동
      if (this.frozenShake) {
        const s = this.frozenShake;
        n.x += Math.sin(this.time * 60 + i) * 0.0016 * s;
        n.z += Math.cos(this.time * 53 + i * 1.7) * 0.0016 * s;
      }
    }
  }
}
