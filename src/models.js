// models.js — 3D 더미 모델(스킨·표정·재질 변화) + 1인칭 도구 뷰모델(스윙/반동 애니메이션, 스윙 궤적)
import * as THREE from '../vendor/three.module.js';
import { SKINS } from './config.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _m1 = new THREE.Matrix4(), _q1 = new THREE.Quaternion();

function stdMat(color, o = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color), roughness: o.roughness ?? 0.42, metalness: o.metalness ?? 0.08,
    emissive: new THREE.Color(o.emissive ?? 0x000000), emissiveIntensity: o.emissiveIntensity ?? 1,
  });
}

// ── 더미 3D 뷰 ───────────────────────────────────────────────
export class DummyView {
  constructor(scene, skinId) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.face = 'normal';
    this._tintKey = '';
    this.build(skinId);
  }

  build(skinId) {
    const skin = SKINS[skinId] || SKINS.crash;
    this.skin = skin;
    const id = skin.id;
    const metal = id === 'gold' ? 0.85 : id === 'robot' ? 0.62 : id === 'wood' ? 0.0 : 0.06;
    const rough = id === 'gold' ? 0.2 : id === 'robot' ? 0.34 : id === 'wood' ? 0.82 : 0.42;
    const em = id === 'gold' ? 0x4a3200 : 0x000000;
    this.mats = {
      body: stdMat(skin.body, { metalness: metal, roughness: rough, emissive: em, emissiveIntensity: id === 'gold' ? 0.55 : 1 }),
      joint: stdMat(skin.joint, { metalness: id === 'robot' ? 0.7 : 0.15, roughness: id === 'wood' ? 0.8 : 0.45 }),
      pad: stdMat(skin.pad, { metalness: id === 'gold' ? 0.8 : 0.1, roughness: id === 'robot' ? 0.3 : 0.5, emissive: id === 'robot' ? 0x0a6b78 : 0x000000, emissiveIntensity: id === 'robot' ? 0.7 : 1 }),
      accent: stdMat(skin.accent, { metalness: 0.1, roughness: 0.4, emissive: id === 'robot' ? 0x0a6b78 : 0x000000, emissiveIntensity: id === 'robot' ? 0.9 : 1 }),
      dark: stdMat(0x1f2430, { roughness: 0.5, metalness: 0.2 }),
      white: stdMat(0xffffff, { roughness: 0.3 }),
      red: stdMat(0xff4d4d, { roughness: 0.4, emissive: 0x550000 }),
    };
    for (const m of Object.values(this.mats)) { m.userData.baseColor = m.color.clone(); m.userData.baseEmissive = m.emissive.clone(); m.userData.baseRough = m.roughness; m.userData.baseMetal = m.metalness; }
    this.parts = {};
    this.segments = [];
    const R = id === 'robot' ? 1.07 : 1.0;
    this.R = R;
    const add = (mesh, parent = this.root) => { parent.add(mesh); return mesh; };
    const cast = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };

    // ── 몸통 (골반→가슴) ──
    const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.205 * R, 0.2, 6, 16), this.mats.body));
    add(torso);
    this.torso = torso;
    // 가슴 타겟 마크 (스킨별 장식)
    const deco = new THREE.Group();
    torso.add(deco);
    if (id === 'crash') {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 24), this.mats.white);
      ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.04, 0.2); deco.add(ring);
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.024, 20), this.mats.red);
      dot.rotation.x = Math.PI / 2; dot.position.set(0, 0.04, 0.205); deco.add(dot);
      // 가슴 스트랩
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.21 * R, 0.024, 6, 20), this.mats.joint);
      strap.rotation.x = Math.PI / 2; strap.scale.set(1, 0.94, 1); strap.position.y = -0.02; deco.add(strap);
    } else if (id === 'wood') {
      const rope = new THREE.Mesh(new THREE.TorusGeometry(0.212 * R, 0.028, 6, 20), this.mats.joint);
      rope.rotation.x = Math.PI / 2; rope.position.y = 0.02; deco.add(rope);
      const rope2 = rope.clone(); rope2.position.y = -0.1; deco.add(rope2);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), this.mats.pad);
      knot.position.set(0, 0.02, 0.23); knot.scale.set(1, 1, 0.6); deco.add(knot);
    } else if (id === 'gold') {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), this.mats.accent);
      gem.position.set(0, 0.04, 0.215); gem.scale.set(1, 1.25, 0.45); deco.add(gem);
    } else if (id === 'robot') {
      const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 8, 24), this.mats.accent);
      coreRing.position.set(0, 0.03, 0.215); deco.add(coreRing);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 12), new THREE.MeshBasicMaterial({ color: 0x67f0ff }));
      core.position.set(0, 0.03, 0.22); core.scale.set(1, 1, 0.5); deco.add(core);
      this.coreMesh = core;
    }

    // 골반
    const pelvis = cast(new THREE.Mesh(new THREE.SphereGeometry(0.215 * R, 16, 12), this.mats.pad));
    pelvis.scale.set(1, 0.72, 0.86);
    add(pelvis);
    this.pelvis = pelvis;

    // 목
    const neck = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.072 * R, 0.08, 4, 12), this.mats.joint));
    add(neck);
    this.neck = neck;

    // ── 머리 ──
    const head = new THREE.Group();
    add(head);
    this.headGroup = head;
    const headGeo = id === 'robot' ? new THREE.BoxGeometry(0.36, 0.34, 0.34) : new THREE.SphereGeometry(0.235 * R, 24, 18);
    const headMesh = cast(new THREE.Mesh(headGeo, this.mats.body));
    if (id === 'robot') headMesh.geometry.translate(0, 0, 0);
    head.add(headMesh);
    this.headMesh = headMesh;
    // 헬멧/장식
    if (id === 'crash') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.222, 0.022, 8, 26), this.mats.joint);
      band.rotation.x = Math.PI / 2 - 0.25; band.position.y = 0.07; head.add(band);
      const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 8, 24), this.mats.joint);
      band2.rotation.y = Math.PI / 2; band2.scale.set(1, 1.0, 0.2); head.add(band2);
    } else if (id === 'wood') {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.165, 0.09, 14), this.mats.joint);
      cap.position.y = 0.2; head.add(cap);
    } else if (id === 'gold') {
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.105, 0.1, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xffe066, metalness: 0.9, roughness: 0.15, emissive: 0x664400, emissiveIntensity: 0.7, side: THREE.DoubleSide }));
      crown.position.y = 0.215; head.add(crown);
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.075, 6), this.mats.accent);
        const a = (i / 5) * Math.PI * 2;
        spike.position.set(Math.cos(a) * 0.115, 0.285, Math.sin(a) * 0.115); head.add(spike);
      }
    } else if (id === 'robot') {
      // 안테나
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), this.mats.joint);
      ant.position.set(0.08, 0.27, 0); head.add(ant);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), new THREE.MeshBasicMaterial({ color: 0x67f0ff }));
      bulb.position.set(0.08, 0.38, 0); head.add(bulb); this.bulb = bulb;
      // 바이저
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.085, 0.03), new THREE.MeshBasicMaterial({ color: 0x06222b }));
      visor.position.set(0, 0.045, 0.172); head.add(visor);
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), new THREE.MeshBasicMaterial({ color: 0x67f0ff }));
        eye.position.set(sx * 0.062, 0.045, 0.186); head.add(eye);
      }
      // 측면 볼트
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 10), this.mats.pad);
        ear.rotation.z = Math.PI / 2; ear.position.set(sx * 0.19, 0.02, 0); head.add(ear);
      }
    }

    // 표정 (머리 로컬 좌표, +Z 정면)
    const fz = id === 'robot' ? 0.176 : 0.222;
    const faces = { normal: new THREE.Group(), dizzy: new THREE.Group(), ko: new THREE.Group() };
    for (const k of Object.keys(faces)) head.add(faces[k]);
    // 정상: 하얀 눈 + 검은 동공 + 웃는 입
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), this.mats.white);
      w.scale.set(0.9, 1.12, 0.32); w.position.set(sx * 0.083, 0.055, fz - 0.02); faces.normal.add(w);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), this.mats.dark);
      p.scale.set(1, 1.15, 0.5); p.position.set(sx * 0.083, 0.05, fz + 0.012); faces.normal.add(p);
    }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 6, 14, Math.PI), this.mats.dark);
    smile.rotation.z = Math.PI; smile.position.set(0, -0.045, fz - 0.005); faces.normal.add(smile);
    // 어지러움: > < 눈 + 동그란 입
    for (const sx of [-1, 1]) {
      for (const s of [-1, 1]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.02), this.mats.dark);
        bar.position.set(sx * 0.085 + (sx > 0 ? s * -0.024 : s * 0.024), 0.055 + s * 0.032, fz);
        bar.rotation.z = sx > 0 ? s * 0.72 : -s * 0.72;
        faces.dizzy.add(bar);
      }
    }
    const oMouth = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), this.mats.dark);
    oMouth.scale.set(1, 1.25, 0.3); oMouth.position.set(0, -0.075, fz - 0.008); faces.dizzy.add(oMouth);
    // 기절: X X 눈 + 큰 벌린 입
    for (const sx of [-1, 1]) {
      for (const r of [0.785, -0.785]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.022, 0.022), this.mats.dark);
        bar.position.set(sx * 0.085, 0.055, fz);
        bar.rotation.z = r;
        faces.ko.add(bar);
      }
    }
    const bigMouth = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), this.mats.dark);
    bigMouth.scale.set(1.05, 1.3, 0.32); bigMouth.position.set(0, -0.085, fz - 0.01); faces.ko.add(bigMouth);
    this.faces = faces;
    this.face = null;
    this.setFace('normal');
    // 로봇은 기본 표정이 바이저라 일반 얼굴 숨김
    if (id === 'robot') { faces.normal.visible = false; faces.dizzy.visible = false; faces.ko.visible = false; this.robotFace = true; }

    // ── 팔다리 ──
    const limbDefs = [
      ['armL_u', 'shoulderL', 'elbowL', 0.078, 0.205, 0.26], ['armL_f', 'elbowL', 'handL', 0.07, 0.16, 0.19],
      ['armR_u', 'shoulderR', 'elbowR', 0.078, 0.205, 0.26], ['armR_f', 'elbowR', 'handR', 0.07, 0.16, 0.19],
      ['legL_u', 'hipL', 'kneeL', 0.098, 0.19, 0.27], ['legL_f', 'kneeL', 'footL', 0.084, 0.185, 0.27],
      ['legR_u', 'hipR', 'kneeR', 0.098, 0.19, 0.27], ['legR_f', 'kneeR', 'footR', 0.084, 0.185, 0.27],
    ];
    this.limbs = {};
    for (const [key, a, b, rad, mid, _] of limbDefs) {
      const mesh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(rad * R, mid, 5, 12), this.mats.body));
      add(mesh);
      this.limbs[key] = { mesh, a, b };
    }
    // 관절 (어깨/무릎/엉덩이) + 손 + 발
    const jointDefs = [
      ['shoulderL', 0.108, 'pad'], ['shoulderR', 0.108, 'pad'],
      ['elbowL', 0.084, 'joint'], ['elbowR', 0.084, 'joint'],
      ['hipL', 0.115, 'joint'], ['hipR', 0.115, 'joint'],
      ['kneeL', 0.098, 'pad'], ['kneeR', 0.098, 'pad'],
    ];
    this.joints = {};
    for (const [name, r, mk] of jointDefs) {
      const m = cast(new THREE.Mesh(new THREE.SphereGeometry(r * R, 12, 10), this.mats[mk]));
      add(m); this.joints[name] = m;
    }
    this.hands = {};
    for (const name of ['handL', 'handR']) {
      const m = cast(new THREE.Mesh(new THREE.SphereGeometry(0.1 * R, 14, 12), this.mats.pad));
      m.scale.set(0.92, 1.0, 1.05);
      add(m); this.hands[name] = m;
    }
    this.feet = {};
    for (const name of ['footL', 'footR']) {
      const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.088 * R, 0.12, 4, 10), this.mats.pad));
      m.quaternion.setFromUnitVectors(Y_AXIS, new THREE.Vector3(0, 0.15, 1).normalize());
      add(m); this.feet[name] = m;
    }
    // 로봇 장갑 숄더패드
    if (id === 'robot') {
      for (const sx of [-1, 1]) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.18), this.mats.pad);
        pad.position.set(sx * 0.035, 0.05, 0);
        this.joints[sx < 0 ? 'shoulderL' : 'shoulderR'].add(pad);
      }
    }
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
    if (this.robotFace) {
      const on = !frozen && flash < 0.3;
      if (this.coreMesh) this.coreMesh.material.color.setHex(frozen ? 0xa9e6ff : 0x67f0ff);
    }
  }

  // 물리 노드 → 3D 파츠 동기화
  sync(rd) {
    const N = (name) => rd.node(name);
    const pelvis = N('pelvis'), chest = N('chest'), neck = N('neck'), head = N('head');
    const sL = N('shoulderL'), sR = N('shoulderR');
    // 몸통 기저 (오른쪽/위/앞)
    _v1.set(chest.x - pelvis.x, chest.y - pelvis.y, chest.z - pelvis.z).normalize(); // up
    _v2.set(sR.x - sL.x, sR.y - sL.y, sR.z - sL.z).normalize(); // right
    _v3.crossVectors(_v2, _v1).normalize(); // forward
    _v2.crossVectors(_v1, _v3).normalize();
    _m1.makeBasis(_v2, _v1, _v3);
    _q1.setFromRotationMatrix(_m1);
    const baseQ = _q1;

    // torso
    this.torso.position.set((pelvis.x + chest.x) / 2, (pelvis.y + chest.y) / 2, (pelvis.z + chest.z) / 2);
    this.torso.quaternion.copy(baseQ);
    // pelvis
    this.pelvis.position.set(pelvis.x, pelvis.y, pelvis.z);
    this.pelvis.quaternion.copy(baseQ);
    // neck
    this.neck.position.set(neck.x, neck.y, neck.z);
    this.neck.quaternion.copy(baseQ);
    // head
    this.headGroup.position.set(head.x, head.y, head.z);
    this.headGroup.quaternion.copy(baseQ);

    // 팔다리 캡슐: A→B
    const seg = (obj, a, b) => {
      obj.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      _v1.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const l = _v1.length() || 1e-4;
      _v1.multiplyScalar(1 / l);
      obj.quaternion.setFromUnitVectors(Y_AXIS, _v1);
    };
    for (const k of Object.keys(this.limbs)) {
      const L = this.limbs[k];
      seg(L.mesh, N(L.a), N(L.b));
    }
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
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
  }
}

