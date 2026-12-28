// undertale.js — v13 💛 언더테일 캐릭터 12종 전용 3D 모델·모션(UtCharView) + 스킬 VFX 매니저(UtSkillFx)
//  · 12종 각각 개성 있는 절차적 3D 외형(해골·갑옷·망토·로브·날개·팔 다수·로봇 등) + 머리 위 이름표·체력바(HP)
//  · 스킬 시전 모션(팔 들기/돌진/회전/점프/부양) + 화려한 3D VFX(블래스터·뼈·창·삼지창·별·탄막·레이저·스포트라이트)
//  · 모든 효과음은 audio.js 의 저음/신스 계열 (고음 "띵" 금지)
import * as THREE from '../vendor/three.module.js';
import { UT_BY_ID } from './config.js?v=17';
import { attachDinoHpBar } from './models.js?v=17';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t) => Math.pow(clamp(t, 0, 1), 3);
const easeBack = (t) => { t = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

// ── 공유 지오메트리 (외형·VFX 공용 — dispose 시 재질만 해제) ─────────────
const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sph: new THREE.SphereGeometry(1, 16, 12),
  sphLo: new THREE.SphereGeometry(1, 10, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  taper: new THREE.CylinderGeometry(0.62, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  cone8: new THREE.ConeGeometry(1, 1, 8),
  torus: new THREE.TorusGeometry(1, 0.16, 8, 24),
  torusThin: new THREE.TorusGeometry(1, 0.05, 6, 28),
  ring: new THREE.RingGeometry(0.86, 1, 40),
  cap: new THREE.CapsuleGeometry(1, 1, 4, 10),
  octa: new THREE.OctahedronGeometry(1, 0),
  plane: new THREE.PlaneGeometry(1, 1),
  circle: new THREE.CircleGeometry(1, 24),
  tetra: new THREE.TetrahedronGeometry(1, 0),
};

function std(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: o.roughness ?? 0.58, metalness: o.metalness ?? 0.06,
    emissive: new THREE.Color(o.emissive ?? 0x000000), emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.double ? THREE.DoubleSide : THREE.FrontSide,
  });
}
function glowMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: opacity < 1, opacity, toneMapped: false, blending: opacity < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: opacity >= 1 });
}
function M(parent, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
  m.castShadow = true; parent.add(m); return m;
}
function GRP(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
function disposeTree(obj) {
  if (!obj) return;
  if (obj.parent) obj.parent.remove(obj);
  obj.traverse((o) => {
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map && m.userData && m.userData.ownMap && m.map.dispose) m.map.dispose();
        if (m.dispose) m.dispose();
      }
    }
    if (o.geometry && o.userData && o.userData.ownGeo && o.geometry.dispose) o.geometry.dispose();
  });
}

