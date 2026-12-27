// humanoid.js — 절차적 관절 휴먼 포즈(걷기·뛰기·절뚝임·기어가기·공포·공격) (three.js 의존 없음)
// 로컬 좌표계: +Z=앞(얼굴), +Y=위, +X=캐릭터의 왼쪽. 그래서 해부학적 오른팔·오른다리(side=+1)는 -X 쪽에 놓인다 (geo = -side).
// Ragdoll 16개 노드와 같은 이름을 쓴다.

const NODE_NAMES = [
  'pelvis', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR',
  'hipL', 'kneeL', 'footL', 'hipR', 'kneeR', 'footR',
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

// 아래쪽(-Y)을 기준으로 앞(+Z)으로 swing, 바깥(+side X)으로 spread 만큼 기울인 단위 벡터
function limbDir(swing, spread, side) {
  const cs = Math.cos(swing), ss = Math.sin(swing);
  return [side * cs * Math.sin(spread), -cs * Math.cos(spread), ss];
}

// 그룹별 노드 이름 — 절단된 부위(rd.broken[group])는 포즈로 덮어쓰지 않고 따로 떨어뜨린다
const NODE_GROUP = {
  pelvis: 'body', chest: 'body', neck: 'body', head: 'head',
  shoulderL: 'armL', elbowL: 'armL', handL: 'armL', shoulderR: 'armR', elbowR: 'armR', handR: 'armR',
  hipL: 'legL', kneeL: 'legL', footL: 'legL', hipR: 'legR', kneeR: 'legR', footR: 'legR',
};
function applyNodes(rd, L, x, y, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const broken = rd.broken;
  for (let i = 0; i < NODE_NAMES.length; i++) {
    const name = NODE_NAMES[i];
    if (broken && broken[NODE_GROUP[name]]) continue; // 잘려 나간 부위는 물리(stepLoose)가 움직임
    const p = L[name];
    const n = rd.node(name);
    n.x = x + p[0] * c + p[2] * s;
    n.y = y + p[1];
    n.z = z - p[0] * s + p[2] * c;
    // 포즈 상태에서는 이전 위치를 현재 위치로 맞춰 속도 0 유지 (래그돌로 전환될 때 터지지 않도록)
    n.px = n.x; n.py = n.y; n.pz = n.z;
  }
}

// ── 서기/걷기/뛰기/절뚝임/공중/공포/공격 ─────────────────────
// o = { x, y, z, yaw, phase, time, walk(0..1), run(0..1), air(0..1), look, lean,
//       limpSide(-1|0|1), limpAmt(0..1), panic(bool), armL, armR ('limp'|'flail'|{swing,spread,bend}),
//       bodyYaw(추가 몸통 회전), leanAdd, headDown, pant(0..1: v15 달리다 지친 더미의 가쁜 숨 — 상체 숙임·어깨 들썩임·무릎에 손) }
export function writeHumanPose(rd, o = {}) {
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, yaw = o.yaw || 0;
  const phase = o.phase || 0;
  const time = o.time || 0;
  const walk = clamp01(o.walk || 0), run = clamp01(o.run || 0), air = clamp01(o.air || 0);
  const limpAmt = clamp01(o.limpAmt || 0), limpSide = o.limpSide || 0;
  const look = o.look || 0;
  const panic = !!o.panic;
  const pant = clamp01(o.pant || 0);  // v15: 달리다 지친 더미의 가쁜 숨(0..1)
  // 약한 타격을 맞았을 때의 움찔(플린치): flinch(0..1) · flinchBack(+1=정면에서 맞아 뒤로 젖혀짐, -1=뒤에서 맞음)
  const flinch = clamp01(o.flinch || 0), flBack = o.flinchBack ?? 1;
  // v11: 피격 흔들림(jolt) — 약한 타격(칼·총 등)에도 서 있는 자세에서 상체·머리가 스프링처럼 흔들리며 감쇠
  //   o.jolt = { t(남은 비율 1→0) · amt(0..1 강도) · f(맞은 방향 앞뒤, +면 뒤로 젖혀짐) · s(좌우, +면 왼쪽에서 맞아 오른쪽으로) }
  const jt = clamp01(o.jolt ? o.jolt.t : 0);
  const jAmt = o.jolt ? clamp01(o.jolt.amt ?? 1) * clamp01(jt * 1.25) : 0;
  const jF = o.jolt ? (o.jolt.f || 0) : 0, jS = o.jolt ? (o.jolt.s || 0) : 0;
  const jE = 1 - jt;                                                          // 경과 비율 0→1
  const jOsc = Math.cos(jE * Math.PI * 4.4) * Math.exp(-3.1 * jE);             // 앞뒤 스프링 진동 (약 2바퀴 반)
  const jOscS = Math.cos(jE * Math.PI * 4.8 + 0.9) * Math.exp(-3.4 * jE);       // 좌우 비틀림 (살짝 늦게 따라옴)
  const jTrem = Math.sin(jE * Math.PI * 22) * Math.exp(-3.6 * jE);             // 미세 떨림
  const jLean = -jAmt * jF * (jOsc * 0.42 + jTrem * 0.05);
  const jLat = jAmt * jS * (jOscS * 0.2 + jTrem * 0.03);                        // 위로 갈수록 커지는 옆 흔들림(m)
  const jDip = jAmt * Math.abs(jOscS) * 0.045;                                  // 휘청일 때 살짝 꺾이는 무릎
  const lean = (o.lean || 0) + walk * (0.05 + run * 0.24) + (o.leanAdd || 0) + pant * 0.17 - flinch * 0.34 * flBack + jLean;

  const bob = Math.sin(phase * 2) * 0.028 * walk * (0.55 + run);
  const breathe = Math.sin(time * 1.7) * 0.008 * (1 - walk);
  const heave = pant * Math.sin(time * 8.4 + phase * 0.5) * 0.022;   // v15: 가쁜 숨 — 어깨·상체가 빠르게 들썩임
  let pelvisY = 0.965 + bob + breathe - run * 0.045 - air * 0.03 - jDip - pant * 0.02;
  pelvisY -= limpAmt * Math.abs(Math.sin(phase)) * 0.05 * walk;
  pelvisY -= clamp01(o.crouch || 0) * 0.34; // v12: 웅크리기(히어로 차징·착지 등)
  const pelvisX = limpAmt * limpSide * 0.035 + Math.sin(phase) * 0.012 * walk + jLat * 0.25;
  const pelvis = [pelvisX, pelvisY, 0];
  const chest = [
    pelvisX * 0.6 + limpAmt * limpSide * 0.04 + jLat * 0.45,
    pelvisY + 0.39 * Math.cos(lean) + heave,
    0.39 * Math.sin(lean),
  ];
  // v15: 목·머리 연결 보강 — 목/머리가 몸통(척추) 축에서 벗어나 뜨지 않도록 방향을 척추에 묶고,
  //   headUp/headDown 은 머리를 위로 들어 올리는 대신 목 관절을 축으로 고개를 젖히는 회전(각도)으로 바꾼다.
  //   (히어로 날기 leanAdd 1.12 · 눈 레이저 headUp 0.2 에서 목·머리가 몸통에서 분리돼 보이던 문제 수정)
  const spineA = lean;                                                // 몸통(척추) 기울기
  const neckA = spineA * 0.62;                                        // 목 방향 — 척추 축에 가깝게
  const headTilt = ((o.headUp || 0) - (o.headDown || 0)) * 1.15;      // +headUp = 고개를 뒤로 젖힘(위를 봄)
  // 머리는 몸통보다 뒤로(위를 보며) 젖히는 건 자유롭게, 앞으로 숙이는 건 몸통 축 +0.35rad 까지만
  const headA = Math.max(spineA - 0.9, Math.min(spineA + 0.35, spineA * 0.4 - headTilt));
  const neck = [chest[0] + jLat * 0.45, chest[1] + 0.175 * Math.cos(neckA), chest[2] + 0.175 * Math.sin(neckA)];
  const head = [
    neck[0] + Math.sin(look) * 0.05 + jLat * 0.5,
    neck[1] + 0.185 * Math.cos(headA) - pant * 0.035,
    neck[2] + 0.185 * Math.sin(headA) + 0.02 + Math.abs(look) * 0.015 + (o.headFwd || 0),
  ];

  // ── 다리 ──
  const ampT = walk * (0.44 + run * 0.42);
  const kneeBase = 0.1 + run * 0.22 + walk * 0.08 + flinch * 0.22 + jAmt * 0.18;
  const leg = (side, phi) => {
    const injured = limpSide === side && limpAmt > 0.03;
    let thigh, knee;
    if (injured) {
      thigh = Math.sin(phi) * 0.07 * walk * (1 - limpAmt * 0.7);
      knee = 0.2 + 0.16 * limpAmt;
    } else {
      const s = Math.sin(phi), c = Math.cos(phi);
      const k = limpSide !== 0 && limpAmt > 0.5 ? 1.22 : 1;
      thigh = s * ampT * k;
      knee = kneeBase + Math.max(0, -c) * (0.55 + run * 0.95) + Math.max(0, s) * 0.1;
    }
    thigh = thigh * (1 - air) + (0.42 + -side * 0.08) * air;
    knee = knee * (1 - air) + 0.85 * air;
    // v12: 다리 포즈 직접 지정(히어로 비행·차징·스매시 등) — o.legL / o.legR = { thigh, knee }
    const ov = side < 0 ? o.legL : o.legR;
    if (ov && typeof ov === 'object') { thigh = ov.thigh; knee = ov.knee; }
    const geo = -side; // 기하학적 X 방향 (오른쪽 = -X)
    const hip = [pelvis[0] + geo * 0.145, pelvis[1] - 0.035, pelvis[2]];
    const kd = limbDir(thigh, geo * 0.05, geo);
    const kneeP = [hip[0] + kd[0] * 0.41, hip[1] + kd[1] * 0.41, hip[2] + kd[2] * 0.41];
    const fd = limbDir(thigh - knee, geo * 0.03, geo);
    const footP = [kneeP[0] + fd[0] * 0.435, kneeP[1] + fd[1] * 0.435, kneeP[2] + fd[2] * 0.435];
    return { hip, knee: kneeP, foot: footP };
  };
  const lL = leg(-1, phase);
  const lR = leg(1, phase + Math.PI);

  // ── 팔 ──
  const ampA = walk * (0.36 + run * 0.5);
  const baseBend = 0.24 + walk * 0.22 + run * 0.65 + air * 0.25;
  const arm = (side, phi) => {
    const status = side < 0 ? o.armL : o.armR;
    const geo = -side; // 기하학적 X 방향 (오른팔 = -X)
    const sh = [chest[0] + geo * 0.31, chest[1] + 0.06, chest[2] + 0.01];
    let swing, spread, bend;
    if (status === 'limp') {
      swing = -0.05 + Math.sin(phi) * 0.04 * walk;
      spread = 0.26; bend = 0.08;
    } else if (status && typeof status === 'object') {
      swing = status.swing; spread = status.spread; bend = status.bend;
    } else if (status === 'flail' || panic) {
      const w = Math.sin(phase * 1.0 + (side > 0 ? 0.8 : 0));
      swing = 2.0 + w * 0.45; spread = 0.5 + w * 0.25; bend = 0.95 + Math.sin(phase * 1.6 + side) * 0.35;
    } else {
      swing = -Math.sin(phi) * ampA;
      spread = 0.4 + run * 0.12 + air * 0.55;
      bend = baseBend;
      if (air > 0) { spread += 0.3 * air; swing += 0.2 * air; }
      if (flinch > 0) { swing += flinch * (0.55 + 0.25 * (side > 0 ? 1 : -1) * flBack); spread += flinch * 0.3; bend += flinch * 0.5; }
      if (pant > 0) { swing += pant * (0.52 + Math.sin(time * 8.4 + side) * 0.05); spread += pant * 0.26; bend += pant * 0.82; }   // v15: 무릎 짚고 가쁜 숨
    }
    const ed = limbDir(swing, spread, geo);
    const elbow = [sh[0] + ed[0] * 0.33, sh[1] + ed[1] * 0.33, sh[2] + ed[2] * 0.33];
    const hd = limbDir(swing + bend, spread * 0.5, geo);
    const hand = [elbow[0] + hd[0] * 0.30, elbow[1] + hd[1] * 0.30, elbow[2] + hd[2] * 0.30];
    return { sh, elbow, hand };
  };
  const aL = arm(-1, phase);
  const aR = arm(1, phase + Math.PI);

  const L = {
    pelvis, chest, neck, head,
    shoulderL: aL.sh, elbowL: aL.elbow, handL: aL.hand,
    shoulderR: aR.sh, elbowR: aR.elbow, handR: aR.hand,
    hipL: lL.hip, kneeL: lL.knee, footL: lL.foot,
    hipR: lR.hip, kneeR: lR.knee, footR: lR.foot,
  };
  // v12: 몸통 비틀기(bodyYaw) — 골반 기준으로 상체(가슴·목·머리·양팔)를 좌우로 회전 (히어로 펀치 차징·강타)
  const bodyYaw = o.bodyYaw || 0;
  if (Math.abs(bodyYaw) > 1e-4) {
    const cy = Math.cos(bodyYaw), sy = Math.sin(bodyYaw); const px0 = pelvis[0], pz0 = pelvis[2];
    const tw = (p) => { const dx = p[0] - px0, dz = p[2] - pz0; p[0] = px0 + dx * cy + dz * sy; p[2] = pz0 - dx * sy + dz * cy; };
    for (const k of ['chest', 'neck', 'head', 'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR']) tw(L[k]);
  }
  applyNodes(rd, L, x, y, z, yaw);
}

// ── 🐎 v16: 말 타기(기마) 자세 — 안장 위에 앉아 다리를 벌리고 왼손은 고삐, 오른손은 칼 ──────
// o = { x, y(바닥 기준 0), z, yaw, phase, time, walk(0..1), run(0..1), seatY(골반 월드 높이), armR({swing,spread,bend}), headUp, flinch, flinchBack, jolt }
export function writeRidePose(rd, o = {}) {
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, yaw = o.yaw || 0;
  const phase = o.phase || 0, time = o.time || 0;
  const walk = clamp01(o.walk || 0), run = clamp01(o.run || 0);
  const seatY = o.seatY ?? 1.72;
  const flinch = clamp01(o.flinch || 0), flBack = o.flinchBack ?? 1;
  const jt = clamp01(o.jolt ? o.jolt.t : 0);
  const jAmt = o.jolt ? clamp01(o.jolt.amt ?? 1) * clamp01(jt * 1.25) : 0;
  const jF = o.jolt ? (o.jolt.f || 0) : 0, jS = o.jolt ? (o.jolt.s || 0) : 0;
  const jE = 1 - jt;
  const jOsc = Math.cos(jE * Math.PI * 4.4) * Math.exp(-3.1 * jE);
  const jOscS = Math.cos(jE * Math.PI * 4.8 + 0.9) * Math.exp(-3.4 * jE);
  const jLean = -jAmt * jF * jOsc * 0.34;
  const lean = 0.1 + walk * (0.04 + run * 0.14) + (o.leanAdd || 0) - flinch * 0.24 * flBack + jLean;
  const bob = Math.sin(phase * 2) * 0.04 * walk * (0.5 + run) + Math.sin(time * 1.7) * 0.006;
  const pelvis = [Math.sin(phase) * 0.02 * walk, seatY + bob, 0];
  const chest = [pelvis[0] * 0.6 + jAmt * jS * jOscS * 0.08, pelvis[1] + 0.39 * Math.cos(lean), 0.39 * Math.sin(lean)];
  const neckA = lean * 0.62;
  const neck = [chest[0], chest[1] + 0.175 * Math.cos(neckA), chest[2] + 0.175 * Math.sin(neckA)];
  const headTilt = (o.headUp || 0) * 1.15;
  const headA = Math.max(lean - 0.9, Math.min(lean + 0.35, lean * 0.4 - headTilt));
  const head = [neck[0], neck[1] + 0.185 * Math.cos(headA), neck[2] + 0.185 * Math.sin(headA) + 0.02];
  // 다리: 골반에서 바깥으로 벌려 말 몸통(반폭 0.4)을 감싸고 무릎을 굽혀 등자 쪽 발
  const leg = (side) => {
    const geo = -side;
    const hip = [pelvis[0] + geo * 0.145, pelvis[1] - 0.035, pelvis[2]];
    const kick = Math.sin(phase + (side > 0 ? Math.PI : 0)) * 0.012 * walk;
    const knee = [pelvis[0] + geo * 0.43, pelvis[1] - 0.3 + kick, pelvis[2] + 0.16];
    const foot = [pelvis[0] + geo * 0.46, pelvis[1] - 0.71 + kick * 1.4, pelvis[2] + 0.02];
    return { hip, knee, foot };
  };
  const arm = (side) => {
    const geo = -side; // 오른팔 = -X
    const sh = [chest[0] + geo * 0.31, chest[1] + 0.06, chest[2] + 0.01];
    let swing, spread, bend;
    if (side > 0) {
      const a = o.armR;
      if (a && typeof a === 'object') { swing = a.swing; spread = a.spread; bend = a.bend; }
      else { swing = 0.82 + Math.sin(phase + 0.5) * 0.05 * walk; spread = 0.3; bend = 0.86; }
    } else {
      swing = 1.02 + Math.sin(phase) * 0.04 * walk; spread = 0.14; bend = 0.62; // 고삐를 쥔 앞팔
    }
    const ed = limbDir(swing, spread, geo);
    const elbow = [sh[0] + ed[0] * 0.33, sh[1] + ed[1] * 0.33, sh[2] + ed[2] * 0.33];
    const hd = limbDir(swing + bend, spread * 0.5, geo);
    const hand = [elbow[0] + hd[0] * 0.3, elbow[1] + hd[1] * 0.3, elbow[2] + hd[2] * 0.3];
    return { sh, elbow, hand };
  };
  const lL = leg(-1), lR = leg(1), aL = arm(-1), aR = arm(1);
  const L = {
    pelvis, chest, neck, head,
    shoulderL: aL.sh, elbowL: aL.elbow, handL: aL.hand,
    shoulderR: aR.sh, elbowR: aR.elbow, handR: aR.hand,
    hipL: lL.hip, kneeL: lL.knee, footL: lL.foot,
    hipR: lR.hip, kneeR: lR.knee, footR: lR.foot,
  };
  applyNodes(rd, L, x, y, z, yaw);
}

// ── 무릎 굽혀 치료하기 (의사·구급요원) ───────────────────────
// o = { x, y, z, yaw, time, work(0..1: 팔을 앞뒤로 움직이는 치료 동작) }
export function writeKneelPose(rd, o = {}) {
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, yaw = o.yaw || 0;
  const time = o.time || 0;
  const work = o.work !== undefined ? o.work : 0.5 + 0.5 * Math.sin(time * 7.5);
  const sway = Math.sin(time * 2.6) * 0.015;
  const pelvis = [sway, 0.5 + Math.sin(time * 2.2) * 0.012, -0.06];
  const chest = [sway * 0.5, pelvis[1] + 0.34, 0.16];
  const neck = [chest[0], chest[1] + 0.16, 0.25];
  const head = [neck[0], neck[1] + 0.16, 0.34];
  const leg = (side) => {
    const geo = -side;
    return {
      hip: [pelvis[0] + geo * 0.14, pelvis[1] - 0.05, pelvis[2]],
      knee: [geo * 0.17, 0.13, 0.33],
      foot: [geo * 0.17, 0.1, -0.32],
    };
  };
  const arm = (side) => {
    const geo = -side;
    const sh = [chest[0] + geo * 0.28, chest[1] + 0.03, chest[2] + 0.02];
    const sw = 0.95 + work * 0.42 + (side > 0 ? 0.06 : -0.04);
    const ed = limbDir(sw, 0.28, geo);
    const elbow = [sh[0] + ed[0] * 0.31, Math.max(0.17, sh[1] + ed[1] * 0.31), sh[2] + ed[2] * 0.31];
    const hd = limbDir(sw + 0.5, 0.2, geo);
    const hand = [elbow[0] + hd[0] * 0.27, Math.max(0.1, elbow[1] + hd[1] * 0.27), elbow[2] + hd[2] * 0.27];
    return { sh, elbow, hand };
  };
  const lL = leg(-1), lR = leg(1), aL = arm(-1), aR = arm(1);
  const L = {
    pelvis, chest, neck, head,
    shoulderL: aL.sh, elbowL: aL.elbow, handL: aL.hand,
    shoulderR: aR.sh, elbowR: aR.elbow, handR: aR.hand,
    hipL: lL.hip, kneeL: lL.knee, footL: lL.foot,
    hipR: lR.hip, kneeR: lR.knee, footR: lR.foot,
  };
  applyNodes(rd, L, x, y, z, yaw);
}

// ── 🦖 v9: 공룡 턱에 물려 공중에서 버둥거리는 모션 (먹히는 더미) ──────
// o = { x, y, z, yaw, time, flail(0..1: 팔다리 퍼덕임 강도), shrink(1→0.1: 입 안쪽으로 빨려 들어가며 작아짐), headUp }
export function writeFlailPose(rd, o = {}) {
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, yaw = o.yaw || 0;
  const t = o.time || 0;
  const k = o.shrink !== undefined ? Math.max(0.04, o.shrink) : 1;
  const fl = o.flail !== undefined ? o.flail : 1;
  // 턱에 물린 몸통: 허리를 축으로 좌우로 요란하게 흔들리며 매달린 자세
  const swing = Math.sin(t * 13) * 0.22 * fl, twist = Math.sin(t * 9.5 + 1.3) * 0.35 * fl;
  const kick = Math.sin(t * 19), kick2 = Math.sin(t * 19 + 2.4);
  const wob = Math.sin(t * 11.2 + 0.6);

  const pelvis = [swing * 0.22, 0.92 + Math.sin(t * 15) * 0.05 * fl, 0.0];
  const chest = [pelvis[0] + swing, pelvis[1] + 0.40, 0.05 + twist * 0.10];
  const neck = [chest[0] + swing * 0.35, chest[1] + 0.17, chest[2] + 0.04];
  const head = [neck[0] + swing * 0.25, neck[1] + 0.18 + (o.headUp || 0), neck[2] + 0.05];

  const leg = (side, s) => {
    const geo = -side;
    const hip = [pelvis[0] + geo * 0.145, pelvis[1] - 0.035, pelvis[2]];
    const thigh = 0.35 + s * 0.85 * fl;                 // 다리를 앞뒤로 차는 동작
    const knee = 0.55 + Math.max(0, -s) * 0.95 * fl;
    const d1 = limbDir(thigh, geo * (0.14 + 0.18 * fl), geo);
    const kneeP = [hip[0] + d1[0] * 0.41, hip[1] + d1[1] * 0.41, hip[2] + d1[2] * 0.41];
    const d2 = limbDir(thigh - knee * 0.9, geo * 0.08, geo);
    const footP = [kneeP[0] + d2[0] * 0.435, kneeP[1] + d2[1] * 0.435, kneeP[2] + d2[2] * 0.435];
    return { hip, knee: kneeP, foot: footP };
  };
  const arm = (side, s) => {
    const geo = -side;
    const sh = [chest[0] + geo * 0.31, chest[1] + 0.06, chest[2] + 0.01];
    const up = 1.15 + s * 0.85 * fl;                    // 양팔을 허우적 위아래로
    const spread = 0.55 + wob * 0.35 * fl * (side > 0 ? 1 : -1);
    const bend = 0.55 + Math.max(0, s) * 0.9 * fl;
    const d1 = limbDir(up, spread, geo);
    const elbow = [sh[0] + d1[0] * 0.33, sh[1] + d1[1] * 0.33, sh[2] + d1[2] * 0.33];
    const d2 = limbDir(up + bend, spread * 0.55, geo);
    const hand = [elbow[0] + d2[0] * 0.30, elbow[1] + d2[1] * 0.30, elbow[2] + d2[2] * 0.30];
    return { sh, elbow, hand };
  };
  const lL = leg(-1, kick), lR = leg(1, kick2), aL = arm(-1, kick2), aR = arm(1, kick);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const put = (name, p) => {
    const n = rd.node(name);
    // shrink: 몸통 중심 기준으로 전체를 줄여 입 안쪽으로 빨려 들어가는 느낌
    const px = p[0] * k, py = (p[1] - 1.0) * k + 1.0, pz = p[2] * k;
    n.x = x + px * c + pz * s;
    n.y = y + py;
    n.z = z - px * s + pz * c;
    n.px = n.x; n.py = n.y; n.pz = n.z;
  };
  put('pelvis', pelvis); put('chest', chest); put('neck', neck); put('head', head);
  put('shoulderL', aL.sh); put('elbowL', aL.elbow); put('handL', aL.hand);
  put('shoulderR', aR.sh); put('elbowR', aR.elbow); put('handR', aR.hand);
  put('hipL', lL.hip); put('kneeL', lL.knee); put('footL', lL.foot);
  put('hipR', lR.hip); put('kneeR', lR.knee); put('footR', lR.foot);
}

// ── 기어가기(양다리 골절/파손) ────────────────────────────────
export function writeCrawlPose(rd, o = {}) {
  const x = o.x || 0, y = o.y || 0, z = o.z || 0, yaw = o.yaw || 0;
  const phase = o.phase || 0;
  const look = o.look || 0;
  const armLBad = o.armL === 'limp' || o.armL === true;
  const armRBad = o.armR === 'limp' || o.armR === true;
  const sway = Math.sin(phase) * 0.025;

  const pelvis = [sway * 0.4, 0.245 + Math.sin(phase * 2) * 0.012, -0.55];
  const chest = [0, 0.42, -0.1];
  const neck = [0, 0.5, 0.08];
  const head = [Math.sin(look) * 0.04, 0.56, 0.22];

  const pullArm = (side, phi, bad) => {
    const geo = -side;
    const sh = [geo * 0.28, 0.45, 0.0];
    let swing, spread, bend;
    if (bad) { swing = 0.85; spread = 0.5; bend = 0.04; }
    else {
      const s = Math.sin(phi);
      swing = 0.86 + s * 0.34; spread = 0.24 + geo * 0.04; bend = 0.42 - Math.max(0, s) * 0.32;
    }
    const ed = limbDir(swing, spread, geo);
    const elbow = [sh[0] + ed[0] * 0.33, Math.max(0.13, sh[1] + ed[1] * 0.33), sh[2] + ed[2] * 0.33];
    const hd = limbDir(swing + bend, spread * 0.5, geo);
    const hand = [elbow[0] + hd[0] * 0.30, Math.max(0.09, elbow[1] + hd[1] * 0.30), elbow[2] + hd[2] * 0.30];
    return { sh, elbow, hand };
  };
  const aL = pullArm(-1, phase, armLBad);
  const aR = pullArm(1, phase + Math.PI, armRBad);

  const dragLeg = (side, phi) => {
    const geo = -side;
    const hip = [geo * 0.14, 0.165, -0.56];
    const thigh = -1.42 + Math.sin(phi) * 0.07;
    const knee = 0.15;
    const kd = limbDir(thigh, geo * 0.06, geo);
    const kneeP = [hip[0] + kd[0] * 0.41, Math.max(0.1, hip[1] + kd[1] * 0.41), hip[2] + kd[2] * 0.41];
    const fd = limbDir(thigh - knee, geo * 0.03, geo);
    const footP = [kneeP[0] + fd[0] * 0.435, Math.max(0.1, kneeP[1] + fd[1] * 0.435), kneeP[2] + fd[2] * 0.435];
    return { hip, knee: kneeP, foot: footP };
  };
  const lL = dragLeg(-1, phase);
  const lR = dragLeg(1, phase + Math.PI);

  const L = {
    pelvis, chest, neck, head,
    shoulderL: aL.sh, elbowL: aL.elbow, handL: aL.hand,
    shoulderR: aR.sh, elbowR: aR.elbow, handR: aR.hand,
    hipL: lL.hip, kneeL: lL.knee, footL: lL.foot,
    hipR: lR.hip, kneeR: lR.knee, footR: lR.foot,
  };
  applyNodes(rd, L, x, y, z, yaw);
}
