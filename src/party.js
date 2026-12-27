// party.js — 서버 없이 GitHub Pages에서 동작하는 룸 기반 멀티플레이 (RAGDOL)
//  · 방 코드(영숫자 4자리)로 방을 만들고, 같은 코드로 들어온 친구와 만난다.
//  · 공개 WSS MQTT 중계(EMQX·HiveMQ)에 동시에 붙어 어느 쪽에 모여도 만난다. (외부 백엔드 없음)
//  · 같은 메시지가 중계 서버마다 두 번 도착할 수 있어 (보낸이 pid, 순번 seq)로 걸러 낸다.
//  · 테스트·로컬: MemoryHub(인메모리 루프백) 또는 BroadcastChannel(같은 브라우저의 탭끼리) 어댑터를 지원.
//  · 전송 계층과 무관하게 프로토콜은 하나: join / welcome / full / state / snap / ev / act / stage / bye

export const BROKERS = [
  { id: 'emqx', name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
  { id: 'hivemq', name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
];

export const TOPIC_PREFIX = 'ragdol-v5/';
export const MAX_PLAYERS = 8;
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O/1/I 처럼 헷갈리는 글자 제외
const JOIN_WAIT_MS = 15000;
const JOIN_RETRY_MS = 1300;
const STATE_MS = 90;         // 내 캐릭터(아바타) 상태 전송 주기
const SNAP_MS = 220;         // 호스트 → 게스트 더미 스냅샷 (저주기 보정)
const PEER_TIMEOUT_MS = 14000;
const CONNECT_TIMEOUT_MS = 9000;

export function makePid() {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

// 방 코드: 4자리 영숫자 (기본). 원하면 5~6자리도 가능.
export function makeRoomCode(len = 4) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export function normalizeRoomCode(raw) {
  if (!raw) return '';
  let out = '';
  for (const ch of String(raw).toUpperCase()) if (CODE_ALPHABET.indexOf(ch) >= 0) out += ch;
  return out.slice(0, 6);
}

export function isValidRoomCode(code) {
  if (!code || code.length < 3 || code.length > 6) return false;
  for (const ch of code) if (CODE_ALPHABET.indexOf(ch) < 0) return false;
  return true;
}

const encodeMsg = (t, p) => JSON.stringify({ t, p: p === undefined ? null : p });
function decodeMsg(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > 60000) return null;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o.t !== 'string') return null;
    return { t: o.t, p: o.p === undefined ? null : o.p, f: o.f, s: o.s };
  } catch (e) { return null; }
}

/* ─────────────────────────── MQTT (WSS) ─────────────────────────── */
function utf8Bytes(s) {
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
const mqttString = (s) => { const b = utf8Bytes(s); return [(b.length >> 8) & 255, b.length & 255].concat(b); };
function mqttLength(n) {
  const out = [];
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 0x80; out.push(d); } while (n > 0);
  return out;
}
const bytesOf = (arr) => new Uint8Array(arr);

