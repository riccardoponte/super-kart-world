import type { BodyId, CharacterDef, GliderId, Stats, VehicleParts, WheelId } from '../core/types';

export interface PartMods {
  speed: number;
  accel: number;
  handling: number;
  weight: number;
  miniTurbo: number;
  offroad: number;
}

export interface BodyDef {
  id: BodyId;
  name: string;
  desc: string;
  mods: PartMods;
  driftTurnMul: number;
  gripMul: number;
  lean: boolean;
  wheelBase: number;
  offroadResist: number;
}

export interface WheelDef {
  id: WheelId;
  name: string;
  desc: string;
  mods: PartMods;
  radius: number;
  slick: boolean;
}

export interface GliderDef {
  id: GliderId;
  name: string;
  desc: string;
  mods: PartMods;
  descentMul: number;
  glideSpeedMul: number;
}

export const ZERO_MODS: PartMods = {
  speed: 0, accel: 0, handling: 0, weight: 0, miniTurbo: 0, offroad: 0,
};

export const BODIES: BodyDef[] = [
  {
    id: 'kart', name: 'Kart Standard', desc: 'Equilibrato in ogni situazione.',
    mods: { ...ZERO_MODS },
    driftTurnMul: 1, gripMul: 1, lean: false, wheelBase: 1.5, offroadResist: 0,
  },
  {
    id: 'moto', name: 'Moto Sportiva', desc: 'Piega in curva con drift stretto.',
    mods: { speed: 0, accel: 0.5, handling: 1, weight: 0, miniTurbo: 0.5, offroad: 0 },
    driftTurnMul: 1.28, gripMul: 1.05, lean: true, wheelBase: 1.6, offroadResist: 0,
  },
  {
    id: 'offroad', name: 'Fuoristrada', desc: 'Riduce il malus fuori pista.',
    mods: { speed: -0.3, accel: 0.5, handling: -0.5, weight: 0.5, miniTurbo: 0, offroad: 3 },
    driftTurnMul: 0.95, gripMul: 1.05, lean: false, wheelBase: 1.45, offroadResist: 0.18,
  },
  {
    id: 'bolide', name: 'Bolide Turbo', desc: 'Alta velocità, bassa aderenza.',
    mods: { speed: 1.5, accel: -0.3, handling: -1.5, weight: 0, miniTurbo: 0, offroad: -1 },
    driftTurnMul: 0.9, gripMul: 0.78, lean: false, wheelBase: 1.6, offroadResist: -0.05,
  },
];

export const WHEELS: WheelDef[] = [
  {
    id: 'standard', name: 'Standard', desc: 'Ruote affidabili.',
    mods: { ...ZERO_MODS }, radius: 0.42, slick: false,
  },
  {
    id: 'monster', name: 'Ruote Monster', desc: 'Ottime su sterrato e sabbia.',
    mods: { speed: -0.5, accel: -0.5, handling: -0.2, weight: 0.5, miniTurbo: 0, offroad: 3 },
    radius: 0.62, slick: false,
  },
  {
    id: 'slick', name: 'Ruote Slick', desc: 'Velocissime sull\'asfalto, scivolose altrove.',
    mods: { speed: 1.5, accel: 0, handling: -0.3, weight: 0, miniTurbo: 0, offroad: -2 },
    radius: 0.4, slick: true,
  },
  {
    id: 'small', name: 'Ruote Piccole', desc: 'Massima accelerazione.',
    mods: { speed: -0.5, accel: 1.5, handling: 0.3, weight: 0, miniTurbo: 0.3, offroad: 0 },
    radius: 0.33, slick: false,
  },
];

export const GLIDERS: GliderDef[] = [
  {
    id: 'superWing', name: 'Super Ala', desc: 'Planata stabile e maneggevole.',
    mods: { speed: 0.3, accel: 0, handling: 0.5, weight: 0, miniTurbo: 0, offroad: 0 },
    descentMul: 1.0, glideSpeedMul: 1.0,
  },
  {
    id: 'parachute', name: 'Ala Paracadute', desc: 'Discesa lenta e dolce.',
    mods: { speed: 0, accel: 0.5, handling: 0.3, weight: 0, miniTurbo: 0, offroad: 0 },
    descentMul: 0.72, glideSpeedMul: 0.95,
  },
  {
    id: 'batWing', name: 'Ala Pipistrello', desc: 'Più veloce, planata decisa.',
    mods: { speed: 1, accel: 0, handling: -0.5, weight: 0, miniTurbo: 0.5, offroad: 0 },
    descentMul: 1.12, glideSpeedMul: 1.08,
  },
];

export function getBody(id: BodyId): BodyDef {
  return BODIES.find((b) => b.id === id) ?? BODIES[0];
}
export function getWheels(id: WheelId): WheelDef {
  return WHEELS.find((w) => w.id === id) ?? WHEELS[0];
}
export function getGlider(id: GliderId): GliderDef {
  return GLIDERS.find((g) => g.id === id) ?? GLIDERS[0];
}

function c10(v: number): number {
  return Math.max(1, Math.min(10, Math.round(v * 10) / 10));
}

export function combineStats(char: CharacterDef, parts: VehicleParts): Stats {
  const b = getBody(parts.body);
  const w = getWheels(parts.wheels);
  const g = getGlider(parts.glider);
  const mods = [b.mods, w.mods, g.mods];
  const out: Stats = { ...char.stats };
  const keys: (keyof Stats)[] = ['speed', 'accel', 'handling', 'weight', 'miniTurbo', 'offroad'];
  for (const k of keys) {
    for (const m of mods) out[k] += m[k];
    out[k] = c10(out[k]);
  }
  return out;
}

export function defaultParts(): VehicleParts {
  return { body: 'kart', wheels: 'standard', glider: 'superWing' };
}
