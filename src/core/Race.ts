import * as THREE from 'three';
import type {
  CcClass, CharacterDef, GameMode, ItemKind, ItemSet, KartInput, PlayerDevice, RaceConfig, RaceResultEntry, VehicleParts,
} from './types';
import type { SoundSynthesizer } from '../audio/SoundSynthesizer';
import type { InputManager, DeviceId } from './InputManager';
import { Track, type TrackDef } from '../tracks/Track';
import { getTrackDef } from '../tracks/trackData';
import { Kart } from '../entities/Kart';
import { ItemManager, type ItemRaceCtx } from '../entities/Items';
import { Particles } from '../entities/Particles';
import { Obstacles } from '../entities/Obstacles';
import { updateKartPhysics, startBoost, type RaceLike } from '../physics/KartPhysics';
import { AIDriver, OBSTACLE_CACHE, type AIContext } from '../ai/AIDriver';
import {
  GhostRecorder, GhostReplay, GhostView, loadGhost, saveGhost, loadBestLap, saveBestLap,
} from '../entities/Ghost';

export type RumbleKind = 'hit' | 'land' | 'drift' | 'boost';

export interface RaceEvents {
  onCountdown(text: string | null): void;
  onMessage(text: string, color?: string, duration?: number): void;
  onFinish(results: RaceResultEntry[]): void;
  onPlayerHit(kart: Kart): void;
  onRumble?(kart: Kart, kind: RumbleKind, strength: number): void;
  onCoin?(kart: Kart, amount: number): void;
}

export interface RacePlayerOpts {
  char: CharacterDef;
  parts: VehicleParts;
  device: PlayerDevice;
  gridIndex: number;
  name?: string;
}

export interface RaceOptions {
  config: RaceConfig;
  players: RacePlayerOpts[];
  aiChars: CharacterDef[];
  audio: SoundSynthesizer;
  inputManager: InputManager;
  events: RaceEvents;
  modeOverride?: GameMode;
  /** environment map (PMREM) per riflessi speculari PBR */
  envMap?: THREE.Texture | null;
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

interface CamState {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  up: THREE.Vector3;
  fov: number;
  trauma: number;
  shakeT: number;
  lookBack: number;
  roll: number;
  ready: boolean;
  prevFall: boolean;
  fallAnchor: THREE.Vector3;
}

export class Race implements RaceLike, ItemRaceCtx, AIContext {
  config: RaceConfig;
  mode: GameMode;
  track: Track;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  cameras: THREE.PerspectiveCamera[] = [];
  karts: Kart[] = [];
  /** primo giocatore umano locale (compatibilità) */
  player: Kart;
  /** tutti i piloti umani (locali + remoti online) */
  humans: Kart[] = [];
  /** piloti umani gestiti su questo dispositivo (con camera e HUD) */
  localHumans: Kart[] = [];
  aiDrivers = new Map<number, AIDriver>();
  items!: ItemManager;
  particles = new Particles();
  obstacles!: Obstacles;
  audio: SoundSynthesizer;
  events: RaceEvents;
  inputManager: InputManager;
  raceTime = 0;
  clock = 0;
  laps: number;
  itemSet: ItemSet;
  time = 0;
  state: 'countdown' | 'racing' | 'finished' = 'countdown';
  countdownText = '';
  private countdownElapsed = 0;
  private countdownStage = -1;
  private prevAccel = new Map<number, boolean>();
  private rocketOutcome = new Map<number, 'none' | 'good' | 'overheat'>();
  private aiRocket: ('none' | 'good' | 'overheat')[] = [];
  private cams: CamState[] = [];
  private tmpFwd = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private tmpDesired = new THREE.Vector3();
  private tmpLook = new THREE.Vector3();
  private tmpShake = new THREE.Vector3();
  private hemi: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private sunDir = new THREE.Vector3(0.5, 0.75, 0.42).normalize();
  private skyDome: THREE.Mesh | null = null;
  private gridIndexByKart = new Map<number, number>();
  // time trial
  ghostRecorder = new GhostRecorder();
  ghostReplay = new GhostReplay();
  ghostView: GhostView | null = null;
  ttStoredBest = 0;
  ttGhostPrev = 0;
  ttNewRecord = false;
  ttBestLapStored = 0;
  ttNewLapRecord = false;
  ttSaved = false;
  collected = 0;
  eventsLog: string[] = [];
  private eliminatedOrder: number[] = [];
  private finishEmitted = false;
  private finishDelay = 0;
  private pendingResults: RaceResultEntry[] | null = null;


