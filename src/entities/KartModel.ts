import * as THREE from 'three';
import type { CharacterDef, CharacterLook, VehicleParts } from '../core/types';
import { getBody, getGlider, getWheels } from '../data/parts';

export interface KartVisual {
  root: THREE.Group;
  tilt: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteer: THREE.Object3D[];
  glider: THREE.Group;
  balloonGroup: THREE.Group;
  propeller?: THREE.Object3D;
  steeringWheel?: THREE.Object3D | null;
  wheelRadius: number;
  bodyId: string;
  driver: THREE.Group;
  bodyColor: THREE.Color;
}

// ---------------------------------------------------------------------------
// MATERIALI (PBR lucidi con clearcoat stile Mario Kart 8)
// ---------------------------------------------------------------------------
function paintMat(color: number, opts: Partial<THREE.MeshPhysicalMaterialParameters> = {}): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 0.25, roughness: 0.26, clearcoat: 1.0, clearcoatRoughness: 0.1, ...opts,
  });
}

function chromeMat(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color: 0xe8ecf2, metalness: 1.0, roughness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.05 });
}

function darkMetalMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x24262e, metalness: 0.7, roughness: 0.42 });
}

function rubberMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.92, metalness: 0.0 });
}

function glassMat(color = 0x9fdcff): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color, metalness: 0.1, roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02,
    transparent: true, opacity: 0.45, envMapIntensity: 1.6,
  });
}

function lampMat(color = 0xfff2b0, intensity = 3.2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.2, metalness: 0.1 });
}

function stdMat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...opts });
}

