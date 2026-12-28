// models.js — 3D 휴먼 모델(스킨·히어로·표정·재질 틴트) + 손에 든 무기 모델(3인칭) + 1인칭 뷰모델
import * as THREE from '../vendor/three.module.js';
import { SKINS, SKIN_LOOKS, sanitizePlayerSkin, PET_DEFS } from './config.js?v=17';

const Y_AXIS = new THREE.Vector3(0, 1, 0), X_AXIS = new THREE.Vector3(1, 0, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

function stdMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: o.roughness ?? 0.42, metalness: o.metalness ?? 0.08,
    emissive: new THREE.Color(o.emissive ?? 0x000000), emissiveIntensity: o.emissiveIntensity ?? 1,
  });
}

// v8: 더미 피부 미세 질감용 공용 그레인 bump 텍스처 (과한 플라스틱 광택 완화)
let _skinGrain = null;
function skinGrainTex() {
  if (_skinGrain) return _skinGrain;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  let a = 1337; const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < 2600; i++) { const v = r() < 0.5 ? 200 + r() * 40 : 40 + r() * 60; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.beginPath(); g.arc(r() * 128, r() * 128, 0.6 + r() * 1.6, 0, 6.283); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.anisotropy = 8;
  _skinGrain = t; return t;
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
  // v8: 피부 미세 그레인 bump + 환경 반사(IBL) 세기 조정 — 금속/광택 스킨은 반사가 또렷하게, 천·플라스틱은 부드럽게
  for (const [k, m] of Object.entries(mats)) {
    if (['body', 'joint', 'pad'].includes(k) && m.isMeshStandardMaterial) {
      m.bumpMap = skinGrainTex(); m.bumpScale = id === 'wood' ? 0.09 : 0.045;
      m.envMapIntensity = id === 'gold' ? 1.5 : id === 'robot' ? 1.15 : id === 'wood' ? 0.35 : 0.75;
    }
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
    ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.08, torsoZ(0.08) + 0.002); ring.userData.chestTarget = true; deco.add(ring);
    const dot = mk(new THREE.CylinderGeometry(0.042 * R, 0.042 * R, 0.02, 20), 'red'); dot.castShadow = false;
    dot.rotation.x = Math.PI / 2; dot.position.set(0, 0.08, torsoZ(0.08) + 0.006); dot.userData.chestTarget = true; deco.add(dot);
  } else if (id === 'hero') {
    // 파란 후드티: 목 둘레 후드 + 가슴 배지
    const collar = mk(new THREE.TorusGeometry(0.108 * R, 0.026 * R, 8, 22), 'pad', 'collar'); collar.castShadow = false;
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
  } else if (look.style) {
    // ── 특수 인물(경찰·특수경찰·군인·특수부대·특수미군·의사·보안요원) 가슴 장식 ──
    const style = look.style;
    const addBox = (w, h, d, matKey, x, y, z) => { const m = mk(new THREE.BoxGeometry(w, h, d), matKey); m.castShadow = false; m.position.set(x, y, z); deco.add(m); return m; };
    const addCyl = (r0, matKey, x, y, z) => { const m = mk(new THREE.CylinderGeometry(r0, r0, 0.02, 16), matKey); m.castShadow = false; m.rotation.x = Math.PI / 2; m.position.set(x, y, z); deco.add(m); return m; };
    const front = torsoZ(0.07);
    if (style === 'police' || style === 'security') {
      addBox(0.4 * R, 0.3 * R, 0.36 * R, 'joint', 0, 0.07, 0); // 경비 조끼
      addCyl(0.05, 'accent', 0.1, 0.13, front + 0.012);        // 가슴 배지
      addCyl(0.05, 'accent', -0.1, 0.13, front + 0.012);
      addBox(0.34 * R, 0.05 * R, 0.375 * R, 'white', 0, -0.02, 0); // 반사띠
    } else if (style === 'swat') {
      addBox(0.42 * R, 0.34 * R, 0.37 * R, 'joint', 0, 0.06, 0);
      for (let k = -1; k <= 1; k++) addBox(0.09, 0.11, 0.04, 'pad', k * 0.12, 0.02, front + 0.03); // 전술 파우치
      addBox(0.12, 0.05, 0.03, 'white', 0.1, 0.19, front + 0.02); // SWAT 패치
    } else if (style === 'soldier') {
      addBox(0.42 * R, 0.32 * R, 0.37 * R, 'joint', 0, 0.06, 0);
      for (let k = -1; k <= 1; k++) addBox(0.085, 0.14, 0.04, 'pad', k * 0.12, 0.0, front + 0.03);
      addBox(0.09, 0.06, 0.03, 'accent', -0.11, 0.18, front + 0.02); // 깃발 패치
    } else if (style === 'special') {
      addBox(0.42 * R, 0.34 * R, 0.37 * R, 'joint', 0, 0.06, 0);
      addCyl(0.045, 'accent', 0, 0.1, front + 0.03); // 야시경 전술등
      for (let k = -1; k <= 1; k++) addBox(0.08, 0.1, 0.04, 'pad', k * 0.14, 0.0, front + 0.03);
    } else if (style === 'usforce') {
      addBox(0.42 * R, 0.34 * R, 0.37 * R, 'joint', 0, 0.06, 0);
      // 미국 성조기 색 포인트 패치 (파란 별밭 + 빨간 줄무늬)
      addBox(0.13, 0.09, 0.03, 'white', -0.1, 0.17, front + 0.025);
      addBox(0.13, 0.03, 0.035, 'red', -0.1, 0.185, front + 0.028);
      addBox(0.13, 0.03, 0.035, 'red', -0.1, 0.155, front + 0.028);
      addBox(0.05, 0.05, 0.04, 'joint', -0.14, 0.18, front + 0.032);
      for (let k = -1; k <= 1; k++) addBox(0.085, 0.13, 0.04, 'pad', k * 0.12, -0.02, front + 0.03);
    } else if (style === 'doctor') {
      // 흰 가운 + 빨간 십자 마크 + 청진기
      addBox(0.07, 0.2, 0.02, 'red', 0, 0.11, front + 0.014);
      addBox(0.2, 0.07, 0.02, 'red', 0, 0.11, front + 0.014);
      addBox(0.03, 0.28, 0.02, 'joint', 0.02, 0.02, front + 0.012);
      const scope = mk(new THREE.TorusGeometry(0.06, 0.012, 6, 14), 'joint'); scope.castShadow = false; scope.position.set(-0.13, 0.06, front + 0.01); deco.add(scope);
      addBox(0.05, 0.06, 0.06, 'joint', -0.13, -0.03, front + 0.03); // 구급 가방 고리
    }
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
    // 야구 모자 (커스텀 스킨에서 색·스타일 교체 가능 — ref 로 표시·숨김)
    const cap = mk(new THREE.CylinderGeometry(0.2 * R, 0.242 * R, 0.13, 22), 'pad', 'hatCap'); cap.castShadow = false;
    cap.position.y = 0.132; head.add(cap);
    const brim = mk(new THREE.BoxGeometry(0.31, 0.026, 0.2), 'pad', 'hatBrim'); brim.castShadow = false;
    brim.position.set(0, 0.08, 0.2); brim.rotation.x = 0.12; head.add(brim);
    const logo = mk(new THREE.SphereGeometry(0.04, 12, 10), 'white', 'hatLogo'); logo.castShadow = false;
    logo.scale.set(1, 1, 0.32); logo.position.set(0, 0.135, 0.192); head.add(logo);
    // v9: 비니 스타일 (기본 숨김 — 스킨 꾸미기에서 'beanie' 를 고르면 표시)
    const beanie = mk(new THREE.SphereGeometry(0.247 * R, 20, 12), 'pad', 'hatBeanie'); beanie.castShadow = false;
    beanie.scale.set(1, 0.86, 1); beanie.position.y = 0.105; beanie.visible = false; head.add(beanie);
    const bfold = mk(new THREE.TorusGeometry(0.236 * R, 0.032, 8, 24), 'pad', 'hatBeanieFold'); bfold.castShadow = false;
    bfold.rotation.x = Math.PI / 2; bfold.position.y = 0.055; bfold.visible = false; head.add(bfold);
    const pom = mk(new THREE.SphereGeometry(0.062, 12, 10), 'white', 'hatPom'); pom.castShadow = false;
    pom.position.y = 0.325; pom.visible = false; head.add(pom);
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
  } else if (look.style) {
    // ── 특수 인물 모자·헬멧·마스크 ──
    const style = look.style;
    const hb = (geo, matKey, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = mk(geo, matKey); m.castShadow = false; m.position.set(x, y, z); m.scale.set(sx, sy, sz); head.add(m); return m; };
    if (style === 'police' || style === 'security') {
      const capM = style === 'police' ? 'pad' : 'joint';
      hb(new THREE.CylinderGeometry(0.205, 0.245, 0.13, 22), capM, 0, 0.135, 0);
      hb(new THREE.BoxGeometry(0.32, 0.028, 0.2), 'joint', 0, 0.085, 0.2).rotation.x = 0.12; // 챙
      hb(new THREE.SphereGeometry(0.045, 10, 8), 'accent', 0, 0.15, 0.205, 1, 1, 0.35);  // 모자 배지
      if (style === 'police') hb(new THREE.CylinderGeometry(0.052, 0.052, 0.018, 16), 'white', 0, 0.245, 0).rotation.x = 0;
      hb(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), 'accent', 0.24, 0.06, 0.04).rotation.z = Math.PI / 2; // 어깨 무전기
    } else if (style === 'swat' || style === 'soldier' || style === 'special' || style === 'usforce') {
      const helmR = style === 'swat' ? 0.258 : 0.25;
      hb(new THREE.SphereGeometry(helmR, 22, 14), style === 'swat' ? 'pad' : (style === 'usforce' ? 'pad' : 'pad'), 0, 0.075, -0.01, 1, 0.9, 1.05);
      hb(new THREE.TorusGeometry(helmR * 0.99, 0.02, 8, 26), 'joint', 0, 0.075, -0.01).rotation.x = Math.PI / 2;
      if (style === 'swat' || style === 'special') {
        hb(new THREE.BoxGeometry(0.3, 0.075, 0.05), 'visorBasic', 0, 0.05, 0.19); // 고글/바이저
      }
      if (style === 'special') {
        hb(new THREE.BoxGeometry(0.16, 0.055, 0.09), 'joint', 0, 0.19, 0.17);
        for (const sx of [-1, 1]) { const len = hb(new THREE.CylinderGeometry(0.032, 0.032, 0.09, 10), 'accent', sx * 0.05, 0.19, 0.23); len.rotation.x = Math.PI / 2; }
      }
      if (style === 'usforce') {
        hb(new THREE.BoxGeometry(0.07, 0.05, 0.02), 'red', 0.12, 0.19, 0.2);
        hb(new THREE.BoxGeometry(0.07, 0.05, 0.02), 'white', 0.12, 0.16, 0.2);
      }
      if (style === 'soldier') hb(new THREE.BoxGeometry(0.06, 0.06, 0.02), 'accent', 0, 0.2, 0.22);
    } else if (style === 'doctor') {
      hb(new THREE.CylinderGeometry(0.2, 0.235, 0.11, 22), 'white', 0, 0.15, 0);
      hb(new THREE.BoxGeometry(0.07, 0.07, 0.02), 'red', 0, 0.15, 0.225);
      hb(new THREE.BoxGeometry(0.16, 0.022, 0.02), 'red', 0, 0.155, 0.225);
      hb(new THREE.BoxGeometry(0.23, 0.1, 0.06), 'white', 0, -0.055, 0.19); // 마스크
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
    // v11: 가슴 과녁(크래시 테스트 타깃) 메시 — 거인에게는 표시하지 않는다 ("거인 과녁 없애줘")
    this._chestTarget = [];
    this.root.traverse((o) => { if (o.isMesh && o.userData && o.userData.chestTarget) this._chestTarget.push(o); });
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
    this._faceWanted = 'normal';
    this._bodyScale = 1;
    this._giantMood = '';
    // v10: 거인 얼굴 파츠 (거인 배율 ≥ 1.5 일 때만 표시) — 굵은 눈썹 · 깊은 눈 · 콧대 · 넓은 입 · 턱
    this.giantFace = new THREE.Group(); this.giantFace.visible = false; this.headGroup.add(this.giantFace);
    this._buildGiantFace();
    // v10: 거인(scale ×4) — root 를 통째로 키우면 노드 '위치'까지 ×4 되어 몸이 공중에 흩어져 보였다.
    //   위치는 노드 그대로 두고, 메시(두께·길이)만 배율만큼 키운다.
    this._meshScales = [];
    this.root.traverse((o) => { if (o.isMesh || o.isSprite) this._meshScales.push({ o, s: o.scale.clone() }); });
    this.setFace('normal');
    this.root.visible = true;
    scene.add(this.root);
  }

  _buildGiantFace() {
    const g = this.giantFace;
    const mat = (k) => this.mats[k] || this.mats.dark;
    const add = (geo, key, x, y, z, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat(key)); m.castShadow = false; m.receiveShadow = false;
      m.position.set(x, y, z); m.rotation.z = rz; m.scale.set(sx, sy, sz); g.add(m); return m;
    };
    const Z = (dx, dy) => Math.sqrt(Math.max(0.0004, 0.232 * 0.232 - dx * dx - dy * dy));
    // 굵은 눈썹 (화난 V자 사선) — 표정에 따라 각도·높이 변화
    this.gBrows = [];
    for (const sx of [-1, 1]) this.gBrows.push(add(new THREE.BoxGeometry(0.175, 0.058, 0.075), 'dark', sx * 0.092, 0.128, Z(0.092, 0.128) + 0.006, sx * 0.34));
    // 깊은 눈 — 흰자 + 큰 동공 + 위 눈꺼풀 그늘
    for (const sx of [-1, 1]) {
      const ex = sx * 0.09, ey = 0.05;
      add(new THREE.SphereGeometry(0.066, 14, 12), 'white', ex, ey, Z(ex, ey) - 0.008, 0, 0.95, 1.05, 0.3);
      add(new THREE.SphereGeometry(0.04, 12, 10), 'dark', ex - sx * 0.008, ey - 0.006, Z(ex, ey) + 0.014, 0, 1, 1.1, 0.34);
      add(new THREE.BoxGeometry(0.145, 0.028, 0.045), 'dark', ex, ey + 0.056, Z(ex, ey + 0.056) + 0.008, sx * 0.22);
    }
    // 콧대 + 콧방울
    add(new THREE.BoxGeometry(0.078, 0.15, 0.09), 'joint', 0, 0.015, Z(0, 0.015) + 0.014);
    add(new THREE.SphereGeometry(0.052, 10, 8), 'joint', 0, -0.05, Z(0, -0.05) + 0.022, 0, 0.95, 0.8, 0.9);
    // 넓은 입 + 벌린 입속(포효) + 턱
    this.gMouth = add(new THREE.BoxGeometry(0.25, 0.052, 0.06), 'dark', 0, -0.105, Z(0, -0.105) + 0.004);
    this.gMouthIn = add(new THREE.BoxGeometry(0.2, 0.1, 0.045), 'red', 0, -0.115, Z(0, -0.115) - 0.006);
    this.gMouthIn.visible = false;
    this.gJaw = add(new THREE.BoxGeometry(0.23, 0.085, 0.1), 'joint', 0, -0.168, Z(0, -0.168) - 0.004);
    // 광대뼈
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.09, 0.03, 0.04), 'joint', sx * 0.138, -0.02, Z(0.138, -0.02) - 0.004, sx * -0.35);
  }

  // 거인 표정: 'angry' 기본 · 'roar' 스킬(입 크게 벌림·눈썹 치켜듦) · 'hit' 피격
  setGiantMood(mood = 'angry') {
    if (!this.giantFace || this._giantMood === mood) return;
    this._giantMood = mood;
    const roar = mood === 'roar', hit = mood === 'hit';
    for (let i = 0; i < this.gBrows.length; i++) {
      const sx = i === 0 ? -1 : 1; const b = this.gBrows[i];
      b.rotation.z = roar ? sx * 0.12 : hit ? sx * 0.52 : sx * 0.34;
      b.position.y = roar ? 0.155 : hit ? 0.138 : 0.128;
      b.scale.y = roar ? 1.25 : 1;
    }
    if (this.gMouth) this.gMouth.scale.set(roar ? 1.12 : hit ? 0.88 : 1, roar ? 0.5 : 1, 1);
    if (this.gMouthIn) { this.gMouthIn.visible = roar; this.gMouthIn.scale.set(1, roar ? 1.6 : 1, 1); }
    if (this.gJaw) this.gJaw.position.y = roar ? -0.195 : -0.168;
  }

  setBodyScale(sc) {
    const v = sc || 1;
    if (this._bodyScale === v) return;
    this._bodyScale = v;
    for (const m of this._meshScales) m.o.scale.set(m.s.x * v, m.s.y * v, m.s.z * v);
    const giant = v >= 1.5;
    if (this.giantFace) this.giantFace.visible = giant;
    // v11: 거인의 가슴 과녁(빨간/흰 타깃) 숨김
    if (this._chestTarget) for (const m of this._chestTarget) m.visible = !giant;
    this.face = null;
    this.setFace(this._faceWanted || 'normal');
    if (giant) this.setGiantMood(this._giantMood || 'angry');
  }

  setFace(state) {
    this._faceWanted = state;
    if (state === this.face && this._bodyScale < 1.5) return;
    this.face = state;
    const giant = this._bodyScale >= 1.5; // 거인은 전용 거인 얼굴을 쓴다
    for (const k of Object.keys(this.faces)) this.faces[k].visible = (!giant && !this.robotFace && k === state);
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
    // v15: 머리 그룹 = 몸통(baseQ) 회전 + 목→머리 방향의 고개 기울기(피치). 목·머리가 몸통과 분리되지 않고 자연스럽게 젖혀진다.
    _v4.set(head.x - neck.x, head.y - neck.y, head.z - neck.z);
    const _hl = _v4.length();
    if (_hl > 1e-5) {
      _v4.multiplyScalar(1 / _hl);
      const pitch = Math.atan2(_v4.dot(_v3), _v4.dot(_v1));   // 몸통 기준 +앞(숙임) / −뒤(젖힘)
      this.headGroup.quaternion.copy(baseQ);
      _q2.setFromAxisAngle(X_AXIS, pitch);
      this.headGroup.quaternion.multiply(_q2);
    } else this.headGroup.quaternion.copy(baseQ);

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

// ══════════════════════════════════════════════════════════════
// v9: 플레이어 부위별 커스텀 스킨 — 모자(색·스타일) / 상의 / 바지 / 장갑 / 피부 / 신발
// ══════════════════════════════════════════════════════════════
export function applyHeroLook(view, rawCfg) {
  if (!view || !view.refs) return;
  const cfg = sanitizePlayerSkin(rawCfg);
  if (!view._heroMats) {
    const mkM = (col, rough, metal) => {
      const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: rough, metalness: metal, emissive: new THREE.Color(0x000000), emissiveIntensity: 1, envMapIntensity: 0.75 });
      m.userData.baseColor = m.color.clone(); m.userData.baseEmissive = m.emissive.clone();
      m.userData.baseRough = m.roughness; m.userData.baseMetal = m.metalness; m.userData.baseEmissiveIntensity = 1;
      return m;
    };
    view._heroMats = {
      shirt: mkM(cfg.shirt, 0.62, 0.03), pants: mkM(cfg.pants, 0.68, 0.03), skin: mkM(cfg.body, 0.55, 0.0),
      gloves: mkM(cfg.gloves, 0.55, 0.05), shoes: mkM(cfg.shoes, 0.58, 0.08), hat: mkM(cfg.hat, 0.6, 0.05),
    };
    Object.assign(view.mats, view._heroMats);
  }
  const m = view._heroMats, r = view.refs;
  m.shirt.color.set(cfg.shirt); m.pants.color.set(cfg.pants); m.skin.color.set(cfg.body);
  m.gloves.color.set(cfg.gloves); m.shoes.color.set(cfg.shoes); m.hat.color.set(cfg.hat);
  for (const k of Object.keys(m)) { const mm = m[k]; if (mm.userData.baseColor) mm.userData.baseColor.copy(mm.color); }
  const setMat = (name, mat) => { const o = r[name]; if (o && o.material !== mat) o.material = mat; };
  // 상의 · 피부 · 바지 · 장갑 · 신발
  for (const name of ['torso', 'limb_armL_u', 'limb_armR_u', 'joint_shoulderL', 'joint_shoulderR', 'collar']) setMat(name, m.shirt);
  for (const name of ['headMesh', 'neck', 'limb_armL_f', 'limb_armR_f', 'joint_elbowL', 'joint_elbowR']) setMat(name, m.skin);
  for (const name of ['pelvis', 'limb_legL_u', 'limb_legL_f', 'limb_legR_u', 'limb_legR_f', 'joint_hipL', 'joint_hipR', 'joint_kneeL', 'joint_kneeR']) setMat(name, m.pants);
  for (const name of ['hand_handL', 'hand_handR']) setMat(name, m.gloves);
  for (const name of ['foot_footL', 'foot_footR']) setMat(name, m.shoes);
  // 모자 스타일
  const style = cfg.hatStyle || 'cap';
  const show = (name, v) => { const o = r[name]; if (o) o.visible = v; };
  show('hatCap', style === 'cap'); show('hatBrim', style === 'cap'); show('hatLogo', style === 'cap');
  show('hatBeanie', style === 'beanie'); show('hatBeanieFold', style === 'beanie'); show('hatPom', style === 'beanie');
  setMat('hatCap', m.hat); setMat('hatBrim', m.hat); setMat('hatBeanie', m.hat); setMat('hatBeanieFold', m.hat);
  view._tintKey = '';
  view.applyTint({ flash: 0, freeze: 0, frozen: false, burn: 0 });
}

// v9: 바닥에 떨어진 총 하나를 위한 단일 도구 모델 (3D 떨어진 총기 표시용)
export function buildSingleToolModel(id) {
  const models = buildToolModels();
  let keep = null;
  for (const [k, g] of Object.entries(models)) {
    if (k === id) { keep = g; continue; }
    g.traverse((o) => {
      if (o.isMesh) { if (o.geometry && !o.userData.sharedGeo) o.geometry.dispose(); if (o.material && !o.userData.sharedMat) o.material.dispose(); }
    });
  }
  if (keep) { keep.visible = true; keep.position.set(0, 0, 0); keep.rotation.set(0, 0, 0); keep.scale.setScalar(1); }
  return keep;
}

// ── 도구 3D 모델 빌더 (1인칭 뷰모델 + 3인칭 손 무기 공용) ─────
// ── v16: 두 점 사이를 잇는 가느다란 막대(새총 고무줄 · 활시위 · 석궁 시위 등) ──
function rod(mat, r0, r1, a, b, seg = 10) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const L = Math.hypot(dx, dy, dz) || 1e-4;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, L, seg), mat);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
  return m;
}

function toolMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.45, metalness: o.metal ?? 0.3, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1, envMapIntensity: 1.25 });
}

