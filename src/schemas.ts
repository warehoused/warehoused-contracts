import { z } from 'zod';
import { AREAS } from './layout.js';
import { SPEEDS } from './storage.js';

/** Reported by the API at /api/v1/meta. Additive changes only within a major version. */
export const CONTRACT_VERSION = '0.5.0';
/** Yard clock minutes pass this many times faster than vehicles move at 1x. */
export const CLOCK_SCALE = 10;

const id = z.string().min(1).max(64);
const iso = z.iso.datetime();
const version = z.number().int().nonnegative();
const coord = z.number().finite().min(-2000).max(2000);

// ---------------------------------------------------------------- identity
export const Role = z.enum(['admin', 'manager', 'operator', 'viewer']);
export type Role = z.infer<typeof Role>;
export const ROLE_RANK: Record<Role, number> = { viewer: 0, operator: 1, manager: 2, admin: 3 };

export const LoginBody = z.strictObject({ email: z.email().max(200), password: z.string().min(1).max(200) });
export const UserDto = z.object({
  id, email: z.string(), name: z.string(), role: Role,
  /** null means every site. */
  sites: z.array(id).nullable(),
});
export type UserDto = z.infer<typeof UserDto>;

// ---------------------------------------------------------------- entities
export const AreaName = z.enum(AREAS);
export const SpeedClass = z.enum(SPEEDS);
/**
 * reach: aisle truck for full pallets. triple and jack: pallet jacks for three pallets or one, for picking cases.
 * dock: pallet jack that serves the trucks. picker: lifts a person to count high positions. The others are people on foot.
 */
export const EquipmentKind = z.enum(['reach', 'triple', 'jack', 'dock', 'picker', 'checker', 'packer', 'supervisor']);
export type EquipmentKind = z.infer<typeof EquipmentKind>;

export const SiteLayoutDto = z.object({
  id, name: z.string(), center: z.object({ x: z.number(), z: z.number() }), flipped: z.boolean(),
  building: z.object({ width: z.number(), depth: z.number(), height: z.number() }),
  halls: z.array(z.object({
    code: z.string().regex(/^[A-Z]$/), area: z.enum(AREAS), x: z.number(), width: z.number(), docks: z.number().int().positive(),
    aisles: z.number().int().min(1).max(26), baysPerSide: z.number().int().min(1).max(49), levels: z.number().int().min(1).max(6),
  })).min(1),
});
export const SiteDto = z.object({
  id, name: z.string(), kind: z.enum(['general', 'distribution', 'cold', 'crossdock', 'automated']),
  address: z.string(), capacity: z.number().int(), layout: SiteLayoutDto, layoutVersion: z.number().int(),
});
export type SiteDto = z.infer<typeof SiteDto>;

export const DockDto = z.object({
  id, siteId: id, index: z.number().int(), name: z.string(),
  status: z.enum(['available', 'reserved', 'occupied', 'blocked']),
  truckId: id.nullable(), blockedUntil: iso.nullable(), version,
});
export type DockDto = z.infer<typeof DockDto>;

export const VisitDto = z.object({
  id, siteId: id, truckId: id, shipmentId: id, purpose: z.enum(['load', 'unload']),
  state: z.enum(['queued', 'assigned', 'docked', 'complete', 'departed']),
  dockId: id.nullable(), stageSlot: z.number().int().nullable(),
  total: z.number().int(), done: z.number().int(), arrivedAt: iso, version,
});
export type VisitDto = z.infer<typeof VisitDto>;

export const TruckDto = z.object({
  id, carrier: z.string(), driver: z.string(), plate: z.string(),
  status: z.enum(['off_site', 'en_route', 'queued', 'docking', 'loading', 'unloading', 'departing', 'in_transit']),
  /** Site the truck is at or heading to. */
  siteId: id.nullable(), shipmentId: id.nullable(), version,
});
export type TruckDto = z.infer<typeof TruckDto>;

