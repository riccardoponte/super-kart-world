import * as THREE from 'three';

export interface GhostSample {
  t: number;
  x: number; y: number; z: number;
  yaw: number;
}

export interface GhostData {
  v: number;
  trackId: string;
  cc: string;
  time: number;
  samples: number[];
}

export class GhostRecorder {
  samples: number[] = [];
  private lastT = -1;
  private interval = 0.05;

  reset(): void {
    this.samples = [];
    this.lastT = -1;
  }

  record(time: number, x: number, y: number, z: number, yaw: number): void {
    if (time - this.lastT < this.interval) return;
    this.lastT = time;
    this.samples.push(
      Math.round(time * 1000) / 1000,
      Math.round(x * 100) / 100,
      Math.round(y * 100) / 100,
      Math.round(z * 100) / 100,
      Math.round(yaw * 1000) / 1000,
    );
  }

  data(trackId: string, cc: string, time: number): GhostData {
    // limita a ~12000 campioni (10 minuti)
    const stride = 5;
    const maxVals = 12000 * stride;
    const samples = this.samples.length > maxVals ? this.samples.slice(0, maxVals) : this.samples;
    return { v: 1, trackId, cc, time, samples };
  }
}

export class GhostReplay {
  private data: GhostData | null = null;
  private cursor = 0;

  load(data: GhostData | null): void {
    this.data = data;
    this.cursor = 0;
  }

  get hasGhost(): boolean {
    return !!this.data && this.data.samples.length >= 10;
  }

  get totalTime(): number {
    return this.data ? this.data.time : 0;
  }

  reset(): void {
    this.cursor = 0;
  }

  sampleAt(time: number): GhostSample | null {
    const d = this.data;
    if (!d) return null;
    const s = d.samples;
    if (s.length < 10) return null;
    const stride = 5;
    const count = Math.floor(s.length / stride);
    if (this.cursor >= count) this.cursor = Math.max(0, count - 1);
    // avanza il cursore
    while (this.cursor < count - 1 && s[(this.cursor + 1) * stride] <= time) this.cursor++;
    while (this.cursor > 0 && s[this.cursor * stride] > time) this.cursor--;
    const i = this.cursor;
    const t0 = s[i * stride];
    const j = Math.min(count - 1, i + 1);
    const t1 = s[j * stride];
    let f = 0;
    if (j !== i && t1 > t0) f = Math.max(0, Math.min(1, (time - t0) / (t1 - t0)));
    const lerp = (a: number, b: number): number => a + (b - a) * f;
    let yaw0 = s[i * stride + 4];
    let yaw1 = s[j * stride + 4];
    while (yaw1 - yaw0 > Math.PI) yaw1 -= Math.PI * 2;
    while (yaw1 - yaw0 < -Math.PI) yaw1 += Math.PI * 2;
    let yaw = lerp(yaw0, yaw1);
    while (yaw > Math.PI * 2) yaw -= Math.PI * 2;
    while (yaw < -Math.PI * 2) yaw += Math.PI * 2;
    return {
      t: time,
      x: lerp(s[i * stride + 1], s[j * stride + 1]),
      y: lerp(s[i * stride + 2], s[j * stride + 2]),
      z: lerp(s[i * stride + 3], s[j * stride + 3]),
      yaw,
    };
  }
}

export class GhostView {
  group = new THREE.Group();
  private steer = 0;

  constructor(model: THREE.Object3D, color: number) {
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const mat = (m.material as THREE.Material).clone();
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const sm = mat as THREE.MeshStandardMaterial;
          sm.transparent = true;
          sm.opacity = 0.42;
          sm.depthWrite = false;
          sm.color.setHex(color);
          sm.emissive = new THREE.Color(color);
          sm.emissiveIntensity = 0.35;
        }
        m.material = mat;
        m.renderOrder = 3;
      }
    });
    this.group.add(model);
    this.group.visible = false;
  }

  show(sample: GhostSample | null): void {
    if (!sample) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(sample.x, sample.y, sample.z);
    this.group.rotation.set(0, sample.yaw, 0);
    this.steer = sample.yaw;
  }
}

export function loadGhost(trackId: string, cc: string, mirror: boolean): GhostData | null {
  try {
    const raw = localStorage.getItem(`skw_ghost_${trackId}_${cc}_${mirror ? 'm' : 'n'}`);
    if (!raw) return null;
    const data = JSON.parse(raw) as GhostData;
    if (!data || data.v !== 1 || !Array.isArray(data.samples) || data.samples.length < 10) return null;
    return data;
  } catch {
    return null;
  }
}

export function saveGhost(data: GhostData, mirror: boolean): void {
  try {
    localStorage.setItem(`skw_ghost_${data.trackId}_${data.cc}_${mirror ? 'm' : 'n'}`, JSON.stringify(data));
  } catch {
    // storage pieno o disabilitato
  }
}

export function loadBestLap(trackId: string, cc: string, mirror: boolean): number {
  try {
    const raw = localStorage.getItem(`skw_bestlap_${trackId}_${cc}_${mirror ? 'm' : 'n'}`);
    if (!raw) return 0;
    const v = Number(raw);
    return isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function saveBestLap(trackId: string, cc: string, mirror: boolean, time: number): void {
  try {
    localStorage.setItem(`skw_bestlap_${trackId}_${cc}_${mirror ? 'm' : 'n'}`, String(time));
  } catch {
    // ignora
  }
}
