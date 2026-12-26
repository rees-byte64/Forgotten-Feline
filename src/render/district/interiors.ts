import * as THREE from 'three';
import { innerRect, type InteriorProp, type InteriorSpec, type InteriorWindow } from '../../world/interiors';
import type { TownKit } from '../townKit';

/**
 * Room dressing for enterable buildings, built in layers:
 *   1. Surfaces   – painted-board floor, striped wallpaper, beadboard wainscot, trim
 *   2. Windows    – night views, rain on the glass, curtains, sills, cool light patches
 *   3. Furniture  – FURNITURE table (kind -> builder), each piece with small details
 *   4. Grounding  – contact shadows, grime, damp patches and paw prints
 *   5. Life       – steam, dust motes and a drip ring (one instanced draw call)
 *
 * Everything goes into one `contents` group that is only drawn while the cat is
 * inside (see TownKit.registerInterior), so none of it costs anything from the street.
 *
 * Rules (HANDOFF §7):
 *  - Furniture is built from un-rotated boxes: rotating a textured box after `addBox`
 *    would break world-scale UVs, and the iso camera never needs it.
 *  - Tall pieces (> ~0.9 m) stand against the −X / −Z walls, never in the camera-facing
 *    half of the room, or they would hide the cat.
 *  - Props the spec marks `solid: false` are visual only: the cat walks through them.
 *  - Materials are plain (not fade clones): contents are shown or hidden as a whole.
 *  - Textures are procedural canvases, deterministic (seeded) and tracked for disposal.
 *  - No per-frame allocation: animation hooks reuse the module-scope scratch objects.
 */

// ---------------------------------------------------------------------------
// Procedural textures
// ---------------------------------------------------------------------------

/** Small deterministic PRNG so textures are identical on every load. */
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

const rgb = (r: number, g: number, b: number, a = 1): string => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

function canvasTex(
  kit: TownKit,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts: { repeat?: boolean; color?: boolean } = {}
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (opts.color !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  kit.trackTexture(t);
  return t;
}

/** Worn painted floorboards: 8 boards per tile (0.15 m each, tile = 1.2 m), run along Z. */
function floorTextures(kit: TownKit): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const SIZE = 512;
  const BOARDS = 8;
  const bw = SIZE / BOARDS;
  const tones: [number, number, number][] = [
    [96, 72, 52],
    [104, 78, 56],
    [88, 66, 48],
    [112, 84, 60],
  ];
  // Layout is shared by colour and bump so grooves line up
  const layout = (() => {
    const rng = mulberry32(7);
    return Array.from({ length: BOARDS }, (_, i) => {
      const joint = 110 + rng() * 290;
      return { tone: tones[i % tones.length], joint, shift: [(rng() - 0.5) * 18, (rng() - 0.5) * 18], knots: rng() < 0.5 ? [rng() * bw, rng() * SIZE] : null };
    });
  })();

  const map = canvasTex(
    kit,
    SIZE,
    SIZE,
    (ctx) => {
      const rng = mulberry32(21);
      layout.forEach((b, i) => {
        const x = i * bw;
        for (const [y0, y1, sh] of [
          [0, b.joint, b.shift[0]],
          [b.joint, SIZE, b.shift[1]],
        ] as [number, number, number][]) {
          ctx.fillStyle = rgb(b.tone[0] + sh, b.tone[1] + sh * 0.8, b.tone[2] + sh * 0.6);
          ctx.fillRect(x, y0, bw, y1 - y0);
          // Grain: long wavy strokes
          for (let k = 0; k < 9; k++) {
            ctx.strokeStyle = rgb(30, 18, 8, 0.1 + rng() * 0.1);
            ctx.lineWidth = 0.6 + rng() * 1.2;
            const gx = x + 4 + rng() * (bw - 8);
            ctx.beginPath();
            ctx.moveTo(gx, y0);
            ctx.bezierCurveTo(gx + (rng() - 0.5) * 8, y0 + (y1 - y0) * 0.33, gx + (rng() - 0.5) * 8, y0 + (y1 - y0) * 0.66, gx + (rng() - 0.5) * 6, y1);
            ctx.stroke();
          }
        }
        if (b.knots) {
          ctx.fillStyle = rgb(40, 24, 12, 0.55);
          ctx.beginPath();
          ctx.ellipse(x + b.knots[0], b.knots[1], 5, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = rgb(30, 18, 8, 0.3);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(x + b.knots[0], b.knots[1], 9, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Butt joint and nail heads
        ctx.fillStyle = rgb(20, 12, 6, 0.9);
        ctx.fillRect(x, b.joint - 1, bw, 2.5);
        ctx.fillStyle = rgb(150, 130, 110, 0.55);
        for (const ny of [b.joint - 14, b.joint + 14]) {
          ctx.fillRect(x + 12, ny, 2.5, 2.5);
          ctx.fillRect(x + bw - 14, ny, 2.5, 2.5);
        }
        // Gap between boards
        ctx.fillStyle = rgb(20, 12, 6, 0.95);
        ctx.fillRect(x, 0, 2.5, SIZE);
      });
      // Scuffs and a worn walking path down the middle of the tile
      for (let k = 0; k < 46; k++) {
        ctx.strokeStyle = rgb(235, 205, 165, 0.05 + rng() * 0.06);
        ctx.lineWidth = 1 + rng() * 2;
        const sx = rng() * SIZE;
        const sy = rng() * SIZE;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rng() - 0.5) * 60, sy + (rng() - 0.5) * 36);
        ctx.stroke();
      }
      const wear = ctx.createLinearGradient(SIZE * 0.3, 0, SIZE * 0.7, 0);
      wear.addColorStop(0, rgb(255, 225, 185, 0));
      wear.addColorStop(0.5, rgb(255, 225, 185, 0.07));
      wear.addColorStop(1, rgb(255, 225, 185, 0));
      ctx.fillStyle = wear;
      ctx.fillRect(0, 0, SIZE, SIZE);
    },
    { repeat: true }
  );

  const bump = canvasTex(
    kit,
    SIZE,
    SIZE,
    (ctx) => {
      const rng = mulberry32(33);
      ctx.fillStyle = '#9a9a9a';
      ctx.fillRect(0, 0, SIZE, SIZE);
      layout.forEach((b, i) => {
        const x = i * bw;
        for (let k = 0; k < 10; k++) {
          ctx.strokeStyle = `rgba(${rng() < 0.5 ? 60 : 200},${rng() < 0.5 ? 60 : 200},${rng() < 0.5 ? 60 : 200},0.18)`;
          ctx.lineWidth = 1;
          const gx = x + 4 + rng() * (bw - 8);
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx + (rng() - 0.5) * 6, SIZE);
          ctx.stroke();
        }
        ctx.fillStyle = '#000';
        ctx.fillRect(x, 0, 3, SIZE);
        ctx.fillRect(x, b.joint - 1, bw, 3);
      });
    },
    { repeat: true, color: false }
  );
  return { map, bump };
}