export const ForkliftDto = z.object({
  id, siteId: id, hall: z.string(), kind: EquipmentKind, model: z.string(), operator: z.string(), slot: z.number().int(),
  status: z.enum(['idle', 'working', 'charging', 'recalled', 'fault']),
  taskId: id.nullable(), dockId: id.nullable(), movesToday: z.number().int(), version,
});
export type ForkliftDto = z.infer<typeof ForkliftDto>;

export const Spot = z.discriminatedUnion('type', [
  z.object({ type: z.literal('dock'), dockId: id }),
  /** See parsePlace: a rack position, lane spot, quarantine spot or yard slot. */
  z.object({ type: z.literal('place'), placeId: id }),
]);
export type Spot = z.infer<typeof Spot>;

/**
 * unload: truck to lane. check: count it there. putaway: lane to rack. pick: rack to lane.
 * load: lane to truck. quarantine: lane or rack to quarantine. move: between a lane and a yard slot.
 * case: loose cases from pick faces onto a mixed pallet, then to a lane. wrap: wrap and check that pallet there. replenish: rack to pick face. count: count it where it stands.
 */
export const TaskKind = z.enum(['unload', 'check', 'putaway', 'pick', 'load', 'quarantine', 'move', 'case', 'wrap', 'replenish', 'count']);
export type TaskKind = z.infer<typeof TaskKind>;
/** Cases to take from one pick face. */
export const TaskStop = z.object({ placeId: id, palletId: id, skuId: id, units: z.number().int() });
export type TaskStop = z.infer<typeof TaskStop>;
export const TaskDto = z.object({
  id, siteId: id, kind: TaskKind,
  status: z.enum(['pending', 'assigned', 'done', 'cancelled']),
  forkliftId: id.nullable(), palletId: id, shipmentId: id.nullable(), truckId: id.nullable(), dockId: id.nullable(),
  /** `to` is null until someone starts the task, because the best place is chosen then. */
  from: Spot, to: Spot.nullable(), look: z.string(),
  /** For a count: what the system believes. A counter must not be shown it. */
  units: z.number().int(), stops: z.array(TaskStop).nullable(), priority: z.number().int(), version,
});
export type TaskDto = z.infer<typeof TaskDto>;

export const ShipmentStatus = z.enum(['confirmed', 'picked', 'loaded', 'in_transit', 'delivered']);
export type ShipmentStatus = z.infer<typeof ShipmentStatus>;
export const ShipmentDto = z.object({
  id, customer: z.string(), carrier: z.string(), truckId: id,
  originSiteId: id.nullable(), destSiteId: id.nullable(), origin: z.string(), destination: z.string(),
  /** The part of the building its goods come from or go to. */
  hall: z.string().nullable(), status: ShipmentStatus, held: z.boolean(), pallets: z.number().int(), weightKg: z.number(),
  dueAt: iso, confirmedAt: iso, pickedAt: iso.nullable(), loadedAt: iso.nullable(), departedAt: iso.nullable(), deliveredAt: iso.nullable(),
  version,
});
export type ShipmentDto = z.infer<typeof ShipmentDto>;

