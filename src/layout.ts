/**
 * Geometry of the district. Units are metres, x points east, z points south.
 * Headings follow three.js: a model faces +z, so heading = atan2(dx, dz).
 *
 * Every site shares one local frame: building at the back, docks facing +z,
 * one-way yard from the entry gate (west) to the exit gate (east).
 */
export interface Vec2 { x: number; z: number }
export interface Pose extends Vec2 { h: number }

export type SiteKind = 'general' | 'distribution' | 'cold' | 'crossdock' | 'automated';

export interface SiteLayout {
  id: string;
  kind: SiteKind;
  /** World position of the lot centre. */
  center: Vec2;
  /** Sites south of the avenue are turned half a circle so their gates face it. */
  flipped: boolean;
  docks: number;
  building: { width: number; depth: number; height: number };
}

export const ROAD = { avenueHalfLength: 330, crossX: [-95, 95] as const, crossHalfLength: 175, width: 18, lane: 4.2 };
export const LOT = { width: 150, depth: 96, roadZ: 66, fenceZ: 46 };
export const YARD = {
  dockWallZ: -8,
  dockSpacing: 13,
  /** Centre of a docked truck, leaving room for a forklift behind it. */
  dockedZ: 9,
  laneZ: 23,
  stageZ: 35,
  stageX: [-24, -9, 6] as const,
  gateIn: { x: -50, z: LOT.fenceZ },
  gateOut: { x: 50, z: LOT.fenceZ },
  palletSlots: [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ({ x: 44 + c * 6, z: -4 + r * 6 }))),
};
export const TRUCK = { length: 10.5, width: 3.4, height: 4.6 };

export const SITE_LAYOUTS: SiteLayout[] = [
  { id: 'WH-01', kind: 'general', center: { x: -190, z: -66 }, flipped: false, docks: 3, building: { width: 62, depth: 32, height: 11 } },
  { id: 'WH-02', kind: 'distribution', center: { x: 0, z: -66 }, flipped: false, docks: 4, building: { width: 72, depth: 36, height: 13 } },
  { id: 'WH-03', kind: 'cold', center: { x: 190, z: -66 }, flipped: false, docks: 3, building: { width: 60, depth: 34, height: 12 } },
  { id: 'WH-04', kind: 'crossdock', center: { x: -190, z: 66 }, flipped: true, docks: 4, building: { width: 74, depth: 24, height: 10 } },
  { id: 'WH-05', kind: 'automated', center: { x: 190, z: 66 }, flipped: true, docks: 4, building: { width: 70, depth: 36, height: 16 } },
];

export function siteLayout(id: string): SiteLayout {
  const site = SITE_LAYOUTS.find((s) => s.id === id);
  if (!site) throw new Error(`Unknown site ${id}`);
  return site;
}

export function toWorld(site: SiteLayout, p: Vec2): Vec2 {
  const s = site.flipped ? -1 : 1;
  return { x: site.center.x + s * p.x, z: site.center.z + s * p.z };
}

export function toWorldPose(site: SiteLayout, p: Pose): Pose {
  return { ...toWorld(site, p), h: site.flipped ? p.h + Math.PI : p.h };
}

export const dockId = (siteId: string, index: number) => `${siteId}-D${index + 1}`;
export function parseDockId(id: string): { siteId: string; index: number } {
  const m = /^(.+)-D(\d+)$/.exec(id);
  if (!m) throw new Error(`Bad dock id ${id}`);
  return { siteId: m[1]!, index: Number(m[2]) - 1 };
}
export const dockX = (site: SiteLayout, index: number) => (index - (site.docks - 1) / 2) * YARD.dockSpacing;

/** Local pose of a docked truck: nose to the yard, tail to the door. */
export const dockedPose = (site: SiteLayout, index: number): Pose => ({ x: dockX(site, index), z: YARD.dockedZ, h: 0 });
export const stagePose = (slot: number): Pose => ({ x: YARD.stageX[slot] ?? YARD.stageX[0], z: YARD.stageZ, h: Math.PI / 2 });
/** Forklift parking doubles as charging. */
export const parkingPose = (site: SiteLayout, slot: number): Pose => ({ x: -site.building.width / 2 - 6 - slot * 4.2, z: -11, h: 0 });

// ---------------------------------------------------------------- paths

export const EDGES = ['W', 'E', 'N1', 'N2', 'S1', 'S2'] as const;
export type Edge = (typeof EDGES)[number];

