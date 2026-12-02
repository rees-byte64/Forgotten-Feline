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

export type AtlasTileId =
  | 'skin'
  | 'knit'
  | 'plaid'
  | 'denim'
  | 'tweed'
  | 'fairIsle'
  | 'poplin'
  | 'canvas'
  | 'stripe'
  | 'leather'
  | 'oilskin'
  | 'hair'
  | 'clean'
  | 'reflective';

const ATLAS_GRID = 4;
const ATLAS_CELL = 128;
const ATLAS_SIZE = ATLAS_GRID * ATLAS_CELL; // 512x512

const TILE_COORDS: Record<AtlasTileId, [number, number]> = {
  skin: [0, 0],
  knit: [1, 0],
  plaid: [2, 0],
  denim: [3, 0],
  tweed: [0, 1],
  fairIsle: [1, 1],
  poplin: [2, 1],
  canvas: [3, 1],
  stripe: [0, 2],
  leather: [1, 2],
  oilskin: [2, 2],
  hair: [3, 2],
  clean: [0, 3],
  reflective: [1, 3],
};

/** Returns [u0, v0, u1, v1] UV rectangle with a 4px inset to prevent mipmap bleed. */
export function getAtlasTileRect(tile: AtlasTileId): [number, number, number, number] {
  const [col, row] = TILE_COORDS[tile];
  const pad = 5 / ATLAS_SIZE;
  const u0 = col / ATLAS_GRID + pad;
  const u1 = (col + 1) / ATLAS_GRID - pad;
  // Canvas Y=0 is top, WebGL UV V=1 is top
  const v1 = 1 - row / ATLAS_GRID - pad;
  const v0 = 1 - (row + 1) / ATLAS_GRID + pad;
  return [u0, v0, u1, v1];
}

export interface CitizenAtlasTextures {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Shared 512x512 procedural fabric, leather, knit, plaid, Fair Isle, denim,
 * skin & hair texture atlas so all ~20 town NPCs share just 2 GPU textures.
 * Tiles are neutral-bright (0.72..1.0) so per-vertex garment colors tint cleanly.
 */
export function createCitizenAtlasTextures(): CitizenAtlasTextures {
  const rand = mulberry32(7319);
  const [albedoC, aCtx] = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const [bumpC, bCtx] = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);

  aCtx.fillStyle = '#f2f2f2';
  aCtx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  const cellOrigin = (tile: AtlasTileId): [number, number] => {
    const [col, row] = TILE_COORDS[tile];
    return [col * ATLAS_CELL, row * ATLAS_CELL];
  };

