// models.js — 3D 휴먼 모델(스킨·히어로·표정·재질 틴트) + 손에 든 무기 모델(3인칭) + 1인칭 뷰모델
import * as THREE from '../vendor/three.module.js';
import { SKINS, SKIN_LOOKS } from './config.js?v=5';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _q1 = new THREE.Quaternion();

function stdMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: o.roughness ?? 0.42, metalness: o.metalness ?? 0.08,
    emissive: new THREE.Color(o.emissive ?? 0x000000), emissiveIntensity: o.emissiveIntensity ?? 1,
  });
}

// ── 외형별 재질 ──────────────────────────────────────────────
function makeLookMats(skin) {
  const id = skin.id;
  const metal = id === 'gold' ? 0.85 : id === 'robot' ? 0.62 : id === 'wood' ? 0.0 : 0.06;
  const rough = id === 'gold' ? 0.2 : id === 'robot' ? 0.34 : id === 'wood' ? 0.82 : 0.42;
  const em = id === 'gold' ? 0x4a3200 : 0x000000;
  const mats = {
    body: stdMat(skin.body, { metalness: metal, roughness: rough, emissive: em, emissiveIntensity: id === 'gold' ? 0.55 : 1 }),
    joint: stdMat(skin.joint, { metalness: id === 'robot' ? 0.7 : 0.15, roughness: id === 'wood' ? 0.8 : 0.45 }),
    pad: stdMat(skin.pad, { metalness: id === 'gold' ? 0.8 : 0.1, roughness: id === 'robot' ? 0.3 : 0.5, emissive: id === 'robot' ? 0x0a6b78 : 0x000000, emissiveIntensity: id === 'robot' ? 0.7 : 1 }),
    accent: stdMat(skin.accent, { metalness: 0.1, roughness: 0.4, emissive: id === 'robot' ? 0x0a6b78 : 0x000000, emissiveIntensity: id === 'robot' ? 0.9 : 1 }),
    dark: stdMat(0x1f2430, { roughness: 0.5, metalness: 0.2 }),
    white: stdMat(0xffffff, { roughness: 0.3 }),
    red: stdMat(0xff4d4d, { roughness: 0.4, emissive: 0x550000 }),
    crown: new THREE.MeshStandardMaterial({ color: 0xffe066, metalness: 0.9, roughness: 0.15, emissive: 0x664400, emissiveIntensity: 0.7, side: THREE.DoubleSide }),
    cyanBasic: new THREE.MeshBasicMaterial({ color: 0x67f0ff }),
    visorBasic: new THREE.MeshBasicMaterial({ color: 0x06222b }),
  };
  for (const m of Object.values(mats)) {
    if (m.color) m.userData.baseColor = m.color.clone();
    if (m.emissive) m.userData.baseEmissive = m.emissive.clone();
    m.userData.baseRough = m.roughness ?? 0;
    m.userData.baseMetal = m.metalness ?? 0;
    m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
  }
  return mats;
}

// ── 더미 3D 템플릿(스킨별 1회 생성 → 인스턴스는 지오메트리 공유 + 재질만 복제) ──
const TEMPLATES = new Map();

