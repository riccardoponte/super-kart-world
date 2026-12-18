import * as THREE from 'three';
import type { GameMode, KartInput } from '../core/types';
import type { Kart } from '../entities/Kart';
import type { Particles } from '../entities/Particles';
import type { Track } from '../tracks/Track';

export interface RaceLike {
  track: Track;
  laps: number;
  mode: GameMode;
  time: number;
  karts: Kart[];
  particles: Particles;
  onKartEvent(kart: Kart, type: string, data?: number): void;
}

const GRAV = 36;
const HALF_PI = Math.PI / 2;

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function inGapZoneEarly(track: Track, s: number): boolean {
  return track.isGap(s);
}

function driftThresholds(kart: Kart): [number, number, number] {
  const m = kart.driftChargeMul;
  return [1.0 * m, 2.2 * m, 3.5 * m];
}

export function startBoost(kart: Kart, duration: number, power: number, kind: string): void {
  if (kart.spin > 0 || kart.stall > 0) return;
  if (kart.boost > 0 && kart.boostPower > power && kart.boost > duration) return;
  kart.boost = Math.max(kart.boost, duration);
  kart.boostPower = Math.max(power, kart.boost > 0 ? kart.boostPower : 1);
  kart.boostKind = kind;
}

export function endDrift(kart: Kart, race: RaceLike, giveBoost: boolean): void {
  const d = kart.drifting;
  if (!d.active) return;
  const level = d.level;
  d.active = false;
  d.charge = 0;
  d.dir = 0;
  d.level = 0;
  if (giveBoost && level > 0) {
    const dur = level === 1 ? 0.8 : level === 2 ? 1.5 : 2.3;
    const statBonus = 1 + (kart.stats.miniTurbo - 5) * 0.02;
    startBoost(kart, dur * statBonus, level === 3 ? 1.4 : 1.33, 'drift' + level);
    race.onKartEvent(kart, 'driftBoost', level);
  }
}

function beginFall(kart: Kart, race: RaceLike): void {
  if (kart.respawnTimer > 0) return;
  kart.respawnTimer = 0.7;
  kart.drifting.active = false;
  kart.gliding = false;
  kart.boost = 0;
  kart.vy = -4;
  race.onKartEvent(kart, 'fall');
}

function updateProgress(kart: Kart, race: RaceLike, newS: number, prevS: number): void {
  const mode = race.mode;
  if (mode === 'battle' || mode === 'freeroam') {
    kart.s = newS;
    kart.prevS = prevS;
    return;
  }
  let delta = newS - prevS;
  if (delta < -0.5) delta += 1;
  if (delta > 0.5) delta -= 1;

  if (newS > 0.35 && newS < 0.65) kart.halfway = true;

  if (delta > 0 && newS < prevS - 0.5) {
    if (!kart.started) {
      kart.started = true;
      kart.halfway = false;
      kart.lap = 0;
      kart.lapStart = race.time;
    } else if (kart.halfway && !kart.finished) {
      kart.lap++;
      kart.halfway = false;
      const lt = race.time - kart.lapStart;
      kart.lapTimes.push(lt);
      kart.lastLap = lt;
      if (lt < kart.bestLap) kart.bestLap = lt;
      kart.lapStart = race.time;
      race.onKartEvent(kart, 'lap', kart.lap);
      if (kart.lap >= race.laps) {
        kart.finished = true;
        kart.finishTime = race.time;
        race.onKartEvent(kart, 'finish');
      }
    }
  }
  kart.s = newS;
  kart.prevS = prevS;
  if (kart.finished) {
    kart.progress = 1000 - kart.finishTime;
  } else {
    kart.progress = (kart.started ? kart.lap : -1) + newS;
  }
}

