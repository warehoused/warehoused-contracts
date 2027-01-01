import { describe, expect, it } from 'vitest';
import { AREAS, clash, defaultAisles, parsePlace, placePoint, rackCapacity, RACK, aislesOf, countTolerance, freshness, minDaysLeft, homePose, northZ, placeHall, placeName, rackBackZ, SOUTH_Z, SITE_LAYOUTS, sitePlaces, YARD } from '../src/index.js';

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
    let closest = Infinity;
    for (const a of floor) for (const b of floor) if (a.id < b.id) closest = Math.min(closest, Math.max(Math.abs(a.p.x - b.p.x), Math.abs(a.p.z - b.p.z)));
    expect(closest).toBeGreaterThan(1.79);
  });
  it('has one hall per area, and keeps every place inside its own', () => {
    expect(site.halls.map((h) => h.area)).toEqual([...AREAS]);
    for (const { place, p } of points) { const h = placeHall(place); expect(Math.abs(p.x - h.x) + 0.9).toBeLessThan(h.width / 2); if (place.kind === 'yard') expect(h.area).toBe('dry'); }
    for (const h of site.halls) expect(points.filter((x) => x.place.kind === 'rack' && placeHall(x.place) === h)).toHaveLength(h.aisles * h.baysPerSide * 2 * h.levels);
    expect(rackCapacity(defaultAisles(site.id))).toBe(points.filter((x) => x.place.kind === 'rack').length);
  });
  it('leaves room at both ends of the aisles', () => {
    for (const h of site.halls) {
      const lanes = Math.min(...points.filter((x) => x.place.kind === 'lane').map((x) => x.p.z)) - 0.9;
      expect(lanes - RACK.frontZ).toBeGreaterThan(7.9);
      expect(SOUTH_Z).toBeCloseTo((lanes + RACK.frontZ) / 2, 0);
      expect(rackBackZ(h) - (YARD.dockWallZ - depth)).toBeGreaterThan(7.9);
      expect(northZ(h)).toBeLessThan(rackBackZ(h));
    }
  });
  it('parks equipment and people clear of everything that stands on the floor', () => {
    const floor = points.filter((q) => q.p.y < 1);
    for (const h of site.halls) for (const pose of [homePose(h, 'reach', 0), homePose(h, 'reach', 1), homePose(h, 'picker', 0), ...[0, 1, 2, 3, 4].map((i) => homePose(h, 'triple', i)), homePose(h, 'dock', 0), homePose(h, 'dock', 1), homePose(h, 'checker', 0), homePose(h, 'packer', 0), homePose(h, 'supervisor', 0)]) {
      expect(Math.abs(pose.x - h.x)).toBeLessThan(h.width / 2 - 0.8);
      for (const x of floor) expect(Math.max(Math.abs(x.p.x - pose.x), Math.abs(x.p.z - pose.z))).toBeGreaterThan(1.2);
    }
  });
});
it('reads location codes the way they are written on the label', () => {
  expect(parsePlace('WH-01-FJ0106')).toEqual({ kind: 'rack', siteId: 'WH-01', aisle: 'FJ', bay: 1, level: 6 });
  expect(placeName('WH-01-FJ0106')).toBe('FJ0106');
  expect(aislesOf(SITE_LAYOUTS[0]!.halls[2]!)).toEqual(['FA', 'FB', 'FC', 'FD', 'FE', 'FF', 'FG', 'FH', 'FI', 'FJ']);
});
it('knows the weight limit of every level', () => { for (const s of SITE_LAYOUTS) for (const a of defaultAisles(s.id)) expect(RACK.maxKg[a.levels - 1]).toBeGreaterThan(0); });
it('refuses ids that are not places', () => expect(() => parsePlace('WH-02-D1')).toThrow());
it('knows what is too close to its date to ship', () => {
  const now = Date.parse('2026-03-01T00:00:00Z'), inDays = (n: number) => new Date(now + n * 864e5).toISOString();
  expect([minDaysLeft(null), minDaysLeft(5), minDaysLeft(60)]).toEqual([0, 1, 6]);
  expect([freshness(null, null, now), freshness(inDays(7), 60, now), freshness(inDays(5), 60, now), freshness(inDays(0), 60, now)]).toEqual(['good', 'good', 'short', 'expired']);
});
it('keeps allergens below other goods, and strong smells away from what absorbs them', () => {
  const plain = { allergens: [], odour: null }, nuts = { allergens: ['nuts'], odour: null }, coffee = { allergens: [], odour: 'strong' as const }, flour = { allergens: [], odour: 'absorbs' as const };
  const at = (goods: typeof nuts | typeof coffee | typeof plain, bay: number, level: number) => ({ ...goods, bay, level });
  expect(clash(nuts, 1, 3, [at(plain, 1, 2)])).toContain('Allergens');
  expect(clash(plain, 1, 1, [at(nuts, 1, 4)])).toContain('Allergens');
  expect([clash(nuts, 1, 1, [at(plain, 1, 2)]), clash(nuts, 1, 3, [at(plain, 3, 1), at(nuts, 1, 1)]), clash(plain, 1, 5, [at(nuts, 1, 4)])]).toEqual([null, null, null]);
  expect(clash(flour, 3, 1, [at(coffee, 1, 5)])).toContain('smells');
  expect([clash(flour, 5, 1, [at(coffee, 1, 1)]), clash(plain, 1, 1, [at(coffee, 1, 2)])]).toEqual([null, null]);
});
it('corrects only small count differences by itself', () => expect([1, 40, 240].map(countTolerance)).toEqual([1, 1, 4]));
