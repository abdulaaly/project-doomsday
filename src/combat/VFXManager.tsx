import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { subscribeDamageNumber, subscribeVfx } from './combatEvents';
import { inputState } from '../input/inputState';
import type { DamageNumberEvent, VfxSpawnEvent } from '../types/game';

const BURST_POOL_SIZE = 24;
const RING_POOL_SIZE = 16;
const BEAM_POOL_SIZE = 10;
const LIGHTNING_POOL_SIZE = 10;
const LIGHTNING_SEGMENTS = 6;
const CRACKLE_POOL_SIZE = 32;
const SHARD_POOL_SIZE = 28;
const DAMAGE_POOL_SIZE = 16;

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
  spin: number;
  color: THREE.Color;
}

interface BeamSlot {
  active: boolean;
  age: number;
  duration: number;
  origin: [number, number, number];
  target: [number, number, number];
  radius: number;
  color: THREE.Color;
}

interface LightningSlot {
  active: boolean;
  age: number;
  duration: number;
  origin: [number, number, number];
  target: [number, number, number];
  thickness: number;
  seed: number;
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

interface ShardSlot {
  active: boolean;
  age: number;
  duration: number;
  pos: [number, number, number];
  vel: [number, number, number];
  rot: [number, number, number];
  angVel: [number, number, number];
  scale: number;
  color: THREE.Color;
}

interface DamageNumberSlot {
  active: boolean;
  age: number;
  duration: number;
  pos: [number, number, number];
  velY: number;
  baseScale: number;
  isCrit: boolean;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  texture: THREE.CanvasTexture;
}

// Pre-allocated scratch math objects (zero per-frame heap allocations)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _perp1 = new THREE.Vector3();
const _perp2 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(1, 0, 0);
const _quat = new THREE.Quaternion();
const _whiteColor = new THREE.Color('#ffffff');
const _lPts: THREE.Vector3[] = Array.from(
  { length: LIGHTNING_SEGMENTS + 1 },
  () => new THREE.Vector3()
);

function drawDamageCanvas(slot: DamageNumberSlot, event: DamageNumberEvent): void {
  const { canvas, ctx } = slot;
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const rounded = Math.max(1, Math.round(event.amount));
  const label = event.isCrit ? `${rounded}!` : `${rounded}`;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (event.isShield) {
    ctx.font = '700 24px "Rajdhani", "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#030712';
    ctx.strokeText('SHIELD', w * 0.5, h * 0.24);
    ctx.fillStyle = '#86efac';
    ctx.fillText('SHIELD', w * 0.5, h * 0.24);
  } else if (event.isCrit) {
    ctx.font = '800 22px "Rajdhani", "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#030712';
    ctx.strokeText('CRIT', w * 0.5, h * 0.22);
    ctx.fillStyle = '#fde047';
    ctx.fillText('CRIT', w * 0.5, h * 0.22);
  }

  const fontSize = event.isCrit ? 62 : event.isShield ? 50 : 48;
  ctx.font = `italic 900 ${fontSize}px "Rajdhani", "Arial Black", Impact, sans-serif`;

  const yPos = event.isShield || event.isCrit ? h * 0.62 : h * 0.52;
  ctx.shadowColor = event.isShield ? '#22c55e' : event.color;
  ctx.shadowBlur = event.isCrit ? 14 : 8;
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#05080b';
  ctx.strokeText(label, w * 0.5, yPos);

  ctx.shadowBlur = 0;
  ctx.fillStyle = event.isCrit ? '#fef08a' : event.isShield ? '#4ade80' : event.color || '#ffffff';
  ctx.fillText(label, w * 0.5, yPos);

  slot.texture.needsUpdate = true;
}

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
      spin: 2.5,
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
      color: new THREE.Color('#ffffff'),
    }))
  );
  const lightningSlots = useRef<LightningSlot[]>(
    Array.from({ length: LIGHTNING_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.34,
      origin: [0, 0, 0],
      target: [0, 0, -1],
      thickness: 0.14,
      seed: 0,
      color: new THREE.Color('#38bdf8'),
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
  const shardSlots = useRef<ShardSlot[]>(
    Array.from({ length: SHARD_POOL_SIZE }, () => ({
      active: false,
      age: 0,
      duration: 0.65,
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      rot: [0, 0, 0],
      angVel: [0, 0, 0],
      scale: 1,
      color: new THREE.Color('#4ade80'),
    }))
  );

  const damageSlots = useMemo<DamageNumberSlot[]>(() => {
    return Array.from({ length: DAMAGE_POOL_SIZE }, () => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      return {
        active: false,
        age: 0,
        duration: 0.85,
        pos: [0, -100, 0] as [number, number, number],
        velY: 3.4,
        baseScale: 1.5,
        isCrit: false,
        canvas,
        ctx,
        texture,
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      for (let i = 0; i < damageSlots.length; i++) {
        damageSlots[i].texture.dispose();
      }
    };
  }, [damageSlots]);

  const cursors = useRef({
    burst: 0,
    ring: 0,
    beam: 0,
    lightning: 0,
    crackle: 0,
    shard: 0,
    damage: 0,
  });

  const burstRefs = useRef<(THREE.Group | null)[]>([]);
  const burstCoreMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const burstShellMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const ringRefs = useRef<(THREE.Group | null)[]>([]);
  const ringInnerMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const ringOuterMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const ringFilaments = useRef<(THREE.Mesh | null)[]>([]);
  const ringFilamentMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const beamRefs = useRef<(THREE.Mesh | null)[]>([]);
  const lightningGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const lightningSegRefs = useRef<(THREE.Mesh | null)[][]>(
    Array.from({ length: LIGHTNING_POOL_SIZE }, () => Array(LIGHTNING_SEGMENTS).fill(null))
  );

  const crackleRefs = useRef<(THREE.Group | null)[]>([]);
  const crackleCoreMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const crackleHaloMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);

  const shardRefs = useRef<(THREE.Mesh | null)[]>([]);
  const damageSpriteRefs = useRef<(THREE.Sprite | null)[]>([]);

  const burstIndices = useMemo(() => Array.from({ length: BURST_POOL_SIZE }, (_, i) => i), []);
  const ringIndices = useMemo(() => Array.from({ length: RING_POOL_SIZE }, (_, i) => i), []);
  const beamIndices = useMemo(() => Array.from({ length: BEAM_POOL_SIZE }, (_, i) => i), []);
  const lightningIndices = useMemo(() => Array.from({ length: LIGHTNING_POOL_SIZE }, (_, i) => i), []);
  const lightningSegIndices = useMemo(
    () => Array.from({ length: LIGHTNING_SEGMENTS }, (_, i) => i),
    []
  );
  const crackleIndices = useMemo(() => Array.from({ length: CRACKLE_POOL_SIZE }, (_, i) => i), []);
  const shardIndices = useMemo(() => Array.from({ length: SHARD_POOL_SIZE }, (_, i) => i), []);
  const damageIndices = useMemo(() => Array.from({ length: DAMAGE_POOL_SIZE }, (_, i) => i), []);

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
      slot.spin = (idx % 2 === 0 ? 1 : -1) * 3.5;
      slot.color.set(color);
    };

    const spawnBeam = (
      origin: [number, number, number],
      target: [number, number, number],
      radius: number,
      duration: number,
      color: string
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
      slot.color.set(color);
    };

    const spawnLightning = (
      origin: [number, number, number],
      target: [number, number, number],
      thickness: number,
      duration: number,
      color: string
    ) => {
      const idx = cursors.current.lightning;
      cursors.current.lightning = (idx + 1) % LIGHTNING_POOL_SIZE;
      const slot = lightningSlots.current[idx];
      slot.active = true;
      slot.age = 0;
      slot.duration = Math.max(0.1, duration);
      slot.origin[0] = origin[0];
      slot.origin[1] = origin[1];
      slot.origin[2] = origin[2];
      slot.target[0] = target[0];
      slot.target[1] = target[1];
      slot.target[2] = target[2];
      slot.thickness = thickness;
      slot.seed = Math.random() * 100;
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
        slot.duration = Math.max(0.14, duration * (0.8 + Math.random() * 0.4));
        slot.pos[0] = origin[0];
        slot.pos[1] = origin[1];
        slot.pos[2] = origin[2];
        slot.vel[0] = Math.cos(theta) * s;
        slot.vel[1] = up * s * 0.65;
        slot.vel[2] = Math.sin(theta) * s;
        slot.scale = scale * (0.7 + Math.random() * 0.6);
        slot.spin = 7 + Math.random() * 10;
        slot.color.set(color);
      }
    };

    const spawnShards = (
      origin: [number, number, number],
      count: number,
      speed: number,
      scale: number,
      duration: number,
      color: string
    ) => {
      for (let i = 0; i < count; i++) {
        const idx = cursors.current.shard;
        cursors.current.shard = (idx + 1) % SHARD_POOL_SIZE;
        const slot = shardSlots.current[idx];
        const theta = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const elev = 0.3 + Math.random() * 0.8;
        const s = speed * (0.6 + Math.random() * 0.7);
        slot.active = true;
        slot.age = 0;
        slot.duration = Math.max(0.25, duration * (0.75 + Math.random() * 0.5));
        slot.pos[0] = origin[0] + Math.cos(theta) * 0.4;
        slot.pos[1] = origin[1] + Math.random() * 0.4;
        slot.pos[2] = origin[2] + Math.sin(theta) * 0.4;
        slot.vel[0] = Math.cos(theta) * s;
        slot.vel[1] = elev * s * 0.75;
        slot.vel[2] = Math.sin(theta) * s;
        slot.rot[0] = Math.random() * Math.PI;
        slot.rot[1] = Math.random() * Math.PI;
        slot.rot[2] = Math.random() * Math.PI;
        slot.angVel[0] = (Math.random() - 0.5) * 18;
        slot.angVel[1] = (Math.random() - 0.5) * 18;
        slot.angVel[2] = (Math.random() - 0.5) * 18;
        slot.scale = scale * (0.65 + Math.random() * 0.65);
        slot.color.set(color);
      }
    };

    const handleVfxEvent = (event: VfxSpawnEvent) => {
      if (event.shake && event.shake > 0) {
        inputState.cameraTrauma = Math.min(1.5, inputState.cameraTrauma + event.shake);
      }

      const scale = event.scale ?? 1;
      const origin = event.origin;

      switch (event.kind) {
        case 'burst': {
          const dur = event.duration ?? 0.35;
          spawnBurst(origin, scale * 1.3, dur, event.color);
          spawnRing(origin, scale * 1.65, dur * 1.15, event.color);
          spawnCrackles(origin, 4, 7 * Math.max(0.8, scale * 0.5), scale * 0.85, dur, event.color);
          if (scale >= 1.5) {
            spawnShards(origin, 6, 9, scale * 0.65, dur * 1.35, event.color);
          }
          break;
        }
        case 'ring': {
          const dur = event.duration ?? 0.48;
          spawnRing(origin, scale * 1.85, dur, event.color);
          spawnRing(origin, scale * 1.35, dur * 0.78, event.color, 0.14, -0.1);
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
          spawnBeam(origin, target, Math.max(0.16, 0.38 * scale), dur, event.color);
          spawnBurst(target, scale * 0.9, Math.min(0.28, dur), event.color);
          spawnRing(target, scale * 1.25, dur * 0.95, event.color, 0.4, 0.25);
          spawnCrackles(target, 4, 6.5, scale * 0.8, 0.32, event.color);
          break;
        }
        case 'lightning': {
          const dur = event.duration ?? 0.36;
          const start: [number, number, number] = event.target
            ? origin
            : [origin[0], origin[1] + 18, origin[2]];
          const end: [number, number, number] = event.target ?? origin;
          spawnLightning(start, end, Math.max(0.1, 0.16 * scale), dur, event.color);
          spawnLightning(
            [start[0] + (Math.random() - 0.5) * 1.8, start[1], start[2] + (Math.random() - 0.5) * 1.8],
            end,
            Math.max(0.06, 0.09 * scale),
            dur * 0.88,
            '#e0f2fe'
          );
          spawnRing(end, scale * 1.55, dur * 1.15, event.color);
          spawnBurst(end, scale * 0.95, dur * 0.85, event.color);
          spawnCrackles(end, 6, 9.5, scale * 0.9, 0.42, event.color);
          break;
        }
        case 'crackle': {
          const dur = event.duration ?? 0.42;
          spawnBurst(origin, scale * 0.9, dur * 0.75, event.color);
          spawnCrackles(origin, 7, 8.5 * Math.max(0.7, scale * 0.5), scale, dur, event.color);
          break;
        }
        case 'shield-break': {
          const dur = event.duration ?? 0.62;
          spawnBurst(origin, scale * 1.45, dur * 0.85, event.color);
          spawnRing(origin, scale * 2.15, dur, event.color, 0.14, -0.1);
          spawnRing(origin, scale * 2.9, dur * 1.18, event.color, -0.22, 0.16);
          spawnCrackles(origin, 8, 12, scale * 1.15, dur, event.color);
          spawnShards(origin, 10, 12.5, scale * 0.9, dur * 1.1, event.color);
          break;
        }
      }
    };

    const handleDamageNumber = (event: DamageNumberEvent) => {
      const idx = cursors.current.damage;
      cursors.current.damage = (idx + 1) % DAMAGE_POOL_SIZE;
      const slot = damageSlots[idx];
      slot.active = true;
      slot.age = 0;
      slot.duration = event.isCrit ? 0.98 : 0.82;
      slot.pos[0] = event.position[0] + (Math.random() - 0.5) * 0.9;
      slot.pos[1] = event.position[1] + 0.35 + Math.random() * 0.25;
      slot.pos[2] = event.position[2] + (Math.random() - 0.5) * 0.9;
      slot.velY = event.isCrit ? 4.4 : 3.4;
      slot.baseScale = event.isCrit ? 2.15 : event.isShield ? 1.85 : 1.65;
      slot.isCrit = Boolean(event.isCrit);
      drawDamageCanvas(slot, event);
    };

    const unsubVfx = subscribeVfx(handleVfxEvent);
    const unsubDmg = subscribeDamageNumber(handleDamageNumber);
    return () => {
      unsubVfx();
      unsubDmg();
    };
  }, [damageSlots]);

  useFrame((_state, delta) => {
    const dt = Math.min(delta, 0.05);

    // 1. Pooled layered burst spheres
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const slot = burstSlots.current[i];
      const grp = burstRefs.current[i];
      if (!grp) continue;
      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        grp.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      const easeOut = 1 - (1 - t) * (1 - t);
      const s = Math.max(0.05, slot.maxScale * (0.25 + easeOut * 0.95));
      grp.visible = true;
      grp.position.set(slot.origin[0], slot.origin[1], slot.origin[2]);
      grp.scale.setScalar(s);
      grp.rotation.y += dt * 4.5;

      const coreMat = burstCoreMats.current[i];
      if (coreMat) {
        coreMat.color.copy(slot.color);
        coreMat.opacity = (1 - t) * 0.72;
      }
      const shellMat = burstShellMats.current[i];
      if (shellMat) {
        shellMat.color.copy(slot.color).lerp(_whiteColor, 0.35);
        shellMat.opacity = (1 - t * t) * 0.55;
      }
    }

    // 2. Pooled multi-layered shockwave rings
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const slot = ringSlots.current[i];
      const grp = ringRefs.current[i];
      if (!grp) continue;
      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        grp.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const s = Math.max(0.1, slot.maxScale * (0.18 + easeOut * 0.95));
      grp.visible = true;
      grp.position.set(slot.origin[0], slot.origin[1] + 0.08, slot.origin[2]);
      grp.rotation.set(-Math.PI / 2 + slot.tiltX, 0, slot.tiltZ);
      grp.scale.set(s, s, 1);

      const alpha = (1 - t) * 0.9;
      const innerMat = ringInnerMats.current[i];
      if (innerMat) {
        innerMat.color.copy(slot.color);
        innerMat.opacity = alpha * 0.85;
      }
      const outerMat = ringOuterMats.current[i];
      if (outerMat) {
        outerMat.color.copy(slot.color);
        outerMat.opacity = alpha;
      }
      const fil = ringFilaments.current[i];
      if (fil) {
        fil.rotation.z += slot.spin * dt;
        const fs = 0.85 + t * 0.35;
        fil.scale.set(fs, fs, 1);
      }
      const filMat = ringFilamentMats.current[i];
      if (filMat) {
        filMat.color.set('#ffffff');
        filMat.opacity = (1 - t) * 0.55;
      }
    }

    // 3. Pooled smooth beams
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

      _quat.setFromUnitVectors(_up, _dir);
      const rad = Math.max(0.05, slot.radius * (1 - t * 0.35));

      mesh.visible = true;
      mesh.position.copy(_mid);
      mesh.quaternion.copy(_quat);
      mesh.scale.set(rad, length, rad);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t * 0.85) * 0.92;
    }

    // 4. Pooled jagged 6-segment 3D lightning arcs
    for (let i = 0; i < LIGHTNING_POOL_SIZE; i++) {
      const slot = lightningSlots.current[i];
      const grp = lightningGroupRefs.current[i];
      if (!grp) continue;
      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        grp.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      grp.visible = true;

      _vecA.set(slot.origin[0], slot.origin[1], slot.origin[2]);
      _vecB.set(slot.target[0], slot.target[1], slot.target[2]);
      _dir.subVectors(_vecB, _vecA);
      const totalLen = Math.max(0.25, _dir.length());
      _dir.divideScalar(totalLen);

      // Build orthonormal basis around bolt axis
      const refAxis = Math.abs(_dir.y) > 0.9 ? _altUp : _up;
      _perp1.crossVectors(_dir, refAxis).normalize();
      _perp2.crossVectors(_dir, _perp1).normalize();

      const amp = Math.min(1.25, totalLen * 0.085);
      const flick = Math.floor(slot.age * 38);

      for (let k = 0; k <= LIGHTNING_SEGMENTS; k++) {
        const frac = k / LIGHTNING_SEGMENTS;
        _lPts[k].lerpVectors(_vecA, _vecB, frac);
        if (k > 0 && k < LIGHTNING_SEGMENTS) {
          const j1 = Math.sin(slot.seed + k * 7.3 + flick * 3.7);
          const j2 = Math.cos(slot.seed * 1.4 + k * 5.9 - flick * 4.3);
          _lPts[k].addScaledVector(_perp1, j1 * amp);
          _lPts[k].addScaledVector(_perp2, j2 * amp);
        }
      }

      const segMeshes = lightningSegRefs.current[i];
      const fade = 1 - t * 0.85;
      for (let s = 0; s < LIGHTNING_SEGMENTS; s++) {
        const mesh = segMeshes[s];
        if (!mesh) continue;
        _dir.subVectors(_lPts[s + 1], _lPts[s]);
        const segLen = Math.max(0.05, _dir.length());
        _dir.divideScalar(segLen);
        _mid.addVectors(_lPts[s], _lPts[s + 1]).multiplyScalar(0.5);
        _quat.setFromUnitVectors(_up, _dir);

        const taper = 1 - (s / LIGHTNING_SEGMENTS) * 0.45;
        const rad = Math.max(0.03, slot.thickness * taper * (0.75 + (1 - t) * 0.45));
        mesh.position.copy(_mid);
        mesh.quaternion.copy(_quat);
        mesh.scale.set(rad, segLen * 1.04, rad);

        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.copy(slot.color);
        mat.opacity = fade;
      }
    }

    // 5. Pooled Kirby-crackle plasma sparks
    for (let i = 0; i < CRACKLE_POOL_SIZE; i++) {
      const slot = crackleSlots.current[i];
      const grp = crackleRefs.current[i];
      if (!grp) continue;
      if (!slot.active) {
        if (grp.visible) grp.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        grp.visible = false;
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
      grp.visible = true;
      grp.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      grp.rotation.x += slot.spin * dt;
      grp.rotation.y += slot.spin * 0.8 * dt;
      grp.scale.setScalar(s);

      const coreMat = crackleCoreMats.current[i];
      if (coreMat) {
        coreMat.color.copy(slot.color);
        coreMat.opacity = (1 - t) * 0.96;
      }
      const haloMat = crackleHaloMats.current[i];
      if (haloMat) {
        haloMat.opacity = (1 - t) * 0.85;
      }
    }

    // 6. Pooled shield-shatter crystal shards
    for (let i = 0; i < SHARD_POOL_SIZE; i++) {
      const slot = shardSlots.current[i];
      const mesh = shardRefs.current[i];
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
      slot.vel[1] -= 16 * dt;
      if (slot.pos[1] < 0.12) {
        slot.pos[1] = 0.12;
        slot.vel[1] = Math.abs(slot.vel[1]) * 0.35;
        slot.vel[0] *= 0.7;
        slot.vel[2] *= 0.7;
      }
      slot.rot[0] += slot.angVel[0] * dt;
      slot.rot[1] += slot.angVel[1] * dt;
      slot.rot[2] += slot.angVel[2] * dt;

      const s = Math.max(0.05, slot.scale * (1 - Math.pow(t, 2.2)));
      mesh.visible = true;
      mesh.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      mesh.rotation.set(slot.rot[0], slot.rot[1], slot.rot[2]);
      mesh.scale.set(s * 0.55, s * 1.5, s * 0.55);

      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = (1 - t) * 0.92;
    }

    // 7. Pooled floating damage numbers (16 Sprite billboards)
    for (let i = 0; i < DAMAGE_POOL_SIZE; i++) {
      const slot = damageSlots[i];
      const sprite = damageSpriteRefs.current[i];
      if (!sprite) continue;
      if (!slot.active) {
        if (sprite.visible) sprite.visible = false;
        continue;
      }
      slot.age += dt;
      if (slot.age >= slot.duration) {
        slot.active = false;
        sprite.visible = false;
        continue;
      }
      const t = slot.age / slot.duration;
      slot.pos[1] += slot.velY * dt;
      slot.velY *= Math.exp(-3.4 * dt);

      // Scale-pop curve: rapid punch in first 15%, settle, then slight shrink on fade
      let popFactor: number;
      if (t < 0.14) {
        const k = t / 0.14;
        popFactor = 0.45 + (slot.isCrit ? 0.95 : 0.7) * k;
      } else if (t < 0.35) {
        const k = (t - 0.14) / 0.21;
        popFactor = (slot.isCrit ? 1.4 : 1.15) - (slot.isCrit ? 0.35 : 0.2) * k;
      } else {
        popFactor = (slot.isCrit ? 1.05 : 0.95) * (1 - (t - 0.35) * 0.28);
      }

      const alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

      sprite.visible = true;
      sprite.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      sprite.scale.set(slot.baseScale * popFactor * 2, slot.baseScale * popFactor, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = alpha;
    }
  });

  return (
    <group name="vfx-manager">
      {/* 1. Layered Bursts */}
      {burstIndices.map((idx) => (
        <group
          key={`burst-${idx}`}
          ref={(el) => {
            burstRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh>
            <icosahedronGeometry args={[0.72, 1]} />
            <meshBasicMaterial
              ref={(el) => {
                burstCoreMats.current[idx] = el;
              }}
              transparent
              opacity={0.75}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh>
            <icosahedronGeometry args={[1.05, 1]} />
            <meshBasicMaterial
              ref={(el) => {
                burstShellMats.current[idx] = el;
              }}
              wireframe
              transparent
              opacity={0.55}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* 2. Multi-Layered Shockwave Rings */}
      {ringIndices.map((idx) => (
        <group
          key={`ring-${idx}`}
          ref={(el) => {
            ringRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh>
            <ringGeometry args={[0.56, 0.86, 32]} />
            <meshBasicMaterial
              ref={(el) => {
                ringInnerMats.current[idx] = el;
              }}
              side={THREE.DoubleSide}
              transparent
              opacity={0.85}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh>
            <torusGeometry args={[0.9, 0.055, 8, 32]} />
            <meshBasicMaterial
              ref={(el) => {
                ringOuterMats.current[idx] = el;
              }}
              transparent
              opacity={0.9}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh
            ref={(el) => {
              ringFilaments.current[idx] = el;
            }}
          >
            <ringGeometry args={[0.95, 1.02, 12]} />
            <meshBasicMaterial
              ref={(el) => {
                ringFilamentMats.current[idx] = el;
              }}
              side={THREE.DoubleSide}
              transparent
              opacity={0.55}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* 3. Smooth Beams */}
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

      {/* 4. Jagged 6-Segment 3D Lightning Arcs */}
      {lightningIndices.map((idx) => (
        <group
          key={`lightning-${idx}`}
          ref={(el) => {
            lightningGroupRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          {lightningSegIndices.map((seg) => (
            <mesh
              key={`lseg-${idx}-${seg}`}
              ref={(el) => {
                lightningSegRefs.current[idx][seg] = el;
              }}
            >
              <cylinderGeometry args={[1, 0.85, 1, 6, 1, false]} />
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
      ))}

      {/* 5. Kirby-Crackle Plasma Sparks (bright core + contrasting rim) */}
      {crackleIndices.map((idx) => (
        <group
          key={`crackle-${idx}`}
          ref={(el) => {
            crackleRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <mesh>
            <octahedronGeometry args={[0.24, 0]} />
            <meshBasicMaterial
              ref={(el) => {
                crackleCoreMats.current[idx] = el;
              }}
              transparent
              opacity={0.95}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 4, Math.PI / 4, 0]}>
            <torusGeometry args={[0.31, 0.055, 6, 12]} />
            <meshBasicMaterial
              ref={(el) => {
                crackleHaloMats.current[idx] = el;
              }}
              color="#05080b"
              transparent
              opacity={0.85}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* 6. Shield-Shatter Crystal Shards */}
      {shardIndices.map((idx) => (
        <mesh
          key={`shard-${idx}`}
          ref={(el) => {
            shardRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
        >
          <octahedronGeometry args={[0.32, 0]} />
          <meshBasicMaterial
            transparent
            opacity={0.92}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* 7. Fixed-Size Pool of 16 Floating Damage Numbers */}
      {damageIndices.map((idx) => (
        <sprite
          key={`dmg-${idx}`}
          ref={(el) => {
            damageSpriteRefs.current[idx] = el;
          }}
          visible={false}
          frustumCulled={false}
          renderOrder={999}
        >
          <spriteMaterial
            map={damageSlots[idx].texture}
            transparent
            depthWrite={false}
            depthTest={false}
            toneMapped={false}
          />
        </sprite>
      ))}
    </group>
  );
}