function dummyTemplate(skinId) {
  const look = SKIN_LOOKS[skinId] || SKINS.crash;
  if (TEMPLATES.has(look.id)) return TEMPLATES.get(look.id);
  const mats = makeLookMats(look);
  const id = look.id;
  const root = new THREE.Group();
  const mk = (geo, matKey, ref) => {
    const m = new THREE.Mesh(geo, mats[matKey]);
    m.userData.matKey = matKey;
    if (ref) m.userData.ref = ref;
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const ref = (obj, name) => { obj.userData.ref = name; return obj; };
  const R = id === 'robot' ? 1.07 : 1.0;
  const HR = 0.232 * R; // 머리 구체 반지름 (로봇은 박스 머리)

  // ── 몸통: 매끈한 Lathe 프로파일 (허리 → 가슴 → 어깨 라운딩) ──
  // y: 골반(0.965)→가슴(1.355) 중점 기준 −0.25(골반 안쪽) ~ +0.343(목 밑)
  const torsoProfile = [
    [0.0, -0.25], [0.085, -0.245], [0.15, -0.215], [0.183, -0.155], [0.194, -0.07],
    [0.208, 0.02], [0.232, 0.105], [0.25, 0.19], [0.248, 0.25], [0.228, 0.292],
    [0.17, 0.322], [0.095, 0.338], [0.0, 0.343],
  ];
  const torso = mk(new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r * R, y * R)), 28), 'body', 'torso');
  torso.scale.set(1, 1, 0.74);
  root.add(torso);
  // 장식은 몸통의 z 압축(0.74)을 상쇄하는 그룹에 붙여 등방 좌표로 배치
  const deco = new THREE.Group();
  deco.scale.set(1, 1, 1 / 0.74);
  torso.add(deco);
  // 몸통 앞면 깊이(z) — 프로파일 반지름 × 0.74 × R
  const torsoZ = (y) => {
    const pts = torsoProfile;
    let r = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1];
      if (y >= y0 && y <= y1) { r = r0 + (r1 - r0) * ((y - y0) / (y1 - y0)); break; }
    }
    return r * 0.74 * R;
  };
  if (id === 'crash') {
    // 깔끔한 크래시 테스트 타깃 마크 (가슴 중앙)
    const ring = mk(new THREE.CylinderGeometry(0.086 * R, 0.086 * R, 0.016, 24), 'white'); ring.castShadow = false;
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.08, torsoZ(0.08) + 0.002); deco.add(ring);
    const dot = mk(new THREE.CylinderGeometry(0.042 * R, 0.042 * R, 0.02, 20), 'red'); dot.castShadow = false;
    dot.rotation.x = Math.PI / 2; dot.position.set(0, 0.08, torsoZ(0.08) + 0.006); deco.add(dot);
  } else if (id === 'hero') {
    // 파란 후드티: 목 둘레 후드 + 가슴 배지
    const collar = mk(new THREE.TorusGeometry(0.108 * R, 0.026 * R, 8, 22), 'pad'); collar.castShadow = false;
    collar.rotation.x = Math.PI / 2; collar.position.y = 0.335; deco.add(collar);
    const badge = mk(new THREE.CylinderGeometry(0.062 * R, 0.062 * R, 0.014, 22), 'white'); badge.castShadow = false;
    badge.rotation.x = Math.PI / 2; badge.position.set(0, 0.08, torsoZ(0.08) + 0.001); deco.add(badge);
    const badgeIn = mk(new THREE.CylinderGeometry(0.034 * R, 0.034 * R, 0.018, 18), 'pad'); badgeIn.castShadow = false;
    badgeIn.rotation.x = Math.PI / 2; badgeIn.position.set(0, 0.08, torsoZ(0.08) + 0.004); deco.add(badgeIn);
  } else if (id === 'wood') {
    // 밧줄 두 줄 + 매듭
    const rope = mk(new THREE.TorusGeometry(0.19 * R, 0.024 * R, 6, 24), 'joint'); rope.castShadow = false;
    rope.rotation.x = Math.PI / 2; rope.scale.set(1, 0.74, 1); rope.position.y = -0.12; deco.add(rope);
    const rope2 = mk(new THREE.TorusGeometry(0.216 * R, 0.02 * R, 6, 24), 'joint'); rope2.castShadow = false;
    rope2.rotation.x = Math.PI / 2; rope2.scale.set(1, 0.74, 1); rope2.position.y = 0.06; deco.add(rope2);
    const knot = mk(new THREE.SphereGeometry(0.048 * R, 12, 10), 'pad'); knot.castShadow = false;
    knot.position.set(0, -0.12, torsoZ(-0.12) + 0.012); knot.scale.set(1.1, 0.9, 0.62); deco.add(knot);
  } else if (id === 'gold') {
    const gem = mk(new THREE.OctahedronGeometry(0.075 * R, 0), 'accent'); gem.castShadow = false;
    gem.position.set(0, 0.08, torsoZ(0.08) + 0.016); gem.scale.set(1, 1.2, 0.42); deco.add(gem);
  } else if (id === 'robot') {
    const coreRing = mk(new THREE.TorusGeometry(0.085 * R, 0.02 * R, 8, 24), 'accent'); coreRing.castShadow = false;
    coreRing.position.set(0, 0.05, torsoZ(0.05) + 0.006); deco.add(coreRing);
    const core = mk(new THREE.SphereGeometry(0.055 * R, 14, 12), 'cyanBasic', 'coreMesh'); core.castShadow = false;
    core.position.set(0, 0.05, torsoZ(0.05) + 0.01); core.scale.set(1, 1, 0.5); deco.add(core);
  }

  // 골반(반바지 톤) · 목
  const pelvis = mk(new THREE.SphereGeometry(0.172 * R, 22, 14), 'pad', 'pelvis');
  pelvis.scale.set(1.08, 0.74, 0.86);
  root.add(pelvis);
  const neck = mk(new THREE.CapsuleGeometry(0.064 * R, 0.1 * R, 5, 14), 'joint', 'neck');
  root.add(neck);

  // ── 머리 ──
  const head = ref(new THREE.Group(), 'headGroup');
  root.add(head);
  const headGeo = id === 'robot' ? new THREE.BoxGeometry(0.36, 0.34, 0.34) : new THREE.SphereGeometry(HR, 28, 20);
  const headMesh = mk(headGeo, 'body', 'headMesh');
  head.add(headMesh);
  if (id === 'crash') {
    // 머리 표면에 딱 맞는 깔끔한 헤드밴드 (눈 위 이마 쪽)
    const bandR = Math.sqrt(Math.max(0.01, HR * HR - 0.155 * 0.155));
    const band = mk(new THREE.TorusGeometry(bandR, 0.016, 8, 32), 'joint'); band.castShadow = false;
    band.rotation.x = Math.PI / 2; band.position.y = 0.155; head.add(band);
  } else if (id === 'hero') {
    // 야구 모자
    const cap = mk(new THREE.CylinderGeometry(0.2 * R, 0.242 * R, 0.13, 22), 'pad'); cap.castShadow = false;
    cap.position.y = 0.132; head.add(cap);
    const brim = mk(new THREE.BoxGeometry(0.31, 0.026, 0.2), 'pad'); brim.castShadow = false;
    brim.position.set(0, 0.08, 0.2); brim.rotation.x = 0.12; head.add(brim);
    const logo = mk(new THREE.SphereGeometry(0.04, 12, 10), 'white'); logo.castShadow = false;
    logo.scale.set(1, 1, 0.32); logo.position.set(0, 0.135, 0.192); head.add(logo);
  } else if (id === 'wood') {
    const cap = mk(new THREE.CylinderGeometry(0.105, 0.15, 0.085, 16), 'joint'); cap.castShadow = false;
    cap.position.y = 0.19; head.add(cap);
  } else if (id === 'gold') {
    const crown = mk(new THREE.CylinderGeometry(0.165, 0.14, 0.11, 20, 1, true), 'crown'); crown.castShadow = false;
    crown.position.y = 0.21; head.add(crown);
    for (let i = 0; i < 5; i++) {
      const spike = mk(new THREE.ConeGeometry(0.026, 0.075, 6), 'accent'); spike.castShadow = false;
      const a = (i / 5) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 0.152, 0.292, Math.sin(a) * 0.152); head.add(spike);
    }
  } else if (id === 'robot') {
    const ant = mk(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), 'joint'); ant.castShadow = false;
    ant.position.set(0.08, 0.27, 0); head.add(ant);
    const bulb = mk(new THREE.SphereGeometry(0.038, 10, 10), 'cyanBasic', 'bulb'); bulb.castShadow = false;
    bulb.position.set(0.08, 0.38, 0); head.add(bulb);
    const visor = mk(new THREE.BoxGeometry(0.27, 0.085, 0.03), 'visorBasic'); visor.castShadow = false;
    visor.position.set(0, 0.045, 0.172); head.add(visor);
    for (const sx of [-1, 1]) {
      const eye = mk(new THREE.SphereGeometry(0.028, 8, 8), 'cyanBasic'); eye.castShadow = false;
      eye.position.set(sx * 0.062, 0.045, 0.186); head.add(eye);
    }
    for (const sx of [-1, 1]) {
      const ear = mk(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10), 'pad'); ear.castShadow = false;
      ear.rotation.z = Math.PI / 2; ear.position.set(sx * 0.19, 0.02, 0); head.add(ear);
    }
  }

  // 표정 (머리 로컬 좌표, +Z 정면) — 얼굴 표면에 납작하게 붙도록 z 를 구면에서 계산
  const fmtZ = (dx, dy) => (id === 'robot' ? 0.176 : Math.sqrt(Math.max(0.0001, HR * HR - dx * dx - dy * dy)));
  const faces = {
    normal: ref(new THREE.Group(), 'face_normal'),
    dizzy: ref(new THREE.Group(), 'face_dizzy'),
    ko: ref(new THREE.Group(), 'face_ko'),
  };
  for (const k of Object.keys(faces)) head.add(faces[k]);
  const fm = (geo, matKey) => { const m = mk(geo, matKey); m.castShadow = false; m.receiveShadow = false; return m; };
  for (const sx of [-1, 1]) {
    const ex = sx * 0.084, ey = 0.058;
    const zs = fmtZ(ex, ey);
    const w = fm(new THREE.SphereGeometry(0.056, 14, 12), 'white');
    w.scale.set(0.92, 1.12, 0.24); w.position.set(ex, ey, zs - 0.011); faces.normal.add(w);
    const p = fm(new THREE.SphereGeometry(0.03, 12, 10), 'dark');
    p.scale.set(1, 1.15, 0.3); p.position.set(ex, ey - 0.006, fmtZ(ex, ey - 0.006) + 0.0015); faces.normal.add(p);
  }
  const smile = fm(new THREE.TorusGeometry(0.055, 0.013, 6, 16, Math.PI), 'dark');
  smile.rotation.z = Math.PI; smile.position.set(0, -0.048, fmtZ(0, -0.048) - 0.012); faces.normal.add(smile);
  for (const sx of [-1, 1]) {
    const ex = sx * 0.084, ey = 0.058;
    for (const s of [-1, 1]) {
      const bar = fm(new THREE.BoxGeometry(0.072, 0.02, 0.018), 'dark');
      bar.position.set(ex + s * 0.02, ey + s * 0.032, fmtZ(ex, ey) + 0.006);
      bar.rotation.z = s * 0.72;
      faces.dizzy.add(bar);
    }
  }
  const oMouth = fm(new THREE.SphereGeometry(0.038, 12, 10), 'dark');
  oMouth.scale.set(1, 1.25, 0.28); oMouth.position.set(0, -0.078, fmtZ(0, -0.078) - 0.012); faces.dizzy.add(oMouth);
  for (const sx of [-1, 1]) {
    for (const r of [0.785, -0.785]) {
      const bar = fm(new THREE.BoxGeometry(0.1, 0.021, 0.02), 'dark');
      bar.position.set(sx * 0.084, 0.058, fmtZ(sx * 0.084, 0.058) + 0.007);
      bar.rotation.z = r;
      faces.ko.add(bar);
    }
  }
  const bigMouth = fm(new THREE.SphereGeometry(0.058, 14, 10), 'dark');
  bigMouth.scale.set(1.05, 1.3, 0.3); bigMouth.position.set(0, -0.086, fmtZ(0, -0.086) - 0.016); faces.ko.add(bigMouth);
  if (id === 'robot') { faces.normal.visible = false; faces.dizzy.visible = false; faces.ko.visible = false; }

  // ── 팔다리: 라운드 캡슐이 노드(관절) 중심에 정확히 맞도록 길이 보정 ──
  // [key, 상단 캡슐 반지름, 중간 원통 길이] — 노드 간 거리: 팔꿈치 0.33/손 0.30 · 무릎 0.41/발 0.435
  const limbDefs = [
    ['armL_u', 0.076, 0.19], ['armL_f', 0.068, 0.164],
    ['armR_u', 0.076, 0.19], ['armR_f', 0.068, 0.164],
    ['legL_u', 0.096, 0.22], ['legL_f', 0.082, 0.272],
    ['legR_u', 0.096, 0.22], ['legR_f', 0.082, 0.272],
  ];
  for (const [key, rad, mid] of limbDefs) {
    const mesh = mk(new THREE.CapsuleGeometry(rad * R, mid * R, 6, 16), 'body', 'limb_' + key);
    root.add(mesh);
  }
  // 심플한 조인트 포인트 — 부위 끝과 같은 굵기로 깔끔하게 이어지는 볼 조인트
  const jointDefs = [
    ['shoulderL', 0.09, 'pad'], ['shoulderR', 0.09, 'pad'],
    ['elbowL', 0.078, 'joint'], ['elbowR', 0.078, 'joint'],
    ['hipL', 0.098, 'pad'], ['hipR', 0.098, 'pad'],
    ['kneeL', 0.1, 'pad'], ['kneeR', 0.1, 'pad'],
  ];
  for (const [name, r, mkKey] of jointDefs) {
    const m = mk(new THREE.SphereGeometry(r * R, 8, 6), mkKey, 'joint_' + name); // 작은 조인트 볼은 저분할 (28마리 대량 스폰 시 삼각형 수 절약)
    m.castShadow = false;
    root.add(m);
  }
  for (const name of ['handL', 'handR']) {
    const m = mk(new THREE.SphereGeometry(0.088 * R, 10, 8), 'pad', 'hand_' + name);
    m.scale.set(0.94, 1.02, 1.0);
    root.add(m);
  }
  // 신발: 발 노드에 부드러운 라운드 슈 (지오메트리를 발 앞쪽으로 오프셋)
  const footGeo = new THREE.SphereGeometry(0.09 * R, 10, 8);
  footGeo.scale(1.05, 0.68, 1.62); footGeo.translate(0, -0.02, 0.06);
  for (const name of ['footL', 'footR']) {
    const m = mk(footGeo, 'pad', 'foot_' + name);
    root.add(m);
  }
  if (id === 'robot') {
    for (const sx of [-1, 1]) {
      const pad = mk(new THREE.BoxGeometry(0.15, 0.085, 0.17), 'pad'); pad.castShadow = false;
      pad.position.set(sx * 0.03, 0.048, 0);
      root.children.find((c) => c.userData.ref === (sx < 0 ? 'joint_shoulderL' : 'joint_shoulderR')).add(pad);
    }
  }

  const tpl = { root, look };
  TEMPLATES.set(look.id, tpl);
  return tpl;
}

