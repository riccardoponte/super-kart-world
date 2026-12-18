import * as THREE from 'three';
import type { Kart } from './Kart';
import type { Track } from '../tracks/Track';

export interface ObstacleHazard {
  x: number;
  z: number;
  s: number;
  lat: number;
  radius: number;
}

interface Crab {
  s: number;
  phase: number;
  amp: number;
  speed: number;
  mesh: THREE.Group;
  x: number; y: number; z: number;
}

interface Thwomp {
  s: number;
  lat: number;
  phase: number;
  period: number;
  mesh: THREE.Group;
  x: number; y: number; z: number; baseY: number;
  slamming: boolean;
  hitCooldown: number;
}

export class Obstacles {
  group = new THREE.Group();
  crabs: Crab[] = [];
  thwomps: Thwomp[] = [];
  hazards: ObstacleHazard[] = [];
  private track: Track;

  constructor(track: Track) {
    this.track = track;
    const th = track.def.theme;
    if (th === 'beach') {
      const positions = [0.14, 0.41, 0.57, 0.78, 0.9];
      positions.forEach((s, i) => {
        if (track.isGap(s)) return;
        const mesh = this.makeCrab();
        this.group.add(mesh);
        this.crabs.push({ s, phase: i * 1.9, amp: 0.72, speed: 0.65 + (i % 3) * 0.14, mesh, x: 0, y: 0, z: 0 });
      });
    } else if (th === 'castle') {
      const positions = [0.09, 0.27, 0.54, 0.67, 0.92];
      positions.forEach((s, i) => {
        if (track.isGap(s)) return;
        const mesh = this.makeThwomp();
        this.group.add(mesh);
        this.thwomps.push({
          s, lat: i % 2 === 0 ? 0 : (i % 4 === 1 ? -2.5 : 2.5), phase: i * 0.7, period: 3.1 + (i % 2) * 0.5,
          mesh, x: 0, y: 0, z: 0, baseY: 0, slamming: false, hitCooldown: 0,
        });
      });
    }
  }