export function buildToolModels() {
  const M = {
    wood: toolMat(0x9a6634, { rough: 0.72, metal: 0.05 }), steel: toolMat(0xc4cdd8, { rough: 0.22, metal: 0.95 }),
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
  // ══════════════════════════════════════════════════════════════
  // v8: 신규 무기 10종 3D 모델 (1인칭 뷰모델 + 3인칭 손 무기 공용)
  // ══════════════════════════════════════════════════════════════
  // 🪚 전기톱 — 주황 몸통 + 긴 가이드 바 + 움직이는 톱날 체인 텍스처
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.34), M.orange); body.position.set(0, 0.0, 0.06); g.add(body);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.16), M.dark); cover.position.set(0, 0.06, 0.0); g.add(cover);
    const handleTop = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.26), M.black); handleTop.position.set(0, 0.15, 0.08); g.add(handleTop);
    const rearHandle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.16, 0.05), M.black); rearHandle.position.set(0, -0.03, 0.25); g.add(rearHandle);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.03), M.dark); guard.position.set(0, 0.1, -0.13); g.add(guard);
    const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 14), M.steel); sprocket.rotation.z = Math.PI / 2; sprocket.position.set(0, -0.01, -0.13); g.add(sprocket);
    // 가이드 바 (강철) + 체인 텍스처가 흘러가는 얇은 띠
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.7), M.steel); bar.position.set(0, -0.02, -0.52); g.add(bar);
    const chainCan = document.createElement('canvas'); chainCan.width = 64; chainCan.height = 64;
    const cg = chainCan.getContext('2d');
    cg.fillStyle = '#2c3038'; cg.fillRect(0, 0, 64, 64);
    cg.fillStyle = '#c9d2dc'; for (let i = 0; i < 8; i++) { cg.beginPath(); cg.moveTo(i * 8 + 1, 2); cg.lineTo(i * 8 + 5, 2); cg.lineTo(i * 8 + 8, 10); cg.lineTo(i * 8 + 4, 10); cg.closePath(); cg.fill(); cg.fillRect(i * 8 + 1, 58, 4, 5); }
    cg.fillStyle = '#8a94a0'; cg.fillRect(0, 28, 64, 6);
    const chainTex = new THREE.CanvasTexture(chainCan); chainTex.wrapS = chainTex.wrapT = THREE.RepeatWrapping; chainTex.repeat.set(1, 10); chainTex.anisotropy = 8;
    const chainMat = new THREE.MeshStandardMaterial({ map: chainTex, roughness: 0.35, metalness: 0.9 });
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.155, 0.74), chainMat); chain.position.set(0, -0.02, -0.52); g.add(chain);
    g.userData.chainTex = chainTex; g.userData.chain = chain;
    add('chainsaw', g);
  }
  // 🪓 양손 도끼 — 긴 나무 자루 + 넓은 강철 날(베벨) +어깨등 판
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.92, 12), M.wood); handle.position.set(0, 0.14, 0); g.add(handle);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.24, 12), M.dark); grip.position.set(0, -0.16, 0); g.add(grip);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.dark); knob.position.set(0, -0.31, 0); g.add(knob);
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.075); shape.quadraticCurveTo(0.14, -0.2, 0.3, -0.17); shape.quadraticCurveTo(0.355, 0, 0.3, 0.17); shape.quadraticCurveTo(0.14, 0.2, 0, 0.075); shape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 });
    bladeGeo.translate(0, 0, -0.011);
    bladeGeo.rotateY(Math.PI / 2); // 날이 앞쪽(-Z)으로 뻗게
    const blade = new THREE.Mesh(bladeGeo, toolMat(0xd5dde6, { rough: 0.2, metal: 0.95 })); blade.position.set(0, 0.56, 0); g.add(blade);
    const poll = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.08), M.dark); poll.position.set(0, 0.56, 0.05); g.add(poll);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12), M.dark); collar.position.set(0, 0.56, 0.0); g.add(collar);
    add('axe', g);
  }
  // ⚔️ 광선검 — 은색 힐트 + 발광 블레이드 + 부드러운 네온 글로우
  {
    const g = new THREE.Group();
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.3, 12), toolMat(0xcfd6e0, { rough: 0.22, metal: 0.95 })); hilt.position.set(0, -0.02, 0); g.add(hilt);
    for (const y of [-0.12, -0.03, 0.06]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.025, 12), M.black); ring.position.set(0, y, 0); g.add(ring); }
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.03, 0.05, 12), M.dark); emitter.position.set(0, 0.15, 0); g.add(emitter);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xdffbff, toneMapped: false });
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.2, 10), coreMat); blade.position.set(0, 0.17 + 0.6, 0); g.add(blade);
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x62e6ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 1.26, 12, 1, true), glowMat); glow.position.set(0, 0.19 + 0.6, 0); g.add(glow);
    const glow2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 1.3, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x3fb8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow2.position.set(0, 0.2 + 0.6, 0); g.add(glow2);
    g.userData.saber = { core: blade, glow, glow2, coreMat, glowMat };
    add('lightsaber', g);
  }
  // ⚒️ 철퇴 — 나무 손잡이 + 가시 돋은 강철 공 머리
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.86, 12), M.wood); handle.position.set(0, 0.14, 0); g.add(handle);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.042, 0.22, 12), M.dark); grip.position.set(0, -0.14, 0); g.add(grip);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), M.steel); pommel.position.set(0, -0.3, 0); g.add(pommel);
    const head = new THREE.Group(); head.position.set(0, 0.56, 0); g.add(head);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), toolMat(0x9aa4b0, { rough: 0.26, metal: 0.95 })); head.add(ball);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.07, 12), M.dark); collar.position.y = -0.14; head.add(collar);
    const spikeGeo = new THREE.ConeGeometry(0.036, 0.15, 6);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const sp = new THREE.Mesh(spikeGeo, M.steel); sp.position.set(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14); sp.rotation.z = -Math.cos(a) * 1.57; sp.rotation.x = Math.sin(a) * 1.57; head.add(sp); }
    for (const sx of [-1, 1]) { const sp = new THREE.Mesh(spikeGeo, M.steel); sp.position.set(sx * 0.14, 0, 0); sp.rotation.z = sx * 1.57; head.add(sp); }
    const top = new THREE.Mesh(spikeGeo, M.steel); top.position.y = 0.14; head.add(top);
    add('mace', g);
  }
  // 💢 기관단총 — 콤팩트 바디 + 짧은 총열 + 탄창 · 도트 사이트
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.095, 0.32), M.black); body.position.set(0, 0, 0.02); g.add(body);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.032, 0.26), M.dark); upper.position.set(0, 0.062, -0.01); g.add(upper);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.015, 0.26), M.steel); rail.position.set(0, 0.085, -0.02); g.add(rail);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.05, 0.06), M.dark); sight.position.set(0, 0.118, 0.03); g.add(sight);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.01, 10), new THREE.MeshBasicMaterial({ color: 0xff5a3a, toneMapped: false })); dot.position.set(0, 0.12, 0.061); g.add(dot);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 10), M.steel); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, -0.24); g.add(barrel);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.05, 10), M.black); muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, 0.03, -0.35); g.add(muzzle);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.19, 0.05), M.dark); mag.position.set(0, -0.125, -0.02); mag.rotation.x = 0.14; g.add(mag);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.055), M.black); grip.position.set(0, -0.095, 0.125); grip.rotation.x = -0.28; g.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.075, 0.16), M.dark); stock.position.set(0, -0.005, 0.255); g.add(stock);
    const stockPad = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.095, 0.025), M.black); stockPad.position.set(0, -0.01, 0.34); g.add(stockPad);
    add('smg', g);
  }
  // 🛞 미니건 — 회전하는 6총열 다발 + 탄통 + 묵직한 하우징
  {
    const g = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.32), M.dark); housing.position.set(0, 0.0, 0.08); g.add(housing);
    const topGrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.2), M.black); topGrip.position.set(0, 0.1, 0.12); g.add(topGrip);
    const rearGrip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.055), M.black); rearGrip.position.set(0, -0.02, 0.27); rearGrip.rotation.x = -0.2; g.add(rearGrip);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.18, 16), M.green); drum.rotation.z = Math.PI / 2; drum.position.set(0.12, -0.07, 0.08); g.add(drum);
    const barrels = new THREE.Group(); barrels.position.set(0, 0.02, -0.1); g.add(barrels);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.66, 8), M.steel); b.rotation.x = Math.PI / 2; b.position.set(Math.cos(a) * 0.046, Math.sin(a) * 0.046, -0.33); barrels.add(b);
    }
    const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 16), M.dark); clampRing.position.set(0, 0.02, -0.42); g.add(clampRing);
    const clampRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 16), M.dark); clampRing2.position.set(0, 0.02, -0.1); g.add(clampRing2);
    const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 6, 16), toolMat(0x8a94a0, { rough: 0.3, metal: 0.9 })); muzzleRing.position.set(0, 0.02, -0.64); g.add(muzzleRing);
    g.userData.spin = [barrels];
    add('minigun', g);
  }
  // 🎳 유탄발사기 — 굵은 총열 + 원통형 드럼 탄창 + 개머리판
  {
    const g = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.34, 16), M.green); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, -0.2); g.add(barrel);
    const flair = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.066, 0.07, 16), M.dark); flair.rotation.x = Math.PI / 2; flair.position.set(0, 0.03, -0.39); g.add(flair);
    const bore = new THREE.Mesh(new THREE.CircleGeometry(0.058, 16), M.black); bore.position.set(0, 0.03, -0.425); bore.rotation.y = Math.PI; g.add(bore);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.15, 14), M.dark); drum.rotation.x = Math.PI / 2; drum.position.set(0, -0.02, 0.04); g.add(drum);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const round = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), M.steel); round.rotation.x = Math.PI / 2; round.position.set(Math.cos(a) * 0.052, Math.sin(a) * 0.052, 0.04); drum.add(round); }
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.26), M.green); body.position.set(0, 0.01, 0.16); g.add(body);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.06), M.black); grip.position.set(0, -0.1, 0.16); grip.rotation.x = -0.3; g.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.28), M.green); stock.position.set(0, -0.02, 0.42); g.add(stock);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.12, 0.03), M.black); pad.position.set(0, -0.02, 0.57); g.add(pad);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.1), M.black); sight.position.set(0, 0.1, 0.1); g.add(sight);
    add('glauncher', g);
  }
  // 🔮 플라즈마 캐논 — 발광 코일 링 + 에너지 코어
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.1, 0.46), M.white); body.position.set(0, 0.0, 0.04); g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.3), M.dark); top.position.set(0, 0.065, 0.0); g.add(top);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.36, 12), new THREE.MeshBasicMaterial({ color: 0xaef6ff, toneMapped: false })); core.rotation.x = Math.PI / 2; core.position.set(0, 0.01, -0.32); g.add(core);
    const coilMat = new THREE.MeshStandardMaterial({ color: 0x62e6ff, roughness: 0.25, metalness: 0.4, emissive: 0x2ab8e6, emissiveIntensity: 1.4 });
    const coils = [];
    for (const z of [-0.16, -0.26, -0.36, -0.46]) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 18), coilMat); c.position.set(0, 0.01, z); g.add(c); coils.push(c); }
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.036, 0.08, 14), M.dark); nozzle.rotation.x = Math.PI / 2; nozzle.position.set(0, 0.01, -0.5); g.add(nozzle);
    for (const sx of [-1, 1]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), M.purple); cap.position.set(sx * 0.045, 0.03, 0.1); g.add(cap); }
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.06), M.black); grip.position.set(0, -0.1, 0.18); grip.rotation.x = -0.3; g.add(grip);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.1, 0.3), M.dark); stock.position.set(0, -0.02, 0.42); g.add(stock);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.034, 14), new THREE.MeshBasicMaterial({ color: 0xdffbff, toneMapped: false })); lens.position.set(0, 0.01, -0.541); lens.rotation.y = Math.PI; g.add(lens);
    g.userData.plasma = { coils, coilMat, core, lens };
    add('plasma', g);
  }
  // 🛩️ 공중 폭격 리모컨 — 안테나 + 빨간 신호등 비콘 + 발사 버튼
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), M.white); hand.scale.set(1, 0.85, 1.15); hand.position.set(0, -0.05, 0.09); g.add(hand);
    const dev = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.085, 0.2), M.dark); dev.position.set(0, 0.05, -0.04); g.add(dev);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), M.red); tube.rotation.x = Math.PI / 2; tube.position.set(-0.055, 0.09, -0.13); g.add(tube);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.028, 12), M.red); btn.position.set(0.02, 0.1, -0.01); g.add(btn);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6), M.steel); ant.position.set(0.045, 0.2, 0.04); g.add(ant);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff4a3a, toneMapped: false });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), beaconMat); beacon.position.set(0.045, 0.33, 0.04); g.add(beacon);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.position.copy(beacon.position); g.add(glow);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.008), new THREE.MeshBasicMaterial({ color: 0x8dff6a, toneMapped: false })); led.position.set(0.02, 0.075, 0.062); g.add(led);
    g.userData.beacon = { beacon, glow, beaconMat, led };
    add('airstrike', g);
  }
  // 📟 C4 원격폭탄 — 송신기(안테나·화면·기폭 버튼)
  {
    const g = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), M.white); hand.scale.set(1.05, 0.9, 1.1); hand.position.set(0.02, -0.05, 0.11); g.add(hand);
    const det = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.13, 0.04), M.dark); det.position.set(0, 0.04, 0); g.add(det);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.035, 0.01), new THREE.MeshBasicMaterial({ color: 0x8dff6a, toneMapped: false })); screen.position.set(0, 0.075, 0.022); g.add(screen);
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 12), M.red); btn.rotation.x = Math.PI / 2; btn.position.set(0, 0.01, 0.026); g.add(btn);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), M.steel); ant.position.set(0.03, 0.18, 0); g.add(ant);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false })); led.position.set(-0.028, 0.09, 0.022); g.add(led);
    g.userData.c4 = { led, screen };
    add('c4', g);
  }
  // 💊 v12: 히어로 알약 — 반짝이는 붉은/황금 캡슐 (손에 들고 있음)
  {
    const g = new THREE.Group();
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.25, metalness: 0.25, emissive: 0x6a0d12, emissiveIntensity: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.22, metalness: 0.75, emissive: 0x6a4a00, emissiveIntensity: 0.7 });
    const half1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.1, 6, 12), capMat); half1.position.set(0, 0.02, 0); half1.rotation.z = 0.5; g.add(half1);
    const half2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), goldMat); half2.position.set(0.038, 0.072, 0); half2.rotation.z = 0.5; g.add(half2);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.position.set(0.02, 0.04, 0); g.add(glow);
    g.userData.heroPill = { glow };
    add('hero_pill', g);
  }
  // ═══════════ v16: ⚔️🏰 중세시대 무기 11종 ═══════════
  const leatherM = toolMat(0x4a2f1c, { rough: 0.85, metal: 0.05 });
  const bladeM = toolMat(0xd9e0e8, { rough: 0.2, metal: 0.95 });
  const goldM = toolMat(0xe6b84a, { rough: 0.25, metal: 0.88, emissive: 0x3a2600, emissiveIntensity: 0.45 });
  const rubberM = toolMat(0x3a2a22, { rough: 0.9, metal: 0.02 });
  const clothRedM = toolMat(0xb3282e, { rough: 0.85, metal: 0.02 });
  const stringM = toolMat(0xd8d2c0, { rough: 0.7, metal: 0.05 });
  // 🗡️ 중세시대 검 — 강철 롱소드 + 크로스가드 + 가죽 손잡이 + 금색 폼멜 (칼끝 −Z)
  {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.022, 0.86), bladeM); blade.position.set(0, 0, -0.5); g.add(blade);
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.027, 0.68), M.dark); fuller.position.set(0, 0, -0.48); g.add(fuller);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.006, 0.86), toolMat(0xf2f7fc, { rough: 0.12, metal: 0.9 })); edge.position.set(0, 0.013, -0.5); g.add(edge);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.16, 4), bladeM); tip.rotation.set(-Math.PI / 2, Math.PI / 4, 0); tip.scale.set(1, 1, 0.36); tip.position.set(0, 0, -1.0); g.add(tip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.042, 0.046), goldM); guard.position.set(0, 0, -0.06); g.add(guard);
    for (const sx of [-1, 1]) { const gt = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), goldM); gt.position.set(sx * 0.13, 0, -0.06); g.add(gt); }
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.027, 0.2, 10), leatherM); grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, 0.075); g.add(grip);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), goldM); pommel.position.set(0, 0, 0.185); g.add(pommel);
    g.userData.swordParts = { blade, guard, grip, pommel };
    add('medieval_sword', g);
  }
  // ⚔️ 대검 — 넓고 긴 양손 강철 칼날 + 거대한 크로스가드 + 긴 손잡이
  {
    const g = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.032, 1.2), bladeM); blade.position.set(0, 0, -0.7); g.add(blade);
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.038, 0.95), M.dark); fuller.position.set(0, 0, -0.68); g.add(fuller);
    for (const sx of [-1, 1]) { const ed = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.036, 1.18), toolMat(0xf2f7fc, { rough: 0.12, metal: 0.9 })); ed.position.set(sx * 0.058, 0, -0.7); g.add(ed); }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.083, 0.26, 4), bladeM); tip.rotation.set(-Math.PI / 2, Math.PI / 4, 0); tip.scale.set(1, 1, 0.38); tip.position.set(0, 0, -1.43); g.add(tip);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.062), goldM); guard.position.set(0, 0, -0.08); g.add(guard);
    for (const sx of [-1, 1]) { const gt = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 6), goldM); gt.position.set(sx * 0.25, 0, -0.08); gt.rotation.z = sx * -Math.PI / 2; g.add(gt); }
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.4, 12), leatherM); grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, 0.14); g.add(grip);
    for (const z of [0.0, 0.14, 0.28]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.008, 6, 14), goldM); ring.position.set(0, 0, z); g.add(ring); }
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), goldM); pommel.position.set(0, 0, 0.36); g.add(pommel);
    add('greatsword', g);
  }
  // ⚒️ 전투 해머(워해머) — 긴 장대 + 사각 대형 강철 망치머리 + 뾰족 못 + 창끝
  {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 1.12, 12), M.wood); shaft.position.set(0, 0.28, 0); g.add(shaft);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.046, 0.26, 12), leatherM); grip.position.set(0, -0.14, 0); g.add(grip);
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.steel); pommel.position.set(0, -0.3, 0); g.add(pommel);
    const head = new THREE.Group(); head.position.set(0, 0.78, 0); g.add(head);
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.44), toolMat(0x8e98a4, { rough: 0.3, metal: 0.95 })); head.add(block);
    for (const z of [-0.16, 0.16]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.25, 0.055), goldM); band.position.set(0, 0, z); head.add(band); }
    for (const sz of [-1, 1]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 4), M.steel); spike.position.set(0, 0, sz * 0.3); spike.rotation.x = sz * Math.PI / 2; spike.rotation.y = Math.PI / 4; head.add(spike);
      for (const sy of [-1, 1]) { const s2 = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 4), M.steel); s2.position.set(0, sy * 0.155, sz * 0.12); s2.rotation.x = sy > 0 ? 0 : Math.PI; head.add(s2); }
    }
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 6), M.steel); top.position.set(0, 0.21, 0); head.add(top);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), M.dark); collar.position.y = -0.16; head.add(collar);
    add('warhammer', g);
  }
  // 🔪 카람빗 — 손가락 링 + 짧은 손잡이 + 휘어든 발톱 날 (역수 그립)
  {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.014, 8, 18), M.dark); ring.position.set(0, -0.03, 0.17); ring.rotation.x = 0.2; g.add(ring);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.17, 10), leatherM); handle.rotation.x = Math.PI / 2; handle.position.set(0, -0.012, 0.07); g.add(handle);
    for (const z of [0.02, 0.06, 0.1]) { const gr = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 12), M.steel); gr.position.set(0, -0.012, z); g.add(gr); }
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.013, 0.17), bladeM); b1.position.set(0, 0.0, -0.1); b1.rotation.x = 0.22; g.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.14), bladeM); b2.position.set(0, 0.055, -0.24); b2.rotation.x = -0.95; g.add(b2);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.11, 4), bladeM); tip.position.set(0, 0.125, -0.27); tip.rotation.x = -2.4; g.add(tip);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.005, 0.17), toolMat(0xf2f7fc, { rough: 0.12, metal: 0.9 })); edge.position.set(0, 0.012, -0.1); edge.rotation.x = 0.22; g.add(edge);
    add('karambit', g);
  }
  // 🦋 발리송(나비칼) — 두 조각 손잡이(플립) + 나비칼 날
  {
    const g = new THREE.Group();
    const hMatA = toolMat(0x2a313c, { rough: 0.35, metal: 0.5 });
    const hMatB = toolMat(0xc9a038, { rough: 0.3, metal: 0.8 });
    const hL = new THREE.Group(); hL.position.set(-0.014, 0, 0); g.add(hL);
    const hR = new THREE.Group(); hR.position.set(0.014, 0, 0); g.add(hR);
    const bL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.21), hMatA); bL.position.set(0, 0, 0.105); hL.add(bL);
    const bR = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.21), hMatB); bR.position.set(0, 0, 0.105); hR.add(bR);
    for (const z of [0.03, 0.12, 0.2]) { const sl = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.008, 0.022), M.black); sl.position.set(0, 0.012, z); hL.add(sl); }
    const blade = new THREE.Group(); g.add(blade);
    const bd = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.009, 0.26), bladeM); bd.position.set(0, 0, -0.13); blade.add(bd);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.1, 4), bladeM); tip.position.set(0, 0, -0.31); tip.rotation.set(-Math.PI / 2, Math.PI / 4, 0); tip.scale.set(1, 1, 0.36); blade.add(tip);
    { const pv = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.052, 10), M.steel); pv.rotation.z = Math.PI / 2; pv.position.set(0, 0, 0.0); g.add(pv); }
    g.userData.butterfly = { handleL: hL, handleR: hR, blade };
    add('balisong', g);
  }
  // ✨ X칼리버 — 황금 성검 + 빛나는 칼날 + 오라 + 보석
  {
    const g = new THREE.Group();
    const excMat = new THREE.MeshStandardMaterial({ color: 0xffe08a, roughness: 0.16, metalness: 0.85, emissive: 0xffc23a, emissiveIntensity: 1.0, envMapIntensity: 1.4 });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.026, 0.98), excMat); blade.position.set(0, 0, -0.56); g.add(blade);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.2, 4), excMat); tip.rotation.set(-Math.PI / 2, Math.PI / 4, 0); tip.scale.set(1, 1, 0.36); tip.position.set(0, 0, -1.15); g.add(tip);
    const auraMat = new THREE.MeshBasicMaterial({ color: 0xffd45a, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const aura = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 1.22), auraMat); aura.position.set(0, 0, -0.62); g.add(aura);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.008, 0.98), new THREE.MeshBasicMaterial({ color: 0xfff6d0, toneMapped: false })); edge.position.set(0, 0.016, -0.56); g.add(edge);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.055, 0.06), goldM); guard.position.set(0, 0, -0.06); g.add(guard);
    for (const sx of [-1, 1]) { const wing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.05), goldM); wing.position.set(sx * 0.22, 0.03, -0.06); wing.rotation.z = sx * 0.5; g.add(wing); }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), new THREE.MeshStandardMaterial({ color: 0x7fe8ff, roughness: 0.15, metalness: 0.3, emissive: 0x2a9ec4, emissiveIntensity: 1.1 })); gem.position.set(0, 0, -0.05); gem.scale.set(1, 1.2, 0.6); g.add(gem);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 12), toolMat(0x1f3f8a, { rough: 0.75, metal: 0.1 })); grip.rotation.x = Math.PI / 2; grip.position.set(0, 0, 0.09); g.add(grip);
    for (const z of [0.0, 0.09, 0.18]) { const rg = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 6, 14), goldM); rg.position.set(0, 0, z); g.add(rg); }
    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), goldM); pommel.position.set(0, 0, 0.225); g.add(pommel);
    g.userData.excalibur = { aura, auraMat, excMat, edge };
    add('excalibur', g);
  }
  // 🪨 새총 — Y자 나무 + 고무줄 두 줄 + 가죽 주머니 (정면 −Z)
  {
    const g = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 0.24, 10), M.wood); handle.rotation.x = Math.PI / 2; handle.position.set(0, -0.02, 0.11); g.add(handle);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.1, 10), leatherM); wrap.rotation.x = Math.PI / 2; wrap.position.set(0, -0.02, 0.15); g.add(wrap);
    g.add(rod(M.wood, 0.028, 0.022, [0, 0.0, 0.0], [-0.085, 0.085, -0.16]));
    g.add(rod(M.wood, 0.028, 0.022, [0, 0.0, 0.0], [0.085, 0.085, -0.16]));
    g.add(rod(rubberM, 0.008, 0.008, [-0.085, 0.085, -0.16], [0, 0.075, -0.02]));
    g.add(rod(rubberM, 0.008, 0.008, [0.085, 0.085, -0.16], [0, 0.075, -0.02]));
    const pouch = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), leatherM); pouch.position.set(0, 0.075, -0.02); pouch.scale.set(1.1, 0.85, 0.55); g.add(pouch);
    const shot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.steel); shot.position.set(0, 0.075, -0.035); g.add(shot);
    g.userData.slingshot = { pouch, shot };
    add('slingshot', g);
  }
  // 🏹 활 — 목재 곡궁(위아래 3마디) + 시위 + 화살
  {
    const g = new THREE.Group();
    const up2 = [0, 0.3, -0.14], up3 = [0, 0.52, -0.06];
    g.add(rod(M.wood, 0.026, 0.024, [0, 0.0, 0.0], up2)); g.add(rod(M.wood, 0.024, 0.018, up2, up3));
    g.add(rod(M.wood, 0.026, 0.024, [0, 0.0, 0.0], [0, -0.3, -0.14])); g.add(rod(M.wood, 0.024, 0.018, [0, -0.3, -0.14], [0, -0.52, -0.06]));
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.035, 0.16, 10), leatherM); grip.position.set(0, 0, 0.0); g.add(grip);
    for (const wy of [0.52, -0.52]) { const tipc = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6), goldM); tipc.position.set(0, wy + Math.sign(wy) * 0.05, -0.06); tipc.rotation.x = Math.sign(wy) * -0.25; g.add(tipc); }
    g.add(rod(stringM, 0.006, 0.006, [0, 0.57, -0.06], [0, 0.02, 0.02]));
    g.add(rod(stringM, 0.006, 0.006, [0, -0.57, -0.06], [0, -0.02, 0.02]));
    const arrow = new THREE.Group(); g.add(arrow);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.76, 8), M.wood); shaft.rotation.x = Math.PI / 2; shaft.position.set(0.025, 0.0, -0.34); arrow.add(shaft);
    const ahead = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.08, 4), M.steel); ahead.rotation.set(-Math.PI / 2, 0, 0); ahead.position.set(0.025, 0, -0.76); arrow.add(ahead);
    for (const a of [0.5, 2.0, 3.7, 5.2]) { const fl = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.11), clothRedM); fl.position.set(0.025 + Math.cos(a) * 0.028, Math.sin(a) * 0.028, 0.0); fl.rotation.z = a; arrow.add(fl); }
    g.userData.bow = { arrow, nock: [0, 0, 0.02] };
    add('bow', g);
  }
  // 🎯 석궁 — 나무 개머리판 + 강철 활채(prod) + 시위 + 볼트 + 방아쇠
  {
    const g = new THREE.Group();
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.72), M.wood); stock.position.set(0, -0.02, 0.04); g.add(stock);
    const stockTop = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.03, 0.6), M.dark); stockTop.position.set(0, 0.035, -0.02); g.add(stockTop);
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.13, 0.08), M.wood); butt.position.set(0, -0.055, 0.42); butt.rotation.x = 0.25; g.add(butt);
    g.add(rod(toolMat(0x9aa4b0, { rough: 0.28, metal: 0.92 }), 0.03, 0.02, [0, 0.0, -0.3], [-0.26, 0.0, -0.2]));
    g.add(rod(toolMat(0x9aa4b0, { rough: 0.28, metal: 0.92 }), 0.03, 0.02, [0, 0.0, -0.3], [0.26, 0.0, -0.2]));
    for (const sx of [-1, 1]) { const cap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), goldM); cap.position.set(sx * 0.27, 0, -0.195); g.add(cap); }
    g.add(rod(stringM, 0.006, 0.006, [-0.27, 0.0, -0.195], [0, 0.045, 0.06]));
    g.add(rod(stringM, 0.006, 0.006, [0.27, 0.0, -0.195], [0, 0.045, 0.06]));
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), M.wood); bolt.rotation.x = Math.PI / 2; bolt.position.set(0, 0.06, -0.14); g.add(bolt);
    const bhead = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), M.steel); bhead.rotation.set(-Math.PI / 2, 0, 0); bhead.position.set(0, 0.06, -0.4); g.add(bhead);
    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.03), M.dark); trigger.position.set(0, -0.085, 0.14); trigger.rotation.x = 0.35; g.add(trigger);
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 14, Math.PI), M.steel); stirrup.position.set(0, -0.06, -0.34); stirrup.rotation.set(0.2, 0, Math.PI); g.add(stirrup);
    g.userData.crossbow = { bolt };
    add('crossbow', g);
  }
  // 📌 네일건 — 노란 공업용 타정기: 바디 + 손잡이 + 못 탄창 + 노즐
  {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, 0.3), M.yellow); body.position.set(0, 0.01, -0.02); g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.24), M.black); top.position.set(0, 0.085, -0.02); g.add(top);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.12), M.dark); nose.position.set(0, 0.0, -0.22); g.add(nose);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.06, 10), M.steel); muzzle.rotation.x = Math.PI / 2; muzzle.position.set(0, 0.0, -0.3); g.add(muzzle);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.07), M.black); grip.position.set(0, -0.11, 0.1); grip.rotation.x = -0.25; g.add(grip);
    const trig = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.03), M.steel); trig.position.set(0, -0.055, 0.03); g.add(trig);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.16), M.dark); mag.position.set(0, 0.1, 0.08); mag.rotation.x = 0.12; g.add(mag);
    for (let i = 0; i < 4; i++) { const nl = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 6), M.steel); nl.position.set(0, 0.115 + i * 0.004, 0.02 + i * 0.018); nl.rotation.x = Math.PI / 2 - 0.12; g.add(nl); }
    const air = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 10), M.green); air.position.set(0, -0.03, 0.2); air.rotation.x = Math.PI / 2; g.add(air);
    g.userData.nailgun = { body };
    add('nailgun', g);
  }
  // 🔫 리볼버 — 총열 + 회전하는 6발 실린더 + 프레임 + 나무 그립 + 해머
  {
    const g = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 12), toolMat(0x9aa4b0, { rough: 0.25, metal: 0.92 })); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.05, -0.36); g.add(barrel);
    const rod2 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.3, 8), M.dark); rod2.rotation.x = Math.PI / 2; rod2.position.set(0, 0.026, -0.35); g.add(rod2);
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.035, 0.03), M.steel); frontSight.position.set(0, 0.085, -0.5); g.add(frontSight);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.2), toolMat(0x8a94a0, { rough: 0.28, metal: 0.9 })); frame.position.set(0, 0.035, -0.06); g.add(frame);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.14, 16), toolMat(0x9aa4b0, { rough: 0.25, metal: 0.92 })); cyl.rotation.x = Math.PI / 2; cyl.position.set(0, 0.05, -0.15); g.add(cyl);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.15, 8), M.black); ch.rotation.x = Math.PI / 2; ch.position.set(Math.cos(a) * 0.038, 0.05 + Math.sin(a) * 0.038, -0.15); g.add(ch); }
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.17, 0.075), toolMat(0x6b3f22, { rough: 0.7, metal: 0.05 })); grip.position.set(0, -0.085, 0.09); grip.rotation.x = -0.34; g.add(grip);
    const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.07, 0.03), M.dark); hammer.position.set(0, 0.095, 0.045); hammer.rotation.x = 0.35; g.add(hammer);
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.009, 6, 14, Math.PI), M.steel); guard.position.set(0, -0.02, 0.012); guard.rotation.set(Math.PI / 2, 0, Math.PI); g.add(guard);
    const trig = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.05, 0.022), M.dark); trig.position.set(0, -0.028, 0.02); trig.rotation.x = 0.3; g.add(trig);
    g.userData.revolver = { cyl };
    add('revolver', g);
  }
  return models;
}

