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
 * Procedural PBR textures for the black stray cat.
 *
 * - Fur albedo / bump / roughness (512², seamless). Strands run along +V so
 *   the cat geometry, whose V coordinate follows each body part's length,
 *   gets fur that flows from nose to tail and down the legs. Mostly blue-black
 *   with a few rust-brown undercoat strands and cool silver guard hairs, the
 *   way a black coat actually reads under mixed light. Tiles once per
 *   `CAT_FUR_TILE_METRES` of (pre-scale) surface; the geometry supplies
 *   metre-scaled UVs, so `repeat` stays at 1.
 * - Iris only (no pupil, no catchlight): the eye shader draws a pupil that
 *   dilates with darkness and alarm, plus a corneal highlight. The iris is
 *   drawn as a 1:2 ellipse because the eye sphere's U spans 360° and V only
 *   180°, so it lands circular on the eyeball.
 */
export function createCatTextures(): CatTextureSet {
  const rand = mulberry32(4217);
  const S = 512;

  const [albedoC, aCtx] = makeCanvas(S, S);
  const [bumpC, bCtx] = makeCanvas(S, S);
  const [roughC, rCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#121419';
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#6a6a6a';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b0b0b0';
  rCtx.fillRect(0, 0, S, S);

  // Soft low-frequency mottling so large areas don't look like flat plastic
  for (let i = 0; i < 90; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 30 + rand() * 70;
    const light = rand() > 0.5;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const g = aCtx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, light ? 'rgba(40, 40, 48, 0.10)' : 'rgba(4, 4, 7, 0.14)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        aCtx.fillStyle = g;
        aCtx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }

  // Draws a strand on every canvas, wrapped at the edges so the tile is seamless
  const strand = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dx: number,
    len: number
  ) => {
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -20 || sx > S + 20 || sy < -40 || sy > S + 40) continue;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + dx * 0.2, sy + len * 0.5, sx + dx, sy + len);
        ctx.stroke();
      }
    }
  };

  for (let i = 0; i < 16000; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const len = 6 + rand() * 13;
    const dx = (rand() - 0.5) * 3.2;
    const shade = rand();
    const kind = rand();

    // Albedo: blue-black body hair; ~8% rust undercoat; ~3% silver guard hairs
    if (kind < 0.08) {
      aCtx.strokeStyle = `rgba(${30 + shade * 14}, ${22 + shade * 9}, ${18 + shade * 6}, 0.5)`;
    } else if (kind > 0.97) {
      aCtx.strokeStyle = `rgba(${62 + shade * 30}, ${66 + shade * 30}, ${80 + shade * 30}, 0.35)`;
    } else {
      const lum = Math.floor(10 + shade * 22);
      aCtx.strokeStyle = `rgba(${lum}, ${lum + 2}, ${lum + 7}, 0.6)`;
    }
    aCtx.lineWidth = 0.6 + rand() * 0.9;
    strand(aCtx, x, y, dx, len);

    // Bump: raised hair shafts, darker roots between them
    const bVal = Math.floor(80 + shade * 160);
    bCtx.strokeStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.6)`;
    bCtx.lineWidth = 0.8 + rand() * 0.8;
    strand(bCtx, x, y, dx, len);

    // Roughness: guard hairs are glossier than the woolly undercoat
    const rVal = kind > 0.97 ? 90 : Math.floor(140 + (1 - shade) * 80);
    rCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.5)`;
    rCtx.lineWidth = 1.0;
    strand(rCtx, x, y, dx, len);
  }

  // Golden-amber iris with a green-yellow collarette near the pupil
  const [irisC, iCtx] = makeCanvas(128, 128);
  iCtx.fillStyle = '#120a04';
  iCtx.fillRect(0, 0, 128, 128);
  iCtx.save();
  iCtx.translate(64, 64);
  iCtx.scale(0.5, 1);
  const R = 40;
  const grad = iCtx.createRadialGradient(0, 0, 2, 0, 0, R);
  grad.addColorStop(0.0, '#dfe88a');
  grad.addColorStop(0.2, '#e9d24a');
  grad.addColorStop(0.45, '#f0b02c');
  grad.addColorStop(0.75, '#d9851a');
  grad.addColorStop(0.9, '#8a4a0e');
  grad.addColorStop(0.97, '#2a1505');
  grad.addColorStop(1.0, '#120a04');
  iCtx.fillStyle = grad;
  iCtx.beginPath();
  iCtx.arc(0, 0, R, 0, Math.PI * 2);
  iCtx.fill();
  // Radial iris fibres (crypts and furrows)
  for (let i = 0; i < 90; i++) {
    const ang = (i / 90) * Math.PI * 2 + rand() * 0.04;
    const r0 = 4 + rand() * 6;
    const r1 = R * (0.75 + rand() * 0.2);
    iCtx.strokeStyle =
      rand() > 0.5 ? 'rgba(255, 236, 150, 0.22)' : 'rgba(80, 36, 4, 0.28)';
    iCtx.lineWidth = 0.8 + rand() * 1.2;
    iCtx.beginPath();
    iCtx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    iCtx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
    iCtx.stroke();
  }
  iCtx.restore();

  const furAlbedo = finalizeCharTex(albedoC, true, 1, 1);
  const furBump = finalizeCharTex(bumpC, false, 1, 1);
  const furRoughness = finalizeCharTex(roughC, false, 1, 1);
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
