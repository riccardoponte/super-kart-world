import type { ItemKind, ItemSet, ItemStack } from '../core/types';

export interface ItemInfo {
  name: string;
  icon: string;
  color: string;
  trailable: boolean;
}

export const ITEM_INFO: Record<ItemKind, ItemInfo> = {
  coin: { name: 'Moneta', icon: '🪙', color: '#ffd94a', trailable: false },
  banana: { name: 'Banana', icon: '🍌', color: '#ffd93b', trailable: true },
  greenShell: { name: 'Guscio Verde', icon: '🐢', color: '#2fae4f', trailable: true },
  redShell: { name: 'Guscio Rosso', icon: '🎯', color: '#e52521', trailable: true },
  blueShell: { name: 'Guscio Spinoso', icon: '🌀', color: '#2a5bd7', trailable: false },
  mushroom: { name: 'Fungo Scatto', icon: '🍄', color: '#e52521', trailable: false },
  goldenMushroom: { name: 'Fungo Dorato', icon: '🌟', color: '#ffd700', trailable: false },
  star: { name: 'Stella', icon: '⭐', color: '#ffe066', trailable: false },
  lightning: { name: 'Fulmine', icon: '⚡', color: '#ffe94a', trailable: false },
  bullet: { name: 'Pallottolo Bill', icon: '🚀', color: '#333333', trailable: false },
  horn: { name: 'Super Clacson', icon: '📯', color: '#d4a017', trailable: false },
  bobomb: { name: 'Bob-omba', icon: '💣', color: '#2b2b2b', trailable: false },
  blooper: { name: 'Blooper', icon: '🦑', color: '#8a2be2', trailable: false },
};

/** Punti classifica Gran Premio (1°..12°) */
export const GP_POINTS = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];

interface Entry {
  kind: ItemKind;
  count: number;
  weight: number;
}

/**
 * Probabilità dinamiche in base alla distanza dal 1° posto (gapNorm 0..1)
 * e alla posizione in classifica (rank 1..total).
 */
export function rollItem(rank: number, total: number, gapNorm: number, itemSet: ItemSet): ItemStack | null {
  if (itemSet === 'none') return null;
  const g = Math.max(0, Math.min(1, gapNorm));
  const entries: Entry[] = [
    { kind: 'coin', count: 1, weight: 12 * (1 - g * 0.5) },
    { kind: 'banana', count: 1, weight: 22 * (1 - g * 0.8) },
    { kind: 'banana', count: 3, weight: 6 * g },
    { kind: 'greenShell', count: 1, weight: 18 * (1 - g * 0.4) },
    { kind: 'greenShell', count: 3, weight: 8 * g },
    { kind: 'redShell', count: 1, weight: 12 + g * 2 },
    { kind: 'redShell', count: 3, weight: 12 * Math.max(0, g - 0.45) },
    { kind: 'mushroom', count: 1, weight: 6 + g * 12 },
    { kind: 'mushroom', count: 3, weight: 11 * Math.max(0, g - 0.25) },
    { kind: 'goldenMushroom', count: 1, weight: g > 0.4 ? 5 * g : 0 },
    { kind: 'star', count: 1, weight: g > 0.3 ? 3 + g * 6 : 0 },
    { kind: 'lightning', count: 1, weight: rank >= 3 && g > 0.3 ? 3 + g * 5 : 0 },
    { kind: 'blueShell', count: 1, weight: rank >= 6 ? 4 + g * 10 : 0 },
    { kind: 'bullet', count: 1, weight: rank >= Math.max(2, total - 3) ? 5 + g * 12 : 0 },
    { kind: 'horn', count: 1, weight: rank >= 2 && g < 0.75 ? 6 : 1 },
    { kind: 'bobomb', count: 1, weight: 7 + g * 2 },
    { kind: 'blooper', count: 1, weight: rank >= 2 && g > 0.15 ? 2 + g * 6 : 0 },
  ];
  const allowed: Record<ItemSet, ItemKind[]> = {
    all: [
      'coin', 'banana', 'greenShell', 'redShell', 'blueShell', 'mushroom', 'goldenMushroom',
      'star', 'lightning', 'bullet', 'horn', 'bobomb', 'blooper',
    ],
    basic: ['coin', 'banana', 'greenShell', 'mushroom', 'bobomb'],
    none: [],
  };
  const list = entries.filter((e) => allowed[itemSet].includes(e.kind) && e.weight > 0);
  let totalW = 0;
  for (const e of list) totalW += e.weight;
  if (totalW <= 0) return null;
  let r = Math.random() * totalW;
  for (const e of list) {
    r -= e.weight;
    if (r <= 0) return { kind: e.kind, count: e.count };
  }
  const last = list[list.length - 1];
  return { kind: last.kind, count: last.count };
}
