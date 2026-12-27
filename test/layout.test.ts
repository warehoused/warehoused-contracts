import { describe, expect, it } from 'vitest';
import {
  EDGES, LOT, ROAD, SITE_LAYOUTS, YARD, dockX, dockedPose, parkingPose, parseDockId, dockId, pathLength, routeToEdge, routeToGate, toWorld, type Vec2,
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
      const gate = toWorld(site, YARD.gateIn);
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
      const gate = toWorld(site, YARD.gateOut);
      for (const e of EDGES) {
        const route = routeToEdge(site.id, e);
        expect(Math.hypot(route[0]!.x - gate.x, route[0]!.z - gate.z)).toBeLessThan(0.1);
        expect(route.every(onRoad)).toBe(true);
        expect(maxTurn(route)).toBeLessThan(0.6);
      }
    });
    it(`${site.id}: docks, parking and slots fit the lot`, () => {
      expect(Math.abs(dockX(site, 0))).toBeLessThan(site.building.width / 2 - 4);
      expect(dockedPose(site, 0).z).toBeLessThan(YARD.laneZ);
      expect(parkingPose(site, 4).x).toBeGreaterThan(-LOT.width / 2);
      for (const s of YARD.palletSlots) expect(s.x).toBeLessThan(LOT.width / 2);
    });
  }
  it('drives on the right', () => {
    const eastbound = routeToGate('W', 'WH-03');
    expect(eastbound[1]!.z).toBeGreaterThan(0);
    const westbound = routeToGate('E', 'WH-01');
    expect(westbound[1]!.z).toBeLessThan(0);
  });
  it('round-trips dock ids', () => expect(parseDockId(dockId('WH-04', 2))).toEqual({ siteId: 'WH-04', index: 2 }));
});
