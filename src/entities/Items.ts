import * as THREE from 'three';
import type { GameMode, ItemKind, ItemSet, ItemStack } from '../core/types';
import { ITEM_INFO, rollItem } from '../data/items';
import { itemBoxTexture } from '../core/textures';
import type { SoundSynthesizer } from '../audio/SoundSynthesizer';
import type { Particles } from './Particles';
import type { Kart } from './Kart';
import type { Track } from '../tracks/Track';
import { startBoost } from '../physics/KartPhysics';

export interface ItemRaceCtx {
  track: Track;
  mode: GameMode;
  itemSet: ItemSet;
  time: number;
  karts: Kart[];
  particles: Particles;
  audio: SoundSynthesizer;
  onKartEvent(kart: Kart, type: string, data?: number): void;
}

interface BoxEntry {
  x: number; y: number; z: number;
  active: boolean;
  respawn: number;
  mesh: THREE.Mesh;
}

type ProjKind = 'banana' | 'greenShell' | 'redShell' | 'blueShell' | 'bobomb';

interface Proj {
  kind: ProjKind;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  s: number;
  lat: number;
  hint: number;
  ownerId: number;
  targetId: number;
  life: number;
  age: number;
  bounces: number;
  grounded: boolean;
  mesh: THREE.Object3D;
}

interface Wave {
  x: number; y: number; z: number;
  age: number;
  maxAge: number;
  maxR: number;
  mesh: THREE.Mesh;
}

interface Blast {
  mesh: THREE.Object3D;
  age: number;
  maxAge: number;
  kind: 'normal' | 'blue' | 'bomb';
}

export interface HazardInfo {
  x: number; z: number; s: number; lat: number; kind: ProjKind;
}

export class ItemManager {
  ctx: ItemRaceCtx;
  group = new THREE.Group();
  boxes: BoxEntry[] = [];
  projs: Proj[] = [];
  waves: Wave[] = [];
  blasts: Blast[] = [];
  /** 0 = nessun pericolo, 1 = guscio rosso in arrivo, 2 = guscio blu in arrivo */
  incoming: number[] = [];
  used: Record<string, number> = {};
  hits = 0;
  private boxGeo: THREE.BoxGeometry;
  private boxMat: THREE.MeshStandardMaterial;
  private bananaMat: THREE.MeshStandardMaterial;
  private shellGreenMat: THREE.MeshStandardMaterial;
  private shellRedMat: THREE.MeshStandardMaterial;
  private shellBlueMat: THREE.MeshStandardMaterial;
  private whiteMat: THREE.MeshStandardMaterial;
  private blackMat: THREE.MeshStandardMaterial;

