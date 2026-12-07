import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS } from '../data/characters';
import { MISSION_LIST, MISSIONS, WORLD_HALF_EXTENT } from '../data/missions';
import { inputState } from '../input/inputState';
import { useGameStore } from '../store/useGameStore';
import type { PowerSlot } from '../types/game';

function detectIsTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  );
}

const DOOM_CASTLE_POS: readonly [number, number] = [0, -104];

export const HUD: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const touchMode = useGameStore((s) => s.touchMode);
  const activeHero = useGameStore((s) => s.activeHero);
  const hp = useGameStore((s) => s.hp);
  const maxHp = useGameStore((s) => s.maxHp);
  const energy = useGameStore((s) => s.energy);
  const maxEnergy = useGameStore((s) => s.maxEnergy);
  const isFlying = useGameStore((s) => s.isFlying);
  const isBlocking = useGameStore((s) => s.isBlocking);
  const cooldowns = useGameStore((s) => s.cooldowns);
  const playerPos = useGameStore((s) => s.playerPos);
  const playerYaw = useGameStore((s) => s.playerYaw);
  const activeMission = useGameStore((s) => s.activeMission);
  const nearbyMission = useGameStore((s) => s.nearbyMission);
  const missionStatuses = useGameStore((s) => s.missionStatuses);
  const missionWave = useGameStore((s) => s.missionWave);
  const enemiesRemaining = useGameStore((s) => s.enemiesRemaining);
  const riftAnchorsRemaining = useGameStore((s) => s.riftAnchorsRemaining);
  const bossState = useGameStore((s) => s.bossState);
  const fps = useGameStore((s) => s.fps);
  const muted = useGameStore((s) => s.muted);
  const bannerText = useGameStore((s) => s.bannerText);
  const score = useGameStore((s) => s.score);

  const setScreen = useGameStore((s) => s.setScreen);
  const setCharacterWheelOpen = useGameStore((s) => s.setCharacterWheelOpen);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const setBanner = useGameStore((s) => s.setBanner);
  const startMission = useGameStore((s) => s.startMission);

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectIsTouchDevice());

  useEffect(() => {
    soundManager.ensureInitialized();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = (): void => {
      setViewportWidth(window.innerWidth);
      setIsTouchDevice(detectIsTouchDevice());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!bannerText) return;
    const timer = window.setTimeout(() => {
      setBanner(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [bannerText, setBanner]);

  if (screen !== 'playing') return null;

  const isCompact = viewportWidth < 768;
  const mobileControlsActive = touchMode === 'mobile' || (touchMode === 'auto' && isTouchDevice);

  const hero = CHARACTERS[activeHero];
  const hpPct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
  const energyPct = maxEnergy > 0 ? Math.max(0, Math.min(100, (energy / maxEnergy) * 100)) : 0;
  const completedMissions = MISSION_LIST.filter((m) => missionStatuses[m.id] === 'completed').length;

  const activeMissionDef = activeMission ? MISSIONS[activeMission] : null;
  const nearbyMissionDef = nearbyMission ? MISSIONS[nearbyMission] : null;

  const bossHpPct =
    bossState.maxHp > 0 ? Math.max(0, Math.min(100, (bossState.hp / bossState.maxHp) * 100)) : 0;
  const bossShieldPct =
    bossState.maxShieldHp > 0
      ? Math.max(0, Math.min(100, (bossState.shieldHp / bossState.maxShieldHp) * 100))
      : 0;

  const mapSize = isCompact ? 116 : 154;
  const clampedPlayerX = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, playerPos[0]));
  const clampedPlayerZ = Math.max(-WORLD_HALF_EXTENT, Math.min(WORLD_HALF_EXTENT, playerPos[2]));
  const playerDeg = -(playerYaw * 180) / Math.PI;

  const handleStartNearbyMission = (): void => {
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

  const handlePause = (): void => {
    soundManager.unlock();
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock();
    }
    emitSound('ui-click');
    setScreen('paused');
  };

  const handleToggleMute = (): void => {
    const willUnmute = muted;
    toggleMute();
    if (willUnmute) {
      soundManager.unlock();
      emitSound('ui-click');
    }
  };

  const handleOpenWheel = (): void => {
    soundManager.unlock();
    emitSound('ui-click');
    setCharacterWheelOpen(true);
  };

  const slots: PowerSlot[] = ['basic', 'power1', 'power2', 'ultimate'];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        pointerEvents: 'none',
        color: '#f1f5f9',
      }}
    >
      {/* TOP-LEFT: Hero Status, Vitals, FPS/Score & Mission Objective */}
      <div
        style={{
          position: 'absolute',
          top: isCompact ? 10 : 14,
          left: isCompact ? 10 : 16,
          width: isCompact ? 216 : 292,
          display: 'flex',
          flexDirection: 'column',
          gap: isCompact ? 6 : 8,
          pointerEvents: 'auto',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(155deg, rgba(8, 17, 14, 0.88), rgba(4, 9, 8, 0.92))',
            border: `1px solid ${hero.emissiveColor}66`,
            borderRadius: 12,
            padding: isCompact ? '8px 9px' : '10px 12px',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
          }}
        >
          {/* Hero Badge + FPS/Score */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 6,
              marginBottom: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: hero.emissiveColor,
                  boxShadow: `0 0 10px ${hero.emissiveColor}`,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontWeight: 800,
                  fontSize: isCompact ? 12 : 14,
                  color: '#ffffff',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {hero.name}
              </span>
              {isFlying && (
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 800,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: 'rgba(56, 189, 248, 0.22)',
                    border: '1px solid rgba(56, 189, 248, 0.55)',
                    color: '#7dd3fc',
                  }}
                >
                  FLY
                </span>
              )}
              {isBlocking && (
                <span
                  style={{
                    fontSize: 9,
                    fontWeight: 800,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: 'rgba(16, 185, 129, 0.24)',
                    border: '1px solid rgba(52, 211, 153, 0.6)',
                    color: '#6ee7b7',
                  }}
                >
                  GUARD
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '2px 5px',
                  borderRadius: 5,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  color: fps >= 45 ? '#6ee7b7' : fps >= 28 ? '#fde047' : '#fca5a5',
                }}
              >
                {Math.round(fps)} FPS
              </span>
            </div>
          </div>

          {/* HP Bar */}
          <div style={{ marginBottom: 5 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                fontWeight: 700,
                color: '#cbd5e1',
                marginBottom: 2,
              }}
            >
              <span>HP</span>
              <span>
                {Math.ceil(hp)} / {maxHp}
              </span>
            </div>
            <div
              style={{
                height: isCompact ? 7 : 8,
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.9)',
                overflow: 'hidden',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div
                style={{
                  width: `${hpPct}%`,
                  height: '100%',
                  background:
                    hpPct > 35
                      ? 'linear-gradient(90deg, #dc2626, #ef4444, #f87171)'
                      : 'linear-gradient(90deg, #991b1b, #ef4444)',
                  transition: 'width 120ms linear',
                }}
              />
            </div>
          </div>

          {/* Energy Bar */}
          <div style={{ marginBottom: 6 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                fontWeight: 700,
                color: '#cbd5e1',
                marginBottom: 2,
              }}
            >
              <span>ENERGY</span>
              <span>
                {Math.floor(energy)} / {maxEnergy}
              </span>
            </div>
            <div
              style={{
                height: isCompact ? 6 : 7,
                borderRadius: 999,
                background: 'rgba(15, 23, 42, 0.9)',
                overflow: 'hidden',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div
                style={{
                  width: `${energyPct}%`,
                  height: '100%',
                  background: `linear-gradient(90deg, ${hero.emissiveColor}, #38bdf8)`,
                  transition: 'width 100ms linear',
                }}
              />
            </div>
          </div>

          {/* Score Row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: isCompact ? 10.5 : 11,
              color: '#a7f3d0',
              fontWeight: 700,
            }}
          >
            <span>SCORE: {score.toLocaleString()}</span>
            <span style={{ color: '#94a3b8' }}>CLEARED {completedMissions}/4</span>
          </div>
        </div>

        {/* Active Mission Card */}
        <div
          style={{
            background: 'rgba(7, 15, 12, 0.88)',
            border: activeMissionDef
              ? `1px solid ${activeMissionDef.markerColor}77`
              : '1px solid rgba(16, 185, 129, 0.35)',
            borderRadius: 10,
            padding: isCompact ? '7px 9px' : '9px 11px',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
          }}
        >
          {activeMissionDef ? (
            <>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: activeMissionDef.markerColor,
                  marginBottom: 2,
                }}
              >
                {activeMissionDef.subtitle}
              </div>
              <div
                style={{
                  fontSize: isCompact ? 11 : 12.5,
                  fontWeight: 700,
                  color: '#f8fafc',
                  lineHeight: 1.3,
                }}
              >
                {activeMissionDef.objectiveSummary}
              </div>
              {(activeMissionDef.totalWaves || activeMissionDef.riftAnchors || enemiesRemaining > 0) && (
                <div
                  style={{
                    marginTop: 5,
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#6ee7b7',
                  }}
                >
                  {activeMissionDef.totalWaves ? (
                    <span>
                      Wave {missionWave}/{activeMissionDef.totalWaves}
                    </span>
                  ) : null}
                  {enemiesRemaining > 0 ? <span>• Foes: {enemiesRemaining}</span> : null}
                  {activeMissionDef.riftAnchors ? (
                    <span>• Rift Anchors: {riftAnchorsRemaining}</span>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            <>
              <div
                style={{
                  fontSize: isCompact ? 10.5 : 11.5,
                  fontWeight: 700,
                  color: '#6ee7b7',
                  lineHeight: 1.3,
                }}
              >
                Free Roam — Enter a Mission Beacon
              </div>
              {nearbyMissionDef && (
                <button
                  type="button"
                  onClick={handleStartNearbyMission}
                  style={{
                    marginTop: 6,
                    width: '100%',
                    cursor: 'pointer',
                    padding: isCompact ? '6px 8px' : '7px 10px',
                    borderRadius: 8,
                    border: `1px solid ${nearbyMissionDef.markerColor}`,
                    background: 'rgba(16, 185, 129, 0.22)',
                    color: '#ecfdf5',
                    fontSize: isCompact ? 11 : 12,
                    fontWeight: 800,
                    textAlign: 'left',
                    boxShadow: `0 0 14px ${nearbyMissionDef.markerColor}44`,
                  }}
                >
                  [F] Start: {nearbyMissionDef.title}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* TOP-RIGHT: GTA-style SVG Minimap + Pause & Mute Buttons */}
      <div
        style={{
          position: 'absolute',
          top: isCompact ? 10 : 14,
          right: isCompact ? 10 : 16,
          width: mapSize,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          pointerEvents: 'auto',
        }}
      >
        <div
          style={{
            width: mapSize,
            height: mapSize,
            borderRadius: '50%',
            overflow: 'hidden',
            background: 'radial-gradient(circle, rgba(10, 26, 20, 0.94) 0%, rgba(4, 10, 8, 0.96) 100%)',
            border: '2px solid rgba(52, 211, 153, 0.6)',
            boxShadow: '0 8px 26px rgba(0, 0, 0, 0.65), 0 0 16px rgba(16, 185, 129, 0.2)',
            position: 'relative',
          }}
        >
          <svg
            width={mapSize}
            height={mapSize}
            viewBox={`${-WORLD_HALF_EXTENT - 16} ${-WORLD_HALF_EXTENT - 16} ${(WORLD_HALF_EXTENT + 16) * 2} ${(WORLD_HALF_EXTENT + 16) * 2}`}
            aria-label="World Minimap"
          >
            {/* Radar rings & crosshairs */}
            <circle
              cx={0}
              cy={0}
              r={WORLD_HALF_EXTENT}
              fill="rgba(16, 185, 129, 0.05)"
              stroke="rgba(52, 211, 153, 0.32)"
              strokeWidth={2}
            />
            <circle
              cx={0}
              cy={0}
              r={WORLD_HALF_EXTENT * 0.55}
              fill="none"
              stroke="rgba(52, 211, 153, 0.16)"
              strokeWidth={1.5}
              strokeDasharray="6 6"
            />
            <line
              x1={-WORLD_HALF_EXTENT}
              y1={0}
              x2={WORLD_HALF_EXTENT}
              y2={0}
              stroke="rgba(52, 211, 153, 0.14)"
              strokeWidth={1.5}
            />
            <line
              x1={0}
              y1={-WORLD_HALF_EXTENT}
              x2={0}
              y2={WORLD_HALF_EXTENT}
              stroke="rgba(52, 211, 153, 0.14)"
              strokeWidth={1.5}
            />

            {/* World Bounds Box */}
            <rect
              x={-WORLD_HALF_EXTENT}
              y={-WORLD_HALF_EXTENT}
              width={WORLD_HALF_EXTENT * 2}
              height={WORLD_HALF_EXTENT * 2}
              fill="none"
              stroke="rgba(110, 231, 183, 0.22)"
              strokeWidth={2}
            />

            {/* Doom's Castle Marker */}
            <g transform={`translate(${DOOM_CASTLE_POS[0]}, ${DOOM_CASTLE_POS[1]})`}>
              <polygon
                points="0,-13 11,0 0,13 -11,0"
                fill="rgba(16, 185, 129, 0.35)"
                stroke="#34d399"
                strokeWidth={2.5}
              />
              <rect x={-4} y={-4} width={8} height={8} fill="#10b981" />
            </g>

            {/* 4 Mission Beacons */}
            {MISSION_LIST.map((m) => {
              const status = missionStatuses[m.id];
              const x = m.markerPos[0];
              const z = m.markerPos[2];
              const isCompleted = status === 'completed';
              const isActive = status === 'active';
              return (
                <g key={m.id} transform={`translate(${x}, ${z})`}>
                  {isActive && (
                    <circle
                      cx={0}
                      cy={0}
                      r={14}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={2.5}
                      strokeOpacity={0.9}
                    />
                  )}
                  <circle
                    cx={0}
                    cy={0}
                    r={isCompleted ? 6 : 8.5}
                    fill={isCompleted ? '#10b981' : m.markerColor}
                    fillOpacity={isCompleted ? 0.38 : 0.92}
                    stroke={isCompleted ? '#6ee7b7' : '#ffffff'}
                    strokeWidth={isCompleted ? 1.5 : 2}
                  />
                </g>
              );
            })}

            {/* Active Boss Marker */}
            {bossState.active && (
              <g transform={`translate(${bossState.position[0]}, ${bossState.position[2]})`}>
                <circle cx={0} cy={0} r={12} fill="rgba(239, 68, 68, 0.35)" stroke="#ef4444" strokeWidth={2} />
                <circle cx={0} cy={0} r={5} fill="#ef4444" />
              </g>
            )}

            {/* Player Arrow */}
            <g transform={`translate(${clampedPlayerX}, ${clampedPlayerZ}) rotate(${playerDeg})`}>
              <polygon
                points="0,-13 9,10 0,5 -9,10"
                fill="#ffffff"
                stroke={hero.emissiveColor}
                strokeWidth={2.5}
              />
            </g>
          </svg>

          <div
            style={{
              position: 'absolute',
              top: 3,
              left: '50%',
              transform: 'translateX(-50%)',
              fontSize: 9,
              fontWeight: 900,
              color: '#6ee7b7',
              letterSpacing: '0.08em',
              textShadow: '0 1px 4px #000',
              pointerEvents: 'none',
            }}
          >
            N
          </div>
        </div>

        {/* Pause & Mute Buttons tucked cleanly below Minimap */}
        <div
          style={{
            display: 'flex',
            width: '100%',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <button
            type="button"
            onClick={handlePause}
            aria-label="Pause Game"
            style={{
              flex: 1,
              cursor: 'pointer',
              padding: isCompact ? '5px 6px' : '6px 10px',
              borderRadius: 8,
              border: '1px solid rgba(52, 211, 153, 0.4)',
              background: 'rgba(8, 17, 14, 0.9)',
              color: '#ecfdf5',
              fontSize: isCompact ? 10.5 : 11,
              fontWeight: 700,
            }}
          >
            ⏸ {isCompact ? 'Pause' : 'Esc'}
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            style={{
              cursor: 'pointer',
              padding: isCompact ? '5px 9px' : '6px 10px',
              borderRadius: 8,
              border: muted
                ? '1px solid rgba(248, 113, 113, 0.55)'
                : '1px solid rgba(52, 211, 153, 0.4)',
              background: muted ? 'rgba(69, 10, 10, 0.72)' : 'rgba(8, 17, 14, 0.9)',
              color: muted ? '#fecaca' : '#a7f3d0',
              fontSize: isCompact ? 11 : 12,
              fontWeight: 700,
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      {/* TOP-CENTER: Boss Doom HP + Emerald Arcane Shield + Transient Banner */}
      <div
        style={{
          position: 'absolute',
          top: isCompact ? 190 : 14,
          left: '50%',
          transform: 'translateX(-50%)',
          width: isCompact ? 'calc(100% - 24px)' : 'min(480px, calc(100% - 640px))',
          maxWidth: isCompact ? 360 : 520,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        {bossState.active && (
          <div
            style={{
              width: '100%',
              background: 'linear-gradient(160deg, rgba(8, 18, 14, 0.92), rgba(4, 8, 7, 0.94))',
              border: '1px solid rgba(34, 197, 94, 0.6)',
              borderRadius: 12,
              padding: isCompact ? '8px 10px' : '10px 14px',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.65), 0 0 22px rgba(34, 197, 94, 0.22)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 6,
                marginBottom: 5,
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: isCompact ? 12 : 13.5,
                    fontWeight: 900,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: '#ecfdf5',
                  }}
                >
                  {bossState.name}
                </div>
                <div style={{ fontSize: 10, color: '#6ee7b7', fontWeight: 600 }}>
                  {bossState.subtitle} • Phase {bossState.phase}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                {bossState.maskResonanceActive && (
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: 5,
                      background: 'rgba(192, 132, 252, 0.2)',
                      border: '1px solid rgba(192, 132, 252, 0.65)',
                      color: '#e9d5ff',
                    }}
                  >
                    MASK RESONANCE
                  </span>
                )}
                {bossState.stunnedTimer > 0 && (
                  <span
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      padding: '2px 6px',
                      borderRadius: 5,
                      background: 'rgba(250, 204, 21, 0.22)',
                      border: '1px solid rgba(250, 204, 21, 0.7)',
                      color: '#fef08a',
                    }}
                  >
                    STUNNED {bossState.stunnedTimer.toFixed(1)}s
                  </span>
                )}
              </div>
            </div>

            {/* Emerald Arcane Shield Bar */}
            <div style={{ marginBottom: 4 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: '#6ee7b7',
                  marginBottom: 2,
                }}
              >
                <span>EMERALD ARCANE SHIELD</span>
                <span>
                  {Math.ceil(bossState.shieldHp)} / {bossState.maxShieldHp}
                </span>
              </div>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'rgba(15, 23, 42, 0.9)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${bossShieldPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #059669, #34d399, #a7f3d0)',
                    transition: 'width 100ms linear',
                  }}
                />
              </div>
            </div>

            {/* Boss HP Bar */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 9.5,
                  fontWeight: 700,
                  color: '#fca5a5',
                  marginBottom: 2,
                }}
              >
                <span>SOVEREIGN VITALITY</span>
                <span>
                  {Math.ceil(bossState.hp)} / {bossState.maxHp}
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'rgba(15, 23, 42, 0.9)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${bossHpPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #991b1b, #ef4444, #f97316)',
                    transition: 'width 100ms linear',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {bannerText && (
          <div
            style={{
              padding: isCompact ? '6px 12px' : '8px 18px',
              borderRadius: 999,
              background: 'rgba(6, 18, 13, 0.92)',
              border: '1px solid rgba(52, 211, 153, 0.6)',
              color: '#ecfdf5',
              fontSize: isCompact ? 11 : 12.5,
              fontWeight: 800,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              textAlign: 'center',
              boxShadow: '0 6px 22px rgba(0, 0, 0, 0.6), 0 0 18px rgba(16, 185, 129, 0.28)',
            }}
          >
            {bannerText}
          </div>
        )}
      </div>

      {/* BOTTOM-CENTER: Desktop Ability Bar (Hidden when Mobile Touch Controls are active) */}
      {!mobileControlsActive && (
        <div
          style={{
            position: 'absolute',
            bottom: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 6,
            maxWidth: 'calc(100% - 24px)',
            pointerEvents: 'auto',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'stretch',
              gap: 8,
              background: 'rgba(6, 14, 11, 0.88)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              borderRadius: 14,
              padding: '8px 10px',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.6)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
          >
            {slots.map((slot) => {
              const power = hero.powers[slot];
              const cd = cooldowns[slot];
              const onCd = cd > 0.05;
              const lowEnergy = energy < power.energyCost;
              const disabled = onCd || lowEnergy;

              return (
                <div
                  key={power.id}
                  style={{
                    position: 'relative',
                    minWidth: 108,
                    padding: '7px 10px',
                    borderRadius: 10,
                    background: disabled
                      ? 'rgba(15, 23, 22, 0.68)'
                      : 'rgba(13, 28, 22, 0.92)',
                    border: `1px solid ${disabled ? 'rgba(148, 163, 184, 0.25)' : power.color}`,
                    opacity: disabled ? 0.72 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 900,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: `${power.color}33`,
                        border: `1px solid ${power.color}`,
                        color: '#ffffff',
                      }}
                    >
                      {power.keyLabel}
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8' }}>
                      {power.energyCost > 0 ? `${power.energyCost} EN` : 'FREE'}
                    </span>
                  </div>

                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: '#f8fafc',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {power.name}
                  </div>

                  {onCd && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'rgba(2, 6, 8, 0.72)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 15,
                        fontWeight: 900,
                        color: '#fde047',
                      }}
                    >
                      {cd.toFixed(1)}s
                    </div>
                  )}
                </div>
              );
            })}

            {/* Tab Character Wheel Button */}
            <button
              type="button"
              onClick={handleOpenWheel}
              style={{
                cursor: 'pointer',
                minWidth: 88,
                padding: '7px 10px',
                borderRadius: 10,
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(52, 211, 153, 0.55)',
                color: '#ecfdf5',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 900,
                  padding: '1px 7px',
                  borderRadius: 4,
                  background: 'rgba(16, 185, 129, 0.3)',
                  border: '1px solid #34d399',
                }}
              >
                TAB
              </span>
              <span style={{ fontSize: 11, fontWeight: 800 }}>Heroes</span>
            </button>
          </div>

          <div
            style={{
              fontSize: 10.5,
              color: '#94a3b8',
              background: 'rgba(4, 10, 8, 0.76)',
              padding: '3px 12px',
              borderRadius: 999,
              border: '1px solid rgba(148, 163, 184, 0.18)',
              letterSpacing: '0.03em',
            }}
          >
            WASD Move • Space Jump • {hero.canFly ? 'V / 2×Space Fly • ' : ''}Shift Dodge • RMB Block • [1–6] Hero
          </div>
        </div>
      )}
    </div>
  );
};

export default HUD;
