import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { Component, Suspense, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import { getWorldModelPath, preloadManifest, useManifestVersion } from '../entities/AssetLoader';
import { useGameStore } from '../store/useGameStore';

interface PillarPos {
  x: number;
  z: number;
}

const HALL_ROW_Z = [-95, -103.5, -112, -120.5] as const;

const HALL_PILLARS: PillarPos[] = HALL_ROW_Z.flatMap((z) => [
  { x: -13.2, z },
  { x: 13.2, z },
]);

const SIDE_WINDOW_Z = [-99.25, -107.75, -116.25] as const;

const BRAZIER_SPOTS: Array<{ pos: [number, number, number]; scale: number }> = [
  { pos: [-5.75, 0, -89.0], scale: 1.0 },
  { pos: [5.75, 0, -89.0], scale: 1.0 },
  { pos: [-5.75, 1.5, -94.2], scale: 1.12 },
  { pos: [5.75, 1.5, -94.2], scale: 1.12 },
  { pos: [-8.6, 1.5, -112.0], scale: 0.95 },
  { pos: [8.6, 1.5, -112.0], scale: 0.95 },
];

const STAIR_COUNT = 8;
const STAIR_RISE = 1.5 / STAIR_COUNT;
const STAIR_RUN = 4.5 / STAIR_COUNT;
const RAMP_ANGLE = Math.atan2(1.5, 4.5);
const RAMP_LENGTH = Math.hypot(4.5, 1.5);

interface ThroneBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface ThroneBoundaryState {
  hasError: boolean;
}

class ThroneErrorBoundary extends Component<ThroneBoundaryProps, ThroneBoundaryState> {
  state: ThroneBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ThroneBoundaryState {
    return { hasError: true };
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function createLatverianBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep emerald velvet gradient
    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#042f2e');
    bg.addColorStop(0.5, '#065f46');
    bg.addColorStop(1, '#022c22');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 512);

    // Subtle vertical weave stripes
    ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
    for (let x = 16; x < 256; x += 24) {
      ctx.fillRect(x, 0, 6, 512);
    }

    // Gold border trim
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 232, 488);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 208, 464);

    // Geometric Latverian chevron heraldry
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(42, 340);
    ctx.lineTo(128, 420);
    ctx.lineTo(214, 340);
    ctx.stroke();

    // Central Octagonal Doom Crest
    ctx.save();
    ctx.translate(128, 195);
    ctx.fillStyle = '#090d16';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const r = 64;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing emerald inner diamond + Crown spikes
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(28, 0);
    ctx.lineTo(0, 38);
    ctx.lineTo(-28, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(-36, -54);
    ctx.lineTo(-20, -82);
    ctx.lineTo(-6, -60);
    ctx.lineTo(0, -90);
    ctx.lineTo(6, -60);
    ctx.lineTo(20, -82);
    ctx.lineTo(36, -54);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGothicArchGeometry(halfSpan: number, height: number, thickness: number): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.moveTo(-halfSpan, 0);
  outer.quadraticCurveTo(-halfSpan * 0.92, height * 0.65, 0, height);
  outer.quadraticCurveTo(halfSpan * 0.92, height * 0.65, halfSpan, 0);
  outer.lineTo(halfSpan - thickness, 0);
  outer.quadraticCurveTo(
    (halfSpan - thickness) * 0.88,
    (height - thickness * 1.15) * 0.65,
    0,
    height - thickness * 1.15
  );
  outer.quadraticCurveTo(
    -(halfSpan - thickness) * 0.88,
    (height - thickness * 1.15) * 0.65,
    -(halfSpan - thickness),
    0
  );
  outer.closePath();

  const geom = new THREE.ExtrudeGeometry(outer, {
    depth: 0.72,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.08,
    bevelThickness: 0.08,
  });
  geom.translate(0, 0, -0.36);
  return geom;
}