// ── 휴먼 3D 뷰 (더미 + 플레이어 공용) ────────────────────────
export class DummyView {
  constructor(scene, skinId) {
    this.scene = scene;
    const tpl = dummyTemplate(skinId);
    this.skin = tpl.look;
    this.root = tpl.root.clone(true);
    this.mats = makeLookMats(tpl.look);
    const refs = {};
    this.root.traverse((o) => {
      if (o.userData && o.userData.ref) refs[o.userData.ref] = o;
      if (o.isMesh && o.userData.matKey && this.mats[o.userData.matKey]) o.material = this.mats[o.userData.matKey];
    });
    this.refs = refs;
    this.torso = refs.torso; this.pelvis = refs.pelvis; this.neck = refs.neck; this.headGroup = refs.headGroup;
    this.coreMesh = refs.coreMesh || null;
    this.limbs = {};
    for (const k of ['armL_u', 'armL_f', 'armR_u', 'armR_f', 'legL_u', 'legL_f', 'legR_u', 'legR_f']) this.limbs[k] = refs['limb_' + k];
    this.joints = {};
    for (const n of ['shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'hipL', 'hipR', 'kneeL', 'kneeR']) this.joints[n] = refs['joint_' + n];
    this.hands = { handL: refs.hand_handL, handR: refs.hand_handR };
    this.feet = { footL: refs.foot_footL, footR: refs.foot_footR };
    this.faces = { normal: refs.face_normal, dizzy: refs.face_dizzy, ko: refs.face_ko };
    this.robotFace = tpl.look.id === 'robot';
    this.face = null;
    this._tintKey = '';
    this.setFace('normal');
    this.root.visible = true;
    scene.add(this.root);
  }

  setFace(state) {
    if (state === this.face) return;
    this.face = state;
    if (this.robotFace) return;
    for (const k of Object.keys(this.faces)) this.faces[k].visible = (k === state);
  }

  // 재질 틴트: { flash, freeze(0..1), frozen(bool), burn(0..1) }
  applyTint(s) {
    const flash = Math.min(1, s.flash || 0);
    const freeze = Math.min(1, s.freeze || 0);
    const frozen = !!s.frozen;
    const burn = Math.min(1, s.burn || 0);
    const fq = Math.round(freeze * 8) / 8, bq = Math.round(burn * 5) / 5;
    const key = `${flash > 0.02 ? Math.round(flash * 6) : 0}|${fq}|${frozen ? 1 : 0}|${bq}`;
    if (key === this._tintKey) return;
    this._tintKey = key;
    for (const m of Object.values(this.mats)) {
      if (!m.isMeshStandardMaterial) continue;
      const bc = m.userData.baseColor, be = m.userData.baseEmissive;
      if (frozen) {
        m.color.setHex(0xa9e6ff); m.roughness = 0.12; m.metalness = 0.05;
        m.emissive.setHex(0x2f86c4); m.emissiveIntensity = 0.5 + flash * 0.8;
      } else {
        m.color.copy(bc).lerp(new THREE.Color(0x9bdcff), freeze * 0.75);
        if (burn > 0) m.color.lerp(new THREE.Color(0x2c221d), burn * 0.8);
        m.roughness = m.userData.baseRough + freeze * 0.3 - Math.min(0.25, flash * 0.3);
        m.metalness = m.userData.baseMetal;
        m.emissive.copy(be);
        if (burn > 0.05) m.emissive.lerp(new THREE.Color(0xff5a10), burn * 0.35 * (0.6 + 0.4 * Math.sin(performance.now() * 0.02)));
        if (flash > 0.02) { m.emissive.lerp(new THREE.Color(0xffe9c4), flash * 0.38); m.emissiveIntensity = 1 + flash * 1.0; }
        else m.emissiveIntensity = m.userData.baseEmissiveIntensity ?? (this.skin.id === 'gold' ? 0.55 : 1);
      }
    }
    if (this.robotFace && this.coreMesh) {
      this.coreMesh.material.color.setHex(frozen ? 0xa9e6ff : 0x67f0ff);
    }
  }

  // 물리 노드(또는 포즈 리그) → 3D 파츠 동기화
  sync(rd) {
    const N = (name) => rd.node(name);
    const pelvis = N('pelvis'), chest = N('chest'), neck = N('neck'), head = N('head');
    const sL = N('shoulderL'), sR = N('shoulderR');
    _v1.set(chest.x - pelvis.x, chest.y - pelvis.y, chest.z - pelvis.z);
    if (_v1.lengthSq() < 1e-8) _v1.set(0, 1, 0); _v1.normalize(); // up
    _v2.set(sL.x - sR.x, sL.y - sR.y, sL.z - sR.z);
    if (_v2.lengthSq() < 1e-8) _v2.set(1, 0, 0); _v2.normalize(); // X축 = 캐릭터 왼쪽
    _v3.crossVectors(_v2, _v1);
    if (_v3.lengthSq() < 1e-8) _v3.set(0, 0, 1); _v3.normalize(); // forward = X × Y = +Z
    _v2.crossVectors(_v1, _v3).normalize(); // X = Y × Z
    _m1.makeBasis(_v2, _v1, _v3);
    _q1.setFromRotationMatrix(_m1);
    const baseQ = _q1;

    this.torso.position.set((pelvis.x + chest.x) / 2, (pelvis.y + chest.y) / 2, (pelvis.z + chest.z) / 2);
    this.torso.quaternion.copy(baseQ);
    this.pelvis.position.set(pelvis.x, pelvis.y, pelvis.z);
    this.pelvis.quaternion.copy(baseQ);
    this.neck.position.set(neck.x, neck.y, neck.z);
    this.neck.quaternion.copy(baseQ);
    this.headGroup.position.set(head.x, head.y, head.z);
    this.headGroup.quaternion.copy(baseQ);

    const seg = (obj, a, b) => {
      obj.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      _v1.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const l = _v1.length() || 1e-4;
      _v1.multiplyScalar(1 / l);
      obj.quaternion.setFromUnitVectors(Y_AXIS, _v1);
    };
    const L = this.limbs;
    seg(L.armL_u, N('shoulderL'), N('elbowL'));
    seg(L.armL_f, N('elbowL'), N('handL'));
    seg(L.armR_u, N('shoulderR'), N('elbowR'));
    seg(L.armR_f, N('elbowR'), N('handR'));
    seg(L.legL_u, N('hipL'), N('kneeL'));
    seg(L.legL_f, N('kneeL'), N('footL'));
    seg(L.legR_u, N('hipR'), N('kneeR'));
    seg(L.legR_f, N('kneeR'), N('footR'));
    for (const name of Object.keys(this.joints)) {
      const n = N(name);
      this.joints[name].position.set(n.x, n.y, n.z);
    }
    for (const name of Object.keys(this.hands)) {
      const n = N(name);
      this.hands[name].position.set(n.x, n.y, n.z);
    }
    for (const name of Object.keys(this.feet)) {
      const n = N(name);
      this.feet[name].position.set(n.x, n.y, n.z);
      this.feet[name].quaternion.copy(baseQ);
    }
  }

  dispose() {
    this.scene.remove(this.root);
    // 지오메트리는 템플릿과 공유하므로 유지하고, 인스턴스 전용 재질만 정리
    for (const m of Object.values(this.mats)) m.dispose();
  }
}

// ── 도구 3D 모델 빌더 (1인칭 뷰모델 + 3인칭 손 무기 공용) ─────
function toolMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.45, metalness: o.metal ?? 0.3, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1 });
}

