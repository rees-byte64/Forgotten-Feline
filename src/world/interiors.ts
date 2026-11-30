import type { BuildingFootprint } from './harbourStreet';
import type { Box3D, CoverZone, InteriorVolume, JumpLink, LandmarkDef, WalkableSurface } from './types';

/**
 * Enterable-interior data model. One `InteriorSpec` per building describes the
 * hollow shell (four walls with cat-only gaps), the props inside, and the
 * gameplay data derived from them. Both the collision world and the renderer
 * read the same spec, so walls, gaps and furniture can never drift apart.
 */

export type Face = '+x' | '-x' | '+z' | '-z';

/** A cat-only opening in a wall. Humans are blocked by the lintel (invariant 5). */
export interface CatGap {
  face: Face;
  /** Centre along the wall: z for ±x faces, x for ±z faces */
  at: number;
  /** Collision width. Keep >= 0.8 so the 0.25 m flood-fill grid fits the 0.22 m cat. */
  width: number;
  /** Underside of the lintel; must exceed CAT_HEIGHT (0.38) */
  lintelY?: number;
}

export interface InteriorProp {
  id: string;
  /** Renderer key into the furniture table */
  kind: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height of the top surface (m) */
  h: number;
  /** Which wall it stands against (renderer orientation) */
  against?: Face;
  /** Gameplay solid? Default true. Visual-only props let the cat walk through. */
  solid?: boolean;
  /** Makes the top a perch: the cat jumps from `floor` to `top` */
  perch?: { label: string; floor: { x: number; z: number }; top: { x: number; z: number } };
}

/** A window in a far (-Z / -X) wall; the renderer dresses its inside (night view, curtains, light patch). */
export interface InteriorWindow {
  face: Face;
  /** Centre along the wall: x for -Z, z for -X */
  at: number;
  /** Centre height */
  y: number;
  w: number;
  h: number;
}

export interface InteriorSpec {
  buildingId: string;
  label: string;
  f: BuildingFootprint;
  wallT: number;
  gaps: CatGap[];
  /** Visual only: windows that exist in the walls (must match the exterior's windows) */
  windows?: InteriorWindow[];
  props: InteriorProp[];
  /** Exposure multiplier inside (indoor cover) */
  shadeFactor: number;
  landmark?: LandmarkDef;
}

