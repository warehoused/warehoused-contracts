import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DeviceEvent, LoginBody, TelemetryBatch, entityKey } from '../src/index.js';

describe('schemas', () => {
  const at = '2026-01-01T00:00:00.000Z';
  it('rejects unknown event types and extra fields', () => {
    const ok = { id: randomUUID(), at, type: 'gate.arrived', truckId: 'TRK-1', siteId: 'WH-01' };
    expect(DeviceEvent.safeParse(ok).success).toBe(true);
    expect(DeviceEvent.safeParse({ ...ok, type: 'gate.exploded' }).success).toBe(false);
    expect(DeviceEvent.safeParse({ ...ok, admin: true }).success).toBe(false);
  });
  it('rejects positions off the planet', () => {
    const p = { id: 'TRK-1', kind: 'truck', x: 1, z: 1, h: 0, v: 10 };
    expect(TelemetryBatch.safeParse({ seq: 1, clock: at, positions: [p] }).success).toBe(true);
    expect(TelemetryBatch.safeParse({ seq: 1, clock: at, positions: [{ ...p, x: 1e9 }] }).success).toBe(false);
    expect(TelemetryBatch.safeParse({ seq: 1, clock: at, positions: [{ ...p, x: NaN }] }).success).toBe(false);
  });
  it('requires a real email', () => expect(LoginBody.safeParse({ email: 'x', password: 'y' }).success).toBe(false));
  it('keys stock by site and sku', () => expect(entityKey('stock', { siteId: 'A', skuId: 'B' } as never)).toBe('A:B'));
});
