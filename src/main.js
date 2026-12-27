import { Game } from './game.js?v=14';
import { UI } from './ui.js?v=14';

// iOS/iPadOS Safari 두 손가락/두 번 탭 확대·축소 방지 (게임 조작은 pointer 이벤트로 그대로 동작)
function installTouchGuards() {
  const doc = document;
  // 1) Safari 핀치(제스처) 이벤트 차단
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) {
    doc.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }
  // 2) 두 번 탭(더블탭) 확대 차단
  doc.addEventListener('dblclick', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // 3) 두 손가락 이상 touchmove 핀치 차단 — 게임 카메라/조이스틱 멀티터치는 pointer 이벤트로 계속 동작
  doc.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length >= 2 && e.cancelable) e.preventDefault();
  }, { passive: false });
  // 4) 빠른 연속 touchend(350ms 이내) 더블탭 차단 — 버튼·슬롯·입력칸·시트 스크롤 등 UI 조작은 그대로
  let lastTapAt = 0, lastTapPos = null;
  const interactiveTap = (target) => !!(target && target.closest && target.closest(
    'button, a, input, textarea, select, label, .icon-btn, .card-btn, [data-act], [data-slot], #sheet-body, #event-menu, #settings, #slot-modal, #modal, #joystick, #btn-attack, #btn-jump, #btn-aim, #cam-pad, #skin-modal, .skin-swatch, .skin-style-btn, #btn-giant, #btn-drop, #btn-skin-open, #set-brawl, #ut-panel'
  ));
  doc.addEventListener('touchend', (e) => {
    const touch = (e.changedTouches && e.changedTouches[0]) || null;
    const now = Date.now();
    const near = !lastTapPos || !touch || (Math.abs(touch.clientX - lastTapPos.x) < 46 && Math.abs(touch.clientY - lastTapPos.y) < 46);
    const isDouble = now - lastTapAt < 350 && near;
    if (isDouble && !interactiveTap(e.target) && e.cancelable) e.preventDefault();
    lastTapAt = now;
    lastTapPos = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }, { passive: false });
  // 5) 길게 눌러 텍스트 선택/콜아웃 방지 (입력칸 예외는 CSS에서 처리)
  doc.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
  });
}
installTouchGuards();

const canvas = document.getElementById('scene');
try {
  const game = new Game(canvas);
  const ui = new UI(game);
  game.ui = ui;
  ui.refreshAll();
  window.__ragdol = game;
  canvas.addEventListener('webglcontextlost', () => {
    window.__ctxLost = {
      frames: game._frames, time: game.time, tool: game.tool,
      ev: (window.__evLog || []).slice(-25).join(','),
      proj: game.projectiles.map((p) => p.type).join(','),
      dyn: game.dynamites.length, met: game.meteors.length, bh: !!game.blackhole, torn: !!game.tornado,
    };
  }, true);
  window.__ui = ui;
  game.start();
  // iOS/iPadOS Safari 첫 터치 언락: pointerdown·pointerup·touchend·click·keydown 모두에서
  // AudioContext 를 생성/재개하고 1샘플 무음 버퍼로 파이프라인을 깨운다 (언락되면 자동 정리, 상태가 풀리면 재부착).
  game.audio.armUnlock();
  // 앱 전환·화면 잠금·통화 후 복귀 시 'interrupted'/'suspended' 상태에서 자동 재개 시도
  document.addEventListener('visibilitychange', () => { if (!document.hidden) game.audio.wake(); });
  window.addEventListener('pageshow', () => game.audio.wake());
  window.addEventListener('focus', () => game.audio.wake());
} catch (err) {
  console.error('RAGDOL boot error', err);
  const ld = document.getElementById('loading');
  if (ld) {
    const sub = ld.querySelector('.load-sub');
    if (sub) sub.textContent = '불러오기 실패: ' + (err && err.message ? err.message : err);
  }
  window.__ragdolError = String((err && err.stack) || err);
}