function addBox(
  parent: THREE.Object3D, w: number, h: number, d: number, color: number | THREE.Material, x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0,
): THREE.Mesh {
  const mat = typeof color === 'number' ? stdMat(color) : color;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addSphere(
  parent: THREE.Object3D, r: number, color: number | THREE.Material, x: number, y: number, z: number,
  sx = 1, sy = 1, sz = 1, seg = 12,
): THREE.Mesh {
  const mat = typeof color === 'number' ? stdMat(color) : color;
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Object3D, rTop: number, rBot: number, h: number, color: number | THREE.Material,
  x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 10,
): THREE.Mesh {
  const mat = typeof color === 'number' ? stdMat(color) : color;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCone(
  parent: THREE.Object3D, r: number, h: number, color: number | THREE.Material, x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0, seg = 10,
): THREE.Mesh {
  const mat = typeof color === 'number' ? stdMat(color) : color;
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** Capsula (forma aerodinamica smussata) */
function addCapsule(
  parent: THREE.Object3D, r: number, len: number, color: number | THREE.Material, x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1,
): THREE.Mesh {
  const mat = typeof color === 'number' ? stdMat(color) : color;
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// DRIVER (personaggio seduto, rivolto verso +Z)
// ---------------------------------------------------------------------------

export function buildDriver(char: CharacterDef): THREE.Group {
  const g = new THREE.Group();
  const L: CharacterLook = char.look;
  const sc = L.scale * (0.88 + char.weightClass * 0.025);
  g.scale.setScalar(sc);
  if (L.special === 'kirby') {
    const pink = paintMat(0xff9fca, { roughness: 0.42 });
    const red = paintMat(0xe92d4e, { roughness: 0.48 });
    const eye = paintMat(0x17142a, { roughness: 0.2 });
    // Corpo tondeggiante, mani, scarpe rosse e occhi verticali ben visibili in corsa.
    addSphere(g, 0.53, pink, 0, 0.72, 0, 1, 0.95, 0.88, 24);
    for (const s of [-1, 1]) {
      addSphere(g, 0.19, pink, s * 0.49, 0.64, 0.06, 1.15, 0.78, 0.9, 14);
      addSphere(g, 0.19, red, s * 0.25, 0.13, 0.11, 1.2, 0.65, 1.65, 14);
      addSphere(g, 0.052, eye, s * 0.14, 0.83, 0.45, 0.9, 1.8, 0.62, 12);
      addSphere(g, 0.018, 0xffffff, s * 0.14 - 0.01, 0.88, 0.477, 1, 1, 0.5, 8);
      addSphere(g, 0.045, paintMat(0xf06b89), s * 0.29, 0.58, 0.42, 1.25, 0.55, 0.5, 10);
    }
    addSphere(g, 0.04, paintMat(0xa93359), 0, 0.59, 0.47, 1, 0.8, 0.55, 8);
    return g;
  }
  const skinM = paintMat(L.skin, { roughness: 0.42, metalness: 0.0, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const primM = paintMat(L.primary, { roughness: 0.38, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const secM = paintMat(L.secondary, { roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.22 });
  const hairM = stdMat(L.hair, { roughness: 0.8 });
  const gloveM = paintMat(0xffffff, { roughness: 0.32, metalness: 0.0 });
  const bootM = paintMat(L.secondary, { roughness: 0.4 });
  const dark = 0x1a1620;

  const wide = 0.9 + char.weightClass * 0.05;
  // busto con tuta dettagliata
  addCapsule(g, 0.29 * wide, 0.36, primM, 0, 0.44, 0, 0, 0, 0, 1.0, 1.0, 0.88);
  // salopette / pancia
  addSphere(g, 0.29 * wide, secM, 0, 0.32, 0.07, 1, 0.95, 0.86, 14);
  // cintura e fibbia
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.31 * wide, 0.035, 8, 20), darkMetalMat());
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 0.35, 0.02);
  g.add(belt);
  addBox(g, 0.11, 0.08, 0.04, paintMat(0xffd93b, { metalness: 0.8, roughness: 0.2 }), 0, 0.35, 0.31);
  // bottoni tuta
  for (const s of [-1, 1]) addSphere(g, 0.038, paintMat(0xffd93b, { metalness: 0.8, roughness: 0.2 }), s * 0.1 * wide, 0.5, 0.27, 1, 1, 0.5, 8);
  // colletto
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2 * wide, 0.045, 8, 16), secM);
  collar.rotation.x = Math.PI / 2 - 0.15;
  collar.position.set(0, 0.73, 0.02);
  g.add(collar);
  // braccia verso il volante
  for (const s of [-1, 1]) {
    addCapsule(g, 0.095, 0.4, primM, s * 0.33 * wide, 0.47, 0.22, 1.05, 0, s * 0.32, 1, 1, 1);
    // polsino
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 6, 14), gloveM);
    cuff.position.set(s * 0.23 * wide, 0.31, 0.5);
    cuff.rotation.x = 1.1;
    g.add(cuff);
    // guanto bianco
    addSphere(g, 0.125, gloveM, s * 0.2 * wide, 0.27, 0.58, 1.05, 0.95, 1.1, 12);
    addSphere(g, 0.05, gloveM, s * 0.14 * wide, 0.25, 0.68, 1, 0.9, 1.2, 8);
  }

  // testa proporzionata e grande (stile MK8)
  const headY = 1.02;
  const headR = L.special === 'dk' || L.special === 'bowser' ? 0.44 : 0.39;
  const isBoo = L.special === 'boo';
  addSphere(g, headR, isBoo ? 0xf6f6fa : skinM, 0, headY, 0.02, 1.04, 1.0, 0.98, 22);

  // orecchie
  if (L.special === 'link' || L.special === 'zelda') {
    for (const s of [-1, 1]) addCone(g, 0.09, 0.44, skinM, s * 0.41, headY + 0.04, 0, 0, 0, s * -1.25, 8);
  } else if (!isBoo) {
    for (const s of [-1, 1]) {
      const ear = addSphere(g, 0.085, skinM, s * 0.37, headY - 0.02, 0, 0.55, 1, 0.8, 10);
      addSphere(g, 0.045, paintMat(L.skin, { roughness: 0.5 }), s * 0.39, headY - 0.02, 0.03, 0.4, 0.8, 0.5, 8);
      void ear;
    }
  }

  // occhi espressivi con riflesso
  const addEye = (x: number, y: number, z: number, rx: number, ry: number, big = 1): void => {
    addSphere(g, 0.085 * big, 0xffffff, x, y, z, 0.92, 1.18, 0.62, 14);
    addSphere(g, 0.052 * big, paintMat(0x1c2a6a, { roughness: 0.1, clearcoat: 1 }), x + rx, y + ry, z + 0.045, 1, 1.15, 0.62, 12);
    addSphere(g, 0.02 * big, 0xffffff, x + rx - 0.02, y + ry + 0.025, z + 0.082, 1, 1, 0.7, 8);
  };
  if (L.special === 'dryBones') {
    for (const s of [-1, 1]) addSphere(g, 0.115, 0x0c0c12, s * 0.14, headY + 0.05, 0.3, 1, 1.15, 0.5, 10);
    addBox(g, 0.14, 0.05, 0.12, 0x0c0c12, 0, headY - 0.2, 0.3);
    addBox(g, 0.34, 0.05, 0.06, 0xe8e4d8, 0, headY - 0.12, 0.34);
  } else if (L.special === 'koopa' || L.special === 'yoshi' || L.special === 'birdo') {
    for (const s of [-1, 1]) {
      addSphere(g, 0.115, 0xffffff, s * 0.15, headY + 0.15, 0.27, 0.9, 1.2, 0.7, 12);
      addSphere(g, 0.056, paintMat(dark, { roughness: 0.15 }), s * 0.16, headY + 0.15, 0.35, 1, 1.3, 0.6, 10);
      addSphere(g, 0.022, 0xffffff, s * 0.16 - 0.02, headY + 0.18, 0.39, 1, 1, 0.6, 8);
    }
  } else if (L.special === 'inkling') {
    addBox(g, 0.68, 0.2, 0.16, glassMat(0x14141c), 0, headY + 0.06, 0.27);
    for (const s of [-1, 1]) addEye(s * 0.16, headY + 0.06, 0.33, 0, 0, 0.85);
  } else if (isBoo) {
    for (const s of [-1, 1]) addEye(s * 0.14, headY + 0.08, 0.3, 0, 0, 1.1);
  } else {
    for (const s of [-1, 1]) {
      addEye(s * 0.14, headY + 0.1, 0.3, 0, 0, 1);
      // sopracciglia
      if (!isBoo) addBox(g, 0.13, 0.035, 0.06, hairM, s * 0.15, headY + 0.235, 0.31, 0, 0, s * 0.2);
    }
  }

  // naso e bocca
  if (!isBoo && L.special !== 'dryBones') {
    const noseCol = L.special === 'dk' ? 0x5c3416 : skinM;
    addSphere(g, 0.1, noseCol, 0, headY - 0.04, 0.37, 1, 0.9, 1, 10);
  }
  if (L.feature === 'mustache') {
    const col = L.special === 'wario' ? 0x18141a : 0x2a1a10;
    for (const s of [-1, 1]) addSphere(g, 0.09, stdMat(col, { roughness: 0.8 }), s * 0.12, headY - 0.17, 0.35, 1.55, 0.5, 0.55, 10);
  }
  if (isBoo) {
    addSphere(g, 0.1, 0x2a1238, 0, headY - 0.13, 0.34, 1.4, 0.9, 0.4, 8);
    addSphere(g, 0.075, 0xff5fa8, 0, headY - 0.27, 0.35, 1.0, 0.5, 1.6, 8);
  } else if (L.special === 'yoshi') {
    addSphere(g, 0.25, skinM, 0, headY - 0.07, 0.35, 1.15, 0.72, 1.25, 14);
    addSphere(g, 0.08, paintMat(0x2a1a10), 0, headY - 0.04, 0.58, 1.2, 0.6, 0.5, 8);
    for (let i = 0; i < 3; i++) addCone(g, 0.08, 0.22, paintMat(0xe52521), 0, headY + 0.37, 0.14 - i * 0.16, -0.5, 0, 0, 6);
    addSphere(g, 0.3, paintMat(0xe52521), 0, 0.42, -0.3, 0.9, 0.8, 0.7, 12);
  } else if (L.special === 'birdo') {
    addCyl(g, 0.11, 0.15, 0.34, skinM, 0, headY - 0.04, 0.46, Math.PI / 2, 0, 0, 10);
    addSphere(g, 0.17, paintMat(0xffd93b), 0, headY + 0.24, 0.16, 1, 0.7, 0.8, 10);
  } else if (L.special === 'dk') {
    addSphere(g, 0.28, paintMat(0xe2b98c), 0, headY - 0.12, 0.3, 1.1, 0.75, 0.75, 12);
    addBox(g, 0.42, 0.16, 0.1, paintMat(0x9a3a1a), 0, headY - 0.25, 0.45);
    addBox(g, 0.36, 0.5, 0.14, paintMat(0xd7262b), 0, 0.5, 0.3);
  } else if (L.special === 'bowser') {
    addSphere(g, 0.21, paintMat(0xf2d98a), 0, headY - 0.1, 0.33, 1.3, 0.75, 0.8, 10);
    for (const s of [-1, 1]) addBox(g, 0.055, 0.15, 0.055, 0xffffff, s * 0.13, headY - 0.02, 0.48);
  } else {
    addBox(g, 0.17, 0.04, 0.05, 0x7a3a2a, 0, headY - 0.2, 0.34);
  }

  // ---- Cappelli / accessori distintivi ----
  const hatY = headY + headR * 0.72;
  switch (L.hat) {
    case 'cap': {
      const capM = paintMat(L.hatColor, { roughness: 0.35, clearcoat: 0.9, clearcoatRoughness: 0.12 });
      addSphere(g, headR * 1.04, capM, 0, headY + 0.09, -0.02, 1.05, 0.82, 1.03, 20);
      // visiera del cappello
      addSphere(g, 0.3, capM, 0, headY + 0.07, 0.34, 1.15, 0.18, 1.15, 16);
      // logo bianco sul davanti
      addCyl(g, 0.11, 0.11, 0.03, paintMat(0xffffff, { roughness: 0.3 }), 0, headY + 0.22, 0.34, Math.PI / 2 - 0.45, 0, 0, 16);
      addCyl(g, 0.055, 0.055, 0.035, paintMat(L.primary, { roughness: 0.3 }), 0, headY + 0.225, 0.35, Math.PI / 2 - 0.45, 0, 0, 12);
      // occhiali da sole da corsa
      addBox(g, 0.5, 0.1, 0.05, glassMat(0x101828), 0, headY + 0.1, 0.355, 0, 0, 0);
      addBox(g, 0.54, 0.03, 0.06, darkMetalMat(), 0, headY + 0.155, 0.355, 0, 0, 0);
      break;
    }
    case 'crown': {
      const gold = paintMat(L.hatColor, { metalness: 0.9, roughness: 0.16, emissive: L.hatColor, emissiveIntensity: 0.12 });
      addCyl(g, 0.28, 0.31, 0.15, gold, 0, hatY + 0.06, 0, 0, 0, 0, 16);
      addSphere(g, 0.075, paintMat(0xe52521, { roughness: 0.15, clearcoat: 1 }), 0, hatY + 0.08, 0.3, 1, 1, 0.6, 10);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        addCone(g, 0.065, 0.19, gold, Math.cos(a) * 0.25, hatY + 0.21, Math.sin(a) * 0.25, 0, 0, 0, 8);
        addSphere(g, 0.04, paintMat(i % 2 === 0 ? 0x3aa0ff : 0xff4f8a, { roughness: 0.1 }), Math.cos(a) * 0.25, hatY + 0.31, Math.sin(a) * 0.25, 1, 1, 1, 8);
      }
      if (L.special === 'zelda') {
        // Lunghi capelli biondi e ciocche laterali: silhouette da principessa Zelda.
        addSphere(g, 0.31, hairM, 0, headY + 0.2, -0.13, 1.12, 0.83, 1.0, 16);
        for (const s of [-1, 1]) {
          addCapsule(g, 0.105, 0.43, hairM, s * 0.36, headY - 0.05, 0.015, 0.08, 0, s * -0.08, 0.82, 1, 1);
          addSphere(g, 0.08, paintMat(0xe9c843), s * 0.16, headY + 0.12, 0.34, 0.8, 0.45, 0.45, 8);
        }
      }
      break;
    }
    case 'mushroomCap': {
      const capCol = L.special === 'toadette' ? 0xff9ccc : 0xffffff;
      const capM = paintMat(capCol, { roughness: 0.3 });
      addSphere(g, 0.64, capM, 0, headY + 0.32, 0, 1.16, 0.74, 1.16, 22);
      const spotM = paintMat(L.hatColor, { roughness: 0.3, clearcoat: 1 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addSphere(g, 0.15, spotM, Math.cos(a) * 0.42, headY + 0.55, Math.sin(a) * 0.42, 1, 0.42, 1, 12);
      }
      addSphere(g, 0.15, spotM, 0, headY + 0.76, 0, 1, 0.42, 1, 12);
      // occhiali
      addBox(g, 0.44, 0.09, 0.04, glassMat(0x14243c), 0, headY + 0.1, 0.36, 0, 0, 0);
      if (L.special === 'toadette') {
        for (const s of [-1, 1]) addSphere(g, 0.21, paintMat(L.primary), s * 0.47, headY + 0.1, -0.05, 0.8, 1.1, 0.8, 12);
      }
      break;
    }
    case 'mask': {
      const hoodM = paintMat(L.hatColor, { roughness: 0.35, clearcoat: 0.7 });
      addSphere(g, headR * 1.06, hoodM, 0, headY + 0.05, -0.03, 1.04, 1.06, 1.02, 20);
      addSphere(g, 0.31, paintMat(0xffffff, { roughness: 0.3 }), 0, headY + 0.03, 0.24, 1.05, 1.12, 0.55, 18);
      for (const s of [-1, 1]) {
        addSphere(g, 0.08, paintMat(0x1a1620, { roughness: 0.15 }), s * 0.12, headY + 0.06, 0.42, 1.0, 1.4, 0.45, 10);
        addSphere(g, 0.025, 0xffffff, s * 0.12 - 0.02, headY + 0.1, 0.47, 1, 1, 0.5, 6);
      }
      addBox(g, 0.17, 0.05, 0.04, 0x1a1620, 0, headY - 0.14, 0.44);
      break;
    }
    case 'ears': {
      if (L.special === 'link') {
        addSphere(g, 0.35, hairM, 0, headY + 0.23, -0.04, 1.03, 0.72, 1.02, 16);
        for (const s of [-1, 1]) addBox(g, 0.1, 0.36, 0.12, hairM, s * 0.3, headY - 0.16, 0.16);
        addCone(g, 0.09, 0.42, paintMat(0x2f8f4f), 0, headY + 0.52, -0.04, 0.1, 0, 0, 8);
        // orecchie a punta lunghe (già fatte) + visiera blu
        addBox(g, 0.42, 0.08, 0.04, glassMat(0x1c58b8), 0, headY + 0.1, 0.36);
      } else {
        const hatM = paintMat(L.hatColor, { roughness: 0.4 });
        addSphere(g, headR * 1.04, hatM, 0, headY + 0.14, -0.02, 1.04, 0.78, 1.02, 18);
        for (const s of [-1, 1]) addCone(g, 0.14, 0.28, hatM, s * 0.24, headY + 0.46, 0, 0, 0, s * -0.2, 10);
        addSphere(g, 0.13, 0xf2efe6, 0, headY + 0.44, 0, 1, 1, 1, 10);
        addSphere(g, 0.22, hatM, 0, 0.2, -0.42, 0.8, 0.8, 1.4, 10);
      }
      break;
    }
    case 'spikes': {
      addSphere(g, 0.31, hairM, 0, headY + 0.21, -0.08, 1.15, 0.8, 1.05, 16);
      // corna grandi
      for (const s of [-1, 1]) {
        addCone(g, 0.12, 0.36, paintMat(0xf2e6c9, { roughness: 0.4 }), s * 0.27, headY + 0.45, -0.02, -0.25, 0, s * -0.4, 10);
      }
      // guscio con spine
      addSphere(g, 0.58, paintMat(0x2f7a3a, { roughness: 0.4 }), 0, 0.5, -0.38, 1.05, 1.05, 0.72, 16);
      addSphere(g, 0.5, paintMat(0xe8c76a, { roughness: 0.5 }), 0, 0.45, -0.14, 0.9, 0.9, 0.5, 16);
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.5;
        addCone(g, 0.1, 0.28, paintMat(0xf2e6c9), Math.sin(a) * 0.52, 0.68 + Math.cos(a) * 0.12, -0.62, -0.9, 0, 0, 8);
      }
      break;
    }
    case 'bow': {
      const bowM = paintMat(L.hatColor, { roughness: 0.32 });
      for (const s of [-1, 1]) addCone(g, 0.21, 0.42, bowM, s * 0.31, headY + 0.5, 0.02, 0, 0, s * 1.35, 12);
      addSphere(g, 0.1, bowM, 0, headY + 0.5, 0.02, 1, 1, 1, 10);
      addSphere(g, 0.3, hairM, 0, headY + 0.29, -0.08, 1.02, 0.6, 1.0, 14);
      break;
    }
    case 'helmet': {
      const helmM = paintMat(L.hatColor, { roughness: 0.22, metalness: 0.35 });
      addSphere(g, headR * 1.1, helmM, 0, headY + 0.08, -0.02, 1.05, 0.95, 1.06, 20);
      addBox(g, 0.56, 0.2, 0.08, glassMat(0x1a2a44), 0, headY + 0.08, 0.36);
      break;
    }
    case 'clown': break;
    default: {
      if (L.special === 'inkling') {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          addCapsule(g, 0.14, 0.24, hairM, Math.cos(a) * 0.26, headY + 0.3 - Math.sin(a) * 0.04, -0.12 + Math.sin(a) * 0.2, 0.6, 0, 0, 0.85, 0.85, 1.2);
        }
        addSphere(g, 0.43, hairM, 0, headY + 0.27, -0.12, 1.0, 0.8, 0.9, 16);
      } else if (L.special === 'boo') {
        const crownM = paintMat(L.hatColor, { metalness: 0.8, roughness: 0.2 });
        addCyl(g, 0.2, 0.22, 0.14, crownM, 0, hatY + 0.02, 0, 0, 0, 0, 12);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          addCone(g, 0.05, 0.14, crownM, Math.cos(a) * 0.19, hatY + 0.14, Math.sin(a) * 0.19, 0, 0, 0, 8);
        }
      } else if (L.special === 'dryBones') {
        addSphere(g, 0.2, 0x6a2a2a, 0, hatY, 0.02, 1.0, 0.5, 1.0, 10);
      } else if (L.special !== 'dk' && L.special !== 'bowser') {
        addSphere(g, 0.35, hairM, 0, headY + 0.22, -0.08, 1.02, 0.68, 1.0, 16);
      }
      break;
    }
  }

  // Koopa: guscio con dettagli
  if (L.special === 'koopa') {
    addSphere(g, 0.43, paintMat(0x2fae4f, { roughness: 0.35 }), 0, 0.45, -0.32, 1.0, 1.05, 0.66, 16);
    addSphere(g, 0.37, paintMat(0xfff3c4, { roughness: 0.5 }), 0, 0.42, -0.16, 0.95, 1.0, 0.5, 16);
    addSphere(g, 0.13, paintMat(0xffffff), 0, 0.42, -0.34, 1, 1, 0.6, 10);
  }
  if (L.special === 'dryBones') {
    for (let i = 0; i < 3; i++) addBox(g, 0.44, 0.05, 0.08, 0xe8e4d8, 0, 0.3 + i * 0.12, 0.3);
  }
  if (L.special === 'tanooki') {
    for (const s of [-1, 1]) addSphere(g, 0.07, 0x2a1a10, s * 0.13, headY - 0.05, 0.34, 1.1, 0.8, 0.5, 8);
  }
  // scarpe visibili in basso
  for (const s of [-1, 1]) addSphere(g, 0.12, bootM, s * 0.18, 0.08, 0.32, 1.0, 0.7, 1.25, 10);
  return g;
}

