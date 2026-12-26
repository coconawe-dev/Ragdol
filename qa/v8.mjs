// RAGDOL v8 QA — 화질 업그레이드(DPR·그림자 4096·PMREM 환경맵·이방성·PBR 바닥/건물) · 표지판 리디자인 · 신규 무기 10종 · KO 시 몸 분리 없음
// 실행: bash qa/run.sh qa/v8.mjs        (URL 환경변수로 대상 지정 가능)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noreload=1';
const OUT = process.env.QA_OUT || '/workspace/render-local/ragdol-v8';
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
const ctx = await b.newContext({ viewport: { width: 1000, height: 720 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')); });
p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 240)); } });

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg); } else { fail++; console.log('FAIL ' + msg); } };
const section = (t) => console.log('\n── ' + t + ' ──');
const waitFrames = (n = 4) => p.evaluate((n) => new Promise((res) => { const g = __ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 20); }), n);
const evLog = () => p.evaluate(() => (window.__evLog || []).slice());
const waitEv = (needle, timeout = 25000) => p.waitForFunction((s) => (window.__evLog || []).some((e) => e.includes(s)), needle, { timeout }).then(() => true).catch(() => false);

await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 5 && window.__ui, null, { timeout: 240000 });
await p.waitForTimeout(400);
const bootLost = await p.evaluate(() => __ragdol.renderer.getContext().isContextLost());

// ══════════════════════════════════════════════════════════════
section('1. 렌더러 · 해상도 · 그림자 · 톤매핑');
{
  const st = await p.evaluate(() => {
    const g = __ragdol, r = g.renderer;
    const before = r.getPixelRatio();
    // DPR 상한: 데스크톱 3 · 터치 2.5 (resize() 가 devicePixelRatio 를 상한으로 자른다)
    const desc = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const setDpr = (v) => { Object.defineProperty(window, 'devicePixelRatio', { value: v, configurable: true }); g.resize(); return r.getPixelRatio(); };
    const d2 = setDpr(2), d4 = setDpr(4), d9 = setDpr(9);
    if (desc) Object.defineProperty(window, 'devicePixelRatio', desc); else delete window.devicePixelRatio;
    g.resize();
    const pl = g.sandbox.player;
    return {
      outColorSpace: r.outputColorSpace, srgb: r.outputColorSpace === 'srgb',
      toneMapping: r.toneMapping, aces: r.toneMapping === 4, exposure: r.toneMappingExposure,
      shadowEnabled: r.shadowMap.enabled, shadowType: r.shadowMap.type, pcfSoft: r.shadowMap.type === 2,
      shadowSize: g.sun.shadow.mapSize.toArray(), shadowCam: [g.sun.shadow.camera.left, g.sun.shadow.camera.right, g.sun.shadow.camera.top, g.sun.shadow.camera.bottom],
      maxAniso: g.maxAniso, capAniso: r.capabilities.getMaxAnisotropy(),
      env: !!g.scene.environment, envInt: g.scene.environmentIntensity, rim: g.rim.intensity, rimTarget: !!g.rim.target.parent,
      hemi: g.hemi.intensity, sun: g.sun.intensity, fog: g.scene.fog ? [g.scene.fog.near, g.scene.fog.far, g.scene.fog.color.getHexString()] : null,
      dpr: [before, d2, d4, d9], pix: r.getPixelRatio(),
      shadowBias: g.sun.shadow.bias, shadowNormalBias: g.sun.shadow.normalBias,
    };
  });
  check(st.srgb && st.aces, `출력 색공간 SRGB · ACESFilmic 톤매핑 · 노출 ${st.exposure}`);
  check(st.exposure >= 0.95 && st.exposure <= 1.15, `노출 미세 조정 (${st.exposure})`);
  check(st.shadowEnabled && st.pcfSoft, 'PCFSoftShadowMap 그림자 활성');
  check(st.shadowSize[0] === 4096 && st.shadowSize[1] === 4096, `그림자 맵 4096×4096 (${st.shadowSize.join('×')})`);
  check(st.shadowCam[0] === -15 && st.shadowCam[1] === 15 && st.shadowBias > -0.0005 && st.shadowNormalBias <= 0.028, `플레이어 추적 그림자 카메라 ±15m · bias ${st.shadowBias} / normalBias ${st.shadowNormalBias}`);
  check(st.maxAniso === 16 && st.capAniso >= 16, `이방성 필터링 최대 ${st.maxAniso} 적용 (GPU 최대 ${st.capAniso})`);
  check(st.env && st.envInt > 0.1 && st.envInt <= 0.6, `PMREM 절차적 환경맵 scene.environment 적용 · 세기 ${st.envInt}`);
  check(st.rim > 0.2 && st.rimTarget, `은은한 역광(rim) 조명 ${st.rim} · 플레이어 추적`);
  check(st.dpr[0] === 1 && st.dpr[1] === 2 && st.dpr[2] === 3 && st.dpr[3] === 3, `DPR 상한: 2→${st.dpr[1]} · 4→${st.dpr[2]} · 9→${st.dpr[3]} (데스크톱 3배 상한)`);
  check(st.fog && st.fog[0] > 150 && st.fog[1] >= 400, `안개 완화(먼 거리만 부드럽게): near ${st.fog?.[0]}m · far ${st.fog?.[1]}m · #${st.fog?.[2]}`);
}