// 최소 MQTT 3.1.1 over WebSocket 클라이언트 (CONNECT·SUBSCRIBE·PUBLISH·PINGREQ)
export class RelayClient {
  constructor(url) {
    this.url = url; this.ws = null; this.buf = new Uint8Array(0); this.pid = 1;
    this.connected = false; this.onPublish = null; this.onClose = null; this._pingTimer = null;
  }
  connect(clientId, timeoutMs) {
    const self = this;
    return new Promise((resolve, reject) => {
      if (typeof WebSocket === 'undefined') { reject(new Error('이 브라우저는 WebSocket을 지원하지 않습니다')); return; }
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { self.close(); } catch (e) { /* noop */ }
        reject(new Error('중계 서버 응답 없음'));
      }, timeoutMs || CONNECT_TIMEOUT_MS);
      let ws;
      try { ws = new WebSocket(self.url, ['mqtt']); } catch (e) { clearTimeout(timer); reject(e); return; }
      self.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        const body = mqttString('MQTT').concat([0x04, 0x02, 0x00, 0x3c]).concat(mqttString(clientId));
        ws.send(bytesOf([0x10].concat(mqttLength(body.length)).concat(body)));
      };
      ws.onerror = () => { if (settled) return; settled = true; clearTimeout(timer); reject(new Error('중계 서버 접속 실패')); };
      ws.onclose = () => {
        self.connected = false;
        if (self._pingTimer) { clearInterval(self._pingTimer); self._pingTimer = null; }
        if (!settled) { settled = true; clearTimeout(timer); reject(new Error('중계 서버가 연결을 닫았습니다')); return; }
        if (self.onClose) self.onClose();
      };
      ws.onmessage = (ev) => {
        let chunk;
        try { chunk = new Uint8Array(ev.data); } catch (e) { return; }
        const all = new Uint8Array(self.buf.length + chunk.length);
        all.set(self.buf); all.set(chunk, self.buf.length); self.buf = all;
        self.parse((type, payload) => {
          if (type === 2 && !settled) {
            settled = true; clearTimeout(timer);
            if (payload && payload.length >= 2 && payload[1] !== 0) { reject(new Error('중계 서버가 접속을 거부했습니다')); return; }
            self.connected = true;
            self.startPing();
            resolve(true);
          } else if (type === 3 && self.onPublish) {
            const m = self.decodePublish(payload);
            if (m) self.onPublish(m.topic, m.body);
          }
        });
      };
    });
  }
  parse(onPacket) {
    const b = this.buf; let i = 0;
    while (i < b.length) {
      const start = i;
      const type = b[i] >> 4; i++;
      let mult = 1, len = 0, d;
      do {
        if (i >= b.length) { this.buf = b.slice(start); return; }
        d = b[i++]; len += (d & 127) * mult; mult *= 128;
      } while (d & 128);
      if (i + len > b.length) { this.buf = b.slice(start); return; }
      const payload = b.slice(i, i + len); i += len;
      onPacket(type, payload);
    }
    this.buf = b.slice(i);
  }
  decodePublish(payload) {
    if (payload.length < 2) return null;
    const tl = (payload[0] << 8) | payload[1];
    if (2 + tl > payload.length) return null;
    let topic = '';
    for (let i = 0; i < tl; i++) topic += String.fromCharCode(payload[2 + i]);
    const bodyBytes = payload.subarray ? payload.subarray(2 + tl) : payload.slice(2 + tl);
    let body = '';
    if (typeof TextDecoder !== 'undefined') body = new TextDecoder('utf-8').decode(bodyBytes);
    else for (let j = 0; j < bodyBytes.length; j++) body += String.fromCharCode(bodyBytes[j]);
    return { topic, body };
  }
  startPing() {
    if (this._pingTimer) clearInterval(this._pingTimer);
    this._pingTimer = setInterval(() => { if (this.ws && this.ws.readyState === 1) this.ws.send(bytesOf([0xc0, 0x00])); }, 25000);
  }
  subscribe(topic) {
    if (!this.ws || this.ws.readyState !== 1) return;
    const id = this.pid++;
    const body = [(id >> 8) & 255, id & 255].concat(mqttString(topic)).concat([0x00]);
    this.ws.send(bytesOf([0x82].concat(mqttLength(body.length)).concat(body)));
  }
  publish(topic, text) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    const body = mqttString(topic).concat(utf8Bytes(text));
    this.ws.send(bytesOf([0x30].concat(mqttLength(body.length)).concat(body)));
    return true;
  }
  close() {
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    this.connected = false;
    if (this.ws) { try { this.ws.close(); } catch (e) { /* noop */ } this.ws = null; }
  }
}

/* ───────────────────── 같은 브라우저 탭끼리 (BroadcastChannel) ───────────────────── */
export class BroadcastTransport {
  constructor(channelName) {
    this.channelName = channelName; this.ch = null; this.connected = false; this.id = '';
    this.topic = ''; this.onPublish = null; this.onClose = null;
  }
  connect(clientId) {
    return new Promise((resolve, reject) => {
      if (typeof BroadcastChannel === 'undefined') { reject(new Error('이 브라우저는 로컬 멀티 채널(BroadcastChannel)을 지원하지 않습니다')); return; }
      try {
        this.id = clientId;
        this.ch = new BroadcastChannel(this.channelName);
        this.ch.onmessage = (ev) => {
          const d = ev.data;
          if (!d || typeof d.text !== 'string' || d.from === this.id) return;
          if (this.onPublish) this.onPublish(d.topic || this.topic, d.text);
        };
        this.connected = true;
        setTimeout(() => resolve(true), 5);
      } catch (e) { reject(e); }
    });
  }
  subscribe(topic) { this.topic = topic; }
  publish(topic, text) {
    if (!this.connected || !this.ch) return false;
    this.topic = topic;
    try { this.ch.postMessage({ topic, text, from: this.id }); return true; } catch (e) { return false; }
  }
  close() {
    const was = this.connected;
    this.connected = false;
    if (this.ch) { try { this.ch.close(); } catch (e) { /* noop */ } this.ch = null; }
    if (was && this.onClose) this.onClose();
  }
}