/** Faded striped wallpaper with a small sprig motif and water-stain blotches (tile = 1.2 m). */
function wallpaperTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(
    kit,
    256,
    256,
    (ctx, w, h) => {
      const rng = mulberry32(5);
      ctx.fillStyle = rgb(150, 118, 92);
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = rgb(166, 132, 104, 0.8);
        ctx.fillRect(x, 0, 14, h);
        ctx.fillStyle = rgb(110, 80, 60, 0.35);
        ctx.fillRect(x + 15, 0, 1.5, h);
        ctx.fillRect(x + 29, 0, 1, h);
      }
      // Sprig motif on the light stripes
      for (let y = 20; y < h; y += 64) {
        for (let x = 7; x < w; x += 32) {
          ctx.fillStyle = rgb(150, 74, 66, 0.75);
          for (const [dx, dy] of [
            [-3, 0],
            [3, 0],
            [0, -3],
            [0, 3],
          ]) {
            ctx.beginPath();
            ctx.arc(x + dx, y + dy, 2, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = rgb(86, 110, 78, 0.8);
          ctx.beginPath();
          ctx.ellipse(x + 7, y + 6, 3.4, 1.6, 0.6, 0, Math.PI * 2);
          ctx.ellipse(x - 7, y + 6, 3.4, 1.6, -0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Age: soft stains and foxing
      for (let k = 0; k < 7; k++) {
        const g = ctx.createRadialGradient(rng() * w, rng() * h, 2, rng() * w, rng() * h, 40 + rng() * 40);
        g.addColorStop(0, rgb(70, 48, 30, 0.1));
        g.addColorStop(1, rgb(70, 48, 30, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    },
    { repeat: true }
  );
}

/** Painted beadboard wainscot (tile = 0.5 m, boards 0.125 m). */
function beadboardTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(
    kit,
    128,
    128,
    (ctx, w, h) => {
      const rng = mulberry32(11);
      ctx.fillStyle = rgb(66, 88, 74);
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 32) {
        ctx.fillStyle = rgb(78, 102, 86, 0.6);
        ctx.fillRect(x + 4, 0, 24, h);
        ctx.fillStyle = rgb(14, 22, 16, 0.85);
        ctx.fillRect(x, 0, 3, h);
        ctx.fillStyle = rgb(130, 154, 134, 0.35);
        ctx.fillRect(x + 3, 0, 1, h);
        for (let k = 0; k < 4; k++) {
          ctx.strokeStyle = rgb(20, 34, 24, 0.12);
          ctx.beginPath();
          const gx = x + 6 + rng() * 20;
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx + (rng() - 0.5) * 4, h);
          ctx.stroke();
        }
      }
      // Chipped paint showing the old brown wood
      for (let k = 0; k < 9; k++) {
        ctx.fillStyle = rgb(92, 66, 46, 0.55);
        ctx.fillRect(rng() * w, h - 14 + rng() * 14, 3 + rng() * 8, 2 + rng() * 5);
      }
    },
    { repeat: true }
  );
}

/** Red-and-cream gingham for curtains and the tablecloth (tile = 0.3 m). */
function ginghamTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(
    kit,
    64,
    64,
    (ctx, w, h) => {
      ctx.fillStyle = rgb(226, 214, 190);
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = rgb(160, 52, 48, 0.55);
      ctx.fillRect(0, 0, w, 16);
      ctx.fillRect(0, 32, w, 16);
      ctx.fillRect(0, 0, 16, h);
      ctx.fillRect(32, 0, 16, h);
    },
    { repeat: true }
  );
}

/** What a window looks at: dusk harbour rooftops, a warm lamp bokeh and a few lit windows. */
function nightViewTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(kit, 128, 160, (ctx, w, h) => {
    const rng = mulberry32(3);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, rgb(18, 26, 52));
    sky.addColorStop(0.6, rgb(52, 62, 100));
    sky.addColorStop(1, rgb(96, 84, 100));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    // Far rooftops
    ctx.fillStyle = rgb(14, 16, 30);
    let x = 0;
    while (x < w) {
      const bwid = 14 + rng() * 22;
      const bh = 30 + rng() * 40;
      ctx.fillRect(x, h - bh, bwid, bh);
      ctx.beginPath();
      ctx.moveTo(x - 2, h - bh);
      ctx.lineTo(x + bwid / 2, h - bh - 8 - rng() * 8);
      ctx.lineTo(x + bwid + 2, h - bh);
      ctx.fill();
      // Lit windows
      for (let k = 0; k < 3; k++) {
        if (rng() < 0.55) {
          ctx.fillStyle = rgb(255, 196, 120, 0.9);
          ctx.fillRect(x + 3 + rng() * (bwid - 8), h - bh + 6 + rng() * (bh - 14), 3, 4);
        }
      }
      ctx.fillStyle = rgb(14, 16, 30);
      x += bwid + 2;
    }
    // Streetlamp bokeh
    const g = ctx.createRadialGradient(w * 0.74, h * 0.62, 0, w * 0.74, h * 0.62, 26);
    g.addColorStop(0, rgb(255, 200, 130, 0.95));
    g.addColorStop(0.3, rgb(255, 170, 90, 0.4));
    g.addColorStop(1, rgb(255, 150, 70, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Droplets and runs for the glass; scrolled by an update hook, shown by rain intensity. */
function rainGlassTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(
    kit,
    64,
    128,
    (ctx, w, h) => {
      const rng = mulberry32(17);
      for (let k = 0; k < 16; k++) {
        const x = 3 + rng() * (w - 6);
        const y = rng() * h;
        const len = 8 + rng() * 34;
        const grad = ctx.createLinearGradient(0, y, 0, y + len);
        grad.addColorStop(0, rgb(210, 225, 255, 0));
        grad.addColorStop(1, rgb(210, 225, 255, 0.55));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 2, y + len);
        ctx.stroke();
        ctx.fillStyle = rgb(225, 235, 255, 0.75);
        ctx.beginPath();
        ctx.ellipse(x, y + len, 1.8, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let k = 0; k < 26; k++) {
        ctx.fillStyle = rgb(225, 235, 255, 0.25 + rng() * 0.3);
        ctx.beginPath();
        ctx.arc(rng() * w, rng() * h, 0.8 + rng() * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeat: true }
  );
}

/** Four panes of light with dark glazing bars: the patch a window throws on the floor. */
function windowLightTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(kit, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#fff';
    for (const [x, y] of [
      [12, 12],
      [68, 12],
      [12, 68],
      [68, 68],
    ]) {
      ctx.fillRect(x, y, 48, 48);
    }
  });
}

/** 2×2 atlas: seascape, portrait, wall clock, calendar. */
function artAtlasTexture(kit: TownKit): THREE.CanvasTexture {
  return canvasTex(kit, 512, 512, (ctx) => {
    const cell = (cx: number, cy: number, fn: () => void) => {
      ctx.save();
      ctx.translate(cx * 256, cy * 256);
      ctx.beginPath();
      ctx.rect(0, 0, 256, 256);
      ctx.clip();
      fn();
      ctx.restore();
    };
    // 0,0 seascape with a sailboat
    cell(0, 0, () => {
      ctx.fillStyle = rgb(236, 226, 204);
      ctx.fillRect(0, 0, 256, 256);
      const sky = ctx.createLinearGradient(0, 14, 0, 150);
      sky.addColorStop(0, rgb(120, 150, 176));
      sky.addColorStop(1, rgb(232, 196, 146));
      ctx.fillStyle = sky;
      ctx.fillRect(14, 14, 228, 140);
      ctx.fillStyle = rgb(40, 76, 98);
      ctx.fillRect(14, 150, 228, 92);
      ctx.fillStyle = rgb(246, 238, 220);
      ctx.beginPath();
      ctx.moveTo(120, 60);
      ctx.lineTo(120, 138);
      ctx.lineTo(86, 138);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(126, 72);
      ctx.lineTo(126, 138);
      ctx.lineTo(158, 138);
      ctx.fill();
      ctx.fillStyle = rgb(60, 36, 28);
      ctx.fillRect(84, 138, 76, 8);
    });
    // 1,0 sepia portrait in an oval
    cell(1, 0, () => {
      ctx.fillStyle = rgb(226, 212, 186);
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = rgb(176, 148, 112);
      ctx.beginPath();
      ctx.ellipse(128, 128, 96, 116, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgb(86, 62, 44);
      ctx.beginPath();
      ctx.arc(128, 100, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(128, 206, 58, 44, 0, Math.PI, 0);
      ctx.fill();
    });
    // 0,1 wall clock
    cell(0, 1, () => {
      ctx.fillStyle = rgb(60, 40, 28);
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = rgb(60, 40, 28);
      ctx.beginPath();
      ctx.arc(128, 128, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgb(238, 228, 204);
      ctx.beginPath();
      ctx.arc(128, 128, 104, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgb(40, 30, 24);
      ctx.lineWidth = 6;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(128 + Math.sin(a) * 86, 128 - Math.cos(a) * 86);
        ctx.lineTo(128 + Math.sin(a) * 98, 128 - Math.cos(a) * 98);
        ctx.stroke();
      }
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.sin(-1.1) * 50, 128 - Math.cos(-1.1) * 50);
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.sin(0.4) * 78, 128 - Math.cos(0.4) * 78);
      ctx.stroke();
    });
    // 1,1 tear-off calendar
    cell(1, 1, () => {
      ctx.fillStyle = rgb(240, 234, 220);
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = rgb(166, 50, 46);
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = rgb(246, 238, 224);
      ctx.font = 'bold 40px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('OCTOBER', 128, 46);
      ctx.fillStyle = rgb(60, 50, 44);
      ctx.font = '22px Georgia, serif';
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 7; c++) {
          const n = r * 7 + c + 1;
          if (n <= 31) ctx.fillText(String(n), 22 + c * 35, 100 + r * 32);
        }
      }
      ctx.strokeStyle = rgb(166, 50, 46);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(22 + 4 * 35, 94 + 3 * 32, 15, 0, Math.PI * 2);
      ctx.stroke();
    });
  });
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

interface InteriorMats {
  wallpaper: THREE.MeshStandardMaterial;
  wainscot: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  gingham: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  counterTop: THREE.MeshStandardMaterial;
  appliance: THREE.MeshStandardMaterial;
  castIron: THREE.MeshStandardMaterial;
  upholstery: THREE.MeshStandardMaterial;
  slicker: THREE.MeshStandardMaterial;
  rugRed: THREE.MeshStandardMaterial;
  rugTrim: THREE.MeshStandardMaterial;
  lampShade: THREE.MeshStandardMaterial;
  emberGlow: THREE.MeshStandardMaterial;
  bankerGlass: THREE.MeshStandardMaterial;
  books: THREE.MeshStandardMaterial[];
  frame: THREE.MeshStandardMaterial;
  art: THREE.MeshBasicMaterial;
  night: THREE.MeshBasicMaterial;
  rain: THREE.MeshBasicMaterial;
  rainTex: THREE.CanvasTexture;
  windowLight: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  decal: THREE.MeshBasicMaterial;
  fx: THREE.MeshBasicMaterial;
}

const cache = new WeakMap<TownKit, InteriorMats>();
const bobModelCache = new WeakMap<TownKit, Map<string, Promise<THREE.Group | null>>>();

function loadInteriorModel(kit: TownKit, name: string, groupName = name): Promise<THREE.Group | null> {
  let map = bobModelCache.get(kit);
  if (!map) {
    map = new Map();
    bobModelCache.set(kit, map);
  }
  const key = `${name}:${groupName}`;
  let p = map.get(key);
  if (!p) {
    p = kit.loadBobModel(name, groupName);
    map.set(key, p);
  }
  return p;
}

function swapPartMat(obj: THREE.Object3D, partName: string, mat: THREE.Material, castShadow = false): void {
  const part = obj.getObjectByName(partName);
  if (part instanceof THREE.Mesh) {
    part.material = mat;
    part.castShadow = castShadow;
  }
}

function interiorMats(kit: TownKit): InteriorMats {
  const hit = cache.get(kit);
  if (hit) return hit;
  const { std, trackMat } = kit;
  const floorTex = floorTextures(kit);
  const rainTex = rainGlassTexture(kit);
  const bookColors = [0x7a2f2f, 0x2f4a6b, 0x6b5a46];
  const m: InteriorMats = {
    wallpaper: std({ map: wallpaperTexture(kit), roughness: 0.92 }, 1.2),
    wainscot: std({ map: beadboardTexture(kit), roughness: 0.62 }, 0.5),
    floor: std({ map: floorTex.map, bumpMap: floorTex.bump, bumpScale: 1.4, roughness: 0.72 }, 1.2),
    gingham: std({ map: ginghamTexture(kit), roughness: 0.95 }, 0.3),
    wood: std({ color: 0x6a4e34, roughness: 0.75 }),
    darkWood: std({ color: 0x3f2d20, roughness: 0.8 }),
    counterTop: std({ color: 0xcfc6b4, roughness: 0.55 }),
    appliance: std({ color: 0xd8d4c8, roughness: 0.45, metalness: 0.2 }),
    castIron: std({ color: 0x2a2826, roughness: 0.55, metalness: 0.5 }),
    upholstery: std({ color: 0x7a2f2f, roughness: 0.95 }),
    slicker: std({ color: 0xc9a227, roughness: 0.5 }),
    rugRed: std({ color: 0x7a3a2e, roughness: 1 }),
    rugTrim: std({ color: 0xc9a46a, roughness: 1 }),
    lampShade: std({ color: 0xffe2b0, emissive: 0xffc98a, emissiveIntensity: 1.6, roughness: 0.6 }),
    emberGlow: std({ color: 0xff8a30, emissive: 0xff5a18, emissiveIntensity: 2.2, roughness: 0.4 }),
    bankerGlass: std({ color: 0x3da86a, emissive: 0x268f52, emissiveIntensity: 1.5, roughness: 0.35 }),
    books: bookColors.map((color) => std({ color, roughness: 0.85 })),
    frame: std({ color: 0x2f2118, roughness: 0.7 }),
    art: trackMat(new THREE.MeshBasicMaterial({ map: artAtlasTexture(kit), color: 0xd8d0c4 })),
    night: trackMat(new THREE.MeshBasicMaterial({ map: nightViewTexture(kit), color: 0xcfd6ee })),
    rain: trackMat(new THREE.MeshBasicMaterial({ map: rainTex, transparent: true, opacity: 0, depthWrite: false })),
    rainTex,
    windowLight: kit.additive(0xa9bdff, windowLightTexture(kit), 0.13),
    glow: kit.additive(0xffc27a, kit.tex.glowTex, 0.2),
    // Soft dark decal: contact shadows, grime, damp patches and paw prints
    decal: trackMat(
      new THREE.MeshBasicMaterial({
        map: kit.tex.contactShadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    ),
    fx: kit.additive(0xffffff, kit.tex.glowTex, 0.4),
  };
  cache.set(kit, m);
  return m;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const FLOOR_Y = 0.03;
/** Decals sit just above the floor plane (and below the rug) */
const DECAL_Y = FLOOR_Y + 0.006;

type Furniture = (kit: TownKit, parent: THREE.Object3D, p: InteriorProp, m: InteriorMats) => void;

/** A flat plane lying on the floor (decals, glows). */
function floorPlane(kit: TownKit, g: THREE.Object3D, mat: THREE.Material, w: number, d: number, x: number, y: number, z: number, yaw = 0, order = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(kit.trackGeo(new THREE.PlaneGeometry(w, d)), mat);
  mesh.rotation.set(-Math.PI / 2, 0, yaw);
  mesh.position.set(x, y, z);
  mesh.renderOrder = order;
  g.add(mesh);
  return mesh;
}

/** A vertical plane against a far wall; `face` is the wall it hangs on. */
function wallPlane(kit: TownKit, g: THREE.Object3D, mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, face: '-z' | '-x', order = 1): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  if (face === '-x') geo.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(kit.trackGeo(geo), mat);
  mesh.position.set(x, y, z);
  mesh.renderOrder = order;
  g.add(mesh);
  return mesh;
}

/** A framed picture cut from the art atlas (cell col,row; row 0 on top). */
function artPiece(kit: TownKit, g: THREE.Object3D, m: InteriorMats, cell: [number, number], w: number, h: number, x: number, y: number, z: number, face: '-z' | '-x'): void {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) + cell[0]) / 2, (uv.getY(i) + 1 - cell[1]) / 2);
  }
  if (face === '-x') geo.rotateY(Math.PI / 2);
  const mesh = new THREE.Mesh(kit.trackGeo(geo), m.art);
  const off = face === '-z' ? [0, 0, 0.019] : [0.019, 0, 0];
  mesh.position.set(x + off[0], y, z + off[2]);
  g.add(mesh);
  const fw = face === '-z' ? w + 0.08 : 0.03;
  const fd = face === '-z' ? 0.03 : w + 0.08;
  kit.addBox(g, fw, h + 0.08, fd, x, y, z, m.frame, false, false);
}

// ---------------------------------------------------------------------------
// Furniture
// ---------------------------------------------------------------------------

/** Kind -> builder. Add new furniture here and reference its kind from a spec. */
const FURNITURE: Record<string, Furniture> = {
  fridge(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.appliance);
    // Door seam and handles on the camera-facing (+Z) face
    kit.addBox(fallback, w * 0.96, 0.025, 0.02, cx, p.h * 0.66, p.maxZ + 0.01, m.castIron, false, false);
    for (const hy of [p.h * 0.8, p.h * 0.5]) kit.addBox(fallback, 0.03, 0.28, 0.03, p.maxX - 0.1, hy, p.maxZ + 0.03, m.castIron, false, false);
    // Rounded rubber feet and a coil of dust behind: just the top-edge trim
    kit.addBox(fallback, w + 0.02, 0.03, d + 0.02, cx, p.h + 0.015, cz, m.appliance, false, false);
    // Magnets and a shopping list
    kit.addBox(fallback, 0.16, 0.2, 0.005, cx - 0.1, p.h * 0.84, p.maxZ + 0.016, m.counterTop, false, false);
    kit.addBox(fallback, 0.035, 0.035, 0.012, cx - 0.1, p.h * 0.84 + 0.1, p.maxZ + 0.02, m.upholstery, false, false);
    kit.addBox(fallback, 0.12, 0.12, 0.005, cx + 0.12, p.h * 0.78, p.maxZ + 0.016, m.slicker, false, false);
    // A cat-food-shaped gap on top: tins and a jar of buttons
    kit.addCyl(fallback, 0.045, 0.045, 0.1, cx - 0.15, p.h + 0.08, cz, m.counterTop, 8, false);
    kit.addCyl(fallback, 0.06, 0.06, 0.16, cx + 0.12, p.h + 0.11, cz, m.wood, 8, false);
    void loadInteriorModel(kit, 'interior_fridge').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 0.7, p.h / 1.7, d / 0.7);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  counter(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const isPolice = p.id.startsWith('police-');
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h - 0.05, d, cx, (p.h - 0.05) / 2, cz, m.wood);
    kit.addBox(fallback, w + 0.04, 0.05, d + 0.04, cx, p.h - 0.025, cz, m.counterTop, false);
    // Toe-kick shadow and cabinet door panels with knobs
    kit.addBox(fallback, w, 0.1, 0.02, cx, 0.05, p.maxZ - 0.01, m.darkWood, false, false);
    for (let x = p.minX + 0.55; x < p.maxX - 0.2; x += 0.55) {
      kit.addBox(fallback, 0.015, p.h - 0.25, 0.02, x, (p.h - 0.05) / 2 + 0.04, p.maxZ + 0.01, m.darkWood, false, false);
      kit.addBox(fallback, 0.03, 0.03, 0.03, x - 0.07, p.h - 0.2, p.maxZ + 0.025, m.castIron, false, false);
      kit.addBox(fallback, 0.03, 0.03, 0.03, x + 0.07, p.h - 0.2, p.maxZ + 0.025, m.castIron, false, false);
    }
    // Sink beneath the window: basin, tap and a draining board
    const sx = p.minX + 0.55;
    kit.addBox(fallback, 0.55, 0.03, 0.34, sx, p.h + 0.005, cz - 0.02, m.castIron, false, false);
    kit.addBox(fallback, 0.04, 0.24, 0.04, sx, p.h + 0.12, p.minZ + 0.08, m.appliance, false, false);
    kit.addBox(fallback, 0.04, 0.04, 0.14, sx, p.h + 0.23, p.minZ + 0.14, m.appliance, false, false);
    // Dish rack with plates, a bread bin and a pair of mugs on the right-hand end
    kit.addBox(fallback, 0.42, 0.04, 0.26, p.maxX - 0.3, p.h + 0.02, cz - 0.05, m.darkWood, false, false);
    for (let i = 0; i < 4; i++) kit.addBox(fallback, 0.012, 0.2, 0.2, p.maxX - 0.46 + i * 0.1, p.h + 0.14, cz - 0.05, m.counterTop, false, false);
    kit.addBox(fallback, 0.3, 0.17, 0.2, p.minX + 1.1, p.h + 0.085, p.minZ + 0.14, m.slicker, false, false);
    for (const mx of [p.maxX - 0.08, p.maxX - 0.18]) kit.addCyl(fallback, 0.035, 0.032, 0.08, mx, p.h + 0.04, p.maxZ - 0.1, m.upholstery, 8, false);
    // Keep upper wall utensil rail and upper cabinets on g for non-police counters
    const wallHost = isPolice ? fallback : g;
    const railX = p.minX + 0.9;
    kit.addBox(wallHost, 0.9, 0.025, 0.04, railX, 1.62, p.minZ + 0.06, m.castIron, false, false);
    for (let i = 0; i < 3; i++) {
      const px = railX - 0.3 + i * 0.3;
      kit.addBox(wallHost, 0.012, 0.1, 0.012, px, 1.56, p.minZ + 0.06, m.castIron, false, false);
      kit.addCyl(wallHost, 0.075, 0.065, 0.1 + i * 0.03, px, 1.44 - i * 0.015, p.minZ + 0.1, i === 1 ? m.counterTop : m.castIron, 10, false);
    }
    // Upper cabinets sit right of the window, over the door
    kit.addBox(wallHost, 1.15, 0.62, 0.34, p.maxX - 0.6, 1.85, p.minZ + 0.17, m.wood);
    kit.addBox(wallHost, 0.015, 0.5, 0.02, p.maxX - 0.6, 1.85, p.minZ + 0.35, m.darkWood, false, false);
    for (const kx of [p.maxX - 0.66, p.maxX - 0.54]) kit.addBox(wallHost, 0.03, 0.06, 0.03, kx, 1.7, p.minZ + 0.37, m.castIron, false, false);
    // Hanging tea towel on the cabinet door
    kit.addBox(wallHost, 0.2, 0.3, 0.01, p.maxX - 0.22, 1.62, p.minZ + 0.36, m.gingham, false, false);

    if (isPolice) {
      void loadInteriorModel(kit, 'interior_police_counter').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set(cx, 0, cz);
        obj.scale.set(w / 4.4, p.h / 0.88, d / 0.85);
        swapPartMat(obj, 'lamp_glow', m.bankerGlass);
        g.add(obj);
        fallback.removeFromParent();
      });
    } else {
      void loadInteriorModel(kit, 'interior_sink_cabinet').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set(cx, 0, cz);
        obj.scale.set(w / 2.15, p.h / 0.9, d / 0.65);
        g.add(obj);
        fallback.removeFromParent();
      });
    }
  },

  stove(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.castIron);
    // Hob plate, door with a handle on the camera-facing +X face, ash drawer
    kit.addBox(fallback, w * 0.92, 0.03, d * 0.92, cx, p.h + 0.015, cz, m.darkWood, false, false);
    kit.addBox(fallback, 0.03, p.h * 0.5, d * 0.6, p.maxX + 0.015, p.h * 0.55, cz, m.darkWood, false, false);
    kit.addBox(fallback, 0.04, 0.04, 0.16, p.maxX + 0.04, p.h * 0.6, cz, m.appliance, false, false);
    kit.addBox(fallback, 0.03, 0.09, d * 0.7, p.maxX + 0.015, p.h * 0.16, cz, m.darkWood, false, false);
    // Stovepipe up the wall with a heat-shield collar
    kit.addCyl(fallback, 0.07, 0.07, 3.0, p.minX + 0.2, p.h + 1.5, cz, m.castIron, 10, false);
    kit.addCyl(fallback, 0.12, 0.12, 0.05, p.minX + 0.2, p.h + 0.9, cz, m.castIron, 10, false);
    // Kettle on the hob: body, lid knob, spout and handle
    const kx = cx + 0.04;
    kit.addCyl(fallback, 0.085, 0.1, 0.16, kx, p.h + 0.11, cz, m.appliance, 12, false);
    kit.addCyl(fallback, 0.045, 0.085, 0.04, kx, p.h + 0.21, cz, m.appliance, 12, false);
    kit.addBox(fallback, 0.03, 0.03, 0.03, kx, p.h + 0.24, cz, m.castIron, false, false);
    kit.addBox(fallback, 0.1, 0.025, 0.03, kx + 0.12, p.h + 0.15, cz, m.appliance, false, false);
    kit.addBox(fallback, 0.02, 0.02, 0.2, kx, p.h + 0.27, cz, m.castIron, false, false);
    void loadInteriorModel(kit, 'interior_wood_stove').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 0.62, p.h / 0.85, d / 0.72);
      swapPartMat(obj, 'ember_glow', m.emberGlow);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  woodbox(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    // Slatted crate, stacked birch logs standing in it
    kit.addBox(fallback, w, p.h * 0.6, d, cx, p.h * 0.3, cz, m.wood, false);
    kit.addBox(fallback, w * 0.92, 0.03, d * 0.92, cx, p.h * 0.6 + 0.01, cz, m.darkWood, false, false);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) {
        kit.addCyl(fallback, 0.055, 0.055, 0.34 + (i % 2) * 0.05, p.minX + 0.12 + j * 0.15, p.h * 0.6 + 0.17, p.minZ + 0.14 + i * 0.2, i % 2 ? m.counterTop : m.wood, 7, false);
      }
    }
    void loadInteriorModel(kit, 'interior_woodbox').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 0.5, 1, d / 0.9);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  bucket(kit, g, p, m) {
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addCyl(fallback, 0.17, 0.13, p.h, cx, p.h / 2, cz, m.castIron, 12);
    // Water level catching the lamp
    kit.addCyl(fallback, 0.155, 0.155, 0.01, cx, p.h - 0.07, cz, kit.mats.darkGlass, 12, false);
    kit.addBox(fallback, 0.34, 0.015, 0.015, cx, p.h + 0.12, cz, m.castIron, false, false);
    void loadInteriorModel(kit, 'interior_bucket').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(1, p.h / 0.3, 1);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  bookshelf(kit, g, p, m) {
    const d = p.maxZ - p.minZ;
    const cz = (p.minZ + p.maxZ) / 2;
    const depth = p.maxX - p.minX;
    const isPolice = p.id === 'police-bookshelf';
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, 0.04, p.h, d, p.minX + 0.02, p.h / 2, cz, m.darkWood);
    for (const sz of [p.minZ + 0.02, p.maxZ - 0.02]) kit.addBox(fallback, depth, p.h, 0.04, (p.minX + p.maxX) / 2, p.h / 2, sz, m.darkWood);
    const rows = 4;
    for (let r = 0; r <= rows; r++) {
      const y = 0.04 + (r * (p.h - 0.08)) / rows;
      kit.addBox(fallback, depth, 0.03, d, (p.minX + p.maxX) / 2, y, cz, m.wood, false);
      if (r === rows) break;
      // A deterministic row of book spines, with the odd gap and one leaning book
      let z = p.minZ + 0.08;
      let i = r * 3;
      while (z < p.maxZ - 0.12) {
        const bw = 0.05 + ((i * 7) % 4) * 0.015;
        const bh = 0.2 + ((i * 5) % 3) * 0.04;
        if ((i + r) % 7 === 3) {
          z += 0.12;
          i++;
          continue;
        }
        kit.addBox(fallback, depth - 0.1, bh, bw, p.minX + depth / 2, y + 0.015 + bh / 2, z + bw / 2, m.books[i % m.books.length], false, false);
        z += bw + 0.012;
        i++;
      }
    }
    // Knick-knacks on top: a ship in a bottle and a stack of mail
    kit.addBox(fallback, 0.12, 0.05, 0.3, p.minX + 0.2, p.h + 0.025, cz - 0.2, m.darkWood, false, false);
    kit.addCyl(fallback, 0.045, 0.045, 0.16, p.minX + 0.2, p.h + 0.13, cz - 0.2, kit.mats.darkGlass, 8, false);
    kit.addBox(fallback, 0.18, 0.07, 0.24, p.minX + 0.2, p.h + 0.035, cz + 0.28, m.counterTop, false, false);
    if (isPolice) {
      void loadInteriorModel(kit, 'interior_filing_cabinet').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set((p.minX + p.maxX) / 2, 0, cz);
        obj.scale.set(depth / 0.55, p.h / 1.6, d / 2.2);
        g.add(obj);
        fallback.removeFromParent();
      });
    } else {
      void loadInteriorModel(kit, 'interior_bookshelf').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set((p.minX + p.maxX) / 2, 0, cz);
        obj.scale.set(depth / 0.42, p.h / 1.6, d / 1.35);
        g.add(obj);
        fallback.removeFromParent();
      });
    }
  },

  armchair(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.upholstery);
    // Low back against the +Z wall and arms (kept under 0.8 m so it never hides the cat)
    kit.addBox(fallback, w, 0.4, 0.16, cx, p.h + 0.2, p.maxZ - 0.08, m.upholstery);
    for (const ax of [p.minX + 0.07, p.maxX - 0.07]) kit.addBox(fallback, 0.14, 0.18, d - 0.16, ax, p.h + 0.09, cz - 0.08, m.upholstery, false);
    // Seat cushion, a gingham throw over one arm and four turned legs
    kit.addBox(fallback, w - 0.3, 0.07, d - 0.34, cx, p.h + 0.035, cz - 0.06, m.upholstery, false);
    kit.addBox(fallback, 0.16, 0.2, 0.42, p.minX + 0.07, p.h + 0.2, cz - 0.05, m.gingham, false, false);
    for (const lx of [p.minX + 0.06, p.maxX - 0.06]) for (const lz of [p.minZ + 0.06, p.maxZ - 0.06]) kit.addBox(fallback, 0.05, 0.05, 0.05, lx, 0.025, lz, m.darkWood, false, false);
    void loadInteriorModel(kit, 'interior_armchair').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      if (p.against === '-x') {
        obj.rotation.y = Math.PI / 2;
        obj.scale.set(d / 0.88, p.h / 0.45, w / 0.84);
      } else {
        obj.rotation.y = p.against === '+z' ? Math.PI : 0;
        obj.scale.set(w / 0.88, p.h / 0.45, d / 0.84);
      }
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  table(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const isPolice = p.id === 'police-desk';
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, 0.05, d, cx, p.h - 0.025, cz, m.wood);
    // Gingham cloth, draped a little over the edge
    kit.addBox(fallback, w * 0.86, 0.012, d * 0.86, cx, p.h + 0.006, cz, m.gingham, false, false);
    kit.addBox(fallback, w * 0.86, 0.1, 0.01, cx, p.h - 0.08, p.maxZ - 0.055, m.gingham, false, false);
    for (const lx of [p.minX + 0.07, p.maxX - 0.07]) {
      for (const lz of [p.minZ + 0.07, p.maxZ - 0.07]) kit.addBox(fallback, 0.06, p.h - 0.05, 0.06, lx, (p.h - 0.05) / 2, lz, m.darkWood, false);
    }
    // Teapot, a cup, an oil lamp with a tiny flame, and an open newspaper
    kit.addCyl(fallback, 0.09, 0.11, 0.14, cx - 0.1, p.h + 0.08, cz, m.counterTop, 10, false);
    kit.addBox(fallback, 0.04, 0.04, 0.03, cx - 0.2, p.h + 0.12, cz, m.counterTop, false, false);
    kit.addCyl(fallback, 0.04, 0.035, 0.07, cx + 0.2, p.h + 0.045, cz + 0.1, m.counterTop, 8, false);
    kit.addCyl(fallback, 0.05, 0.06, 0.1, cx + 0.38, p.h + 0.06, cz - 0.1, kit.mats.darkGlass, 8, false);
    kit.addCyl(fallback, 0.012, 0.012, 0.05, cx + 0.38, p.h + 0.14, cz - 0.1, m.lampShade, 5, false);
    kit.addBox(fallback, 0.3, 0.008, 0.22, cx - 0.35, p.h + 0.016, cz + 0.16, m.counterTop, false, false);
    // Two low chairs on the camera-facing side, backs on the far side of each seat
    for (const sx of [cx - 0.3, cx + 0.3]) {
      kit.addBox(fallback, 0.4, 0.04, 0.4, sx, 0.45, p.maxZ + 0.32, m.wood, false);
      for (const lx of [sx - 0.17, sx + 0.17]) for (const lz of [p.maxZ + 0.15, p.maxZ + 0.49]) kit.addBox(fallback, 0.04, 0.43, 0.04, lx, 0.215, lz, m.darkWood, false, false);
      kit.addBox(fallback, 0.4, 0.34, 0.04, sx, 0.64, p.maxZ + 0.51, m.wood, false);
      kit.addBox(fallback, 0.3, 0.03, 0.3, sx, 0.485, p.maxZ + 0.32, m.upholstery, false, false);
    }
    if (isPolice) {
      void loadInteriorModel(kit, 'interior_police_desk').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set(cx, 0, cz);
        obj.scale.set(w / 1.6, p.h / 0.76, d / 1.0);
        swapPartMat(obj, 'lamp_glow', m.bankerGlass);
        g.add(obj);
        fallback.removeFromParent();
      });
    } else {
      void loadInteriorModel(kit, 'interior_dining_table').then((model) => {
        if (!model) return;
        const obj = model.clone(true);
        obj.position.set(cx, 0, cz);
        obj.scale.set(w / 1.2, p.h / 0.75, d / 0.84);
        swapPartMat(obj, 'lamp_glow', m.lampShade);
        g.add(obj);
        fallback.removeFromParent();
      });
    }
  },

  rug(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    kit.addBox(g, w, 0.02, d, cx, FLOOR_Y + 0.01, cz, m.rugTrim, false, true);
    kit.addBox(g, w - 0.2, 0.025, d - 0.2, cx, FLOOR_Y + 0.0125, cz, m.rugRed, false, true);
    kit.addBox(g, w - 0.5, 0.03, d - 0.5, cx, FLOOR_Y + 0.015, cz, m.rugTrim, false, true);
    kit.addBox(g, w - 0.62, 0.035, d - 0.62, cx, FLOOR_Y + 0.0175, cz, m.rugRed, false, true);
    // Central diamond and tasselled fringe on the short ends
    kit.addBox(g, 0.5, 0.04, 0.5, cx, FLOOR_Y + 0.02, cz, m.rugTrim, false, true);
    kit.addBox(g, 0.3, 0.045, 0.3, cx, FLOOR_Y + 0.0225, cz, m.rugRed, false, true);
    for (let i = 0; i < 14; i++) {
      const fz = p.minZ + 0.1 + (i * (d - 0.2)) / 13;
      kit.addBox(g, 0.1, 0.012, 0.014, p.minX - 0.05, FLOOR_Y + 0.006, fz, m.rugTrim, false, false);
      kit.addBox(g, 0.1, 0.012, 0.014, p.maxX + 0.05, FLOOR_Y + 0.006, fz, m.rugTrim, false, false);
    }
  },

  lamp(kit, g, p, m) {
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addCyl(fallback, 0.12, 0.14, 0.04, cx, 0.02, cz, m.castIron, 10, false);
    kit.addCyl(fallback, 0.015, 0.015, p.h - 0.2, cx, (p.h - 0.2) / 2, cz, m.castIron, 6, false);
    const shade = new THREE.Mesh(kit.trackGeo(new THREE.CylinderGeometry(0.12, 0.2, 0.26, 12, 1, true)), m.lampShade);
    shade.material.side = THREE.DoubleSide;
    shade.position.set(cx, p.h - 0.08, cz);
    fallback.add(shade);
    // Warm pool on the floor — a lit room, not a light source (no PointLight)
    floorPlane(kit, g, m.glow, 3.4, 3.4, cx + 0.6, FLOOR_Y + 0.02, cz - 0.4, 0, 2);
    // Warm wash climbing the −X wall behind the lamp
    wallPlane(kit, g, m.glow, 2.6, 2.4, p.minX - 0.04, 1.6, cz - 0.2, '-x', 2);
    void loadInteriorModel(kit, 'interior_floor_lamp').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(1, p.h / 1.5, 1);
      swapPartMat(obj, 'shade', m.lampShade);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  'dryer-bank'(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const count = 4;
    const step = w / count;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.wainscot);
    for (let i = 0; i < count; i++) {
      const dx = p.minX + step * (i + 0.5);
      // Recessed circular dryer door (outer ring + glowing amber glass)
      kit.addBox(fallback, step - 0.16, 0.62, 0.05, dx, 0.78, p.maxZ + 0.02, m.castIron, false, false);
      kit.addBox(fallback, step - 0.28, 0.48, 0.03, dx, 0.78, p.maxZ + 0.04, m.lampShade, false, false);
      kit.addBox(fallback, step - 0.12, 0.08, 0.04, dx, p.h - 0.14, p.maxZ + 0.02, m.darkWood, false, false);
    }
    floorPlane(kit, g, m.glow, w * 0.9, 1.6, cx, FLOOR_Y + 0.02, p.maxZ + 0.7, 0, 2);
    void loadInteriorModel(kit, 'interior_dryer').then((model) => {
      if (!model) return;
      for (let i = 0; i < count; i++) {
        const dx = p.minX + step * (i + 0.5);
        const obj = model.clone(true);
        obj.position.set(dx, 0, cz);
        obj.scale.set(step / 1.04, p.h / 1.45, d / 0.9);
        swapPartMat(obj, 'glow_pane', m.lampShade);
        g.add(obj);
      }
      fallback.removeFromParent();
    });
  },

  'washer-bank'(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const count = 4;
    const step = d / count;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.wainscot);
    kit.addBox(fallback, w + 0.04, 0.04, d + 0.04, cx, p.h + 0.01, cz, m.counterTop, false);
    for (let i = 0; i < count; i++) {
      const dz = p.minZ + step * (i + 0.5);
      kit.addBox(fallback, 0.05, 0.46, step - 0.18, p.maxX + 0.02, 0.48, dz, m.castIron, false, false);
      kit.addBox(fallback, 0.03, 0.34, step - 0.3, p.maxX + 0.04, 0.48, dz, kit.mats.darkGlass, false, false);
    }
    void loadInteriorModel(kit, 'interior_washer').then((model) => {
      if (!model) return;
      for (let i = 0; i < count; i++) {
        const dz = p.minZ + step * (i + 0.5);
        const obj = model.clone(true);
        obj.position.set(cx, 0, dz);
        obj.scale.set(w / 0.8, p.h / 0.95, step / 0.8);
        g.add(obj);
      }
      fallback.removeFromParent();
    });
  },

  'folding-table'(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, 0.06, d, cx, p.h - 0.03, cz, m.counterTop);
    for (const lx of [p.minX + 0.08, p.maxX - 0.08]) {
      for (const lz of [p.minZ + 0.08, p.maxZ - 0.08]) {
        kit.addBox(fallback, 0.06, p.h - 0.06, 0.06, lx, (p.h - 0.06) / 2, lz, m.castIron, false);
      }
    }
    // Folded laundry basket on one end
    kit.addBox(fallback, 0.48, 0.24, 0.36, p.minX + 0.36, p.h + 0.12, cz, m.upholstery, false);
    void Promise.all([
      loadInteriorModel(kit, 'interior_folding_table'),
      loadInteriorModel(kit, 'interior_laundry_basket'),
    ]).then(([tableModel, basketModel]) => {
      if (!tableModel) return;
      const obj = tableModel.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 1.8, p.h / 0.82, d / 0.9);
      g.add(obj);
      if (basketModel) {
        const basket = basketModel.clone(true);
        basket.position.set(p.minX + 0.36, p.h, cz);
        g.add(basket);
      }
      fallback.removeFromParent();
    });
  },

  'diner-counter'(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h - 0.06, d - 0.08, cx, (p.h - 0.06) / 2, cz, m.rugRed);
    kit.addBox(fallback, w + 0.08, 0.06, d + 0.06, cx, p.h - 0.03, cz, m.counterTop);
    // Chrome stools along the +Z side
    for (let i = 0; i < 4; i++) {
      const sx = p.minX + 0.6 + i * ((w - 1.2) / 3);
      kit.addCyl(fallback, 0.04, 0.05, 0.62, sx, 0.31, p.maxZ + 0.38, m.castIron, 8, false);
      kit.addCyl(fallback, 0.17, 0.17, 0.08, sx, 0.66, p.maxZ + 0.38, m.rugRed, 10, false);
    }
    void Promise.all([
      loadInteriorModel(kit, 'interior_diner_counter'),
      loadInteriorModel(kit, 'interior_diner_stool'),
    ]).then(([counterModel, stoolModel]) => {
      if (!counterModel) return;
      const obj = counterModel.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 4.6, p.h / 0.95, d / 0.7);
      g.add(obj);
      if (stoolModel) {
        for (let i = 0; i < 4; i++) {
          const sx = p.minX + 0.6 + i * ((w - 1.2) / 3);
          const s = stoolModel.clone(true);
          s.position.set(sx, 0, p.maxZ + 0.38);
          g.add(s);
        }
      }
      fallback.removeFromParent();
    });
  },

  'diner-booth'(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    // Two vinyl benches facing a central table
    kit.addBox(fallback, w, p.h, 0.42, cx, p.h / 2, p.minZ + 0.21, m.rugRed);
    kit.addBox(fallback, w, p.h + 0.45, 0.12, cx, (p.h + 0.45) / 2, p.minZ + 0.06, m.rugRed);
    kit.addBox(fallback, w, p.h, 0.42, cx, p.h / 2, p.maxZ - 0.21, m.rugRed);
    kit.addBox(fallback, w, p.h + 0.45, 0.12, cx, (p.h + 0.45) / 2, p.maxZ - 0.06, m.rugRed);
    kit.addBox(fallback, w - 0.18, 0.05, 0.52, cx, 0.72, cz, m.counterTop, false);
    kit.addCyl(fallback, 0.05, 0.08, 0.7, cx, 0.35, cz, m.castIron, 8, false);
    void loadInteriorModel(kit, 'interior_diner_booth').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 1.35, p.h / 0.5, d / 1.5);
      g.add(obj);
      fallback.removeFromParent();
    });
  },

  jukebox(kit, g, p, m) {
    const w = p.maxX - p.minX;
    const d = p.maxZ - p.minZ;
    const cx = (p.minX + p.maxX) / 2;
    const cz = (p.minZ + p.maxZ) / 2;
    const fallback = new THREE.Group();
    g.add(fallback);
    kit.markDynamic(fallback);
    kit.addBox(fallback, w, p.h, d, cx, p.h / 2, cz, m.darkWood);
    kit.addBox(fallback, 0.04, p.h - 0.35, d - 0.18, p.maxX + 0.02, p.h / 2 + 0.05, cz, m.lampShade, false, false);
    floorPlane(kit, g, m.glow, 1.8, 1.8, p.maxX + 0.5, FLOOR_Y + 0.02, cz, 0, 2);
    void loadInteriorModel(kit, 'interior_jukebox').then((model) => {
      if (!model) return;
      const obj = model.clone(true);
      obj.position.set(cx, 0, cz);
      obj.scale.set(w / 0.7, p.h / 1.55, d / 1.0);
      swapPartMat(obj, 'neon_glow', m.lampShade);
      g.add(obj);
      fallback.removeFromParent();
    });
  },
};

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