// v8 신규 무기 공통 연출 (전기톱 체인·미니건 총열·광선검 험·플라즈마 코일·비콘 깜빡임)
function animateToolExtras(m, tool, dt, time, firing, spin = 0) {
  if (tool === 'minigun' && m.userData.spin) m.userData.spin[0].rotation.z += dt * (5 + (spin || (firing ? 1 : 0)) * 48);
  if (tool === 'chainsaw' && m.userData.chainTex) m.userData.chainTex.offset.y -= dt * (firing ? 7.5 : 0.9);
  if (tool === 'lightsaber' && m.userData.saber) {
    const s = m.userData.saber; const fl = 1 + Math.sin(time * 31) * 0.04 + Math.sin(time * 7.3) * 0.03;
    s.glow.scale.set(fl, 1, fl); s.glowMat.opacity = 0.36 + Math.sin(time * 23) * 0.05;
  }
  if (tool === 'plasma' && m.userData.plasma) {
    const p = m.userData.plasma; const pu = 0.75 + Math.sin(time * 8) * 0.35;
    p.coilMat.emissiveIntensity = 0.9 + pu * 0.9; p.core.scale.set(1 + pu * 0.08, 1, 1 + pu * 0.08);
  }
  if (tool === 'airstrike' && m.userData.beacon) {
    const b = m.userData.beacon; const bl = (time * 2.4) % 1 < 0.5;
    b.beaconMat.color.setHex(bl ? 0xff5a44 : 0x551510); b.glow.visible = bl;
  }
  if (tool === 'c4' && m.userData.c4) {
    const c = m.userData.c4; c.led.visible = (time * 3) % 1 < 0.5; c.screen.material.color.setHex(c.led.visible ? 0x8dff6a : 0x2a4a20);
  }
  // v16: X칼리버 발광 오라 펄스 · 리볼버 실린더 회전 · 새총 쇠구슬 표시
  if (tool === 'excalibur' && m.userData.excalibur) {
    const e = m.userData.excalibur; const pu = 0.5 + 0.5 * Math.sin(time * 6.2);
    e.excMat.emissiveIntensity = 0.85 + pu * 0.55;
    e.auraMat.opacity = 0.2 + pu * 0.16;
    const sc = 1 + pu * 0.08; e.aura.scale.set(sc, sc, 1 + pu * 0.015);
  }
  if (tool === 'revolver' && m.userData.revolver) { if (firing) m.userData.revolver.cyl.rotation.z += dt * 22; }
  if (tool === 'slingshot' && m.userData.slingshot) { m.userData.slingshot.shot.visible = !firing; }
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
      chainsaw: [0.12, 0.18, 0.08], axe: [0.52, 0.18, -0.42], lightsaber: [0.34, 0.2, -0.5], mace: [0.5, 0.2, -0.42],
      smg: [0.02, 0.08, 0], minigun: [0.02, 0.08, 0], glauncher: [0.02, 0.08, 0], plasma: [0.02, 0.08, 0],
      airstrike: [0.1, 0.22, 0.05], c4: [0.08, 0.2, 0.05], hero_pill: [0.08, 0.2, 0.05],
      // v16: 중세시대 무기 11종
      medieval_sword: [0.35, 0.2, -0.55], greatsword: [0.42, 0.2, -0.6], warhammer: [0.55, 0.15, -0.35],
      karambit: [0.3, 0.22, -0.5], balisong: [0.3, 0.22, -0.5], excalibur: [0.36, 0.2, -0.58],
      slingshot: [0.05, 0.12, 0.05], bow: [0.02, 0.16, 0.12], crossbow: [0.02, 0.1, 0.02],
      nailgun: [0.02, 0.08, 0], revolver: [0.02, 0.08, 0],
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
    const dur = { swing: 0.24, chop: 0.32, sweep: 0.28, recoil: 0.26, kickback: 0.16, launch: 0.34, throw: 0.3, place: 0.22, cast: 0.32, slash: 0.22, heal: 0.3, push: 0.26, reach: 0.22, grind: 0.14, flip: 0.34 }[type] || 0.25;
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

  // v10: scale(크기) · dur(지속시간) · alpha(밝기) 를 무기별로 조절할 수 있게 확장 — 미니건 연사의 눈부심·렉 완화
  muzzleFlash(scale = 1, dur = 0.07, alpha = 1) {
    this.muzzleSprite.visible = true;
    this.muzzleSprite.material.opacity = alpha;
    this._flashScale = scale; this._flashDur = Math.max(0.01, dur); this._flashA = alpha;
    this.muzzleSprite.scale.setScalar(0.45 * scale);
    this.muzzleSprite.material.rotation = Math.random() * 6;
    this._flashT = this._flashDur;
  }

  muzzleWorld(out = new THREE.Vector3()) {
    const m = this.models[this.tool];
    if (!m) return this.camera.getWorldPosition(out);
    out.set(0, 0.05, -0.45);
    m.updateWorldMatrix(true, false);
    return m.localToWorld(out);
  }

  update(dt, { firing = false, dragging = false, ads = 0, spin = 0 } = {}) {
    this.time += dt;
    const m = this.models[this.tool];
    if (!m) return;
    const base = this.basePos;
    const ad = Math.max(0, Math.min(1, ads || 0));
    const adsE = ad * ad * (3 - 2 * ad); // v17: smoothstep — 조준 진입/복귀 시 자세가 매끈하게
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
    if (this.tool === 'crossbow' && adsE > 0) {
      // v17: 석궁 ADS 정렬 — 기본 사선 그립(회전)을 시선 축(-Z)에 나란히 맞춰 볼트·활채가 화면 중앙 조준선 앞으로 곧게 향하게
      rot[0] *= (1 - adsE); rot[1] *= (1 - adsE); rot[2] *= (1 - adsE);
    }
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
      } else if (A.type === 'grind') {
        // 전기톱: 앞으로 밀어내며 잔근 잔근 진동
        pos[2] -= 0.07 + Math.sin(this.time * 64) * 0.012; pos[1] += Math.sin(this.time * 51) * 0.008; rot[0] += Math.sin(this.time * 47) * 0.02; rot[2] += 0.05;
      } else if (A.type === 'flip') {
        // v16: 발리송 나비칼 플립 — 두 손잡이 짝이 팔랑 열렸다 닫힌다
        const e = Math.sin(Math.min(1, k) * Math.PI);
        if (m.userData.butterfly) { m.userData.butterfly.handleL.rotation.y = e * 2.3; m.userData.butterfly.handleR.rotation.y = -e * 2.3; m.userData.butterfly.blade.rotation.y = e * 0.9; }
        rot[0] = baseRot[0] - e * 0.34; rot[2] = baseRot[2] + e * 0.25;
      }
    }
    if (this.tool === 'crossbow' && adsE > 0) {
      // v17: 석궁 ADS — 모델을 화면 중앙으로 끌어올려 볼트 끝이 크로스헤어(가늠자) 바로 아래에 오도록 정렬
      pos[0] += -0.012 * adsE; pos[1] += 0.135 * adsE;
    }
    if (this.tool === 'blackhole' && m.userData.spin) {
      m.userData.spin[0].rotation.z += dt * 6; m.userData.spin[1].rotation.z -= dt * 4;
    }
    if (this.tool === 'shuriken' && m.children[0]) m.rotation.z += dt * 0.8;
    animateToolExtras(m, this.tool, dt, this.time, firing, spin);
    m.rotation.set(rot[0], rot[1], rot[2]);
    const gunLike = ['gun', 'ar', 'railgun', 'sniper', 'rocket', 'taser', 'freeze', 'flame', 'smg', 'minigun', 'glauncher', 'plasma', 'nailgun', 'revolver'].includes(this.tool);
    if (!gunLike) m.position.set(pos[0], pos[1], pos[2]);
    else m.position.set(((this.tool === 'gun' || this.tool === 'ar' || this.tool === 'sniper' || this.tool === 'smg' || this.tool === 'minigun' || this.tool === 'glauncher' || this.tool === 'plasma' || this.tool === 'nailgun' || this.tool === 'revolver') ? 0 : 0.02) + pos[0], 0.08 + pos[1], ((this.tool === 'gun' || this.tool === 'ar' || this.tool === 'sniper' || this.tool === 'smg' || this.tool === 'minigun' || this.tool === 'glauncher' || this.tool === 'plasma' || this.tool === 'nailgun' || this.tool === 'revolver') ? 0.05 : 0.02) + pos[2]);
    m.scale.setScalar(scale);
    if (dragging) { m.rotation.x += Math.sin(this.time * 20) * 0.03; }

    if (this._flashT > 0) {
      this._flashT -= dt;
      const dur = this._flashDur || 0.07, fs = this._flashScale ?? 1, fa = this._flashA ?? 1;
      const t = Math.max(0, this._flashT / dur);
      this.muzzleSprite.material.opacity = t * fa;
      this.muzzleSprite.scale.setScalar((0.45 + (1 - t) * 0.6) * fs * 0.8);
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

// ── v14: 3인칭 '손에 쥐기' 그립 표 ───────────────────────────
//  HandTool 루트 좌표계: −Z = 정면(조준 방향), +Y = 위. 표의 g 는 모델 로컬 좌표의 '손잡이 지점'이며
//  회전 R 뒤 p = −R·g 로 옮겨 손잡이가 정확히 손(루트 원점) 안에 들어오게 한다.
//  r 은 무기를 자연스럽게 들기 위한 자세(총열·칼날·머리 방향).
export const HAND_HOLDS = (() => {
  const T = {
    // 총기류 — 총열(−Z)을 앞으로 나란히, 손잡이가 손바닥에
    gun: { r: [0, 0, 0], g: [0, -0.10, 0.10] },
    ar: { r: [0, 0, 0], g: [0, -0.10, 0.14] },
    railgun: { r: [0, 0, 0], g: [0, -0.11, 0.13] },
    sniper: { r: [0, 0, 0], g: [0, -0.11, 0.16] },
    smg: { r: [0, 0, 0], g: [0, -0.095, 0.125] },
    minigun: { r: [0.06, 0, 0], g: [0, -0.02, 0.27] },
    glauncher: { r: [0, 0, 0], g: [0, -0.10, 0.16] },
    plasma: { r: [0, 0, 0], g: [0, -0.10, 0.18] },
    rocket: { r: [0, 0, 0], g: [0, -0.06, 0.06] },
    taser: { r: [0, 0, 0], g: [0, -0.11, 0.14] },
    freeze: { r: [0, 0, 0], g: [0, -0.10, 0.12] },
    flame: { r: [0, 0, 0], g: [0, -0.10, 0.10] },
    // 칼·톱류
    katana: { r: [0.22, 0, 0], g: [0, 0, 0.13] },        // 칼날(−Z)을 앞으로, 살짝 쳐들어
    chainsaw: { r: [0, 0, 0], g: [0, -0.03, 0.25] },     // 뒤 손잡이를 쥐고 톱날은 앞으로
    shuriken: { r: [0, 0, 0], g: [0, 0, 0.05] },
    // 둔기·도끼·광선검 (모델 손잡이는 +Y, 머리가 위) — 손잡이를 쥐고 앞-위 대각선으로
    hammer: { r: [-1.0, 0, 0], g: [0, -0.14, 0] },
    bat: { r: [-1.0, 0, 0], g: [0, -0.16, 0] },
    axe: { r: [-1.0, 0, 0], g: [0, -0.16, 0] },
    mace: { r: [-1.0, 0, 0], g: [0, -0.14, 0] },
    lightsaber: { r: [-1.1, 0, 0], g: [0, -0.02, 0] },
    // 손에 쥐는 도구·폭탄 (모델에 이미 손 모양이 포함) — 손 모양이 루트 원점에 오게
    bomb: { r: [0, 0, 0], g: [0, 0, 0] },
    dynamite: { r: [0, 0, 0], g: [0, -0.02, 0.12] },
    blackhole: { r: [0, 0, 0], g: [0, -0.1, 0.06] },
    meteor: { r: [0, 0, 0], g: [0, 0, 0.02] },
    medkit: { r: [0, 0, 0], g: [0.02, -0.06, 0.12] },
    airstrike: { r: [0, 0, 0], g: [0, -0.05, 0.09] },
    c4: { r: [0, 0, 0], g: [0.02, -0.05, 0.11] },
    hero_pill: { r: [0, 0, 0], g: [0, -0.02, 0] },
    grab: { r: [0, 0, 0], g: [0, 0, 0] },
    punch: { r: [0, 0, 0], g: [0, 0, 0.05] },
    // v16: 중세시대 무기 11종 — 검類는 칼끝(−Z), 새총·활·석궁·네일건·리볼버는 앞(−Z)으로
    medieval_sword: { r: [0.24, 0, 0], g: [0, 0, 0.12] },
    greatsword: { r: [0.3, 0, 0], g: [0, 0, 0.1] },
    warhammer: { r: [-1.0, 0, 0], g: [0, -0.16, 0] },
    karambit: { r: [0.26, 0, 0], g: [0, 0, 0.06] },
    balisong: { r: [0.26, 0, 0], g: [0, 0, 0.12] },
    excalibur: { r: [0.26, 0, 0], g: [0, 0, 0.1] },
    slingshot: { r: [0, 0, 0], g: [0, -0.02, 0.14] },
    bow: { r: [0, 0, 0], g: [0, 0, 0] },
    crossbow: { r: [0, 0, 0], g: [0, -0.05, 0.16] },
    nailgun: { r: [0, 0, 0], g: [0, -0.09, 0.1] },
    revolver: { r: [0, 0, 0], g: [0, -0.08, 0.13] },
  };
  const out = {};
  const e = new THREE.Euler(), v = new THREE.Vector3();
  for (const [id, o] of Object.entries(T)) {
    e.set(o.r[0], o.r[1], o.r[2], 'XYZ');
    v.set(o.g[0], o.g[1], o.g[2]).applyEuler(e); // R·g
    out[id] = { r: o.r, p: [-v.x, -v.y, -v.z] };
  }
  return out;
})();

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
    this.baseRot = {}; // v14: 1인칭 뷰모델 회전 대신 3인칭 손 그립(HAND_HOLDS) 사용
    for (const [id, h] of Object.entries(HAND_HOLDS)) this.baseRot[id] = h.r;
  }
  setTool(id) {
    this.tool = id; this.anim = null;
    for (const k of Object.keys(this.models)) this.models[k].visible = (k === id);
    const m = this.models[id];
    if (m) { const h = HAND_HOLDS[id]; m.position.set(h ? h.p[0] : 0, h ? h.p[1] : 0, h ? h.p[2] : 0); m.rotation.set(h ? h.r[0] : 0, h ? h.r[1] : 0, h ? h.r[2] : 0); m.scale.setScalar(1); }
  }
  trigger(type) {
    const dur = { swing: 0.24, chop: 0.32, sweep: 0.28, recoil: 0.26, kickback: 0.16, launch: 0.34, throw: 0.3, place: 0.22, cast: 0.32, slash: 0.22, heal: 0.3, push: 0.26, reach: 0.22, flip: 0.34 }[type] || 0.25;
    this.anim = { type, t: 0, dur };
  }
  update(dt, opts = {}) {
    this.time += dt;
    const m = this.models[this.tool];
    if (!m) return;
    const H = HAND_HOLDS[this.tool] || { r: [0, 0, 0], p: [0, 0, 0] };
    const baseRot = H.r; // v14: 3인칭 그립 자세
    const rot = [...baseRot];
    const pos = [...H.p]; // v14: 손잡이 그립 오프셋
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
      } else if (A.type === 'grind') {
        pos[2] -= 0.06 + Math.sin(this.time * 60) * 0.012; rot[0] += Math.sin(this.time * 45) * 0.02;
      } else if (A.type === 'flip') {
        const e = Math.sin(Math.min(1, k) * Math.PI);
        if (m.userData.butterfly) { m.userData.butterfly.handleL.rotation.y = e * 2.3; m.userData.butterfly.handleR.rotation.y = -e * 2.3; m.userData.butterfly.blade.rotation.y = e * 0.9; }
        rot[0] = baseRot[0] - e * 0.34; rot[2] = baseRot[2] + e * 0.25;
      }
    }
    if (this.tool === 'blackhole' && m.userData.spin) {
      m.userData.spin[0].rotation.z += dt * 6; m.userData.spin[1].rotation.z -= dt * 4;
    }
    animateToolExtras(m, this.tool, dt, this.time, !!opts.firing, opts.spin || 0);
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