/* ───────────────────── 테스트용 메모리 중계 (인메모리 루프백) ───────────────────── */
export class MemoryHub {
  constructor() { this.topics = new Map(); this.delay = 1; }
  create() { return new MemoryClient(this); }
  deliver(topic, text) {
    const set = this.topics.get(topic);
    if (!set) return;
    for (const c of [...set]) {
      if (!c.connected) continue;
      const copy = String(text);
      if (this.delay > 0) setTimeout(() => { if (c.connected) c._receive(topic, copy); }, this.delay);
      else c._receive(topic, copy);
    }
  }
}
export class MemoryClient {
  constructor(hub) { this.hub = hub; this.connected = false; this.topics = new Set(); this.onPublish = null; this.onClose = null; }
  async connect() { this.connected = true; return true; }
  subscribe(topic) {
    this.topics.add(topic);
    if (!this.hub.topics.has(topic)) this.hub.topics.set(topic, new Set());
    this.hub.topics.get(topic).add(this);
  }
  publish(topic, text) {
    if (!this.connected) return false;
    this.hub.deliver(topic, text);
    return true;
  }
  _receive(topic, text) { if (this.onPublish) this.onPublish(topic, text); }
  close() {
    const was = this.connected;
    this.connected = false;
    for (const t of this.topics) { const set = this.hub.topics.get(t); if (set) set.delete(this); }
    this.topics.clear();
    if (was && this.onClose) this.onClose();
  }
}

/* ─────────────────────────── 방 (Party) ─────────────────────────── */
export class Party {
  constructor(opts = {}) {
    this.prefix = opts.prefix || TOPIC_PREFIX;
    this.mode = opts.mode || 'mqtt';            // 'mqtt' (공개 WSS 중계) | 'local' (BroadcastChannel 탭끼리)
    this.brokers = opts.brokers || BROKERS;
    this.hub = opts.hub || null;                // MemoryHub — 테스트용 루프백
    this.transportFactory = opts.transportFactory || ((url) => new RelayClient(url));
    this.role = null;                           // 'host' | 'guest' | null
    this.active = false;
    this.roomCode = '';
    this.pid = opts.pid || makePid();
    this.nick = opts.nick || '플레이어';
    this.hostPid = '';
    this.stageId = opts.stageId || 'park';
    this.transports = [];
    this.peers = new Map();                     // pid -> { pid, nick, state, lastAt, host }
    this.local = null;                          // 내 아바타 상태 (tick 마다 전송)
    this.snapshotProvider = null;               // 호스트: () => snapshot
    this.onStatus = opts.onStatus || (() => {});
    this.onPeers = opts.onPeers || (() => {});
    this.onState = opts.onState || (() => {});
    this.onEvent = opts.onEvent || (() => {});      // ev
    this.onAction = opts.onAction || (() => {});    // act (다른 참가자의 행동)
    this.onSnapshot = opts.onSnapshot || (() => {}); // snap (호스트 → 게스트 보정)
    this.onStage = opts.onStage || (() => {});      // stage
    this.onJoined = opts.onJoined || (() => {});    // join 완료 (welcome)
    this.onLeavePeer = opts.onLeavePeer || (() => {});
    this.error = null;
    this.status = '';
    this._seq = 0;
    this._seen = new Map();
    this._lastSend = 0;
    this._lastSnap = 0;
    this._lastConnectTry = 0;
    this._welcome = null;
    this._joinRetry = null;
    this.stats = { sent: 0, recv: 0 };
  }

  get isHost() { return this.role === 'host'; }
  get isGuest() { return this.role === 'guest'; }
  get connected() { return this.transports.some((t) => t.connected); }
  get size() { return this.peers.size + (this.active ? 1 : 0); }
  _topic() { return this.prefix + this.roomCode + '/all'; }
  _bcName() { return this.prefix.replace(/[^a-z0-9]/gi, '') + this.roomCode; }
  _setStatus(s) { this.status = s; try { this.onStatus(s); } catch (e) { /* noop */ } }

