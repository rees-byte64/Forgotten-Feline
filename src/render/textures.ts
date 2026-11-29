import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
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

export interface ProceduralTextureSet {
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  clapboardBlueMap: THREE.CanvasTexture;
  clapboardSageMap: THREE.CanvasTexture;
  weatheredWoodMap: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  gravelMap: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  awningStripeMap: THREE.CanvasTexture;
  shingleRoofMap: THREE.CanvasTexture;
  shopWindowMap: THREE.CanvasTexture;
  warmWindowMap: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates 100% procedural CanvasTextures matching the rain-soaked
 * Nova Scotia harbour aesthetic (weathered brick, blue clapboard, wet asphalt,
 * red/white striped awning, glowing shop shelves, warm cottage panes).
 */
export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const textures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // 1. Weathered Red Brick + Bump
  const [brickC, brickCtx] = createCanvas(256, 256);
  const [brickBC, brickBCtx] = createCanvas(256, 256);
  brickCtx.fillStyle = '#3a2b27'; // dark wet mortar
  brickCtx.fillRect(0, 0, 256, 256);
  brickBCtx.fillStyle = '#303030';
  brickBCtx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;
  const brickPalette = ['#7d3c2e', '#6f3227', '#894534', '#632d23', '#77392c'];
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw / 2);
    for (let c = -1; c <= cols; c++) {
      const bx = c * cw + offset + 3;
      const by = r * rh + 3;
      const bw = cw - 5;
      const bh = rh - 5;
      const seed = (r * 13 + (c + 2) * 7) % brickPalette.length;
      brickCtx.fillStyle = brickPalette[seed];
      brickCtx.fillRect(bx, by, bw, bh);
      // subtle damp patina at bottom of each brick
      brickCtx.fillStyle = 'rgba(20, 14, 18, 0.22)';
      brickCtx.fillRect(bx, by + bh * 0.65, bw, bh * 0.35);

      brickBCtx.fillStyle = '#d4d4d4';
      brickBCtx.fillRect(bx, by, bw, bh);
    }
  }
  const brickMap = track(finalizeTexture(brickC, 3, 2, maxAnisotropy, true));
  const brickBump = track(finalizeTexture(brickBC, 3, 2, maxAnisotropy, false));

  // 2. Blue Clapboard Siding (Blue House)
  const makeClapboard = (base: string, shadow: string, highlight: string) => {
    const [c, ctx] = createCanvas(256, 256);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    const planks = 10;
    const ph = 256 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const grad = ctx.createLinearGradient(0, y, 0, y + ph);
      grad.addColorStop(0, highlight);
      grad.addColorStop(0.25, base);
      grad.addColorStop(0.86, shadow);
      grad.addColorStop(1, '#121c29');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, 256, ph);
      // subtle wood grain streaks
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y + ph * 0.4, 256, 1.5);
    }
    return track(finalizeTexture(c, 3, 2, maxAnisotropy, true));
  };
  const clapboardBlueMap = makeClapboard('#35567b', '#274261', '#446b94');
  const clapboardSageMap = makeClapboard('#495c5b', '#364647', '#596f6d');

  // 3. Weathered Grey Garage Planks
  const [woodC, woodCtx] = createCanvas(256, 256);
  woodCtx.fillStyle = '#4e545b';
  woodCtx.fillRect(0, 0, 256, 256);
  const plankCols = 8;
  const pw = 256 / plankCols;
  for (let i = 0; i < plankCols; i++) {
    const shade = 68 + ((i * 19) % 24);
    woodCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    woodCtx.fillRect(i * pw + 2, 0, pw - 3, 256);
    woodCtx.fillStyle = 'rgba(12, 16, 22, 0.48)';
    woodCtx.fillRect(i * pw, 0, 2, 256);
  }
  const weatheredWoodMap = track(finalizeTexture(woodC, 3, 1, maxAnisotropy, true));

  // 4. Wet Asphalt + Roughness variation (puddles/dampness)
  const [aspC, aspCtx] = createCanvas(256, 256);
  const [aspRC, aspRCtx] = createCanvas(256, 256);
  aspCtx.fillStyle = '#252c38';
  aspCtx.fillRect(0, 0, 256, 256);
  aspRCtx.fillStyle = '#8a8a8a';
  aspRCtx.fillRect(0, 0, 256, 256);

  // Subtle speckles & wet patches
  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const v = 34 + (i % 18);
    aspCtx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 12})`;
    aspCtx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 6; i++) {
    const px = 35 + ((i * 59) % 180);
    const py = 35 + ((i * 83) % 180);
    const rad = 28 + (i % 3) * 14;
    const g = aspRCtx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, '#222222'); // glossy wet patch
    g.addColorStop(1, 'rgba(138,138,138,0)');
    aspRCtx.fillStyle = g;
    aspRCtx.beginPath();
    aspRCtx.arc(px, py, rad, 0, Math.PI * 2);
    aspRCtx.fill();
  }
  const asphaltMap = track(finalizeTexture(aspC, 6, 6, maxAnisotropy, true));
  const asphaltRoughness = track(finalizeTexture(aspRC, 6, 6, maxAnisotropy, false));

  // 5. Damp Gravel Lot
  const [gravC, gravCtx] = createCanvas(256, 256);
  gravCtx.fillStyle = '#333b46';
  gravCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = (i * 47 + (i % 7) * 13) % 256;
    const y = (i * 97 + (i % 5) * 19) % 256;
    const g = 45 + (i % 34);
    gravCtx.fillStyle = `rgb(${g}, ${g + 4}, ${g + 9})`;
    gravCtx.fillRect(x, y, 3, 2);
  }
  const gravelMap = track(finalizeTexture(gravC, 5, 5, maxAnisotropy, true));

  // 6. Twilight Coastal Grass
  const [grassC, grassCtx] = createCanvas(256, 256);
  grassCtx.fillStyle = '#2c3d35';
  grassCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    const x = (i * 53) % 256;
    const y = (i * 113) % 256;
    grassCtx.fillStyle = i % 3 === 0 ? '#394f40' : '#23312c';
    grassCtx.fillRect(x, y, 3, 5);
  }
  const grassMap = track(finalizeTexture(grassC, 4, 4, maxAnisotropy, true));

  // 7. Red & Cream Striped Storefront Awning
  const [awnC, awnCtx] = createCanvas(256, 128);
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    awnCtx.fillStyle = i % 2 === 0 ? '#9c3234' : '#d6cab8';
    awnCtx.fillRect(i * sw, 0, sw, 128);
  }
  // Rain weathering fade near bottom edge
  const awnGrad = awnCtx.createLinearGradient(0, 0, 0, 128);
  awnGrad.addColorStop(0, 'rgba(18, 22, 32, 0.25)');
  awnGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
  awnGrad.addColorStop(1, 'rgba(15, 20, 28, 0.35)');
  awnCtx.fillStyle = awnGrad;
  awnCtx.fillRect(0, 0, 256, 128);
  const awningStripeMap = track(finalizeTexture(awnC, 2, 1, maxAnisotropy, true));

  // 8. Shingle Roof
  const [roofC, roofCtx] = createCanvas(256, 256);
  roofCtx.fillStyle = '#252c36';
  roofCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 12; r++) {
    const y = (r * 256) / 12;
    roofCtx.fillStyle = r % 2 === 0 ? '#2c3440' : '#232a34';
    roofCtx.fillRect(0, y, 256, 256 / 12 - 2);
    roofCtx.fillStyle = '#151a22';
    roofCtx.fillRect(0, y + 256 / 12 - 2, 256, 2);
  }
  const shingleRoofMap = track(finalizeTexture(roofC, 3, 3, maxAnisotropy, true));

  // 9. Warm Glowing Corner Store Window with Shelves
  const [shopC, shopCtx] = createCanvas(256, 192);
  const shopGrad = shopCtx.createLinearGradient(0, 0, 0, 192);
  shopGrad.addColorStop(0, '#ffcf7d');
  shopGrad.addColorStop(0.55, '#f29e4c');
  shopGrad.addColorStop(1, '#c56b2e');
  shopCtx.fillStyle = shopGrad;
  shopCtx.fillRect(0, 0, 256, 192);
  // Shelf silhouettes & jars
  shopCtx.fillStyle = '#5c331c';
  for (let s = 1; s <= 3; s++) {
    const sy = s * 44;
    shopCtx.fillRect(8, sy, 240, 6);
    for (let j = 0; j < 9; j++) {
      const jx = 18 + j * 25;
      const jh = 16 + ((j * 7 + s * 5) % 14);
      shopCtx.fillStyle = j % 2 === 0 ? '#8c3b28' : '#735032';
      shopCtx.fillRect(jx, sy - jh, 14, jh);
    }
    shopCtx.fillStyle = '#5c331c';
  }
  // White window mullions
  shopCtx.strokeStyle = '#d5c9b8';
  shopCtx.lineWidth = 8;
  shopCtx.strokeRect(4, 4, 248, 184);
  shopCtx.beginPath();
  shopCtx.moveTo(86, 4);
  shopCtx.lineTo(86, 188);
  shopCtx.moveTo(170, 4);
  shopCtx.lineTo(170, 188);
  shopCtx.moveTo(4, 96);
  shopCtx.lineTo(252, 96);
  shopCtx.stroke();
  const shopWindowMap = track(finalizeTexture(shopC, 1, 1, maxAnisotropy, true));

  // 10. Warm Cottage Window (Blue House / Garage Transom)
  const [winC, winCtx] = createCanvas(128, 128);
  const wg = winCtx.createRadialGradient(64, 72, 10, 64, 64, 76);
  wg.addColorStop(0, '#ffe19e');
  wg.addColorStop(0.6, '#f0a650');
  wg.addColorStop(1, '#9c5a29');
  winCtx.fillStyle = wg;
  winCtx.fillRect(0, 0, 128, 128);
  winCtx.strokeStyle = '#d9d3c7';
  winCtx.lineWidth = 8;
  winCtx.strokeRect(4, 4, 120, 120);
  winCtx.lineWidth = 5;
  winCtx.beginPath();
  winCtx.moveTo(64, 4);
  winCtx.lineTo(64, 124);
  winCtx.moveTo(4, 64);
  winCtx.lineTo(124, 64);
  winCtx.stroke();
  const warmWindowMap = track(finalizeTexture(winC, 1, 1, maxAnisotropy, true));

  // 11. Soft Radial Contact Shadow Disc
  const [shadC, shadCtx] = createCanvas(128, 128);
  const sg = shadCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sg.addColorStop(0, 'rgba(6, 10, 18, 0.72)');
  sg.addColorStop(0.55, 'rgba(6, 10, 18, 0.35)');
  sg.addColorStop(1, 'rgba(6, 10, 18, 0)');
  shadCtx.fillStyle = sg;
  shadCtx.fillRect(0, 0, 128, 128);
  const contactShadowTex = track(finalizeTexture(shadC, 1, 1, 1, true));
  contactShadowTex.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowTex.wrapT = THREE.ClampToEdgeWrapping;

  return {
    brickMap,
    brickBump,
    clapboardBlueMap,
    clapboardSageMap,
    weatheredWoodMap,
    asphaltMap,
    asphaltRoughness,
    gravelMap,
    grassMap,
    awningStripeMap,
    shingleRoofMap,
    shopWindowMap,
    warmWindowMap,
    contactShadowTex,
    dispose: () => {
      for (const t of textures) t.dispose();
    },
  };
}
