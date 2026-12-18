import * as THREE from 'three';
import type { CcClass, CharacterDef, ItemStack, PlayerDevice, VehicleParts } from '../core/types';
import { combineStats } from '../data/parts';
import { getBody, getGlider, getWheels } from '../data/parts';
import type { BodyDef, GliderDef, WheelDef } from '../data/parts';
import { buildBulletMesh, buildKartVisual, type KartVisual } from './KartModel';
import type { Track } from '../tracks/Track';

export type KartControl = 'player' | 'ai';

export interface DriftState {
  active: boolean;
  dir: number;
  charge: number;
  level: number;
  hop: number;
}

export class Kart {
  id: number;
  isPlayer: boolean;
  /** indice del giocatore umano locale (0..3), -1 per IA/remoti */
  localIndex = -1;
  human = false;
  /** monete raccolte in totale durante la gara (per la progressione) */
  collectedCoins = 0;
  /** true mentre il giocatore tiene premuto Guarda Indietro */
  lookBack = false;
  /** dispositivo di input (per i piloti umani) */
  device: PlayerDevice = 'keyboard';
  control: KartControl;
  char: CharacterDef;
  parts: VehicleParts;
  name: string;
  cc: CcClass;
  ccMul: number;
  mirror: boolean;

  // stats derivate
  stats = { speed: 0, accel: 0, handling: 0, weight: 0, miniTurbo: 0, offroad: 0 };
  topSpeed = 40;
  accel = 20;
  turnRate = 2.0;
  weight = 5;
  offroadFactor = 0.6;
  driftChargeMul = 1;
  driftTurnMul = 1;
  gripMul = 1;
  glideDescent = 1;
  glideSpeed = 1;
  bodyDef: BodyDef;
  wheelDef: WheelDef;
  gliderDef: GliderDef;

  // stato fisico
  pos = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  vy = 0;
  grounded = true;
  sampleIndex = 0;
  s = 0;
  prevS = 0;
  lat = 0;
  groundY = 0;
  groundLift = 0;
  onRoad = true;
  offroad = false;
  underwater = false;
  gliding = false;
  wallRiding = false;
  surfaceUp = new THREE.Vector3(0, 1, 0);
  surfaceRoll = 0;

  // gara
  lap = 0;
  started = false;
  halfway = false;
  finished = false;
  finishTime = 0;
  raceTime = 0;
  lapStart = 0;
  lapTimes: number[] = [];
  bestLap = Infinity;
  lastLap = 0;
  progress = 0;
  rank = 1;
  prevRank = 1;
  placeAtFinish = 0;
  wrongWay = false;
  respawnTimer = 0;
  respawns = 0;

  // oggetti / stato
  coins = 0;
  item: ItemStack | null = null;
  roulette = 0;
  trailTime = 0;
  itemHeldTime = 0;
  trailing = false;
  boost = 0;
  boostPower = 1;
  boostKind = '';
  spin = 0;
  spinDir = 1;
  invuln = 0;
  star = 0;
  shrink = 0;
  ink = 0;
  golden = 0;
  goldenCd = 0;
  bullet = 0;
  bulletS = 0;
  bulletLat = 0;
  stall = 0;
  rocketReady = false;
  chargeHold = 0;
  charging = false;
  chargePower = 0;
  airTrick = false;
  trickTime = 0;
  trickAngle = 0;
  slipstream = 0;
  slipActive = false;
  slipBoost = 0;
  drifting: DriftState = { active: false, dir: 0, charge: 0, level: 0, hop: 0 };
  driftBoostQueue = 0;
  lastDriftLevel = 0;
  shortcutLift: { toS: number; toLat: number } | null = null;
  offroadTime = 0;
  airTime = 0;
  jumpHoldRelease = false;
  lastSafeS = 0.95;
  lastSafeLat = 0;

  // battaglia
  balloons = 3;
  eliminated = false;
  battleRespawn = 0;

  // input visual
  steerVis = 0;
  throttleVis = 0;
  lean = 0;

  // cache materiali stella + vettori temporanei (evita traverse e allocazioni ogni frame)
  private starVisual = false;
  private starMats: THREE.MeshStandardMaterial[] = [];
  private tmpColor = new THREE.Color();
  private tmpFwd = new THREE.Vector3();
  private tmpZ = new THREE.Vector3();
  private tmpX = new THREE.Vector3();
  private tmpMat = new THREE.Matrix4();

  // rpm per audio/HUD
  rpm = 0;
  kmh = 0;

  // visual
  visual: KartVisual;
  shadow: THREE.Mesh;
  bulletMesh: THREE.Group;
  bulletActive = false;

