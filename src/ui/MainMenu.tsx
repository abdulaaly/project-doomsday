import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS, HERO_LIST } from '../data/characters';
import { MISSION_LIST } from '../data/missions';
import { useGameStore } from '../store/useGameStore';
import type { HeroId, QualityPreset, TouchMode } from '../types/game';

const FACTION_COLORS: Record<'Avengers' | 'X-Men' | 'Villain', { bg: string; border: string; text: string }> = {
  Avengers: { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.45)', text: '#7dd3fc' },
  'X-Men': { bg: 'rgba(250, 204, 21, 0.14)', border: 'rgba(250, 204, 21, 0.45)', text: '#fde047' },
  Villain: { bg: 'rgba(34, 197, 94, 0.16)', border: 'rgba(34, 197, 94, 0.5)', text: '#4ade80' },
};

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

  useEffect(() => {
    soundManager.ensureInitialized();
  }, []);

  useEffect(() => {
    setPreviewHeroId(activeHero);
  }, [activeHero]);

  if (screen === 'playing') return null;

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
      ? `All 4 Incursion Missions Cleared • Final Score: ${score.toLocaleString()}`
      : screen === 'defeat'
        ? `Latverian Arcane Forces Prevailed • Score: ${score.toLocaleString()}`
        : screen === 'paused'
          ? `Missions Cleared: ${completedCount}/4 • Current Score: ${score.toLocaleString()}`
          : 'OPEN-WORLD 3D MULTIVERSAL ACTION TRIBUTE';

  const accentBorder =
    screen === 'defeat'
      ? 'rgba(239, 68, 68, 0.55)'
      : screen === 'victory'
        ? 'rgba(250, 204, 21, 0.6)'
        : 'rgba(16, 185, 129, 0.5)';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        overflowY: 'auto',
        overflowX: 'hidden',
        background:
          'radial-gradient(circle at 50% 18%, rgba(16, 185, 129, 0.22) 0%, rgba(7, 17, 13, 0.94) 48%, rgba(3, 6, 7, 0.98) 100%)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '12px 14px 14px',
        color: '#ecfdf5',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 960,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          margin: 'auto 0',
        }}
      >
        {/* Heroic Header Card */}
        <section
          style={{
            background: 'linear-gradient(155deg, rgba(10, 22, 17, 0.94), rgba(5, 10, 9, 0.96))',
            border: `1px solid ${accentBorder}`,
            borderRadius: 14,
            padding: '14px 18px 12px',
            boxShadow: '0 20px 55px rgba(0, 0, 0, 0.72), 0 0 36px rgba(16, 185, 129, 0.16)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 12px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.12)',
              border: '1px solid rgba(52, 211, 153, 0.35)',
              color: '#6ee7b7',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              marginBottom: 10,
            }}
          >
            <span>INCURSION PROTOCOL</span>
            <span style={{ opacity: 0.5 }}>•</span>
            <span>6 PLAYABLE LEGENDS</span>
          </div>

          <h1
            style={{
              margin: 0,
              fontSize: 'clamp(1.75rem, 5vw, 3.1rem)',
              fontWeight: 900,
              letterSpacing: '0.12em',
              lineHeight: 1.08,
              textTransform: 'uppercase',
              background:
                screen === 'defeat'
                  ? 'linear-gradient(90deg, #fca5a5, #ef4444, #f87171)'
                  : screen === 'victory'
                    ? 'linear-gradient(90deg, #fef08a, #4ade80, #38bdf8)'
                    : 'linear-gradient(90deg, #ecfdf5 0%, #34d399 48%, #10b981 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              textShadow: '0 0 28px rgba(16, 185, 129, 0.25)',
            }}
          >
            {stateHeadline}
          </h1>

          <p
            style={{
              margin: '4px 0 12px',
              color: '#a7f3d0',
              fontSize: 'clamp(0.78rem, 2vw, 0.92rem)',
              letterSpacing: '0.08em',
              fontWeight: 600,
            }}
          >
            {stateSubheadline}
          </p>

          {/* Primary Actions */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 12,
            }}
          >
            <button
              type="button"
              onClick={handlePrimaryPlay}
              style={{
                cursor: 'pointer',
                padding: '13px 28px',
                borderRadius: 10,
                border: '1px solid #34d399',
                background: 'linear-gradient(135deg, #059669 0%, #10b981 55%, #047857 100%)',
                color: '#03120c',
                fontWeight: 900,
                fontSize: 15,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                boxShadow: '0 0 24px rgba(16, 185, 129, 0.45)',
              }}
            >
              {screen === 'paused'
                ? '▶ Resume Incursion'
                : screen === 'menu'
                  ? '▶ Play Incursion'
                  : '↻ Restart Mission Run'}
            </button>

            {screen === 'paused' && (
              <button
                type="button"
                onClick={handleRestart}
                style={{
                  cursor: 'pointer',
                  padding: '13px 22px',
                  borderRadius: 10,
                  border: '1px solid rgba(52, 211, 153, 0.45)',
                  background: 'rgba(15, 32, 25, 0.9)',
                  color: '#d1fae5',
                  fontWeight: 700,
                  fontSize: 14,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                ↻ Restart Mission Run
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              style={{
                cursor: 'pointer',
                padding: '13px 18px',
                borderRadius: 10,
                border: muted
                  ? '1px solid rgba(248, 113, 113, 0.55)'
                  : '1px solid rgba(52, 211, 153, 0.4)',
                background: muted ? 'rgba(69, 10, 10, 0.55)' : 'rgba(12, 26, 20, 0.88)',
                color: muted ? '#fecaca' : '#a7f3d0',
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
              }}
            >
              {muted ? '🔇 Audio: Muted' : '🔊 Audio: Active'}
            </button>
          </div>
        </section>

        {/* Settings Row: Graphics Quality & Controls Mode */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12,
          }}
        >
          <div
            style={{
              background: 'rgba(8, 16, 13, 0.9)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              borderRadius: 12,
              padding: 10,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#6ee7b7',
                marginBottom: 8,
              }}
            >
              Graphics Quality
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(
                [
                  { id: 'low', label: 'Low — 8GB Laptop / Mobile' },
                  { id: 'high', label: 'High — Bloom & Full VFX' },
                ] as const
              ).map((opt) => {
                const selected = quality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleQualityChange(opt.id)}
                    style={{
                      cursor: 'pointer',
                      textAlign: 'left',
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: selected
                        ? '1px solid #34d399'
                        : '1px solid rgba(148, 163, 184, 0.22)',
                      background: selected
                        ? 'rgba(16, 185, 129, 0.2)'
                        : 'rgba(15, 23, 21, 0.72)',
                      color: selected ? '#ecfdf5' : '#94a3b8',
                      fontWeight: selected ? 700 : 500,
                      fontSize: 13,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>{opt.label}</span>
                    {selected && <span style={{ color: '#34d399', fontSize: 12 }}>● ACTIVE</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(8, 16, 13, 0.9)',
              border: '1px solid rgba(16, 185, 129, 0.28)',
              borderRadius: 12,
              padding: 10,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#6ee7b7',
                marginBottom: 8,
              }}
            >
              Controls Mode
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'desktop', label: 'Desktop' },
                  { id: 'mobile', label: 'Mobile Touch' },
                ] as const
              ).map((mode) => {
                const selected = touchMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleTouchModeChange(mode.id)}
                    style={{
                      cursor: 'pointer',
                      padding: '10px 8px',
                      borderRadius: 8,
                      border: selected
                        ? '1px solid #34d399'
                        : '1px solid rgba(148, 163, 184, 0.22)',
                      background: selected
                        ? 'rgba(16, 185, 129, 0.2)'
                        : 'rgba(15, 23, 21, 0.72)',
                      color: selected ? '#ecfdf5' : '#94a3b8',
                      fontWeight: selected ? 700 : 500,
                      fontSize: 12,
                      textAlign: 'center',
                    }}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
            <p
              style={{
                margin: '10px 0 0',
                fontSize: 11.5,
                lineHeight: 1.45,
                color: '#9ca3af',
              }}
            >
              Desktop: WASD Move • Mouse Aim • LMB / Q / E / R Powers • Tab Hero Wheel • F Start Mission • Esc Pause.
            </p>
          </div>
        </section>

          {/* Hero Quick Roster Preview */}
        <section
          style={{
            background: 'rgba(8, 16, 13, 0.92)',
            border: '1px solid rgba(16, 185, 129, 0.28)',
            borderRadius: 12,
            padding: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#6ee7b7',
              }}
            >
              Hero Quick Roster {screen === 'paused' ? '(Click to Switch Now)' : '(Click to Inspect Kit)'}
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              Hotkeys [1]–[6] or [Tab] Wheel in-game
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
              gap: 8,
            }}
          >
            {HERO_LIST.map((hero) => {
              const selected = hero.id === previewHeroId;
              const factionStyle = FACTION_COLORS[hero.faction];
              return (
                <button
                  key={hero.id}
                  type="button"
                  onClick={() => handleSelectPreviewHero(hero.id)}
                  style={{
                    cursor: 'pointer',
                    textAlign: 'left',
                    padding: '10px 10px 9px',
                    borderRadius: 10,
                    border: selected
                      ? `1px solid ${hero.emissiveColor}`
                      : '1px solid rgba(148, 163, 184, 0.2)',
                    background: selected
                      ? 'rgba(16, 36, 29, 0.95)'
                      : 'rgba(12, 20, 18, 0.78)',
                    boxShadow: selected ? `0 0 16px ${hero.emissiveColor}33` : 'none',
                    color: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '2px 6px',
                        borderRadius: 5,
                        background: factionStyle.bg,
                        border: `1px solid ${factionStyle.border}`,
                        color: factionStyle.text,
                      }}
                    >
                      {hero.faction}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: '#cbd5e1',
                        background: 'rgba(255,255,255,0.08)',
                        padding: '1px 5px',
                        borderRadius: 4,
                      }}
                    >
                      {hero.hotkey}
                    </span>
                  </div>

                  <div style={{ fontWeight: 800, fontSize: 13.5, color: '#ffffff', lineHeight: 1.2 }}>
                    {hero.name}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', lineHeight: 1.2 }}>{hero.title}</div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: hero.emissiveColor,
                        boxShadow: `0 0 8px ${hero.emissiveColor}`,
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontSize: 10.5, color: '#cbd5e1' }}>
                      HP {hero.maxHp} • {hero.canFly ? 'Flight' : 'Ground'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Hero Power Kit Preview */}
          <div
            style={{
              marginTop: 10,
              padding: '10px 12px',
              borderRadius: 9,
              background: 'rgba(4, 10, 8, 0.8)',
              border: `1px solid ${previewHero.emissiveColor}44`,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 8,
            }}
          >
            {(['basic', 'power1', 'power2', 'ultimate'] as const).map((slot) => {
              const p = previewHero.powers[slot];
              return (
                <div key={p.id} style={{ fontSize: 11.5, lineHeight: 1.35 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#f1f5f9' }}>
                    <span
                      style={{
                        fontSize: 10,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: `${p.color}28`,
                        border: `1px solid ${p.color}88`,
                        color: '#ffffff',
                      }}
                    >
                      {p.keyLabel}
                    </span>
                    <span>{p.name}</span>
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>{p.description}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Non-Commercial Open-Source Fan Tribute Disclaimer */}
        <footer
          style={{
            background: 'rgba(6, 13, 11, 0.94)',
            border: '1px solid rgba(52, 211, 153, 0.32)',
            borderRadius: 12,
            padding: '9px 14px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#34d399',
              marginBottom: 2,
            }}
          >
            Non-Commercial Open-Source Fan Tribute Disclaimer
          </div>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              lineHeight: 1.5,
              color: '#cbd5e1',
            }}
          >
            Project DOOMSDAY is a non-commercial, open-source fan-made tribute inspired by{' '}
            <strong style={{ color: '#ecfdf5' }}>Avengers: Doomsday</strong>. All characters, names,
            and lore belong to their respective owners. This project is{' '}
            <strong style={{ color: '#ecfdf5' }}>
              not affiliated with, endorsed by, sponsored by, or connected to Marvel Studios or Disney
            </strong>
            .
          </p>
        </footer>
      </div>
    </div>
  );
};

export default MainMenu;
