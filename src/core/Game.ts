import * as THREE from 'three';
import type {
  CcClass, CharacterDef, GameMode, ItemSet, LocalPlayerConfig, PlayerDevice, RaceConfig, RaceResultEntry, VehicleParts,
} from './types';
import { CC_NAMES, DIFFICULTY_NAMES } from './types';
import { InputManager, type DeviceId } from './InputManager';
import { SaveManager, type Medal } from './SaveManager';
import { SoundSynthesizer } from '../audio/SoundSynthesizer';
import { HUD } from '../ui/HUD';
import { Menus, type MenuCallbacks, type StandingsRow } from '../ui/Menus';
import { configureRenderer, createEnvironmentMap } from './RenderFX';
import { Race, type RacePlayerOpts, type RumbleKind } from './Race';
import type { Kart } from '../entities/Kart';
import { Track } from '../tracks/Track';
import { TRACK_MARIO, CUPS, getTrackDef } from '../tracks/trackData';
import { ROSTER, getCharacter } from '../data/roster';
import { defaultParts } from '../data/parts';
import { GP_POINTS } from '../data/items';
import { buildKartVisual } from '../entities/KartModel';

type State = 'menu' | 'setup' | 'race' | 'paused' | 'controls' | 'results';

interface CupState {
  cupId: string;
  raceIndex: number;
  cc: CcClass;
  mirror: boolean;
  difficulty: number;
  itemSet: ItemSet;
  aiChars: CharacterDef[];
  points: Map<string, number>;
  playerGrid: number;
  gained: Map<string, number>;
}

interface PaneRect { x: number; y: number; w: number; h: number; }

