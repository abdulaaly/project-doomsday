import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CHARACTERS } from '../data/characters';
import type { AnimState, HeroId } from '../types/game';
import { getHeroModelPath, preloadManifest } from './AssetLoader';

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
  animState: AnimState;
}

function GlbHeroModel({ url, animState }: GlbHeroProps) {
  const gltf = useGLTF(url);
  const rootRef = useRef<THREE.Group>(null);
  const animTimeRef = useRef(0);

  const clonedScene = useMemo(() => {
    const cloned = cloneSkeleton(gltf.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    return cloned;
  }, [gltf.scene]);

  useFrame((_, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = Math.min(delta, 0.05);
    animTimeRef.current += dt;
    const t = animTimeRef.current;
    const lerpAmt = 1 - Math.exp(-12 * dt);

    let targetRotX = 0;
    let targetPosY = 0;

    if (animState === 'fly') {
      targetRotX = 0.28;
      targetPosY = 0.14 + Math.sin(t * 3.5) * 0.08;
    } else if (animState === 'run') {
      targetRotX = 0.12;
      targetPosY = Math.abs(Math.sin(t * 11)) * 0.06;
    } else if (animState === 'attack') {
      targetRotX = 0.18;
    } else if (animState === 'hit') {
      targetRotX = -0.22;
    } else {
      targetPosY = Math.sin(t * 2.4) * 0.02;
    }

    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, targetRotX, lerpAmt);
    root.position.y = THREE.MathUtils.lerp(root.position.y, targetPosY, lerpAmt);
  });

  return (
    <group ref={rootRef}>
      <primitive object={clonedScene} />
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
  const bootColor = heroId === 'cap' ? '#7f1d1d' : heroId === 'thor' ? '#1f2937' : '#0f172a';
  const emissiveBoost = isAllyOrBoss ? 2.2 : 1.7;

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
        // Shield bash + punch combo
        lShoulderX = -1.25 + swing * 0.45;
        lShoulderZ = 0.15;
        lForearmX = -0.4;
        rShoulderX = -0.95 - swing * 0.55;
        rForearmX = -0.5;
      } else if (heroId === 'cyclops') {
        // Optic visor brace + forward lean
        headRotX = 0.06;
        rShoulderX = -0.95;
        rShoulderZ = -0.12;
        rForearmX = -1.1;
        lShoulderX = -0.45;
        lForearmX = -0.6;
      } else {
        // Dynamic right-arm weapon cleave / strike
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

      // Defensive guard pose in front of chest/face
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

    // Magneto orbiting spheres
    if (magOrb1Ref.current && magOrb2Ref.current) {
      const orbitSpeed = animState === 'attack' ? 5.2 : 2.1;
      magOrb1Ref.current.rotation.y = t * orbitSpeed;
      magOrb1Ref.current.position.y = 1.35 + Math.sin(t * 2.8) * 0.14;
      magOrb2Ref.current.rotation.y = -t * orbitSpeed * 0.85 + Math.PI;
      magOrb2Ref.current.position.y = 1.2 + Math.cos(t * 2.4) * 0.14;
    }

    // Shang-Chi Ten Rings spinning around forearms
    if (ringsLeftRef.current) {
      ringsLeftRef.current.rotation.y = t * (animState === 'attack' ? 14 : 4.5);
    }
    if (ringsRightRef.current) {
      ringsRightRef.current.rotation.y = -t * (animState === 'attack' ? 16 : 5.0);
    }

    // Doom arcane orb pulse
    if (doomOrbRef.current) {
      const pulse = 1 + Math.sin(t * 5.5) * 0.12;
      doomOrbRef.current.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <group ref={rootRef}>
      {/* Optional subtle sovereign/ally ground ring */}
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

      {/* Pelvis / Belt */}
      <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.16, 0.24]} />
        <meshStandardMaterial color={def.secondaryColor} roughness={0.45} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.92, 0.13]} castShadow>
        <boxGeometry args={[0.14, 0.08, 0.04]} />
        <meshStandardMaterial
          color={def.accentColor}
          emissive={def.emissiveColor}
          emissiveIntensity={0.65}
          metalness={0.6}
          roughness={0.3}
        />
      </mesh>

      {/* Left Leg */}
      <group ref={leftLegRef} position={[-0.14, 0.84, 0]}>
        <mesh position={[0, -0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.17, 0.42, 0.19]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[0, -0.45, 0.03]} castShadow>
          <boxGeometry args={[0.16, 0.1, 0.18]} />
          <meshStandardMaterial color={def.secondaryColor} roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh position={[0, -0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.36, 0.18]} />
          <meshStandardMaterial color={bootColor} roughness={0.45} metalness={0.3} />
        </mesh>
        <mesh position={[0, -0.78, 0.04]} castShadow receiveShadow>
          <boxGeometry args={[0.18, 0.12, 0.26]} />
          <meshStandardMaterial color={bootColor} roughness={0.4} metalness={0.35} />
        </mesh>
      </group>

      {/* Right Leg */}
      <group ref={rightLegRef} position={[0.14, 0.84, 0]}>
        <mesh position={[0, -0.21, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.17, 0.42, 0.19]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.5} metalness={0.25} />
        </mesh>
        <mesh position={[0, -0.45, 0.03]} castShadow>
          <boxGeometry args={[0.16, 0.1, 0.18]} />
          <meshStandardMaterial color={def.secondaryColor} roughness={0.4} metalness={0.5} />
        </mesh>
        <mesh position={[0, -0.62, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.16, 0.36, 0.18]} />
          <meshStandardMaterial color={bootColor} roughness={0.45} metalness={0.3} />
        </mesh>
        <mesh position={[0, -0.78, 0.04]} castShadow receiveShadow>
          <boxGeometry args={[0.18, 0.12, 0.26]} />
          <meshStandardMaterial color={bootColor} roughness={0.4} metalness={0.35} />
        </mesh>
      </group>

      {/* Upper Body Pivot */}
      <group ref={torsoRef} position={[0, 0.96, 0]}>
        {/* Chest Armor / Tunic */}
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.52, 0.54, 0.28]} />
          <meshStandardMaterial color={def.primaryColor} roughness={0.45} metalness={0.35} />
        </mesh>

        {/* Hero-specific Chest Emblem / Harness / Armor */}
        {heroId === 'thor' && (
          <group position={[0, 0.32, 0.15]}>
            {[-0.12, 0.12].map((xPos, idx) => (
              <mesh key={idx} position={[xPos, 0.07, 0]} castShadow>
                <cylinderGeometry args={[0.055, 0.055, 0.03, 12]} />
                <meshStandardMaterial
                  color="#94a3b8"
                  emissive={def.emissiveColor}
                  emissiveIntensity={0.6}
                  metalness={0.85}
                  roughness={0.2}
                />
              </mesh>
            ))}
            {[-0.12, 0.12].map((xPos, idx) => (
              <mesh key={`low-${idx}`} position={[xPos, -0.09, 0]} castShadow>
                <cylinderGeometry args={[0.05, 0.05, 0.03, 12]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
              </mesh>
            ))}
          </group>
        )}

        {heroId === 'cap' && (
          <group position={[0, 0.31, 0.15]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.11, 0.11, 0.025, 5]} />
              <meshStandardMaterial
                color="#f8fafc"
                emissive="#60a5fa"
                emissiveIntensity={0.5}
                metalness={0.5}
                roughness={0.3}
              />
            </mesh>
            <mesh position={[0, -0.18, 0]}>
              <boxGeometry args={[0.48, 0.12, 0.02]} />
              <meshStandardMaterial color="#dc2626" roughness={0.5} />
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
                emissiveIntensity={0.9}
                metalness={0.7}
                roughness={0.25}
              />
            </mesh>
          </group>
        )}

        {heroId === 'cyclops' && (
          <group position={[0, 0.28, 0]}>
            <mesh rotation={[0, 0, -0.65]} position={[0, 0, 0.15]}>
              <boxGeometry args={[0.08, 0.62, 0.03]} />
              <meshStandardMaterial color="#facc15" metalness={0.6} roughness={0.3} />
            </mesh>
            <mesh position={[-0.1, 0.06, 0.165]}>
              <cylinderGeometry args={[0.055, 0.055, 0.03, 14]} />
              <meshStandardMaterial
                color="#dc2626"
                emissive="#ef4444"
                emissiveIntensity={1.0}
              />
            </mesh>
          </group>
        )}

        {heroId === 'shangchi' && (
          <group position={[0, 0.3, 0.15]}>
            <mesh>
              <torusGeometry args={[0.1, 0.022, 8, 20]} />
              <meshStandardMaterial
                color="#fbbf24"
                emissive="#f59e0b"
                emissiveIntensity={1.2}
                metalness={0.9}
                roughness={0.2}
              />
            </mesh>
          </group>
        )}

        {heroId === 'doom' && (
          <group position={[0, 0.34, 0]}>
            {/* Armored breastplate + golden shoulder clasps */}
            <mesh position={[0, -0.02, 0.145]} castShadow>
              <boxGeometry args={[0.38, 0.34, 0.05]} />
              <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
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
          {/* Base Head */}
          <mesh castShadow>
            <boxGeometry args={[0.28, 0.3, 0.28]} />
            <meshStandardMaterial
              color={skinColor}
              roughness={heroId === 'doom' ? 0.25 : 0.65}
              metalness={heroId === 'doom' ? 0.85 : 0.05}
            />
          </mesh>

          {/* Thor Helmet & Wings */}
          {heroId === 'thor' && (
            <group>
              <mesh position={[0, 0.08, 0]} castShadow>
                <boxGeometry args={[0.31, 0.16, 0.31]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
              </mesh>
              {[-0.18, 0.18].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.13, -0.02]}
                  rotation={[0, 0, xPos < 0 ? 0.35 : -0.35]}
                  castShadow
                >
                  <boxGeometry args={[0.04, 0.2, 0.14]} />
                  <meshStandardMaterial color="#e2e8f0" metalness={0.7} roughness={0.25} />
                </mesh>
              ))}
              {/* Glowing thunder eyes */}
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

          {/* Cap Cowl & 'A' Crest */}
          {heroId === 'cap' && (
            <group>
              <mesh position={[0, 0.05, -0.01]} castShadow>
                <boxGeometry args={[0.3, 0.22, 0.3]} />
                <meshStandardMaterial color="#1e3a8a" roughness={0.45} metalness={0.25} />
              </mesh>
              <mesh position={[0, 0.09, 0.155]}>
                <boxGeometry args={[0.08, 0.09, 0.02]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.3} />
              </mesh>
              {[-0.165, 0.165].map((xPos, idx) => (
                <mesh key={idx} position={[xPos, 0.08, -0.03]}>
                  <boxGeometry args={[0.02, 0.09, 0.12]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
                </mesh>
              ))}
            </group>
          )}

          {/* Magneto Horned Purple/Crimson Helmet */}
          {heroId === 'magneto' && (
            <group>
              <mesh position={[0, 0.04, -0.02]} castShadow>
                <boxGeometry args={[0.32, 0.28, 0.31]} />
                <meshStandardMaterial color="#7f1d1d" metalness={0.7} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0.14, 0.04]} castShadow>
                <boxGeometry args={[0.34, 0.1, 0.26]} />
                <meshStandardMaterial color="#6b21a8" metalness={0.75} roughness={0.25} />
              </mesh>
              {/* Swept helmet horns */}
              {[-0.15, 0.15].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.24, 0.04]}
                  rotation={[0.25, 0, xPos < 0 ? 0.35 : -0.35]}
                  castShadow
                >
                  <coneGeometry args={[0.05, 0.2, 6]} />
                  <meshStandardMaterial color="#a855f7" metalness={0.8} roughness={0.2} />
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

          {/* Cyclops Navy/Gold Visor with Bright Emissive Ruby Lens */}
          {heroId === 'cyclops' && (
            <group>
              <mesh position={[0, 0.05, -0.01]} castShadow>
                <boxGeometry args={[0.3, 0.22, 0.3]} />
                <meshStandardMaterial color="#1e293b" roughness={0.45} />
              </mesh>
              {/* Gold Visor Housing */}
              <mesh position={[0, 0.02, 0.145]} castShadow>
                <boxGeometry args={[0.31, 0.095, 0.08]} />
                <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.2} />
              </mesh>
              {/* Ruby Quartz Lens Bar */}
              <mesh position={[0, 0.02, 0.18]}>
                <boxGeometry args={[0.26, 0.045, 0.03]} />
                <meshStandardMaterial
                  color="#ff2a2a"
                  emissive="#ef4444"
                  emissiveIntensity={2.6}
                />
              </mesh>
            </group>
          )}

          {/* Shang-Chi Sculpted Hair & Crimson Headband */}
          {heroId === 'shangchi' && (
            <group>
              <mesh position={[0, 0.13, -0.01]} castShadow>
                <boxGeometry args={[0.3, 0.12, 0.31]} />
                <meshStandardMaterial color="#0f172a" roughness={0.75} />
              </mesh>
              <mesh position={[0, 0.08, 0]} castShadow>
                <boxGeometry args={[0.305, 0.045, 0.305]} />
                <meshStandardMaterial color="#dc2626" roughness={0.5} />
              </mesh>
            </group>
          )}

          {/* Doctor Doom Iron Mask & Emerald Hood */}
          {heroId === 'doom' && (
            <group>
              {/* Emerald Hood */}
              <mesh position={[0, 0.03, -0.03]} castShadow>
                <boxGeometry args={[0.36, 0.36, 0.34]} />
                <meshStandardMaterial color="#14532d" roughness={0.7} />
              </mesh>
              {/* Iron Faceplate */}
              <mesh position={[0, 0, 0.135]} castShadow>
                <boxGeometry args={[0.25, 0.27, 0.05]} />
                <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.22} />
              </mesh>
              {/* Glowing Emerald Eyes */}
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
          {/* Pauldron */}
          <mesh position={[0, 0.03, 0]} castShadow>
            <boxGeometry args={[0.2, 0.16, 0.22]} />
            <meshStandardMaterial color={def.secondaryColor} metalness={0.55} roughness={0.35} />
          </mesh>
          {/* Upper Arm */}
          <mesh position={[0, -0.16, 0]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.15]} />
            <meshStandardMaterial color={def.primaryColor} roughness={0.5} />
          </mesh>
          {/* Left Forearm Pivot */}
          <group ref={leftForearmRef} position={[0, -0.3, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <boxGeometry args={[0.13, 0.28, 0.14]} />
              <meshStandardMaterial color={def.secondaryColor} metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[0, -0.3, 0]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.12]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>

            {/* Cap's Vibranium Shield on Left Forearm */}
            {heroId === 'cap' && (
              <group position={[-0.09, -0.16, 0.06]} rotation={[0, 0, Math.PI / 2]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.38, 0.38, 0.04, 24]} />
                  <meshStandardMaterial color="#dc2626" metalness={0.75} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0.008, 0]}>
                  <cylinderGeometry args={[0.29, 0.29, 0.042, 24]} />
                  <meshStandardMaterial color="#f8fafc" metalness={0.75} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0.014, 0]}>
                  <cylinderGeometry args={[0.2, 0.2, 0.044, 24]} />
                  <meshStandardMaterial color="#dc2626" metalness={0.75} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0.02, 0]}>
                  <cylinderGeometry args={[0.12, 0.12, 0.046, 20]} />
                  <meshStandardMaterial color="#1d4ed8" metalness={0.75} roughness={0.22} />
                </mesh>
                <mesh position={[0, 0.028, 0]}>
                  <cylinderGeometry args={[0.06, 0.06, 0.048, 5]} />
                  <meshStandardMaterial
                    color="#ffffff"
                    emissive="#93c5fd"
                    emissiveIntensity={0.45}
                    metalness={0.8}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            )}

            {/* Shang-Chi Left Forearm Rings (2 golden rings) */}
            {heroId === 'shangchi' && (
              <group ref={ringsLeftRef} position={[0, -0.14, 0]}>
                <mesh position={[0, 0.05, 0]} rotation={[Math.PI / 2, 0.2, 0]}>
                  <torusGeometry args={[0.14, 0.018, 8, 20]} />
                  <meshStandardMaterial
                    color="#fbbf24"
                    emissive="#f59e0b"
                    emissiveIntensity={1.6}
                    metalness={0.9}
                    roughness={0.18}
                  />
                </mesh>
                <mesh position={[0, -0.05, 0]} rotation={[Math.PI / 2, -0.25, 0]}>
                  <torusGeometry args={[0.15, 0.018, 8, 20]} />
                  <meshStandardMaterial
                    color="#fbbf24"
                    emissive="#f59e0b"
                    emissiveIntensity={1.6}
                    metalness={0.9}
                    roughness={0.18}
                  />
                </mesh>
              </group>
            )}
          </group>
        </group>

        {/* Right Shoulder + Arm + Forearm */}
        <group ref={rightShoulderRef} position={[0.35, 0.47, 0]}>
          {/* Pauldron */}
          <mesh position={[0, 0.03, 0]} castShadow>
            <boxGeometry args={[0.2, 0.16, 0.22]} />
            <meshStandardMaterial color={def.secondaryColor} metalness={0.55} roughness={0.35} />
          </mesh>
          {/* Upper Arm */}
          <mesh position={[0, -0.16, 0]} castShadow>
            <boxGeometry args={[0.14, 0.28, 0.15]} />
            <meshStandardMaterial color={def.primaryColor} roughness={0.5} />
          </mesh>
          {/* Right Forearm Pivot */}
          <group ref={rightForearmRef} position={[0, -0.3, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <boxGeometry args={[0.13, 0.28, 0.14]} />
              <meshStandardMaterial color={def.secondaryColor} metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[0, -0.3, 0]} castShadow>
              <boxGeometry args={[0.12, 0.1, 0.12]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>

            {/* Thor's Stormbreaker Axe */}
            {heroId === 'thor' && (
              <group position={[0, -0.31, 0.18]} rotation={[Math.PI / 2 - 0.15, 0, 0]}>
                {/* Groot-metal Handle */}
                <mesh position={[0, 0.2, 0]} castShadow>
                  <cylinderGeometry args={[0.026, 0.034, 0.92, 10]} />
                  <meshStandardMaterial color="#5c4033" roughness={0.75} />
                </mesh>
                {/* Steel Axe Head Core */}
                <mesh position={[0, 0.56, 0]} castShadow>
                  <boxGeometry args={[0.11, 0.18, 0.26]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
                </mesh>
                {/* Glowing Cyan Blade Edge */}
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
                {/* Hammer Poll */}
                <mesh position={[0, 0.56, -0.15]} castShadow>
                  <boxGeometry args={[0.13, 0.15, 0.1]} />
                  <meshStandardMaterial color="#64748b" metalness={0.85} roughness={0.25} />
                </mesh>
              </group>
            )}

            {/* Shang-Chi Right Forearm Rings (3 golden rings) */}
            {heroId === 'shangchi' && (
              <group ref={ringsRightRef} position={[0, -0.14, 0]}>
                {[-0.08, 0, 0.08].map((yPos, idx) => (
                  <mesh key={idx} position={[0, yPos, 0]} rotation={[Math.PI / 2, idx * 0.25 - 0.25, 0]}>
                    <torusGeometry args={[0.145, 0.018, 8, 20]} />
                    <meshStandardMaterial
                      color="#fbbf24"
                      emissive="#f59e0b"
                      emissiveIntensity={1.65}
                      metalness={0.9}
                      roughness={0.18}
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
                {/* Staff Claw */}
                <mesh position={[0, 0.82, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.075, 0.018, 8, 16]} />
                  <meshStandardMaterial color="#eab308" metalness={0.9} roughness={0.2} />
                </mesh>
                {/* Glowing Arcane Orb */}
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
  const [modelPath, setModelPath] = useState<string | null>(() => getHeroModelPath(heroId));

  useEffect(() => {
    let active = true;
    const immediatePath = getHeroModelPath(heroId);
    if (immediatePath) {
      setModelPath(immediatePath);
      return () => {
        active = false;
      };
    }

    setModelPath(null);
    void preloadManifest().then(() => {
      if (active) {
        setModelPath(getHeroModelPath(heroId));
      }
    });

    return () => {
      active = false;
    };
  }, [heroId]);

  const fallbackRig = <StylizedRig heroId={heroId} animState={animState} isAllyOrBoss={isAllyOrBoss} />;

  return (
    <group scale={scale}>
      {modelPath ? (
        <ModelErrorBoundary key={modelPath} fallback={fallbackRig}>
          <Suspense fallback={fallbackRig}>
            <GlbHeroModel url={modelPath} animState={animState} />
          </Suspense>
        </ModelErrorBoundary>
      ) : (
        fallbackRig
      )}
    </group>
  );
}
