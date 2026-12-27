import { z } from 'zod';

/** Reported by the API at /api/v1/meta. Additive changes only within a major version. */
export const CONTRACT_VERSION = '0.1.0';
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
export const SiteDto = z.object({
  id, name: z.string(), kind: z.enum(['general', 'distribution', 'cold', 'crossdock', 'automated']),
  address: z.string(), capacity: z.number().int(),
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
  id, siteId: id, model: z.string(), operator: z.string(), slot: z.number().int(),
  status: z.enum(['idle', 'working', 'charging', 'recalled', 'fault']),
  taskId: id.nullable(), dockId: id.nullable(), movesToday: z.number().int(), version,
});
export type ForkliftDto = z.infer<typeof ForkliftDto>;

export const Spot = z.discriminatedUnion('type', [
  z.object({ type: z.literal('dock'), dockId: id }),
  z.object({ type: z.literal('door'), dockId: id }),
  z.object({ type: z.literal('slot'), slot: z.number().int().min(0).max(8) }),
]);
export type Spot = z.infer<typeof Spot>;

export const TaskDto = z.object({
  id, siteId: id, kind: z.enum(['load', 'unload', 'move']),
  status: z.enum(['pending', 'assigned', 'done', 'cancelled']),
  forkliftId: id.nullable(), palletId: id, shipmentId: id.nullable(), truckId: id.nullable(), dockId: id.nullable(),
  from: Spot, to: Spot, look: z.string(), version,
});
export type TaskDto = z.infer<typeof TaskDto>;

export const ShipmentStatus = z.enum(['confirmed', 'picked', 'loaded', 'in_transit', 'delivered']);
export type ShipmentStatus = z.infer<typeof ShipmentStatus>;
export const ShipmentDto = z.object({
  id, customer: z.string(), carrier: z.string(), truckId: id,
  originSiteId: id.nullable(), destSiteId: id.nullable(), origin: z.string(), destination: z.string(),
  status: ShipmentStatus, held: z.boolean(), pallets: z.number().int(), weightKg: z.number(),
  dueAt: iso, confirmedAt: iso, pickedAt: iso.nullable(), loadedAt: iso.nullable(), departedAt: iso.nullable(), deliveredAt: iso.nullable(),
  version,
});
export type ShipmentDto = z.infer<typeof ShipmentDto>;

export const PalletLook = z.enum(['carton', 'blue', 'white', 'crate', 'drum']);
export type PalletLook = z.infer<typeof PalletLook>;
export const PalletDto = z.object({
  id, siteId: id.nullable(), skuId: id, sku: z.string(), category: z.string(), look: PalletLook,
  units: z.number().int(), weightKg: z.number(), lot: z.string(), receivedAt: iso.nullable(),
  status: z.enum(['stored', 'staged', 'reserved', 'moving', 'in_transit', 'shipped']),
  slot: z.number().int().nullable(), location: z.string(), shipmentId: id.nullable(), version,
});
export type PalletDto = z.infer<typeof PalletDto>;

export const StockLineDto = z.object({
  siteId: id, skuId: id, sku: z.string(), category: z.string(), look: PalletLook,
  pallets: z.number().int(), units: z.number().int(), minPallets: z.number().int(),
  status: z.enum(['in_stock', 'low', 'out']),
});
export type StockLineDto = z.infer<typeof StockLineDto>;

export const AlertDto = z.object({
  id, siteId: id, kind: z.enum(['low_stock', 'late_truck', 'low_battery', 'dock_congestion', 'dock_blocked', 'forklift_fault']),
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
export const DemoSpeedBody = z.strictObject({ speed: z.union([z.literal(1), z.literal(4), z.literal(10)]).optional(), paused: z.boolean().optional() });
export const IncidentBody = z.strictObject({ siteId: id, kind: z.enum(['dock_blocked', 'forklift_fault', 'truck_delay']) });
export const CreateDeviceKeyBody = z.strictObject({ name: z.string().min(1).max(80), siteIds: z.array(id).min(1).nullable() });

export const Suggestion = z.object({ id, score: z.number(), reasons: z.array(z.string()), recommended: z.boolean() });
export type Suggestion = z.infer<typeof Suggestion>;

export const SearchHit = z.object({
  type: z.enum(['site', 'truck', 'forklift', 'pallet', 'shipment', 'dock']), id, title: z.string(), subtitle: z.string(), siteId: id.nullable(),
});
export type SearchHit = z.infer<typeof SearchHit>;

// ---------------------------------------------------------------- telemetry
export const Position = z.object({
  id, kind: z.enum(['truck', 'forklift']), x: coord, z: coord, h: z.number().finite(),
  /** km/h */ v: z.number().finite().min(0).max(200),
  /** Battery %, forklifts only. */ b: z.number().min(0).max(100).optional(),
  /** Look of the pallet being carried. */ c: PalletLook.optional(),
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
  z.object({ type: z.literal('truck.delay'), truckId: id, seconds: z.number() }),
  z.object({ type: z.literal('order.accepted'), truckId: id, shipmentId: id, originSiteId: id.nullable(), destSiteId: id.nullable(), pallets: z.number().int() }),
  z.object({ type: z.literal('order.rejected'), truckId: id, reason: z.string() }),
  z.object({ type: z.literal('forklift.task'), forkliftId: id, task: TaskDto }),
  z.object({ type: z.literal('forklift.cancel'), forkliftId: id, taskId: id }),
  z.object({ type: z.literal('forklift.fault'), forkliftId: id, seconds: z.number() }),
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
  trucks: z.array(TruckDto), forklifts: z.array(ForkliftDto), visits: z.array(VisitDto),
  tasks: z.array(TaskDto), shipments: z.array(ShipmentDto), positions: z.array(Position),
  /** Highest telemetry sequence accepted from this key. */
  telemetrySeq: z.number().int(),
});
export type DeviceBootstrap = z.infer<typeof DeviceBootstrap>;

// ---------------------------------------------------------------- live updates
export const entitySchemas = {
  dock: DockDto, visit: VisitDto, truck: TruckDto, forklift: ForkliftDto, task: TaskDto,
  shipment: ShipmentDto, pallet: PalletDto, stock: StockLineDto, alert: AlertDto, kpi: KpiDto,
} as const;
export type EntityType = keyof typeof entitySchemas;
export type EntityMap = { [K in EntityType]: z.infer<(typeof entitySchemas)[K]> };

export interface Snapshot {
  clock: string; speed: number; paused: boolean; simulatorOnline: boolean;
  sites: SiteDto[]; positions: Position[]; routes: Route[];
  entities: { [K in EntityType]: EntityMap[K][] };
}
export type ServerMessage =
  | { t: 'snapshot'; seq: number; data: Snapshot }
  | { [K in EntityType]: { t: 'upsert'; seq: number; entity: K; data: EntityMap[K] } }[EntityType]
  | { t: 'status'; seq: number; speed: number; paused: boolean; simulatorOnline: boolean }
  | { t: 'positions'; clock: string; positions: Position[]; routes?: Route[] };

export const ClientMessage = z.discriminatedUnion('t', [z.strictObject({ t: z.literal('sync') })]);
export type ClientMessage = z.infer<typeof ClientMessage>;

/** Key an entity is stored under. Stock and KPI rows have no id of their own. */
export function entityKey(entity: EntityType, data: EntityMap[EntityType]): string {
  if (entity === 'stock') return `${(data as StockLineDto).siteId}:${(data as StockLineDto).skuId}`;
  if (entity === 'kpi') return (data as KpiDto).siteId;
  return (data as { id: string }).id;
}
