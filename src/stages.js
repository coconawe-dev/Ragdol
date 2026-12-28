// stages.js — 스테이지 절차 생성 (🌳 공원 기본 + 테스트 실험실 · 철골 아레나 · 우주기지)
import * as THREE from '../vendor/three.module.js';
import { STAGES, DINO_SPECIES } from './config.js?v=17';
import { getLayout, PARK_SCALE } from './layout.js?v=17';
// 우리 이름판용 간단 표기(긴 이름은 짧은 제목으로)
const DINO_SPECIES_UI = Object.fromEntries(DINO_SPECIES.map((s) => [s.id, {
  name: s.name, locked: !!s.locked,
  short: ({ trex: '티라노사우루스', spino: '스피노사우루스', raptor: '랩터 군단', baryonyx: '바리오닉스', carno: '카르노타우루스', giga: '기가노토사우루스', allo: '알로사우루스', dilo: '딜로포사우루스', indominus: '인도미누스 렉스', drex: 'D-렉스', sarcosuchus: '사르코수쿠스', titanoboa: '티타노보아' })[s.id] || s.name,
}]));

function tex(size, draw, repeat) {
  return texRect(size, size, draw, repeat);
}
function texRect(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
// 비색상(선형) 데이터 텍스처 — bump·roughness·metalness 용
function dataTex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ══════════════════════════════════════════════════════════════
// v8: PMREM 절차적 환경맵 (하늘·태양·지평선·지면 → IBL 반사)
// ══════════════════════════════════════════════════════════════
const ENV_PALETTE = {
  park: { top: '#2c78d6', mid: '#7cc0f2', horizon: '#e9f6ff', ground: '#6ba24b', sun: '#fff4d8', sunDir: [0.42, 0.72, 0.36], accent: '#ffffff', accN: 10, accY: [0.62, 0.8], accCol: '#ffffff', accSize: 7 },
  lab: { top: '#f5f9ff', mid: '#e8f0fa', horizon: '#dfe9f5', ground: '#cfd8e2', sun: '#ffffff', sunDir: [0.2, 0.9, 0.25], accent: '#e6f6ff', accN: 8, accY: [0.85, 0.95], accCol: '#f4fbff', accSize: 5 },
  arena: { top: '#1d2632', mid: '#2d3947', horizon: '#3a4654', ground: '#1a1f26', sun: '#ffd2a0', sunDir: [0.25, 0.78, 0.3], accent: '#ffb070', accN: 8, accY: [0.3, 0.7], accCol: '#ffb070', accSize: 5 },
  space: { top: '#03040c', mid: '#070c1c', horizon: '#0d1730', ground: '#060a14', sun: '#bcd8ff', sunDir: [0.3, 0.75, 0.35], accent: '#67e8f9', accN: 10, accY: [0.1, 0.6], accCol: '#67e8f9', accSize: 4 },
  city: { top: '#5b8fd0', mid: '#9cc4ea', horizon: '#dfe9f2', ground: '#70747a', sun: '#fff1d0', sunDir: [0.45, 0.7, 0.3], accent: '#ffffff', accN: 8, accY: [0.4, 0.8], accCol: '#ffffff', accSize: 6 },
  giant_house: { top: '#ffe9c4', mid: '#f7d9a8', horizon: '#fbe8cc', ground: '#8a5a34', sun: '#fff3d6', sunDir: [0.62, 0.62, 0.28], accent: '#fff6e0', accN: 6, accY: [0.5, 0.8], accCol: '#fff1d0', accSize: 7 },
  undertale: { top: '#4a1c08', mid: '#c2521c', horizon: '#ffd27a', ground: '#6b3a1c', sun: '#ffe6a8', sunDir: [0.14, 0.42, -0.9], accent: '#ffc46a', accN: 8, accY: [0.35, 0.75], accCol: '#ffd98a', accSize: 6 },
  medieval_village: { top: '#3f86d6', mid: '#8ec6f0', horizon: '#eef4f8', ground: '#8a7d63', sun: '#fff1d0', sunDir: [0.46, 0.72, 0.34], accent: '#ffffff', accN: 10, accY: [0.5, 0.82], accCol: '#fffaf0', accSize: 7 },
};
export function buildStageEnvironment(pmrem, id) {
  const pal = ENV_PALETTE[id] || ENV_PALETTE.park;
  const scene = new THREE.Scene();
  // 하늘 그라데이션 돔
  const skyCan = document.createElement('canvas'); skyCan.width = 16; skyCan.height = 256;
  const sg = skyCan.getContext('2d');
  const gr = sg.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, pal.top); gr.addColorStop(0.45, pal.mid); gr.addColorStop(0.62, pal.horizon); gr.addColorStop(0.66, pal.ground); gr.addColorStop(1, pal.ground);
  sg.fillStyle = gr; sg.fillRect(0, 0, 16, 256);
  const skyT = new THREE.CanvasTexture(skyCan); skyT.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide }));
  scene.add(dome);
  // ㅡㅡ 지면 반사용 바닥 원판 (하늘이 아닌 지면 색으로 반사)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(58, 24), new THREE.MeshBasicMaterial({ color: pal.ground }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.5; scene.add(floor);
  // ㅡㅡ 태양 (밝은 반사 하이라이트)
  const sd = new THREE.Vector3(...pal.sunDir).normalize();
  const sun = new THREE.Mesh(new THREE.SphereGeometry(5.5, 16, 12), new THREE.MeshBasicMaterial({ color: pal.sun }));
  sun.position.copy(sd).multiplyScalar(46); scene.add(sun);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(12, 16, 12), new THREE.MeshBasicMaterial({ color: pal.sun, transparent: true, opacity: 0.35 }));
  halo.position.copy(sun.position); scene.add(halo);
  // ㅡㅡ 밝은 구름/조명 패널 (금속 반사에 풍부한 하이라이트)
  const accMat = new THREE.MeshBasicMaterial({ color: pal.accCol });
  const accGeo = new THREE.SphereGeometry(pal.accSize, 10, 8);
  for (let i = 0; i < pal.accN; i++) {
    const a = (i / pal.accN) * Math.PI * 2 + (id === 'park' ? 0.4 : 0);
    const y = pal.accY[0] + ((i * 37) % 10) / 10 * (pal.accY[1] - pal.accY[0]);
    const m = new THREE.Mesh(accGeo, accMat);
    const rad = 42; const sq = Math.sqrt(Math.max(0.05, 1 - y * y));
    m.position.set(Math.cos(a) * sq * rad, y * rad, Math.sin(a) * sq * rad); m.scale.set(1.6, 0.6, 1.6); scene.add(m);
  }
  const rt = pmrem.fromScene(scene, 0.035, 0.1, 120);
  // 정리
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  skyT.dispose();
  return rt;
}

// ══════════════════════════════════════════════════════════════
// v8: 자연스러운 야외 표지판 시스템 (PBR 판면 + 입체 테두리 + 기둥·브래킷·볼트)
// ══════════════════════════════════════════════════════════════
const SIGN_FONT = '"Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", system-ui, sans-serif';
// 판면 캔버스 그리기 (나무결·명판 스타일) — 모든 표지판 공용
function drawBoardFace(g, W, H, o) {
  const { bg = '#1f3a2a', bg2 = null, border = '#e8d9a8', fg = '#fbf4dc', subFg = null, title = '', sub = '', icon = '', style = 'wood', titleSize = null, subText = null } = o;
  // 바탕 (나무결 또는 도장 금속)
  if (style === 'wood') {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const r2 = mulberry32Local(9001 + W + H);
    for (let i = 0; i < 160; i++) {
      const y = r2() * H, amp = 1.5 + r2() * 2.5, x0 = r2() * W * 0.4;
      g.strokeStyle = r2() < 0.5 ? 'rgba(255,240,210,0.07)' : 'rgba(20,10,0,0.12)'; g.lineWidth = 1 + r2() * 2.4;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin((x + x0) * 0.012) * amp + (r2() - 0.5) * 2);
      g.stroke();
    }
  } else {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, bg2 || bg); gr.addColorStop(1, bg);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 110; i++) { const y = Math.random() * 0; g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(0, (i * 37) % H, W, 1); }
    const vg = g.createLinearGradient(0, 0, W, 0); vg.addColorStop(0, 'rgba(0,0,0,0.22)'); vg.addColorStop(0.5, 'rgba(255,255,255,0.05)'); vg.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
  // 안쪽 테두리 (페인트 라인)
  const m = Math.round(H * 0.075), lw = Math.max(4, Math.round(H * 0.022));
  g.strokeStyle = border; g.lineWidth = lw; rr(g, m, m, W - m * 2, H - m * 2, Math.round(H * 0.07)); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.24)'; g.lineWidth = Math.max(2, Math.round(lw * 0.35)); rr(g, m + lw * 1.2, m + lw * 1.2, W - (m + lw * 1.2) * 2, H - (m + lw * 1.2) * 2, Math.round(H * 0.055)); g.stroke();
  // 아이콘 + 제목 + 부제 — 판 폭 안에 들어오도록 글자 크기 자동 맞춤
  const hasSub = !!sub;
  const titleText = icon ? `${icon} ${title}` : title;
  const maxTW = W - m * 2 - lw * 3.2;
  const fitPx = (text, basePx, weight) => {
    let px = basePx; g.font = `${weight} ${px}px ${SIGN_FONT}`;
    while (px > 12 && g.measureText(text).width > maxTW) { px -= 2; g.font = `${weight} ${px}px ${SIGN_FONT}`; }
    return px;
  };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cy = hasSub ? H * 0.41 : H * 0.5;
  let ts = titleSize || Math.round(H * (hasSub ? 0.36 : 0.44));
  g.font = `900 ${ts}px ${SIGN_FONT}`;
  if (g.measureText(titleText).width > maxTW) ts = fitPx(titleText, ts, 900);
  g.fillStyle = fg;
  // 글자에 옅은 그림자 + 외곽선으로 어떤 바탕에서도 또렷하게
  g.save(); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = Math.round(ts * 0.08); g.shadowOffsetY = Math.max(2, Math.round(ts * 0.05));
  g.fillText(titleText, W / 2, cy); g.restore();
  g.lineWidth = Math.max(2, Math.round(ts * 0.045)); g.strokeStyle = 'rgba(0,0,0,0.42)'; g.strokeText(titleText, W / 2, cy);
  g.fillStyle = fg; g.fillText(titleText, W / 2, cy);
  if (hasSub) {
    let ss = Math.round(H * 0.17);
    g.font = `800 ${ss}px ${SIGN_FONT}`;
    if (g.measureText(sub).width > maxTW) ss = fitPx(sub, ss, 800);
    g.fillStyle = subFg || fg; g.globalAlpha = 0.92;
    g.fillText(sub, W / 2, H * 0.71); g.globalAlpha = 1;
  }
  // 모서리 못(볼트)
  const br = Math.max(4, Math.round(H * 0.026));
  for (const [bx, by] of [[m * 0.55, m * 0.55], [W - m * 0.55, m * 0.55], [m * 0.55, H - m * 0.55], [W - m * 0.55, H - m * 0.55]]) {
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.arc(bx, by, br * 1.25, 0, 6.283); g.fill();
    g.fillStyle = '#c8cdd4'; g.beginPath(); g.arc(bx, by, br, 0, 6.283); g.fill();
    g.fillStyle = 'rgba(40,44,52,0.75)'; g.fillRect(bx - br * 0.7, by - br * 0.14, br * 1.4, br * 0.28);
  }
}
// 입체 표지판 메시: 두께 있는 판(앞면 PBR 텍스처) + 네 모서리 입체 테두리 + 볼트 + 뒤판
function makeBoardMesh(map, w, h, { frameColor = 0x5a4630, frameMetal = 0.05, frameRough = 0.65, depth = 0.055, edge = 0.045 } = {}) {
  const g = new THREE.Group();
  const sideMat = new THREE.MeshStandardMaterial({ color: frameColor, roughness: frameRough, metalness: frameMetal });
  const faceMat = new THREE.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0.04, envMapIntensity: 0.55, bumpMap: null });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), [sideMat, sideMat, sideMat, sideMat, faceMat, sideMat]);
  slab.castShadow = true; slab.receiveShadow = true; slab.userData.signBoard = true; g.add(slab);
  g.userData.sign = { w, h, faceMat };
  // 입체 테두리 프레임 (판보다 앞으로 살짝 튜표)
  const fw = edge, fd = depth + 0.028;
  const fm = new THREE.MeshStandardMaterial({ color: frameColor, roughness: frameRough * 0.86, metalness: frameMetal, envMapIntensity: 0.9 });
  for (const [bw, bh, bx, by] of [[w + fw * 1.4, fw, 0, h / 2 + fw / 2], [w + fw * 1.4, fw, 0, -h / 2 - fw / 2], [fw, h + fw * 0.2, -w / 2 - fw / 2, 0], [fw, h + fw * 0.2, w / 2 + fw / 2, 0]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, fd), fm); b.position.set(bx, by, 0.012); b.castShadow = true; g.add(b);
  }
  // 볼트 4개 (앞면 모서리)
  const boltMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, roughness: 0.35, metalness: 0.9 });
  const boltGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.012, 6);
  for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const b = new THREE.Mesh(boltGeo, boltMat); b.rotation.x = Math.PI / 2; b.position.set(sx * (w / 2 - edge * 1.1), sy * (h / 2 - edge * 1.1), depth / 2 + 0.005); g.add(b);
  }
  return g;
}
// 판면 텍스처 생성 헬퍼 (비율대로 캔버스 크기 자동)
function boardTexFor(w, h, opts, scale = 220) {
  const H = Math.min(1024, Math.max(256, Math.round(h * scale * 2)));
  const W = Math.round(H * (w / h) / 2) * 2;
  return texRect(W, H, (g, cw, ch) => drawBoardFace(g, cw, ch, opts));
}
// 양면 표지판 (앞뒤 모두 글씨가 보이도록 판을 뒤집어 하나 더 붙임)
function makeBoardDouble(map, w, h, opts) {
  const g = makeBoardMesh(map, w, h, opts);
  const back = makeBoardMesh(map, w, h, opts); back.rotation.y = Math.PI; back.position.z = -0.004; g.add(back);
  return g;
}