  constructor(
    id: number,
    isPlayer: boolean,
    control: KartControl,
    char: CharacterDef,
    parts: VehicleParts,
    cc: CcClass,
    mirror: boolean,
  ) {
    this.id = id;
    this.isPlayer = isPlayer;
    this.human = isPlayer;
    this.control = control;
    this.char = char;
    this.parts = parts;
    this.name = char.name;
    this.cc = cc;
    this.mirror = mirror;
    this.ccMul = cc === 50 ? 0.72 : cc === 100 ? 0.86 : cc === 200 ? 1.16 : 1.0;

    this.bodyDef = getBody(parts.body);
    this.wheelDef = getWheels(parts.wheels);
    this.gliderDef = getGlider(parts.glider);

    this.stats = combineStats(char, parts);
    this.topSpeed = (32 + this.stats.speed * 2.0) * this.ccMul;
    this.accel = (9 + this.stats.accel * 2.0) * (cc === 50 ? 1.12 : cc === 200 ? 0.95 : 1.0);
    this.turnRate = 1.45 + this.stats.handling * 0.12;
    this.weight = this.stats.weight;
    this.offroadFactor = Math.max(0.42, Math.min(0.92, 0.42 + this.stats.offroad * 0.05 + this.bodyDef.offroadResist));
    this.driftChargeMul = Math.max(0.8, Math.min(1.15, 1 - (this.stats.miniTurbo - 5) * 0.02));
    this.driftTurnMul = this.bodyDef.driftTurnMul;
    this.gripMul = this.bodyDef.gripMul * (this.wheelDef.slick ? 0.92 : 1);
    this.glideDescent = this.gliderDef.descentMul;
    this.glideSpeed = this.gliderDef.glideSpeedMul;

    this.visual = buildKartVisual(char, parts);
    const shadowGeo = new THREE.CircleGeometry(1.7, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    this.shadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadow.renderOrder = 1;
    this.shadow.frustumCulled = false;
    this.bulletMesh = buildBulletMesh();
    this.bulletMesh.visible = false;
  }

  get root(): THREE.Group {
    return this.visual.root;
  }

  resetForRace(): void {
    this.yaw = 0;
    this.speed = 0;
    this.vy = 0;
    this.grounded = true;
    this.lap = 0;
    this.started = false;
    this.halfway = false;
    this.finished = false;
    this.finishTime = 0;
    this.raceTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.lastLap = 0;
    this.progress = 0;
    this.rank = 1;
    this.prevRank = 1;
    this.wrongWay = false;
    this.respawnTimer = 0;
    this.coins = 0;
    this.item = null;
    this.roulette = 0;
    this.trailing = false;
    this.trailTime = 0;
    this.itemHeldTime = 0;
    this.boost = 0;
    this.boostPower = 1;
    this.spin = 0;
    this.invuln = 0;
    this.star = 0;
    this.shrink = 0;
    this.ink = 0;
    this.golden = 0;
    this.bullet = 0;
    this.stall = 0;
    this.rocketReady = false;
    this.chargeHold = 0;
    this.charging = false;
    this.chargePower = 0;
    this.airTrick = false;
    this.trickTime = 0;
    this.trickAngle = 0;
    this.slipstream = 0;
    this.slipActive = false;
    this.drifting = { active: false, dir: 0, charge: 0, level: 0, hop: 0 };
    this.shortcutLift = null;
    this.balloons = 3;
    this.eliminated = false;
    this.respawns = 0;
    this.collectedCoins = 0;
    this.lookBack = false;
    this.gliding = false;
    this.bulletActive = false;
    this.bulletMesh.visible = false;
    this.visual.root.visible = true;
    this.visual.balloonGroup.visible = false;
  }

  resetToTrack(track: Track, s: number, lat = 0, keepSpeed = false): void {
    const fr = track.frameAt(s);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    this.pos.set(p.x, p.y, p.z);
    this.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
    if (!keepSpeed) this.speed = 0;
    this.vy = 0;
    this.grounded = true;
    this.gliding = false;
    this.drifting.active = false;
    this.drifting.charge = 0;
    this.s = track.wrapS(s);
    this.prevS = this.s;
    this.sampleIndex = fr.i;
    this.lat = lat;
    this.groundY = p.y;
    this.surfaceUp.set(0, 1, 0);
    this.surfaceRoll = 0;
    this.spin = 0;
    this.stall = 0;
    this.charging = false;
    this.chargeHold = 0;
    this.bullet = 0;
    this.bulletActive = false;
    this.bulletMesh.visible = false;
    this.visual.root.visible = true;
  }

  /** Aggiorna la parte visiva in base allo stato fisico. */
  syncVisual(dt: number, time: number, track: Track): void {
    const v = this.visual;
    const root = v.root;

    // Posizione
    root.position.copy(this.pos);

    // Orientamento con normale della superficie
    const n = this.surfaceUp;
    const fwd = this.tmpFwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const zAxis = this.tmpZ.copy(fwd).addScaledVector(n, -fwd.dot(n));
    if (zAxis.lengthSq() < 1e-4) zAxis.copy(fwd);
    zAxis.normalize();
    const xAxis = this.tmpX.crossVectors(n, zAxis).normalize();
    this.tmpMat.makeBasis(xAxis, n, zAxis);
    root.quaternion.setFromRotationMatrix(this.tmpMat);

    root.visible = !this.bulletActive;
    this.bulletMesh.visible = this.bulletActive;
    if (this.bulletActive) {
      this.bulletMesh.position.copy(this.pos);
      this.bulletMesh.position.y += 1.2;
      this.bulletMesh.rotation.y = this.yaw;
      this.bulletMesh.rotation.z = Math.sin(time * 10) * 0.15;
    }

    // scala (fulmine / stella)
    const sc = this.shrink > 0 ? 0.55 : 1;
    root.scale.setScalar(sc);

    // inclinazione
    const targetLean = -this.steerVis * 0.07 - (this.drifting.active ? this.drifting.dir * 0.14 : 0);
    this.lean += (targetLean - this.lean) * Math.min(1, dt * 10);
    v.tilt.rotation.z = this.bodyDef.lean ? this.lean * 3.2 : this.lean;

    // acrobazia
    if (this.trickTime > 0) {
      this.trickAngle = (1 - this.trickTime / 0.55) * Math.PI * 2;
    } else {
      this.trickAngle = 0;
    }
    let pitch = 0;
    if (this.gliding) {
      pitch = -0.15 + Math.max(-0.35, Math.min(0.35, this.vy * 0.035));
    }
    v.tilt.rotation.x = this.trickAngle + pitch;

    // ruote
    const spin = (this.speed * dt) / Math.max(0.15, v.wheelRadius);
    for (const w of v.wheels) w.rotation.x += spin;
    for (const f of v.frontSteer) f.rotation.y = this.steerVis * 0.45;
    if (v.propeller) v.propeller.rotation.z += dt * (12 + Math.abs(this.speed));
    // volante/manubrio che gira con lo sterzo
    if (v.steeringWheel) {
      const body = this.parts.body;
      if (body === 'moto') v.steeringWheel.rotation.y = -this.steerVis * 0.5;
      else v.steeringWheel.rotation.z = -this.steerVis * 1.45;
    }
    // pilota che si piega verso l'interno in curva/derapata
    if (v.driver) {
      const driftRoll = this.drifting.active ? this.drifting.dir * 0.26 : 0;
      const targetRoll = -(this.steerVis * 0.18 + driftRoll);
      v.driver.rotation.z += (targetRoll - v.driver.rotation.z) * Math.min(1, dt * 9);
      v.driver.rotation.y = -this.steerVis * 0.14;
      v.driver.position.x = this.steerVis * 0.05 + (this.drifting.active ? this.drifting.dir * 0.08 : 0);
    }

    // deltaplano
    v.glider.visible = this.gliding;
    if (this.gliding) {
      v.glider.rotation.z = Math.sin(time * 3) * 0.06 - this.steerVis * 0.2;
    }

    // stella: lampeggio colorato (materiali raccolti una sola volta, niente traverse ogni frame)
    if (this.star > 0) {
      if (!this.starVisual) {
        this.starVisual = true;
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.material && (mesh.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const m = mesh.material as THREE.MeshStandardMaterial;
            if (m.userData.origEmissive === undefined) {
              m.userData.origEmissive = m.emissive.getHex();
              m.userData.origIntensity = m.emissiveIntensity;
            }
            if (!this.starMats.includes(m)) this.starMats.push(m);
          }
        });
      }
      const hue = (time * 2 + this.id * 0.13) % 1;
      this.tmpColor.setHSL(hue, 0.9, 0.65);
      root.scale.multiplyScalar(1.06 + Math.sin(time * 18) * 0.04);
      v.tilt.position.y = Math.abs(Math.sin(time * 12)) * 0.12;
      const glow = 0.6 + Math.sin(time * 20) * 0.3;
      for (const m of this.starMats) {
        m.emissive.copy(this.tmpColor);
        m.emissiveIntensity = glow;
      }
    } else {
      v.tilt.position.y = 0;
      if (this.starVisual) {
        this.starVisual = false;
        for (const m of this.starMats) {
          m.emissive.setHex(m.userData.origEmissive);
          m.emissiveIntensity = m.userData.origIntensity;
        }
      }
    }

