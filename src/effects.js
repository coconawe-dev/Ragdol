// effects.js — 고퀄리티 3D VFX: 파티클(스파크·불꽃·연기), 충격파 링, 섬광, 데칼, 번개, 블랙홀, 폭발
import * as THREE from '../vendor/three.module.js';

// ── 절차적 텍스처 ───────────────────────────────────────────
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGlowTex() {
  return canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
}

function makeStarTex() {
  return canvasTex(128, (g, s) => {
    g.translate(s / 2, s / 2);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, s / 2, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      g.save(); g.rotate((i * Math.PI) / 4 + (i % 2 ? Math.PI / 8 : 0));
      const len = i % 2 ? s * 0.44 : s * 0.6;
      const w = i % 2 ? 3 : 5;
      const lg = g.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, len, w, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  });
}

function makeSmokeTex() {
  return canvasTex(128, (g, s) => {
    // 부드러운 구름 덩어리
    g.clearRect(0, 0, s, s);
    for (let i = 0; i < 14; i++) {
      const x = s * (0.25 + Math.random() * 0.5), y = s * (0.25 + Math.random() * 0.5);
      const r = s * (0.16 + Math.random() * 0.2);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.5)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  });
}

function makeScorchTex() {
  return canvasTex(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    const cx = s / 2;
    const gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
    gr.addColorStop(0, 'rgba(12,10,8,0.92)');
    gr.addColorStop(0.35, 'rgba(18,14,10,0.78)');
    gr.addColorStop(0.68, 'rgba(25,20,15,0.36)');
    gr.addColorStop(1, 'rgba(30,25,20,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, cx, 0, Math.PI * 2); g.fill();
    // 방사형 그을음 줄기
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
      const len = s * (0.3 + Math.random() * 0.2);
      const lg = g.createLinearGradient(cx, cx, cx + Math.cos(a) * len, cx + Math.sin(a) * len);
      lg.addColorStop(0, 'rgba(8,6,5,0.75)');
      lg.addColorStop(1, 'rgba(8,6,5,0)');
      g.strokeStyle = lg; g.lineWidth = 3 + Math.random() * 7;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * s * 0.1, cx + Math.sin(a) * s * 0.1);
      g.lineTo(cx + Math.cos(a) * len, cx + Math.sin(a) * len); g.stroke();
    }
  });
}

// ── 포인트 파티클 풀 (가산/일반 블렌딩) ─────────────────────
const PARTICLE_VS = `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor; vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(aSize * uScale / max(0.4, -mv.z), 700.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const PARTICLE_FS_SOFT = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    float a = smoothstep(0.5, 0.06, d);
    a = a * a * (3.0 - 2.0 * a);
    if (a * vAlpha < 0.003) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
  }
`;
const PARTICLE_FS_CORE = `
  varying vec3 vColor; varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    float core = smoothstep(0.5, 0.0, d);
    float a = pow(core, 2.2) * vAlpha;
    gl_FragColor = vec4(vColor + vec3(0.35) * pow(core, 6.0), a);
  }
`;

class ParticlePool {
  constructor(scene, max, { additive = true, soft = true } = {}) {
    this.max = max;
    this.list = [];
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.siz = new Float32Array(max);
    this.alp = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1));
    geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS,
      fragmentShader: soft ? PARTICLE_FS_SOFT : PARTICLE_FS_CORE,
      uniforms: { uScale: { value: 800 } },
      transparent: true, depthWrite: false, depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 10;
    scene.add(this.points);
    this.geo = geo;
    this.soft = soft;
    this.additive = additive;
  }

  spawn(p) {
    if (this.list.length >= this.max) {
      // 가장 오래된 것 교체
      this.list.shift();
    }
    p.age = 0;
    this.list.push(p);
  }

  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) { L[i] = L[L.length - 1]; L.pop(); continue; }
      if (p.vortex) {
        // 블랙홀: 각속도 회전하며 반경 감소
        p.angle += p.spin * dt * (0.3 + 1.6 / (p.rad + 0.3));
        p.rad -= p.pull * dt;
        p.h += p.rise * dt;
        if (p.rad <= 0.12) { L[i] = L[L.length - 1]; L.pop(); continue; }
        p.x = p.cx + Math.cos(p.angle) * p.rad;
        p.z = p.cz + Math.sin(p.angle) * p.rad;
        p.y = p.cy + p.h;
      } else {
        if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
        p.vy -= (p.gravity || 0) * dt;
        if (p.vortexPull) {
          const q = p.vortexPull;
          const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
          const d = Math.hypot(dx, dy, dz) + 0.4;
          const f = q.strength / (d * d);
          p.vx += (dx / d) * f * dt; p.vy += (dy / d) * f * dt; p.vz += (dz / d) * f * dt;
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.bounce !== undefined && p.y < p.r) {
          p.y = p.r;
          if (p.vy < 0) p.vy = -p.vy * p.bounce;
          p.vx *= 0.7; p.vz *= 0.7;
          if (Math.abs(p.vy) < 0.4) p.vy = 0;
        }
        if (p.wall) {
          if (p.x < -p.wall || p.x > p.wall) { p.vx = -p.vx * 0.5; p.x = Math.max(-p.wall, Math.min(p.wall, p.x)); }
          if (p.z < -p.wall || p.z > p.wall) { p.vz = -p.vz * 0.5; p.z = Math.max(-p.wall, Math.min(p.wall, p.z)); }
        }
      }
      if (p.inward) {
        // 빛이 블랙홀로 빨려들며 나선
        const q = p.inward;
        const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
        const d = Math.hypot(dx, dy, dz) + 0.2;
        const pull = q.strength / (d * 0.8 + 0.4);
        p.vx += (dx / d) * pull * dt - (dz / d) * q.swirl * dt;
        p.vy += (dy / d) * pull * dt;
        p.vz += (dz / d) * pull * dt + (dx / d) * q.swirl * dt;
      }
    }
    // 버퍼 채우기
    const n = L.length;
    const pos = this.pos, col = this.col, siz = this.siz, alp = this.alp;
    for (let i = 0; i < n; i++) {
      const p = L[i];
      const t = p.age / p.life;
      const e = p.ease === 'in' ? t * t : p.ease === 'out' ? 1 - (1 - t) * (1 - t) : t;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      const cr = p.c0[0] + (p.c1[0] - p.c0[0]) * e;
      const cg = p.c0[1] + (p.c1[1] - p.c0[1]) * e;
      const cb = p.c0[2] + (p.c1[2] - p.c0[2]) * e;
      // 페이드: 앞 15% 등장, 뒤 40% 사라짐
      const fadeIn = p.fadeIn ? Math.min(1, t / p.fadeIn) : 1;
      const fadeOut = Math.min(1, (1 - t) / (p.fadeOut || 0.45));
      const a = (p.alpha ?? 1) * fadeIn * Math.max(0, Math.min(1, fadeOut));
      col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
      siz[i] = p.s0 + (p.s1 - p.s0) * e;
      alp[i] = a;
    }
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  clear() { this.list.length = 0; this.geo.setDrawRange(0, 0); }
}

