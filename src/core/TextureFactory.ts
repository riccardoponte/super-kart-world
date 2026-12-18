import * as THREE from 'three';

/**
 * Generatore procedurale di texture PBR ad alta risoluzione (1024x1024)
 * per l'upgrade grafico stile Mario Kart 8: ogni superficie ha
 * diffuse (map), roughnessMap e normalMap derivate da una height map.
 */

export interface PBRSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const TEX_SIZE = 1024;

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = TEX_SIZE;
  c.height = TEX_SIZE;
  return [c, c.getContext('2d')!];
}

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

function finishTex(c: HTMLCanvasElement, srgb: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Converte una height map (float 0..1) in normal map RGB tramite Sobel. */
function heightToNormalCanvas(height: Float32Array, strength: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  const S = TEX_SIZE;
  for (let y = 0; y < S; y++) {
    const ym = ((y - 1 + S) % S) * S;
    const y0 = y * S;
    const yp = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S;
      const xp = (x + 1) % S;
      const tl = height[ym + xm], tc = height[ym + x], tr = height[ym + xp];
      const ml = height[y0 + xm], mr = height[y0 + xp];
      const bl = height[yp + xm], bc = height[yp + x], br = height[yp + xp];
      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const i = (y0 + x) * 4;
      d[i] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function roughnessCanvas(values: Float32Array): HTMLCanvasElement {
  const [c, ctx] = makeCanvas();
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const d = img.data;
  for (let i = 0; i < TEX_SIZE * TEX_SIZE; i++) {
    const v = Math.max(0, Math.min(1, values[i])) * 255;
    d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function buildPBR(key: string, seed: number, paint: (ctx: CanvasRenderingContext2D, rnd: () => number, height: Float32Array, rough: Float32Array) => void, normalStrength = 2.0): PBRSet {
  const cached = pbrCache.get(key);
  if (cached) return cached;
  const [c, ctx] = makeCanvas();
  const rnd = mulberry32(seed);
  const height = new Float32Array(TEX_SIZE * TEX_SIZE);
  const rough = new Float32Array(TEX_SIZE * TEX_SIZE).fill(0.85);
  paint(ctx, rnd, height, rough);
  const map = finishTex(c, true);
  const roughnessMap = finishTex(roughnessCanvas(rough), false);
  const normalMap = finishTex(heightToNormalCanvas(height, normalStrength), false);
  const set: PBRSet = { map, roughnessMap, normalMap };
  pbrCache.set(key, set);
  return set;
}

const pbrCache = new Map<string, PBRSet>();

/** Riempie una height/roughness map con rumore frattale semplice. */
function fbmField(rnd: () => number, base: number, octaves: number): Float32Array {
  const S = TEX_SIZE;
  const out = new Float32Array(S * S);
  const seeds: { g: Float32Array; scale: number; amp: number }[] = [];
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base * Math.pow(2, o);
    const gs = cells + 1;
    const g = new Float32Array(gs * gs);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    seeds.push({ g, scale: cells, amp });
    total += amp;
    amp *= 0.5;
  }
  for (let y = 0; y < S; y++) {
    const fy = (y / S);
    for (let x = 0; x < S; x++) {
      const fx = x / S;
      let v = 0;
      for (const s of seeds) {
        const gx = fx * s.scale;
        const gy = fy * s.scale;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const tx = gx - x0;
        const ty = gy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const gs = s.scale + 1;
        const a = s.g[y0 * gs + x0];
        const b = s.g[y0 * gs + x0 + 1];
        const c2 = s.g[(y0 + 1) * gs + x0];
        const d = s.g[(y0 + 1) * gs + x0 + 1];
        v += (a + (b - a) * sx + (c2 - a) * sy + (a - b - c2 + d) * sx * sy) * s.amp;
      }
      out[y * S + x] = v / total;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// ASFALTO / PISTA
// ---------------------------------------------------------------------------
export function getAsphaltPBR(): PBRSet {
  return buildPBR('asphalt', 1337, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    // grana dell'asfalto
    const f1 = fbmField(rnd, 48, 4);
    const f2 = fbmField(rnd, 6, 2);
    const img = ctx.createImageData(S, S);
    const px = img.data;
    for (let i = 0; i < S * S; i++) {
      const x = i % S;
      const y = (i / S) | 0;
      const grain = f1[i] * 0.65 + f2[i] * 0.35;
      let base = 0.20 + grain * 0.20;
      // pietrisco chiaro sparso
      const stone = rnd() > 0.985 ? 0.16 : 0;
      base += stone;
      // traccia di gomma lungo la pista (v)
      const u = x / S;
      const track = Math.exp(-Math.pow((u - 0.3) / 0.07, 2)) + Math.exp(-Math.pow((u - 0.7) / 0.07, 2));
      base -= track * 0.045;
      // macchie di usura
      base += (f2[i] - 0.5) * 0.05;
      const v = Math.max(0, Math.min(1, base));
      px[i * 4] = Math.round(v * 250);
      px[i * 4 + 1] = Math.round(v * 250);
      px[i * 4 + 2] = Math.round(v * 262);
      px[i * 4 + 3] = 255;
      height[i] = grain * 0.55 + (stone > 0 ? 0.4 : 0) + track * 0.06;
      // zone con gomma = più lisce e lucide (riflessi controluce)
      rough[i] = 0.86 - track * 0.34 - grain * 0.12;
    }
    ctx.putImageData(img, 0, 0);

    // segni di gomme sgombrate (strisce scure sinuose)
    for (let k = 0; k < 14; k++) {
      const x0 = rnd() * S;
      ctx.strokeStyle = `rgba(8, 8, 12, ${0.16 + rnd() * 0.22})`;
      ctx.lineWidth = 5 + rnd() * 12;
      ctx.beginPath();
      for (let y = -20; y <= S + 20; y += 24) {
        const x = x0 + Math.sin(y * 0.02 + k) * 22 + (rnd() - 0.5) * 10;
        if (y === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // linea di mezzeria tratteggiata e usurata (u = 0.5)
    const cx = S * 0.5;
    const dashH = S * 0.085;
    const dashGap = S * 0.075;
    for (let y = 0; y < S; y += dashH + dashGap) {
      ctx.fillStyle = 'rgba(244, 240, 224, 0.82)';
      ctx.fillRect(cx - 15, y + 6, 30, dashH - 12);
      if (rnd() > 0.5) ctx.fillRect(cx - 15, y + 6, 30, dashH - 12);
      // usura: scrostature
      ctx.fillStyle = 'rgba(45, 46, 52, 0.55)';
      for (let k = 0; k < 9; k++) {
        ctx.fillRect(cx - 15 + rnd() * 30, y + 6 + rnd() * (dashH - 14), 5 + rnd() * 12, 3 + rnd() * 7);
      }
    }
    // linee di bordo sbiadite
    for (const ex of [S * 0.045, S * 0.955]) {
      ctx.fillStyle = 'rgba(238, 236, 220, 0.55)';
      ctx.fillRect(ex - 9, 0, 18, S);
      ctx.fillStyle = 'rgba(60, 62, 68, 0.6)';
      for (let k = 0; k < 40; k++) {
        ctx.fillRect(ex - 9, rnd() * S, 18, 4 + rnd() * 18);
      }
    }
  }, 1.4);
}

// ---------------------------------------------------------------------------
// ERBA
// ---------------------------------------------------------------------------
export function getGrassPBR(): PBRSet {
  return buildPBR('grass', 4242, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    const f = fbmField(rnd, 12, 4);
    const img = ctx.createImageData(S, S);
    const px = img.data;
    for (let i = 0; i < S * S; i++) {
      const g = f[i];
      const r = 60 + g * 55 + (rnd() - 0.5) * 14;
      const gg = 120 + g * 78 + (rnd() - 0.5) * 20;
      const b = 34 + g * 30 + (rnd() - 0.5) * 10;
      px[i * 4] = Math.max(0, Math.min(255, r));
      px[i * 4 + 1] = Math.max(0, Math.min(255, gg));
      px[i * 4 + 2] = Math.max(0, Math.min(255, b));
      px[i * 4 + 3] = 255;
      height[i] = g * 0.5;
      rough[i] = 0.88 - g * 0.1;
    }
    ctx.putImageData(img, 0, 0);
    // fili d'erba
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const len = 8 + rnd() * 18;
      const ang = -Math.PI / 2 + (rnd() - 0.5) * 0.9;
      const shade = rnd();
      ctx.strokeStyle = shade > 0.55
        ? `rgba(${110 + rnd() * 50 | 0}, ${180 + rnd() * 50 | 0}, ${60 + rnd() * 30 | 0}, 0.55)`
        : `rgba(${40 + rnd() * 30 | 0}, ${95 + rnd() * 35 | 0}, ${25 + rnd() * 25 | 0}, 0.5)`;
      ctx.lineWidth = 1.2 + rnd() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 5, y + Math.sin(ang) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    // piccoli fiori chiari
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,245,200,0.75)' : 'rgba(255,210,235,0.7)';
      ctx.beginPath();
      ctx.arc(rnd() * S, rnd() * S, 2 + rnd() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2.2);
}

// ---------------------------------------------------------------------------
// SABBIA
// ---------------------------------------------------------------------------
export function getSandPBR(): PBRSet {
  return buildPBR('sand', 777, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    const f = fbmField(rnd, 10, 3);
    const img = ctx.createImageData(S, S);
    const px = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        // increspature della sabbia (onde sinusoidali con dominio distorto)
        const ripple = Math.sin((x / S) * Math.PI * 2 * 14 + f[i] * 7 + Math.sin(y * 0.012) * 2.2) * 0.5 + 0.5;
        const g = f[i] * 0.6 + ripple * 0.4;
        px[i * 4] = Math.max(0, Math.min(255, 214 + g * 36 + (rnd() - 0.5) * 16));
        px[i * 4 + 1] = Math.max(0, Math.min(255, 184 + g * 40 + (rnd() - 0.5) * 14));
        px[i * 4 + 2] = Math.max(0, Math.min(255, 122 + g * 44 + (rnd() - 0.5) * 12));
        px[i * 4 + 3] = 255;
        height[i] = g;
        rough[i] = 0.93 - ripple * 0.08;
      }
    }
    ctx.putImageData(img, 0, 0);
    // granelli brillanti
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,246,220,0.55)' : 'rgba(160,120,70,0.45)';
      ctx.fillRect(rnd() * S, rnd() * S, 1.6, 1.6);
    }
    // piccole conchiglie
    for (let i = 0; i < 26; i++) {
      const x = rnd() * S, y = rnd() * S;
      ctx.fillStyle = 'rgba(255,238,225,0.85)';
      ctx.beginPath();
      ctx.ellipse(x, y, 4 + rnd() * 4, 3 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2.6);
}

// ---------------------------------------------------------------------------
// ROCCIA / CASTELLO
// ---------------------------------------------------------------------------
export function getRockPBR(): PBRSet {
  return buildPBR('rock', 909, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    const f = fbmField(rnd, 8, 5);
    const f2 = fbmField(rnd, 28, 3);
    const img = ctx.createImageData(S, S);
    const px = img.data;
    for (let i = 0; i < S * S; i++) {
      const g = f[i] * 0.7 + f2[i] * 0.3;
      // venature della roccia
      const vein = Math.abs(Math.sin(g * 16 + f2[i] * 6)) < 0.07 ? 1 : 0;
      const base = 52 + g * 70 + vein * 44;
      px[i * 4] = Math.max(0, Math.min(255, base + 8));
      px[i * 4 + 1] = Math.max(0, Math.min(255, base + 2));
      px[i * 4 + 2] = Math.max(0, Math.min(255, base + 14));
      px[i * 4 + 3] = 255;
      height[i] = g * 0.85 + vein * 0.15;
      rough[i] = 0.82 - g * 0.15 - vein * 0.12;
    }
    ctx.putImageData(img, 0, 0);
    // crepe
    ctx.strokeStyle = 'rgba(12, 10, 16, 0.75)';
    for (let k = 0; k < 14; k++) {
      let x = rnd() * S, y = rnd() * S;
      ctx.lineWidth = 1 + rnd() * 2.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 16; j++) {
        x += (rnd() - 0.5) * 60;
        y += 12 + rnd() * 26;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, 3.0);
}

// ---------------------------------------------------------------------------
// CORDOLI (rosso/bianco o giallo/nero)
// ---------------------------------------------------------------------------
export function getCurbPBR(variant: 'red' | 'yellow' = 'red'): PBRSet {
  const key = `curb-${variant}`;
  return buildPBR(key, variant === 'red' ? 31 : 67, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    const f = fbmField(rnd, 20, 3);
    const img = ctx.createImageData(S, S);
    const px = img.data;
    for (let y = 0; y < S; y++) {
      const band = Math.floor((y / S) * 8) % 2;
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const g = f[i];
        const wear = rnd() > 0.988 ? 0.55 : 0;
        let r: number, gg: number, b: number;
        if (band === 0) {
          if (variant === 'red') { r = 205; gg = 34; b = 30; } else { r = 245; gg = 200; b = 30; }
        } else {
          if (variant === 'red') { r = 240; gg = 238; b = 230; } else { r = 28; gg = 28; b = 34; }
        }
        const shade = 0.78 + g * 0.34 - wear;
        px[i * 4] = Math.max(0, Math.min(255, r * shade));
        px[i * 4 + 1] = Math.max(0, Math.min(255, gg * shade));
        px[i * 4 + 2] = Math.max(0, Math.min(255, b * shade));
        px[i * 4 + 3] = 255;
        height[i] = g * 0.6 + (wear > 0 ? -0.2 : 0);
        rough[i] = 0.72 - wear * 0.2 + g * 0.15;
      }
    }
    ctx.putImageData(img, 0, 0);
    // giunzioni tra i blocchi
    ctx.fillStyle = 'rgba(30, 26, 30, 0.45)';
    for (let y = 0; y < S; y += S / 8) ctx.fillRect(0, y - 2, S, 4);
    for (let x = 0; x < S; x += 128) {
      for (let y = 0; y < S; y += S / 8) ctx.fillRect(x - 2, y, 4, S / 8);
    }
  }, 2.4);
}

// ---------------------------------------------------------------------------
// EDIFICI / VETRATE (facciata con finestre)
// ---------------------------------------------------------------------------
export function getBuildingPBR(tint: 'blue' | 'red' | 'white' | 'tower' = 'blue'): PBRSet {
  const key = `building-${tint}`;
  return buildPBR(key, 555 + tint.length, (ctx, rnd, height, rough) => {
    const S = TEX_SIZE;
    const f = fbmField(rnd, 24, 3);
    const base = tint === 'red' ? [196, 44, 40] : tint === 'white' ? [212, 218, 228] : tint === 'tower' ? [70, 82, 108] : [40, 86, 168];
    const img = ctx.createImageData(S, S);
    const px = img.data;
    const cols = tint === 'tower' ? 6 : 5;
    const rows = tint === 'tower' ? 9 : 4;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const g = f[i];
        // pannelli/mattoni
        const brick = ((x >> 5) + (y >> 5)) % 2 === 0 ? 0.94 : 1.0;
        let r = base[0] * brick * (0.86 + g * 0.28);
        let gg = base[1] * brick * (0.86 + g * 0.28);
        let b = base[2] * brick * (0.86 + g * 0.28);
        let h = g * 0.4;
        let ro = 0.78;
        // finestre
        const u = (x / S) * cols;
        const v = (y / S) * rows;
        const cu = u - Math.floor(u);
        const cv = v - Math.floor(v);
        const inFrame = cu > 0.16 && cu < 0.84 && cv > 0.2 && cv < 0.78;
        if (inFrame) {
          const lit = rnd() > 0.72 ? 1 : 0;
          if (lit) { r = 255; gg = 230; b = 160; } else { r = 26 + g * 20; gg = 74 + g * 40; b = 128 + g * 60; }
          h = 0.08;
          ro = 0.08; // vetro lucido e riflettente
        } else if (cu > 0.11 && cu < 0.89 && cv > 0.15 && cv < 0.83) {
          r = 236; gg = 238; b = 244; h = 0.55; ro = 0.55; // cornice
        }
        px[i * 4] = Math.max(0, Math.min(255, r));
        px[i * 4 + 1] = Math.max(0, Math.min(255, gg));
        px[i * 4 + 2] = Math.max(0, Math.min(255, b));
        px[i * 4 + 3] = 255;
        height[i] = h;
        rough[i] = ro;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, 2.2);
}

// ---------------------------------------------------------------------------
// ALCUNE TEXTURE SPECIALI (manifesti, cartelli, schermi, cielo)
// ---------------------------------------------------------------------------
export function makeScreenTexture(lines: string[], bg = '#081a3c', accent = '#ffe066'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas();
  const grd = ctx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
  grd.addColorStop(0, bg);
  grd.addColorStop(0.5, '#102f6e');
  grd.addColorStop(1, bg);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  // linee LED
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < TEX_SIZE; y += 8) ctx.fillRect(0, y, TEX_SIZE, 3);
  // bordo luminoso
  ctx.strokeStyle = accent;
  ctx.lineWidth = 26;
  ctx.strokeRect(24, 24, TEX_SIZE - 48, TEX_SIZE - 48);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startY = TEX_SIZE / 2 - ((lines.length - 1) * 130) / 2;
  lines.forEach((line, i) => {
    const size = i === 0 ? 190 : 120;
    ctx.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#04102a';
    ctx.strokeText(line, TEX_SIZE / 2, startY + i * 150);
    const g2 = ctx.createLinearGradient(0, startY + i * 150 - size * 0.5, 0, startY + i * 150 + size * 0.5);
    g2.addColorStop(0, '#ffffff');
    g2.addColorStop(0.55, accent);
    g2.addColorStop(1, '#ff7a1a');
    ctx.fillStyle = g2;
    ctx.fillText(line, TEX_SIZE / 2, startY + i * 150);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeChevronTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas();
  ctx.fillStyle = '#06142e';
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 20;
  ctx.strokeRect(14, 14, TEX_SIZE - 28, TEX_SIZE - 28);
  const n = 3;
  for (let i = 0; i < n; i++) {
    const x0 = 170 + i * 240;
    const grad = ctx.createLinearGradient(x0, 0, x0 + 240, 0);
    grad.addColorStop(0, '#fff7b0');
    grad.addColorStop(0.5, '#ffd93b');
    grad.addColorStop(1, '#ff9a1a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, 220);
    ctx.lineTo(x0 + 170, 220);
    ctx.lineTo(x0 + 380, 512);
    ctx.lineTo(x0 + 170, 804);
    ctx.lineTo(x0, 804);
    ctx.lineTo(x0 + 210, 512);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3a1a00';
    ctx.lineWidth = 10;
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeCheckerFlagTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas();
  const sq = 128;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f8f8f8' : '#101014';
      ctx.fillRect(x * sq, y * sq, sq, sq);
    }
  }
  // piega del tessuto
  const g = ctx.createLinearGradient(0, 0, TEX_SIZE, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.0)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Gradiente di cielo per la sky dome (vertex color via texture verticale). */
export function makeSkyTexture(top: string, mid: string, horizon: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, top);
  g.addColorStop(0.45, mid);
  g.addColorStop(0.78, horizon);
  g.addColorStop(1, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Gradiente aria/erba per l'environment map PMREM. */
export function makeEnvGradientTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  for (const [p, col] of stops) g.addColorStop(p, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------
// FUNZIONI LEGACY (compatibilità con Items.ts e altre parti del gioco)
// ---------------------------------------------------------------------------
export function checkerTexture(squares = 8): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d')!;
  const s = 256 / squares;
  for (let x = 0; x < squares; x++) {
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(x * s, y * 32, s, 32);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function boostPadTexture(colorA = '#18d8ff', colorB = '#ffffff'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0a2b4a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = colorA;
  for (let i = 0; i < 3; i++) {
    const y = 10 + i * 40;
    ctx.beginPath();
    ctx.moveTo(14, y + 28);
    ctx.lineTo(64, y);
    ctx.lineTo(114, y + 28);
    ctx.lineTo(114, y + 40);
    ctx.lineTo(64, y + 12);
    ctx.lineTo(14, y + 40);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = colorB;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 120, 120);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glidePadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#0d5cff');
  grd.addColorStop(0.5, '#4fd8ff');
  grd.addColorStop(1, '#0d5cff');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.moveTo(64, 18);
  ctx.lineTo(104, 74);
  ctx.lineTo(80, 74);
  ctx.lineTo(80, 108);
  ctx.lineTo(48, 108);
  ctx.lineTo(48, 74);
  ctx.lineTo(24, 74);
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function itemBoxTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createLinearGradient(0, 0, 128, 128);
  grd.addColorStop(0, '#ff4fd8');
  grd.addColorStop(0.35, '#ffd93b');
  grd.addColorStop(0.7, '#3be8ff');
  grd.addColorStop(1, '#7a5bff');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 86px Arial Black, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function inkSplatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(8,8,18,0.94)';
  const blob = (cx: number, cy: number, r: number): void => {
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.15) {
      const rr = r * (0.78 + Math.random() * 0.35);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };
  blob(128, 128, 82);
  blob(52, 62, 34);
  blob(206, 74, 30);
  blob(70, 208, 28);
  blob(198, 196, 36);
  for (let i = 0; i < 14; i++) {
    const x = 20 + Math.random() * 216, y = 20 + Math.random() * 216;
    ctx.beginPath();
    ctx.arc(x, y, 4 + Math.random() * 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function checkerStripeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#d7262b';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  return c;
}