export function updateKartPhysics(kart: Kart, input: KartInput, race: RaceLike, dtRaw: number): void {
  const dt = Math.min(dtRaw, 0.05);
  const track = race.track;
  const P = race.particles;
  if (kart.eliminated) return;

  // ---- Respawn in corso (caduta / Lakitu) ----
  if (kart.respawnTimer > 0) {
    kart.respawnTimer -= dt;
    kart.pos.y -= 14 * dt;
    kart.yaw += 3 * dt;
    kart.speed *= 0.92;
    if (kart.respawnTimer <= 0) {
      let rs = kart.s;
      let guard = 0;
      while ((track.isGap(rs) || track.rampAt(rs, 0).feature) && guard < 300) {
        rs = track.wrapS(rs + 0.002);
        guard++;
      }
      if (track.isGap(rs)) rs = kart.lastSafeS;
      const fr = track.frameAt(rs);
      if (race.mode !== 'battle') {
        kart.coins = Math.max(0, kart.coins - 3);
      }
      kart.resetToTrack(track, rs, 0);
      kart.pos.y = fr.pos.y;
      kart.invuln = 1.6;
      kart.respawns++;
      race.onKartEvent(kart, 'respawn');
    }
    return;
  }

  const prevS = kart.s;
  kart.lookBack = !!input.lookBack;
  const boosting = kart.boost > 0 && kart.spin <= 0 && kart.stall <= 0;

  // ---- timer di stato ----
  if (kart.invuln > 0) kart.invuln -= dt;
  if (kart.star > 0) {
    kart.star -= dt;
    if (kart.star <= 0) race.onKartEvent(kart, 'starEnd');
  }
  if (kart.shrink > 0) kart.shrink -= dt;
  if (kart.ink > 0) kart.ink -= dt;
  if (kart.goldenCd > 0) kart.goldenCd -= dt;
  if (kart.golden > 0) {
    kart.golden -= dt;
    if (kart.golden <= 0) race.onKartEvent(kart, 'goldenEnd');
  }
  if (kart.spin > 0) {
    kart.spin -= dt;
    if (kart.spin > 0) {
      kart.yaw += kart.spinDir * 13 * dt;
    }
  }
  if (kart.stall > 0) kart.stall -= dt;
  if (kart.airTrick && kart.trickTime > 0) kart.trickTime -= dt;

  // ---- roulette e oggetti ----
  if (kart.roulette > 0) {
    if (input.itemPressed) kart.roulette -= 0.16;
    kart.roulette -= dt;
    if (kart.roulette <= 0) {
      kart.roulette = 0;
      race.onKartEvent(kart, 'itemReady');
    }
  }
  if (kart.item && kart.roulette <= 0) {
    const trailable = kart.item.kind === 'banana' || kart.item.kind === 'greenShell' || kart.item.kind === 'redShell' || kart.item.kind === 'bobomb';
    if (input.itemHeld && trailable) {
      kart.itemHeldTime += dt;
      if (kart.itemHeldTime > 0.16) kart.trailing = true;
    } else if (!input.itemHeld) {
      kart.itemHeldTime = 0;
      if (kart.trailing && !input.itemReleased) {
        // rimane in scia finché non viene rilasciato? No: rilasciato gestito da itemReleased
      }
    }
    if (input.itemReleased) {
      kart.trailing = false;
      kart.itemHeldTime = 0;
      race.onKartEvent(kart, 'useItem');
    }
  } else {
    kart.trailing = false;
    kart.itemHeldTime = 0;
  }

  // ---- BULLET BILL ----
  if (kart.bullet > 0) {
    kart.bullet -= dt;
    const bs = kart.topSpeed * 1.72;
    const ds = (bs * dt) / track.length;
    const newS = track.wrapS(kart.s + ds);
    const fr = track.frameAt(newS);
    const p = fr.pos.clone();
    kart.pos.set(p.x, p.y + 1.25, p.z);
    kart.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
    kart.speed = bs;
    kart.lat = 0;
    kart.sampleIndex = fr.i;
    kart.groundY = p.y;
    kart.surfaceUp.set(0, 1, 0);
    kart.drifting.active = false;
    kart.gliding = false;
    kart.grounded = true;
    kart.vy = 0;
    if (kart.bullet <= 0) {
      kart.bullet = 0;
      kart.bulletActive = false;
      kart.visual.root.visible = true;
      kart.pos.set(p.x, p.y, p.z);
      kart.boost = Math.max(kart.boost, 0.45);
      kart.boostPower = 1.3;
      race.onKartEvent(kart, 'bulletEnd');
    } else {
      if (Math.random() < 0.6) P.emit(p.x, p.y + 1.4, p.z, { count: 2, color: 0xffa030, size: 0.5, life: 0.3, speed: 2, gravity: -1, dir: fr.fwdH.clone().multiplyScalar(-1) });
    }
    updateProgress(kart, race, newS, prevS);
    return;
  }

  const steerInput = clamp(input.steer, -1, 1);
  kart.steerVis += (steerInput - kart.steerVis) * Math.min(1, dt * 12);
  const speedFactor = clamp(Math.abs(kart.speed) / 9, 0, 1) * (1 - 0.28 * clamp(Math.abs(kart.speed) / kart.topSpeed, 0, 1));
  const canControl = kart.spin <= 0;

  // ============================================================
  // PLANATA (GLIDER)
  // ============================================================
  if (kart.gliding) {
    // velocità di planata
    const targetSpeed = kart.topSpeed * 0.96 * kart.glideSpeed;
    kart.speed += (targetSpeed - kart.speed) * Math.min(1, dt * 2.2);
    // sterzo
    const turn = kart.turnRate * 0.85;
    if (canControl) kart.yaw += steerInput * turn * dt;
    // beccheggio: accelera = naso giù (più veloce), frena = naso su
    let targetVy = -2.0 * kart.glideDescent;
    if (input.brake) targetVy = 0.8 * kart.glideDescent;
    else if (input.accel) targetVy = -3.2 * kart.glideDescent;
    kart.vy += (targetVy - kart.vy) * Math.min(1, dt * 2.5);
    // movimento
    kart.pos.x += Math.sin(kart.yaw) * kart.speed * dt;
    kart.pos.z += Math.cos(kart.yaw) * kart.speed * dt;
    kart.pos.y += kart.vy * dt;
    const loc = track.locate(kart.pos.x, kart.pos.z, kart.sampleIndex, 26, kart.pos.y);
    kart.sampleIndex = loc.i;
    kart.lat = loc.lat;
    kart.surfaceUp.set(0, 1, 0);
    kart.surfaceRoll = 0;
    const hw = track.halfW[loc.i];
    const inGap = track.isGap(loc.s);
    const hasRoad = !inGap && (track.def.wallMode !== 'none' || Math.abs(loc.lat) <= hw + 1.0);
    const baseY = loc.groundY;
    kart.groundY = baseY;
    const onGlidePad = track.featureAt('glide', loc.s) !== null;
    if (hasRoad && !onGlidePad && kart.pos.y <= baseY + 0.08) {
      // atterraggio
      kart.gliding = false;
      kart.grounded = true;
      kart.vy = 0;
      kart.pos.y = baseY;
      race.onKartEvent(kart, 'land');
      P.emit(kart.pos.x, baseY + 0.2, kart.pos.z, { count: 8, color: 0xffffff, size: 0.4, life: 0.4, speed: 4, up: 0.5 });
      if (kart.airTrick) {
        kart.airTrick = false;
        startBoost(kart, 0.9, 1.3, 'trick');
        race.onKartEvent(kart, 'trickBoost');
      }
    } else if (kart.pos.y < baseY - 12) {
      beginFall(kart, race);
    }
    kart.offroad = false;
    kart.underwater = track.featureAt('underwater', loc.s) !== null;
    if (Math.random() < 0.5) {
      P.emit(kart.pos.x, kart.pos.y + 0.3, kart.pos.z, { count: 1, color: 0xbff4ff, size: 0.3, life: 0.35, speed: 1 });
    }
    updateProgress(kart, race, loc.s, prevS);
    kart.kmh = Math.abs(kart.speed) * 3.6;
    kart.rpm += (0.55 - kart.rpm) * Math.min(1, dt * 4);
    return;
  }

  // ============================================================
  // DERAPATA: INIZIO / FINE / CARICA
  // ============================================================
  let driftStartedThisFrame = false;
  if (canControl && kart.grounded && kart.stall <= 0) {
    // inizio derapata: salto + sterzo
    if (input.jumpPressed && !kart.drifting.active && !kart.charging && Math.abs(steerInput) > 0.3 && kart.speed > kart.topSpeed * 0.4) {
      driftStartedThisFrame = true;
      kart.drifting.active = true;
      kart.drifting.dir = Math.sign(steerInput);
      kart.drifting.charge = 0;
      kart.drifting.level = 0;
      kart.grounded = false;
      kart.vy = 3.6;
      race.onKartEvent(kart, 'driftStart');
    }
    // salto caricato: tien premuto salto in rettilineo
    if (input.jumpHeld && !kart.drifting.active && !kart.charging && Math.abs(steerInput) <= 0.3) {
      kart.charging = true;
      kart.chargeHold = 0;
      kart.chargePower = 0;
    }
  }
  if (kart.charging) {
    if (input.jumpHeld && kart.grounded && canControl) {
      kart.chargeHold = Math.min(1.0, kart.chargeHold + dt);
      kart.chargePower = kart.chargeHold;
      if (Math.random() < 0.4) {
        P.emit(kart.pos.x, kart.pos.y + 0.2, kart.pos.z, { count: 1, color: 0xfff2c0, size: 0.25, life: 0.25, speed: 1.5, up: 0.6 });
      }
    } else if (!input.jumpHeld) {
      const power = kart.chargePower;
      kart.charging = false;
      kart.chargePower = 0;
      kart.chargeHold = 0;
      if (kart.grounded && canControl) {
        kart.grounded = false;
        kart.vy = (6.2 + power * 9.6) * (kart.underwater ? 1.18 : 1);
        race.onKartEvent(kart, 'jump', power);
        P.emit(kart.pos.x, kart.pos.y + 0.15, kart.pos.z, { count: 10, color: 0xeae0c8, size: 0.4, life: 0.4, speed: 4, up: 0.4 });
      }
    }
  }

  if (kart.drifting.active) {
    if (!input.jumpHeld || !canControl || kart.speed < kart.topSpeed * 0.22) {
      endDrift(kart, race, canControl && input.jumpHeld === false);
    } else {
      kart.drifting.charge += dt;
      if (kart.grounded) {
        const [t1, t2, t3] = driftThresholds(kart);
        const lvl = kart.drifting.charge >= t3 ? 3 : kart.drifting.charge >= t2 ? 2 : kart.drifting.charge >= t1 ? 1 : 0;
        if (lvl > kart.drifting.level) {
          kart.drifting.level = lvl;
          race.onKartEvent(kart, 'driftLevel', lvl);
        }
      }
    }
  }

  // ============================================================
  // STERZO
  // ============================================================
  if (canControl) {
    if (kart.drifting.active) {
      const dir = kart.drifting.dir;
      const rel = steerInput * dir; // +1 interno, -1 esterno
      let factor: number;
      if (rel > 0) factor = 1.55 + rel * 0.45;
      else factor = 0.6 + (1 + rel) * 0.5;
      let turn = kart.turnRate * factor * kart.driftTurnMul;
      if (kart.cc === 200) turn *= 1.28;
      if (kart.cc === 200 && input.brake) turn *= 1.12;
      kart.yaw += dir * turn * dt * speedFactor;
    } else {
      let turn = kart.turnRate * kart.gripMul;
      if (kart.cc === 200) turn *= 1.1;
      kart.yaw += steerInput * turn * dt * speedFactor * (kart.speed < -0.5 ? -1 : 1);
    }
  }

  // ============================================================
  // VELOCITÀ
  // ============================================================
  if (kart.grounded) {
    const stall = kart.stall > 0;
    if (input.accel && canControl && !stall) {
      let acc = kart.accel;
      if (kart.offroad) acc *= 0.62;
      if (kart.underwater) acc *= 0.85;
      if (boosting) acc *= 1.8;
      if (kart.speed < 0) acc *= 2.2;
      kart.speed += acc * dt;
    } else if (input.brake && canControl && !stall) {
      if (kart.speed > 0.5) {
        kart.speed -= 40 * dt * (kart.drifting.active ? 0.55 : 1);
      } else if (kart.speed > -kart.topSpeed * 0.35) {
        kart.speed -= kart.accel * 0.6 * dt;
      }
    } else if (!stall || kart.speed > 0) {
      kart.speed -= Math.sign(kart.speed) * Math.min(Math.abs(kart.speed), 10 * dt);
      if (!kart.grounded) kart.speed *= 1;
    }
  }

  // limiti di velocità
  let maxSpeed = kart.topSpeed;
  if (boosting) maxSpeed *= kart.boostPower;
  if (kart.star > 0) maxSpeed *= 1.25;
  if (kart.shrink > 0) maxSpeed *= 0.5;
  if (kart.underwater) maxSpeed *= 0.82;
  const onGrass = kart.offroad && kart.grounded;
  if (onGrass) maxSpeed *= kart.offroadFactor;
  if (kart.speed > maxSpeed) {
    kart.speed = Math.max(maxSpeed, kart.speed - (boosting ? 30 : 55) * dt);
  }
  if (kart.speed < -kart.topSpeed * 0.35) kart.speed = -kart.topSpeed * 0.35;

  // ============================================================
  // MOVIMENTO ORIZZONTALE
  // ============================================================
  let moveDir = kart.yaw;
  if (kart.drifting.active) moveDir = kart.yaw - kart.drifting.dir * 0.24;
  kart.pos.x += Math.sin(moveDir) * kart.speed * dt;
  kart.pos.z += Math.cos(moveDir) * kart.speed * dt;

  let loc = track.locate(kart.pos.x, kart.pos.z, kart.sampleIndex, 24, kart.pos.y);
  kart.sampleIndex = loc.i;
  let s = loc.s;
  let lat = loc.lat;
  let hw = track.halfW[loc.i];
  const sideV = track.side[loc.i];

  // limiti laterali
  if (track.def.wallMode === 'walls' && !inGapZoneEarly(track, s)) {
    const limit = hw - 0.85;
    if (Math.abs(lat) > limit) {
      const excess = lat - Math.sign(lat) * limit;
      kart.pos.x -= sideV.x * excess;
      kart.pos.z -= sideV.z * excess;
      lat = Math.sign(lat) * limit;
      kart.speed *= 1 - 1.8 * dt;
      if (Math.abs(kart.speed) > kart.topSpeed * 0.4 && Math.random() < 0.5) {
        P.emit(kart.pos.x, kart.pos.y + 0.5, kart.pos.z, { count: 2, color: 0xffe9a0, size: 0.25, life: 0.25, speed: 3 });
      }
    }
  } else if (track.def.wallMode === 'open') {
    const limit = track.def.offroadLimit ?? hw + 20;
    if (Math.abs(lat) > limit) {
      const excess = lat - Math.sign(lat) * limit;
      kart.pos.x -= sideV.x * excess;
      kart.pos.z -= sideV.z * excess;
      lat = Math.sign(lat) * limit;
      kart.speed *= 1 - 2.2 * dt;
    }
  }

  // tubi warp
  const pipe = track.featureAt('pipe', s);
  if (pipe && pipe.toS !== undefined && kart.spin <= 0) {
    const f0 = pipe.lat0 ?? -1, f1 = pipe.lat1 ?? 1;
    const lf = lat / hw;
    if (lf >= Math.min(f0, f1) && lf <= Math.max(f0, f1)) {
      const ts = pipe.toS;
      const tlat = (pipe.toLat ?? 0) * track.getHalfW(ts);
      const fr = track.frameAt(ts);
      kart.pos.copy(fr.pos).addScaledVector(fr.side, tlat);
      kart.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
      kart.sampleIndex = fr.i;
      kart.s = ts;
      kart.prevS = ts;
      kart.lat = tlat;
      kart.surfaceUp.copy(fr.upN);
      race.onKartEvent(kart, 'pipe');
      P.emit(kart.pos.x, kart.pos.y + 1, kart.pos.z, { count: 16, color: 0x35ff8a, size: 0.45, life: 0.5, speed: 5, up: 0.8 });
      return;
    }
  }

  // pannelli boost e planata
  const boostPad = track.featureAt('boost', s);
  if (boostPad && kart.grounded && kart.spin <= 0) {
    const lf = lat / hw;
    if (lf >= (boostPad.lat0 ?? -1) && lf <= (boostPad.lat1 ?? 1)) {
      startBoost(kart, 1.15, 1.42, 'pad');
      if (kart.id === 0 && Math.random() < 0.2) race.onKartEvent(kart, 'padBoost');
      P.emit(kart.pos.x, kart.pos.y + 0.3, kart.pos.z, { count: 2, color: 0x4fd8ff, size: 0.35, life: 0.3, speed: 3, dir: track.fwdH[loc.i].clone().multiplyScalar(-1) });
    }
  }
  const glidePad = track.featureAt('glide', s);
  if (glidePad && kart.grounded && kart.spin <= 0) {
    const lf = lat / hw;
    if (lf >= (glidePad.lat0 ?? -1) && lf <= (glidePad.lat1 ?? 1)) {
      kart.gliding = true;
      kart.grounded = false;
      kart.vy = 7.0;
      kart.pos.y += 0.5;
      kart.drifting.active = false;
      race.onKartEvent(kart, 'glideStart');
    }
  }

  // ============================================================
  // QUOTA / SALTI / RAMPE / VUOTO
  // ============================================================
  const inGap = track.isGap(s);
  const platformY = track.platformSupport(s, lat);
  let baseGround = loc.groundY;
  let hasGround = true;
  if (platformY !== null) {
    baseGround = platformY;
  } else if (inGap) {
    hasGround = false;
  } else if (track.def.wallMode === 'none' && Math.abs(lat) > hw + 1.0) {
    hasGround = false;
  }
  const ramp = hasGround ? track.rampAt(s, lat) : { lift: 0, feature: null, atEnd: false };
  const groundY = baseGround + ramp.lift;

  if (kart.grounded) {
    if (!hasGround) {
      // ha guidato nel vuoto
      kart.grounded = false;
      kart.vy = 0;
      beginFall(kart, race);
    } else {
      kart.pos.y = groundY;
      kart.groundY = baseGround;
      kart.vy = 0;
      kart.lastSafeS = s;
      kart.lastSafeLat = clamp(lat, -hw * 0.5, hw * 0.5);
      // lancio dalla rampa
      if (ramp.lift > 0 && ramp.atEnd && Math.abs(kart.speed) > 8 && ramp.feature) {
        const f = ramp.feature;
        const h = f.height ?? 1.6;
        kart.grounded = false;
        kart.vy = Math.sqrt(2 * GRAV * h) * 1.04;
        if (f.toS2 !== undefined) {
          kart.shortcutLift = { toS: f.toS2, toLat: f.toLat ?? 0 };
          kart.vy *= 1.12;
        }
        race.onKartEvent(kart, 'rampLaunch');
        P.emit(kart.pos.x, kart.pos.y + 0.3, kart.pos.z, { count: 6, color: 0xffffff, size: 0.3, life: 0.3, speed: 3, up: 0.5 });
      }
    }
  } else {
    // in aria
    kart.airTime += dt;
    const grav = GRAV * (kart.underwater ? 0.55 : 1) * (kart.shortcutLift ? 0.62 : 1);
    kart.vy -= grav * dt;
    kart.pos.y += kart.vy * dt;

    // acrobazia: salto in aria (non vale il salto che avvia la derapata)
    if (canControl && input.jumpPressed && !kart.airTrick && kart.airTime > 0.1 && !driftStartedThisFrame) {
      kart.airTrick = true;
      kart.trickTime = 0.55;
      race.onKartEvent(kart, 'trick');
    }

    // atterraggio
    if (hasGround && kart.pos.y <= groundY && kart.vy <= 0) {
      const airDur = kart.airTime;
      kart.grounded = true;
      kart.pos.y = groundY;
      kart.vy = 0;
      kart.airTime = 0;
      kart.groundY = baseGround;
      kart.lastSafeS = s;
      if (kart.shortcutLift) {
        const ts = track.wrapS(kart.shortcutLift.toS);
        const fr = track.frameAt(ts);
        kart.pos.copy(fr.pos);
        kart.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
        kart.sampleIndex = fr.i;
        kart.s = ts;
        kart.prevS = ts;
        kart.lat = 0;
        kart.surfaceUp.copy(fr.upN);
        kart.shortcutLift = null;
        startBoost(kart, 0.6, 1.32, 'trick');
        race.onKartEvent(kart, 'shortcutLand');
      }
      if (kart.airTrick) {
        kart.airTrick = false;
        kart.trickTime = 0;
        startBoost(kart, 0.9, 1.3, 'trick');
        race.onKartEvent(kart, 'trickBoost');
      }
      race.onKartEvent(kart, 'land', airDur);
      P.emit(kart.pos.x, kart.pos.y + 0.15, kart.pos.z, { count: 6, color: 0xeae0c8, size: 0.35, life: 0.35, speed: 4, up: 0.4 });
    } else if (!hasGround && kart.pos.y < baseGround - 16 && !kart.gliding) {
      beginFall(kart, race);
    }
  }

  // stato superficie
  kart.lat = lat;
  kart.offroad = track.def.theme !== 'arena' && Math.abs(lat) > hw + 0.3;
  kart.underwater = track.featureAt('underwater', s) !== null;
  kart.wallRiding = track.featureAt('wallride', s) !== null;
  kart.groundY = baseGround;
  if (kart.grounded) {
    kart.surfaceUp.copy(track.upN[loc.i]);
    kart.surfaceRoll = track.roll[loc.i];
  } else {
    kart.surfaceUp.copy(track.upN[loc.i]);
    kart.surfaceRoll = track.roll[loc.i];
  }

  // direzione sbagliata
  const fh = track.fwdH[loc.i];
  const fdot = Math.sin(kart.yaw) * fh.x + Math.cos(kart.yaw) * fh.z;
  kart.wrongWay = kart.speed > 7 && fdot < -0.3 && !kart.finished && race.mode !== 'battle' && race.mode !== 'freeroam';

  // ============================================================
  // MONETE, SCIA, PARTICELLE
  // ============================================================
  const coins = track.coins;
  if (coins.length > 0 && !kart.finished) {
    for (let ci = 0; ci < coins.length; ci++) {
      const c = coins[ci];
      if (!c.active) continue;
      const dx = kart.pos.x - c.x, dz = kart.pos.z - c.z;
      if (dx * dx + dz * dz < 2.1 && Math.abs(kart.pos.y + 0.5 - c.y) < 2.2) {
        track.collectCoin(ci, race.time);
        kart.coins = Math.min(10, kart.coins + 1);
        race.onKartEvent(kart, 'coin');
      }
    }
  }

  // scia (slipstream)
  if (!boosting && kart.grounded && !kart.drifting.active && kart.speed > kart.topSpeed * 0.7 && Math.abs(kart.steerVis) < 0.6) {
    const fx = Math.sin(kart.yaw), fz = Math.cos(kart.yaw);
    let inSlip = false;
    for (const other of race.karts) {
      if (other === kart || other.bulletActive) continue;
      const ox = other.pos.x - kart.pos.x, oz = other.pos.z - kart.pos.z;
      const ahead = ox * fx + oz * fz;
      if (ahead < 1.8 || ahead > 11) continue;
      const lateral = Math.abs(ox * fz - oz * fx);
      if (lateral > 2.4) continue;
      if (Math.abs(other.pos.y - kart.pos.y) > 2.5) continue;
      const ofx = Math.sin(other.yaw), ofz = Math.cos(other.yaw);
      if (ofx * fx + ofz * fz < 0.75) continue;
      if (other.speed < other.topSpeed * 0.55) continue;
      inSlip = true;
      break;
    }
    if (inSlip) {
      kart.slipstream = Math.min(1.6, kart.slipstream + dt);
      if (Math.random() < 0.35) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const rx = Math.cos(kart.yaw) * side * 1.3, rz = -Math.sin(kart.yaw) * side * 1.3;
        P.emit(kart.pos.x + rx, kart.pos.y + 0.8 + Math.random(), kart.pos.z + rz, {
          count: 1, color: 0xcfefff, size: 0.22, life: 0.3, speed: 1.5, dir: new THREE.Vector3(fx * 2, 0, fz * 2),
        });
      }
      if (kart.slipstream >= 1.5) {
        kart.slipstream = 0;
        startBoost(kart, 1.05, 1.32, 'slip');
        race.onKartEvent(kart, 'slipstream');
      }
    } else {
      kart.slipstream = Math.max(0, kart.slipstream - dt * 1.6);
    }
  } else {
    kart.slipstream = Math.max(0, kart.slipstream - dt * 2);
  }

  // particelle visive
  if (kart.grounded && kart.drifting.active && Math.random() < 0.9) {
    const lvl = kart.drifting.level;
    const col = lvl === 0 ? 0xffffff : lvl === 1 ? 0x4fd8ff : lvl === 2 ? 0xff9a2a : 0xc45bff;
    const fwdx = Math.sin(kart.yaw), fwdz = Math.cos(kart.yaw);
    const rx = Math.cos(kart.yaw), rz = -Math.sin(kart.yaw);
    const rearX = kart.pos.x - fwdx * 1.1;
    const rearZ = kart.pos.z - fwdz * 1.1;
    for (const sd of [-1, 1]) {
      P.emit(rearX + rx * sd * 0.95, kart.pos.y + 0.2, rearZ + rz * sd * 0.95, {
        count: lvl === 0 ? 1 : 2, color: col, size: lvl === 0 ? 0.2 : 0.3, life: 0.28,
        speed: lvl === 3 ? 5 : 3, up: 0.5, gravity: 8,
        dir: new THREE.Vector3(-fwdx, 0.2, -fwdz),
      });
    }
  }
  if (boosting && Math.random() < 0.8 && kart.grounded) {
    const fwdx = Math.sin(kart.yaw), fwdz = Math.cos(kart.yaw);
    P.emit(kart.pos.x - fwdx * 1.4, kart.pos.y + 0.55, kart.pos.z - fwdz * 1.4, {
      count: 2, color: kart.boostPower > 1.38 ? 0xff7a2a : 0x4fd8ff, size: 0.42, life: 0.22, speed: 2.5,
      dir: new THREE.Vector3(-fwdx, 0.15, -fwdz),
    });
  }
  if (onGrass && Math.abs(kart.speed) > kart.topSpeed * 0.2 && Math.random() < 0.5) {
    P.emit(kart.pos.x, kart.pos.y + 0.15, kart.pos.z, { count: 2, color: 0xd9c9a0, size: 0.35, life: 0.4, speed: 2.5, up: 0.5 });
  }
  if (kart.underwater && Math.random() < 0.25) {
    P.emit(kart.pos.x + (Math.random() - 0.5), kart.pos.y + 1 + Math.random() * 2, kart.pos.z + (Math.random() - 0.5), {
      count: 1, color: 0x9fe8ff, size: 0.25, life: 0.7, speed: 0.4, up: 1.4, gravity: -2,
    });
  }
  if (kart.stall > 0 && Math.random() < 0.5) {
    P.emit(kart.pos.x, kart.pos.y + 1.1, kart.pos.z, { count: 2, color: 0x2a2a2a, size: 0.55, life: 0.7, speed: 1.2, up: 0.9, gravity: 1.5 });
  }

  // ============================================================
  // FINE FRAME
  // ============================================================
  if (kart.boost > 0) {
    kart.boost -= dt;
    if (kart.boost <= 0) {
      kart.boost = 0;
      kart.boostPower = 1;
      kart.boostKind = '';
    }
  }
  updateProgress(kart, race, s, prevS);

  // RPM motore (per audio e tachimetro)
  const ratio = clamp(Math.abs(kart.speed) / kart.topSpeed, 0, 1.3);
  let target = 0.18 + ratio * 0.72;
  if (boosting) target += 0.12;
  if (input.accel && kart.stall <= 0 && Math.abs(kart.speed) < kart.topSpeed * 0.2) target += 0.12;
  if (kart.drifting.active) target += 0.06;
  if (kart.stall > 0) target = 0.08;
  kart.rpm += (target - kart.rpm) * Math.min(1, dt * 6);
  kart.kmh = Math.abs(kart.speed) * 3.6;
  kart.throttleVis = input.accel ? 1 : 0;
  void HALF_PI;
}