// 기둥 하나 (땅속에 단단히 박히도록 yBottom < 0 부터 솟음) + 상단 캡/브래킷
function makePost({ h, r = 0.05, mat, baseMat = null, square = false, bracketTo = null, y0 = -0.35 }) {
  const g = new THREE.Group();
  const topY = y0 + h; // h = 지면 위로 솟는 높이
  const geo = square ? new THREE.BoxGeometry(r * 2, h, r * 2) : new THREE.CylinderGeometry(r * 0.88, r, h, 10);
  const post = new THREE.Mesh(geo, mat); post.position.y = y0 + h / 2; post.castShadow = true; post.receiveShadow = true; post.userData.signPost = true; g.add(post);
  // 땅에 박힌 콘크리트/돌 베이스 돌출부
  const baseM = baseMat || mat;
  if (square) { const base = new THREE.Mesh(new THREE.BoxGeometry(r * 2.9, 0.16, r * 2.9), baseM); base.position.y = 0.08; base.castShadow = true; base.receiveShadow = true; g.add(base); }
  else { const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.7, 0.16, 10), baseM); base.position.y = 0.08; base.castShadow = true; base.receiveShadow = true; g.add(base); }
  // 기둥 꼭대기 캡 (빗물이 스며드는 싱글커트 느낌)
  const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 1.25, r * 0.9, square ? 4 : 10), mat); cap.position.y = topY + r * 0.45; cap.rotation.y = square ? Math.PI / 4 : 0; cap.castShadow = true; g.add(cap);
  // 기둥-판 연결 브래킷(ㅁ자 링 + 볼트)
  if (bracketTo !== null) {
    const bl = Math.abs(bracketTo); const dir = Math.sign(bracketTo || 1);
    const br = new THREE.Mesh(new THREE.BoxGeometry(r * 2.5, 0.055, 0.1), new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.4, metalness: 0.8 }));
    br.position.set(0, topY - 0.12, dir * (r * 1.1)); br.castShadow = true; g.add(br);
    const boltM = new THREE.MeshStandardMaterial({ color: 0xc8cdd4, roughness: 0.32, metalness: 0.9 });
    for (const dy of [-0.04, 0.04]) { const bo = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.115, 6), boltM); bo.rotation.x = Math.PI / 2; bo.position.set(0, topY - 0.12 + dy, dir * (r * 1.1 + 0.04)); g.add(bo); }
    void bl;
  }
  return g;
}
// 상점·시설 사인 (다세팅 간판) — PBR + 고해상도 캔버스
function signMesh(text, w, h, { bg = '#0f172a', fg = '#67e8f9', border = '#22d3ee', font = null, sub = '' } = {}) {
  const t = texRect(1024, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#1a2233'); gr.addColorStop(1, bg);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.strokeStyle = border; g.lineWidth = 14; rr(g, 22, 22, W - 44, H - 44, 30); g.stroke();
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${sub ? 150 : 190}px ${SIGN_FONT}`;
    g.fillText(text, W / 2, sub ? H * 0.42 : H / 2);
    if (sub) { g.font = `800 78px ${SIGN_FONT}`; g.globalAlpha = 0.86; g.fillText(sub, W / 2, H * 0.72); g.globalAlpha = 1; }
  });
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.2, emissive: new THREE.Color(fg), emissiveIntensity: 0.22, emissiveMap: t, envMapIntensity: 0.7 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  void font;
  return m;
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
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.34, metalness: 0.15, envMapIntensity: 1.25 });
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
    ambient: 0.7, hemiSky: 0xffffff, hemiGround: 0x9fb4c8, sunColor: 0xfff6e8, sunIntensity: 2.4, sunPos: [6, 11, 8],
    fill: [0x9ad8ff, 14, [0, 3.2, 3]],
    bg: 0xdce6f2, fog: [0xdce6f2, 22, 60], envIntensity: 0.5, rimColor: 0xffffff, rimIntensity: 0.35,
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
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.5, metalness: 0.38, envMapIntensity: 1.3 });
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
    ambient: 0.4, hemiSky: 0x9fb8ff, hemiGround: 0x2a1f16, sunColor: 0xffe2b8, sunIntensity: 2.6, sunPos: [5, 10, 7],
    fill: [0xff9b4a, 22, [-3.5, 3.5, -2.5]],
    bg: 0x0b0e14, fog: [0x0b0e14, 30, 85], envIntensity: 0.5, rimColor: 0xffb070, rimIntensity: 0.5,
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
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.22, metalness: 0.7, emissive: 0x0a1c33, emissiveIntensity: 0.55, envMapIntensity: 1.55 });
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
    ambient: 0.34, hemiSky: 0x8fb8ff, hemiGround: 0x101a2e, sunColor: 0xdbeafe, sunIntensity: 2.3, sunPos: [6, 12, 8],
    fill: [0x67e8f9, 18, [0, 2.6, 3]],
    bg: 0x03040c, fog: null, envIntensity: 0.7, rimColor: 0x67e8f9, rimIntensity: 0.6,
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
  const signTex = boardTexFor(1.15, 0.72, { bg: '#28583a', bg2: '#224e33', border: '#e9d9a8', fg: '#fbf4dc', title: '공원 안내', sub: '🌳 산책로 · 분수 · 도시 · 쥬라기', style: 'wood' });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.72, metalness: 0.03, envMapIntensity: 0.5 });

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
      // v8: 자연스러운 공원 안내판 — 땅에 박힌 나무 기둥(돌 베이스) + 금속 브래킷 + 입체 테두리 PBR 판면
      // v16: 중세 마을 표지판은 판면 글씨를 바꿔 단다
      const signTex2 = b.village ? boardTexFor(1.15, 0.72, { bg: '#5a3a20', bg2: '#4e321c', border: '#e9d9a8', fg: '#fbf4dc', title: '중세 마을', sub: '🏰 광장 · 시장 · 성문', style: 'wood' }) : signTex;
      const signMat2 = b.village ? new THREE.MeshStandardMaterial({ map: signTex2, roughness: 0.72, metalness: 0.03, envMapIntensity: 0.5 }) : signMat;
      const postMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.82, envMapIntensity: 0.4 });
      const post = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 1.9, 10), postMat)); post.position.y = 0.78; solid.add(post);
      const postBase = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 10), darkMat)); postBase.position.y = 0.07; solid.add(postBase);
      const cap = cast(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.07, 10), postMat)); cap.position.y = 1.745; solid.add(cap);
      const bgroup = makeBoardMesh(signTex2, 1.15, 0.72, { frameColor: 0x63421f, frameRough: 0.68, frameMetal: 0.08, edge: 0.045 });
      bgroup.position.set(0, 1.5, 0.055); solid.add(bgroup);
      for (const sx of [-0.34, 0.34]) { const br = cast(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.1), new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.4, metalness: 0.8 }))); br.position.set(sx, 1.32, 0.03); solid.add(br); }
      addPlankRubble(6, 0.5, 0.05, 0.12);
      const piece = cast(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.05), signMat2)); piece.position.set(0.3, 0.1, 0.3); piece.rotation.x = -1.2; piece.rotation.z = 0.4; rubble.add(piece);
    } else if (b.type === 'bench') {
      const seat = cast(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.46), woodMat)); seat.position.y = 0.5; solid.add(seat);
      const back = cast(new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.44, 0.07), woodMat)); back.position.set(0, 0.82, -0.22); back.rotation.x = -0.12; solid.add(back);
      for (const sx of [-1, 1]) { const leg = cast(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.44), darkMat)); leg.position.set(sx * 0.72, 0.25, 0); solid.add(leg); }
      addPlankRubble(10, 0.7, 0.06, 0.18);
    } else if (b.type === 'fence') {
      for (const y of [0.3, 0.62]) { const rail = cast(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.06), whiteMat)); rail.position.y = y; solid.add(rail); }
      for (let i = -2; i <= 2; i++) { const p = cast(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.82, 0.05), whiteMat)); p.position.set(i * 0.4, 0.41, 0); solid.add(p); }
      addPlankRubble(7, 0.5, 0.05, 0.1);
    } else if (b.type === 'blocks') {
      // v9: 알록달록 장난감 블록 탑 (거인의 집)
      const cols = [0xe63946, 0x4f8ef7, 0x4ade80, 0xffd23f, 0xc084fc, 0xff8c42];
      const mats = cols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.42, metalness: 0.04 }));
      const stack = [[-0.34, 0.34, -0.3, 0.14], [0.34, 0.34, -0.3, -0.1], [-0.34, 0.34, 0.34, 0.2], [0.34, 0.34, 0.34, -0.16], [-0.2, 0.95, 0.02, 0.34], [0.28, 0.95, -0.02, -0.28], [0.02, 1.54, 0, 0.1], [0.04, 2.13, -0.03, 0.52], [0, 2.62, 0, -0.2]];
      stack.forEach(([x, y, z, ry], i) => {
        const m = cast(new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.58), mats[i % mats.length]));
        m.position.set(x, y, z); m.rotation.y = ry; solid.add(m);
      });
      addPlankRubble(12, 0.42, 0.4, 0.4);
      for (let i = 0; i < 10; i++) { const c = cast(new THREE.Mesh(new THREE.BoxGeometry(0.32 + R() * 0.2, 0.3 + R() * 0.16, 0.3 + R() * 0.18), mats[(i + 2) % mats.length])); c.position.set((R() - 0.5) * 2.4, 0.16 + R() * 0.12, (R() - 0.5) * 2.4); c.rotation.set(R() * 3, R() * 6, R() * 2); rubble.add(c); }
    } else if (b.type === 'barrel') {
      // v16: 중세 나무 술통 — 철제 테 (파괴하면 나무 토막이 흩어짐)
      const staveMat = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8, metalness: 0.02 });
      const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.42, metalness: 0.82 });
      const bulge = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.56, 16), staveMat)); bulge.position.y = 0.52; solid.add(bulge);
      const bot = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.28, 16), staveMat)); bot.position.y = 0.14; solid.add(bot);
      const top = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.42, 0.28, 16), staveMat)); top.position.y = 0.9; solid.add(top);
      for (const [y, r] of [[0.13, 0.44], [0.52, 0.515], [0.92, 0.45]]) { const hp = cast(new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 22), hoopMat)); hp.rotation.x = Math.PI / 2; hp.position.y = y; solid.add(hp); }
      const lid = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), darkMat)); lid.position.y = 1.04; solid.add(lid);
      addPlankRubble(7, 0.5, 0.05, 0.16);
      for (let i = 0; i < 4; i++) { const c = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.44, 0.26, 12), staveMat)); c.position.set((R() - 0.5) * 1.5, 0.16 + R() * 0.12, (R() - 0.5) * 1.5); c.rotation.set(R() * 3, R() * 6, R() * 2); rubble.add(c); }
    } else if (b.type === 'haybale') {
      // v16: 건초 더미 (원통형 건초 단 + 밧줄)
      const hayMat = new THREE.MeshStandardMaterial({ color: 0xd9b85a, roughness: 0.95, metalness: 0.0 });
      const ropeMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 });
      const rolls = [[0, 0.56, -0.34, 0], [0.06, 0.56, 0.34, 0.12], [0.02, 1.46, 0, 0.5]];
      for (const [x, y, z, ry] of rolls) { const c = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.15, 16), hayMat)); c.rotation.z = Math.PI / 2; c.rotation.y = ry; c.position.set(x, y, z); solid.add(c); }
      for (const zz of [-0.34, 0.34]) { const rp = cast(new THREE.Mesh(new THREE.TorusGeometry(0.565, 0.03, 6, 20), ropeMat)); rp.rotation.y = Math.PI / 2; rp.position.set(0.0, 0.56, zz); solid.add(rp); }
      addPlankRubble(6, 0.5, 0.05, 0.14);
      for (let i = 0; i < 8; i++) { const c = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3 + R() * 0.2, 0.12, 0.1 + R() * 0.1), hayMat)); c.position.set((R() - 0.5) * 2.0, 0.08 + R() * 0.1, (R() - 0.5) * 2.0); c.rotation.set(R() * 3, R() * 6, R() * 2); rubble.add(c); }
    } else if (b.type === 'marketStall') {
      // v16: 시장 가판대 — 나무 기둥 4개 + 카운터 + 줄무늬 천막 + 과일/빵 상품
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6b4425, roughness: 0.82, metalness: 0.03 });
      const plankMat2 = new THREE.MeshStandardMaterial({ color: 0xa9743f, roughness: 0.8 });
      const redC = new THREE.MeshStandardMaterial({ color: 0xb3282e, roughness: 0.9, side: THREE.DoubleSide });
      const creamC = new THREE.MeshStandardMaterial({ color: 0xf1e6c8, roughness: 0.9, side: THREE.DoubleSide });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = cast(new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.3, 0.14), postMat)); p.position.set(sx * 1.25, 1.15, sz * 0.72); solid.add(p); }
      const cnt = cast(new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.85, 0.72), plankMat2)); cnt.position.set(0, 0.46, -0.36); solid.add(cnt);
      const top2 = cast(new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.1, 0.86), postMat)); top2.position.set(0, 0.93, -0.36); solid.add(top2);
      // 줄무늬 천막 (앞으로 살짝 기운 두 장)
      for (let i = 0; i < 5; i++) { const m = cast(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 2.0), i % 2 ? creamC : redC)); m.position.set(-1.1 + i * 0.55, 2.42, 0.06); m.rotation.x = 0.2; solid.add(m); }
      // 상품: 빵·과일·항아리
      const goods = [[0xe8a13a, -0.8, 0.99, -0.36], [0xe8a13a, -0.55, 0.99, -0.3], [0xc0392b, 0.2, 1.0, -0.38], [0xc0392b, 0.42, 1.0, -0.32], [0x4e9a3a, 0.72, 1.0, -0.38], [0x8a5a34, 1.05, 1.02, -0.36]];
      for (const [col, gx, gy, gz] of goods) { const gd = cast(new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }))); gd.position.set(gx, gy, gz); gd.scale.y = 0.8; solid.add(gd); }
      addPlankRubble(10, 0.7, 0.05, 0.16);
      for (let i = 0; i < 4; i++) { const c = cast(new THREE.Mesh(new THREE.BoxGeometry(0.5 + R() * 0.3, 0.04, 0.4 + R() * 0.2), i % 2 ? redC : creamC)); c.position.set((R() - 0.5) * 2.2, 0.08 + R() * 0.12, (R() - 0.5) * 1.8); c.rotation.set(R() * 0.8, R() * 6, R() * 0.8); rubble.add(c); }
    }
    for (const m of rubble.children) m.castShadow = false;
    group.add(g);
    map.set(b.id, { g, solid, rubble, broken: false, type: b.type });
  }
  return map;
}

function buildPark(group, st, layout) {
  const HX = layout.halfX ?? layout.half, HZ = layout.halfZ ?? layout.half;
  const rng = mulberry32Local(20261225);
  // v8: 바닥 텍스처를 구역별 3장으로 분할하고 축척을 x·z 동일(10.24 px/m)하게 바로잡았다.
  //   (기존에는 300×200m 지도를 2048² 한 장에 그리면서 x 6.83 px/m·z 10.24 px/m 로 찌그러지고,
  //    도시·쥬라기 구역이 z 로 66m 밀려 그려져 건물·도로와 어긋났다.)
  const PPM = 2048 / 200;            // 균일 축척(px/m): 공원 200m→2048², 도시·쥬라기 50×200m→512×2048
  const drawZone = (g, x0, z0, W, H, zone = null) => {
    const cx = -x0 * PPM, cz = -z0 * PPM;   // 월드 (0,0) 의 캔버스 좌표
    const wx = (x) => (x - x0) * PPM, wz = (z) => (z - z0) * PPM;
    const m2c = (m) => m * PPM;
    // v10: 레이아웃 좌표는 1.75배 확대된 '실제 월드 좌표' — 캔버스는 스케일 전 좌표계로 그리므로 구역 비율로 되돌린다
    //   (이 변환이 없으면 광장·산책로 둘레 길·꽃밭·우리 흙바닥이 3D 오브젝트보다 1.75배 크게/멀리 그려져 어긋났다)
    const toOldX = (zone && zone.toOldX) || ((v) => v);
    const toOldZ = (zone && zone.toOldZ) || ((v) => v);
    const plazaRo = toOldX(layout.plazaR), pathHalfO = toOldX(layout.pathHalf), ringRo = toOldX(layout.ringR), ringHalfO = toOldX(layout.ringHalf);
    const s = Math.max(W, H);
    g.fillStyle = '#7dbf4c'; g.fillRect(0, 0, W, H);
    const greens = ['#8ccf5a', '#74b542', '#86c852', '#6fae3e', '#93d45f', '#7ac247'];
    const nBlobs = Math.round(5600 * (W * H) / (2048 * 2048));
    for (let i = 0; i < nBlobs; i++) {
      g.globalAlpha = 0.16 + rng() * 0.24;
      g.fillStyle = greens[(rng() * greens.length) | 0];
      g.beginPath(); g.ellipse(rng() * W, rng() * H, 4 + rng() * 13, 3 + rng() * 8, rng() * 3, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    const pathCol = '#dbcda8', curbCol = '#b4a47e', joint = 'rgba(140,112,72,0.30)';
    const setStroke = (col, lw) => { g.strokeStyle = col; g.lineWidth = m2c(lw); g.lineCap = 'butt'; };
    // 광장
    g.fillStyle = curbCol; g.beginPath(); g.arc(cx, cz, m2c(plazaRo + 0.22), 0, Math.PI * 2); g.fill();
    g.fillStyle = pathCol; g.beginPath(); g.arc(cx, cz, m2c(plazaRo), 0, Math.PI * 2); g.fill();
    // 십자 산책로 + 둘레 산책로 (테두리 → 바닥) — 공원 핵심(±100m) 안에서만
    setStroke(curbCol, pathHalfO * 2 + 0.44);
    g.beginPath(); g.moveTo(cx, wz(-100)); g.lineTo(cx, wz(100)); g.moveTo(wx(-100), cz); g.lineTo(wx(100), cz); g.stroke();
    setStroke(curbCol, ringHalfO * 2 + 0.44);
    g.beginPath(); g.arc(cx, cz, m2c(ringRo), 0, Math.PI * 2); g.stroke();
    setStroke(pathCol, pathHalfO * 2);
    g.beginPath(); g.moveTo(cx, wz(-100)); g.lineTo(cx, wz(100)); g.moveTo(wx(-100), cz); g.lineTo(wx(100), cz); g.stroke();
    setStroke(pathCol, layout.ringHalf * 2);
    g.beginPath(); g.arc(cx, cz, m2c(ringRo), 0, Math.PI * 2); g.stroke();
    // 벽돌 줄눈
    g.strokeStyle = joint; g.lineWidth = 2;
    for (let d = -100; d <= 100; d += 0.58) {
      const c = wz(d), ax = cx - m2c(pathHalfO), bx = cx + m2c(pathHalfO);
      g.beginPath(); g.moveTo(ax, c); g.lineTo(bx, c); g.stroke();
      const c2 = wx(d), ay = cz - m2c(pathHalfO), by = cz + m2c(pathHalfO);
      g.beginPath(); g.moveTo(c2, ay); g.lineTo(c2, by); g.stroke();
    }
    for (let k = 0; k < 96; k++) {
      const a = (k / 96) * Math.PI * 2;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * m2c(ringRo - ringHalfO), cz + Math.sin(a) * m2c(ringRo - ringHalfO));
      g.lineTo(cx + Math.cos(a) * m2c(ringRo + ringHalfO), cz + Math.sin(a) * m2c(ringRo + ringHalfO)); g.stroke();
    }
    // 광장 무늬
    g.strokeStyle = 'rgba(140,112,72,0.38)'; g.lineWidth = 3;
    for (const rr0 of [3.4, 4.9, 6.4, 7.9]) { g.beginPath(); g.arc(cx, cz, m2c(rr0), 0, Math.PI * 2); g.stroke(); }
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * m2c(3.4), cz + Math.sin(a) * m2c(3.4)); g.lineTo(cx + Math.cos(a) * m2c(plazaRo), cz + Math.sin(a) * m2c(plazaRo)); g.stroke(); }
    g.fillStyle = '#c9b992'; g.beginPath(); g.arc(cx, cz, m2c(3.35), 0, Math.PI * 2); g.fill();
    // 꽃밭 흙
    for (const fb of layout.flowerBeds) {
      const fx = toOldX(fb.x), fz = toOldZ(fb.z), fr = toOldX(fb.r);
      g.fillStyle = '#8a6a45'; g.beginPath(); g.arc(wx(fx), wz(fz), m2c(fr + 0.12), 0, Math.PI * 2); g.fill();
      g.fillStyle = '#6b4a2f'; g.beginPath(); g.arc(wx(fx), wz(fz), m2c(fr), 0, Math.PI * 2); g.fill();
    }
    const rectM = (x0, z0, x1, z1, col) => { g.fillStyle = col; g.fillRect(wx(x0), wz(z0), (x1 - x0) * PPM, (z1 - z0) * PPM); };

    // v9.1: 도시 분리 — 공원 동쪽 끝(x 100..150)은 울타리 너머 잔디 완충지대
    rectM(100, -98, 150, 98, '#79b848');

    // ── 🦖 쥬라기 공원 구역 (x -150..-102) ──
    rectM(-150, -98, -102, 98, '#44703a');           // 짙은 정글 잔디
    rectM(-150, -3, -100, 3, '#8b6b47');             // 입구 길 (공원 서쪽 산책로와 연결)
    rectM(-128, -93, -124, -3, '#8b6b47');           // 우리 사이 중앙 복도
    rectM(-134, 26, -108, 32, '#8b6b47');           // 초소 앞 광장길 (v12: 새 우리 남쪽으로 이동)
    rectM(-145, 28, -135, 42, '#8b6b47');            // 보안요원 초소 마당
    for (const pen of (layout.pens || [])) {
      const px0 = toOldX(pen.x0), px1 = toOldX(pen.x1), pz0 = toOldZ(pen.z0), pz1 = toOldZ(pen.z1);
      rectM(px0 + 0.5, pz0 + 0.5, px1 - 0.5, pz1 - 0.5, '#6e563c'); // 우리 흙바닥
      g.fillStyle = 'rgba(60,44,28,0.35)';
      for (let k = 0; k < 10; k++) { const px = px0 + 2 + rng() * (px1 - px0 - 4), pz = pz0 + 2 + rng() * (pz1 - pz0 - 4); g.beginPath(); g.ellipse(wx(px), wz(pz), 0.6 * PPM + rng() * 0.8 * PPM, 0.4 * PPM + rng() * 0.5 * PPM, rng() * 3, 0, Math.PI * 2); g.fill(); }
    }
    // 미세한 마감 노이즈 — 단색 대비 원경 뭉개짐 방지
    for (let i = 0; i < nBlobs * 1.6; i++) {
      g.globalAlpha = 0.05 + rng() * 0.08;
      g.fillStyle = rng() < 0.5 ? '#ffffff' : '#0a1a06';
      g.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2);
    }
    g.globalAlpha = 1;
  };

  // 타일형 미세 요철(bump) — 잔디·흙·돌의 근접 질감 (반복되어 가까이서도 또렷)
  const bumpTileCan = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    const r2 = mulberry32Local(777);
    for (let i = 0; i < 2400; i++) {
      const x = r2() * 256, y = r2() * 256, len = 3 + r2() * 9, a = -Math.PI / 2 + (r2() - 0.5) * 1.2;
      const light = r2() < 0.55;
      g.strokeStyle = light ? `rgba(235,235,235,${0.2 + r2() * 0.32})` : `rgba(30,30,30,${0.2 + r2() * 0.3})`;
      g.lineWidth = 0.9 + r2() * 1.1;
      for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
        g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + Math.cos(a) * len, y + dy + Math.sin(a) * len); g.stroke();
      }
    }
    for (let i = 0; i < 900; i++) { const x = r2() * 256, y = r2() * 256; g.fillStyle = r2() < 0.5 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.22)'; g.beginPath(); g.arc(x, y, 0.6 + r2() * 1.3, 0, 6.283); g.fill(); }
    return c;
  })();
  const roughTileCan = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 128, 128);
    const r2 = mulberry32Local(4242);
    for (let i = 0; i < 70; i++) { const x = r2() * 128, y = r2() * 128, rad = 6 + r2() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, rad); const v = r2() < 0.5 ? 205 : 250; gr.addColorStop(0, `rgba(${v},${v},${v},0.5)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    return c;
  })();
  const zoneMatFor = (colorTex, metersW, metersH) => {
    const bump = new THREE.CanvasTexture(bumpTileCan); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; bump.repeat.set(metersW * 0.55, metersH * 0.55); bump.anisotropy = 8;
    const rough = new THREE.CanvasTexture(roughTileCan); rough.wrapS = rough.wrapT = THREE.RepeatWrapping; rough.repeat.set(metersW * 0.16, metersH * 0.16);
    return new THREE.MeshStandardMaterial({ map: colorTex, bumpMap: bump, bumpScale: 0.55, roughnessMap: rough, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.1 });
  };
  const zones = [
    { x0: -100, z0: -100, w: 200, h: 200, cx: 0, cz: 0, W: 2048, H: 2048, pw: 350, ph: 350,
      toOldX: (v) => v / (350 / 200), toOldZ: (v) => v / (350 / 200) },
    { x0: -150, z0: -100, w: 50, h: 200, cx: -217, cz: 0, W: 512, H: 2048, pw: 84, ph: 350,
      toOldX: (v) => -150 + (v - (-217 - 42)) * (50 / 84), toOldZ: (v) => -100 + (v + 175) * (200 / 350) },
  ];
  let groundTex = null, ground = null;
  for (const zn of zones) {
    const t = texRect(zn.W, zn.H, (g) => drawZone(g, zn.x0, zn.z0, zn.W, zn.H, zn));
    t.anisotropy = 16;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(zn.pw, zn.ph), zoneMatFor(t, zn.pw, zn.ph));
    m.rotation.x = -Math.PI / 2; m.position.set(zn.cx, 0, zn.cz); m.receiveShadow = true; m.userData.ref = 'ground';
    group.add(m);
    if (zn.W === 2048) { groundTex = t; ground = m; }
  }
  void ground;
  // 공원 바깥 잔디(지평선까지 — 140m 맵을 덮도록 확장)
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x6daa45, roughness: 1 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.y = -0.04; group.add(skirt);

  // ── 하늘 돔(고해상도 그라데이션) + 태양 헤일로 + 2겹 구름 ──
  const skyTex = texRect(512, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0.0, '#1e5fc4'); gr.addColorStop(0.22, '#2f7fdb'); gr.addColorStop(0.42, '#5ea9ee');
    gr.addColorStop(0.58, '#9bd0f8'); gr.addColorStop(0.70, '#d4ecfd'); gr.addColorStop(0.80, '#eef8ff'); gr.addColorStop(1, '#f6fbff');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 지평선 위 부드러운 대기 광채 밴드
    const hz = g.createLinearGradient(0, H * 0.56, 0, H * 0.84);
    hz.addColorStop(0, 'rgba(255,255,255,0)'); hz.addColorStop(0.75, 'rgba(255,252,244,0.42)'); hz.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hz; g.fillRect(0, H * 0.56, W, H * 0.28);
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 32, 20), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  sky.renderOrder = -10; group.add(sky);
  // 태양 헤일로 (부드러운 방사형 글로우 2겹)
  const haloTex = tex(256, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,252,236,1)'); gr.addColorStop(0.12, 'rgba(255,246,214,0.95)'); gr.addColorStop(0.3, 'rgba(255,238,190,0.42)');
    gr.addColorStop(0.6, 'rgba(255,236,190,0.12)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const sunDir = new THREE.Vector3(14, 24, 12).normalize();
  for (const [sc, op] of [[120, 0.95], [230, 0.4]]) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, opacity: op, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    halo.position.copy(sunDir).multiplyScalar(310); halo.scale.setScalar(sc); halo.renderOrder = -9; group.add(halo);
  }
  const cloudTex = tex(512, (g, s) => {
    g.clearRect(0, 0, s, s);
    const lobes = [[0.5, 0.6, 0.23], [0.31, 0.63, 0.17], [0.69, 0.63, 0.18], [0.4, 0.47, 0.16], [0.6, 0.49, 0.15], [0.22, 0.68, 0.1], [0.79, 0.68, 0.1], [0.5, 0.4, 0.11]];
    for (const [x, y, r] of lobes) {
      const gr = g.createRadialGradient(s * x, s * y, 0, s * x, s * y, s * r);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.55, 'rgba(250,253,255,0.62)'); gr.addColorStop(1, 'rgba(240,248,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(s * x, s * y, s * r, 0, Math.PI * 2); g.fill();
    }
    // 아래쪽 푸른 그림자로 입체감
    const sh = g.createLinearGradient(0, s * 0.58, 0, s * 0.86);
    sh.addColorStop(0, 'rgba(200,222,246,0)'); sh.addColorStop(1, 'rgba(176,206,240,0.32)');
    g.fillStyle = sh; g.beginPath(); g.ellipse(s * 0.5, s * 0.7, s * 0.36, s * 0.13, 0, 0, Math.PI * 2); g.fill();
  });
  const clouds = [];
  for (let i = 0; i < 18; i++) {
    const high = i >= 12;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: high ? 0.55 : 0.92, depthWrite: false, fog: false, toneMapped: false }));
    const a = (i / 18) * Math.PI * 2 + rng() * 0.6, rad = high ? 190 + rng() * 80 : 140 + rng() * 100;
    sp.position.set(Math.cos(a) * rad, high ? 70 + rng() * 30 : 34 + rng() * 30, Math.sin(a) * rad);
    const sc = (high ? 44 : 32) + rng() * 26; sp.scale.set(sc * 1.9, sc * (high ? 0.62 : 1), 1);
    sp.userData.speed = (high ? 0.18 : 0.35) + rng() * 0.4;
    group.add(sp); clouds.push(sp);
  }

  // ── 분수대 ──
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9d1c1, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.6 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0xb8af9e, roughness: 0.82, envMapIntensity: 0.55 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x3fa9e6, roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.86, emissive: 0x0a3348, emissiveIntensity: 0.3, envMapIntensity: 1.7 });
  const fountain = new THREE.Group(); fountain.scale.setScalar(PARK_SCALE); group.add(fountain); // v10: 확대된 공원(×1.75)에 맞춰 분수대도 같은 배율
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
  const trunkInst = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.86, envMapIntensity: 0.4 }), Math.max(1, treeCount));
  trunkInst.castShadow = true; trunkInst.receiveShadow = true; trunkInst.frustumCulled = false;
  const blobGeo = new THREE.IcosahedronGeometry(1.5, 1);
  const leafInst = new THREE.InstancedMesh(blobGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true, envMapIntensity: 0.45 }), Math.max(1, treeCount * 2));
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
    const gz = new THREE.Group(); gz.position.set(layout.gazebo.x, 0, layout.gazebo.z); gz.scale.setScalar(PARK_SCALE); group.add(gz); // v10: 확대 공원 배율에 맞춤
    const woodM = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.85, 0.14, 24), stoneMat); floor.position.y = 0.07; floor.receiveShadow = true; gz.add(floor);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.0, 0.2), woodM); post.position.set(sx * 1.9, 1.5, sz * 1.9); post.castShadow = true; gz.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.18, 4.3), woodM); beam.position.y = 3.02; gz.add(beam);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 1.35, 8), new THREE.MeshStandardMaterial({ color: 0xb0523a, roughness: 0.75 })); roof.position.y = 3.78; roof.rotation.y = Math.PI / 8; roof.castShadow = true; gz.add(roof);
  }

  // ── 입구 아치 + 표지판 ──
  const darkSteelBand = new THREE.MeshStandardMaterial({ color: 0x33383f, roughness: 0.38, metalness: 0.85, envMapIntensity: 1.2 });
  const bandSteel = new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.2 });
  if (layout.arch) {
    const ar = new THREE.Group(); ar.position.set(layout.arch.x, 0, layout.arch.z); ar.scale.setScalar(PARK_SCALE); group.add(ar); // v10: 확대 공원 배율에 맞춤
    const woodM = new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: 0.8 });
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 4.2, 0.34), woodM); post.position.set(sx * 2.7, 2.1, 0); post.castShadow = true; ar.add(post); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.52, 0.42), woodM); beam.position.y = 4.42; beam.castShadow = true; ar.add(beam);
    // v8: 아치 간판 — 목재 기둥에 돌 베이스·금속 띠, 고해상도 목판 PBR 판면 + 입체 테두리
    const postWood = new THREE.MeshStandardMaterial({ color: 0x6f4a2a, roughness: 0.8, envMapIntensity: 0.45 });
    ar.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0x8a5a34) o.material = postWood; });
    for (const sx of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.62), new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 0.82, envMapIntensity: 0.5 })); base.position.set(sx * 2.7, 0.17, 0); base.castShadow = true; base.receiveShadow = true; ar.add(base);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.4), darkSteelBand); band.position.set(sx * 2.7, 3.5, 0); ar.add(band);
    }
    const archTex = boardTexFor(5.4, 1.1, { bg: '#1f4a2c', bg2: '#183d24', border: '#f0cf6a', fg: '#fff7dc', title: '🌳 RAGDOL 공원', titleSize: 200, style: 'wood' }, 230);
    const board = makeBoardDouble(archTex, 5.4, 1.1, { frameColor: 0x5c3d1e, frameRough: 0.7, frameMetal: 0.06, edge: 0.06 });
    board.position.set(0, 4.44, 0.26); ar.add(board);
    for (const sx of [-1.9, 1.9]) { const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.48), bandSteel); strap.position.set(sx, 4.46, 0.02); ar.add(strap); }
  }

  // ── 생울타리(월드 외곽 경계 + 공원과 도시/쥬라기 구역 사이 — 통행 입구는 비워 둔다) ──
  {
    const step = 1.7;
    const hedgePts = [];
    const edgeZ = HZ - 0.42, edgeX = HX - 0.42;
    for (let t = -HX + 0.85; t <= HX - 0.85 + 0.01; t += step) { hedgePts.push([t, -edgeZ, 0]); hedgePts.push([t, edgeZ, 0]); }
    for (let t = -HZ + 0.85; t <= HZ - 0.85 + 0.01; t += step) { hedgePts.push([-edgeX, t, Math.PI / 2]); hedgePts.push([edgeX, t, Math.PI / 2]); }
    // v10: 공원 경계는 ±175(layout.halfZ) — 예전 100m 시절 좌표(±99.58)에 생울타리가 남아 공원 한가운데를 가르던 문제 수정.
    //   동쪽(175m)은 대형 울타리로 마감하고, 서쪽(-174.58)은 쥬라기 공원 입구 산책로 폭만 비운 생울타리로 막는다.
    const parkEdge = layout.halfZ - 0.42;
    const edgeGap = layout.pathHalf + 0.45;
    for (let t = -HZ + 0.85; t <= HZ - 0.85 + 0.01; t += step) {
      if (Math.abs(t) > edgeGap) hedgePts.push([-parkEdge, t, Math.PI / 2]);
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
    // v8: 건물 외벽 PBR 재질 — 창틀·층간 몰딩·유리 반사(metalness·roughness) 맵을 티어별로 생성
    const tierMat = [0, 1, 2].map((k) => {
      const [cols, rows] = [[2, 3], [3, 5], [4, 7]][k];
      const S = 512;
      // 공통 레이아웃 계산 (창문 사각형 위치)
      const r2 = mulberry32Local(31337 + k * 101);
      const mx = S * 0.075, top = S * 0.045, bot = S * 0.045;
      const cw = (S - mx * 2) / cols, ch = (S - top - bot) / rows;
      const rects = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = mx + c * cw + cw * 0.17, y = top + r * ch + ch * 0.17, w = cw * 0.66, h = ch * 0.6;
        rects.push({ x, y, w, h, lit: r2() < 0.15, v: r2(), tint: r2() });
      }
      const glass = new Set(rects.map((q, i) => (q.v < 0.5 ? i : -1)).filter((i) => i >= 0));
      const colorT = tex(S, (g, s) => {
        // 외벽 (인스턴스 색으로 틴트되도록 밝은 회백색 + 미세 콘크리트 질감)
        g.fillStyle = '#ececec'; g.fillRect(0, 0, s, s);
        for (let i = 0; i < 500; i++) { g.fillStyle = r2() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(90,95,105,0.07)'; g.fillRect(r2() * s, r2() * s, 1 + r2() * 4, 1 + r2() * 4); }
        // 층간 몰딩 (가로 띠) + 수직 필러
        for (let r = 0; r <= rows; r++) { const y = top + r * ch; g.fillStyle = 'rgba(60,66,76,0.28)'; g.fillRect(0, y - ch * 0.055, s, ch * 0.05); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(0, y - ch * 0.005, s, ch * 0.03); }
        // 1층 상가 (아래쪽 띠): 어두운 처마 + 유리 쇼윈도
        const gf = s - s * 0.105;
        g.fillStyle = 'rgba(42,48,58,0.92)'; g.fillRect(0, gf, s, s - gf);
        for (let c = 0; c < cols; c++) { const x = mx + c * cw + cw * 0.1; g.fillStyle = 'rgba(120,170,205,0.55)'; g.fillRect(x, gf + s * 0.022, cw * 0.8, s * 0.062); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x, gf + s * 0.022, cw * 0.8, s * 0.02); }
        // 창문: 유리(하늘 반사 그라데이션) + 창틀 + 창잔
        rects.forEach((q, i) => {
          // 창틀 (어두운 알루미늄)
          g.fillStyle = '#3a4049'; g.fillRect(q.x - 3, q.y - 3, q.w + 6, q.h + 6);
          // 유리
          const gr = g.createLinearGradient(q.x, q.y, q.x + q.w * 0.5, q.y + q.h);
          if (q.lit) { gr.addColorStop(0, '#fff0b8'); gr.addColorStop(0.5, '#ffd98a'); gr.addColorStop(1, '#c99a4a'); }
          else if (q.tint < 0.45) { gr.addColorStop(0, '#9cc4e6'); gr.addColorStop(0.45, '#5d82a8'); gr.addColorStop(1, '#2e435c'); }
          else { gr.addColorStop(0, '#86b2d8'); gr.addColorStop(0.5, '#4a6c90'); gr.addColorStop(1, '#283a50'); }
          g.fillStyle = gr; g.fillRect(q.x, q.y, q.w, q.h);
          // 대각선 하늘 반사 하이라이트
          g.save(); g.beginPath(); g.rect(q.x, q.y, q.w, q.h); g.clip();
          g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(q.x - q.w * 0.2, q.y + q.h * 0.75); g.lineTo(q.x + q.w * 0.55, q.y - q.h * 0.1); g.lineTo(q.x + q.w * 0.9, q.y - q.h * 0.1); g.lineTo(q.x + q.w * 0.15, q.y + q.h * 0.95); g.closePath(); g.fill();
          g.restore();
          // 창틀 십자 (세로 중앙 + 가로 상단)
          g.fillStyle = '#3a4049'; g.fillRect(q.x + q.w / 2 - 1.6, q.y, 3.2, q.h); g.fillRect(q.x, q.y + q.h * 0.3 - 1.6, q.w, 3.2);
          // 창대(sill) 하이라이트
          g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(q.x - 4, q.y + q.h + 3, q.w + 8, 4);
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(q.x - 4, q.y + q.h + 7, q.w + 8, 2.5);
        });
      });
      const roughT = dataTex(S, (g, s) => {
        g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, s, s); // 벽면 거침 0.82
        for (const q of rects) { g.fillStyle = '#2e2e2e'; g.fillRect(q.x, q.y, q.w, q.h); } // 유리 매끈 0.18
        g.fillStyle = '#e6e6e6'; g.fillRect(0, s - s * 0.105, s, s * 0.105);
      });
      const metalT = dataTex(S, (g, s) => {
        g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, s, s);
        for (const q of rects) { g.fillStyle = q.lit ? '#202020' : '#9a9a9a'; g.fillRect(q.x, q.y, q.w, q.h); } // 유리 금속 0.6
      });
      const bumpT = dataTex(S, (g, s) => {
        g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, s, s);
        for (const q of rects) { g.fillStyle = '#404040'; g.fillRect(q.x, q.y, q.w, q.h); } // 창문 안쪽으로 들어간 느낌
        for (let r = 0; r <= rows; r++) { g.fillStyle = '#e8e8e8'; g.fillRect(0, top + r * ch - ch * 0.06, s, ch * 0.05); }
      });
      return new THREE.MeshStandardMaterial({ map: colorT, roughnessMap: roughT, metalnessMap: metalT, bumpMap: bumpT, bumpScale: 0.8, roughness: 1.0, metalness: 1.0, envMapIntensity: 1.15 });
      void glass; void cw; void ch;
    });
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
        const roofI = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.28, 1), new THREE.MeshStandardMaterial({ color: 0x777b82, roughness: 0.62, metalness: 0.25, envMapIntensity: 0.8 }), n);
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

    // ══ v8: 도시 도로 표지판 — 실제 야외 금속 표지판(기둥·베이스·브래킷·입체 테두리 PBR 판면) ══
    {
      const galv = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.35 });
      const galvDark = new THREE.MeshStandardMaterial({ color: 0x6b747e, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.2 });
      const concB = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.85, envMapIntensity: 0.5 });
      // 1) 공원 → 도시·거인의 집 방향 안내 표지판 (초록 바탕 — 고속도로식 방향판 · v10: 확대 광장(반지름 16.8m) 바깥으로 이동)
      {
        const sg = new THREE.Group(); sg.position.set(22.05, 0, 15.05); sg.rotation.y = -Math.PI / 2; group.add(sg);
        for (const sx of [-0.95, 0.95]) { const p = makePost({ h: 2.95, r: 0.045, mat: galv, baseMat: concB, square: true }); p.position.x = sx; sg.add(p); }
        const t = boardTexFor(2.7, 0.92, { bg: '#15532f', bg2: '#1d6a3c', border: '#f2f4ef', fg: '#ffffff', subFg: '#e9f5ea', title: '🏙️ 도시 · 거인의 집', sub: '맵 선택으로 순간이동', style: 'metal' }, 250);
        const b = makeBoardDouble(t, 2.7, 0.92, { frameColor: 0x8d959e, frameRough: 0.34, frameMetal: 0.85, edge: 0.05 }); b.position.set(0, 2.55, 0.07); sg.add(b);
        for (const sx of [-0.95, 0.95]) for (const sy of [-0.3, 0.3]) { const bo = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 6), galv); bo.rotation.x = Math.PI / 2; bo.position.set(sx, 2.55 + sy, 0.1); sg.add(bo); }
      }
      // 2) 서쪽 쥬라기 공원 방향 안내 표지판 (v10: 확대 광장 바깥으로 이동 · 거리 표기도 확대 공원에 맞춤)
      {
        const sg = new THREE.Group(); sg.position.set(-22.05, 0, -15.05); sg.rotation.y = 0; group.add(sg);
        for (const sx of [-0.9, 0.9]) { const p = makePost({ h: 2.85, r: 0.045, mat: galv, baseMat: concB, square: true }); p.position.x = sx; sg.add(p); }
        const t = boardTexFor(2.5, 0.88, { bg: '#1c3f7a', bg2: '#25509a', border: '#eef2f8', fg: '#ffffff', subFg: '#e6eefb', title: '🦖 쥬라기 공원 ←', sub: '서쪽 끝 · 육식공룡 10우리', style: 'metal' }, 250);
        const b = makeBoardDouble(t, 2.5, 0.88, { frameColor: 0x8d959e, frameRough: 0.34, frameMetal: 0.85, edge: 0.05 }); b.position.set(0, 2.5, -0.07); b.rotation.y = Math.PI; sg.add(b);
      }
      // 3)~4) 가로 이름·횡단보도 표지판은 도시가 독립 맵으로 분리되며 buildCity 쪽으로 이동 (v10: 공원 한가운데 도로 표지판 제거)
    }
  }

  // ══════════════════════════════════════════════════════════
  // 🦖 쥬라기 공원 — 아치 간판 · 우리 12개(전기 울타리 + 여닫이 게이트) · 보안요원 초소
  // ══════════════════════════════════════════════════════════
  {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x5b636c, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.35 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2f353d, roughness: 0.34, metalness: 0.85, envMapIntensity: 1.25 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.85, envMapIntensity: 0.5 });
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
      // v8: 우리 이름판 — 도장 처리된 금속 명판(PBR) + 입체 테두리 + 게이트 상단 행거에 매단 구조
      const boardTex = boardTexFor(2.6, 0.86, { bg: g.locked ? '#3a1410' : '#173325', bg2: g.locked ? '#2c0e0b' : '#102619', border: g.locked ? '#e0564a' : '#e8c35a', fg: g.locked ? '#ffd2c8' : '#fdf3d4', subFg: '#e9ddb8', title: (g.locked ? '🔒 ' : '') + sp.short, sub: g.locked ? '보안 열쇠 필요' : '문 열기', style: 'metal' }, 230);
      const board = makeBoardDouble(boardTex, 2.6, 0.86, { frameColor: g.locked ? 0x5a231c : 0x2e2a20, frameRough: 0.45, frameMetal: 0.6, edge: 0.05 });
      board.position.set(g.outX * 0.35, 3.36, 0); board.rotation.y = Math.PI / 2 * g.outX; grp.add(board);
      for (const hz of [-0.85, 0.85]) { const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), darkSteel); hanger.position.set(0, 2.82, hz); grp.add(hanger); }
      gateRefs.set(g.penIdx, { grp, door, open: false, y: 0 });
    }

    // 🦖 JURASSIC PARK 아치 간판 (입구 x -102.5, z 0 · 공원 쪽을 향해 동쪽 +x)
    {
      const ar = new THREE.Group(); ar.position.set(-178.5, 0, 0); group.add(ar);
      const stoneDark = new THREE.MeshStandardMaterial({ color: 0x3b3833, roughness: 0.85 });
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 1.1), stoneDark); post.position.set(0, 3.1, sz * 4.0); post.castShadow = true; ar.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 9.4), stoneDark); beam.position.set(0, 6.6, 0); beam.castShadow = true; ar.add(beam);
      // v8: 석조 기둥의 받침·기둥머리 몰딩 + 입체 테두리 도장 금속 아치 판면 (양면)
      for (const sz of [-1, 1]) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 0.85, envMapIntensity: 0.5 })); plinth.position.set(0, 0.25, sz * 4.0); plinth.castShadow = true; plinth.receiveShadow = true; ar.add(plinth);
        const capS = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.3, 1.35), new THREE.MeshStandardMaterial({ color: 0x4a4741, roughness: 0.8 })); capS.position.set(0, 6.35, sz * 4.0); ar.add(capS);
      }
      const signTex = boardTexFor(8.6, 2.2, { bg: '#17181a', bg2: '#26282b', border: '#c8281d', fg: '#f6c840', title: '🦖 JURASSIC PARK', titleSize: 150, style: 'metal' }, 150);
      for (const sx of [-1, 1]) {
        const board = makeBoardMesh(signTex, 8.6, 2.2, { frameColor: 0x2a2c30, frameRough: 0.42, frameMetal: 0.6, edge: 0.08 });
        board.position.set(sx * 0.67, 6.58, 0); board.rotation.y = sx * Math.PI / 2; ar.add(board);
      }
    }

    // 🛡️ 보안요원 초소 (남쪽 x -140, z 34)
    {
      const stg = new THREE.Group(); stg.position.set(-245, 0, 59.5); stg.scale.setScalar(1.6); group.add(stg);
      const shed = new THREE.Mesh(new THREE.BoxGeometry(8.4, 3.6, 6.4), new THREE.MeshStandardMaterial({ color: 0x4d5560, roughness: 0.75 })); shed.position.y = 1.8; shed.castShadow = true; shed.receiveShadow = true; stg.add(shed);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.35, 7.0), darkSteel); roof.position.y = 3.75; roof.castShadow = true; stg.add(roof);
      const stationTex = boardTexFor(5.2, 1.2, { bg: '#1c2733', bg2: '#263443', border: '#e6c55a', fg: '#ffe9a8', subFg: '#e6d6a8', title: '🛡️ 보안요원 초소', sub: '열쇠는 보안요원에게', style: 'metal' }, 160);
      const board = makeBoardMesh(stationTex, 5.2, 1.2, { frameColor: 0x2c323a, frameRough: 0.42, frameMetal: 0.6, edge: 0.07 });
      board.position.set(4.24, 2.7, 0); board.rotation.y = Math.PI / 2; stg.add(board);
      for (const bz of [-2.0, 2.0]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.3), darkSteel); br.position.set(4.2, 3.28, bz); stg.add(br); }
    }
    // ⚠️ 입구 경고 표지판
    {
      const wTex = boardTexFor(2.1, 1.05, { bg: '#2a1206', bg2: '#3a1a0a', border: '#f0a83a', fg: '#ffe8b0', subFg: '#ffd9a0', title: '⚠️ 육식공룡 구역', sub: '울타리 문을 열지 마시오', style: 'metal' }, 240);
      for (const [x, z, ry] of [[-182.9, -9.6, Math.PI * 0.75], [-182.9, 9.6, Math.PI * 1.25]]) {
        const sg = new THREE.Group(); sg.position.set(x, 0, z); sg.rotation.y = ry; group.add(sg);
        // 땅에 박힌 금속 기둥 + 콘크리트 베이스 + 브래킷 + 양면 입체 테두리 판면
        const wp = makePost({ h: 2.25, r: 0.045, mat: new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.38, metalness: 0.85, envMapIntensity: 1.2 }), baseMat: new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.85 }), square: true, bracketTo: 1 });
        wp.position.z = -0.115; sg.add(wp);
        const b = makeBoardDouble(wTex, 2.1, 1.05, { frameColor: 0x3a2c1c, frameRough: 0.45, frameMetal: 0.55, edge: 0.05 }); b.position.set(0, 2.1, 0); sg.add(b);
      }
    }
  }

  // ── v9.1: 동쪽 경계 — 사람 키의 여러 배인 울타리 + 생울타리로 공원을 마감 (도시는 순간이동으로만) ──
  {
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x2f6b34, roughness: 0.95 });
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 350), hedgeMat); hedge.position.set(176.8, 2.6, 0); hedge.castShadow = true; hedge.receiveShadow = true; group.add(hedge);
    const hedgeTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 350), new THREE.MeshStandardMaterial({ color: 0x3f8a43, roughness: 0.95 })); hedgeTop.position.set(177.0, 5.6, 0); group.add(hedgeTop);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.4, metalness: 0.8 });
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 350), railMat); fr.position.set(175.0, 1.9, 0); group.add(fr);
    const fr2 = fr.clone(); fr2.position.y = 1.0; group.add(fr2);
    const postG = new THREE.BoxGeometry(0.14, 2.1, 0.14);
    const postI = new THREE.InstancedMesh(postG, railMat, 88); postI.frustumCulled = false; postI.castShadow = true; group.add(postI);
    const o2 = new THREE.Object3D();
    for (let k = 0; k < 88; k++) { o2.position.set(175.0, 1.05, -172 + k * 4); o2.updateMatrix(); postI.setMatrixAt(k, o2.matrix); }
    postI.instanceMatrix.needsUpdate = true;
    const gs = boardTexFor(4.6, 1.1, { bg: '#1f3d68', bg2: '#28508a', border: '#f0e2b6', fg: '#fff6dc', subFg: '#e6eefb', title: '🚧 공원 동쪽 끝', sub: '도시 · 거인의 집은 맵 선택으로 순간이동', style: 'wood' }, 170);
    for (const z of [-60, 40]) { const bd = makeBoardDouble(gs, 4.6, 1.1, { frameColor: 0x4a2f16, edge: 0.06 }); bd.position.set(175.4, 3.2, z); bd.rotation.y = -Math.PI / 2; group.add(bd); }
    const pg = makePost({ h: 3.3, r: 0.06, mat: new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.8 }) });
    for (const z of [-60, 40]) { const p1 = pg.clone(); p1.position.set(175.4, 0, z); group.add(p1); }
  }

  // ── 파괴 가능 오브젝트 ──
  const breakables = buildPoolBreakables(group, layout);

  // ── 작은 위험지대 4곳 (초현실적인 래그돌 놀이용: 용암 · 산성 · 얼음 · 사자 출몰) ──
  const hazardFx = { lava: [], acid: [], ice: [], signs: [] };
  {
    const signWood = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.85 });
    const makeWarnSign = (text, sub, x, z, yaw, bg, fg, border) => {
      // v8: 자연스러운 야외 위험 표지판 — 땅에 박힌 목재 기둥(돌 베이스·금속 브래킷) + 입체 테두리 PBR 판면 + 볼트
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; group.add(g);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6f4f30, roughness: 0.82, envMapIntensity: 0.45 });
      // 기둥은 판 뒤쪽에 세워 앞·뒤 어느 쪽에서 봐도 글씨를 가리지 않게 한다
      const post = makePost({ h: 2.1, r: 0.055, mat: postMat, baseMat: new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.85 }), bracketTo: 1 });
      post.position.z = -0.125; g.add(post);
      const boardTex = boardTexFor(1.4, 0.9, { bg, bg2: null, border, fg, subFg: fg, title: text, sub, style: 'wood' }, 250);
      const board = makeBoardDouble(boardTex, 1.4, 0.9, { frameColor: 0x54381c, frameRough: 0.68, frameMetal: 0.08, edge: 0.05 });
      board.position.set(0, 1.62, 0); g.add(board);
      // 기둥-판 연결 철제 스트랩 2줄
      const strapM = new THREE.MeshStandardMaterial({ color: 0x3c424a, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.2 });
      for (const sy of [-0.24, 0.24]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.09), strapM); st.position.set(0, 1.62 + sy, -0.085); g.add(st); }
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
    ambient: 0.82, hemiSky: 0xdcf1ff, hemiGround: 0x6f9a4f, sunColor: 0xfff1d4, sunIntensity: 2.4, sunPos: [14, 24, 12],
    fill: null, bg: 0xcfe9fc, fog: [0xd9eefc, 175, 430], shadowSize: 15, envIntensity: 0.3, rimColor: 0xa8d8ff, rimIntensity: 0.5,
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

