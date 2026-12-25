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
  click() { if (this._gate('click', 40)) { this._tone({ type: 'triangle', freq: 720, freqTo: 880, dur: 0.05, gain: 0.12 }); } }
  uiOpen() { this._tone({ type: 'sine', freq: 520, freqTo: 780, dur: 0.11, gain: 0.14 }); }
  uiClose() { this._tone({ type: 'sine', freq: 700, freqTo: 470, dur: 0.1, gain: 0.12 }); }
  deny() { this._tone({ type: 'square', freq: 180, freqTo: 120, dur: 0.16, gain: 0.09, lp: 900 }); }

  coin(pitchStep = 0) {
    if (!this._gate('coin', 45)) return;
    const base = 988 * Math.pow(2, (pitchStep % 8) / 12);
    this._tone({ type: 'square', freq: base, dur: 0.06, gain: 0.055, lp: 5000 });
    this._tone({ type: 'square', freq: base * 1.335, dur: 0.13, gain: 0.05, delay: 0.055, lp: 6000 });
  }

  buy() {
    this._tone({ type: 'triangle', freq: 659, dur: 0.11, gain: 0.2 });
    this._tone({ type: 'triangle', freq: 880, dur: 0.11, gain: 0.2, delay: 0.09 });
    this._tone({ type: 'triangle', freq: 1319, dur: 0.3, gain: 0.22, delay: 0.18 });
    this._noise({ type: 'highpass', freq: 5000, dur: 0.3, gain: 0.05, delay: 0.18 });
  }
  heal() {
    if (!this._gate('heal', 90)) return;
    this._tone({ type: 'sine', freq: 620, dur: 0.1, gain: 0.16 });
    this._tone({ type: 'sine', freq: 780, dur: 0.1, gain: 0.16, delay: 0.08 });
    this._tone({ type: 'sine', freq: 1040, dur: 0.24, gain: 0.18, delay: 0.16 });
    this._noise({ type: 'highpass', freq: 6000, dur: 0.25, gain: 0.05, delay: 0.1 });
  }
  equip() {
    this._tone({ type: 'sine', freq: 620, freqTo: 980, dur: 0.08, gain: 0.14 });
    this._noise({ type: 'bandpass', freq: 2400, q: 2, dur: 0.05, gain: 0.08 });
  }
  comboUp(combo = 3) {
    const notes = [523, 659, 784, 988, 1175, 1319, 1568];
    const step = Math.min(notes.length - 1, Math.floor(combo / 5));
    const base = notes[Math.max(0, step)];
    this._tone({ type: 'triangle', freq: base, dur: 0.09, gain: 0.15 });
    this._tone({ type: 'triangle', freq: base * 1.5, dur: 0.16, gain: 0.14, delay: 0.06 });
  }

  // ── 스윙/타격 ──────────────────────────────────────────────
  swing(kind = 'punch') {
    if (!this._gate('swing', 35)) return;
    if (kind === 'katana') {
      this._noise({ type: 'highpass', freq: 2400, freqTo: 6500, dur: 0.13, gain: 0.3, attack: 0.015 });
      this._tone({ type: 'triangle', freq: 1750, freqTo: 1150, dur: 0.16, gain: 0.12 });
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
    this._tone({ type: 'triangle', freq: 1450, freqTo: 1100, dur: 0.12, gain: 0.09, delay: 0.005 });
  }

  bat() {
    if (!this._gate('bat', 70)) return;
    this._noise({ type: 'highpass', freq: 1400, dur: 0.06, gain: 0.55 });
    this._tone({ type: 'square', freq: 330, freqTo: 150, dur: 0.075, gain: 0.32, lp: 2200 });
    this._tone({ type: 'triangle', freq: 880, freqTo: 800, dur: 0.32, gain: 0.18 });
    this._tone({ type: 'triangle', freq: 1320, freqTo: 1240, dur: 0.26, gain: 0.1, delay: 0.004 });
    this._tone({ type: 'sine', freq: 95, freqTo: 50, dur: 0.2, gain: 0.6 });
  }

  shurikenThrow() {
    if (!this._gate('shuT', 50)) return;
    this._noise({ type: 'highpass', freq: 3200, freqTo: 7000, dur: 0.13, gain: 0.28, attack: 0.02 });
  }
  shurikenHit() {
    if (!this._gate('shuH', 45)) return;
    this._tone({ type: 'sine', freq: 2500, freqTo: 900, dur: 0.13, gain: 0.22 });
    this._noise({ type: 'bandpass', freq: 2800, q: 2.5, dur: 0.05, gain: 0.42 });
    this._tone({ type: 'sine', freq: 120, freqTo: 60, dur: 0.1, gain: 0.4 });
  }

  gun() {
    if (!this._gate('gun', 60)) return;
    this._noise({ type: 'highpass', freq: 1100, dur: 0.075, gain: 0.85 });
    this._noise({ type: 'lowpass', freq: 500, freqTo: 120, dur: 0.2, gain: 0.8 });
    this._tone({ type: 'sine', freq: 120, freqTo: 44, dur: 0.16, gain: 0.85 });
    // 탄피 딸랑
    this._tone({ type: 'sine', freq: 2600, dur: 0.05, gain: 0.08, delay: 0.34 });
    this._tone({ type: 'sine', freq: 3450, dur: 0.04, gain: 0.06, delay: 0.4 });
    this._tone({ type: 'sine', freq: 2900, dur: 0.04, gain: 0.045, delay: 0.47 });
  }

  // ── 폭발 계열 ──────────────────────────────────────────────
  pinPull() {
    if (!this._gate('pin', 60)) return;
    this._tone({ type: 'triangle', freq: 1900, freqTo: 1400, dur: 0.05, gain: 0.16 });
    this._noise({ type: 'bandpass', freq: 3400, q: 4, dur: 0.035, gain: 0.24 });
  }
  throwWhoosh() {
    if (!this._gate('whoosh', 60)) return;
    this._noise({ type: 'bandpass', freq: 380, freqTo: 900, q: 1.1, dur: 0.22, gain: 0.24, attack: 0.05 });
  }

  fuse(dur = 1.7) {
    if (!this._gate('fuse', 80)) return;
    this._noise({ type: 'highpass', freq: 4200, dur: dur, gain: 0.11, attack: 0.05, hold: dur * 0.6, holdGain: 0.85 });
    // 비프 비프
    for (let i = 0; i < 4; i++) {
      const d = dur * (0.15 + i * 0.2);
      if (d < dur) this._tone({ type: 'square', freq: 1850, dur: 0.045, gain: 0.05, delay: d, lp: 5000 });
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
    this._noise({ type: 'highpass', freq: 2600, dur: 0.34, gain: 0.6 });
    for (let i = 0; i < 9; i++) {
      const f = 1700 + Math.random() * 2600;
      this._tone({ type: 'sine', freq: f, freqTo: f * 0.82, dur: 0.2 + Math.random() * 0.2, gain: 0.1 + Math.random() * 0.08, delay: Math.random() * 0.22 });
    }
    this._tone({ type: 'sine', freq: 110, freqTo: 50, dur: 0.18, gain: 0.55 });
  }

  frozenComplete() {
    if (!this._gate('frozenC', 120)) return;
    this._tone({ type: 'sine', freq: 1180, freqTo: 2350, dur: 0.24, gain: 0.2 });
    this._tone({ type: 'sine', freq: 1770, freqTo: 3520, dur: 0.3, gain: 0.12, delay: 0.04 });
    this._noise({ type: 'highpass', freq: 5200, dur: 0.3, gain: 0.14 });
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
    this._noise({ type: 'bandpass', freq: 900, freqTo: 300, q: 1.2, dur: 0.42, gain: 0.22, attack: 0.12 });
    this._tone({ type: 'sine', freq: 500, freqTo: 1250, dur: 0.25, gain: 0.14, delay: 0.3 });
    this._tone({ type: 'triangle', freq: 1500, dur: 0.12, gain: 0.08, delay: 0.38 });
  }
  landThud() { this.thud(8); }

  ko() {
    if (!this._gate('ko', 250)) return;
    this.explosion(1.2);
    const chord = [523, 659, 784, 1047];
    chord.forEach((f, i) => this._tone({ type: 'sawtooth', freq: f, dur: 0.22, gain: 0.12, delay: 0.12 + i * 0.085, lp: 3200 }));
    // 환호성: 밴드패스 노이즈 웨이브
    this._noise({ type: 'bandpass', freq: 1100, q: 0.7, dur: 1.1, gain: 0.16, attack: 0.2, hold: 0.4, holdGain: 0.8, delay: 0.1 });
    this._noise({ type: 'bandpass', freq: 1700, q: 0.9, dur: 0.9, gain: 0.1, attack: 0.25, delay: 0.2 });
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
          // 스파크 탁탁
          this._noise({ type: 'bandpass', freq: 3200 + Math.random() * 2500, q: 3, dur: 0.035, gain: 0.32 + Math.random() * 0.2 });
          if (Math.random() < 0.4) this._tone({ type: 'square', freq: 900 + Math.random() * 1600, dur: 0.025, gain: 0.08, lp: 6000 });
        }
      }, 85);
      timer = makeTimer();
    } else if (name === 'freeze') {
      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 1860;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 2480;
      const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 930;
      const g1 = ctx.createGain(); g1.gain.value = 0.055; const g2 = ctx.createGain(); g2.gain.value = 0.04; const g3 = ctx.createGain(); g3.gain.value = 0.05;
      o1.connect(g1); o2.connect(g2); o3.connect(g3);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 7.5;
      const lg = ctx.createGain(); lg.gain.value = 0.025;
      lfo.connect(lg); lg.connect(g1.gain); lg.connect(g2.gain);
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200;
      const ng = ctx.createGain(); ng.gain.value = 0.09;
      ns.connect(hp); hp.connect(ng);
      g1.connect(out); g2.connect(out); g3.connect(out); ng.connect(out);
      nodes.push(o1, o2, o3, lfo, ns);
      makeTimer = () => setInterval(() => {
        if (out.gain.value > 0.05) {
          const f = 2400 + Math.random() * 2400;
          this._tone({ type: 'sine', freq: f, freqTo: f * 1.25, dur: 0.09, gain: 0.045 });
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
