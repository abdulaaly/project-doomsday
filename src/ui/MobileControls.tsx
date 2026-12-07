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

const OCTAGON_CLIP =
  'polygon(28% 0%, 72% 0%, 100% 28%, 100% 72%, 72% 100%, 28% 100%, 0% 72%, 0% 28%)';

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
  maxCooldown?: number;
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
  const cinematicActive = useGameStore((s) => Boolean(s.cinematic?.active));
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
    !cinematicActive &&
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
  const joyRadius = 40;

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

  // Strict zero-overlap arc geometry verified for 390x844 (>= 10px margin between every adjacent button)
  const buttons: ActionButtonSpec[] = [
    {
      id: 'atk',
      label: 'ATK',
      size: 58,
      right: 6,
      bottom: 6,
      borderColor: hero.emissiveColor,
      bgColor: 'rgba(10, 32, 24, 0.72)',
      onPress: () => {
        inputState.basicQueued = true;
      },
    },
    {
      id: 'q',
      label: 'Q',
      size: 46,
      right: 74,
      bottom: 8,
      borderColor: hero.powers.power1.color,
      bgColor: 'rgba(8, 18, 15, 0.76)',
      cooldown: cooldowns.power1,
      maxCooldown: hero.powers.power1.cooldownSec,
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
      id: 'dodge',
      label: 'DODGE',
      size: 44,
      right: 130,
      bottom: 10,
      borderColor: 'rgba(203, 213, 225, 0.72)',
      bgColor: 'rgba(11, 18, 24, 0.76)',
      onPress: () => {
        inputState.dodgeQueued = true;
      },
    },
    {
      id: 'r',
      label: 'R',
      size: 48,
      right: 6,
      bottom: 74,
      borderColor: '#f5c451',
      bgColor: 'rgba(46, 30, 8, 0.78)',
      cooldown: cooldowns.ultimate,
      maxCooldown: hero.powers.ultimate.cooldownSec,
      onPress: () => {
        inputState.ultimateQueued = true;
      },
    },
    {
      id: 'e',
      label: 'E',
      size: 46,
      right: 66,
      bottom: 66,
      borderColor: hero.powers.power2.color,
      bgColor: 'rgba(8, 18, 15, 0.76)',
      cooldown: cooldowns.power2,
      maxCooldown: hero.powers.power2.cooldownSec,
      onPress: () => {
        inputState.power2Queued = true;
      },
    },
    {
      id: 'jump',
      label: 'JUMP',
      size: 46,
      right: 124,
      bottom: 66,
      borderColor: 'rgba(56, 189, 248, 0.78)',
      bgColor: 'rgba(9, 24, 32, 0.76)',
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
      size: 42,
      right: 8,
      bottom: 134,
      borderColor: '#34d399',
      bgColor: 'rgba(6, 32, 23, 0.8)',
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
      size: 42,
      right: 64,
      bottom: 126,
      borderColor: isFlying ? '#38bdf8' : 'rgba(56, 189, 248, 0.58)',
      bgColor: isFlying ? 'rgba(14, 116, 144, 0.78)' : 'rgba(8, 20, 26, 0.76)',
      onPress: () => {
        inputState.flyToggleQueued = true;
      },
    });
  }

  if (nearbyMission && !activeMission) {
    buttons.push({
      id: 'act',
      label: 'ACT',
      size: 44,
      right: 122,
      bottom: 124,
      borderColor: '#4ade80',
      bgColor: 'rgba(20, 83, 45, 0.85)',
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
      {/* Right-Side Drag-Look Zone (Strictly clear of top minimap & bottom-right button cluster) */}
      <div
        onPointerDown={handleLookPointerDown}
        onPointerMove={handleLookPointerMove}
        onPointerUp={handleLookPointerUp}
        onPointerCancel={handleLookPointerUp}
        aria-label="Camera Orbit Drag Zone"
        style={{
          position: 'absolute',
          top: 195,
          right: 0,
          width: '50%',
          bottom: 220,
          pointerEvents: 'auto',
          touchAction: 'none',
          background: 'transparent',
        }}
      />

      {/* Bottom-Left Free Fire-Style Translucent Tactical Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerUp}
        onPointerCancel={handleJoyPointerUp}
        aria-label="Movement Joystick"
        style={{
          position: 'absolute',
          left: 14,
          bottom: 16,
          width: 112,
          height: 112,
          borderRadius: '50%',
          pointerEvents: 'auto',
          touchAction: 'none',
          background: joyActive
            ? 'radial-gradient(circle, rgba(16, 185, 129, 0.2) 0%, rgba(5, 12, 10, 0.65) 75%)'
            : 'radial-gradient(circle, rgba(16, 185, 129, 0.08) 0%, rgba(5, 12, 10, 0.45) 75%)',
          border: joyActive
            ? '1.5px solid rgba(245, 196, 81, 0.82)'
            : '1.5px solid rgba(52, 211, 153, 0.45)',
          boxShadow: joyActive
            ? '0 0 22px rgba(16, 185, 129, 0.3), inset 0 0 14px rgba(16, 185, 129, 0.16)'
            : '0 6px 20px rgba(0, 0, 0, 0.42)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Subtle Tactical Crosshair Axes */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 14,
            borderRadius: '50%',
            border: '1px dashed rgba(212, 168, 67, 0.26)',
            pointerEvents: 'none',
          }}
        />
        {/* Chamfered Octagonal Thumb Knob */}
        <div
          style={{
            width: 44,
            height: 44,
            clipPath: OCTAGON_CLIP,
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            background: `radial-gradient(circle at 35% 35%, ${hero.emissiveColor}, #064e3b)`,
            border: '1.5px solid rgba(245, 196, 81, 0.85)',
            boxShadow: `0 0 16px ${hero.emissiveColor}66`,
            transition: joyActive ? 'none' : 'transform 120ms ease-out',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Bottom-Right Chamfered/Ringed Tactical Action Buttons */}
      <div
        style={{
          position: 'absolute',
          right: 8,
          bottom: 12,
          width: 190,
          height: 196,
          pointerEvents: 'none',
        }}
      >
        {buttons.map((btn) => {
          const onCooldown = typeof btn.cooldown === 'number' && btn.cooldown > 0.05;
          const cdRatio =
            onCooldown && btn.maxCooldown && btn.maxCooldown > 0
              ? Math.max(0, Math.min(1, (btn.cooldown ?? 0) / btn.maxCooldown))
              : 0;
          const radius = (btn.size - 4) / 2;
          const circumference = 2 * Math.PI * radius;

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
                border: `1.5px solid ${onCooldown ? 'rgba(148, 163, 184, 0.35)' : btn.borderColor}`,
                background: onCooldown ? 'rgba(6, 11, 13, 0.78)' : btn.bgColor,
                color: '#f8fafc',
                boxShadow: onCooldown
                  ? '0 4px 10px rgba(0, 0, 0, 0.45)'
                  : `0 4px 16px rgba(0, 0, 0, 0.55), 0 0 12px ${btn.borderColor}40`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                backdropFilter: 'blur(4px)',
                WebkitBackdropFilter: 'blur(4px)',
              }}
            >
              {/* Inner Chamfered Octagonal Core */}
              <div
                style={{
                  width: btn.size - 10,
                  height: btn.size - 10,
                  clipPath: OCTAGON_CLIP,
                  background: 'rgba(4, 9, 8, 0.45)',
                  border: `1px solid ${onCooldown ? 'rgba(148,163,184,0.2)' : 'rgba(212, 168, 67, 0.35)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: btn.label.length > 3 ? 9 : 12,
                  letterSpacing: '0.04em',
                  lineHeight: 1,
                }}
              >
                {onCooldown ? (
                  <span style={{ color: '#fde68a', fontSize: 11 }}>{btn.cooldown?.toFixed(1)}</span>
                ) : (
                  <>
                    <span>{btn.label}</span>
                    {btn.subLabel && (
                      <span style={{ fontSize: 7.5, color: '#7dd3fc', marginTop: 2 }}>{btn.subLabel}</span>
                    )}
                  </>
                )}
              </div>

              {/* Outer Cooldown Sweep Ring */}
              {onCooldown && (
                <svg
                  width={btn.size}
                  height={btn.size}
                  viewBox={`0 0 ${btn.size} ${btn.size}`}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    transform: 'rotate(-90deg)',
                    pointerEvents: 'none',
                  }}
                >
                  <circle
                    cx={btn.size / 2}
                    cy={btn.size / 2}
                    r={radius}
                    fill="none"
                    stroke="#f5c451"
                    strokeWidth={2.5}
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - cdRatio)}
                  />
                </svg>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default MobileControls;
