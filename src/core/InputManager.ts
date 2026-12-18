import type { KartInput } from './types';

export type ActionId = 'accel' | 'brake' | 'left' | 'right' | 'jump' | 'item' | 'lookBack' | 'pause';
export type DeviceId = 'keyboard' | 'pad0' | 'pad1' | 'pad2' | 'pad3';

export interface KeyBinding { type: 'key'; code: string }
export interface PadButtonBinding { type: 'button'; index: number }
export interface PadAxisBinding { type: 'axis'; index: number; sign: 1 | -1 }
export type PadBinding = PadButtonBinding | PadAxisBinding;
export type AnyBinding = KeyBinding | PadBinding;

export interface InputConfig {
  keyboard: Record<ActionId, KeyBinding[]>;
  pads: Record<ActionId, PadBinding[]>[]; // 4 slot
  deadzone: number;
  vibration: boolean;
}

export interface ActionState {
  down: boolean;
  pressed: boolean;
  released: boolean;
  value: number; // 0..1
}

export interface UiNavState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
}

export interface RebindingState {
  device: DeviceId;
  action: ActionId;
}

export const ACTIONS: { id: ActionId; label: string }[] = [
  { id: 'accel', label: 'Accelera' },
  { id: 'brake', label: 'Frena / Retromarcia' },
  { id: 'left', label: 'Sterza a Sinistra' },
  { id: 'right', label: 'Sterza a Destra' },
  { id: 'jump', label: 'Derapa / Salta' },
  { id: 'item', label: 'Usa Oggetto' },
  { id: 'lookBack', label: 'Guarda Indietro' },
  { id: 'pause', label: 'Pausa' },
];

export const DEVICES: { id: DeviceId; label: string; slot: number }[] = [
  { id: 'keyboard', label: 'Tastiera', slot: -1 },
  { id: 'pad0', label: 'Controller 1', slot: 0 },
  { id: 'pad1', label: 'Controller 2', slot: 1 },
  { id: 'pad2', label: 'Controller 3', slot: 2 },
  { id: 'pad3', label: 'Controller 4', slot: 3 },
];

export const PAD_BUTTON_NAMES = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS',
  'D-Pad Su', 'D-Pad Giù', 'D-Pad Sx', 'D-Pad Dx', 'Guide',
];

const KEY_NAMES: Record<string, string> = {
  ArrowUp: 'Freccia Su', ArrowDown: 'Freccia Giù', ArrowLeft: 'Freccia Sx', ArrowRight: 'Freccia Dx',
  Space: 'Spazio', ShiftLeft: 'Shift Sx', ShiftRight: 'Shift Dx', ControlLeft: 'Ctrl Sx', ControlRight: 'Ctrl Dx',
  AltLeft: 'Alt Sx', AltRight: 'Alt Dx', Escape: 'Esc', Enter: 'Invio', Tab: 'Tab', Backspace: 'Backspace',
  NumpadEnter: 'Invio Num', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', Comma: ',', Period: '.', Semicolon: ';',
  Quote: "'", Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=',
};

export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export function bindingLabel(b: AnyBinding): string {
  if (b.type === 'key') return keyLabel(b.code);
  if (b.type === 'button') return PAD_BUTTON_NAMES[b.index] ?? `Tasto ${b.index}`;
  return `Asse ${b.index} ${b.sign > 0 ? '+' : '-'}`;
}

export function deviceLabel(d: DeviceId): string {
  return DEVICES.find((x) => x.id === d)?.label ?? d;
}

function padDefaults(): Record<ActionId, PadBinding[]> {
  return {
    accel: [{ type: 'button', index: 7 }, { type: 'button', index: 0 }],
    brake: [{ type: 'button', index: 6 }, { type: 'button', index: 1 }],
    left: [{ type: 'button', index: 14 }, { type: 'axis', index: 0, sign: -1 }],
    right: [{ type: 'button', index: 15 }, { type: 'axis', index: 0, sign: 1 }],
    jump: [{ type: 'button', index: 5 }],
    item: [{ type: 'button', index: 4 }],
    lookBack: [{ type: 'button', index: 3 }],
    pause: [{ type: 'button', index: 9 }],
  };
}