export const PalletLook = z.enum(['carton', 'blue', 'white', 'crate', 'drum']);
export type PalletLook = z.infer<typeof PalletLook>;
/** Cases of one product on a mixed pallet. `lot` is known once they are picked. */
export const CaseLine = z.object({ skuId: id, sku: z.string(), units: z.number().int(), lot: z.string().nullable() });
export type CaseLine = z.infer<typeof CaseLine>;
export const HoldReason = z.enum(['damaged', 'expired']);
export type HoldReason = z.infer<typeof HoldReason>;
export const PalletDto = z.object({
  id, siteId: id.nullable(), skuId: id, sku: z.string(), category: z.string(), look: PalletLook,
  area: AreaName, speed: SpeedClass,
  units: z.number().int(), weightKg: z.number(), lot: z.string(), receivedAt: iso.nullable(),
  /**
   * received: in a lane waiting for a check or putaway. packing: picked, and waiting to be wrapped. ready: in a lane waiting for its truck. staged: in the yard.
   * picking: open in a pick face. blocked: damaged or expired and waiting to be taken to quarantine. used: all its cases were picked.
   */
  status: z.enum(['received', 'stored', 'reserved', 'packing', 'ready', 'staged', 'moving', 'picking', 'blocked', 'quarantine', 'in_transit', 'shipped', 'missing', 'returned', 'used', 'written_off']),
  expiresAt: iso.nullable(), countedAt: iso.nullable(),
  /** Being counted, so nobody may move it or plan with it. */
  counting: z.boolean(),
  hold: z.object({ reason: HoldReason, note: z.string(), since: iso }).nullable(),
  /** Set for mixed pallets only. */
  contents: z.array(CaseLine).nullable(),
  placeId: id.nullable(), slot: z.number().int().nullable(), location: z.string(), shipmentId: id.nullable(), version,
});
export type PalletDto = z.infer<typeof PalletDto>;

export const StockLineDto = z.object({
  siteId: id, skuId: id, sku: z.string(), category: z.string(), look: PalletLook, area: AreaName, speed: SpeedClass,
  pallets: z.number().int(), units: z.number().int(), minPallets: z.number().int(),
  status: z.enum(['in_stock', 'low', 'out']),
});
export type StockLineDto = z.infer<typeof StockLineDto>;

/** One position a pallet can stand in. Each holds one pallet. */
export const PlaceDto = z.object({
  id, siteId: id, kind: z.enum(['rack', 'lane', 'hold', 'yard']),
  /** reserved: a pallet is on its way. */
  status: z.enum(['free', 'reserved', 'occupied']),
  palletId: id.nullable(), skuId: id.nullable(), since: iso.nullable(), expiresAt: iso.nullable(), countedAt: iso.nullable(),
  /** Product whose loose cases are picked here. */
  face: id.nullable(), version,
});
export type PlaceDto = z.infer<typeof PlaceDto>;
export const AisleDto = z.object({ id, siteId: id, letter: z.string(), area: AreaName, speed: SpeedClass, levels: z.number().int(), status: z.enum(['open', 'closed']),
  /** Ground level holds pick faces for loose cases. */ picks: z.boolean(), version });
export type AisleDto = z.infer<typeof AisleDto>;
export const SkuDto = z.object({ id, name: z.string(), category: z.string(), look: PalletLook, area: AreaName, speed: SpeedClass, unitsPerPallet: z.number().int(), shelfDays: z.number().int().nullable(),
  /** Consumer units in a case, its weight, and the days a customer must still get. */
  unitsPerCase: z.number().int(), caseKg: z.number(), minDays: z.number().int(),
  allergens: z.array(z.string()), odour: z.enum(['strong', 'absorbs']).nullable() });
/** Someone who works in a warehouse. Equipment is assigned to people, not the other way round. */
export const PersonDto = z.object({ id, siteId: id, name: z.string(), role: z.enum(['selector', 'forklift_driver', 'dock_worker', 'receiver', 'counter', 'packer', 'supervisor']), shift: z.enum(['early', 'late', 'night']), hall: z.string().nullable() });
export type PersonDto = z.infer<typeof PersonDto>;
export type SkuDto = z.infer<typeof SkuDto>;
/** Everything needed to draw the inside of one building. */
export const InteriorDto = z.object({ siteId: id, aisles: z.array(AisleDto), places: z.array(PlaceDto), skus: z.array(SkuDto) });
export type InteriorDto = z.infer<typeof InteriorDto>;

