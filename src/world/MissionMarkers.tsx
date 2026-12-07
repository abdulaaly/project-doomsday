import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { emitSound } from '../combat/combatEvents';
import { MISSION_LIST } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import type { MissionId } from '../types/game';

const INTERACT_RADIUS = 5.5;
const AUTO_ENTER_RADIUS = 2.8;
const COMPLETED_COLOR = '#a16207';

const PYLON_ANGLES = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3] as const;

function createPylonBeamMaterial(hexColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal + vec3(1e-5));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime, uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        float ndotv = abs(dot(normalize(vNormalV + vec3(1e-5)), normalize(vViewPos + vec3(1e-5))));
        float fresnel = pow(max(0.0001, ndotv), 1.35);

        float vFade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
        float streaks = 0.65 + 0.35 * sin(vUv.x * 18.8495 + uTime * 2.4) * sin(vUv.y * 14.0 - uTime * 4.5);
        float alpha = fresnel * vFade * streaks * 0.42 * uIntensity;

        gl_FragColor = vec4(uColor * (1.35 * uIntensity), clamp(alpha, 0.0, 0.95));
      }
    `,
  });
}

function createNexusGroundMaterial(hexColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(hexColor) },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime, uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;

      float ring(float r, float c, float w) {
        return smoothstep(w, 0.0, abs(r - c));
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float a = atan(p.y, p.x + 1e-6);
        float outerRing = ring(r, 0.90, 0.032);
        float innerRing = ring(r, 0.62, 0.024);

        // Counter-rotating segmented nexus runic ticks
        float segA = step(0.32, fract((a + uTime * 0.85) / 6.2831853 * 12.0));
        float segB = step(0.42, fract((a - uTime * 1.15) / 6.2831853 * 18.0));
        float runeBand = ring(r, 0.77, 0.055) * segA + ring(r, 0.50, 0.035) * segB;

        float coreGlow = exp(-r * r * 5.2) * 0.45;
        float mask = (outerRing + innerRing + runeBand * 0.9 + coreGlow) * (1.0 - smoothstep(0.92, 1.0, r));
        float pulse = 0.82 + 0.18 * sin(uTime * 3.2);

        gl_FragColor = vec4(uColor * (1.45 * uIntensity * pulse), clamp(mask * 0.88 * uIntensity, 0.0, 1.0));
      }
    `,
  });
}

