import * as THREE from "three";
import { assetUrl, isCompactView } from "./device";

export interface SurfaceMaps {
  map: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

export interface GameTextures {
  plaster: SurfaceMaps;
  floor: SurfaceMaps;
  pore: THREE.Texture;
  fabric: THREE.Texture;
  hair: THREE.Texture;
  seam: THREE.Texture;
  patch: THREE.Texture;
  girlFace: THREE.Texture;
  guyFace: THREE.Texture;
  windowView: THREE.Texture;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function valueNoise(seed: number) {
  const rand = mulberry32(seed);
  const grid = 64;
  const g = new Float32Array(grid * grid);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  const at = (x: number, y: number) => {
    const xi = ((x % grid) + grid) % grid;
    const yi = ((y % grid) + grid) % grid;
    return g[yi * grid + xi];
  };
  return (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

function fbm(noise: (x: number, y: number) => number, x: number, y: number) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < 5; i++) {
    s += a * noise(x * f, y * f);
    a *= 0.5;
    f *= 2;
  }
  return s;
}

function canvasTex(canvas: HTMLCanvasElement, color: boolean) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormal(height: Float32Array, size: number, strength: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x - 1 + size) % size)];
      const r = height[y * size + ((x + 1) % size)];
      const d = height[((y - 1 + size) % size) * size + x];
      const u = height[((y + 1) % size) * size + x];
      const dx = (l - r) * strength;
      const dy = (d - u) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (dx / len * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy / len * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function fillAlbedo(
  size: number,
  base: [number, number, number],
  noise: (x: number, y: number) => number,
  amount: number,
  freq: number,
) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(noise, (x / size) * freq, (y / size) * freq);
      height[y * size + x] = n;
      const v = (n - 0.45) * amount;
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, base[0] + v));
      img.data[i + 1] = Math.max(0, Math.min(255, base[1] + v));
      img.data[i + 2] = Math.max(0, Math.min(255, base[2] + v));
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, height };
}

function roughFrom(height: Float32Array, size: number, mid: number, amp: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < height.length; i++) {
    const v = Math.max(0, Math.min(255, (mid + (height[i] - 0.5) * amp) * 255));
    const o = i * 4;
    img.data[o] = v;
    img.data[o + 1] = v;
    img.data[o + 2] = v;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeSurface(
  size: number,
  base: [number, number, number],
  seed: number,
  colorAmt: number,
  normalStrength: number,
  freq: number,
  roughMid: number,
  roughAmp: number,
): SurfaceMaps {
  const noise = valueNoise(seed);
  const { canvas, height } = fillAlbedo(size, base, noise, colorAmt, freq);
  const normal = heightToNormal(height, size, normalStrength);
  const rough = roughFrom(height, size, roughMid, roughAmp);
  return {
    map: canvasTex(canvas, true),
    normal: canvasTex(normal, false),
    rough: canvasTex(rough, false),
  };
}

function makeHairAlpha() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  ctx.clearRect(0, 0, 128, 256);
  const noise = valueNoise(9);
  const img = ctx.createImageData(128, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const edge = Math.sin(u * Math.PI);
      const strand = 0.78 + 0.22 * Math.sin(u * 18 + y * 0.08);
      const n = fbm(noise, x * 0.08, y * 0.02);
      let a = edge * strand * (0.75 + n * 0.4);
      a *= 1 - Math.pow(y / 255, 1.6) * 0.35;
      const i = (y * 128 + x) * 4;
      const v = Math.max(0, Math.min(255, a * 255));
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = canvasTex(canvas, false);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeSeam() {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(1, "#9a9590");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 64);
  const tex = canvasTex(canvas, false);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makePatch(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      const v = y / (size - 1);
      const dx = Math.min(u, 1 - u);
      const dy = Math.min(v, 1 - v);
      let a = Math.min(1, dx * 7) * Math.min(1, dy * 7);
      a = a * a * (3 - 2 * a);
      const mullionV = Math.exp(-Math.pow((u - 0.5) * 18, 2));
      const mullionH = Math.exp(-Math.pow((v - 0.46) * 16, 2));
      const pane = 1 - Math.max(mullionV, mullionH) * 0.72;
      const i = (y * size + x) * 4;
      const c = 255 * pane;
      img.data[i] = c;
      img.data[i + 1] = c;
      img.data[i + 2] = c;
      img.data[i + 3] = Math.max(0, Math.min(255, a * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = canvasTex(canvas, true);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function solidTexture(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 4;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 4, 4);
  return canvasTex(canvas, true);
}

function loadColor(url: string, fallback: string) {
  return new Promise<THREE.Texture>((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        resolve(tex);
      },
      undefined,
      () => {
        console.warn(`texture skipped ${url}`);
        resolve(solidTexture(fallback));
      },
    );
  });
}

export async function loadTextures(): Promise<GameTextures> {
  const compact = isCompactView();
  const surface = compact ? 256 : 384;
  const detail = compact ? 128 : 256;
  const [girlFace, guyFace, windowView] = await Promise.all([
    loadColor(assetUrl("textures/girl-face.jpg"), "#c48d70"),
    loadColor(assetUrl("textures/guy-face.jpg"), "#b88868"),
    loadColor(assetUrl("textures/window-view.jpg"), "#d5dcc4"),
  ]);
  windowView.wrapS = THREE.ClampToEdgeWrapping;
  windowView.wrapT = THREE.ClampToEdgeWrapping;
  return {
    plaster: makeSurface(surface, [234, 230, 224], 3, 9, 2.2, 5.5, 0.92, 0.05),
    floor: makeSurface(surface, [226, 224, 220], 8, 6, 0.9, 4.2, 0.36, 0.06),
    pore: (() => {
      const noise = valueNoise(21);
      const size = detail;
      const height = new Float32Array(size * size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) height[y * size + x] = fbm(noise, x / 18, y / 18);
      }
      const tex = canvasTex(heightToNormal(height, size, 3.2), false);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    })(),
    fabric: (() => {
      const noise = valueNoise(33);
      const size = detail;
      const height = new Float32Array(size * size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const weave = Math.sin(x * 0.9) * Math.sin(y * 0.9) * 0.15;
          height[y * size + x] = fbm(noise, x / 28, y / 40) * 0.7 + weave + 0.4;
        }
      }
      const tex = canvasTex(heightToNormal(height, size, 4.5), false);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    })(),
    hair: makeHairAlpha(),
    seam: makeSeam(),
    patch: makePatch(compact ? 256 : 512),
    girlFace,
    guyFace,
    windowView,
  };
}