  // 1. Skin: soft pore & blush micro-variation
  {
    const [ox, oy] = cellOrigin('skin');
    aCtx.fillStyle = '#faf5f2';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let i = 0; i < 420; i++) {
      const x = ox + rand() * ATLAS_CELL;
      const y = oy + rand() * ATLAS_CELL;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,245,240,0.22)' : 'rgba(215,180,165,0.12)';
      aCtx.fillRect(x, y, 3, 3);
      bCtx.fillStyle = rand() > 0.5 ? 'rgba(140,140,140,0.35)' : 'rgba(116,116,116,0.35)';
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  // 2. Ribbed Knit Sweater (vertical rib wales + stitches)
  {
    const [ox, oy] = cellOrigin('knit');
    aCtx.fillStyle = '#e8e8ea';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let x = 0; x < ATLAS_CELL; x += 8) {
      aCtx.fillStyle = 'rgba(255,255,255,0.28)';
      aCtx.fillRect(ox + x, oy, 4, ATLAS_CELL);
      aCtx.fillStyle = 'rgba(0,0,0,0.16)';
      aCtx.fillRect(ox + x + 4, oy, 4, ATLAS_CELL);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(ox + x, oy, 4, ATLAS_CELL);
      bCtx.fillStyle = '#484848';
      bCtx.fillRect(ox + x + 4, oy, 4, ATLAS_CELL);
      for (let y = 0; y < ATLAS_CELL; y += 6) {
        aCtx.fillStyle = 'rgba(0,0,0,0.08)';
        aCtx.fillRect(ox + x + 1, oy + y, 2, 3);
        bCtx.fillStyle = '#ececec';
        bCtx.fillRect(ox + x + 1, oy + y, 2, 3);
      }
    }
  }

  // 3. Plaid Flannel (crisp tartan check)
  {
    const [ox, oy] = cellOrigin('plaid');
    aCtx.fillStyle = '#efefef';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let i = 0; i < ATLAS_CELL; i += 24) {
      aCtx.fillStyle = 'rgba(25,20,18,0.32)';
      aCtx.fillRect(ox + i, oy, 9, ATLAS_CELL);
      aCtx.fillRect(ox, oy + i, ATLAS_CELL, 9);
      aCtx.fillStyle = 'rgba(255,255,255,0.22)';
      aCtx.fillRect(ox + i + 12, oy, 3, ATLAS_CELL);
      aCtx.fillRect(ox, oy + i + 12, ATLAS_CELL, 3);
    }
    for (let i = 0; i < ATLAS_CELL; i += 4) {
      bCtx.fillStyle = i % 8 === 0 ? '#989898' : '#6c6c6c';
      bCtx.fillRect(ox + i, oy, 2, ATLAS_CELL);
    }
  }

  // 4. Denim Twill
  {
    const [ox, oy] = cellOrigin('denim');
    aCtx.fillStyle = '#ebedf2';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    aCtx.save();
    aCtx.beginPath();
    aCtx.rect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    aCtx.clip();
    aCtx.strokeStyle = 'rgba(20,28,45,0.16)';
    aCtx.lineWidth = 1.5;
    bCtx.save();
    bCtx.beginPath();
    bCtx.rect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    bCtx.clip();
    bCtx.strokeStyle = '#a4a4a4';
    bCtx.lineWidth = 1.2;
    for (let i = -ATLAS_CELL; i < ATLAS_CELL * 2; i += 5) {
      aCtx.beginPath();
      aCtx.moveTo(ox + i, oy);
      aCtx.lineTo(ox + i + ATLAS_CELL, oy + ATLAS_CELL);
      aCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(ox + i, oy);
      bCtx.lineTo(ox + i + ATLAS_CELL, oy + ATLAS_CELL);
      bCtx.stroke();
    }
    aCtx.restore();
    bCtx.restore();
  }

  // 5. Tweed / Wool Herringbone
  {
    const [ox, oy] = cellOrigin('tweed');
    aCtx.fillStyle = '#ebebea';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let y = 0; y < ATLAS_CELL; y += 6) {
      for (let x = 0; x < ATLAS_CELL; x += 6) {
        const dark = ((x + y) / 6) % 2 === 0;
        aCtx.fillStyle = dark ? 'rgba(30,26,20,0.18)' : 'rgba(255,250,240,0.18)';
        aCtx.fillRect(ox + x, oy + y, 4, 4);
        bCtx.fillStyle = dark ? '#646464' : '#a8a8a8';
        bCtx.fillRect(ox + x, oy + y, 4, 4);
      }
    }
  }

  // 6. Fair Isle / Patterned Knit (for Citizen #08 sweater)
  {
    const [ox, oy] = cellOrigin('fairIsle');
    aCtx.fillStyle = '#e4e0e0';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let y = 0; y < ATLAS_CELL; y += 16) {
      const band = (y / 16) % 3 === 1;
      aCtx.fillStyle = band ? 'rgba(255,245,235,0.58)' : 'rgba(25,16,18,0.14)';
      aCtx.fillRect(ox, oy + y, ATLAS_CELL, 6);
      if (band) {
        for (let x = 4; x < ATLAS_CELL; x += 12) {
          aCtx.fillStyle = 'rgba(40,25,28,0.45)';
          aCtx.fillRect(ox + x, oy + y + 1, 4, 4);
        }
      }
    }
    for (let x = 0; x < ATLAS_CELL; x += 6) {
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(ox + x, oy, 3, ATLAS_CELL);
      bCtx.fillStyle = '#5c5c5c';
      bCtx.fillRect(ox + x + 3, oy, 3, ATLAS_CELL);
    }
  }

  // 7. Cotton / Poplin / Uniform weave
  {
    const [ox, oy] = cellOrigin('poplin');
    aCtx.fillStyle = '#f5f5f6';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let i = 0; i < ATLAS_CELL; i += 4) {
      aCtx.fillStyle = 'rgba(0,0,0,0.04)';
      aCtx.fillRect(ox + i, oy, 1, ATLAS_CELL);
      aCtx.fillRect(ox, oy + i, ATLAS_CELL, 1);
      bCtx.fillStyle = '#8b8b8b';
      bCtx.fillRect(ox + i, oy, 2, ATLAS_CELL);
    }
  }

  // 8. Heavy Canvas / Cargo Duck
  {
    const [ox, oy] = cellOrigin('canvas');
    aCtx.fillStyle = '#eceae4';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let i = 0; i < ATLAS_CELL; i += 3) {
      aCtx.fillStyle = 'rgba(45,38,28,0.08)';
      aCtx.fillRect(ox + i, oy, 1, ATLAS_CELL);
      aCtx.fillRect(ox, oy + i, ATLAS_CELL, 1);
    }
    const g = aCtx.createLinearGradient(0, oy + 76, 0, oy + ATLAS_CELL);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(30,24,18,0.18)');
    aCtx.fillStyle = g;
    aCtx.fillRect(ox, oy + 76, ATLAS_CELL, 52);
  }

  // 9. Horizontal Stripes (#07 tee, Diner apron)
  {
    const [ox, oy] = cellOrigin('stripe');
    aCtx.fillStyle = '#f8f8f8';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let y = 0; y < ATLAS_CELL; y += 14) {
      aCtx.fillStyle = 'rgba(20,25,38,0.48)';
      aCtx.fillRect(ox, oy + y, ATLAS_CELL, 6);
    }
  }

  // 10. Pebbled Leather (boots, belts, satchels)
  {
    const [ox, oy] = cellOrigin('leather');
    aCtx.fillStyle = '#e5e0dc';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let i = 0; i < 650; i++) {
      const x = ox + rand() * ATLAS_CELL;
      const y = oy + rand() * ATLAS_CELL;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.16)';
      aCtx.fillRect(x, y, 3, 2);
      bCtx.fillStyle = rand() > 0.5 ? '#a2a2a2' : '#585858';
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  // 11. Oilskin / Nylon Raincoat
  {
    const [ox, oy] = cellOrigin('oilskin');
    aCtx.fillStyle = '#f4f4f4';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let y = 0; y < ATLAS_CELL; y += 16) {
      aCtx.fillStyle = 'rgba(255,255,255,0.12)';
      aCtx.fillRect(ox, oy + y, ATLAS_CELL, 3);
    }
  }

  // 12. Hair / Beard Strands
  {
    const [ox, oy] = cellOrigin('hair');
    aCtx.fillStyle = '#e8e6e4';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let x = 0; x < ATLAS_CELL; x += 3) {
      const shade = rand() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.18)';
      aCtx.fillStyle = shade;
      aCtx.fillRect(ox + x, oy, 1.5, ATLAS_CELL);
      bCtx.fillStyle = rand() > 0.5 ? '#b8b8b8' : '#545454';
      bCtx.fillRect(ox + x, oy, 1.5, ATLAS_CELL);
    }
  }

  // 13. Clean white (eyes, soles, trim)
  {
    const [ox, oy] = cellOrigin('clean');
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
  }

  // 14. Reflective / Hi-vis micro-prism
  {
    const [ox, oy] = cellOrigin('reflective');
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(ox, oy, ATLAS_CELL, ATLAS_CELL);
    for (let y = 0; y < ATLAS_CELL; y += 6) {
      for (let x = 0; x < ATLAS_CELL; x += 6) {
        aCtx.fillStyle = (x + y) % 12 === 0 ? 'rgba(220,235,255,0.22)' : 'rgba(180,200,220,0.12)';
        aCtx.fillRect(ox + x, oy + y, 3, 3);
      }
    }
  }

  const albedo = finalizeCharTex(albedoC, true, 1, 1);
  albedo.wrapS = THREE.ClampToEdgeWrapping;
  albedo.wrapT = THREE.ClampToEdgeWrapping;
  albedo.minFilter = THREE.LinearFilter;
  albedo.magFilter = THREE.LinearFilter;
  albedo.generateMipmaps = false;

  const bump = finalizeCharTex(bumpC, false, 1, 1);
  bump.wrapS = THREE.ClampToEdgeWrapping;
  bump.wrapT = THREE.ClampToEdgeWrapping;
  bump.minFilter = THREE.LinearFilter;
  bump.magFilter = THREE.LinearFilter;
  bump.generateMipmaps = false;

  return {
    albedo,
    bump,
    dispose: () => {
      albedo.dispose();
      bump.dispose();
    },
  };
}

