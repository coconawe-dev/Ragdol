// medieval.js — v16 ⚔️🏰 중세시대 마을: 기사 갑옷 파츠(투구·흉갑·타바드·견갑·정강이) · 기사 롱소드(SwordView) · 말(HorseView)
// three.js 의존. 갑옷/검/말 지오메트리·재질은 모듈 캐시로 공유하고, 각 더미 뷰(root)에 붙여 물리 노드를 따라 움직인다.
import * as THREE from '../vendor/three.module.js';
import { MEDIEVAL_ARMOR, HORSE_COLORS } from './config.js?v=16';

const Y_AXIS = new THREE.Vector3(0, 1, 0);

// ══════════════════════════════════════════════════════════════
// 1) 기사 갑옷 — DummyView 의 본체 메시(torso/headGroup/limbs/joints/hands)에 자식으로 부착
// ══════════════════════════════════════════════════════════════
const ARMOR_MATS = new Map();
function armorMats(idx) {
  const v = MEDIEVAL_ARMOR[((idx % MEDIEVAL_ARMOR.length) + MEDIEVAL_ARMOR.length) % MEDIEVAL_ARMOR.length];
  if (ARMOR_MATS.has(v.id)) return ARMOR_MATS.get(v.id);
  const mk = (color, metal, rough) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, envMapIntensity: 1.4 });
  const M = {
    variant: v,
    metal: mk(v.metal, 0.9, 0.3),
    dark: mk(v.dark, 0.85, 0.42),
    trim: mk(v.trim, 0.9, 0.28),
    cloth: new THREE.MeshStandardMaterial({ color: v.cloth, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide }),
    plume: new THREE.MeshStandardMaterial({ color: v.plume, roughness: 0.82, metalness: 0.02 }),
    leather: mk(v.leather, 0.05, 0.85),
  };
  ARMOR_MATS.set(v.id, M);
  return M;
}

let AG = null;
function armorGeo() {
  if (AG) return AG;
  // 흉갑: 더미 몸통 Lathe 프로파일보다 살짝 큰 껍데기 (torso 자식 → z 0.74 압축 상속)
  const prof = [[0.202, -0.115], [0.222, -0.05], [0.238, 0.02], [0.262, 0.10], [0.277, 0.17], [0.274, 0.235], [0.252, 0.285], [0.196, 0.322], [0.118, 0.344]];
  AG = {
    headDome: new THREE.SphereGeometry(0.268, 20, 14),
    headRim: new THREE.TorusGeometry(0.262, 0.022, 6, 26),
    visorBar: new THREE.BoxGeometry(0.3, 0.062, 0.07),
    eyeSlit: new THREE.BoxGeometry(0.23, 0.032, 0.03),
    verticalSlit: new THREE.BoxGeometry(0.036, 0.16, 0.03),
    crest: new THREE.BoxGeometry(0.05, 0.13, 0.42),
    plume: new THREE.ConeGeometry(0.078, 0.42, 8),
    cuirass: new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 24),
    tabard: new THREE.BoxGeometry(0.2, 0.44, 0.03),
    emblem: new THREE.BoxGeometry(0.105, 0.105, 0.02),
    belt: new THREE.TorusGeometry(0.205, 0.03, 6, 24),
    buckle: new THREE.BoxGeometry(0.09, 0.08, 0.035),
    faulds: new THREE.CylinderGeometry(0.2, 0.265, 0.18, 18, 1, true),
    pauldron: new THREE.SphereGeometry(0.145, 14, 10),
    pauldronRim: new THREE.TorusGeometry(0.142, 0.018, 6, 18),
    elbow: new THREE.SphereGeometry(0.105, 10, 8),
    bracer: new THREE.CylinderGeometry(0.086, 0.08, 0.18, 12),
    knee: new THREE.SphereGeometry(0.125, 10, 8),
    greave: new THREE.CylinderGeometry(0.098, 0.088, 0.27, 12),
    gauntlet: new THREE.SphereGeometry(0.1, 10, 8),
  };
  return AG;
}

