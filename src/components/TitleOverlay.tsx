'use client';

import React from 'react';
import type { ProgressRecord } from '../save/progress';
import { FIRST_BLOCK } from '../world/firstBlock';
import { formatSimClock } from '../game/weather';
import { enterImmersiveMode } from './immersive';

interface TitleOverlayProps {
  progress: ProgressRecord;
  onStart: () => void;
}

export function TitleOverlay({ progress, onStart }: TitleOverlayProps) {
  const discoveredCount = progress.discoveredLandmarks.length;
  const totalLandmarks = FIRST_BLOCK.landmarks.length;

  return (
    <div
      className="ui-scale fixed inset-0 z-20 pointer-events-none flex flex-col justify-between"
      style={{
        background:
          'radial-gradient(ellipse 56% 68% at 18% 36%, rgba(9, 15, 26, 0.78) 0%, rgba(9, 15, 26, 0.36) 55%, rgba(9, 15, 26, 0.04) 100%)',
      }}
    >
      {/* Upper-left calm negative-space lockup */}
      <div className="hud-safe-top hud-safe-x pt-8 sm:pt-12 md:pt-16 pl-6 sm:pl-10 md:pl-14 max-w-xl pointer-events-auto">
        {/* Bespoke inline SVG Title Emblem */}
        <div className="mb-5">
          <svg
            viewBox="0 0 420 128"
            className="w-[290px] sm:w-[370px] md:w-[410px] h-auto overflow-visible"
            role="img"
            aria-label="Forgotten Feline"
          >
            {/* Harbour rain horizon rule */}
            <line
              x1="4"
              y1="44"
              x2="220"
              y2="44"
              stroke="#d99a4e"
              strokeWidth="1.5"
              strokeOpacity="0.65"
            />
            {/* Minimalist prowling cat silhouette perched on the title bar */}
            <g transform="translate(230, 8)">
              {/* Curved tail */}
              <path
                d="M12 34 C3 30, 1 18, 9 14 C14 11, 17 16, 14 21"
                fill="none"
                stroke="#f2ede4"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              {/* Arched back & haunch */}
              <path
                d="M12 36 C16 20, 34 18, 48 25 C53 27, 58 24, 62 21 L63 14 L67 19 L72 14 L73 22 C76 24, 77 29, 73 32 L66 34 L64 38 L57 38 L56 33 L30 34 L27 38 L19 38 Z"
                fill="#111622"
                stroke="#e8dfd0"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              {/* Golden cat eye */}
              <circle cx="69.5" cy="24.5" r="2.1" fill="#f7be44" />
            </g>
            {/* Rain streaks */}
            <g stroke="#8bb5e2" strokeWidth="1.3" strokeOpacity="0.55" strokeLinecap="round">
              <line x1="322" y1="14" x2="316" y2="30" />
              <line x1="340" y1="18" x2="335" y2="32" />
              <line x1="356" y1="12" x2="350" y2="28" />
            </g>

            {/* Primary Title Typography */}
            <text
              x="2"
              y="88"
              fill="#f5efe4"
              fontFamily="var(--font-display), Georgia, serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="-0.015em"
              style={{ paintOrder: 'stroke fill' }}
              stroke="#0c1320"
              strokeWidth="4"
            >
              Forgotten Feline
            </text>
            <text
              x="4"
              y="114"
              fill="#c5d2e3"
              fontFamily="var(--font-sans), sans-serif"
              fontWeight="500"
              fontSize="14.5"
              letterSpacing="0.06em"
            >
              FIRST RAIN · NOVA SCOTIA HARBOUR
            </text>
          </svg>
        </div>

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#d7dde7] max-w-md mb-7 hud-text-shadow">
          Find food along the harbour lane, slip past the corner-store clerk in
          shadow, and reach a dry bed before the storm soaks through.
        </p>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              enterImmersiveMode();
              onStart();
            }}
            className="px-6 py-3 rounded-lg bg-[#d98c3a] hover:bg-[#e59b49] active:bg-[#c27a2e] text-[#111722] font-semibold text-base tracking-tight shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7d08a] cursor-pointer whitespace-nowrap shrink-0"
          >
            {progress.firstRainCompleted ? 'Play First Rain Again' : 'Play First Rain'}
          </button>
        </div>

        {(progress.firstRainCompleted || discoveredCount > 0) && (
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-[#b7c4d6] hud-text-shadow tabular-nums">
            <span>
              Landmarks discovered {discoveredCount}/{totalLandmarks}
            </span>
            {progress.bestClearTimeSec !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>Best clear {formatSimClock(progress.bestClearTimeSec)}</span>
              </>
            )}
            {progress.completedBeds.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>Shelters cleared {progress.completedBeds.length}/{FIRST_BLOCK.beds.length}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Bottom flat borderless control hint strip */}
      <div className="hud-safe-bottom hud-safe-x pb-4 flex justify-center">
        <p className="desktop-only text-xs sm:text-[13px] text-[#c7d3e3]/90 hud-text-shadow text-center tracking-wide">
          WASD / Arrows Move · Shift Sneak · Q Sniff · E Interact · Space Jump · Esc Pause
        </p>
        <p className="touch-only text-xs sm:text-[13px] text-[#c7d3e3]/90 hud-text-shadow text-center tracking-wide">
          Left stick to move · hold Sneak or Sniff · tap the prompt to eat, jump or rest
        </p>
      </div>
    </div>
  );
}
