import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WORLD_HALF_EXTENT } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import { emitSound, emitVfx, registerTargetable } from '../combat/combatEvents';
import type { MissionId } from '../types/game';

const BOSS_BOLT_POOL_SIZE = 12;

interface BossBoltSlot {
  active: boolean;
  age: number;
  maxAge: number;
  pos: [number, number, number];
  vel: [number, number, number];
}

interface BossRuntime {
  active: boolean;
  defeated: boolean;
  missionId: MissionId | null;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: 1 | 2 | 3;
  stunnedTimer: number;
  maskResonanceActive: boolean;
  pos: [number, number, number];
  homePos: [number, number, number];
  vel: [number, number, number];
  yaw: number;
  hitFlashTimer: number;
  volleyCooldown: number;
  slamCooldown: number;
  slamTelegraphTimer: number;
  blinkCooldown: number;
  syncTimer: number;
  forceSync: boolean;
  thorStrikeTimer: number;
  capStrikeTimer: number;
  unregister: (() => void) | null;
}

export function BossDoomAI() {
  const boss = useRef<BossRuntime>({
    active: false,
    defeated: false,
    missionId: null,
    hp: 400,
    maxHp: 400,
    shieldHp: 150,
    maxShieldHp: 150,
    phase: 1,
    stunnedTimer: 0,
    maskResonanceActive: false,
    pos: [0, 1.5, -104],
    homePos: [0, 1.5, -104],
    vel: [0, 0, 0],
    yaw: 0,
    hitFlashTimer: 0,
    volleyCooldown: 1.8,
    slamCooldown: 3.0,
    slamTelegraphTimer: 0,
    blinkCooldown: 5.0,
    syncTimer: 0,
    forceSync: false,
    thorStrikeTimer: 2.2,
    capStrikeTimer: 1.5,
    unregister: null,
  });

  const bolts = useRef<BossBoltSlot[]>(
    Array.from({ length: BOSS_BOLT_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      maxAge: 3.5,
      pos: [0, -50, 0],
      vel: [0, 0, 0],
    }))
  );
  const boltCursor = useRef(0);

  const bossGroupRef = useRef<THREE.Group | null>(null);
  const bodyMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const shieldMeshRef = useRef<THREE.Mesh | null>(null);
  const maskRingRef = useRef<THREE.Mesh | null>(null);
  const slamRingRef = useRef<THREE.Mesh | null>(null);
  const stunHaloRef = useRef<THREE.Mesh | null>(null);
  const orb1Ref = useRef<THREE.Mesh | null>(null);
  const orb2Ref = useRef<THREE.Mesh | null>(null);

  const allyThorRef = useRef<THREE.Group | null>(null);
  const allyCapRef = useRef<THREE.Group | null>(null);
  const boltGroupRefs = useRef<(THREE.Group | null)[]>([]);

  const boltIndices = useMemo(() => Array.from({ length: BOSS_BOLT_POOL_SIZE }, (_, i) => i), []);
  const wasBossActiveRef = useRef(false);
  const lastMissionRef = useRef<MissionId | null>(null);

  useEffect(() => {
    const runtime = boss.current;
    return () => {
      runtime.unregister?.();
      runtime.unregister = null;
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    const { screen, activeMission, bossState } = store;
    const b = boss.current;

    const clearBolts = () => {
      for (let i = 0; i < BOSS_BOLT_POOL_SIZE; i++) {
        bolts.current[i].active = false;
        const grp = boltGroupRefs.current[i];
        if (grp) grp.visible = false;
      }
    };

    const applyBossDamage = (
      amount: number,
      shieldBreakMultiplier = 1,
      knockbackDir?: [number, number, number],
      isPull = false
    ) => {
      if (!b.active || b.defeated) return;
      b.hitFlashTimer = 0.13;

      if (isPull) {
        if (b.maskResonanceActive) {
          b.maskResonanceActive = false;
          b.stunnedTimer = Math.max(b.stunnedTimer, 2.5);
          b.shieldHp = Math.max(0, b.shieldHp - amount * shieldBreakMultiplier * 1.4);
          emitVfx({
            kind: 'shield-break',
            origin: [b.pos[0], b.pos[1] + 0.5, b.pos[2]],
            color: '#c084fc',
            scale: 3.1,
            duration: 0.65,
            shake: 0.65,
          });
          emitSound('shield-break');
          useGameStore.getState().setBanner('MASK RESONANCE DISRUPTED — DOOM STUNNED!');
          b.forceSync = true;
        }
        if (knockbackDir) {
          b.vel[0] += knockbackDir[0] * 7.5;
          b.vel[2] += knockbackDir[2] * 7.5;
        }
      } else if (knockbackDir) {
        b.vel[0] += knockbackDir[0] * 2.5;
        b.vel[2] += knockbackDir[2] * 2.5;
      }

      if (b.shieldHp > 0) {
        const prevShield = b.shieldHp;
        const shieldDmg = amount * 0.7 * shieldBreakMultiplier;
        const hpLeak = b.maskResonanceActive ? amount * 0.12 : amount * 0.3;
        b.shieldHp = Math.max(0, b.shieldHp - shieldDmg);
        b.hp = Math.max(0, b.hp - hpLeak);

        if (prevShield > 0 && b.shieldHp <= 0) {
          b.stunnedTimer = Math.max(b.stunnedTimer, 2.5);
          b.slamTelegraphTimer = 0;
          emitVfx({
            kind: 'shield-break',
            origin: [b.pos[0], b.pos[1] + 0.4, b.pos[2]],
            color: '#22c55e',
            scale: 3.3,
            duration: 0.65,
            shake: 0.72,
          });
          emitSound('shield-break');
          useGameStore.getState().setBanner('ARCANE SHIELD SHATTERED — DOOM STUNNED!');
          b.forceSync = true;
        }
      } else {
        const hpDmg = b.maskResonanceActive ? amount * 0.45 : amount;
        b.hp = Math.max(0, b.hp - hpDmg);
      }

      if (b.hp > 0 && b.hp < b.maxHp * 0.5 && b.phase < 2) {
        b.phase = 2;
        emitVfx({
          kind: 'crackle',
          origin: [b.pos[0], b.pos[1] + 0.6, b.pos[2]],
          color: '#4ade80',
          scale: 2.5,
          duration: 0.55,
          shake: 0.45,
        });
        useGameStore.getState().setBanner('PHASE 2 — DOOM UNLEASHES EMPEROR SORCERY!');
        b.forceSync = true;
      }
      if (b.hp > 0 && b.hp < b.maxHp * 0.25 && b.phase < 3) {
        b.phase = 3;
        b.forceSync = true;
      }

      if (b.hp <= 0 && !b.defeated) {
        b.defeated = true;
        b.hp = 0;
        b.shieldHp = 0;
        b.stunnedTimer = 0;
        b.slamTelegraphTimer = 0;
        b.unregister?.();
        b.unregister = null;
        clearBolts();

        emitVfx({
          kind: 'shield-break',
          origin: [b.pos[0], b.pos[1] + 0.8, b.pos[2]],
          color: '#22c55e',
          scale: 4.0,
          duration: 0.85,
          shake: 0.9,
        });
        emitSound('shield-break');

        const latest = useGameStore.getState();
        latest.addScore(500);
        latest.updateBossState({
          hp: 0,
          shieldHp: 0,
          stunnedTimer: 0,
          maskResonanceActive: b.maskResonanceActive,
        });

        if (latest.activeMission === 'he-is-extinction' && latest.riftAnchorsRemaining > 0) {
          latest.setBanner(
            `DOOM DEFEATED — DESTROY ${latest.riftAnchorsRemaining} REMAINING RIFT ANCHOR(S)!`
          );
        } else {
          emitSound('mission-clear');
          latest.completeActiveMission();
        }
      }
    };

    // Detect boss activation or mission switch
    const justActivated =
      bossState.active && (!wasBossActiveRef.current || lastMissionRef.current !== activeMission);
    const justDeactivated = !bossState.active && wasBossActiveRef.current;

    if (justActivated) {
      b.unregister?.();
      b.active = true;
      b.defeated = false;
      b.missionId = activeMission;
      b.hp = bossState.hp;
      b.maxHp = bossState.maxHp;
      b.shieldHp = bossState.shieldHp;
      b.maxShieldHp = bossState.maxShieldHp;
      b.phase = bossState.phase;
      b.stunnedTimer = bossState.stunnedTimer;
      b.maskResonanceActive = bossState.maskResonanceActive;
      b.pos[0] = bossState.position[0];
      b.pos[1] = bossState.position[1];
      b.pos[2] = bossState.position[2];
      b.homePos[0] = bossState.position[0];
      b.homePos[1] = bossState.position[1];
      b.homePos[2] = bossState.position[2];
      b.vel[0] = 0;
      b.vel[1] = 0;
      b.vel[2] = 0;
      b.hitFlashTimer = 0;
      b.volleyCooldown = 1.6;
      b.slamCooldown = 3.2;
      b.slamTelegraphTimer = 0;
      b.blinkCooldown = 5.0;
      b.syncTimer = 0;
      b.forceSync = false;
      b.thorStrikeTimer = 2.0;
      b.capStrikeTimer = 1.4;
      clearBolts();

      b.unregister = registerTargetable({
        id: 'boss-doom',
        kind: 'boss-doom',
        position: b.pos,
        radius: 1.85,
        applyDamage: applyBossDamage,
      });
    } else if (justDeactivated) {
      b.active = false;
      b.defeated = false;
      b.unregister?.();
      b.unregister = null;
      clearBolts();
    }

    wasBossActiveRef.current = bossState.active;
    lastMissionRef.current = activeMission;

    const grp = bossGroupRef.current;
    if (!b.active || b.defeated) {
      if (grp) grp.visible = false;
      if (allyThorRef.current) allyThorRef.current.visible = false;
      if (allyCapRef.current) allyCapRef.current.visible = false;
      return;
    }

    if (grp) grp.visible = true;
    if (b.hitFlashTimer > 0) {
      b.hitFlashTimer = Math.max(0, b.hitFlashTimer - dt);
    }

    const px = inputState.playerWorldPos[0];
    const py = inputState.playerWorldPos[1];
    const pz = inputState.playerWorldPos[2];
    const elapsed = state.clock.elapsedTime;

    const spawnEnemyBolt = (dirX: number, dirY: number, dirZ: number) => {
      const idx = boltCursor.current;
      boltCursor.current = (idx + 1) % BOSS_BOLT_POOL_SIZE;
      const slot = bolts.current[idx];
      const speed = b.phase >= 2 ? 25 : 21;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 3.6;
      slot.pos[0] = b.pos[0] + dirX * 1.4;
      slot.pos[1] = b.pos[1] + 0.6;
      slot.pos[2] = b.pos[2] + dirZ * 1.4;
      slot.vel[0] = dirX * speed;
      slot.vel[1] = dirY * speed;
      slot.vel[2] = dirZ * speed;
    };

    if (screen === 'playing') {
      const dx = px - b.pos[0];
      const dy = py + 0.5 - (b.pos[1] + 0.6);
      const dz = pz - b.pos[2];
      const distToPlayer = Math.hypot(dx, dz);

      if (b.stunnedTimer > 0) {
        b.stunnedTimer = Math.max(0, b.stunnedTimer - dt);
        b.slamTelegraphTimer = 0;
      } else {
        b.yaw = Math.atan2(dx, dz);
        b.volleyCooldown -= dt;
        b.slamCooldown -= dt;
        if (b.phase >= 2) {
          b.blinkCooldown -= dt;
        }

        // 1. Melee Shockwave Slam when player is close
        if (b.slamTelegraphTimer > 0) {
          b.slamTelegraphTimer -= dt;
          if (b.slamTelegraphTimer <= 0) {
            b.slamCooldown = b.phase >= 2 ? 3.5 : 4.8;
            emitVfx({
              kind: 'ring',
              origin: [b.pos[0], b.pos[1] - 0.6, b.pos[2]],
              color: '#22c55e',
              scale: 4.8,
              duration: 0.55,
              shake: 0.55,
            });
            emitVfx({
              kind: 'crackle',
              origin: [b.pos[0], b.pos[1], b.pos[2]],
              color: '#4ade80',
              scale: 2.2,
              duration: 0.45,
            });
            emitSound('doom-magic');

            if (distToPlayer <= 7.8 && Math.abs(py - b.pos[1]) < 5.0) {
              useGameStore.getState().damagePlayer(22);
              emitSound('player-hurt');
            }
          }
        } else if (distToPlayer < 7.5 && b.slamCooldown <= 0) {
          b.slamTelegraphTimer = 0.72;
        } else if (b.phase >= 2 && b.blinkCooldown <= 0 && distToPlayer < 70) {
          // 2. Short-range emerald teleport blink at Phase 2+
          emitVfx({
            kind: 'crackle',
            origin: [b.pos[0], b.pos[1] + 0.4, b.pos[2]],
            color: '#22c55e',
            scale: 1.8,
            duration: 0.4,
          });
          const angle = Math.atan2(b.pos[2] - b.homePos[2], b.pos[0] - b.homePos[0]) + 1.65;
          const blinkDist = 11 + Math.random() * 4;
          const maxCoord = WORLD_HALF_EXTENT - 6;
          b.pos[0] = Math.max(-maxCoord, Math.min(maxCoord, b.homePos[0] + Math.cos(angle) * blinkDist));
          b.pos[2] = Math.max(-maxCoord, Math.min(maxCoord, b.homePos[2] + Math.sin(angle) * blinkDist));
          b.blinkCooldown = b.phase === 3 ? 5.2 : 6.8;
          emitVfx({
            kind: 'burst',
            origin: [b.pos[0], b.pos[1] + 0.4, b.pos[2]],
            color: '#4ade80',
            scale: 1.9,
            duration: 0.4,
            shake: 0.25,
          });
          emitSound('doom-magic');
        } else if (b.volleyCooldown <= 0 && distToPlayer < 85) {
          // 3. Green Kirby-crackle bolt volley
          const boltCount = b.phase >= 2 ? 5 : 3;
          const totalLen = Math.max(0.1, Math.hypot(dx, dy, dz));
          const baseX = dx / totalLen;
          const baseY = dy / totalLen;
          const baseZ = dz / totalLen;
          const half = (boltCount - 1) * 0.5;

          for (let k = 0; k < boltCount; k++) {
            const yawOff = (k - half) * 0.14;
            const cos = Math.cos(yawOff);
            const sin = Math.sin(yawOff);
            const rx = baseX * cos - baseZ * sin;
            const rz = baseX * sin + baseZ * cos;
            spawnEnemyBolt(rx, baseY, rz);
          }

          emitVfx({
            kind: 'crackle',
            origin: [b.pos[0], b.pos[1] + 0.8, b.pos[2]],
            color: '#4ade80',
            scale: 1.1,
            duration: 0.28,
          });
          emitSound('doom-magic');
          b.volleyCooldown = b.phase >= 2 ? 2.1 : 2.8;
        } else if (distToPlayer > 12 && distToPlayer < 85) {
          // Stride/hover toward player while staying near arena
          const inv = 1 / Math.max(0.01, distToPlayer);
          const nx = b.pos[0] + dx * inv * 3.6 * dt;
          const nz = b.pos[2] + dz * inv * 3.6 * dt;
          if (Math.hypot(nx - b.homePos[0], nz - b.homePos[2]) < 28) {
            b.pos[0] = nx;
            b.pos[2] = nz;
          }
        }
      }

      // Apply knockback/pull velocity damping
      b.pos[0] += b.vel[0] * dt;
      b.pos[2] += b.vel[2] * dt;
      const damp = Math.exp(-7 * dt);
      b.vel[0] *= damp;
      b.vel[2] *= damp;

      const maxCoord = WORLD_HALF_EXTENT - 6;
      b.pos[0] = Math.max(-maxCoord, Math.min(maxCoord, b.pos[0]));
      b.pos[2] = Math.max(-maxCoord, Math.min(maxCoord, b.pos[2]));

      // Update enemy Kirby-crackle bolts
      for (let i = 0; i < BOSS_BOLT_POOL_SIZE; i++) {
        const slot = bolts.current[i];
        const bGrp = boltGroupRefs.current[i];
        if (!bGrp) continue;
        if (!slot.active) {
          if (bGrp.visible) bGrp.visible = false;
          continue;
        }
        slot.age += dt;
        if (slot.age >= slot.maxAge) {
          slot.active = false;
          bGrp.visible = false;
          continue;
        }
        slot.pos[0] += slot.vel[0] * dt;
        slot.pos[1] += slot.vel[1] * dt;
        slot.pos[2] += slot.vel[2] * dt;

        const bdx = px - slot.pos[0];
        const bdy = py + 0.5 - slot.pos[1];
        const bdz = pz - slot.pos[2];
        if (Math.hypot(bdx, bdy, bdz) < 1.35) {
          slot.active = false;
          bGrp.visible = false;
          useGameStore.getState().damagePlayer(14);
          emitVfx({
            kind: 'crackle',
            origin: [px, py + 0.5, pz],
            color: '#22c55e',
            scale: 1.0,
            duration: 0.28,
            shake: 0.22,
          });
          emitSound('player-hurt');
          continue;
        }

        bGrp.visible = true;
        bGrp.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
        bGrp.rotation.y += 12 * dt;
        bGrp.rotation.x += 9 * dt;
      }

      // Mission 4 AI Allies (Thor & Cap)
      const showAllies = activeMission === 'incursion-climax';
      if (allyThorRef.current) {
        allyThorRef.current.visible = showAllies;
        if (showAllies) {
          const tAngle = elapsed * 0.72;
          const tx = b.pos[0] + Math.cos(tAngle) * 8.5;
          const tz = b.pos[2] + Math.sin(tAngle) * 8.5;
          const ty = b.pos[1] + 1.2 + Math.sin(elapsed * 2.8) * 0.45;
          allyThorRef.current.position.set(tx, ty, tz);
          allyThorRef.current.rotation.y = Math.atan2(b.pos[0] - tx, b.pos[2] - tz);

          b.thorStrikeTimer -= dt;
          if (b.thorStrikeTimer <= 0) {
            b.thorStrikeTimer = 3.1;
            emitVfx({
              kind: 'lightning',
              origin: [tx, ty + 0.6, tz],
              target: [b.pos[0], b.pos[1] + 0.4, b.pos[2]],
              color: '#38bdf8',
              scale: 1.2,
              duration: 0.36,
              shake: 0.14,
            });
            emitSound('thunder');
            applyBossDamage(14, 1.4);
          }
        }
      }

      if (allyCapRef.current) {
        allyCapRef.current.visible = showAllies;
        if (showAllies) {
          const cAngle = elapsed * 0.85 + Math.PI;
          const cx = b.pos[0] + Math.cos(cAngle) * 7.2;
          const cz = b.pos[2] + Math.sin(cAngle) * 7.2;
          const cy = b.pos[1] - 0.1;
          allyCapRef.current.position.set(cx, cy, cz);
          allyCapRef.current.rotation.y = Math.atan2(b.pos[0] - cx, b.pos[2] - cz);

          b.capStrikeTimer -= dt;
          if (b.capStrikeTimer <= 0) {
            b.capStrikeTimer = 2.7;
            emitVfx({
              kind: 'beam',
              origin: [cx, cy + 0.5, cz],
              target: [b.pos[0], b.pos[1] + 0.5, b.pos[2]],
              color: '#60a5fa',
              scale: 0.55,
              duration: 0.24,
            });
            emitVfx({
              kind: 'ring',
              origin: [b.pos[0], b.pos[1] + 0.5, b.pos[2]],
              color: '#ef4444',
              scale: 1.3,
              duration: 0.3,
            });
            emitSound('shield-throw');
            applyBossDamage(12, 1.3);
          }
        }
      }

      // Throttled ~10 Hz BossState sync to Zustand store
      b.syncTimer += dt;
      if (b.syncTimer >= 0.1 || b.forceSync) {
        b.syncTimer = 0;
        b.forceSync = false;
        useGameStore.getState().updateBossState({
          hp: Math.round(b.hp),
          shieldHp: Math.round(b.shieldHp),
          phase: b.phase,
          stunnedTimer: Number(b.stunnedTimer.toFixed(2)),
          maskResonanceActive: b.maskResonanceActive,
          position: [b.pos[0], b.pos[1], b.pos[2]],
        });
      }
    }

    // Update Boss Doom visuals
    if (grp) {
      const hoverY = b.stunnedTimer > 0 ? -0.35 : Math.sin(elapsed * 2.2) * 0.22 + (b.slamTelegraphTimer > 0 ? 0.65 : 0);
      grp.position.set(b.pos[0], b.pos[1] + hoverY, b.pos[2]);
      grp.rotation.y = b.yaw;
      grp.rotation.x = b.stunnedTimer > 0 ? 0.25 : 0;
    }

    if (bodyMatRef.current) {
      if (b.hitFlashTimer > 0) {
        bodyMatRef.current.emissive.set('#ffffff');
        bodyMatRef.current.emissiveIntensity = 1.6;
      } else {
        bodyMatRef.current.emissive.set('#000000');
        bodyMatRef.current.emissiveIntensity = 0;
      }
    }

    if (shieldMeshRef.current) {
      shieldMeshRef.current.visible = b.shieldHp > 0;
      if (b.shieldHp > 0) {
        shieldMeshRef.current.rotation.y += dt * 0.9;
        shieldMeshRef.current.rotation.x += dt * 0.4;
        const mat = shieldMeshRef.current.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.18 + (b.shieldHp / Math.max(1, b.maxShieldHp)) * 0.26;
      }
    }

    if (maskRingRef.current) {
      maskRingRef.current.visible = b.maskResonanceActive;
      if (b.maskResonanceActive) {
        maskRingRef.current.rotation.z += dt * 2.6;
        maskRingRef.current.rotation.x = Math.PI / 2 + Math.sin(elapsed * 3) * 0.25;
      }
    }

    if (slamRingRef.current) {
      slamRingRef.current.visible = b.slamTelegraphTimer > 0;
      if (b.slamTelegraphTimer > 0) {
        const p = 6.8 * (0.85 + Math.sin(elapsed * 24) * 0.15);
        slamRingRef.current.scale.set(p, p, 1);
      }
    }

    if (stunHaloRef.current) {
      stunHaloRef.current.visible = b.stunnedTimer > 0;
      if (b.stunnedTimer > 0) {
        stunHaloRef.current.rotation.z += dt * 5;
      }
    }

    if (orb1Ref.current && orb2Ref.current) {
      orb1Ref.current.position.set(Math.cos(elapsed * 3) * 1.45, 0.5, Math.sin(elapsed * 3) * 1.45);
      orb2Ref.current.position.set(
        Math.cos(elapsed * 3 + Math.PI) * 1.45,
        0.5,
        Math.sin(elapsed * 3 + Math.PI) * 1.45
      );
    }
  });

  return (
    <group name="boss-doom-ai">
      {/* Boss Doctor Doom */}
      <group ref={bossGroupRef} visible={false} frustumCulled={false}>
        {/* Armored Torso */}
        <mesh position={[0, 0.25, 0]} castShadow>
          <boxGeometry args={[1.3, 1.45, 0.78]} />
          <meshStandardMaterial
            ref={bodyMatRef}
            color="#64748b"
            metalness={0.85}
            roughness={0.28}
          />
        </mesh>
        {/* Latverian Green Tunic & Cape */}
        <mesh position={[0, -0.35, -0.04]} castShadow>
          <boxGeometry args={[1.38, 1.1, 0.82]} />
          <meshStandardMaterial color="#14532d" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.05, -0.48]} rotation={[0.12, 0, 0]} castShadow>
          <boxGeometry args={[1.55, 2.25, 0.12]} />
          <meshStandardMaterial color="#166534" roughness={0.8} />
        </mesh>
        {/* Hood & Iron Mask */}
        <mesh position={[0, 1.32, 0]} castShadow>
          <boxGeometry args={[0.72, 0.78, 0.72]} />
          <meshStandardMaterial color="#14532d" roughness={0.68} />
        </mesh>
        <mesh position={[0, 1.28, 0.34]}>
          <boxGeometry args={[0.5, 0.56, 0.14]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[-0.12, 1.36, 0.42]}>
          <boxGeometry args={[0.12, 0.06, 0.04]} />
          <meshBasicMaterial color="#4ade80" toneMapped={false} />
        </mesh>
        <mesh position={[0.12, 1.36, 0.42]}>
          <boxGeometry args={[0.12, 0.06, 0.04]} />
          <meshBasicMaterial color="#4ade80" toneMapped={false} />
        </mesh>
        {/* Arms */}
        <mesh position={[-0.9, 0.25, 0.15]} rotation={[-0.35, 0, 0]}>
          <boxGeometry args={[0.38, 1.2, 0.38]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0.9, 0.25, 0.15]} rotation={[-0.35, 0, 0]}>
          <boxGeometry args={[0.38, 1.2, 0.38]} />
          <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Legs */}
        <mesh position={[-0.34, -1.05, 0]}>
          <boxGeometry args={[0.42, 0.9, 0.45]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0.34, -1.05, 0]}>
          <boxGeometry args={[0.42, 0.9, 0.45]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
        </mesh>

        {/* Orbiting Emerald Kirby-Crackle Orbs */}
        <mesh ref={orb1Ref}>
          <octahedronGeometry args={[0.24, 0]} />
          <meshBasicMaterial color="#22c55e" toneMapped={false} />
        </mesh>
        <mesh ref={orb2Ref}>
          <octahedronGeometry args={[0.24, 0]} />
          <meshBasicMaterial color="#4ade80" toneMapped={false} />
        </mesh>

        {/* Arcane Shield Dome */}
        <mesh ref={shieldMeshRef}>
          <icosahedronGeometry args={[2.15, 1]} />
          <meshBasicMaterial
            color="#22c55e"
            wireframe
            transparent
            opacity={0.38}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>

        {/* Mission 2 Mask Resonance Halo */}
        <mesh ref={maskRingRef} position={[0, 1.3, 0]} visible={false}>
          <torusGeometry args={[1.35, 0.08, 8, 28]} />
          <meshBasicMaterial color="#c084fc" toneMapped={false} />
        </mesh>

        {/* Stun Halo */}
        <mesh ref={stunHaloRef} position={[0, 2.05, 0]} rotation={[Math.PI / 2, 0, 0]} visible={false}>
          <torusGeometry args={[0.65, 0.06, 6, 18]} />
          <meshBasicMaterial color="#facc15" toneMapped={false} />
        </mesh>

        {/* Shockwave Slam Telegraph Ring */}
        <mesh
          ref={slamRingRef}
          position={[0, -1.42, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <ringGeometry args={[0.78, 1, 32]} />
          <meshBasicMaterial
            color="#4ade80"
            side={THREE.DoubleSide}
            transparent
            opacity={0.75}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Boss Doom Kirby-Crackle Bolts Pool */}
      {boltIndices.map((idx) => (
        <group
          key={`boss-bolt-${idx}`}
          ref={(el) => {
            boltGroupRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh>
            <octahedronGeometry args={[0.38, 1]} />
            <meshBasicMaterial color="#22c55e" toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.52, 0.08, 6, 16]} />
            <meshBasicMaterial color="#86efac" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Mission 4 AI Ally: Thor */}
      <group ref={allyThorRef} visible={false} frustumCulled={false}>
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[0.82, 0.95, 0.48]} />
          <meshStandardMaterial color="#1d2d44" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.05, -0.3]}>
          <boxGeometry args={[0.9, 1.45, 0.08]} />
          <meshStandardMaterial color="#9b1c1c" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.88, 0]}>
          <sphereGeometry args={[0.26, 12, 12]} />
          <meshStandardMaterial color="#eab308" roughness={0.5} />
        </mesh>
        <mesh position={[0.62, 0.35, 0.35]}>
          <boxGeometry args={[0.35, 0.25, 0.65]} />
          <meshBasicMaterial color="#38bdf8" toneMapped={false} />
        </mesh>
        <mesh position={[-0.2, -0.68, 0]}>
          <boxGeometry args={[0.28, 0.68, 0.3]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
        <mesh position={[0.2, -0.68, 0]}>
          <boxGeometry args={[0.28, 0.68, 0.3]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
      </group>

      {/* Mission 4 AI Ally: Captain America */}
      <group ref={allyCapRef} visible={false} frustumCulled={false}>
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[0.78, 0.92, 0.45]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.85, 0]}>
          <sphereGeometry args={[0.25, 12, 12]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.45} />
        </mesh>
        <mesh position={[0.56, 0.2, 0.25]} rotation={[0, Math.PI / 2, 0]}>
          <cylinderGeometry args={[0.45, 0.45, 0.08, 18]} />
          <meshBasicMaterial color="#ef4444" toneMapped={false} />
        </mesh>
        <mesh position={[0.58, 0.2, 0.25]} rotation={[0, Math.PI / 2, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.1, 16]} />
          <meshBasicMaterial color="#60a5fa" toneMapped={false} />
        </mesh>
        <mesh position={[-0.2, -0.66, 0]}>
          <boxGeometry args={[0.26, 0.65, 0.28]} />
          <meshStandardMaterial color="#1e3a8a" />
        </mesh>
        <mesh position={[0.2, -0.66, 0]}>
          <boxGeometry args={[0.26, 0.65, 0.28]} />
          <meshStandardMaterial color="#1e3a8a" />
        </mesh>
      </group>
    </group>
  );
}
