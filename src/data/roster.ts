import type { CharacterDef, CharacterLook, Stats, WeightClass } from '../core/types';

export const WEIGHT_CLASS_NAMES = [
  'Pesi Piuma',
  'Pesi Leggeri',
  'Medio-Leggeri',
  'Pesi Medi',
  'Medio-Pesanti',
  'Pesi Massimi',
];

const CLASS_BASE: Record<WeightClass, Stats> = {
  0: { speed: 3, accel: 9, handling: 8, weight: 2, miniTurbo: 8, offroad: 6 },
  1: { speed: 4, accel: 8, handling: 8, weight: 3, miniTurbo: 9, offroad: 6 },
  2: { speed: 6, accel: 6, handling: 7, weight: 4, miniTurbo: 7, offroad: 5 },
  3: { speed: 7, accel: 5, handling: 6, weight: 5, miniTurbo: 6, offroad: 5 },
  4: { speed: 8, accel: 4, handling: 5, weight: 7, miniTurbo: 5, offroad: 5 },
  5: { speed: 10, accel: 2, handling: 3, weight: 10, miniTurbo: 4, offroad: 4 },
};

function clamp10(v: number): number {
  return Math.max(1, Math.min(10, Math.round(v * 10) / 10));
}

function mk(
  id: string,
  name: string,
  wc: WeightClass,
  mods: Partial<Stats>,
  look: CharacterLook,
): CharacterDef {
  const base = CLASS_BASE[wc];
  const stats: Stats = {
    speed: clamp10(base.speed + (mods.speed ?? 0)),
    accel: clamp10(base.accel + (mods.accel ?? 0)),
    handling: clamp10(base.handling + (mods.handling ?? 0)),
    weight: clamp10(base.weight + (mods.weight ?? 0)),
    miniTurbo: clamp10(base.miniTurbo + (mods.miniTurbo ?? 0)),
    offroad: clamp10(base.offroad + (mods.offroad ?? 0)),
  };
  return { id, name, weightClass: wc, stats, look };
}