export function buildToolModels() {
  const M = {
    wood: toolMat(0x9a6634, { rough: 0.75, metal: 0.05 }), steel: toolMat(0xb9c2cc, { rough: 0.3, metal: 0.85 }),
    dark: toolMat(0x2a2f3a, { rough: 0.5, metal: 0.5 }), red: toolMat(0xe63946, { rough: 0.4, metal: 0.2 }),
    orange: toolMat(0xff8c1a, { rough: 0.4, metal: 0.2 }), yellow: toolMat(0xffd23f, { rough: 0.4, metal: 0.15 }),
    cyan: toolMat(0x5fe0ff, { rough: 0.25, metal: 0.2, emissive: 0x1b6f86, emissiveIntensity: 0.8 }),
    green: toolMat(0x557a3a, { rough: 0.55, metal: 0.2 }), purple: toolMat(0x8b5cf6, { rough: 0.3, metal: 0.4, emissive: 0x3b1d8f, emissiveIntensity: 0.8 }),
    white: toolMat(0xf2f5f9, { rough: 0.35, metal: 0.1 }), gold: toolMat(0xffd24a, { rough: 0.25, metal: 0.85, emissive: 0x5a3d00, emissiveIntensity: 0.5 }),
    black: toolMat(0x14161c, { rough: 0.35, metal: 0.6 }),
  };
  const models = {};
  const add = (id, g) => { g.visible = false; models[id] = g; };

  // ✋ 잡기 — 펼친 장갑
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), M.white); hand.scale.set(1.05, 0.72, 1.25); g.add(hand);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.1, 4, 8), M.white);
      f.position.set(-0.06 + i * 0.04, 0.015, -0.15); f.rotation.x = 1.25; g.add(f);
    }
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.08, 4, 8), M.white);
    th.position.set(-0.12, -0.01, -0.04); th.rotation.z = 1.0; g.add(th);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 12), M.red); cuff.position.set(0, 0, 0.14); cuff.rotation.x = Math.PI / 2.6; g.add(cuff);
    add('grab', g);
  }
  // 👊 펀치 — 복싱 글러브
  {
    const g = new THREE.Group();
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), M.red); glove.scale.set(1.0, 0.92, 1.22); g.add(glove);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.06, 4, 8), M.red); thumb.position.set(-0.1, -0.035, -0.02); thumb.rotation.z = 0.6; g.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 14), M.white); cuff.position.set(0, 0, 0.16); cuff.rotation.x = Math.PI / 2; g.add(cuff);
    add('punch', g);
  }
  // 🔨 망치
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.78, 12), M.wood); handle.position.set(0, 0.14, 0); g.add(handle);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.2, 12), M.dark); grip.position.set(0, -0.14, 0); g.add(grip);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.14, 0.34), M.steel); head.position.set(0, 0.52, 0); g.add(head);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.05, 0.1), M.dark); band.position.set(0, 0.52, 0); g.add(band);
    add('hammer', g);
  }
  // ⚾ 배트
  {
    const g = new THREE.Group();
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.024, 0.86, 14), M.wood); bat.position.set(0, 0.2, 0); g.add(bat);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.dark); knob.position.set(0, -0.24, 0); g.add(knob);
    const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.2, 12), M.dark); tape.position.set(0, -0.1, 0); g.add(tape);
    add('bat', g);
  }
  // 🗡️ 카타나
  {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.95), M.steel); blade.position.set(0, 0, -0.5); g.add(blade);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.95), new THREE.MeshBasicMaterial({ color: 0xd9f6ff })); edge.position.set(0, 0.013, -0.5); g.add(edge);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 16), M.dark); guard.rotation.x = Math.PI / 2; guard.position.set(0, 0, -0.02); g.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.26, 10), M.red); grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, 0.13); g.add(grip);
    add('katana', g);
  }
  // 🔪 수리검
  {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 4), M.steel);
      b.rotation.z = (i * Math.PI) / 2 + Math.PI; b.position.set(Math.cos((i * Math.PI) / 2) * 0.1, Math.sin((i * Math.PI) / 2) * 0.1, 0);
      g.add(b);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), M.dark); hub.rotation.x = Math.PI / 2; g.add(hub);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), M.white); hand.scale.set(1, 0.8, 1.1); hand.position.set(0, 0, 0.09); g.add(hand);
    add('shuriken', g);
  }
  // 🔫 샷건
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.44), M.black); body.position.set(0, 0, 0.02); g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.6, 12), M.steel); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.035, -0.45); g.add(barrel);
    const barrel2 = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.55, 12), M.steel); barrel2.rotation.x = Math.PI / 2; barrel2.position.set(0, -0.005, -0.42); g.add(barrel2);
    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.17, 12), M.wood); pump.rotation.x = Math.PI / 2; pump.position.set(0, -0.005, -0.3); g.add(pump);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.3), M.wood); stock.position.set(0, -0.06, 0.34); stock.rotation.x = 0.16; g.add(stock);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.07), M.wood); grip.position.set(0, -0.1, 0.1); grip.rotation.x = -0.3; g.add(grip);
    add('gun', g);
  }
  // 🪖 돌격소총
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.105, 0.42), M.black); body.position.set(0, 0, 0.02); g.add(body);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.05, 0.3), M.dark); upper.position.set(0, 0.075, -0.02); g.add(upper);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, 0.34), M.steel); rail.position.set(0, 0.105, -0.06); g.add(rail);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.06, 0.07), M.dark); sight.position.set(0, 0.15, 0.02); g.add(sight);
    const sightLens = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.03, 0.012), new THREE.MeshBasicMaterial({ color: 0xff8c42 })); sightLens.position.set(0, 0.16, -0.017); g.add(sightLens);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.26), M.dark); handguard.position.set(0, 0.005, -0.34); g.add(handguard);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 10), M.steel); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.55); g.add(barrel);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.07, 10), M.black); muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, 0.02, -0.72); g.add(muzzle);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.19, 0.085), M.dark); mag.position.set(0, -0.14, -0.05); mag.rotation.x = 0.18; g.add(mag);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.06), M.black); grip.position.set(0, -0.1, 0.14); grip.rotation.x = -0.3; g.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.3), M.dark); stock.position.set(0, -0.01, 0.36); g.add(stock);
    const stockPad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.115, 0.03), M.black); stockPad.position.set(0, -0.015, 0.515); g.add(stockPad);
    const foregrip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.08, 0.05), M.black); foregrip.position.set(0, -0.06, -0.3); g.add(foregrip);
    add('ar', g);
  }
  // 🎯 레일건 (스나이퍼)
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.62), M.dark); body.position.set(0, 0, -0.05); g.add(body);
    for (const sx of [-0.035, 0.035]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.95), M.steel); rail.position.set(sx, 0.035, -0.55); g.add(rail);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.9), new THREE.MeshBasicMaterial({ color: 0x7df9ff })); glow.position.set(sx * 0.5, 0.035, -0.55); g.add(glow);
    }
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.34, 12), M.black); scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.115, 0.0); g.add(scope);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 14), new THREE.MeshBasicMaterial({ color: 0x9ffcff })); lens.position.set(0, 0.115, -0.171); lens.rotation.y = Math.PI; g.add(lens);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.13, 0.34), M.black); stock.position.set(0, -0.055, 0.42); stock.rotation.x = 0.12; g.add(stock);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), M.black); grip.position.set(0, -0.11, 0.13); grip.rotation.x = -0.3; g.add(grip);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.1, 12), M.cyan); tip.rotation.x = Math.PI / 2; tip.position.set(0, 0.035, -1.05); g.add(tip);
    add('railgun', g);
  }
  // 🎯 저격총 (정통 실탄 볼트액션 · 스코프 · 개머리판)
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.56), M.green); body.position.set(0, 0, 0.0); g.add(body);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.0, 12), M.dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, -0.72); g.add(barrel);
    const muzzleB = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.12, 12), M.black); muzzleB.rotation.x = Math.PI / 2; muzzleB.position.set(0, 0.03, -1.24); g.add(muzzleB);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 14), M.black); scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.15, -0.05); g.add(scope);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.04, 14), new THREE.MeshBasicMaterial({ color: 0x7ffcff })); lens.position.set(0, 0.15, -0.262); lens.rotation.y = Math.PI; g.add(lens);
    for (const zz of [-0.16, 0.06]) { const ring = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), M.dark); ring.position.set(0, 0.1, zz); g.add(ring); }
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.42), M.wood); stock.position.set(0, -0.045, 0.46); stock.rotation.x = 0.08; g.add(stock);
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.24), M.wood); cheek.position.set(0, 0.05, 0.4); g.add(cheek);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.15, 0.05), M.black); pad.position.set(0, -0.03, 0.68); g.add(pad);
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8), M.steel); bolt.rotation.z = Math.PI / 2; bolt.position.set(0.075, 0.035, 0.2); g.add(bolt);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), M.steel); knob.position.set(0.14, 0.035, 0.2); g.add(knob);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.12), M.dark); mag.position.set(0, -0.11, 0.02); g.add(mag);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.07), M.wood); grip.position.set(0, -0.11, 0.16); grip.rotation.x = -0.3; g.add(grip);
    add('sniper', g);
  }
  // 🚀 로켓 발사기
  {
    const g = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.95, 16), M.green); tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.06, -0.1); g.add(tube);
    const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.082, 0.14, 16, 1, true), M.dark); flare.rotation.x = Math.PI / 2; flare.position.set(0, 0.06, -0.62); g.add(flare);
    const rear = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.1, 16), M.dark); rear.rotation.x = Math.PI / 2; rear.position.set(0, 0.06, 0.38); g.add(rear);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.12), M.black); sight.position.set(0, 0.18, 0.02); g.add(sight);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.08), M.black); grip.position.set(0, -0.06, 0.06); grip.rotation.x = -0.25; g.add(grip);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 12), M.red); tip.rotation.x = -Math.PI / 2; tip.position.set(0, 0.06, -0.7); g.add(tip);
    add('rocket', g);
  }
  // ⚡ 전기 충격기
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.3), M.yellow); body.position.set(0, 0, 0.05); g.add(body);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.17, 0.08), M.dark); grip.position.set(0, -0.11, 0.14); grip.rotation.x = -0.25; g.add(grip);
    for (const sx of [-0.03, 0.03]) {
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), M.steel); prong.rotation.x = Math.PI / 2; prong.position.set(sx, 0.01, -0.17); g.add(prong);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), new THREE.MeshBasicMaterial({ color: 0x8ff4ff })); tip.position.set(sx, 0.01, -0.245); g.add(tip);
    }
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.014, 6, 16), M.cyan); coil.position.set(0, 0.01, 0.02); g.add(coil);
    add('taser', g);
  }
  // 🧊 냉동 광선
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 4, 12), M.white); body.rotation.x = Math.PI / 2; body.position.set(0, 0, 0.04); g.add(body);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 12), M.cyan); tank.rotation.x = Math.PI / 2; tank.position.set(0, 0.085, 0.06); g.add(tank);
    const nozzle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.02, 8, 18), new THREE.MeshBasicMaterial({ color: 0x9fe8ff })); nozzle.position.set(0, 0, -0.24); g.add(nozzle);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.062, 0.12, 14, 1, true), M.cyan); cone.rotation.x = Math.PI / 2; cone.position.set(0, 0, -0.28); g.add(cone);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.07), M.dark); grip.position.set(0, -0.1, 0.12); grip.rotation.x = -0.22; g.add(grip);
    add('freeze', g);
  }
  // 🔥 화염 방사기
  {
    const g = new THREE.Group();
    const tank1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), M.red); tank1.rotation.x = Math.PI / 2; tank1.position.set(0, 0.1, 0.1); g.add(tank1);
    const tank2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 12), M.yellow); tank2.rotation.x = Math.PI / 2; tank2.position.set(0.02, -0.02, 0.12); g.add(tank2);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.46, 10), M.steel); pipe.rotation.x = Math.PI / 2; pipe.position.set(0, 0.04, -0.22); g.add(pipe);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.11, 12), M.dark); nozzle.rotation.x = Math.PI / 2; nozzle.position.set(0, 0.04, -0.48); g.add(nozzle);
    const pilot = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.11, 8), new THREE.MeshBasicMaterial({ color: 0xffb347 })); pilot.rotation.x = -Math.PI / 2; pilot.position.set(0, 0.04, -0.58); g.add(pilot);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.08), M.dark); grip.position.set(0, -0.1, 0.1); grip.rotation.x = -0.2; g.add(grip);
    add('flame', g);
  }
  // 💣 폭탄 (손에 쥔 수류탄)
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), M.white); hand.scale.set(1, 0.85, 1.15); g.add(hand);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), M.green); ball.position.set(0, 0.08, -0.06); g.add(ball);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.steel); cap.position.set(0, 0.18, -0.06); g.add(cap);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.03), M.steel); lever.position.set(0.028, 0.14, -0.02); lever.rotation.x = 0.4; g.add(lever);
    add('bomb', g);
  }
  // 🧨 다이너마이트 (다발)
  {
    const g = new THREE.Group();
    for (const [x, y] of [[-0.045, 0], [0.045, 0], [0, 0.075], [0, -0.06]]) {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.3, 10), M.red); stick.position.set(x, y, -0.02); stick.rotation.x = 0.35; g.add(stick);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.24, 0.1), M.dark); band.position.set(0, 0.01, -0.02); band.rotation.x = 0.35; g.add(band);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), M.wood); fuse.position.set(0, 0.2, -0.13); fuse.rotation.x = -0.5; g.add(fuse);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M.white); hand.scale.set(1, 0.8, 1.1); hand.position.set(0, -0.02, 0.12); g.add(hand);
    add('dynamite', g);
  }
  // 🌀 블랙홀 (손바닥 위 특이점)
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), M.white); hand.scale.set(1.1, 0.6, 1.2); hand.position.set(0, -0.1, 0.06); g.add(hand);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 14), new THREE.MeshBasicMaterial({ color: 0x05020d })); orb.position.set(0, 0.06, -0.08); g.add(orb);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 8, 28), new THREE.MeshBasicMaterial({ color: 0xb388ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })); ring1.position.copy(orb.position); ring1.rotation.x = 1.2; g.add(ring1);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.01, 8, 28), new THREE.MeshBasicMaterial({ color: 0x6cc6ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); ring2.position.copy(orb.position); ring2.rotation.x = 1.2; g.add(ring2);
    g.userData.spin = [ring1, ring2];
    add('blackhole', g);
  }
  // ☄️ 운석 (조종기)
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), M.white); hand.scale.set(1, 0.85, 1.15); g.add(hand);
    const dev = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.2), M.dark); dev.position.set(0, 0.06, -0.05); g.add(dev);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), M.red); btn.position.set(0, 0.105, -0.05); g.add(btn);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), M.steel); ant.position.set(0.04, 0.15, 0.02); g.add(ant);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff8c42 })); led.position.set(0.04, 0.225, 0.02); g.add(led);
    add('meteor', g);
  }
  // 🩹 구급상자
  {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.16), new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.45, metalness: 0.05 })); box.position.set(0, 0.02, -0.04); g.add(box);
    const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.02), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })); cross1.position.set(0, 0.02, -0.125); g.add(cross1);
    const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })); cross2.position.set(0, 0.02, -0.125); g.add(cross2);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 8, 16, Math.PI), M.dark); handle.position.set(0, 0.12, -0.04); g.add(handle);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), M.white); hand.scale.set(1, 0.8, 1.1); hand.position.set(0.02, -0.06, 0.12); g.add(hand);
    add('medkit', g);
  }
  return models;
}

