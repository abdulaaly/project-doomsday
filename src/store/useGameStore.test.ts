import { beforeEach, describe, expect, it } from 'vitest';
import { useGameStore } from './useGameStore';
import { CHARACTERS } from '../data/characters';

describe('useGameStore', () => {
  beforeEach(() => {
    useGameStore.getState().resetRun();
  });

  it('switches heroes while preserving proportional HP and disabling flight for non-flyers', () => {
    const store = useGameStore.getState();
    store.setFlightState(true);
    store.damagePlayer(CHARACTERS.thor.maxHp / 2);
    store.switchHero('cap');

    const next = useGameStore.getState();
    expect(next.activeHero).toBe('cap');
    expect(next.maxHp).toBe(CHARACTERS.cap.maxHp);
    expect(next.hp).toBe(Math.round(CHARACTERS.cap.maxHp * 0.5));
    expect(next.isFlying).toBe(false);
  });

  it('mitigates damage while blocking and transitions to defeat at 0 HP', () => {
    const store = useGameStore.getState();
    store.setBlockingState(true);
    store.damagePlayer(40);
    expect(useGameStore.getState().hp).toBe(CHARACTERS.thor.maxHp - 10);

    store.setBlockingState(false);
    store.damagePlayer(999);
    expect(useGameStore.getState().hp).toBe(0);
    expect(useGameStore.getState().screen).toBe('defeat');
  });

  it('starts and completes all 4 missions to trigger victory', () => {
    const ids = [
      'throne-clash',
      'he-is-extinction',
      'doombot-swarm',
      'incursion-climax',
    ] as const;

    for (const id of ids) {
      useGameStore.getState().startMission(id);
      expect(useGameStore.getState().activeMission).toBe(id);
      expect(useGameStore.getState().missionStatuses[id]).toBe('active');
      useGameStore.getState().completeActiveMission();
      expect(useGameStore.getState().missionStatuses[id]).toBe('completed');
    }

    expect(useGameStore.getState().screen).toBe('victory');
    expect(useGameStore.getState().score).toBe(4000);
  });
});