// ── 인스턴스 파편 (상자) / 코인 ─────────────────────────────
class DebrisPool {
  constructor(scene, max, geometry, material) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.count = 0;
    this.list = [];
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    scene.add(this.mesh);
  }
  spawn(p) { if (this.list.length >= this.max) this.list.shift(); p.age = 0; this.list.push(p); }
  update(dt, floorY = 0) {
    const L = this.list, d = this.dummy;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.age += dt;
      if (p.age >= p.life) { L[i] = L[L.length - 1]; L.pop(); continue; }
      p.vy -= (p.gravity ?? 18) * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
      if (p.homing) {
        const q = p.homing; const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
        const dd = Math.hypot(dx, dy, dz) + 0.2; const f = q.strength / dd;
        p.vx += (dx / dd) * f * dt; p.vy += (dy / dd) * f * dt; p.vz += (dz / dd) * f * dt;
        if (dd < 0.35) { p.age = p.life; continue; }
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.vrx * dt; p.ry += p.vry * dt; p.rz += p.vrz * dt;
      const r = p.size * 0.5;
      if (p.y < floorY + r) {
        p.y = floorY + r;
        if (p.vy < 0) p.vy = -p.vy * (p.bounce ?? 0.42);
        p.vx *= 0.74; p.vz *= 0.74;
        p.vrx *= 0.6; p.vrz *= 0.6;
        if (Math.abs(p.vy) < 0.5) { p.vy = 0; p.vrx = 0; p.vrz = 0; p.vry *= 0.5; }
      }
      if (p.walls) {
        const hx = p.walls.halfX - r, hz = p.walls.halfZ - r;
        if (p.x < -hx) { p.x = -hx; p.vx = -p.vx * 0.5; } else if (p.x > hx) { p.x = hx; p.vx = -p.vx * 0.5; }
        if (p.z < -hz) { p.z = -hz; p.vz = -p.vz * 0.5; } else if (p.z > hz) { p.z = hz; p.vz = -p.vz * 0.5; }
      }
    }
    const n = Math.min(L.length, this.max);
    for (let i = 0; i < n; i++) {
      const p = L[i];
      const t = p.age / p.life;
      let sc = p.size;
      if (p.fadeFrom !== undefined) sc *= Math.max(0, Math.min(1, (1 - t) / p.fadeFrom));
      if (p.grow) sc *= 1 + (p.grow - 1) * Math.min(1, t * 3);
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(p.rx, p.ry, p.rz);
      d.scale.set(sc * (p.sx ?? 1), sc * (p.sy ?? 1), sc * (p.sz ?? 1));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      if (p.color !== undefined) { this.color.setHex(p.color); this.mesh.setColorAt(i, this.color); }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() { this.list.length = 0; this.mesh.count = 0; }
}

// ── VFX 매니저 ───────────────────────────────────────────────
export class Vfx {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.glowTex = makeGlowTex();
    this.starTex = makeStarTex();
    this.smokeTex = makeSmokeTex();
    this.scorchTex = makeScorchTex();

    this.sparks = new ParticlePool(scene, 1100, { additive: true, soft: false });
    this.soft = new ParticlePool(scene, 700, { additive: true, soft: true });
    this.smoke = new ParticlePool(scene, 620, { additive: false, soft: true });

    this.debris = new DebrisPool(
      scene, 240,
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 })
    );
    this.coins = new DebrisPool(
      scene, 90,
      new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.8, roughness: 0.22, emissive: 0x6b4a00, emissiveIntensity: 0.5 })
    );

    // 충격파 링 풀
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.875, 1.0, 56, 1);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false; m.renderOrder = 11; m.frustumCulled = false;
      scene.add(m);
      this.rings.push({ mesh: m, active: false });
    }
    // 3인칭 근접 스윙 궤적 아크 풀
    this.arcs = [];
    const swingArcGeo = new THREE.RingGeometry(0.6, 1.0, 26, 1, 0, 2.05);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(swingArcGeo, mat);
      m.visible = false; m.renderOrder = 12; m.frustumCulled = false;
      scene.add(m);
      this.arcs.push({ mesh: m, active: false, age: 0, dur: 0.2, yaw: 0, tilt: 0, r0: 0.7, r1: 1.7, spin: 1, peak: 0.85 });
    }
    // 섬광 스프라이트 풀
    this.flashes = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true });
      const s = new THREE.Sprite(mat);
      s.visible = false; s.renderOrder = 13;
      scene.add(s);
      this.flashes.push({ sprite: s, active: false });
    }
    // 별 모양 히트 플래시
    this.stars = [];
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.starTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.visible = false; s.renderOrder = 14;
      scene.add(s);
      this.stars.push({ sprite: s, active: false });
    }
    // 포인트 라이트 풀 — 항상 visible (개수 고정: 셰이더 재컴파일 방지), 강도만 조절
    this.lights = [];
    for (let i = 0; i < 5; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 12, 1.8);
      l.visible = true; scene.add(l);
      this.lights.push({ light: l, active: false, age: 0, life: 0, peak: 0 });
    }
    this._holdLight = this.lights[4];
    // 데칼 풀 (바닥 그을림)
    this.decals = [];
    const decalGeo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const m = new THREE.Mesh(decalGeo, mat);
      m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2;
      scene.add(m);
      this.decals.push({ mesh: m, active: false, age: 0, life: 0, peak: 0 });
    }
    // 라인(트레이서/번개 아크) 풀
    this.lines = [];
    for (let i = 0; i < 12; i++) {
      const geo = new THREE.BufferGeometry();
      const MAXP = 26;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.visible = false; line.frustumCulled = false; line.renderOrder = 15;
      scene.add(line);
      this.lines.push({ line, geo, mat, active: false, age: 0, life: 0, peak: 0, persistent: false, tag: null });
    }
    // 빔 메시 (냉동/광선)
    this.beams = [];
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true);
      geo.translate(0, 0.5, 0); // 중심을 밑면→위쪽으로
      // 0번 빔: 밝은 바탕에서도 보이도록 일반 블렌딩의 하늘색 몸체, 1번 빔: 가산(빛나는 코어)
      const mat = new THREE.MeshBasicMaterial({ color: 0x7fdcff, transparent: true, opacity: 0, blending: i === 0 ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false; m.frustumCulled = false; m.renderOrder = 11;
      scene.add(m);
      this.beams.push({ mesh: m, mat, active: false });
    }
    this.vortexes = [];
    this.floorY = 0;
    this.shakeListeners = [];
    this._up = new THREE.Vector3(0, 1, 0);
    this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._v3 = new THREE.Vector3();
    this._q1 = new THREE.Quaternion();
    this.setPointScale();
  }

  setPointScale() {
    const h = this.renderer.domElement.height || 800;
    const fov = (this.camera.fov * Math.PI) / 180;
    const scale = h / (2 * Math.tan(fov / 2));
    this.sparks.mat.uniforms.uScale.value = scale;
    this.soft.mat.uniforms.uScale.value = scale;
    this.smoke.mat.uniforms.uScale.value = scale;
  }

  clearAll() {
    this.sparks.clear(); this.soft.clear(); this.smoke.clear();
    this.debris.clear(); this.coins.clear();
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const a of this.arcs) { a.active = false; a.mesh.visible = false; }
    for (const f of this.flashes) { f.active = false; f.sprite.visible = false; }
    for (const s of this.stars) { s.active = false; s.sprite.visible = false; }
    for (const l of this.lights) { l.active = false; l.light.intensity = 0; l.light.visible = true; }
    this._holdLight.owner = null;
    for (const d of this.decals) { d.active = false; d.mesh.visible = false; }
    for (const ln of this.lines) { if (!ln.persistent) { ln.active = false; ln.line.visible = false; } }
    for (const b of this.beams) { b.active = false; b.mesh.visible = false; }
    for (const v of this.vortexes) v.dispose();
    this.vortexes.length = 0;
  }

  // ── 기본 빌딩 블록 ─────────────────────────────────────────
  ring(pos, o = {}) {
    const r = this.rings.find((x) => !x.active) || this.rings[0];
    r.active = true; r.age = 0;
    r.from = o.from ?? 0.2; r.to = o.to ?? 2.2; r.dur = o.dur ?? 0.42;
    r.billboard = o.billboard !== false; // 기본: 카메라 향한 링
    r.mesh.visible = true;
    r.mesh.position.set(pos.x, pos.y, pos.z);
    r.mesh.material.color.setHex(o.color ?? 0xffffff);
    r.mesh.material.opacity = 0.9;
    r.ease = o.ease ?? 2.4;
    if (o.floor || o.normal) {
      r.mesh.quaternion.identity();
      if (o.floor) r.mesh.rotation.set(-Math.PI / 2, 0, 0);
      else {
        this._v1.set(o.normal.x, o.normal.y, o.normal.z).normalize();
        this._q1.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this._v1);
        r.mesh.quaternion.copy(this._q1);
      }
    } else {
      r.mesh.lookAt(this.camera.position);
    }
    r.mesh.scale.setScalar(r.from);
    return r;
  }

  flash(pos, o = {}) {
    const pool = o.star ? this.stars : this.flashes;
    const f = pool.find((x) => !x.active) || pool[0];
    f.active = true; f.age = 0;
    f.from = o.from ?? 0.3; f.to = o.to ?? 1.8; f.dur = o.dur ?? 0.22;
    f.sprite.visible = true;
    f.sprite.position.set(pos.x, pos.y, pos.z);
    f.sprite.material.color.setHex(o.color ?? 0xffffff);
    f.sprite.material.opacity = 1;
    f.sprite.material.rotation = o.rot ?? Math.random() * Math.PI * 2;
    f.sprite.scale.setScalar(f.from);
    f.ease = o.ease ?? 2.2;
    f.spin = o.star ? 1.4 : 0;
    return f;
  }

  // 지속 광원 (운석·블랙홀) — 풀의 5번 라이트를 점유
  setHoldLight(pos, color, intensity, distance = 14) {
    const H = this._holdLight;
    H.light.color.setHex(color);
    H.light.position.set(pos.x, pos.y, pos.z);
    H.light.intensity = intensity;
    H.light.distance = distance;
    H.owner = this._holdOwner;
  }
  clearHoldLight(owner) {
    if (owner && this._holdLight.owner !== owner) return;
    this._holdLight.light.intensity = 0;
    this._holdLight.owner = null;
  }

  lightFlash(pos, o = {}) {
    const pool = this.lights.slice(0, 4);
    const L = pool.find((x) => !x.active) || pool[0];
    L.active = true; L.age = 0; L.life = o.dur ?? 0.3; L.peak = o.intensity ?? 40;
    L.light.color.setHex(o.color ?? 0xffaa44);
    L.light.position.set(pos.x, pos.y + 0.2, pos.z);
    L.light.distance = o.distance ?? 14;
    L.light.intensity = L.peak;
    return L;
  }

  decal(pos, radius = 1, opacity = 0.9, life = 16) {
    const d = this.decals.find((x) => !x.active) || this.decals.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    d.active = true; d.age = 0; d.life = life; d.peak = opacity;
    d.mesh.visible = true;
    d.mesh.position.set(pos.x, this.floorY + 0.012 + Math.random() * 0.004, pos.z);
    d.mesh.rotation.z = Math.random() * Math.PI * 2;
    d.mesh.scale.setScalar(radius * 1.25);
    d.mesh.material.opacity = opacity;
    return d;
  }

  tracer(from, to, color = 0xffe9a8, life = 0.08, width = 1) {
    const ln = this.lines.find((x) => !x.active && !x.persistent);
    if (!ln) return null;
    ln.active = true; ln.persistent = false; ln.age = 0; ln.life = life; ln.peak = 1; ln.fadePow = 1;
    ln.line.visible = true;
    ln.mat.color.setHex(color);
    ln.mat.opacity = 0.95;
    const pos = ln.geo.attributes.position.array;
    pos[0] = from.x; pos[1] = from.y; pos[2] = from.z;
    pos[3] = to.x; pos[4] = to.y; pos[5] = to.z;
    ln.geo.setDrawRange(0, 2);
    ln.geo.attributes.position.needsUpdate = true;
    return ln;
  }

  // 지속 번개 아크 (태그별 재사용)
  setArc(tag, pts, color = 0x8fe6ff, opacity = 0.95) {
    let ln = this.lines.find((x) => x.persistent && x.tag === tag);
    if (!ln) {
      ln = this.lines.find((x) => !x.active);
      if (!ln) return;
      ln.persistent = true; ln.tag = tag; ln.active = true;
    }
    ln.line.visible = pts.length >= 2;
    if (pts.length < 2) { ln.mat.opacity = 0; return; }
    ln.mat.color.setHex(color);
    ln.mat.opacity = opacity;
    const arr = ln.geo.attributes.position.array;
    const n = Math.min(pts.length, 26);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = pts[i].x; arr[i * 3 + 1] = pts[i].y; arr[i * 3 + 2] = pts[i].z;
    }
    ln.geo.setDrawRange(0, n);
    ln.geo.attributes.position.needsUpdate = true;
  }
  clearArc(tag) { this.setArc(tag, [], 0xffffff, 0); }

  setBeam(i, from, to, radius, color, opacity) {
    const b = this.beams[i];
    if (!from || !to) { b.active = false; b.mesh.visible = false; return; }
    b.active = true; b.mesh.visible = true;
    this._v1.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const len = this._v1.length() || 0.001;
    this._v1.multiplyScalar(1 / len);
    b.mesh.position.set(from.x, from.y, from.z);
    b._q1 = b._q1 || new THREE.Quaternion();
    b._q1.setFromUnitVectors(this._up, this._v1);
    b.mesh.quaternion.copy(b._q1);
    b.mesh.scale.set(radius * 2, len, radius * 2);
    b.mat.color.setHex(color);
    b.mat.opacity = opacity;
  }

  // ── 파티클 생성 헬퍼 ───────────────────────────────────────
  burst(pos, o = {}) {
    const pool = o.pool === 'smoke' ? this.smoke : o.pool === 'soft' ? this.soft : this.sparks;
    const n = o.count ?? 12;
    const sp = o.speed ?? 6, spVar = o.speedVar ?? 0.6;
    const dir = o.dir;
    for (let i = 0; i < n; i++) {
      let vx, vy, vz;
      const r1 = Math.random() * 2 - 1, r2 = Math.random() * 2 - 1, r3 = Math.random() * 2 - 1;
      const l = Math.hypot(r1, r2, r3) || 1;
      const s = sp * (1 - spVar + Math.random() * spVar * 2);
      vx = (r1 / l) * s; vy = (r2 / l) * s; vz = (r3 / l) * s;
      if (dir) {
        // 원뿔 분산
        const spread = o.spread ?? 0.7;
        vx = (dir.x + (r1 / l) * spread) * s; vy = (dir.y + (r2 / l) * spread) * s; vz = (dir.z + (r3 / l) * spread) * s;
        if (o.upBias) vy += o.upBias;
      }
      const c0 = o.c0 ?? [1, 0.9, 0.5], c1 = o.c1 ?? c0;
      const ox = o.jitter ? (Math.random() - 0.5) * o.jitter : 0;
      const oy = o.jitter ? (Math.random() - 0.5) * o.jitter : 0;
      const oz = o.jitter ? (Math.random() - 0.5) * o.jitter : 0;
      pool.spawn({
        x: pos.x + ox, y: pos.y + oy, z: pos.z + oz,
        vx, vy, vz,
        life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.7),
        s0: (o.size ?? 0.1) * (0.7 + Math.random() * 0.6), s1: (o.sizeEnd ?? o.size ?? 0.1) * (0.7 + Math.random() * 0.6),
        c0, c1: Array.isArray(c1[0]) ? c1[i % c1.length] : c1,
        gravity: o.gravity ?? 8, drag: o.drag ?? 1.5, bounce: o.bounce, r: o.floorR ?? 0.04, wall: o.wall,
        alpha: o.alpha ?? 1, fadeIn: o.fadeIn ?? 0.06, fadeOut: o.fadeOut ?? 0.5, ease: o.ease,
        vortexPull: o.vortexPull, inward: o.inward,
      });
    }
  }

  debrisBurst(pos, o = {}) {
    const n = o.count ?? 6;
    const colors = o.colors ?? [0xcccccc];
    const sp = o.speed ?? 4.5, dir = o.dir, spread = o.spread ?? 0.8;
    for (let i = 0; i < n; i++) {
      const r1 = Math.random() * 2 - 1, r2 = Math.random() * 2 - 1, r3 = Math.random() * 2 - 1;
      const l = Math.hypot(r1, r2, r3) || 1;
      const s = sp * (0.4 + Math.random() * 0.9);
      let vx = (r1 / l) * s, vy = (r2 / l) * s + (o.up ?? 2), vz = (r3 / l) * s;
      if (dir) { vx = (dir.x + (r1 / l) * spread) * s; vy = (dir.y + (r2 / l) * spread) * s + (o.up ?? 2.5); vz = (dir.z + (r3 / l) * spread) * s; }
      const size = (o.size ?? 0.12) * (0.55 + Math.random() * 0.9);
      this.debris.spawn({
        x: pos.x + (Math.random() - 0.5) * 0.15, y: pos.y + (Math.random() - 0.5) * 0.15, z: pos.z + (Math.random() - 0.5) * 0.15,
        vx, vy, vz, rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 18, vry: (Math.random() - 0.5) * 18, vrz: (Math.random() - 0.5) * 18,
        size, sx: 0.5 + Math.random() * 0.8, sy: 0.35 + Math.random() * 1.3, sz: 0.5 + Math.random() * 0.8,
        life: (o.life ?? 2.6) * (0.75 + Math.random() * 0.5), fadeFrom: 0.25,
        color: colors[(Math.random() * colors.length) | 0], gravity: o.gravity ?? 18,
        bounce: o.bounce ?? 0.42, walls: o.walls, sx0: 0,
      });
    }
  }

  coinBurst(pos, o = {}) {
    const n = o.count ?? 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2.2 + Math.random() * 3.2;
      this.coins.spawn({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * sp * 0.7, vy: 4.5 + Math.random() * 4.5, vz: Math.sin(a) * sp * 0.7,
        rx: Math.random() * 3, ry: Math.random() * 3, rz: 0,
        vrx: (Math.random() - 0.5) * 4, vry: (Math.random() - 0.5) * 22, vrz: 0,
        size: 1, life: 1.2 + Math.random() * 0.9, fadeFrom: 0.35, gravity: o.gravity ?? 16, bounce: 0.5,
        color: 0xffd24a, drag: 0.5, sx: 1, sy: 1, sz: 1,
      });
    }
  }

  // ── 복합 이펙트 ─────────────────────────────────────────────
  // 타격 임팩트 (펀치·망치·배트·총·수리검·근접)
  impact(pos, dir, o = {}) {
    const power = o.power ?? 1;
    const pal = o.palette || [1, 0.85, 0.45];
    const p = { x: pos.x, y: pos.y, z: pos.z };
    // 별 모양 섬광
    this.flash(p, { star: true, color: o.starColor ?? 0xfff3c4, from: 0.3 * power, to: 1.35 * power, dur: 0.15 });
    this.flash(p, { color: 0xfff6e2, from: 0.18 * power, to: 0.55 * power, dur: 0.09 });
    // 카메라 향한 충격파 링
    this.ring(p, { color: o.ringColor ?? 0xffe9b0, from: 0.15, to: 1.05 * power, dur: 0.26, billboard: true });
    // 스파크
    this.burst(p, {
      count: Math.round(12 * power), speed: 7 * power, spread: 0.85, dir: dir ? { x: dir.x, y: dir.y + 0.15, z: dir.z } : null,
      c0: pal, c1: [0.9, 0.3, 0.08], life: 0.42, size: 0.085, sizeEnd: 0.02, gravity: 12, drag: 1.4, bounce: 0.35, wall: 5.2, jitter: 0.1, pool: 'sparks',
    });
    // 부드러운 빛무리
    this.burst(p, { count: 5, speed: 2.2, c0: pal, c1: [0.6, 0.15, 0.05], life: 0.28, size: 0.3 * power, sizeEnd: 0.08, gravity: -1, drag: 3, pool: 'soft', jitter: 0.15, alpha: 0.7 });
    // 파편
    if (o.debris !== false) {
      this.debrisBurst(p, { count: Math.round(4 * power) + 1, dir, speed: 5.5 * power, colors: o.debrisColors ?? [0xd9dde3, 0xbfc6cf], size: 0.09 * Math.sqrt(power), spread: 0.8, life: 2.0, up: 2.2 });
    }
    // 먼지
    this.burst(p, { count: 3, speed: 1.4, c0: [0.82, 0.82, 0.85], c1: [0.6, 0.6, 0.64], life: 0.55, size: 0.28, sizeEnd: 0.72, gravity: -0.6, drag: 2.2, alpha: 0.34, pool: 'smoke', jitter: 0.15 });
  }

  // 큰 폭발 (수류탄·다이너마이트·로켓·운석·블랙홀 방출)
  explosion(pos, o = {}) {
    const size = o.size ?? 1;
    const p = { x: pos.x, y: Math.max(pos.y, 0.15), z: pos.z };
    // 1) 섬광 (백색 코어 + 주황 확산)
    this.flash(p, { color: 0xffffff, from: 0.8 * size, to: 4.6 * size, dur: 0.16, ease: 2.6 });
    this.flash(p, { star: true, color: o.starColor ?? 0xffd27a, from: 1.2 * size, to: 7.5 * size, dur: 0.22, ease: 2.4, rot: Math.random() * 3 });
    this.flash(p, { color: 0xff7a1a, from: 0.6 * size, to: 6.4 * size, dur: 0.42, ease: 2.4 });
    // 2) 라이트 플래시
    this.lightFlash(p, { color: 0xffa040, intensity: 70 * size, dur: 0.38, distance: 10 + 8 * size });
    this.lightFlash({ x: p.x, y: p.y + 0.4, z: p.z }, { color: 0xffffff, intensity: 50 * size, dur: 0.14, distance: 8 + 6 * size });
    // 3) 충격파 링 (바닥 + 카메라향 + 지연 2차)
    this.ring({ x: p.x, y: this.floorY + 0.04, z: p.z }, { floor: true, color: o.ringColor ?? 0xffd08a, from: 0.3, to: 3.4 * size, dur: 0.52, ease: 2.6 });
    this.ring({ x: p.x, y: this.floorY + 0.06, z: p.z }, { floor: true, color: 0xfff1d6, from: 0.2, to: 2.2 * size, dur: 0.34, ease: 2.2 });
    this.ring(p, { billboard: true, color: 0xffb055, from: 0.4, to: 2.6 * size, dur: 0.4, ease: 2.8 });
    // 4) 바닥 그을림 데칼
    this.decal(p, 1.0 * size + 0.5, 0.9);
    // 5) 화염구 (밝은 코어 → 주황 → 붉은 검정)
    const fireN = Math.round(26 * size + 8);
    for (let i = 0; i < fireN; i++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * Math.PI * 0.5;
      const sp = (1.6 + Math.random() * 5.4) * size;
      const vx = Math.cos(a) * Math.cos(el) * sp, vz = Math.sin(a) * Math.cos(el) * sp, vy = Math.sin(el) * sp + 1.4 * size;
      const hot = Math.random();
      this.soft.spawn({
        x: p.x + Math.cos(a) * 0.15 * size, y: p.y + Math.random() * 0.3, z: p.z + Math.sin(a) * 0.15 * size,
        vx, vy, vz, life: 0.4 + Math.random() * 0.55, s0: (0.5 + Math.random() * 0.5) * size, s1: (0.06 + Math.random() * 0.12) * size,
        c0: hot > 0.5 ? [1, 0.95, 0.72] : [1, 0.72, 0.28], c1: hot > 0.5 ? [1, 0.32, 0.06] : [0.45, 0.08, 0.02],
        gravity: -2.2, drag: 2.4, alpha: 0.95, fadeIn: 0.05, fadeOut: 0.6, ease: 'out',
      });
    }
    // 6) 불티 (중력 낙하 + 바닥 튕김)
    this.burst(p, {
      count: Math.round(26 * size) + 8, speed: 9 * size, speedVar: 0.7, c0: [1, 0.92, 0.6], c1: [1, 0.3, 0.05],
      life: 0.9 + 0.5 * size, size: 0.1, sizeEnd: 0.02, gravity: 16, drag: 0.9, bounce: 0.4, floorR: 0.03, jitter: 0.3, upBias: 2.5, pool: 'sparks',
    });
    // 7) 검은 연기 플룸
    const smokeN = Math.round(18 * size + 5);
    for (let i = 0; i < smokeN; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 2.4 * size;
      const shade = 0.09 + Math.random() * 0.14;
      this.smoke.spawn({
        x: p.x + Math.cos(a) * 0.3 * size, y: p.y + 0.1 + Math.random() * 0.4, z: p.z + Math.sin(a) * 0.3 * size,
        vx: Math.cos(a) * sp, vy: 1.2 + Math.random() * 2.2 * size, vz: Math.sin(a) * sp,
        life: 1.2 + Math.random() * 1.2, s0: 0.55 * size, s1: (2.0 + Math.random() * 1.4) * size,
        c0: [shade, shade * 0.92, shade * 0.88], c1: [0.28, 0.27, 0.27],
        gravity: -0.9, drag: 1.3, alpha: 0.58, fadeIn: 0.12, fadeOut: 0.55, ease: 'out',
      });
    }
    // 8) 바닥 먼지 파도
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const sp = (2.6 + Math.random() * 1.8) * size;
      this.smoke.spawn({
        x: p.x + Math.cos(a) * 0.3, y: this.floorY + 0.14, z: p.z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * sp, vy: 0.5 + Math.random() * 0.5, vz: Math.sin(a) * sp,
        life: 0.8 + Math.random() * 0.5, s0: 0.3, s1: 1.5 * size, c0: [0.66, 0.63, 0.6], c1: [0.45, 0.43, 0.42],
        gravity: 0, drag: 2.6, alpha: 0.42, fadeIn: 0.08, fadeOut: 0.6, ease: 'out',
      });
    }
    // 9) 그을린 파편
    this.debrisBurst(p, { count: Math.round(9 * size) + 2, speed: 8 * size, colors: [0x3b3330, 0x5a4c42, 0x2b2523], size: 0.11 * size + 0.05, life: 3.0, up: 4.5, spread: 1, gravity: 18, bounce: 0.45 });
  }

  // 얼음 산산조각
  shatterIce(pos, o = {}) {
    const p = { x: pos.x, y: pos.y, z: pos.z };
    this.flash(p, { star: true, color: 0xc9f2ff, from: 0.5, to: 3.2, dur: 0.2 });
    this.flash(p, { color: 0x9fe4ff, from: 0.3, to: 2.4, dur: 0.34 });
    this.ring(p, { billboard: true, color: 0xbfefff, from: 0.2, to: 2.2, dur: 0.38 });
    this.ring({ x: p.x, y: this.floorY + 0.04, z: p.z }, { floor: true, color: 0xc9f2ff, from: 0.2, to: 2.4, dur: 0.45 });
    this.lightFlash(p, { color: 0x9fe4ff, intensity: 36, dur: 0.28 });
    // 얼음 파편 (반투명 하늘색)
    const n = o.count ?? 16;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, el = Math.random() * 1.2;
      const sp = 3.5 + Math.random() * 6;
      this.debris.spawn({
        x: p.x + (Math.random() - 0.5) * 0.4, y: p.y + (Math.random() - 0.5) * 0.4, z: p.z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(a) * Math.cos(el) * sp, vy: Math.sin(el) * sp + 2.5, vz: Math.sin(a) * Math.cos(el) * sp,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        vrx: (Math.random() - 0.5) * 20, vry: (Math.random() - 0.5) * 20, vrz: (Math.random() - 0.5) * 20,
        size: 0.1 + Math.random() * 0.16, sx: 0.4 + Math.random() * 0.7, sy: 1.2 + Math.random() * 1.6, sz: 0.35 + Math.random() * 0.5,
        life: 1.6 + Math.random() * 1.2, fadeFrom: 0.3, color: [0x9fe4ff, 0xcdf3ff, 0x7cc9f0][(Math.random() * 3) | 0],
        gravity: 16, bounce: 0.4, walls: o.walls,
      });
    }
    // 반짝이는 얼음 가루
    this.burst(p, {
      count: 30, speed: 7.5, speedVar: 0.7, c0: [0.85, 0.97, 1], c1: [0.45, 0.78, 1], life: 0.8, size: 0.09, sizeEnd: 0.01,
      gravity: 10, drag: 1.2, bounce: 0.35, floorR: 0.02, jitter: 0.4, pool: 'sparks',
    });
    // 차가운 안개
    this.burst(p, {
      count: 14, speed: 2.4, speedVar: 0.6, c0: [0.82, 0.95, 1], c1: [0.62, 0.8, 0.95], life: 1.1, size: 0.5, sizeEnd: 1.7,
      gravity: 0.6, drag: 2.2, alpha: 0.34, pool: 'smoke', jitter: 0.5, fadeIn: 0.1, fadeOut: 0.6,
    });
  }

  // 얼음 결정 파티클 (냉동 광선 맞을 때)
  frost(pos, dt, o = {}) {
    const n = o.rate ?? 3;
    const c = pos;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      this.sparks.spawn({
        x: c.x + (Math.random() - 0.5) * 0.7, y: c.y + (Math.random() - 0.5) * 0.7, z: c.z + (Math.random() - 0.5) * 0.7,
        vx: Math.cos(a) * (0.6 + Math.random() * 1.6), vy: 0.4 + Math.random() * 1.2, vz: Math.sin(a) * (0.6 + Math.random() * 1.6),
        life: 0.5 + Math.random() * 0.5, s0: 0.05 + Math.random() * 0.07, s1: 0.14 + Math.random() * 0.12,
        c0: [0.85, 0.97, 1], c1: [0.4, 0.75, 1], gravity: 1.8, drag: 2.4, alpha: 0.95, pool: 'sparks',
      });
    }
    if (Math.random() < dt * 24) {
      this.smoke.spawn({
        x: c.x + (Math.random() - 0.5) * 0.7, y: c.y + (Math.random() - 0.5) * 0.6, z: c.z + (Math.random() - 0.5) * 0.7,
        vx: (Math.random() - 0.5) * 0.6, vy: 0.4, vz: (Math.random() - 0.5) * 0.6,
        life: 0.7, s0: 0.3, s1: 1.0, c0: [0.82, 0.94, 1], c1: [0.65, 0.82, 0.96], gravity: 0, drag: 1.5, alpha: 0.22, pool: 'smoke',
      });
    }
  }

  // 화염 방사 스트림 (매 프레임 호출)
  flameJet(from, to, dt, spread = 1) {
    const dir = this._v1.set(to.x - from.x, to.y - from.y, to.z - from.z);
    const dist = Math.min(dir.length(), 3.2);
    dir.normalize();
    // 색 변화 화염 입자
    const n = Math.max(2, Math.round(dt * 170 * spread));
    for (let i = 0; i < n; i++) {
      const t = 0.05 + Math.random() * 0.25;
      const r1 = (Math.random() - 0.5) * 0.5 * spread, r2 = (Math.random() - 0.5) * 0.5 * spread;
      const sp = 8.5 + Math.random() * 4.5;
      const side = { x: -(dir.z), z: dir.x };
      const mx = from.x + dir.x * dist * 0.05 + side.x * r1 + (Math.random() - 0.5) * 0.2;
      const my = from.y + dir.y * dist * 0.05 + r2 + (Math.random() - 0.5) * 0.2;
      const mz = from.z + dir.z * dist * 0.05 + side.z * r1 + (Math.random() - 0.5) * 0.2;
      const hot = Math.random();
      this.soft.spawn({
        x: mx, y: my, z: mz,
        vx: dir.x * sp + side.x * r1 * 8, vy: dir.y * sp + r2 * 8 + 0.8, vz: dir.z * sp + side.z * r1 * 8,
        life: 0.32 + Math.random() * 0.3, s0: 0.16 + Math.random() * 0.1, s1: 0.55 + Math.random() * 0.35,
        c0: hot > 0.45 ? [1, 0.93, 0.65] : [1, 0.62, 0.18], c1: hot > 0.45 ? [1, 0.3, 0.05] : [0.35, 0.05, 0.02],
        gravity: -3.5, drag: 2.2, alpha: 0.92, fadeIn: 0.08, fadeOut: 0.55, ease: 'out', wall: 5.6,
      });
      if (Math.random() < 0.3) {
        this.sparks.spawn({
          x: mx, y: my, z: mz, vx: dir.x * sp * 0.8 + (Math.random() - 0.5) * 3, vy: Math.random() * 2.5, vz: dir.z * sp * 0.8 + (Math.random() - 0.5) * 3,
          life: 0.5 + Math.random() * 0.5, s0: 0.06, s1: 0.01, c0: [1, 0.8, 0.35], c1: [1, 0.25, 0.05], gravity: -2, drag: 1.0, alpha: 1, pool: 'sparks',
        });
      }
    }
    // 끝자락 연기
    if (Math.random() < dt * 45) {
      const endX = from.x + dir.x * dist + (Math.random() - 0.5) * 0.5, endY = from.y + dir.y * dist + 0.3 + Math.random() * 0.4, endZ = from.z + dir.z * dist + (Math.random() - 0.5) * 0.5;
      this.smoke.spawn({
        x: endX, y: endY, z: endZ, vx: dir.x * 0.8 + (Math.random() - 0.5), vy: 1.4 + Math.random(), vz: dir.z * 0.8 + (Math.random() - 0.5),
        life: 0.9 + Math.random() * 0.5, s0: 0.3, s1: 1.3, c0: [0.22, 0.2, 0.19], c1: [0.42, 0.4, 0.4], gravity: -1.1, drag: 1.4, alpha: 0.32, pool: 'smoke',
      });
    }
  }

  // 불붙은 더미 위 불꽃 (매 프레임)
  burning(pos, dt, scale = 1) {
    const n = Math.random() < dt * 42 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const ox = (Math.random() - 0.5) * 0.5 * scale, oz = (Math.random() - 0.5) * 0.5 * scale;
      this.soft.spawn({
        x: pos.x + ox, y: pos.y + (Math.random() - 0.5) * 0.5, z: pos.z + oz,
        vx: (Math.random() - 0.5) * 0.8, vy: 1.8 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.8,
        life: 0.35 + Math.random() * 0.3, s0: 0.14, s1: 0.42, c0: [1, 0.86, 0.5], c1: [1, 0.3, 0.05],
        gravity: -3, drag: 1.2, alpha: 0.85, pool: 'soft',
      });
      if (Math.random() < 0.4) {
        this.sparks.spawn({
          x: pos.x + ox, y: pos.y + Math.random() * 0.4, z: pos.z + oz,
          vx: (Math.random() - 0.5) * 1.5, vy: 2 + Math.random() * 2, vz: (Math.random() - 0.5) * 1.5,
          life: 0.6, s0: 0.05, s1: 0.01, c0: [1, 0.8, 0.4], c1: [1, 0.25, 0.05], gravity: -1.5, drag: 1.0, alpha: 1, pool: 'sparks',
        });
      }
      if (Math.random() < 0.25) {
        this.smoke.spawn({
          x: pos.x + ox, y: pos.y + 0.4, z: pos.z + oz, vx: (Math.random() - 0.5) * 0.5, vy: 1.6 + Math.random(), vz: (Math.random() - 0.5) * 0.5,
          life: 0.9, s0: 0.25, s1: 0.95, c0: [0.2, 0.19, 0.18], c1: [0.4, 0.39, 0.39], gravity: -1.2, drag: 1.2, alpha: 0.28, pool: 'smoke',
        });
      }
    }
  }

  // 블랙홀 특이점 연출
  makeVortex(pos, duration = 3.0, radiusFx = 1.0) {
    const v = new Vortex(this, pos, duration, radiusFx);
    this.vortexes.push(v);
    return v;
  }

  // 3인칭 근접 스윙 궤적 (플레이어 앞 부채꼴 빛줄기)
  // o = { color, r0, r1, dur, tilt(라디안, 가로/세로 기울기), dir(1|-1 회전 방향), peak }
  swingArc(pos, yaw, o = {}) {
    const a = this.arcs.find((x) => !x.active) || this.arcs[0];
    a.active = true; a.age = 0;
    a.dur = o.dur ?? 0.2; a.r0 = o.r0 ?? 0.75; a.r1 = o.r1 ?? 1.75;
    a.yaw = yaw; a.tilt = o.tilt ?? 0; a.spin = o.spin ?? 1; a.peak = o.peak ?? 0.85;
    a.mesh.visible = true;
    a.mesh.position.set(pos.x, pos.y, pos.z);
    a.mesh.material.color.setHex(o.color ?? 0xffffff);
    a.mesh.material.opacity = a.peak;
    a.mesh.rotation.set(0, yaw, a.tilt * a.spin);
    a.mesh.scale.setScalar(a.r0);
    return a;
  }

  // ── 매 프레임 업데이트 ─────────────────────────────────────
  update(dt) {
    this.sparks.update(dt);
    this.soft.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt, this.floorY);
    this.coins.update(dt, this.floorY);

    for (const a of this.arcs) {
      if (!a.active) continue;
      a.age += dt;
      const t = a.age / a.dur;
      if (t >= 1) { a.active = false; a.mesh.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, 1.8);
      const s = a.r0 + (a.r1 - a.r0) * e;
      a.mesh.scale.setScalar(s);
      a.mesh.rotation.z = a.tilt * a.spin + a.spin * (0.9 - e * 1.8);
      a.mesh.material.opacity = Math.pow(1 - t, 1.3) * a.peak;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const t = r.age / r.dur;
      if (t >= 1) { r.active = false; r.mesh.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, r.ease);
      const s = r.from + (r.to - r.from) * e;
      r.mesh.scale.setScalar(s);
      r.mesh.material.opacity = Math.pow(1 - t, 1.5) * 0.82;
      if (r.billboard) r.mesh.lookAt(this.camera.position);
    }
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.age += dt;
      const t = f.age / f.dur;
      if (t >= 1) { f.active = false; f.sprite.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, f.ease);
      f.sprite.scale.setScalar(f.from + (f.to - f.from) * e);
      f.sprite.material.opacity = Math.pow(1 - t, 1.7);
    }
    for (const s of this.stars) {
      if (!s.active) continue;
      s.age += dt;
      const t = s.age / s.dur;
      if (t >= 1) { s.active = false; s.sprite.visible = false; continue; }
      const e = 1 - Math.pow(1 - t, s.ease);
      s.sprite.scale.setScalar(s.from + (s.to - s.from) * e);
      s.sprite.material.opacity = Math.pow(1 - t, 1.6);
      s.sprite.material.rotation += dt * (s.spin ?? 1.5);
    }
    for (const L of this.lights) {
      if (!L.active) continue;
      L.age += dt;
      const t = L.age / L.life;
      if (t >= 1) { L.active = false; L.light.intensity = 0; continue; }
      L.light.intensity = L.peak * Math.pow(1 - t, 2.2);
    }
    for (const d of this.decals) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) { d.active = false; d.mesh.visible = false; continue; }
      const left = (d.life - d.age) / 1.5;
      d.mesh.material.opacity = d.peak * Math.min(1, left);
    }
    for (const ln of this.lines) {
      if (!ln.active || ln.persistent) continue;
      ln.age += dt;
      const t = ln.age / ln.life;
      if (t >= 1) { ln.active = false; ln.line.visible = false; continue; }
      ln.mat.opacity = ln.peak * Math.pow(1 - t, 1.5);
    }
    for (const v of this.vortexes) v.update(dt);
  }
}

