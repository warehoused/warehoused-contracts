import { dockX, siteLayout, SITE_LAYOUTS, YARD, type Pose, type SiteLayout, type Vec2 } from './layout.js';

/**
 * Geometry inside the buildings, in the same local frame as the yard. The front
 * wall is at YARD.dockWallZ; lanes come first, then a cross aisle, then the racks.
 * Aisles run away from the docks. Odd bays are on the left, even bays on the right.
 */
export const AREAS = ['dry', 'cooler', 'frozen'] as const;
export type Area = (typeof AREAS)[number];
export const AREA_INFO: Record<Area, { name: string; celsius: number }> = {
  dry: { name: 'Dry', celsius: 18 }, cooler: { name: 'Cooler', celsius: 4 }, frozen: { name: 'Frozen', celsius: -20 },
};
export const SPEEDS = ['fast', 'medium', 'slow'] as const;
export type Speed = (typeof SPEEDS)[number];

export const RACK = {
  frontZ: -21, aisleWidth: 3.2, depth: 2, pitch: 7.2, bay: 2.05, level: 2.3,
  /** Heaviest pallet per level, from the floor up. */
  maxKg: [1200, 1000, 800, 700, 600, 500],
};
export const INSIDE = { frontZ: -9.7, crossZ: -19.1, laneRows: [-16.2, -14, -11.8], laneCols: [-3.6, -1.2, 1.2, 3.6] };
export const LANE_SLOTS = INSIDE.laneRows.length * INSIDE.laneCols.length;
export const HOLD_SLOTS = 12;

const LETTERS = 'ABCDEFGHIJ';
const AREA_PLAN: Record<string, [dry: number, cooler: number, frozen: number]> = {
  'WH-01': [5, 2, 1], 'WH-02': [5, 2, 2], 'WH-03': [2, 2, 4], 'WH-04': [6, 3, 1], 'WH-05': [6, 2, 1],
};

export interface RackGrid { aisles: string[]; baysPerSide: number; levels: number }
export function rackGrid(site: SiteLayout): RackGrid {
  const { width, depth, height } = site.building;
  const count = Math.floor((width - 2) / RACK.pitch), back = YARD.dockWallZ - depth + 1;
  return {
    aisles: LETTERS.slice(0, count).split(''),
    baysPerSide: Math.floor((RACK.frontZ - back) / RACK.bay),
    levels: Math.min(RACK.maxKg.length, Math.floor((height - 0.8) / RACK.level)),
  };
}
export const aisleId = (siteId: string, letter: string) => `${siteId}-${letter}`;
export const aisleX = (site: SiteLayout, letter: string) => (LETTERS.indexOf(letter) - (rackGrid(site).aisles.length - 1) / 2) * RACK.pitch;

export interface AisleConfig { id: string; siteId: string; letter: string; area: Area; speed: Speed; levels: number; status: 'open' | 'closed'; picks: boolean }
/** How a site is set up before anyone changes it: each area is a block of neighbouring aisles. */
export function defaultAisles(siteId: string): AisleConfig[] {
  const grid = rackGrid(siteLayout(siteId)), plan = AREA_PLAN[siteId]!;
  const areas = AREAS.flatMap((area, i) => Array.from({ length: plan[i]! }, () => area));
  return grid.aisles.map((letter, i) => {
    const area = areas[i] ?? 'dry', first = areas.indexOf(area), last = areas.lastIndexOf(area);
    return { id: aisleId(siteId, letter), siteId, letter, area, speed: i === first ? 'fast' : i === last && last - first > 1 ? 'slow' : 'medium', levels: grid.levels, status: 'open', picks: i === Math.min(first + 1, last) };
  });
}

// ---------------------------------------------------------------- places
export type PlaceKind = 'rack' | 'lane' | 'hold' | 'yard';
export type Place =
  | { kind: 'rack'; siteId: string; aisle: string; bay: number; level: number }
  | { kind: 'lane'; siteId: string; dock: number; slot: number }
  | { kind: 'hold' | 'yard'; siteId: string; slot: number };

const two = (n: number) => String(n).padStart(2, '0');
export const rackId = (siteId: string, aisle: string, bay: number, level: number) => `${siteId}-${aisle}${two(bay)}-${level}`;
export const laneId = (siteId: string, dock: number, slot: number) => `${siteId}-L${dock + 1}-${two(slot + 1)}`;
export const holdId = (siteId: string, slot: number) => `${siteId}-Q-${two(slot + 1)}`;
export const yardId = (siteId: string, slot: number) => `${siteId}-S-${two(slot + 1)}`;

