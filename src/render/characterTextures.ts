import * as THREE from 'three';

export interface CatTextureSet {
  furAlbedo: THREE.CanvasTexture;
  furBump: THREE.CanvasTexture;
  furRoughness: THREE.CanvasTexture;
  irisMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface ShopkeeperTextureSet {
  sweaterMap: THREE.CanvasTexture;
  sweaterBump: THREE.CanvasTexture;
  apronMap: THREE.CanvasTexture;
  pantsMap: THREE.CanvasTexture;
  beanieMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeCharTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Deterministic PRNG so procedural fur & fabric look identical on every boot. */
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

/**
 * Procedural PBR textures for the black stray cat:
 * - Directional fur-strand albedo, bump, and roughness maps (deep blue-black with subtle silver-slate sheen)
 * - Radial golden-amber feline iris with dark limbal ring and crisp vertical slit pupil
 */
export function createCatTextures(): CatTextureSet {
  const rand = mulberry32(4217);

  // 1. Fur Albedo, Bump & Roughness (256x256 seamless directional strands)
  const [albedoC, aCtx] = makeCanvas(256, 256);
  const [bumpC, bCtx] = makeCanvas(256, 256);
  const [roughC, rCtx] = makeCanvas(256, 256);

  aCtx.fillStyle = '#151821';
  aCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const len = 7 + rand() * 14;
    const tilt = (rand() - 0.5) * 2.4;
    const shade = rand();

    // Albedo strand: deep midnight charcoal with occasional cool moonlight guard hairs
    const lum = Math.floor(16 + shade * 24);
    const blue = Math.min(255, lum + 10);
    aCtx.strokeStyle = `rgba(${lum}, ${lum + 3}, ${blue}, 0.55)`;
    aCtx.lineWidth = 0.8 + rand() * 1.1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + tilt, y + len);
    aCtx.stroke();

    // Bump strand: raised hair shafts
    const bVal = Math.floor(95 + shade * 145);
    bCtx.strokeStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.65)`;
    bCtx.lineWidth = 1.0 + rand() * 0.9;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + tilt, y + len);
    bCtx.stroke();

    // Roughness strand: slight specular variation along hair flow
    const rVal = Math.floor(120 + (1 - shade) * 90);
    rCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.5)`;
    rCtx.lineWidth = 1.1;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + tilt, y + len);
    rCtx.stroke();
  }

  // 2. Feline Golden-Amber Iris (128x128)
  const [irisC, iCtx] = makeCanvas(128, 128);
  const cx = 64;
  const cy = 64;
  const grad = iCtx.createRadialGradient(cx, cy, 8, cx, cy, 60);
  grad.addColorStop(0.0, '#fff29c');
  grad.addColorStop(0.28, '#f7be38');
  grad.addColorStop(0.68, '#d98418');
  grad.addColorStop(0.88, '#5a3108');
  grad.addColorStop(1.0, '#140c06');
  iCtx.fillStyle = grad;
  iCtx.fillRect(0, 0, 128, 128);

  // Radial iris fibers
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2;
    iCtx.strokeStyle = i % 2 === 0 ? 'rgba(255, 240, 160, 0.28)' : 'rgba(90, 42, 6, 0.25)';
    iCtx.lineWidth = 1.4;
    iCtx.beginPath();
    iCtx.moveTo(cx + Math.cos(ang) * 14, cy + Math.sin(ang) * 14);
    iCtx.lineTo(cx + Math.cos(ang) * 54, cy + Math.sin(ang) * 54);
    iCtx.stroke();
  }

  // Crisp vertical feline slit pupil
  iCtx.fillStyle = '#050507';
  iCtx.beginPath();
  iCtx.ellipse(cx, cy, 9.5, 42, 0, 0, Math.PI * 2);
  iCtx.fill();

  // Bright window/moonlight catchlight
  iCtx.fillStyle = 'rgba(255, 252, 240, 0.92)';
  iCtx.beginPath();
  iCtx.ellipse(cx - 16, cy - 16, 7.5, 5.5, -0.4, 0, Math.PI * 2);
  iCtx.fill();

  const furAlbedo = finalizeCharTex(albedoC, true, 3, 3);
  const furBump = finalizeCharTex(bumpC, false, 3, 3);
  const furRoughness = finalizeCharTex(roughC, false, 3, 3);
  const irisMap = finalizeCharTex(irisC, true, 1, 1);
  irisMap.wrapS = THREE.ClampToEdgeWrapping;
  irisMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    furAlbedo,
    furBump,
    furRoughness,
    irisMap,
    dispose: () => {
      furAlbedo.dispose();
      furBump.dispose();
      furRoughness.dispose();
      irisMap.dispose();
    },
  };
}

