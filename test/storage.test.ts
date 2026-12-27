import { describe, expect, it } from 'vitest';
import { AREAS, defaultAisles, parsePlace, placePoint, rackCapacity, RACK, reachPose, checkerPose, SITE_LAYOUTS, sitePlaces, YARD } from '../src/index.js';

describe.each(SITE_LAYOUTS)('inside $id', (site) => {
  const { width, depth, height } = site.building;
  const points = sitePlaces(site.id).map((id) => ({ id, place: parsePlace(id), p: placePoint(site, parsePlace(id)) }));
  it('keeps every pallet inside the walls and apart from the others', () => {
    const inside = points.filter((x) => x.place.kind !== 'yard');
    for (const { p } of inside) {
      expect(Math.abs(p.x) + 0.9).toBeLessThan(width / 2);
      expect(p.z - 0.9).toBeGreaterThan(YARD.dockWallZ - depth);
      expect(p.z + 0.9).toBeLessThan(YARD.dockWallZ);
      expect(p.y + 1.8).toBeLessThan(height);
    }
    const seen = new Map<string, string>();
    for (const { id, p } of points) { const key = [p.x, p.y, p.z].map((n) => n.toFixed(2)).join(); expect(seen.get(key)).toBeUndefined(); seen.set(key, id); }
    const floor = points.filter((x) => x.p.y < 1);
    for (const a of floor) for (const b of floor) if (a.id < b.id) expect(Math.max(Math.abs(a.p.x - b.p.x), Math.abs(a.p.z - b.p.z))).toBeGreaterThan(1.79);
  });
  it('has dry, cooler and frozen aisles in unbroken blocks', () => {
    const areas = defaultAisles(site.id).map((a) => a.area);
    expect(new Set(areas)).toEqual(new Set(AREAS));
    expect(areas.filter((a, i) => a !== areas[i - 1])).toHaveLength(3);
    expect(rackCapacity(defaultAisles(site.id))).toBe(points.filter((x) => x.place.kind === 'rack').length);
  });
  it('parks its equipment clear of the lanes', () => {
    for (const pose of [reachPose(site, 0), reachPose(site, 3), checkerPose(site)]) {
      expect(pose.x).toBeGreaterThan(-width / 2 + 1);
      for (const x of points.filter((q) => q.place.kind === 'lane')) expect(Math.max(Math.abs(x.p.x - pose.x), Math.abs(x.p.z - pose.z))).toBeGreaterThan(1.2);
    }
  });
});
it('knows the weight limit of every level', () => { for (const s of SITE_LAYOUTS) for (const a of defaultAisles(s.id)) expect(RACK.maxKg[a.levels - 1]).toBeGreaterThan(0); });
it('refuses ids that are not places', () => expect(() => parsePlace('WH-02-D1')).toThrow());