// ── 블랙홀 ───────────────────────────────────────────────────
class Vortex {
  constructor(vfx, pos, duration, radiusFx = 1) {
    this.vfx = vfx;
    this.pos = { x: pos.x, y: Math.max(0.5, pos.y), z: pos.z };
    this.duration = duration;
    this.age = 0;
    this.scale = radiusFx;
    this.root = new THREE.Group();
    this.root.position.set(pos.x, this.pos.y, pos.z);
    vfx.scene.add(this.root);

    // 검은 코어
    this.core = new THREE.Mesh(
      new THREE.SphereGeometry(0.38 * radiusFx, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    this.root.add(this.core);
    // 외곽 보라 글로우 (스프라이트)
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: vfx.glowTex, color: 0x9d5cff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow.scale.setScalar(2.6 * radiusFx);
    this.root.add(this.glow);
    // 강착 원반: 기울어진 토러스 2겹 + 수평 링
    const diskMat = new THREE.MeshBasicMaterial({ color: 0xb37bff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
    const diskMat2 = new THREE.MeshBasicMaterial({ color: 0x62c7ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    this.disk1 = new THREE.Mesh(new THREE.TorusGeometry(0.78 * radiusFx, 0.075 * radiusFx, 10, 48), diskMat);
    this.disk2 = new THREE.Mesh(new THREE.TorusGeometry(1.05 * radiusFx, 0.045 * radiusFx, 10, 48), diskMat2);
    this.disk3 = new THREE.Mesh(new THREE.TorusGeometry(0.55 * radiusFx, 0.05 * radiusFx, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff8af0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.disk1.rotation.x = Math.PI / 2 - 0.45; this.disk1.rotation.y = 0.3;
    this.disk2.rotation.x = Math.PI / 2 - 0.45; this.disk2.rotation.y = 0.3;
    this.disk3.rotation.x = Math.PI / 2 - 0.2;
    this.root.add(this.disk1, this.disk2, this.disk3);
    // 펄스 링
    this.pulse = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.02, 6, 48), new THREE.MeshBasicMaterial({ color: 0xc9a2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.pulse.rotation.x = Math.PI / 2 - 0.45;
    this.root.add(this.pulse);
    this.pulseT = 0;

    this.spawnAcc = 0;
    this.bursting = false;
    this.disposed = false;
    this.tilt = 0;
  }

  update(dt) {
    if (this.disposed) return;
    this.age += dt;
    const t = Math.min(1, this.age / this.duration);
    // 등장/유지/수축
    const grow = Math.min(1, this.age / 0.25);
    const shrink = t > 0.88 ? Math.max(0, 1 - (t - 0.88) / 0.12) : 1;
    const k = grow * shrink;
    this.core.scale.setScalar(k);
    this.glow.scale.setScalar((2.4 + Math.sin(this.age * 8) * 0.25) * this.scale * k);
    this.disk1.rotation.z += dt * 5.2;
    this.disk2.rotation.z -= dt * 3.6;
    this.disk3.rotation.z += dt * 8.0;
    this.disk1.scale.setScalar(k * (1 + Math.sin(this.age * 5) * 0.04));
    this.disk2.scale.setScalar(k);
    this.root.rotation.y += dt * 0.6;
    this.vfx._holdOwner = this;
    this.vfx.setHoldLight(this.pos, 0x9d5cff, (24 * k + Math.sin(this.age * 20) * 5), 11);
    // 펄스 링 확산
    this.pulseT += dt;
    const pt = (this.pulseT % 0.65) / 0.65;
    this.pulse.scale.setScalar((0.5 + pt * 2.3) * this.scale);
    this.pulse.material.opacity = (1 - pt) * 0.55 * k;
    // 빨려드는 빛 입자 스트림
    this.spawnAcc += dt;
    const rate = 90;
    while (this.spawnAcc > 1 / rate) {
      this.spawnAcc -= 1 / rate;
      const a = Math.random() * Math.PI * 2;
      const r = (1.7 + Math.random() * 2.3) * this.scale;
      const h = (Math.random() - 0.5) * 1.8;
      const col = [[0.75, 0.5, 1], [0.45, 0.75, 1], [1, 0.6, 0.95], [0.9, 0.85, 1]][(Math.random() * 4) | 0];
      this.vfx.sparks.spawn({
        x: this.pos.x + Math.cos(a) * r, y: this.pos.y + h, z: this.pos.z + Math.sin(a) * r,
        vx: 0, vy: 0, vz: 0, vortex: true,
        angle: a, rad: r, h, cx: this.pos.x, cy: this.pos.y, cz: this.pos.z,
        spin: 3.4, pull: (1.3 + Math.random() * 0.8) * this.scale, rise: -h * 0.9,
        life: 2.6, s0: 0.07 + Math.random() * 0.1, s1: 0.02, c0: col, c1: [1, 1, 1], gravity: 0, drag: 0, alpha: 0.95, fadeIn: 0.1, fadeOut: 0.15,
      });
    }
    if (this.age >= this.duration && !this.bursting) {
      this.burst();
    }
  }

  burst() {
    if (this.bursting) return;
    this.bursting = true;
    const vfx = this.vfx;
    // 흡입 섬광 → 폭발
    vfx.flash(this.pos, { color: 0xd9b8ff, from: 0.3, to: 5.5 * this.scale, dur: 0.25 });
    vfx.flash(this.pos, { star: true, color: 0xffffff, from: 1, to: 8 * this.scale, dur: 0.3 });
    vfx.explosion(this.pos, { size: 1.2 * this.scale, ringColor: 0xc9a2ff, starColor: 0xe8d4ff });
    // 보라/파랑 에너지 파티클
    vfx.burst(this.pos, { count: 46, speed: 12 * this.scale, speedVar: 0.8, c0: [0.85, 0.65, 1], c1: [0.3, 0.55, 1], life: 0.8, size: 0.14, sizeEnd: 0.02, gravity: 2, drag: 1.6, pool: 'sparks', jitter: 0.4 });
    this.dispose();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.vfx._holdOwner === this) { this.vfx._holdOwner = null; this.vfx.clearHoldLight(this); }
    this.vfx.scene.remove(this.root);
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    const i = this.vfx.vortexes.indexOf(this);
    if (i >= 0) this.vfx.vortexes.splice(i, 1);
  }
}

// 번개 지그재그 점 배열 생성
export function makeLightningPoints(from, to, { seg = 14, jitter = 0.22, branch = false } = {}) {
  const pts = [];
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  // 진행 방향에 수직인 두 축 (u = normalize(cross(dir, up)), w = cross(dir, u))
  const dxn = dx / len, dyn = dy / len, dzn = dz / len;
  let ux = -dzn, uy = 0, uz = dxn;
  let ul = Math.hypot(ux, uy, uz);
  if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
  ux /= ul; uz /= ul;
  const wx = dyn * uz - dzn * uy, wy = dzn * ux - dxn * uz, wz = dxn * uy - dyn * ux;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const env = Math.sin(t * Math.PI);
    const amp = jitter * len * env * (0.6 + Math.random() * 0.8);
    const a = (Math.random() * 2 - 1) * amp, b = (Math.random() * 2 - 1) * amp;
    pts.push({
      x: from.x + dx * t + ux * a + wx * b,
      y: from.y + dy * t + wy * b + (Math.random() - 0.5) * amp * 0.5,
      z: from.z + dz * t + uz * a + wz * b,
    });
  }
  pts[0] = { x: from.x, y: from.y, z: from.z };
  pts[pts.length - 1] = { x: to.x, y: to.y, z: to.z };
  return pts;
}
