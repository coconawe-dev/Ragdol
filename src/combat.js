// combat.js — three.js 없이 돌아가는 전투/경제 시뮬레이션 (게임과 테스트가 함께 사용)
import {
  SKINS, STAGES, WEAPON_BY_ID, WEAPONS, PART_HP, ZONE_MULT, COMBO_WINDOW,
  coinGain, koReward, comboMult, defaultSave, sanitizeSave,
} from './config.js';
import { Ragdoll, STEP_DT, clamp, mulberry32 } from './physics.js';

export const RESPAWN_DELAY = 2.3; // KO 후 자동 새 더미 투입까지(초)

export class Sandbox {
  constructor(opts = {}) {
    this.save = opts.save ? sanitizeSave(opts.save) : defaultSave();
    this.rng = mulberry32(opts.seed ?? 20261224);
    this.stage = STAGES[opts.stage ?? this.save.stage] || STAGES.lab;
    this.skin = SKINS[opts.skin ?? this.save.skin] || SKINS.crash;
    this.autoRespawn = opts.autoRespawn !== false;
    this.events = [];
    this.acc = 0;
    this.autoGetUp = true;
    this.dummy = null;
    this._makeDummy(false);
  }

  _makeDummy(drop) {
    const skin = this.skin;
    this.ragdoll = new Ragdoll({
      gravity: this.stage.gravity, bounce: this.stage.bounce, friction: this.stage.friction,
      halfX: this.stage.halfX, halfZ: this.stage.halfZ, height: this.stage.height,
      x: 0, z: 0,
    });
    this.dummy = {
      alive: true, hp: skin.hp, maxHp: skin.hp, skin,
      partDmg: { head: 0, armL: 0, armR: 0, legL: 0, legR: 0 },
      freeze: 0, freezeHold: 0, frozen: false, frozenTime: 0,
      burning: 0, convulse: 0, shake: 0,
      koTimer: 0, hitFlash: 0, spawnAnim: 0, grace: 0,
      lastImpact: new Float64Array(16).fill(-10),
      hurtTimer: 0,
      dropIn: !!drop,
    };
    this.combo = 0; this.comboTimer = 0; this.bestCombo = 0; this.kills = this.save.kills;
    if (drop) {
      this.ragdoll.autoGetUp = true;
      this._dropIn();
    } else {
      this.ragdoll.reset(0, 0, 0, false);
    }
    this.ragdoll.setWorld(this.stage);
  }

  _dropIn() {
    const rd = this.ragdoll;
    rd.reset(0, 0, 0, false);
    const lift = Math.min(2.8, this.stage.height - 3.0);
    for (const n of rd.nodes) {
      const p = { x: n.x, y: n.y + lift, z: n.z };
      n.x = p.x; n.y = p.y; n.z = p.z;
      n.px = p.x + (this.rng() - 0.5) * 0.01;
      n.py = p.y + 0.0035;
      n.pz = p.z;
    }
    rd.state = 'limbo'; rd.stillTime = 0; rd.autoGetUp = true;
    this.dummy.spawnAnim = 1.0;
    this.dummy.dropIn = true;
    this.dummy.grace = 1.3;
  }

  // ── 더미/스테이지 교체 ────────────────────────────────────
  setSkin(skinId) {
    if (!SKINS[skinId]) return false;
    this.skin = SKINS[skinId];
    this._makeDummy(true);
    this.events.push({ type: 'respawn', skin: skinId, drop: true });
    return true;
  }

  setStage(stageId) {
    if (!STAGES[stageId]) return false;
    this.stage = STAGES[stageId];
    this.ragdoll.setWorld(this.stage);
    // 새 방 중앙으로 새 더미 투입
    this._makeDummy(true);
    this.events.push({ type: 'respawn', skin: this.skin.id, drop: true, stage: stageId });
    return true;
  }

  resetDummy(drop = true) {
    this._makeDummy(drop);
    this.events.push({ type: 'respawn', skin: this.skin.id, drop });
  }