// 갑옷 부위를 뷰에 부착 (idx < 0 이면 해제). 이미 같은 바리에이션이면 아무것도 하지 않는다.
export function setDummyArmor(view, idx) {
  const want = idx === undefined || idx === null ? -1 : idx | 0;
  if ((view._armorIdx ?? -1) === want) return;
  if (view._armorParts) { for (const p of view._armorParts) { if (p.parent) p.parent.remove(p); } }
  view._armorParts = null;
  view._armorIdx = want;
  if (want < 0 || !view.torso || !view.headGroup) return;
  const M = armorMats(want), G = armorGeo();
  const parts = [];
  const add = (parent, g, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    if (!parent) return null;
    const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    m.castShadow = false; m.receiveShadow = false; m.userData.armor = true;
    parent.add(m); parts.push(m); return m;
  };
  // ① 투구 — headGroup 로컬 좌표 (+Z 얼굴)
  const hg = view.headGroup;
  add(hg, G.headDome, M.metal, 0, 0.045, -0.006, 0, 0, 0, 1, 1.02, 1.06);
  add(hg, G.headRim, M.trim, 0, 0.045, -0.006, Math.PI / 2, 0, 0);
  add(hg, G.visorBar, M.dark, 0, 0.058, 0.236, 0.08, 0, 0, 1, 1, 1.3);
  add(hg, G.eyeSlit, M.cloth, 0, 0.06, 0.272, 0.08, 0, 0);
  add(hg, G.verticalSlit, M.dark, 0, -0.02, 0.262, 0.06, 0, 0, 1, 1, 1.2);
  add(hg, G.crest, M.trim, 0, 0.3, -0.02, -0.22, 0, 0);
  add(hg, G.plume, M.plume, 0, 0.43, -0.17, -0.78, 0, 0, 0.9, 1.0, 1.25);
  // ② 흉갑 · 타바드 · 허리띠 · 판금 치마 — torso 로컬 (z 0.74 상속)
  const tor = view.torso;
  add(tor, G.cuirass, M.metal, 0, 0, 0);
  add(tor, G.tabard, M.cloth, 0, 0.04, 0.2);
  add(tor, G.tabard, M.cloth, 0, 0.04, -0.2);
  add(tor, G.emblem, M.trim, 0, 0.13, 0.213, 0, 0, Math.PI / 4);
  add(tor, G.emblem, M.trim, 0, 0.13, -0.213, 0, 0, Math.PI / 4);
  add(tor, G.belt, M.leather, 0, -0.145, 0, Math.PI / 2, 0, 0);
  add(tor, G.buckle, M.trim, 0, -0.145, 0.208);
  add(tor, G.faulds, M.metal, 0, -0.235, 0, 0, 0, 0, 1, 1, 0.85);
  // ③ 어깨 견갑
  for (const k of ['shoulderL', 'shoulderR']) {
    add(view.joints[k], G.pauldron, M.metal, 0, 0.02, 0, 0, 0, 0, 1.12, 0.82, 1.02);
    add(view.joints[k], G.pauldronRim, M.trim, 0, -0.055, 0, Math.PI / 2, 0, 0, 1.05, 0.95, 1.0);
  }
  // ④ 팔꿈치 · 팔뚝 · 장갑
  for (const k of ['elbowL', 'elbowR']) add(view.joints[k], G.elbow, M.dark, 0, 0, 0);
  for (const k of ['armL_f', 'armR_f']) add(view.limbs[k], G.bracer, M.metal, 0, 0, 0);
  for (const k of ['handL', 'handR']) add(view.hands[k], G.gauntlet, M.dark, 0, 0, 0, 0, 0, 0, 0.96, 1.0, 1.0);
  // ⑤ 무릎 · 정강이
  for (const k of ['kneeL', 'kneeR']) add(view.joints[k], G.knee, M.metal, 0, 0.01, 0.02);
  for (const k of ['legL_f', 'legR_f']) add(view.limbs[k], G.greave, M.metal, 0, 0.0, 0);
  view._armorParts = parts;
}

export function armorPartCount(view) { return view._armorParts ? view._armorParts.length : 0; }

// ══════════════════════════════════════════════════════════════
// 2) 기사 롱소드 (SwordView) — 루트 −Z = 칼끝 방향, 손잡이가 원점 (HandTool 그립 규약과 동일)
// ══════════════════════════════════════════════════════════════
let SW = null;
function swordGeo() {
  if (SW) return SW;
  SW = {
    blade: new THREE.BoxGeometry(0.085, 0.026, 0.78),
    fuller: new THREE.BoxGeometry(0.02, 0.03, 0.6),
    tip: new THREE.ConeGeometry(0.06, 0.2, 4),
    guard: new THREE.BoxGeometry(0.32, 0.05, 0.052),
    guardTipL: new THREE.SphereGeometry(0.034, 8, 6),
    grip: new THREE.CylinderGeometry(0.024, 0.027, 0.2, 10),
    pommel: new THREE.SphereGeometry(0.044, 10, 8),
  };
  return SW;
}
const SWORD_MATS = {
  blade: new THREE.MeshStandardMaterial({ color: 0xd4dbe4, metalness: 0.92, roughness: 0.22, envMapIntensity: 1.45 }),
  trim: new THREE.MeshStandardMaterial({ color: 0xd9b04a, metalness: 0.88, roughness: 0.3, envMapIntensity: 1.3 }),
  grip: new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.85 }),
};

