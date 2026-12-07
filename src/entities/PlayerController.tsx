import { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier } from '@react-three/rapier';
import type { RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS, HERO_LIST } from '../data/characters';
import { WORLD_HALF_EXTENT } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import type { AnimState } from '../types/game';
import { CharacterModel } from './CharacterModel';

const DOUBLE_TAP_WINDOW_MS = 280;
const TELEMETRY_INTERVAL_SEC = 0.1;
const FPS_SAMPLE_INTERVAL_SEC = 0.5;
const ARENA_BOUND = WORLD_HALF_EXTENT - 2;

const _cinCamTarget = new THREE.Vector3();
const _cinLookGoal = new THREE.Vector3();

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function shortestAngleDiff(from: number, to: number): number {
  const diff = (to - from + Math.PI) % (Math.PI * 2);
  return (diff < 0 ? diff + Math.PI * 2 : diff) - Math.PI;
}

export function PlayerController() {
  const activeHero = useGameStore((s) => s.activeHero);
  const screen = useGameStore((s) => s.screen);
  const characterWheelOpen = useGameStore((s) => s.characterWheelOpen);

  const { camera, gl } = useThree();
  const { rapier, world } = useRapier();

  const bodyRef = useRef<RapierRigidBody>(null);
  const visualRef = useRef<THREE.Group>(null);
  const animRef = useRef<AnimState>('idle');
  const [, setAnimState] = useState<AnimState>('idle');

  const visualYawRef = useRef(Math.PI);
  const lastSpaceTapRef = useRef(0);
  const dodgeTimerRef = useRef(0);
  const dodgeCooldownRef = useRef(0);
  const dodgeDirXRef = useRef(0);
  const dodgeDirZRef = useRef(-1);

  const telemetryTimerRef = useRef(0);
  const fpsTimerRef = useRef(0);
  const frameCountRef = useRef(0);
  const shakeTimeRef = useRef(0);
  const cinLookTargetRef = useRef(new THREE.Vector3(0, 2, 0));
  const wasCinematicRef = useRef(false);

  const rayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);

  // Release pointer lock and clear held inputs when leaving active play or opening hero wheel
  useEffect(() => {
    if (screen !== 'playing' || characterWheelOpen) {
      inputState.keysDown.clear();
      inputState.jumpHeld = false;
      inputState.blockHeld = false;
      inputState.beamHeld = false;
      useGameStore.getState().setBlockingState(false);

      if (typeof document !== 'undefined' && document.pointerLockElement === gl.domElement) {
        document.exitPointerLock?.();
      }
    }
  }, [screen, characterWheelOpen, gl.domElement]);

  // Keyboard, mouse, and pointer-lock listeners
  useEffect(() => {
    const domElement = gl.domElement;

    const clearHeldInputs = () => {
      inputState.keysDown.clear();
      inputState.jumpHeld = false;
      inputState.blockHeld = false;
      inputState.beamHeld = false;
      useGameStore.getState().setBlockingState(false);
    };

    const onPointerLockChange = () => {
      inputState.isPointerLocked = document.pointerLockElement === domElement;
    };

    const onMouseMove = (e: MouseEvent) => {
      const store = useGameStore.getState();
      if (store.screen !== 'playing' || store.characterWheelOpen) return;
      if (document.pointerLockElement === domElement) {
        inputState.lookDeltaX += e.movementX;
        inputState.lookDeltaY += e.movementY;
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      const store = useGameStore.getState();
      if (store.screen !== 'playing' || store.characterWheelOpen) return;

      if (store.cinematic?.active) {
        store.endCinematic();
        return;
      }

      if (e.button === 0) {
        inputState.basicQueued = true;
        if (
          document.pointerLockElement !== domElement &&
          typeof domElement.requestPointerLock === 'function'
        ) {
          try {
            const result: unknown = domElement.requestPointerLock();
            if (result instanceof Promise) {
              result.catch(() => {
                // Ignore browser rejection when pointer lock is disallowed
              });
            }
          } catch {
            // Ignore synchronous pointer lock errors
          }
        }
      } else if (e.button === 2) {
        inputState.blockHeld = true;
        store.setBlockingState(true);
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        inputState.blockHeld = false;
        useGameStore.getState().setBlockingState(false);
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (useGameStore.getState().screen === 'playing') {
        e.preventDefault();
      }
    };

    const onCinematicSkipKey = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      const store = useGameStore.getState();
      if (store.screen === 'playing' && store.cinematic?.active) {
        if (e.code === 'Space' || e.code === 'Escape' || e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          store.endCinematic();
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;
      const store = useGameStore.getState();
      if (store.screen !== 'playing') return;
      if (store.cinematic?.active) return;

      const code = e.code;

      if (code === 'Tab' || e.key === 'Tab') {
        e.preventDefault();
        if (!e.repeat) {
          store.setCharacterWheelOpen(!store.characterWheelOpen);
        }
        return;
      }

      if (code === 'Space') {
        e.preventDefault();
        inputState.keysDown.add(code);
        inputState.jumpHeld = true;
        if (!e.repeat) {
          const def = CHARACTERS[store.activeHero];
          const now = performance.now();
          if (def.canFly && now - lastSpaceTapRef.current < DOUBLE_TAP_WINDOW_MS) {
            inputState.flyToggleQueued = true;
            lastSpaceTapRef.current = 0;
          } else {
            lastSpaceTapRef.current = now;
            inputState.jumpQueued = true;
          }
        }
        return;
      }

      if (code.startsWith('Arrow')) {
        e.preventDefault();
      }

      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'KeyC' ||
        code === 'ControlLeft' ||
        code === 'ControlRight'
      ) {
        inputState.keysDown.add(code);
        return;
      }

      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        inputState.keysDown.add(code);
        if (!e.repeat) {
          inputState.dodgeQueued = true;
        }
        return;
      }

      if (code === 'KeyQ') {
        if (!e.repeat) {
          inputState.power1Queued = true;
        }
        inputState.beamHeld = true;
        return;
      }

      if (code === 'KeyE') {
        if (!e.repeat) {
          inputState.power2Queued = true;
        }
        return;
      }

      if (code === 'KeyR') {
        if (!e.repeat) {
          inputState.ultimateQueued = true;
        }
        return;
      }

      if (code === 'KeyF') {
        if (!e.repeat) {
          inputState.interactQueued = true;
        }
        return;
      }

      // 1-6 instant hero switch
      const num = Number(e.key);
      if (!e.repeat && Number.isInteger(num) && num >= 1 && num <= HERO_LIST.length) {
        const hero = HERO_LIST.find((h) => h.hotkey === num);
        if (hero && hero.id !== store.activeHero) {
          store.switchHero(hero.id);
          emitSound('hero-switch');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      inputState.keysDown.delete(e.code);
      if (e.code === 'Space') {
        inputState.jumpHeld = false;
      } else if (e.code === 'KeyQ') {
        inputState.beamHeld = false;
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('mousemove', onMouseMove);
    domElement.addEventListener('mousedown', onMouseDown);
    domElement.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onCinematicSkipKey, { capture: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearHeldInputs);

    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('mousemove', onMouseMove);
      domElement.removeEventListener('mousedown', onMouseDown);
      domElement.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onCinematicSkipKey, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearHeldInputs);
    };
  }, [gl.domElement]);

  useFrame((_, delta) => {
    const body = bodyRef.current;
    if (!body) return;

    const store = useGameStore.getState();
    const rawDt = Math.min(delta, 0.25);
    const dt = Math.min(delta, 0.05);

    // Handle external teleport requests regardless of frame state
    if (inputState.teleportPlayerTo) {
      const [tx, ty, tz] = inputState.teleportPlayerTo;
      body.setTranslation({ x: tx, y: ty, z: tz }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      inputState.playerWorldPos[0] = tx;
      inputState.playerWorldPos[1] = ty;
      inputState.playerWorldPos[2] = tz;
      inputState.teleportPlayerTo = null;
    }

    if (store.screen !== 'playing') {
      const vel = body.linvel();
      if (Math.abs(vel.x) > 0.01 || Math.abs(vel.z) > 0.01) {
        body.setLinvel({ x: 0, y: vel.y, z: 0 }, true);
      }
      return;
    }

    // FPS tracking smoothed every ~0.5s
    frameCountRef.current += 1;
    fpsTimerRef.current += rawDt;
    if (fpsTimerRef.current >= FPS_SAMPLE_INTERVAL_SEC) {
      const measuredFps = Math.max(1, Math.round(frameCountRef.current / fpsTimerRef.current));
      store.setFps(measuredFps);
      frameCountRef.current = 0;
      fpsTimerRef.current = 0;
    }

    // Cooldowns & energy regen
    store.tickCooldowns(dt);
    if (store.energy < store.maxEnergy) {
      store.regenEnergy(dt);
    }

    // Consume look deltas (never frozen by hit-stop!)
    if (inputState.lookDeltaX !== 0 || inputState.lookDeltaY !== 0) {
      const sensitivity = 0.0024;
      inputState.cameraYaw -= inputState.lookDeltaX * sensitivity;
      inputState.cameraPitch = THREE.MathUtils.clamp(
        inputState.cameraPitch + inputState.lookDeltaY * sensitivity,
        -0.35,
        1.15
      );
      inputState.lookDeltaX = 0;
      inputState.lookDeltaY = 0;
    }

    let pos = body.translation();
    const vel = body.linvel();

    // Cinematic Intro Camera Pan override
    if (store.cinematic?.active) {
      const cin = store.cinematic;
      if (!wasCinematicRef.current) {
        wasCinematicRef.current = true;
        cinLookTargetRef.current.set(pos.x, pos.y + 0.65, pos.z);
      }
      body.setLinvel({ x: 0, y: Math.min(0, vel.y), z: 0 }, true);
      inputState.jumpQueued = false;
      inputState.dodgeQueued = false;
      inputState.flyToggleQueued = false;
      inputState.basicQueued = false;
      inputState.power1Queued = false;
      inputState.power2Queued = false;
      inputState.ultimateQueued = false;

      if (animRef.current !== 'idle') {
        animRef.current = 'idle';
        setAnimState('idle');
      }

      const camAlpha = 1 - Math.exp(-3.4 * dt);
      _cinCamTarget.set(cin.cameraPos[0], cin.cameraPos[1], cin.cameraPos[2]);
      _cinLookGoal.set(cin.lookAt[0], cin.lookAt[1], cin.lookAt[2]);
      camera.position.lerp(_cinCamTarget, camAlpha);
      cinLookTargetRef.current.lerp(_cinLookGoal, camAlpha);
      camera.lookAt(cinLookTargetRef.current);

      store.tickCinematic(dt);
      return;
    }
    wasCinematicRef.current = false;

    const isHitStopped = store.tickHitStop(dt);
    if (!isHitStopped) {
      store.tickCombo(dt);
    }

    // Recover if player falls beneath the world
    if (pos.y < -25) {
      body.setTranslation({ x: 0, y: 3, z: 16 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      pos = body.translation();
    }

    // Clamp to playable arena perimeter
    if (Math.abs(pos.x) > ARENA_BOUND || Math.abs(pos.z) > ARENA_BOUND) {
      const clampedX = THREE.MathUtils.clamp(pos.x, -ARENA_BOUND, ARENA_BOUND);
      const clampedZ = THREE.MathUtils.clamp(pos.z, -ARENA_BOUND, ARENA_BOUND);
      body.setTranslation({ x: clampedX, y: pos.y, z: clampedZ }, true);
      pos = body.translation();
    }

    // Grounded check via Rapier downward raycast
    if (!rayRef.current) {
      rayRef.current = new rapier.Ray({ x: pos.x, y: pos.y, z: pos.z }, { x: 0, y: -1, z: 0 });
    } else {
      rayRef.current.origin.x = pos.x;
      rayRef.current.origin.y = pos.y;
      rayRef.current.origin.z = pos.z;
    }
    const groundHit = world.castRay(rayRef.current, 1.18, true, undefined, undefined, undefined, body);
    const isGrounded = groundHit !== null || (pos.y <= 1.15 && Math.abs(vel.y) < 0.12);

    const def = CHARACTERS[store.activeHero];
    let isFlying = store.isFlying;
    let nextVy = vel.y;

    if (isHitStopped) {
      // Freeze hero body & attack timers during 40ms impact hit-stop while keeping camera look alive
      body.setGravityScale(0, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    } else {
      if (inputState.flyToggleQueued) {
        inputState.flyToggleQueued = false;
        if (def.canFly) {
          isFlying = !isFlying;
          store.setFlightState(isFlying);
          if (isFlying && nextVy < 3.5) {
            nextVy = 5.0;
          }
        }
      }

      if (isFlying && !def.canFly) {
        isFlying = false;
        store.setFlightState(false);
      }

      body.setGravityScale(isFlying ? 0 : 1, true);

      if (inputState.jumpQueued) {
        inputState.jumpQueued = false;
        if (!isFlying && isGrounded) {
          nextVy = 9.8;
          emitSound('jump');
        }
      }

      const keys = inputState.keysDown;
      if (isFlying) {
        if (inputState.jumpHeld) {
          nextVy = 8.2;
        } else if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC')) {
          nextVy = -7.5;
        } else {
          nextVy = vel.y * 0.84;
        }
      }

      // Horizontal movement input (keyboard + virtual joystick fallback)
      const kbX =
        (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
        (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const kbY =
        (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
        (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);

      let inX = kbX !== 0 || kbY !== 0 ? kbX : inputState.moveX;
      let inY = kbX !== 0 || kbY !== 0 ? kbY : inputState.moveY;
      const inLen = Math.hypot(inX, inY);
      if (inLen > 1) {
        inX /= inLen;
        inY /= inLen;
      }

      const camYaw = inputState.cameraYaw;
      const camFwdX = -Math.sin(camYaw);
      const camFwdZ = -Math.cos(camYaw);
      const camRightX = Math.cos(camYaw);
      const camRightZ = -Math.sin(camYaw);

      const moveWorldX = camFwdX * inY + camRightX * inX;
      const moveWorldZ = camFwdZ * inY + camRightZ * inX;
      const moveLen = Math.hypot(moveWorldX, moveWorldZ);

      // Dodge dash cooldown & trigger
      if (dodgeCooldownRef.current > 0) {
        dodgeCooldownRef.current = Math.max(0, dodgeCooldownRef.current - dt);
      }
      if (dodgeTimerRef.current > 0) {
        dodgeTimerRef.current = Math.max(0, dodgeTimerRef.current - dt);
      }
      if (inputState.dodgeQueued) {
        inputState.dodgeQueued = false;
        if (dodgeCooldownRef.current <= 0) {
          dodgeTimerRef.current = 0.22;
          dodgeCooldownRef.current = 0.75;
          if (moveLen > 0.05) {
            dodgeDirXRef.current = moveWorldX / moveLen;
            dodgeDirZRef.current = moveWorldZ / moveLen;
          } else {
            dodgeDirXRef.current = camFwdX;
            dodgeDirZRef.current = camFwdZ;
          }
          emitSound('dodge');
        }
      }

      let targetVx: number;
      let targetVz: number;

      if (dodgeTimerRef.current > 0) {
        const dodgeSpeed = 24;
        targetVx = dodgeDirXRef.current * dodgeSpeed;
        targetVz = dodgeDirZRef.current * dodgeSpeed;
      } else {
        let speed = def.moveSpeed;
        if (isFlying) speed *= 1.3;
        if (inputState.blockHeld) speed *= 0.55;
        targetVx = moveWorldX * speed;
        targetVz = moveWorldZ * speed;
      }

      body.setLinvel({ x: targetVx, y: nextVy, z: targetVz }, true);

      // Visual facing & inputState forward vector
      const isAimingOrCombat =
        inputState.attackAnimTimer > 0 ||
        inputState.beamHeld ||
        inputState.blockHeld ||
        inputState.basicQueued ||
        inputState.power1Queued ||
        inputState.power2Queued ||
        inputState.ultimateQueued;

      if (isAimingOrCombat) {
        const aimYaw = Math.atan2(camFwdX, camFwdZ);
        const diff = shortestAngleDiff(visualYawRef.current, aimYaw);
        visualYawRef.current += diff * (1 - Math.exp(-24 * dt));
      } else if (moveLen > 0.05) {
        const moveYaw = Math.atan2(moveWorldX, moveWorldZ);
        const diff = shortestAngleDiff(visualYawRef.current, moveYaw);
        visualYawRef.current += diff * (1 - Math.exp(-14 * dt));
      }

      if (visualRef.current) {
        visualRef.current.rotation.y = visualYawRef.current;
      }

      inputState.playerWorldPos[0] = pos.x;
      inputState.playerWorldPos[1] = pos.y;
      inputState.playerWorldPos[2] = pos.z;

      inputState.playerForward[0] = Math.sin(visualYawRef.current);
      inputState.playerForward[1] = 0;
      inputState.playerForward[2] = Math.cos(visualYawRef.current);

      // Animation state resolution
      if (inputState.attackAnimTimer > 0) {
        inputState.attackAnimTimer = Math.max(0, inputState.attackAnimTimer - dt);
      }

      let nextAnim: AnimState;
      if (inputState.attackAnimTimer > 0 || inputState.beamHeld) {
        nextAnim = 'attack';
      } else if (inputState.blockHeld) {
        nextAnim = 'block';
      } else if (isFlying) {
        nextAnim = 'fly';
      } else if (!isGrounded) {
        nextAnim = 'jump';
      } else if (moveLen > 0.08) {
        nextAnim = 'run';
      } else {
        nextAnim = 'idle';
      }

      inputState.activeAnimState = nextAnim;
      if (nextAnim !== animRef.current) {
        animRef.current = nextAnim;
        setAnimState(nextAnim);
      }
    }

    const camYaw = inputState.cameraYaw;
    const camFwdX = -Math.sin(camYaw);
    const camFwdZ = -Math.cos(camYaw);

    // Throttled store telemetry (~10 Hz)
    telemetryTimerRef.current += dt;
    if (telemetryTimerRef.current >= TELEMETRY_INTERVAL_SEC) {
      telemetryTimerRef.current = 0;
      store.setPlayerTelemetry([pos.x, pos.y, pos.z], visualYawRef.current);
    }

    // 3rd-person orbit camera with ground/wall clamp & trauma screen shake
    const targetX = pos.x;
    const targetY = pos.y + 0.65;
    const targetZ = pos.z;

    const orbitDist = isFlying ? 7.8 : 6.6;
    const cosPitch = Math.cos(inputState.cameraPitch);
    const sinPitch = Math.sin(inputState.cameraPitch);

    let camX = THREE.MathUtils.clamp(
      targetX - camFwdX * cosPitch * orbitDist,
      -WORLD_HALF_EXTENT + 1.5,
      WORLD_HALF_EXTENT - 1.5
    );
    let camZ = THREE.MathUtils.clamp(
      targetZ - camFwdZ * cosPitch * orbitDist,
      -WORLD_HALF_EXTENT + 1.5,
      WORLD_HALF_EXTENT - 1.5
    );
    let camY = Math.max(0.8, targetY + sinPitch * orbitDist);

    if (inputState.cameraTrauma > 0) {
      const trauma = Math.min(1, inputState.cameraTrauma);
      const shakeAmp = trauma * trauma * 0.48;
      shakeTimeRef.current += dt;
      const st = shakeTimeRef.current;
      camX += Math.sin(st * 57) * shakeAmp;
      camY = Math.max(0.8, camY + Math.cos(st * 63) * shakeAmp * 0.7);
      camZ += Math.sin(st * 49) * shakeAmp;
      inputState.cameraTrauma = Math.max(0, inputState.cameraTrauma - dt * 1.8);
    }

    camera.position.set(camX, camY, camZ);
    camera.lookAt(targetX, targetY, targetZ);
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="dynamic"
      position={[0, 2, 16]}
      enabledRotations={[false, false, false]}
      linearDamping={0.5}
      colliders={false}
    >
      <CapsuleCollider args={[0.65, 0.4]} />
      <group ref={visualRef} position={[0, -1.05, 0]}>
        <CharacterModel heroId={activeHero} animState={animRef.current} />
      </group>
    </RigidBody>
  );
}