export function MissionMarkers() {
  const missionStatuses = useGameStore((s) => s.missionStatuses);
  const activeMission = useGameStore((s) => s.activeMission);
  const screen = useGameStore((s) => s.screen);
  const startMission = useGameStore((s) => s.startMission);
  const setNearbyMission = useGameStore((s) => s.setNearbyMission);

  const beamRefs = useRef<Array<THREE.Mesh | null>>([]);
  const diamondRefs = useRef<Array<THREE.Group | null>>([]);
  const gyroOuterRefs = useRef<Array<THREE.Mesh | null>>([]);
  const gyroInnerRefs = useRef<Array<THREE.Mesh | null>>([]);
  const prevActiveRef = useRef<MissionId | null>(activeMission);
  const cooldownRef = useRef(0);

  const markerShaders = useMemo(
    () =>
      MISSION_LIST.map((m) => ({
        beam: createPylonBeamMaterial(m.markerColor),
        ground: createNexusGroundMaterial(m.markerColor),
      })),
    []
  );

  useEffect(() => {
    return () => {
      markerShaders.forEach((s) => {
        s.beam.dispose();
        s.ground.dispose();
      });
    };
  }, [markerShaders]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;

    if (prevActiveRef.current !== null && activeMission === null) {
      cooldownRef.current = 1.5;
    }
    prevActiveRef.current = activeMission;
    if (cooldownRef.current > 0) {
      cooldownRef.current = Math.max(0, cooldownRef.current - delta);
    }

    // Animate all 4 Arcane Nexus Pylons
    for (let i = 0; i < MISSION_LIST.length; i += 1) {
      const mission = MISSION_LIST[i];
      const status = missionStatuses[mission.id];
      const shaders = markerShaders[i];
      const colorHex = status === 'completed' ? COMPLETED_COLOR : mission.markerColor;

      const beam = beamRefs.current[i];
      const diamond = diamondRefs.current[i];
      const gyroOuter = gyroOuterRefs.current[i];
      const gyroInner = gyroInnerRefs.current[i];

      const intensity = status === 'completed' ? 0.25 : status === 'active' ? 1.45 : 1.0;

      if (shaders) {
        shaders.beam.uniforms.uTime.value = t + i * 0.7;
        shaders.beam.uniforms.uIntensity.value = intensity;
        shaders.beam.uniforms.uColor.value.set(colorHex);

        shaders.ground.uniforms.uTime.value = t * (status === 'active' ? 1.6 : 1.0) + i * 1.1;
        shaders.ground.uniforms.uIntensity.value = intensity;
        shaders.ground.uniforms.uColor.value.set(colorHex);
      }

      if (beam) {
        if (status === 'completed') {
          beam.scale.set(0.75, 0.45, 0.75);
        } else if (status === 'active') {
          const s = 1.12 + 0.1 * Math.sin(t * 4.0 + i);
          beam.scale.set(s, 1.2, s);
        } else {
          const s = 1.0 + 0.06 * Math.sin(t * 2.5 + i);
          beam.scale.set(s, 1.0, s);
        }
      }

      const crystalY = 2.95 + Math.sin(t * 2.6 + i) * 0.28;

      if (diamond) {
        diamond.rotation.y = t * (status === 'active' ? 2.4 : 1.5) + i;
        diamond.position.y = crystalY;
        diamond.visible = status !== 'completed';
      }

      if (gyroOuter) {
        gyroOuter.position.y = crystalY;
        gyroOuter.rotation.x = t * 1.1 + i;
        gyroOuter.rotation.y = t * 1.6;
        gyroOuter.visible = status !== 'completed';
      }

      if (gyroInner) {
        gyroInner.position.y = crystalY;
        gyroInner.rotation.y = -t * 2.1 + i;
        gyroInner.rotation.z = t * 1.4;
        gyroInner.visible = status !== 'completed';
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
        const beamRadius = status === 'active' ? 1.75 : 1.45;
        const shaders = markerShaders[idx];

        return (
          <group key={mission.id} position={mission.markerPos} name={`nexus-pylon-${mission.id}`}>
            {/* Stepped Octagonal Obsidian Nexus Plinth */}
            <mesh position={[0, -0.1, 0]}>
              <cylinderGeometry args={[2.15, 2.38, 0.22, 8]} />
              <meshStandardMaterial color="#0b101b" roughness={0.55} metalness={0.55} />
            </mesh>
            <mesh position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, Math.PI / 8]}>
              <torusGeometry args={[2.08, 0.045, 6, 8]} />
              <meshStandardMaterial
                color="#ca8a04"
                emissive={color}
                emissiveIntensity={status === 'completed' ? 0.3 : 1.1}
                metalness={0.85}
                roughness={0.25}
              />
            </mesh>

            {/* 3 Flanking Arcane Stanchion Fins around the plinth */}
            {PYLON_ANGLES.map((ang, finIdx) => {
              const r = 2.48;
              return (
                <group
                  key={finIdx}
                  position={[Math.sin(ang) * r, 0, Math.cos(ang) * r]}
                  rotation={[0, ang, 0]}
                >
                  {/* Angled obsidian blade stanchion */}
                  <mesh position={[0, 1.1, 0]} rotation={[0.14, 0, 0]}>
                    <boxGeometry args={[0.32, 2.35, 0.44]} />
                    <meshStandardMaterial color="#111827" roughness={0.42} metalness={0.75} />
                  </mesh>
                  {/* Gold cap finial */}
                  <mesh position={[0, 2.38, -0.17]} rotation={[0.14, 0, 0]}>
                    <coneGeometry args={[0.24, 0.46, 4]} />
                    <meshStandardMaterial color="#d97706" metalness={0.9} roughness={0.22} />
                  </mesh>
                  {/* Inward-facing glowing rune energy conduit */}
                  <mesh position={[0, 1.15, -0.22]} rotation={[0.14, 0, 0]}>
                    <boxGeometry args={[0.1, 1.75, 0.06]} />
                    <meshStandardMaterial
                      color={color}
                      emissive={color}
                      emissiveIntensity={status === 'completed' ? 0.35 : 1.85}
                      roughness={0.2}
                    />
                  </mesh>
                </group>
              );
            })}

            {/* Rotating Runic Ground Sigil Shader */}
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              position={[0, 0.05, 0]}
              material={shaders.ground}
            >
              <planeGeometry args={[7.4, 7.4]} />
            </mesh>

            {/* Soft-Fade Pulsing Skyward Beam Column */}
            <mesh
              ref={(el) => {
                beamRefs.current[idx] = el;
              }}
              position={[0, 11, 0]}
              material={shaders.beam}
            >
              <cylinderGeometry args={[beamRadius * 0.62, beamRadius, 22, 24, 1, true]} />
            </mesh>

            {/* Dual Rotating Gyro Rings around Floating Crystal */}
            <mesh
              ref={(el) => {
                gyroOuterRefs.current[idx] = el;
              }}
              position={[0, 2.95, 0]}
            >
              <torusGeometry args={[1.05, 0.04, 8, 24]} />
              <meshStandardMaterial
                color="#ca8a04"
                emissive={color}
                emissiveIntensity={status === 'active' ? 1.8 : 1.1}
                metalness={0.85}
                roughness={0.22}
              />
            </mesh>
            <mesh
              ref={(el) => {
                gyroInnerRefs.current[idx] = el;
              }}
              position={[0, 2.95, 0]}
            >
              <torusGeometry args={[0.78, 0.032, 6, 20]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={status === 'active' ? 2.2 : 1.5}
                roughness={0.2}
                metalness={0.5}
              />
            </mesh>

            {/* Floating Faceted Diamond Crystal + Glowing Inner Core */}
            <group
              ref={(el) => {
                diamondRefs.current[idx] = el;
              }}
              position={[0, 2.95, 0]}
            >
              <mesh scale={[0.82, 1.35, 0.82]}>
                <octahedronGeometry args={[0.52, 0]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={status === 'active' ? 2.5 : 1.75}
                  roughness={0.18}
                  metalness={0.45}
                />
              </mesh>
              <mesh scale={[0.45, 0.78, 0.45]} rotation={[0, Math.PI / 4, 0]}>
                <octahedronGeometry args={[0.45, 0]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}