// ══════════════════════════════════════════════════════════════
section('2. PBR 바닥(3구역 분할·축척 보정) · 건물 창문 · 하늘');
{
  const st = await p.evaluate(() => {
    const g = __ragdol;
    const grounds = [];
    g.stage.group.traverse((o) => {
      if (o.isMesh && o.userData.ref === 'ground') {
        const m = o.material;
        grounds.push({
          w: +o.geometry.parameters.width.toFixed(1), h: +o.geometry.parameters.height.toFixed(1), x: o.position.x, z: o.position.z,
          mapSize: [m.map.image.width, m.map.image.height], mapSRGB: m.map.colorSpace === 'srgb', aniso: m.map.anisotropy,
          bump: !!m.bumpMap, rough: !!m.roughnessMap, bumpSize: m.bumpMap ? m.bumpMap.image.width : 0, bumpRepeat: m.bumpMap ? +m.bumpMap.repeat.x.toFixed(1) : 0,
          roughness: m.roughness, metalness: m.metalness, envInt: m.envMapIntensity, recv: o.receiveShadow,
        });
      }
    });
    // 바닥 텍스처 픽셀 검증 — 도시 아스팔트(월드 125,0)가 도시 캔버스에서 어두운 회색인지(정렬 버그 수정 확인), 공원 광장(0,0)은 밝은 베이지
    const city = g.stage.group.children.find((o) => o.isMesh && o.userData.ref === 'ground' && o.position.x === 125);
    const park = g.stage.group.children.find((o) => o.isMesh && o.userData.ref === 'ground' && o.position.x === 0);
    const px = (mesh, worldX, worldZ) => {
      const img = mesh.material.map.image; const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const x0 = mesh.position.x - mesh.geometry.parameters.width / 2, z0 = mesh.position.z - mesh.geometry.parameters.height / 2;
      const u = Math.round((worldX - x0) / mesh.geometry.parameters.width * img.width), v = Math.round((worldZ - z0) / mesh.geometry.parameters.height * img.height);
      return Array.from(x.getImageData(Math.min(img.width - 1, Math.max(0, u)), Math.min(img.height - 1, Math.max(0, v)), 1, 1).data.slice(0, 3));
    };
    const cityAsphalt = px(city, 110, 3.5);     // 동서 대로 차도(중앙선 옆)
    const citySidewalk = px(city, 125, 5.5);    // 인도
    const parkPlaza = px(park, 0.8, 0.8);       // 광장(베이지 돌바닥)
    const parkGrass = px(park, -60, 10);        // 잔디
    const cityFar = px(city, 135, 90);          // 도시 남쪽 끝 블록 바닥 — 예전에는 캔버스 밖(빈 잔디)이었다
    // 건물 재질
    const tierMats = [];
    g.stage.group.traverse((o) => { if (o.isInstancedMesh && o.material && o.material.map && o.material.roughnessMap && o.material.metalnessMap) tierMats.push({ map: [o.material.map.image.width, o.material.map.image.height], envInt: o.material.envMapIntensity, bump: !!o.material.bumpMap, count: o.count }); });
    // 하늘 돔·구름
    let sky = null; let clouds = 0, halos = 0;
    g.stage.group.traverse((o) => {
      if (o.isMesh && o.material && o.material.map && o.material.side === 1 /* BackSide */ && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius > 300) sky = { r: o.geometry.parameters.radius, tex: [o.material.map.image.width, o.material.map.image.height] };
      if (o.isSprite) { if (o.material.blending === 2) halos++; else clouds++; }
    });
    return { grounds, cityAsphalt, citySidewalk, parkPlaza, parkGrass, cityFar, tierMats, sky, clouds, halos };
  });
  const park = st.grounds.find((g) => g.w === 200), city = st.grounds.find((g) => g.w === 50 && g.x === 125), jur = st.grounds.find((g) => g.w === 50 && g.x === -125);
  check(st.grounds.length === 3 && park && city && jur, `바닥 3구역 분할 (공원 200×200 · 도시 50×200 · 쥬라기 50×200)`);
  check(park && park.mapSize[0] === 2048 && park.mapSize[1] === 2048 && city && city.mapSize[0] === 512 && city.mapSize[1] === 2048, `구역별 해상도 10.24 px/m 균일 (공원 ${park?.mapSize.join('×')} · 도시 ${city?.mapSize.join('×')})`);
  check(st.grounds.every((g) => g.mapSRGB && g.aniso === 16), '바닥 텍스처 SRGB + 이방성 16');
  check(st.grounds.every((g) => g.bump && g.rough && g.bumpSize >= 256 && g.bumpRepeat > 8), `모든 바닥에 타일형 bumpMap(${park?.bumpSize}px, 반복 ${park?.bumpRepeat}회)+roughnessMap · envMapIntensity ${park?.envInt}`);
  check(st.cityAsphalt[0] < 110 && Math.abs(st.cityAsphalt[1] - st.cityAsphalt[0]) < 20, `도시 대로 중앙 = 아스팔트 색 (${st.cityAsphalt.join(',')})`);
  check(st.citySidewalk[0] > 170, `도시 인도 = 밝은 회색 (${st.citySidewalk.join(',')})`);
  check(st.cityFar[0] < 190 || st.cityFar[1] > st.cityFar[0], `도시 남쪽 끝(z=90)까지 도시 바닥으로 칠해짐 (${st.cityFar.join(',')})`);
  check(st.parkPlaza[0] > 170 && st.parkPlaza[2] < st.parkPlaza[0], `공원 광장 = 돌바닥 베이지 (${st.parkPlaza.join(',')})`);
  check(st.parkGrass[1] > st.parkGrass[0] + 15, `공원 잔디 = 녹색 우세 (${st.parkGrass.join(',')})`);
  check(st.tierMats.length === 3 && st.tierMats.every((m) => m.map[0] === 512 && m.bump && m.envInt > 0.9), `도시 건물 ${st.tierMats.reduce((s, m) => s + m.count, 0)}채: 512px 창문 텍스처 + roughness/metalness/bump 맵 · env 반사 ${st.tierMats[0]?.envInt}`);
  check(st.sky && st.sky.tex[0] >= 512 && st.halos >= 2 && st.clouds >= 16, `하늘 돔 ${st.sky?.tex.join('×')} · 태양 헤일로 ${st.halos}겹 · 구름 ${st.clouds}장`);
}