// ── 플라위 얼굴 텍스처 (웃는 얼굴 ↔ 사악한 얼굴) ───────────────────
let _floweyFaces = null;
function floweyFaces() {
  if (_floweyFaces) return _floweyFaces;
  const make = (evil) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
    gr.addColorStop(0, '#fff8dc'); gr.addColorStop(0.72, '#f7e7a8'); gr.addColorStop(1, '#e8c860');
    g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7a5a1a'; g.lineWidth = 10; g.stroke();
    // 눈
    g.fillStyle = '#1b1206';
    if (!evil) {
      g.beginPath(); g.ellipse(88, 100, 16, 26, 0, 0, 6.3); g.fill();
      g.beginPath(); g.ellipse(168, 100, 16, 26, 0, 0, 6.3); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(82, 92, 6, 0, 6.3); g.fill(); g.beginPath(); g.arc(162, 92, 6, 0, 6.3); g.fill();
      g.fillStyle = '#1b1206'; g.beginPath(); g.ellipse(128, 168, 62, 34, 0, 0, Math.PI); g.fill();
      g.fillStyle = '#fff8dc'; g.beginPath(); g.ellipse(128, 174, 40, 14, 0, 0, Math.PI); g.fill();
    } else {
      // 사악한 표정: 치켜 올라간 눈썹 + 찢어진 웃음 + 붉은 눈
      g.strokeStyle = '#1b1206'; g.lineWidth = 16; g.lineCap = 'round';
      g.beginPath(); g.moveTo(58, 74); g.lineTo(108, 100); g.stroke();
      g.beginPath(); g.moveTo(198, 74); g.lineTo(148, 100); g.stroke();
      g.fillStyle = '#c21f1f';
      g.beginPath(); g.moveTo(88, 100); g.lineTo(68, 114); g.lineTo(94, 122); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(168, 100); g.lineTo(188, 114); g.lineTo(162, 122); g.closePath(); g.fill();
      g.fillStyle = '#0e0903'; g.beginPath();
      g.moveTo(50, 150); g.quadraticCurveTo(128, 192, 206, 150); g.quadraticCurveTo(170, 226, 128, 214); g.quadraticCurveTo(88, 224, 50, 150); g.fill();
      g.fillStyle = '#fff8dc';
      for (let i = 0; i < 6; i++) { const tx = 74 + i * 22; g.beginPath(); g.moveTo(tx - 8, 170 + Math.abs(i - 2.5) * -4 + 12); g.lineTo(tx, 184); g.lineTo(tx + 8, 170 + Math.abs(i - 2.5) * -4 + 12); g.closePath(); g.fill(); }
      g.fillStyle = '#c21f1f'; g.beginPath(); g.ellipse(128, 206, 22, 9, 0, 0, 6.3); g.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  _floweyFaces = { smile: make(false), evil: make(true) };
  return _floweyFaces;
}

// ── 이름표 (UtCharView 공용) ────────────────────────────────────────
function makeUtNameplate(def) {
  const label = def.name;
  const c = document.createElement('canvas'); const g0 = c.getContext('2d');
  const font = '900 84px "Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
  g0.font = font; const tw = Math.ceil(g0.measureText(label).width);
  const H = 128, W = Math.max(280, Math.min(768, tw + 110));
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const r = H / 2 - 10;
  x.beginPath(); x.moveTo(10 + r, 8); x.arcTo(W - 8, 8, W - 8, H - 8, r); x.arcTo(W - 8, H - 8, 8, H - 8, r); x.arcTo(8, H - 8, 8, 8, r); x.arcTo(8, 8, W - 8, 8, r); x.closePath();
  x.fillStyle = 'rgba(34,16,6,0.86)'; x.fill();
  x.lineWidth = 8; x.strokeStyle = def.color || '#ffd27a'; x.stroke();
  x.shadowColor = 'rgba(0,0,0,0.85)'; x.shadowBlur = 7; x.shadowOffsetY = 3;
  x.fillStyle = '#fff4d6'; x.fillText(label, W / 2, H / 2 + 3);
  x.shadowBlur = 0; x.shadowOffsetY = 0;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  mat.userData.ownMap = true;
  const sprite = new THREE.Sprite(mat);
  const hLocal = 0.34; sprite.scale.set(hLocal * (W / H), hLocal, 1);
  sprite.renderOrder = 4; sprite.userData.nameplate = { text: label, charId: def.id };
  return sprite;
}

// ══════════════════════════════════════════════════════════════════
// 💛 언더테일 캐릭터 전용 3D 뷰 — 전신 모델 + 유휴/이동/스킬 모션 + 피격 흔들림 + 이름표·HP바
// ══════════════════════════════════════════════════════════════════
export class UtCharView {
  constructor(scene, def) {
    this.scene = scene; this.def = def; this.charId = def.id;
    this.t = Math.random() * 6.28; this.deadK = 0; this.castK = 0; this.walkK = 0;
    this.root = new THREE.Group(); scene.add(this.root);
    this.inner = new THREE.Group(); this.root.add(this.inner);
    this.parts = {};
    this.build();
    let n = 0; this.inner.traverse((o) => { if (o.isMesh) n++; });
    this.meta = { kind: 'ut', charId: def.id, name: def.name, parts: n, skillId: def.skill.id, hover: !!this.parts.hover, multiArm: !!(this.parts.arms && this.parts.arms.length > 2), wings: !!this.parts.wings, cape: !!this.parts.cape, trident: !!this.parts.trident, knife: !!this.parts.knife, screen: !!this.parts.screen };
    // 머리 위 이름표 + 체력바
    this.inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.inner);
    this.nameTopY = Math.max(box.max.y + 0.06, def.height);
    this.nameHeadZ = 0.28;
    this.nameSprite = makeUtNameplate(def);
    this.nameSprite.position.set(0, this.nameTopY + 0.56, 0.15);
    this.root.add(this.nameSprite);
    attachDinoHpBar(this);
    this.hpSprite.position.set(0, this.nameTopY + 0.2, 0.15);
    this.hpSprite.scale.set(0.95, 0.95 * (44 / 256), 1);
  }

  build() {
    const fn = { sans: '_bSans', papyrus: '_bPapyrus', undyne: '_bUndyne', gaster: '_bGaster', asgore: '_bAsgore', flowey: '_bFlowey', chara: '_bChara', asriel: '_bAsriel', alphys: '_bAlphys', muffet: '_bMuffet', napstablook: '_bNapstablook', mettaton: '_bMettaton' }[this.charId];
    if (fn && this[fn]) this[fn](); else this._bSans();
  }

  // ── 1. 샌즈 — 파란 후드티 · 흰 티 · 반바지 · 슬리퍼 · 해골 머리 · 한쪽 눈 파란 빛 ──
  _bSans() {
    const p = this.parts, g = this.inner;
    const hoodie = std('#2f6fe0', { roughness: 0.82 }), hoodieD = std('#1f4dac', { roughness: 0.85 });
    const white = std('#f4f1e6', { roughness: 0.5 }), black = std('#14161c', { roughness: 0.65 });
    const pink = std('#ff9db2', { roughness: 0.7 }), shorts = std('#1b2233', { roughness: 0.85 }), bone = std('#efece0', { roughness: 0.45 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.14, 0.88, 0);
      M(lg, G.cyl, shorts, 0, -0.16, 0, 0.115, 0.3, 0.115); M(lg, G.cyl, bone, 0, -0.52, 0, 0.05, 0.45, 0.05);
      M(lg, G.box, pink, 0, -0.8, 0.06, 0.17, 0.1, 0.34); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 0.9, 0);
    M(p.body, G.box, hoodie, 0, 0.36, 0, 0.5, 0.58, 0.32);
    M(p.body, G.box, white, 0, 0.3, 0.165, 0.2, 0.42, 0.02);
    M(p.body, G.box, hoodieD, 0, 0.62, 0, 0.56, 0.12, 0.36);        // 후드 깃
    M(p.body, G.box, hoodieD, 0, 0.62, -0.2, 0.42, 0.24, 0.16, 0.3); // 접힌 후드
    M(p.body, G.box, hoodieD, -0.19, 0.48, 0.168, 0.02, 0.2, 0.01);  // 후드 끈
    M(p.body, G.box, hoodieD, 0.19, 0.48, 0.168, 0.02, 0.2, 0.01);
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.31, 0.58, 0);
      M(a, G.cyl, hoodie, 0, -0.2, 0, 0.095, 0.44, 0.095); M(a, G.sph, white, 0, -0.47, 0, 0.085, 0.085, 0.085); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    p.head = GRP(p.body, 0, 0.88, 0);
    M(p.head, G.sph, white, 0, 0.03, 0, 0.27, 0.25, 0.25);
    M(p.head, G.box, white, 0, -0.14, 0.1, 0.3, 0.15, 0.26);
    M(p.head, G.box, black, 0, -0.085, 0.235, 0.25, 0.022, 0.02);   // 이빨 홈
    for (let i = -2; i <= 2; i++) M(p.head, G.box, white, i * 0.048, -0.12, 0.238, 0.032, 0.045, 0.02);
    M(p.head, G.sph, black, -0.1, 0.035, 0.212, 0.072, 0.088, 0.03);
    M(p.head, G.sph, black, 0.1, 0.035, 0.212, 0.072, 0.088, 0.03);
    p.eyePupil = M(p.head, G.sph, glowMat('#e0f4ff'), 0.1, 0.035, 0.24, 0.018, 0.026, 0.012);
    p.eyeGlow = M(p.head, G.sph, glowMat('#38bdf8', 0.95), -0.1, 0.035, 0.242, 0.04, 0.05, 0.02);
    p.eyeHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: UtSkillFx.sharedGlow(), color: 0x38bdf8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    p.eyeHalo.scale.setScalar(0.5); p.eyeHalo.position.set(-0.1, 0.035, 0.3); p.head.add(p.eyeHalo);
    p.head.rotation.x = 0.06;
    // v15: 보스 페이즈 파츠 — 2페이즈 가슴 붉은 베임(상처) · 3페이즈 보라/청록 오라
    p.hoodieMat = hoodie;
    p.slash = M(p.body, G.box, glowMat('#ff2a2a', 0.95), 0.02, 0.43, 0.178, 0.4, 0.055, 0.02, 0, 0, -0.55);
    p.slash.visible = false;
    p.phaseAura = M(this.inner, G.torus, glowMat('#b46bff', 0.55), 0, 0.95, 0, 1.12, 1.12, 1.12, Math.PI / 2);
    p.phaseAura.visible = false;
    p.phaseAura2 = M(this.inner, G.torus, glowMat('#5fe8ff', 0.5), 0, 0.6, 0, 0.95, 0.95, 0.95, Math.PI / 2);
    p.phaseAura2.visible = false;
  }

  // ── 2. 파피루스 — 붉은 망토 · 흰 전투갑옷 · 부츠 · 해골 머리 ──
  _bPapyrus() {
    const p = this.parts, g = this.inner;
    const white = std('#f4f1e6', { roughness: 0.45 }), armor = std('#f8f9fb', { roughness: 0.3, metalness: 0.35 }), gold = std('#f2b02e', { metalness: 0.7, roughness: 0.3, emissive: 0x4a2c00, emissiveIntensity: 0.5 });
    const red = std('#d92b2b', { roughness: 0.74, double: true }), redD = std('#a81f1f', { roughness: 0.76 }), black = std('#15171d', { roughness: 0.6 }), boot = std('#d92b2b', { roughness: 0.55 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.15, 1.24, 0);
      M(lg, G.cyl, armor, 0, -0.18, 0, 0.1, 0.36, 0.1); M(lg, G.cyl, white, 0, -0.55, 0, 0.055, 0.42, 0.055);
      M(lg, G.box, boot, 0, -0.86, 0.05, 0.19, 0.34, 0.3); M(lg, G.box, gold, 0, -0.69, 0.07, 0.2, 0.07, 0.3); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 1.24, 0);
    M(p.body, G.box, armor, 0, 0.42, 0, 0.5, 0.62, 0.32);                        // 흰 전투갑옷
    M(p.body, G.box, gold, 0, 0.2, 0.17, 0.3, 0.08, 0.02);                       // 금빛 흉갑 장식
    M(p.body, G.box, gold, 0, 0.64, 0.17, 0.42, 0.06, 0.02);
    for (const sx of [-1, 1]) { M(p.body, G.sph, gold, sx * 0.34, 0.68, 0, 0.2, 0.15, 0.24); M(p.body, G.box, armor, sx * 0.34, 0.56, 0, 0.16, 0.14, 0.26); }
    // 붉은 망토 (뒤로 펄럭)
    p.cape = GRP(p.body, 0, 0.66, -0.18);
    M(p.cape, G.box, red, 0, -0.5, -0.03, 0.58, 1.12, 0.04, 0.08);
    M(p.cape, G.box, redD, 0, -0.5, -0.06, 0.46, 1.02, 0.03, 0.08);
    M(p.cape, G.box, gold, 0, -0.02, 0.0, 0.6, 0.07, 0.1);
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.31, 0.6, 0);
      M(a, G.sph, gold, 0, 0.02, 0, 0.135, 0.12, 0.14);
      M(a, G.cyl, armor, 0, -0.2, 0, 0.085, 0.4, 0.085); M(a, G.cyl, white, 0, -0.46, 0, 0.05, 0.16, 0.05);
      M(a, G.sph, white, 0, -0.58, 0, 0.09, 0.1, 0.09); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    p.head = GRP(p.body, 0, 0.98, 0);
    M(p.head, G.sph, white, 0, 0.06, 0, 0.24, 0.3, 0.24);
    M(p.head, G.box, white, 0, -0.2, 0.09, 0.28, 0.2, 0.25);
    M(p.head, G.box, black, 0, -0.12, 0.225, 0.25, 0.02, 0.02);
    for (let i = -2; i <= 2; i++) M(p.head, G.box, white, i * 0.048, -0.17, 0.23, 0.032, 0.06, 0.02);
    M(p.head, G.sph, black, -0.095, 0.1, 0.205, 0.07, 0.085, 0.03);
    M(p.head, G.sph, black, 0.095, 0.1, 0.205, 0.07, 0.085, 0.03);
    p.eyeL = M(p.head, G.sph, glowMat('#ffb43a'), -0.095, 0.1, 0.232, 0.022, 0.03, 0.012);
    p.eyeR = M(p.head, G.sph, glowMat('#ffb43a'), 0.095, 0.1, 0.232, 0.022, 0.03, 0.012);
    // 붉은 장갑 (왼손)
    M(p.armL, G.sph, redD, 0, -0.6, 0, 0.1, 0.115, 0.1);
  }

  // ── 3. 언다인 — 파란 피부 · 붉은 포니테일 · 안대 · 은색 갑옷 ──
  _bUndyne() {
    const p = this.parts, g = this.inner;
    const skin = std('#2f6fd6', { roughness: 0.55 }), hair = std('#e02a2a', { roughness: 0.7 }), silver = std('#c6ced8', { metalness: 0.72, roughness: 0.28 }), dark = std('#22262f', { roughness: 0.7 }), gold = std('#ffd24a', { metalness: 0.7, roughness: 0.3 }), black = std('#101216', { roughness: 0.6 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.15, 1.02, 0);
      M(lg, G.cyl, dark, 0, -0.2, 0, 0.11, 0.42, 0.11); M(lg, G.cyl, silver, 0, -0.56, 0, 0.1, 0.36, 0.1);
      M(lg, G.box, dark, 0, -0.82, 0.05, 0.19, 0.3, 0.32); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 1.02, 0);
    M(p.body, G.box, silver, 0, 0.42, 0, 0.5, 0.6, 0.32);
    M(p.body, G.box, skin, 0, 0.24, 0.16, 0.26, 0.3, 0.05);
    M(p.body, G.box, dark, 0, 0.1, 0.17, 0.22, 0.1, 0.04);
    M(p.body, G.box, gold, 0, 0.55, 0.165, 0.4, 0.07, 0.02);
    // 갑옷 치마(판)
    for (let i = -2; i <= 2; i++) M(p.body, G.box, silver, i * 0.11, 0.06, 0.15 * Math.cos(i * 0.5) + 0.02, 0.1, 0.24, 0.04, 0.1, i * 0.3, 0);
    for (const sx of [-1, 1]) M(p.body, G.sph, silver, sx * 0.33, 0.68, 0, 0.2, 0.14, 0.24);
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.32, 0.6, 0);
      M(a, G.cyl, skin, 0, -0.18, 0, 0.085, 0.36, 0.085); M(a, G.cyl, silver, 0, -0.42, 0, 0.1, 0.26, 0.1);
      M(a, G.sph, skin, 0, -0.58, 0, 0.09, 0.09, 0.09); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    p.head = GRP(p.body, 0, 0.94, 0);
    M(p.head, G.sph, skin, 0, 0.04, 0, 0.25, 0.26, 0.24);
    M(p.head, G.box, skin, 0, -0.1, 0.16, 0.22, 0.12, 0.16);
    M(p.head, G.box, black, 0, -0.08, 0.245, 0.18, 0.018, 0.02);
    // 이빨 (뾰족)
    for (let i = -2; i <= 2; i++) M(p.head, G.cone, std('#fff8e8', { roughness: 0.4 }), i * 0.04, -0.115, 0.245, 0.018, 0.05, 0.018, Math.PI);
    // 눈가리개(왼쪽) + 붉은/노란 눈(오른쪽)
    M(p.head, G.box, black, -0.095, 0.07, 0.2, 0.16, 0.11, 0.035, 0, 0, 0.22);
    M(p.head, G.box, black, -0.22, 0.09, 0.0, 0.03, 0.03, 0.26, 0, 0.2, 0);
    M(p.head, G.sph, std('#fff4dc', { roughness: 0.4 }), 0.095, 0.07, 0.21, 0.075, 0.07, 0.03);
    p.eyeR = M(p.head, G.sph, glowMat('#ffd23a'), 0.095, 0.07, 0.232, 0.032, 0.036, 0.014);
    p.pupil = M(p.head, G.sph, black, 0.095, 0.07, 0.243, 0.014, 0.024, 0.01);
    // 붉은 포니테일 — 꼬리 3마디
    p.tail = GRP(p.head, 0, 0.22, -0.16);
    M(p.tail, G.sph, hair, 0, 0.04, -0.04, 0.17, 0.14, 0.18);
    M(p.tail, G.cyl, hair, 0, -0.16, -0.2, 0.11, 0.36, 0.11, -0.9);
    M(p.tail, G.cone, hair, 0, -0.38, -0.4, 0.1, 0.36, 0.1, -1.15);
    M(p.tail, G.sph, hair, 0, 0.13, 0.02, 0.2, 0.12, 0.2);
    p.head.rotation.x = 0.02;
    // v15: 불사의 언다인 파츠 — 결의의 민트/청록 오라·발광 껍질 (평소 숨김)
    p.armorMat = silver; p.skinMat = skin; p.hairMat = hair;
    p.undyingAura = M(this.inner, G.torus, glowMat('#7fffe0', 0.6), 0, 0.2, 0, 1.08, 1.08, 1.08, Math.PI / 2);
    p.undyingAura.visible = false;
    p.undyingGlow = M(this.inner, G.sph, glowMat('#7fffe0', 0.18), 0, 1.02, 0, 1.05, 1.5, 1.05);
    p.undyingGlow.visible = false;
  }

  // ── 4. 가스터 — 검은 코트 · 갈라진 흰 해골 가면 · 떠다니는 구멍 뚫린 양손 ──
  _bGaster() {
    const p = this.parts, g = this.inner;
    const coat = std('#15151d', { roughness: 0.8 }), coat2 = std('#242433', { roughness: 0.8 }), white = std('#f5f3ec', { roughness: 0.42 }), black = std('#0b0b10', { roughness: 0.6 }), glowC = glowMat('#d8c8ff');
    p.hover = true;
    p.body = GRP(g, 0, 0.28, 0);
    // 긴 검은 코트 (아래로 퍼지는 자락)
    M(p.body, G.taper, coat, 0, 0.66, 0, 0.52, 1.32, 0.4);
    M(p.body, G.cyl, coat, 0, 0.3, 0, 0.5, 0.9, 0.36);
    M(p.body, G.box, coat2, 0, 0.78, 0.17, 0.3, 0.6, 0.03);
    M(p.body, G.box, coat2, -0.18, 0.9, 0.19, 0.06, 0.5, 0.02, 0, 0, 0.08);
    M(p.body, G.box, coat2, 0.18, 0.9, 0.19, 0.06, 0.5, 0.02, 0, 0, -0.08);
    M(p.body, G.box, white, 0, 1.16, 0.19, 0.16, 0.16, 0.03, 0, 0, Math.PI / 4); // 가슴의 흰 문장
    // 어깨 망토
    M(p.body, G.box, coat2, 0, 1.28, 0, 0.68, 0.12, 0.4);
    p.armL = GRP(p.body, -0.4, 1.2, 0); p.armR = GRP(p.body, 0.4, 1.2, 0);
    // 떠다니는 구멍 뚫린 양손 (몸과 분리)
    const mkHand = (parent, sx) => {
      const h = GRP(parent, 0, 0, 0);
      M(h, G.cyl, coat, 0, 0.12, 0, 0.12, 0.3, 0.12);          // 소매
      M(h, G.sph, white, 0, -0.14, 0, 0.15, 0.16, 0.1);        // 손바닥
      M(h, G.sph, black, 0, -0.14, 0.085, 0.075, 0.085, 0.03); // 손바닥 구멍
      M(h, G.torus, glowC, 0, -0.14, 0.1, 0.085, 0.085, 0.06); // 구멍 테두리 발광
      for (let i = 0; i < 3; i++) M(h, G.cyl, white, (i - 1) * 0.1, -0.28, 0, 0.035, 0.16, 0.035, 0.1, 0, (i - 1) * 0.25);
      return h;
    };
    p.handL = mkHand(p.armL, -1); p.handR = mkHand(p.armR, 1);
    p.handL.position.set(0, -0.58, 0.05); p.handR.position.set(0, -0.58, 0.05);
    // 갈라진 흰 해골 가면
    p.head = GRP(p.body, 0, 1.62, 0);
    M(p.head, G.sph, white, 0, 0, 0, 0.26, 0.3, 0.25);
    M(p.head, G.box, white, 0, -0.2, 0.08, 0.22, 0.16, 0.22);
    M(p.head, G.box, black, 0, -0.14, 0.2, 0.2, 0.018, 0.02);
    M(p.head, G.sph, black, -0.1, 0.04, 0.206, 0.075, 0.1, 0.035);
    M(p.head, G.sph, black, 0.1, 0.04, 0.206, 0.075, 0.1, 0.035);
    p.eyeL = M(p.head, G.sph, glowMat('#ffffff'), -0.1, 0.04, 0.235, 0.022, 0.032, 0.012);
    p.eyeR = M(p.head, G.sph, glowMat('#ffffff'), 0.1, 0.04, 0.235, 0.022, 0.032, 0.012);
    // 얼굴 균열
    M(p.head, G.box, black, 0.02, 0.2, 0.22, 0.02, 0.16, 0.02, 0, 0, 0.3);
    M(p.head, G.box, black, -0.03, -0.02, 0.235, 0.018, 0.2, 0.02, 0, 0, -0.22);
    M(p.head, G.box, black, 0.12, -0.1, 0.22, 0.02, 0.1, 0.02, 0, 0, 0.5);
    M(p.head, G.box, black, -0.14, 0.16, 0.2, 0.02, 0.1, 0.02, 0, 0, -0.4);
    p.aura = M(this.inner, G.torus, glowMat('#a855f7', 0.5), 0, 0.12, 0, 0.9, 0.9, 0.9, Math.PI / 2);
    p.aura.visible = false;
  }

  // ── 5. 아스고어 — 황금 왕관 · 자주빛 왕 망토 · 흰 갈기 · 거대 붉은 삼지창 ──
  _bAsgore() {
    const p = this.parts, g = this.inner;
    const fur = std('#f2efe4', { roughness: 0.6 }), mane = std('#fbfaf4', { roughness: 0.7 }), purple = std('#5b2a86', { roughness: 0.72, double: true }), purpleD = std('#3f1c61', { roughness: 0.75 });
    const gold = std('#f0b52e', { metalness: 0.78, roughness: 0.26, emissive: 0x4a2c00, emissiveIntensity: 0.5 }), dark = std('#241c2e', { roughness: 0.7 }), horn = std('#d9d2be', { roughness: 0.5 });
    const redM = std('#ff4a2e', { roughness: 0.4, emissive: 0x8a1a08, emissiveIntensity: 0.9 }), redGlow = glowMat('#ff6a3a');
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.2, 1.15, 0);
      M(lg, G.cyl, dark, 0, -0.3, 0, 0.16, 0.62, 0.16); M(lg, G.box, gold, 0, -0.64, 0.05, 0.27, 0.16, 0.4); M(lg, G.cyl, dark, 0, -0.9, 0.02, 0.15, 0.3, 0.2); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 1.15, 0);
    M(p.body, G.box, dark, 0, 0.4, 0, 0.78, 0.66, 0.46);                      // 넓은 몸통
    M(p.body, G.box, gold, 0, 0.5, 0.24, 0.56, 0.46, 0.05);                   // 황금 흉갑
    M(p.body, G.box, purpleD, 0, 0.52, 0.27, 0.2, 0.2, 0.02, 0, 0, Math.PI / 4);
    // 자주빛 왕 망토
    p.cape = GRP(p.body, 0, 0.72, -0.24);
    M(p.cape, G.box, purple, 0, -0.85, -0.04, 0.96, 1.7, 0.06, 0.1);
    M(p.cape, G.box, purpleD, 0, -0.85, -0.08, 0.8, 1.54, 0.04, 0.1);
    M(p.cape, G.box, gold, 0, -0.06, 0.0, 1.0, 0.1, 0.14);
    for (const sx of [-1, 1]) M(p.cape, G.box, mane, sx * 0.42, 0.06, 0, 0.22, 0.3, 0.34, 0, 0, sx * -0.5);
    // 흰 갈기 (어깨 둘레)
    for (let i = -3; i <= 3; i++) M(p.body, G.cone, mane, i * 0.14, 0.76, -0.05, 0.13, 0.34, 0.2, 0.25, 0, -i * 0.18);
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.47, 0.66, 0);
      M(a, G.sph, gold, 0, 0.04, 0, 0.24, 0.2, 0.27);
      M(a, G.cyl, fur, 0, -0.24, 0, 0.13, 0.44, 0.13); M(a, G.cyl, gold, 0, -0.42, 0, 0.15, 0.18, 0.15);
      M(a, G.sph, fur, 0, -0.58, 0, 0.13, 0.12, 0.13); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    // 거대 붉은 삼지창 (오른손)
    p.trident = GRP(p.armR, 0, -0.58, 0.05);
    M(p.trident, G.cyl, std('#b3392a', { roughness: 0.4, metalness: 0.3 }), 0, 0.95, 0, 0.06, 3.4, 0.06);
    M(p.trident, G.box, redM, 0, 2.6, 0, 0.72, 0.09, 0.09);
    M(p.trident, G.cone, redGlow, 0, 3.05, 0, 0.11, 0.86, 0.11);
    for (const sx of [-1, 1]) { M(p.trident, G.cyl, redM, sx * 0.32, 2.78, 0, 0.055, 0.4, 0.055); M(p.trident, G.cone, redGlow, sx * 0.32, 3.12, 0, 0.09, 0.6, 0.09); }
    p.tridentGlow = M(p.trident, G.cone, glowMat('#ff8a4a', 0.35), 0, 3.05, 0, 0.2, 1.05, 0.2);
    // 머리 (흰 염소 + 뿔 + 왕관)
    p.head = GRP(p.body, 0, 1.02, 0.04);
    M(p.head, G.sph, fur, 0, 0.08, 0, 0.28, 0.3, 0.28);
    M(p.head, G.box, fur, 0, -0.12, 0.22, 0.26, 0.24, 0.26);                  // 주둥이
    M(p.head, G.sph, std('#1b1b22', { roughness: 0.4 }), 0, -0.05, 0.36, 0.055, 0.045, 0.04);
    // 갈색 수염
    for (let i = -1; i <= 1; i++) M(p.head, G.cone, std('#e8d3a0', { roughness: 0.7 }), i * 0.07, -0.3, 0.24, 0.06, 0.2, 0.06, Math.PI);
    // 뿔
    for (const sx of [-1, 1]) { M(p.head, G.cyl, horn, sx * 0.24, 0.34, -0.02, 0.07, 0.3, 0.07, 0, 0, sx * -0.55); M(p.head, G.cone, horn, sx * 0.37, 0.52, -0.02, 0.075, 0.3, 0.075, 0, 0, sx * -1.05); M(p.head, G.sph, horn, sx * 0.2, 0.26, -0.06, 0.1, 0.1, 0.1); }
    // 눈
    M(p.head, G.sph, std('#fff6e0', { roughness: 0.4 }), -0.1, 0.1, 0.24, 0.06, 0.05, 0.03);
    M(p.head, G.sph, std('#fff6e0', { roughness: 0.4 }), 0.1, 0.1, 0.24, 0.06, 0.05, 0.03);
    M(p.head, G.sph, std('#1b1b22', { roughness: 0.4 }), -0.1, 0.1, 0.262, 0.026, 0.03, 0.016);
    M(p.head, G.sph, std('#1b1b22', { roughness: 0.4 }), 0.1, 0.1, 0.262, 0.026, 0.03, 0.016);
    // 황금 왕관
    M(p.head, G.cyl, gold, 0, 0.36, 0, 0.2, 0.14, 0.2);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; M(p.head, G.cone, gold, Math.sin(a) * 0.17, 0.5, Math.cos(a) * 0.17, 0.055, 0.18, 0.055); }
    M(p.head, G.sph, glowMat('#ff4a6a'), 0, 0.4, 0.2, 0.045, 0.045, 0.03);
  }

  // ── 6. 플라위 — 황금 꽃잎 · 초록 줄기 · 웃는/사악한 표정 변화 ──
  _bFlowey() {
    const p = this.parts, g = this.inner;
    const green = std('#3f9a34', { roughness: 0.7 }), greenD = std('#2c7526', { roughness: 0.7 }), petal = std('#ffd23a', { roughness: 0.5, emissive: 0x6a4a00, emissiveIntensity: 0.45 });
    const petalD = std('#f2a81f', { roughness: 0.5 });
    // 줄기 (구부러진 2마디)
    M(g, G.cyl, green, 0, 0.28, -0.03, 0.085, 0.56, 0.085, 0.1);
    M(g, G.cyl, green, 0, 0.62, 0.04, 0.075, 0.36, 0.075, -0.2);
    // 바닥 잎 2장
    for (const sx of [-1, 1]) M(g, G.sph, greenD, sx * 0.28, 0.06, 0, 0.3, 0.05, 0.16, 0, sx * 0.5, sx * 0.25);
    p.head = GRP(g, 0, 0.95, 0.1);
    // 황금 꽃잎 6장
    p.petals = GRP(p.head, 0, 0, -0.02);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; M(p.petals, G.sph, i % 2 ? petalD : petal, Math.sin(a) * 0.34, Math.cos(a) * 0.34, 0, 0.28, 0.2, 0.07, 0, 0, -a); }
    // 얼굴 원판
    const faces = floweyFaces();
    const faceMat = new THREE.MeshStandardMaterial({ map: faces.smile, roughness: 0.55, emissive: 0x3a2a00, emissiveIntensity: 0.3 });
    p.faceMat = faceMat;
    p.face = new THREE.Mesh(G.circle, faceMat); p.face.scale.setScalar(0.36); p.face.position.set(0, 0, 0.08); p.head.add(p.face);
    M(p.head, G.sph, std('#ffe9a0', { roughness: 0.5 }), 0, 0, -0.04, 0.3, 0.3, 0.12);
    M(p.head, G.torus, std('#e8b838', { roughness: 0.5, metalness: 0.3 }), 0, 0, 0.09, 0.37, 0.37, 0.12); // 얼굴 테두리
    for (const sx of [-1, 1]) M(p.head, G.cone, greenD, sx * 0.3, -0.28, 0.02, 0.07, 0.24, 0.05, 0, 0, sx * 0.9); // 꽃받침 잎
    p.evilGlow = M(p.head, G.sph, glowMat('#ff3b2e', 0.0), 0, 0, 0.16, 0.5, 0.5, 0.04);
  }

  // ── 7. 차라 — 초록/노란 줄무늬 스웨터 · 갈색 머리 · 붉은 눈 · 빛나는 칼 ──
  _bChara() {
    const p = this.parts, g = this.inner;
    const skin = std('#f2d4b0', { roughness: 0.55 }), green = std('#3a9a4a', { roughness: 0.8 }), yellow = std('#f0d24a', { roughness: 0.8 }), brown = std('#5a3a22', { roughness: 0.75 }), dark = std('#2a2c36', { roughness: 0.8 }), shoe = std('#4a2f1c', { roughness: 0.6 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.13, 0.88, 0);
      M(lg, G.cyl, dark, 0, -0.24, 0, 0.105, 0.5, 0.105); M(lg, G.box, shoe, 0, -0.54, 0.05, 0.16, 0.14, 0.28); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 0.88, 0);
    for (let i = 0; i < 5; i++) M(p.body, G.box, i % 2 ? yellow : green, 0, 0.1 + i * 0.115, 0, 0.42, 0.116, 0.27); // 줄무늬 스웨터
    M(p.body, G.box, green, 0, 0.62, 0, 0.42, 0.1, 0.3);
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.27, 0.56, 0);
      for (let i = 0; i < 4; i++) M(a, G.cyl, i % 2 ? yellow : green, 0, -0.1 - i * 0.1, 0, 0.08, 0.101, 0.08);
      M(a, G.sph, skin, 0, -0.46, 0, 0.085, 0.085, 0.085); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    // 빛나는 칼 (오른손)
    p.knife = GRP(p.armR, 0, -0.46, 0.02);
    M(p.knife, G.box, std('#2a1a12', { roughness: 0.6 }), 0, 0, 0.06, 0.05, 0.07, 0.18);
    M(p.knife, G.box, glowMat('#ff3b30'), 0, 0, 0.48, 0.09, 0.02, 0.72);
    M(p.knife, G.cone, glowMat('#ff7a5a'), 0, 0, 0.9, 0.06, 0.12, 0.018, Math.PI / 2);
    p.knifeGlow = new THREE.PointLight(0xff3b30, 0, 5); p.knifeGlow.position.set(0, 0, 0.5); p.knife.add(p.knifeGlow);
    p.head = GRP(p.body, 0, 0.86, 0);
    M(p.head, G.sph, skin, 0, 0.04, 0, 0.24, 0.26, 0.23);
    M(p.head, G.sph, brown, 0, 0.14, -0.02, 0.27, 0.22, 0.26);                // 갈색 머리
    M(p.head, G.box, brown, 0, 0.2, 0.16, 0.44, 0.14, 0.16);
    for (const sx of [-1, 1]) M(p.head, G.box, brown, sx * 0.22, -0.06, 0.02, 0.08, 0.36, 0.24);
    p.eyeL = M(p.head, G.sph, glowMat('#ff2d2d'), -0.09, 0.03, 0.215, 0.036, 0.045, 0.016);
    p.eyeR = M(p.head, G.sph, glowMat('#ff2d2d'), 0.09, 0.03, 0.215, 0.036, 0.045, 0.016);
    M(p.head, G.box, std('#c25a4a', { roughness: 0.6 }), 0, -0.07, 0.22, 0.07, 0.012, 0.012);
    for (const sx of [-1, 1]) M(p.head, G.sph, std('#f09a8a', { roughness: 0.7 }), sx * 0.15, -0.04, 0.19, 0.04, 0.025, 0.02);
  }

  // ── 8. 아스리엘 — 흰 염소 머리와 뿔 · 검은/자주 로브 · 날개/오라 ──
  _bAsriel() {
    const p = this.parts, g = this.inner;
    const fur = std('#f4f1e8', { roughness: 0.6 }), robe = std('#1d1b2a', { roughness: 0.78 }), robe2 = std('#3a2a58', { roughness: 0.75, double: true }), gold = std('#f2c94c', { metalness: 0.7, roughness: 0.3 }), horn = std('#e6dfc8', { roughness: 0.5 });
    p.hover = true;
    p.body = GRP(g, 0, 0.38, 0);
    M(p.body, G.taper, robe, 0, 0.5, 0, 0.5, 1.1, 0.4);
    M(p.body, G.cyl, robe, 0, 0.78, 0, 0.42, 0.62, 0.32);
    M(p.body, G.box, robe2, 0, 0.84, 0.17, 0.22, 0.64, 0.03);
    M(p.body, G.box, gold, 0, 1.12, 0.19, 0.16, 0.06, 0.02);
    // 무지개 하트 문장
    p.emblem = M(p.body, G.sph, glowMat('#ff8ad8'), 0, 0.92, 0.195, 0.09, 0.08, 0.02);
    p.armL = GRP(p.body, -0.34, 1.06, 0); p.armR = GRP(p.body, 0.34, 1.06, 0);
    for (const a of [p.armL, p.armR]) { M(a, G.cyl, robe, 0, -0.2, 0, 0.1, 0.44, 0.1); M(a, G.sph, fur, 0, -0.46, 0, 0.085, 0.085, 0.085); }
    // 날개 (뒤)
    p.wings = GRP(p.body, 0, 0.9, -0.2);
    for (const sx of [-1, 1]) {
      const w = GRP(p.wings, sx * 0.1, 0, 0);
      for (let i = 0; i < 4; i++) M(w, G.sph, std('#efeaff', { roughness: 0.55, double: true, emissive: 0x4a3a8a, emissiveIntensity: 0.35 }), sx * (0.34 + i * 0.2), 0.28 - i * 0.1, -0.04, 0.3, 0.09, 0.03, 0, 0, sx * (0.5 + i * 0.16));
      w.rotation.y = sx * 0.35;
    }
    // 무지개 오라 링
    p.aura = M(g, G.torus, glowMat('#c084fc', 0.55), 0, 0.05, 0, 0.78, 0.78, 0.78, Math.PI / 2);
    p.head = GRP(p.body, 0, 1.48, 0);
    M(p.head, G.sph, fur, 0, 0.04, 0, 0.25, 0.27, 0.25);
    M(p.head, G.box, fur, 0, -0.1, 0.19, 0.22, 0.2, 0.24);
    M(p.head, G.sph, std('#1b1b22', { roughness: 0.4 }), 0, -0.04, 0.32, 0.045, 0.036, 0.03);
    // 뿔 + 귀
    for (const sx of [-1, 1]) {
      M(p.head, G.cyl, horn, sx * 0.2, 0.28, -0.02, 0.06, 0.28, 0.06, 0, 0, sx * -0.5);
      M(p.head, G.cone, horn, sx * 0.31, 0.44, -0.02, 0.062, 0.24, 0.062, 0, 0, sx * -1.0);
      M(p.head, G.box, fur, sx * 0.3, 0.02, -0.02, 0.18, 0.09, 0.12, 0, 0, sx * 0.35);
    }
    p.eyeL = M(p.head, G.sph, glowMat('#7ef0a0'), -0.09, 0.07, 0.225, 0.028, 0.036, 0.015);
    p.eyeR = M(p.head, G.sph, glowMat('#7ef0a0'), 0.09, 0.07, 0.225, 0.028, 0.036, 0.015);
  }

  // ── 9. 알피스 — 노란 도마뱀 · 흰 연구 가운 · 안경 ──
  _bAlphys() {
    const p = this.parts, g = this.inner;
    const yel = std('#f2d43a', { roughness: 0.55 }), yelD = std('#d4b126', { roughness: 0.6 }), coat = std('#f2f4f8', { roughness: 0.7 }), shirt = std('#3a4a66', { roughness: 0.8 }), dark = std('#2a2f3c', { roughness: 0.8 }), shoe = std('#d8dde6', { roughness: 0.5 }), black = std('#14161c', { roughness: 0.5 }), lens = std('#bfe9ff', { roughness: 0.2, transparent: true, opacity: 0.55 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.13, 0.82, 0);
      M(lg, G.cyl, dark, 0, -0.22, 0, 0.1, 0.46, 0.1); M(lg, G.box, shoe, 0, -0.5, 0.05, 0.15, 0.12, 0.27); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 0.82, 0);
    M(p.body, G.box, shirt, 0, 0.3, 0, 0.34, 0.52, 0.24);
    M(p.body, G.box, coat, 0, 0.32, 0, 0.38, 0.58, 0.26);                     // 연구 가운 몸통
    M(p.body, G.box, shirt, 0, 0.34, 0.135, 0.16, 0.5, 0.02);                 // 가운 앞 틈(속 셔츠)
    M(p.body, G.box, coat, -0.22, 0.02, 0, 0.14, 0.44, 0.26);                 // 가운 자락
    M(p.body, G.box, coat, 0.22, 0.02, 0, 0.14, 0.44, 0.26);
    M(p.body, G.box, coat, 0, 0.0, -0.12, 0.56, 0.42, 0.06);
    M(p.body, G.box, yel, 0, 0.55, 0, 0.2, 0.12, 0.2);                        // 목
    const mkArm = (sx) => { const a = GRP(p.body, sx * 0.27, 0.52, 0);
      M(a, G.cyl, coat, 0, -0.2, 0, 0.09, 0.42, 0.09); M(a, G.sph, yel, 0, -0.44, 0, 0.075, 0.08, 0.075); return a; };
    p.armL = mkArm(-1); p.armR = mkArm(1);
    // 손에 든 태블릿
    p.tablet = GRP(p.armL, 0, -0.5, 0.08);
    M(p.tablet, G.box, std('#20242c', { roughness: 0.4 }), 0, 0, 0.06, 0.24, 0.04, 0.3, 1.0);
    p.tabletScreen = M(p.tablet, G.box, glowMat('#38d9ff'), 0, 0.03, 0.06, 0.19, 0.01, 0.24, 1.0);
    // 머리 (노란 도마뱀 + 안경)
    p.head = GRP(p.body, 0, 0.8, 0);
    M(p.head, G.sph, yel, 0, 0.06, 0, 0.22, 0.24, 0.22);
    M(p.head, G.box, yelD, 0, -0.03, 0.22, 0.16, 0.14, 0.22);                 // 주둥이
    M(p.head, G.box, black, 0, -0.08, 0.27, 0.12, 0.012, 0.02);
    for (let i = -1; i <= 1; i++) M(p.head, G.box, std('#fff6d8', { roughness: 0.4 }), i * 0.045, -0.03, 0.285, 0.025, 0.035, 0.02);
    // 안경
    for (const sx of [-1, 1]) {
      M(p.head, G.torus, black, sx * 0.095, 0.09, 0.225, 0.07, 0.07, 0.03);
      M(p.head, G.circle, lens, sx * 0.095, 0.09, 0.222, 0.062);
      M(p.head, G.sph, black, sx * 0.095, 0.09, 0.238, 0.026, 0.032, 0.016);
    }
    M(p.head, G.box, black, 0, 0.1, 0.235, 0.06, 0.012, 0.02);
    // 머리 뒤 주름(작은 스파이크)
    for (let i = -1; i <= 1; i++) M(p.head, G.cone, yelD, i * 0.09, 0.24, -0.06, 0.04, 0.12, 0.04, 0, 0, -i * 0.2);
  }

  // ── 10. 머팻 — 보라 피부 · 분홍 리본 · 다수의 팔 · 치마 ──
  _bMuffet() {
    const p = this.parts, g = this.inner;
    const skin = std('#9a6ad8', { roughness: 0.55 }), skinD = std('#7a4cb8', { roughness: 0.6 }), hair = std('#2e1e4a', { roughness: 0.7 }), ribbon = std('#ff7aa8', { roughness: 0.55 }), dress = std('#b02a4a', { roughness: 0.7 }), dress2 = std('#e0507a', { roughness: 0.65 }), black = std('#14121c', { roughness: 0.5 }), white = std('#fff2f8', { roughness: 0.4 });
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.13, 0.74, 0);
      M(lg, G.cyl, skinD, 0, -0.32, 0, 0.07, 0.56, 0.07); M(lg, G.box, black, 0, -0.64, 0.05, 0.13, 0.16, 0.26); M(lg, G.sph, ribbon, 0, -0.56, 0.08, 0.09, 0.05, 0.09); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 0.74, 0);
    // 치마 (퍼지는 원뿔) + 앞치마
    M(p.body, G.taper, dress, 0, 0.1, 0, 0.44, 0.5, 0.36);
    M(p.body, G.taper, dress2, 0, 0.03, 0.02, 0.47, 0.22, 0.39);
    M(p.body, G.torus, white, 0, -0.08, 0, 0.4, 0.36, 0.16, Math.PI / 2);
    M(p.body, G.box, skin, 0, 0.48, 0, 0.34, 0.42, 0.24);                     // 상의 몸통
    M(p.body, G.box, dress, 0, 0.42, 0.1, 0.32, 0.3, 0.1);                    // 코르셋
    M(p.body, G.box, ribbon, 0, 0.56, 0.16, 0.14, 0.1, 0.04);                 // 가슴 리본
    // 6개의 팔 (3쌍)
    p.arms = [];
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) {
      const a = GRP(p.body, sx * 0.2, 0.56 - i * 0.13, 0);
      M(a, G.cyl, skin, 0, -0.16, 0, 0.05, 0.36, 0.05);
      M(a, G.cyl, skinD, 0, -0.36, 0.02, 0.04, 0.26, 0.04, 0.5);
      M(a, G.sph, skin, 0, -0.5, 0.1, 0.065, 0.065, 0.065);
      a.userData = { sx, i };
      p.arms.push(a);
    }
    p.armL = p.arms[4]; p.armR = p.arms[5];
    // 머리 (5개의 눈 + 리본 + 양갈래 머리)
    p.head = GRP(p.body, 0, 0.84, 0);
    M(p.head, G.sph, skin, 0, 0.04, 0, 0.23, 0.25, 0.22);
    M(p.head, G.box, skin, 0, -0.08, 0.16, 0.18, 0.12, 0.14);
    for (const [ex, ey, er] of [[-0.09, 0.08, 0.045], [0.09, 0.08, 0.045], [-0.04, 0.15, 0.03], [0.04, 0.15, 0.03], [0, 0.02, 0.028]]) {
      M(p.head, G.sph, white, ex, ey, 0.2, er * 1.1, er * 1.2, 0.02);
      M(p.head, G.sph, black, ex, ey, 0.215, er * 0.6, er * 0.7, 0.014);
    }
    for (let i = -1; i <= 1; i++) M(p.head, G.cone, white, i * 0.04, -0.11, 0.22, 0.016, 0.05, 0.016, Math.PI);
    // 양갈래 머리 + 분홍 리본
    for (const sx of [-1, 1]) { M(p.head, G.sph, hair, sx * 0.25, 0.12, -0.02, 0.13, 0.13, 0.13); M(p.head, G.sph, hair, sx * 0.3, 0.0, -0.03, 0.1, 0.12, 0.1); M(p.head, G.box, ribbon, sx * 0.22, 0.2, 0, 0.1, 0.05, 0.1); }
    M(p.head, G.sph, hair, 0, 0.16, -0.02, 0.23, 0.16, 0.22);
    M(p.head, G.sph, ribbon, 0, 0.28, 0.02, 0.06, 0.05, 0.05);
    for (const sx of [-1, 1]) M(p.head, G.cone, ribbon, sx * 0.11, 0.3, 0.03, 0.09, 0.14, 0.04, 0, 0, sx * 1.25);
  }

  // ── 11. 냅스타블록 — 하얗게 떠다니는 유령 · 검은 눈 · 울상 ──
  _bNapstablook() {
    const p = this.parts, g = this.inner;
    const ghost = std('#eef6ff', { roughness: 0.5, transparent: true, opacity: 0.86, emissive: 0x2a4a6a, emissiveIntensity: 0.5 });
    const ghost2 = std('#dcecff', { roughness: 0.5, transparent: true, opacity: 0.7, emissive: 0x2a4a6a, emissiveIntensity: 0.4 });
    const black = std('#0c0f16', { roughness: 0.5 });
    p.hover = true;
    p.ghost = GRP(g, 0, 0, 0);
    p.body = GRP(p.ghost, 0, 0.92, 0);
    M(p.body, G.sph, ghost, 0, 0.44, 0, 0.42, 0.42, 0.38);                    // 둥근 머리
    M(p.body, G.taper, ghost2, 0, -0.08, 0, 0.4, 0.72, 0.34);                 // 아래로 흐물거리는 몸
    M(p.body, G.cone, ghost2, -0.12, -0.56, 0, 0.16, 0.34, 0.12, Math.PI, 0, 0.25);
    M(p.body, G.cone, ghost2, 0.13, -0.54, 0.02, 0.15, 0.3, 0.1, Math.PI, 0, -0.3);
    M(p.body, G.cone, ghost2, 0, -0.62, -0.02, 0.14, 0.3, 0.1, Math.PI, 0, 0);
    M(p.body, G.cone, ghost2, -0.27, -0.36, 0.02, 0.1, 0.22, 0.08, Math.PI, 0, 0.5);
    M(p.body, G.cone, ghost2, 0.27, -0.34, 0.02, 0.1, 0.2, 0.08, Math.PI, 0, -0.5);
    // 팔(짧은 몸통 돌기)
    for (const sx of [-1, 1]) M(p.body, G.sph, ghost, sx * 0.44, 0.12, 0, 0.13, 0.09, 0.12);
    // 얼굴 — 검은 눈 + 울상 입 + 희미한 홍조
    M(p.head = GRP(p.body, 0, 0.52, 0), G.sph, black, -0.13, 0.0, 0.34, 0.065, 0.08, 0.03);
    M(p.head, G.sph, black, 0.13, 0.0, 0.34, 0.065, 0.08, 0.03);
    M(p.head, G.torus, black, 0, -0.13, 0.35, 0.1, 0.075, 0.03, 0, 0, Math.PI);
    for (const sx of [-1, 1]) M(p.head, G.sph, glowMat('#9fd0ff', 0.45), sx * 0.22, -0.05, 0.3, 0.06, 0.035, 0.02);
    p.tearL = M(p.head, G.sph, glowMat('#8fd8ff', 0.9), -0.13, -0.13, 0.35, 0.03, 0.05, 0.02);
    p.tearR = M(p.head, G.sph, glowMat('#8fd8ff', 0.9), 0.13, -0.13, 0.35, 0.03, 0.05, 0.02);
  }

  // ── 12. 메타톤 — 분홍/검정 메탈 로봇 바디 · 빛나는 스크린/하트 · 화려한 어깨 ──
  _bMettaton() {
    const p = this.parts, g = this.inner;
    const blackM = std('#17161e', { roughness: 0.32, metalness: 0.65 }), pinkM = std('#ff4fa3', { roughness: 0.32, metalness: 0.55, emissive: 0x6a1040, emissiveIntensity: 0.6 });
    const silver = std('#d8dde6', { roughness: 0.25, metalness: 0.85 }), glowP = glowMat('#ff7ac0'), glowW = glowMat('#fff2fb');
    const mkLeg = (sx) => { const lg = GRP(g, sx * 0.16, 1.08, 0);
      M(lg, G.cyl, blackM, 0, -0.28, 0, 0.105, 0.52, 0.105); M(lg, G.sph, pinkM, 0, -0.42, 0.02, 0.13, 0.14, 0.13);
      M(lg, G.cyl, pinkM, 0, -0.66, 0, 0.115, 0.34, 0.115); M(lg, G.box, blackM, 0, -0.88, 0.07, 0.19, 0.14, 0.36);
      M(lg, G.box, pinkM, 0, -0.95, 0.07, 0.2, 0.05, 0.38); return lg; };
    p.legL = mkLeg(-1); p.legR = mkLeg(1);
    p.body = GRP(g, 0, 1.08, 0);
    M(p.body, G.box, blackM, 0, 0.36, 0, 0.46, 0.5, 0.3);
    M(p.body, G.box, pinkM, 0, 0.12, 0.06, 0.48, 0.12, 0.34);                 // 허리 벨트
    // 가슴 스크린 (분홍 하트)
    p.screen = GRP(p.body, 0, 0.44, 0.16);
    M(p.screen, G.box, blackM, 0, 0, 0, 0.36, 0.32, 0.04);
    M(p.screen, G.box, glowP, 0, 0, 0.024, 0.3, 0.24, 0.02);
    const heartS = M(p.screen, G.sph, glowW, 0, 0.02, 0.036, 0.075, 0.07, 0.01);
    M(p.screen, G.cone, glowW, 0, -0.06, 0.036, 0.07, 0.12, 0.01, Math.PI);
    p.heartScreen = heartS;
    // 화려한 어깨 (둥근 금속 + 분홍)
    for (const sx of [-1, 1]) {
      M(p.body, G.sph, silver, sx * 0.39, 0.62, 0, 0.22, 0.16, 0.24);
      M(p.body, G.sph, pinkM, sx * 0.46, 0.68, 0, 0.13, 0.1, 0.15);
      M(p.body, G.cone, silver, sx * 0.5, 0.8, 0, 0.05, 0.2, 0.05, 0, 0, sx * -0.6);
    }
    p.armL = GRP(p.body, -0.36, 0.56, 0);
    M(p.armL, G.cyl, blackM, 0, -0.2, 0, 0.085, 0.42, 0.085); M(p.armL, G.cyl, pinkM, 0, -0.42, 0, 0.095, 0.14, 0.095); M(p.armL, G.sph, glowP, 0, -0.55, 0, 0.1, 0.1, 0.1);
    p.armR = GRP(p.body, 0.36, 0.56, 0);
    M(p.armR, G.cyl, blackM, 0, -0.2, 0, 0.085, 0.42, 0.085);
    M(p.armR, G.cyl, silver, 0, -0.5, 0, 0.14, 0.4, 0.14);                    // 암 캐논
    M(p.armR, G.torus, pinkM, 0, -0.69, 0, 0.13, 0.13, 0.13, Math.PI / 2);
    p.cannonGlow = M(p.armR, G.sph, glowP, 0, -0.7, 0, 0.09, 0.04, 0.09);
    // 머리 (검정 헬멧 + 분홍 바이저 + 외눈 + 마이크 안테나)
    p.head = GRP(p.body, 0, 0.9, 0);
    M(p.head, G.box, blackM, 0, 0.06, 0, 0.36, 0.32, 0.32);
    M(p.head, G.box, pinkM, 0, 0.14, 0, 0.4, 0.06, 0.36);
    M(p.head, G.box, silver, 0, 0.06, -0.18, 0.3, 0.26, 0.06);
    p.visor = M(p.head, G.box, glowP, 0, 0.04, 0.165, 0.3, 0.16, 0.03);
    p.eye = M(p.head, G.sph, glowW, 0, 0.04, 0.185, 0.055, 0.07, 0.02);
    M(p.head, G.cyl, silver, 0.2, 0.34, 0, 0.03, 0.36, 0.03, 0, 0, -0.25);
    M(p.head, G.sph, pinkM, 0.26, 0.52, 0, 0.055, 0.055, 0.055);
  }

  // ── 프레임 갱신: 위치·회전 + 등장/피격/사망 + 유휴/이동/스킬 모션 ──
  update(realDt, ent) {
    realDt = Math.min(realDt || 0.016, 0.05);
    this.t += realDt;
    const t = this.t, p = this.parts, inner = this.inner, root = this.root;
    if (this._x === undefined) { this._x = ent.x; this._z = ent.z; this._yaw = ent.yaw; }
    const kk = 1 - Math.exp(-15 * realDt);
    this._x += (ent.x - this._x) * kk; this._z += (ent.z - this._z) * kk;
    let dy = ent.yaw - this._yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this._yaw += dy * (1 - Math.exp(-12 * realDt));
    root.position.set(this._x, 0, this._z);
    root.rotation.y = this._yaw;
    this.castT = ent.castT || 0; this.castDur = ent.castDur || 0;
    // v15: 기본 평타(state 'basic')는 스킬 시전 모션을 작게(0.62배) 줄여 짧고 가볍게 재생한다
    const skillCast = ent.alive && ent.state === 'cast';
    const basicAtk = ent.alive && ent.state === 'basic';
    const casting = skillCast || basicAtk;
    this.basicK = basicAtk ? 1 : 0;
    this.castK = skillCast ? clamp(ent.castT / Math.max(0.05, ent.castDur), 0, 1) : basicAtk ? clamp((ent.atkT || 0) / Math.max(0.05, ent.atkDur || ent.def.basic.dur), 0, 1) : 0;
    // v15: 보스 페이즈(ph) 외형 — 이름표·상처·안광·오라를 매 프레임 갱신
    const _ph = ent.phase || 1, _lbl = ent.name || this.def.name;
    if (this._phase !== _ph || this._label !== _lbl) this._applyPhase(_ph, _lbl);
    if (p.phaseAura && p.phaseAura.visible) { p.phaseAura.rotation.z += realDt * 2.4; const pk = 1.04 + 0.1 * Math.sin(t * 5); p.phaseAura.scale.set(pk, pk, pk); p.phaseAura.material.opacity = 0.42 + 0.2 * Math.sin(t * 4); }
    if (p.phaseAura2 && p.phaseAura2.visible) { p.phaseAura2.rotation.z -= realDt * 3.1; const pk2 = 0.95 + 0.1 * Math.sin(t * 6.2 + 1); p.phaseAura2.scale.set(pk2, pk2, pk2); p.phaseAura2.material.opacity = 0.36 + 0.18 * Math.sin(t * 5.2); }
    if (p.slash && p.slash.visible) p.slash.material.opacity = 0.82 + 0.18 * Math.sin(t * 7);
    if (p.undyingAura && p.undyingAura.visible) { p.undyingAura.rotation.z += realDt * 2.8; const uk = 1.08 + 0.1 * Math.sin(t * 5); p.undyingAura.scale.set(uk, uk, uk); p.undyingAura.material.opacity = 0.5 + 0.25 * Math.sin(t * 4.2); }
    if (p.undyingGlow && p.undyingGlow.visible) p.undyingGlow.material.opacity = 0.13 + 0.07 * Math.sin(t * 4.6);
    // 등장(소환) 팝
    const su = ent.summonT > 0 ? 1 - ent.summonT / 0.55 : 1;
    const popS = su < 1 ? Math.max(0.02, easeBack(su)) : 1;
    // 사망 연출 (뒤로 쓰러지며 사그라듦)
    if (!ent.alive) {
      this.deadK = Math.min(1, this.deadK + realDt * 3.2);
      inner.rotation.x = -this.deadK * Math.PI * 0.48;
      inner.scale.setScalar(1);
      inner.position.y = 0.1 * this.deadK;
      inner.position.x = 0; inner.rotation.z = 0; inner.rotation.y = 0;
      if (p.eyeGlow) p.eyeGlow.material.opacity = Math.max(0, 0.95 - this.deadK);
      return;
    }
    this.deadK = 0;
    inner.rotation.x = 0;
    inner.scale.setScalar(popS);
    // 피격 흔들림 + 움찔 스쿼시
    const hurt = ent.hurtT > 0 ? ent.hurtT / 0.28 : 0;
    inner.position.x = hurt > 0 ? Math.sin(t * 78) * 0.075 * hurt : 0;
    inner.rotation.z = hurt > 0 ? Math.sin(t * 62) * 0.085 * hurt : 0;
    inner.position.y = (p.hover ? 0.06 * Math.sin(t * 1.8) : 0) - hurt * 0.05;
    inner.scale.y = popS * (1 - 0.08 * hurt);
    inner.rotation.y = su < 1 ? (1 - easeOut(su)) * Math.PI * 2 : 0;
    // 이동(걷기) 다리·팔 스윙
    const mv = ent.moveAmt || 0; const wp = ent.walkPhase || 0;
    const sw = Math.sin(wp) * 0.55 * mv;
    if (p.legL) p.legL.rotation.x = sw; if (p.legR) p.legR.rotation.x = -sw;
    // 스킬 모션 (casting) vs 유휴
    const ck = this.castK; const ce = (ck > 0 ? Math.sin(Math.min(1, ck * 1.25) * Math.PI) : 0) * (basicAtk ? 0.62 : 1);
    if (p.armL) p.armL.rotation.set(0, 0, 0); if (p.armR) p.armR.rotation.set(0, 0, 0);
    if (p.body) { p.body.rotation.set(0, 0, 0); p.body.position.y = (p.body.userData.baseY ?? (p.body.userData.baseY = p.body.position.y)); }
    if (p.head) p.head.rotation.set(this.headBaseX ?? 0, 0, 0);
    const bob = Math.sin(t * 2.1) * 0.015;
    if (!casting) {
      // 유휴: 팔 스윙 + 고유 움직임
      if (p.armL) p.armL.rotation.x = -sw * 0.7; if (p.armR) p.armR.rotation.x = sw * 0.7;
      if (p.body) p.body.position.y += bob;
      switch (this.charId) {
        case 'sans': {
          if (p.eyeGlow) { p.eyeGlow.material.opacity = 0.7 + 0.3 * Math.sin(t * 3.1); p.eyeGlow.scale.set(0.04 + 0.006 * Math.sin(t * 5), 0.05 + 0.006 * Math.sin(t * 5), 0.02); if (p.eyeHalo) p.eyeHalo.material.opacity = 0.35 + 0.2 * Math.sin(t * 3.1); }
          if (p.head) p.head.rotation.z = Math.sin(t * 0.9) * 0.05;
          if (p.armL) p.armL.rotation.z = 0.1; if (p.armR) p.armR.rotation.z = -0.1;
          break;
        }
        case 'papyrus': {
          if (p.head) p.head.rotation.y = Math.sin(t * 1.3) * 0.18; if (p.cape) p.cape.rotation.x = 0.08 + Math.sin(t * 2.4) * 0.06;
          if (p.armL) p.armL.rotation.z = 0.25 + Math.sin(t * 2.2) * 0.06;
          break;
        }
        case 'undyne': {
          if (p.tail) p.tail.rotation.z = Math.sin(t * 2.6) * 0.12; if (p.head) p.head.rotation.z = Math.sin(t * 1.1) * 0.04;
          break;
        }
        case 'gaster': {
          if (p.handL) { p.handL.rotation.z = 0.4 + Math.sin(t * 1.7) * 0.18; p.handL.position.y = -0.58 + Math.sin(t * 1.9) * 0.08; }
          if (p.handR) { p.handR.rotation.z = -0.4 - Math.sin(t * 1.7 + 1) * 0.18; p.handR.position.y = -0.58 + Math.sin(t * 1.9 + 1.2) * 0.08; }
          if (p.head) p.head.rotation.z = Math.sin(t * 0.8) * 0.07;
          break;
        }
        case 'asgore': {
          if (p.cape) p.cape.rotation.x = 0.1 + Math.sin(t * 1.8) * 0.05;
          if (p.trident) p.trident.rotation.x = Math.sin(t * 1.2) * 0.04 + 0.08;
          if (p.tridentGlow) p.tridentGlow.material.opacity = 0.28 + 0.14 * Math.sin(t * 3.3);
          break;
        }
        case 'flowey': {
          if (p.petals) p.petals.rotation.z = Math.sin(t * 1.8) * 0.14; p.head.scale.set(1, 1 + Math.sin(t * 2.4) * 0.04, 1);
          if (p.faceMat) p.faceMat.map = floweyFaces().smile; if (p.evilGlow) p.evilGlow.material.opacity = 0;
          break;
        }
        case 'chara': {
          if (p.eyeL) p.eyeL.material.opacity = 0.85 + 0.15 * Math.sin(t * 4); if (p.knifeGlow) p.knifeGlow.intensity = 4 + 2 * Math.sin(t * 4.5);
          if (p.knife) p.knife.rotation.x = 0.25 + Math.sin(t * 1.5) * 0.06; if (p.head) p.head.rotation.z = Math.sin(t * 0.9) * 0.04;
          break;
        }
        case 'asriel': {
          if (p.aura) { p.aura.rotation.z += realDt * 1.4; p.aura.material.opacity = 0.45 + 0.2 * Math.sin(t * 2.6); }
          if (p.wings) { p.wings.children.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (0.35 + Math.sin(t * 1.6) * 0.1); }); }
          if (p.emblem) p.emblem.material.color.setHSL((t * 0.15) % 1, 0.85, 0.68);
          break;
        }
        case 'alphys': {
          if (p.tabletScreen) p.tabletScreen.material.opacity = 1; if (p.head) p.head.rotation.z = Math.sin(t * 1.4) * 0.05;
          if (p.armL) p.armL.rotation.x = -0.5;
          break;
        }
        case 'muffet': {
          if (p.arms) p.arms.forEach((a, i) => { a.rotation.z = (a.userData.sx) * (0.35 + 0.1 * Math.sin(t * 2.4 + i * 0.7)); a.rotation.x = Math.sin(t * 1.9 + i) * 0.12; });
          if (p.head) p.head.rotation.z = Math.sin(t * 1.2) * 0.06;
          break;
        }
        case 'napstablook': {
          if (p.ghost) p.ghost.position.y = 0.1 + Math.sin(t * 1.5) * 0.08;
          if (p.tearL) { p.tearL.position.y = -0.13 - ((t * 0.4) % 1) * 0.06; p.tearL.material.opacity = 0.9 - ((t * 0.4) % 1) * 0.5; }
          if (p.tearR) { p.tearR.position.y = -0.13 - (((t * 0.4) + 0.5) % 1) * 0.06; p.tearR.material.opacity = 0.9 - (((t * 0.4) + 0.5) % 1) * 0.5; }
          break;
        }
        case 'mettaton': {
          if (p.visor) p.visor.material.color.setHex(Math.sin(t * 3) > 0 ? 0xff7ac0 : 0xffb4dc);
          if (p.eye) p.eye.scale.set(0.055 + 0.015 * Math.sin(t * 4), 0.07, 0.02);
          if (p.cannonGlow) p.cannonGlow.material.opacity = 0.7 + 0.3 * Math.sin(t * 5);
          if (p.heartScreen) p.heartScreen.scale.set(0.075 + 0.012 * Math.sin(t * 5), 0.07 + 0.012 * Math.sin(t * 5), 0.01);
          break;
        }
      }
      return;
    }
    // ── 스킬 시전 모션 (charId 별) — 평타는 같은 모션을 낮은 진폭으로 ──
    const lift = Math.sin(Math.min(1, ck * 1.4) * Math.PI) * (basicAtk ? 0.35 : 1);
    switch (this.charId) {
      case 'sans': {
        if (p.armL) { p.armL.rotation.x = -2.5 * ce; p.armL.rotation.z = 0.35 * ce; }
        if (p.armR) { p.armR.rotation.x = -2.5 * ce; p.armR.rotation.z = -0.35 * ce; }
        if (p.body) { p.body.rotation.x = -0.16 * ce; p.body.position.y += 0.06 * lift; }
        if (p.head) p.head.rotation.x = 0.06 - 0.22 * ce;
        if (p.eyeGlow) { p.eyeGlow.material.opacity = 1; p.eyeGlow.scale.set(0.055 + 0.04 * ce, 0.07 + 0.04 * ce, 0.02); }
        if (p.eyeHalo) { p.eyeHalo.material.opacity = 0.55 + 0.45 * ce; p.eyeHalo.scale.setScalar(0.5 + 0.5 * ce); }
        break;
      }
      case 'papyrus': {
        if (p.armR) { p.armR.rotation.x = -2.9 * ce; p.armR.rotation.z = -0.25 * ce; }
        if (p.armL) { p.armL.rotation.x = -0.6 * ce; p.armL.rotation.z = 0.7 * ce; }
        if (p.body) { p.body.rotation.y = 0.5 * ce; p.body.position.y += 0.12 * lift; }
        if (p.head) p.head.rotation.x = -0.18 * ce;
        if (p.cape) p.cape.rotation.x = 0.1 + 0.5 * ce;
        break;
      }
      case 'undyne': {
        if (p.armR) { p.armR.rotation.x = -2.9 * ce; p.armR.rotation.z = -0.2 * ce; }
        if (p.armL) { p.armL.rotation.z = 0.9 * ce; }
        if (p.body) { p.body.rotation.x = 0.16 * ce; p.body.position.y += 0.16 * lift; }
        if (p.tail) p.tail.rotation.x = -0.6 * ce;
        break;
      }
      case 'gaster': {
        if (p.armL) { p.armL.rotation.z = 1.25 * ce; p.armL.rotation.x = -0.4 * ce; }
        if (p.armR) { p.armR.rotation.z = -1.25 * ce; p.armR.rotation.x = -0.4 * ce; }
        if (p.handL) { p.handL.rotation.z = 0.9 * ce; p.handL.position.y = -0.58 + 0.2 * ce; }
        if (p.handR) { p.handR.rotation.z = -0.9 * ce; p.handR.position.y = -0.58 + 0.2 * ce; }
        if (p.body) { p.body.rotation.x = -0.14 * ce; p.body.position.y += 0.5 * lift; }
        if (p.head) p.head.rotation.x = -0.2 * ce;
        if (p.aura) { p.aura.visible = true; p.aura.rotation.z += realDt * 2.2; p.aura.scale.setScalar(0.9 + 0.5 * ce); p.aura.material.opacity = 0.4 * ce; }
        break;
      }
      case 'asgore': {
        const sw = Math.sin(ck * Math.PI * 1.35);
        if (p.armR) { p.armR.rotation.x = -2.7 * sw; p.armR.rotation.z = -0.3 * sw; }
        if (p.armL) p.armL.rotation.x = -0.8 * ce;
        if (p.body) { p.body.rotation.y = 0.6 * Math.sin(ck * Math.PI * 1.1); p.body.rotation.x = 0.1 * ce; }
        if (p.trident) p.trident.rotation.x = 0.5 * sw;
        if (p.cape) p.cape.rotation.x = 0.1 + 0.55 * ce;
        break;
      }
      case 'flowey': {
        if (p.petals) p.petals.rotation.y += realDt * 12;
        if (p.head) { p.head.rotation.x = Math.sin(ck * Math.PI) * -0.35; p.head.scale.set(1 + 0.14 * ce, 1 + 0.14 * ce, 1); }
        if (p.body) p.body.position.y = 0.05 + 0.35 * lift;
        if (p.faceMat) p.faceMat.map = floweyFaces().evil;
        if (p.evilGlow) p.evilGlow.material.opacity = 0.35 * ce;
        break;
      }
      case 'chara': {
        const sw = Math.sin(ck * Math.PI * 1.2);
        if (p.armR) { p.armR.rotation.x = -1.2 - 1.4 * sw; p.armR.rotation.z = -0.5 * sw; }
        if (p.armL) p.armL.rotation.z = 0.6 * ce;
        if (inner) inner.rotation.y = -0.9 * Math.sin(ck * Math.PI);
        if (p.body) p.body.rotation.y = 0.5 * sw * Math.PI;
        if (p.knifeGlow) p.knifeGlow.intensity = 6 + 14 * ce;
        if (p.eyeL) p.eyeL.material.opacity = 1;
        break;
      }
      case 'asriel': {
        if (p.armL) { p.armL.rotation.z = 1.4 * ce; p.armL.rotation.x = -0.4 * ce; }
        if (p.armR) { p.armR.rotation.z = -1.4 * ce; p.armR.rotation.x = -0.4 * ce; }
        if (p.wings) p.wings.children.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (0.35 + 0.85 * ce); w.scale.setScalar(1 + 0.35 * ce); });
        if (p.body) { p.body.rotation.x = -0.12 * ce; p.body.position.y += 0.65 * lift; }
        if (p.head) p.head.rotation.x = -0.24 * ce;
        if (p.aura) { p.aura.rotation.z += realDt * 5; p.aura.scale.setScalar(0.95 + 0.5 * ce); p.aura.material.opacity = 0.55 + 0.3 * ce; }
        if (p.emblem) p.emblem.material.color.setHSL((t * 0.9) % 1, 0.9, 0.66);
        break;
      }
      case 'alphys': {
        if (p.armR) { p.armR.rotation.x = -2.2 * ce; }
        if (p.armL) p.armL.rotation.x = -1.0 * ce;
        if (p.body) { p.body.rotation.x = 0.1 * ce; p.body.position.y += 0.08 * lift; }
        if (p.head) p.head.rotation.x = -0.15 * ce;
        if (p.tabletScreen) p.tabletScreen.material.color.setHex(Math.sin(t * 30) > 0 ? 0x38d9ff : 0xfff35a);
        break;
      }
      case 'muffet': {
        if (p.arms) p.arms.forEach((a, i) => { a.rotation.z = a.userData.sx * (0.5 + 1.15 * ce); a.rotation.x = -0.7 * ce + Math.sin(t * 8 + i) * 0.1; });
        if (p.body) { p.body.rotation.y = ck * Math.PI * 2; p.body.position.y += 0.1 * lift; }
        if (p.head) p.head.rotation.x = -0.1 * ce;
        break;
      }
      case 'napstablook': {
        if (p.ghost) p.ghost.position.y = 0.1 + 0.95 * lift;
        if (p.body) { p.body.rotation.x = -0.2 * ce; p.body.rotation.z = Math.sin(t * 9) * 0.05; }
        if (p.tearL) p.tearL.material.opacity = 1; if (p.tearR) p.tearR.material.opacity = 1;
        if (p.head) p.head.rotation.x = 0.2 * ce;
        break;
      }
      case 'mettaton': {
        if (p.armR) { p.armR.rotation.x = -2.7 * ce; p.armR.rotation.z = -0.3 * ce; }
        if (p.armL) { p.armL.rotation.z = 1.25 * ce; p.armL.rotation.x = -0.5 * ce; }
        if (p.body) { p.body.rotation.y = ck * Math.PI * 2; p.body.rotation.x = -0.12 * ce; p.body.position.y += 0.14 * lift; }
        if (p.head) p.head.rotation.z = Math.sin(t * 10) * 0.08 * ce;
        if (p.visor) p.visor.material.color.setHex(Math.sin(t * 26) > 0 ? 0xff7ac0 : 0xfff2fb);
        if (p.cannonGlow) p.cannonGlow.material.opacity = 1;
        break;
      }
    }
  }

  // v15: 페이즈 외형 적용 — 이름표 텍스트/색 교체 · 샌즈 상처·안광·오라 · 불사의 언다인 결의 오라·갑옷 하이라이트
  _applyPhase(ph, label) {
    this._phase = ph; this._label = label;
    const p = this.parts, def = this.def;
    if (this.meta) { this.meta.phase = ph; this.meta.name = label; }
    if (this.nameSprite && this.nameSprite.userData.nameplate && this.nameSprite.userData.nameplate.text !== label) {
      const col = this.charId === 'sans' ? (ph >= 3 ? '#b46bff' : ph === 2 ? '#ffd23a' : def.color) : this.charId === 'undyne' && ph >= 2 ? '#7fffe0' : def.color;
      const old = this.nameSprite;
      const np = makeUtNameplate({ ...def, name: label, color: col });
      np.position.copy(old.position); np.renderOrder = old.renderOrder;
      this.root.add(np); this.root.remove(old);
      try { if (old.material.map) old.material.map.dispose(); old.material.dispose(); } catch (e) { /* ignore */ }
      this.nameSprite = np;
    }
    if (this.nameSprite) this.nameSprite.userData.nameplate.phase = ph;
    if (this.charId === 'sans') {
      if (p.slash) p.slash.visible = ph >= 2;
      if (p.phaseAura) p.phaseAura.visible = ph >= 3;
      if (p.phaseAura2) p.phaseAura2.visible = ph >= 3;
      if (p.eyeGlow) p.eyeGlow.material.color.set(ph >= 3 ? '#5fe8ff' : ph === 2 ? '#ffd23a' : '#38bdf8');
      if (p.eyeHalo) { p.eyeHalo.material.color.set(ph >= 3 ? '#b46bff' : '#38bdf8'); p.eyeHalo.scale.setScalar(ph >= 2 ? 0.85 : 0.5); }
      if (p.eyePupil) p.eyePupil.material.color.set(ph >= 3 ? '#ffe9a8' : '#e0f4ff');
    } else if (this.charId === 'undyne' && ph >= 2) {
      if (p.armorMat) { p.armorMat.color.set('#d6fff2'); if (p.armorMat.emissive) { p.armorMat.emissive.set('#1fd6a8'); p.armorMat.emissiveIntensity = 0.9; } }
      if (p.skinMat) p.skinMat.color.set('#3fdcc6');
      if (p.eyeR) p.eyeR.material.color.set('#7fffe0');
      if (p.undyingAura) p.undyingAura.visible = true;
      if (p.undyingGlow) p.undyingGlow.visible = true;
    }
  }

  dispose() {
    if (this.nameSprite) { const m = this.nameSprite.material; if (m) { if (m.map && m.userData.ownMap) m.map.dispose(); m.dispose(); } this.nameSprite = null; }
    if (this.hpSprite) { const m = this.hpSprite.material; if (m) { if (m.map) m.map.dispose(); m.dispose(); } this.hpSprite = null; }
    disposeTree(this.root);
    this.root = null; this.inner = null; this.parts = {};
  }
}