// ---------------------------------------------------------------------------
// CLOWN CAR (Bowser Jr.)
// ---------------------------------------------------------------------------

function buildClownCarVisual(root: THREE.Group, tilt: THREE.Group, char: CharacterDef, wheelR: number): { wheels: THREE.Object3D[]; propeller: THREE.Object3D } {
  const pod = new THREE.Group();
  tilt.add(pod);
  const bodyCol = 0xf2f2e8;
  addSphere(pod, 1.05, paintMat(bodyCol, { roughness: 0.25 }), 0, 1.1, 0, 1.15, 0.95, 1.15, 24);
  constantSpots(pod);
  addSphere(pod, 0.5, stdMat(0x2a1a1a, { roughness: 0.7 }), 0, 1.05, 0.98, 1.15, 0.62, 0.5, 16);
  for (let i = -2; i <= 2; i++) {
    addBox(pod, 0.12, 0.16, 0.08, paintMat(0xffffff), i * 0.17, 1.22 - Math.abs(i) * 0.02, 1.26);
    addBox(pod, 0.11, 0.13, 0.08, paintMat(0xffffff), i * 0.17 + 0.05, 0.86, 1.25);
  }
  for (const s of [-1, 1]) {
    addSphere(pod, 0.2, paintMat(0xffffff), s * 0.55, 1.75, 0.5, 0.8, 1.2, 0.6, 12);
    addSphere(pod, 0.11, paintMat(0x1a1620), s * 0.56, 1.74, 0.63, 0.85, 1.25, 0.5, 10);
  }
  // fari luminosi
  for (const s of [-1, 1]) addSphere(pod, 0.13, lampMat(0xfff2b0, 2.6), s * 0.72, 1.35, 0.92, 1, 1, 0.6, 10);
  const prop = new THREE.Group();
  prop.position.set(0, 1.3, -1.25);
  addCyl(prop, 0.08, 0.08, 0.5, chromeMat(), 0, 0, 0, Math.PI / 2, 0, 0, 12);
  for (let i = 0; i < 3; i++) {
    const blade = addBox(prop, 0.16, 0.9, 0.05, paintMat(0xdddddd), 0, 0, -0.05);
    blade.rotation.z = (i / 3) * Math.PI * 2;
  }
  pod.add(prop);
  const wheels: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.position.set(s * 1.05, 0.45, 0.2);
    addSphere(w, 0.42, paintMat(0x2fae4f, { roughness: 0.3 }), 0, 0, 0, 1, 1, 1, 14);
    pod.add(w);
    wheels.push(w);
  }
  const jr = new THREE.Group();
  jr.position.set(0, 1.55, 0.1);
  const jrChar: CharacterDef = { ...char, look: { ...char.look, scale: 0.8 } };
  const d = buildDriver({ ...jrChar, weightClass: 1 });
  d.position.set(0, -0.65, 0);
  jr.add(d);
  pod.add(jr);
  void wheelR;
  return { wheels, propeller: prop };
}