function createMagicCircleMaterial(innerHue: THREE.Color, outerHue: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uInnerColor: { value: innerHue },
      uOuterColor: { value: outerHue },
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
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;

      float ringMask(float r, float center, float width) {
        return smoothstep(width, 0.0, abs(r - center));
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        float angle = atan(p.y, p.x + 1e-6);

        // Outer concentric arcane tracks
        float rOuter = ringMask(r, 0.93, 0.022) + ringMask(r, 0.86, 0.012);
        float rMid   = ringMask(r, 0.66, 0.020) + ringMask(r, 0.56, 0.012);
        float rInner = ringMask(r, 0.34, 0.018) + ringMask(r, 0.19, 0.014);

        // Counter-rotating Latverian rune glyph blocks (band 0.68..0.84)
        float glyphBand = smoothstep(0.67, 0.69, r) * (1.0 - smoothstep(0.83, 0.85, r));
        float rotA = angle + uTime * 0.28;
        float cell = floor((rotA + 3.14159265) / 6.2831853 * 24.0);
        float cellFrac = fract((rotA + 3.14159265) / 6.2831853 * 24.0);
        float hash = fract(sin(cell * 12.9898) * 43758.5453);
        float glyphStroke = step(0.28, cellFrac) * step(cellFrac, 0.72) *
          (step(0.35, hash) * ringMask(r, 0.76, 0.045) + step(0.62, fract(hash * 3.7)) * ringMask(r, 0.73, 0.014));

        // Inner hexagram / octagram geometric star SDF
        float rotB = angle - uTime * 0.22;
        float starA = abs(cos(rotB * 4.0));
        float starRadius = 0.42 + 0.12 * starA;
        float starLine = ringMask(r, starRadius, 0.016);

        float rotC = angle + uTime * 0.16 + 0.3927;
        float starB = abs(cos(rotC * 4.0));
        float starLineB = ringMask(r, 0.38 + 0.10 * starB, 0.013);

        // Radial spokes & arcane radar sweep
        float spokes = smoothstep(0.96, 0.995, abs(cos((angle - uTime * 0.12) * 8.0))) *
          smoothstep(0.20, 0.24, r) * (1.0 - smoothstep(0.64, 0.67, r));
        float sweepAngle = fract((angle - uTime * 0.45) / 6.2831853);
        float sweep = pow(max(0.0001, 1.0 - sweepAngle), 6.0) * 0.45 * (1.0 - smoothstep(0.82, 0.96, r));

        // Breathing radial wave
        float pulse = 0.75 + 0.25 * sin(uTime * 2.2 - r * 7.0);
        float coreGlow = exp(-r * r * 14.0) * (0.65 + 0.35 * sin(uTime * 3.1));

        float lineMask = clamp(rOuter + rMid + rInner + glyphBand * glyphStroke * 1.15 + starLine + starLineB + spokes * 0.65, 0.0, 1.5);
        vec3 col = mix(uInnerColor, uOuterColor, smoothstep(0.2, 0.92, r));
        vec3 finalRgb = col * (lineMask * 1.55 * pulse + sweep * 1.15 + coreGlow * 0.9);
        float alpha = clamp((lineMask * 0.9 + sweep * 0.65 + coreGlow * 0.75) * (1.0 - smoothstep(0.94, 1.0, r)), 0.0, 1.0);

        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
  });
}

function createStainedGlassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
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
        vec2 uv = vUv;
        // Lancet diamond leadwork lattice
        float gx = abs(fract(uv.x * 5.0 + uv.y * 8.0) - 0.5);
        float gy = abs(fract(uv.x * 5.0 - uv.y * 8.0) - 0.5);
        float lead = smoothstep(0.035, 0.075, min(gx, gy));

        // Vertical lancet ribs + outer frame
        float border = smoothstep(0.04, 0.09, uv.x) * smoothstep(0.04, 0.09, 1.0 - uv.x)
                     * smoothstep(0.03, 0.07, uv.y) * smoothstep(0.03, 0.07, 1.0 - uv.y);

        // Luminous emerald/teal core + arcane shimmer
        float centerDist = abs(uv.x - 0.5) * 2.0;
        float verticalGlow = 0.65 + 0.55 * smoothstep(0.1, 0.75, uv.y);
        float pulse = 0.88 + 0.12 * sin(uTime * 1.8 + uv.y * 5.0);

        vec3 emerald = vec3(0.06, 0.95, 0.54);
        vec3 teal = vec3(0.08, 0.68, 0.72);
        vec3 gold = vec3(0.95, 0.72, 0.18);

        vec3 glass = mix(emerald, teal, centerDist * 0.75);
        // Subtle rose/medallion accent near top of lancet
        float rose = exp(-dot(uv - vec2(0.5, 0.78), uv - vec2(0.5, 0.78)) * 42.0);
        glass = mix(glass, gold, rose * 0.55);

        vec3 col = glass * verticalGlow * pulse * 1.45 * lead * border;
        col += vec3(0.02, 0.04, 0.05) * (1.0 - lead * border);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createGodRayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#22c55e') },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal + vec3(1e-5));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;

      void main() {
        // Soften silhouette edges via view-space Fresnel so cone never looks geometric
        float ndotv = abs(dot(normalize(vNormalV + vec3(1e-5)), normalize(vViewPos + vec3(1e-5))));
        float edgeFade = pow(max(0.0001, ndotv), 1.65);

        // Axial fade from window top (vUv.y = 1) down to floor (vUv.y = 0)
        float topFade = smoothstep(1.0, 0.82, vUv.y);
        float bottomFade = smoothstep(0.0, 0.42, vUv.y);
        float dustWave = 0.82 + 0.18 * sin(uTime * 1.1 + vUv.y * 8.0 + vUv.x * 6.2831);

        float alpha = edgeFade * topFade * bottomFade * 0.14 * dustWave;
        gl_FragColor = vec4(uColor * 1.35, alpha);
      }
    `,
  });
}

function createBrazierFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float sway = sin(uTime * 6.5 + position.y * 4.5) * 0.08 * uv.y;
        pos.x += sway;
        pos.z += cos(uTime * 5.2 + position.y * 3.8) * 0.06 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float taper = 1.0 - smoothstep(0.1, 1.0, vUv.y);
        float flicker = 0.75 + 0.25 * sin(uTime * 11.0 - vUv.y * 9.0 + vUv.x * 6.2831);
        vec3 core = mix(vec3(0.1, 1.0, 0.55), vec3(0.85, 1.0, 0.4), 1.0 - vUv.y);
        float alpha = taper * smoothstep(0.0, 0.15, vUv.y) * flicker * 0.85;
        gl_FragColor = vec4(core * 1.65, alpha);
      }
    `,
  });
}