interface WindowHooks {
  rain: THREE.MeshBasicMaterial;
  rainTex: THREE.CanvasTexture;
}

/** Dress the inside of a window on a far wall (only -Z is used so far). */
function buildInnerWindow(kit: TownKit, g: THREE.Object3D, m: InteriorMats, r: ReturnType<typeof innerRect>, win: InteriorWindow, plant: boolean): void {
  if (win.face !== '-z') throw new Error(`Inner windows on ${win.face} walls are not supported yet`);
  const z0 = r.minZ + 0.04;
  const { at: x, y, w, h } = win;
  const trim = kit.mats.trimWhite;

  // The view out, then rain on the glass in front of it
  wallPlane(kit, g, m.night, w, h, x, y, z0 + 0.004, '-z', 1);
  wallPlane(kit, g, m.rain, w, h, x, y, z0 + 0.009, '-z', 2);
  // Frame, glazing bars, sill and apron
  const ft = 0.07;
  kit.addBox(g, w + ft * 2, ft, 0.08, x, y + h / 2 + ft / 2, z0 + 0.04, trim, false, false);
  kit.addBox(g, w + ft * 2, ft, 0.08, x, y - h / 2 - ft / 2, z0 + 0.04, trim, false, false);
  for (const sx of [x - w / 2 - ft / 2, x + w / 2 + ft / 2]) kit.addBox(g, ft, h, 0.08, sx, y, z0 + 0.04, trim, false, false);
  kit.addBox(g, 0.035, h, 0.05, x, y, z0 + 0.03, trim, false, false);
  kit.addBox(g, w, 0.035, 0.05, x, y + 0.1, z0 + 0.03, trim, false, false);
  kit.addBox(g, w + 0.24, 0.05, 0.16, x, y - h / 2 - ft - 0.025, z0 + 0.09, trim, false, false);
  kit.addBox(g, w + 0.1, 0.18, 0.03, x, y - h / 2 - ft - 0.14, z0 + 0.02, trim, false, false);
  // Curtains on a rod, tied back to the sides
  const rodY = y + h / 2 + 0.3;
  kit.addBox(g, w + 0.95, 0.03, 0.03, x, rodY, z0 + 0.1, m.darkWood, false, false);
  for (const sx of [x - w / 2 - 0.55, x + w / 2 + 0.55]) kit.addBox(g, 0.06, 0.06, 0.06, sx, rodY, z0 + 0.1, m.darkWood, false, false);
  for (const side of [-1, 1]) {
    const cx = x + side * (w / 2 + 0.17);
    kit.addBox(g, 0.3, h + 0.5, 0.06, cx, y + 0.02, z0 + 0.11, m.gingham, false, false);
    // Tie-back band
    kit.addBox(g, 0.32, 0.04, 0.08, cx, y - 0.2, z0 + 0.11, m.upholstery, false, false);
  }
  // A cool patch of window light thrown across the boards
  floorPlane(kit, g, m.windowLight, w * 1.12, h * 1.35, x, FLOOR_Y + 0.012, r.minZ + 0.04 + h * 0.62, 0, 2);
  // Potted plant on the sill
  if (plant) {
    const sy = y - h / 2 - ft;
    kit.addCyl(g, 0.065, 0.05, 0.11, x + 0.25, sy + 0.055, z0 + 0.1, kit.mats.terracotta, 8, false);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      kit.addCyl(g, 0.0, 0.05, 0.24, x + 0.25 + Math.sin(a) * 0.05, sy + 0.2, z0 + 0.1 + Math.cos(a) * 0.05, kit.mats.bush, 5, false);
    }
  }
}

