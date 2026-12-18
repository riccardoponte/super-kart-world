import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, colors: string[], count: number, size = 2): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = 1 + Math.random() * size;
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

export function asphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#3d3f47';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, ['#4a4c55', '#34363d', '#55575f', '#2e3036'], 2200, 2.5);
  // subtle dashed center line
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(124, 20, 8, 90);
  ctx.fillRect(124, 146, 8, 90);
  return finish(c, 1, 1);
}

export function sandTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e2c27a';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, ['#d9b565', '#edd193', '#c9a559', '#f4dfae'], 2600, 2.5);
  ctx.strokeStyle = 'rgba(180,140,70,0.35)';
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    const y = i * 22 + 6;
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.08 + i) * 3);
    ctx.stroke();
  }
  return finish(c, 1, 1);
}

export function stoneTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#34303a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#1c1a20';
  ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const off = (y / 32) % 2 === 0 ? 0 : 32;
    for (let x = off; x < 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 32);
      ctx.stroke();
    }
  }
  noise(ctx, 256, 256, ['#453e4c', '#2a262f', '#544a58'], 1000, 3);
  return finish(c, 1, 1);
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4fa83a';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, ['#59b541', '#469a32', '#63c04c', '#3d8a2b'], 3000, 3);
  return finish(c, 1, 1);
}

export function checkerTexture(squares = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  const s = 256 / squares;
  for (let x = 0; x < squares; x++) {
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#111111';
      ctx.fillRect(x * s, y * 32, s, 32);
    }
  }
  return finish(c, 1, 1);
}

export function boostPadTexture(colorA = '#18d8ff', colorB = '#ffffff'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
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
  return finish(c, 1, 1);
}

export function glidePadTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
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
  return finish(c, 1, 1);
}

export function itemBoxTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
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
  return finish(c, 1, 1);
}

export function inkSplatTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(8,8,18,0.94)';
  function blob(cx: number, cy: number, r: number): void {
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
  }
  blob(128, 128, 82);
  blob(52, 62, 34);
  blob(206, 74, 30);
  blob(70, 208, 28);
  blob(198, 196, 36);
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(20 + Math.random() * 216, 20 + Math.random() * 216, 4 + Math.random() * 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function checkerStripeCanvas(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(128, 32);
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#ffffff' : '#d7262b';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  return c;
}
