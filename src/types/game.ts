export type HeroId = 'thor' | 'cap' | 'magneto' | 'cyclops' | 'shangchi' | 'doom';
export type QualityPreset = 'low' | 'high';
export type TouchMode = 'auto' | 'desktop' | 'mobile';
export type GameScreen = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';
export type MissionId = 'throne-clash' | 'he-is-extinction' | 'doombot-swarm' | 'incursion-climax';
export type MissionStatus = 'available' | 'active' | 'completed';
export type PowerSlot = 'basic' | 'power1' | 'power2' | 'ultimate';
export type AnimState = 'idle' | 'run' | 'jump' | 'fly' | 'attack' | 'block' | 'hit';

export interface PowerSpec {
  id: string;
  name: string;
  keyLabel: string;
  description: string;
  slot: PowerSlot;
  energyCost: number;
  cooldownSec: number;
  damage: number;
  shieldBreakMultiplier: number;
  range: number;
  color: string;
  kind: 'melee' | 'projectile' | 'boomerang' | 'beam' | 'aoe' | 'shield' | 'pull';
}

export interface CharacterDef {
  id: HeroId;
  hotkey: number;
  name: string;
  title: string;
  faction: 'Avengers' | 'X-Men' | 'Villain';
  canFly: boolean;
  maxHp: number;
  maxEnergy: number;
  moveSpeed: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  emissiveColor: string;
  hasCape: boolean;
  weaponType: 'hammer' | 'shield' | 'magnet-orbs' | 'visor' | 'rings' | 'doom-staff';
  powers: Record<PowerSlot, PowerSpec>;
}

export interface MissionDef {
  id: MissionId;
  order: number;
  title: string;
  subtitle: string;
  locationName: string;
  markerPos: [number, number, number];
  markerColor: string;
  recommendedHero: HeroId;
  objectiveSummary: string;
  hasBoss: boolean;
  totalWaves?: number;
  riftAnchors?: number;
}

export interface BossState {
  active: boolean;
  name: string;
  subtitle: string;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: 1 | 2 | 3;
  stunnedTimer: number;
  maskResonanceActive: boolean;
  position: [number, number, number];
}

export interface AssetsManifest {
  version: number;
  models: {
    heroes: Partial<Record<HeroId, string>>;
    enemies: Partial<Record<'doombot' | 'sentinel', string>>;
    world: Partial<Record<'doom_castle' | 'doom_throne' | 'debris', string>>;
  };
  audio: Record<string, string>;
}

export interface DamageNumberEvent {
  amount: number;
  position: [number, number, number];
  color: string;
  isCrit?: boolean;
  isShield?: boolean;
}

export interface CinematicState {
  active: boolean;
  title: string;
  subtitle: string;
  lookAt: [number, number, number];
  cameraPos: [number, number, number];
  remainingSec: number;
  durationSec: number;
}

export type VoiceCue =
  | 'voice-doom-intro'
  | 'voice-thor-strike'
  | 'voice-magneto-extinction'
  | 'voice-doom-phase'
  | 'voice-victory';

export type VfxKind =
  | 'burst'
  | 'lightning'
  | 'ring'
  | 'beam'
  | 'crackle'
  | 'shield-break';

export interface VfxSpawnEvent {
  kind: VfxKind;
  origin: [number, number, number];
  target?: [number, number, number];
  color: string;
  scale?: number;
  duration?: number;
  shake?: number;
}

export type SoundCue =
  | 'ui-click'
  | 'hero-switch'
  | 'melee-hit'
  | 'thunder'
  | 'shield-throw'
  | 'magnetic-pull'
  | 'optic-beam'
  | 'rings-burst'
  | 'doom-magic'
  | 'shield-break'
  | 'player-hurt'
  | 'mission-start'
  | 'mission-clear'
  | 'jump'
  | 'dodge';

export interface TargetableEntity {
  id: string;
  kind: 'doombot' | 'sentinel' | 'boss-doom' | 'rift-anchor' | 'metal-crate';
  position: [number, number, number];
  radius: number;
  applyDamage: (amount: number, shieldBreakMultiplier?: number, knockbackDir?: [number, number, number], isPull?: boolean) => void;
}
