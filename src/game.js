// game.js — RAGDOL 메인 컨트롤러: 렌더러/카메라/입력/무기 실행/연출 이벤트
import * as THREE from '../vendor/three.module.js';
import {
  WEAPON_BY_ID, WEAPON_IDS, SKINS, STAGES, SAVE_KEY, sanitizeSave, saveToString,
  buyWeapon, buySkin, selectSkin, selectStage, comboMult, PART_LABEL,
} from './config.js';
import { Sandbox, RESPAWN_DELAY } from './combat.js';
import { STEP_DT, clamp, lerp } from './physics.js';
import { AudioEngine } from './audio.js';
import { Vfx, makeLightningPoints } from './effects.js';
import { DummyView, ViewModel } from './models.js';
import { buildStage } from './stages.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

const SKIN_FX = {
  crash: { palette: [1, 0.82, 0.38], debrisColors: [0xffc233, 0x2d3142, 0xff6b35, 0xf2e3c6] },
  wood: { palette: [0.96, 0.8, 0.52], debrisColors: [0xb07a45, 0x7a4f28, 0xd9b382, 0x8a5a2b] },
  gold: { palette: [1, 0.9, 0.45], debrisColors: [0xffd24a, 0xffe680, 0xb8860b, 0xfff3c4] },
  robot: { palette: [0.68, 0.95, 1], debrisColors: [0xb8c2d0, 0x394152, 0x22d3ee, 0x7c8799] },
};
const BOLT_ARC = { type: 'beam', damage: 0 };

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.audio = new AudioEngine();
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { raw = null; }
    this.save = sanitizeSave(raw);
    this.audio.muted = !!this.save.mute;

    // ── 렌더러 ──
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x0c111c, 1);
    const qs = (() => { try { return new URLSearchParams(location.search); } catch { return null; } })();
    this.qaNoShadow = !!(qs && qs.has('noshadow'));
    renderer.shadowMap.enabled = !this.qaNoShadow;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    this.renderer = renderer;

    // ── 씬/카메라 ──
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, 1, 0.08, 260);
    this.scene.add(this.camera);
    this.baseFov = 54;
    this._pv = new THREE.Vector3();

    // ── 조명 ──
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9fb4c8, 0.72);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    const sm = 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.camera.left = -8; this.sun.shadow.camera.right = 8;
    this.sun.shadow.camera.top = 9; this.sun.shadow.camera.bottom = -6;
    this.sun.shadow.camera.near = 0.5; this.sun.shadow.camera.far = 42;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.fill = new THREE.PointLight(0x9ad8ff, 12, 30, 1.6);
    this.scene.add(this.fill);

    // ── VFX / 뷰모델 / 샌드박스 ──
    this.vfx = new Vfx(this.scene, this.camera, this.renderer);
    this.viewModel = new ViewModel(this.camera);
    this.sandbox = new Sandbox({ save: this.save, seed: (Date.now() & 0xffffff) | 1 });
    this.sandbox.save = this.save;
    this.save = this.sandbox.save;

    this.stage = null; this.stageInfo = null;
    this.tool = 'grab';
    this.cooldowns = Object.fromEntries(WEAPON_IDS.map((id) => [id, 0]));
    this.pendingStrikes = [];
    this.projectiles = [];
    this.dynamites = [];
    this.meteors = [];
    this.stuck = [];
    this.blackhole = null;
    this.beam = null;
    this.grab = null;
    this.awaitLanding = false;
    this.trauma = 0; this.fovKick = 0; this.hitstop = 0; this.slowmo = 0;
    this.time = 0; this.prevT = 0; this.dirty = false; this._saveT = 0;
    this.pointers = new Map();
    this.primary = null;
    this.pinch = null;
    this.cam = { yaw: 0.3, pitch: 0.25, zoomMul: 1, target: new THREE.Vector3(0, 1.0, 0), dist: 8.5 };
    this.baseDist = 8.5;
    this.lookT = 0;
    this.ui = null;
    this._beamT = 0; this._arcT = 0; this._sparkleT = 0;
    this._lightT = 0;
    this.mana = 0;

    this.applyStage(this.sandbox.stage.id);
    this.dummyView = new DummyView(this.scene, this.sandbox.skin.id);
    this.selectTool('grab', true);
    this.persist = this.persist.bind(this);
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.persist(); });
    window.addEventListener('pagehide', this.persist);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.ui) this.ui.toast('렌더링을 복구하는 중…'); }, false);
    canvas.addEventListener('webglcontextrestored', () => { this.resize(); }, false);
    this.bindInput();
    this.resize();
  }

  // ── 세이브 ─────────────────────────────────────────────────
  persist() {
    try { localStorage.setItem(SAVE_KEY, saveToString(this.save)); this.dirty = false; } catch { /* ignore */ }
  }

  // ── 스테이지 ───────────────────────────────────────────────
  applyStage(id) {
    if (this.stage) this.stage.dispose();
    this.stage = buildStage(this.scene, id);
    this.stageInfo = this.stage.info;
    const inf = this.stageInfo;
    this.hemi.color.setHex(inf.hemiSky); this.hemi.groundColor.setHex(inf.hemiGround); this.hemi.intensity = inf.ambient;
    this.sun.color.setHex(inf.sunColor); this.sun.intensity = inf.sunIntensity;
    this.sun.position.set(inf.sunPos[0], inf.sunPos[1], inf.sunPos[2]);
    this.sun.target.position.set(0, 1.1, 0);
    this.fill.color.setHex(inf.fill[0]); this.fill.intensity = inf.fill[1];
    this.fill.position.set(inf.fill[2][0], inf.fill[2][1], inf.fill[2][2]);
    this.scene.background = new THREE.Color(inf.bg);
    this.scene.fog = inf.fog ? new THREE.Fog(inf.fog[0], inf.fog[1], inf.fog[2]) : null;
    this.vfx.floorY = 0;
    this.vfx.clearAll();
    this.cam.zoomMul = 1;
  }

  switchStage(id) {
    if (!selectStage(this.save, id)) return;
    this.clearTransient();
    this.sandbox.setStage(id);
    this.applyStage(id);
    this.cam.target.set(0, 1.0, 0);
    this.cam.yaw = id === 'space' ? 0.42 : 0.3; this.cam.pitch = 0.25;
    this.resize();
    this.persist();
  }

  equipSkin(id) {
    if (!selectSkin(this.save, id)) return;
    this.clearTransient();
    this.sandbox.setSkin(id);
    this.persist();
  }

  clearTransient() {
    for (const p of this.projectiles) this.removeObj(p.mesh);
    this.projectiles.length = 0;
    for (const d of this.dynamites) this.removeObj(d.mesh);
    this.dynamites.length = 0;
    for (const m of this.meteors) this.removeObj(m.mesh);
    this.meteors.length = 0;
    if (this.vfx._holdOwner === this.meteors) { this.vfx._holdOwner = null; this.vfx.clearHoldLight(this.meteors); }
    for (const s of this.stuck) this.removeObj(s.mesh);
    this.stuck.length = 0;
    if (this.blackhole) { this.blackhole.vortex.dispose(); this.sandbox.blackholeStop(); this.audio.setLoop('blackhole', false); this.blackhole = null; }
    this.stopBeam();
    this.endGrab(false);
    this.pendingStrikes.length = 0;
    for (const id of WEAPON_IDS) this.cooldowns[id] = 0;
  }

  removeObj(m) {
    if (!m) return;
    this.scene.remove(m);
    m.traverse?.((o) => {
      if (o.isMesh || o.isSprite) {
        if (o.geometry && !o.userData.sharedGeo) o.geometry.dispose();
        if (o.material && !o.userData.sharedMat) {
          if (o.material.map && o.material.map.userData && o.material.map.userData.shared) { /* keep shared tex */ }
          o.material.dispose();
        }
      }
    });
  }

  resetDummy() {
    this.clearStuck();
    this.sandbox.resetDummy(true);
  }
  clearStuck() {
    for (const s of this.stuck) this.removeObj(s.mesh);
    this.stuck.length = 0;
  }

  toggleMute() {
    this.save.mute = !this.save.mute;
    this.audio.setMuted(this.save.mute);
    if (!this.save.mute) this.audio.click();
    if (this.ui) this.ui.refreshAll();
    this.persist();
  }

  buyWeapon(id) {
    const res = buyWeapon(this.save, id);
    if (res.ok) this.persist();
    return res;
  }
  buySkin(id) {
    const res = buySkin(this.save, id);
    if (res.ok) this.persist();
    return res;
  }

  // ── 리사이즈 ───────────────────────────────────────────────
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const dpr = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.vfx.setPointScale();
    this.viewModel.setLayout(this.camera.aspect);
    const st = this.sandbox.stage;
    const s = Math.max(st.halfX, st.halfZ);
    const aspect = this.camera.aspect;
    const fit = aspect < 0.62 ? 1.5 : aspect < 0.82 ? 1.3 : aspect < 1.1 ? 1.14 : 1;
    this.baseDist = (s * 1.16 + 0.62) * fit;
    this.cam.dist = this.baseDist * this.cam.zoomMul;
  }

  // ── 카메라 ─────────────────────────────────────────────────
  orbitBy(dYaw, dPitch) {
    this.cam.yaw += dYaw;
    this.cam.pitch = clamp(this.cam.pitch + dPitch, -0.04, 1.18);
  }
  zoomBy(dz) {
    this.cam.zoomMul = clamp(this.cam.zoomMul + dz / Math.max(4, this.baseDist), 0.45, 1.9);
  }

  updateCamera(realDt) {
    const c = this.cam, st = this.sandbox.stage;
    // 약하게 더미를 따라가는 타깃
    const ctr = this.sandbox.ragdoll.center();
    const tx = clamp(ctr.x * 0.3, -st.halfX * 0.55, st.halfX * 0.55);
    const tz = clamp(ctr.z * 0.3, -st.halfZ * 0.55, st.halfZ * 0.55);
    const ty = clamp(0.98 + (ctr.y - 0.95) * 0.35, 0.75, 2.4);
    c.target.x += (tx - c.target.x) * Math.min(1, realDt * 3);
    c.target.y += (ty - c.target.y) * Math.min(1, realDt * 3);
    c.target.z += (tz - c.target.z) * Math.min(1, realDt * 3);
    c.dist = this.baseDist * c.zoomMul;

    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    let cx = c.target.x + c.dist * cp * Math.sin(c.yaw);
    let cy = c.target.y + c.dist * sp;
    let cz = c.target.z + c.dist * cp * Math.cos(c.yaw);
    // 카메라 셰이크
    const t = performance.now() * 0.001;
    const sh = this.trauma * this.trauma;
    const ox = (Math.sin(t * 67.3) + Math.sin(t * 41.1) * 0.6) * 0.26 * sh;
    const oy = (Math.cos(t * 59.7) + Math.sin(t * 33.3) * 0.5) * 0.22 * sh;
    const roll = Math.sin(t * 47.0) * 0.06 * sh;
    this.camera.position.set(cx + ox, cy + oy, cz);
    this.camera.lookAt(c.target.x + ox * 0.3, c.target.y + oy * 0.3, c.target.z);
    this.camera.rotateZ(roll);
    const fov = this.baseFov + this.fovKick;
    if (Math.abs(this.camera.fov - fov) > 0.005) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  addShake(v) { this.trauma = Math.min(1, this.trauma + v * 0.62); }

  // ── 레이캐스트 (노드 구체 + 방 평면) ────────────────────────
  rayFromScreen(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    _ndc.x = ((x - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((y - rect.top) / rect.height) * 2 + 1;
    _ray.setFromCamera(_ndc, this.camera);
    return _ray.ray;
  }

  pick(x, y) {
    const ray = this.rayFromScreen(x, y);
    const o = ray.origin, d = ray.direction;
    const rd = this.sandbox.ragdoll;
    let best = null;
    for (let i = 0; i < rd.nodes.length; i++) {
      const n = rd.nodes[i];
      const r = n.r * 1.28;
      const ox = o.x - n.x, oy = o.y - n.y, oz = o.z - n.z;
      const b = ox * d.x + oy * d.y + oz * d.z;
      const c = ox * ox + oy * oy + oz * oz - r * r;
      const disc = b * b - c;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      let t = -b - sq; if (t < 0.05) t = -b + sq;
      if (t < 0.05) continue;
      if (!best || t < best.t) best = { t, nodeIndex: i, onDummy: true };
    }
    if (best) {
      const p = ray.at(best.t, new THREE.Vector3());
      return { point: p, onDummy: true, nodeIndex: best.nodeIndex, normal: null };
    }
    // 방 평면(바닥·벽·천장)과 교차
    const st = this.sandbox.stage;
    const hx = st.halfX, hz = st.halfZ, H = st.height;
    let bt = Infinity, hit = null;
    const tryPlane = (axis, val, nrm) => {
      // o[axis] + d[axis]*t = val
      const dd = d[axis];
      if (Math.abs(dd) < 1e-5) return;
      const t = (val - o[axis]) / dd;
      if (t < 0.1 || t > 90 || t >= bt) return;
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (axis !== 1 && (py < -0.05 || py > H + 0.05)) return;
      if (Math.abs(px) > hx + 0.05 || Math.abs(pz) > hz + 0.05) return;
      bt = t; hit = { x: px, y: py, z: pz, n: nrm };
    };
    tryPlane(1, 0, { x: 0, y: 1, z: 0 });
    tryPlane(1, H, { x: 0, y: -1, z: 0 });
    tryPlane(0, -hx, { x: 1, y: 0, z: 0 });
    tryPlane(0, hx, { x: -1, y: 0, z: 0 });
    tryPlane(2, -hz, { x: 0, y: 0, z: 1 });
    tryPlane(2, hz, { x: 0, y: 0, z: -1 });
    if (hit) {
      return { point: new THREE.Vector3(hit.x, hit.y, hit.z), onDummy: false, nodeIndex: -1, normal: hit.n };
    }
    const p = ray.at(12, new THREE.Vector3());
    return { point: p, onDummy: false, nodeIndex: -1, normal: null };
  }

  // ── 입력 ───────────────────────────────────────────────────
  bindInput() {
    const cv = this.canvas;
    const stop = (e) => { e.preventDefault(); };
    cv.addEventListener('contextmenu', stop);
    cv.addEventListener('gesturestart', stop);
    cv.addEventListener('gesturechange', stop);
    cv.addEventListener('gestureend', stop);
    let lastTouchEnd = 0;
    cv.addEventListener('touchend', (e) => {
      const now = Date.now();
      // 더블탭 확대 방지: 짧은 간격의 두 번째 터치 종료만 취소 (핀치 등 스크롤 중 이벤트는 cancelable=false 이므로 건드리지 않음)
      if (now - lastTouchEnd < 340 && e.cancelable && e.touches.length === 0) e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });
    cv.addEventListener('dblclick', stop);

    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.ensure();
      try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const p = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
        this.pointers.set(e.pointerId, { ...p, orbit: true });
        this.pinch = null;
        return;
      }
      this.pointers.set(e.pointerId, p);
      if (this.pointers.size === 1) {
        this.primaryDown(e, p);
      } else if (this.pointers.size === 2) {
        this.cancelPrimary();
        const pts = [...this.pointers.values()];
        const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
        this.pinch = {
          dist: Math.hypot(dx, dy) || 1, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2,
          yaw: this.cam.yaw, pitch: this.cam.pitch, zoom: this.cam.zoomMul,
        };
      }
    });

    cv.addEventListener('pointermove', (e) => {
      const pt = this.pointers.get(e.pointerId);
      if (!pt) { if (e.pointerType === 'mouse') this.updateHover(e.clientX, e.clientY); return; }
      const dx = e.clientX - pt.x, dy = e.clientY - pt.y;
      pt.x = e.clientX; pt.y = e.clientY;
      if (this.pinch && this.pointers.size >= 2) {
        const pts = [...this.pointers.values()].slice(0, 2);
        const ddx = pts[0].x - pts[1].x, ddy = pts[0].y - pts[1].y;
        const d = Math.hypot(ddx, ddy) || 1;
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        this.cam.zoomMul = clamp(this.pinch.zoom * (this.pinch.dist / d), 0.45, 1.9);
        this.cam.yaw = this.pinch.yaw - (mx - this.pinch.mx) * 0.006;
        this.cam.pitch = clamp(this.pinch.pitch + (my - this.pinch.my) * 0.004, -0.04, 1.18);
        return;
      }
      if (pt.orbit) {
        this.cam.yaw -= dx * 0.006;
        this.cam.pitch = clamp(this.cam.pitch + dy * 0.004, -0.04, 1.18);
        return;
      }
      if (this.primary && this.primary.id === e.pointerId) this.primaryMove(e, dx, dy);
      else if (this.pointers.size === 1 && !this.pinch) {
        // 2인치 종료 후 남은 손가락으로 카메라 회전
        this.cam.yaw -= dx * 0.006;
        this.cam.pitch = clamp(this.cam.pitch + dy * 0.004, -0.04, 1.18);
      }
    });

    const upFn = (e) => {
      const pt = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.primary && this.primary.id === e.pointerId) this.primaryUp(e);
      if (this.pointers.size < 2) this.pinch = null;
      void pt;
    };
    cv.addEventListener('pointerup', upFn);
    cv.addEventListener('pointercancel', (e) => { this.cancelPrimary(); this.pointers.delete(e.pointerId); this.pinch = null; });

    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.sign(e.deltaY) * 0.6);
    }, { passive: false });
  }

  updateHover(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((x - rect.left) / rect.width) * 2 - 1;
    this.lookT = clamp(-nx * 1.1, -1, 1);
  }

  primaryDown(e, p) {
    const tool = WEAPON_BY_ID[this.tool];
    this.primary = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y, moved: 0, t0: performance.now(), mode: null, tool: this.tool };
    if (tool.kind === 'grab') {
      const pk = this.pick(p.x, p.y);
      if (pk.onDummy && this.sandbox.dummy.alive) this.startGrab(pk);
      else this.primary.mode = 'orbit';
    } else if (tool.kind === 'beam') {
      this.primary.mode = 'beam';
      this.beam = { tool: tool.id, x: p.x, y: p.y, aim: this.pick(p.x, p.y) };
      this.startBeam(tool.id);
    } else {
      this.primary.mode = 'tap';
    }
  }

  primaryMove(e, dx, dy) {
    const P = this.primary;
    if (!P) return;
    P.moved += Math.hypot(dx, dy);
    P.x = e.clientX; P.y = e.clientY;
    if (P.mode === 'orbit') {
      this.cam.yaw -= dx * 0.006;
      this.cam.pitch = clamp(this.cam.pitch + dy * 0.004, -0.04, 1.18);
    } else if (P.mode === 'beam' && this.beam) {
      this.beam.x = e.clientX; this.beam.y = e.clientY;
    } else if (P.mode === 'grab' && this.grab) {
      this.updateGrabPointer(e.clientX, e.clientY);
    }
  }

  primaryUp(e) {
    const P = this.primary;
    if (!P) return;
    this.primary = null;
    if (P.mode === 'beam') { this.stopBeam(); return; }
    if (P.mode === 'grab') { this.endGrab(true); return; }
    if (P.mode === 'tap') {
      const dt = performance.now() - P.t0;
      if (P.moved < 28 && dt < 900) {
        const aim = this.pick(e.clientX, e.clientY);
        aim.screen = { x: e.clientX, y: e.clientY };
        this.useToolAt(aim);
      }
      return;
    }
  }

  cancelPrimary() {
    const P = this.primary;
    this.primary = null;
    if (!P) return;
    if (P.mode === 'beam') this.stopBeam();
    else if (P.mode === 'grab') this.endGrab(false);
  }

  // ── 도구 선택 ──────────────────────────────────────────────
  selectTool(id, silent = false) {
    const w = WEAPON_BY_ID[id];
    if (!w) return;
    if (!this.save.unlocked.includes(id)) {
      if (this.ui) this.ui.openBuyModal('weapon', id);
      return;
    }
    if (this.beam) this.stopBeam();
    if (this.grab) this.endGrab(false);
    this.tool = id;
    this.viewModel.setTool(id);
    if (!silent) this.audio.equip();
    if (this.ui) this.ui.refreshToolbar();
  }

  // ── 잡기 ───────────────────────────────────────────────────
  startGrab(aim) {
    const n = this.sandbox.ragdoll.nodes[aim.nodeIndex];
    const dist = this.camera.position.distanceTo(new THREE.Vector3(n.x, n.y, n.z));
    this.grab = { nodeIdx: aim.nodeIndex, tx: n.x, ty: n.y, tz: n.z, dist, vx: 0, vy: 0, vz: 0 };
    this.sandbox.ragdoll.wake();
    if (this.primary) this.primary.mode = 'grab';
    this.audio._noise({ type: 'bandpass', freq: 880, q: 2.2, dur: 0.08, gain: 0.16 });
    this.viewModel.trigger('place');
  }

  updateGrabPointer(x, y) {
    const g = this.grab; if (!g) return;
    const ray = this.rayFromScreen(x, y);
    this.camera.getWorldDirection(_v1);
    const denom = ray.direction.dot(_v1);
    if (denom < 0.05) return;
    const t = clamp(g.dist / denom, 1.2, 30);
    const px = ray.origin.x + ray.direction.x * t;
    const py = ray.origin.y + ray.direction.y * t;
    const pz = ray.origin.z + ray.direction.z * t;
    const st = this.sandbox.stage;
    g.tx = clamp(px, -st.halfX + 0.32, st.halfX - 0.32);
    g.ty = clamp(py, 0.22, st.height - 0.35);
    g.tz = clamp(pz, -st.halfZ + 0.32, st.halfZ - 0.32);
  }

  applyGrab(realDt) {
    const g = this.grab; if (!g) return;
    const rd = this.sandbox.ragdoll;
    const n = rd.nodes[g.nodeIdx];
    const k = 1 - Math.exp(-realDt * 30);
    let dx = (g.tx - n.x) * k, dy = (g.ty - n.y) * k, dz = (g.tz - n.z) * k;
    const maxStep = 26 * realDt;
    const len = Math.hypot(dx, dy, dz);
    if (len > maxStep) { const s = maxStep / len; dx *= s; dy *= s; dz *= s; }
    n.px = n.x; n.py = n.y; n.pz = n.z;
    n.x += dx; n.y += dy; n.z += dz;
    const vx = dx / Math.max(realDt, 0.001), vy = dy / Math.max(realDt, 0.001), vz = dz / Math.max(realDt, 0.001);
    g.vx = g.vx * 0.5 + vx * 0.5; g.vy = g.vy * 0.5 + vy * 0.5; g.vz = g.vz * 0.5 + vz * 0.5;
    const hand = this.viewModel.muzzleWorld(_v2);
    this.vfx.setArc('grab', [hand, { x: n.x, y: n.y, z: n.z }], 0xffe08a, 0.55);
    if (Math.random() < realDt * 26) {
      this.vfx.sparks.spawn({ x: n.x, y: n.y, z: n.z, vx: (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random(), vz: (Math.random() - 0.5) * 1.5, life: 0.4, s0: 0.07, s1: 0.01, c0: [1, 0.9, 0.55], c1: [1, 0.5, 0.15], gravity: 2, drag: 1.5, pool: 'sparks' });
    }
  }

  endGrab(throwIt = true) {
    const g = this.grab; if (!g) return;
    const rd = this.sandbox.ragdoll;
    if (throwIt) {
      const sp = Math.hypot(g.vx, g.vy, g.vz);
      if (sp > 1.4) {
        rd.addVelocity(g.vx * 0.95, g.vy * 0.95 + 1.4, g.vz * 0.95);
        this.audio.throwWhoosh();
        this.viewModel.trigger('throw');
        this.fovKick = Math.max(this.fovKick, Math.min(2.6, sp * 0.09));
      }
    }
    this.vfx.clearArc('grab');
    this.grab = null;
  }

  // ── 빔 무기 ────────────────────────────────────────────────
  startBeam(id) {
    this.viewModel.trigger('cast');
    if (id === 'taser') this.audio.setLoop('taser', true, 0.9);
    else if (id === 'freeze') this.audio.setLoop('freeze', true, 0.9);
    else if (id === 'flame') this.audio.setLoop('flame', true, 0.95);
  }

  stopBeam() {
    if (!this.beam) return;
    const t = this.beam.tool;
    this.beam = null;
    this.audio.setLoop(t, false);
    this.audio.setLoop('taser', false);
    this.vfx.clearArc('tz0'); this.vfx.clearArc('tz1'); this.vfx.clearArc('tz2'); this.vfx.clearArc('tz3');
    this.vfx.setBeam(0, null); this.vfx.setBeam(1, null);
    if (this.ui) this.ui.refreshToolbar();
  }

  updateBeams(realDt, dt) {
    const b = this.beam; if (!b) return;
    const w = WEAPON_BY_ID[b.tool];
    const st = this.sandbox.stage;
    // 포인터 화면 좌표로 매 프레임 재조준
    const aim = this.pick(b.x, b.y);
    b.aim = aim;
    const muzzle = this.viewModel.muzzleWorld(_v1).clone();
    let target = aim.point.clone();
    const rd = this.sandbox.ragdoll;
    if (aim.onDummy) { const n = rd.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    target.x = clamp(target.x, -st.halfX + 0.05, st.halfX - 0.05);
    target.z = clamp(target.z, -st.halfZ + 0.05, st.halfZ - 0.05);
    target.y = clamp(target.y, 0.05, st.height - 0.05);

    // 전기 이펙트는 시간 기반(dt)으로, 끊김 없이
    this._arcT -= dt;
    const regenArcs = this._arcT <= 0;
    if (regenArcs) this._arcT = 0.045;

    if (b.tool === 'taser') {
      if (regenArcs) {
        const main = makeLightningPoints(muzzle, target, { seg: 12, jitter: 0.2 });
        this.vfx.setArc('tz0', main, 0xbdf3ff, 1);
        const pts2 = makeLightningPoints(muzzle, target, { seg: 10, jitter: 0.34 });
        this.vfx.setArc('tz1', pts2, 0x5fb8ff, 0.65);
        // 더미 몸을 타고 흐르는 번개 아크
        if (aim.onDummy && this.sandbox.dummy.alive) {
          const from = { x: target.x, y: target.y, z: target.z };
          const others = [];
          for (let i = 0; i < rd.nodes.length; i++) if (i !== aim.nodeIndex) others.push(rd.nodes[i]);
          for (let k = 2; k <= 3; k++) {
            const n = others[(Math.random() * others.length) | 0];
            if (!n) continue;
            this.vfx.setArc('tz' + k, makeLightningPoints(from, { x: n.x, y: n.y, z: n.z }, { seg: 7, jitter: 0.28 }), k === 2 ? 0x9fe8ff : 0x6cc6ff, 0.85);
          }
        } else { this.vfx.clearArc('tz2'); this.vfx.clearArc('tz3'); }
      }
      // 스파크 분수 + 발광
      this.vfx.burst(target, { count: 2, speed: 5.2, c0: [0.8, 0.96, 1], c1: [0.35, 0.65, 1], life: 0.36, size: 0.09, sizeEnd: 0.01, gravity: 9, drag: 1.0, bounce: 0.3, floorR: 0.03, jitter: 0.35, pool: 'sparks' });
      if (Math.random() < dt * 40) {
        this.vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.2) * 3, vz: (Math.random() - 0.5) * 4, life: 0.3, s0: 0.07, s1: 0.01, c0: [0.85, 0.97, 1], c1: [0.4, 0.7, 1], gravity: 5, drag: 1.5, pool: 'sparks' });
      }
      this.vfx.soft.spawn({ x: target.x, y: target.y, z: target.z, vx: 0, vy: 0, vz: 0, life: 0.08, s0: 1.15 + Math.random() * 0.5, s1: 0.55, c0: [0.55, 0.85, 1], c1: [0.25, 0.55, 1], gravity: 0, drag: 0, alpha: 0.8, fadeIn: 0.01, fadeOut: 0.6, pool: 'soft' });
      this._lightT -= dt;
      if (this._lightT <= 0) { this._lightT = 0.07; this.vfx.lightFlash(target, { color: 0x66c8ff, intensity: 22, dur: 0.1, distance: 8 }); this.trauma = Math.max(this.trauma, 0.13); }
      this.sandbox.taserTick(dt, target);
    } else if (b.tool === 'freeze') {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 34);
      this.vfx.setBeam(0, muzzle, target, 0.1 + pulse * 0.03, 0x8fe6ff, 0.55);
      this.vfx.setBeam(1, muzzle, target, 0.045 + pulse * 0.015, 0xf2fbff, 0.8);
      this.vfx.frost(target, dt, { rate: 3 + (this.sandbox.dummy.freeze > 0.5 ? 3 : 0) });
      // 빔을 따라 흐르는 얼음 가루
      const seg = 3;
      for (let i = 0; i < seg; i++) {
        if (Math.random() > dt * 60) continue;
        const t = Math.random();
        const c = [muzzle.x + (target.x - muzzle.x) * t, muzzle.y + (target.y - muzzle.y) * t, muzzle.z + (target.z - muzzle.z) * t];
        const a = Math.random() * 6.28;
        this.vfx.sparks.spawn({ x: c[0], y: c[1], z: c[2], vx: Math.cos(a) * 0.8 + (Math.random() - 0.5) * 2, vy: (Math.random() - 0.2) * 2, vz: Math.sin(a) * 0.8 + (Math.random() - 0.5) * 2, life: 0.4, s0: 0.07, s1: 0.02, c0: [0.85, 0.97, 1], c1: [0.4, 0.75, 1], gravity: 2.5, drag: 2, pool: 'sparks' });
      }
      this.sandbox.freezeTick(dt, target);
    } else if (b.tool === 'flame') {
      const dir = _v3.copy(target).sub(muzzle);
      const dist = dir.length();
      dir.normalize();
      const far = { x: muzzle.x + dir.x * Math.min(dist + 0.5, 3.6), y: muzzle.y + dir.y * Math.min(dist + 0.5, 3.6), z: muzzle.z + dir.z * Math.min(dist + 0.5, 3.6) };
      this.vfx.flameJet(muzzle, far, dt, 1);
      this._lightT -= dt;
      if (this._lightT <= 0) { this._lightT = 0.09; this.vfx.lightFlash(far, { color: 0xff8a3a, intensity: 26, dur: 0.12, distance: 10 }); this.trauma = Math.max(this.trauma, 0.15); }
      this.sandbox.flameTick(dt, target);
      const dm = this.sandbox.dummy;
      if (dm.burning > 0) this.audio.crackle(dt, true);
    }
  }

  // ── 즉발/투척/설치 무기 ────────────────────────────────────
  useToolAt(aim) {
    const w = WEAPON_BY_ID[this.tool];
    if (!w || w.kind === 'grab' || w.kind === 'beam') return;
    if (this.cooldowns[w.id] > 0) return;
    this.cooldowns[w.id] = w.cooldown || 0.1;
    const vm = this.viewModel, au = this.audio;
    switch (w.id) {
      case 'punch':
        vm.trigger('swing'); vm.playArc(0xfff0d0, 0.16, false); au.swing('punch');
        this.scheduleStrike(w, aim, () => { const pk = aim.screen ? this.pick(aim.screen.x, aim.screen.y) : aim; this.resolveMelee(w, pk); });
        break;
      case 'hammer':
        vm.trigger('chop'); vm.playArc(0xffd9a0, 0.24, true); au.swing('hammer');
        this.scheduleStrike(w, aim, () => { const pk = aim.screen ? this.pick(aim.screen.x, aim.screen.y) : aim; this.resolveMelee(w, pk); });
        break;
      case 'bat':
        vm.trigger('sweep'); vm.playArc(0xffffff, 0.22, false); au.swing('bat');
        this.scheduleStrike(w, aim, () => { const pk = aim.screen ? this.pick(aim.screen.x, aim.screen.y) : aim; this.resolveMelee(w, pk); });
        break;
      case 'gun':
        vm.trigger('recoil'); au.gun();
        this.scheduleStrike(w, aim, () => { const pk = aim.screen ? this.pick(aim.screen.x, aim.screen.y) : aim; this.resolveGun(w, pk); });
        break;
      case 'shuriken': {
        vm.trigger('throw'); au.shurikenThrow();
        this.throwShuriken(w, aim);
        break;
      }
      case 'bomb': {
        vm.trigger('throw'); au.pinPull(); au.throwWhoosh();
        this.scheduleStrike({ contact: 0.1 }, aim, () => this.throwBomb(w, aim));
        break;
      }
      case 'dynamite': {
        vm.trigger('place'); au.pinPull(); au.fuse(w.fuse);
        this.scheduleStrike({ contact: 0.08 }, aim, () => this.placeDynamite(w, aim));
        break;
      }
      case 'rocket': {
        vm.trigger('launch'); vm.muzzleFlash(1.6); au.rocketLaunch();
        const muzzle = vm.muzzleWorld(new THREE.Vector3());
        this.vfx.soft.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.18, s0: 1.2, s1: 0.4, c0: [1, 0.85, 0.5], c1: [1, 0.4, 0.1], gravity: 0, drag: 0, alpha: 0.9, pool: 'soft' });
        this.vfx.burst(muzzle, { count: 10, speed: 3.2, spread: 1, dir: { x: 0, y: 0.1, z: 0 }, c0: [0.7, 0.7, 0.72], c1: [0.4, 0.4, 0.42], life: 0.7, size: 0.35, sizeEnd: 1.1, gravity: -0.5, drag: 2.2, alpha: 0.35, pool: 'smoke', jitter: 0.2 });
        this.launchRocket(w, aim, muzzle);
        this.scheduleStrike({ contact: 0.07 }, aim, () => { this.addShake(w.shake * 0.5); this.fovKick = Math.max(this.fovKick, 1.6); });
        break;
      }
      case 'blackhole': {
        vm.trigger('cast');
        this.scheduleStrike({ contact: 0.12 }, aim, () => this.castBlackhole(w, aim));
        break;
      }
      case 'meteor': {
        vm.trigger('cast'); au.meteorWhistle();
        this.scheduleStrike({ contact: 0.12 }, aim, () => this.callMeteor(w, aim));
        break;
      }
    }
    if (this.ui) this.ui.refreshToolbar();
  }

  scheduleStrike(w, aim, fn) {
    const contact = w.contact ?? 0;
    if (aim && aim.screen) { /* screen coords attached below */ }
    this.pendingStrikes.push({ t: contact, fn });
  }

  // 화면 좌표를 aim 에 실어 두기 (호출 전 useToolAt 진입점에서)
  attachScreen(aim, x, y) { aim.screen = { x, y }; }

  dirFromCam(point, upBias = 0.05) {
    const d = _v1.copy(point).sub(this.camera.position);
    d.y = 0;
    const l = d.length() || 1;
    d.multiplyScalar(1 / l);
    d.y = upBias;
    return new THREE.Vector3(d.x, d.y, d.z).normalize();
  }

  resolveMelee(w, pk) {
    const p = pk.point;
    const dir = this.dirFromCam(p, w.id === 'bat' ? 0.1 : 0.06);
    const fx = SKIN_FX[this.sandbox.skin.id] || SKIN_FX.crash;
    const power = w.id === 'hammer' ? 1.4 : w.id === 'bat' ? 1.2 : 0.9;
    if (w.id === 'punch') this.audio.punch();
    else if (w.id === 'hammer') this.audio.hammer();
    else if (w.id === 'bat') this.audio.bat();
    if (!pk.onDummy) {
      // 허공/표면 타격
      this.vfx.impact(p, pk.normal || { x: 0, y: 1, z: 0 }, { power: power * 0.5, palette: [0.9, 0.9, 0.95], debris: false, debrisColors: fx.debrisColors });
      if (pk.normal) this.vfx.burst(p, { count: 4, speed: 1.6, c0: [0.8, 0.8, 0.82], c1: [0.55, 0.55, 0.58], life: 0.5, size: 0.28, sizeEnd: 0.75, gravity: -0.4, drag: 2.2, alpha: 0.3, pool: 'smoke', jitter: 0.15 });
      this.addShake(w.shake * 0.35);
      return;
    }
    const res = this.sandbox.applyHit({
      point: { x: p.x, y: p.y, z: p.z }, dir: { x: dir.x, y: dir.y, z: dir.z },
      damage: w.damage, impulse: w.impulse, up: w.up, radius: w.radius, source: w.id,
    });
    this.addShake(w.shake * (res.crit ? 1.25 : 1));
    this.hitstop = Math.max(this.hitstop, w.hitstop);
    this.fovKick = Math.max(this.fovKick, w.fov);
    if (res.dealt > 0) this.audio.punch && w.id === 'punch' && this.audio.punch();
  }

  resolveGun(w, pk) {
    const p = pk.point;
    const muzzle = this.viewModel.muzzleWorld(new THREE.Vector3());
    const dir = this.dirFromCam(p, 0.03);
    this.vfx.tracer(muzzle, p, 0xffe9a8, 0.07);
    // 총구 연기
    this.vfx.burst(muzzle, { count: 4, speed: 2.4, c0: [0.85, 0.85, 0.88], c1: [0.6, 0.6, 0.65], life: 0.5, size: 0.18, sizeEnd: 0.6, gravity: -0.6, drag: 2.4, alpha: 0.35, pool: 'smoke', jitter: 0.05 });
    this.vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.06, s0: 0.6, s1: 0.2, c0: [1, 0.86, 0.5], c1: [1, 0.5, 0.15], gravity: 0, drag: 0, pool: 'soft', alpha: 0.9 });
    this.audio.gun();
    // 탄피
    this.vfx.debrisBurst(muzzle, { count: 1, speed: 3.2, colors: [0xd9a441], size: 0.06, life: 1.6, up: 2.2, spread: 0.4, gravity: 18, bounce: 0.45 });
    this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov);
    this.viewModel.muzzleFlash(1.25);
    if (!pk.onDummy) {
      this.vfx.impact(p, pk.normal || { x: 0, y: 1, z: 0 }, { power: 0.55, palette: [1, 0.85, 0.5], debris: true, debrisColors: [0x8b8f96, 0x5c6066] });
      this.vfx.decal(p, 0.22, 0.75, 14);
      return;
    }
    this.sandbox.applyHit({
      point: { x: p.x, y: p.y, z: p.z }, dir: { x: dir.x, y: dir.y, z: dir.z },
      damage: w.damage, impulse: w.impulse, up: w.up, radius: w.radius, source: 'gun',
    });
  }

  throwShuriken(w, aim) {
    const start = this.viewModel.muzzleWorld(new THREE.Vector3());
    const target = aim.point.clone();
    if (aim.onDummy) { const n = this.sandbox.ragdoll.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    const dir = target.sub(start).normalize();
    const geo = new THREE.ConeGeometry(0.075, 0.34, 4);
    const mesh = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe8eef5, metalness: 0.45, roughness: 0.28 }));
      b.rotation.z = (i * Math.PI) / 2; b.position.set(Math.cos(i * Math.PI / 2) * 0.09, Math.sin(i * Math.PI / 2) * 0.09, 0);
      b.geometry.translate(0, 0.12, 0); b.rotation.set(0, 0, -(i * Math.PI) / 2);
      b.userData.ownGeo = true;
      mesh.add(b);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10), new THREE.MeshStandardMaterial({ color: 0x394152, metalness: 0.7, roughness: 0.3 }));
    hub.rotation.x = Math.PI / 2; hub.userData.ownGeo = true; mesh.add(hub);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'shuriken', mesh, pos: start.clone(), vel: dir.multiplyScalar(w.speed), spin: 26, life: 2.5, w });
  }

  throwBomb(w, aim) {
    const target = aim.point.clone();
    if (aim.onDummy) { const n = this.sandbox.ragdoll.nodes[aim.nodeIndex]; target.set(n.x, n.y + 0.1, n.z); }
    if (target.y < 0.2) target.y = 0.2;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const start = this.camera.position.clone().addScaledVector(fwd, 1.0).addScaledVector(right, -0.32).addScaledVector(new THREE.Vector3(0, 1, 0), -0.28);
    const T = w.flight;
    const g = this.sandbox.stage.gravity;
    const vel = target.clone().sub(start).divideScalar(T);
    vel.y += 0.5 * g * T;
    const mesh = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), new THREE.MeshStandardMaterial({ color: 0x34483a, metalness: 0.45, roughness: 0.4 }));
    ball.castShadow = true; mesh.add(ball);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.07, 10), new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.8, roughness: 0.3 }));
    cap.position.y = 0.14; mesh.add(cap);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.04), new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.8, roughness: 0.3 }));
    lever.position.set(0.05, 0.1, 0); lever.rotation.z = -0.3; mesh.add(lever);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'bomb', mesh, pos: start.clone(), vel, fuse: T + w.fuse, w, spin: 9, trails: 0, bounces: 0 });
  }

  launchRocket(w, aim, muzzle) {
    const target = aim.point.clone();
    if (aim.onDummy) { const n = this.sandbox.ragdoll.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    const dir = target.clone().sub(muzzle).normalize();
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 12), new THREE.MeshStandardMaterial({ color: 0xe8eef5, roughness: 0.4, metalness: 0.3 }));
    body.rotation.x = Math.PI / 2; mesh.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.4 }));
    nose.rotation.x = -Math.PI / 2; nose.position.z = -0.3; mesh.add(nose);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.16, 0.14), new THREE.MeshStandardMaterial({ color: 0x394152, roughness: 0.5 }));
      fin.position.set(Math.cos(i * 2.094) * 0.085, Math.sin(i * 2.094) * 0.085, 0.17); fin.rotation.z = i * 2.094; mesh.add(fin);
    }
    mesh.position.copy(muzzle);
    mesh.lookAt(target);
    this.scene.add(mesh);
    // 발사 섬광
    this.vfx.flash(muzzle, { star: true, color: 0xffd9a0, from: 0.3, to: 1.4, dur: 0.14 });
    this.projectiles.push({ type: 'rocket', mesh, pos: muzzle.clone(), vel: dir.multiplyScalar(w.speed), target, w, life: 4.5, trails: 0 });
  }

  placeDynamite(w, aim) {
    const rd = this.sandbox.ragdoll;
    const mesh = new THREE.Group();
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.55 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.6 });
    for (const [x, y] of [[-0.045, 0], [0.045, 0], [0, 0.075]]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 10), stickMat); s.position.set(x, y, 0); s.castShadow = true; mesh.add(s);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.115, 0.1), bandMat); band.position.set(0, 0.04, 0); mesh.add(band);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), new THREE.MeshStandardMaterial({ color: 0xc9a26b })); fuse.position.set(0, 0.22, 0); fuse.rotation.z = 0.3; mesh.add(fuse);
    let nodeIdx = -1, ox = 0, oy = 0, oz = 0;
    const p = aim.point.clone();
    if (aim.onDummy && this.sandbox.dummy.alive) {
      const n = rd.nodes[aim.nodeIndex];
      nodeIdx = aim.nodeIndex; ox = p.x - n.x; oy = p.y - n.y; oz = p.z - n.z;
      mesh.position.set(p.x, p.y, p.z);
    } else {
      p.y = Math.max(0.16, Math.min(p.y, 0.22));
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = Math.random() * 3;
    }
    this.scene.add(mesh);
    this.dynamites.push({ mesh, pos: mesh.position.clone(), nodeIdx, ox, oy, oz, fuse: w.fuse, w, exploded: false, sparkT: 0 });
  }

  castBlackhole(w, aim) {
    const st = this.sandbox.stage;
    const p = aim.point.clone();
    p.x = clamp(p.x, -st.halfX + 0.6, st.halfX - 0.6);
    p.z = clamp(p.z, -st.halfZ + 0.6, st.halfZ - 0.6);
    p.y = clamp(p.y, 0.85, Math.max(1.4, st.height - 2.5));
    if (this.blackhole) { this.blackhole.vortex.dispose(); this.sandbox.blackholeStop(); }
    const vortex = this.vfx.makeVortex(p, w.duration, 1.0);
    this.sandbox.blackholeStart({ x: p.x, y: p.y, z: p.z }, w.duration);
    this.blackhole = { vortex, pos: p, remain: w.duration, w };
    this.audio.setLoop('blackhole', true, 1);
    this.addShake(0.25);
    if (this.ui) this.ui.infoPopup(p.x, p.y + 0.9, p.z, '🌀 블랙홀!', 'info');
  }

  callMeteor(w, aim) {
    const st = this.sandbox.stage;
    const target = aim.point.clone();
    target.y = 0.05;
    target.x = clamp(target.x, -st.halfX + 0.4, st.halfX - 0.4);
    target.z = clamp(target.z, -st.halfZ + 0.4, st.halfZ - 0.4);
    const dirToCam = this.camera.position.clone().sub(target); dirToCam.y = 0; dirToCam.normalize();
    // 천장 안쪽에서 나타나 대각선으로 낙하 (천장에 뚫린 균열 섬광)
    const start = new THREE.Vector3(target.x - dirToCam.x * 1.5, st.height - 1.0, target.z - dirToCam.z * 1.5);
    const T = 0.72;
    const vel = target.clone().sub(start).divideScalar(T);
    const mesh = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), new THREE.MeshStandardMaterial({ color: 0x3a2c26, roughness: 0.85, metalness: 0.1, emissive: 0xff5a10, emissiveIntensity: 1.0 }));
    rock.castShadow = true; mesh.add(rock);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.add(glow);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.meteors.push({ mesh, pos: start.clone(), vel, target, w, life: 3, rock });
    // 하늘 예고 빛줄기 + 천장 균열 섬광
    this.vfx.flash({ x: target.x, y: 1.2, z: target.z }, { color: 0xff9a4a, from: 0.4, to: 3.2, dur: 0.6 });
    this.vfx.flash(start, { star: true, color: 0xffc27a, from: 0.6, to: 4.2, dur: 0.5 });
    this.vfx.ring({ x: start.x, y: st.height - 0.1, z: start.z }, { floor: true, color: 0xffa050, from: 0.3, to: 3.6, dur: 0.6 });
    this.vfx.ring({ x: target.x, y: 0.05, z: target.z }, { floor: true, color: 0xff8a3a, from: 2.4, to: 0.3, dur: 0.75, ease: 1.6 });
  }

  explodeAt(pos, w, source) {
    const p = { x: pos.x, y: Math.max(0.15, pos.y), z: pos.z };
    this.sandbox.explode({ x: p.x, y: p.y, z: p.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source });
    const size = w.expSize ?? 1.0;
    this.vfx.explosion(p, { size });
    this.audio.explosion(size);
    this.addShake(w.shake ?? 0.8);
    this.fovKick = Math.max(this.fovKick, w.fov ?? 2.6);
    this.hitstop = Math.max(this.hitstop, w.hitstop ?? 0.06);
    if (w.id === 'meteor') { this.ui?.flashOverlay('255,225,170', 0.42); }
    else if (w.id === 'blackhole') { this.ui?.flashOverlay('200,160,255', 0.3); }
    else this.ui?.flashOverlay('255,210,150', 0.24 * size);
    // 연쇄: 주변 다이너마이트 점화
    for (const d of this.dynamites) {
      if (d.exploded) continue;
      const dist = Math.hypot(d.pos.x - p.x, d.pos.y - p.y, d.pos.z - p.z);
      if (dist < w.radius * 0.95 && d.fuse > 0.13) d.fuse = 0.12 + Math.random() * 0.09;
    }
  }

  // ── 업데이트: 투사체/설치물/예약 타격 ────────────────────────
  updateProjectiles(dt) {
    const st = this.sandbox.stage;
    // 예약 타격
    for (let i = this.pendingStrikes.length - 1; i >= 0; i--) {
      const s = this.pendingStrikes[i];
      s.t -= dt;
      if (s.t <= 0) { this.pendingStrikes.splice(i, 1); s.fn(); }
    }
    // 투사체
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const w = pr.w;
      let remove = false;
      if (pr.type === 'shuriken') {
        pr.life -= dt;
        const stepLen = pr.vel.length() * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        pr.mesh.rotation.z += pr.spin * dt * 3;
        pr.mesh.rotation.y += pr.spin * dt;
        // 충돌 판정 (노드 구체) — 이동 구간 샘플
        const rd = this.sandbox.ragdoll;
        let hitNode = -1, hitPt = null;
        for (let s = 1; s <= 2 && hitNode < 0; s++) {
          const frac = s / 2;
          const sx = pr.pos.x - pr.vel.x * dt * (1 - frac), sy = pr.pos.y - pr.vel.y * dt * (1 - frac), sz = pr.pos.z - pr.vel.z * dt * (1 - frac);
          for (let ni = 0; ni < rd.nodes.length; ni++) {
            const n = rd.nodes[ni];
            if (Math.hypot(sx - n.x, sy - n.y, sz - n.z) < n.r + 0.16) { hitNode = ni; hitPt = { x: sx, y: sy, z: sz }; break; }
          }
        }
        if (hitNode >= 0) {
          const dir = pr.vel.clone().normalize();
          this.sandbox.applyHit({ point: hitPt, dir: { x: dir.x, y: dir.y + 0.1, z: dir.z }, damage: w.damage, impulse: w.impulse, radius: w.radius, source: 'shuriken' });
          this.audio.shurikenHit();
          this.vfx.impact(hitPt, dir, { power: 0.75, debris: false, palette: [0.9, 0.95, 1] });
          // 더미에 박히기
          const n = rd.nodes[hitNode];
          const stuckMesh = pr.mesh;
          stuckMesh.position.copy(hitPt);
          this.stuck.push({ mesh: stuckMesh, nodeIdx: hitNode, ox: hitPt.x - n.x, oy: hitPt.y - n.y, oz: hitPt.z - n.z });
          if (this.stuck.length > 14) { const old = this.stuck.shift(); this.removeObj(old.mesh); }
          this.removeFromProjectiles(i, false);
          continue;
        }
        // 표면 충돌
        if (pr.pos.y < 0.06 || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height) {
          this.vfx.impact({ x: clamp(pr.pos.x, -st.halfX, st.halfX), y: Math.max(0.03, pr.pos.y), z: clamp(pr.pos.z, -st.halfZ, st.halfZ) }, { x: 0, y: 1, z: 0 }, { power: 0.6, debris: false, palette: [0.9, 0.95, 1] });
          this.audio.thud(5);
          remove = true;
        }
        if (pr.life <= 0) remove = true;
        // 잔상
        if (Math.random() < dt * 50) this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: (Math.random() - 0.5), vy: (Math.random() - 0.5), vz: (Math.random() - 0.5), life: 0.2, s0: 0.08, s1: 0.01, c0: [0.85, 0.92, 1], c1: [0.5, 0.65, 0.9], gravity: 0, drag: 2, pool: 'sparks' });
        void stepLen;
      } else if (pr.type === 'bomb') {
        pr.fuse -= dt;
        pr.vel.y -= st.gravity * dt;
        const prevY = pr.pos.y;
        pr.pos.addScaledVector(pr.vel, dt);
        // 바닥/벽 반사
        if (pr.pos.y < 0.13) {
          pr.pos.y = 0.13;
          if (pr.vel.y < -1) { pr.vel.y = -pr.vel.y * 0.42; this.audio.thud(5 + Math.abs(pr.vel.y)); }
          else pr.vel.y = 0;
          pr.vel.x *= 0.72; pr.vel.z *= 0.72;
          if (pr.bounces++ === 0) { this.vfx.burst(pr.pos, { count: 4, speed: 1.4, c0: [0.8, 0.8, 0.82], c1: [0.55, 0.55, 0.58], life: 0.5, size: 0.25, sizeEnd: 0.7, gravity: -0.4, drag: 2.2, alpha: 0.3, pool: 'smoke' }); }
        }
        if (Math.abs(pr.pos.x) > st.halfX - 0.14) { pr.pos.x = Math.sign(pr.pos.x) * (st.halfX - 0.14); pr.vel.x *= -0.45; }
        if (Math.abs(pr.pos.z) > st.halfZ - 0.14) { pr.pos.z = Math.sign(pr.pos.z) * (st.halfZ - 0.14); pr.vel.z *= -0.45; }
        if (pr.pos.y > st.height - 0.14) { pr.pos.y = st.height - 0.14; pr.vel.y = -Math.abs(pr.vel.y) * 0.4; }
        // 더미에 맞으면 튕김
        const rd = this.sandbox.ragdoll;
        for (let ni = 0; ni < rd.nodes.length; ni++) {
          const n = rd.nodes[ni];
          const dx = pr.pos.x - n.x, dy = pr.pos.y - n.y, dz = pr.pos.z - n.z;
          const dd = Math.hypot(dx, dy, dz);
          if (dd < n.r + 0.15) {
            const push = 0.06;
            pr.pos.x += (dx / (dd || 1)) * push; pr.pos.y += (dy / (dd || 1)) * push; pr.pos.z += (dz / (dd || 1)) * push;
            pr.vel.x *= -0.35; pr.vel.z *= -0.35;
            break;
          }
        }
        pr.mesh.position.copy(pr.pos);
        pr.mesh.rotation.x += pr.spin * dt; pr.mesh.rotation.z += pr.spin * 0.7 * dt;
        pr.trails -= dt;
        if (pr.trails <= 0) { pr.trails = 0.045; this.vfx.smoke.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: 0, vy: 0.4, vz: 0, life: 0.45, s0: 0.12, s1: 0.4, c0: [0.85, 0.85, 0.88], c1: [0.6, 0.6, 0.64], gravity: -0.3, drag: 1, alpha: 0.26, pool: 'smoke' }); }
        // 점화 불꽃
        if (pr.fuse < 0.9 && Math.random() < dt * 40) this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y + 0.14, z: pr.pos.z, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.3, s0: 0.07, s1: 0.01, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1], gravity: 8, drag: 1, pool: 'sparks' });
        if (pr.fuse <= 0) {
          this.explodeAt(pr.pos, w, 'bomb');
          remove = true;
        }
        void prevY;
      } else if (pr.type === 'rocket') {
        pr.life -= dt;
        const step = pr.vel.clone().multiplyScalar(dt);
        pr.pos.add(step);
        pr.mesh.position.copy(pr.pos);
        const dir = pr.vel.clone().normalize();
        pr.mesh.lookAt(pr.pos.x + dir.x, pr.pos.y + dir.y, pr.pos.z + dir.z);
        // 연기+불꽃 궤적
        pr.trails -= dt;
        if (pr.trails <= 0) {
          pr.trails = 0.016;
          const tail = { x: pr.pos.x - dir.x * 0.34, y: pr.pos.y - dir.y * 0.34, z: pr.pos.z - dir.z * 0.34 };
          this.vfx.sparks.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: -dir.x * 3 + (Math.random() - 0.5) * 1.5, vy: -dir.y * 3 + (Math.random() - 0.5) * 1.5, vz: -dir.z * 3 + (Math.random() - 0.5) * 1.5, life: 0.22, s0: 0.16, s1: 0.03, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1], gravity: -1, drag: 2, pool: 'soft' });
          this.vfx.smoke.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: (Math.random() - 0.5) * 0.6, vy: 0.4 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.6, life: 0.9 + Math.random() * 0.6, s0: 0.2, s1: 1.05, c0: [0.88, 0.88, 0.9], c1: [0.62, 0.62, 0.66], gravity: -0.6, drag: 1.4, alpha: 0.4, pool: 'smoke' });
          this.vfx.soft.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: 0, vy: 0, vz: 0, life: 0.09, s0: 0.5, s1: 0.2, c0: [1, 0.75, 0.4], c1: [1, 0.4, 0.1], gravity: 0, drag: 0, alpha: 0.8, pool: 'soft' });
        }
        // 충돌 판정
        const rd = this.sandbox.ragdoll;
        let hit = false;
        for (let ni = 0; ni < rd.nodes.length; ni++) {
          const n = rd.nodes[ni];
          if (Math.hypot(pr.pos.x - n.x, pr.pos.y - n.y, pr.pos.z - n.z) < n.r + 0.3) { hit = true; break; }
        }
        const passed = (pr.pos.x - pr.target.x) * dir.x + (pr.pos.y - pr.target.y) * dir.y + (pr.pos.z - pr.target.z) * dir.z;
        if (hit || passed > 0.05 || pr.pos.y < 0.12 || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height || pr.life <= 0) {
          this.explodeAt(pr.pos, w, 'rocket');
          remove = true;
        }
      }
      if (remove) this.removeFromProjectiles(i, true);
    }

    // 다이너마이트
    for (let i = this.dynamites.length - 1; i >= 0; i--) {
      const d = this.dynamites[i];
      if (d.nodeIdx >= 0) {
        const n = this.sandbox.ragdoll.nodes[d.nodeIdx];
        d.mesh.position.set(n.x + d.ox, n.y + d.oy, n.z + d.oz);
      }
      d.fuse -= dt;
      d.sparkT -= dt;
      if (d.sparkT <= 0) {
        d.sparkT = 0.05;
        const tip = { x: d.mesh.position.x, y: d.mesh.position.y + 0.28, z: d.mesh.position.z };
        this.vfx.sparks.spawn({ x: tip.x, y: tip.y, z: tip.z, vx: (Math.random() - 0.5) * 3.2, vy: 1.5 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 3.2, life: 0.32, s0: 0.085, s1: 0.01, c0: [1, 0.95, 0.65], c1: [1, 0.45, 0.1], gravity: 8, drag: 1.2, bounce: 0.3, floorR: 0.02, pool: 'sparks' });
        this.vfx.soft.spawn({ x: tip.x, y: tip.y, z: tip.z, vx: 0, vy: 0.3, vz: 0, life: 0.14, s0: 0.34, s1: 0.1, c0: [1, 0.85, 0.5], c1: [1, 0.45, 0.1], gravity: 0, drag: 0, alpha: 0.9, pool: 'soft' });
      }
      if (d.fuse <= 0 && !d.exploded) {
        d.exploded = true;
        const p = d.mesh.position.clone();
        this.removeObj(d.mesh);
        this.dynamites.splice(i, 1);
        this.explodeAt(p, d.w, 'dynamite');
      }
    }

    // 운석
    if (this.meteors.length && !this.vfx._holdOwner) {
      const m0 = this.meteors[0];
      this.vfx._holdOwner = this.meteors;
      this.vfx.setHoldLight(m0.pos, 0xff8a3a, 42, 16);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      if (this.vfx._holdOwner === this.meteors) this.vfx.setHoldLight(m.pos, 0xff8a3a, 44, 16);
      m.life -= dt;
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);
      m.rock.rotation.x += dt * 5; m.rock.rotation.y += dt * 3.4;
      // 화염 꼬리
      const dir = m.vel.clone().normalize();
      for (let k = 0; k < 3; k++) {
        const t = Math.random();
        const px = m.pos.x - dir.x * t * 1.5 + (Math.random() - 0.5) * 0.5, py = m.pos.y - dir.y * t * 1.5 + (Math.random() - 0.5) * 0.5, pz = m.pos.z - dir.z * t * 1.5 + (Math.random() - 0.5) * 0.5;
        this.vfx.soft.spawn({ x: px, y: py, z: pz, vx: -dir.x * 4 + (Math.random() - 0.5) * 2, vy: -dir.y * 4 + (Math.random() - 0.5) * 2, vz: -dir.z * 4 + (Math.random() - 0.5) * 2, life: 0.3 + Math.random() * 0.3, s0: 0.55, s1: 0.15, c0: [1, 0.9, 0.6], c1: [0.8, 0.2, 0.04], gravity: -2, drag: 1.6, alpha: 0.9, pool: 'soft' });
      }
      if (Math.random() < 0.75) this.vfx.smoke.spawn({ x: m.pos.x + (Math.random() - 0.5) * 0.6, y: m.pos.y + (Math.random() - 0.5) * 0.6, z: m.pos.z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.2, vy: 0.5, vz: (Math.random() - 0.5) * 1.2, life: 1.1 + Math.random() * 0.6, s0: 0.55, s1: 2.2, c0: [0.16, 0.14, 0.13], c1: [0.42, 0.4, 0.4], gravity: -0.8, drag: 1.2, alpha: 0.5, pool: 'smoke' });
      if (Math.random() < dt * 90) this.vfx.sparks.spawn({ x: m.pos.x + (Math.random() - 0.5) * 0.7, y: m.pos.y + (Math.random() - 0.5) * 0.7, z: m.pos.z + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.3) * 4, vz: (Math.random() - 0.5) * 4, life: 0.7, s0: 0.11, s1: 0.02, c0: [1, 0.92, 0.6], c1: [1, 0.35, 0.06], gravity: 10, drag: 0.8, bounce: 0.4, floorR: 0.03, pool: 'sparks' });
      if (m.pos.y <= 0.35 || m.life <= 0) {
        const p = { x: m.pos.x, y: 0.2, z: m.pos.z };
        this.removeObj(m.mesh);
        this.meteors.splice(i, 1);
        if (!this.meteors.length && this.vfx._holdOwner === this.meteors) { this.vfx._holdOwner = null; this.vfx.clearHoldLight(this.meteors); }
        this.explodeAt(p, m.w, 'meteor');
        // 추가 충격파 + 큰 파편
        this.vfx.ring({ x: p.x, y: 0.05, z: p.z }, { floor: true, color: 0xffe2a8, from: 0.5, to: 6.5, dur: 0.75, ease: 2.2 });
        this.vfx.ring({ x: p.x, y: 0.06, z: p.z }, { floor: true, color: 0xffffff, from: 0.3, to: 4.4, dur: 0.5, ease: 2.4 });
        this.vfx.debrisBurst(p, { count: 16, speed: 11, colors: [0x3a2c26, 0x5a4034, 0x2a2420], size: 0.22, life: 3.2, up: 7, spread: 1.1, gravity: st.gravity, bounce: 0.4 });
        this.slowmo = Math.max(this.slowmo, 0.35);
      }
    }

    // 블랙홀
    if (this.blackhole) {
      const bh = this.blackhole;
      bh.remain -= dt;
      // 주변 물체·파편 끌어당김
      const a = bh.pos;
      this.vfx.sparks.list.forEach((p) => {});
      if (bh.remain <= 0) {
        this.sandbox.blackholeStop();
        this.explodeAt(a, bh.w, 'blackhole');
        this.audio.setLoop('blackhole', false);
        this.vfx.ring({ x: a.x, y: Math.max(0.05, a.y), z: a.z }, { billboard: true, color: 0xd4b4ff, from: 0.4, to: 6.0, dur: 0.6, ease: 2.4 });
        this.slowmo = Math.max(this.slowmo, 0.3);
        bh.vortex.dispose();
        this.blackhole = null;
      }
    }
  }

  removeFromProjectiles(i, disposeMesh) {
    const pr = this.projectiles[i];
    if (disposeMesh) this.removeObj(pr.mesh);
    this.projectiles.splice(i, 1);
  }

  // ── 샌드박스 이벤트 → 연출 ──────────────────────────────────
  handleEvents(evs) {
    const ui = this.ui, vfx = this.vfx, au = this.audio;
    const skinId = this.sandbox.skin.id;
    const fx = SKIN_FX[skinId] || SKIN_FX.crash;
    const st = this.sandbox.stage;
    for (const ev of evs) {
      switch (ev.type) {
        case 'hit': {
          const src = ev.source;
          const power = src === 'hammer' ? 1.45 : src === 'bat' ? 1.25 : src === 'gun' ? 1.1 : src === 'shuriken' ? 0.8 : src === 'collision' ? 0.65 : src === 'shatter' ? 1.5 : 0.95;
          if (!['burn', 'dot', 'taser', 'flame', 'freeze'].includes(src)) {
            vfx.impact({ x: ev.x, y: ev.y, z: ev.z }, { x: ev.dx, y: ev.dy + 0.25, z: ev.dz }, { power, palette: fx.palette, debrisColors: fx.debrisColors });
          }
          if (src !== 'burn' && src !== 'flame' && src !== 'taser' && src !== 'freeze' && src !== 'dot') {
            ui.damage(ev.x, ev.y + 0.18, ev.z, ev.dealt, { crit: ev.crit, part: ev.part, source: src });
            if (ev.crit) { this.hitstop = Math.max(this.hitstop, 0.05); this.addShake(0.25); }
            if (src === 'collision') au.thud(12 + ev.dealt);
          } else if (ev.dealt >= 1.5) {
            ui.damage(ev.x, ev.y + 0.25, ev.z, ev.dealt, { crit: false, part: ev.part, source: src });
          }
          break;
        }
        case 'break': {
          const n = this.sandbox.ragdoll.nodes.find((x) => x.group === ev.part) || { x: ev.x, y: ev.y, z: ev.z };
          vfx.debrisBurst({ x: ev.x, y: ev.y, z: ev.z }, { count: 10, speed: 6.5, colors: fx.debrisColors, size: 0.15, life: 2.8, up: 4, spread: 1 });
          vfx.ring({ x: ev.x, y: ev.y, z: ev.z }, { billboard: true, color: 0xff9a6a, from: 0.2, to: 1.8, dur: 0.38 });
          vfx.flash({ x: ev.x, y: ev.y, z: ev.z }, { star: true, color: 0xffc49a, from: 0.3, to: 2.0, dur: 0.22 });
          ui.infoPopup(ev.x, ev.y + 0.35, ev.z, `💥 ${PART_LABEL[ev.part] || '부위'} 파괴!`, 'break');
          au.hammer();
          this.addShake(0.45); this.hitstop = Math.max(this.hitstop, 0.05);
          void n;
          break;
        }
        case 'ko': {
          this.slowmo = Math.max(this.slowmo, 0.9);
          this.hitstop = Math.max(this.hitstop, 0.1);
          const c = { x: ev.x, y: Math.max(0.7, ev.y), z: ev.z };
          const rc = this.sandbox.ragdoll.center();
          const pos = { x: rc.x, y: Math.max(0.7, rc.y), z: rc.z };
          vfx.explosion(pos, { size: 1.05, ringColor: 0xffe2a8, starColor: 0xfff0c8 });
          vfx.ring(pos, { billboard: true, color: 0xffffff, from: 0.4, to: 5.5, dur: 0.5 });
          vfx.coinBurst(pos, { count: 16, gravity: st.gravity });
          vfx.debrisBurst(pos, { count: 14, speed: 8.5, colors: fx.debrisColors, size: 0.17, life: 3.4, up: 6, spread: 1.1 });
          vfx.flash(pos, { star: true, color: 0xffffff, from: 1, to: 8, dur: 0.3 });
          au.ko();
          ui.koBanner({ reward: ev.reward, combo: ev.combo, comboMult: ev.comboMult });
          ui.flashOverlay('255,235,200', 0.5);
          this.addShake(1.0);
          this.fovKick = Math.max(this.fovKick, 5);
          ui.damage(c.x, c.y + 0.4, c.z, 0, {});
          void c;
          break;
        }
        case 'respawn': {
          this.onRespawn(ev);
          break;
        }
        case 'collision': {
          const sp = ev.speed;
          au.thud(sp);
          if (sp > 3.2) {
            const p = { x: ev.x, y: ev.y, z: ev.z };
            vfx.burst(p, { count: Math.min(7, Math.round(sp * 0.5)), speed: 1.6 + sp * 0.12, c0: [0.82, 0.82, 0.85], c1: [0.58, 0.58, 0.62], life: 0.55, size: 0.22, sizeEnd: 0.72, gravity: -0.3, drag: 2.2, alpha: 0.32, pool: 'smoke', jitter: 0.22, dir: ev.ny > 0.5 ? { x: 0, y: 0.35, z: 0 } : null, spread: 0.9 });
            if (sp > 6.5) {
              vfx.ring(p, { billboard: false, normal: { x: ev.nx, y: ev.ny, z: ev.nz }, color: 0xffffff, from: 0.15, to: 0.9 + Math.min(1.2, sp * 0.05), dur: 0.3 });
              vfx.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 3, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, life: 0.4, s0: 0.08, s1: 0.01, c0: [1, 0.95, 0.75], c1: [1, 0.5, 0.15], gravity: 8, drag: 1.2, pool: 'sparks' });
            }
            if (this.awaitLanding && sp > 4 && ev.ny > 0.5) {
              this.awaitLanding = false;
              const ctr = this.sandbox.ragdoll.center();
              vfx.ring({ x: ctr.x, y: 0.05, z: ctr.z }, { floor: true, color: 0xfff0c8, from: 0.2, to: 2.4, dur: 0.45 });
              for (let k = 0; k < 10; k++) {
                const a = (k / 10) * Math.PI * 2;
                vfx.smoke.spawn({ x: ctr.x + Math.cos(a) * 0.2, y: 0.12, z: ctr.z + Math.sin(a) * 0.2, vx: Math.cos(a) * 2.2, vy: 0.4, vz: Math.sin(a) * 2.2, life: 0.7, s0: 0.25, s1: 1.15, c0: [0.85, 0.85, 0.88], c1: [0.6, 0.6, 0.64], gravity: 0, drag: 2.4, alpha: 0.36, pool: 'smoke' });
              }
              this.addShake(0.2);
            }
          }
          if (ev.frozen) au.coin(3);
          break;
        }
        case 'frozen': {
          au.frozenComplete();
          const c = this.sandbox.ragdoll.center();
          vfx.ring({ x: c.x, y: c.y, z: c.z }, { billboard: true, color: 0xbdefff, from: 0.3, to: 2.6, dur: 0.45 });
          vfx.flash({ x: c.x, y: c.y, z: c.z }, { color: 0xaee8ff, from: 0.4, to: 2.6, dur: 0.35 });
          vfx.burst({ x: c.x, y: c.y, z: c.z }, { count: 20, speed: 4, c0: [0.9, 0.98, 1], c1: [0.5, 0.8, 1], life: 0.7, size: 0.1, sizeEnd: 0.02, gravity: 4, drag: 2, pool: 'sparks' });
          ui.flashOverlay('150,220,255', 0.28);
          ui.infoPopup(c.x, c.y + 0.75, c.z, '🧊 꽁꽁!', 'info');
          break;
        }
        case 'shatter': {
          const p = { x: ev.x, y: ev.y, z: ev.z };
          vfx.shatterIce(p, { walls: { halfX: st.halfX, halfZ: st.halfZ }, count: 18 });
          vfx.lightFlash(p, { color: 0xa9e8ff, intensity: 44, dur: 0.3 });
          au.shatter();
          this.slowmo = Math.max(this.slowmo, 0.45);
          this.hitstop = Math.max(this.hitstop, 0.08);
          this.addShake(0.85);
          ui.flashOverlay('190,235,255', 0.28);
          ui.infoPopup(p.x, p.y + 0.6, p.z, '💎 산산조각!', 'big');
          break;
        }
        case 'thaw': {
          const c = this.sandbox.ragdoll.center();
          vfx.burst({ x: c.x, y: c.y, z: c.z }, { count: 12, speed: 2.2, c0: [0.85, 0.95, 1], c1: [0.7, 0.8, 0.9], life: 0.9, size: 0.4, sizeEnd: 1.3, gravity: -0.6, drag: 2, alpha: 0.3, pool: 'smoke' });
          au.frozenComplete();
          break;
        }
        case 'zap': {
          // 전기 아크는 빔 업데이트에서 그리고, 여기선 스파크만
          vfx.burst({ x: ev.x, y: ev.y, z: ev.z }, { count: 2, speed: 4, c0: [0.8, 0.96, 1], c1: [0.35, 0.65, 1], life: 0.3, size: 0.08, sizeEnd: 0.01, gravity: 8, drag: 1, pool: 'sparks' });
          break;
        }
        case 'dot': {
          if (ev.amount >= 0.8) ui.damage(ev.x, ev.y + 0.2, ev.z, ev.amount, { crit: false, source: ev.source });
          break;
        }
        case 'coins': {
          if (ev.amount > 0) au.coin(Math.floor(Math.random() * 6));
          if (ev.x !== null && ev.x !== undefined && ev.amount >= 4) ui.coinPopup(ev.x, ev.y + 0.3, ev.z, ev.amount);
          this.dirty = true;
          break;
        }
        case 'combo': {
          au.comboUp(ev.combo);
          break;
        }
        case 'blast': break;
        case 'comboEnd': break;
      }
    }
  }

  onRespawn(ev) {
    // 새 더미 뷰 생성 + 등장 연출
    if (this.dummyView) this.dummyView.dispose();
    this.dummyView = new DummyView(this.scene, this.sandbox.skin.id);
    this.clearStuck();
    const st = this.sandbox.stage;
    const vfx = this.vfx;
    const rd = this.sandbox.ragdoll;
    const c = rd.center();
    vfx.ring({ x: c.x, y: 0.05, z: c.z }, { floor: true, color: 0x9be8ff, from: 0.2, to: 2.8, dur: 0.6 });
    vfx.ring({ x: c.x, y: st.height - 0.5, z: c.z }, { floor: true, color: 0xffe9a8, from: 0.2, to: 1.6, dur: 0.5 });
    vfx.flash({ x: c.x, y: Math.max(0.4, c.y), z: c.z }, { color: 0xcff3ff, from: 0.5, to: 3.2, dur: 0.5 });
    vfx.burst({ x: c.x, y: Math.max(0.3, c.y), z: c.z }, { count: 26, speed: 3.4, c0: [1, 0.95, 0.7], c1: [0.5, 0.8, 1], life: 0.9, size: 0.1, sizeEnd: 0.02, gravity: 2.5, drag: 1.8, pool: 'sparks', jitter: 0.6 });
    this.audio.respawnDrop();
    this.awaitLanding = true;
    // 등장 직후 잠깐 반짝임
    this.dummyView.applyTint({ flash: 0.6, freeze: 0, frozen: false, burn: 0 });
    if (this.ui) { this.ui.refreshAll(); }
  }

  // ── 메인 루프 ──────────────────────────────────────────────
  start() {
    this.prevT = performance.now();
    this._frames = 0;
    const tick = () => {
      this._raf = requestAnimationFrame(tick);
      const now = performance.now();
      let realDt = (now - this.prevT) / 1000;
      this.prevT = now;
      if (realDt > 0.05) realDt = 0.05;
      if (realDt <= 0) realDt = 1 / 60;
      this.update(realDt);
    };
    this._raf = requestAnimationFrame(tick);
  }

  update(realDt) {
    // 히트스톱 / 슬로우모션
    let timeScale = 1;
    if (this.hitstop > 0) { this.hitstop -= realDt; timeScale = 0.04; }
    else if (this.slowmo > 0) { this.slowmo -= realDt; timeScale = 0.32; }
    const dt = realDt * timeScale;
    this.time += realDt;

    // 쿨다운
    for (const id in this.cooldowns) if (this.cooldowns[id] > 0) this.cooldowns[id] -= realDt;

    // 색감/셰이크 감쇠
    this.trauma = Math.max(0, this.trauma - realDt * 1.7);
    this.fovKick += (0 - this.fovKick) * Math.min(1, realDt * 11);

    // 조준/빔
    if (this.beam) this.updateBeams(realDt, dt);

    // 잡기
    this.sandbox.autoGetUp = !this.grab;
    if (this.grab) this.applyGrab(realDt);
    this.sandbox.ragdoll.look = lerp(this.sandbox.ragdoll.look, this.lookT, Math.min(1, realDt * 8));

    // 물리
    const dmBefore = this.sandbox.dummy;
    this.sandbox.step(dt);

    // 투사체/설치물
    this.updateProjectiles(dt);

    // 이벤트
    const evs = this.sandbox.drainEvents();
    if (evs.length) { for (const e of evs) { (window.__evLog || (window.__evLog = [])).push(e.type + (e.source ? ':' + e.source : '')); if (window.__evLog.length > 80) window.__evLog.shift(); } this.handleEvents(evs); }

    // 더미 3D 동기화
    const dm = this.sandbox.dummy, rd = this.sandbox.ragdoll;
    if (this.dummyView) {
      this.dummyView.sync(rd);
      let face = 'normal';
      if (!dm.alive) face = 'ko';
      else if (dm.frozen || dm.convulse > 0 || dm.burning > 0 || dm.hp / dm.maxHp < 0.5) face = 'dizzy';
      this.dummyView.setFace(face);
      this.dummyView.applyTint({
        flash: dm.hitFlash, freeze: dm.freeze, frozen: dm.frozen,
        burn: dm.burning > 0 ? 0.85 : 0,
      });
    }
    // 불타는 더미 이펙트
    if (dm.burning > 0 && dm.alive) {
      const cc = rd.center();
      this.vfx.burning({ x: cc.x, y: cc.y + 0.15, z: cc.z }, dt, 1.3);
      this.audio.crackle(dt, true);
    }
    // 얼어붙은 더미 반짝임
    if (dm.frozen && dm.alive) {
      const cc = rd.center();
      if (Math.random() < dt * 16) this.vfx.frost({ x: cc.x, y: cc.y, z: cc.z }, dt, { rate: 1 });
      if (Math.random() < dt * 10) this.vfx.sparks.spawn({ x: cc.x + (Math.random() - 0.5) * 0.7, y: cc.y + (Math.random() - 0.5) * 0.8, z: cc.z + (Math.random() - 0.5) * 0.7, vx: 0, vy: 0.3, vz: 0, life: 0.6, s0: 0.1, s1: 0.01, c0: [0.9, 0.98, 1], c1: [0.5, 0.8, 1], gravity: 0, drag: 1, pool: 'sparks' });
    }
    // 골드 더미 반짝임
    if (dm.alive && this.sandbox.skin.id === 'gold') {
      this._sparkleT -= dt;
      if (this._sparkleT <= 0) {
        this._sparkleT = 0.09;
        const n = rd.nodes[(Math.random() * rd.nodes.length) | 0];
        this.vfx.sparks.spawn({ x: n.x + (Math.random() - 0.5) * 0.3, y: n.y + (Math.random() - 0.5) * 0.3, z: n.z + (Math.random() - 0.5) * 0.3, vx: 0, vy: 0.5, vz: 0, life: 0.5, s0: 0.14, s1: 0.01, c0: [1, 0.95, 0.6], c1: [1, 0.8, 0.2], gravity: 0, drag: 1, pool: 'sparks' });
      }
    }
    // 로봇 스파크
    if (dm.alive && this.sandbox.skin.id === 'robot' && dm.hurtTimer > 0 && Math.random() < dt * 30) {
      const n = rd.nodes[(Math.random() * rd.nodes.length) | 0];
      this.vfx.sparks.spawn({ x: n.x, y: n.y, z: n.z, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 4, life: 0.4, s0: 0.08, s1: 0.01, c0: [0.7, 0.95, 1], c1: [0.3, 0.6, 1], gravity: 10, drag: 1, bounce: 0.3, floorR: 0.03, pool: 'sparks' });
    }
    // 박힌 수리검 추적
    for (const s of this.stuck) {
      const n = rd.nodes[s.nodeIdx];
      s.mesh.position.set(n.x + s.ox, n.y + s.oy, n.z + s.oz);
    }

    // 스테이지 애니메이션
    if (this.stageInfo?.update) this.stageInfo.update(dt, this.time);
    // VFX
    this.vfx.update(dt);
    // 카메라 & 뷰모델
    this.updateCamera(realDt);
    this.viewModel.update(realDt, { firing: !!this.beam, dragging: !!this.grab });
    // UI
    if (this.ui) this.ui.update(realDt);
    // 주기 저장
    this._saveT += realDt;
    if (this._saveT > 2.0) { this._saveT = 0; if (this.dirty || this.save.coins !== (this._lastSavedCoins ?? this.save.coins)) { this._lastSavedCoins = this.save.coins; this.persist(); } }

    // 렌더
    this.renderer.render(this.scene, this.camera);
    this._frames++;
    if (this._frames === 3 && this.ui) {
      const ld = document.getElementById('loading'); if (ld) ld.classList.add('done');
      if (!this.save.seenHint) {
        this.save.seenHint = true;
        this.ui.hint('도구를 골라 더미를 탭! 「잡기」로 끌어 던지거나, 두 손가락으로 카메라 회전', 6);
        this.persist();
      }
    }
  }
}