export function defaultConfig(): InputConfig {
  return {
    keyboard: {
      accel: [{ type: 'key', code: 'KeyW' }, { type: 'key', code: 'ArrowUp' }],
      brake: [{ type: 'key', code: 'KeyS' }, { type: 'key', code: 'ArrowDown' }],
      left: [{ type: 'key', code: 'KeyA' }, { type: 'key', code: 'ArrowLeft' }],
      right: [{ type: 'key', code: 'KeyD' }, { type: 'key', code: 'ArrowRight' }],
      jump: [{ type: 'key', code: 'Space' }, { type: 'key', code: 'ShiftLeft' }, { type: 'key', code: 'ShiftRight' }],
      item: [{ type: 'key', code: 'KeyE' }, { type: 'key', code: 'KeyX' }],
      lookBack: [{ type: 'key', code: 'KeyC' }],
      pause: [{ type: 'key', code: 'KeyP' }, { type: 'key', code: 'Escape' }],
    },
    pads: [padDefaults(), padDefaults(), padDefaults(), padDefaults()],
    deadzone: 0.15,
    vibration: true,
  };
}

export interface PadInfo {
  slot: number;
  connected: boolean;
  id: string;
}

const STORAGE_KEY = 'skw_input_cfg';

export class InputManager {
  config: InputConfig = defaultConfig();
  /** stato per dispositivo e azione, aggiornato a ogni update() */
  private states: Record<DeviceId, Record<ActionId, ActionState>> = {} as Record<DeviceId, Record<ActionId, ActionState>>;
  private prevDown: Record<DeviceId, Record<ActionId, boolean>> = {} as Record<DeviceId, Record<ActionId, boolean>>;
  private axisValue: Record<DeviceId, { left: number; right: number; steer: number }> = {} as Record<DeviceId, { left: number; right: number; steer: number }>;
  private padOrder: (Gamepad | null)[] = [null, null, null, null];
  private keyDown = new Set<string>();
  private keyPressed = new Set<string>();
  private keyReleased = new Set<string>();
  private bound = false;
  private listening: { device: DeviceId; action: ActionId; since: number; padBaseline: { buttons: boolean[]; axes: number[] }; cb: ((ok: boolean) => void) | null } | null = null;
  private navRepeat = 0;
  private navConfirmLast = false;
  private navBackLast = false;
  private navLast: { up: boolean; down: boolean; left: boolean; right: boolean } = { up: false, down: false, left: false, right: false };
  padStatus: PadInfo[] = [
    { slot: 0, connected: false, id: '' }, { slot: 1, connected: false, id: '' },
    { slot: 2, connected: false, id: '' }, { slot: 3, connected: false, id: '' },
  ];
  onPadsChanged: (() => void) | null = null;
  onRebindDone: ((ok: boolean) => void) | null = null;
  private getPadsEnabled = true;

  constructor() {
    const devs: DeviceId[] = ['keyboard', 'pad0', 'pad1', 'pad2', 'pad3'];
    for (const d of devs) {
      this.states[d] = {} as Record<ActionId, ActionState>;
      this.prevDown[d] = {} as Record<ActionId, boolean>;
      for (const a of ACTIONS) {
        this.states[d][a.id] = { down: false, pressed: false, released: false, value: 0 };
        this.prevDown[d][a.id] = false;
      }
      this.axisValue[d] = { left: 0, right: 0, steer: 0 };
    }
    this.load();
  }

