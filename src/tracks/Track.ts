import * as THREE from 'three';
import {
  checkerTexture,
  boostPadTexture,
  glidePadTexture,
  getAsphaltPBR,
  getGrassPBR,
  getSandPBR,
  getRockPBR,
  getCurbPBR,
  getBuildingPBR,
  makeScreenTexture,
  makeChevronTexture,
  makeCheckerFlagTexture,
  type PBRSet,
} from '../core/TextureFactory';

/** Clona un set PBR cambiando il repeat delle texture (condivide le immagini). */
function tunedPBR(set: PBRSet, rx: number, ry: number): PBRSet {
  const clone = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return c;
  };
  return { map: clone(set.map), roughnessMap: clone(set.roughnessMap), normalMap: clone(set.normalMap) };
}

function roadMaterial(set: PBRSet, color = 0xffffff, normalScale = 1.25): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color, map: set.map, roughnessMap: set.roughnessMap, normalMap: set.normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale), roughness: 1, metalness: 0.06,
    envMapIntensity: 0.9,
  });
}

function glossy(color: number, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0.25, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.1, ...opts });
}

function glassPane(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x8fd0ff, metalness: 0.92, roughness: 0.06, envMapIntensity: 2.0, clearcoat: 1.0, clearcoatRoughness: 0.03,
  });
}

function lampMaterial(color: number, intensity = 2.8): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x222222, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0.1 });
}

function steelDark(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x2a2e3a, roughness: 0.4, metalness: 0.75 });
}

import { buildMK8Decor } from './TrackDecor';

export type TrackTheme = 'circuit' | 'beach' | 'castle' | 'rainbow' | 'arena' | 'freeroam';
export type FeatureType =
  | 'boost' | 'glide' | 'underwater' | 'wallride' | 'ramp' | 'gap' | 'loop' | 'pipe';

export interface TrackFeature {
  type: FeatureType;
  s0: number;
  s1: number;
  /** lati in frazione della semilarghezza (-1..1) per funzionalità localizzate */
  lat0?: number;
  lat1?: number;
  /** per pipe (teleport) */
  toS?: number;
  toLat?: number;
  /** per ramp: altezza e destinazione salto scorciatoia */
  height?: number;
  toS2?: number;
}

export interface MovingPlatformDef {
  s: number;
  latAmp: number;
  halfLen: number;
  halfWid: number;
  speed: number;
  phase?: number;
}

export interface TrackDef {
  id: string;
  name: string;
  theme: TrackTheme;
  cup: string;
  points: [number, number, number][];
  width: number;
  widths?: { s: number; extra: number }[];
  wallMode: 'walls' | 'open' | 'none';
  offroadLimit?: number;
  features: TrackFeature[];
  platforms?: MovingPlatformDef[];
  groundY: number;
  sky: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ambient: number;
  sun: number;
  sunPos: [number, number, number];
  itemRows: number[];
  coinRows: number[];
  freeRoamCoins?: boolean;
}