  constructor(ctx: ItemRaceCtx) {
    this.ctx = ctx;
    this.boxGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
    const tex = itemBoxTexture();
    this.boxMat = new THREE.MeshStandardMaterial({
      map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.1,
      transparent: true, opacity: 0.94,
    });
    this.bananaMat = new THREE.MeshStandardMaterial({ color: 0xffd93b, roughness: 0.5, emissive: 0x6a5200, emissiveIntensity: 0.3 });
    this.shellGreenMat = new THREE.MeshStandardMaterial({ color: 0x2fae4f, roughness: 0.35, emissive: 0x0c3a16, emissiveIntensity: 0.4 });
    this.shellRedMat = new THREE.MeshStandardMaterial({ color: 0xe52521, roughness: 0.35, emissive: 0x4a0600, emissiveIntensity: 0.4 });
    this.shellBlueMat = new THREE.MeshStandardMaterial({ color: 0x2a5bd7, roughness: 0.3, emissive: 0x0a1f6a, emissiveIntensity: 0.5 });
    this.whiteMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 });
    this.blackMat = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.5 });
    this.spawnBoxes();
  }

  private spawnBoxes(): void {
    const track = this.ctx.track;
    const positions: { x: number; y: number; z: number }[] = [];
    const isArena = track.def.theme === 'arena';
    if (isArena) {
      const rows = [0.06, 0.19, 0.31, 0.44, 0.56, 0.69, 0.81, 0.94];
      for (const s of rows) {
        for (const lf of [-0.42, 0, 0.42]) {
          const p = track.posAt(s, lf * track.getHalfW(s));
          positions.push({ x: p.x, y: p.y + 1.5, z: p.z });
        }
      }
    } else {
      for (const s of track.def.itemRows) {
        const hw = track.getHalfW(s);
        for (const lf of [-0.62, -0.21, 0.21, 0.62]) {
          if (track.isGap(s)) continue;
          const p = track.posAt(s, lf * hw);
          positions.push({ x: p.x, y: p.y + 1.5, z: p.z });
        }
      }
    }
    for (const pos of positions) {
      const mesh = new THREE.Mesh(this.boxGeo, this.boxMat);
      mesh.position.set(pos.x, pos.y, pos.z);
      this.group.add(mesh);
      this.boxes.push({ ...pos, active: true, respawn: 0, mesh });
    }
  }

  private consume(kart: Kart, keep = false): void {
    if (!kart.item) return;
    if (keep) return;
    if (kart.item.count > 1) {
      kart.item.count--;
    } else {
      kart.item = null;
    }
    if (!kart.item) {
      kart.trailing = false;
      this.ctx.onKartEvent(kart, 'itemUsed');
    }
  }

  private rollFor(kart: Kart): ItemStack | null {
    let leaderProg = -Infinity;
    let maxProg = -Infinity;
    for (const k of this.ctx.karts) {
      if (k.finished) continue;
      if (k.progress > leaderProg) leaderProg = k.progress;
      if (k.progress > maxProg) maxProg = k.progress;
    }
    if (!isFinite(leaderProg)) leaderProg = maxProg;
    const gap = Math.max(0, (leaderProg - kart.progress) / 0.28);
    return rollItem(kart.rank, this.ctx.karts.length, gap, this.ctx.itemSet);
  }

  private pickup(kart: Kart): void {
    if (kart.item || kart.roulette > 0 || kart.finished || kart.bullet > 0) return;
    const rolled = this.rollFor(kart);
    if (!rolled) return;
    kart.item = rolled;
    kart.roulette = 1.15;
    kart.trailing = false;
    kart.itemHeldTime = 0;
    this.ctx.onKartEvent(kart, 'pickup');
  }

  // ------------------------------------------------------------------
  // USO OGGETTI
  // ------------------------------------------------------------------
  useItem(kart: Kart): void {
    const item = kart.item;
    if (!item || kart.roulette > 0 || kart.finished || kart.eliminated) return;
    if (kart.bulletActive) return;
    const kind = item.kind;
    if (kind === 'goldenMushroom' && kart.golden > 0 && kart.goldenCd > 0) return;
    const track = this.ctx.track;
    const fwd = new THREE.Vector3(Math.sin(kart.yaw), 0, Math.cos(kart.yaw));
    kart.trailing = false;
    this.used[kind] = (this.used[kind] || 0) + 1;
    switch (kind) {
      case 'coin': {
        kart.coins = Math.min(10, kart.coins + 2);
        kart.collectedCoins += 2;
        this.ctx.audio.sfx('coin');
        this.ctx.onKartEvent(kart, 'useCoin');
        this.consume(kart);
        break;
      }
      case 'mushroom':
      case 'goldenMushroom': {
        if (kind === 'goldenMushroom') {
          if (kart.golden <= 0) {
            kart.golden = 7;
            this.ctx.onKartEvent(kart, 'goldenStart');
          }
          kart.goldenCd = 0.3;
          startBoost(kart, 0.6, 1.34, 'golden');
        } else {
          startBoost(kart, 1.25, 1.46, 'mushroom');
          this.consume(kart);
        }
        this.ctx.audio.sfx('boost');
        this.ctx.particles.emit(kart.pos.x, kart.pos.y + 0.7, kart.pos.z, {
          count: 10, color: 0xffd93b, size: 0.4, life: 0.35, speed: 5, dir: fwd.clone().multiplyScalar(-1),
        });
        break;
      }
      case 'banana': {
        const p = kart.pos.clone().addScaledVector(fwd, -2.6);
        this.spawnBanana(p.x, p.y, p.z, kart.id);
        this.consume(kart);
        break;
      }
      case 'greenShell': {
        // guardando indietro (specchietto) il guscio viene lanciato all'indietro
        const ang = kart.lookBack ? kart.yaw + Math.PI : kart.yaw;
        const p = kart.pos.clone().addScaledVector(fwd, kart.lookBack ? -2.4 : 2.4);
        const spd = Math.max(30, kart.speed + 46);
        this.spawnProj('greenShell', p.x, p.y + 0.8, p.z, Math.sin(ang) * spd, 0, Math.cos(ang) * spd, kart, ang);
        this.ctx.audio.sfx('pickup');
        this.consume(kart);
        break;
      }
      case 'redShell': {
        const p = kart.pos.clone().addScaledVector(fwd, kart.lookBack ? -2.2 : 2.2);
        let target: Kart | null = null;
        let bestScore = Infinity;
        const myProg = (kart.started ? kart.lap : -1) + kart.s;
        for (const k of this.ctx.karts) {
          if (k === kart || k.finished || k.eliminated) continue;
          let d = ((k.started ? k.lap : -1) + k.s) - myProg;
          if (d <= 0.0005) d += 1;
          if (d < 0.45 && d < bestScore) { bestScore = d; target = k; }
        }
        const loc = track.locate(p.x, p.z, kart.sampleIndex, 10);
        const ang = kart.lookBack ? kart.yaw + Math.PI : kart.yaw;
        const proj = this.spawnProj('redShell', p.x, p.y + 0.8, p.z, Math.sin(ang) * 30, 0, Math.cos(ang) * 30, kart, ang);
        proj.s = loc.s;
        proj.lat = loc.lat;
        proj.hint = loc.i;
        proj.targetId = target && !kart.lookBack ? target.id : -1;
        if (kart.lookBack) proj.bounces = 0;
        proj.life = 9;
        this.ctx.audio.sfx('pickup');
        this.consume(kart);
        break;
      }
      case 'blueShell': {
        let leader: Kart | null = null;
        let best = -Infinity;
        for (const k of this.ctx.karts) {
          if (k === kart || k.finished || k.eliminated) continue;
          const prog = k.started ? k.lap + k.s : k.s - 1;
          if (prog > best) { best = prog; leader = k; }
        }
        const s = kart.s;
        const p = track.posAt(s, 0);
        const proj = this.spawnProj('blueShell', p.x, p.y + 1.0, p.z, 0, 0, 0, kart, kart.yaw);
        proj.s = s;
        proj.lat = 0;
        proj.hint = track.frameAt(s).i;
        proj.targetId = leader ? leader.id : -1;
        proj.life = 12;
        this.ctx.audio.sfx('bullet');
        this.consume(kart);
        break;
      }
      case 'star': {
        kart.star = 8;
        kart.spin = 0;
        this.ctx.audio.sfx('star');
        this.ctx.onKartEvent(kart, 'starStart');
        this.consume(kart);
        break;
      }
      case 'lightning': {
        for (const k of this.ctx.karts) {
          if (k === kart || k.finished || k.eliminated) continue;
          if (k.rank < kart.rank) {
            k.shrink = 6;
            k.item = null;
            k.roulette = 0;
            k.trailing = false;
            k.star = 0;
            k.golden = 0;
            k.speed *= 0.55;
            if (k.boost > 0) { k.boost = 0; k.boostPower = 1; }
            k.spin = Math.max(k.spin, 0.35);
            this.ctx.particles.emit(k.pos.x, k.pos.y + 1.2, k.pos.z, { count: 12, color: 0xfff27a, size: 0.4, life: 0.4, speed: 5 });
            this.ctx.onKartEvent(k, 'lightningHit');
          }
        }
        this.ctx.audio.sfx('lightning');
        this.ctx.onKartEvent(kart, 'lightning');
        this.consume(kart);
        break;
      }
      case 'bullet': {
        kart.bullet = 8;
        kart.bulletActive = true;
        kart.bulletS = kart.s;
        kart.drifting.active = false;
        kart.gliding = false;
        kart.vy = 0;
        kart.spin = 0;
        kart.boost = 0;
        kart.visual.root.visible = false;
        this.ctx.audio.sfx('bullet');
        this.ctx.onKartEvent(kart, 'bulletStart');
        this.consume(kart);
        break;
      }
      case 'horn': {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1, 0.16, 8, 32),
          new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.85 }),
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(kart.pos.x, kart.pos.y + 0.8, kart.pos.z);
        this.group.add(ring);
        this.waves.push({ x: kart.pos.x, y: kart.pos.y + 0.8, z: kart.pos.z, age: 0, maxAge: 0.55, maxR: 17, mesh: ring });
        this.ctx.audio.sfx('horn');
        this.ctx.particles.emit(kart.pos.x, kart.pos.y + 1, kart.pos.z, { count: 18, color: 0xffe066, size: 0.45, life: 0.45, speed: 9, drag: 2.5 });
        this.consume(kart);
        break;
      }
      case 'bobomb': {
        const ang = kart.lookBack ? kart.yaw + Math.PI : kart.yaw;
        const p = kart.pos.clone().addScaledVector(fwd, kart.lookBack ? -2.8 : 2.8);
        const spd = Math.max(12, kart.speed * 0.55 + 15);
        const proj = this.spawnProj('bobomb', p.x, p.y + 1.2, p.z, Math.sin(ang) * spd, 7.5, Math.cos(ang) * spd, kart, ang);
        proj.life = 3;
        proj.grounded = false;
        this.ctx.audio.sfx('boost');
        this.consume(kart);
        break;
      }
      case 'blooper': {
        for (const k of this.ctx.karts) {
          if (k === kart || k.finished || k.eliminated) continue;
          if (k.rank < kart.rank) {
            k.ink = 5;
            this.ctx.onKartEvent(k, 'inkHit');
          }
        }
        this.ctx.audio.sfx('blooper');
        this.consume(kart);
        break;
      }
    }
    void ITEM_INFO;
  }

  // ------------------------------------------------------------------
  // SPAWN HELPERS
  // ------------------------------------------------------------------
  private makeItemMesh(kind: ProjKind): THREE.Object3D {
    const g = new THREE.Group();
    if (kind === 'banana') {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 6, 10, Math.PI * 1.15), this.bananaMat);
      arc.rotation.z = Math.PI * 0.9;
      arc.rotation.y = Math.PI / 2;
      arc.position.y = 0.25;
      g.add(arc);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), this.blackMat);
      tip.position.set(0, 0.55, 0.1);
      g.add(tip);
    } else if (kind === 'bobomb') {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 12), this.blackMat);
      g.add(body);
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.whiteMat);
        eye.position.set(s * 0.2, 0.2, 0.5);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), this.blackMat);
        pupil.position.set(s * 0.21, 0.2, 0.62);
        g.add(eye, pupil);
      }
      const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 5), this.whiteMat);
      fuse.position.set(0, 0.72, 0);
      g.add(fuse);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), new THREE.MeshBasicMaterial({ color: 0xffb03a }));
      spark.position.set(0, 0.95, 0);
      spark.name = 'spark';
      g.add(spark);
    } else if (kind === 'blueShell') {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), this.shellBlueMat);
      g.add(shell);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.1, 6, 16), this.whiteMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.15;
      g.add(rim);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 6), this.whiteMat);
        sp.position.set(Math.cos(a) * 0.42, 0.78, Math.sin(a) * 0.42);
        g.add(sp);
      }
      // ali laterali
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.5), this.whiteMat);
        w.position.set(s * 0.95, 0.15, 0);
        w.rotation.z = s * 0.35;
        g.add(w);
      }
    } else if (kind === 'greenShell' || kind === 'redShell') {
      const mat = kind === 'greenShell' ? this.shellGreenMat : this.shellRedMat;
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mat);
      g.add(shell);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 6, 14), this.whiteMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.1;
      g.add(rim);
      if (kind === 'redShell') {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          const spot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), this.whiteMat);
          spot.position.set(Math.cos(a) * 0.32, 0.42, Math.sin(a) * 0.32);
          spot.scale.y = 0.5;
          g.add(spot);
        }
      }
    }
    return g;
  }

  private spawnBanana(x: number, y: number, z: number, ownerId: number): void {
    const mesh = this.makeItemMesh('banana');
    mesh.position.set(x, y + 0.15, z);
    this.group.add(mesh);
    const loc = this.ctx.track.locate(x, z, -1, -1);
    this.projs.push({
      kind: 'banana', x, y: y + 0.15, z, vx: 0, vy: 0, vz: 0, yaw: 0, s: loc.s, lat: loc.lat,
      hint: loc.i, ownerId, targetId: -1, life: 45, age: 0, bounces: 0, grounded: true, mesh,
    });
  }

  private spawnProj(
    kind: ProjKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, owner: Kart, yaw: number,
  ): Proj {
    const mesh = this.makeItemMesh(kind);
    mesh.position.set(x, y - 0.8, z);
    this.group.add(mesh);
    const p: Proj = {
      kind, x, y, z, vx, vy, vz, yaw, s: owner.s, lat: owner.lat, hint: owner.sampleIndex,
      ownerId: owner.id, targetId: -1, life: 5, age: 0, bounces: 0, grounded: true, mesh,
    };
    this.projs.push(p);
    return p;
  }

  // ------------------------------------------------------------------
  // DANNI
  // ------------------------------------------------------------------
  damageKart(target: Kart, sourceKind: string, sourcePos?: { x: number; z: number }): boolean {
    if (target.finished || target.eliminated) return false;
    if (target.bulletActive || target.star > 0 || target.invuln > 0) return false;
    const ctx = this.ctx;
    if (ctx.mode === 'battle') {
      target.balloons = Math.max(0, target.balloons - 1);
      target.spin = 0.9;
      target.spinDir = Math.random() < 0.5 ? -1 : 1;
      target.invuln = 1.5;
      target.speed *= 0.4;
      target.drifting.active = false;
      target.boost = 0;
      ctx.audio.sfx('balloon');
      ctx.particles.emit(target.pos.x, target.pos.y + 1.5, target.pos.z, {
        count: 16, color: target.visual.bodyColor.getHex(), size: 0.5, life: 0.5, speed: 6, gravity: 6,
      });
      if (target.balloons <= 0) {
        target.eliminated = true;
        target.visual.root.visible = false;
        target.shadow.visible = false;
        ctx.onKartEvent(target, 'eliminated');
      } else {
        ctx.onKartEvent(target, 'balloonPop');
      }
      return true;
    }
    this.hits++;
    target.spin = 1.2;
    target.spinDir = Math.random() < 0.5 ? -1 : 1;
    target.speed *= 0.28;
    target.vy = Math.min(target.vy, 2.5);
    target.drifting.active = false;
    target.drifting.charge = 0;
    target.boost = 0;
    target.boostPower = 1;
    target.trailing = false;
    target.invuln = 0.5;
    const lost = Math.min(3, target.coins);
    target.coins -= lost;
    ctx.particles.emit(target.pos.x, target.pos.y + 1.2, target.pos.z, {
      count: 18, color: 0xffa03a, size: 0.45, life: 0.5, speed: 6, gravity: 8, colorJitter: 0.15,
    });
    ctx.particles.emit(target.pos.x, target.pos.y + 1.2, target.pos.z, {
      count: 10, color: sourceKind === 'blueShell' ? 0x4f8fff : 0xff5a2a, size: 0.6, life: 0.6, speed: 4,
    });
    ctx.onKartEvent(target, 'hit', sourcePos ? sourcePos.x : 0);
    return true;
  }

  explodeAt(x: number, y: number, z: number, radius: number, kind: 'normal' | 'blue' | 'bomb', ownerId: number): void {
    const ctx = this.ctx;
    for (const k of ctx.karts) {
      if (k.bulletActive) continue;
      const dx = k.pos.x - x, dz = k.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d <= radius && (kind === 'blue' || k.id !== ownerId)) {
        if (k.trailing && k.item && (kind === 'normal' || kind === 'bomb')) {
          k.item = null;
          k.trailing = false;
          ctx.onKartEvent(k, 'blocked');
          continue;
        }
        this.damageKart(k, kind === 'blue' ? 'blueShell' : kind === 'bomb' ? 'bobomb' : 'explosion');
      }
    }
    // visual
    const color = kind === 'blue' ? 0x4f8fff : 0xff8a2a;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    sphere.position.set(x, y + 1, z);
    this.group.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.12, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.4, z);
    this.group.add(ring);
    this.blasts.push({ mesh: sphere, age: 0, maxAge: 0.5, kind });
    this.blasts.push({ mesh: ring, age: 0, maxAge: 0.5, kind });
    ctx.particles.emit(x, y + 1, z, { count: 30, color, size: 0.65, life: 0.7, speed: radius * 1.2, gravity: 2, colorJitter: 0.2 });
    ctx.particles.emit(x, y + 1, z, { count: 14, color: 0xffffff, size: 0.5, life: 0.5, speed: radius * 0.7 });
    void radius;
  }

  blockByTrailing(target: Kart): boolean {
    if (target.trailing && target.item) {
      target.item = null;
      target.trailing = false;
      target.itemHeldTime = 0;
      this.ctx.onKartEvent(target, 'blocked');
      this.ctx.particles.emit(target.pos.x, target.pos.y + 1.4, target.pos.z, { count: 10, color: 0xffffff, size: 0.4, life: 0.35, speed: 4 });
      return true;
    }
    return false;
  }

  private hitByProjectile(kart: Kart, proj: Proj): void {
    if (kart.finished || kart.eliminated) return;
    if (kart.invuln > 0 || kart.bulletActive) return;
    if (kart.star > 0) {
      // la stella respinge
      return;
    }
    if (this.blockByTrailing(kart)) return;
    this.damageKart(kart, proj.kind, { x: proj.x, z: proj.z });
  }

  /** Solo animazione dei cubi (usato dai client online, senza simulazione locale). */
  animateBoxes(time: number): void {
    for (const b of this.boxes) {
      if (!b.active) continue;
      b.mesh.rotation.y = time * 1.6 + b.x * 0.1;
      b.mesh.rotation.x = Math.sin(time * 2 + b.z) * 0.25;
      b.mesh.position.y = b.y + Math.sin(time * 3 + b.x + b.z) * 0.18;
    }
  }

  // ------------------------------------------------------------------
  // UPDATE
  // ------------------------------------------------------------------
  update(dt: number, time: number): void {
    const ctx = this.ctx;
    const track = ctx.track;
    this.incoming.fill(0, 0, ctx.karts.length);

    // ---- Boxes ----
    for (const b of this.boxes) {
      if (!b.active) {
        if (b.respawn > 0 && time >= b.respawn) {
          b.active = true;
          b.mesh.visible = true;
          ctx.particles.emit(b.x, b.y, b.z, { count: 8, color: 0xffffff, size: 0.35, life: 0.35, speed: 3 });
        }
        continue;
      }
      b.mesh.rotation.y = time * 1.6 + b.x * 0.1;
      b.mesh.rotation.x = Math.sin(time * 2 + b.z) * 0.25;
      b.mesh.position.y = b.y + Math.sin(time * 3 + b.x + b.z) * 0.18;
      for (const k of ctx.karts) {
        if (k.finished || k.eliminated || k.bulletActive) continue;
        if (k.item || k.roulette > 0) continue;
        const dx = k.pos.x - b.x, dz = k.pos.z - b.z;
        const dy = (k.pos.y + 0.9) - b.y;
        if (dx * dx + dz * dz < 3.2 && Math.abs(dy) < 2.4) {
          b.active = false;
          b.mesh.visible = false;
          b.respawn = time + 3.0;
          ctx.particles.emit(b.x, b.y, b.z, { count: 10, color: 0xff7fe0, size: 0.4, life: 0.4, speed: 5, colorJitter: 0.3 });
          this.pickup(k);
          break;
        }
      }
    }

    // ---- Waves (Super Clacson) ----
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const r = (w.age / w.maxAge) * w.maxR;
      w.mesh.scale.setScalar(Math.max(0.1, r));
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - w.age / w.maxAge));
      // distrugge proiettili
      for (let j = this.projs.length - 1; j >= 0; j--) {
        const p = this.projs[j];
        if (p.kind === 'banana') continue;
        const d = Math.hypot(p.x - w.x, p.z - w.z);
        if (d <= r && p.age > 0.05) {
          this.destroyProj(j, 0xffffff);
        }
      }
      if (w.age >= w.maxAge) {
        this.group.remove(w.mesh);
        this.waves.splice(i, 1);
      }
    }

    // ---- Projectiles ----
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.age += dt;
      let dead = false;

      if (p.kind === 'banana') {
        p.life -= dt;
        p.mesh.position.set(p.x, p.y + Math.sin(time * 4 + p.x) * 0.06, p.z);
        p.mesh.rotation.y = time * 0.6 + p.x;
        if (p.life <= 0) dead = true;
        for (const k of ctx.karts) {
          if (k.finished || k.eliminated || k.bulletActive) continue;
          if (k.id === p.ownerId && p.age < 0.5) continue;
          const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
          if (dx * dx + dz * dz < 2.6 && Math.abs(k.pos.y - p.y) < 2) {
            if (k.trailing && k.item) {
              this.blockByTrailing(k);
            } else {
              this.hitByProjectile(k, p);
            }
            dead = true;
            ctx.audio.sfx('pop');
            break;
          }
        }
      } else if (p.kind === 'greenShell') {
        p.life -= dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const loc = track.locate(p.x, p.z, p.hint, 28);
        p.hint = loc.i;
        p.s = loc.s;
        p.lat = loc.lat;
        const hw = track.halfW[loc.i];
        let off = false;
        if (track.def.wallMode === 'none') {
          if (Math.abs(p.lat) > hw + 0.8 || track.isGap(p.s)) off = true;
        } else if (track.def.wallMode === 'open') {
          if (Math.abs(p.lat) > hw + 3.5) off = true;
        }
        if (off) {
          dead = true;
          ctx.particles.emit(p.x, p.y, p.z, { count: 6, color: 0x9fe8ff, size: 0.35, life: 0.4, speed: 3 });
        } else {
          // rimbalzo sui muri
          const limit = track.def.wallMode === 'walls' ? hw - 0.55 : hw + (track.def.wallMode === 'open' ? 3.5 : 0);
          if ((track.def.wallMode === 'walls' || track.def.wallMode === 'open') && Math.abs(p.lat) > limit) {
            const sideV = track.side[loc.i];
            const sign = Math.sign(p.lat);
            const nx = sideV.x * sign, nz = sideV.z * sign;
            const vn = p.vx * nx + p.vz * nz;
            p.vx -= 2 * vn * nx;
            p.vz -= 2 * vn * nz;
            const excess = Math.abs(p.lat) - limit;
            p.x -= nx * excess * 1.05;
            p.z -= nz * excess * 1.05;
            p.bounces++;
            ctx.particles.emit(p.x, p.y, p.z, { count: 4, color: 0xffffff, size: 0.3, life: 0.25, speed: 3 });
            if (p.bounces > 5) dead = true;
          }
        }
        p.yaw = Math.atan2(p.vx, p.vz);
        p.y = loc.groundY + 0.75;
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y = p.yaw;
        if (p.life <= 0) dead = true;
        if (!dead) {
          for (const k of ctx.karts) {
            if (k.finished || k.eliminated || k.bulletActive) continue;
            if (k.id === p.ownerId && p.age < 0.4) continue;
            const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
            if (dx * dx + dz * dz < 2.6 && Math.abs(k.pos.y - p.y) < 2.2) {
              if (k.id === p.ownerId && k.trailing) { /* non colpisce se stesso */ }
              this.hitByProjectile(k, p);
              dead = true;
              ctx.audio.sfx('pop');
              ctx.particles.emit(p.x, p.y, p.z, { count: 8, color: 0x9fff9f, size: 0.35, life: 0.35, speed: 4 });
              break;
            }
          }
        }
      } else if (p.kind === 'redShell') {
        p.life -= dt;
        let target: Kart | null = null;
        for (const k of ctx.karts) if (k.id === p.targetId) target = k;
        const speed = 50;
        const prevS = p.s;
        p.s = track.wrapS(p.s + (speed * dt) / track.length);
        if (p.age < 0.25) p.lat *= 0.9;
        if (target && !target.finished && !target.eliminated) {
          const dLat = target.lat - p.lat;
          p.lat += Math.max(-1, Math.min(1, dLat * dt * 5)) * Math.min(4, Math.abs(dLat) + 1.2) * Math.sign(dLat || 1);
          // se il target è molto indietro in s (giro successivo), prosegui
        }
        const fr = track.frameAt(p.s);
        const pos = fr.pos.clone().addScaledVector(fr.side, p.lat);
        p.x = pos.x; p.z = pos.z; p.y = pos.y + 0.8;
        p.lat = Math.max(-fr.halfW + 0.5, Math.min(fr.halfW - 0.5, p.lat));
        p.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y = p.yaw;
        p.mesh.rotation.z = time * 8;
        if (Math.random() < 0.4) ctx.particles.emit(p.x, p.y, p.z, { count: 1, color: 0xff6a5a, size: 0.25, life: 0.25, speed: 1 });
        if (p.life <= 0) dead = true;
        if (!dead) {
          for (const k of ctx.karts) {
            if (k.finished || k.eliminated || k.bulletActive) continue;
            if (k.id === p.ownerId && p.age < 0.45) continue;
            const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
            if (dx * dx + dz * dz < 3.0 && Math.abs(k.pos.y - p.y) < 2.4) {
              this.hitByProjectile(k, p);
              dead = true;
              ctx.audio.sfx('pop');
              ctx.particles.emit(p.x, p.y, p.z, { count: 10, color: 0xff8a6a, size: 0.4, life: 0.35, speed: 4 });
              break;
            }
          }
        }
        // se il target è stato superato di molto, continua lungo la pista
        if (target && target.id !== p.ownerId) {
          const tgtS = target.s;
          const crossed = Math.abs(tgtS - prevS) < 0.5 && Math.abs(tgtS - p.s) < 0.5;
          if (crossed && Math.abs(target.lat - p.lat) < 1.8 && target.id !== p.ownerId) {
            void 0;
          }
        }
      } else if (p.kind === 'blueShell') {
        p.life -= dt;
        const speed = 64;
        p.s = track.wrapS(p.s + (speed * dt) / track.length);
        const fr = track.frameAt(p.s);
        const pos = fr.pos.clone();
        p.x = pos.x; p.z = pos.z; p.y = pos.y + 1.1;
        p.lat = 0;
        p.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.y = p.yaw + Math.PI / 2;
        p.mesh.rotation.z = time * 4;
        if (Math.random() < 0.7) ctx.particles.emit(p.x, p.y, p.z, { count: 2, color: 0x4f8fff, size: 0.4, life: 0.3, speed: 1.5 });
        let target: Kart | null = null;
        for (const k of ctx.karts) if (k.id === p.targetId) target = k;
        if (target) {
          this.incoming[target.id] = 2;
          let d = target.s - p.s;
          if (d < -0.5) d += 1;
          if (d > 0.5) d -= 1;
          if (d <= 0.004 || d < 0 && d > -0.2) {
            this.explodeAt(target.pos.x, target.pos.y, target.pos.z, 9.5, 'blue', p.ownerId);
            ctx.audio.sfx('explosion');
            dead = true;
          }
        }
        if (p.life <= 0) {
          if (!dead) this.explodeAt(p.x, p.y, p.z, 7, 'blue', p.ownerId);
          dead = true;
        }
      } else if (p.kind === 'bobomb') {
        p.life -= dt;
        p.vy -= 26 * dt;
        if (!p.grounded) {
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.y += p.vy * dt;
          const loc = track.locate(p.x, p.z, p.hint, 30);
          p.hint = loc.i;
          p.s = loc.s; p.lat = loc.lat;
          const gy = loc.groundY;
          if (p.y <= gy + 0.6) {
            p.y = gy + 0.6;
            if (Math.abs(p.vy) > 5) {
              p.vy *= -0.35;
              p.vx *= 0.6; p.vz *= 0.6;
            } else {
              p.grounded = true;
              p.vx = 0; p.vz = 0; p.vy = 0;
            }
          }
          // rimbalzo muri
          const hw = track.halfW[loc.i];
          if (track.def.wallMode === 'walls' && Math.abs(p.lat) > hw - 1.1) {
            const sgn = Math.sign(p.lat);
            const sv = track.side[loc.i];
            const nx = sv.x * sgn, nz = sv.z * sgn;
            const vn = p.vx * nx + p.vz * nz;
            if (vn > 0) { p.vx -= 2 * vn * nx; p.vz -= 2 * vn * nz; }
            const ex = Math.abs(p.lat) - (hw - 1.1);
            p.x -= nx * ex; p.z -= nz * ex;
          }
        }
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.x += dt * 6;
        const spark = p.mesh.getObjectByName('spark');
        if (spark) spark.scale.setScalar(0.8 + Math.sin(time * 30) * 0.35);
        if (p.life <= 0) {
          this.explodeAt(p.x, p.y, p.z, 6.8, 'bomb', p.ownerId);
          ctx.audio.sfx('explosion');
          dead = true;
        } else if (p.grounded) {
          for (const k of ctx.karts) {
            if (k.finished || k.eliminated || k.bulletActive) continue;
            if (k.id === p.ownerId && p.age < 0.5) continue;
            const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
            if (dx * dx + dz * dz < 3.2 && Math.abs(k.pos.y - p.y) < 2) {
              this.explodeAt(p.x, p.y, p.z, 6.8, 'bomb', p.ownerId);
              ctx.audio.sfx('explosion');
              dead = true;
              break;
            }
          }
        }
      }

      if (dead) this.destroyProj(i, 0);
    }

    // incoming red shells
    for (const p of this.projs) {
      if (p.kind === 'redShell' && p.targetId >= 0 && p.life > 0.15) {
        this.incoming[p.targetId] = Math.max(this.incoming[p.targetId] || 0, 1);
      }
    }

    // ---- Blasts (visuali) ----
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.age += dt;
      const t = b.age / b.maxAge;
      const sphere = b.mesh as THREE.Mesh;
      if ((sphere.geometry as THREE.TorusGeometry).type === 'TorusGeometry') {
        (sphere.geometry as THREE.TorusGeometry);
      }
      const isRing = sphere.geometry.type === 'TorusGeometry';
      if (isRing) {
        const r = 1 + t * 9;
        sphere.scale.set(r, r, r);
      } else {
        const s = 0.4 + t * 5.5;
        sphere.scale.set(s, s, s);
      }
      const mat = sphere.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.85 * (1 - t));
      if (b.age >= b.maxAge) {
        this.group.remove(b.mesh);
        this.blasts.splice(i, 1);
      }
    }
  }

  private destroyProj(index: number, color: number): void {
    const p = this.projs[index];
    if (!p) return;
    this.group.remove(p.mesh);
    if (color) {
      this.ctx.particles.emit(p.x, p.y, p.z, { count: 6, color, size: 0.35, life: 0.3, speed: 3 });
    }
    this.projs.splice(index, 1);
  }

  getHazards(): HazardInfo[] {
    const out: HazardInfo[] = [];
    for (const p of this.projs) {
      if (p.kind === 'banana' || p.kind === 'greenShell' || p.kind === 'bobomb') {
        out.push({ x: p.x, z: p.z, s: p.s, lat: p.lat, kind: p.kind });
      }
    }
    return out;
  }

  onGoldenEnd(kart: Kart): void {
    if (kart.item && kart.item.kind === 'goldenMushroom' && kart.golden <= 0) {
      kart.item = null;
      this.ctx.onKartEvent(kart, 'itemUsed');
    }
  }

  onStarEnd(kart: Kart): void {
    if (kart.bullet > 0) return;
  }

  dispose(): void {
    this.boxGeo.dispose();
    this.boxMat.dispose();
    this.bananaMat.dispose();
    this.shellGreenMat.dispose();
    this.shellRedMat.dispose();
    this.shellBlueMat.dispose();
    this.whiteMat.dispose();
    this.blackMat.dispose();
  }
}
