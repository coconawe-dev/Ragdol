import { Game } from './game.js?v=3';
import { UI } from './ui.js?v=3';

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