    // danni: lampeggio invulnerabilità
    root.visible = root.visible && !(this.invuln > 0 && Math.floor(time * 16) % 2 === 0);

    // palloncini
    v.balloonGroup.visible = this.balloons > 0 && this.trailing === false ? v.balloonGroup.visible : v.balloonGroup.visible;
    for (let i = 0; i < 3; i++) {
      const b = v.balloonGroup.children[i * 2];
      if (b) b.visible = i < this.balloons;
      const str = v.balloonGroup.children[i * 2 + 1];
      if (str) str.visible = i < this.balloons;
    }

    // ombra
    const hAbove = Math.max(0, this.pos.y - this.groundY);
    const sc2 = Math.max(0.35, 1 - hAbove * 0.06) * sc;
    this.shadow.position.set(this.pos.x, this.groundY + 0.08, this.pos.z);
    this.shadow.scale.set(sc2, 1, sc2);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = this.bulletActive || this.eliminated ? 0 : Math.max(0.05, 0.16 - hAbove * 0.01);
    if (track.def.theme === 'rainbow' && track.isGap(this.s)) {
      (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0;
    }
  }

  /** Colori HUD / minimappa */
  get mapColor(): string {
    return '#' + new THREE.Color(this.char.look.primary).getHexString();
  }

  get speedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }
}
