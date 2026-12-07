import { create } from 'zustand';
import { CHARACTERS } from '../data/characters';
import { MISSIONS } from '../data/missions';
import type {
  BossState,
  GameScreen,
  HeroId,
  MissionId,
  MissionStatus,
  PowerSlot,
  QualityPreset,
  TouchMode,
} from '../types/game';

export interface GameState {
  screen: GameScreen;
  quality: QualityPreset;
  touchMode: TouchMode;
  activeHero: HeroId;
  characterWheelOpen: boolean;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  isFlying: boolean;
  isBlocking: boolean;
  cooldowns: Record<PowerSlot, number>;
  playerPos: [number, number, number];
  playerYaw: number;
  activeMission: MissionId | null;
  nearbyMission: MissionId | null;
  missionStatuses: Record<MissionId, MissionStatus>;
  missionWave: number;
  enemiesRemaining: number;
  riftAnchorsRemaining: number;
  bossState: BossState;
  fps: number;
  muted: boolean;
  bannerText: string | null;
  score: number;

  setScreen: (screen: GameScreen) => void;
  setQuality: (quality: QualityPreset) => void;
  setTouchMode: (mode: TouchMode) => void;
  setCharacterWheelOpen: (open: boolean) => void;
  switchHero: (heroId: HeroId) => void;
  damagePlayer: (amount: number) => void;
  healPlayer: (amount: number) => void;
  regenEnergy: (deltaSec: number) => void;
  spendEnergy: (amount: number) => boolean;
  triggerCooldown: (slot: PowerSlot, seconds: number) => void;
  tickCooldowns: (deltaSec: number) => void;
  setFlightState: (flying: boolean) => void;
  setBlockingState: (blocking: boolean) => void;
  setPlayerTelemetry: (pos: [number, number, number], yaw: number) => void;
  setNearbyMission: (missionId: MissionId | null) => void;
  startMission: (missionId: MissionId) => void;
  completeActiveMission: () => void;
  abandonMission: () => void;
  setWaveProgress: (wave: number, enemiesRemaining: number) => void;
  decrementRiftAnchors: () => void;
  updateBossState: (partial: Partial<BossState>) => void;
  setFps: (fps: number) => void;
  toggleMute: () => void;
  setBanner: (text: string | null) => void;
  addScore: (points: number) => void;
  resetRun: () => void;
}

const initialBossState = (): BossState => ({
  active: false,
  name: 'Doctor Doom',
  subtitle: 'Victor von Doom',
  hp: 400,
  maxHp: 400,
  shieldHp: 150,
  maxShieldHp: 150,
  phase: 1,
  stunnedTimer: 0,
  maskResonanceActive: false,
  position: [0, 1, -94],
});

const defaultQuality = (): QualityPreset => {
  if (typeof navigator !== 'undefined') {
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const isMobile = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    if (isMobile || (typeof mem === 'number' && mem <= 8)) {
      return 'low';
    }
  }
  return 'low';
};