  // ------------------------------------------------------------------
  // Persistenza
  // ------------------------------------------------------------------
  load(): void {
    const def = defaultConfig();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { this.config = def; return; }
      const p = JSON.parse(raw) as Partial<InputConfig>;
      const kb: Record<ActionId, KeyBinding[]> = { ...def.keyboard };
      const pads: Record<ActionId, PadBinding[]>[] = [padDefaults(), padDefaults(), padDefaults(), padDefaults()];
      if (p.keyboard) {
        for (const a of ACTIONS) {
          if (Array.isArray(p.keyboard[a.id]) && p.keyboard[a.id].length > 0) kb[a.id] = p.keyboard[a.id].filter((b) => b && b.type === 'key');
        }
      }
      if (Array.isArray(p.pads)) {
        for (let s = 0; s < 4; s++) {
          const src = p.pads[s];
          if (!src) continue;
          for (const a of ACTIONS) {
            if (Array.isArray(src[a.id]) && src[a.id].length > 0) pads[s][a.id] = src[a.id];
          }
        }
      }
      this.config = {
        keyboard: kb,
        pads,
        deadzone: typeof p.deadzone === 'number' ? Math.max(0.05, Math.min(0.3, p.deadzone)) : 0.15,
        vibration: p.vibration !== false,
      };
    } catch {
      this.config = def;
    }
  }

  save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch { /* ignora */ }
  }

  resetDefaults(): void {
    this.config = defaultConfig();
    this.save();
  }

  // ------------------------------------------------------------------
  // Attach listeners tastiera + gamepad
  // ------------------------------------------------------------------
  attach(): void {
    if (this.bound) return;
    this.bound = true;
    window.addEventListener('keydown', (e) => {
      if (this.listening) {
        if (e.repeat) return;
        if (e.code === 'Escape') {
          this.finishListening(false);
          e.preventDefault();
          return;
        }
        if (this.listening.device === 'keyboard') {
          this.config.keyboard[this.listening.action] = [{ type: 'key', code: e.code }];
          this.save();
          this.finishListening(true);
          e.preventDefault();
          return;
        }
      }
      if (this.isBoundKey(e.code)) e.preventDefault();
      if (!this.keyDown.has(e.code)) this.keyPressed.add(e.code);
      this.keyDown.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keyDown.delete(e.code);
      this.keyReleased.add(e.code);
    });
    window.addEventListener('blur', () => {
      this.keyDown.clear();
    });
    if (typeof window !== 'undefined' && 'ongamepadconnected' in window) {
      window.addEventListener('gamepadconnected', () => { this.refreshPads(); this.onPadsChanged?.(); });
      window.addEventListener('gamepaddisconnected', () => { this.refreshPads(); this.onPadsChanged?.(); });
    }
  }

  private isBoundKey(code: string): boolean {
    const kb = this.config.keyboard;
    for (const a of ACTIONS) {
      for (const b of kb[a.id]) if (b.code === code) return true;
    }
    return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code);
  }

  setPadsEnabled(v: boolean): void { this.getPadsEnabled = v; }

  refreshPads(): void {
    const list: Gamepad[] = [];
    if (this.getPadsEnabled && typeof navigator !== 'undefined' && navigator.getGamepads) {
      const raw = navigator.getGamepads();
      for (let i = 0; i < raw.length; i++) {
        const gp = raw[i];
        if (gp && gp.connected) list.push(gp);
      }
    }
    let changed = false;
    for (let s = 0; s < 4; s++) {
      const gp = list[s] ?? null;
      this.padOrder[s] = gp;
      const wasConn = this.padStatus[s].connected;
      const wasId = this.padStatus[s].id;
      this.padStatus[s] = { slot: s, connected: !!gp, id: gp ? gp.id : '' };
      if (wasConn !== !!gp || wasId !== (gp ? gp.id : '')) changed = true;
    }
    if (changed) this.onPadsChanged?.();
  }

  getPad(slot: number): Gamepad | null {
    return this.padOrder[slot] ?? null;
  }

  // ------------------------------------------------------------------
  // Lettura binding
  // ------------------------------------------------------------------
  private evalPadBinding(gp: Gamepad, b: PadBinding, deadzone: number): number {
    if (b.type === 'button') {
      const btn = gp.buttons[b.index];
      if (!btn) return 0;
      if (btn.pressed || btn.value > 0.5) return 1;
      return btn.value > 0.05 ? btn.value : 0;
    }
    const ax = gp.axes[b.index] ?? 0;
    const v = ax * b.sign;
    if (v <= deadzone) return 0;
    return Math.min(1, (v - deadzone) / (1 - deadzone));
  }

  private deviceActions(device: DeviceId): KartInput {
    const st = this.states[device];
    const ax = this.axisValue[device];
    return {
      accel: st.accel.down,
      brake: st.brake.down,
      steer: ax.steer,
      jumpHeld: st.jump.down,
      jumpPressed: st.jump.pressed,
      itemHeld: st.item.down,
      itemPressed: st.item.pressed,
      itemReleased: st.item.released,
      lookBack: st.lookBack.down,
    };
  }

  /** Input di gioco per un dispositivo (edge inclusi). */
  getPlayerInput(device: DeviceId): KartInput {
    return this.deviceActions(device);
  }

  /**
   * Input combinato per il giocatore singolo: unisce tastiera e tutti i pad
   * collegati (così in gara singola funzionano sia tastiera che controller).
   */
  getCombinedInput(): KartInput {
    const devices: DeviceId[] = ['keyboard', 'pad0', 'pad1', 'pad2', 'pad3'];
    const out: KartInput = {
      accel: false, brake: false, steer: 0, jumpHeld: false, jumpPressed: false,
      itemHeld: false, itemPressed: false, itemReleased: false, lookBack: false,
    };
    for (const d of devices) {
      if (d !== 'keyboard' && !this.padStatus[Number(d.slice(3))]?.connected) continue;
      const st = this.states[d];
      if (st.accel.down) out.accel = true;
      if (st.brake.down) out.brake = true;
      if (st.jump.down) out.jumpHeld = true;
      if (st.jump.pressed) out.jumpPressed = true;
      if (st.item.down) out.itemHeld = true;
      if (st.item.pressed) out.itemPressed = true;
      if (st.item.released) out.itemReleased = true;
      if (st.lookBack.down) out.lookBack = true;
      out.steer = Math.max(-1, Math.min(1, out.steer + this.axisValue[d].steer));
    }
    return out;
  }

  isDown(device: DeviceId, action: ActionId): boolean {
    return this.states[device][action].down;
  }
  wasPressed(device: DeviceId, action: ActionId): boolean {
    return this.states[device][action].pressed;
  }
  wasReleased(device: DeviceId, action: ActionId): boolean {
    return this.states[device][action].released;
  }
  getSteer(device: DeviceId): number {
    return this.axisValue[device].steer;
  }

  /** Campiona tastiera e gamepad, calcola edge pressed/released. */
  update(): void {
    this.refreshPads();
    // hot-plug: se un pad è collegato dopo l'attach, il browser può non emettere eventi
    const devs: DeviceId[] = ['keyboard', 'pad0', 'pad1', 'pad2', 'pad3'];
    for (const dev of devs) {
      const slot = DEVICES.find((d) => d.id === dev)!.slot;
      const gp = slot >= 0 ? this.padOrder[slot] : null;
      let leftV = 0, rightV = 0;
      for (const a of ACTIONS) {
        let val = 0;
        if (dev === 'keyboard') {
          const list = this.config.keyboard[a.id];
          let down = false, pressed = false, released = false;
          for (const b of list) {
            if (b.type !== 'key') continue;
            if (this.keyDown.has(b.code)) down = true;
            if (this.keyPressed.has(b.code)) pressed = true;
            if (this.keyReleased.has(b.code)) released = true;
          }
          val = down ? 1 : 0;
          const s = this.states[dev][a.id];
          s.value = val;
          s.down = down;
          s.pressed = pressed || (down && !this.prevDown[dev][a.id] && !pressed && false);
          s.released = released || (!down && this.prevDown[dev][a.id] && !pressed);
          this.prevDown[dev][a.id] = down;
          if (a.id === 'left') leftV = down ? 1 : 0;
          if (a.id === 'right') rightV = down ? 1 : 0;
        } else {
          if (gp) {
            const list = this.config.pads[slot][a.id];
            for (const b of list) val = Math.max(val, this.evalPadBinding(gp, b, this.config.deadzone));
          }
          const down = val > 0.5;
          const s = this.states[dev][a.id];
          s.value = val;
          s.down = down;
          s.pressed = down && !this.prevDown[dev][a.id];
          s.released = !down && this.prevDown[dev][a.id];
          this.prevDown[dev][a.id] = down;
          if (a.id === 'left') leftV = val;
          if (a.id === 'right') rightV = val;
        }
      }
      this.axisValue[dev].left = leftV;
      this.axisValue[dev].right = rightV;
      // yaw cresce verso sinistra sullo schermo: sinistra = +1, destra = -1
      this.axisValue[dev].steer = Math.max(-1, Math.min(1, leftV - rightV));
    }
    // rebind in ascolto su pad
    if (this.listening && this.listening.device !== 'keyboard') {
      this.pollPadRebind();
    }
  }

  /** Pulisce gli edge a fine frame (tastiera e pad). */
  endFrame(): void {
    this.keyPressed.clear();
    this.keyReleased.clear();
    const devs: DeviceId[] = ['keyboard', 'pad0', 'pad1', 'pad2', 'pad3'];
    for (const d of devs) {
      for (const a of ACTIONS) {
        this.states[d][a.id].pressed = false;
        this.states[d][a.id].released = false;
      }
    }
  }

  reset(): void {
    this.keyDown.clear();
    this.keyPressed.clear();
    this.keyReleased.clear();
    const devs: DeviceId[] = ['keyboard', 'pad0', 'pad1', 'pad2', 'pad3'];
    for (const d of devs) {
      for (const a of ACTIONS) {
        this.states[d][a.id] = { down: false, pressed: false, released: false, value: 0 };
        this.prevDown[d][a.id] = false;
      }
    }
  }

  // ------------------------------------------------------------------
  // RIMAPPATURA (listener)
  // ------------------------------------------------------------------
  get isListening(): boolean {
    return this.listening !== null;
  }
  get listeningState(): RebindingState | null {
    return this.listening ? { device: this.listening.device, action: this.listening.action } : null;
  }

  startListening(device: DeviceId, action: ActionId, cb: (ok: boolean) => void): void {
    this.refreshPads();
    const gp = device === 'keyboard' ? null : this.getPad(DEVICES.find((d) => d.id === device)!.slot);
    const baseline = {
      buttons: gp ? gp.buttons.map((b) => b.pressed || b.value > 0.5) : [],
      axes: gp ? gp.axes.slice() : [],
    };
    this.listening = { device, action, since: performance.now(), padBaseline: baseline, cb };
  }

  cancelListening(): void {
    this.finishListening(false);
  }

  private finishListening(ok: boolean): void {
    const l = this.listening;
    this.listening = null;
    if (l?.cb) l.cb(ok);
    this.onRebindDone?.(ok);
  }

  private pollPadRebind(): void {
    const l = this.listening;
    if (!l || l.device === 'keyboard') return;
    if (performance.now() - l.since < 180) return;
    const slot = DEVICES.find((d) => d.id === l.device)!.slot;
    const gp = this.getPad(slot);
    if (!gp) return;
    // pulsanti
    for (let i = 0; i < gp.buttons.length; i++) {
      const b = gp.buttons[i];
      const down = b.pressed || b.value > 0.5;
      if (down && !l.padBaseline.buttons[i]) {
        this.config.pads[slot][l.action] = [{ type: 'button', index: i }];
        this.save();
        this.finishListening(true);
        return;
      }
    }
    // assi (con isteresi)
    for (let i = 0; i < gp.axes.length; i++) {
      const v = gp.axes[i] ?? 0;
      const base = l.padBaseline.axes[i] ?? 0;
      if (Math.abs(v) > 0.55 && Math.abs(base) < 0.35) {
        this.config.pads[slot][l.action] = [{ type: 'axis', index: i, sign: v > 0 ? 1 : -1 }];
        this.save();
        this.finishListening(true);
        return;
      }
    }
  }

  // ------------------------------------------------------------------
  // VIBRAZIONE
  // ------------------------------------------------------------------
  rumble(device: DeviceId, strong: number, weak: number, durationMs: number): void {
    if (!this.config.vibration) return;
    if (device === 'keyboard') return;
    const slot = DEVICES.find((d) => d.id === device)?.slot ?? -1;
    const gp = slot >= 0 ? this.padOrder[slot] : null;
    if (!gp) return;
    const act = (gp as unknown as { vibrationActuator?: { playEffect?: (type: string, params: Record<string, number>) => Promise<unknown> } }).vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return;
    try {
      void act.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(20, Math.round(durationMs)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
        weakMagnitude: Math.max(0, Math.min(1, weak)),
      }).catch(() => undefined);
    } catch { /* ignora */ }
  }

  // ------------------------------------------------------------------
  // NAVIGAZIONE UI CON CONTROLLER (D-Pad / stick sinistro + A / B)
  // ------------------------------------------------------------------
  /** Restituisce gli edge di navigazione UI dal primo controller connesso. */
  pollUiNav(dt: number): UiNavState {
    const out: UiNavState = { up: false, down: false, left: false, right: false, confirm: false, back: false };
    let gp: Gamepad | null = null;
    for (let s = 0; s < 4; s++) { if (this.padOrder[s]) { gp = this.padOrder[s]; break; } }
    if (!gp) return out;
    const dz = Math.max(0.35, this.config.deadzone);
    const ax = gp.axes[0] ?? 0;
    const ay = gp.axes[1] ?? 0;
    const btn = (i: number): boolean => {
      const b = gp!.buttons[i];
      return !!b && (b.pressed || b.value > 0.5);
    };
    const raw = {
      up: btn(12) || ay < -dz,
      down: btn(13) || ay > dz,
      left: btn(14) || ax < -dz,
      right: btn(15) || ax > dz,
    };
    this.navRepeat -= dt;
    const fire = (k: 'up' | 'down' | 'left' | 'right'): boolean => {
      const was = this.navLast[k];
      const cur = raw[k];
      if (cur && !was) return true;
      if (cur && was && this.navRepeat <= 0) return true;
      return false;
    };
    const anyDir = raw.up || raw.down || raw.left || raw.right;
    if (!anyDir) this.navRepeat = 0.32;
    out.up = fire('up');
    out.down = fire('down');
    out.left = fire('left');
    out.right = fire('right');
    if (out.up || out.down || out.left || out.right) this.navRepeat = 0.13;
    this.navLast = raw;
    const confirmDown = btn(0);
    const backDown = btn(1);
    out.confirm = confirmDown && !this.navConfirmLast;
    out.back = backDown && !this.navBackLast;
    this.navConfirmLast = confirmDown;
    this.navBackLast = backDown;
    return out;
  }
}
