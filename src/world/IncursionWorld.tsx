import { Stars } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { WORLD_HALF_EXTENT } from '../data/missions';
import { useGameStore } from '../store/useGameStore';
import { DoomCastle } from './DoomCastle';
import { MissionMarkers } from './MissionMarkers';

interface BoxPlatform {
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  emissive?: string;
}

const RIFT_PLATFORMS: BoxPlatform[] = [
  { pos: [82, 2.2, -2], size: [7.5, 0.75, 7.5], color: '#1e1b4b', emissive: '#a855f7' },
  { pos: [108, 4.0, 19], size: [8.0, 0.75, 8.0], color: '#1e1b4b', emissive: '#c084fc' },
  { pos: [98, 5.8, -9], size: [6.8, 0.75, 6.8], color: '#1e1b4b', emissive: '#9333ea' },
];

const CITY_RUIN_BLOCKS: BoxPlatform[] = [
  { pos: [-96, 1.4, 8], size: [8.0, 2.8, 3.2], color: '#1f2937' },
  { pos: [-72, 1.1, 30], size: [7.0, 2.2, 3.5], color: '#27272a' },
  { pos: [-98, 2.1, 31], size: [5.5, 4.2, 5.5], color: '#18181b' },
  { pos: [-70, 1.6, 5], size: [5.0, 3.2, 4.0], color: '#1e293b' },
  { pos: [-86, 0.65, 36], size: [12.0, 1.3, 4.5], color: '#334155' },
];

const ALTAR_PEDESTALS: [number, number, number][] = [
  [-14, 1.1, 82],
  [14, 1.1, 82],
  [-14, 1.1, 108],
  [14, 1.1, 108],
];

const PILLAR_INSTANCES: Array<{ pos: [number, number, number]; scale: [number, number, number] }> = [
  // North Doom Causeway pillars
  { pos: [-9, 3.2, -32], scale: [1, 6.4, 1] },
  { pos: [9, 3.2, -32], scale: [1, 6.4, 1] },
  { pos: [-9, 3.6, -54], scale: [1.05, 7.2, 1.05] },
  { pos: [9, 3.6, -54], scale: [1.05, 7.2, 1.05] },
  { pos: [-9, 4.0, -76], scale: [1.1, 8.0, 1.1] },
  { pos: [9, 4.0, -76], scale: [1.1, 8.0, 1.1] },
  // Western City Ruins broken columns
  { pos: [-78, 2.5, 2], scale: [0.9, 5.0, 0.9] },
  { pos: [-93, 3.4, 15], scale: [1.1, 6.8, 1.1] },
  { pos: [-102, 2.2, 24], scale: [0.95, 4.4, 0.95] },
  { pos: [-76, 3.0, 34], scale: [1.0, 6.0, 1.0] },
  { pos: [-66, 2.1, 18], scale: [0.85, 4.2, 0.85] },
  // Southern Convergence Altar obelisks
  { pos: [-14, 5.0, 82], scale: [1.0, 6.0, 1.0] },
  { pos: [14, 5.0, 82], scale: [1.0, 6.0, 1.0] },
  { pos: [-14, 5.0, 108], scale: [1.0, 6.0, 1.0] },
  { pos: [14, 5.0, 108], scale: [1.0, 6.0, 1.0] },
  { pos: [-21, 3.2, 95], scale: [0.9, 6.4, 0.9] },
  { pos: [21, 3.2, 95], scale: [0.9, 6.4, 0.9] },
  // Central Plaza perimeter markers
  { pos: [-22, 2.8, -18], scale: [0.95, 5.6, 0.95] },
  { pos: [22, 2.8, -18], scale: [0.95, 5.6, 0.95] },
  { pos: [-22, 2.8, 22], scale: [0.95, 5.6, 0.95] },
  { pos: [22, 2.8, 22], scale: [0.95, 5.6, 0.95] },
];

function createGroundTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle stone tiles
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Fine inner grid
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 32; i < 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 32);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlanetTexture(
  oceanColor: string,
  landColor: string,
  crackColor: string,
  seed: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = oceanColor;
    ctx.fillRect(0, 0, 256, 128);

    // Procedural continent blobs
    ctx.fillStyle = landColor;
    for (let i = 0; i < 24; i += 1) {
      const x = ((i * 73 + seed * 37) % 256);
      const y = 18 + ((i * 41 + seed * 19) % 92);
      const rx = 14 + ((i * 17 + seed) % 26);
      const ry = 8 + ((i * 13 + seed) % 16);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (i * 0.4) % Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing incursion fracture veins
    ctx.strokeStyle = crackColor;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i += 1) {
      let cx = (i * 29 + seed * 11) % 256;
      let cy = 20 + ((i * 23) % 88);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s += 1) {
        cx += 10 + ((s * 7 + i) % 14);
        cy += (((s + i) % 2 === 0 ? 1 : -1) * (6 + (s % 8)));
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function IncursionWorld() {
  const quality = useGameStore((s) => s.quality);
  const castShadow = quality === 'high';

  const earthARef = useRef<THREE.Mesh>(null);
  const earthBRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const pillarMeshRef = useRef<THREE.InstancedMesh>(null);
  const rockMeshRef = useRef<THREE.InstancedMesh>(null);
  const debrisMeshRef = useRef<THREE.InstancedMesh>(null);

  const groundTexture = useMemo(() => createGroundTexture(), []);
  const earth616Texture = useMemo(
    () => createPlanetTexture('#082f49', '#0f766e', '#38bdf8', 3),
    []
  );
  const incursionEarthTexture = useMemo(
    () => createPlanetTexture('#2e1065', '#7f1d1d', '#f97316', 11),
    []
  );

  // Deterministic rock & debris layouts
  const rockData = useMemo(() => {
    const list: Array<{ pos: [number, number, number]; scale: number; rotY: number }> = [];
    for (let i = 0; i < 44; i += 1) {
      const angle = (i / 44) * Math.PI * 2;
      const radius = 52 + ((i * 19) % 86);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Keep north castle stairs & center clear
      if (Math.abs(x) < 18 && z < -80 && z > -125) continue;
      list.push({
        pos: [x, 0.55, z],
        scale: 1.1 + ((i * 7) % 10) * 0.18,
        rotY: (i * 1.1) % (Math.PI * 2),
      });
    }
    return list;
  }, []);

  const debrisData = useMemo(() => {
    const list: Array<{
      basePos: [number, number, number];
      scale: number;
      phase: number;
      speed: number;
    }> = [];
    for (let i = 0; i < 38; i += 1) {
      const angle = (i / 38) * Math.PI * 2;
      const zonePick = i % 3;
      const cx = zonePick === 0 ? 95 : zonePick === 1 ? -85 : 0;
      const cz = zonePick === 0 ? 10 : zonePick === 1 ? 20 : 95;
      const rad = 10 + ((i * 11) % 24);
      list.push({
        basePos: [cx + Math.cos(angle) * rad, 7 + ((i * 5) % 14), cz + Math.sin(angle) * rad],
        scale: 0.55 + ((i * 3) % 7) * 0.22,
        phase: i * 0.7,
        speed: 0.5 + (i % 4) * 0.2,
      });
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      groundTexture.dispose();
      earth616Texture.dispose();
      incursionEarthTexture.dispose();
    };
  }, [groundTexture, earth616Texture, incursionEarthTexture]);

  // Populate static instanced pillars & rocks
  useEffect(() => {
    if (pillarMeshRef.current) {
      PILLAR_INSTANCES.forEach((item, idx) => {
        dummy.position.set(item.pos[0], item.pos[1], item.pos[2]);
        dummy.rotation.set(0, idx * 0.35, 0);
        dummy.scale.set(item.scale[0], item.scale[1], item.scale[2]);
        dummy.updateMatrix();
        pillarMeshRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      pillarMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    if (rockMeshRef.current) {
      rockData.forEach((item, idx) => {
        dummy.position.set(item.pos[0], item.pos[1], item.pos[2]);
        dummy.rotation.set(idx * 0.2, item.rotY, idx * 0.15);
        dummy.scale.set(item.scale * 1.2, item.scale * 0.85, item.scale);
        dummy.updateMatrix();
        rockMeshRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      rockMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dummy, rockData]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (earthARef.current) {
      earthARef.current.rotation.y = t * 0.018;
    }
    if (earthBRef.current) {
      earthBRef.current.rotation.y = -t * 0.022;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.12;
      const pulse = 1 + 0.03 * Math.sin(t * 1.8);
      ringRef.current.scale.set(pulse, pulse, 1);
    }

    if (debrisMeshRef.current) {
      for (let i = 0; i < debrisData.length; i += 1) {
        const d = debrisData[i];
        dummy.position.set(
          d.basePos[0],
          d.basePos[1] + Math.sin(t * d.speed + d.phase) * 0.8,
          d.basePos[2]
        );
        dummy.rotation.set(t * 0.3 + d.phase, t * 0.45 + d.phase, d.phase);
        dummy.scale.setScalar(d.scale);
        dummy.updateMatrix();
        debrisMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      debrisMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const wallHeight = 40;
  const wallCenterY = wallHeight / 2 - 2;
  const wallOffset = WORLD_HALF_EXTENT + 2;

  return (
    <group name="incursion-world">
      <color attach="background" args={['#050711']} />
      <fog attach="fog" args={['#070b18', 75, 245]} />

      {/* Lighting: ambient + hemisphere + ONE directional light */}
      <ambientLight intensity={0.35} color="#94a3b8" />
      <hemisphereLight args={['#60a5fa', '#1e1b2e', 0.65]} />
      <directionalLight
        position={[65, 95, 45]}
        intensity={1.35}
        color="#e0f2fe"
        castShadow={castShadow}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={10}
        shadow-camera-far={260}
        shadow-camera-left={-110}
        shadow-camera-right={110}
        shadow-camera-top={110}
        shadow-camera-bottom={-110}
        shadow-bias={-0.0005}
      />

      {/* Lightweight starfield */}
      <Stars
        radius={175}
        depth={45}
        count={quality === 'high' ? 1100 : 450}
        factor={4}
        saturation={0.35}
        fade
        speed={0.35}
      />

      {/* Colliding Earths Skybox */}
      <group name="colliding-earths">
        {/* Earth-616 (Blue/Emerald) */}
        <mesh ref={earthARef} position={[-26, 122, -155]}>
          <sphereGeometry args={[36, 24, 16]} />
          <meshStandardMaterial
            map={earth616Texture}
            emissive="#0ea5e9"
            emissiveMap={earth616Texture}
            emissiveIntensity={0.65}
            roughness={0.85}
          />
        </mesh>

        {/* Colliding Incursion Earth (Crimson/Violet/Amber) */}
        <mesh ref={earthBRef} position={[25, 130, -162]}>
          <sphereGeometry args={[34, 24, 16]} />
          <meshStandardMaterial
            map={incursionEarthTexture}
            emissive="#f43f5e"
            emissiveMap={incursionEarthTexture}
            emissiveIntensity={0.75}
            roughness={0.85}
          />
        </mesh>

        {/* Emerald/Blue Incursion Energy Ring at collision plane */}
        <group position={[0, 126, -158]} rotation={[0.45, 0.22, -0.35]}>
          <mesh ref={ringRef}>
            <torusGeometry args={[29, 1.35, 10, 48]} />
            <meshBasicMaterial
              color="#10b981"
              transparent
              opacity={0.9}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh>
            <ringGeometry args={[23, 39, 40]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.32}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>
      </group>

      {/* Continuous 320m x 320m Ground Plane (top surface at y = 0) */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, -1, 0]} receiveShadow={castShadow}>
          <boxGeometry args={[320, 2, 320]} />
          <meshStandardMaterial map={groundTexture} roughness={0.88} metalness={0.18} />
        </mesh>
      </RigidBody>

      {/* Perimeter Boundary Colliders at ±150m */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[156, wallHeight / 2, 2]} position={[0, wallCenterY, -wallOffset]} />
        <CuboidCollider args={[156, wallHeight / 2, 2]} position={[0, wallCenterY, wallOffset]} />
        <CuboidCollider args={[2, wallHeight / 2, 156]} position={[-wallOffset, wallCenterY, 0]} />
        <CuboidCollider args={[2, wallHeight / 2, 156]} position={[wallOffset, wallCenterY, 0]} />
      </RigidBody>

      {/* Subtle glowing perimeter incursion boundary strips */}
      <group position={[0, 0.25, 0]}>
        <mesh position={[0, 0, -WORLD_HALF_EXTENT]}>
          <boxGeometry args={[300, 0.5, 0.3]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.35} />
        </mesh>
        <mesh position={[0, 0, WORLD_HALF_EXTENT]}>
          <boxGeometry args={[300, 0.5, 0.3]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
        </mesh>
        <mesh position={[-WORLD_HALF_EXTENT, 0, 0]}>
          <boxGeometry args={[0.3, 0.5, 300]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.35} />
        </mesh>
        <mesh position={[WORLD_HALF_EXTENT, 0, 0]}>
          <boxGeometry args={[0.3, 0.5, 300]} />
          <meshBasicMaterial color="#c084fc" transparent opacity={0.35} />
        </mesh>
      </group>

      {/* Zone 1 (Center): Central Plaza [0, 0, 0] */}
      <group position={[0, 0.02, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[22, 36]} />
          <meshStandardMaterial color="#111827" roughness={0.75} metalness={0.3} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[12.5, 13.4, 36]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[20.5, 21.4, 36]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.45} />
        </mesh>

        {/* Cardinal Zone Causeways */}
        <mesh position={[0, 0.01, -55]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 68]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.01, 52]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 60]} />
          <meshStandardMaterial color="#0f172a" roughness={0.8} />
        </mesh>
        <mesh position={[48, 0.01, 6]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[56, 8]} />
          <meshStandardMaterial color="#131126" roughness={0.8} />
        </mesh>
        <mesh position={[-44, 0.01, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[48, 8]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
      </group>

      {/* Zone 2 (East): Multiverse Rift [95, 0, 10] + 3 floating crystal platforms */}
      <group name="multiverse-rift">
        <mesh position={[95, 0.03, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[20, 28]} />
          <meshBasicMaterial color="#581c87" transparent opacity={0.45} />
        </mesh>
        <mesh position={[95, 0.04, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[16, 17.5, 28]} />
          <meshBasicMaterial color="#c084fc" transparent opacity={0.75} />
        </mesh>

        {RIFT_PLATFORMS.map((plat, idx) => (
          <RigidBody key={idx} type="fixed" colliders="cuboid">
            <mesh position={plat.pos} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={plat.size} />
              <meshStandardMaterial
                color={plat.color}
                emissive={plat.emissive}
                emissiveIntensity={0.45}
                roughness={0.35}
                metalness={0.6}
              />
            </mesh>
          </RigidBody>
        ))}
      </group>

      {/* Zone 3 (West): Incursion City Ruins [-85, 0, 20] */}
      <group name="city-ruins">
        <mesh position={[-85, 0.02, 20]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[46, 46]} />
          <meshStandardMaterial color="#18181b" roughness={0.92} />
        </mesh>
        <mesh position={[-85, 0.03, 20]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[17, 18.2, 24]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.55} />
        </mesh>

        {CITY_RUIN_BLOCKS.map((blk, idx) => (
          <RigidBody key={idx} type="fixed" colliders="cuboid">
            <mesh position={blk.pos} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={blk.size} />
              <meshStandardMaterial color={blk.color} roughness={0.85} metalness={0.25} />
            </mesh>
          </RigidBody>
        ))}
      </group>

      {/* Zone 4 (South): Convergence Altar [0, 0, 95] */}
      <group name="convergence-altar">
        <mesh position={[0, 0.02, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[21, 32]} />
          <meshStandardMaterial color="#0f172a" roughness={0.65} metalness={0.4} />
        </mesh>
        <mesh position={[0, 0.04, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[12, 13.2, 32]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.8} />
        </mesh>
        <mesh position={[0, 0.04, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[19, 20.2, 32]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.55} />
        </mesh>

        {ALTAR_PEDESTALS.map((pos, idx) => (
          <RigidBody key={idx} type="fixed" colliders="cuboid">
            <mesh position={pos} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[3.2, 2.2, 3.2]} />
              <meshStandardMaterial color="#1e293b" roughness={0.55} metalness={0.5} />
            </mesh>
          </RigidBody>
        ))}
      </group>

      {/* Instanced Ruined Pillars */}
      <instancedMesh
        ref={pillarMeshRef}
        args={[undefined, undefined, PILLAR_INSTANCES.length]}
        castShadow={castShadow}
        receiveShadow={castShadow}
      >
        <cylinderGeometry args={[0.65, 0.85, 1, 7]} />
        <meshStandardMaterial color="#1f2937" roughness={0.75} metalness={0.35} />
      </instancedMesh>

      {/* Instanced Jagged Rocks */}
      <instancedMesh
        ref={rockMeshRef}
        args={[undefined, undefined, rockData.length]}
        receiveShadow={castShadow}
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#181c26" roughness={0.9} metalness={0.15} />
      </instancedMesh>

      {/* Instanced Floating Debris Shards */}
      <instancedMesh ref={debrisMeshRef} args={[undefined, undefined, debrisData.length]}>
        <octahedronGeometry args={[0.8, 0]} />
        <meshStandardMaterial
          color="#312e81"
          emissive="#6366f1"
          emissiveIntensity={0.75}
          roughness={0.35}
          metalness={0.6}
        />
      </instancedMesh>

      {/* Northern Doom Castle & Mission Beacons */}
      <DoomCastle />
      <MissionMarkers />
    </group>
  );
}