export const ReceiptLineDto = z.object({
  palletId: id, skuId: id, sku: z.string(), look: PalletLook, expected: z.number().int(), counted: z.number().int().nullable(),
  state: z.enum(['expected', 'unloaded', 'checked', 'stored', 'quarantined', 'missing', 'returned']),
  issue: z.enum(['short', 'over', 'damaged', 'missing']).nullable(), resolution: z.enum(['accepted', 'released', 'returned', 'written_off']).nullable(),
});
export type ReceiptLineDto = z.infer<typeof ReceiptLineDto>;
export const ReceiptDto = z.object({
  id, siteId: id, shipmentId: id, truckId: id, supplier: z.string(),
  status: z.enum(['expected', 'unloading', 'checking', 'putaway', 'closed']),
  lines: z.array(ReceiptLineDto), openIssues: z.number().int(), createdAt: iso, arrivedAt: iso.nullable(), checkedAt: iso.nullable(), closedAt: iso.nullable(), version,
});
export type ReceiptDto = z.infer<typeof ReceiptDto>;

export const MovementDto = z.object({
  id: z.number().int(), at: iso, siteId: id, palletId: id, skuId: id, sku: z.string(), lot: z.string(),
  kind: z.enum(['receive', 'putaway', 'pick', 'ship', 'move', 'quarantine', 'release', 'return', 'adjust', 'case', 'replenish', 'block', 'write_off', 'count']),
  from: z.string(), to: z.string(),
  /** Units the row is about, and how it changed pallets and units on hand. */
  units: z.number().int(), palletDelta: z.number().int(), unitDelta: z.number().int(), reason: z.string(), actor: z.string(),
});
export type MovementDto = z.infer<typeof MovementDto>;

/** One count of one position. */
export const CountDto = z.object({
  id, siteId: id, placeId: id, palletId: id, skuId: id, sku: z.string(), unitsPerPallet: z.number().int(),
  reason: z.enum(['scheduled', 'requested']),
  /** recount: the first count differed too much, so someone counts again. review: a manager decides. */
  status: z.enum(['counting', 'recount', 'review', 'done']),
  /** What the system believed. Null until it was counted, because counts are blind. */
  expected: z.number().int().nullable(), counted: z.number().int().nullable(),
  outcome: z.enum(['match', 'adjusted', 'approved', 'rejected', 'cancelled']).nullable(),
  openedAt: iso, closedAt: iso.nullable(), actor: z.string().nullable(), version,
});
export type CountDto = z.infer<typeof CountDto>;

export const AlertDto = z.object({
  id, siteId: id, kind: z.enum(['low_stock', 'late_truck', 'low_battery', 'dock_congestion', 'dock_blocked', 'forklift_fault', 'receipt_issue', 'area_full', 'count_review', 'stock_expired', 'face_low']),
  severity: z.enum(['info', 'warning', 'critical']), title: z.string(), detail: z.string(),
  entity: z.object({ type: z.string(), id }), openedAt: iso, ackedAt: iso.nullable(), resolvedAt: iso.nullable(), version,
});
export type AlertDto = z.infer<typeof AlertDto>;

export const KpiDto = z.object({
  siteId: id, stockOnHand: z.number().int(), stockDelta: z.number().int(), capacity: z.number().int(),
  trucksOnSite: z.number().int(), trucksInbound: z.number().int(),
  onTimePct: z.number(), onTimeDelta: z.number(), openShipments: z.number().int(), deliveredToday: z.number().int(),
});
export type KpiDto = z.infer<typeof KpiDto>;

export const AuditDto = z.object({
  id: z.number().int(), at: iso, actor: z.string(), role: z.string(), action: z.string(),
  target: z.string(), siteId: id.nullable(), detail: z.record(z.string(), z.unknown()),
});
export type AuditDto = z.infer<typeof AuditDto>;

