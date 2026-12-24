// stages.js — 스테이지 3곳(테스트 실험실 · 철골 아레나 · 우주기지) 절차 생성
import * as THREE from '../vendor/three.module.js';
import { STAGES } from './config.js';

function tex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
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
    bg: 0x0b0e14, fog: [0x0b0e14, 24, 62],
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

const BUILDERS = { lab: buildLab, arena: buildArena, space: buildSpace };

export function buildStage(scene, id) {
  const st = STAGES[id] || STAGES.lab;
  const group = new THREE.Group();
  scene.add(group);
  const info = BUILDERS[id](group, st) || {};
  return {
    id, group, info,
    dispose() { scene.remove(group); group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map && o.material.map.dispose) o.material.map.dispose(); o.material.dispose(); } }); },
  };
}
