import type { AssetsManifest, HeroId } from '../types/game';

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
let manifestPromise: Promise<AssetsManifest> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeStringMap<T extends string>(raw: unknown): Partial<Record<T, string>> {
  if (!isRecord(raw)) return {};
  const result: Partial<Record<T, string>> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key as T] = val.trim();
    }
  }
  return result;
}

function sanitizeAudioMap(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string' && val.trim().length > 0) {
      result[key] = val.trim();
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
      enemies: sanitizeStringMap<'doombot' | 'sentinel'>(modelsRaw.enemies),
      world: sanitizeStringMap<'doom_castle' | 'debris'>(modelsRaw.world),
    },
    audio: sanitizeAudioMap(raw.audio),
  };
}

/**
 * Loads `/assets-manifest.json` once via fetch, falling back safely to an empty manifest.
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
    }

    return cachedManifest;
  })();

  return manifestPromise;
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
export function getEnemyModelPath(kind: 'doombot' | 'sentinel'): string | null {
  const path = cachedManifest.models.enemies[kind];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

/**
 * Returns the Layer-2 GLB path for a world asset only if explicitly listed in the manifest.
 */
export function getWorldModelPath(kind: 'doom_castle' | 'debris'): string | null {
  const path = cachedManifest.models.world[kind];
  return typeof path === 'string' && path.length > 0 ? path : null;
}

export function isManifestLoaded(): boolean {
  return manifestLoaded;
}
