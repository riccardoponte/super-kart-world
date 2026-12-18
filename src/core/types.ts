export type WeightClass = 0 | 1 | 2 | 3 | 4 | 5;

export interface Stats {
  speed: number;
  accel: number;
  handling: number;
  weight: number;
  miniTurbo: number;
  offroad: number;
}

export type HatType =
  | 'cap'
  | 'crown'
  | 'mushroomCap'
  | 'mask'
  | 'ears'
  | 'spikes'
  | 'bow'
  | 'clown'
  | 'helmet'
  | 'none';

export interface CharacterLook {
  skin: number;
  primary: number;
  secondary: number;
  hair: number;
  hatColor: number;
  hat: HatType;
  feature: 'mustache' | 'shell' | 'dino' | 'mask' | 'ghost' | 'fur' | 'inkling' | 'beak' | 'normal';
  scale: number;
  special?:
    | 'baby'
    | 'dryBones'
    | 'toad'
    | 'toadette'
    | 'koopa'
    | 'yoshi'
    | 'birdo'
    | 'tanooki'
    | 'inkling'
    | 'boo'
    | 'link'
    | 'bowser'
    | 'wario'
    | 'dk'
    | 'clownCar'
    | 'kirby'
    | 'zelda';
}

export interface CharacterDef {
  id: string;
  name: string;
  weightClass: WeightClass;
  stats: Stats;
  look: CharacterLook;
}

export type BodyId = 'kart' | 'moto' | 'offroad' | 'bolide';
export type WheelId = 'standard' | 'monster' | 'slick' | 'small';
export type GliderId = 'superWing' | 'parachute' | 'batWing';

export interface VehicleParts {
  body: BodyId;
  wheels: WheelId;
  glider: GliderId;
}

export type ItemKind =
  | 'coin'
  | 'banana'
  | 'greenShell'
  | 'redShell'
  | 'blueShell'
  | 'mushroom'
  | 'goldenMushroom'
  | 'star'
  | 'lightning'
  | 'bullet'
  | 'horn'
  | 'bobomb'
  | 'blooper';

export interface ItemStack {
  kind: ItemKind;
  count: number;
}

export type ItemSet = 'all' | 'basic' | 'none';

export type GameMode = 'gp' | 'vs' | 'timetrial' | 'battle' | 'freeroam';

export type CcClass = 50 | 100 | 150 | 200;

export interface RaceConfig {
  mode: GameMode;
  trackId: string;
  laps: number;
  cc: CcClass;
  mirror: boolean;
  difficulty: number; // 0 facile, 1 normale, 2 difficile, 3 esperto
  itemSet: ItemSet;
  cupId?: string;
  /** Giocatori umani (split-screen locale). */
  localPlayers?: LocalPlayerConfig[];
}

export interface KartInput {
  accel: boolean;
  brake: boolean;
  steer: number;
  jumpHeld: boolean;
  jumpPressed: boolean;
  itemHeld: boolean;
  itemPressed: boolean;
  itemReleased: boolean;
  lookBack?: boolean;
}

/** Dispositivo di input di un pilota umano locale. */
export type PlayerDevice = 'keyboard' | 'pad0' | 'pad1' | 'pad2' | 'pad3';

export interface LocalPlayerConfig {
  charId: string;
  parts: VehicleParts;
  device: PlayerDevice;
  name?: string;
}

export interface RaceResultEntry {
  kartId: number;
  name: string;
  isPlayer: boolean;
  rank: number;
  time: number;
  bestLap: number;
  lapTimes: number[];
  eliminated?: boolean;
  balloons?: number;
  points?: number;
}

export const DIFFICULTY_NAMES = ['Facile', 'Normale', 'Difficile', 'Esperto'];
export const CC_NAMES: Record<string, string> = {
  '50': '50cc',
  '100': '100cc',
  '150': '150cc',
  '150m': '150cc Speculare',
  '200': '200cc',
};