// ══════════════════════════════════════════════════════════════════
// ✨ UtSkillFx — 소환·시전·스킬 12종 VFX 매니저 (풀 + 짧은 수명의 임시 메시)
// ══════════════════════════════════════════════════════════════════
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

export class UtSkillFx {
  constructor(scene) {
    this.scene = scene;
    this.vfx = null;
    this.timers = [];
    this.items = [];
    this.stats = { events: 0, skills: {}, casts: {}, basics: {}, summons: 0, peakItems: 0, maxChars: {} };
    this.glowTex = UtSkillFx.sharedGlow();
    this.starTex = UtSkillFx.sharedStar();
  }
  static sharedGlow() {
    if (UtSkillFx._glow) return UtSkillFx._glow;
    const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
    const gr = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.65)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 96, 96);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; UtSkillFx._glow = t; return t;
  }
  static sharedStar() {
    if (UtSkillFx._star) return UtSkillFx._star;
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.translate(64, 64); g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = i % 2 ? 24 : 62; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = 16; g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; UtSkillFx._star = t; return t;
  }
  setVfx(vfx) { this.vfx = vfx; }

  // ── 수명 있는 임시 오브젝트 ──
  addItem(obj, life, fn) {
    this.items.push({ obj, age: 0, life: Math.max(0.02, life), fn });
    if (this.items.length > this.stats.peakItems) this.stats.peakItems = this.items.length;
    return obj;
  }
  later(delay, fn) { if (delay <= 0.0001) fn(); else this.timers.push({ t: delay, fn }); }
  update(dt) {
    dt = Math.min(dt || 0.016, 0.05);
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const tm = this.timers[i]; tm.t -= dt;
      if (tm.t <= 0) { this.timers.splice(i, 1); try { tm.fn(); } catch (e) { console.warn('utFx timer', e); } }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt; const u = Math.min(1, it.age / it.life);
      if (it.fn) { try { it.fn(it, u, dt, it.age); } catch (e) { /* ignore */ } }
      if (it.age >= it.life) { disposeTree(it.obj); this.items.splice(i, 1); }
    }
  }
  clear() {
    this.timers.length = 0;
    for (const it of this.items) disposeTree(it.obj);
    this.items.length = 0;
  }

  // ── 기본 빌딩 블록 ──
  _mat(color, opacity = 1, normal = false, extra = {}) {
    return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: opacity < 1 || normal || !!extra.transparent, opacity, blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: normal || (opacity >= 1 && !extra.transparent), side: THREE.DoubleSide, toneMapped: false, fog: false });
  }
  mesh(geoKey, color, pos, scl, o = {}) {
    const mat = this._mat(color, o.opacity ?? 1, !!o.normal, o);
    const m = new THREE.Mesh(G[geoKey] || G.box, mat);
    m.position.set(pos.x ?? pos[0] ?? 0, pos.y ?? pos[1] ?? 0, pos.z ?? pos[2] ?? 0);
    if (typeof scl === 'number') m.scale.setScalar(scl);
    else if (scl) m.scale.set(scl[0] ?? 1, scl[1] ?? 1, scl[2] ?? 1);
    if (o.rot) m.rotation.set(o.rot[0] || 0, o.rot[1] || 0, o.rot[2] || 0);
    m.renderOrder = 6; m.frustumCulled = false;
    this.scene.add(m); return m;
  }
  sprite(color, pos, size, o = {}) {
    const mat = new THREE.SpriteMaterial({ map: o.star ? this.starTex : this.glowTex, color: new THREE.Color(color), transparent: true, opacity: o.opacity ?? 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
    const s = new THREE.Sprite(mat); s.position.set(pos.x, pos.y, pos.z); s.scale.setScalar(size); s.renderOrder = 12;
    this.scene.add(s); return s;
  }
  // 빔 기둥 (실린더) from→to
  beamMesh(from, to, r, color, life, o = {}) {
    const mat = this._mat(color, o.opacity ?? 0.9);
    const m = new THREE.Mesh(G.cyl, mat); m.renderOrder = 11; m.frustumCulled = false;
    this.orient(m, from, to, r);
    this.scene.add(m);
    const peak = o.opacity ?? 0.9, pulse = o.pulse ?? 0, baseR = r;
    this.addItem(m, life, (it, u) => {
      const env = Math.min(1, u / (o.inFrac ?? 0.12)) * Math.min(1, (1 - u) / (o.outFrac ?? 0.35));
      mat.opacity = Math.max(0, peak * env * (pulse ? 0.72 + 0.28 * Math.sin(it.age * 42) : 1));
      const rr = baseR * (o.grow ? (0.45 + 0.55 * easeOut(u)) : 1) * (o.shrink ? (1 - 0.75 * u) : 1) * (pulse ? 0.85 + 0.25 * Math.sin(it.age * 31) : 1);
      m.scale.x = m.scale.z = rr;
    });
    return m;
  }
  orient(m, from, to, r) {
    _v.set(to.x - from.x, to.y - from.y, to.z - from.z); const len = _v.length() || 0.01;
    m.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    _q.setFromUnitVectors(_up, _v.multiplyScalar(1 / len));
    m.quaternion.copy(_q);
    if (r !== undefined) m.scale.set(r, len, r);
    return len;
  }
  lightning(from, to, color, life, jag = 0.5) {
    const N = 9; const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1); const j = i === 0 || i === N - 1 ? 0 : (Math.random() - 0.5) * jag;
      pos[i * 3] = from.x + (to.x - from.x) * t + j; pos[i * 3 + 1] = from.y + (to.y - from.y) * t + (Math.random() - 0.5) * jag * 0.6; pos[i * 3 + 2] = from.z + (to.z - from.z) * t + (Math.random() - 0.5) * jag;
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const line = new THREE.Line(geo, mat); line.frustumCulled = false; line.userData.ownGeo = true; line.renderOrder = 15;
    this.scene.add(line);
    this.addItem(line, life, (it, u) => { mat.opacity = 0.95 * (1 - u); });
    return line;
  }

  // ── v15: 기본 평타 이펙트 — 근접은 작은 무기 궤적 호, 원거리는 작은 탄 1발이 날아가 스파크 ──
  basic(ev, def, vfx) {
    this.vfx = vfx || this.vfx; this.stats.events++;
    this.stats.basics[def.id] = (this.stats.basics[def.id] || 0) + 1;
    const col = new THREE.Color(ev.color || def.color || '#ffd27a');
    const ch = col.getHex();
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const b = def.basic || {};
    const tx = ev.tx ?? (x + fx * 4), tz = ev.tz ?? (z + fz * 4);
    if (ev.kind === 'melee') {
      const R = b.range || 3.2;
      if (vfx.swingArc) vfx.swingArc({ x, y: 1.1, z }, yaw, { color: ch, r0: 0.7, r1: R * 0.9, dur: 0.24, tilt: 0.06, peak: 0.62 });
      const g = GRP(this.scene, x, 1.1, z);
      const m = new THREE.Mesh(G.box, this._mat(ch, 0.85)); m.scale.set(0.09, 0.09, R * 0.8); m.position.set(0, 0, R * 0.42); g.add(m);
      const tip = new THREE.Mesh(G.sph, this._mat(0xffffff, 0.95)); tip.scale.setScalar(0.15); tip.position.set(0, 0, R * 0.82); g.add(tip);
      const dur = Math.max(0.18, ev.dur || 0.3);
      this.addItem(g, dur, (it, u) => {
        const e = easeOut(u); g.rotation.y = yaw - 0.95 + 1.9 * e; g.rotation.x = 0.12 * Math.sin(u * Math.PI);
        const fade = Math.min(1, (1 - u) / 0.35);
        m.material.opacity = 0.85 * fade; tip.material.opacity = 0.95 * fade;
      });
      vfx.burst({ x: x + fx * R * 0.6, y: 1.05, z: z + fz * R * 0.6 }, { count: 5, speed: 3.2, c0: [col.r, col.g, col.b], c1: [1, 0.95, 0.8], life: 0.22, size: 0.07, sizeEnd: 0.01, gravity: 3, drag: 2, pool: 'sparks', jitter: 0.5 });
    } else {
      // v15: 샌즈 2/3페이즈 강화 평타 — 탄 수(shots)만큼 부채꼴로 여러 발
      const shots = Math.max(1, Math.min(5, ev.shots || 1));
      const hitAt = Math.max(0.1, (ev.hitAt || b.hitAt || 0.22) - (ev.atkT0 || 0));
      const px = Math.cos(yaw), pz = -Math.sin(yaw);
      for (let si = 0; si < shots; si++) {
        const off = shots === 1 ? 0 : (si - (shots - 1) / 2) * 0.5;
        const from = { x: x + fx * 0.45 + px * off, y: 1.25, z: z + fz * 0.45 + pz * off };
        const to = { x: tx + px * off * 1.6, y: 1.15, z: tz + pz * off * 1.6 };
        const proj = this.sprite(ch, from, 0.42, { opacity: 0.95 });
        const core = this.mesh('sph', 0xffffff, from, 0.09, { opacity: 0.95 });
        this.addItem(proj, hitAt + 0.02, (it, u) => { const k = Math.min(1, u * 1.02); proj.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k); });
        this.addItem(core, hitAt + 0.02, (it, u) => { const k = Math.min(1, u * 1.02); core.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k); });
        this.later(hitAt, () => {
          const vf = this.vfx; if (!vf) return;
          vf.burst({ x: to.x, y: to.y, z: to.z }, { count: 6, speed: 3.4, c0: [col.r, col.g, col.b], c1: [1, 0.95, 0.8], life: 0.24, size: 0.07, sizeEnd: 0.01, gravity: 3, drag: 2, pool: 'sparks', jitter: 0.4 });
          vf.flash({ x: to.x, y: to.y, z: to.z }, { star: true, color: ch, from: 0.15, to: 0.9, dur: 0.16 });
        });
      }
      vfx.ring({ x: x + fx * 0.45, y: 1.25, z: z + fz * 0.45 }, { billboard: true, color: ch, from: 0.15, to: 0.6 + shots * 0.12, dur: 0.22 });
    }
  }
  // 근접 평타 명중 지점 — 작은 바닥 링 + 명중 스파크 (원거리는 basic() 의 later 가 처리)
  basicHit(ev, def, vfx) {
    this.vfx = vfx || this.vfx;
    if (ev.kind === 'ranged') return;
    const col = new THREE.Color(ev.color || def.color || '#ffd27a'); const ch = col.getHex();
    vfx.ring({ x: ev.tx ?? ev.x, y: 0.06, z: ev.tz ?? ev.z }, { floor: true, color: ch, from: 0.2, to: 1.3, dur: 0.22 });
    if ((ev.hits || 0) > 0) vfx.burst({ x: ev.tx ?? ev.x, y: 1.05, z: ev.tz ?? ev.z }, { count: 8, speed: 4.4, c0: [col.r, col.g, col.b], c1: [1, 0.6, 0.3], life: 0.26, size: 0.08, sizeEnd: 0.01, gravity: 4, drag: 2, pool: 'sparks', jitter: 0.5 });
  }

  // ── v15: 보스 각성 연출 — 샌즈 2페이즈(붉은 베임 섬광·황금 안광) / 3페이즈(가스터 연결 보라·청록 빔·오라) / 불사의 언다인(민트 결의 오라·노란 창) ──
  phaseAwaken(ev, def, vfx) {
    this.vfx = vfx || this.vfx; this.stats.events++;
    const x = ev.x, z = ev.z;
    const red = 0xff3b3b, gold = 0xffd23a, purple = 0xb46bff, cyan = 0x5fe8ff, mint = 0x7fffe0;
    const col = ev.charId === 'undyne' ? mint : ev.charId === 'sans' ? (ev.phase >= 3 ? purple : gold) : new THREE.Color(def.color || '#ffd27a').getHex();
    vfx.ring({ x, y: 0.07, z }, { floor: true, color: col, from: 0.5, to: 6.5, dur: 0.6, ease: 2.2 });
    vfx.ring({ x, y: 0.1, z }, { floor: true, color: 0xffffff, from: 0.3, to: 4.2, dur: 0.42, ease: 2.0 });
    vfx.flash({ x, y: 1.4, z }, { star: true, color: col, from: 0.8, to: 5.0, dur: 0.35 });
    vfx.lightFlash({ x, y: 1.7, z }, { color: col, intensity: 65, dur: 0.4, distance: 20 });
    vfx.burst({ x, y: 1.0, z }, { count: 26, speed: 8.5, upBias: 3.2, c0: [1, 0.95, 0.8], c1: [1, 0.55, 0.25], life: 0.6, size: 0.12, sizeEnd: 0.01, gravity: 2.5, drag: 1.8, pool: 'sparks', jitter: 1.0 });
    this.beamMesh({ x, y: 0, z }, { x, y: 9, z }, 1.0, col, 0.55, { opacity: 0.42, shrink: true, grow: true });
    if (ev.charId === 'sans' && ev.phase >= 2) {
      // 가슴 붉은 베임 섬광
      const yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const slash = this.mesh('box', red, { x: x + fx * 0.2, y: 1.35, z: z + fz * 0.2 }, [1.3, 0.14, 0.07], { opacity: 0.95, rot: [0, yaw, 0.65] });
      this.addItem(slash, 0.5, (it, u) => { slash.material.opacity = 0.95 * (1 - u); slash.scale.set(1.3 + 0.6 * u, 0.14, 0.07); });
    }
    if (ev.charId === 'sans' && ev.phase >= 3) {
      vfx.ring({ x, y: 0.12, z }, { floor: true, color: cyan, from: 0.4, to: 7.5, dur: 0.7, ease: 2.2 });
      // 가스터가 힘을 보내는 보라/청록 빔
      const gx = Number.isFinite(ev.gx) ? ev.gx : x + 6, gz = Number.isFinite(ev.gz) ? ev.gz : z;
      this.beamMesh({ x: gx, y: 1.5, z: gz }, { x, y: 1.3, z }, 0.34, purple, 0.9, { opacity: 0.75, pulse: true, shrink: true });
      this.beamMesh({ x: gx, y: 1.5, z: gz }, { x, y: 1.3, z }, 0.16, cyan, 0.9, { opacity: 0.9, pulse: true, shrink: true });
      this.later(0.25, () => { const vf = this.vfx; if (vf) vf.burst({ x, y: 1.2, z }, { count: 22, speed: 7, c0: [0.8, 0.6, 1], c1: [0.3, 0.9, 1], life: 0.6, size: 0.11, sizeEnd: 0.01, gravity: -1, drag: 1.8, pool: 'soft', jitter: 1.1 }); });
    }
    if (ev.charId === 'undyne' && ev.phase >= 2) {
      // 민트/청록 결의 오라 + 노란 창 섬광
      this.beamMesh({ x, y: 0, z }, { x, y: 7.5, z }, 0.8, mint, 0.6, { opacity: 0.34, grow: true, shrink: true });
      this.beamMesh({ x, y: 0, z }, { x, y: 6.5, z }, 0.35, 0xffe45a, 0.5, { opacity: 0.4, grow: true, shrink: true });
      this.mesh('cyl', 0xffe45a, { x, y: 1.5, z }, [0.1, 4.2, 0.1], { opacity: 0.85 });
    }
  }

  // ── 소환 이펙트 ──
  summon(ev, def, vfx) {
    this.vfx = vfx || this.vfx; this.stats.summons++;
    const col = def.color || '#ffd27a'; const c = new THREE.Color(col); const rgb = [c.r, c.g, c.b];
    const gold = [1, 0.84, 0.46];
    vfx.ring({ x: ev.x, y: 0.06, z: ev.z }, { floor: true, color: 0xffd27a, from: 0.4, to: 2.9, dur: 0.55, ease: 2.2 });
    vfx.ring({ x: ev.x, y: 0.09, z: ev.z }, { floor: true, color: c.getHex(), from: 0.2, to: 1.8, dur: 0.4, ease: 2.0 });
    vfx.flash({ x: ev.x, y: 1.25, z: ev.z }, { star: true, color: c.getHex(), from: 0.4, to: 2.6, dur: 0.32 });
    vfx.lightFlash({ x: ev.x, y: 1.4, z: ev.z }, { color: c.getHex(), intensity: 26, dur: 0.28, distance: 10 });
    vfx.burst({ x: ev.x, y: 0.3, z: ev.z }, { count: 16, speed: 3.2, upBias: 4.2, c0: gold, c1: rgb, life: 0.7, size: 0.1, sizeEnd: 0.01, gravity: -1.6, drag: 1.4, pool: 'soft', jitter: 0.8 });
    this.beamMesh({ x: ev.x, y: 0, z: ev.z }, { x: ev.x, y: 7.5, z: ev.z }, 0.85, c.getHex(), 0.45, { opacity: 0.34, shrink: true, grow: true });
  }

  // ── 시전(차지) 이펙트 ──
  cast(ev, def, vfx) {
    this.vfx = vfx || this.vfx; this.stats.casts[def.id] = (this.stats.casts[def.id] || 0) + 1; this.stats.events++;
    const c = new THREE.Color(def.color || '#ffd27a');
    vfx.ring({ x: ev.x, y: 1.15, z: ev.z }, { billboard: true, color: c.getHex(), from: 0.3, to: 1.7, dur: 0.4, ease: 2.0 });
    vfx.burst({ x: ev.x, y: 0.9, z: ev.z }, { count: 8, speed: 2.2, upBias: 2.6, c0: [c.r, c.g, c.b], c1: [1, 0.9, 0.6], life: 0.55, size: 0.09, sizeEnd: 0.01, gravity: -1.4, drag: 1.6, pool: 'soft', jitter: 0.6 });
    vfx.lightFlash({ x: ev.x, y: 1.6, z: ev.z }, { color: c.getHex(), intensity: 14, dur: 0.3, distance: 8 });
  }

  // ── 스킬 메인 이펙트 ──
  skill(ev, def, vfx) {
    this.vfx = vfx || this.vfx; this.stats.events++;
    this.stats.skills[def.id] = (this.stats.skills[def.id] || 0) + 1;
    if ((this.stats.maxChars[def.id] || 0) <= 0) this.stats.maxChars[def.id] = ev.radius || 6;
    const fn = this['_sk_' + def.skill.id] || this._sk_blasterBones;
    try { fn.call(this, ev, def, vfx); } catch (err) { console.warn('ut skill fx', def.skill.id, err); }
  }

  // 1. 샌즈 — 가스터 블래스터 + 뼈 폭풍
  _sk_blasterBones(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);
    // 공중에 해골 대포 2문 소환 → 파란 레이저
    for (const side of [-1, 1]) {
      const bx = x + fx * -0.6 + sx * side * 1.9, bz = z + fz * -0.6 + sz * side * 1.9, by = 3.3;
      this.blaster({ x: bx, y: by, z: bz }, { x: x + fx * 11 + sx * side * 1.2, y: 1.1, z: z + fz * 11 + sz * side * 1.2 }, 0x38bdf8, 0.06, 0.42, 0.5, true);
    }
    // 바닥에서 흰 뼈가 솟아오름 (정면 부채꼴 7개, 번갈아)
    for (let i = 0; i < 8; i++) {
      const dist = 2.2 + i * 0.85; const off = (i % 2 ? 1 : -1) * (0.9 + (i % 3) * 0.45);
      this.bone(x + fx * dist + sx * off, z + fz * dist + sz * off, 1.3 + (i % 2) * 0.5, i % 3 === 0 ? 0x8fd0ff : 0xffffff, i * 0.035, 0.95);
    }
    vfx.ring({ x: x + fx * 4.2, y: 0.07, z: z + fz * 4.2 }, { floor: true, color: 0x38bdf8, from: 0.6, to: ev.radius || 6.5, dur: 0.5, ease: 2.2 });
    vfx.burst({ x: x + fx * 3, y: 0.4, z: z + fz * 3 }, { count: 16, speed: 7, c0: [0.55, 0.85, 1], c1: [0.2, 0.5, 1], life: 0.45, size: 0.11, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks', jitter: 1.2 });
    vfx.lightFlash({ x: x + fx * 3, y: 1.6, z: z + fz * 3 }, { color: 0x4ab8ff, intensity: 52, dur: 0.3, distance: 16 });
  }

  // 2. 파피루스 — 파란 뼈 세례 & 거대 뼈 휘두르기
  _sk_blueBoneBarrage(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const sx = Math.cos(yaw), sz = -Math.sin(yaw);
    vfx.ring({ x, y: 0.07, z }, { floor: true, color: 0x5aa8ff, from: 0.5, to: ev.radius || 6.2, dur: 0.55, ease: 2.2 });
    vfx.ring({ x, y: 0.1, z }, { floor: true, color: 0xffffff, from: 0.3, to: 3.4, dur: 0.4, ease: 2.0 });
    // 파란/흰 뼈 파동 — 부채꼴 3줄 × 5개가 앞으로 솟구침
    for (let row = 0; row < 3; row++) for (let i = 0; i < 5; i++) {
      const dist = 2.0 + i * 1.15 + row * 0.4; const off = (row - 1) * 1.7 + (i % 2 ? 0.3 : -0.3);
      this.bone(x + fx * dist + sx * off, z + fz * dist + sz * off, 1.5 + (i % 2) * 0.5, (row + i) % 2 ? 0x6ab8ff : 0xffffff, row * 0.07 + i * 0.05, 0.95);
    }
    // 거대한 파란 뼈 휘두르기 (앞쪽 호를 크게 쓸며 회전)
    const pivot = GRP(this.scene, x, 1.25, z);
    const boneG = new THREE.Group(); pivot.add(boneG);
    const bm = this._mat(0x5aa8ff, 0.95), bm2 = this._mat(0xffffff, 0.9);
    const shaft = new THREE.Mesh(G.cyl, bm); shaft.scale.set(0.24, 4.4, 0.24); shaft.rotation.x = Math.PI / 2; shaft.position.set(0, 0, 2.2); boneG.add(shaft);
    for (const zz of [0.05, 4.4]) for (const xx of [-1, 1]) { const k = new THREE.Mesh(G.sph, bm2); k.scale.set(0.42, 0.42, 0.42); k.position.set(xx * 0.22, 0, zz); boneG.add(k); }
    this.addItem(pivot, 0.62, (it, u) => {
      const e = easeOut(u); pivot.rotation.y = yaw - 1.35 + 2.7 * e; pivot.rotation.x = 0.15 * Math.sin(u * Math.PI);
      boneG.position.y = 1.25 + 0.4 * Math.sin(u * Math.PI); boneG.scale.setScalar(0.6 + 0.4 * Math.min(1, u / 0.15));
      bm.opacity = 0.95 * Math.min(1, (1 - u) / 0.3); bm2.opacity = 0.9 * Math.min(1, (1 - u) / 0.3);
    });
    // 뼈 궤적 아크
    vfx.swingArc({ x, y: 1.15, z }, yaw, { color: 0x5aa8ff, r0: 1.2, r1: 4.6, dur: 0.42, tilt: 0.1, peak: 0.85 });
    vfx.burst({ x: x + fx * 3.4, y: 0.8, z: z + fz * 3.4 }, { count: 16, speed: 7, c0: [0.6, 0.85, 1], c1: [0.25, 0.5, 1], life: 0.4, size: 0.1, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks', jitter: 1.4 });
    vfx.flash({ x: x + fx * 3.4, y: 1.2, z: z + fz * 3.4 }, { star: true, color: 0x8fd0ff, from: 0.5, to: 2.6, dur: 0.2 });
    vfx.lightFlash({ x: x + fx * 2.6, y: 1.5, z: z + fz * 2.6 }, { color: 0x5aa8ff, intensity: 40, dur: 0.3, distance: 14 });
  }

  // 3. 언다인 — 빛나는 하늘색 창 폭풍
  _sk_spearStorm(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 5.2, cz = z + fz * 5.2; const R = ev.radius || 7.0;
    // 하늘에 창 14개가 원형으로 떠 있다가 일제히 투하
    const N = 14;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + 0.2; const rr = R * (0.25 + 0.7 * ((i * 7) % 5) / 4);
      const tx = cx + Math.cos(a) * rr, tz = cz + Math.sin(a) * rr;
      this.spear(tx, tz, 0x5fe8ff, i * 0.028, 0.12, 9 + (i % 3) * 1.5);
    }
    vfx.ring({ x: cx, y: 0.07, z: cz }, { floor: true, color: 0x5fe8ff, from: 0.8, to: R, dur: 0.6, ease: 2.2 });
    vfx.ring({ x: cx, y: 0.1, z: cz }, { floor: true, color: 0xd8fbff, from: 0.4, to: R * 0.55, dur: 0.45, ease: 2.0 });
    vfx.flash({ x: cx, y: 3.2, z: cz }, { star: true, color: 0x9ff3ff, from: 0.8, to: 4.4, dur: 0.28 });
    vfx.lightFlash({ x: cx, y: 1.5, z: cz }, { color: 0x5fe8ff, intensity: 56, dur: 0.34, distance: 18 });
  }

  // 4. 가스터 — 가스터 블래스터 포위 + 공허 구체
  _sk_blasterVoid(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 4.6, cz = z + fz * 4.6; const R = ev.radius || 7.5;
    // 4문의 블래스터가 사방에서 중앙을 향해 포격
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.78;
      const bx = cx + Math.cos(a) * 4.4, bz = cz + Math.sin(a) * 4.4, by = 3.6 + (i % 2) * 0.7;
      this.blaster({ x: bx, y: by, z: bz }, { x: cx, y: 0.9, z: cz }, i % 2 ? 0xb46bff : 0xe6d8ff, 0.08 + i * 0.03, 0.42, 0.55, i === 0);
    }
    // 공허 구체: 보라/검정 에너지 구가 커지다 폭발
    const orb = new THREE.Group(); orb.position.set(cx, 1.25, cz); this.scene.add(orb);
    const core = new THREE.Mesh(G.sph, this._mat(0x12061e, 1, true)); core.scale.setScalar(0.6); orb.add(core);
    const shell = new THREE.Mesh(G.sph, this._mat(0x9b4dff, 0.5)); shell.scale.setScalar(1.0); orb.add(shell);
    const ring = new THREE.Mesh(G.torus, this._mat(0xd7b3ff, 0.85)); ring.scale.setScalar(1.3); ring.rotation.x = Math.PI / 2; orb.add(ring);
    this.addItem(orb, 0.62, (it, u) => {
      const g = easeOut(u); core.scale.setScalar(0.5 + 1.0 * g); shell.scale.setScalar(0.9 + 1.5 * g); ring.scale.setScalar(1.2 + 2.2 * g);
      ring.rotation.z += dt * 9; orb.rotation.y += dt * 4; shell.material.opacity = 0.5 * (1 - u * 0.5);
      if (u >= 0.999) { /* 폭발은 타이머에서 */ }
    });
    this.later(0.62, () => {
      const vf = this.vfx;
      vf.ring({ x: cx, y: 0.08, z: cz }, { floor: true, color: 0xb46bff, from: 0.6, to: R, dur: 0.55, ease: 2.2 });
      vf.ring({ x: cx, y: 0.12, z: cz }, { floor: true, color: 0xf0e0ff, from: 0.3, to: R * 0.5, dur: 0.4, ease: 2.0 });
      vf.flash({ x: cx, y: 1.4, z: cz }, { star: true, color: 0xd7b3ff, from: 0.8, to: 5.2, dur: 0.3 });
      vf.burst({ x: cx, y: 1.2, z: cz }, { count: 30, speed: 9.5, c0: [0.78, 0.55, 1], c1: [0.25, 0.05, 0.5], life: 0.55, size: 0.13, sizeEnd: 0.01, gravity: 3, drag: 1.8, pool: 'sparks', jitter: 0.8 });
      vf.burst({ x: cx, y: 1.0, z: cz }, { count: 14, speed: 5, c0: [0.2, 0.08, 0.32], c1: [0.5, 0.3, 0.7], life: 0.8, size: 0.5, sizeEnd: 1.5, gravity: -0.3, drag: 2, alpha: 0.4, pool: 'smoke', jitter: 1.2 });
      vf.lightFlash({ x: cx, y: 1.6, z: cz }, { color: 0xb46bff, intensity: 70, dur: 0.36, distance: 20 });
    });
  }

  // 5. 아스고어 — 붉은 삼지창 휩쓸리기 + 화염 링
  _sk_tridentSweep(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const R = ev.radius || 7.0;
    // 거대 붉은 삼지창이 앞쪽 180°를 크게 휩쓴다
    const pivot = GRP(this.scene, x, 1.35, z);
    const tg = new THREE.Group(); pivot.add(tg);
    const red = this._mat(0xff4a2e, 0.95), hot = this._mat(0xffa24a, 0.95), dark = this._mat(0x7a2014, 1, true);
    const shaft = new THREE.Mesh(G.cyl, dark); shaft.scale.set(0.1, 5.4, 0.1); shaft.rotation.x = Math.PI / 2; shaft.position.set(0, 0, 2.9); tg.add(shaft);
    const guard = new THREE.Mesh(G.box, red); guard.scale.set(1.9, 0.16, 0.16); guard.position.set(0, 0, 5.5); tg.add(guard);
    const prong = new THREE.Mesh(G.cone, hot); prong.scale.set(0.2, 1.5, 0.2); prong.rotation.x = Math.PI / 2; prong.position.set(0, 0, 6.35); tg.add(prong);
    for (const sx of [-1, 1]) { const p2 = new THREE.Mesh(G.cone, hot); p2.scale.set(0.16, 1.15, 0.16); p2.rotation.x = Math.PI / 2; p2.position.set(sx * 0.85, 0, 6.1); tg.add(p2); }
    const aura = new THREE.Mesh(G.cyl, this._mat(0xff7a3a, 0.3)); aura.scale.set(0.5, 5.6, 0.5); aura.rotation.x = Math.PI / 2; aura.position.set(0, 0, 3.0); tg.add(aura);
    this.addItem(pivot, 0.66, (it, u) => {
      const e = easeOut(u); pivot.rotation.y = yaw - 1.5 + 3.0 * e; pivot.rotation.x = 0.12 * Math.sin(u * Math.PI);
      tg.rotation.x = 0.1 + 0.2 * Math.sin(u * Math.PI); tg.position.y = 0.3 * Math.sin(u * Math.PI);
      tg.scale.setScalar(0.65 + 0.35 * Math.min(1, u / 0.2));
      const op = Math.min(1, (1 - u) / 0.3); red.opacity = 0.95 * op; hot.opacity = 0.95 * op; aura.material.opacity = 0.3 * op; dark.opacity = op;
    });
    vfx.swingArc({ x, y: 1.2, z }, yaw, { color: 0xff5a2e, r0: 1.4, r1: 5.6, dur: 0.46, tilt: 0.14, peak: 0.9 });
    vfx.swingArc({ x, y: 1.6, z }, yaw, { color: 0xffb45e, r0: 1.0, r1: 4.4, dur: 0.38, tilt: 0.14, peak: 0.7 });
    // 화염 링 + 주황 불꽃 파동
    this.later(0.16, () => {
      const vf = this.vfx;
      vf.ring({ x: x + fx * 1.2, y: 0.08, z: z + fz * 1.2 }, { floor: true, color: 0xff7a2e, from: 0.6, to: R, dur: 0.6, ease: 2.2 });
      vf.ring({ x: x + fx * 1.2, y: 0.12, z: z + fz * 1.2 }, { floor: true, color: 0xffd27a, from: 0.4, to: R * 0.7, dur: 0.45, ease: 2.0 });
      for (let i = 0; i < 10; i++) {
        const a = yaw - 1.3 + (i / 9) * 2.6; const rr = R * (0.55 + (i % 3) * 0.18);
        const px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr;
        vf.burst({ x: px, y: 0.35, z: pz }, { count: 7, speed: 3.2, upBias: 4.5, c0: [1, 0.78, 0.36], c1: [1, 0.25, 0.06], life: 0.55, size: 0.24, sizeEnd: 0.04, gravity: -3.2, drag: 1.4, pool: 'soft', jitter: 0.45 });
      }
      vf.flash({ x: x + fx * 3.2, y: 1.3, z: z + fz * 3.2 }, { star: true, color: 0xffb45e, from: 0.6, to: 3.6, dur: 0.24 });
      vf.lightFlash({ x: x + fx * 2.6, y: 1.4, z: z + fz * 2.6 }, { color: 0xff7a30, intensity: 64, dur: 0.34, distance: 18 });
    });
  }

  // 6. 플라위 — 친근한 알갱이 원형 탄막
  _sk_friendlyPellets(ev, def, vfx) {
    const x = ev.x, z = ev.z; const cy = 0.95;
    vfx.ring({ x, y: 0.07, z }, { floor: true, color: 0xffd23a, from: 0.3, to: ev.radius || 6.0, dur: 0.5, ease: 2.2 });
    vfx.flash({ x, y: cy, z }, { star: true, color: 0xffe27a, from: 0.4, to: 2.2, dur: 0.2 });
    // 2겹 원형으로 알갱이(구슬)가 퍼져 나가며 잠시 후 폭발
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (i % 2) * 0.18; const sp = 8.5 + (i % 2) * 2.4; const dist = 4.6 + (i % 3) * 0.6;
      const dirx = Math.cos(a), dirz = Math.sin(a); const travel = dist / sp;
      const col = i % 2 ? [1, 0.86, 0.4] : [1, 0.97, 0.82];
      vfx.soft.spawn({ x: x + dirx * 0.4, y: cy, z: z + dirz * 0.4, vx: dirx * sp, vy: 0.4, vz: dirz * sp, life: travel, s0: 0.42, s1: 0.3, c0: col, c1: [1, 0.55, 0.18], gravity: 0, drag: 0.25, alpha: 0.98, fadeIn: 0.02, fadeOut: 0.25, pool: 'soft' });
      this.later(travel, () => {
        const vf = this.vfx; const px = x + dirx * dist, pz = z + dirz * dist;
        vf.ring({ x: px, y: 0.12, z: pz }, { floor: true, color: 0xffe27a, from: 0.15, to: 1.4, dur: 0.28, ease: 2.2 });
        vf.flash({ x: px, y: cy, z: pz }, { star: true, color: 0xffe27a, from: 0.25, to: 1.3, dur: 0.18 });
        vf.burst({ x: px, y: cy, z: pz }, { count: 5, speed: 4.5, c0: [1, 0.92, 0.6], c1: [1, 0.45, 0.15], life: 0.3, size: 0.08, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks' });
      });
    }
    vfx.lightFlash({ x, y: 1.2, z }, { color: 0xffd23a, intensity: 34, dur: 0.3, distance: 14 });
  }

  // 7. 차라 — 붉은 참격(슬래시) 파동
  _sk_redSlash(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const R = ev.radius || 7.5;
    // 거대한 붉은 초승달 검기 2겹 + 잔상
    vfx.swingArc({ x: x + fx * 0.6, y: 1.15, z: z + fz * 0.6 }, yaw, { color: 0xff2d2d, r0: 1.2, r1: R, dur: 0.3, tilt: 0.12, peak: 0.98 });
    vfx.swingArc({ x: x + fx * 0.9, y: 1.45, z: z + fz * 0.9 }, yaw + 0.25, { color: 0xff6a5a, r0: 0.9, r1: R * 0.82, dur: 0.26, tilt: 0.2, peak: 0.85, spin: -1 });
    vfx.swingArc({ x: x + fx * 1.2, y: 0.85, z: z + fz * 1.2 }, yaw - 0.2, { color: 0xb3121a, r0: 0.8, r1: R * 0.66, dur: 0.24, tilt: 0.05, peak: 0.8 });
    const tip = { x: x + fx * 3.6, y: 1.25, z: z + fz * 3.6 };
    vfx.flash(tip, { star: true, color: 0xff4a3a, from: 0.6, to: 4.2, dur: 0.22 });
    vfx.flash(tip, { star: true, color: 0xffe0d0, from: 0.3, to: 2.2, dur: 0.14 });
    vfx.burst(tip, { count: 26, speed: 11, spread: 1.0, dir: { x: fx, y: 0.15, z: fz }, c0: [1, 0.36, 0.28], c1: [0.5, 0.04, 0.06], life: 0.42, size: 0.12, sizeEnd: 0.01, gravity: 4, drag: 2, pool: 'sparks', jitter: 1.2 });
    vfx.lightFlash(tip, { color: 0xff2d2d, intensity: 62, dur: 0.3, distance: 18 });
  }

  // 8. 아스리엘 — 스타 블레이징 & 무지개 광선
  _sk_starBlazing(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const R = ev.radius || 8.0; const cx = x + fx * 5.2, cz = z + fz * 5.2;
    // 별빛 유성 7개가 하늘에서 떨어져 폭발
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.4; const rr = R * (0.2 + 0.62 * ((i * 3) % 4) / 3);
      const tx = cx + Math.cos(a) * rr, tz = cz + Math.sin(a) * rr;
      this.later(i * 0.07, () => {
        const vf = this.vfx;
        const from = { x: tx - fx * 4.2 - 2, y: 10.5, z: tz - fz * 4.2 + 1.5 }, to = { x: tx, y: 0.5, z: tz };
        const star = this.sprite(0xfff0a0, from, 1.6, { star: true });
        const trail = [];
        this.addItem(star, 0.34, (it, u) => {
          const e = easeIn(u);
          star.position.set(lerp(from.x, to.x, e), lerp(from.y, to.y, e), lerp(from.z, to.z, e));
          star.material.opacity = 1 - Math.max(0, u - 0.8) * 5;
          star.material.rotation += dt * 8;
          if (Math.random() < 0.7) vf.soft.spawn({ x: star.position.x, y: star.position.y, z: star.position.z, vx: (Math.random() - 0.5) * 1.2, vy: 0.4, vz: (Math.random() - 0.5) * 1.2, life: 0.35, s0: 0.5, s1: 0.08, c0: [1, 0.94, 0.65], c1: [1, 0.6, 0.3], gravity: 0, drag: 1.4, alpha: 0.9, pool: 'soft' });
        });
        this.later(0.34, () => {
          vf.ring({ x: tx, y: 0.08, z: tz }, { floor: true, color: 0xffe27a, from: 0.3, to: 3.0, dur: 0.4, ease: 2.2 });
          vf.flash({ x: tx, y: 0.9, z: tz }, { star: true, color: 0xfff0a0, from: 0.6, to: 3.2, dur: 0.24 });
          vf.burst({ x: tx, y: 0.6, z: tz }, { count: 12, speed: 7, c0: [1, 0.95, 0.7], c1: [1, 0.5, 0.4], life: 0.4, size: 0.1, sizeEnd: 0.01, gravity: 3, drag: 2, pool: 'sparks', jitter: 0.5 });
          vf.lightFlash({ x: tx, y: 1.0, z: tz }, { color: 0xffe27a, intensity: 34, dur: 0.24, distance: 12 });
        });
      });
    }
    // 무지개 광선 — 6색 빔이 손끝에서 정면으로 뻗어 나간다
    const from = { x: x + fx * 0.4, y: 1.75, z: z + fz * 0.4 };
    const to = { x: x + fx * 15, y: 1.1, z: z + fz * 15 };
    const cols = [0xff4a4a, 0xff9a3a, 0xffe24a, 0x4ade80, 0x4ab8ff, 0xb46bff];
    const perp = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    this.later(0.25, () => {
      cols.forEach((col, i) => {
        const off = (i - 2.5) * 0.16;
        this.beamMesh({ x: from.x + perp.x * off, y: from.y + (i - 2.5) * 0.05, z: from.z + perp.z * off }, { x: to.x + perp.x * off, y: to.y + (i - 2.5) * 0.05, z: to.z + perp.z * off }, 0.34, col, 0.85, { opacity: 0.82, pulse: true, grow: true, inFrac: 0.14, outFrac: 0.4 });
      });
      this.beamMesh(from, to, 0.3, 0xffffff, 0.8, { opacity: 0.7, pulse: true, inFrac: 0.14, outFrac: 0.4 });
      const vf = this.vfx;
      vf.ring({ x: from.x + fx * 1.2, y: from.y, z: from.z + fz * 1.2 }, { billboard: true, color: 0xffffff, from: 0.3, to: 2.4, dur: 0.4 });
      vf.flash({ x: to.x, y: to.y, z: to.z }, { star: true, color: 0xffffff, from: 0.7, to: 4.2, dur: 0.32 });
      vf.lightFlash({ x: from.x + fx * 5, y: from.y, z: from.z + fz * 5 }, { color: 0xc084fc, intensity: 72, dur: 0.4, distance: 20 });
      for (let k = 0; k < 6; k++) {
        const d = 3 + k * 2.1; vf.soft.spawn({ x: from.x + fx * d, y: from.y + (Math.random() - 0.5) * 0.5, z: from.z + fz * d, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 2, vz: (Math.random() - 0.5) * 2, life: 0.6, s0: 0.6, s1: 0.05, c0: [1, 0.9, 0.95], c1: [0.7, 0.4, 1], gravity: 0, drag: 1.2, alpha: 0.85, pool: 'soft' });
      }
    });
    vfx.ring({ x, y: 0.07, z }, { floor: true, color: 0xc084fc, from: 0.4, to: R, dur: 0.5, ease: 2.2 });
  }

  // 9. 알피스 — 미니 로봇 드론 지원 & 전기 레이저
  _sk_droneLaser(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 4.6, cz = z + fz * 4.6; const R = ev.radius || 6.4;
    vfx.ring({ x: cx, y: 0.07, z: cz }, { floor: true, color: 0xffe24a, from: 0.4, to: R, dur: 0.5, ease: 2.2 });
    // 노란 구체 드론 3대가 떠다니며 번개·레이저를 발사
    for (let i = 0; i < 3; i++) {
      const a0 = yaw + (i - 1) * 1.5; const px = cx + Math.cos(a0) * 2.3, pz = cz + Math.sin(a0) * 2.3, py = 2.5 + (i % 2) * 0.5;
      const drone = new THREE.Group(); drone.position.set(px, py, pz); this.scene.add(drone);
      const bodyM = this._mat(0xffe24a, 1, true), glowM = this._mat(0xfff6a8, 0.85), darkM = this._mat(0x22242c, 1, true);
      const body = new THREE.Mesh(G.sph, bodyM); body.scale.setScalar(0.32); drone.add(body);
      const eye = new THREE.Mesh(G.sph, darkM); eye.scale.set(0.13, 0.06, 0.05); eye.position.set(0, 0, 0.28); drone.add(eye);
      const ringD = new THREE.Mesh(G.torus, glowM); ringD.scale.setScalar(0.45); ringD.rotation.x = Math.PI / 2; drone.add(ringD);
      this.addItem(drone, 1.15, (it, u) => {
        drone.position.y = py + Math.sin(it.age * 6 + i) * 0.14;
        ringD.rotation.z += dt * 7; drone.rotation.y += dt * 2.2;
        const fade = Math.min(1, (1 - u) / 0.25); bodyM.opacity = fade; glowM.opacity = 0.85 * fade; darkM.opacity = fade;
        if (u < 0.25) drone.scale.setScalar(0.2 + easeOut(u / 0.25) * 0.8); else if (u > 0.85) drone.scale.setScalar(Math.max(0.05, (1 - u) / 0.15));
      });
      // 번개 2번 + 전기 레이저
      const tgt = { x: cx + Math.cos(a0 * 1.7 + i) * (1.2 + i * 0.9), y: 0.7, z: cz + Math.sin(a0 * 1.7 + i) * (1.2 + i * 0.9) };
      this.later(0.06 + i * 0.09, () => {
        const vf = this.vfx;
        this.lightning({ x: px, y: py, z: pz }, tgt, 0xfff06a, 0.2, 0.9);
        this.lightning({ x: px, y: py, z: pz }, { x: tgt.x + 0.6, y: 0.4, z: tgt.z - 0.5 }, 0xffe24a, 0.16, 0.7);
        this.beamMesh({ x: px, y: py - 0.1, z: pz }, tgt, 0.13, 0xffe24a, 0.22, { opacity: 0.9, pulse: true });
        this.beamMesh({ x: px, y: py - 0.1, z: pz }, tgt, 0.05, 0xffffff, 0.22, { opacity: 0.9 });
        vf.ring({ x: tgt.x, y: 0.1, z: tgt.z }, { floor: true, color: 0xffe24a, from: 0.15, to: 1.5, dur: 0.28, ease: 2.2 });
        vf.burst({ x: tgt.x, y: 0.7, z: tgt.z }, { count: 8, speed: 5.5, c0: [1, 0.94, 0.5], c1: [1, 0.6, 0.1], life: 0.3, size: 0.09, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks', jitter: 0.4 });
        vf.flash({ x: tgt.x, y: 0.7, z: tgt.z }, { star: true, color: 0xfff06a, from: 0.25, to: 1.8, dur: 0.18 });
        vf.lightFlash({ x: tgt.x, y: 1.0, z: tgt.z }, { color: 0xffe24a, intensity: 30, dur: 0.2, distance: 10 });
      });
    }
  }

  // 10. 머팻 — 거미줄 트랩 & 보라 찻주전자 탄막
  _sk_webTeapot(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 4.4, cz = z + fz * 4.4; const R = ev.radius || 6.2;
    // 보라색 거미줄 트랩 (회전하는 원형 거미줄)
    const web = new THREE.Group(); web.position.set(cx, 0.1, cz); this.scene.add(web);
    const wm = this._mat(0xc084fc, 0.8), wm2 = this._mat(0xf2d8ff, 0.65);
    for (let r = 1; r <= 3; r++) { const t = new THREE.Mesh(G.torusThin, wm); t.scale.setScalar(r * R * 0.3); t.rotation.x = Math.PI / 2; t.position.y = 0.02 + r * 0.01; web.add(t); }
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const spoke = new THREE.Mesh(G.box, wm2); spoke.scale.set(R * 0.92, 0.03, 0.07); spoke.position.set(Math.cos(a) * R * 0.46, 0.04, Math.sin(a) * R * 0.46); spoke.rotation.y = -a; web.add(spoke); }
    this.addItem(web, 1.25, (it, u) => {
      web.rotation.y += dt * 0.9; const s = Math.min(1, easeOut(u / 0.15)); web.scale.set(s, 1, s);
      const fade = Math.min(1, (1 - u) / 0.3); wm.opacity = 0.8 * fade; wm2.opacity = 0.65 * fade;
    });
    // 보라 찻주전자 탄막 7개가 포물선으로 퍼져 나간다
    for (let i = 0; i < 7; i++) {
      const a = yaw + (i - 3) * 0.36; const sp = 7.2 + (i % 2) * 1.4;
      const vx = Math.sin(a) * sp, vz = Math.cos(a) * sp; const dist = sp * 0.62;
      const pot = new THREE.Group(); pot.position.set(x + Math.sin(a) * 0.5, 1.15, z + Math.cos(a) * 0.5); this.scene.add(pot);
      const pm = this._mat(0xb46bff, 1, true), pm2 = this._mat(0xf2d8ff, 0.9);
      const body = new THREE.Mesh(G.sph, pm); body.scale.set(0.24, 0.22, 0.24); pot.add(body);
      const spout = new THREE.Mesh(G.cone, pm); spout.scale.set(0.07, 0.24, 0.07); spout.position.set(0.24, 0.02, 0); spout.rotation.z = -1.0; pot.add(spout);
      const handle = new THREE.Mesh(G.torus, pm2); handle.scale.setScalar(0.12); handle.position.set(-0.24, 0.02, 0); handle.rotation.y = Math.PI / 2; pot.add(handle);
      const lid = new THREE.Mesh(G.sph, pm2); lid.scale.set(0.08, 0.05, 0.08); lid.position.y = 0.22; pot.add(lid);
      pot.rotation.y = a;
      const T = 0.62;
      this.addItem(pot, T, (it, u) => {
        const k = it.age; pot.position.set(x + Math.sin(a) * 0.5 + vx * k, 1.15 + 3.2 * Math.sin(Math.min(1, u) * Math.PI) * 0.7 + 0.4 * u, z + Math.cos(a) * 0.5 + vz * k);
        pot.rotation.x += dt * 5; pot.scale.setScalar(1 - 0.3 * u * u);
        pm.opacity = 1; pm2.opacity = 0.9;
        if (Math.random() < 0.4) this.vfx.soft.spawn({ x: pot.position.x, y: pot.position.y, z: pot.position.z, vx: 0, vy: 0.4, vz: 0, life: 0.3, s0: 0.28, s1: 0.05, c0: [0.8, 0.55, 1], c1: [0.4, 0.15, 0.7], gravity: 0, drag: 1.5, alpha: 0.75, pool: 'soft' });
      });
      this.later(T, () => {
        const vf = this.vfx; const ex = x + Math.sin(a) * 0.5 + vx * T, ez = z + Math.cos(a) * 0.5 + vz * T;
        vf.ring({ x: ex, y: 0.09, z: ez }, { floor: true, color: 0xb46bff, from: 0.15, to: 1.6, dur: 0.3, ease: 2.2 });
        vf.burst({ x: ex, y: 0.8, z: ez }, { count: 8, speed: 5, c0: [0.8, 0.55, 1], c1: [0.35, 0.1, 0.6], life: 0.34, size: 0.1, sizeEnd: 0.01, gravity: 3, drag: 2, pool: 'sparks' });
        vf.flash({ x: ex, y: 0.8, z: ez }, { star: true, color: 0xd8b0ff, from: 0.25, to: 1.7, dur: 0.18 });
      });
    }
    vfx.lightFlash({ x: cx, y: 1.0, z: cz }, { color: 0xb46bff, intensity: 38, dur: 0.32, distance: 14 });
  }

  // 11. 냅스타블록 — 눈물 탄막 샤워
  _sk_tearShower(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 3.6, cz = z + fz * 3.6; const R = (ev.radius || 5.6) * 0.85;
    vfx.ring({ x: cx, y: 0.07, z: cz }, { floor: true, color: 0x8fd8ff, from: 0.5, to: R + 1.2, dur: 0.55, ease: 2.2 });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2; const rr = R * Math.sqrt(((i * 37) % 26) / 26);
      const tx = cx + Math.cos(a) * rr, tz = cz + Math.sin(a) * rr;
      const delay = (i % 6) * 0.055; const fallT = 0.45 + (i % 3) * 0.06;
      this.later(delay, () => {
        const vf = this.vfx;
        const drop = this.mesh('sph', 0xbfe9ff, { x: tx, y: 9.2, z: tz }, [0.13, 0.22, 0.13], { opacity: 0.95 });
        this.addItem(drop, fallT, (it, u) => {
          const e = u * u; drop.position.y = lerp(9.2, 0.15, e);
          if (Math.random() < 0.5) vf.soft.spawn({ x: tx, y: drop.position.y, z: tz, vx: 0, vy: 1.2, vz: 0, life: 0.25, s0: 0.24, s1: 0.04, c0: [0.62, 0.88, 1], c1: [0.25, 0.55, 1], gravity: 0, drag: 1.2, alpha: 0.85, pool: 'soft' });
        });
        this.later(fallT, () => {
          vf.soft.spawn({ x: tx, y: 0.16, z: tz, vx: 0, vy: 0, vz: 0, life: 0.32, s0: 0.3, s1: 1.1, c0: [0.65, 0.9, 1], c1: [0.2, 0.5, 1], gravity: 0, drag: 0, alpha: 0.75, pool: 'soft' });
          vf.ring({ x: tx, y: 0.09, z: tz }, { floor: true, color: 0x8fd8ff, from: 0.1, to: 0.95, dur: 0.26, ease: 2.0 });
          vf.burst({ x: tx, y: 0.2, z: tz }, { count: 3, speed: 2.4, upBias: 3.4, c0: [0.7, 0.92, 1], c1: [0.25, 0.55, 1], life: 0.32, size: 0.07, sizeEnd: 0.01, gravity: 6, drag: 1.8, pool: 'sparks' });
        });
      });
    }
    vfx.flash({ x: cx, y: 5.5, z: cz }, { star: true, color: 0x8fd8ff, from: 0.6, to: 3.4, dur: 0.4 });
    vfx.lightFlash({ x: cx, y: 1.2, z: cz }, { color: 0x8fd8ff, intensity: 34, dur: 0.5, distance: 14 });
  }

  // 12. 메타톤 — 스포트라이트 쇼 & 디스코 레이저 빔
  _sk_spotlightShow(ev, def, vfx) {
    const x = ev.x, z = ev.z, yaw = ev.yaw || 0; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cx = x + fx * 3.4, cz = z + fz * 3.4; const R = ev.radius || 7.2;
    vfx.ring({ x: cx, y: 0.07, z: cz }, { floor: true, color: 0xff7ac0, from: 0.5, to: R, dur: 0.55, ease: 2.2 });
    // 조명 기둥 3개 (분홍 · 흰색 · 골드)
    const cols = [0xff7ac0, 0xfff2fb, 0xffd27a];
    for (let i = 0; i < 3; i++) {
      const a = yaw + (i - 1) * 1.1; const lx = cx + Math.sin(a) * 2.4, lz = cz + Math.cos(a) * 2.4;
      const col = cols[i];
      const cone = this.mesh('cone', col, { x: lx, y: 9.5, z: lz }, [3.2, 19, 3.2], { opacity: 0.16 });
      const inner = this.mesh('cone', col, { x: lx, y: 9.5, z: lz }, [1.5, 19, 1.5], { opacity: 0.2 });
      this.addItem(cone, 1.5, (it, u) => {
        const env = Math.min(1, u / 0.15) * Math.min(1, (1 - u) / 0.3);
        const sw = 0.7 + 0.3 * Math.sin(it.age * 9 + i);
        cone.material.opacity = 0.16 * env * sw; inner.material.opacity = 0.2 * env; inner.scale.set(1.5 * sw, 19, 1.5 * sw);
        cone.rotation.y += dt * 0.5; inner.rotation.y -= dt * 0.7;
      });
      this.addItem(inner, 1.5, () => {});
      const pool = this.mesh('circle', col, { x: lx, y: 0.04, z: lz }, 3.1, { opacity: 0.28, rot: [-Math.PI / 2, 0, 0] });
      this.addItem(pool, 1.5, (it, u) => { pool.material.opacity = 0.28 * Math.min(1, u / 0.15) * Math.min(1, (1 - u) / 0.3) * (0.7 + 0.3 * Math.sin(it.age * 8 + i)); });
    }
    // 디스코 레이저 빔 — 메타톤 손끝에서 분홍/하얀 스타 레이저가 부채처럼 난사
    const from = { x: x + fx * 0.3, y: 2.15, z: z + fz * 0.3 };
    for (let i = 0; i < 7; i++) {
      const a = yaw + (i - 3) * 0.28;
      const to = { x: from.x + Math.sin(a) * 14, y: 1.3 + ((i % 3) - 1) * 0.6, z: from.z + Math.cos(a) * 14 };
      const col = i % 2 ? 0xfff2fb : 0xff5ab0;
      this.later(i * 0.05, () => {
        this.beamMesh(from, to, 0.2, col, 0.7, { opacity: 0.85, pulse: true, grow: true, inFrac: 0.12, outFrac: 0.35 });
        this.beamMesh(from, to, 0.08, 0xffffff, 0.7, { opacity: 0.8, pulse: true, inFrac: 0.12, outFrac: 0.35 });
      });
    }
    for (let k = 0; k < 10; k++) {
      const a = yaw + (Math.random() - 0.5) * 2.6; const d = 2.5 + Math.random() * 4.5;
      const st = this.sprite(k % 2 ? 0xff7ac0 : 0xfff2fb, { x: x + Math.sin(a) * d, y: 1.2 + Math.random() * 2.2, z: z + Math.cos(a) * d }, 0.9, { star: true });
      this.addItem(st, 0.7 + Math.random() * 0.4, (it, u) => { st.material.rotation += dt * 5; st.material.opacity = Math.sin(Math.min(1, u) * Math.PI) * 0.9; st.scale.setScalar(0.5 + Math.sin(u * Math.PI) * 0.9); });
    }
    vfx.flash({ x: from.x, y: from.y, z: from.z }, { star: true, color: 0xffb0dc, from: 0.5, to: 3.2, dur: 0.3 });
    vfx.lightFlash({ x: cx, y: 2.2, z: cz }, { color: 0xff5ab0, intensity: 66, dur: 0.4, distance: 20 });
    vfx.burst({ x: cx, y: 1.4, z: cz }, { count: 20, speed: 6.5, c0: [1, 0.6, 0.85], c1: [1, 0.95, 0.7], life: 0.6, size: 0.11, sizeEnd: 0.01, gravity: 1.5, drag: 1.8, pool: 'sparks', jitter: 1.6 });
  }

  // ── 공용 프리팹: 뼈 — 바닥에서 솟아오름 ──
  bone(x, z, h, color, delay, life) {
    const run = () => {
      const g = GRP(this.scene, x, 0, z);
      const bm = this._mat(color, 0.96), bm2 = this._mat(color, 0.9);
      const sh = new THREE.Mesh(G.cyl, bm); sh.scale.set(0.11, h, 0.11); sh.position.y = h / 2; g.add(sh);
      for (const yy of [h, 0]) for (const sx of [-1, 1]) { const k = new THREE.Mesh(G.sph, bm2); k.scale.set(0.2, 0.17, 0.2); k.position.set(sx * 0.11, yy, 0); g.add(k); }
      g.rotation.y = Math.random() * 0.5 - 0.25; g.rotation.z = (Math.random() - 0.5) * 0.14;
      this.addItem(g, life + 0.3, (it, u) => {
        // 0~0.16 솟아오름 · 유지 · 마지막 0.26 잠김
        const up = Math.min(1, u / 0.16), down = Math.max(0, (u - 0.86) / 0.14);
        g.position.y = -h * (1 - easeOut(up)) - h * easeIn(down);
        bm.opacity = 0.96 * Math.min(1, (1 - down)); bm2.opacity = 0.9 * Math.min(1, (1 - down));
      });
    };
    if (delay > 0) this.later(delay, run); else run();
  }

  // ── 공용 프리팹: 하늘에서 떨어지는 빛나는 창 ──
  spear(tx, tz, color, delay, fallT, fromY = 10) {
    const run = () => {
      const g = GRP(this.scene, tx, fromY, tz);
      const bm = this._mat(color, 0.95), gm = this._mat(0xffffff, 0.95), aura = this._mat(color, 0.28);
      const shaft = new THREE.Mesh(G.cyl, bm); shaft.scale.set(0.085, 3.0, 0.085); shaft.position.y = 1.2; g.add(shaft);
      const tip = new THREE.Mesh(G.cone, gm); tip.scale.set(0.17, 0.75, 0.17); tip.rotation.x = Math.PI; tip.position.y = -0.68; g.add(tip);
      const cross = new THREE.Mesh(G.box, bm); cross.scale.set(0.44, 0.07, 0.07); cross.position.y = -0.25; g.add(cross);
      const halo = new THREE.Mesh(G.cyl, aura); halo.scale.set(0.34, 3.5, 0.34); halo.position.y = 0.9; g.add(halo);
      g.rotation.x = 0.06; g.scale.setScalar(0.01);
      this.addItem(g, fallT + 0.36, (it, u) => {
        const fallU = Math.min(1, it.age / fallT);
        if (it.age <= fallT) {
          g.position.y = lerp(fromY, 2.2, easeIn(fallU) * 0.6 + fallU * 0.4);
          g.scale.setScalar(Math.min(1, 0.3 + fallU * 1.4));
          if (Math.random() < 0.6) this.vfx.soft.spawn({ x: tx, y: g.position.y + Math.random() * 2.4, z: tz, vx: 0, vy: 2.5, vz: 0, life: 0.22, s0: 0.3, s1: 0.04, c0: [0.65, 0.95, 1], c1: [0.15, 0.5, 1], gravity: 0, drag: 1, alpha: 0.85, pool: 'soft' });
        } else {
          const k = (it.age - fallT) / 0.36;
          g.position.y = 2.2 - Math.min(1.4, k * 7.5);
          bm.opacity = 0.95 * (1 - k); gm.opacity = 0.95 * (1 - k); aura.opacity = 0.28 * (1 - k);
        }
      });
      this.later(fallT, () => {
        const vf = this.vfx;
        vf.ring({ x: tx, y: 0.08, z: tz }, { floor: true, color, from: 0.2, to: 1.9, dur: 0.3, ease: 2.2 });
        vf.flash({ x: tx, y: 0.6, z: tz }, { star: true, color: 0xbff6ff, from: 0.3, to: 1.9, dur: 0.2 });
        vf.burst({ x: tx, y: 0.5, z: tz }, { count: 7, speed: 5.5, upBias: 2.4, c0: [0.7, 0.96, 1], c1: [0.2, 0.5, 1], life: 0.34, size: 0.09, sizeEnd: 0.01, gravity: 6, drag: 1.8, pool: 'sparks', jitter: 0.3 });
        vf.lightFlash({ x: tx, y: 1.0, z: tz }, { color, intensity: 26, dur: 0.2, distance: 10 });
      });
    };
    if (delay > 0) this.later(delay, run); else run();
  }

  // ── 공용 프리팹: 가스터 블래스터 (해골 대포) ──
  //   from → to 방향으로 빔을 쏜다. intro(초록 등장→조준) · fire(빔) · fade
  blaster(pos, target, color, intro, fireDur, life, big = false) {
    const g = new THREE.Group(); g.position.set(pos.x, pos.y, pos.z); this.scene.add(g);
    const scale = big ? 1.0 : 0.82;
    const boneM = this._mat(0xf4f1e8, 1, true), darkM = this._mat(0x14121a, 1, true), glowM = this._mat(color, 0.95), eyeM = this._mat(color, 1, true);
    // 위쪽 턱(두개골) — +Z가 발사 방향
    const skull = new THREE.Group(); g.add(skull);
    const cran = new THREE.Mesh(G.sph, boneM); cran.scale.set(0.62, 0.5, 0.78); cran.position.set(0, 0.14, -0.1); skull.add(cran);
    const snout = new THREE.Mesh(G.box, boneM); snout.scale.set(0.62, 0.34, 0.72); snout.position.set(0, 0.08, 0.62); skull.add(snout);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(G.cone, boneM); horn.scale.set(0.16, 0.72, 0.16); horn.position.set(sx * 0.5, 0.42, -0.3); horn.rotation.set(-0.5, 0, sx * -0.55); skull.add(horn);
      const socket = new THREE.Mesh(G.sph, darkM); socket.scale.set(0.18, 0.16, 0.09); socket.position.set(sx * 0.24, 0.2, 0.5); skull.add(socket);
      const eye = new THREE.Mesh(G.sph, eyeM); eye.scale.set(0.08, 0.07, 0.05); eye.position.set(sx * 0.24, 0.2, 0.56); skull.add(eye);
      for (let i = 0; i < 3; i++) { const tooth = new THREE.Mesh(G.cone, boneM); tooth.scale.set(0.06, 0.22, 0.06); tooth.rotation.x = Math.PI; tooth.position.set(sx * (0.1 + i * 0.13), -0.14, 0.72); skull.add(tooth); }
    }
    // 아래 턱 (발사 시 벌어짐)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.1, 0.1); skull.add(jaw);
    const jawM = new THREE.Mesh(G.box, boneM); jawM.scale.set(0.56, 0.16, 0.78); jawM.position.set(0, -0.1, 0.5); jaw.add(jawM);
    for (let i = 0; i < 5; i++) { const tooth = new THREE.Mesh(G.cone, boneM); tooth.scale.set(0.055, 0.2, 0.055); tooth.position.set((i - 2) * 0.11, 0.02, 0.74); jaw.add(tooth); }
    const mouth = new THREE.Mesh(G.sph, glowM); mouth.scale.set(0.3, 0.14, 0.34); mouth.position.set(0, -0.06, 0.56); skull.add(mouth);
    // 조준 방향
    const to = { x: target.x, y: target.y, z: target.z };
    const dir = { x: to.x - pos.x, y: to.y - pos.y, z: to.z - pos.z }; const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const aimYaw = Math.atan2(dir.x, dir.z); const aimPitch = -Math.asin(clamp(dir.y / len, -1, 1));
    g.rotation.order = 'YXZ'; g.rotation.y = aimYaw; g.rotation.x = aimPitch;
    g.scale.setScalar(0.01);
    const total = intro + fireDur + 0.28;
    this.addItem(g, total, (it, u, dt, age) => {
      if (age < intro) {
        const k = age / intro; g.scale.setScalar(scale * Math.max(0.01, easeBack(k))); jaw.rotation.x = 0.05 + 0.35 * k;
        glowM.opacity = 0.4 + 0.4 * k;
      } else if (age < intro + fireDur) {
        g.scale.setScalar(scale); jaw.rotation.x = 0.62; glowM.opacity = 1;
        skull.position.x = (Math.random() - 0.5) * 0.04;
        // 빔은 지연 생성 1회
        if (!g.userData.fired) {
          g.userData.fired = true;
          const from = { x: pos.x + Math.sin(aimYaw) * 0.72, y: pos.y + Math.sin(aimPitch) * 0.72, z: pos.z + Math.cos(aimYaw) * 0.72 };
          this.beamMesh(from, to, big ? 0.42 : 0.34, color, fireDur + 0.1, { opacity: 0.92, pulse: true, outFrac: 0.3 });
          this.beamMesh(from, to, big ? 0.16 : 0.13, 0xffffff, fireDur + 0.05, { opacity: 0.9, outFrac: 0.3 });
          const vf = this.vfx;
          vf.flash(from, { star: true, color, from: 0.5, to: 2.4, dur: 0.2 });
          vf.flash(to, { star: true, color: 0xffffff, from: 0.4, to: 2.6, dur: 0.24 });
          vf.ring({ x: to.x, y: to.y, z: to.z }, { billboard: true, color, from: 0.3, to: 2.2, dur: 0.3 });
          vf.lightFlash(from, { color, intensity: 40, dur: 0.3, distance: 16 });
        }
      } else {
        const k = (age - intro - fireDur) / 0.28; skull.position.x = 0; jaw.rotation.x = 0.62 * (1 - k);
        g.scale.setScalar(scale * Math.max(0.01, 1 - easeIn(k))); glowM.opacity = 1 - k;
      }
    });
  }
}
