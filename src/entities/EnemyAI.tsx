import { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MISSIONS, WORLD_HALF_EXTENT } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import {
  emitDamageNumber,
  emitSound,
  emitVfx,
  getTargetables,
  registerTargetable,
} from '../combat/combatEvents';
import { getEnemyModelPath, preloadManifest, useManifestVersion } from './AssetLoader';
import type { GameScreen, MissionId } from '../types/game';

const ENEMY_POOL_SIZE = 10;
const RIFT_ANCHOR_COUNT = 3;
const METAL_CRATE_COUNT = 6;
const BARRICADE_COUNT = 4;

const RIFT_ANCHOR_POSITIONS: [number, number, number][] = [
  [83, 1.8, 1],
  [101, 1.8, 1],
  [92, 1.8, 18],
];

const AMBIENT_POSITIONS: [number, number, number][] = [
  [-75, 0, 10],
  [-92, 0, 22],
  [-82, 0, 30],
];

// 6 Interactive Throwable Metal Crates / Latverian Pillars across Plaza, Ruins, and Rift
const METAL_CRATE_LAYOUT: Array<{ pos: [number, number, number]; style: 'crate' | 'pillar' }> = [
  { pos: [-10, 0, 6], style: 'crate' },
  { pos: [11, 0, -4], style: 'pillar' },
  { pos: [-78, 0, 14], style: 'crate' },
  { pos: [-90, 0, 26], style: 'pillar' },
  { pos: [88, 0, 11], style: 'crate' },
  { pos: [97, 0, -2], style: 'pillar' },
];

// 4 Destructible Doombot Cover Barricades in the Incursion City Ruins
const BARRICADE_LAYOUT: Array<{ pos: [number, number, number]; rotY: number }> = [
  { pos: [-77, 0, 19], rotY: 0.45 },
  { pos: [-90, 0, 13], rotY: -0.35 },
  { pos: [-82, 0, 26], rotY: 0.15 },
  { pos: [-93, 0, 21], rotY: 1.1 },
];

type EnemyKind = 'doombot' | 'sentinel';
type AttackPhase = 'chase' | 'telegraph' | 'cooldown';
type CrateState = 'idle' | 'levitating' | 'thrown' | 'respawning';

interface EnemySlot {
  id: string;
  active: boolean;
  isAmbient: boolean;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  radius: number;
  position: [number, number, number]; // Center mass for targeting
  velocity: [number, number, number];
  homePos: [number, number, number];
  yaw: number;
  patrolAngle: number;
  hitFlashTimer: number;
  attackPhase: AttackPhase;
  attackTimer: number;
  maxTelegraph: number;
  unregister: (() => void) | null;
}

interface RiftAnchorSlot {
  id: string;
  active: boolean;
  hp: number;
  maxHp: number;
  position: [number, number, number];
  hitFlashTimer: number;
  unregister: (() => void) | null;
}

interface MetalCrateSlot {
  id: string;
  style: 'crate' | 'pillar';
  state: CrateState;
  hp: number;
  maxHp: number;
  pos: [number, number, number]; // Ground-level origin (y=0 when resting)
  targetPos: [number, number, number]; // Center-mass pos registered for targeting
  homePos: [number, number, number];
  vel: [number, number, number];
  rot: [number, number, number];
  stateTimer: number;
  hitFlashTimer: number;
  respawnTimer: number;
  targetId: string | null;
  unregister: (() => void) | null;
}

interface BarricadeSlot {
  id: string;
  active: boolean;
  hp: number;
  maxHp: number;
  pos: [number, number, number];
  targetPos: [number, number, number];
  rotY: number;
  hitFlashTimer: number;
  unregister: (() => void) | null;
}

class GlbErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

type MixamoBoneKey =
  | 'Spine'
  | 'Spine1'
  | 'Head'
  | 'LeftArm'
  | 'LeftForeArm'
  | 'RightArm'
  | 'RightForeArm'
  | 'LeftUpLeg'
  | 'LeftLeg'
  | 'RightUpLeg'
  | 'RightLeg';

const MIXAMO_BONE_KEYS: MixamoBoneKey[] = [
  'Spine',
  'Spine1',
  'Head',
  'LeftArm',
  'LeftForeArm',
  'RightArm',
  'RightForeArm',
  'LeftUpLeg',
  'LeftLeg',
  'RightUpLeg',
  'RightLeg',
];

interface RiggedBoneEntry {
  bone: THREE.Bone;
  restLocal: THREE.Quaternion;
  parentWorld: THREE.Quaternion;
  invParentWorld: THREE.Quaternion;
}

const _boneEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _boneDeltaQ = new THREE.Quaternion();
const _boneTargetQ = new THREE.Quaternion();

function matchMixamoKey(boneName: string): MixamoBoneKey | null {
  const clean = boneName.replace(/^mixamorig:?/i, '');
  for (let i = 0; i < MIXAMO_BONE_KEYS.length; i++) {
    if (clean === MIXAMO_BONE_KEYS[i]) return MIXAMO_BONE_KEYS[i];
  }
  return null;
}

function applyCharacterSpaceBoneOffset(
  entry: RiggedBoneEntry | undefined,
  rx: number,
  ry: number,
  rz: number,
  lerpAmt: number
): void {
  if (!entry) return;
  _boneEuler.set(rx, ry, rz, 'XYZ');
  _boneDeltaQ.setFromEuler(_boneEuler);
  // Rotate in character space: q_target = inv(P) * deltaWorld * P * restLocal
  _boneTargetQ
    .copy(entry.invParentWorld)
    .multiply(_boneDeltaQ)
    .multiply(entry.parentWorld)
    .multiply(entry.restLocal);
  entry.bone.quaternion.slerp(_boneTargetQ, lerpAmt);
}

