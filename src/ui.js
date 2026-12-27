// ui.js — HUD, 도구 바, 상점/맵/더미 시트, 구매 모달, 팝업, 말풍선, 바디 스캔 패널, 재해 메뉴
import {
  WEAPONS, WEAPON_BY_ID, WEAPON_IDS, WEAPON_CATS, SKINS, SKIN_IDS, STAGES, STAGE_IDS,
  PART_ORDER, PART_LABEL, PART_STATE_LABEL, comboMult, SLOT_COUNT, isRangedWeapon, isGunWeapon, isDroppableWeapon,
  PLAYER_SKIN_PARTS, PLAYER_SKIN_PALETTE, HAT_STYLES, defaultPlayerSkin, sanitizePlayerSkin,
  HERO_SKILL_BY_ID, UT_CHARS, UT_IDS, UT_BY_ID, UT,
} from './config.js?v=16';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SCAN_SVG = { head: 'sp-head', body: 'sp-body', armL: 'sp-armL', armR: 'sp-armR', legL: 'sp-legL', legR: 'sp-legR' };

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {
      coin: $('coin-val'), kill: $('kill-val'), alive: $('alive-val'),
      hpFill: $('hp-fill'), hpText: $('hp-text'), hpFreeze: $('hp-freeze'), hpBurn: $('hp-burn'), hpWrap: $('hp-wrap'),
      dummyName: $('dummy-name'),
      stageBtn: $('stage-btn'), stageEmoji: $('stage-emoji'), stageName: $('stage-name'),
      toolbar: $('toolbar'), combo: $('combo-badge'), comboNum: $('combo-num'), comboMult: $('combo-mult'),
      hint: $('hint'), popups: $('popups'), bubbles: $('bubbles'),
      flash: $('flash'), sheet: $('sheet'), sheetBack: $('sheet-back'), sheetBody: $('sheet-body'),
      sheetStats: $('sheet-stats'), sheetClose: $('sheet-close'),
      modalBack: $('modal-back'), modalIcon: $('modal-icon'), modalTitle: $('modal-title'),
      modalDesc: $('modal-desc'), modalPrice: $('modal-price'), modalOk: $('modal-ok'), modalCancel: $('modal-cancel'),
      slotBack: $('slot-back'), slotList: $('slot-list'), slotTitle: $('slot-title'), slotCancel: $('slot-cancel'),
      settingsBack: $('settings-back'), settings: $('settings'), btnSettings: $('btn-settings'),
      settingsClose: $('settings-close'), setNumbers: $('set-numbers'), setWanted: $('set-wanted'), setParkWanted: $('set-park-wanted'), setBrawl: $('set-brawl'), setCombo: $('set-combo'), setCompact: $('set-compact'),
      btnGiant: $('btn-giant'), btnDrop: $('btn-drop'), btnSkinOpen: $('btn-skin-open'),
      skinBack: $('skin-back'), skinModal: $('skin-modal'), skinBody: $('skin-body'), skinReset: $('skin-reset'), skinClose: $('skin-close'), skinDone: $('skin-done'),
      wantedWrap: $('wanted-wrap'), wantedStars: $('wanted-stars'), wantedNum: $('wanted-num'),
      keyPill: $('key-pill'), keyVal: $('key-val'),
      interactBtn: $('btn-interact'), interactLabel: $('interact-label'),
      aimBtn: $('btn-aim'),
      btnShop: $('btn-shop'), btnReset: $('btn-reset'), btnMute: $('btn-mute'), btnScan: $('btn-scan'),
      btnEvent: $('btn-event'), btnView: $('btn-view'), btnRevive: $('btn-revive'),
      eventMenu: $('event-menu'), scanPanel: $('scan-panel'), scanName: $('scan-name'), scanList: $('scan-list'), scanStatus: $('scan-status'),
      loading: $('loading'), camPad: $('cam-pad'),
      attackBtn: $('btn-attack'), attackEmoji: $('attack-emoji'), attackLabel: $('attack-label'),
      jumpBtn: $('btn-jump'), jumpLabel: $('jump-label'),
      btnParty: $('btn-party'), partyBack: $('party-back'), party: $('party'), partyClose: $('party-close'),
      partyStatus: $('party-status'), partyRoom: $('party-room'), partyCode: $('party-code'), partyCopy: $('party-copy'),
      partyCount: $('party-count'), partyPlayers: $('party-players'), partyHostBtn: $('party-host'), partyJoinBtn: $('party-join'),
      partyCodeInput: $('party-code-input'), partyLeaveBtn: $('party-leave'),
      heroBar: $('hero-bar'), heroState: $('hero-state'), heroBack: $('hero-back'),
      heroFlyBtn: $('hero-fly-btn'), heroLaserBtn: $('hero-laser-btn'), heroFlyPad: $('hero-fly-pad'),
      heroSkillBtns: [...document.querySelectorAll('#hero-bar .hero-skill')],
      heroFlyUpBtn: document.querySelector('#hero-fly-pad [data-hero="heroFlyUp"]'), heroFlyDownBtn: document.querySelector('#hero-fly-pad [data-hero="heroFlyDown"]'),
      utPanel: $('ut-panel'), utToggle: $('ut-toggle'), utCount: $('ut-count'), utBody: $('ut-body'), utGrid: $('ut-grid'), utClear: $('ut-clear'),
    };
    this._utCollapsed = false;
    this._utSummonEls = [];
    this._scanSvg = {};
    for (const k of PART_ORDER) this._scanSvg[k] = $(SCAN_SVG[k]);
    this.shopTab = 'weapons';
    this._flashA = 0; this._flashCol = '255,255,255';
    this._hintTimer = 0;
    this._last = {};
    this._modalCtx = null;
    this._pickWeapon = null;
    this._scanOpen = false; this._scanT = 0;
    // v10: 초고속 연사(미니건·기관단총·돌격소총) 데미지 숫자 DOM 합산 버퍼 — 매 발마다 DOM을 만들지 않고 일정 간격으로 합쳐 한 번만 표시
    this._dmgAgg = new Map();
    this._dmgAggLast = 0;
    this.buildToolbar();
    this.buildUtPanel();
    this.bind();
    // 오디오 상태(running/interrupted/suspended)가 바뀌면 음소거 버튼 표시를 갱신한다
    this.game.audio.onStateChange = () => this.refreshMute();
    this.refreshAll();
  }

  bind() {
    // v12: 히어로 스킬 바 — 탭/홀드(눈 레이저·상승/하강) · 일반 복귀
    {
      const gl = this.game;
      if (this.el.heroBack) this.el.heroBack.addEventListener('click', (e) => { e.stopPropagation(); gl.audio.ensure(); gl.audio.click(); gl.setHeroMode(false); });
      for (const btn of this.el.heroSkillBtns) {
        const id = btn.dataset.hero;
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ } gl.heroSkillDown(id); });
        const end = (e) => { e.preventDefault(); e.stopPropagation(); gl.heroSkillUp(id); };
        btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end); btn.addEventListener('lostpointercapture', () => gl.heroSkillUp(id));
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
      }
      for (const [btn, id] of [[this.el.heroFlyUpBtn, 'heroFlyUp'], [this.el.heroFlyDownBtn, 'heroFlyDown']]) {
        if (!btn) continue;
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ } gl.heroSkillDown(id); });
        const end = (e) => { e.preventDefault(); e.stopPropagation(); gl.heroSkillUp(id); };
        btn.addEventListener('pointerup', end); btn.addEventListener('pointercancel', end); btn.addEventListener('lostpointercapture', () => gl.heroSkillUp(id));
      }
    }
    const g = this.game;
    this.el.btnShop.addEventListener('click', () => { g.audio.ensure(); g.audio.uiOpen(); this.openShop(); });
    this.el.btnReset.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.resetPark(); });
    this.el.btnRevive.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.reviveAllDummies(); });
    this.el.btnMute.addEventListener('click', () => { g.audio.ensure(); g.toggleMute(); });
    this.el.btnScan.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); this.toggleScan(); });
    this.el.btnView.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.toggleView(); });
    this.el.btnEvent.addEventListener('click', (e) => { e.stopPropagation(); g.audio.ensure(); g.audio.click(); this.toggleEventMenu(); });
    this.el.eventMenu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-ev]'); if (!b) return;
      g.audio.ensure();
      const res = g.triggerDisaster(b.dataset.ev);
      if (res.ok) { this.closeEventMenu(); this.toast(`⚡ ${b.querySelector('span').textContent} 발동!`); }
      else { g.audio.deny(); this.toast('⏳ 아직 쿨다운이에요! 잠깐만 기다려 주세요'); }
    });
    this.el.stageBtn.addEventListener('click', () => { g.audio.ensure(); g.audio.uiOpen(); this.openShop('stages'); });
    this.el.sheetClose.addEventListener('click', () => { g.audio.uiClose(); this.closeSheet(); });
    this.el.sheetBack.addEventListener('click', () => { g.audio.uiClose(); this.closeSheet(); });
    this.el.modalCancel.addEventListener('click', () => { g.audio.click(); this.closeModal(); });
    this.el.modalBack.addEventListener('click', (e) => { if (e.target === this.el.modalBack) this.closeModal(); });
    this.el.modalOk.addEventListener('click', () => this.confirmModal());
    for (const b of this.el.sheet.querySelectorAll('.tabs button')) {
      b.addEventListener('click', () => { g.audio.click(); this.shopTab = b.dataset.tab; this.renderSheet(); });
    }
    this.el.camPad.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      g.audio.ensure(); g.audio.click();
      const k = b.dataset.cam;
      if (k === 'left') g.orbitBy(-0.45, 0);
      else if (k === 'right') g.orbitBy(0.45, 0);
      else if (k === 'in') g.zoomBy(-1.1);
      else if (k === 'out') g.zoomBy(1.1);
    });
    this.el.toolbar.addEventListener('click', (e) => {
      const b = e.target.closest('.tool'); if (!b) return;
      g.audio.ensure();
      const i = Number(b.dataset.slot);
      if (!g.save.equipped[i]) { g.audio.click(); this.openShop('weapons'); this.toast(`${i + 1}번 칸이 비었어요 — 상점에서 도구를 장착해 주세요`); return; }
      g.selectSlot(i);
    });
    this.el.sheetBody.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      g.audio.ensure();
      const act = b.dataset.act, id = b.dataset.id;
      if (act === 'weapon') this.clickWeapon(id);
      else if (act === 'unequip') this.clickUnequip(Number(b.dataset.slot));
      else if (act === 'skin') this.clickSkin(id);
      else if (act === 'stage') this.clickStage(id);
    });
    // 4칸 꽉 찼을 때 슬롯 교체 모달
    this.el.slotList.addEventListener('click', (e) => {
      const b = e.target.closest('.slot-pick'); if (!b) return;
      g.audio.ensure(); this.pickSlot(Number(b.dataset.slot));
    });
    this.el.slotCancel.addEventListener('click', () => { this.closeSlotPicker(); });
    this.el.slotBack.addEventListener('click', (e) => { if (e.target === this.el.slotBack) this.closeSlotPicker(); });
    // 멀티플레이어(방)
    this.el.btnParty.addEventListener('click', (e) => { e.stopPropagation(); g.audio.ensure(); g.audio.click(); this.toggleParty(); });
    this.el.partyClose.addEventListener('click', () => { g.audio.click(); this.closeParty(); });
    this.el.partyBack.addEventListener('click', () => this.closeParty());
    this.el.partyHostBtn.addEventListener('click', () => this.clickPartyHost());
    this.el.partyJoinBtn.addEventListener('click', () => this.clickPartyJoin());
    this.el.partyCodeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.clickPartyJoin(); } });
    this.el.partyCopy.addEventListener('click', () => this.copyPartyCode());
    this.el.partyLeaveBtn.addEventListener('click', () => { g.audio.click(); g.leaveRoom(); });
    // 설정
    this.el.btnSettings.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); this.toggleSettings(); });
    this.el.settingsClose.addEventListener('click', () => { g.audio.click(); this.closeSettings(); });
    this.el.settingsBack.addEventListener('click', () => this.closeSettings());
    this.el.setNumbers.addEventListener('click', () => { g.audio.ensure(); this.toggleNumbers(); });
    if (this.el.setWanted) this.el.setWanted.addEventListener('click', () => { g.audio.ensure(); g.setWantedEnabled(!(g.save.wantedEnabled !== false)); });
    if (this.el.setParkWanted) this.el.setParkWanted.addEventListener('click', () => { g.audio.ensure(); g.setParkWantedEnabled(!(g.save.parkWantedEnabled !== false)); });
    if (this.el.setBrawl) this.el.setBrawl.addEventListener('click', () => { g.audio.ensure(); g.setDummyBrawl(!(g.save.dummyBrawl === true)); });
    if (this.el.setCombo) this.el.setCombo.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.setShowCombo(!(g.save.showCombo !== false)); });
    // v15: 버튼 작게 토글 (body.compact-buttons)
    if (this.el.setCompact) this.el.setCompact.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); g.setCompactButtons(!(g.save.compactButtons === true)); });
    // v9: 거인 소환 · 총 버리기
    if (this.el.btnGiant) this.el.btnGiant.addEventListener('click', (e) => { e.stopPropagation(); g.audio.ensure(); g.audio.click(); g.summonGiant(); });
    if (this.el.btnDrop) this.el.btnDrop.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); g.dropWeapon(); });
    // v9: 스킨 꾸미기 모달
    if (this.el.btnSkinOpen) this.el.btnSkinOpen.addEventListener('click', () => { g.audio.ensure(); g.audio.click(); this.closeSettings(); this.openSkinModal(); });
    if (this.el.skinClose) this.el.skinClose.addEventListener('click', () => { g.audio.click(); this.closeSkinModal(); });
    if (this.el.skinDone) this.el.skinDone.addEventListener('click', () => { g.audio.click(); this.closeSkinModal(); });
    if (this.el.skinBack) this.el.skinBack.addEventListener('click', (e) => { if (e.target === this.el.skinBack) this.closeSkinModal(); });
    if (this.el.skinReset) this.el.skinReset.addEventListener('click', () => { g.audio.ensure(); g.applyPlayerSkin(defaultPlayerSkin()); this.renderSkinModal(); g.audio.click(); this.toast('🎨 스킨을 기본값으로 되돌렸어요'); });
    if (this.el.skinBody) this.el.skinBody.addEventListener('click', (e) => {
      const sw = e.target.closest('[data-skin-part][data-color]');
      if (sw) {
        g.audio.ensure(); g.audio.click();
        const ps = sanitizePlayerSkin(g.save.playerSkin);
        ps[sw.dataset.skinPart] = sw.dataset.color;
        g.applyPlayerSkin(ps); this.renderSkinModal();
        return;
      }
      const st = e.target.closest('[data-hat-style]');
      if (st) {
        g.audio.ensure(); g.audio.click();
        const ps = sanitizePlayerSkin(g.save.playerSkin);
        ps.hatStyle = st.dataset.hatStyle;
        g.applyPlayerSkin(ps); this.renderSkinModal();
      }
    });
    if (this.el.interactBtn) {
      this.el.interactBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); g.interactGate(); });
    }
    // 조준(ADS) 버튼 — 원거리 총기 장착 시 표시, 누를 때마다 토글
    if (this.el.aimBtn) {
      this.el.aimBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        g.audio.ensure();
        if (!g.canAds) return;
        g.toggleAds();
        g.audio.click();
        this.refreshAimButton();
      });
    }
  }

  // ── v13: 💛 언더테일 소환 패널 (12종 버튼 + 전체 제거 + 접기/펼치기) ──────────
  buildUtPanel() {
    const grid = this.el.utGrid; if (!grid) return;
    grid.innerHTML = UT_CHARS.map((c) => `<button class="ut-summon" data-ut="${c.id}" style="--utc:${c.color}" aria-label="${esc(c.name)} 소환" aria-pressed="false" title="${esc(c.name)} · ${esc(c.skill.name)} — ${esc(c.skill.desc)}"><b>${c.emoji}</b><span>${esc(c.name)}</span><em class="ut-n"></em></button>`).join('');
    this._utSummonEls = [...grid.querySelectorAll('.ut-summon')];
    const g = this.game;
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('.ut-summon[data-ut]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      g.audio.ensure();
      g.summonUtChar(b.dataset.ut);
    });
    if (this.el.utClear) this.el.utClear.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); g.audio.ensure(); g.clearUtChars(); });
    if (this.el.utToggle) this.el.utToggle.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      g.audio.ensure(); g.audio.click();
      this._utCollapsed = !this._utCollapsed;
      this.refreshUtPanel();
    });
  }

  refreshUtPanel() {
    const g = this.game, sb = g.sandbox, panel = this.el.utPanel; if (!panel) return;
    const show = !!(sb && sb.stage && sb.stage.utStage);
    panel.classList.toggle('hidden', !show);
    if (!show) { this._lastUtCount = -1; return; }
    const list = sb.utChars || [];
    const counts = {};
    for (const e of list) counts[e.charId] = (counts[e.charId] || 0) + 1;
    if (this.el.utCount) this.el.utCount.textContent = `${list.length} / ${UT.max}`;
    panel.classList.toggle('collapsed', !!this._utCollapsed);
    if (this.el.utToggle) { this.el.utToggle.setAttribute('aria-expanded', this._utCollapsed ? 'false' : 'true'); const i = this.el.utToggle.querySelector('i'); if (i) i.textContent = this._utCollapsed ? '▸' : '▾'; }
    for (const b of this._utSummonEls) {
      const id = b.dataset.ut; const n = counts[id] || 0;
      b.classList.toggle('has', n > 0);
      b.setAttribute('aria-pressed', n > 0 ? 'true' : 'false');
      const em = b.querySelector('.ut-n'); if (em) em.textContent = n > 1 ? `×${n}` : '';
    }
    if (this.el.utClear) { this.el.utClear.disabled = list.length === 0; this.el.utClear.classList.toggle('empty', list.length === 0); }
    panel.classList.toggle('full', list.length >= UT.max);
  }

  // ── 4칸 도구 슬롯 (하단 핫바) ────────────────────────────────
  buildToolbar() {
    let html = '';
    for (let i = 0; i < SLOT_COUNT; i++) {
      html += `<button class="tool slot" data-slot="${i}" data-id="" aria-label="${i + 1}번 칸">
        <span class="s-key">${i + 1}</span>
        <span class="t-emoji">＋</span>
        <span class="t-name">빈 칸</span>
        <span class="t-cd"></span>
      </button>`;
    }
    this.el.toolbar.innerHTML = html;
    this._slotEls = [...this.el.toolbar.querySelectorAll('.tool')];
  }

  refreshToolbar() {
    const g = this.game, save = g.sandbox.save;
    for (let i = 0; i < SLOT_COUNT; i++) {
      const el = this._slotEls[i]; if (!el) continue;
      const id = save.equipped[i] || null;
      const w = id ? WEAPON_BY_ID[id] : null;
      el.dataset.id = id || '';
      el.classList.toggle('empty', !w);
      el.classList.toggle('active', !!w && g.slot === i && g.tool === id);
      el.classList.toggle('locked', false);
      el.classList.toggle('poor', false);
      const emoji = el.querySelector('.t-emoji'), name = el.querySelector('.t-name');
      emoji.textContent = w ? w.emoji : '＋';
      name.textContent = w ? w.short : '빈 칸';
      el.setAttribute('aria-label', w ? `${i + 1}번 칸 ${w.name}` : `${i + 1}번 빈 칸`);
      el.title = w ? `${w.name} (${i + 1})` : '빈 칸 — 상점에서 장착';
      if (!w) {
        el.style.setProperty('--cd', '0%');
        el.classList.remove('cooling');
      }
    }
    const w = WEAPON_BY_ID[g.tool];
    if (w) {
      if (this.el.attackEmoji) this.el.attackEmoji.textContent = w.emoji;
      if (this.el.attackLabel) this.el.attackLabel.textContent = w.short.length > 4 ? w.short.slice(0, 4) : w.short;
    } else {
      if (this.el.attackEmoji) this.el.attackEmoji.textContent = '＋';
      if (this.el.attackLabel) this.el.attackLabel.textContent = '빈 칸';
    }
    this.refreshAimButton();
  }

  // 조준(ADS) 버튼 표시/상태
  refreshAimButton() {
    const g = this.game, btn = this.el.aimBtn; if (!btn) return;
    const show = isRangedWeapon(g.tool);
    btn.classList.toggle('show', show);
    btn.classList.toggle('on', show && !!g.ads);
    btn.setAttribute('aria-pressed', show && g.ads ? 'true' : 'false');
  }

  // v12: 히어로 스킬 바 표시·상태 (변신 중에만 표시)
  refreshHeroBar() {
    const g = this.game, sb = g.sandbox, bar = this.el.heroBar; if (!bar) return;
    const on = !!(sb && sb.hero && sb.hero.on);
    bar.classList.toggle('hidden', !on);
    if (!on) return;
    const fly = !!sb.hero.fly;
    if (this.el.heroFlyBtn) this.el.heroFlyBtn.classList.toggle('on', fly);
    if (this.el.heroLaserBtn) this.el.heroLaserBtn.classList.toggle('on', !!sb.hero.laserOn);
    if (this.el.heroFlyPad) this.el.heroFlyPad.classList.toggle('hidden', !fly);
    if (this.el.heroState) this.el.heroState.textContent = fly ? '🕊️ 비행 중 (Space/⬆ 상승 · Shift/⬇ 하강)' : (sb.hero.action ? '⚔️ 스킬 발동!' : '변신 중');
  }

  // v9: 총 버리기 버튼 표시/상태 (총기를 들었을 때만)
  refreshDropButton() {
    const btn = this.el.btnDrop; if (!btn) return;
    const w = WEAPON_BY_ID[this.game.tool];
    const show = isDroppableWeapon(this.game.tool);
    btn.classList.toggle('show', show);
    btn.title = show && w ? `${w.name} 버리기 (G)` : '무기 버리기 (G)';
    const lbl = btn.querySelector('span'); if (lbl) lbl.textContent = show && w ? `${w.short} 버리기` : '총 버리기';
  }

  // v9.1: 콤보 수 표시 설정 스위치 + 배지 표시 제어
  applyCombo() {
    const on = this.game.save.showCombo !== false;
    if (this.el.setCombo) { this.el.setCombo.setAttribute('aria-checked', on ? 'true' : 'false'); this.el.setCombo.classList.toggle('on', on); }
    if (!on) this.el.combo.classList.add('hidden');
    this._last.comboShown = false;
  }

  // v15: 버튼 작게 설정 스위치
  applyCompact() {
    const on = this.game.save.compactButtons === true;
    if (this.el.setCompact) { this.el.setCompact.setAttribute('aria-checked', on ? 'true' : 'false'); this.el.setCompact.classList.toggle('on', on); }
  }

  // v9: 더미끼리 싸우기 설정 스위치
  applyBrawl() {
    const on = this.game.save.dummyBrawl === true;
    if (this.el.setBrawl) {
      this.el.setBrawl.setAttribute('aria-checked', on ? 'true' : 'false');
      this.el.setBrawl.classList.toggle('on', on);
    }
  }

  // 숫자 팝업 표시 설정 반영
  applyNumbers() {
    const show = this.game.sandbox.save.showNumbers !== false;
    if (this.el.popups) {
      this.el.popups.classList.toggle('off', !show);
      if (!show) this.el.popups.innerHTML = '';
    }
    if (this.el.setNumbers) {
      this.el.setNumbers.setAttribute('aria-checked', show ? 'true' : 'false');
      this.el.setNumbers.classList.toggle('on', show);
    }
  }

  // 지명수배 설정 반영
  applyWanted() {
    const on = this.game.save.wantedEnabled !== false;
    if (this.el.setWanted) {
      this.el.setWanted.setAttribute('aria-checked', on ? 'true' : 'false');
      this.el.setWanted.classList.toggle('on', on);
    }
    if (this.el.setParkWanted) {
      const parkOn = this.game.save.parkWantedEnabled !== false;
      this.el.setParkWanted.setAttribute('aria-checked', parkOn ? 'true' : 'false');
      this.el.setParkWanted.classList.toggle('on', parkOn);
      // 전체 출동 OFF면 공원 토글도 흐리게 안내 (그래도 상태값은 따로 유지)
      this.el.setParkWanted.classList.toggle('dimmed', !on);
    }
  }

  // 상단 지명수배 별 HUD (별 0이면 숨김)
  refreshWanted() {
    const g = this.game, sb = g.sandbox, w = sb.wanted;
    const show = !!w && w.enabled && w.star > 0;
    if (this.el.wantedWrap) {
      this.el.wantedWrap.classList.toggle('hidden', !show);
      if (show) {
        const s = Math.min(10, w.star);
        this.el.wantedStars.textContent = '★'.repeat(s) + '☆'.repeat(Math.max(0, 10 - s));
        this.el.wantedNum.textContent = `★${s}`;
        this.el.wantedWrap.classList.toggle('hot', s >= 5);
        this.el.wantedWrap.classList.toggle('max', s >= 10);
      }
    }
    this.applyWanted();
  }

  // 우리 문·펫 하우스 소환 패드 앞 상호작용 버튼 (문 열기/닫기 · 거대 고양이·개 소환)
  refreshInteract() {
    const btn = this.el.interactBtn, g = this.game;
    if (!btn) return;
    const np = g._nearPet, ng = g._nearGate;
    if (!ng && !np) {
      if (!btn.classList.contains('hidden')) btn.classList.add('hidden');
      this._lastInteract = '';
      return;
    }
    let label;
    if (np && !ng) {
      // v11: 펫 하우스 안 빛나는 소환 패드
      label = np.kind === 'cat' ? '🐱 거대 고양이 소환' : '🐶 거대 개 소환';
      if (this._lastInteract !== label) {
        this._lastInteract = label;
        if (this.el.interactLabel) this.el.interactLabel.textContent = label;
      }
      btn.classList.remove('locked');
      btn.classList.remove('hidden');
      return;
    }
    if (ng.open) label = '🚪 문 닫기';
    else if (ng.locked) label = g.sandbox.keys > 0 ? `🔑 열쇠로 해금 (보유 ${g.sandbox.keys})` : '🔒 보안 열쇠 필요';
    else label = '🚪 문 열기';
    if (this._lastInteract !== label) {
      this._lastInteract = label;
      if (this.el.interactLabel) this.el.interactLabel.textContent = label;
    }
    btn.classList.toggle('locked', !!ng.locked && !ng.open);
    btn.classList.remove('hidden');
  }

  // ── HUD ─────────────────────────────────────────────────────
  refreshAll() {
    const g = this.game;
    const save = g.sandbox.save;
    this.el.coin.textContent = save.coins.toLocaleString('ko-KR');
    this.el.kill.textContent = save.kills.toLocaleString('ko-KR');
    this.el.alive.textContent = g.sandbox.stage.utStage ? `💛 ${g.sandbox.utChars.length}` : `${g.sandbox.aliveCount()}/${g.sandbox.dummies.length}`;
    this.refreshMute();
    this.el.stageEmoji.textContent = g.sandbox.stage.emoji;
    this.el.stageName.textContent = g.sandbox.stage.name;
    // v10: 거인 소환은 거인의 집에서만 — 다른 맵에서는 잠긴 버튼 스타일로 안내
    if (this.el.btnGiant) {
      const giantOk = g.sandbox.stage.id === 'giant_house';
      this.el.btnGiant.classList.toggle('locked', !giantOk);
      this.el.btnGiant.setAttribute('aria-disabled', giantOk ? 'false' : 'true');
      this.el.btnGiant.title = giantOk ? '엄청 큰 거인 더미를 소환합니다 (최대 3마리)' : '거인은 거인의 집에서만 소환할 수 있어요!';
      const sp = this.el.btnGiant.querySelector('span');
      if (sp) sp.textContent = giantOk ? '거인 소환' : '거인 소환 🔒';
    }
    this.el.btnScan.classList.toggle('active', this._scanOpen);
    this.el.btnView.textContent = g.viewMode === 'first' ? '👓' : '👁️';
    this.refreshToolbar();
    this.applyNumbers();
    this.applyWanted();
    this.applyBrawl();
    this.applyCombo();
    this.applyCompact();
    this.refreshWanted();
    this.refreshDropButton();
    this.refreshHeroBar();
    this.refreshUtPanel();
    this._lastKeys = null;
    this.updateHp(true);
  }

  // 음소거 버튼: 음소거(🔇) · 오디오가 멈춰 있음(🔈, 탭하면 바로 켜짐) · 정상 재생(🔊)
  refreshMute() {
    const g = this.game, btn = this.el.btnMute;
    if (!btn) return;
    const muted = !!g.save.mute;
    const st = g.audio.ctx ? g.audio.ctx.state : null;
    const stalled = !!st && st !== 'running' && st !== 'closed';
    btn.textContent = muted ? '🔇' : (stalled ? '🔈' : '🔊');
    btn.classList.toggle('off', muted || stalled);
    btn.title = muted ? '소리 켜기' : (stalled ? '탭해서 소리 켜기' : '음소거');
    btn.setAttribute('aria-label', muted ? '소리 켜기' : (stalled ? '탭해서 소리 켜기' : '소리 끄기'));
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  updateHp(force = false) {
    const g = this.game;
    const dm = g.getFocusDummy();
    if (!dm) {
      if (force || this._last.hpId !== null) {
        this._last.hpId = null;
        this.el.hpWrap.classList.add('dead');
        this.el.dummyName.textContent = '더미 없음';
        this.el.hpText.textContent = '—';
        this.el.hpFill.style.width = '0%';
        this.el.hpFreeze.style.width = '0%'; this.el.hpBurn.style.width = '0%';
      }
      return;
    }
    const hp = Math.max(0, dm.hp), max = dm.maxHp;
    const pct = Math.round((hp / max) * 1000) / 10;
    if (force || this._last.hpId !== dm.id || this._last.hp !== pct) {
      this._last.hpId = dm.id; this._last.hp = pct;
      this.el.dummyName.textContent = `${dm.skin.emoji} ${dm.skin.name}${dm.alive ? '' : ' (쓰러짐)'}`;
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
    // 지명수배 별 · 보유 열쇠 HUD 갱신
    const star = sb.wanted ? sb.wanted.star : 0;
    if (this._lastStar !== star) { this._lastStar = star; this.refreshWanted(); }
    const keys = sb.keys || 0;
    if (this._lastKeys !== keys) {
      this._lastKeys = keys;
      if (this.el.keyPill) {
        this.el.keyPill.classList.toggle('hidden', keys <= 0);
        if (this.el.keyVal) this.el.keyVal.textContent = String(keys);
      }
    }
    if (this._last.coins !== sb.save.coins) { this._last.coins = sb.save.coins; this.el.coin.textContent = sb.save.coins.toLocaleString('ko-KR'); this.refreshToolbar(); }
    if (this._last.kills !== sb.save.kills) { this._last.kills = sb.save.kills; this.el.kill.textContent = sb.save.kills.toLocaleString('ko-KR'); }
    const aliveTxt = sb.stage.utStage ? `💛 ${sb.utChars.length}` : `${sb.aliveCount()}/${sb.dummies.length}`;
    if (this._last.aliveTxt !== aliveTxt) { this._last.aliveTxt = aliveTxt; this.el.alive.textContent = aliveTxt; }
    this.updateHp();
    // 콤보 배지
    const combo = sb.combo;
    if (sb.save.showCombo === false) { this.el.combo.classList.add('hidden'); this._last.comboShown = false; return; }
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

    const now = performance.now();
    this.flushRapidDamage(now);
    const popups = this.el.popups.children;
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      if (now - (+p.dataset.t0) >= +p.dataset.life) p.remove();
    }
    const bubbles = this.el.bubbles.children;
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const p = bubbles[i];
      if (now - (+p.dataset.t0) >= +p.dataset.life) p.remove();
    }
    if (this._flashA > 0) {
      this._flashA = Math.max(0, this._flashA - dt * 2.8);
      this.el.flash.style.opacity = this._flashA.toFixed(3);
    }
    if (this._hintTimer > 0) { this._hintTimer -= dt; if (this._hintTimer <= 0) this.el.hint.classList.add('hidden'); }
    for (let i = 0; i < SLOT_COUNT; i++) {
      const el = this._slotEls[i]; const id = sb.save.equipped[i];
      if (!el || !id) continue;
      const cd = g.cooldowns[id] || 0;
      const w = WEAPON_BY_ID[id];
      const frac = cd > 0 && w.cooldown > 0 ? Math.min(1, cd / w.cooldown) : 0;
      const key = Math.round(frac * 20);
      if (this._last['cd_' + i] !== key) {
        this._last['cd_' + i] = key;
        el.style.setProperty('--cd', `${Math.round(frac * 100)}%`);
        el.classList.toggle('cooling', frac > 0);
      }
    }
    // v12: 히어로 스킬 쿨타임·상태 표시
    if (this.el.heroBar && sb.hero && sb.hero.on) {
      for (const btn of this.el.heroSkillBtns) {
        const id = btn.dataset.hero; const sk = HERO_SKILL_BY_ID[id]; if (!sk) continue;
        const cd = sb.hero.cds[id] || 0;
        const frac = sk.cd > 0 ? Math.min(1, cd / sk.cd) : 0;
        const key = Math.round(frac * 24);
        if (this._last['hcd_' + id] !== key) { this._last['hcd_' + id] = key; btn.style.setProperty('--cd', `${Math.round(frac * 100)}%`); btn.classList.toggle('cooling', frac > 0.02); }
      }
      const fly = !!sb.hero.fly, las = !!sb.hero.laserOn;
      const key = (fly ? 1 : 0) + (las ? 2 : 0) + (sb.hero.action ? 4 : 0);
      if (this._last.heroState !== key) { this._last.heroState = key; this.refreshHeroBar(); }
    } else if (this._last.heroState !== -1) { this._last.heroState = -1; this.refreshHeroBar(); }
    // 바디 스캔 패널 갱신
    if (this._scanOpen) {
      this._scanT -= dt;
      if (this._scanT <= 0) { this._scanT = 0.12; this.renderScan(); }
    }
    // 잡기 중 점프 버튼 라벨
    if (this.el.jumpLabel) {
      const grabbing = !!g.grab;
      const txt = grabbing ? '강던지기' : '점프';
      if (this._last.jumpLbl !== txt) { this._last.jumpLbl = txt; this.el.jumpLabel.textContent = txt; this.el.jumpBtn.classList.toggle('strong', grabbing); }
    }
  }

  flashOverlay(color = '255,255,255', alpha = 0.35) {
    this._flashCol = color; this._flashA = Math.max(this._flashA, alpha);
    this.el.flash.style.background = `radial-gradient(circle at 50% 55%, rgba(${color},1) 0%, rgba(${color},0.55) 45%, rgba(${color},0) 85%)`;
    this.el.flash.style.opacity = this._flashA.toFixed(3);
  }

  // ── 팝업 ────────────────────────────────────────────────────
  screenPos(x, y, z) {
    const g = this.game;
    const canvas = g.canvas;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    g._pv.set(x, y, z).project(g.camera);
    return { x: (g._pv.x * 0.5 + 0.5) * w, y: (-g._pv.y * 0.5 + 0.5) * h, behind: g._pv.z > 1 };
  }

  popupWorld(x, y, z, text, kind = 'dmg', opts = {}) {
    if (this.game.sandbox.save.showNumbers === false) return; // 설정: 숫자 표시 OFF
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
    while (this.el.popups.children.length > 24) this.el.popups.firstChild.remove();
  }

  // v10: 연사 무기 데미지 숫자 합산 간격(ms) — 이 무기들의 피해는 대상별로 모았다가 이 간격마다 한 번만 표시
  static get RAPID_DMG_MS() { return { minigun: 150, smg: 140, ar: 110 }; }

  flushRapidDamage(now) {
    if (!this._dmgAgg || this._dmgAgg.size === 0) return;
    if (now - this._dmgAggLast < 40) return;
    this._dmgAggLast = now;
    for (const [key, b] of this._dmgAgg) {
      if (b.sum > 0 && now - b.t0 >= b.ms) {
        this._popupDamage(b.x, b.y, b.z, b.sum, { crit: false });
        b.sum = 0; b.t0 = now;
      }
      if (b.sum <= 0 && now - b.t0 > 1500) this._dmgAgg.delete(key);
    }
  }

  _popupDamage(x, y, z, amount, { crit = false, part = null, source = '' } = {}) {
    const v = amount >= 100 ? amount.toFixed(0) : amount >= 10 ? Math.round(amount) : amount.toFixed(1).replace(/\.0$/, '');
    if (crit) {
      this.popupWorld(x, y, z, `${v}!`, 'crit', { life: 1150 });
      if (Math.random() < 0.45) this.popupWorld(x, y + 0.15, z, '치명타!', 'critTag', { life: 900, dx: 26 });
    } else {
      this.popupWorld(x, y, z, `${v}`, 'dmg');
    }
  }

  damage(x, y, z, amount, { crit = false, part = null, source = '', id = null } = {}) {
    const ms = UI.RAPID_DMG_MS[source];
    if (ms && !crit && this.game.sandbox.save.showNumbers !== false) {
      // 연사 무기: 대상별로 피해를 합산 → 110~150ms마다 한 번만 DOM 숫자 표시 (매 발 DOM 폭주 방지)
      const key = `${id ?? 'p' + Math.round(x) + '_' + Math.round(z)}:${source}`;
      const now = performance.now();
      let b = this._dmgAgg.get(key);
      if (!b) { b = { sum: 0, x, y, z, t0: now, ms }; this._dmgAgg.set(key, b); if (this._dmgAgg.size > 32) { const first = this._dmgAgg.keys().next().value; if (first !== key) this._dmgAgg.delete(first); } }
      b.sum += amount; b.x = x; b.y = y; b.z = z; b.ms = ms;
      return;
    }
    this._popupDamage(x, y, z, amount, { crit, part, source });
  }

  coinPopup(x, y, z, amount) {
    if (amount >= 1) this.popupWorld(x, y + 0.25, z, `+${amount}🪙`, 'coin', { life: 900 });
  }

  infoPopup(x, y, z, text, kind = 'info') {
    this.popupWorld(x, y, z, text, kind, { life: 1300 });
  }

  // ── 말풍선 ──────────────────────────────────────────────────
  speech(x, y, z, text, kind = 'info') {
    const s = this.screenPos(x, y, z);
    if (s.behind) return;
    const el = document.createElement('div');
    el.className = `bubble k-${kind}`;
    el.textContent = text;
    el.style.left = `${Math.min(window.innerWidth - 40, Math.max(40, s.x))}px`;
    el.style.top = `${Math.max(60, s.y)}px`;
    el.dataset.t0 = performance.now();
    el.dataset.life = 1550;
    this.el.bubbles.appendChild(el);
    while (this.el.bubbles.children.length > 10) this.el.bubbles.firstChild.remove();
  }

  // ── 바디 스캔 ────────────────────────────────────────────────
  toggleScan() {
    this._scanOpen = !this._scanOpen;
    this.el.scanPanel.classList.toggle('hidden', !this._scanOpen);
    this.el.btnScan.classList.toggle('active', this._scanOpen);
    if (this._scanOpen) { this._scanT = 0; this.renderScan(); }
  }

  scanStatusText(dm) {
    const out = [];
    if (!dm.alive) out.push('💤 쓰러짐 — 잠시 후 다른 곳에서 새 더미 등장');
    if (dm.faint > 0) out.push(`💫 기절 ${dm.faint.toFixed(1)}초`);
    if (dm.frozen) out.push(`🧊 냉동 (${Math.max(0, 6 - dm.frozenTime).toFixed(1)}초)`);
    else if (dm.freeze > 0.15) out.push(`❄️ 냉기 ${Math.round(dm.freeze * 100)}%`);
    if (dm.burning > 0) out.push(`🔥 연소 ${dm.burning.toFixed(1)}초`);
    if (dm.convulse > 0) out.push('⚡ 감전 경련');
    const st = dm.partState;
    let badLegs = 0;
    if (st.legL === 'fractured' || st.legL === 'destroyed') badLegs++;
    if (st.legR === 'fractured' || st.legR === 'destroyed') badLegs++;
    if (dm.alive) {
      if (dm.rd.state === 'kin') {
        if (badLegs >= 2) out.push('🐛 기어가는 중');
        else if (badLegs === 1) out.push('🦵 절뚝이며 걷기');
        const s = dm.ai.state;
        if (s === 'flee') out.push('🏃 도망치는 중');
        else if (s === 'walk') out.push('🚶 산책 중');
        else out.push('🧍 서 있음');
      } else if (dm.rd.state !== 'getup') out.push('🤸 래그돌');
    }
    return out.join(' · ') || '평온 · 정상';
  }

  renderScan() {
    const g = this.game;
    const dm = g.getScanTarget();
    if (!dm) {
      this.el.scanName.textContent = '대상 없음';
      for (const k of PART_ORDER) { const sp = this._scanSvg[k]; if (sp) sp.setAttribute('class', 'sp'); }
      this.el.scanList.innerHTML = '';
      this.el.scanStatus.textContent = '공원에 더미가 없어요';
      return;
    }
    this.el.scanName.textContent = `${dm.skin.emoji} ${dm.skin.name} · ${Math.ceil(Math.max(0, dm.hp))}/${dm.maxHp}`;
    let list = '';
    for (const part of PART_ORDER) {
      const stt = dm.partState[part];
      const sp = this._scanSvg[part];
      if (sp) sp.setAttribute('class', `sp st-${stt}`);
      list += `<li class="st-${stt}"><span>${PART_LABEL[part]}</span><b>${PART_STATE_LABEL[stt]}</b></li>`;
    }
    this.el.scanList.innerHTML = list;
    this.el.scanStatus.textContent = this.scanStatusText(dm);
  }

  // ── 재해 메뉴 ───────────────────────────────────────────────
  get eventMenuOpen() { return !this.el.eventMenu.classList.contains('hidden'); }
  toggleEventMenu() {
    const open = !this.eventMenuOpen;
    this.el.eventMenu.classList.toggle('hidden', !open);
    this.el.btnEvent.classList.toggle('active', open);
  }
  closeEventMenu() {
    this.el.eventMenu.classList.add('hidden');
    this.el.btnEvent.classList.remove('active');
  }
  consumeEventMenu() {
    if (!this.eventMenuOpen) return false;
    this.closeEventMenu();
    return true;
  }

  // ── 힌트 ──────────────────────────────────────────────────
  hint(text, secs = 4.5) {
    this.el.hint.textContent = text;
    this.el.hint.classList.remove('hidden');
    this.el.hint.classList.remove('show'); void this.el.hint.offsetWidth; this.el.hint.classList.add('show');
    this._hintTimer = secs;
  }

  toast(text) { this.hint(text, 2.4); }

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
      const emptySlot = save.equipped.includes(null);
      html = `<div class="equipped-strip">` + save.equipped.map((id, i) => {
        const w = id ? WEAPON_BY_ID[id] : null;
        return `<span class="eq-chip ${w ? '' : 'empty'}"><b>${i + 1}</b>${w ? w.emoji + ' ' + esc(w.short) : '빈 칸'}</span>`;
      }).join('') + `</div>`;
      html += WEAPON_CATS.map((cat) => {
        const list = WEAPONS.filter((w) => (w.cat || 'melee') === cat.id);
        if (!list.length) return '';
        return `<div class="cat-head"><span>${cat.label}</span><small>${list.length}종</small></div><div class="card-grid">` + list.map((w) => {
          const owned = save.unlocked.includes(w.id);
          const slotIdx = save.equipped.indexOf(w.id);
          const equipped = slotIdx >= 0;
          const active = equipped && g.tool === w.id;
          const afford = save.coins >= w.price;
          let tag;
          if (!owned) {
            tag = w.price === 0
              ? `<button class="card-btn buy" data-act="weapon" data-id="${w.id}">무료 해금</button>`
              : `<button class="card-btn ${afford ? 'buy' : 'poor'}" data-act="weapon" data-id="${w.id}">${afford ? `🪙 ${w.price} 해금` : `🔒 ${w.price} (부족)`}</button>`;
          } else if (equipped) {
            tag = `<div class="card-btns"><button class="card-btn active" data-act="weapon" data-id="${w.id}">✔ ${slotIdx + 1}번 칸</button><button class="card-btn unequip" data-act="unequip" data-slot="${slotIdx}">해제</button></div>`;
          } else {
            tag = `<button class="card-btn owned" data-act="weapon" data-id="${w.id}">${emptySlot ? '장착하기' : '슬롯 교체'}</button>`;
          }
          const badge = equipped ? `<span class="card-slot">${slotIdx + 1}번 장착</span>` : '';
          return `<div class="card ${owned ? 'owned' : 'locked'} ${active ? 'active' : ''} ${w.kind === 'beam' ? 'beam' : ''}" data-weapon="${w.id}">
            <div class="card-emoji">${w.emoji}</div>
            <div class="card-main"><div class="card-name">${esc(w.name)}${badge}</div><div class="card-desc">${esc(w.desc)}</div></div>
            ${tag}
          </div>`;
        }).join('') + `</div>`;
      }).join('');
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
        const grav = st.gravity === 18 ? '표준' : '저중력 ×0.3';
        const pop = st.utStage ? '언더테일 캐릭터 12종 소환' : st.medieval ? `더미 ${st.dummyCount}마리 · 10% 기마병 · 경찰 없음` : `더미 ${st.dummyCount}마리`;
        return `<div class="card owned ${active ? 'active' : ''} stage-card">
          <div class="card-emoji">${st.emoji}</div>
          <div class="card-main"><div class="card-name">${esc(st.name)} <small>${st.halfX * 2}m × ${st.halfZ * 2}m · 중력 ${grav} · ${pop}</small></div><div class="card-desc">${esc(st.desc)}</div></div>
          <button class="card-btn ${active ? 'active' : 'owned'}" data-act="stage" data-id="${id}">${active ? '✔ 현재 맵' : '이 맵으로'}</button>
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
      if (res.ok) {
        a.buy(); this.closeModal(); this.refreshAll();
        if (this.sheetOpen) this.renderSheet();
        if (res.equippedSlot >= 0) {
          g.selectSlot(res.equippedSlot);
          this.refreshAll();
          this.toast(`${res.item.emoji} ${res.item.name} ${res.equippedSlot + 1}번 칸에 자동 장착!`);
        } else {
          this.toast(`${res.item.emoji} ${res.item.name} 해금! 칸이 꽉 차서 슬롯 교체로 장착해요`);
          this.openSlotPicker(ctx.id);
        }
      } else { a.deny(); this.renderSheet(); this.closeModal(); }
    } else if (ctx.kind === 'skin') {
      const res = g.buySkin(ctx.id);
      if (res.ok) { a.buy(); this.closeModal(); g.equipSkin(ctx.id); this.refreshAll(); if (this.sheetOpen) this.renderSheet(); }
      else { a.deny(); this.closeModal(); }
    }
  }

  clickWeapon(id) {
    const g = this.game, save = g.sandbox.save;
    const w = WEAPON_BY_ID[id];
    if (!w) return;
    if (!save.unlocked.includes(id)) {
      g.audio.click();
      this.openBuyModal('weapon', id); // 코인 부족은 모달 안에서 안내(확인 버튼 비활성)
      return;
    }
    const cur = save.equipped.indexOf(id);
    if (cur >= 0) {
      // 이미 장착된 도구 → 그 칸을 바로 사용
      g.audio.equip();
      g.selectSlot(cur);
      this.closeSheet();
      return;
    }
    if (save.equipped.includes(null)) {
      const res = g.equipTool(id);
      if (res.ok) { this.toast(`${w.emoji} ${w.name} ${res.slot + 1}번 칸에 장착!`); this.closeSheet(); }
    } else {
      // 4칸 꽉 참 → 어느 칸과 교체할지 고르기
      g.audio.click();
      this.openSlotPicker(id);
    }
  }

  clickUnequip(slotIdx) {
    const g = this.game, save = g.sandbox.save;
    const id = save.equipped[slotIdx];
    if (!id) return;
    const w = WEAPON_BY_ID[id];
    const res = g.unequipSlot(slotIdx);
    if (res.ok) {
      g.audio.equip();
      this.toast(`${w.emoji} ${w.name} ${slotIdx + 1}번 칸에서 해제`);
      this.refreshAll();
      if (this.sheetOpen) this.renderSheet();
    }
  }

  // ── v9: 플레이어 스킨 꾸미기 모달 (부위별 색상 · 모자 스타일) ──
  openSkinModal() {
    this.renderSkinModal();
    this.el.skinBack.classList.remove('hidden');
    this.el.skinBack.classList.remove('show'); void this.el.skinBack.offsetWidth; this.el.skinBack.classList.add('show');
  }
  closeSkinModal() { this.el.skinBack.classList.add('hidden'); }
  get skinModalOpen() { return !this.el.skinBack.classList.contains('hidden'); }
  renderSkinModal() {
    const cfg = sanitizePlayerSkin(this.game.save.playerSkin);
    let html = '';
    for (const part of PLAYER_SKIN_PARTS) {
      const cur = cfg[part.key];
      html += `<div class="skin-part" data-part-block="${part.key}">
        <div class="skin-part-head"><span>${part.label}</span><small>${cur}</small></div>`;
      if (part.hasStyle) {
        html += `<div class="skin-styles">` + HAT_STYLES.map((h) => `<button class="skin-style-btn ${cfg.hatStyle === h.id ? 'on' : ''}" data-hat-style="${h.id}">${h.label}</button>`).join('') + `</div>`;
      }
      html += `<div class="skin-swatches">` + PLAYER_SKIN_PALETTE.map((col) => `<button class="skin-swatch ${cur === col ? 'on' : ''}" data-skin-part="${part.key}" data-color="${col}" style="background:${col}" aria-label="${part.label} ${col}"></button>`).join('') + `</div>`;
      html += `</div>`;
    }
    this.el.skinBody.innerHTML = html;
  }

  // ── 슬롯 교체 모달 (7칸 꽉 찼을 때) ─────────────────────────
  openSlotPicker(id) {
    const save = this.game.sandbox.save, w = WEAPON_BY_ID[id]; if (!w) return;
    this._pickWeapon = id;
    this.el.slotTitle.textContent = `${w.emoji} ${w.name} — 어느 칸과 바꿀까요?`;
    this.el.slotList.innerHTML = save.equipped.map((cur, i) => {
      const cw = cur ? WEAPON_BY_ID[cur] : null;
      return `<button class="slot-pick" data-slot="${i}"><span class="sp-key">${i + 1}</span><span class="sp-cur">${cw ? cw.emoji + ' ' + esc(cw.short) : '빈 칸'}</span><span class="sp-arrow">→</span><span class="sp-new">${w.emoji} ${esc(w.short)}</span></button>`;
    }).join('');
    this.el.slotBack.classList.remove('hidden');
    this.el.slotBack.classList.remove('show'); void this.el.slotBack.offsetWidth; this.el.slotBack.classList.add('show');
  }
  closeSlotPicker() { this.el.slotBack.classList.add('hidden'); this._pickWeapon = null; }
  get slotPickerOpen() { return !this.el.slotBack.classList.contains('hidden'); }
  pickSlot(slotIdx) {
    const id = this._pickWeapon; if (!id) return;
    const g = this.game, w = WEAPON_BY_ID[id];
    const res = g.equipTool(id, slotIdx);
    this.closeSlotPicker();
    if (res.ok) {
      g.audio.equip();
      this.toast(`${w.emoji} ${w.name} ${res.slot + 1}번 칸에 장착!`);
      this.refreshAll();
      if (this.sheetOpen) this.renderSheet();
    }
  }

  // ── 설정 패널 ───────────────────────────────────────────────
  get settingsOpen() { return !this.el.settings.classList.contains('hidden'); }
  toggleSettings() { if (this.settingsOpen) this.closeSettings(); else this.openSettings(); }
  openSettings() {
    this.applyNumbers();
    this.el.settings.classList.remove('hidden');
    this.el.settingsBack.classList.remove('hidden');
    this.el.settings.classList.remove('show'); void this.el.settings.offsetWidth; this.el.settings.classList.add('show');
  }
  closeSettings() { this.el.settings.classList.add('hidden'); this.el.settingsBack.classList.add('hidden'); }
  toggleNumbers() {
    const g = this.game;
    g.save.showNumbers = !(g.save.showNumbers !== false);
    g.persist();
    this.applyNumbers();
    g.audio.click();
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

  // ── 멀티플레이어(방) 패널 ───────────────────────────────────
  partyNick() {
    if (this._nick) return this._nick;
    let n = '';
    try { n = localStorage.getItem('ragdol_nick') || ''; } catch (e) { /* ignore */ }
    if (!n) { n = '용사' + String(Math.floor(Math.random() * 900 + 100)); try { localStorage.setItem('ragdol_nick', n); } catch (e) { /* ignore */ } }
    this._nick = n;
    return n;
  }
  get partyOpen() { return !this.el.party.classList.contains('hidden'); }
  toggleParty() { if (this.partyOpen) this.closeParty(); else this.openParty(); }
  openParty() {
    this.el.party.classList.remove('hidden');
    this.el.partyBack.classList.remove('hidden');
    this.el.party.classList.remove('show'); void this.el.party.offsetWidth; this.el.party.classList.add('show');
    this.renderParty(this.game.partyInfo());
  }
  closeParty() { this.el.party.classList.add('hidden'); this.el.partyBack.classList.add('hidden'); }
  async clickPartyHost() {
    const g = this.game; g.audio.ensure();
    this.el.partyHostBtn.disabled = true;
    await g.hostRoom();
    this.el.partyHostBtn.disabled = false;
    this.renderParty(g.partyInfo());
  }
  async clickPartyJoin() {
    const g = this.game; g.audio.ensure();
    const code = this.el.partyCodeInput.value;
    this.el.partyJoinBtn.disabled = true;
    await g.joinRoom(code);
    this.el.partyJoinBtn.disabled = false;
    this.renderParty(g.partyInfo());
  }
  async copyPartyCode() {
    const code = this.el.partyCode.textContent || '';
    if (!code) return;
    try { await navigator.clipboard.writeText(code); this.toast(`📋 방 코드 ${code} 복사했어요!`); }
    catch (e) {
      try { this.el.partyCodeInput.focus(); this.el.partyCodeInput.select(); document.execCommand('copy'); this.toast(`📋 방 코드 ${code} 복사했어요!`); }
      catch (e2) { this.toast(`방 코드: ${code}`); }
    }
  }
  renderParty(info) {
    if (!info) return;
    const el = this.el;
    if (el.partyStatus) el.partyStatus.textContent = info.status || '방을 만들거나 친구의 방 코드로 입장해 같은 공원에서 함께 놀아 보세요!';
    const inRoom = !!info.active;
    el.partyRoom.classList.toggle('hidden', !inRoom);
    el.partyLeaveBtn.classList.toggle('hidden', !inRoom);
    el.partyHostBtn.disabled = inRoom;
    el.partyJoinBtn.disabled = inRoom;
    el.partyCodeInput.disabled = inRoom;
    el.btnParty.classList.toggle('active', inRoom);
    if (inRoom) {
      el.partyCode.textContent = info.code || '----';
      const players = info.players || [];
      el.partyCount.textContent = `${players.length}명`;
      el.partyPlayers.innerHTML = players.map((p) => `<li>${p.pid === info.me ? '🙋' : '👤'} ${esc(p.nick)}${p.host ? ' <b>방장</b>' : ''}${p.pid === info.me ? ' (나)' : ''}</li>`).join('');
    } else {
      el.partyCount.textContent = '0명';
      el.partyPlayers.innerHTML = '';
    }
  }
}
