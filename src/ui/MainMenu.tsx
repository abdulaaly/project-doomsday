import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS, HERO_LIST } from '../data/characters';
import { MISSION_LIST } from '../data/missions';
import { useGameStore } from '../store/useGameStore';
import type { HeroId, QualityPreset, TouchMode } from '../types/game';

const FACTION_ACCENT: Record<'Avengers' | 'X-Men' | 'Villain', string> = {
  Avengers: '#38bdf8',
  'X-Men': '#facc15',
  Villain: '#22c55e',
};

const CHAMFER_LG =
  'polygon(14px 0, calc(100% - 14px) 0, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 14px)';
const CHAMFER_SM =
  'polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px)';

export const MainMenu: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const quality = useGameStore((s) => s.quality);
  const touchMode = useGameStore((s) => s.touchMode);
  const muted = useGameStore((s) => s.muted);
  const activeHero = useGameStore((s) => s.activeHero);
  const score = useGameStore((s) => s.score);
  const missionStatuses = useGameStore((s) => s.missionStatuses);

  const setScreen = useGameStore((s) => s.setScreen);
  const setQuality = useGameStore((s) => s.setQuality);
  const setTouchMode = useGameStore((s) => s.setTouchMode);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const switchHero = useGameStore((s) => s.switchHero);
  const resetRun = useGameStore((s) => s.resetRun);

  const [previewHeroId, setPreviewHeroId] = useState<HeroId>(activeHero);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    soundManager.ensureInitialized();
  }, []);

  useEffect(() => {
    setPreviewHeroId(activeHero);
  }, [activeHero]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = (): void => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (screen === 'playing') return null;

  const isCompact = viewportWidth < 768;
  const completedCount = MISSION_LIST.filter((m) => missionStatuses[m.id] === 'completed').length;
  const previewHero = CHARACTERS[previewHeroId];

  const handlePrimaryPlay = (): void => {
    soundManager.unlock();
    if (screen === 'paused') {
      setScreen('playing');
    } else {
      resetRun();
    }
    emitSound('ui-click');
  };

  const handleRestart = (): void => {
    soundManager.unlock();
    resetRun();
    emitSound('ui-click');
  };

  const handleQualityChange = (next: QualityPreset): void => {
    soundManager.unlock();
    setQuality(next);
    emitSound('ui-click');
  };

  const handleTouchModeChange = (next: TouchMode): void => {
    soundManager.unlock();
    setTouchMode(next);
    emitSound('ui-click');
  };

  const handleToggleMute = (): void => {
    const willUnmute = muted;
    toggleMute();
    if (willUnmute) {
      soundManager.unlock();
      emitSound('ui-click');
    }
  };

  const handleSelectPreviewHero = (id: HeroId): void => {
    soundManager.unlock();
    setPreviewHeroId(id);
    if (screen === 'paused') {
      switchHero(id);
      emitSound('hero-switch');
    } else {
      emitSound('ui-click');
    }
  };

  const stateHeadline =
    screen === 'victory'
      ? 'MULTIVERSE SAVED'
      : screen === 'defeat'
        ? 'FALLEN IN THE INCURSION'
        : screen === 'paused'
          ? 'INCURSION PAUSED'
          : 'PROJECT DOOMSDAY';

  const stateSubheadline =
    screen === 'victory'
      ? `All 4 Incursion Sectors Cleared — Score ${score.toLocaleString()}`
      : screen === 'defeat'
        ? `Latverian Sovereign Forces Prevailed — Score ${score.toLocaleString()}`
        : screen === 'paused'
          ? `Missions Cleared ${completedCount}/4 — Score ${score.toLocaleString()}`
          : 'Battleworld Sovereign Arena • 6 Playable Legends';

  const crestAccent =
    screen === 'defeat' ? '#ef4444' : screen === 'victory' ? '#f5c451' : '#34d399';

  const primaryCtaLabel =
    screen === 'paused'
      ? 'Resume Incursion'
      : screen === 'menu'
        ? 'Enter Battleworld'
        : 'Restart Mission Run';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        overflowY: 'auto',
        overflowX: 'hidden',
        background:
          screen === 'menu'
            ? 'radial-gradient(ellipse at 50% 42%, rgba(4, 9, 8, 0.04) 0%, rgba(4, 9, 8, 0.28) 50%, rgba(3, 6, 7, 0.84) 100%)'
            : 'radial-gradient(ellipse at 50% 42%, rgba(4, 9, 8, 0.35) 0%, rgba(3, 7, 7, 0.78) 65%, rgba(2, 5, 6, 0.92) 100%)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: isCompact ? '10px 10px 10px' : '14px 20px 12px',
        color: 'var(--ink-primary)',
      }}
    >
      {/* TOP CREST: Sharp Sovereign Title Header floating cleanly above the 3D Throne */}
      <header
        style={{
          width: '100%',
          maxWidth: 920,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          pointerEvents: 'none',
          paddingTop: isCompact ? 2 : 4,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            marginBottom: 4,
          }}
        >
          <span
            style={{
              width: isCompact ? 24 : 44,
              height: 1,
              background: `linear-gradient(90deg, transparent, ${crestAccent})`,
            }}
          />
          <svg
            width={isCompact ? 18 : 22}
            height={isCompact ? 18 : 22}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <polygon
              points="12,1 22,8 19,21 5,21 2,8"
              fill="rgba(16, 185, 129, 0.16)"
              stroke={crestAccent}
              strokeWidth="1.6"
            />
            <polygon points="12,5 16,12 12,18 8,12" fill="#d4a843" />
          </svg>
          <span
            className="font-tactical"
            style={{
              fontSize: isCompact ? 10 : 11,
              fontWeight: 700,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: '#d4a843',
              textShadow: '0 2px 10px rgba(0,0,0,0.95)',
            }}
          >
            Latverian Sovereign Incursion
          </span>
          <span
            style={{
              width: isCompact ? 24 : 44,
              height: 1,
              background: `linear-gradient(90deg, ${crestAccent}, transparent)`,
            }}
          />
        </div>

        <h1
          className="font-display"
          style={{
            margin: 0,
            fontSize: isCompact ? 'clamp(1.6rem, 7vw, 2.15rem)' : 'clamp(2.1rem, 4.2vw, 3rem)',
            fontWeight: 800,
            letterSpacing: '0.14em',
            lineHeight: 1.04,
            textTransform: 'uppercase',
            color: screen === 'defeat' ? '#fca5a5' : screen === 'victory' ? '#fef08a' : '#f0fdf7',
            textShadow: `0 4px 24px rgba(0, 0, 0, 0.92), 0 0 28px ${crestAccent}55`,
          }}
        >
          {stateHeadline}
        </h1>

        <p
          style={{
            margin: '4px 0 0',
            fontSize: isCompact ? 11.5 : 13,
            fontWeight: 600,
            letterSpacing: '0.09em',
            color: '#a7f3d0',
            textShadow: '0 2px 12px rgba(0, 0, 0, 0.95)',
          }}
        >
          {stateSubheadline}
        </p>
      </header>

      {/* CENTER STAGE: Deliberately open viewport window showcasing Doctor Doom's orbiting 3D Throne */}
      <div
        aria-hidden="true"
        style={{
          flex: '1 1 auto',
          minHeight: isCompact ? 120 : 150,
          width: '100%',
          pointerEvents: 'none',
        }}
      />

      {/* LOWER TACTICAL CONSOLE & DISCLAIMER */}
      <div
        style={{
          width: '100%',
          maxWidth: 1060,
          display: 'flex',
          flexDirection: 'column',
          gap: isCompact ? 7 : 8,
        }}
      >
        {/* Outer Chamfered Metallic Shell */}
        <div
          style={{
            background:
              'linear-gradient(135deg, rgba(212, 168, 67, 0.55) 0%, rgba(16, 185, 129, 0.45) 50%, rgba(212, 168, 67, 0.4) 100%)',
            padding: 1,
            clipPath: CHAMFER_LG,
            boxShadow: '0 18px 46px rgba(0, 0, 0, 0.72)',
          }}
        >
          <section
            className="latverian-scanlines"
            style={{
              background: 'linear-gradient(180deg, rgba(7, 15, 12, 0.84) 0%, rgba(4, 9, 8, 0.92) 100%)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              clipPath: CHAMFER_LG,
              padding: isCompact ? '10px 10px' : '11px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: isCompact ? 8 : 9,
            }}
          >
            {/* Row 1: Primary CTA + Inline Quality / Controls / Audio Switches */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: isCompact ? 8 : 10,
              }}
            >
              {/* Primary & Secondary CTAs */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  flex: isCompact ? '1 1 100%' : '0 0 auto',
                }}
              >
                <div
                  style={{
                    flex: isCompact ? 1 : '0 0 auto',
                    background: 'linear-gradient(135deg, #f5c451, #34d399)',
                    padding: 1,
                    clipPath: CHAMFER_SM,
                  }}
                >
                  <button
                    type="button"
                    onClick={handlePrimaryPlay}
                    className="font-display"
                    style={{
                      width: '100%',
                      cursor: 'pointer',
                      border: 'none',
                      clipPath: CHAMFER_SM,
                      padding: isCompact ? '10px 16px' : '10px 24px',
                      background:
                        screen === 'defeat'
                          ? 'linear-gradient(135deg, #b91c1c, #ef4444)'
                          : 'linear-gradient(135deg, #047857 0%, #10b981 55%, #059669 100%)',
                      color: screen === 'defeat' ? '#fef2f2' : '#02120b',
                      fontWeight: 800,
                      fontSize: isCompact ? 13 : 14,
                      letterSpacing: '0.12em',
                      textTransform: 'uppercase',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                    }}
                  >
                    <span aria-hidden="true">{screen === 'victory' || screen === 'defeat' ? '↻' : '▶'}</span>
                    <span>{primaryCtaLabel}</span>
                  </button>
                </div>

                {screen === 'paused' && (
                  <button
                    type="button"
                    onClick={handleRestart}
                    style={{
                      cursor: 'pointer',
                      border: '1px solid rgba(52, 211, 153, 0.45)',
                      clipPath: CHAMFER_SM,
                      padding: isCompact ? '10px 11px' : '10px 14px',
                      background: 'rgba(13, 28, 22, 0.9)',
                      color: '#d1fae5',
                      fontWeight: 700,
                      fontSize: 12,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Restart
                  </button>
                )}
              </div>

              {/* Inline Switches: Graphics, Controls, Audio */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: isCompact ? 6 : 10,
                  flex: isCompact ? '1 1 100%' : '1 1 auto',
                  justifyContent: isCompact ? 'space-between' : 'flex-end',
                }}
              >
                {/* Graphics Quality Switch */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(9, 18, 15, 0.9)',
                    border: '1px solid rgba(52, 211, 153, 0.25)',
                    clipPath: CHAMFER_SM,
                    padding: '3px 4px',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: '#93a89e',
                      padding: '0 4px',
                      textTransform: 'uppercase',
                    }}
                  >
                    GFX
                  </span>
                  {(['low', 'high'] as const).map((preset) => {
                    const active = quality === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleQualityChange(preset)}
                        aria-pressed={active}
                        style={{
                          cursor: 'pointer',
                          border: 'none',
                          clipPath: CHAMFER_SM,
                          padding: '4px 9px',
                          background: active ? 'rgba(16, 185, 129, 0.28)' : 'transparent',
                          color: active ? '#6ee7b7' : '#94a3b8',
                          fontWeight: active ? 800 : 600,
                          fontSize: 11.5,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                        }}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {/* Controls Mode Switch */}
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    background: 'rgba(9, 18, 15, 0.9)',
                    border: '1px solid rgba(52, 211, 153, 0.25)',
                    clipPath: CHAMFER_SM,
                    padding: '3px 4px',
                  }}
                >
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      color: '#93a89e',
                      padding: '0 4px',
                      textTransform: 'uppercase',
                    }}
                  >
                    Input
                  </span>
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'desktop', label: 'Desktop' },
                      { id: 'mobile', label: 'Mobile' },
                    ] as const
                  ).map((mode) => {
                    const active = touchMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => handleTouchModeChange(mode.id)}
                        aria-pressed={active}
                        style={{
                          cursor: 'pointer',
                          border: 'none',
                          clipPath: CHAMFER_SM,
                          padding: '4px 8px',
                          background: active ? 'rgba(16, 185, 129, 0.28)' : 'transparent',
                          color: active ? '#6ee7b7' : '#94a3b8',
                          fontWeight: active ? 800 : 600,
                          fontSize: 11.5,
                          letterSpacing: '0.04em',
                        }}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>

                {/* Audio Switch */}
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-pressed={!muted}
                  style={{
                    cursor: 'pointer',
                    clipPath: CHAMFER_SM,
                    padding: '6px 10px',
                    border: muted
                      ? '1px solid rgba(239, 68, 68, 0.5)'
                      : '1px solid rgba(212, 168, 67, 0.45)',
                    background: muted ? 'rgba(69, 10, 10, 0.6)' : 'rgba(12, 24, 19, 0.92)',
                    color: muted ? '#fca5a5' : '#fde68a',
                    fontWeight: 700,
                    fontSize: 11.5,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  {muted ? 'Audio: Off' : 'Audio: On'}
                </button>
              </div>
            </div>

            {/* Row 2: Compact 6-Legend Tactical Selector Strip */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isCompact ? 'repeat(3, minmax(0, 1fr))' : 'repeat(6, minmax(0, 1fr))',
                gap: isCompact ? 5 : 7,
              }}
            >
              {HERO_LIST.map((hero) => {
                const selected = hero.id === previewHeroId;
                const factionColor = FACTION_ACCENT[hero.faction];
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => handleSelectPreviewHero(hero.id)}
                    aria-pressed={selected}
                    style={{
                      cursor: 'pointer',
                      textAlign: 'left',
                      clipPath: CHAMFER_SM,
                      padding: isCompact ? '6px 7px' : '7px 9px',
                      border: 'none',
                      background: selected
                        ? `linear-gradient(155deg, ${hero.emissiveColor}28 0%, rgba(11, 24, 19, 0.96) 100%)`
                        : 'rgba(10, 19, 16, 0.78)',
                      boxShadow: selected
                        ? `inset 0 0 0 1px ${hero.emissiveColor}, inset 3px 0 0 ${hero.emissiveColor}`
                        : `inset 0 0 0 1px rgba(148, 163, 184, 0.16), inset 2px 0 0 ${factionColor}88`,
                      color: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          letterSpacing: '0.06em',
                          color: factionColor,
                          textTransform: 'uppercase',
                        }}
                      >
                        {hero.faction}
                      </span>
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 800,
                          color: selected ? '#f5c451' : '#94a3b8',
                        }}
                      >
                        [{hero.hotkey}]
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: isCompact ? 10.5 : 12.5,
                        fontWeight: 800,
                        color: '#ffffff',
                        lineHeight: 1.12,
                      }}
                    >
                      {hero.name}
                    </div>
                    <div
                      style={{
                        fontSize: 10,
                        color: '#93a89e',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {hero.maxHp} HP • {hero.canFly ? 'Flight' : 'Ground'}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Row 3: Active Kit Tactical Preview Strip */}
            <div
              style={{
                background: 'rgba(5, 11, 9, 0.85)',
                borderLeft: `3px solid ${previewHero.emissiveColor}`,
                borderTop: '1px solid rgba(52, 211, 153, 0.18)',
                padding: isCompact ? '6px 8px' : '7px 11px',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span
                    className="font-display"
                    style={{
                      fontSize: isCompact ? 12 : 13.5,
                      fontWeight: 700,
                      color: previewHero.emissiveColor,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {previewHero.name}
                  </span>
                  <span style={{ fontSize: 11, color: '#93a89e', fontWeight: 600 }}>
                    {previewHero.title}
                  </span>
                </div>
                {!isCompact && (
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>
                    {screen === 'paused' ? 'Selecting switches hero immediately' : 'WASD Move • Mouse Aim • Tab Hero Wheel • Esc Pause'}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isCompact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
                  gap: isCompact ? 5 : 8,
                }}
              >
                {(['basic', 'power1', 'power2', 'ultimate'] as const).map((slot) => {
                  const p = previewHero.powers[slot];
                  return (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        minWidth: 0,
                        padding: '3px 6px',
                        background: 'rgba(13, 24, 20, 0.72)',
                        border: '1px solid rgba(148, 163, 184, 0.14)',
                        clipPath: CHAMFER_SM,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 9.5,
                          fontWeight: 900,
                          padding: '1px 5px',
                          background: `${p.color}28`,
                          border: `1px solid ${p.color}`,
                          color: '#ffffff',
                          flexShrink: 0,
                        }}
                      >
                        {p.keyLabel}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#ecf5f0',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {p.name}
                        </div>
                        {!isCompact && (
                          <div
                            style={{
                              fontSize: 10,
                              color: '#93a89e',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {p.description}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Non-Commercial Open-Source Fan Tribute Disclaimer */}
        <footer
          style={{
            background: 'rgba(4, 9, 8, 0.86)',
            borderTop: '1px solid rgba(212, 168, 67, 0.45)',
            borderBottom: '1px solid rgba(16, 185, 129, 0.3)',
            clipPath: CHAMFER_SM,
            padding: isCompact ? '6px 10px' : '6px 14px',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: isCompact ? 10.5 : 11.5,
              lineHeight: 1.38,
              color: '#cbd5e1',
            }}
          >
            <strong style={{ color: '#34d399', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Non-Commercial Open-Source Fan Tribute
            </strong>{' '}
            — Inspired by <strong style={{ color: '#f8fafc' }}>Avengers: Doomsday</strong>. All characters,
            names, and lore belong to their respective owners. Not affiliated with, endorsed by, sponsored by,
            or connected to Marvel Studios or Disney.
          </p>
        </footer>
      </div>
    </div>
  );
};

export default MainMenu;