// ── 🏠 v9: 거인의 집 (Giant's House) — 초대형 사람 집 실내 ─────────────────
// 따뜻한 원목 마루 · 벽지 · 걸레받이 · 거대한 창문과 햇살 · 카펫 · 식탁/의자 · 소파/쿠션 ·
// 거실 테이블(머그컵/책) · 책장(알록달록 책) · 스탠드 조명 · 벽시계/액자 · 장난감 블록
// v11: layout.house(월드 좌표)를 로컬 좌표로 축소 복사 — 각도(yaw)·개수(shelves/n)는 그대로 둔다
function scaleHouseLocal(h, K) {
  const n = (v) => v * K;
  const o = {};
  if (h.table) {
    o.table = { ...h.table, x: n(h.table.x), z: n(h.table.z), hw: n(h.table.hw), hd: n(h.table.hd), topY: n(h.table.topY), leg: n(h.table.leg) };
    if (h.table.plate) o.table.plate = { ...h.table.plate, x: n(h.table.plate.x), z: n(h.table.plate.z), r: n(h.table.plate.r) };
    if (h.table.mug) o.table.mug = { ...h.table.mug, x: n(h.table.mug.x), z: n(h.table.mug.z), r: n(h.table.mug.r), h: n(h.table.mug.h) };
  }
  if (h.chairs) o.chairs = h.chairs.map((c) => ({ ...c, x: n(c.x), z: n(c.z), seatY: n(c.seatY), seatW: n(c.seatW), seatD: n(c.seatD), backH: n(c.backH) }));
  if (h.sofa) o.sofa = { ...h.sofa, x: n(h.sofa.x), z: n(h.sofa.z), hw: n(h.sofa.hw), hd: n(h.sofa.hd), seatY: n(h.sofa.seatY), backY: n(h.sofa.backY) };
  if (h.coffee) {
    o.coffee = { ...h.coffee, x: n(h.coffee.x), z: n(h.coffee.z), hw: n(h.coffee.hw), hd: n(h.coffee.hd), topY: n(h.coffee.topY) };
    if (h.coffee.mug) o.coffee.mug = { ...h.coffee.mug, x: n(h.coffee.mug.x), z: n(h.coffee.mug.z), r: n(h.coffee.mug.r), h: n(h.coffee.mug.h) };
    if (h.coffee.book) o.coffee.book = { ...h.coffee.book, x: n(h.coffee.book.x), z: n(h.coffee.book.z), w: n(h.coffee.book.w), d: n(h.coffee.book.d), h: n(h.coffee.book.h) };
  }
  if (h.shelf) o.shelf = { ...h.shelf, x: n(h.shelf.x), z: n(h.shelf.z), hw: n(h.shelf.hw), hd: n(h.shelf.hd), h: n(h.shelf.h) };
  if (h.lamp) o.lamp = { ...h.lamp, x: n(h.lamp.x), z: n(h.lamp.z), baseR: n(h.lamp.baseR), poleR: n(h.lamp.poleR), h: n(h.lamp.h), shadeR: n(h.lamp.shadeR), shadeH: n(h.lamp.shadeH) };
  if (h.blockPiles) o.blockPiles = h.blockPiles.map((b) => ({ ...b, x: n(b.x), z: n(b.z), size: n(b.size) }));
  return o;
}

