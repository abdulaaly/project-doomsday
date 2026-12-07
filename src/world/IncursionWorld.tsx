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

// Four stitched-domain border seams separating Central Plaza & the 4 Battleworld domains
const STITCH_SEAMS: Array<{
  points: [number, number][];
  colorA: THREE.Color;
  colorB: THREE.Color;
}> = [
  {
    // NE: Latveria Citadel <-> Shattered Rift
    points: [
      [15, -45],
      [34, -36],
      [48, -20],
      [56, -4],
    ],
    colorA: new THREE.Color('#10b981'),
    colorB: new THREE.Color('#c084fc'),
  },
  {
    // NW: Latveria Citadel <-> City Ruins
    points: [
      [-15, -45],
      [-34, -36],
      [-48, -20],
      [-54, -4],
    ],
    colorA: new THREE.Color('#10b981'),
    colorB: new THREE.Color('#ef4444'),
  },
  {
    // SE: Shattered Rift <-> Convergence Altar
    points: [
      [56, 22],
      [46, 40],
      [30, 52],
      [14, 58],
    ],
    colorA: new THREE.Color('#a855f7'),
    colorB: new THREE.Color('#38bdf8'),
  },
  {
    // SW: City Ruins <-> Convergence Altar
    points: [
      [-54, 24],
      [-44, 42],
      [-28, 52],
      [-14, 58],
    ],
    colorA: new THREE.Color('#ef4444'),
    colorB: new THREE.Color('#38bdf8'),
  },
];

function createBattleworldGroundMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.78,
    metalness: 0.22,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    mat.userData.shader = shader;

    shader.vertexShader =
      'varying vec3 vBwWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vBwWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader =
      `uniform float uTime;
       varying vec3 vBwWorldPos;
       float bwHash21(vec2 p) {
         p = fract(p * vec2(123.34, 456.21));
         p += dot(p, p + 45.32);
         return fract(p.x * p.y);
       }
       float bwNoise(vec2 p) {
         vec2 i = floor(p);
         vec2 f = fract(p);
         f = f * f * (3.0 - 2.0 * f);
         float a = bwHash21(i);
         float b = bwHash21(i + vec2(1.0, 0.0));
         float c = bwHash21(i + vec2(0.0, 1.0));
         float d = bwHash21(i + vec2(1.0, 1.0));
         return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
       }
       void bwDomainWeights(vec2 xz, out float wLat, out float wRift, out float wRuins, out float wAltar, out float wPlaza) {
         wPlaza = 1.0 - smoothstep(26.0, 44.0, length(xz));
         wLat   = smoothstep(-32.0, -56.0, xz.y) * (1.0 - wPlaza);
         wAltar = smoothstep(34.0, 58.0, xz.y) * (1.0 - wPlaza);
         wRift  = smoothstep(32.0, 56.0, xz.x) * (1.0 - wPlaza) * (1.0 - wLat * 0.5);
         wRuins = smoothstep(-32.0, -56.0, xz.x) * (1.0 - wPlaza) * (1.0 - wLat * 0.5);
       }\n` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 xz = vBwWorldPos.xz;
           float wLat, wRift, wRuins, wAltar, wPlaza;
           bwDomainWeights(xz, wLat, wRift, wRuins, wAltar, wPlaza);

           // Stone flagstone grid (4m slabs + 1m scorched marble sub-lines)
           vec2 gBig = abs(fract(xz * 0.25) - 0.5);
           float mortarBig = 1.0 - smoothstep(0.02, 0.055, min(gBig.x, gBig.y));
           vec2 gSub = abs(fract(xz * 1.0) - 0.5);
           float mortarSub = 1.0 - smoothstep(0.015, 0.04, min(gSub.x, gSub.y));

           // Basalt fracture veins
           float n1 = bwNoise(xz * 0.14);
           float n2 = bwNoise(xz * 0.45 + vec2(4.2, 9.1));
           float crack = 1.0 - smoothstep(0.0, 0.065, abs(n1 - 0.5) + abs(n2 - 0.5) * 0.35);

           // Domain base palettes
           vec3 cBase   = vec3(0.035, 0.048, 0.075);
           vec3 cPlaza  = vec3(0.045, 0.062, 0.095);
           vec3 cLat    = vec3(0.022, 0.062, 0.052);
           vec3 cRift   = vec3(0.068, 0.032, 0.125);
           vec3 cRuins  = vec3(0.065, 0.060, 0.065);
           vec3 cAltar  = vec3(0.032, 0.055, 0.115);

           vec3 zoneCol = cBase;
           zoneCol = mix(zoneCol, cLat, wLat);
           zoneCol = mix(zoneCol, cRift, wRift);
           zoneCol = mix(zoneCol, cRuins, wRuins);
           zoneCol = mix(zoneCol, cAltar, wAltar);
           zoneCol = mix(zoneCol, cPlaza, wPlaza);

           // Marble veining & basalt grit modulation
           zoneCol *= 0.82 + 0.36 * n2;
           zoneCol *= 1.0 - mortarBig * 0.42 - mortarSub * 0.16;
           zoneCol = mix(zoneCol, zoneCol * 0.45, crack * 0.65);

           diffuseColor.rgb = zoneCol;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           vec2 rXz = vBwWorldPos.xz;
           float rN1 = bwNoise(rXz * 0.14);
           float rN2 = bwNoise(rXz * 0.45 + vec2(4.2, 9.1));
           float rCrack = 1.0 - smoothstep(0.0, 0.065, abs(rN1 - 0.5) + abs(rN2 - 0.5) * 0.35);
           float rPlaza = 1.0 - smoothstep(26.0, 44.0, length(rXz));
           // Polished marble plaza vs rough cracked outer basalt
           float stoneRough = mix(0.86, 0.48, rPlaza * 0.75 + (1.0 - rN2) * 0.25);
           roughnessFactor = clamp(mix(stoneRough, 0.96, rCrack * 0.7), 0.36, 0.96);`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
           vec2 eXz = vBwWorldPos.xz;
           float eLat, eRift, eRuins, eAltar, ePlaza;
           bwDomainWeights(eXz, eLat, eRift, eRuins, eAltar, ePlaza);

           vec2 eGrid = abs(fract(eXz * 0.25) - 0.5);
           float eLine = 1.0 - smoothstep(0.008, 0.028, min(eGrid.x, eGrid.y));
           float eN1 = bwNoise(eXz * 0.14);
           float eN2 = bwNoise(eXz * 0.45 + vec2(4.2, 9.1));
           float eCrack = 1.0 - smoothstep(0.0, 0.045, abs(eN1 - 0.5) + abs(eN2 - 0.5) * 0.35);

           float pulse = 0.65 + 0.35 * sin(uTime * 1.6 + length(eXz) * 0.08);
           vec3 seamCol = eLat * vec3(0.05, 0.75, 0.42)
                        + eRift * vec3(0.68, 0.25, 0.95)
                        + eRuins * vec3(0.85, 0.20, 0.18)
                        + eAltar * vec3(0.18, 0.65, 0.98)
                        + ePlaza * vec3(0.12, 0.65, 0.85);
           totalEmissiveRadiance += seamCol * (eCrack * 0.42 + eLine * 0.08) * pulse;`
        );
  };

  mat.customProgramCacheKey = () => 'battleworld-ground-v2';
  return mat;
}

function createSkyDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position + vec3(1e-5));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir + vec3(1e-5));
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);

        vec3 horizon = vec3(0.028, 0.045, 0.095);
        vec3 zenith  = vec3(0.012, 0.016, 0.042);
        vec3 col = mix(horizon, zenith, pow(max(0.0001, h), 0.72));

        // Cosmic incursion nebula ribbon sweeping across north sky
        float band = sin(d.x * 4.2 + d.y * 3.1 + uTime * 0.04) * cos(d.z * 3.5 - d.y * 2.4);
        float northFocus = smoothstep(-0.2, 0.85, -d.z) * smoothstep(0.02, 0.65, d.y);
        vec3 nebulaCol = mix(vec3(0.05, 0.38, 0.28), vec3(0.32, 0.12, 0.48), 0.5 + 0.5 * band);
        col += nebulaCol * max(0.0, band) * northFocus * 0.34;

        // Collision backlight bloom in upper north sky
        vec3 tearDir = normalize(vec3(0.0, 0.58, -0.81));
        float tearDot = clamp(dot(d, tearDir), 0.0, 1.0);
        col += vec3(0.08, 0.52, 0.48) * pow(max(0.0001, tearDot), 6.0) * 0.48;
        col += vec3(0.45, 0.22, 0.65) * pow(max(0.0001, tearDot), 14.0) * 0.42;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createPlanetShaderMaterial(options: {
  oceanColor: THREE.Color;
  landColor: THREE.Color;
  cityColor: THREE.Color;
  rimColor: THREE.Color;
  crackColor: THREE.Color;
  seed: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOcean: { value: options.oceanColor },
      uLand: { value: options.landColor },
      uCity: { value: options.cityColor },
      uRim: { value: options.rimColor },
      uCrack: { value: options.crackColor },
      uSeed: { value: options.seed },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vLocalPos = normalize(position + vec3(1e-5));
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal + vec3(1e-5));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime, uSeed;
      uniform vec3 uOcean, uLand, uCity, uRim, uCrack;
      varying vec3 vLocalPos;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 p = vLocalPos * 3.4 + vec3(uSeed * 2.1);
        float cont = noise3(p) * 0.65 + noise3(p * 2.3) * 0.35;
        float landMask = smoothstep(0.47, 0.54, cont);

        vec3 base = mix(uOcean, uLand, landMask);

        // Swirling cloud wisps
        float clouds = noise3(vLocalPos * 4.5 + vec3(uTime * 0.04, 0.0, -uTime * 0.03));
        base = mix(base, vec3(0.75, 0.85, 0.95), smoothstep(0.58, 0.82, clouds) * 0.35);

        // Night-side city-light clusters on continents
        float cityN = noise3(vLocalPos * 14.0 + vec3(uSeed));
        float cityLights = landMask * smoothstep(0.68, 0.82, cityN) * (1.0 - smoothstep(0.6, 0.78, clouds));
        base += uCity * cityLights * 1.15;

        // Molten incursion fracture veins across crust
        float f1 = noise3(vLocalPos * 5.2 + vec3(1.7));
        float crack = 1.0 - smoothstep(0.0, 0.055, abs(f1 - 0.5));
        base += uCrack * crack * (0.75 + 0.25 * sin(uTime * 2.5 + vLocalPos.y * 6.0));

        // Subtle spherical key lighting + Fresnel atmospheric rim
        vec3 n = normalize(vNormalV + vec3(1e-5));
        vec3 v = normalize(vViewPos + vec3(1e-5));
        float ndotl = max(0.18, dot(n, normalize(vec3(0.4, 0.55, 0.7))));
        float fres = pow(max(0.0001, 1.0 - clamp(dot(n, v), 0.0, 1.0)), 2.6);

        vec3 col = base * ndotl + uRim * fres * 1.35;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createIncursionTearMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float a = atan(p.y, p.x + 1e-6);
        float arcs = abs(sin(a * 9.0 + uTime * 3.2 + sin(r * 14.0 - uTime * 4.0)));
        float bolt = smoothstep(0.86, 0.99, arcs) * smoothstep(0.15, 0.5, r) * (1.0 - smoothstep(0.7, 1.0, r));

        float ring = smoothstep(0.11, 0.0, abs(r - (0.58 + 0.04 * sin(a * 5.0 - uTime * 2.5))));
        float core = exp(-r * r * 5.5) * 0.45;

        vec3 cEmerald = vec3(0.08, 0.95, 0.55);
        vec3 cCyan    = vec3(0.22, 0.74, 0.98);
        vec3 cViolet  = vec3(0.75, 0.40, 0.98);
        vec3 col = mix(cEmerald, cCyan, 0.5 + 0.5 * sin(a * 3.0 + uTime));
        col = mix(col, cViolet, smoothstep(0.55, 0.92, r));

        float alpha = clamp((ring * 0.85 + bolt * 1.1 + core) * (1.0 - smoothstep(0.85, 1.0, r)), 0.0, 1.0);
        gl_FragColor = vec4(col * 1.55, alpha);
      }
    `,
  });
}

function createSeamEnergyMaterial(colorA: THREE.Color, colorB: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColorA: { value: colorA },
      uColorB: { value: colorB },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColorA, uColorB;
      varying vec2 vUv;

      void main() {
        // Soft vertical and end fade so rift seam blends cleanly into ground
        float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float heightFade = (1.0 - smoothstep(0.08, 1.0, vUv.y)) * smoothstep(0.0, 0.08, vUv.y);
        float wisp = 0.55 + 0.45 * sin(vUv.x * 26.0 - uTime * 3.8 + sin(vUv.y * 8.0 + uTime * 2.0));
        float groundCore = exp(-vUv.y * vUv.y * 22.0);

        vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vUv.x * 9.0 + uTime * 0.8));
        float intensity = (heightFade * wisp * 0.65 + groundCore * 1.15) * endFade;
        gl_FragColor = vec4(col * 1.5, clamp(intensity, 0.0, 0.95));
      }
    `,
  });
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
  const ridgeMeshRef = useRef<THREE.InstancedMesh>(null);
  const moonMeshRef = useRef<THREE.InstancedMesh>(null);

  const groundMaterial = useMemo(() => createBattleworldGroundMaterial(), []);
  const skyDomeMaterial = useMemo(() => createSkyDomeMaterial(), []);
  const earth616Mat = useMemo(
    () =>
      createPlanetShaderMaterial({
        oceanColor: new THREE.Color('#072942'),
        landColor: new THREE.Color('#0f6b58'),
        cityColor: new THREE.Color('#fde047'),
        rimColor: new THREE.Color('#38bdf8'),
        crackColor: new THREE.Color('#10b981'),
        seed: 3.1,
      }),
    []
  );
  const incursionEarthMat = useMemo(
    () =>
      createPlanetShaderMaterial({
        oceanColor: new THREE.Color('#240b4c'),
        landColor: new THREE.Color('#6b1721'),
        cityColor: new THREE.Color('#fb923c'),
        rimColor: new THREE.Color('#f43f5e'),
        crackColor: new THREE.Color('#c084fc'),
        seed: 11.7,
      }),
    []
  );
  const tearMaterial = useMemo(() => createIncursionTearMaterial(), []);
  const seamMaterials = useMemo(
    () => STITCH_SEAMS.map((s) => createSeamEnergyMaterial(s.colorA, s.colorB)),
    []
  );

  // Build curved ribbon geometries for each stitched-domain border
  const seamSegments = useMemo(() => {
    const ribbonGeoms: THREE.BufferGeometry[] = [];
    const ridgeTransforms: Array<{ pos: [number, number, number]; rotY: number; scale: [number, number, number] }> = [];

    STITCH_SEAMS.forEach((seam) => {
      const curvePts = seam.points.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const curve = new THREE.CatmullRomCurve3(curvePts);
      const steps = 20;
      const curtainHeight = 2.1;

      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const pt = curve.getPoint(u);
        positions.push(pt.x, 0.04, pt.z);
        positions.push(pt.x, curtainHeight, pt.z);
        uvs.push(u, 0);
        uvs.push(u, 1);

        if (i < steps) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2);
          indices.push(base + 1, base + 3, base + 2);
        }

        // Flanking obsidian ridge slabs every 2 steps
        if (i % 2 === 1 && i < steps) {
          const tangent = curve.getTangent(u);
          const normalX = -tangent.z;
          const normalZ = tangent.x;
          const yaw = Math.atan2(tangent.x, tangent.z);
          for (const side of [-1, 1]) {
            const offset = 1.15 + ((i * 7) % 5) * 0.14;
            const px = pt.x + normalX * side * offset;
            const pz = pt.z + normalZ * side * offset;
            // Keep cardinal causeways completely unobstructed
            if (Math.abs(px) < 11 || Math.abs(pz - 8) < 11) continue;
            ridgeTransforms.push({
              pos: [px, 0.35, pz],
              rotY: yaw + side * 0.35,
              scale: [0.65, 0.85 + (i % 3) * 0.35, 1.65],
            });
          }
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      ribbonGeoms.push(geom);
    });

    return { ribbonGeoms, ridgeTransforms };
  }, []);

  // Deterministic rock, debris & shattered moon fragments
  const rockData = useMemo(() => {
    const list: Array<{ pos: [number, number, number]; scale: number; rotY: number }> = [];
    for (let i = 0; i < 44; i += 1) {
      const angle = (i / 44) * Math.PI * 2;
      const radius = 52 + ((i * 19) % 86);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      // Keep north castle stairs & citadel courtyard clear
      if (Math.abs(x) < 22 && z < -68 && z > -130) continue;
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

  const moonFragments = useMemo(() => {
    const list: Array<{ angle: number; radius: number; yOffset: number; scale: number; speed: number }> = [];
    for (let i = 0; i < 28; i += 1) {
      list.push({
        angle: (i / 28) * Math.PI * 2,
        radius: 36 + ((i * 13) % 24),
        yOffset: ((i % 7) - 3) * 4.5,
        scale: 1.1 + ((i * 5) % 6) * 0.55,
        speed: 0.04 + (i % 5) * 0.012,
      });
    }
    return list;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    return () => {
      groundMaterial.dispose();
      skyDomeMaterial.dispose();
      earth616Mat.dispose();
      incursionEarthMat.dispose();
      tearMaterial.dispose();
      seamMaterials.forEach((m) => m.dispose());
      seamSegments.ribbonGeoms.forEach((g) => g.dispose());
    };
  }, [
    groundMaterial,
    skyDomeMaterial,
    earth616Mat,
    incursionEarthMat,
    tearMaterial,
    seamMaterials,
    seamSegments,
  ]);

  // Populate static instanced pillars, rocks & stitched obsidian border ridges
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

    if (ridgeMeshRef.current) {
      seamSegments.ridgeTransforms.forEach((r, idx) => {
        dummy.position.set(r.pos[0], r.pos[1], r.pos[2]);
        dummy.rotation.set(0.22 * (idx % 2 === 0 ? 1 : -1), r.rotY, 0.18);
        dummy.scale.set(r.scale[0], r.scale[1], r.scale[2]);
        dummy.updateMatrix();
        ridgeMeshRef.current?.setMatrixAt(idx, dummy.matrix);
      });
      ridgeMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [dummy, rockData, seamSegments]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;

    if (groundMaterial.userData.shader) {
      groundMaterial.userData.shader.uniforms.uTime.value = t;
    }
    skyDomeMaterial.uniforms.uTime.value = t;
    earth616Mat.uniforms.uTime.value = t;
    incursionEarthMat.uniforms.uTime.value = t;
    tearMaterial.uniforms.uTime.value = t;
    seamMaterials.forEach((m) => {
      m.uniforms.uTime.value = t;
    });

    if (earthARef.current) {
      earthARef.current.rotation.y = t * 0.016;
    }
    if (earthBRef.current) {
      earthBRef.current.rotation.y = -t * 0.02;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.14;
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

    if (moonMeshRef.current) {
      for (let i = 0; i < moonFragments.length; i += 1) {
        const mf = moonFragments[i];
        const a = mf.angle + t * mf.speed;
        const x = Math.cos(a) * mf.radius;
        const z = -164 + Math.sin(a) * (mf.radius * 0.45);
        const y = 128 + mf.yOffset + Math.sin(a * 2.0) * 5.0;
        dummy.position.set(x, y, z);
        dummy.rotation.set(t * 0.18 + i, t * 0.24 + i, i * 0.5);
        dummy.scale.set(mf.scale * 1.25, mf.scale * 0.8, mf.scale);
        dummy.updateMatrix();
        moonMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      moonMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  const wallHeight = 40;
  const wallCenterY = wallHeight / 2 - 2;
  const wallOffset = WORLD_HALF_EXTENT + 2;

  return (
    <group name="incursion-world">
      <color attach="background" args={['#050711']} />
      <fog attach="fog" args={['#070b18', 78, 255]} />

      {/* 8GB RAM Guardrail Lighting: ambient + hemisphere + ONE shadow directional + non-shadow rim/fill lights */}
      <ambientLight intensity={0.44} color="#cbd5e1" />
      <hemisphereLight args={['#7dd3fc', '#1e293b', 0.85]} />
      <directionalLight
        position={[65, 95, 45]}
        intensity={1.4}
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
      <directionalLight
        position={[-48, 42, -135]}
        intensity={0.82}
        color="#34d399"
        castShadow={false}
      />
      <directionalLight
        position={[-35, 36, 95]}
        intensity={0.62}
        color="#93c5fd"
        castShadow={false}
      />

      {/* Procedural Cosmic Incursion Sky Dome */}
      <mesh material={skyDomeMaterial} frustumCulled={false}>
        <sphereGeometry args={[380, 32, 18]} />
      </mesh>

      {/* Lightweight starfield */}
      <Stars
        radius={185}
        depth={45}
        count={quality === 'high' ? 1100 : 450}
        factor={4}
        saturation={0.35}
        fade
        speed={0.35}
      />

      {/* Colliding Earths Skybox with Procedural Continents, City Lights & Shattered Moon */}
      <group name="colliding-earths">
        <mesh ref={earthARef} position={[-28, 124, -162]} material={earth616Mat}>
          <sphereGeometry args={[37, 28, 20]} />
        </mesh>

        <mesh ref={earthBRef} position={[27, 132, -169]} material={incursionEarthMat}>
          <sphereGeometry args={[35, 28, 20]} />
        </mesh>

        {/* Crackling Emerald-Blue Incursion Tear at Collision Plane */}
        <group position={[0, 128, -164]} rotation={[0.42, 0.22, -0.32]}>
          <mesh material={tearMaterial}>
            <planeGeometry args={[86, 86]} />
          </mesh>
          <mesh ref={ringRef}>
            <torusGeometry args={[29, 1.25, 10, 48]} />
            <meshBasicMaterial
              color="#10b981"
              transparent
              opacity={0.85}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>

        {/* Shattered Moon Fragments */}
        <instancedMesh
          ref={moonMeshRef}
          args={[undefined, undefined, moonFragments.length]}
          frustumCulled={false}
        >
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#334155" roughness={0.88} metalness={0.18} />
        </instancedMesh>
      </group>

      {/* Continuous 320m x 320m Ground Plane with Procedural Multi-Zone Shader (top at y = 0) */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, -1, 0]} receiveShadow={castShadow} material={groundMaterial}>
          <boxGeometry args={[320, 2, 320]} />
        </mesh>
      </RigidBody>

      {/* Perimeter Boundary Colliders at ±150m */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[156, wallHeight / 2, 2]} position={[0, wallCenterY, -wallOffset]} />
        <CuboidCollider args={[156, wallHeight / 2, 2]} position={[0, wallCenterY, wallOffset]} />
        <CuboidCollider args={[2, wallHeight / 2, 156]} position={[-wallOffset, wallCenterY, 0]} />
        <CuboidCollider args={[2, wallHeight / 2, 156]} position={[wallOffset, wallCenterY, 0]} />
      </RigidBody>

      {/* Glowing Perimeter Incursion Boundary Strips */}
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

      {/* Stitched-Domain Borders: Glowing Multiverse Energy Curtains & Fractured Obsidian Ridges */}
      <group name="stitched-domain-borders">
        {seamSegments.ribbonGeoms.map((geom, idx) => (
          <mesh key={idx} geometry={geom} material={seamMaterials[idx]} />
        ))}
        <instancedMesh
          ref={ridgeMeshRef}
          args={[undefined, undefined, seamSegments.ridgeTransforms.length]}
          receiveShadow={castShadow}
        >
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#232c3f" roughness={0.65} metalness={0.28} />
        </instancedMesh>
      </group>

      {/* Zone 1 (Center): Central Plaza [0, 0, 0] & Cardinal Causeways */}
      <group position={[0, 0.02, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[22, 36]} />
          <meshStandardMaterial color="#182336" roughness={0.58} metalness={0.32} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[12.5, 13.4, 36]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.65} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
          <ringGeometry args={[20.5, 21.4, 36]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.5} />
        </mesh>

        {/* Cardinal Zone Causeways with Glowing Side Trim Curbs */}
        <mesh position={[0, 0.01, -55]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 68]} />
          <meshStandardMaterial color="#19253a" roughness={0.64} metalness={0.24} />
        </mesh>
        {[-4.9, 4.9].map((xTrim, idx) => (
          <mesh key={`n-trim-${idx}`} position={[xTrim, 0.03, -55]}>
            <boxGeometry args={[0.18, 0.06, 68]} />
            <meshStandardMaterial color="#065f46" emissive="#10b981" emissiveIntensity={1.1} />
          </mesh>
        ))}

        <mesh position={[0, 0.01, 52]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10, 60]} />
          <meshStandardMaterial color="#1a253a" roughness={0.64} metalness={0.24} />
        </mesh>
        {[-4.9, 4.9].map((xTrim, idx) => (
          <mesh key={`s-trim-${idx}`} position={[xTrim, 0.03, 52]}>
            <boxGeometry args={[0.18, 0.06, 60]} />
            <meshStandardMaterial color="#0c4a6e" emissive="#38bdf8" emissiveIntensity={1.0} />
          </mesh>
        ))}

        <mesh position={[48, 0.01, 6]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[56, 8]} />
          <meshStandardMaterial color="#1f1938" roughness={0.68} metalness={0.22} />
        </mesh>
        {[2.1, 9.9].map((zTrim, idx) => (
          <mesh key={`e-trim-${idx}`} position={[48, 0.03, zTrim]}>
            <boxGeometry args={[56, 0.06, 0.16]} />
            <meshStandardMaterial color="#581c87" emissive="#c084fc" emissiveIntensity={1.0} />
          </mesh>
        ))}

        <mesh position={[-44, 0.01, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[48, 8]} />
          <meshStandardMaterial color="#23232c" roughness={0.74} metalness={0.2} />
        </mesh>
        {[6.1, 13.9].map((zTrim, idx) => (
          <mesh key={`w-trim-${idx}`} position={[-44, 0.03, zTrim]}>
            <boxGeometry args={[48, 0.06, 0.16]} />
            <meshStandardMaterial color="#7f1d1d" emissive="#ef4444" emissiveIntensity={0.95} />
          </mesh>
        ))}
      </group>

      {/* Zone 2 (East): Multiverse Rift [95, 0, 10] + 3 Crystal-Rooted Floating Platforms */}
      <group name="multiverse-rift">
        <mesh position={[95, 0.03, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[20, 28]} />
          <meshBasicMaterial color="#581c87" transparent opacity={0.45} />
        </mesh>
        <mesh position={[95, 0.04, 10]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[16, 17.5, 28]} />
          <meshBasicMaterial color="#c084fc" transparent opacity={0.78} />
        </mesh>

        {RIFT_PLATFORMS.map((plat, idx) => (
          <group key={idx}>
            <RigidBody type="fixed" colliders="cuboid">
              <mesh position={plat.pos} castShadow={castShadow} receiveShadow={castShadow}>
                <boxGeometry args={plat.size} />
                <meshStandardMaterial
                  color={plat.color}
                  emissive={plat.emissive}
                  emissiveIntensity={0.48}
                  roughness={0.35}
                  metalness={0.62}
                />
              </mesh>
            </RigidBody>
            {/* Inverted crystal root under each floating platform */}
            <mesh
              position={[plat.pos[0], plat.pos[1] - 1.5, plat.pos[2]]}
              rotation={[Math.PI, 0, 0]}
            >
              <coneGeometry args={[plat.size[0] * 0.38, 2.3, 6]} />
              <meshStandardMaterial
                color="#2e1065"
                emissive={plat.emissive}
                emissiveIntensity={0.75}
                roughness={0.3}
                metalness={0.55}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Zone 3 (West): Incursion City Ruins [-85, 0, 20] */}
      <group name="city-ruins">
        <mesh position={[-85, 0.02, 20]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[46, 46]} />
          <meshStandardMaterial color="#18181b" roughness={0.9} />
        </mesh>
        <mesh position={[-85, 0.03, 20]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[17, 18.2, 24]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.58} />
        </mesh>

        {CITY_RUIN_BLOCKS.map((blk, idx) => (
          <group key={idx}>
            <RigidBody type="fixed" colliders="cuboid">
              <mesh position={blk.pos} castShadow={castShadow} receiveShadow={castShadow}>
                <boxGeometry args={blk.size} />
                <meshStandardMaterial color={blk.color} roughness={0.85} metalness={0.28} />
              </mesh>
            </RigidBody>
            {/* Scorched crimson architectural trim cap */}
            <mesh position={[blk.pos[0], blk.pos[1] + blk.size[1] * 0.5 + 0.06, blk.pos[2]]}>
              <boxGeometry args={[blk.size[0] * 0.96, 0.12, blk.size[2] * 0.96]} />
              <meshStandardMaterial
                color="#1f2937"
                emissive="#ef4444"
                emissiveIntensity={0.45}
                roughness={0.5}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* Zone 4 (South): Convergence Altar [0, 0, 95] */}
      <group name="convergence-altar">
        <mesh position={[0, 0.02, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[21, 32]} />
          <meshStandardMaterial color="#0c1528" roughness={0.58} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.04, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[12, 13.2, 32]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.82} />
        </mesh>
        <mesh position={[0, 0.04, 95]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[19, 20.2, 32]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.58} />
        </mesh>

        {ALTAR_PEDESTALS.map((pos, idx) => (
          <RigidBody key={idx} type="fixed" colliders="cuboid">
            <mesh position={pos} castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[3.2, 2.2, 3.2]} />
              <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.55} />
            </mesh>
          </RigidBody>
        ))}
      </group>

      {/* Instanced Octagonal Ruined Pillars */}
      <instancedMesh
        ref={pillarMeshRef}
        args={[undefined, undefined, PILLAR_INSTANCES.length]}
        castShadow={castShadow}
        receiveShadow={castShadow}
      >
        <cylinderGeometry args={[0.62, 0.88, 1, 8]} />
        <meshStandardMaterial color="#2e3b52" roughness={0.65} metalness={0.28} />
      </instancedMesh>

      {/* Instanced Jagged Rocks */}
      <instancedMesh
        ref={rockMeshRef}
        args={[undefined, undefined, rockData.length]}
        receiveShadow={castShadow}
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#273142" roughness={0.86} metalness={0.18} />
      </instancedMesh>

      {/* Instanced Floating Debris Shards */}
      <instancedMesh ref={debrisMeshRef} args={[undefined, undefined, debrisData.length]}>
        <octahedronGeometry args={[0.8, 0]} />
        <meshStandardMaterial
          color="#312e81"
          emissive="#6366f1"
          emissiveIntensity={0.85}
          roughness={0.32}
          metalness={0.65}
        />
      </instancedMesh>

      {/* Northern Doom Castle & Arcane Nexus Mission Pylons */}
      <DoomCastle />
      <MissionMarkers />
    </group>
  );
}
