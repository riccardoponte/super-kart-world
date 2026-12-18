import * as THREE from 'three';
import type { Track } from './Track';
import {
  getBuildingPBR,
  getRockPBR,
  makeScreenTexture,
  makeChevronTexture,
  makeCheckerFlagTexture,
} from '../core/TextureFactory';

/**
 * Scenografia bordo pista in stile Mario Kart 8:
 * nuvole 3D stratificate, palme con fronde, alberi, pali della luce,
 * pannelli direzionali luminosi, tribune coperte con vetrate, arco di
 * partenza con maxi-schermo, torre di controllo, pit building, castello.
 */

export interface DecorResult {
  flags: { obj: THREE.Object3D; base: number; phase: number }[];
  crowd?: THREE.InstancedMesh | null;
  crowdBase?: { x: number; y: number; z: number; phase: number }[];
}

// scenografia: materiale standard lucido con riflessi env (molto piu' leggero del clearcoat Physical)
function glossy(color: number, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.24, envMapIntensity: 1.5, ...opts });
}

function glassPane(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x8fd0ff, metalness: 0.9, roughness: 0.07, envMapIntensity: 2.0,
  });
}

function lampMat(color: number, intensity = 2.8): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x222222, emissive: color, emissiveIntensity: intensity, roughness: 0.4, metalness: 0.1 });
}

function steel(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x2a2e3a, roughness: 0.4, metalness: 0.75 });
}

function box(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function cyl(parent: THREE.Object3D, r1: number, r2: number, h: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 10): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function setShadows(obj: THREE.Object3D, cast = true, receive = false): void {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}

function trackCenter(track: Track): THREE.Vector3 {
  const c = new THREE.Vector3();
  for (const p of track.pts) c.add(p);
  return c.multiplyScalar(1 / track.pts.length);
}

// ---------------------------------------------------------------------------
// NUVOLE 3D STRATIFICATE
// ---------------------------------------------------------------------------
function buildClouds(track: Track, rng: () => number): void {
  const clusters = 24;
  const per = 7;
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 1, metalness: 0, emissive: 0xcfe4ff, emissiveIntensity: 0.42, fog: false,
  });
  const inst = new THREE.InstancedMesh(geo, mat, clusters * per);
  const center = trackCenter(track);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let c = 0; c < clusters; c++) {
    const ang = rng() * Math.PI * 2;
    const rad = 130 + rng() * 320;
    const cx = center.x + Math.cos(ang) * rad;
    const cz = center.z + Math.sin(ang) * rad;
    const cy = 78 + rng() * 78;
    const baseS = 9 + rng() * 12;
    for (let k = 0; k < per; k++) {
      dummy.position.set(
        cx + (rng() - 0.5) * baseS * 3.4,
        cy + (rng() - 0.5) * baseS * 0.45,
        cz + (rng() - 0.5) * baseS * 2.2,
      );
      dummy.scale.set(baseS * (0.75 + rng() * 0.7), baseS * (0.35 + rng() * 0.25), baseS * (0.7 + rng() * 0.6));
      dummy.updateMatrix();
      inst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  inst.count = idx;
  inst.frustumCulled = false;
  inst.castShadow = false;
  inst.receiveShadow = false;
  track.group.add(inst);
}

// ---------------------------------------------------------------------------
// PALME (fronde multiple realistiche) E ALBERI
// ---------------------------------------------------------------------------
function makeFrondGeometry(): THREE.BufferGeometry {
  const steps = 7;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = t * 3.4;
    const y = -1.5 * t * t + 0.35 * t;
    const w = 0.46 * Math.pow(1 - t, 0.55) + 0.03;
    pos.push(x, y, -w, x, y, w);
  }
  for (let i = 0; i < steps; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildPalms(track: Track, rng: () => number): void {
  const n = 34;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 2.9, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.95 });
  const trunk2Geo = new THREE.CylinderGeometry(0.16, 0.24, 2.4, 8);
  const frondGeo = makeFrondGeometry();
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.7, side: THREE.DoubleSide });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
  const trunks2 = new THREE.InstancedMesh(trunk2Geo, trunkMat, n);
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, n * 9);
  const nutGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const nuts = new THREE.InstancedMesh(nutGeo, new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.9 }), n * 3);
  const dummy = new THREE.Object3D();
  const eul = new THREE.Euler();
  let cnt = 0, fringe = 0, nutCnt = 0, guard = 0;
  while (cnt < n && guard < 900) {
    guard++;
    const s = rng();
    if (track.isGap(s)) continue;
    const fr = track.frameAt(s);
    const lat = (rng() < 0.5 ? -1 : 1) * (fr.halfW + 6 + rng() * 24);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    const near = track.locate(p.x, p.z, -1, -1);
    if (Math.abs(near.lat) < track.halfW[near.i] + 4.5) continue;
    const sc = 0.85 + rng() * 0.6;
    const y0 = track.def.groundY;
    const tiltX = (rng() - 0.5) * 0.22;
    const tiltZ = (rng() - 0.5) * 0.22;
    dummy.rotation.set(tiltX, 0, tiltZ);
    dummy.scale.setScalar(sc);
    dummy.position.set(p.x, y0 + 1.3 * sc, p.z);
    dummy.updateMatrix();
    trunks.setMatrixAt(cnt, dummy.matrix);
    const topX = p.x + Math.sin(tiltZ) * 2.9 * sc;
    const topZ = p.z - Math.sin(tiltX) * 2.9 * sc;
    dummy.position.set(topX + 0.25 * sc, y0 + (2.9 + 1.05) * sc, topZ);
    dummy.rotation.set(tiltX + 0.12, 0, tiltZ - 0.12);
    dummy.updateMatrix();
    trunks2.setMatrixAt(cnt, dummy.matrix);
    const crownX = topX + 0.55 * sc;
    const crownY = y0 + (2.9 + 2.15) * sc;
    const crownZ = topZ - 0.45 * sc;
    for (let k = 0; k < 9; k++) {
      const ang = (k / 9) * Math.PI * 2 + rng() * 0.4;
      eul.set(0, ang, 0.28 + rng() * 0.35, 'YZX');
      dummy.rotation.copy(eul);
      dummy.scale.setScalar(sc * (0.85 + rng() * 0.3));
      dummy.position.set(crownX, crownY, crownZ);
      dummy.updateMatrix();
      fronds.setMatrixAt(fringe++, dummy.matrix);
    }
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2;
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(sc);
      dummy.position.set(crownX + Math.cos(ang) * 0.3, crownY - 0.28, crownZ + Math.sin(ang) * 0.3);
      dummy.updateMatrix();
      nuts.setMatrixAt(nutCnt++, dummy.matrix);
    }
    cnt++;
  }
  trunks.count = cnt;
  trunks2.count = cnt;
  fronds.count = fringe;
  nuts.count = nutCnt;
  for (const m of [trunks, trunks2, fronds, nuts]) {
    m.castShadow = true;
    m.receiveShadow = false;
    m.frustumCulled = false;
  }
  track.group.add(trunks, trunks2, fronds, nuts);
}