const edgeNode: Record<Edge, Vec2> = {
  W: { x: -ROAD.avenueHalfLength, z: 0 },
  E: { x: ROAD.avenueHalfLength, z: 0 },
  N1: { x: ROAD.crossX[0], z: -ROAD.crossHalfLength },
  N2: { x: ROAD.crossX[1], z: -ROAD.crossHalfLength },
  S1: { x: ROAD.crossX[0], z: ROAD.crossHalfLength },
  S2: { x: ROAD.crossX[1], z: ROAD.crossHalfLength },
};

/** Moves an axis-aligned centreline to the right-hand lane. */
function toRightLane(nodes: Vec2[], laneOf: (segment: number) => number): Vec2[] {
  const pts = nodes.filter((p, i) => i === 0 || Math.hypot(p.x - nodes[i - 1]!.x, p.z - nodes[i - 1]!.z) > 0.01);
  const segs = pts.slice(1).map((b, i) => {
    const a = pts[i]!;
    const horizontal = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
    const dir = Math.sign(horizontal ? b.x - a.x : b.z - a.z);
    const off = laneOf(nodes.indexOf(b) - 1);
    // Right of +x is +z; right of +z is -x.
    return { horizontal, at: horizontal ? a.z + dir * off : a.x - dir * off, a, b };
  });
  const out: Vec2[] = [];
  segs.forEach((s, i) => {
    const prev = segs[i - 1];
    if (!prev) out.push(s.horizontal ? { x: s.a.x, z: s.at } : { x: s.at, z: s.a.z });
    else if (prev.horizontal !== s.horizontal) out.push(s.horizontal ? { x: prev.at, z: s.at } : { x: s.at, z: prev.at });
    else if (Math.abs(prev.at - s.at) > 0.01) out.push(prev.horizontal ? { x: s.a.x, z: prev.at } : { x: prev.at, z: s.a.z }, s.horizontal ? { x: s.a.x, z: s.at } : { x: s.at, z: s.a.z });
    if (i === segs.length - 1) out.push(s.horizontal ? { x: s.b.x, z: s.at } : { x: s.at, z: s.b.z });
  });
  return out;
}

/** Replaces sharp corners with short curves. */
export function roundCorners(points: Vec2[], radius = 7, steps = 6): Vec2[] {
  const pts = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z) > 0.01);
  if (pts.length < 3) return pts;
  const out: Vec2[] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const la = Math.hypot(a.x - b.x, a.z - b.z), lc = Math.hypot(c.x - b.x, c.z - b.z);
    const r = Math.min(radius, la / 2, lc / 2);
    const p = { x: b.x + ((a.x - b.x) / la) * r, z: b.z + ((a.z - b.z) / la) * r };
    const q = { x: b.x + ((c.x - b.x) / lc) * r, z: b.z + ((c.z - b.z) / lc) * r };
    out.push(...bezier(p, b, q, steps));
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

export function bezier(a: Vec2, c: Vec2, b: Vec2, steps: number): Vec2[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z };
  });
}

function crossings(from: Vec2, to: Vec2): Vec2[] {
  // Both ends sit on the avenue, or on a cross street that meets it.
  const out: Vec2[] = [from];
  if (Math.abs(from.z) > 0.01) out.push({ x: from.x, z: 0 });
  if (Math.abs(to.z) > 0.01) out.push({ x: to.x, z: 0 });
  out.push(to);
  return out;
}

const onAvenue = (p: Vec2): Vec2 => ({ x: p.x, z: 0 });

/** Road route from a map edge, or another site's exit gate, to a site's entry gate. */
export function routeToGate(from: Edge | { siteId: string }, siteId: string): Vec2[] {
  const site = siteLayout(siteId);
  const gate = toWorld(site, YARD.gateIn);
  const nodes: Vec2[] = [];
  let lead = 0;
  if (typeof from === 'string') nodes.push(...crossings(edgeNode[from], onAvenue(gate)));
  else {
    const exit = toWorld(siteLayout(from.siteId), YARD.gateOut);
    nodes.push(exit, onAvenue(exit), onAvenue(gate));
    lead = 1;
  }
  nodes.push(gate);
  return roundCorners(toRightLane(nodes, (i) => (i < lead || i >= nodes.length - 2 ? 0 : ROAD.lane)));
}

/** Road route from a site's exit gate off the map. */
export function routeToEdge(siteId: string, edge: Edge): Vec2[] {
  const exit = toWorld(siteLayout(siteId), YARD.gateOut);
  const nodes = [exit, ...crossings(onAvenue(exit), edgeNode[edge])];
  return roundCorners(toRightLane(nodes, (i) => (i < 1 ? 0 : ROAD.lane)));
}

export function pathLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  return total;
}