function constantSpots(pod: THREE.Group): void {
  const spots: [number, number, number][] = [
    [-0.7, 1.45, 0.55], [0.72, 1.5, 0.45], [-0.8, 0.95, -0.4], [0.75, 0.9, -0.5],
    [0, 1.85, -0.45], [-0.5, 1.2, -0.85], [0.5, 1.1, -0.85],
  ];
  for (const [x, y, z] of spots) addSphere(pod, 0.22, paintMat(0x2fae4f, { roughness: 0.3 }), x, y, z, 1, 1, 0.4, 10);
}

// ---------------------------------------------------------------------------
// RUOTE DETTAGLIATE (battistrada scolpito, cerchioni colorati, razze, bulloni)
// ---------------------------------------------------------------------------

function buildWheels(root: THREE.Group, parts: VehicleParts, wheelR: number): { wheels: THREE.Object3D[]; frontSteer: THREE.Object3D[]; rearZ: number; frontZ: number; xOff: number } {
  const bodyDef = getBody(parts.body);
  const wheelDef = getWheels(parts.wheels);
  const wheels: THREE.Object3D[] = [];
  const frontSteer: THREE.Object3D[] = [];
  const isMoto = parts.body === 'moto';
  const xOff = isMoto ? 0 : 0.98;
  const frontZ = isMoto ? 1.35 : 0.95 + (bodyDef.wheelBase - 1.5) * 0.5;
  const rearZ = isMoto ? -1.2 : -0.9 - (bodyDef.wheelBase - 1.5) * 0.5;
  const tireMat = rubberMat();
  const hubColor = parts.wheels === 'slick' ? 0xffd93b : parts.wheels === 'monster' ? 0xe52521 : parts.wheels === 'small' ? 0x4fd8ff : 0xc8ccd6;
  const hubMat = paintMat(hubColor, { metalness: 0.75, roughness: 0.2, clearcoat: 0.6 });
  const width = wheelDef.id === 'monster' ? 0.52 : wheelDef.id === 'small' ? 0.26 : isMoto ? 0.2 : 0.38;
  const makeWheel = (x: number, z: number, steerable: boolean): void => {
    const steer = new THREE.Group();
    steer.position.set(x, wheelR, z);
    const spin = new THREE.Group();
    // pneumatico
    const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, width, 22, 1, false);
    tireGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(tireGeo, tireMat));
    // spalle arrotondate
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.9, 0.09, 8, 22), tireMat);
      shoulder.rotation.y = Math.PI / 2;
      shoulder.position.x = s * width * 0.42;
      spin.add(shoulder);
    }
    // battistrada scolpito (blocchi istanziati)
    const blocks = 16;
    const treadGeo = new THREE.BoxGeometry(width * 0.86, 0.07, 0.2);
    const treadMesh = new THREE.InstancedMesh(treadGeo, tireMat, blocks);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let i = 0; i < blocks; i++) {
      const a = (i / blocks) * Math.PI * 2;
      e.set(a, 0, (i % 2 === 0 ? 1 : -1) * 0.22);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(0, Math.cos(a) * (wheelR + 0.005), Math.sin(a) * (wheelR + 0.005)), q, new THREE.Vector3(1, 1, 1));
      treadMesh.setMatrixAt(i, m);
    }
    treadMesh.instanceMatrix.needsUpdate = true;
    treadMesh.castShadow = true;
    spin.add(treadMesh);
    // cerchione esterno colorato
    const rimGeo = new THREE.CylinderGeometry(wheelR * 0.58, wheelR * 0.58, width + 0.03, 18);
    rimGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(rimGeo, hubMat));
    // canale del cerchio
    const ring = new THREE.Mesh(new THREE.TorusGeometry(wheelR * 0.58, 0.055, 8, 20), chromeMat());
    ring.rotation.y = Math.PI / 2;
    ring.position.x = width * 0.5;
    spin.add(ring);
    // razze istanziate
    const spokes = 5;
    const spokeGeo = new THREE.BoxGeometry(0.05, wheelR * 0.95, 0.075);
    const spokeMesh = new THREE.InstancedMesh(spokeGeo, hubMat, spokes);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      e.set(a, 0, 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(width * 0.53, 0, 0), q, new THREE.Vector3(1, 1, 1));
      spokeMesh.setMatrixAt(i, m);
    }
    spokeMesh.instanceMatrix.needsUpdate = true;
    spin.add(spokeMesh);
    // bulloni
    const bolts = 5;
    const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.06, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const boltMesh = new THREE.InstancedMesh(boltGeo, chromeMat(), bolts);
    for (let i = 0; i < bolts; i++) {
      const a = (i / bolts) * Math.PI * 2 + 0.4;
      m.compose(new THREE.Vector3(width * 0.56, Math.cos(a) * wheelR * 0.32, Math.sin(a) * wheelR * 0.32), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      boltMesh.setMatrixAt(i, m);
    }
    boltMesh.instanceMatrix.needsUpdate = true;
    spin.add(boltMesh);
    // mozzo centrale
    const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), chromeMat());
    capMesh.rotation.z = Math.PI / 2;
    capMesh.position.x = width * 0.56;
    spin.add(capMesh);
    steer.add(spin);
    root.add(steer);
    wheels.push(spin);
    if (steerable) frontSteer.push(steer);
  };
  if (isMoto) {
    makeWheel(0, frontZ, true);
    makeWheel(0, rearZ, false);
  } else {
    makeWheel(-xOff, frontZ, true);
    makeWheel(xOff, frontZ, true);
    makeWheel(-xOff, rearZ, false);
    makeWheel(xOff, rearZ, false);
  }
  return { wheels, frontSteer, rearZ, frontZ, xOff };
}

