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

const CHAMFER_MD =
  'polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px)';
const CHAMFER_SM =
  'polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px)';
const OCTAGON_CLIP =
  'polygon(28% 0%, 72% 0%, 100% 28%, 100% 72%, 72% 100%, 28% 100%, 0% 72%, 0% 28%)';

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
  const comboCount = useGameStore((s) => s.comboCount);
  const comboTimer = useGameStore((s) => s.comboTimer);
  const cinematic = useGameStore((s) => s.cinematic);

  const setScreen = useGameStore((s) => s.setScreen);
  const setCharacterWheelOpen = useGameStore((s) => s.setCharacterWheelOpen);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const setBanner = useGameStore((s) => s.setBanner);
  const startMission = useGameStore((s) => s.startMission);
  const endCinematic = useGameStore((s) => s.endCinematic);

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

  // Allow [Space] to skip active mission cinematics cleanly
  useEffect(() => {
    if (screen !== 'playing' || !cinematic?.active) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        endCinematic();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, cinematic?.active, endCinematic]);

  if (screen !== 'playing') return null;

  const isCompact = viewportWidth < 768;
  const mobileControlsActive = touchMode === 'mobile' || (touchMode === 'auto' && isTouchDevice);
  const cinematicActive = Boolean(cinematic?.active);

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

  const mapSize = isCompact ? 104 : 150;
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

  const handleSkipCinematic = (): void => {
    soundManager.unlock();
    emitSound('ui-click');
    endCinematic();
  };

  const slots: PowerSlot[] = ['basic', 'power1', 'power2', 'ultimate'];
  const comboTimerPct = Math.max(0, Math.min(100, (comboTimer / 3.0) * 100));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        pointerEvents: 'none',
        color: 'var(--ink-primary)',
      }}
    >
      {/* CINEMATIC LETTERBOX BARS & TITLE CARD */}
      {cinematicActive && cinematic && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 55,
            pointerEvents: 'none',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Top Letterbox Bar */}
          <div
            style={{
              height: isCompact ? 50 : 68,
              background: 'linear-gradient(180deg, #020405 0%, rgba(4, 8, 9, 0.96) 100%)',
              borderBottom: '1px solid rgba(212, 168, 67, 0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: isCompact ? '0 14px' : '0 28px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  background: '#34d399',
                  transform: 'rotate(45deg)',
                  boxShadow: '0 0 10px #34d399',
                }}
              />
              <span
                style={{
                  fontSize: 10.5,
                  fontWeight: 800,
                  letterSpacing: '0.2em',
                  textTransform: 'uppercase',
                  color: '#d4a843',
                }}
              >
                Incursion Directive
              </span>
            </div>

            <button
              type="button"
              onClick={handleSkipCinematic}
              style={{
                pointerEvents: 'auto',
                cursor: 'pointer',
                clipPath: CHAMFER_SM,
                border: '1px solid rgba(212, 168, 67, 0.65)',
                background: 'rgba(13, 24, 20, 0.9)',
                color: '#fde68a',
                padding: '5px 12px',
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
              }}
            >
              [Space] Skip
            </button>
          </div>

          {/* Bottom Letterbox Bar + Centered Title Card */}
          <div
            style={{
              minHeight: isCompact ? 82 : 96,
              background: 'linear-gradient(0deg, #020405 0%, rgba(4, 8, 9, 0.95) 100%)',
              borderTop: '1px solid rgba(52, 211, 153, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: isCompact ? '10px 16px' : '12px 24px',
              textAlign: 'center',
              gap: 4,
            }}
          >
            <div
              className="font-display doomsday-letterbox-title"
              style={{
                fontSize: isCompact ? 17 : 24,
                fontWeight: 800,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: '#f8fafc',
                textShadow: '0 0 22px rgba(16, 185, 129, 0.5)',
              }}
            >
              {cinematic.title}
            </div>
            <div
              style={{
                fontSize: isCompact ? 11.5 : 13,
                fontWeight: 600,
                letterSpacing: '0.07em',
                color: '#a7f3d0',
              }}
            >
              {cinematic.subtitle}
            </div>
            <div
              style={{
                marginTop: 4,
                width: isCompact ? 180 : 280,
                height: 2,
                background: 'rgba(148, 163, 184, 0.2)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${
                    cinematic.durationSec > 0
                      ? Math.max(0, Math.min(100, (cinematic.remainingSec / cinematic.durationSec) * 100))
                      : 0
                  }%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #34d399, #f5c451)',
                  transition: 'width 80ms linear',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* TOP-LEFT: Chamfered Hero Crest, Vitals with Trailing Damage-Drain Bar, Score & Objective */}
      {!cinematicActive && (
        <div
          style={{
            position: 'absolute',
            top: isCompact ? 8 : 14,
            left: isCompact ? 8 : 16,
            width: isCompact ? 198 : 300,
            display: 'flex',
            flexDirection: 'column',
            gap: isCompact ? 5 : 7,
            pointerEvents: 'auto',
          }}
        >
          {/* Metallic Chamfered Shell */}
          <div
            style={{
              background: `linear-gradient(135deg, ${hero.emissiveColor}99 0%, rgba(212, 168, 67, 0.55) 55%, rgba(16, 185, 129, 0.45) 100%)`,
              padding: 1,
              clipPath: CHAMFER_MD,
              boxShadow: '0 10px 26px rgba(0, 0, 0, 0.6)',
            }}
          >
            <div
              className="latverian-scanlines"
              style={{
                background: 'linear-gradient(160deg, rgba(8, 18, 14, 0.92), rgba(4, 9, 8, 0.96))',
                clipPath: CHAMFER_MD,
                padding: isCompact ? '7px 8px' : '9px 11px',
              }}
            >
              {/* Crest Row */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  marginBottom: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  {/* Geometric Hero Crest */}
                  <div
                    style={{
                      width: isCompact ? 24 : 28,
                      height: isCompact ? 24 : 28,
                      clipPath: OCTAGON_CLIP,
                      background: `radial-gradient(circle, ${hero.emissiveColor}55 0%, rgba(6, 14, 11, 0.95) 85%)`,
                      border: `1px solid ${hero.emissiveColor}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      boxShadow: `inset 0 0 8px ${hero.emissiveColor}66`,
                    }}
                  >
                    <span
                      className="font-display"
                      style={{
                        fontSize: isCompact ? 11 : 12.5,
                        fontWeight: 800,
                        color: '#ffffff',
                      }}
                    >
                      {hero.hotkey}
                    </span>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <div
                      className="font-display"
                      style={{
                        fontWeight: 800,
                        fontSize: isCompact ? 11.5 : 13.5,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        color: '#ffffff',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        lineHeight: 1.1,
                      }}
                    >
                      {hero.name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
                      <span style={{ fontSize: 9.5, color: '#93a89e', fontWeight: 700 }}>
                        {hero.faction}
                      </span>
                      {isFlying && (
                        <span
                          style={{
                            fontSize: 8.5,
                            fontWeight: 800,
                            padding: '0 4px',
                            background: 'rgba(56, 189, 248, 0.24)',
                            border: '1px solid rgba(56, 189, 248, 0.6)',
                            color: '#7dd3fc',
                          }}
                        >
                          FLY
                        </span>
                      )}
                      {isBlocking && (
                        <span
                          style={{
                            fontSize: 8.5,
                            fontWeight: 800,
                            padding: '0 4px',
                            background: 'rgba(16, 185, 129, 0.24)',
                            border: '1px solid rgba(52, 211, 153, 0.6)',
                            color: '#6ee7b7',
                          }}
                        >
                          GUARD
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* FPS Badge */}
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: '2px 6px',
                    clipPath: CHAMFER_SM,
                    background: 'rgba(9, 17, 15, 0.95)',
                    border: '1px solid rgba(212, 168, 67, 0.35)',
                    color: fps >= 45 ? '#6ee7b7' : fps >= 28 ? '#fde047' : '#fca5a5',
                    flexShrink: 0,
                  }}
                >
                  {Math.round(fps)} FPS
                </span>
              </div>

              {/* HP Bar with Animated Trailing White/Amber Damage-Drain Bar */}
              <div style={{ marginBottom: 5 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: '#cbd5e1',
                    marginBottom: 2,
                  }}
                >
                  <span>VITALITY</span>
                  <span>
                    {Math.ceil(hp)} / {maxHp}
                  </span>
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: isCompact ? 8 : 9,
                    background: 'rgba(8, 13, 15, 0.96)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)',
                    overflow: 'hidden',
                  }}
                >
                  {/* Trailing White/Amber Damage Drain Layer */}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: `${hpPct}%`,
                      background: 'linear-gradient(90deg, #fef3c7, #f59e0b)',
                      transition: 'width 680ms cubic-bezier(0.22, 1, 0.36, 1) 180ms',
                    }}
                  />
                  {/* Instant Actual HP Layer */}
                  <div
                    style={{
                      position: 'relative',
                      width: `${hpPct}%`,
                      height: '100%',
                      background:
                        hpPct > 35
                          ? 'linear-gradient(90deg, #991b1b 0%, #ef4444 75%, #fca5a5 100%)'
                          : 'linear-gradient(90deg, #7f1d1d 0%, #dc2626 100%)',
                      transition: 'width 95ms linear',
                    }}
                  />
                </div>
              </div>

              {/* Energy Bar */}
              <div style={{ marginBottom: 5 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: '#cbd5e1',
                    marginBottom: 2,
                  }}
                >
                  <span>ARCANE ENERGY</span>
                  <span>
                    {Math.floor(energy)} / {maxEnergy}
                  </span>
                </div>
                <div
                  style={{
                    position: 'relative',
                    height: isCompact ? 6 : 7,
                    background: 'rgba(8, 13, 15, 0.96)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)',
                    overflow: 'hidden',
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

              {/* Score & Progress Strip */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: isCompact ? 10 : 11,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  color: '#a7f3d0',
                  borderTop: '1px solid rgba(52, 211, 153, 0.16)',
                  paddingTop: 4,
                }}
              >
                <span>SCORE {score.toLocaleString()}</span>
                <span style={{ color: '#d4a843' }}>SECTORS {completedMissions}/4</span>
              </div>
            </div>
          </div>

          {/* Active Mission Objective Tracker */}
          <div
            style={{
              background: activeMissionDef
                ? `${activeMissionDef.markerColor}88`
                : 'rgba(212, 168, 67, 0.4)',
              padding: 1,
              clipPath: CHAMFER_SM,
            }}
          >
            <div
              style={{
                background: 'rgba(6, 13, 11, 0.92)',
                clipPath: CHAMFER_SM,
                padding: isCompact ? '6px 8px' : '8px 10px',
              }}
            >
              {activeMissionDef ? (
                <>
                  <div
                    style={{
                      fontSize: 9.5,
                      fontWeight: 800,
                      letterSpacing: '0.1em',
                      textTransform: 'uppercase',
                      color: activeMissionDef.markerColor,
                      marginBottom: 2,
                    }}
                  >
                    {activeMissionDef.subtitle}
                  </div>
                  <div
                    style={{
                      fontSize: isCompact ? 10.5 : 12,
                      fontWeight: 700,
                      color: '#f8fafc',
                      lineHeight: 1.25,
                    }}
                  >
                    {activeMissionDef.objectiveSummary}
                  </div>
                  {(activeMissionDef.totalWaves || activeMissionDef.riftAnchors || enemiesRemaining > 0) && (
                    <div
                      style={{
                        marginTop: 4,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 6,
                        fontSize: 10,
                        fontWeight: 800,
                        color: '#6ee7b7',
                      }}
                    >
                      {activeMissionDef.totalWaves ? (
                        <span>
                          WAVE {missionWave}/{activeMissionDef.totalWaves}
                        </span>
                      ) : null}
                      {enemiesRemaining > 0 ? <span>FOES: {enemiesRemaining}</span> : null}
                      {activeMissionDef.riftAnchors ? (
                        <span>ANCHORS: {riftAnchorsRemaining}</span>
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
                      lineHeight: 1.25,
                    }}
                  >
                    Free Roam — Enter a Mission Beacon
                  </div>
                  {nearbyMissionDef && (
                    <button
                      type="button"
                      onClick={handleStartNearbyMission}
                      style={{
                        marginTop: 5,
                        width: '100%',
                        cursor: 'pointer',
                        padding: isCompact ? '5px 7px' : '6px 9px',
                        clipPath: CHAMFER_SM,
                        border: `1px solid ${nearbyMissionDef.markerColor}`,
                        background: 'rgba(16, 185, 129, 0.25)',
                        color: '#ecfdf5',
                        fontSize: isCompact ? 10.5 : 11.5,
                        fontWeight: 800,
                        textAlign: 'left',
                      }}
                    >
                      [F] Start: {nearbyMissionDef.title}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP-RIGHT: Octagonal Tactical Radar Minimap + Pause & Audio Triggers */}
      {!cinematicActive && (
        <div
          style={{
            position: 'absolute',
            top: isCompact ? 8 : 14,
            right: isCompact ? 8 : 16,
            width: mapSize,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 5,
            pointerEvents: 'auto',
          }}
        >
          {/* Octagonal Radar Frame */}
          <div
            style={{
              width: mapSize,
              height: mapSize,
              clipPath: OCTAGON_CLIP,
              background: 'linear-gradient(135deg, rgba(212, 168, 67, 0.78), rgba(52, 211, 153, 0.65))',
              padding: 2,
              boxShadow: '0 10px 26px rgba(0, 0, 0, 0.68)',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                clipPath: OCTAGON_CLIP,
                background: 'radial-gradient(circle, rgba(10, 26, 20, 0.95) 0%, rgba(3, 8, 7, 0.98) 100%)',
                position: 'relative',
              }}
            >
              <svg
                width="100%"
                height="100%"
                viewBox={`${-WORLD_HALF_EXTENT - 16} ${-WORLD_HALF_EXTENT - 16} ${(WORLD_HALF_EXTENT + 16) * 2} ${(WORLD_HALF_EXTENT + 16) * 2}`}
                aria-label="Tactical Radar Minimap"
              >
                <circle
                  cx={0}
                  cy={0}
                  r={WORLD_HALF_EXTENT}
                  fill="rgba(16, 185, 129, 0.05)"
                  stroke="rgba(52, 211, 153, 0.35)"
                  strokeWidth={2}
                />
                <circle
                  cx={0}
                  cy={0}
                  r={WORLD_HALF_EXTENT * 0.55}
                  fill="none"
                  stroke="rgba(212, 168, 67, 0.2)"
                  strokeWidth={1.5}
                  strokeDasharray="6 6"
                />
                <line
                  x1={-WORLD_HALF_EXTENT}
                  y1={0}
                  x2={WORLD_HALF_EXTENT}
                  y2={0}
                  stroke="rgba(52, 211, 153, 0.16)"
                  strokeWidth={1.5}
                />
                <line
                  x1={0}
                  y1={-WORLD_HALF_EXTENT}
                  x2={0}
                  y2={WORLD_HALF_EXTENT}
                  stroke="rgba(52, 211, 153, 0.16)"
                  strokeWidth={1.5}
                />
                <rect
                  x={-WORLD_HALF_EXTENT}
                  y={-WORLD_HALF_EXTENT}
                  width={WORLD_HALF_EXTENT * 2}
                  height={WORLD_HALF_EXTENT * 2}
                  fill="none"
                  stroke="rgba(110, 231, 183, 0.2)"
                  strokeWidth={2}
                />

                {/* Doom's Castle Marker */}
                <g transform={`translate(${DOOM_CASTLE_POS[0]}, ${DOOM_CASTLE_POS[1]})`}>
                  <polygon
                    points="0,-14 12,0 0,14 -12,0"
                    fill="rgba(16, 185, 129, 0.35)"
                    stroke="#d4a843"
                    strokeWidth={2.5}
                  />
                  <rect x={-4} y={-4} width={8} height={8} fill="#34d399" />
                </g>

                {/* Mission Beacons */}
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
                          r={15}
                          fill="none"
                          stroke="#f5c451"
                          strokeWidth={2.5}
                          strokeOpacity={0.95}
                        />
                      )}
                      <circle
                        cx={0}
                        cy={0}
                        r={isCompleted ? 6 : 8.5}
                        fill={isCompleted ? '#10b981' : m.markerColor}
                        fillOpacity={isCompleted ? 0.38 : 0.95}
                        stroke={isCompleted ? '#6ee7b7' : '#ffffff'}
                        strokeWidth={isCompleted ? 1.5 : 2}
                      />
                    </g>
                  );
                })}

                {/* Active Boss Marker */}
                {bossState.active && (
                  <g transform={`translate(${bossState.position[0]}, ${bossState.position[2]})`}>
                    <circle cx={0} cy={0} r={13} fill="rgba(239, 68, 68, 0.35)" stroke="#ef4444" strokeWidth={2.5} />
                    <circle cx={0} cy={0} r={5} fill="#ef4444" />
                  </g>
                )}

                {/* Directional Player Chevron */}
                <g transform={`translate(${clampedPlayerX}, ${clampedPlayerZ}) rotate(${playerDeg})`}>
                  <polygon
                    points="0,-14 10,11 0,5 -10,11"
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
                  color: '#f5c451',
                  letterSpacing: '0.1em',
                  textShadow: '0 1px 4px #000',
                  pointerEvents: 'none',
                }}
              >
                N
              </div>
            </div>
          </div>

          {/* Pause & Audio Triggers */}
          <div
            style={{
              display: 'flex',
              width: '100%',
              gap: 5,
            }}
          >
            <button
              type="button"
              onClick={handlePause}
              aria-label="Pause Game"
              style={{
                flex: 1,
                cursor: 'pointer',
                padding: isCompact ? '4px 6px' : '5px 8px',
                clipPath: CHAMFER_SM,
                border: '1px solid rgba(52, 211, 153, 0.42)',
                background: 'rgba(8, 17, 14, 0.92)',
                color: '#ecfdf5',
                fontSize: isCompact ? 10 : 11,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              {isCompact ? 'Pause' : 'Pause [Esc]'}
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              style={{
                cursor: 'pointer',
                padding: isCompact ? '4px 8px' : '5px 9px',
                clipPath: CHAMFER_SM,
                border: muted
                  ? '1px solid rgba(239, 68, 68, 0.55)'
                  : '1px solid rgba(212, 168, 67, 0.45)',
                background: muted ? 'rgba(69, 10, 10, 0.78)' : 'rgba(8, 17, 14, 0.92)',
                color: muted ? '#fecaca' : '#fde68a',
                fontSize: isCompact ? 10 : 11,
                fontWeight: 800,
              }}
            >
              {muted ? 'MUTE' : 'SFX'}
            </button>
          </div>
        </div>
      )}

      {/* TOP-CENTER: Boss Doom Health + Arcane Shield Gauge with Phase Indicators & Transient Banner */}
      {!cinematicActive && (
        <div
          style={{
            position: 'absolute',
            top: isCompact ? 222 : 14,
            left: '50%',
            transform: 'translateX(-50%)',
            width: isCompact ? 'calc(100% - 16px)' : 'min(490px, calc(100% - 660px))',
            maxWidth: isCompact ? 374 : 520,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 7,
            pointerEvents: 'none',
          }}
        >
          {bossState.active && (
            <div
              style={{
                width: '100%',
                background: 'linear-gradient(135deg, rgba(212, 168, 67, 0.7), rgba(16, 185, 129, 0.65))',
                padding: 1,
                clipPath: CHAMFER_MD,
                boxShadow: '0 12px 30px rgba(0, 0, 0, 0.7)',
              }}
            >
              <div
                className="latverian-scanlines"
                style={{
                  background: 'linear-gradient(170deg, rgba(8, 18, 14, 0.95), rgba(4, 8, 7, 0.97))',
                  clipPath: CHAMFER_MD,
                  padding: isCompact ? '7px 10px' : '9px 14px',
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
                      className="font-display"
                      style={{
                        fontSize: isCompact ? 12 : 14,
                        fontWeight: 800,
                        letterSpacing: '0.09em',
                        textTransform: 'uppercase',
                        color: '#f8fafc',
                      }}
                    >
                      {bossState.name}
                    </div>
                    <div style={{ fontSize: 10, color: '#6ee7b7', fontWeight: 700 }}>
                      {bossState.subtitle}
                    </div>
                  </div>

                  {/* Phase Pips + Status Badges */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <span style={{ fontSize: 9.5, fontWeight: 800, color: '#d4a843', marginRight: 2 }}>
                        PHASE
                      </span>
                      {([1, 2, 3] as const).map((phaseNum) => {
                        const reached = bossState.phase >= phaseNum;
                        const current = bossState.phase === phaseNum;
                        return (
                          <span
                            key={phaseNum}
                            style={{
                              width: 16,
                              height: 14,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 9.5,
                              fontWeight: 900,
                              clipPath: CHAMFER_SM,
                              background: current
                                ? '#d4a843'
                                : reached
                                  ? 'rgba(16, 185, 129, 0.3)'
                                  : 'rgba(15, 23, 30, 0.85)',
                              color: current ? '#040809' : reached ? '#a7f3d0' : '#64748b',
                              border: current
                                ? '1px solid #fef08a'
                                : '1px solid rgba(148, 163, 184, 0.25)',
                            }}
                          >
                            {phaseNum}
                          </span>
                        );
                      })}
                    </div>

                    {bossState.maskResonanceActive && (
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          padding: '2px 6px',
                          clipPath: CHAMFER_SM,
                          background: 'rgba(192, 132, 252, 0.22)',
                          border: '1px solid rgba(192, 132, 252, 0.7)',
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
                          clipPath: CHAMFER_SM,
                          background: 'rgba(245, 196, 81, 0.25)',
                          border: '1px solid rgba(245, 196, 81, 0.75)',
                          color: '#fef08a',
                        }}
                      >
                        STUNNED {bossState.stunnedTimer.toFixed(1)}s
                      </span>
                    )}
                  </div>
                </div>

                {/* Emerald Arcane Shield Gauge */}
                <div style={{ marginBottom: 4 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 9.5,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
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
                      background: 'rgba(8, 13, 15, 0.95)',
                      clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)',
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

                {/* Boss Vitality Gauge with Trailing Drain */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 9.5,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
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
                      position: 'relative',
                      height: 8,
                      background: 'rgba(8, 13, 15, 0.95)',
                      clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: `${bossHpPct}%`,
                        background: 'linear-gradient(90deg, #fef3c7, #f59e0b)',
                        transition: 'width 680ms cubic-bezier(0.22, 1, 0.36, 1) 180ms',
                      }}
                    />
                    <div
                      style={{
                        position: 'relative',
                        width: `${bossHpPct}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #991b1b, #ef4444, #f97316)',
                        transition: 'width 100ms linear',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {bannerText && (
            <div
              className="latverian-slant"
              style={{
                padding: isCompact ? '5px 14px' : '7px 22px',
                background: 'linear-gradient(90deg, rgba(6, 18, 13, 0.94), rgba(14, 34, 25, 0.94))',
                borderTop: '1px solid rgba(212, 168, 67, 0.65)',
                borderBottom: '1px solid rgba(52, 211, 153, 0.65)',
                color: '#ecfdf5',
                fontSize: isCompact ? 10.5 : 12,
                fontWeight: 800,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                textAlign: 'center',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
              }}
            >
              {bannerText}
            </div>
          )}
        </div>
      )}

      {/* RIGHT-MID EDGE: Dynamic Combo Counter Badge */}
      {!cinematicActive && comboCount >= 2 && (
        <div
          key={comboCount}
          className="doomsday-combo-pop"
          style={{
            position: 'absolute',
            right: isCompact ? 10 : 20,
            top: isCompact ? '43%' : '42%',
            pointerEvents: 'none',
          }}
        >
          <div
            className="latverian-slant"
            style={{
              background: 'linear-gradient(135deg, rgba(245, 196, 81, 0.85), rgba(16, 185, 129, 0.7))',
              padding: 1,
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(155deg, rgba(14, 28, 21, 0.95), rgba(5, 10, 9, 0.97))',
                padding: isCompact ? '6px 14px 6px 16px' : '8px 18px 8px 20px',
                textAlign: 'right',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  justifyContent: 'flex-end',
                  gap: 6,
                }}
              >
                <span
                  className="font-display"
                  style={{
                    fontSize: isCompact ? 22 : 28,
                    fontWeight: 900,
                    lineHeight: 1,
                    color: '#f5c451',
                    textShadow: '0 0 14px rgba(245, 196, 81, 0.55)',
                  }}
                >
                  x{comboCount}
                </span>
                <span
                  style={{
                    fontSize: isCompact ? 10 : 11.5,
                    fontWeight: 900,
                    letterSpacing: '0.12em',
                    color: '#6ee7b7',
                    textTransform: 'uppercase',
                  }}
                >
                  DOOMSDAY COMBO
                </span>
              </div>
              <div
                style={{
                  marginTop: 4,
                  height: 3,
                  width: '100%',
                  background: 'rgba(148, 163, 184, 0.2)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${comboTimerPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #34d399, #f5c451)',
                    transition: 'width 80ms linear',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM-CENTER: Desktop Chamfered Ability Bar */}
      {!mobileControlsActive && !cinematicActive && (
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
              background: 'linear-gradient(135deg, rgba(212, 168, 67, 0.5), rgba(16, 185, 129, 0.45))',
              padding: 1,
              clipPath: CHAMFER_MD,
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div
              className="latverian-scanlines"
              style={{
                display: 'flex',
                alignItems: 'stretch',
                gap: 7,
                background: 'rgba(6, 14, 11, 0.92)',
                clipPath: CHAMFER_MD,
                padding: '7px 10px',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              {slots.map((slot) => {
                const power = hero.powers[slot];
                const cd = cooldowns[slot];
                const onCd = cd > 0.05;
                const cdRatio = power.cooldownSec > 0 ? Math.max(0, Math.min(1, cd / power.cooldownSec)) : 0;
                const lowEnergy = energy < power.energyCost;
                const disabled = onCd || lowEnergy;

                return (
                  <div
                    key={power.id}
                    style={{
                      position: 'relative',
                      minWidth: 112,
                      padding: '6px 10px',
                      clipPath: CHAMFER_SM,
                      background: disabled ? 'rgba(11, 18, 17, 0.85)' : 'rgba(13, 28, 22, 0.95)',
                      boxShadow: `inset 0 0 0 1px ${disabled ? 'rgba(148, 163, 184, 0.22)' : power.color}`,
                      opacity: disabled ? 0.78 : 1,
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
                        position: 'relative',
                        zIndex: 2,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 900,
                          padding: '1px 6px',
                          background: `${power.color}30`,
                          border: `1px solid ${power.color}`,
                          color: '#ffffff',
                        }}
                      >
                        {power.keyLabel}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: lowEnergy ? '#fca5a5' : '#94a3b8',
                        }}
                      >
                        {power.energyCost > 0 ? `${power.energyCost} EN` : 'FREE'}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 700,
                        color: '#f8fafc',
                        whiteSpace: 'nowrap',
                        position: 'relative',
                        zIndex: 2,
                      }}
                    >
                      {power.name}
                    </div>

                    {/* Cooldown Sweep Overlay */}
                    {onCd && (
                      <>
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            background: 'rgba(3, 7, 9, 0.78)',
                            zIndex: 3,
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            bottom: 0,
                            height: `${cdRatio * 100}%`,
                            background: `linear-gradient(180deg, ${power.color}44 0%, rgba(245, 196, 81, 0.2) 100%)`,
                            borderTop: `1px solid ${power.color}`,
                            zIndex: 4,
                            transition: 'height 80ms linear',
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            inset: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 15,
                            fontWeight: 900,
                            color: '#fde68a',
                            textShadow: '0 2px 8px #000',
                            zIndex: 5,
                          }}
                        >
                          {cd.toFixed(1)}s
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {/* TAB Hero Wheel Trigger */}
              <button
                type="button"
                onClick={handleOpenWheel}
                style={{
                  cursor: 'pointer',
                  minWidth: 88,
                  padding: '6px 10px',
                  clipPath: CHAMFER_SM,
                  border: 'none',
                  background: 'rgba(16, 185, 129, 0.2)',
                  boxShadow: 'inset 0 0 0 1px rgba(212, 168, 67, 0.65)',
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
                    fontSize: 10,
                    fontWeight: 900,
                    padding: '1px 7px',
                    background: 'rgba(212, 168, 67, 0.25)',
                    border: '1px solid #d4a843',
                    color: '#fde68a',
                  }}
                >
                  TAB
                </span>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Heroes
                </span>
              </button>
            </div>
          </div>

          <div
            className="latverian-slant"
            style={{
              fontSize: 10.5,
              color: '#93a89e',
              background: 'rgba(4, 10, 8, 0.82)',
              padding: '3px 14px',
              borderTop: '1px solid rgba(148, 163, 184, 0.2)',
              letterSpacing: '0.04em',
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
