import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/** Small deterministic PRNG so every load paints identical textures. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/** Scatter soft speckle noise over a canvas region. */
function speckle(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  w: number,
  h: number,
  count: number,
  color: (r: number) => string,
  sizeMin = 1,
  sizeMax = 2.5
): void {
  for (let i = 0; i < count; i++) {
    const r = rnd();
    ctx.fillStyle = color(r);
    const s = sizeMin + rnd() * (sizeMax - sizeMin);
    ctx.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

/** Soft blotchy stains (damp patches, grime, moss). */
function blotches(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  w: number,
  h: number,
  count: number,
  rgba: string,
  rMin: number,
  rMax: number
): void {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = rMin + rnd() * (rMax - rMin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

export interface ProceduralTextureSet {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  clapboardBlueMap: THREE.CanvasTexture;
  clapboardSageMap: THREE.CanvasTexture;
  /** Harbour Street colour variants (same plank recipe, different paint) */
  clapboardYellowMap: THREE.CanvasTexture;
  clapboardRedMap: THREE.CanvasTexture;
  clapboardGreyMap: THREE.CanvasTexture;
  clapboardWhiteMap: THREE.CanvasTexture;
  /** Precast concrete panels with joints and rain streaks (hospital, police station) */
  concretePanelMap: THREE.CanvasTexture;
  clapboardBump: THREE.CanvasTexture;
  weatheredWoodMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  awningStripeMap: THREE.CanvasTexture;
  shingleRoofMap: THREE.CanvasTexture;
  roofTarMap: THREE.CanvasTexture;
  corrugatedMap: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  rustTealMap: THREE.CanvasTexture;
  deckMap: THREE.CanvasTexture;
  shopWindowMap: THREE.CanvasTexture;
  warmWindowMap: THREE.CanvasTexture;
  garageWindowMap: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  glowTex: THREE.CanvasTexture;
  streakTex: THREE.CanvasTexture;
  skyTex: THREE.CanvasTexture;
  waterTex: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates fully procedural CanvasTextures matching the rain-soaked
 * Nova Scotia harbour concept: orange-red brick with pale mortar, slate-blue
 * clapboard, wet asphalt with oily sheen, concrete slabs, red/cream awning,
 * glowing shop shelves, curtained cottage panes and dusk sky gradients.
 */
export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const textures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // ------------------------------------------------------------------
  // 1. Weathered red brick (+ bump). Bright clay faces, pale grey mortar.
  // ------------------------------------------------------------------
  let brickMap: THREE.CanvasTexture;
  let brickBump: THREE.CanvasTexture;
  {
    const rnd = mulberry32(11);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    const [bc, bctx] = createCanvas(S, S);
    ctx.fillStyle = '#8f8278';
    ctx.fillRect(0, 0, S, S);
    bctx.fillStyle = '#222';
    bctx.fillRect(0, 0, S, S);
    const rows = 16;
    const cols = 6;
    const rh = S / rows;
    const cw = S / cols;
    const palette = [
      [168, 72, 48],
      [152, 62, 42],
      [181, 84, 55],
      [140, 56, 40],
      [160, 78, 58],
      [128, 50, 38],
      [190, 96, 64],
    ];
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + off + 2;
        const by = r * rh + 2;
        const bw = cw - 4;
        const bh = rh - 4;
        const p = palette[Math.floor(rnd() * palette.length)];
        const v = 0.86 + rnd() * 0.22;
        ctx.fillStyle = `rgb(${p[0] * v | 0},${p[1] * v | 0},${p[2] * v | 0})`;
        ctx.fillRect(bx, by, bw, bh);
        // top highlight / bottom grime per brick
        ctx.fillStyle = 'rgba(255,220,190,0.08)';
        ctx.fillRect(bx, by, bw, 2);
        ctx.fillStyle = 'rgba(30,12,10,0.22)';
        ctx.fillRect(bx, by + bh - 3, bw, 3);
        // pitting
        for (let k = 0; k < 6; k++) {
          ctx.fillStyle = `rgba(40,16,12,${0.15 + rnd() * 0.2})`;
          ctx.fillRect(bx + rnd() * bw, by + rnd() * bh, 1.5, 1.5);
        }
        bctx.fillStyle = `rgb(${200 + rnd() * 40 | 0},${200 + rnd() * 40 | 0},${200 + rnd() * 40 | 0})`;
        bctx.fillRect(bx, by, bw, bh);
      }
    }
    // Damp streaks running down from the top & soot near the ground
    for (let i = 0; i < 14; i++) {
      const x = rnd() * S;
      const g = ctx.createLinearGradient(0, 0, 0, S * (0.3 + rnd() * 0.5));
      g.addColorStop(0, 'rgba(20,14,18,0.28)');
      g.addColorStop(1, 'rgba(20,14,18,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 4 + rnd() * 10, S);
    }
    blotches(ctx, rnd, S, S, 10, 'rgba(25,20,24,0.18)', 30, 80);
    brickMap = track(finalizeTexture(c, 2, 1.4, maxAnisotropy, true));
    brickBump = track(finalizeTexture(bc, 2, 1.4, maxAnisotropy, false));
  }

  // ------------------------------------------------------------------
  // 2. Clapboard siding (shared bump) — slate blue & muted sage/cream
  // ------------------------------------------------------------------
  const makeClapboard = (seed: number, base: [number, number, number]) => {
    const rnd = mulberry32(seed);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    const planks = 16;
    const ph = S / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const v = 0.92 + rnd() * 0.12;
      const [r, g, b] = base.map((x) => Math.min(255, x * v));
      const grad = ctx.createLinearGradient(0, y, 0, y + ph);
      grad.addColorStop(0, `rgb(${r * 1.12 | 0},${g * 1.12 | 0},${b * 1.1 | 0})`);
      grad.addColorStop(0.3, `rgb(${r | 0},${g | 0},${b | 0})`);
      grad.addColorStop(0.88, `rgb(${r * 0.82 | 0},${g * 0.82 | 0},${b * 0.85 | 0})`);
      grad.addColorStop(1, `rgb(${r * 0.42 | 0},${g * 0.42 | 0},${b * 0.5 | 0})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, S, ph);
      // butt joints
      const joints = 1 + Math.floor(rnd() * 2);
      for (let j = 0; j < joints; j++) {
        ctx.fillStyle = 'rgba(10,16,28,0.35)';
        ctx.fillRect(rnd() * S, y + 1, 2, ph - 2);
      }
      // grain
      for (let k = 0; k < 18; k++) {
        ctx.fillStyle = `rgba(255,255,255,${0.02 + rnd() * 0.04})`;
        ctx.fillRect(rnd() * S, y + 3 + rnd() * (ph - 6), 20 + rnd() * 80, 1);
      }
    }
    // Paint wear & weathering
    speckle(ctx, rnd, S, S, 900, (r) => `rgba(225,225,215,${0.05 + r * 0.12})`, 1, 3);
    blotches(ctx, rnd, S, S, 8, 'rgba(12,18,28,0.16)', 40, 110);
    return track(finalizeTexture(c, 2, 1.5, maxAnisotropy, true));
  };
  const clapboardBlueMap = makeClapboard(21, [56, 98, 164]);
  const clapboardSageMap = makeClapboard(22, [176, 168, 140]);
  const clapboardYellowMap = makeClapboard(23, [214, 178, 92]);
  const clapboardRedMap = makeClapboard(24, [150, 52, 44]);
  const clapboardGreyMap = makeClapboard(25, [122, 128, 136]);
  const clapboardWhiteMap = makeClapboard(26, [214, 210, 200]);

  // Precast concrete panels: soft mottling, recessed joints, streaks below each joint
  const concretePanelMap = (() => {
    const rnd = mulberry32(27);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = 'rgb(176,174,168)';
    ctx.fillRect(0, 0, S, S);
    blotches(ctx, rnd, S, S, 14, 'rgba(90,92,96,0.12)', 40, 120);
    speckle(ctx, rnd, S, S, 2600, (r) => `rgba(${r > 0.5 ? '240,238,230' : '60,62,68'},${0.05 + r * 0.08})`, 1, 2.5);
    const panelsX = 2;
    const panelsY = 2;
    for (let i = 0; i <= panelsX; i++) {
      ctx.fillStyle = 'rgba(40,42,48,0.55)';
      ctx.fillRect((i * S) / panelsX - 2, 0, 4, S);
    }
    for (let j = 0; j <= panelsY; j++) {
      const y = (j * S) / panelsY;
      ctx.fillStyle = 'rgba(40,42,48,0.55)';
      ctx.fillRect(0, y - 2, S, 4);
      // Rain streaks weeping down from each horizontal joint
      for (let k = 0; k < 26; k++) {
        const x = rnd() * S;
        const len = 20 + rnd() * 90;
        const g = ctx.createLinearGradient(0, y, 0, y + len);
        g.addColorStop(0, 'rgba(50,52,58,0.22)');
        g.addColorStop(1, 'rgba(50,52,58,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y + 2, 2 + rnd() * 5, len);
      }
    }
    return track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
  })();
  const clapboardBump = (() => {
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    const planks = 8;
    const ph = S / planks;
    for (let i = 0; i < planks; i++) {
      const g = ctx.createLinearGradient(0, i * ph, 0, (i + 1) * ph);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.9, '#888');
      g.addColorStop(1, '#000');
      ctx.fillStyle = g;
      ctx.fillRect(0, i * ph, S, ph);
    }
    return track(finalizeTexture(c, 2, 1.5, maxAnisotropy, false));
  })();

  // ------------------------------------------------------------------
  // 3. Weathered grey garage boards (board & batten)
  // ------------------------------------------------------------------
  let weatheredWoodMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(31);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    const boards = 12;
    const bw = S / boards;
    for (let i = 0; i < boards; i++) {
      const v = 120 + rnd() * 40;
      ctx.fillStyle = `rgb(${v | 0},${v * 1.02 | 0},${v * 1.04 | 0})`;
      ctx.fillRect(i * bw, 0, bw, S);
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = `rgba(${rnd() < 0.5 ? '40,44,50' : '220,222,226'},${0.06 + rnd() * 0.12})`;
        ctx.fillRect(i * bw + rnd() * bw, rnd() * S, 1, 20 + rnd() * 120);
      }
      // batten
      ctx.fillStyle = 'rgba(20,24,30,0.55)';
      ctx.fillRect(i * bw, 0, 2, S);
      ctx.fillStyle = 'rgba(235,235,235,0.16)';
      ctx.fillRect(i * bw + 2, 0, 2, S);
      // knots
      if (rnd() < 0.6) {
        ctx.fillStyle = 'rgba(40,36,34,0.5)';
        ctx.beginPath();
        ctx.ellipse(i * bw + bw / 2, rnd() * S, 3, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    blotches(ctx, rnd, S, S, 10, 'rgba(30,34,30,0.22)', 30, 90);
    const g = ctx.createLinearGradient(0, S * 0.75, 0, S);
    g.addColorStop(0, 'rgba(20,22,26,0)');
    g.addColorStop(1, 'rgba(20,22,26,0.45)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    weatheredWoodMap = track(finalizeTexture(c, 2, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 4. Wet asphalt (+ roughness map: glossy puddle patches & tyre tracks)
  // ------------------------------------------------------------------
  let asphaltMap: THREE.CanvasTexture;
  let asphaltRoughness: THREE.CanvasTexture;
  {
    const rnd = mulberry32(41);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    const [rc, rctx] = createCanvas(S, S);
    ctx.fillStyle = '#383c45';
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, rnd, S, S, 9000, (r) => {
      const v = 40 + r * 55;
      return `rgba(${v | 0},${v + 4 | 0},${v + 12 | 0},0.6)`;
    }, 1, 2.2);
    blotches(ctx, rnd, S, S, 14, 'rgba(14,18,26,0.16)', 30, 90);
    // Cracks
    ctx.strokeStyle = 'rgba(12,14,18,0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      let x = rnd() * S;
      let y = rnd() * S;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 10; k++) {
        x += (rnd() - 0.5) * 30;
        y += (rnd() - 0.5) * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    rctx.fillStyle = '#9a9a9a';
    rctx.fillRect(0, 0, S, S);
    speckle(rctx, rnd, S, S, 4000, (r) => `rgba(${r < 0.5 ? '255,255,255' : '0,0,0'},0.12)`, 1, 2);
    for (let i = 0; i < 12; i++) {
      const px = rnd() * S;
      const py = rnd() * S;
      const rad = 25 + rnd() * 60;
      const g = rctx.createRadialGradient(px, py, 2, px, py, rad);
      g.addColorStop(0, 'rgba(70,70,70,0.8)');
      g.addColorStop(0.6, 'rgba(100,100,100,0.4)');
      g.addColorStop(1, 'rgba(154,154,154,0)');
      rctx.fillStyle = g;
      rctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    asphaltMap = track(finalizeTexture(c, 7, 7, maxAnisotropy, true));
    asphaltRoughness = track(finalizeTexture(rc, 7, 7, maxAnisotropy, false));
  }

  // ------------------------------------------------------------------
  // 5. Concrete sidewalk slabs
  // ------------------------------------------------------------------
  let sidewalkMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(51);
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#5a5f68';
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, rnd, S, S, 2500, (r) => {
      const v = 70 + r * 40;
      return `rgba(${v | 0},${v + 3 | 0},${v + 8 | 0},0.5)`;
    });
    blotches(ctx, rnd, S, S, 8, 'rgba(30,34,42,0.3)', 20, 60);
    ctx.fillStyle = 'rgba(25,28,34,0.8)';
    ctx.fillRect(0, 0, S, 3);
    ctx.fillRect(0, 0, 3, S);
    ctx.fillStyle = 'rgba(160,165,175,0.18)';
    ctx.fillRect(3, 3, S, 2);
    sidewalkMap = track(finalizeTexture(c, 6, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 6. Damp gravel lot
  // ------------------------------------------------------------------
  let gravelMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(61);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#4a4846';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 7000; i++) {
      const v = 62 + rnd() * 42;
      const tint = rnd() < 0.3 ? 12 : 0;
      ctx.fillStyle = `rgb(${v + tint | 0},${v + tint * 0.6 | 0},${v | 0})`;
      ctx.beginPath();
      ctx.ellipse(rnd() * S, rnd() * S, 1 + rnd() * 2.4, 1 + rnd() * 1.8, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    blotches(ctx, rnd, S, S, 16, 'rgba(18,22,30,0.14)', 30, 90);
    gravelMap = track(finalizeTexture(c, 5, 3, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 7. Lush coastal lawn
  // ------------------------------------------------------------------
  let grassMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(71);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#3d5a33';
    ctx.fillRect(0, 0, S, S);
    blotches(ctx, rnd, S, S, 30, 'rgba(90,120,60,0.35)', 20, 70);
    blotches(ctx, rnd, S, S, 20, 'rgba(25,40,28,0.45)', 20, 60);
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const g = 70 + rnd() * 70;
      ctx.strokeStyle = `rgba(${g * 0.55 | 0},${g | 0},${g * 0.45 | 0},0.7)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 5);
      ctx.stroke();
    }
    grassMap = track(finalizeTexture(c, 5, 5, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 8. Red & cream striped awning canvas with fold shading
  // ------------------------------------------------------------------
  let awningStripeMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(81);
    const [c, ctx] = createCanvas(512, 256);
    const stripes = 10;
    const sw = 512 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#b3313a' : '#dccfb8';
      ctx.fillRect(i * sw, 0, sw, 256);
      // fold shading at stripe seams
      const g = ctx.createLinearGradient(i * sw, 0, (i + 1) * sw, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.14)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0.14)');
      ctx.fillStyle = g;
      ctx.fillRect(i * sw, 0, sw, 256);
    }
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(20,16,24,0.25)');
    g.addColorStop(0.4, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(20,16,24,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // rain stains
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(40,30,40,${0.05 + rnd() * 0.08})`;
      ctx.fillRect(rnd() * 512, rnd() * 256, 2, 20 + rnd() * 60);
    }
    awningStripeMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 9. Asphalt shingles (staggered tabs)
  // ------------------------------------------------------------------
  let shingleRoofMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(91);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#2c2e33';
    ctx.fillRect(0, 0, S, S);
    const rows = 20;
    const rh = S / rows;
    const tabs = 12;
    const tw = S / tabs;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (tw / 2);
      for (let t = -1; t <= tabs; t++) {
        const v = 62 + rnd() * 34;
        const blue = rnd() * 6;
        ctx.fillStyle = `rgb(${v | 0},${v + 2 | 0},${v + 5 + blue | 0})`;
        ctx.fillRect(t * tw + off + 1, r * rh + 1, tw - 2, rh - 1);
        ctx.fillStyle = 'rgba(8,10,14,0.6)';
        ctx.fillRect(t * tw + off, r * rh + rh - 3, tw, 3);
      }
    }
    speckle(ctx, rnd, S, S, 3000, (r) => `rgba(${r < 0.5 ? '120,125,135' : '10,12,16'},0.35)`, 1, 1.8);
    blotches(ctx, rnd, S, S, 10, 'rgba(60,80,50,0.18)', 20, 60); // moss
    shingleRoofMap = track(finalizeTexture(c, 2, 2, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 10. Flat tar roof (seams, gravel ballast, wet sheen patches)
  // ------------------------------------------------------------------
  let roofTarMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(101);
    const S = 512;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#4c525e';
    ctx.fillRect(0, 0, S, S);
    speckle(ctx, rnd, S, S, 6000, (r) => {
      const v = 40 + r * 50;
      return `rgba(${v | 0},${v + 3 | 0},${v + 8 | 0},0.55)`;
    });
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(20,22,28,0.6)';
      ctx.fillRect(0, (i + 0.5) * (S / 6), S, 3);
    }
    blotches(ctx, rnd, S, S, 12, 'rgba(18,22,32,0.45)', 30, 80);
    roofTarMap = track(finalizeTexture(c, 2, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 11. Corrugated metal (loading bay roof)
  // ------------------------------------------------------------------
  let corrugatedMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(111);
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    const ribs = 16;
    const rw = S / ribs;
    for (let i = 0; i < ribs; i++) {
      const g = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
      g.addColorStop(0, '#2a3038');
      g.addColorStop(0.5, '#5a626e');
      g.addColorStop(1, '#2a3038');
      ctx.fillStyle = g;
      ctx.fillRect(i * rw, 0, rw, S);
    }
    blotches(ctx, rnd, S, S, 8, 'rgba(110,60,30,0.28)', 10, 40); // rust
    corrugatedMap = track(finalizeTexture(c, 3, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 12. Wooden crate slats
  // ------------------------------------------------------------------
  let crateMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(121);
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(0, 0, S, S);
    const slats = 4;
    const sh = S / slats;
    for (let i = 0; i < slats; i++) {
      const v = 0.85 + rnd() * 0.25;
      ctx.fillStyle = `rgb(${150 * v | 0},${108 * v | 0},${68 * v | 0})`;
      ctx.fillRect(4, i * sh + 4, S - 8, sh - 10);
      for (let k = 0; k < 14; k++) {
        ctx.fillStyle = `rgba(60,36,20,${0.15 + rnd() * 0.2})`;
        ctx.fillRect(4 + rnd() * (S - 8), i * sh + 6 + rnd() * (sh - 14), 30 + rnd() * 60, 1);
      }
    }
    // corner frame
    ctx.strokeStyle = '#6e4a2c';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, S - 10, S - 10);
    crateMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 13. Rusted teal dumpster metal
  // ------------------------------------------------------------------
  let rustTealMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(131);
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    ctx.fillStyle = '#3d6a63';
    ctx.fillRect(0, 0, S, S);
    // vertical ribs
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = 'rgba(15,30,30,0.35)';
      ctx.fillRect(i * (S / 6), 0, 4, S);
      ctx.fillStyle = 'rgba(160,200,190,0.12)';
      ctx.fillRect(i * (S / 6) + 4, 0, 3, S);
    }
    blotches(ctx, rnd, S, S, 18, 'rgba(130,70,35,0.55)', 6, 30);
    for (let i = 0; i < 20; i++) {
      const x = rnd() * S;
      const g = ctx.createLinearGradient(0, S * 0.2, 0, S);
      g.addColorStop(0, 'rgba(120,60,30,0)');
      g.addColorStop(1, 'rgba(120,60,30,0.5)');
      ctx.fillStyle = g;
      ctx.fillRect(x, S * 0.2, 2 + rnd() * 4, S);
    }
    speckle(ctx, rnd, S, S, 800, (r) => `rgba(${r < 0.5 ? '90,50,30' : '200,230,220'},0.2)`);
    rustTealMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 14. Porch deck boards (weathered cream)
  // ------------------------------------------------------------------
  let deckMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(141);
    const S = 256;
    const [c, ctx] = createCanvas(S, S);
    const boards = 8;
    for (let i = 0; i < boards; i++) {
      const v = 0.85 + rnd() * 0.2;
      ctx.fillStyle = `rgb(${150 * v | 0},${128 * v | 0},${104 * v | 0})`;
      ctx.fillRect(0, i * (S / boards), S, S / boards - 2);
    }
    speckle(ctx, rnd, S, S, 900, () => 'rgba(60,40,30,0.25)');
    deckMap = track(finalizeTexture(c, 2, 2, maxAnisotropy, true));
  }

  // ------------------------------------------------------------------
  // 15. Corner store window: glowing shelves stocked with colourful goods
  // ------------------------------------------------------------------
  let shopWindowMap: THREE.CanvasTexture;
  {
    const rnd = mulberry32(151);
    const W = 512;
    const H = 320;
    const [c, ctx] = createCanvas(W, H);
    const g = ctx.createRadialGradient(W * 0.5, H * 0.3, 20, W * 0.5, H * 0.5, W * 0.7);
    g.addColorStop(0, '#fff0c4');
    g.addColorStop(0.5, '#f2b56a');
    g.addColorStop(1, '#a8612e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const goods = ['#c43b2f', '#e3b33c', '#3f7fbf', '#5e9a46', '#e6e0d0', '#d46b2b', '#7b4a9e', '#2d6f6a'];
    const shelfYs = [70, 140, 210, 280];
    for (const sy of shelfYs) {
      let x = 10;
      while (x < W - 20) {
        const w = 10 + rnd() * 18;
        const h = 22 + rnd() * 30;
        ctx.fillStyle = goods[Math.floor(rnd() * goods.length)];
        ctx.fillRect(x, sy - h, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x + 2, sy - h + 3, w * 0.25, h - 6); // label sheen
        ctx.fillStyle = 'rgba(60,30,10,0.35)';
        ctx.fillRect(x + w - 3, sy - h, 3, h);
        x += w + 2 + rnd() * 3;
      }
      ctx.fillStyle = '#6b4022';
      ctx.fillRect(0, sy, W, 8);
      ctx.fillStyle = 'rgba(255,230,180,0.4)';
      ctx.fillRect(0, sy, W, 2);
    }
    // White wooden mullions
    ctx.strokeStyle = '#e8e1d2';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(W / 3, 7);
    ctx.lineTo(W / 3, H - 7);
    ctx.moveTo((2 * W) / 3, 7);
    ctx.lineTo((2 * W) / 3, H - 7);
    ctx.stroke();
    // glass reflection sheen
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, H * 0.8);
    ctx.lineTo(W * 0.35, 0);
    ctx.lineTo(W * 0.45, 0);
    ctx.lineTo(W * 0.1, H);
    ctx.fill();
    shopWindowMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
    shopWindowMap.wrapS = shopWindowMap.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------
  // 16. Cottage window: lamp-lit room, curtains, white sash
  // ------------------------------------------------------------------
  let warmWindowMap: THREE.CanvasTexture;
  {
    const W = 192;
    const H = 256;
    const [c, ctx] = createCanvas(W, H);
    const g = ctx.createRadialGradient(W * 0.62, H * 0.62, 6, W * 0.5, H * 0.5, H * 0.65);
    g.addColorStop(0, '#fff2c8');
    g.addColorStop(0.35, '#f6be72');
    g.addColorStop(1, '#8d4f26');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // picture frame & lamp silhouette
    ctx.fillStyle = 'rgba(90,50,30,0.55)';
    ctx.fillRect(W * 0.28, H * 0.22, W * 0.24, H * 0.16);
    ctx.fillStyle = 'rgba(255,240,200,0.9)';
    ctx.beginPath();
    ctx.moveTo(W * 0.62, H * 0.56);
    ctx.lineTo(W * 0.78, H * 0.56);
    ctx.lineTo(W * 0.74, H * 0.46);
    ctx.lineTo(W * 0.66, H * 0.46);
    ctx.fill();
    ctx.fillStyle = 'rgba(70,40,24,0.7)';
    ctx.fillRect(W * 0.55, H * 0.72, W * 0.35, H * 0.06);
    // curtains
    const cg = ctx.createLinearGradient(0, 0, W * 0.22, 0);
    cg.addColorStop(0, '#d9c9a8');
    cg.addColorStop(1, 'rgba(230,210,170,0.3)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, W * 0.22, H);
    const cg2 = ctx.createLinearGradient(W, 0, W * 0.78, 0);
    cg2.addColorStop(0, '#d9c9a8');
    cg2.addColorStop(1, 'rgba(230,210,170,0.3)');
    ctx.fillStyle = cg2;
    ctx.fillRect(W * 0.78, 0, W * 0.22, H);
    // sash
    ctx.strokeStyle = '#ece6da';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(7, H / 2);
    ctx.lineTo(W - 7, H / 2);
    ctx.moveTo(W / 2, 7);
    ctx.lineTo(W / 2, H - 7);
    ctx.stroke();
    warmWindowMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
    warmWindowMap.wrapS = warmWindowMap.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------
  // 17. Garage transom: many small amber panes
  // ------------------------------------------------------------------
  let garageWindowMap: THREE.CanvasTexture;
  {
    const W = 256;
    const H = 96;
    const [c, ctx] = createCanvas(W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffd893');
    g.addColorStop(1, '#d88a3e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d9d6cf';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      ctx.moveTo((W * i) / 4, 4);
      ctx.lineTo((W * i) / 4, H - 4);
    }
    ctx.moveTo(4, H / 2);
    ctx.lineTo(W - 4, H / 2);
    ctx.stroke();
    garageWindowMap = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
    garageWindowMap.wrapS = garageWindowMap.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------
  // 18. Soft radial contact shadow disc
  // ------------------------------------------------------------------
  const [shadC, shadCtx] = createCanvas(128, 128);
  const sg = shadCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sg.addColorStop(0, 'rgba(4, 6, 12, 0.85)');
  sg.addColorStop(0.55, 'rgba(4, 6, 12, 0.4)');
  sg.addColorStop(1, 'rgba(4, 6, 12, 0)');
  shadCtx.fillStyle = sg;
  shadCtx.fillRect(0, 0, 128, 128);
  const contactShadowTex = track(finalizeTexture(shadC, 1, 1, 1, true));
  contactShadowTex.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowTex.wrapT = THREE.ClampToEdgeWrapping;

  // ------------------------------------------------------------------
  // 19. Soft glow disc (light pools / halos) — white, tinted by material
  // ------------------------------------------------------------------
  const [glowC, glowCtx] = createCanvas(128, 128);
  const gg = glowCtx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gg.addColorStop(0, 'rgba(255,255,255,1)');
  gg.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gg.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  gg.addColorStop(1, 'rgba(255,255,255,0)');
  glowCtx.fillStyle = gg;
  glowCtx.fillRect(0, 0, 128, 128);
  const glowTex = track(finalizeTexture(glowC, 1, 1, 1, true));
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;

  // ------------------------------------------------------------------
  // 20. Rippled reflection streak (wet-street light reflections)
  // ------------------------------------------------------------------
  let streakTex: THREE.CanvasTexture;
  {
    const rnd = mulberry32(201);
    const W = 64;
    const H = 256;
    const [c, ctx] = createCanvas(W, H);
    for (let y = 0; y < H; y += 2) {
      const t = y / H;
      const fall = Math.pow(1 - Math.abs(t - 0.35) / 0.65, 1.6);
      const wobble = (rnd() - 0.5) * 10;
      const halfW = (W * 0.22 + rnd() * W * 0.18) * (0.5 + 0.5 * fall);
      const a = Math.max(0, fall) * (0.55 + rnd() * 0.45);
      const g = ctx.createLinearGradient(W / 2 - halfW + wobble, 0, W / 2 + halfW + wobble, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, W, 2);
    }
    streakTex = track(finalizeTexture(c, 1, 1, 1, true));
    streakTex.wrapS = streakTex.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------
  // 21. Dusk sky backdrop (indigo zenith → rose horizon band)
  // ------------------------------------------------------------------
  let skyTex: THREE.CanvasTexture;
  {
    const rnd = mulberry32(211);
    const W = 512;
    const H = 512;
    const [c, ctx] = createCanvas(W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0e1430');
    g.addColorStop(0.45, '#27315a');
    g.addColorStop(0.7, '#5a4f78');
    g.addColorStop(0.84, '#b46e72');
    g.addColorStop(0.93, '#e7976a');
    g.addColorStop(1, '#f3b27a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Storm clouds
    for (let i = 0; i < 40; i++) {
      const x = rnd() * W;
      const y = rnd() * H * 0.7;
      const rx = 60 + rnd() * 140;
      const ry = 14 + rnd() * 30;
      const cg = ctx.createRadialGradient(x, y, 0, x, y, rx);
      cg.addColorStop(0, `rgba(18,22,44,${0.25 + rnd() * 0.25})`);
      cg.addColorStop(1, 'rgba(18,22,44,0)');
      ctx.fillStyle = cg;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / rx);
      ctx.translate(-x, -y);
      ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2);
      ctx.restore();
    }
    skyTex = track(finalizeTexture(c, 1, 1, 1, true));
    skyTex.wrapS = skyTex.wrapT = THREE.ClampToEdgeWrapping;
  }

  // ------------------------------------------------------------------
  // 22. Harbour water: dusk reflection gradient with ripple lines
  // ------------------------------------------------------------------
  let waterTex: THREE.CanvasTexture;
  {
    const rnd = mulberry32(221);
    const W = 256;
    const H = 512;
    const [c, ctx] = createCanvas(W, H);
    // v=0 (top of canvas) maps to far side of the plane
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#c98a7c');
    g.addColorStop(0.3, '#7a6c8a');
    g.addColorStop(0.65, '#4e5574');
    g.addColorStop(1, '#3a4260');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) {
      const y = rnd() * H;
      const a = 0.04 + rnd() * 0.1 * (1 - y / H);
      ctx.fillStyle = `rgba(255,210,180,${a})`;
      ctx.fillRect(rnd() * W, y, 6 + rnd() * 30, 1);
      ctx.fillStyle = `rgba(5,10,24,${0.12 + rnd() * 0.12})`;
      ctx.fillRect(rnd() * W, rnd() * H, 8 + rnd() * 30, 1);
    }
    waterTex = track(finalizeTexture(c, 1, 1, maxAnisotropy, true));
    waterTex.wrapS = THREE.RepeatWrapping;
    waterTex.wrapT = THREE.ClampToEdgeWrapping;
  }

  return {
    brickMap,
    brickBump,
    clapboardBlueMap,
    clapboardSageMap,
    clapboardYellowMap,
    clapboardRedMap,
    clapboardGreyMap,
    clapboardWhiteMap,
    concretePanelMap,
    clapboardBump,
    weatheredWoodMap,
    asphaltMap,
    asphaltRoughness,
    sidewalkMap,
    gravelMap,
    grassMap,
    awningStripeMap,
    shingleRoofMap,
    roofTarMap,
    corrugatedMap,
    crateMap,
    rustTealMap,
    deckMap,
    shopWindowMap,
    warmWindowMap,
    garageWindowMap,
    contactShadowTex,
    glowTex,
    streakTex,
    skyTex,
    waterTex,
    dispose: () => {
      for (const t of textures) t.dispose();
    },
  };
}