export interface DogTextureSet {
  furAlbedo: THREE.CanvasTexture;
  furBump: THREE.CanvasTexture;
  dispose: () => void;
}

/** Procedural warm coastal terrier/retriever fur for the Day 2 Yard Dog. */
export function createDogTextures(): DogTextureSet {
  const rand = mulberry32(5521);
  const S = 256;
  const [albedoC, aCtx] = makeCanvas(S, S);
  const [bumpC, bCtx] = makeCanvas(S, S);

  aCtx.fillStyle = '#9a683a';
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, S, S);

  for (let i = 0; i < 4200; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const len = 4 + rand() * 9;
    const dx = (rand() - 0.5) * 2.4;
    const s = rand();
    aCtx.strokeStyle =
      s > 0.85
        ? 'rgba(218, 178, 128, 0.55)'
        : s < 0.25
        ? 'rgba(84, 50, 24, 0.55)'
        : 'rgba(154, 102, 54, 0.55)';
    aCtx.lineWidth = 0.8 + rand() * 0.9;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + dx, y + len);
    aCtx.stroke();

    const bv = Math.floor(85 + s * 145);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.55)`;
    bCtx.lineWidth = 1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + dx, y + len);
    bCtx.stroke();
  }

  const furAlbedo = finalizeCharTex(albedoC, true, 1, 1);
  const furBump = finalizeCharTex(bumpC, false, 1, 1);
  return {
    furAlbedo,
    furBump,
    dispose: () => {
      furAlbedo.dispose();
      furBump.dispose();
    },
  };
}
