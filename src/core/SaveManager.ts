import type { BodyId, GliderId, WheelId } from './types';

export type Medal = 'gold' | 'silver' | 'bronze';
export type PartKind = 'body' | 'wheels' | 'glider';

export interface UnlockDef {
  kind: PartKind;
  id: string;
  coins: number;
  name: string;
}

/** Parti speciali bloccate all'inizio e sbloccabili con le monete raccolte. */
export const UNLOCKS: UnlockDef[] = [
  { kind: 'wheels', id: 'slick', coins: 50, name: 'Ruote Slick' },
  { kind: 'body', id: 'bolide', coins: 100, name: 'Bolide Turbo' },
  { kind: 'glider', id: 'batWing', coins: 150, name: 'Ala Pipistrello' },
];

export interface ProgressData {
  v: 1;
  coins: number;
  /** trofei per cilindrata (chiave cc es. "150", "150m") e coppa */
  trophies: Record<string, Record<string, Medal>>;
  /** record per chiave `${trackId}_${cc}_${mirror ? 'm' : 'n'}` */
  records: Record<string, { bestLap: number; bestTotal: number }>;
  games: number;
}

const STORAGE_KEY = 'skw_save';
const MEDAL_RANK: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };

function emptyData(): ProgressData {
  return { v: 1, coins: 0, trophies: {}, records: {}, games: 0 };
}

export function medalLabel(m: Medal): string {
  return m === 'gold' ? 'Oro' : m === 'silver' ? 'Argento' : 'Bronzo';
}

export function medalIcon(m: Medal): string {
  return m === 'gold' ? '🥇' : m === 'silver' ? '🥈' : '🥉';
}

export class SaveManager {
  data: ProgressData = emptyData();
  private pendingUnlocks: UnlockDef[] = [];
  private saveTimer: number | null = null;

  constructor() {
    this.load();
  }

  load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { this.data = emptyData(); return; }
      const p = JSON.parse(raw) as Partial<ProgressData>;
      this.data = {
        v: 1,
        coins: typeof p.coins === 'number' ? Math.max(0, Math.floor(p.coins)) : 0,
        trophies: p.trophies && typeof p.trophies === 'object' ? p.trophies : {},
        records: p.records && typeof p.records === 'object' ? p.records : {},
        games: typeof p.games === 'number' ? p.games : 0,
      };
    } catch {
      this.data = emptyData();
    }
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch { /* ignora */ }
  }

  /** Salvataggio ritardato (per raccolte monete durante la gara). */
  scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, 400);
  }

  flush(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.save();
  }

  get coins(): number {
    return this.data.coins;
  }

  /** Aggiunge monete; restituisce i nuovi sblocchi raggiunti. */
  addCoins(n: number): UnlockDef[] {
    if (n <= 0) return [];
    const before = this.data.coins;
    this.data.coins += Math.floor(n);
    const unlocked: UnlockDef[] = [];
    for (const u of UNLOCKS) {
      if (before < u.coins && this.data.coins >= u.coins) {
        unlocked.push(u);
        this.pendingUnlocks.push(u);
      }
    }
    this.scheduleSave();
    return unlocked;
  }

  consumePendingUnlocks(): UnlockDef[] {
    const list = [...this.pendingUnlocks];
    this.pendingUnlocks = [];
    return list;
  }

  unlockThreshold(kind: PartKind, id: string): number {
    return UNLOCKS.find((u) => u.kind === kind && u.id === id)?.coins ?? 0;
  }

  isUnlocked(kind: PartKind, id: string): boolean {
    const th = this.unlockThreshold(kind, id);
    return th <= 0 || this.data.coins >= th;
  }

  isBodyUnlocked(id: BodyId): boolean { return this.isUnlocked('body', id); }
  isWheelsUnlocked(id: WheelId): boolean { return this.isUnlocked('wheels', id); }
  isGliderUnlocked(id: GliderId): boolean { return this.isUnlocked('glider', id); }

  recordTrophy(ccKey: string, cupId: string, medal: Medal): void {
    const cc = this.data.trophies[ccKey] ?? (this.data.trophies[ccKey] = {});
    const prev = cc[cupId];
    if (!prev || MEDAL_RANK[medal] > MEDAL_RANK[prev]) cc[cupId] = medal;
    this.data.games++;
    this.flush();
  }

  recordTime(trackId: string, ccKey: string, mirror: boolean, kind: 'lap' | 'total', time: number): boolean {
    if (!isFinite(time) || time <= 0) return false;
    const key = `${trackId}_${ccKey}_${mirror ? 'm' : 'n'}`;
    const rec = this.data.records[key] ?? (this.data.records[key] = { bestLap: 0, bestTotal: 0 });
    const field = kind === 'lap' ? 'bestLap' : 'bestTotal';
    if (rec[field] <= 0 || time < rec[field]) {
      rec[field] = time;
      this.flush();
      return true;
    }
    return false;
  }

  getRecord(trackId: string, ccKey: string, mirror: boolean): { bestLap: number; bestTotal: number } | null {
    return this.data.records[`${trackId}_${ccKey}_${mirror ? 'm' : 'n'}`] ?? null;
  }

  trophyCount(medal: Medal): number {
    let n = 0;
    for (const cc of Object.values(this.data.trophies)) {
      for (const m of Object.values(cc)) if (m === medal) n++;
    }
    return n;
  }
}