export const ROSTER: CharacterDef[] = [
  // 0 — Pesi Piuma
  mk('baby_mario', 'Baby Mario', 0, { handling: -0.2 }, {
    skin: 0xffd1a6, primary: 0xe52521, secondary: 0x2a5bd7, hair: 0x5a3210,
    hatColor: 0xe52521, hat: 'cap', feature: 'mustache', scale: 0.84, special: 'baby',
  }),
  mk('baby_luigi', 'Baby Luigi', 0, { speed: 0.3, handling: -0.3 }, {
    skin: 0xffd1a6, primary: 0x2fa84f, secondary: 0x2a4fb7, hair: 0x5a3210,
    hatColor: 0x2fa84f, hat: 'cap', feature: 'mustache', scale: 0.86, special: 'baby',
  }),
  mk('baby_peach', 'Baby Peach', 0, { handling: 0.4, weight: -0.2 }, {
    skin: 0xffe0c4, primary: 0xffa6cf, secondary: 0xffe066, hair: 0xffe066,
    hatColor: 0xffd94a, hat: 'crown', feature: 'normal', scale: 0.82, special: 'baby',
  }),
  mk('dry_bones', 'Tartosso', 0, { speed: 0.4, accel: -0.4, weight: 0.3 }, {
    skin: 0xe8e4d8, primary: 0x7a5a3a, secondary: 0x3b3b3b, hair: 0xffffff,
    hatColor: 0x222222, hat: 'none', feature: 'ghost', scale: 0.98, special: 'dryBones',
  }),
  // 1 — Pesi Leggeri
  mk('toad', 'Toad', 1, {}, {
    skin: 0xffd9b8, primary: 0xffffff, secondary: 0x2a5bd7, hair: 0x5a3210,
    hatColor: 0xe52521, hat: 'mushroomCap', feature: 'normal', scale: 0.92, special: 'toad',
  }),
  mk('toadette', 'Toadette', 1, { handling: 0.3, speed: -0.2 }, {
    skin: 0xffe0c4, primary: 0xff9ccc, secondary: 0xff6fb5, hair: 0xff6fb5,
    hatColor: 0xff4f9a, hat: 'mushroomCap', feature: 'normal', scale: 0.9, special: 'toadette',
  }),
  mk('koopa', 'Koopa Troopa', 1, { speed: 0.2, handling: -0.2 }, {
    skin: 0xffd93b, primary: 0x2fae4f, secondary: 0xfff3c4, hair: 0xffd93b,
    hatColor: 0x2fae4f, hat: 'none', feature: 'shell', scale: 0.95, special: 'koopa',
  }),
  mk('shy_guy', 'Tipo Timido', 1, { handling: 0.3 }, {
    skin: 0xffd9b8, primary: 0xd7262b, secondary: 0x5a3b22, hair: 0x5a3b22,
    hatColor: 0xd7262b, hat: 'mask', feature: 'mask', scale: 0.98,
  }),
  // 2 — Medio-leggeri
  mk('peach', 'Principessa Peach', 2, { handling: 0.3, speed: -0.2 }, {
    skin: 0xffe0c4, primary: 0xff7fbf, secondary: 0x4fb7e8, hair: 0xffe066,
    hatColor: 0xffd94a, hat: 'crown', feature: 'normal', scale: 1.0,
  }),
  mk('daisy', 'Principessa Daisy', 2, { speed: 0.2, handling: -0.1 }, {
    skin: 0xffd9b8, primary: 0xff9a3c, secondary: 0xfff0a0, hair: 0x8a4b22,
    hatColor: 0xffd94a, hat: 'crown', feature: 'normal', scale: 1.0,
  }),
  mk('yoshi', 'Yoshi', 2, { accel: 0.3, weight: 0.2 }, {
    skin: 0x53d769, primary: 0xffffff, secondary: 0xff4f4f, hair: 0xff4f4f,
    hatColor: 0xff4f4f, hat: 'none', feature: 'dino', scale: 1.02, special: 'yoshi',
  }),
  mk('birdo', 'Strutzi', 2, { speed: 0.2, handling: -0.2 }, {
    skin: 0xff7fbf, primary: 0xff4fa3, secondary: 0xffffff, hair: 0xff4fa3,
    hatColor: 0xd7262b, hat: 'bow', feature: 'beak', scale: 1.03, special: 'birdo',
  }),
  // 3 — Pesi Medi
  mk('mario', 'Mario', 3, {}, {
    skin: 0xffd1a6, primary: 0xe52521, secondary: 0x2a5bd7, hair: 0x4a2a12,
    hatColor: 0xe52521, hat: 'cap', feature: 'mustache', scale: 1.0,
  }),
  mk('luigi', 'Luigi', 3, { speed: 0.2, handling: 0.2 }, {
    skin: 0xffd1a6, primary: 0x2fa84f, secondary: 0x2a4fb7, hair: 0x4a2a12,
    hatColor: 0x2fa84f, hat: 'cap', feature: 'mustache', scale: 1.05,
  }),
  mk('tanooki', 'Tanooki Mario', 3, { offroad: 0.5, handling: 0.2 }, {
    skin: 0xe8b98a, primary: 0x8a5a2b, secondary: 0xd9c27a, hair: 0x5a3210,
    hatColor: 0x8a5a2b, hat: 'ears', feature: 'fur', scale: 1.0, special: 'tanooki',
  }),
  mk('inkling', 'Inkling', 3, { handling: 0.3, weight: -0.2 }, {
    skin: 0xf2c7a5, primary: 0xff8a00, secondary: 0x232323, hair: 0xff8a00,
    hatColor: 0x232323, hat: 'none', feature: 'inkling', scale: 0.98, special: 'inkling',
  }),
  // 4 — Medio-pesanti
  mk('rosalina', 'Rosalinda', 4, { handling: 0.3, weight: -0.3 }, {
    skin: 0xffe6d2, primary: 0x1fb7c9, secondary: 0xe9e3f5, hair: 0xf3e9c9,
    hatColor: 0xd8dce8, hat: 'crown', feature: 'normal', scale: 1.06,
  }),
  mk('king_boo', 'Re Boo', 4, { handling: -0.2, miniTurbo: 0.3 }, {
    skin: 0xf2f2f2, primary: 0x6a2c91, secondary: 0xd4a017, hair: 0x6a2c91,
    hatColor: 0xd4a017, hat: 'crown', feature: 'ghost', scale: 1.15, special: 'boo',
  }),
  mk('link', 'Link', 4, { handling: 0.2 }, {
    skin: 0xffd9b8, primary: 0x2f8f4f, secondary: 0x8a5a2b, hair: 0xffd94a,
    hatColor: 0x2f8f4f, hat: 'ears', feature: 'normal', scale: 1.0, special: 'link',
  }),
  mk('waluigi', 'Waluigi', 4, { speed: 0.3, handling: 0.2 }, {
    skin: 0xf0c8a0, primary: 0x5b2a86, secondary: 0x2b2b2b, hair: 0x4a2a12,
    hatColor: 0x5b2a86, hat: 'cap', feature: 'mustache', scale: 1.15,
  }),
  // 5 — Pesi Massimi
  mk('bowser', 'Bowser', 5, { weight: 0.0 }, {
    skin: 0x2f9e3f, primary: 0x2f9e3f, secondary: 0xffd94a, hair: 0xe06a1f,
    hatColor: 0xf2e6c9, hat: 'spikes', feature: 'shell', scale: 1.3, special: 'bowser',
  }),
  mk('wario', 'Wario', 5, { accel: 0.4, handling: 0.2 }, {
    skin: 0xf2c7a5, primary: 0xffd93b, secondary: 0x6a3fbf, hair: 0x4a2a12,
    hatColor: 0xffd93b, hat: 'cap', feature: 'mustache', scale: 1.08, special: 'wario',
  }),
  mk('dk', 'Donkey Kong', 5, { handling: 0.2, speed: -0.2 }, {
    skin: 0x7a4a1f, primary: 0x7a4a1f, secondary: 0xd7262b, hair: 0x5a3210,
    hatColor: 0xd7262b, hat: 'none', feature: 'fur', scale: 1.26, special: 'dk',
  }),
  mk('bowser_jr', 'Bowser Jr.', 5, { accel: 0.4, speed: -0.3, weight: -0.4 }, {
    skin: 0x53c04a, primary: 0x53c04a, secondary: 0xfff3c4, hair: 0xe06a1f,
    hatColor: 0x53c04a, hat: 'clown', feature: 'normal', scale: 0.95, special: 'clownCar',
  }),
  // Personaggi ospiti
  mk('kirby', 'Kirby', 0, { accel: 0.8, handling: 0.7, weight: -0.8 }, {
    skin: 0xff9fca, primary: 0xff9fca, secondary: 0xff334f, hair: 0xff9fca,
    hatColor: 0xff9fca, hat: 'none', feature: 'normal', scale: 0.88, special: 'kirby',
  }),
  mk('zelda', 'Zelda', 3, { handling: 0.4, miniTurbo: 0.3 }, {
    skin: 0xffdfc5, primary: 0xf0dc9b, secondary: 0x7541b8, hair: 0xffdf70,
    hatColor: 0xe9c843, hat: 'crown', feature: 'normal', scale: 1.0, special: 'zelda',
  }),
];

export function getCharacter(id: string): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[12];
}