// ══════════════════════════════════════════════════════════════════════════
// 🐱🐶 v11: 거대 고양이 · 거대 개 (거인의 집 전용) — 네 발 보행 · 먹이 물고 씹고 삼키는 모션
//   단위 모델(등판 y≈1.05 · 머리 위 y≈2.2)을 viewScale 배로 키운다 (고양이 ×7 ≈ 14m · 개 ×6.6 ≈ 13m)
// ══════════════════════════════════════════════════════════════════════════
export class PetView {
  constructor(scene, kind = 'cat') {
    this.kind = kind;
    this.scene = scene;
    const def = PET_DEFS[kind] || PET_DEFS.cat;
    this.S = def.viewScale || 7;
    this.t = 0; this.deadT = 0;
    this.root = new THREE.Group();
    const inner = new THREE.Group(); inner.scale.setScalar(this.S); this.root.add(inner);
    this.inner = inner;
    const cat = kind === 'cat';
    const fur = new THREE.MeshStandardMaterial({ color: cat ? 0xe59a42 : 0xd9a44e, roughness: 0.88 });
    const fur2 = new THREE.MeshStandardMaterial({ color: cat ? 0xf9dcae : 0xf0cf94, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: cat ? 0xb0641f : 0xa06a2c, roughness: 0.9 });
    const noseM = new THREE.MeshStandardMaterial({ color: cat ? 0xff9aa8 : 0x241b14, roughness: 0.5 });
    const black = new THREE.MeshStandardMaterial({ color: 0x1d1610, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.4 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xff8fae, roughness: 0.7 });
    const mouthMat = new THREE.MeshStandardMaterial({ color: 0x7a2230, roughness: 0.6 });

    // ── 몸통 (앞 = +Z) ──
    this.body = new THREE.Group(); this.body.position.y = 1.05; inner.add(this.body);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.95, 6, 14), fur); torso.rotation.x = Math.PI / 2; torso.position.set(0, 0.02, -0.05); torso.castShadow = true; this.body.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), fur); chest.position.set(0, 0.05, 0.52); chest.castShadow = true; this.body.add(chest);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), fur2); belly.position.set(0, -0.2, 0.05); belly.scale.set(0.95, 0.62, 1.5); this.body.add(belly);
    if (cat) {
      // 치즈 태비 — 등 위 진한 줄무늬 4줄 + 하얀 앞가슴 털
      for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.82 - (i % 2) * 0.08, 0.05, 0.13), dark); st.position.set(0, 0.42, -0.5 + i * 0.3); this.body.add(st); }
      for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.12), dark); st.position.set(sx * 0.41, 0.1, -0.2); this.body.add(st); }
      const bib = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), white); bib.position.set(0, -0.06, 0.82); bib.scale.set(0.9, 1.05, 0.55); this.body.add(bib);
    } else {
      // 골든 리트리버 — 목둘레 갈기 털 술 + 밝은 가슴 털
      for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 6), fur2); tuft.position.set(Math.sin(a) * 0.36, 0.14, 0.72 + Math.cos(a) * 0.06); tuft.rotation.x = 1.15; tuft.rotation.z = -a * 0.6; this.body.add(tuft); }
      const bib = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), fur2); bib.position.set(0, -0.08, 0.8); bib.scale.set(0.95, 1.0, 0.5); this.body.add(bib);
    }

    // ── 머리 ──
    this.head = new THREE.Group(); this.head.position.set(0, 0.46, 0.98); this.body.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 14), fur); skull.scale.set(1.05, 0.95, 1.0); skull.castShadow = true; this.head.add(skull);
    for (const sx of [-1, 1]) { const ch = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), fur2); ch.position.set(sx * 0.22, -0.12, 0.22); this.head.add(ch); }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(cat ? 0.17 : 0.23, 14, 10), fur2); muzzle.position.set(0, -0.1, 0.34); muzzle.scale.set(cat ? 1.15 : 1.0, 0.8, cat ? 0.75 : 1.2); this.head.add(muzzle);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(cat ? 0.055 : 0.08, 10, 8), noseM); nose.position.set(0, -0.05, cat ? 0.48 : 0.6); this.head.add(nose);
    // 입·어금니·턱
    this.jaw = new THREE.Group(); this.jaw.position.set(0, -0.2, 0.2); this.head.add(this.jaw);
    const jawM = new THREE.Mesh(new THREE.BoxGeometry(cat ? 0.2 : 0.26, 0.07, cat ? 0.24 : 0.34), fur2); jawM.position.set(0, -0.02, 0.2); this.jaw.add(jawM);
    const mIn = new THREE.Mesh(new THREE.BoxGeometry(cat ? 0.15 : 0.2, 0.05, 0.2), mouthMat); mIn.position.set(0, 0.015, 0.2); this.jaw.add(mIn);
    for (const sx of [-1, 1]) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(cat ? 0.026 : 0.034, cat ? 0.11 : 0.14, 6), white); fang.position.set(sx * (cat ? 0.07 : 0.09), -0.03, cat ? 0.3 : 0.36); fang.rotation.x = Math.PI; this.jaw.add(fang);
    }
    if (!cat) { const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.26), pink); tongue.position.set(0, 0.01, 0.24); this.jaw.add(tongue); }
    // 큰 눈 (흰자 + 홍채 + 동공 + 반짝임)
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group(); eye.position.set(sx * 0.18, 0.09, 0.27); eye.rotation.y = sx * 0.28; this.head.add(eye);
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), white); sclera.scale.set(0.92, 1.05, 0.62); eye.add(sclera);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), new THREE.MeshStandardMaterial({ color: cat ? 0xa7d13c : 0x6b4419, roughness: 0.35 })); iris.position.z = 0.055; iris.scale.set(0.95, 1.1, 0.5); eye.add(iris);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), black); pupil.position.z = 0.085; pupil.scale.set(cat ? 0.55 : 0.85, 1.1, 0.4); eye.add(pupil);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(0.035, 0.045, 0.112); eye.add(glint);
    }
    // 귀 — 고양이: 뾰족한 삼각귀 / 개: 쫑긋 선 오각 귀
    for (const sx of [-1, 1]) {
      const ear = new THREE.Group();
      if (cat) {
        ear.position.set(sx * 0.22, 0.34, -0.04); ear.rotation.z = -sx * 0.18; this.head.add(ear);
        const outer = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.38, 4), fur); outer.rotation.y = Math.PI / 4; outer.position.y = 0.16; outer.castShadow = true; ear.add(outer);
        const inn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 4), pink); inn.rotation.y = Math.PI / 4; inn.position.set(0, 0.13, 0.055); ear.add(inn);
      } else {
        ear.position.set(sx * 0.25, 0.26, -0.02); ear.rotation.z = -sx * 0.42; ear.rotation.x = -0.12; this.head.add(ear);
        const outer = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 5), dark); outer.position.y = 0.13; outer.scale.set(1, 1, 0.55); outer.castShadow = true; ear.add(outer);
        const inn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 5), pink); inn.position.set(0, 0.11, 0.05); inn.scale.set(1, 1, 0.5); ear.add(inn);
      }
    }
    if (cat) {
      // 이마 태비 'M' 무늬 + 수염 3쌍
      for (let i = -1; i <= 1; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.03), dark); s.position.set(i * 0.09, 0.26, 0.26 - Math.abs(i) * 0.02); s.rotation.x = -0.5; this.head.add(s); }
      for (const sx of [-1, 1]) for (let k = -1; k <= 1; k++) {
        const wk = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.016, 0.016), white); wk.position.set(sx * 0.43, -0.1 + k * 0.05, 0.32); wk.rotation.z = sx * (0.24 + k * 0.16); wk.rotation.y = sx * -0.28; this.head.add(wk);
      }
    } else {
      // 눈썹 점 (시바·리트리버 느낌)
      for (const sx of [-1, 1]) { const brow = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), fur2); brow.position.set(sx * 0.17, 0.25, 0.26); brow.scale.set(1.2, 0.7, 0.5); this.head.add(brow); }
    }

    // ── 네 다리 ──
    this.legs = [];
    const legR = cat ? 0.14 : 0.17;
    for (const [lx, lz] of [[-0.27, 0.56], [0.27, 0.56], [-0.27, -0.52], [0.27, -0.52]]) {
      const g = new THREE.Group(); g.position.set(lx, -0.1, lz); this.body.add(g);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(legR, 0.3, 4, 10), fur); upper.position.y = -0.2; upper.castShadow = true; g.add(upper);
      const lowG = new THREE.Group(); lowG.position.y = -0.46; g.add(lowG);
      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(legR * 0.82, 0.24, 4, 10), cat ? fur : fur2); lower.position.y = -0.2; lowG.add(lower);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(cat ? 0.15 : 0.17, 12, 8), cat ? white : fur2); paw.position.set(0, -0.4, 0.06); paw.scale.set(1, 0.72, 1.25); lowG.add(paw);
      this.legs.push({ g, lowG });
    }

    // ── 꼬리 (여러 마디 체인) ── 오래 흔들리는 고양이 꼬리 / 통통 흔드는 개 꼬리
    this.tail = new THREE.Group(); this.tail.position.set(0, 0.22, -0.68); this.body.add(this.tail);
    {
      let seg = this.tail;
      const nSeg = cat ? 8 : 4;
      for (let i = 0; i < nSeg; i++) {
        const g2 = new THREE.Group(); g2.position.y = i === 0 ? 0 : (cat ? 0.17 : 0.22); seg.add(g2);
        const r0 = cat ? 0.078 - i * 0.005 : 0.1 - i * 0.012;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r0 * 1.1, cat ? 0.21 : 0.28, 8), i % 2 === 0 ? fur : (cat ? dark : fur2));
        m.position.y = cat ? 0.1 : 0.14; m.castShadow = true; g2.add(m);
        if (cat) g2.rotation.x = i === 0 ? -0.55 : 0.3; else g2.rotation.x = i === 0 ? -0.95 : 0.08;
        seg = g2;
      }
      if (cat) { const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), white); tip.position.y = 0.22; seg.add(tip); }
    }

    // ── 이름표 · 체력바 ── (inner 는 이미 S 배 스케일된 월드 좌표 박스)
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const topY = box.max.y;
    this.heightH = topY;
    const nameS = makeDinoNameplate({ id: 'pet_' + kind, name: def.name, locked: false });
    const k = Math.max(1.5, this.S * 0.3) / 0.64;
    nameS.scale.set(nameS.scale.x * k, nameS.scale.y * k, 1);
    nameS.position.set(0, topY + 1.0 + nameS.scale.y / 2, 0);
    nameS.renderOrder = 4;
    this.root.add(nameS);
    this.nameSprite = nameS; this.nameTopY = nameS.position.y + nameS.scale.y / 2;
    attachPetHpBar(this);
    scene.add(this.root);
  }

  update(dt, pet) {
    this.t += dt;
    const t = this.t;
    this.root.position.set(pet.x, 0, pet.z);
    this.root.rotation.y = pet.yaw;
    const ph = pet.phase || 0;
    const run = pet.anim === 'run' ? 1 : pet.anim === 'walk' ? 0.45 : 0;
    const sw = run * 0.72;
    // 네 발 보행 — 대각선 쌍이 번갈아
    this.legs[0].g.rotation.x = Math.sin(ph) * sw;
    this.legs[3].g.rotation.x = Math.sin(ph) * sw;
    this.legs[1].g.rotation.x = Math.sin(ph + Math.PI) * sw;
    this.legs[2].g.rotation.x = Math.sin(ph + Math.PI) * sw;
    for (const l of this.legs) l.lowG.rotation.x = -Math.max(0, l.g.rotation.x) * 0.9 - run * 0.2;
    let bodyY = 1.05 + Math.abs(Math.sin(ph)) * 0.07 * run + Math.sin(t * 1.8) * 0.012;
    let pitch = Math.sin(ph * 2) * 0.03 * run;
    let headX = Math.sin(ph * 0.5) * 0.05, headZ = 0, jawX = 0.04;
    if (pet.alive) {
      if (pet.state === 'bite') {
        const k = Math.max(0, Math.min(1, (pet.biteT || 0) / 0.55));
        const dip = Math.sin(Math.min(1, k * 1.2) * Math.PI * 0.5);
        pitch = 0.34 * dip; headX = 0.62 * dip; jawX = 0.62 * Math.sin(Math.min(1, k * 1.1) * Math.PI); bodyY -= 0.12 * dip;
      } else if (pet.state === 'chew') {
        pitch = 0.12; headX = 0.42; headZ = Math.sin(t * 12) * 0.55; jawX = 0.22 + 0.3 * Math.abs(Math.sin(t * 17)); bodyY += Math.sin(t * 12) * 0.035;
      } else if (pet.state === 'swallow') {
        pitch = -0.05; headX = -0.5; headZ = 0; jawX = 0.03; bodyY += 0.06;
      }
      if (pet.hurtT > 0) headZ += Math.sin(t * 60) * 0.1 * pet.hurtT;
    } else {
      this.deadT += dt;
      const k = Math.min(1, this.deadT / 0.7);
      this.root.rotation.z = -Math.PI / 2 * k;
      pitch = 0; headX = 0.2; jawX = 0.35;
    }
    this.body.position.y = bodyY;
    this.body.rotation.x = pitch;
    this.head.rotation.set(headX, 0, headZ);
    this.jaw.rotation.x = jawX;
    // 꼬리: 고양이는 천천히 우아하게 · 개는 신나게 흔들기
    if (this.kind === 'cat') { this.tail.rotation.y = Math.sin(t * 2.1) * 0.5 + Math.sin(t * 0.6) * 0.2; this.tail.rotation.x = Math.sin(t * 1.3) * 0.08; }
    else { this.tail.rotation.y = Math.sin(t * 13) * 0.7; this.tail.rotation.x = Math.sin(t * 6) * 0.1; }
  }

  dispose() {
    try { this.scene.remove(this.root); } catch (e) { /* ignore */ }
    const seen = new Set();
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!m || seen.has(m)) continue; seen.add(m); if (m.map && m.map.dispose) m.map.dispose(); if (m.dispose) m.dispose(); }
    });
  }
}

function attachPetHpBar(view) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 44;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  const w = Math.max(2.8, (view.heightH || 10) * 0.34), h = w * (44 / 256);
  sprite.scale.set(w, h, 1);
  sprite.position.set(0, (view.nameTopY ?? 10) + 0.2 + h / 2, 0);
  sprite.renderOrder = 5;
  sprite.userData.hpBar = true;
  view.root.add(sprite);
  view.hpSprite = sprite; view.hpCanvas = c; view.hpTex = tex; view._hpKey = '';
  drawDinoHpBar(view, 1, 1, true);
}

// ══════════════════════════════════════════════════════════════════════════
// 🏷️ 육식공룡 머리 위 이름표 (빌보드 스프라이트) — 모든 공룡 공용 (v7)
// ══════════════════════════════════════════════════════════════════════════
const DINO_LABEL_NAME = { raptor: '벨로시랩터' }; // 머리 위 표기는 종의 정식 이름(우리 이름판 '랩터 군단'과 별개)
function makeDinoNameplate(sp) {
  const label = DINO_LABEL_NAME[sp.id] || sp.name || '';
  const locked = !!sp.locked;
  const c = document.createElement('canvas');
  const g0 = c.getContext('2d');
  const font = '900 96px "Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  g0.font = font;
  const tw = Math.ceil(g0.measureText(label).width);
  // v8: 이름표 캔버스 1.5배 고해상도(96px 폰트) + 최대 이방성 — 멀리서도 글씨가 또렷하게
  const H = 192, W = Math.max(280, Math.min(1536, tw + 176));
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  // 반투명 어두운 알약 배경 + 테두리 (잠긴 특수 공룡은 금색 테두리·따뜻한 배경으로 강조)
  const r = H / 2 - 13;
  x.beginPath();
  x.moveTo(18 + r, 10); x.arcTo(W - 10, 10, W - 10, H - 10, r); x.arcTo(W - 10, H - 10, 10, H - 10, r);
  x.arcTo(10, H - 10, 10, 10, r); x.arcTo(10, 10, W - 10, 10, r); x.closePath();
  x.fillStyle = locked ? 'rgba(40,15,10,0.86)' : 'rgba(10,13,20,0.82)';
  x.fill();
  x.lineWidth = locked ? 12 : 8;
  x.strokeStyle = locked ? '#ffc94d' : 'rgba(255,255,255,0.8)';
  if (locked) { x.shadowColor = 'rgba(255,120,50,0.9)'; x.shadowBlur = 24; }
  x.stroke();
  x.shadowBlur = 0;
  // 글자
  x.shadowColor = 'rgba(0,0,0,0.85)'; x.shadowBlur = 9; x.shadowOffsetY = 3;
  x.fillStyle = locked ? '#ffe9a8' : '#ffffff';
  x.fillText(label, W / 2, H / 2 + 3);
  x.shadowBlur = 0; x.shadowOffsetY = 0;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  const hLocal = 0.64; // 루트 스케일 전 높이 — 공룡 덩치(scale)에 비례해 커진다
  sprite.scale.set(hLocal * (W / H), hLocal, 1);
  sprite.userData.nameplate = { text: label, locked, speciesId: sp.id };
  sprite.renderOrder = 4;
  return sprite;
}
// 모델을 다 만든 뒤(root 스케일 전): 머리 꼭대기 위에 이름표를 띄우고 돌려준다
function attachDinoNameplate(view, sp) {
  const root = view.root, head = view.head;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const hp = new THREE.Vector3();
  if (head) head.getWorldPosition(hp);
  const sprite = makeDinoNameplate(sp);
  sprite.position.set(0, box.max.y + 0.60, Math.max(hp.z, 0.3));
  root.add(sprite);
  view.nameSprite = sprite;
  view.nameTopY = box.max.y;
  view.nameHeadY = hp.y;
  view.nameHeadZ = hp.z;
  attachDinoHpBar(view);
  return sprite;
}

// ══════════════════════════════════════════════════════════════
// v9: 공룡 체력바 — 이름표 바로 아래에 깔끔한 빌보드 스프라이트 (초록→노랑→빨강)
// ══════════════════════════════════════════════════════════════
export function attachDinoHpBar(view) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 44;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  const sprite = new THREE.Sprite(mat);
  const wLocal = 0.92, hLocal = wLocal * (44 / 256);
  sprite.scale.set(wLocal, hLocal, 1);
  sprite.position.set(0, (view.nameTopY ?? 3) + 0.26, Math.max(view.nameHeadZ ?? 0, 0.3));
  sprite.renderOrder = 5;
  sprite.userData.hpBar = true;
  view.root.add(sprite);
  view.hpSprite = sprite; view.hpCanvas = c; view.hpTex = tex;
  view._hpKey = '';
  drawDinoHpBar(view, 1, 1, true);
}
function drawDinoHpBar(view, hp, maxHp, alive) {
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  const key = `${Math.round(ratio * 200)}|${alive ? 1 : 0}`;
  if (key === view._hpKey) return;
  view._hpKey = key;
  const c = view.hpCanvas; if (!c) return;
  const g = c.getContext('2d'); const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  // 배경 알약
  const r = 13;
  g.beginPath();
  g.moveTo(5 + r, 7); g.arcTo(W - 5, 7, W - 5, H - 7, r); g.arcTo(W - 5, H - 7, 5, H - 7, r);
  g.arcTo(5, H - 7, 5, 7, r); g.arcTo(5, 7, W - 5, 7, r); g.closePath();
  g.fillStyle = 'rgba(8,11,18,0.86)'; g.fill();
  g.lineWidth = 3.5; g.strokeStyle = alive ? 'rgba(255,255,255,0.85)' : 'rgba(150,150,150,0.7)'; g.stroke();
  if (ratio > 0.001) {
    const bw = Math.max(r * 1.2, (W - 16) * ratio);
    const x0 = 8, y0 = 12, bh = H - 24;
    const col = ratio > 0.5 ? ['#86efac', '#22c55e'] : ratio > 0.25 ? ['#fde68a', '#f59e0b'] : ['#fca5a5', '#ef4444'];
    const gr = g.createLinearGradient(0, y0, 0, y0 + bh);
    gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    g.fillStyle = gr;
    const rr2 = Math.min(bh / 2, 7);
    g.beginPath();
    g.moveTo(x0 + rr2, y0); g.arcTo(x0 + bw, y0, x0 + bw, y0 + bh, rr2); g.arcTo(x0 + bw, y0 + bh, x0, y0 + bh, rr2);
    g.arcTo(x0, y0 + bh, x0, y0, rr2); g.arcTo(x0, y0, x0 + bw, y0, rr2); g.closePath(); g.fill();
  }
  view.hpTex.needsUpdate = true;
}
// 게임 루프에서 호출: 체력이 바뀐 프레임에만 캔버스를 다시 그린다
export function setDinoHp(view, hp, maxHp, alive) {
  if (!view || !view.hpCanvas) return;
  drawDinoHpBar(view, hp, maxHp, alive);
  if (view.hpSprite) view.hpSprite.visible = true;
}
function disposeDinoNameplate(view) {
  const s = view.nameSprite;
  if (s) { if (s.material) { if (s.material.map) s.material.map.dispose(); s.material.dispose(); } }
  view.nameSprite = null;
  const h = view.hpSprite;
  if (h) { if (h.material) { if (h.material.map) h.material.map.dispose(); h.material.dispose(); } }
  view.hpSprite = null; view.hpCanvas = null; view.hpTex = null;
}

// ══════════════════════════════════════════════════════════════════════════
// 🦖 D-렉스 (쥬라기 월드: 리버스 — 디스토르투스 렉스 / Distortus rex) 전용 3D 뷰 (v7)
//   · 6지 구조: 거대한 고릴라형 주 앞다리 2(너클워크·3발톱) + 가슴 앞 보조 작은 팔 2(2발톱) + 뒷다리 2(3발가락)
//   · 돔형으로 부풀어 오른 기형 두개골 · 짧고 뭉툭한 주둥이 · 작은 주황색 눈(둥근 동공) · 입술 없이 드러난 들쭉날쭉한 이빨
//   · 구부정하게 솟은 어깨 혹 · 어두운 갈색/올리브 그레이 얼룩 피부 + 옅은 베이지 배(카운터셰이딩) + 이마 돔의 벌집 비늘
// ══════════════════════════════════════════════════════════════════════════
function drexRnd(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function drexTex(size, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}
// 등·팔다리 피부: 올리브 그레이/갈색 바탕 + 짙은 갈색 불규칙 얼룩(반점) + 미세 비늘 점
function drexSkinTex(seed, base, darkRGB, lightRGB) {
  return drexTex(256, (g, S) => {
    const rnd = drexRnd(seed);
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    const grd = g.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, 'rgba(40,28,16,0.30)'); grd.addColorStop(0.55, 'rgba(80,66,46,0)'); grd.addColorStop(1, 'rgba(150,132,98,0.16)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 84; i++) {
      const x = rnd() * S, y = rnd() * S, r = 4 + rnd() * 16, n = 7;
      g.fillStyle = `rgba(${darkRGB},${(0.14 + rnd() * 0.30).toFixed(2)})`;
      g.beginPath();
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, rr = r * (0.55 + rnd() * 0.6); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.72; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
      g.closePath(); g.fill();
    }
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * S, y = rnd() * S, r = 0.5 + rnd() * 1.4;
      g.fillStyle = rnd() < 0.55 ? `rgba(${darkRGB},0.22)` : `rgba(${lightRGB},0.16)`;
      g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
  }, 2, 1.5);
}
// 옅은 베이지/회황색 배 — 가로 주름 살결
function drexBellyTex() {
  return drexTex(256, (g, S) => {
    const rnd = drexRnd(909);
    g.fillStyle = '#c9ba98'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 64; i++) { const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 22; g.fillStyle = rnd() < 0.5 ? 'rgba(158,140,106,0.20)' : 'rgba(234,224,198,0.22)'; g.beginPath(); g.ellipse(x, y, r, r * 0.55, rnd() * 3.14, 0, 6.283); g.fill(); }
    for (let i = 0; i < 9; i++) {
      const y0 = 14 + i * 28 + rnd() * 6; g.strokeStyle = 'rgba(112,96,70,0.24)'; g.lineWidth = 1.6; g.beginPath();
      for (let x = 0; x <= S; x += 8) { const yy = y0 + Math.sin(x * 0.05 + i) * 3 + (rnd() - 0.5) * 3; if (x) g.lineTo(x, yy); else g.moveTo(x, yy); } g.stroke();
    }
    for (let i = 0; i < 900; i++) { const x = rnd() * S, y = rnd() * S, r = 0.5 + rnd(); g.fillStyle = rnd() < 0.5 ? 'rgba(120,102,74,0.18)' : 'rgba(240,232,210,0.18)'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); }
  }, 1, 1);
}
// 이마 돔(부푼 두개골) — 벌집 모양 육각 비늘 + 혈관이 비치는 옅은 붉은 기
function drexDomeTex() {
  return drexTex(256, (g, S) => {
    const rnd = drexRnd(4242);
    g.fillStyle = '#88755c'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 44; i++) { const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 22; g.fillStyle = `rgba(70,50,34,${(0.10 + rnd() * 0.16).toFixed(2)})`; g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd() * 3.14, 0, 6.283); g.fill(); }
    const R = 12.5; g.lineWidth = 1.7;
    for (let row = 0; row * R * 1.5 < S + R * 2; row++) {
      for (let col = 0; col * R * 1.732 < S + R * 2; col++) {
        const cx = col * R * 1.732 + (row % 2 ? R * 0.866 : 0), cy = row * R * 1.5;
        g.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; const px = cx + Math.cos(a) * R, py = cy + Math.sin(a) * R; if (k) g.lineTo(px, py); else g.moveTo(px, py); }
        g.closePath();
        const t = rnd();
        g.fillStyle = `rgba(${(112 + t * 46) | 0},${(88 + t * 34) | 0},${(64 + t * 26) | 0},0.42)`; g.fill();
        g.strokeStyle = 'rgba(50,34,24,0.55)'; g.stroke();
        if (rnd() < 0.16) { g.fillStyle = 'rgba(150,84,72,0.20)'; g.fill(); }
      }
    }
    for (let i = 0; i < 500; i++) { const x = rnd() * S, y = rnd() * S; g.fillStyle = 'rgba(190,170,136,0.10)'; g.beginPath(); g.arc(x, y, 0.6 + rnd() * 1.1, 0, 6.283); g.fill(); }
  }, 1.6, 1.6);
}

