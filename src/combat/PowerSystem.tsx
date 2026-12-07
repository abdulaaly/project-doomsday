import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CHARACTERS } from '../data/characters';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import {
  damageTargetsAlongRay,
  damageTargetsInSphere,
  emitSound,
  emitVfx,
  getTargetables,
} from './combatEvents';
import type { HeroId, PowerSlot, PowerSpec, SoundCue } from '../types/game';

const PROJECTILE_POOL_SIZE = 16;

type VisualStyle = 'hammer' | 'shield' | 'lance' | 'pulse' | 'rings' | 'crackle';

interface ProjectileSlot {
  active: boolean;
  age: number;
  maxAge: number;
  isBoomerang: boolean;
  returning: boolean;
  ricochetsLeft: number;
  distanceTraveled: number;
  maxRange: number;
  speed: number;
  damage: number;
  shieldBreakMultiplier: number;
  radius: number;
  style: VisualStyle;
  color: THREE.Color;
  pos: [number, number, number];
  vel: [number, number, number];
  hitIds: Set<string>;
}

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _targetVec = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mid = new THREE.Vector3();

function normalizeForward(out: [number, number, number]): [number, number, number] {
  const fx = inputState.playerForward[0];
  const fy = inputState.playerForward[1];
  const fz = inputState.playerForward[2];
  const len = Math.hypot(fx, fy, fz);
  if (len < 0.0001) {
    out[0] = 0;
    out[1] = 0;
    out[2] = -1;
  } else {
    out[0] = fx / len;
    out[1] = fy / len;
    out[2] = fz / len;
  }
  return out;
}

function getAimedDirection(
  origin: [number, number, number],
  forward: [number, number, number],
  maxRange: number
): [number, number, number] {
  const targets = getTargetables();
  let bestScore = -1;
  let bestDirX = forward[0];
  let bestDirY = forward[1];
  let bestDirZ = forward[2];

  const hLen = Math.hypot(forward[0], forward[2]) || 1;
  const hFx = forward[0] / hLen;
  const hFz = forward[2] / hLen;

  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const dx = t.position[0] - origin[0];
    const dy = t.position[1] - origin[1];
    const dz = t.position[2] - origin[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5 || dist > maxRange) continue;

    const hd = Math.hypot(dx, dz) || 1;
    const dot = (dx / hd) * hFx + (dz / hd) * hFz;
    if (dot >= 0.86) {
      const score = dot - dist * 0.004;
      if (score > bestScore) {
        bestScore = score;
        const inv = 1 / dist;
        bestDirX = dx * inv;
        bestDirY = dy * inv;
        bestDirZ = dz * inv;
      }
    }
  }

  return [bestDirX, bestDirY, bestDirZ];
}

function getSoundForHero(heroId: HeroId, kind: PowerSpec['kind']): SoundCue {
  if (heroId === 'thor') return kind === 'melee' ? 'melee-hit' : 'thunder';
  if (heroId === 'cap') return kind === 'melee' ? 'melee-hit' : 'shield-throw';
  if (heroId === 'magneto') return 'magnetic-pull';
  if (heroId === 'cyclops') return 'optic-beam';
  if (heroId === 'shangchi') return kind === 'melee' ? 'melee-hit' : 'rings-burst';
  return 'doom-magic';
}

function getProjectileStyle(powerId: string): VisualStyle {
  if (powerId === 'thor-throw') return 'hammer';
  if (powerId === 'cap-throw') return 'shield';
  if (powerId === 'mag-bolt') return 'lance';
  if (powerId === 'sc-whip') return 'rings';
  if (powerId === 'doom-bolt' || powerId === 'doom-crackle') return 'crackle';
  return 'pulse';
}