function buildTrees(track: Track, rng: () => number): void {
  const n = track.def.theme === 'arena' ? 0 : 72;
  if (n === 0) return;
  const trunkGeo = new THREE.CylinderGeometry(0.26, 0.42, 2.6, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.95 });
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.0 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, n * 3);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const palette = track.def.theme === 'freeroam'
    ? [0x3f9e3a, 0x4cb043, 0x2f8f3a, 0x63b34a]
    : [0x2f8f3f, 0x3aa84b, 0x27863a, 0x4bb85a];
  let cnt = 0, lcnt = 0, guard = 0;
  while (cnt < n && guard < n * 12) {
    guard++;
    const s = rng();
    if (track.isGap(s)) continue;
    const fr = track.frameAt(s);
    const lat = (rng() < 0.5 ? -1 : 1) * (fr.halfW + 7 + rng() * 42);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    const near = track.locate(p.x, p.z, -1, -1);
    if (Math.abs(near.lat) < track.halfW[near.i] + 5) continue;
    const sc = 0.85 + rng() * 0.9;
    const y0 = track.def.groundY;
    dummy.rotation.set(0, rng() * 6.28, 0);
    dummy.scale.setScalar(sc);
    dummy.position.set(p.x, y0 + 1.3 * sc, p.z);
    dummy.updateMatrix();
    trunks.setMatrixAt(cnt, dummy.matrix);
    const c = new THREE.Color(palette[(rng() * palette.length) | 0]);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng();
      dummy.rotation.set(rng() * 0.4, rng() * 6.28, rng() * 0.4);
      dummy.scale.set(sc * (1.7 + rng() * 0.7), sc * (1.5 + rng() * 0.6), sc * (1.7 + rng() * 0.7));
      dummy.position.set(p.x + Math.cos(a) * 1.0 * sc, y0 + (3.6 + (k === 0 ? 0.9 : 0)) * sc, p.z + Math.sin(a) * 1.0 * sc);
      dummy.updateMatrix();
      leaves.setMatrixAt(lcnt, dummy.matrix);
      col.copy(c).offsetHSL(0, 0, (rng() - 0.5) * 0.08);
      leaves.setColorAt(lcnt, col);
      lcnt++;
    }
    cnt++;
  }
  trunks.count = cnt;
  leaves.count = lcnt;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  for (const m of [trunks, leaves]) {
    m.castShadow = true;
    m.frustumCulled = false;
  }
  track.group.add(trunks, leaves);
}

// ---------------------------------------------------------------------------
// PALI DELLA LUCE
// ---------------------------------------------------------------------------
function buildLightPoles(track: Track): void {
  const count = 12;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b4, roughness: 0.3, metalness: 0.8 });
  const headMat = lampMat(0xfff3c4, 3.0);
  for (let i = 0; i < count; i++) {
    const s = ((i + 0.2) / count) % 1;
    if (track.isGap(s)) continue;
    const fr = track.frameAt(s);
    const sideSign = i % 2 === 0 ? 1 : -1;
    const lat = sideSign * (fr.halfW + 4.6);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    const yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
    const g = new THREE.Group();
    g.position.set(p.x, track.def.theme === 'beach' ? track.def.groundY : p.y - 0.2, p.z);
    g.rotation.y = yaw;
    cyl(g, 0.12, 0.18, 9.2, poleMat, 0, 4.6, 0, 0, 0, 0, 8);
    // braccio verso la pista
    box(g, 2.6, 0.12, 0.12, poleMat, -sideSign * 1.3, 9.0, 0);
    const head = box(g, 1.0, 0.18, 0.5, headMat, -sideSign * 2.3, 8.86, 0);
    void head;
    // pannello pubblicitario sul palo
    const banner = box(g, 0.95, 1.7, 0.06, glossy(i % 2 === 0 ? 0xe52521 : 0x2a5bd7), -sideSign * 0.28, 5.6, 0);
    banner.castShadow = false;
    // base
    cyl(g, 0.28, 0.34, 0.5, steel(), 0, 0.25, 0, 0, 0, 0, 8);
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; } });
    track.group.add(g);
  }
}

