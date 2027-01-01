import type { EquipmentKind, Spot } from './schemas.js';
import { docksOf, dockHall, dockX, hallFor, parseDockId, siteLayout, SITE_LAYOUTS, YARD_SLOTS, yardSlot, type Area, type Hall, type Pose, type SiteLayout, type Vec2 } from './layout.js';

/**
 * Geometry inside a hall, from the docks to the back wall: a corridor that joins the
 * halls, staging lanes, a cross aisle, the racks, and a second cross aisle. Aisles are
 * open at both ends and wide enough for one vehicle to pass another. Seen from the
 * docks, odd bays are on the left and even bays on the right.
 */
export const AREA_INFO: Record<Area, { name: string; celsius: number }> = {
  dry: { name: 'Dry', celsius: 18 }, cooler: { name: 'Cooler', celsius: 4 }, frozen: { name: 'Freezer', celsius: -20 },
};
export const SPEEDS = ['fast', 'medium', 'slow'] as const;
export type Speed = (typeof SPEEDS)[number];

export const RACK = {
  frontZ: -27.2, aisleWidth: 4.5, depth: 2, pitch: 8.5, bay: 2.05, level: 2.3,
  /** Heaviest pallet per level, from the floor up. */
  maxKg: [1200, 1200, 1000, 1000, 850, 850],
};
export const INSIDE = { corridorZ: -10.6, laneRows: [-18.2, -16, -13.8], laneCols: [-3.6, -1.2, 1.2, 3.6], northWidth: 10 };
export const LANE_SLOTS = INSIDE.laneRows.length * INSIDE.laneCols.length;
/** Quarantine spots per hall. */
export const HOLD_SLOTS = 12;
/** Middle of the cross aisle on the dock side. */
export const SOUTH_Z = (INSIDE.laneRows[0]! - 0.95 + RACK.frontZ) / 2;
export const rackBackZ = (hall: Hall) => RACK.frontZ - hall.baysPerSide * RACK.bay;
/** Middle of the cross aisle behind the racks. */
export const northZ = (hall: Hall) => rackBackZ(hall) - INSIDE.northWidth / 2;

/** An aisle is named after its hall and its place in it: FA is the freezer's first. */
export const aislesOf = (hall: Hall) => Array.from({ length: hall.aisles }, (_, i) => hall.code + String.fromCharCode(65 + i));
export function hallOf(site: SiteLayout, aisle: string): Hall {
  const found = site.halls.find((h) => h.code === aisle[0]);
  if (!found) throw new Error(`No hall ${aisle[0]} at ${site.id}`);
  return found;
}
export const aisleId = (siteId: string, aisle: string) => `${siteId}-${aisle}`;
export const aisleX = (site: SiteLayout, aisle: string) => { const h = hallOf(site, aisle); return h.x + (aisle.charCodeAt(1) - 65 - (h.aisles - 1) / 2) * RACK.pitch; };

/** `letter` is the two-letter aisle name. */
export interface AisleConfig { id: string; siteId: string; letter: string; area: Area; speed: Speed; levels: number; status: 'open' | 'closed'; picks: boolean }
/** How a site is set up before anyone changes it. Fast movers stand nearest the middle of a hall, where its docks are. */
export function defaultAisles(siteId: string): AisleConfig[] {
  return siteLayout(siteId).halls.flatMap((hall) => aislesOf(hall).map((letter, i) => {
    const off = Math.abs(i - (hall.aisles - 1) / 2) / (hall.aisles / 2);
    return { id: aisleId(siteId, letter), siteId, letter, area: hall.area, speed: off < 0.4 ? 'fast' : off < 0.75 ? 'medium' : 'slow', levels: hall.levels, status: 'open', picks: true };
  }));
}

// ---------------------------------------------------------------- places
export type PlaceKind = 'rack' | 'lane' | 'hold' | 'yard';
export type Place =
  | { kind: 'rack'; siteId: string; aisle: string; bay: number; level: number }
  | { kind: 'lane'; siteId: string; dock: number; slot: number }
  | { kind: 'hold'; siteId: string; hall: string; slot: number }
  | { kind: 'yard'; siteId: string; slot: number };

const two = (n: number) => String(n).padStart(2, '0');
export const rackId = (siteId: string, aisle: string, bay: number, level: number) => `${siteId}-${aisle}${two(bay)}${two(level)}`;
export const laneId = (siteId: string, dock: number, slot: number) => `${siteId}-L${two(dock + 1)}-${two(slot + 1)}`;
export const holdId = (siteId: string, hall: string, slot: number) => `${siteId}-Q${hall}-${two(slot + 1)}`;
export const yardId = (siteId: string, slot: number) => `${siteId}-Y-${two(slot + 1)}`;

