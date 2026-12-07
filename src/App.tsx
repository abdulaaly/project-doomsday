import React, { Component, Suspense, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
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

  // Global Esc handler to pause/resume cleanly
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
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', background: '#05080b' }}>
      <SceneErrorBoundary>
        <Canvas
          dpr={quality === 'high' ? [1, 1.5] : [1, 1]}
          shadows={quality === 'high'}
          camera={{ fov: 55, near: 0.2, far: 420, position: [0, 5, 24] }}
          gl={{
            antialias: quality === 'high',
            powerPreference: 'high-performance',
            stencil: false,
          }}
        >
          <Suspense fallback={null}>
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
                <Bloom intensity={0.6} luminanceThreshold={0.85} mipmapBlur />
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
