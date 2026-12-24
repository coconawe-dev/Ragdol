// ui.js — HUD, 도구 바, 상점/방/더미 시트, 구매 모달, 데미지 팝업, KO 배너
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_IDS, SKINS, SKIN_IDS, STAGES, STAGE_IDS,
  comboMult, PART_LABEL,
} from './config.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      coin: $('coin-val'), kill: $('kill-val'),
      hpFill: $('hp-fill'), hpText: $('hp-text'), hpFreeze: $('hp-freeze'), hpBurn: $('hp-burn'), hpWrap: $('hp-wrap'),
      dummyName: $('dummy-name'),
      stageBtn: $('stage-btn'), stageEmoji: $('stage-emoji'), stageName: $('stage-name'),
      toolbar: $('toolbar'), combo: $('combo-badge'), comboNum: $('combo-num'), comboMult: $('combo-mult'),
      ko: $('ko-banner'), koSub: $('ko-sub'), hint: $('hint'), popups: $('popups'),
      flash: $('flash'), sheet: $('sheet'), sheetBack: $('sheet-back'), sheetBody: $('sheet-body'),
      sheetStats: $('sheet-stats'), sheetClose: $('sheet-close'),
      modalBack: $('modal-back'), modalIcon: $('modal-icon'), modalTitle: $('modal-title'),
      modalDesc: $('modal-desc'), modalPrice: $('modal-price'), modalOk: $('modal-ok'), modalCancel: $('modal-cancel'),
      btnShop: $('btn-shop'), btnReset: $('btn-reset'), btnMute: $('btn-mute'),
      loading: $('loading'), camPad: $('cam-pad'),
    };
    this.shopTab = 'weapons';
    this._koTimer = 0; this._flashA = 0; this._flashCol = '255,255,255';
    this._hintTimer = 0;
    this._last = {};
    this._modalCtx = null;
    this._comboPop = 0;
    this.buildToolbar();
    this.bind();
    this.refreshAll();
  }

  bind() {
    const g = this.game;
    this.el.btnShop.addEventListener('click', () => { g.audio.ensure(); g.audio.uiOpen(); this.openShop(); });
    this.el.btnReset.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.resetDummy(); });
    this.el.btnMute.addEventListener('click', () => { g.toggleMute(); });
    this.el.stageBtn.addEventListener('click', () => { g.audio.ensure(); g.audio.uiOpen(); this.openShop('stages'); });
    this.el.sheetClose.addEventListener('click', () => { g.audio.uiClose(); this.closeSheet(); });
    this.el.sheetBack.addEventListener('click', () => { g.audio.uiClose(); this.closeSheet(); });
    this.el.modalCancel.addEventListener('click', () => { g.audio.click(); this.closeModal(); });
    this.el.modalBack.addEventListener('click', (e) => { if (e.target === this.el.modalBack) this.closeModal(); });
    this.el.modalOk.addEventListener('click', () => this.confirmModal());
    // 상점 탭
    for (const b of this.el.sheet.querySelectorAll('.tabs button')) {
      b.addEventListener('click', () => { g.audio.click(); this.shopTab = b.dataset.tab; this.renderSheet(); });
    }
    // 카메라 패드
    this.el.camPad.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      g.audio.ensure(); g.audio.click();
      const k = b.dataset.cam;
      if (k === 'left') g.orbitBy(-0.45, 0);
      else if (k === 'right') g.orbitBy(0.45, 0);
      else if (k === 'in') g.zoomBy(-1.1);
      else if (k === 'out') g.zoomBy(1.1);
    });
    // 툴바 클릭
    this.el.toolbar.addEventListener('click', (e) => {
      const b = e.target.closest('.tool'); if (!b) return;
      g.audio.ensure();
      g.selectTool(b.dataset.id);
    });
    // 시트 안의 클릭은 위임 처리
    this.el.sheetBody.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      g.audio.ensure();
      const act = b.dataset.act, id = b.dataset.id;
      if (act === 'weapon') this.clickWeapon(id);
      else if (act === 'skin') this.clickSkin(id);
      else if (act === 'stage') this.clickStage(id);
    });
  }

  // ── 툴바 ────────────────────────────────────────────────────
  buildToolbar() {
    this.el.toolbar.innerHTML = WEAPONS.map((w) => `
      <button class="tool" data-id="${w.id}" aria-label="${esc(w.name)}">
        <span class="t-emoji">${w.emoji}</span>
        <span class="t-name">${esc(w.short)}</span>
        <span class="t-tag"></span>
        <span class="t-cd"></span>
      </button>`).join('');
    this._toolEls = {};
    for (const b of this.el.toolbar.querySelectorAll('.tool')) this._toolEls[b.dataset.id] = b;
  }

  refreshToolbar() {
    const save = this.game.sandbox.save;
    for (const w of WEAPONS) {
      const el = this._toolEls[w.id];
      const owned = save.unlocked.includes(w.id);
      el.classList.toggle('active', this.game.tool === w.id);
      el.classList.toggle('locked', !owned);
      el.classList.toggle('poor', !owned && save.coins < w.price);
      const tag = el.querySelector('.t-tag');
      tag.textContent = owned ? '' : `🔒 ${w.price}`;
    }
  }

  // ── HUD ─────────────────────────────────────────────────────
  refreshAll() {
    const g = this.game;
    const save = g.sandbox.save;
    this.el.coin.textContent = save.coins.toLocaleString('ko-KR');
    this.el.kill.textContent = save.kills.toLocaleString('ko-KR');
    this.el.btnMute.textContent = save.mute ? '🔇' : '🔊';
    this.el.btnMute.classList.toggle('off', save.mute);
    this.el.stageEmoji.textContent = g.sandbox.stage.emoji;
    this.el.stageName.textContent = g.sandbox.stage.name;
    this.el.dummyName.textContent = `${g.sandbox.skin.emoji} ${g.sandbox.skin.name}`;
    this.refreshToolbar();
    this.updateHp(true);
  }

  updateHp(force = false) {
    const dm = this.game.sandbox.dummy;
    const hp = Math.max(0, dm.hp), max = dm.maxHp;
    const pct = Math.round((hp / max) * 1000) / 10;
    if (force || this._last.hp !== pct) {
      this._last.hp = pct;
      this.el.hpFill.style.width = `${pct}%`;
      this.el.hpText.textContent = `${Math.ceil(hp)} / ${max}`;
      this.el.hpFill.classList.toggle('low', hp / max < 0.3);
      this.el.hpFill.classList.toggle('mid', hp / max >= 0.3 && hp / max < 0.6);
      this.el.hpWrap.classList.toggle('dead', !dm.alive);
    }
    const fz = Math.round(dm.frozen ? 100 : Math.min(100, dm.freeze * 100));
    if (force || this._last.fz !== fz) { this._last.fz = fz; this.el.hpFreeze.style.width = `${fz}%`; }
    const bu = dm.burning > 0 ? 100 : 0;
    if (force || this._last.bu !== bu) { this._last.bu = bu; this.el.hpBurn.style.width = `${bu}%`; }
  }

  update(dt) {
    const g = this.game, sb = g.sandbox;
    // 코인/처치
    if (this._last.coins !== sb.save.coins) { this._last.coins = sb.save.coins; this.el.coin.textContent = sb.save.coins.toLocaleString('ko-KR'); this.refreshToolbar(); }
    if (this._last.kills !== sb.save.kills) { this._last.kills = sb.save.kills; this.el.kill.textContent = sb.save.kills.toLocaleString('ko-KR'); }
    this.updateHp();
    // 콤보 배지
    const combo = sb.combo;
    if (combo >= 2) {
      this.el.combo.classList.remove('hidden');
      const mult = comboMult(combo);
      this.el.comboNum.textContent = `${combo} 콤보`;
      this.el.comboMult.textContent = `데미지 · 코인 ×${mult.toFixed(mult % 1 ? 2 : 0)}`;
      this.el.combo.classList.toggle('hot', combo >= 10);
      if (this._last.combo !== combo) {
        this._last.combo = combo;
        this.el.combo.classList.remove('bump'); void this.el.combo.offsetWidth; this.el.combo.classList.add('bump');
      }
      const left = Math.max(0, Math.min(1, sb.comboTimer / 2.4));
      this.el.combo.style.setProperty('--left', `${Math.round(left * 100)}%`);
    } else if (this._last.comboShown) {
      this.el.combo.classList.add('hidden');
    }
    this._last.comboShown = combo >= 2;

    // 팝업 페이드
    const now = performance.now();
    const popups = this.el.popups.children;
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      const t = now - (+p.dataset.t0);
      const life = +p.dataset.life;
      if (t >= life) p.remove();
    }
    // KO 배너
    if (this._koTimer > 0) {
      this._koTimer -= dt;
      if (this._koTimer <= 0) this.el.ko.classList.add('hidden');
    }
    // 화면 플래시
    if (this._flashA > 0) {
      this._flashA = Math.max(0, this._flashA - dt * 2.8);
      this.el.flash.style.opacity = this._flashA.toFixed(3);
    }
    // 힌트
    if (this._hintTimer > 0) { this._hintTimer -= dt; if (this._hintTimer <= 0) this.el.hint.classList.add('hidden'); }
    // 쿨다운 표시
    for (const id of WEAPON_IDS) {
      const el = this._toolEls[id];
      const cd = g.cooldowns[id] || 0;
      const w = WEAPON_BY_ID[id];
      const frac = cd > 0 && w.cooldown > 0 ? Math.min(1, cd / w.cooldown) : 0;
      const key = Math.round(frac * 20);
      if (this._last['cd_' + id] !== key) {
        this._last['cd_' + id] = key;
        el.style.setProperty('--cd', `${Math.round(frac * 100)}%`);
        el.classList.toggle('cooling', frac > 0);
      }
    }
  }

  flashOverlay(color = '255,255,255', alpha = 0.35) {
    this._flashCol = color; this._flashA = Math.max(this._flashA, alpha);
    this.el.flash.style.background = `radial-gradient(circle at 50% 55%, rgba(${color},1) 0%, rgba(${color},0.55) 45%, rgba(${color},0) 85%)`;
    this.el.flash.style.opacity = this._flashA.toFixed(3);
  }

  // ── 데미지 팝업 ─────────────────────────────────────────────
  screenPos(x, y, z) {
    const g = this.game;
    const canvas = g.canvas;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    g._pv.set(x, y, z).project(g.camera);
    return { x: (g._pv.x * 0.5 + 0.5) * w, y: (-g._pv.y * 0.5 + 0.5) * h, behind: g._pv.z > 1 };
  }

  popupWorld(x, y, z, text, kind = 'dmg', opts = {}) {
    const s = this.screenPos(x, y, z);
    if (s.behind) return;
    const el = document.createElement('div');
    el.className = `pop pop-${kind}`;
    el.textContent = text;
    const jx = (Math.random() - 0.5) * 44 + (opts.dx || 0);
    el.style.left = `${s.x + jx}px`;
    el.style.top = `${s.y}px`;
    if (opts.size) el.style.fontSize = `${opts.size}px`;
    el.dataset.t0 = performance.now();
    el.dataset.life = opts.life || 950;
    this.el.popups.appendChild(el);
    // 최대 40개 유지
    while (this.el.popups.children.length > 40) this.el.popups.firstChild.remove();
  }

  popupScreen(x, y, text, kind = 'dmg', opts = {}) {
    const el = document.createElement('div');
    el.className = `pop pop-${kind}`;
    el.textContent = text;
    el.style.left = `${x + (Math.random() - 0.5) * 30}px`;
    el.style.top = `${y}px`;
    el.dataset.t0 = performance.now();
    el.dataset.life = opts.life || 1100;
    this.el.popups.appendChild(el);
  }

  damage(x, y, z, amount, { crit = false, part = null, source = '' } = {}) {
    const v = amount >= 100 ? amount.toFixed(0) : amount >= 10 ? Math.round(amount) : amount.toFixed(1).replace(/\.0$/, '');
    if (crit) {
      this.popupWorld(x, y, z, `${v}!`, 'crit', { life: 1150 });
      if (Math.random() < 0.45) this.popupWorld(x, y + 0.15, z, '치명타!', 'critTag', { life: 900, dx: 26 });
    } else {
      this.popupWorld(x, y, z, `${v}`, 'dmg');
    }
  }

  coinPopup(x, y, z, amount) {
    if (amount >= 1) this.popupWorld(x, y + 0.25, z, `+${amount}🪙`, 'coin', { life: 900 });
  }

  infoPopup(x, y, z, text, kind = 'info') {
    this.popupWorld(x, y, z, text, kind, { life: 1300 });
  }

  // ── KO 배너 / 힌트 ──────────────────────────────────────────
  koBanner({ reward = 0, combo = 0, comboMult: mult = 1 } = {}) {
    this.el.ko.classList.remove('hidden');
    this.el.ko.classList.remove('show'); void this.el.ko.offsetWidth; this.el.ko.classList.add('show');
    const parts = [`+${reward}🪙 획득!`];
    if (combo >= 3) parts.push(`${combo} 콤보 ×${mult.toFixed(2).replace(/\.?0+$/, '')}`);
    this.el.koSub.textContent = parts.join('  ·  ');
    this._koTimer = 2.4;
  }

  hint(text, secs = 4.5) {
    this.el.hint.textContent = text;
    this.el.hint.classList.remove('hidden');
    this.el.hint.classList.remove('show'); void this.el.hint.offsetWidth; this.el.hint.classList.add('show');
    this._hintTimer = secs;
  }

  toast(text) { this.hint(text, 2.2); }

  // ── 상점 시트 ───────────────────────────────────────────────
  openShop(tab) {
    if (tab) this.shopTab = tab;
    this.el.sheet.classList.remove('hidden');
    this.el.sheetBack.classList.remove('hidden');
    this.el.sheet.classList.remove('show'); void this.el.sheet.offsetWidth; this.el.sheet.classList.add('show');
    this.renderSheet();
  }
  closeSheet() {
    this.el.sheet.classList.add('hidden');
    this.el.sheetBack.classList.add('hidden');
  }
  get sheetOpen() { return !this.el.sheet.classList.contains('hidden'); }

  renderSheet() {
    const g = this.game, save = g.sandbox.save;
    for (const b of this.el.sheet.querySelectorAll('.tabs button')) b.classList.toggle('active', b.dataset.tab === this.shopTab);
    let html = '';
    if (this.shopTab === 'weapons') {
      html = `<div class="card-grid">` + WEAPONS.map((w) => {
        const owned = save.unlocked.includes(w.id);
        const active = g.tool === w.id;
        const afford = save.coins >= w.price;
        const tag = !owned
          ? `<button class="card-btn ${afford ? 'buy' : 'poor'}" data-act="weapon" data-id="${w.id}">${afford ? `🪙 ${w.price} 해금` : `🔒 ${w.price} (부족)`}</button>`
          : active ? `<button class="card-btn active" data-act="weapon" data-id="${w.id}">✔ 장착 중</button>`
            : `<button class="card-btn owned" data-act="weapon" data-id="${w.id}">장착하기</button>`;
        return `<div class="card ${owned ? 'owned' : 'locked'} ${active ? 'active' : ''} ${w.kind === 'beam' ? 'beam' : ''}">
          <div class="card-emoji">${w.emoji}</div>
          <div class="card-main"><div class="card-name">${esc(w.name)}</div><div class="card-desc">${esc(w.desc)}</div></div>
          ${tag}
        </div>`;
      }).join('') + `</div>`;
    } else if (this.shopTab === 'skins') {
      html = `<div class="card-grid">` + SKIN_IDS.map((id) => {
        const s = SKINS[id];
        const owned = save.skinsUnlocked.includes(id);
        const active = save.skin === id;
        const afford = save.coins >= s.price;
        const tag = !owned
          ? `<button class="card-btn ${afford ? 'buy' : 'poor'}" data-act="skin" data-id="${id}">${afford ? `🪙 ${s.price} 해금` : `🔒 ${s.price} (부족)`}</button>`
          : active ? `<button class="card-btn active" data-act="skin" data-id="${id}">✔ 사용 중</button>`
            : `<button class="card-btn owned" data-act="skin" data-id="${id}">선택하기</button>`;
        return `<div class="card ${owned ? 'owned' : 'locked'} ${active ? 'active' : ''}">
          <div class="card-emoji">${s.emoji}</div>
          <div class="card-main"><div class="card-name">${esc(s.name)} <small>❤️ ${s.hp} · 🪙 ×${s.coinMult}</small></div><div class="card-desc">${esc(s.desc)}</div></div>
          ${tag}
        </div>`;
      }).join('') + `</div>`;
    } else {
      html = `<div class="card-grid">` + STAGE_IDS.map((id) => {
        const st = STAGES[id];
        const active = save.stage === id;
        return `<div class="card owned ${active ? 'active' : ''} stage-card">
          <div class="card-emoji">${st.emoji}</div>
          <div class="card-main"><div class="card-name">${esc(st.name)} <small>중력 ${st.gravity === 18 ? '표준' : '저중력 ×0.3'}</small></div><div class="card-desc">${esc(st.desc)}</div></div>
          <button class="card-btn ${active ? 'active' : 'owned'}" data-act="stage" data-id="${id}">${active ? '✔ 현재 방' : '이 방으로'}</button>
        </div>`;
      }).join('') + `</div>`;
    }
    this.el.sheetBody.innerHTML = html;
    const save2 = g.sandbox.save;
    this.el.sheetStats.innerHTML = `<span>💀 처치 <b>${save2.kills.toLocaleString('ko-KR')}</b></span><span>💥 총 데미지 <b>${save2.totalDamage.toLocaleString('ko-KR')}</b></span><span>🔥 최고 콤보 <b>${save2.bestCombo}</b></span><span>🪙 <b>${save2.coins.toLocaleString('ko-KR')}</b></span>`;
  }

  // ── 구매 모달 ───────────────────────────────────────────────
  openBuyModal(kind, id) {
    const g = this.game, save = g.sandbox.save;
    const item = kind === 'weapon' ? WEAPON_BY_ID[id] : SKINS[id];
    if (!item) return;
    this._modalCtx = { kind, id };
    this.el.modalIcon.textContent = item.emoji;
    this.el.modalTitle.textContent = item.name;
    this.el.modalDesc.textContent = item.desc + (kind === 'skin' ? ` · ❤️ ${item.hp} · 🪙 ×${item.coinMult}` : '');
    const afford = save.coins >= item.price;
    this.el.modalPrice.innerHTML = afford ? `가격 <b>🪙 ${item.price}</b> <small>(보유 ${save.coins})</small>` : `가격 <b>🪙 ${item.price}</b> <small class="poor">코인이 ${item.price - save.coins} 부족해요</small>`;
    this.el.modalOk.disabled = !afford;
    this.el.modalOk.textContent = afford ? `🪙 ${item.price} 해금하기` : '코인 부족';
    this.el.modalBack.classList.remove('hidden');
    this.el.modalBack.classList.remove('show'); void this.el.modalBack.offsetWidth; this.el.modalBack.classList.add('show');
  }
  closeModal() { this.el.modalBack.classList.add('hidden'); this._modalCtx = null; }

  confirmModal() {
    const ctx = this._modalCtx; if (!ctx) return;
    const g = this.game, a = g.audio;
    if (ctx.kind === 'weapon') {
      const res = g.buyWeapon(ctx.id);
      if (res.ok) { a.buy(); this.closeModal(); this.refreshAll(); if (this.sheetOpen) this.renderSheet(); g.selectTool(ctx.id); }
      else { a.deny(); this.renderSheet(); this.closeModal(); }
    } else if (ctx.kind === 'skin') {
      const res = g.buySkin(ctx.id);
      if (res.ok) { a.buy(); this.closeModal(); g.equipSkin(ctx.id); this.refreshAll(); if (this.sheetOpen) this.renderSheet(); }
      else { a.deny(); this.closeModal(); }
    }
  }

  clickWeapon(id) {
    const g = this.game, save = g.sandbox.save;
    const w = WEAPON_BY_ID[id];
    if (!save.unlocked.includes(id)) {
      g.audio.click();
      if (save.coins >= w.price) this.openBuyModal('weapon', id);
      else { g.audio.deny(); this.toast(`🪙 코인이 ${w.price - save.coins} 부족해요! 더미를 부숴서 모으세요`); }
      return;
    }
    g.audio.equip();
    g.selectTool(id);
    this.closeSheet();
  }

  clickSkin(id) {
    const g = this.game, save = g.sandbox.save;
    const s = SKINS[id];
    if (!save.skinsUnlocked.includes(id)) {
      g.audio.click();
      if (save.coins >= s.price) this.openBuyModal('skin', id);
      else { g.audio.deny(); this.toast(`🪙 코인이 ${s.price - save.coins} 부족해요!`); }
      return;
    }
    g.audio.equip();
    g.equipSkin(id);
    this.refreshAll();
    this.renderSheet();
    this.toast(`${s.emoji} ${s.name} 투입 준비 완료!`);
  }

  clickStage(id) {
    const g = this.game;
    g.audio.equip();
    g.switchStage(id);
    this.refreshAll();
    this.closeSheet();
    this.toast(`${STAGES[id].emoji} ${STAGES[id].name}으로 이동!`);
  }
}