// ── 1인칭 도구 뷰모델 ────────────────────────────────────────
function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.45, metalness: o.metal ?? 0.3, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1 });
}

export class ViewModel {
  constructor(camera) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.position.set(0.46, -0.36, -0.98);
    this.root.scale.setScalar(0.82);
    camera.add(this.root);
    this.models = {};
    this.tool = null;
    this.anim = null; // {type, t, dur}
    this.time = 0;
    this.hidden = false;
    this.build();
    this.setLayout(camera.aspect || 1.6);

    // 스윙 궤적 아크
    const arcGeo = new THREE.RingGeometry(0.74, 0.9, 24, 1, 0, 1.2);
    this.arcMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
    this.arc = new THREE.Mesh(arcGeo, this.arcMat);
    this.arc.position.set(0.26, -0.2, -1.16);
    this.arc.visible = false; this.arc.renderOrder = 20;
    camera.add(this.arc);
    this.arcAnim = null;

    // 총구 불꽃 스프라이트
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
    // 세로 화면(폰)에서는 도구를 좀 더 안쪽으로
    if (aspect < 0.92) this.root.position.set(0.32, -0.31, -0.94);
    else if (aspect < 1.35) this.root.position.set(0.4, -0.34, -0.97);
    else this.root.position.set(0.5, -0.37, -1.0);
    this.basePos = this.root.position.clone();
  }

  _add(id, group) {
    group.visible = false;
    this.root.add(group);
    this.models[id] = group;
  }

  build() {
    const M = { wood: mat(0x9a6634, { rough: 0.75, metal: 0.05 }), steel: mat(0xb9c2cc, { rough: 0.3, metal: 0.85 }), dark: mat(0x2a2f3a, { rough: 0.5, metal: 0.5 }), red: mat(0xe63946, { rough: 0.4, metal: 0.2 }), orange: mat(0xff8c1a, { rough: 0.4, metal: 0.2 }), yellow: mat(0xffd23f, { rough: 0.4, metal: 0.15 }), cyan: mat(0x5fe0ff, { rough: 0.25, metal: 0.2, emissive: 0x1b6f86, emissiveIntensity: 0.8 }), green: mat(0x557a3a, { rough: 0.55, metal: 0.2 }), purple: mat(0x8b5cf6, { rough: 0.3, metal: 0.4, emissive: 0x3b1d8f, emissiveIntensity: 0.8 }), white: mat(0xf2f5f9, { rough: 0.35, metal: 0.1 }), gold: mat(0xffd24a, { rough: 0.25, metal: 0.85, emissive: 0x5a3d00, emissiveIntensity: 0.5 }), black: mat(0x14161c, { rough: 0.35, metal: 0.6 }) };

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
      g.rotation.set(0.15, 0.25, 0.1);
      this._add('grab', g);
    }
    // 👊 펀치 — 복싱 글러브
    {
      const g = new THREE.Group();
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), M.red); glove.scale.set(1.0, 0.92, 1.22); g.add(glove);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.06, 4, 8), M.red); thumb.position.set(-0.1, -0.035, -0.02); thumb.rotation.z = 0.6; g.add(thumb);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 14), M.white); cuff.position.set(0, 0, 0.16); cuff.rotation.x = Math.PI / 2; g.add(cuff);
      g.rotation.set(0.1, 0.2, -0.1);
      this._add('punch', g);
    }
    // 🔨 망치
    {
      const g = new THREE.Group();
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.78, 12), M.wood); handle.position.set(0, 0.14, 0); g.add(handle);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.2, 12), M.dark); grip.position.set(0, -0.14, 0); g.add(grip);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.14, 0.34), M.steel); head.position.set(0, 0.52, 0); g.add(head);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.05, 0.1), M.dark); band.position.set(0, 0.52, 0); g.add(band);
      g.rotation.set(0.55, 0.15, -0.35);
      this._add('hammer', g);
    }
    // ⚾ 배트
    {
      const g = new THREE.Group();
      const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.024, 0.86, 14), M.wood); bat.position.set(0, 0.2, 0); g.add(bat);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.dark); knob.position.set(0, -0.24, 0); g.add(knob);
      const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.2, 12), M.dark); tape.position.set(0, -0.1, 0); g.add(tape);
      g.rotation.set(0.5, 0.2, -0.5);
      this._add('bat', g);
    }
    // 🔪 수리검 (손에 쥔 손가락 사이 4각 별)
    {
      const g = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 4), M.steel);
        blade.rotation.z = (i * Math.PI) / 2; blade.position.set(Math.cos(i * Math.PI / 2 + Math.PI / 2) * 0.1, Math.sin(i * Math.PI / 2 + Math.PI / 2) * 0.1, 0);
        blade.rotation.set(0, 0, -(i * Math.PI) / 2);
        blade.position.set(Math.cos((i * Math.PI) / 2) * 0.1, Math.sin((i * Math.PI) / 2) * 0.1, 0);
        g.add(blade);
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), M.dark); hub.rotation.x = Math.PI / 2; g.add(hub);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), M.white); hand.scale.set(1, 0.8, 1.1); hand.position.set(0, 0, 0.09); g.add(hand);
      g.rotation.set(0.05, 0.35, 0.15);
      this._add('shuriken', g);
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
      g.rotation.set(0.02, 0.08, 0);
      g.position.set(0.0, 0.08, 0.05);
      this._add('gun', g);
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
      g.rotation.set(0.03, 0.08, 0.05);
      g.position.set(0.02, 0.05, 0.02);
      this._add('rocket', g);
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
      g.rotation.set(0.02, 0.12, 0.02);
      g.position.set(0.02, 0.1, 0.0);
      this._add('taser', g);
    }
    // 🧊 냉동 광선
    {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.22, 4, 12), M.white); body.rotation.x = Math.PI / 2; body.position.set(0, 0, 0.04); g.add(body);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 12), M.cyan); tank.rotation.x = Math.PI / 2; tank.position.set(0, 0.085, 0.06); g.add(tank);
      const nozzle = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.02, 8, 18), new THREE.MeshBasicMaterial({ color: 0x9fe8ff })); nozzle.position.set(0, 0, -0.24); g.add(nozzle);
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.062, 0.12, 14, 1, true), M.cyan); cone.rotation.x = Math.PI / 2; cone.position.set(0, 0, -0.28); g.add(cone);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.07), M.dark); grip.position.set(0, -0.1, 0.12); grip.rotation.x = -0.22; g.add(grip);
      g.rotation.set(0.02, 0.1, 0.02);
      g.position.set(0.02, 0.1, 0.0);
      this._add('freeze', g);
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
      g.rotation.set(0.02, 0.1, 0.02);
      g.position.set(0.02, 0.08, 0.02);
      this._add('flame', g);
    }
    // 💣 폭탄 (손에 쥔 수류탄)
    {
      const g = new THREE.Group();
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), M.white); hand.scale.set(1, 0.85, 1.15); g.add(hand);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 12), M.green); ball.position.set(0, 0.08, -0.06); g.add(ball);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), M.steel); cap.position.set(0, 0.18, -0.06); g.add(cap);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.11, 0.03), M.steel); lever.position.set(0.028, 0.14, -0.02); lever.rotation.x = 0.4; g.add(lever);
      g.rotation.set(0.08, 0.2, 0.05);
      this._add('bomb', g);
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
      g.rotation.set(0.1, 0.2, 0.05);
      this._add('dynamite', g);
    }
    // 🌀 블랙홀 (손바닥 위 특이점)
    {
      const g = new THREE.Group();
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), M.white); hand.scale.set(1.1, 0.6, 1.2); hand.position.set(0, -0.1, 0.06); g.add(hand);
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 14), new THREE.MeshBasicMaterial({ color: 0x05020d })); orb.position.set(0, 0.06, -0.08); g.add(orb);
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 8, 28), new THREE.MeshBasicMaterial({ color: 0xb388ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })); ring1.position.copy(orb.position); ring1.rotation.x = 1.2; g.add(ring1);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.01, 8, 28), new THREE.MeshBasicMaterial({ color: 0x6cc6ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); ring2.position.copy(orb.position); ring2.rotation.x = 1.2; g.add(ring2);
      g.userData.spin = [ring1, ring2];
      g.rotation.set(0.05, 0.2, 0.02);
      this._add('blackhole', g);
    }
    // ☄️ 운석 (조종기)
    {
      const g = new THREE.Group();
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), M.white); hand.scale.set(1, 0.85, 1.15); g.add(hand);
      const dev = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.2), M.dark); dev.position.set(0, 0.06, -0.05); g.add(dev);
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), M.red); btn.position.set(0, 0.105, -0.05); g.add(btn);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6), M.steel); ant.position.set(0.04, 0.15, 0.02); g.add(ant);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff8c42 })); led.position.set(0.04, 0.225, 0.02); g.add(led);
      g.rotation.set(0.1, 0.25, 0.05);
      this._add('meteor', g);
    }
  }

  setTool(id) {
    this.tool = id;
    for (const k of Object.keys(this.models)) this.models[k].visible = (k === id);
    this.anim = null;
    this.root.visible = !!this.models[id];
    if (this.models[id]) this.models[id].visible = true;
    // 도구별 기본 자세 미세 조정
    if (this.models[id]) { this.models[id].position.set(0, 0, 0); this.models[id].rotation.set(0, 0, 0); }
    this._baseRot = { grab: [0.15, 0.25, 0.1], punch: [0.1, 0.2, -0.1], hammer: [0.55, 0.15, -0.35], bat: [0.5, 0.2, -0.5], shuriken: [0.05, 0.35, 0.15], gun: [0.02, 0.08, 0], rocket: [0.03, 0.08, 0.05], taser: [0.02, 0.12, 0.02], freeze: [0.02, 0.1, 0.02], flame: [0.02, 0.1, 0.02], bomb: [0.08, 0.2, 0.05], dynamite: [0.1, 0.2, 0.05], blackhole: [0.05, 0.2, 0.02], meteor: [0.1, 0.25, 0.05] }[id] || [0, 0, 0];
  }

  // 애니메이션 트리거
  trigger(type) {
    const dur = { swing: 0.24, chop: 0.32, sweep: 0.28, recoil: 0.26, launch: 0.34, throw: 0.3, place: 0.22, cast: 0.32 }[type] || 0.25;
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

  // 도구 끝(총구)의 월드 좌표
  muzzleWorld(out = new THREE.Vector3()) {
    const m = this.models[this.tool];
    if (!m) return this.camera.getWorldPosition(out);
    out.set(0, 0.05, -0.45);
    return m.localToWorld(out);
  }

  update(dt, { firing = false, dragging = false } = {}) {
    this.time += dt;
    const m = this.models[this.tool];
    if (!m) return;
    const base = this.basePos;
    const bobX = Math.sin(this.time * 1.7) * 0.008;
    const bobY = Math.sin(this.time * 2.3) * 0.01;
    const breathe = firing ? 0.004 : 0;
    this.root.position.set(base.x + bobX + (Math.random() - 0.5) * breathe * 3, base.y + bobY + (Math.random() - 0.5) * breathe * 3, base.z);
    if (this.hideT > 0) { this.hideT -= dt; m.visible = this.hideT <= 0; }

    let rot = [...this._baseRot];
    let pos = [0, 0, 0];
    let scale = 1;
    const baseRot = this._baseRot;
    if (this.anim) {
      const A = this.anim;
      A.t += dt;
      const k = Math.min(1, A.t / A.dur);
      if (A.t >= A.dur) this.anim = null;
      const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
      const e = ease(k);
      const strike = k < 0.38 ? k / 0.38 : 1 - (k - 0.38) / 0.62; // 빠른 타격 → 천천히 복귀
      if (A.type === 'swing') {
        pos[2] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.34;
        pos[1] += Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.04;
        rot[0] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.5;
        rot[1] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.25;
      } else if (A.type === 'chop') {
        // 망치: 위로 들었다가 내려찍기
        if (k < 0.36) { const w = k / 0.36; rot[0] = baseRot[0] - w * 1.0; pos[1] += w * 0.16; pos[2] += w * 0.08; }
        else { const s = (k - 0.36) / 0.64; const d = Math.sin(Math.pow(1 - s, 1.6) * Math.PI * 0.5); rot[0] = baseRot[0] - 1.0 + d * 2.05; pos[1] += 0.16 * (1 - Math.min(1, s * 3)); pos[2] -= Math.min(1, s * 3) * 0.18; }
      } else if (A.type === 'sweep') {
        // 배트: 옆에서 휘둘러 가로 베기
        const sw = k < 0.34 ? -k / 0.34 : 1 - (k - 0.34) / 0.66;
        rot[2] = baseRot[2] - sw * 1.35;
        rot[1] = baseRot[1] - sw * 0.9;
        pos[0] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.22;
        pos[2] -= Math.sin(Math.min(1, k / 0.5) * Math.PI) * 0.14;
      } else if (A.type === 'recoil') {
        const r = Math.pow(1 - k, 2.2);
        pos[2] += r * 0.14; pos[1] += r * 0.045; rot[0] -= r * 0.26; rot[2] += r * 0.08;
      } else if (A.type === 'launch') {
        const r = Math.pow(1 - k, 2.0);
        pos[2] += r * 0.26; pos[1] += r * 0.08; rot[0] -= r * 0.35; rot[2] += r * 0.12;
      } else if (A.type === 'throw') {
        const s = Math.sin(Math.min(1, k / 0.52) * Math.PI);
        pos[2] -= s * 0.3; pos[1] += s * 0.2; rot[0] -= s * 0.7; rot[2] += s * 0.3;
      } else if (A.type === 'place') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[1] -= s * 0.1; pos[2] -= s * 0.12; rot[0] += s * 0.3;
      } else if (A.type === 'cast') {
        const s = Math.sin(Math.min(1, k / 0.5) * Math.PI);
        pos[1] += s * 0.14; rot[0] -= s * 0.45; rot[2] -= s * 0.2;
        scale = 1 + s * 0.12;
      }
    }
    if (this.tool === 'blackhole' && m.userData.spin) {
      m.userData.spin[0].rotation.z += dt * 6; m.userData.spin[1].rotation.z -= dt * 4;
    }
    if (this.tool === 'shuriken' && m.children[0]) m.rotation.z += dt * 0.8;
    m.rotation.set(rot[0], rot[1], rot[2]);
    if (this.tool !== 'gun' && this.tool !== 'rocket' && this.tool !== 'taser' && this.tool !== 'freeze' && this.tool !== 'flame') m.position.set(pos[0], pos[1], pos[2]);
    else m.position.set((this.tool === 'gun' ? 0 : 0.02) + pos[0], (this.tool === 'gun' ? 0.08 : 0.08) + pos[1], (this.tool === 'gun' ? 0.05 : 0.02) + pos[2]);
    m.scale.setScalar(scale);
    if (dragging) { m.rotation.x += Math.sin(this.time * 20) * 0.03; }

    // 머즐 플래시
    if (this._flashT > 0) {
      this._flashT -= dt;
      const t = Math.max(0, this._flashT / 0.07);
      this.muzzleSprite.material.opacity = t;
      this.muzzleSprite.scale.setScalar(0.45 + (1 - t) * 0.6);
      if (this._flashT <= 0) this.muzzleSprite.visible = false;
    }
    // 스윙 아크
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