/** Dettagli comuni: telaio, sospensioni, sedile, scarichi, fari, paraurti */
function buildChassisDetails(tilt: THREE.Group, parts: VehicleParts, wheelR: number, frontZ: number, rearZ: number, xOff: number, bodyM: THREE.Material, accM: THREE.Material): void {
  const darkM = darkMetalMat();
  const chrome = chromeMat();
  const baseY = wheelR * 0.85;
  const isMoto = parts.body === 'moto';
  // telaio inferiore
  addBox(tilt, isMoto ? 0.32 : 1.15, 0.12, Math.abs(frontZ - rearZ) + 0.7, darkM, 0, baseY * 0.62, (frontZ + rearZ) / 2);
  // paraurti anteriore tubolare
  if (!isMoto) {
    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.75, 10), darkM);
    bumper.rotation.z = Math.PI / 2;
    bumper.position.set(0, baseY + 0.28, frontZ + 0.48);
    tilt.add(bumper);
    for (const s of [-1, 1]) {
      addCyl(tilt, 0.05, 0.05, 0.42, darkM, s * 0.7, baseY + 0.34, frontZ + 0.3, Math.PI / 2, 0, 0, 8);
      // fari anteriori luminosi
      addSphere(tilt, 0.135, lampMat(0xfff6c8, 3.4), s * 0.52, baseY + 0.58, frontZ + 0.22, 1, 1, 0.7, 12);
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.03, 6, 16), chrome);
      bezel.position.set(s * 0.52, baseY + 0.58, frontZ + 0.26);
      tilt.add(bezel);
    }
  } else {
    // faro moto
    addSphere(tilt, 0.17, lampMat(0xfff6c8, 3.4), 0, baseY + 0.88, frontZ + 0.28, 1, 1, 0.8, 12);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 6, 16), chrome);
    bezel.position.set(0, baseY + 0.88, frontZ + 0.33);
    tilt.add(bezel);
  }
  // sospensioni: bracci oscillanti + molle
  const sx = isMoto ? 0.16 : xOff * 0.72;
  for (const s of [-1, 1]) {
    for (const zz of [frontZ, rearZ]) {
      const sxPos = isMoto ? 0 : s * sx;
      addCyl(tilt, 0.045, 0.045, Math.abs(zz) * 0.55 + 0.25, darkM, sxPos, wheelR * 0.92, zz * 0.78, 0.35, 0, 0, 8);
    }
  }
  if (!isMoto) {
    for (const s of [-1, 1]) {
      // molla ammortizzatore colorata (oro)
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.42, 10), paintMat(0xffc23a, { metalness: 0.7, roughness: 0.25 }));
      spring.position.set(s * (xOff * 0.58), wheelR * 1.25, rearZ + 0.3);
      spring.rotation.x = 0.35;
      tilt.add(spring);
      for (let k = 0; k < 4; k++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.022, 5, 12), paintMat(0xffc23a));
        coil.rotation.x = Math.PI / 2 + 0.35;
        coil.position.set(s * (xOff * 0.58), wheelR * 1.06 + k * 0.1, rearZ + 0.3 - k * 0.035);
        tilt.add(coil);
      }
    }
  }
  // sedile avvolgente con schienale e fianchetti
  const seatM = paintMat(0x1c1e28, { roughness: 0.55, metalness: 0.05, clearcoat: 0.3 });
  const seatZ = isMoto ? -0.28 : -0.24;
  const seatY = isMoto ? baseY + 0.62 : baseY + 0.5;
  addBox(tilt, 0.7, 0.16, 0.62, seatM, 0, seatY - 0.15, seatZ - 0.05);
  const back = addBox(tilt, 0.74, 0.72, 0.16, seatM, 0, seatY + 0.18, seatZ - 0.38, -0.14, 0, 0);
  void back;
  for (const s of [-1, 1]) {
    addBox(tilt, 0.14, 0.5, 0.6, seatM, s * 0.36, seatY + 0.1, seatZ - 0.02, 0, 0, s * -0.12);
    // cinture di sicurezza
    addBox(tilt, 0.06, 0.6, 0.04, paintMat(0xe52521), s * 0.2, seatY + 0.25, seatZ - 0.28, -0.14, 0, s * 0.12);
  }
  // doppio tubo di scappamento cromato con griglia
  if (!isMoto) {
    for (const s of [-1, 1]) {
      const pipe = addCyl(tilt, 0.095, 0.115, 0.62, chrome, s * 0.34, baseY + 0.62, rearZ - 0.42, Math.PI / 2 - 0.22, 0, 0, 14);
      void pipe;
      const inner = addCyl(tilt, 0.075, 0.075, 0.03, stdMat(0x0b0b10, { roughness: 0.6 }), s * 0.34, baseY + 0.62 + 0.07, rearZ - 0.72, Math.PI / 2 - 0.22, 0, 0, 12);
      inner.position.y += 0.075;
      const grille = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 16), chrome);
      grille.position.set(s * 0.34, baseY + 0.69, rearZ - 0.735);
      grille.rotation.x = -0.22;
      tilt.add(grille);
    }
    // diffusore posteriore
    addBox(tilt, 1.1, 0.2, 0.16, darkM, 0, baseY + 0.36, rearZ - 0.35);
  } else {
    const pipe = addCyl(tilt, 0.085, 0.1, 0.62, chrome, 0.24, baseY + 0.55, rearZ - 0.25, Math.PI / 2 - 0.3, 0, 0, 14);
    void pipe;
    addBox(tilt, 0.5, 0.16, 0.14, darkM, 0, baseY + 0.36, rearZ - 0.25);
  }
  void accM;
}