export class SwordView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.root.visible = false;
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    const P = swordGeo(), M = SWORD_MATS;
    const mk = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; this.pivot.add(m); return m; };
    mk(P.blade, M.blade, 0, 0, -0.5);
    mk(P.fuller, M.trim, 0, 0, -0.48);
    const tip = mk(P.tip, M.blade, 0, 0, -0.98, -Math.PI / 2, Math.PI / 4, 0); tip.scale.set(1, 1, 0.42);
    mk(P.guard, M.trim, 0, 0, -0.075);
    mk(P.guardTipL, M.trim, 0.158, 0, -0.075);
    mk(P.guardTipL, M.trim, -0.158, 0, -0.075);
    mk(P.grip, M.grip, 0, 0, 0.06, Math.PI / 2, 0, 0);
    mk(P.pommel, M.trim, 0, 0, 0.178);
    this.meta = { kind: 'knight_sword', parts: this.pivot.children.length, length: 1.28 };
    scene.add(this.root);
  }
  // o: { vis, x, y, z, facing, pitch, roll }
  update(dt, o) {
    this.root.visible = !!o.vis;
    if (!o.vis) return;
    void dt;
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.set(o.pitch || 0, (o.facing || 0) + Math.PI, o.roll || 0);
  }
  dispose() { this.scene.remove(this.root); }
}

// ══════════════════════════════════════════════════════════════
// 3) 말 (HorseView) — 절차적 3D 말: 몸통·목·머리·갈기·꼬리·다리 4개(무릎)·안장·고삐·등자·편자
// ══════════════════════════════════════════════════════════════
const HORSE_MATS = new Map();
function horseMats(idx) {
  const c = HORSE_COLORS[((idx % HORSE_COLORS.length) + HORSE_COLORS.length) % HORSE_COLORS.length];
  if (HORSE_MATS.has(c.id)) return HORSE_MATS.get(c.id);
  const M = {
    color: c,
    coat: new THREE.MeshStandardMaterial({ color: c.coat, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.55 }),
    coatDark: new THREE.MeshStandardMaterial({ color: new THREE.Color(c.coat).multiplyScalar(0.72), roughness: 0.76, metalness: 0.02 }),
    mane: new THREE.MeshStandardMaterial({ color: c.mane, roughness: 0.82, metalness: 0.02 }),
    hoof: new THREE.MeshStandardMaterial({ color: c.hoof, roughness: 0.5, metalness: 0.25 }),
    saddle: new THREE.MeshStandardMaterial({ color: c.saddle, roughness: 0.7, metalness: 0.03 }),
    cloth: new THREE.MeshStandardMaterial({ color: c.cloth, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.42, metalness: 0.85, envMapIntensity: 1.2 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.2, metalness: 0.1 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.82 }),
  };
  HORSE_MATS.set(c.id, M);
  return M;
}

let HG = null;
function horseGeo() {
  if (HG) return HG;
  HG = {
    barrel: new THREE.CapsuleGeometry(0.4, 1.0, 8, 18),
    chest: new THREE.SphereGeometry(0.43, 16, 12),
    rump: new THREE.SphereGeometry(0.44, 16, 12),
    neck: new THREE.CylinderGeometry(0.19, 0.3, 0.72, 14),
    skull: new THREE.SphereGeometry(0.24, 16, 12),
    muzzle: new THREE.SphereGeometry(0.17, 12, 10),
    ear: new THREE.ConeGeometry(0.06, 0.18, 7),
    eye: new THREE.SphereGeometry(0.038, 8, 6),
    nostril: new THREE.SphereGeometry(0.024, 6, 6),
    maneSeg: new THREE.BoxGeometry(0.07, 0.16, 0.2),
    tail: new THREE.CylinderGeometry(0.085, 0.025, 0.86, 10),
    tailTuft: new THREE.SphereGeometry(0.085, 8, 8),
    legUpper: new THREE.CylinderGeometry(0.115, 0.085, 0.46, 12),
    legLower: new THREE.CylinderGeometry(0.075, 0.06, 0.44, 10),
    hoof: new THREE.CylinderGeometry(0.088, 0.095, 0.11, 12),
    shoe: new THREE.TorusGeometry(0.088, 0.024, 6, 14),
    knee: new THREE.SphereGeometry(0.09, 10, 8),
    saddle: new THREE.BoxGeometry(0.62, 0.14, 0.74),
    saddleCloth: new THREE.BoxGeometry(0.8, 0.06, 0.92),
    cantle: new THREE.BoxGeometry(0.5, 0.22, 0.09),
    pommel: new THREE.BoxGeometry(0.3, 0.19, 0.08),
    strap: new THREE.BoxGeometry(0.05, 0.5, 0.03),
    stirrup: new THREE.TorusGeometry(0.085, 0.022, 6, 14),
  };
  return HG;
}