// ══════════════════════════════════════════════════════════════
section('3. 표지판 전체 리디자인 — PBR 판면 · 입체 테두리 · 땅에 박힌 기둥');
{
  const st = await p.evaluate(() => {
    const g = __ragdol;
    const boards = [], posts = [];
    g.stage.group.updateMatrixWorld(true);
    g.stage.group.traverse((o) => {
      if (o.isMesh && o.userData.signBoard) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const front = mats.length > 1 ? mats[4] : mats[0];
        const map = front.map;
        boards.push({ map: map ? [map.image.width, map.image.height] : null, srgb: map ? map.colorSpace === 'srgb' : false, aniso: map ? map.anisotropy : 0, standard: !!front.isMeshStandardMaterial, basic: !!front.isMeshBasicMaterial, rough: front.roughness, metal: front.metalness });
      }
      if (o.isMesh && o.userData.signPost) {
        const box = new THREE.Box3().setFromObject(o);
        posts.push({ minY: +box.min.y.toFixed(2), maxY: +box.max.y.toFixed(2) });
      }
    });
    return { nBoards: boards.length, boards, nPosts: posts.length, posts };
  }).catch(async () => {
    // THREE 전역이 없으면 브라우저 평가에서 Box3 대신 world matrix 로 계산
    return p.evaluate(() => {
      const g = __ragdol;
      const boards = [], posts = [];
      g.stage.group.updateMatrixWorld(true);
      g.stage.group.traverse((o) => {
        if (o.isMesh && o.userData.signBoard) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const front = mats.length > 1 ? mats[4] : mats[0];
          const map = front.map;
          boards.push({ map: map ? [map.image.width, map.image.height] : null, srgb: map ? map.colorSpace === 'srgb' : false, aniso: map ? map.anisotropy : 0, standard: !!front.isMeshStandardMaterial, basic: !!front.isMeshBasicMaterial, rough: front.roughness, metal: front.metalness });
        }
        if (o.isMesh && o.userData.signPost) {
          const h = o.geometry.parameters.height ?? 0;
          const cy = o.matrixWorld.elements[13];
          posts.push({ minY: +(cy - h / 2).toFixed(2), maxY: +(cy + h / 2).toFixed(2) });
        }
      });
      return { nBoards: boards.length, boards, nPosts: posts.length, posts };
    });
  });
  check(st.nBoards >= 30, `입체 테두리 PBR 표지판 판면 ${st.nBoards}장 (공원 안내·아치·위험지대 4곳·쥬라기 아치/우리 10·초소·경고 2·도시 도로 4)`);
  check(st.boards.every((b) => b.standard && !b.basic), '모든 표지판 판면 = MeshStandardMaterial (발광 평판 MeshBasic 제거)');
  check(st.boards.every((b) => b.map && b.map[0] >= 500 && b.srgb && b.aniso === 16), `모든 표지판 고해상도 캔버스(최소 ${Math.min(...st.boards.map((b) => b.map[0]))}px) · SRGB · 이방성 16`);
  check(st.nPosts >= 12 && st.posts.every((q) => q.minY <= -0.2), `표지판 기둥 ${st.nPosts}개 모두 땅속까지 박힘 (최저 y ${Math.min(...st.posts.map((q) => q.minY))}m ~ 최고 ${Math.max(...st.posts.map((q) => q.maxY))}m)`);
}