// ---------------------------------------------------------------------------
// Life: steam, dust motes and a drip ring (instanced, allocation-free)
// ---------------------------------------------------------------------------

const STEAM = 6;
const MOTES = 14;
const FX_COUNT = STEAM + MOTES + 1;
const _fx = new THREE.Object3D();
const _fxCol = new THREE.Color();
const BILLBOARD = new THREE.Euler(-0.6155, Math.PI / 4, 0, 'YXZ');
const FLAT = new THREE.Euler(-Math.PI / 2, 0, 0);

interface FxAnchors {
  steam: THREE.Vector3 | null;
  ring: THREE.Vector3 | null;
  motes: { minX: number; maxX: number; minZ: number; maxZ: number };
}

function buildLife(kit: TownKit, g: THREE.Object3D, m: InteriorMats, a: FxAnchors, hooks: WindowHooks): void {
  const pool = kit.trackInstanced(new THREE.InstancedMesh(kit.trackGeo(new THREE.PlaneGeometry(1, 1)), m.fx, FX_COUNT));
  pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pool.frustumCulled = false;
  pool.renderOrder = 3;
  for (let i = 0; i < FX_COUNT; i++) {
    if (i < STEAM) _fxCol.setRGB(0.55, 0.58, 0.66);
    else if (i < STEAM + MOTES) _fxCol.setRGB(1, 0.82, 0.55);
    else _fxCol.setRGB(0.55, 0.72, 1);
    pool.setColorAt(i, _fxCol);
  }
  if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
  g.add(pool);

  // Deterministic mote seeds
  const rng = mulberry32(99);
  const seeds = Array.from({ length: MOTES }, () => ({ x: rng(), y: rng(), z: rng(), p: rng() * 6.28 }));
  const mb = a.motes;
  let lastRain = -1;

  kit.onUpdate((st, time) => {
    // Rain on the glass tracks the storm; scrolling is just a UV offset (no allocation)
    const rain = Math.min(0.85, st.rainIntensity * 1.1);
    if (rain !== lastRain) {
      hooks.rain.opacity = rain;
      lastRain = rain;
    }
    hooks.rainTex.offset.y = (-time * 0.05) % 1;
    if (!g.visible) return;

    // Kettle steam
    for (let i = 0; i < STEAM; i++) {
      if (!a.steam) {
        _fx.scale.setScalar(0);
      } else {
        const life = (time * 0.32 + i / STEAM) % 1;
        _fx.position.set(a.steam.x + Math.sin(time * 1.2 + i * 2.1) * 0.05 * life, a.steam.y + life * 0.85, a.steam.z + Math.cos(time * 0.9 + i) * 0.04 * life);
        _fx.scale.setScalar(Math.sin(life * Math.PI) * (0.1 + life * 0.3));
      }
      _fx.rotation.copy(BILLBOARD);
      _fx.updateMatrix();
      pool.setMatrixAt(i, _fx.matrix);
    }
    // Dust motes drifting through the lamplight
    for (let i = 0; i < MOTES; i++) {
      const s = seeds[i];
      const rise = (time * 0.025 + s.y) % 1;
      _fx.position.set(
        mb.minX + s.x * (mb.maxX - mb.minX) + Math.sin(time * 0.4 + s.p) * 0.25,
        0.35 + rise * 2.2,
        mb.minZ + s.z * (mb.maxZ - mb.minZ) + Math.cos(time * 0.33 + s.p) * 0.2
      );
      _fx.scale.setScalar(0.03 + 0.022 * Math.sin(time * 1.7 + s.p) * Math.sin(rise * Math.PI));
      _fx.rotation.copy(BILLBOARD);
      _fx.updateMatrix();
      pool.setMatrixAt(STEAM + i, _fx.matrix);
    }
    // Drip ring in the bucket, only while it rains
    if (a.ring && st.rainIntensity > 0.1) {
      const t = (time * 0.85) % 1;
      _fx.position.copy(a.ring);
      _fx.scale.setScalar(0.04 + t * 0.26 * (1 - t * 0.4));
      _fx.rotation.copy(FLAT);
    } else {
      _fx.scale.setScalar(0);
      if (a.ring) _fx.position.copy(a.ring);
      _fx.rotation.copy(FLAT);
    }
    _fx.updateMatrix();
    pool.setMatrixAt(STEAM + MOTES, _fx.matrix);
    pool.instanceMatrix.needsUpdate = true;
  });
}