// ---------------------------------------------------------------------------
// PANNELLI DIREZIONALI LUMINOSI (>>>) PRIMA DELLE CURVE STRETTE
// ---------------------------------------------------------------------------
function buildChevronBoards(track: Track): void {
  const tex = makeChevronTexture();
  const boardMat = new THREE.MeshStandardMaterial({
    map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.35, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide,
  });
  const postMat = steel();
  const S = track.S;
  let lastS = -1;
  let placed = 0;
  for (let i = 0; i < S && placed < 12; i += 3) {
    const s = i / S;
    if (track.isGap(s)) continue;
    const a = track.fwdH[(i - 9 + S) % S];
    const b = track.fwdH[(i + 9) % S];
    const ang = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
    if (ang < 0.5) continue;
    if (lastS >= 0 && Math.abs(s - lastS) < 0.1) continue;
    const fr = track.frameAt(s);
    const turnDir = Math.sign(b.clone().sub(a).dot(fr.side)) || 1;
    // pannello sul lato esterno della curva, poco prima della corda
    const sb = track.wrapS(s - 0.018);
    const fb = track.frameAt(sb);
    const lat = -turnDir * (fb.halfW + 3.6);
    const p = fb.pos.clone().addScaledVector(fb.side, lat);
    const yaw = Math.atan2(fb.fwdH.x, fb.fwdH.z) + Math.PI;
    const g = new THREE.Group();
    g.position.set(p.x, track.def.theme === 'beach' ? track.def.groundY : p.y - 0.1, p.z);
    g.rotation.y = yaw;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.4), boardMat);
    board.position.set(0, 2.5, 0);
    g.add(board);
    // cornice e pali
    box(g, 5.4, 0.16, 0.14, postMat, 0, 3.78, -0.04);
    box(g, 5.4, 0.16, 0.14, postMat, 0, 1.22, -0.04);
    for (const sx of [-2.2, 2.2]) {
      cyl(g, 0.09, 0.11, 3.8, postMat, sx, 1.9, 0, 0, 0, 0, 8);
    }
    setShadows(g, true, false);
    track.group.add(g);
    lastS = s;
    placed++;
  }
}