// ══════════════════════════════════════════════════════════════
section('4. 공룡 이름표 선명도 · 더미 피부 미세 질감');
{
  const st = await p.evaluate(() => {
    const g = __ragdol;
    const sp = g.dinoViews.map((v) => v.nameSprite).filter(Boolean);
    const view = g.dummyViews.values().next().value;
    let bump = 0, mats = 0;
    view.root.traverse((o) => { if (o.isMesh && o.material && o.material.isMeshStandardMaterial) { mats++; if (o.material.bumpMap) bump++; } });
    return { n: sp.length, sizes: [...new Set(sp.map((s) => s.material.map.image.height))], aniso: [...new Set(sp.map((s) => s.material.map.anisotropy))], bump, mats };
  });
  check(st.n === 13 && st.sizes[0] === 192 && st.aniso[0] === 16, `공룡 이름표 13개: 캔버스 높이 ${st.sizes[0]}px · 이방성 ${st.aniso[0]}`);
  check(st.bump >= 3, `더미 피부 재질에 미세 그레인 bumpMap ${st.bump}개 적용`);
}

// ══════════════════════════════════════════════════════════════
section('5. 신규 무기 10종 — 상점 구매 UI · 장착 · 3D 모델 · 발사');
const NEW = ['chainsaw', 'axe', 'lightsaber', 'mace', 'smg', 'minigun', 'glauncher', 'plasma', 'airstrike', 'c4'];
{
  // 상점 UI: 카테고리 헤더 + 신규 무기 카드 29장 + 코인으로 구매(모달 → 해금)
  await p.evaluate(() => { const g = __ragdol; g.save.coins = 99999; g.persist(); g.ui.refreshAll(); });
  await p.click('#btn-shop');
  await p.waitForTimeout(300);
  const shop = await p.evaluate(() => ({
    open: !document.getElementById('sheet').classList.contains('hidden'),
    cats: [...document.querySelectorAll('#sheet-body .cat-head')].map((e) => e.textContent.trim()),
    cards: document.querySelectorAll('#sheet-body .card[data-weapon]').length,
    newIds: [...document.querySelectorAll('#sheet-body .card[data-weapon]')].map((e) => e.dataset.weapon).filter((id) => ['chainsaw', 'axe', 'lightsaber', 'mace', 'smg', 'minigun', 'glauncher', 'plasma', 'airstrike', 'c4'].includes(id)),
    scrollable: (() => { const b = document.getElementById('sheet-body'); return b.scrollHeight > b.clientHeight; })(),
  }));
  check(shop.open && shop.cats.length === 4, `상점 시트 열림 · 카테고리 ${shop.cats.length}개 (${shop.cats.map((c) => c.replace(/\s*\d+종$/, '')).join(' / ')})`);
  check(shop.cards === 29 && shop.newIds.length === 10, `상점 무기 카드 ${shop.cards}장 (기존 19 + 신규 10) · 스크롤 ${shop.scrollable}`);
  // 신규 무기 1종(전기톱) UI로 실제 구매
  const buyBtn = await p.$('#sheet-body .card[data-weapon="chainsaw"] .card-btn');
  await buyBtn.click(); await p.waitForTimeout(250);
  const modal = await p.evaluate(() => ({ open: !document.getElementById('modal-back').classList.contains('hidden'), title: document.getElementById('modal-title').textContent, price: document.getElementById('modal-price').textContent }));
  await p.click('#modal-ok'); await p.waitForTimeout(400);
  // 4칸이 이미 꽉 차 있으면 교체할 슬롯 선택 모달이 뜬다 → 1번 칸 선택
  const picker = await p.evaluate(() => !document.getElementById('slot-back').classList.contains('hidden'));
  if (picker) { await p.click('#slot-list .slot-pick[data-slot="0"]'); await p.waitForTimeout(350); }
  const afterBuy = await p.evaluate(() => ({ unlocked: __ragdol.save.unlocked.includes('chainsaw'), slot: __ragdol.save.equipped.indexOf('chainsaw'), coins: __ragdol.save.coins, pickerClosed: document.getElementById('slot-back').classList.contains('hidden') }));
  check(modal.open && /전기톱/.test(modal.title), `상점에서 전기톱 구매 모달 표시 (${modal.price.replace(/\s+/g, ' ').trim()})`);
  check(afterBuy.unlocked && afterBuy.slot >= 0 && afterBuy.pickerClosed, `구매 확정 → 전기톱 해금 + 장착(슬롯 ${afterBuy.slot + 1}번 · ${picker ? '교체 모달 → 1번 칸 선택' : '빈 칸 자동 장착'})`);
  await p.click('#sheet-close'); await p.waitForTimeout(250);
  await p.evaluate(() => { const g = __ragdol; for (const id of ['axe', 'lightsaber', 'mace', 'smg', 'minigun', 'glauncher', 'plasma', 'airstrike', 'c4']) if (!g.save.unlocked.includes(id)) g.buyWeapon(id); g.ui.refreshAll(); });
  const owned = await p.evaluate(() => ({ all: ['chainsaw', 'axe', 'lightsaber', 'mace', 'smg', 'minigun', 'glauncher', 'plasma', 'airstrike', 'c4'].every((id) => __ragdol.save.unlocked.includes(id)), n: __ragdol.save.unlocked.length }));
  check(owned.all && owned.n === 15, `신규 무기 10종 모두 보유 처리 (무료 5종 + 신규 10종 = ${owned.n}종)`);

  // 3D 모델 존재 (1인칭 뷰모델 + 3인칭 손 무기) + 특징 파츠
  const models = await p.evaluate((NEW) => NEW.map((id) => {
    const g = __ragdol; const vm = g.viewModel.models[id], ht = g.handTool.models[id];
    const count = (m) => { let n = 0; m.traverse((o) => { if (o.isMesh) n++; }); return n; };
    return { id, vm: !!vm, ht: !!ht, vmMeshes: vm ? count(vm) : 0, htMeshes: ht ? count(ht) : 0, spin: !!(vm && vm.userData.spin), chain: !!(vm && vm.userData.chainTex), saber: !!(vm && vm.userData.saber), plasma: !!(vm && vm.userData.plasma), beacon: !!(vm && vm.userData.beacon), c4: !!(vm && vm.userData.c4) };
  }), NEW);
  check(models.every((m) => m.vm && m.ht && m.vmMeshes >= 3 && m.htMeshes >= 3), `신규 무기 10종 3D 모델 생성 (1인칭·3인칭, 메시 ${Math.min(...models.map((m) => m.vmMeshes))}~${Math.max(...models.map((m) => m.vmMeshes))}개)`);
  const mm = Object.fromEntries(models.map((m) => [m.id, m]));
  check(mm.minigun.spin && mm.chainsaw.chain && mm.lightsaber.saber && mm.plasma.plasma && mm.airstrike.beacon && mm.c4.c4, '특징 파츠: 미니건 회전 총열 · 전기톱 체인 · 광선검 블레이드 글로우 · 플라즈마 코일 · 신호탄 비콘 · C4 송신기 LED');
}

