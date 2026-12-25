// stages.js — 스테이지 절차 생성 (🌳 공원 기본 + 테스트 실험실 · 철골 아레나 · 우주기지)
import * as THREE from '../vendor/three.module.js';
import { STAGES, DINO_SPECIES } from './config.js?v=6';
import { getLayout } from './layout.js?v=6';
// 우리 이름판용 간단 표기(긴 이름은 짧은 제목으로)
const DINO_SPECIES_UI = Object.fromEntries(DINO_SPECIES.map((s) => [s.id, {
  name: s.name, locked: !!s.locked,
  short: ({ trex: '티라노사우루스', spino: '스피노사우루스', raptor: '랩터 군단', baryonyx: '바리오닉스', carno: '카르노타우루스', giga: '기가노토사우루스', allo: '알로사우루스', dilo: '딜로포사우루스', indominus: '인도미누스 렉스', drex: 'D-렉스' })[s.id] || s.name,
}]));

function tex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ── 공통 벽면/바닥 메시 ─────────────────────────────────────
function plane(w, h, mat, pos, rot) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  m.receiveShadow = true;
  return m;
}

function buildShell(group, st, floorMat, wallMat, ceilMat) {
  const { halfX: hx, halfZ: hz, height: H } = st;
  const W = hx * 2, D = hz * 2;
  const floor = plane(W, D, floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  floor.receiveShadow = true;
  group.add(floor);
  // 벽 4면(안쪽을 향함 → 카메라가 밖에 있으면 뒤집혀 보이지 않아 디오라마처럼 보임)
  group.add(plane(W, H, wallMat, [0, H / 2, -hz], [0, 0, 0]));
  group.add(plane(W, H, wallMat, [0, H / 2, hz], [0, Math.PI, 0]));
  group.add(plane(D, H, wallMat, [-hx, H / 2, 0], [0, Math.PI / 2, 0]));
  group.add(plane(D, H, wallMat, [hx, H / 2, 0], [0, -Math.PI / 2, 0]));
  if (ceilMat) {
    const ceil = plane(W, D, ceilMat, [0, H, 0], [Math.PI / 2, 0, 0]);
    group.add(ceil);
  }
  return { floor };
}

function signMesh(text, w, h, { bg = '#0f172a', fg = '#67e8f9', border = '#22d3ee', font = '900 120px system-ui, sans-serif', sub = '' } = {}) {
  const t = tex(512, (g, s) => {
    g.fillStyle = bg; g.fillRect(0, 0, s, s);
    g.strokeStyle = border; g.lineWidth = 14; rr(g, 16, 16, s - 32, s - 32, 26); g.stroke();
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, s / 2, sub ? s * 0.42 : s / 2);
    if (sub) { g.font = '700 64px system-ui, sans-serif'; g.fillStyle = fg; g.globalAlpha = 0.8; g.fillText(sub, s / 2, s * 0.68); }
  });
  const mat = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return m;
}

// ── 🧪 테스트 실험실 ─────────────────────────────────────────
function buildLab(group, st) {
  const { halfX: hx, halfZ: hz, height: H } = st;
  const floorTex = tex(1024, (g, s) => {
    g.fillStyle = '#e9eef5'; g.fillRect(0, 0, s, s);
    // 타일 미세 격자
    g.strokeStyle = 'rgba(160,178,200,0.35)'; g.lineWidth = 1.5;
    const n = 24;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo((i * s) / n, 0); g.lineTo((i * s) / n, s); g.stroke();
      g.beginPath(); g.moveTo(0, (i * s) / n); g.lineTo(s, (i * s) / n); g.stroke();
    }
    // 굵은 계측 격자 (1m)
    g.strokeStyle = 'rgba(92,124,160,0.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 6; i++) {
      g.beginPath(); g.moveTo((i * s) / 6, 0); g.lineTo((i * s) / 6, s); g.stroke();
      g.beginPath(); g.moveTo(0, (i * s) / 6); g.lineTo(s, (i * s) / 6); g.stroke();
    }
    // 중앙 타겟 원
    const cx = s / 2;
    g.strokeStyle = '#0ea5c6'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cx, s * 0.17, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#f97316'; g.lineWidth = 7; g.beginPath(); g.arc(cx, cx, s * 0.105, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(14,165,198,0.12)'; g.beginPath(); g.arc(cx, cx, s * 0.105, 0, Math.PI * 2); g.fill();
    // 가장자리 위험 표시 줄무늬
    const bw = s * 0.045;
    g.save();
    for (let i = 0; i < 5; i++) {
      const y = i === 0 ? 0 : i === 1 ? bw : i === 2 ? s - bw * 2 : i === 3 ? s - bw : i === 4 ? s : 0;
      void y;
    }
    g.restore();
    g.lineWidth = bw * 0.7;
    for (let k = 0; k < 4; k++) {
      g.save();
      g.translate(cx, cx); g.rotate((k * Math.PI) / 2);
      g.strokeStyle = '#fbbf24'; g.beginPath(); g.moveTo(-cx + bw, -cx + bw * 0.9); g.lineTo(cx - bw, -cx + bw * 0.9); g.stroke();
      g.strokeStyle = '#1f2937'; g.setLineDash([bw * 0.8, bw * 0.8]); g.beginPath(); g.moveTo(-cx + bw, -cx + bw * 0.9); g.lineTo(cx - bw, -cx + bw * 0.9); g.stroke();
      g.setLineDash([]);
      g.restore();
    }
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55, metalness: 0.05 });
  const wallTex = tex(512, (g, s) => {
    g.fillStyle = '#f4f8fc'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#d7e2ee'; g.fillRect(0, s * 0.66, s, s * 0.34);
    g.fillStyle = '#0ea5c6'; g.fillRect(0, s * 0.63, s, s * 0.035);
    g.fillStyle = '#94a3b8'; g.fillRect(0, s * 0.955, s, s * 0.045);
    // 패널 이음새
    g.strokeStyle = 'rgba(120,145,175,0.5)'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo((i * s) / 4, 0); g.lineTo((i * s) / 4, s); g.stroke(); }
    const gr = g.createLinearGradient(0, 0, 0, s * 0.3); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s * 0.3);
  }, [2, 1]);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.75, metalness: 0.02 });
  const ceilTex = tex(256, (g, s) => {
    g.fillStyle = '#dde5ee'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#b8c6d6'; g.lineWidth = 4;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo((i * s) / 4, 0); g.lineTo((i * s) / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke(); }
  }, [3, 3]);
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.8 });
  buildShell(group, st, floorMat, wallMat, ceilMat);

  // 천장 조명 패널
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
    if (ix !== 0 && iz !== 0) continue;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.5), lightMat);
    panel.position.set(ix * 2.6, H - 0.06, iz * 2.6);
    panel.rotation.y = ix === 0 && iz !== 0 ? Math.PI / 2 : 0;
    group.add(panel);
  }
  // 벽 사인 & 스크린
  const sign = signMesh('RAGDOL', 3.4, 1.3, { bg: '#0b2545', fg: '#67e8f9', border: '#22d3ee', sub: 'TEST LAB' });
  sign.position.set(0, H * 0.72, -hz + 0.03); group.add(sign);
  for (const sx of [-1, 1]) {
    const scr = signMesh(sx < 0 ? 'HP' : 'DMG', 1.1, 1.1, { bg: '#07202e', fg: '#fbbf24', border: '#0ea5c6', font: '900 120px system-ui, sans-serif' });
    scr.position.set(sx * hx * 0.55, H * 0.62, -hz + 0.03); group.add(scr);
  }
  // 벽면 강조 스트립 (발광)
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, toneMapped: false });
  const strip = (w, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), stripMat); m.position.set(x, y, z); group.add(m); return m; };
  strip(hx * 2 - 0.4, 0.06, 0, H - 0.35, -hz + 0.05);
  strip(0.06, hz * 2 - 0.4, -hx + 0.05, H - 0.35, 0);
  strip(0.06, hz * 2 - 0.4, hx - 0.05, H - 0.35, 0);
  // 코너 소품 크레이트
  const crates = [[-hx + 0.75, -hz + 0.7, 0xff8c42], [hx - 0.7, -hz + 0.65, 0x38bdf8], [-hx + 0.7, hz - 0.65, 0x34d399], [hx - 0.75, hz - 0.7, 0xf472b6]];
  for (const [x, z, c] of crates) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.72), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }));
    box.position.set(x, 0.36, z); box.castShadow = true; box.receiveShadow = true; box.rotation.y = (x * z) * 0.3; group.add(box);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.76), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
    top.position.set(x, 0.74, z); top.rotation.y = box.rotation.y; group.add(top);
  }
  return {
    ambient: 0.75, hemiSky: 0xffffff, hemiGround: 0x9fb4c8, sunColor: 0xfff6e8, sunIntensity: 2.4, sunPos: [6, 11, 8],
    fill: [0x9ad8ff, 14, [0, 3.2, 3]],
    bg: 0xdce6f2, fog: [0xdce6f2, 22, 60],
  };
}

