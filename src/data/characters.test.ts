import { describe, expect, it } from 'vitest';
import { CHARACTERS, HERO_LIST } from './characters';
import type { HeroId, PowerSlot } from '../types/game';

const EXPECTED_HEROES: HeroId[] = ['thor', 'cap', 'magneto', 'cyclops', 'shangchi', 'doom'];
const REQUIRED_SLOTS: PowerSlot[] = ['basic', 'power1', 'power2', 'ultimate'];

describe('characters data integrity', () => {
  it('defines all 6 MVP heroes with unique hotkeys 1..6', () => {
    expect(HERO_LIST).toHaveLength(6);
    const ids = HERO_LIST.map((h) => h.id);
    expect(ids).toEqual(EXPECTED_HEROES);
    const hotkeys = HERO_LIST.map((h) => h.hotkey);
    expect(hotkeys).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('gives every hero complete, valid power specs for all 4 slots', () => {
    for (const id of EXPECTED_HEROES) {
      const hero = CHARACTERS[id];
      expect(hero.maxHp).toBeGreaterThan(0);
      expect(hero.maxEnergy).toBeGreaterThan(0);
      expect(hero.moveSpeed).toBeGreaterThan(0);

      for (const slot of REQUIRED_SLOTS) {
        const power = hero.powers[slot];
        expect(power).toBeDefined();
        expect(power.slot).toBe(slot);
        expect(power.damage).toBeGreaterThan(0);
        expect(power.cooldownSec).toBeGreaterThanOrEqual(0);
        expect(power.energyCost).toBeGreaterThanOrEqual(0);
        expect(power.range).toBeGreaterThan(0);
        expect(power.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      }
    }
  });
});