export class DrexView {
  constructor(scene, sp) {
    this.scene = scene; this.sp = sp; this.time = 0; this.isDrex = true;
    const tex = {
      body: drexSkinTex(1337, '#76664e', '52,36,20', '176,156,120'),
      limb: drexSkinTex(2025, '#6a5a43', '44,30,16', '146,128,96'),
      belly: drexBellyTex(), dome: drexDomeTex(),
    };
    const bodyMat = new THREE.MeshStandardMaterial({ map: tex.body, roughness: 0.84, metalness: 0.02 });
    const limbMat = new THREE.MeshStandardMaterial({ map: tex.limb, roughness: 0.88, metalness: 0.02 });
    const domeMat = new THREE.MeshStandardMaterial({ map: tex.dome, roughness: 0.80, metalness: 0.02 });
    const bellyMat = new THREE.MeshStandardMaterial({ map: tex.belly, roughness: 0.86, metalness: 0.0 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3c2e1e, roughness: 0.82 });
    const clawMat = new THREE.MeshStandardMaterial({ color: 0xcdbb92, roughness: 0.5, emissive: 0x2a1f10, emissiveIntensity: 0.2 });
    const toothMat = new THREE.MeshStandardMaterial({ color: 0xf0e6c8, roughness: 0.42, emissive: 0xfff0c8, emissiveIntensity: 0.22 });
    const gumMat = new THREE.MeshStandardMaterial({ color: 0x8d564c, roughness: 0.66 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffa11f, emissive: 0xc24c00, emissiveIntensity: 0.85, roughness: 0.25 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0a0705, roughness: 0.2 });
    const nostrilMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.7 });
    this.mats = { bodyMat, limbMat, domeMat, bellyMat, darkMat, clawMat, toothMat, gumMat, eyeMat, pupilMat, nostrilMat, accentMat: darkMat };
    this._flashMats = Object.values(this.mats).filter((m) => m && m.emissive && m !== darkMat).map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity || 0 }));
    this._flashQ = -1;
    this.tex = tex;

    // 공용 단위 지오메트리 (스케일로 크기 조절)
    const SPH = new THREE.SphereGeometry(1, 16, 12), SPH2 = new THREE.SphereGeometry(1, 22, 16);
    const CAP = new THREE.CapsuleGeometry(1, 1, 6, 12); // 전체 높이 3 (반지름 1 + 길이 1 + 반지름 1)
    const CONE = new THREE.ConeGeometry(1, 1, 8), CONE5 = new THREE.ConeGeometry(1, 1, 5);
    const CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
    const TORUS = new THREE.TorusGeometry(1, 0.10, 6, 20, Math.PI);
    const add = (parent, geo, mat, x = 0, y = 0, z = 0, sc = null, rot = null) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
      if (sc) m.scale.set(sc[0], sc[1], sc[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
    };
    const sph = (parent, mat, r, x, y, z, sc = [1, 1, 1], rot = null, geo = SPH) => add(parent, geo, mat, x, y, z, [r * sc[0], r * sc[1], r * sc[2]], rot);
    const cap = (parent, mat, r, L, x, y, z, rot = null) => add(parent, CAP, mat, x, y, z, [r, L / 3, r], rot);
    const cone = (parent, mat, r, h, x, y, z, rot = null, seg = 8) => add(parent, seg === 5 ? CONE5 : CONE, mat, x, y, z, [r, h, r], rot);

    const root = new THREE.Group(); this.root = root;
    const body = new THREE.Group(); body.position.y = 1.6; root.add(body); this.body = body;
    this.bodyBaseY = 1.6;

    // ── 몸통: 구부정하게 솟은 어깨 혹 · 거대한 흉곽 · 묵직한 배 ──
    const torso = [
      [0, 0.10, -0.72, 0.80, 0.76, 0.90, bodyMat],   // 엉덩이
      [0, 0.20, 0.12, 0.94, 0.88, 1.10, bodyMat],    // 허리·중간 몸통
      [0, 0.42, 0.90, 1.00, 0.90, 0.86, bodyMat],    // 거대한 흉곽
      [0, 0.88, 0.72, 0.93, 0.70, 0.84, bodyMat],    // 구부정하게 솟은 어깨 혹(hump)
      [0.62, 0.52, 1.00, 0.56, 0.56, 0.58, bodyMat], // 오른 어깨 근육 덩어리(어깨띠가 몸을 감쌈)
      [-0.62, 0.52, 1.00, 0.56, 0.56, 0.58, bodyMat],
      [0, -0.10, 0.26, 0.80, 0.62, 1.15, bellyMat],  // 옅은 베이지 배(카운터셰이딩)
      [0, 0.02, 1.16, 0.62, 0.55, 0.48, bellyMat],   // 옅은 가슴 앞면
    ];
    for (const [x, y, z, rx, ry, rz, m] of torso) sph(body, m, 1, x, y, z, [rx, ry, rz], null, SPH2);
    // 등줄기 낮은 골성 비늘(스커트) — 등 윤곽을 따라 낮게 박힌 짙은 갈색 돌기
    for (const [y, z, s] of [[1.33, 0.95, 0.9], [1.57, 0.66, 1.0], [1.50, 0.36, 0.95], [1.22, 0.02, 0.9], [1.00, -0.42, 0.85], [0.87, -0.86, 0.8], [0.76, -1.22, 0.7]]) sph(body, darkMat, 0.19, 0, y, z, [0.62 * s, 0.42 * s, 1.05 * s]);

    // ── 꼬리 (두껍고 제법 긴 꼬리) ──
    const tail = new THREE.Group(); tail.position.set(0, 0.10, -1.1); body.add(tail); this.tail = tail;
    cap(tail, bodyMat, 0.50, 1.6, 0, 0.02, -0.35, [Math.PI / 2, 0, 0]);
    const tailTip = new THREE.Group(); tailTip.position.set(0, 0, -0.85); tail.add(tailTip); this.tailTip = tailTip;
    cap(tailTip, bodyMat, 0.35, 1.6, 0, 0, -0.35, [Math.PI / 2, 0, 0]);
    const tailTip2 = new THREE.Group(); tailTip2.position.set(0, 0, -0.9); tailTip.add(tailTip2); this.tailTip2 = tailTip2;
    cap(tailTip2, bodyMat, 0.23, 1.15, 0, 0, -0.28, [Math.PI / 2, 0, 0]);
    cone(tailTip2, bodyMat, 0.2, 0.7, 0, 0, -0.95, [-Math.PI / 2, 0, 0]);

    // ── 뒷다리 2개 (굵고 강력한 3발가락 발톱) ──
    this.hindLegs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.60, -0.02, -0.58); body.add(hip);
      sph(hip, limbMat, 0.46, 0, -0.08, 0.02, [0.95, 1.0, 1.05]);             // 볼록한 허벅지 근육
      cap(hip, limbMat, 0.42, 1.4, 0, -0.38, 0.03, [0.05, 0, 0]);             // 허벅지 기둥
      const knee = new THREE.Group(); knee.position.set(0, -0.70, 0.02); hip.add(knee);
      sph(knee, limbMat, 0.27, 0, 0, 0);                                       // 무릎
      cap(knee, limbMat, 0.29, 0.85, 0, -0.30, 0.0);                           // 정강이
      sph(knee, bellyMat, 0.2, 0, -0.30, 0.16, [0.9, 1.3, 0.5]);               // 정강이 앞쪽 옅은 비늘판
      const ankle = new THREE.Group(); ankle.position.set(0, -0.60, 0.0); knee.add(ankle);
      sph(ankle, limbMat, 0.30, 0, -0.13, 0.14, [1.0, 0.5, 1.05]);             // 넓은 발바닥
      for (let d = -1; d <= 1; d++) {
        const tx = d * 0.20, ry = d * 0.20;
        sph(ankle, limbMat, 0.15, tx, -0.17, 0.34, [0.95, 0.72, 1.5], [0, ry, 0]);   // 발가락
        sph(ankle, limbMat, 0.12, tx + d * 0.04, -0.16, 0.52, [0.95, 0.7, 1.15], [0, ry, 0]);
        cone(ankle, clawMat, 0.085, 0.34, tx + d * 0.07, -0.19, 0.68, [1.75, ry, 0], 5); // 큰 갈고리 발톱
        cone(ankle, darkMat, 0.06, 0.14, tx + d * 0.05, -0.085, 0.58, [1.3, ry, 0], 5);  // 발톱 뿌리 각질
      }
      cone(ankle, clawMat, 0.05, 0.16, sx * -0.25, -0.08, 0.06, [0.6, 0, sx * 0.9], 5);  // 안쪽 흔적 발톱
      this.hindLegs.push({ hip, knee, ankle, sx });
    }

    // ── 거대한 주 앞다리 2개 (고릴라형 기둥 팔 · 너클워크 · 3발톱 큰 손) ──
    this.foreLimbs = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.76, 0.42, 1.00); body.add(sh);
      sh.rotation.set(-0.06, 0, sx * 0.14);
      sph(sh, limbMat, 0.44, 0, -0.04, 0, [1.0, 0.95, 1.0]);                   // 어깨 구
      cap(sh, limbMat, 0.40, 1.35, 0, -0.44, 0.0);                              // 두꺼운 위팔 기둥
      const elbow = new THREE.Group(); elbow.position.set(0, -0.86, 0.0); sh.add(elbow); elbow.rotation.x = 0.12;
      sph(elbow, limbMat, 0.32, 0, 0, 0);                                       // 팔꿈치
      cap(elbow, limbMat, 0.34, 1.25, 0, -0.42, 0.0);                           // 울퉁불퉁한 아래팔
      sph(elbow, limbMat, 0.30, 0, -0.36, 0.12, [0.9, 1.15, 0.8]);              // 아래팔 근육 덩어리
      const wrist = new THREE.Group(); wrist.position.set(0, -0.84, 0.0); elbow.add(wrist);
      // 접어서 바닥을 짚는 큰 손(너클워크): 손바닥 + 굳은살 패드 + 3개 갈고리 발톱
      sph(wrist, limbMat, 0.30, 0, -0.10, 0.06, [1.05, 0.82, 1.1]);
      sph(wrist, darkMat, 0.17, 0, -0.23, 0.16, [1.25, 0.55, 0.95]);            // 바닥을 짚는 굳은살 패드
      for (let d = -1; d <= 1; d++) {
        const tx = d * 0.20, ry = d * 0.22, fz = d === 0 ? 0.05 : 0;
        sph(wrist, limbMat, 0.125, tx, -0.15, 0.26 + fz, [0.95, 0.78, 1.35], [0, ry, 0]);  // 손가락 마디
        sph(wrist, darkMat, 0.09, tx, -0.22, 0.33 + fz, [1.4, 0.55, 0.85], [0, ry, 0]);    // 손마디 굳은살
        cone(wrist, clawMat, 0.08, 0.34, tx + d * 0.05, -0.20, 0.46 + fz, [1.72, ry, 0], 5); // 큰 갈고리 발톱
      }
      // 안쪽 엄지손가락(마주볼 수 있는 발톱) — 걷기엔 쓰지 않고 안쪽으로 구부러짐
      sph(wrist, limbMat, 0.11, sx * -0.26, -0.10, 0.10, [1.1, 0.9, 1.0]);
      cone(wrist, clawMat, 0.065, 0.24, sx * -0.36, -0.16, 0.16, [0.9, 0, sx * -0.9], 5);
      this.foreLimbs.push({ sh, elbow, wrist, sx });
    }
    this.legs = this.hindLegs; this.arms = this.foreLimbs;

    // ── 가슴 앞 보조 작은 팔 2개 (티라노 스타일 · 2발톱 · 어색하게 삐져나옴) ──
    this.smallArms = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.33, 0.0, 1.42); body.add(sh);
      sh.rotation.set(-0.55, sx * -0.22, sx * -0.10);
      sph(sh, limbMat, 0.13, 0, 0.02, 0.02, [1.0, 0.9, 1.0]);
      cap(sh, limbMat, 0.085, 0.42, 0, -0.19, 0.0);
      const elbow = new THREE.Group(); elbow.position.set(0, -0.36, 0.0); sh.add(elbow); elbow.rotation.x = -0.75;
      sph(elbow, limbMat, 0.08, 0, 0, 0);
      cap(elbow, limbMat, 0.068, 0.38, 0, -0.17, 0.0);
      const hand = new THREE.Group(); hand.position.set(0, -0.34, 0.0); elbow.add(hand);
      sph(hand, limbMat, 0.075, 0, -0.03, 0, [1.0, 0.85, 1.15]);
      for (const d of [-1, 1]) cone(hand, clawMat, 0.032, 0.14, d * 0.045, -0.10, 0.02, [-0.25, 0, d * 0.18], 5); // 2발톱
      this.smallArms.push({ sh, elbow, hand, sx });
    }

    // 6지 메타 정보 (QA·검수용)
    this.meta = { isDrex: true, foreLimbs: this.foreLimbs.length, smallArms: this.smallArms.length, hindLegs: this.hindLegs.length, limbCount: this.foreLimbs.length + this.smallArms.length + this.hindLegs.length, foreClawsPerHand: 3, smallClawsPerHand: 2, hindClawsPerFoot: 3, dome: true };

    // ── 굵고 짧은 목 + 거대한 돔형 머리 ──
    const neck = new THREE.Group(); neck.position.set(0, 0.60, 1.48); body.add(neck); this.neck = neck;
    sph(neck, bodyMat, 0.54, 0, 0.02, 0.12, [1.08, 1.0, 0.95], null, SPH2);      // 어깨와 이어지는 굵은 목 밑동
    cap(neck, bodyMat, 0.44, 1.2, 0, 0.24, 0.28, [1.02, 0, 0]);                  // 굵고 짧은 목(앞위로)
    const head = new THREE.Group(); head.position.set(0, 0.50, 0.56); neck.add(head); this.head = head;
    // 두개골 — 뇌수종처럼 부푼 거대한 돔 이마(벨루가 고래·티타노사우루스식 전두 돌출)
    sph(head, domeMat, 0.53, 0, 0.20, -0.08, [0.94, 0.96, 1.06], null, SPH2);   // 뒤통수·두개골
    sph(head, domeMat, 0.46, 0, 0.42, 0.08, [0.92, 0.88, 0.98], null, SPH2);    // 부풀어 오른 이마 돔
    sph(head, domeMat, 0.31, 0.11, 0.46, 0.14, [0.9, 0.82, 0.95], null, SPH2);  // 살짝 비대칭으로 더 튀어나온 돌출부
    sph(head, bodyMat, 0.42, 0, 0.10, -0.26, [0.95, 0.9, 0.9]);                 // 뒤통수 밑면
    // 짧고 뭉툭한 주둥이(brachycephalic) — 두툼한 절구통처럼
    sph(head, bodyMat, 0.41, 0, 0.03, 0.54, [0.98, 0.80, 0.95], null, SPH2);    // 뭉툭한 주둥이 덩어리
    sph(head, bodyMat, 0.30, 0, 0.03, 0.76, [0.94, 0.68, 0.62], null, SPH2);    // 잘린 듯 뭉툭한 주둥이 앞끝
    sph(head, bodyMat, 0.26, 0, 0.22, 0.44, [0.90, 0.62, 1.05]);                // 콧등
    sph(head, bodyMat, 0.30, 0.20, -0.07, 0.52, [0.70, 0.55, 1.0]);            // 위턱 옆(광대뼈)
    sph(head, bodyMat, 0.30, -0.20, -0.07, 0.52, [0.70, 0.55, 1.0]);
    // 눈썹 능선(작은 눈을 덮는 두꺼운 눈두덩) + 볼·뺨
    for (const sx of [-1, 1]) {
      sph(head, bodyMat, 0.21, sx * 0.35, 0.345, 0.31, [1.55, 0.58, 0.95], [0, sx * -0.30, sx * 0.30]);
      sph(head, bodyMat, 0.28, sx * 0.36, -0.04, 0.08, [0.80, 0.92, 1.0]);
      // 작은 주황색 눈(검은 눈두렁 테두리 안) + 또렷한 검은 둥근 동공
      sph(head, nostrilMat, 0.10, sx * 0.392, 0.198, 0.308, [1, 1, 1], null, SPH2);
      sph(head, eyeMat, 0.088, sx * 0.405, 0.198, 0.332, [1, 1, 1], null, SPH2);
      sph(head, pupilMat, 0.050, sx * 0.448, 0.205, 0.376, [1, 1, 1], null, SPH2);
      sph(head, nostrilMat, 0.04, sx * 0.16, 0.16, 0.885, [0.8, 1, 0.8]);       // 작은 콧구멍
      // 위턱 뒤쪽 작은 뿔돌기 + 아래턱 관절 옆 둥근 비늘판(서브틈파닉 실드)
      cone(head, darkMat, 0.045, 0.16, sx * 0.445, 0.03, 0.08, [-0.35, 0, sx * -1.25], 6);
      add(head, CYL, darkMat, sx * 0.47, -0.09, -0.02, [0.13, 0.05, 0.13], [0, 0, Math.PI / 2]);
      sph(head, darkMat, 0.085, sx * 0.50, -0.09, -0.02, [0.5, 1.4, 1.4]);
    }
    sph(head, nostrilMat, 0.24, 0, -0.10, 0.46, [0.9, 0.35, 0.9]);              // 입속 어두운 목구멍
    // 입술 없이 드러난 잇몸 라인 (윗니·아랫니 사이 옅은 분홍빛 잇몸)
    add(head, TORUS, gumMat, 0, -0.145, 0.50, [0.36, 0.36, 0.36], [Math.PI / 2, 0, 0]);
    // ── 아래턱 (여닫기·물기·먹기) ──
    const jaw = new THREE.Group(); jaw.position.set(0, -0.10, 0.14); head.add(jaw); this.jaw = jaw;
    sph(jaw, bellyMat, 0.34, 0, -0.11, 0.34, [0.95, 0.40, 1.0]);                // 턱 밑(옅은 목살)
    sph(jaw, bodyMat, 0.26, 0, -0.035, 0.62, [0.96, 0.50, 0.80]);               // 뭉툭한 턱끝
    sph(jaw, bodyMat, 0.25, 0.19, -0.01, 0.36, [0.55, 0.44, 1.1]);              // 아래턱 옆
    sph(jaw, bodyMat, 0.25, -0.19, -0.01, 0.36, [0.55, 0.44, 1.1]);
    add(jaw, TORUS, gumMat, 0, 0.025, 0.42, [0.325, 0.325, 0.325], [Math.PI / 2, 0, 0]);
    // 들쭉날쭉한 이빨 — 크기·각도·간격이 제각각 (윗니 11개 · 아랫니 9개)
    const tr = drexRnd(555);
    for (let i = 0; i < 11; i++) {
      const a = -1.32 + (i / 10) * 2.64;
      const len = 0.12 + tr() * 0.16 + (i === 2 || i === 8 ? 0.14 : 0) + (i === 5 ? 0.08 : 0);
      const rr = 0.028 + tr() * 0.022;
      const x = Math.sin(a) * 0.365, z = 0.50 + Math.cos(a) * 0.365;
      cone(head, toothMat, rr, len, x, -0.145 - len * 0.34, z, [Math.PI + (tr() - 0.5) * 0.55, -a * 0.5, (tr() - 0.5) * 0.45], 5);
    }
    for (let i = 0; i < 9; i++) {
      const a = -1.15 + (i / 8) * 2.3;
      const len = 0.08 + tr() * 0.12 + (i === 2 || i === 6 ? 0.08 : 0);
      const rr = 0.024 + tr() * 0.016;
      cone(jaw, toothMat, rr, len, Math.sin(a) * 0.33, 0.03 + len * 0.4, 0.42 + Math.cos(a) * 0.33, [(tr() - 0.5) * 0.5, -a * 0.5, (tr() - 0.5) * 0.4], 5);
    }

    // ── 기본 자세 ──
    for (const L of this.foreLimbs) { L.sh.rotation.set(-0.06, 0, L.sx * 0.14); L.elbow.rotation.x = 0.12; L.wrist.rotation.x = 0; }
    for (const L of this.hindLegs) { L.hip.rotation.x = 0.02; L.knee.rotation.x = 0.05; L.ankle.rotation.x = 0; }
    jaw.rotation.x = 0.05; jaw.rotation.z = 0.025;
    head.rotation.x = 0.10; neck.rotation.x = 0.06;

    // 머리 위 이름표 (D-렉스는 잠금 공룡 → 금색 테두리 강조)
    attachDinoNameplate(this, sp);
    root.scale.setScalar(sp.scale);
    scene.add(root);
  }

  _applyFlash(k) {
    const q = Math.round(Math.max(0, Math.min(1, k || 0)) * 8) / 8;
    if (this._flashQ === q) return;
    this._flashQ = q;
    for (const f of this._flashMats) {
      f.m.emissive.copy(f.e).lerp(new THREE.Color(0xff6a4a), q * 0.85);
      f.m.emissiveIntensity = f.i + q * 1.8;
    }
  }

  update(dt, dn) {
    this.time += dt;
    const t = this.time;
    this._applyFlash(dn.hitFlash || 0);
    this.root.position.set(dn.x, 0, dn.z);
    this.root.rotation.y = dn.yaw;
    // v9: D-렉스 사망 — 옆으로 무겁게 쓰러져 넣는다
    if (dn.state === 'dead' || dn.alive === false) {
      const fk = Math.min(1, (dn.deadT || 0) / 0.85);
      const fe = fk * fk * (3 - 2 * fk);
      this.root.rotation.z = (dn.deathSide || 1) * 1.42 * fe;
      this.root.position.y = 0.05 * fe;
      this.body.position.y = this.bodyBaseY - 0.25 * fe;
      this.jaw.rotation.x = 0.45 * fe; this.jaw.rotation.z = 0.025;
      this.head.rotation.x = 0.3 * fe; this.head.rotation.y = 0.2 * fe; this.head.rotation.z = 0;
      this.neck.rotation.x = 0.2 * fe;
      for (const L of this.foreLimbs) { L.sh.rotation.x = 0.35 * fe; L.elbow.rotation.x = 0.5 * fe; L.wrist.rotation.x = 0.2 * fe; }
      for (const L of this.hindLegs) { L.hip.rotation.x = (L.sx < 0 ? 0.3 : -0.25) * fe; L.knee.rotation.x = 0.5 * fe; L.ankle.rotation.x = 0.2 * fe; }
      return;
    }
    this.root.rotation.z = 0; this.root.position.y = 0;
    const ph = dn.phase || 0;
    const anim = dn.anim || 'idle';
    const run = anim === 'run' ? 1 : anim === 'walk' ? 0.5 : 0;
    const moving = run > 0;
    const gait = 0.32 + run * 0.30;      // 보폭(어깨·엉덩이 회전)
    const liftK = 0.42 + run * 0.36;     // 들어올림

    // ── 고릴라형 사족 보행(너클워크): 왼 주앞다리+오른 뒷다리 / 오른 주앞다리+왼 뒷다리가 교대로 ──
    const sA = Math.sin(ph), cA = Math.cos(ph), sB = Math.sin(ph + Math.PI), cB = Math.cos(ph + Math.PI);
    for (const L of this.foreLimbs) {
      const s = L.sx < 0 ? sA : sB, c = L.sx < 0 ? cA : cB;
      const sw = s * gait, lift = Math.max(0, -c) * liftK;
      L.sh.rotation.x = -0.06 + sw;                                  // + = 뒤로 짚고 밀기
      L.sh.rotation.z = L.sx * (0.14 + lift * 0.06);
      L.elbow.rotation.x = 0.12 - lift * 0.62 + Math.max(0, s) * 0.10 * run; // 앞으로 내딛을 때 팔꿈치를 접어 손을 띄움
      L.wrist.rotation.x = lift * 0.42;
    }
    for (const L of this.hindLegs) {
      const s = L.sx < 0 ? sB : sA, c = L.sx < 0 ? cB : cA;
      const sw = s * (0.30 + run * 0.28), lift = Math.max(0, -c) * (0.50 + run * 0.38);
      L.hip.rotation.x = 0.02 + sw;
      L.knee.rotation.x = 0.05 + lift * 0.90;
      L.ankle.rotation.x = -lift * 0.38 - Math.max(0, s) * 0.16 * run;
    }
    // 묵직하게 흔들리는 몸통 — 좌우로 실룩 + 어깨 롤링 + 상하 출렁임
    this.body.position.y = this.bodyBaseY + Math.abs(Math.cos(ph)) * 0.055 * run + Math.abs(Math.sin(ph)) * 0.03 * run + Math.sin(t * 1.5) * 0.02;
    this.body.position.x = moving ? Math.sin(ph) * 0.05 * (0.6 + run) : 0;
    this.body.rotation.z = moving ? Math.sin(ph) * 0.05 * (0.6 + run) : Math.sin(t * 0.9) * 0.012;
    this.body.rotation.y = moving ? Math.sin(ph) * 0.045 * (0.5 + run) : Math.sin(t * 0.7) * 0.015;
    this.body.rotation.x = 0.02 + run * 0.04 + (moving ? Math.sin(ph * 2) * 0.022 * run : 0);

    // ── 목·머리·턱: 기본 + 포효/물기/먹기 ──
    let jawOpen = 0.05, headPitch = 0.10, headYaw = Math.sin(t * 0.7) * 0.08, neckPitch = 0.06;
    const roar = dn.roarT > 0 ? Math.min(1, dn.roarT / 0.4) : 0;
    if (roar > 0) {
      jawOpen = 0.05 + 0.68 * roar; headPitch = 0.10 - 0.42 * roar; headYaw = 0; neckPitch = 0.06 - 0.22 * roar;
      this.body.rotation.x -= 0.11 * roar;
      for (const L of this.foreLimbs) { L.sh.rotation.x -= 0.30 * roar; }
    }
    if (anim === 'bite' || dn.state === 'bite') {
      const k = Math.max(0, Math.min(1, (dn.biteT || 0.42) / 0.42));
      const lunge = Math.sin((1 - k) * Math.PI);
      jawOpen = 0.12 + 0.70 * lunge; headPitch = 0.10 + 0.34 * lunge; neckPitch = 0.06 + 0.30 * lunge;
      for (const L of this.foreLimbs) { L.sh.rotation.x = -0.06 - 0.22 * lunge; L.elbow.rotation.x = 0.12 - 0.22 * lunge; }
      this.body.rotation.x += 0.05 * lunge;
    }
    if (anim === 'slash' || dn.state === 'slash') {
      // v9: 랩터 할퀴기 (D-렉스는 실제로는 쓰지 않지만 동일 연출 지원)
      const k = Math.max(0, Math.min(1, 1 - (dn.slashT ?? 0) / 0.4));
      const jump = Math.sin(k * Math.PI);
      this.body.position.y += jump * 0.5; this.body.rotation.x += 0.35 * jump;
      for (const L of this.foreLimbs) { L.sh.rotation.x = -1.1 * jump - 0.2; L.elbow.rotation.x = 0.12 - 0.3 * jump; }
      jawOpen = 0.15 + 0.6 * jump; headPitch = 0.35 * jump; neckPitch = 0.25 * jump;
    }
    if (anim === 'eat') {
      const k = Math.max(0, Math.min(1, dn.eatPhase ?? 0));
      if (k < 0.55) {
        jawOpen = 0.42 + Math.sin(t * 18) * 0.28;
        headPitch = 0.34 + Math.sin(t * 8) * 0.10;
        headYaw = Math.sin(t * 14) * 0.45;
        neckPitch = 0.34 + Math.sin(t * 4) * 0.05;
        this.body.rotation.z += Math.sin(t * 6) * 0.045;
        for (const L of this.foreLimbs) { L.sh.rotation.x = -0.34 + Math.sin(t * 6 + L.sx) * 0.14; L.elbow.rotation.x = -0.16 + Math.sin(t * 5 + L.sx) * 0.08; L.wrist.rotation.x = 0; }
      } else {
        // 꿀꺽 삼킴 — 턱을 활짝 벌렸다 크게 닫고 고개를 쳐든다
        const u = Math.min(1, (k - 0.55) / 0.45);
        const gulp = Math.sin(u * Math.PI);
        jawOpen = u < 0.4 ? 0.15 + 0.8 * (u / 0.4) : 0.08 + 0.25 * (1 - (u - 0.4) / 0.6);
        headPitch = 0.34 - 0.85 * gulp; neckPitch = 0.34 - 0.6 * gulp; headYaw = Math.sin(t * 4) * 0.1;
        this.body.rotation.x -= 0.12 * gulp;
        for (const L of this.foreLimbs) { L.sh.rotation.x = -0.2 * gulp; L.elbow.rotation.x = 0.12; L.wrist.rotation.x = 0; }
      }
    }
    // v10: D-렉스 잡고 던지기 — 두 주앞다리로 움켜잡아 높이 들어 올렸다가 앞으로 내던진다
    if (anim === 'skill' || dn.state === 'skill') {
      const k = Math.max(0, Math.min(1, dn.skillPhase ?? 0));
      const lift = Math.sin(Math.min(1, k / 0.8) * Math.PI * 0.5);           // 끌어올림
      const swing = k > 0.72 ? Math.sin(((k - 0.72) / 0.28) * Math.PI) : 0;  // 내던지는 동작
      for (const L of this.foreLimbs) {
        L.sh.rotation.x = -1.75 * lift + 2.5 * swing;
        L.sh.rotation.z = L.sx * (0.1 + 0.25 * lift);
        L.elbow.rotation.x = 0.45 * lift - 0.3 * swing;
        L.wrist.rotation.x = -0.3 * lift + 0.4 * swing;
      }
      this.body.rotation.x += -0.22 * lift + 0.42 * swing;
      this.body.position.y += 0.22 * lift - 0.1 * swing;
      jawOpen = 0.08 + 0.55 * lift; headPitch = 0.1 - 0.3 * lift + 0.35 * swing; neckPitch = 0.06 - 0.25 * lift + 0.3 * swing;
    }
    this.jaw.rotation.x = jawOpen;
    this.jaw.rotation.z = 0.025 + Math.sin(t * 0.5) * 0.008;  // 비뚤어진 턱(왼쪽 노치) — 영구적인 냉소
    this.head.rotation.x = headPitch;
    this.head.rotation.y = headYaw;
    this.head.rotation.z = Math.sin(t * 0.8) * 0.02 + roar * 0.05 * Math.sin(t * 22);
    this.neck.rotation.x = neckPitch + Math.sin(t * 1.1) * 0.015;

    // ── 가슴 보조 작은 팔: 걸을 때·먹을 때 살짝 흔들리고 떨림 ──
    for (let i = 0; i < this.smallArms.length; i++) {
      const A = this.smallArms[i];
      const sway = Math.sin(t * 2.3 + i * 2.1) * 0.10;
      const tremble = Math.sin(t * (19 + i * 3) + i) * (0.03 + 0.07 * run + (anim === 'eat' ? 0.12 : 0));
      A.sh.rotation.x = -0.55 + sway + tremble + (anim === 'eat' ? -0.25 : 0) + roar * 0.30;
      A.elbow.rotation.x = -0.75 + Math.sin(t * 2.3 + i * 2.1 + 0.9) * 0.16 + Math.sin(t * 23 + i) * 0.05 * (run + 0.3);
      A.hand.rotation.x = Math.sin(t * 3.1 + i) * 0.2;
    }
    // ── 꼬리 ──
    this.tail.rotation.y = Math.sin(ph * 0.5 + t * 0.9) * (0.10 + run * 0.16);
    this.tail.rotation.x = Math.sin(t * 1.2) * 0.035 + run * 0.06;
    this.tailTip.rotation.y = Math.sin(ph * 0.5 + t * 0.9 + 0.7) * (0.13 + run * 0.20);
    this.tailTip.rotation.x = Math.sin(t * 1.5 + 0.6) * 0.05;
    this.tailTip2.rotation.y = Math.sin(ph * 0.5 + t * 0.9 + 1.4) * (0.16 + run * 0.22);
  }

  dispose() {
    disposeDinoNameplate(this);
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of Object.values(this.tex)) t.dispose();
  }
}

