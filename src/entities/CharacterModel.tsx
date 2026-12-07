import { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CHARACTERS } from '../data/characters';
import type { AnimState, HeroId } from '../types/game';
import { getHeroModelPath, preloadManifest, useManifestVersion } from './AssetLoader';

export interface CharacterModelProps {
  heroId: HeroId;
  animState?: AnimState;
  scale?: number;
  isAllyOrBoss?: boolean;
}

interface ErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class ModelErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface GlbHeroProps {
  url: string;
  heroId: HeroId;
  animState: AnimState;
  isAllyOrBoss: boolean;
}

type MixamoBoneKey =
  | 'hips'
  | 'spine'
  | 'spine1'
  | 'head'
  | 'leftArm'
  | 'leftForeArm'
  | 'rightArm'
  | 'rightForeArm'
  | 'leftUpLeg'
  | 'leftLeg'
  | 'rightUpLeg'
  | 'rightLeg';

interface MixamoBoneEntry {
  bone: THREE.Object3D;
  restLocalQuat: THREE.Quaternion;
  restWorldQuat: THREE.Quaternion;
  invRestWorldQuat: THREE.Quaternion;
}

type MixamoRigMap = Partial<Record<MixamoBoneKey, MixamoBoneEntry>>;

const MIXAMO_BONE_KEYS: Record<string, MixamoBoneKey> = {
  hips: 'hips',
  spine: 'spine',
  spine1: 'spine1',
  head: 'head',
  leftarm: 'leftArm',
  leftforearm: 'leftForeArm',
  rightarm: 'rightArm',
  rightforearm: 'rightForeArm',
  leftupleg: 'leftUpLeg',
  leftleg: 'leftLeg',
  rightupleg: 'rightUpLeg',
  rightleg: 'rightLeg',
};

const _scratchEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _scratchModelQuat = new THREE.Quaternion();
const _scratchDeltaQuat = new THREE.Quaternion();
const _scratchTargetQuat = new THREE.Quaternion();

function normalizeBoneName(name: string): string {
  return name.toLowerCase().replace(/^mixamorig:?/, '');
}

function applyBonePose(
  entry: MixamoBoneEntry | undefined,
  rx: number,
  ry: number,
  rz: number,
  lerpAmt: number
): void {
  if (!entry) return;
  _scratchEuler.set(rx, ry, rz, 'XYZ');
  _scratchModelQuat.setFromEuler(_scratchEuler);
  _scratchDeltaQuat
    .copy(entry.invRestWorldQuat)
    .multiply(_scratchModelQuat)
    .multiply(entry.restWorldQuat);
  _scratchTargetQuat.copy(entry.restLocalQuat).multiply(_scratchDeltaQuat);
  entry.bone.quaternion.slerp(_scratchTargetQuat, lerpAmt);
}

function selectClipForAnimState(
  animations: THREE.AnimationClip[],
  animState: AnimState
): THREE.AnimationClip | null {
  if (!animations || animations.length === 0) return null;
  const keywordMap: Record<AnimState, string[]> = {
    idle: ['idle', 'stand', 'breath'],
    run: ['run', 'walk', 'sprint', 'move'],
    jump: ['jump', 'leap', 'air'],
    fly: ['fly', 'hover', 'float', 'glide'],
    attack: ['attack', 'slash', 'punch', 'strike', 'cast'],
    block: ['block', 'guard', 'shield', 'defend'],
    hit: ['hit', 'hurt', 'damage', 'recoil'],
  };
  const keywords = keywordMap[animState];
  for (const kw of keywords) {
    const match = animations.find((clip) => clip.name.toLowerCase().includes(kw));
    if (match) return match;
  }
  return animations[0] ?? null;
}

