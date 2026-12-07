import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { subscribeVfx } from './combatEvents';
import { inputState } from '../input/inputState';
import type { VfxSpawnEvent } from '../types/game';

const BURST_POOL_SIZE = 24;
const RING_POOL_SIZE = 16;
const BEAM_POOL_SIZE = 12;
const CRACKLE_POOL_SIZE = 24;

interface BurstSlot {
  active: boolean;
  age: number;
  duration: number;
  origin: [number, number, number];
  maxScale: number;
  color: THREE.Color;
}

interface RingSlot {
  active: boolean;
  age: number;
  duration: number;
  origin: [number, number, number];
  maxScale: number;
  tiltX: number;
  tiltZ: number;
  color: THREE.Color;
}

interface BeamSlot {
  active: boolean;
  age: number;
  duration: number;
  origin: [number, number, number];
  target: [number, number, number];
  radius: number;
  isLightning: boolean;
  color: THREE.Color;
}

interface CrackleSlot {
  active: boolean;
  age: number;
  duration: number;
  pos: [number, number, number];
  vel: [number, number, number];
  scale: number;
  spin: number;
  color: THREE.Color;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

export function VFXManager() {
  const burstSlots = useRef<BurstSlot[]>(
    Array.from({ length: BURST_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.35,
      origin: [0, 0, 0],
      maxScale: 1,
      color: new THREE.Color('#ffffff'),
    }))
  );
  const ringSlots = useRef<RingSlot[]>(
    Array.from({ length: RING_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.45,
      origin: [0, 0, 0],
      maxScale: 1,
      tiltX: 0,
      tiltZ: 0,
      color: new THREE.Color('#ffffff'),
    }))
  );
  const beamSlots = useRef<BeamSlot[]>(
    Array.from({ length: BEAM_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.32,
      origin: [0, 0, 0],
      target: [0, 0, -1],
      radius: 0.3,
      isLightning: false,
      color: new THREE.Color('#ffffff'),
    }))
  );
  const crackleSlots = useRef<CrackleSlot[]>(
    Array.from({ length: CRACKLE_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.45,
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      scale: 1,
      spin: 8,
      color: new THREE.Color('#ffffff'),
    }))
  );

  const cursors = useRef({ burst: 0, ring: 0, beam: 0, crackle: 0 });

  const burstRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);
  const beamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const crackleRefs = useRef<(THREE.Mesh | null)[]>([]);

  const burstIndices = useMemo(() => Array.from({ length: BURST_POOL_SIZE }, (_, i) => i), []);
  const ringIndices = useMemo(() => Array.from({ length: RING_POOL_SIZE }, (_, i) => i), []);
  const beamIndices = useMemo(() => Array.from({ length: BEAM_POOL_SIZE }, (_, i) => i), []);
  const crackleIndices = useMemo(() => Array.from({ length: CRACKLE_POOL_SIZE }, (_, i) => i), []);

  useEffect(() => {
    const spawnBurst = (
      origin: [number, number, number],
      maxScale: number,
      duration: number,
      color: string
    ) => {
      const idx = cursors.current.burst;
      cursors.current.burst = (idx + 1) % BURST_POOL_SIZE;
      const slot = burstSlots.current[idx];
      slot.active = true;
      slot.age = 0;
      slot.duration = Math.max(0.08, duration);
      slot.origin[0] = origin[0];
      slot.origin[1] = origin[1];
      slot.origin[2] = origin[2];
      slot.maxScale = maxScale;
      slot.color.set(color);
    };

    const spawnRing = (
      origin: [number, number, number],
      maxScale: number,
      duration: number,
      color: string,
      tiltX = 0,
      tiltZ = 0
    ) => {
      const idx = cursors.current.ring;
      cursors.current.ring = (idx + 1) % RING_POOL_SIZE;
      const slot = ringSlots.current[idx];
      slot.active = true;
      slot.age = 0;
      slot.duration = Math.max(0.1, duration);
      slot.origin[0] = origin[0];
      slot.origin[1] = origin[1];
      slot.origin[2] = origin[2];
      slot.maxScale = maxScale;
      slot.tiltX = tiltX;
      slot.tiltZ = tiltZ;
      slot.color.set(color);
    };

    const spawnBeam = (
      origin: [number, number, number],
      target: [number, number, number],
      radius: number,
      duration: number,
      color: string,
      isLightning: boolean
    ) => {
      const idx = cursors.current.beam;
      cursors.current.beam = (idx + 1) % BEAM_POOL_SIZE;
      const slot = beamSlots.current[idx];
      slot.active = true;
      slot.age = 0;
      slot.duration = Math.max(0.08, duration);
      slot.origin[0] = origin[0];
      slot.origin[1] = origin[1];
      slot.origin[2] = origin[2];
      slot.target[0] = target[0];
      slot.target[1] = target[1];
      slot.target[2] = target[2];
      slot.radius = radius;
      slot.isLightning = isLightning;
      slot.color.set(color);
    };

    const spawnCrackles = (
      origin: [number, number, number],
      count: number,
      speed: number,
      scale: number,
      duration: number,
      color: string
    ) => {
      for (let i = 0; i < count; i++) {
        const idx = cursors.current.crackle;
        cursors.current.crackle = (idx + 1) % CRACKLE_POOL_SIZE;
        const slot = crackleSlots.current[idx];
        const theta = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
        const up = 0.25 + Math.random() * 0.75;
        const s = speed * (0.65 + Math.random() * 0.65);
        slot.active = true;
        slot.age = 0;
        slot.duration = Math.max(0.12, duration * (0.8 + Math.random() * 0.4));
        slot.pos[0] = origin[0];
        slot.pos[1] = origin[1];
        slot.pos[2] = origin[2];
        slot.vel[0] = Math.cos(theta) * s;
        slot.vel[1] = up * s * 0.65;
        slot.vel[2] = Math.sin(theta) * s;
        slot.scale = scale * (0.7 + Math.random() * 0.6);
        slot.spin = 6 + Math.random() * 10;
        slot.color.set(color);
      }
    };

    const handleEvent = (event: VfxSpawnEvent) => {
      if (event.shake && event.shake > 0) {
        inputState.cameraTrauma = Math.min(1.5, inputState.cameraTrauma + event.shake);
      }

      const scale = event.scale ?? 1;
      const origin = event.origin;

      switch (event.kind) {
        case 'burst': {
          const dur = event.duration ?? 0.35;
          spawnBurst(origin, scale * 1.3, dur, event.color);
          spawnRing(origin, scale * 1.6, dur * 1.15, event.color);
          spawnCrackles(origin, 4, 7 * Math.max(0.8, scale * 0.5), scale * 0.8, dur, event.color);
          break;
        }
        case 'ring': {
          const dur = event.duration ?? 0.48;
          spawnRing(origin, scale * 1.8, dur, event.color);
          spawnBurst(origin, scale * 0.65, dur * 0.65, event.color);
          break;
        }
        case 'beam': {
          const dur = event.duration ?? 0.32;
          const target: [number, number, number] = event.target ?? [
            origin[0],
            origin[1],
            origin[2] - 14,
          ];
          spawnBeam(origin, target, Math.max(0.16, 0.38 * scale), dur, event.color, false);
          spawnBurst(target, scale * 0.85, Math.min(0.28, dur), event.color);
          spawnCrackles(target, 3, 6, scale * 0.75, 0.32, event.color);
          break;
        }
        case 'lightning': {
          const dur = event.duration ?? 0.36;
          const start: [number, number, number] = event.target
            ? origin
            : [origin[0], origin[1] + 18, origin[2]];
          const end: [number, number, number] = event.target ?? origin;
          spawnBeam(start, end, Math.max(0.14, 0.28 * scale), dur, event.color, true);
          spawnRing(end, scale * 1.5, dur * 1.15, event.color);
          spawnBurst(end, scale * 0.9, dur * 0.85, event.color);
          spawnCrackles(end, 5, 9, scale * 0.85, 0.42, event.color);
          break;
        }
        case 'crackle': {
          const dur = event.duration ?? 0.42;
          spawnBurst(origin, scale * 0.9, dur * 0.75, event.color);
          spawnCrackles(origin, 6, 8 * Math.max(0.7, scale * 0.5), scale, dur, event.color);
          break;
        }
        case 'shield-break': {
          const dur = event.duration ?? 0.6;
          spawnBurst(origin, scale * 1.4, dur * 0.85, event.color);
          spawnRing(origin, scale * 2.1, dur, event.color, 0.12, -0.1);
          spawnRing(origin, scale * 2.8, dur * 1.15, event.color, -0.18, 0.14);
          spawnCrackles(origin, 8, 12, scale * 1.15, dur, event.color);
          break;
        }
      }
    };

    return subscribeVfx(handleEvent);
  }, []);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);

    // 1. Pooled burst spheres
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const slot = burstSlots.current[i];
      const mesh = burstRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        if (mesh.visible) mesh.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      const easeOut = 1 - (1 - t) * (1 - t);
      const s = Math.max(0.05, slot.maxScale * (0.25 + easeOut * 0.95));
      mesh.visible = true;
      mesh.position.set(slot.origin[0], slot.origin[1], slot.origin[2]);
      mesh.scale.setScalar(s);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t) * 0.82;
    }

    // 2. Pooled shockwave rings
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const slot = ringSlots.current[i];
      const mesh = ringRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        if (mesh.visible) mesh.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const s = Math.max(0.1, slot.maxScale * (0.18 + easeOut * 0.95));
      mesh.visible = true;
      mesh.position.set(slot.origin[0], slot.origin[1] + 0.08, slot.origin[2]);
      mesh.rotation.set(-Math.PI / 2 + slot.tiltX, 0, slot.tiltZ);
      mesh.scale.set(s, s, 1);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t) * 0.9;
    }

    // 3. Pooled beam & lightning cylinders
    for (let i = 0; i < BEAM_POOL_SIZE; i++) {
      const slot = beamSlots.current[i];
      const mesh = beamRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        if (mesh.visible) mesh.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      _vecA.set(slot.origin[0], slot.origin[1], slot.origin[2]);
      _vecB.set(slot.target[0], slot.target[1], slot.target[2]);
      _dir.subVectors(_vecB, _vecA);
      const length = Math.max(0.2, _dir.length());
      _dir.divideScalar(length);
      _mid.addVectors(_vecA, _vecB).multiplyScalar(0.5);

      if (slot.isLightning) {
        _mid.x += (Math.random() - 0.5) * 0.45;
        _mid.z += (Math.random() - 0.5) * 0.45;
      }

      _quat.setFromUnitVectors(_up, _dir);
      const pulse = slot.isLightning ? 0.65 + Math.random() * 0.75 : 1 - t * 0.35;
      const rad = Math.max(0.05, slot.radius * pulse);

      mesh.visible = true;
      mesh.position.copy(_mid);
      mesh.quaternion.copy(_quat);
      mesh.scale.set(rad, length, rad);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t * 0.85) * 0.92;
    }

    // 4. Pooled Kirby-crackle sparks
    for (let i = 0; i < CRACKLE_POOL_SIZE; i++) {
      const slot = crackleSlots.current[i];
      const mesh = crackleRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        if (mesh.visible) mesh.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      slot.pos[0] += slot.vel[0] * dt;
      slot.pos[1] += slot.vel[1] * dt;
      slot.pos[2] += slot.vel[2] * dt;
      slot.vel[1] -= 9.5 * dt;
      slot.vel[0] *= 0.96;
      slot.vel[2] *= 0.96;

      const s = Math.max(0.04, slot.scale * (1 - t * 0.75));
      mesh.visible = true;
      mesh.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      mesh.rotation.x += slot.spin * dt;
      mesh.rotation.y += slot.spin * 0.8 * dt;
      mesh.scale.setScalar(s);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t) * 0.95;
    }
  });

  return (
    <group name="vfx-manager">
      {burstIndices.map((idx) => (
        <mesh
          key={`burst-${idx}`}
          ref={(el) => {
            burstRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial
            transparent
            opacity={0.8}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}

      {ringIndices.map((idx) => (
        <mesh
          key={`ring-${idx}`}
          ref={(el) => {
            ringRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <ringGeometry args={[0.7, 1, 32]} />
          <meshBasicMaterial
            side={THREE.DoubleSide}
            transparent
            opacity={0.9}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}

      {beamIndices.map((idx) => (
        <mesh
          key={`beam-${idx}`}
          ref={(el) => {
            beamRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <cylinderGeometry args={[1, 1, 1, 10, 1, true]} />
          <meshBasicMaterial
            side={THREE.DoubleSide}
            transparent
            opacity={0.9}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}

      {crackleIndices.map((idx) => (
        <mesh
          key={`crackle-${idx}`}
          ref={(el) => {
            crackleRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <octahedronGeometry args={[0.26, 0]} />
          <meshBasicMaterial
            transparent
            opacity={0.95}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}
