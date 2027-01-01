import { describe, expect, it } from 'vitest';
import {
  EDGES, LOT, ROAD, SITE_LAYOUTS, YARD, dockX, dockedPose, docksOf, gateIn, gateOut, lotWidth, parseDockId, yardSlot, YARD_SLOTS, dockId, pathLength, routeToEdge, routeToGate, toWorld, type Vec2,
} from '../src/index.js';

const maxTurn = (p: Vec2[]) => {
  let worst = 0;
  for (let i = 2; i < p.length; i++) {
    const a = Math.atan2(p[i - 1]!.x - p[i - 2]!.x, p[i - 1]!.z - p[i - 2]!.z);
    const b = Math.atan2(p[i]!.x - p[i - 1]!.x, p[i]!.z - p[i - 1]!.z);
    worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))));
  }
  return worst;
};
const onRoad = (p: Vec2) => Math.abs(p.z) <= LOT.roadZ - LOT.fenceZ + 0.1 || ROAD.crossX.some((x) => Math.abs(p.x - x) <= ROAD.width / 2);

describe('routes', () => {
  const others = (id: string) => SITE_LAYOUTS.filter((s) => s.id !== id);
  for (const site of SITE_LAYOUTS) {
    it(`${site.id}: every way in ends at the gate, on the road, without sharp turns`, () => {
      const gate = toWorld(site, gateIn(site));
      for (const from of [...EDGES, ...others(site.id).map((s) => ({ siteId: s.id }))]) {
        const route = routeToGate(from, site.id);
        const end = route.at(-1)!;
        expect(Math.hypot(end.x - gate.x, end.z - gate.z)).toBeLessThan(0.1);
        expect(route.every(onRoad)).toBe(true);
        expect(maxTurn(route)).toBeLessThan(0.6);
        expect(pathLength(route)).toBeGreaterThan(20);
      }
    });
    it(`${site.id}: every way out starts at the exit gate and stays on the road`, () => {
      const gate = toWorld(site, gateOut(site));
      for (const e of EDGES) {
        const route = routeToEdge(site.id, e);
        expect(Math.hypot(route[0]!.x - gate.x, route[0]!.z - gate.z)).toBeLessThan(0.1);
        expect(route.every(onRoad)).toBe(true);
        expect(maxTurn(route)).toBeLessThan(0.6);
      }
    });
    it(`${site.id}: docks, gates and yard slots fit the lot, and every dock belongs to a hall`, () => {
      const half = site.building.width / 2, docks = Array.from({ length: docksOf(site) }, (_, i) => dockX(site, i));
      expect(docks).toEqual([...docks].sort((a, b) => a - b));
      for (const x of docks) { expect(Math.abs(x)).toBeLessThan(half - 6); expect(site.halls.some((h) => Math.abs(x - h.x) < h.width / 2 - 6)).toBe(true); }
      for (let i = 1; i < docks.length; i++) expect(docks[i]! - docks[i - 1]!).toBeGreaterThanOrEqual(YARD.dockSpacing);
      expect(dockedPose(site, 0).z).toBeLessThan(YARD.laneZ);
      for (const g of [gateIn(site), gateOut(site)]) expect(Math.abs(g.x)).toBeLessThan(lotWidth(site) / 2);
      for (let i = 0; i < YARD_SLOTS; i++) expect(yardSlot(site, i).x).toBeLessThan(half);
      expect(() => dockX(site, docks.length)).toThrow();
    });
  }
  it('drives on the right', () => {
    const eastbound = routeToGate('W', 'WH-01');
    expect(eastbound[1]!.z).toBeGreaterThan(0);
    const westbound = routeToGate('E', 'WH-01');
    expect(westbound[1]!.z).toBeLessThan(0);
  });
  it('round-trips dock ids', () => expect(parseDockId(dockId('WH-01', 11))).toEqual({ siteId: 'WH-01', index: 11 }));
});
