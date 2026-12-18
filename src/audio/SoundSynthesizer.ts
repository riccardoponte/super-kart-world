import * as THREE from 'three';

type Ctx = AudioContext;

export class SoundSynthesizer {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private engineOn = false;
  private engineType = 'kart';
  private step = 0;
  private nextNoteTime = 0;
  private musicRate = 1;
  private musicOn = false;
  private lastRoulette = 0;

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Noise buffer
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    // Engine chain
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(g2);
    g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc1.frequency.value = 70;
    this.engineOsc2.frequency.value = 35;
    this.engineOsc1.start();
    this.engineOsc2.start();

    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.12;
    this.musicGain.connect(this.master);
    this.nextNoteTime = ctx.currentTime + 0.1;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  setEngine(active: boolean, rpm: number, boost: number, type: string, volume = 0.05): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) return;
    const t = this.ctx.currentTime;
    if (active !== this.engineOn) {
      this.engineOn = active;
      this.engineGain.gain.setTargetAtTime(active ? volume : 0, t, 0.08);
    }
    if (!active) return;
    this.engineType = type;
    const base = type === 'moto' ? 95 : type === 'offroad' ? 58 : type === 'bolide' ? 85 : 68;
    const f = base + rpm * 190 + boost * 70;
    this.engineOsc1.frequency.setTargetAtTime(f, t, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(500 + rpm * 1400 + boost * 900, t, 0.06);
    const vol = type === 'bolide' ? volume * 1.2 : type === 'moto' ? volume * 1.1 : volume;
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : vol + boost * 0.025, t, 0.06);
  }

  setMusic(on: boolean, rate = 1): void {
    if (!this.ctx) return;
    if (on && !this.musicOn) this.nextNoteTime = this.ctx.currentTime + 0.08;
    this.musicOn = on;
    this.musicRate = rate;
    if (this.musicGain) this.musicGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.15);
  }

  /** Da chiamare ogni frame. Scheduler musica procedurale. */
  update(): void {
    if (!this.ctx || !this.musicOn || !this.musicGain) return;
    const ctx = this.ctx;
    const stepDur = 0.5 / 2 / this.musicRate; // ottavi a 140 BPM
    // Pattern originali (midi)
    const lead = [
      76, 79, 84, 79, 76, 79, 81, 79, 74, 78, 81, 78, 74, 78, 79, 78,
      72, 76, 79, 76, 72, 76, 79, 81, 83, 79, 74, 79, 76, 72, 74, 76,
    ];
    const bass = [48, 48, 55, 48, 45, 45, 52, 45, 41, 41, 48, 41, 43, 43, 50, 43];
    let guard = 0;
    while (this.nextNoteTime < ctx.currentTime + 0.2 && guard < 8) {
      guard++;
      const s = this.step;
      const t = this.nextNoteTime;
      // lead
      const n = lead[s % lead.length];
      if (s % 32 !== 15) this.note(this.midi(n), t, stepDur * 1.6, 'square', 0.16, this.musicGain);
      // harmony a terza ogni 4 passi
      if (s % 4 === 2) this.note(this.midi(n - 5), t, stepDur * 1.2, 'triangle', 0.12, this.musicGain);
      // bass
      if (s % 2 === 0) this.note(this.midi(bass[(s / 2) % bass.length]), t, stepDur * 1.8, 'triangle', 0.5, this.musicGain);
      // hat
      if (s % 2 === 1) this.noise(t, 0.03, 0.06, 6000, this.musicGain);
      // kick
      if (s % 4 === 0) this.toneAt(150, 45, t, 0.1, 'sine', 0.5, this.musicGain);
      this.step++;
      this.nextNoteTime += stepDur;
    }
  }

  private midi(n: number): number {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  private note(freq: number, time: number, dur: number, type: OscillatorType, gain: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g);
    g.connect(dest);
    o.start(time);
    o.stop(time + dur + 0.02);
  }

  private toneAt(
    f0: number, f1: number, time: number, dur: number, type: OscillatorType, gain: number, dest?: AudioNode,
  ): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, time);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), time + dur);
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    o.connect(g);
    g.connect(dest ?? this.master!);
    o.start(time);
    o.stop(time + dur + 0.02);
  }

  private noise(time: number, dur: number, gain: number, cutoff = 2000, dest?: AudioNode): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest ?? this.master!);
    src.start(time);
    src.stop(time + dur + 0.02);
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  sfx(name: string, param = 0): void {
    if (!this.ctx || this.muted || !this.master) return;
    const t = this.now();
    switch (name) {
      case 'countdown':
        this.toneAt(440, 440, t, 0.16, 'square', 0.22);
        break;
      case 'go':
        this.toneAt(880, 880, t, 0.55, 'square', 0.26);
        this.toneAt(1320, 1320, t, 0.5, 'triangle', 0.18);
        break;
      case 'coin':
        this.toneAt(988, 988, t, 0.07, 'square', 0.16);
        this.toneAt(1319, 1319, t + 0.07, 0.22, 'square', 0.16);
        break;
      case 'pickup':
        this.toneAt(523, 1046, t, 0.16, 'triangle', 0.22);
        break;
      case 'roulette':
        if (t - this.lastRoulette > 0.045) {
          this.lastRoulette = t;
          this.toneAt(700 + Math.random() * 500, 800, t, 0.03, 'square', 0.07);
        }
        break;
      case 'itemReady':
        this.toneAt(880, 880, t, 0.08, 'square', 0.18);
        this.toneAt(1175, 1175, t + 0.08, 0.18, 'square', 0.18);
        break;
      case 'boost':
        this.noise(t, 0.45, 0.3, 1200);
        this.toneAt(180, 620, t, 0.4, 'sawtooth', 0.16);
        break;
      case 'drift':
        this.noise(t, 0.12, 0.12, 3000);
        break;
      case 'driftLevel':
        this.toneAt(520 + param * 220, 780 + param * 320, t, 0.18, 'square', 0.16);
        break;
      case 'jump':
        this.toneAt(320, 640, t, 0.14, 'sine', 0.2);
        break;
      case 'trick':
        this.toneAt(660, 1320, t, 0.2, 'triangle', 0.22);
        break;
      case 'hit':
        this.toneAt(220, 60, t, 0.3, 'sawtooth', 0.3);
        this.noise(t, 0.25, 0.3, 700);
        break;
      case 'explosion':
        this.noise(t, 0.6, 0.55, 320);
        this.toneAt(120, 35, t, 0.5, 'sawtooth', 0.4);
        break;
      case 'star':
        this.toneAt(880, 1760, t, 0.3, 'square', 0.18);
        break;
      case 'lightning':
        this.noise(t, 0.4, 0.5, 2400);
        this.toneAt(1200, 140, t, 0.35, 'sawtooth', 0.25);
        break;
      case 'horn':
        this.toneAt(392, 392, t, 0.45, 'sawtooth', 0.2);
        this.toneAt(523, 523, t, 0.45, 'sawtooth', 0.16);
        break;
      case 'bullet':
        this.noise(t, 0.8, 0.35, 600);
        this.toneAt(90, 240, t, 0.7, 'sawtooth', 0.2);
        break;
      case 'blooper':
        this.toneAt(300, 120, t, 0.35, 'sine', 0.2);
        break;
      case 'pop':
        this.toneAt(500, 90, t, 0.12, 'square', 0.25);
        this.noise(t, 0.1, 0.25, 1800);
        break;
      case 'balloon':
        this.toneAt(700, 200, t, 0.22, 'square', 0.24);
        break;
      case 'respawn':
        this.toneAt(330, 990, t, 0.35, 'sine', 0.2);
        break;
      case 'lap':
        this.toneAt(784, 784, t, 0.1, 'square', 0.16);
        this.toneAt(1047, 1047, t + 0.1, 0.22, 'square', 0.16);
        break;
      case 'finish':
        this.toneAt(523, 523, t, 0.12, 'square', 0.2);
        this.toneAt(659, 659, t + 0.13, 0.12, 'square', 0.2);
        this.toneAt(784, 784, t + 0.26, 0.12, 'square', 0.2);
        this.toneAt(1047, 1047, t + 0.4, 0.5, 'square', 0.24);
        break;
      case 'overtake':
        this.toneAt(600, 900, t, 0.12, 'triangle', 0.16);
        break;
    }
  }
}

/** Mantiene un riferimento per evitare import inutilizzati di THREE */
export const AUDIO_READY = typeof THREE !== 'undefined';