function ClonedEnemyGlb({
  url,
  targetHeight,
  fallback,
  enemySlotsRef,
  slotIndex,
}: {
  url: string;
  targetHeight: number;
  fallback: ReactNode;
  enemySlotsRef: React.MutableRefObject<EnemySlot[]>;
  slotIndex: number;
}) {
  const gltf = useGLTF(url);
  const animTimeRef = useRef(slotIndex * 0.7);

  const rigData = useMemo(() => {
    const cloned = cloneSkeleton(gltf.scene);
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);
    cloned.updateMatrixWorld(true);

    let skinnedCount = 0;
    const clonedMaterials: THREE.MeshStandardMaterial[] = [];
    const bones: Partial<Record<MixamoBoneKey, RiggedBoneEntry>> = {};

    cloned.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        skinnedCount += 1;
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const copy = m.clone();
              if (copy instanceof THREE.MeshStandardMaterial) {
                clonedMaterials.push(copy);
              }
              return copy;
            });
          } else {
            const copy = mesh.material.clone();
            mesh.material = copy;
            if (copy instanceof THREE.MeshStandardMaterial) {
              clonedMaterials.push(copy);
            }
          }
        }
      }
      if ((obj as THREE.Bone).isBone) {
        const bone = obj as THREE.Bone;
        const key = matchMixamoKey(bone.name);
        if (key && !bones[key]) {
          const parentWorld = new THREE.Quaternion();
          if (bone.parent) {
            bone.parent.getWorldQuaternion(parentWorld);
          }
          bones[key] = {
            bone,
            restLocal: bone.quaternion.clone(),
            parentWorld,
            invParentWorld: parentWorld.clone().invert(),
          };
        }
      }
    });

    const hasAnimations = Boolean(gltf.animations && gltf.animations.length > 0);
    const hasSkin = skinnedCount > 0;

    // Ground at y = 0 and scale uniformly to targetHeight
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    if (size.y > 0.001 && Number.isFinite(size.y)) {
      const uniformScale = targetHeight / size.y;
      cloned.scale.setScalar(uniformScale);
      cloned.position.set(
        -center.x * uniformScale,
        -box.min.y * uniformScale,
        -center.z * uniformScale
      );
      cloned.updateMatrixWorld(true);
    }

    const mixer = hasAnimations ? new THREE.AnimationMixer(cloned) : null;
    if (mixer && gltf.animations[0]) {
      mixer.clipAction(gltf.animations[0]).play();
    }

    return {
      clonedScene: cloned,
      hasSkin,
      hasAnimations,
      bones,
      clonedMaterials,
      mixer,
    };
  }, [gltf.scene, gltf.animations, targetHeight]);

  useEffect(() => {
    return () => {
      if (rigData.mixer) {
        rigData.mixer.stopAllAction();
        rigData.mixer.uncacheRoot(rigData.clonedScene);
      }
      for (let i = 0; i < rigData.clonedMaterials.length; i++) {
        rigData.clonedMaterials[i].dispose();
      }
    };
  }, [rigData]);

  useFrame((_, delta) => {
    if (!rigData.hasSkin && !rigData.hasAnimations) return;
    const slot = enemySlotsRef.current[slotIndex];
    if (!slot || !slot.active) return;

    const store = useGameStore.getState();
    const dt = store.hitStopTimer > 0 ? 0 : Math.min(delta, 0.05);

    if (rigData.mixer && dt > 0) {
      rigData.mixer.update(dt);
    }

    // Update material hit flash & attack telegraph glow
    for (let i = 0; i < rigData.clonedMaterials.length; i++) {
      const mat = rigData.clonedMaterials[i];
      if (slot.hitFlashTimer > 0) {
        mat.emissive.set('#ffffff');
        mat.emissiveIntensity = 1.4;
      } else if (slot.attackPhase === 'telegraph') {
        mat.emissive.set('#ef4444');
        mat.emissiveIntensity = 0.55;
      } else {
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }

    // Drive Mixamo skeleton out of T-pose into active patrol/chase/attack animation
    if (rigData.hasSkin && !rigData.hasAnimations && dt > 0) {
      animTimeRef.current += dt;
      const t = animTimeRef.current;
      const lerpAmt = 1 - Math.exp(-14 * dt);
      const b = rigData.bones;

      if (slot.hitFlashTimer > 0) {
        // Hit recoil
        applyCharacterSpaceBoneOffset(b.Spine, -0.22, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.Head, -0.2, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftArm, -0.35, 0, -0.85, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightArm, -0.35, 0, 0.85, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftForeArm, -0.45, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightForeArm, -0.45, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftUpLeg, 0.12, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightUpLeg, -0.1, 0, 0, lerpAmt);
      } else if (slot.attackPhase === 'telegraph') {
        // Raised overhead strike windup telegraph
        const progress = 1 - slot.attackTimer / Math.max(0.1, slot.maxTelegraph);
        const wind = -1.65 - progress * 0.45;
        applyCharacterSpaceBoneOffset(b.Spine, 0.22, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.Head, -0.1, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftArm, wind, -0.25, -0.45, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightArm, wind, 0.25, 0.45, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftForeArm, -0.45, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightForeArm, -0.45, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftUpLeg, -0.25, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightUpLeg, 0.22, 0, 0, lerpAmt);
      } else {
        // Active marching/chasing stride with arms dropped ~66 deg from T-pose
        const cycle = t * 8.5;
        const swing = Math.sin(cycle);
        applyCharacterSpaceBoneOffset(b.Spine, 0.14, -swing * 0.1, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.Spine1, 0.06, -swing * 0.08, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.Head, -0.1, swing * 0.06, 0, lerpAmt);

        applyCharacterSpaceBoneOffset(b.LeftArm, swing * 0.55 - 0.18, -0.15, -1.14, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightArm, -swing * 0.55 - 0.18, 0.15, 1.14, lerpAmt);
        applyCharacterSpaceBoneOffset(
          b.LeftForeArm,
          -0.48 - Math.max(0, -swing) * 0.3,
          0,
          0,
          lerpAmt
        );
        applyCharacterSpaceBoneOffset(
          b.RightForeArm,
          -0.48 - Math.max(0, swing) * 0.3,
          0,
          0,
          lerpAmt
        );

        applyCharacterSpaceBoneOffset(b.LeftUpLeg, -swing * 0.62, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightUpLeg, swing * 0.62, 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.LeftLeg, Math.max(0.08, swing * 0.65), 0, 0, lerpAmt);
        applyCharacterSpaceBoneOffset(b.RightLeg, Math.max(0.08, -swing * 0.65), 0, 0, lerpAmt);
      }
    }
  });

  if (!rigData.hasSkin && !rigData.hasAnimations) {
    return <>{fallback}</>;
  }

  return <primitive object={rigData.clonedScene} />;
}

