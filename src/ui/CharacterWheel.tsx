import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS, HERO_LIST } from '../data/characters';
import { useGameStore } from '../store/useGameStore';
import type { HeroId } from '../types/game';

const FACTION_BADGE: Record<'Avengers' | 'X-Men' | 'Villain', { bg: string; border: string; text: string }> = {
  Avengers: { bg: 'rgba(56, 189, 248, 0.16)', border: 'rgba(56, 189, 248, 0.5)', text: '#7dd3fc' },
  'X-Men': { bg: 'rgba(250, 204, 21, 0.16)', border: 'rgba(250, 204, 21, 0.5)', text: '#fde047' },
  Villain: { bg: 'rgba(34, 197, 94, 0.18)', border: 'rgba(34, 197, 94, 0.55)', text: '#4ade80' },
};

export const CharacterWheel: React.FC = () => {
  const screen = useGameStore((s) => s.screen);
  const characterWheelOpen = useGameStore((s) => s.characterWheelOpen);
  const activeHero = useGameStore((s) => s.activeHero);
  const switchHero = useGameStore((s) => s.switchHero);
  const setCharacterWheelOpen = useGameStore((s) => s.setCharacterWheelOpen);

  const [hoveredHeroId, setHoveredHeroId] = useState<HeroId | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = (): void => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!characterWheelOpen || screen !== 'playing') return null;

  const isCompact = viewportWidth < 520;
  const wheelSize = isCompact ? 344 : 480;
  const center = wheelSize / 2;
  const orbitRadius = isCompact ? 114 : 164;
  const cardWidth = isCompact ? 98 : 134;
  const cardHeight = isCompact ? 76 : 94;
  const hubSize = isCompact ? 112 : 154;

  const focusHero = CHARACTERS[hoveredHeroId ?? activeHero];

  const handleSelectHero = (heroId: HeroId): void => {
    soundManager.unlock();
    switchHero(heroId);
    emitSound('hero-switch');
  };

  const handleClose = (): void => {
    soundManager.unlock();
    emitSound('ui-click');
    setCharacterWheelOpen(false);
  };

  return (
    <div
      onClick={handleClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 45,
        background: 'radial-gradient(circle, rgba(6, 20, 15, 0.72) 0%, rgba(2, 5, 6, 0.86) 100%)',
        backdropFilter: 'blur(7px)',
        WebkitBackdropFilter: 'blur(7px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
      }}
    >
      <div
        style={{
          marginBottom: isCompact ? 8 : 12,
          fontSize: isCompact ? 11 : 12.5,
          fontWeight: 800,
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          color: '#6ee7b7',
          textShadow: '0 2px 10px rgba(0, 0, 0, 0.9)',
        }}
      >
        Select Legend • Tap or Press [1–6]
      </div>

      {/* Radial Wheel Container */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: wheelSize,
          height: wheelSize,
          flexShrink: 0,
        }}
      >
        {/* Decorative SVG Radar Rings */}
        <svg
          width={wheelSize}
          height={wheelSize}
          viewBox={`0 0 ${wheelSize} ${wheelSize}`}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          <circle
            cx={center}
            cy={center}
            r={orbitRadius}
            fill="rgba(8, 22, 17, 0.45)"
            stroke="rgba(52, 211, 153, 0.35)"
            strokeWidth={2}
          />
          <circle
            cx={center}
            cy={center}
            r={orbitRadius + (isCompact ? 42 : 56)}
            fill="none"
            stroke="rgba(16, 185, 129, 0.22)"
            strokeWidth={1.5}
            strokeDasharray="6 6"
          />
          {HERO_LIST.map((hero, idx) => {
            const angle = -Math.PI / 2 + (idx * Math.PI * 2) / HERO_LIST.length;
            const x2 = center + Math.cos(angle) * orbitRadius;
            const y2 = center + Math.sin(angle) * orbitRadius;
            const isActiveOrHover = hero.id === (hoveredHeroId ?? activeHero);
            return (
              <line
                key={hero.id}
                x1={center}
                y1={center}
                x2={x2}
                y2={y2}
                stroke={isActiveOrHover ? hero.emissiveColor : 'rgba(52, 211, 153, 0.18)'}
                strokeWidth={isActiveOrHover ? 2.5 : 1}
              />
            );
          })}
        </svg>

        {/* Center Hub Info */}
        <div
          style={{
            position: 'absolute',
            left: center - hubSize / 2,
            top: center - hubSize / 2,
            width: hubSize,
            height: hubSize,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(12, 28, 22, 0.96) 0%, rgba(5, 11, 9, 0.98) 100%)',
            border: `2px solid ${focusHero.emissiveColor}`,
            boxShadow: `0 0 26px ${focusHero.emissiveColor}44`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            padding: isCompact ? 8 : 12,
          }}
        >
          <span
            style={{
              fontSize: isCompact ? 9 : 10,
              fontWeight: 800,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: focusHero.emissiveColor,
            }}
          >
            {focusHero.faction}
          </span>
          <div
            style={{
              fontSize: isCompact ? 12 : 15,
              fontWeight: 900,
              color: '#ffffff',
              lineHeight: 1.15,
              marginTop: 2,
            }}
          >
            {focusHero.name}
          </div>
          <div
            style={{
              fontSize: isCompact ? 9 : 10.5,
              color: '#94a3b8',
              lineHeight: 1.2,
              marginTop: 2,
            }}
          >
            {focusHero.title}
          </div>
          <button
            type="button"
            onClick={handleClose}
            style={{
              marginTop: isCompact ? 5 : 8,
              cursor: 'pointer',
              padding: isCompact ? '2px 8px' : '3px 10px',
              borderRadius: 999,
              border: '1px solid rgba(148, 163, 184, 0.35)',
              background: 'rgba(15, 23, 42, 0.8)',
              color: '#cbd5e1',
              fontSize: isCompact ? 9 : 10,
              fontWeight: 700,
            }}
          >
            CLOSE
          </button>
        </div>

        {/* 6 Radial Hero Slots */}
        {HERO_LIST.map((hero, idx) => {
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / HERO_LIST.length;
          const x = center + Math.cos(angle) * orbitRadius - cardWidth / 2;
          const y = center + Math.sin(angle) * orbitRadius - cardHeight / 2;
          const isActive = hero.id === activeHero;
          const isHovered = hero.id === hoveredHeroId;
          const badge = FACTION_BADGE[hero.faction];

          return (
            <button
              key={hero.id}
              type="button"
              onClick={() => handleSelectHero(hero.id)}
              onMouseEnter={() => setHoveredHeroId(hero.id)}
              onMouseLeave={() => setHoveredHeroId(null)}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: cardWidth,
                height: cardHeight,
                cursor: 'pointer',
                borderRadius: 12,
                padding: isCompact ? '6px 7px' : '8px 10px',
                border:
                  isActive || isHovered
                    ? `2px solid ${hero.emissiveColor}`
                    : '1px solid rgba(52, 211, 153, 0.35)',
                background:
                  isActive || isHovered
                    ? 'linear-gradient(155deg, rgba(16, 40, 31, 0.96), rgba(6, 14, 11, 0.98))'
                    : 'rgba(7, 15, 12, 0.92)',
                boxShadow:
                  isActive || isHovered
                    ? `0 0 20px ${hero.emissiveColor}55, 0 8px 20px rgba(0,0,0,0.65)`
                    : '0 6px 16px rgba(0, 0, 0, 0.55)',
                color: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    fontSize: isCompact ? 8.5 : 9.5,
                    fontWeight: 800,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: badge.bg,
                    border: `1px solid ${badge.border}`,
                    color: badge.text,
                  }}
                >
                  {hero.faction}
                </span>
                <span
                  style={{
                    fontSize: isCompact ? 9 : 10,
                    fontWeight: 900,
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: 'rgba(255,255,255,0.1)',
                    color: '#e2e8f0',
                  }}
                >
                  {hero.hotkey}
                </span>
              </div>

              <div>
                <div
                  style={{
                    fontSize: isCompact ? 11 : 13,
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.15,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {hero.name}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    fontSize: isCompact ? 8.5 : 9.5,
                    fontWeight: 700,
                    color: hero.canFly ? '#7dd3fc' : '#94a3b8',
                  }}
                >
                  {hero.canFly ? '✈ FLIGHT' : 'GROUND'}
                </span>
                {isActive && (
                  <span
                    style={{
                      fontSize: 8.5,
                      fontWeight: 900,
                      color: hero.emissiveColor,
                    }}
                  >
                    ACTIVE
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default CharacterWheel;