function buildGiantHouse(group, st, layout) {
  // v11: 거인의 집 2배 확대(176×148×80m) — 내부 연출·가구는 기존 비율(44×37×40 로컬) 그대로 만들고
  //      내부 그룹(inner)을 2배 스케일해 월드 좌표로 펼친다. (가구·문·창문·시계·액자·조명까지 한 번에 비례 확대)
  const HS = 2;
  const inner = new THREE.Group(); inner.scale.setScalar(HS); group.add(inner);
  const hx = st.halfX / HS, hz = st.halfZ / HS, H = st.height / HS;
  const W = hx * 2, D = hz * 2;
  // layout.house 는 월드 좌표(×3.4) → 로컬 좌표로 ÷HS 해서 가구를 만든다
  const house = scaleHouseLocal(layout.house || {}, 1 / HS);
  const rng = mulberry32Local(20261226);
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = cast(new THREE.Mesh(geo, mat)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); inner.add(m); return m; };

  // ── 바닥: 따뜻한 원목 마루 (마루 널 줄눈 + 나뭇결) ──
  const floorTex = texRect(1024, 1024, (g, S) => {
    const cols = ['#a9743f', '#9c6838', '#b07b46', '#a36e3c', '#b6824c', '#95602f'];
    const rows = 12;
    for (let r = 0; r < rows; r++) {
      const y0 = (r / rows) * S, h = S / rows;
      const gcol = cols[r % cols.length];
      g.fillStyle = gcol; g.fillRect(0, y0, S, h);
      // 널 이음새(어긋난 세그먼트)
      const off = (r % 2) * S * 0.35 + rng() * S * 0.1;
      for (let k = 0; k < 3; k++) {
        const x = (off + k * S * 0.42) % S;
        g.fillStyle = 'rgba(60,34,14,0.55)'; g.fillRect(x, y0, 3, h);
        g.fillStyle = cols[(r + k + 1) % cols.length]; g.globalAlpha = 0.35; g.fillRect(x + 3, y0 + 2, S * 0.42 - 4, h - 4); g.globalAlpha = 1;
      }
      // 나뭇결
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = rng() < 0.5 ? 'rgba(255,225,180,0.07)' : 'rgba(50,28,10,0.14)';
        g.lineWidth = 1 + rng() * 2.2;
        const yy = y0 + 4 + rng() * (h - 8), ph = rng() * 6;
        g.beginPath(); for (let x = 0; x <= S; x += 26) { const py = yy + Math.sin(x * 0.012 + ph) * 3 + (rng() - 0.5) * 1.5; if (x) g.lineTo(x, py); else g.moveTo(x, py); } g.stroke();
      }
      g.fillStyle = 'rgba(40,22,8,0.5)'; g.fillRect(0, y0, S, 3);
      g.fillStyle = 'rgba(255,235,200,0.16)'; g.fillRect(0, y0 + 3, S, 2);
    }
    // 널 균일 줄눈을 위한 미세 질감
    for (let i = 0; i < 5000; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,230,190,0.05)' : 'rgba(40,20,8,0.07)'; g.fillRect(rng() * S, rng() * S, 2 + rng() * 5, 1 + rng() * 2); }
  }, [3, 2.6]);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.04, envMapIntensity: 0.7, bumpMap: floorTex, bumpScale: 0.012 });
  const floor = plane(W, D, floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0]); floor.receiveShadow = true; inner.add(floor);

  // ── 벽지 (세로 줄무늬 + 아래쪽 걸레받이/몰딩) ──
  const wallTex = tex(512, (g, S) => {
    g.fillStyle = '#f4e6cf'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 16; i += 2) { g.fillStyle = 'rgba(214,178,128,0.30)'; g.fillRect((i / 16) * S, 0, S / 16, S); }
    for (let i = 0; i < 800; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,250,240,0.35)' : 'rgba(170,135,90,0.12)'; g.fillRect(rng() * S, rng() * S, 2 + rng() * 3, 2 + rng() * 3); }
    // 걸레받이(진한 나무 몰딩)
    g.fillStyle = '#6b4526'; g.fillRect(0, S * 0.90, S, S * 0.10);
    g.fillStyle = 'rgba(255,215,160,0.28)'; g.fillRect(0, S * 0.90, S, 5);
    g.fillStyle = 'rgba(30,16,6,0.4)'; g.fillRect(0, S * 0.985, S, S * 0.015);
    // 위쪽 크라운 몰딩
    g.fillStyle = '#e8d6b8'; g.fillRect(0, 0, S, S * 0.035);
  }, [3, 1]);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86, metalness: 0.0 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf5efe3, roughness: 0.92 });
  inner.add(plane(W, H, wallMat, [0, H / 2, -hz], [0, 0, 0]));
  inner.add(plane(W, H, wallMat, [0, H / 2, hz], [0, Math.PI, 0]));
  inner.add(plane(D, H, wallMat, [-hx, H / 2, 0], [0, Math.PI / 2, 0]));
  inner.add(plane(D, H, wallMat, [hx, H / 2, 0], [0, -Math.PI / 2, 0]));
  inner.add(plane(W, D, ceilMat, [0, H, 0], [Math.PI / 2, 0, 0]));

  // 벽 모서리 · 걸레받이 입체 몰딩 (2.6m 높이의 거대한 나무 판자)
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.62 });
  add(new THREE.BoxGeometry(W, 2.6, 0.5), baseMat, 0, 1.3, -hz + 0.25);
  add(new THREE.BoxGeometry(W, 2.6, 0.5), baseMat, 0, 1.3, hz - 0.25);
  add(new THREE.BoxGeometry(0.5, 2.6, D), baseMat, -hx + 0.25, 1.3, 0);
  add(new THREE.BoxGeometry(0.5, 2.6, D), baseMat, hx - 0.25, 1.3, 0);

  // ── 거대한 문 (남쪽 벽 중앙, 9m × 19m) ──
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x7a4e28, roughness: 0.55, metalness: 0.05 });
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: 0x5a3618, roughness: 0.6 });
  const doorW = 15.3, doorH = 32.3;
  add(new THREE.BoxGeometry(doorW + 1.6, doorH + 0.8, 0.6), doorFrameMat, 0, (doorH + 0.8) / 2, hz - 0.3);
  add(new THREE.BoxGeometry(doorW, doorH, 0.5), doorMat, 0, doorH / 2, hz - 0.62);
  for (const [py, ph] of [[5.1, 8.8], [16.0, 8.8], [26.2, 7.8]]) {
    add(new THREE.BoxGeometry(doorW - 2.2, ph, 0.14), new THREE.MeshStandardMaterial({ color: 0x8b5c33, roughness: 0.5 }), 0, py, hz - 0.9);
    add(new THREE.BoxGeometry(doorW - 3.0, ph - 0.9, 0.08), new THREE.MeshStandardMaterial({ color: 0x74491f, roughness: 0.55 }), 0, py, hz - 0.98);
  }
  const knobMat = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 0.9, roughness: 0.22, emissive: 0x4a3200, emissiveIntensity: 0.4 });
  add(new THREE.SphereGeometry(0.9, 18, 14), knobMat, 5.6, 10.9, hz - 1.0);
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 12), knobMat, 5.6, 10.9, hz - 0.95, Math.PI / 2, 0, 0);
  // 문 옆 거대한 문패
  const doorSign = boardTexFor(3.4, 1.3, { bg: '#2c4a3a', border: '#f0dcae', fg: '#fff6dc', title: 'WELCOME', sub: '거인의 집', style: 'wood' });
  const ds = makeBoardMesh(doorSign, 3.4, 1.3, { frameColor: 0x4a2f16, edge: 0.08 }); ds.position.set(0, 36.5, hz - 0.42); ds.rotation.y = Math.PI; inner.add(ds);

  // ── 거대한 창문과 햇살 (동쪽 벽 x=+hx) ──
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfff7e0, toneMapped: false });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.5 });
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xffedc4, transparent: true, opacity: 0.10, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const windows = [{ z: 18.7, w: 15.3, h: 23.8, y: 23.8 }, { z: -23.8, w: 18.7, h: 25.5, y: 24.7 }];
  for (const w of windows) {
    inner.add(plane(w.h, w.w, winMat, [hx - 0.05, w.y, w.z], [0, -Math.PI / 2, 0]));
    // 창틀 (이중 창살)
    add(new THREE.BoxGeometry(0.5, w.h + 0.8, 0.7), frameMat, hx - 0.3, w.y, w.z - w.w / 2 - 0.35);
    add(new THREE.BoxGeometry(0.5, w.h + 0.8, 0.7), frameMat, hx - 0.3, w.y, w.z + w.w / 2 + 0.35);
    add(new THREE.BoxGeometry(0.5, 0.7, w.w + 1.4), frameMat, hx - 0.3, w.y - w.h / 2 - 0.35, w.z);
    add(new THREE.BoxGeometry(0.5, 0.7, w.w + 1.4), frameMat, hx - 0.3, w.y + w.h / 2 + 0.35, w.z);
    add(new THREE.BoxGeometry(0.3, w.h, 0.35), frameMat, hx - 0.35, w.y, w.z);
    add(new THREE.BoxGeometry(0.3, 0.35, w.w), frameMat, hx - 0.35, w.y, w.z);
    // 햇살 기둥 (창문 → 마루로 기우는 반투명 빛줄기)
    for (let k = -1; k <= 1; k++) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w.w * 0.7, 20), shaftMat);
      shaft.position.set(hx - 6.2, 7.5, w.z + k * 2.4); shaft.rotation.set(0.25, Math.PI / 2 + 0.42, 0.55);
      inner.add(shaft);
    }
  }
  // 창문 빛 반사 (바닥 밝은 패치)
  const patchMat = new THREE.MeshBasicMaterial({ color: 0xfff0cc, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const w of windows) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w.h * 0.62, w.w * 0.8), patchMat); p.rotation.x = -Math.PI / 2; p.rotation.z = 0.5; p.position.set(hx - 7.5, 0.03, w.z - 0.5); inner.add(p); }

  // ── 카펫 (거실 한가운데 — 보송보송한 무늬 양탄자) ──
  const rugTex = tex(512, (g, S) => {
    g.fillStyle = '#b24a3c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#f0d9a8'; g.lineWidth = 18; rr(g, 24, 24, S - 48, S - 48, 26); g.stroke();
    g.strokeStyle = '#7b2c24'; g.lineWidth = 8; rr(g, 46, 46, S - 92, S - 92, 18); g.stroke();
    g.save(); g.translate(S / 2, S / 2); g.rotate(Math.PI / 4); g.strokeStyle = 'rgba(240,217,168,0.85)'; g.lineWidth = 10; g.strokeRect(-S * 0.22, -S * 0.22, S * 0.44, S * 0.44); g.restore();
    for (let i = 0; i < 3000; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,220,180,0.06)' : 'rgba(60,14,10,0.10)'; g.fillRect(rng() * S, rng() * S, 2 + rng() * 4, 1 + rng() * 2); }
  }, [1, 1]);
  const rug = plane(28.9, 22.1, new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95, metalness: 0.0 }), [-19.5, 0.035, 4.4], [-Math.PI / 2, 0, 0.06]); inner.add(rug);
  // 카펫 가장자리 털실 술
  for (let k = 0; k < 14; k++) { add(new THREE.BoxGeometry(0.9, 0.06, 0.5), new THREE.MeshStandardMaterial({ color: 0xf0d9a8, roughness: 0.9 }), -19.9 + 0.05, 0.06, 9.6 - k * 0.95, 0, 0.06, 0); }

  // ══════════════════ 거대한 식탁 (서쪽 위) ══════════════════
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6634, roughness: 0.48, metalness: 0.04, envMapIntensity: 0.6 });
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x6c4220, roughness: 0.55 });
  if (house.table) {
    const t = house.table;
    add(new THREE.BoxGeometry(t.hw * 2, 0.95, t.hd * 2), woodMat, t.x, t.topY - 0.475, t.z);
    add(new THREE.BoxGeometry(t.hw * 2 - 0.5, 0.5, t.hd * 2 - 0.5), woodDark, t.x, t.topY - 1.15, t.z);
    const legGeo = new THREE.BoxGeometry(t.leg * 2, t.topY - 0.95, t.leg * 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(legGeo, woodDark, t.x + sx * (t.hw - 0.9), (t.topY - 0.95) / 2, t.z + sz * (t.hd - 0.9));
    // 식탁 위 거대한 접시·머그컵
    if (t.plate) {
      const plateMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.22, metalness: 0.05 });
      add(new THREE.CylinderGeometry(t.plate.r, t.plate.r * 0.82, 0.22, 36), plateMat, t.plate.x, t.topY + 0.11, t.plate.z);
      add(new THREE.CylinderGeometry(t.plate.r * 0.7, t.plate.r * 0.7, 0.05, 36), new THREE.MeshStandardMaterial({ color: 0xe6e1d2, roughness: 0.25 }), t.plate.x, t.topY + 0.235, t.plate.z);
      add(new THREE.CylinderGeometry(0.5, 0.42, 0.18, 20), new THREE.MeshStandardMaterial({ color: 0xd99a4a, roughness: 0.7 }), t.plate.x, t.topY + 0.32, t.plate.z); // 팬케이크
      add(new THREE.CylinderGeometry(0.42, 0.36, 0.16, 20), new THREE.MeshStandardMaterial({ color: 0xc98536, roughness: 0.7 }), t.plate.x + 0.1, t.topY + 0.48, t.plate.z - 0.08);
    }
    if (t.mug) {
      const mugMat = new THREE.MeshStandardMaterial({ color: 0x3f7fbf, roughness: 0.3, metalness: 0.05 });
      add(new THREE.CylinderGeometry(t.mug.r, t.mug.r * 0.9, t.mug.h, 28), mugMat, t.mug.x, t.topY + t.mug.h / 2, t.mug.z);
      add(new THREE.TorusGeometry(t.mug.r * 0.6, t.mug.r * 0.16, 10, 22, Math.PI * 1.2), mugMat, t.mug.x + t.mug.r * 1.05, t.topY + t.mug.h * 0.52, t.mug.z, 0, 0, -Math.PI * 0.6);
      add(new THREE.CylinderGeometry(t.mug.r * 0.86, t.mug.r * 0.86, 0.08, 24), new THREE.MeshStandardMaterial({ color: 0x4a2a12, roughness: 0.3 }), t.mug.x, t.topY + t.mug.h - 0.1, t.mug.z); // 커피
    }
  }
  // ── 거대한 의자 3개 ──
  if (house.chairs) {
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0xc9705a, roughness: 0.9 });
    for (const c of house.chairs) {
      const g2 = new THREE.Group(); g2.position.set(c.x, 0, c.z); g2.rotation.y = c.yaw; inner.add(g2);
      const seat = cast(new THREE.Mesh(new THREE.BoxGeometry(c.seatW, 0.55, c.seatD), woodMat)); seat.position.y = c.seatY; g2.add(seat);
      const pad = cast(new THREE.Mesh(new THREE.BoxGeometry(c.seatW - 0.5, 0.32, c.seatD - 0.5), cushionMat)); pad.position.y = c.seatY + 0.42; g2.add(pad);
      const back = cast(new THREE.Mesh(new THREE.BoxGeometry(c.seatW, c.backH, 0.5), woodMat)); back.position.set(0, c.seatY + c.backH / 2 + 0.2, -c.seatD / 2 + 0.25); g2.add(back);
      for (const bar of [0.75, 0.45]) { const rb = cast(new THREE.Mesh(new THREE.BoxGeometry(c.seatW - 0.9, 0.34, 0.18), woodDark)); rb.position.set(0, c.seatY + c.backH * bar + 0.4, -c.seatD / 2 + 0.55); g2.add(rb); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const leg = cast(new THREE.Mesh(new THREE.BoxGeometry(0.68, c.seatY, 0.68), woodDark)); leg.position.set(sx * (c.seatW / 2 - 0.35), c.seatY / 2, sz * (c.seatD / 2 - 0.35)); g2.add(leg); }
    }
  }

  // ══════════════════ 거대한 소파 (서쪽 벽) ══════════════════
  if (house.sofa) {
    const s = house.sofa;
    const fabric = new THREE.MeshStandardMaterial({ color: 0x4f7c8a, roughness: 0.95 });
    const fabricDark = new THREE.MeshStandardMaterial({ color: 0x3c626f, roughness: 0.95 });
    const cushion = new THREE.MeshStandardMaterial({ color: 0x6aa0b0, roughness: 0.95 });
    add(new THREE.BoxGeometry(s.hw * 2, s.seatY, s.hd * 2), fabricDark, s.x, s.seatY / 2, s.z);              // 베이스
    add(new THREE.BoxGeometry(s.hw * 2 - 1.0, s.seatY * 0.62, s.hd * 2 - 0.6), fabric, s.x + 0.45, s.seatY + s.seatY * 0.31, s.z); // 좌석 쿠션 베이스
    add(new THREE.BoxGeometry(1.2, s.backY, s.hd * 2), fabricDark, s.x - s.hw + 0.6, s.backY / 2, s.z);     // 등받이
    add(new THREE.BoxGeometry(0.7, s.backY - 1.2, s.hd * 2 - 1.4), fabric, s.x - s.hw + 1.15, (s.backY + 1.2) / 2 + 0.2, s.z);
    for (const sz of [-1, 1]) add(new THREE.BoxGeometry(s.hw * 2, s.seatY + 1.6, 1.2), fabricDark, s.x, (s.seatY + 1.6) / 2, s.z + sz * (s.hd - 0.6)); // 팔걸이
    for (let k = -1; k <= 1; k++) {
      const cu = cast(new THREE.Mesh(new THREE.BoxGeometry(s.hw * 2 - 1.9, 0.75, 2.9), cushion)); cu.position.set(s.x + 0.5, s.seatY + s.seatY * 0.62 + 0.32, s.z + k * 3.05); cu.rotation.x = 0.04 * k; inner.add(cu);
      const bk = cast(new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.5, 2.8), cushion)); bk.position.set(s.x - s.hw + 1.65, s.backY - 1.4, s.z + k * 3.05); bk.rotation.z = -0.14; inner.add(bk);
    }
    // 소파 위 장식 쿠션 2개 (노랑·분홍)
    const pc = [0xffd23f, 0xff8fab];
    for (let k = 0; k < 2; k++) { const p = cast(new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 0.55), new THREE.MeshStandardMaterial({ color: pc[k], roughness: 0.95 }))); p.position.set(s.x - 0.4 + k * 0.5, s.seatY + s.seatY * 0.62 + 1.25, s.z + (k ? 3.4 : -2.6)); p.rotation.set(-0.25, k ? 0.5 : -0.4, -0.4); inner.add(p); }
  }

  // ══════════════════ 거실 테이블 + 머그컵·책 ══════════════════
  if (house.coffee) {
    const c = house.coffee;
    add(new THREE.BoxGeometry(c.hw * 2, 0.55, c.hd * 2), woodMat, c.x, c.topY - 0.275, c.z);
    add(new THREE.BoxGeometry(c.hw * 2 - 0.9, 0.25, c.hd * 2 - 0.9), woodDark, c.x, c.topY - 0.7, c.z);
    const legGeo = new THREE.BoxGeometry(0.86, c.topY - 0.55, 0.86);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(legGeo, woodDark, c.x + sx * (c.hw - 0.55), (c.topY - 0.55) / 2, c.z + sz * (c.hd - 0.55));
    if (c.mug) {
      const mugMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.3 });
      add(new THREE.CylinderGeometry(c.mug.r, c.mug.r * 0.9, c.mug.h, 26), mugMat, c.mug.x, c.topY + c.mug.h / 2, c.mug.z);
      add(new THREE.TorusGeometry(c.mug.r * 0.6, c.mug.r * 0.16, 10, 22, Math.PI * 1.2), mugMat, c.mug.x + c.mug.r * 1.05, c.topY + c.mug.h * 0.52, c.mug.z, 0, 0, -Math.PI * 0.6);
      add(new THREE.CylinderGeometry(c.mug.r * 0.85, c.mug.r * 0.85, 0.08, 24), new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.3 }), c.mug.x, c.topY + c.mug.h - 0.1, c.mug.z);
    }
    if (c.book) {
      const bk = c.book;
      add(new THREE.BoxGeometry(bk.w, bk.h, bk.d), new THREE.MeshStandardMaterial({ color: 0x2f5fa8, roughness: 0.6 }), bk.x, c.topY + bk.h / 2, bk.z, 0, 0.32, 0);
      add(new THREE.BoxGeometry(bk.w * 0.94, bk.h * 0.72, bk.d * 1.02), new THREE.MeshStandardMaterial({ color: 0xf6f1e2, roughness: 0.8 }), bk.x + 0.05, c.topY + bk.h / 2, bk.z, 0, 0.32, 0);
    }
  }

  // ══════════════════ 거대한 책장 (북쪽 벽) ══════════════════
  if (house.shelf) {
    const s = house.shelf;
    const shelfWood = new THREE.MeshStandardMaterial({ color: 0x7a4e28, roughness: 0.55 });
    add(new THREE.BoxGeometry(s.hw * 2, s.h, 0.35), shelfWood, s.x, s.h / 2, s.z - s.hd + 0.25);
    for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.6, s.h, s.hd * 2), shelfWood, s.x + sx * (s.hw - 0.3), s.h / 2, s.z);
    add(new THREE.BoxGeometry(s.hw * 2, 0.7, s.hd * 2), shelfWood, s.x, s.h - 0.35, s.z);
    add(new THREE.BoxGeometry(s.hw * 2, 1.1, s.hd * 2), shelfWood, s.x, 0.55, s.z);
    const n = s.shelves;
    const bookCols = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#d35400', '#2c3e50', '#e74c3c', '#f1c40f', '#3498db', '#e84393'];
    const bookMats = bookCols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 }));
    const bookGeo = new THREE.BoxGeometry(1, 1, 1);
    const books = [];
    for (let sh = 0; sh < n; sh++) {
      const y0 = 1.1 + sh * ((s.h - 1.8) / n);
      if (sh > 0) add(new THREE.BoxGeometry(s.hw * 2 - 1.2, 0.32, s.hd * 2 - 0.4), shelfWood, s.x, y0, s.z);
      let x = s.x - s.hw + 0.9;
      while (x < s.x + s.hw - 1.0) {
        const bw = 0.5 + rng() * 0.7, bh = 1.9 + rng() * 1.9, bd = 1.1 + rng() * 0.5;
        if (rng() < 0.14) { x += 0.7 + rng() * 1.2; continue; }
        const tilt = rng() < 0.16 ? (rng() - 0.5) * 0.35 : 0;
        books.push({ x: x + bw / 2, y: y0 + 0.16 + bh / 2, z: s.z + 0.05, w: bw, h: bh, d: bd, ry: tilt, m: (rng() * bookMats.length) | 0 });
        x += bw + 0.06;
      }
    }
    for (const b of books) { const m = cast(new THREE.Mesh(bookGeo, bookMats[b.m])); m.position.set(b.x, b.y, b.z); m.scale.set(b.w, b.h, b.d); m.rotation.z = b.ry; inner.add(m); }
  }

  // ══════════════════ 스탠드 조명 ══════════════════
  if (house.lamp) {
    const l = house.lamp;
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 0.35, metalness: 0.75 });
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0xffe2a0, roughness: 0.85, emissive: 0xffb64a, emissiveIntensity: 0.85, side: THREE.DoubleSide });
    add(new THREE.CylinderGeometry(l.baseR, l.baseR * 1.15, 0.7, 28), metal, l.x, 0.35, l.z);
    add(new THREE.CylinderGeometry(l.poleR, l.poleR, l.h, 14), metal, l.x, l.h / 2 + 0.5, l.z);
    add(new THREE.CylinderGeometry(l.shadeR * 0.72, l.shadeR, l.shadeH, 28, 1, true), shadeMat, l.x, l.h + 1.2, l.z);
    add(new THREE.SphereGeometry(0.7, 18, 14), new THREE.MeshBasicMaterial({ color: 0xfff4d0, toneMapped: false }), l.x, l.h + 0.9, l.z);
    const lampLight = new THREE.PointLight(0xffc070, 68, 34 * HS, 1.5); lampLight.position.set(l.x, l.h + 0.6, l.z); inner.add(lampLight);
    house._lampLight = lampLight;
  }

  // ══════════════════ 벽시계 · 액자 ══════════════════
  {
    const clockMat = new THREE.MeshStandardMaterial({ color: 0xfaf3e0, roughness: 0.4 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x5a3a1c, roughness: 0.5 });
    add(new THREE.CylinderGeometry(4.0, 4.0, 0.5, 40), rimMat, 13.6, 29.6, -hz + 0.35, Math.PI / 2, 0, 0);
    add(new THREE.CylinderGeometry(3.55, 3.55, 0.55, 40), clockMat, 13.6, 29.6, -hz + 0.42, Math.PI / 2, 0, 0);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; const tick = add(new THREE.BoxGeometry(k % 3 === 0 ? 0.26 : 0.14, k % 3 === 0 ? 0.7 : 0.4, 0.08), new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.6 }), 13.6 + Math.cos(a) * 3.0, 29.6 + Math.sin(a) * 3.0, -hz + 0.76); tick.rotation.z = a + Math.PI / 2; }
    const handMat = new THREE.MeshStandardMaterial({ color: 0x1e1710, roughness: 0.5 });
    const hourHand = new THREE.Group(); hourHand.position.set(13.6, 29.6, -hz + 0.82); inner.add(hourHand);
    const hh = add(new THREE.BoxGeometry(0.26, 1.9, 0.08), handMat, 0, 0.95, 0); hourHand.remove(hh); hourHand.add(hh);
    const minHand = new THREE.Group(); minHand.position.set(13.6, 29.6, -hz + 0.86); inner.add(minHand);
    const mh = add(new THREE.BoxGeometry(0.18, 2.7, 0.08), handMat, 0, 1.35, 0); minHand.remove(mh); minHand.add(mh);
    add(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 16), rimMat, 13.6, 29.6, -hz + 0.9, Math.PI / 2, 0, 0);
    house._clockHands = { hourHand, minHand };

    // 동쪽 벽 액자 2개 (풍경화·가족사진 느낌의 추상화)
    const artColors = [['#7fb8d9', '#3e7c59', '#f0d36b', '#d96b4a'], ['#e8a87c', '#c38d9e', '#41b3a3', '#f5e6ca']];
    const artPos = [{ z: -3.4, y: 26.3 }, { z: 2.5, y: 26.3 }];
    for (let k = 0; k < 2; k++) {
      const artTex = tex(256, (g, S) => {
        g.fillStyle = artColors[k][0]; g.fillRect(0, 0, S, S);
        g.fillStyle = artColors[k][1]; g.beginPath(); g.moveTo(0, S); g.lineTo(0, S * 0.62); g.quadraticCurveTo(S * 0.3, S * 0.38, S * 0.55, S * 0.6); g.quadraticCurveTo(S * 0.8, S * 0.78, S, S * 0.55); g.lineTo(S, S); g.fill();
        g.fillStyle = artColors[k][2]; g.beginPath(); g.arc(S * 0.76, S * 0.24, S * 0.11, 0, 6.283); g.fill();
        g.fillStyle = artColors[k][3]; g.beginPath(); g.ellipse(S * 0.3, S * 0.82, S * 0.2, S * 0.08, 0.2, 0, 6.283); g.fill();
      });
      const fm = new THREE.MeshStandardMaterial({ color: 0x4a2f16, roughness: 0.5 });
      add(new THREE.BoxGeometry(0.4, 8.4, 10.4), fm, hx - 0.35, artPos[k].y, artPos[k].z);
      const art = plane(9.2, 7.2, new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.65 }), [hx - 0.6, artPos[k].y, artPos[k].z], [0, -Math.PI / 2, 0]); inner.add(art);
    }
  }

  // ══════════════════ 장난감 블록 더미 (통행 장애물) ══════════════════
  if (house.blockPiles) {
    const blockCols = [0xe63946, 0x4f8ef7, 0x4ade80, 0xffd23f];
    for (let bi = 0; bi < house.blockPiles.length; bi++) {
      const b = house.blockPiles[bi];
      const mat = new THREE.MeshStandardMaterial({ color: b.color ? new THREE.Color(b.color) : blockCols[bi % 4], roughness: 0.42 });
      for (let k = 0; k < b.n; k++) {
        const m = cast(new THREE.Mesh(new THREE.BoxGeometry(b.size, b.size, b.size), mat));
        m.position.set(b.x + (k % 2 ? 0.15 : -0.1) * b.size * 0.12, b.size * (k + 0.5), b.z + (k ? (rng() - 0.5) * b.size * 0.22 : 0));
        m.rotation.y = (rng() - 0.5) * 0.4 + k * 0.2; inner.add(m);
        // 블록 위 알파벳 글자
        const lc = document.createElement('canvas'); lc.width = lc.height = 64;
        const lg = lc.getContext('2d'); lg.fillStyle = 'rgba(255,255,255,0.9)'; lg.font = '900 46px system-ui, sans-serif'; lg.textAlign = 'center'; lg.textBaseline = 'middle'; lg.fillText('ABCD'[(bi + k) % 4], 32, 35);
        const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace;
        const letter = new THREE.Mesh(new THREE.PlaneGeometry(b.size * 0.62, b.size * 0.62), new THREE.MeshBasicMaterial({ map: lt, transparent: true, toneMapped: false }));
        letter.position.set(b.x + (k % 2 ? 0.15 : -0.1) * b.size * 0.12, b.size * (k + 0.5), b.z + b.size * 0.5 + 0.01);
        letter.rotation.y = m.rotation.y; inner.add(letter);
      }
    }
  }

  // ══════════════════ v11: 고양이 집 · 강아지 집 — 거인의 집마다 맞는 초대형 펫 하우스 ══════════════════
  //   (좌표는 로컬 = 월드/HS · layout.petHouses 를 HS 로 나눠 사용) 입구로 들어가 빛나는 소환 패드를 밟으면 소환 버튼이 뜼다
  const padFx = [];
  for (const ph0 of (layout.petHouses || [])) {
    const cat = ph0.kind === 'cat';
    const x = ph0.x / HS, z = ph0.z / HS, W2 = ph0.w / HS, D2 = ph0.d / HS, Hh = ph0.h / HS;
    const wall = ph0.wall / HS, doorW = ph0.doorW / HS, doorH = ph0.doorH / HS, dir = ph0.dir || 1;
    const padX = ph0.pad.x / HS, padZ = ph0.pad.z / HS, padR = ph0.pad.r / HS;
    const hw = W2 / 2, hd = D2 / 2;
    const frontZ = z + dir * (hd - wall / 2), backZ = z - dir * (hd - wall / 2);
    const wallH = cat ? Hh * 0.66 : Hh * 0.7;
    const floorM = new THREE.MeshStandardMaterial({ color: cat ? 0xffd9e6 : 0xc98a4a, roughness: 0.85 });
    const wallM = new THREE.MeshStandardMaterial({ color: cat ? 0xfff0f5 : 0xb5632f, roughness: 0.82 });
    const trimM = new THREE.MeshStandardMaterial({ color: cat ? 0xff9ec4 : 0x7a4520, roughness: 0.7 });
    const darkM = new THREE.MeshStandardMaterial({ color: cat ? 0x6a4760 : 0x3a2413, roughness: 0.85, side: THREE.DoubleSide });
    // 바닥 + 벽 4면(앞벽은 문 간격) + 문 위 상인방
    add(new THREE.BoxGeometry(W2 - wall * 0.5, 0.16, D2 - wall * 0.5), floorM, x, 0.08, z);
    add(new THREE.BoxGeometry(W2, wallH, wall), wallM, x, wallH / 2, backZ);
    add(new THREE.BoxGeometry(wall, wallH, D2), wallM, x - (hw - wall / 2), wallH / 2, z);
    add(new THREE.BoxGeometry(wall, wallH, D2), wallM, x + (hw - wall / 2), wallH / 2, z);
    const segW = hw - doorW / 2;
    if (segW > 0.05) {
      add(new THREE.BoxGeometry(segW, wallH, wall), wallM, x + (doorW / 2 + segW / 2), wallH / 2, frontZ);
      add(new THREE.BoxGeometry(segW, wallH, wall), wallM, x - (doorW / 2 + segW / 2), wallH / 2, frontZ);
    }
    if (wallH - doorH > 0.1) add(new THREE.BoxGeometry(doorW, wallH - doorH, wall), wallM, x, doorH + (wallH - doorH) / 2, frontZ);
    // 문 테두리 몰딩 (양쪽 기둥 + 상인방)
    add(new THREE.BoxGeometry(0.34, doorH, wall + 0.24), trimM, x - doorW / 2 - 0.16, doorH / 2, frontZ);
    add(new THREE.BoxGeometry(0.34, doorH, wall + 0.24), trimM, x + doorW / 2 + 0.16, doorH / 2, frontZ);
    add(new THREE.BoxGeometry(doorW + 0.7, 0.34, wall + 0.24), trimM, x, doorH + 0.16, frontZ);
    if (cat) {
      // 캣타워 돔 지붕 + 고양이 귀 + 꼭대기 장난감 공
      const domeR = Math.max(hw, hd) * 1.0;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(domeR, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffc9de, roughness: 0.7 }));
      dome.position.set(x, wallH, z); dome.scale.y = (Hh - wallH) / domeR; dome.castShadow = true; inner.add(dome);
      const brim = new THREE.Mesh(new THREE.TorusGeometry(domeR * 0.985, 0.18, 10, 40), trimM); brim.rotation.x = Math.PI / 2; brim.position.set(x, wallH + 0.05, z); inner.add(brim);
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(domeR * 0.24, Hh * 0.28, 4), new THREE.MeshStandardMaterial({ color: 0xff9ec4, roughness: 0.7 }));
        ear.position.set(x + sx * domeR * 0.42, Hh * 0.9, z - dir * domeR * 0.12); ear.rotation.y = Math.PI / 4; ear.castShadow = true; inner.add(ear);
      }
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4 })); ball.position.set(x, Hh + 0.55, z); inner.add(ball);
      // 앞발 모양 장식(분홍 발바닥 패드) — 입구 위 간판 옆
      add(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 20), trimM, x - hw + 1.6, wallH * 0.78, frontZ + dir * (wall / 2 + 0.08), Math.PI / 2, 0, 0);
    } else {
      // 강아지 집 — 박공(삼각) 지붕 : 양쪽 경사 판 + 삼각 박공벽
      const over = 0.7, rise = Hh - wallH, span = hw + over;
      const slope = Math.hypot(span, rise), ang = Math.atan2(rise, span);
      const roofM = new THREE.MeshStandardMaterial({ color: 0x8b3a2a, roughness: 0.75 });
      for (const sx of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.36, D2 + over * 2), roofM);
        panel.position.set(x + sx * span / 2, wallH + rise / 2, z); panel.rotation.z = -sx * ang; panel.castShadow = true; inner.add(panel);
      }
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, D2 + over * 2 + 0.3), trimM); ridge.position.set(x, Hh + 0.02, z); inner.add(ridge);
      const tri = new THREE.Shape(); tri.moveTo(-hw, 0); tri.lineTo(hw, 0); tri.lineTo(0, rise); tri.closePath();
      const gableGeo = new THREE.ShapeGeometry(tri);
      for (const sz of [frontZ - dir * 0.02, backZ]) {
        const gm = new THREE.Mesh(gableGeo, new THREE.MeshStandardMaterial({ color: 0xd9b38a, roughness: 0.85, side: THREE.DoubleSide }));
        gm.position.set(x, wallH, sz); inner.add(gm);
      }
      // 지붕 위 장식 뼤 (뼈대 모양 표지판 대신 밝은 장식)
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff0d0, roughness: 0.5 })); knob.position.set(x, Hh + 0.5, z); inner.add(knob);
    }
    // 문 위 이름 간판 (고양이 집 / 강아지 집)
    const signW = Math.min(doorW * 1.05, W2 * 0.7), signH = signW * 0.36;
    const signTex = boardTexFor(signW, signH, { bg: cat ? '#ff7fb0' : '#c06a2e', bg2: cat ? '#ff9ac4' : '#d07a3a', border: '#fff3dc', fg: '#fffaf0', title: cat ? '🐱 고양이 집' : '🐶 강아지 집', sub: cat ? '패드를 밟으면 거대 고양이 소환' : '패드를 밟으면 거대 개 소환', subFg: '#fff3dc', style: 'wood' }, 300);
    const sign = makeBoardMesh(signTex, signW, signH, { frameColor: cat ? 0xb0507a : 0x6a4020, edge: 0.09 });
    sign.position.set(x, Math.min(Hh - signH * 0.5 - 0.1, doorH + signH * 0.72), frontZ + dir * (wall / 2 + 0.16));
    sign.rotation.y = dir > 0 ? 0 : Math.PI;
    inner.add(sign);
    // 안쪽 침대(쿠션) + 밥그릇 + 빛나는 소환 패드
    const cushM = new THREE.MeshStandardMaterial({ color: cat ? 0xffb6d0 : 0x7fb0e0, roughness: 0.95 });
    const cushZ = z - dir * hd * 0.42;
    add(new THREE.CylinderGeometry(Math.min(hw * 0.55, 2.2), Math.min(hw * 0.55, 2.2) * 0.92, 0.36, 24), cushM, x + (cat ? hw * 0.28 : -hw * 0.28), 0.28, cushZ);
    add(new THREE.CylinderGeometry(0.62, 0.5, 0.3, 18), trimM, x - (cat ? hw * 0.36 : hw * 0.36), 0.24, z - dir * hd * 0.78);
    const padM = new THREE.MeshBasicMaterial({ color: cat ? 0xff8fc0 : 0xffc44d, transparent: true, opacity: 0.5, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
    const padDisc = new THREE.Mesh(new THREE.CircleGeometry(padR, 40), padM);
    padDisc.rotation.x = -Math.PI / 2; padDisc.position.set(padX, 0.2, padZ); inner.add(padDisc);
    const ringM = new THREE.MeshBasicMaterial({ color: cat ? 0xff4f9e : 0xff9d1e, transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
    const padRing = new THREE.Mesh(new THREE.RingGeometry(padR * 0.8, padR, 48), ringM);
    padRing.rotation.x = -Math.PI / 2; padRing.position.set(padX, 0.23, padZ); inner.add(padRing);
    const beamM = new THREE.MeshBasicMaterial({ color: cat ? 0xffb6d6 : 0xffd88a, transparent: true, opacity: 0.14, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(padR * 0.5, padR * 0.85, wallH * 0.55, 20, 1, true), beamM);
    beam.position.set(padX, wallH * 0.28 + 0.2, padZ); inner.add(beam);
    // 패드 위에 떠오르는 발바닥 모양 아이콘 링(작은 원 4개 = 발가락 + 큰 원 = 발바닥)
    const toeMat = new THREE.MeshBasicMaterial({ color: cat ? 0xffffff : 0xfff3d0, transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
    for (const [tx, tz, tr] of [[0, -padR * 0.34, padR * 0.22], [-padR * 0.3, -padR * 0.08, padR * 0.16], [padR * 0.3, -padR * 0.08, padR * 0.16], [0, padR * 0.06, padR * 0.32]]) {
      const toe = new THREE.Mesh(new THREE.CircleGeometry(tr, 18), toeMat); toe.rotation.x = -Math.PI / 2; toe.position.set(padX + tx, 0.245, padZ + tz); inner.add(toe);
    }
    padFx.push({ disc: padDisc, ring: padRing, beam });
  }

  // 파괴 가능한 장난감 블록 탑
  const breakables = buildPoolBreakables(group, layout);

  // 먼지 입자 (햇살 속 부유하는 미세 먼지 — 가벼운 스프라이트 18개)
  const dust = [];
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < 18; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.06 + rng() * 0.05, 6, 5), dustMat);
    d.position.set(hx - 3 - rng() * 16, 3 + rng() * 14, -18 + rng() * 34);
    d.userData = { ph: rng() * 6.28, sx: 0.2 + rng() * 0.3, sy: 0.15 + rng() * 0.25, sp: 0.3 + rng() * 0.5 };
    inner.add(d); dust.push(d);
  }

  return {
    ambient: 0.86, hemiSky: 0xfff3df, hemiGround: 0x8a5a34, sunColor: 0xffe7c2, sunIntensity: 2.3, sunPos: [18, 26, 14],
    fill: [0xffc98a, 46, [6.5 * HS, 17 * HS, -17.5 * HS]],
    bg: 0xf3e2c6, fog: [0xf6e2c2, 58 * HS, 120 * HS], shadowSize: 20 * HS, envIntensity: 0.42, rimColor: 0xffd9b0, rimIntensity: 0.32,
    breakables,
    retexture() { try { floorTex.needsUpdate = true; wallTex.needsUpdate = true; } catch { /* ignore */ } },
    setBreakable(id, broken) {
      const v = breakables.get(id); if (!v) return;
      v.broken = !!broken; v.solid.visible = !broken; v.rubble.visible = !!broken;
    },
    update(dt, t) {
      if (house._clockHands) {
        house._clockHands.minHand.rotation.z = -t * 0.12;
        house._clockHands.hourHand.rotation.z = -t * 0.01 - 1.2;
      }
      if (house._lampLight) house._lampLight.intensity = 68 + Math.sin(t * 3.1) * 4 + Math.sin(t * 7.7) * 2;
      // v11: 고양이 집·강아지 집 소환 패드 발광 펄스
      for (const pf of padFx) {
        const k = 0.5 + 0.5 * Math.sin(t * 3.2);
        if (pf.ring) { pf.ring.scale.setScalar(0.9 + 0.14 * k); pf.ring.material.opacity = 0.62 + 0.36 * k; }
        if (pf.disc) pf.disc.material.opacity = 0.32 + 0.26 * k;
        if (pf.beam) pf.beam.material.opacity = 0.09 + 0.1 * k;
      }
      for (const d of dust) {
        const u = d.userData;
        d.position.x += Math.sin(t * u.sp + u.ph) * u.sx * dt;
        d.position.y += Math.cos(t * u.sp * 0.8 + u.ph) * u.sy * dt;
        d.position.z += Math.sin(t * u.sp * 0.6 + u.ph * 1.7) * u.sx * dt;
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

// ── 🏙️ v9.1: 독립 도시 맵 스테이지 ─────────────────────────────
function buildCity(group, st, layout) {
  const hx = st.halfX, hz = st.halfZ;
  const rng = mulberry32Local(20261227);
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const o = new THREE.Object3D(); const col = new THREE.Color();
  const roadH = layout.city?.roadHalf ?? 6.5, side = layout.city?.sidewalk ?? 2.4;
  // 바닥 텍스처 (300m → 1536px, 약 5.1 px/m — 타일형 bump/rough 로 근접 질감 보강)
  const S = 1536, PPM = S / 300;
  const W2 = (x) => (x + 150) * PPM;
  const gt = texRect(S, S, (g) => {
    g.fillStyle = '#8f8d86'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,20,0.08)'; g.fillRect(rng() * S, rng() * S, 2 + rng() * 4, 2 + rng() * 4); }
    const R = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(W2(x0), W2(z0), (x1 - x0) * PPM, (z1 - z0) * PPM); };
    // 블록 포장 (건물 주변) — 4사분면
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x0 = sx < 0 ? -150 : roadH + side, x1 = sx < 0 ? -(roadH + side) : 150;
      const z0 = sz < 0 ? -150 : roadH + side, z1 = sz < 0 ? -(roadH + side) : 150;
      R(x0, z0, x1, z1, '#b3afa5');
    }
    // 대로 (동서·남북) 아스팔트 + 인도
    R(-150, -roadH, 150, roadH, '#3b3f44'); R(-roadH, -150, roadH, 150, '#3b3f44');
    R(-150, -roadH - side, 150, -roadH, '#c9c5bb'); R(-150, roadH, 150, roadH + side, '#c9c5bb');
    R(-roadH - side, -150, -roadH, 150, '#c9c5bb'); R(roadH, -150, roadH + side, 150, '#c9c5bb');
    // 차선
    g.strokeStyle = '#e8c64a'; g.lineWidth = 0.22 * PPM;
    g.beginPath(); g.moveTo(W2(-150), W2(0)); g.lineTo(W2(-roadH - side), W2(0)); g.moveTo(W2(roadH + side), W2(0)); g.lineTo(W2(150), W2(0)); g.stroke();
    g.beginPath(); g.moveTo(W2(0), W2(-150)); g.lineTo(W2(0), W2(-roadH - side)); g.moveTo(W2(0), W2(roadH + side)); g.lineTo(W2(0), W2(150)); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 0.16 * PPM; g.setLineDash([2.2 * PPM, 2.2 * PPM]);
    for (const zz of [-3.2, 3.2]) { g.beginPath(); g.moveTo(W2(-150), W2(zz)); g.lineTo(W2(-roadH - side), W2(zz)); g.moveTo(W2(roadH + side), W2(zz)); g.lineTo(W2(150), W2(zz)); g.stroke(); }
    for (const xx of [-3.2, 3.2]) { g.beginPath(); g.moveTo(W2(xx), W2(-150)); g.lineTo(W2(xx), W2(-roadH - side)); g.moveTo(W2(xx), W2(roadH + side)); g.lineTo(W2(xx), W2(150)); g.stroke(); }
    g.setLineDash([]);
    // 횡단보도 (교차로 4곳 + 대로 중간 4곳)
    const zebraZ = (x0, x1, z0, z1) => { g.fillStyle = 'rgba(245,245,240,0.92)'; for (let z = z0 + 0.3; z < z1 - 0.3; z += 1.0) g.fillRect(W2(x0), W2(z), (x1 - x0) * PPM, 0.5 * PPM); };
    const zebraX = (x0, x1, z0, z1) => { g.fillStyle = 'rgba(245,245,240,0.92)'; for (let x = x0 + 0.3; x < x1 - 0.3; x += 1.0) g.fillRect(W2(x), W2(z0), 0.5 * PPM, (z1 - z0) * PPM); };
    for (const sgn of [-1, 1]) {
      zebraZ(sgn * (roadH + side + 0.4), sgn * (roadH + side + 3.4), -roadH + 0.6, roadH - 0.6);
      zebraX(-roadH + 0.6, roadH - 0.6, sgn * (roadH + side + 0.4), sgn * (roadH + side + 3.4));
      zebraX(sgn * 60 - 1.5, sgn * 60 + 1.5, -roadH + 0.5, roadH - 0.5);
      zebraZ(-roadH + 0.5, roadH - 0.5, sgn * 60 - 1.5, sgn * 60 + 1.5);
    }
    // 중앙 광장 느낌의 포장 원
    g.fillStyle = 'rgba(230,220,200,0.5)'; g.beginPath(); g.arc(W2(0), W2(0), 10 * PPM, 0, 6.283); g.fill();
  });
  gt.anisotropy = 16;
  const bumpT = tex(256, (g, s2) => { g.fillStyle = '#808080'; g.fillRect(0, 0, s2, s2); for (let i = 0; i < 2200; i++) { g.fillStyle = rng() < 0.5 ? 'rgba(220,220,220,0.25)' : 'rgba(40,40,40,0.25)'; g.fillRect(rng() * s2, rng() * s2, 2 + rng() * 5, 2 + rng() * 3); } }, [300 * 0.5, 300 * 0.5]);
  bumpT.wrapS = bumpT.wrapT = THREE.RepeatWrapping;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ map: gt, bumpMap: bumpT, bumpScale: 0.4, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.22 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.userData.ref = 'ground'; group.add(ground);
  // 건물 (InstancedMesh — 80채, 창문 텍스처 3등급)
  const bInst = []; // v12: 건물별 인스턴스 레코드 — 히어로 '진심 펀치'로 무너뜨렸다 되돌리기 위해
  {
    const tierMat = [0, 1, 2].map((k) => {
      const rows = 6 + k * 2, colsN = 5;
      const t = tex(256, (g, s2) => {
        g.fillStyle = '#d8d4cc'; g.fillRect(0, 0, s2, s2);
        const cw = s2 / colsN, ch = s2 / (rows + 1);
        for (let r = 0; r < rows; r++) for (let c = 0; c < colsN; c++) {
          g.fillStyle = rng() < 0.15 ? '#fff4c8' : (rng() < 0.5 ? '#4a5a6e' : '#5d6f86');
          g.fillRect(c * cw + cw * 0.18, ch * 0.6 + r * ch + ch * 0.15, cw * 0.64, ch * 0.66);
          g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(c * cw + cw * 0.22, ch * 0.6 + r * ch + ch * 0.75); g.lineTo(c * cw + cw * 0.5, ch * 0.6 + r * ch + ch * 0.2); g.lineTo(c * cw + cw * 0.64, ch * 0.6 + r * ch + ch * 0.2); g.closePath(); g.fill();
        }
        g.fillStyle = '#9c988e'; g.fillRect(0, 0, s2, 20);
      });
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const nrm = tex(256, (g, s2) => { g.fillStyle = '#8080ff'; g.fillRect(0, 0, s2, s2); });
      return new THREE.MeshStandardMaterial({ map: t, normalMap: nrm, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.72, metalness: 0.05, envMapIntensity: 0.55 });
    });
    const tiers = [0, 1, 2].map((k) => (layout.cityBuildings || []).filter((b) => b.tier === k));
    tiers.forEach((list) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), tierMat[0].clone(), list.length);
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im);
      list.forEach((b, i) => { o.position.set(b.x, b.h / 2, b.z); o.rotation.set(0, 0, 0); o.scale.set(b.hw * 2, b.h, b.hd * 2); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, col.set(b.color)); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      // 옥상 난간
      const roof = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.4, 1), new THREE.MeshStandardMaterial({ color: 0x74787e, roughness: 0.65, metalness: 0.2 }), list.length);
      roof.frustumCulled = false; roof.castShadow = true; group.add(roof);
      list.forEach((b, i) => {
        o.position.set(b.x, b.h + 0.2, b.z); o.scale.set(b.hw * 2 + 0.4, 1, b.hd * 2 + 0.4); o.updateMatrix(); roof.setMatrixAt(i, o.matrix);
        bInst[b.seed] = { im, ii: i, roof, ri: i, b, rubble: null }; // v12: 건물 파괴/복구용 레코드
      });
      roof.instanceMatrix.needsUpdate = true;
    });
  }
  // 가로등·신호등 (InstancedMesh)
  {
    const cl = layout.cityLamps || [];
    if (cl.length) {
      const pg = new THREE.CylinderGeometry(0.07, 0.12, 4.2, 6); pg.translate(0, 2.1, 0);
      const poleI = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x3c444e, roughness: 0.5, metalness: 0.5 }), cl.length);
      const globeI = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe2a0, emissiveIntensity: 0.9, roughness: 0.4 }), cl.length);
      poleI.castShadow = true; poleI.frustumCulled = false; globeI.frustumCulled = false; group.add(poleI, globeI);
      cl.forEach((l, i) => { o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.position.set(l.x, 0, l.z); o.updateMatrix(); poleI.setMatrixAt(i, o.matrix); o.position.set(l.x, 4.45, l.z); o.updateMatrix(); globeI.setMatrixAt(i, o.matrix); });
      poleI.instanceMatrix.needsUpdate = true; globeI.instanceMatrix.needsUpdate = true;
    }
    const sg = layout.signals || [];
    if (sg.length) {
      const poleI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.11, 4.4, 6), new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.5, metalness: 0.5 }), sg.length);
      const boxI = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 1.1, 0.34), new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.6, metalness: 0.3 }), sg.length);
      const mkL = (c) => new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), sg.length);
      const rI = mkL(0xff3b30), yI = mkL(0xffcc00), gI = mkL(0x30d158);
      for (const im of [poleI, boxI, rI, yI, gI]) { im.frustumCulled = false; group.add(im); }
      poleI.castShadow = true; boxI.castShadow = true;
      sg.forEach((l, i) => { o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.position.set(l.x, 2.2, l.z); o.updateMatrix(); poleI.setMatrixAt(i, o.matrix); o.position.set(l.x, 3.9, l.z); o.updateMatrix(); boxI.setMatrixAt(i, o.matrix); o.position.set(l.x, 4.22, l.z + 0.2); o.updateMatrix(); rI.setMatrixAt(i, o.matrix); o.position.set(l.x, 3.9, l.z + 0.2); o.updateMatrix(); yI.setMatrixAt(i, o.matrix); o.position.set(l.x, 3.58, l.z + 0.2); o.updateMatrix(); gI.setMatrixAt(i, o.matrix); });
      for (const im of [poleI, boxI, rI, yI, gI]) im.instanceMatrix.needsUpdate = true;
    }
  }
  // 가로수 (InstancedMesh — 줄기 + 수관)
  {
    const tr = layout.trees || [];
    if (tr.length) {
      const trunkI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 2.2, 7), new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }), tr.length);
      const crownI = new THREE.InstancedMesh(new THREE.SphereGeometry(1.25, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3f8a43, roughness: 0.9 }), tr.length);
      trunkI.castShadow = true; crownI.castShadow = true; trunkI.frustumCulled = false; crownI.frustumCulled = false; group.add(trunkI, crownI);
      tr.forEach((t, i) => { o.rotation.set(0, t.seed * 6, 0); o.scale.set(t.scale, t.scale, t.scale); o.position.set(t.x, 1.1 * t.scale, t.z); o.updateMatrix(); trunkI.setMatrixAt(i, o.matrix); o.scale.set(t.scale, t.scale * 1.15, t.scale); o.position.set(t.x, 2.9 * t.scale, t.z); o.updateMatrix(); crownI.setMatrixAt(i, o.matrix); });
      trunkI.instanceMatrix.needsUpdate = true; crownI.instanceMatrix.needsUpdate = true;
    }
  }
  // 하늘 구름 (간단한 스프라이트 몇 장)
  const cloudTex = tex(128, (g, s2) => { g.clearRect(0, 0, s2, s2); const gr = g.createRadialGradient(s2 / 2, s2 / 2, 4, s2 / 2, s2 / 2, s2 / 2); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s2, s2); });
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.9, depthWrite: false, fog: false, toneMapped: false }));
    sp.position.set((rng() - 0.5) * 360, 70 + rng() * 40, (rng() - 0.5) * 360); sp.scale.set(46 + rng() * 30, 20 + rng() * 12, 1); group.add(sp);
  }
  // v10: 도시 도로 표지판 — 가로 이름 명판('RAGDOL 대로') + 횡단보도 표지판 (중앙 교차로 모서리)
  {
    const galv = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.32, metalness: 0.9, envMapIntensity: 1.35 });
    const galvDark = new THREE.MeshStandardMaterial({ color: 0x6b747e, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.2 });
    const concB = new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.85, envMapIntensity: 0.5 });
    for (const [px, pz, ry] of [[9.4, 9.4, 0], [-9.4, -9.4, Math.PI]]) {
      const sg = new THREE.Group(); sg.position.set(px, 0, pz); sg.rotation.y = ry; group.add(sg);
      sg.add(makePost({ h: 3.4, r: 0.06, mat: galvDark, baseMat: concB, square: true }));
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.3), galvDark); arm.position.set(0, 3.2, 0.55); sg.add(arm);
      const t = boardTexFor(1.25, 0.34, { bg: '#1f4d8c', bg2: '#2a5ea6', border: '#e8eef8', fg: '#ffffff', title: 'RAGDOL 대로', titleSize: 92, style: 'metal' }, 300);
      const b = makeBoardDouble(t, 1.25, 0.34, { frameColor: 0x7c848d, frameRough: 0.36, frameMetal: 0.85, edge: 0.03 }); b.position.set(0, 3.0, 0.55); b.rotation.y = Math.PI / 2; sg.add(b);
    }
    for (const [px, pz] of [[9.2, -9.2], [-9.2, 9.2]]) {
      const sg = new THREE.Group(); sg.position.set(px, 0, pz); group.add(sg);
      sg.add(makePost({ h: 2.85, r: 0.045, mat: galv, baseMat: concB, square: true }));
      const t = boardTexFor(0.82, 0.82, { bg: '#1b4f9c', bg2: '#2a63b8', border: '#f2f5fa', fg: '#ffffff', title: '🚶', sub: '횡단보도', subFg: '#eaf1fb', style: 'metal' }, 380);
      const b = makeBoardDouble(t, 0.82, 0.82, { frameColor: 0x8d959e, frameRough: 0.34, frameMetal: 0.85, edge: 0.04 }); b.position.set(0, 2.5, 0.06); sg.add(b);
    }
  }
  const breakables = buildPoolBreakables(group, layout);
  // v12: 도시 건물 파괴/복구 — 인스턴스를 숨기고 잔해 더미를 세운다 (맵 리셋·전환 시 원상 복구)
  const _bTmp = new THREE.Object3D();
  const _bCol = new THREE.Color();
  const buildRubble = (rec) => {
    const b = rec.b; const g = new THREE.Group(); g.position.set(b.x, 0, b.z); g.visible = false; group.add(g);
    const rnd = mulberry32Local(9001 + b.seed * 977);
    const matBody = new THREE.MeshStandardMaterial({ color: new THREE.Color(b.color), roughness: 0.92, metalness: 0.02, envMapIntensity: 0.4 });
    const matDust = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.3 });
    const nBase = 16;
    for (let k = 0; k < nBase; k++) {
      const sx = 1.2 + rnd() * Math.min(b.hw * 0.85, 4.2), sy = 0.5 + rnd() * 2.0, sz = 1.2 + rnd() * Math.min(b.hd * 0.85, 4.2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), k % 3 === 0 ? matDust : matBody);
      const px = (rnd() * 2 - 1) * (b.hw * 0.8), pz = (rnd() * 2 - 1) * (b.hd * 0.8);
      const centerK = Math.max(0, 1 - Math.hypot(px / b.hw, pz / b.hd));
      m.position.set(px, 0.25 + sy * 0.5 + centerK * 1.7 + rnd() * 0.4, pz);
      m.rotation.set((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5);
      m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    // 꼭대기 잔해 슬래브
    const slab = new THREE.Mesh(new THREE.BoxGeometry(b.hw * 1.15, 0.55, b.hd * 1.05), matDust); slab.position.set((rnd() - 0.5) * 1.6, 0.65, (rnd() - 0.5) * 1.6); slab.rotation.set(0.12, rnd() * 3, -0.1); slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
    rec.rubble = g;
    return g;
  };
  const setBuildingDestroyed = (idx, destroyed) => {
    const rec = bInst[idx]; if (!rec) return false;
    const b = rec.b; const hide = !!destroyed;
    _bTmp.rotation.set(0, 0, 0);
    if (!hide) {
      _bTmp.position.set(b.x, b.h / 2, b.z); _bTmp.scale.set(b.hw * 2, b.h, b.hd * 2); _bTmp.updateMatrix(); rec.im.setMatrixAt(rec.ii, _bTmp.matrix); rec.im.instanceMatrix.needsUpdate = true;
      _bTmp.position.set(b.x, b.h + 0.2, b.z); _bTmp.scale.set(b.hw * 2 + 0.4, 1, b.hd * 2 + 0.4); _bTmp.updateMatrix(); rec.roof.setMatrixAt(rec.ri, _bTmp.matrix); rec.roof.instanceMatrix.needsUpdate = true;
      if (rec.rubble) rec.rubble.visible = false;
    } else {
      _bTmp.position.set(b.x, -600, b.z); _bTmp.scale.set(0.0001, 0.0001, 0.0001); _bTmp.updateMatrix(); rec.im.setMatrixAt(rec.ii, _bTmp.matrix); rec.im.instanceMatrix.needsUpdate = true;
      rec.roof.setMatrixAt(rec.ri, _bTmp.matrix); rec.roof.instanceMatrix.needsUpdate = true;
      const rb = rec.rubble || buildRubble(rec); rb.visible = true;
    }
    return true;
  };
  return {
    ambient: 0.62, hemiSky: 0xcfe4ff, hemiGround: 0x8c857a, sunColor: 0xfff0d2, sunIntensity: 2.5, sunPos: [60, 90, 45],
    fill: [0xffe2b0, 18, [0, 24, 0]],
    bg: 0x9fc6ea, fog: [0xc9dcf0, 130, 290], shadowSize: 18, envIntensity: 0.75, rimColor: 0xbfd6f0, rimIntensity: 0.3,
    breakables,
    setBreakable(id, broken) { const v = breakables.get(id); if (!v) return; v.broken = !!broken; v.solid.visible = !broken; v.rubble.visible = !!broken; },
    setBuildingDestroyed, buildingInst: bInst,
    update(dt, t) { void dt; void t; },
  };
}

