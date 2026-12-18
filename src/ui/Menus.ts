import type {
  BodyId, CcClass, CharacterDef, GameMode, ItemSet, LocalPlayerConfig, PlayerDevice, RaceConfig, RaceResultEntry, VehicleParts,
} from '../core/types';
import { CC_NAMES, DIFFICULTY_NAMES } from '../core/types';
import { ROSTER, WEIGHT_CLASS_NAMES, getCharacter } from '../data/roster';
import { BODIES, GLIDERS, WHEELS, combineStats, defaultParts, getBody, getGlider, getWheels } from '../data/parts';
import { ALL_TRACKS, CUPS, getTrackDef } from '../tracks/trackData';
import {
  ACTIONS, DEVICES, bindingLabel, deviceLabel, type ActionId, type DeviceId, type InputManager, type UiNavState,
} from '../core/InputManager';
import type { SaveManager } from '../core/SaveManager';
import { UNLOCKS, medalIcon } from '../core/SaveManager';

export type CcKey = '50' | '100' | '150' | '150m' | '200';

// Ritratto ufficiale Nintendo Mario Kart 8 (sprite sheet locale 7×6).
const CHARACTER_SPRITE = new URL('../assets/characters/mk8-sprite.png', import.meta.url).href;
const CHARACTER_SPRITES: Record<string, [number, number]> = {
  mario:[0,0],luigi:[1,0],peach:[2,0],daisy:[3,0],rosalina:[4,0],tanooki:[5,0],
  yoshi:[0,1],toad:[1,1],koopa:[2,1],shy_guy:[3,1],toadette:[5,1],king_boo:[6,1],
  baby_mario:[0,2],baby_luigi:[1,2],baby_peach:[2,2],dry_bones:[4,3],
  wario:[0,3],waluigi:[1,3],dk:[2,3],bowser:[3,3],bowser_jr:[5,3],
  inkling:[0,5],link:[2,5],
};
const CHARACTER_PORTRAITS: Record<string, string> = {
  kirby: new URL('../assets/characters/kirby.avif', import.meta.url).href,
  zelda: new URL('../assets/characters/zelda.jpg', import.meta.url).href,
};

export interface SetupSelection {
  charId: string;
  parts: VehicleParts;
  cupId: string;
  trackId: string;
  laps: number;
  difficulty: number;
  itemSet: ItemSet;
  ccKey: CcKey;
  playerName: string;
}

export interface MenuCallbacks {
  onStart(config: RaceConfig, charId: string, parts: VehicleParts): void;
  onPreviewChange(charId: string, parts: VehicleParts): void;
  onResume(): void;
  onRestart(): void;
  onMenu(): void;
  onNextRace(): void;
  onReplayCup(): void;
  onReplayRace(): void;
  onToggleAudio(): boolean;
  isMuted(): boolean;
  onEnterSetup(): void;
  onLeaveSetup(): void;
  onOpenControls(from: 'menu' | 'pause'): void;
  onCloseControls(from: 'menu' | 'pause'): void;
  onStartLocal(config: RaceConfig, players: LocalPlayerConfig[]): void;
}

export interface StandingsRow {
  name: string;
  isPlayer: boolean;
  points: number;
  gained: number;
}

export interface TTInfo {
  trackName: string;
  ccLabel: string;
  total: number;
  bestLap: number;
  newRecord: boolean;
  newLapRecord: boolean;
  ghostPrev: number;
  storedBestLap: number;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
}

function hex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0');
}

