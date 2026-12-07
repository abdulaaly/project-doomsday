import { useSyncExternalStore } from 'react';
import type { AssetsManifest, HeroId } from '../types/game';

export type EnemyModelKind = 'doombot' | 'sentinel';
export type WorldModelKind = 'doom_throne' | 'doom_castle' | 'debris';

const FALLBACK_MANIFEST: AssetsManifest = {
  version: 1,
  models: {
    heroes: {},
    enemies: {},
    world: {},
  },
  audio: {},
};

let cachedManifest: AssetsManifest = FALLBACK_MANIFEST;
let manifestLoaded = false;
let manifestVersion = 0;
let manifestPromise: Promise<AssetsManifest> | null = null;
const manifestListeners = new Set<() => void>();

function notifyManifestListeners(): void {
  manifestVersion += 1;
  manifestListeners.forEach((listener) => listener());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeAssetPath(raw: string): string {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }
  return `/${trimmed}`;
}

function sanitizeStringMap<T extends string>(raw: unknown): Partial<Record<T, string>> {
  if (!isRecord(raw)) return {};
  const result: Partial<Record<T, string>> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key as T] = normalizeAssetPath(val);
    }
  }
  return result;
}

function sanitizeAudioMap(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key] = normalizeAssetPath(val);
    }
  }
  return result;
}

function normalizeManifest(raw: unknown): AssetsManifest {
  if (!isRecord(raw)) return FALLBACK_MANIFEST;
  const modelsRaw = isRecord(raw.models) ? raw.models : {};
  return {
    version: typeof raw.version === 'number' ? raw.version : 1,
    models: {
      heroes: sanitizeStringMap<HeroId>(modelsRaw.heroes),
      enemies: sanitizeStringMap<EnemyModelKind>(modelsRaw.enemies),
      world: sanitizeStringMap<WorldModelKind>(modelsRaw.world),
    },
    audio: sanitizeAudioMap(raw.audio),
  };
}

/**
 * Loads `/assets-manifest.json` once via fetch, falling back safely to an empty manifest.
 * Notifies subscribers when loading completes so React consumers re-check model paths.
 */
export async function preloadManifest(): Promise<AssetsManifest> {
  if (manifestLoaded) {
    return cachedManifest;
  }
  if (manifestPromise) {
    return manifestPromise;
  }

  manifestPromise = (async () => {
    if (typeof fetch !== 'function') {
      manifestLoaded = true;
      cachedManifest = FALLBACK_MANIFEST;
      notifyManifestListeners();
      return cachedManifest;
    }

    try {
      const response = await fetch('/assets-manifest.json', { cache: 'no-cache' });
      if (!response.ok) {
        cachedManifest = FALLBACK_MANIFEST;
      } else {
        const json: unknown = await response.json();
        cachedManifest = normalizeManifest(json);
      }
    } catch {
      cachedManifest = FALLBACK_MANIFEST;
    } finally {
      manifestLoaded = true;
      notifyManifestListeners();
    }

    return cachedManifest;
  })();

  return manifestPromise;
}

/**
 * Subscribes to manifest load/update notifications.
 */
export function subscribeManifest(listener: () => void): () => void {
  manifestListeners.add(listener);
  return () => {
    manifestListeners.delete(listener);
  };
}

/**
 * Returns the current manifest version counter for reactive subscriptions.
 */
export function getManifestVersion(): number {
  return manifestVersion;
}

/**
 * React hook that triggers a re-render once `/assets-manifest.json` finishes loading.
 */
export function useManifestVersion(): number {
  return useSyncExternalStore(subscribeManifest, getManifestVersion, getManifestVersion);
}

/**
 * Returns the Layer-2 GLB path for a hero only if explicitly listed in the manifest.
 */
export function getHeroModelPath(heroId: HeroId): string | null {
  const path = cachedManifest.models.heroes[heroId];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

/**
 * Returns the Layer-2 GLB path for an enemy kind only if explicitly listed in the manifest.
 */
export function getEnemyModelPath(kind: EnemyModelKind): string | null {
  const path = cachedManifest.models.enemies[kind];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

/**
 * Returns the Layer-2 GLB path for a world asset only if explicitly listed in the manifest.
 */
export function getWorldModelPath(kind: WorldModelKind): string | null {
  const path = cachedManifest.models.world[kind];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

/**
 * Returns the audio asset path for a cue or track key only if explicitly listed in the manifest.
 */
export function getAudioPath(cue: string): string | null {
  const path = cachedManifest.audio[cue];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

/**
 * Returns the current manifest audio map.
 */
export function getManifestAudioMap(): Record<string, string> {
  return cachedManifest.audio;
}

export function isManifestLoaded(): boolean {
  return manifestLoaded;
}
