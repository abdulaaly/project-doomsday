import { describe, expect, it } from 'vitest';
import { MISSION_LIST, MISSIONS, WORLD_HALF_EXTENT } from './missions';

describe('missions data integrity', () => {
  it('contains 4 ordered trailer-inspired missions inside world bounds', () => {
    expect(MISSION_LIST).toHaveLength(4);
    expect(MISSION_LIST.map((m) => m.order)).toEqual([1, 2, 3, 4]);

    for (const mission of MISSION_LIST) {
      const [x, y, z] = mission.markerPos;
      expect(Math.abs(x)).toBeLessThan(WORLD_HALF_EXTENT - 10);
      expect(Math.abs(z)).toBeLessThan(WORLD_HALF_EXTENT - 10);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(mission.title.length).toBeGreaterThan(3);
      expect(mission.objectiveSummary.length).toBeGreaterThan(10);
    }
  });

  it('configures Mission 2 with 3 rift anchors and Mission 3 with 3 waves', () => {
    expect(MISSIONS['he-is-extinction'].riftAnchors).toBe(3);
    expect(MISSIONS['doombot-swarm'].totalWaves).toBe(3);
  });
});
