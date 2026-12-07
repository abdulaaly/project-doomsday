import type { AnimState } from '../types/game';

/**
 * Shared mutable input & kinematic bridge updated at 60 FPS without triggering React re-renders.
 */
export const inputState = {
  moveX: 0,
  moveY: 0,
  lookDeltaX: 0,
  lookDeltaY: 0,
  jumpHeld: false,
  jumpQueued: false,
  flyToggleQueued: false,
  dodgeQueued: false,
  interactQueued: false,
  blockHeld: false,
  basicQueued: false,
  power1Queued: false,
  power2Queued: false,
  ultimateQueued: false,
  beamHeld: false,
  cameraYaw: 0,
  cameraPitch: 0.28,
  playerWorldPos: [0, 2, 16] as [number, number, number],
  playerForward: [0, 0, -1] as [number, number, number],
  teleportPlayerTo: null as [number, number, number] | null,
  isPointerLocked: false,
  activeAnimState: 'idle' as AnimState,
  attackAnimTimer: 0,
  cameraTrauma: 0,
  keysDown: new Set<string>(),
};

export function resetQueuedInputs(): void {
  inputState.jumpQueued = false;
  inputState.flyToggleQueued = false;
  inputState.dodgeQueued = false;
  inputState.interactQueued = false;
  inputState.basicQueued = false;
  inputState.power1Queued = false;
  inputState.power2Queued = false;
  inputState.ultimateQueued = false;
}