  // 새 더미를 다른 위치/높이에서 떨어뜨리기 (연출용)
  spawnDummy(drop = true, lift = null) {
    this._makeDummy(false);
    if (drop) {
      const rd = this.ragdoll;
      const h = lift ?? Math.min(2.8, this.stage.height - 3.0);
      for (const n of rd.nodes) { n.y += h; n.py = n.y + 0.0035; }
      rd.state = 'limbo'; rd.stillTime = 0; rd.autoGetUp = true;
      this.dummy.spawnAnim = 1.0; this.dummy.dropIn = true; this.dummy.grace = 1.3;
    }
    this.events.push({ type: 'respawn', skin: this.skin.id, drop });
  }

  // ── 프레임 업데이트 ───────────────────────────────────────
  step(dt) {
    dt = Math.min(dt, 0.05);
    this.acc += dt;
    let steps = 0;
    while (this.acc >= STEP_DT && steps < 8) {
      this.acc -= STEP_DT;
      steps++;
      this._substep(STEP_DT);
    }
    if (steps === 8) this.acc = 0;
    this._status(dt);
  }

  _substep(dt) {
    const rd = this.ragdoll, dm = this.dummy;
    if (dm.alive) rd.autoGetUp = this.autoGetUp && !dm.frozen && dm.freeze < 0.25 && dm.burning <= 0 && dm.convulse <= 0;
    else rd.autoGetUp = false;
    rd.step(dt);
    // 충돌 이벤트 처리 (벽/바닥 충돌 데미지, 얼음 깨짐)
    if (rd.impacts.length) {
      for (const im of rd.impacts) {
        dm.shake = Math.max(dm.shake, Math.min(1, im.speed / 14));
        this.events.push({ type: 'collision', x: im.x, y: im.y, z: im.z, nx: im.nx, ny: im.ny, nz: im.nz, speed: im.speed, node: im.node, frozen: !!im.frozen });
        if (im.speed > 6.5) {
          if (dm.frozen && im.speed > 8.5) {
            this._shatter({ x: im.x, y: im.y, z: im.z }, { nx: im.nx, ny: im.ny, nz: im.nz }, 'wall');
            continue;
          }
          if (dm.alive && dm.grace <= 0) {
            const lastNode = dm.lastImpact[im.node] ?? -10;
            if (rd.time - lastNode > 0.28 && rd.time - (dm.lastAnyImpact ?? -10) > 0.12) {
              dm.lastImpact[im.node] = rd.time;
              dm.lastAnyImpact = rd.time;
              const dmg = Math.min(16, (im.speed - 6.5) * 0.9);
              if (dmg >= 1) {
                const p = { x: im.x, y: im.y + 0.05, z: im.z };
                this.applyHit({
                  point: p,
                  dir: { x: -im.nx, y: 0.05, z: -im.nz },
                  damage: dmg, impulse: 0, up: 0, radius: 0.35,
                  source: 'collision', silentImpulse: true, noCrit: true,
                });
              }
            }
          }
        }
      }
    }
  }

