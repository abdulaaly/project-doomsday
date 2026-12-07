import type {
  DamageNumberEvent,
  SoundCue,
  TargetableEntity,
  VfxSpawnEvent,
  VoiceCue,
} from '../types/game';

type Listener<T> = (payload: T) => void;

const vfxListeners = new Set<Listener<VfxSpawnEvent>>();
const soundListeners = new Set<Listener<SoundCue>>();
const voiceListeners = new Set<Listener<VoiceCue>>();
const damageNumberListeners = new Set<Listener<DamageNumberEvent>>();
const targetRegistry = new Map<string, TargetableEntity>();

export function subscribeVfx(listener: Listener<VfxSpawnEvent>): () => void {
  vfxListeners.add(listener);
  return () => {
    vfxListeners.delete(listener);
  };
}

export function emitVfx(event: VfxSpawnEvent): void {
  vfxListeners.forEach((fn) => fn(event));
}

export function subscribeSound(listener: Listener<SoundCue>): () => void {
  soundListeners.add(listener);
  return () => {
    soundListeners.delete(listener);
  };
}

export function emitSound(cue: SoundCue): void {
  soundListeners.forEach((fn) => fn(cue));
}

export function subscribeVoice(listener: Listener<VoiceCue>): () => void {
  voiceListeners.add(listener);
  return () => {
    voiceListeners.delete(listener);
  };
}

export function emitVoice(cue: VoiceCue): void {
  voiceListeners.forEach((fn) => fn(cue));
}

export function subscribeDamageNumber(listener: Listener<DamageNumberEvent>): () => void {
  damageNumberListeners.add(listener);
  return () => {
    damageNumberListeners.delete(listener);
  };
}

export function emitDamageNumber(event: DamageNumberEvent): void {
  damageNumberListeners.forEach((fn) => fn(event));
}

export function registerTargetable(entity: TargetableEntity): () => void {
  targetRegistry.set(entity.id, entity);
  return () => {
    targetRegistry.delete(entity.id);
  };
}

export function getTargetables(): TargetableEntity[] {
  return Array.from(targetRegistry.values());
}

export function damageTargetsInSphere(
  center: [number, number, number],
  radius: number,
  damage: number,
  shieldBreakMultiplier = 1,
  isPull = false
): number {
  let hitCount = 0;
  for (const target of targetRegistry.values()) {
    const dx = target.position[0] - center[0];
    const dy = target.position[1] - center[1];
    const dz = target.position[2] - center[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= radius + target.radius) {
      const inv = dist > 0.001 ? 1 / dist : 0;
      const dir: [number, number, number] = isPull
        ? [-dx * inv, 0.25, -dz * inv]
        : [dx * inv, 0.35, dz * inv];
      target.applyDamage(damage, shieldBreakMultiplier, dir, isPull);
      hitCount += 1;
    }
  }
  return hitCount;
}

export function damageTargetsAlongRay(
  origin: [number, number, number],
  dir: [number, number, number],
  maxDist: number,
  beamRadius: number,
  damage: number,
  shieldBreakMultiplier = 1
): { hitCount: number; endPoint: [number, number, number] } {
  let hitCount = 0;
  let closestDist = maxDist;

  for (const target of targetRegistry.values()) {
    const vx = target.position[0] - origin[0];
    const vy = target.position[1] - origin[1];
    const vz = target.position[2] - origin[2];
    const proj = vx * dir[0] + vy * dir[1] + vz * dir[2];
    if (proj < 0 || proj > maxDist) continue;
    const px = origin[0] + dir[0] * proj;
    const py = origin[1] + dir[1] * proj;
    const pz = origin[2] + dir[2] * proj;
    const perpDist = Math.hypot(target.position[0] - px, target.position[1] - py, target.position[2] - pz);
    if (perpDist <= beamRadius + target.radius) {
      target.applyDamage(damage, shieldBreakMultiplier, [dir[0], 0.2, dir[2]], false);
      hitCount += 1;
      if (proj < closestDist) closestDist = proj;
    }
  }

  return {
    hitCount,
    endPoint: [
      origin[0] + dir[0] * closestDist,
      origin[1] + dir[1] * closestDist,
      origin[2] + dir[2] * closestDist,
    ],
  };
}