// ---------------------------------------------------------------------------
// TRIBUNE COPERte A PIU LIVELLI CON VETRATE RIFLETTENTI
// ---------------------------------------------------------------------------
function buildStand(track: Track, rng: () => number, ss: number, sideSign: number, crowd: { x: number; y: number; z: number; phase: number }[]): THREE.Group {
  const fr = track.frameAt(ss);
  const lat = sideSign * (fr.halfW + 5.2);
  const center = fr.pos.clone().addScaledVector(fr.side, lat);
  const yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
  const y0 = track.def.theme === 'beach' ? track.def.groundY : Math.min(center.y, fr.pos.y) + track.def.groundY * 0.05 + 0.0;
  const g = new THREE.Group();
  g.position.set(center.x, track.def.theme === 'beach' ? y0 : y0 - 0.2, center.z);
  g.rotation.y = yaw;
  g.scale.x = sideSign;
  const len = 28;
  const conc = new THREE.MeshStandardMaterial({ color: 0xb8c2d2, roughness: 0.65, metalness: 0.05 });
  const accentCol = sideSign < 0 ? 0x2f6fd0 : 0xe52521;
  // basamento
  box(g, 9.2, 1.3, len, conc, 4.2, 0.65, 0);
  // gradinate a 3 livelli
  for (let k = 0; k < 3; k++) {
    box(g, 2.5, 0.95 + k * 0.72, len, conc, 1.25 + k * 2.5, 1.3 + (0.95 + k * 0.72) / 2, 0);
    // fascia colorata sul fronte di ogni gradone
    box(g, 0.08, 0.3, len - 0.4, glossy(k % 2 === 0 ? accentCol : 0xffffff), 0.02 + k * 2.5 + 1.24, 1.3 + 0.95 + k * 0.72, 0);
  }
  // parete di fondo con facciata a finestre
  const bset = getBuildingPBR('blue');
  const facadeMat = new THREE.MeshStandardMaterial({
    map: bset.map, roughnessMap: bset.roughnessMap, normalMap: bset.normalMap, roughness: 1, metalness: 0.1,
  });
  const back = box(g, 0.6, 9.2, len, facadeMat, 8.6, 4.9, 0);
  void back;
  // vetrata frontale inclinata (riflette il cielo e il sole)
  const glass = glassPane();
  box(g, 0.14, 4.4, len - 2, glass, 8.22, 5.6, 0);
  // montanti della vetrata
  for (let z = -len / 2 + 1.5; z <= len / 2 - 1.5; z += 3.1) box(g, 0.22, 4.5, 0.22, steel(), 8.16, 5.6, z);
  // tettoia bianca con lucernari
  box(g, 10.2, 0.34, len + 1.6, glossy(0xf4f6fa, { metalness: 0.15, roughness: 0.3 }), 4.6, 9.5, 0, 0, 0, 0.07);
  box(g, 0.5, 0.9, len + 1.8, glossy(accentCol, { roughness: 0.28 }), -0.35, 9.1, 0);
  // lucernario in vetro sul tetto
  box(g, 4.2, 0.12, len - 6, glass, 4.4, 9.86, 0, 0, 0, 0.07);
  // pilastri di sostegno
  for (let z = -len / 2 + 1; z <= len / 2 - 1; z += 6.5) {
    cyl(g, 0.16, 0.2, 8.2, steel(), 0.15, 5.1, z, 0, 0, 0, 8);
    cyl(g, 0.16, 0.2, 8.2, steel(), 8.1, 5.1, z, 0, 0, 0, 8);
  }
  // ringhiera in vetro sul fronte
  box(g, 0.08, 1.0, len - 1, glassPane(), 0.1, 3.4, 0);
  // cartellone sul fronte
  const screen = box(g, 0.12, 1.5, 9, new THREE.MeshStandardMaterial({
    map: makeScreenTexture(['KART', 'WORLD']), emissiveMap: makeScreenTexture(['KART', 'WORLD']), emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.3,
  }), 0.12, 8.3, -6);
  void screen;
  setShadows(g, true, true);
  // pubblico seduto (posizioni nel mondo)
  g.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (let a = 0; a < 3; a++) {
    for (let b = 0; b < 18; b++) {
      const z = (b - 8.5) * 1.35;
      v.set(1.0 + a * 2.5 + (rng() - 0.5) * 0.5, 1.3 + 0.95 + a * 0.72 + 0.55, z);
      v.applyMatrix4(g.matrixWorld);
      crowd.push({ x: v.x, y: v.y, z: v.z, phase: rng() * 6.28 });
    }
  }
  return g;
}

// ---------------------------------------------------------------------------
// ARCO DI PARTENZA / ARRIVO CON MAXI SCHERMO E BANDIERE A SCACCHI
// ---------------------------------------------------------------------------
function buildStartArch(track: Track, flags: DecorResult['flags']): void {
  if (track.def.theme === 'arena' || track.def.theme === 'rainbow') return;
  const fr = track.frameAt(0.006);
  const holder = new THREE.Group();
  holder.position.set(fr.pos.x, fr.pos.y, fr.pos.z);
  holder.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
  const half = fr.halfW;
  const span = half + 1.5;
  const red = glossy(0xe52521, { roughness: 0.3 });
  const white = glossy(0xf4f6fa, { roughness: 0.3 });
  const steelM = steel();
  // pilastri a traliccio
  for (const sx of [-span, span]) {
    for (const sx2 of [-0.34, 0.34]) box(holder, 0.2, 9.4, 0.2, steelM, sx + sx2, 4.7, -0.34);
    for (const sx2 of [-0.34, 0.34]) box(holder, 0.2, 9.4, 0.2, steelM, sx + sx2, 4.7, 0.34);
    for (const zz of [-0.34, 0.34]) box(holder, 0.88, 0.2, 0.2, steelM, sx, 9.3, zz);
    box(holder, 0.86, 0.9, 0.86, red, sx, 0.45, 0);
    for (let y = 1.2; y < 8.6; y += 1.5) {
      const d = box(holder, 0.1, 1.75, 0.1, white, sx, y + 0.7, 0, 0.7, 0, 0);
      void d;
      box(holder, 0.1, 1.75, 0.1, white, sx, y + 0.7, 0, -0.7, 0, 0);
    }
    // banda verticale colorata
    box(holder, 0.95, 4.2, 0.08, glossy(0x2a5bd7, { roughness: 0.3 }), sx, 4.4, -0.42);
  }
  // trave superiore a traliccio
  box(holder, span * 2 + 1.0, 0.24, 0.7, steelM, 0, 9.5, -0.38);
  box(holder, span * 2 + 1.0, 0.24, 0.7, steelM, 0, 9.5, 0.38);
  box(holder, span * 2 + 1.0, 0.24, 0.7, steelM, 0, 10.9, -0.38);
  box(holder, span * 2 + 1.0, 0.24, 0.7, steelM, 0, 10.9, 0.38);
  for (let x = -span; x <= span; x += 2.4) {
    box(holder, 0.14, 1.6, 0.14, red, x, 10.2, -0.38, 0, 0, 0.72);
    box(holder, 0.14, 1.6, 0.14, red, x, 10.2, 0.38, 0, 0, -0.72);
    box(holder, 0.16, 1.42, 0.16, steelM, x, 10.2, 0);
  }
  // maxi schermo luminoso (fronte e retro)
  const screenTex = makeScreenTexture(['SUPER KART', 'WORLD']);
  const screenMat = new THREE.MeshStandardMaterial({ map: screenTex, emissiveMap: screenTex, emissive: 0xffffff, emissiveIntensity: 1.3, roughness: 0.3, metalness: 0.15 });
  const sw = Math.min(span * 1.25, 12);
  box(holder, sw + 0.5, 3.3, 0.5, glossy(0x141826, { roughness: 0.3 }), 0, 8.25, 0);
  const scrFront = new THREE.Mesh(new THREE.PlaneGeometry(sw, 2.8), screenMat);
  scrFront.position.set(0, 8.25, -0.27);
  scrFront.rotation.y = Math.PI;
  holder.add(scrFront);
  const scrBack = new THREE.Mesh(new THREE.PlaneGeometry(sw, 2.8), screenMat);
  scrBack.position.set(0, 8.25, 0.27);
  holder.add(scrBack);
  // luci di partenza (semforo a 5 lampade)
  for (let i = 0; i < 5; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), lampMat(i < 3 ? 0xff2a2a : 0x2aff6a, 3.2));
    lamp.position.set((i - 2) * 0.7, 10.55, -0.5);
    holder.add(lamp);
  }
  // bandiere a scacchi
  const flagTex = makeCheckerFlagTexture();
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.0 });
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const idx = i % 3;
    const pole = new THREE.Group();
    pole.position.set(side * (half * 0.98), 10.95, idx === 1 ? -0.55 : 0.55);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.35), flagMat);
    flag.position.set(-side * 1.08, -0.72, 0.04 * idx);
    pole.add(flag);
    holder.add(pole);
    flags.push({ obj: flag, base: 0.0, phase: i * 1.1 });
  }
  setShadows(holder, true, false);
  holder.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === flagMat) m.castShadow = false;
  });
  track.group.add(holder);
}