function GlbHeroModel({ url, heroId, animState, isAllyOrBoss }: GlbHeroProps) {
  const gltf = useGLTF(url);
  const def = CHARACTERS[heroId];
  const rootRef = useRef<THREE.Group>(null);
  const animTimeRef = useRef(0);
  const attackPhaseRef = useRef(0);
  const prevAnimRef = useRef<AnimState>(animState);
  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  const targetHeight = heroId === 'doom' && isAllyOrBoss ? 2.05 : 1.9;

  const { clonedScene, mixer, hasSkin, hasAnimations, mixamoRig } = useMemo(() => {
    const cloned = cloneSkeleton(gltf.scene);
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);
    cloned.updateMatrixWorld(true);

    let foundSkin = false;
    const rig: MixamoRigMap = {};

    cloned.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        foundSkin = true;
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 1, 1.15);
            }
          }
        }
      }
      const key = MIXAMO_BONE_KEYS[normalizeBoneName(obj.name)];
      if (key && !rig[key]) {
        const restWorldQuat = new THREE.Quaternion();
        obj.getWorldQuaternion(restWorldQuat);
        rig[key] = {
          bone: obj,
          restLocalQuat: obj.quaternion.clone(),
          restWorldQuat,
          invRestWorldQuat: restWorldQuat.clone().invert(),
        };
      }
    });

    // Auto-compute Box3 bounds once on clone, scale uniformly to targetHeight, and ground min.y at 0.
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

    const animCount = gltf.animations ? gltf.animations.length : 0;
    const animMixer = animCount > 0 ? new THREE.AnimationMixer(cloned) : null;

    return {
      clonedScene: cloned,
      mixer: animMixer,
      hasSkin: foundSkin,
      hasAnimations: animCount > 0,
      mixamoRig: rig,
    };
  }, [gltf.scene, gltf.animations, targetHeight]);

  const useFallbackRig = !hasSkin && !hasAnimations;

  useEffect(() => {
    if (!mixer || useFallbackRig) return;
    const clip = selectClipForAnimState(gltf.animations, animState);
    if (!clip) return;

    const nextAction = mixer.clipAction(clip);
    const prevAction = activeActionRef.current;

    if (prevAction !== nextAction) {
      nextAction.reset().fadeIn(0.15).play();
      if (prevAction) {
        prevAction.fadeOut(0.15);
      }
      activeActionRef.current = nextAction;
    }
  }, [mixer, gltf.animations, animState, useFallbackRig]);

  useEffect(() => {
    return () => {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(clonedScene);
      }
      activeActionRef.current = null;
    };
  }, [mixer, clonedScene]);

  useFrame((_, delta) => {
    if (useFallbackRig) return;
    const dt = Math.min(delta, 0.05);
    if (mixer) {
      mixer.update(dt);
    }

    const root = rootRef.current;
    if (!root) return;
    animTimeRef.current += dt;
    const t = animTimeRef.current;

    if (animState === 'attack') {
      if (prevAnimRef.current !== 'attack') {
        attackPhaseRef.current = 0;
      }
      attackPhaseRef.current += dt * 14;
    } else {
      attackPhaseRef.current = 0;
    }
    prevAnimRef.current = animState;

    const lerpAmt = 1 - Math.exp(-14 * dt);

    let targetPosY = 0;
    let targetPosZ = 0;
    let targetRotX = 0;
    let targetRotY = 0;
    let targetRotZ = 0;

    // Mixamo bone targets in model space (relative to T-pose bind)
    let spineRx = 0;
    let spineRy = 0;
    let spine1Rx = 0;
    let headRx = 0;
    let lArmRx = -0.18;
    let lArmRz = -1.14;
    let rArmRx = -0.18;
    let rArmRz = 1.14;
    let lForeRx = -0.35;
    let rForeRx = -0.35;
    let lUpLegRx = 0;
    let lUpLegRz = -0.04;
    let rUpLegRx = 0;
    let rUpLegRz = 0.04;
    let lLegRx = 0.06;
    let rLegRx = 0.06;

    if (animState === 'fly') {
      targetRotX = 0.34;
      targetRotZ = Math.sin(t * 2.2) * 0.06;
      targetPosY = 0.18 + Math.sin(t * 3.8) * 0.09;

      spineRx = 0.12;
      headRx = -0.38;
      lArmRx = 0.25;
      lArmRz = -1.05;
      rArmRx = 0.25;
      rArmRz = 1.05;
      lForeRx = -0.2;
      rForeRx = -0.2;
      lUpLegRx = 0.22 + Math.sin(t * 3.8) * 0.06;
      rUpLegRx = 0.3 - Math.sin(t * 3.8) * 0.06;
      lLegRx = 0.18;
      rLegRx = 0.26;
    } else if (animState === 'run') {
      const cycle = t * 11.5;
      const swing = Math.sin(cycle);
      targetPosY = Math.abs(Math.cos(cycle)) * 0.075;
      targetRotX = 0.12;

      spineRx = 0.16;
      spineRy = -swing * 0.14;
      headRx = -0.14;

      lArmRx = swing * 0.8;
      lArmRz = -1.18;
      rArmRx = -swing * 0.8;
      rArmRz = 1.18;
      lForeRx = -0.75 - Math.max(0, -swing) * 0.45;
      rForeRx = -0.75 - Math.max(0, swing) * 0.45;

      lUpLegRx = -swing * 0.78;
      rUpLegRx = swing * 0.78;
      lLegRx = Math.max(0.08, swing * 0.85 + 0.25);
      rLegRx = Math.max(0.08, -swing * 0.85 + 0.25);
    } else if (animState === 'jump') {
      targetPosY = 0.08;
      targetRotX = -0.05;

      spineRx = 0.1;
      lArmRx = -0.65;
      lArmRz = -0.85;
      rArmRx = -0.45;
      rArmRz = 0.85;
      lForeRx = -0.55;
      rForeRx = -0.55;
      lUpLegRx = -0.65;
      lLegRx = 0.85;
      rUpLegRx = 0.25;
      rLegRx = 0.35;
    } else if (animState === 'attack') {
      const swing = Math.sin(attackPhaseRef.current);
      targetPosZ = Math.max(0, swing) * 0.16;
      targetPosY = Math.abs(swing) * 0.03;

      spineRx = 0.2;
      spineRy = -0.3 + swing * 0.55;
      rArmRx = -1.45 + swing * 1.1;
      rArmRz = 0.92;
      rForeRx = -0.45 + swing * 0.25;
      lArmRx = 0.25 - swing * 0.45;
      lArmRz = -1.05;
      lForeRx = -0.65;

      lUpLegRx = -0.32;
      lLegRx = 0.35;
      rUpLegRx = 0.28;
      rLegRx = 0.22;
    } else if (animState === 'block') {
      targetPosY = -0.04;
      spineRx = 0.12;
      spineRy = 0.2;
      lArmRx = -1.05;
      lArmRz = -0.65;
      lForeRx = -1.1;
      rArmRx = -0.95;
      rArmRz = 0.65;
      rForeRx = -1.1;
      lUpLegRx = -0.25;
      lLegRx = 0.3;
      rUpLegRx = 0.22;
      rLegRx = 0.25;
    } else if (animState === 'hit') {
      targetRotX = -0.18;
      targetPosZ = -0.08;
      spineRx = -0.22;
      headRx = -0.2;
      lArmRx = -0.35;
      lArmRz = -0.75;
      rArmRx = -0.35;
      rArmRz = 0.75;
    } else {
      targetPosY = Math.sin(t * 2.4) * 0.02;
      spineRy = Math.sin(t * 1.2) * 0.04;
      lArmRx = -0.2 + Math.sin(t * 2.4) * 0.05;
      lArmRz = -1.16;
      rArmRx = -0.2 - Math.sin(t * 2.4) * 0.05;
      rArmRz = 1.16;
      lForeRx = -0.42;
      rForeRx = -0.42;
      lUpLegRx = -0.06;
      rUpLegRx = 0.04;
      lLegRx = 0.08;
      rLegRx = 0.06;
    }

    root.position.y = THREE.MathUtils.lerp(root.position.y, targetPosY, lerpAmt);
    root.position.z = THREE.MathUtils.lerp(root.position.z, targetPosZ, lerpAmt);
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, targetRotX, lerpAmt);
    root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRotY, lerpAmt);
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, targetRotZ, lerpAmt);

    if (hasSkin && !hasAnimations) {
      applyBonePose(mixamoRig.spine, spineRx, spineRy, 0, lerpAmt);
      applyBonePose(mixamoRig.spine1, spine1Rx, 0, 0, lerpAmt);
      applyBonePose(mixamoRig.head, headRx, 0, 0, lerpAmt);
      applyBonePose(mixamoRig.leftArm, lArmRx, 0, lArmRz, lerpAmt);
      applyBonePose(mixamoRig.leftForeArm, lForeRx, 0, 0, lerpAmt);
      applyBonePose(mixamoRig.rightArm, rArmRx, 0, rArmRz, lerpAmt);
      applyBonePose(mixamoRig.rightForeArm, rForeRx, 0, 0, lerpAmt);
      applyBonePose(mixamoRig.leftUpLeg, lUpLegRx, 0, lUpLegRz, lerpAmt);
      applyBonePose(mixamoRig.leftLeg, lLegRx, 0, 0, lerpAmt);
      applyBonePose(mixamoRig.rightUpLeg, rUpLegRx, 0, rUpLegRz, lerpAmt);
      applyBonePose(mixamoRig.rightLeg, rLegRx, 0, 0, lerpAmt);
    }
  });

  if (useFallbackRig) {
    return (
      <StylizedRig
        heroId={heroId}
        animState={animState}
        isAllyOrBoss={isAllyOrBoss}
      />
    );
  }

  return (
    <group>
      {isAllyOrBoss && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.56, 0.68, 28]} />
          <meshStandardMaterial
            color={def.emissiveColor}
            emissive={def.emissiveColor}
            emissiveIntensity={1.7}
            transparent
            opacity={0.75}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      <group ref={rootRef}>
        <primitive object={clonedScene} />
      </group>
    </group>
  );
}