// ── 1인칭 도구 뷰모델(카메라 부착) ───────────────────────────
export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.position.set(0.46, -0.36, -0.98);
    this.root.scale.setScalar(0.82);
    camera.add(this.root);
    this.models = buildToolModels();
    for (const g of Object.values(this.models)) this.root.add(g);
    this.tool = null;
    this.anim = null;
    this.time = 0;
    this.hidden = false;
    this._baseRot = [0, 0, 0];
    this.setLayout(camera.aspect || 1.6);

    const arcGeo = new THREE.RingGeometry(0.74, 0.9, 24, 1, 0, 1.2);
    this.arcMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.arc = new THREE.Mesh(arcGeo, this.arcMat);
    this.arc.position.set(0.26, -0.2, -1.16);
    this.arc.visible = false; this.arc.renderOrder = 20;
    camera.add(this.arc);
    this.arcAnim = null;

    const glowCan = document.createElement('canvas'); glowCan.width = glowCan.height = 64;
    const g = glowCan.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,230,150,0.8)'); gr.addColorStop(1, 'rgba(255,150,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(glowCan);
    this.muzzleSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    this.muzzleSprite.scale.setScalar(0.5);
    this.muzzleSprite.position.set(0, 0.14, -0.5);
    this.muzzleSprite.visible = false; this.muzzleSprite.renderOrder = 21;
    this.root.add(this.muzzleSprite);
  }

  setLayout(aspect) {
    if (aspect < 0.92) this.root.position.set(0.32, -0.31, -0.94);
    else if (aspect < 1.35) this.root.position.set(0.4, -0.34, -0.97);
    else this.root.position.set(0.5, -0.37, -1.0);
    this.basePos = this.root.position.clone();
  }

  static baseRots() {
    return {
      grab: [0.15, 0.25, 0.1], punch: [0.1, 0.2, -0.1], hammer: [0.55, 0.15, -0.35], bat: [0.5, 0.2, -0.5],
      katana: [0.35, 0.2, -0.55], shuriken: [0.05, 0.35, 0.15], gun: [0.02, 0.08, 0], ar: [0.02, 0.08, 0], railgun: [0.02, 0.08, 0], sniper: [0.02, 0.08, 0],
      rocket: [0.03, 0.08, 0.05], taser: [0.02, 0.12, 0.02], freeze: [0.02, 0.1, 0.02], flame: [0.02, 0.1, 0.02],
      bomb: [0.08, 0.2, 0.05], dynamite: [0.1, 0.2, 0.05], blackhole: [0.05, 0.2, 0.02], meteor: [0.1, 0.25, 0.05],
      medkit: [0.1, 0.2, 0.05],
    };
  }

  setTool(id) {
    this.tool = id;
    for (const k of Object.keys(this.models)) this.models[k].visible = (k === id);
    this.anim = null;
    this.root.visible = !!this.models[id];
    if (this.models[id]) {
      this.models[id].visible = true;
      this.models[id].position.set(0, 0, 0);
      this.models[id].rotation.set(0, 0, 0);
      this.models[id].scale.setScalar(1);
    }
    this._baseRot = ViewModel.baseRots()[id] || [0, 0, 0];
  }

  trigger(type) {
    const dur = { swing: 0.24, chop: 0.32, sweep: 0.28, recoil: 0.26, kickback: 0.16, launch: 0.34, throw: 0.3, place: 0.22, cast: 0.32, slash: 0.22, heal: 0.3, push: 0.26, reach: 0.22 }[type] || 0.25;
    this.anim = { type, t: 0, dur };
    if (type === 'throw') this.hideT = 0.3;
  }

  playArc(color, dur, vertical = false) {
    this.arcAnim = { t: 0, dur, vertical };
    this.arcMat.color.setHex(color);
    this.arc.visible = true;
    this.arc.rotation.set(0, 0, vertical ? 2.2 : 1.4);
    this.arc.scale.setScalar(vertical ? 1.05 : 1.0);
  }

  muzzleFlash(scale = 1) {
    this.muzzleSprite.visible = true;
    this.muzzleSprite.material.opacity = 1;
    this.muzzleSprite.scale.setScalar(0.45 * scale);
    this.muzzleSprite.material.rotation = Math.random() * 6;
    this._flashT = 0.07;
  }

  muzzleWorld(out = new THREE.Vector3()) {
    const m = this.models[this.tool];
    if (!m) return this.camera.getWorldPosition(out);
    out.set(0, 0.05, -0.45);
    m.updateWorldMatrix(true, false);
    return m.localToWorld(out);
  }

  update(dt, { firing = false, dragging = false, ads = 0 } = {}) {
    this.time += dt;
    const m = this.models[this.tool];
    if (!m) return;
    const base = this.basePos;
    const ad = Math.max(0, Math.min(1, ads || 0));
    const bobX = Math.sin(this.time * 1.7) * 0.008 * (1 - ad * 0.6);
    const bobY = Math.sin(this.time * 2.3) * 0.01 * (1 - ad * 0.6);
    const breathe = firing ? 0.004 : 0;
    // 조준(ADS) 시 총을 화면 중앙으로 끌어당겨 정밀 조준 자세로
    const ax = base.x + (0.01 - base.x) * ad, ay = base.y + (-0.19 - base.y) * ad, az = base.z + (-0.78 - base.z) * ad;
    this.root.position.set(ax + bobX + (Math.random() - 0.5) * breathe * 3, ay + bobY + (Math.random() - 0.5) * breathe * 3, az);
    if (this.hideT > 0) { this.hideT -= dt; m.visible = this.hideT <= 0; }

    const rot = [...this._baseRot];
    const pos = [0, 0, 0];
    let scale = 1;
    const baseRot = this._baseRot;
    if (this.anim) {
      const A = this.anim;
      A.t += dt;
      const k = Math.min(1, A.t / A.dur);
      if (A.t >= A.dur) this.anim = null;
      if (A.type === 'swing') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[2] -= s * 0.46;
        pos[1] += s * 0.06;
        rot[0] -= s * 0.72;
        rot[1] -= s * 0.36;
        rot[2] += s * 0.18;
      } else if (A.type === 'chop') {
        if (k < 0.36) { const w = k / 0.36; rot[0] = baseRot[0] - w * 1.15; pos[1] += w * 0.2; pos[2] += w * 0.1; }
        else { const s = (k - 0.36) / 0.64; const d = Math.sin(Math.pow(1 - s, 1.6) * Math.PI * 0.5); rot[0] = baseRot[0] - 1.15 + d * 2.35; pos[1] += 0.2 * (1 - Math.min(1, s * 3)); pos[2] -= Math.min(1, s * 3) * 0.24; }
      } else if (A.type === 'sweep' || A.type === 'slash') {
        const sw = k < 0.34 ? -k / 0.34 : 1 - (k - 0.34) / 0.66;
        rot[2] = baseRot[2] - sw * 1.7;
        rot[1] = baseRot[1] - sw * 1.15;
        rot[0] = baseRot[0] - Math.abs(sw) * 0.22;
        pos[0] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.28;
        pos[2] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.18;
      } else if (A.type === 'recoil') {
        // 총구가 위로 "확" 튀고 뒤로 킥백 → 부드럽게 복귀
        const r = Math.pow(1 - k, 2.0);
        pos[2] += r * 0.24; pos[1] += r * 0.085; rot[0] -= r * 0.62; rot[2] += r * 0.12;
      } else if (A.type === 'kickback') {
        // 조준(ADS) 중 반동: 총이 위로 젖혀지지 않고 아주 미세하게 뒤로만 (시선 반등은 카메라 pitch 반동이 담당)
        const r = Math.pow(1 - k, 2.0);
        pos[2] += r * 0.032; pos[1] += r * 0.005; rot[0] += r * 0.022;
      } else if (A.type === 'launch') {
        const r = Math.pow(1 - k, 1.8);
        pos[2] += r * 0.36; pos[1] += r * 0.11; rot[0] -= r * 0.55; rot[2] += r * 0.16;
      } else if (A.type === 'throw') {
        const s = Math.sin(Math.min(1, k / 0.52) * Math.PI);
        pos[2] -= s * 0.3; pos[1] += s * 0.2; rot[0] -= s * 0.7; rot[2] += s * 0.3;
      } else if (A.type === 'place') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[1] -= s * 0.1; pos[2] -= s * 0.12; rot[0] += s * 0.3;
      } else if (A.type === 'cast' || A.type === 'heal') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[1] += s * 0.14; rot[0] -= s * 0.45; rot[2] -= s * 0.2;
        scale = 1 + s * 0.12;
      } else if (A.type === 'push' || A.type === 'reach') {
        pos[2] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.24;
      }
    }
    if (this.tool === 'blackhole' && m.userData.spin) {
      m.userData.spin[0].rotation.z += dt * 6; m.userData.spin[1].rotation.z -= dt * 4;
    }
    if (this.tool === 'shuriken' && m.children[0]) m.rotation.z += dt * 0.8;
    m.rotation.set(rot[0], rot[1], rot[2]);
    const gunLike = ['gun', 'ar', 'railgun', 'sniper', 'rocket', 'taser', 'freeze', 'flame'].includes(this.tool);
    if (!gunLike) m.position.set(pos[0], pos[1], pos[2]);
    else m.position.set(((this.tool === 'gun' || this.tool === 'ar' || this.tool === 'sniper') ? 0 : 0.02) + pos[0], 0.08 + pos[1], ((this.tool === 'gun' || this.tool === 'ar' || this.tool === 'sniper') ? 0.05 : 0.02) + pos[2]);
    m.scale.setScalar(scale);
    if (dragging) { m.rotation.x += Math.sin(this.time * 20) * 0.03; }

    if (this._flashT > 0) {
      this._flashT -= dt;
      const t = Math.max(0, this._flashT / 0.07);
      this.muzzleSprite.material.opacity = t;
      this.muzzleSprite.scale.setScalar(0.45 + (1 - t) * 0.6);
      if (this._flashT <= 0) this.muzzleSprite.visible = false;
    }
    if (this.arcAnim) {
      const A = this.arcAnim;
      A.t += dt;
      const k = A.t / A.dur;
      if (k >= 1) { this.arcAnim = null; this.arc.visible = false; this.arcMat.opacity = 0; }
      else {
        const s = 1 - Math.pow(1 - k, 2);
        if (A.vertical) { this.arc.rotation.z = 2.4 - s * 1.9; this.arc.scale.setScalar(0.66 + s * 0.2); }
        else { this.arc.rotation.z = 1.1 - s * 1.3; this.arc.scale.setScalar(0.62 + s * 0.2); }
        this.arcMat.opacity = Math.pow(1 - k, 1.3) * 0.55;
      }
    }
  }
}

