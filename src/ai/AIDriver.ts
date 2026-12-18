import * as THREE from 'three';
import type { GameMode, KartInput } from '../core/types';
import type { Kart } from '../entities/Kart';
import type { ItemManager } from '../entities/Items';
import type { Track } from '../tracks/Track';

export interface AIContext {
  track: Track;
  mode: GameMode;
  time: number;
  karts: Kart[];
  items: ItemManager;
  player: Kart;
}

const DIFFICULTY = [
  { speed: 0.80, rubber: 0.05, itemDelay: 1.7, drift: false, laneSwing: 0.5, aim: 0.5 },
  { speed: 0.90, rubber: 0.06, itemDelay: 1.05, drift: true, laneSwing: 0.55, aim: 0.72 },
  { speed: 0.975, rubber: 0.07, itemDelay: 0.6, drift: true, laneSwing: 0.6, aim: 0.85 },
  { speed: 1.03, rubber: 0.075, itemDelay: 0.32, drift: true, laneSwing: 0.65, aim: 0.95 },
];

const EMPTY_INPUT: KartInput = {
  accel: false, brake: false, steer: 0, jumpHeld: false, jumpPressed: false,
  itemHeld: false, itemPressed: false, itemReleased: false,
};

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export class AIDriver {
  private kart: Kart;
  private cfg: (typeof DIFFICULTY)[number];
  private laneBase: number;
  private phase: number;
  private itemTimer = 0;
  private itemPulse = 0;
  private lastItemKey = '';
  private mashTimer = 0;
  private driftCooldown = 0;
  private driftHold = 0;
  private driftDir = 0;
  private stuckTimer = 0;
  private reverseTimer = 0;
  private stuckDir = 1;
  private rubber = 1;
  /** per battaglia */
  private bx = 0;
  private bz = 0;
  private bTimer = 0;
  private bHasTarget = false;

  constructor(kart: Kart, difficulty: number, laneBase: number, seed: number) {
    this.kart = kart;
    this.cfg = DIFFICULTY[clamp(difficulty, 0, 3)] ?? DIFFICULTY[1];
    this.laneBase = laneBase;
    // i piloti più leggeri sterzano un po' meglio
    this.phase = seed * 1.37;
  }

  private resetItemTimer(): void {
    this.itemTimer = this.cfg.itemDelay + Math.random() * 0.8;
  }

  update(dt: number, ctx: AIContext): KartInput {
    const kart = this.kart;
    const input: KartInput = { ...EMPTY_INPUT };
    if (kart.eliminated) return input;

    // ---- Oggetti: roulette / uso / scia difensiva ----
    if (kart.roulette > 0) {
      this.mashTimer -= dt;
      if (this.mashTimer <= 0) {
        input.itemPressed = true;
        this.mashTimer = 0.075;
      }
    } else if (kart.item) {
      const key = kart.item.kind + ':' + kart.item.count;
      if (key !== this.lastItemKey) {
        this.lastItemKey = key;
        this.resetItemTimer();
        this.itemPulse = 0;
      }
      this.itemTimer -= dt;
      if (this.itemPulse === 1) {
        // secondo frame del pulse: rilascio → uso
        input.itemReleased = true;
        this.itemPulse = 0;
      } else if (ctx.mode === 'battle') {
        if (this.battleUseItem(ctx)) {
          input.itemHeld = true;
          this.itemPulse = 1;
        }
      } else {
        const threat = ctx.items.incoming[kart.id] || 0;
        const trailable = kart.item.kind === 'banana' || kart.item.kind === 'greenShell' || kart.item.kind === 'redShell' || kart.item.kind === 'bobomb';
        if (threat > 0) {
          if (kart.item.kind === 'horn') {
            if (this.itemPulse === 0) {
              input.itemHeld = true;
              this.itemPulse = 1;
            }
          } else if (trailable) {
            input.itemHeld = true;
          }
        } else if (kart.trailing) {
          // minaccia finita: rilascia per usare l'oggetto
          input.itemHeld = false;
          input.itemReleased = true;
          kart.trailing = false;
        } else if (this.shouldUseItem(kart, ctx)) {
          input.itemHeld = true;
          this.itemPulse = 1;
        }
      }
    } else {
      this.lastItemKey = '';
    }
    // nota: itemHeld può essere true nella stessa frame in cui itemPulse=1
    if (this.itemPulse === 1 && !input.itemReleased) input.itemHeld = true;

    // ---- Rubber banding ----
    if (ctx.mode !== 'battle' && ctx.mode !== 'freeroam') {
      const myProg = (kart.started ? kart.lap : -1) + kart.s;
      const p = ctx.player;
      const plProg = (p.started ? p.lap : -1) + p.s;
      const diff = plProg - myProg;
      if (diff > 0.03) this.rubber = 1 + Math.min(this.cfg.rubber, diff * 0.6);
      else if (diff < -0.03) this.rubber = 1 - Math.min(this.cfg.rubber, -diff * 0.6);
      else this.rubber = 1;
    } else {
      this.rubber = 1;
    }

    // ---- Ripartenza da blocco ----
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      input.brake = true;
      input.steer = this.stuckDir;
      return input;
    }
    const speed = Math.abs(kart.speed);
    if (speed < 2 && kart.spin <= 0 && kart.stall <= 0) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 1.5) {
      this.stuckTimer = 0;
      this.reverseTimer = 1.05;
      this.stuckDir = -Math.sign(kart.lat) || 1;
      input.brake = true;
      input.steer = this.stuckDir;
      return input;
    }

    if (ctx.mode === 'battle') {
      return this.driveBattle(dt, ctx, input);
    }

    return this.driveRace(dt, ctx, input);
  }

  // ------------------------------------------------------------------
  private driveRace(dt: number, ctx: AIContext, input: KartInput): KartInput {
    const kart = this.kart;
    const track = ctx.track;
    const len = track.length;
    const hw = track.getHalfW(kart.s);

    // curva davanti
    const frA = track.frameAt(track.wrapS(kart.s + 3 / len));
    const frB = track.frameAt(track.wrapS(kart.s + (8 + Math.abs(kart.speed) * 0.55) / len));
    const angA = Math.atan2(frA.fwdH.x, frA.fwdH.z);
    const angB = Math.atan2(frB.fwdH.x, frB.fwdH.z);
    const turn = wrapAngle(angB - angA);
    const curv = Math.abs(turn);

    // senza guardrail (Pista Arcobaleno) i piloti AI restano vicino al centro e rallentano di più in curva
    const noRails = track.def.wallMode === 'none';

    // corsia desiderata
    let lane = this.laneBase * (noRails ? 0.3 : 1) + Math.sin(ctx.time * 0.35 + this.phase) * 0.18 * this.cfg.laneSwing * (noRails ? 0.3 : 1);
    lane += Math.sign(turn) * Math.min(noRails ? 0.1 : 0.28, curv * 0.32);

    // evita altri piloti
    for (const other of ctx.karts) {
      if (other === kart || other.eliminated) continue;
      let ds = other.s - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const ahead = ds * len;
      if (ahead > 0.5 && ahead < 6.5 + Math.abs(kart.speed) * 0.13) {
        const otherLat = other.lat;
        const myLat = lane * hw;
        const d = otherLat - myLat;
        if (Math.abs(d) < 2.7) {
          lane += (d > 0 ? -1 : 1) * ((2.7 - Math.abs(d)) / hw) * 0.55;
        }
      }
    }

    // evita pericoli (buche, granchi, thwomp, banane)
    const hazards = ctx.items.getHazards();
    for (const hz of hazards) {
      let ds = hz.s - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const ahead = ds * len;
      if (ahead > -1 && ahead < 9) {
        const d = hz.lat - lane * hw;
        const rad = hz.kind === 'banana' ? 2.0 : 2.6;
        if (Math.abs(d) < rad) {
          lane += (d > 0 ? -1 : 1) * ((rad - Math.abs(d)) / hw) * 0.7;
        }
      }
    }
    const statics = OBSTACLE_CACHE.get(ctx.track) ?? [];
    for (const haz of statics) {
      let ds = haz.s - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const ahead = ds * len;
      if (ahead > -0.5 && ahead < 8) {
        const d = haz.lat - lane * hw;
        const rad = haz.radius + 1.2;
        if (Math.abs(d) < rad) {
          lane += (d > 0 ? -1 : 1) * ((rad - Math.abs(d)) / hw) * 0.75;
        }
      }
    }

    // piattaforme mobili: punta dove si trova la piattaforma
    for (const pl of track.platforms) {
      let ds = pl.s - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const ahead = ds * len;
      if (ahead > -4 && ahead < 13) {
        lane = clamp(pl.lat / track.getHalfW(pl.s), -0.68, 0.68);
      }
    }

    // pannelli speciali: mira al centro
    if (track.featureAt('glide', track.wrapS(kart.s + 10 / len))) lane *= 0.35;
    if (track.featureAt('pipe', track.wrapS(kart.s + 6 / len))) {
      const pipe = track.featureAt('pipe', track.wrapS(kart.s + 6 / len));
      if (pipe) lane = ((pipe.lat0 ?? 0) + (pipe.lat1 ?? 0)) * 0.5;
    }
    const laneLim = noRails ? 0.3 : 0.68;
    lane = clamp(lane, -laneLim, laneLim);

    // rampe: punta al centro e arriva con velocità
    let rampAhead = false;
    for (const f of track.featuresOf('ramp')) {
      if (f.toS2 !== undefined) continue;
      let ds = f.s0 - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const ahead = ds * len;
      if (ahead > -1.5 && ahead < 16) {
        lane = 0;
        rampAhead = true;
      }
    }

    const lookDist = noRails ? 4.0 + Math.abs(kart.speed) * 0.2 : 5.5 + Math.abs(kart.speed) * 0.3;
    const sTarget = track.wrapS(kart.s + lookDist / len);
    const target = track.posAtFlat(sTarget, lane * track.getHalfW(sTarget));
    const desired = Math.atan2(target.x - kart.pos.x, target.z - kart.pos.z);
    const diff = wrapAngle(desired - kart.yaw);
    let steer = clamp(diff * (noRails ? 3.4 : 2.5), -1, 1);

    // derapata
    this.driftCooldown -= dt;
    let jumpHeld = false;
    let jumpPressed = false;
    if (kart.drifting.active) {
      this.driftHold += dt;
      jumpHeld = true;
      steer = this.driftDir;
      const wrongWayTurn = Math.sign(turn) !== this.driftDir && Math.abs(turn) > 0.25;
      const end = this.driftHold > 3.25 || (curv < 0.2 && this.driftHold > 0.65) || (wrongWayTurn && this.driftHold > 0.8) || Math.abs(kart.lat) > hw - 1.3;
      if (end) {
        jumpHeld = false;
        this.driftCooldown = 1.05;
      }
    } else if (
      this.cfg.drift && !noRails && kart.grounded && kart.spin <= 0 && kart.stall <= 0 &&
      Math.abs(kart.speed) > kart.topSpeed * 0.56 && curv > 0.52 && this.driftCooldown <= 0 &&
      !kart.charging && Math.abs(kart.lat) < hw - 2.2
    ) {
      this.driftDir = Math.sign(turn) || 1;
      jumpPressed = true;
      jumpHeld = true;
      steer = this.driftDir;
      this.driftHold = 0;
    }

    // velocità
    const cornerSlow = rampAhead ? 0 : clamp(curv * (noRails ? 0.8 : 0.5), 0, noRails ? 0.52 : 0.38);
    let skill = this.cfg.speed * this.rubber;
    if (kart.ink > 0) skill *= 0.9;
    if (ctx.mode === 'timetrial') skill = this.cfg.speed;
    const targetSpeed = kart.topSpeed * skill * (1 - cornerSlow);
    let accel = Math.abs(kart.speed) < targetSpeed;
    let brake = Math.abs(kart.speed) > targetSpeed * 1.14;
    if (rampAhead) { accel = true; brake = false; }
    if (kart.drifting.active) {
      accel = true;
      brake = false;
      if (kart.cc === 200 && Math.abs(turn) > 0.7) brake = true;
    }
    if (Math.abs(diff) > (noRails ? 0.75 : 1.1) && Math.abs(kart.speed) > kart.topSpeed * (noRails ? 0.32 : 0.45)) {
      accel = false;
      brake = true;
    }
    input.accel = accel;
    input.brake = brake;
    input.steer = steer;
    input.jumpHeld = jumpHeld;
    input.jumpPressed = jumpPressed;
    return input;
  }

  // ------------------------------------------------------------------
  private driveBattle(dt: number, ctx: AIContext, input: KartInput): KartInput {
    const kart = this.kart;
    const track = ctx.track;
    const hw = track.getHalfW(kart.s);
    this.bTimer -= dt;

    let opponent: Kart | null = null;
    let bestD = Infinity;
    for (const k of ctx.karts) {
      if (k === kart || k.eliminated) continue;
      const d = Math.hypot(k.pos.x - kart.pos.x, k.pos.z - kart.pos.z);
      if (d < bestD) { bestD = d; opponent = k; }
    }

    const hasAttackItem = kart.item && kart.roulette <= 0 &&
      (kart.item.kind === 'greenShell' || kart.item.kind === 'redShell' || kart.item.kind === 'bobomb' || kart.item.kind === 'banana');
    if (hasAttackItem && opponent && bestD < 20) {
      this.bx = opponent.pos.x;
      this.bz = opponent.pos.z;
      this.bHasTarget = true;
    } else if (!this.bHasTarget || this.bTimer <= 0) {
      // vai verso il cubo oggetto più vicino, altrimenti punto casuale
      let chosen: { x: number; z: number } | null = null;
      let cd = Infinity;
      for (const b of ctx.items.boxes) {
        if (!b.active) continue;
        const d = Math.hypot(b.x - kart.pos.x, b.z - kart.pos.z);
        if (d < cd) { cd = d; chosen = { x: b.x, z: b.z }; }
      }
      if (chosen && Math.random() < 0.72) {
        this.bx = chosen.x; this.bz = chosen.z;
      } else {
        const s = Math.random();
        const lat = (Math.random() * 2 - 1) * 0.62 * hw;
        const p = track.posAtFlat(s, lat);
        this.bx = p.x; this.bz = p.z;
      }
      this.bHasTarget = true;
      this.bTimer = 1.6 + Math.random() * 1.6;
    }
    // resta lontano dal bordo
    if (Math.abs(kart.lat) > hw * 0.8) {
      const center = track.posAtFlat(kart.s, 0);
      this.bx = center.x; this.bz = center.z;
    }

    const desired = Math.atan2(this.bx - kart.pos.x, this.bz - kart.pos.z);
    const diff = wrapAngle(desired - kart.yaw);
    input.steer = clamp(diff * 2.4, -1, 1);
    input.accel = Math.abs(diff) < 1.3;
    input.brake = Math.abs(diff) > 1.8 && Math.abs(kart.speed) > kart.topSpeed * 0.4;
    if (Math.hypot(this.bx - kart.pos.x, this.bz - kart.pos.z) < 3) {
      this.bHasTarget = false;
      this.bTimer = 0;
    }
    void dt;
    return input;
  }

  private battleUseItem(ctx: AIContext): boolean {
    const kart = this.kart;
    const item = kart.item;
    if (!item) return false;
    const k = item.kind;
    if (k === 'coin' || k === 'star' || k === 'mushroom' || k === 'goldenMushroom' || k === 'bullet' || k === 'lightning' || k === 'blooper' || k === 'horn' || k === 'blueShell') {
      return this.itemTimer <= 0;
    }
    if (k === 'banana') {
      let nearest = Infinity;
      for (const o of ctx.karts) {
        if (o === kart || o.eliminated) continue;
        nearest = Math.min(nearest, Math.hypot(o.pos.x - kart.pos.x, o.pos.z - kart.pos.z));
      }
      return nearest < 7 || this.itemTimer <= 0;
    }
    // gusci e bob-omba: mira al bersaglio più vicino
    let target: Kart | null = null;
    let best = Infinity;
    for (const o of ctx.karts) {
      if (o === kart || o.eliminated) continue;
      const d = Math.hypot(o.pos.x - kart.pos.x, o.pos.z - kart.pos.z);
      if (d < best) { best = d; target = o; }
    }
    if (!target) return false;
    if (k === 'redShell') return best < 40;
    const ang = Math.abs(wrapAngle(Math.atan2(target.pos.x - kart.pos.x, target.pos.z - kart.pos.z) - kart.yaw));
    return (ang < 0.35 * this.cfg.aim + 0.08 && best < 22) || this.itemTimer <= 0;
  }

  private shouldUseItem(kart: Kart, ctx: AIContext): boolean {
    const item = kart.item;
    if (!item) return false;
    if (this.itemTimer > 0) return false;
    const k = item.kind;
    const track = ctx.track;
    if (k === 'coin' || k === 'star' || k === 'lightning' || k === 'blooper' || k === 'bullet' || k === 'blueShell') return true;
    if (k === 'goldenMushroom') return true;
    if (k === 'mushroom') {
      const frA = track.frameAt(track.wrapS(kart.s + 3 / track.length));
      const frB = track.frameAt(track.wrapS(kart.s + 0.035));
      const curv = Math.abs(wrapAngle(Math.atan2(frB.fwdH.x, frB.fwdH.z) - Math.atan2(frA.fwdH.x, frA.fwdH.z)));
      return curv < 0.32 || kart.offroad || Math.abs(kart.speed) < kart.topSpeed * 0.55;
    }
    if (k === 'horn') {
      let near = Infinity;
      for (const o of ctx.karts) {
        if (o === kart || o.eliminated) continue;
        near = Math.min(near, Math.hypot(o.pos.x - kart.pos.x, o.pos.z - kart.pos.z));
      }
      return near < 4.5 || this.itemTimer < -7;
    }
    if (k === 'banana') {
      // qualcuno dietro?
      const fx = Math.sin(kart.yaw), fz = Math.cos(kart.yaw);
      for (const o of ctx.karts) {
        if (o === kart || o.eliminated) continue;
        const dx = o.pos.x - kart.pos.x, dz = o.pos.z - kart.pos.z;
        const behind = -(dx * fx + dz * fz);
        const side = Math.abs(dx * fz - dz * fx);
        if (behind > 1.5 && behind < 11 && side < 3) return true;
      }
      return false;
    }
    if (k === 'bobomb') {
      const fx = Math.sin(kart.yaw), fz = Math.cos(kart.yaw);
      for (const o of ctx.karts) {
        if (o === kart || o.eliminated) continue;
        const dx = o.pos.x - kart.pos.x, dz = o.pos.z - kart.pos.z;
        const ahead = dx * fx + dz * fz;
        const side = Math.abs(dx * fz - dz * fx);
        if (ahead > 2 && ahead < 14 && side < 3.2) return true;
      }
      return this.itemTimer < -8;
    }
    const fx = Math.sin(kart.yaw), fz = Math.cos(kart.yaw);
    let aheadCandidates = 0;
    let aligned = false;
    for (const o of ctx.karts) {
      if (o === kart || o.eliminated || o.finished) continue;
      let ds = o.s - kart.s;
      if (ds < -0.5) ds += 1;
      if (ds > 0.5) ds -= 1;
      const dist = ds * track.length;
      if (dist > 0 && dist < (k === 'redShell' ? 60 : 22)) {
        aheadCandidates++;
        const dx = o.pos.x - kart.pos.x, dz = o.pos.z - kart.pos.z;
        const ahead = dx * fx + dz * fz;
        const side = Math.abs(dx * fz - dz * fx);
        if (ahead > 1 && side < 2.4) aligned = true;
      }
    }
    if (k === 'redShell') return aheadCandidates > 0 || this.itemTimer < -6;
    if (k === 'greenShell') return aligned || this.itemTimer < -6;
    return false;
  }
}

/** Cache dei pericoli statici (granchi/thwomp) per la guida IA; impostata da Race. */
export const OBSTACLE_CACHE = new WeakMap<Track, { s: number; lat: number; radius: number }[]>();