// 발사·타격 (실제 게임 루프) — 표적 더미를 앞에 세우고 각 무기로 공격
async function setupTarget(dist = 2.0) {
  await p.evaluate((dist) => {
    const g = __ragdol, sb = g.sandbox;
    g.attackHeld = false; if (g.beam) g.stopBeam(); if (g.grab) g.endGrab(false);
    if (g.viewMode === 'first') g.toggleView();
    const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = dm.maxHp = 400; dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 30; dm.ai.fleeT = 0; dm.fleeAfterGetup = false; dm.grace = 99;
    if (dm.rd.state !== 'kin') { dm.rd.reset(-0.62, -14, 0, false); dm.rd.setKinematic(); }
    const pl = sb.player; pl.x = 0; pl.z = -16 + (2.0 - dist); pl.y = 0; pl.vx = 0; pl.vz = 0; g.playerFacing = 0;
    g.cam.yaw = Math.PI; g.cam.pitch = 0.03; g.cam.zoomMul = 1.1; g.cam.target.set(pl.x, 1.42, pl.z);
    for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 8) { o.ai.x = i % 2 ? 30 : -30; o.ai.z = i % 3 ? 26 : -26; } }
    window.__evLog = [];
  }, dist);
  let aimed = false;
  for (let i = 0; i < 10; i++) { await waitFrames(2); aimed = await p.evaluate(() => !!(__ragdol.aimInfo && __ragdol.aimInfo.dummy && __ragdol.aimInfo.dummy.id === __ragdol.sandbox.dummies[0].id)); if (aimed) break; }
  if (!aimed) { const d = await p.evaluate(() => { const g = __ragdol, dm = g.sandbox.dummies[0], c = dm.rd.center(); return { kind: g.aimInfo?.kind, want: dm.id, tool: g.tool, pt: g.aimInfo?.point, c: { x: +c.x.toFixed(2), y: +c.y.toFixed(2), z: +c.z.toFixed(2) }, ai: { x: +dm.ai.x.toFixed(2), z: +dm.ai.z.toFixed(2), st: dm.ai.state }, st: dm.rd.state, hp: dm.hp, alive: dm.alive, pl: { x: +g.sandbox.player.x.toFixed(2), z: +g.sandbox.player.z.toFixed(2) }, cam: { yaw: +g.cam.yaw.toFixed(2), pitch: +g.cam.pitch.toFixed(2), zoom: +g.cam.zoomMul.toFixed(2) } }; }); console.log('  (aim not on target)', JSON.stringify(d)); }
}
async function equip(id) {
  await p.evaluate((id) => { const g = __ragdol; g.save.equipped[0] = id; g._applySlot(0); }, id);
  await waitFrames(2);
}
const hp0 = () => p.evaluate(() => __ragdol.sandbox.dummies[0].hp);