// ── 3인칭 손에 든 무기(플레이어 오른손에 부착) ────────────────
export class HandTool {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.scale.setScalar(0.84);
    scene.add(this.root);
    this.models = buildToolModels();
    for (const g of Object.values(this.models)) this.root.add(g);
    this.tool = null; this.anim = null; this.time = 0;
    this.baseRot = ViewModel.baseRots();
  }
  setTool(id) {
    this.tool = id; this.anim = null;
    for (const k of Object.keys(this.models)) this.models[k].visible = (k === id);
    const m = this.models[id];
    if (m) { m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1); }
  }
  trigger(type) {
    const dur = { swing: 0.24, chop: 0.32, sweep: 0.28, recoil: 0.26, kickback: 0.16, launch: 0.34, throw: 0.3, place: 0.22, cast: 0.32, slash: 0.22, heal: 0.3, push: 0.26, reach: 0.22 }[type] || 0.25;
    this.anim = { type, t: 0, dur };
  }
  update(dt, opts = {}) {
    this.time += dt;
    const m = this.models[this.tool];
    if (!m) return;
    const baseRot = this.baseRot[this.tool] || [0, 0, 0];
    const rot = [...baseRot];
    const pos = [0, 0, 0];
    let scale = 1;
    if (this.anim) {
      const A = this.anim;
      A.t += dt;
      const k = Math.min(1, A.t / A.dur);
      if (A.t >= A.dur) this.anim = null;
      if (A.type === 'swing' || A.type === 'push' || A.type === 'reach') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[2] -= s * 0.42; pos[1] += s * 0.06; rot[0] -= s * 0.5; rot[1] -= s * 0.22; rot[2] += s * 0.14;
      } else if (A.type === 'chop') {
        if (k < 0.36) { const w = k / 0.36; rot[0] = baseRot[0] - w * 1.1; pos[1] += w * 0.18; }
        else { const s = (k - 0.36) / 0.64; const d = Math.sin(Math.pow(1 - s, 1.6) * Math.PI * 0.5); rot[0] = baseRot[0] - 1.1 + d * 2.1; pos[1] += 0.18 * (1 - Math.min(1, s * 3)); pos[2] -= Math.min(1, s * 3) * 0.22; }
      } else if (A.type === 'sweep' || A.type === 'slash') {
        const sw = k < 0.34 ? -k / 0.34 : 1 - (k - 0.34) / 0.66;
        rot[2] = baseRot[2] - sw * 1.55; rot[1] = baseRot[1] - sw * 1.05; rot[0] = baseRot[0] - Math.abs(sw) * 0.2;
        pos[0] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.24;
        pos[2] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.18;
      } else if (A.type === 'recoil') {
        const r = Math.pow(1 - k, 1.9);
        pos[2] += r * 0.24; pos[1] += r * 0.1; rot[0] -= r * 0.85; rot[2] += r * 0.14;
      } else if (A.type === 'kickback') {
        // 조준(ADS) 중 반동: 3인칭 손의 총도 위로 올라가지 않고 살짝 뒤로만 — 시선은 카메라 pitch 반동이 담당
        const r = Math.pow(1 - k, 2.0);
        pos[2] += r * 0.045; pos[1] += r * 0.004; rot[0] += r * 0.02;
      } else if (A.type === 'launch') {
        const r = Math.pow(1 - k, 1.8); pos[2] += r * 0.28; pos[1] += r * 0.08; rot[0] -= r * 0.62; rot[2] += r * 0.14;
      } else if (A.type === 'throw') {
        const s = Math.sin(Math.min(1, k / 0.52) * Math.PI); pos[2] -= s * 0.32; pos[1] += s * 0.2; rot[0] -= s * 0.7;
      } else if (A.type === 'place') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI); pos[1] -= s * 0.12; rot[0] += s * 0.3;
      } else if (A.type === 'cast' || A.type === 'heal') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI); pos[1] += s * 0.12; rot[0] -= s * 0.35; scale = 1 + s * 0.1;
      }
    }
    if (this.tool === 'blackhole' && m.userData.spin) {
      m.userData.spin[0].rotation.z += dt * 6; m.userData.spin[1].rotation.z -= dt * 4;
    }
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.setScalar(scale);
  }
  muzzleWorld(out = new THREE.Vector3()) {
    const m = this.models[this.tool];
    if (!m) return this.root.getWorldPosition(out);
    out.set(0, 0.05, -0.45);
    m.updateWorldMatrix(true, false);
    return m.localToWorld(out);
  }
}