function GlbThroneModel({ url, castShadow }: { url: string; castShadow: boolean }) {
  const gltf = useGLTF(url);

  const normalized = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = castShadow;
      }
    });

    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const targetHeight = 4.6;
    const scaleFactor = size.y > 0.01 ? targetHeight / size.y : 1;
    cloned.scale.setScalar(scaleFactor);

    // Recompute bounds after scale so min.y sits cleanly at local y = 0 (world y = 1.5)
    cloned.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(cloned);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    cloned.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

    return cloned;
  }, [gltf.scene, castShadow]);

  return <primitive object={normalized} />;
}

function ProceduralGothicThrone({ castShadow }: { castShadow: boolean }) {
  const haloRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    if (haloRef.current) {
      haloRef.current.rotation.z = state.clock.elapsedTime * 0.45;
    }
  });

  return (
    <group name="procedural-gothic-throne">
      {/* Two-tier octagonal basalt-and-gunmetal dais */}
      <mesh position={[0, 0.18, 0]} castShadow={castShadow} receiveShadow={castShadow}>
        <cylinderGeometry args={[2.15, 2.35, 0.36, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.62} metalness={0.28} />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow={castShadow} receiveShadow={castShadow}>
        <cylinderGeometry args={[1.68, 1.85, 0.22, 8]} />
        <meshStandardMaterial color="#2b394f" roughness={0.55} metalness={0.35} />
      </mesh>
      {/* Gold dais inlay rim */}
      <mesh position={[0, 0.37, 0]} rotation={[Math.PI / 2, 0, Math.PI / 8]}>
        <torusGeometry args={[1.92, 0.04, 8, 8]} />
        <meshStandardMaterial color="#d97706" metalness={0.9} roughness={0.22} />
      </mesh>

      {/* Seat cushion (deep emerald velvet) + forged steel frame */}
      <mesh position={[0, 0.88, 0.14]} castShadow={castShadow} receiveShadow={castShadow}>
        <boxGeometry args={[2.05, 0.64, 1.68]} />
        <meshStandardMaterial color="#273449" roughness={0.52} metalness={0.45} />
      </mesh>
      <mesh position={[0, 1.24, 0.18]} castShadow={castShadow}>
        <boxGeometry args={[1.72, 0.18, 1.46]} />
        <meshPhysicalMaterial
          color="#065f46"
          roughness={0.78}
          sheen={0.9}
          sheenColor="#10b981"
          sheenRoughness={0.45}
        />
      </mesh>

      {/* Sculpted Armored Armrests + Gauntlet Finials */}
      {[-1.16, 1.16].map((xPos, idx) => (
        <group key={idx} position={[xPos, 1.32, 0.16]}>
          <mesh castShadow={castShadow}>
            <boxGeometry args={[0.38, 0.86, 1.78]} />
            <meshStandardMaterial color="#334155" roughness={0.42} metalness={0.68} />
          </mesh>
          <mesh position={[0, 0.48, 0.05]}>
            <boxGeometry args={[0.44, 0.12, 1.84]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.25} metalness={0.9} />
          </mesh>
          <mesh position={[0, 0.56, 0.92]} rotation={[0.35, 0, 0]}>
            <octahedronGeometry args={[0.2, 0]} />
            <meshStandardMaterial
              color="#064e3b"
              emissive="#10b981"
              emissiveIntensity={1.6}
              metalness={0.5}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}

      {/* Towering Gothic Cathedral Backrest */}
      <mesh position={[0, 2.75, -0.74]} castShadow={castShadow}>
        <boxGeometry args={[2.35, 3.9, 0.46]} />
        <meshStandardMaterial color="#233044" roughness={0.5} metalness={0.55} />
      </mesh>
      {/* Inner emerald velvet back panel */}
      <mesh position={[0, 2.55, -0.49]}>
        <boxGeometry args={[1.62, 2.85, 0.08]} />
        <meshStandardMaterial color="#064e3b" roughness={0.68} metalness={0.2} />
      </mesh>

      {/* Side Gothic Spire Buttresses on Throne */}
      {[-1.24, 1.24].map((xPos, idx) => (
        <group key={idx} position={[xPos, 2.8, -0.72]}>
          <mesh castShadow={castShadow}>
            <boxGeometry args={[0.34, 4.1, 0.58]} />
            <meshStandardMaterial color="#3b4a62" roughness={0.42} metalness={0.65} />
          </mesh>
          <mesh position={[0, 2.45, 0]}>
            <coneGeometry args={[0.26, 0.95, 4]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.25} metalness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Central Cathedral Spire Crown */}
      <mesh position={[0, 5.15, -0.74]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[1.15, 1.45, 4]} />
        <meshStandardMaterial color="#ca8a04" roughness={0.24} metalness={0.92} />
      </mesh>

      {/* Radiant Latverian Emerald Core Gem + Rotating Arcane Halo */}
      <mesh position={[0, 3.25, -0.42]} rotation={[0, 0, Math.PI / 4]}>
        <octahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial
          color="#10b981"
          emissive="#22c55e"
          emissiveIntensity={2.3}
          roughness={0.15}
          metalness={0.3}
        />
      </mesh>
      <mesh ref={haloRef} position={[0, 3.25, -0.46]}>
        <torusGeometry args={[0.78, 0.045, 8, 24]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#10b981"
          emissiveIntensity={1.4}
          metalness={0.88}
          roughness={0.2}
        />
      </mesh>
    </group>
  );
}

export function DoomCastle() {
  const quality = useGameStore((s) => s.quality);
  const castShadow = quality === 'high';
  useManifestVersion();

  useEffect(() => {
    void preloadManifest();
  }, []);

  const throneUrl = getWorldModelPath('doom_throne');

  const bannerTexture = useMemo(() => createLatverianBannerTexture(), []);
  const bannerMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: bannerTexture,
      roughness: 0.72,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      mat.userData.shader = shader;
      shader.vertexShader =
        'uniform float uTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hang = clamp(1.0 - uv.y, 0.0, 1.0);
           float wave = sin(uTime * 2.4 + position.x * 2.2 + uv.y * 5.0) * 0.14 * hang;
           float gust = cos(uTime * 1.4 + position.y * 1.5) * 0.06 * hang;
           transformed.z += wave + gust;`
        );
    };
    mat.customProgramCacheKey = () => 'latverian-banner-sway';
    return mat;
  }, [bannerTexture]);

  const throneCircleMat = useMemo(
    () => createMagicCircleMaterial(new THREE.Color('#22c55e'), new THREE.Color('#34d399')),
    []
  );
  const courtyardCircleMat = useMemo(
    () => createMagicCircleMaterial(new THREE.Color('#10b981'), new THREE.Color('#fbbf24')),
    []
  );
  const stainedGlassMat = useMemo(() => createStainedGlassMaterial(), []);
  const godRayMat = useMemo(() => createGodRayMaterial(), []);
  const flameMat = useMemo(() => createBrazierFlameMaterial(), []);
  const gothicArchGeom = useMemo(() => createGothicArchGeometry(13.2, 7.2, 1.35), []);

  useEffect(() => {
    return () => {
      bannerTexture.dispose();
      bannerMaterial.dispose();
      throneCircleMat.dispose();
      courtyardCircleMat.dispose();
      stainedGlassMat.dispose();
      godRayMat.dispose();
      flameMat.dispose();
      gothicArchGeom.dispose();
    };
  }, [
    bannerTexture,
    bannerMaterial,
    throneCircleMat,
    courtyardCircleMat,
    stainedGlassMat,
    godRayMat,
    flameMat,
    gothicArchGeom,
  ]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    throneCircleMat.uniforms.uTime.value = t;
    courtyardCircleMat.uniforms.uTime.value = t;
    stainedGlassMat.uniforms.uTime.value = t;
    godRayMat.uniforms.uTime.value = t;
    flameMat.uniforms.uTime.value = t;
    if (bannerMaterial.userData.shader) {
      bannerMaterial.userData.shader.uniforms.uTime.value = t;
    }
  });

  const fallbackThrone = <ProceduralGothicThrone castShadow={castShadow} />;

  return (
    <group name="doom-castle">
      {/* Soft interior emerald-steel sanctuary fill light (zero shadow map cost) */}
      <pointLight
        position={[0, 12.5, -106]}
        color="#34d399"
        intensity={28}
        distance={52}
        decay={1.4}
        castShadow={false}
      />

      {/* Stepped Obsidian Outer Courtyard Forecourt (y = 0, z = -70 to -89.5) */}
      <group name="courtyard-forecourt">
        <mesh position={[0, 0.025, -79.5]} receiveShadow={castShadow}>
          <boxGeometry args={[18, 0.05, 19]} />
          <meshStandardMaterial color="#1c273a" roughness={0.68} metalness={0.22} />
        </mesh>
        {/* Low flanking stone curbs with gold trim */}
        {[-9.2, 9.2].map((xPos, idx) => (
          <group key={idx} position={[xPos, 0.14, -79.5]}>
            <mesh receiveShadow={castShadow}>
              <boxGeometry args={[1.1, 0.28, 19.5]} />
              <meshStandardMaterial color="#2a384f" roughness={0.62} metalness={0.26} />
            </mesh>
            <mesh position={[0, 0.16, 0]}>
              <boxGeometry args={[1.18, 0.06, 19.6]} />
              <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.55} />
            </mesh>
            <mesh position={[xPos < 0 ? 0.56 : -0.56, 0.1, 0]}>
              <boxGeometry args={[0.08, 0.06, 19.2]} />
              <meshStandardMaterial
                color="#065f46"
                emissive="#10b981"
                emissiveIntensity={1.3}
              />
            </mesh>
          </group>
        ))}

        {/* Courtyard Entrance Glowing Emerald Arcane Magic Circle [0, 0.04, -78] */}
        <mesh
          position={[0, 0.055, -78]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={courtyardCircleMat}
        >
          <planeGeometry args={[12.5, 12.5]} />
        </mesh>
      </group>

      {/* Main Raised Throne Platform (top surface at y = 1.5, z = -94 to -125) */}
      <RigidBody type="fixed" colliders="cuboid">
        <mesh position={[0, 0.75, -109.5]} receiveShadow={castShadow} castShadow={castShadow}>
          <boxGeometry args={[34, 1.5, 31]} />
          <meshStandardMaterial color="#1d283b" roughness={0.66} metalness={0.24} />
        </mesh>
      </RigidBody>
      {/* Front terrace cornice & steel edge trim along y = 1.46 */}
      <mesh position={[0, 1.44, -93.92]}>
        <boxGeometry args={[34.2, 0.14, 0.24]} />
        <meshStandardMaterial color="#475569" roughness={0.42} metalness={0.65} />
      </mesh>

      {/* Emerald Latverian Carpet Runner & Gold-Emerald Edge Trim */}
      <mesh position={[0, 1.515, -103.5]} receiveShadow={castShadow}>
        <boxGeometry args={[5.6, 0.03, 18.5]} />
        <meshStandardMaterial color="#064e3b" roughness={0.72} metalness={0.18} />
      </mesh>
      {[-2.9, 2.9].map((xPos, idx) => (
        <mesh key={idx} position={[xPos, 1.522, -103.5]}>
          <boxGeometry args={[0.16, 0.04, 18.5]} />
          <meshStandardMaterial
            color="#065f46"
            emissive="#10b981"
            emissiveIntensity={1.55}
            roughness={0.25}
          />
        </mesh>
      ))}
      {[-2.65, 2.65].map((xPos, idx) => (
        <mesh key={`gold-${idx}`} position={[xPos, 1.522, -103.5]}>
          <boxGeometry args={[0.1, 0.035, 18.5]} />
          <meshStandardMaterial color="#d97706" metalness={0.88} roughness={0.24} />
        </mesh>
      ))}

      {/* Throne Room Floor Glowing Emerald Arcane Magic Circle [0, 1.53, -105] */}
      <mesh
        position={[0, 1.536, -105]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={throneCircleMat}
      >
        <planeGeometry args={[17.5, 17.5]} />
      </mesh>

      {/* Grand Staircase leading from z = -89.5 (y = 0) up to z = -94 (y = 1.5) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[5, 0.15, RAMP_LENGTH / 2]}
          position={[0, 0.75 - 0.15 * Math.cos(RAMP_ANGLE), -91.75]}
          rotation={[RAMP_ANGLE, 0, 0]}
        />
        <CuboidCollider args={[0.6, 1.1, 2.5]} position={[-5.6, 1.1, -91.75]} />
        <CuboidCollider args={[0.6, 1.1, 2.5]} position={[5.6, 1.1, -91.75]} />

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
                <boxGeometry args={[10.2, stepH, STAIR_RUN + 0.08]} />
                <meshStandardMaterial color="#25334a" roughness={0.64} metalness={0.22} />
              </mesh>
              <mesh position={[0, stepH - 0.025, stepZ + STAIR_RUN * 0.5]}>
                <boxGeometry args={[9.9, 0.045, 0.07]} />
                <meshStandardMaterial
                  color="#065f46"
                  emissive="#10b981"
                  emissiveIntensity={1.25}
                />
              </mesh>
            </group>
          );
        })}

        {/* Stepped Staircase Side Balustrades */}
        {[-5.6, 5.6].map((xPos, idx) => (
          <group key={idx} position={[xPos, 1.05, -91.75]}>
            <mesh castShadow={castShadow} receiveShadow={castShadow}>
              <boxGeometry args={[1.1, 2.1, 5.0]} />
              <meshStandardMaterial color="#233044" roughness={0.58} metalness={0.28} />
            </mesh>
            <mesh position={[0, 1.1, 0]}>
              <boxGeometry args={[1.22, 0.14, 5.15]} />
              <meshStandardMaterial color="#b45309" metalness={0.78} roughness={0.28} />
            </mesh>
          </group>
        ))}
      </RigidBody>

      {/* Flanking Rune Braziers with Animated Arcane Emerald Fire */}
      {BRAZIER_SPOTS.map((b, idx) => (
        <group key={idx} position={b.pos} scale={b.scale}>
          <mesh position={[0, 0.55, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[0.42, 0.58, 1.1, 8]} />
            <meshStandardMaterial color="#263449" roughness={0.55} metalness={0.35} />
          </mesh>
          <mesh position={[0, 1.28, 0]}>
            <cylinderGeometry args={[0.62, 0.34, 0.42, 8]} />
            <meshStandardMaterial color="#364761" roughness={0.45} metalness={0.55} />
          </mesh>
          <mesh position={[0, 1.48, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.58, 0.05, 6, 16]} />
            <meshStandardMaterial color="#d97706" metalness={0.9} roughness={0.25} />
          </mesh>
          {/* Glowing ember bed */}
          <mesh position={[0, 1.46, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.48, 12]} />
            <meshBasicMaterial color="#22c55e" />
          </mesh>
          {/* Animated shader flame cones */}
          <mesh position={[0, 2.2, 0]} material={flameMat}>
            <coneGeometry args={[0.42, 1.45, 10, 4, true]} />
          </mesh>
          <mesh position={[0, 2.05, 0]} rotation={[0, 0.9, 0]} material={flameMat}>
            <coneGeometry args={[0.28, 1.15, 8, 4, true]} />
          </mesh>
        </group>
      ))}

      {/* Towering Gothic Ribbed Columns, Pointed Arches & Cloister Walls */}
      <RigidBody type="fixed" colliders={false}>
        {HALL_PILLARS.map((p, i) => (
          <group key={i} position={[p.x, 1.5, p.z]}>
            <CuboidCollider args={[1.05, 7.2, 1.05]} position={[0, 7.2, 0]} />
            {/* Octagonal stepped base plinth */}
            <mesh position={[0, 0.45, 0]} castShadow={castShadow} receiveShadow={castShadow}>
              <cylinderGeometry args={[1.25, 1.45, 0.9, 8]} />
              <meshStandardMaterial color="#253349" roughness={0.58} metalness={0.28} />
            </mesh>
            {/* Central fluted Latverian granite shaft */}
            <mesh position={[0, 7.2, 0]} castShadow={castShadow} receiveShadow={castShadow}>
              <cylinderGeometry args={[0.85, 0.96, 12.6, 8]} />
              <meshStandardMaterial color="#1f2b3f" roughness={0.58} metalness={0.25} />
            </mesh>
            {/* 4 vertical Gothic brushed-steel ribs around shaft */}
            {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((ang, rIdx) => (
              <mesh
                key={rIdx}
                position={[Math.cos(ang) * 0.84, 7.2, Math.sin(ang) * 0.84]}
              >
                <boxGeometry args={[0.24, 12.2, 0.24]} />
                <meshStandardMaterial color="#3b4c66" roughness={0.44} metalness={0.52} />
              </mesh>
            ))}
            {/* Inward glowing emerald rune channel */}
            <mesh position={[p.x < 0 ? 0.94 : -0.94, 7.0, 0]}>
              <boxGeometry args={[0.08, 10.6, 0.24]} />
              <meshStandardMaterial
                color="#042f2e"
                emissive="#10b981"
                emissiveIntensity={1.65}
                roughness={0.2}
              />
            </mesh>
            {/* Gold-trimmed Gothic capital */}
            <mesh position={[0, 13.8, 0]}>
              <cylinderGeometry args={[1.38, 0.95, 0.95, 8]} />
              <meshStandardMaterial color="#334155" roughness={0.48} metalness={0.45} />
            </mesh>
            <mesh position={[0, 14.32, 0]}>
              <cylinderGeometry args={[1.44, 1.44, 0.16, 8]} />
              <meshStandardMaterial color="#ca8a04" roughness={0.28} metalness={0.85} />
            </mesh>
          </group>
        ))}

        {/* Side Cloister Walls (x = ±14.8) */}
        <CuboidCollider args={[0.6, 8.5, 15.5]} position={[-15.0, 10.0, -109.5]} />
        <CuboidCollider args={[0.6, 8.5, 15.5]} position={[15.0, 10.0, -109.5]} />
        {[-15.0, 15.0].map((xPos, idx) => (
          <group key={idx} position={[xPos, 10.0, -109.5]}>
            <mesh receiveShadow={castShadow}>
              <boxGeometry args={[1.0, 17.0, 31.0]} />
              <meshStandardMaterial color="#1a2436" roughness={0.68} metalness={0.2} />
            </mesh>
            {/* Exterior horizontal stone cornice & base dado */}
            <mesh position={[xPos < 0 ? -0.52 : 0.52, -7.2, 0]}>
              <boxGeometry args={[0.25, 2.4, 31.2]} />
              <meshStandardMaterial color="#2b3a52" roughness={0.62} metalness={0.25} />
            </mesh>
            <mesh position={[0, 8.55, 0]}>
              <boxGeometry args={[1.35, 0.35, 31.4]} />
              <meshStandardMaterial color="#3b4d68" roughness={0.5} metalness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Rear Sanctuary Citadel Wall at z = -124.2 (safely outside menu camera orbit) */}
        <CuboidCollider args={[17, 10.0, 0.9]} position={[0, 11.5, -124.2]} />
        <mesh position={[0, 11.5, -124.2]} receiveShadow={castShadow}>
          <boxGeometry args={[34, 20.0, 1.8]} />
          <meshStandardMaterial color="#1a2436" roughness={0.65} metalness={0.22} />
        </mesh>
      </RigidBody>

      {/* Towering Pointed Gothic Arches spanning the Throne Hall */}
      {HALL_ROW_Z.map((zPos, idx) => (
        <group key={idx} position={[0, 15.3, zPos]}>
          <mesh geometry={gothicArchGeom}>
            <meshStandardMaterial color="#2a3950" roughness={0.52} metalness={0.38} />
          </mesh>
          {/* Central Arch Keystone Crest */}
          <mesh position={[0, 6.2, 0]} rotation={[0, 0, Math.PI / 4]}>
            <octahedronGeometry args={[0.55, 0]} />
            <meshStandardMaterial
              color="#042f2e"
              emissive="#10b981"
              emissiveIntensity={1.7}
              metalness={0.5}
            />
          </mesh>
        </group>
      ))}

      {/* Fluttering Emerald-and-Gold Latverian Banners on First 3 Column Pairs */}
      {[-95, -103.5, -112].flatMap((zPos, rowIdx) =>
        [-11.85, 11.85].map((xPos, sideIdx) => (
          <group
            key={`${rowIdx}-${sideIdx}`}
            position={[xPos, 10.2, zPos]}
            rotation={[0, xPos < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
          >
            {/* Gold horizontal crossbar */}
            <mesh position={[0, 2.78, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.06, 0.06, 1.85, 8]} />
              <meshStandardMaterial color="#ca8a04" metalness={0.9} roughness={0.22} />
            </mesh>
            {/* Wind-swaying banner cloth */}
            <mesh material={bannerMaterial}>
              <planeGeometry args={[1.55, 5.4, 6, 14]} />
            </mesh>
          </group>
        ))
      )}

      {/* Tall Side Emerald Stained-Glass Lancet Windows + Volumetric God-Ray Shafts */}
      {SIDE_WINDOW_Z.flatMap((zPos, rowIdx) =>
        [-14.35, 14.35].map((xPos, sideIdx) => {
          const isLeft = xPos < 0;
          return (
            <group key={`win-${rowIdx}-${sideIdx}`} position={[xPos, 9.8, zPos]}>
              {/* Stone mullion frame */}
              <mesh rotation={[0, isLeft ? Math.PI / 2 : -Math.PI / 2, 0]}>
                <boxGeometry args={[3.4, 9.6, 0.28]} />
                <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.65} />
              </mesh>
              {/* Luminous stained-glass lancet */}
              <mesh
                position={[isLeft ? 0.18 : -0.18, 0, 0]}
                rotation={[0, isLeft ? Math.PI / 2 : -Math.PI / 2, 0]}
                material={stainedGlassMat}
              >
                <planeGeometry args={[2.7, 8.6]} />
              </mesh>
              {/* Pointed lancet arch cap */}
              <mesh
                position={[isLeft ? 0.18 : -0.18, 4.75, 0]}
                rotation={[0, isLeft ? Math.PI / 2 : -Math.PI / 2, 0]}
                material={stainedGlassMat}
              >
                <coneGeometry args={[1.35, 1.5, 3]} />
              </mesh>
              {/* Translucent additive God-Ray Light Shaft angled into the Throne Hall */}
              <mesh
                position={[isLeft ? 5.6 : -5.6, -2.9, 0]}
                rotation={[0, 0, isLeft ? 0.68 : -0.68]}
                material={godRayMat}
              >
                <cylinderGeometry args={[1.1, 3.3, 15.5, 12, 1, true]} />
              </mesh>
            </group>
          );
        })
      )}

      {/* Grand Rear Stained-Glass Triptych + Rear God-Ray over Doom's Throne */}
      {[-6.8, 0, 6.8].map((xOffset, idx) => (
        <group
          key={`rear-win-${idx}`}
          position={[xOffset, idx === 1 ? 11.4 : 10.2, -123.15]}
        >
          <mesh>
            <boxGeometry args={[idx === 1 ? 4.8 : 3.2, idx === 1 ? 12.2 : 9.4, 0.24]} />
            <meshStandardMaterial color="#0f172a" roughness={0.45} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0, 0.15]} material={stainedGlassMat}>
            <planeGeometry args={[idx === 1 ? 4.0 : 2.5, idx === 1 ? 11.2 : 8.5]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 7.4, -116.5]} rotation={[-0.78, 0, 0]} material={godRayMat}>
        <cylinderGeometry args={[1.6, 4.4, 17, 14, 1, true]} />
      </mesh>

      {/* Rear Sanctuary Latverian Crown Ring */}
      <mesh position={[0, 18.6, -122.9]} rotation={[0, 0, Math.PI / 4]}>
        <torusGeometry args={[2.3, 0.18, 8, 4]} />
        <meshStandardMaterial
          color="#ca8a04"
          emissive="#22c55e"
          emissiveIntensity={1.8}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>

      {/* Exterior Citadel Twin Watchtowers & Battlement Spires (Landmark Silhouette) */}
      {[-16.8, 16.8].map((xPos, idx) => (
        <group key={`tower-${idx}`} position={[xPos, 0, -122.5]}>
          <mesh position={[0, 11.5, 0]} castShadow={castShadow}>
            <cylinderGeometry args={[2.4, 2.9, 23, 8]} />
            <meshStandardMaterial color="#233045" roughness={0.62} metalness={0.25} />
          </mesh>
          {/* Watchtower stone collar rings */}
          <mesh position={[0, 8.0, 0]}>
            <cylinderGeometry args={[2.95, 2.95, 0.45, 8]} />
            <meshStandardMaterial color="#3b4d68" roughness={0.5} metalness={0.45} />
          </mesh>
          <mesh position={[0, 16.5, 0]}>
            <cylinderGeometry args={[2.75, 2.75, 0.45, 8]} />
            <meshStandardMaterial color="#3b4d68" roughness={0.5} metalness={0.45} />
          </mesh>
          <mesh position={[0, 26.2, 0]} rotation={[0, Math.PI / 8, 0]}>
            <coneGeometry args={[2.7, 6.8, 8]} />
            <meshStandardMaterial color="#2d3c54" roughness={0.48} metalness={0.48} />
          </mesh>
          {/* Tower emerald beacon crown */}
          <mesh position={[0, 22.8, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[2.3, 0.12, 6, 16]} />
            <meshStandardMaterial
              color="#042f2e"
              emissive="#10b981"
              emissiveIntensity={1.9}
            />
          </mesh>
        </group>
      ))}
      {[-10, -4, 4, 10].map((xPos, idx) => (
        <mesh key={`spire-${idx}`} position={[xPos, 23.2, -124.2]}>
          <coneGeometry args={[1.05, 3.8, 4]} />
          <meshStandardMaterial color="#2c3b52" roughness={0.5} metalness={0.45} />
        </mesh>
      ))}

      {/* Doctor Doom's Throne at [0, 1.5, -112] (GLB via AssetLoader if registered, else sculpted Gothic Throne) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1.7, 2.2, 1.4]} position={[0, 3.7, -112]} />
        <group position={[0, 1.5, -112]}>
          {throneUrl ? (
            <ThroneErrorBoundary key={throneUrl} fallback={fallbackThrone}>
              <Suspense fallback={fallbackThrone}>
                <GlbThroneModel url={throneUrl} castShadow={castShadow} />
              </Suspense>
            </ThroneErrorBoundary>
          ) : (
            fallbackThrone
          )}
        </group>
      </RigidBody>
    </group>
  );
}
