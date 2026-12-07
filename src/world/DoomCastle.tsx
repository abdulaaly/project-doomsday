import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useGameStore } from '../store/useGameStore';

interface PillarPos {
  x: number;
  z: number;
}

const HALL_PILLARS: PillarPos[] = [
  { x: -11, z: -96 },
  { x: 11, z: -96 },
  { x: -11, z: -104 },
  { x: 11, z: -104 },
  { x: -11, z: -112 },
  { x: 11, z: -112 },
];

const STAINED_GLASS_SIDES: PillarPos[] = [
  { x: -11.2, z: -100 },
  { x: 11.2, z: -100 },
  { x: -11.2, z: -108 },
  { x: 11.2, z: -108 },
];

const STAIR_COUNT = 6;
const STAIR_RISE = 1.5 / STAIR_COUNT;
const STAIR_RUN = 4.5 / STAIR_COUNT;
const RAMP_ANGLE = Math.atan2(1.5, 4.5);
const RAMP_LENGTH = Math.hypot(4.5, 1.5);

export function DoomCastle() {
  const quality = useGameStore((s) => s.quality);
  const castShadow = quality === 'high';

  return (
    <group name="doom-castle">
      {/* Main raised Throne Platform (top surface at y = 1.5, spanning z = -116 to -94) */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.75, -105]} receiveShadow={castShadow} castShadow={castShadow}>
          <boxGeometry args={[28, 1.5, 22]} />
          <meshStandardMaterial color="#111827" roughness={0.75} metalness={0.35} />
        </mesh>
      </RigidBody>

      {/* Emerald Latverian runner & floor trim on the Throne Platform */}
      <mesh position={[0, 1.515, -103.5]} receiveShadow={castShadow}>
        <boxGeometry args={[5.4, 0.03, 18.5]} />
        <meshStandardMaterial color="#064e3b" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[-2.8, 1.52, -103.5]}>
        <boxGeometry args={[0.18, 0.04, 18.5]} />
        <meshStandardMaterial
          color="#065f46"
          emissive="#10b981"
          emissiveIntensity={1.4}
          roughness={0.3}
        />
      </mesh>
      <mesh position={[2.8, 1.52, -103.5]}>
        <boxGeometry args={[0.18, 0.04, 18.5]} />
        <meshStandardMaterial
          color="#065f46"
          emissive="#10b981"
          emissiveIntensity={1.4}
          roughness={0.3}
        />
      </mesh>

      {/* Grand Staircase leading from z = -89.5 (y = 0) up to z = -94 (y = 1.5) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[5, 0.15, RAMP_LENGTH / 2]}
          position={[0, 0.75 - 0.15 * Math.cos(RAMP_ANGLE), -91.75]}
          rotation={[RAMP_ANGLE, 0, 0]}
        />
        <CuboidCollider args={[0.5, 1.0, 2.4]} position={[-5.5, 1.0, -91.75]} />
        <CuboidCollider args={[0.5, 1.0, 2.4]} position={[5.5, 1.0, -91.75]} />

        {Array.from({ length: STAIR_COUNT }, (_, idx) => {
          const stepH = (idx + 1) * STAIR_RISE;
          const stepZ = -89.5 - STAIR_RUN * (idx + 0.5);
          return (
            <group key={idx}>
              <mesh
                position={[0, stepH / 2, stepZ]}
                receiveShadow={castShadow}
                castShadow={castShadow}
              >
                <boxGeometry args={[10, stepH, STAIR_RUN + 0.08]} />
                <meshStandardMaterial color="#161e2e" roughness={0.7} metalness={0.3} />
              </mesh>
              <mesh position={[0, stepH - 0.03, stepZ + STAIR_RUN * 0.5]}>
                <boxGeometry args={[9.8, 0.05, 0.08]} />
                <meshStandardMaterial
                  color="#065f46"
                  emissive="#10b981"
                  emissiveIntensity={1.1}
                />
              </mesh>
            </group>
          );
        })}

        {/* Staircase side balustrades */}
        <mesh position={[-5.5, 1.0, -91.75]} castShadow={castShadow} receiveShadow={castShadow}>
          <boxGeometry args={[1.0, 2.0, 4.8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.65} metalness={0.45} />
        </mesh>
        <mesh position={[5.5, 1.0, -91.75]} castShadow={castShadow} receiveShadow={castShadow}>
          <boxGeometry args={[1.0, 2.0, 4.8]} />
          <meshStandardMaterial color="#0f172a" roughness={0.65} metalness={0.45} />
        </mesh>
      </RigidBody>

      {/* Obsidian Pillars flanking the Throne Hall */}
      <RigidBody type="fixed" colliders={false}>
        {HALL_PILLARS.map((p, i) => (
          <group key={i} position={[p.x, 1.5, p.z]}>
            <CuboidCollider args={[0.95, 6.5, 0.95]} position={[0, 6.5, 0]} />
            {/* Pillar plinth & shaft */}
            <mesh position={[0, 0.5, 0]} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[2.3, 1.0, 2.3]} />
              <meshStandardMaterial color="#0f172a" roughness={0.6} metalness={0.5} />
            </mesh>
            <mesh position={[0, 6.5, 0]} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[1.8, 12.0, 1.8]} />
              <meshStandardMaterial color="#0b1120" roughness={0.5} metalness={0.6} />
            </mesh>
            {/* Shadow-free vertical emerald inlay strip */}
            <mesh position={[p.x < 0 ? 0.92 : -0.92, 6.5, 0]}>
              <boxGeometry args={[0.08, 10.0, 0.35]} />
              <meshStandardMaterial
                color="#042f2e"
                emissive="#10b981"
                emissiveIntensity={1.6}
                roughness={0.2}
              />
            </mesh>
            {/* Crown capital */}
            <mesh position={[0, 12.8, 0]}>
              <boxGeometry args={[2.5, 0.9, 2.5]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.6} />
            </mesh>
          </group>
        ))}

        {/* Rear Citadel Wall behind the Throne */}
        <CuboidCollider args={[14, 8.5, 0.9]} position={[0, 10.0, -116.5]} />
        <mesh position={[0, 10.0, -116.5]} receiveShadow={castShadow}>
          <boxGeometry args={[28, 17.0, 1.8]} />
          <meshStandardMaterial color="#090d16" roughness={0.65} metalness={0.55} />
        </mesh>
      </RigidBody>

      {/* Shadow-free Emerald Stained-Glass Emissive Panels (Side & Rear) */}
      {STAINED_GLASS_SIDES.map((panel, i) => (
        <group key={i} position={[panel.x, 7.5, panel.z]}>
          <mesh>
            <boxGeometry args={[0.25, 9.5, 4.6]} />
            <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.6} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.32, 8.2, 3.4]} />
            <meshStandardMaterial
              color="#042f2e"
              emissive="#10b981"
              emissiveIntensity={1.7}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}

      {/* Grand Rear Stained-Glass Triptych & Doom Crest */}
      {[-6.5, 0, 6.5].map((xOffset, idx) => (
        <mesh
          key={idx}
          position={[xOffset, idx === 1 ? 10.2 : 9.2, -115.45]}
        >
          <boxGeometry args={[idx === 1 ? 4.4 : 3.0, idx === 1 ? 10.2 : 8.4, 0.16]} />
          <meshStandardMaterial
            color="#022c22"
            emissive="#10b981"
            emissiveIntensity={idx === 1 ? 2.0 : 1.5}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* Glowing Latverian Crown Ring high on the rear wall */}
      <mesh position={[0, 15.2, -115.2]} rotation={[0, 0, Math.PI / 4]}>
        <torusGeometry args={[2.1, 0.16, 8, 4]} />
        <meshStandardMaterial
          color="#854d0e"
          emissive="#22c55e"
          emissiveIntensity={1.8}
          metalness={0.8}
          roughness={0.2}
        />
      </mesh>

      {/* Castle Upper Battlement Spires */}
      {[-12, -6, 6, 12].map((xPos, idx) => (
        <mesh key={idx} position={[xPos, 19.8, -116.5]}>
          <coneGeometry args={[1.1, 3.2, 4]} />
          <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.7} />
        </mesh>
      ))}

      {/* Doctor Doom's Throne Chair at [0, 1.5, -112] */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1.7, 2.2, 1.4]} position={[0, 3.7, -112]} />
        <group position={[0, 1.5, -112]}>
          {/* Stepped Throne Base */}
          <mesh position={[0, 0.25, 0]} castShadow={castShadow} receiveShadow={castShadow}>
            <boxGeometry args={[3.6, 0.5, 2.8]} />
            <meshStandardMaterial color="#111827" roughness={0.55} metalness={0.55} />
          </mesh>
          {/* Seat */}
          <mesh position={[0, 0.85, 0.1]} castShadow={castShadow}>
            <boxGeometry args={[2.2, 0.7, 1.8]} />
            <meshStandardMaterial color="#064e3b" roughness={0.5} metalness={0.25} />
          </mesh>
          {/* Armrests */}
          <mesh position={[-1.25, 1.25, 0.15]} castShadow={castShadow}>
            <boxGeometry args={[0.45, 0.9, 1.9]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.7} />
          </mesh>
          <mesh position={[1.25, 1.25, 0.15]} castShadow={castShadow}>
            <boxGeometry args={[0.45, 0.9, 1.9]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.7} />
          </mesh>
          {/* High Gothic Backrest */}
          <mesh position={[0, 2.6, -0.75]} castShadow={castShadow}>
            <boxGeometry args={[2.6, 3.9, 0.55]} />
            <meshStandardMaterial color="#0b1120" roughness={0.45} metalness={0.7} />
          </mesh>
          {/* Gold Trim & Emerald Crest on Throne Back */}
          <mesh position={[0, 4.75, -0.75]}>
            <coneGeometry args={[1.45, 1.3, 4]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.3} metalness={0.85} />
          </mesh>
          <mesh position={[0, 3.1, -0.42]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.85, 0.85, 0.12]} />
            <meshStandardMaterial
              color="#042f2e"
              emissive="#22c55e"
              emissiveIntensity={2.0}
            />
          </mesh>
        </group>
      </RigidBody>
    </group>
  );
}