/**
 * Procedural PBR textures for the harbour corner-store shopkeeper:
 * ribbed fisherman sweater, weathered canvas apron, dark work-trouser twill, and ribbed wool beanie.
 */
export function createShopkeeperTextures(): ShopkeeperTextureSet {
  const rand = mulberry32(9031);

  // 1. Ribbed Fisherman Sweater (albedo + bump)
  const [swC, swCtx] = makeCanvas(128, 128);
  const [swBC, swBCtx] = makeCanvas(128, 128);
  swCtx.fillStyle = '#3d4552';
  swCtx.fillRect(0, 0, 128, 128);
  swBCtx.fillStyle = '#707070';
  swBCtx.fillRect(0, 0, 128, 128);

  for (let x = 0; x < 128; x += 8) {
    // Vertical rib columns
    swCtx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    swCtx.fillRect(x, 0, 4, 128);
    swCtx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    swCtx.fillRect(x + 4, 0, 4, 128);

    swBCtx.fillStyle = '#b8b8b8';
    swBCtx.fillRect(x, 0, 4, 128);
    swBCtx.fillStyle = '#484848';
    swBCtx.fillRect(x + 4, 0, 4, 128);

    // Knit stitches along each rib
    for (let y = 0; y < 128; y += 6) {
      swCtx.fillStyle = rand() > 0.5 ? 'rgba(220, 230, 245, 0.06)' : 'rgba(10, 14, 22, 0.1)';
      swCtx.fillRect(x + 1, y, 2, 3);
      swBCtx.fillStyle = '#e0e0e0';
      swBCtx.fillRect(x + 1, y, 2, 3);
    }
  }

  // 2. Weathered Canvas Apron
  const [apC, apCtx] = makeCanvas(128, 128);
  apCtx.fillStyle = '#d4cab5';
  apCtx.fillRect(0, 0, 128, 128);
  // Linen weave crosshatch
  for (let i = 0; i < 128; i += 3) {
    apCtx.fillStyle = 'rgba(110, 96, 76, 0.07)';
    apCtx.fillRect(i, 0, 1, 128);
    apCtx.fillRect(0, i, 128, 1);
  }
  // Subtle work/rain darkening near lower hem
  const hemGrad = apCtx.createLinearGradient(0, 80, 0, 128);
  hemGrad.addColorStop(0, 'rgba(72, 62, 48, 0)');
  hemGrad.addColorStop(1, 'rgba(64, 54, 42, 0.24)');
  apCtx.fillStyle = hemGrad;
  apCtx.fillRect(0, 80, 128, 48);

  // 3. Dark Work-Trouser Twill
  const [paC, paCtx] = makeCanvas(64, 64);
  paCtx.fillStyle = '#232934';
  paCtx.fillRect(0, 0, 64, 64);
  paCtx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  paCtx.lineWidth = 1;
  for (let i = -64; i < 128; i += 4) {
    paCtx.beginPath();
    paCtx.moveTo(i, 0);
    paCtx.lineTo(i + 64, 64);
    paCtx.stroke();
  }

  // 4. Ribbed Wool Watch-Cap Beanie
  const [beC, beCtx] = makeCanvas(64, 64);
  beCtx.fillStyle = '#1b222d';
  beCtx.fillRect(0, 0, 64, 64);
  for (let x = 0; x < 64; x += 4) {
    beCtx.fillStyle = 'rgba(180, 195, 220, 0.08)';
    beCtx.fillRect(x, 0, 2, 64);
    beCtx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    beCtx.fillRect(x + 2, 0, 2, 64);
  }

  const sweaterMap = finalizeCharTex(swC, true, 3, 2);
  const sweaterBump = finalizeCharTex(swBC, false, 3, 2);
  const apronMap = finalizeCharTex(apC, true, 1, 1);
  const pantsMap = finalizeCharTex(paC, true, 2, 3);
  const beanieMap = finalizeCharTex(beC, true, 4, 1);

  return {
    sweaterMap,
    sweaterBump,
    apronMap,
    pantsMap,
    beanieMap,
    dispose: () => {
      sweaterMap.dispose();
      sweaterBump.dispose();
      apronMap.dispose();
      pantsMap.dispose();
      beanieMap.dispose();
    },
  };
}