  players() {
    const mySkin = (this.local && this.local.sk) || null;
    const out = [{ pid: this.pid, nick: this.nick, host: this.isHost, sk: mySkin }];
    for (const p of this.peers.values()) out.push({ pid: p.pid, nick: p.nick, host: !!p.host, sk: (p.state && p.state.sk) || p.sk || null });
    return out;
  }

  async _connectAll() {
    this._setStatus('연결하는 중…');
    for (const t of this.transports) { try { t.close(); } catch (e) { /* noop */ } }
    this.transports = [];
    if (this.hub) {
      const c = this.hub.create();
      await c.connect('mem' + this.pid);
      this.transports = [c];
      return this.transports;
    }
    if (this.mode === 'local') {
      const c = new BroadcastTransport(this._bcName());
      await c.connect('bc' + this.pid);
      this.transports = [c];
      return this.transports;
    }
    // 공개 MQTT 중계(EMQX·HiveMQ)에 동시 접속 — 하나라도 붙으면 동작
    const attempts = this.brokers.map(async (b) => {
      const c = this.transportFactory(b.url);
      try {
        await c.connect('rg' + makePid().slice(0, 6) + Math.random().toString(36).slice(2, 6), 9000);
        return c;
      } catch (e) {
        try { c.close(); } catch (err) { /* noop */ }
        return null;
      }
    });
    const ok = (await Promise.all(attempts)).filter(Boolean);
    if (!ok.length) throw new Error('멀티 서버에 접속하지 못했습니다. 인터넷 연결을 확인하고 잠시 후 다시 시도해 주세요.');
    this.transports = ok;
    return ok;
  }

  _subscribeAll() {
    const topic = this._topic();
    for (const t of this.transports) {
      t.subscribe(topic);
      t.onPublish = (tp, body) => { if (tp === topic) this._dispatch(body); };
      t.onClose = () => { /* tick 에서 재연결 감지 */ };
    }
  }

  async host(nick) {
    const keepLocal = this.local; // v14: host() 전에 넣어 둔 내 상태(커스텀 스킨 포함)를 유지
    this.leave(true);
    this.local = keepLocal;
    this.role = 'host';
    this.nick = String(nick || '방장').slice(0, 10);
    this.roomCode = makeRoomCode(4);
    this.hostPid = this.pid;
    this.error = null;
    await this._connectAll();
    this._subscribeAll();
    this.active = true;
    this._setStatus(`방이 열렸어요 · 코드 ${this.roomCode}`);
    this._emitPeers();
    return this.roomCode;
  }

