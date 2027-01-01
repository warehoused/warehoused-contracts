/**
 * Geometry of the map. Units are metres, x points east, z points south.
 * Headings follow three.js: a model faces +z, so heading = atan2(dx, dz).
 *
 * A warehouse is described by data only, so that it can be stored and edited.
 * Its local frame: building at the back, docks facing +z, and a one-way yard from
 * the entry gate (west) to the exit gate (east). The building holds halls side by
 * side, each at its own temperature and with its own docks.
 */
export interface Vec2 { x: number; z: number }
export interface Pose extends Vec2 { h: number }

export const AREAS = ['dry', 'cooler', 'frozen'] as const;
export type Area = (typeof AREAS)[number];

/** A part of the building with its own temperature, racks, docks and team. Its letter starts every location code in it. */
export interface Hall {
  code: string;
  area: Area;
  /** Local x of its centre. */
  x: number;
  width: number;
  docks: number;
  aisles: number;
  baysPerSide: number;
  levels: number;
}
export interface SiteLayout {
  id: string;
  name: string;
  /** World position of the local frame. */
  center: Vec2;
  /** Sites south of the avenue are turned half a circle so their gates face it. */
  flipped: boolean;
  building: { width: number; depth: number; height: number };
  halls: Hall[];
}

export const ROAD = { avenueHalfLength: 420, crossX: [-215, 215] as const, crossHalfLength: 230, width: 18, lane: 4.2 };
export const LOT = { roadZ: 66, fenceZ: 46, margin: 22 };
export const YARD = {
  dockWallZ: -8,
  dockSpacing: 13,
  /** Centre of a docked truck, whose tail is against the door. */
  dockedZ: -2.3,
  laneZ: 23,
  stageZ: 35,
  stageX: [-96, -76, -56, -36, -16, 4, 24, 44] as const,
};
export const TRUCK = { length: 10.5, width: 3.4, height: 4.6 };

const hall = (code: string, area: Area, x: number): Hall => ({ code, area, x, width: 87, docks: 4, aisles: 10, baysPerSide: 20, levels: 6 });
/** What a new installation starts with. */
export const DEFAULT_LAYOUTS: readonly SiteLayout[] = [{
  id: 'WH-01', name: 'Millbrook DC', center: { x: 0, z: -66 }, flipped: false, building: { width: 262, depth: 71, height: 16 },
  halls: [hall('D', 'dry', -87), hall('C', 'cooler', 0), hall('F', 'frozen', 87)],
}];

/** The layouts in use. They come from the database, so this list is replaced once they are loaded. */
export const SITE_LAYOUTS: SiteLayout[] = [...DEFAULT_LAYOUTS];
export function setLayouts(layouts: readonly SiteLayout[]) { SITE_LAYOUTS.splice(0, SITE_LAYOUTS.length, ...layouts); }

export const docksOf = (site: SiteLayout) => site.halls.reduce((n, h) => n + h.docks, 0);
export const gateIn = (site: SiteLayout): Vec2 => ({ x: -site.building.width / 2 - 14, z: LOT.fenceZ });
export const gateOut = (site: SiteLayout): Vec2 => ({ x: site.building.width / 2 + 14, z: LOT.fenceZ });
export const lotWidth = (site: SiteLayout) => site.building.width + 2 * LOT.margin;
/** Spots for pallets outside, in one row west of the first hall's docks. */
export const YARD_SLOTS = 9;
export const yardSlot = (site: SiteLayout, slot: number): Vec2 => ({ x: -site.building.width / 2 + 2 + slot * 2.3, z: -5 });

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
export const hallFor = (site: SiteLayout, area: Area): Hall | undefined => site.halls.find((h) => h.area === area);
/** Index of a hall's first dock. */
export const firstDock = (site: SiteLayout, hall: Hall) => site.halls.slice(0, site.halls.indexOf(hall)).reduce((n, h) => n + h.docks, 0);
/** Docks are numbered from west to east through all halls. */
export function dockHall(site: SiteLayout, index: number): { hall: Hall; at: number } {
  let at = index;
  for (const hall of site.halls) { if (at < hall.docks) return { hall, at }; at -= hall.docks; }
  throw new Error(`No dock ${index + 1} at ${site.id}`);
}
export function dockX(site: SiteLayout, index: number): number {
  const { hall, at } = dockHall(site, index);
  return hall.x + (at - (hall.docks - 1) / 2) * YARD.dockSpacing;
}

/** Local pose of a docked truck: nose to the yard, tail to the door. */
export const dockedPose = (site: SiteLayout, index: number): Pose => ({ x: dockX(site, index), z: YARD.dockedZ, h: 0 });
export const stagePose = (slot: number): Pose => ({ x: YARD.stageX[slot] ?? YARD.stageX[0], z: YARD.stageZ, h: Math.PI / 2 });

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
  const gate = toWorld(site, gateIn(site));
  const nodes: Vec2[] = [];
  let lead = 0;
  if (typeof from === 'string') nodes.push(...crossings(edgeNode[from], onAvenue(gate)));
  else {
    const exit = toWorld(siteLayout(from.siteId), gateOut(siteLayout(from.siteId)));
    nodes.push(exit, onAvenue(exit), onAvenue(gate));
    lead = 1;
  }
  nodes.push(gate);
  return roundCorners(toRightLane(nodes, (i) => (i < lead || i >= nodes.length - 2 ? 0 : ROAD.lane)));
}

/** Road route from a site's exit gate off the map. */
export function routeToEdge(siteId: string, edge: Edge): Vec2[] {
  const exit = toWorld(siteLayout(siteId), gateOut(siteLayout(siteId)));
  const nodes = [exit, ...crossings(onAvenue(exit), edgeNode[edge])];
  return roundCorners(toRightLane(nodes, (i) => (i < 1 ? 0 : ROAD.lane)));
}

export function pathLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z);
  return total;
}
