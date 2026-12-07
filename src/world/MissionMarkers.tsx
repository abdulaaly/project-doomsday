import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { emitSound } from '../combat/combatEvents';
import { MISSION_LIST } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import type { MissionId } from '../types/game';

const INTERACT_RADIUS = 5.5;
const AUTO_ENTER_RADIUS = 2.8;
const COMPLETED_COLOR = '#a16207';

export function MissionMarkers() {
  const missionStatuses = useGameStore((s) => s.missionStatuses);
  const activeMission = useGameStore((s) => s.activeMission);
  const screen = useGameStore((s) => s.screen);
  const startMission = useGameStore((s) => s.startMission);
  const setNearbyMission = useGameStore((s) => s.setNearbyMission);

  const beamRefs = useRef<Array<THREE.Mesh | null>>([]);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const diamondRefs = useRef<Array<THREE.Mesh | null>>([]);
  const prevActiveRef = useRef<MissionId | null>(activeMission);
  const cooldownRef = useRef(0);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    if (prevActiveRef.current !== null && activeMission === null) {
      cooldownRef.current = 1.5;
    }
    prevActiveRef.current = activeMission;
    if (cooldownRef.current > 0) {
      cooldownRef.current = Math.max(0, cooldownRef.current - delta);
    }

    // Animate all 4 mission beacons
    for (let i = 0; i < MISSION_LIST.length; i += 1) {
      const mission = MISSION_LIST[i];
      const status = missionStatuses[mission.id];
      const beam = beamRefs.current[i];
      const ring = ringRefs.current[i];
      const diamond = diamondRefs.current[i];

      if (beam) {
        const mat = beam.material as THREE.MeshBasicMaterial;
        if (status === 'completed') {
          mat.opacity = 0.12;
          beam.scale.set(0.85, 0.45, 0.85);
        } else if (status === 'active') {
          const pulse = 0.48 + 0.16 * Math.sin(t * 5.0 + i);
          mat.opacity = pulse;
          const s = 1.15 + 0.12 * Math.sin(t * 4.0 + i);
          beam.scale.set(s, 1.25, s);
        } else {
          const pulse = 0.28 + 0.12 * Math.sin(t * 3.0 + i * 1.3);
          mat.opacity = pulse;
          const s = 1.0 + 0.08 * Math.sin(t * 2.5 + i);
          beam.scale.set(s, 1.0, s);
        }
      }

      if (ring) {
        const speed = status === 'active' ? 2.6 : status === 'completed' ? 0.4 : 1.35;
        ring.rotation.z = t * speed;
        const ringScale =
          status === 'active'
            ? 1.18 + 0.08 * Math.sin(t * 4.5)
            : 1.0 + 0.05 * Math.sin(t * 2.5 + i);
        ring.scale.set(ringScale, ringScale, 1);
      }

      if (diamond) {
        diamond.rotation.y = t * 1.8 + i;
        diamond.position.y = 2.8 + Math.sin(t * 2.8 + i) * 0.35;
        diamond.visible = status !== 'completed';
      }
    }

    // Proximity & interaction detection only while playing
    if (screen !== 'playing') {
      if (useGameStore.getState().nearbyMission !== null) {
        setNearbyMission(null);
      }
      return;
    }

    if (activeMission !== null) {
      if (useGameStore.getState().nearbyMission !== null) {
        setNearbyMission(null);
      }
      return;
    }

    const [px, py, pz] = inputState.playerWorldPos;
    let closestId: MissionId | null = null;
    let closestDist = Infinity;

    for (let i = 0; i < MISSION_LIST.length; i += 1) {
      const m = MISSION_LIST[i];
      if (missionStatuses[m.id] !== 'available') continue;
      const dx = px - m.markerPos[0];
      const dy = py - m.markerPos[1];
      const dz = pz - m.markerPos[2];
      const distXZ = Math.hypot(dx, dz);
      if (distXZ < INTERACT_RADIUS && Math.abs(dy) < 5.0 && distXZ < closestDist) {
        closestDist = distXZ;
        closestId = m.id;
      }
    }

    if (useGameStore.getState().nearbyMission !== closestId) {
      setNearbyMission(closestId);
    }

    if (closestId !== null) {
      const pressedInteract = inputState.interactQueued;
      const walkedIntoCore = closestDist < AUTO_ENTER_RADIUS && cooldownRef.current <= 0;
      if (pressedInteract || walkedIntoCore) {
        inputState.interactQueued = false;
        setNearbyMission(null);
        startMission(closestId);
        emitSound('mission-start');
      }
    }
  });

  return (
    <group name="mission-markers">
      {MISSION_LIST.map((mission, idx) => {
        const status = missionStatuses[mission.id];
        const color = status === 'completed' ? COMPLETED_COLOR : mission.markerColor;
        const beamRadius = status === 'active' ? 1.9 : 1.55;
        const basePadOpacity = status === 'completed' ? 0.18 : status === 'active' ? 0.55 : 0.35;

        return (
          <group key={mission.id} position={mission.markerPos}>
            {/* GTA-style glowing cylindrical light beam */}
            <mesh
              ref={(el) => {
                beamRefs.current[idx] = el;
              }}
              position={[0, 11, 0]}
            >
              <cylinderGeometry args={[beamRadius * 0.72, beamRadius, 22, 20, 1, true]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={0.3}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* Ground inner glowing pad */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
              <circleGeometry args={[2.6, 28]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={basePadOpacity}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* Rotating outer base ring */}
            <mesh
              ref={(el) => {
                ringRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.08, 0]}
            >
              <ringGeometry args={[3.1, 3.65, 24]} />
              <meshBasicMaterial
                color={color}
                transparent
                opacity={status === 'completed' ? 0.3 : 0.85}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>

            {/* Floating beacon diamond */}
            <mesh
              ref={(el) => {
                diamondRefs.current[idx] = el;
              }}
              position={[0, 2.8, 0]}
            >
              <octahedronGeometry args={[0.55, 0]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={status === 'active' ? 2.4 : 1.6}
                roughness={0.2}
                metalness={0.4}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