export function parsePlace(id: string): Place {
  let m = /^(WH-\d\d)-([A-Z][A-Z])(\d\d)(\d\d)$/.exec(id);
  if (m) return { kind: 'rack', siteId: m[1]!, aisle: m[2]!, bay: Number(m[3]), level: Number(m[4]) };
  m = /^(WH-\d\d)-L(\d\d)-(\d\d)$/.exec(id);
  if (m) return { kind: 'lane', siteId: m[1]!, dock: Number(m[2]) - 1, slot: Number(m[3]) - 1 };
  m = /^(WH-\d\d)-Q([A-Z])-(\d\d)$/.exec(id);
  if (m) return { kind: 'hold', siteId: m[1]!, hall: m[2]!, slot: Number(m[3]) - 1 };
  m = /^(WH-\d\d)-Y-(\d\d)$/.exec(id);
  if (m) return { kind: 'yard', siteId: m[1]!, slot: Number(m[2]) - 1 };
  throw new Error(`Bad place id ${id}`);
}
/** The code on the label: FL0106 is the freezer, aisle L, bay 1, level 6. */
export const placeName = (id: string) => { parsePlace(id); return id.slice(6); };
/** The hall a place belongs to. The yard belongs to the dry one, because nothing else may stand outside. */
export function placeHall(place: Place): Hall {
  const site = siteLayout(place.siteId);
  return place.kind === 'rack' ? hallOf(site, place.aisle) : place.kind === 'hold' ? hallOf(site, place.hall) : place.kind === 'lane' ? dockHall(site, place.dock).hall : hallFor(site, 'dry') ?? site.halls[0]!;
}

/** Local centre of a pallet standing in a place, and the height of what it stands on. */
export function placePoint(site: SiteLayout, place: Place): Vec2 & { y: number } {
  if (place.kind === 'rack') {
    const side = place.bay % 2 ? -1 : 1, index = Math.floor((place.bay - 1) / 2);
    return { x: aisleX(site, place.aisle) + side * (RACK.aisleWidth + RACK.depth) / 2, z: RACK.frontZ - (index + 0.5) * RACK.bay, y: 0.2 + (place.level - 1) * RACK.level };
  }
  if (place.kind === 'yard') return { ...yardSlot(site, place.slot), y: 0.1 };
  const row = INSIDE.laneRows[Math.floor(place.slot / INSIDE.laneCols.length)]!, col = place.slot % INSIDE.laneCols.length;
  if (place.kind === 'lane') return { x: dockX(site, place.dock) + INSIDE.laneCols[col]!, z: row, y: 0.2 };
  const hall = hallOf(site, place.hall);
  return { x: hall.x + hall.width / 2 - 9.5 + col * 2.3, z: row, y: 0.2 };
}
/** Middle of each pallet on the forks of a triple jack, ahead of its operator. */
export const TRIPLE_FORKS = [1.1, 3, 4.9] as const;
/** Where someone waits and charges. Aisle equipment stands along the west wall of its hall, the rest east of the lanes. */
export function homePose(hall: Hall, kind: EquipmentKind, slot: number): Pose {
  const west = hall.x - hall.width / 2, east = hall.x + hall.width / 2;
  if (kind === 'reach') return { x: west + 1.6 + slot * 1.9, z: -16, h: Math.PI };
  if (kind === 'picker') return { x: west + 5.4 + slot * 1.9, z: -16, h: Math.PI };
  // Triple jacks are long, so they back out of their parking instead of sticking out into the cross aisle.
  if (kind === 'triple' || kind === 'jack') return { x: west + 7.5 + slot * 2, z: -18.5, h: 0 };
  if (kind === 'dock') return { x: east - 17.3 + slot * 1.8, z: -15.4, h: 0 };
  return { x: east - 13.4 + ({ checker: 0, packer: 1, supervisor: 2 }[kind] + slot * 0) * 1.1, z: -14, h: 0 };
}

// ---------------------------------------------------------------- stock rules
/** What decides which goods may stand near each other. */
export interface Traits { allergens: readonly string[]; odour: 'strong' | 'absorbs' | null }
/** Why goods may not stand in a position, given what is stored around it. `near` lists the same side of the aisle. */
export function clash(goods: Traits, bay: number, level: number, near: Iterable<Traits & { bay: number; level: number }>): string | null {
  for (const n of near) {
    if (n.bay === bay && ((n.level < level && goods.allergens.length && !n.allergens.length) || (n.level > level && n.allergens.length && !goods.allergens.length))) return 'Allergens would stand above goods without them';
    if (goods.odour && n.odour && goods.odour !== n.odour && Math.abs(n.bay - bay) <= 2) return 'Strong smells would stand next to goods that absorb them';
  }
  return null;
}
/** The product that stands for a mixed pallet. It is never counted as stock. */
export const MIXED = 'MIX';
/** Ground positions that hold open pallets of one product. A full one can arrive before the last is empty. */
export const PICK_FACES: Record<Speed, number> = { fast: 4, medium: 3, slow: 2 };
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
/** Every place a site can offer, whatever its aisles are set to. */
export function sitePlaces(siteId: string): string[] {
  const site = siteLayout(siteId);
  return [
    ...site.halls.flatMap((h) => aislesOf(h).flatMap((a) => range(h.baysPerSide * 2).flatMap((b) => range(h.levels).map((l) => rackId(siteId, a, b + 1, l + 1))))),
    ...range(docksOf(site)).flatMap((d) => range(LANE_SLOTS).map((s) => laneId(siteId, d, s))),
    ...site.halls.flatMap((h) => range(HOLD_SLOTS).map((s) => holdId(siteId, h.code, s))), ...range(YARD_SLOTS).map((s) => yardId(siteId, s)),
  ];
}
export const rackCapacity = (aisles: AisleConfig[]) => aisles.reduce((n, a) => n + a.levels * hallOf(siteLayout(a.siteId), a.letter).baysPerSide * 2, 0);
export const siteIds = () => SITE_LAYOUTS.map((s) => s.id);
/** The hall where a task starts or ends. */
export const spotHall = (spot: Spot): Hall => { if (spot.type === 'place') return placeHall(parsePlace(spot.placeId)); const { siteId, index } = parseDockId(spot.dockId); return dockHall(siteLayout(siteId), index).hall; };