// ---------------------------------------------------------------------------
// TORRE DI CONTROLLO
// ---------------------------------------------------------------------------
function buildControlTower(track: Track): void {
  if (track.def.theme !== 'circuit' && track.def.theme !== 'freeroam') return;
  const fr = track.frameAt(0.045);
  const sideSign = 1;
  const lat = sideSign * (fr.halfW + 15);
  const p = fr.pos.clone().addScaledVector(fr.side, lat);
  const g = new THREE.Group();
  g.position.set(p.x, track.def.groundY, p.z);
  g.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
  const bset = getBuildingPBR('tower');
  const towerMat = new THREE.MeshStandardMaterial({ map: bset.map, roughnessMap: bset.roughnessMap, normalMap: bset.normalMap, roughness: 1, metalness: 0.2 });
  // stelo
  box(g, 5.2, 18, 5.2, towerMat, 0, 9, 0);
  box(g, 5.8, 0.5, 5.8, glossy(0xdce3ee), 0, 18.2, 0);
  // cabina di controllo in vetro
  box(g, 7.4, 3.6, 7.4, glassPane(), 0, 20.3, 0);
  for (const sx of [-3.7, 3.7]) for (const sz of [-3.7, 3.7]) box(g, 0.24, 3.7, 0.24, steel(), sx, 20.3, sz);
  box(g, 7.9, 0.35, 7.9, glossy(0xf4f6fa), 0, 22.3, 0);
  box(g, 7.2, 0.3, 7.2, glossy(0x2a5bd7, { roughness: 0.3 }), 0, 22.62, 0);
  // antenna con luce rossa
  cyl(g, 0.07, 0.11, 7.5, steel(), 0, 26.4, 0, 0, 0, 0, 8);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), lampMat(0xff2a2a, 3.4));
  beacon.position.set(0, 30.2, 0);
  g.add(beacon);
  // parabola radar
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), glossy(0xe6ecf4, { metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide }));
  dish.position.set(1.4, 23.6, 0.6);
  dish.rotation.x = 1.1;
  g.add(dish);
  // striscione luminoso
  const bannerTex = makeScreenTexture(['CONTROLLO', 'TORRE']);
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, emissiveMap: bannerTex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.35 });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.2), bannerMat);
  banner.position.set(0, 14.6, -2.64);
  banner.rotation.y = Math.PI;
  g.add(banner);
  setShadows(g, true, true);
  track.group.add(g);
}

