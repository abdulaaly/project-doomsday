import type { MissionDef, MissionId } from '../types/game';

export const WORLD_HALF_EXTENT = 150;

export const MISSIONS: Record<MissionId, MissionDef> = {
  'throne-clash': {
    id: 'throne-clash',
    order: 1,
    title: 'The Throne Room Clash',
    subtitle: 'Mission 1 — Doom’s Castle',
    locationName: 'Doom’s Castle Throne Room',
    markerPos: [0, 0.2, -88],
    markerColor: '#22c55e',
    recommendedHero: 'thor',
    objectiveSummary: 'Shatter Doctor Doom’s Arcane Shield and defeat him in the Throne Room.',
    hasBoss: true,
  },
  'he-is-extinction': {
    id: 'he-is-extinction',
    order: 2,
    title: 'He Is Extinction',
    subtitle: 'Mission 2 — Shattered Multiverse Rift',
    locationName: 'Shattered Multiverse Rift',
    markerPos: [92, 0.2, 8],
    markerColor: '#c084fc',
    recommendedHero: 'magneto',
    objectiveSummary: 'Pull & break Doom’s Mask Resonance and destroy 3 Incursion Rift Anchors.',
    hasBoss: true,
    riftAnchors: 3,
  },
  'doombot-swarm': {
    id: 'doombot-swarm',
    order: 3,
    title: 'Sentinel & Doombot Swarm',
    subtitle: 'Mission 3 — Incursion City Ruins',
    locationName: 'Incursion City Ruins',
    markerPos: [-84, 0.2, 18],
    markerColor: '#ef4444',
    recommendedHero: 'cyclops',
    objectiveSummary: 'Survive 3 escalating waves of Doombots and defeat the Sentinel Alpha.',
    hasBoss: false,
    totalWaves: 3,
  },
  'incursion-climax': {
    id: 'incursion-climax',
    order: 4,
    title: 'The Incursion Climax',
    subtitle: 'Mission 4 — Colliding Earths Altar',
    locationName: 'Convergence Altar',
    markerPos: [0, 0.2, 92],
    markerColor: '#38bdf8',
    recommendedHero: 'cap',
    objectiveSummary: 'Unite with AI allies beneath the colliding Earths and defeat Final Boss Doom.',
    hasBoss: true,
  },
};

export const MISSION_LIST: MissionDef[] = Object.values(MISSIONS).sort((a, b) => a.order - b.order);