export function PowerSystem() {
  const pool = useRef<ProjectileSlot[]>(
    Array.from({ length: PROJECTILE_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      maxAge: 2.5,
      isBoomerang: false,
      returning: false,
      ricochetsLeft: 0,
      distanceTraveled: 0,
      maxRange: 24,
      speed: 32,
      damage: 20,
      shieldBreakMultiplier: 1,
      radius: 1.0,
      style: 'pulse',
      color: new THREE.Color('#ffffff'),
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      hitIds: new Set<string>(),
    }))
  );
  const cursor = useRef(0);
  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const coreRefs = useRef<(THREE.Mesh | null)[]>([]);
  const discRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);

  const shieldDomeRef = useRef<THREE.Mesh | null>(null);
  const shieldBuffTimer = useRef(0);
  const shieldBuffColor = useRef(new THREE.Color('#60a5fa'));

  const opticBeamRef = useRef<THREE.Mesh | null>(null);
  const opticBeamEnd = useRef<[number, number, number]>([0, 0, 0]);
  const opticBeamTimer = useRef(0);

  const slotIndices = useMemo(() => Array.from({ length: PROJECTILE_POOL_SIZE }, (_, i) => i), []);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useGameStore.getState();
    const { activeHero, cooldowns, screen, spendEnergy, triggerCooldown, characterWheelOpen } = store;

    const spawnProjectile = (
      origin: [number, number, number],
      dir: [number, number, number],
      spec: PowerSpec,
      speed: number,
      damageOverride?: number,
      yawOffset = 0
    ) => {
      const idx = cursor.current;
      cursor.current = (idx + 1) % PROJECTILE_POOL_SIZE;
      const slot = pool.current[idx];

      const cos = Math.cos(yawOffset);
      const sin = Math.sin(yawOffset);
      const vx = dir[0] * cos - dir[2] * sin;
      const vz = dir[0] * sin + dir[2] * cos;

      slot.active = true;
      slot.age = 0;
      slot.maxAge = spec.kind === 'boomerang' ? 3.2 : 1.6;
      slot.isBoomerang = spec.kind === 'boomerang';
      slot.returning = false;
      slot.ricochetsLeft = spec.id === 'cap-throw' ? 1 : 0;
      slot.distanceTraveled = 0;
      slot.maxRange = spec.range;
      slot.speed = speed;
      slot.damage = damageOverride ?? spec.damage;
      slot.shieldBreakMultiplier = spec.shieldBreakMultiplier;
      slot.radius = spec.kind === 'boomerang' ? 1.25 : 0.95;
      slot.style = getProjectileStyle(spec.id);
      slot.color.set(spec.color);
      slot.pos[0] = origin[0] + vx * 0.9;
      slot.pos[1] = origin[1];
      slot.pos[2] = origin[2] + vz * 0.9;
      slot.vel[0] = vx * speed;
      slot.vel[1] = dir[1] * speed;
      slot.vel[2] = vz * speed;
      slot.hitIds.clear();
    };

    const executePower = (slotName: PowerSlot) => {
      const hero = CHARACTERS[activeHero];
      const spec = hero.powers[slotName];
      if (cooldowns[slotName] > 0) return;
      if (!spendEnergy(spec.energyCost)) return;

      triggerCooldown(slotName, spec.cooldownSec);
      inputState.attackAnimTimer = Math.max(inputState.attackAnimTimer, 0.28);
      inputState.activeAnimState = 'attack';

      const px = inputState.playerWorldPos[0];
      const py = inputState.playerWorldPos[1];
      const pz = inputState.playerWorldPos[2];
      const origin: [number, number, number] = [px, py + 0.55, pz];
      const rawForward = normalizeForward([0, 0, -1]);
      const aimedDir = getAimedDirection(origin, rawForward, spec.range);
      const soundCue = getSoundForHero(activeHero, spec.kind);

      switch (spec.kind) {
        case 'melee': {
          const strikePos: [number, number, number] = [
            origin[0] + rawForward[0] * (spec.range * 0.52),
            origin[1],
            origin[2] + rawForward[2] * (spec.range * 0.52),
          ];
          const hits = damageTargetsInSphere(
            strikePos,
            spec.range * 0.68,
            spec.damage,
            spec.shieldBreakMultiplier,
            false
          );
          emitVfx({
            kind: activeHero === 'thor' && hits > 0 ? 'lightning' : 'burst',
            origin: strikePos,
            color: spec.color,
            scale: hits > 0 ? 1.35 : 0.85,
            duration: 0.28,
            shake: hits > 0 ? 0.24 : 0.06,
          });
          emitSound(hits > 0 && activeHero === 'thor' ? 'thunder' : soundCue);
          break;
        }

        case 'projectile': {
          if (spec.id === 'doom-crackle') {
            spawnProjectile(origin, aimedDir, spec, 34, Math.round(spec.damage * 0.5), -0.15);
            spawnProjectile(origin, aimedDir, spec, 36, Math.round(spec.damage * 0.55), 0);
            spawnProjectile(origin, aimedDir, spec, 34, Math.round(spec.damage * 0.5), 0.15);
          } else {
            spawnProjectile(origin, aimedDir, spec, 38);
          }
          emitVfx({
            kind: 'burst',
            origin: [
              origin[0] + aimedDir[0] * 1.0,
              origin[1],
              origin[2] + aimedDir[2] * 1.0,
            ],
            color: spec.color,
            scale: 0.55,
            duration: 0.2,
            shake: 0.08,
          });
          emitSound(soundCue);
          break;
        }

        case 'boomerang': {
          spawnProjectile(origin, aimedDir, spec, 30);
          emitVfx({
            kind: 'ring',
            origin,
            color: spec.color,
            scale: 0.9,
            duration: 0.25,
            shake: 0.1,
          });
          emitSound(soundCue);
          break;
        }

        case 'beam': {
          const isUlt = slotName === 'ultimate';
          const beamRad = isUlt ? 2.6 : 1.45;
          const { hitCount, endPoint } = damageTargetsAlongRay(
            origin,
            aimedDir,
            spec.range,
            beamRad,
            spec.damage,
            spec.shieldBreakMultiplier
          );
          opticBeamEnd.current[0] = endPoint[0];
          opticBeamEnd.current[1] = endPoint[1];
          opticBeamEnd.current[2] = endPoint[2];
          if (!isUlt) {
            opticBeamTimer.current = 0.42;
          }
          emitVfx({
            kind: 'beam',
            origin,
            target: endPoint,
            color: spec.color,
            scale: isUlt ? 1.35 : 0.6,
            duration: isUlt ? 0.72 : 0.4,
            shake: isUlt ? 0.65 : hitCount > 0 ? 0.18 : 0.08,
          });
          if (isUlt) {
            emitVfx({
              kind: 'ring',
              origin: endPoint,
              color: spec.color,
              scale: 2.2,
              duration: 0.55,
              shake: 0.2,
            });
          }
          emitSound('optic-beam');
          break;
        }

        case 'pull': {
          const hits = damageTargetsInSphere(
            origin,
            spec.range,
            spec.damage,
            spec.shieldBreakMultiplier,
            true
          );
          emitVfx({
            kind: 'ring',
            origin,
            color: spec.color,
            scale: 2.8,
            duration: 0.5,
            shake: hits > 0 ? 0.35 : 0.15,
          });
          emitVfx({
            kind: 'crackle',
            origin,
            color: spec.color,
            scale: 1.5,
            duration: 0.45,
          });
          emitSound('magnetic-pull');
          break;
        }

        case 'shield': {
          damageTargetsInSphere(origin, spec.range, spec.damage, spec.shieldBreakMultiplier, false);
          store.healPlayer(18);
          shieldBuffTimer.current = 1.25;
          shieldBuffColor.current.set(spec.color);
          emitVfx({
            kind: 'ring',
            origin,
            color: spec.color,
            scale: spec.range * 0.48,
            duration: 0.48,
            shake: 0.32,
          });
          emitVfx({
            kind: 'burst',
            origin,
            color: spec.color,
            scale: 1.4,
            duration: 0.38,
          });
          emitSound(soundCue);
          break;
        }

        case 'aoe': {
          damageTargetsInSphere(origin, spec.range, spec.damage, spec.shieldBreakMultiplier, false);
          const isLightning = activeHero === 'thor' || spec.id === 'doom-singularity';
          if (isLightning) {
            emitVfx({
              kind: 'lightning',
              origin,
              color: spec.color,
              scale: slotName === 'ultimate' ? 2.2 : 1.5,
              duration: 0.48,
              shake: slotName === 'ultimate' ? 0.72 : 0.4,
            });
          }
          emitVfx({
            kind: 'ring',
            origin,
            color: spec.color,
            scale: spec.range * 0.52,
            duration: 0.55,
            shake: slotName === 'ultimate' ? 0.55 : 0.3,
          });
          emitVfx({
            kind: 'crackle',
            origin,
            color: spec.color,
            scale: slotName === 'ultimate' ? 2.1 : 1.3,
            duration: 0.48,
          });
          emitSound(soundCue);
          break;
        }
      }
    };

    // Consume queued combat inputs when playing
    if (screen === 'playing' && !characterWheelOpen) {
      if (inputState.basicQueued) {
        inputState.basicQueued = false;
        executePower('basic');
      }
      if (inputState.power1Queued) {
        inputState.power1Queued = false;
        executePower('power1');
      } else if (inputState.beamHeld && activeHero === 'cyclops') {
        executePower('power1');
      }
      if (inputState.power2Queued) {
        inputState.power2Queued = false;
        executePower('power2');
      }
      if (inputState.ultimateQueued) {
        inputState.ultimateQueued = false;
        executePower('ultimate');
      }
    } else {
      inputState.basicQueued = false;
      inputState.power1Queued = false;
      inputState.power2Queued = false;
      inputState.ultimateQueued = false;
    }

    // Update continuous Cyclops optic beam mesh
    if (opticBeamRef.current) {
      if (
        screen === 'playing' &&
        activeHero === 'cyclops' &&
        (inputState.beamHeld || opticBeamTimer.current > 0)
      ) {
        opticBeamTimer.current = Math.max(0, opticBeamTimer.current - dt);
        if (inputState.beamHeld && store.energy > 1) {
          const forward = normalizeForward([0, 0, -1]);
          _origin.set(
            inputState.playerWorldPos[0],
            inputState.playerWorldPos[1] + 0.65,
            inputState.playerWorldPos[2]
          );
          const aimed = getAimedDirection(
            [_origin.x, _origin.y, _origin.z],
            forward,
            CHARACTERS.cyclops.powers.power1.range
          );
          _targetVec.set(
            _origin.x + aimed[0] * 30,
            _origin.y + aimed[1] * 30,
            _origin.z + aimed[2] * 30
          );
          if (opticBeamTimer.current > 0) {
            _targetVec.set(
              opticBeamEnd.current[0],
              opticBeamEnd.current[1],
              opticBeamEnd.current[2]
            );
          }
          _dir.subVectors(_targetVec, _origin);
          const len = Math.max(0.5, _dir.length());
          _dir.divideScalar(len);
          _mid.addVectors(_origin, _targetVec).multiplyScalar(0.5);
          _quat.setFromUnitVectors(_up, _dir);

          opticBeamRef.current.visible = true;
          opticBeamRef.current.position.copy(_mid);
          opticBeamRef.current.quaternion.copy(_quat);
          opticBeamRef.current.scale.set(0.24, len, 0.24);
        } else {
          opticBeamRef.current.visible = false;
        }
      } else {
        opticBeamTimer.current = 0;
        opticBeamRef.current.visible = false;
      }
    }

    // Update shield burst dome around player
    if (shieldDomeRef.current) {
      if (shieldBuffTimer.current > 0 && screen === 'playing') {
        shieldBuffTimer.current = Math.max(0, shieldBuffTimer.current - dt);
        const pulse = 1.65 + Math.sin(shieldBuffTimer.current * 14) * 0.08;
        shieldDomeRef.current.visible = true;
        shieldDomeRef.current.position.set(
          inputState.playerWorldPos[0],
          inputState.playerWorldPos[1] + 0.3,
          inputState.playerWorldPos[2]
        );
        shieldDomeRef.current.scale.setScalar(pulse);
        const mat = shieldDomeRef.current.material as THREE.MeshBasicMaterial;
        mat.color.copy(shieldBuffColor.current);
        mat.opacity = Math.min(0.36, shieldBuffTimer.current * 0.35);
      } else {
        shieldDomeRef.current.visible = false;
      }
    }

    // Update pooled projectiles & boomerangs
    const targets = getTargetables();
    const px = inputState.playerWorldPos[0];
    const py = inputState.playerWorldPos[1] + 0.5;
    const pz = inputState.playerWorldPos[2];

    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const slot = pool.current[i];
      const grp = groupRefs.current[i];
      if (!grp) continue;

      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }

      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        grp.visible = false;
        continue;
      }

      if (slot.isBoomerang && slot.returning) {
        const dx = px - slot.pos[0];
        const dy = py - slot.pos[1];
        const dz = pz - slot.pos[2];
        const distToPlayer = Math.hypot(dx, dy, dz);
        if (distToPlayer < 1.8) {
          slot.active = false;
          grp.visible = false;
          continue;
        }
        const inv = 1 / distToPlayer;
        const retSpeed = slot.speed * 1.15;
        slot.vel[0] = dx * inv * retSpeed;
        slot.vel[1] = dy * inv * retSpeed;
        slot.vel[2] = dz * inv * retSpeed;
      }

      const stepX = slot.vel[0] * dt;
      const stepY = slot.vel[1] * dt;
      const stepZ = slot.vel[2] * dt;
      slot.pos[0] += stepX;
      slot.pos[1] += stepY;
      slot.pos[2] += stepZ;
      slot.distanceTraveled += Math.hypot(stepX, stepY, stepZ);

      if (slot.isBoomerang && !slot.returning && slot.distanceTraveled >= slot.maxRange) {
        slot.returning = true;
        slot.hitIds.clear();
      } else if (!slot.isBoomerang && slot.distanceTraveled >= slot.maxRange) {
        slot.active = false;
        grp.visible = false;
        continue;
      }

      // Collision check against registered targetables
      let deactivated = false;
      for (let tIdx = 0; tIdx < targets.length; tIdx++) {
        const target = targets[tIdx];
        if (slot.hitIds.has(target.id)) continue;

        const dx = target.position[0] - slot.pos[0];
        const dy = target.position[1] - slot.pos[1];
        const dz = target.position[2] - slot.pos[2];
        const dist = Math.hypot(dx, dy, dz);
        if (dist <= slot.radius + target.radius) {
          const vLen = Math.hypot(slot.vel[0], slot.vel[2]) || 1;
          const knockDir: [number, number, number] = [
            slot.vel[0] / vLen,
            0.25,
            slot.vel[2] / vLen,
          ];
          target.applyDamage(slot.damage, slot.shieldBreakMultiplier, knockDir, false);
          slot.hitIds.add(target.id);

          const colHex = `#${slot.color.getHexString()}`;
          emitVfx({
            kind: slot.style === 'hammer' ? 'lightning' : slot.style === 'crackle' ? 'crackle' : 'burst',
            origin: [slot.pos[0], slot.pos[1], slot.pos[2]],
            color: colHex,
            scale: slot.isBoomerang ? 1.15 : 0.85,
            duration: 0.28,
            shake: slot.isBoomerang ? 0.22 : 0.12,
          });
          emitSound(slot.style === 'hammer' ? 'thunder' : 'melee-hit');

          if (slot.isBoomerang) {
            if (!slot.returning && slot.ricochetsLeft > 0) {
              // Ricochet toward nearest unhit target before recall
              let nextTarget: (typeof targets)[number] | null = null;
              let bestDist = 14;
              for (let j = 0; j < targets.length; j++) {
                const cand = targets[j];
                if (slot.hitIds.has(cand.id)) continue;
                const cd = Math.hypot(
                  cand.position[0] - slot.pos[0],
                  cand.position[1] - slot.pos[1],
                  cand.position[2] - slot.pos[2]
                );
                if (cd < bestDist) {
                  bestDist = cd;
                  nextTarget = cand;
                }
              }
              slot.ricochetsLeft -= 1;
              if (nextTarget) {
                const rdx = nextTarget.position[0] - slot.pos[0];
                const rdy = nextTarget.position[1] - slot.pos[1];
                const rdz = nextTarget.position[2] - slot.pos[2];
                const rInv = 1 / Math.max(0.1, Math.hypot(rdx, rdy, rdz));
                slot.vel[0] = rdx * rInv * slot.speed;
                slot.vel[1] = rdy * rInv * slot.speed;
                slot.vel[2] = rdz * rInv * slot.speed;
              } else {
                slot.returning = true;
                slot.hitIds.clear();
                slot.hitIds.add(target.id);
              }
            } else if (!slot.returning) {
              slot.returning = true;
              slot.hitIds.clear();
              slot.hitIds.add(target.id);
            }
          } else {
            slot.active = false;
            deactivated = true;
            break;
          }
        }
      }

      if (deactivated) {
        grp.visible = false;
        continue;
      }

      // Update pooled visual transforms
      grp.visible = true;
      grp.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);

      const core = coreRefs.current[i];
      const disc = discRefs.current[i];
      const ring = ringRefs.current[i];

      if (core && disc && ring) {
        const coreMat = core.material as THREE.MeshBasicMaterial;
        const discMat = disc.material as THREE.MeshBasicMaterial;
        const ringMat = ring.material as THREE.MeshBasicMaterial;
        coreMat.color.copy(slot.color);
        ringMat.color.copy(slot.color);

        if (slot.style === 'shield') {
          core.visible = false;
          disc.visible = true;
          ring.visible = true;
          discMat.color.set('#dc2626');
          grp.rotation.y += 18 * dt;
          grp.rotation.x = 0.15;
          disc.scale.set(0.68, 0.1, 0.68);
          ring.scale.setScalar(0.74);
          ring.rotation.set(Math.PI / 2, 0, 0);
        } else if (slot.style === 'rings') {
          core.visible = true;
          disc.visible = false;
          ring.visible = true;
          core.scale.setScalar(0.28);
          ring.scale.setScalar(0.85);
          grp.rotation.y += 22 * dt;
          grp.rotation.z += 12 * dt;
        } else if (slot.style === 'hammer') {
          core.visible = true;
          disc.visible = true;
          ring.visible = true;
          discMat.color.set('#94a3b8');
          core.scale.set(0.45, 0.45, 0.9);
          disc.scale.set(0.55, 0.35, 0.35);
          ring.scale.setScalar(0.75);
          grp.rotation.x += 16 * dt;
          grp.rotation.y += 14 * dt;
        } else {
          core.visible = true;
          disc.visible = false;
          ring.visible = slot.style === 'crackle';
          _dir.set(slot.vel[0], slot.vel[1], slot.vel[2]).normalize();
          _quat.setFromUnitVectors(_up, _dir);
          grp.quaternion.copy(_quat);
          core.scale.set(0.26, slot.style === 'lance' ? 1.15 : 0.72, 0.26);
          ring.scale.setScalar(0.52);
          ring.rotation.y += 14 * dt;
        }
      }
    }
  });

  return (
    <group name="power-system">
      {slotIndices.map((idx) => (
        <group
          key={`proj-${idx}`}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh
            ref={(el) => {
              coreRefs.current[idx] = el;
            }}
          >
            <octahedronGeometry args={[0.5, 1]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
          <mesh
            ref={(el) => {
              discRefs.current[idx] = el;
            }}
          >
            <cylinderGeometry args={[1, 1, 1, 20]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
          >
            <torusGeometry args={[0.75, 0.14, 8, 24]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
        </group>
      ))}

      <mesh ref={opticBeamRef} visible={false} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 12, 1, true]} />
        <meshBasicMaterial
          color="#ff3b3b"
          transparent
          opacity={0.9}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      <mesh ref={shieldDomeRef} visible={false} frustumCulled={false}>
        <icosahedronGeometry args={[1, 2]} />
        <meshBasicMaterial
          color="#60a5fa"
          wireframe
          transparent
          opacity={0.35}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