  async join(rawCode, nick) {
    const keepLocal = this.local; // v14: 입장 메시지에 내 커스텀 스킨(sk)이 실리도록 유지
    this.leave(true);
    this.local = keepLocal;
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) throw new Error('방 코드를 확인해 주세요 (영문·숫자 4자리).');
    this.role = 'guest';
    this.nick = String(nick || '플레이어').slice(0, 10);
    this.roomCode = code;
    this.hostPid = '';
    this.error = null;
    this._setStatus(`방 ${code}을 찾는 중…`);
    await this._connectAll();
    this._subscribeAll();
    const welcome = new Promise((resolve, reject) => {
      this._welcome = { resolve, reject };
      setTimeout(() => {
        if (!this._welcome) return;
        this._welcome = null;
        this._clearJoinRetry();
        reject(new Error(`방 ${code}을 찾지 못했어요. 코드를 확인하거나 방장이 방을 열어 두었는지 봐 주세요.`));
      }, JOIN_WAIT_MS);
    });
    this._sendJoin();
    this._joinRetry = setInterval(() => { if (this._welcome) this._sendJoin(); }, JOIN_RETRY_MS);
    const data = await welcome;
    this._clearJoinRetry();
    this.active = true;
    this.hostPid = data.hostPid || '';
    this._setStatus(`방 ${code}에 들어왔어요!`);
    this._emitPeers();
    return data;
  }

  // v14: 입장 메시지에도 내 커스텀 스킨을 실어 보낸다 (호스트가 새 참가자에게 바로 알려 줄 수 있게)
  _sendJoin() { this.send({ t: 'join', p: { pid: this.pid, nick: this.nick, sk: (this.local && this.local.sk) || null } }); }
  // v14: 스킨 변경 등 즉시 반영이 필요할 때 — 다음 tick 을 기다리지 않고 지금 내 상태를 바로 보낸다
  flushLocal() {
    if (!this.active || !this.local) return false;
    this._lastSend = Date.now();
    return this.send({ t: 'state', p: { pid: this.pid, nick: this.nick, ...this.local } });
  }
  _clearJoinRetry() { if (this._joinRetry) { clearInterval(this._joinRetry); this._joinRetry = null; } }

  _stamp(text) {
    this._seq += 1;
    return text.slice(0, -1) + ',"f":"' + this.pid + '","s":' + this._seq + '}';
  }
  _seenAlready(key) {
    const now = Date.now();
    const at = this._seen.get(key);
    if (at && now - at < 4000) return true;
    this._seen.set(key, now);
    if (this._seen.size > 600) for (const [k, t] of this._seen) if (now - t > 4000) this._seen.delete(k);
    return false;
  }

  send(msg) {
    if (!this.roomCode || !this.transports.length) return false;
    const text = this._stamp(encodeMsg(msg.t, msg.p));
    let sent = false;
    for (const t of this.transports) if (t.publish(this._topic(), text)) sent = true;
    if (sent) this.stats.sent++;
    return sent;
  }

  // 내 아바타 상태 (매 프레임 setLocal, 실제 전송은 tick 에서 STATE_MS 간격)
  setLocal(state) { this.local = state; }
  // 호스트: 스냅샷 공급자
  setSnapshotProvider(fn) { this.snapshotProvider = fn; }
  setStageId(id) { if (id) this.stageId = id; }

  // 행동(공격·재해·부활 등) 방송 — 받는 모든 클라이언트가 자기 샌드박스에 똑같이 적용한다
  sendAction(act) {
    if (!this.active) return false;
    return this.send({ t: 'act', p: { pid: this.pid, nick: this.nick, ...act } });
  }
  sendStage(stageId) {
    this.stageId = stageId;
    if (!this.active) return false;
    return this.send({ t: 'stage', p: { stage: stageId } });
  }

  tick() {
    if (!this.active) return;
    if (!this.connected) {
      const now = Date.now();
      if (now - this._lastConnectTry > 5000 && !this.hub) {
        this._lastConnectTry = now;
        this._reconnect();
      }
      return;
    }
    const now = Date.now();
    if (this.local && now - this._lastSend > STATE_MS) {
      this._lastSend = now;
      this.send({ t: 'state', p: { pid: this.pid, nick: this.nick, ...this.local } });
    }
    if (this.isHost && this.snapshotProvider && now - this._lastSnap > SNAP_MS) {
      this._lastSnap = now;
      const snap = this.snapshotProvider();
      if (snap) this.send({ t: 'snap', p: { pid: this.pid, stage: this.stageId, snap } });
    }
    let changed = false;
    for (const [pid, peer] of this.peers) {
      if (now - peer.lastAt > PEER_TIMEOUT_MS) {
        this.peers.delete(pid); changed = true;
        try { this.onLeavePeer(pid); } catch (e) { /* noop */ }
      }
    }
    if (changed) this._emitPeers();
  }

  _reconnect() {
    const role = this.role;
    this._setStatus('연결이 끊겨 다시 연결하는 중…');
    this.transports = [];
    this._connectAll().then(() => {
      this._subscribeAll();
      if (role === 'guest') this._sendJoin();
      this._setStatus('다시 연결되었습니다');
    }).catch(() => this._setStatus('연결이 끊겼어요 · 잠시 후 다시 시도합니다'));
  }

  _dispatch(raw) {
    const msg = decodeMsg(raw);
    if (!msg) return;
    if (msg.f !== undefined && msg.f === this.pid) return;
    if (msg.f !== undefined && msg.s !== undefined && this._seenAlready(msg.f + ':' + msg.s)) return;
    this.stats.recv++;
    const p = msg.p || {};

    if (msg.t === 'join') {
      if (!this.isHost || !p.pid || p.pid === this.pid) return;
      const isNew = !this.peers.has(p.pid);
      if (isNew && this.peers.size + 1 >= MAX_PLAYERS) {
        this.send({ t: 'full', p: { target: p.pid } });
        return;
      }
      if (isNew) {
        this.peers.set(p.pid, { pid: p.pid, nick: String(p.nick || '플레이어').slice(0, 10), state: null, sk: p.sk || null, lastAt: Date.now(), host: false });
        this._emitPeers();
      } else {
        const pr = this.peers.get(p.pid); pr.lastAt = Date.now(); if (p.sk) pr.sk = p.sk;
      }
      this.send({
        t: 'welcome',
        p: {
          target: p.pid, hostPid: this.hostPid, roomCode: this.roomCode,
          stage: this.stageId,
          sk: (this.local && this.local.sk) || null, // v14: 호스트 스킨
          snap: this.snapshotProvider ? this.snapshotProvider() : null,
          players: [
            { pid: this.pid, nick: this.nick, host: true, sk: (this.local && this.local.sk) || null },
            ...[...this.peers.values()].filter((x) => x.pid !== p.pid).map((x) => ({ pid: x.pid, nick: x.nick, host: false, sk: (x.state && x.state.sk) || x.sk || null })),
          ],
        },
      });
      this._lastSend = 0;
      this._lastSnap = 0;
      return;
    }
    if (msg.t === 'welcome') {
      if (p.target && p.target !== this.pid) return;
      for (const pl of (p.players || [])) {
        if (!pl || !pl.pid || pl.pid === this.pid) continue;
        if (!this.peers.has(pl.pid)) this.peers.set(pl.pid, { pid: pl.pid, nick: pl.nick || '플레이어', state: null, sk: pl.sk || null, lastAt: Date.now(), host: !!pl.host });
        else if (pl.sk) { const pr = this.peers.get(pl.pid); pr.sk = pl.sk; if (pr.state) pr.state.sk = pl.sk; }
      }
      if (p.sk) this.hostSk = p.sk;
      if (this._welcome) {
        const w = this._welcome;
        this._welcome = null;
        this._clearJoinRetry();
        w.resolve(p);
      }
      try { this.onJoined(p); } catch (e) { /* noop */ }
      return;
    }
    if (msg.t === 'full') {
      if (p.target && p.target !== this.pid) return;
      this.error = '방이 가득 찼어요.';
      if (this._welcome) {
        const w = this._welcome;
        this._welcome = null;
        this._clearJoinRetry();
        w.reject(new Error(`방이 가득 찼어요 (최대 ${MAX_PLAYERS}명).`));
      }
      return;
    }
    if (msg.t === 'state') {
      if (!p.pid || p.pid === this.pid) return;
      const old = this.peers.get(p.pid);
      const peer = old || { pid: p.pid, nick: p.nick || '플레이어', state: null, lastAt: 0, host: false };
      peer.nick = p.nick || peer.nick;
      if (p.sk) peer.sk = p.sk;
      peer.state = p;
      peer.lastAt = Date.now();
      this.peers.set(p.pid, peer);
      try { this.onState(p, !old); } catch (e) { /* noop */ }
      if (!old) this._emitPeers();
      return;
    }
    if (msg.t === 'snap') {
      if (this.isHost) return; // 호스트는 자기 스냅샷을 되받지 않는다
      if (p.snap) { try { this.onSnapshot(p.snap, p); } catch (e) { /* noop */ } }
      return;
    }
    if (msg.t === 'act') {
      if (!p.pid || p.pid === this.pid) return;
      try { this.onAction(p); } catch (e) { /* noop */ }
      return;
    }
    if (msg.t === 'stage') {
      if (p.stage) { this.stageId = p.stage; try { this.onStage(p.stage); } catch (e) { /* noop */ } }
      return;
    }
    if (msg.t === 'ev') {
      if (!p.pid || p.pid === this.pid) return;
      try { this.onEvent(p); } catch (e) { /* noop */ }
      return;
    }
    if (msg.t === 'bye') {
      if (p.pid && this.peers.delete(p.pid)) {
        this._emitPeers();
        try { this.onLeavePeer(p.pid); } catch (e) { /* noop */ }
      }
    }
  }

  _emitPeers() {
    try { this.onPeers(this.players()); } catch (e) { /* noop */ }
  }

  leave(silent = false) {
    if (this.active && !silent) {
      try { this.send({ t: 'bye', p: { pid: this.pid } }); } catch (e) { /* noop */ }
    }
    this.active = false;
    this._clearJoinRetry();
    this.peers.clear();
    if (this._welcome) {
      const w = this._welcome;
      this._welcome = null;
      try { w.reject(new Error('방 연결을 닫았어요.')); } catch (e) { /* noop */ }
    }
    for (const t of this.transports) { try { t.close(); } catch (e) { /* noop */ } }
    this.transports = [];
    this.role = null;
    this.roomCode = '';
    this.hostPid = '';
    this.local = null;
    this.snapshotProvider = null;
    if (!silent) { this._setStatus('방에서 나왔어요'); this._emitPeers(); }
  }
}