function fmtTime(t: number): string {
  if (!isFinite(t) || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t * 1000) % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function ordinal(n: number): string {
  return `${n}°`;
}

const MODE_TITLES: Record<GameMode, string> = {
  gp: 'Gran Premio',
  vs: 'Corsa Singola (VS)',
  timetrial: 'Prova a Tempo',
  battle: 'Battaglia Palloncini',
  freeroam: 'Free Roam',
};

const MODE_DESC: Record<GameMode, string> = {
  gp: '4 gare consecutive. Somma i punti (15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1) e sali sul podio finale.',
  vs: 'Scegli pista, giri, difficoltà dell\'IA e set di oggetti. 12 piloti in pista.',
  timetrial: 'Gara in solitaria con 3 Funghi Scatto. Registra il miglior giro e sfida il tuo Fantasma.',
  battle: 'Arena chiusa, 3 palloncini a testa. Colpisci gli avversari con gli oggetti per farli scoppiare.',
  freeroam: 'Esplora l\'Isola del Regno senza limiti di tempo, raccogli le monete nascoste e prova i salti.',
};

const LOCAL_DEVICES: { id: PlayerDevice; label: string }[] = [
  { id: 'keyboard', label: 'Tastiera' },
  { id: 'pad0', label: 'Controller 1' },
  { id: 'pad1', label: 'Controller 2' },
  { id: 'pad2', label: 'Controller 3' },
  { id: 'pad3', label: 'Controller 4' },
];

export class Menus {
  private layer: HTMLElement;
  private cb: MenuCallbacks;
  private im: InputManager;
  private save: SaveManager;
  sel: SetupSelection;
  mode: GameMode = 'vs';
  private lastScroll = 0;
  private currentKind: 'none' | 'main' | 'setup' | 'controls' | 'local' | 'pause' | 'results' = 'none';
  private controlsTab: DeviceId = 'keyboard';
  private controlsFrom: 'menu' | 'pause' = 'menu';
  private listeningUi = false;
  private navIndex = -1;
  private navItems: HTMLElement[] = [];
  // multiplayer locale
  localCount = 2;
  localDevices: PlayerDevice[] = ['keyboard', 'pad0', 'pad1', 'pad2'];
  localChars: string[] = ['mario', 'luigi', 'peach', 'yoshi'];
  localBodies: BodyId[] = ['kart', 'kart', 'kart', 'kart'];
  unlockNotice: string[] = [];

  constructor(root: HTMLElement, cb: MenuCallbacks, im: InputManager, save: SaveManager) {
    this.cb = cb;
    this.im = im;
    this.save = save;
    const layer = document.createElement('div');
    layer.id = 'screens';
    root.appendChild(layer);
    this.layer = layer;
    this.sel = this.loadProfile();
    this.localChars[0] = this.sel.charId;
    this.im.onPadsChanged = () => this.refreshPadIndicators();
  }

  private loadProfile(): SetupSelection {
    const def: SetupSelection = {
      charId: 'mario', parts: defaultParts(), cupId: 'fungo', trackId: 'circuito_mario',
      laps: 3, difficulty: 1, itemSet: 'all', ccKey: '150', playerName: 'Giocatore',
    };
    try {
      const raw = localStorage.getItem('skw_profile');
      if (!raw) return def;
      const p = JSON.parse(raw) as Partial<SetupSelection>;
      return { ...def, ...p, parts: { ...def.parts, ...(p.parts ?? {}) } };
    } catch {
      return def;
    }
  }

  private saveProfile(): void {
    try {
      localStorage.setItem('skw_profile', JSON.stringify(this.sel));
    } catch { /* ignora */ }
  }

  /** Se un componente salvato non è sbloccato, torna al default. */
  private sanitizeParts(): void {
    if (!this.save.isBodyUnlocked(this.sel.parts.body)) this.sel.parts.body = 'kart';
    if (!this.save.isWheelsUnlocked(this.sel.parts.wheels)) this.sel.parts.wheels = 'standard';
    if (!this.save.isGliderUnlocked(this.sel.parts.glider)) this.sel.parts.glider = 'superWing';
  }

  hide(): void {
    this.layer.innerHTML = '';
    this.currentKind = 'none';
    this.navIndex = -1;
    this.navItems = [];
  }

  getControlsFrom(): 'menu' | 'pause' { return this.controlsFrom; }
  get isListeningRebind(): boolean { return this.listeningUi; }

  private set(html: string): void {
    const active = this.layer.contains(document.activeElement)
      ? document.activeElement as HTMLElement
      : null;
    const activeId = active?.id ?? '';
    const activeData = active ? Array.from(active.attributes).find((a) => a.name.startsWith('data-')) : undefined;
    this.layer.innerHTML = html;
    this.navIndex = -1;
    // Raccogli gli elementi una sola volta quando viene costruita la schermata,
    // evitando scansioni DOM e letture di layout a ogni pressione del controller.
    this.navItems = Array.from(this.layer.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled)',
    ));
    const restored = activeId
      ? this.navItems.find((el) => el.id === activeId)
      : activeData
        ? this.navItems.find((el) => el.getAttribute(activeData.name) === activeData.value)
        : undefined;
    if (restored) {
      this.navIndex = this.navItems.indexOf(restored);
      restored.focus({ preventScroll: true });
      restored.classList.add('pad-focus');
    }
  }

  private audioLabel(): string {
    return this.cb.isMuted() ? '🔇 Audio: OFF' : '🔊 Audio: ON';
  }

  private padStatusHtml(): string {
    const pads = this.im.padStatus;
    const connected = pads.filter((p) => p.connected);
    if (connected.length === 0) return '🎮 Nessun controller collegato · premi un tasto su un pad USB/Bluetooth';
    return connected.map((p) => `🎮 Controller ${p.slot + 1} <span class="ok">●</span>`).join(' · ');
  }

  refreshPadIndicators(): void {
    const el = this.layer.querySelector('#pad-status');
    if (el) el.innerHTML = this.padStatusHtml();
    if (this.currentKind === 'local') {
      const note = this.layer.querySelector('#local-pads-note');
      if (note) note.innerHTML = this.padStatusHtml();
    }
  }

  private saveSummaryHtml(): string {
    const s = this.save;
    return `🪙 <b>${s.coins}</b> monete · 🥇 ${s.trophyCount('gold')} 🥈 ${s.trophyCount('silver')} 🥉 ${s.trophyCount('bronze')}`;
  }

  // ------------------------------------------------------------------
  // MENU PRINCIPALE
  // ------------------------------------------------------------------
  showMain(): void {
    this.currentKind = 'main';
    this.cb.onLeaveSetup();
    const notice = this.unlockNotice.length > 0 ? `<div class="unlock-notice">🔓 Nuovo sblocco! ${this.unlockNotice.map(esc).join(' · ')}</div>` : '';
    this.unlockNotice = [];
    this.set(`
      <div class="screen main-menu">
        <div class="menu-backdrop"></div>
        <div class="menu-content">
          <div class="menu-logo">
            <div class="logo-top">SUPER</div>
            <div class="logo-main">KART WORLD</div>
            <div class="logo-sub">24 piloti · 4 piste · 7 modalità · 100% procedurale</div>
          </div>
          <div class="save-chip">${this.saveSummaryHtml()}</div>
          ${notice}
          <div class="menu-grid">
            <button class="menu-btn primary" data-mode="gp"><span class="mb-icon">🏆</span><span class="mb-text"><b>Gran Premio</b><small>Coppe · punti · podio</small></span></button>
            <button class="menu-btn" data-mode="vs"><span class="mb-icon">🏁</span><span class="mb-text"><b>Corsa Singola (VS)</b><small>Pista, giri, IA, oggetti</small></span></button>
            <button class="menu-btn" data-mode="timetrial"><span class="mb-icon">⏱️</span><span class="mb-text"><b>Prova a Tempo</b><small>3 funghi · fantasma · record</small></span></button>
            <button class="menu-btn" data-mode="battle"><span class="mb-icon">🎈</span><span class="mb-text"><b>Battaglia Palloncini</b><small>Arena · 12 piloti · 3 palloncini</small></span></button>
            <button class="menu-btn" data-mode="freeroam"><span class="mb-icon">🌍</span><span class="mb-text"><b>Free Roam</b><small>Mondo aperto · monete nascoste</small></span></button>
            <button class="menu-btn" data-mode="local"><span class="mb-icon">🎮</span><span class="mb-text"><b>Multiplayer Locale</b><small>Split-screen 2-4 giocatori</small></span></button>
          </div>
          <div class="menu-footer">
            <div class="menu-footer-row">
              <button id="btn-audio-main" class="chip">${this.audioLabel()}</button>
              <button id="btn-controls-main" class="chip">⌨️🎮 Impostazioni Comandi</button>
            </div>
            <div id="pad-status" class="pad-status">${this.padStatusHtml()}</div>
            <div class="controls-help">W/↑ accelera · S/↓ frena · A/D sterza · SPAZIO salto/drift · E oggetto · C retrovisore · P pausa</div>
          </div>
        </div>
      </div>
    `);
    this.layer.querySelectorAll<HTMLButtonElement>('.menu-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const mode = b.dataset.mode as string;
        if (mode === 'local') this.showLocalSetup();
        else this.showSetup(mode as GameMode);
      });
    });
    const audioBtn = this.layer.querySelector('#btn-audio-main') as HTMLButtonElement;
    audioBtn.addEventListener('click', () => {
      this.cb.onToggleAudio();
      audioBtn.textContent = this.audioLabel();
    });
    this.bind('#btn-controls-main', () => this.openControls('menu'));
    const first = this.layer.querySelector<HTMLButtonElement>('.menu-btn');
    first?.focus();
  }

  // ------------------------------------------------------------------
  // CONTROLLI E RIMAPPATURA
  // ------------------------------------------------------------------
  openControls(from: 'menu' | 'pause'): void {
    this.controlsFrom = from;
    this.currentKind = 'controls';
    this.cb.onOpenControls(from);
    this.renderControls();
  }

  private closeControls(): void {
    this.listeningUi = false;
    this.im.cancelListening();
    if (this.controlsFrom === 'pause') {
      this.cb.onCloseControls('pause');
    } else {
      this.cb.onCloseControls('menu');
    }
  }

  private renderControls(): void {
    const tab = this.controlsTab;
    const dev = DEVICES.find((d) => d.id === tab)!;
    const tabsHtml = DEVICES.map((d) => {
      const conn = d.slot < 0 ? true : this.im.padStatus[d.slot]?.connected;
      return `<button class="tab-btn ${d.id === tab ? 'selected' : ''}" data-tab="${d.id}">${esc(d.label)}${conn ? ' <span class="ok">●</span>' : ' <span class="off">○</span>'}</button>`;
    }).join('');
    const rows = ACTIONS.map((a) => {
      let bindings: string;
      if (dev.id === 'keyboard') {
        bindings = this.im.config.keyboard[a.id].map(bindingLabel).join(' / ');
      } else {
        const slot = dev.slot;
        bindings = this.im.config.pads[slot][a.id].map(bindingLabel).join(' / ');
      }
      return `<tr>
        <td class="ctl-name">${esc(a.label)}</td>
        <td class="ctl-binding"><span class="binding-chip">${esc(bindings || '—')}</span></td>
        <td class="ctl-edit"><button class="btn small btn-edit" data-edit="${a.id}">Modifica</button></td>
      </tr>`;
    }).join('');
    const pad = DEVICES.find((d) => d.id === tab)?.slot ?? -1;
    const padInfo = pad >= 0
      ? (this.im.padStatus[pad]?.connected
        ? `<div class="pad-connected">🟢 ${esc(deviceLabel(tab))} collegato: <small>${esc(this.im.padStatus[pad].id.slice(0, 48))}</small></div>`
        : `<div class="pad-missing">🔴 ${esc(deviceLabel(tab))} non collegato. Collega un controller USB/Bluetooth e premi un tasto.</div>`)
      : '<div class="pad-connected">⌨️ Tastiera sempre disponibile.</div>';
    const dz = Math.round(this.im.config.deadzone * 100);
    this.set(`
      <div class="screen controls-screen">
        <div class="result-panel panel wide controls-panel">
          <div class="setup-header">
            <button id="btn-controls-back" class="btn ghost small">← ${this.controlsFrom === 'pause' ? 'Torna alla pausa' : 'Indietro'}</button>
            <h2>COMANDI E RIMAPPATURA</h2>
          </div>
          <div class="controls-tabs">${tabsHtml}</div>
          ${padInfo}
          <table class="standings-table controls-table">
            <thead><tr><th>Azione</th><th>Tasto / Pulsante</th><th></th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <div class="controls-options">
            <label class="deadzone-row">Zona morta stick analogico <input type="range" id="ctl-deadzone" min="5" max="30" step="1" value="${dz}" /> <b id="ctl-deadzone-val">${dz}%</b></label>
            <label class="vib-row"><input type="checkbox" id="ctl-vibration" ${this.im.config.vibration ? 'checked' : ''} /> Vibrazione controller (Rumble)</label>
            <button id="btn-reset-bindings" class="btn small ghost">↺ Ripristina Predefiniti</button>
          </div>
          <div class="tt-note center">Puoi usare anche il controller nei menu: D-Pad/Stick per muoverti, <b>A</b> per confermare, <b>B</b> per tornare indietro. Le modifiche vengono salvate automaticamente.</div>
        </div>
      </div>
    `);
    this.layer.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => { this.controlsTab = b.dataset.tab as DeviceId; this.renderControls(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((b) => {
      b.addEventListener('click', () => this.beginListen(b.dataset.edit as ActionId));
    });
    this.bind('#btn-controls-back', () => this.closeControls());
    this.bind('#btn-reset-bindings', () => {
      this.im.resetDefaults();
      this.renderControls();
    });
    const dzInput = this.layer.querySelector('#ctl-deadzone') as HTMLInputElement;
    dzInput?.addEventListener('input', () => {
      const v = Math.max(5, Math.min(30, Number(dzInput.value)));
      this.im.config.deadzone = v / 100;
      this.im.save();
      const lbl = this.layer.querySelector('#ctl-deadzone-val');
      if (lbl) lbl.textContent = `${v}%`;
    });
    const vib = this.layer.querySelector('#ctl-vibration') as HTMLInputElement;
    vib?.addEventListener('change', () => {
      this.im.config.vibration = vib.checked;
      this.im.save();
    });
  }

  private beginListen(action: ActionId): void {
    const dev = this.controlsTab;
    this.listeningUi = true;
    this.im.startListening(dev, action, () => {
      this.listeningUi = false;
      if (this.currentKind === 'controls') this.renderControls();
    });
    const label = ACTIONS.find((a) => a.id === action)?.label ?? action;
    const overlay = document.createElement('div');
    overlay.className = 'rebind-overlay';
    overlay.id = 'rebind-overlay';
    overlay.innerHTML = `
      <div class="rebind-box panel">
        <div class="rebind-title">${esc(deviceLabel(dev))} · ${esc(label)}</div>
        <div class="rebind-text">Premi un tasto sulla tastiera o un pulsante/grilletto/levetta sul controller<br><small>(ESC per annullare)</small></div>
        <div class="rebind-pulse">⌨️ 🎮</div>
      </div>
    `;
    this.layer.appendChild(overlay);
  }

  cancelListen(): void {
    if (!this.listeningUi) return;
    this.listeningUi = false;
    this.im.cancelListening();
    this.layer.querySelector('#rebind-overlay')?.remove();
    if (this.currentKind === 'controls') this.renderControls();
  }

  // ------------------------------------------------------------------
  // SETUP GARA
  // ------------------------------------------------------------------
  showSetup(mode: GameMode): void {
    this.mode = mode;
    this.currentKind = 'setup';
    this.cb.onEnterSetup();
    this.sanitizeParts();
    this.renderSetup();
    this.cb.onPreviewChange(this.sel.charId, this.sel.parts);
  }

  private ccOptions(): { value: string; label: string }[] {
    return [
      { value: '50', label: '50cc' }, { value: '100', label: '100cc' }, { value: '150', label: '150cc' },
      { value: '150m', label: '150cc Speculare' }, { value: '200', label: '200cc' },
    ];
  }

  private partLockLabel(kind: 'body' | 'wheels' | 'glider', id: string, name: string): string {
    const th = this.save.unlockThreshold(kind, id);
    if (th <= 0 || this.save.coins >= th) return name;
    return `🔒 ${name} · ${th} 🪙`;
  }

  private renderSetup(): void {
    const mode = this.mode;
    const sel = this.sel;
    const char = getCharacter(sel.charId);
    const stats = combineStats(char, sel.parts);
    const cup = CUPS.find((c) => c.id === sel.cupId) ?? CUPS[0];
    const track = getTrackDef(sel.trackId);

    const optButtons = (items: { value: string | number; label: string }[], current: string | number, dataAttr: string): string =>
      items.map((it) => `<button class="opt ${it.value === current ? 'selected' : ''}" data-${dataAttr}="${it.value}">${esc(it.label)}</button>`).join('');

    const ccOptions = this.ccOptions();
    let modeOptions = '';
    if (mode === 'gp') {
      modeOptions = `
        <div class="opt-group"><label>Coppa</label><div class="opt-row">${optButtons(
          CUPS.map((c) => ({ value: c.id, label: `${c.name} (${c.tracks.length})` })), sel.cupId, 'cup')}</div></div>
        <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(ccOptions, sel.ccKey, 'cc')}</div></div>
        <div class="opt-group"><label>Difficoltà IA</label><div class="opt-row">${optButtons(
          DIFFICULTY_NAMES.map((n, i) => ({ value: i, label: n })), sel.difficulty, 'diff')}</div></div>
        <div class="cup-tracks">${cup.tracks.map((tid, i) => `<span class="cup-track"><b>${i + 1}</b> ${esc(getTrackDef(tid).name)}</span>`).join(' → ')}</div>
      `;
    } else if (mode === 'vs') {
      modeOptions = `
        <div class="opt-group"><label>Pista</label><div class="opt-row">${optButtons(
          ALL_TRACKS.map((t) => ({ value: t.id, label: t.name })), sel.trackId, 'track')}</div></div>
        <div class="opt-group"><label>Giri</label><div class="opt-row">${optButtons(
          [2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })), sel.laps, 'laps')}</div></div>
        <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(ccOptions, sel.ccKey, 'cc')}</div></div>
        <div class="opt-group"><label>Difficoltà IA</label><div class="opt-row">${optButtons(
          DIFFICULTY_NAMES.map((n, i) => ({ value: i, label: n })), sel.difficulty, 'diff')}</div></div>
        <div class="opt-group"><label>Oggetti</label><div class="opt-row">${optButtons(
          [{ value: 'all', label: 'Tutti' }, { value: 'basic', label: 'Base' }, { value: 'none', label: 'Nessuno' }], sel.itemSet, 'items')}</div></div>
      `;
    } else if (mode === 'timetrial') {
      modeOptions = `
        <div class="opt-group"><label>Pista</label><div class="opt-row">${optButtons(
          ALL_TRACKS.map((t) => ({ value: t.id, label: t.name })), sel.trackId, 'track')}</div></div>
        <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(ccOptions, sel.ccKey, 'cc')}</div></div>
        <div class="tt-note">3 giri · 3 Funghi Scatto in dotazione · il Fantasma migliore viene salvato in locale.</div>
      `;
    } else if (mode === 'battle') {
      modeOptions = `
        <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(ccOptions, sel.ccKey, 'cc')}</div></div>
        <div class="opt-group"><label>Difficoltà IA</label><div class="opt-row">${optButtons(
          DIFFICULTY_NAMES.map((n, i) => ({ value: i, label: n })), sel.difficulty, 'diff')}</div></div>
        <div class="opt-group"><label>Oggetti</label><div class="opt-row">${optButtons(
          [{ value: 'all', label: 'Tutti' }, { value: 'basic', label: 'Base' }], sel.itemSet === 'none' ? 'all' : sel.itemSet, 'items')}</div></div>
        <div class="tt-note">Arena circolare · 3 palloncini a testa · vince l'ultimo in piedi.</div>
      `;
    } else {
      modeOptions = `
        <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(ccOptions, sel.ccKey, 'cc')}</div></div>
        <div class="tt-note">Isola del Regno: guida libera, rampe, pannelli boost e 40 monete nascoste fuori pista. Nessun limite di tempo.</div>
      `;
    }

    const charCards = ROSTER.map((c) => {
      const L = c.look;
      const selected = c.id === sel.charId ? 'selected' : '';
      const portrait = CHARACTER_PORTRAITS[c.id];
      const sprite = CHARACTER_SPRITES[c.id];
      return `<button class="char-card ${selected}" data-char="${c.id}" title="${esc(c.name)} · ${WEIGHT_CLASS_NAMES[c.weightClass]}">
        ${portrait
          ? `<img class="char-portrait" src="${portrait}" alt="${esc(c.name)}" loading="lazy" decoding="async">`
          : sprite
            ? `<span class="char-portrait char-sprite" role="img" aria-label="${esc(c.name)}" style="background-image:url('${CHARACTER_SPRITE}');background-position:${sprite[0] * 100 / 6}% ${sprite[1] * 100 / 5}%;"></span>`
          : `<span class="char-swatch" style="background: linear-gradient(135deg, ${hex(L.primary)} 0 55%, ${hex(L.secondary)} 55% 100%); border-color:${hex(L.hatColor)}"><span class="char-face" style="background:${hex(L.skin)}"></span></span>`}
        <span class="char-name">${esc(c.name)}</span>
        <span class="char-class">${WEIGHT_CLASS_NAMES[c.weightClass].replace('Pesi ', '').replace('Medio-', 'M.')}</span>
      </button>`;
    }).join('');

    const bodyOpts = BODIES.map((b) => {
      const locked = !this.save.isBodyUnlocked(b.id);
      return `<button class="opt part-opt ${sel.parts.body === b.id ? 'selected' : ''} ${locked ? 'locked' : ''}" data-body="${b.id}" ${locked ? 'disabled' : ''}>${esc(this.partLockLabel('body', b.id, b.name))}</button>`;
    }).join('');
    const wheelOpts = WHEELS.map((w) => {
      const locked = !this.save.isWheelsUnlocked(w.id);
      return `<button class="opt part-opt ${sel.parts.wheels === w.id ? 'selected' : ''} ${locked ? 'locked' : ''}" data-wheels="${w.id}" ${locked ? 'disabled' : ''}>${esc(this.partLockLabel('wheels', w.id, w.name))}</button>`;
    }).join('');
    const gliderOpts = GLIDERS.map((g) => {
      const locked = !this.save.isGliderUnlocked(g.id);
      return `<button class="opt part-opt ${sel.parts.glider === g.id ? 'selected' : ''} ${locked ? 'locked' : ''}" data-glider="${g.id}" ${locked ? 'disabled' : ''}>${esc(this.partLockLabel('glider', g.id, g.name))}</button>`;
    }).join('');

    const statRow = (label: string, val: number, color: string): string => `
      <div class="stat-row"><span class="stat-label">${label}</span>
        <span class="stat-bar"><span class="stat-fill" style="width:${val * 10}%; background:${color}"></span></span>
        <span class="stat-val">${val.toFixed(1)}</span></div>`;

    const lockedHint = UNLOCKS.map((u) => {
      const ok = this.save.coins >= u.coins;
      return `<span class="unlock-chip ${ok ? 'done' : ''}">${ok ? '🔓' : '🔒'} ${esc(u.name)} · ${u.coins} 🪙</span>`;
    }).join('');

    const html = `
      <div class="screen setup-screen">
        <div class="setup-left panel">
          <div class="setup-header">
            <button id="btn-back" class="btn ghost small">← Indietro</button>
            <div class="setup-title">${MODE_TITLES[mode]}</div>
            <div class="setup-coins">🪙 ${this.save.coins}</div>
          </div>
          <div class="mode-desc">${MODE_DESC[mode]}</div>
          ${modeOptions}
          <div class="opt-group"><label>Personaggio <b class="sel-name">${esc(char.name)}</b> <small>· ${WEIGHT_CLASS_NAMES[char.weightClass]}</small></label>
            <div class="char-grid">${charCards}</div>
          </div>
        </div>
        <div class="setup-right panel">
          <div class="garage-label">GARAGE · ${esc(track.name)}</div>
          <div class="parts-group"><label>Telai</label><div class="opt-col">${bodyOpts}</div>
            <div class="part-desc">${esc(getBody(sel.parts.body).desc)}</div></div>
          <div class="parts-group"><label>Ruote</label><div class="opt-col wheels">${wheelOpts}</div>
            <div class="part-desc">${esc(getWheels(sel.parts.wheels).desc)}</div></div>
          <div class="parts-group"><label>Deltaplani</label><div class="opt-col gliders">${gliderOpts}</div>
            <div class="part-desc">${esc(getGlider(sel.parts.glider).desc)}</div></div>
          <div class="unlock-row">${lockedHint}</div>
          <div class="stats-box">
            <div class="stats-title">Statistiche · ${CC_NAMES[sel.ccKey]}</div>
            ${statRow('Velocità', stats.speed, '#ff5a4a')}
            ${statRow('Accelerazione', stats.accel, '#ffd93b')}
            ${statRow('Maneggevolezza', stats.handling, '#4fd8ff')}
            ${statRow('Peso', stats.weight, '#c45bff')}
            ${statRow('Mini-Turbo', stats.miniTurbo, '#ff9a3c')}
            ${statRow('Fuoripista', stats.offroad, '#53d769')}
          </div>
          <button id="btn-start" class="btn primary big">SCENDI IN PISTA ▶</button>
          <div class="setup-hint">${mode === 'gp' ? `Coppa: ${esc(cup.name)}` : mode === 'battle' ? 'Arena dei Palloncini' : mode === 'freeroam' ? 'Isola del Regno' : `Pista: ${esc(track.name)}`}</div>
        </div>
      </div>
    `;
    this.set(html);

    this.bind('#btn-back', () => this.showMain());
    this.bind('#btn-start', () => this.startFromSetup());
    this.layer.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((b) => {
      b.addEventListener('click', () => { sel.charId = b.dataset.char!; this.preserveAndRender(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-body]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.disabled) return;
        sel.parts.body = b.dataset.body as VehicleParts['body'];
        this.preserveAndRender();
      });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-wheels]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.disabled) return;
        sel.parts.wheels = b.dataset.wheels as VehicleParts['wheels'];
        this.preserveAndRender();
      });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-glider]').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.disabled) return;
        sel.parts.glider = b.dataset.glider as VehicleParts['glider'];
        this.preserveAndRender();
      });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-cup]').forEach((b) => {
      b.addEventListener('click', () => {
        sel.cupId = b.dataset.cup!;
        const c = CUPS.find((x) => x.id === sel.cupId);
        if (c) sel.trackId = c.tracks[0];
        this.preserveAndRender();
      });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((b) => {
      b.addEventListener('click', () => { sel.trackId = b.dataset.track!; this.preserveAndRender(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((b) => {
      b.addEventListener('click', () => { sel.laps = Number(b.dataset.laps); this.preserveAndRender(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-cc]').forEach((b) => {
      b.addEventListener('click', () => { sel.ccKey = b.dataset.cc as CcKey; this.preserveAndRender(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.addEventListener('click', () => { sel.difficulty = Number(b.dataset.diff); this.preserveAndRender(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-items]').forEach((b) => {
      b.addEventListener('click', () => { sel.itemSet = b.dataset.items as ItemSet; this.preserveAndRender(); });
    });
    const grid = this.layer.querySelector('.char-grid');
    if (grid) grid.scrollTop = this.lastScroll;
  }

  private preserveAndRender(): void {
    const grid = this.layer.querySelector('.char-grid');
    if (grid) this.lastScroll = grid.scrollTop;
    this.saveProfile();
    this.renderSetup();
    this.cb.onPreviewChange(this.sel.charId, this.sel.parts);
  }

  private bind(sel: string, fn: () => void): void {
    const el = this.layer.querySelector(sel);
    el?.addEventListener('click', fn);
  }

  private startFromSetup(): void {
    const sel = this.sel;
    this.saveProfile();
    const ccKey = sel.ccKey;
    const cc: CcClass = ccKey === '150m' ? 150 : (Number(ccKey) as CcClass);
    const mirror = ccKey === '150m';
    const mode = this.mode;
    const cup = CUPS.find((c) => c.id === sel.cupId) ?? CUPS[0];
    const trackId = mode === 'gp' ? cup.tracks[0] : sel.trackId;
    const itemSet: ItemSet = mode === 'gp' ? 'all' : mode === 'timetrial' || mode === 'freeroam' ? 'none' : sel.itemSet;
    const config: RaceConfig = {
      mode, trackId, laps: mode === 'vs' ? sel.laps : 3, cc, mirror,
      difficulty: sel.difficulty, itemSet, cupId: mode === 'gp' ? cup.id : undefined,
    };
    this.hide();
    this.cb.onStart(config, sel.charId, sel.parts);
  }

  // ------------------------------------------------------------------
  // MULTIPLAYER LOCALE (SPLIT-SCREEN)
  // ------------------------------------------------------------------
  showLocalSetup(): void {
    this.currentKind = 'local';
    this.cb.onEnterSetup();
    this.renderLocalSetup();
  }

  private renderLocalSetup(): void {
    const sel = this.sel;
    const optButtons = (items: { value: string | number; label: string }[], current: string | number, dataAttr: string): string =>
      items.map((it) => `<button class="opt ${it.value === current ? 'selected' : ''}" data-${dataAttr}="${it.value}">${esc(it.label)}</button>`).join('');
    const playerCards = [];
    for (let i = 0; i < 4; i++) {
      const active = i < this.localCount;
      const dev = this.localDevices[i];
      const devOpts = LOCAL_DEVICES.map((d) => {
        const conn = d.id === 'keyboard' || this.im.padStatus[Number(d.id.slice(3))]?.connected;
        return `<option value="${d.id}" ${dev === d.id ? 'selected' : ''}>${esc(d.label)}${conn ? '' : ' (non collegato)'}</option>`;
      }).join('');
      const charOpts = ROSTER.map((c) => `<option value="${c.id}" ${this.localChars[i] === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
      const bodyOpts = BODIES.filter((b) => this.save.isBodyUnlocked(b.id)).map((b) => `<option value="${b.id}" ${this.localBodies[i] === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
      playerCards.push(`
        <div class="local-card ${active ? '' : 'off'} ${dev === 'keyboard' ? 'kb' : 'pad'}">
          <div class="local-card-head"><b>G${i + 1}</b> <span class="local-dev-badge">${dev === 'keyboard' ? '⌨️' : '🎮'}</span></div>
          ${active ? `
          <label>Comandi <select data-lpdev="${i}">${devOpts}</select></label>
          <label>Personaggio <select data-lpchar="${i}">${charOpts}</select></label>
          <label>Telaio <select data-lpbody="${i}">${bodyOpts}</select></label>
          ` : '<div class="local-off">Slot libero</div>'}
        </div>`);
    }
    this.set(`
      <div class="screen setup-screen local-screen">
        <div class="setup-left panel">
          <div class="setup-header">
            <button id="btn-back" class="btn ghost small">← Indietro</button>
            <div class="setup-title">MULTIPLAYER LOCALE</div>
          </div>
          <div class="mode-desc">Sfida i tuoi amici sullo stesso schermo. Ogni giocatore usa un profilo comandi distinto (Tastiera o Controller 1-4). Lo schermo si divide in 2 metà o in 4 quadranti.</div>
          <div class="opt-group"><label>Numero giocatori</label><div class="opt-row">${[2, 3, 4].map((n) => `<button class="opt ${this.localCount === n ? 'selected' : ''}" data-lpcount="${n}">${n} Giocatori</button>`).join('')}</div></div>
          <div class="local-cards">${playerCards.join('')}</div>
          <div id="local-pads-note" class="pad-status">${this.padStatusHtml()}</div>
        </div>
        <div class="setup-right panel">
          <div class="garage-label">IMPOSTAZIONI GARA</div>
          <div class="opt-group"><label>Pista</label><div class="opt-row">${optButtons(ALL_TRACKS.map((t) => ({ value: t.id, label: t.name })), sel.trackId, 'track')}</div></div>
          <div class="opt-group"><label>Giri</label><div class="opt-row">${optButtons([2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })), sel.laps, 'laps')}</div></div>
          <div class="opt-group"><label>Cilindrata</label><div class="opt-row">${optButtons(this.ccOptions(), sel.ccKey, 'cc')}</div></div>
          <div class="opt-group"><label>Difficoltà IA</label><div class="opt-row">${optButtons(DIFFICULTY_NAMES.map((n, i) => ({ value: i, label: n })), sel.difficulty, 'diff')}</div></div>
          <div class="opt-group"><label>Oggetti</label><div class="opt-row">${optButtons([{ value: 'all', label: 'Tutti' }, { value: 'basic', label: 'Base' }, { value: 'none', label: 'Nessuno' }], sel.itemSet, 'items')}</div></div>
          <div class="tt-note">12 piloti in griglia: i giocatori umani partono nelle ultime posizioni, l'IA completa la griglia. Suggerimento: 1 tastiera + fino a 3 controller, oppure 4 controller.</div>
          <button id="btn-start-local" class="btn primary big">VIA ALLA SFIDA ▶</button>
        </div>
      </div>
    `);
    this.bind('#btn-back', () => this.showMain());
    this.layer.querySelectorAll<HTMLButtonElement>('[data-lpcount]').forEach((b) => {
      b.addEventListener('click', () => { this.localCount = Number(b.dataset.lpcount); this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLSelectElement>('[data-lpdev]').forEach((s) => {
      s.addEventListener('change', () => {
        const i = Number(s.dataset.lpdev);
        const dev = s.value as PlayerDevice;
        if (dev !== 'keyboard') {
          const slot = Number(dev.slice(3));
          if (!this.im.padStatus[slot]?.connected) {
            // il pad non è collegato: annulla la scelta
            s.value = this.localDevices[i];
            return;
          }
        }
        const conflict = this.localDevices.findIndex((d, j) => j < this.localCount && j !== i && d === dev);
        if (conflict >= 0) {
          const old = this.localDevices[i];
          this.localDevices[i] = dev;
          this.localDevices[conflict] = old;
        } else {
          this.localDevices[i] = dev;
        }
        this.renderLocalSetup();
      });
    });
    this.layer.querySelectorAll<HTMLSelectElement>('[data-lpchar]').forEach((s) => {
      s.addEventListener('change', () => { this.localChars[Number(s.dataset.lpchar)] = s.value; this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLSelectElement>('[data-lpbody]').forEach((s) => {
      s.addEventListener('change', () => { this.localBodies[Number(s.dataset.lpbody)] = s.value as BodyId; this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((b) => {
      b.addEventListener('click', () => { sel.trackId = b.dataset.track!; this.saveProfile(); this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-laps]').forEach((b) => {
      b.addEventListener('click', () => { sel.laps = Number(b.dataset.laps); this.saveProfile(); this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-cc]').forEach((b) => {
      b.addEventListener('click', () => { sel.ccKey = b.dataset.cc as CcKey; this.saveProfile(); this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.addEventListener('click', () => { sel.difficulty = Number(b.dataset.diff); this.saveProfile(); this.renderLocalSetup(); });
    });
    this.layer.querySelectorAll<HTMLButtonElement>('[data-items]').forEach((b) => {
      b.addEventListener('click', () => { sel.itemSet = b.dataset.items as ItemSet; this.saveProfile(); this.renderLocalSetup(); });
    });
    this.bind('#btn-start-local', () => {
      const sel2 = this.sel;
      this.saveProfile();
      const cc: CcClass = sel2.ccKey === '150m' ? 150 : (Number(sel2.ccKey) as CcClass);
      const config: RaceConfig = {
        mode: 'vs', trackId: sel2.trackId, laps: sel2.laps, cc, mirror: sel2.ccKey === '150m',
        difficulty: sel2.difficulty, itemSet: sel2.itemSet, localPlayers: [],
      };
      const players: LocalPlayerConfig[] = [];
      for (let i = 0; i < this.localCount; i++) {
        const dev = this.localDevices[i];
        players.push({
          charId: this.localChars[i], parts: { body: this.localBodies[i], wheels: 'standard', glider: 'superWing' },
          device: dev, name: `G${i + 1} ${getCharacter(this.localChars[i]).name}`,
        });
      }
      this.hide();
      this.cb.onStartLocal(config, players);
    });
  }

  // ------------------------------------------------------------------
  // MULTIPLAYER ONLINE
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // CLASSIFICHE / RISULTATI
  // ------------------------------------------------------------------
  private unlockHtml(): string {
    if (this.unlockNotice.length === 0) return '';
    return `<div class="unlock-notice">🔓 Nuovo sblocco! ${this.unlockNotice.map(esc).join(' · ')}</div>`;
  }

  showStandings(cupId: string, raceIndex: number, rows: StandingsRow[], nextTrackId: string): void {
    this.currentKind = 'results';
    const cup = CUPS.find((c) => c.id === cupId) ?? CUPS[0];
    const table = rows.map((r, i) => `
      <tr class="${r.isPlayer ? 'me' : ''} ${i === 0 ? 'first' : ''}">
        <td class="pos">${ordinal(i + 1)}</td>
        <td class="name">${esc(r.name)}${r.isPlayer ? ' <span class="you">TU</span>' : ''}</td>
        <td class="gained">${r.gained > 0 ? '+' + r.gained : '—'}</td>
        <td class="pts">${r.points}</td>
      </tr>`).join('');
    this.set(`
      <div class="screen result-screen">
        <div class="result-panel panel wide">
          <div class="res-cup">${esc(cup.name)} · Gara ${raceIndex + 1} di ${cup.tracks.length}</div>
          <h2>CLASSIFICA GENERALE</h2>
          ${this.unlockHtml()}
          <table class="standings-table">
            <thead><tr><th>Pos</th><th>Pilota</th><th>Gara</th><th>Punti</th></tr></thead>
            <tbody>${table}</tbody>
          </table>
          <div class="res-next">Prossima pista: <b>${esc(getTrackDef(nextTrackId).name)}</b></div>
          <div class="btn-row">
            <button id="btn-next" class="btn primary big">PROSSIMA GARA ▶</button>
            <button id="btn-menu" class="btn ghost">Menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-next', () => this.cb.onNextRace());
    this.bind('#btn-menu', () => this.cb.onMenu());
    (this.layer.querySelector('#btn-next') as HTMLButtonElement)?.focus();
  }

  showFinalPodium(cupId: string, rows: StandingsRow[], medal?: string): void {
    this.currentKind = 'results';
    const cup = CUPS.find((c) => c.id === cupId) ?? CUPS[0];
    const top = rows.slice(0, 3);
    const order = [top[1], top[0], top[2]];
    const heights = [110, 150, 85];
    const classes = ['second', 'first', 'third'];
    const podium = order.map((r, i) => r ? `
      <div class="podium-col ${classes[i]}">
        <div class="podium-name">${esc(r.name)}${r.isPlayer ? ' ★' : ''}</div>
        <div class="podium-block" style="height:${heights[i]}px"><span>${i === 1 ? '1°' : i === 0 ? '2°' : '3°'}</span></div>
        <div class="podium-pts">${r.points} pt</div>
      </div>` : '').join('');
    const playerRow = rows.find((r) => r.isPlayer);
    const table = rows.map((r, i) => `
      <tr class="${r.isPlayer ? 'me' : ''}">
        <td class="pos">${ordinal(i + 1)}</td>
        <td class="name">${esc(r.name)}${r.isPlayer ? ' <span class="you">TU</span>' : ''}</td>
        <td class="pts">${r.points}</td>
      </tr>`).join('');
    this.set(`
      <div class="screen result-screen">
        <div class="result-panel panel wide">
          <div class="res-cup">${esc(cup.name)} · PODIO FINALE</div>
          <h2>${playerRow && playerRow === rows[0] ? '🏆 CAMPIONE!' : playerRow ? `Hai chiuso al ${ordinal(rows.indexOf(playerRow) + 1)} posto` : 'Podio'}</h2>
          ${medal ? `<div class="medal-banner">${medalIcon(medal as 'gold')} Trofeo ${medal === 'gold' ? 'd\'Oro' : medal === 'silver' ? 'd\'Argento' : 'di Bronzo'} vinto e salvato!</div>` : ''}
          ${this.unlockHtml()}
          <div class="podium">${podium}</div>
          <table class="standings-table compact">
            <thead><tr><th>Pos</th><th>Pilota</th><th>Punti</th></tr></thead>
            <tbody>${table}</tbody>
          </table>
          <div class="btn-row">
            <button id="btn-replay-cup" class="btn primary big">RIGIOCA COPPA ▶</button>
            <button id="btn-menu" class="btn ghost">Menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-replay-cup', () => this.cb.onReplayCup());
    this.bind('#btn-menu', () => this.cb.onMenu());
    (this.layer.querySelector('#btn-replay-cup') as HTMLButtonElement)?.focus();
  }

  private resultsTable(results: RaceResultEntry[]): string {
    return results.map((r) => `
      <tr class="${r.isPlayer ? 'me' : ''}">
        <td class="pos">${ordinal(r.rank)}</td>
        <td class="name">${esc(r.name)}${r.isPlayer ? ' <span class="you">TU</span>' : ''}</td>
        <td>${fmtTime(r.time)}</td>
        <td>${r.bestLap < Infinity && r.bestLap > 0 ? fmtTime(r.bestLap) : '—'}</td>
      </tr>`).join('');
  }

  showResults(results: RaceResultEntry[], config: RaceConfig, trackName: string): void {
    this.currentKind = 'results';
    const p = results.find((r) => r.isPlayer);
    const title = p ? (p.rank === 1 ? '🏆 VITTORIA!' : `${ordinal(p.rank)} POSTO`) : 'Traguardo!';
    this.set(`
      <div class="screen result-screen">
        <div class="result-panel panel wide">
          <div class="res-cup">${esc(trackName)} · ${CC_NAMES[config.cc + (config.mirror ? 'm' : '')]} · ${DIFFICULTY_NAMES[config.difficulty]}</div>
          <h2>${title}</h2>
          ${this.unlockHtml()}
          <table class="standings-table">
            <thead><tr><th>Pos</th><th>Pilota</th><th>Tempo</th><th>Miglior giro</th></tr></thead>
            <tbody>${this.resultsTable(results)}</tbody>
          </table>
          <div class="btn-row">
            <button id="btn-restart" class="btn primary big">RIGIOCA ▶</button>
            <button id="btn-menu" class="btn ghost">Menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-restart', () => this.cb.onRestart());
    this.bind('#btn-menu', () => this.cb.onMenu());
    (this.layer.querySelector('#btn-restart') as HTMLButtonElement)?.focus();
  }

  showTimeTrialResults(results: RaceResultEntry[], info: TTInfo): void {
    this.currentKind = 'results';
    const p = results.find((r) => r.isPlayer);
    this.set(`
      <div class="screen result-screen">
        <div class="result-panel panel wide">
          <div class="res-cup">PROVA A TEMPO · ${esc(info.trackName)} · ${esc(info.ccLabel)}</div>
          <h2>${info.newRecord ? '🏆 NUOVO RECORD!' : 'Tempo registrato'}</h2>
          ${this.unlockHtml()}
          <div class="tt-result-grid">
            <div class="tt-cell"><small>Tempo totale</small><b>${fmtTime(info.total)}</b></div>
            <div class="tt-cell"><small>Miglior giro</small><b>${fmtTime(info.bestLap)}</b></div>
            <div class="tt-cell"><small>Record giro salvato</small><b>${fmtTime(info.storedBestLap)}</b></div>
            <div class="tt-cell"><small>Fantasma precedente</small><b>${info.ghostPrev > 0 ? fmtTime(info.ghostPrev) : 'nessuno'}</b></div>
          </div>
          <div class="tt-note center">${info.newRecord ? '👻 Il tuo nuovo fantasma è stato salvato: lo sfiderai alla prossima gara.' : '👻 Il fantasma da battere resta quello salvato. Riprova!'}${info.newLapRecord ? ' Nuovo record sul giro!' : ''}</div>
          ${p && p.lapTimes.length > 0 ? `<div class="tt-laps">${p.lapTimes.map((t, i) => `<span>Giro ${i + 1}: <b>${fmtTime(t)}</b></span>`).join('')}</div>` : ''}
          <div class="btn-row">
            <button id="btn-restart" class="btn primary big">RIPROVA ▶</button>
            <button id="btn-menu" class="btn ghost">Menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-restart', () => this.cb.onRestart());
    this.bind('#btn-menu', () => this.cb.onMenu());
    (this.layer.querySelector('#btn-restart') as HTMLButtonElement)?.focus();
  }

  showBattleResults(results: RaceResultEntry[], config: RaceConfig): void {
    this.currentKind = 'results';
    const p = results.find((r) => r.isPlayer);
    const title = p ? (p.rank === 1 ? '🎈 ULTIMO IN PIEDI!' : `${ordinal(p.rank)} POSTO`) : 'Battaglia finita';
    const rows = results.map((r) => `
      <tr class="${r.isPlayer ? 'me' : ''}">
        <td class="pos">${ordinal(r.rank)}</td>
        <td class="name">${esc(r.name)}${r.isPlayer ? ' <span class="you">TU</span>' : ''}</td>
        <td>${r.eliminated ? '💥 Eliminato' : '🎈 ' + (r.balloons ?? 0) + ' palloncini'}</td>
      </tr>`).join('');
    this.set(`
      <div class="screen result-screen">
        <div class="result-panel panel wide">
          <div class="res-cup">BATTAGLIA PALLONCINI · ${CC_NAMES[config.cc + (config.mirror ? 'm' : '')]} · ${DIFFICULTY_NAMES[config.difficulty]}</div>
          <h2>${title}</h2>
          ${this.unlockHtml()}
          <table class="standings-table"><thead><tr><th>Pos</th><th>Pilota</th><th>Stato</th></tr></thead><tbody>${rows}</tbody></table>
          <div class="btn-row">
            <button id="btn-restart" class="btn primary big">RIGIOCA ▶</button>
            <button id="btn-menu" class="btn ghost">Menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-restart', () => this.cb.onRestart());
    this.bind('#btn-menu', () => this.cb.onMenu());
    (this.layer.querySelector('#btn-restart') as HTMLButtonElement)?.focus();
  }

  showPause(): void {
    this.currentKind = 'pause';
    this.set(`
      <div class="screen pause-screen">
        <div class="result-panel panel narrow pause-panel">
          <h2>PAUSA</h2>
          <div class="pause-controls">
            <div><b>W / ↑ · RT/A</b> Acceleratore</div>
            <div><b>S / ↓ · LT/B</b> Freno / retromarcia</div>
            <div><b>A D / ← → · Stick Sx</b> Sterzo</div>
            <div><b>SPAZIO / SHIFT · RB/R1</b> Salto · tienilo premuto per il salto caricato · con sterzo = derapata</div>
            <div><b>SPAZIO in aria</b> Acrobazia (trick) sulla rampa</div>
            <div><b>E / X · LB/L1</b> Usa oggetto · tienilo premuto per trascinarlo dietro (scia difensiva)</div>
            <div><b>C · Y</b> Specchietto retrovisore (guarda indietro e lancia all'indietro)</div>
            <div><b>R</b> Riporta il kart in pista · <b>P / ESC · Start</b> Pausa · <b>M</b> Audio on/off</div>
          </div>
          <div class="btn-row col">
            <button id="btn-resume" class="btn primary big">RIPRENDI ▶</button>
            <button id="btn-restart" class="btn">Ricomincia</button>
            <button id="btn-controls-pause" class="btn">⌨️🎮 Impostazioni Comandi</button>
            <button id="btn-audio" class="btn">${this.audioLabel()}</button>
            <button id="btn-menu" class="btn ghost">Torna al menu</button>
          </div>
        </div>
      </div>
    `);
    this.bind('#btn-resume', () => this.cb.onResume());
    this.bind('#btn-restart', () => this.cb.onRestart());
    this.bind('#btn-menu', () => this.cb.onMenu());
    this.bind('#btn-controls-pause', () => this.openControls('pause'));
    this.bind('#btn-audio', () => {
      this.cb.onToggleAudio();
      const b = this.layer.querySelector('#btn-audio') as HTMLButtonElement;
      if (b) b.textContent = this.audioLabel();
    });
    (this.layer.querySelector('#btn-resume') as HTMLButtonElement)?.focus();
  }

  // ------------------------------------------------------------------
  // NAVIGAZIONE CON CONTROLLER (D-Pad / Stick + A / B)
  // ------------------------------------------------------------------
  private focusables(): HTMLElement[] {
    return this.navItems;
  }

  handleNav(nav: UiNavState): void {
    if (this.listeningUi || this.currentKind === 'none' || this.currentKind === 'controls') {
      if (this.currentKind === 'controls' && !this.listeningUi && nav.back) this.closeControls();
      return;
    }
    // Evita querySelector/getBoundingClientRect a ogni frame: in gara e nei menu
    // il layout viene letto solo quando il controller genera un input.
    if (!nav.up && !nav.down && !nav.left && !nav.right && !nav.confirm && !nav.back) return;
    const items = this.focusables();
    if (items.length === 0) return;
    if (nav.back) {
      const backBtn = items.find((el) => ['btn-resume', 'btn-back', 'btn-menu', 'btn-controls-back'].includes(el.id));
      if (backBtn) this.clickEl(backBtn);
      return;
    }
    const dir = nav.up || nav.left ? -1 : nav.down || nav.right ? 1 : 0;
    if (dir !== 0) {
      const focused = document.activeElement as HTMLElement | null;
      if (focused && items.includes(focused) && focused.tagName === 'SELECT') {
        const select = focused as HTMLSelectElement;
        select.selectedIndex = (select.selectedIndex + dir + select.options.length) % select.options.length;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      if (focused && items.includes(focused) && focused instanceof HTMLInputElement && focused.type === 'range') {
        const input = focused;
        input.value = String(Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value) + dir * Number(input.step || 1))));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (this.navIndex < 0 || !items.includes(document.activeElement as HTMLElement)) {
        this.navIndex = dir > 0 ? 0 : items.length - 1;
      } else {
        this.navIndex = (items.indexOf(document.activeElement as HTMLElement) + dir + items.length) % items.length;
      }
      const el = items[this.navIndex];
      const previous = document.activeElement as HTMLElement | null;
      previous?.classList.remove('pad-focus');
      el.focus({ preventScroll: false });
      el.classList.add('pad-focus');
      // Solo i menu lunghi richiedono scroll; mantiene visibile la selezione.
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    if (nav.confirm) {
      const active = document.activeElement as HTMLElement | null;
      const target = active && items.includes(active) ? active : items[0];
      if (target?.tagName === 'SELECT') {
        (target as HTMLSelectElement).focus();
      } else if (target instanceof HTMLInputElement && target.type === 'range') {
        target.focus();
      } else if (target && target.tagName !== 'INPUT') {
        this.clickEl(target);
      }
    }
  }

  private clickEl(el: HTMLElement): void {
    el.focus();
    el.click();
  }
}