// ---------------------------------------------------------------- operator commands
const expectedVersion = z.number().int().nonnegative();
export const AssignDockBody = z.strictObject({ dockId: id, expectedVersion });
export const DispatchForkliftBody = z.strictObject({ dockId: id, expectedVersion });
export const VersionBody = z.strictObject({ expectedVersion });
export const HoldBody = z.strictObject({ held: z.boolean(), expectedVersion });
export const MovePalletBody = z.strictObject({ to: z.union([z.literal('storage'), z.number().int().min(0).max(8)]), expectedVersion });
export const PutawayBody = z.strictObject({ placeId: id, expectedVersion });
export const AisleBody = z.strictObject({ area: AreaName, speed: SpeedClass, levels: z.number().int().min(1).max(6), status: z.enum(['open', 'closed']), picks: z.boolean(), expectedVersion });
export const AislePreview = z.object({ allowed: z.boolean(), problems: z.array(z.string()), effects: z.array(z.string()), positions: z.number().int(), occupied: z.number().int() });
export type AislePreview = z.infer<typeof AislePreview>;
/**
 * accept: keep the counted quantity. release: put a damaged pallet into stock. return: send it back.
 * Needs no version: a delivery changes all the time while it is worked on, and each pallet is decided once.
 */
export const ResolveBody = z.strictObject({ palletId: id, action: z.enum(['accept', 'release', 'return']) });
export const DamageBody = z.strictObject({ note: z.string().trim().max(200), expectedVersion });
/** Expired goods can only be written off, and only a manager may do that. */
export const HoldDecisionBody = z.strictObject({ action: z.enum(['release', 'return', 'write_off']), expectedVersion });
export const CountBody = z.strictObject({ placeId: id });
/** approve: correct the stock to what was counted. Otherwise it is counted once more. */
export const CountDecisionBody = z.strictObject({ approve: z.boolean(), expectedVersion });
export const DemoSpeedBody = z.strictObject({ speed: z.union([z.literal(1), z.literal(4), z.literal(10)]).optional(), paused: z.boolean().optional() });
export const IncidentBody = z.strictObject({ siteId: id, kind: z.enum(['dock_blocked', 'forklift_fault', 'truck_delay', 'pallet_damaged', 'lot_expired', 'bin_miscounted']) });
export const CreateDeviceKeyBody = z.strictObject({ name: z.string().min(1).max(80), siteIds: z.array(id).min(1).nullable() });

export const Suggestion = z.object({ id, score: z.number(), reasons: z.array(z.string()), recommended: z.boolean() });
export type Suggestion = z.infer<typeof Suggestion>;

export const SearchHit = z.object({
  type: z.enum(['site', 'truck', 'forklift', 'pallet', 'shipment', 'dock', 'place', 'receipt', 'count']), id, title: z.string(), subtitle: z.string(), siteId: id.nullable(),
});
export type SearchHit = z.infer<typeof SearchHit>;

// ---------------------------------------------------------------- telemetry
export const Position = z.object({
  id, kind: z.enum(['truck', ...EquipmentKind.options]), x: coord, z: coord, h: z.number().finite(),
  /** km/h */ v: z.number().finite().min(0).max(200),
  /** Battery %, forklifts only. */ b: z.number().min(0).max(100).optional(),
  /** Aisle trucks: height of the forks, and how far they reach sideways. */ y: z.number().finite().min(0).max(20).optional(), r: z.number().finite().min(-4).max(4).optional(),
  /** Look of the pallet being carried, and how many there are if more than one. */ c: PalletLook.optional(), n: z.number().int().min(1).max(3).optional(),
  /** Estimated arrival, or end of the current step. */ eta: iso.optional(),
  /** Vehicle is off the map and should not be drawn. */ hidden: z.boolean().optional(),
});
export type Position = z.infer<typeof Position>;
export const Route = z.object({ id, points: z.array(z.tuple([coord, coord])).max(200) });
export type Route = z.infer<typeof Route>;

