// RAGDOL 오디오 QA — 첫 제스처 언락 · AudioContext 상태 · master→comp→destination 배선 ·
// AnalyserNode 실제 출력 파형 · 모든 효과음 · 루프 · 음소거 버튼 · interrupted 복구 · iOS audioSession
// 실행: qa/run.sh qa/audio.mjs   (로컬)   /   URL=https://... qa/run.sh qa/audio.mjs (라이브)
import { chromium } from '/workspace/.headless/node_modules/playwright/index.mjs';

const URL = process.env.URL || 'http://127.0.0.1:8877/index.html?noshadow=1&noreload=1';
let pass = 0, fail = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (c) pass++; else fail++; };

const b = await chromium.launch({ args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--autoplay-policy=user-gesture-required'] });

// ── 1. 데스크톱: 첫 클릭 언락 + 배선 + 모든 소리 출력 ─────────
{
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
  await p.addInitScript(() => {
    // iOS 17+ navigator.audioSession 모의 객체
    try {
      const as = { type: 'auto' };
      Object.defineProperty(navigator, 'audioSession', { value: as, configurable: true });
    } catch { /* ignore */ }
    // 연결(배선) 기록
    window.__qaEdges = [];
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      try { window.__qaEdges.push([this.constructor.name, dest && dest.constructor ? dest.constructor.name : '?']); } catch { /* ignore */ }
      return orig.call(this, dest, ...rest);
    };
  });
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  const pre = await p.evaluate(() => ({
    ctx: !!__ragdol.audio.ctx, mute: __ragdol.save.mute,
    btn: document.getElementById('btn-mute').textContent, session: navigator.audioSession.type,
  }));
  check(pre.ctx === false, '첫 제스처 전에는 AudioContext 를 만들지 않음');
  check(pre.mute === false && pre.btn === '🔊', `기본 음소거 아님 · 버튼 ${pre.btn}`);

  // 사용자 제스처(클릭)로 언락
  await p.mouse.click(590, 300);
  await p.waitForFunction(() => __ragdol.audio.ctx && __ragdol.audio.ctx.state === 'running', null, { timeout: 15000 }).catch(() => {});
  const st = await p.evaluate(() => ({
    state: __ragdol.audio.ctx && __ragdol.audio.ctx.state,
    hasMaster: !!__ragdol.audio.master, hasComp: !!__ragdol.audio.comp,
    compIsCompressor: __ragdol.audio.comp instanceof DynamicsCompressorNode,
    edges: window.__qaEdges,
    session: navigator.audioSession.type,
    btn: document.getElementById('btn-mute').textContent,
    unlocked: __ragdol.audio._unlocked, handlers: !!__ragdol.audio._unlockHandlers,
    dest: __ragdol.audio.comp && __ragdol.audio.comp.context.destination === __ragdol.audio.ctx.destination,
  }));
  check(st.state === 'running', `첫 클릭 후 AudioContext.state === running (${st.state})`);
  check(st.hasMaster && st.hasComp && st.compIsCompressor && st.dest, 'master(GainNode) · comp(DynamicsCompressor) · destination 존재');
  check(st.edges.some((e) => e[0] === 'GainNode' && e[1] === 'DynamicsCompressorNode'), '배선: GainNode → DynamicsCompressorNode');
  check(st.edges.some((e) => e[0] === 'DynamicsCompressorNode' && e[1] === 'AudioDestinationNode'), '배선: DynamicsCompressorNode → AudioDestinationNode');
  check(st.session === 'playback', `navigator.audioSession.type = playback (${st.session})`);
  check(st.btn === '🔊', `언락 후 음소거 버튼 ${st.btn}`);
  check(st.unlocked === true && st.handlers === false, '언락 완료 후 제스처 리스너 정리됨');

  // AnalyserNode 를 master 출력에 연결해 실제 파형 측정
  await p.evaluate(() => {
    const a = __ragdol.audio, ctx = a.ctx;
    const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0;
    a.master.connect(an);
    window.__qaAn = an;
    window.__qaMeasure = async (ms = 260) => {
      const buf = new Float32Array(an.fftSize);
      let peak = 0, sum = 0, n = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        an.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; sum += buf[i] * buf[i]; n++; }
        await new Promise((r) => setTimeout(r, 14));
      }
      return { peak: +peak.toFixed(4), rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(5) };
    };
  });

  // 대표 효과음별 실제 출력
  const sounds = [
    ['punch', 'punch()'], ['hammer', 'hammer()'], ['bat', 'bat()'], ['gun', 'gun()'], ['rifle', 'rifle()'], ['explosion', 'explosion(1)'],
    ['swingKatana', 'swing("katana")'], ['swingHammer', 'swing("hammer")'], ['shurikenThrow', 'shurikenThrow()'], ['shurikenHit', 'shurikenHit()'],
    ['shatter', 'shatter()'], ['frozenComplete', 'frozenComplete()'], ['ko', 'ko()'], ['rocketLaunch', 'rocketLaunch()'],
    ['meteorWhistle', 'meteorWhistle()'], ['thud', 'thud(10)'], ['pinPull', 'pinPull()'], ['throwWhoosh', 'throwWhoosh()'],
    ['fuse', 'fuse(0.4)'], ['respawnDrop', 'respawnDrop()'], ['comboUp', 'comboUp(3)'], ['heal', 'heal()'],
    ['buy', 'buy()'], ['click', 'click()'], ['deny', 'deny()'], ['equip', 'equip()'],
    ['bulletHitBody', 'bulletHit({ power: 0.8 })'], ['bulletHitHead', 'bulletHit({ part: "head", power: 1.1 })'], ['sniperShot', 'sniperShot()'],
  ];
  const silent = [];
  for (const [name, call] of sounds) {
    const r = await p.evaluate(async (c) => {
      const a = __ragdol.audio; a._last = {};
      // eslint-disable-next-line no-new-func
      new Function('a', `a.${c}`)(a);
      return await window.__qaMeasure(200);
    }, call);
    if (!(r.peak > 0.002)) silent.push(`${name}(${JSON.stringify(r)})`);
  }
  check(silent.length === 0, `효과음 ${sounds.length}종 모두 AnalyserNode 에서 비-0 파형 (무음: ${silent.length ? silent.join(', ') : '없음'})`);
  const punchR = await p.evaluate(async () => { const a = __ragdol.audio; a._last = {}; a.punch(); return await window.__qaMeasure(220); });
  console.log('     punch 파형', JSON.stringify(punchR));
  check(punchR.peak > 0.02, `펀치 타격 피크 ${punchR.peak} (충분한 레벨)`);

  // ── "띵!" 소리 제거 검증 ──
  // ① coin / uiOpen / uiClose 는 완전 무음 (코인 획득 "띵" 소리 없음)
  for (const [name, call] of [['coin', 'coin(2)'], ['uiOpen', 'uiOpen()'], ['uiClose', 'uiClose()']]) {
    await p.waitForTimeout(450);
    const r = await p.evaluate(async (c) => { const a = __ragdol.audio; a._last = {}; new Function('a', `a.${c}`)(a); return await window.__qaMeasure(220); }, call);
    check(r.peak <= 0.0005, `띵 제거: ${name}() 무음 (peak ${r.peak})`);
  }
  // ② _tone/_noise 를 가로채 UI·피드백 효과음에 높은 벨·차임(고음 사인/트라이앵글/스퀘어)이 없는지 소스 수준 감사
  const toneAudit = await p.evaluate(() => {
    const a = __ragdol.audio; const origT = a._tone, origN = a._noise; const out = {};
    const cases = [['click', []], ['uiOpen', []], ['uiClose', []], ['coin', [3]], ['buy', []], ['heal', []], ['equip', []], ['comboUp', [3]], ['respawnDrop', []], ['frozenComplete', []], ['ko', []], ['pinPull', []], ['fuse', [0.4]], ['deny', []], ['bulletHit', [{ part: 'head', power: 1.1 }]], ['bulletHit', [{ power: 0.8 }], 'bulletHitBody'], ['sniperShot', []]];
    for (const [m, args, label] of cases) {
      const tones = []; let noises = 0;
      a._tone = (o) => tones.push({ type: o.type || 'sine', freq: o.freq || 0, freqTo: o.freqTo ?? o.freq ?? 0 });
      a._noise = () => { noises++; };
      a._last = {};
      try { a[m](...args); } catch (e) { /* ignore */ }
      out[label || m] = { tones, noises };
    }
    a._tone = origT; a._noise = origN;
    return out;
  });
  const silentMethods = ['coin', 'uiOpen', 'uiClose'].filter((m) => toneAudit[m].tones.length === 0 && toneAudit[m].noises === 0);
  check(silentMethods.length === 3, `띵 제거: coin/uiOpen/uiClose 는 소리를 전혀 만들지 않음 (${silentMethods.join(', ')})`);
  const lowLimit = { click: 450, buy: 450, heal: 450, equip: 450, comboUp: 450, respawnDrop: 450, deny: 450 };
  const highTones = [];
  for (const [m, limit] of Object.entries(lowLimit)) {
    for (const t of toneAudit[m].tones) if (Math.max(t.freq, t.freqTo) >= limit) highTones.push(`${m}:${t.type}@${Math.round(Math.max(t.freq, t.freqTo))}Hz`);
  }
  check(highTones.length === 0, `띵 제거: UI·피드백 효과음은 모두 낮은 음(<450Hz)만 사용 (${highTones.join(', ') || '고음 없음'})`);
  const bellTones = [];
  for (const m of ['frozenComplete', 'ko', 'pinPull', 'fuse']) {
    for (const t of toneAudit[m].tones) if (Math.max(t.freq, t.freqTo) >= 1000) bellTones.push(`${m}:${t.type}@${Math.round(Math.max(t.freq, t.freqTo))}Hz`);
  }
  check(bellTones.length === 0, `띵 제거: ko/frozenComplete/pinPull/fuse 에 높은 벨 톤 없음 (${bellTones.join(', ') || '없음'})`);
  const coinAny = toneAudit.buy.tones.length + toneAudit.buy.noises;
  check(coinAny > 0 && toneAudit.heal.noises > 0 && toneAudit.equip.noises > 0 && toneAudit.click.noises > 0, '띵 대체: buy/heal/equip/click 은 낮고 묵직한 클릭·스우시로 대체됨');
  // ③ 총 타격음(bulletHit) · 저격총성(sniperShot): 노이즈 어택 + 저~중음만 (고음 띵 없음)
  const hitHigh = [];
  for (const m of ['bulletHit', 'bulletHitBody', 'sniperShot']) {
    for (const t of toneAudit[m].tones) if (Math.max(t.freq, t.freqTo) >= 450) hitHigh.push(`${m}:${t.type}@${Math.round(Math.max(t.freq, t.freqTo))}Hz`);
  }
  check(toneAudit.bulletHit.noises > 0 && toneAudit.bulletHitBody.noises > 0 && toneAudit.sniperShot.noises > 0 && hitHigh.length === 0,
    `🔫 총 타격음·저격총성: 노이즈 어택 + 저~중음(<450Hz)만 — 고음 띵 없음 (${hitHigh.join(', ') || '고음 없음'})`);
  const headAudit = await p.evaluate(() => {
    const a = __ragdol.audio; const origT = a._tone, origN = a._noise;
    const run = (arg) => { const tones = []; let noises = 0; a._tone = (o) => tones.push(o); a._noise = () => { noises++; }; a._last = {}; a.bulletHit(arg); return { tones, noises }; };
    const body = run({ power: 0.8 });
    const head = run({ part: 'head', power: 1.1 });
    a._tone = origT; a._noise = origN;
    return { body, head };
  });
  check(headAudit.head.tones.length > headAudit.body.tones.length && headAudit.head.noises > headAudit.body.noises && headAudit.head.tones.some((t) => t.type === 'square') && !headAudit.body.tones.some((t) => t.type === 'square'),
    `🔫 헤드샷 적중음 차별화: 일반 ${headAudit.body.tones.length + headAudit.body.noises}요소 → 헤드샷 ${headAudit.head.tones.length + headAudit.head.noises}요소 (중역 크랙·저역 보강 추가)`);
  // 샷건 산탄 8펠릿이 동시에 적중해도 게이트로 한 번만 (소리 찢어짐 방지)
  const gateRes = await p.evaluate(async () => {
    const a = __ragdol.audio; const origT = a._tone, origN = a._noise; let tones = 0, noises = 0;
    a._tone = () => { tones++; }; a._noise = () => { noises++; };
    a._last = {};
    const one = (() => { tones = 0; noises = 0; a._last = {}; a.bulletHit({ power: 0.85 }); return tones + noises; })();
    tones = 0; noises = 0; a._last = {};
    for (let i = 0; i < 8; i++) a.bulletHit({ power: 0.85 }); // 같은 프레임 산탄 8발
    const burst = tones + noises;
    a._tone = origT; a._noise = origN;
    return { one, burst };
  });
  check(gateRes.one > 0 && gateRes.burst === gateRes.one, `🔫 샷건 산탄 8펠릿 동시 적중 → 게이트로 1회만 재생 (1회 ${gateRes.one}요소 · 8연속 ${gateRes.burst}요소)`);
  // 실제 출력: bulletHit / sniperShot 변조 지속시간(짧고 묵직) 측정
  const hitWave = await p.evaluate(async () => { const a = __ragdol.audio; a._last = {}; a.bulletHit({ part: 'head', power: 1.1 }); return await window.__qaMeasure(260); });
  check(hitWave.peak > 0.05 && hitWave.rms > 0.005, `🔫 bulletHit 실제 파형 peak ${hitWave.peak} · rms ${hitWave.rms}`);

  // 루프(태이저·냉동·화염·블랙홀)
  const loopRes = {};
  for (const name of ['taser', 'freeze', 'flame', 'blackhole']) {
    loopRes[name] = await p.evaluate(async (n) => {
      const a = __ragdol.audio; a._last = {};
      a.setLoop(n, true, 0.95);
      const on = await window.__qaMeasure(340);
      a.setLoop(n, false);
      await new Promise((r) => setTimeout(r, 320));
      const off = await window.__qaMeasure(180);
      return { on, off };
    }, name);
  }
  const loopBad = Object.entries(loopRes).filter(([, v]) => !(v.on.rms > 0.0005));
  const loopOffBad = Object.entries(loopRes).filter(([, v]) => !(v.off.rms < 0.02));
  check(loopBad.length === 0, `지속 루프 4종 켜짐 시 비-0 파형 (${Object.entries(loopRes).map(([k, v]) => `${k}:${v.on.rms}`).join(' ')})`);
  check(loopOffBad.length === 0, `지속 루프 끄면 감쇠 (${Object.entries(loopRes).map(([k, v]) => `${k}:${v.off.rms}`).join(' ')})`);

  // 음소거 버튼: 🔊 → 🔇(gain 0, 무음) → 🔊(gain 0.85, 소리)
  await p.evaluate(() => { document.getElementById('btn-mute').click(); });
  await p.waitForTimeout(260);
  const m1 = await p.evaluate(async () => {
    const a = __ragdol.audio; a._last = {}; a.punch();
    return { mute: __ragdol.save.mute, btn: document.getElementById('btn-mute').textContent, gain: +a.master.gain.value.toFixed(3), wave: await window.__qaMeasure(200), title: document.getElementById('btn-mute').title };
  });
  check(m1.mute === true && m1.btn === '🔇' && m1.gain < 0.01 && m1.wave.peak < 0.01, `음소거 클릭 → 🔇 · master gain ${m1.gain} · 파형 peak ${m1.wave.peak}`);
  await p.evaluate(() => { document.getElementById('btn-mute').click(); });
  await p.waitForTimeout(260);
  const m2 = await p.evaluate(async () => {
    const a = __ragdol.audio; a._last = {}; a.click();
    const wave = await window.__qaMeasure(220);
    return { mute: __ragdol.save.mute, btn: document.getElementById('btn-mute').textContent, gain: +a.master.gain.value.toFixed(3), state: a.ctx.state, wave, session: navigator.audioSession.type };
  });
  check(m2.mute === false && m2.btn === '🔊' && m2.gain > 0.7 && m2.state === 'running' && m2.wave.peak > 0.002, `음소거 해제 클릭 → 🔊 · gain ${m2.gain} · state ${m2.state} · 소리 peak ${m2.wave.peak} · 세션 ${m2.session}`);

  // 'interrupted' 상태 복구 시뮬레이션 (iOS 앱 전환·화면 잠금 후)
  const rec = await p.evaluate(async () => {
    const a = __ragdol.audio, ctx = a.ctx;
    let fake = 'interrupted';
    Object.defineProperty(ctx, 'state', { configurable: true, get: () => fake });
    let resumeCalls = 0;
    const origResume = ctx.resume.bind(ctx);
    ctx.resume = () => { resumeCalls++; return origResume(); };
    ctx.dispatchEvent(new Event('statechange'));
    const armed = !!a._unlockHandlers;
    const btnInterrupted = document.getElementById('btn-mute').textContent;
    const before = resumeCalls;
    a.ensure();                      // 다음 제스처에서 호출되는 경로
    const afterGesture = resumeCalls - before;
    // 제스처 뒤 interrupted 해제되어 running 으로 돌아온 상황
    fake = 'running';
    ctx.dispatchEvent(new Event('statechange'));
    const unlocked = a._unlocked, handlersAfter = !!a._unlockHandlers;
    const btnRunning = document.getElementById('btn-mute').textContent;
    delete ctx.state;
    return { armed, btnInterrupted, afterGesture, unlocked, handlersAfter, btnRunning, realState: ctx.state };
  });
  check(rec.armed === true, "'interrupted' 진입 시 제스처 언락 리스너 재부착");
  check(rec.btnInterrupted === '🔈', `'interrupted' 중 음소거 버튼 상태 표시 ${rec.btnInterrupted}`);
  check(rec.afterGesture >= 1, `'interrupted' 상태에서 ensure() 가 resume() 호출 (${rec.afterGesture}회) — 이전 코드는 suspended 만 체크`);
  check(rec.unlocked === true && rec.handlersAfter === false && rec.btnRunning === '🔊' && rec.realState === 'running', `'running' 복귀 시 재잠금 해제·버튼 ${rec.btnRunning}`);
  check(errs.length === 0, `데스크톱 콘솔/페이지 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 2. 태블릿 터치(iPad 흉내): touchend 만으로 언락 + 음소거 저장값(true)에서 시작 ──
{
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
  await p.addInitScript(() => {
    try { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true }); } catch { /* ignore */ }
  });
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  // 터치 탭 (touchstart→touchend→click)
  await p.touchscreen.tap(600, 320);
  await p.waitForFunction(() => __ragdol.audio.ctx && __ragdol.audio.ctx.state === 'running', null, { timeout: 15000 }).catch(() => {});
  const t = await p.evaluate(() => ({
    state: __ragdol.audio.ctx && __ragdol.audio.ctx.state, session: navigator.audioSession.type,
    btn: document.getElementById('btn-mute').textContent, unlocked: __ragdol.audio._unlocked,
  }));
  check(t.state === 'running' && t.unlocked, `터치 탭 후 AudioContext running (${t.state})`);
  check(t.session === 'playback' && t.btn === '🔊', `터치 언락 시 audioSession=playback (${t.session}) · 버튼 ${t.btn}`);

  // 픽셀 1개만으로는 소리가 안 나는 게 정상 — 게임 액션(공격 버튼)으로 실제 소리까지 확인
  const atk = await p.evaluate(async () => {
    const g = __ragdol; g.save.unlocked.includes('punch') || g.save.unlocked.push('punch'); g.selectTool('punch');
    const a = g.audio, an = a.ctx.createAnalyser(); an.fftSize = 2048; a.master.connect(an);
    const btn = document.getElementById('btn-attack');
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' }));
    const buf = new Float32Array(an.fftSize);
    let peak = 0; const t0 = performance.now();
    while (performance.now() - t0 < 400) { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i])); await new Promise((r) => setTimeout(r, 14)); }
    btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch' }));
    return { peak: +peak.toFixed(4), state: a.ctx.state, tool: g.tool };
  });
  check(atk.peak > 0.005, `터치 공격 버튼 → 실제 파형 peak ${atk.peak} (state ${atk.state})`);

  // 음소거 저장값(true)으로 시작하는 세이브: 버튼 🔇 · audioSession 미적용 → 해제 시 바로 소리
  await p.evaluate(() => { const g = __ragdol; g.save.mute = true; g.persist(); });
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  const sm = await p.evaluate(() => ({ mute: __ragdol.save.mute, btn: document.getElementById('btn-mute').textContent, session: navigator.audioSession.type }));
  check(sm.mute === true && sm.btn === '🔇', `mute:true 세이브 복원 → 버튼 ${sm.btn}`);
  await p.touchscreen.tap(590, 300);
  const beforeUnmute = await p.evaluate(() => navigator.audioSession.type);
  await p.evaluate(() => document.getElementById('btn-mute').click());
  await p.waitForFunction(() => __ragdol.audio.ctx && __ragdol.audio.ctx.state === 'running' && !__ragdol.save.mute, null, { timeout: 10000 }).catch(() => {});
  const um = await p.evaluate(async () => {
    const a = __ragdol.audio, an = a.ctx.createAnalyser(); an.fftSize = 2048; a.master.connect(an);
    a._last = {}; a.punch();
    const buf = new Float32Array(an.fftSize); let peak = 0; const t0 = performance.now();
    while (performance.now() - t0 < 300) { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i])); await new Promise((r) => setTimeout(r, 14)); }
    return { mute: __ragdol.save.mute, state: a.ctx.state, btn: document.getElementById('btn-mute').textContent, session: navigator.audioSession.type, peak: +peak.toFixed(4) };
  });
  check(um.mute === false && um.btn === '🔊' && um.state === 'running' && um.session === 'playback' && um.peak > 0.005,
    `음소거 해제 직후 running · playback(${beforeUnmute}→${um.session}) · 파형 peak ${um.peak}`);
  check(errs.length === 0, `태블릿 콘솔/페이지 오류 0건 (${errs.length})`);
  await ctx.close();
}

// ── 3. 실제 플레이 경로: 클릭 → 펀치 타격 → 다이너마이트 폭발 → 태이저 빔 루프 → 재해 ──
{
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push('ERR ' + e.message); console.log('PAGEERROR', e.message); });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) { errs.push(m.text()); console.log('CONSOLE', m.text().slice(0, 200)); } });
  const waitFrames = (n = 3) => p.evaluate((n) => new Promise((res) => { const g = window.__ragdol; const t = g._frames + n; const iv = setInterval(() => { if (g._frames >= t) { clearInterval(iv); res(); } }, 25); }), n);
  await p.goto(URL, { waitUntil: 'load', timeout: 90000 });
  await p.waitForFunction(() => window.__ragdol && window.__ragdol._frames > 3, null, { timeout: 120000 });
  await p.mouse.click(590, 300); // 첫 제스처 언락
  await p.waitForFunction(() => __ragdol.audio.ctx && __ragdol.audio.ctx.state === 'running', null, { timeout: 15000 });
  await p.evaluate(() => {
    const g = window.__ragdol;
    for (const id of ['punch', 'hammer', 'bat', 'katana', 'bomb', 'dynamite', 'shuriken', 'taser', 'freeze', 'flame', 'gun', 'railgun', 'blackhole', 'meteor', 'rocket', 'medkit']) if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id);
    g.save.coins = 9999; g.ui.refreshAll();
    const ctx = g.audio.ctx, an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0; g.audio.master.connect(an);
    window.__qaAn = an;
    window.__qaPeak = async (ms = 400) => {
      const buf = new Float32Array(an.fftSize); let peak = 0; const t0 = performance.now();
      while (performance.now() - t0 < ms) { an.getFloatTimeDomainData(buf); for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i])); await new Promise((r) => setTimeout(r, 12)); }
      return +peak.toFixed(4);
    };
  });
  const lane = async () => {
    await p.evaluate(() => {
      const g = window.__ragdol, sb = g.sandbox;
      g.stopBeam && g.stopBeam(); g.endGrab(false); g.attackHeld = false;
      const dm = sb.dummies[0]; sb.reviveDummy(dm); dm.hp = dm.maxHp;
      dm.ai.x = -0.62; dm.ai.z = -14; dm.ai.state = 'idle'; dm.ai.waitT = 8; dm.ai.fleeT = 0; dm.grace = 99;
      if (dm.rd.state !== 'kin') { dm.rd.reset(dm.ai.x, dm.ai.z, 0, false); dm.rd.setKinematic(); }
      const pl = sb.player; pl.x = 0; pl.z = -16; pl.y = 0; pl.vx = 0; pl.vz = 0; pl.onGround = true;
      g.playerFacing = 0; g.cam.yaw = Math.PI; g.cam.pitch = 0.22; g.cam.zoomMul = 1; g.cam.target.set(pl.x, 1.42, pl.z);
      for (let i = 1; i < sb.dummies.length; i++) { const o = sb.dummies[i]; if (o.alive && Math.hypot(o.ai.x, o.ai.z + 14) < 7) { o.ai.x = i % 2 ? 26 : -26; o.ai.z = i % 3 ? 24 : -24; } }
    });
    await waitFrames(5);
  };
  const pick = async (id) => { await p.evaluate((id) => { const g = __ragdol; if (!g.save.unlocked.includes(id)) g.save.unlocked.push(id); g.selectTool(id); g.ui.refreshAll(); }, id); await p.waitForTimeout(90); await waitFrames(3); };

  // 👊 펀치 타격 (실제 툴바 클릭 + 캔버스 클릭)
  await lane(); await pick('punch');
  const p0 = await p.evaluate(() => ({ hp: __ragdol.sandbox.dummies[0].hp, state: __ragdol.audio.ctx.state }));
  await p.mouse.move(590, 410); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up();
  const punchPeak = await p.evaluate(() => window.__qaPeak(600));
  await p.waitForFunction((hp) => __ragdol.sandbox.dummies[0].hp < hp, p0.hp, { timeout: 15000 }).catch(() => {});
  const p1 = await p.evaluate(() => ({ hp: __ragdol.sandbox.dummies[0].hp, state: __ragdol.audio.ctx.state }));
  check(p1.hp < p0.hp && punchPeak > 0.01 && p1.state === 'running', `실제 펀치 타격: hp ${p0.hp}→${p1.hp.toFixed(1)} · 파형 peak ${punchPeak} · state ${p1.state}`);

  // 🧨 다이너마이트 폭발
  await lane(); await pick('dynamite');
  await p.mouse.move(590, 410); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up();
  let boomPeak = 0;
  { const t0 = Date.now(); while (Date.now() - t0 < 5000) { const pk = await p.evaluate(() => window.__qaPeak(400)); if (pk > boomPeak) boomPeak = pk; if (boomPeak > 0.3) break; } }
  await p.waitForTimeout(1500);
  const dyn = await p.evaluate(() => ({ hp: __ragdol.sandbox.dummies[0].hp, state: __ragdol.audio.ctx.state, dyn: __ragdol.dynamites.length }));
  check(boomPeak > 0.05 && dyn.state === 'running', `🧨 다이너마이트 폭발 파형 peak ${boomPeak} · 더미 hp ${dyn.hp.toFixed(1)} · state ${dyn.state}`);

  // ⚡ 태이저 빔(홀드) 루프 — 누르고 있는 동안 지속 출력
  await lane(); await pick('taser');
  await p.mouse.move(590, 410); await p.mouse.down();
  await p.waitForTimeout(250);
  const taserPeak = await p.evaluate(() => window.__qaPeak(500));
  await p.mouse.up();
  await p.waitForTimeout(600);
  check(taserPeak > 0.002, `⚡ 태이저 빔 홀드 중 루프 파형 peak ${taserPeak}`);

  // ☄️ 재해 이벤트(운석 비) — UI 메뉴로 발동
  await p.click('#btn-event', { force: true }); await p.waitForTimeout(120);
  await p.click('#event-menu button[data-ev="meteor"]', { force: true });
  let meteorPeak = 0;
  { const t0 = Date.now(); while (Date.now() - t0 < 6000) { const pk = await p.evaluate(() => window.__qaPeak(350)); if (pk > meteorPeak) meteorPeak = pk; } }
  check(meteorPeak > 0.02, `☄️ 운석 비 재해 발동 중 파형 peak ${meteorPeak}`);
  const fin = await p.evaluate(() => ({ state: __ragdol.audio.ctx.state, btn: document.getElementById('btn-mute').textContent, err: window.__ragdolError || null }));
  check(fin.state === 'running' && fin.btn === '🔊' && !fin.err, `플레이 후에도 AudioContext ${fin.state} · 버튼 ${fin.btn}`);
  check(errs.length === 0, `플레이 경로 콘솔/페이지 오류 0건 (${errs.length})`);
  await ctx.close();
}

await b.close();
console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail === 0 ? 0 : 1);
