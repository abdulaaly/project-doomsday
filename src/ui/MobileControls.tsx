import React, { useEffect, useRef, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS } from '../data/characters';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';

function detectIsTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  );
}

interface ActionButtonSpec {
  id: string;
  label: string;
  subLabel?: string;
  size: number;
  right: number;
  bottom: number;
  borderColor: string;
  bgColor: string;
  cooldown?: number;
  onPress: () => void;
  onRelease?: () => void;
}

export const MobileControls: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const touchMode = useGameStore((s) => s.touchMode);
  const activeHero = useGameStore((s) => s.activeHero);
  const isFlying = useGameStore((s) => s.isFlying);
  const cooldowns = useGameStore((s) => s.cooldowns);
  const nearbyMission = useGameStore((s) => s.nearbyMission);
  const activeMission = useGameStore((s) => s.activeMission);
  const characterWheelOpen = useGameStore((s) => s.characterWheelOpen);
  const setCharacterWheelOpen = useGameStore((s) => s.setCharacterWheelOpen);
  const startMission = useGameStore((s) => s.startMission);

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectIsTouchDevice());
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState<boolean>(false);

  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = (): void => setIsTouchDevice(detectIsTouchDevice());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      inputState.moveX = 0;
      inputState.moveY = 0;
      inputState.jumpHeld = false;
      inputState.beamHeld = false;
    };
  }, []);

  const enabled =
    screen === 'playing' &&
    !characterWheelOpen &&
    (touchMode === 'mobile' || (touchMode === 'auto' && isTouchDevice));

  useEffect(() => {
    if (!enabled) {
      inputState.moveX = 0;
      inputState.moveY = 0;
      inputState.jumpHeld = false;
      inputState.beamHeld = false;
      setKnobOffset({ x: 0, y: 0 });
      setJoyActive(false);
    }
  }, [enabled]);

  if (!enabled) return null;

  const hero = CHARACTERS[activeHero];
  const joyRadius = 42;

  const updateJoystickFromClientPos = (clientX: number, clientY: number): void => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > joyRadius && dist > 0.001) {
      const scale = joyRadius / dist;
      dx *= scale;
      dy *= scale;
    }
    setKnobOffset({ x: dx, y: dy });
    inputState.moveX = Math.max(-1, Math.min(1, dx / joyRadius));
    inputState.moveY = Math.max(-1, Math.min(1, -dy / joyRadius));
  };

  const handleJoyPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (joyPointerIdRef.current !== null) return;
    soundManager.unlock();
    joyPointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setJoyActive(true);
    updateJoystickFromClientPos(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    updateJoystickFromClientPos(e.clientX, e.clientY);
  };

  const handleJoyPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (joyPointerIdRef.current !== e.pointerId) return;
    joyPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setJoyActive(false);
    setKnobOffset({ x: 0, y: 0 });
    inputState.moveX = 0;
    inputState.moveY = 0;
  };

  const handleLookPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (lookPointerIdRef.current !== null) return;
    soundManager.unlock();
    lookPointerIdRef.current = e.pointerId;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleLookPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lookLastPosRef.current.x;
    const dy = e.clientY - lookLastPosRef.current.y;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
    inputState.lookDeltaX += dx * 1.45;
    inputState.lookDeltaY += dy * 1.25;
  };

  const handleLookPointerUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    lookPointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleActPress = (): void => {
    if (!nearbyMission || activeMission) return;
    soundManager.unlock();
    const targetMission = nearbyMission;
    inputState.interactQueued = true;
    emitSound('ui-click');
    window.setTimeout(() => {
      const latest = useGameStore.getState();
      if (!latest.activeMission && latest.nearbyMission === targetMission) {
        startMission(targetMission);
        emitSound('mission-start');
      }
    }, 80);
  };

  const buttons: ActionButtonSpec[] = [
    {
      id: 'atk',
      label: 'ATK',
      size: 56,
      right: 8,
      bottom: 8,
      borderColor: hero.emissiveColor,
      bgColor: 'rgba(16, 185, 129, 0.28)',
      onPress: () => {
        inputState.basicQueued = true;
      },
    },
    {
      id: 'q',
      label: 'Q',
      size: 46,
      right: 76,
      bottom: 12,
      borderColor: hero.powers.power1.color,
      bgColor: 'rgba(12, 24, 20, 0.85)',
      cooldown: cooldowns.power1,
      onPress: () => {
        inputState.power1Queued = true;
        if (hero.powers.power1.kind === 'beam') {
          inputState.beamHeld = true;
        }
      },
      onRelease: () => {
        inputState.beamHeld = false;
      },
    },
    {
      id: 'e',
      label: 'E',
      size: 46,
      right: 68,
      bottom: 68,
      borderColor: hero.powers.power2.color,
      bgColor: 'rgba(12, 24, 20, 0.85)',
      cooldown: cooldowns.power2,
      onPress: () => {
        inputState.power2Queued = true;
      },
    },
    {
      id: 'r',
      label: 'R',
      size: 48,
      right: 12,
      bottom: 76,
      borderColor: '#fbbf24',
      bgColor: 'rgba(69, 42, 10, 0.78)',
      cooldown: cooldowns.ultimate,
      onPress: () => {
        inputState.ultimateQueued = true;
      },
    },
    {
      id: 'dodge',
      label: 'DODGE',
      size: 44,
      right: 132,
      bottom: 12,
      borderColor: 'rgba(148, 163, 184, 0.7)',
      bgColor: 'rgba(15, 23, 30, 0.85)',
      onPress: () => {
        inputState.dodgeQueued = true;
      },
    },
    {
      id: 'jump',
      label: 'JUMP',
      size: 46,
      right: 124,
      bottom: 68,
      borderColor: 'rgba(56, 189, 248, 0.75)',
      bgColor: 'rgba(12, 28, 38, 0.85)',
      onPress: () => {
        inputState.jumpQueued = true;
        inputState.jumpHeld = true;
      },
      onRelease: () => {
        inputState.jumpHeld = false;
      },
    },
    {
      id: 'hero',
      label: 'HERO',
      size: 44,
      right: 14,
      bottom: 134,
      borderColor: '#34d399',
      bgColor: 'rgba(6, 40, 28, 0.88)',
      onPress: () => {
        emitSound('ui-click');
        setCharacterWheelOpen(true);
      },
    },
  ];

  if (hero.canFly) {
    buttons.push({
      id: 'fly',
      label: 'FLY',
      subLabel: isFlying ? 'ON' : undefined,
      size: 44,
      right: 72,
      bottom: 126,
      borderColor: isFlying ? '#38bdf8' : 'rgba(56, 189, 248, 0.55)',
      bgColor: isFlying ? 'rgba(14, 116, 144, 0.82)' : 'rgba(10, 22, 28, 0.85)',
      onPress: () => {
        inputState.flyToggleQueued = true;
      },
    });
  }

  if (nearbyMission && !activeMission) {
    buttons.push({
      id: 'act',
      label: 'ACT',
      size: 46,
      right: 130,
      bottom: 126,
      borderColor: '#4ade80',
      bgColor: 'rgba(22, 101, 52, 0.9)',
      onPress: handleActPress,
    });
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 30,
        pointerEvents: 'none',
      }}
    >
      {/* Right-Side Upper/Middle Transparent Camera Orbit Drag Zone */}
      <div
        onPointerDown={handleLookPointerDown}
        onPointerMove={handleLookPointerMove}
        onPointerUp={handleLookPointerUp}
        onPointerCancel={handleLookPointerUp}
        aria-label="Camera Orbit Drag Zone"
        style={{
          position: 'absolute',
          top: 192,
          right: 0,
          width: '52%',
          bottom: 215,
          pointerEvents: 'auto',
          touchAction: 'none',
          background: 'transparent',
        }}
      />

      {/* Bottom-Left Free Fire Style Virtual Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerUp}
        onPointerCancel={handleJoyPointerUp}
        aria-label="Movement Joystick"
        style={{
          position: 'absolute',
          left: 16,
          bottom: 18,
          width: 118,
          height: 118,
          borderRadius: '50%',
          pointerEvents: 'auto',
          touchAction: 'none',
          background: joyActive
            ? 'radial-gradient(circle, rgba(16, 185, 129, 0.22), rgba(6, 15, 12, 0.78))'
            : 'radial-gradient(circle, rgba(16, 185, 129, 0.12), rgba(6, 15, 12, 0.64))',
          border: joyActive
            ? '2px solid rgba(52, 211, 153, 0.75)'
            : '2px solid rgba(52, 211, 153, 0.4)',
          boxShadow: '0 6px 24px rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            background: `radial-gradient(circle at 35% 35%, ${hero.emissiveColor}, #065f46)`,
            border: '2px solid rgba(236, 253, 245, 0.8)',
            boxShadow: `0 0 16px ${hero.emissiveColor}66`,
            transition: joyActive ? 'none' : 'transform 120ms ease-out',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Bottom-Right Ergonomic Circular Action Button Arc */}
      <div
        style={{
          position: 'absolute',
          right: 10,
          bottom: 14,
          width: 190,
          height: 192,
          pointerEvents: 'none',
        }}
      >
        {buttons.map((btn) => {
          const onCooldown = typeof btn.cooldown === 'number' && btn.cooldown > 0.05;
          return (
            <button
              key={btn.id}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                soundManager.unlock();
                btn.onPress();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                btn.onRelease?.();
              }}
              onPointerCancel={(e) => {
                e.stopPropagation();
                btn.onRelease?.();
              }}
              onPointerLeave={() => {
                btn.onRelease?.();
              }}
              style={{
                position: 'absolute',
                right: btn.right,
                bottom: btn.bottom,
                width: btn.size,
                height: btn.size,
                borderRadius: '50%',
                pointerEvents: 'auto',
                touchAction: 'none',
                cursor: 'pointer',
                border: `2px solid ${onCooldown ? 'rgba(148, 163, 184, 0.4)' : btn.borderColor}`,
                background: onCooldown ? 'rgba(10, 15, 20, 0.82)' : btn.bgColor,
                color: '#f8fafc',
                boxShadow: onCooldown
                  ? '0 4px 12px rgba(0,0,0,0.45)'
                  : `0 4px 16px rgba(0, 0, 0, 0.55), 0 0 12px ${btn.borderColor}44`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                fontWeight: 900,
                fontSize: btn.label.length > 3 ? 9.5 : 12,
                letterSpacing: '0.04em',
                lineHeight: 1,
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
              }}
            >
              {onCooldown ? (
                <span style={{ color: '#fde047', fontSize: 11 }}>
                  {btn.cooldown?.toFixed(1)}
                </span>
              ) : (
                <>
                  <span>{btn.label}</span>
                  {btn.subLabel && (
                    <span style={{ fontSize: 8, color: '#bae6fd', marginTop: 2 }}>
                      {btn.subLabel}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default MobileControls;
