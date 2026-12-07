import React, { Component, Suspense, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { useGameStore } from './store/useGameStore';
import { preloadManifest } from './entities/AssetLoader';
import { initSoundManager } from './audio/SoundManager';
import { IncursionWorld } from './world/IncursionWorld';
import { PlayerController } from './entities/PlayerController';
import { EnemyAI } from './entities/EnemyAI';
import { BossDoomAI } from './entities/BossDoomAI';
import { PowerSystem } from './combat/PowerSystem';
import { VFXManager } from './combat/VFXManager';
import { MainMenu } from './ui/MainMenu';
import { HUD } from './ui/HUD';
import { CharacterWheel } from './ui/CharacterWheel';
import { MobileControls } from './ui/MobileControls';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class SceneErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(err: Error): ErrorBoundaryState {
    return { hasError: true, message: err.message || 'WebGL initialization error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#05080b',
            color: '#e2f1e8',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <h2 style={{ margin: '0 0 8px', color: '#4ade80' }}>3D Engine Fallback</h2>
          <p style={{ maxWidth: 460, opacity: 0.85, fontSize: 14 }}>{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Orbits Doctor Doom's Throne Room on the Main Menu and exposes read-only renderer diagnostics for QA.
 */
function SceneDirector() {
  const { camera, gl, scene } = useThree();
  const angleRef = useRef(0.35);

  useEffect(() => {
    const win = window as Window & {
      __DOOMSDAY_DEBUG__?: {
        getStats: () => {
          calls: number;
          triangles: number;
          geometries: number;
          textures: number;
          screen: string;
          activeHero: string;
        };
      };
    };
    win.__DOOMSDAY_DEBUG__ = {
      getStats: () => {
        const st = useGameStore.getState();
        return {
          calls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
          screen: st.screen,
          activeHero: st.activeHero,
        };
      },
    };
  }, [gl, scene]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const state = useGameStore.getState();

    if (state.screen === 'menu') {
      angleRef.current += delta * 0.24;
      const radius = 10.5;
      const cx = Math.sin(angleRef.current) * radius;
      const cz = -111 + Math.cos(angleRef.current) * radius;
      camera.position.set(cx, 4.6 + Math.sin(angleRef.current * 0.7) * 0.6, cz);
      camera.lookAt(0, 2.5, -112);
    }
  });

  return null;
}

export function App() {
  const quality = useGameStore((s) => s.quality);
  const screen = useGameStore((s) => s.screen);

  useEffect(() => {
    void preloadManifest();
    const cleanupAudio = initSoundManager();
    return () => {
      cleanupAudio();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const current = useGameStore.getState();
        if (current.characterWheelOpen) {
          current.setCharacterWheelOpen(false);
          return;
        }
        if (current.screen === 'playing') {
          if (document.pointerLockElement) {
            document.exitPointerLock();
          }
          current.setScreen('paused');
        } else if (current.screen === 'paused') {
          current.setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#040709' }}>
      <SceneErrorBoundary>
        <Canvas
          dpr={quality === 'high' ? [1, 1.5] : [1, 1]}
          shadows={quality === 'high'}
          camera={{ fov: 55, near: 0.2, far: 440, position: [0, 5, -100] }}
          gl={{
            antialias: quality === 'high',
            powerPreference: 'high-performance',
            stencil: false,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.08,
          }}
        >
          <Suspense fallback={null}>
            <Environment resolution={128} frames={1} environmentIntensity={quality === 'high' ? 0.75 : 0.45}>
              <Lightformer form="rect" intensity={2.2} color="#10b981" position={[0, 12, -20]} scale={[24, 8, 1]} rotation={[Math.PI / 3, 0, 0]} />
              <Lightformer form="ring" intensity={1.8} color="#38bdf8" position={[-14, 10, 10]} scale={10} />
              <Lightformer form="rect" intensity={1.1} color="#f59e0b" position={[16, 6, 12]} scale={[12, 6, 1]} />
            </Environment>

            <SceneDirector />

            <Physics gravity={[0, -22, 0]} paused={screen !== 'playing'}>
              <IncursionWorld />
              <PlayerController />
              <EnemyAI />
              <BossDoomAI />
              <PowerSystem />
              <VFXManager />
            </Physics>

            {quality === 'high' && (
              <EffectComposer multisampling={0}>
                <Bloom intensity={0.62} luminanceThreshold={0.84} mipmapBlur />
              </EffectComposer>
            )}
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>

      <HUD />
      <CharacterWheel />
      <MobileControls />
      <MainMenu />
    </div>
  );
}

export default App;