function buildBody(tilt: THREE.Group, char: CharacterDef, parts: VehicleParts, wheelR: number, frontZ: number, rearZ: number, xOff: number): void {
  const L = char.look;
  const bodyCol = L.primary;
  const accCol = L.secondary;
  const bodyM = paintMat(bodyCol, { roughness: 0.24, metalness: 0.32 });
  const accM = paintMat(accCol, { roughness: 0.3, metalness: 0.2 });
  const whiteM = paintMat(0xf4f6fa, { roughness: 0.25 });
  const darkM = darkMetalMat();
  const baseY = wheelR * 0.85;

  if (parts.body === 'moto') {
    // carena aerodinamica smussata
    addCapsule(tilt, 0.34, 1.7, bodyM, 0, baseY + 0.52, 0.1, Math.PI / 2, 0, 0, 1.0, 0.86, 1.0);
    addSphere(tilt, 0.4, accM, 0, baseY + 0.66, 0.72, 0.85, 0.62, 1.4, 16);
    addSphere(tilt, 0.34, bodyM, 0, baseY + 0.82, 1.04, 0.8, 0.9, 0.75, 14);
    addBox(tilt, 0.32, 0.24, 0.5, darkM, 0, baseY + 0.44, -0.5);
    // cupolino trasparente
    addBox(tilt, 0.42, 0.32, 0.05, glassMat(0x9fdcff), 0, baseY + 0.98, 0.94, -0.5, 0, 0);
    // parafango anteriore
    addBox(tilt, 0.3, 0.08, 0.9, bodyM, 0, baseY + 0.62, frontZ + 0.05, 0.05, 0, 0);
    // codino
    addSphere(tilt, 0.26, accM, 0, baseY + 0.8, rearZ + 0.3, 0.85, 0.7, 1.3, 14);
    // strisce laterali
    for (const s of [-1, 1]) addBox(tilt, 0.02, 0.12, 1.3, whiteM, s * 0.34, baseY + 0.54, 0.1);
  } else if (parts.body === 'offroad') {
    // telaio rialzato smussato
    addCapsule(tilt, 0.55, 1.5, bodyM, 0, baseY + 0.5, 0, Math.PI / 2, 0, 0, 1.5, 0.62, 0.9);
    addCap(tilt, 1.45, 0.95, 0.9, accM, 0, baseY + 0.84, 0.78);
    // parafanghi
    for (const s of [-1, 1]) {
      addSphere(tilt, 0.42, darkM, s * 1.04, baseY + 1.04, frontZ, 0.72, 0.36, 1.5, 12);
      addSphere(tilt, 0.42, darkM, s * 1.04, baseY + 0.98, rearZ, 0.72, 0.36, 1.5, 12);
    }
    // roll bar cromato
    for (const s of [-1, 1]) {
      addCyl(tilt, 0.06, 0.06, 1.2, darkM, s * 0.72, baseY + 1.26, -0.72, 0, 0, 0, 10);
      addCyl(tilt, 0.06, 0.06, 0.95, darkM, s * 0.72, baseY + 1.84, -0.28, Math.PI / 2 - 0.25, 0, 0, 10);
    }
    addCyl(tilt, 0.06, 0.06, 1.6, darkM, 0, baseY + 1.88, -0.72, 0, 0, Math.PI / 2, 10);
    // fari sul roll bar
    for (const s of [-1, 1]) addSphere(tilt, 0.15, lampMat(0xfff6c8, 3.2), s * 0.4, baseY + 2.02, -0.66, 1, 1, 0.8, 10);
    addBox(tilt, 1.9, 0.24, 0.28, darkM, 0, baseY + 0.34, frontZ + 0.28);
    addBox(tilt, 1.3, 0.22, 0.3, accM, 0, baseY + 0.68, rearZ - 0.28);
  } else if (parts.body === 'bolide') {
    // fusoliera bassa e affusolata
    addCapsule(tilt, 0.44, 2.0, bodyM, 0, baseY + 0.4, 0.05, Math.PI / 2, 0, 0, 1.7, 0.62, 0.72);
    addCap(tilt, 1.3, 0.85, 0.5, accM, 0, baseY + 0.52, 0.95);
    addBox(tilt, 1.85, 0.14, 0.32, darkM, 0, baseY + 0.26, frontZ + 0.48);
    // pinne laterali
    for (const s of [-1, 1]) {
      addBox(tilt, 0.1, 0.32, 1.3, accM, s * 1.0, baseY + 0.54, -0.4);
      addBox(tilt, 0.03, 0.1, 1.1, whiteM, s * 1.065, baseY + 0.58, -0.4);
    }
    // alettone posteriore con supporti
    for (const s of [-1, 1]) addBox(tilt, 0.08, 0.62, 0.14, darkM, s * 0.62, baseY + 0.86, rearZ - 0.2);
    addBox(tilt, 1.75, 0.09, 0.5, accM, 0, baseY + 1.18, rearZ - 0.2);
    for (const s of [-1, 1]) addBox(tilt, 0.05, 0.2, 0.44, whiteM, s * 0.86, baseY + 1.2, rearZ - 0.2);
    addBox(tilt, 0.9, 0.2, 0.7, darkM, 0, baseY + 0.66, -1.0);
  } else {
    // Kart standard: telaio aerodinamico smussato
    addCapsule(tilt, 0.52, 1.25, bodyM, 0, baseY + 0.44, 0, Math.PI / 2, 0, 0, 1.55, 0.62, 0.95);
    addCap(tilt, 1.4, 0.95, 0.85, accM, 0, baseY + 0.66, 0.8);
    // muso appuntito
    addSphere(tilt, 0.34, bodyM, 0, baseY + 0.5, frontZ + 0.26, 1.15, 0.72, 1.25, 16);
    addBox(tilt, 1.72, 0.16, 0.3, darkM, 0, baseY + 0.3, rearZ - 0.34);
    // fiancate con strisce bianche
    for (const s of [-1, 1]) {
      addBox(tilt, 0.22, 0.32, 1.25, accM, s * 0.86, baseY + 0.56, 0);
      addBox(tilt, 0.03, 0.1, 1.1, whiteM, s * 0.975, baseY + 0.6, 0);
    }
    // motore posteriore con alette
    addBox(tilt, 0.74, 0.44, 0.62, darkM, 0, baseY + 0.72, -1.05);
    for (let i = 0; i < 4; i++) addBox(tilt, 0.78, 0.05, 0.1, paintMat(0xc8ccd6, { metalness: 0.7 }), 0, baseY + 0.56 + i * 0.11, -1.05);
    // numero di gara sul muso
    addBox(tilt, 0.3, 0.03, 0.3, whiteM, 0, baseY + 0.74, frontZ + 0.12, -0.12, 0, 0);
  }
  void char;
  buildChassisDetails(tilt, parts, wheelR, frontZ, rearZ, xOff, bodyM, accM);
}