export interface WallSlab {
  face: Face;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export const DEFAULT_LINTEL_Y = 0.56;

/** Splits [a, b] around the gaps (each gap is [centre - w/2, centre + w/2]). */
function splitAround(a: number, b: number, gaps: { at: number; width: number }[]): [number, number][] {
  const out: [number, number][] = [];
  let cur = a;
  for (const g of [...gaps].sort((p, q) => p.at - q.at)) {
    const g0 = Math.max(a, g.at - g.width / 2);
    const g1 = Math.min(b, g.at + g.width / 2);
    if (g0 > cur) out.push([cur, g0]);
    cur = Math.max(cur, g1);
  }
  if (cur < b) out.push([cur, b]);
  return out;
}

/** Rectangle of a wall on one face, spanning the whole thickness. */
function wallRect(f: BuildingFootprint, t: number, face: Face, a: number, b: number): WallSlab {
  switch (face) {
    case '-z':
      return { face, minX: a, maxX: b, minZ: f.minZ, maxZ: f.minZ + t };
    case '+z':
      return { face, minX: a, maxX: b, minZ: f.maxZ - t, maxZ: f.maxZ };
    case '-x':
      return { face, minX: f.minX, maxX: f.minX + t, minZ: a, maxZ: b };
    case '+x':
      return { face, minX: f.maxX - t, maxX: f.maxX, minZ: a, maxZ: b };
  }
}

function faceSpan(f: BuildingFootprint, t: number, face: Face): [number, number] {
  // ±z walls run the full width; ±x walls fit between them
  return face === '-z' || face === '+z' ? [f.minX, f.maxX] : [f.minZ + t, f.maxZ - t];
}

/** Wall pieces with the cat gaps cut out. The renderer builds meshes from these too. */
export function wallSlabs(spec: Pick<InteriorSpec, 'f' | 'wallT' | 'gaps'>): WallSlab[] {
  const slabs: WallSlab[] = [];
  for (const face of ['-z', '+z', '-x', '+x'] as Face[]) {
    const [a, b] = faceSpan(spec.f, spec.wallT, face);
    for (const [s0, s1] of splitAround(a, b, spec.gaps.filter((g) => g.face === face))) {
      slabs.push(wallRect(spec.f, spec.wallT, face, s0, s1));
    }
  }
  return slabs;
}

/** The wall rectangle each gap cuts through (for lintels, trim and tests). */
export function gapRects(spec: Pick<InteriorSpec, 'f' | 'wallT' | 'gaps'>): (WallSlab & { gap: CatGap })[] {
  return spec.gaps.map((gap) => ({
    ...wallRect(spec.f, spec.wallT, gap.face, gap.at - gap.width / 2, gap.at + gap.width / 2),
    gap,
  }));
}

/** Inner room rectangle (inside the walls). */
export function innerRect(spec: Pick<InteriorSpec, 'f' | 'wallT'>) {
  const { f, wallT: t } = spec;
  return { minX: f.minX + t, maxX: f.maxX - t, minZ: f.minZ + t, maxZ: f.maxZ - t };
}

export function box(
  id: string,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  extra: Partial<Box3D> = {}
): Box3D {
  return { id, minX, maxX, minY, maxY, minZ, maxZ, ...extra };
}

/** A perch is a pair of jump links (up and down); the caller adds the WalkableSurface. */
export function perchLinks(
  id: string,
  label: string,
  floor: { x: number; z: number },
  top: { x: number; y: number; z: number }
): JumpLink[] {
  return [
    {
      id: `jump-floor-to-${id}`,
      from: { x: floor.x, y: 0, z: floor.z },
      to: { ...top },
      peakY: top.y + 0.6,
      triggerRadius: 0.95,
      label: `Jump onto ${label}`,
    },
    {
      id: `jump-${id}-to-floor`,
      from: { ...top },
      to: { x: floor.x, y: 0, z: floor.z },
      peakY: top.y + 0.5,
      triggerRadius: 0.95,
      label: 'Jump Down',
    },
  ];
}

/** How far outside a gap the entrance InteriorVolume reaches (m). */
export const ENTRANCE_REACH = 0.7;

export interface InteriorWorldData {
  solids: Box3D[];
  surfaces: WalkableSurface[];
  jumps: JumpLink[];
  cover: CoverZone[];
  volumes: InteriorVolume[];
  landmarks: LandmarkDef[];
}

/** Everything the simulation needs for one enterable building. */
export function interiorWorldData(spec: InteriorSpec): InteriorWorldData {
  const { f, buildingId: id } = spec;
  const solids: Box3D[] = [];
  const surfaces: WalkableSurface[] = [];
  const jumps: JumpLink[] = [];

  wallSlabs(spec).forEach((s, i) => {
    solids.push(box(`${id}-wall-${s.face}-${i}`, s.minX, s.maxX, 0, f.height, s.minZ, s.maxZ, { occludesSight: true }));
  });
  // Lintel over each gap: the cat (0.38 m) passes beneath, humans are blocked,
  // and it must not occlude sight (the gap is a hole, not a wall).
  gapRects(spec).forEach((r, i) => {
    solids.push(
      box(`${id}-gap-lintel-${i}`, r.minX, r.maxX, r.gap.lintelY ?? DEFAULT_LINTEL_Y, f.height, r.minZ, r.maxZ, {
        blocksHuman: true,
      })
    );
  });

  for (const p of spec.props) {
    if (p.solid === false) continue;
    solids.push(box(p.id, p.minX, p.maxX, 0, p.h, p.minZ, p.maxZ, { occludesSight: p.h > 1.0 }));
    if (p.perch) {
      surfaces.push({ id: `surface-${p.id}`, minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ, elevation: p.h, label: p.perch.label });
      jumps.push(...perchLinks(p.id, p.perch.label, p.perch.floor, { x: p.perch.top.x, y: p.h, z: p.perch.top.z }));
    }
  }

  const inner = innerRect(spec);
  const cover: CoverZone[] = [
    { id: `cover-${id}`, label: spec.label, ...inner, kind: 'indoor', shadeFactor: spec.shadeFactor },
  ];

  // The room plus a pad outside every gap, so the shell starts fading as the
  // cat reaches the opening instead of when it is already under the lintel.
  const volumes: InteriorVolume[] = [{ id: `interior-${id}`, buildingId: id, ...inner }];
  gapRects(spec).forEach((r, i) => {
    const pad = ENTRANCE_REACH;
    const v: InteriorVolume = { id: `interior-${id}-entrance-${i}`, buildingId: id, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ };
    if (r.face === '+x') v.maxX += pad;
    if (r.face === '-x') v.minX -= pad;
    if (r.face === '+z') v.maxZ += pad;
    if (r.face === '-z') v.minZ -= pad;
    volumes.push(v);
  });

  return { solids, surfaces, jumps, cover, volumes, landmarks: spec.landmark ? [spec.landmark] : [] };
}