// ── 🏟️ 철골 아레나 ──────────────────────────────────────────
function buildArena(group, st) {
  const { halfX: hx, halfZ: hz, height: H } = st;
  const floorTex = tex(1024, (g, s) => {
    g.fillStyle = '#232830'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 5000; i++) {
      const x = Math.random() * s, y = Math.random() * s;
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.12)';
      g.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    // 균열
    g.strokeStyle = 'rgba(10,12,15,0.6)'; g.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      let x = Math.random() * s, y = Math.random() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 90; y += (Math.random() - 0.5) * 90; g.lineTo(x, y); }
      g.stroke();
    }
    const cx = s / 2;
    // 노란 위험 원
    g.strokeStyle = '#f59e0b'; g.lineWidth = 16; g.beginPath(); g.arc(cx, cx, s * 0.2, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(245,158,11,0.35)'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cx, s * 0.27, 0, Math.PI * 2); g.stroke();
    g.save(); g.translate(cx, cx); g.fillStyle = 'rgba(245,158,11,0.16)'; g.beginPath(); g.arc(0, 0, s * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(245,158,11,0.5)'; g.font = '900 54px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('ARENA', 0, 18); g.restore();
    // 외곽 해저드 스트라이프
    const bw = s * 0.04; g.save(); g.translate(cx, cx);
    for (let k = 0; k < 4; k++) {
      g.save(); g.rotate((k * Math.PI) / 2);
      g.fillStyle = '#f59e0b'; g.fillRect(-cx, -cx, s, bw);
      g.fillStyle = '#15181d';
      for (let i = -8; i < 12; i++) { g.beginPath(); g.moveTo(i * bw * 1.6, -cx); g.lineTo(i * bw * 1.6 + bw * 0.8, -cx); g.lineTo(i * bw * 1.6 + bw * 0.8 + bw, -cx + bw); g.lineTo(i * bw * 1.6 + bw, -cx + bw); g.closePath(); g.fill(); }
      g.restore();
    }
    g.restore();
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.18 });
  const wallTex = tex(512, (g, s) => {
    g.fillStyle = '#1b2029'; g.fillRect(0, 0, s, s);
    // 골판지 강판 리브
    for (let i = 0; i < 16; i++) {
      const x = (i * s) / 16;
      const gr = g.createLinearGradient(x, 0, x + s / 16, 0);
      gr.addColorStop(0, '#141920'); gr.addColorStop(0.5, '#2a3140'); gr.addColorStop(1, '#141920');
      g.fillStyle = gr; g.fillRect(x, 0, s / 16, s);
    }
    g.fillStyle = 'rgba(245,158,11,0.85)'; g.fillRect(0, s * 0.14, s, s * 0.035);
    g.fillStyle = '#0d1015'; g.fillRect(0, s * 0.9, s, s * 0.1);
    // 리벳
    g.fillStyle = 'rgba(200,210,225,0.35)';
    for (let i = 0; i < 16; i++) for (const y of [s * 0.1, s * 0.55, s * 0.86]) { g.beginPath(); g.arc((i + 0.5) * s / 16, y, 3, 0, Math.PI * 2); g.fill(); }
  }, [2, 1]);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.55, metalness: 0.55 });
  const ceilTex = tex(256, (g, s) => {
    g.fillStyle = '#0f1318'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#202836'; g.lineWidth = 10;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke(); }
  }, [3, 3]);
  const ceilMat = new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.6, metalness: 0.5 });
  buildShell(group, st, floorMat, wallMat, ceilMat);

  // 철골 기둥 & 보
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a5567, roughness: 0.45, metalness: 0.7 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x2b323e, roughness: 0.5, metalness: 0.65 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.26, H, 0.26), steel);
    col.position.set(sx * (hx - 0.16), H / 2, sz * (hz - 0.16)); col.castShadow = true; group.add(col);
  }
  // 벽 상단 수평 거더
  const girder = (w, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), steelDark); m.position.set(x, y, z); group.add(m); };
  girder(hx * 2, 0.24, 0, H - 0.5, -hz + 0.2);
  girder(hx * 2, 0.24, 0, H - 0.5, hz - 0.2);
  girder(0.24, hz * 2, -hx + 0.2, H - 0.5, 0);
  girder(0.24, hz * 2, hx - 0.2, H - 0.5, 0);
  // 대각 브레이스
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.6, 0.14), steel);
      br.position.set(sx * (hx - 0.32), H - 1.4, sz * (hz - 0.24)); br.rotation.z = sx * 0.6; group.add(br);
    }
  }
  // 사인
  const sign = signMesh('ARENA', 4.0, 1.5, { bg: '#15181f', fg: '#f59e0b', border: '#f59e0b', sub: 'STEEL DOME', font: '900 130px system-ui, sans-serif' });
  sign.position.set(0, H * 0.7, -hz + 0.04); group.add(sign);
  // 스포트라이트 설비 (발광 패널 + 바디)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.36), steelDark);
    housing.position.set(sx * (hx - 1.5), H - 0.75, sz * (hz - 1.3)); group.add(housing);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.26), lampMat);
    lamp.position.set(sx * (hx - 1.5), H - 0.9, sz * (hz - 1.3)); lamp.rotation.x = 0.5; group.add(lamp);
  }
  // 가운데 상단 조명
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.18, 20), steelDark);
  lamp.position.set(0, H - 0.2, 0); group.add(lamp);
  const lampGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 20), new THREE.MeshBasicMaterial({ color: 0xfff1d6, toneMapped: false }));
  lampGlow.position.set(0, H - 0.31, 0); group.add(lampGlow);
  // 배럴 & 타이어 소품
  for (const [x, z, c] of [[-hx + 0.6, -hz + 0.6, 0xd97706], [hx - 0.6, -hz + 0.6, 0xb91c1c], [-hx + 0.6, hz - 0.6, 0x1d4ed8], [hx - 0.6, hz - 0.6, 0xd97706]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.82, 16), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.4 }));
    b.position.set(x, 0.41, z); b.castShadow = true; group.add(b);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.025, 6, 20), steel); rim.rotation.x = Math.PI / 2; rim.position.set(x, 0.55, z); group.add(rim);
  }
  return {
    ambient: 0.42, hemiSky: 0x9fb8ff, hemiGround: 0x2a1f16, sunColor: 0xffe2b8, sunIntensity: 2.6, sunPos: [5, 10, 7],
    fill: [0xff9b4a, 22, [-3.5, 3.5, -2.5]],
    bg: 0x0b0e14, fog: [0x0b0e14, 30, 85],
  };
}