export function parsePlace(id: string): Place {
  let m = /^(WH-\d\d)-([A-J])(\d\d)-(\d)$/.exec(id);
  if (m) return { kind: 'rack', siteId: m[1]!, aisle: m[2]!, bay: Number(m[3]), level: Number(m[4]) };
  m = /^(WH-\d\d)-L(\d)-(\d\d)$/.exec(id);
  if (m) return { kind: 'lane', siteId: m[1]!, dock: Number(m[2]) - 1, slot: Number(m[3]) - 1 };
  m = /^(WH-\d\d)-([QS])-(\d\d)$/.exec(id);
  if (m) return { kind: m[2] === 'Q' ? 'hold' : 'yard', siteId: m[1]!, slot: Number(m[3]) - 1 };
  throw new Error(`Bad place id ${id}`);
}
/** What people call a place. */
export function placeName(id: string): string {
  const p = parsePlace(id);
  if (p.kind === 'rack') return `${p.aisle}${two(p.bay)}, level ${p.level}`;
  if (p.kind === 'lane') return `Lane ${p.dock + 1}, spot ${p.slot + 1}`;
  return p.kind === 'hold' ? `Quarantine ${p.slot + 1}` : `Yard slot S${p.slot + 1}`;
}

/** Local centre of a pallet standing in a place, and the height of what it stands on. */
export function placePoint(site: SiteLayout, place: Place): Vec2 & { y: number } {
  if (place.kind === 'rack') {
    const side = place.bay % 2 ? -1 : 1, index = Math.floor((place.bay - 1) / 2);
    return { x: aisleX(site, place.aisle) + side * (RACK.aisleWidth + RACK.depth) / 2, z: RACK.frontZ - (index + 0.5) * RACK.bay, y: 0.2 + (place.level - 1) * RACK.level };
  }
  if (place.kind === 'yard') return { ...YARD.palletSlots[place.slot]!, y: 0.1 };
  const row = INSIDE.laneRows[Math.floor(place.slot / INSIDE.laneCols.length)]!, col = place.slot % INSIDE.laneCols.length;
  if (place.kind === 'lane') return { x: dockX(site, place.dock) + INSIDE.laneCols[col]!, z: row, y: 0.2 };
  return { x: dockX(site, site.docks - 1) + 6.7 + col * 2.3, z: row, y: 0.2 };
}
/** Aisle trucks per building. They wait and charge along the left wall. */
export const REACH_TRUCKS = 4;
export const reachPose = (site: SiteLayout, slot: number): Pose => ({ x: -site.building.width / 2 + 1.2 + slot * 1.7, z: -14, h: Math.PI });
export const checkerPose = (site: SiteLayout): Pose => ({ x: dockX(site, site.docks - 1) + 5.15, z: -13.9, h: 0 });

/** Order pickers stand next to the aisle trucks, clear of where others turn. */
export const pickerPose = (site: SiteLayout, slot: number): Pose => reachPose(site, REACH_TRUCKS + slot);
/** Pallet jacks are short enough for the gaps between the lanes. */
export const jackPose = (site: SiteLayout, slot: number): Pose => ({ x: dockX(site, slot) + YARD.dockSpacing / 2, z: -13.6, h: Math.PI });

// ---------------------------------------------------------------- stock rules
/** The product that stands for a mixed pallet. It is never counted as stock. */
export const MIXED = 'MIX';
/** Positions that hold open pallets of one product. A full one can arrive before the other is empty. */
export const FACES_PER_PRODUCT = 2;
const DAY = 864e5;
/** Days a product must still have left to be shipped: a tenth of its life, at least one. */
export const minDaysLeft = (shelfDays: number | null) => (shelfDays === null ? 0 : Math.max(1, Math.round(shelfDays * 0.1)));
/** Shippable, too close to its date to ship, or expired. */
export function freshness(expiresAt: string | null, shelfDays: number | null, now: number): 'good' | 'short' | 'expired' {
  if (!expiresAt) return 'good';
  const left = Date.parse(expiresAt) - now;
  return left <= 0 ? 'expired' : left < minDaysLeft(shelfDays) * DAY ? 'short' : 'good';
}
/** Difference a count may show and still be corrected without asking anyone. */
export const countTolerance = (expected: number) => Math.max(1, Math.floor(expected * 0.02));

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Every place a site's building can offer, whatever its aisles are set to. */
export function sitePlaces(siteId: string): string[] {
  const site = siteLayout(siteId), grid = rackGrid(site);
  return [
    ...grid.aisles.flatMap((a) => range(grid.baysPerSide * 2).flatMap((b) => range(grid.levels).map((l) => rackId(siteId, a, b + 1, l + 1)))),
    ...range(site.docks).flatMap((d) => range(LANE_SLOTS).map((s) => laneId(siteId, d, s))),
    ...range(HOLD_SLOTS).map((s) => holdId(siteId, s)), ...range(YARD.palletSlots.length).map((s) => yardId(siteId, s)),
  ];
}
export const rackCapacity = (aisles: AisleConfig[]) => aisles.reduce((n, a) => n + a.levels * rackGrid(siteLayout(a.siteId)).baysPerSide * 2, 0);
export const SITE_IDS = SITE_LAYOUTS.map((s) => s.id);