export function EnemyAI() {
  useManifestVersion();
  const doombotModelPath = getEnemyModelPath('doombot');
  const sentinelModelPath = getEnemyModelPath('sentinel');

  useEffect(() => {
    void preloadManifest();
  }, []);

  const enemies = useRef<EnemySlot[]>(
    Array.from({ length: ENEMY_POOL_SIZE }, (_, i) => ({
      id: `enemy-${i}`,
      active: false,
      isAmbient: false,
      kind: 'doombot',
      hp: 80,
      maxHp: 80,
      radius: 1.05,
      position: [0, -50, 0],
      velocity: [0, 0, 0],
      homePos: [0, 0, 0],
      yaw: 0,
      patrolAngle: i * 1.4,
      hitFlashTimer: 0,
      attackPhase: 'chase',
      attackTimer: 0,
      maxTelegraph: 0.62,
      unregister: null,
    }))
  );

  const anchors = useRef<RiftAnchorSlot[]>(
    Array.from({ length: RIFT_ANCHOR_COUNT }, (_, i) => ({
      id: `rift-anchor-${i}`,
      active: false,
      hp: 120,
      maxHp: 120,
      position: [...RIFT_ANCHOR_POSITIONS[i]] as [number, number, number],
      hitFlashTimer: 0,
      unregister: null,
    }))
  );

  const crates = useRef<MetalCrateSlot[]>(
    METAL_CRATE_LAYOUT.map((cfg, i) => ({
      id: `metal-crate-${i}`,
      style: cfg.style,
      state: 'idle',
      hp: 90,
      maxHp: 90,
      pos: [cfg.pos[0], cfg.pos[1], cfg.pos[2]],
      targetPos: [cfg.pos[0], cfg.pos[1] + 0.9, cfg.pos[2]],
      homePos: [cfg.pos[0], cfg.pos[1], cfg.pos[2]],
      vel: [0, 0, 0],
      rot: [0, i * 0.6, 0],
      stateTimer: 0,
      hitFlashTimer: 0,
      respawnTimer: 0,
      targetId: null,
      unregister: null,
    }))
  );

  const barricades = useRef<BarricadeSlot[]>(
    BARRICADE_LAYOUT.map((cfg, i) => ({
      id: `ruins-barricade-${i}`,
      active: true,
      hp: 65,
      maxHp: 65,
      pos: [cfg.pos[0], cfg.pos[1], cfg.pos[2]],
      targetPos: [cfg.pos[0], cfg.pos[1] + 0.85, cfg.pos[2]],
      rotY: cfg.rotY,
      hitFlashTimer: 0,
      unregister: null,
    }))
  );

  const enemyGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const doombotVisualRefs = useRef<(THREE.Group | null)[]>([]);
  const sentinelVisualRefs = useRef<(THREE.Group | null)[]>([]);
  const telegraphRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const telegraphFillRefs = useRef<(THREE.Mesh | null)[]>([]);
  const doombotBodyMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const sentinelBodyMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const enemyArmLeftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const enemyArmRightRefs = useRef<(THREE.Mesh | null)[]>([]);

  const anchorGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const anchorCrystalMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const anchorRingRefs = useRef<(THREE.Mesh | null)[]>([]);

  const crateGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const crateMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const barricadeGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const barricadeMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  const lastMissionRef = useRef<MissionId | null>(null);
  const lastScreenRef = useRef<GameScreen>('menu');
  const currentWaveRef = useRef(0);
  const waveDelayTimerRef = useRef(0);
  const pendingNextWaveRef = useRef(0);
  const ambientRespawnTimerRef = useRef(0);
  const propsInitializedRef = useRef(false);

  const enemyIndices = useMemo(() => Array.from({ length: ENEMY_POOL_SIZE }, (_, i) => i), []);
  const anchorIndices = useMemo(() => Array.from({ length: RIFT_ANCHOR_COUNT }, (_, i) => i), []);
  const crateIndices = useMemo(() => Array.from({ length: METAL_CRATE_COUNT }, (_, i) => i), []);
  const barricadeIndices = useMemo(() => Array.from({ length: BARRICADE_COUNT }, (_, i) => i), []);

  useEffect(() => {
    const enemyPool = enemies.current;
    const anchorPool = anchors.current;
    const cratePool = crates.current;
    const barricadePool = barricades.current;
    return () => {
      for (let i = 0; i < enemyPool.length; i++) {
        enemyPool[i].unregister?.();
        enemyPool[i].unregister = null;
      }
      for (let i = 0; i < anchorPool.length; i++) {
        anchorPool[i].unregister?.();
        anchorPool[i].unregister = null;
      }
      for (let i = 0; i < cratePool.length; i++) {
        cratePool[i].unregister?.();
        cratePool[i].unregister = null;
      }
      for (let i = 0; i < barricadePool.length; i++) {
        barricadePool[i].unregister?.();
        barricadePool[i].unregister = null;
      }
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    const { screen, activeMission, hitStopTimer, cinematic } = store;
    const isHitStopped = hitStopTimer > 0;
    const isCinematic = Boolean(cinematic?.active);

    const registerCrateSlot = (crate: MetalCrateSlot) => {
      crate.unregister?.();
      crate.unregister = registerTargetable({
        id: crate.id,
        kind: 'metal-crate',
        position: crate.targetPos,
        radius: 1.35,
        applyDamage: (amount, _shieldMult, knockbackDir, isPull) => {
          if (crate.state === 'respawning') return;
          const activeHero = useGameStore.getState().activeHero;

          if (isPull && activeHero === 'magneto') {
            if (crate.state === 'idle') {
              crate.state = 'levitating';
              crate.stateTimer = 0.48;
              crate.targetId = null;
              crate.hitFlashTimer = 0.16;
              emitVfx({
                kind: 'crackle',
                origin: [crate.targetPos[0], crate.targetPos[1], crate.targetPos[2]],
                color: '#c084fc',
                scale: 1.15,
                duration: 0.35,
              });
            }
            return;
          }

          crate.hp = Math.max(0, crate.hp - amount);
          crate.hitFlashTimer = 0.14;

          if (knockbackDir && crate.state === 'idle') {
            crate.vel[0] += knockbackDir[0] * 14;
            crate.vel[2] += knockbackDir[2] * 14;
          }

          if (crate.hp <= 0) {
            crate.state = 'respawning';
            crate.respawnTimer = 14;
            crate.unregister?.();
            crate.unregister = null;

            // Shatter blast damages nearby Doombots
            const targets = getTargetables();
            for (let t = 0; t < targets.length; t++) {
              const tgt = targets[t];
              if (tgt.kind === 'metal-crate') continue;
              const d = Math.hypot(
                tgt.position[0] - crate.targetPos[0],
                tgt.position[1] - crate.targetPos[1],
                tgt.position[2] - crate.targetPos[2]
              );
              if (d <= 4.4 + tgt.radius) {
                tgt.applyDamage(45, 1.5, knockbackDir, false);
                emitDamageNumber({
                  amount: 45,
                  position: [tgt.position[0], tgt.position[1] + 1.2, tgt.position[2]],
                  color: '#fbbf24',
                  isCrit: false,
                });
                useGameStore.getState().registerHitCombo();
              }
            }

            emitVfx({
              kind: 'burst',
              origin: [crate.targetPos[0], crate.targetPos[1], crate.targetPos[2]],
              color: crate.style === 'pillar' ? '#22c55e' : '#f59e0b',
              scale: 1.85,
              duration: 0.45,
              shake: 0.25,
            });
            emitSound('shield-break');
          }
        },
      });
    };

    const registerBarricadeSlot = (bar: BarricadeSlot) => {
      bar.unregister?.();
      bar.unregister = registerTargetable({
        id: bar.id,
        kind: 'metal-crate',
        position: bar.targetPos,
        radius: 1.55,
        applyDamage: (amount) => {
          if (!bar.active) return;
          bar.hp = Math.max(0, bar.hp - amount);
          bar.hitFlashTimer = 0.14;
          if (bar.hp <= 0) {
            bar.active = false;
            bar.unregister?.();
            bar.unregister = null;
            emitVfx({
              kind: 'burst',
              origin: [bar.targetPos[0], bar.targetPos[1], bar.targetPos[2]],
              color: '#ef4444',
              scale: 2.0,
              duration: 0.45,
              shake: 0.22,
            });
            emitVfx({
              kind: 'crackle',
              origin: [bar.targetPos[0], bar.targetPos[1] + 0.3, bar.targetPos[2]],
              color: '#94a3b8',
              scale: 1.4,
              duration: 0.4,
            });
            emitSound('melee-hit');
            useGameStore.getState().addScore(50);
          }
        },
      });
    };

    if (!propsInitializedRef.current) {
      propsInitializedRef.current = true;
      for (let i = 0; i < METAL_CRATE_COUNT; i++) {
        registerCrateSlot(crates.current[i]);
      }
      for (let i = 0; i < BARRICADE_COUNT; i++) {
        registerBarricadeSlot(barricades.current[i]);
      }
    }

    const resetBarricades = () => {
      for (let i = 0; i < BARRICADE_COUNT; i++) {
        const bar = barricades.current[i];
        bar.active = true;
        bar.hp = bar.maxHp;
        bar.hitFlashTimer = 0;
        registerBarricadeSlot(bar);
      }
    };

    const deactivateAllEnemies = () => {
      for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
        const slot = enemies.current[i];
        slot.active = false;
        slot.unregister?.();
        slot.unregister = null;
        const grp = enemyGroupRefs.current[i];
        if (grp) grp.visible = false;
      }
    };

    const deactivateAllAnchors = () => {
      for (let i = 0; i < RIFT_ANCHOR_COUNT; i++) {
        const a = anchors.current[i];
        a.active = false;
        a.unregister?.();
        a.unregister = null;
        const grp = anchorGroupRefs.current[i];
        if (grp) grp.visible = false;
      }
    };

    const countActiveMissionEnemies = (): number => {
      let count = 0;
      for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
        if (enemies.current[i].active && !enemies.current[i].isAmbient) {
          count += 1;
        }
      }
      return count;
    };

    const spawnEnemySlot = (
      slotIdx: number,
      kind: EnemyKind,
      pos: [number, number, number],
      hp: number,
      isAmbient: boolean
    ) => {
      const slot = enemies.current[slotIdx];
      slot.unregister?.();
      slot.active = true;
      slot.isAmbient = isAmbient;
      slot.kind = kind;
      slot.hp = hp;
      slot.maxHp = hp;
      slot.radius = kind === 'sentinel' ? 2.3 : 1.05;
      slot.position[0] = pos[0];
      slot.position[1] = kind === 'sentinel' ? 2.2 : 1.15;
      slot.position[2] = pos[2];
      slot.homePos[0] = pos[0];
      slot.homePos[1] = slot.position[1];
      slot.homePos[2] = pos[2];
      slot.velocity[0] = 0;
      slot.velocity[1] = 0;
      slot.velocity[2] = 0;
      slot.hitFlashTimer = 0;
      slot.attackPhase = 'chase';
      slot.attackTimer = 0;
      slot.maxTelegraph = kind === 'sentinel' ? 0.85 : 0.62;

      slot.unregister = registerTargetable({
        id: slot.id,
        kind: slot.kind,
        position: slot.position,
        radius: slot.radius,
        applyDamage: (amount, _shieldMult, knockbackDir, isPull) => {
          if (!slot.active) return;
          slot.hp = Math.max(0, slot.hp - amount);
          slot.hitFlashTimer = 0.14;

          if (knockbackDir) {
            const impulse = isPull ? 17 : slot.kind === 'sentinel' ? 3.8 : 10.5;
            slot.velocity[0] += knockbackDir[0] * impulse;
            slot.velocity[2] += knockbackDir[2] * impulse;
          }

          if (slot.hp <= 0) {
            slot.active = false;
            slot.unregister?.();
            slot.unregister = null;

            emitVfx({
              kind: 'crackle',
              origin: [slot.position[0], slot.position[1], slot.position[2]],
              color: slot.kind === 'sentinel' ? '#ec4899' : '#22c55e',
              scale: slot.kind === 'sentinel' ? 2.4 : 1.2,
              duration: 0.45,
              shake: slot.kind === 'sentinel' ? 0.5 : 0.18,
            });
            emitSound(slot.kind === 'sentinel' ? 'shield-break' : 'melee-hit');

            const latest = useGameStore.getState();
            latest.addScore(slot.kind === 'sentinel' ? 350 : 100);

            if (latest.activeMission === 'doombot-swarm' && !slot.isAmbient) {
              const remaining = countActiveMissionEnemies();
              latest.setWaveProgress(currentWaveRef.current, remaining);
              if (remaining === 0) {
                if (currentWaveRef.current < 3) {
                  pendingNextWaveRef.current = currentWaveRef.current + 1;
                  waveDelayTimerRef.current = 1.4;
                  latest.setBanner(
                    pendingNextWaveRef.current === 3
                      ? 'WAVE 2 CLEARED — SENTINEL ALPHA INBOUND!'
                      : 'WAVE 1 CLEARED — WAVE 2 INCOMING!'
                  );
                } else {
                  emitSound('mission-clear');
                  latest.completeActiveMission();
                }
              }
            }
          }
        },
      });
    };

    const spawnMission3Wave = (wave: number) => {
      const center = MISSIONS['doombot-swarm'].markerPos;
      currentWaveRef.current = wave;
      const botCount = wave === 1 ? 5 : wave === 2 ? 7 : 6;
      const botHp = wave === 1 ? 75 : wave === 2 ? 95 : 110;
      const spawnRadius = 15;

      for (let i = 0; i < botCount; i++) {
        const angle = (Math.PI * 2 * i) / botCount + wave * 0.4;
        const x = center[0] + Math.cos(angle) * spawnRadius;
        const z = center[2] + Math.sin(angle) * spawnRadius;
        spawnEnemySlot(i, 'doombot', [x, 0, z], botHp, false);
      }

      let total = botCount;
      if (wave === 3) {
        spawnEnemySlot(botCount, 'sentinel', [center[0] - 12, 0, center[2] - 10], 340, false);
        total += 1;
      }
      useGameStore.getState().setWaveProgress(wave, total);
    };

    const spawnAmbientDoombots = () => {
      for (let i = 0; i < AMBIENT_POSITIONS.length; i++) {
        spawnEnemySlot(i, 'doombot', AMBIENT_POSITIONS[i], 70, true);
      }
    };

    const spawnRiftAnchors = () => {
      for (let i = 0; i < RIFT_ANCHOR_COUNT; i++) {
        const a = anchors.current[i];
        a.unregister?.();
        a.active = true;
        a.hp = 120;
        a.maxHp = 120;
        a.position[0] = RIFT_ANCHOR_POSITIONS[i][0];
        a.position[1] = RIFT_ANCHOR_POSITIONS[i][1];
        a.position[2] = RIFT_ANCHOR_POSITIONS[i][2];
        a.hitFlashTimer = 0;

        a.unregister = registerTargetable({
          id: a.id,
          kind: 'rift-anchor',
          position: a.position,
          radius: 1.6,
          applyDamage: (amount) => {
            if (!a.active) return;
            a.hp = Math.max(0, a.hp - amount);
            a.hitFlashTimer = 0.14;
            if (a.hp <= 0) {
              a.active = false;
              a.unregister?.();
              a.unregister = null;
              emitVfx({
                kind: 'shield-break',
                origin: [a.position[0], a.position[1], a.position[2]],
                color: '#c084fc',
                scale: 2.1,
                duration: 0.55,
                shake: 0.45,
              });
              emitSound('shield-break');

              const latest = useGameStore.getState();
              latest.addScore(250);
              latest.decrementRiftAnchors();

              const after = useGameStore.getState();
              if (after.riftAnchorsRemaining === 0 && after.activeMission === 'he-is-extinction') {
                if (after.bossState.active && after.bossState.hp <= 0) {
                  emitSound('mission-clear');
                  after.completeActiveMission();
                } else {
                  after.setBanner('ALL RIFT ANCHORS DESTROYED — DEFEAT DOCTOR DOOM!');
                }
              }
            }
          },
        });
      }
    };

    // Detect mission or game screen transitions
    const enteredPlaying = lastScreenRef.current !== 'playing' && screen === 'playing';
    const missionChanged = lastMissionRef.current !== activeMission;

    if (missionChanged || (enteredPlaying && lastScreenRef.current === 'menu')) {
      deactivateAllEnemies();
      deactivateAllAnchors();
      waveDelayTimerRef.current = 0;
      pendingNextWaveRef.current = 0;
      currentWaveRef.current = 0;

      if (activeMission === 'doombot-swarm') {
        resetBarricades();
        spawnMission3Wave(1);
      } else if (activeMission === 'he-is-extinction') {
        spawnRiftAnchors();
      } else if (activeMission === null && screen === 'playing') {
        resetBarricades();
        spawnAmbientDoombots();
      }
    } else if (activeMission === null && screen === 'playing') {
      let anyAmbient = false;
      for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
        if (enemies.current[i].active && enemies.current[i].isAmbient) {
          anyAmbient = true;
          break;
        }
      }
      if (!anyAmbient) {
        ambientRespawnTimerRef.current += dt;
        if (ambientRespawnTimerRef.current >= 10) {
          ambientRespawnTimerRef.current = 0;
          spawnAmbientDoombots();
        }
      } else {
        ambientRespawnTimerRef.current = 0;
      }
    }

    lastMissionRef.current = activeMission;
    lastScreenRef.current = screen;

    const simDt = isHitStopped ? 0 : dt;

    // Handle inter-wave spawn delay for Mission 3
    if (
      screen === 'playing' &&
      !isCinematic &&
      simDt > 0 &&
      activeMission === 'doombot-swarm' &&
      pendingNextWaveRef.current > 0
    ) {
      waveDelayTimerRef.current -= simDt;
      if (waveDelayTimerRef.current <= 0) {
        const nextWave = pendingNextWaveRef.current;
        pendingNextWaveRef.current = 0;
        spawnMission3Wave(nextWave);
        emitSound('mission-start');
      }
    }

    const px = inputState.playerWorldPos[0];
    const py = inputState.playerWorldPos[1];
    const pz = inputState.playerWorldPos[2];
    const elapsed = state.clock.elapsedTime;

    // Update active enemy slots
    for (let i = 0; i < ENEMY_POOL_SIZE; i++) {
      const slot = enemies.current[i];
      const grp = enemyGroupRefs.current[i];
      if (!grp) continue;

      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      grp.visible = true;
      const doomVis = doombotVisualRefs.current[i];
      const sentVis = sentinelVisualRefs.current[i];
      if (doomVis) doomVis.visible = slot.kind === 'doombot';
      if (sentVis) sentVis.visible = slot.kind === 'sentinel';

      if (slot.hitFlashTimer > 0 && simDt > 0) {
        slot.hitFlashTimer = Math.max(0, slot.hitFlashTimer - simDt);
      }

      if (screen === 'playing' && !isCinematic && simDt > 0) {
        const dx = px - slot.position[0];
        const dz = pz - slot.position[2];
        const distToPlayer = Math.hypot(dx, dz);
        const attackRange = slot.kind === 'sentinel' ? 5.2 : 3.2;
        const aggroRange = slot.isAmbient ? 26 : 140;

        if (slot.attackPhase === 'telegraph') {
          slot.attackTimer -= simDt;
          if (slot.attackTimer <= 0) {
            slot.attackPhase = 'cooldown';
            slot.attackTimer = slot.kind === 'sentinel' ? 1.5 : 1.1;
            if (distToPlayer <= attackRange + 1.5 && Math.abs(py - slot.position[1]) < 4.5) {
              const dmg = slot.kind === 'sentinel' ? 24 : 12;
              useGameStore.getState().damagePlayer(dmg);
              emitSound('player-hurt');
              emitVfx({
                kind: 'burst',
                origin: [px, py + 0.5, pz],
                color: slot.kind === 'sentinel' ? '#ec4899' : '#ef4444',
                scale: slot.kind === 'sentinel' ? 1.5 : 0.9,
                duration: 0.25,
                shake: slot.kind === 'sentinel' ? 0.35 : 0.18,
              });
            }
          }
        } else {
          if (slot.attackPhase === 'cooldown') {
            slot.attackTimer -= simDt;
            if (slot.attackTimer <= 0) slot.attackPhase = 'chase';
          }

          if (distToPlayer <= aggroRange) {
            slot.yaw = Math.atan2(dx, dz);
            if (distToPlayer <= attackRange && slot.attackPhase === 'chase') {
              slot.attackPhase = 'telegraph';
              slot.maxTelegraph = slot.kind === 'sentinel' ? 0.85 : 0.62;
              slot.attackTimer = slot.maxTelegraph;
            } else if (distToPlayer > attackRange * 0.85) {
              const chaseSpeed = slot.kind === 'sentinel' ? 4.6 : 5.8;
              const inv = 1 / Math.max(0.01, distToPlayer);
              slot.position[0] += dx * inv * chaseSpeed * simDt;
              slot.position[2] += dz * inv * chaseSpeed * simDt;
            }
          } else if (slot.isAmbient) {
            slot.patrolAngle += simDt * 0.65;
            const targetX = slot.homePos[0] + Math.cos(slot.patrolAngle) * 5;
            const targetZ = slot.homePos[2] + Math.sin(slot.patrolAngle) * 5;
            const pdx = targetX - slot.position[0];
            const pdz = targetZ - slot.position[2];
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 0.2) {
              slot.yaw = Math.atan2(pdx, pdz);
              slot.position[0] += (pdx / pDist) * 2.8 * simDt;
              slot.position[2] += (pdz / pDist) * 2.8 * simDt;
            }
          }
        }

        slot.position[0] += slot.velocity[0] * simDt;
        slot.position[2] += slot.velocity[2] * simDt;
        const damp = Math.exp(-7 * simDt);
        slot.velocity[0] *= damp;
        slot.velocity[2] *= damp;

        const maxCoord = WORLD_HALF_EXTENT - 4;
        slot.position[0] = Math.max(-maxCoord, Math.min(maxCoord, slot.position[0]));
        slot.position[2] = Math.max(-maxCoord, Math.min(maxCoord, slot.position[2]));
      }

      // Grounded transform at y = 0 so feet sit cleanly on the floor
      grp.position.set(slot.position[0], 0, slot.position[2]);
      grp.rotation.y = slot.yaw;

      const teleMesh = telegraphRingRefs.current[i];
      const teleFill = telegraphFillRefs.current[i];
      if (teleMesh && teleFill) {
        if (slot.attackPhase === 'telegraph') {
          teleMesh.visible = true;
          teleFill.visible = true;
          const baseRadius = slot.kind === 'sentinel' ? 5.2 : 3.1;
          const pulse = baseRadius * (0.9 + Math.sin(elapsed * 22) * 0.1);
          const progress = Math.max(
            0.1,
            Math.min(1, 1 - slot.attackTimer / Math.max(0.1, slot.maxTelegraph))
          );
          teleMesh.scale.set(pulse, pulse, 1);
          teleFill.scale.set(baseRadius * progress, baseRadius * progress, 1);
        } else {
          teleMesh.visible = false;
          teleFill.visible = false;
        }
      }

      const armL = enemyArmLeftRefs.current[i];
      const armR = enemyArmRightRefs.current[i];
      const raiseAngle =
        slot.attackPhase === 'telegraph' ? -1.35 : Math.sin(elapsed * 5 + i) * 0.18;
      if (armL) armL.rotation.x = raiseAngle;
      if (armR) armR.rotation.x = raiseAngle;

      const bodyMat =
        slot.kind === 'sentinel' ? sentinelBodyMats.current[i] : doombotBodyMats.current[i];
      if (bodyMat) {
        if (slot.hitFlashTimer > 0) {
          bodyMat.emissive.set('#ffffff');
          bodyMat.emissiveIntensity = 1.6;
        } else if (slot.attackPhase === 'telegraph') {
          bodyMat.emissive.set('#ef4444');
          bodyMat.emissiveIntensity = 0.55;
        } else {
          bodyMat.emissive.set('#000000');
          bodyMat.emissiveIntensity = 0;
        }
      }
    }

    // Update Mission 2 Rift Anchors visuals
    for (let i = 0; i < RIFT_ANCHOR_COUNT; i++) {
      const a = anchors.current[i];
      const grp = anchorGroupRefs.current[i];
      if (!grp) continue;

      if (!a.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      grp.visible = true;
      if (a.hitFlashTimer > 0 && simDt > 0) {
        a.hitFlashTimer = Math.max(0, a.hitFlashTimer - simDt);
      }

      grp.position.set(
        a.position[0],
        a.position[1] + Math.sin(elapsed * 2.5 + i) * 0.25,
        a.position[2]
      );
      if (simDt > 0) {
        grp.rotation.y += simDt * 1.1;
      }

      const ring = anchorRingRefs.current[i];
      if (ring) {
        ring.rotation.x = elapsed * 1.8 + i;
        ring.rotation.z = elapsed * 1.2;
      }

      const mat = anchorCrystalMats.current[i];
      if (mat) {
        if (a.hitFlashTimer > 0) {
          mat.emissive.set('#ffffff');
          mat.emissiveIntensity = 2.2;
        } else {
          mat.emissive.set('#a855f7');
          mat.emissiveIntensity = 0.7 + (a.hp / a.maxHp) * 0.8;
        }
      }
    }

    // Update 6 Interactive Throwable Metal Crates / Latverian Pillars
    const targets = getTargetables();
    for (let i = 0; i < METAL_CRATE_COUNT; i++) {
      const crate = crates.current[i];
      const grp = crateGroupRefs.current[i];
      if (!grp) continue;

      if (crate.hitFlashTimer > 0 && simDt > 0) {
        crate.hitFlashTimer = Math.max(0, crate.hitFlashTimer - simDt);
      }

      if (crate.state === 'respawning') {
        grp.visible = false;
        if (screen === 'playing' && simDt > 0) {
          crate.respawnTimer -= simDt;
          if (crate.respawnTimer <= 0) {
            crate.state = 'idle';
            crate.hp = crate.maxHp;
            crate.pos[0] = crate.homePos[0];
            crate.pos[1] = crate.homePos[1];
            crate.pos[2] = crate.homePos[2];
            crate.vel[0] = 0;
            crate.vel[1] = 0;
            crate.vel[2] = 0;
            crate.rot[0] = 0;
            crate.rot[1] = i * 0.6;
            crate.rot[2] = 0;
            crate.targetPos[0] = crate.pos[0];
            crate.targetPos[1] = crate.pos[1] + 0.9;
            crate.targetPos[2] = crate.pos[2];
            registerCrateSlot(crate);
          }
        }
        continue;
      }

      grp.visible = true;

      if (screen === 'playing' && simDt > 0) {
        if (crate.state === 'levitating') {
          crate.stateTimer -= simDt;
          const holdX = px + inputState.playerForward[0] * 2.4;
          const holdY = py + 1.25;
          const holdZ = pz + inputState.playerForward[2] * 2.4;
          const pullAlpha = 1 - Math.exp(-9 * simDt);
          crate.pos[0] = THREE.MathUtils.lerp(crate.pos[0], holdX, pullAlpha);
          crate.pos[1] = THREE.MathUtils.lerp(crate.pos[1], holdY, pullAlpha);
          crate.pos[2] = THREE.MathUtils.lerp(crate.pos[2], holdZ, pullAlpha);
          crate.rot[0] += simDt * 5;
          crate.rot[1] += simDt * 8;

          if (crate.stateTimer <= 0) {
            // Find nearest enemy or Boss Doom to hurl the levitated metal crate toward!
            let bestTarget: (typeof targets)[number] | null = null;
            let bestDist = 48;
            for (let t = 0; t < targets.length; t++) {
              const cand = targets[t];
              if (cand.kind === 'metal-crate') continue;
              const d = Math.hypot(
                cand.position[0] - crate.pos[0],
                cand.position[1] - crate.pos[1],
                cand.position[2] - crate.pos[2]
              );
              if (d < bestDist) {
                bestDist = d;
                bestTarget = cand;
              }
            }

            const speed = 38;
            if (bestTarget) {
              crate.targetId = bestTarget.id;
              const dx = bestTarget.position[0] - crate.pos[0];
              const dy = bestTarget.position[1] - (crate.pos[1] + 0.8);
              const dz = bestTarget.position[2] - crate.pos[2];
              const inv = 1 / Math.max(0.1, Math.hypot(dx, dy, dz));
              crate.vel[0] = dx * inv * speed;
              crate.vel[1] = dy * inv * speed;
              crate.vel[2] = dz * inv * speed;
            } else {
              crate.targetId = null;
              crate.vel[0] = inputState.playerForward[0] * speed;
              crate.vel[1] = 0;
              crate.vel[2] = inputState.playerForward[2] * speed;
            }
            crate.state = 'thrown';
            crate.stateTimer = 1.45;
            emitVfx({
              kind: 'crackle',
              origin: [crate.pos[0], crate.pos[1] + 0.8, crate.pos[2]],
              color: '#d946ef',
              scale: 1.35,
              duration: 0.35,
            });
            emitSound('magnetic-pull');
          }
        } else if (crate.state === 'thrown') {
          crate.stateTimer -= simDt;
          // Gentle homing correction if locked onto a moving target
          if (crate.targetId) {
            const locked = targets.find((t) => t.id === crate.targetId);
            if (locked) {
              const dx = locked.position[0] - crate.pos[0];
              const dy = locked.position[1] - (crate.pos[1] + 0.7);
              const dz = locked.position[2] - crate.pos[2];
              const inv = 1 / Math.max(0.1, Math.hypot(dx, dy, dz));
              const speed = 38;
              crate.vel[0] = THREE.MathUtils.lerp(crate.vel[0], dx * inv * speed, 0.25);
              crate.vel[1] = THREE.MathUtils.lerp(crate.vel[1], dy * inv * speed, 0.25);
              crate.vel[2] = THREE.MathUtils.lerp(crate.vel[2], dz * inv * speed, 0.25);
            }
          }

          crate.pos[0] += crate.vel[0] * simDt;
          crate.pos[1] += crate.vel[1] * simDt;
          crate.pos[2] += crate.vel[2] * simDt;
          crate.rot[0] += simDt * 14;
          crate.rot[2] += simDt * 11;

          let impactedTarget: (typeof targets)[number] | null = null;
          for (let t = 0; t < targets.length; t++) {
            const cand = targets[t];
            if (cand.kind === 'metal-crate') continue;
            const d = Math.hypot(
              cand.position[0] - crate.pos[0],
              cand.position[1] - (crate.pos[1] + 0.8),
              cand.position[2] - crate.pos[2]
            );
            if (d <= 2.35 + cand.radius) {
              impactedTarget = cand;
              break;
            }
          }

          if (impactedTarget || crate.stateTimer <= 0 || crate.pos[1] < -0.5) {
            const impactPos: [number, number, number] = [
              crate.pos[0],
              Math.max(0.8, crate.pos[1] + 0.8),
              crate.pos[2],
            ];
            const vLen = Math.hypot(crate.vel[0], crate.vel[2]) || 1;
            const dir: [number, number, number] = [crate.vel[0] / vLen, 0.35, crate.vel[2] / vLen];

            let hitAnything = false;
            if (impactedTarget) {
              const prevShield = useGameStore.getState().bossState.shieldHp;
              const isShield = impactedTarget.kind === 'boss-doom' && prevShield > 0;
              impactedTarget.applyDamage(85, 2.2, dir, false);
              hitAnything = true;
              emitDamageNumber({
                amount: 85,
                position: [
                  impactedTarget.position[0],
                  impactedTarget.position[1] + 1.4,
                  impactedTarget.position[2],
                ],
                color: isShield ? '#4ade80' : '#e879f9',
                isCrit: true,
                isShield,
              });
              useGameStore.getState().registerHitCombo();
            }

            // Splash damage to nearby foes
            for (let t = 0; t < targets.length; t++) {
              const cand = targets[t];
              if (cand.kind === 'metal-crate' || cand.id === impactedTarget?.id) continue;
              const d = Math.hypot(
                cand.position[0] - impactPos[0],
                cand.position[1] - impactPos[1],
                cand.position[2] - impactPos[2]
              );
              if (d <= 4.5 + cand.radius) {
                cand.applyDamage(55, 2.2, dir, false);
                hitAnything = true;
                emitDamageNumber({
                  amount: 55,
                  position: [cand.position[0], cand.position[1] + 1.2, cand.position[2]],
                  color: '#c084fc',
                  isCrit: true,
                });
                useGameStore.getState().registerHitCombo();
              }
            }

            if (hitAnything) {
              useGameStore.getState().triggerHitStop(0.06);
              inputState.cameraTrauma = Math.min(1.5, inputState.cameraTrauma + 0.45);
            }

            emitVfx({
              kind: 'shield-break',
              origin: impactPos,
              color: '#c084fc',
              scale: 2.3,
              duration: 0.58,
              shake: 0.48,
            });
            emitSound('shield-break');

            crate.state = 'respawning';
            crate.respawnTimer = 14;
            crate.unregister?.();
            crate.unregister = null;
          }
        } else {
          // Idle crate: integrate knockback sliding & collide with nearby enemies
          crate.pos[0] += crate.vel[0] * simDt;
          crate.pos[2] += crate.vel[2] * simDt;
          const damp = Math.exp(-6 * simDt);
          crate.vel[0] *= damp;
          crate.vel[2] *= damp;

          const speed = Math.hypot(crate.vel[0], crate.vel[2]);
          if (speed > 2.6) {
            crate.rot[1] += simDt * 4;
            for (let t = 0; t < targets.length; t++) {
              const cand = targets[t];
              if (cand.kind === 'metal-crate') continue;
              const d = Math.hypot(
                cand.position[0] - crate.pos[0],
                cand.position[2] - crate.pos[2]
              );
              if (d <= 1.9 + cand.radius) {
                const dir: [number, number, number] = [
                  crate.vel[0] / speed,
                  0.3,
                  crate.vel[2] / speed,
                ];
                cand.applyDamage(45, 1.5, dir, false);
                emitDamageNumber({
                  amount: 45,
                  position: [cand.position[0], cand.position[1] + 1.2, cand.position[2]],
                  color: '#fbbf24',
                  isCrit: false,
                });
                useGameStore.getState().registerHitCombo();
                useGameStore.getState().triggerHitStop(0.04);
                emitVfx({
                  kind: 'burst',
                  origin: [crate.pos[0], crate.pos[1] + 0.9, crate.pos[2]],
                  color: '#f59e0b',
                  scale: 1.75,
                  duration: 0.4,
                  shake: 0.25,
                });
                emitSound('shield-break');
                crate.state = 'respawning';
                crate.respawnTimer = 14;
                crate.unregister?.();
                crate.unregister = null;
                break;
              }
            }
          }
        }
      }

      crate.targetPos[0] = crate.pos[0];
      crate.targetPos[1] = crate.pos[1] + 0.9;
      crate.targetPos[2] = crate.pos[2];

      grp.position.set(crate.pos[0], crate.pos[1], crate.pos[2]);
      grp.rotation.set(crate.rot[0], crate.rot[1], crate.rot[2]);

      const cMat = crateMats.current[i];
      if (cMat) {
        if (crate.hitFlashTimer > 0) {
          cMat.emissive.set('#ffffff');
          cMat.emissiveIntensity = 1.4;
        } else if (crate.state === 'levitating' || crate.state === 'thrown') {
          cMat.emissive.set('#c084fc');
          cMat.emissiveIntensity = 1.6;
        } else {
          cMat.emissive.set(crate.style === 'pillar' ? '#10b981' : '#38bdf8');
          cMat.emissiveIntensity = 0.25;
        }
      }
    }

    // Update Ruins Destructible Barricades
    for (let i = 0; i < BARRICADE_COUNT; i++) {
      const bar = barricades.current[i];
      const grp = barricadeGroupRefs.current[i];
      if (!grp) continue;
      if (!bar.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }
      grp.visible = true;
      if (bar.hitFlashTimer > 0 && simDt > 0) {
        bar.hitFlashTimer = Math.max(0, bar.hitFlashTimer - simDt);
      }
      const bMat = barricadeMats.current[i];
      if (bMat) {
        if (bar.hitFlashTimer > 0) {
          bMat.emissive.set('#ffffff');
          bMat.emissiveIntensity = 1.5;
        } else {
          bMat.emissive.set('#dc2626');
          bMat.emissiveIntensity = 0.22;
        }
      }
    }
  });

  return (
    <group name="enemy-ai">
      {enemyIndices.map((idx) => {
        const doombotFallback = (
          <group>
            {/* Boots grounded at y = 0 */}
            <mesh position={[-0.22, 0.08, 0.03]} castShadow>
              <boxGeometry args={[0.28, 0.16, 0.36]} />
              <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh position={[0.22, 0.08, 0.03]} castShadow>
              <boxGeometry args={[0.28, 0.16, 0.36]} />
              <meshStandardMaterial color="#0f172a" metalness={0.75} roughness={0.3} />
            </mesh>
            {/* Armored Legs */}
            <mesh position={[-0.22, 0.5, 0]} castShadow>
              <boxGeometry args={[0.28, 0.68, 0.3]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[0.22, 0.5, 0]} castShadow>
              <boxGeometry args={[0.28, 0.68, 0.3]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
            </mesh>
            {/* Green Latverian Tunic & Cloak */}
            <mesh position={[0, 0.96, -0.03]} castShadow>
              <boxGeometry args={[0.92, 0.56, 0.54]} />
              <meshStandardMaterial color="#14532d" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.15, -0.32]} rotation={[0.1, 0, 0]} castShadow>
              <boxGeometry args={[0.96, 1.25, 0.08]} />
              <meshStandardMaterial color="#166534" roughness={0.78} />
            </mesh>
            {/* Armored Torso */}
            <mesh position={[0, 1.38, 0]} castShadow>
              <boxGeometry args={[0.95, 0.92, 0.54]} />
              <meshStandardMaterial
                ref={(el) => {
                  doombotBodyMats.current[idx] = el;
                }}
                color="#475569"
                metalness={0.82}
                roughness={0.28}
              />
            </mesh>
            {/* Shoulder Pauldrons */}
            <mesh position={[-0.56, 1.72, 0]} castShadow>
              <boxGeometry args={[0.32, 0.24, 0.44]} />
              <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh position={[0.56, 1.72, 0]} castShadow>
              <boxGeometry args={[0.32, 0.24, 0.44]} />
              <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
            </mesh>
            {/* Chest Reactor */}
            <mesh position={[0, 1.44, 0.29]}>
              <cylinderGeometry args={[0.14, 0.14, 0.06, 12]} />
              <meshBasicMaterial color="#22c55e" toneMapped={false} />
            </mesh>
            {/* Hooded Mask Head + Glowing Eye Visors */}
            <mesh position={[0, 2.04, 0]} castShadow>
              <boxGeometry args={[0.48, 0.52, 0.48]} />
              <meshStandardMaterial color="#166534" roughness={0.6} />
            </mesh>
            <mesh position={[0, 2.02, 0.22]}>
              <boxGeometry args={[0.34, 0.38, 0.1]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
            </mesh>
            <mesh position={[-0.08, 2.07, 0.28]}>
              <boxGeometry args={[0.09, 0.045, 0.04]} />
              <meshBasicMaterial color="#4ade80" toneMapped={false} />
            </mesh>
            <mesh position={[0.08, 2.07, 0.28]}>
              <boxGeometry args={[0.09, 0.045, 0.04]} />
              <meshBasicMaterial color="#4ade80" toneMapped={false} />
            </mesh>
            {/* Articulated Arms */}
            <mesh
              ref={(el) => {
                enemyArmLeftRefs.current[idx] = el;
              }}
              position={[-0.64, 1.25, 0.08]}
              castShadow
            >
              <boxGeometry args={[0.26, 0.86, 0.28]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.32} />
            </mesh>
            <mesh
              ref={(el) => {
                enemyArmRightRefs.current[idx] = el;
              }}
              position={[0.64, 1.25, 0.08]}
              castShadow
            >
              <boxGeometry args={[0.26, 0.86, 0.28]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.32} />
            </mesh>
          </group>
        );

        const sentinelFallback = (
          <group>
            {/* Grounded Heavy Boots at y = 0 */}
            <mesh position={[-0.6, 0.16, 0.08]} castShadow>
              <boxGeometry args={[0.78, 0.32, 0.92]} />
              <meshStandardMaterial color="#311042" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh position={[0.6, 0.16, 0.08]} castShadow>
              <boxGeometry args={[0.78, 0.32, 0.92]} />
              <meshStandardMaterial color="#311042" metalness={0.75} roughness={0.3} />
            </mesh>
            {/* Legs */}
            <mesh position={[-0.6, 1.08, 0]} castShadow>
              <boxGeometry args={[0.72, 1.56, 0.76]} />
              <meshStandardMaterial color="#4c1d95" metalness={0.68} roughness={0.35} />
            </mesh>
            <mesh position={[0.6, 1.08, 0]} castShadow>
              <boxGeometry args={[0.72, 1.56, 0.76]} />
              <meshStandardMaterial color="#4c1d95" metalness={0.68} roughness={0.35} />
            </mesh>
            {/* Massive Torso */}
            <mesh position={[0, 2.95, 0]} castShadow>
              <boxGeometry args={[2.2, 2.25, 1.3]} />
              <meshStandardMaterial
                ref={(el) => {
                  sentinelBodyMats.current[idx] = el;
                }}
                color="#581c87"
                metalness={0.78}
                roughness={0.28}
              />
            </mesh>
            {/* Magenta Chest Core */}
            <mesh position={[0, 3.1, 0.68]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.42, 0.42, 0.12, 16]} />
              <meshBasicMaterial color="#ec4899" toneMapped={false} />
            </mesh>
            {/* Head + Glowing Visor */}
            <mesh position={[0, 4.5, 0]} castShadow>
              <boxGeometry args={[0.95, 1.0, 0.95]} />
              <meshStandardMaterial color="#7e22ce" metalness={0.75} roughness={0.28} />
            </mesh>
            <mesh position={[0, 4.56, 0.49]}>
              <boxGeometry args={[0.74, 0.22, 0.08]} />
              <meshBasicMaterial color="#f472b6" toneMapped={false} />
            </mesh>
            {/* Massive Arms */}
            <mesh position={[-1.45, 2.85, 0.1]} castShadow>
              <boxGeometry args={[0.62, 2.1, 0.62]} />
              <meshStandardMaterial color="#3b0764" metalness={0.72} roughness={0.35} />
            </mesh>
            <mesh position={[1.45, 2.85, 0.1]} castShadow>
              <boxGeometry args={[0.62, 2.1, 0.62]} />
              <meshStandardMaterial color="#3b0764" metalness={0.72} roughness={0.35} />
            </mesh>
          </group>
        );

        return (
          <group
            key={`enemy-slot-${idx}`}
            ref={(el) => {
              enemyGroupRefs.current[idx] = el;
            }}
            visible={false}
            frustumCulled={false}
          >
            {/* Doombot visual (GLB from manifest if present, else grounded articulated rig) */}
            <group
              ref={(el) => {
                doombotVisualRefs.current[idx] = el;
              }}
            >
              {doombotModelPath ? (
                <GlbErrorBoundary key={doombotModelPath} fallback={doombotFallback}>
                  <Suspense fallback={doombotFallback}>
                    <ClonedEnemyGlb
                      url={doombotModelPath}
                      targetHeight={2.2}
                      fallback={doombotFallback}
                      enemySlotsRef={enemies}
                      slotIndex={idx}
                    />
                  </Suspense>
                </GlbErrorBoundary>
              ) : (
                doombotFallback
              )}
            </group>

            {/* Sentinel Alpha visual */}
            <group
              ref={(el) => {
                sentinelVisualRefs.current[idx] = el;
              }}
              visible={false}
            >
              {sentinelModelPath ? (
                <GlbErrorBoundary key={sentinelModelPath} fallback={sentinelFallback}>
                  <Suspense fallback={sentinelFallback}>
                    <ClonedEnemyGlb
                      url={sentinelModelPath}
                      targetHeight={4.8}
                      fallback={sentinelFallback}
                      enemySlotsRef={enemies}
                      slotIndex={idx}
                    />
                  </Suspense>
                </GlbErrorBoundary>
              ) : (
                sentinelFallback
              )}
            </group>

            {/* Grounded Red Attack Telegraph Ring + Expanding Fill Disc */}
            <mesh
              ref={(el) => {
                telegraphRingRefs.current[idx] = el;
              }}
              position={[0, 0.06, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <ringGeometry args={[0.78, 1, 32]} />
              <meshBasicMaterial
                color="#ef4444"
                side={THREE.DoubleSide}
                transparent
                opacity={0.85}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <mesh
              ref={(el) => {
                telegraphFillRefs.current[idx] = el;
              }}
              position={[0, 0.05, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <circleGeometry args={[0.8, 28]} />
              <meshBasicMaterial
                color="#dc2626"
                side={THREE.DoubleSide}
                transparent
                opacity={0.28}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}

      {/* Mission 2 Destructible Incursion Rift Anchors */}
      {anchorIndices.map((idx) => (
        <group
          key={`rift-anchor-${idx}`}
          ref={(el) => {
            anchorGroupRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh castShadow>
            <octahedronGeometry args={[1.15, 0]} />
            <meshStandardMaterial
              ref={(el) => {
                anchorCrystalMats.current[idx] = el;
              }}
              color="#7e22ce"
              emissive="#a855f7"
              emissiveIntensity={1.2}
              metalness={0.4}
              roughness={0.2}
            />
          </mesh>
          <mesh
            ref={(el) => {
              anchorRingRefs.current[idx] = el;
            }}
          >
            <torusGeometry args={[1.65, 0.1, 8, 28]} />
            <meshBasicMaterial color="#e879f9" toneMapped={false} />
          </mesh>
          <mesh position={[0, -1.65, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.3, 1.8, 24]} />
            <meshBasicMaterial
              color="#c084fc"
              side={THREE.DoubleSide}
              transparent
              opacity={0.55}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* 6 Interactive Throwable Metal Crates & Latverian Pillars */}
      {crateIndices.map((idx) => {
        const cfg = METAL_CRATE_LAYOUT[idx];
        return (
          <group
            key={`metal-crate-${idx}`}
            ref={(el) => {
              crateGroupRefs.current[idx] = el;
            }}
            position={cfg.pos}
            frustumCulled={false}
          >
            {cfg.style === 'crate' ? (
              <>
                {/* Recessed Obsidian Inner Core */}
                <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.48, 1.54, 1.48]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      crateMats.current[idx] = el;
                    }}
                    color="#0f172a"
                    metalness={0.82}
                    roughness={0.34}
                  />
                </mesh>
                {/* Top & Bottom Chamfered Gunmetal Armor Collars */}
                <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.72, 0.28, 1.72]} />
                  <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.26} />
                </mesh>
                <mesh position={[0, 1.56, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.72, 0.26, 1.72]} />
                  <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.24} />
                </mesh>
                {/* Top Beveled Latch Cap */}
                <mesh position={[0, 1.72, 0]} castShadow>
                  <boxGeometry args={[1.18, 0.1, 1.18]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.85} roughness={0.3} />
                </mesh>
                {/* 4 Beveled Corner Pilasters */}
                {[
                  [-0.72, -0.72],
                  [0.72, -0.72],
                  [-0.72, 0.72],
                  [0.72, 0.72],
                ].map(([cx, cz], cIdx) => (
                  <mesh key={`corner-${cIdx}`} position={[cx, 0.85, cz]} castShadow>
                    <boxGeometry args={[0.26, 1.62, 0.26]} />
                    <meshStandardMaterial color="#475569" metalness={0.9} roughness={0.22} />
                  </mesh>
                ))}
                {/* Diagonal Structural Side Ribs */}
                <mesh position={[0, 0.85, 0.76]} rotation={[0, 0, 0.72]}>
                  <boxGeometry args={[1.38, 0.14, 0.08]} />
                  <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.28} />
                </mesh>
                <mesh position={[0, 0.85, -0.76]} rotation={[0, 0, -0.72]}>
                  <boxGeometry args={[1.38, 0.14, 0.08]} />
                  <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.28} />
                </mesh>
                <mesh position={[0.76, 0.85, 0]} rotation={[0.72, 0, 0]}>
                  <boxGeometry args={[0.08, 0.14, 1.38]} />
                  <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.28} />
                </mesh>
                <mesh position={[-0.76, 0.85, 0]} rotation={[-0.72, 0, 0]}>
                  <boxGeometry args={[0.08, 0.14, 1.38]} />
                  <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.28} />
                </mesh>
                {/* Recessed Cyan/Emerald Energy Containment Seams */}
                <mesh position={[0, 0.85, 0]}>
                  <boxGeometry args={[1.54, 0.07, 1.54]} />
                  <meshBasicMaterial color="#38bdf8" toneMapped={false} />
                </mesh>
                <mesh position={[0, 1.77, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <ringGeometry args={[0.24, 0.36, 8]} />
                  <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} toneMapped={false} />
                </mesh>
                {/* Latverian Gold Crest Badges */}
                <mesh position={[0, 0.85, 0.79]}>
                  <octahedronGeometry args={[0.16, 0]} />
                  <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
                </mesh>
                <mesh position={[0, 0.85, -0.79]}>
                  <octahedronGeometry args={[0.16, 0]} />
                  <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
                </mesh>
                {/* Subtle Magnetized Ground Seal */}
                <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                  <ringGeometry args={[1.15, 1.32, 4]} />
                  <meshBasicMaterial
                    color="#c084fc"
                    side={THREE.DoubleSide}
                    transparent
                    opacity={0.38}
                    depthWrite={false}
                  />
                </mesh>
              </>
            ) : (
              <>
                {/* Stepped Octagonal Obsidian Plinth */}
                <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.96, 1.08, 0.28, 8]} />
                  <meshStandardMaterial color="#1e293b" metalness={0.86} roughness={0.28} />
                </mesh>
                <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.8, 0.92, 0.16, 8]} />
                  <meshStandardMaterial color="#475569" metalness={0.9} roughness={0.22} />
                </mesh>
                {/* Fluted Dark Steel Pillar Core */}
                <mesh position={[0, 1.32, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.56, 0.64, 1.88, 6]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      crateMats.current[idx] = el;
                    }}
                    color="#0f172a"
                    metalness={0.88}
                    roughness={0.26}
                  />
                </mesh>
                {/* 3 Vertical Armored Buttress Ribs */}
                {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, rIdx) => (
                  <mesh
                    key={`rib-${rIdx}`}
                    position={[Math.sin(ang) * 0.62, 1.3, Math.cos(ang) * 0.62]}
                    rotation={[0, ang, 0]}
                    castShadow
                  >
                    <boxGeometry args={[0.18, 1.82, 0.22]} />
                    <meshStandardMaterial color="#475569" metalness={0.9} roughness={0.22} />
                  </mesh>
                ))}
                {/* Twin Latverian Gold & Emerald Runic Bands */}
                <mesh position={[0, 0.78, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.68, 0.055, 8, 24]} />
                  <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
                </mesh>
                <mesh position={[0, 1.72, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.64, 0.055, 8, 24]} />
                  <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
                </mesh>
                <mesh position={[0, 1.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.69, 0.04, 6, 20]} />
                  <meshBasicMaterial color="#4ade80" toneMapped={false} />
                </mesh>
                {/* Crowned Capital & Arcane Focus Crystal */}
                <mesh position={[0, 2.28, 0]} castShadow>
                  <cylinderGeometry args={[0.78, 0.62, 0.2, 8]} />
                  <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.24} />
                </mesh>
                <mesh position={[0, 2.66, 0]}>
                  <octahedronGeometry args={[0.34, 0]} />
                  <meshBasicMaterial color="#22c55e" toneMapped={false} />
                </mesh>
                <mesh position={[0, 2.66, 0]} rotation={[0.4, 0.4, 0]}>
                  <torusGeometry args={[0.46, 0.035, 6, 16]} />
                  <meshStandardMaterial color="#eab308" metalness={0.92} roughness={0.2} />
                </mesh>
              </>
            )}
          </group>
        );
      })}

      {/* 4 Destructible Doombot Cover Barricades in the Ruins */}
      {barricadeIndices.map((idx) => {
        const cfg = BARRICADE_LAYOUT[idx];
        return (
          <group
            key={`ruins-barricade-${idx}`}
            ref={(el) => {
              barricadeGroupRefs.current[idx] = el;
            }}
            position={cfg.pos}
            rotation={[0, cfg.rotY, 0]}
            frustumCulled={false}
          >
            {/* Heavy Grounded Base Skirt */}
            <mesh position={[0, 0.16, 0.04]} castShadow receiveShadow>
              <boxGeometry args={[3.55, 0.32, 0.72]} />
              <meshStandardMaterial color="#0f172a" metalness={0.82} roughness={0.35} />
            </mesh>
            {/* Angled Armored Blast Shield Wall */}
            <mesh position={[0, 0.78, 0]} rotation={[-0.18, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[3.35, 1.24, 0.36]} />
              <meshStandardMaterial
                ref={(el) => {
                  barricadeMats.current[idx] = el;
                }}
                color="#1e293b"
                metalness={0.8}
                roughness={0.34}
              />
            </mesh>
            {/* Top Beveled Armor Lip */}
            <mesh position={[0, 1.4, -0.1]} rotation={[-0.18, 0, 0]} castShadow>
              <boxGeometry args={[3.45, 0.14, 0.44]} />
              <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.25} />
            </mesh>
            {/* 3 Vertical Structural Armor Ribs */}
            {[-1.05, 0, 1.05].map((rx, rIdx) => (
              <mesh
                key={`brib-${rIdx}`}
                position={[rx, 0.78, 0.14]}
                rotation={[-0.18, 0, 0]}
                castShadow
              >
                <boxGeometry args={[0.2, 1.22, 0.18]} />
                <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.24} />
              </mesh>
            ))}
            {/* Recessed Glowing Hazard Energy Seams */}
            <mesh position={[-0.52, 1.08, 0.14]} rotation={[-0.18, 0, 0]}>
              <boxGeometry args={[0.72, 0.08, 0.14]} />
              <meshBasicMaterial color="#ef4444" toneMapped={false} />
            </mesh>
            <mesh position={[0.52, 1.08, 0.14]} rotation={[-0.18, 0, 0]}>
              <boxGeometry args={[0.72, 0.08, 0.14]} />
              <meshBasicMaterial color="#ef4444" toneMapped={false} />
            </mesh>
            {/* Left & Right Anchor Buttresses + Rear Struts */}
            <mesh position={[-1.55, 0.46, -0.22]} castShadow>
              <boxGeometry args={[0.42, 0.92, 0.92]} />
              <meshStandardMaterial color="#334155" metalness={0.84} roughness={0.3} />
            </mesh>
            <mesh position={[1.55, 0.46, -0.22]} castShadow>
              <boxGeometry args={[0.42, 0.92, 0.92]} />
              <meshStandardMaterial color="#334155" metalness={0.84} roughness={0.3} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
