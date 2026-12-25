import { Game } from './game.js';
import { UI } from './ui.js';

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
  const unlock = () => { game.audio.ensure(); };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
} catch (err) {
  console.error('RAGDOL boot error', err);
  const ld = document.getElementById('loading');
  if (ld) {
    const sub = ld.querySelector('.load-sub');
    if (sub) sub.textContent = '불러오기 실패: ' + (err && err.message ? err.message : err);
  }
  window.__ragdolError = String((err && err.stack) || err);
}