  _status(dt) {
    const dm = this.dummy, rd = this.ragdoll;
    if (dm.hitFlash > 0) dm.hitFlash = Math.max(0, dm.hitFlash - dt * 5);
    if (dm.shake > 0) dm.shake = Math.max(0, dm.shake - dt * 2.4);
    if (dm.spawnAnim > 0) dm.spawnAnim = Math.max(0, dm.spawnAnim - dt * 1.6);
    if (dm.convulse > 0) dm.convulse = Math.max(0, dm.convulse - dt);
    if (dm.hurtTimer > 0) dm.hurtTimer = Math.max(0, dm.hurtTimer - dt);
    if (dm.grace > 0) dm.grace = Math.max(0, dm.grace - dt);

    // 콤보 타이머
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) { this.combo = 0; this.comboTimer = 0; this.events.push({ type: 'comboEnd' }); }
    }

    if (dm.alive) {
      // 얼기 진행/해동
      if (dm.freezeHold > 0) {
        dm.freezeHold -= dt;
      } else if (!dm.frozen && dm.freeze > 0) {
        dm.freeze = Math.max(0, dm.freeze - dt * 0.28);
      } else if (dm.frozen) {
        dm.frozenTime += dt;
        if (dm.frozenTime > 6.0) {
          dm.frozen = false; dm.freeze = 0.25; dm.frozenTime = 0;
          rd.unfreezeRigid(); rd.frozenShake = 0;
          this.events.push({ type: 'thaw' });
        }
      }
      if (dm.frozen) rd.frozenShake = Math.max(0, 1 - dm.frozenTime * 0.25) + (dm.shake || 0);
      // 반쯤 얼었을 때 둔화
      if (!dm.frozen && dm.freeze > 0.15) {
        const k = 1 - Math.min(0.75, dm.freeze * 0.75) * 0.25;
        for (const n of rd.nodes) { n.px += (n.x - n.px) * (1 - k) * 2.2; n.pz += (n.z - n.pz) * (1 - k) * 2.2; n.py += (n.y - n.py) * (1 - k) * 2.2; }
      }
      // 불타는 중 (도트 + 허우적)
      if (dm.burning > 0) {
        dm.burning -= dt;
        dm.burnTick = (dm.burnTick || 0) + dt;
        if (dm.burnTick >= 0.25) {
          dm.burnTick -= 0.25;
          const dps = (WEAPON_BY_ID.flame.burnDps * 0.25) * (dm.skin.id === 'wood' ? 1.6 : 1.0);
          this._damageDirect(dps, 'body', { source: 'burn', noCombo: true });
        }
        // 불붙어 허우적: 위로 살짝 뜨고 무작위로 뒤척
        if (rd.state === 'stand') rd.wake();
        rd.addVelocity((this.rng() - 0.5) * 1.2 * dt * 4, 2.2 * dt * 4, (this.rng() - 0.5) * 1.2 * dt * 4);
        dm.shake = Math.max(dm.shake, 0.35);
      }
      // 전기 경련 중 미세 떨림
      if (dm.convulse > 0 && rd.state === 'stand') rd.wake();
    } else if (dm.koTimer > 0) {
      dm.koTimer -= dt;
      if (dm.koTimer <= 0 && this.autoRespawn) {
        this.spawnDummy(true);
      }
    }
  }

  // ── 데미지 계산 ───────────────────────────────────────────
  nearestNode(point) {
    const rd = this.ragdoll;
    let bi = 0, bd = 1e9;
    for (let i = 0; i < rd.nodes.length; i++) {
      const n = rd.nodes[i];
      const d = Math.hypot(n.x - point.x, n.y - point.y, n.z - point.z) - n.r;
      if (d < bd) { bd = d; bi = i; }
    }
    return { i: bi, d: Math.max(0, bd), node: rd.nodes[bi] };
  }

  distTo(point) { return this.nearestNode(point).d; }

  partHp(part) {
    const base = PART_HP[part] || 50;
    const scale = Math.max(0.6, this.dummy.maxHp / 100);
    const skinMul = this.dummy.skin.id === 'robot' ? 1.7 : this.dummy.skin.id === 'wood' ? 1.15 : 1;
    return base * scale * skinMul;
  }

  _addCombo() {
    this.combo++;
    this.comboTimer = COMBO_WINDOW;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (this.combo > this.save.bestCombo) this.save.bestCombo = this.combo;
    if (this.combo >= 2 && [3, 5, 8, 12, 16, 20, 30, 40, 50].includes(this.combo)) {
      this.events.push({ type: 'combo', combo: this.combo, mult: comboMult(this.combo) });
    }
  }

  _gainCoins(amount, x, y, z) {
    if (!(amount > 0)) return 0;
    this.save.coins += amount;
    this.events.push({ type: 'coins', amount, x, y, z });
    return amount;
  }

  // 직접 HP 데미지 (도트 등, 부위/콤보 없음)
  _damageDirect(amount, part, opts = {}) {
    const dm = this.dummy;
    if (!dm.alive || !(amount > 0)) return 0;
    const dealt = Math.min(dm.hp, amount);
    dm.hp = Math.max(0, dm.hp - dealt);
    this.save.totalDamage += dealt;
    dm.hurtTimer = 0.5;
    const coins = this._gainCoins(coinGain(dealt, opts.noCombo ? 1 : this.combo, dm.skin.coinMult), null, null, null);
    if (!opts.noCombo) this._addCombo();
    const c = this.ragdoll.center();
    if (dealt > 0.4) this.events.push({ type: 'dot', amount: dealt, x: c.x, y: c.y + 0.6, z: c.z, source: opts.source });
    if (dm.hp <= 0) this._kill({ x: c.x, y: c.y, z: c.z }, opts.source);
    return dealt;
  }

  applyHit(hit) {
    const rd = this.ragdoll, dm = this.dummy;
    const point = hit.point;
    const dir = hit.dir || { x: 0, y: 1, z: 0 };
    let dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
    const d = { x: dir.x / dl, y: dir.y / dl, z: dir.z / dl };
    const imp = hit.impulse || 0;
    const up = hit.up || 0;

    // 임펄스 적용 (죽은 더미/얼어붙은 더미에도 전달 가능)
    let impulseApplied = 0;
    if (!hit.silentImpulse && (imp > 0 || up > 0)) {
      if (dm.frozen) {
        // 얼어붙은 더미는 강체를 민다
        if (imp > 0) {
          const dv = imp / 6.5;
          rd.rigid.vx += d.x * dv; rd.rigid.vy += d.y * dv + up / 6.5; rd.rigid.vz += d.z * dv;
        }
      } else {
        impulseApplied = rd.impulseAt(point, d.x * imp, d.y * imp + up, d.z * imp, hit.radius ?? 0.55, true);
      }
    }
    if (!dm.alive) {
      return { dealt: 0, ko: false, dead: true, coins: 0, impulseApplied };
    }

    const near = this.nearestNode(point);
    const part = hit.part || near.node.group;
    const zone = ZONE_MULT[part] ?? 1;
    let dmg = hit.damage || 0;

    // 얼어붙은 더미 → 깨짐!
    if (dm.frozen && !hit.noShatter && (dmg >= 6 || imp >= 6 || up >= 6)) {
      return this._shatter(point, d, hit.source || 'shatter', dmg, part, hit);
    }

    let crit = false;
    if (!hit.noCrit && dmg >= 8) {
      if (part === 'head' && dmg >= 11) crit = true;
      else if (dmg >= 18 && this.rng() < 0.14) crit = true;
    }
    let dealt = dmg * zone * (crit ? 1.5 : 1);
    const wasAlive = dm.alive;
    dealt = Math.min(dm.hp, dealt);
    if (dealt <= 0 && !hit.noCombo) return { dealt: 0, ko: false, coins: 0, impulseApplied };

    dm.hp = Math.max(0, dm.hp - dealt);
    dm.hitFlash = Math.min(0.8, 0.32 + dealt / 75);
    dm.hurtTimer = 0.55;
    dm.shake = Math.max(dm.shake, Math.min(1, (dmg + imp * 0.4) / 60));
    this.save.totalDamage += dealt;

    // 부위 파손
    let broke = null;
    const group = near.node.group;
    if (group !== 'body' && PART_HP[group] !== undefined) {
      // 부위 데미지는 부위 배율 적용 전 원 데미지 기준
      dm.partDmg[group] = (dm.partDmg[group] || 0) + dmg;
      if (!rd.broken[group] && dm.partDmg[group] >= this.partHp(group)) {
        if (rd.breakGroup(group)) broke = group;
      }
    }

    if (dealt > 0) {
      if (!hit.noCombo) this._addCombo();
      const comboMultNow = comboMult(this.combo);
      let coins = coinGain(dealt, hit.noCombo ? 1 : this.combo, dm.skin.coinMult);
      if (broke) coins += Math.round(12 * dm.skin.coinMult);
      this._gainCoins(coins, point.x, point.y, point.z);

      const ev = {
        type: 'hit', x: point.x, y: point.y, z: point.z,
        dx: d.x, dy: d.y, dz: d.z,
        dealt, damage: dmg, crit, part, group, broke, coins, source: hit.source || 'hit',
        impulse: imp, combo: this.combo, comboMult: comboMultNow,
        hp: dm.hp, maxHp: dm.maxHp,
      };
      this.events.push(ev);
      if (broke) this.events.push({ type: 'break', part: broke, x: near.node.x, y: near.node.y, z: near.node.z, coins: Math.round(12 * dm.skin.coinMult) });

      let ko = false;
      if (dm.hp <= 0 && wasAlive) {
        if (broke && group === 'head') this._addCombo();
        ko = this._kill(point, hit.source || 'hit', dmg);
      }
      return { dealt, crit, part, broke, ko, coins, impulseApplied, combo: this.combo };
    }
    return { dealt: 0, ko: false, coins: 0, impulseApplied };
  }

  _shatter(point, dir, source, baseDmg = 0, part = 'body', hit = {}) {
    const rd = this.ragdoll, dm = this.dummy;
    rd.unfreezeRigid(); rd.frozenShake = 0;
    dm.frozen = false; dm.freeze = 0; dm.frozenTime = 0;
    if (!dm.alive) return { dealt: 0, ko: false, coins: 0, shatter: true };
    const bonus = 20 + baseDmg * 1.9;
    const dealt = Math.min(dm.hp, bonus);
    dm.hp = Math.max(0, dm.hp - dealt);
    this.save.totalDamage += dealt;
    dm.hitFlash = 1;
    this._addCombo();
    const coins = this._gainCoins(coinGain(dealt, this.combo, dm.skin.coinMult) + Math.round(25 * dm.skin.coinMult), point.x, point.y, point.z);
    // 얼음 조각: 팔다리 분리
    for (const g of ['armL', 'armR']) rd.breakGroup(g);
    if (dealt > 0 && dm.hp > dm.maxHp * 0.4) rd.breakGroup(this.rng() < 0.5 ? 'legL' : 'legR');
    this.events.push({
      type: 'shatter', x: point.x, y: point.y, z: point.z, dx: dir.x, dy: dir.y, dz: dir.z,
      dealt, coins, combo: this.combo, source,
    });
    let ko = false;
    if (dm.hp <= 0) ko = this._kill(point, 'shatter');
    return { dealt, ko, coins, shatter: true, combo: this.combo };
  }

  _kill(point, source, overkill = 0) {
    const rd = this.ragdoll, dm = this.dummy;
    if (!dm.alive) return false;
    dm.alive = false;
    dm.hp = 0;
    dm.frozen = false; dm.burning = 0; dm.freeze = 0;
    rd.unfreezeRigid();
    rd.autoGetUp = false;
    rd.breakAll();
    // 시체가 살짝 튀어오르도록 분리된 조각들에 약한 위쪽 속도
    for (const n of rd.nodes) { n.py += (0.8 + this.rng() * 1.2) * STEP_DT; }
    const reward = koReward(dm.skin);
    this.save.kills = (this.save.kills || 0) + 1;
    this.kills = this.save.kills;
    this._gainCoins(reward, point.x, point.y + 0.3, point.z);
    this.comboTimer = COMBO_WINDOW;
    const center = { x: point.x, y: point.y, z: point.z };
    dm.koTimer = this.autoRespawn ? RESPAWN_DELAY : 0;
    this.events.push({
      type: 'ko', x: center.x, y: center.y, z: center.z,
      reward, combo: this.combo, comboMult: comboMult(this.combo), source,
      x0: center.x, y0: center.y, z0: center.z,
    });
    return true;
  }

  // ── 범위 폭발 ─────────────────────────────────────────────
  explode(opts) {
    const c = opts;
    const rd = this.ragdoll, dm = this.dummy;
    const radius = opts.radius || 2.6;
    const near = this.nearestNode({ x: c.x, y: c.y, z: c.z });
    const dist = near.d; // 표면까지 거리
    const falloff = clamp(1 - dist / (radius * 1.12), 0, 1);
    let res = { dealt: 0, ko: false, coins: 0, falloff };
    if (falloff <= 0.02) return res;
    const f = Math.pow(falloff, 0.8);
    const ctr = rd.center();
    let dx = ctr.x - c.x, dy = ctr.y - c.y + 0.45, dz = ctr.z - c.z;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const p = { x: near.node.x, y: near.node.y, z: near.node.z };
    const dmg = Math.max(3, (opts.damage || 40) * (0.25 + 0.75 * f));
    const imp = (opts.impulse || 20) * (0.35 + 0.65 * f);
    const up = (opts.impulse || 20) * 0.3 * f;
    res = this.applyHit({
      point: p, dir: { x: dx, y: dy, z: dz }, damage: dmg, impulse: imp, up,
      radius: Math.max(0.6, radius * 0.45), source: opts.source || 'explosion', noCrit: false,
    });
    res.falloff = f;
    res.dist = dist;
    this.events.push({ type: 'blast', x: c.x, y: c.y, z: c.z, radius: radius * 1.12, falloff: f, dealt: res.dealt });
    return res;
  }

  // ── 지속 무기 틱 ───────────────────────────────────────────
  taserTick(dt, point) {
    const dm = this.dummy, rd = this.ragdoll;
    const near = this.nearestNode(point);
    if (near.d > 1.25) { dm.taserOn = false; return 0; }
    dm.taserOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.taser;
    dm.convulse = 0.22;
    if (rd.state === 'stand' || rd.state === 'rest') rd.wake();
    // 부르르 경련 임펄스
    const jit = 0.9 * dt * 120;
    const n = near.node;
    const j = () => (this.rng() - 0.5);
    rd.impulseAt({ x: n.x, y: n.y, z: n.z }, j() * 0.55 * jit, (0.25 + j() * 0.8) * jit, j() * 0.55 * jit, 0.75, true);
    for (let i = 0; i < rd.nodes.length; i++) {
      const nn = rd.nodes[i];
      if (this.rng() < 0.5) rd.impulseAt({ x: nn.x, y: nn.y, z: nn.z }, j() * 0.25 * jit, j() * 0.3 * jit, j() * 0.25 * jit, 0.18, false);
    }
    this._zapAcc = (this._zapAcc || 0) + dt;
    if (this._zapAcc > 0.09) {
      this._zapAcc = 0;
      this.events.push({ type: 'zap', x: n.x, y: n.y, z: n.z, node: near.i });
    }
    const dps = (w.dps || 20) * (dm.skin.id === 'robot' ? 1.25 : 1);
    if (dm.frozen) return 0;
    return this._damageDirect(dps * dt, near.node.group, { source: 'taser' });
  }

  freezeTick(dt, point) {
    const dm = this.dummy, rd = this.ragdoll;
    const near = this.nearestNode(point);
    if (near.d > 1.25) { dm.freezeOn = false; return 0; }
    dm.freezeOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.freeze;
    let dealt = 0;
    if (!dm.frozen) {
      dm.freeze = Math.min(1, dm.freeze + (w.freezeRate || 0.6) * dt);
      dm.freezeHold = 0.3;
      if (rd.state === 'stand') rd.wake();
      dealt += this._damageDirect((w.dps || 4) * dt, near.node.group, { source: 'freeze' });
      if (dm.freeze >= 1) {
        dm.frozen = true; dm.frozenTime = 0; dm.burning = 0;
        rd.freezeRigid();
        this.events.push({ type: 'frozen', x: rd.center().x, y: rd.center().y, z: rd.center().z });
      }
    } else {
      dm.freezeHold = 0.3;
    }
    return dealt;
  }

  flameTick(dt, point) {
    const dm = this.dummy, rd = this.ragdoll;
    const near = this.nearestNode(point);
    if (near.d > 2.0) { dm.flameOn = false; return 0; }
    dm.flameOn = true;
    if (!dm.alive) return 0;
    const w = WEAPON_BY_ID.flame;
    if (dm.frozen) {
      // 얼어붙은 더미를 태우면 서서히 해동
      dm.frozenTime += dt * 2;
      return 0;
    }
    dm.burning = Math.max(dm.burning, w.burnTime || 3.2);
    if (rd.state === 'stand') rd.wake();
    // 불길에 밀려 살짝 뒤로
    rd.addVelocity(-near.node.x * 0, 0.8 * dt * 8, 0);
    const dps = (w.dps || 30) * (dm.skin.id === 'wood' ? 1.45 : 1);
    return this._damageDirect(dps * dt, near.node.group, { source: 'flame' });
  }

  // ── 블랙홀 ─────────────────────────────────────────────────
  blackholeStart(point, duration) {
    const rd = this.ragdoll;
    const at = { x: point.x, y: point.y, z: point.z, strength: 78, spin: 5.4, radius: 11.5, kind: 'bh' };
    rd.attractors.push(at);
    this._bh = { at, remain: duration, x: point.x, y: point.y, z: point.z };
    if (rd.state === 'stand' || rd.state === 'rest') rd.wake();
  }
  blackholeStop() {
    const rd = this.ragdoll;
    if (!this._bh) return null;
    const at = this._bh.at;
    const i = rd.attractors.indexOf(at);
    if (i >= 0) rd.attractors.splice(i, 1);
    const p = { x: this._bh.x, y: this._bh.y, z: this._bh.z };
    this._bh = null;
    return p;
  }

  // ── 헤드리스 무기 적용 (테스트/시뮬레이션용) ────────────────
  // 게임의 실제 무기 연출과 동일한 수치로 aim 지점에 즉시 발동한다.
  applyWeapon(id, aim) {
    const w = WEAPON_BY_ID[id];
    if (!w) return { dealt: 0 };
    const p = { x: aim?.x ?? 0, y: aim?.y ?? 1.2, z: aim?.z ?? 0 };
    const ctr = this.ragdoll.center();
    const dirTo = (from) => {
      const dx = from.x - p.x, dy = from.y - p.y, dz = from.z - p.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      return { x: dx / l, y: dy / l + 0.12, z: dz / l };
    };
    switch (w.kind) {
      case 'grab': {
        this.ragdoll.impulseAt(p, 0, 8, 0, 0.8, true);
        return { dealt: 0 };
      }
      case 'instant':
      case 'projectile': {
        if (id === 'shuriken' || id === 'gun') {
          const n = this.nearestNode(p).node;
          const d = dirTo({ x: n.x, y: n.y, z: n.z });
          return this.applyHit({ point: p, dir: d, damage: w.damage, impulse: w.impulse, up: w.up || 0, radius: w.radius, source: id });
        }
        return this.applyHit({
          point: p, dir: dirTo(ctr), damage: w.damage, impulse: w.impulse, up: w.up || 0,
          radius: w.radius, source: id,
        });
      }
      case 'place':
      case 'sky': {
        if (id === 'blackhole') {
          this.blackholeStart(p, w.duration);
          // 끌려들어간 뒤 폭발
          this.ragdoll.impulseAt(this.ragdoll.center(), 0, 14, 0, 2, true);
          this.blackholeStop();
          return this.explode({ ...p, radius: w.radius, damage: w.damage, impulse: w.impulse, source: id });
        }
        if (id === 'dynamite') {
          this.ragdoll.wake();
          return this.explode({ x: p.x, y: p.y, z: p.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source: id });
        }
        return this.explode({ x: p.x, y: p.y, z: p.z, radius: w.radius, damage: w.damage, impulse: w.impulse, source: id });
      }
      case 'beam': {
        const secs = id === 'freeze' ? 1.8 : 1.0;
        const n = 60, dt = secs / n;
        let dealt = 0, ko = false, extra = {};
        for (let i = 0; i < n; i++) {
          const before = this.dummy.hp;
          if (id === 'taser') this.taserTick(dt, p);
          else if (id === 'freeze') this.freezeTick(dt, p);
          else if (id === 'flame') this.flameTick(dt, p);
          dealt += before - this.dummy.hp;
          if (!this.dummy.alive) { ko = true; break; }
        }
        // 빔을 멈춘 뒤: 얼어 있으면 깨뜨리기
        if (id === 'freeze' && this.dummy.alive && this.dummy.frozen) {
          const n2 = this.nearestNode(p).node;
          const r = this.applyHit({ point: { x: n2.x, y: n2.y, z: n2.z }, dir: { x: 0, y: -1, z: 0 }, damage: 20, impulse: 10, source: 'shatter' });
          dealt += r.dealt; ko = ko || r.ko; extra.shatter = true;
        }
        return { dealt, ko, ...extra };
      }
      default:
        return { dealt: 0 };
    }
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }
}