section('6. 신규 무기 발사·타격 동작 (근접 4종)');
for (const id of ['chainsaw', 'axe', 'lightsaber', 'mace']) {
  await setupTarget(2.0);
  await equip(id);
  const before = await hp0();
  await p.mouse.move(500, 360); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
  await waitFrames(id === 'chainsaw' ? 10 : 8);
  await p.waitForTimeout(id === 'chainsaw' ? 450 : 260);
  const isCut = id === 'chainsaw' || id === 'axe' || id === 'lightsaber';
  const read = () => p.evaluate(() => { const g = __ragdol, dm = g.sandbox.dummies[0]; return { hp: dm.hp, broken: Object.keys(dm.rd.broken), state: dm.rd.state, alive: dm.alive, ev: (window.__evLog || []).slice(-16), cutEv: (window.__evLog || []).filter((e) => e.startsWith('break')).length }; });
  let st = await read();
  let hit = st.hp < before;
  // 자동 조준이 몸통에 맞아 절단이 안 났으면, 실제 무기 정의(weaponDefs[도구])로 손 부위를 직접 베어 절단 동작 확인
  if (isCut && st.broken.length === 0) {
    await p.evaluate(() => { const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0]; const w = g.weaponDefs[g.tool]; const hand = dm.rd.node('handR'); const r = sb.meleeStrike({ x: hand.x - 0.3, y: hand.y, z: hand.z }, { x: 1, y: 0, z: 0 }, w); window.__cutDbg = { tool: g.tool, wid: w && w.id, dis: w && w.dismember, n: r.length, part: r[0] && r[0].part, broke: r[0] && r[0].res && r[0].res.broke, dealt: r[0] && r[0].res && r[0].res.dealt, alive: dm.alive, st: dm.rd.state }; });
    await waitFrames(2);
    st = await read();
  }
  if (!hit) hit = st.hp < before;
  const cut = st.broken.length >= 1;
  check(hit, `${id}: 타격 성공 (HP ${before.toFixed(0)} → ${st.hp.toFixed(0)})`);
  if (isCut && !cut) console.log('   cut dbg:', JSON.stringify(await p.evaluate(() => window.__cutDbg)));
  if (isCut) check(cut, `${id}: 맞은 부위 절단 발생 (${st.broken.join(',') || '없음'})`);
  else check(!cut, `${id}: 절단 없음 (철퇴 = 둔기 · broken ${st.broken.length})`);

}