export interface Located {
  i: number;
  s: number;
  lat: number;
  groundY: number;
  onRoad: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
const TWO_PI = Math.PI * 2;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export class Track {
  def: TrackDef;
  mirror: boolean;
  group = new THREE.Group();
  S = 400;
  pts: THREE.Vector3[] = [];
  tang: THREE.Vector3[] = [];
  fwdH: THREE.Vector3[] = [];
  side: THREE.Vector3[] = [];
  roll: number[] = [];
  sideR: THREE.Vector3[] = [];
  upN: THREE.Vector3[] = [];
  halfW: number[] = [];
  lengths: number[] = []; // distanza cumulata per campione
  length = 0;
  ds = 1;
  bounds = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  platforms: (MovingPlatformDef & { lat: number; mesh?: THREE.Object3D })[] = [];
  coins: { s: number; lat: number; x: number; y: number; z: number; active: boolean; respawn: number }[] = [];
  coinMesh: THREE.InstancedMesh | null = null;
  private coinMatrix = new THREE.Matrix4();
  private coinQuat = new THREE.Quaternion();
  private coinScale = new THREE.Vector3(1, 1, 1);
  private animated: { mat: THREE.ShaderMaterial | THREE.MeshBasicMaterial; base: number }[] = [];
  private flags: { obj: THREE.Object3D; base: number; phase: number }[] = [];
  private crowd: THREE.InstancedMesh | null = null;
  private crowdBase: { x: number; y: number; z: number; phase: number }[] = [];
  private rng: () => number;
  private itemBoxTextureRef: THREE.Texture | null = null;

  constructor(def: TrackDef, mirror = false) {
    this.def = def;
    this.mirror = mirror;
    this.rng = mulberry32(def.id.length * 7919 + (mirror ? 131 : 17) + def.points.length);
    this.buildSamples();
    this.buildScene();
  }

  private buildSamples(): void {
    const pts3 = this.def.points.map((p) => new THREE.Vector3(this.mirror ? -p[0] : p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(pts3, true, 'catmullrom', 0.5);
    const approxLen = curve.getLength();
    this.length = approxLen;
    this.S = Math.max(240, Math.min(900, Math.round(approxLen / 0.9)));
    this.ds = approxLen / this.S;
    const spaced = curve.getSpacedPoints(this.S);
    this.pts = spaced.slice(0, this.S);

    for (let i = 0; i < this.S; i++) {
      const prev = this.pts[(i - 1 + this.S) % this.S];
      const next = this.pts[(i + 1) % this.S];
      const t = next.clone().sub(prev).normalize();
      this.tang.push(t);
      const s = new THREE.Vector3().crossVectors(UP, t);
      s.y = 0;
      s.normalize();
      this.side.push(s);
      const fh = new THREE.Vector3().crossVectors(s, UP).normalize();
      this.fwdH.push(fh);
      this.upN.push(UP.clone());
      this.sideR.push(s.clone());
      this.roll.push(0);
      this.lengths.push((i / this.S) * approxLen);
    }

    this.halfW = new Array(this.S).fill(this.def.width * 0.5);
    for (const wv of this.def.widths ?? []) {
      const center = (wv.s * this.S) | 0;
      const span = Math.round(this.S * 0.12);
      for (let k = -span; k <= span; k++) {
        const idx = ((center + k) % this.S + this.S) % this.S;
        const f = 0.5 + 0.5 * Math.cos((Math.abs(k) / span) * Math.PI);
        this.halfW[idx] += wv.extra * f * 0.5;
      }
    }

    // Roll per wallride e loop
    for (const f of this.def.features) {
      if (f.type !== 'wallride' && f.type !== 'loop') continue;
      const i0 = Math.floor(f.s0 * this.S);
      const i1 = Math.ceil(f.s1 * this.S);
      const mid = ((i0 + i1) / 2) | 0;
      let dir = 0;
      if (f.type === 'wallride') {
        const a = this.tang[(mid - 12 + this.S) % this.S];
        const b = this.tang[(mid + 12) % this.S];
        const d = b.clone().sub(a);
        dir = Math.sign(d.dot(this.side[mid])) || 1;
      }
      const n = i1 - i0;
      for (let i = i0; i <= i1; i++) {
        const idx = ((i % this.S) + this.S) % this.S;
        const t = Math.max(0, Math.min(1, (i - i0) / Math.max(1, n)));
        if (f.type === 'wallride') {
          this.roll[idx] = -dir * 1.12 * Math.pow(Math.sin(Math.PI * t), 0.75);
        } else {
          this.roll[idx] = TWO_PI * smooth(t);
        }
      }
    }

    for (let i = 0; i < this.S; i++) {
      const r = this.roll[i];
      const sr = this.side[i].clone().multiplyScalar(Math.cos(r)).addScaledVector(UP, Math.sin(r));
      const un = UP.clone().multiplyScalar(Math.cos(r)).addScaledVector(this.side[i], -Math.sin(r));
      this.sideR[i] = sr;
      this.upN[i] = un;
    }

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
    const m = this.def.width * 0.5 + 24;
    this.bounds = { minX: minX - m, maxX: maxX + m, minZ: minZ - m, maxZ: maxZ + m };

    for (const pd of this.def.platforms ?? []) {
      this.platforms.push({ ...pd, lat: 0 });
    }
  }

  // ---------------- QUERY ----------------

  wrapS(s: number): number {
    let x = s % 1;
    if (x < 0) x += 1;
    return x;
  }

  private idx(s: number): number {
    const w = this.wrapS(s);
    return Math.min(this.S - 1, Math.floor(w * this.S));
  }

  frameAt(s: number): { i: number; pos: THREE.Vector3; tang: THREE.Vector3; fwdH: THREE.Vector3; side: THREE.Vector3; halfW: number; roll: number; upN: THREE.Vector3 } {
    const w = this.wrapS(s);
    const fi = w * this.S;
    const i0 = Math.floor(fi) % this.S;
    const i1 = (i0 + 1) % this.S;
    const f = fi - Math.floor(fi);
    const pos = this.pts[i0].clone().lerp(this.pts[i1], f);
    const tang = this.tang[i0].clone().lerp(this.tang[i1], f).normalize();
    const fwdH = this.fwdH[i0].clone().lerp(this.fwdH[i1], f).normalize();
    const side = this.side[i0].clone().lerp(this.side[i1], f).normalize();
    const roll = this.roll[i0] * (1 - f) + this.roll[i1] * f;
    const upN = this.upN[i0].clone().lerp(this.upN[i1], f).normalize();
    return { i: i0, pos, tang, fwdH, side, halfW: this.halfW[i0] * (1 - f) + this.halfW[i1] * f, roll, upN };
  }

  posAt(s: number, lat: number, out = new THREE.Vector3()): THREE.Vector3 {
    const w = this.wrapS(s);
    const fi = w * this.S;
    const i0 = Math.floor(fi) % this.S;
    const i1 = (i0 + 1) % this.S;
    const f = fi - Math.floor(fi);
    const p = this.pts[i0].clone().lerp(this.pts[i1], f);
    const sr = this.sideR[i0].clone().lerp(this.sideR[i1], f).normalize();
    return out.copy(p).addScaledVector(sr, lat);
  }

  /** Posizione sul piano orizzontale (per item/minimappa) */
  posAtFlat(s: number, lat: number): THREE.Vector3 {
    const f = this.frameAt(s);
    return f.pos.clone().addScaledVector(f.side, lat);
  }

  getHalfW(s: number): number {
    const w = this.wrapS(s);
    const fi = w * this.S;
    const i0 = Math.floor(fi) % this.S;
    const i1 = (i0 + 1) % this.S;
    const f = fi - Math.floor(fi);
    return this.halfW[i0] * (1 - f) + this.halfW[i1] * f;
  }

  locate(x: number, z: number, hint: number, win = 26, y = Number.NaN): Located {
    const S = this.S;
    let best = -1, bestT = 0;
    let bestD = Infinity;
    const first = win < 0 || hint < 0 ? 0 : -win;
    const last = win < 0 || hint < 0 ? S - 1 : win;
    for (let k = first; k <= last; k++) {
      const i = win < 0 || hint < 0 ? k : ((hint + k) % S + S) % S;
      const a = this.pts[i], b = this.pts[(i + 1) % S];
      const vx = b.x - a.x, vz = b.z - a.z;
      const denom = vx * vx + vz * vz;
      const t = denom > 1e-8 ? Math.max(0, Math.min(1, ((x-a.x)*vx + (z-a.z)*vz) / denom)) : 0;
      const px = a.x + vx*t, pz = a.z + vz*t;
      const dy = Number.isFinite(y) ? (y - (a.y + (b.y-a.y)*t)) : 0;
      const d = (x-px)**2 + (z-pz)**2 + dy*dy*0.35;
      if (d < bestD) { bestD = d; best = i; bestT = t; }
    }
    const next = (best + 1) % S;
    const p = this.pts[best].clone().lerp(this.pts[next], bestT);
    const side = this.sideR[best].clone().lerp(this.sideR[next], bestT).normalize();
    const lat = (x - p.x) * side.x + (z - p.z) * side.z;
    let s = (this.lengths[best] + (this.length / S) * bestT) / this.length;
    if (s < 0) s += 1;
    const hw = this.halfW[best] * (1-bestT) + this.halfW[next] * bestT;
    const roll = this.roll[best] * (1-bestT) + this.roll[next] * bestT;
    let groundY = p.y;
    if (Math.abs(lat) <= hw) {
      groundY = p.y + lat * Math.sin(roll);
    } else {
      const drop = Math.min(1, (Math.abs(lat) - hw) / 10);
      const edgeY = p.y + Math.sign(lat) * hw * Math.sin(roll);
      groundY = edgeY * (1 - drop) + this.def.groundY * drop;
    }
    return { i: best, s, lat, groundY, onRoad: Math.abs(lat) <= hw };
  }

  featuresOf(type: FeatureType): TrackFeature[] {
    return this.def.features.filter((f) => f.type === type);
  }

  featureAt(type: FeatureType, s: number): TrackFeature | null {
    for (const f of this.def.features) {
      if (f.type === type && s >= f.s0 && s <= f.s1) return f;
    }
    return null;
  }

  isGap(s: number): boolean {
    return this.featureAt('gap', s) !== null;
  }

  wallrideAt(s: number): TrackFeature | null {
    return this.featureAt('wallride', s);
  }

  /** Restituisce il rialzo del terreno sulla rampa (o 0) e se è presente una rampa */
  rampAt(s: number, lat: number): { lift: number; feature: TrackFeature | null; atEnd: boolean } {
    for (const f of this.def.features) {
      if (f.type !== 'ramp') continue;
      if (s < f.s0 || s > f.s1) continue;
      const hw = this.getHalfW(s);
      const l0 = (f.lat0 ?? -0.55) * hw;
      const l1 = (f.lat1 ?? 0.55) * hw;
      if (lat < l0 || lat > l1) continue;
      const t = (s - f.s0) / Math.max(0.0001, f.s1 - f.s0);
      const h = f.height ?? 1.6;
      return { lift: h * t, feature: f, atEnd: t > 0.93 };
    }
    return { lift: 0, feature: null, atEnd: false };
  }

  platformSupport(s: number, lat: number): number | null {
    if (!this.isGap(s)) return null;
    for (const p of this.platforms) {
      let ds = Math.abs(s - p.s);
      ds = Math.min(ds, 1 - ds) * this.length;
      if (ds <= p.halfLen && Math.abs(lat - p.lat) <= p.halfWid) {
        return this.posAt(p.s, p.lat).y;
      }
    }
    return null;
  }

  // ---------------- BUILD SCENE ----------------

  private themeMaterials(): { road: THREE.Material; curb: THREE.Material; wall: THREE.Material; ground: THREE.Material } {
    const th = this.def.theme;
    if (th === 'rainbow') {
      const road = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        side: THREE.DoubleSide,
        transparent: true,
        vertexShader: `
          varying vec2 vUv;
          void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
        `,
        fragmentShader: `
          uniform float uTime;
          varying vec2 vUv;
          vec3 hsl2rgb(vec3 c){
            vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0);
            return c.z + c.y*(rgb-0.5)*(1.0-abs(2.0*c.z-1.0));
          }
          void main(){
            float h = fract(vUv.y*4.0 - uTime*0.12 + sin(vUv.x*6.28 + vUv.y*20.0 + uTime)*0.06);
            vec3 col = hsl2rgb(vec3(h, 0.85, 0.62));
            float shine = smoothstep(0.0,0.25,abs(vUv.x-0.5)*2.0);
            gl_FragColor = vec4(col*(0.85+0.3*shine), 0.94);
          }
        `,
      });
      this.animated.push({ mat: road as THREE.ShaderMaterial, base: 0 });
      const curb = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const wall = new THREE.MeshBasicMaterial({ color: 0xff5fd8 });
      const ground = new THREE.MeshBasicMaterial({ color: 0x05050f });
      return { road, curb, wall, ground };
    }
    if (th === 'beach') {
      const sp = tunedPBR(getSandPBR(), 1, 1);
      const road = roadMaterial(sp, 0xf6ead0, 1.15);
      const cp = tunedPBR(getCurbPBR('yellow'), 1, 1);
      const curb = new THREE.MeshStandardMaterial({ map: cp.map, roughnessMap: cp.roughnessMap, normalMap: cp.normalMap, roughness: 1, metalness: 0.02 });
      const wall = new THREE.MeshStandardMaterial({ color: 0xa9713c, roughnessMap: tunedPBR(getSandPBR(), 2, 1).roughnessMap, roughness: 0.85, metalness: 0.02 });
      const gp = tunedPBR(getSandPBR(), 26, 26);
      const ground = roadMaterial(gp, 0xf2e2be, 1.0);
      return { road, curb, wall, ground };
    }
    if (th === 'castle') {
      const rp = tunedPBR(getRockPBR(), 1, 1);
      const road = roadMaterial(rp, 0x8a8494, 1.6);
      const cp = tunedPBR(getCurbPBR('yellow'), 1, 1);
      const curb = new THREE.MeshStandardMaterial({ map: cp.map, roughnessMap: cp.roughnessMap, normalMap: cp.normalMap, roughness: 1 });
      const wp = tunedPBR(getRockPBR(), 3, 1);
      const wall = new THREE.MeshStandardMaterial({ map: wp.map, roughnessMap: wp.roughnessMap, normalMap: wp.normalMap, normalScale: new THREE.Vector2(1.4, 1.4), color: 0x9a90a8, roughness: 1, metalness: 0.08 });
      const ground = new THREE.MeshStandardMaterial({ color: 0xc73a10, roughness: 1, emissive: 0x6a1400, emissiveIntensity: 0.8 });
      return { road, curb, wall, ground };
    }
    if (th === 'arena') {
      const ap = tunedPBR(getAsphaltPBR(), 1, 1);
      const road = roadMaterial(ap, 0xd8d8e0, 1.2);
      const cp = tunedPBR(getCurbPBR('red'), 1, 1);
      const curb = new THREE.MeshStandardMaterial({ map: cp.map, roughnessMap: cp.roughnessMap, normalMap: cp.normalMap, roughness: 1 });
      const wall = new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.35, metalness: 0.3 });
      const gp = tunedPBR(getGrassPBR(), 36, 36);
      const ground = roadMaterial(gp, 0xffffff, 1.1);
      return { road, curb, wall, ground };
    }
    // circuit / freeroam
    const ap = tunedPBR(getAsphaltPBR(), 1, 1);
    const road = roadMaterial(ap, 0xffffff, 1.3);
    const cp = tunedPBR(getCurbPBR('red'), 1, 1);
    const curb = new THREE.MeshStandardMaterial({ map: cp.map, roughnessMap: cp.roughnessMap, normalMap: cp.normalMap, roughness: 1, metalness: 0.03 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.05 });
    const gp = tunedPBR(getGrassPBR(), th === 'freeroam' ? 48 : 60, th === 'freeroam' ? 48 : 60);
    const ground = roadMaterial(gp, 0xffffff, 1.1);
    return { road, curb, wall, ground };
  }

  private buildScene(): void {
    const th = this.def.theme;
    const mats = this.themeMaterials();
    const S = this.S;
    this.group.name = `track-${this.def.id}`;

    // ---- Ground / water / lava plane ----
    if (th !== 'rainbow') {
      const isBeach = th === 'beach';
      const isCastle = th === 'castle';
      if (isBeach) {
        const g = new THREE.PlaneGeometry(900, 900);
        const gm = new THREE.MeshStandardMaterial({ color: 0xe2c27a, roughness: 1 });
        const oceanMat = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
          fragmentShader: `
            uniform float uTime; varying vec2 vUv;
            void main(){
              float w = sin(vUv.x*160.0+uTime*1.3)*0.5+0.5;
              float w2 = sin(vUv.y*140.0-uTime*1.1+sin(vUv.x*40.0))*0.5+0.5;
              vec3 a = vec3(0.05,0.42,0.72); vec3 b = vec3(0.18,0.72,0.92);
              gl_FragColor = vec4(mix(a,b,w*0.5+w2*0.5),1.0);
            }
          `,
        });
        this.animated.push({ mat: oceanMat, base: 0 });
        const ocean = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), oceanMat);
        ocean.rotation.x = -Math.PI / 2;
        ocean.position.y = this.def.groundY + 0.25;
        this.group.add(ocean);
        const land = new THREE.Mesh(g, mats.ground);
        land.rotation.x = -Math.PI / 2;
        land.position.y = this.def.groundY - 0.6;
        land.receiveShadow = true;
        void gm;
        this.group.add(land);
      } else if (isCastle) {
        const lavaMat = new THREE.ShaderMaterial({
          uniforms: { uTime: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
          fragmentShader: `
            uniform float uTime; varying vec2 vUv;
            void main(){
              float n = sin(vUv.x*90.0+uTime*0.8)*sin(vUv.y*70.0-uTime*0.6);
              float n2 = sin((vUv.x+vUv.y)*120.0+uTime*1.4);
              vec3 hot = vec3(1.0,0.85,0.25); vec3 cold = vec3(0.75,0.12,0.02);
              gl_FragColor = vec4(mix(cold,hot,clamp(0.5+0.35*n+0.25*n2,0.0,1.0)),1.0);
            }
          `,
        });
        this.animated.push({ mat: lavaMat, base: 0 });
        const lava = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), lavaMat);
        lava.rotation.x = -Math.PI / 2;
        lava.position.y = this.def.groundY + 0.4;
        this.group.add(lava);
      } else {
        const gp = new THREE.PlaneGeometry(1000, 1000);
        const gset = tunedPBR(getGrassPBR(), 60, 60);
        const gm = new THREE.MeshStandardMaterial({ map: gset.map, roughnessMap: gset.roughnessMap, normalMap: gset.normalMap, roughness: 1 });
        const g = new THREE.Mesh(gp, mats.ground);
        if (th === 'arena' || th === 'freeroam') {
          const g2 = new THREE.Mesh(gp, gm);
          g2.rotation.x = -Math.PI / 2;
          g2.position.y = this.def.groundY - 0.35;
          g2.receiveShadow = true;
          this.group.add(g2);
        } else {
          g.rotation.x = -Math.PI / 2;
          g.position.y = this.def.groundY - 0.05;
          g.receiveShadow = true;
          this.group.add(g);
        }
      }
    }

    // ---- Road ribbon ----
    const roadGeo = this.buildRoadGeometry();
    const roadMesh = new THREE.Mesh(roadGeo, mats.road);
    roadMesh.renderOrder = 0;
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // ---- Curbs ----
    if (th !== 'rainbow') {
      const curbGeo = this.buildCurbGeometry();
      const curbMat = mats.curb;
      const curbMesh = new THREE.Mesh(curbGeo, curbMat);
      curbMesh.receiveShadow = true;
      curbMesh.castShadow = true;
      this.group.add(curbMesh);
    }

    // ---- Walls ----
    if (this.def.wallMode === 'walls') {
      const wallGeo = this.buildWallGeometry(1.35);
      let wallMat = mats.wall;
      if (th === 'circuit') {
        wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
      } else if (th === 'arena') {
        wallMat = new THREE.MeshStandardMaterial({ color: 0x3a7be0, roughness: 0.5, side: THREE.DoubleSide });
      } else {
        wallMat = new THREE.MeshStandardMaterial({ color: th === 'beach' ? 0x9a6b3b : 0x3a3242, roughness: 0.85, side: THREE.DoubleSide });
      }
      const wallMesh = new THREE.Mesh(wallGeo, wallMat);
      wallMesh.receiveShadow = true;
      wallMesh.castShadow = true;
      this.group.add(wallMesh);
      // Barriere magnetiche per wall-ride
      for (const f of this.featuresOf('wallride')) {
        const barrier = this.buildFeatureStrip(f, mats.wall, 0, 0, true);
        if (barrier) {
          barrier.material = new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, wireframe: false });
          barrier.position.y = 0;
          this.group.add(barrier);
          // griglia luminosa sopra il muro
          const top = this.buildWallRibbonInRange(f, 2.6, 0x35e0ff);
          if (top) this.group.add(top);
        }
      }
    }

    // ---- Start / finish line ----
    this.buildStartLine();

    // ---- Features visuals ----
    this.buildFeatures();

    // ---- Decorations ----
    this.buildDecor();

    // ---- Coins ----
    this.buildCoins();
  }

  private buildRoadGeometry(): THREE.BufferGeometry {
    const S = this.S;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const vRepeatLen = 7.5;
    const quadSkipped: boolean[] = [];
    for (let i = 0; i < S; i++) {
      const sMid = ((i + 0.5) % S) / S;
      let skip = false;
      if (this.def.theme !== 'arena' && this.isGap(sMid)) {
        // I gap non hanno strada (tranne zone con piattaforme: comunque buco)
        skip = true;
      }
      // i gap non vengono generati: salto la coppia di indici
      const pL = this.pts[i].clone().addScaledVector(this.sideR[i], -this.halfW[i]);
      const pR = this.pts[i].clone().addScaledVector(this.sideR[i], this.halfW[i]);
      pos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      const v = (i / S) * (this.length / vRepeatLen);
      uv.push(0, v, 1, v);
      quadSkipped.push(skip);
    }
    for (let i = 0; i < S; i++) {
      const j = (i + 1) % S;
      const sMid = ((i + 0.5) % S) / S;
      if (quadSkipped[i] || quadSkipped[j]) continue;
      if (this.def.theme !== 'arena' && this.isGap(sMid)) continue;
      const a = i * 2, b = i * 2 + 1, c = j * 2, d = j * 2 + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildCurbGeometry(): THREE.BufferGeometry {
    const S = this.S;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const curbW = 1.1;
    for (const sideSign of [-1, 1]) {
      for (let i = 0; i < S; i++) {
        const j = (i + 1) % S;
        const sMid = ((i + 0.5) % S) / S;
        if (this.isGap(sMid)) continue;
        const v0 = i * 0.0625;
        const v1 = (i + 1) * 0.0625;
        for (const [ii, vv] of [[i, v0], [j, v1]] as [number, number][]) {
          const hw = this.halfW[ii] + 0.06;
          const inner = this.pts[ii].clone().addScaledVector(this.sideR[ii], sideSign * hw);
          const outer = this.pts[ii].clone().addScaledVector(this.sideR[ii], sideSign * (hw + curbW));
          inner.y += 0.05;
          outer.y += 0.09;
          pos.push(inner.x, inner.y, inner.z, outer.x, outer.y, outer.z);
          uv.push(0, vv, 1, vv);
        }
        const base = pos.length / 3 - 4;
        idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildWallGeometry(height: number): THREE.BufferGeometry {
    const S = this.S;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const stripe = 4;
    for (const sideSign of [-1, 1]) {
      for (let i = 0; i < S; i++) {
        const j = (i + 1) % S;
        const sMid = ((i + 0.5) % S) / S;
        if (this.isGap(sMid)) continue;
        const c = ((i / stripe) | 0) % 2 === 0
          ? (sideSign < 0 ? [0.15, 0.5, 0.95] : [0.95, 0.2, 0.2])
          : [0.96, 0.96, 0.96];
        for (const ii of [i, j]) {
          const lat = sideSign * (this.halfW[ii] + 1.2);
          const base = this.pts[ii].clone().addScaledVector(this.side[ii], lat);
          const top = base.clone();
          top.y += height;
          pos.push(base.x, base.y, base.z, top.x, top.y, top.z);
          col.push(...c, ...c);
        }
        const b = pos.length / 3 - 4;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildWallRibbonInRange(f: TrackFeature, height: number, color: number): THREE.Mesh | null {
    const S = this.S;
    const i0 = Math.floor(f.s0 * S);
    const i1 = Math.ceil(f.s1 * S);
    const mid = ((i0 + i1) / 2) | 0;
    const a = this.tang[(mid - 12 + S) % S];
    const b = this.tang[(mid + 12) % S];
    const dir = Math.sign(b.clone().sub(a).dot(this.side[mid])) || 1;
    const outer = -dir; // lato esterno
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = i0; i <= i1; i++) {
      const ii = ((i % S) + S) % S;
      const lat = outer * (this.halfW[ii] + 1.15);
      const base = this.pts[ii].clone().addScaledVector(this.sideR[ii], lat + outer * 0.6);
      const topPos = base.clone().addScaledVector(UP, height);
      pos.push(base.x, base.y, base.z, topPos.x, topPos.y, topPos.z);
    }
    for (let k = 0; k < i1 - i0; k++) {
      const bb = k * 2;
      idx.push(bb, bb + 2, bb + 1, bb + 1, bb + 2, bb + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    return m;
  }

  private buildStartLine(): void {
    const f = this.frameAt(0);
    const tex = checkerTexture(10);
    const geo = new THREE.PlaneGeometry(f.halfW * 2, 2.4);
    const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.05 });
    const line = new THREE.Mesh(geo, mat);
    line.rotation.x = -Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.copy(f.pos);
    holder.position.y += 0.07;
    const yaw = Math.atan2(f.fwdH.x, f.fwdH.z);
    holder.rotation.y = yaw;
    line.rotation.z = Math.PI / 2;
    holder.add(line);
    this.group.add(holder);
  }

  /** Costruisce una striscia (pannello) sopra la strada per feature localizzate. */
  private buildFeatureStrip(f: TrackFeature, _mat: THREE.Material, yOff = 0.06, _x = 0, tall = false): THREE.Mesh | null {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const steps = 6;
    for (const sideSign of [-1, 1]) {
      void sideSign;
    }
    for (let k = 0; k <= steps; k++) {
      const s = f.s0 + ((f.s1 - f.s0) * k) / steps;
      const fr = this.frameAt(s);
      const lat0 = (f.lat0 ?? -0.5) * fr.halfW;
      const lat1 = (f.lat1 ?? 0.5) * fr.halfW;
      const a = fr.pos.clone().addScaledVector(fr.side, lat0);
      const b = fr.pos.clone().addScaledVector(fr.side, lat1);
      if (tall) {
        const h = 4.5;
        a.y += h; b.y += h;
      } else {
        a.y += yOff; b.y += yOff;
      }
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      uv.push(0, k / steps, 1, k / steps);
    }
    for (let k = 0; k < steps; k++) {
      const b = k * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true }));
    return m;
  }

  private buildFeatures(): void {
    const th = this.def.theme;
    // Boost pads
    const boostTex = boostPadTexture();
    for (const f of this.featuresOf('boost')) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({ map: boostTex, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
      const mesh = this.makeDecalMesh(f, geo, 0.08);
      mesh.material = mat as unknown as THREE.Material;
      (mesh as THREE.Mesh).material = mat;
      this.group.add(mesh);
      const base = mesh as THREE.Mesh;
      base.geometry = geo;
      (base as unknown as { _tex: boolean })._tex = true;
      this.animated.push({ mat, base: 0.85 });
    }
    // Glide panels
    const glideTex = glidePadTexture();
    for (const f of this.featuresOf('glide')) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({ map: glideTex, transparent: true, opacity: 0.95, side: THREE.DoubleSide });
      const mesh = this.makeDecalMesh(f, geo, 0.09);
      mesh.material = mat;
      this.group.add(mesh);
      this.animated.push({ mat: mat as unknown as THREE.MeshBasicMaterial, base: 0.85 });
    }
    // Underwater surface
    for (const f of this.featuresOf('underwater')) {
      const steps = 12;
      const pos: number[] = [];
      const idx: number[] = [];
      let maxY = -Infinity;
      for (let k = 0; k <= steps; k++) {
        const s = f.s0 + ((f.s1 - f.s0) * k) / steps;
        const fr = this.frameAt(s);
        maxY = Math.max(maxY, fr.pos.y);
        const a = fr.pos.clone().addScaledVector(fr.side, -(fr.halfW + 6));
        const b = fr.pos.clone().addScaledVector(fr.side, fr.halfW + 6);
        pos.push(a.x, 0, a.z, b.x, 0, b.z);
        uvPush(pos, pos.length, s * this.length);
      }
      const waterY = maxY + 5.5;
      for (let i = 1; i < pos.length; i += 3) pos[i] = waterY;
      for (let k = 0; k < steps; k++) {
        const b = k * 2;
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: 0x2aa8ff, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false,
      }));
      m.renderOrder = 2;
      this.group.add(m);
    }
    // Ramps (cunei)
    for (const f of this.featuresOf('ramp')) {
      this.buildRampMesh(f);
    }
    // Pipes (tubi warp)
    for (const f of this.featuresOf('pipe')) {
      const p1 = this.posAt(f.s0, ((f.lat0 ?? 0.6) + (f.lat1 ?? 0.9)) * 0.5 * this.getHalfW(f.s0));
      const p2 = this.posAt(f.toS ?? f.s1 + 0.05, (f.toLat ?? 0.5) * this.getHalfW(f.toS ?? f.s1));
      const green = new THREE.MeshStandardMaterial({ color: 0x2fae4f, roughness: 0.5 });
      const pipe1 = this.makePipeMesh(green);
      pipe1.position.copy(p1);
      pipe1.position.y += 1.2;
      this.group.add(pipe1);
      const pipe2 = this.makePipeMesh(green);
      pipe2.position.copy(p2);
      pipe2.position.y += 1.2;
      this.group.add(pipe2);
      // pannello indicatore
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({ color: 0x35ff8a, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const mesh = this.makeDecalMesh({ ...f, lat0: f.lat0, lat1: f.lat1 }, geo, 0.1);
      mesh.material = mat;
      this.group.add(mesh);
    }
    // Moving platforms
    for (const p of this.platforms) {
      const geo = new THREE.BoxGeometry(p.halfWid * 2, 0.7, p.halfLen * 2);
      const mat = new THREE.MeshStandardMaterial({
        color: th === 'castle' ? 0x7a3a2a : 0x6a8fd0,
        emissive: th === 'castle' ? 0x3a0f00 : 0x102040,
        roughness: 0.6,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const f = this.frameAt(p.s);
      mesh.rotation.y = Math.atan2(f.fwdH.x, f.fwdH.z);
      mesh.position.copy(f.pos);
      mesh.position.y -= 0.35;
      this.group.add(mesh);
      p.mesh = mesh;
    }
    // Visual marker for wallride zone on road: nothing extra needed
  }

  private buildRampMesh(f: TrackFeature): void {
    const h = f.height ?? 1.6;
    const fr0 = this.frameAt(f.s0);
    const fr1 = this.frameAt(f.s1);
    const l0a = (f.lat0 ?? -0.55) * fr0.halfW, l1a = (f.lat1 ?? 0.55) * fr0.halfW;
    const l0b = (f.lat0 ?? -0.55) * fr1.halfW, l1b = (f.lat1 ?? 0.55) * fr1.halfW;
    const a0 = fr0.pos.clone().addScaledVector(fr0.side, l0a); a0.y += 0.06;
    const b0 = fr0.pos.clone().addScaledVector(fr0.side, l1a); b0.y += 0.06;
    const a1 = fr1.pos.clone().addScaledVector(fr1.side, l0b); a1.y += h + 0.05;
    const b1 = fr1.pos.clone().addScaledVector(fr1.side, l1b); b1.y += h + 0.05;
    const pos = [
      a0.x, a0.y, a0.z, b0.x, b0.y, b0.z, a1.x, a1.y, a1.z, b1.x, b1.y, b1.z,
      a1.x, a1.y, a1.z, a1.x, a1.y - h, a1.z,
      b1.x, b1.y, b1.z, b1.x, b1.y - h, b1.z,
    ];
    const idx = [0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7, 8, 9, 10, 9, 11, 10];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    let color = 0xc98a4a;
    if (this.def.theme === 'castle') color = 0x7a2a22;
    else if (this.def.theme === 'rainbow') color = 0xff4fd8;
    else if (this.def.theme === 'circuit' || this.def.theme === 'freeroam') color = 0xffd23b;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.12 });
    const m = new THREE.Mesh(g, mat);
    this.group.add(m);
  }

  private makePipeMesh(mat: THREE.Material): THREE.Group {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.2, 16, 1, true), mat);
    body.position.y = 0;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.28, 8, 18), mat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.6;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.2, 16), new THREE.MeshBasicMaterial({ color: 0x06220f }));
    inner.position.y = 1.45;
    grp.add(body, rim, inner);
    return grp;
  }

  private makeDecalMesh(f: TrackFeature, _geo: THREE.PlaneGeometry, _yOff: number): THREE.Mesh {
    const steps = 6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const s = f.s0 + ((f.s1 - f.s0) * k) / steps;
      const fr = this.frameAt(s);
      const lat0 = (f.lat0 ?? -0.55) * fr.halfW;
      const lat1 = (f.lat1 ?? 0.55) * fr.halfW;
      const a = fr.pos.clone().addScaledVector(fr.side, lat0);
      const b = fr.pos.clone().addScaledVector(fr.side, lat1);
      a.y += 0.1; b.y += 0.1;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      uv.push(0, 1 - k / steps, 1, 1 - k / steps);
    }
    for (let k = 0; k < steps; k++) {
      const b = k * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    return mesh;
  }

  // ---------------- DECORATIONS ----------------

  private buildDecorLegacy(): void {
    const th = this.def.theme;
    const S = this.S;
    if (th === 'rainbow') {
      // stelle
      const starGeo = new THREE.BufferGeometry();
      const n = 900;
      const arr = new Float32Array(n * 3);
      const r = this.rng;
      for (let i = 0; i < n; i++) {
        const dir = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(320 + r() * 200);
        arr[i * 3] = dir.x; arr[i * 3 + 1] = dir.y; arr[i * 3 + 2] = dir.z;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: true, fog: false }));
      this.group.add(stars);
      // pianeti
      const planetCols = [0xff5f8f, 0xffd94a, 0x4fd8ff, 0x9a6bff, 0x53d769];
      for (let i = 0; i < 6; i++) {
        const s = i / 6 + 0.05;
        const fr = this.frameAt(s);
        const lat = (i % 2 === 0 ? 1 : -1) * (70 + r() * 40);
        const pl = new THREE.Mesh(
          new THREE.SphereGeometry(10 + r() * 12, 20, 14),
          new THREE.MeshStandardMaterial({ color: planetCols[i % planetCols.length], emissive: planetCols[i % planetCols.length], emissiveIntensity: 0.35, roughness: 0.8 }),
        );
        pl.position.copy(fr.pos).addScaledVector(fr.side, lat);
        pl.position.y += 12 + r() * 30;
        this.group.add(pl);
      }
      // archi neon
      for (let i = 0; i < 10; i++) {
        const s = i / 10;
        const fr = this.frameAt(s);
        const col = new THREE.Color().setHSL((i / 10) % 1, 0.9, 0.6);
        const torus = new THREE.Mesh(
          new THREE.TorusGeometry(fr.halfW + 3.5, 0.35, 8, 40),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
        );
        torus.position.copy(fr.pos);
        torus.position.y += 1.5;
        torus.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
        this.group.add(torus);
      }
      return;
    }

    // Alberi / decorazioni istanziate
    const r = this.rng;
    const treeCount = th === 'castle' ? 0 : th === 'arena' ? 0 : 90;
    if (treeCount > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.2, 6);
      const leafGeo = th === 'beach'
        ? new THREE.ConeGeometry(2.2, 2.6, 6)
        : new THREE.ConeGeometry(2.0, 4.0, 7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 1 });
      const leafMat = new THREE.MeshStandardMaterial({
        color: th === 'beach' ? 0x2fae4f : th === 'freeroam' ? 0x3f9e3a : 0x2f8f3f, roughness: 0.9,
      });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
      const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount);
      const m = new THREE.Matrix4();
      let placed = 0;
      let guard = 0;
      while (placed < treeCount && guard < treeCount * 12) {
        guard++;
        const s = r();
        const fr = this.frameAt(s);
        const sideSign = r() < 0.5 ? -1 : 1;
        const dist = fr.halfW + 7 + r() * 42;
        const lat = sideSign * dist;
        const p = fr.pos.clone().addScaledVector(fr.side, lat);
        if (this.isGap(s)) continue;
        // evita di finire in mezzo alla strada in un altro punto del tracciato
        const near = this.locate(p.x, p.z, -1, -1);
        if (Math.abs(near.lat) < this.halfW[near.i] + 5) continue;
        const scale = 0.8 + r() * 0.8;
        p.y = this.def.groundY;
        m.makeScale(scale, scale, scale);
        m.setPosition(p.x, p.y + 1.1 * scale, p.z);
        trunks.setMatrixAt(placed, m);
        m.makeScale(scale, scale, scale);
        m.setPosition(p.x, p.y + (2.2 + 1.9) * scale, p.z);
        leaves.setMatrixAt(placed, m);
        placed++;
      }
      trunks.count = placed;
      leaves.count = placed;
      this.group.add(trunks, leaves);
    }

    if (th === 'circuit' || th === 'freeroam') {
      // Spalti con pubblico vicino alla partenza e a metà pista
      const standPositions = [0.015, 0.5];
      const crowdPos: { x: number; y: number; z: number; phase: number }[] = [];
      for (const ss of standPositions) {
        for (const sideSign of [-1, 1]) {
          const fr = this.frameAt(ss);
          const lat = sideSign * (fr.halfW + 9);
          const center = fr.pos.clone().addScaledVector(fr.side, lat);
          const yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
          const stand = new THREE.Mesh(
            new THREE.BoxGeometry(4, 3, 16),
            new THREE.MeshStandardMaterial({ color: sideSign < 0 ? 0x2f6fd0 : 0xd7262b, roughness: 0.8 }),
          );
          stand.position.set(center.x, this.def.groundY + 1.5, center.z);
          stand.rotation.y = yaw;
          this.group.add(stand);
          // tettoia
          const roof = new THREE.Mesh(
            new THREE.BoxGeometry(5, 0.3, 17),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }),
          );
          roof.position.set(center.x, this.def.groundY + 5.4, center.z);
          roof.rotation.y = yaw;
          this.group.add(roof);
          for (let a = 0; a < 3; a++) {
            for (let b = 0; b < 12; b++) {
              const along = (b - 5.5) * 1.25;
              const rowLat = lat + sideSign * (a * 1.1 - 0.6);
              const pp = fr.pos.clone().addScaledVector(fr.side, rowLat).addScaledVector(fr.fwdH, along);
              crowdPos.push({ x: pp.x, y: this.def.groundY + 3.15 + a * 0.85, z: pp.z, phase: r() * 6.28 });
            }
          }
        }
      }
      if (crowdPos.length > 0) {
        const crowdGeo = new THREE.CapsuleGeometry(0.32, 0.7, 3, 6);
        const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
        const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdPos.length);
        const mm = new THREE.Matrix4();
        const col = new THREE.Color();
        const palette = [0xe52521, 0x2fae4f, 0x2a5bd7, 0xffd93b, 0xff7fbf, 0xffffff, 0xff9a3c];
        crowdPos.forEach((c, i) => {
          mm.makeTranslation(c.x, c.y, c.z);
          crowd.setMatrixAt(i, mm);
          col.setHex(palette[(r() * palette.length) | 0]);
          crowd.setColorAt(i, col);
        });
        if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
        this.group.add(crowd);
        this.crowd = crowd;
        this.crowdBase = crowdPos;
      }
    }

    if (th === 'castle') {
      // torri e rocce
      const towerMat = new THREE.MeshStandardMaterial({ color: 0x3a3242, roughness: 0.9 });
      const roofMat = new THREE.MeshStandardMaterial({ color: 0x7a1f1f, roughness: 0.8 });
      for (let i = 0; i < 8; i++) {
        const s = (i + 0.3) / 8;
        const fr = this.frameAt(s);
        const sideSign = i % 2 === 0 ? 1 : -1;
        const lat = sideSign * (fr.halfW + 14 + r() * 14);
        const p = fr.pos.clone().addScaledVector(fr.side, lat);
        p.y = this.def.groundY;
        const h = 12 + r() * 10;
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.6, h, 10), towerMat);
        tower.position.set(p.x, p.y + h / 2, p.z);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(4.2, 4.5, 10), roofMat);
        roof.position.set(p.x, p.y + h + 2.25, p.z);
        this.group.add(tower, roof);
      }
      // rocce
      const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a2430, roughness: 1 });
      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 50);
      const m = new THREE.Matrix4();
      for (let i = 0; i < 50; i++) {
        const s = r();
        const fr = this.frameAt(s);
        const lat = (r() < 0.5 ? -1 : 1) * (fr.halfW + 6 + r() * 28);
        const p = fr.pos.clone().addScaledVector(fr.side, lat);
        const near = this.locate(p.x, p.z, -1, -1);
        const sc = (near.onRoad ? 0.001 : 0.7 + r() * 1.4);
        m.makeScale(sc, sc, sc);
        m.setPosition(p.x, this.def.groundY + 0.6, p.z);
        rocks.setMatrixAt(i, m);
      }
      this.group.add(rocks);
      // luci torce
      for (const ss of [0.15, 0.55, 0.85]) {
        const fr = this.frameAt(ss);
        const p = fr.pos.clone().addScaledVector(fr.side, fr.halfW + 4);
        const torch = new THREE.PointLight(0xff7a1a, 60, 28, 2);
        torch.position.set(p.x, p.y + 4, p.z);
        this.group.add(torch);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb03a }));
        bulb.position.copy(torch.position);
        this.group.add(bulb);
      }
    }

    if (th === 'beach') {
      // palme: tronco curvo + ciuffi
      const n = 36;
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 5.5, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1 });
      const leafGeo = new THREE.SphereGeometry(1.9, 7, 5);
      leafGeo.scale(1.5, 0.28, 0.7);
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2fae4f, roughness: 0.85 });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
      const leaves = new THREE.InstancedMesh(leafGeo, leafMat, n * 5);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      let cnt = 0;
      let leafCnt = 0;
      let guard = 0;
      while (cnt < n && guard < 600) {
        guard++;
        const s = r();
        if (this.isGap(s)) continue;
        const fr = this.frameAt(s);
        const lat = (r() < 0.5 ? -1 : 1) * (fr.halfW + 6 + r() * 22);
        const p = fr.pos.clone().addScaledVector(fr.side, lat);
        const near = this.locate(p.x, p.z, -1, -1);
        if (Math.abs(near.lat) < this.halfW[near.i] + 4) continue;
        const sc = 0.8 + r() * 0.6;
        p.y = this.def.groundY;
        m.makeScale(sc, sc, sc);
        m.setPosition(p.x, p.y + 2.6 * sc, p.z);
        trunks.setMatrixAt(cnt, m);
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2 + r();
          q.setFromEuler(new THREE.Euler(0.35 + r() * 0.3, ang, 0));
          m.compose(new THREE.Vector3(p.x + Math.cos(ang) * 1.1, p.y + 5.3 * sc, p.z + Math.sin(ang) * 1.1), q, new THREE.Vector3(sc, sc, sc));
          leaves.setMatrixAt(leafCnt++, m);
        }
        cnt++;
      }
      trunks.count = cnt;
      leaves.count = leafCnt;
      this.group.add(trunks, leaves);
    }

    if (th === 'arena') {
      // pilastri decorativi fuori dall'arena
      const mat = new THREE.MeshStandardMaterial({ color: 0xffd94a, roughness: 0.5 });
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2;
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 10, 10), mat);
        const fr = this.frameAt((i / 10) % 1);
        pillar.position.set(fr.pos.x + Math.cos(ang) * 10, this.def.groundY + 5, fr.pos.z + Math.sin(ang) * 10);
        // fuori dal bordo: usa posizione radiale rispetto al centro
        const p = fr.pos.clone().addScaledVector(fr.side, fr.halfW + 8);
        pillar.position.set(p.x, this.def.groundY + 5, p.z);
        this.group.add(pillar);
      }
    }
  }

  /** Decorazioni stile Mario Kart 8 (nuvole, palme, tribune, arco, torre, cartelli). */
  private buildDecor(): void {
    const th = this.def.theme;
    if (th === 'rainbow') {
      this.buildDecorLegacy();
      return;
    }
    const res = buildMK8Decor(this, this.rng);
    this.flags = res.flags;
    this.crowd = res.crowd ?? null;
    this.crowdBase = res.crowdBase ?? [];
  }

  private buildCoins(): void {
    const list: typeof this.coins = [];
    const addCoin = (s: number, lat: number): void => {
      if (this.def.theme !== 'arena' && this.isGap(s)) return;
      const p = this.posAt(s, lat);
      list.push({ s, lat, x: p.x, y: p.y + 0.9, z: p.z, active: true, respawn: 0 });
    };
    if (this.def.freeRoamCoins) {
      // monete sulla strada
      for (const s of this.def.coinRows) {
        const hw = this.getHalfW(s);
        for (const lf of [-0.35, 0, 0.35]) addCoin(s, lf * hw);
      }
      // monete nascoste fuori pista
      const r = this.rng;
      for (let i = 0; i < 40; i++) {
        const s = r();
        const hw = this.getHalfW(s);
        const side = r() < 0.5 ? -1 : 1;
        const lat = side * (hw + 4 + r() * 26);
        addCoin(s, lat);
      }
    } else {
      for (const s of this.def.coinRows) {
        const hw = this.getHalfW(s);
        const row = (Math.abs(s * 1000) | 0) % 2 === 0 ? [-0.42, 0, 0.42] : [-0.25, 0.25];
        for (const lf of row) addCoin(s, lf * hw);
      }
    }
    this.coins = list;
    const geo = new THREE.CylinderGeometry(0.55, 0.55, 0.14, 16);
    geo.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd22b, emissive: 0xa06a00, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.3 });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    mesh.frustumCulled = false;
    this.coinMesh = mesh;
    this.group.add(mesh);
    this.updateCoinInstances(0);
  }

  collectCoin(idx: number, now: number): void {
    const c = this.coins[idx];
    if (!c || !c.active) return;
    c.active = false;
    c.respawn = now + 7;
  }

  private updateCoinInstances(time: number): void {
    if (!this.coinMesh) return;
    for (let i = 0; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (c.active) {
        this.coinQuat.setFromEuler(new THREE.Euler(0, time * 3 + i, 0));
        this.coinScale.set(1, 1, 1);
        this.coinMatrix.compose(new THREE.Vector3(c.x, c.y + Math.sin(time * 3 + i) * 0.12, c.z), this.coinQuat, this.coinScale);
      } else {
        this.coinScale.set(0.0001, 0.0001, 0.0001);
        this.coinMatrix.compose(new THREE.Vector3(c.x, c.y, c.z), this.coinQuat, this.coinScale);
      }
      this.coinMesh.setMatrixAt(i, this.coinMatrix);
    }
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  /** Aggiorna animazioni (chiamare ogni frame) */
  update(time: number, dt: number): void {
    for (const a of this.animated) {
      const m = a.mat as THREE.ShaderMaterial | THREE.MeshBasicMaterial;
      if ((m as THREE.ShaderMaterial).uniforms?.uTime) {
        (m as THREE.ShaderMaterial).uniforms.uTime.value = time;
      } else if ((m as THREE.MeshBasicMaterial).opacity !== undefined) {
        (m as THREE.MeshBasicMaterial).opacity = a.base + Math.sin(time * 6) * 0.12;
      }
    }
    for (const p of this.platforms) {
      p.lat = Math.sin(time * p.speed + (p.phase ?? 0)) * p.latAmp;
      if (p.mesh) {
        const fr = this.frameAt(p.s);
        const pos = fr.pos.clone().addScaledVector(fr.side, p.lat);
        p.mesh.position.set(pos.x, pos.y - 0.35, pos.z);
      }
    }
    for (const c of this.coins) {
      if (!c.active && c.respawn > 0 && time >= c.respawn) {
        c.active = true;
        c.respawn = 0;
      }
    }
    this.updateCoinInstances(time);
    // Pubblico e decorazioni restano fermi: il moto continuo non influiva sulla gara.
    void dt;
  }
}

function uvPush(_pos: number[], _len: number, _v: number): void {
  // segnaposto intenzionalmente vuoto? No: usato solo per il v dell'acqua.
}