/** Cappuccio motore/cofano smussato */
function addCap(parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// VOLANTE (che gira con lo sterzo)
// ---------------------------------------------------------------------------
function buildSteeringWheel(parent: THREE.Object3D, seatY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, seatY + 0.62, 0.46);
  g.rotation.x = -1.05;
  const leather = paintMat(0x1b1d26, { roughness: 0.5, clearcoat: 0.2 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.042, 10, 24), leather);
  g.add(rim);
  // razze
  addBox(g, 0.36, 0.045, 0.03, chromeMat(), 0, 0, 0);
  addBox(g, 0.045, 0.19, 0.03, chromeMat(), 0, -0.09, 0);
  // mozzo con emblema colorato
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14), paintMat(0xffd93b, { metalness: 0.8, roughness: 0.2 }));
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  // impugnature
  for (const s of [-1, 1]) addSphere(g, 0.055, leather, s * 0.19, 0, 0, 1, 1.4, 1.2, 10);
  parent.add(g);
  return g;
}

// ---------------------------------------------------------------------------
// GLIDER (deltaplano)
// ---------------------------------------------------------------------------
function buildGlider(parts: VehicleParts, char: CharacterDef): THREE.Group {
  const g = new THREE.Group();
  const gd = getGlider(parts.glider);
  const col = char.look.primary;
  const acc = char.look.secondary;
  const wingM = paintMat(col, { roughness: 0.35, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.08 });
  const accM = paintMat(acc, { roughness: 0.35, side: THREE.DoubleSide });
  if (gd.id === 'superWing') {
    for (const s of [-1, 1]) {
      addBox(g, 2.0, 0.08, 0.85, wingM, s * 1.15, 0, 0, 0, s * -0.28, s * 0.1);
      addBox(g, 0.3, 0.1, 0.88, accM, s * 1.9, 0.02, -0.17, 0, s * -0.28, s * 0.1);
    }
    addBox(g, 0.22, 0.14, 1.0, accM, 0, 0, 0);
    addCyl(g, 0.05, 0.05, 1.2, darkMetalMat(), 0, -0.65, 0.1, 0, 0, 0, 8);
  } else if (gd.id === 'parachute') {
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      paintMat(col, { roughness: 0.4, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.08 }),
    );
    canopy.position.set(0, 0.2, 0);
    canopy.scale.set(1, 0.62, 1);
    g.add(canopy);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      addCyl(g, 0.02, 0.02, 1.5, chromeMat(), Math.cos(a) * 0.7, -0.6, Math.sin(a) * 0.7, Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55, 5);
    }
    addBox(g, 0.1, 0.1, 0.1, accM, 0, 0.5, 0);
  } else {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(2.2, 0.55);
    shape.lineTo(1.9, -0.1);
    shape.lineTo(2.3, -0.75);
    shape.lineTo(1.4, -0.55);
    shape.lineTo(1.0, -1.0);
    shape.lineTo(0.5, -0.55);
    shape.lineTo(0, -0.35);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(geo, wingM);
      m.rotation.x = Math.PI / 2;
      m.scale.x = s;
      m.position.set(0, 0, 0.1);
      g.add(m);
    }
    for (const s of [-1, 1]) addCone(g, 0.12, 0.4, paintMat(0x6a3cff), s * 0.25, 0.1, 0.2, 0, 0, s * 0.4, 8);
    addCyl(g, 0.05, 0.05, 1.2, darkMetalMat(), 0, -0.65, 0.1, 0, 0, 0, 8);
  }
  g.position.set(0, 2.4, -0.1);
  g.visible = false;
  return g;
}