// ---------------------------------------------------------------------------
// Room
// ---------------------------------------------------------------------------

/** Builds surfaces, windows, furniture, grounding and life for an interior spec into `contents`. */
export function buildInterior(kit: TownKit, spec: InteriorSpec, contents: THREE.Object3D): void {
  const m = interiorMats(kit);
  const r = innerRect(spec);
  const H = spec.f.height;
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const t = 0.04;

  // ---- Layer 1: surfaces ----
  // Floor (explicit tile: addPlane ignores material userData)
  kit.addPlane(contents, w, d, cx, FLOOR_Y, cz, m.floor, 1.2);
  // Lining on the inner faces of the far (−Z, −X) walls: these are the room's backdrop
  kit.addBox(contents, w, H - 0.2, t, cx, 0.2 + (H - 0.2) / 2, r.minZ + t / 2, m.wallpaper, false, true);
  kit.addBox(contents, t, H - 0.2, d, r.minX + t / 2, 0.2 + (H - 0.2) / 2, cz, m.wallpaper, false, true);
  // Beadboard wainscot, chair rail, baseboard and crown moulding
  for (const [bw, bd, bx, bz] of [
    [w, t * 1.6, cx, r.minZ + t * 0.8],
    [t * 1.6, d, r.minX + t * 0.8, cz],
  ] as [number, number, number, number][]) {
    const alongX = bw > bd;
    kit.addBox(contents, bw, 1.0, bd, bx, 0.5, bz, m.wainscot, false, true);
    kit.addBox(contents, bw + (alongX ? 0 : 0.03), 0.06, bd + (alongX ? 0.03 : 0), bx, 1.03, bz, m.wood, false, false);
    kit.addBox(contents, bw + (alongX ? 0 : 0.03), 0.12, bd + (alongX ? 0.03 : 0), bx, 0.06, bz, m.wood, false, false);
    kit.addBox(contents, bw + (alongX ? 0 : 0.06), 0.14, bd + (alongX ? 0.06 : 0), bx, H - 0.27, bz, m.wood, false, false);
  }
  // Corner post where the two walls meet
  kit.addBox(contents, 0.07, H - 0.2, 0.07, r.minX + 0.035, 0.2 + (H - 0.2) / 2, r.minZ + 0.035, m.wood, false, false);

  // ---- Layer 2: windows ----
  const hooks: WindowHooks = { rain: m.rain, rainTex: m.rainTex };
  (spec.windows ?? []).forEach((win, i) => buildInnerWindow(kit, contents, m, r, win, i === (spec.windows?.length ?? 1) - 1));

  // Wall art: a seascape and two portraits above the windows, a clock and calendar on the −X wall
  artPiece(kit, contents, m, [0, 0], 0.62, 0.46, r.minX + 1.0, 3.2, r.minZ + t, '-z');
  artPiece(kit, contents, m, [1, 0], 0.34, 0.42, r.minX + 2.0, 3.15, r.minZ + t, '-z');
  artPiece(kit, contents, m, [1, 0], 0.34, 0.42, r.minX + 3.05, 3.2, r.minZ + t, '-z');
  artPiece(kit, contents, m, [0, 1], 0.52, 0.52, r.minX + t, 2.7, r.minZ + 2.2, '-x');
  artPiece(kit, contents, m, [1, 1], 0.3, 0.3, r.minX + t, 2.35, r.minZ + 0.7, '-x');
  artPiece(kit, contents, m, [0, 0], 0.5, 0.36, r.minX + t, 2.55, r.minZ + 3.4, '-x');

  // Coat rail on the −X wall: a yellow slicker and a wool coat, boots below
  const rx = r.minX + t;
  kit.addBox(contents, 0.06, 0.05, 1.0, rx + 0.03, 1.78, r.minZ + 1.45, m.darkWood, false, false);
  for (const hz of [1.1, 1.45, 1.8]) kit.addBox(contents, 0.08, 0.04, 0.04, rx + 0.06, 1.74, r.minZ + hz, m.castIron, false, false);
  kit.addBox(contents, 0.1, 1.05, 0.42, rx + 0.1, 1.2, r.minZ + 1.15, m.slicker, false, true);
  kit.addBox(contents, 0.12, 0.12, 0.2, rx + 0.1, 1.72, r.minZ + 1.15, m.slicker, false, false);
  kit.addBox(contents, 0.1, 0.85, 0.4, rx + 0.1, 1.28, r.minZ + 1.72, m.frame, false, true);
  for (const bz of [0.86, 1.02]) {
    kit.addBox(contents, 0.13, 0.26, 0.3, rx + 0.28, 0.16, r.minZ + bz + 0.3, m.castIron, false, false);
    kit.addBox(contents, 0.14, 0.03, 0.3, rx + 0.28, 0.04, r.minZ + bz + 0.3, m.darkWood, false, false);
  }

  // Soft ambient glow so the room reads as lit while the roof is hidden
  floorPlane(kit, contents, m.glow, w * 1.4, d * 1.4, cx, FLOOR_Y + 0.015, cz, 0, 2);

  // ---- Layer 3: furniture ----
  for (const p of spec.props) {
    const build = FURNITURE[p.kind];
    if (!build) throw new Error(`Unknown furniture kind "${p.kind}" in interior ${spec.buildingId}`);
    build(kit, contents, p, m);
  }

  // ---- Layer 4: grounding ----
  // Contact shadow under every piece of furniture, and soft shade along the far walls
  for (const p of spec.props) {
    if (p.kind === 'rug' || p.kind === 'lamp') continue;
    const sw = p.maxX - p.minX;
    const sd = p.maxZ - p.minZ;
    floorPlane(kit, contents, m.decal, sw + 0.5, sd + 0.5, (p.minX + p.maxX) / 2 + 0.04, DECAL_Y, (p.minZ + p.maxZ) / 2 + 0.05);
  }
  floorPlane(kit, contents, m.decal, w + 0.4, 0.7, cx, DECAL_Y, r.minZ + 0.2, 0, 1);
  floorPlane(kit, contents, m.decal, 0.7, d + 0.4, r.minX + 0.2, DECAL_Y, cz, 0, 1);
  // Grime and old water stains where the walls meet the (missing) roof
  wallPlane(kit, contents, m.decal, 1.9, 1.5, r.minX + 0.8, H - 0.9, r.minZ + t + 0.003, '-z', 1);
  wallPlane(kit, contents, m.decal, 1.7, 1.4, r.minX + t + 0.003, H - 1.0, r.minZ + 0.9, '-x', 1);
  // The cat's way in: a damp patch under the cellar window and wet paw prints crossing the boards
  for (const gap of spec.gaps) {
    if (gap.face !== '+x') continue;
    const gx = r.maxX - 0.1;
    floorPlane(kit, contents, m.decal, 0.9, 1.15, gx, DECAL_Y + 0.002, gap.at, 0, 1);
    const dir = new THREE.Vector2(-1.45, -0.55).normalize();
    for (let i = 0; i < 6; i++) {
      const px = gx - 0.35 - i * 0.34;
      const pz = gap.at - 0.1 - i * 0.13 + (i % 2 ? 0.07 : -0.07);
      const yaw = Math.atan2(dir.x, dir.y);
      floorPlane(kit, contents, m.decal, 0.1, 0.085, px, DECAL_Y + 0.004, pz, yaw, 1);
      for (const [ox, oz] of [
        [-0.04, 0.07],
        [-0.013, 0.09],
        [0.013, 0.09],
        [0.04, 0.07],
      ]) {
        floorPlane(kit, contents, m.decal, 0.04, 0.04, px + ox * Math.cos(yaw) + oz * Math.sin(yaw), DECAL_Y + 0.004, pz - ox * Math.sin(yaw) + oz * Math.cos(yaw), 0, 1);
      }
    }
  }

  // ---- Layer 5: life ----
  const stove = spec.props.find((p) => p.kind === 'stove' || p.kind === 'dryer-bank');
  const bucket = spec.props.find((p) => p.kind === 'bucket');
  const lamp = spec.props.find((p) => p.kind === 'lamp');
  buildLife(
    kit,
    contents,
    m,
    {
      steam: stove ? new THREE.Vector3((stove.minX + stove.maxX) / 2 + 0.17, stove.h + 0.33, (stove.minZ + stove.maxZ) / 2) : null,
      ring: bucket ? new THREE.Vector3((bucket.minX + bucket.maxX) / 2, bucket.h - 0.055, (bucket.minZ + bucket.maxZ) / 2) : null,
      motes: lamp
        ? { minX: lamp.minX, maxX: lamp.minX + 2.2, minZ: lamp.minZ - 2.2, maxZ: lamp.maxZ }
        : { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ },
    },
    hooks
  );
}