  /** Cupola del cielo a gradiente con bagliore solare e velature nuvolose. */
  private buildSky(def: TrackDef): void {
    const theme = def.theme;
    const zenith = theme === 'castle' ? new THREE.Color(0x1a0d2e) : theme === 'rainbow' ? new THREE.Color(0x05010f) : theme === 'beach' ? new THREE.Color(0x1f7fe0) : new THREE.Color(0x1d6fe6);
    const horizon = theme === 'castle' ? new THREE.Color(0xc84a1a) : theme === 'rainbow' ? new THREE.Color(0x2a1050) : theme === 'beach' ? new THREE.Color(0xd8f3ff) : new THREE.Color(0xbfe6ff);
    const sunCol = theme === 'castle' ? new THREE.Color(0xffb060) : new THREE.Color(0xfff3d0);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: zenith },
        uHorizon: { value: horizon },
        uSunDir: { value: this.sunDir.clone() },
        uSunCol: { value: sunCol },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uTime;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunCol * (pow(sd, 420.0) * 3.0 + pow(sd, 24.0) * 0.38);
          float cl = sin(d.x * 9.0 + uTime * 0.02) * sin(d.z * 8.0 - uTime * 0.015 + d.y * 6.0);
          float band = smoothstep(0.1, 0.38, d.y) * smoothstep(0.85, 0.35, d.y);
          col = mix(col, vec3(1.0), clamp(cl * 0.5 - 0.28, 0.0, 0.4) * band);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(760, 32, 20), mat);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.skyDome = dome;
    this.scene.add(dome);
    if (theme !== 'rainbow') {
      const sunMesh = new THREE.Mesh(
        new THREE.SphereGeometry(theme === 'castle' ? 22 : 16, 20, 16),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.9, 1.9), fog: false }),
      );
      sunMesh.position.copy(this.sunDir).multiplyScalar(640);
      sunMesh.renderOrder = -9;
      dome.add(sunMesh);
    }
  }

  constructor(opts: RaceOptions) {
    this.config = opts.config;
    this.mode = opts.modeOverride ?? opts.config.mode;
    this.itemSet = opts.config.itemSet;
    this.laps = opts.config.laps;
    this.inputManager = opts.inputManager;
    this.audio = opts.audio;
    this.events = opts.events;

    let trackId = opts.config.trackId;
    if (this.mode === 'battle') trackId = 'arena_battaglia';
    if (this.mode === 'freeroam') trackId = 'isola_free_roam';
    const def = getTrackDef(trackId);
    this.track = new Track(def, opts.config.mirror && this.mode !== 'battle' && this.mode !== 'freeroam');

    // ---- Illuminazione stile Mario Kart 8 ----
    this.scene.background = new THREE.Color(def.sky);
    this.scene.fog = new THREE.Fog(def.fog, def.fogNear * 1.15, def.fogFar * 1.25);
    if (opts.envMap !== undefined) this.scene.environment = opts.envMap;
    this.scene.environmentIntensity = def.theme === 'castle' ? 0.55 : 0.95;
    this.scene.add(this.track.group);

    // cielo con cupola a gradiente + sole luminoso
    this.buildSky(def);

    // luce ambiente cielo/terra (evita ombre completamente nere)
    this.hemi = new THREE.HemisphereLight(
      def.theme === 'castle' ? 0x9a8cd8 : 0xcfe6ff,
      def.theme === 'castle' ? 0x2a1210 : def.theme === 'beach' ? 0xc9a878 : 0x4a7a3a,
      def.theme === 'castle' ? def.ambient * 0.85 : def.ambient * 0.72,
    );
    this.scene.add(this.hemi);

    // sole direzionale intenso con ombre morbide PCFSoft 2048
    const sun = new THREE.DirectionalLight(def.theme === 'castle' ? 0xffb080 : 0xfff1d6, def.theme === 'castle' ? def.sun * 1.15 : def.sun * 1.55);
    this.sunDir.set(...def.sunPos).normalize();
    sun.castShadow = false;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 110;
    const sc = 24;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.035;
    sun.position.copy(this.sunDir).multiplyScalar(70);
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;
    if (def.theme === 'rainbow') {
      const rim = new THREE.DirectionalLight(0x9f6bff, 1.0);
      rim.position.set(-60, 30, -40);
      this.scene.add(rim);
    }

    // cameras: una per ogni giocatore locale (split-screen) - FOV base 62° stile MK8
    const localCount = Math.max(1, opts.players.length);
    for (let i = 0; i < localCount; i++) {
      const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 900);
      cam.position.set(0, 5, -10);
      this.cameras.push(cam);
      this.cams.push({
        pos: new THREE.Vector3(), look: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0),
        fov: 62, trauma: 0, shakeT: 0, lookBack: 0, roll: 0, ready: false,
        prevFall: false, fallAnchor: new THREE.Vector3(),
      });
    }
    this.camera = this.cameras[0];

    // Particles
    this.scene.add(this.particles.points);

    // Obstacles
    this.obstacles = new Obstacles(this.track);
    this.scene.add(this.obstacles.group);

    // Items
    this.items = new ItemManager(this);
    this.scene.add(this.items.group);

    // Karts
    this.buildKarts(opts);

    const firstLocal = this.localHumans[0] ?? this.humans[0] ?? this.karts[0];
    this.player = firstLocal;
    this.humans = this.karts.filter((k) => k.human);

    // Posizionamento griglia
    if (this.mode !== 'freeroam' || this.karts.length > 1) {
      this.setupGrid();
    } else {
      const s = 0.985;
      this.player.resetToTrack(this.track, s, 0);
      this.player.lastSafeS = s;
      this.player.progress = 0;
      this.updateRanks();
    }

    // Time trial
    if (this.mode === 'timetrial') {
      this.ttBestLapStored = loadBestLap(def.id, String(this.config.cc), this.config.mirror);
      const data = loadGhost(def.id, String(this.config.cc), this.config.mirror);
      this.ghostReplay.load(data);
      this.ttStoredBest = this.ghostReplay.hasGhost ? this.ghostReplay.totalTime : 0;
      this.ttGhostPrev = this.ttStoredBest;
      if (this.ghostReplay.hasGhost) {
        const model = this.player.visual.root.clone(true);
        this.ghostView = new GhostView(model, 0x8fd8ff);
        this.scene.add(this.ghostView.group);
      }
      this.ghostRecorder.reset();
      this.ghostReplay.reset();
      for (const h of this.localHumans) h.item = { kind: 'mushroom', count: 3 };
    }
    if (this.mode === 'freeroam') {
      this.player.coins = 0;
    }

    // camera iniziale
    for (let i = 0; i < this.localHumans.length; i++) this.snapCamera(i);

    // audio engine setup
    this.audio.setMusic(false);
  }

  private humanInputFor(k: Kart): KartInput {
    // in single player unisci tastiera e controller collegati
    if (this.localHumans.length === 1 && k.device === 'keyboard') {
      return this.inputManager.getCombinedInput();
    }
    return this.inputManager.getPlayerInput(k.device as DeviceId);
  }

  private buildKarts(opts: RaceOptions): void {
    const players = opts.players.length > 0 ? opts.players : [];
    // giocatori umani locali
    players.forEach((po, idx) => {
      const k = new Kart(idx, true, 'player', po.char, { ...po.parts }, opts.config.cc, opts.config.mirror);
      k.human = true;
      k.device = po.device;
      if (po.name) k.name = po.name;
      k.localIndex = this.localHumans.length;
      this.karts.push(k);
      this.localHumans.push(k);
      this.gridIndexByKart.set(k.id, po.gridIndex);
      this.prevAccel.set(k.id, false);
    });
    const aiTemplateParts: VehicleParts[] = [
      { body: 'kart', wheels: 'standard', glider: 'superWing' },
      { body: 'moto', wheels: 'standard', glider: 'superWing' },
      { body: 'offroad', wheels: 'monster', glider: 'parachute' },
      { body: 'bolide', wheels: 'slick', glider: 'batWing' },
      { body: 'kart', wheels: 'small', glider: 'parachute' },
      { body: 'moto', wheels: 'small', glider: 'batWing' },
    ];
    const count = this.mode === 'freeroam' ? Math.max(1, players.length) : 12;
    const aiCount = Math.max(0, count - this.karts.length);
    for (let i = 0; i < aiCount; i++) {
      const ch = opts.aiChars[i % Math.max(1, opts.aiChars.length)] ?? opts.aiChars[0] ?? this.karts[0].char;
      const parts = { ...aiTemplateParts[i % aiTemplateParts.length] };
      const id = this.karts.length;
      const k = new Kart(id, false, 'ai', ch, parts, opts.config.cc, opts.config.mirror);
      this.karts.push(k);
      this.gridIndexByKart.set(k.id, -1);
      this.prevAccel.set(k.id, false);
    }
    for (const k of this.karts) {
      this.scene.add(k.root);
      this.scene.add(k.shadow);
      this.scene.add(k.bulletMesh);
      if (k.root.parent !== this.scene) this.scene.add(k.root);
    }
    // AI drivers per i kart IA
    {
      const lanes = [-0.45, 0.35, -0.2, 0.5, 0.0, -0.5, 0.25, -0.35, 0.42, -0.1, 0.15];
      let aiIdx = 0;
      for (const k of this.karts) {
        if (k.isPlayer) continue;
        const drv = new AIDriver(k, opts.config.difficulty, lanes[aiIdx % lanes.length], (aiIdx + 1) * 1.71);
        this.aiDrivers.set(k.id, drv);
        const roll = Math.random();
        const goodChance = 0.28 + opts.config.difficulty * 0.13;
        const overheatChance = opts.config.difficulty === 0 ? 0.14 : 0.05;
        this.aiRocket.push(roll < goodChance ? 'good' : roll < goodChance + overheatChance ? 'overheat' : 'none');
        aiIdx++;
      }
    }
  }

  private setupGrid(): void {
    const len = this.track.length;
    const hw = this.track.getHalfW(0);
    if (this.mode === 'battle') {
      this.karts.forEach((k, i) => {
        const s = this.track.wrapS(i / this.karts.length);
        const fr = this.track.frameAt(s);
        const p = fr.pos.clone().addScaledVector(fr.side, 6);
        k.pos.copy(p);
        k.yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
        k.s = s; k.prevS = s; k.lat = 0; k.sampleIndex = fr.i; k.groundY = p.y;
        k.lastSafeS = s;
      });
    } else if (this.mode === 'timetrial') {
      const s = this.track.wrapS(-4 / len);
      for (const h of this.localHumans.concat(this.humans)) {
        h.resetToTrack(this.track, s, 0);
        h.speed = 0;
        h.progress = s - 1;
      }
    } else {
      // griglia 2 colonne: gli umani occupano le proprie caselle, gli IA completano
      const order: (Kart | undefined)[] = new Array(this.karts.length).fill(undefined);
      const used = new Set<number>();
      for (const h of this.humans) {
        let gi = this.gridIndexByKart.get(h.id) ?? -1;
        if (gi < 0) gi = this.karts.length - 1 - h.id;
        gi = clamp(gi, 0, this.karts.length - 1);
        while (used.has(gi)) gi = (gi + this.karts.length - 1) % this.karts.length;
        used.add(gi);
        order[gi] = h;
      }
      const aiList = this.karts.filter((k) => !k.isPlayer);
      for (let gi = 0; gi < order.length; gi++) {
        if (!order[gi]) order[gi] = aiList.shift();
      }
      for (let gi = 0; gi < order.length; gi++) {
        const k = order[gi]!;
        const r = Math.floor(gi / 2);
        const col = gi % 2 === 0 ? -1 : 1;
        const back = 5 + r * 5.4;
        const s = this.track.wrapS(-back / len);
        const lat = col * Math.min(3.1, hw * 0.42);
        k.resetToTrack(this.track, s, lat);
        k.lat = lat;
        k.progress = -1 + s;
        k.started = false;
        k.halfway = false;
        k.lastSafeS = s;
      }
    }
    this.updateRanks();
  }

  private emptyInput(): KartInput {
    return {
      accel: false, brake: false, steer: 0, jumpHeld: false, jumpPressed: false,
      itemHeld: false, itemPressed: false, itemReleased: false, lookBack: false,
    };
  }

  /** Aggiunge trauma camera al giocatore locale che possiede il kart (o al primo). */
  addTrauma(kartOrAmount: Kart | number, amount?: number): void {
    if (typeof kartOrAmount === 'number') {
      const st = this.cams[0];
      if (st) st.trauma = Math.min(1, st.trauma + kartOrAmount);
      return;
    }
    const idx = kartOrAmount.localIndex >= 0 ? kartOrAmount.localIndex : 0;
    const st = this.cams[idx];
    if (st) st.trauma = Math.min(1, st.trauma + (amount ?? 0));
  }

  private rumble(kart: Kart, kind: RumbleKind, strength: number): void {
    if (kart.localIndex >= 0) this.events.onRumble?.(kart, kind, strength);
  }

  // ------------------------------------------------------------------
  // EVENTI KART
  // ------------------------------------------------------------------
  onKartEvent(kart: Kart, type: string, data?: number): void {
    const isLocal = kart.localIndex >= 0;
    const isHuman = kart.isPlayer;
    if (isLocal && this.eventsLog.length < 600) {
      this.eventsLog.push(data !== undefined ? `${type}:${data}` : type);
    }
    switch (type) {
      case 'useItem':
        this.items.useItem(kart);
        break;
      case 'coin': {
        if (this.mode === 'freeroam') this.collected++;
        kart.collectedCoins++;
        if (isLocal) {
          this.audio.sfx('coin');
          this.events.onCoin?.(kart, 1);
        }
        break;
      }
      case 'pickup':
        if (isLocal) this.audio.sfx('pickup');
        break;
      case 'itemReady':
        if (isLocal) this.audio.sfx('itemReady');
        break;
      case 'driftStart':
        if (isLocal) this.audio.sfx('drift');
        break;
      case 'driftLevel': {
        const lvl = data ?? 1;
        if (isLocal) {
          this.audio.sfx('driftLevel', lvl);
          this.rumble(kart, 'drift', 0.25 + lvl * 0.15);
        }
        this.particles.emit(kart.pos.x, kart.pos.y + 0.6, kart.pos.z, {
          count: 8, color: lvl === 1 ? 0x4fd8ff : lvl === 2 ? 0xff9a2a : 0xc45bff, size: 0.35, life: 0.35, speed: 4,
        });
        break;
      }
      case 'driftBoost': {
        const lvl = data ?? 1;
        if (isLocal) {
          this.audio.sfx('boost');
          this.rumble(kart, 'boost', 0.5);
          this.events.onMessage(lvl === 1 ? 'MINI-TURBO!' : lvl === 2 ? 'SUPER MINI-TURBO!' : 'ULTRA MINI-TURBO!',
            lvl === 1 ? '#4fd8ff' : lvl === 2 ? '#ff9a2a' : '#c45bff', 0.9);
        }
        break;
      }
      case 'jump':
        if (isLocal) this.audio.sfx('jump');
        break;
      case 'trick':
        if (isLocal) this.audio.sfx('trick');
        break;
      case 'trickBoost':
        if (isLocal) {
          this.audio.sfx('boost');
          this.rumble(kart, 'boost', 0.5);
          this.events.onMessage('ACROBAZIA!', '#ffd93b', 0.9);
        }
        break;
      case 'rampLaunch':
        if (isLocal) this.audio.sfx('jump');
        break;
      case 'slipstream':
        if (isLocal) {
          this.audio.sfx('boost');
          this.rumble(kart, 'boost', 0.4);
          this.events.onMessage('SCIA! SCATTO!', '#bfefff', 0.9);
        }
        break;
      case 'padBoost':
        if (isLocal) {
          this.audio.sfx('boost');
          this.rumble(kart, 'boost', 0.4);
        }
        break;
      case 'glideStart':
        if (isLocal) {
          this.audio.sfx('jump');
          this.events.onMessage('PLANATA!', '#4fd8ff', 1.0);
        }
        break;
      case 'pipe':
        if (isLocal) this.audio.sfx('boost');
        break;
      case 'shortcutLand':
        if (isLocal) {
          this.audio.sfx('boost');
          this.rumble(kart, 'boost', 0.5);
          this.events.onMessage('SCORCIATOIA!', '#ffd93b', 1.0);
        }
        break;
      case 'land': {
        const airDur = data ?? 0;
        if (isLocal && airDur > 0.28) {
          this.addTrauma(kart, clamp(0.1 + airDur * 0.22, 0, 0.38));
          this.rumble(kart, 'land', clamp(airDur * 0.75, 0.2, 0.9));
        }
        break;
      }
      case 'hit':
        if (isLocal) {
          this.audio.sfx('hit');
          this.addTrauma(kart, 0.55);
          this.rumble(kart, 'hit', 1.0);
          this.events.onPlayerHit(kart);
        }
        break;
      case 'blocked':
        if (isLocal) {
          this.audio.sfx('pop');
          this.events.onMessage('PARATO!', '#9fff9f', 0.8);
        }
        break;
      case 'fall':
        if (isLocal) {
          this.audio.sfx('hit');
          this.addTrauma(kart, 0.4);
          this.rumble(kart, 'hit', 0.7);
          this.events.onMessage('CADUTO!', '#ff7a6a', 1.2);
        }
        break;
      case 'respawn':
        if (isLocal) this.audio.sfx('respawn');
        break;
      case 'lap': {
        const lap = data ?? 1;
        if (isLocal) {
          this.audio.sfx('lap');
          if (this.mode !== 'timetrial') {
            if (lap === this.laps - 1) this.events.onMessage('ULTIMO GIRO!', '#ffd93b', 1.6);
            else if (this.laps > 1) this.events.onMessage(`GIRO ${Math.min(this.laps, lap + 1)}`, '#ffffff', 1.0);
          }
          if (this.mode === 'timetrial') {
            const lt = kart.lastLap;
            if (lt > 0 && (this.ttBestLapStored <= 0 || lt < this.ttBestLapStored)) {
              this.ttBestLapStored = lt;
              this.ttNewLapRecord = true;
              saveBestLap(this.track.def.id, String(this.config.cc), this.config.mirror, lt);
              this.events.onMessage('NUOVO RECORD SUL GIRO!', '#ffd93b', 1.6);
              this.audio.sfx('star');
            }
          }
        }
        break;
      }
      case 'finish':
        if (isHuman) {
          if (this.mode === 'battle') {
            this.finishBattle();
          } else if (this.humans.every((h) => h.finished)) {
            this.finishRace();
          } else if (isLocal) {
            this.events.onMessage('TRAGUARDO!', '#ffd93b', 1.4);
          }
        }
        break;
      case 'lightningHit':
        if (isLocal) {
          this.audio.sfx('hit');
          this.addTrauma(kart, 0.35);
          this.rumble(kart, 'hit', 0.6);
          this.events.onMessage('FULMINE!', '#ffe94a', 1.0);
        }
        break;
      case 'inkHit':
        if (isLocal) this.audio.sfx('blooper');
        break;
      case 'eliminated': {
        this.eliminatedOrder.push(kart.id);
        if (this.mode === 'battle' && this.localHumans.length > 0 && this.localHumans.every((h) => h.eliminated)) {
          this.finishBattle();
        }
        break;
      }
      case 'balloonPop':
        if (isLocal) {
          this.addTrauma(kart, 0.35);
          this.rumble(kart, 'hit', 0.6);
        }
        break;
      case 'goldenEnd':
        this.items.onGoldenEnd(kart);
        break;
      case 'bulletStart':
        if (isLocal) {
          this.addTrauma(kart, 0.3);
          this.events.onMessage('PALLOTTOLO BILL!', '#ffffff', 1.2);
        }
        break;
      case 'lightning':
        this.addTrauma(kart, isLocal ? 0.2 : 0.35);
        break;
      case 'starStart':
        if (isLocal) this.events.onMessage('STELLA!', '#ffe066', 1.2);
        break;
      case 'useCoin':
        break;
    }
  }

  // ------------------------------------------------------------------
  // FINE GARA
  // ------------------------------------------------------------------
  private finishRace(): void {
    if (this.finishEmitted) return;
    this.state = 'finished';
    this.finishEmitted = true;
    this.pendingResults = this.buildResults();
    this.finishDelay = 1.4;
    this.audio.sfx('finish');
    if (this.mode === 'timetrial') {
      const total = this.player.finishTime;
      if (this.ttStoredBest <= 0 || total < this.ttStoredBest) {
        this.ttNewRecord = true;
        const data = this.ghostRecorder.data(this.track.def.id, String(this.config.cc), total);
        saveGhost(data, this.config.mirror);
        this.ttStoredBest = total;
      }
    }
  }

  private finishBattle(): void {
    if (this.finishEmitted) return;
    this.state = 'finished';
    this.finishEmitted = true;
    this.pendingResults = this.buildBattleResults();
    this.finishDelay = 1.2;
    const p = this.player;
    this.audio.sfx(p.rank === 1 ? 'finish' : 'hit');
  }

  private updateBattleEnd(): void {
    if (this.mode !== 'battle' || this.state === 'finished') return;
    const alive = this.karts.filter((k) => !k.eliminated);
    if (alive.length <= 1 && this.raceTime > 1.0) {
      this.finishBattle();
    } else if (this.raceTime > 180) {
      this.finishBattle();
    }
  }

  private buildBattleResults(): RaceResultEntry[] {
    const sorted = this.sortedKarts();
    return sorted.map((k, i) => ({
      kartId: k.id, name: k.name, isPlayer: k.isPlayer, rank: i + 1,
      time: 0, bestLap: k.bestLap, lapTimes: k.lapTimes, balloons: k.balloons, eliminated: k.eliminated,
    }));
  }

  private buildResults(): RaceResultEntry[] {
    const sorted = this.sortedKarts();
    return sorted.map((k, i) => {
      let t = k.finished ? k.finishTime : this.raceTime;
      if (!k.finished) {
        const prog = Math.max(0, k.progress);
        const remaining = Math.max(0, this.laps - prog);
        t += (remaining * this.track.length) / Math.max(8, k.topSpeed * 0.82);
      }
      return {
        kartId: k.id, name: k.name, isPlayer: k.isPlayer, rank: i + 1,
        time: t, bestLap: k.bestLap, lapTimes: k.lapTimes, balloons: k.balloons, eliminated: k.eliminated,
      };
    });
  }

  private sortedKarts(): Kart[] {
    const list = [...this.karts];
    if (this.mode === 'battle') {
      list.sort((a, b) => {
        if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
        if (a.balloons !== b.balloons) return b.balloons - a.balloons;
        return b.progress - a.progress;
      });
    } else {
      list.sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        return b.progress - a.progress;
      });
    }
    return list;
  }

  private updateRanks(): void {
    const prevRanks = this.localHumans.map((h) => h.rank);
    const sorted = this.sortedKarts();
    sorted.forEach((k, i) => { k.rank = i + 1; });
    if (this.state === 'racing') {
      this.localHumans.forEach((h, i) => {
        if (h.rank < prevRanks[i] && prevRanks[i] <= this.karts.length) this.audio.sfx('overtake');
      });
    }
  }

  // ------------------------------------------------------------------
  // UPDATE
  // ------------------------------------------------------------------
  update(dtRaw: number): void {
    const dt = Math.min(dtRaw, 0.05);
    this.clock += dt;
    const track = this.track;

    if (this.state === 'countdown') {
      this.updateCountdown(dt);
    }

    if (this.state !== 'countdown') {
      if (!this.finishEmitted) this.raceTime += dt;
      this.time = this.raceTime;
      if (this.countdownStage === 3 && this.raceTime > 0.75) {
        this.countdownStage = 4;
        this.countdownText = '';
        this.events.onCountdown(null);
      }

      // input e fisica
      for (const k of this.karts) {
        if (k.eliminated) continue;
        let input: KartInput;
        if (k.isPlayer) {
          input = this.state === 'racing' ? this.humanInputFor(k) : this.emptyInput();
        } else {
          const drv = this.aiDrivers.get(k.id);
          if (k.finished) {
            input = this.emptyInput();
            const fr = track.frameAt(track.wrapS(k.s + 0.01));
            const targetYaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
            const diff = wrapAngle(targetYaw - k.yaw);
            input.steer = clamp(diff * 2, -1, 1);
            input.accel = Math.abs(k.speed) < k.topSpeed * 0.45;
            input.brake = Math.abs(k.speed) > k.topSpeed * 0.5;
          } else {
            input = drv ? drv.update(dt, this) : this.emptyInput();
          }
        }
        if (this.mode === 'battle' && k.isPlayer && this.state !== 'racing') input = this.emptyInput();
        updateKartPhysics(k, input, this, dt);
      }

      // collisioni tra kart
      this.resolveKartCollisions();
      // ostacoli
      this.obstacles.update(dt, this.clock, this.karts, (k, kind) => {
        if (this.items.damageKart(k, kind)) {
          this.audio.sfx('hit');
          if (k.localIndex >= 0) {
            this.addTrauma(k, 0.45);
            this.rumble(k, 'hit', 0.8);
          }
          this.particles.emit(k.pos.x, k.pos.y + 0.8, k.pos.z, { count: 12, color: 0xffd93b, size: 0.4, life: 0.4, speed: 5 });
        }
      });
      OBSTACLE_CACHE.set(track, this.obstacles.hazards.map((h) => ({ s: h.s, lat: h.lat, radius: h.radius })));

      // oggetti
      this.items.update(dt, this.clock);
      for (const h of this.localHumans) {
        const inc = this.items.incoming[h.id] || 0;
        if (inc >= 2) this.addTrauma(h, 0.04);
        if (h.roulette > 0) this.audio.sfx('roulette');
      }

      this.updateRanks();
      if (this.mode === 'timetrial') this.updateGhost(dt);
      if (this.mode === 'battle') this.updateBattleEnd();

      if (this.finishEmitted) {
        this.finishDelay -= dt;
        if (this.finishDelay <= 0 && this.pendingResults) {
          const res = this.pendingResults;
          this.pendingResults = null;
          this.events.onFinish(res);
        }
      }
    } else {
      // countdown: animazioni
      this.items.update(dt, this.clock);
      this.obstacles.update(dt, this.clock, [], () => undefined);
    }

    track.update(this.clock, dt);
    this.particles.update(dt);

    // visual sync
    for (const k of this.karts) {
      if (!k.eliminated || k.localIndex >= 0) k.syncVisual(dt, this.clock, track);
      if (k.isPlayer || k.eliminated) continue;
      let near = false;
      for (const cam of this.cameras) {
        if (k.pos.distanceToSquared(cam.position) < 5.5) { near = true; break; }
      }
      k.visual.root.visible = !near;
    }

    // audio motore + musica (dal primo giocatore locale)
    const p = this.player;
    const boosting = p.boost > 0 ? 1 : 0;
    this.audio.setEngine(!p.finished && this.state !== 'finished', Math.max(0.08, p.rpm), boosting, p.parts.body, 0.045);
    this.audio.setMusic(this.state !== 'finished' && this.mode !== 'freeroam', p.star > 0 || p.golden > 0 ? 1.35 : 1);

    // cameras (una per giocatore locale)
    this.updateCameras(dt);
  }

  private updateCountdown(dt: number): void {
    this.countdownElapsed += dt;
    const e = this.countdownElapsed;
    const stage = e < 0.9 ? 0 : e < 1.8 ? 1 : e < 2.7 ? 2 : 3;
    if (stage !== this.countdownStage) {
      this.countdownStage = stage;
      const txt = stage === 0 ? '3' : stage === 1 ? '2' : stage === 2 ? '1' : 'VIA!';
      this.countdownText = txt;
      this.events.onCountdown(txt);
      this.audio.sfx(stage === 3 ? 'go' : 'countdown');
      if (stage === 3) this.startRace();
    }
    // rilevamento pressione acceleratore per ogni umano
    for (const h of this.humans) {
      const inp = this.humanInputFor(h);
      const accel = inp.accel;
      const prev = this.prevAccel.get(h.id) ?? false;
      if (accel && !prev) {
        if (e < 0.9) this.rocketOutcome.set(h.id, 'overheat');
        else if (e < 1.8) this.rocketOutcome.set(h.id, 'good');
        else this.rocketOutcome.set(h.id, 'none');
      }
      if (!accel) this.rocketOutcome.set(h.id, 'none');
      this.prevAccel.set(h.id, accel);
    }
    for (const h of this.localHumans) {
      h.steerVis += (this.inputManager.getSteer(h.device as DeviceId) - h.steerVis) * Math.min(1, dt * 10);
    }
    const p = this.player;
    const pIn = this.humanInputFor(p);
    p.rpm = pIn.accel ? 0.42 + Math.sin(this.clock * 28) * 0.05 + Math.min(0.3, e * 0.08) : 0.1;
    for (const h of this.humans) if (!h.isPlayer || h.localIndex < 0) h.kmh = 0;
    p.kmh = 0;
  }

  private startRace(): void {
    this.state = 'racing';
    this.raceTime = 0;
    this.time = 0;
    for (const h of this.humans) {
      const outcome = this.rocketOutcome.get(h.id) ?? 'none';
      if (outcome === 'good') {
        startBoost(h, 1.05, 1.5, 'rocket');
        if (h.localIndex >= 0) {
          this.events.onMessage('PARTENZA TURBO!', '#4fd8ff', 1.4);
          this.audio.sfx('boost');
          this.rumble(h, 'boost', 0.5);
        }
        const fwd = new THREE.Vector3(Math.sin(h.yaw), 0, Math.cos(h.yaw));
        this.particles.emit(h.pos.x, h.pos.y + 0.7, h.pos.z, { count: 20, color: 0x4fd8ff, size: 0.45, life: 0.5, speed: 6, dir: fwd.clone().multiplyScalar(-1) });
      } else if (outcome === 'overheat') {
        h.stall = 1.5;
        if (h.localIndex >= 0) {
          this.events.onMessage('MOTORE SURISCALDATO!', '#ff7a6a', 1.5);
          this.audio.sfx('hit');
          this.rumble(h, 'hit', 0.6);
        }
        this.particles.emit(h.pos.x, h.pos.y + 1.1, h.pos.z, { count: 16, color: 0x222222, size: 0.6, life: 0.9, speed: 2.5, up: 1, gravity: 1.5 });
      }
    }
    // AI rocket start
    let ai = 0;
    for (const k of this.karts) {
      if (k.isPlayer) continue;
      const r = this.aiRocket[ai++] ?? 'none';
      if (r === 'good') startBoost(k, 0.9, 1.42, 'rocket');
      else if (r === 'overheat') {
        k.stall = 1.2;
        this.particles.emit(k.pos.x, k.pos.y + 1.1, k.pos.z, { count: 8, color: 0x222222, size: 0.6, life: 0.8, speed: 2, up: 1, gravity: 1.5 });
      }
    }
  }

  private resolveKartCollisions(): void {
    const karts = this.karts;
    for (let i = 0; i < karts.length; i++) {
      const a = karts[i];
      if (a.eliminated) continue;
      for (let j = i + 1; j < karts.length; j++) {
        const b = karts[j];
        if (b.eliminated) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dy = b.pos.y - a.pos.y;
        if (Math.abs(dy) > 2.6) continue;
        const d2 = dx * dx + dz * dz;
        const minD = 2.15;
        if (d2 > minD * minD) continue;
        const d = Math.sqrt(d2) || 0.001;
        const nx = dx / d, nz = dz / d;
        const overlap = minD - d;

        const aSuper = a.star > 0 || a.bulletActive;
        const bSuper = b.star > 0 || b.bulletActive;
        if (aSuper && !bSuper) {
          if (this.items.damageKart(b, a.bulletActive ? 'bullet' : 'star', { x: a.pos.x, z: a.pos.z })) {
            this.audio.sfx('hit');
            if (b.localIndex >= 0) { this.addTrauma(b, 0.5); this.rumble(b, 'hit', 0.9); }
          }
          continue;
        }
        if (bSuper && !aSuper) {
          if (this.items.damageKart(a, b.bulletActive ? 'bullet' : 'star', { x: b.pos.x, z: b.pos.z })) {
            this.audio.sfx('hit');
            if (a.localIndex >= 0) { this.addTrauma(a, 0.5); this.rumble(a, 'hit', 0.9); }
          }
          continue;
        }
        const wa = a.weight + 1;
        const wb = b.weight + 1;
        const total = wa + wb;
        if (!b.bulletActive) { b.pos.x += nx * overlap * (wa / total); b.pos.z += nz * overlap * (wa / total); }
        if (!a.bulletActive) { a.pos.x -= nx * overlap * (wb / total); a.pos.z -= nz * overlap * (wb / total); }
        if (Math.abs(a.speed) > 1 && Math.abs(b.speed) > 1) {
          const rel = Math.abs(a.speed - b.speed);
          if (rel > 8 && (a.pos.y - a.groundY < 0.5) && (b.pos.y - b.groundY < 0.5)) {
            a.speed *= 1 - Math.min(0.04, rel * 0.0015);
            b.speed *= 1 - Math.min(0.04, rel * 0.0015);
          }
        }
        if (this.mode === 'battle' && d < minD) {
          for (const h of this.localHumans) if (h === a || h === b) this.addTrauma(h, 0.02);
        }
      }
    }
  }

  private updateGhost(dt: number): void {
    const p = this.player;
    if (this.state === 'racing' && !p.finished) {
      this.ghostRecorder.record(this.raceTime, p.pos.x, p.pos.y, p.pos.z, p.yaw);
    }
    if (this.ghostView && this.ghostReplay.hasGhost && this.state === 'racing') {
      const smp = this.ghostReplay.sampleAt(this.raceTime);
      this.ghostView.show(smp);
    } else if (this.ghostView) {
      this.ghostView.show(null);
    }
    void dt;
  }

  // ------------------------------------------------------------------
  // CAMERA (Game Feel)
  // ------------------------------------------------------------------
  private updateCameras(dt: number): void {
    for (let i = 0; i < this.localHumans.length && i < this.cameras.length; i++) {
      this.updateCameraFor(this.localHumans[i], i, dt);
    }
    // ombre solari centrate sul giocatore principale
    const focus = this.localHumans[0] ?? this.player;
    if (focus && this.sun) {
      this.sun.target.position.copy(focus.pos);
      this.sun.position.copy(focus.pos).addScaledVector(this.sunDir, 70);
      this.sun.target.updateMatrixWorld();
    }
    // cupola cielo segue la camera attiva
    const cam = this.cameras[0];
    if (this.skyDome && cam) {
      this.skyDome.position.set(cam.position.x, 0, cam.position.z);
      const u = (this.skyDome.material as THREE.ShaderMaterial).uniforms;
      if (u && u.uTime) u.uTime.value = this.clock;
    }
  }

  private updateCameraFor(p: Kart, idx: number, dt: number): void {
    const st = this.cams[idx];
    const cam = this.cameras[idx];
    if (!st) return;
    const speedRatio = clamp(Math.abs(p.speed) / p.topSpeed, 0, 1.35);
    // specchietto retrovisore: tieni premuto Guarda Indietro
    const lbDown = this.inputManager.isDown(p.device as DeviceId, 'lookBack');
    const lbTarget = lbDown ? 1 : 0;
    st.lookBack += (lbTarget - st.lookBack) * Math.min(1, dt * 12);
    const lb = st.lookBack;
    const f = 1 - 2 * lb;

    // telecamera bassa e vicina stile Mario Kart 8: offset base y=1.8, z=4.2
    const back = 4.2 + speedRatio * 0.55 + (p.gliding ? 0.8 : 0) + lb * 0.6;
    const height = 1.8 + speedRatio * 0.16 + (p.gliding ? 0.9 : 0) + lb * 0.3;
    const rollI = clamp(Math.abs(p.surfaceRoll) / 1.5, 0, 1) * 0.82;
    const up = this.tmpUp.set(0, 1, 0).lerp(p.surfaceUp, rollI).normalize();
    st.up.lerp(up, Math.min(1, dt * (rollI > 0.05 ? 5 : 8))).normalize();
    const fwd = this.tmpFwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    fwd.addScaledVector(st.up, -fwd.dot(st.up)).normalize();
    const desired = this.tmpDesired.copy(p.pos).addScaledVector(fwd, -back * f).addScaledVector(st.up, height);
    // lookAt verso l'orizzonte davanti al kart (non verso il basso)
    const lookTarget = this.tmpLook.copy(p.pos).addScaledVector(fwd, (8.2 + speedRatio * 1.8) * f).addScaledVector(st.up, 1.38 + speedRatio * 0.2 + lb * 0.6);

    const falling = p.respawnTimer > 0;
    let snap = !st.ready || (st.prevFall && !falling);
    if (falling) {
      // caduta nel vuoto: la telecamera resta sopra la pista e guarda il kart cadere
      if (!st.prevFall) st.fallAnchor.copy(st.pos);
      desired.copy(st.fallAnchor);
      lookTarget.copy(p.pos);
    } else {
      // la telecamera non scende mai sotto il piano della pista (salvo tratti inclinati o loop)
      const camLoc = this.track.locate(desired.x, desired.z, p.sampleIndex, 26);
      if (Math.abs(this.track.roll[camLoc.i]) < 0.35) {
        const minCamY = camLoc.groundY + 0.85;
        if (desired.y < minCamY) desired.y = minCamY;
      }
      if (cam.position.distanceTo(desired) > 26) snap = true;
    }
    st.prevFall = falling;
    if (snap) {
      st.pos.copy(desired);
      st.look.copy(lookTarget);
      st.ready = true;
    } else {
      // inseguimento piu reattivo: il kart resta grande in primo piano anche in accelerazione
      const k = 1 - Math.exp(-dt * 13);
      st.pos.lerp(desired, k);
      st.look.lerp(lookTarget, 1 - Math.exp(-dt * 14));
    }
    // shake
    st.trauma = Math.max(0, st.trauma - dt * 1.5);
    st.shakeT += dt * 32;
    const sh = st.trauma * st.trauma * 0.55;
    const shakeOffset = this.tmpShake.set(
      Math.sin(st.shakeT * 1.7) * sh,
      Math.sin(st.shakeT * 2.3) * sh * 0.7,
      Math.sin(st.shakeT * 1.1) * sh * 0.6,
    );
    cam.position.copy(st.pos).add(shakeOffset);
    cam.up.copy(st.up);
    cam.lookAt(st.look);
    // inclinazione dinamica (roll) in curva e derapata
    const driftRoll = p.drifting.active ? p.drifting.dir * 0.055 : 0;
    const targetRoll = clamp(clamp(p.steerVis, -1, 1) * 0.075 + driftRoll, -0.14, 0.14);
    st.roll += (targetRoll - st.roll) * Math.min(1, dt * 8);
    cam.rotateZ(st.roll);
    // FOV dinamico 62° → 80° durante i turbo
    const boosting = p.boost > 0 || p.star > 0 || p.bulletActive;
    const targetFov = clamp(62 + speedRatio * 2.5 + (boosting ? 15 : 0) + (p.gliding ? 2 : 0), 62, 80);
    st.fov += (targetFov - st.fov) * Math.min(1, dt * 5);
    cam.fov = st.fov;
    cam.updateProjectionMatrix();
  }

  private snapCamera(idx: number): void {
    const p = this.localHumans[idx] ?? this.player;
    const st = this.cams[idx];
    const cam = this.cameras[idx];
    if (!st || !cam) return;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    st.pos.copy(p.pos).addScaledVector(fwd, -4.2);
    st.pos.y += 1.8;
    st.look.copy(p.pos).addScaledVector(fwd, 8.2);
    st.look.y += 1.38;
    st.up.set(0, 1, 0);
    st.fov = 62;
    st.trauma = 0;
    st.roll = 0;
    st.ready = true;
    st.prevFall = false;
    st.fallAnchor.copy(st.pos);
    cam.position.copy(st.pos);
    cam.up.copy(st.up);
    cam.lookAt(st.look);
    cam.fov = 62;
    cam.updateProjectionMatrix();
  }

  onResize(aspect: number): void {
    for (const cam of this.cameras) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
  }

  setCameraAspect(idx: number, aspect: number): void {
    const cam = this.cameras[idx];
    if (!cam) return;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

  /** true se la camera del giocatore locale sta guardando indietro (specchietto). */
  isLookingBack(kart: Kart = this.player): boolean {
    const st = kart.localIndex >= 0 ? this.cams[kart.localIndex] : null;
    return !!st && st.lookBack > 0.5;
  }

  /** Impostazioni per HUD */
  getDangerLevel(kart: Kart = this.player): number {
    return this.items.incoming[kart.id] || 0;
  }

  getLapDisplay(kart: Kart = this.player): { current: number; total: number } {
    const current = clamp((kart.started ? kart.lap : 0) + 1, 1, this.laps);
    return { current, total: this.laps };
  }

  dispose(): void {
    this.audio.setEngine(false, 0, 0, 'kart');
    this.audio.setMusic(false);
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose?.());
        else mat?.dispose?.();
      }
    });
    this.particles.dispose();
    this.items.dispose();
    this.obstacles.dispose();
    this.scene.clear();
  }
}