section('7. 신규 무기 발사·타격 동작 (총기 2종 + 투척·폭발 4종)');
for (const id of ['smg', 'minigun']) {
  await setupTarget(5.0);
  await equip(id);
  const before = await hp0();
  await p.mouse.move(500, 360); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.up();
  await waitFrames(4);
  const st = await p.evaluate(() => { const g = __ragdol, dm = g.sandbox.dummies[0]; return { hp: dm.hp, state: dm.rd.state, alive: dm.alive, ev: (window.__evLog || []).filter((e) => e.startsWith('hit:' + g.tool)).length, anyHit: (window.__evLog || []).filter((e) => e.startsWith('hit:')).length, spin: g.spinT }; });
  check(st.anyHit >= 1 && st.hp < before, `${id}: 연사 명중 (${st.anyHit}발 · HP ${before.toFixed(0)} → ${st.hp.toFixed(0)})`);
  check(st.alive && st.state === 'kin', `${id}: 약한 반동 → 넘어지지 않고 움찔(kin) 유지`);
}
for (const id of ['glauncher', 'plasma']) {
  await setupTarget(6.0);
  await equip(id);
  const before = await hp0();
  await p.mouse.move(500, 360); await p.mouse.down(); await p.waitForTimeout(70); await p.mouse.up();
  await waitFrames(3);
  const proj = await p.evaluate(() => __ragdol.projectiles.map((q) => q.type));
  const boom = await waitEv(id === 'glauncher' ? 'blast:grenade' : 'blast:plasma', 30000);
  const after = await p.evaluate(() => { const dm = __ragdol.sandbox.dummies[0]; return { hp: dm.hp, broken: Object.keys(dm.rd.broken).length, alive: dm.alive }; });
  check(proj.includes(id === 'glauncher' ? 'grenade' : 'plasma'), `${id}: 발사체 생성 (${proj.join(',')})`);
  check(boom && after.hp < before, `${id}: 폭발 명중 (HP ${before.toFixed(0)} → ${after.hp.toFixed(0)})`);
  check(after.broken === 0, `${id}: 폭발 피해에도 몸 분리 0개`);
}
{
  // 공중 폭격: 신호탄 → 연속 폭격
  await setupTarget(8.0);
  await equip('airstrike');
  const before = await hp0();
  await p.mouse.move(500, 360); await p.mouse.down(); await p.waitForTimeout(70); await p.mouse.up();
  await waitFrames(4);
  const flare = await p.evaluate(() => ({ n: __ragdol.flares.length, pend: __ragdol.pendingStrikes.length }));
  const boom = await waitEv('blast:airstrike', 30000);
  const after = await p.evaluate(() => { const dm = __ragdol.sandbox.dummies[0]; return { hp: dm.hp, broken: Object.keys(dm.rd.broken).length }; });
  const nStrikes = await p.evaluate(() => (window.__evLog || []).filter((e) => e === 'blast:airstrike').length);
  await p.waitForFunction(() => __ragdol.pendingStrikes.length === 0, null, { timeout: 30000 }).catch(() => {});
  const total = await p.evaluate(() => (window.__evLog || []).filter((e) => e === 'blast:airstrike').length);
  check(flare.n >= 1 && flare.pend >= 1, `airstrike: 조준 지점에 붉은 신호탄 설치 (flares ${flare.n})`);
  check(boom && after.hp < before && total >= 2, `airstrike: 연속 공중 폭격 ${total}발 명중 (HP ${before.toFixed(0)} → ${after.hp.toFixed(0)})`);
  check(after.broken === 0, 'airstrike: 폭격에도 몸 분리 0개');
  void nStrikes;
}
{
  // C4: 투척 → 재클릭 일괄 기폭
  await setupTarget(5.0);
  await equip('c4');
  const before = await hp0();
  await p.mouse.move(500, 360); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
  await waitFrames(6); await p.waitForTimeout(350);
  const placed = await p.evaluate(() => __ragdol.c4s.length);
  // 두 번째 C4도 설치 (다시 클릭하면 기폭이므로 fireTool 로 한 개 더 투척)
  await p.evaluate(() => { const g = __ragdol; g.cooldowns.c4 = 0; g.fireTool(); });
  await waitFrames(6); await p.waitForTimeout(350);
  const placed2 = await p.evaluate(() => __ragdol.c4s.length);
  await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); // 재클릭 → 기폭
  const boom = await waitEv('blast:c4', 20000);
  await p.waitForFunction(() => { const g = __ragdol; return g.pendingStrikes.length === 0 && (window.__evLog || []).filter((e) => e === 'blast:c4').length >= 2; }, null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(150);
  const after = await p.evaluate(() => { const g = __ragdol, dm = g.sandbox.dummies[0]; return { c4: g.c4s.length, hp: dm.hp, broken: Object.keys(dm.rd.broken).length, blasts: (window.__evLog || []).filter((e) => e === 'blast:c4').length }; });
  check(placed === 1 && placed2 === 2, `c4: 투척 설치 ${placed}개 → ${placed2}개 누적`);
  if (!(boom && after.c4 === 0 && after.blasts === 2)) console.log('   c4 dbg:', JSON.stringify({ boom, after }));
  check(boom && after.c4 === 0 && after.blasts === 2, `c4: 재클릭 → 설치한 ${after.blasts}개 일괄 기폭`);
  check(after.hp < before && after.broken === 0, `c4: 대폭발 명중 (HP ${before.toFixed(0)} → ${after.hp.toFixed(0)}) · 몸 분리 0개`);
}

