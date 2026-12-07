import React, { useEffect, useState } from 'react';
import { soundManager } from '../audio/SoundManager';
import { emitSound } from '../combat/combatEvents';
import { CHARACTERS, HERO_LIST } from '../data/characters';
import { useGameStore } from '../store/useGameStore';
import type { HeroId } from '../types/game';

const FACTION_ACCENT: Record<'Avengers' | 'X-Men' | 'Villain', string> = {
  Avengers: '#38bdf8',
  'X-Men': '#facc15',
  Villain: '#22c55e',
};

const CHAMFER_SM =
  'polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px)';
const OCTAGON_CLIP =
  'polygon(28% 0%, 72% 0%, 100% 28%, 100% 72%, 72% 100%, 28% 100%, 0% 72%, 0% 28%)';

function sectorWedgePath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const x1 = cx + Math.cos(startAngle) * outerR;
  const y1 = cy + Math.sin(startAngle) * outerR;
  const x2 = cx + Math.cos(endAngle) * outerR;
  const y2 = cy + Math.sin(endAngle) * outerR;
  const x3 = cx + Math.cos(endAngle) * innerR;
  const y3 = cy + Math.sin(endAngle) * innerR;
  const x4 = cx + Math.cos(startAngle) * innerR;
  const y4 = cy + Math.sin(startAngle) * innerR;
  return `M ${x1} ${y1} A ${outerR} ${outerR} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${innerR} ${innerR} 0 0 0 ${x4} ${y4} Z`;
}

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
  const wheelSize = isCompact ? 358 : 530;
  const center = wheelSize / 2;
  const orbitRadius = isCompact ? 120 : 180;
  const plateWidth = isCompact ? 104 : 152;
  const plateHeight = isCompact ? 72 : 94;
  const hubSize = isCompact ? 98 : 148;
  const sectorInnerR = isCompact ? 52 : 78;
  const sectorOuterR = isCompact ? 160 : 234;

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
        background: 'radial-gradient(circle, rgba(6, 18, 14, 0.72) 0%, rgba(2, 5, 6, 0.88) 100%)',
        backdropFilter: 'blur(7px)',
        WebkitBackdropFilter: 'blur(7px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 10,
      }}
    >
      <div
        className="font-display"
        style={{
          marginBottom: isCompact ? 6 : 10,
          fontSize: isCompact ? 11.5 : 13.5,
          fontWeight: 800,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#f5c451',
          textShadow: '0 2px 12px rgba(0, 0, 0, 0.95)',
        }}
      >
        Select Legend • Tap Sector or Press [1–6]
      </div>

      {/* 6-Sector Radial Latverian Selector */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: wheelSize,
          height: wheelSize,
          flexShrink: 0,
        }}
      >
        {/* Interactive 6-Sector SVG Reticle */}
        <svg
          width={wheelSize}
          height={wheelSize}
          viewBox={`0 0 ${wheelSize} ${wheelSize}`}
          style={{ position: 'absolute', inset: 0 }}
        >
          {/* Outer Calibration Ring */}
          <circle
            cx={center}
            cy={center}
            r={sectorOuterR + (isCompact ? 10 : 14)}
            fill="none"
            stroke="rgba(212, 168, 67, 0.28)"
            strokeWidth={1.5}
            strokeDasharray="8 5"
          />

          {HERO_LIST.map((hero, idx) => {
            const step = (Math.PI * 2) / HERO_LIST.length;
            const midAngle = -Math.PI / 2 + idx * step;
            const gapRad = 0.032;
            const startAngle = midAngle - step / 2 + gapRad;
            const endAngle = midAngle + step / 2 - gapRad;
            const isSelected = hero.id === activeHero;
            const isHovered = hero.id === hoveredHeroId;
            const isHighlighted = isSelected || isHovered;

            return (
              <g
                key={hero.id}
                style={{ cursor: 'pointer' }}
                onClick={() => handleSelectHero(hero.id)}
                onMouseEnter={() => setHoveredHeroId(hero.id)}
                onMouseLeave={() => setHoveredHeroId(null)}
              >
                <path
                  d={sectorWedgePath(center, center, sectorInnerR, sectorOuterR, startAngle, endAngle)}
                  fill={isHighlighted ? `${hero.emissiveColor}28` : 'rgba(7, 15, 12, 0.62)'}
                  stroke={isHighlighted ? hero.emissiveColor : 'rgba(52, 211, 153, 0.28)'}
                  strokeWidth={isHighlighted ? 2 : 1}
                />
                <line
                  x1={center + Math.cos(midAngle) * sectorInnerR}
                  y1={center + Math.sin(midAngle) * sectorInnerR}
                  x2={center + Math.cos(midAngle) * orbitRadius}
                  y2={center + Math.sin(midAngle) * orbitRadius}
                  stroke={isHighlighted ? hero.emissiveColor : 'rgba(212, 168, 67, 0.25)'}
                  strokeWidth={isHighlighted ? 2 : 1}
                />
              </g>
            );
          })}
        </svg>

        {/* Center Octagonal Tactical Core */}
        <div
          style={{
            position: 'absolute',
            left: center - hubSize / 2,
            top: center - hubSize / 2,
            width: hubSize,
            height: hubSize,
            clipPath: OCTAGON_CLIP,
            background: `linear-gradient(135deg, ${focusHero.emissiveColor}, #d4a843)`,
            padding: 2,
            boxShadow: `0 0 28px ${focusHero.emissiveColor}55`,
          }}
        >
          <div
            className="latverian-scanlines"
            style={{
              width: '100%',
              height: '100%',
              clipPath: OCTAGON_CLIP,
              background: 'radial-gradient(circle, rgba(12, 27, 21, 0.98) 0%, rgba(4, 9, 8, 0.99) 100%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              padding: isCompact ? 6 : 10,
            }}
          >
            <span
              style={{
                fontSize: isCompact ? 8.5 : 9.5,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: focusHero.emissiveColor,
              }}
            >
              {focusHero.faction}
            </span>
            <div
              className="font-display"
              style={{
                fontSize: isCompact ? 11 : 14.5,
                fontWeight: 800,
                color: '#ffffff',
                lineHeight: 1.15,
                marginTop: 2,
                textTransform: 'uppercase',
              }}
            >
              {focusHero.name}
            </div>
            <div
              style={{
                fontSize: isCompact ? 8.5 : 10,
                color: '#93a89e',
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
                marginTop: isCompact ? 4 : 7,
                cursor: 'pointer',
                padding: isCompact ? '2px 8px' : '3px 12px',
                clipPath: CHAMFER_SM,
                border: '1px solid rgba(212, 168, 67, 0.55)',
                background: 'rgba(13, 25, 20, 0.9)',
                color: '#fde68a',
                fontSize: isCompact ? 8.5 : 9.5,
                fontWeight: 800,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              Close
            </button>
          </div>
        </div>

        {/* 6 Chamfered Hero Sector Plates */}
        {HERO_LIST.map((hero, idx) => {
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / HERO_LIST.length;
          const x = center + Math.cos(angle) * orbitRadius - plateWidth / 2;
          const y = center + Math.sin(angle) * orbitRadius - plateHeight / 2;
          const isActive = hero.id === activeHero;
          const isHovered = hero.id === hoveredHeroId;
          const highlighted = isActive || isHovered;
          const factionColor = FACTION_ACCENT[hero.faction];

          return (
            <div
              key={hero.id}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: plateWidth,
                height: plateHeight,
                clipPath: CHAMFER_SM,
                background: highlighted
                  ? `linear-gradient(135deg, ${hero.emissiveColor}, #d4a843)`
                  : 'rgba(52, 211, 153, 0.35)',
                padding: highlighted ? 1.5 : 1,
                boxShadow: highlighted
                  ? `0 0 22px ${hero.emissiveColor}55, 0 8px 20px rgba(0, 0, 0, 0.72)`
                  : '0 6px 16px rgba(0, 0, 0, 0.6)',
              }}
            >
              <button
                type="button"
                onClick={() => handleSelectHero(hero.id)}
                onMouseEnter={() => setHoveredHeroId(hero.id)}
                onMouseLeave={() => setHoveredHeroId(null)}
                style={{
                  width: '100%',
                  height: '100%',
                  cursor: 'pointer',
                  clipPath: CHAMFER_SM,
                  border: 'none',
                  padding: isCompact ? '5px 6px' : '7px 9px',
                  background: highlighted
                    ? 'linear-gradient(155deg, rgba(16, 38, 29, 0.98), rgba(6, 14, 11, 0.99))'
                    : 'rgba(7, 15, 12, 0.94)',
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
                      fontSize: isCompact ? 8 : 9,
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                      color: factionColor,
                    }}
                  >
                    {hero.faction}
                  </span>
                  <span
                    style={{
                      fontSize: isCompact ? 8.5 : 9.5,
                      fontWeight: 900,
                      padding: '0 4px',
                      background: highlighted ? `${hero.emissiveColor}33` : 'rgba(255, 255, 255, 0.08)',
                      color: highlighted ? '#fde68a' : '#cbd5e1',
                    }}
                  >
                    [{hero.hotkey}]
                  </span>
                </div>

                <div
                  className="font-display"
                  style={{
                    fontSize: isCompact ? 10 : 12,
                    fontWeight: 800,
                    color: '#ffffff',
                    lineHeight: 1.12,
                    letterSpacing: '0.02em',
                    textTransform: 'uppercase',
                  }}
                >
                  {hero.name}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                  <span
                    style={{
                      fontSize: isCompact ? 8.5 : 9.5,
                      fontWeight: 700,
                      color: hero.canFly ? '#7dd3fc' : '#93a89e',
                      textTransform: 'uppercase',
                    }}
                  >
                    {hero.canFly ? 'Flight' : 'Ground'}
                  </span>
                  {isActive && (
                    <span
                      style={{
                        fontSize: 8.5,
                        fontWeight: 900,
                        letterSpacing: '0.06em',
                        color: hero.emissiveColor,
                      }}
                    >
                      ACTIVE
                    </span>
                  )}
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CharacterWheel;