interface StylizedRigProps {
  heroId: HeroId;
  animState: AnimState;
  isAllyOrBoss: boolean;
}

function StylizedRig({ heroId, animState, isAllyOrBoss }: StylizedRigProps) {
  const def = CHARACTERS[heroId];

  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftShoulderRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const capeTopRef = useRef<THREE.Group>(null);
  const capeBottomRef = useRef<THREE.Group>(null);
  const magOrb1Ref = useRef<THREE.Group>(null);
  const magOrb2Ref = useRef<THREE.Group>(null);
  const ringsLeftRef = useRef<THREE.Group>(null);
  const ringsRightRef = useRef<THREE.Group>(null);
  const doomOrbRef = useRef<THREE.Mesh>(null);

  const timeRef = useRef(0);
  const attackPhaseRef = useRef(0);
  const prevAnimRef = useRef<AnimState>(animState);

  const skinColor = heroId === 'doom' ? '#475569' : '#e2b89b';
  const bootColor =
    heroId === 'cap'
      ? '#7f1d1d'
      : heroId === 'thor'
        ? '#1f2937'
        : heroId === 'cyclops'
          ? '#eab308'
          : '#0f172a';
  const emissiveBoost = isAllyOrBoss ? 2.2 : 1.75;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;

    if (animState === 'attack') {
      if (prevAnimRef.current !== 'attack') {
        attackPhaseRef.current = 0;
      }
      attackPhaseRef.current += dt * 13;
    } else {
      attackPhaseRef.current = 0;
    }
    prevAnimRef.current = animState;

    const lerpAmt = 1 - Math.exp(-14 * dt);

    let rootPosY = 0;
    let rootRotX = 0;
    let torsoRotX = 0;
    let torsoRotY = 0;
    let headRotX = 0;
    let headRotY = 0;

    let lLegX = 0;
    let rLegX = 0;
    let lShoulderX = 0;
    let rShoulderX = 0;
    let lShoulderZ = 0.14;
    let rShoulderZ = -0.14;
    let lForearmX = -0.22;
    let rForearmX = -0.22;

    let capeTopX = 0.12 + Math.sin(t * 2.5) * 0.04;
    let capeBotX = 0.08 + Math.sin(t * 2.5 - 0.8) * 0.06;

    if (animState === 'idle') {
      rootPosY = Math.sin(t * 2.4) * 0.025;
      lShoulderX = Math.sin(t * 2.4) * 0.05;
      rShoulderX = -Math.sin(t * 2.4) * 0.05;
      torsoRotY = Math.sin(t * 1.2) * 0.04;
    } else if (animState === 'run') {
      const cycle = t * 11;
      const swing = Math.sin(cycle);
      rootPosY = Math.abs(Math.cos(cycle)) * 0.09;
      torsoRotX = 0.16;
      torsoRotY = -swing * 0.12;
      headRotX = -0.1;

      lLegX = swing * 0.82;
      rLegX = -swing * 0.82;
      lShoulderX = -swing * 0.72;
      rShoulderX = swing * 0.72;
      lForearmX = -0.65 - Math.max(0, -swing) * 0.35;
      rForearmX = -0.65 - Math.max(0, swing) * 0.35;

      capeTopX = 0.58 + Math.sin(t * 12) * 0.12;
      capeBotX = 0.32 + Math.sin(t * 12 - 1.1) * 0.18;
    } else if (animState === 'jump') {
      rootPosY = 0.06;
      torsoRotX = 0.08;
      lLegX = -0.55;
      rLegX = 0.32;
      lShoulderX = -0.7;
      rShoulderX = -0.45;
      lShoulderZ = 0.35;
      rShoulderZ = -0.35;
      lForearmX = -0.5;
      rForearmX = -0.5;
      capeTopX = 0.45 + Math.sin(t * 9) * 0.1;
      capeBotX = 0.25 + Math.sin(t * 9 - 0.7) * 0.14;
    } else if (animState === 'fly') {
      rootPosY = 0.16 + Math.sin(t * 3.8) * 0.09;
      rootRotX = 0.34;
      torsoRotX = 0.14;
      headRotX = -0.36;
      lLegX = 0.24 + Math.sin(t * 3.8) * 0.06;
      rLegX = 0.32 - Math.sin(t * 3.8) * 0.06;
      lShoulderX = 0.35;
      rShoulderX = 0.35;
      lShoulderZ = 0.28;
      rShoulderZ = -0.28;
      lForearmX = -0.18;
      rForearmX = -0.18;
      capeTopX = 0.72 + Math.sin(t * 15) * 0.14;
      capeBotX = 0.38 + Math.sin(t * 15 - 1.0) * 0.2;
    } else if (animState === 'attack') {
      const swing = Math.sin(attackPhaseRef.current);
      torsoRotX = 0.2;
      torsoRotY = -0.35 + swing * 0.55;
      lLegX = -0.25;
      rLegX = 0.28;

      if (heroId === 'cap') {
        lShoulderX = -1.25 + swing * 0.45;
        lShoulderZ = 0.15;
        lForearmX = -0.4;
        rShoulderX = -0.95 - swing * 0.55;
        rForearmX = -0.5;
      } else if (heroId === 'cyclops') {
        headRotX = 0.06;
        rShoulderX = -0.95;
        rShoulderZ = -0.12;
        rForearmX = -1.1;
        lShoulderX = -0.45;
        lForearmX = -0.6;
      } else {
        rShoulderX = -1.45 + swing * 1.15;
        rShoulderZ = -0.28;
        rForearmX = -0.35 + swing * 0.25;
        lShoulderX = 0.35 - swing * 0.35;
        lForearmX = -0.55;
      }

      capeTopX = 0.5 + Math.sin(t * 13) * 0.14;
      capeBotX = 0.26 + Math.sin(t * 13 - 0.9) * 0.18;
    } else if (animState === 'block') {
      rootPosY = -0.04;
      torsoRotX = 0.1;
      torsoRotY = heroId === 'cap' ? 0.35 : 0.15;
      lLegX = -0.22;
      rLegX = 0.24;

      lShoulderX = -1.15;
      lShoulderZ = -0.32;
      lForearmX = -0.85;
      rShoulderX = -0.95;
      rShoulderZ = 0.28;
      rForearmX = -0.95;

      capeTopX = 0.24 + Math.sin(t * 4) * 0.05;
    } else if (animState === 'hit') {
      rootRotX = -0.16;
      torsoRotX = -0.22;
      headRotX = -0.2;
      lShoulderX = -0.35;
      rShoulderX = -0.35;
      lShoulderZ = 0.55;
      rShoulderZ = -0.55;
      capeTopX = 0.35;
    }

    if (rootRef.current) {
      rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, rootPosY, lerpAmt);
      rootRef.current.rotation.x = THREE.MathUtils.lerp(rootRef.current.rotation.x, rootRotX, lerpAmt);
    }
    if (torsoRef.current) {
      torsoRef.current.rotation.x = THREE.MathUtils.lerp(torsoRef.current.rotation.x, torsoRotX, lerpAmt);
      torsoRef.current.rotation.y = THREE.MathUtils.lerp(torsoRef.current.rotation.y, torsoRotY, lerpAmt);
    }
    if (headRef.current) {
      headRef.current.rotation.x = THREE.MathUtils.lerp(headRef.current.rotation.x, headRotX, lerpAmt);
      headRef.current.rotation.y = THREE.MathUtils.lerp(headRef.current.rotation.y, headRotY, lerpAmt);
    }
    if (leftLegRef.current) {
      leftLegRef.current.rotation.x = THREE.MathUtils.lerp(leftLegRef.current.rotation.x, lLegX, lerpAmt);
    }
    if (rightLegRef.current) {
      rightLegRef.current.rotation.x = THREE.MathUtils.lerp(rightLegRef.current.rotation.x, rLegX, lerpAmt);
    }
    if (leftShoulderRef.current) {
      leftShoulderRef.current.rotation.x = THREE.MathUtils.lerp(leftShoulderRef.current.rotation.x, lShoulderX, lerpAmt);
      leftShoulderRef.current.rotation.z = THREE.MathUtils.lerp(leftShoulderRef.current.rotation.z, lShoulderZ, lerpAmt);
    }
    if (rightShoulderRef.current) {
      rightShoulderRef.current.rotation.x = THREE.MathUtils.lerp(rightShoulderRef.current.rotation.x, rShoulderX, lerpAmt);
      rightShoulderRef.current.rotation.z = THREE.MathUtils.lerp(rightShoulderRef.current.rotation.z, rShoulderZ, lerpAmt);
    }
    if (leftForearmRef.current) {
      leftForearmRef.current.rotation.x = THREE.MathUtils.lerp(leftForearmRef.current.rotation.x, lForearmX, lerpAmt);
    }
    if (rightForearmRef.current) {
      rightForearmRef.current.rotation.x = THREE.MathUtils.lerp(rightForearmRef.current.rotation.x, rForearmX, lerpAmt);
    }
    if (capeTopRef.current) {
      capeTopRef.current.rotation.x = THREE.MathUtils.lerp(capeTopRef.current.rotation.x, capeTopX, lerpAmt);
    }
    if (capeBottomRef.current) {
      capeBottomRef.current.rotation.x = THREE.MathUtils.lerp(capeBottomRef.current.rotation.x, capeBotX, lerpAmt);
    }

    if (magOrb1Ref.current && magOrb2Ref.current) {
      const orbitSpeed = animState === 'attack' ? 5.2 : 2.1;
      magOrb1Ref.current.rotation.y = t * orbitSpeed;
      magOrb1Ref.current.position.y = 1.35 + Math.sin(t * 2.8) * 0.14;
      magOrb2Ref.current.rotation.y = -t * orbitSpeed * 0.85 + Math.PI;
      magOrb2Ref.current.position.y = 1.2 + Math.cos(t * 2.4) * 0.14;
    }

    if (ringsLeftRef.current) {
      ringsLeftRef.current.rotation.y = t * (animState === 'attack' ? 14 : 4.5);
    }
    if (ringsRightRef.current) {
      ringsRightRef.current.rotation.y = -t * (animState === 'attack' ? 16 : 5.0);
    }

    if (doomOrbRef.current) {
      const pulse = 1 + Math.sin(t * 5.5) * 0.12;
      doomOrbRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <group ref={rootRef}>
      {isAllyOrBoss && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <ringGeometry args={[0.52, 0.62, 24]} />
          <meshStandardMaterial
            color={def.emissiveColor}
            emissive={def.emissiveColor}
            emissiveIntensity={1.5}
            transparent
            opacity={0.7}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Pelvis / Tactical Belt + Pouches */}
      <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.44, 0.16, 0.25]} />
        <meshStandardMaterial color={def.secondaryColor} roughness={0.35} metalness={0.55} />
      </mesh>
      <mesh position={[0, 0.92, 0.138]} castShadow>
        <boxGeometry args={[0.15, 0.085, 0.045]} />
        <meshStandardMaterial
          color={def.accentColor}
          emissive={def.emissiveColor}
          emissiveIntensity={0.85}
          metalness={0.75}
          roughness={0.22}
        />
      </mesh>
      {[-0.17, 0.17].map((xPos, idx) => (
        <mesh key={`pouch-${idx}`} position={[xPos, 0.89, 0.11]} castShadow>
          <boxGeometry args={[0.09, 0.09, 0.06]} />
          <meshStandardMaterial color={def.secondaryColor} metalness={0.6} roughness={0.32} />
        </mesh>
      ))}

      {/* Left Leg with Beveled Thigh Plate, Knee Guard & Boot Cuff */}
      <group ref={leftLegRef} position={[-0.14, 0.84, 0]}>
        <mesh position={[0, -0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.175, 0.42, 0.195]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.45} metalness={0.32} />
        </mesh>
        <mesh position={[-0.088, -0.2, 0]} castShadow>
          <boxGeometry args={[0.03, 0.26, 0.14]} />
          <meshStandardMaterial color={def.secondaryColor} metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.44, 0.038]} castShadow>
          <boxGeometry args={[0.17, 0.11, 0.19]} />
          <meshStandardMaterial
            color={def.secondaryColor}
            emissive={def.emissiveColor}
            emissiveIntensity={0.22}
            roughness={0.3}
            metalness={0.7}
          />
        </mesh>
        <mesh position={[0, -0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.36, 0.18]} />
          <meshStandardMaterial color={bootColor} roughness={0.4} metalness={0.42} />
        </mesh>
        <mesh position={[0, -0.52, 0.01]} castShadow>
          <boxGeometry args={[0.18, 0.06, 0.2]} />
          <meshStandardMaterial color={def.accentColor} metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[0, -0.78, 0.04]} castShadow receiveShadow>
          <boxGeometry args={[0.185, 0.12, 0.27]} />
          <meshStandardMaterial color={bootColor} roughness={0.35} metalness={0.48} />
        </mesh>
      </group>

      {/* Right Leg with Beveled Thigh Plate, Knee Guard & Boot Cuff */}
      <group ref={rightLegRef} position={[0.14, 0.84, 0]}>
        <mesh position={[0, -0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.175, 0.42, 0.195]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.45} metalness={0.32} />
        </mesh>
        <mesh position={[0.088, -0.2, 0]} castShadow>
          <boxGeometry args={[0.03, 0.26, 0.14]} />
          <meshStandardMaterial color={def.secondaryColor} metalness={0.7} roughness={0.25} />
        </mesh>
        <mesh position={[0, -0.44, 0.038]} castShadow>
          <boxGeometry args={[0.17, 0.11, 0.19]} />
          <meshStandardMaterial
            color={def.secondaryColor}
            emissive={def.emissiveColor}
            emissiveIntensity={0.22}
            roughness={0.3}
            metalness={0.7}
          />
        </mesh>
        <mesh position={[0, -0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.36, 0.18]} />
          <meshStandardMaterial color={bootColor} roughness={0.4} metalness={0.42} />
        </mesh>
        <mesh position={[0, -0.52, 0.01]} castShadow>
          <boxGeometry args={[0.18, 0.06, 0.2]} />
          <meshStandardMaterial color={def.accentColor} metalness={0.65} roughness={0.28} />
        </mesh>
        <mesh position={[0, -0.78, 0.04]} castShadow receiveShadow>
          <boxGeometry args={[0.185, 0.12, 0.27]} />
          <meshStandardMaterial color={bootColor} roughness={0.35} metalness={0.48} />
        </mesh>
      </group>

      {/* Upper Body Pivot */}
      <group ref={torsoRef} position={[0, 0.96, 0]}>
        {/* Chest Armor Core + Beveled Collar */}
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.53, 0.54, 0.28]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.4} metalness={0.42} />
        </mesh>
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[0.38, 0.06, 0.26]} />
          <meshStandardMaterial color={def.secondaryColor} metalness={0.72} roughness={0.25} />
        </mesh>

        {/* Hero-specific Beveled Armor Plates & Emissive Trim */}
        {heroId === 'thor' && (
          <group position={[0, 0.32, 0.15]}>
            {[-0.12, 0.12].map((xPos, idx) => (
              <mesh key={idx} position={[xPos, 0.07, 0]} castShadow>
                <cylinderGeometry args={[0.055, 0.055, 0.03, 12]} />
                <meshStandardMaterial
                  color="#cbd5e1"
                  emissive={def.emissiveColor}
                  emissiveIntensity={0.85}
                  metalness={0.88}
                  roughness={0.18}
                />
              </mesh>
            ))}
            {[-0.12, 0.12].map((xPos, idx) => (
              <mesh key={`low-${idx}`} position={[xPos, -0.09, 0]} castShadow>
                <cylinderGeometry args={[0.05, 0.05, 0.03, 12]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.22} />
              </mesh>
            ))}
          </group>
        )}

        {heroId === 'cap' && (
          <group position={[0, 0.31, 0]}>
            {/* Beveled Scale-Mail Pectoral Plates */}
            {[-0.13, 0.13].map((xPos, idx) => (
              <mesh
                key={`cap-pec-${idx}`}
                position={[xPos, 0.05, 0.145]}
                rotation={[0, xPos < 0 ? 0.14 : -0.14, 0]}
                castShadow
              >
                <boxGeometry args={[0.21, 0.22, 0.045]} />
                <meshStandardMaterial color="#1d4ed8" metalness={0.62} roughness={0.26} />
              </mesh>
            ))}
            {/* Metallic Shoulder Harness Straps */}
            {[-0.16, 0.16].map((xPos, idx) => (
              <mesh key={`cap-strap-${idx}`} position={[xPos, 0.12, 0]} castShadow>
                <boxGeometry args={[0.07, 0.26, 0.31]} />
                <meshStandardMaterial color="#cbd5e1" metalness={0.78} roughness={0.24} />
              </mesh>
            ))}
            {/* Silver Star Crest with Glowing Blue Trim Ring */}
            <mesh position={[0, 0.04, 0.172]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.115, 0.115, 0.025, 5]} />
              <meshStandardMaterial
                color="#f8fafc"
                emissive="#60a5fa"
                emissiveIntensity={0.85}
                metalness={0.78}
                roughness={0.2}
              />
            </mesh>
            {/* Layered Red & White Tactical Abdominal Stripes */}
            {[-0.12, 0, 0.12].map((xPos, idx) => (
              <mesh key={`cap-stripe-${idx}`} position={[xPos, -0.16, 0.148]} castShadow>
                <boxGeometry args={[0.095, 0.16, 0.035]} />
                <meshStandardMaterial
                  color={idx === 1 ? '#f8fafc' : '#dc2626'}
                  metalness={0.35}
                  roughness={0.35}
                />
              </mesh>
            ))}
            {/* Back Shield Mount Bracket */}
            <mesh position={[0, 0.03, -0.155]}>
              <boxGeometry args={[0.16, 0.22, 0.03]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.22} />
            </mesh>
          </group>
        )}

        {heroId === 'magneto' && (
          <group position={[0, 0.33, 0.15]}>
            <mesh>
              <octahedronGeometry args={[0.1, 0]} />
              <meshStandardMaterial
                color={def.secondaryColor}
                emissive={def.emissiveColor}
                emissiveIntensity={0.95}
                metalness={0.75}
                roughness={0.22}
              />
            </mesh>
          </group>
        )}

        {heroId === 'cyclops' && (
          <group position={[0, 0.28, 0]}>
            {/* Beveled Tactical X-Men Chest Cuirass */}
            <mesh position={[0, 0.08, 0.145]} castShadow>
              <boxGeometry args={[0.46, 0.28, 0.04]} />
              <meshStandardMaterial color="#0f172a" metalness={0.62} roughness={0.28} />
            </mesh>
            {/* Gold Diagonal Tactical Bandolier (Front & Back) */}
            <mesh rotation={[0, 0, -0.62]} position={[0, 0.02, 0.168]} castShadow>
              <boxGeometry args={[0.09, 0.64, 0.035]} />
              <meshStandardMaterial color="#eab308" metalness={0.78} roughness={0.22} />
            </mesh>
            <mesh rotation={[0, 0, 0.62]} position={[0, 0.02, -0.152]} castShadow>
              <boxGeometry args={[0.09, 0.62, 0.03]} />
              <meshStandardMaterial color="#eab308" metalness={0.78} roughness={0.22} />
            </mesh>
            {/* Emissive Ruby X-Crest Clasp */}
            <mesh position={[-0.1, 0.07, 0.185]}>
              <cylinderGeometry args={[0.062, 0.062, 0.032, 16]} />
              <meshStandardMaterial
                color="#1e293b"
                metalness={0.85}
                roughness={0.2}
              />
            </mesh>
            <mesh position={[-0.1, 0.07, 0.2]}>
              <octahedronGeometry args={[0.045, 0]} />
              <meshStandardMaterial
                color="#ff3b3b"
                emissive="#ef4444"
                emissiveIntensity={1.6}
                metalness={0.4}
                roughness={0.15}
              />
            </mesh>
            {/* Gold Rib Trim Bars */}
            {[-0.16, 0.16].map((xPos, idx) => (
              <mesh key={`cyc-rib-${idx}`} position={[xPos, -0.1, 0.148]} castShadow>
                <boxGeometry args={[0.1, 0.04, 0.03]} />
                <meshStandardMaterial color="#facc15" metalness={0.8} roughness={0.22} />
              </mesh>
            ))}
          </group>
        )}

        {heroId === 'shangchi' && (
          <group position={[0, 0.3, 0]}>
            {/* Beveled Dragon-Scale Crimson Breastplate */}
            <mesh position={[0, 0.04, 0.145]} castShadow>
              <boxGeometry args={[0.45, 0.36, 0.042]} />
              <meshStandardMaterial color="#7f1d1d" metalness={0.45} roughness={0.32} />
            </mesh>
            {/* Crossed Gold Martial Lapel Trim */}
            <mesh rotation={[0, 0, 0.52]} position={[-0.07, 0.06, 0.172]} castShadow>
              <boxGeometry args={[0.055, 0.42, 0.025]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#f59e0b"
                emissiveIntensity={0.45}
                metalness={0.88}
                roughness={0.2}
              />
            </mesh>
            <mesh rotation={[0, 0, -0.52]} position={[0.07, 0.06, 0.172]} castShadow>
              <boxGeometry args={[0.055, 0.42, 0.025]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#f59e0b"
                emissiveIntensity={0.45}
                metalness={0.88}
                roughness={0.2}
              />
            </mesh>
            {/* Glowing Ten-Ring Chest Medallion */}
            <mesh position={[0, 0.04, 0.18]}>
              <torusGeometry args={[0.105, 0.024, 10, 24]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#f59e0b"
                emissiveIntensity={1.55}
                metalness={0.92}
                roughness={0.16}
              />
            </mesh>
            {/* Gold Waist Sash Panels */}
            <mesh position={[0, -0.22, 0.148]} castShadow>
              <boxGeometry args={[0.42, 0.08, 0.04]} />
              <meshStandardMaterial color="#b45309" metalness={0.75} roughness={0.25} />
            </mesh>
          </group>
        )}

        {heroId === 'doom' && (
          <group position={[0, 0.34, 0]}>
            <mesh position={[0, -0.02, 0.145]} castShadow>
              <boxGeometry args={[0.38, 0.34, 0.05]} />
              <meshStandardMaterial color="#64748b" metalness={0.88} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0.02, 0.175]}>
              <octahedronGeometry args={[0.07, 0]} />
              <meshStandardMaterial
                color="#22c55e"
                emissive="#22c55e"
                emissiveIntensity={emissiveBoost}
              />
            </mesh>
            {[-0.22, 0.22].map((xPos, idx) => (
              <mesh key={idx} position={[xPos, 0.17, 0.13]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.065, 0.065, 0.05, 12]} />
                <meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} />
              </mesh>
            ))}
          </group>
        )}

        {/* Flowing Articulated Cape */}
        {def.hasCape && (
          <group ref={capeTopRef} position={[0, 0.52, -0.15]}>
            <mesh position={[0, -0.32, -0.03]} castShadow>
              <boxGeometry args={[0.56, 0.64, 0.035]} />
              <meshStandardMaterial
                color={heroId === 'doom' ? '#14532d' : def.accentColor}
                roughness={0.75}
                side={THREE.DoubleSide}
              />
            </mesh>
            <group ref={capeBottomRef} position={[0, -0.62, -0.03]}>
              <mesh position={[0, -0.28, 0]} castShadow>
                <boxGeometry args={[0.64, 0.56, 0.03]} />
                <meshStandardMaterial
                  color={heroId === 'doom' ? '#166534' : def.accentColor}
                  roughness={0.8}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          </group>
        )}

        {/* Head + Hero-Distinctive Helmet / Mask / Visor */}
        <group ref={headRef} position={[0, 0.68, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.28, 0.3, 0.28]} />
            <meshStandardMaterial
              color={skinColor}
              roughness={heroId === 'doom' ? 0.22 : 0.62}
              metalness={heroId === 'doom' ? 0.88 : 0.05}
            />
          </mesh>

          {heroId === 'thor' && (
            <group>
              <mesh position={[0, 0.08, 0]} castShadow>
                <boxGeometry args={[0.31, 0.16, 0.31]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.22} />
              </mesh>
              {[-0.18, 0.18].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.13, -0.02]}
                  rotation={[0, 0, xPos < 0 ? 0.35 : -0.35]}
                  castShadow
                >
                  <boxGeometry args={[0.04, 0.2, 0.14]} />
                  <meshStandardMaterial color="#e2e8f0" metalness={0.78} roughness={0.22} />
                </mesh>
              ))}
              {[-0.06, 0.06].map((xPos, idx) => (
                <mesh key={idx} position={[xPos, 0.02, 0.145]}>
                  <boxGeometry args={[0.05, 0.025, 0.02]} />
                  <meshStandardMaterial
                    color="#7dd3fc"
                    emissive="#38bdf8"
                    emissiveIntensity={emissiveBoost}
                  />
                </mesh>
              ))}
            </group>
          )}

          {heroId === 'cap' && (
            <group>
              <mesh position={[0, 0.05, -0.01]} castShadow>
                <boxGeometry args={[0.31, 0.22, 0.31]} />
                <meshStandardMaterial color="#1e3a8a" roughness={0.35} metalness={0.48} />
              </mesh>
              {/* Metallic Brow Plate & 'A' Crest */}
              <mesh position={[0, 0.08, 0.145]} castShadow>
                <boxGeometry args={[0.26, 0.11, 0.035]} />
                <meshStandardMaterial color="#1d4ed8" metalness={0.6} roughness={0.28} />
              </mesh>
              <mesh position={[0, 0.09, 0.168]}>
                <boxGeometry args={[0.085, 0.095, 0.02]} />
                <meshStandardMaterial
                  color="#f8fafc"
                  emissive="#60a5fa"
                  emissiveIntensity={0.45}
                  metalness={0.65}
                  roughness={0.2}
                />
              </mesh>
              {/* Swept Tactical Helmet Wings */}
              {[-0.17, 0.17].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.09, -0.02]}
                  rotation={[0.15, 0, xPos < 0 ? 0.22 : -0.22]}
                  castShadow
                >
                  <boxGeometry args={[0.028, 0.11, 0.13]} />
                  <meshStandardMaterial color="#e2e8f0" metalness={0.72} roughness={0.22} />
                </mesh>
              ))}
              {/* Chin Strap */}
              <mesh position={[0, -0.11, 0.09]} castShadow>
                <boxGeometry args={[0.29, 0.045, 0.14]} />
                <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.3} />
              </mesh>
            </group>
          )}

          {heroId === 'magneto' && (
            <group>
              <mesh position={[0, 0.04, -0.02]} castShadow>
                <boxGeometry args={[0.32, 0.28, 0.31]} />
                <meshStandardMaterial color="#7f1d1d" metalness={0.72} roughness={0.28} />
              </mesh>
              <mesh position={[0, 0.14, 0.04]} castShadow>
                <boxGeometry args={[0.34, 0.1, 0.26]} />
                <meshStandardMaterial color="#6b21a8" metalness={0.78} roughness={0.22} />
              </mesh>
              {[-0.15, 0.15].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.24, 0.04]}
                  rotation={[0.25, 0, xPos < 0 ? 0.35 : -0.35]}
                  castShadow
                >
                  <coneGeometry args={[0.05, 0.2, 6]} />
                  <meshStandardMaterial color="#a855f7" metalness={0.85} roughness={0.18} />
                </mesh>
              ))}
              {[-0.06, 0.06].map((xPos, idx) => (
                <mesh key={idx} position={[xPos, 0.02, 0.146]}>
                  <boxGeometry args={[0.05, 0.025, 0.02]} />
                  <meshStandardMaterial
                    color="#e879f9"
                    emissive="#c084fc"
                    emissiveIntensity={emissiveBoost}
                  />
                </mesh>
              ))}
            </group>
          )}

          {heroId === 'cyclops' && (
            <group>
              {/* Navy Cowl & Sculpted Hair Crest */}
              <mesh position={[0, 0.04, -0.01]} castShadow>
                <boxGeometry args={[0.3, 0.22, 0.3]} />
                <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.4} />
              </mesh>
              <mesh position={[0, 0.16, 0.01]} castShadow>
                <boxGeometry args={[0.26, 0.075, 0.28]} />
                <meshStandardMaterial color="#3b2314" roughness={0.72} />
              </mesh>
              {/* Beveled Gold Visor Housing */}
              <mesh position={[0, 0.025, 0.148]} castShadow>
                <boxGeometry args={[0.32, 0.105, 0.085]} />
                <meshStandardMaterial color="#eab308" metalness={0.88} roughness={0.18} />
              </mesh>
              {/* Side Visor Emitter Nodes */}
              {[-0.165, 0.165].map((xPos, idx) => (
                <mesh key={`cyc-node-${idx}`} position={[xPos, 0.025, 0.09]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.045, 0.045, 0.03, 12]} />
                  <meshStandardMaterial
                    color="#facc15"
                    emissive="#ef4444"
                    emissiveIntensity={0.7}
                    metalness={0.85}
                    roughness={0.2}
                  />
                </mesh>
              ))}
              {/* Bright Emissive Ruby Quartz Lens Bar */}
              <mesh position={[0, 0.025, 0.186]}>
                <boxGeometry args={[0.26, 0.048, 0.032]} />
                <meshStandardMaterial
                  color="#ff3333"
                  emissive="#ef4444"
                  emissiveIntensity={2.8}
                />
              </mesh>
            </group>
          )}

          {heroId === 'shangchi' && (
            <group>
              <mesh position={[0, 0.135, -0.01]} castShadow>
                <boxGeometry args={[0.3, 0.13, 0.31]} />
                <meshStandardMaterial color="#0f172a" roughness={0.72} />
              </mesh>
              <mesh position={[0, 0.08, 0]} castShadow>
                <boxGeometry args={[0.308, 0.048, 0.308]} />
                <meshStandardMaterial
                  color="#dc2626"
                  emissive="#991b1b"
                  emissiveIntensity={0.35}
                  roughness={0.4}
                />
              </mesh>
              {/* Gold Headband Medallion */}
              <mesh position={[0, 0.08, 0.158]}>
                <boxGeometry args={[0.07, 0.035, 0.015]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  emissive="#f59e0b"
                  emissiveIntensity={0.85}
                  metalness={0.9}
                  roughness={0.18}
                />
              </mesh>
            </group>
          )}

          {heroId === 'doom' && (
            <group>
              <mesh position={[0, 0.03, -0.03]} castShadow>
                <boxGeometry args={[0.36, 0.36, 0.34]} />
                <meshStandardMaterial color="#14532d" roughness={0.68} />
              </mesh>
              <mesh position={[0, 0, 0.135]} castShadow>
                <boxGeometry args={[0.25, 0.27, 0.05]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.92} roughness={0.18} />
              </mesh>
              {[-0.055, 0.055].map((xPos, idx) => (
                <mesh key={idx} position={[xPos, 0.035, 0.165]}>
                  <boxGeometry args={[0.048, 0.025, 0.02]} />
                  <meshStandardMaterial
                    color="#4ade80"
                    emissive="#22c55e"
                    emissiveIntensity={emissiveBoost}
                  />
                </mesh>
              ))}
            </group>
          )}
        </group>

        {/* Left Shoulder + Arm + Forearm */}
        <group ref={leftShoulderRef} position={[-0.35, 0.47, 0]}>
          {/* Beveled Pauldron + Metallic Trim */}
          <mesh position={[0, 0.03, 0]} castShadow>
            <boxGeometry args={[0.21, 0.16, 0.23]} />
            <meshStandardMaterial color={def.secondaryColor} metalness={0.68} roughness={0.28} />
          </mesh>
          <mesh position={[-0.06, 0.08, 0]} rotation={[0, 0, 0.25]} castShadow>
            <boxGeometry args={[0.14, 0.045, 0.24]} />
            <meshStandardMaterial
              color={def.accentColor}
              emissive={def.emissiveColor}
              emissiveIntensity={0.35}
              metalness={0.72}
              roughness={0.24}
            />
          </mesh>
          <mesh position={[0, -0.16, 0]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.15]} />
            <meshStandardMaterial color={def.primaryColor} roughness={0.46} metalness={0.25} />
          </mesh>
          <group ref={leftForearmRef} position={[0, -0.3, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <boxGeometry args={[0.14, 0.28, 0.15]} />
              <meshStandardMaterial color={def.secondaryColor} metalness={0.62} roughness={0.28} />
            </mesh>
            <mesh position={[-0.055, -0.14, 0]} castShadow>
              <boxGeometry args={[0.04, 0.22, 0.12]} />
              <meshStandardMaterial color={def.accentColor} metalness={0.72} roughness={0.24} />
            </mesh>
            <mesh position={[0, -0.3, 0]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.12]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>

            {/* Cap's Vibranium Shield on Left Forearm */}
            {heroId === 'cap' && (
              <group position={[-0.095, -0.16, 0.06]} rotation={[0, 0, Math.PI / 2]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.39, 0.39, 0.04, 28]} />
                  <meshStandardMaterial color="#dc2626" metalness={0.82} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.008, 0]}>
                  <cylinderGeometry args={[0.3, 0.3, 0.042, 28]} />
                  <meshStandardMaterial color="#f8fafc" metalness={0.82} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.014, 0]}>
                  <cylinderGeometry args={[0.21, 0.21, 0.044, 28]} />
                  <meshStandardMaterial color="#dc2626" metalness={0.82} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.02, 0]}>
                  <cylinderGeometry args={[0.125, 0.125, 0.046, 24]} />
                  <meshStandardMaterial color="#1d4ed8" metalness={0.82} roughness={0.18} />
                </mesh>
                <mesh position={[0, 0.029, 0]}>
                  <cylinderGeometry args={[0.068, 0.068, 0.048, 5]} />
                  <meshStandardMaterial
                    color="#ffffff"
                    emissive="#93c5fd"
                    emissiveIntensity={0.75}
                    metalness={0.88}
                    roughness={0.16}
                  />
                </mesh>
              </group>
            )}

            {/* Shang-Chi Left Forearm Rings (5 golden rings) */}
            {heroId === 'shangchi' && (
              <group ref={ringsLeftRef} position={[0, -0.14, 0]}>
                {[-0.1, -0.05, 0, 0.05, 0.1].map((yPos, idx) => (
                  <mesh key={idx} position={[0, yPos, 0]} rotation={[Math.PI / 2, (idx - 2) * 0.18, 0]}>
                    <torusGeometry args={[0.145, 0.017, 8, 22]} />
                    <meshStandardMaterial
                      color="#fbbf24"
                      emissive="#f59e0b"
                      emissiveIntensity={1.65}
                      metalness={0.92}
                      roughness={0.16}
                    />
                  </mesh>
                ))}
              </group>
            )}
          </group>
        </group>

        {/* Right Shoulder + Arm + Forearm */}
        <group ref={rightShoulderRef} position={[0.35, 0.47, 0]}>
          <mesh position={[0, 0.03, 0]} castShadow>
            <boxGeometry args={[0.21, 0.16, 0.23]} />
            <meshStandardMaterial color={def.secondaryColor} metalness={0.68} roughness={0.28} />
          </mesh>
          <mesh position={[0.06, 0.08, 0]} rotation={[0, 0, -0.25]} castShadow>
            <boxGeometry args={[0.14, 0.045, 0.24]} />
            <meshStandardMaterial
              color={def.accentColor}
              emissive={def.emissiveColor}
              emissiveIntensity={0.35}
              metalness={0.72}
              roughness={0.24}
            />
          </mesh>
          <mesh position={[0, -0.16, 0]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.15]} />
            <meshStandardMaterial color={def.primaryColor} roughness={0.46} metalness={0.25} />
          </mesh>
          <group ref={rightForearmRef} position={[0, -0.3, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <boxGeometry args={[0.14, 0.28, 0.15]} />
              <meshStandardMaterial color={def.secondaryColor} metalness={0.62} roughness={0.28} />
            </mesh>
            <mesh position={[0.055, -0.14, 0]} castShadow>
              <boxGeometry args={[0.04, 0.22, 0.12]} />
              <meshStandardMaterial color={def.accentColor} metalness={0.72} roughness={0.24} />
            </mesh>
            <mesh position={[0, -0.3, 0]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.12]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>

            {/* Thor's Stormbreaker Axe */}
            {heroId === 'thor' && (
              <group position={[0, -0.31, 0.18]} rotation={[Math.PI / 2 - 0.15, 0, 0]}>
                <mesh position={[0, 0.2, 0]} castShadow>
                  <cylinderGeometry args={[0.026, 0.034, 0.92, 10]} />
                  <meshStandardMaterial color="#5c4033" roughness={0.75} />
                </mesh>
                <mesh position={[0, 0.56, 0]} castShadow>
                  <boxGeometry args={[0.11, 0.18, 0.26]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0, 0.56, 0.16]} castShadow>
                  <boxGeometry args={[0.045, 0.26, 0.14]} />
                  <meshStandardMaterial
                    color="#7dd3fc"
                    emissive="#38bdf8"
                    emissiveIntensity={2.2}
                    metalness={0.6}
                    roughness={0.15}
                  />
                </mesh>
                <mesh position={[0, 0.56, -0.15]} castShadow>
                  <boxGeometry args={[0.13, 0.15, 0.1]} />
                  <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                </mesh>
              </group>
            )}

            {/* Shang-Chi Right Forearm Rings (5 golden rings) */}
            {heroId === 'shangchi' && (
              <group ref={ringsRightRef} position={[0, -0.14, 0]}>
                {[-0.1, -0.05, 0, 0.05, 0.1].map((yPos, idx) => (
                  <mesh key={idx} position={[0, yPos, 0]} rotation={[Math.PI / 2, (idx - 2) * -0.18, 0]}>
                    <torusGeometry args={[0.145, 0.017, 8, 22]} />
                    <meshStandardMaterial
                      color="#fbbf24"
                      emissive="#f59e0b"
                      emissiveIntensity={1.65}
                      metalness={0.92}
                      roughness={0.16}
                    />
                  </mesh>
                ))}
              </group>
            )}

            {/* Doctor Doom Arcane Staff + Glowing Green Orb */}
            {heroId === 'doom' && (
              <group position={[0.04, -0.3, 0.16]} rotation={[Math.PI / 2 - 0.25, 0, 0]}>
                <mesh position={[0, 0.22, 0]} castShadow>
                  <cylinderGeometry args={[0.022, 0.026, 1.15, 10]} />
                  <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.25} />
                </mesh>
                <mesh position={[0, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.075, 0.018, 8, 16]} />
                  <meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh ref={doomOrbRef} position={[0, 0.88, 0]}>
                  <sphereGeometry args={[0.095, 16, 16]} />
                  <meshStandardMaterial
                    color="#4ade80"
                    emissive="#22c55e"
                    emissiveIntensity={2.4}
                    roughness={0.15}
                  />
                </mesh>
              </group>
            )}
          </group>
        </group>
      </group>

      {/* Magneto Orbiting Metallic Spheres */}
      {heroId === 'magneto' && (
        <>
          <group ref={magOrb1Ref} position={[0, 1.35, 0]}>
            <mesh position={[0.72, 0, 0]} castShadow>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshStandardMaterial
                color="#cbd5e1"
                emissive="#c084fc"
                emissiveIntensity={0.85}
                metalness={0.92}
                roughness={0.15}
              />
            </mesh>
          </group>
          <group ref={magOrb2Ref} position={[0, 1.2, 0]}>
            <mesh position={[-0.72, 0, 0]} castShadow>
              <sphereGeometry args={[0.11, 14, 14]} />
              <meshStandardMaterial
                color="#cbd5e1"
                emissive="#a855f7"
                emissiveIntensity={0.85}
                metalness={0.92}
                roughness={0.15}
              />
            </mesh>
          </group>
        </>
      )}
    </group>
  );
}

export function CharacterModel({
  heroId,
  animState = 'idle',
  scale = 1,
  isAllyOrBoss = false,
}: CharacterModelProps) {
  useManifestVersion();
  const modelPath = getHeroModelPath(heroId);

  useEffect(() => {
    void preloadManifest();
  }, []);

  const fallbackRig = (
    <StylizedRig heroId={heroId} animState={animState} isAllyOrBoss={isAllyOrBoss} />
  );

  return (
    <group scale={scale}>
      {modelPath ? (
        <ModelErrorBoundary key={modelPath} fallback={fallbackRig}>
          <Suspense fallback={fallbackRig}>
            <GlbHeroModel
              url={modelPath}
              heroId={heroId}
              animState={animState}
              isAllyOrBoss={isAllyOrBoss}
            />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallbackRig
      )}
    </group>
  );
}
