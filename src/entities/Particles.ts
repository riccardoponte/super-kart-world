import * as THREE from 'three';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  size: number;
  r: number; g: number; b: number;
  gravity: number; drag: number;
}

export interface EmitOptions {
  count?: number;
  speed?: number;
  spread?: number;
  life?: number;
  size?: number;
  color?: THREE.Color | number;
  gravity?: number;
  drag?: number;
  dir?: THREE.Vector3;
  radius?: number;
  up?: number;
  colorJitter?: number;
}

const MAX = 800;

export class Particles {
  points: THREE.Points;
  private pool: Particle[] = [];
  private active: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private geo: THREE.BufferGeometry;
  private lastDrawCount = 0;

  constructor() {
    this.positions = new Float32Array(MAX * 3);
    this.colors = new Float32Array(MAX * 3);
    this.sizes = new Float32Array(MAX);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float size;
        varying vec3 vColor;
        void main(){
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (260.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main(){
          vec2 d = gl_PointCoord - vec2(0.5);
          float r = length(d);
          if (r > 0.5) discard;
          float a = smoothstep(0.5, 0.0, r);
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    for (let i = 0; i < MAX; i++) {
      this.pool.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0, size: 1, r: 1, g: 1, b: 1, gravity: 0, drag: 1 });
    }
  }

  emit(x: number, y: number, z: number, opts: EmitOptions = {}): void {
    const count = opts.count ?? 6;
    const speed = opts.speed ?? 3;
    const spread = opts.spread ?? 1;
    const life = opts.life ?? 0.5;
    const size = opts.size ?? 0.35;
    const col = new THREE.Color(opts.color ?? 0xffffff);
    const gravity = opts.gravity ?? 0;
    const drag = opts.drag ?? 1.5;
    const dir = opts.dir;
    const radius = opts.radius ?? 0;
    for (let i = 0; i < count; i++) {
      if (this.active.length >= MAX) return;
      const p = this.pool.length > 0 ? this.pool.pop()! : this.active.shift()!;
      let dx = (Math.random() * 2 - 1) * spread;
      let dy = (Math.random() * 2 - 1) * spread * 0.6 + (opts.up ?? 0.3);
      let dz = (Math.random() * 2 - 1) * spread;
      if (dir) {
        dx += dir.x * 0.7;
        dy += dir.y * 0.7;
        dz += dir.z * 0.7;
      }
      const len = Math.hypot(dx, dy, dz) || 1;
      const sp = speed * (0.5 + Math.random() * 0.8);
      const ang = Math.random() * Math.PI * 2;
      p.x = x + Math.cos(ang) * Math.random() * radius;
      p.y = y + (Math.random() - 0.5) * radius * 0.5;
      p.z = z + Math.sin(ang) * Math.random() * radius;
      p.vx = (dx / len) * sp;
      p.vy = (dy / len) * sp;
      p.vz = (dz / len) * sp;
      p.maxLife = life * (0.6 + Math.random() * 0.6);
      p.life = p.maxLife;
      p.size = size * (0.6 + Math.random() * 0.8);
      p.r = col.r; p.g = col.g; p.b = col.b;
      if (opts.colorJitter) {
        const j = (Math.random() - 0.5) * opts.colorJitter;
        p.r = Math.max(0, Math.min(1, p.r + j));
        p.g = Math.max(0, Math.min(1, p.g + j));
        p.b = Math.max(0, Math.min(1, p.b + j));
      }
      p.gravity = gravity;
      p.drag = drag;
      this.active.push(p);
    }
  }

  update(dt: number): void {
    if (this.active.length === 0) {
      if (this.lastDrawCount !== 0) {
        this.geo.setDrawRange(0, 0);
        this.lastDrawCount = 0;
      }
      return;
    }
    const pos = this.positions;
    const col = this.colors;
    const sizes = this.sizes;
    let alive = 0;
    for (let i = 0; i < this.active.length; i++) {
      const p = this.active[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.pool.push(p);
        continue;
      }
      p.vy += p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      this.active[alive++] = p;
    }
    this.active.length = alive;
    let n = 0;
    for (let i = 0; i < alive && n < MAX; i++) {
      const p = this.active[i];
      pos[n * 3] = p.x;
      pos[n * 3 + 1] = p.y;
      pos[n * 3 + 2] = p.z;
      const f = p.life / p.maxLife;
      col[n * 3] = p.r * f;
      col[n * 3 + 1] = p.g * f;
      col[n * 3 + 2] = p.b * f;
      sizes[n] = p.size * (0.4 + 0.6 * f);
      n++;
    }
    this.geo.setDrawRange(0, n);
    this.lastDrawCount = n;
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('size') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
