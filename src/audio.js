// audio.js — Web Audio 프로시저럴 효과음 (외부 음원 없음)
// 첫 사용자 제스처에서 AudioContext 를 만들고 resume() 으로 iOS/iPadOS 잠금 해제.
// iOS/iPadOS Safari 대응:
//  - 'interrupted' 상태(앱 전환·화면 잠금·통화·알림 후)에서도 resume()으로 복구하고 statechange·폴링으로 감시
//  - navigator.audioSession.type = 'playback' (무음/벨소리 스위치를 켜도 재생)
//  - pointerdown 뿐 아니라 touchend·pointerup·click·keydown 에서도 언락 + 1샘플 무음 버퍼 재생

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.comp = null;
    this.noiseBuf = null;
    this.muted = false;
    this.loops = {};
    this._last = {};
    this._voices = 0;
    this.ready = false;
    this._crackleT = 0;
    this.onStateChange = null; // UI 상태 표시 갱신 콜백(state)
    this._lastState = 'none';
    this._unlocked = false;
    this._resumeAt = 0;
    this._watchTimer = null;
    this._unlockHandlers = null;
    this._silentBuf = null;
  }

  // iOS 17+/iPadOS: 벨소리·무음 스위치가 켜져 있어도 Web Audio 가 재생되도록 오디오 세션을 playback 으로.
  // 음소거 중에는 다른 앱의 오디오를 끊지 않도록 세션을 잡지 않는다.
  _applyAudioSession() {
    if (this.muted) return;
    try {
      const as = typeof navigator !== 'undefined' ? navigator.audioSession : null;
      if (as && as.type !== 'playback') as.type = 'playback';
    } catch { /* audioSession 미지원 브라우저 */ }
  }

  // 1샘플 무음 버퍼 재생 — iOS Safari 오디오 파이프라인을 확실히 깨운다 (사용자 제스처 안에서 호출)
  _silentPing() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'closed' || this.muted) return;
    try {
      if (!this._silentBuf) this._silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = this._silentBuf;
      src.connect(ctx.destination);
      src.onended = () => { try { src.disconnect(); } catch { /* ignore */ } };
      src.start(0);
    } catch { /* ignore */ }
  }

  _emitState(st) {
    if (typeof this.onStateChange === 'function') {
      try { this.onStateChange(st); } catch { /* ignore */ }
    }
  }

  // statechange·폴링에서 상태 전이를 감지해 복구/표시를 갱신한다
  _handleState() {
    const ctx = this.ctx;
    if (!ctx) return;
    const st = ctx.state;
    if (st === this._lastState) return;
    this._lastState = st;
    if (st === 'running') {
      this._unlocked = true;
      this._applyAudioSession();
      this._silentPing();
      this.disarmUnlock();
    } else if (st === 'interrupted' || st === 'suspended') {
      // iOS/iPadOS 는 앱 전환·화면 잠금·통화 후 state 가 'interrupted'/'suspended' 로 남는다.
      // 이때 resume() 하지 않으면 영구 무음이므로 제스처 리스너를 다시 붙이고 재개를 시도한다.
      this._unlocked = false;
      this.armUnlock();
    }
    this._emitState(st);
  }

  // iOS 는 statechange 이벤트가 누락되는 경우가 있어 주기적으로도 상태를 확인한다
  _watchState() {
    const ctx = this.ctx;
    if (!ctx) return;
    const st = ctx.state;
    if (st !== this._lastState) { this._handleState(); return; }
    if (st === 'interrupted' || st === 'suspended') {
      if (st === 'interrupted') this._applyAudioSession();
      this._tryResume(false);
    }
  }

  _tryResume(force = false) {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    const now = performance.now();
    if (!force && now - this._resumeAt < 500) return;
    this._resumeAt = now;
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (!this.ctx || this.ctx.state !== 'running') return;
          this._unlocked = true;
          this._silentPing();
          this._handleState();
        }).catch(() => { /* 다음 제스처·폴링에서 재시도 */ });
      }
    } catch { /* ignore */ }
  }

  // 첫 터치 언락 — iOS Safari 일부 버전은 pointerdown 안의 resume() 만으로 잠금이 풀리지 않는다.
  // touchend·pointerup·click·keydown 까지 모두 잡고, 언락되면 리스너를 정리한다.
  // (state 가 'running' 이 아니게 되면 _handleState 가 다시 붙인다)
  armUnlock() {
    if (this._unlockHandlers || typeof window === 'undefined') return;
    const onGesture = () => {
      this.ensure();
      if (this.ctx && this.ctx.state === 'running') {
        this._unlocked = true;
        this.disarmUnlock();
        this._handleState();
      }
    };
    const evs = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    this._unlockHandlers = { onGesture, evs };
    for (const ev of evs) window.addEventListener(ev, onGesture, { capture: true, passive: true });
  }

  disarmUnlock() {
    const h = this._unlockHandlers;
    if (!h) return;
    this._unlockHandlers = null;
    for (const ev of h.evs) window.removeEventListener(ev, h.onGesture, { capture: true });
  }

  // 화면·앱으로 돌아왔을 때 (제스처 없이도 허용되는 경우) 재개 시도
  wake() {
    const ctx = this.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    this._applyAudioSession();
    this._tryResume(false);
  }

  // 사용자 제스처 안에서 호출 → 컨텍스트 생성/재개
  ensure() {
    this._applyAudioSession();
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        this.ctx = new AC({ latencyHint: 'interactive' });
      } catch { try { this.ctx = new AC(); } catch { return false; } }
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -16;
      this.comp.knee.value = 18;
      this.comp.ratio.value = 7;
      this.comp.attack.value = 0.004;
      this.comp.release.value = 0.22;
      this.master.connect(this.comp);
      this.comp.connect(ctx.destination);
      // 2초 화이트 노이즈 버퍼
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this._lastState = 'new';
      ctx.addEventListener('statechange', () => this._handleState());
      if (!this._watchTimer) this._watchTimer = setInterval(() => this._watchState(), 800);
      this.ready = true;
    }
    const ctx = this.ctx;
    const st = ctx.state;
    if (st !== 'running' && st !== 'closed') this._tryResume(true);
    // 제스처 안에서 1샘플 무음 버퍼를 재생해 iOS 오디오 파이프라인을 깨운다
    this._silentPing();
    this._handleState();
    return true;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
    if (!this.muted) this._applyAudioSession();
  }

  get out() { return this.master || null; }

  _ok() { return this.ctx && this.ctx.state !== 'closed'; }

  // 같은 소리 연타 방지 (ms)
  _gate(key, ms) {
    const now = performance.now();
    if (this._last[key] && now - this._last[key] < ms) return false;
    this._last[key] = now;
    return true;
  }

  // ── 기본 합성 헬퍼 ─────────────────────────────────────────
  _tone(o) {
    if (!this._ok() || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const f = o.freq || 440, f2 = o.freqTo ?? f;
    osc.frequency.setValueAtTime(Math.max(1, f), t0);
    if (f2 !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t0 + (o.dur || 0.15));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const peak = (o.gain ?? 0.3);
    const att = o.attack ?? 0.004, dur = o.dur || 0.15, rel = o.release ?? 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(att + 0.01, dur));
    let node = g;
    if (o.lp) {
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t0);
      g.connect(fl); node = fl;
    }
    if (o.vib) {
      const l = ctx.createOscillator(); l.frequency.value = o.vib.rate || 30;
      const lg = ctx.createGain(); lg.gain.value = o.vib.depth || 10;
      l.connect(lg); lg.connect(osc.frequency); l.start(t0); l.stop(t0 + dur + rel + 0.05);
    }
    let pan = node;
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = o.pan; node.connect(p); pan = p;
    }
    pan.connect(this.out);
    osc.connect(g);
    osc.start(t0); osc.stop(t0 + dur + rel + 0.08);
  }

  _noise(o) {
    if (!this._ok() || this.muted || !this.noiseBuf) return;
    const ctx = this.ctx, t0 = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const fl = ctx.createBiquadFilter();
    fl.type = o.type || 'lowpass';
    fl.frequency.setValueAtTime(Math.max(20, o.freq || 1000), t0);
    const f2 = o.freqTo ?? o.freq;
    if (f2 !== undefined && f2 !== (o.freq || 1000)) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + (o.dur || 0.2));
    fl.Q.value = o.q ?? 0.7;
    const g = ctx.createGain();
    const peak = o.gain ?? 0.3, att = o.attack ?? 0.003, dur = o.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
    if (o.hold) g.gain.setValueAtTime(Math.max(0.0002, peak * (o.holdGain ?? 0.6)), t0 + att + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = g;
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); node = p;
    }
    src.connect(fl); fl.connect(g); node.connect(this.out);
    src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.05);
  }

  // ── UI / 피드백 ────────────────────────────────────────────
  // 지우 님 요청: "띵!" 같은 높고 쨍한 벨·차임 소리는 모두 제거하고, 필요하면 아주 낮고 차분한 틱/묵직한 클릭감만 남긴다.
  // (uiOpen/uiClose/coin 은 완전 무음 — 호출부 호환용으로 메서드만 유지)
  click() { if (this._gate('click', 40)) { this._noise({ type: 'lowpass', freq: 520, freqTo: 220, dur: 0.035, gain: 0.1 }); this._tone({ type: 'sine', freq: 190, freqTo: 140, dur: 0.035, gain: 0.06 }); } }
  uiOpen() { /* 제거됨(띵 소리 금지) */ }
  uiClose() { /* 제거됨(띵 소리 금지) */ }
  deny() { this._tone({ type: 'square', freq: 180, freqTo: 120, dur: 0.16, gain: 0.09, lp: 900 }); }

  coin() { /* 제거됨 — 코인 획득 시 "띵" 소리 없음 */ }

  buy() {
    // 밝은 "띠링~" 차임 제거 → 묵직하고 짧은 현금/철컥 느낌만
    this._noise({ type: 'lowpass', freq: 640, freqTo: 180, dur: 0.09, gain: 0.22 });
    this._tone({ type: 'sine', freq: 150, freqTo: 78, dur: 0.13, gain: 0.34 });
    this._noise({ type: 'bandpass', freq: 1500, q: 3, dur: 0.035, gain: 0.1, delay: 0.03 });
  }
  heal() {
    // 상승 차임 제거 → 낮고 부드러운 숨결/스우시
    if (!this._gate('heal', 90)) return;
    this._noise({ type: 'lowpass', freq: 260, freqTo: 760, dur: 0.32, gain: 0.2, attack: 0.09 });
    this._noise({ type: 'bandpass', freq: 480, freqTo: 820, q: 1.4, dur: 0.28, gain: 0.12, attack: 0.08 });
    this._tone({ type: 'sine', freq: 150, freqTo: 205, dur: 0.26, gain: 0.12, attack: 0.08 });
  }
  equip() {
    // 선택 시 "띠융" 상승음 제거 → 옷/철컥 하고 낮게 잡히는 소리
    this._noise({ type: 'lowpass', freq: 780, freqTo: 320, dur: 0.055, gain: 0.14 });
    this._tone({ type: 'sine', freq: 165, freqTo: 115, dur: 0.06, gain: 0.14 });
  }
  comboUp(combo = 3) {
    // 높은 아르페지오(띡띡띵) 제거 → 낮게 꿀렁이는 타격 펄스
    if (!this._gate('comboUp', 120)) return;
    const warm = Math.min(1, Math.max(0, (combo - 5) / 20));
    this._tone({ type: 'sine', freq: 132 + warm * 26, freqTo: 84, dur: 0.13, gain: 0.2 });
    this._noise({ type: 'lowpass', freq: 360, dur: 0.09, gain: 0.12 });
  }

  // ── 스윙/타격 ──────────────────────────────────────────────
  swing(kind = 'punch') {
    if (!this._gate('swing', 35)) return;
    if (kind === 'katana') {
      this._noise({ type: 'highpass', freq: 2400, freqTo: 6500, dur: 0.13, gain: 0.3, attack: 0.015 });
      this._noise({ type: 'bandpass', freq: 1400, freqTo: 2600, q: 1.8, dur: 0.16, gain: 0.2, attack: 0.03 });
    } else if (kind === 'bat') {
      this._noise({ type: 'bandpass', freq: 320, freqTo: 1500, q: 1.2, dur: 0.16, gain: 0.28, attack: 0.03 });
    } else if (kind === 'hammer') {
      this._noise({ type: 'bandpass', freq: 240, freqTo: 700, q: 1.0, dur: 0.2, gain: 0.3, attack: 0.05 });
    } else {
      this._noise({ type: 'bandpass', freq: 500, freqTo: 1300, q: 1.5, dur: 0.1, gain: 0.22, attack: 0.02 });
    }
  }

  punch() {
    if (!this._gate('punch', 55)) return;
    this._tone({ type: 'sine', freq: 150, freqTo: 48, dur: 0.2, gain: 0.75 });
    this._noise({ type: 'lowpass', freq: 420, freqTo: 120, dur: 0.11, gain: 0.55 });
    this._noise({ type: 'bandpass', freq: 1900, q: 1.6, dur: 0.045, gain: 0.32 });
  }

  hammer() {
    if (!this._gate('hammer', 70)) return;
    this._tone({ type: 'triangle', freq: 210, freqTo: 82, dur: 0.09, gain: 0.6 });
    this._tone({ type: 'sine', freq: 84, freqTo: 42, dur: 0.24, gain: 0.8 });
    this._noise({ type: 'bandpass', freq: 880, q: 3.5, dur: 0.075, gain: 0.5 });
    this._noise({ type: 'lowpass', freq: 300, dur: 0.14, gain: 0.45 });
    // 금속 링은 사인/트라이앵글 벨 대신 짧은 금속성 노이즈로
    this._noise({ type: 'bandpass', freq: 1500, freqTo: 1150, q: 5, dur: 0.11, gain: 0.12, delay: 0.005 });
  }

  bat() {
    if (!this._gate('bat', 70)) return;
    this._noise({ type: 'highpass', freq: 1400, dur: 0.06, gain: 0.55 });
    this._tone({ type: 'square', freq: 330, freqTo: 150, dur: 0.075, gain: 0.32, lp: 2200 });
    this._noise({ type: 'bandpass', freq: 880, freqTo: 780, q: 7, dur: 0.2, gain: 0.16 });
    this._noise({ type: 'bandpass', freq: 1320, freqTo: 1220, q: 8, dur: 0.16, gain: 0.09, delay: 0.004 });
    this._tone({ type: 'sine', freq: 95, freqTo: 50, dur: 0.2, gain: 0.6 });
  }

  shurikenThrow() {
    if (!this._gate('shuT', 50)) return;
    this._noise({ type: 'highpass', freq: 3200, freqTo: 7000, dur: 0.13, gain: 0.28, attack: 0.02 });
  }
  shurikenHit() {
    if (!this._gate('shuH', 45)) return;
    this._noise({ type: 'bandpass', freq: 2600, freqTo: 1500, q: 2.6, dur: 0.1, gain: 0.3 });
    this._noise({ type: 'bandpass', freq: 2800, q: 2.5, dur: 0.05, gain: 0.42 });
    this._tone({ type: 'sine', freq: 120, freqTo: 60, dur: 0.1, gain: 0.4 });
  }

  gun() {
    // 묵직한 샷건 발사음 — 밝은 탄피 "띵" 소리 제거, 저역 위주 폭발 + 산탄 퍼짐 노이즈
    if (!this._gate('gun', 70)) return;
    this._noise({ type: 'highpass', freq: 900, dur: 0.09, gain: 0.8 });
    this._noise({ type: 'lowpass', freq: 1200, freqTo: 140, dur: 0.34, gain: 0.95 });
    this._noise({ type: 'bandpass', freq: 420, q: 0.9, dur: 0.3, gain: 0.5, delay: 0.02 });
    this._tone({ type: 'sine', freq: 120, freqTo: 38, dur: 0.24, gain: 0.9 });
    this._tone({ type: 'triangle', freq: 66, freqTo: 34, dur: 0.36, gain: 0.5, delay: 0.02 });
    // 약실 딸깍 (노이즈 틱)
    this._noise({ type: 'bandpass', freq: 1700, q: 5, dur: 0.045, gain: 0.12, delay: 0.42 });
    this._noise({ type: 'bandpass', freq: 1100, q: 4, dur: 0.04, gain: 0.08, delay: 0.5 });
  }

  rifle() {
    // 돌격소총 발사음 — 짧고 찰진 중·저역 크래클 (높은 "띵" 없음)
    if (!this._gate('rifle', 55)) return;
    this._noise({ type: 'highpass', freq: 700, dur: 0.045, gain: 0.55 });
    this._noise({ type: 'lowpass', freq: 1100, freqTo: 160, dur: 0.13, gain: 0.75 });
    this._noise({ type: 'bandpass', freq: 320, q: 1.1, dur: 0.1, gain: 0.38, delay: 0.01 });
    this._tone({ type: 'sine', freq: 138, freqTo: 46, dur: 0.11, gain: 0.7 });
    this._noise({ type: 'bandpass', freq: 1500, q: 4, dur: 0.03, gain: 0.08, delay: 0.12 });
  }

  sniperShot() {
    // 묵직한 대구경 볼트액션 저격총성 — 저역 위주 폭발 + 긴 잔향 (고음 벨·차임 없음)
    if (!this._gate('sniper', 90)) return;
    this._noise({ type: 'highpass', freq: 800, dur: 0.08, gain: 0.7 });
    this._noise({ type: 'lowpass', freq: 1500, freqTo: 110, dur: 0.5, gain: 0.95 });
    this._noise({ type: 'bandpass', freq: 340, q: 0.8, dur: 0.42, gain: 0.55, delay: 0.02 });
    this._tone({ type: 'sine', freq: 108, freqTo: 32, dur: 0.36, gain: 1.0 });
    this._tone({ type: 'triangle', freq: 58, freqTo: 28, dur: 0.55, gain: 0.55, delay: 0.02 });
    this._noise({ type: 'lowpass', freq: 180, dur: 1.1, gain: 0.28, attack: 0.08, delay: 0.12 });
    // 볼트 당김 (낮은 철컥)
    this._noise({ type: 'bandpass', freq: 640, q: 3, dur: 0.05, gain: 0.16, delay: 0.62 });
    this._noise({ type: 'bandpass', freq: 520, q: 3, dur: 0.05, gain: 0.14, delay: 0.8 });
  }

  // 총알 적중음 — 저~중음의 묵직한 "퍽/탁" + 짧은 노이즈 어택 (고음 벨·차임 없음)
  //  · part:'head' 는 살짝 더 선명·묵직하게, power 로 샷건·레일건(강) 대비 AR(약) 세기 조절
  //  · 샷건 산탄 8발이 동시에 적중해도 _gate 로 한 번만 → 소리가 찢어지지 않음
  bulletHit(opts = {}) {
    const head = opts.part === 'head';
    const power = Math.max(0.25, Math.min(1.15, opts.power ?? 0.7));
    if (!this._gate(head ? 'bulletHitHead' : 'bulletHit', head ? 70 : 55)) return;
    const g = power;
    // 짧은 노이즈 어택 — 찰진 "탁/퍽" (대역은 저·중음만)
    this._noise({ type: 'bandpass', freq: head ? 980 : 640, freqTo: head ? 340 : 220, q: 1.2, dur: 0.075, gain: 0.5 * g, attack: 0.0015 });
    this._noise({ type: 'lowpass', freq: 540, freqTo: 140, dur: 0.11, gain: 0.45 * g, attack: 0.001 });
    // 묵직한 저역 타격
    this._tone({ type: 'sine', freq: head ? 195 : 136, freqTo: 46, dur: head ? 0.19 : 0.16, gain: 0.72 * g });
    this._tone({ type: 'triangle', freq: 86, freqTo: 40, dur: head ? 0.22 : 0.16, gain: 0.36 * g, delay: 0.004 });
    if (head) {
      // 헤드샷: 살짝 더 선명한 중역 크랙 + 저역 보강 (여전히 저·중음 — 벨 톤 아님)
      this._noise({ type: 'bandpass', freq: 1250, freqTo: 480, q: 2.0, dur: 0.065, gain: 0.34 * g, delay: 0.004 });
      this._tone({ type: 'square', freq: 230, freqTo: 110, dur: 0.055, gain: 0.18 * g, lp: 900, delay: 0.003 });
    }
  }

  // ── 폭발 계열 ──────────────────────────────────────────────
  pinPull() {
    if (!this._gate('pin', 60)) return;
    this._noise({ type: 'bandpass', freq: 1900, freqTo: 1400, q: 3, dur: 0.05, gain: 0.2 });
    this._noise({ type: 'bandpass', freq: 3400, q: 4, dur: 0.035, gain: 0.24 });
  }
  throwWhoosh() {
    if (!this._gate('whoosh', 60)) return;
    this._noise({ type: 'bandpass', freq: 380, freqTo: 900, q: 1.1, dur: 0.22, gain: 0.24, attack: 0.05 });
  }

  fuse(dur = 1.7) {
    if (!this._gate('fuse', 80)) return;
    this._noise({ type: 'highpass', freq: 4200, dur: dur, gain: 0.11, attack: 0.05, hold: dur * 0.6, holdGain: 0.85 });
    // 높은 "삐-삐" 비프 제거 → 낮고 짧은 지글/틱
    for (let i = 0; i < 4; i++) {
      const d = dur * (0.15 + i * 0.2);
      if (d < dur) { this._noise({ type: 'bandpass', freq: 520, q: 3, dur: 0.03, gain: 0.14, delay: d }); this._tone({ type: 'sine', freq: 165, freqTo: 120, dur: 0.035, gain: 0.08, delay: d }); }
    }
  }

  explosion(size = 1) {
    if (!this._gate('explosion', 45)) return;
    const s = Math.max(0.5, Math.min(1.6, size));
    this._noise({ type: 'lowpass', freq: 2600, freqTo: 70, dur: 0.9 * s + 0.2, gain: 0.95, attack: 0.004 });
    this._noise({ type: 'highpass', freq: 1600, dur: 0.07, gain: 0.6 });
    this._tone({ type: 'sine', freq: 96, freqTo: 26, dur: 0.85 * s, gain: 1.0 });
    this._tone({ type: 'triangle', freq: 58, freqTo: 30, dur: 1.2 * s, gain: 0.55, delay: 0.03 });
    this._noise({ type: 'lowpass', freq: 140, dur: 1.6 * s, gain: 0.4, attack: 0.1, delay: 0.12 });
    this._noise({ type: 'bandpass', freq: 700, q: 0.8, dur: 0.5, gain: 0.25, delay: 0.16 });
  }

  rocketLaunch() {
    if (!this._gate('rocket', 80)) return;
    this._noise({ type: 'bandpass', freq: 260, freqTo: 2400, q: 0.9, dur: 0.45, gain: 0.65, attack: 0.04 });
    this._noise({ type: 'lowpass', freq: 900, freqTo: 200, dur: 0.6, gain: 0.4, delay: 0.05 });
    this._tone({ type: 'sawtooth', freq: 110, freqTo: 260, dur: 0.4, gain: 0.16, lp: 800 });
  }

  meteorWhistle() {
    if (!this._gate('meteor', 100)) return;
    this._tone({ type: 'sine', freq: 1600, freqTo: 260, dur: 0.95, gain: 0.22, attack: 0.08 });
    this._noise({ type: 'bandpass', freq: 1800, freqTo: 300, q: 1.6, dur: 0.95, gain: 0.4, attack: 0.1 });
  }

  shatter() {
    if (!this._gate('shatter', 60)) return;
    this._noise({ type: 'highpass', freq: 2400, dur: 0.34, gain: 0.55 });
    // 얼음 부서지는 노이즈 파편 (높은 사인 "쨍그랑" 벨 제거)
    for (let i = 0; i < 9; i++) {
      const f = 1100 + Math.random() * 1900;
      this._noise({ type: 'bandpass', freq: f, freqTo: f * 0.8, q: 3.2, dur: 0.12 + Math.random() * 0.14, gain: 0.14 + Math.random() * 0.1, delay: Math.random() * 0.22 });
    }
    this._noise({ type: 'lowpass', freq: 380, freqTo: 120, dur: 0.2, gain: 0.5 });
    this._tone({ type: 'sine', freq: 110, freqTo: 50, dur: 0.18, gain: 0.55 });
  }

  frozenComplete() {
    if (!this._gate('frozenC', 120)) return;
    // 반짝이는 고음 차임 제거 → 고요한 서리 결정 노이즈 + 낮은 웅웅
    this._noise({ type: 'bandpass', freq: 2600, freqTo: 1500, q: 2.4, dur: 0.3, gain: 0.22 });
    this._noise({ type: 'highpass', freq: 3600, dur: 0.24, gain: 0.09 });
    this._tone({ type: 'sine', freq: 150, freqTo: 95, dur: 0.24, gain: 0.16 });
  }

  // ── 충돌/더미 ──────────────────────────────────────────────
  thud(speed = 6) {
    if (!this._gate('thud', 55)) return;
    const v = Math.max(0.15, Math.min(1, (speed - 4) / 14));
    this._noise({ type: 'lowpass', freq: 260 + v * 200, dur: 0.14, gain: 0.5 * v });
    this._tone({ type: 'sine', freq: 110 + v * 30, freqTo: 46, dur: 0.17, gain: 0.75 * v });
  }

  respawnDrop() {
    if (!this._gate('respawn', 150)) return;
    // 삐용 상승 차임 제거 → 바람을 가르고 내려오는 낮은 스우시 + 착지 쿵
    this._noise({ type: 'bandpass', freq: 900, freqTo: 300, q: 1.2, dur: 0.42, gain: 0.22, attack: 0.12 });
    this._noise({ type: 'bandpass', freq: 520, freqTo: 240, q: 1.6, dur: 0.26, gain: 0.16, delay: 0.22 });
    this._tone({ type: 'sine', freq: 180, freqTo: 85, dur: 0.22, gain: 0.22, delay: 0.34 });
  }
  landThud() { this.thud(8); }

  // v11: 초거대 거인 발소리 — 묵직한 초저음 쿵 (power 0..1, 거인 ×20은 1)
  giantStep(power = 1) {
    if (!this._gate('giantStep', 230)) return;
    const g = Math.max(0.35, Math.min(1, 0.5 + 0.5 * (power || 0)));
    this._noise({ type: 'lowpass', freq: 95, freqTo: 38, dur: 0.44, gain: 0.62 * g });
    this._tone({ type: 'sine', freq: 52, freqTo: 22, dur: 0.52, gain: 0.88 * g });
    this._tone({ type: 'triangle', freq: 86, freqTo: 34, dur: 0.24, gain: 0.26 * g });
  }

  // ── v11: 거대 고양이 · 거대 개 — 고음 띵 금지, 묵직한 저음 계열 ──
  // 거대 고양이의 낮은 야옹 (미-야옹~ 끝에 음이 올랐다 내려온다)
  petMeow() {
    if (!this._gate('petMeow', 900)) return;
    this._tone({ type: 'sawtooth', freq: 96, freqTo: 158, dur: 0.32, gain: 0.3, lp: 520, attack: 0.05 });
    this._tone({ type: 'triangle', freq: 158, freqTo: 78, dur: 0.5, gain: 0.42, delay: 0.3, attack: 0.04 });
    this._noise({ type: 'bandpass', freq: 420, freqTo: 240, q: 1.4, dur: 0.55, gain: 0.12, delay: 0.08, attack: 0.06 });
  }

  // 거대 개의 낮은 멍멍 두 번 (월월!)
  petBark() {
    if (!this._gate('petBark', 800)) return;
    for (const d of [0, 0.24]) {
      this._tone({ type: 'sawtooth', freq: 92, freqTo: 54, dur: 0.2, gain: 0.42, lp: 420, delay: d, attack: 0.02 });
      this._noise({ type: 'lowpass', freq: 300, freqTo: 110, dur: 0.18, gain: 0.34, delay: d });
    }
  }
  // 발굽 소리처럼 묵직한 펫 발걸음
  petStep() {
    if (!this._gate('petStep', 240)) return;
    this._noise({ type: 'lowpass', freq: 110, freqTo: 48, dur: 0.26, gain: 0.46 });
    this._tone({ type: 'sine', freq: 62, freqTo: 30, dur: 0.3, gain: 0.62 });
  }
  // 더미를 물어 씹는 소리 (우적우적 · 바삭)
  petChomp() {
    if (!this._gate('petChomp', 180)) return;
    this._noise({ type: 'bandpass', freq: 340, freqTo: 120, q: 1.1, dur: 0.14, gain: 0.46 });
    this._tone({ type: 'sine', freq: 84, freqTo: 38, dur: 0.2, gain: 0.55 });
  }
  petChew(kind = 'dog') {
    if (!this._gate('petChew', 150)) return;
    this._noise({ type: 'bandpass', freq: kind === 'cat' ? 300 : 260, freqTo: 96, q: 1.3, dur: 0.12, gain: 0.36 });
    this._tone({ type: 'triangle', freq: 72, freqTo: 34, dur: 0.14, gain: 0.34 });
    if (kind === 'dog') this._tone({ type: 'sawtooth', freq: 58, freqTo: 40, dur: 0.28, gain: 0.16, lp: 220, attack: 0.05 }); // 으르렁
  }
  // 꿀꺽 — 삼키는 저음
  petGulp() {
    if (!this._gate('petGulp', 200)) return;
    this._tone({ type: 'sine', freq: 98, freqTo: 34, dur: 0.34, gain: 0.62 });
    this._noise({ type: 'lowpass', freq: 240, freqTo: 90, dur: 0.24, gain: 0.3, delay: 0.05 });
  }

  // ══════════════════════ v13: 💛 언더테일 캐릭터 — 소환·시전·스킬 12종·피격·격파 ══════════════════════
  // 모두 450Hz 이하 저음·신스 계열 (고음 "띵" 절대 금지)
  utSummon() {
    if (!this._gate('utSummon', 140)) return;
    this._tone({ type: 'sawtooth', freq: 132, freqTo: 48, dur: 0.28, gain: 0.32, lp: 520 });
    this._tone({ type: 'sine', freq: 74, freqTo: 34, dur: 0.34, gain: 0.5 });
    this._noise({ type: 'lowpass', freq: 320, freqTo: 120, dur: 0.24, gain: 0.28 });
  }
  utCast() {
    if (!this._gate('utCast', 120)) return;
    this._tone({ type: 'sawtooth', freq: 58, freqTo: 112, dur: 0.24, gain: 0.17, lp: 380, attack: 0.03 });
    this._noise({ type: 'lowpass', freq: 150, freqTo: 420, dur: 0.22, gain: 0.15, attack: 0.04 });
  }
  utHurt() {
    if (!this._gate('utHurt', 70)) return;
    this._tone({ type: 'sine', freq: 112, freqTo: 54, dur: 0.14, gain: 0.32 });
    this._noise({ type: 'lowpass', freq: 520, freqTo: 130, dur: 0.1, gain: 0.24 });
  }
  utDown() {
    if (!this._gate('utDown', 260)) return;
    this._tone({ type: 'sine', freq: 76, freqTo: 24, dur: 0.72, gain: 0.72 });
    this._tone({ type: 'sawtooth', freq: 92, freqTo: 38, dur: 0.42, gain: 0.3, lp: 320 });
    this._noise({ type: 'lowpass', freq: 460, freqTo: 70, dur: 0.5, gain: 0.46 });
    this._tone({ type: 'square', freq: 52, freqTo: 28, dur: 0.3, gain: 0.16, lp: 240, delay: 0.05 });
  }
  utClear() {
    if (!this._gate('utClear', 200)) return;
    this._noise({ type: 'bandpass', freq: 200, freqTo: 680, q: 0.8, dur: 0.3, gain: 0.28 });
    this._tone({ type: 'sawtooth', freq: 48, freqTo: 96, dur: 0.3, gain: 0.2, lp: 320 });
  }
  utFrozen() {
    if (!this._gate('utFrozen', 180)) return;
    this._noise({ type: 'highpass', freq: 2400, dur: 0.26, gain: 0.35 });
    this._tone({ type: 'triangle', freq: 140, freqTo: 60, dur: 0.2, gain: 0.24 });
  }
  utSkill(sound = 'utBlaster') {
    switch (sound) {
      case 'utBlaster':
        if (!this._gate('utBlaster', 120)) return;
        this._tone({ type: 'sawtooth', freq: 92, freqTo: 30, dur: 0.5, gain: 0.4, lp: 320 });
        this._noise({ type: 'bandpass', freq: 880, freqTo: 180, q: 0.8, dur: 0.42, gain: 0.5 });
        this._tone({ type: 'sine', freq: 62, freqTo: 24, dur: 0.6, gain: 0.56 });
        this._tone({ type: 'square', freq: 50, freqTo: 28, dur: 0.3, gain: 0.15, lp: 260 });
        break;
      case 'utBone':
        if (!this._gate('utBone', 120)) return;
        for (const d of [0, 0.12]) {
          this._noise({ type: 'bandpass', freq: 720, freqTo: 220, q: 1.0, dur: 0.2, gain: 0.4, delay: d });
          this._tone({ type: 'square', freq: 112, freqTo: 54, dur: 0.18, gain: 0.22, lp: 420, delay: d });
          this._tone({ type: 'sine', freq: 88, freqTo: 34, dur: 0.22, gain: 0.42, delay: d });
        }
        break;
      case 'utSpear':
        if (!this._gate('utSpear', 120)) return;
        for (const d of [0, 0.09, 0.18]) {
          this._tone({ type: 'sawtooth', freq: 250, freqTo: 90, dur: 0.26, gain: 0.2, lp: 620, delay: d });
          this._noise({ type: 'bandpass', freq: 1500, freqTo: 420, q: 1.2, dur: 0.24, gain: 0.28, delay: d });
        }
        this._tone({ type: 'sine', freq: 70, freqTo: 32, dur: 0.34, gain: 0.5, delay: 0.12 });
        break;
      case 'utVoid':
        if (!this._gate('utVoid', 200)) return;
        this._tone({ type: 'sawtooth', freq: 46, freqTo: 22, dur: 1.0, gain: 0.4, lp: 200, attack: 0.06 });
        this._tone({ type: 'sine', freq: 60, freqTo: 26, dur: 0.8, gain: 0.6, attack: 0.05 });
        this._noise({ type: 'lowpass', freq: 190, freqTo: 60, dur: 0.9, gain: 0.4, attack: 0.05 });
        this._noise({ type: 'lowpass', freq: 420, freqTo: 70, dur: 0.5, gain: 0.5, delay: 0.5 });
        this._tone({ type: 'sine', freq: 44, freqTo: 20, dur: 0.5, gain: 0.6, delay: 0.5 });
        break;
      case 'utTrident':
        if (!this._gate('utTrident', 140)) return;
        this._noise({ type: 'bandpass', freq: 380, freqTo: 120, q: 0.9, dur: 0.36, gain: 0.5 });
        this._tone({ type: 'sawtooth', freq: 80, freqTo: 36, dur: 0.5, gain: 0.36, lp: 300 });
        this._tone({ type: 'sine', freq: 90, freqTo: 28, dur: 0.6, gain: 0.56 });
        this._noise({ type: 'lowpass', freq: 520, freqTo: 120, dur: 0.6, gain: 0.3, delay: 0.14 });
        break;
      case 'utPellet':
        if (!this._gate('utPellet', 100)) return;
        for (const d of [0, 0.07, 0.14, 0.21]) {
          this._noise({ type: 'bandpass', freq: 430, freqTo: 160, q: 1.2, dur: 0.07, gain: 0.24, delay: d });
          this._tone({ type: 'sine', freq: 132, freqTo: 70, dur: 0.07, gain: 0.26, delay: d });
        }
        break;
      case 'utSlash':
        if (!this._gate('utSlash', 110)) return;
        this._noise({ type: 'bandpass', freq: 1600, freqTo: 260, q: 0.9, dur: 0.16, gain: 0.5 });
        this._tone({ type: 'sawtooth', freq: 152, freqTo: 48, dur: 0.24, gain: 0.34, lp: 420 });
        this._tone({ type: 'sine', freq: 72, freqTo: 30, dur: 0.32, gain: 0.46, delay: 0.05 });
        break;
      case 'utStar':
        if (!this._gate('utStar', 150)) return;
        [196, 247, 294, 392].forEach((f, i) => this._tone({ type: 'triangle', freq: f, freqTo: f * 0.75, dur: 0.14, gain: 0.16, delay: i * 0.07 }));
        this._noise({ type: 'bandpass', freq: 1200, freqTo: 300, q: 0.8, dur: 0.55, gain: 0.36, delay: 0.22 });
        this._tone({ type: 'sine', freq: 70, freqTo: 30, dur: 0.5, gain: 0.46, delay: 0.24 });
        break;
      case 'utZap':
        if (!this._gate('utZap', 110)) return;
        for (const d of [0, 0.12]) {
          this._tone({ type: 'sawtooth', freq: 70, freqTo: 58, dur: 0.24, gain: 0.28, lp: 340, delay: d });
          this._noise({ type: 'bandpass', freq: 520, freqTo: 180, q: 2, dur: 0.2, gain: 0.3, delay: d });
        }
        break;
      case 'utWeb':
        if (!this._gate('utWeb', 120)) return;
        for (const d of [0, 0.1]) {
          this._noise({ type: 'bandpass', freq: 300, freqTo: 90, q: 1.8, dur: 0.16, gain: 0.36, delay: d });
          this._tone({ type: 'triangle', freq: 150, freqTo: 80, dur: 0.2, gain: 0.24, delay: d });
        }
        break;
      case 'utTear':
        if (!this._gate('utTear', 100)) return;
        for (const d of [0.05, 0.16, 0.27, 0.38]) {
          this._tone({ type: 'sine', freq: 185, freqTo: 92, dur: 0.12, gain: 0.22, delay: d });
          this._noise({ type: 'lowpass', freq: 400, dur: 0.08, gain: 0.12, delay: d });
        }
        break;
      case 'utDisco':
      default:
        if (!this._gate('utDisco', 140)) return;
        for (const d of [0, 0.18, 0.36]) this._tone({ type: 'sawtooth', freq: 98, freqTo: 82, dur: 0.18, gain: 0.3, lp: 420, delay: d });
        this._tone({ type: 'square', freq: 65, dur: 0.2, gain: 0.16, lp: 300, delay: 0.09 });
        this._noise({ type: 'bandpass', freq: 800, q: 1.1, dur: 0.1, gain: 0.18, delay: 0.27 });
        this._tone({ type: 'sine', freq: 84, freqTo: 40, dur: 0.32, gain: 0.4 });
        break;
    }
  }

  ko() {
    if (!this._gate('ko', 250)) return;
    this.explosion(1.2);
    // 밝은 상승 화음("따라라-띵") 제거 → 낮은 브라스 묵직한 충격 + 환호 노이즈
    for (let i = 0; i < 3; i++) this._tone({ type: 'sawtooth', freq: 98 - i * 22, freqTo: 58 - i * 10, dur: 0.24, gain: 0.16, delay: 0.12 + i * 0.07, lp: 520 });
    this._tone({ type: 'sine', freq: 70, freqTo: 34, dur: 0.5, gain: 0.4, delay: 0.1 });
    // 환호성: 밴드패스 노이즈 웨이브
    this._noise({ type: 'bandpass', freq: 900, q: 0.7, dur: 1.1, gain: 0.16, attack: 0.2, hold: 0.4, holdGain: 0.8, delay: 0.1 });
    this._noise({ type: 'bandpass', freq: 1400, q: 0.9, dur: 0.9, gain: 0.1, attack: 0.25, delay: 0.2 });
  }

  // ── v8 신규 무기 효과음 (고음 "띵" 금지 — 모두 450Hz 이하의 저·중음 + 노이즈 계열) ──
  chainsawRev() {
    if (!this._gate('chainsawRev', 110)) return;
    this._tone({ type: 'sawtooth', freq: 62, freqTo: 92, dur: 0.11, gain: 0.26, lp: 520 });
    this._noise({ type: 'bandpass', freq: 620, freqTo: 980, q: 0.8, dur: 0.11, gain: 0.26, attack: 0.01 });
    this._tone({ type: 'square', freq: 96, freqTo: 128, dur: 0.09, gain: 0.1, lp: 420 });
  }
  axeSwing() {
    if (!this._gate('axeSwing', 60)) return;
    this._noise({ type: 'bandpass', freq: 200, freqTo: 620, q: 1.0, dur: 0.26, gain: 0.34, attack: 0.06 });
    this._tone({ type: 'sine', freq: 120, freqTo: 70, dur: 0.2, gain: 0.16, attack: 0.05 });
  }
  axeHit() {
    if (!this._gate('axeHit', 60)) return;
    this._tone({ type: 'sine', freq: 118, freqTo: 40, dur: 0.26, gain: 0.85 });
    this._noise({ type: 'lowpass', freq: 520, freqTo: 110, dur: 0.2, gain: 0.6 });
    this._noise({ type: 'bandpass', freq: 340, q: 3.2, dur: 0.12, gain: 0.42 });
    this._noise({ type: 'bandpass', freq: 180, q: 2, dur: 0.16, gain: 0.3, delay: 0.01 });
  }
  saberSwing() {
    if (!this._gate('saberSwing', 70)) return;
    this._noise({ type: 'bandpass', freq: 170, freqTo: 440, q: 1.4, dur: 0.24, gain: 0.3, attack: 0.04 });
    this._tone({ type: 'sawtooth', freq: 96, freqTo: 132, dur: 0.22, gain: 0.16, lp: 360, attack: 0.03 });
  }
  saberHit() {
    if (!this._gate('saberHit', 60)) return;
    this._noise({ type: 'bandpass', freq: 260, freqTo: 130, q: 1.2, dur: 0.16, gain: 0.4 });
    this._tone({ type: 'sawtooth', freq: 110, freqTo: 60, dur: 0.2, gain: 0.24, lp: 420 });
    this._tone({ type: 'sine', freq: 140, freqTo: 55, dur: 0.18, gain: 0.4 });
  }
  maceSwing() {
    if (!this._gate('maceSwing', 70)) return;
    this._noise({ type: 'bandpass', freq: 160, freqTo: 460, q: 0.9, dur: 0.3, gain: 0.32, attack: 0.08 });
    this._tone({ type: 'sine', freq: 104, freqTo: 66, dur: 0.24, gain: 0.16, attack: 0.06 });
  }
  maceSlam() {
    if (!this._gate('maceSlam', 80)) return;
    this._tone({ type: 'sine', freq: 98, freqTo: 34, dur: 0.32, gain: 1.0 });
    this._tone({ type: 'triangle', freq: 62, freqTo: 28, dur: 0.38, gain: 0.5, delay: 0.01 });
    this._noise({ type: 'lowpass', freq: 480, freqTo: 100, dur: 0.24, gain: 0.62 });
    this._noise({ type: 'bandpass', freq: 300, q: 4, dur: 0.14, gain: 0.38 });
    this._noise({ type: 'bandpass', freq: 180, q: 2.5, dur: 0.2, gain: 0.3, delay: 0.015 });
  }
  smgShot() {
    if (!this._gate('smg', 26)) return;
    this._noise({ type: 'highpass', freq: 420, dur: 0.035, gain: 0.42 });
    this._noise({ type: 'lowpass', freq: 880, freqTo: 180, dur: 0.085, gain: 0.62 });
    this._tone({ type: 'sine', freq: 128, freqTo: 50, dur: 0.08, gain: 0.55 });
    this._noise({ type: 'bandpass', freq: 280, q: 1.1, dur: 0.07, gain: 0.3, delay: 0.008 });
  }
  minigunShot() {
    if (this._gate && !this._gate('minigunShot', 62)) return;
    if (!this._gate('minigun', 18)) return;
    this._noise({ type: 'bandpass', freq: 320, q: 0.7, dur: 0.05, gain: 0.5 });
    this._noise({ type: 'lowpass', freq: 1020, freqTo: 220, dur: 0.075, gain: 0.6 });
    this._tone({ type: 'sine', freq: 98, freqTo: 40, dur: 0.075, gain: 0.62 });
    this._tone({ type: 'sawtooth', freq: 72, freqTo: 58, dur: 0.05, gain: 0.16, lp: 300 });
  }
  grenadeLaunch() {
    if (!this._gate('grenadeL', 90)) return;
    this._tone({ type: 'sine', freq: 128, freqTo: 46, dur: 0.2, gain: 0.78 });
    this._noise({ type: 'lowpass', freq: 760, freqTo: 180, dur: 0.18, gain: 0.5 });
    this._tone({ type: 'square', freq: 86, freqTo: 60, dur: 0.08, gain: 0.12, lp: 340 });
  }
  grenadeBounce() {
    if (!this._gate('grenadeB', 55)) return;
    this._tone({ type: 'sine', freq: 150, freqTo: 66, dur: 0.09, gain: 0.4 });
    this._noise({ type: 'bandpass', freq: 300, q: 3.4, dur: 0.07, gain: 0.3 });
  }
  plasmaShot() {
    if (!this._gate('plasmaS', 80)) return;
    this._tone({ type: 'sawtooth', freq: 190, freqTo: 74, dur: 0.22, gain: 0.26, lp: 620 });
    this._tone({ type: 'sine', freq: 120, freqTo: 52, dur: 0.24, gain: 0.5 });
    this._noise({ type: 'bandpass', freq: 360, freqTo: 160, q: 1.6, dur: 0.2, gain: 0.32, attack: 0.01 });
  }
  flareShot() {
    if (!this._gate('flare', 90)) return;
    this._tone({ type: 'sine', freq: 140, freqTo: 58, dur: 0.2, gain: 0.72 });
    this._noise({ type: 'lowpass', freq: 620, freqTo: 160, dur: 0.16, gain: 0.46 });
  }
  airstrikeWhistle() {
    if (!this._gate('airW', 200)) return;
    // 내려꽂히는 저음 흼 — 450Hz 이하
    this._tone({ type: 'sine', freq: 430, freqTo: 110, dur: 0.85, gain: 0.2, attack: 0.1 });
    this._noise({ type: 'bandpass', freq: 420, freqTo: 130, q: 1.8, dur: 0.85, gain: 0.3, attack: 0.1 });
  }
  c4Place() {
    if (!this._gate('c4p', 60)) return;
    this._noise({ type: 'lowpass', freq: 560, freqTo: 200, dur: 0.06, gain: 0.2 });
    this._tone({ type: 'sine', freq: 160, freqTo: 96, dur: 0.07, gain: 0.18 });
  }
  c4Detonate() {
    if (!this._gate('c4d', 120)) return;
    this._tone({ type: 'square', freq: 300, freqTo: 420, dur: 0.22, gain: 0.09, lp: 800 });
    this._noise({ type: 'lowpass', freq: 900, freqTo: 120, dur: 0.4, gain: 0.5, delay: 0.2 });
    this._tone({ type: 'sine', freq: 82, freqTo: 30, dur: 0.5, gain: 0.6, delay: 0.2 });
  }

  // ── v16: ⚔️🏰 중세시대 무기 11종 효과음 (고음 "띵" 금지 — 모두 450Hz 이하 저·중음 + 노이즈 계열) ──
  swordSwing() {
    if (!this._gate('swordSwing', 55)) return;
    this._noise({ type: 'bandpass', freq: 380, freqTo: 1500, q: 1.4, dur: 0.18, gain: 0.3, attack: 0.03 });
    this._noise({ type: 'highpass', freq: 2200, freqTo: 4200, dur: 0.1, gain: 0.1, attack: 0.02 });
    this._tone({ type: 'sine', freq: 128, freqTo: 82, dur: 0.14, gain: 0.14, attack: 0.03 });
  }
  greatSwing() {
    if (!this._gate('greatSwing', 75)) return;
    this._noise({ type: 'bandpass', freq: 150, freqTo: 560, q: 1.0, dur: 0.34, gain: 0.38, attack: 0.07 });
    this._tone({ type: 'sine', freq: 92, freqTo: 58, dur: 0.28, gain: 0.2, attack: 0.06 });
    this._noise({ type: 'lowpass', freq: 420, dur: 0.2, gain: 0.16, delay: 0.05 });
  }
  warhammerSwing() {
    if (!this._gate('warHamSwing', 90)) return;
    this._noise({ type: 'bandpass', freq: 115, freqTo: 380, q: 0.9, dur: 0.38, gain: 0.4, attack: 0.1 });
    this._tone({ type: 'sine', freq: 82, freqTo: 52, dur: 0.3, gain: 0.22, attack: 0.08 });
  }
  knifeSwing() {
    if (!this._gate('knifeSwing', 40)) return;
    this._noise({ type: 'highpass', freq: 1700, freqTo: 3900, dur: 0.085, gain: 0.24, attack: 0.012 });
    this._noise({ type: 'bandpass', freq: 820, freqTo: 1700, q: 1.8, dur: 0.1, gain: 0.16, attack: 0.02 });
  }
  butterflyFlip() {
    if (!this._gate('bfFlip', 70)) return;
    this._noise({ type: 'bandpass', freq: 1250, freqTo: 820, q: 4, dur: 0.035, gain: 0.2 });
    this._noise({ type: 'bandpass', freq: 980, freqTo: 640, q: 4, dur: 0.035, gain: 0.18, delay: 0.09 });
    this._noise({ type: 'bandpass', freq: 740, freqTo: 520, q: 4, dur: 0.03, gain: 0.14, delay: 0.19 });
  }
  excaliburSwing() {
    if (!this._gate('excalSwing', 80)) return;
    this._noise({ type: 'bandpass', freq: 130, freqTo: 420, q: 1.1, dur: 0.3, gain: 0.34, attack: 0.05 });
    this._tone({ type: 'sine', freq: 88, freqTo: 72, dur: 0.34, gain: 0.24, attack: 0.04 });
    this._tone({ type: 'triangle', freq: 146, freqTo: 118, dur: 0.26, gain: 0.14, attack: 0.05 });
    this._noise({ type: 'bandpass', freq: 340, freqTo: 430, q: 2.5, dur: 0.28, gain: 0.14, delay: 0.04 });
  }
  slingshotShot() {
    if (!this._gate('slingshot', 60)) return;
    this._tone({ type: 'triangle', freq: 215, freqTo: 88, dur: 0.11, gain: 0.4 });
    this._noise({ type: 'bandpass', freq: 720, freqTo: 280, q: 1.5, dur: 0.07, gain: 0.28, attack: 0.005 });
    this._tone({ type: 'sine', freq: 128, freqTo: 70, dur: 0.09, gain: 0.22, delay: 0.01 });
  }
  bowShot() {
    if (!this._gate('bowShot', 70)) return;
    this._noise({ type: 'bandpass', freq: 520, freqTo: 190, q: 1.3, dur: 0.09, gain: 0.32, attack: 0.004 });
    this._tone({ type: 'triangle', freq: 168, freqTo: 76, dur: 0.12, gain: 0.34 });
    this._noise({ type: 'bandpass', freq: 380, freqTo: 900, q: 1.1, dur: 0.16, gain: 0.16, delay: 0.04 });
  }
  crossbowShot() {
    if (!this._gate('crossbow', 80)) return;
    this._tone({ type: 'sine', freq: 152, freqTo: 48, dur: 0.18, gain: 0.72 });
    this._noise({ type: 'lowpass', freq: 920, freqTo: 190, dur: 0.13, gain: 0.52 });
    this._noise({ type: 'bandpass', freq: 1150, q: 4, dur: 0.035, gain: 0.2, delay: 0.01 });
    this._noise({ type: 'bandpass', freq: 420, q: 2, dur: 0.08, gain: 0.22, delay: 0.02 });
  }
  nailgunShot() {
    if (!this._gate('nailgun', 26)) return;
    this._noise({ type: 'bandpass', freq: 760, freqTo: 320, q: 1.2, dur: 0.045, gain: 0.34 });
    this._noise({ type: 'lowpass', freq: 460, freqTo: 200, dur: 0.055, gain: 0.3 });
    this._tone({ type: 'square', freq: 188, freqTo: 118, dur: 0.04, gain: 0.12, lp: 780 });
    this._tone({ type: 'sine', freq: 112, freqTo: 64, dur: 0.055, gain: 0.2 });
  }
  revolverShot() {
    if (!this._gate('revolver', 85)) return;
    this._noise({ type: 'highpass', freq: 620, dur: 0.055, gain: 0.66 });
    this._noise({ type: 'lowpass', freq: 1250, freqTo: 110, dur: 0.3, gain: 0.9 });
    this._tone({ type: 'sine', freq: 114, freqTo: 36, dur: 0.24, gain: 0.92 });
    this._tone({ type: 'triangle', freq: 60, freqTo: 30, dur: 0.3, gain: 0.46, delay: 0.02 });
    // 해머 코킹 철컥
    this._noise({ type: 'bandpass', freq: 1500, q: 5, dur: 0.04, gain: 0.14, delay: 0.3 });
    this._noise({ type: 'bandpass', freq: 1050, q: 4, dur: 0.04, gain: 0.1, delay: 0.38 });
  }

  // ── 지속형 루프 (전기·냉동·화염·블랙홀) ────────────────────
  setLoop(name, on, intensity = 1) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    let L = this.loops[name];
    if (!L) {
      if (!on) return;
      L = this._makeLoop(name);
      if (!L) return;
      this.loops[name] = L;
    }
    const g = L.gain.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(on ? Math.min(1, intensity) : 0.0001, now, on ? 0.03 : 0.06);
    if (L.timer && !on) { clearInterval(L.timer); L.timer = null; }
    if (!L.timer && on && L.makeTimer) L.timer = L.makeTimer();
    if (L.timer && on) L.timerOn = true;
  }

  stopAllLoops() { for (const k of Object.keys(this.loops)) this.setLoop(k, false); }

  _makeLoop(name) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    // 마스터 버스로 연결 — 이 연결이 빠져 루프(태이저·냉동·화염·블랙홀)가 전부 무음이었다
    out.connect(this.out);
    const nodes = [];
    let timer = null, makeTimer = null;
    if (name === 'taser') {
      // 고주파 지직 + 60Hz 웅웅
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 78;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 156;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.6;
      const g1 = ctx.createGain(); g1.gain.value = 0.1;
      o1.connect(g1); o2.connect(g1); g1.connect(bp);
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 4200; hf.Q.value = 0.9;
      const ng = ctx.createGain(); ng.gain.value = 0.34;
      ns.connect(hf); hf.connect(ng);
      // AM 변조 (38Hz)
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 37;
      const lg = ctx.createGain(); lg.gain.value = 0.22;
      lfo.connect(lg); lg.connect(ng.gain);
      const am = ctx.createGain(); am.gain.value = 1;
      bp.connect(am); ng.connect(am); am.connect(out);
      nodes.push(o1, o2, lfo, ns);
      makeTimer = () => setInterval(() => {
        if (out.gain.value > 0.05) {
          // 스파크 탁탁 (높은 사각 삑 소리 제거 → 노이즈 스파크만)
          this._noise({ type: 'bandpass', freq: 3200 + Math.random() * 2500, q: 3, dur: 0.035, gain: 0.32 + Math.random() * 0.2 });
          if (Math.random() < 0.4) this._noise({ type: 'bandpass', freq: 1200 + Math.random() * 1400, q: 4, dur: 0.025, gain: 0.14 });
        }
      }, 85);
      timer = makeTimer();
    } else if (name === 'freeze') {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 1240;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 1660;
      const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 620;
      const g1 = ctx.createGain(); g1.gain.value = 0.05; const g2 = ctx.createGain(); g2.gain.value = 0.036; const g3 = ctx.createGain(); g3.gain.value = 0.055;
      o1.connect(g1); o2.connect(g2); o3.connect(g3);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 7.5;
      const lg = ctx.createGain(); lg.gain.value = 0.025;
      lfo.connect(lg); lg.connect(g1.gain); lg.connect(g2.gain);
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4200;
      const ng = ctx.createGain(); ng.gain.value = 0.08;
      ns.connect(hp); hp.connect(ng);
      g1.connect(out); g2.connect(out); g3.connect(out); ng.connect(out);
      nodes.push(o1, o2, o3, lfo, ns);
      makeTimer = () => setInterval(() => {
        if (out.gain.value > 0.05) {
          // 서리 결정 반짝임 — 높은 사인 핑 대신 부드러운 노이즈 크래클
          this._noise({ type: 'bandpass', freq: 1800 + Math.random() * 1800, q: 3.5, dur: 0.07, gain: 0.09 });
        }
      }, 130);
      timer = makeTimer();
    } else if (name === 'flame') {
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.55;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
      const g = ctx.createGain(); g.gain.value = 0.4;
      // 거친 변조
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 13;
      const lg = ctx.createGain(); lg.gain.value = 0.16;
      lfo.connect(lg); lg.connect(g.gain);
      // 저음 으르렁
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 62;
      const og = ctx.createGain(); og.gain.value = 0.07; const olp = ctx.createBiquadFilter(); olp.type = 'lowpass'; olp.frequency.value = 320;
      o1.connect(olp); olp.connect(og);
      ns.connect(bp); bp.connect(lp); lp.connect(g); g.connect(out); og.connect(out);
      nodes.push(ns, lfo, o1);
      makeTimer = () => setInterval(() => {
        if (out.gain.value > 0.05 && Math.random() < 0.75) {
          this._noise({ type: 'bandpass', freq: 1800 + Math.random() * 2500, q: 2.5, dur: 0.03, gain: 0.16 + Math.random() * 0.12 });
        }
      }, 70);
      timer = makeTimer();
    } else if (name === 'chainsaw') {
      // 전기톱 엔진: 낮은 톱니 엔진 웅웅 + 거친 그라인드 노이즈
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 58;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 87;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 1.4;
      const g1 = ctx.createGain(); g1.gain.value = 0.2;
      o1.connect(lp); o2.connect(lp); lp.connect(g1);
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 640; bp.Q.value = 0.7;
      const ng = ctx.createGain(); ng.gain.value = 0.3;
      ns.connect(bp); bp.connect(ng);
      // 톱니 회전 변조(24Hz)
      const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 24;
      const lg = ctx.createGain(); lg.gain.value = 0.12;
      lfo.connect(lg); lg.connect(ng.gain); lg.connect(g1.gain);
      const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 116;
      const g3 = ctx.createGain(); g3.gain.value = 0.08;
      o3.connect(g3);
      g1.connect(out); ng.connect(out); g3.connect(out);
      nodes.push(o1, o2, o3, lfo, ns);
    } else if (name === 'saber') {
      // 광선검 험: 낮고 부드러운 웅웅 (86Hz + 129Hz) + 느린 숨쉬는 변조
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 86;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 129;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340; lp.Q.value = 2.2;
      const g1 = ctx.createGain(); g1.gain.value = 0.5;
      o1.connect(lp); o2.connect(lp); lp.connect(g1);
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 3.4;
      const lg = ctx.createGain(); lg.gain.value = 0.16;
      lfo.connect(lg); lg.connect(g1.gain);
      g1.connect(out);
      nodes.push(o1, o2, lfo);
    } else if (name === 'blackhole') {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
      const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 69;
      const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 92;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240; lp.Q.value = 3;
      const g1 = ctx.createGain(); g1.gain.value = 0.5;
      o1.connect(g1); o2.connect(g1); o3.connect(g1); g1.connect(lp);
      // 웅장한 웅웅 LFO
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 2.2;
      const lg = ctx.createGain(); lg.gain.value = 0.22;
      lfo.connect(lg); lg.connect(g1.gain);
      const o4 = ctx.createOscillator(); o4.type = 'sawtooth'; o4.frequency.value = 140;
      const lp2 = ctx.createBiquadFilter(); lp2.type = 'bandpass'; lp2.frequency.value = 600; lp2.Q.value = 2;
      const g2 = ctx.createGain(); g2.gain.value = 0.07;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.6; const lg2 = ctx.createGain(); lg2.gain.value = 160;
      lfo2.connect(lg2); lg2.connect(lp2.frequency); o4.connect(lp2); lp2.connect(g2);
      // 흡입 바람
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 1.4;
      const ng = ctx.createGain(); ng.gain.value = 0.16;
      ns.connect(bp); bp.connect(ng);
      const lfo3 = ctx.createOscillator(); lfo3.frequency.value = 5; const lg3 = ctx.createGain(); lg3.gain.value = 260;
      lfo3.connect(lg3); lg3.connect(bp.frequency);
      lp.connect(out); g2.connect(out); ng.connect(out);
      nodes.push(o1, o2, o3, o4, lfo, lfo2, lfo3, ns);
    } else return null;
    const now = ctx.currentTime;
    for (const n of nodes) { if (n.start) n.start(now); }
    return { gain: out, nodes, timer, makeTimer };
  }

  // 연소 크래클 (불붙은 더미)
  crackle(dt, on) {
    if (!on || !this._ok() || this.muted) return;
    this._crackleT -= dt;
    if (this._crackleT <= 0) {
      this._crackleT = 0.08 + Math.random() * 0.18;
      this._noise({ type: 'bandpass', freq: 1500 + Math.random() * 2800, q: 3, dur: 0.03, gain: 0.07 + Math.random() * 0.08 });
    }
  }
}