const AI_PARTS_TEMPLATE: VehicleParts[] = [
  { body: 'kart', wheels: 'standard', glider: 'superWing' },
  { body: 'moto', wheels: 'standard', glider: 'superWing' },
  { body: 'offroad', wheels: 'monster', glider: 'parachute' },
  { body: 'bolide', wheels: 'slick', glider: 'batWing' },
  { body: 'kart', wheels: 'small', glider: 'parachute' },
  { body: 'moto', wheels: 'small', glider: 'batWing' },
];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Game {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private im = new InputManager();
  private save = new SaveManager();
  private envMap: THREE.Texture;
  private audio = new SoundSynthesizer();
  private hudLayer: HTMLElement;
  private huds: HUD[] = [];
  private menus: Menus;

  private state: State = 'menu';
  private race: Race | null = null;
  private config: RaceConfig | null = null;
  private playerCharId = 'mario';
  private playerParts: VehicleParts = defaultParts();
  private cup: CupState | null = null;

  private rumbleAcc = 0;

  // sfondo menu
  private menuScene = new THREE.Scene();
  private menuCamera: THREE.PerspectiveCamera;
  private menuTrack: Track;
  private menuCenter = new THREE.Vector3();

  // garage 3D
  private garageScene = new THREE.Scene();
  private garageCamera: THREE.PerspectiveCamera;
  private garagePivot = new THREE.Group();
  private garageModel: THREE.Object3D | null = null;
  private garageKey = '';
  private menuRenderDirty = true;
  private garageRenderDirty = true;
  private resultsRenderDirty = true;

  private lastTime = performance.now();
  private disposed = false;
  // risoluzione dinamica: basePR = pixel ratio sicuro, renderScale cala se il frame rate scende
  private basePR = 1;
  private renderScale = 1;
  private perfTime = 0;
  private perfFrames = 0;
  private perfCooldown = 3;
  private perfRecovery = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.basePR = this.computeBasePR();
    renderer.setPixelRatio(this.basePR);
    renderer.setSize(window.innerWidth, window.innerHeight);
    // pipeline MK8: ACES + exposure 1.2 + ombre morbide PCFSoft
    configureRenderer(renderer);
    this.renderer = renderer;
    // environment map HDRI-like (cielo azzurro + sole caldo) via PMREMGenerator
    this.envMap = createEnvironmentMap(renderer);

    this.im.attach();

    // layer HUD (sotto le schermate menu)
    const hudLayer = document.createElement('div');
    hudLayer.className = 'hud-layer';
    uiRoot.appendChild(hudLayer);
    this.hudLayer = hudLayer;

    const callbacks: MenuCallbacks = {
      onStart: (config, charId, parts) => this.onStart(config, charId, parts),
      onPreviewChange: (charId, parts) => this.updateGarage(charId, parts),
      onResume: () => this.resume(),
      onRestart: () => this.restartRace(),
      onMenu: () => this.quitToMenu(),
      onNextRace: () => this.nextCupRace(),
      onReplayCup: () => this.replayCup(),
      onReplayRace: () => this.restartRace(),
      onToggleAudio: () => this.audio.toggleMute(),
      isMuted: () => this.audio.isMuted,
      onEnterSetup: () => this.setState('setup'),
      onLeaveSetup: () => { if (this.state === 'setup') this.setState('menu'); },
      onOpenControls: (from) => { if (from === 'pause') this.setState('controls'); },
      onCloseControls: (from) => {
        if (from === 'pause') {
          this.setState('paused');
          this.menus.showPause();
        } else {
          this.setState('menu');
          this.menus.showMain();
        }
      },
      onStartLocal: (config, players) => this.onStartLocal(config, players),
    };
    this.menus = new Menus(uiRoot, callbacks, this.im, this.save);
    this.im.onPadsChanged = () => {
      this.menus.refreshPadIndicators();
    };

    // ---- scena menu ----
    this.menuScene.background = new THREE.Color(0x5db8ff);
    this.menuScene.environment = this.envMap;
    this.menuScene.environmentIntensity = 0.95;
    this.menuScene.fog = new THREE.Fog(0x9fd4ff, 120, 360);
    this.menuScene.add(new THREE.HemisphereLight(0xdfefff, 0x3e7a3a, 0.75));
    const msun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    msun.position.set(60, 110, 40);
    msun.castShadow = false;
    msun.shadow.camera.near = 1;
    msun.shadow.camera.far = 280;
    msun.shadow.camera.left = -55;
    msun.shadow.camera.right = 55;
    msun.shadow.camera.top = 55;
    msun.shadow.camera.bottom = -55;
    msun.shadow.bias = -0.0004;
    msun.shadow.normalBias = 0.04;
    this.menuScene.add(msun);
    this.menuScene.add(msun.target);
    this.menuTrack = new Track(TRACK_MARIO);
    msun.target.position.copy(this.menuTrack.posAt(0, 0));
    this.menuScene.add(this.menuTrack.group);
    const startPos = this.menuTrack.posAt(0, 0);
    this.menuCenter.copy(startPos);
    const showcase = ['mario', 'peach', 'yoshi', 'bowser'];
    showcase.forEach((charId, i) => {
      const c = getCharacter(charId);
      const v = buildKartVisual(c, { body: i % 2 === 0 ? 'kart' : 'moto', wheels: 'standard', glider: 'superWing' });
      const sGrid = this.menuTrack.wrapS(-(7 + Math.floor(i / 2) * 5.4) / this.menuTrack.length);
      const p = this.menuTrack.posAt(sGrid, i % 2 === 0 ? -2.4 : 2.4);
      v.root.position.copy(p);
      const fr = this.menuTrack.frameAt(sGrid);
      v.root.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
      this.menuScene.add(v.root);
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(1.7, 16).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }),
      );
      shadow.position.set(p.x, p.y + 0.06, p.z);
      this.menuScene.add(shadow);
    });
    this.menuCamera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 900);
    this.menuCamera.position.set(startPos.x + 10, startPos.y + 8.5, startPos.z + 20);
    this.menuCamera.lookAt(startPos.x, startPos.y + 1.4, startPos.z);

    // ---- scena garage ----
    this.garageScene.background = new THREE.Color(0x121638);
    this.garageScene.environment = this.envMap;
    this.garageScene.environmentIntensity = 1.1;
    const ghemi = new THREE.HemisphereLight(0xffffff, 0x334488, 0.9);
    this.garageScene.add(ghemi);
    const gdir = new THREE.DirectionalLight(0xfff2dd, 2.4);
    gdir.position.set(5, 9, 7);
    this.garageScene.add(gdir);
    const rim = new THREE.DirectionalLight(0x66aaff, 1.6);
    rim.position.set(-6, 4, -5);
    this.garageScene.add(rim);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.8, 0.25, 40),
      new THREE.MeshStandardMaterial({ color: 0x2a3170, roughness: 0.5, metalness: 0.3 }),
    );
    disc.position.y = -0.13;
    this.garageScene.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.25, 0.07, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0x4fd8ff }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    this.garageScene.add(ring);
    this.garageScene.add(this.garagePivot);
    this.garageCamera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 100);
    this.garageCamera.position.set(0, 1.95, 7.4);
    this.garageCamera.lookAt(0, 1.05, 0);

    // eventi globali
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('pointerdown', () => this.audio.unlock(), { passive: true });

    // profilo salvato
    const profile = this.menus.sel;
    this.playerCharId = profile.charId;
    this.playerParts = { ...profile.parts };

    this.menus.showMain();
    this.state = 'menu';
    document.body.dataset.ready = '1';

    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------
  // INPUT GLOBALE (tasti funzione)
  // ------------------------------------------------------------------
  private onKeyDown(e: KeyboardEvent): void {
    this.audio.unlock();
    if (e.code === 'KeyM') {
      this.audio.toggleMute();
      if (this.race && (this.state === 'race' || this.state === 'paused')) {
        this.huds.forEach((h) => h.showMessage(this.audio.isMuted ? 'AUDIO OFF' : 'AUDIO ON', '#ffffff', 0.8));
      }
    }
    if (e.code === 'KeyR' && this.state === 'race' && this.race) {
      for (const k of this.race.localHumans) {
        if (k.finished || k.eliminated || k.respawnTimer > 0) continue;
        let s = k.s;
        if (this.race.track.isGap(s) || this.race.track.rampAt(s, 0).feature) s = k.lastSafeS;
        k.resetToTrack(this.race.track, s, 0, false);
        k.invuln = 1.0;
      }
      this.audio.sfx('respawn');
      this.huds.forEach((h) => h.showMessage('RESET IN PISTA', '#ffffff', 0.8));
    }
  }

  /** Pixel ratio massimo: DPR fino a 1x e tetto di ~1.8 megapixel interni. */
  private computeBasePR(): number {
    const dpr = window.devicePixelRatio || 1;
    const pixels = Math.max(1, window.innerWidth * window.innerHeight);
    return Math.min(dpr, 1, Math.sqrt(1.8e6 / pixels));
  }

  private applyRenderResolution(): void {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.basePR * this.renderScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
  }

  private onResize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.basePR = this.computeBasePR();
    this.applyRenderResolution();
    const aspect = w / h;
    this.menuCamera.aspect = aspect;
    this.menuCamera.updateProjectionMatrix();
    this.garageCamera.aspect = aspect;
    this.garageCamera.updateProjectionMatrix();
    this.menuRenderDirty = true;
    this.garageRenderDirty = true;
  }

  private setState(next: State): void {
    if (this.state === next) return;
    this.state = next;
    if (next === 'menu') this.menuRenderDirty = true;
    if (next === 'setup') this.garageRenderDirty = true;
    if (next === 'results') this.resultsRenderDirty = true;
  }

  // ------------------------------------------------------------------
  // HUD MULTIPLI (split-screen)
  // ------------------------------------------------------------------
  private paneRects(n: number): PaneRect[] {
    if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
    if (n === 2) return [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }];
    return [
      { x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ];
  }

  private setupHuds(count: number): void {
    this.huds.forEach((h) => h.el.remove());
    this.huds = [];
    this.hudLayer.innerHTML = '';
    const rects = this.paneRects(count);
    for (let i = 0; i < count; i++) {
      const r = rects[i];
      const pane = document.createElement('div');
      pane.className = 'hud-pane' + (count > 1 ? ' multi' : '');
      pane.style.left = `${r.x * 100}%`;
      pane.style.top = `${r.y * 100}%`;
      pane.style.width = `${r.w * 100}%`;
      pane.style.height = `${r.h * 100}%`;
      this.hudLayer.appendChild(pane);
      const hud = new HUD(pane, i);
      if (count > 1) hud.setLabel(`GIOCATORE ${i + 1}`);
      this.huds.push(hud);
    }
  }

  private showHuds(): void {
    this.huds.forEach((h) => h.show());
  }

  private hideHuds(): void {
    this.huds.forEach((h) => h.hide());
  }

  // ------------------------------------------------------------------
  // AVVIO GARE
  // ------------------------------------------------------------------
  private onStart(config: RaceConfig, charId: string, parts: VehicleParts): void {
    this.audio.unlock();
    this.playerCharId = charId;
    this.playerParts = { ...parts };
    if (config.mode === 'gp') this.initCup(config);
    else this.cup = null;
    this.startSingleRace(config);
  }

  private initCup(config: RaceConfig): void {
    const cupDef = CUPS.find((c) => c.id === config.cupId) ?? CUPS[0];
    const playerChar = getCharacter(this.playerCharId);
    const pool = ROSTER.filter((c) => c.id !== playerChar.id);
    const aiChars = shuffle(pool).slice(0, 11);
    const points = new Map<string, number>();
    points.set(playerChar.name, 0);
    for (const c of aiChars) points.set(c.name, 0);
    this.cup = {
      cupId: cupDef.id, raceIndex: 0, cc: config.cc, mirror: config.mirror,
      difficulty: config.difficulty, itemSet: 'all', aiChars, points, playerGrid: 11, gained: new Map(),
    };
  }

  private buildAiChars(exclude: string[], count: number): CharacterDef[] {
    const ex = new Set(exclude);
    const pool = shuffle(ROSTER.filter((c) => !ex.has(c.id)));
    const out: CharacterDef[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) out.push(pool[i % pool.length]);
    return out;
  }

  private startSingleRace(config: RaceConfig): void {
    const playerChar = getCharacter(this.playerCharId);
    const playerParts = { ...this.playerParts };
    let aiChars: CharacterDef[];
    let trackId = config.trackId;
    let playerGrid = config.mode === 'timetrial' || config.mode === 'freeroam' ? 0 : 11;
    if (config.mode === 'gp' && this.cup) {
      const cupDef = CUPS.find((c) => c.id === this.cup!.cupId) ?? CUPS[0];
      trackId = cupDef.tracks[this.cup.raceIndex];
      aiChars = this.cup.aiChars;
      playerGrid = this.cup.playerGrid;
    } else if (config.mode === 'freeroam') {
      aiChars = [];
      playerGrid = 0;
    } else {
      const count = config.mode === 'timetrial' ? 0 : 11;
      aiChars = this.buildAiChars([playerChar.id], count);
    }
    const players: RacePlayerOpts[] = [{
      char: playerChar, parts: playerParts, device: 'keyboard', gridIndex: playerGrid, name: playerChar.name,
    }];
    this.startRaceInternal({ ...config, trackId }, { players, aiChars });
  }

  private onStartLocal(config: RaceConfig, playersCfg: LocalPlayerConfig[]): void {
    this.audio.unlock();
    this.cup = null;
    const players: RacePlayerOpts[] = playersCfg.map((pl, idx) => ({
      char: getCharacter(pl.charId), parts: { ...pl.parts }, device: pl.device,
      gridIndex: Math.max(0, 11 - idx), name: pl.name ?? `G${idx + 1} ${getCharacter(pl.charId).name}`,
    }));
    const aiChars = this.buildAiChars(playersCfg.map((p) => p.charId), Math.max(0, 12 - playersCfg.length));
    this.playerCharId = playersCfg[0].charId;
    this.playerParts = { ...playersCfg[0].parts };
    this.startRaceInternal({ ...config, localPlayers: playersCfg.map((p) => ({ ...p })) }, { players, aiChars });
  }

  private startRaceInternal(
    config: RaceConfig,
    opts: { players: RacePlayerOpts[]; aiChars: CharacterDef[] },
  ): void {
    if (this.race) {
      this.race.dispose();
      this.race = null;
    }
    this.menus.hide();
    this.im.reset();
    this.setState('race');
    this.config = { ...config };
    this.rumbleAcc = 0;
    this.setupHuds(Math.max(1, opts.players.length));
    this.showHuds();

    let trackId = config.trackId;
    if (config.mode === 'battle') trackId = 'arena_battaglia';
    if (config.mode === 'freeroam') trackId = 'isola_free_roam';
    if (config.mode === 'gp' && this.cup) {
      const cupDef = CUPS.find((c) => c.id === this.cup!.cupId) ?? CUPS[0];
      trackId = cupDef.tracks[this.cup.raceIndex];
    }
    if (config.mode === 'vs' || config.mode === 'gp' || config.mode === 'timetrial') {
      const def = getTrackDef(trackId);
      const msg = `${def.name} · ${CC_NAMES[config.cc + (config.mirror ? 'm' : '')]}${config.mirror ? ' ◀▶' : ''}`;
      this.huds.forEach((h) => h.showMessage(msg, '#ffffff', 2.0));
    }

    this.race = new Race({
      config: { ...config, trackId },
      players: opts.players,
      aiChars: opts.aiChars,
      audio: this.audio,
      inputManager: this.im,
      envMap: this.envMap,
      events: {
        onCountdown: (t) => this.huds.forEach((h) => h.setCountdown(t)),
        onMessage: (t, c, d) => this.huds.forEach((h) => h.showMessage(t, c, d)),
        onFinish: (res) => this.onRaceFinish(res),
        onPlayerHit: (kart) => {
          const h = kart.localIndex >= 0 ? this.huds[kart.localIndex] : null;
          if (h) h.onPlayerHit();
          else this.huds.forEach((x) => x.onPlayerHit());
        },
        onRumble: (kart, kind, strength) => this.rumbleKart(kart, kind, strength),
        onCoin: (_kart, amount) => {
          this.save.addCoins(amount);
        },
      },
    });
    this.lastTime = performance.now();
  }

  private onRaceFinish(results: RaceResultEntry[]): void {
    this.handleFinish(results);
  }

  // ------------------------------------------------------------------
  // RUMBLE / VIBRAZIONE
  // ------------------------------------------------------------------
  private firstConnectedPad(): DeviceId | null {
    for (let s = 0; s < 4; s++) if (this.im.padStatus[s]?.connected) return `pad${s}` as DeviceId;
    return null;
  }

  private deviceForKart(kart: Kart): DeviceId | null {
    if (kart.device !== 'keyboard') return kart.device as DeviceId;
    // tastiera: in single player il pad collegato è il tuo controller
    if (this.race && this.race.localHumans.length === 1) return this.firstConnectedPad();
    return null;
  }

  private rumbleKart(kart: Kart, kind: RumbleKind, strength: number): void {
    const dev = this.deviceForKart(kart);
    if (!dev) return;
    const s = Math.max(0, Math.min(1, strength));
    switch (kind) {
      case 'hit': this.im.rumble(dev, 0.9 * s, 0.8 * s, 240); break;
      case 'land': this.im.rumble(dev, 0.45 * s, 0.6 * s, 150); break;
      case 'drift': this.im.rumble(dev, 0.05 * s, 0.7 * s, 110); break;
      case 'boost': this.im.rumble(dev, 0.35 * s, 0.7 * s, 180); break;
    }
  }

  private updateContinuousRumble(dt: number): void {
    this.rumbleAcc -= dt;
    if (this.rumbleAcc > 0) return;
    this.rumbleAcc = 0.085;
    if (!this.race || !this.im.config.vibration) return;
    for (const k of this.race.localHumans) {
      if (k.finished || k.eliminated) continue;
      const dev = this.deviceForKart(k);
      if (!dev) continue;
      const speed = Math.abs(k.speed);
      if (k.offroad && speed > 6) {
        this.im.rumble(dev, 0.22, 0.45, 95);
      } else if (k.drifting.active && k.grounded) {
        this.im.rumble(dev, 0.04, 0.22, 80);
      }
    }
  }

  private restartRace(): void {
    if (!this.config) return;
    const config = { ...this.config };
    if (config.mode === 'gp' && this.cup) {
      this.startSingleRace({ ...config, trackId: CUPS.find((c) => c.id === this.cup!.cupId)?.tracks[this.cup.raceIndex] ?? config.trackId });
    } else if (config.localPlayers && config.localPlayers.length > 0) {
      this.onStartLocal(config, config.localPlayers);
    } else {
      this.startSingleRace(config);
    }
  }

  private replayCup(): void {
    if (!this.cup) return;
    const cupDef = CUPS.find((c) => c.id === this.cup!.cupId) ?? CUPS[0];
    this.cup.raceIndex = 0;
    this.cup.gained = new Map();
    for (const key of this.cup.points.keys()) this.cup.points.set(key, 0);
    this.startSingleRace({
      mode: 'gp', trackId: cupDef.tracks[0], laps: 3, cc: this.cup.cc, mirror: this.cup.mirror,
      difficulty: this.cup.difficulty, itemSet: 'all', cupId: cupDef.id,
    });
  }

  private nextCupRace(): void {
    if (!this.cup) return;
    const cupDef = CUPS.find((c) => c.id === this.cup!.cupId) ?? CUPS[0];
    this.cup.raceIndex++;
    if (this.cup.raceIndex >= cupDef.tracks.length) {
      this.showFinalPodium();
      return;
    }
    this.cup.playerGrid = Math.max(3, 11 - this.cup.raceIndex * 2);
    this.startSingleRace({
      mode: 'gp', trackId: cupDef.tracks[this.cup.raceIndex], laps: 3, cc: this.cup.cc, mirror: this.cup.mirror,
      difficulty: this.cup.difficulty, itemSet: 'all', cupId: cupDef.id,
    });
  }

  // ------------------------------------------------------------------
  // FINE GARA / RISULTATI
  // ------------------------------------------------------------------
  private ccKeyOf(cc: CcClass, mirror: boolean): string {
    return `${cc}${mirror ? 'm' : ''}`;
  }

  private refreshUnlockNotice(): void {
    this.save.flush();
    const unlocks = this.save.consumePendingUnlocks();
    this.menus.unlockNotice = unlocks.map((u) => `${u.name} (${u.coins} 🪙)`);
  }

  private sortedStandings(): StandingsRow[] {
    const cup = this.cup!;
    const rows: StandingsRow[] = [];
    const playerName = getCharacter(this.playerCharId).name;
    for (const [name, points] of cup.points.entries()) {
      rows.push({ name, isPlayer: name === playerName, points, gained: cup.gained.get(name) ?? 0 });
    }
    const order = new Map<string, number>();
    if (this.race) {
      for (const k of this.race.karts) order.set(k.name, k.rank);
    }
    rows.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.gained !== a.gained) return b.gained - a.gained;
      return (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99);
    });
    return rows;
  }

  private handleFinish(results: RaceResultEntry[]): void {
    const config = this.config;
    if (!config) return;
    this.setState('results');
    this.hideHuds();
    this.huds.forEach((h) => h.setCountdown(null));
    const mode = config.mode;
    this.refreshUnlockNotice();

    if (mode === 'gp' && this.cup) {
      const cupDef = CUPS.find((c) => c.id === this.cup!.cupId) ?? CUPS[0];
      this.cup.gained = new Map();
      for (const r of results) {
        const pts = GP_POINTS[Math.min(GP_POINTS.length - 1, r.rank - 1)] ?? 0;
        this.cup.points.set(r.name, (this.cup.points.get(r.name) ?? 0) + pts);
        this.cup.gained.set(r.name, pts);
      }
      const rows = this.sortedStandings();
      if (this.cup.raceIndex >= cupDef.tracks.length - 1) {
        this.showFinalPodium();
      } else {
        const nextTrack = cupDef.tracks[this.cup.raceIndex + 1];
        this.menus.showStandings(this.cup.cupId, this.cup.raceIndex, rows, nextTrack);
      }
    } else if (mode === 'timetrial' && this.race) {
      const trackDef = getTrackDef(this.race.track.def.id);
      const p = results.find((r) => r.isPlayer);
      const total = p && p.time > 0 ? p.time : this.race.player.finishTime;
      const bestLap = this.race.player.bestLap;
      const ccKey = this.ccKeyOf(config.cc, config.mirror);
      if (total > 0) this.save.recordTime(trackDef.id, ccKey, config.mirror, 'total', total);
      if (bestLap > 0 && isFinite(bestLap)) this.save.recordTime(trackDef.id, ccKey, config.mirror, 'lap', bestLap);
      this.menus.showTimeTrialResults(results, {
        trackName: trackDef.name,
        ccLabel: CC_NAMES[config.cc + (config.mirror ? 'm' : '')],
        total,
        bestLap,
        newRecord: this.race.ttNewRecord,
        newLapRecord: this.race.ttNewLapRecord,
        ghostPrev: this.race.ttGhostPrev,
        storedBestLap: this.race.ttBestLapStored,
      });
    } else if (mode === 'battle') {
      this.menus.showBattleResults(results, config);
    } else if (mode === 'vs') {
      this.menus.showResults(results, config, getTrackDef(this.race?.track.def.id ?? config.trackId).name);
    }
  }

  private showFinalPodium(): void {
    if (!this.cup) return;
    this.setState('results');
    this.hideHuds();
    this.refreshUnlockNotice();
    const rows = this.sortedStandings();
    const playerRow = rows.find((r) => r.isPlayer);
    let medal: Medal | undefined;
    if (playerRow) {
      const rank = rows.indexOf(playerRow) + 1;
      if (rank === 1) medal = 'gold';
      else if (rank === 2) medal = 'silver';
      else if (rank === 3) medal = 'bronze';
      if (medal) {
        const ccKey = this.ccKeyOf(this.cup.cc, this.cup.mirror);
        this.save.recordTrophy(ccKey, this.cup.cupId, medal);
      }
    }
    this.menus.showFinalPodium(this.cup.cupId, rows, medal);
  }

  private pause(): void {
    if (this.state !== 'race') return;
    this.setState('paused');
    this.im.reset();
    this.audio.setEngine(false, 0, 0, 'kart');
    this.menus.showPause();
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.setState('race');
    this.menus.hide();
    this.im.reset();
    this.lastTime = performance.now();
  }

  private quitToMenu(): void {
    if (this.race) {
      this.race.dispose();
      this.race = null;
    }
    this.hideHuds();
    this.setState('menu');
    this.cup = null;
    this.im.reset();
    this.audio.setMusic(false);
    this.audio.setEngine(false, 0, 0, 'kart');
    this.refreshUnlockNotice();
    this.menus.showMain();
  }

  // ------------------------------------------------------------------
  // GARAGE
  // ------------------------------------------------------------------
  private updateGarage(charId: string, parts: VehicleParts): void {
    const key = `${charId}|${parts.body}|${parts.wheels}|${parts.glider}`;
    if (key === this.garageKey && this.garageModel) return;
    this.garageKey = key;
    if (this.garageModel) this.garagePivot.remove(this.garageModel);
    const visual = buildKartVisual(getCharacter(charId), parts);
    visual.root.scale.setScalar(1.22);
    visual.root.position.y = 0.02;
    this.garagePivot.add(visual.root);
    this.garageModel = visual.root;
    this.garageRenderDirty = true;
  }

  // ------------------------------------------------------------------
  // RENDERING MULTI-VIEWPORT
  // ------------------------------------------------------------------
  private renderRace(race: Race): void {
    const W = window.innerWidth, H = window.innerHeight;
    const n = Math.max(1, race.cameras.length);
    if (n === 1) {
      const cam = race.cameras[0] ?? race.camera;
      cam.aspect = W / Math.max(1, H);
      cam.updateProjectionMatrix();
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, W, H);
      this.renderer.render(race.scene, cam);
      return;
    }
    const rects = this.paneRects(n);
    this.renderer.setScissorTest(true);
    for (let i = 0; i < n; i++) {
      const r = rects[i];
      const x = Math.round(r.x * W);
      const w = Math.round(r.w * W);
      const y = Math.round((1 - r.y - r.h) * H);
      const h = Math.round(r.h * H);
      this.renderer.setViewport(x, y, w, h);
      this.renderer.setScissor(x, y, w, h);
      const cam = race.cameras[i] ?? race.camera;
      cam.aspect = w / Math.max(1, h);
      cam.updateProjectionMatrix();
      this.renderer.render(race.scene, cam);
    }
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, W, H);
  }

  private pausePressed(): boolean {
    if (this.im.wasPressed('keyboard', 'pause')) return true;
    for (let s = 0; s < 4; s++) {
      if (this.im.padStatus[s]?.connected && this.im.wasPressed(`pad${s}` as DeviceId, 'pause')) return true;
    }
    return false;
  }

  // ------------------------------------------------------------------
  // FRAME LOOP
  // ------------------------------------------------------------------
  private frame(): void {
    if (this.disposed) return;
    const now = performance.now();
    if (document.hidden) {
      this.lastTime = now;
      this.im.update();
      this.im.endFrame();
      return;
    }
    const rawDt = (now - this.lastTime) / 1000;
    let dt = rawDt;
    this.lastTime = now;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;

    this.im.update();

    // risoluzione adattiva: se in gara il frame scende sotto ~48 FPS, cala la risoluzione interna
    if (this.state === 'race' && this.race) {
      if (rawDt > 0 && rawDt < 0.6) {
        this.perfTime += rawDt;
        this.perfFrames++;
        if (this.perfCooldown > 0) this.perfCooldown -= rawDt;
        if (this.perfFrames >= 30) {
          const avg = this.perfTime / this.perfFrames;
          this.perfTime = 0;
          this.perfFrames = 0;
          if (this.perfCooldown <= 0 && avg > 1 / 50 && this.renderScale > 0.46) {
            this.renderScale = Math.max(0.45, this.renderScale - (avg > 1 / 30 ? 0.14 : 0.08));
            this.perfCooldown = 2.5;
            this.perfRecovery = 0;
            this.applyRenderResolution();
          } else if (avg < 1 / 62 && this.renderScale < 1) {
            this.perfRecovery += avg * 30;
            if (this.perfRecovery >= 8) {
              this.renderScale = Math.min(1, this.renderScale + 0.05);
              this.perfRecovery = 0;
              this.perfCooldown = 1;
              this.applyRenderResolution();
            }
          } else {
            this.perfRecovery = 0;
          }
        }
      } else {
        this.perfTime = 0;
        this.perfFrames = 0;
      }
    }

    // navigazione UI con controller (solo fuori dalla gara)
    if (this.state !== 'race') {
      this.menus.handleNav(this.im.pollUiNav(dt));
    }

    if (this.state === 'race' && this.race) {
      if (this.pausePressed()) {
        this.pause();
      }
    } else if (this.state === 'paused') {
      if (this.pausePressed()) this.resume();
    }

    if (this.race && this.state === 'race') {
      this.race.update(dt);
      this.huds.forEach((h, i) => h.update(this.race!, dt, i));
      this.updateContinuousRumble(dt);
      this.renderRace(this.race);
    } else if (this.race && this.state === 'results') {
      if (this.resultsRenderDirty) {
        this.renderRace(this.race);
        this.resultsRenderDirty = false;
      }
    } else if (this.race && (this.state === 'paused' || this.state === 'controls')) {
      // in pausa il canvas mantiene l'ultimo frame: nessun ridisegno inutile
    } else if (this.state === 'setup') {
      if (this.garageRenderDirty) {
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        this.garageCamera.aspect = window.innerWidth / window.innerHeight;
        this.garageCamera.updateProjectionMatrix();
        this.renderer.render(this.garageScene, this.garageCamera);
        this.garageRenderDirty = false;
      }
    } else {
      if (this.menuRenderDirty) {
        this.menuCamera.aspect = window.innerWidth / window.innerHeight;
        this.menuCamera.updateProjectionMatrix();
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
        this.renderer.render(this.menuScene, this.menuCamera);
        this.menuRenderDirty = false;
      }
    }
    this.audio.update();
    this.im.endFrame();
  }

  /** hook per debug / test */
  get debug(): {
    state: string; race: Race | null; config: RaceConfig | null; cup: CupState | null;
    save: SaveManager; menus: Menus; im: InputManager; huds: HUD[];
  } {
    return {
      state: this.state, race: this.race, config: this.config, cup: this.cup,
      save: this.save, menus: this.menus, im: this.im, huds: this.huds,
    };
  }

  /** Avanza la simulazione senza rendering (usato dai test automatici). */
  debugAdvance(seconds: number, step = 1 / 60): void {
    if (!this.race) return;
    const steps = Math.min(60 * 600, Math.round(seconds / step));
    for (let i = 0; i < steps; i++) {
      if (this.state !== 'race') break;
      this.im.update();
      this.race.update(step);
      this.im.endFrame();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.race?.dispose();
    this.renderer.dispose();
  }
}

export function isMutedLabel(game: Game): string {
  return DIFFICULTY_NAMES[0] + (game ? '' : '');
}