// ══════════════════════════════════════════════════════════════════════════
// 🐊 v12: 사르코수쿠스 (Sarcosuchus) 3D 뷰 — 약 11.5m 거대 선사시대 악어
//   길고 좁은 주둥이 + 코끝 혹(bulla) · 날카로운 이빨 · 등판 골판(오스테오덤) · 옆으로 뻗은 굵은 4다리 · S자로 흔들리는 긴 꼬리
// ══════════════════════════════════════════════════════════════════════════
function crocSkinTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#54612e'; g.fillRect(0, 0, 256, 256);
  let a = 4242; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  // 짙은 녹갈색 가로무늬
  for (let b = 0; b < 10; b++) {
    g.fillStyle = `rgba(34,44,22,${0.32 + rnd() * 0.3})`;
    const y = b * 26 + rnd() * 8;
    g.beginPath(); g.ellipse(rnd() * 256, y, 34 + rnd() * 40, 9 + rnd() * 5, rnd() * 0.4 - 0.2, 0, 6.283); g.fill();
  }
  // 올리브/짙은 녹갈색 둥근 비늘 결
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 256, y = rnd() * 256, s = 3 + rnd() * 5;
    g.fillStyle = rnd() < 0.5 ? `rgba(96,110,58,${0.32 + rnd() * 0.3})` : `rgba(40,50,24,${0.3 + rnd() * 0.3})`;
    g.beginPath(); g.ellipse(x, y, s, s * 0.7, rnd() * 3, 0, 6.283); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 2); t.anisotropy = 8;
  return t;
}

export class CrocView {
  constructor(scene, sp) {
    this.scene = scene; this.sp = sp; this.time = 0;
    const skinTex = crocSkinTexture();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: skinTex, roughness: 0.62, metalness: 0.06 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: sp.belly, roughness: 0.74 });
    const accentMat = new THREE.MeshStandardMaterial({ color: sp.accent, roughness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x191c14, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f1dc, roughness: 0.42, emissive: 0xfff1c8, emissiveIntensity: 0.22 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x664400, emissiveIntensity: 1.1 });
    this.mats = { bodyMat, bellyMat, accentMat };
    this._tex = [skinTex];
    this._flashMats = [bodyMat, bellyMat, accentMat, darkMat, whiteMat, eyeMat].filter((m) => m && m.emissive).map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity || 0 }));
    this._flashQ = -1;
    const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
    const root = new THREE.Group(); this.root = root;
    const body = new THREE.Group(); body.position.y = 0.82; root.add(body); this.body = body; this.bodyBaseY = 0.82;

    // ── 몸통 (앞 +Z) — 납작하고 넓은 악어 몸통 ──
    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.6, 2.0, 6, 14), bodyMat)); torso.rotation.x = Math.PI / 2; torso.scale.set(1.12, 0.82, 1); torso.position.set(0, 0.05, 0.1); body.add(torso);
    const belly = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1.9, 5, 12), bellyMat)); belly.rotation.x = Math.PI / 2; belly.scale.set(1.08, 0.62, 1); belly.position.set(0, -0.26, 0.1); body.add(belly);
    const chestM = cast(new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 12), bodyMat)); chestM.scale.set(1.08, 0.82, 1.06); chestM.position.set(0, 0.06, 0.95); body.add(chestM);
    const hips = cast(new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 12), bodyMat)); hips.scale.set(1.08, 0.8, 1.1); hips.position.set(0, 0.04, -0.85); body.add(hips);

    // ── 등판 골판(오스테오덤) — 등 능선 + 좌우 2줄 ──
    let osteo = 0;
    const plateGeo = new THREE.ConeGeometry(0.16, 0.2, 4);
    for (let k = 0; k < 9; k++) {
      const z = 1.35 - k * 0.34;
      const ridge = cast(new THREE.Mesh(plateGeo, accentMat));
      ridge.scale.set(1.25, 1, 1.45); ridge.position.set(0, 0.56, z); ridge.rotation.y = Math.PI / 4; body.add(ridge); osteo++;
      for (const sx of [-1, 1]) {
        const p = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.26), accentMat));
        p.position.set(sx * 0.3, 0.5, z - 0.06); p.rotation.z = sx * -0.32; p.rotation.y = sx * 0.2; body.add(p); osteo++;
      }
    }

    // ── 목 + 머리 (길고 좁은 주둥이 + 코끝 혹) ──
    const neck = new THREE.Group(); neck.position.set(0, 0.06, 1.45); body.add(neck); this.neck = neck;
    const neckM = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.46, 5, 12), bodyMat)); neckM.rotation.x = Math.PI / 2; neckM.scale.set(1.05, 0.8, 1); neckM.position.set(0, 0.02, 0.12); neck.add(neckM);
    const head = new THREE.Group(); head.position.set(0, 0.08, 0.3); neck.add(head); this.head = head;
    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), bodyMat)); skull.scale.set(1.0, 0.72, 1.15); skull.position.set(0, 0.06, 0.1); head.add(skull);
    // 눈두덩 돌기 (악어 눈은 머리 위쪽) + 세로 동공
    for (const sx of [-1, 1]) {
      const brow = cast(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), bodyMat)); brow.scale.set(1.0, 0.8, 1.25); brow.position.set(sx * 0.2, 0.28, 0.16); head.add(brow);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), eyeMat); eye.position.set(sx * 0.22, 0.34, 0.2); head.add(eye);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.07, 0.03), darkMat); slit.position.set(sx * 0.22, 0.36, 0.26); head.add(slit);
    }
    // 가늘고 긴 위 주둥이 (head 로컬 z 0.1 .. 1.0 → 몸 z 약 1.85..2.75)
    const snout = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.9), bodyMat)); snout.position.set(0, 0.0, 0.55); head.add(snout);
    const snoutBridge = cast(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.86), bodyMat)); snoutBridge.position.set(0, 0.12, 0.52); head.add(snoutBridge);
    // 코끝 혹 (bulla) — 사르코수쿠스의 상징
    const bulb = cast(new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 10), bodyMat)); bulb.scale.set(1.12, 1.05, 1.05); bulb.position.set(0, 0.05, 1.0); head.add(bulb); this.bulb = bulb;
    for (const sx of [-1, 1]) { const nos = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), darkMat); nos.position.set(sx * 0.075, 0.22, 1.08); head.add(nos); }
    // 위 이빨 — 길쭉한 송곳니가 삐져나온 악어 입
    for (let k = 0; k < 9; k++) {
      const z = 0.24 + (k / 8) * 0.76;
      for (const sx of [-1, 1]) {
        const len = (k === 2 || k === 7 ? 0.24 : 0.13) + (k % 2) * 0.03;
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, len, 5), whiteMat);
        tooth.position.set(sx * (0.15 - k * 0.004), -0.1 - len * 0.3, z); tooth.rotation.x = Math.PI + (k % 2 ? 0.1 : -0.06); head.add(tooth);
      }
    }
    // 아래턱 (열고 닫기 + 물기/먹기)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.1, 0.02); head.add(jaw); this.jaw = jaw;
    const jawM = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 1.05), bellyMat)); jawM.position.set(0, -0.03, 0.55); jaw.add(jawM);
    const jawSideL = cast(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.95), bodyMat)); jawSideL.position.set(0.155, 0.02, 0.52); jaw.add(jawSideL);
    const jawSideR = jawSideL.clone(); jawSideR.position.x = -0.155; jaw.add(jawSideR);
    for (let k = 0; k < 8; k++) {
      const z = 0.2 + (k / 7) * 0.8;
      for (const sx of [-1, 1]) {
        const len = (k === 1 || k === 6 ? 0.2 : 0.11);
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, len, 5), whiteMat);
        tooth.position.set(sx * 0.135, 0.05 + len * 0.35, z); jaw.add(tooth);
      }
    }

    // ── 옆으로 뻗은 굵은 4다리 (악어 파충류 보행) ──
    this.legs = [];
    const legDefs = [{ z: 0.95, front: true }, { z: -0.9, front: false }];
    for (const ld of legDefs) for (const sx of [-1, 1]) {
      const rootLeg = new THREE.Group(); rootLeg.position.set(sx * 0.52, -0.08, ld.z); body.add(rootLeg);
      const splay = new THREE.Group(); splay.rotation.z = sx * 1.02; rootLeg.add(splay);
      const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 5, 10), bodyMat)); thigh.position.set(0, -0.32, 0); splay.add(thigh);
      const knee = new THREE.Group(); knee.position.set(0, -0.5, 0); splay.add(knee);
      knee.rotation.z = sx * -1.1;
      const shin = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 4, 8), bellyMat)); shin.position.set(0, -0.24, 0); knee.add(shin);
      const foot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.46), bodyMat)); foot.position.set(0, -0.44, 0.1); knee.add(foot);
      for (let c = 0; c < 4; c++) { const claw = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 5), whiteMat); claw.position.set((c - 1.5) * 0.085, -0.46, 0.3); claw.rotation.x = 1.35; knee.add(claw); }
      this.legs.push({ root: rootLeg, splay, knee, sx, front: ld.front, z: ld.z });
    }

    // ── 강력하고 긴 꼬리 — 8관절 체인 (몸 뒤 z -1.45 → 약 -8.2, S자로 흔들림) ──
    const tailRoot = new THREE.Group(); tailRoot.position.set(0, 0.02, -1.45); body.add(tailRoot);
    this.tailJoints = [];
    const SEG = 0.78; this.TAIL_SEG = SEG;
    let parent = tailRoot;
    for (let i = 0; i < 8; i++) {
      const j = new THREE.Group(); j.position.set(0, 0, i === 0 ? 0 : -SEG); parent.add(j);
      const r0 = 0.46 - i * 0.045, r1 = 0.46 - (i + 1) * 0.045; const rr = Math.max(0.07, (r0 + r1) / 2);
      const seg = cast(new THREE.Mesh(new THREE.CapsuleGeometry(rr, SEG * 0.78, 4, 8), bodyMat));
      seg.rotation.x = Math.PI / 2; seg.scale.set(1.08, 0.74, 1); seg.position.set(0, 0, -SEG / 2); j.add(seg);
      if (i < 5) {
        const ridge = cast(new THREE.Mesh(new THREE.ConeGeometry(0.1 + 0.012 * (5 - i), 0.18, 4), accentMat));
        ridge.position.set(0, rr * 0.72 + 0.08, -SEG * 0.5); ridge.rotation.y = Math.PI / 4; ridge.scale.set(1.1, 1, 1.4); j.add(ridge);
      }
      this.tailJoints.push(j);
      parent = j;
    }
    const tip = cast(new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.8, 8), bodyMat)); tip.rotation.x = -Math.PI / 2; tip.position.set(0, 0, -SEG - 0.32); parent.add(tip);
    this.tailTip = tip;

    this.meta = { kind: 'croc', isCroc: true, legs: this.legs.length, tailJoints: this.tailJoints.length, osteoderms: osteo, bulb: !!this.bulb, mouthZ: 2.55, approxLength: 11.3 };
    attachDinoNameplate(this, sp);
    root.scale.setScalar(sp.scale);
    scene.add(root);
  }

  _applyFlash(k) {
    const q = Math.round(Math.max(0, Math.min(1, k || 0)) * 8) / 8;
    if (this._flashQ === q) return;
    this._flashQ = q;
    for (const f of this._flashMats) { f.m.emissive.copy(f.e).lerp(new THREE.Color(0xff6a4a), q * 0.85); f.m.emissiveIntensity = f.i + q * 1.8; }
  }

  update(dt, dn) {
    this.time += dt;
    const t = this.time;
    this._applyFlash(dn.hitFlash || 0);
    this.root.position.set(dn.x, 0, dn.z);
    this.root.rotation.y = dn.yaw;
    this.root.rotation.z = 0;
    // v12: 사망 — 옆으로 뒤집혀 널브러진다
    if (dn.state === 'dead' || dn.alive === false) {
      const fk = Math.min(1, (dn.deadT || 0) / 0.8);
      const fe = fk * fk * (3 - 2 * fk);
      this.root.rotation.z = (dn.deathSide || 1) * 1.18 * fe;
      this.root.position.y = 0.02 * fe;
      this.body.position.y = this.bodyBaseY - 0.3 * fe;
      this.body.rotation.y = 0; this.body.rotation.x = 0;
      this.jaw.rotation.x = 0.5 * fe; this.head.rotation.x = 0.25 * fe; this.head.rotation.y = 0.15 * fe; this.neck.rotation.x = 0.1 * fe;
      for (const L of this.legs) { L.root.rotation.y = 0; L.splay.rotation.z = L.sx * (1.02 - 0.45 * fe); L.knee.rotation.z = L.sx * -1.1 * (1 - 0.5 * fe); }
      for (let i = 0; i < this.tailJoints.length; i++) this.tailJoints[i].rotation.y = Math.sin(i * 0.6) * 0.22 * fe;
      return;
    }
    const ph = dn.phase || 0;
    const anim = dn.anim || 'idle';
    const run = anim === 'run' ? 1 : anim === 'walk' ? 0.55 : 0;
    const moving = run > 0;
    // ── 4다리 파충류 보행 (대각선 짝: 앞왼+뒤오 / 앞오+뒤왼) ──
    const offs = [0, Math.PI, Math.PI, 0];
    for (let i = 0; i < this.legs.length; i++) {
      const L = this.legs[i]; const p = ph + offs[i];
      const s = Math.sin(p), c = Math.cos(p);
      const sw = moving ? (0.3 + run * 0.32) : 0;
      L.root.rotation.y = s * sw;
      const lift = moving ? Math.max(0, -c) * (0.25 + run * 0.3) : 0;
      L.splay.rotation.z = L.sx * (1.02 - lift);
      L.knee.rotation.z = L.sx * (-1.1 + lift * 0.8);
    }
    // 몸통 실룩 + 상하 출렁
    this.body.position.y = this.bodyBaseY + (moving ? Math.abs(Math.sin(ph)) * 0.04 * (0.5 + run) : 0) + Math.sin(t * 1.4) * 0.015;
    this.body.rotation.y = moving ? Math.sin(ph) * 0.06 * (0.4 + run) : Math.sin(t * 0.6) * 0.015;
    this.body.rotation.x = run * 0.03; this.body.rotation.z = 0;

    let jawOpen = 0.03, headPitch = 0.05, headYaw = Math.sin(t * 0.7) * 0.07, neckPitch = 0;
    const roar = dn.roarT > 0 ? Math.min(1, dn.roarT / 0.4) : 0;
    if (roar > 0) { jawOpen = 0.5 * roar; headPitch = -0.3 * roar; neckPitch = -0.22 * roar; }
    if (anim === 'bite' || dn.state === 'bite') {
      const k = Math.max(0, Math.min(1, (dn.biteT || 0.42) / 0.42));
      const lunge = Math.sin((1 - k) * Math.PI);
      jawOpen = 0.12 + 0.72 * lunge; headPitch = 0.22 * lunge; neckPitch = 0.25 * lunge;
    }
    if (anim === 'eat') {
      const k = Math.max(0, Math.min(1, dn.eatPhase ?? 0));
      if (k < 0.55) {
        // ① 물고 좌우로 세차게 흔들며 버둥거리는 먹이 (악어 특유의 턱 흔들기)
        jawOpen = 0.45 + Math.sin(t * 18) * 0.26;
        headPitch = 0.22 + Math.sin(t * 9) * 0.08; headYaw = Math.sin(t * 15) * 0.55; neckPitch = 0.16;
        this.body.rotation.y += Math.sin(t * 7) * 0.06;
      } else {
        // ② 꿀꺽 삼킴
        const u = Math.min(1, (k - 0.55) / 0.45); const gulp = Math.sin(u * Math.PI);
        jawOpen = u < 0.4 ? 0.15 + 0.78 * (u / 0.4) : 0.08 + 0.24 * (1 - (u - 0.4) / 0.6);
        headPitch = 0.22 - 0.7 * gulp; neckPitch = 0.16 - 0.45 * gulp; headYaw = Math.sin(t * 5) * 0.08;
      }
    }
    let whipK = 0;
    if (anim === 'skill' || dn.state === 'skill') {
      // 데스 롤 / 꼬리 후려치기 — 웅크려 비틀다가 몸통과 거대 꼬리를 빠르게 회전시키며 주변을 쓸어 버린다
      const k = Math.max(0, Math.min(1, dn.skillPhase ?? 0));
      whipK = Math.sin(k * Math.PI);
      const spin = k < 0.25 ? -0.4 * (k / 0.25) : -0.4 + ((k - 0.25) / 0.75) * (Math.PI * 2.35);
      this.root.rotation.y = dn.yaw + spin;
      this.root.rotation.z = Math.sin(k * Math.PI * 4) * 0.34 * whipK;   // 데스 롤 — 옆으로 구르며 회전
      this.body.position.y += whipK * 0.22;
      this.body.rotation.z = Math.sin(k * Math.PI * 6) * 0.2 * whipK;
      jawOpen = 0.25 + 0.5 * whipK; headYaw = Math.sin(k * Math.PI * 5) * 0.4;
    }
    this.jaw.rotation.x = jawOpen;
    this.head.rotation.x = headPitch; this.head.rotation.y = headYaw;
    this.neck.rotation.x = neckPitch + Math.sin(t * 1.1) * 0.015;
    // ── 꼬리 S자 흔들림 (걸을수록 크게, 꼬리 끝으로 갈수록 넓게) ──
    const tPh = moving ? ph * 0.85 : t * 1.3;
    const tAmp = (moving ? 0.085 + run * 0.075 : 0.05) * (1 + whipK * 1.9);
    for (let i = 0; i < this.tailJoints.length; i++) {
      const j = this.tailJoints[i];
      j.rotation.y = Math.sin(tPh - i * 0.55) * tAmp * (1 + i * 0.12) + (whipK ? Math.sin(t * 16 - i * 0.7) * 0.16 * whipK : 0);
      j.rotation.x = Math.sin(t * 1.2 - i * 0.4) * 0.02 + run * 0.012;
    }
  }

  dispose() {
    disposeDinoNameplate(this);
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of this._tex) t.dispose();
  }
}