// ── 🪐 우주기지 ─────────────────────────────────────────────
function buildSpace(group, st) {
  const { halfX: hx, halfZ: hz, height: H } = st;
  const floorTex = tex(1024, (g, s) => {
    g.fillStyle = '#0a1322'; g.fillRect(0, 0, s, s);
    // 회로 기판 패턴
    g.strokeStyle = 'rgba(56,189,248,0.5)'; g.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      let x = Math.random() * s, y = Math.random() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { if (Math.random() < 0.5) x += (Math.random() - 0.5) * 220; else y += (Math.random() - 0.5) * 220; g.lineTo(x, y); }
      g.stroke();
      g.fillStyle = 'rgba(103,232,249,0.75)'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    }
    // 패널 격자
    g.strokeStyle = 'rgba(30,64,110,0.9)'; g.lineWidth = 5;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo((i * s) / 8, 0); g.lineTo((i * s) / 8, s); g.stroke(); g.beginPath(); g.moveTo(0, (i * s) / 8); g.lineTo(s, (i * s) / 8); g.stroke(); }
    const cx = s / 2;
    // 중앙 발광 링
    g.strokeStyle = 'rgba(103,232,249,0.85)'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cx, s * 0.2, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(139,92,246,0.6)'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cx, s * 0.27, 0, Math.PI * 2); g.stroke();
  });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.32, metalness: 0.55, emissive: 0x0a1c33, emissiveIntensity: 0.55 });
  // 바닥만 만들고 벽은 힘장(반투명 격자)
  const floor = plane(hx * 2, hz * 2, floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  group.add(floor);

  const fieldTex = tex(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.strokeStyle = 'rgba(103,232,249,0.55)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo((i * s) / 4, 0); g.lineTo((i * s) / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke(); }
    g.fillStyle = 'rgba(103,232,249,0.35)';
    for (let i = 1; i < 4; i++) for (let j = 1; j < 4; j++) { g.beginPath(); g.arc((i * s) / 4, (j * s) / 4, 3, 0, Math.PI * 2); g.fill(); }
  }, [3, 2]);
  const fieldMat = new THREE.MeshBasicMaterial({ map: fieldTex, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  group.add(plane(hx * 2, H, fieldMat, [0, H / 2, -hz], [0, 0, 0]));
  group.add(plane(hx * 2, H, fieldMat, [0, H / 2, hz], [0, Math.PI, 0]));
  group.add(plane(hz * 2, H, fieldMat, [-hx, H / 2, 0], [0, Math.PI / 2, 0]));
  group.add(plane(hz * 2, H, fieldMat, [hx, H / 2, 0], [0, -Math.PI / 2, 0]));
  // 천장도 힘장 (보이지 않게 아주 옅게)
  const ceilField = plane(hx * 2, hz * 2, new THREE.MeshBasicMaterial({ map: fieldTex, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), [0, H, 0], [Math.PI / 2, 0, 0]);
  group.add(ceilField);

  // 모서리 발광 프레임 기둥
  const frameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, H, 0.12), new THREE.MeshStandardMaterial({ color: 0x1e3a5f, metalness: 0.7, roughness: 0.3, emissive: 0x0c4a6e, emissiveIntensity: 0.8 }));
    post.position.set(sx * (hx - 0.08), H / 2, sz * (hz - 0.08)); group.add(post);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, H * 0.86, 0.05), frameMat);
    strip.position.set(sx * (hx - 0.15), H / 2, sz * (hz - 0.15)); group.add(strip);
  }
  // 바닥 테두리 발광 링
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, toneMapped: false });
  for (const [w, d, x, z] of [[hx * 2, 0.07, 0, -hz + 0.1], [hx * 2, 0.07, 0, hz - 0.1], [0.07, hz * 2, -hx + 0.1, 0], [0.07, hz * 2, hx - 0.1, 0]]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), edgeMat); e.position.set(x, 0.03, z); group.add(e);
  }

  // 별밖 우주 배경: 별 + 행성 + 성운
  const starGeo = new THREE.BufferGeometry();
  const N = 1100;
  const sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
    const r = 70 + Math.random() * 60;
    const sq = Math.sqrt(1 - u * u);
    sp[i * 3] = Math.cos(a) * sq * r; sp[i * 3 + 1] = u * r; sp[i * 3 + 2] = Math.sin(a) * sq * r;
    const tint = Math.random();
    const b = 0.55 + Math.random() * 0.45;
    sc[i * 3] = b * (tint < 0.2 ? 0.75 : 1); sc[i * 3 + 1] = b * (tint < 0.2 ? 0.85 : 0.95); sc[i * 3 + 2] = b;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 1.9, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }));
  stars.frustumCulled = false;
  group.add(stars);

  // 행성
  const planetTex = tex(512, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, '#1d4ed8'); gr.addColorStop(0.5, '#2563eb'); gr.addColorStop(1, '#1e3a8a');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(${60 + Math.random() * 60},${150 + Math.random() * 70},${90 + Math.random() * 60},0.55)`;
      g.beginPath(); g.ellipse(Math.random() * s, s * (0.15 + Math.random() * 0.7), 20 + Math.random() * 70, 8 + Math.random() * 26, Math.random() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 20; i++) {
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 30 + Math.random() * 60, 5 + Math.random() * 10, Math.random(), 0, Math.PI * 2); g.fill();
    }
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(11, 40, 28), new THREE.MeshStandardMaterial({ map: planetTex, roughness: 0.9, metalness: 0, emissive: 0x0b1e4a, emissiveIntensity: 0.5 }));
  planet.position.set(-20, 16, -40);
  group.add(planet);
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.95 }));
  moon.position.set(24, 22, -36); group.add(moon);
  // 성운 스프라이트
  const nebTex = tex(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  for (const [x, y, z, c, sc2] of [[28, 20, -48, 0x7c3aed, 44], [-10, 26, -52, 0x0ea5e9, 38], [6, 8, -50, 0xdb2777, 30]]) {
    const neb = new THREE.Sprite(new THREE.SpriteMaterial({ map: nebTex, color: c, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    neb.position.set(x, y, z); neb.scale.setScalar(sc2); group.add(neb);
  }
  // 떠다니는 화물 상자 (장식)
  const floats = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55), new THREE.MeshStandardMaterial({ color: [0x64748b, 0x3b82f6, 0x8b5cf6, 0xf59e0b, 0x14b8a6][i], roughness: 0.4, metalness: 0.55 }));
    const a = (i / 5) * Math.PI * 2 + 0.6;
    b.position.set(Math.cos(a) * (hx - 0.9), 1.4 + i * 0.75, Math.sin(a) * (hz - 0.9));
    group.add(b);
    floats.push({ m: b, y0: b.position.y, ph: i * 1.3 });
  }
  // 기지 사인
  const sign = signMesh('ORBIT-9', 3.4, 1.1, { bg: '#060b18', fg: '#67e8f9', border: '#8b5cf6', sub: 'LOW GRAVITY BAY', font: '900 108px system-ui, sans-serif' });
  // 사인은 천장 쪽에 매달린 홀로그램 패널로
  const signPivot = new THREE.Group();
  signPivot.position.set(0, H - 1.3, -hz + 0.6);
  signPivot.add(sign);
  group.add(signPivot);

  return {
    ambient: 0.36, hemiSky: 0x8fb8ff, hemiGround: 0x101a2e, sunColor: 0xdbeafe, sunIntensity: 2.3, sunPos: [6, 12, 8],
    fill: [0x67e8f9, 18, [0, 2.6, 3]],
    bg: 0x03040c, fog: null,
    update(dt, t) {
      planet.rotation.y += dt * 0.03;
      moon.rotation.y += dt * 0.04;
      signPivot.position.y = H - 1.3 + Math.sin(t * 1.2) * 0.06;
      for (const f of floats) {
        f.m.position.y = f.y0 + Math.sin(t * 0.9 + f.ph) * 0.22;
        f.m.rotation.y += dt * 0.4; f.m.rotation.x += dt * 0.18;
      }
      stars.rotation.y += dt * 0.004;
    },
  };
}

// ── 🌳 공원 (기본 맵, 72m × 72m) ────────────────────────────
function buildPoolBreakables(group, layout) {
  const map = new Map();
  // 나무 상자 텍스처
  const crateTex = tex(128, (g, s) => {
    g.fillStyle = '#b9834a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(90,55,25,0.55)'; g.lineWidth = 3;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, (i * s) / 4); g.lineTo(s, (i * s) / 4); g.stroke(); }
    g.strokeStyle = 'rgba(70,40,15,0.6)'; g.lineWidth = 10; g.strokeRect(5, 5, s - 10, s - 10);
    g.lineWidth = 8; g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.moveTo(s - 10, 10); g.lineTo(10, s - 10); g.stroke();
    g.fillStyle = 'rgba(255,235,200,0.35)'; for (const [x, y] of [[12, 12], [s - 12, 12], [12, s - 12], [s - 12, s - 12]]) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  });
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8, metalness: 0.02 });
  const plankMat = new THREE.MeshStandardMaterial({ color: 0xa9743f, roughness: 0.85 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xb54a3a, roughness: 0.9 });
  const strawMat = new THREE.MeshStandardMaterial({ color: 0xe3cc84, roughness: 0.9 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.8 });
  const signTex = tex(256, (g, s) => {
    g.fillStyle = '#f3e3b8'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#7a4f28'; g.lineWidth = 18; g.strokeRect(9, 9, s - 18, s - 18);
    g.fillStyle = '#5a3a1c'; g.font = '900 56px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('공원 안내', s / 2, s * 0.38); g.font = '700 34px system-ui, sans-serif'; g.fillText('🌳 산책로 · 분수', s / 2, s * 0.68);
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.8 });

  const seedOf = (id) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) + 1; };
  const rnd = (s) => { let a = s >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

  for (const b of layout.breakables) {
    const g = new THREE.Group();
    g.position.set(b.x, 0, b.z); g.rotation.y = b.yaw;
    const solid = new THREE.Group(); const rubble = new THREE.Group(); rubble.visible = false;
    g.add(solid); g.add(rubble);
    const R = rnd(seedOf(b.id));
    const addPlankRubble = (count, w = 0.62, h = 0.05, d = 0.14) => {
      for (let i = 0; i < count; i++) {
        const m = cast(new THREE.Mesh(new THREE.BoxGeometry(w * (0.5 + R() * 0.6), h, d * (0.6 + R() * 0.7)), plankMat));
        const a = R() * Math.PI * 2, r = 0.3 + R() * (b.radius + 0.7);
        m.position.set(Math.cos(a) * r, 0.05 + R() * 0.12, Math.sin(a) * r);
        m.rotation.set((R() - 0.5) * 0.5, R() * 6.28, (R() - 0.5) * 0.5);
        rubble.add(m);
      }
    };
    if (b.type === 'crateTower') {
      const cg = new THREE.BoxGeometry(0.62, 0.6, 0.62);
      const crates = [[-0.33, 0.31, -0.33, 0], [0.33, 0.31, -0.33, 0], [-0.33, 0.31, 0.33, 0], [0.33, 0.31, 0.33, 0], [-0.2, 0.92, 0.05, 0.35], [0.28, 0.92, -0.05, -0.25], [0, 1.53, 0, 0.12], [0.08, 2.14, -0.05, 0.5]];
      for (const [x, y, z, ry] of crates) { const m = cast(new THREE.Mesh(cg, crateMat)); m.position.set(x, y, z); m.rotation.y = ry; solid.add(m); }
      addPlankRubble(14, 0.6, 0.05, 0.16);
    } else if (b.type === 'scarecrow') {
      const post = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 2.0, 8), woodMat)); post.position.y = 1.0; solid.add(post);
      const bar = cast(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), woodMat)); bar.position.y = 1.45; solid.add(bar);
      const body = cast(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.24), clothMat)); body.position.y = 1.36; solid.add(body);
      const head = cast(new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), strawMat)); head.position.y = 1.84; solid.add(head);
      const hat = cast(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.28, 8), darkMat)); hat.position.y = 2.08; solid.add(hat);
      for (const sx of [-1, 1]) {
        const hand = cast(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 6), strawMat)); hand.rotation.z = sx * -Math.PI / 2; hand.position.set(sx * 0.78, 1.45, 0); solid.add(hand);
      }
      addPlankRubble(8, 0.5, 0.05, 0.14);
      for (let i = 0; i < 3; i++) { const c = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.08), clothMat)); c.position.set((R() - 0.5) * 1.6, 0.1 + R() * 0.1, (R() - 0.5) * 1.6); c.rotation.set(R() * 3, R() * 6, 0); rubble.add(c); }
    } else if (b.type === 'sign') {
      const post = cast(new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.1), woodMat)); post.position.y = 0.75; solid.add(post);
      const board = cast(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.66, 0.07), [woodMat, woodMat, woodMat, woodMat, signMat, woodMat])); board.position.y = 1.38; solid.add(board);
      addPlankRubble(6, 0.5, 0.05, 0.12);
      const piece = cast(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.33, 0.07), signMat)); piece.position.set(0.3, 0.1, 0.3); piece.rotation.x = -1.2; piece.rotation.z = 0.4; rubble.add(piece);
    } else if (b.type === 'bench') {
      const seat = cast(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.46), woodMat)); seat.position.y = 0.5; solid.add(seat);
      const back = cast(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.44, 0.07), woodMat)); back.position.set(0, 0.82, -0.22); back.rotation.x = -0.12; solid.add(back);
      for (const sx of [-1, 1]) { const leg = cast(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.44), darkMat)); leg.position.set(sx * 0.72, 0.25, 0); solid.add(leg); }
      addPlankRubble(10, 0.7, 0.06, 0.18);
    } else if (b.type === 'fence') {
      for (const y of [0.3, 0.62]) { const rail = cast(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.06), whiteMat)); rail.position.y = y; solid.add(rail); }
      for (let i = -2; i <= 2; i++) { const p = cast(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.82, 0.05), whiteMat)); p.position.set(i * 0.4, 0.41, 0); solid.add(p); }
      addPlankRubble(7, 0.5, 0.05, 0.1);
    }
    for (const m of rubble.children) m.castShadow = false;
    group.add(g);
    map.set(b.id, { g, solid, rubble, broken: false, type: b.type });
  }
  return map;
}

function buildPark(group, st, layout) {
  const HX = layout.halfX ?? layout.half, HZ = layout.halfZ ?? layout.half, S = 2048;
  const rng = mulberry32Local(20261225);
  const PPM = S / (2 * HX);          // 균일 축척(px/m) — 원·정사각형이 찌그러지지 않게
  const cx = S / 2, cz = HZ * PPM;   // 월드 (0,0) 의 캔버스 좌표
  const wx = (x) => cx + x * PPM, wz = (z) => cz + z * PPM;
  const m2c = (m) => m * PPM;

  // ── 바닥(잔디 + 공원 산책로 + 도시 아스팔트 + 쥬라기 공원 흙) ──
  const groundTex = tex(S, (g, s) => {
    g.fillStyle = '#7dbf4c'; g.fillRect(0, 0, s, s);
    const greens = ['#8ccf5a', '#74b542', '#86c852', '#6fae3e', '#93d45f', '#7ac247'];
    for (let i = 0; i < 5200; i++) {
      g.globalAlpha = 0.16 + rng() * 0.24;
      g.fillStyle = greens[(rng() * greens.length) | 0];
      g.beginPath(); g.ellipse(rng() * s, rng() * s, 6 + rng() * 24, 4 + rng() * 14, rng() * 3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    const pathCol = '#dbcda8', curbCol = '#b4a47e', joint = 'rgba(140,112,72,0.30)';
    const setStroke = (col, lw) => { g.strokeStyle = col; g.lineWidth = m2c(lw); g.lineCap = 'butt'; };
    // 광장
    g.fillStyle = curbCol; g.beginPath(); g.arc(cx, cz, m2c(layout.plazaR + 0.22), 0, Math.PI * 2); g.fill();
    g.fillStyle = pathCol; g.beginPath(); g.arc(cx, cz, m2c(layout.plazaR), 0, Math.PI * 2); g.fill();
    // 십자 산책로 + 둘레 산책로 (테두리 → 바닥) — 공원 핵심(±100m) 안에서만
    setStroke(curbCol, layout.pathHalf * 2 + 0.44);
    g.beginPath(); g.moveTo(cx, wz(-100)); g.lineTo(cx, wz(100)); g.moveTo(wx(-100), cz); g.lineTo(wx(100), cz); g.stroke();
    setStroke(curbCol, layout.ringHalf * 2 + 0.44);
    g.beginPath(); g.arc(cx, cz, m2c(layout.ringR), 0, Math.PI * 2); g.stroke();
    setStroke(pathCol, layout.pathHalf * 2);
    g.beginPath(); g.moveTo(cx, wz(-100)); g.lineTo(cx, wz(100)); g.moveTo(wx(-100), cz); g.lineTo(wx(100), cz); g.stroke();
    setStroke(pathCol, layout.ringHalf * 2);
    g.beginPath(); g.arc(cx, cz, m2c(layout.ringR), 0, Math.PI * 2); g.stroke();
    // 벽돌 줄눈
    g.strokeStyle = joint; g.lineWidth = 2;
    for (let d = -100; d <= 100; d += 0.58) {
      const c = wz(d), ax = cx - m2c(layout.pathHalf), bx = cx + m2c(layout.pathHalf);
      g.beginPath(); g.moveTo(ax, c); g.lineTo(bx, c); g.stroke();
      const c2 = wx(d), ay = cz - m2c(layout.pathHalf), by = cz + m2c(layout.pathHalf);
      g.beginPath(); g.moveTo(c2, ay); g.lineTo(c2, by); g.stroke();
    }
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * m2c(layout.ringR - layout.ringHalf), cz + Math.sin(a) * m2c(layout.ringR - layout.ringHalf));
      g.lineTo(cx + Math.cos(a) * m2c(layout.ringR + layout.ringHalf), cz + Math.sin(a) * m2c(layout.ringR + layout.ringHalf)); g.stroke();
    }
    // 광장 무늬
    g.strokeStyle = 'rgba(140,112,72,0.38)'; g.lineWidth = 3;
    for (const rr0 of [3.4, 4.9, 6.4, 7.9]) { g.beginPath(); g.arc(cx, cz, m2c(rr0), 0, Math.PI * 2); g.stroke(); }
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * m2c(3.4), cz + Math.sin(a) * m2c(3.4)); g.lineTo(cx + Math.cos(a) * m2c(layout.plazaR), cz + Math.sin(a) * m2c(layout.plazaR)); g.stroke(); }
    g.fillStyle = '#c9b992'; g.beginPath(); g.arc(cx, cz, m2c(3.35), 0, Math.PI * 2); g.fill();
    // 꽃밭 흙
    for (const fb of layout.flowerBeds) {
      g.fillStyle = '#8a6a45'; g.beginPath(); g.arc(wx(fb.x), wz(fb.z), m2c(fb.r + 0.12), 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6b4a2f'; g.beginPath(); g.arc(wx(fb.x), wz(fb.z), m2c(fb.r), 0, Math.PI * 2); g.fill();
    }
    const rectM = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(wx(x0), wz(z0), (x1 - x0) * PPM, (z1 - z0) * PPM); };

    // ── 🏙️ 도시 구역 (x 102..150) ──
    rectM(102, -98, 150, 98, '#9c9a94');            // 도시 바닥(블록·인도)
    rectM(100, -4.5, 150, 4.5, '#3f4347');          // 동서 대로 (공원 십자 산책로와 연결)
    rectM(118, -98, 124, 98, '#3f4347');            // 남북 거리
    // 인도(밝은 회색)
    rectM(102, -6.5, 150, -4.5, '#c9c5bb'); rectM(102, 4.5, 150, 6.5, '#c9c5bb');
    rectM(116, -98, 118, 98, '#c9c5bb'); rectM(124, -98, 126, 98, '#c9c5bb');
    rectM(102, -98, 150, -96.4, '#c9c5bb'); rectM(102, 96.4, 150, 98, '#c9c5bb');
    // 차선 (중앙 노란선 + 흰 점선)
    g.strokeStyle = '#e8c64a'; g.lineWidth = m2c(0.16);
    g.beginPath(); g.moveTo(wx(104), wz(0)); g.lineTo(wx(150), wz(0)); g.stroke();
    g.beginPath(); g.moveTo(wx(121), wz(-98)); g.lineTo(wx(121), wz(98)); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = m2c(0.12); g.setLineDash([m2c(1.6), m2c(1.6)]);
    for (const zz of [-2.3, 2.3]) { g.beginPath(); g.moveTo(wx(105), wz(zz)); g.lineTo(wx(150), wz(zz)); g.stroke(); }
    for (const xx of [119.5, 122.5]) { g.beginPath(); g.moveTo(wx(xx), wz(-98)); g.lineTo(wx(xx), wz(98)); g.stroke(); }
    g.setLineDash([]);
    // 횡단보도 (흰 줄무늬)
    const zebraAlongZ = (x0, x1, z0, z1) => { g.fillStyle = 'rgba(245,245,240,0.92)'; for (let z = z0 + 0.25; z < z1 - 0.2; z += 0.85) g.fillRect(wx(x0), wz(z), (x1 - x0) * PPM, 0.42 * PPM); };
    const zebraAlongX = (x0, x1, z0, z1) => { g.fillStyle = 'rgba(245,245,240,0.92)'; for (let x = x0 + 0.25; x < x1 - 0.2; x += 0.85) g.fillRect(wx(x), wz(z0), 0.42 * PPM, (z1 - z0) * PPM); };
    zebraAlongZ(100.6, 103.2, -4.3, 4.3);   // 공원 → 도시 입구
    zebraAlongZ(114.2, 116.0, -4.3, 4.3); zebraAlongZ(126.0, 127.8, -4.3, 4.3);
    zebraAlongX(118.2, 123.8, -8.6, -6.9); zebraAlongX(118.2, 123.8, 6.9, 8.6);
    zebraAlongX(116.2, 117.8, -8.6, -6.9); zebraAlongX(124.2, 125.8, -8.6, -6.9);
    // 블록 바닥(건물 주변 포장)
    for (const [x0, x1, z0, z1] of [[104, 116, -96, -6.5], [126, 148, -96, -6.5], [104, 116, 6.5, 96], [126, 148, 6.5, 96]]) rectM(x0, z0, x1, z1, '#b4b0a6');

    // ── 🦖 쥬라기 공원 구역 (x -150..-102) ──
    rectM(-150, -98, -102, 98, '#44703a');           // 짙은 정글 잔디
    rectM(-150, -3, -100, 3, '#8b6b47');             // 입구 길 (공원 서쪽 산책로와 연결)
    rectM(-128, -96, -124, -3, '#8b6b47');           // 우리 사이 중앙 복도
    rectM(-132, 10, -108, 16, '#8b6b47');            // 초소 앞 광장길
    rectM(-145, 28, -135, 42, '#8b6b47');            // 보안요원 초소 마당
    for (const pen of (layout.pens || [])) {
      rectM(pen.x0 + 0.5, pen.z0 + 0.5, pen.x1 - 0.5, pen.z1 - 0.5, '#6e563c'); // 우리 흙바닥
      g.fillStyle = 'rgba(60,44,28,0.35)';
      for (let k = 0; k < 10; k++) { const px = pen.x0 + 2 + rng() * (pen.x1 - pen.x0 - 4), pz = pen.z0 + 2 + rng() * (pen.z1 - pen.z0 - 4); g.beginPath(); g.ellipse(wx(px), wz(pz), 0.6 * PPM + rng() * 0.8 * PPM, 0.4 * PPM + rng() * 0.5 * PPM, rng() * 3, 0, Math.PI * 2); g.fill(); }
    }
  });
  groundTex.anisotropy = 8;
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.93, metalness: 0 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.userData.ref = 'ground';
  group.add(ground);
  // 공원 바깥 잔디(지평선까지 — 140m 맵을 덮도록 확장)
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), new THREE.MeshStandardMaterial({ color: 0x6daa45, roughness: 1 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.y = -0.04; group.add(skirt);

  // ── 하늘 돔 + 구름 ──
  const skyTex = tex(64, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, '#3d8fe2'); gr.addColorStop(0.45, '#7cc0f2'); gr.addColorStop(0.72, '#b9e0fa'); gr.addColorStop(0.9, '#e6f5ff'); gr.addColorStop(1, '#f3fbff');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(330, 24, 14), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  sky.renderOrder = -10; group.add(sky);
  const cloudTex = tex(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    for (const [x, y, r] of [[0.5, 0.58, 0.24], [0.33, 0.6, 0.18], [0.67, 0.6, 0.19], [0.42, 0.46, 0.17], [0.6, 0.48, 0.15]]) {
      const gr = g.createRadialGradient(s * x, s * y, 0, s * x, s * y, s * r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(s * x, s * y, s * r, 0, Math.PI * 2); g.fill();
    }
  });
  const clouds = [];
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.9, depthWrite: false, fog: false, toneMapped: false }));
    const a = (i / 12) * Math.PI * 2 + rng() * 0.5, rad = 150 + rng() * 95;
    sp.position.set(Math.cos(a) * rad, 30 + rng() * 26, Math.sin(a) * rad);
    const sc = 34 + rng() * 26; sp.scale.set(sc * 1.9, sc, 1);
    sp.userData.speed = 0.35 + rng() * 0.45;
    group.add(sp); clouds.push(sp);
  }

  // ── 분수대 ──
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c1, roughness: 0.88, metalness: 0.02 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0xb8af9e, roughness: 0.9 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x5ec6ef, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.88, emissive: 0x0d3c52, emissiveIntensity: 0.35 });
  const fountain = new THREE.Group(); group.add(fountain);
  const fBase = new THREE.Mesh(new THREE.CylinderGeometry(3.02, 3.12, 0.46, 40), stoneMat); fBase.position.y = 0.23; fBase.castShadow = true; fBase.receiveShadow = true; fountain.add(fBase);
  const fRim = new THREE.Mesh(new THREE.TorusGeometry(2.94, 0.19, 10, 44), stoneDark); fRim.rotation.x = Math.PI / 2; fRim.position.y = 0.54; fRim.castShadow = true; fountain.add(fRim);
  const fWater = new THREE.Mesh(new THREE.CircleGeometry(2.8, 40), waterMat); fWater.rotation.x = -Math.PI / 2; fWater.position.y = 0.5; fountain.add(fWater);
  const fPed = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.56, 0.62, 16), stoneMat); fPed.position.y = 0.8; fPed.castShadow = true; fountain.add(fPed);
  const fBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.4, 0.22, 22), stoneMat); fBowl.position.y = 1.08; fBowl.castShadow = true; fountain.add(fBowl);
  const fBWater = new THREE.Mesh(new THREE.CircleGeometry(0.88, 24), waterMat); fBWater.rotation.x = -Math.PI / 2; fBWater.position.y = 1.2; fountain.add(fBWater);
  const fSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.5, 10), stoneDark); fSpire.position.y = 1.4; fountain.add(fSpire);
  const jetMat = new THREE.MeshBasicMaterial({ color: 0xd6f4ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const fJet = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 1.25, 10, 1, true), jetMat); fJet.position.y = 2.1; fountain.add(fJet);
  const fJet2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 0.8, 8, 1, true), jetMat); fJet2.position.y = 1.9; fJet2.rotation.z = 0.5; fountain.add(fJet2);
  const fJet3 = fJet2.clone(); fJet3.rotation.z = -0.5; fountain.add(fJet3);
  const drops = [];
  const dropGeo = new THREE.SphereGeometry(0.07, 6, 5);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe8f9ff, transparent: true, opacity: 0.8, toneMapped: false });
  for (let i = 0; i < 12; i++) { const d = new THREE.Mesh(dropGeo, dropMat); d.userData.a = (i / 12) * Math.PI * 2; d.userData.ph = rng(); fountain.add(d); drops.push(d); }
  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xcff2ff, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
  const ripples = [];
  for (let i = 0; i < 2; i++) { const rp = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 32), rippleMat.clone()); rp.rotation.x = -Math.PI / 2; rp.position.y = 0.515; fountain.add(rp); ripples.push(rp); }

  // ── 나무(인스턴스) ──
  const treeCount = layout.trees.length;
  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.46, 2.6, 7); trunkGeo.translate(0, 1.3, 0);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 }), Math.max(1, treeCount));
  trunkInst.castShadow = true; trunkInst.receiveShadow = true; trunkInst.frustumCulled = false;
  const blobGeo = new THREE.IcosahedronGeometry(1.5, 1);
  const leafInst = new THREE.InstancedMesh(blobGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true }), Math.max(1, treeCount * 2));
  leafInst.castShadow = true; leafInst.receiveShadow = true; leafInst.frustumCulled = false;
  const _o = new THREE.Object3D(); const _col = new THREE.Color();
  const leafCols = [0x4f9a3a, 0x5fb043, 0x3f8a34, 0x6cbf4e, 0x4a9c44];
  layout.trees.forEach((t, i) => {
    const s = t.scale;
    _o.position.set(t.x, 0, t.z); _o.rotation.set(0, t.seed * 6, 0); _o.scale.set(s, s, s); _o.updateMatrix(); trunkInst.setMatrixAt(i, _o.matrix);
    // 줄기 높이 2.6*s → 잎 중심 3.2*s
    _o.position.set(t.x, 3.25 * s, t.z); _o.rotation.set(t.seed * 4, t.seed * 7, 0); _o.scale.set(1.12 * s, 1.0 * s, 1.12 * s); _o.updateMatrix(); leafInst.setMatrixAt(i * 2, _o.matrix);
    leafInst.setColorAt(i * 2, _col.setHex(leafCols[i % leafCols.length]));
    _o.position.set(t.x + 0.55 * s, 4.25 * s, t.z - 0.35 * s); _o.rotation.set(t.seed * 2, t.seed * 3, 0); _o.scale.set(0.82 * s, 0.8 * s, 0.82 * s); _o.updateMatrix(); leafInst.setMatrixAt(i * 2 + 1, _o.matrix);
    leafInst.setColorAt(i * 2 + 1, _col.setHex(leafCols[(i + 2) % leafCols.length]));
  });
  trunkInst.instanceMatrix.needsUpdate = true; leafInst.instanceMatrix.needsUpdate = true; if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  group.add(trunkInst); group.add(leafInst);

  // ── 벤치(정적, 인스턴스) ──
  {
    const n = layout.benches.length;
    const seatG = new THREE.BoxGeometry(1.7, 0.08, 0.46), backG = new THREE.BoxGeometry(1.7, 0.44, 0.07), legG = new THREE.BoxGeometry(0.09, 0.5, 0.44);
    const seatI = new THREE.InstancedMesh(seatG, new THREE.MeshStandardMaterial({ color: 0x9c6b3d, roughness: 0.8 }), n);
    const backI = new THREE.InstancedMesh(backG, new THREE.MeshStandardMaterial({ color: 0x9c6b3d, roughness: 0.8 }), n);
    const legI = new THREE.InstancedMesh(legG, new THREE.MeshStandardMaterial({ color: 0x3f3a35, roughness: 0.7, metalness: 0.3 }), n * 2);
    for (const inst of [seatI, backI, legI]) { inst.castShadow = true; inst.receiveShadow = true; inst.frustumCulled = false; group.add(inst); }
    const put = (inst, idx, b, lx, ly, lz, rx = 0) => {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
      _o.position.set(b.x + lx * c + lz * s, ly, b.z - lx * s + lz * c);
      _o.rotation.set(rx, b.yaw, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); inst.setMatrixAt(idx, _o.matrix);
    };
    layout.benches.forEach((b, i) => {
      put(seatI, i, b, 0, 0.5, 0); put(backI, i, b, 0, 0.82, -0.22, -0.12);
      put(legI, i * 2, b, -0.72, 0.25, 0); put(legI, i * 2 + 1, b, 0.72, 0.25, 0);
    });
    seatI.instanceMatrix.needsUpdate = true; backI.instanceMatrix.needsUpdate = true; legI.instanceMatrix.needsUpdate = true;
  }

  // ── 가로등(인스턴스) ──
  {
    const n = layout.lamps.length;
    const poleG = new THREE.CylinderGeometry(0.055, 0.1, 3.2, 8); poleG.translate(0, 1.6, 0);
    const poleI = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x2f4638, roughness: 0.55, metalness: 0.4 }), n);
    const globeI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.19, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffe2a0, emissiveIntensity: 0.7, roughness: 0.4 }), n);
    const capI = new THREE.InstancedMesh(new THREE.ConeGeometry(0.26, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0x24382c, roughness: 0.6, metalness: 0.4 }), n);
    poleI.castShadow = true; poleI.receiveShadow = true; poleI.frustumCulled = false; globeI.frustumCulled = false; capI.castShadow = true; capI.frustumCulled = false;
    group.add(poleI); group.add(globeI); group.add(capI);
    layout.lamps.forEach((l, i) => {
      _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1);
      _o.position.set(l.x, 0, l.z); _o.updateMatrix(); poleI.setMatrixAt(i, _o.matrix);
      _o.position.set(l.x, 3.34, l.z); _o.updateMatrix(); globeI.setMatrixAt(i, _o.matrix);
      _o.position.set(l.x, 3.56, l.z); _o.updateMatrix(); capI.setMatrixAt(i, _o.matrix);
    });
    poleI.instanceMatrix.needsUpdate = true; globeI.instanceMatrix.needsUpdate = true; capI.instanceMatrix.needsUpdate = true;
  }

  // ── 쓰레기통(인스턴스) ──
  {
    const n = layout.bins.length;
    const binG = new THREE.CylinderGeometry(0.27, 0.24, 0.82, 12); binG.translate(0, 0.41, 0);
    const binI = new THREE.InstancedMesh(binG, new THREE.MeshStandardMaterial({ color: 0x3d6b52, roughness: 0.7, metalness: 0.25 }), n);
    const lidI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 12), new THREE.MeshStandardMaterial({ color: 0x2a4a3a, roughness: 0.6, metalness: 0.3 }), n);
    binI.castShadow = true; lidI.castShadow = true; binI.frustumCulled = false; lidI.frustumCulled = false;
    group.add(binI); group.add(lidI);
    layout.bins.forEach((b, i) => {
      _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1);
      _o.position.set(b.x, 0, b.z); _o.updateMatrix(); binI.setMatrixAt(i, _o.matrix);
      _o.position.set(b.x, 0.86, b.z); _o.updateMatrix(); lidI.setMatrixAt(i, _o.matrix);
    });
    binI.instanceMatrix.needsUpdate = true; lidI.instanceMatrix.needsUpdate = true;
  }

  // ── 꽃밭 꽃(인스턴스) ──
  {
    const per = 26; const total = layout.flowerBeds.length * per;
    const flG = new THREE.IcosahedronGeometry(0.085, 0); flG.translate(0, 0.14, 0);
    const flI = new THREE.InstancedMesh(flG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), Math.max(1, total));
    flI.frustumCulled = false; group.add(flI);
    const cols = [0xff7aa8, 0xffd23f, 0xffffff, 0xc084fc, 0xff5c5c, 0xfb923c];
    let idx = 0;
    for (const fb of layout.flowerBeds) {
      const r2 = mulberry32Local(Math.floor(fb.seed * 1e9) + 17);
      for (let i = 0; i < per; i++) {
        const a = r2() * Math.PI * 2, rad = Math.sqrt(r2()) * fb.r * 0.86;
        _o.position.set(fb.x + Math.cos(a) * rad, 0, fb.z + Math.sin(a) * rad);
        _o.rotation.set(0, r2() * 6, 0); _o.scale.setScalar(0.8 + r2() * 0.7); _o.updateMatrix();
        flI.setMatrixAt(idx, _o.matrix); flI.setColorAt(idx, _col.setHex(cols[(r2() * cols.length) | 0])); idx++;
      }
    }
    for (let i = idx; i < total; i++) { _o.position.set(0, -5, 0); _o.scale.setScalar(0.001); _o.updateMatrix(); flI.setMatrixAt(i, _o.matrix); }
    flI.instanceMatrix.needsUpdate = true; if (flI.instanceColor) flI.instanceColor.needsUpdate = true;
  }

  // ── 정자(가제보) ──
  if (layout.gazebo) {
    const gz = new THREE.Group(); gz.position.set(layout.gazebo.x, 0, layout.gazebo.z); group.add(gz);
    const woodM = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 0.14, 24), stoneMat); floor.position.y = 0.07; floor.receiveShadow = true; gz.add(floor);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.0, 0.2), woodM); post.position.set(sx * 1.9, 1.5, sz * 1.9); post.castShadow = true; gz.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.18, 4.3), woodM); beam.position.y = 3.02; gz.add(beam);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.35, 8), new THREE.MeshStandardMaterial({ color: 0xb0523a, roughness: 0.75 })); roof.position.y = 3.78; roof.rotation.y = Math.PI / 8; roof.castShadow = true; gz.add(roof);
  }

  // ── 입구 아치 + 표지판 ──
  if (layout.arch) {
    const ar = new THREE.Group(); ar.position.set(layout.arch.x, 0, layout.arch.z); group.add(ar);
    const woodM = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 4.2, 0.34), woodM); post.position.set(sx * 2.7, 2.1, 0); post.castShadow = true; ar.add(post); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.52, 0.42), woodM); beam.position.y = 4.42; beam.castShadow = true; ar.add(beam);
    const boardTex = tex(1024, (g, s) => {
      g.fillStyle = '#245c32'; g.fillRect(0, 0, s, s);
      g.strokeStyle = '#ffd23f'; g.lineWidth = 26; rr(g, 30, 30, s - 60, s - 60, 60); g.stroke();
      g.fillStyle = '#fff8dc'; g.font = '900 250px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🌳 RAGDOL 공원', s / 2, s * 0.52);
    });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.05), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false }));
    board.position.set(0, 4.42, 0.23); ar.add(board);
  }

  // ── 생울타리(월드 외곽 경계 + 공원과 도시/쥬라기 구역 사이 — 통행 입구는 비워 둔다) ──
  {
    const step = 1.7;
    const hedgePts = [];
    const edgeZ = HZ - 0.42, edgeX = HX - 0.42;
    for (let t = -HX + 0.85; t <= HX - 0.85 + 0.01; t += step) { hedgePts.push([t, -edgeZ, 0]); hedgePts.push([t, edgeZ, 0]); }
    for (let t = -HZ + 0.85; t <= HZ - 0.85 + 0.01; t += step) { hedgePts.push([-edgeX, t, Math.PI / 2]); hedgePts.push([edgeX, t, Math.PI / 2]); }
    const parkEdge = 100 - 0.42;
    for (let t = -HZ + 0.85; t <= HZ - 0.85 + 0.01; t += step) {
      if (Math.abs(t) > 7) hedgePts.push([parkEdge, t, Math.PI / 2]);
      if (Math.abs(t) > 3.6) hedgePts.push([-parkEdge, t, Math.PI / 2]);
    }
    const hedgeG = new THREE.BoxGeometry(step + 0.06, 1.2, 0.85); hedgeG.translate(0, 0.6, 0);
    const hedgeI = new THREE.InstancedMesh(hedgeG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), hedgePts.length);
    hedgeI.frustumCulled = false; hedgeI.receiveShadow = true; group.add(hedgeI);
    const hcols = [0x3f7a3c, 0x4a8a44, 0x357035, 0x468240];
    hedgePts.forEach(([x, z, ry], i) => {
      _o.position.set(x, 0, z); _o.rotation.set(0, ry, 0);
      _o.scale.set(1, 0.95 + ((i * 7) % 5) * 0.025, 1); _o.updateMatrix();
      hedgeI.setMatrixAt(i, _o.matrix); hedgeI.setColorAt(i, _col.setHex(hcols[i % hcols.length]));
    });
    hedgeI.instanceMatrix.needsUpdate = true; if (hedgeI.instanceColor) hedgeI.instanceColor.needsUpdate = true;
  }

  // ══════════════════════════════════════════════════════════
  // 🏙️ 도시 구역 — 건물 54채(층수별 인스턴싱) · 가로등 · 신호등
  // ══════════════════════════════════════════════════════════
  const gateRefs = new Map();
  {
    const windowTexFor = (cols, rows) => tex(256, (g, s) => {
      g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(0,0,0,0.05)';
      for (let i = 0; i < 220; i++) g.fillRect(rng() * s, rng() * s, 2 + rng() * 6, 2 + rng() * 6);
      const mx = s * 0.09, top = s * 0.06, bot = s * 0.06;
      const cw = (s - mx * 2) / cols, ch = (s - top - bot) / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = mx + c * cw + cw * 0.16, y = top + r * ch + ch * 0.16, w = cw * 0.68, h = ch * 0.62;
        g.fillStyle = rng() < 0.18 ? '#ffeeb0' : (rng() < 0.5 ? '#4a5d73' : '#5d7188');
        g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x, y, w, h * 0.28);
        g.strokeStyle = 'rgba(30,36,46,0.55)'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
      }
      // 1층 상가(아래쪽 띠)
      g.fillStyle = 'rgba(40,46,56,0.8)'; g.fillRect(0, s - s * 0.075, s, s * 0.075);
    });
    const tierTex = [windowTexFor(2, 3), windowTexFor(3, 5), windowTexFor(4, 7)];
    const tierMat = tierTex.map((t) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.72, metalness: 0.06 }));
    const boxG = new THREE.BoxGeometry(1, 1, 1);
    const tiers = [0, 1, 2].map((k) => (layout.cityBuildings || []).filter((b) => b.tier === k));
    tiers.forEach((list, k) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(boxG, tierMat[k], list.length);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im);
      list.forEach((b, i) => {
        _o.position.set(b.x, b.h / 2, b.z); _o.rotation.set(0, 0, 0); _o.scale.set(b.hw * 2, b.h, b.hd * 2); _o.updateMatrix();
        im.setMatrixAt(i, _o.matrix); im.setColorAt(i, _col.setHex(new THREE.Color(b.color).getHex()));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    });
    // 옥상 난간(간단한 띠) — 건물 윗면을 마감해 깔끔하게
    {
      const n = (layout.cityBuildings || []).length;
      if (n) {
        const roofI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.28, 1), new THREE.MeshStandardMaterial({ color: 0x8b8d92, roughness: 0.85 }), n);
        roofI.frustumCulled = false; roofI.castShadow = true; group.add(roofI);
        layout.cityBuildings.forEach((b, i) => {
          _o.position.set(b.x, b.h + 0.14, b.z); _o.rotation.set(0, 0, 0); _o.scale.set(b.hw * 2 + 0.3, 1, b.hd * 2 + 0.3); _o.updateMatrix();
          roofI.setMatrixAt(i, _o.matrix);
        });
        roofI.instanceMatrix.needsUpdate = true;
      }
    }
    // 도시 가로등(인스턴스)
    {
      const cl = layout.cityLamps || [];
      if (cl.length) {
        const poleG = new THREE.CylinderGeometry(0.055, 0.1, 3.3, 6); poleG.translate(0, 1.65, 0);
        const poleI = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x3c444e, roughness: 0.5, metalness: 0.5 }), cl.length);
        const globeI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe2a0, emissiveIntensity: 0.85, roughness: 0.4 }), cl.length);
        poleI.castShadow = true; poleI.frustumCulled = false; globeI.frustumCulled = false; group.add(poleI); group.add(globeI);
        cl.forEach((l, i) => {
          _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1);
          _o.position.set(l.x, 0, l.z); _o.updateMatrix(); poleI.setMatrixAt(i, _o.matrix);
          _o.position.set(l.x, 3.5, l.z); _o.updateMatrix(); globeI.setMatrixAt(i, _o.matrix);
        });
        poleI.instanceMatrix.needsUpdate = true; globeI.instanceMatrix.needsUpdate = true;
      }
    }
    // 신호등(인스턴스): 기둥 + 신호등 박스 + 빨강/노랑/초록 불
    {
      const sg = layout.signals || [];
      if (sg.length) {
        const poleI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 3.6, 6), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.5 }), sg.length);
        const boxI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.6, metalness: 0.3 }), sg.length);
        const mkL = (col) => new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }), sg.length);
        const rI = mkL(0xff3b30), yI = mkL(0xffcc00), gI = mkL(0x30d158);
        for (const im of [poleI, boxI, rI, yI, gI]) { im.frustumCulled = false; group.add(im); }
        poleI.castShadow = true; boxI.castShadow = true;
        sg.forEach((l, i) => {
          _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1);
          _o.position.set(l.x, 1.8, l.z); _o.updateMatrix(); poleI.setMatrixAt(i, _o.matrix);
          _o.position.set(l.x, 3.3, l.z); _o.updateMatrix(); boxI.setMatrixAt(i, _o.matrix);
          _o.position.set(l.x, 3.56, l.z + 0.17); _o.updateMatrix(); rI.setMatrixAt(i, _o.matrix);
          _o.position.set(l.x, 3.3, l.z + 0.17); _o.updateMatrix(); yI.setMatrixAt(i, _o.matrix);
          _o.position.set(l.x, 3.04, l.z + 0.17); _o.updateMatrix(); gI.setMatrixAt(i, _o.matrix);
        });
        for (const im of [poleI, boxI, rI, yI, gI]) im.instanceMatrix.needsUpdate = true;
      }
    }
  }

  // ══════════════════════════════════════════════════════════
  // 🦖 쥬라기 공원 — 아치 간판 · 우리 10개(전기 울타리 + 여닫이 게이트) · 보안요원 초소
  // ══════════════════════════════════════════════════════════
  {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x4a5158, roughness: 0.5, metalness: 0.6 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.65 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.9 });
    const wireMat = new THREE.MeshBasicMaterial({ color: 0xffe14a, toneMapped: false });
    const railXf = [], railZxf = [], postXf = [], wireXf = [], wireZxf = [];
    // 우리 울타리: 장애물 상자(kind fence)와 같은 자리에 기둥·레일·전기철망을 세운다
    for (const o of layout.obstacles) {
      if (o.kind !== 'fence') continue;
      const alongX = o.hw > o.hd;
      const len = (alongX ? o.hw : o.hd) * 2;
      for (const y of [0.75, 1.55]) {
        if (alongX) railXf.push([o.x, y, o.z, len, 1]); else railZxf.push([o.x, y, o.z, len, 1]);
      }
      if (alongX) wireXf.push([o.x, 2.45, o.z, len]); else wireZxf.push([o.x, 2.45, o.z, len]);
      const nPosts = Math.max(2, Math.round(len / 2.4) + 1);
      for (let k = 0; k < nPosts; k++) {
        const t = -len / 2 + (k / (nPosts - 1)) * len;
        postXf.push(alongX ? [o.x + t, o.z] : [o.x, o.z + t]);
      }
    }
    const buildInst = (geo, mat, list, place, shadow = true) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => place(t, i, im));
      im.instanceMatrix.needsUpdate = true; im.castShadow = shadow; im.receiveShadow = shadow; im.frustumCulled = false; group.add(im);
    };
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    buildInst(unitBox, steelMat, railXf, (t, i, im) => { _o.position.set(t[0], t[1], t[2]); _o.rotation.set(0, 0, 0); _o.scale.set(t[3], 0.09, 0.07); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); });
    buildInst(unitBox, steelMat, railZxf, (t, i, im) => { _o.position.set(t[0], t[1], t[2]); _o.rotation.set(0, 0, 0); _o.scale.set(0.07, 0.09, t[3]); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); });
    buildInst(unitBox, wireMat, wireXf.map((w) => [w[0], w[1], w[2], w[3]]), (t, i, im) => { _o.position.set(t[0], t[1], t[2]); _o.rotation.set(0, 0, 0); _o.scale.set(t[3], 0.045, 0.045); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); }, false);
    buildInst(unitBox, wireMat, wireZxf.map((w) => [w[0], w[1], w[2], w[3]]), (t, i, im) => { _o.position.set(t[0], t[1], t[2]); _o.rotation.set(0, 0, 0); _o.scale.set(0.045, 0.045, t[3]); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); }, false);
    buildInst(new THREE.BoxGeometry(0.16, 2.75, 0.16), darkSteel, postXf, (t, i, im) => { _o.position.set(t[0], 1.375, t[1]); _o.rotation.set(0, 0, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); im.setMatrixAt(i, _o.matrix); });

    // 게이트 문 (여닫이 — 열리면 위로 슬라이드) + 우리 이름판
    const spName = Object.fromEntries((layout.pens || []).map((p) => [p.idx, p.speciesId]));
    for (const g of (layout.gates || [])) {
      const grp = new THREE.Group(); grp.position.set(g.x, 0, g.z); group.add(grp);
      const door = new THREE.Group(); grp.add(door);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.7, g.width - 0.2), steelMat); panel.position.y = 1.35; panel.castShadow = true; door.add(panel);
      for (const y of [0.55, 1.35, 2.15]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, g.width - 0.16), darkSteel); bar.position.y = y; door.add(bar); }
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, g.width - 0.1), new THREE.MeshBasicMaterial({ color: g.locked ? 0xff453a : 0xffe14a, toneMapped: false })); glow.position.y = 2.62; door.add(glow);
      // 게이트 위 이름판
      const sp = DINO_SPECIES_UI[spName[g.penIdx]] || { name: '공룡', locked: false };
      const boardTex = tex(512, (c, s) => {
        c.fillStyle = g.locked ? '#2a0d0d' : '#14231a'; c.fillRect(0, 0, s, s);
        c.strokeStyle = g.locked ? '#ff5c4d' : '#ffd84a'; c.lineWidth = 18; rr(c, 14, 14, s - 28, s - 28, 26); c.stroke();
        c.fillStyle = g.locked ? '#ffb3ab' : '#fff6d8'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 86px system-ui, sans-serif'; c.fillText(g.locked ? '🔒 ' + sp.short : sp.short, s / 2, s * 0.42);
        c.font = '700 44px system-ui, sans-serif'; c.fillText(g.locked ? '보안 열쇠 필요' : '문 열기', s / 2, s * 0.74);
      });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false, side: THREE.DoubleSide }));
      board.position.set(g.outX * 0.35, 3.35, 0); board.rotation.y = Math.PI / 2 * g.outX; grp.add(board);
      gateRefs.set(g.penIdx, { grp, door, open: false, y: 0 });
    }

    // 🦖 JURASSIC PARK 아치 간판 (입구 x -102.5, z 0 · 공원 쪽을 향해 동쪽 +x)
    {
      const ar = new THREE.Group(); ar.position.set(-102.5, 0, 0); group.add(ar);
      const stoneDark = new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.85 });
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 1.1), stoneDark); post.position.set(0, 3.1, sz * 4.0); post.castShadow = true; ar.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 9.4), stoneDark); beam.position.set(0, 6.6, 0); beam.castShadow = true; ar.add(beam);
      const signTex = tex(1024, (c, s) => {
        c.fillStyle = '#141414'; c.fillRect(0, 0, s, s);
        c.strokeStyle = '#d92b1f'; c.lineWidth = 34; rr(c, 30, 30, s - 60, s - 60, 70); c.stroke();
        c.fillStyle = '#ffd23f'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 150px system-ui, sans-serif'; c.fillText('🦖 JURASSIC', s / 2, s * 0.36);
        c.fillText('PARK', s / 2, s * 0.66);
      });
      for (const sx of [-1, 1]) {
        const board = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 2.4), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
        board.position.set(sx * 0.67, 6.55, 0); board.rotation.y = sx * Math.PI / 2; ar.add(board);
      }
    }

    // 🛡️ 보안요원 초소 (남쪽 x -140, z 34)
    {
      const stg = new THREE.Group(); stg.position.set(-140, 0, 34); group.add(stg);
      const shed = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.6, 6.4), new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.75 })); shed.position.y = 1.8; shed.castShadow = true; shed.receiveShadow = true; stg.add(shed);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.35, 7.0), darkSteel); roof.position.y = 3.75; roof.castShadow = true; stg.add(roof);
      const stationTex = tex(512, (c, s) => {
        c.fillStyle = '#1b2430'; c.fillRect(0, 0, s, s);
        c.strokeStyle = '#ffd23f'; c.lineWidth = 18; rr(c, 14, 14, s - 28, s - 28, 24); c.stroke();
        c.fillStyle = '#ffe9a8'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 78px system-ui, sans-serif'; c.fillText('🛡️ 보안요원 초소', s / 2, s * 0.42);
        c.font = '700 42px system-ui, sans-serif'; c.fillText('열쇠는 보안요원에게', s / 2, s * 0.72);
      });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.2), new THREE.MeshBasicMaterial({ map: stationTex, toneMapped: false }));
      board.position.set(4.23, 2.7, 0); board.rotation.y = Math.PI / 2; stg.add(board);
    }
    // ⚠️ 입구 경고 표지판
    {
      const wTex = tex(512, (c, s) => {
        c.fillStyle = '#2a1206'; c.fillRect(0, 0, s, s);
        c.strokeStyle = '#ffb02e'; c.lineWidth = 18; rr(c, 14, 14, s - 28, s - 28, 24); c.stroke();
        c.fillStyle = '#ffe8b0'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 78px system-ui, sans-serif'; c.fillText('⚠️ 육식공룡 구역', s / 2, s * 0.38);
        c.font = '700 44px system-ui, sans-serif'; c.fillText('울타리 문을 열지 마시오', s / 2, s * 0.68);
      });
      for (const [x, z, ry] of [[-104.5, -5.5, Math.PI * 0.75], [-104.5, 5.5, Math.PI * 1.25]]) {
        const sg = new THREE.Group(); sg.position.set(x, 0, z); sg.rotation.y = ry; group.add(sg);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 0.14), darkSteel); post.position.y = 1.1; post.castShadow = true; sg.add(post);
        const b = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: wTex, toneMapped: false, side: THREE.DoubleSide })); b.position.y = 2.2; b.position.z = 0.08; sg.add(b);
      }
    }
  }

  // ── 파괴 가능 오브젝트 ──
  const breakables = buildPoolBreakables(group, layout);

  // ── 작은 위험지대 4곳 (초현실적인 래그돌 놀이용: 용암 · 산성 · 얼음 · 사자 출몰) ──
  const hazardFx = { lava: [], acid: [], ice: [], signs: [] };
  {
    const signWood = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.85 });
    const makeWarnSign = (text, sub, x, z, yaw, bg, fg, border) => {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; group.add(g);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.35, 0.11), signWood);
      post.position.y = 0.68; post.castShadow = true; g.add(post);
      const boardTex = tex(256, (c, sz) => {
        c.fillStyle = bg; c.fillRect(0, 0, sz, sz);
        c.strokeStyle = border; c.lineWidth = 14; rr(c, 12, 12, sz - 24, sz - 24, 22); c.stroke();
        c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 58px system-ui, sans-serif'; c.fillText(text, sz / 2, sz * 0.4);
        c.font = '800 34px system-ui, sans-serif'; c.fillText(sub, sz / 2, sz * 0.7);
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 0.06), [signWood, signWood, signWood, signWood, new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.8 }), signWood]);
      board.position.y = 1.55; board.castShadow = true; g.add(board);
      hazardFx.signs.push(g);
      return g;
    };
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b4a52, roughness: 0.92, flatShading: true });
    const rockXf = [], crystalXf = [], postXf = [], savRockXf = [];
    const onRing = (h, ang) => ({ x: h.x + Math.cos(ang), z: h.z + Math.sin(ang) });

    for (const h of layout.hazards || []) {
      if (h.type === 'lava' || h.type === 'acid') {
        const isLava = h.type === 'lava';
        const hTex = tex(512, (c, sz) => {
          const cx = sz / 2;
          if (isLava) {
            c.fillStyle = '#7a1d06'; c.fillRect(0, 0, sz, sz);
            for (let i = 0; i < 70; i++) {
              const a = rng() * Math.PI * 2, rr0 = Math.sqrt(rng()) * sz * 0.48;
              const px = cx + Math.cos(a) * rr0, py = cx + Math.sin(a) * rr0, rad = 8 + rng() * 34;
              const gr = c.createRadialGradient(px, py, 0, px, py, rad);
              gr.addColorStop(0, '#fff3a8'); gr.addColorStop(0.35, '#ffb02e'); gr.addColorStop(0.7, 'rgba(255,90,10,0.7)'); gr.addColorStop(1, 'rgba(150,30,0,0)');
              c.fillStyle = gr; c.beginPath(); c.arc(px, py, rad, 0, Math.PI * 2); c.fill();
            }
            for (let i = 0; i < 14; i++) {
              const a = rng() * Math.PI * 2, rr0 = rng() * sz * 0.42;
              c.fillStyle = 'rgba(50,16,8,0.75)';
              c.beginPath(); c.ellipse(cx + Math.cos(a) * rr0, cx + Math.sin(a) * rr0, 14 + rng() * 26, 7 + rng() * 12, rng() * 3, 0, Math.PI * 2); c.fill();
            }
          } else {
            c.fillStyle = '#1f7a1a'; c.fillRect(0, 0, sz, sz);
            for (let i = 0; i < 90; i++) {
              const a = rng() * Math.PI * 2, rr0 = Math.sqrt(rng()) * sz * 0.48;
              const px = cx + Math.cos(a) * rr0, py = cx + Math.sin(a) * rr0, rad = 6 + rng() * 26;
              const gr = c.createRadialGradient(px, py, 0, px, py, rad);
              gr.addColorStop(0, '#eaff7a'); gr.addColorStop(0.4, '#9dff2e'); gr.addColorStop(0.8, 'rgba(60,200,40,0.7)'); gr.addColorStop(1, 'rgba(20,110,20,0)');
              c.fillStyle = gr; c.beginPath(); c.arc(px, py, rad, 0, Math.PI * 2); c.fill();
            }
            for (let i = 0; i < 22; i++) {
              const a = rng() * Math.PI * 2, rr0 = Math.sqrt(rng()) * sz * 0.4;
              c.strokeStyle = 'rgba(220,255,180,0.55)'; c.lineWidth = 2.5;
              c.beginPath(); c.arc(cx + Math.cos(a) * rr0, cx + Math.sin(a) * rr0, 5 + rng() * 11, 0, Math.PI * 2); c.stroke();
            }
          }
        });
        hTex.anisotropy = 8;
        const mat = new THREE.MeshStandardMaterial({
          map: hTex, roughness: isLava ? 0.45 : 0.25, metalness: 0.05,
          emissive: isLava ? 0xff5a14 : 0x4dff2a, emissiveIntensity: isLava ? 0.85 : 0.55,
          emissiveMap: hTex,
        });
        const disc = new THREE.Mesh(new THREE.CircleGeometry(h.r, 44), mat);
        disc.rotation.x = -Math.PI / 2; disc.position.set(h.x, 0.055, h.z); group.add(disc);
        // 바위 테두리
        const nRocks = Math.round(h.r * 1.9);
        for (let k = 0; k < nRocks; k++) {
          const a = (k / nRocks) * Math.PI * 2 + rng() * 0.2;
          const rad = h.r + 0.15 + rng() * 0.35;
          rockXf.push([h.x + Math.cos(a) * rad, 0.16 + rng() * 0.12, h.z + Math.sin(a) * rad, 0.38 + rng() * 0.34, rng() * 3, rng() * 3, rng() * 3]);
        }
        // 불똥/기포 (작은 구체 몇 개를 update 에서 둥둥)
        const nBub = isLava ? 6 : 8;
        const bubMat = new THREE.MeshBasicMaterial({ color: isLava ? 0xffd45a : 0xd8ff7a, transparent: true, opacity: 0.85, toneMapped: false });
        for (let k = 0; k < nBub; k++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(isLava ? 0.16 : 0.2, 8, 6), bubMat);
          const a = rng() * Math.PI * 2, rr0 = Math.sqrt(rng()) * h.r * 0.82;
          b.position.set(h.x + Math.cos(a) * rr0, 0.1, h.z + Math.sin(a) * rr0);
          b.userData = { x: b.position.x, z: b.position.z, ph: rng(), sp: isLava ? 0.7 + rng() * 0.6 : 0.45 + rng() * 0.4 };
          group.add(b);
          (isLava ? hazardFx.lava : hazardFx.acid).push(b);
        }
        // 경고 표지판 (광장 쪽을 바라보게)
        const toC = Math.atan2(-h.x, -h.z);
        const sp = onRing(h, Math.atan2(-h.x, -h.z));
        makeWarnSign(isLava ? '🔥 용암' : '☣️ 산성', isLava ? '들어가면 타요!' : '부식 위험!', h.x + Math.sin(toC) * (h.r + 1.2) * -1 * 0 + Math.cos(Math.atan2(h.z, h.x)) * (h.r + 1.4), h.z + Math.sin(Math.atan2(h.z, h.x)) * (h.r + 1.4), toC, isLava ? '#3a0d05' : '#0c2f10', isLava ? '#ffb347' : '#c8ff6a', isLava ? '#ff6a2a' : '#7dff4a');
        void sp;
      } else if (h.type === 'ice') {
        const iTex = tex(512, (c, sz) => {
          const cx = sz / 2;
          const gr = c.createRadialGradient(cx, cx, 0, cx, cx, sz / 2);
          gr.addColorStop(0, '#e6fbff'); gr.addColorStop(0.55, '#a8e6ff'); gr.addColorStop(1, '#6cc6ee');
          c.fillStyle = gr; c.fillRect(0, 0, sz, sz);
          c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3;
          for (let i = 0; i < 26; i++) {
            const a = rng() * Math.PI * 2, rr0 = Math.sqrt(rng()) * sz * 0.4;
            const x0 = cx + Math.cos(a) * rr0, y0 = cx + Math.sin(a) * rr0, len = 20 + rng() * 70;
            const a2 = rng() * Math.PI * 2;
            c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + Math.cos(a2) * len, y0 + Math.sin(a2) * len); c.stroke();
          }
          for (let i = 0; i < 90; i++) {
            c.fillStyle = `rgba(255,255,255,${0.35 + rng() * 0.5})`;
            c.beginPath(); c.arc(rng() * sz, rng() * sz, 1 + rng() * 3, 0, Math.PI * 2); c.fill();
          }
        });
        iTex.anisotropy = 8;
        const mat = new THREE.MeshStandardMaterial({ map: iTex, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.9, emissive: 0x2a6f96, emissiveIntensity: 0.35 });
        const disc = new THREE.Mesh(new THREE.CircleGeometry(h.r, 46), mat);
        disc.rotation.x = -Math.PI / 2; disc.position.set(h.x, 0.05, h.z); disc.receiveShadow = true; group.add(disc);
        const iceMat = new THREE.MeshStandardMaterial({ color: 0xcdf3ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, emissive: 0x3e8fb8, emissiveIntensity: 0.4, flatShading: true });
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + rng() * 0.3, rad = h.r - 0.2 + rng() * 0.35;
          crystalXf.push([h.x + Math.cos(a) * rad, 0.3, h.z + Math.sin(a) * rad, 0.24 + rng() * 0.16, 0.7 + rng() * 0.6, rng() * 3, (rng() - 0.5) * 0.3]);
        }
        const toC = Math.atan2(-h.x, -h.z), ang = Math.atan2(h.z, h.x);
        makeWarnSign('❄️ 얼음', '미끄럼 주의!', h.x + Math.cos(ang) * (h.r + 1.4), h.z + Math.sin(ang) * (h.r + 1.4), toC, '#0b2c3f', '#d6f6ff', '#6fd4ff');
      } else if (h.type === 'lion') {
        const sTex = tex(512, (c, sz) => {
          c.fillStyle = '#c9b24c'; c.fillRect(0, 0, sz, sz);
          for (let i = 0; i < 900; i++) {
            c.fillStyle = rng() < 0.5 ? 'rgba(150,125,50,0.35)' : 'rgba(220,205,110,0.4)';
            c.fillRect(rng() * sz, rng() * sz, 2 + rng() * 6, 1 + rng() * 3);
          }
          c.strokeStyle = 'rgba(110,80,30,0.55)'; c.lineWidth = 14; c.strokeRect(7, 7, sz - 14, sz - 14);
        });
        sTex.anisotropy = 8;
        const groundPatch = new THREE.Mesh(new THREE.PlaneGeometry(h.hw * 2, h.hd * 2), new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.95 }));
        groundPatch.rotation.x = -Math.PI / 2; groundPatch.position.set(h.x, 0.045, h.z); groundPatch.receiveShadow = true; group.add(groundPatch);
        // 작은 바위·아카시아풍 더미 (모서리)
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          for (let k = 0; k < 2; k++) {
            savRockXf.push([h.x + sx * (h.hw - 0.4 + rng() * 0.3), 0.2, h.z + sz * (h.hd - 0.4 + rng() * 0.3), 0.38 + rng() * 0.3, rng() * 3, rng() * 3, rng() * 3]);
          }
        }
        // 낮은 나무 울타리 기둥 (통행은 자유롭게 — 사이가 띄워져 있다)
        for (let k = 0; k < 4; k++) {
          for (const sgn of [-1, 1]) {
            const px = k % 2 === 0 ? sgn * h.hw : -h.hw + (k / 3) * h.hw * 2;
            const pz = k % 2 === 0 ? -h.hd + ((k + 1) / 3) * h.hd * 2 * (sgn > 0 ? 1 : 0) : sgn * h.hd;
            void px; void pz;
          }
        }
        const postM = new THREE.MeshStandardMaterial({ color: 0x7a5a34, roughness: 0.85 });
        const edgePosts = [];
        for (let k = 0; k <= 4; k++) { const t = -h.hw + (k / 4) * h.hw * 2; edgePosts.push([t, -h.hd], [t, h.hd]); }
        for (let k = 1; k <= 3; k++) { const t = -h.hd + (k / 4) * h.hd * 2; edgePosts.push([-h.hw, t], [h.hw, t]); }
        for (const [ox, oz] of edgePosts) postXf.push([h.x + ox, 0.36, h.z + oz]);
        void postM;
        const toC = Math.atan2(-h.x, -h.z), ang = Math.atan2(h.z, h.x);
        makeWarnSign('🦁 사자', '출몰 구역!', h.x + Math.cos(ang) * (h.hw + 1.6), h.z + Math.sin(ang) * (h.hd + 1.6), toC, '#2c1e0c', '#ffd27a', '#e09a2a');
      }
    }
    // 바위·얼음 결정·울타리 기둥은 InstancedMesh 로 묶어 드로우 콜 절약 (아이패드·아이폰 Safari 부담 ↓)
    const dummyM = new THREE.Matrix4(), dummyQ = new THREE.Quaternion(), dummyE = new THREE.Euler(), dummyP = new THREE.Vector3(), dummyS = new THREE.Vector3();
    const buildInstanced = (geo, mat, list, shadow = true) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => {
        if (t.length === 3) { dummyP.set(t[0], t[1], t[2]); dummyE.set(0, 0, 0); dummyS.set(1, 1, 1); }
        else if (mat === rockMat || list === savRockXf) { dummyP.set(t[0], t[1], t[2]); dummyE.set(t[4], t[5], t[6]); dummyS.setScalar(t[3]); }
        else { dummyP.set(t[0], t[1], t[2]); dummyE.set(0, t[5], t[6]); dummyS.set(t[3], t[4], 1); }
        dummyQ.setFromEuler(dummyE); dummyM.compose(dummyP, dummyQ, dummyS); im.setMatrixAt(i, dummyM);
      });
      im.instanceMatrix.needsUpdate = true; im.castShadow = shadow; im.receiveShadow = shadow; group.add(im);
    };
    buildInstanced(new THREE.DodecahedronGeometry(1, 0), rockMat, rockXf);
    buildInstanced(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.95, flatShading: true }), savRockXf);
    buildInstanced(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ color: 0xcdf3ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86, emissive: 0x3e8fb8, emissiveIntensity: 0.4, flatShading: true }), crystalXf);
    buildInstanced(new THREE.BoxGeometry(0.14, 0.72, 0.14), new THREE.MeshStandardMaterial({ color: 0x7a5a34, roughness: 0.85 }), postXf);
  }

  return {
    ambient: 0.98, hemiSky: 0xdcf1ff, hemiGround: 0x6f9a4f, sunColor: 0xfff3dc, sunIntensity: 2.35, sunPos: [14, 24, 12],
    fill: null, bg: 0x9fd4f5, fog: [0xcfe8fa, 130, 360], shadowSize: 15,
    breakables,
    // 🦖 우리 게이트 열림/닫힘 애니메이션 (문이 위로 슬라이드)
    setGate(penIdx, open) {
      const g = gateRefs.get(penIdx); if (!g) return;
      g.open = !!open;
    },
    retexture() {
      // WebGL 컨텍스트 복구 시 캔버스 텍스처 재업로드 (나머지 재질 텍스처는 Game 쪽 traverse에서 처리)
      for (const t of [groundTex, skyTex, cloudTex]) { try { t.needsUpdate = true; } catch { /* ignore */ } }
    },
    setBreakable(id, broken) {
      const v = breakables.get(id); if (!v) return;
      v.broken = !!broken; v.solid.visible = !broken; v.rubble.visible = !!broken;
    },
    update(dt, t) {
      // 분수 물줄기
      const pulse = 1 + Math.sin(t * 5.2) * 0.07;
      fJet.scale.set(pulse, 1 + Math.sin(t * 3.4) * 0.06, pulse);
      fJet.rotation.y = t * 1.6;
      for (const d of drops) {
        const ph = ((t * 0.85 + d.userData.ph) % 1);
        const a = d.userData.a + t * 0.15;
        const rad = 0.25 + ph * 1.9;
        d.position.set(Math.cos(a) * rad, 2.72 + ph * 0.8 - ph * ph * 2.5, Math.sin(a) * rad);
        d.scale.setScalar(1 - ph * 0.4);
      }
      for (let i = 0; i < ripples.length; i++) {
        const k = ((t * 0.55 + i * 0.5) % 1);
        ripples[i].scale.setScalar(0.5 + k * 2.9);
        ripples[i].material.opacity = (1 - k) * 0.5;
      }
      for (const c of clouds) {
        c.position.x += c.userData.speed * dt;
        if (c.position.x > 240) c.position.x = -240;
      }
      // 위험지대: 용암 불똥 · 산성 기포가 둥둥 올라왔다 사라짐
      for (const arr of [hazardFx.lava, hazardFx.acid]) {
        for (const b of arr) {
          const k = ((t * b.userData.sp + b.userData.ph) % 1);
          b.position.y = 0.08 + k * 0.75;
          b.scale.setScalar(Math.max(0.05, 1 - k * 0.8));
        }
      }
      // 게이트 문 슬라이드 애니메이션
      for (const g of gateRefs.values()) {
        const target = g.open ? 3.1 : 0;
        g.y += (target - g.y) * Math.min(1, dt * 6);
        g.door.position.y = g.y;
      }
    },
  };
}

function mulberry32Local(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BUILDERS = { park: buildPark, lab: buildLab, arena: buildArena, space: buildSpace };

export function buildStage(scene, id) {
  const sid = STAGES[id] ? id : 'park';
  const st = STAGES[sid];
  const layout = getLayout(sid);
  const group = new THREE.Group();
  scene.add(group);
  const info = BUILDERS[sid](group, st, layout) || {};
  info.layout = layout;
  return {
    id: sid, group, info,
    dispose() {
      scene.remove(group);
      const seenMat = new Set();
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (!o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m || seenMat.has(m)) continue;
          seenMat.add(m);
          if (m.map && m.map.dispose) m.map.dispose();
          if (m.dispose) m.dispose();
        }
      });
    },
  };
}
