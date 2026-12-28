// game.js — RAGDOL 메인 컨트롤러: 공원 3인칭 플레이어 · 카메라 · 입력(키보드/터치) · 무기 17종 · 재해/스캔 연출
import * as THREE from '../vendor/three.module.js';
import {
  WEAPON_BY_ID, WEAPON_IDS, SKINS, STAGES, SAVE_KEY, sanitizeSave, saveToString,
  buyWeapon, buySkin, selectSkin, selectStage, comboMult, PART_LABEL, PLAYER, DISASTERS,
  equipWeapon, unequipWeapon, isRangedWeapon, SLOT_COUNT, CAMERA_PITCH, DINO_SPECIES,
  isGunWeapon, isScaryWeapon, isDroppableWeapon, GIANT, PET_DEFS, sanitizePlayerSkin, defaultPlayerSkin,
  HERO, HERO_SKILL_BY_ID, HERO_SKILL_IDS, UT_CHARS, UT_BY_ID, UT_IDS, UT,
  MEDIEVAL, MEDIEVAL_ARMOR, HORSE_COLORS,
} from './config.js?v=17';
import { Sandbox, AGENT_NET_KINDS, WANTED_CULPRIT_KINDS, packAgentsSnapshot, packHelisSnapshot, packWantedSnapshot, packUtSnapshot } from './combat.js?v=17';
import { Ragdoll, clamp, lerp } from './physics.js?v=17';
import { AudioEngine } from './audio.js?v=17';
import { Vfx, makeLightningPoints } from './effects.js?v=17';
import { DummyView, ViewModel, HandTool, LionView, DinoView, HeliView, PetView, HeroFx, applyHeroLook, buildSingleToolModel, setDinoHp } from './models.js?v=17';
import { buildStage, buildStageEnvironment } from './stages.js?v=17';
import { UtCharView, UtSkillFx } from './undertale.js?v=17';
import { writeHumanPose, lerpAngle } from './humanoid.js?v=17';
import { Party, normalizeRoomCode, isValidRoomCode } from './party.js?v=17';
import { setDummyArmor, SwordView, HorseView } from './medieval.js?v=17';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _camEuler = new THREE.Euler(0, 0, 0, 'YXZ');
// v14: 멀티플레이 공룡·펫 스냅샷 인덱스 (페이로드 절약용 — 상태/애니메이션을 번호로 보낸다)
const DINO_NET_STATES = ['pen', 'escape', 'hunt', 'skill', 'bite', 'slash', 'eat', 'dead'];
const DINO_NET_ANIMS = ['idle', 'walk', 'run', 'bite', 'slash', 'skill', 'eat', 'dead'];
const PET_NET_STATES = ['idle', 'walk', 'bite', 'chew', 'swallow', 'dead'];
const PET_NET_ANIMS = ['idle', 'walk', 'run', 'eat', 'dead'];
const GIANT_NET_SKINS = ['crash', 'wood', 'gold', 'robot']; // 거인 외형(스냅샷에 함께 실어 양쪽 화면 색을 맞춘다)
const _r1 = (v) => Math.round((+v || 0) * 10) / 10;
const _r2 = (v) => Math.round((+v || 0) * 100) / 100;
const _zAxis = new THREE.Vector3(0, 0, 1);
const _dirTmp = new THREE.Vector3();

const SKIN_FX = {
  crash: { palette: [1, 0.82, 0.38], debrisColors: [0xffc233, 0x2d3142, 0xff6b35, 0xf2e3c6] },
  wood: { palette: [0.96, 0.8, 0.52], debrisColors: [0xb07a45, 0x7a4f28, 0xd9b382, 0x8a5a2b] },
  gold: { palette: [1, 0.9, 0.45], debrisColors: [0xffd24a, 0xffe680, 0xb8860b, 0xfff3c4] },
  robot: { palette: [0.68, 0.95, 1], debrisColors: [0xb8c2d0, 0x394152, 0x22d3ee, 0x7c8799] },
  hero: { palette: [0.55, 0.78, 1], debrisColors: [0x4f8ef7, 0x1e2a44, 0xffd23f, 0xffffff] },
};
const BREAK_COLORS = {
  crateTower: [0xb9834a, 0x8a5a34, 0x6b4425, 0xd9a35e],
  scarecrow: [0xb54a3a, 0xe3cc84, 0x8a5a34, 0x6b4425],
  sign: [0xf3e3b8, 0x8a5a34, 0x7a4f28, 0xd9c9a4],
  bench: [0x9c6b3d, 0x3f3a35, 0x6b4425, 0xb07a45],
  fence: [0xf1ece0, 0xd9d2c2, 0xa9743f],
  barrel: [0x8a5a34, 0x6b4425, 0x3a3f48, 0xa9743f],
  haybale: [0xd9b85a, 0xc9a64a, 0x8a6b30, 0x6b4a2a],
  marketStall: [0xb3282e, 0xf1e6c8, 0xa9743f, 0x6b4425],
};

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
    renderer.setClearColor(0x9fd4f5, 1);
    const qs = (() => { try { return new URLSearchParams(location.search); } catch { return null; } })();
    this.qaNoShadow = !!(qs && qs.has('noshadow'));
    this.qaNoReload = !!(qs && qs.has('noreload')); // QA에서 컨텍스트 복구 시 페이지 새로고침을 건너뜀
    renderer.shadowMap.enabled = !this.qaNoShadow;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;
    this.maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 1);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this._envRT = null;
    this.scene = new THREE.Scene();

    // ── 씬/카메라 ──
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 430);
    this.scene.add(this.camera);
    this.baseFov = 62;
    this._pv = new THREE.Vector3();

    // ── 조명 (따뜻한 주 태양광 + 시원한 하늘/잔디 Hemisphere + 은은한 역광 rim) ──
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x9fb4c8, 0.9);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    // 그림자 해상도: 아이패드(넓은 화면)=4096, 아이폰(작은 화면)=2048, 데스크톱=4096 (과도한 메모리 방지)
    const touchDev = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const smallScreen = Math.min(window.innerWidth || 1000, window.innerHeight || 700) < 600;
    const shadowRes = this.qaNoShadow ? 1024 : (touchDev && smallScreen ? 2048 : 4096);
    this.sun.shadow.mapSize.set(shadowRes, shadowRes);
    this.sun.shadow.camera.left = -8; this.sun.shadow.camera.right = 8;
    this.sun.shadow.camera.top = 9; this.sun.shadow.camera.bottom = -6;
    this.sun.shadow.camera.near = 0.5; this.sun.shadow.camera.far = 60;
    this.sun.shadow.bias = -0.00025; this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    // 은은한 역광 (rim) — 더미·공룡·건물·플레이어 실루엣에 하늘빛 테두리
    this.rim = new THREE.DirectionalLight(0xbfe4ff, 0.55);
    this.scene.add(this.rim); this.scene.add(this.rim.target);
    this.fill = new THREE.PointLight(0x9ad8ff, 0, 30, 1.6);
    this.scene.add(this.fill);
    this._sunBase = new THREE.Vector3(14, 24, 12);

    // ── VFX / 뷰 / 샌드박스 ──
    this.vfx = new Vfx(this.scene, this.camera, this.renderer);
    this.viewModel = new ViewModel(this.camera);
    this.handTool = new HandTool(this.scene);
    this.sandbox = new Sandbox({ save: this.save, seed: 20261225 }); // 고정 시드 — 멀티플레이에서 모두 같은 공원(같은 더미 배치)을 본다
    this.sandbox.save = this.save;
    this.save = this.sandbox.save;
    // v15: 저장된 '버튼 작게' 설정을 시작 시 바로 적용 (body.compact-buttons)
    try { if (document.body) document.body.classList.toggle('compact-buttons', this.save.compactButtons === true); } catch (e) { /* ignore */ }

    // 플레이어 포즈 리그 + 히어로 모델 (v9: 부위별 커스텀 스킨 적용)
    this.playerRd = new Ragdoll({ gravity: 0, halfX: 36, halfZ: 36, height: 20, x: 0, z: 0 });
    this.playerView = new DummyView(this.scene, 'hero');
    applyHeroLook(this.playerView, this.save.playerSkin);
    this.playerFacing = Math.PI;
    this.walkPhase = 0;
    this.playerAnim = null;
    this.slashDir = 1;
    this._airSmooth = 0;
    this.viewMode = 'third';
    // v12: 히어로 변신 연출(망토·오라·눈 발광) + 자세/입력 상태
    this.heroFx = new HeroFx(this.scene);
    this.heroVis = { pose: 'normal', transformT: 0, laserOn: false, flyUpBtn: false, flyDownBtn: false, laserBeams: false, laserEnd: null };

    this.stage = null; this.stageInfo = null;
    this.weaponDefs = WEAPON_BY_ID; // 무기 정의 참조 (QA·디버그에서 현재 도구의 실제 수치 확인용)
    this.stageDefs = STAGES;        // 맵 정의 참조 (v9: 거인의 집 포함 5곳)
    this.tool = null;
    this.slot = 0;
    this.ads = false; this.adsT = 0; this._adsMousePid = null;
    this.cooldowns = Object.fromEntries(WEAPON_IDS.map((id) => [id, 0]));
    this.pendingStrikes = [];
    this.projectiles = [];
    this.dynamites = [];
    this.c4s = [];
    this.flares = [];
    this.meteors = [];
    this.pendingMeteorsVisual = [];
    this.stuck = [];
    this.blackhole = null;
    this.tornado = null;
    this.beam = null;
    this.grab = null;
    this.railBeam = null;
    this.attackHeld = false;
    this.aimInfo = null;
    this.camFwd = { x: 0, y: 0, z: -1 };
    this.aimMinT = 2;
    this.trauma = 0; this.fovKick = 0; this.hitstop = 0; this.slowmo = 0;
    this.time = 0; this.prevT = 0; this.dirty = false; this._saveT = 0;
    this.pointers = new Map();
    this.pinch = null;
    this.cam = { yaw: 0, pitch: 0.34, zoomMul: 1, dist: 5.6, target: new THREE.Vector3(0, 1.42, 12.5) };
    this.renderScale = 1; this._dynAcc = 0; this._dynN = 0;
    this.baseDist = 5.6;
    this.keys = new Set();
    this.joy = { x: 0, y: 0, active: false, id: -1 };
    this.ui = null;
    this.crosshair = document.getElementById('crosshair');
    this.scopeEl = document.getElementById('scope-overlay');
    this._beamT = 0; this._arcT = 0; this._sparkleT = 0; this._lightT = 0;
    this.dummyViews = new Map();
    this.pitchRecoil = 0;             // 조준 중 반동으로 아직 시선(pitch)에 얹히는 중인 양(rad)
    this.party = null; this.partyStatus = ''; this.remoteAvatars = new Map(); this._peerSkins = new Map(); this.lionViews = [];
    this.dinoViews = []; this.heliViews = new Map(); this.keyViews = new Map(); this._nearGate = null;
    this.petViews = new Map(); this._nearPet = null; // v11: 거대 고양이·개 뷰 · 근처 펫 하우스 소환 패드
    this.utViews = new Map();                   // v13: 언더테일 캐릭터 12종 뷰
    this.utFx = new UtSkillFx(this.scene); this.utFx.setVfx(this.vfx); // v13: 언더테일 소환·스킬 VFX 매니저
    // v9: 바닥에 버린 총 뷰 · 총을 든 더미의 손 무기 뷰
    this.droppedViews = new Map(); this.dummyGunViews = new Map();
    // v16: 중세시대 마을 기사 — 손에 든 롱소드 뷰 · 말을 탄 기마병의 말 뷰
    this.knightSwords = new Map(); this.knightHorses = new Map();

    this.applyStage(this.sandbox.stage.id);
    this.faceAnimT = 0;
    this.syncStageExtras();
    // 7칸 인벤토리: 저장된 슬롯(없으면 첫 번째 장착 칸)의 도구로 시작
    const startSlot = (this.save.equipped[this.save.slot ?? 0]) ? (this.save.slot ?? 0) : Math.max(0, this.save.equipped.findIndex((x) => !!x));
    this._applySlot(startSlot);
    this.persist = this.persist.bind(this);
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.persist(); });
    window.addEventListener('pagehide', this.persist);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.ui) this.ui.toast('렌더링을 복구하는 중…'); }, false);
    canvas.addEventListener('webglcontextrestored', () => {
      // three r169는 컨텍스트 복구 후 텍스처 캐시(_sources)가 낡아 텍스처가 검게 나오는 문제가 있어,
      // 상태를 저장하고 페이지를 새로고침해 확실하게 복구한다 (1분에 2회까지, 이후에는 재질 재업로드만 시도)
      let allowReload = !this.qaNoReload;
      if (allowReload) {
        try {
          const k = '__ragdol_ctx_reload', rec = JSON.parse(sessionStorage.getItem(k) || 'null'), now = Date.now();
          if (rec && now - rec.t < 60000 && rec.n >= 2) allowReload = false;
          else sessionStorage.setItem(k, JSON.stringify({ t: rec && now - rec.t < 60000 ? rec.t : now, n: (rec && now - rec.t < 60000 ? rec.n : 0) + 1 }));
        } catch { /* ignore */ }
      }
      if (allowReload) { this.persist(); try { location.reload(); } catch { /* ignore */ } return; }
      this.resize();
      try {
        this.scene.traverse((o) => {
          const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
          for (const m of mats) {
            // 텍스처 캐시를 비우기 위해 새 Texture로 교체
            for (const k of ['map', 'emissiveMap', 'alphaMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap']) {
              const t = m[k];
              if (t && t.isTexture && t.image) {
                const nt = t.clone(); nt.source = new THREE.Source(t.image); nt.needsUpdate = true; m[k] = nt;
              }
            }
            m.needsUpdate = true;
          }
        });
        this.stageInfo?.retexture?.();
        // PMREM 환경맵도 컨텍스트 복구 후 다시 생성 (예전 GPU 텍스처는 사라졌다)
        try {
          if (this._envRT) { this._envRT.dispose(); this._envRT = null; }
          this._envRT = buildStageEnvironment(this.pmrem, this.sandbox.stage.id);
          this.scene.environment = this._envRT ? this._envRT.texture : null;
          this.scene.environmentIntensity = this.stageInfo?.envIntensity ?? 0.3;
          this._applyAnisotropy(this.stage.group);
        } catch { /* ignore */ }
        this.sun.shadow.needsUpdate = true;
      } catch (err) { console.warn('context restore', err); }
    }, false);
    this.bindKeyboard();
    this.bindCanvas();
    this.bindTouchControls();
    this.resize();
    // 초기 더미 뷰 생성
    for (const ev of this.sandbox.drainEvents()) this.handleEvents([ev]);
    this.warmup();
  }

  // 모든 셰이더 프로그램을 부팅 시 미리 컴파일 (첫 발사·폭발 때의 셰이더 컴파일 멈칫임 방지)
  warmup() {
    try { this.renderer.compile(this.scene, this.camera); } catch (err) { console.warn('warmup compile', err); }
  }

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
    this._sunBase.set(inf.sunPos[0], inf.sunPos[1], inf.sunPos[2]);
    if (inf.fill) { this.fill.color.setHex(inf.fill[0]); this.fill.intensity = inf.fill[1]; this.fill.position.set(inf.fill[2][0], inf.fill[2][1], inf.fill[2][2]); }
    else { this.fill.intensity = 0; }
    // 역광(rim) — 태양 반대쪽에서 시원한 하늘빛으로 실루엣을 살린다
    this.rim.color.setHex(inf.rimColor ?? 0xbfe4ff); this.rim.intensity = inf.rimIntensity ?? 0.55;
    const ss = inf.shadowSize ?? 8;
    this.sun.shadow.camera.left = -ss; this.sun.shadow.camera.right = ss;
    this.sun.shadow.camera.top = ss; this.sun.shadow.camera.bottom = -ss * 0.75;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.scene.background = new THREE.Color(inf.bg);
    this.scene.fog = inf.fog ? new THREE.Fog(inf.fog[0], inf.fog[1], inf.fog[2]) : null;
    // PMREM 절차적 환경맵 (하늘·태양·지평선·지면을 담은 IBL) — 금속·유리·물·도로에 실제 하늘빛 반사
    try {
      if (this._envRT) { this._envRT.dispose(); this._envRT = null; }
      this._envRT = buildStageEnvironment(this.pmrem, id);
      this.scene.environment = this._envRT ? this._envRT.texture : null;
      this.scene.environmentIntensity = inf.envIntensity ?? 0.55;
    } catch (err) { console.warn('env', err); this.scene.environment = null; }
    // 모든 텍스처에 최대 이방성 필터링(최대 16) — 도로·잔디·건물 원근 질감 선명하게
    this._applyAnisotropy(this.stage.group);
    this.vfx.floorY = 0;
    this.vfx.clearAll();
    this.cam.zoomMul = 1;
    this.syncLionViews();
    this.syncStageExtras();
    this.warmup();
  }
  _applyAnisotropy(root) {
    try {
      const seen = new Set();
      root.traverse((o) => {
        if (!o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || seen.has(m)) continue; seen.add(m);
          for (const k of ['map', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'normalMap']) {
            const t = m[k];
            if (t && t.isTexture && t.anisotropy !== this.maxAniso) { t.anisotropy = this.maxAniso; t.needsUpdate = true; }
          }
        }
      });
    } catch { /* ignore */ }
  }

  // 공룡·헬기·열쇠 드롭 3D 뷰를 시뮬레이션 상태에 맞춘다 (스테이지 전환·리셋 때 호출)
  syncStageExtras() {
    for (const v of this.petViews.values()) v.dispose();
    this.petViews.clear();
    this._clearKnightViews();
    // v13: 언더테일 캐릭터 뷰·스킬 이펙트 정리 (스테이지 전환·리셋)
    for (const v of this.utViews.values()) { try { v.dispose(); } catch { /* ignore */ } }
    this.utViews.clear();
    if (this.utFx) this.utFx.clear();
    for (const v of this.dinoViews) v.dispose();
    this.dinoViews = [];
    const spById = Object.fromEntries(DINO_SPECIES.map((s) => [s.id, s]));
    for (const dn of (this.sandbox.dinos || [])) {
      const sp = dn.sp || spById[dn.speciesId] || DINO_SPECIES[0];
      this.dinoViews.push(new DinoView(this.scene, sp));
    }
    for (const v of this.heliViews.values()) v.dispose();
    this.heliViews.clear();
    for (const h of (this.sandbox.helis || [])) { const v = new HeliView(this.scene); this.heliViews.set(h.id, v); }
    for (const v of this.keyViews.values()) this.removeObj(v);
    this.keyViews.clear();
    for (const k of (this.sandbox.keyDrops || [])) this.addKeyView(k);
  }

  addKeyView(k) {
    const g = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.85, roughness: 0.22, emissive: 0x664400, emissiveIntensity: 0.6 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 18), gold); ring.rotation.y = Math.PI / 2; ring.castShadow = true; g.add(ring);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), gold); stem.rotation.z = Math.PI / 2; stem.position.x = 0.23; g.add(stem);
    for (const sx of [0.3, 0.4]) { const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.13, 0.05), gold); tooth.position.set(sx, -0.075, 0); g.add(tooth); }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(glow);
    g.position.set(k.x, 0.75, k.z);
    this.scene.add(g);
    this.keyViews.set(k.id, g);
  }

  _clearKnightViews() {
    for (const s of this.knightSwords.values()) { try { s.dispose(); } catch { /* ignore */ } }
    this.knightSwords.clear();
    for (const h of this.knightHorses.values()) { try { h.dispose(); } catch { /* ignore */ } }
    this.knightHorses.clear();
  }
  // v16: 중세시대 마을 — 더미 갑옷·손에 든 기사 검·말(기마병) 뷰를 시뮬레이션 상태에 맞춘다
  updateKnightViews(realDt) {
    const sb = this.sandbox;
    const dummies = sb.dummies || [];
    // 제거된 더미의 검·말 정리
    if (this.knightSwords.size) {
      const live = new Set(); for (const d of dummies) if (d.medieval) live.add(d.id);
      for (const [id, sw] of this.knightSwords) if (!live.has(id)) { sw.dispose(); this.knightSwords.delete(id); }
      for (const [id, hs] of this.knightHorses) if (!live.has(id)) { hs.dispose(); this.knightHorses.delete(id); }
    }
    const life = sb._medHostile ? sb : null; void life;
    for (const dm of dummies) {
      if (!dm.medieval) continue;
      const view = this.dummyViews.get(dm.id);
      if (view) setDummyArmor(view, dm.armorIdx);
      const hn = dm.rd.node('handR');
      const S = MEDIEVAL.sword;
      let sw = this.knightSwords.get(dm.id);
      if (!sw) { sw = new SwordView(this.scene); this.knightSwords.set(dm.id, sw); }
      const swVis = dm.alive && dm.rd.state === 'kin';
      if (swVis) {
        const fx = Math.sin(dm.ai.facing), fz = Math.cos(dm.ai.facing);
        let pitch = 0.92 + Math.sin(sb.time * 2.2 + dm.id * 1.7) * 0.06, roll = 0;
        if (dm.attackAnim > 0.015) {
          const k = clamp(1 - dm.attackAnim / S.dur, 0, 1);
          pitch = k < 0.4 ? 0.92 + (k / 0.4) * 1.14 : 2.06 - ((k - 0.4) / 0.6) * 2.78;
          roll = k < 0.4 ? 0 : -((k - 0.4) / 0.6) * 0.55;
        } else if (dm.ai.state === 'knightChase') pitch = 1.02 + Math.sin(sb.time * 9 + dm.id) * 0.05;
        sw.update(realDt, { vis: true, x: hn.x + fx * 0.05, y: hn.y + 0.02, z: hn.z + fz * 0.05, facing: dm.ai.facing, pitch, roll });
      } else sw.update(realDt, { vis: false });
      // 말 — 살아 있을 땐 타고 있을 때만(기승 중), KO 시엔 낙마하며 옆으로 쓰러진다
      let hs = this.knightHorses.get(dm.id);
      const horseVis = !!dm.mounted && (dm.alive ? dm.rd.state === 'kin' : true);
      if (horseVis) {
        if (!hs) { hs = new HorseView(this.scene, dm.horseColor || 0); this.knightHorses.set(dm.id, hs); }
        hs.update(realDt, { vis: true, x: dm.ai.x, z: dm.ai.z, yaw: dm.ai.facing, phase: dm.ai.phase || 0, move: dm.ai.moveAmt || 0, run: dm.ai.runAmt || 0, dead: !dm.alive });
      } else if (hs) hs.update(realDt, { vis: false });
    }
  }

  updateStageExtras(realDt) {
    this.updateKnightViews(realDt);
    for (let i = 0; i < this.dinoViews.length; i++) {
      const dn = this.sandbox.dinos[i];
      if (dn) { this.dinoViews[i].update(realDt, dn); setDinoHp(this.dinoViews[i], dn.hp, dn.maxHp, dn.alive); }
    }
    // v9: 바닥에 버린 총 3D 뷰
    const dws = this.sandbox.droppedWeapons || [];
    for (const [id, v] of this.droppedViews) {
      if (!dws.some((w) => w.id === id)) { this.removeObj(v); this.droppedViews.delete(id); }
    }
    for (const w of dws) {
      let v = this.droppedViews.get(w.id);
      if (!v) {
        v = buildSingleToolModel(w.weaponId);
        if (!v) continue;
        v.rotation.order = 'YXZ';
        this.scene.add(v);
        this.droppedViews.set(w.id, v);
      }
      if (w.holderId >= 0) { v.visible = false; continue; }
      v.visible = true;
      const sc = w.rest ? 0.9 : 0.95;
      v.scale.setScalar(sc);
      v.position.set(w.x, w.rest ? 0.14 : Math.max(0.14, w.y), w.z);
      v.rotation.set(0, w.rest ? w.id * 1.7 : w.rot, Math.PI / 2);
    }
    // v9: 총을 든 더미의 손에 3D 총기 모델 부착
    const armed = new Map();
    for (const dm of this.sandbox.dummies) { if (dm.alive && dm.gunId) armed.set(dm.id, dm); }
    for (const [id, h] of this.dummyGunViews) {
      if (!armed.has(id)) { this.removeObj(h.root); this.dummyGunViews.delete(id); }
    }
    for (const [id, dm] of armed) {
      let h = this.dummyGunViews.get(id);
      if (!h) { h = new HandTool(this.scene); h.setTool(dm.gunId); h._weaponId = dm.gunId; this.dummyGunViews.set(id, h); }
      if (h._weaponId !== dm.gunId) { h.setTool(dm.gunId); h._weaponId = dm.gunId; }
      h.root.visible = true;
      const hn = dm.rd.node('handR');
      const fx = Math.sin(dm.ai.facing), fz = Math.cos(dm.ai.facing);
      const s = dm.scale || 1;
      h.root.scale.setScalar(0.84 * s);
      h.root.position.set(hn.x + fx * 0.03 * s, hn.y + 0.02 * s + (dm.isGiant ? 0 : 0), hn.z + fz * 0.03 * s);
      h.root.up.set(0, 1, 0);
      h.root.lookAt(hn.x + fx * 0.03 * s - fx, hn.y + 0.02 * s - 0.01, hn.z + fz * 0.03 * s - fz);
      h.update(realDt, { firing: dm.attackAnim > 0.04 });
    }
    const helis = this.sandbox.helis || [];
    if (helis.length !== this.heliViews.size || helis.some((h) => !this.heliViews.has(h.id))) {
      for (const [id, v] of this.heliViews) { if (!helis.some((h) => h.id === id)) { v.dispose(); this.heliViews.delete(id); } }
      for (const h of helis) if (!this.heliViews.has(h.id)) this.heliViews.set(h.id, new HeliView(this.scene));
    }
    for (const h of helis) { const v = this.heliViews.get(h.id); if (v) v.update(realDt, h); }
    // 열쇠 드롭 뷰
    const drops = this.sandbox.keyDrops || [];
    for (const [id, v] of this.keyViews) {
      if (!drops.some((k) => k.id === id)) { this.removeObj(v); this.keyViews.delete(id); }
    }
    for (const k of drops) {
      if (!this.keyViews.has(k.id)) this.addKeyView(k);
      const v = this.keyViews.get(k.id);
      v.position.y = 0.75 + Math.sin(this.time * 3 + k.id) * 0.12;
      v.rotation.y += realDt * 2.2;
    }
  }

  switchStage(id) {
    if (!selectStage(this.save, id)) return;
    this.clearTransient();
    this.sandbox.setStage(id);
    this.applyStage(id);
    const ps = this.sandbox.player;
    this.cam.target.set(ps.x, 1.42, ps.z);
    this.cam.yaw = 0; this.cam.pitch = 0.34;
    this.playerFacing = Math.PI; this.walkPhase = 0;
    this.resize();
    this.persist();
    if (this.party && this.party.active) { this.party.setStageId(id); this.party.sendStage(id); }
    if (this.ui) this.ui.refreshAll();
  }

  equipSkin(id) {
    if (!selectSkin(this.save, id)) return;
    this.clearTransient();
    this.sandbox.setSkin(id);
    this.persist();
    if (this.ui) this.ui.refreshAll();
  }

  resetPark() { this._doResetPark(false); }
  _doResetPark(remote) {
    this.clearTransient();
    this.sandbox.resetAll({ drop: true });
    const ps = this.sandbox.player;
    this.cam.target.set(ps.x, 1.42, ps.z);
    this.cam.yaw = 0; this.cam.pitch = 0.34;
    this.pitchRecoil = 0;
    this.playerFacing = Math.PI; this.walkPhase = 0;
    if (!remote) this._netAct({ k: 'reset' });
    if (this.ui) { this.ui.toast(remote ? '🔄 방장이 공원을 리셋했어요!' : '🔄 공원을 처음 상태로 리셋했어요!'); this.ui.refreshAll(); }
  }

  reviveAllDummies() {
    const n = this.sandbox.reviveAll();
    this._netAct({ k: 'reviveAll' });
    if (this.ui) this.ui.toast(n > 0 ? `🩺 전체 부활! ${n}마리 회복` : '부활할 더미가 없어요');
  }

  triggerDisaster(type) {
    this.audio.ensure();
    const res = this.sandbox.disaster(type);
    if (res && res.ok) this._netAct({ k: 'disaster', type });
    return res;
  }

  clearTransient() {
    for (const p of this.projectiles) this.removeObj(p.mesh);
    this.projectiles.length = 0;
    for (const d of this.dynamites) this.removeObj(d.mesh);
    this.dynamites.length = 0;
    for (const d of this.c4s) this.removeObj(d.mesh);
    this.c4s.length = 0;
    for (const f of this.flares) this.removeObj(f.mesh);
    this.flares.length = 0;
    this.spinT = 0;
    for (const m of this.meteors) this.removeObj(m.mesh);
    this.meteors.length = 0;
    this.pendingMeteorsVisual.length = 0;
    if (this.vfx._holdOwner === this.meteors) { this.vfx._holdOwner = null; this.vfx.clearHoldLight(this.meteors); }
    for (const s of this.stuck) this.removeObj(s.mesh);
    this.stuck.length = 0;
    if (this.blackhole) { this.blackhole.vortex.dispose(); this.sandbox.blackholeStop(); this.audio.setLoop('blackhole', false); this.blackhole = null; }
    this.disposeTornadoFx();
    this.stopBeam();
    this.endGrab(false);
    if (this.railBeam) { this.railBeam = null; this.vfx.setBeam(2, null); }
    this.pendingStrikes.length = 0;
    for (const id of WEAPON_IDS) this.cooldowns[id] = 0;
    // v12: 히어로 비행·눈 레이저 입력 초기화
    this.heroVis.laserOn = false; this.heroVis.flyUpBtn = false; this.heroVis.flyDownBtn = false;
    if (this.sandbox.hero) { this.sandbox.setHeroLaser(false); this.sandbox.setHeroFlyInput(false, false); }
    this.vfx.setBeam(0, null); this.vfx.setBeam(1, null);
    if (this.audio.stopAllLoops) this.audio.stopAllLoops();
  }

  removeObj(m) {
    if (!m) return;
    this.scene.remove(m);
    m.traverse?.((o) => {
      if (o.isMesh || o.isSprite) {
        if (o.geometry && !o.userData.sharedGeo) o.geometry.dispose();
        if (o.material && !o.userData.sharedMat) o.material.dispose();
      }
    });
  }

  toggleMute() {
    this.save.mute = !this.save.mute;
    this.audio.setMuted(this.save.mute);
    if (!this.save.mute) {
      // 음소거 해제는 클릭 제스처 안이므로 여기서 컨텍스트를 만들고/재개해 곧바로 소리가 나게 한다
      this.audio.ensure();
      this.audio.click();
    }
    if (this.ui) this.ui.refreshAll();
    this.persist();
  }

  toggleView() {
    this.viewMode = this.viewMode === 'third' ? 'first' : 'third';
    if (this.ui) { this.ui.toast(this.viewMode === 'first' ? '👓 1인칭 시점' : '👁️ 3인칭 시점'); this.ui.refreshAll(); }
  }

  buyWeapon(id) { const res = buyWeapon(this.save, id); if (res.ok) this.persist(); return res; }
  buySkin(id) { const res = buySkin(this.save, id); if (res.ok) this.persist(); return res; }

  // ── 리사이즈 ───────────────────────────────────────────────
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    // v8 화질 업그레이드: 픽셀 비율 상한 상향 (터치 2.5 · 데스크톱 3) — 과부하는 적응형 renderScale 이 자동으로 낮춤
    const dprCap = touch ? 2.5 : 3;
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, dprCap) * this.renderScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.vfx.setPointScale();
    this.viewModel.setLayout(this.camera.aspect);
    const aspect = this.camera.aspect;
    const fit = aspect < 0.62 ? 1.45 : aspect < 0.82 ? 1.25 : aspect < 1.1 ? 1.1 : 1;
    this.baseDist = 5.4 * fit;
    this.cam.dist = this.baseDist * this.cam.zoomMul;
  }

  // ── 카메라 ─────────────────────────────────────────────────
  // FOV 비율에 따른 시점 감도 배율 — 조준으로 깊이 확대될수록 드래그 감도가 자동으로 낮아진다
  get lookScale() { return clamp(this.camera.fov / this.baseFov, 0.3, 1.15); }
  orbitBy(dYaw, dPitch) {
    const s = this.lookScale;
    this.cam.yaw += dYaw * s;
    this.cam.pitch = clamp(this.cam.pitch + dPitch * s, CAMERA_PITCH.min, CAMERA_PITCH.max);
  }
  // v11: 거인의 집은 초거대 거인(×20)을 한눈에 보도록 더 멀리 당길 수 있다
  _zoomBounds() {
    const st = this.sandbox && this.sandbox.stage;
    return st && st.id === 'giant_house' ? { min: 0.55, max: 4.4, distMax: 28 } : { min: 0.55, max: 1.8, distMax: 11 };
  }
  zoomBy(dz) {
    const zb = this._zoomBounds();
    this.cam.zoomMul = clamp(this.cam.zoomMul + dz / 6, zb.min, zb.max);
  }
  camFaceYaw() { return this.cam.yaw + Math.PI; }

  updateCamera(realDt) {
    const c = this.cam, st = this.sandbox.stage, pl = this.sandbox.player;
    const kT = 1 - Math.exp(-16 * realDt);
    c.target.x += (pl.x - c.target.x) * kT;
    c.target.y += (pl.y + 1.42 - c.target.y) * (1 - Math.exp(-12 * realDt));
    c.target.z += (pl.z - c.target.z) * kT;
    const adsE = this.adsT * this.adsT * (3 - 2 * this.adsT); // smoothstep — 조준 진입/복귀가 매끈하게
    c.dist = clamp(this.baseDist * c.zoomMul, 2.4, st.id === 'giant_house' ? 28 : 11) * (1 - 0.34 * adsE);
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const fx = -Math.sin(c.yaw) * cp, fy = -sp, fz = -Math.cos(c.yaw) * cp;
    this.camFwd.x = fx; this.camFwd.y = fy; this.camFwd.z = fz;
    const t = performance.now() * 0.001;
    const sh = this.trauma * this.trauma;
    const ox = (Math.sin(t * 67.3) + Math.sin(t * 41.1) * 0.6) * 0.26 * sh;
    const oy = (Math.cos(t * 59.7) + Math.sin(t * 33.3) * 0.5) * 0.22 * sh;
    const roll = Math.sin(t * 47.0) * 0.06 * sh;
    if (this.viewMode === 'first') {
      const ex = pl.x + fx * 0.12 + Math.cos(c.yaw) * 0.05 * adsE, ey = pl.y + 1.62, ez = pl.z + fz * 0.12 - Math.sin(c.yaw) * 0.05 * adsE;
      this.camera.position.set(ex + ox, ey + oy, ez);
      // 쿼터니언(오일러 YXZ)으로 직접 회전 — 위로 180° 돌려도(피치 ±90° 통과) 짐벌락·뒤집힘·NaN 없음
      this.camera.quaternion.setFromEuler(_camEuler.set(-c.pitch, c.yaw, roll, 'YXZ'));
      this.aimMinT = 0.2;
    } else {
      // 오버 더 숄더: 플레이어가 조준선을 가리지 않도록 카메라를 오른쪽 어꺼 뒤로 비킴 (조준 시 어꺼 밖으로 더 부드럽게 이동)
      const sh = 0.62 + 0.46 * adsE;
      const sx = Math.cos(c.yaw) * sh, sz = -Math.sin(c.yaw) * sh;
      let cx = c.target.x - fx * c.dist + sx, cy = c.target.y - fy * c.dist, cz = c.target.z - fz * c.dist + sz;
      cy = Math.max(0.4, cy);
      // v9: 거인의 집(실내)은 벽·거대 문·가구 두께를 고려해 카메라를 벽 안쪽 여유 공간에 머물게 한다
      const indoor = st.id === 'giant_house';
      const edgeX = st.halfX - (indoor ? 1.9 : 0.4), edgeZ = st.halfZ - (indoor ? 2.1 : 0.4);
      cx = clamp(cx, -edgeX, edgeX);
      cz = clamp(cz, -edgeZ, edgeZ);
      if (indoor) cy = Math.min(cy, st.height - 1.4);
      // 카메라 장애물 충돌: 플레이어에서 카메라로 가는 선이 건물·울타리·문에 막히면 그 앞으로 당긴다
      {
        const ox0 = c.target.x, oy0 = c.target.y, oz0 = c.target.z;
        let tx = 1;
        for (let k = 1; k <= 10; k++) {
          const f = k / 10;
          if (this._pointBlocked(ox0 + (cx - ox0) * f, oy0 + (cy - oy0) * f, oz0 + (cz - oz0) * f)) { tx = Math.max(0.1, (k - 1) / 10 - 0.05); break; }
        }
        if (tx < 1) { cx = ox0 + (cx - ox0) * tx; cy = oy0 + (cy - oy0) * tx; cz = oz0 + (cz - oz0) * tx; }
        this._camDist3 = Math.hypot(cx - ox0, cy - oy0, cz - oz0);
      }
      this.camera.position.set(cx + ox, cy + oy, cz);
      this.camera.quaternion.setFromEuler(_camEuler.set(-c.pitch, c.yaw, roll, 'YXZ'));
      this.aimMinT = Math.max(0.3, Math.hypot(cx - pl.x, cy - (pl.y + 1.42), cz - pl.z) - 1.1);
    }
    const wCur = WEAPON_BY_ID[this.tool];
    const adsFov = (wCur && wCur.ads && wCur.ads.fov) ? wCur.ads.fov : this.baseFov * 0.8;
    const fov = this.baseFov + (adsFov - this.baseFov) * this.adsT + this.fovKick * (1 - 0.45 * this.adsT);
    if (Math.abs(this.camera.fov - fov) > 0.005) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  addShake(v) { this.trauma = Math.min(1, this.trauma + v * 0.62); }

  // 카메라가 장애물(건물·울타리·나무 등) 안에 들어가는지 검사
  _pointBlocked(x, y, z) {
    if (y < 0.3) return true;
    const obs = this.sandbox.obstacles;
    for (let i = 0; i < obs.length; i++) {
      const o = obs[i];
      if (o.enabled === false) continue;
      if (y > o.h + 0.25) continue;
      if (o.box) {
        if (x > o.x - o.hw - 0.24 && x < o.x + o.hw + 0.24 && z > o.z - o.hd - 0.24 && z < o.z + o.hd + 0.24) return true;
      } else {
        const dx = x - o.x, dz = z - o.z, rr = o.r + 0.24;
        if (dx * dx + dz * dz < rr * rr) return true;
      }
    }
    return false;
  }

  // ── 조준 ────────────────────────────────────────────────────
  _rayCylinder(o, d, cx, cz, R, h, minT) {
    const ox = o.x - cx, oz = o.z - cz;
    const a = d.x * d.x + d.z * d.z;
    if (a < 1e-7) return -1;
    const b = 2 * (ox * d.x + oz * d.z);
    const cc = ox * ox + oz * oz - R * R;
    const disc = b * b - 4 * a * cc;
    if (disc < 0) return -1;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2 * a), t2 = (-b + sq) / (2 * a);
    for (const t of [t1, t2]) {
      if (t < minT) continue;
      const y = o.y + d.y * t;
      if (y >= -0.05 && y <= h) return t;
    }
    return -1;
  }

  // ── 우리 게이트 상호작용 (근접 시 열기/열쇠 해금 · 모바일 버튼/PC E) ──
  getNearGate() {
    const sb = this.sandbox;
    if (!sb.gates || !sb.gates.length) return null;
    const pl = sb.player; let best = null, bd = 2.8;
    for (const g of sb.gates) { const d = Math.hypot(pl.x - g.x, pl.z - g.z); if (d < bd) { bd = d; best = g; } }
    return best;
  }

  interactGate() {
    // v11: 펫 하우스 소환 패드 근처면 패드 버튼이 우선 (거대 고양이 · 거대 개 소환)
    if (this._nearPet) return !!this.summonPet(this._nearPet.kind);
    const g = this.getNearGate();
    if (!g) return false;
    this.audio.ensure();
    const sb = this.sandbox;
    if (g.open) {
      const r = sb.closeGate(g.penIdx);
      if (r.ok) { this.audio.click(); this._netAct({ k: 'gate', idx: g.penIdx, open: false }); if (this.ui) this.ui.toast('🚪 우리 문을 닫았어요'); }
      return r.ok;
    }
    const res = sb.openGate(g.penIdx);
    if (res.ok) { this.audio.equip(); this._netAct({ k: 'gate', idx: g.penIdx, open: true }); }
    else if (res.reason === 'needKey') {
      this.audio.deny();
      if (this.ui) this.ui.toast(`🔒 보안 열쇠가 필요해요! (보유 ${sb.keys}개) — 쥬라기 공원 보안요원을 처치해 얻으세요`);
    }
    return res.ok;
  }

  setWantedEnabled(on) {
    const en = !!on;
    this.save.wantedEnabled = en;
    this.sandbox.setWantedEnabled(en);
    this.persist();
    if (this.ui) this.ui.refreshAll();
    if (this.ui) this.ui.toast(en ? '🚨 경찰·군인 출동 ON — 도시에서 더미를 KO하면 지명수배가 오릅니다' : '🚫 경찰·군인 출동 OFF — 출동한 병력이 즉시 철수했어요');
  }

  // v11: 공원에서도 경찰·군인 출동 ON/OFF — 도시는 전체 토글(wantedEnabled)을 그대로 따릅니다
  setParkWantedEnabled(on) {
    const en = !!on;
    this.save.parkWantedEnabled = en;
    this.sandbox.setParkWantedEnabled(en);
    this.persist();
    if (this.ui) this.ui.refreshAll();
    if (this.ui) this.ui.toast(en ? '🌳 공원 경찰·군인 출동 ON — 공원에서도 지명수배 별이 오르고 경찰·군인이 출동합니다' : '🚫 공원 경찰·군인 출동 OFF — 공원에서는 지명수배가 오르지 않고 경찰·군인이 출동하지 않아요 (도시는 그대로 출동)');
  }

  // 상자(건물·울타리) 레이 → 거리 (없으면 -1)
  _rayBox(o, d, b, minT) {
    let tmin = -Infinity, tmax = Infinity;
    const tests = [[o.x, d.x, b.x - b.hw, b.x + b.hw], [o.y, d.y, -0.05, b.h], [o.z, d.z, b.z - b.hd, b.z + b.hd]];
    for (const [oo, dd, lo, hi] of tests) {
      if (Math.abs(dd) < 1e-7) { if (oo < lo || oo > hi) return -1; continue; }
      let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd;
      if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
    if (tmax < minT) return -1;
    return tmin >= minT ? tmin : tmax;
  }

  computeAim() {
    const o = this.camera.position, d = this.camFwd;
    const minT = this.aimMinT;
    let best = null;
    const consider = (t, info) => { if (t < minT || t > 75) return; if (!best || t < best.t) best = { t, ...info }; };
    // 더미·특수 인물(경찰·군인·의사·보안요원) 노드 구체
    for (const dm of this.sandbox.allHumans()) {
      if (!dm.alive) continue;
      const rd = dm.rd;
      let hit = null;
      for (let i = 0; i < rd.nodes.length; i++) {
        const n = rd.nodes[i]; const r = n.r * 1.32;
        const ox = o.x - n.x, oy = o.y - n.y, oz = o.z - n.z;
        const b = ox * d.x + oy * d.y + oz * d.z;
        const cc = ox * ox + oy * oy + oz * oz - r * r;
        const disc = b * b - cc; if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        let t = -b - sq; if (t < minT) t = -b + sq;
        if (t < minT || t > 75) continue;
        if (!hit || t < hit.t) hit = { t, nodeIndex: i };
      }
      if (hit) consider(hit.t, { dummy: dm, nodeIndex: hit.nodeIndex, breakable: null, kind: 'dummy', point: new THREE.Vector3(o.x + d.x * hit.t, o.y + d.y * hit.t, o.z + d.z * hit.t), normal: null });
    }
    // v9: 공룡도 조준 대상 — v15: 긴 몸(티타노보아)은 머리→꼬리 축의 캡슐 전체가 조준·피격 판정 대상
    for (const dn of (this.sandbox.dinos || [])) {
      if (!dn.alive || dn.state === 'dead') continue;
      const t = this.sandbox.dinoRayHit ? this.sandbox.dinoRayHit(dn, o, d, minT, 75) : -1;
      if (t < 0) continue;
      consider(t, { dummy: null, dino: dn, nodeIndex: -1, breakable: null, kind: 'dino', point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), normal: null });
    }
    // v13: 언더테일 캐릭터도 조준 대상 (몸통·머리를 두 구체로 근사)
    for (const ut of (this.sandbox.utChars || [])) {
      if (!ut.alive) continue;
      let hit = null;
      for (const [cy, r] of [[1.0, 0.66], [1.62, 0.52]]) {
        const ox = o.x - ut.x, oy = o.y - cy, oz = o.z - ut.z;
        const b = ox * d.x + oy * d.y + oz * d.z;
        const cc = ox * ox + oy * oy + oz * oz - r * r;
        const disc = b * b - cc; if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        let t = -b - sq; if (t < minT) t = -b + sq;
        if (t < minT || t > 75) continue;
        if (!hit || t < hit.t) hit = { t };
      }
      if (hit) consider(hit.t, { dummy: null, ut, nodeIndex: -1, breakable: null, kind: 'ut', point: new THREE.Vector3(o.x + d.x * hit.t, o.y + d.y * hit.t, o.z + d.z * hit.t), normal: null });
    }
    // 파괴 가능 오브젝트
    for (const b of this.sandbox.breakables) {
      if (!b.alive) continue;
      const t = this._rayCylinder(o, d, b.x, b.z, Math.max(b.radius * 0.85, 0.42), b.height, minT);
      if (t > 0) consider(t, { dummy: null, nodeIndex: -1, breakable: b, kind: 'breakable', point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), normal: null });
    }
    // 장애물 (원기둥 + 건물·울타리 상자)
    for (const ob of this.sandbox.obstacles) {
      if (ob.enabled === false) continue;
      const t = ob.box ? this._rayBox(o, d, ob, minT) : this._rayCylinder(o, d, ob.x, ob.z, ob.r, ob.h, minT);
      if (t > 0) consider(t, { dummy: null, nodeIndex: -1, breakable: null, kind: 'obstacle', point: new THREE.Vector3(o.x + d.x * t, Math.max(0.02, o.y + d.y * t), o.z + d.z * t), normal: { x: -d.x, y: 0.05, z: -d.z } });
    }
    // 지면
    if (d.y < -1e-4) {
      const t = -o.y / d.y;
      if (t > minT && t < 90) consider(t, { dummy: null, nodeIndex: -1, breakable: null, kind: 'ground', point: new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t), normal: { x: 0, y: 1, z: 0 } });
    }
    if (best) return best;
    return { dummy: null, nodeIndex: -1, breakable: null, kind: 'none', point: new THREE.Vector3(o.x + d.x * 30, o.y + d.y * 30, o.z + d.z * 30), normal: null };
  }

  // 화면 좌표에서 더미 픽 (터치로 잡기)
  pickDummyAt(x, y) {
    const ndc = new THREE.Vector2();
    const rect = this.canvas.getBoundingClientRect();
    ndc.x = ((x - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((y - rect.top) / rect.height) * 2 + 1;
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, this.camera);
    const o = rc.ray.origin, d = rc.ray.direction;
    let best = null;
    for (const dm of this.sandbox.allHumans()) {
      if (!dm.alive || dm.frozen) continue;
      const rd = dm.rd;
      for (let i = 0; i < rd.nodes.length; i++) {
        const n = rd.nodes[i]; const r = n.r * 1.45;
        const ox = o.x - n.x, oy = o.y - n.y, oz = o.z - n.z;
        const b = ox * d.x + oy * d.y + oz * d.z;
        const cc = ox * ox + oy * oy + oz * oz - r * r;
        const disc = b * b - cc; if (disc < 0) continue;
        const sq = Math.sqrt(disc); let t = -b - sq; if (t < 0.05) t = -b + sq;
        if (t < 0.05) continue;
        if (!best || t < best.t) best = { t, dm, nodeIndex: i };
      }
    }
    return best;
  }

  getFocusDummy() {
    const aim = this.aimInfo;
    if (aim && aim.dummy && aim.dummy.alive) return aim.dummy;
    const pl = this.sandbox.player;
    let best = null, bd = 1e9;
    for (const dm of this.sandbox.allHumans()) {
      if (!dm.alive) continue;
      const d = Math.hypot(dm.ai.x - pl.x, dm.ai.z - pl.z);
      if (d < bd) { bd = d; best = dm; }
    }
    return best;
  }

  getScanTarget() {
    const aim = this.aimInfo;
    if (aim && aim.dummy) return aim.dummy;
    const pl = this.sandbox.player;
    let best = null, bd = 1e9;
    for (const dm of this.sandbox.allHumans()) {
      const d = Math.hypot(dm.ai.x - pl.x, dm.ai.z - pl.z);
      if (d < bd) { bd = d; best = dm; }
    }
    return best;
  }

  // ── 입력: 키보드 ─────────────────────────────────────────────
  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.audio.ensure();
      if (e.code === 'Space') {
        if (this.grab) this.strongThrow(); else if (this.sandbox.hero && this.sandbox.hero.on && this.sandbox.hero.fly) { /* 비행 중 Space = 상승 (update 에서 처리) */ } else this.sandbox.requestJump();
      } else if (e.code === 'KeyZ' || e.code === 'KeyX' || e.code === 'KeyC' || e.code === 'KeyF' || e.code === 'KeyR' || e.code === 'KeyT' || e.code === 'KeyB') {
        // v12: 히어로 스킬 단축키 (히어로 변신 중에만 동작) — Z강력 · X공중콤보 · C날기 · F눈레이저 · R연속 · T진심 · B복귀
        if (this.sandbox.hero && this.sandbox.hero.on) {
          if (e.code === 'KeyZ') this.heroSkillDown('heroPunch');
          else if (e.code === 'KeyX') this.heroSkillDown('heroCombo');
          else if (e.code === 'KeyC') this.heroSkillDown('heroFly');
          else if (e.code === 'KeyF') this.heroSkillDown('heroLaser');
          else if (e.code === 'KeyR') this.heroSkillDown('heroBarrage');
          else if (e.code === 'KeyT') this.heroSkillDown('heroFinisher');
          else if (e.code === 'KeyB') this.setHeroMode(false);
        }
      } else if (e.code === 'KeyV') {
        if (this.ui) this.ui.toggleScan();
      } else if (e.code === 'KeyE') {
        // 우리 게이트·펫 하우스 소환 패드 앞이면 E = 상호작용, 아니면 평소처럼 공격
        if (this._nearPet || this.getNearGate()) this.interactGate(); else this.onAttackDown();
      } else if (e.code === 'KeyQ') {
        this.toggleView();
      } else if (e.code === 'KeyG') {
        this.dropWeapon();
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4' || e.code === 'Digit5' || e.code === 'Digit6' || e.code === 'Digit7') {
        const i = Number(e.code.slice(5)) - 1;
        if (!this.selectSlot(i)) { if (this.ui) { this.ui.openShop('weapons'); this.ui.toast(`${i + 1}번 칸이 비었어! 상점에서 도구를 장착해 줘`); } }
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (this.canAds) this.setAds(true);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyE') this.onAttackUp();
      if (e.code === 'KeyF') this.heroSkillUp('heroLaser');
      if (e.code === 'Space' && this.sandbox.hero && this.sandbox.hero.on && this.sandbox.hero.fly) this.sandbox.setHeroFlyInput(this.heroVis.flyUpBtn, this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.heroVis.flyDownBtn);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.setAds(false);
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.onAttackUp(); this.setAds(false); this._adsMousePid = null; });
  }

  // ── 입력: 캔버스(드래그 시점 · 클릭/탭 공격 · 핀치) ──────────
  bindCanvas() {
    const cv = this.canvas;
    const stop = (e) => { e.preventDefault(); };
    cv.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // 잡은 더미가 있으면 우클릭(컨텍스트메뉴)으로 강하게 던지기
      if (this.grab) { this.audio.ensure(); this.strongThrow(); }
    });
    // 왼쪽 버튼을 누른 채 오른쪽 버튼을 누르면 pointerdown 대신 mousedown(button=2)만 오므로 여기서도 처리
    cv.addEventListener('mousedown', (e) => {
      if (e.button !== 2) return;
      e.preventDefault();
      if (this.grab) { this.audio.ensure(); this.strongThrow(); }
      else if (this.canAds) { this.audio.ensure(); this.setAds(true); this._adsMousePid = 'mouse'; }
    });
    cv.addEventListener('gesturestart', stop);
    cv.addEventListener('gesturechange', stop);
    cv.addEventListener('gestureend', stop);
    let lastTouchEnd = 0;
    cv.addEventListener('touchend', (e) => {
      const now = Date.now();
      if (now - lastTouchEnd < 340 && e.cancelable && e.touches.length === 0) e.preventDefault();
      lastTouchEnd = now;
    }, { passive: false });
    cv.addEventListener('dblclick', stop);

    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.audio.ensure();
      if (this.ui && this.ui.consumeEventMenu && this.ui.consumeEventMenu()) return;
      try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const isMouse = e.pointerType === 'mouse';
      if (isMouse && e.button === 2) {
        // 우클릭: 잡고 있으면 강하게 던지기, 원거리 총기면 누르는 동안 조준(ADS)
        if (this.grab) { this.strongThrow(); }
        else if (this.canAds) { this.setAds(true); this._adsMousePid = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
        return;
      }
      if (isMouse && e.button !== 0) return;
      if (this._adsMousePid === e.pointerId) return;
      if (this.pointers.size >= 2) return;
      const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, mode: 'pending', t0: performance.now(), moved: 0, mouse: isMouse, down: false };
      this.pointers.set(e.pointerId, p);
      if (isMouse) {
        // 데스크톱: 누르는 즉시 공격 시작(빔·잡기·연타는 누르고 있는 동안 유지), 드래그하면 시점도 회전
        p.down = true;
        this.onAttackDown();
      }
      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
        this.pinch = { dist: Math.hypot(dx, dy) || 1, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2, yaw: this.cam.yaw, pitch: this.cam.pitch, zoom: this.cam.zoomMul, sens: this.lookScale };
        for (const pt of pts) pt.mode = 'pinch';
      }
    });

    cv.addEventListener('pointermove', (e) => {
      const pt = this.pointers.get(e.pointerId);
      if (!pt) return;
      const dx = e.clientX - pt.x, dy = e.clientY - pt.y;
      pt.x = e.clientX; pt.y = e.clientY;
      pt.moved += Math.hypot(dx, dy);
      if (this.pinch && this.pointers.size >= 2) {
        const pts = [...this.pointers.values()].slice(0, 2);
        const ddx = pts[0].x - pts[1].x, ddy = pts[0].y - pts[1].y;
        const d = Math.hypot(ddx, ddy) || 1;
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        this.cam.zoomMul = clamp(this.pinch.zoom * (this.pinch.dist / d), 0.55, this._zoomBounds().max);
        const ps = this.pinch.sens ?? 1;
        this.cam.yaw = this.pinch.yaw - (mx - this.pinch.mx) * 0.006 * ps;
        this.cam.pitch = clamp(this.pinch.pitch + (my - this.pinch.my) * 0.004 * ps, CAMERA_PITCH.min, CAMERA_PITCH.max);
        return;
      }
      if (pt.mode === 'pending' && pt.moved > 8) pt.mode = 'orbit';
      if (pt.mode === 'orbit') {
        const sens = this.lookScale; // 조준 확대(FOV 축소) 시 드래그 감도 자동 축소
        this.cam.yaw -= dx * 0.0048 * sens;
        this.cam.pitch = clamp(this.cam.pitch + dy * 0.0036 * sens, CAMERA_PITCH.min, CAMERA_PITCH.max);
      }
    });

    const upFn = (e) => {
      if (this._adsMousePid === e.pointerId || (e.pointerType === 'mouse' && e.button === 2)) { this._adsMousePid = null; this.setAds(false); return; }
      const pt = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (!pt) return;
      if (pt.mouse) {
        // 데스크톱: 버튼을 떼면 빔/잡기 종료·투척
        if (pt.down) { pt.down = false; this.onAttackUp(); }
        return;
      }
      if (pt.mode === 'pending' && pt.moved <= 8 && performance.now() - pt.t0 < 420) {
        // 터치 짧은 탭 → 공격 (잡기 도구는 탭한 더미를 직접 잡기)
        this.audio.ensure();
        if (this.tool === 'grab' || WEAPON_BY_ID[this.tool]?.kind === 'grab') {
          const hit = this.pickDummyAt(e.clientX, e.clientY);
          if (hit) {
            const c = hit.dm.rd.center();
            const pl = this.sandbox.player;
            if (Math.hypot(c.x - pl.x, c.z - pl.z) < WEAPON_BY_ID.grab.range + 0.8 && !this.grab) {
              this.startGrabOn(hit.dm, hit.nodeIndex);
              return;
            }
          }
        }
        this.onAttackTap(e.clientX, e.clientY);
      }
    };
    cv.addEventListener('pointerup', upFn);
    cv.addEventListener('pointercancel', (e) => {
      if (this._adsMousePid === e.pointerId || (e.pointerType === 'mouse' && e.button === 2)) { this._adsMousePid = null; this.setAds(false); }
      const pt = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      this.pinch = null;
      if (pt && pt.down) { pt.down = false; this.onAttackUp(); }
    });

    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomBy(Math.sign(e.deltaY) * 0.6);
    }, { passive: false });
    // 우클릭 조준 해제 보강 (캔버스 밖에서 버튼을 떼는 경우)
    window.addEventListener('mouseup', (e) => { if (e.button === 2 && this._adsMousePid) { this._adsMousePid = null; this.setAds(false); } });
  }

  // ── 입력: 터치 컨트롤(조이스틱 · 공격 · 점프) ─────────────────
  bindTouchControls() {
    const joyEl = document.getElementById('joystick');
    const knob = document.getElementById('joy-knob');
    if (joyEl && knob) {
      const R = () => (joyEl.clientWidth || 120) * 0.34;
      const updateJoy = (e) => {
        const rect = joyEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const max = R();
        const l = Math.hypot(dx, dy);
        if (l > max) { dx = (dx / l) * max; dy = (dy / l) * max; }
        this.joy.x = dx / max; this.joy.y = dy / max;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      };
      const resetJoy = () => {
        this.joy.x = 0; this.joy.y = 0; this.joy.active = false; this.joy.id = -1;
        knob.style.transform = 'translate(0px, 0px)';
      };
      joyEl.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.audio.ensure();
        this.joy.active = true; this.joy.id = e.pointerId;
        try { joyEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        updateJoy(e);
      });
      joyEl.addEventListener('pointermove', (e) => {
        if (!this.joy.active || e.pointerId !== this.joy.id) return;
        e.preventDefault();
        updateJoy(e);
      });
      const end = (e) => { if (e.pointerId === this.joy.id) resetJoy(); };
      joyEl.addEventListener('pointerup', end);
      joyEl.addEventListener('pointercancel', end);
      joyEl.addEventListener('lostpointercapture', end);
    }
    const atk = document.getElementById('btn-attack');
    if (atk) {
      atk.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        try { atk.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        this.onAttackDown();
      });
      const end = (e) => { e.preventDefault(); e.stopPropagation(); this.onAttackUp(); };
      atk.addEventListener('pointerup', end);
      atk.addEventListener('pointercancel', end);
      atk.addEventListener('lostpointercapture', () => { if (this.attackHeld) this.onAttackUp(); });
    }
    const jump = document.getElementById('btn-jump');
    if (jump) {
      jump.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.audio.ensure();
        if (this.grab) this.strongThrow(); else this.sandbox.requestJump();
      });
    }
  }

  // ── 7칸 인벤토리 · 도구 선택 ───────────────────────────────
  _applySlot(i, silent = false) {
    const id = this.save.equipped[i] || null;
    // v12: 히어로 변신 중에 다른 도구를 들면 일반 모습으로 복귀
    if (this.sandbox && this.sandbox.hero && this.sandbox.hero.on && id !== 'hero_pill') this.setHeroMode(false);
    if (this.beam) this.stopBeam();
    if (this.grab) this.endGrab(false);
    this.slot = i;
    this.save.slot = i;
    this.tool = id;
    this.sandbox.setPlayerTool(id);
    this.handTool.setTool(id);
    this.viewModel.setTool(id);
    // 광선검을 장착하면 부드러운 저역 험(루프)이 은은하게 흐르고, 다른 도구로 바꾸면 즉시 꺼진다
    this.audio.setLoop('saber', id === 'lightsaber', 0.55);
    if (isRangedWeapon(id) === false && id !== 'lightsaber') this.audio.setLoop('chainsaw', false);
    if (!isRangedWeapon(id)) this.setAds(false); // 근접/도구로 전환하면 조준 자동 해제
    this.dirty = true;
    if (!silent) this.audio.equip();
    if (this.ui) { this.ui.refreshToolbar(); this.ui.refreshAimButton?.(); this.ui.refreshDropButton?.(); this.ui.refreshHeroBar?.(); }
    return id;
  }

  // ── v9: 총 버리기 — 바닥에 실제 총이 떨어져 남고, 더미가 주워 들어 쏜다 ──
  dropWeapon() {
    const id = this.tool;
    if (!isDroppableWeapon(id)) {
      if (this.ui) this.ui.toast('✋ 맨손·잡기·구급상자는 버릴 수 없어요 (무기를 들고 G)');
      return false;
    }
    this.audio.ensure();
    const pl = this.sandbox.player;
    const fx = Math.sin(this.playerFacing), fz = Math.cos(this.playerFacing);
    const w = this.sandbox.dropWeapon(id, pl.x + fx * 0.75, pl.z + fz * 0.75, fx, fz);
    if (!w) return false;
    this.audio.throwWhoosh();
    this.playerAnim = { type: 'throw', t: 0, dur: 0.28 };
    this.handTool.trigger('throw'); this.viewModel.trigger('throw');
    // 다른 도구가 있으면 그쪽으로 자동 전환 (인벤토리 슬롯·상점 보유는 그대로 유지)
    const nextSlot = this.save.equipped.findIndex((x) => x && x !== id);
    if (nextSlot >= 0) this._applySlot(nextSlot, true);
    if (this.ui) {
      this.ui.toast(`🔫 ${WEAPON_BY_ID[id]?.name || '총'}을 바닥에 버렸어요 — 다시 줍거나 더미가 주워 갈 수 있어요`);
      this.ui.refreshAll();
    }
    this.dirty = true;
    return true;
  }

  // ── v9: 거인 소환 — 플레이어 앞에 엄청 큰 더미 (최대 3마리) ──
  summonGiant() {
    const sb = this.sandbox, pl = sb.player;
    if (sb.stage.id !== 'giant_house') {
      // v10: 거인은 거인의 집에서만 소환 — 다른 맵에서는 차단하고 안내 토스트
      if (this.ui) this.ui.toast('🏠 거인은 거인의 집에서만 소환할 수 있어요!');
      this.addShake(0.12);
      return null;
    }
    // v14: 멀티플레이 게스트 — 호스트가 소환하고 스냅샷으로 모두에게 거인이 보인다
    if (this.party && this.party.active && this.party.isGuest) {
      this._netAct({ k: 'giantSummon', x: _r1(pl.x), z: _r1(pl.z), facing: _r2(this.playerFacing) });
      if (this.ui) this.ui.toast('🗿 거인 소환 요청!');
      return null;
    }
    return this._summonGiantAt(pl.x, pl.z, this.playerFacing);
  }
  _summonGiantAt(x, z, facing) {
    const sb = this.sandbox, pl = sb.player;
    if (sb.stage.id !== 'giant_house') return null;
    let fx = Math.sin(facing), fz = Math.cos(facing);
    if (!Number.isFinite(fx) || !Number.isFinite(fz) || Math.hypot(fx, fz) < 0.1) { fx = Math.sin(this.camFaceYaw()); fz = Math.cos(this.camFaceYaw()); }
    // v11: 거인 ×20 — 몸집(반지름)에 맞춰 앞쪽 충분한 거리에 소환 (플레이어와 겹치지 않게)
    const spawnDist = Math.max(4.0, GIANT.scale * 1.1);
    const dm = sb.summonGiant(x + fx * spawnDist, z + fz * spawnDist);
    if (!dm) return null;
    this.audio.ensure();
    this.addShake(0.62);
    if (this.audio._gate && this.audio._gate('giantSummon', 300)) { this.audio._tone({ type: 'sawtooth', freq: 64, freqTo: 28, dur: 0.65, gain: 0.38, lp: 300 }); this.audio._noise({ type: 'lowpass', freq: 220, freqTo: 55, dur: 0.6, gain: 0.36 }); }
    this.vfx.ring({ x: dm.ai.x, y: 0.06, z: dm.ai.z }, { floor: true, color: 0xc9a4ff, from: 0.6, to: 5.5 * (GIANT.scale / 4), dur: 0.7, ease: 2.2 });
    const n = sb.dummies.filter((d) => d.isGiant && d.alive).length;
    if (this.ui) this.ui.toast(`🗿 거인 소환! (거인 ${n}/${GIANT.max}마리)`);
    return dm;
  }

  // ── v11: 거대 고양이 · 거대 개 소환 (고양이 집 · 강아지 집 안 소환 패드) ──
  summonPet(kind) {
    const sb = this.sandbox;
    if (sb.stage.id !== 'giant_house') {
      if (this.ui) this.ui.toast('🏠 고양이 집·강아지 집은 거인의 집에만 있어요!');
      return null;
    }
    // v14: 멀티플레이 게스트 — 호스트가 소환하고 스냅샷으로 모두에게 보인다
    if (this.party && this.party.active && this.party.isGuest) {
      this._netAct({ k: 'petSummon', kind });
      if (this.ui) this.ui.toast(kind === 'cat' ? '🐱 고양이 소환 요청!' : '🐶 강아지 소환 요청!');
      return null;
    }
    return this._summonPetAtHouse(kind);
  }
  _summonPetAtHouse(kind) {
    const sb = this.sandbox;
    if (sb.stage.id !== 'giant_house') return null;
    const ph = (sb.petHouses || []).find((h) => h.kind === kind);
    if (!ph) return null;
    const def = PET_DEFS[kind];
    if (!def) return null;
    // 집 문 밖 앞쪽 빈 바닥에 소환
    const out = ph.dir || 1;
    const sx = ph.x, sz = ph.z + out * (ph.d / 2 + def.bodyR + 3.0);
    const pet = sb.summonPet(kind, sx, sz);
    if (!pet) return null;
    this.audio.ensure();
    if (kind === 'cat') this.audio.petMeow(); else this.audio.petBark();
    this.addShake(0.45);
    this.vfx.ring({ x: pet.x, y: 0.06, z: pet.z }, { floor: true, color: kind === 'cat' ? 0xff9ec4 : 0xffd27a, from: 0.6, to: def.bodyR * 2.5, dur: 0.7, ease: 2.2 });
    if (this.ui) this.ui.toast(kind === 'cat' ? '🐱 고양이 집 버튼 → 거대 고양이 등장!!' : '🐶 강아지 집 버튼 → 거대 개 등장!!');
    return pet;
  }

  // 소환 패드(고양이 집·강아지 집 안 빛나는 바닥) 근처인지
  getNearPetHouse() {
    const sb = this.sandbox;
    const hs = sb.petHouses;
    if (!hs || !hs.length) return null;
    const pl = sb.player; let best = null, bd = 1e9;
    for (const h of hs) {
      const d = Math.hypot(pl.x - h.pad.x, pl.z - h.pad.z);
      if (d < h.pad.r + 3.4 && d < bd) { bd = d; best = h; }
    }
    return best;
  }

  // ── v13: 💛 언더테일 캐릭터 소환 / 전체 제거 (언더테일 스테이지 전용) ──
  summonUtChar(charId) {
    const sb = this.sandbox;
    if (sb.stage.id !== 'undertale') {
      if (this.ui) this.ui.toast('💛 언더테일 캐릭터는 언더테일 맵에서만 소환할 수 있어요!');
      return null;
    }
    const def = UT_BY_ID[charId];
    if (!def) return null;
    if (sb.utChars.length >= UT.max) {
      this.audio.ensure(); this.audio.deny();
      if (this.ui) this.ui.toast(`⚠️ 최대 ${UT.max}마리까지 소환할 수 있어요 — 전체 제거 후 다시 소환!`);
      return null;
    }
    const pl = sb.player;
    let fx = Math.sin(this.playerFacing), fz = Math.cos(this.playerFacing);
    if (!Number.isFinite(fx) || !Number.isFinite(fz) || Math.hypot(fx, fz) < 0.1) { fx = Math.sin(this.camFaceYaw()); fz = Math.cos(this.camFaceYaw()); }
    // 앞쪽 부채꼴 후보 자리 중 다른 캐릭터와 겹치지 않는 곳을 고른다
    let pos = null;
    const angles = [0, 0.38, -0.38, 0.76, -0.76, 1.14, -1.14, 0.57, -0.57, 0.95, -0.95];
    const dists = [6.0, 9.0, 12.0, 15.0, 18.0];
    outer: for (const dist of dists) for (const ang of angles) {
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const dx = fx * cs - fz * sn, dz = fz * cs + fx * sn;
      const x = pl.x + dx * dist, z = pl.z + dz * dist;
      if (Math.abs(x) > sb.stage.halfX - 2.2 || Math.abs(z) > sb.stage.halfZ - 2.2) continue;
      let minD = 1e9;
      for (const o of sb.utChars) minD = Math.min(minD, Math.hypot(o.x - x, o.z - z));
      if (minD < 2.9) continue;
      let hitObs = false;
      for (const ob of sb.obstacles) { if (Math.hypot(ob.x - x, ob.z - z) < (ob.r || 1) + 1.4) { hitObs = true; break; } }
      if (hitObs) continue;
      pos = { x, z }; break outer;
    }
    if (!pos) pos = { x: pl.x + fx * 7, z: pl.z + fz * 7 };
    // v15: 게스트가 소환하면 호스트에 요청 → 호스트가 실제 소환하고 스냅샷으로 모두에게 동기화
    if (this.party && this.party.active && this.party.isGuest) {
      this._netAct({ k: 'utSummon', charId, x: _r1(pos.x), z: _r1(pos.z) });
      if (this.ui) this.ui.toast(`${def.emoji} ${def.name} 소환 요청!`);
      return null;
    }
    const ent = sb.summonUtChar(charId, pos.x, pos.z);
    if (!ent) return null;
    this.audio.ensure(); this.audio.utSummon();
    this.addShake(0.14);
    const n = sb.utChars.length;
    if (this.ui) { this.ui.toast(`${def.emoji} ${def.name} 소환! (${n}/${UT.max})`); this.ui.refreshUtPanel?.(); }
    return ent;
  }

  clearUtChars() {
    const sb = this.sandbox;
    // v15: 게스트가 전체 제거를 누르면 호스트에 요청 → 호스트가 제거하고 스냅샷으로 모두에게 반영
    if (this.party && this.party.active && this.party.isGuest) {
      this._netAct({ k: 'utClear' });
      if (this.ui) this.ui.toast('🧹 언더테일 캐릭터 전체 제거 요청!');
      return 0;
    }
    const n = sb.clearUtChars();
    this.audio.ensure();
    if (n > 0) { this.audio.utClear(); this.vfx.flash({ x: sb.player.x, y: 1.4, z: sb.player.z }, { star: true, color: 0xffd27a, from: 0.4, to: 2.4, dur: 0.25 }); }
    if (this.ui) { this.ui.toast(n > 0 ? `🧹 언더테일 캐릭터 ${n}명 전체 제거!` : '제거할 캐릭터가 없어요'); this.ui.refreshUtPanel?.(); }
    return n;
  }

  // ── v15: 버튼 작게 설정 — body.compact-buttons 클래스로 조작/상단/핫바 버튼을 약 0.75배로 ──
  applyCompactButtons() {
    const on = this.save.compactButtons === true;
    try { if (document.body) document.body.classList.toggle('compact-buttons', on); } catch (e) { /* ignore */ }
    if (this.ui && this.ui.applyCompact) this.ui.applyCompact();
    return on;
  }
  setCompactButtons(on) {
    this.save.compactButtons = !!on;
    this.persist();
    this.applyCompactButtons();
    if (this.ui) this.ui.toast(this.save.compactButtons ? '📏 버튼 작게 ON — 조작 버튼이 작아졌어요' : '📏 버튼 크기 기본으로 복귀');
  }

  // ── v9.1: 콤보 수 표시 설정 ──
  setShowCombo(on) {
    this.save.showCombo = !!on;
    this.persist();
    if (this.ui) { this.ui.applyCombo?.(); this.ui.toast(this.save.showCombo ? '🔢 콤보 수 표시 ON' : '🔢 콤보 수 표시 OFF'); }
  }

  // ── v9: 더미끼리 싸우기 설정 ──
  setDummyBrawl(on) {
    const en = !!on;
    this.save.dummyBrawl = en;
    this.sandbox.setDummyBrawl(en);
    this.persist();
    if (this.ui) {
      this.ui.applyBrawl?.();
      this.ui.toast(en ? '🥊 더미끼리 싸우기 ON — 더미들이 서로 달려들어 치고받아요!' : '✋ 더미끼리 싸우기 OFF');
    }
  }

  // ── v9: 플레이어 커스텀 스킨 적용 (실시간 반영 + 저장) ──
  applyPlayerSkin(cfg) {
    if (cfg) this.save.playerSkin = sanitizePlayerSkin(cfg);
    applyHeroLook(this.playerView, this.save.playerSkin);
    this.persist();
    // v14: 스킨을 바꾸면 같은 방 사람들에게 바로 보이게 즉시 전송
    if (this.party && this.party.active) { this.party.setLocal(this.netAvatarState()); this.party.flushLocal(); }
  }

  selectSlot(i, silent = false) {
    if (i < 0 || i >= SLOT_COUNT) return false;
    if (!this.save.equipped[i]) return false;
    // v12: 변신 중 같은 히어로 알약 칸을 다시 누르면 일반 복귀
    if (this.sandbox.hero && this.sandbox.hero.on && this.save.equipped[i] === 'hero_pill' && this.slot === i) { this.setHeroMode(false); return true; }
    this._applySlot(i, silent);
    return true;
  }

  // 호환용: 보유 중이면 장착(없으면 현재 칸에 장착·교체) 후 해당 슬롯 선택
  selectTool(id, silent = false) {
    const w = WEAPON_BY_ID[id];
    if (!w) return;
    if (!this.save.unlocked.includes(id)) {
      if (this.ui) this.ui.openBuyModal('weapon', id);
      return;
    }
    let idx = this.save.equipped.indexOf(id);
    if (idx < 0) {
      const res = equipWeapon(this.save, id, this.save.equipped[this.slot] ? this.slot : null);
      if (!res.ok) return;
      idx = res.slot;
    }
    this._applySlot(idx, silent);
  }

  // 상점/인벤토리에서 장착: slotIndex 가 null 이면 빈 슬롯 자동, 꽉 차면 실패(reason:'full')
  equipTool(id, slotIndex = null) {
    const res = equipWeapon(this.save, id, slotIndex);
    if (!res.ok) {
      if (res.reason === 'locked') { if (this.ui) this.ui.openBuyModal('weapon', id); }
      return res;
    }
    if (res.replaced && res.swappedFrom !== undefined) {
      // 다른 슬롯에 있던 도구와 자리를 바꿔 장착한 경우
    }
    this._applySlot(res.slot);
    this.persist();
    if (this.ui) { this.ui.refreshAll(); }
    return res;
  }

  unequipSlot(i) {
    const res = unequipWeapon(this.save, i);
    if (!res.ok) return res;
    if (this.slot === i) {
      // 활성 슬롯이 비었으면 남은 칸 중 첫 번째로 이동
      const next = this.save.equipped.findIndex((x) => !!x);
      if (next >= 0) this._applySlot(next);
      else { if (this.beam) this.stopBeam(); if (this.grab) this.endGrab(false); this.tool = null; this.handTool.setTool(null); this.viewModel.setTool(null); this.setAds(false); this.slot = 0; this.save.slot = 0; }
    }
    this.dirty = true;
    this.persist();
    if (this.ui) this.ui.refreshAll();
    return res;
  }

  // ── 조준(ADS) ──────────────────────────────────────────────
  get canAds() { return isRangedWeapon(this.tool); }
  setAds(on) {
    const next = !!on && this.canAds;
    if (this.ads === next) return;
    this.ads = next;
    if (this.ui) this.ui.refreshAimButton?.();
  }
  toggleAds() { if (!this.canAds) return false; this.setAds(!this.ads); return this.ads; }
  get adsActive() { return !!(this.ads && this.canAds); }
  // 조준 중 반동: 짧은 탄력 곡선(약 0.04~0.08초)으로 시선(pitch)이 위로 치고 올라간다
  addAdsRecoil(w) {
    const kick = w && w.adsKick ? w.adsKick : 0;
    if (kick > 0) this.pitchRecoil = Math.min(0.4, this.pitchRecoil + kick);
  }
  updateAds(realDt) {
    if (!this.canAds && this.ads) this.ads = false;
    const target = this.ads ? 1 : 0;
    // 지수 보간(1 - exp(-k·dt)) — 진입은 살짝 빠르게, 해제는 살짝 부드럽게 (스냅 없음)
    const k = target > this.adsT ? 13 : 11;
    this.adsT += (target - this.adsT) * (1 - Math.exp(-k * realDt));
    if (Math.abs(this.adsT - target) < 0.003) this.adsT = target;
    if (this.crosshair) {
      this.crosshair.classList.toggle('ads', this.ads || this.adsT > 0.5);
      this.crosshair.style.setProperty('--a', this.adsT.toFixed(3));
      // 저격총 스코프: 깊게 확대될 때만 망원 스코프 오버레이(원형 비네팅 + 밀닷)를 부드럽게 띄운다
      if (this.scopeEl) {
        const isScope = this.tool === 'sniper';
        const op = isScope ? clamp((this.adsT - 0.45) / 0.4, 0, 1) : 0;
        this.scopeEl.style.opacity = op.toFixed(3);
        this.scopeEl.classList.toggle('hidden', op <= 0.02);
      }
    }
    // 조준 반동 피치 적분 — 첫 프레임에 뚝 튀지 않고 몇 프레임에 걸쳐 빠르게 위로(시선 상승 = pitch 감소)
    if (this.pitchRecoil > 0) {
      const kp = 1 - Math.exp(-22 * realDt);
      const d = Math.min(this.pitchRecoil, this.pitchRecoil * kp + 1e-5);
      this.pitchRecoil -= d;
      if (this.pitchRecoil < 1e-5) this.pitchRecoil = 0;
      this.cam.pitch = clamp(this.cam.pitch - d, CAMERA_PITCH.min, CAMERA_PITCH.max);
    }
  }
  adsSpreadFor(w) {
    if (!w) return 0;
    const full = w.spread || 0;
    const narrowed = w.adsSpread ?? full;
    return this.ads ? narrowed : full;
  }

  // ── 공격 입력 ───────────────────────────────────────────────
  onAttackDown() {
    const w = WEAPON_BY_ID[this.tool]; if (!w) return;
    this.audio.ensure();
    // v12: 히어로 변신 중에는 공격 버튼/좌클릭 = 강력 펀치 (쓰러진 자세로 차징→강타)
    if (this.sandbox.hero && this.sandbox.hero.on) {
      this.attackHeld = true; this.playerFacing = this.camFaceYaw();
      if (this.ui && this.ui.el.attackBtn) this.ui.el.attackBtn.classList.add('holding');
      this.useHeroSkill('heroPunch');
      return;
    }
    if (this.beam || this.grab) return;
    this.attackHeld = true;
    this.playerFacing = this.camFaceYaw();
    if (this.ui && this.ui.el.attackBtn) this.ui.el.attackBtn.classList.add('holding');
    if (w.id === 'c4' && this.c4s && this.c4s.length) {
      // 기폭 직후 버튼을 누르고 있어도 새 C4 가 곧바로 던져지지 않게 (짧은 쿨다운 + 누름 해제)
      this.attackHeld = false;
      if (this.ui && this.ui.el.attackBtn) this.ui.el.attackBtn.classList.remove('holding');
      this.cooldowns.c4 = Math.max(this.cooldowns.c4 || 0, 0.5);
      this.detonateC4(); return;
    }
    if (w.kind === 'grab') {
      if (!this.tryStartGrab(this.aimInfo)) this.doShove();
    } else if (w.kind === 'beam') {
      this.startBeam(w.id);
    } else {
      if (w.id === 'chainsaw') this.audio.setLoop('chainsaw', true, 0.95);
      this.fireTool();
    }
  }

  onAttackUp() {
    this.attackHeld = false;
    if (this.ui && this.ui.el.attackBtn) this.ui.el.attackBtn.classList.remove('holding');
    if (this.beam) this.stopBeam();
    if (this.grab) this.endGrab(true);
    if (this.tool === 'chainsaw') this.audio.setLoop('chainsaw', false);
  }

  onAttackTap(x, y) {
    const w = WEAPON_BY_ID[this.tool]; if (!w) return;
    this.playerFacing = this.camFaceYaw();
    if (this.sandbox.hero && this.sandbox.hero.on) { this.useHeroSkill('heroPunch'); return; }
    if (w.id === 'c4' && this.c4s && this.c4s.length) { this.cooldowns.c4 = Math.max(this.cooldowns.c4 || 0, 0.5); this.detonateC4(); return; }
    if (w.kind === 'grab') {
      if (!this.tryStartGrab(this.aimInfo)) this.doShove();
      return;
    }
    if (w.kind === 'beam') {
      this.startBeam(w.id);
      this.onAttackUp();
      return;
    }
    this.fireTool();
  }

  // ── 잡기 / 던지기 / 밀치기 ──────────────────────────────────
  startGrabOn(dm, nodeIdx) {
    if (!dm || !dm.alive || dm.frozen) return false;
    const rd = dm.rd;
    const n = rd.nodes[nodeIdx];
    rd.wake(); dm.wasRagdoll = true;
    dm.ai.state = 'idle'; dm.ai.moveAmt = 0; dm.ai.fleeT = 0;
    this.sandbox.grabbedId = dm.id;
    this.grab = { dm, nodeIdx, vx: 0, vy: 0, vz: 0 };
    this.playerAnim = { type: 'reach', t: 0, dur: 0.24 };
    this.handTool.trigger('reach'); this.viewModel.trigger('reach');
    this.audio._noise({ type: 'bandpass', freq: 880, q: 2.2, dur: 0.08, gain: 0.16 });
    void n;
    return true;
  }

  tryStartGrab(aim) {
    const pl = this.sandbox.player;
    if (aim && aim.dummy && aim.dummy.alive && !aim.dummy.frozen) {
      const c = aim.dummy.rd.center();
      if (Math.hypot(c.x - pl.x, c.z - pl.z) < WEAPON_BY_ID.grab.range + 0.6) {
        return this.startGrabOn(aim.dummy, aim.nodeIndex >= 0 ? aim.nodeIndex : 1);
      }
    }
    // 정면 부채꼴에서 가까운 더미
    const fx = Math.sin(this.playerFacing), fz = Math.cos(this.playerFacing);
    let best = null, bd = 4.0;
    for (const d of this.sandbox.dummies) {
      if (!d.alive || d.frozen) continue;
      const c = d.rd.center();
      const dx = c.x - pl.x, dz = c.z - pl.z; const dist = Math.hypot(dx, dz);
      if (dist > bd) continue;
      if (dist > 0.85 && (dx * fx + dz * fz) / dist < 0.25) continue;
      bd = dist; best = d;
    }
    if (!best) return false;
    let bn = 1, bdist = 1e9;
    for (let i = 0; i < best.rd.nodes.length; i++) {
      const n = best.rd.nodes[i];
      const dd = Math.hypot(n.x - pl.x, n.y - (pl.y + 1.15), n.z - pl.z);
      if (dd < bdist) { bdist = dd; bn = i; }
    }
    return this.startGrabOn(best, bn);
  }

  applyGrab(realDt) {
    const g = this.grab; if (!g) return;
    const dm = g.dm, rd = dm.rd, n = rd.nodes[g.nodeIdx];
    if (!dm.alive || dm.frozen) { this.endGrab(false); return; }
    const pl = this.sandbox.player;
    const fx = Math.sin(this.playerFacing), fz = Math.cos(this.playerFacing);
    const bob = Math.sin(this.time * 6) * 0.03;
    const tx = pl.x + fx * 1.18, ty = pl.y + 1.12 + bob, tz = pl.z + fz * 1.18;
    if (rd.state === 'kin' || rd.state === 'stand') rd.wake();
    const k = 1 - Math.exp(-realDt * 26);
    let dx = (tx - n.x) * k, dy = (ty - n.y) * k, dz = (tz - n.z) * k;
    const maxStep = 30 * realDt;
    const len = Math.hypot(dx, dy, dz);
    if (len > maxStep) { const s = maxStep / len; dx *= s; dy *= s; dz *= s; }
    g.vx = lerp(g.vx, dx / Math.max(realDt, 0.001), 0.35);
    g.vy = lerp(g.vy, dy / Math.max(realDt, 0.001), 0.35);
    g.vz = lerp(g.vz, dz / Math.max(realDt, 0.001), 0.35);
    n.px = n.x; n.py = n.y; n.pz = n.z;
    n.x += dx; n.y += dy; n.z += dz;
    const hand = this.muzzleWorld(_v2);
    this.vfx.setArc('grab', [hand, { x: n.x, y: n.y, z: n.z }], 0xffe08a, 0.55);
    if (Math.random() < realDt * 22) {
      this.vfx.sparks.spawn({ x: n.x, y: n.y, z: n.z, vx: (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random(), vz: (Math.random() - 0.5) * 1.5, life: 0.4, s0: 0.07, s1: 0.01, c0: [1, 0.9, 0.55], c1: [1, 0.5, 0.15], gravity: 2, drag: 1.5, pool: 'sparks' });
    }
  }

  endGrab(throwIt = true) {
    const g = this.grab; if (!g) return;
    const dm = g.dm, rd = dm.rd;
    if (this.sandbox.grabbedId === dm.id) this.sandbox.grabbedId = -1;
    if (throwIt && dm.alive && !dm.frozen && rd.state !== 'frozen') {
      const sp = Math.hypot(g.vx, g.vy, g.vz);
      if (sp > 1.6) {
        rd.addVelocity(g.vx * 0.9, g.vy * 0.9 + 1.4, g.vz * 0.9);
        this.audio.throwWhoosh();
        this.handTool.trigger('throw'); this.viewModel.trigger('throw');
        this.fovKick = Math.max(this.fovKick, Math.min(2.6, sp * 0.08));
        dm.fleeAfterGetup = true; dm.threatX = this.sandbox.player.x; dm.threatZ = this.sandbox.player.z;
      }
    }
    this.vfx.clearArc('grab');
    this.grab = null;
  }

  strongThrow() {
    const g = this.grab; if (!g) return;
    const dm = g.dm, rd = dm.rd;
    this.playerFacing = this.camFaceYaw();
    const fx = Math.sin(this.playerFacing), fz = Math.cos(this.playerFacing);
    const c = rd.center();
    if (this.sandbox.grabbedId === dm.id) this.sandbox.grabbedId = -1;
    if (dm.alive && !dm.frozen) {
      rd.addVelocity(fx * 15, 5.5, fz * 15);
      rd.impulseAt({ x: c.x, y: c.y, z: c.z }, fx * 75, 42, fz * 75, 1.2, true);
      dm.fleeAfterGetup = true; dm.threatX = this.sandbox.player.x; dm.threatZ = this.sandbox.player.z;
      this.audio.throwWhoosh(); this.audio.punch();
      this.playerAnim = { type: 'throw', t: 0, dur: 0.32 };
      this.handTool.trigger('throw'); this.viewModel.trigger('throw');
      this.addShake(0.5); this.fovKick = Math.max(this.fovKick, 2.2);
      this.hitstop = Math.max(this.hitstop, 0.04);
      this.vfx.swingArc({ x: c.x, y: c.y, z: c.z }, this.playerFacing, { color: 0xffe08a, r0: 0.6, r1: 2.2, dur: 0.2, tilt: 0.8, peak: 0.8 });
      this.vfx.ring({ x: c.x, y: c.y, z: c.z }, { billboard: true, color: 0xffe08a, from: 0.3, to: 1.8, dur: 0.25 });
    }
    this.vfx.clearArc('grab');
    this.grab = null;
    this.attackHeld = false;
    if (this.ui && this.ui.el.attackBtn) this.ui.el.attackBtn.classList.remove('holding');
  }

  doShove() {
    this.playerAnim = { type: 'push', t: 0, dur: 0.26 };
    this.handTool.trigger('push'); this.viewModel.trigger('push');
    this.audio.throwWhoosh();
    const pl = this.sandbox.player;
    const dirH = { x: Math.sin(this.playerFacing), z: Math.cos(this.playerFacing) };
    this.pendingStrikes.push({
      t: 0.06, fn: () => {
        this.sandbox.meleeStrike({ x: pl.x, y: 1.1, z: pl.z }, dirH, { id: 'shove', damage: 3, impulse: 16, up: 4.5, radius: 0.9, range: 2.1, cone: 0.75, maxTargets: 3, source: 'shove' });
        this.vfx.swingArc({ x: pl.x + dirH.x * 0.5, y: 1.12 + pl.y, z: pl.z + dirH.z * 0.5 }, this.playerFacing, { color: 0xfff0d0, r0: 0.5, r1: 1.5, dur: 0.18, tilt: 0.4, peak: 0.7 });
        this.fovKick = Math.max(this.fovKick, 0.8);
      },
    });
  }

  // ── 빔 무기 ────────────────────────────────────────────────
  startBeam(id) {
    this.beam = { tool: id };
    this.playerAnim = { type: 'hold', t: 0, dur: 0.28 };
    this.handTool.trigger('cast'); this.viewModel.trigger('cast');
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

  updateBeam(dt) {
    const b = this.beam; if (!b) return;
    const w = WEAPON_BY_ID[b.tool];
    const st = this.sandbox.stage;
    const aim = this.aimInfo || this.computeAim();
    const muzzle = this.muzzleWorld(_v1).clone();
    const dm = aim.dummy && aim.dummy.alive ? aim.dummy : null;
    const dnAim = !dm && aim.dino && aim.dino.alive ? aim.dino : null;
    const utAim = !dm && !dnAim && aim.ut && aim.ut.alive ? aim.ut : null;
    const target = dm ? (() => { const n = dm.rd.nodes[aim.nodeIndex]; return { x: n.x, y: n.y, z: n.z }; })()
      : dnAim ? (aim.kind === 'dino' && aim.point ? { x: aim.point.x, y: aim.point.y, z: aim.point.z } : { x: dnAim.x, y: 1.1 * (dnAim.scale || 1), z: dnAim.z })
      : utAim ? { x: utAim.x, y: 1.1, z: utAim.z }
      : { x: aim.point.x, y: aim.point.y, z: aim.point.z };
    target.x = clamp(target.x, -st.halfX + 0.05, st.halfX - 0.05);
    target.z = clamp(target.z, -st.halfZ + 0.05, st.halfZ - 0.05);
    target.y = clamp(target.y, 0.05, st.height - 0.05);

    this._arcT -= dt;
    const regenArcs = this._arcT <= 0;
    if (regenArcs) this._arcT = 0.045;

    if (b.tool === 'taser') {
      if (regenArcs) {
        this.vfx.setArc('tz0', makeLightningPoints(muzzle, target, { seg: 12, jitter: 0.2 }), 0xbdf3ff, 1);
        this.vfx.setArc('tz1', makeLightningPoints(muzzle, target, { seg: 10, jitter: 0.34 }), 0x5fb8ff, 0.65);
        if (dm) {
          const from = { x: target.x, y: target.y, z: target.z };
          const others = [];
          for (let i = 0; i < dm.rd.nodes.length; i++) if (i !== aim.nodeIndex) others.push(dm.rd.nodes[i]);
          for (let k = 2; k <= 3; k++) {
            const n = others[(Math.random() * others.length) | 0]; if (!n) continue;
            this.vfx.setArc('tz' + k, makeLightningPoints(from, { x: n.x, y: n.y, z: n.z }, { seg: 7, jitter: 0.28 }), k === 2 ? 0x9fe8ff : 0x6cc6ff, 0.85);
          }
        } else { this.vfx.clearArc('tz2'); this.vfx.clearArc('tz3'); }
      }
      this.vfx.burst(target, { count: 2, speed: 5.2, c0: [0.8, 0.96, 1], c1: [0.35, 0.65, 1], life: 0.36, size: 0.09, sizeEnd: 0.01, gravity: 9, drag: 1.0, bounce: 0.3, floorR: 0.03, jitter: 0.35, pool: 'sparks' });
      if (Math.random() < dt * 40) this.vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.2) * 3, vz: (Math.random() - 0.5) * 4, life: 0.3, s0: 0.07, s1: 0.01, c0: [0.85, 0.97, 1], c1: [0.4, 0.7, 1], gravity: 5, drag: 1.5, pool: 'sparks' });
      this.vfx.soft.spawn({ x: target.x, y: target.y, z: target.z, vx: 0, vy: 0, vz: 0, life: 0.08, s0: 1.15 + Math.random() * 0.5, s1: 0.55, c0: [0.55, 0.85, 1], c1: [0.25, 0.55, 1], gravity: 0, drag: 0, alpha: 0.8, fadeIn: 0.01, fadeOut: 0.6, pool: 'soft' });
      this._lightT -= dt;
      if (this._lightT <= 0) { this._lightT = 0.07; this.vfx.lightFlash(target, { color: 0x66c8ff, intensity: 22, dur: 0.1, distance: 8 }); this.trauma = Math.max(this.trauma, 0.13); }
      if (dm) this.sandbox.taserTick(dm, dt, target);
      else if (dnAim) this.sandbox.dinoTick(dnAim, dt, w);
      else if (utAim) this.sandbox.taserTickUt(utAim, dt);
    } else if (b.tool === 'freeze') {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 34);
      this.vfx.setBeam(0, muzzle, target, 0.1 + pulse * 0.03, 0x8fe6ff, 0.55);
      this.vfx.setBeam(1, muzzle, target, 0.045 + pulse * 0.015, 0xf2fbff, 0.8);
      if (dm) {
        this.vfx.frost(target, dt, { rate: 3 + (dm.freeze > 0.5 ? 3 : 0) });
        this.sandbox.freezeTick(dm, dt, target);
      } else if (dnAim) {
        this.vfx.frost(target, dt, { rate: 3 });
        this.sandbox.dinoTick(dnAim, dt, w);
      } else if (utAim) {
        this.vfx.frost(target, dt, { rate: 3 });
        this.sandbox.freezeTickUt(utAim, dt);
      } else {
        this.vfx.frost(target, dt, { rate: 1.5 });
      }
      for (let i = 0; i < 3; i++) {
        if (Math.random() > dt * 60) continue;
        const t = Math.random();
        const cx = muzzle.x + (target.x - muzzle.x) * t, cy = muzzle.y + (target.y - muzzle.y) * t, cz = muzzle.z + (target.z - muzzle.z) * t;
        const a = Math.random() * 6.28;
        this.vfx.sparks.spawn({ x: cx, y: cy, z: cz, vx: Math.cos(a) * 0.8 + (Math.random() - 0.5) * 2, vy: (Math.random() - 0.2) * 2, vz: Math.sin(a) * 0.8 + (Math.random() - 0.5) * 2, life: 0.4, s0: 0.07, s1: 0.02, c0: [0.85, 0.97, 1], c1: [0.4, 0.75, 1], gravity: 2.5, drag: 2, pool: 'sparks' });
      }
    } else if (b.tool === 'flame') {
      const pl = this.sandbox.player;
      const origin = { x: pl.x, y: 1.15 + pl.y, z: pl.z };
      let dx = aim.point.x - origin.x, dz = aim.point.z - origin.z;
      const hl = Math.hypot(dx, dz) || 1; dx /= hl; dz /= hl;
      const dirH = { x: dx, z: dz };
      const jetLen = 4.4;
      const far = { x: origin.x + dx * jetLen + (Math.random() - 0.5) * 0.3, y: origin.y - 0.1 + (Math.random() - 0.5) * 0.3, z: origin.z + dz * jetLen + (Math.random() - 0.5) * 0.3 };
      this.vfx.flameJet(muzzle, far, dt, 1);
      this._lightT -= dt;
      if (this._lightT <= 0) { this._lightT = 0.09; this.vfx.lightFlash(far, { color: 0xff8a3a, intensity: 26, dur: 0.12, distance: 10 }); this.trauma = Math.max(this.trauma, 0.15); }
      this.sandbox.flameCone(origin, dirH, w, dt);
      this.audio.crackle(dt, true);
    }
  }

  // ── 즉발/투척/설치/치료 무기 발사 ─────────────────────────────
  aimDirFrom(muzzle, aim) {
    const p = aim && aim.point ? aim.point : { x: muzzle.x, y: muzzle.y, z: muzzle.z - 5 };
    let dx = p.x - muzzle.x, dy = p.y - muzzle.y, dz = p.z - muzzle.z;
    const l = Math.hypot(dx, dy, dz);
    if (l < 0.3) { dx = this.camFwd.x; dy = this.camFwd.y; dz = this.camFwd.z; const ll = Math.hypot(dx, dy, dz) || 1; return { x: dx / ll, y: dy / ll, z: dz / ll }; }
    return { x: dx / l, y: dy / l, z: dz / l };
  }

  impactAtAim(aim, power, palette, decal) {
    if (!aim || aim.kind === 'none') return;
    const n = aim.normal || { x: 0, y: 1, z: 0 };
    this.vfx.impact(aim.point, n, { power, debris: true, palette, debrisColors: [0x8b8f96, 0x5c6066] });
    if (decal && (aim.kind === 'ground')) this.vfx.decal(aim.point, 0.22, 0.75, 14);
    if (aim.kind === 'ground' || aim.kind === 'obstacle') {
      this.vfx.burst(aim.point, { count: 3, speed: 1.6, c0: [0.82, 0.82, 0.85], c1: [0.58, 0.58, 0.62], life: 0.5, size: 0.24, sizeEnd: 0.7, gravity: -0.3, drag: 2.2, alpha: 0.3, pool: 'smoke', jitter: 0.15 });
    }
  }

  disasterPoint(aim) {
    const st = this.sandbox.stage;
    const p = aim && aim.point ? aim.point.clone() : new THREE.Vector3(0, 1.2, 0);
    p.x = clamp(p.x, -st.halfX + 1.2, st.halfX - 1.2);
    p.z = clamp(p.z, -st.halfZ + 1.2, st.halfZ - 1.2);
    p.y = clamp(p.y, 1.0, Math.min(14, st.height - 2));
    return p;
  }

  fireTool() {
    const w = WEAPON_BY_ID[this.tool];
    if (!w || w.kind === 'grab' || w.kind === 'beam') return;
    if (this.cooldowns[w.id] > 0) return;
    this.cooldowns[w.id] = w.cooldown || 0.1;
    // v10: 발사 이펙트 축소 — 무기별 발사 순번(연사 총기의 트레이서·섬광·연기·스파크를 몇 발에 한 번만 낼지 결정)
    const seq = ((this._shotSeq || (this._shotSeq = {}))[w.id] = ((this._shotSeq && this._shotSeq[w.id]) || 0) + 1);
    this.playerFacing = this.camFaceYaw();
    const aim = this.aimInfo || this.computeAim();
    const pl = this.sandbox.player;
    const fwd = { x: Math.sin(this.playerFacing), z: Math.cos(this.playerFacing) };
    const originH = { x: pl.x, y: 1.1 + pl.y, z: pl.z };
    const vm = this.handTool, vmf = this.viewModel, au = this.audio, vfx = this.vfx;
    const anim = (type, dur) => { this.playerAnim = { type, t: 0, dur }; };
    switch (w.id) {
      case 'punch': case 'hammer': case 'bat': case 'katana': case 'chainsaw': case 'axe': case 'lightsaber': case 'mace':
      case 'medieval_sword': case 'greatsword': case 'warhammer': case 'karambit': case 'balisong': case 'excalibur': {
        const type = w.id;
        const isSlash = type === 'katana' || type === 'lightsaber' || type === 'medieval_sword' || type === 'excalibur' || type === 'karambit' || type === 'balisong';
        const isChop = type === 'hammer' || type === 'axe' || type === 'mace' || type === 'warhammer';
        const isWide = type === 'bat' || type === 'greatsword';
        const animDur = { punch: 0.26, katana: 0.24, lightsaber: 0.28, hammer: 0.42, axe: 0.52, mace: 0.56, bat: 0.34, chainsaw: 0.16, medieval_sword: 0.3, greatsword: 0.5, warhammer: 0.52, karambit: 0.16, balisong: 0.18, excalibur: 0.38 }[type] || 0.32;
        anim(type === 'lightsaber' ? 'katana' : isChop ? 'hammer' : isWide ? 'bat' : isSlash ? 'katana' : type, animDur);
        const trig = type === 'punch' ? 'swing' : isChop ? 'chop' : type === 'balisong' ? 'flip' : type === 'chainsaw' ? 'grind' : isSlash ? 'slash' : 'sweep';
        vm.trigger(trig); vmf.trigger(trig);
        const arcColor = type === 'katana' ? 0x9ff6ff : type === 'lightsaber' ? 0x6feaff : type === 'bat' ? 0xffffff : type === 'hammer' ? 0xffd9a0 : type === 'axe' ? 0xffe6c0 : type === 'mace' ? 0xffc48a : type === 'chainsaw' ? 0xffd27a : type === 'excalibur' ? 0xffe27a : type === 'greatsword' ? 0xfff2d8 : type === 'medieval_sword' ? 0xe8f2ff : type === 'karambit' || type === 'balisong' ? 0xd8f0ff : 0xfff0d0;
        let spin = 1;
        if (isSlash) { this.slashDir = -(this.slashDir || 1); spin = this.slashDir; }
        if (type === 'greatsword' || type === 'warhammer') { this.slashDir = -(this.slashDir || 1); spin = this.slashDir; }
        const arcR1 = type === 'punch' ? 1.15 : type === 'chainsaw' ? 1.35 : type === 'hammer' || type === 'warhammer' ? 1.85 : type === 'axe' || type === 'mace' ? 2.05 : type === 'greatsword' ? 2.65 : type === 'karambit' ? 1.45 : type === 'balisong' ? 1.5 : type === 'medieval_sword' ? 2.15 : type === 'excalibur' ? 2.3 : 2.0;
        vfx.swingArc({ x: pl.x + fwd.x * 0.55, y: 1.08 + pl.y, z: pl.z + fwd.z * 0.55 }, this.playerFacing + (isSlash || isWide ? -0.45 : 0), {
          color: arcColor, r0: type === 'punch' || type === 'chainsaw' ? 0.55 : type === 'karambit' || type === 'balisong' ? 0.55 : 0.8, r1: arcR1,
          dur: isSlash ? 0.16 : type === 'chainsaw' ? 0.12 : type === 'greatsword' ? 0.24 : 0.2, tilt: isChop ? 0.95 : (type === 'punch' || type === 'greatsword' ? 0.35 : 0), spin, peak: isSlash ? 0.95 : type === 'excalibur' || type === 'greatsword' ? 0.9 : 0.7,
        });
        if (isSlash && this.viewMode === 'first') vmf.playArc(arcColor, 0.18, false);
        if (type === 'lightsaber') this.audio.saberSwing(); else if (type === 'axe') this.audio.axeSwing(); else if (type === 'mace') this.audio.maceSwing(); else if (type === 'warhammer') this.audio.warhammerSwing(); else if (type === 'greatsword') this.audio.greatSwing(); else if (type === 'excalibur') this.audio.excaliburSwing(); else if (type === 'medieval_sword') this.audio.swordSwing(); else if (type === 'karambit' || type === 'balisong') this.audio.knifeSwing(); else if (type === 'chainsaw') this.audio.chainsawRev(); else au.swing(w.id);
        if (type === 'balisong') this.audio.butterflyFlip();
        if (type === 'excalibur') { const gr = 0xffd45a; vfx.lightFlash({ x: pl.x + fwd.x * 1.4, y: 1.25 + pl.y, z: pl.z + fwd.z * 1.4 }, { color: gr, intensity: 22, dur: 0.22, distance: 10 }); }
        this.pendingStrikes.push({
          t: w.contact || 0.06, fn: () => {
            let dirH = { x: Math.sin(this.playerFacing), z: Math.cos(this.playerFacing) };
            // v15: 긴 몸 공룡은 조준 광선이 실제로 맞은 몸통 지점을 향해 휘두른다
            const aimTgt = (aim.dummy && aim.dummy.alive) ? aim.dummy.rd.center() : (aim.dino && aim.dino.alive ? (aim.kind === 'dino' && aim.point ? { x: aim.point.x, y: 1.1 * aim.dino.scale, z: aim.point.z } : { x: aim.dino.x, y: 1.1 * aim.dino.scale, z: aim.dino.z }) : (aim.ut && aim.ut.alive ? { x: aim.ut.x, y: 1.1, z: aim.ut.z } : null));
            if (aimTgt) {
              const dx = aimTgt.x - originH.x, dz = aimTgt.z - originH.z; const l = Math.hypot(dx, dz) || 1;
              if (l < w.range + (aim.dummy ? 1.8 : 5.0)) { dirH = { x: dx / l, z: dz / l }; this.playerFacing = Math.atan2(dirH.x, dirH.z); }
            }
            const hits = this.sandbox.meleeStrike(originH, dirH, w);
            this._netAct({ k: 'melee', tool: w.id, ox: originH.x, oy: originH.y, oz: originH.z, dx: dirH.x, dz: dirH.z });
            if (hits.length) {
              this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); this.addShake(w.shake * 0.5);
              if (isSlash) this.addShake(0.12);
            }
            if (type === 'chainsaw') {
              // 톱날이 맞물리는 불똥 — 바라보는 지점에 부딪힘 스파크
              const tip = { x: pl.x + dirH.x * Math.min(w.range * 0.8, 1.9), y: 1.05 + pl.y, z: pl.z + dirH.z * Math.min(w.range * 0.8, 1.9) };
              if (aim.point) { tip.x = aim.point.x; tip.y = aim.point.y; tip.z = aim.point.z; }
              vfx.burst(tip, { count: hits.length ? 7 : 2, speed: 4.5, c0: [1, 0.9, 0.55], c1: [1, 0.45, 0.12], life: 0.28, size: 0.07, sizeEnd: 0.01, gravity: 8, drag: 1.6, pool: 'sparks', jitter: 0.18 });
              if (hits.length) vfx.soft.spawn({ x: tip.x, y: tip.y, z: tip.z, vx: 0, vy: 0, vz: 0, life: 0.12, s0: 0.5, s1: 0.2, c0: [1, 0.8, 0.45], c1: [1, 0.4, 0.1], gravity: 0, drag: 0, alpha: 0.8, pool: 'soft' });
            }
            if (type === 'lightsaber') {
              const tip = aim.point ? { x: aim.point.x, y: aim.point.y, z: aim.point.z } : { x: pl.x + dirH.x * 2.2, y: 1.1 + pl.y, z: pl.z + dirH.z * 2.2 };
              vfx.lightFlash(tip, { color: 0x6feaff, intensity: hits.length ? 26 : 12, dur: 0.12, distance: 9 });
              vfx.flash(tip, { star: true, color: 0xaef6ff, from: 0.2, to: hits.length ? 1.5 : 0.7, dur: 0.12 });
            }
            if (type === 'axe' || type === 'mace') {
              const tip = aim.point ? { x: aim.point.x, y: aim.point.y, z: aim.point.z } : { x: pl.x + dirH.x * 2.2, y: 0.9 + pl.y, z: pl.z + dirH.z * 2.2 };
              if (hits.length) vfx.ring({ x: tip.x, y: tip.y, z: tip.z }, { billboard: true, color: type === 'mace' ? 0xffc48a : 0xffe6c0, from: 0.3, to: 1.8, dur: 0.24 });
              if (!hits.length && (aim.kind === 'ground' || aim.kind === 'obstacle' || aim.kind === 'breakable')) this.impactAtAim(aim, type === 'mace' ? 0.8 : 0.6, [0.85, 0.82, 0.78], type === 'mace');
            }
            if (type === 'warhammer' || type === 'greatsword') {
              const tip = aim.point ? { x: aim.point.x, y: aim.point.y, z: aim.point.z } : { x: pl.x + dirH.x * 2.3, y: 0.9 + pl.y, z: pl.z + dirH.z * 2.3 };
              if (hits.length) vfx.ring({ x: tip.x, y: tip.y, z: tip.z }, { billboard: true, color: type === 'warhammer' ? 0xffd9a0 : 0xfff2d8, from: 0.3, to: type === 'greatsword' ? 2.4 : 1.9, dur: 0.24 });
              if (!hits.length && (aim.kind === 'ground' || aim.kind === 'obstacle' || aim.kind === 'breakable')) this.impactAtAim(aim, type === 'warhammer' ? 0.9 : 0.7, [0.85, 0.82, 0.78], true);
            }
            if (type === 'excalibur') {
              // v16: X칼리버 신성 검기 — 전방 일직선을 관통하는 황금 충격파 (경로 위 모든 더미 타격)
              const waveW = { id: 'excaliburWave', damage: w.waveDamage ?? 26, impulse: w.waveImpulse ?? 18, up: w.waveUp ?? 5, radius: 0.6, range: w.waveRange ?? 16 };
              const wdir = { x: dirH.x, z: dirH.z };
              const wr = this.sandbox.waveStrike({ x: pl.x + dirH.x * 0.4, y: 1.05 + pl.y, z: pl.z + dirH.z * 0.4 }, wdir, waveW);
              const wEnd = wr.end || { x: pl.x + dirH.x * 12, y: 1.2 + pl.y, z: pl.z + dirH.z * 12 };
              const wStart = { x: pl.x + dirH.x * 0.5, y: 1.12 + pl.y, z: pl.z + dirH.z * 0.5 };
              vfx.tracer(wStart, wEnd, 0xffe27a, 0.2, 2.1);
              vfx.tracer(wStart, wEnd, 0xfff6d0, 0.12, 1.1);
              vfx.lightFlash(wEnd, { color: 0xffd45a, intensity: wr.hits.length ? 30 : 14, dur: 0.18, distance: 12 });
              for (const h of wr.hits) vfx.ring(h.point, { billboard: true, color: 0xffe27a, from: 0.25, to: 1.9, dur: 0.3 });
              vfx.flash({ x: wEnd.x, y: wEnd.y, z: wEnd.z }, { star: true, color: 0xffe9a8, from: 0.25, to: wr.hits.length ? 1.5 : 0.7, dur: 0.14 });
            }
          },
        });
        break;
      }
      case 'revolver': {
        // v16: 리볼버 — 묵직한 단발 히트스캔 · 높은 데미지 · 쏠 때마다 시선이 위로 튀는 상향 반동
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.2); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.3); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.revolverShot();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        const spread = this.adsSpreadFor(w);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread });
        for (const end of res.tracers) { vfx.tracer(muzzle, end, 0xfff1c8, 0.14, 1.15); }
        vfx.flash(muzzle, { star: true, color: 0xffe2a0, from: 0.36, to: 1.6, dur: 0.09 });
        vfx.burst(muzzle, { count: 5, speed: 2.4, spread: 0.5, dir, c0: [0.86, 0.86, 0.88], c1: [0.6, 0.6, 0.64], life: 0.5, size: 0.16, sizeEnd: 0.55, gravity: -0.5, drag: 2.4, alpha: 0.3, pool: 'smoke', jitter: 0.05 });
        vfx.burst(muzzle, { count: 5, speed: 6.2, spread: 0.5, dir, c0: [1, 0.86, 0.48], c1: [1, 0.45, 0.12], life: 0.22, size: 0.05, sizeEnd: 0.01, gravity: 4, drag: 2.2, pool: 'sparks', jitter: 0.03 });
        vmf.muzzleFlash(1.35);
        // 상향 반동 — 조준 여부와 무관하게 시선이 위로 튀어 오른다
        this.pitchRecoil = Math.min(0.4, this.pitchRecoil + (adsOn ? w.adsKick : (w.kick || 0.05)));
        if (adsOn) { this.addShake(w.shake * 0.5); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov * 0.22); }
        else { this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); }
        if (res.hits.length === 0) { this.impactAtAim(aim, 0.55, [1, 0.85, 0.5], false); if (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') au.bulletHit({ power: 0.4 }); }
        break;
      }
      case 'slingshot': case 'bow': case 'crossbow': case 'nailgun': {
        // v16: 새총(자갈) · 활(화살) · 석궁(볼트 관통) · 네일건(못 연사) — 전용 투사체
        // v17: 석궁은 ADS 조준을 지원 — 조준 중에는 총열이 젖혀지지 않고(미세 킥백) 시선이 위로 반동한다
        const adsOn = this.adsActive && w.id === 'crossbow';
        if (w.id === 'nailgun') { anim('recoil', 0.07); vm.trigger('recoil'); vmf.trigger('recoil'); au.nailgunShot(); }
        else if (w.id === 'slingshot') { anim('cast', 0.18); vm.trigger('swing'); vmf.trigger('swing'); au.slingshotShot(); }
        else if (w.id === 'bow') { anim('cast', 0.26); vm.trigger('cast'); vmf.trigger('cast'); au.bowShot(); }
        else if (adsOn) { anim('adsRecoil', 0.22); vm.trigger('kickback'); vmf.trigger('kickback'); au.crossbowShot(); }
        else { anim('recoil', 0.3); vm.trigger('recoil'); vmf.trigger('recoil'); au.crossbowShot(); }
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const target = aim.point.clone();
        if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
        const stg = this.sandbox.stage;
        target.x = clamp(target.x, -stg.halfX + 0.3, stg.halfX - 0.3);
        target.z = clamp(target.z, -stg.halfZ + 0.3, stg.halfZ - 0.3);
        target.y = clamp(target.y, 0.15, stg.height - 0.5);
        const dir = target.clone().sub(muzzle).normalize();
        // 멀티 동기화: 같은 조줄선으로 호스트에서도 피해를 적용한다 (히트스캔 근사)
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread: 0 });
        this.launchBolt(w, muzzle, dir);
        if (w.id === 'nailgun') {
          if (seq % 3 === 0) vfx.flash(muzzle, { star: true, color: 0xffe2a0, from: 0.06, to: 0.26, dur: 0.03 });
          vmf.muzzleFlash(0.3, 0.03, 0.45);
          this.addShake(w.shake); this.fovKick = Math.max(this.fovKick, w.fov); this.hitstop = Math.max(this.hitstop, w.hitstop);
        } else if (w.id === 'crossbow') {
          vfx.flash(muzzle, { star: true, color: 0xfff0c0, from: adsOn ? 0.14 : 0.2, to: adsOn ? 0.62 : 0.9, dur: 0.08 });
          vmf.muzzleFlash(adsOn ? 0.6 : 0.85);
          if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.5); this.fovKick = Math.max(this.fovKick, w.fov * 0.22); this.hitstop = Math.max(this.hitstop, w.hitstop); }
          else { this.addShake(w.shake); this.fovKick = Math.max(this.fovKick, w.fov); this.hitstop = Math.max(this.hitstop, w.hitstop); }
        } else if (w.id === 'bow') {
          vfx.burst(muzzle, { count: 4, speed: 2.2, dir, spread: 0.4, c0: [0.9, 0.86, 0.74], c1: [0.7, 0.64, 0.5], life: 0.3, size: 0.08, sizeEnd: 0.24, gravity: -0.4, drag: 2.4, alpha: 0.25, pool: 'smoke', jitter: 0.03 });
          this.addShake(w.shake * 0.4); this.fovKick = Math.max(this.fovKick, w.fov * 0.4);
        } else {
          vfx.flash(muzzle, { star: true, color: 0xfff0c8, from: 0.08, to: 0.34, dur: 0.04 });
          this.addShake(w.shake * 0.4);
        }
        break;
      }
      case 'gun': {
        // 샷건: 산탄 8발이 원뿔로 퍼져 펠릿마다 개별 레이·트레이서·데미지
        // 조준(ADS) 중에는 총이 위로 젖혀지지 않고(미세 킥백만) 카메라 시선이 위로 크게 상승
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.2); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.34); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.gun();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        const spread = this.adsSpreadFor(w);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread });
        for (let i = 0; i < res.tracers.length; i++) {
          const end = res.tracers[i];
          vfx.tracer(muzzle, end, i % 3 === 0 ? 0xfff2c2 : 0xffd98a, 0.06 + (i % 4) * 0.012, 1.2);
        }
        // 총구 화염 + 연기 + 산탄 불똥
        vfx.flash(muzzle, { star: true, color: 0xffe2a0, from: 0.5, to: 2.2, dur: 0.13 });
        vfx.flash(muzzle, { color: 0xfff6dc, from: 0.3, to: 1.1, dur: 0.08 });
        vfx.burst(muzzle, { count: 7, speed: 3.0, spread: 0.8, dir, c0: [0.88, 0.88, 0.9], c1: [0.6, 0.6, 0.64], life: 0.6, size: 0.2, sizeEnd: 0.75, gravity: -0.6, drag: 2.4, alpha: 0.35, pool: 'smoke', jitter: 0.06 });
        vfx.burst(muzzle, { count: 8, speed: 7.5, spread: 0.9, dir, c0: [1, 0.86, 0.48], c1: [1, 0.45, 0.12], life: 0.26, size: 0.06, sizeEnd: 0.01, gravity: 4, drag: 2.2, pool: 'sparks', jitter: 0.04 });
        vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.07, s0: 0.9, s1: 0.25, c0: [1, 0.9, 0.55], c1: [1, 0.5, 0.15], gravity: 0, drag: 0, pool: 'soft', alpha: 0.95 });
        vfx.debrisBurst(muzzle, { count: 1, speed: 3.4, colors: [0xd9a441], size: 0.06, life: 1.6, up: 2.2, spread: 0.4, gravity: 18, bounce: 0.45 });
        vmf.muzzleFlash(1.7);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.45); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov * 0.22); }
        else { this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); }
        if (res.hits.length === 0) { this.impactAtAim(aim, 0.55, [1, 0.85, 0.5], true); if (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') au.bulletHit({ power: 0.34 }); }
        break;
      }
      case 'ar': {
        // 돌격소총: 누르고 있으면 연사 · 조준 시 집탄률 상승
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.11); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.15); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.rifle();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        const spread = this.adsSpreadFor(w);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread });
        // v10: 이펙트 축소 — 2발당 1회만 트레이서·섬광·연기 (은은하게)
        if (seq % 2 === 0) {
          for (const end of res.tracers) vfx.tracer(muzzle, end, 0xffefb8, 0.045, 0.8);
          vfx.flash(muzzle, { star: true, color: 0xffe6ac, from: 0.16, to: 0.62, dur: 0.05 });
          if (seq % 4 === 0) vfx.burst(muzzle, { count: 2, speed: 2.0, c0: [0.86, 0.86, 0.88], c1: [0.62, 0.62, 0.66], life: 0.32, size: 0.11, sizeEnd: 0.4, gravity: -0.5, drag: 2.6, alpha: 0.22, pool: 'smoke', jitter: 0.05 });
          vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.04, s0: 0.3, s1: 0.12, c0: [1, 0.86, 0.5], c1: [1, 0.5, 0.15], gravity: 0, drag: 0, pool: 'soft', alpha: 0.6 });
        }
        if (seq % 3 === 0) vfx.debrisBurst(muzzle, { count: 1, speed: 3.0, colors: [0xd9a441], size: 0.045, life: 1.2, up: 2.0, spread: 0.45, gravity: 18, bounce: 0.45 });
        vmf.muzzleFlash(0.68, 0.045, 0.72);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.4); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov * 0.18); }
        else { this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); }
        if (res.hits.length === 0) { this.impactAtAim(aim, 0.4, [1, 85, 0.5], false); if (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') au.bulletHit({ power: 0.3 }); }
        break;
      }
      case 'railgun': {
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.22); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.36); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.gun(); au.swing('bat');
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread: 0 });
        const res = this.sandbox.railgunShot(muzzle, dir, w);
        vfx.tracer(muzzle, res.end, 0x9ffcff, 0.35);
        vfx.tracer(muzzle, res.end, 0xffffff, 0.24);
        this.railBeam = { from: muzzle.clone(), to: new THREE.Vector3(res.end.x, res.end.y, res.end.z), t: 0.24 };
        vfx.flash(muzzle, { star: true, color: 0x9ffcff, from: 0.4, to: 2.4, dur: 0.2 });
        vfx.lightFlash(muzzle, { color: 0x7df9ff, intensity: 40, dur: 0.25, distance: 16 });
        vfx.burst(muzzle, { count: 8, speed: 5, dir, spread: 0.4, c0: [0.75, 0.98, 1], c1: [0.3, 0.7, 1], life: 0.35, size: 0.09, sizeEnd: 0.01, gravity: 2, drag: 2, pool: 'sparks' });
        for (const h of res.hits) vfx.ring(h.point, { billboard: true, color: 0x9ffcff, from: 0.25, to: 1.8, dur: 0.3 });
        vmf.muzzleFlash(1.5);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.5); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov * 0.25); }
        else { this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); }
        if (res.hits.length === 0) { this.impactAtAim(aim, 0.75, [0.7, 0.95, 1], false); if (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') au.bulletHit({ power: 0.4 }); }
        break;
      }
      case 'sniper': {
        // 정통 실탄 볼트액션 저격총: 초장거리 즉시 적중 · 한 방에 크게 날아감 · 조준 시 스코프 + 화면 강한 반동
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.24); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.42); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.sniperShot();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        this._netAct({ k: 'hitscan', tool: 'sniper', ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread: 0 });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread: 0 });
        for (const end of res.tracers) { vfx.tracer(muzzle, end, 0xfff1c8, 0.42, 1.6); vfx.tracer(muzzle, end, 0xffffff, 0.3, 1.1); }
        vfx.flash(muzzle, { star: true, color: 0xffe6b0, from: 0.5, to: 2.8, dur: 0.18 });
        vfx.burst(muzzle, { count: 9, speed: 4.5, spread: 0.45, dir, c0: [0.86, 0.86, 0.88], c1: [0.6, 0.6, 0.64], life: 0.7, size: 0.22, sizeEnd: 0.85, gravity: -0.5, drag: 2.2, alpha: 0.35, pool: 'smoke', jitter: 0.05 });
        vfx.burst(muzzle, { count: 9, speed: 8, spread: 0.5, dir, c0: [1, 0.9, 0.6], c1: [1, 0.45, 0.12], life: 0.3, size: 0.07, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks' });
        vmf.muzzleFlash(1.9);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.55); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov * 0.2); }
        else { this.addShake(w.shake); this.hitstop = Math.max(this.hitstop, w.hitstop); this.fovKick = Math.max(this.fovKick, w.fov); }
        if (res.hits.length === 0) { this.impactAtAim(aim, 0.85, [1, 0.9, 0.6], false); if (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') au.bulletHit({ power: 0.5 }); }
        break;
      }
      case 'smg': {
        // 기관단총: 초고속 연사·약한 반동(플린치 위주) · 조준 시 집탄률 상승
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.06); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.085); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.smgShot();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        const spread = this.adsSpreadFor(w);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread });
        // v10: 이펙트 축소 — 2발당 1회만 트레이서·섬광·불꽃
        if (seq % 2 === 0) {
          for (const end of res.tracers) vfx.tracer(muzzle, end, 0xffe7ad, 0.03, 0.55);
          vfx.flash(muzzle, { star: true, color: 0xffe2a0, from: 0.11, to: 0.42, dur: 0.038 });
          vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.03, s0: 0.26, s1: 0.1, c0: [1, 0.86, 0.5], c1: [1, 0.5, 0.15], gravity: 0, drag: 0, pool: 'soft', alpha: 0.6 });
        }
        if (res.hits.length === 0 && aim.kind !== 'none') { if (seq % 4 === 0) this.impactAtAim(aim, 0.2, [1, 0.88, 0.55], false); }
        vmf.muzzleFlash(0.46, 0.032, 0.62);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.5); } else { this.addShake(w.shake); this.fovKick = Math.max(this.fovKick, w.fov); }
        this.hitstop = Math.max(this.hitstop, w.hitstop);
        if (res.hits.length === 0 && (aim.kind === 'breakable' || aim.kind === 'obstacle' || aim.kind === 'ground') && Math.random() < 0.35) au.bulletHit({ power: 0.18 });
        break;
      }
      case 'minigun': {
        // 미니건: 6총열 회전 + 초고속 폭풍 연사
        const adsOn = this.adsActive;
        if (adsOn) { anim('adsRecoil', 0.055); vm.trigger('kickback'); vmf.trigger('kickback'); }
        else { anim('recoil', 0.075); vm.trigger('recoil'); vmf.trigger('recoil'); }
        au.minigunShot();
        this.spinT = Math.min(1, (this.spinT || 0) + 0.34);
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        const dir = this.aimDirFrom(muzzle, aim);
        const spread = this.adsSpreadFor(w);
        this._netAct({ k: 'hitscan', tool: w.id, ox: muzzle.x, oy: muzzle.y, oz: muzzle.z, dx: dir.x, dy: dir.y, dz: dir.z, spread });
        const res = this.sandbox.hitscanShot(muzzle, dir, w, { spread });
        // v10: 미니건 발사 이펙트 축소 — 4발당 1회만 트레이서·섬광·불꽃·연기, 2발당 1회는 아주 작은 섬광만
        if (seq % 4 === 0) {
          for (const end of res.tracers) vfx.tracer(muzzle, end, 0xffd98a, 0.032, 0.55);
          vfx.flash(muzzle, { star: true, color: 0xffd27a, from: 0.14, to: 0.52, dur: 0.038 });
          vfx.sparks.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.03, s0: 0.28, s1: 0.1, c0: [1, 0.85, 0.5], c1: [1, 0.45, 0.12], gravity: 0, drag: 0, pool: 'soft', alpha: 0.6 });
          vfx.burst(muzzle, { count: 1, speed: 1.8, spread: 0.5, dir, c0: [0.86, 0.86, 0.88], c1: [0.64, 0.64, 0.68], life: 0.3, size: 0.1, sizeEnd: 0.36, gravity: -0.5, drag: 2.6, alpha: 0.2, pool: 'smoke', jitter: 0.05 });
        } else if (seq % 2 === 0) {
          vfx.flash(muzzle, { star: true, color: 0xffd27a, from: 0.06, to: 0.24, dur: 0.028 });
        }
        if (res.hits.length === 0 && aim.kind !== 'none' && seq % 4 === 0) this.impactAtAim(aim, 0.24, [1, 0.86, 0.5], false);
        vmf.muzzleFlash(0.38, 0.028, 0.5);
        if (adsOn) { this.addAdsRecoil(w); this.addShake(w.shake * 0.55); } else { this.addShake(w.shake); this.fovKick = Math.max(this.fovKick, w.fov); }
        this.hitstop = Math.max(this.hitstop, w.hitstop);
        break;
      }
      case 'glauncher': {
        anim('recoil', 0.3); vm.trigger('launch'); vmf.trigger('launch'); au.grenadeLaunch();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        vfx.flash(muzzle, { star: true, color: 0xffd9a0, from: 0.25, to: 1.0, dur: 0.1 });
        vfx.burst(muzzle, { count: 6, speed: 2.4, c0: [0.82, 0.82, 0.84], c1: [0.55, 0.55, 0.58], life: 0.5, size: 0.2, sizeEnd: 0.7, gravity: -0.4, drag: 2.4, alpha: 0.32, pool: 'smoke', jitter: 0.06 });
        this.launchGrenade(w, aim, muzzle);
        vmf.muzzleFlash(1.1);
        this.addShake(w.shake * 0.45); this.fovKick = Math.max(this.fovKick, 1.4);
        break;
      }
      case 'plasma': {
        anim('recoil', 0.32); vm.trigger('recoil'); vmf.trigger('recoil'); au.plasmaShot();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        vfx.flash(muzzle, { star: true, color: 0x8ff2ff, from: 0.3, to: 1.5, dur: 0.14 });
        vfx.lightFlash(muzzle, { color: 0x62e6ff, intensity: 26, dur: 0.16, distance: 10 });
        vfx.burst(muzzle, { count: 8, speed: 4.6, c0: [0.78, 0.98, 1], c1: [0.32, 0.72, 1], life: 0.32, size: 0.085, sizeEnd: 0.01, gravity: 1.5, drag: 2, pool: 'sparks', jitter: 0.05 });
        this.launchPlasma(w, aim, muzzle);
        vmf.muzzleFlash(1.25);
        this.addShake(w.shake * 0.45); this.hitstop = Math.max(this.hitstop, w.hitstop * 0.5); this.fovKick = Math.max(this.fovKick, 1.8);
        break;
      }
      case 'airstrike': {
        anim('cast', 0.34); vm.trigger('cast'); vmf.trigger('cast'); au.flareShot();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        vfx.flash(muzzle, { star: true, color: 0xff6a4a, from: 0.25, to: 1.2, dur: 0.12 });
        this.pendingStrikes.push({ t: 0.12, fn: () => this.callAirstrike(w, aim) });
        break;
      }
      case 'c4': {
        anim('throw', 0.3); vm.trigger('throw'); vmf.trigger('throw'); au.c4Place();
        this.pendingStrikes.push({ t: 0.08, fn: () => this.throwC4(w, aim) });
        break;
      }
      case 'shuriken': {
        anim('throw', 0.3); vm.trigger('throw'); vmf.trigger('throw'); au.shurikenThrow();
        this.throwShuriken(w, aim);
        break;
      }
      case 'bomb': {
        anim('throw', 0.32); vm.trigger('throw'); vmf.trigger('throw'); au.pinPull(); au.throwWhoosh();
        this.pendingStrikes.push({ t: 0.1, fn: () => this.throwBomb(w, aim) });
        break;
      }
      case 'dynamite': {
        anim('place', 0.26); vm.trigger('place'); vmf.trigger('place'); au.pinPull(); au.fuse(w.fuse);
        this.pendingStrikes.push({ t: 0.08, fn: () => this.placeDynamite(w, aim) });
        break;
      }
      case 'rocket': {
        anim('recoil', 0.34); vm.trigger('launch'); vmf.trigger('launch'); au.rocketLaunch();
        const muzzle = this.muzzleWorld(new THREE.Vector3());
        vfx.flash(muzzle, { star: true, color: 0xffd9a0, from: 0.3, to: 1.4, dur: 0.14 });
        vfx.soft.spawn({ x: muzzle.x, y: muzzle.y, z: muzzle.z, vx: 0, vy: 0, vz: 0, life: 0.18, s0: 1.2, s1: 0.4, c0: [1, 0.85, 0.5], c1: [1, 0.4, 0.1], gravity: 0, drag: 0, alpha: 0.9, pool: 'soft' });
        vfx.burst(muzzle, { count: 10, speed: 3.2, spread: 1, dir: { x: 0, y: 0.1, z: 0 }, c0: [0.7, 0.7, 0.72], c1: [0.4, 0.4, 0.42], life: 0.7, size: 0.35, sizeEnd: 1.1, gravity: -0.5, drag: 2.2, alpha: 0.35, pool: 'smoke', jitter: 0.2 });
        this.launchRocket(w, aim, muzzle);
        vmf.muzzleFlash(1.6);
        this.addShake(w.shake * 0.5); this.fovKick = Math.max(this.fovKick, 1.6);
        break;
      }
      case 'blackhole': {
        anim('cast', 0.34); vm.trigger('cast'); vmf.trigger('cast');
        const p = this.disasterPoint(aim);
        const a = w.attract || { strength: 78, spin: 5.4, radius: 12 };
        const by = Math.max(1.0, Math.min(p.y, 12));
        this.sandbox.blackholeStart({ x: p.x, y: by, z: p.z }, { duration: w.duration, strength: a.strength, spin: a.spin, radius: a.radius, damage: w.damage, impulse: w.impulse, expRadius: w.radius, source: 'blackhole' });
        this._netAct({ k: 'blackhole', tool: 'blackhole', x: p.x, y: by, z: p.z });
        break;
      }
      case 'meteor': {
        anim('cast', 0.36); vm.trigger('cast'); vmf.trigger('cast'); au.meteorWhistle();
        this.pendingStrikes.push({ t: 0.12, fn: () => this.callMeteor(w, aim) });
        break;
      }
      case 'hero_pill': {
        // v12: 히어로 알약 — 사용하면 히어로로 변신 (다시 쓰거나 해제 버튼/같은 칸 재선택 → 일반 복귀)
        anim('heal', 0.3); vm.trigger('heal'); vmf.trigger('heal');
        this.setHeroMode(!this.sandbox.hero.on);
        break;
      }
      case 'medkit': {
        anim('heal', 0.3); vm.trigger('heal'); vmf.trigger('heal');
        let dirH = { x: fwd.x, z: fwd.z };
        if (aim.dummy || aim.breakable) { const dx = aim.point.x - pl.x, dz = aim.point.z - pl.z; const l = Math.hypot(dx, dz) || 1; dirH = { x: dx / l, z: dz / l }; this.playerFacing = Math.atan2(dirH.x, dirH.z); }
        const res = this.sandbox.healAt({ x: pl.x, y: 1.1, z: pl.z }, dirH, w);
        this._netAct({ k: 'heal', tool: 'medkit', ox: pl.x, oy: 1.1 + pl.y, oz: pl.z, dx: dirH.x, dz: dirH.z });
        if (res.ok) {
          const c = res.dm.rd.center();
          vfx.ring({ x: c.x, y: c.y, z: c.z }, { billboard: true, color: 0x86efac, from: 0.3, to: 2.6, dur: 0.45 });
          vfx.flash({ x: c.x, y: c.y, z: c.z }, { star: true, color: 0xbef7d0, from: 0.4, to: 2.8, dur: 0.32 });
          vfx.burst({ x: c.x, y: c.y, z: c.z }, { count: 16, speed: 2.6, c0: [0.7, 1, 0.8], c1: [0.4, 0.9, 0.6], life: 0.8, size: 0.1, sizeEnd: 0.02, gravity: -1, drag: 1.5, pool: 'sparks' });
          au.heal();
        } else if (this.ui) this.ui.toast('🩹 치료할 더미가 근처에 없어요');
        break;
      }
    }
    if (this.ui) this.ui.refreshToolbar();
  }

  // ── 투척/설치물 ─────────────────────────────────────────────
  // ── v16: 투사체 무기 공용 발사 (화살·볼트·자갈·못) ────────────
  //   로컬 +Z가 날아가는 방향 (quaternion = fromUnitVectors(+Z, dir))
  launchBolt(w, muzzle, dir) {
    const kind = w.proj || 'pebble';
    const mesh = new THREE.Group();
    const matW = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.72, metalness: 0.03 });
    const matS = new THREE.MeshStandardMaterial({ color: 0xd4dbe4, roughness: 0.25, metalness: 0.92, envMapIntensity: 1.3 });
    if (kind === 'arrow') {
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.72, 6), matW); sh.rotation.x = Math.PI / 2; mesh.add(sh);
      const hd = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 4), matS); hd.rotation.x = Math.PI / 2; hd.position.z = 0.4; mesh.add(hd);
      const fMat = new THREE.MeshStandardMaterial({ color: 0xb3282e, roughness: 0.8, side: THREE.DoubleSide });
      for (const a of [0.5, 2.0, 3.7, 5.2]) { const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.12), fMat); fl.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.03, -0.3); fl.rotation.set(0, Math.PI / 2, a); mesh.add(fl); }
    } else if (kind === 'bolt') {
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.4, 6), matW); sh.rotation.x = Math.PI / 2; mesh.add(sh);
      const hd = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.12, 4), matS); hd.rotation.x = Math.PI / 2; hd.position.z = 0.25; mesh.add(hd);
      for (const sx of [-1, 1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.055, 0.1), new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.6 })); fin.position.set(sx * 0.025, 0, -0.17); mesh.add(fin); }
    } else if (kind === 'nail') {
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5), matS); sh.rotation.x = Math.PI / 2; mesh.add(sh);
      const hd = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.045, 4), matS); hd.rotation.x = Math.PI / 2; hd.position.z = 0.1; mesh.add(hd);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 6), matS); cap.rotation.x = Math.PI / 2; cap.position.z = -0.08; mesh.add(cap);
    } else {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.85, metalness: 0.1 })); mesh.add(sh);
    }
    mesh.position.copy(muzzle);
    mesh.quaternion.setFromUnitVectors(_zAxis, dir);
    this.scene.add(mesh);
    const life = w.life ?? Math.min(2.5, (w.range || 30) / (w.speed || 40));
    this.projectiles.push({ type: 'bolt', kind, mesh, pos: muzzle.clone(), vel: dir.clone().multiplyScalar(w.speed || 40), life, w, grav: w.gravity ?? 0, pierce: w.pierce ?? 0, hitIds: null, stick: !!w.stick });
  }

  throwShuriken(w, aim) {
    const start = this.muzzleWorld(new THREE.Vector3());
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    const dir = target.sub(start).normalize();
    const geo = new THREE.ConeGeometry(0.075, 0.34, 4);
    const mesh = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xe8eef5, metalness: 0.45, roughness: 0.28 });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(geo.clone(), mat);
      b.geometry.translate(0, 0.12, 0); b.rotation.set(0, 0, -(i * Math.PI) / 2);
      b.position.set(Math.cos((i * Math.PI) / 2) * 0.09, Math.sin((i * Math.PI) / 2) * 0.09, 0);
      mesh.add(b);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10), new THREE.MeshStandardMaterial({ color: 0x394152, metalness: 0.7, roughness: 0.3 }));
    hub.rotation.x = Math.PI / 2; mesh.add(hub);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'shuriken', mesh, pos: start.clone(), vel: dir.multiplyScalar(w.speed), spin: 26, life: w.life || 2.2, w });
  }

  throwBomb(w, aim) {
    const pl = this.sandbox.player;
    const origin = new THREE.Vector3(pl.x + Math.sin(this.playerFacing) * 0.5, pl.y + 1.5, pl.z + Math.cos(this.playerFacing) * 0.5);
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y + 0.1, n.z); }
    const st = this.sandbox.stage;
    target.x = clamp(target.x, -st.halfX + 0.4, st.halfX - 0.4);
    target.z = clamp(target.z, -st.halfZ + 0.4, st.halfZ - 0.4);
    if (target.y < 0.2) target.y = 0.2;
    const T = w.flight;
    const g = st.gravity;
    const vel = target.clone().sub(origin).divideScalar(T);
    vel.y += 0.5 * g * T;
    const mesh = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), new THREE.MeshStandardMaterial({ color: 0x34483a, metalness: 0.45, roughness: 0.4 }));
    ball.castShadow = true; mesh.add(ball);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.07, 10), new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.8, roughness: 0.3 }));
    cap.position.y = 0.14; mesh.add(cap);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.14, 0.04), new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.8, roughness: 0.3 }));
    lever.position.set(0.05, 0.1, 0); lever.rotation.z = -0.3; mesh.add(lever);
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'bomb', mesh, pos: origin.clone(), vel, fuse: T + w.fuse, w, spin: 9, trails: 0, bounces: 0 });
  }

  launchRocket(w, aim, muzzle) {
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    const st = this.sandbox.stage;
    target.x = clamp(target.x, -st.halfX + 0.3, st.halfX - 0.3);
    target.z = clamp(target.z, -st.halfZ + 0.3, st.halfZ - 0.3);
    target.y = clamp(target.y, 0.15, st.height - 0.5);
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
    this.projectiles.push({ type: 'rocket', mesh, pos: muzzle.clone(), vel: dir.multiplyScalar(w.speed), target, w, life: 4.5, trails: 0 });
  }

  placeDynamite(w, aim) {
    const mesh = new THREE.Group();
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.55 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.6 });
    for (const [x, y] of [[-0.045, 0], [0.045, 0], [0, 0.075]]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 10), stickMat); s.position.set(x, y, 0); s.castShadow = true; mesh.add(s);
    }
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.115, 0.1), bandMat); band.position.set(0, 0.04, 0); mesh.add(band);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), new THREE.MeshStandardMaterial({ color: 0xc9a26b })); fuse.position.set(0, 0.22, 0); fuse.rotation.z = 0.3; mesh.add(fuse);
    let dm = null, nodeIdx = -1, ox = 0, oy = 0, oz = 0;
    const p = aim.point.clone();
    if (aim.dummy && aim.dummy.alive) {
      const n = aim.dummy.rd.nodes[aim.nodeIndex];
      dm = aim.dummy; nodeIdx = aim.nodeIndex; ox = p.x - n.x; oy = p.y - n.y; oz = p.z - n.z;
      mesh.position.set(p.x, p.y, p.z);
    } else {
      const st = this.sandbox.stage;
      p.x = clamp(p.x, -st.halfX + 0.3, st.halfX - 0.3); p.z = clamp(p.z, -st.halfZ + 0.3, st.halfZ - 0.3);
      p.y = Math.max(0.16, Math.min(p.y, 0.22));
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y = Math.random() * 3;
    }
    this.scene.add(mesh);
    this.dynamites.push({ mesh, pos: mesh.position.clone(), dm, nodeIdx, ox, oy, oz, fuse: w.fuse, w, exploded: false, sparkT: 0 });
  }

  // ── v8 신규 무기: 유탄 · 플라즈마 · 공중 폭격 · C4 ─────────────────
  launchGrenade(w, aim, muzzle) {
    const st = this.sandbox.stage;
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y + 0.05, n.z); }
    target.x = clamp(target.x, -st.halfX + 0.4, st.halfX - 0.4);
    target.z = clamp(target.z, -st.halfZ + 0.4, st.halfZ - 0.4);
    if (target.y < 0.2) target.y = 0.2;
    const T = w.flight ?? 0.55;
    const g = st.gravity;
    const vel = target.clone().sub(muzzle).divideScalar(T);
    vel.y += 0.5 * g * T;
    const mesh = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 12), new THREE.MeshStandardMaterial({ color: 0x3d4a3a, roughness: 0.45, metalness: 0.5 }));
    shell.scale.set(1, 1.25, 1); shell.castShadow = true; mesh.add(shell);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xe0a52a, roughness: 0.5, metalness: 0.3, emissive: 0x3a2600, emissiveIntensity: 0.6 }));
    mesh.add(band);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.14, 10), new THREE.MeshStandardMaterial({ color: 0xb9c2cc, roughness: 0.3, metalness: 0.85 }));
    tip.position.y = 0.15; mesh.add(tip);
    mesh.position.copy(muzzle);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'grenade', mesh, pos: muzzle.clone(), vel, fuse: w.fuse ?? 0.95, w, spin: 12, bounces: w.bounces ?? 2, armed: false });
  }

  launchPlasma(w, aim, muzzle) {
    const st = this.sandbox.stage;
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y, n.z); }
    target.x = clamp(target.x, -st.halfX + 0.3, st.halfX - 0.3);
    target.z = clamp(target.z, -st.halfZ + 0.3, st.halfZ - 0.3);
    target.y = clamp(target.y, 0.15, st.height - 0.5);
    const dir = target.clone().sub(muzzle).normalize();
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), new THREE.MeshBasicMaterial({ color: 0xdffbff, toneMapped: false }));
    mesh.add(core);
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), new THREE.MeshBasicMaterial({ color: 0x62e6ff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    mesh.add(halo);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.035, 8, 20), new THREE.MeshBasicMaterial({ color: 0x8ff2ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; mesh.add(ring);
    mesh.userData.halo = halo; mesh.userData.ring = ring;
    mesh.position.copy(muzzle);
    this.scene.add(mesh);
    this.projectiles.push({ type: 'plasma', mesh, pos: muzzle.clone(), vel: dir.multiplyScalar(w.speed ?? 38), target, w, life: w.life ?? 3.0, trails: 0 });
  }

  throwC4(w, aim) {
    const pl = this.sandbox.player;
    const st = this.sandbox.stage;
    const max = w.max ?? 8;
    if (this.c4s.length >= max) { // 오래된 것부터 회수해 새로 놓는다
      const old = this.c4s.shift(); this.removeObj(old.mesh);
      if (this.ui) this.ui.toast(`📟 C4는 최대 ${max}개까지 설치할 수 있어요`);
    }
    const origin = new THREE.Vector3(pl.x + Math.sin(this.playerFacing) * 0.45, pl.y + 1.45, pl.z + Math.cos(this.playerFacing) * 0.45);
    const target = aim.point.clone();
    if (aim.dummy) { const n = aim.dummy.rd.nodes[aim.nodeIndex]; target.set(n.x, n.y + 0.05, n.z); }
    target.x = clamp(target.x, -st.halfX + 0.4, st.halfX - 0.4);
    target.z = clamp(target.z, -st.halfZ + 0.4, st.halfZ - 0.4);
    target.y = Math.max(0.12, Math.min(target.y, st.height - 0.4));
    const T = clamp(Math.hypot(target.x - origin.x, target.z - origin.z) / 14, 0.28, 0.7);
    const vel = target.clone().sub(origin).divideScalar(T); vel.y += 0.5 * st.gravity * T;
    const mesh = new THREE.Group();
    const brick = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.2), new THREE.MeshStandardMaterial({ color: 0xd9c79a, roughness: 0.78, metalness: 0.05 })); brick.castShadow = true; mesh.add(brick);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 0.225), new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.6 })); tape.position.y = 0.0; mesh.add(tape);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.09), new THREE.MeshStandardMaterial({ color: 0x2f333b, roughness: 0.5, metalness: 0.4 })); pad.position.set(0.05, 0.07, 0); mesh.add(pad);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false })); led.position.set(0.05, 0.105, 0.02); mesh.add(led);
    mesh.userData.led = led;
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.c4s.push({ mesh, pos: origin.clone(), vel, resting: false, led, t: 0, w });
  }

  detonateC4() {
    if (!this.c4s.length) return;
    const list = this.c4s.splice(0, this.c4s.length);
    const w = WEAPON_BY_ID.c4;
    this.playerFacing = this.camFaceYaw();
    this.playerAnim = { type: 'cast', t: 0, dur: 0.28 };
    this.handTool.trigger('cast'); this.viewModel.trigger('cast');
    this.audio.c4Detonate();
    // 여러 개를 한꺼번에 기폭 — 살짝 시간차를 두어 연쇄 폭발하는 박진감
    list.forEach((c, i) => {
      this.pendingStrikes.push({
        t: 0.02 + i * 0.055, fn: () => {
          const p = c.mesh.position.clone();
          this.removeObj(c.mesh);
          this.explodeAt(p, w, 'c4');
        },
      });
    });
    this._netAct({ k: 'blast', tool: 'c4', x: this.sandbox.player.x, y: 0.5, z: this.sandbox.player.z });
    if (this.ui) this.ui.toast(`💥 C4 ${list.length}개 일괄 기폭!`);
  }

  callAirstrike(w, aim) {
    const st = this.sandbox.stage;
    const target = aim.point.clone();
    target.x = clamp(target.x, -st.halfX + 1.5, st.halfX - 1.5);
    target.z = clamp(target.z, -st.halfZ + 1.5, st.halfZ - 1.5);
    target.y = 0.06;
    // 붉은 신호탄 (연기 기둥 + 붉은 빛)
    const mesh = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 8), new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.5, metalness: 0.5 })); stick.position.y = 0.17; mesh.add(stick);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.9, toneMapped: false })); glow.position.y = 0.35; mesh.add(glow);
    mesh.position.copy(target);
    this.scene.add(mesh);
    this.flares.push({ mesh, t: 0, dur: (w.delay ?? 0.9) + (w.strikes ?? 5) * (w.interval ?? 0.22) + 0.5, glow });
    this.vfx.ring({ x: target.x, y: 0.06, z: target.z }, { floor: true, color: 0xff5a3a, from: 0.4, to: w.spreadR * 2.2 + 1.5, dur: 0.7, ease: 1.5 });
    this.vfx.flash({ x: target.x, y: 0.8, z: target.z }, { color: 0xff6a4a, from: 0.4, to: 2.6, dur: 0.5 });
    this.audio.airstrikeWhistle();
    const n = w.strikes ?? 5;
    const delay = w.delay ?? 0.9, interval = w.interval ?? 0.22, R = w.spreadR ?? 2.2;
    for (let i = 0; i < n; i++) {
      const off = i === 0 ? { x: 0, z: 0 } : { x: (Math.random() - 0.5) * 2 * R, z: (Math.random() - 0.5) * 2 * R };
      const px = clamp(target.x + off.x, -st.halfX + 1.5, st.halfX - 1.5), pz = clamp(target.z + off.z, -st.halfZ + 1.5, st.halfZ - 1.5);
      this.pendingStrikes.push({
        t: delay + i * interval, fn: () => {
          const p = { x: px, y: 0.2, z: pz };
          this.explodeAt(p, w, 'airstrike');
          this.vfx.ring({ x: p.x, y: 0.06, z: p.z }, { floor: true, color: 0xffd9a0, from: 0.3, to: 4.5, dur: 0.5, ease: 2.2 });
          this.vfx.debrisBurst(p, { count: 8, speed: 9, colors: [0x5a4a3a, 0x3a3028, 0x8a7a66], size: 0.16, life: 2.4, up: 6, spread: 1.0, gravity: st.gravity, bounce: 0.4 });
          this.vfx.smoke.spawn({ x: p.x, y: 0.5, z: p.z, vx: 0, vy: 1.4, vz: 0, life: 1.8, s0: 1.2, s1: 3.6, c0: [0.32, 0.3, 0.28], c1: [0.6, 0.58, 0.56], gravity: -0.6, drag: 0.8, alpha: 0.42, pool: 'smoke' });
        },
      });
    }
  }

  callMeteor(w, aim) {
    const st = this.sandbox.stage;
    const target = aim.point.clone();
    target.y = 0.05;
    target.x = clamp(target.x, -st.halfX + 0.6, st.halfX - 0.6);
    target.z = clamp(target.z, -st.halfZ + 0.6, st.halfZ - 0.6);
    const pl = this.sandbox.player;
    let dx = target.x - pl.x, dz = target.z - pl.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const startY = Math.min(st.height - 1.2, 16);
    const start = new THREE.Vector3(target.x + dx * 2.6, startY, target.z + dz * 2.6);
    const T = w.fall ?? 0.72;
    const vel = target.clone().sub(start).divideScalar(T);
    this.spawnMeteorMesh(start, vel, target, w, T + 0.6, false);
    this.vfx.flash({ x: target.x, y: 1.2, z: target.z }, { color: 0xff9a4a, from: 0.4, to: 3.2, dur: 0.6 });
    this.vfx.ring({ x: target.x, y: 0.05, z: target.z }, { floor: true, color: 0xff8a3a, from: 2.4, to: 0.3, dur: 0.75, ease: 1.6 });
  }

  spawnMeteorMesh(start, vel, target, w, life, rain) {
    const mesh = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.82, 1), new THREE.MeshStandardMaterial({ color: 0x3a2c26, roughness: 0.85, metalness: 0.1, emissive: 0xff5a10, emissiveIntensity: 1.0 }));
    rock.castShadow = true; mesh.add(rock);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.0, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.add(glow);
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.meteors.push({ mesh, pos: start.clone(), vel, target: target.clone(), w, life, rock, rain: !!rain });
  }

  // ── 폭발 ─────────────────────────────────────────────────────
  explodeAt(pos, w, source, remote = false) {
    const st = this.sandbox.stage;
    const p = { x: clamp(pos.x, -st.halfX + 0.3, st.halfX - 0.3), y: Math.max(0.15, pos.y), z: clamp(pos.z, -st.halfZ + 0.3, st.halfZ - 0.3) };
    this.sandbox.explode({ x: p.x, y: p.y, z: p.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source });
    const size = w.expSize ?? 1.0;
    this.vfx.explosion(p, { size });
    this.audio.explosion(size);
    if (remote) {
      const dpx = Math.hypot(p.x - this.sandbox.player.x, p.z - this.sandbox.player.z);
      this.addShake(clamp(1 - dpx / 34, 0, 1) * (w.shake ?? 0.8) * 0.7);
      return;
    }
    this._netAct({ k: 'blast', tool: w.id, x: p.x, y: p.y, z: p.z });
    this.addShake(w.shake ?? 0.8);
    this.fovKick = Math.max(this.fovKick, w.fov ?? 2.6);
    this.hitstop = Math.max(this.hitstop, w.hitstop ?? 0.06);
    if (w.id === 'meteor') this.ui?.flashOverlay('255,225,170', 0.42);
    else if (w.id === 'blackhole') this.ui?.flashOverlay('200,160,255', 0.3);
    else this.ui?.flashOverlay('255,210,150', 0.24 * size);
    // 연쇄: 주변 다이너마이트 점화
    for (const d of this.dynamites) {
      if (d.exploded) continue;
      const dist = Math.hypot(d.mesh.position.x - p.x, d.mesh.position.y - p.y, d.mesh.position.z - p.z);
      if (dist < w.radius * 0.95 && d.fuse > 0.13) d.fuse = 0.12 + Math.random() * 0.09;
    }
  }

  // ── 투사체/설치물/운석 업데이트 ──────────────────────────────
  updateProjectiles(dt) {
    const st = this.sandbox.stage;
    const dummies = this.sandbox.allHumans();
    // 투사체
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const w = pr.w;
      let remove = false;
      if (pr.type === 'shuriken') {
        pr.life -= dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        pr.mesh.rotation.z += pr.spin * dt * 3;
        pr.mesh.rotation.y += pr.spin * dt;
        let hit = null;
        for (let s = 1; s <= 2 && !hit; s++) {
          const frac = s / 2;
          const sx = pr.pos.x - pr.vel.x * dt * (1 - frac), sy = pr.pos.y - pr.vel.y * dt * (1 - frac), sz = pr.pos.z - pr.vel.z * dt * (1 - frac);
          for (const dm of dummies) {
            if (!dm.alive && dm.corpseT > 2.5) continue;
            const rd = dm.rd;
            for (let ni = 0; ni < rd.nodes.length; ni++) {
              const n = rd.nodes[ni];
              if (Math.hypot(sx - n.x, sy - n.y, sz - n.z) < n.r + 0.16) { hit = { dm, ni, pt: { x: sx, y: sy, z: sz } }; break; }
            }
            if (hit) break;
          }
        }
        if (hit) {
          if (hit.dm.alive) {
            const dir = pr.vel.clone().normalize();
            this.sandbox.applyHit(hit.dm, { point: hit.pt, dir: { x: dir.x, y: dir.y + 0.1, z: dir.z }, damage: w.damage, impulse: w.impulse, radius: w.radius, source: 'shuriken', fromX: pr.pos.x - dir.x * 2, fromZ: pr.pos.z - dir.z * 2 });
          }
          this.audio.shurikenHit();
          this.vfx.impact(hit.pt, pr.vel.clone().normalize(), { power: 0.75, debris: false, palette: [0.9, 0.95, 1] });
          const n = hit.dm.rd.nodes[hit.ni];
          const stuckMesh = pr.mesh;
          stuckMesh.position.copy(hit.pt);
          this.stuck.push({ mesh: stuckMesh, dm: hit.dm, nodeIdx: hit.ni, ox: hit.pt.x - n.x, oy: hit.pt.y - n.y, oz: hit.pt.z - n.z });
          if (this.stuck.length > 14) { const old = this.stuck.shift(); this.removeObj(old.mesh); }
          this.removeFromProjectiles(i, false);
          continue;
        }
        // 파괴 오브젝트/표면 충돌
        if (pr.pos.y < 0.06 || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height) {
          this.vfx.impact({ x: clamp(pr.pos.x, -st.halfX, st.halfX), y: Math.max(0.03, pr.pos.y), z: clamp(pr.pos.z, -st.halfZ, st.halfZ) }, { x: 0, y: 1, z: 0 }, { power: 0.6, debris: false, palette: [0.9, 0.95, 1] });
          this.audio.thud(5);
          remove = true;
        }
        if (pr.life <= 0) remove = true;
        if (Math.random() < dt * 50) this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: (Math.random() - 0.5), vy: (Math.random() - 0.5), vz: (Math.random() - 0.5), life: 0.2, s0: 0.08, s1: 0.01, c0: [0.85, 0.92, 1], c1: [0.5, 0.65, 0.9], gravity: 0, drag: 2, pool: 'sparks' });
      } else if (pr.type === 'bolt') {
        // v16: 화살·볼트·자갈·못 — 중력 낙하 + 서브스텝 충돌 + 볼트 관통 + 화살/볼트는 더미에 꽂힘
        pr.life -= dt;
        const px0 = pr.pos.x, py0 = pr.pos.y, pz0 = pr.pos.z;
        pr.vel.y -= (pr.grav || 0) * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        _dirTmp.copy(pr.vel).normalize(); pr.mesh.quaternion.setFromUnitVectors(_zAxis, _dirTmp);
        const nSub = Math.min(10, Math.max(3, Math.ceil(Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z) * dt / 0.22)));
        let hit = null;
        for (let s = 1; s <= nSub && !hit; s++) {
          const frac = s / nSub;
          const sx = px0 + (pr.pos.x - px0) * frac, sy = py0 + (pr.pos.y - py0) * frac, sz = pz0 + (pr.pos.z - pz0) * frac;
          for (const dm of dummies) {
            if (!dm.alive && dm.corpseT > 2.5) continue;
            if (pr.hitIds && pr.hitIds.has(dm.id)) continue;
            const rd = dm.rd;
            for (let ni = 0; ni < rd.nodes.length; ni++) {
              const n = rd.nodes[ni];
              if (Math.hypot(sx - n.x, sy - n.y, sz - n.z) < n.r + 0.24) { hit = { dm, ni, pt: { x: sx, y: sy, z: sz } }; break; }
            }
            if (hit) break;
          }
        }
        if (hit) {
          const dir = pr.vel.clone().normalize();
          const dm = hit.dm;
          if (dm.alive) {
            this.sandbox.applyHit(dm, { point: hit.pt, dir: { x: dir.x, y: dir.y + 0.05, z: dir.z }, damage: w.damage, impulse: w.impulse, up: w.up || 0, radius: w.radius, source: w.id, fromX: px0 - dir.x * 2, fromZ: pz0 - dir.z * 2 });
            this.audio.bulletHit({ power: pr.kind === 'bolt' ? 0.62 : pr.kind === 'arrow' ? 0.5 : 0.32, part: dm.rd.nodes[hit.ni].group });
            this.vfx.impact(hit.pt, dir, { power: 0.65, debris: false, palette: [0.95, 0.92, 0.85] });
          }
          if (!pr.hitIds) pr.hitIds = new Set();
          pr.hitIds.add(dm.id);
          if (pr.pierce > 0) { pr.pierce -= 1; }
          else if (pr.stick && dm.rd.nodes[hit.ni]) {
            const n = dm.rd.nodes[hit.ni];
            pr.mesh.position.copy(hit.pt);
            this.stuck.push({ mesh: pr.mesh, dm, nodeIdx: hit.ni, ox: hit.pt.x - n.x, oy: hit.pt.y - n.y, oz: hit.pt.z - n.z });
            if (this.stuck.length > 14) { const old = this.stuck.shift(); this.removeObj(old.mesh); }
            this.removeFromProjectiles(i, false);
            continue;
          } else remove = true;
        }
        if (!remove) {
          const blocked = this._pointBlocked(pr.pos.x, pr.pos.y, pr.pos.z);
          if (pr.pos.y < 0.05 || blocked || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height) {
            this.vfx.impact({ x: clamp(pr.pos.x, -st.halfX, st.halfX), y: Math.max(0.03, pr.pos.y), z: clamp(pr.pos.z, -st.halfZ, st.halfZ) }, { x: 0, y: 1, z: 0 }, { power: 0.4, debris: false, palette: [0.9, 0.88, 0.8] });
            this.audio.thud(4);
            remove = true;
          }
          if (pr.life <= 0) remove = true;
        }
      } else if (pr.type === 'bomb') {
        pr.fuse -= dt;
        pr.vel.y -= st.gravity * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        if (pr.pos.y < 0.13) {
          pr.pos.y = 0.13;
          if (pr.vel.y < -1) { pr.vel.y = -pr.vel.y * 0.42; this.audio.thud(5 + Math.abs(pr.vel.y)); }
          else pr.vel.y = 0;
          pr.vel.x *= 0.72; pr.vel.z *= 0.72;
          if (pr.bounces++ === 0) this.vfx.burst(pr.pos, { count: 4, speed: 1.4, c0: [0.8, 0.8, 0.82], c1: [0.55, 0.55, 0.58], life: 0.5, size: 0.25, sizeEnd: 0.7, gravity: -0.4, drag: 2.2, alpha: 0.3, pool: 'smoke' });
        }
        if (Math.abs(pr.pos.x) > st.halfX - 0.14) { pr.pos.x = Math.sign(pr.pos.x) * (st.halfX - 0.14); pr.vel.x *= -0.45; }
        if (Math.abs(pr.pos.z) > st.halfZ - 0.14) { pr.pos.z = Math.sign(pr.pos.z) * (st.halfZ - 0.14); pr.vel.z *= -0.45; }
        if (pr.pos.y > st.height - 0.14) { pr.pos.y = st.height - 0.14; pr.vel.y = -Math.abs(pr.vel.y) * 0.4; }
        // 더미에 맞으면 튕김
        outer: for (const dm of dummies) {
          const rd = dm.rd;
          for (let ni = 0; ni < rd.nodes.length; ni++) {
            const n = rd.nodes[ni];
            const dx = pr.pos.x - n.x, dy = pr.pos.y - n.y, dz = pr.pos.z - n.z;
            const dd = Math.hypot(dx, dy, dz);
            if (dd < n.r + 0.15) {
              const push = 0.06;
              pr.pos.x += (dx / (dd || 1)) * push; pr.pos.y += (dy / (dd || 1)) * push; pr.pos.z += (dz / (dd || 1)) * push;
              pr.vel.x *= -0.35; pr.vel.z *= -0.35;
              break outer;
            }
          }
        }
        pr.mesh.position.copy(pr.pos);
        pr.mesh.rotation.x += pr.spin * dt; pr.mesh.rotation.z += pr.spin * 0.7 * dt;
        pr.trails -= dt;
        if (pr.trails <= 0) { pr.trails = 0.045; this.vfx.smoke.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: 0, vy: 0.4, vz: 0, life: 0.45, s0: 0.12, s1: 0.4, c0: [0.85, 0.85, 0.88], c1: [0.6, 0.6, 0.64], gravity: -0.3, drag: 1, alpha: 0.26, pool: 'smoke' }); }
        if (pr.fuse < 0.9 && Math.random() < dt * 40) this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y + 0.14, z: pr.pos.z, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.3, s0: 0.07, s1: 0.01, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1], gravity: 8, drag: 1, pool: 'sparks' });
        if (pr.fuse <= 0) { this.explodeAt(pr.pos, w, 'bomb'); remove = true; }
      } else if (pr.type === 'rocket') {
        pr.life -= dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        const dir = pr.vel.clone().normalize();
        pr.mesh.lookAt(pr.pos.x + dir.x, pr.pos.y + dir.y, pr.pos.z + dir.z);
        pr.trails -= dt;
        if (pr.trails <= 0) {
          pr.trails = 0.016;
          const tail = { x: pr.pos.x - dir.x * 0.34, y: pr.pos.y - dir.y * 0.34, z: pr.pos.z - dir.z * 0.34 };
          this.vfx.sparks.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: -dir.x * 3 + (Math.random() - 0.5) * 1.5, vy: -dir.y * 3 + (Math.random() - 0.5) * 1.5, vz: -dir.z * 3 + (Math.random() - 0.5) * 1.5, life: 0.22, s0: 0.16, s1: 0.03, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1], gravity: -1, drag: 2, pool: 'soft' });
          this.vfx.smoke.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: (Math.random() - 0.5) * 0.6, vy: 0.4 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.6, life: 0.9 + Math.random() * 0.6, s0: 0.2, s1: 1.05, c0: [0.88, 0.88, 0.9], c1: [0.62, 0.62, 0.66], gravity: -0.6, drag: 1.4, alpha: 0.4, pool: 'smoke' });
          this.vfx.soft.spawn({ x: tail.x, y: tail.y, z: tail.z, vx: 0, vy: 0, vz: 0, life: 0.09, s0: 0.5, s1: 0.2, c0: [1, 0.75, 0.4], c1: [1, 0.4, 0.1], gravity: 0, drag: 0, alpha: 0.8, pool: 'soft' });
        }
        let hit = false;
        for (const dm of dummies) {
          const rd = dm.rd;
          for (let ni = 0; ni < rd.nodes.length; ni++) {
            const n = rd.nodes[ni];
            if (Math.hypot(pr.pos.x - n.x, pr.pos.y - n.y, pr.pos.z - n.z) < n.r + 0.3) { hit = true; break; }
          }
          if (hit) break;
        }
        const passed = (pr.pos.x - pr.target.x) * dir.x + (pr.pos.y - pr.target.y) * dir.y + (pr.pos.z - pr.target.z) * dir.z;
        if (hit || passed > 0.05 || pr.pos.y < 0.12 || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height || pr.life <= 0) {
          this.explodeAt(pr.pos, w, 'rocket');
          remove = true;
        }
      } else if (pr.type === 'grenade') {
        // 유탄: 포물선 낙하 → 바닥·더미에 튕김 → 신관이 닳으면 폭발
        pr.fuse -= dt;
        pr.vel.y -= st.gravity * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        if (pr.pos.y < 0.12) {
          pr.pos.y = 0.12;
          if (pr.vel.y < -1.4) { pr.vel.y = -pr.vel.y * 0.42; this.audio.grenadeBounce(); pr.bounces--; }
          else pr.vel.y = 0;
          pr.vel.x *= 0.68; pr.vel.z *= 0.68;
          if (pr.bounces < 0 && pr.fuse > 0.12) pr.fuse = 0.1;
        }
        if (Math.abs(pr.pos.x) > st.halfX - 0.14) { pr.pos.x = Math.sign(pr.pos.x) * (st.halfX - 0.14); pr.vel.x *= -0.45; }
        if (Math.abs(pr.pos.z) > st.halfZ - 0.14) { pr.pos.z = Math.sign(pr.pos.z) * (st.halfZ - 0.14); pr.vel.z *= -0.45; }
        if (pr.pos.y > st.height - 0.14) { pr.pos.y = st.height - 0.14; pr.vel.y = -Math.abs(pr.vel.y) * 0.4; }
        outerG: for (const dm of dummies) {
          const rd = dm.rd;
          for (let ni = 0; ni < rd.nodes.length; ni++) {
            const n = rd.nodes[ni];
            const dx = pr.pos.x - n.x, dy = pr.pos.y - n.y, dz = pr.pos.z - n.z;
            const dd = Math.hypot(dx, dy, dz);
            if (dd < n.r + 0.16) {
              const push = 0.07;
              pr.pos.x += (dx / (dd || 1)) * push; pr.pos.y += (dy / (dd || 1)) * push; pr.pos.z += (dz / (dd || 1)) * push;
              pr.vel.x *= -0.32; pr.vel.z *= -0.32; pr.vel.y = Math.abs(pr.vel.y) * 0.25 + 0.6;
              if (pr.fuse > 0.16) { pr.fuse = Math.min(pr.fuse, 0.14); this.audio.grenadeBounce(); }
              break outerG;
            }
          }
        }
        pr.mesh.position.copy(pr.pos);
        pr.mesh.rotation.x += pr.spin * dt; pr.mesh.rotation.z += pr.spin * 0.7 * dt;
        pr.trails = (pr.trails || 0) - dt;
        if (pr.trails <= 0) { pr.trails = 0.05; this.vfx.smoke.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: 0, vy: 0.4, vz: 0, life: 0.4, s0: 0.1, s1: 0.36, c0: [0.85, 0.85, 0.88], c1: [0.62, 0.62, 0.66], gravity: -0.3, drag: 1, alpha: 0.24, pool: 'smoke' }); }
        if (pr.fuse < 0.4 && Math.random() < dt * 45) this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y + 0.1, z: pr.pos.z, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.28, s0: 0.07, s1: 0.01, c0: [1, 0.9, 0.6], c1: [1, 0.4, 0.1], gravity: 8, drag: 1, pool: 'sparks' });
        if (pr.fuse <= 0) { this.explodeAt(pr.pos, w, 'grenade'); remove = true; }
      } else if (pr.type === 'plasma') {
        // 플라즈마 구체: 직선 비행 → 더미·바닥·장애물에 닿으면 광역 충격파 폭발
        pr.life -= dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        const halo = pr.mesh.userData.halo, ring = pr.mesh.userData.ring;
        if (halo) halo.scale.setScalar(1 + Math.sin(this.time * 40) * 0.12);
        if (ring) ring.rotation.z += dt * 9;
        pr.trails -= dt;
        if (pr.trails <= 0) {
          pr.trails = 0.018;
          this.vfx.soft.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6, vz: (Math.random() - 0.5) * 0.6, life: 0.28, s0: 0.5, s1: 0.12, c0: [0.75, 0.97, 1], c1: [0.25, 0.6, 1], gravity: 0, drag: 1.5, alpha: 0.85, pool: 'soft' });
          this.vfx.sparks.spawn({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, vz: (Math.random() - 0.5) * 1.5, life: 0.3, s0: 0.07, s1: 0.01, c0: [0.8, 0.98, 1], c1: [0.3, 0.65, 1], gravity: 0, drag: 2, pool: 'sparks' });
        }
        let hit = false;
        for (const dm of dummies) {
          const rd = dm.rd;
          for (let ni = 0; ni < rd.nodes.length; ni++) {
            const n = rd.nodes[ni];
            if (Math.hypot(pr.pos.x - n.x, pr.pos.y - n.y, pr.pos.z - n.z) < n.r + 0.34) { hit = true; break; }
          }
          if (hit) break;
        }
        const dir = pr.vel.clone().normalize();
        const passed = (pr.pos.x - pr.target.x) * dir.x + (pr.pos.y - pr.target.y) * dir.y + (pr.pos.z - pr.target.z) * dir.z;
        const blocked = this._pointBlocked(pr.pos.x, pr.pos.y, pr.pos.z);
        if (hit || passed > 0.35 || blocked || pr.pos.y < 0.12 || Math.abs(pr.pos.x) > st.halfX || Math.abs(pr.pos.z) > st.halfZ || pr.pos.y > st.height || pr.life <= 0) {
          this.explodeAt(pr.pos, w, 'plasma');
          this.vfx.ring({ x: pr.pos.x, y: Math.max(0.1, pr.pos.y), z: pr.pos.z }, { billboard: true, color: 0x8ff2ff, from: 0.5, to: 5.2, dur: 0.5 });
          this.vfx.lightFlash(pr.pos, { color: 0x62e6ff, intensity: 48, dur: 0.3, distance: 18 });
          remove = true;
        }
      }
      if (remove) this.removeFromProjectiles(i, true);
    }

    // 다이너마이트
    for (let i = this.dynamites.length - 1; i >= 0; i--) {
      const d = this.dynamites[i];
      if (d.nodeIdx >= 0 && d.dm && d.dm.rd && d.dm.alive) {
        const n = d.dm.rd.nodes[d.nodeIdx];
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

    // C4 원격폭탄 (투척 → 바닥에 안착 → 재클릭 시 일괄 기폭)
    for (let i = 0; i < this.c4s.length; i++) {
      const c = this.c4s[i]; c.t += dt;
      if (!c.resting) {
        c.vel.y -= st.gravity * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (c.pos.y < 0.06) {
          c.pos.y = 0.06;
          if (c.vel.y < -1.6) { c.vel.y = -c.vel.y * 0.32; this.audio.grenadeBounce(); } else c.vel.y = 0;
          c.vel.x *= 0.55; c.vel.z *= 0.55;
          if (Math.hypot(c.vel.x, c.vel.y, c.vel.z) < 0.7) { c.resting = true; c.vel.set(0, 0, 0); c.mesh.rotation.set(0, this.playerFacing, 0); }
        }
        if (Math.abs(c.pos.x) > st.halfX - 0.2) { c.pos.x = Math.sign(c.pos.x) * (st.halfX - 0.2); c.vel.x *= -0.4; }
        if (Math.abs(c.pos.z) > st.halfZ - 0.2) { c.pos.z = Math.sign(c.pos.z) * (st.halfZ - 0.2); c.vel.z *= -0.4; }
        c.mesh.position.copy(c.pos);
        c.mesh.rotation.x += dt * 7; c.mesh.rotation.z += dt * 5;
      }
      if (c.led) c.led.visible = ((c.t * 3.2) % 1) < 0.6;
      if (Math.random() < dt * 2.2) this.vfx.sparks.spawn({ x: c.pos.x, y: c.pos.y + 0.1, z: c.pos.z, vx: 0, vy: 0.5, vz: 0, life: 0.2, s0: 0.08, s1: 0.01, c0: [1, 0.35, 0.25], c1: [0.6, 0.1, 0.05], gravity: 0, drag: 0, pool: 'sparks' });
    }
    // 공중 폭격 신호탄 연기
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]; f.t += dt;
      if (f.glow) { f.glow.scale.setScalar(1 + Math.sin(this.time * 22) * 0.25); f.glow.material.opacity = 0.7 + Math.sin(this.time * 22) * 0.2; }
      if (Math.random() < dt * 28) this.vfx.smoke.spawn({ x: f.mesh.position.x + (Math.random() - 0.5) * 0.2, y: f.mesh.position.y + 0.4, z: f.mesh.position.z + (Math.random() - 0.5) * 0.2, vx: (Math.random() - 0.5) * 0.8, vy: 1.2 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 0.8, life: 1.6 + Math.random() * 0.8, s0: 0.28, s1: 1.8, c0: [0.95, 0.32, 0.22], c1: [0.5, 0.16, 0.12], gravity: -0.5, drag: 0.9, alpha: 0.5, pool: 'smoke' });
      if (f.t >= f.dur) { this.removeObj(f.mesh); this.flares.splice(i, 1); }
    }

    // 운석 (무기 + 운석 비)
    if (this.meteors.length && !this.vfx._holdOwner) {
      this.vfx._holdOwner = this.meteors;
      this.vfx.setHoldLight(this.meteors[0].pos, 0xff8a3a, 42, 16);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      if (this.vfx._holdOwner === this.meteors) this.vfx.setHoldLight(m.pos, 0xff8a3a, 44, 16);
      m.life -= dt;
      m.pos.addScaledVector(m.vel, dt);
      m.mesh.position.copy(m.pos);
      m.rock.rotation.x += dt * 5; m.rock.rotation.y += dt * 3.4;
      const dir = m.vel.clone().normalize();
      for (let k = 0; k < 3; k++) {
        const t = Math.random();
        const px = m.pos.x - dir.x * t * 1.5 + (Math.random() - 0.5) * 0.5, py = m.pos.y - dir.y * t * 1.5 + (Math.random() - 0.5) * 0.5, pz = m.pos.z - dir.z * t * 1.5 + (Math.random() - 0.5) * 0.5;
        this.vfx.soft.spawn({ x: px, y: py, z: pz, vx: -dir.x * 4 + (Math.random() - 0.5) * 2, vy: -dir.y * 4 + (Math.random() - 0.5) * 2, vz: -dir.z * 4 + (Math.random() - 0.5) * 2, life: 0.3 + Math.random() * 0.3, s0: 0.55, s1: 0.15, c0: [1, 0.9, 0.6], c1: [0.8, 0.2, 0.04], gravity: -2, drag: 1.6, alpha: 0.9, pool: 'soft' });
      }
      if (Math.random() < 0.6) this.vfx.smoke.spawn({ x: m.pos.x + (Math.random() - 0.5) * 0.6, y: m.pos.y + (Math.random() - 0.5) * 0.6, z: m.pos.z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * 1.2, vy: 0.5, vz: (Math.random() - 0.5) * 1.2, life: 1.0 + Math.random() * 0.5, s0: 0.5, s1: 2.0, c0: [0.16, 0.14, 0.13], c1: [0.42, 0.4, 0.4], gravity: -0.8, drag: 1.2, alpha: 0.5, pool: 'smoke' });
      if (Math.random() < dt * 80) this.vfx.sparks.spawn({ x: m.pos.x + (Math.random() - 0.5) * 0.7, y: m.pos.y + (Math.random() - 0.5) * 0.7, z: m.pos.z + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.3) * 4, vz: (Math.random() - 0.5) * 4, life: 0.7, s0: 0.11, s1: 0.02, c0: [1, 0.92, 0.6], c1: [1, 0.35, 0.06], gravity: 10, drag: 0.8, bounce: 0.4, floorR: 0.03, pool: 'sparks' });
      if (m.pos.y <= 0.35 || m.life <= 0) {
        const p = { x: m.pos.x, y: 0.2, z: m.pos.z };
        const rain = m.rain;
        this.removeObj(m.mesh);
        this.meteors.splice(i, 1);
        if (!this.meteors.length && this.vfx._holdOwner === this.meteors) { this.vfx._holdOwner = null; this.vfx.clearHoldLight(this.meteors); }
        if (!rain) {
          this.explodeAt(p, m.w, 'meteor');
          this.vfx.ring({ x: p.x, y: 0.05, z: p.z }, { floor: true, color: 0xffe2a8, from: 0.5, to: 6.5, dur: 0.75, ease: 2.2 });
          this.vfx.ring({ x: p.x, y: 0.06, z: p.z }, { floor: true, color: 0xffffff, from: 0.3, to: 4.4, dur: 0.5, ease: 2.4 });
          this.vfx.debrisBurst(p, { count: 16, speed: 11, colors: [0x3a2c26, 0x5a4034, 0x2a2420], size: 0.22, life: 3.2, up: 7, spread: 1.1, gravity: st.gravity, bounce: 0.4 });
          this.slowmo = Math.max(this.slowmo, 0.35);
        }
      }
    }
  }

  removeFromProjectiles(i, disposeMesh) {
    const pr = this.projectiles[i];
    if (disposeMesh) this.removeObj(pr.mesh);
    this.projectiles.splice(i, 1);
  }

  // ── 샌드박스 이벤트 → 연출 ───────────────────────────────────
  handleEvents(evs) {
    const ui = this.ui, vfx = this.vfx, au = this.audio, st = this.sandbox.stage;
    const pl = this.sandbox.player;
    for (const ev of evs) {
      switch (ev.type) {
        case 'spawn': {
          const view = new DummyView(this.scene, ev.skinId);
          this.dummyViews.set(ev.id, view);
          if (ev.medieval) {
            // v16: 중세시대 마을 더미 — 갑옷 변형(armorIdx) 즉시 부착 (검·말 뷰는 updateKnightViews 가 관리)
            const dm = this.sandbox.dummies.find((d) => d.id === ev.id);
            setDummyArmor(view, dm ? dm.armorIdx : (ev.armor ?? 0));
          }
          if (ev.drop) {
            vfx.ring({ x: ev.x, y: 0.05, z: ev.z }, { floor: true, color: 0x9be8ff, from: 0.2, to: 2.6, dur: 0.55 });
            vfx.burst({ x: ev.x, y: 0.6, z: ev.z }, { count: 14, speed: 2.8, c0: [1, 0.95, 0.7], c1: [0.5, 0.8, 1], life: 0.8, size: 0.09, sizeEnd: 0.02, gravity: 2.5, drag: 1.8, pool: 'sparks', jitter: 0.5 });
            au.respawnDrop();
          }
          this.dirty = true;
          break;
        }
        case 'remove': {
          const view = this.dummyViews.get(ev.id);
          if (view) { view.dispose(); this.dummyViews.delete(ev.id); }
          { const sw = this.knightSwords.get(ev.id); if (sw) { sw.dispose(); this.knightSwords.delete(ev.id); } const hs = this.knightHorses.get(ev.id); if (hs) { hs.dispose(); this.knightHorses.delete(ev.id); } }
          for (let i = this.stuck.length - 1; i >= 0; i--) {
            if (this.stuck[i].dm && this.stuck[i].dm.id === ev.id) { this.removeObj(this.stuck[i].mesh); this.stuck.splice(i, 1); }
          }
          if (this.grab && this.grab.dm && this.grab.dm.id === ev.id) this.endGrab(false);
          break;
        }
        case 'hit': {
          const fx = SKIN_FX[ev.skinId] || SKIN_FX.crash;
          const src = ev.source;
          const power = src === 'hammer' ? 1.45 : src === 'bat' ? 1.25 : src === 'gun' ? 1.1 : src === 'ar' ? 0.85 : src === 'railgun' ? 1.7 : src === 'shuriken' ? 0.8 : src === 'katana' ? 1.15 : src === 'collision' ? 0.65 : src === 'shatter' ? 1.5 : src === 'shove' ? 0.45 : src === 'chainsaw' ? 0.7 : src === 'axe' ? 1.5 : src === 'lightsaber' ? 1.2 : src === 'mace' ? 1.6 : src === 'smg' ? 0.45 : src === 'minigun' ? 0.4 : src === 'glauncher' ? 1.2 : src === 'plasma' ? 1.6 : src === 'airstrike' ? 1.5 : src === 'c4' ? 1.6 : src === 'greatsword' ? 1.65 : src === 'warhammer' ? 1.8 : src === 'medieval_sword' ? 1.15 : src === 'excalibur' ? 1.5 : src === 'revolver' ? 1.3 : src === 'crossbow' ? 1.5 : src === 'bow' ? 1.0 : src === 'karambit' || src === 'balisong' ? 0.55 : src === 'slingshot' ? 0.5 : src === 'nailgun' ? 0.42 : 0.95;
          if (!['burn', 'dot', 'taser', 'flame', 'freeze', 'shove'].includes(src)) {
            vfx.impact({ x: ev.x, y: ev.y, z: ev.z }, { x: ev.dx, y: ev.dy + 0.25, z: ev.dz }, { power, palette: fx.palette, debrisColors: fx.debrisColors });
          }
          if (!['burn', 'flame', 'taser', 'freeze', 'dot', 'shove'].includes(src)) {
            ui.damage(ev.x, ev.y + 0.18, ev.z, ev.dealt, { crit: ev.crit, part: ev.part, source: src, id: ev.id });
            if (ev.crit) { this.hitstop = Math.max(this.hitstop, 0.05); this.addShake(0.25); }
            if (src === 'collision') au.thud(12 + ev.dealt);
          } else if (ev.dealt >= 1.5) {
            ui.damage(ev.x, ev.y + 0.25, ev.z, ev.dealt, { crit: false, part: ev.part, source: src, id: ev.id });
          }
          // 총기 적중음 (샷건·AR·레일건·저격총) — 저~중음 묵직한 타격음, 산탄이 동시에 맞아도 게이트로 한 번만
          if (ev.dealt > 0 && (src === 'gun' || src === 'ar' || src === 'railgun' || src === 'sniper' || src === 'smg' || src === 'minigun' || src === 'revolver' || src === 'nailgun')) {
            au.bulletHit({ part: ev.part, power: src === 'sniper' ? 1.12 : src === 'railgun' ? 1.0 : src === 'gun' ? 0.85 : src === 'revolver' ? 0.9 : src === 'ar' ? 0.6 : src === 'nailgun' ? 0.3 : src === 'smg' ? 0.32 : 0.3 });
          }
          if (src === 'punch') au.punch();
          else if (src === 'hammer') au.hammer();
          else if (src === 'bat') au.bat();
          else if (src === 'shuriken') au.shurikenHit();
          else if (src === 'katana') au.bat();
          else if (src === 'medieval_sword') au.bat();
          else if (src === 'greatsword') au.axeHit();
          else if (src === 'warhammer') au.maceSlam();
          else if (src === 'excalibur' || src === 'excaliburWave') au.saberHit();
          else if (src === 'karambit' || src === 'balisong') au.shurikenHit();
          else if (src === 'chainsaw') au.chainsawRev();
          else if (src === 'axe') au.axeHit();
          else if (src === 'lightsaber') au.saberHit();
          else if (src === 'mace') au.maceSlam();
          else if (src === 'shove') au.thud(8);
          break;
        }
        case 'injury': {
          const label = PART_LABEL[ev.part] || '부위';
          if (ev.state === 'fractured') { ui.infoPopup(ev.x, ev.y + 0.35, ev.z, `🦴 ${label} 골절!`, 'inj'); au.hammer(); }
          else if (ev.state === 'destroyed') { ui.infoPopup(ev.x, ev.y + 0.35, ev.z, `💥 ${label} 파괴!`, 'break'); }
          else if (ev.state === 'bruised') { ui.infoPopup(ev.x, ev.y + 0.3, ev.z, `${label} 타박`, 'info'); }
          break;
        }
        case 'break': {
          const fx = SKIN_FX[ev.skinId] || SKIN_FX.crash;
          vfx.debrisBurst({ x: ev.x, y: ev.y, z: ev.z }, { count: 10, speed: 6.5, colors: fx.debrisColors, size: 0.15, life: 2.8, up: 4, spread: 1 });
          vfx.ring({ x: ev.x, y: ev.y, z: ev.z }, { billboard: true, color: 0xff9a6a, from: 0.2, to: 1.8, dur: 0.38 });
          vfx.flash({ x: ev.x, y: ev.y, z: ev.z }, { star: true, color: 0xffc49a, from: 0.3, to: 2.0, dur: 0.22 });
          au.hammer();
          this.addShake(0.45); this.hitstop = Math.max(this.hitstop, 0.05);
          break;
        }
        case 'ko': {
          // 지우 님 요청: 더미가 죽을 때 터지는 폭발(화염구·충격파·파편·폭발음·과한 넉백) 없음 — 그 자리에서 힘이 풀려 쓰러지는 래그돌만.
          // (폭탄·다이너마이트·로켓·운석 같은 폭발성 무기 자체의 폭발은 explodeAt 에서 그대로 유지)
          // v17: 지우 님 요청 "더미 코인나오는걸 없애줘" — KO 순간 튀어나오던 3D 코인(coinBurst) 연출 없음
          au.thud(8);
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
            if (ev.obstacle === 'tree' && sp > 5) {
              vfx.debrisBurst(p, { count: 4, speed: 3, colors: [0x4f9a3a, 0x6cbf4e, 0x3f8a34], size: 0.1, life: 1.6, up: 2.5, spread: 1.2, gravity: 6, bounce: 0.2 });
            }
          }
          if (ev.frozen) { /* 냉동 충격 — 띵 소리 없음 */ }
          break;
        }
        case 'frozen': {
          au.frozenComplete();
          const c = { x: ev.x, y: ev.y, z: ev.z };
          vfx.ring(c, { billboard: true, color: 0xbdefff, from: 0.3, to: 2.6, dur: 0.45 });
          vfx.flash(c, { color: 0xaee8ff, from: 0.4, to: 2.6, dur: 0.35 });
          vfx.burst(c, { count: 20, speed: 4, c0: [0.9, 0.98, 1], c1: [0.5, 0.8, 1], life: 0.7, size: 0.1, sizeEnd: 0.02, gravity: 4, drag: 2, pool: 'sparks' });
          ui.flashOverlay('150,220,255', 0.24);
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
          const c = { x: ev.x, y: ev.y, z: ev.z };
          vfx.burst(c, { count: 12, speed: 2.2, c0: [0.85, 0.95, 1], c1: [0.7, 0.8, 0.9], life: 0.9, size: 0.4, sizeEnd: 1.3, gravity: -0.6, drag: 2, alpha: 0.3, pool: 'smoke' });
          au.frozenComplete();
          break;
        }
        case 'zap': {
          vfx.burst({ x: ev.x, y: ev.y, z: ev.z }, { count: 2, speed: 4, c0: [0.8, 0.96, 1], c1: [0.35, 0.65, 1], life: 0.3, size: 0.08, sizeEnd: 0.01, gravity: 8, drag: 1, pool: 'sparks' });
          break;
        }
        case 'dot': {
          if (ev.amount >= 0.8) ui.damage(ev.x, ev.y + 0.2, ev.z, ev.amount, { crit: false, source: ev.source });
          break;
        }
        case 'coins': {
          // v17: 지우 님 요청 "더미 코인나오는걸 없애줘" — "띵" 소리(v4 제거)에 이어 +N🪙 코인 팝업과 3D 코인 연출도 없음
          //      내부 코인 잔액(save.coins)은 상점 구매를 위해 그대로 조용히 적립된다
          this.dirty = true;
          break;
        }
        case 'combo': au.comboUp(ev.combo); break;
        case 'say': ui.speech(ev.x, ev.y, ev.z, ev.text, ev.kind); break;
        case 'faint': ui.infoPopup(ev.x, ev.y + 0.35, ev.z, '💫 기절!', 'inj'); au.thud(10); break;
        case 'revive': {
          const p = { x: ev.x, y: 1.0, z: ev.z };
          vfx.ring(p, { floor: true, color: 0x86efac, from: 0.3, to: 2.6, dur: 0.5 });
          vfx.ring(p, { billboard: true, color: 0xbef7d0, from: 0.2, to: 1.8, dur: 0.4 });
          vfx.flash(p, { star: true, color: 0xbef7d0, from: 0.4, to: 2.4, dur: 0.3 });
          vfx.burst(p, { count: 14, speed: 2.4, c0: [0.7, 1, 0.8], c1: [0.4, 0.9, 0.6], life: 0.8, size: 0.1, sizeEnd: 0.02, gravity: -1, drag: 1.5, pool: 'sparks' });
          au.heal();
          ui.infoPopup(p.x, 1.7, p.z, ev.full ? '🩹 부활!' : '🩹 치료 완료!', 'heal');
          break;
        }
        case 'breakableHit': {
          vfx.impact({ x: ev.x, y: ev.y, z: ev.z }, { x: -ev.dx, y: 0.2, z: -ev.dz }, { power: 0.8, palette: [0.95, 0.8, 0.5], debris: true, debrisColors: BREAK_COLORS[ev.type] || [0xb9834a] });
          au.thud(8);
          break;
        }
        case 'breakableBreak': {
          this.stageInfo?.setBreakable?.(ev.id, true);
          const cols = BREAK_COLORS[ev.btype] || [0xb9834a, 0x8a5a34, 0x6b4425];
          const p = { x: ev.x, y: ev.y, z: ev.z };
          vfx.debrisBurst(p, { count: ev.pieces || 12, speed: 6.8, colors: cols, size: 0.2, life: 3.2, up: 4.8, spread: 1.1, dir: { x: ev.dx * 0.5, y: 0.3, z: ev.dz * 0.5 } });
          vfx.burst(p, { count: 10, speed: 2.2, c0: [0.85, 0.82, 0.78], c1: [0.62, 0.6, 0.58], life: 0.9, size: 0.4, sizeEnd: 1.3, gravity: -0.5, drag: 2, alpha: 0.4, pool: 'smoke', jitter: 0.4 });
          vfx.ring(p, { billboard: true, color: 0xffe2b0, from: 0.3, to: 2.4, dur: 0.32 });
          vfx.flash(p, { star: true, color: 0xffe2b0, from: 0.4, to: 2.6, dur: 0.25 });
          au.hammer(); au.thud(10);
          const dp = Math.hypot(ev.x - pl.x, ev.z - pl.z);
          if (dp < 14) this.addShake(0.15 + 0.5 * (1 - dp / 14));
          this.hitstop = Math.max(this.hitstop, 0.035);
          const nm = { crateTower: '📦 상자 탑', scarecrow: '🧙 허수아비', sign: '🪧 안내판', bench: '🪑 벤치', fence: '🚧 울타리', barrel: '🛢️ 나무 통', haybale: '🌾 건초 더미', marketStall: '⛱️ 시장 가판대' }[ev.btype] || '오브젝트';
          ui.infoPopup(p.x, p.y + 1.0, p.z, `💥 ${nm} 파괴!`, 'break');
          break;
        }
        case 'meteorFall': {
          this.pendingMeteorsVisual.push({ t: Math.max(0, ev.delay - ev.dur), x: ev.x, z: ev.z, dur: ev.dur });
          break;
        }
        case 'meteorImpact': {
          const p = { x: ev.x, y: 0.2, z: ev.z };
          const size = ev.size || 1.35;
          vfx.explosion(p, { size });
          vfx.ring({ x: p.x, y: 0.05, z: p.z }, { floor: true, color: 0xffe2a8, from: 0.5, to: 6.0, dur: 0.7, ease: 2.2 });
          vfx.debrisBurst(p, { count: 12, speed: 9.5, colors: [0x3a2c26, 0x5a4034, 0x2a2420], size: 0.2, life: 2.8, up: 6.5, spread: 1.1, gravity: st.gravity, bounce: 0.4 });
          au.explosion(size);
          const dp = Math.hypot(ev.x - pl.x, ev.z - pl.z);
          this.addShake(clamp(1.15 - dp / 42, 0.22, 1));
          this.slowmo = Math.max(this.slowmo, 0.2);
          ui.flashOverlay('255,225,170', 0.28);
          break;
        }
        case 'tornadoStart': {
          this.startTornadoFx(ev.x, ev.z, ev.radius, ev.duration);
          ui.toast('🌪️ 토네이도!!');
          this.addShake(0.5);
          break;
        }
        case 'tornadoEnd': this.disposeTornadoFx(); break;
        case 'blackholeStart': {
          if (this.blackhole) { this.blackhole.vortex.dispose(); this.blackhole = null; }
          const vortex = vfx.makeVortex({ x: ev.x, y: ev.y, z: ev.z }, ev.duration, ev.big ? 2.35 : 1.0);
          this.blackhole = { vortex, pos: { x: ev.x, y: ev.y, z: ev.z }, big: ev.big };
          au.setLoop('blackhole', true, 1);
          this.addShake(ev.big ? 0.6 : 0.25);
          ui.infoPopup(ev.x, ev.y + (ev.big ? 2.8 : 0.9), ev.z, ev.big ? '🕳️ 초대형 블랙홀!!' : '🌀 블랙홀!', 'info');
          break;
        }
        case 'blackholeBurst': {
          if (this.blackhole) { this.blackhole.vortex.dispose(); this.blackhole = null; }
          const p = { x: ev.x, y: Math.max(0.5, ev.y), z: ev.z };
          const size = ev.size || 1.15;
          vfx.explosion(p, { size });
          vfx.ring(p, { billboard: true, color: 0xd4b4ff, from: 0.4, to: ev.big ? 9 : 6.0, dur: 0.6, ease: 2.4 });
          vfx.ring({ x: p.x, y: 0.05, z: p.z }, { floor: true, color: 0xc8b0ff, from: 1.0, to: ev.big ? 15 : 6.5, dur: 0.75, ease: 2.2 });
          au.explosion(size);
          au.setLoop('blackhole', false);
          this.slowmo = Math.max(this.slowmo, ev.big ? 0.5 : 0.3);
          this.hitstop = Math.max(this.hitstop, 0.06);
          this.addShake(ev.big ? 1.0 : 0.7);
          ui.flashOverlay('200,160,255', ev.big ? 0.45 : 0.3);
          break;
        }
        case 'resetAll': {
          for (const [, view] of this.dummyViews) view.dispose();
          this.dummyViews.clear();
          this._clearKnightViews();
          for (const b of this.sandbox.breakables) this.stageInfo?.setBreakable?.(b.id, false);
          this.clearTransient();
          // 쥬라기 공원 게이트 문도 모두 닫힌 상태로
          for (const g of (this.sandbox.gates || [])) this.stageInfo?.setGate?.(g.penIdx, g.open);
          this.syncStageExtras();
          break;
        }
        case 'hazardTick': {
          // 용암 불똥 · 산성 기포·연기
          if (ev.enter) { au.thud(8); this.addShake(Math.max(0, 0.25 - Math.hypot(ev.x - pl.x, ev.z - pl.z) / 60)); }
          if (ev.zone === 'lava') {
            vfx.burst({ x: ev.x, y: ev.y + 0.1, z: ev.z }, { count: 6, speed: 2.6, c0: [1, 0.85, 0.4], c1: [1, 0.35, 0.08], life: 0.5, size: 0.14, sizeEnd: 0.02, gravity: -2.2, drag: 1.4, pool: 'sparks', jitter: 0.3 });
            vfx.smoke.spawn({ x: ev.x, y: ev.y + 0.4, z: ev.z, vx: 0, vy: 1.2, vz: 0, life: 0.9, s0: 0.3, s1: 1.0, c0: [0.3, 0.28, 0.26], c1: [0.55, 0.52, 0.5], gravity: -0.8, drag: 1.2, alpha: 0.32, pool: 'smoke' });
            if (!this._lavaSndT || this.time - this._lavaSndT > 0.35) { this._lavaSndT = this.time; au.frozenComplete && 0; au._gate && au._noise({ type: 'lowpass', freq: 320, freqTo: 120, dur: 0.25, gain: 0.16 }); }
          } else if (ev.zone === 'acid') {
            vfx.burst({ x: ev.x, y: ev.y + 0.1, z: ev.z }, { count: 5, speed: 1.8, c0: [0.82, 1, 0.45], c1: [0.35, 0.8, 0.25], life: 0.6, size: 0.16, sizeEnd: 0.03, gravity: 1.5, drag: 2.0, pool: 'sparks', jitter: 0.3 });
            vfx.smoke.spawn({ x: ev.x, y: ev.y + 0.3, z: ev.z, vx: 0, vy: 0.8, vz: 0, life: 1.0, s0: 0.3, s1: 1.1, c0: [0.62, 0.86, 0.3], c1: [0.3, 0.55, 0.2], gravity: -0.6, drag: 1.3, alpha: 0.3, pool: 'smoke' });
            // 고음 띵 금지: 낮게 보글거리는 노이즈 (게이트)
            if (au._gate('acidBub', 240)) { au._noise({ type: 'lowpass', freq: 360, freqTo: 170, dur: 0.16, gain: 0.14 }); au._noise({ type: 'bandpass', freq: 300, q: 2.2, dur: 0.12, gain: 0.1, delay: 0.05 }); }
          }
          break;
        }
        case 'lionRoar': {
          au._gate && au._gate('lionRoar', 400) && (au._noise({ type: 'lowpass', freq: 420, freqTo: 150, dur: 0.75, gain: 0.55, attack: 0.05 }), au._tone({ type: 'sawtooth', freq: 118, freqTo: 62, dur: 0.7, gain: 0.28, lp: 520, attack: 0.06 }));
          if (this.ui) this.ui.toast('🦁 사자 포효!!');
          this.addShake(0.25);
          break;
        }
        case 'lionPounce': {
          au._gate && au._gate('lionBite', 250) && (au._noise({ type: 'bandpass', freq: 520, freqTo: 220, q: 1.4, dur: 0.14, gain: 0.4 }), au._tone({ type: 'sine', freq: 96, freqTo: 44, dur: 0.18, gain: 0.6 }));
          vfx.burst({ x: ev.x, y: 0.8, z: ev.z }, { count: 6, speed: 3, c0: [0.86, 0.78, 0.5], c1: [0.6, 0.5, 0.34], life: 0.6, size: 0.2, sizeEnd: 0.55, gravity: -0.4, drag: 2.2, alpha: 0.3, pool: 'smoke', jitter: 0.3 });
          break;
        }
        case 'playerHurt': {
          ui.flashOverlay(ev.source === 'lion' ? '120,24,18' : '120,24,18', 0.42);
          au._gate && au._gate('pHurt', 220) && au._tone({ type: 'sine', freq: 120, freqTo: 52, dur: 0.2, gain: 0.5 });
          if (ev.source === 'knight') { this.addShake(ev.mounted ? 0.34 : 0.2); au.thud(ev.mounted ? 10 : 7); }
          if (ui.el.hpWrap) {} // 더미 HP 바와 무관 — 플레이어는 피해를 입어도 쓰러지지 않는다
          break;
        }
        case 'knightSwing': {
          // v16: 중세 기사 칼 휘두르기 — 칼 바람 호 + 금속 휘두름 소리
          const ky = ev.mounted ? 2.05 : 1.16;
          vfx.swingArc({ x: ev.x + Math.sin(ev.yaw) * 0.7, y: ky, z: ev.z + Math.cos(ev.yaw) * 0.7 }, ev.yaw, { color: 0xf2f6ff, r0: 0.5, r1: 1.65, dur: 0.2, tilt: 0.35, peak: 0.55 });
          if (au._gate && au._gate('knightSwing', 110)) { au._noise({ type: 'bandpass', freq: 520, freqTo: 1700, q: 1.4, dur: 0.2, gain: 0.26, attack: 0.03 }); au._noise({ type: 'highpass', freq: 2400, dur: 0.1, gain: 0.12, delay: 0.02 }); }
          break;
        }
        case 'knightHit': {
          if (ev.hit) {
            if (au._gate && au._gate('knightHit', 110)) { au._noise({ type: 'bandpass', freq: 420, freqTo: 190, q: 1.1, dur: 0.14, gain: 0.4 }); au._tone({ type: 'sine', freq: 118, freqTo: 46, dur: 0.16, gain: 0.5 }); }
            vfx.burst({ x: ev.x, y: ev.y, z: ev.z }, { count: 5, speed: 2.6, c0: [1, 0.92, 0.8], c1: [1, 0.5, 0.25], life: 0.28, size: 0.07, sizeEnd: 0.01, gravity: 6, drag: 1.8, pool: 'sparks', jitter: 0.2 });
          }
          break;
        }
        case 'knightChase': break;
        case 'wanted': {
          const star = ev.star;
          if (ev.off || star === 0) { if (ui && ev.prev > 0) ui.toast('🚔 지명수배 해제 — 출동 병력이 철수했어요'); if (ui) ui.refreshWanted?.(); break; }
          if (star > ev.prev) {
            const msg = star >= 10 ? '특수미군부대 · 헬기 2대 출동!!' : star >= 7 ? '특수부대 출동!' : star >= 5 ? '군인 · 헬리콥터 출동!' : star >= 3 ? '특수경찰(SWAT) 출동!' : '경찰 출동!';
            ui.toast(`🚨 지명수배 ${'★'.repeat(star)}${'☆'.repeat(Math.max(0, 10 - star))} — ${msg}`);
            ui.flashOverlay('255,60,60', 0.2);
            if (au._gate && au._gate('wantedSiren', 500)) {
              au._noise({ type: 'bandpass', freq: 700, freqTo: 950, q: 3, dur: 0.35, gain: 0.15 });
              au._noise({ type: 'bandpass', freq: 950, freqTo: 700, q: 3, dur: 0.35, gain: 0.15, delay: 0.35 });
            }
          }
          if (ui) ui.refreshWanted?.();
          break;
        }
        case 'unitShot': {
          vfx.tracer({ x: ev.fx, y: ev.fy, z: ev.fz }, { x: ev.tx, y: ev.ty, z: ev.tz }, ev.hit ? 0xff6a52 : 0xffe08a, 0.07, 1.1);
          vfx.flash({ x: ev.fx, y: ev.fy, z: ev.fz }, { star: true, color: 0xffd9a0, from: 0.2, to: 0.9, dur: 0.07 });
          if (au._gate && au._gate('unitShot', 60)) au._noise({ type: 'bandpass', freq: 900, freqTo: 320, q: 0.9, dur: 0.09, gain: 0.2 });
          break;
        }
        case 'heliShot': {
          vfx.tracer({ x: ev.fx, y: ev.fy, z: ev.fz }, { x: ev.tx, y: ev.ty, z: ev.tz }, ev.missile ? 0xff8a3a : 0xfff2a8, 0.09, 1.4);
          if (au._gate && au._gate('heliShot', 160)) au._noise({ type: 'bandpass', freq: 500, freqTo: 180, q: 0.8, dur: 0.14, gain: 0.18 });
          if (ev.missile) vfx.ring({ x: ev.tx, y: 0.1, z: ev.tz }, { floor: true, color: 0xffa04a, from: 0.3, to: 2.2, dur: 0.3 });
          break;
        }
        case 'gateOpen': {
          this.stageInfo?.setGate?.(ev.penIdx, true);
          const pen = (this.sandbox.layout.pens || [])[ev.penIdx];
          const sp = pen ? DINO_SPECIES.find((x) => x.id === pen.speciesId) : null;
          ui.toast(`🚪 ${sp ? sp.emoji + ' ' + sp.name : '공룡'} 우리 문이 열렸어요!`);
          au.equip();
          if (au._gate && au._gate('gateOpen', 300)) au._noise({ type: 'lowpass', freq: 260, freqTo: 90, dur: 0.4, gain: 0.24 });
          break;
        }
        case 'gateClose':
          this.stageInfo?.setGate?.(ev.penIdx, false);
          if (au._gate && au._gate('gateClose', 200)) au._noise({ type: 'lowpass', freq: 200, freqTo: 120, dur: 0.2, gain: 0.18 });
          break;
        case 'keyUsed': ui.toast(`🔑 보안 열쇠 사용! (남은 열쇠 ${ev.keys}개)`); break;
        case 'keyDrop':
          if (!this.keyViews.has(ev.id)) this.addKeyView({ id: ev.id, x: ev.x, z: ev.z });
          ui.toast('🔑 황금 보안 열쇠가 떨어졌어요!');
          break;
        case 'keyPickup': ui.toast(`🔑 보안 열쇠 획득! (보유 ${ev.keys}개)`); au.heal(); if (this.party && this.party.active && this.party.isGuest) this._netAct({ k: 'keyGain' }); break;
        case 'dinoRoar': {
          if (au._gate && au._gate('dinoRoar', 500)) {
            au._noise({ type: 'lowpass', freq: 380, freqTo: 120, dur: 0.85, gain: 0.5, attack: 0.06 });
            au._tone({ type: 'sawtooth', freq: 86, freqTo: 46, dur: 0.8, gain: 0.3, lp: 420, attack: 0.06 });
          }
          ui.toast('🦖 공룡이 우리 밖으로 나왔어요!!');
          this.addShake(0.3);
          break;
        }
        case 'dinoEat': {
          if (au._gate && au._gate('dinoEat', 400)) {
            au._noise({ type: 'bandpass', freq: 320, freqTo: 140, q: 1.2, dur: 0.22, gain: 0.4 });
            au._tone({ type: 'sine', freq: 70, freqTo: 38, dur: 0.24, gain: 0.45 });
          }
          break;
        }
        // v10: 거인 스킬 — 잡고 던지기 · 근접 휘두르기 (충격파 링·먼지·불똥 + 묵직한 저음)
        case 'giantSkill': {
          const sc = ev.scale || 4;
          const col = ev.phase === 'throw' ? 0xffc27a : 0xffe0b0;
          if (ev.phase === 'grab') {
            if (au._gate && au._gate('giantGrab', 200)) { au._tone({ type: 'sawtooth', freq: 70, freqTo: 34, dur: 0.5, gain: 0.4, lp: 280 }); au._noise({ type: 'lowpass', freq: 260, freqTo: 70, dur: 0.45, gain: 0.34 }); }
            break;
          }
          const p = { x: ev.x, y: 1.2 * sc, z: ev.z };
          const reach = ev.phase === 'throw' ? 3.2 * sc : Math.max(3, ev.range || 5.5);
          vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: col, from: 0.4, to: reach, dur: 0.55, ease: 2.2 });
          vfx.burst(p, { count: 14, speed: 4.5, c0: [0.86, 0.82, 0.74], c1: [0.62, 0.58, 0.52], life: 0.6, size: 0.4, sizeEnd: 1.4, gravity: -0.4, drag: 2.2, alpha: 0.34, pool: 'smoke', jitter: 0.8 });
          vfx.burst(p, { count: 14, speed: 10, c0: [1, 0.86, 0.5], c1: [1, 0.45, 0.12], life: 0.34, size: 0.1, sizeEnd: 0.01, gravity: 7, drag: 2.2, pool: 'sparks', jitter: 0.5 });
          this.addShake(ev.phase === 'throw' ? 0.75 : 0.55);
          if ((ev.hits || 0) > 0) this.hitstop = Math.max(this.hitstop, 0.04);
          if (au._gate && au._gate('giantSkill', 160)) {
            au._tone({ type: 'sine', freq: 74, freqTo: 26, dur: 0.5, gain: 0.6 });
            au._noise({ type: 'lowpass', freq: 420, freqTo: 80, dur: 0.42, gain: 0.5 });
            au._tone({ type: 'sawtooth', freq: 52, freqTo: 34, dur: 0.24, gain: 0.2, lp: 240 });
          }
          break;
        }
        // v10: 공룡 종별 고유 스킬 — 충격파 링·먼지·불똥 + 묵직한 저음 효과음 (고음 띵 금지)
        case 'dinoSkill': {
          const sc = ev.scale || 1;
          const col = ev.sound === 'tail' ? 0xffd27a : ev.sound === 'claw' ? 0xffb48a : ev.sound === 'punch' ? 0xff9a7a : 0xffe0a8;
          if (ev.phase === 'start') {
            if (ev.skill === 'grabThrow' && au._gate && au._gate('dinoSkillStart', 200)) {
              au._tone({ type: 'sawtooth', freq: 74, freqTo: 36, dur: 0.5, gain: 0.36, lp: 300 });
              au._noise({ type: 'lowpass', freq: 300, freqTo: 80, dur: 0.4, gain: 0.34 });
            }
            // 움켜잡힌 대상이 있으면 그 자리에서 잡히는 먼지
            if (ev.preyId >= 0) vfx.ring({ x: ev.x + Math.sin(ev.yaw) * 2.2 * sc, y: 0.08, z: ev.z + Math.cos(ev.yaw) * 2.2 * sc }, { floor: true, color: 0xffd9a0, from: 0.2, to: 1.6 * sc, dur: 0.35 });
            break;
          }
          const p = { x: ev.x, y: 0.7 * sc, z: ev.z };
          const reach = Math.max(2.4, (ev.range || 4.5) * 0.88);
          vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: col, from: 0.3, to: reach, dur: 0.5, ease: 2.2 });
          vfx.burst(p, { count: 12, speed: 3.6 + sc, c0: [0.86, 0.82, 0.74], c1: [0.62, 0.58, 0.52], life: 0.55, size: 0.3, sizeEnd: 1.15, gravity: -0.4, drag: 2.2, alpha: 0.34, pool: 'smoke', jitter: 0.5 });
          vfx.burst(p, { count: 12, speed: 8 + 2 * sc, c0: [1, 0.86, 0.5], c1: [1, 0.45, 0.12], life: 0.32, size: 0.08, sizeEnd: 0.01, gravity: 7, drag: 2.2, pool: 'sparks', jitter: 0.3 });
          this.addShake(Math.min(0.8, 0.28 + 0.16 * sc));
          if ((ev.hits || 0) > 0) this.hitstop = Math.max(this.hitstop, 0.035);
          if (au._gate && au._gate('dinoSkill', 140)) {
            const g = Math.min(0.62, 0.34 + 0.16 * sc);
            if (ev.sound === 'tail') { au._noise({ type: 'lowpass', freq: 200, freqTo: 60, dur: 0.42, gain: g }); au._tone({ type: 'sine', freq: 66, freqTo: 30, dur: 0.4, gain: g * 0.9 }); }
            else if (ev.sound === 'claw') { au._noise({ type: 'bandpass', freq: 1400, freqTo: 260, q: 0.8, dur: 0.2, gain: g * 0.7 }); au._tone({ type: 'sine', freq: 96, freqTo: 36, dur: 0.34, gain: g }); }
            else if (ev.sound === 'ram') { au._tone({ type: 'sine', freq: 84, freqTo: 28, dur: 0.36, gain: g }); au._noise({ type: 'lowpass', freq: 480, freqTo: 90, dur: 0.3, gain: g * 0.85 }); }
            else { au._tone({ type: 'sine', freq: 110, freqTo: 32, dur: 0.34, gain: g }); au._tone({ type: 'square', freq: 62, freqTo: 34, dur: 0.16, gain: g * 0.3, lp: 320 }); au._noise({ type: 'lowpass', freq: 520, freqTo: 110, dur: 0.22, gain: g * 0.7 }); }
          }
          break;
        }
        // ═══════════ v12: 히어로 변신 · 스킬 6종 VFX/사운드 (모두 묵직한 저음 — 고음 띵 금지!) ═══════════
        case 'heroToggle': { break; }
        case 'heroFly': {
          if (ev.on) {
            vfx.ring({ x: ev.x, y: Math.max(0.06, ev.y + 0.06), z: ev.z }, { floor: true, color: 0xffc24a, from: 0.4, to: 2.8, dur: 0.35, ease: 2.2 });
            vfx.burst({ x: ev.x, y: ev.y + 0.9, z: ev.z }, { count: 12, speed: 4.2, c0: [1, 0.86, 0.5], c1: [1, 0.4, 0.12], life: 0.4, size: 0.1, sizeEnd: 0.01, gravity: -1.2, drag: 1.8, pool: 'sparks', jitter: 0.4 });
          }
          if (au._gate && au._gate('heroFlySnd', 200)) { au._noise({ type: 'lowpass', freq: 200, freqTo: 720, dur: 0.3, gain: 0.26 }); au._tone({ type: 'sine', freq: 70, freqTo: 48, dur: 0.3, gain: 0.3 }); }
          break;
        }
        case 'heroSkill': {
          const sk = ev.skill, ph = ev.phase;
          if (sk === 'heroPunch') {
            if (ph === 'charge') { if (au._gate && au._gate('heroPunchWind', 150)) au._noise({ type: 'bandpass', freq: 420, freqTo: 220, q: 0.9, dur: 0.2, gain: 0.26, attack: 0.08 }); break; }
            const yaw = ev.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
            const p = { x: ev.x + fx * 2.2, y: ev.y + 0.1, z: ev.z + fz * 2.2 };
            vfx.swingArc({ x: ev.x + fx * 0.7, y: ev.y + 0.05, z: ev.z + fz * 0.7 }, yaw, { color: 0xffd27a, r0: 1.0, r1: 4.4, dur: 0.22, tilt: 0.3, peak: 0.95 });
            vfx.ring({ x: p.x, y: 0.08, z: p.z }, { floor: true, color: 0xffc46a, from: 0.5, to: ev.range || 4.4, dur: 0.42, ease: 2.2 });
            vfx.burst(p, { count: 14, speed: 9, c0: [1, 0.88, 0.5], c1: [1, 0.42, 0.12], life: 0.34, size: 0.11, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks', jitter: 0.5 });
            vfx.burst(p, { count: 10, speed: 5, c0: [0.88, 0.84, 0.78], c1: [0.6, 0.58, 0.54], life: 0.5, size: 0.3, sizeEnd: 1.1, gravity: -0.4, drag: 2.2, alpha: 0.3, pool: 'smoke', jitter: 0.5 });
            vfx.flash(p, { star: true, color: 0xffe0a0, from: 0.5, to: 3.0, dur: 0.18 });
            vfx.lightFlash(p, { color: 0xffb050, intensity: 40, dur: 0.2, distance: 12 });
            this.addShake(0.8); this.hitstop = Math.max(this.hitstop, 0.055); this.fovKick = Math.max(this.fovKick, 3.2);
            if (au._gate && au._gate('heroPunch', 110)) { au._tone({ type: 'sine', freq: 96, freqTo: 28, dur: 0.42, gain: 0.75 }); au._noise({ type: 'lowpass', freq: 520, freqTo: 90, dur: 0.32, gain: 0.55 }); au._tone({ type: 'square', freq: 58, freqTo: 30, dur: 0.2, gain: 0.24, lp: 280 }); }
            break;
          }
          if (sk === 'heroCombo') {
            if (ph === 'grab') {
              vfx.ring({ x: ev.x, y: ev.y + 1.0, z: ev.z }, { billboard: true, color: 0xffd27a, from: 0.3, to: 2.2, dur: 0.25 });
              if (au._gate && au._gate('heroGrab', 200)) { au._noise({ type: 'bandpass', freq: 360, freqTo: 180, q: 1.0, dur: 0.16, gain: 0.34 }); au._tone({ type: 'sine', freq: 88, freqTo: 44, dur: 0.2, gain: 0.4 }); }
            } else if (ph === 'rise') {
              vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: 0xffb050, from: 3.4, to: 0.35, dur: 0.55, ease: 1.6 });
              vfx.burst({ x: ev.x, y: ev.y + 0.4, z: ev.z }, { count: 16, speed: 7, c0: [1, 0.86, 0.5], c1: [1, 0.42, 0.14], life: 0.5, size: 0.1, sizeEnd: 0.01, gravity: -2.2, drag: 1.6, pool: 'sparks', jitter: 0.5 });
              vfx.burst({ x: ev.x, y: 0.3, z: ev.z }, { count: 10, speed: 5, c0: [0.88, 0.84, 0.78], c1: [0.6, 0.58, 0.54], life: 0.6, size: 0.35, sizeEnd: 1.3, gravity: -0.8, drag: 2.0, alpha: 0.3, pool: 'smoke', jitter: 0.4 });
              this.addShake(0.3);
              if (au._gate && au._gate('heroRise', 220)) { au._noise({ type: 'lowpass', freq: 180, freqTo: 900, dur: 0.6, gain: 0.36, attack: 0.1 }); au._tone({ type: 'sawtooth', freq: 52, freqTo: 98, dur: 0.6, gain: 0.3, lp: 360, attack: 0.08 }); }
            } else if (ph === 'apex') {
              vfx.flash({ x: ev.x, y: ev.y + 1.4, z: ev.z }, { star: true, color: 0xffe6b0, from: 0.5, to: 2.4, dur: 0.2 });
              vfx.lightFlash({ x: ev.x, y: ev.y + 1.2, z: ev.z }, { color: 0xffc070, intensity: 26, dur: 0.2, distance: 14 });
            } else if (ph === 'throw') {
              vfx.burst({ x: ev.x, y: ev.y + 1.2, z: ev.z }, { count: 14, speed: 8, c0: [1, 0.86, 0.5], c1: [1, 0.38, 0.1], life: 0.3, size: 0.1, sizeEnd: 0.01, gravity: 4, drag: 2, pool: 'sparks', jitter: 0.4 });
              if (au._gate && au._gate('heroThrow', 200)) { au._noise({ type: 'bandpass', freq: 520, freqTo: 180, q: 0.8, dur: 0.24, gain: 0.4 }); au._tone({ type: 'sine', freq: 82, freqTo: 34, dur: 0.3, gain: 0.45 }); }
            } else if (ph === 'slam') {
              const R = ev.radius || 7.5;
              vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: 0xffc27a, from: 0.6, to: R, dur: 0.55, ease: 2.2 });
              vfx.ring({ x: ev.x, y: 0.1, z: ev.z }, { floor: true, color: 0xffe6b0, from: 0.3, to: R * 0.6, dur: 0.4, ease: 2.0 });
              vfx.flash({ x: ev.x, y: 0.6, z: ev.z }, { star: true, color: 0xffe2b0, from: 0.6, to: 4.6, dur: 0.26 });
              vfx.lightFlash({ x: ev.x, y: 0.8, z: ev.z }, { color: 0xffb050, intensity: 44, dur: 0.24, distance: 16 });
              vfx.burst({ x: ev.x, y: 0.3, z: ev.z }, { count: 20, speed: 8, c0: [0.88, 0.84, 0.78], c1: [0.6, 0.58, 0.54], life: 0.7, size: 0.45, sizeEnd: 1.7, gravity: -0.5, drag: 2.2, alpha: 0.36, pool: 'smoke', jitter: 0.6 });
              vfx.burst({ x: ev.x, y: 0.2, z: ev.z }, { count: 22, speed: 11, c0: [1, 0.86, 0.5], c1: [1, 0.4, 0.1], life: 0.42, size: 0.12, sizeEnd: 0.01, gravity: 8, drag: 2, pool: 'sparks', jitter: 0.6 });
              this.addShake(0.95); this.hitstop = Math.max(this.hitstop, 0.065); this.fovKick = Math.max(this.fovKick, 3.6);
              if ((ev.hits || 0) > 0) this.slowmo = Math.max(this.slowmo, 0.14);
              if (au._gate && au._gate('heroSlam', 150)) { au._tone({ type: 'sine', freq: 78, freqTo: 24, dur: 0.6, gain: 0.8 }); au._noise({ type: 'lowpass', freq: 460, freqTo: 70, dur: 0.46, gain: 0.6 }); au._tone({ type: 'sawtooth', freq: 54, freqTo: 30, dur: 0.26, gain: 0.26, lp: 240 }); }
            }
            break;
          }
          if (sk === 'heroBarrage') {
            const yaw = ev.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw), side = (ev.count % 2 ? 1 : -1);
            const p = { x: ev.x + fx * 1.7, y: ev.y + 0.08, z: ev.z + fz * 1.7 };
            vfx.swingArc(p, yaw + side * 0.35, { color: 0xffd9a0, r0: 0.5, r1: ev.last ? 3.2 : 1.5, dur: 0.12, tilt: 0.35, spin: side, peak: 0.8 });
            // 주먹 잔상(afterimage) — 이전 주먹 위치에 빛나는 잔상
            const hx = p.x + fx * 0.9 + fz * side * 0.28, hz = p.z + fz * 0.9 - fx * side * 0.28;
            vfx.soft.spawn({ x: hx, y: p.y + 1.02, z: hz, vx: fx * 1.5, vy: 0.2, vz: fz * 1.5, life: 0.18, s0: 0.62, s1: 0.2, c0: [1, 0.9, 0.55], c1: [1, 0.42, 0.1], gravity: 0, drag: 1.5, alpha: 0.85, pool: 'soft' });
            vfx.soft.spawn({ x: p.x + fx * 0.5, y: p.y + 1.0, z: p.z + fz * 0.5, vx: fx * 1.2, vy: 0, vz: fz * 1.2, life: 0.14, s0: 0.34, s1: 0.12, c0: [1, 0.8, 0.4], c1: [1, 0.3, 0.08], gravity: 0, drag: 1.5, alpha: 0.7, pool: 'soft' });
            vfx.burst(p, { count: 4, speed: 5.5, c0: [1, 0.88, 0.5], c1: [1, 0.42, 0.12], life: 0.22, size: 0.07, sizeEnd: 0.01, gravity: 4, drag: 2, pool: 'sparks', jitter: 0.35 });
            if ((ev.hits || 0) > 0) { this.hitstop = Math.max(this.hitstop, ev.last ? 0.05 : 0.016); this.addShake(ev.last ? 0.6 : 0.16); }
            this.fovKick = Math.max(this.fovKick, ev.last ? 2.4 : 0.8);
            if (au._gate && au._gate('heroBarrage', 50)) { au._tone({ type: 'sine', freq: 108, freqTo: 44, dur: 0.12, gain: ev.last ? 0.6 : 0.4 }); au._noise({ type: 'lowpass', freq: 460, freqTo: 130, dur: 0.09, gain: ev.last ? 0.5 : 0.32 }); }
            break;
          }
          if (sk === 'heroFinisher') {
            const yaw = ev.yaw || 0, fx = Math.sin(yaw), fz = Math.cos(yaw);
            if (ph === 'charge') {
              // 힘 모으기 — 바깥에서 주먹으로 빨려드는 빛 + 낮게 고동치는 굉음
              vfx.ring({ x: ev.x + fx * 1.0, y: ev.y + 1.05, z: ev.z + fz * 1.0 }, { billboard: true, color: 0xffc24a, from: 3.0, to: 0.25, dur: ev.chargeDur || 0.5, ease: 1.5 });
              vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: 0xff6a3c, from: 2.4, to: 0.5, dur: ev.chargeDur || 0.5, ease: 1.6 });
              if (au._gate && au._gate('heroCharge', 260)) { au._tone({ type: 'sawtooth', freq: 44, freqTo: 92, dur: 0.5, gain: 0.34, lp: 320, attack: 0.12 }); au._noise({ type: 'lowpass', freq: 150, freqTo: 420, dur: 0.5, gain: 0.3, attack: 0.12 }); }
            } else {
              // 진심 펀치 발사 — 초대형 원뿔형 충격파
              const range = ev.range || 26, half = ev.halfArc || 0.55;
              const o = { x: ev.x, y: 0.08, z: ev.z };
              vfx.ring({ x: o.x, y: o.y, z: o.z }, { floor: true, color: 0xffd27a, from: 1.0, to: range, dur: 0.7, ease: 2.2 });
              vfx.ring({ x: o.x, y: o.y + 0.03, z: o.z }, { floor: true, color: 0xff7a3c, from: 0.5, to: range * 0.72, dur: 0.5, ease: 2.0 });
              vfx.ring({ x: o.x, y: o.y + 0.06, z: o.z }, { floor: true, color: 0xffe9c0, from: 0.3, to: range * 0.45, dur: 0.38, ease: 1.8 });
              // 원뿔형 충격파 — 부채꼴 스윙 아크를 거대하게
              for (let q = 0; q < 3; q++) vfx.swingArc({ x: o.x, y: 1.1 + q * 0.5, z: o.z }, yaw, { color: q === 0 ? 0xffe2a0 : q === 1 ? 0xffb050 : 0xff7a3c, r0: 1.4, r1: range * (1 - q * 0.12), dur: 0.46, tilt: 0.9 - q * 0.25, peak: 0.5 - q * 0.12 });
              for (let k = 1; k <= 5; k++) {
                const d = range * (k / 5) * 0.85; const spread = Math.tan(half) * d * 0.55;
                const px = o.x + fx * d + (k % 2 ? 1 : -1) * fz * spread * 0.5, pz = o.z + fz * d - (k % 2 ? 1 : -1) * fx * spread * 0.5;
                vfx.burst({ x: px, y: 0.4, z: pz }, { count: 10, speed: 6 + k, c0: [0.88, 0.84, 0.78], c1: [0.58, 0.56, 0.52], life: 0.75, size: 0.45, sizeEnd: 1.9, gravity: -0.5, drag: 2.2, alpha: 0.34, pool: 'smoke', jitter: 0.7 });
                vfx.burst({ x: px, y: 0.4, z: pz }, { count: 8, speed: 10, c0: [1, 0.86, 0.5], c1: [1, 0.4, 0.1], life: 0.4, size: 0.12, sizeEnd: 0.01, gravity: 8, drag: 2, pool: 'sparks', jitter: 0.6 });
              }
              vfx.flash({ x: o.x + fx * 3.4, y: 1.3, z: o.z + fz * 3.4 }, { star: true, color: 0xffe9b0, from: 0.6, to: 4.4, dur: 0.3 });
              vfx.lightFlash({ x: o.x + fx * 2, y: 1.4, z: o.z + fz * 2 }, { color: 0xffc070, intensity: 90, dur: 0.4, distance: 26 });
              this.addShake(1.0); this.hitstop = Math.max(this.hitstop, 0.09); this.slowmo = Math.max(this.slowmo, 0.22); this.fovKick = Math.max(this.fovKick, 6.5);
              ui.flashOverlay('255,220,160', 0.2);
              if (au._gate && au._gate('heroFinisher', 200)) {
                au._tone({ type: 'sine', freq: 84, freqTo: 20, dur: 0.9, gain: 0.9 });
                au._noise({ type: 'lowpass', freq: 620, freqTo: 60, dur: 0.7, gain: 0.7 });
                au._tone({ type: 'sawtooth', freq: 60, freqTo: 26, dur: 0.42, gain: 0.4, lp: 240 });
              }
              if ((ev.buildings || 0) > 0) ui.toast(`🏚️ 진심 펀치!! 건물 ${ev.buildings}채 붕괴 · ${ev.hits || 0}명 강타`);
            }
            break;
          }
          if (sk === 'heroLaser' && ph === 'tick') {
            vfx.burst({ x: ev.x, y: ev.y, z: ev.z }, { count: 4, speed: 4.5, c0: [1, 0.86, 0.5], c1: [1, 0.36, 0.1], life: 0.26, size: 0.09, sizeEnd: 0.01, gravity: 5, drag: 2, pool: 'sparks', jitter: 0.45 });
            vfx.soft.spawn({ x: ev.x, y: ev.y, z: ev.z, vx: 0, vy: 0.4, vz: 0, life: 0.12, s0: 0.9, s1: 0.3, c0: [1, 0.8, 0.45], c1: [1, 0.35, 0.1], gravity: 0, drag: 0, alpha: 0.85, pool: 'soft' });
            vfx.lightFlash({ x: ev.x, y: ev.y, z: ev.z }, { color: 0xff7a30, intensity: 26, dur: 0.1, distance: 10 });
            if (au._gate && au._gate('heroLaser', 90)) { au._noise({ type: 'bandpass', freq: 260, freqTo: 180, q: 0.8, dur: 0.11, gain: 0.32 }); au._tone({ type: 'sawtooth', freq: 62, freqTo: 54, dur: 0.11, gain: 0.26, lp: 300 }); }
            if ((ev.hits || 0) > 0) this.addShake(0.12);
            break;
          }
          break;
        }
        case 'buildingDestroyed': {
          this.stageInfo?.setBuildingDestroyed?.(ev.index, true);
          const p = { x: ev.x, y: ev.h * 0.4, z: ev.z };
          vfx.ring({ x: ev.x, y: 0.1, z: ev.z }, { floor: true, color: 0xffc27a, from: 2.0, to: Math.max(ev.hw, ev.hd) * 2.6, dur: 0.7, ease: 2.2 });
          vfx.burst(p, { count: 34, speed: 8, c0: [0.86, 0.82, 0.76], c1: [0.56, 0.54, 0.5], life: 1.5, size: 0.9, sizeEnd: 3.4, gravity: -0.3, drag: 1.6, alpha: 0.42, pool: 'smoke', jitter: 1.2 });
          vfx.debrisBurst(p, { count: 26, speed: 9, colors: [ev.color ? new THREE.Color(ev.color).getHex() : 0xb0a898, 0x8d8a84, 0x6f6c66], size: 0.5, life: 1.8, up: 6, spread: 0.9, gravity: 18, bounce: 0.35 });
          vfx.flash(p, { star: true, color: 0xffe2b0, from: 1.4, to: 7.5, dur: 0.32 });
          vfx.lightFlash(p, { color: 0xffb050, intensity: 70, dur: 0.35, distance: 24 });
          ui.infoPopup(ev.x, ev.h * 0.8, ev.z, '🏚️ 건물 붕괴!!', 'big');
          this.addShake(0.95); this.hitstop = Math.max(this.hitstop, 0.06);
          if (au._gate && au._gate('bldgDown', 300)) { au._tone({ type: 'sine', freq: 64, freqTo: 22, dur: 0.8, gain: 0.8 }); au._noise({ type: 'lowpass', freq: 480, freqTo: 70, dur: 0.7, gain: 0.62 }); }
          break;
        }
        case 'buildingsRestored': {
          for (const i of (ev.indices || [])) this.stageInfo?.setBuildingDestroyed?.(i, false);
          break;
        }
        case 'doctorCalled': ui.infoPopup(ev.x, 1.7, ev.z, '👨‍⚕️ 의사 출동!', 'info'); break;
        // ═══════════ v9: 총 버리기 · 더미 총격 · 공룡 HP/피격/사망 · 랩터 할퀴기 · 거인 · 난투 ═══════════
        case 'weaponDrop': {
          if (au._gate && au._gate('wDrop', 120)) au.thud(7);
          break;
        }
        case 'weaponPickup': {
          const wp = WEAPON_BY_ID[ev.weaponId];
          ui.toast(`🔫 더미가 ${wp ? wp.emoji + ' ' + wp.name : '총'}을(를) 주웠어요!`);
          ui.infoPopup(ev.x, 1.7, ev.z, `🔫 ${wp ? wp.name : '총'} 획득!`, 'info');
          if (au._gate && au._gate('wPick', 150)) au.equip();
          break;
        }
        case 'weaponPickupPlayer': {
          const wp = WEAPON_BY_ID[ev.weaponId];
          ui.toast(`🔫 ${wp ? wp.emoji + ' ' + wp.name : '총'}을(를) 다시 주웠어요!`);
          if (wp && this.save.equipped.includes(ev.weaponId)) {
            const idx = this.save.equipped.indexOf(ev.weaponId);
            this._applySlot(idx, true);
            if (ui) ui.refreshAll();
          }
          au.equip();
          break;
        }
        case 'dummyShot': {
          vfx.tracer({ x: ev.fx, y: ev.fy, z: ev.fz }, { x: ev.tx, y: ev.ty, z: ev.tz }, ev.hit ? 0xffd28a : 0xfff0c8, 0.06, 1.0);
          vfx.flash({ x: ev.fx, y: ev.fy, z: ev.fz }, { star: true, color: 0xffe2a0, from: 0.22, to: 1.0, dur: 0.07 });
          if (au._gate && au._gate('dummyShot', 80)) au._noise({ type: 'bandpass', freq: 780, freqTo: 240, q: 0.9, dur: 0.09, gain: 0.16 });
          break;
        }
        case 'dinoHit': {
          const p = { x: ev.x, y: ev.y, z: ev.z };
          const src = ev.source || 'hit';
          if (!['burn', 'flame', 'taser', 'freeze'].includes(src)) {
            vfx.impact(p, { x: 0, y: 0.25, z: 1 }, { power: 0.95, palette: [0.86, 0.36, 0.22], debris: true, debrisColors: [0x7a4a32, 0xa86a4a, 0x4a2c1e] });
            ui.damage(p.x, p.y + 0.5, p.z, ev.dealt, { crit: ev.crit, source: src, id: 'd' + ev.id });
          }
          if (['gun', 'ar', 'railgun', 'sniper', 'smg', 'minigun', 'dummyGun'].includes(src)) au.bulletHit({ power: src === 'sniper' ? 1.0 : 0.55 });
          else if (au._gate && au._gate('dinoHurt', 110)) au.thud(9);
          break;
        }
        case 'dinoDown': {
          const p = { x: ev.x, y: 1.0 * (ev.scale || 1), z: ev.z };
          vfx.ring({ x: ev.x, y: 0.08, z: ev.z }, { floor: true, color: 0xffc27a, from: 0.5, to: 5.5 * (ev.scale || 1), dur: 0.65, ease: 2.2 });
          vfx.flash(p, { star: true, color: 0xffe2b0, from: 0.5, to: 4.2 * (ev.scale || 1), dur: 0.3 });
          au.explosion(0.6);
          this.slowmo = Math.max(this.slowmo, 0.3);
          this.addShake(0.7);
          ui.toast(`🦖 ${ev.name} 격파!`);
          ui.infoPopup(p.x, p.y + 1.6 * (ev.scale || 1), p.z, `💀 ${ev.name} 격파!`, 'big');
          break;
        }
        case 'dinoBite': {
          if (au._gate && au._gate('dinoBite', 260)) {
            au._noise({ type: 'bandpass', freq: 420, freqTo: 160, q: 1.1, dur: 0.2, gain: 0.46 });
            au._tone({ type: 'sine', freq: 92, freqTo: 42, dur: 0.22, gain: 0.5 });
          }
          this.addShake(0.2);
          break;
        }
        case 'dinoSwallow': {
          if (au._gate && au._gate('dinoSwallow', 300)) { au._tone({ type: 'sine', freq: 120, freqTo: 48, dur: 0.26, gain: 0.55 }); au._noise({ type: 'lowpass', freq: 300, freqTo: 110, dur: 0.2, gain: 0.3 }); }
          ui.infoPopup(ev.x, ev.y + 1.0 * (ev.scale || 1), ev.z, '꿀꺽!', 'info');
          break;
        }
        case 'preyStruggle': {
          if (au._gate && au._gate('preyStruggle', 320)) au._noise({ type: 'bandpass', freq: 520, freqTo: 300, q: 1.5, dur: 0.08, gain: 0.14 });
          break;
        }
        case 'raptorSlash': {
          const p = { x: ev.x, y: ev.y, z: ev.z };
          vfx.swingArc(p, 0, { color: 0xffd9c0, r0: 0.5, r1: 2.4, dur: 0.18, tilt: 0.5, peak: 0.85 });
          if (au._gate && au._gate('raptorSlash', 160)) au.swing('katana');
          if (ev.hit) { vfx.burst(p, { count: 6, speed: 3.4, c0: [1, 0.9, 0.8], c1: [1, 0.55, 0.3], life: 0.3, size: 0.08, sizeEnd: 0.01, gravity: 6, drag: 1.6, pool: 'sparks', jitter: 0.3 }); if (au._gate && au._gate('raptorHit', 120)) au.bat(); }
          break;
        }
        case 'brawlHit': {
          const p = { x: ev.x, y: ev.y, z: ev.z };
          vfx.impact(p, { x: 0, y: 0.2, z: 1 }, { power: 0.42, palette: [1, 0.9, 0.7], debris: false });
          if (au._gate && au._gate('brawlHit', 90)) au.punch();
          break;
        }
        case 'giantSpawn': {
          ui.infoPopup(ev.x, 4.2, ev.z, '🗿 거인 등장!!', 'big');
          break;
        }
        case 'giantGone': break;
        // v11: 거대 고양이 · 거대 개 — 소환·물기·씹기·삼키기·발소리·울음소리·피격·쓰러짐
        case 'petSpawn': {
          ui.infoPopup(ev.x, 14.5, ev.z, ev.kind === 'cat' ? '🐱 거대 고양이 등장!!' : '🐶 거대 개 등장!!', 'big');
          break;
        }
        case 'petGrab': {
          if (au._gate && au._gate('petGrab', 260)) { au._noise({ type: 'lowpass', freq: 220, freqTo: 70, dur: 0.28, gain: 0.42 }); au._tone({ type: 'sine', freq: 78, freqTo: 36, dur: 0.3, gain: 0.5 }); }
          vfx.burst({ x: ev.x, y: 2.2, z: ev.z }, { count: 8, speed: 3.2, c0: [0.86, 0.82, 0.74], c1: [0.62, 0.58, 0.52], life: 0.5, size: 0.5, sizeEnd: 1.6, gravity: -0.3, drag: 2.2, alpha: 0.3, pool: 'smoke', jitter: 1.4 });
          break;
        }
        case 'petBite': {
          au.petChomp();
          this.addShake(0.22);
          break;
        }
        case 'petChew': {
          au.petChew(ev.kind);
          break;
        }
        case 'petSwallow': {
          au.petGulp();
          ui.infoPopup(ev.x, (ev.y || 9) + 2, ev.z, '꿀꺽!', 'info');
          break;
        }
        case 'petStep': {
          const pl = this.sandbox.player;
          const pd = Math.hypot(ev.x - pl.x, ev.z - pl.z);
          if (pd < 110) { this.addShake(Math.max(0, 0.2 * (1 - pd / 110))); au.petStep(); }
          break;
        }
        case 'petVoice': {
          const pl = this.sandbox.player;
          if (Math.hypot(ev.x - pl.x, ev.z - pl.z) < 120) { if (ev.kind === 'cat') au.petMeow(); else au.petBark(); }
          break;
        }
        case 'petHurt': {
          if (au._gate && au._gate('petHurt', 110)) { au._noise({ type: 'lowpass', freq: 360, freqTo: 110, dur: 0.16, gain: 0.34 }); au._tone({ type: 'sine', freq: 96, freqTo: 48, dur: 0.2, gain: 0.4 }); }
          break;
        }
        case 'petDown': {
          ui.infoPopup(ev.x, 12, ev.z, ev.kind === 'cat' ? '🐱 거대 고양이 쓰러짐!' : '🐶 거대 개 쓰러짐!', 'big');
          if (this.ui) this.ui.toast(`💥 ${ev.name || (ev.kind === 'cat' ? '거대 고양이' : '거대 개')} KO!`);
          this.addShake(0.5);
          break;
        }
        case 'petGone': break;
        // ═══════════ v13: 💛 언더테일 캐릭터 — 소환·시전·스킬 12종·피격·격파·제거 ═══════════
        case 'utSpawn': {
          const def = UT_BY_ID[ev.charId];
          if (def) {
            this.utFx.summon(ev, def, vfx);
            ui.infoPopup(ev.x, 2.7, ev.z, `${def.emoji} ${def.name}`, 'big');
          }
          break;
        }
        case 'utCast': {
          const def = UT_BY_ID[ev.charId];
          if (def) { this.utFx.cast(ev, def, vfx); if (au._gate && au._gate('utCast', 110)) au.utCast(); }
          break;
        }
        // v15: 보스 변신·페이즈 각성 — 샌즈 2/3페이즈 · 불사의 언다인 (충격파·오라·이름표/외형 갱신은 UtCharView 가 ph 로 처리)
        case 'utPhase': {
          const def = UT_BY_ID[ev.charId];
          if (def) this.utFx.phaseAwaken(ev, def, vfx);
          au.utSkill(def ? def.skill.sound : 'utBlaster');
          this.addShake(0.55); this.slowmo = Math.max(this.slowmo, 0.22); this.fovKick = Math.max(this.fovKick, 3.5);
          const msg = ev.charId === 'sans' ? (ev.phase >= 3 ? '💀 샌즈 — 3페이즈 각성! 가스터의 힘이 깃든다' : '💀 샌즈 — 2페이즈 각성!') : ev.charId === 'undyne' ? '🐟 불사의 언다인 각성! 결의가 빛난다' : `✨ ${ev.name} 각성!`;
          ui.infoPopup(ev.x, 3.0, ev.z, ev.name || msg, 'big');
          ui.toast(msg);
          if (this.ui && this.ui.refreshUtPanel) this.ui.refreshUtPanel();
          break;
        }
        // v15: 기본 평타 — 작은 무기 궤적/투사체 이펙트와 가벼운 효과음 (스킬 연출·사운드와 분리)
        case 'utBasic': {
          const def = UT_BY_ID[ev.charId];
          if (def) this.utFx.basic(ev, def, vfx);
          if (au._gate && au._gate('utBasicSnd', 75)) au.utHurt();
          break;
        }
        case 'utBasicHit': {
          const def = UT_BY_ID[ev.charId];
          if (def) this.utFx.basicHit(ev, def, vfx);
          if ((ev.hits || 0) > 0 && au._gate && au._gate('utBasicHitSnd', 95)) au.utHurt();
          break;
        }
        case 'utSkill': {
          const def = UT_BY_ID[ev.charId];
          if (def) this.utFx.skill(ev, def, vfx);
          au.utSkill(ev.sound);
          const heavy = ev.charId === 'gaster' || ev.charId === 'asgore' || ev.charId === 'chara' || ev.charId === 'asriel';
          this.addShake(heavy ? 0.42 : 0.24);
          if ((ev.hits || 0) > 0) this.hitstop = Math.max(this.hitstop, 0.02);
          if (heavy) this.fovKick = Math.max(this.fovKick, 2.2);
          break;
        }
        case 'utHurt': {
          const p = { x: ev.x, y: ev.y + 0.2, z: ev.z };
          const src = ev.source || 'hit';
          const quiet = ['flame', 'taser', 'freeze'].includes(src);
          if (!quiet) {
            vfx.burst(p, { count: 8, speed: 5, c0: [1, 0.9, 0.6], c1: [1, 0.5, 0.2], life: 0.26, size: 0.08, sizeEnd: 0.01, gravity: 6, drag: 2, pool: 'sparks', jitter: 0.3 });
            ui.damage(p.x, p.y + 0.5, p.z, ev.dealt, { crit: ev.crit, source: src, id: 'ut' + ev.id });
          }
          if (['gun', 'ar', 'railgun', 'sniper', 'smg', 'minigun'].includes(src)) au.bulletHit({ power: src === 'sniper' ? 1.0 : 0.5 });
          else if (!quiet && au._gate && au._gate('utHurt', 70)) au.utHurt();
          break;
        }
        case 'utDown': {
          const p = { x: ev.x, y: 1.2, z: ev.z };
          vfx.ring({ x: ev.x, y: 0.07, z: ev.z }, { floor: true, color: 0xffd27a, from: 0.5, to: 5.0, dur: 0.6, ease: 2.2 });
          vfx.flash(p, { star: true, color: 0xffe9b0, from: 0.6, to: 3.6, dur: 0.3 });
          vfx.burst(p, { count: 18, speed: 7, c0: [1, 0.86, 0.5], c1: [1, 0.4, 0.15], life: 0.5, size: 0.11, sizeEnd: 0.01, gravity: 3, drag: 1.8, pool: 'sparks', jitter: 0.7 });
          au.utDown();
          this.addShake(0.5); this.slowmo = Math.max(this.slowmo, 0.16);
          ui.infoPopup(p.x, 2.4, p.z, `💀 ${ev.name} 격파!`, 'big');
          ui.toast(`💛 ${ev.name} 격파!`);
          if (this.ui && this.ui.refreshUtPanel) this.ui.refreshUtPanel();
          break;
        }
        case 'utGone': {
          if (ev.x !== undefined && ev.z !== undefined) {
            vfx.burst({ x: ev.x, y: 1.0, z: ev.z }, { count: ev.clear ? 10 : 6, speed: 3.0, c0: [1, 0.86, 0.5], c1: [1, 0.55, 0.25], life: 0.5, size: 0.12, sizeEnd: 0.02, gravity: -1.2, drag: 1.8, pool: 'soft', jitter: 0.7 });
            if (ev.clear) vfx.ring({ x: ev.x, y: 0.07, z: ev.z }, { floor: true, color: 0xffd27a, from: 0.4, to: 2.0, dur: 0.34, ease: 2.2 });
          }
          if (this.ui && this.ui.refreshUtPanel) this.ui.refreshUtPanel();
          break;
        }
        case 'utFrozen': {
          vfx.ring({ x: ev.x, y: ev.y, z: ev.z }, { billboard: true, color: 0x8fe6ff, from: 0.3, to: 1.6, dur: 0.3 });
          au.utFrozen();
          break;
        }
        case 'brawlToggle': break;
        case 'blast': case 'comboEnd': case 'flee': case 'wakeup': case 'reviveAll': case 'skin': case 'stage': break;
      }
    }
  }

  // ── 토네이도 시각 효과 ────────────────────────────────────────
  startTornadoFx(x, z, radius, duration) {
    this.disposeTornadoFx();
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const shells = [];
    const cols = [0xe8eef4, 0xc2d0dc, 0xa7b9c9, 0xd5dfe8];
    for (let i = 0; i < 4; i++) {
      const h = 3.4 + i * 1.4;
      const geo = new THREE.CylinderGeometry(radius * (0.38 + i * 0.16), 0.55 + i * 0.55, h, 20, 1, true);
      const mat = new THREE.MeshBasicMaterial({ color: cols[i], transparent: true, opacity: 0.34 - i * 0.045, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(geo, mat); m.position.y = 1.7 + i * 1.9; m.renderOrder = 10; g.add(m); shells.push(m);
    }
    const base = new THREE.Mesh(new THREE.RingGeometry(radius * 0.55, radius * 1.22, 36), new THREE.MeshBasicMaterial({ color: 0xe9f0f6, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }));
    base.rotation.x = -Math.PI / 2; base.position.y = 0.06; g.add(base);
    this.scene.add(g);
    this.tornado = { g, shells, base, radius, t: 0, dur: duration, x, z, spawnT: 0 };
  }
  disposeTornadoFx() {
    if (!this.tornado) return;
    const g = this.tornado.g;
    this.scene.remove(g);
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.tornado = null;
  }
  updateTornadoFx(realDt) {
    const T = this.tornado; if (!T) return;
    T.t += realDt;
    const f = this.sandbox.fields[0];
    if (f) { T.x = f.x; T.z = f.z; T.g.position.x = f.x; T.g.position.z = f.z; }
    for (let i = 0; i < T.shells.length; i++) {
      T.shells[i].rotation.y += realDt * (3.2 + i * 1.15);
      const s = 1 + Math.sin(this.time * 5 + i) * 0.05;
      T.shells[i].scale.set(s, 1, s);
    }
    T.base.rotation.z += realDt * 2.6;
    T.spawnT -= realDt;
    if (T.spawnT <= 0) {
      T.spawnT = 0.04;
      const a0 = Math.random() * Math.PI * 2, rad = T.radius * (0.2 + Math.random() * 0.85);
      const px = T.x + Math.cos(a0) * rad, pz = T.z + Math.sin(a0) * rad;
      const isLeaf = Math.random() < 0.4;
      if (isLeaf) {
        this.vfx.sparks.spawn({ x: px, y: 0.3 + Math.random() * 5.5, z: pz, vx: -Math.sin(a0) * 9 + Math.cos(a0) * 3, vy: 3.5 + Math.random() * 4, vz: Math.cos(a0) * 9 + Math.sin(a0) * 3, life: 0.9 + Math.random() * 0.5, s0: 0.16, s1: 0.03, c0: [0.5, 0.82, 0.35], c1: [0.32, 0.58, 0.22], gravity: -1.5, drag: 0.4, pool: 'sparks' });
      } else {
        this.vfx.smoke.spawn({ x: px, y: 0.2 + Math.random() * 4.5, z: pz, vx: -Math.sin(a0) * 8 + Math.cos(a0) * 2.5, vy: 2.5 + Math.random() * 3, vz: Math.cos(a0) * 8 + Math.sin(a0) * 2.5, life: 0.9 + Math.random() * 0.5, s0: 0.3, s1: 1.1, c0: [0.86, 0.88, 0.9], c1: [0.7, 0.72, 0.75], gravity: -1.2, drag: 0.5, alpha: 0.4, pool: 'smoke' });
      }
    }
    if (T.t >= T.dur) this.disposeTornadoFx();
  }

  // ── 플레이어 포즈 / 손 무기 ───────────────────────────────────
  attackPose(type, k) {
    const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
    const hit = (a = 0.12, b = 0.5) => (k < a ? 0 : k < b ? ease((k - a) / (b - a)) : 1 - ease((k - b) / (1 - b)));
    // 키프레임 트랙: [[t0, v0], [t1, v1], ...] — 구간마다 부드럽게 보건·되돌림
    const track = (keys) => {
      if (k <= keys[0][0]) return keys[0][1];
      for (let i = 0; i < keys.length - 1; i++) {
        const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
        if (k <= t1) return v0 + (v1 - v0) * ease(clamp((k - t0) / Math.max(1e-4, t1 - t0), 0, 1));
      }
      return keys[keys.length - 1][1];
    };
    switch (type) {
      case 'punch': {
        // 백스윙 → 빠른 잽 → 회수 (타격 타이밍 k≈0.21)
        return {
          armR: { swing: track([[0, 0.18], [0.09, -0.38], [0.22, 1.54], [0.5, 1.46], [1, 0.18]]), spread: track([[0, 0.34], [0.09, 0.42], [0.22, 0.08], [1, 0.34]]), bend: track([[0, 1.35], [0.09, 1.62], [0.22, 0.04], [0.5, 0.12], [1, 1.35]]) },
          armL: { swing: track([[0, 0.15], [0.22, -0.25], [1, 0.15]]), spread: 0.32, bend: track([[0, 0.8], [0.22, 1.05], [1, 0.8]]) },
          lean: track([[0, 0], [0.09, -0.07], [0.22, 0.17], [0.55, 0.08], [1, 0]]),
        };
      }
      case 'hammer': {
        // 두 손으로 크게 위로 치켜올렸다가(백스윙 k≈0.22) → 힘차게 내려치기(타격 k≈0.33) → 팔로우 → 복귀
        const swR = track([[0, 0.3], [0.22, -2.25], [0.33, 1.36], [0.5, 1.5], [1, 0.3]]);
        const swL = track([[0, 0.26], [0.22, -2.1], [0.33, 1.26], [0.5, 1.4], [1, 0.26]]);
        const bdR = track([[0, 0.5], [0.22, 0.22], [0.33, 0.1], [0.5, 0.2], [1, 0.5]]);
        const bdL = track([[0, 0.5], [0.22, 0.26], [0.33, 0.16], [0.5, 0.24], [1, 0.5]]);
        const spR = track([[0, 0.3], [0.22, 0.12], [0.33, 0.16], [1, 0.3]]);
        const spL = track([[0, 0.34], [0.22, 0.2], [0.33, 0.24], [1, 0.34]]);
        return {
          armR: { swing: swR, spread: spR, bend: bdR },
          armL: { swing: swL, spread: spL, bend: bdL },
          lean: track([[0, 0], [0.22, -0.08], [0.33, 0.3], [0.5, 0.36], [1, 0]]),
        };
      }
      case 'bat': {
        // 오른쪽 뒤로 뺐다가(백스윙 k≈0.14) → 빠른 가로 풀스윙(타격 k≈0.30) → 팔로우 스루 → 복귀
        return {
          armR: {
            swing: track([[0, 0.25], [0.13, 0.5], [0.29, 0.86], [0.5, 0.8], [1, 0.25]]),
            spread: track([[0, 0.5], [0.13, 1.45], [0.29, -0.62], [0.5, -1.35], [1, 0.5]]),
            bend: track([[0, 0.5], [0.13, 0.25], [0.29, 0.1], [0.5, 0.22], [1, 0.5]]),
          },
          armL: { swing: track([[0, 0.2], [0.14, -0.1], [0.3, 0.8], [0.52, 0.55], [1, 0.2]]), spread: track([[0, 0.3], [0.14, 0.56], [0.3, 0.3], [1, 0.3]]), bend: track([[0, 0.3], [0.3, 0.56], [1, 0.3]]) },
          lean: track([[0, 0], [0.14, -0.09], [0.3, 0.16], [0.52, 0.1], [1, 0]]),
        };
      }
      case 'katana': {
        // 빠르고 날렵한 대각 베기 — 방향은 slashDir 로 좌우 번갈아 (타격 k≈0.21)
        const d = this.slashDir || 1;
        return {
          armR: {
            swing: track([[0, 0.34], [0.1, 0.6], [0.21, 0.82], [0.4, 0.78], [1, 0.34]]),
            spread: track([[0, 0.46 * d], [0.1, 1.22 * d], [0.21, -0.62 * d], [0.4, -1.05 * d], [1, 0.46 * d]]),
            bend: track([[0, 0.56], [0.1, 0.42], [0.21, 0.12], [0.4, 0.28], [1, 0.56]]),
          },
          armL: { swing: track([[0, 0.24], [0.1, 0.04], [0.21, 0.72], [0.4, 0.6], [1, 0.24]]), spread: 0.46, bend: track([[0, 0.5], [0.21, 0.6], [1, 0.5]]) },
          lean: track([[0, 0], [0.1, -0.07], [0.21, 0.15], [0.4, 0.1], [1, 0]]),
        };
      }
      case 'chainsaw': {
        // 전기톱으로 갈아댈 때의 잔근 거림 포즈 — 양손으로 앞에 내민 자세
        const vib = Math.sin(k * 42) * 0.02;
        return {
          armR: { swing: 1.22 + vib, spread: 0.14, bend: 0.42 }, armL: { swing: 1.18 - vib, spread: 0.22, bend: 0.5 },
          lean: 0.08 + Math.sin(k * 26) * 0.012,
        };
      }
      case 'adsRecoil': {
        // 조준(ADS) 중 반동: 팔·총은 거의 고정 — 위로 젖혀지지 않고 아주 미세한 뒤쪽 킥백만 (시선 상승은 카메라 pitch 반동이 담당)
        const r = Math.pow(1 - clamp(k / 0.5, 0, 1), 2.0);
        return {
          armR: { swing: 1.38 - r * 0.022, spread: 0.14, bend: 0.34 + r * 0.02 },
          armL: { swing: 1.42 - r * 0.022, spread: 0.22, bend: 0.5 + r * 0.02 },
          lean: -r * 0.012,
        };
      }
      case 'recoil': {
        // 발사 순간 팔·총이 위로 '확' 젖혀지는 머즐 플립 + 탄력 있게 제자리 복귀 (연사 시 매 발마다 새로 튕김)
        return {
          armR: {
            swing: track([[0, 1.32], [0.14, 1.94], [0.42, 1.22], [0.68, 1.35], [1, 1.3]]),
            spread: track([[0, 0.16], [0.14, 0.26], [0.5, 0.14], [1, 0.16]]),
            bend: track([[0, 0.34], [0.14, 0.76], [0.45, 0.28], [0.68, 0.36], [1, 0.34]]),
          },
          armL: {
            swing: track([[0, 1.26], [0.16, 1.8], [0.45, 1.22], [0.68, 1.28], [1, 1.26]]),
            spread: 0.22,
            bend: track([[0, 0.5], [0.16, 0.8], [0.45, 0.46], [1, 0.5]]),
          },
          lean: track([[0, 0], [0.14, -0.17], [0.5, 0.035], [1, 0]]),
        };
      }
      case 'hold': { const e = hit(0.1, 0.5); return { armL: { swing: lerp(0.3, 1.2, e), spread: 0.2, bend: 0.45 }, armR: { swing: lerp(0.3, 1.25, e), spread: 0.14, bend: 0.38 }, lean: 0.05 }; }
      case 'throw': { let s; if (k < 0.35) s = lerp(0.4, -2.1, ease(k / 0.35)); else s = lerp(-2.1, 1.45, ease(Math.min(1, (k - 0.35) / 0.45))); return { armR: { swing: s, spread: 0.3, bend: k < 0.35 ? 0.9 : 0.15 }, armL: { swing: 0.9, spread: 0.3, bend: 0.5 }, lean: k < 0.35 ? -0.08 : 0.2 }; }
      case 'place': { const e = hit(0.15, 0.5); return { armR: { swing: lerp(0.4, 0.55, e), spread: 0.2, bend: 0.25 }, armL: { swing: lerp(0.4, 0.55, e), spread: 0.2, bend: 0.25 }, lean: 0.42 * e }; }
      case 'cast': { const e = hit(0.12, 0.45); return { armR: { swing: lerp(0.5, 1.75, e), spread: 0.28, bend: 0.12 }, armL: { swing: lerp(0.4, 1.55, e), spread: 0.3, bend: 0.2 }, lean: -0.05 + 0.1 * e }; }
      case 'heal': { const e = hit(0.12, 0.5); return { armR: { swing: lerp(0.6, 1.15, e), spread: 0.2, bend: 0.85 }, armL: { swing: lerp(0.5, 1.05, e), spread: 0.28, bend: 0.8 }, lean: 0.08 * e }; }
      case 'push': { const e = hit(0.06, 0.36); return { armL: { swing: lerp(0.5, 1.5, e), spread: 0.12, bend: lerp(0.9, 0.05, e) }, armR: { swing: lerp(0.5, 1.5, e), spread: 0.12, bend: lerp(0.9, 0.05, e) }, lean: 0.16 * e }; }
      case 'reach': { const e = hit(0.08, 0.44); return { armR: { swing: lerp(0.3, 1.4, e), spread: lerp(0.35, 0.12, e), bend: lerp(0.8, 0.12, e) }, lean: 0.08 * e }; }
      default: return {};
    }
  }

  // ══════════════════ v12: 히어로 알약 변신 · 전용 스킬 6종 ══════════════════
  _heroFwdDir() { const yaw = this.camFaceYaw(); return { x: Math.sin(yaw), z: Math.cos(yaw) }; }
  setHeroMode(on) {
    const sb = this.sandbox; on = !!on;
    if (sb.hero.on === on) return sb.hero.on;
    sb.setHero(on);
    this.audio.ensure();
    const pl = sb.player;
    if (on) {
      this.heroVis.transformT = HERO.transformDur;
      this.heroVis.pose = 'transform';
      this.heroFx.setOn(true);
      // 변신 포즈와 함께 오라 버스트 + 묵직한 저음
      this.vfx.ring({ x: pl.x, y: 0.08, z: pl.z }, { floor: true, color: 0xffc24a, from: 0.4, to: 6.5, dur: 0.6, ease: 2.2 });
      this.vfx.ring({ x: pl.x, y: pl.y + 1.1, z: pl.z }, { billboard: true, color: 0xff6a3c, from: 0.4, to: 4.2, dur: 0.5, ease: 2.2 });
      this.vfx.flash({ x: pl.x, y: pl.y + 1.3, z: pl.z }, { star: true, color: 0xffe2a0, from: 0.6, to: 4.5, dur: 0.42 });
      this.vfx.burst({ x: pl.x, y: pl.y + 1.1, z: pl.z }, { count: 26, speed: 6.5, c0: [1, 0.85, 0.45], c1: [1, 0.35, 0.12], life: 0.6, size: 0.12, sizeEnd: 0.02, gravity: -1.4, drag: 1.6, pool: 'sparks', jitter: 0.5 });
      this.vfx.lightFlash({ x: pl.x, y: pl.y + 1.4, z: pl.z }, { color: 0xffb050, intensity: 60, dur: 0.5, distance: 16 });
      this.addShake(0.5);
      if (this.audio._gate && this.audio._gate('heroTransform', 400)) {
        this.audio._tone({ type: 'sawtooth', freq: 58, freqTo: 120, dur: 0.55, gain: 0.4, lp: 420, attack: 0.08 });
        this.audio._tone({ type: 'sine', freq: 46, freqTo: 30, dur: 0.6, gain: 0.55 });
        this.audio._noise({ type: 'lowpass', freq: 260, freqTo: 900, dur: 0.5, gain: 0.3, attack: 0.1 });
      }
      if (this.ui) this.ui.toast('💊 히어로 변신!! 전용 스킬 6종이 열렸어요 (Z·X·C·F·R·T / 히어로 스킬 바)');
    } else {
      this.heroVis.transformT = 0; this.heroVis.pose = 'normal';
      this.heroVis.laserOn = false; this.heroVis.flyUpBtn = false; this.heroVis.flyDownBtn = false;
      this.heroFx.setOn(false);
      this._stopHeroLaserFx();
      this.vfx.burst({ x: pl.x, y: pl.y + 1.0, z: pl.z }, { count: 14, speed: 3.2, c0: [1, 0.8, 0.45], c1: [0.6, 0.5, 0.4], life: 0.5, size: 0.1, sizeEnd: 0.01, gravity: -1, drag: 2, pool: 'smoke', alpha: 0.3 });
      if (this.audio._gate && this.audio._gate('heroOff', 300)) { this.audio._tone({ type: 'sine', freq: 90, freqTo: 40, dur: 0.4, gain: 0.4 }); this.audio._noise({ type: 'lowpass', freq: 420, freqTo: 120, dur: 0.32, gain: 0.24 }); }
      if (this.ui) this.ui.toast('🧪 일반 모습으로 돌아왔어요');
    }
    if (this.ui) { this.ui.refreshHeroBar?.(); this.ui.refreshToolbar?.(); }
    this.dirty = true;
    return sb.hero.on;
  }
  useHeroSkill(id) {
    const sb = this.sandbox; if (!sb.hero.on) return { ok: false, reason: 'off' };
    if (id === 'heroLaser') return this.heroSkillDown(id);
    if (id === 'heroFlyUp' || id === 'heroFlyDown') return this.heroSkillDown(id);
    const dir = this._heroFwdDir();
    this.playerFacing = Math.atan2(dir.x, dir.z);
    const res = sb.heroCast(id, dir);
    if (!res.ok) {
      if (res.reason === 'cd' && this.ui && id !== 'heroPunch') this.ui.toast(`⏳ ${HERO_SKILL_BY_ID[id].name} 쿨타임 ${res.cd.toFixed(1)}초`);
      return res;
    }
    if (id === 'heroFly' && this.ui) this.ui.refreshHeroBar?.();
    return res;
  }
  heroSkillDown(id) {
    const sb = this.sandbox; if (!sb.hero.on) return;
    this.audio.ensure();
    if (id === 'heroLaser') {
      this.playerFacing = this.camFaceYaw();
      if (sb.setHeroLaser(true)) this.heroVis.laserOn = true;
      return;
    }
    if (id === 'heroFlyUp') { this.heroVis.flyUpBtn = true; sb.setHeroFlyInput(true, this.heroVis.flyDownBtn); return; }
    if (id === 'heroFlyDown') { this.heroVis.flyDownBtn = true; sb.setHeroFlyInput(this.heroVis.flyUpBtn, true); return; }
    this.useHeroSkill(id);
  }
  heroSkillUp(id) {
    const sb = this.sandbox;
    if (id === 'heroLaser') { sb.setHeroLaser(false); this.heroVis.laserOn = false; this._stopHeroLaserFx(); return; }
    if (id === 'heroFlyUp') { this.heroVis.flyUpBtn = false; sb.setHeroFlyInput(false, this.heroVis.flyDownBtn); return; }
    if (id === 'heroFlyDown') { this.heroVis.flyDownBtn = false; sb.setHeroFlyInput(this.heroVis.flyUpBtn, false); return; }
  }
  _stopHeroLaserFx() {
    this.vfx.setBeam(0, null); this.vfx.setBeam(1, null);
    this.heroVis.laserBeams = false; this.heroVis.laserEnd = null;
  }
  _updateHeroLaser(realDt) {
    const sb = this.sandbox, h = sb.hero;
    if (!h.laserOn) { if (this.heroVis.laserBeams) this._stopHeroLaserFx(); return; }
    const pl = sb.player;
    const aim = this.aimInfo || this.computeAim();
    // 눈 위치(좌·우) → 조준 지점 방향으로 두 줄기 레이저
    const eL = this.heroFx.eyeL, eR = this.heroFx.eyeR;
    const mid = { x: (eL.x + eR.x) * 0.5, y: (eL.y + eR.y) * 0.5, z: (eL.z + eR.z) * 0.5 };
    const tp = (aim && aim.point) ? aim.point : { x: mid.x + this.camFwd.x * 30, y: mid.y + this.camFwd.y * 30, z: mid.z + this.camFwd.z * 30 };
    let dx = tp.x - mid.x, dy = tp.y - mid.y, dz = tp.z - mid.z; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const res = sb.heroLaserTick(mid, { x: dx, y: dy, z: dz }, realDt);
    if (!res || !res.end) return;
    const end = res.end;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 42);
    this.vfx.setBeam(0, eL, end, 0.085 + pulse * 0.03, 0xff5a1e, 0.95);
    this.vfx.setBeam(1, eR, end, 0.085 + pulse * 0.03, 0xff5a1e, 0.95);
    this.vfx.tracer(eL, end, 0xffd27a, 0.05, 2.0);
    this.vfx.tracer(eR, end, 0xffd27a, 0.05, 2.0);
    this.heroVis.laserBeams = true; this.heroVis.laserEnd = { x: end.x, y: end.y, z: end.z };
    this.vfx.lightFlash(mid, { color: 0xff6a2a, intensity: 14, dur: 0.1, distance: 8 });
  }
  // 히어로 전용 전신 포즈 — 실제 적용된 자세 이름은 heroVis.pose / QA에서 확인
  _heroPose(realDt) {
    const sb = this.sandbox, hero = sb.hero, hv = this.heroVis;
    const ease = (x) => { x = clamp(x, 0, 1); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
    const L = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
    // ① 변신: 가슴 펴고 양팔 벌려 살짝 떠오르는 히어로 착지/변신 포즈
    if (hv.transformT > 0) {
      hv.transformT = Math.max(0, hv.transformT - realDt);
      const k = 1 - hv.transformT / HERO.transformDur;
      const lift = Math.sin(Math.min(1, k / 0.78) * Math.PI) * 0.62;
      const out = ease(Math.min(1, k / 0.35));
      return { pose: 'transform', yOff: lift, leanAdd: -0.16 * out, headUp: 0.05 * out, armL: { swing: L(0.1, 0.42, out), spread: L(0.35, 1.32, out), bend: L(0.5, 0.28, out) }, armR: { swing: L(0.1, 0.42, out), spread: L(0.35, 1.32, out), bend: L(0.5, 0.28, out) }, legL: { thigh: 0.02, knee: 0.08 }, legR: { thigh: -0.02, knee: 0.08 }, walk: 0, run: 0 };
    }
    const act = hero.action;
    if (act === 'heroPunch') {
      const sk = HERO_SKILL_BY_ID.heroPunch; const k = clamp(hero.t / sk.dur, 0, 1);
      // 차징: 허리 비틀어 오른팔을 뒤로 크게 젖힘 → 강타: 전신 체중 실어 팔로우 스루
      const wind = k < 0.42 ? ease(k / 0.42) : Math.max(0, 1 - (k - 0.42) / 0.14);
      const strike = k >= 0.42 ? ease(Math.min(1, (k - 0.42) / 0.22)) : 0;
      const follow = k > 0.72 ? ease((k - 0.72) / 0.28) : 0;
      const sS = strike * (1 - follow * 0.85);
      return {
        pose: k < 0.42 ? 'punchWind' : 'punchStrike',
        bodyYaw: -0.62 * wind + 0.58 * sS, leanAdd: -0.1 * wind + 0.34 * sS, crouch: 0.1 * wind + 0.14 * strike * (1 - follow), headUp: 0.02,
        armR: { swing: L(0.2, -0.62, wind) + 2.35 * sS, spread: L(0.4, 0.92, wind) - 0.86 * strike, bend: L(1.2, 1.72, wind) - 1.7 * sS },
        armL: { swing: L(0.2, 0.95, wind) - 0.55 * strike, spread: 0.42, bend: L(0.5, 1.2, wind) - 0.4 * strike },
        legL: { thigh: 0.42 * (wind * 0.4 + strike), knee: 0.25 + 0.4 * strike }, legR: { thigh: -0.38 * (wind * 0.4 + strike), knee: 0.2 + 0.35 * strike },
        walk: 0, run: 0,
      };
    }
    if (act === 'heroCombo') {
      const sk = HERO_SKILL_BY_ID.heroCombo; const t = hero.t;
      if (t < sk.grabAt) { const w = ease(t / sk.grabAt); return { pose: 'comboGrab', leanAdd: 0.22 * w, armR: { swing: L(0.2, 1.55, w), spread: 0.12, bend: L(0.9, 0.08, w) }, armL: { swing: L(0.2, 1.35, w), spread: 0.3, bend: L(0.9, 0.2, w) }, legL: { thigh: 0.3 * w, knee: 0.3 * w }, legR: { thigh: -0.22 * w, knee: 0.2 * w }, walk: 0, run: 0 }; }
      if (t < sk.riseEnd) return { pose: 'comboRise', leanAdd: 0.04, headUp: 0.06, armR: { swing: 2.95, spread: 0.16, bend: 0.12 }, armL: { swing: 0.7, spread: 0.6, bend: 0.7 }, legL: { thigh: 0.18, knee: 0.55 }, legR: { thigh: -0.22, knee: 0.35 }, walk: 0, run: 0 };
      if (t < sk.smashAt) { const w = ease((t - sk.riseEnd) / 0.16); return { pose: 'comboApex', leanAdd: -0.18 * w, headUp: 0.12 * w, armR: { swing: 2.95, spread: 0.2, bend: 0.1 }, armL: { swing: L(0.7, 2.85, w), spread: L(0.6, 0.24, w), bend: L(0.7, 0.14, w) }, legL: { thigh: 0.3 * w + 0.1, knee: 0.7 * w + 0.2 }, legR: { thigh: 0.1, knee: 0.5 }, walk: 0, run: 0 }; }
      if (t < sk.landAt) { const w = ease((t - sk.smashAt) / 0.16); return { pose: 'comboSmash', leanAdd: 0.55 * w, crouch: 0.18 * w, headUp: -0.04, armR: { swing: L(2.95, 0.85, w), spread: 0.16, bend: L(0.1, 0.05, w) }, armL: { swing: L(2.85, 0.82, w), spread: 0.2, bend: L(0.14, 0.06, w) }, legL: { thigh: -0.25 * w, knee: 0.35 }, legR: { thigh: -0.18 * w, knee: 0.45 }, walk: 0, run: 0 }; }
      const w = ease((t - sk.landAt) / Math.max(0.05, sk.dur - sk.landAt));
      return { pose: 'comboLand', leanAdd: 0.42 * (1 - w), crouch: 0.42 * (1 - w), armR: { swing: L(0.85, 0.2, w), spread: 0.3, bend: L(0.05, 0.5, w) }, armL: { swing: L(0.82, 0.2, w), spread: 0.35, bend: L(0.06, 0.5, w) }, legL: { thigh: 0.42 * (1 - w), knee: 0.85 * (1 - w) + 0.08 }, legR: { thigh: 0.35 * (1 - w), knee: 0.8 * (1 - w) + 0.08 }, walk: 0, run: 0 };
    }
    if (act === 'heroBarrage') {
      // 좌·우 팔이 고속으로 번갈아 뻗어 나가는 난타 모션
      const ph = Math.sin((hero.t * Math.PI * 2) / 0.15); const sw = Math.max(0, ph), sw2 = Math.max(0, -ph);
      return { pose: 'barrage', leanAdd: 0.2 + 0.03 * ph, crouch: 0.08, bodyYaw: ph * 0.22, armR: { swing: 0.95 + sw * 0.66, spread: 0.14, bend: 0.85 - sw * 0.82 }, armL: { swing: 0.95 + sw2 * 0.66, spread: 0.22, bend: 0.85 - sw2 * 0.82 }, legL: { thigh: 0.28, knee: 0.22 }, legR: { thigh: -0.22, knee: 0.18 }, walk: 0, run: 0 };
    }
    if (act === 'heroFinisher') {
      const sk = HERO_SKILL_BY_ID.heroFinisher; const t = hero.t;
      if (t < sk.hitAt) {
        // 깊게 몸을 숙이고 오른주먹을 뒤로 끌어당기는 힘 모으기(charge)
        const w = ease(t / sk.hitAt); const sh = Math.sin(this.time * 46) * 0.02 * w;
        return { pose: 'finisherCharge', crouch: 0.42 * w, leanAdd: 0.46 * w, bodyYaw: -0.78 * w, headUp: 0.06 * w, armR: { swing: L(0.2, -1.05, w) + sh, spread: L(0.4, 1.05, w), bend: L(0.9, 1.95, w) }, armL: { swing: L(0.2, 1.18, w), spread: 0.3, bend: L(0.6, 0.85, w) }, legL: { thigh: 0.55 * w, knee: 0.85 * w }, legR: { thigh: -0.48 * w, knee: 0.9 * w }, walk: 0, run: 0 };
      }
      if (t < sk.hitAt + 0.18) {
        // 순간 정지(hit-stop 느낌) → 전신 뻗어 정면 강타
        const w = ease((t - sk.hitAt) / 0.07);
        return { pose: 'finisherStrike', crouch: L(0.42, 0.16, w), leanAdd: L(0.46, 0.5, w), bodyYaw: L(-0.78, 0.62, w), headUp: 0.02, armR: { swing: L(-1.05, 1.57, w), spread: L(1.05, 0.04, w), bend: L(1.95, 0.02, w) }, armL: { swing: L(1.18, -0.45, w), spread: 0.5, bend: L(0.85, 0.95, w) }, legL: { thigh: 0.55, knee: 0.8 }, legR: { thigh: -0.5, knee: 0.55 }, walk: 0, run: 0 };
      }
      const w = ease((t - sk.hitAt - 0.18) / Math.max(0.05, sk.dur - sk.hitAt - 0.18));
      return { pose: 'finisherHold', crouch: 0.16 * (1 - w), leanAdd: 0.5 * (1 - w), bodyYaw: 0.62 * (1 - w), headUp: 0.02, armR: { swing: L(1.57, 0.25, w), spread: L(0.04, 0.35, w), bend: L(0.02, 0.6, w) }, armL: { swing: L(-0.45, 0.2, w), spread: 0.42, bend: L(0.95, 0.5, w) }, legL: { thigh: 0.55 * (1 - w), knee: 0.8 * (1 - w) + 0.06 }, legR: { thigh: -0.5 * (1 - w), knee: 0.55 * (1 - w) + 0.06 }, walk: 0, run: 0 };
    }
    if (!act && hero.fly) {
      const sp = sb.player.speed;
      if (sp > 0.8) {
        // 슈퍼맨 비행 포즈: 몸을 앞으로 기울이고 한 팔·양팔 앞으로, 다리 뒤로 뻗음 (망토 펄럭임)
        const roll = Math.sin(this.time * 6) * 0.03;
        return { pose: 'flyMove', leanAdd: 1.12, headUp: 0.16, bodyYaw: roll, armR: { swing: 1.66, spread: 0.1, bend: 0.05 }, armL: { swing: 1.58, spread: 0.22, bend: 0.14 }, legL: { thigh: -0.34, knee: 0.06 }, legR: { thigh: -0.26, knee: 0.14 }, walk: 0, run: 0, yOff: 0 };
      }
      // 정지 시 팔짱/호버링 자세
      const bob = Math.sin(this.time * 3.2) * 0.07;
      return { pose: 'flyHover', leanAdd: -0.06, headUp: 0.02 + Math.sin(this.time * 2.2) * 0.02, armR: { swing: 0.95, spread: -0.38, bend: 2.2 }, armL: { swing: 0.92, spread: -0.36, bend: 2.12 }, legL: { thigh: 0.12, knee: 0.35 }, legR: { thigh: 0.05, knee: 0.45 }, walk: 0, run: 0, yOff: bob };
    }
    if (!act && hero.laserOn) {
      // 눈 레이저: 상체를 뒤로 젖히고 고개를 들어 조준 방향을 응시, 양팔을 옆으로 펼쳐 띄우는 자세
      return { pose: 'laser', leanAdd: -0.2, headUp: 0.2, armR: { swing: -0.18, spread: 0.98, bend: 0.82 }, armL: { swing: -0.18, spread: 0.98, bend: 0.82 }, legL: { thigh: 0.16, knee: 0.42 }, legR: { thigh: -0.14, knee: 0.36 }, walk: 0, run: 0 };
    }
    if (!act) {
      // 히어로 기본 자세 — 당당하게 가슴 펴고 양팔 살짝 벌림
      const sp = sb.player.speed; const mv = sp > 0.25;
      return { pose: 'idle', leanAdd: -0.04, armR: { swing: 0.05 + Math.sin(this.walkPhase) * 0.1 * (mv ? 1 : 0), spread: 0.42, bend: 0.42 }, armL: { swing: 0.05 - Math.sin(this.walkPhase) * 0.1 * (mv ? 1 : 0), spread: 0.42, bend: 0.42 }, walk: mv ? clamp(sp / 2.6, 0, 1) : 0, run: mv ? clamp((sp - 2.6) / 2.6, 0, 1) : 0 };
    }
    return null;
  }

  updatePlayerVisual(realDt) {
    const pl = this.sandbox.player;
    // 모델이 표시하는 경우 포즈 리그가 곧 물리 위치 → 플레이어 위치를 리그에 반영
    const sp = pl.speed;
    const moving = sp > 0.25;
    if (moving) {
      const target = Math.atan2(pl.vx, pl.vz);
      this.playerFacing = lerpAngle(this.playerFacing, target, Math.min(1, realDt * 10));
    }
    this.walkPhase += realDt * (moving ? lerp(7.2, 11.0, clamp(sp / 5.2, 0, 1)) : 1.4);
    const walk = moving ? clamp(sp / 2.6, 0, 1) : 0;
    const run = moving ? clamp((sp - 2.6) / 2.6, 0, 1) : 0;
    this._airSmooth += ((pl.onGround ? 0 : 1) - this._airSmooth) * Math.min(1, realDt * 12);
    let armL, armR, leanAdd = 0;
    if (this.playerAnim) {
      const A = this.playerAnim; A.t += realDt;
      const k = clamp(A.t / A.dur, 0, 1);
      if (A.t >= A.dur) this.playerAnim = null;
      const ov = this.attackPose(A.type, k);
      armL = ov.armL; armR = ov.armR; leanAdd = ov.lean || 0;
    } else if (this.grab) {
      armR = { swing: 1.35, spread: 0.2, bend: 0.2 };
    } else if (this.beam) {
      armL = { swing: 1.2, spread: 0.18, bend: 0.42 }; armR = { swing: 1.25, spread: 0.12, bend: 0.36 };
    } else if (this.canAds && this.adsT > 0.02) {
      // 조준 자세: 기본 아이들 팔 자세 → 두 손으로 총을 곧게 드는 자세로 adsT 에 따라 부드럽게 블렌딩 (스냅 없음)
      const t = this.adsT * this.adsT * (3 - 2 * this.adsT);
      const ampA = walk * (0.36 + run * 0.5);
      const restL = -Math.sin(this.walkPhase) * ampA, restR = -Math.sin(this.walkPhase + Math.PI) * ampA;
      armL = { swing: restL + (1.42 - restL) * t, spread: 0.4 + (0.22 - 0.4) * t, bend: 0.24 + (0.5 - 0.24) * t };
      armR = { swing: restR + (1.38 - restR) * t, spread: 0.4 + (0.14 - 0.4) * t, bend: 0.24 + (0.34 - 0.24) * t };
    }
    // v12: 히어로 변신 중에는 전용 전신 포즈(변신·차징·강타·공중 콤보·비행·눈 레이저·난타)를 덮어쓴다
    const hero = this.sandbox.hero;
    const hpse = hero && hero.on ? this._heroPose(realDt) : null;
    if (hpse) {
      if (hpse.armL) armL = hpse.armL;
      if (hpse.armR) armR = hpse.armR;
      leanAdd = hpse.leanAdd || 0;
    }
    writeHumanPose(this.playerRd, {
      x: pl.x, y: pl.y + (hpse ? hpse.yOff || 0 : 0), z: pl.z, yaw: this.playerFacing, phase: this.walkPhase, time: this.time,
      walk: hpse ? hpse.walk : walk, run: hpse ? hpse.run : run, air: this._airSmooth, look: 0, armL, armR, leanAdd,
      bodyYaw: hpse ? hpse.bodyYaw || 0 : 0, crouch: hpse ? hpse.crouch || 0 : 0, headUp: hpse ? hpse.headUp || 0 : 0, legL: hpse ? hpse.legL : undefined, legR: hpse ? hpse.legR : undefined,
    });
    this.heroVis.pose = hpse ? hpse.pose : 'normal';
    // 히어로 망토 · 오라 · 눈 발광
    if (this.heroFx) {
      const flying = !!(hero && hero.on && hero.fly && !hero.lock);
      const comboMove = !!(hero && hero.on && hero.action === 'heroCombo' && hero.t > 0.25 && hero.phase !== 'land');
      this.heroFx.update(realDt, this.playerRd, {
        facing: this.playerFacing, moving: moving || comboMove, speed: sp, flying,
        eye: hero && hero.on ? (hero.laserOn ? 1 : (this.heroVis.transformT > 0 ? 0.7 : 0)) : 0,
        flutter: comboMove ? 1.6 : (flying ? 1.25 : 1),
      });
    }
  }

  updateHandTool(realDt) {
    const show = this.viewMode === 'third' && !(this._camDist3 !== undefined && this._camDist3 < 0.95);
    this.handTool.root.visible = show;
    this.playerView.root.visible = show;
    this.viewModel.root.visible = !show;
    if (show) { this.viewModel.arc.visible = false; this.viewModel.muzzleSprite.visible = false; }
    this.handTool.update(realDt, { ads: this.adsT, firing: this.attackHeld && (this.tool === 'chainsaw' || this.tool === 'minigun'), spin: this.spinT || 0 });
    // 저격총 스코프 조준 중에는 1인칭 총 모델을 숨겨 스코프 화면을 깔끔하게
    if (!show) { if (this.tool === 'sniper' && this.adsT > 0.55) this.viewModel.root.visible = false; return; }
    // 플레이어 뷰 동기화(포즈 리그 → 모델)
    this.playerView.sync(this.playerRd);
    this.playerView.setFace('normal');
    const hand = this.playerRd.node('handR');
    const fwdX = Math.sin(this.playerFacing), fwdZ = Math.cos(this.playerFacing);
    const pitch = Math.asin(clamp(this.camFwd.y, -0.75, 0.75));
    const cp = Math.cos(pitch);
    const ax = fwdX * cp, ay = Math.sin(pitch), az = fwdZ * cp;
    const px = hand.x + fwdX * 0.03, py = hand.y + 0.02, pz = hand.z + fwdZ * 0.03;
    this.handTool.root.position.set(px, py, pz);
    this.handTool.root.up.set(0, 1, 0);
    this.handTool.root.lookAt(px - ax, py - ay, pz - az); // 모델의 -Z(앞)가 조준 방향
    this.handTool.root.updateMatrixWorld(true);
  }

  muzzleWorld(out = new THREE.Vector3()) {
    if (this.viewMode === 'first') {
      this.camera.updateMatrixWorld(true);
      return this.viewModel.muzzleWorld(out);
    }
    this.handTool.root.updateMatrixWorld(true);
    return this.handTool.muzzleWorld(out);
  }

  // ── 더미 뷰 동기화 & 상태 이펙트 ──────────────────────────────
  syncDummyViews(dt) {
    let anyBurning = false;
    const pl = this.sandbox.player;
    for (const dm of this.sandbox.allHumans()) {
      const view = this.dummyViews.get(dm.id);
      if (!view) continue;
      // 원거리 LOD: 멀리서 지친(포즈 상태) 더미는 AI·포즈가 그대로인 프레임에 뷰 동기화·표정/틴트·파티클을 생략
      // (포즈가 갱신된 0.1초 간격에만 동기화. 피격·폭발로 랙그돌이 되면 lodSkip=false → 즉시 매 프레임 동기화)
      if (dm.lodSkip && view._synced) continue;
      view._synced = true;
      view.sync(dm.rd);
      // v9: 거인 더미 — 모델 전체를 배율만큼 키운다 (중심 기준 스케일). 먹히는 중인 더미는 입 안으로 빨려 들어가며 작아진다
      if (dm.isGiant) {
        const sc = dm.scale || 1; const ccg = dm.rd.center();
        // v10: 거인은 노드 위치 그대로 두고 메시만 ×sc (root 를 키우면 팔다리가 공중에 흩어져 보이던 문제 수정)
        view.root.scale.setScalar(1); view.root.position.set(0, 0, 0);
        view.setBodyScale(sc);
        if (view.setGiantMood) view.setGiantMood(dm.giantPhase === 'swing' || dm.giantGrabId >= 0 ? 'roar' : (dm.hitFlash > 0.15 ? 'hit' : 'angry'));
        if (dm.ai.moveAmt > 0) {
          const step = Math.floor(dm.ai.phase / Math.PI);
          if (dm.lastStepPhase !== step) {
            dm.lastStepPhase = step;
            if (!dm._stepInit) { dm._stepInit = true; } else {
              const pd = Math.hypot(ccg.x - pl.x, ccg.z - pl.z);
              const stepR = 12 * sc; // v11: 몸집 비례 발걸음 진동 범위 (×4 → 48m · ×20 → 240m — 방 전체)
              if (pd < stepR) {
                this.addShake(Math.max(0, 0.46 * (1 - pd / stepR)));
                this.audio.giantStep(Math.min(1, sc / 20)); // v11: 초거대 거인 묵직한 초저음 발소리
              }
              const dustK = Math.min(3.2, sc / 4);
              this.vfx.ring({ x: ccg.x, y: 0.06, z: ccg.z }, { floor: true, color: 0xd9c9a8, from: 0.5 * dustK, to: Math.min(16, 2.4 * sc * 0.6), dur: 0.46 });
              this.vfx.burst({ x: ccg.x, y: 0.15, z: ccg.z }, { count: 6, speed: 1.8 * dustK, c0: [0.85, 0.82, 0.76], c1: [0.66, 0.62, 0.56], life: 0.65, size: 0.3 * dustK, sizeEnd: 1.0 * dustK, gravity: -0.3, drag: 2.2, alpha: 0.32, pool: 'smoke', jitter: 0.3 * dustK });
            }
          }
        }
      } else if (dm.beingEaten) {
        view.setBodyScale(1);
        const k = Math.max(0.06, Math.min(1, dm.eatShrink ?? 1)); const cce = dm.rd.center();
        view.root.scale.setScalar(k); view.root.position.set(cce.x * (1 - k), cce.y * (1 - k), cce.z * (1 - k));
      } else {
        view.setBodyScale(1);
        if (view.root.scale.x !== 1 || view.root.position.x !== 0 || view.root.position.y !== 0 || view.root.position.z !== 0) {
          view.root.scale.setScalar(1); view.root.position.set(0, 0, 0);
        }
      }
      let face = 'normal';
      if (!dm.alive) face = 'ko';
      else if (dm.faint > 0 || dm.frozen || dm.convulse > 0 || dm.burning > 0 || dm.hp / dm.maxHp < 0.5 || dm.partState.head === 'fractured') face = 'dizzy';
      view.setFace(face);
      view.applyTint({ flash: dm.hitFlash, freeze: dm.freeze, frozen: dm.frozen, burn: dm.burning > 0 ? 0.85 : 0 });
      if (!dm.alive) continue;
      const cc = dm.rd.center();
      const nearPlayer = Math.hypot(cc.x - pl.x, cc.z - pl.z) < 48; // 멀리서는 연기·반짝임 파티클 생략 (렉 방지)
      if (dm.burning > 0) {
        anyBurning = true;
        if (nearPlayer) this.vfx.burning({ x: cc.x, y: cc.y + 0.15, z: cc.z }, dt, 1.1);
      }
      if (dm.frozen && nearPlayer) {
        if (Math.random() < dt * 12) this.vfx.frost({ x: cc.x, y: cc.y, z: cc.z }, dt, { rate: 1 });
        if (Math.random() < dt * 8) this.vfx.sparks.spawn({ x: cc.x + (Math.random() - 0.5) * 0.7, y: cc.y + (Math.random() - 0.5) * 0.8, z: cc.z + (Math.random() - 0.5) * 0.7, vx: 0, vy: 0.3, vz: 0, life: 0.6, s0: 0.1, s1: 0.01, c0: [0.9, 0.98, 1], c1: [0.5, 0.8, 1], gravity: 0, drag: 1, pool: 'sparks' });
      }
      if (dm.skinId === 'gold' && nearPlayer) {
        this._sparkleT -= dt;
        if (this._sparkleT <= 0) {
          this._sparkleT = 0.12;
          const n = dm.rd.nodes[(Math.random() * dm.rd.nodes.length) | 0];
          this.vfx.sparks.spawn({ x: n.x + (Math.random() - 0.5) * 0.3, y: n.y + (Math.random() - 0.5) * 0.3, z: n.z + (Math.random() - 0.5) * 0.3, vx: 0, vy: 0.5, vz: 0, life: 0.5, s0: 0.14, s1: 0.01, c0: [1, 0.95, 0.6], c1: [1, 0.8, 0.2], gravity: 0, drag: 1, pool: 'sparks' });
        }
      }
      if (dm.skinId === 'robot' && dm.hurtTimer > 0 && nearPlayer && Math.random() < dt * 24) {
        const n = dm.rd.nodes[(Math.random() * dm.rd.nodes.length) | 0];
        this.vfx.sparks.spawn({ x: n.x, y: n.y, z: n.z, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 4, life: 0.4, s0: 0.08, s1: 0.01, c0: [0.7, 0.95, 1], c1: [0.3, 0.6, 1], gravity: 10, drag: 1, bounce: 0.3, floorR: 0.03, pool: 'sparks' });
      }
    }
    if (anyBurning) this.audio.crackle(dt, true);
    // 박힌 수리검 추적
    for (const s of this.stuck) {
      const n = s.dm && s.dm.rd ? s.dm.rd.nodes[s.nodeIdx] : null;
      if (n) s.mesh.position.set(n.x + s.ox, n.y + s.oy, n.z + s.oz);
    }
  }

  updateFxTimers(realDt) {
    if (this.railBeam) {
      this.railBeam.t -= realDt;
      const k = Math.max(0, this.railBeam.t / 0.24);
      if (k <= 0) { this.railBeam = null; this.vfx.setBeam(2, null, null, 0, 0xffffff, 0); }
      else this.vfx.setBeam(2, this.railBeam.from, this.railBeam.to, 0.085 * k + 0.02, 0xaefcff, 0.85 * k);
    }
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
      this.rawDt = realDt;
      this._maxRawDt = Math.max(this._maxRawDt || 0, realDt);
      this._dtLog = this._dtLog || [];
      this._dtLog.push([+this.time.toFixed(2), +realDt.toFixed(2)]);
      if (this._dtLog.length > 60) this._dtLog.shift();
      if (realDt > 0.05) realDt = 0.05;
      if (realDt <= 0) realDt = 1 / 60;
      this.update(realDt);
    };
    this._raf = requestAnimationFrame(tick);
  }

  applyMoveInput() {
    let ix = 0, iy = 0;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) iy += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) iy -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) ix += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) ix -= 1;
    ix += this.joy.x; iy += -this.joy.y;
    const l = Math.hypot(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    const yaw = this.cam.yaw;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const wx = fx * iy + rx * ix, wz = fz * iy + rz * ix;
    this.sandbox.setMoveInput(wx, wz);
  }

  update(realDt) {
    let timeScale = 1;
    if (this.hitstop > 0) { this.hitstop -= realDt; timeScale = 0.04; }
    else if (this.slowmo > 0) { this.slowmo -= realDt; timeScale = 0.32; }
    const dt = realDt * timeScale;
    this.time += realDt;

    for (const id in this.cooldowns) if (this.cooldowns[id] > 0) this.cooldowns[id] -= realDt;
    this.trauma = Math.max(0, this.trauma - realDt * 1.7);
    this.fovKick += (0 - this.fovKick) * Math.min(1, realDt * 11);

    // 예약 타격(근접/투척/설치 타이밍)
    for (let i = this.pendingStrikes.length - 1; i >= 0; i--) {
      const s = this.pendingStrikes[i];
      s.t -= realDt;
      if (s.t <= 0) { this.pendingStrikes.splice(i, 1); s.fn(); }
    }
    // 예약 운석 비 시각
    for (let i = this.pendingMeteorsVisual.length - 1; i >= 0; i--) {
      const m = this.pendingMeteorsVisual[i];
      m.t -= realDt;
      if (m.t <= 0) {
        this.pendingMeteorsVisual.splice(i, 1);
        const st = this.sandbox.stage;
        const target = new THREE.Vector3(m.x, 0.05, m.z);
        const startY = Math.min(st.height - 1.2, 16);
        const start = new THREE.Vector3(m.x + 1.6, startY, m.z + 1.6);
        const vel = target.clone().sub(start).divideScalar(m.dur);
        this.spawnMeteorMesh(start, vel, target, WEAPON_BY_ID.meteor, m.dur + 0.5, true);
        this.vfx.ring({ x: m.x, y: 0.05, z: m.z }, { floor: true, color: 0xff8a3a, from: 2.6, to: 0.3, dur: m.dur, ease: 1.6 });
      }
    }

    // 입력 → 이동
    this.applyMoveInput();

    // 물리 & AI
    this.sandbox.step(dt);
    const evs = this.sandbox.drainEvents();
    if (evs.length) {
      for (const e of evs) { (window.__evLog || (window.__evLog = [])).push(e.type + (e.source ? ':' + e.source : '')); if (window.__evLog.length > 100) window.__evLog.shift(); }
      this.handleEvents(evs);
    }

    // 카메라 & 조준
    this.updateAds(realDt);
    this.updateCamera(realDt);
    this.aimInfo = this.computeAim();
    if (this.crosshair) this.crosshair.classList.toggle('on-target', !!(this.aimInfo.dummy || this.aimInfo.breakable || this.aimInfo.dino || this.aimInfo.ut));

    // 공격 유지(빔 · 잡기 · 연타)
    if (this.beam) this.updateBeam(dt);
    if (this.grab) this.applyGrab(realDt);
    if (this.attackHeld) {
      const w = WEAPON_BY_ID[this.tool];
      if (this.sandbox.hero.on) { if (!this.sandbox.hero.action && this.sandbox.hero.cds.heroPunch <= 0) this.useHeroSkill('heroPunch'); }
      else if (w && w.kind !== 'beam' && w.kind !== 'grab' && this.cooldowns[w.id] <= 0) this.fireTool();
    }
    // v12: 히어로 비행 상승·하강 입력 (Space/Shift 또는 모바일 ⬆⬇ 버튼) + 눈 레이저 지속 발사
    if (this.sandbox.hero && this.sandbox.hero.on) {
      const fly = this.sandbox.hero.fly;
      const up = this.keys.has('Space') || this.heroVis.flyUpBtn;
      const dn = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.heroVis.flyDownBtn;
      this.sandbox.setHeroFlyInput(fly && up, fly && dn);
      this._updateHeroLaser(realDt);
    } else if (this.heroVis.laserBeams) { this._stopHeroLaserFx(); }

    // 투사체/설치물/운석
    this.updateProjectiles(dt);

    // 플레이어 포즈 & 손 무기 & 뷰모델
    this.updatePlayerVisual(realDt);
    this.updateHandTool(realDt);
    this.spinT = Math.max(0, (this.spinT || 0) - realDt * (this.tool === 'minigun' && this.attackHeld ? 0.2 : 2.6));
    this.viewModel.update(realDt, { firing: !!this.beam || (this.attackHeld && (this.tool === 'chainsaw' || this.tool === 'minigun')), dragging: !!this.grab, ads: this.adsT, spin: this.spinT || 0 });

    // 더미 뷰 + FX
    this.syncDummyViews(dt);
    this.updateFxTimers(realDt);
    this.updateTornadoFx(realDt);

    // 멀티플레이(방) · 원격 아바타 · 사자 · 플레이어 위험지대 반응
    this.updateParty(realDt);
    this.updateRemoteAvatars(realDt);
    this.updateLions(realDt);
    this.updatePets(realDt);
    this.updateUt(realDt);
    this.updatePlayerHazard(realDt);
    // 공룡 · 헬리콥터 · 열쇠 드롭 · 우리 문/소환 패드 상호작용 프롬프트
    this.updateStageExtras(realDt);
    this._nearGate = this.getNearGate();
    this._nearPet = this.getNearPetHouse();
    if (this.ui && this.ui.refreshInteract) this.ui.refreshInteract();

    // 그림자 태양이 플레이어를 따라가게 + 역광(rim)은 반대쪽에서 비춘다
    const pl = this.sandbox.player;
    this.sun.position.set(pl.x + this._sunBase.x, this._sunBase.y, pl.z + this._sunBase.z);
    this.sun.target.position.set(pl.x, 0, pl.z);
    this.sun.target.updateMatrixWorld();
    this.rim.position.set(pl.x - this._sunBase.x * 0.9, this._sunBase.y * 0.72, pl.z - this._sunBase.z * 0.9);
    this.rim.target.position.set(pl.x, 1.2, pl.z);
    this.rim.target.updateMatrixWorld();

    if (this.stageInfo?.update) this.stageInfo.update(dt, this.time);
    this.vfx.update(dt);
    if (this.ui) this.ui.update(realDt);

    this._saveT += realDt;
    if (this._saveT > 2.0) { this._saveT = 0; if (this.dirty || this.save.coins !== (this._lastSavedCoins ?? this.save.coins)) { this._lastSavedCoins = this.save.coins; this.persist(); } }

    // 적응형 해상도: 프레임이 오래 걸리면 렌더 해상도를 낮추고, 여유가 생기면 되돌림
    if (this._frames > 6) {
      this._dynAcc = (this._dynAcc || 0) + Math.min(0.5, this.rawDt || 0);
      this._dynN = (this._dynN || 0) + 1;
      if (this._dynAcc >= 0.9) {
        const avg = this._dynAcc / this._dynN; this._dynAcc = 0; this._dynN = 0;
        if (avg > 0.06 && this.renderScale > 0.5) { this.renderScale = Math.max(0.5, this.renderScale - 0.2); this.resize(); }
        else if (avg < 0.026 && this.renderScale < 1) { this.renderScale = Math.min(1, this.renderScale + 0.1); this.resize(); }
      }
    }

    this.renderer.render(this.scene, this.camera);
    this._frames++;
    if (this._frames === 3 && this.ui) {
      const ld = document.getElementById('loading'); if (ld) ld.classList.add('done');
      if (!this.save.seenHint) {
        this.save.seenHint = true;
        const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        this.ui.hint(touch ? '왼쪽 조이스틱 이동 · 드래그 시점 · 🟠 버튼 공격 · 아래 4칸으로 도구 교체!' : 'WASD 이동 · Space 점프 · 클릭 공격 · 우클릭/Shift 조준 · 1~4 도구 · V 스캔 · ⚡ 재해!', 7);
        this.persist();
      }
    }
  }
  // ══════════════════════ 멀티플레이어 (방 만들기 · 방 코드 입장) ══════════════════════
  netMode() { try { const q = new URLSearchParams(location.search); return q.get('net') === 'local' ? 'local' : 'mqtt'; } catch { return 'mqtt'; } }
  get partyActive() { return !!(this.party && this.party.active); }
  get partyIsHost() { return !!(this.party && this.party.isHost); }
  partyInfo() {
    const p = this.party;
    return {
      active: !!(p && p.active), role: p ? p.role : null, code: p ? p.roomCode : '', status: this.partyStatus,
      connected: !!(p && p.connected), mode: this.netMode(),
      players: p ? p.players() : [], me: p ? p.pid : '',
      hostPid: p ? p.hostPid : '',
    };
  }
  _ensureParty() {
    if (this.party) return this.party;
    const nick = () => ((this.ui && this.ui.partyNick && this.ui.partyNick()) || '플레이어');
    this.party = new Party({
      mode: this.netMode(),
      stageId: this.sandbox.stage.id,
      nick: nick(),
      onStatus: (s) => { this.partyStatus = s; this.refreshNetRole(); if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo()); },
      onPeers: () => { if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo()); },
      onJoined: (info) => this.onPartyJoined(info),
      onState: (ps, isNew) => this.onPeerState(ps, isNew),
      onAction: (act) => this.applyRemoteAct(act),
      onSnapshot: (snap) => this.onHostSnapshot(snap),
      onStage: (st) => this.applyStageRemote(st),
      onLeavePeer: (pid) => this.removeAvatar(pid),
    });
    return this.party;
  }
  // v14: 게스트가 된 클라이언트는 공룡·펫을 호스트 스냅샷으로만 움직인다 (AI 중지 · 보간)
  refreshNetRole() {
    const p = this.party;
    const guest = !!(p && p.active && p.isGuest);
    // v15: 게스트는 공룡·펫뿐 아니라 NPC(경찰·군인·보안요원·의사)·헬기·지명수배·언더테일 캐릭터도 호스트 스냅샷을 따른다
    if (this.sandbox) { this.sandbox.dinoRemote = guest; this.sandbox.petRemote = guest; this.sandbox.agentRemote = guest; this.sandbox.utRemote = guest; }
    return guest;
  }
  async hostRoom() {
    const p = this._ensureParty();
    this.partyStatus = '방을 여는 중…'; if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
    try {
      p.setLocal(this.netAvatarState());
      const code = await p.host((this.ui && this.ui.partyNick && this.ui.partyNick()) || '방장');
      p.setStageId(this.sandbox.stage.id);
      p.setSnapshotProvider(() => this.buildSnapshot());
      p.setLocal(this.netAvatarState());
      this.refreshNetRole();
      this.partyStatus = `방이 열렸어요 · 코드 ${code} — 친구에게 코드를 알려 주세요!`;
    } catch (e) {
      this.partyStatus = (e && e.message) || '방을 열지 못했어요.';
      if (p) p.error = this.partyStatus;
    }
    if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
    return (this.party && this.party.active) ? this.party.roomCode : null;
  }
  async joinRoom(rawCode) {
    const p = this._ensureParty();
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) { this.partyStatus = '방 코드를 확인해 주세요 (영문·숫자 4자리).'; if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo()); return false; }
    this.partyStatus = `방 ${code}을 찾는 중…`; if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
    try {
      p.setLocal(this.netAvatarState()); // v14: 입장 메시지에 내 커스텀 스킨(sk)이 바로 실려 나가게
      await p.join(code, (this.ui && this.ui.partyNick && this.ui.partyNick()) || '플레이어');
      p.setLocal(this.netAvatarState());
      this.refreshNetRole();
      this.partyStatus = `방 ${p.roomCode}에 들어왔어요!`;
      if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
      return true;
    } catch (e) {
      this.partyStatus = (e && e.message) || '방에 들어가지 못했어요.';
      if (p) p.error = this.partyStatus;
      if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
      return false;
    }
  }
  leaveRoom() {
    if (this.party) this.party.leave();
    for (const pid of [...this.remoteAvatars.keys()]) this.removeAvatar(pid);
    if (this._peerSkins) this._peerSkins.clear();
    this.refreshNetRole();
    this.partyStatus = '방에서 나왔어요';
    if (this.ui && this.ui.renderParty) this.ui.renderParty(this.partyInfo());
  }
  _netAct(act) {
    if (!this.party || !this.party.active) return;
    try { this.party.sendAction({ ...act, stage: this.sandbox.stage.id }); } catch (e) { /* ignore */ }
  }
  netAvatarState() {
    const pl = this.sandbox.player;
    const sp = pl.speed || 0;
    const pa = this.playerAnim;
    return {
      s: this.sandbox.stage.id,
      x: +pl.x.toFixed(2), y: +pl.y.toFixed(2), z: +pl.z.toFixed(2),
      f: +this.playerFacing.toFixed(2),
      w: +this.walkPhase.toFixed(2),
      mv: +(sp > 0.25 ? clamp(sp / 2.6, 0, 1) : 0).toFixed(2),
      rn: +(sp > 2.6 ? clamp((sp - 2.6) / 2.6, 0, 1) : 0).toFixed(2),
      air: +this._airSmooth.toFixed(2),
      t: this.tool || '', ads: +this.adsT.toFixed(2),
      an: pa ? [pa.type, +Math.min(1, pa.t / pa.dur).toFixed(2)] : null,
      sk: sanitizePlayerSkin(this.save.playerSkin), // v14: 내 커스텀 스킨(모자·옷·바지·장갑·피부·신발) — 다른 참가자에게도 그대로 보인다
    };
  }
  buildSnapshot() {
    const sb = this.sandbox;
    if (!sb || !sb.dummies) return null;
    const groups = ['head', 'armL', 'armR', 'legL', 'legR'];
    const d = sb.dummies.map((dm) => {
      const c = dm.rd.center();
      let mask = 0;
      for (let g = 0; g < groups.length; g++) if (dm.rd.broken && dm.rd.broken[groups[g]]) mask |= (1 << g);
      // v16: 중세 기사 플래그 — bit0 기마(말 탄 기마병) · bit1 칼 휘두르는 중 · bit2 추격 중 · bit3 중세 기사(갑옷·검)
      let kf = 0;
      if (dm.mounted) kf |= 1;
      if (dm.attackAnim > 0.02) kf |= 2;
      if (dm.ai && dm.ai.state === 'knightChase') kf |= 4;
      if (dm.medieval) kf |= 8;
      return [Math.round(c.x * 10) / 10, Math.round(c.z * 10) / 10, Math.round(dm.hp), dm.alive ? 1 : 0, dm.rd.state === 'kin' ? 1 : 0, mask, kf, dm.armorIdx | 0, dm.horseColor | 0];
    });
    // v14: 공룡 상태 — [x, z, yaw, hp, alive, stateIdx, animIdx, skillPhase, deadT]
    const dn = (sb.dinos || []).map((q) => [
      _r1(q.x), _r1(q.z), _r2(q.yaw), Math.round(q.hp), q.alive ? 1 : 0,
      Math.max(0, DINO_NET_STATES.indexOf(q.state)), Math.max(0, DINO_NET_ANIMS.indexOf(q.anim)), _r2(q.skillPhase || 0), _r1(Math.min(20, q.deadT || 0)),
    ]);
    // v14: 우리 문 열림/잠금(비트 0=열림 · 비트 1=잠김) · 열쇠 보유 수
    const gt = (sb.gates || []).map((g) => (g.open ? 1 : 0) | (g.locked ? 2 : 0));
    // v14: 거대 고양이·개 — [id, kindIdx(0=cat,1=dog), x, z, yaw, hp, alive, stateIdx, animIdx]
    const pt = (sb.pets || []).map((q) => [q.id, q.kind === 'cat' ? 0 : 1, _r1(q.x), _r1(q.z), _r2(q.yaw), Math.round(q.hp), q.alive ? 1 : 0, Math.max(0, PET_NET_STATES.indexOf(q.state)), Math.max(0, PET_NET_ANIMS.indexOf(q.anim))]);
    // v14: 거인(더미) — 게스트 dummies 와 인덱스가 어긋나므로 따로 [x, z, yaw, hp, alive, skinIdx]
    const gi = sb.dummies.filter((q) => q.isGiant).map((q) => [_r1(q.ai.x), _r1(q.ai.z), _r2(q.ai.facing), Math.round(q.hp), q.alive ? 1 : 0, Math.max(0, GIANT_NET_SKINS.indexOf(q.skinId))]);
    // v15: 지명수배 병력·보안요원·의사(NPC) · 헬기 · 지명수배 · 언더테일 캐릭터 (패커는 combat.js 공용 — 테스트와 동일)
    const ag = packAgentsSnapshot(sb);
    const hl = packHelisSnapshot(sb);
    const wn = packWantedSnapshot(sb);
    const ut = packUtSnapshot(sb);
    return { st: sb.stage.id, d, dn, gt, ky: sb.keys | 0, pt, gi, ag, hl, wn, ut, skn: sb.skin.id, k: sb.save.kills, t: Math.round(sb.time * 10) };
  }
  onPartyJoined(info) {
    if (!info) return;
    if (info.stage && info.stage !== this.sandbox.stage.id) this.applyStageRemote(info.stage);
    this.refreshNetRole();
    if (info.snap) this.onHostSnapshot(info.snap);
    // v14: 방장·기존 참가자의 스킨을 바로 받아 둔다 (state 메시지가 오기 전에도 즉시 반영)
    if (info.hostPid && info.sk) this._peerSkins.set(info.hostPid, sanitizePlayerSkin(info.sk));
    if (Array.isArray(info.players)) for (const pl of info.players) if (pl && pl.pid && pl.sk) this._peerSkins.set(pl.pid, sanitizePlayerSkin(pl.sk));
  }
  onPeerState(ps, isNew) {
    const a = this.ensureAvatar(ps.pid, ps.nick);
    a.st = ps;
    if (isNew || !a.init) { a.x = ps.x; a.y = ps.y; a.z = ps.z; a.yaw = ps.f || 0; a.init = true; }
    // v14: 상대의 커스텀 스킨(sk)을 원격 아바타에 그대로 적용 — 바뀌면 즉시 갱신
    const rawSk = ps.sk || (this._peerSkins && this._peerSkins.get(ps.pid)) || null;
    if (rawSk) {
      const sk = sanitizePlayerSkin(rawSk);
      const key = sk.hatStyle + '|' + sk.hat + '|' + sk.shirt + '|' + sk.pants + '|' + sk.gloves + '|' + sk.body + '|' + sk.shoes;
      if (key !== a.skinKey) { applyHeroLook(a.view, sk); a.skinKey = key; }
    }
  }
  onHostSnapshot(snap) {
    if (!snap || this.partyIsHost) return;
    const sb = this.sandbox;
    if (!snap.st || snap.st !== sb.stage.id) return;
    this.lastSnap = { at: this.time, snap };
    // v14: 멀티에서 모든 참가자가 같은 더미 스킨으로 보이게 — 게스트가 다른 스킨(예: 강화 로봇의 푸른 회색)을 장착하고 있어도 호스트 스킨으로 맞춘다
    if (snap.skn && SKINS[snap.skn] && sb.skin.id !== snap.skn) {
      sb.setSkin(snap.skn);
      if (this.ui) this.ui.refreshAll?.();
    }
    // v14: 공룡 · 우리 · 열쇠 · 거대 고양이·개 · 거인 동기화 (호스트가 기준)
    if (snap.dn) sb.syncDinosFromHost(snap.dn, DINO_NET_STATES, DINO_NET_ANIMS);
    if (snap.gt) { if (sb.syncGatesFromHost(snap.gt)) { for (const g of (sb.gates || [])) this.stageInfo?.setGate?.(g.penIdx, g.open); } }
    if (snap.ky !== undefined && Number.isFinite(snap.ky)) sb.keys = snap.ky | 0;
    if (snap.pt) sb.syncPetsFromHost(snap.pt, PET_NET_STATES, PET_NET_ANIMS);
    if (snap.gi) this._syncGiantsFromSnap(snap.gi);
    // v15: NPC(경찰·군인·보안요원·의사) · 헬기 · 지명수배 · 언더테일 캐릭터 동기화 (호스트가 기준)
    if (snap.wn) this._applyWantedSnap(snap.wn);
    if (snap.ag) sb.syncAgentsFromHost(snap.ag, AGENT_NET_KINDS);
    if (snap.hl) this._syncHelisFromSnap(snap.hl);
    if (snap.ut) sb.syncUtCharsFromHost(snap.ut, UT_IDS);
    this._applyDummySnap(snap);
  }
  // v15: 호스트 지명수배 상태 [score, star, enabled, culpritKindIdx, culpritId] → 게스트 HUD·범인 맞춤
  _applyWantedSnap(wn) {
    const r = this.sandbox.syncWantedFromHost(wn, WANTED_CULPRIT_KINDS);
    if (r && r.changed && this.ui && this.ui.refreshWanted) this.ui.refreshWanted();
  }
  // v15: 호스트 헬기 목록 [id, x, y, z, yaw] → 게스트 helis 생성/보간/제거
  _syncHelisFromSnap(list) { this.sandbox.syncHelisFromHost(list); }
  _applyDummySnap(snap) {
    const sb = this.sandbox;
    const groups = ['head', 'armL', 'armR', 'legL', 'legR'];
    const n = Math.min(snap.d.length, sb.dummies.length);
    for (let i = 0; i < n; i++) {
      const dm = sb.dummies[i]; const [x, z, hp, alive, kin, mask, kf, armorIdx, horseColor] = snap.d[i];
      // v16: 중세 기사 외형·기마·공격 상태를 호스트 스냅샷에 맞춘다 (상대 화면에서도 같은 갑옷·말·칼 휘두름)
      if (kf !== undefined) {
        const med = !!(kf & 8);
        if (dm.medieval !== med) dm.medieval = med;
        if (armorIdx !== undefined && dm.armorIdx !== armorIdx) dm.armorIdx = armorIdx;
        if (horseColor !== undefined) dm.horseColor = horseColor;
        const mnt = !!(kf & 1);
        if (dm.mounted !== mnt) dm.mounted = mnt;
        if (kf & 2) dm.attackAnim = Math.max(dm.attackAnim || 0, 0.22);
        dm._netKnightChase = !!(kf & 4);
      }
      if (alive && !dm.alive) sb.reviveDummy(dm);
      else if (!alive && dm.alive) this._syncRemoteDead(dm);
      if (!dm.alive) continue;
      // HP 보정: 호스트가 더 많이 닳았으면 맞추고, 회복됐으면 되살린다
      if (hp < dm.hp - 12) dm.hp = hp; else if (hp > dm.hp + 25) dm.hp = hp;
      // 절단 상태 보정: 호스트가 잃은 부위가 내 쪽에 남아 있으면 똑같이 잘린다
      if (mask !== undefined) {
        for (let g = 0; g < groups.length; g++) {
          if ((mask & (1 << g)) && !dm.rd.broken[groups[g]]) {
            dm.rd.breakGroup(groups[g]);
            dm.partState[groups[g]] = 'destroyed';
            dm.partDmg[groups[g]] = Math.max(dm.partDmg[groups[g]] || 0, sb.partMax(dm, groups[g]));
          }
        }
      }
      // 위치 보정: 서로 9m 넘게 벌어졌을 때만 조용히 자리를 맞춘다 (저주기 보정)
      if (kin === 1 && (!mask) && dm.rd.state === 'kin') {
        const c = dm.rd.center();
        if (Math.hypot(c.x - x, c.z - z) > 9) {
          dm.ai.x = x; dm.ai.z = z; dm.rd.reset(x, z, 0, false); dm.rd.setKinematic();
          writeHumanPose(dm.rd, { x, z, yaw: dm.ai.facing, phase: dm.ai.phase, time: sb.time });
        }
      }
    }
  }
  _syncRemoteDead(dm) {
    const sb = this.sandbox;
    dm.alive = false; dm.hp = 0; dm.frozen = false; dm.burning = 0; dm.faint = 0;
    dm.rd.autoGetUp = false;
    // v8: 죽을 때 몸 분리 없음 — 온전한 한 덩어리 래그돌로 쓰러짐 (호스트와 동일)
    dm.koTimer = 0; dm.corpseT = 0;
    const c = dm.rd.center();
    sb.events.push({ type: 'ko', id: dm.id, skinId: dm.skinId, x: c.x, y: 0.8, z: c.z, reward: 0, source: 'sync' });
  }
  // v14: 호스트 스냅샷의 거인 목록([x, z, yaw, hp, alive])을 게스트 샌드박스에 반영 — 없으면 거인 더미를 만들고, 사라지면 제거
  _syncGiantsFromSnap(list) {
    const sb = this.sandbox;
    if (!Array.isArray(list)) return;
    const mine = sb.dummies.filter((d) => d.isGiant && d._netGiant);
    for (let i = 0; i < list.length; i++) {
      const [x, z, yaw, hp, alive, skinIdx] = list[i];
      let dm = mine[i];
      if (!dm) {
        // v14: 호스트 거인과 같은 외형으로 생성 (기본 크래시 = 노랑/주황 — 상대 스킨과 무관하게 같은 색)
        const look = SKINS[GIANT_NET_SKINS[skinIdx | 0]] || SKINS.crash;
        dm = sb._freshDummy(x, z, { skin: look, hp: GIANT.hp, scale: GIANT.scale, giant: true, grace: 1.4 });
        dm._netGiant = true; dm._netX = x; dm._netZ = z; dm._netYaw = yaw || 0;
        sb.dummies.push(dm);
        sb.events.push({ type: 'spawn', id: dm.id, x, z, skinId: dm.skinId, drop: false, giant: true });
        dm.rd.reset(x, z, dm.ai.facing || 0, false); dm.rd.setKinematic();
        writeHumanPose(dm.rd, { x, z, yaw: dm.ai.facing || 0, phase: dm.ai.phase || 0, time: sb.time });
      }
      dm._netX = x; dm._netZ = z; dm._netYaw = yaw || 0;
      const c = dm.rd.center();
      if (Math.hypot(c.x - x, c.z - z) > 0.6) {
        dm.ai.x = x; dm.ai.z = z; dm.ai.facing = yaw || dm.ai.facing;
        dm.rd.reset(x, z, 0, false); dm.rd.setKinematic();
        writeHumanPose(dm.rd, { x, z, yaw: dm.ai.facing, phase: dm.ai.phase || 0, time: sb.time });
      } else { dm.ai.x = x; dm.ai.z = z; dm.ai.facing = yaw || dm.ai.facing; dm.ai.moveAmt = 0.8; dm.ai.phase = (dm.ai.phase || 0) + 0.06; }
      if (alive) {
        if (!dm.alive) sb.reviveDummy(dm);
        if (Number.isFinite(hp) && Math.abs(hp - dm.hp) > 20) dm.hp = clamp(hp, 0, dm.maxHp);
      } else if (dm.alive) this._syncRemoteDead(dm);
    }
    // 호스트에 없는 원격 거인은 제거
    for (let i = mine.length - 1; i >= list.length; i--) {
      const dm = mine[i]; this._removeNetGiant(dm);
    }
  }
  _removeNetGiant(dm) {
    const sb = this.sandbox;
    const i = sb.dummies.indexOf(dm);
    if (i < 0) return;
    sb.dummies.splice(i, 1);
    sb.events.push({ type: 'remove', id: dm.id, x: dm.ai.x, z: dm.ai.z });
  }
  applyRemoteAct(a) {
    if (!a || !a.k) return;
    const sb = this.sandbox;
    if (a.stage && a.stage !== sb.stage.id) return; // 다른 스테이지 사람의 행동은 무시
    const w = WEAPON_BY_ID[a.tool];
    try {
      switch (a.k) {
        // v14: 게스트가 연 우리 문(또는 닫기) · 열쇠 획득 · 거대 고양이·개/거인 소환 요청을 호스트가 대신 실행하고 스냅샷으로 모두에게 전파
        case 'gate': {
          const g = sb.gates && sb.gates[a.idx];
          if (!g) break;
          if (a.open === false) sb.closeGate(a.idx); else sb.openGate(a.idx);
        } break;
        case 'keyGain': sb.keys = (sb.keys | 0) + 1; break;
        // v15: 게스트가 언더테일 캐릭터 소환/전체 제거 요청 → 호스트가 대신 실행하고 스냅샷(ut)으로 모두에게 전파
        case 'utSummon': if (a.charId) { const x = Number.isFinite(+a.x) ? +a.x : sb.player.x, z = Number.isFinite(+a.z) ? +a.z : sb.player.z; sb.summonUtChar(a.charId, x, z); } break;
        case 'utClear': sb.clearUtChars(); break;
        case 'petSummon': if (a.kind) this._summonPetAtHouse(a.kind); break;
        case 'giantSummon': if (a.x !== undefined && a.z !== undefined) this._summonGiantAt(a.x, a.z, a.facing || 0); else this.summonGiant(); break;
        case 'melee': if (w) sb.meleeStrike({ x: a.ox, y: a.oy, z: a.oz }, { x: a.dx, z: a.dz }, w); break;
        case 'hitscan': if (!w) break; {
          const o = { x: a.ox, y: a.oy, z: a.oz }, d = { x: a.dx, y: a.dy, z: a.dz };
          if (w.rail) sb.railgunShot(o, d, w); else sb.hitscanShot(o, d, w, { spread: a.spread || 0 });
        } break;
        case 'blast': if (w) this.explodeAt({ x: a.x, y: a.y, z: a.z }, w, a.tool, true); break;
        case 'blackhole': if (w) {
          const at = w.attract || { strength: 78, spin: 5.4, radius: 12 };
          sb.blackholeStart({ x: a.x, y: a.y, z: a.z }, { duration: w.duration, strength: at.strength, spin: at.spin, radius: at.radius, damage: w.damage, impulse: w.impulse, expRadius: w.radius, source: 'blackhole' });
        } break;
        case 'disaster': sb.disaster(a.type); break;
        case 'reviveAll': sb.reviveAll(); break;
        case 'heal': sb.healAt({ x: a.ox, y: a.oy, z: a.oz }, { x: a.dx, z: a.dz }, w || WEAPON_BY_ID.medkit); break;
        case 'reset': this._doResetPark(true); break;
        case 'stage': this.applyStageRemote(a.stage); break;
      }
    } catch (e) { /* remote act 오류는 무시 */ }
  }
  applyStageRemote(id) {
    if (!STAGES[id] || this.sandbox.stage.id === id) return;
    selectStage(this.save, id);
    this.clearTransient();
    this.sandbox.setStage(id);
    this.applyStage(id);
    const ps = this.sandbox.player;
    this.cam.target.set(ps.x, 1.42, ps.z);
    this.cam.yaw = 0; this.cam.pitch = 0.34;
    this.playerFacing = Math.PI; this.walkPhase = 0;
    this.resize();
    if (this.party) this.party.setStageId(id);
    if (this.ui) { this.ui.toast(`🏞️ 방장이 맵을 바꿨어요 · ${STAGES[id].name}`); this.ui.refreshAll(); }
  }
  updateParty(realDt) {
    if (!this.party) return;
    if (this.party.active) {
      if (this.sandbox.dinoRemote !== this.party.isGuest) this.refreshNetRole();
      this.party.setLocal(this.netAvatarState());
    }
    this.party.tick();
  }
  ensureAvatar(pid, nick) {
    let a = this.remoteAvatars.get(pid);
    if (a) { if (nick && nick !== a.nick) { a.nick = nick; this._drawNameTag(a); } return a; }
    const view = new DummyView(this.scene, 'hero');
    const rig = new Ragdoll({ gravity: 0, halfX: 100, halfZ: 100, height: 40, x: 0, z: 0 });
    const hand = new HandTool(this.scene); hand.setTool(null);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const tagTex = new THREE.CanvasTexture(cv);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false }));
    tag.scale.set(1.9, 0.48, 1); this.scene.add(tag);
    a = { pid, nick: nick || '플레이어', view, rig, hand, tag, tagCv: cv, tagTex, st: null, x: 0, y: 0, z: 0, yaw: 0, phase: 0, tool: null, skinKey: '', init: false, lastAnType: '', lastAnK: 0 };
    // v14: 기본(파란 후드) 모습으로 시작하지만, 상대 스킨(sk)이 오면 onPeerState 에서 바로 applyHeroLook 로 덮어쓴다
    applyHeroLook(view, (this._peerSkins && this._peerSkins.get(pid)) || defaultPlayerSkin());
    this.remoteAvatars.set(pid, a);
    this._drawNameTag(a);
    return a;
  }
  _drawNameTag(a) {
    const c = a.tagCv.getContext('2d'); const w = a.tagCv.width, h = a.tagCv.height;
    c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(12,18,32,0.72)';
    c.beginPath();
    if (c.roundRect) c.roundRect(8, 10, w - 16, h - 20, 18); else c.rect(8, 10, w - 16, h - 20);
    c.fill();
    c.fillStyle = '#ffe6a8'; c.font = '900 30px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('👤 ' + String(a.nick).slice(0, 10), w / 2, h / 2 + 2, w - 28);
    a.tagTex.needsUpdate = true;
  }
  removeAvatar(pid) {
    const a = this.remoteAvatars.get(pid);
    if (!a) return;
    a.view.dispose();
    this.scene.remove(a.hand.root); this.scene.remove(a.tag);
    try { a.tagTex.dispose(); } catch (e) { /* ignore */ }
    this.remoteAvatars.delete(pid);
  }
  updateRemoteAvatars(dt) {
    if (!this.remoteAvatars.size) return;
    const stageId = this.sandbox.stage.id;
    const apMap = { punch: 'swing', hammer: 'chop', bat: 'sweep', katana: 'slash', chainsaw: 'grind', axe: 'chop', mace: 'chop', lightsaber: 'slash', recoil: 'recoil', adsRecoil: 'kickback', throw: 'throw', place: 'place', cast: 'cast', heal: 'heal', push: 'push', reach: 'reach', hold: 'cast' };
    for (const a of this.remoteAvatars.values()) {
      const st = a.st; if (!st) continue;
      const same = st.s === stageId;
      a.view.root.visible = same; a.hand.root.visible = same; a.tag.visible = same;
      if (!same) continue;
      const k = 1 - Math.exp(-14 * dt);
      a.x += (st.x - a.x) * k; a.z += (st.z - a.z) * k; a.y += (st.y - a.y) * (1 - Math.exp(-18 * dt));
      a.yaw = lerpAngle(a.yaw, st.f || 0, 1 - Math.exp(-12 * dt));
      const moving = (st.mv || 0) > 0.05;
      a.phase += dt * (moving ? lerp(7.2, 11.0, clamp((st.rn || 0) + (st.mv || 0) * 0.3, 0, 1)) : 1.4);
      let armL, armR;
      if (st.an) { const ov = this.attackPose(st.an[0], st.an[1]); armL = ov.armL; armR = ov.armR; }
      if (!armR && (st.ads || 0) > 0.02 && WEAPON_BY_ID[st.t] && WEAPON_BY_ID[st.t].ads) {
        const e = Math.min(1, st.ads) ** 2 * (3 - 2 * Math.min(1, st.ads));
        armL = { swing: 1.42 * e, spread: 0.4 + (0.22 - 0.4) * e, bend: 0.24 + (0.5 - 0.24) * e };
        armR = { swing: 1.38 * e, spread: 0.4 + (0.14 - 0.4) * e, bend: 0.24 + (0.34 - 0.24) * e };
      }
      writeHumanPose(a.rig, { x: a.x, y: a.y, z: a.z, yaw: a.yaw, phase: a.phase, time: this.time, walk: st.mv || 0, run: st.rn || 0, air: st.air || 0, look: 0, armL, armR });
      a.view.sync(a.rig); a.view.setFace('normal');
      const tool = WEAPON_BY_ID[st.t] ? st.t : null;
      if (tool !== a.tool) { a.tool = tool; a.hand.setTool(tool); }
      const hn = a.rig.node('handR');
      const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
      a.hand.root.position.set(hn.x + fx * 0.03, hn.y + 0.02, hn.z + fz * 0.03);
      a.hand.root.up.set(0, 1, 0);
      a.hand.root.lookAt(hn.x + fx * 0.03 - fx, hn.y + 0.02 - 0.02, hn.z + fz * 0.03 - fz);
      if (st.an) {
        const key = st.an[0];
        if (key !== a.lastAnType || st.an[1] < a.lastAnK - 0.05 || st.an[1] < 0.2) a.hand.trigger(apMap[key] || 'swing');
        a.lastAnType = key; a.lastAnK = st.an[1];
      } else a.lastAnType = '';
      a.hand.update(dt, { ads: st.ads || 0 });
      const head = a.rig.node('head');
      a.tag.position.set(a.x, head.y + 0.42, a.z);
    }
  }
  syncLionViews() {
    for (const v of this.lionViews) { try { this.scene.remove(v.root); } catch (e) { /* ignore */ } }
    this.lionViews = [];
    const lions = this.sandbox.lions || [];
    for (let i = 0; i < lions.length; i++) { const v = new LionView(this.scene); this.lionViews.push(v); }
  }
  updateLions(realDt) {
    const lions = this.sandbox.lions || [];
    if (lions.length !== this.lionViews.length) this.syncLionViews();
    for (let i = 0; i < lions.length; i++) this.lionViews[i].update(realDt, lions[i], this.sandbox.stage);
  }

  // v13: 언더테일 캐릭터 뷰 동기화 (생성·제거 · 이름표/체력바 · 스킬 이펙트 갱신)
  updateUt(realDt) {
    const list = this.sandbox.utChars || [];
    for (const e of list) {
      let v = this.utViews.get(e.id);
      if (!v) { v = new UtCharView(this.scene, e.def); this.utViews.set(e.id, v); }
      v.update(realDt, e);
      setDinoHp(v, e.hp, e.maxHp, e.alive);
      if (v.hpSprite) v.hpSprite.visible = true;
    }
    if (this.utViews.size) {
      for (const [id, v] of [...this.utViews]) {
        if (!list.some((e) => e.id === id)) { try { v.dispose(); } catch { /* ignore */ } this.utViews.delete(id); }
      }
    }
    if (this.utFx) this.utFx.update(realDt);
  }

  // v11: 거대 고양이 · 거대 개 뷰 동기화 (생성·제거 · 체력바 갱신)
  updatePets(realDt) {
    const pets = this.sandbox.pets || [];
    for (const p of pets) {
      let v = this.petViews.get(p.id);
      if (!v) { v = new PetView(this.scene, p.kind); this.petViews.set(p.id, v); }
      v.update(realDt, p);
      setDinoHp(v, p.hp, p.maxHp, p.alive);
      if (v.hpSprite) v.hpSprite.visible = p.alive;
    }
    if (this.petViews.size) {
      for (const [id, v] of [...this.petViews]) {
        if (!pets.some((p) => p.id === id)) { v.dispose(); this.petViews.delete(id); }
      }
    }
  }
  updatePlayerHazard(realDt) {
    const hz = this.sandbox.playerHazard;
    if (hz && hz !== 'lion') {
      // 위험지대에 들어가 있으면 화면 가장자리가 붉게 물들고 낮은 경고음
      this._hzT = (this._hzT || 0) + realDt;
      if (this._hzT > 0.5) {
        this._hzT = 0;
        if (this.ui) this.ui.flashOverlay(hz === 'lava' ? '255,96,24' : '120,220,60', 0.22);
        const au = this.audio;
        if (au._gate && au._gate('hzLoop', 430)) au._noise({ type: 'lowpass', freq: hz === 'lava' ? 300 : 260, freqTo: 140, dur: 0.22, gain: 0.14 });
      }
      if (hz !== this._lastHazToast) {
        this._lastHazToast = hz;
        if (this.ui) this.ui.toast(hz === 'lava' ? '🔥 뜨거워!! 어서 나와!' : '☣️ 산성이다!! 어서 나와!');
      }
    } else if (!hz) this._lastHazToast = null;
  }

}
