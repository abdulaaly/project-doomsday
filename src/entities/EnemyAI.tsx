import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MISSIONS, WORLD_HALF_EXTENT } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import { emitSound, emitVfx, registerTargetable } from '../combat/combatEvents';
import type { GameScreen, MissionId } from '../types/game';

const ENEMY_POOL_SIZE = 10;
const RIFT_ANCHOR_COUNT = 3;

const RIFT_ANCHOR_POSITIONS: [number, number, number][] = [
  [83, 1.8, 1],
  [101, 1.8, 1],
  [92, 1.8, 18],
];

const AMBIENT_POSITIONS: [number, number, number][] = [
  [-75, 1.2, 10],
  [-92, 1.2, 22],
  [-82, 1.2, 30],
];

type EnemyKind = 'doombot' | 'sentinel';
type AttackPhase = 'chase' | 'telegraph' | 'cooldown';

interface EnemySlot {
  id: string;
  active: boolean;
  isAmbient: boolean;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  radius: number;
  position: [number, number, number];
  velocity: [number, number, number];
  homePos: [number, number, number];
  yaw: number;
  patrolAngle: number;
  hitFlashTimer: number;
  attackPhase: AttackPhase;
  attackTimer: number;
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

export function EnemyAI() {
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
      homePos: [0, 1.2, 0],
      yaw: 0,
      patrolAngle: i * 1.4,
      hitFlashTimer: 0,
      attackPhase: 'chase',
      attackTimer: 0,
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

  const enemyGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const doombotVisualRefs = useRef<(THREE.Group | null)[]>([]);
  const sentinelVisualRefs = useRef<(THREE.Group | null)[]>([]);
  const telegraphRingRefs = useRef<(THREE.Mesh | null)[]>([]);
  const doombotBodyMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const sentinelBodyMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const enemyArmLeftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const enemyArmRightRefs = useRef<(THREE.Mesh | null)[]>([]);

  const anchorGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const anchorCrystalMats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const anchorRingRefs = useRef<(THREE.Mesh | null)[]>([]);

  const lastMissionRef = useRef<MissionId | null>(null);
  const lastScreenRef = useRef<GameScreen>('menu');
  const currentWaveRef = useRef(0);
  const waveDelayTimerRef = useRef(0);
  const pendingNextWaveRef = useRef(0);
  const ambientRespawnTimerRef = useRef(0);

  const enemyIndices = useMemo(() => Array.from({ length: ENEMY_POOL_SIZE }, (_, i) => i), []);
  const anchorIndices = useMemo(() => Array.from({ length: RIFT_ANCHOR_COUNT }, (_, i) => i), []);

  useEffect(() => {
    const enemyPool = enemies.current;
    const anchorPool = anchors.current;
    return () => {
      for (let i = 0; i < enemyPool.length; i++) {
        enemyPool[i].unregister?.();
        enemyPool[i].unregister = null;
      }
      for (let i = 0; i < anchorPool.length; i++) {
        anchorPool[i].unregister?.();
        anchorPool[i].unregister = null;
      }
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    const { screen, activeMission } = store;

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
      slot.position[1] = kind === 'sentinel' ? 2.6 : 1.2;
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
        spawnEnemySlot(i, 'doombot', [x, 1.2, z], botHp, false);
      }

      let total = botCount;
      if (wave === 3) {
        spawnEnemySlot(
          botCount,
          'sentinel',
          [center[0] - 12, 2.6, center[2] - 10],
          340,
          false
        );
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
        spawnMission3Wave(1);
      } else if (activeMission === 'he-is-extinction') {
        spawnRiftAnchors();
      } else if (activeMission === null && screen === 'playing') {
        spawnAmbientDoombots();
      }
    } else if (activeMission === null && screen === 'playing') {
      // Respawn ambient Doombots if all 3 were cleared during free roam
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

    // Handle inter-wave spawn delay for Mission 3
    if (screen === 'playing' && activeMission === 'doombot-swarm' && pendingNextWaveRef.current > 0) {
      waveDelayTimerRef.current -= dt;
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

      if (slot.hitFlashTimer > 0) {
        slot.hitFlashTimer = Math.max(0, slot.hitFlashTimer - dt);
      }

      if (screen === 'playing') {
        const dx = px - slot.position[0];
        const dz = pz - slot.position[2];
        const distToPlayer = Math.hypot(dx, dz);
        const attackRange = slot.kind === 'sentinel' ? 5.2 : 3.2;
        const aggroRange = slot.isAmbient ? 26 : 140;

        if (slot.attackPhase === 'telegraph') {
          slot.attackTimer -= dt;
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
            slot.attackTimer -= dt;
            if (slot.attackTimer <= 0) slot.attackPhase = 'chase';
          }

          if (distToPlayer <= aggroRange) {
            slot.yaw = Math.atan2(dx, dz);
            if (distToPlayer <= attackRange && slot.attackPhase === 'chase') {
              slot.attackPhase = 'telegraph';
              slot.attackTimer = slot.kind === 'sentinel' ? 0.85 : 0.62;
            } else if (distToPlayer > attackRange * 0.85) {
              const chaseSpeed = slot.kind === 'sentinel' ? 4.6 : 5.8;
              const inv = 1 / Math.max(0.01, distToPlayer);
              slot.position[0] += dx * inv * chaseSpeed * dt;
              slot.position[2] += dz * inv * chaseSpeed * dt;
            }
          } else if (slot.isAmbient) {
            // Gentle patrol loop around homePos
            slot.patrolAngle += dt * 0.65;
            const targetX = slot.homePos[0] + Math.cos(slot.patrolAngle) * 5;
            const targetZ = slot.homePos[2] + Math.sin(slot.patrolAngle) * 5;
            const pdx = targetX - slot.position[0];
            const pdz = targetZ - slot.position[2];
            const pDist = Math.hypot(pdx, pdz);
            if (pDist > 0.2) {
              slot.yaw = Math.atan2(pdx, pdz);
              slot.position[0] += (pdx / pDist) * 2.8 * dt;
              slot.position[2] += (pdz / pDist) * 2.8 * dt;
            }
          }
        }

        // Apply knockback / pull velocity with exponential damping
        slot.position[0] += slot.velocity[0] * dt;
        slot.position[2] += slot.velocity[2] * dt;
        const damp = Math.exp(-7 * dt);
        slot.velocity[0] *= damp;
        slot.velocity[2] *= damp;

        const maxCoord = WORLD_HALF_EXTENT - 4;
        slot.position[0] = Math.max(-maxCoord, Math.min(maxCoord, slot.position[0]));
        slot.position[2] = Math.max(-maxCoord, Math.min(maxCoord, slot.position[2]));
      }

      // Sync visual transform, telegraph ring, and hit flash
      grp.position.set(slot.position[0], slot.position[1], slot.position[2]);
      grp.rotation.y = slot.yaw;

      const teleMesh = telegraphRingRefs.current[i];
      if (teleMesh) {
        if (slot.attackPhase === 'telegraph') {
          teleMesh.visible = true;
          const pulse = (slot.kind === 'sentinel' ? 4.5 : 2.6) * (0.85 + Math.sin(elapsed * 22) * 0.15);
          teleMesh.scale.set(pulse, pulse, 1);
        } else {
          teleMesh.visible = false;
        }
      }

      const armL = enemyArmLeftRefs.current[i];
      const armR = enemyArmRightRefs.current[i];
      const raiseAngle = slot.attackPhase === 'telegraph' ? -1.15 : Math.sin(elapsed * 5 + i) * 0.18;
      if (armL) armL.rotation.x = raiseAngle;
      if (armR) armR.rotation.x = raiseAngle;

      const bodyMat =
        slot.kind === 'sentinel' ? sentinelBodyMats.current[i] : doombotBodyMats.current[i];
      if (bodyMat) {
        if (slot.hitFlashTimer > 0) {
          bodyMat.emissive.set('#ffffff');
          bodyMat.emissiveIntensity = 1.6;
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
      if (a.hitFlashTimer > 0) {
        a.hitFlashTimer = Math.max(0, a.hitFlashTimer - dt);
      }

      grp.position.set(
        a.position[0],
        a.position[1] + Math.sin(elapsed * 2.5 + i) * 0.25,
        a.position[2]
      );
      grp.rotation.y += dt * 1.1;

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
  });

  return (
    <group name="enemy-ai">
      {enemyIndices.map((idx) => (
        <group
          key={`enemy-slot-${idx}`}
          ref={(el) => {
            enemyGroupRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          {/* Doombot visual */}
          <group
            ref={(el) => {
              doombotVisualRefs.current[idx] = el;
            }}
          >
            {/* Torso */}
            <mesh position={[0, 0.15, 0]} castShadow>
              <boxGeometry args={[0.95, 1.05, 0.55]} />
              <meshStandardMaterial
                ref={(el) => {
                  doombotBodyMats.current[idx] = el;
                }}
                color="#334155"
                metalness={0.75}
                roughness={0.35}
              />
            </mesh>
            {/* Green Cloak / Tunic */}
            <mesh position={[0, -0.3, -0.05]}>
              <boxGeometry args={[0.98, 0.75, 0.58]} />
              <meshStandardMaterial color="#14532d" roughness={0.7} />
            </mesh>
            {/* Chest Reactor */}
            <mesh position={[0, 0.22, 0.29]}>
              <sphereGeometry args={[0.14, 10, 10]} />
              <meshBasicMaterial color="#22c55e" toneMapped={false} />
            </mesh>
            {/* Hooded Mask Head */}
            <mesh position={[0, 0.92, 0]} castShadow>
              <boxGeometry args={[0.48, 0.52, 0.48]} />
              <meshStandardMaterial color="#166534" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.9, 0.22]}>
              <boxGeometry args={[0.34, 0.38, 0.1]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
            <mesh position={[-0.08, 0.95, 0.28]}>
              <boxGeometry args={[0.08, 0.04, 0.04]} />
              <meshBasicMaterial color="#4ade80" toneMapped={false} />
            </mesh>
            <mesh position={[0.08, 0.95, 0.28]}>
              <boxGeometry args={[0.08, 0.04, 0.04]} />
              <meshBasicMaterial color="#4ade80" toneMapped={false} />
            </mesh>
            {/* Arms */}
            <mesh
              ref={(el) => {
                enemyArmLeftRefs.current[idx] = el;
              }}
              position={[-0.65, 0.15, 0.1]}
            >
              <boxGeometry args={[0.28, 0.9, 0.28]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh
              ref={(el) => {
                enemyArmRightRefs.current[idx] = el;
              }}
              position={[0.65, 0.15, 0.1]}
            >
              <boxGeometry args={[0.28, 0.9, 0.28]} />
              <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
            </mesh>
            {/* Legs */}
            <mesh position={[-0.24, -0.82, 0]}>
              <boxGeometry args={[0.32, 0.72, 0.34]} />
              <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[0.24, -0.82, 0]}>
              <boxGeometry args={[0.32, 0.72, 0.34]} />
              <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
            </mesh>
          </group>

          {/* Towering Sentinel Alpha Mini-Boss visual */}
          <group
            ref={(el) => {
              sentinelVisualRefs.current[idx] = el;
            }}
            visible={false}
          >
            {/* Massive Torso */}
            <mesh position={[0, 0.5, 0]} castShadow>
              <boxGeometry args={[2.2, 2.3, 1.3]} />
              <meshStandardMaterial
                ref={(el) => {
                  sentinelBodyMats.current[idx] = el;
                }}
                color="#581c87"
                metalness={0.75}
                roughness={0.3}
              />
            </mesh>
            {/* Magenta Chest Core */}
            <mesh position={[0, 0.65, 0.68]}>
              <cylinderGeometry args={[0.42, 0.42, 0.12, 16]} />
              <meshBasicMaterial color="#ec4899" toneMapped={false} />
            </mesh>
            {/* Head */}
            <mesh position={[0, 2.05, 0]} castShadow>
              <boxGeometry args={[0.95, 1.0, 0.95]} />
              <meshStandardMaterial color="#7e22ce" metalness={0.7} roughness={0.3} />
            </mesh>
            {/* Glowing Visor */}
            <mesh position={[0, 2.1, 0.49]}>
              <boxGeometry args={[0.72, 0.22, 0.08]} />
              <meshBasicMaterial color="#f472b6" toneMapped={false} />
            </mesh>
            {/* Massive Arms */}
            <mesh position={[-1.45, 0.4, 0.1]}>
              <boxGeometry args={[0.62, 2.1, 0.62]} />
              <meshStandardMaterial color="#3b0764" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[1.45, 0.4, 0.1]}>
              <boxGeometry args={[0.62, 2.1, 0.62]} />
              <meshStandardMaterial color="#3b0764" metalness={0.7} roughness={0.35} />
            </mesh>
            {/* Legs */}
            <mesh position={[-0.6, -1.55, 0]}>
              <boxGeometry args={[0.75, 1.85, 0.8]} />
              <meshStandardMaterial color="#4c1d95" metalness={0.65} roughness={0.35} />
            </mesh>
            <mesh position={[0.6, -1.55, 0]}>
              <boxGeometry args={[0.75, 1.85, 0.8]} />
              <meshStandardMaterial color="#4c1d95" metalness={0.65} roughness={0.35} />
            </mesh>
          </group>

          {/* Attack Telegraph Warning Ring */}
          <mesh
            ref={(el) => {
              telegraphRingRefs.current[idx] = el;
            }}
            position={[0, -1.08, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <ringGeometry args={[0.72, 1, 28]} />
            <meshBasicMaterial
              color="#ef4444"
              side={THREE.DoubleSide}
              transparent
              opacity={0.75}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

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
    </group>
  );
}