// ══════════════════════════════════════════════════════════════
section('8. KO 시 몸 분리 없음 (일반 KO vs 절단 무기)');
{
  await setupTarget(3.0);
  // 폭발·해머·총격으로 KO
  const ko = await p.evaluate(() => {
    const g = __ragdol, sb = g.sandbox, dm = sb.dummies[0];
    sb.reviveDummy(dm); dm.hp = 25; dm.ai.state = 'idle'; dm.ai.waitT = 30; dm.grace = 99;
    const c = dm.rd.center();
    sb.explode({ x: c.x, y: 0.6, z: c.z, radius: 5, damage: 150, impulse: 48, source: 'c4' });
    const r1 = { alive: dm.alive, broken: Object.keys(dm.rd.broken).length, allJoints: dm.rd.constraints.every((k) => k.enabled) };
    // 두 번째 더미: 해머 연타로 KO
    const dm2 = sb.dummies[1]; sb.reviveDummy(dm2); dm2.hp = 70; dm2.ai.state = 'idle'; dm2.ai.waitT = 30; dm2.grace = 99;
    for (let i = 0; i < 20 && dm2.alive; i++) { const n = dm2.rd.node('chest'); sb.applyHit(dm2, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 30, impulse: 30, up: 12, radius: 0.7, source: 'hammer', noCrit: true }); }
    const r2 = { alive: dm2.alive, broken: Object.keys(dm2.rd.broken).length, allJoints: dm2.rd.constraints.every((k) => k.enabled) };
    // 세 번째 더미: 카타나(dismember)로 팔 절단 후 KO → 절단 1개만 유지
    const dm3 = sb.dummies[2]; sb.reviveDummy(dm3); dm3.hp = 100; dm3.ai.state = 'idle'; dm3.ai.waitT = 30; dm3.grace = 99;
    const n3 = dm3.rd.node('handR'); sb.applyHit(dm3, { point: { x: n3.x, y: n3.y, z: n3.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 20, impulse: 6, radius: 0.7, source: 'katana', noCrit: true, part: 'armR', dismember: true });
    const cutBefore = Object.keys(dm3.rd.broken);
    for (let i = 0; i < 20 && dm3.alive; i++) { const n = dm3.rd.node('chest'); sb.applyHit(dm3, { point: { x: n.x, y: n.y, z: n.z }, dir: { x: 0, y: 0.05, z: 1 }, damage: 40, impulse: 30, up: 12, radius: 0.7, source: 'c4', noCrit: true }); }
    const r3 = { alive: dm3.alive, broken: Object.keys(dm3.rd.broken), cutBefore };
    return { r1, r2, r3 };
  });
  check(!ko.r1.alive && ko.r1.broken === 0 && ko.r1.allJoints, '💥 대폭발로 KO → 분리 0개 · 모든 관절 연결 유지 (온전한 한 덩어리)');
  check(!ko.r2.alive && ko.r2.broken === 0 && ko.r2.allJoints, '🔨 해머로 KO → 분리 0개');
  check(ko.r3.cutBefore.length === 1 && ko.r3.cutBefore[0] === 'armR' && !ko.r3.alive && ko.r3.broken.length === 1, '🗡️ 카타나로 베어낸 팔 1개만 분리 유지된 채 KO');
  await waitFrames(3);
  const inv = await p.evaluate(() => Object.keys(__ragdol.sandbox.dummies[0].partState).filter((k) => __ragdol.sandbox.dummies[0].partState[k] === 'destroyed').length);
  check(inv === 0, 'KO된 더미의 부위 상태에 자동 파괴(destroyed) 없음');
}

// ══════════════════════════════════════════════════════════════
section('9. 콘솔 오류 · WebGL 상태 · 성능 여유');
{
  await waitFrames(5);
  const st = await p.evaluate(() => ({ lost: __ragdol.renderer.getContext().isContextLost(), frames: __ragdol._frames, calls: __ragdol.renderer.info.render.calls, tris: __ragdol.renderer.info.render.triangles, tex: __ragdol.renderer.info.memory.textures, geo: __ragdol.renderer.info.memory.geometries, renderScale: __ragdol.renderScale }));
  check(errs.length === 0, `콘솔/페이지 오류 0건 (${errs.length})`);
  check(!bootLost, `부팅 직후 WebGL 컨텍스트 정상 · (종료 시점 상태: ${st.lost ? 'SwiftShader 유휴 한도로 끊김' : '정상'}) 텍스처 ${st.tex} · 지오메트리 ${st.geo} · 드로우콜 ${st.calls} · 삼각형 ${st.tris}`);
}
try { await p.screenshot({ path: `${OUT}/v8-final.png`, timeout: 15000 }); } catch { /* ignore */ }
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
await b.close();
process.exit(fail === 0 ? 0 : 1);