  private makeCrab(): THREE.Group {
    const g = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xe5452b, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0xb52a18, roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    const black = new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), red);
    body.scale.set(1.35, 0.72, 1.05);
    body.position.y = 0.9;
    g.add(body);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.8, 10, 8), dark);
    shell.scale.set(1.2, 0.4, 0.9);
    shell.position.set(0, 1.3, 0);
    g.add(shell);
    // zampe e chele
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 5), dark);
        leg.position.set(sx * (1.25 + i * 0.12), 0.55, -0.5 + i * 0.5);
        leg.rotation.z = sx * 0.9;
        leg.rotation.x = (i - 1) * 0.35;
        g.add(leg);
      }
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 6), red);
      arm.position.set(sx * 1.25, 1.0, 1.0);
      arm.rotation.x = 0.9;
      arm.rotation.z = sx * -0.4;
      g.add(arm);
      const claw = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), red);
      claw.scale.set(0.85, 0.6, 1.25);
      claw.position.set(sx * 1.45, 1.35, 1.55);
      g.add(claw);
      // occhi su steli
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 5), red);
      stalk.position.set(sx * 0.4, 1.55, 0.55);
      g.add(stalk);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), white);
      eye.position.set(sx * 0.4, 1.9, 0.6);
      g.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), black);
      pupil.position.set(sx * 0.4, 1.9, 0.76);
      g.add(pupil);
    }
    return g;
  }

  private makeThwomp(): THREE.Group {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0x6c6676, roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a3444, roughness: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
    const black = new THREE.MeshStandardMaterial({ color: 0x15121c });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 4.2), stone);
    g.add(body);
    // cornice
    const top = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.5, 4.8), dark);
    top.position.y = 1.5;
    g.add(top);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.4, 4.6), dark);
    bottom.position.y = -1.5;
    g.add(bottom);
    // spine
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.8, 6), white);
      sp.position.set(-1.4 + i * 0.95, 2.1, 0);
      g.add(sp);
    }
    // faccia (lato +Z)
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), white);
      eye.scale.set(1.1, 0.8, 0.4);
      eye.position.set(sx * 0.85, 0.35, 2.08);
      g.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 6), black);
      pupil.position.set(sx * 0.8, 0.35, 2.28);
      g.add(pupil);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.2, 0.2), dark);
      brow.position.set(sx * 0.85, 0.85, 2.12);
      brow.rotation.z = sx * 0.35;
      g.add(brow);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.42, 0.2), black);
    mouth.position.set(0, -0.55, 2.1);
    g.add(mouth);
    for (let i = 0; i < 5; i++) {
      const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 4), white);
      tooth.position.set(-0.64 + i * 0.32, -0.42, 2.2);
      tooth.rotation.x = Math.PI;
      g.add(tooth);
    }
    return g;
  }

  update(dt: number, time: number, karts: Kart[], onHit: (kart: Kart, kind: string) => void): void {
    const track = this.track;
    this.hazards.length = 0;

    for (const c of this.crabs) {
      const hw = track.getHalfW(c.s);
      const lat = Math.sin(time * c.speed + c.phase) * (hw - 2.6) * c.amp;
      const dir = Math.cos(time * c.speed + c.phase);
      const p = track.posAt(c.s, lat);
      const fr = track.frameAt(c.s);
      c.x = p.x; c.y = p.y; c.z = p.z;
      c.mesh.position.set(p.x, p.y + Math.abs(Math.sin(time * 6 + c.phase)) * 0.15, p.z);
      const yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z) + (dir >= 0 ? Math.PI / 2 : -Math.PI / 2);
      c.mesh.rotation.y = yaw;
      this.hazards.push({ x: p.x, z: p.z, s: c.s, lat, radius: 2.6 });
      for (const k of karts) {
        if (k.eliminated || k.finished) continue;
        if (k.invuln > 0 || k.star > 0 || k.bulletActive || k.spin > 0) continue;
        const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
        if (dx * dx + dz * dz < 6.5 && Math.abs(k.pos.y - p.y) < 2.2) {
          onHit(k, 'crab');
        }
      }
    }

    for (const t of this.thwomps) {
      t.hitCooldown -= dt;
      const cyc = (time + t.phase) % t.period;
      let lift: number;
      let slamming = false;
      if (cyc < 1.5) {
        lift = 5.2 + Math.sin(cyc * 4) * 0.1;
      } else if (cyc < 1.78) {
        lift = 5.2 * (1 - (cyc - 1.5) / 0.28);
        slamming = true;
      } else if (cyc < 2.4) {
        lift = 0.0;
      } else {
        const k = (cyc - 2.4) / (t.period - 2.4);
        lift = k * 5.2;
      }
      const fr = track.frameAt(t.s);
      const p = fr.pos.clone().addScaledVector(fr.side, t.lat);
      t.x = p.x; t.z = p.z; t.baseY = p.y; t.y = p.y + lift;
      t.slamming = slamming;
      t.mesh.position.set(p.x, p.y + lift + 1.9, p.z);
      t.mesh.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
      // schiacciamento al suolo
      const squash = lift < 0.6 ? 0.85 : 1;
      t.mesh.scale.set(1 + (1 - squash) * 0.4, squash, 1 + (1 - squash) * 0.4);
      if (lift < 1.4) {
        this.hazards.push({ x: p.x, z: p.z, s: t.s, lat: t.lat, radius: 3.4 });
        for (const k of karts) {
          if (k.eliminated || k.finished) continue;
          if (k.invuln > 0 || k.star > 0 || k.bulletActive || k.spin > 0) continue;
          const dx = k.pos.x - p.x, dz = k.pos.z - p.z;
          if (dx * dx + dz * dz < 8.5 && Math.abs(k.pos.y - p.y) < 2.4 && t.hitCooldown <= 0) {
            t.hitCooldown = 0.4;
            onHit(k, 'thwomp');
          }
        }
      }
    }
  }

  dispose(): void {
    // geometry/materiali condivisi: il GC libera con il gruppo
  }
}