// ══════════════════════════════════════════════════════════════════════════
// 🐍 v12: 티타노보아 (Titanoboa) 3D 뷰 — 초대형 고대 뱀
//   v14: 전체 1/2.3 축소(약 5.6m · 14세그먼트) · v15: 굵기·높이는 그대로 두고 몸길이만 약 2배(약 10.8m · 28세그먼트)
//   다관절 몸통의 사인파 슬리더(slither) 이동 · 올리브/갈색 다이아몬드 무늬 · 납작한 삼각형 머리 · 작은 눈 · 들락거리는 붉은 혀
// ══════════════════════════════════════════════════════════════════════════
function boaSkinTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#8a7440'; g.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) for (let k = 0; k < 4; k++) {
    const cx = k * 64 + (r % 2 ? 32 : 0) + 16, cy = r * 32 + 16;
    g.fillStyle = '#3a2c15';
    g.beginPath(); g.moveTo(cx, cy - 13); g.lineTo(cx + 15, cy); g.lineTo(cx, cy + 13); g.lineTo(cx - 15, cy); g.closePath(); g.fill();
    g.fillStyle = '#5c4a22';
    g.beginPath(); g.moveTo(cx, cy - 7); g.lineTo(cx + 8, cy); g.lineTo(cx, cy + 7); g.lineTo(cx - 8, cy); g.closePath(); g.fill();
  }
  let a = 777; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  for (let i = 0; i < 700; i++) {
    const x = rnd() * 256, y = rnd() * 256, s = 2 + rnd() * 4;
    g.fillStyle = rnd() < 0.5 ? `rgba(150,130,80,${0.25 + rnd() * 0.25})` : `rgba(46,36,18,${0.25 + rnd() * 0.25})`;
    g.beginPath(); g.ellipse(x, y, s, s * 0.65, rnd() * 3, 0, 6.283); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 3); t.anisotropy = 8;
  return t;
}

export class BoaView {
  constructor(scene, sp) {
    this.scene = scene; this.sp = sp; this.time = 0;
    const skinTex = boaSkinTexture();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: skinTex, roughness: 0.5, metalness: 0.08 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: sp.belly, roughness: 0.66 });
    const accentMat = new THREE.MeshStandardMaterial({ color: sp.accent, roughness: 0.58 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x14110c, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f1dc, roughness: 0.42 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0x5a2a00, emissiveIntensity: 1.2 });
    const tongueMat = new THREE.MeshStandardMaterial({ color: 0xd62828, emissive: 0x4a0808, emissiveIntensity: 0.9, roughness: 0.4 });
    this.mats = { bodyMat, bellyMat, accentMat };
    this._tex = [skinTex];
    this._flashMats = [bodyMat, bellyMat, accentMat, darkMat, eyeMat, tongueMat].filter((m) => m && m.emissive).map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity || 0 }));
    this._flashQ = -1;
    const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
    const root = new THREE.Group(); this.root = root;

    // ── 몸통 세그먼트 (v15: 28개) — 머리 뒤(앞)에서 꼬리 끝까지 ──
    //   v14의 굵기(반지름 r)·높이·캡슐 모양·간격(SP 0.85)을 그대로 두고 세그먼트 수만 14 → 28 로 늘려 길이만 약 2배(약 10.8m)로 만든다.
    //   머리(headZ)와 첫 세그먼트 위치가 v14와 같아 목 연결부는 동일하다. config.js titanoboa.body.back(-21.25) = 마지막 세그먼트 z.
    this.N = 28;
    this.SP = 0.85;      // 세그먼트 간격(m) — v14와 동일
    this.headZ = 2.05;   // 머리 기준 위치(로컬 +Z) — 입 주변 z≈2.3 (먹이 앵커 2.05..2.4와 일치)
    // v15: 길어진 몸에 맞춘 파형 상수 — 몸 전체에 걸친 물결·감김의 마디 비율은 v14와 같게 유지
    this.WAVE = (0.82 * 13) / (this.N - 1);   // 슬리더 사인파 마디당 위상(≈0.395rad) — 파장도 2배
    this.SPAT = (1.05 * 13) / (this.N - 1);   // 스킬 감김·펼침 공간 주파수(마디당)
    this.AMP = 2;                             // 좌우 물결·감김 진폭 배율 — 길이 2배에 비례해 같은 S자 비율 유지
    this.rad = [];
    this.segs = [];
    for (let i = 0; i < this.N; i++) {
      const f = i / (this.N - 1);
      const r = 0.52 * Math.pow(1 - f * 0.86, 0.85) + 0.06; this.rad.push(r);
      const g = new THREE.Group(); root.add(g);
      const len = this.SP * 0.8;
      const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 12), bodyMat)); m.rotation.x = Math.PI / 2; m.position.z = -this.SP * 0.5; g.add(m);
      // 밝은 배쪽 비늘 (아래쪽)
      const bm = cast(new THREE.Mesh(new THREE.CapsuleGeometry(r * 0.9, len * 0.92, 4, 10), bellyMat)); bm.rotation.x = Math.PI / 2; bm.position.set(0, -r * 0.42, -this.SP * 0.5); bm.scale.set(0.82, 1, 0.55); g.add(bm);
      this.segs.push({ g, m, bm, r });
    }

    // ── 납작한 삼각형 머리 ──
    const head = new THREE.Group(); root.add(head); this.head = head;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.66); shape.lineTo(0.4, 0.1); shape.lineTo(0.3, -0.3); shape.lineTo(-0.3, -0.3); shape.lineTo(-0.4, 0.1); shape.closePath();
    const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 2 });
    plateGeo.rotateX(Math.PI / 2); plateGeo.translate(0, 0.1, 0);
    const plate = cast(new THREE.Mesh(plateGeo, bodyMat)); head.add(plate);
    // 아래턱 (열고 닫기)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.13, 0.02); head.add(jaw); this.jaw = jaw;
    const jawM = cast(new THREE.Mesh(plateGeo, bellyMat)); jawM.scale.set(0.84, 0.9, 0.9); jawM.position.set(0, -0.02, 0.0); jaw.add(jawM);
    // 작은 눈 + 눈썹 능선
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeMat); eye.position.set(sx * 0.24, 0.19, 0.3); head.add(eye);
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.06, 0.024), darkMat); slit.position.set(sx * 0.24, 0.21, 0.35); head.add(slit);
      const brow = cast(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.24), accentMat)); brow.position.set(sx * 0.25, 0.25, 0.27); brow.rotation.z = sx * -0.28; brow.rotation.y = sx * 0.22; head.add(brow);
      const nos = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), darkMat); nos.position.set(sx * 0.055, 0.14, 0.6); head.add(nos);
    }
    // 들락거리는 붉은 혀 (두 갈래 fork)
    const tongue = new THREE.Group(); tongue.position.set(0, -0.02, 0.62); head.add(tongue); this.tongue = tongue;
    for (const sx of [-1, 1]) { const pr = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.3), tongueMat); pr.position.set(sx * 0.032, 0, 0.15); pr.rotation.y = sx * 0.16; tongue.add(pr); }
    const tbase = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.2), tongueMat); tbase.position.set(0, 0, -0.02); tongue.add(tbase);
    tongue.visible = false;

    // 초기 자세(이름표 부착 전) — 직선으로 펼쳐 둔다
    for (let i = 0; i < this.N; i++) this.segs[i].g.position.set(0, this.rad[i] + 0.02, this.headZ - 0.35 - i * this.SP);
    head.position.set(0, this.rad[0] + 0.05, this.headZ);

    // v15: 실제 모델 길이(머리 끝~꼬리 끝) = 로컬 24.88 × sp.scale ≈ 10.8m (v14 12.98 × 1/2.3 ≈ 5.6m)
    this.meta = { kind: 'boa', isBoa: true, segments: this.N, approxLength: +(24.88 * sp.scale).toFixed(1), localLength: 24.88, lengthK: 2, hasTongue: true, triangularHead: true, diamondSkin: true };
    attachDinoNameplate(this, sp);
    root.scale.setScalar(sp.scale);
    scene.add(root);
  }

  _applyFlash(k) {
    const q = Math.round(Math.max(0, Math.min(1, k || 0)) * 8) / 8;
    if (this._flashQ === q) return;
    this._flashQ = q;
    for (const f of this._flashMats) { f.m.emissive.copy(f.e).lerp(new THREE.Color(0xff6a4a), q * 0.85); f.m.emissiveIntensity = f.i + q * 1.8; }
  }

  update(dt, dn) {
    this.time += dt;
    const t = this.time;
    this._applyFlash(dn.hitFlash || 0);
    this.root.position.set(dn.x, 0, dn.z);
    this.root.rotation.y = dn.yaw;
    this.root.rotation.z = 0;
    const N = this.N, SP = this.SP, HZ = this.headZ, WAVE = this.WAVE, SPAT = this.SPAT, AMP = this.AMP;
    const ph = dn.phase || 0, anim = dn.anim || 'idle';
    const run = anim === 'run' ? 1 : anim === 'walk' ? 0.5 : 0;
    const moving = run > 0;
    const dead = dn.state === 'dead' || dn.alive === false;
    const isSkill = !dead && (anim === 'skill' || dn.state === 'skill');
    const k = isSkill ? Math.max(0, Math.min(1, dn.skillPhase ?? 0)) : 0;
    const eatK = !dead && anim === 'eat' ? Math.max(0, Math.min(1, dn.eatPhase ?? 0)) : 0;

    // 스킬(휘감아 날리기) — 웅크려 감았다가 강하게 펼치며 회전
    let coil = 0, flare = 0, headLift = 0;
    if (isSkill) {
      if (k < 0.45) { const u = k / 0.45; coil = u * u * (3 - 2 * u); headLift = coil * 0.55; this.root.rotation.y = dn.yaw - 0.5 * coil; }
      else {
        const b = (k - 0.45) / 0.55;
        coil = Math.max(0, 1 - b / 0.18);
        flare = Math.sin(Math.min(1, b / 0.5) * Math.PI);
        headLift = (1 - Math.min(1, b * 1.6)) * 0.55;
        this.root.rotation.y = dn.yaw - 0.5 + Math.pow(Math.min(1, b / 0.55), 0.6) * Math.PI * 2.25;
        this.root.position.y = flare * 0.22;
      }
    }
    const deadK = dead ? Math.min(1, (dn.deadT || 0) / 0.9) : 0;
    const dE = deadK * deadK * (3 - 2 * deadK);

    // ── 슬리더(slither) 사인파: 머리에서 꼬리로 진행하는 측면 물결 ──
    const wPhase = moving ? ph : t * 1.5;
    const wAmp = (moving ? (0.2 + run * 0.38) : 0.12) * AMP;
    const biteK = (!dead && (anim === 'bite' || dn.state === 'bite')) ? Math.sin((1 - Math.max(0, Math.min(1, (dn.biteT || 0.42) / 0.42))) * Math.PI) : 0;
    const lunge = biteK * 0.9;
    const biteShake = eatK > 0 && eatK < 0.55 ? Math.sin(t * 15) * 0.42 : 0;
    const pullBack = eatK >= 0.55 ? ((eatK - 0.55) / 0.45) * 0.42 : 0;
    const xs = new Float32Array(N + 1), zs = new Float32Array(N + 1), ys = new Float32Array(N + 1);
    // 인덱스 0 = 머리, 1..N = 세그먼트
    xs[0] = Math.sin(wPhase + 0.5) * wAmp * 0.5 + coil * 0.25 * Math.sin(0.4) + biteShake;
    zs[0] = HZ + lunge - pullBack;
    ys[0] = this.rad[0] + 0.04 + headLift + (isSkill ? Math.sin(k * Math.PI) * 0.02 : 0);
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      const taper = 0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.08 + f * 0.9));
      const lat = wAmp * taper * Math.sin(wPhase - (i + 1) * WAVE);
      const coilLat = coil * 1.35 * AMP * Math.sin(i * SPAT + 0.4) * (1 - f * 0.25);
      const flareLat = -flare * 0.95 * AMP * Math.sin(i * SPAT + 0.4) * (1 - f * 0.4);
      let x = lat + coilLat + flareLat;
      let z = HZ - 0.35 - i * SP * (1 - 0.42 * coil + 0.05 * flare) + lunge * Math.max(0, 1 - i * 0.1);
      let y = this.rad[i] + 0.02 + coil * 0.12 * Math.max(0, 1 - f * 2) + flare * 0.06;
      if (dead) { x = x * (1 - dE) + Math.sin(i * 0.7 * (13 / (N - 1)) + 0.6) * 1.0 * AMP * (1 - f * 0.5) * dE; y = y * (1 - dE) + (this.rad[i] * 0.55 + 0.02) * dE; }
      xs[i + 1] = x; zs[i + 1] = z; ys[i + 1] = y;
    }
    // 꼬리 끝 여분 점 (접선 계산용)
    const tx = 2 * xs[N] - xs[N - 1], tz = 2 * zs[N] - zs[N - 1], ty = 2 * ys[N] - ys[N - 1];
    const yawAt = (i) => { const ax = i === 0 ? xs[0] : xs[i - 1], az = i === 0 ? zs[0] : zs[i - 1]; const bx = i === N ? tx : xs[i + 1], bz = i === N ? tz : zs[i + 1]; return Math.atan2(ax - bx, az - bz); };
    // 세그먼트 배치 + 방향
    for (let i = 0; i < N; i++) {
      const s = this.segs[i], idx = i + 1;
      s.g.position.set(xs[idx], ys[idx], zs[idx]);
      s.g.rotation.y = yawAt(idx);
      // 먹이 삼킴 — 목구멍을 따라 내려가는 혹(bulge)
      let fat = 0;
      if (eatK >= 0.55) { const bpos = ((eatK - 0.55) / 0.45) * (N * 0.8) - 0.5; const dd = i - bpos; fat = Math.exp(-(dd * dd) / 1.5); }
      if (isSkill && coil > 0.05) fat = Math.max(fat, -0.12 * coil);
      s.m.scale.set(1 + fat * 0.5, 1, 1 + fat * 0.5);
      s.bm.scale.set(0.82 * (1 + fat * 0.5), 1, 0.55 * (1 + fat * 0.5));
    }
    // 머리 배치 — 접선 방향 + 물기/먹이 흔들기 + 고개 들기
    const hyaw = Math.atan2(xs[0] - xs[1], zs[0] - zs[1]);
    this.head.position.set(xs[0], ys[0], zs[0]);
    this.head.rotation.y = hyaw + (eatK > 0 && eatK < 0.55 ? Math.sin(t * 11) * 0.4 : 0);
    this.head.rotation.x = -Math.min(0.9, headLift * 1.5) * (coil > 0 || isSkill ? 1 : 0.6) - (dead ? 0.2 * dE : 0) + (eatK >= 0.55 ? Math.sin(Math.min(1, (eatK - 0.55) / 0.45) * Math.PI) * 0.28 : 0);
    // 입 벌림: 포효·물기·먹이·스킬
    let jawOpen = 0.02;
    const roar = dn.roarT > 0 ? Math.min(1, dn.roarT / 0.4) : 0;
    if (roar > 0) jawOpen = 0.55 * roar;
    if (biteK > 0) jawOpen = 0.15 + 0.72 * biteK;
    if (eatK > 0) jawOpen = eatK < 0.55 ? 0.35 + Math.sin(t * 20) * 0.25 : Math.max(0.05, 0.5 * Math.sin(Math.min(1, (eatK - 0.55) / 0.45) * Math.PI));
    if (isSkill) jawOpen = 0.25 + 0.55 * Math.sin(k * Math.PI);
    if (dead) jawOpen = 0.45 * dE;
    this.jaw.rotation.x = jawOpen;
    // 혀: 주기적으로 빠르게 날름(flick)
    const cyc = t % 1.35;
    const flick = dead ? 0 : (cyc < 0.42 ? Math.sin((cyc / 0.42) * Math.PI) : 0);
    this.tongue.visible = flick > 0.04;
    if (this.tongue.visible) { this.tongue.position.z = 0.62 + flick * 0.5; this.tongue.rotation.y = Math.sin(t * 26) * 0.18 * flick; }
  }

  dispose() {
    disposeDinoNameplate(this);
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
    for (const t of this._tex) t.dispose();
  }
}