export const TelemetryBatch = z.strictObject({
  seq: z.number().int().positive(), clock: iso,
  positions: z.array(Position).max(200), routes: z.array(Route).max(100).optional(),
});
export type TelemetryBatch = z.infer<typeof TelemetryBatch>;

// ---------------------------------------------------------------- device events and commands
const base = { id: z.uuid(), at: iso };
export const DeviceEvent = z.discriminatedUnion('type', [
  z.strictObject({
    ...base, type: z.literal('order.received'), truckId: id, carrier: z.string().max(60), customer: z.string().max(100),
    originSiteId: id.nullable(), destSiteId: id.nullable(), origin: z.string().max(100), destination: z.string().max(100),
    /** The part of the building that handles it. The first one if left out. */
    hall: z.string().max(1).optional(),
    pallets: z.number().int().min(1).max(12), dueAt: iso,
  }),
  z.strictObject({ ...base, type: z.literal('shipment.picked'), shipmentId: id }),
  z.strictObject({ ...base, type: z.literal('shipment.collected'), shipmentId: id }),
  z.strictObject({ ...base, type: z.literal('truck.inbound'), truckId: id, siteId: id }),
  z.strictObject({ ...base, type: z.literal('gate.arrived'), truckId: id, siteId: id }),
  z.strictObject({ ...base, type: z.literal('dock.arrived'), truckId: id, dockId: id }),
  z.strictObject({ ...base, type: z.literal('dock.departed'), truckId: id, dockId: id }),
  z.strictObject({ ...base, type: z.literal('gate.departed'), truckId: id, siteId: id }),
  z.strictObject({ ...base, type: z.literal('truck.delivered'), truckId: id, shipmentId: id }),
  z.strictObject({ ...base, type: z.literal('pallet.scanned'), taskId: id, forkliftId: id }),
  z.strictObject({ ...base, type: z.literal('pallet.checked'), taskId: id, forkliftId: id, units: z.number().int().min(0).max(100000), damaged: z.boolean() }),
  /** An expected pallet was not on the truck. */
  z.strictObject({ ...base, type: z.literal('pallet.missing'), taskId: id, forkliftId: id }),
  z.strictObject({ ...base, type: z.literal('pallet.counted'), taskId: id, forkliftId: id, units: z.number().int().min(0).max(100000) }),
  z.strictObject({ ...base, type: z.literal('forklift.charging'), forkliftId: id, battery: z.number() }),
  z.strictObject({ ...base, type: z.literal('forklift.charged'), forkliftId: id, battery: z.number() }),
  z.strictObject({ ...base, type: z.literal('forklift.repaired'), forkliftId: id }),
]);
export type DeviceEvent = z.infer<typeof DeviceEvent>;
export type DeviceEventType = DeviceEvent['type'];
/** Omit that keeps the union, for building events without the envelope. */
export type DeviceEventInput = DeviceEvent extends infer E ? (E extends DeviceEvent ? Omit<E, 'id' | 'at'> : never) : never;
export const DeviceEventBatch = z.strictObject({ events: z.array(DeviceEvent).min(1).max(100) });