// ── 🦁 사자 3D 뷰 (사자 출몰 지역) ─────────────────────────
export class LionView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: 0xd7a13a, roughness: 0.85 });
    const furDark = new THREE.MeshStandardMaterial({ color: 0xb9832a, roughness: 0.9 });
    const mane = new THREE.MeshStandardMaterial({ color: 0x7a3f14, roughness: 0.95, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.8 });
    const white = new THREE.MeshStandardMaterial({ color: 0xfff4d6, roughness: 0.6 });
    this.body = new THREE.Group(); this.body.position.y = 1.02; this.root.add(this.body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.9, 6, 12), fur); torso.rotation.x = Math.PI / 2; torso.position.set(0, 0.05, -0.05); torso.castShadow = true; this.body.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), fur); chest.position.set(0, 0.1, 0.42); chest.castShadow = true; this.body.add(chest);
    this.head = new THREE.Group(); this.head.position.set(0, 0.34, 0.86); this.body.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), fur); skull.castShadow = true; this.head.add(skull);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), mane); m.position.set(0, 0.02, -0.1); m.scale.set(1.02, 1.08, 0.82); m.castShadow = true; this.head.add(m);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.2), furDark); snout.position.set(0, -0.06, 0.28); this.head.add(snout);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), dark); nose.position.set(0, -0.02, 0.39); this.head.add(nose);
    this.jaw = new THREE.Group(); this.jaw.position.set(0, -0.14, 0.2); this.head.add(this.jaw);
    const jawM = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), white); jawM.position.set(0, -0.02, 0.08); this.jaw.add(jawM);
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 6), furDark); ear.position.set(sx * 0.18, 0.26, -0.02); this.head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), dark); eye.position.set(sx * 0.12, 0.07, 0.24); this.head.add(eye);
    }
    this.legs = [];
    for (const [lx, lz] of [[-0.22, 0.42], [0.22, 0.42], [-0.22, -0.48], [0.22, -0.48]]) {
      const g = new THREE.Group(); g.position.set(lx, -0.12, lz); this.body.add(g);
      const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.34, 4, 8), fur); up.position.y = -0.2; up.castShadow = true; g.add(up);
      const lowG = new THREE.Group(); lowG.position.y = -0.42; g.add(lowG);
      const low = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.3, 4, 8), furDark); low.position.y = -0.18; lowG.add(low);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), fur); paw.position.set(0, -0.38, 0.04); lowG.add(paw);
      this.legs.push({ g, lowG });
    }
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.16, -0.62); this.body.add(this.tail);
    const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.45, 6), fur); t1.rotation.x = -0.9; t1.position.set(0, 0.1, -0.16); this.tail.add(t1);
    const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.36, 6), furDark); t2.rotation.x = -0.2; t2.position.set(0, 0.28, -0.32); this.tail.add(t2);
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), mane); tuft.position.set(0, 0.34, -0.5); this.tail.add(tuft);
    this.root.scale.setScalar(1.2);
    scene.add(this.root);
  }
  update(dt, lion) {
    this.root.position.set(lion.x, 0, lion.z);
    this.root.rotation.y = lion.yaw;
    const ph = lion.phase || 0;
    const run = lion.anim === 'run' ? 1 : lion.anim === 'walk' ? 0.45 : 0;
    const sw = run * 0.75;
    // 달리기: 앞·뒤 다리를 묶어 경사구질 / 걷기: 교차 스윙
    this.legs[0].g.rotation.x = Math.sin(ph) * sw;
    this.legs[3].g.rotation.x = Math.sin(ph) * sw;
    this.legs[1].g.rotation.x = Math.sin(ph + (run ? 0.6 : Math.PI)) * sw;
    this.legs[2].g.rotation.x = Math.sin(ph + (run ? 0.6 : Math.PI)) * sw;
    for (const l of this.legs) l.lowG.rotation.x = -Math.max(0, l.g.rotation.x) * 0.9 - run * 0.25;
    const roar = lion.roarT || 0;
    const pounce = lion.pounce || 0;
    const pk = pounce > 0 ? Math.sin((pounce / 0.32) * Math.PI) : 0;
    this.body.position.y = 1.02 + Math.abs(Math.sin(ph)) * 0.08 * run + pk * 0.55;
    this.body.rotation.x = -pk * 0.35 + (run ? Math.sin(ph * 2) * 0.03 : 0);
    this.head.rotation.x = roar > 0 ? -0.42 * Math.min(1, roar / 0.3) : Math.sin(ph * 0.5) * 0.04;
    this.jaw.rotation.x = roar > 0 ? 0.5 * Math.min(1, roar / 0.3) : (pounce > 0 ? 0.45 : 0.04);
    this.tail.rotation.y = Math.sin(ph * 0.8 + 1) * 0.5;
    this.tail.rotation.x = Math.sin(ph * 0.5) * 0.12;
  }
}