// ---------------------------------------------------------------------------
// PIT BUILDING / BOX
// ---------------------------------------------------------------------------
function buildPitBuilding(track: Track): void {
  if (track.def.theme !== 'circuit' && track.def.theme !== 'freeroam') return;
  const fr = track.frameAt(0.93);
  const sideSign = -1;
  const lat = sideSign * (fr.halfW + 10.5);
  const p = fr.pos.clone().addScaledVector(fr.side, lat);
  const g = new THREE.Group();
  g.position.set(p.x, track.def.groundY, p.z);
  g.rotation.y = Math.atan2(fr.fwdH.x, fr.fwdH.z);
  g.scale.x = sideSign;
  const bset = getBuildingPBR('white');
  const wallMat = new THREE.MeshStandardMaterial({ map: bset.map, roughnessMap: bset.roughnessMap, normalMap: bset.normalMap, roughness: 1, metalness: 0.12 });
  box(g, 6.2, 4.6, 36, wallMat, 3.1, 2.3, 0);
  // fascia vetrata verso pista
  box(g, 0.16, 1.7, 34, glassPane(), 0.05, 3.0, 0);
  for (let z = -16; z <= 16; z += 4) box(g, 0.22, 1.8, 0.22, steel(), 0.0, 3.0, z);
  // tettoia aggettante
  box(g, 8.0, 0.32, 37, glossy(0xf4f6fa), 3.4, 4.95, 0, 0, 0, 0.05);
  box(g, 0.4, 0.8, 37, glossy(0xe52521, { roughness: 0.3 }), -0.35, 4.6, 0);
  // portoni box
  for (let z = -14; z <= 14; z += 7) {
    box(g, 0.12, 2.2, 4.2, glossy(0x1b2238, { roughness: 0.4 }), 0.02, 1.15, z);
    box(g, 0.16, 0.35, 4.4, glossy(0xffd93b, { roughness: 0.3 }), -0.02, 2.35, z);
  }
  // insegna luminosa sul tetto
  const signTex = makeScreenTexture(['KART', 'PIT']);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.3 });
  box(g, 0.6, 2.2, 9, glossy(0x141826), 0.35, 6.0, -8);
  for (const s of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 1.9), signMat);
    sign.position.set(0.02 - s * 0.32, 6.0, -8);
    sign.rotation.y = -s * Math.PI / 2;
    g.add(sign);
  }
  setShadows(g, true, true);
  track.group.add(g);
}

// ---------------------------------------------------------------------------
// CASTELLO: TORRI, ROCCE, TORCE
// ---------------------------------------------------------------------------
function buildCastleDecor(track: Track, rng: () => number): void {
  const rockPBR = getRockPBR();
  const towerMat = new THREE.MeshStandardMaterial({ map: rockPBR.map, roughnessMap: rockPBR.roughnessMap, normalMap: rockPBR.normalMap, color: 0x9a90a8, roughness: 1, metalness: 0.05 });
  const roofMat = glossy(0x7a1f1f, { roughness: 0.45 });
  const windowMat = lampMat(0xffb03a, 2.6);
  // Torri, merli, tetti e finestre condividono geometrie e vengono disegnati
  // in pochi batch GPU invece che come centinaia di mesh separate.
  const towers = new THREE.InstancedMesh(new THREE.CylinderGeometry(2.9, 3.5, 1, 14), towerMat, 10);
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(3.4, 3.4, 0.5, 14), towerMat, 10);
  const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 14), roofMat, 10);
  const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1, 0.7), towerMat, 80);
  const windows = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 1.5, 0.25), windowMat, 30);
  const dummy = new THREE.Object3D();
  const temp = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const identity = new THREE.Quaternion();
  for (let i = 0; i < 10; i++) {
    const s = (i + 0.3) / 10;
    const fr = track.frameAt(s);
    const sideSign = i % 2 === 0 ? 1 : -1;
    const lat = sideSign * (fr.halfW + 14 + rng() * 14);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    const y0 = track.def.groundY;
    const h = 13 + rng() * 11;
    temp.set(p.x, y0 + h / 2, p.z); scale.set(1, h, 1);
    dummy.position.copy(temp); dummy.quaternion.copy(identity); dummy.scale.copy(scale); dummy.updateMatrix(); towers.setMatrixAt(i, dummy.matrix);
    temp.set(p.x, y0 + h + 0.25, p.z); scale.set(1, 1, 1);
    dummy.position.copy(temp); dummy.scale.copy(scale); dummy.updateMatrix(); caps.setMatrixAt(i, dummy.matrix);
    temp.set(p.x, y0 + h + 3.1, p.z); scale.set(4.3, 5.2, 4.3);
    dummy.position.copy(temp); dummy.scale.copy(scale); dummy.updateMatrix(); roofs.setMatrixAt(i, dummy.matrix);
    // merlature e finestre ripetute
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      dummy.position.set(p.x + Math.cos(a) * 3, y0 + h + 0.5, p.z + Math.sin(a) * 3);
      dummy.rotation.set(0, -a + Math.PI / 2, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      merlons.setMatrixAt(i * 8 + k, dummy.matrix);
    }
    for (let w = 0; w < 3; w++) {
      const a = rng() * Math.PI * 2;
      const wy = 4 + w * (h - 7) / 3;
      dummy.position.set(p.x + Math.cos(a) * 3.15, y0 + wy, p.z + Math.sin(a) * 3.15);
      dummy.rotation.set(0, -a + Math.PI / 2, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      windows.setMatrixAt(i * 3 + w, dummy.matrix);
    }
  }
  for (const mesh of [towers, caps, roofs, merlons, windows]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false; mesh.receiveShadow = false;
  }
  track.group.add(towers, caps, roofs, merlons, windows);
  // rocce con texture
  const rockMat = new THREE.MeshStandardMaterial({ map: rockPBR.map, roughnessMap: rockPBR.roughnessMap, normalMap: rockPBR.normalMap, color: 0x8a8494, roughness: 1, metalness: 0.04 });
  const rockGeo = new THREE.DodecahedronGeometry(1.6, 1);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 46);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let placed = 0;
  for (let i = 0; i < 46; i++) {
    const s = rng();
    const fr = track.frameAt(s);
    const lat = (rng() < 0.5 ? -1 : 1) * (fr.halfW + 6 + rng() * 28);
    const p = fr.pos.clone().addScaledVector(fr.side, lat);
    const near = track.locate(p.x, p.z, -1, -1);
    if (near.onRoad || Math.abs(near.lat) < track.halfW[near.i] + 3) continue;
    const sc = 0.7 + rng() * 1.5;
    e.set(rng() * 3, rng() * 3, rng() * 3);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, track.def.groundY + 0.5 * sc, p.z), q, new THREE.Vector3(sc, sc * (0.7 + rng() * 0.5), sc));
    rocks.setMatrixAt(placed++, m);
  }
  rocks.count = placed;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  rocks.frustumCulled = false;
  track.group.add(rocks);
  // torce con luce calda
  for (const ss of [0.15, 0.55, 0.85]) {
    for (const sideSign of [-1, 1]) {
      const fr = track.frameAt(ss);
      const p = fr.pos.clone().addScaledVector(fr.side, sideSign * (fr.halfW + 4));
      const post = new THREE.Group();
      post.position.set(p.x, fr.pos.y, p.z);
      cyl(post, 0.13, 0.18, 4.2, steel(), 0, 2.1, 0, 0, 0, 0, 8);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.5, 10), steel());
      bowl.position.set(0, 4.35, 0);
      post.add(bowl);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), lampMat(0xff8a1a, 3.6));
      flame.position.set(0, 4.85, 0);
      post.add(flame);
      setShadows(post, true, false);
      track.group.add(post);
      if (ss !== 0.55) {
        const torch = new THREE.PointLight(0xff7a1a, 45, 26, 2);
        torch.position.set(p.x, fr.pos.y + 4.8, p.z);
        track.group.add(torch);
      }
    }
  }
}