export const useGameStore = create<GameState>((set, get) => ({
  screen: 'menu',
  quality: defaultQuality(),
  touchMode: 'auto',
  activeHero: 'thor',
  characterWheelOpen: false,
  hp: CHARACTERS.thor.maxHp,
  maxHp: CHARACTERS.thor.maxHp,
  energy: CHARACTERS.thor.maxEnergy,
  maxEnergy: CHARACTERS.thor.maxEnergy,
  isFlying: false,
  isBlocking: false,
  cooldowns: { basic: 0, power1: 0, power2: 0, ultimate: 0 },
  playerPos: [0, 2, 16],
  playerYaw: 0,
  activeMission: null,
  nearbyMission: null,
  missionStatuses: {
    'throne-clash': 'available',
    'he-is-extinction': 'available',
    'doombot-swarm': 'available',
    'incursion-climax': 'available',
  },
  missionWave: 0,
  enemiesRemaining: 0,
  riftAnchorsRemaining: 0,
  bossState: initialBossState(),
  fps: 60,
  muted: false,
  bannerText: null,
  score: 0,

  setScreen: (screen) => set({ screen }),
  setQuality: (quality) => set({ quality }),
  setTouchMode: (touchMode) => set({ touchMode }),
  setCharacterWheelOpen: (characterWheelOpen) => set({ characterWheelOpen }),

  switchHero: (heroId) => {
    const prev = get();
    const def = CHARACTERS[heroId];
    const hpRatio = prev.maxHp > 0 ? prev.hp / prev.maxHp : 1;
    const energyRatio = prev.maxEnergy > 0 ? prev.energy / prev.maxEnergy : 1;
    set({
      activeHero: heroId,
      maxHp: def.maxHp,
      hp: Math.max(1, Math.round(def.maxHp * hpRatio)),
      maxEnergy: def.maxEnergy,
      energy: Math.round(def.maxEnergy * energyRatio),
      isFlying: def.canFly ? prev.isFlying : false,
      characterWheelOpen: false,
      bannerText: `${def.name.toUpperCase()} — ${def.title}`,
    });
  },

  damagePlayer: (amount) => {
    const state = get();
    if (state.screen !== 'playing') return;
    const mitigated = state.isBlocking ? amount * 0.25 : amount;
    const nextHp = Math.max(0, state.hp - mitigated);
    if (nextHp <= 0) {
      set({
        hp: 0,
        screen: 'defeat',
        bannerText: 'FALLEN IN THE INCURSION — TRY AGAIN',
      });
    } else {
      set({ hp: nextHp });
    }
  },

  healPlayer: (amount) =>
    set((state) => ({ hp: Math.min(state.maxHp, state.hp + amount) })),

  regenEnergy: (deltaSec) =>
    set((state) => ({
      energy: Math.min(state.maxEnergy, state.energy + deltaSec * 14),
    })),

  spendEnergy: (amount) => {
    const state = get();
    if (state.energy < amount) return false;
    set({ energy: state.energy - amount });
    return true;
  },

  triggerCooldown: (slot, seconds) =>
    set((state) => ({
      cooldowns: { ...state.cooldowns, [slot]: seconds },
    })),

  tickCooldowns: (deltaSec) =>
    set((state) => {
      const cd = state.cooldowns;
      if (cd.basic === 0 && cd.power1 === 0 && cd.power2 === 0 && cd.ultimate === 0) {
        return state;
      }
      return {
        cooldowns: {
          basic: Math.max(0, cd.basic - deltaSec),
          power1: Math.max(0, cd.power1 - deltaSec),
          power2: Math.max(0, cd.power2 - deltaSec),
          ultimate: Math.max(0, cd.ultimate - deltaSec),
        },
      };
    }),

  setFlightState: (isFlying) => set({ isFlying }),
  setBlockingState: (isBlocking) => set({ isBlocking }),
  setPlayerTelemetry: (playerPos, playerYaw) => set({ playerPos, playerYaw }),
  setNearbyMission: (nearbyMission) => set({ nearbyMission }),

  startMission: (missionId) => {
    const def = MISSIONS[missionId];
    const isFinal = missionId === 'incursion-climax';
    const bossHp = isFinal ? 620 : missionId === 'throne-clash' ? 420 : 340;
    const bossShield = isFinal ? 220 : 160;
    const bossPos: [number, number, number] =
      missionId === 'throne-clash'
        ? [0, 1.5, -104]
        : missionId === 'he-is-extinction'
          ? [102, 1.5, 8]
          : [0, 1.5, 102];

    set((state) => ({
      activeMission: missionId,
      missionStatuses: {
        ...state.missionStatuses,
        [missionId]: 'active',
      },
      missionWave: def.totalWaves ? 1 : 0,
      enemiesRemaining: missionId === 'doombot-swarm' ? 5 : 0,
      riftAnchorsRemaining: def.riftAnchors ?? 0,
      bossState: def.hasBoss
        ? {
            active: true,
            name: isFinal ? 'Emperor Doctor Doom' : 'Doctor Doom',
            subtitle: def.title,
            hp: bossHp,
            maxHp: bossHp,
            shieldHp: bossShield,
            maxShieldHp: bossShield,
            phase: 1,
            stunnedTimer: 0,
            maskResonanceActive: missionId === 'he-is-extinction',
            position: bossPos,
          }
        : initialBossState(),
      bannerText: `MISSION STARTED: ${def.title.toUpperCase()}`,
    }));
  },

  completeActiveMission: () => {
    const state = get();
    const id = state.activeMission;
    if (!id) return;
    const nextStatuses: Record<MissionId, MissionStatus> = {
      ...state.missionStatuses,
      [id]: 'completed',
    };
    const allCompleted = Object.values(nextStatuses).every((s) => s === 'completed');
    set({
      activeMission: null,
      missionStatuses: nextStatuses,
      missionWave: 0,
      enemiesRemaining: 0,
      riftAnchorsRemaining: 0,
      bossState: initialBossState(),
      hp: state.maxHp,
      energy: state.maxEnergy,
      score: state.score + 1000,
      screen: allCompleted ? 'victory' : state.screen,
      bannerText: allCompleted
        ? 'MULTIVERSE SAVED — ALL DOOMSDAY MISSIONS COMPLETE!'
        : `MISSION COMPLETE: ${MISSIONS[id].title.toUpperCase()}`,
    });
  },

  abandonMission: () =>
    set((state) => {
      if (!state.activeMission) return state;
      return {
        activeMission: null,
        missionStatuses: {
          ...state.missionStatuses,
          [state.activeMission]: 'available',
        },
        missionWave: 0,
        enemiesRemaining: 0,
        riftAnchorsRemaining: 0,
        bossState: initialBossState(),
      };
    }),

  setWaveProgress: (missionWave, enemiesRemaining) =>
    set({ missionWave, enemiesRemaining }),

  decrementRiftAnchors: () =>
    set((state) => ({
      riftAnchorsRemaining: Math.max(0, state.riftAnchorsRemaining - 1),
    })),

  updateBossState: (partial) =>
    set((state) => ({
      bossState: { ...state.bossState, ...partial },
    })),

  setFps: (fps) => set({ fps }),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
  setBanner: (bannerText) => set({ bannerText }),
  addScore: (points) => set((state) => ({ score: state.score + points })),

  resetRun: () => {
    const hero = CHARACTERS.thor;
    set({
      screen: 'playing',
      activeHero: 'thor',
      characterWheelOpen: false,
      hp: hero.maxHp,
      maxHp: hero.maxHp,
      energy: hero.maxEnergy,
      maxEnergy: hero.maxEnergy,
      isFlying: false,
      isBlocking: false,
      cooldowns: { basic: 0, power1: 0, power2: 0, ultimate: 0 },
      playerPos: [0, 2, 16],
      playerYaw: 0,
      activeMission: null,
      nearbyMission: null,
      missionStatuses: {
        'throne-clash': 'available',
        'he-is-extinction': 'available',
        'doombot-swarm': 'available',
        'incursion-climax': 'available',
      },
      missionWave: 0,
      enemiesRemaining: 0,
      riftAnchorsRemaining: 0,
      bossState: initialBossState(),
      bannerText: 'ENTER A GLOWING MISSION BEACON TO BEGIN',
      score: 0,
    });
  },
}));