export function buildKartVisual(char: CharacterDef, parts: VehicleParts): KartVisual {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);
  const wheelDef = getWheels(parts.wheels);
  const bodyDef = getBody(parts.body);
  const wheelR = wheelDef.radius;
  const bodyM = paintMat(char.look.primary, { roughness: 0.24, metalness: 0.32 });
  root.userData.bodyMat = bodyM;

  const isClown = char.look.special === 'clownCar';
  let wheels: THREE.Object3D[] = [];
  let frontSteer: THREE.Object3D[] = [];
  let propeller: THREE.Object3D | undefined;
  let steeringWheel: THREE.Object3D | null = null;
  let driver = new THREE.Group();

  if (isClown) {
    const res = buildClownCarVisual(root, tilt, char, wheelR);
    wheels = res.wheels;
    propeller = res.propeller;
  } else {
    const w = buildWheels(tilt, parts, wheelR);
    wheels = w.wheels;
    frontSteer = w.frontSteer;
    buildBody(tilt, char, parts, wheelR, w.frontZ, w.rearZ, w.xOff);
    // pilota seduto
    driver = buildDriver(char);
    const lean = bodyDef.lean ? -0.22 : 0;
    const seatZ = parts.body === 'moto' ? -0.32 : -0.24;
    const seatY = parts.body === 'moto' ? wheelR * 0.85 + 0.45 : parts.body === 'offroad' ? wheelR * 0.85 + 0.6 : wheelR * 0.85 + 0.4;
    driver.position.set(0, seatY, seatZ);
    driver.rotation.x = lean;
    tilt.add(driver);
    if (parts.body !== 'moto') {
      steeringWheel = buildSteeringWheel(tilt, seatY);
    } else {
      // manubrio moto
      const hb = new THREE.Group();
      hb.position.set(0, seatY + 0.42, 0.5);
      addCyl(hb, 0.035, 0.035, 0.62, chromeMat(), 0, 0, 0, 0, 0, Math.PI / 2, 10);
      for (const s of [-1, 1]) addCyl(hb, 0.05, 0.05, 0.18, rubberMat(), s * 0.25, 0, 0, 0, 0, Math.PI / 2, 10);
      tilt.add(hb);
      steeringWheel = hb;
    }
  }

  const glider = buildGlider(parts, char);
  tilt.add(glider);

  const balloonGroup = new THREE.Group();
  const bColors = [0xff4f6f, 0x4fd8ff, 0xffd93b];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 14, 12),
      paintMat(bColors[i], { roughness: 0.2, emissive: bColors[i], emissiveIntensity: 0.25 }),
    );
    b.scale.set(1, 1.2, 1);
    b.position.set(-0.7 + i * 0.7, 3.2 + (i % 2) * 0.3, -0.9);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    string.position.set(b.position.x, b.position.y - 0.95, b.position.z);
    balloonGroup.add(b, string);
  }
  balloonGroup.visible = false;
  tilt.add(balloonGroup);

  // ombre dinamiche: ogni mesh del kart lancia e riceve ombre
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });

  return {
    root, tilt, wheels, frontSteer, glider, balloonGroup, propeller, steeringWheel, wheelRadius: wheelR,
    bodyId: parts.body, driver, bodyColor: new THREE.Color(char.look.primary),
  };
}

export function buildBulletMesh(): THREE.Group {
  const g = new THREE.Group();
  const black = paintMat(0x1a1a22, { roughness: 0.3, metalness: 0.5 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 1.6, 8, 18), black);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.2, 18), black);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.75;
  g.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.set(s * 0.4, 0.42, 0.95);
    eye.scale.set(1, 0.6, 1);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
    pupil.position.set(s * 0.42, 0.46, 1.12);
    g.add(eye, pupil);
  }
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.7, 4, 8), black);
    arm.position.set(s * 1.0, -0.25, 0.3);
    arm.rotation.z = s * -0.7;
    g.add(arm);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 10), new THREE.MeshBasicMaterial({ color: 0xffb03a, transparent: true, opacity: 0.8 }));
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = -2.2;
  g.add(flame);
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return g;
}