/** Funghi giganti 3D con cappello a macchie, costruiti in istanze leggere. */
function buildMushroomLandmarks(track: Track, rng: () => number): void {
  const count = 7;
  const stem = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.82, 1.08, 1.8, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff0d7, roughness: 0.72 }), count,
  );
  const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.02 });
  const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), capMat, count);
  const spots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xfff6df, roughness: 0.68 }), count * 5,
  );
  const palette = [0xe52521, 0x47bf53, 0xffb52e, 0xd94a9c, 0x418ee8, 0x7b52c6, 0xee7330];
  const dummy = new THREE.Object3D();
  let spotIndex = 0;
  for (let i = 0; i < count; i++) {
    const s = ((i + 0.35) / count) % 1;
    const fr = track.frameAt(s);
    const sideSign = i % 2 === 0 ? 1 : -1;
    const p = fr.pos.clone().addScaledVector(fr.side, sideSign * (fr.halfW + 20 + rng() * 18));
    const scale = 2.4 + rng() * 1.2;
    const yaw = Math.atan2(fr.fwdH.x, fr.fwdH.z);
    const stemH = 1.8 * scale;
    const capY = track.def.groundY + stemH + 0.28 * scale;
    dummy.position.set(p.x, track.def.groundY + stemH / 2, p.z);
    dummy.rotation.set(0, yaw, 0); dummy.scale.setScalar(scale); dummy.updateMatrix();
    stem.setMatrixAt(i, dummy.matrix);
    dummy.position.set(p.x, capY, p.z);
    dummy.scale.set(2.0 * scale, 0.95 * scale, 1.85 * scale); dummy.updateMatrix();
    caps.setMatrixAt(i, dummy.matrix);
    caps.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    for (let j = 0; j < 5; j++) {
      const a = (j / 5) * Math.PI * 2 + 0.25;
      const radius = j === 0 ? 0 : 0.48;
      const u = Math.cos(a) * radius, v = Math.sin(a) * radius;
      const lx = u * 2.0 * scale, lz = v * 1.85 * scale;
      const x = p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
      const z = p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
      const y = capY + 0.95 * scale * Math.sqrt(Math.max(0.12, 1 - u * u - v * v));
      const r = 0.23 * scale;
      dummy.position.set(x, y, z); dummy.rotation.set(0, yaw, 0); dummy.scale.set(r, r * 0.38, r); dummy.updateMatrix();
      spots.setMatrixAt(spotIndex++, dummy.matrix);
    }
  }
  spots.count = spotIndex;
  for (const mesh of [stem, caps, spots]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false; mesh.receiveShadow = false;
  }
  track.group.add(stem, caps, spots);
}