export const DeviceCommandBody = z.discriminatedUnion('type', [
  z.object({ type: z.literal('truck.stage'), truckId: id, siteId: id, slot: z.number().int() }),
  z.object({ type: z.literal('truck.dock'), truckId: id, siteId: id, dockId: id }),
  z.object({ type: z.literal('truck.depart'), truckId: id, siteId: id, nextSiteId: id.nullable() }),
  /** The goods are waiting in a lane, so the truck can come for them. */
  z.object({ type: z.literal('truck.collect'), truckId: id, siteId: id }),
  z.object({ type: z.literal('truck.delay'), truckId: id, seconds: z.number() }),
  z.object({ type: z.literal('order.accepted'), truckId: id, shipmentId: id, originSiteId: id.nullable(), destSiteId: id.nullable(), pallets: z.number().int() }),
  z.object({ type: z.literal('order.rejected'), truckId: id, reason: z.string() }),
  z.object({ type: z.literal('forklift.task'), forkliftId: id, task: TaskDto,
    /** Further pallets picked on the same trip, for equipment that carries several. */
    also: z.array(TaskDto).default([]) }),
  z.object({ type: z.literal('forklift.cancel'), forkliftId: id, taskId: id }),
  z.object({ type: z.literal('forklift.fault'), forkliftId: id, seconds: z.number() }),
  /** Simulators only: the real quantity on a pallet now differs from the records. */
  z.object({ type: z.literal('demo.disturb'), palletId: id, units: z.number().int() }),
  z.object({ type: z.literal('demo.speed'), speed: z.number(), paused: z.boolean() }),
  z.object({ type: z.literal('demo.reset') }),
]);
export type DeviceCommandBody = z.infer<typeof DeviceCommandBody>;
export const DeviceCommand = z.object({ id: z.number().int(), body: DeviceCommandBody });
export type DeviceCommand = z.infer<typeof DeviceCommand>;
export const DeviceEventReply = z.object({
  results: z.array(z.object({ id: z.string(), status: z.enum(['accepted', 'duplicate', 'rejected']), reason: z.string().optional() })),
  /** Commands these events caused. They are also pushed over the device socket. */
  commands: z.array(DeviceCommand),
});
export type DeviceEventReply = z.infer<typeof DeviceEventReply>;

export const DeviceBootstrap = z.object({
  contractVersion: z.string(), clock: iso, speed: z.number(), paused: z.boolean(), lastCommandId: z.number().int(),
  layouts: z.array(SiteLayoutDto), trucks: z.array(TruckDto), forklifts: z.array(ForkliftDto), visits: z.array(VisitDto),
  tasks: z.array(TaskDto), shipments: z.array(ShipmentDto), positions: z.array(Position),
  /** Highest telemetry sequence accepted from this key. */
  telemetrySeq: z.number().int(),
});
export type DeviceBootstrap = z.infer<typeof DeviceBootstrap>;

// ---------------------------------------------------------------- live updates
export const entitySchemas = {
  dock: DockDto, visit: VisitDto, truck: TruckDto, forklift: ForkliftDto, task: TaskDto,
  shipment: ShipmentDto, pallet: PalletDto, stock: StockLineDto, alert: AlertDto, kpi: KpiDto, receipt: ReceiptDto, aisle: AisleDto, place: PlaceDto, count: CountDto,
} as const;
export type EntityType = keyof typeof entitySchemas;
export type EntityMap = { [K in EntityType]: z.infer<(typeof entitySchemas)[K]> };

export interface Snapshot {
  clock: string; speed: number; paused: boolean; simulatorOnline: boolean;
  sites: SiteDto[]; positions: Position[]; routes: Route[];
  /** Places are too many to include. Send a `view` message and load the interior of one site. */
  entities: { [K in Exclude<EntityType, 'place'>]: EntityMap[K][] };
}
export type ServerMessage =
  | { t: 'snapshot'; seq: number; data: Snapshot }
  | { [K in EntityType]: { t: 'upsert'; seq: number; entity: K; data: EntityMap[K] } }[EntityType]
  | { t: 'status'; seq: number; speed: number; paused: boolean; simulatorOnline: boolean }
  | { t: 'positions'; clock: string; positions: Position[]; routes?: Route[] };

export const ClientMessage = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('sync') }),
  /** Starts or stops updates about the places inside one building. */
  z.strictObject({ t: z.literal('view'), siteId: id.nullable() }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

/** Key an entity is stored under. Stock and KPI rows have no id of their own. */
export function entityKey(entity: EntityType, data: EntityMap[EntityType]): string {
  if (entity === 'stock') return `${(data as StockLineDto).siteId}:${(data as StockLineDto).skuId}`;
  if (entity === 'kpi') return (data as KpiDto).siteId;
  return (data as { id: string }).id;
}