// ══════════════════════════════════════════════════════════════
// 💛 v13: 언더테일 — 심판의 복도(Last Corridor)
//   따뜻한 황금빛/주황 노을 스테인드글라스 창문 · 긴 체커보드 대리석 바닥 · 양쪽 금빛 기둥 · 은은한 황금 먼지 · 석양 조명
// ══════════════════════════════════════════════════════════════
function buildUndertale(group, st, layout) {
  const { halfX: hx, halfZ: hz, height: H } = st; // 55 × 40 × 30
  const W = hx * 2, D = hz * 2;
  const rng = mulberry32Local(20261226);

  // ── 체커보드 대리석 바닥 (2m 타일 · 4m 반복) ──
  const floorTex = tex(512, (g, s) => {
    const half = s / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const light = (i + j) % 2 === 0;
      const x0 = i * half, y0 = j * half;
      const gr = g.createLinearGradient(x0, y0, x0 + half, y0 + half);
      if (light) { gr.addColorStop(0, '#f4dca6'); gr.addColorStop(0.5, '#e4bf74'); gr.addColorStop(1, '#f8e4b4'); }
      else { gr.addColorStop(0, '#5c351c'); gr.addColorStop(0.5, '#704526'); gr.addColorStop(1, '#4a2914'); }
      g.fillStyle = gr; g.fillRect(x0, y0, half, half);
      g.save(); g.beginPath(); g.rect(x0, y0, half, half); g.clip();
      for (let k = 0; k < 6; k++) {
        g.strokeStyle = light ? `rgba(255,249,226,${0.14 + rng() * 0.14})` : `rgba(255,200,130,${0.08 + rng() * 0.08})`;
        g.lineWidth = 1 + rng() * 2.4; g.beginPath();
        let vx = x0 + rng() * half, vy = y0; g.moveTo(vx, vy);
        for (let q = 0; q < 4; q++) { vx += (rng() - 0.5) * half * 0.55; vy += half / 4; g.lineTo(vx, vy); }
        g.stroke();
      }
      g.restore();
    }
    g.strokeStyle = 'rgba(28,14,6,0.85)'; g.lineWidth = 4;
    for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * half, 0); g.lineTo(i * half, s); g.stroke(); g.beginPath(); g.moveTo(0, i * half); g.lineTo(s, i * half); g.stroke(); }
  }, [W / 4, D / 4]);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.26, metalness: 0.22, envMapIntensity: 1.3 });
  const wallTex = tex(512, (g, s) => {
    g.fillStyle = '#3a1f10'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) {
      const off = (r % 2) * (s / 8), w = s / 4, h = s / 8;
      const sh = 26 + ((r * 7 + c * 13) % 14);
      g.fillStyle = `rgb(${74 + sh},${40 + sh * 0.55},${18 + sh * 0.3})`;
      g.fillRect(c * w + off + 2, r * h + 2, w - 4, h - 4);
    }
    g.fillStyle = 'rgba(214,158,64,0.5)'; g.fillRect(0, 0, s, 10); g.fillRect(0, s - 12, s, 12);
  }, [5, 2]);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.78, metalness: 0.06 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x26130a, roughness: 0.92 });
  buildShell(group, st, floorMat, wallMat, ceilMat);

  // ── 금빛 장식 재질 ──
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.82, roughness: 0.28, emissive: 0x5a3600, emissiveIntensity: 0.6, envMapIntensity: 1.45 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0x7a5320, metalness: 0.6, roughness: 0.5 });

  // ── 양쪽 금빛 기둥 2열 (인스턴싱: 16개) ──
  const pillars = layout.pillars || [];
  const pCount = pillars.length;
  const dummy = new THREE.Object3D();
  const makeInst = (geo, mat, y, extraN = 0, extraY = 0) => {
    const m = new THREE.InstancedMesh(geo, mat, pCount * (extraN ? 2 : 1));
    m.castShadow = true; m.receiveShadow = true;
    let k = 0;
    for (const p of pillars) {
      dummy.position.set(p.x, y, p.z); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); m.setMatrixAt(k++, dummy.matrix);
      if (extraN) { dummy.position.set(p.x, extraY, p.z); dummy.updateMatrix(); m.setMatrixAt(k++, dummy.matrix); }
    }
    m.instanceMatrix.needsUpdate = true; group.add(m); return m;
  };
  if (pCount) {
    makeInst(new THREE.CylinderGeometry(1.28, 1.42, 20, 18, 1), goldMat, 12.2);
    makeInst(new THREE.CylinderGeometry(1.78, 2.05, 2.2, 18), goldDark, 1.1);
    makeInst(new THREE.BoxGeometry(3.7, 1.2, 3.7), goldMat, 22.8);
    makeInst(new THREE.CylinderGeometry(1.58, 1.58, 0.34, 18), goldMat, 2.5, 1, 21.9);
  }

  // ── 스테인드글라스 창문 텍스처 (황금빛 태양 모티프) ──
  const glassTex = (seed) => {
    const r2 = mulberry32Local(seed);
    return texRect(256, 768, (g, w, h) => {
      g.fillStyle = '#1a0c05'; g.fillRect(0, 0, w, h);
      const cols = ['#ffd27a', '#ffb347', '#ff8a3c', '#e0642f', '#ffe6a8', '#f29e4c', '#7ec8e3', '#5a8fe0', '#d94f5c', '#f7e7b0'];
      const colsN = 4, rowsN = 12, cw = w / colsN, ch = h / rowsN;
      for (let r = 0; r < rowsN; r++) for (let c = 0; c < colsN; c++) {
        const u = (c + 0.5) / colsN - 0.5, v = (r + 0.5) / rowsN - 0.5;
        const d = Math.hypot(u * 1.15, v * 1.45);
        let col;
        if (d < 0.2) col = (c + r) % 2 === 0 ? cols[4] : cols[0];
        else if (d < 0.46) col = cols[1 + ((c * 3 + r + Math.floor(r2() * 2)) % 4)];
        else col = cols[6 + ((c + r * 2 + Math.floor(r2() * 2)) % 4)];
        g.fillStyle = col; g.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
        g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(c * cw + 4, r * ch + 4, cw - 8, 4);
      }
      const cx = w / 2, cy = h * 0.46;
      const rg = g.createRadialGradient(cx, cy, 4, cx, cy, h * 0.34);
      rg.addColorStop(0, 'rgba(255,248,214,0.95)'); rg.addColorStop(0.3, 'rgba(255,206,110,0.5)'); rg.addColorStop(1, 'rgba(255,160,60,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(22,10,4,0.92)'; g.lineWidth = 4;
      for (let i = 0; i <= colsN; i++) { g.beginPath(); g.moveTo(i * cw, 0); g.lineTo(i * cw, h); g.stroke(); }
      for (let i = 0; i <= rowsN; i++) { g.beginPath(); g.moveTo(0, i * ch); g.lineTo(w, i * ch); g.stroke(); }
      g.lineWidth = 10; g.strokeStyle = '#2a1408'; g.strokeRect(5, 5, w - 10, h - 10);
      g.lineWidth = 4; g.strokeStyle = 'rgba(232,178,84,0.8)'; g.strokeRect(13, 13, w - 26, h - 26);
    });
  };
  const glassMats = [glassTex(101), glassTex(202), glassTex(303)].map((t) => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const addWindow = (x, y, z, w, h, ry, matIdx, frameMat = goldDark) => {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMats[matIdx % glassMats.length]);
    win.position.set(x, y, z); win.rotation.y = ry; group.add(win);
    // 액자 프레임 (좌우 기둥 + 상하 띠)
    const fw = 0.55, sg = Math.sign(Math.sin(ry)) || 1;
    const alongX = Math.abs(Math.sin(ry)) < 0.5; // 벽이 XY 평면(북/남)이면 true
    const fBox = (bw, bh, bd, ox, oy, oz) => { const f = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), frameMat); f.position.set(ox, oy, oz); f.castShadow = true; group.add(f); };
    if (alongX) {
      for (const s of [-1, 1]) fBox(fw, h + fw * 2, 0.9, x + s * (w / 2 + fw / 2), y, z + sg * 0.12);
      for (const s of [-1, 1]) fBox(w + fw * 2, fw, 0.9, x, y + s * (h / 2 + fw / 2), z + sg * 0.12);
    } else {
      for (const s of [-1, 1]) fBox(0.9, h + fw * 2, fw, x - sg * 0.12 * 0, y, z + s * (w / 2 + fw / 2));
      for (const s of [-1, 1]) fBox(0.9, fw, w + fw * 2, x, y + s * (h / 2 + fw / 2), z);
    }
    return win;
  };
  // 북쪽 벽(제단 방향 z=-hz): 거대한 스테인드글라스 창 3개
  let windowCount = 0;
  for (const [i, wx] of [-24, 0, 24].entries()) { addWindow(wx, 13.6, -hz + 0.06, 10, 22, 0, i); windowCount++; }
  // 좌우 벽: 창 4개씩
  for (let i = 0; i < 4; i++) {
    const wz = -24 + i * 16;
    addWindow(-hx + 0.06, 13.0, wz, 7, 17, Math.PI / 2, i); windowCount++;
    addWindow(hx - 0.06, 13.0, wz, 7, 17, -Math.PI / 2, i + 1); windowCount++;
  }
  // 남쪽 벽(입구 z=+hz): 큰 금빛 문 + 둥근 장미창
  {
    const door = new THREE.Mesh(new THREE.PlaneGeometry(12, 15), new THREE.MeshStandardMaterial({ color: 0x35200f, roughness: 0.6, metalness: 0.35 }));
    door.position.set(0, 7.5, hz - 0.07); door.rotation.y = Math.PI; group.add(door);
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.7, 15.6, 0.5), goldMat); f.position.set(s * 6.35, 7.8, hz - 0.16); group.add(f); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.7, 0.5), goldMat); top.position.set(0, 15.5, hz - 0.16); group.add(top);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 14.6, 0.3), goldMat); seam.position.set(0, 7.5, hz - 0.16); group.add(seam);
    const rose = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32), glassMats[0]); rose.position.set(0, 21.5, hz - 0.07); rose.rotation.y = Math.PI; group.add(rose); windowCount++;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.45, 0.36, 10, 36), goldMat); ring.position.set(0, 21.5, hz - 0.1); group.add(ring);
  }

  // ── 황금빛 광선 기둥(갓 레이) 3줄기 ──
  const rayMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const rays = [];
  for (const rx of [-22, 0, 22]) {
    const from = new THREE.Vector3(rx, 20, -hz + 1), to = new THREE.Vector3(rx * 0.45, 0, -hz + 27);
    const dir = to.clone().sub(from); const len = dir.length();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, len), rayMat.clone());
    m.position.copy(from).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    m.renderOrder = 3; group.add(m); rays.push(m);
  }

  // ── 천장 들보 ──
  for (let z = -30; z <= 30; z += 10) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W - 1, 0.9, 1.1), new THREE.MeshStandardMaterial({ color: 0x3a2212, roughness: 0.85 }));
    beam.position.set(0, H - 0.55, z); group.add(beam);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(W - 1, 0.14, 1.2), goldMat); trim.position.set(0, H - 1.05, z); group.add(trim);
  }
  // 바닥 금빛 테두리
  for (const [w, d, x, z] of [[W, 0.14, 0, -hz + 0.09], [W, 0.14, 0, hz - 0.09], [0.14, D, -hx + 0.09, 0], [0.14, D, hx - 0.09, 0]]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), goldMat); e.position.set(x, 0.04, z); group.add(e);
  }

  // ── 중앙 바닥의 빛나는 💛 (결의 심장) ──
  const heartTex = tex(256, (g, s) => {
    g.clearRect(0, 0, s, s); g.translate(s / 2, s / 2);
    g.beginPath(); g.moveTo(0, s * 0.3);
    g.bezierCurveTo(-s * 0.52, -s * 0.04, -s * 0.27, -s * 0.44, 0, -s * 0.15);
    g.bezierCurveTo(s * 0.27, -s * 0.44, s * 0.52, -s * 0.04, 0, s * 0.3);
    g.fillStyle = 'rgba(255,216,84,0.95)'; g.shadowColor = 'rgba(255,176,40,0.95)'; g.shadowBlur = 30; g.fill();
  });
  const heart = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 6.5), new THREE.MeshBasicMaterial({ map: heartTex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  heart.rotation.x = -Math.PI / 2; heart.position.set(0, 0.03, 2); heart.renderOrder = 2; group.add(heart);

  // ── 은은한 황금 먼지 입자 (Points) ──
  const DUST_N = 260;
  const dustPos = new Float32Array(DUST_N * 3);
  const dustSeed = new Array(DUST_N);
  for (let i = 0; i < DUST_N; i++) {
    dustPos[i * 3] = (rng() - 0.5) * (W - 8);
    dustPos[i * 3 + 1] = 0.5 + rng() * (H - 4);
    dustPos[i * 3 + 2] = (rng() - 0.5) * (D - 8);
    dustSeed[i] = { ph: rng() * 6.28, sp: 0.25 + rng() * 0.6, up: 0.12 + rng() * 0.3, amp: 0.4 + rng() * 0.9 };
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustSpark = tex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.35, 'rgba(255,208,120,0.7)'); gr.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const dustMat = new THREE.PointsMaterial({ map: dustSpark, color: 0xffe2a8, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const dustPts = new THREE.Points(dustGeo, dustMat); dustPts.frustumCulled = false; group.add(dustPts);

  return {
    ambient: 0.72, hemiSky: 0xffd9a0, hemiGround: 0x5a2e14, sunColor: 0xffb45e, sunIntensity: 2.4, sunPos: [8, 21, -22],
    fill: [0xff9a4a, 82, [0, 13, -32]],
    bg: 0x2a1206, fog: [0xffb060, 62, 190], shadowSize: 20, envIntensity: 0.55, rimColor: 0xffa657, rimIntensity: 0.55,
    meta: { kind: 'undertale', pillars: pCount, windows: windowCount, dust: DUST_N, rays: rays.length, floor: true },
    retexture() { try { floorTex.needsUpdate = true; wallTex.needsUpdate = true; } catch { /* ignore */ } },
    setBreakable() {},
    update(dt, t) {
      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < DUST_N; i++) {
        const u = dustSeed[i];
        arr[i * 3] += Math.sin(t * u.sp + u.ph) * u.amp * dt;
        arr[i * 3 + 1] += u.up * dt;
        arr[i * 3 + 2] += Math.cos(t * u.sp * 0.8 + u.ph * 1.6) * u.amp * dt;
        if (arr[i * 3 + 1] > H - 1.5) arr[i * 3 + 1] = 0.4;
      }
      dustGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < rays.length; i++) rays[i].material.opacity = 0.055 + 0.025 * Math.sin(t * 0.7 + i * 1.7);
      heart.rotation.z = Math.sin(t * 0.6) * 0.06;
      heart.material.opacity = 0.78 + 0.1 * Math.sin(t * 2.2);
    },
  };
}

// ══════════════════════════════════════════════════════════════
// ⚔️🏰 v16: 중세시대 마을 — 자갈길 광장 · 목조/석조/벽돌 중세 집 31채 · 성문 망루 8기 · 성벽 · 우물 · 시장 천막 · 마차 · 횃불 · 깃발
// ══════════════════════════════════════════════════════════════
function buildMedievalVillage(group, st, layout) {
  const HX = st.halfX, HZ = st.halfZ, H = st.height;
  const W = HX * 2, D = HZ * 2;
  const rng = mulberry32Local(20261228);
  const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const boxM = (mat, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, parent = group) => {
    const m = cast(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat));
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
  };
  const tiled = (t, rx, ry) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(rx, ry); c.needsUpdate = true; return c; };
  const planeM = (mat, w, h, x, y, z, ry = 0, rx = 0, parent = group) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.receiveShadow = true; parent.add(m); return m;
  };

  // ── PBR 절차 텍스처 ──
  const r2 = mulberry32Local(4242);
  const cobbleTex = tex(512, (g, s) => {
    g.fillStyle = '#4a4236'; g.fillRect(0, 0, s, s);
    const N = 9, cw = s / N;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = (c + (r % 2) * 0.5) * cw, y = r * cw;
      const rad = cw * 0.43 * (0.82 + r2() * 0.24), sh = 86 + (r2() * 62 | 0), warm = r2();
      g.fillStyle = `rgb(${sh + (warm > 0.55 ? 20 : 0)},${sh - 4 + (warm > 0.55 ? 10 : 0)},${sh - 20})`;
      g.beginPath(); g.ellipse(x, y, rad, rad * 0.82, r2() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,246,226,0.10)'; g.beginPath(); g.ellipse(x - rad * 0.22, y - rad * 0.25, rad * 0.48, rad * 0.3, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(26,22,16,0.55)'; g.lineWidth = 2.2; g.stroke();
    }
    for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(86,72,52,${0.08 + r2() * 0.1})`; g.beginPath(); g.ellipse(r2() * s, r2() * s, 20 + r2() * 50, 12 + r2() * 28, r2() * 3, 0, Math.PI * 2); g.fill(); }
  });
  const grassTex = tex(256, (g, s) => {
    g.fillStyle = '#6f8a44'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 260; k++) {
      const x = r2() * s, y = r2() * s, rr = 4 + r2() * 22;
      g.fillStyle = r2() < 0.42 ? `rgba(123,104,64,${0.1 + r2() * 0.2})` : `rgba(${60 + r2() * 50 | 0},${98 + r2() * 54 | 0},${40 + r2() * 30 | 0},${0.12 + r2() * 0.22})`;
      g.beginPath(); g.ellipse(x, y, rr, rr * (0.5 + r2() * 0.5), r2() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${40 + r2() * 30 | 0},${78 + r2() * 40 | 0},${30 + r2() * 22 | 0},0.5)`; g.fillRect(r2() * s, r2() * s, 1.4, 2 + r2() * 3); }
  });
  const plasterTex = tex(256, (g, s) => {
    g.fillStyle = '#e6d8bd'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 180; k++) { g.fillStyle = `rgba(${190 + r2() * 30 | 0},${170 + r2() * 30 | 0},${136 + r2() * 26 | 0},${0.12 + r2() * 0.2})`; g.beginPath(); g.ellipse(r2() * s, r2() * s, 8 + r2() * 34, 6 + r2() * 20, r2() * 3, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(120,100,76,0.28)'; g.lineWidth = 1.4;
    for (let k = 0; k < 6; k++) { let x = r2() * s, y = r2() * s; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 5; q++) { x += (r2() - 0.5) * 30; y += 8 + r2() * 16; g.lineTo(x, y); } g.stroke(); }
  });
  const stoneTex = tex(512, (g, s) => {
    g.fillStyle = '#4e4a42'; g.fillRect(0, 0, s, s);
    const rows = 7, rh = s / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 0.5, cols = 5, cw = s / cols;
      for (let c = -1; c < cols; c++) {
        const x = (c + off) * cw, sh = 132 + (r2() * 46 | 0), warm = r2();
        g.fillStyle = `rgb(${sh + (warm > 0.5 ? 14 : 0)},${sh - 2 + (warm > 0.5 ? 6 : 0)},${sh - 14})`;
        g.fillRect(x + 2.5, r * rh + 2.5, cw - 5, rh - 5);
        g.fillStyle = 'rgba(255,250,236,0.1)'; g.fillRect(x + 4, r * rh + 4, cw - 8, 3);
        g.fillStyle = 'rgba(30,26,20,0.18)'; g.fillRect(x + 4, r * rh + rh - 9, cw - 8, 5);
      }
    }
    for (let k = 0; k < 22; k++) { g.fillStyle = `rgba(60,72,44,${0.08 + r2() * 0.12})`; g.beginPath(); g.ellipse(r2() * s, r2() * s, 12 + r2() * 30, 8 + r2() * 18, r2() * 3, 0, Math.PI * 2); g.fill(); }
  });
  const brickTex = tex(256, (g, s) => {
    g.fillStyle = '#6e5a4a'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows, cols = 4, cw = s / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c < cols; c++) {
      const x = (c + (r % 2) * 0.5) * cw, sh = r2();
      g.fillStyle = `rgb(${132 + sh * 40 | 0},${70 + sh * 26 | 0},${52 + sh * 18 | 0})`;
      g.fillRect(x + 2, r * rh + 2, cw - 4, rh - 4);
      g.fillStyle = 'rgba(255,220,190,0.12)'; g.fillRect(x + 3, r * rh + 3, cw - 6, 2);
    }
  });
  const roofTex = tex(256, (g, s) => {
    g.fillStyle = '#5a2c1a'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows, cols = 8, cw = s / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const off = (r % 2) * cw * 0.5, x = c * cw + off, y = r * rh, sh = r2();
      g.fillStyle = `rgb(${150 + sh * 46 | 0},${74 + sh * 30 | 0},${42 + sh * 18 | 0})`;
      g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(x + cw - 1, y + 1); g.lineTo(x + cw - 1, y + rh * 0.72); g.quadraticCurveTo(x + cw / 2, y + rh * 1.04, x + 1, y + rh * 0.72); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,220,180,0.12)'; g.fillRect(x + 3, y + 3, cw - 6, 3);
      g.strokeStyle = 'rgba(40,18,10,0.45)'; g.lineWidth = 1.5; g.stroke();
    }
  });
  const slateTex = tex(256, (g, s) => {
    g.fillStyle = '#27303c'; g.fillRect(0, 0, s, s);
    const rows = 8, rh = s / rows, cols = 6, cw = s / cols;
    for (let r = 0; r < rows; r++) for (let c = -1; c <= cols; c++) {
      const x = c * cw + (r % 2) * cw * 0.5, y = r * rh, sh = r2();
      g.fillStyle = `rgb(${52 + sh * 22 | 0},${64 + sh * 24 | 0},${82 + sh * 26 | 0})`;
      g.fillRect(x + 1, y + 1, cw - 2, rh - 2);
      g.fillStyle = 'rgba(210,230,255,0.14)'; g.fillRect(x + 3, y + 3, cw - 6, 2.5);
    }
  });
  const woodTex = tex(128, (g, s) => {
    g.fillStyle = '#7a5230'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) {
      const x = i * (s / 6); g.fillStyle = `rgba(${60 + r2() * 30 | 0},${36 + r2() * 20 | 0},${16 + r2() * 12 | 0},0.5)`; g.fillRect(x, 0, 2, s);
      g.fillStyle = `rgba(210,170,120,${0.05 + r2() * 0.08})`; g.fillRect(x + 3, 0, s / 14, s);
    }
    for (let k = 0; k < 26; k++) { g.strokeStyle = 'rgba(60,36,18,0.28)'; g.lineWidth = 1; g.beginPath(); const x = r2() * s, y = r2() * s; g.moveTo(x, y); g.quadraticCurveTo(x + (r2() - 0.5) * 8, y + 12, x + (r2() - 0.5) * 6, y + 26); g.stroke(); }
  });
  // 창문 텍스처 (나무 틀 + 2×2 유리 + 따뜻한 불빛 반사)
  const winTex = tex(128, (g, s) => {
    g.fillStyle = '#3a2a1c'; g.fillRect(0, 0, s, s);
    const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#5d7fa6'); gr.addColorStop(0.45, '#2e4a68'); gr.addColorStop(1, '#1c2c40');
    g.fillStyle = gr; g.fillRect(10, 10, s - 20, s - 20);
    g.fillStyle = 'rgba(255,214,150,0.35)'; g.beginPath(); g.moveTo(12, s - 12); g.lineTo(s * 0.55, 12); g.lineTo(s * 0.78, 12); g.lineTo(12, s * 0.72); g.closePath(); g.fill();
    g.fillStyle = '#3a2a1c'; g.fillRect(s / 2 - 4, 0, 8, s); g.fillRect(0, s / 2 - 4, s, 8);
    g.strokeStyle = 'rgba(255,240,220,0.22)'; g.lineWidth = 3; g.strokeRect(4, 4, s - 8, s - 8);
  });
  const winMat = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.34, metalness: 0.25, envMapIntensity: 1.1 });

  // ── 바닥(흙·풀) + 자갈 광장 · 십자 대로 ──
  const groundMat = new THREE.MeshStandardMaterial({ map: tiled(grassTex, W / 3.6, D / 3.6), roughness: 0.96, metalness: 0.0, envMapIntensity: 0.25 });
  const ground = planeM(groundMat, W, D, 0, 0, 0, 0, -Math.PI / 2); ground.receiveShadow = true;
  const cobblePlazaMat = new THREE.MeshStandardMaterial({ map: tiled(cobbleTex, 9, 9), roughness: 0.86, metalness: 0.03, envMapIntensity: 0.45 });
  const cobbleRoadMat = new THREE.MeshStandardMaterial({ map: tiled(cobbleTex, 3.2, 22), roughness: 0.86, metalness: 0.03, envMapIntensity: 0.45 });
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(layout.plazaR, 48), cobblePlazaMat); plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.02; plaza.receiveShadow = true; group.add(plaza);
  const stoneMatBase = new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 1.6, 1.6), roughness: 0.88, metalness: 0.04, envMapIntensity: 0.45 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(layout.plazaR - 0.55, layout.plazaR + 0.3, 48), new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 12, 1), roughness: 0.82, metalness: 0.06, envMapIntensity: 0.5 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.receiveShadow = true; group.add(ring);
  const roadLen = HX - layout.plazaR, roadMid = layout.plazaR + roadLen / 2;
  for (const sgn of [-1, 1]) {
    const rN = planeM(cobbleRoadMat, layout.roadHalf * 2, roadLen, 0, 0.021, sgn * roadMid, 0, -Math.PI / 2);
    const rE = planeM(cobbleRoadMat, layout.roadHalf * 2, roadLen, sgn * roadMid, 0.021, 0, Math.PI / 2, -Math.PI / 2);
    rN.receiveShadow = true; rE.receiveShadow = true;
  }

  // ── 공용 재질 ──
  const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.9, metalness: 0.02, envMapIntensity: 0.35 });
  const stoneWallMat = new THREE.MeshStandardMaterial({ map: stoneMatBase.map, roughness: 0.9, metalness: 0.04, envMapIntensity: 0.4 });
  const brickWallMat = new THREE.MeshStandardMaterial({ map: tiled(brickTex, 2.4, 2.4), roughness: 0.9, metalness: 0.02, envMapIntensity: 0.35 });
  const stoneBaseMat = new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 1.2, 0.5), color: 0xb9b4a8, roughness: 0.92, metalness: 0.03 });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.84, metalness: 0.03, envMapIntensity: 0.35 });
  const woodMat2 = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.8, metalness: 0.03, envMapIntensity: 0.35 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x3e2a18, roughness: 0.86, metalness: 0.03 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.42, metalness: 0.85, envMapIntensity: 1.2 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.3, metalness: 0.85, envMapIntensity: 1.35 });
  const roofTerraMat = new THREE.MeshStandardMaterial({ map: tiled(roofTex, 2.2, 2.2), roughness: 0.78, metalness: 0.04, envMapIntensity: 0.4 });
  const roofSlateMat = new THREE.MeshStandardMaterial({ map: tiled(slateTex, 2.2, 2.2), roughness: 0.66, metalness: 0.12, envMapIntensity: 0.6 });
  const roofBrownMat = new THREE.MeshStandardMaterial({ map: tiled(roofTex, 2.2, 2.2), color: 0xb08a6a, roughness: 0.82, metalness: 0.03, envMapIntensity: 0.35 });
  const gablePlaster = new THREE.MeshStandardMaterial({ color: 0xe2d4b8, roughness: 0.92, metalness: 0.02 });
  const gableStone = new THREE.MeshStandardMaterial({ color: 0x9c968a, roughness: 0.94, metalness: 0.03 });
  const gableBrick = new THREE.MeshStandardMaterial({ color: 0x9c5a42, roughness: 0.92, metalness: 0.02 });
  const clothRed = new THREE.MeshStandardMaterial({ color: 0xa81f24, roughness: 0.9, side: THREE.DoubleSide });
  const clothBlue = new THREE.MeshStandardMaterial({ color: 0x1f4fa8, roughness: 0.9, side: THREE.DoubleSide });
  const clothCream = new THREE.MeshStandardMaterial({ color: 0xf1e6c8, roughness: 0.9, side: THREE.DoubleSide });
  const clothGold = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.85, side: THREE.DoubleSide });
  const towerStoneMat = new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 3.2, 2.6), roughness: 0.9, metalness: 0.04, envMapIntensity: 0.4 });
  const wallStoneMat = new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 16, 1.1), color: 0xc4bfb2, roughness: 0.92, metalness: 0.03, envMapIntensity: 0.35 });

  // ── 중세 집 31채 (목조 타운하우스 · 석조 · 벽돌) ──
  const wallMats = [plasterMat, stoneWallMat, brickWallMat];
  const roofMats = [roofTerraMat, roofSlateMat, roofBrownMat];
  const gableMats = [gablePlaster, gableStone, gableBrick];
  const bannerMats = [clothRed, clothBlue, clothGold];
  for (const hs of layout.houses) {
    const g = new THREE.Group(); g.position.set(hs.x, 0, hs.z); g.rotation.y = hs.yaw; group.add(g);
    const w = hs.w, d = hs.d, h = hs.h, rH = hs.roofH, ov = 0.6;
    const wm = wallMats[hs.wall % 3], rm = roofMats[hs.roof % 3];
    boxM(wm, w, h, d, 0, h / 2, 0, 0, 0, 0, g);
    boxM(stoneBaseMat, w + 0.26, 0.6, d + 0.26, 0, 0.3, 0, 0, 0, 0, g);
    if (hs.wall === 0 || hs.wall === 2) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxM(beamMat, 0.3, h, 0.3, sx * (w / 2 - 0.05), h / 2, sz * (d / 2 - 0.05), 0, 0, 0, g);
      for (const sz of [-1, 1]) boxM(beamMat, w + 0.26, 0.28, 0.26, 0, h - 0.16, sz * (d / 2 - 0.02), 0, 0, 0, g);
      for (const sx of [-1, 1]) boxM(beamMat, 0.26, 0.28, d + 0.26, sx * (w / 2 - 0.02), h - 0.16, 0, 0, 0, 0, g);
      boxM(beamMat, w + 0.1, 0.2, 0.2, 0, hs.floors === 2 ? h * 0.5 : h * 0.62, d / 2 + 0.03, 0, 0, 0, g);
      for (const sx of [-1, 1]) boxM(beamMat, 0.2, h * 0.42, 0.2, sx * w * 0.3, h * 0.79, d / 2 + 0.05, 0, 0, sx * 0.72, g);
      for (const sx of [-1, 1]) boxM(beamMat, 0.2, h * 0.42, 0.2, sx * w * 0.34, h * 0.36, d / 2 + 0.05, 0, 0, -sx * 0.72, g);
      for (const sx of [-1, 1]) boxM(beamMat, 0.2, 0.2, d + 0.1, sx * (w / 2 + 0.03), hs.floors === 2 ? h * 0.5 : h * 0.62, 0, 0, 0, 0, g);
    }
    // 박공지붕 (두 장의 경사 판 + 용마루 + 박공 삼각면)
    const ang = Math.atan2(rH, d / 2 + ov), len = Math.hypot(d / 2 + ov, rH) + 0.03;
    for (const sgn of [-1, 1]) {
      const slab = cast(new THREE.Mesh(new THREE.BoxGeometry(w + ov * 2, 0.17, len), rm));
      slab.position.set(0, h + rH / 2 + 0.03, sgn * (d / 2 + ov) / 2); slab.rotation.x = sgn * ang; g.add(slab);
    }
    boxM(darkWoodMat, w + ov * 2 + 0.12, 0.2, 0.3, 0, h + rH + 0.07, 0, 0, 0, 0, g);
    const tri = new THREE.Shape(); tri.moveTo(-(d / 2), 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rH); tri.closePath();
    const triGeo = new THREE.ShapeGeometry(tri);
    for (const sx of [-1, 1]) {
      const gm = new THREE.Mesh(triGeo, gableMats[hs.wall % 3]);
      gm.position.set(sx * (w / 2 + 0.012), h, 0); gm.rotation.y = sx * Math.PI / 2; gm.castShadow = true; gm.receiveShadow = true; g.add(gm);
    }
    // 문 (+Z 정면) · 문틀 · 고리 · 돌 계단
    boxM(woodMat2, 1.15, 2.15, 0.12, 0, 1.12, d / 2 + 0.04, 0, 0, 0, g);
    boxM(darkWoodMat, 1.5, 0.17, 0.22, 0, 2.28, d / 2 + 0.06, 0, 0, 0, g);
    for (const sx of [-1, 1]) boxM(darkWoodMat, 0.14, 2.3, 0.22, sx * 0.655, 1.13, d / 2 + 0.06, 0, 0, 0, g);
    const knob = cast(new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), goldMat)); knob.position.set(0.36, 1.12, d / 2 + 0.12); g.add(knob);
    boxM(stoneBaseMat, 1.75, 0.14, 0.6, 0, 0.07, d / 2 + 0.34, 0, 0, 0, g);
    // 창문 (앞면 2 + 좌우 옆면 각 1 · 2층집은 위층에도)
    const wy1 = 2.28, wy2 = h - 1.7;
    const addWin = (x, y, z, ry) => { const wm2 = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 1.02), winMat); wm2.position.set(x, y, z); wm2.rotation.y = ry; g.add(wm2); };
    for (const sx of [-1, 1]) { addWin(sx * w * 0.29, wy1, d / 2 + 0.03, 0); if (hs.floors === 2) addWin(sx * w * 0.26, wy2, d / 2 + 0.03, 0); }
    for (const sx of [-1, 1]) { addWin(sx * (w / 2 + 0.03), wy1, 0, sx * Math.PI / 2); if (hs.floors === 2) addWin(sx * (w / 2 + 0.03), wy2, 0, sx * Math.PI / 2); }
    // 굴뚝
    if (hs.chimney) {
      boxM(stoneBaseMat, 0.72, rH + 1.6, 0.72, w * 0.28, h + (rH + 1.6) / 2 - 0.2, -d * 0.14, 0, 0, 0, g);
      boxM(darkWoodMat, 0.92, 0.16, 0.92, w * 0.28, h + rH + 1.24, -d * 0.14, 0, 0, 0, g);
    }
    // 현수 깃발 (일부 집 정면) · 간판
    if (hs.banner) { const bn = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.5), bannerMats[hs.seed % 3]); bn.position.set(-w * 0.38, h - 1.15, d / 2 + 0.09); g.add(bn); }
    if (hs.sign) { boxM(darkWoodMat, 0.14, 0.14, 0.9, w * 0.4, h - 0.55, d / 2 + 0.45, 0, 0, 0, g); boxM(goldMat, 0.06, 0.5, 0.7, w * 0.4, h - 0.85, d / 2 + 0.6, 0, 0, 0, g); }
  }

  // ── 성문 망루 8기 + 성벽 (모서리·대로 끝 사방) ──
  const flagCloths = [];
  const addFlagCloth = (parent, x, y, z, mat, w = 1.3, h = 0.85) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 4, 2), mat); f.position.set(x, y, z); parent.add(f); f.userData.ph = rng() * 6.28; flagCloths.push(f); return f;
  };
  for (const t of layout.towers) {
    const tg = new THREE.Group(); tg.position.set(t.x, 0, t.z); group.add(tg);
    const body = cast(new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.75, 15.5, 20), towerStoneMat)); body.position.y = 7.75; tg.add(body);
    const base = cast(new THREE.Mesh(new THREE.CylinderGeometry(4.05, 4.2, 1.3, 20), stoneBaseMat)); base.position.y = 0.65; tg.add(base);
    const topRing = cast(new THREE.Mesh(new THREE.CylinderGeometry(3.95, 3.5, 0.7, 20), stoneBaseMat)); topRing.position.y = 15.8; tg.add(topRing);
    // 총안(사격 구멍) — 어두운 작은 창
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; const sl = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.95), darkWoodMat); sl.position.set(Math.cos(a) * 3.58, 7.2 + (k % 2) * 3.6, Math.sin(a) * 3.58); sl.rotation.y = -a + Math.PI / 2; tg.add(sl); }
    // 성가퀴 (8개 총안톱)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const m = boxM(stoneBaseMat, 1.35, 1.15, 0.62, Math.cos(a) * 3.45, 16.65, Math.sin(a) * 3.45, -a + Math.PI / 2, 0, 0, tg);
      m.castShadow = true;
    }
    // 원뿔 지붕 + 깃발
    const roof = cast(new THREE.Mesh(new THREE.ConeGeometry(4.25, 4.4, 12), roofSlateMat)); roof.position.y = 16.2 + 2.2 + 0.9; tg.add(roof);
    const fin = cast(new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), goldMat)); fin.position.y = 16.2 + 4.4 + 0.9; tg.add(fin);
    const pole = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), darkWoodMat)); pole.position.y = 16.2 + 4.4 + 0.9 + 1.2; tg.add(pole);
    addFlagCloth(tg, 0.72, 16.2 + 4.4 + 0.9 + 1.85, 0, t.x * t.z > 0 ? clothRed : clothBlue, 1.35, 0.8);
    // 출입문 (성문 쪽을 바라보게)
    const dyaw = Math.atan2(-t.x, -t.z);
    const door = boxM(darkWoodMat, 1.25, 2.5, 0.2, Math.sin(dyaw) * 3.62, 1.35, Math.cos(dyaw) * 3.62, dyaw, 0, 0, tg);
    door.userData.towerDoor = true;
  }
  // 성문 상인방 + 철제 올가미(포트컬리스) — 동서남북 대로 끝
  const gateSpans = [
    { x: 0, z: 95.6, ry: 0 }, { x: 0, z: -95.6, ry: 0 }, { x: 95.6, z: 0, ry: Math.PI / 2 }, { x: -95.6, z: 0, ry: Math.PI / 2 },
  ];
  for (const gs of gateSpans) {
    const gg = new THREE.Group(); gg.position.set(gs.x, 0, gs.z); gg.rotation.y = gs.ry; group.add(gg);
    boxM(towerStoneMat, 11.4, 2.0, 2.9, 0, 11.3, 0, 0, 0, 0, gg);
    boxM(stoneBaseMat, 12.0, 0.45, 3.3, 0, 12.5, 0, 0, 0, 0, gg);
    for (let k = -4; k <= 4; k++) boxM(ironMat, 0.11, 2.4, 0.11, k * 1.05, 10.1, -0.2, 0, 0, 0, gg);
    boxM(ironMat, 9.4, 0.12, 0.14, 0, 8.95, -0.2, 0, 0, 0, gg);
    boxM(ironMat, 9.4, 0.12, 0.14, 0, 10.1, -0.2, 0, 0, 0, gg);
    const trim = boxM(goldMat, 6.2, 0.9, 0.12, 0, 11.35, -1.52, 0, 0, 0, gg);
    void trim;
  }
  // 성벽 (네 변 · 성문 양옆) + 총안톱 InstancedMesh
  {
    const wallH = 6.6, wallT = 1.5, wp = HX - 0.9;
    const segLen = wp - 5.6;
    const wallSegs = [
      [0, wp, segLen * 2 + 11.2, 0], [0, -wp, segLen * 2 + 11.2, 0], [wp, 0, segLen * 2 + 11.2, Math.PI / 2], [-wp, 0, segLen * 2 + 11.2, Math.PI / 2],
    ];
    for (const [wx, wz, wl, wr] of wallSegs) {
      // 성문 자리(중심 ±5.6)는 비우고 양쪽 두 토막으로
      for (const sgn of [-1, 1]) {
        const cx = wr === 0 ? sgn * (5.6 + (wp - 5.6) / 2) : wx + (wr ? sgn * 0 : 0);
        const cz = wr === 0 ? wz : sgn * (5.6 + (wp - 5.6) / 2);
        const len = wp - 5.6;
        boxM(wallStoneMat, wr === 0 ? len : wallT, wallH, wr === 0 ? wallT : len, cx, wallH / 2, cz, 0, 0, 0, group);
      }
    }
    // 총안톱: 사방 네 변에 3.4m 간격 (성문 위는 제외)
    const merGeo = new THREE.BoxGeometry(1.5, 0.95, 0.62);
    const pts = [];
    for (let v = -wp + 1; v <= wp - 1; v += 3.4) {
      if (Math.abs(v) < 6.6) continue;
      pts.push([v, wp, 0], [v, -wp, 0]);
    }
    for (let v = -wp + 1; v <= wp - 1; v += 3.4) {
      if (Math.abs(v) < 6.6) continue;
      pts.push([wp, v, Math.PI / 2], [-wp, v, Math.PI / 2]);
    }
    const mer = new THREE.InstancedMesh(merGeo, stoneBaseMat, pts.length);
    mer.castShadow = true; mer.receiveShadow = true;
    const _o = new THREE.Object3D();
    pts.forEach(([px, pz, ry], i) => { _o.position.set(px, wallH + 0.48, pz); _o.rotation.set(0, ry, 0); _o.updateMatrix(); mer.setMatrixAt(i, _o.matrix); });
    mer.instanceMatrix.needsUpdate = true; group.add(mer);
  }

  // ── 중앙 우물 (원형 석조 + 나무 기둥 + 작은 지붕 + 두레박) ──
  {
    const wg = new THREE.Group(); wg.position.set(layout.well.x, 0, layout.well.z); group.add(wg);
    const ringM = cast(new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.12, 1.4, 22, 1, true), new THREE.MeshStandardMaterial({ map: tiled(stoneTex, 5, 0.8), roughness: 0.9, metalness: 0.03, side: THREE.DoubleSide }))); ringM.position.y = 0.7; wg.add(ringM);
    const capR = cast(new THREE.Mesh(new THREE.TorusGeometry(1.96, 0.24, 8, 24), stoneBaseMat)); capR.rotation.x = Math.PI / 2; capR.position.y = 1.42; wg.add(capR);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.78, 24), new THREE.MeshStandardMaterial({ color: 0x1d4a55, roughness: 0.12, metalness: 0.5, envMapIntensity: 1.3 })); water.rotation.x = -Math.PI / 2; water.position.y = 0.6; wg.add(water);
    for (const sx of [-1, 1]) boxM(darkWoodMat, 0.2, 3.25, 0.2, sx * 1.72, 3.05, 0, 0, 0, 0, wg);
    const beam = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.0, 10), woodMat2)); beam.rotation.z = Math.PI / 2; beam.position.y = 3.05; wg.add(beam);
    for (const sgn of [-1, 1]) {
      const slab = cast(new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.14, Math.hypot(1.55, 1.05)), roofSlateMat)); slab.position.set(0, 4.28, sgn * 0.62); slab.rotation.x = sgn * Math.atan2(1.05, 1.55); wg.add(slab);
    }
    boxM(darkWoodMat, 4.45, 0.18, 0.24, 0, 4.86, 0, 0, 0, 0, wg);
    const rope = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.95, 6), new THREE.MeshStandardMaterial({ color: 0xc9a26b, roughness: 0.9 }))); rope.position.set(0.95, 2.55, 0); wg.add(rope);
    const bucket = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.34, 12), woodMat2)); bucket.position.set(0.95, 1.95, 0); wg.add(bucket);
    const hoop = cast(new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.026, 6, 14), ironMat)); hoop.rotation.x = Math.PI / 2; hoop.position.set(0.95, 2.04, 0); wg.add(hoop);
    const crank = boxM(ironMat, 0.06, 0.06, 0.62, -2.1, 3.05, 0, 0, 0, 0, wg); void crank;
  }

  // ── 시장 천막 4곳 (기둥 + 카운터 + 줄무늬 천막 + 상품) ──
  const stallCloths = [clothRed, clothBlue];
  for (const s of layout.stalls) {
    const sg = new THREE.Group(); sg.position.set(s.x, 0, s.z); sg.rotation.y = s.yaw; group.add(sg);
    const cA = stallCloths[s.cloth % 2], cB = clothCream;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxM(darkWoodMat, 0.15, 2.5, 0.15, sx * s.w / 2, 1.25, sz * s.d / 2, 0, 0, 0, sg);
    boxM(woodMat2, s.w, 0.85, 0.72, 0, 0.46, s.d / 2 - 0.38, 0, 0, 0, sg);
    boxM(darkWoodMat, s.w + 0.24, 0.1, 0.86, 0, 0.94, s.d / 2 - 0.38, 0, 0, 0, sg);
    for (let i = 0; i < 6; i++) { const m = boxM(i % 2 ? cB : cA, s.w / 6 + 0.02, 0.06, s.d + 0.9, -s.w / 2 + (i + 0.5) * (s.w / 6), 2.6, 0.12, 0, 0.2, 0, sg); m.castShadow = true; }
    boxM(darkWoodMat, s.w + 0.2, 0.12, 0.12, 0, 2.34, -s.d / 2, 0, 0, 0, sg);
    const goods = [[0xe8a13a, -1.0], [0xe8a13a, -0.72], [0xc0392b, -0.25], [0xc0392b, 0.0], [0x4e9a3a, 0.45], [0x7a4a26, 0.85], [0xd9c27a, 1.15]];
    for (const [col, gx] of goods) { const gd = cast(new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 }))); gd.position.set(gx, 1.07, s.d / 2 - 0.38); gd.scale.y = 0.82; sg.add(gd); }
    boxM(clothCream, s.w * 0.7, 0.34, 0.06, 0, 2.02, -s.d / 2 - 0.02, 0, 0, 0, sg);
  }

  // ── 마차 8대 ──
  for (const c of layout.carts) {
    const cg = new THREE.Group(); cg.position.set(c.x, 0, c.z); cg.rotation.y = c.yaw; group.add(cg);
    boxM(woodMat2, 2.1, 0.2, 1.25, 0, 0.92, 0, 0, 0, 0, cg);
    for (const sz of [-1, 1]) boxM(woodMat2, 2.1, 0.44, 0.09, 0, 1.16, sz * 0.62, 0, 0, 0, cg);
    for (const sx of [-1, 1]) boxM(woodMat2, 0.09, 0.44, 1.25, sx * 1.02, 1.16, 0, 0, 0, 0, cg);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const wh = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.13, 16), darkWoodMat)); wh.rotation.z = Math.PI / 2; wh.position.set(sx * 1.02, 0.62, sz * 0.74); cg.add(wh);
      const hub = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 10), ironMat)); hub.rotation.z = Math.PI / 2; hub.position.set(sx * 1.02, 0.62, sz * 0.74); cg.add(hub);
    }
    for (const sx of [-1, 1]) { const shaft = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.5, 8), darkWoodMat)); shaft.rotation.x = Math.PI / 2 - 0.12; shaft.position.set(sx * 0.48, 0.98, 1.36); cg.add(shaft); }
    if (c.hay) { boxM(new THREE.MeshStandardMaterial({ color: 0xd9b85a, roughness: 0.95 }), 1.3, 0.55, 0.95, -0.12, 1.32, 0, 0.15, 0, 0, cg); }
    else { const b1 = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 0.75, 12), woodMat2)); b1.position.set(-0.45, 1.4, 0); cg.add(b1); const b2 = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.7, 12), woodMat2)); b2.position.set(0.25, 1.38, 0.05); cg.add(b2); }
  }

  // ── 횃불 기둥 (불꽃 메시 + 밤낮없이 일렁임) ──
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa235, toneMapped: false });
  const flameCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe28a, toneMapped: false });
  const flames = [];
  for (const tc of layout.torches) {
    const tg = new THREE.Group(); tg.position.set(tc.x, 0, tc.z); group.add(tg);
    const post = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.35, 8), darkWoodMat)); post.position.y = 1.18; tg.add(post);
    const cup = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.15, 0.32, 10), ironMat)); cup.position.y = 2.42; tg.add(cup);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), flameMat); fl.position.y = 2.78; fl.scale.set(1, 1.55, 1); tg.add(fl);
    const fc = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), flameCoreMat); fc.position.y = 2.72; fc.scale.set(1, 1.7, 1); tg.add(fc);
    flames.push({ fl, fc, ph: rng() * 6.28 });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gg = gc.getContext('2d'); const gr = gg.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,190,90,0.85)'); gr.addColorStop(0.5, 'rgba(255,140,50,0.35)'); gr.addColorStop(1, 'rgba(255,100,20,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(gc); })(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.position.y = 2.8; glow.scale.setScalar(1.9); tg.add(glow);
  }

  // ── 깃발 장대 8곳 ──
  for (const fl of layout.flags) {
    const fg = new THREE.Group(); fg.position.set(fl.x, 0, fl.z); group.add(fg);
    const pole = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, fl.h, 8), darkWoodMat)); pole.position.y = fl.h / 2; fg.add(pole);
    const fin = cast(new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), goldMat)); fin.position.y = fl.h + 0.08; fg.add(fin);
    addFlagCloth(fg, 0.85, fl.h - 0.75, 0, fl.color ? clothBlue : clothRed, 1.6, 1.0);
  }

  // ── 마을 나무 24그루 ──
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3d24, roughness: 0.9, metalness: 0.02 });
  const leafMats = [new THREE.MeshStandardMaterial({ color: 0x4f8a3a, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.3 }), new THREE.MeshStandardMaterial({ color: 0x5f9c40, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.3 })];
  const leafGeo = new THREE.IcosahedronGeometry(1.0, 1);
  for (const t of layout.trees) {
    const tg = new THREE.Group(); tg.position.set(t.x, 0, t.z); tg.scale.setScalar(t.scale); group.add(tg);
    const tr = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.0, 10), trunkMat)); tr.position.y = 1.5; tg.add(tr);
    const lm = leafMats[(t.seed * 7 | 0) % 2];
    for (const [lx, ly, lz, r] of [[0, 4.3, 0, 1.95], [1.15, 3.7, 0.4, 1.35], [-1.05, 3.9, -0.35, 1.3], [0.15, 5.35, -0.1, 1.25]]) {
      const lf = cast(new THREE.Mesh(leafGeo, lm)); lf.position.set(lx, ly, lz); lf.scale.set(r, r * 0.86, r); lf.rotation.y = lx * 1.7 + lz; tg.add(lf);
    }
  }

  // ── 하늘 구름 스프라이트 ──
  const cloudTex = tex(128, (g, s2) => { g.clearRect(0, 0, s2, s2); const gr = g.createRadialGradient(s2 / 2, s2 / 2, 4, s2 / 2, s2 / 2, s2 / 2); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s2, s2); });
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false, toneMapped: false }));
    sp.position.set((rng() - 0.5) * 360, 62 + rng() * 30, (rng() - 0.5) * 360); sp.scale.set(44 + rng() * 26, 18 + rng() * 10, 1); group.add(sp);
  }

  const breakables = buildPoolBreakables(group, layout);
  return {
    ambient: 0.7, hemiSky: 0xdcecff, hemiGround: 0x8a7a5c, sunColor: 0xfff0d0, sunIntensity: 2.6, sunPos: [55, 85, 42],
    fill: [0xffe2b4, 14, [0, 20, 0]],
    bg: 0x9fc8ec, fog: [0xd9e6f2, 135, 300], shadowSize: 26, envIntensity: 0.72, rimColor: 0xbfd6f0, rimIntensity: 0.32,
    breakables,
    setBreakable(id, broken) { const v = breakables.get(id); if (!v) return; v.broken = !!broken; v.solid.visible = !broken; v.rubble.visible = !!broken; },
    update(dt, t) {
      void dt;
      for (const f of flames) { const k = 1 + Math.sin(t * 13 + f.ph) * 0.14 + Math.sin(t * 23 + f.ph * 2) * 0.06; f.fl.scale.set(1 + (k - 1) * 0.6, 1.55 * k, 1 + (k - 1) * 0.6); f.fc.scale.set(1, 1.7 * (2 - k), 1); }
      for (const f of flagCloths) { f.rotation.y = Math.sin(t * 2.6 + f.userData.ph) * 0.32; f.rotation.z = Math.sin(t * 3.4 + f.userData.ph * 1.7) * 0.06; }
      void H;
    },
    meta: { kind: 'medieval', houses: layout.houses.length, towers: layout.towers.length, stalls: layout.stalls.length, carts: layout.carts.length, torches: layout.torches.length, trees: layout.trees.length, flags: layout.flags.length, breakables: (breakables && breakables.size !== undefined) ? breakables.size : layout.breakables.length, plazaR: layout.plazaR, wall: true, well: true },
  };
}

const BUILDERS = { park: buildPark, city: buildCity, lab: buildLab, arena: buildArena, space: buildSpace, giant_house: buildGiantHouse, undertale: buildUndertale, medieval_village: buildMedievalVillage };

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