/** Coralli bassi e colorati per dare profondità alle sezioni costiere. */
function buildCoralReefs(track: Track, rng: () => number): void {
  const clusters = 5, branchesPerCluster = 11;
  const total = clusters * branchesPerCluster;
  const geo = new THREE.CylinderGeometry(0.035, 0.34, 1, 7, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.03, emissive: 0x16080a });
  const coral = new THREE.InstancedMesh(geo, mat, total);
  const rock = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0xa99075, roughness: 0.92 }), clusters * 2,
  );
  const colors = [0xff637f, 0xffae55, 0xa952c8, 0x43c9b9, 0xf2da61];
  const dummy = new THREE.Object3D();
  let bi = 0, ri = 0;
  for (let c = 0; c < clusters; c++) {
    const s = ((c + 0.4) / clusters) % 1;
    const fr = track.frameAt(s);
    const side = c % 2 === 0 ? 1 : -1;
    const center = fr.pos.clone().addScaledVector(fr.side, side * (fr.halfW + 22 + rng() * 20));
    for (let k = 0; k < branchesPerCluster; k++) {
      const a = rng() * Math.PI * 2;
      const radius = rng() * 2.8;
      const h = 2.0 + rng() * 4.2;
      const sc = 0.65 + rng() * 0.6;
      dummy.position.set(center.x + Math.cos(a) * radius, track.def.groundY + h / 2, center.z + Math.sin(a) * radius);
      dummy.rotation.set((rng() - 0.5) * 0.18, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
      dummy.scale.set(sc, h, sc); dummy.updateMatrix();
      coral.setMatrixAt(bi, dummy.matrix);
      coral.setColorAt(bi, new THREE.Color(colors[(c + k) % colors.length]));
      bi++;
    }
    for (let k = 0; k < 2; k++) {
      const sc = 2.0 + rng() * 1.8;
      dummy.position.set(center.x + (k ? 2 : -2), track.def.groundY + 0.6, center.z + (k ? -1.5 : 1.5));
      dummy.rotation.set(rng(), rng(), rng()); dummy.scale.set(sc, sc * 0.7, sc); dummy.updateMatrix();
      rock.setMatrixAt(ri++, dummy.matrix);
    }
  }
  coral.count = bi; rock.count = ri;
  coral.instanceMatrix.needsUpdate = true; coral.instanceColor!.needsUpdate = true;
  rock.instanceMatrix.needsUpdate = true;
  coral.castShadow = false; coral.receiveShadow = false;
  rock.castShadow = false; rock.receiveShadow = false;
  track.group.add(rock, coral);
}

// ---------------------------------------------------------------------------
// ARENA
// ---------------------------------------------------------------------------
function buildArenaDecor(track: Track): void {
  const mat = glossy(0xffd94a, { roughness: 0.3 });
  const headMat = lampMat(0xffffff, 3.0);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const fr = track.frameAt((i / 12) % 1);
    const p = fr.pos.clone().addScaledVector(fr.side, fr.halfW + 8);
    const g = new THREE.Group();
    g.position.set(p.x, track.def.groundY, p.z);
    const towardCenter = new THREE.Vector3(track.pts[0].x - p.x, 0, track.pts[0].z - p.z);
    void ang;
    g.rotation.y = Math.atan2(towardCenter.x, towardCenter.z);
    cyl(g, 0.9, 1.2, 11, mat, 0, 5.5, 0, 0, 0, 0, 12);
    box(g, 2.2, 0.3, 2.2, glossy(0x2a5bd7), 0, 11.1, 0);
    box(g, 1.2, 0.3, 1.2, headMat, 0, 11.4, 0);
    setShadows(g, true, false);
    track.group.add(g);
  }
}

// ---------------------------------------------------------------------------
// ENTRY POINT
// ---------------------------------------------------------------------------
export function buildMK8Decor(track: Track, rng: () => number): DecorResult {
  const th = track.def.theme;
  const flags: DecorResult['flags'] = [];
  buildClouds(track, rng);
  if (th === 'beach') {
    buildPalms(track, rng);
    buildCoralReefs(track, rng);
  } else {
    buildTrees(track, rng);
    if (th === 'circuit') buildMushroomLandmarks(track, rng);
  }
  buildLightPoles(track);
  buildChevronBoards(track);
  const crowd: { x: number; y: number; z: number; phase: number }[] = [];
  if (th === 'circuit' || th === 'freeroam') {
    for (const ss of [0.02, 0.5]) {
      for (const sideSign of [-1, 1]) {
        if (ss > 0.1 && ss < 0.9 && sideSign === 1) continue;
        const stand = buildStand(track, rng, ss, sideSign, crowd);
        track.group.add(stand);
      }
    }
    buildStartArch(track, flags);
    buildControlTower(track);
    buildPitBuilding(track);
  } else if (th === 'beach') {
    buildStartArch(track, flags);
  } else if (th === 'castle') {
    buildCastleDecor(track, rng);
    buildStartArch(track, flags);
  } else if (th === 'arena') {
    buildArenaDecor(track);
  }
  let crowdMesh: THREE.InstancedMesh | null = null;
  if (crowd.length > 0) {
    const crowdGeo = new THREE.CapsuleGeometry(0.3, 0.62, 3, 6);
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    crowdMesh = new THREE.InstancedMesh(crowdGeo, crowdMat, crowd.length);
    const mm = new THREE.Matrix4();
    const col = new THREE.Color();
    const palette = [0xe52521, 0x2fae4f, 0x2a5bd7, 0xffd93b, 0xff7fbf, 0xffffff, 0xff9a3c];
    crowd.forEach((c, i) => {
      mm.makeTranslation(c.x, c.y, c.z);
      crowdMesh!.setMatrixAt(i, mm);
      col.setHex(palette[(rng() * palette.length) | 0]);
      crowdMesh!.setColorAt(i, col);
    });
    if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
    track.group.add(crowdMesh);
  }
  return { flags, crowd: crowdMesh, crowdBase: crowd };
}