function lineMesh(a, b, r, mat) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1e-3;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(Y_AXIS, new THREE.Vector3(dx / len, dy / len, dz / len));
  return m;
}

export class HorseView {
  constructor(scene, colorIdx = 0) {
    this.scene = scene;
    const M = horseMats(colorIdx), G = horseGeo();
    this.mats = M;
    this.colorIdx = ((colorIdx % HORSE_COLORS.length) + HORSE_COLORS.length) % HORSE_COLORS.length;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.time = 0; this.fallT = 0;
    const mk = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    // 몸통 (앞 +Z)
    mk(this.body, G.barrel, M.coat, 0, 1.14, 0, Math.PI / 2, 0, 0);
    mk(this.body, G.chest, M.coat, 0, 1.12, 0.56, 0, 0, 0, 1, 1.04, 0.95);
    mk(this.body, G.rump, M.coat, 0, 1.17, -0.58, 0, 0, 0, 1, 1.04, 1.0);
    // 목 + 갈기 + 머리 (neck pivot: this.front)
    this.front = new THREE.Group(); this.front.position.set(0, 1.36, 0.62);
    this.body.add(this.front);
    const neck = new THREE.Mesh(G.neck, M.coat); neck.position.set(0, 0.32, 0.18); neck.rotation.set(0.52, 0, 0); neck.castShadow = true; this.front.add(neck);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      mk(this.front, G.maneSeg, M.mane, 0, 0.12 + t * 0.6, 0.02 + t * 0.4, 0.52, 0, 0, 1, 1.15, 1.15);
    }
    this.head = new THREE.Group(); this.head.position.set(0, 0.64, 0.42); this.head.rotation.x = 1.16;
    this.front.add(this.head);
    mk(this.head, G.skull, M.coat, 0, 0.02, 0.1, 0, 0, 0, 0.82, 0.95, 1.05);
    mk(this.head, G.muzzle, M.coatDark, 0, -0.02, 0.38, 0, 0, 0, 0.88, 0.9, 1.35);
    for (const sx of [-1, 1]) {
      mk(this.head, G.ear, M.coat, sx * 0.105, 0.24, -0.03, 0.15, 0, sx * -0.18);
      mk(this.head, G.eye, M.eye, sx * 0.172, 0.06, 0.12);
      mk(this.head, G.nostril, M.eye, sx * 0.06, -0.05, 0.55);
    }
    // 굴레끈 (머리)
    const bridle = mk(this.head, new THREE.TorusGeometry(0.185, 0.02, 6, 16), M.leather, 0, -0.02, 0.36, 0, 0, 0, 0.82, 1, 1);
    bridle.rotation.x = Math.PI / 2 - 0.15;
    // 꼬리
    this.tail = new THREE.Group(); this.tail.position.set(0, 1.36, -0.95); this.tail.rotation.x = 0.5; this.body.add(this.tail);
    mk(this.tail, G.tail, M.mane, 0, -0.4, 0, 0, 0, 0);
    mk(this.tail, G.tailTuft, M.mane, 0, -0.86, 0, 0, 0, 0, 0.9, 1.3, 0.9);
    // 다리 4개 (앞 왼/오른, 뒤 왼/오른) — root 에 두어 몸통이 흔들려도 발이 바닥에 닿는다
    this.legs = [];
    const legDefs = [[-0.25, 1.02, 0.56, 'FL'], [0.25, 1.02, 0.56, 'FR'], [-0.27, 1.06, -0.6, 'HL'], [0.27, 1.06, -0.6, 'HR']];
    for (const [lx, ly, lz, tag] of legDefs) {
      const pivot = new THREE.Group(); pivot.position.set(lx, ly, lz); this.root.add(pivot);
      mk(pivot, G.legUpper, M.coat, 0, -0.23, 0);
      const knee = new THREE.Group(); knee.position.set(0, -0.46, 0); pivot.add(knee);
      mk(knee, G.knee, M.coatDark, 0, 0, 0);
      mk(knee, G.legLower, M.coatDark, 0, -0.22, 0);
      mk(knee, G.hoof, M.hoof, 0, -0.46, 0.01);
      mk(knee, G.shoe, M.iron, 0, -0.51, 0.01, Math.PI / 2, 0, 0);
      this.legs.push({ pivot, knee, tag });
    }
    // 안장 · 안장 천 · 앞뒤 가죽 · 등자
    mk(this.body, G.saddleCloth, M.cloth, 0, 1.5, -0.02);
    mk(this.body, G.saddle, M.saddle, 0, 1.56, -0.02);
    mk(this.body, G.cantle, M.saddle, 0, 1.66, -0.38, -0.25, 0, 0);
    mk(this.body, G.pommel, M.saddle, 0, 1.64, 0.33, 0.25, 0, 0);
    for (const sx of [-1, 1]) {
      mk(this.body, G.strap, M.leather, sx * 0.47, 1.24, -0.02);
      const stir = mk(this.body, G.stirrup, M.iron, sx * 0.48, 0.97, -0.02, 0, Math.PI / 2, 0);
      stir.scale.set(1, 1.2, 1);
    }
    // 고삐 (재갈 → 안장 앞 고리)
    this.reins = [];
    for (const sx of [-1, 1]) {
      const rn = lineMesh([sx * 0.16, 1.66 + 0.36, 0.78 + 0.42], [sx * 0.18, 1.66, 0.34], 0.016, M.leather);
      this.body.add(rn); this.reins.push(rn);
    }
    this.meta = { kind: 'horse', color: M.color.id, colorName: M.color.name, legs: this.legs.length, hasSaddle: true, hasReins: true, hasTail: true, hasMane: true, hasShoes: true, saddleY: 1.7 };
    scene.add(this.root);
  }

  // o: { vis, x, z, yaw, phase, move(0..1), run(0..1), dead }
  update(dt, o) {
    this.root.visible = !!o.vis;
    if (!o.vis) return;
    this.time += dt;
    this.root.position.set(o.x, 0, o.z);
    this.root.rotation.y = o.yaw || 0;
    if (o.dead) {
      // 낙마: 말이 옆으로 쓰러진다 (다리는 굳어 뻗침)
      this.fallT = Math.min(1, this.fallT + dt * 2.6);
      const e = 1 - Math.pow(1 - this.fallT, 2);
      this.root.rotation.z = e * 1.42;
      this.root.position.y = e * 0.5;
      for (let i = 0; i < this.legs.length; i++) { const lg = this.legs[i]; lg.pivot.rotation.x = (i < 2 ? -0.5 : 0.4) * e; lg.knee.rotation.x = 0.35 * e; }
      this.body.position.y = 0; this.body.rotation.x = 0;
      this.front.rotation.x = 0.28 * e;
      return;
    }
    this.fallT = 0; this.root.rotation.z = 0; this.root.position.y = 0;
    const mv = o.move || 0, run = o.run || 0, ph = o.phase || 0;
    const moving = mv > 0.05;
    const amp = moving ? 0.3 + run * 0.6 : 0;
    const offs = [0, 0.42, Math.PI, Math.PI + 0.42];
    for (let i = 0; i < 4; i++) {
      const lg = this.legs[i], p = ph + offs[i];
      lg.pivot.rotation.x = moving ? -Math.sin(p) * amp : 0;
      lg.knee.rotation.x = moving ? Math.max(0, Math.sin(p + 1.25)) * (0.22 + run * 1.0) : 0;
    }
    const bob = moving ? Math.abs(Math.sin(ph)) * 0.07 * (0.4 + run * 0.6) : Math.sin(this.time * 1.5) * 0.012;
    this.body.position.y = bob - (moving ? run * 0.03 : 0);
    this.body.rotation.x = moving ? Math.sin(ph + 0.4) * (0.03 + run * 0.07) : 0;
    this.front.rotation.x = (moving ? Math.sin(ph + 1.1) * 0.13 * (0.5 + run) : 0) + Math.sin(this.time * 1.6) * 0.03;
    this.tail.rotation.x = 0.5 + (moving ? Math.sin(ph + 0.2) * 0.28 * (0.4 + run) : Math.sin(this.time * 1.8) * 0.08);
    this.tail.rotation.z = Math.sin(this.time * 2.4) * 0.16;
  }

  dispose() { this.scene.remove(this.root); }
}