// ── 🦖 육식공룡 3D 뷰 (쥬라기 공원 우리 — 종별 절차 생성 관절 모델) ──────────
// sp: DINO_SPECIES 항목 { id, feature, color, belly, accent, scale }
export class DinoView {
  constructor(scene, sp) {
    // 🦖 D-렉스는 6지·돔형 머리 전용 모델(DrexView)로 위임한다 (v7)
    if ((sp.feature || 'rex') === 'drex') return new DrexView(scene, sp);
    // 🐊🐍 v12: 사르코수쿠스(거대 악어) · 티타노보아(초대형 뱀)는 전용 모델로 위임
    if (sp.feature === 'croco') return new CrocView(scene, sp);
    if (sp.feature === 'boa') return new BoaView(scene, sp);
    this.scene = scene;
    this.sp = sp;
    this.time = 0;
    const bodyMat = new THREE.MeshStandardMaterial({ color: sp.color, roughness: 0.78, metalness: 0.04 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: sp.belly, roughness: 0.82 });
    const accentMat = new THREE.MeshStandardMaterial({ color: sp.accent, roughness: 0.7 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.6 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf5f0e0, roughness: 0.5, emissive: 0xfff1c8, emissiveIntensity: 0.25 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: sp.feature === 'drex' ? 0xff3b30 : 0xffd23f, emissive: sp.feature === 'drex' ? 0x7a0f0a : 0x664400, emissiveIntensity: 0.9 });
    this.mats = { bodyMat, bellyMat, accentMat };
    this._flashMats = [bodyMat, bellyMat, accentMat, darkMat, whiteMat, eyeMat].filter((m) => m && m.emissive).map((m) => ({ m, e: m.emissive.clone(), i: m.emissiveIntensity || 0 }));
    this._flashQ = -1;
    const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
    const feat = sp.feature || 'rex';
    const longSnout = feat === 'longsnout';
    const smallArms = feat === 'rex' || feat === 'giga' || feat === 'carno';
    const bigArms = feat === 'indominus' || feat === 'drex' || feat === 'raptor';

    const root = new THREE.Group(); this.root = root;
    const body = new THREE.Group(); body.position.y = 1.45; root.add(body); this.body = body;

    // 몸통 (앞 +Z)
    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.56, 1.5, 6, 14), bodyMat));
    torso.rotation.x = Math.PI / 2; torso.position.set(0, 0.05, 0); body.add(torso);
    const belly = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 1.35, 5, 12), bellyMat));
    belly.rotation.x = Math.PI / 2; belly.position.set(0, -0.16, 0.05); belly.scale.set(0.92, 1, 0.85); body.add(belly);
    const chestM = cast(new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 12), bodyMat));
    chestM.position.set(0, 0.08, 0.78); chestM.scale.set(1, 1.02, 1.05); body.add(chestM);

    // 목 + 머리
    const neck = new THREE.Group(); neck.position.set(0, 0.3, 1.25); body.add(neck); this.neck = neck;
    const neckLen = feat === 'raptor' ? 0.75 : feat === 'drex' ? 0.55 : 0.62;
    const neckM = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.33, neckLen, 5, 12), bodyMat));
    neckM.rotation.x = 1.05; neckM.position.set(0, 0.28, 0.22); neck.add(neckM);
    const head = new THREE.Group(); head.position.set(0, 0.56, 0.52); neck.add(head); this.head = head;
    const headScale = feat === 'rex' ? 1.28 : feat === 'drex' ? 1.45 : feat === 'indominus' ? 1.15 : feat === 'carno' ? 1.1 : feat === 'raptor' ? 0.92 : 1.0;
    const hs = headScale;
    const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), bodyMat));
    skull.position.set(0, 0.08, 0.05); skull.scale.set(0.95 * (longSnout ? 0.7 : 1), 0.9 * hs, 1.05 * hs); head.add(skull);
    const snoutLen = longSnout ? 0.95 : feat === 'raptor' ? 0.42 : 0.56 * hs;
    const snoutW = longSnout ? 0.24 : 0.3 * (feat === 'raptor' ? 0.8 : 1);
    const snout = cast(new THREE.Mesh(new THREE.BoxGeometry(snoutW, 0.26 * hs, snoutLen), bodyMat));
    snout.position.set(0, 0.02, 0.3 + snoutLen * 0.35); head.add(snout);
    if (longSnout) {
      const snoutTip = cast(new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), bodyMat));
      snoutTip.position.set(0, 0.02, 0.3 + snoutLen * 0.85); snoutTip.scale.set(1.1, 0.85, 1.15); head.add(snoutTip);
    }
    // 아래턱 (열고 닫기 + 물기/먹기)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.1, 0.12); head.add(jaw); this.jaw = jaw;
    const jawM = cast(new THREE.Mesh(new THREE.BoxGeometry(snoutW * 0.9, 0.14 * hs, snoutLen * 0.95), bellyMat));
    jawM.position.set(0, -0.03, 0.16 + snoutLen * 0.35); jaw.add(jawM);
    // 이빨
    for (let k = 0; k < 6; k++) {
      const z = 0.22 + (k / 5) * (snoutLen * 0.85);
      for (const sx of [-1, 1]) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.15, 5), whiteMat);
        tooth.position.set(sx * snoutW * 0.42, -0.09, z); tooth.rotation.x = Math.PI; head.add(tooth);
        const tooth2 = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), whiteMat);
        tooth2.position.set(sx * snoutW * 0.38, 0.04, z); jaw.add(tooth2);
      }
    }
    // 눈
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), eyeMat);
      eye.position.set(sx * 0.26 * (longSnout ? 0.8 : 1), 0.16 * hs, 0.16); head.add(eye);
    }
    // 종별 머리 장식
    if (feat === 'horns') { // 카르노타우루스: 눈 위 뿔 2개
      for (const sx of [-1, 1]) {
        const horn = cast(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.42, 8), accentMat));
        horn.position.set(sx * 0.2, 0.36, 0.12); horn.rotation.x = -0.7; head.add(horn);
      }
    } else if (feat === 'crest') { // 알로사우루스: 눈 위 머리 볏
      for (const sx of [-1, 1]) {
        const crest = cast(new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 6), accentMat));
        crest.position.set(sx * 0.16, 0.03, -0.06); crest.rotation.x = -0.35; crest.scale.set(0.6, 1, 1.1); head.add(crest);
      }
    } else if (feat === 'frill') { // 딜로포사우루스: 목 프릴(목 둘레 부채 — 먹이/위협 때 펼침)
      const frill = new THREE.Group(); frill.position.set(0, 0.1, -0.1); head.add(frill); this.frill = frill;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 18), new THREE.MeshStandardMaterial({ color: sp.accent, roughness: 0.7, emissive: 0x3a0f0a, emissiveIntensity: 0.35 }));
      disc.rotation.x = Math.PI / 2; frill.add(disc);
      frill.scale.setScalar(0.55);
    } else if (feat === 'indominus') { // 등 가시 + 이마 뿔
      for (let k = 0; k < 4; k++) { const spike = cast(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 6), accentMat)); spike.position.set(0, 0.38, -0.1 - k * 0.14); head.add(spike); }
      const horn = cast(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 6), accentMat)); horn.position.set(0, 0.4, 0.06); head.add(horn);
    } else if (feat === 'drex') { // 기괴하게 찌그러진 두개골 — 이마 돌기와 비대칭 턱
      const lump = cast(new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), bodyMat)); lump.position.set(0.08, 0.34, 0.02); lump.scale.set(1, 0.8, 1); head.add(lump);
      const lump2 = cast(new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), accentMat)); lump2.position.set(-0.15, 0.3, 0.1); head.add(lump2);
      const horn2 = cast(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.36, 6), accentMat)); horn2.position.set(-0.18, 0.42, 0.02); horn2.rotation.z = 0.4; head.add(horn2);
    }

    // 등 장식
    if (feat === 'sail') { // 스피노사우루스: 등 돛
      const sail = new THREE.Group(); body.add(sail);
      for (let k = 0; k < 6; k++) {
        const h = 0.62 + Math.sin((k / 5) * Math.PI) * 0.55;
        const spike = cast(new THREE.Mesh(new THREE.ConeGeometry(0.26, h, 4), accentMat));
        spike.position.set(0, 0.55 + h * 0.35, 0.62 - k * 0.3); spike.rotation.x = 0; spike.scale.set(0.22, 1, 1); sail.add(spike);
      }
    } else if (feat === 'giga' || feat === 'indominus' || feat === 'drex' || feat === 'rex') {
      const n = feat === 'drex' ? 7 : 5;
      for (let k = 0; k < n; k++) {
        const spike = cast(new THREE.Mesh(new THREE.ConeGeometry(0.1, feat === 'drex' ? 0.42 : 0.28, 6), accentMat));
        spike.position.set(0, 0.58, 0.85 - k * 0.36); body.add(spike);
      }
    } else if (feat === 'raptor') {
      for (let k = 0; k < 3; k++) { const spike = cast(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), accentMat)); spike.position.set(0, 0.5, 0.4 - k * 0.4); body.add(spike); }
    }

    // 꼬리
    const tail = new THREE.Group(); tail.position.set(0, 0.1, -0.95); body.add(tail); this.tail = tail;
    const t1 = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.0, 4, 10), bodyMat)); t1.rotation.x = Math.PI / 2; t1.position.set(0, 0, -0.55); tail.add(t1);
    const tailTip = new THREE.Group(); tailTip.position.set(0, 0, -1.15); tail.add(tailTip); this.tailTip = tailTip;
    const t2Len = feat === 'raptor' ? 1.4 : 1.1;
    const t2 = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.22, t2Len, 4, 8), bodyMat)); t2.rotation.x = Math.PI / 2; t2.position.set(0, 0, -t2Len * 0.55); tailTip.add(t2);
    const t3 = cast(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.8, 8), bodyMat)); t3.rotation.x = -Math.PI / 2; t3.position.set(0, 0, -t2Len - 0.35); tailTip.add(t3);

    // 다리 (두 발 — 공룡형) — 몸통 뒤/옆에 붙인다
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(sx * 0.44, -0.02, 0.05); body.add(hip);
      const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.55, 5, 10), bodyMat)); thigh.position.set(0, -0.35, 0.02); hip.add(thigh);
      const shin = new THREE.Group(); shin.position.set(0, -0.72, 0); hip.add(shin);
      const shinM = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.5, 4, 8), bellyMat)); shinM.position.set(0, -0.32, 0); shin.add(shinM);
      const foot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.56), bodyMat)); foot.position.set(0, -0.64, 0.16); shin.add(foot);
      for (let c = 0; c < 3; c++) { const claw = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 5), whiteMat); claw.position.set((c - 1) * 0.11, -0.66, 0.44); claw.rotation.x = 1.4; shin.add(claw); }
      this.legs.push({ hip, shin });
    }

    // 앞발 (티라노·기가 등은 아주 작게, 인도미누스·D-렉스·랩터는 길게)
    this.arms = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(sx * 0.56, 0.05, 0.95); body.add(sh);
      const armLen = bigArms ? (feat === 'drex' ? 0.95 : feat === 'indominus' ? 0.8 : 0.55) : 0.34;
      const armM = cast(new THREE.Mesh(new THREE.CapsuleGeometry(bigArms ? 0.13 : 0.09, armLen, 4, 8), bodyMat));
      armM.position.set(0, -armLen * 0.5, 0.06); armM.rotation.x = 0.45; sh.add(armM);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 5), whiteMat);
      claw.position.set(0, -armLen - 0.05, 0.2); claw.rotation.x = 1.5; sh.add(claw);
      this.arms.push(sh);
    }

    attachDinoNameplate(this, sp); // 머리 위 이름표 (v7)
    root.scale.setScalar(sp.scale);
    scene.add(root);
  }

  _applyFlash(k) {
    const q = Math.round(Math.max(0, Math.min(1, k || 0)) * 8) / 8;
    if (this._flashQ === q) return;
    this._flashQ = q;
    for (const f of this._flashMats) {
      f.m.emissive.copy(f.e).lerp(new THREE.Color(0xff6a4a), q * 0.85);
      f.m.emissiveIntensity = f.i + q * 1.8;
    }
  }

  update(dt, dn) {
    this.time += dt;
    const t = this.time;
    this._applyFlash(dn.hitFlash || 0);
    this.root.position.set(dn.x, 0, dn.z);
    this.root.rotation.y = dn.yaw;
    // v9: 공룡 사망 — 옆으로 무겁게 쓰러져 넣는다
    if (dn.state === 'dead' || dn.alive === false) {
      const fk = Math.min(1, (dn.deadT || 0) / 0.75);
      const fe = fk * fk * (3 - 2 * fk);
      this.root.rotation.z = (dn.deathSide || 1) * 1.42 * fe;
      this.root.position.y = 0.05 * fe;
      const ph = dn.phase || 0; void ph;
      this.legs[0].hip.rotation.x = 0.35 * fe; this.legs[1].hip.rotation.x = -0.25 * fe;
      this.legs[0].shin.rotation.x = 0.45 * fe; this.legs[1].shin.rotation.x = 0.3 * fe;
      for (let i = 0; i < this.arms.length; i++) this.arms[i].rotation.x = 0.5 * fe;
      this.jaw.rotation.x = 0.42 * fe;
      this.head.rotation.x = 0.3 * fe; this.head.rotation.y = 0.2 * fe;
      this.neck.rotation.x = 0.2 * fe;
      this.body.position.y = 1.45 - 0.22 * fe;
      this.body.rotation.x = 0.08 * fe;
      return;
    }
    this.root.rotation.z = 0; this.root.position.y = 0;
    const ph = dn.phase || 0;
    const anim = dn.anim || 'idle';
    const run = anim === 'run' ? 1 : anim === 'walk' ? 0.5 : 0;
    const sw = anim === 'idle' ? 0 : (0.35 + run * 0.5);
    // 다리 걸음
    const s0 = Math.sin(ph), s1 = Math.sin(ph + Math.PI);
    this.legs[0].hip.rotation.x = s0 * sw;
    this.legs[1].hip.rotation.x = s1 * sw;
    this.legs[0].shin.rotation.x = Math.max(0, -Math.cos(ph)) * sw * 0.9 + run * 0.15;
    this.legs[1].shin.rotation.x = Math.max(0, -Math.cos(ph + Math.PI)) * sw * 0.9 + run * 0.15;
    // 몸통 흔들림
    this.body.position.y = 1.45 + Math.abs(Math.sin(ph)) * 0.06 * run + Math.sin(t * 1.6) * 0.02;
    this.body.rotation.x = run * 0.06 + Math.sin(ph * 2) * 0.02 * run;
    this.body.rotation.z = 0;
    // 목·머리 기본 자세 + 포효/물기/먹기/삼킴
    let jawOpen = 0.03, headPitch = 0.06, headYaw = Math.sin(t * 0.8) * 0.06, neckPitch = 0, frill = 0.55;
    const roar = dn.roarT > 0 ? Math.min(1, dn.roarT / 0.4) : 0;
    if (roar > 0) { jawOpen = 0.42 * roar; headPitch = -0.35 * roar; neckPitch = -0.25 * roar; frill = 1; }
    if (anim === 'bite' || dn.state === 'bite') {
      const k = Math.max(0, Math.min(1, (dn.biteT || 0.42) / 0.42));
      const lunge = Math.sin((1 - k) * Math.PI);
      jawOpen = 0.1 + 0.55 * lunge; headPitch = 0.35 * lunge; neckPitch = 0.3 * lunge; frill = 1;
    }
    if (anim === 'slash' || dn.state === 'slash') {
      // v9: 랩터 할퀴기 — 낮게 날아올라 앞발톱을 휘두르고 뒷발로 차는 동작
      const k = Math.max(0, Math.min(1, 1 - (dn.slashT ?? 0) / 0.4));
      const jump = Math.sin(k * Math.PI);
      this.body.position.y += jump * 0.62;
      this.body.rotation.x += 0.42 * jump;
      this.body.rotation.z = Math.sin(k * Math.PI * 2) * 0.2;
      this.legs[0].hip.rotation.x = -1.05 * jump - 0.15 * (1 - jump);
      this.legs[1].hip.rotation.x = -0.35 * jump + 0.2;
      this.legs[0].shin.rotation.x = 1.0 * jump;
      this.legs[1].shin.rotation.x = 0.45 * jump;
      for (let i = 0; i < this.arms.length; i++) {
        this.arms[i].rotation.x = -1.35 * jump - 0.25;
        this.arms[i].rotation.z = (i === 0 ? -1 : 1) * (-0.35 + Math.sin(k * 22 + i * 1.5) * 0.65);
      }
      jawOpen = 0.15 + 0.55 * jump; headPitch = 0.35 * jump; neckPitch = 0.25 * jump; frill = 1;
    }
    if (anim === 'eat') {
      const k = Math.max(0, Math.min(1, dn.eatPhase ?? 0));
      if (k < 0.55) {
        // ① 물려서 흔들며 버둥거리는 먹이 — 턱을 크게 벌렸다 닫으며 씹는다
        jawOpen = 0.42 + Math.sin(t * 18) * 0.28;
        headPitch = 0.30 + Math.sin(t * 9) * 0.10;
        headYaw = Math.sin(t * 16) * 0.5;
        neckPitch = 0.22;
        frill = 1;
      } else {
        // ② 꿀꺽 삼킴 — 턱을 활짝 벌렸다가 크게 닫고 고개를 쳐든다
        const u = Math.min(1, (k - 0.55) / 0.45);
        const gulp = Math.sin(u * Math.PI);
        jawOpen = u < 0.4 ? 0.15 + 0.75 * (u / 0.4) : 0.09 + 0.25 * (1 - (u - 0.4) / 0.6);
        headPitch = 0.3 - 0.75 * gulp;
        neckPitch = 0.2 - 0.5 * gulp;
        headYaw = Math.sin(t * 5) * 0.08;
        frill = 0.8;
      }
    }
    // v10: 종별 고유 스킬 애니메이션 — 꼬리 치기 · 발톱 할퀴기 · 박치기 · 펀치 · 도약 발차기 등
    if (anim === 'skill' || dn.state === 'skill') {
      const k = Math.max(0, Math.min(1, dn.skillPhase ?? 0));
      const sid = dn.skillId || (this.sp && this.sp.skill && this.sp.skill.id) || '';
      const sw = Math.sin(k * Math.PI);
      const wind = k < 0.45 ? k / 0.45 : Math.max(0, 1 - (k - 0.45) / 0.25);
      const strike = k >= 0.42 ? Math.min(1, (k - 0.42) / 0.3) : 0;
      jawOpen = 0.08 + 0.5 * sw; frill = 1;
      if (sid === 'tailSweep') {
        this.root.rotation.y = dn.yaw + (k - 0.5) * Math.PI * 2.1; // 몸을 크게 한 바퀴 돌려 꼬리로 쓸어 버린다
        this.body.rotation.z = Math.sin(k * Math.PI) * 0.22;
        this.tail.rotation.y = 1.2 * Math.sin(k * Math.PI);
        for (let i = 0; i < this.arms.length; i++) this.arms[i].rotation.x = -0.3 * sw;
      } else if (sid === 'clawSwipe' || sid === 'clawSweep') {
        const swing = Math.sin(k * Math.PI * 2);
        for (let i = 0; i < this.arms.length; i++) {
          this.arms[i].rotation.x = -1.5 * wind + 1.1 * strike;
          this.arms[i].rotation.z = (i === 0 ? -1 : 1) * (0.5 + swing * 0.8);
        }
        this.body.rotation.x += -0.2 * wind + 0.35 * strike;
        neckPitch = -0.2 * wind + 0.3 * strike;
      } else if (sid === 'clawSlam') {
        for (let i = 0; i < this.arms.length; i++) { this.arms[i].rotation.x = -1.85 * wind + 1.3 * strike; this.arms[i].rotation.z = (i === 0 ? -1 : 1) * 0.25; }
        this.body.rotation.x += -0.25 * wind + 0.42 * strike;
        this.body.position.y += 0.25 * wind - 0.12 * strike;
      } else if (sid === 'punch') {
        for (let i = 0; i < this.arms.length; i++) { this.arms[i].rotation.x = -1.35 * strike; this.arms[i].rotation.z = (i === 0 ? 1 : -1) * 0.35; }
        this.body.rotation.x += -0.18 * wind + 0.22 * strike;
        this.body.rotation.y = 0.22 * wind - 0.3 * strike;
      } else if (sid === 'headbutt' || sid === 'hornCharge' || sid === 'frillRush' || sid === 'leapKick') {
        const p = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        headPitch = 0.55 * p + 0.2 * strike; neckPitch = 0.4 * p;
        this.body.rotation.x += 0.32 * p + 0.15 * strike;
        this.body.position.y += (sid === 'leapKick' ? 0.55 : 0.12) * p;
      }
    }
    this.jaw.rotation.x = jawOpen;
    this.head.rotation.x = headPitch;
    this.head.rotation.y = headYaw;
    this.neck.rotation.x = neckPitch + Math.sin(t * 1.1) * 0.02;
    if (this.frill) this.frill.scale.setScalar(frill);
    // 꼬리 흔들
    this.tail.rotation.y = Math.sin(ph * 0.5 + t * 0.8) * (0.12 + run * 0.18);
    this.tail.rotation.x = Math.sin(t * 1.3) * 0.04 + run * 0.08;
    this.tailTip.rotation.y = Math.sin(ph * 0.5 + t * 0.8 + 0.6) * (0.15 + run * 0.2);
    // 앞발 흔들 (할퀴기 동작은 위에서 따로 덮어쓴다)
    if (!(anim === 'slash' || dn.state === 'slash' || anim === 'skill' || dn.state === 'skill')) {
      for (let i = 0; i < this.arms.length; i++) this.arms[i].rotation.x = Math.sin(t * 2 + i * 3) * 0.08 - (anim === 'eat' ? 0.3 : 0);
    }
  }

  dispose() {
    disposeDinoNameplate(this);
    this.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
  }
}

// ── 🚁 헬리콥터 3D 뷰 (지명수배 별 5 이상 — 선회 + 스포트라이트) ──────────────
export class HeliView {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2f3b32, roughness: 0.55, metalness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b2020, roughness: 0.5, metalness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.75 });
    const cast = (m) => { m.castShadow = true; return m; };
    const body = cast(new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 2.6, 6, 14), bodyMat));
    body.rotation.x = Math.PI / 2; body.scale.set(1, 1, 0.88); this.root.add(body);
    const cabin = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 12), glassMat);
    cabin.position.set(0, 0.15, 1.5); cabin.scale.set(0.95, 0.8, 1.15); this.root.add(cabin);
    const boom = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, 3.6, 10), bodyMat));
    boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.2, -3.1); this.root.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.1, 0.9), darkMat); fin.position.set(0, 0.65, -4.85); this.root.add(fin);
    // 메인 로터
    this.rotor = new THREE.Group(); this.rotor.position.set(0, 0.95, 0); this.root.add(this.rotor);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 8), darkMat); mast.position.y = -0.25; this.rotor.add(mast);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 5.4), darkMat);
      blade.rotation.y = (i * Math.PI) / 2; blade.position.set(0, 0, 0); blade.translateZ(2.7);
      this.rotor.add(blade);
    }
    // 테일 로터
    this.tailRotor = new THREE.Group(); this.tailRotor.position.set(0.2, 0.65, -4.85); this.root.add(this.tailRotor);
    for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.3, 0.14), darkMat); b.rotation.x = (i * Math.PI) / 2; this.tailRotor.add(b); }
    // 착륙 스키드
    for (const sx of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), darkMat); skid.rotation.x = Math.PI / 2; skid.position.set(sx * 0.8, -0.95, 0.2); this.root.add(skid);
      for (const sz of [-0.8, 0.9]) { const strut = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.6, 0.07), darkMat); strut.position.set(sx * 0.75, -0.65, sz); this.root.add(strut); }
    }
    // 스포트라이트 빛기둥 (아래로 비추는 반투명 원뿔)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 11, 16, 1, true), beamMat);
    beam.position.set(0, -6.6, 0.6); beam.rotation.x = Math.PI; this.root.add(beam); this.beam = beam;
    this.light = new THREE.PointLight(0xfff1c0, 0, 0, 1);
    this.root.add(this.light);
    this.root.scale.setScalar(1.35);
    scene.add(this.root);
  }
  update(dt, h) {
    this.root.position.set(h.x, h.y, h.z);
    this.root.rotation.y = h.yaw;
    this.root.rotation.z = Math.sin(h.t * 0.9) * 0.08;
    this.root.rotation.x = -0.06;
    this.rotor.rotation.y += dt * 34;
    this.tailRotor.rotation.x += dt * 46;
  }
  dispose() { this.scene.remove(this.root); this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
}

// ══════════════════════════════════════════════════════════════
// 🦸 v12: 히어로 변신 연출 — 붉은/황금 망토(움직일 때 펄럭임) + 은은한 에너지 오라 + 빛나는 눈
//   · 망토: 어깨 뒤에 매단 동적 리본 메쉬(5×10 버텍스)를 매 프레임 포즈 리그 노드에서 계산
//   · 오라: 가산 혼합 구체 + 발밑 회전 고리 + 점광 / 눈: 두 눈 위치의 발광 스프라이트(눈 레이저 때 강하게)
// ══════════════════════════════════════════════════════════════
function heroCapeTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#c1121f'); gr.addColorStop(0.55, '#e63946'); gr.addColorStop(1, '#ffb703');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#ffd24a'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 246);
  g.strokeStyle = '#ffefb0'; g.lineWidth = 3; g.strokeRect(13, 13, 102, 230);
  g.fillStyle = '#ffd24a'; g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 12 : 28; const x = 64 + Math.cos(a) * r, y = 118 + Math.sin(a) * r; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function heroGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,245,210,1)'); gr.addColorStop(0.35, 'rgba(255,170,70,0.85)'); gr.addColorStop(1, 'rgba(255,70,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class HeroFx {
  constructor(scene) {
    this.scene = scene; this.time = 0; this.on = false; this.eyeGlow = 0; this.flutterBoost = 1;
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    // ── 망토 (동적 리본) ──
    this.C = 4; this.R = 9;
    const nv = (this.C + 1) * (this.R + 1);
    this._capePos = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2); const idx = [];
    for (let r = 0; r <= this.R; r++) for (let c = 0; c <= this.C; c++) { const k = r * (this.C + 1) + c; uv[k * 2] = c / this.C; uv[k * 2 + 1] = 1 - r / this.R; }
    for (let r = 0; r < this.R; r++) for (let c = 0; c < this.C; c++) { const a = r * (this.C + 1) + c, b = a + 1, d = a + this.C + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this._capePos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.capeTex = heroCapeTexture();
    this.capeMat = new THREE.MeshStandardMaterial({ map: this.capeTex, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, emissive: 0x5a1010, emissiveIntensity: 0.45, envMapIntensity: 0.6 });
    this.cape = new THREE.Mesh(geo, this.capeMat); this.cape.frustumCulled = false; this.cape.castShadow = true; this.group.add(this.cape);
    // ── 오라 ──
    this.auraMat = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.aura = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.auraMat); this.aura.frustumCulled = false; this.aura.renderOrder = 6; this.group.add(this.aura);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff6a3c, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 28), this.ringMat); this.ring.rotation.x = -Math.PI / 2; this.ring.renderOrder = 5; this.group.add(this.ring);
    this.light = new THREE.PointLight(0xffb060, 0, 10, 1.4); this.group.add(this.light);
    // ── 빛나는 눈 ──
    const eyeTex = heroGlowTexture(); this.eyeTex = eyeTex;
    this.eyeSprites = [0, 1].map(() => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: eyeTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false }));
      sp.scale.setScalar(0.4); sp.visible = false; sp.renderOrder = 16; this.group.add(sp); return sp;
    });
    this.eyeL = new THREE.Vector3(); this.eyeR = new THREE.Vector3();
  }
  setOn(on) {
    this.on = !!on; this.group.visible = this.on;
    if (!this.on) { this.eyeGlow = 0; for (const e of this.eyeSprites) { e.visible = false; e.material.opacity = 0; } this.auraMat.opacity = 0.14; }
  }
  // rd: 플레이어 포즈 리그 · o: { facing, moving, speed, flying, eye (0..1 눈 발광), flutter, capeLen, alpha }
  update(dt, rd, o = {}) {
    if (!this.on) return;
    this.time += dt; const t = this.time;
    const pl = rd.node('pelvis'), ch = rd.node('chest'), hd = rd.node('head'), fl = rd.node('footL');
    const sL = rd.node('shoulderL'), sR = rd.node('shoulderR');
    const fx = Math.sin(o.facing || 0), fz = Math.cos(o.facing || 0);
    const ax = sL.x - sR.x, ay = sL.y - sR.y, az = sL.z - sR.z; const wl = Math.hypot(ax, ay, az) || 1;
    const rx = ax / wl, ry = ay / wl, rz = az / wl;                        // 가로축(오른→왼 어깨)
    const topX = (sL.x + sR.x) * 0.5 - fx * 0.14, topY = (sL.y + sR.y) * 0.5 - 0.06, topZ = (sL.z + sR.z) * 0.5 - fz * 0.14;
    const flying = !!o.flying, moving = !!o.moving;
    const downK = flying ? 0.10 : (moving ? 0.42 : 0.92);
    const backK = flying ? 1.2 : (moving ? 0.95 : 0.4);
    let dirX = -fx * backK, dirY = -downK, dirZ = -fz * backK;
    const dl = Math.hypot(dirX, dirY, dirZ) || 1; dirX /= dl; dirY /= dl; dirZ /= dl;
    const len = o.capeLen ?? 1.12;
    const fb = this.flutterBoost = (this.flutterBoost ?? 1) + ((o.flutter ?? 1) - (this.flutterBoost ?? 1)) * Math.min(1, dt * 6);
    const amp = (flying ? 0.26 : moving ? 0.17 : 0.065) * fb;
    const flut = t * (flying ? 15 : moving ? 12 : 5.2);
    const width = 0.62;
    for (let r = 0; r <= this.R; r++) {
      const v = r / this.R;
      const wave = Math.sin(flut - v * 6.4) * amp * v;
      const wave2 = Math.cos(flut * 0.7 - v * 4.1 + 1.3) * amp * 0.45 * v;
      for (let c = 0; c <= this.C; c++) {
        const u = c / this.C - 0.5; const k = (r * (this.C + 1) + c) * 3;
        const w = width * (1 + v * 0.28);
        this._capePos[k] = topX + rx * u * w + dirX * v * len - fz * wave + fx * wave2;
        this._capePos[k + 1] = topY + ry * u * w + dirY * v * len + wave * 0.35;
        this._capePos[k + 2] = topZ + rz * u * w + dirZ * v * len + fx * wave + fz * wave2;
      }
    }
    const pa = this.cape.geometry.attributes.position; pa.needsUpdate = true; this.cape.geometry.computeVertexNormals();
    // 오라
    const pulse = 0.88 + 0.12 * Math.sin(t * 5.2);
    this.aura.position.set(ch.x, ch.y + 0.05, ch.z);
    this.aura.scale.set(0.95 * pulse, 1.28 * pulse, 0.95 * pulse);
    this.auraMat.opacity = (o.alpha ?? 1) * (0.1 + 0.05 * Math.sin(t * 6.1));
    this.ring.position.set(pl.x, fl.y - 0.03, pl.z);
    this.ring.rotation.z = t * 1.6; this.ring.scale.setScalar(1 + 0.07 * Math.sin(t * 6));
    this.ringMat.opacity = 0.28 + 0.12 * Math.sin(t * 5);
    this.light.position.set(ch.x, ch.y + 0.1, ch.z);
    this.light.intensity = (o.alpha ?? 1) * (2.2 + 0.8 * Math.sin(t * 7));
    // 눈 발광
    const eg = Math.max(0, Math.min(1, o.eye ?? 0));
    this.eyeGlow += (eg - this.eyeGlow) * Math.min(1, dt * 14);
    const eL = { x: hd.x + rx * 0.085 + fx * 0.16, y: hd.y + 0.07, z: hd.z + rz * 0.085 + fz * 0.16 };
    const eR = { x: hd.x - rx * 0.085 + fx * 0.16, y: hd.y + 0.07, z: hd.z - rz * 0.085 + fz * 0.16 };
    this.eyeL.set(eL.x, eL.y, eL.z); this.eyeR.set(eR.x, eR.y, eR.z);
    const glow = Math.max(this.eyeGlow, 0.22 + 0.06 * Math.sin(t * 3));
    for (let i = 0; i < 2; i++) {
      const sp = this.eyeSprites[i]; const p = i === 0 ? eL : eR;
      sp.visible = glow > 0.03; sp.position.set(p.x, p.y, p.z);
      sp.scale.setScalar(0.16 + 0.3 * glow); sp.material.opacity = Math.min(1, glow * 1.1);
    }
  }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map) o.material.map.dispose(); if (o.material) o.material.dispose(); }); }
}
