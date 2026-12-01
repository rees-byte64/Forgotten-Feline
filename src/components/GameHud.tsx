'use client';

import React, { useRef, useState } from 'react';
import {
  Cloud,
  CloudRain,
  Pause,
  RotateCw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  HiddenReason,
  InteractionCandidate,
  StealthState,
  WeatherPhase,
} from '../world/types';
import { formatSimClock } from '../game/weather';

export interface HudSnapshot {
  simTime: number;
  hunger: number;
  warmth: number;
  wetness: number;
  ateCount: number;
  weatherPhase: WeatherPhase;
  goalText: string;
  shelterStatus: 'exposed' | 'awning' | 'indoor' | 'bed';
  sneaking: boolean;
  sniffing: boolean;
  resting: boolean;
  hidden: boolean;
  hiddenReason: HiddenReason;
  stealthState: StealthState;
  exposure: number;
  suspicion: number;
  interaction: InteractionCandidate | null;
  onboardingHint: string | null;
  shopkeeperAlertLevel: 'calm' | 'alert' | 'approach';
}

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  useCssColdVignette?: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onStickChange: (x: number, y: number) => void;
  onSneakChange: (active: boolean) => void;
  onSniffChange: (active: boolean) => void;
  onInteract: () => void;
}

function weatherLabel(phase: WeatherPhase): string {
  switch (phase) {
    case 'dry':
      return 'Harbour Dusk';
    case 'warning':
      return 'Storm approaching';
    case 'storm':
      return 'Storm';
    case 'clearing':
      return 'Storm clearing';
  }
}

function WeatherIcon({ phase }: { phase: WeatherPhase }) {
  switch (phase) {
    case 'storm':
      return <CloudRain className="w-6 h-6 text-[#cfe0f5] shrink-0" aria-hidden="true" />;
    case 'warning':
      return <CloudRain className="w-6 h-6 text-[#cfe0f5] shrink-0" aria-hidden="true" />;
    case 'clearing':
      return <Sun className="w-5 h-5 text-[#f2cd7a] shrink-0" aria-hidden="true" />;
    default:
      return <Cloud className="w-5 h-5 text-[#aebfd4] shrink-0" aria-hidden="true" />;
  }
}

export function GameHud({
  hud,
  muted,
  useCssColdVignette = false,
  onToggleMute,
  onPause,
  onStickChange,
  onSneakChange,
  onSniffChange,
  onInteract,
}: GameHudProps) {
  // Independent pointer tracking for virtual thumbstick
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Independent pointer tracking for Sneak and Sniff hold buttons
  const sneakPointerId = useRef<number | null>(null);
  const sniffPointerId = useRef<number | null>(null);

  const updateStickFromEvent = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 0.01 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 0.01 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: ox, y: oy });
    // Invert Y so dragging up on screen yields +moveY
    onStickChange(ox / maxR, -oy / maxR);
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onStickChange(0, 0);
  };

  const hungerPct = Math.max(0, Math.min(100, Math.round(hud.hunger)));
  const warmthPct = Math.max(0, Math.min(100, Math.round(hud.warmth)));
  const isHungry = hungerPct <= 20;
  const isCold = warmthPct <= 30;
  const isSoaked = hud.wetness >= 0.48;

  const shelterWord =
    hud.shelterStatus === 'bed'
      ? 'Warm Bed'
      : hud.shelterStatus === 'indoor'
      ? 'Sheltered'
      : hud.shelterStatus === 'awning'
      ? 'Under Cover'
      : null;

  return (
    <div className="ui-scale fixed inset-0 z-10 pointer-events-none flex flex-col justify-between">
      {/* Subtle cold vignette fallback when post-processing frost shader is inactive (Low tier) */}
      {isCold && useCssColdVignette && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(72, 132, 204, 0.38)',
          }}
        />
      )}

      {/* Soft top scrim for legibility over bright roofs (reference look) */}
      <div
        className="fixed inset-x-0 top-0 h-[min(9rem,24vh)] pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,10,20,0.62) 0%, rgba(6,10,20,0.28) 55%, rgba(6,10,20,0) 100%)',
        }}
      />

      {/* TOP BAR: Stats (left) · Weather & Goal (center) · Utility Icons (right) */}
      <div className="hud-safe-top hud-safe-x flex items-start justify-between gap-4">
        {/* Top-Left: Hunger & Warmth — open labels + long pill bars (reference layout) */}
        <div
          className="pointer-events-auto min-w-[230px] sm:min-w-[300px] [@media(max-height:500px)]:min-w-[210px]! hud-text-shadow"
          aria-label="Cat survival status"
        >
          {(
            [
              {
                key: 'hunger',
                label: 'Hunger',
                pct: hungerPct,
                low: isHungry,
                fill: isHungry
                  ? 'linear-gradient(90deg, #c4512f, #e07a45)'
                  : 'linear-gradient(90deg, #6f9a3a, #a6cc5c)',
              },
              {
                key: 'warmth',
                label: 'Warmth',
                pct: warmthPct,
                low: isCold,
                fill: isCold
                  ? 'linear-gradient(90deg, #3f86c9, #7cc0f5)'
                  : 'linear-gradient(90deg, #d0742a, #f0a24a)',
              },
            ] as const
          ).map((bar) => (
            <div key={bar.key} className="flex items-center gap-3 mb-2 last:mb-0">
              <span className="text-[15px] sm:text-[17px] [@media(max-height:500px)]:text-sm! font-medium text-[#f4efe6] w-[68px] sm:w-[78px] shrink-0 tracking-tight">
                {bar.label}
              </span>
              <div
                role="progressbar"
                aria-label={bar.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={bar.pct}
                className={`relative flex-1 h-3 sm:h-[14px] rounded-full overflow-hidden border ${
                  bar.low ? 'border-[#f2c48a]/80 animate-pulse' : 'border-[#e8eef8]/35'
                }`}
                style={{ backgroundColor: 'rgba(8, 13, 24, 0.62)' }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-200"
                  style={{
                    width: `${bar.pct}%`,
                    background: bar.fill,
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28)',
                  }}
                />
              </div>
              <span className="sr-only">{bar.pct}</span>
            </div>
          ))}

          {/* Stealth Detection Status (Hidden / Caution / Spotted / Visible) */}
          <div
            className="mt-2.5 inline-flex items-center gap-2 rounded-full px-2.5 py-1"
            style={{ backgroundColor: 'rgba(8, 13, 24, 0.5)' }}
            data-testid="stealth-indicator"
          >
            <div className="flex items-center gap-2 min-w-0">
              {/* Custom SVG feline eye icon reflecting stealth state */}
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                {hud.stealthState === 'hidden' ? (
                  <>
                    <path
                      d="M3.5 12c2.5 3 5.5 4.2 8.5 4.2s6-1.2 8.5-4.2"
                      fill="none"
                      stroke="#84c1f2"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M7 15.2l-1.2 2.2M12 16.4v2.4M17 15.2l1.2 2.2"
                      stroke="#84c1f2"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </>
                ) : (
                  <>
                    <path
                      d="M2.5 12c2.4-4.2 5.7-6.2 9.5-6.2s7.1 2 9.5 6.2c-2.4 4.2-5.7 6.2-9.5 6.2S4.9 16.2 2.5 12z"
                      fill="none"
                      stroke={
                        hud.stealthState === 'spotted'
                          ? '#f07556'
                          : hud.stealthState === 'caution'
                          ? '#f5be5b'
                          : '#9fb0c7'
                      }
                      strokeWidth="1.8"
                    />
                    <ellipse
                      cx="12"
                      cy="12"
                      rx={hud.stealthState === 'spotted' ? '2.4' : '1.4'}
                      ry="3.6"
                      fill={
                        hud.stealthState === 'spotted'
                          ? '#f07556'
                          : hud.stealthState === 'caution'
                          ? '#f5be5b'
                          : '#d5dfec'
                      }
                    />
                  </>
                )}
              </svg>
              <span
                className="text-xs font-medium truncate"
                style={{
                  color:
                    hud.stealthState === 'hidden'
                      ? '#89c4f4'
                      : hud.stealthState === 'spotted'
                      ? '#f28266'
                      : hud.stealthState === 'caution'
                      ? '#f5c264'
                      : '#b6c3d4',
                }}
              >
                {hud.stealthState === 'hidden'
                  ? hud.hiddenReason === 'obstacle'
                    ? 'Hidden · Behind Cover'
                    : hud.hiddenReason === 'cover'
                    ? 'Hidden · Under Cover'
                    : 'Hidden · In Shadow'
                  : hud.stealthState === 'spotted'
                  ? 'Spotted'
                  : hud.stealthState === 'caution'
                  ? 'Caution'
                  : hud.exposure > 0.55
                  ? 'Exposed · Lit'
                  : 'Visible'}
              </span>
            </div>

            {hud.suspicion > 0.05 && (
              <div
                className="w-14 h-1.5 rounded-full bg-[#0a101b] border border-[#dce4ef]/20 overflow-hidden shrink-0"
                aria-label="Shopkeeper suspicion level"
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round(hud.suspicion * 100))}%`,
                    backgroundColor:
                      hud.stealthState === 'spotted' ? '#ef6b4a' : '#f5b841',
                  }}
                />
              </div>
            )}
          </div>

          {/* Clean unboxed state text cues (never color-only!) */}
          {(isHungry || isCold || isSoaked || shelterWord) && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-[#cad6e5]">
              {shelterWord && <span className="text-[#f0c778]">{shelterWord}</span>}
              {isSoaked && <span className="text-[#88c2f2]">Soaked</span>}
              {isHungry && <span className="text-[#eb865e]">Hungry (slower)</span>}
              {isCold && <span className="text-[#7ec0f7]">Freezing</span>}
            </div>
          )}
        </div>

        {/* Top-Center: Weather Alert & Concise Goal */}
        <div
          className="flex flex-col items-center text-center max-w-xs sm:max-w-md rounded-2xl px-5 py-1.5"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(8,13,24,0.55) 0%, rgba(8,13,24,0.25) 60%, rgba(8,13,24,0) 100%)',
          }}
        >
          <div className="flex items-center gap-2.5 hud-text-shadow">
            <WeatherIcon phase={hud.weatherPhase} />
            <span className="text-base sm:text-xl [@media(max-height:500px)]:text-base! font-medium tracking-tight text-[#f4efe6] whitespace-nowrap">
              {weatherLabel(hud.weatherPhase)}
            </span>
            <span aria-hidden="true" className="text-[#9cb0c9]">
              ·
            </span>
            <span className="text-xs sm:text-sm font-mono tabular-nums text-[#cdd8e6]">
              {formatSimClock(hud.simTime)}
            </span>
          </div>
          <p className="text-xs sm:text-[13px] font-medium text-[#e8c684] hud-text-shadow mt-0.5">
            {hud.goalText}
          </p>
        </div>

        {/* Top-Right: Compact Utility Icon Buttons (Mute [M], Pause [Esc]) */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 rounded-lg border border-[#e6dfd1]/18 flex items-center justify-center text-[#ece6dc] hover:text-white transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(13, 21, 34, 0.78)' }}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game (Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-10 h-10 rounded-lg border border-[#e6dfd1]/18 flex items-center justify-center text-[#ece6dc] hover:text-white transition-colors cursor-pointer"
            style={{ backgroundColor: 'rgba(13, 21, 34, 0.78)' }}
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM CONTROLS: Virtual Stick (left) · Contextual Hint (center) · Action Buttons (right) */}
      <div className="hud-safe-bottom hud-safe-x flex items-end justify-between gap-4">
        {/* Bottom-Left: Virtual Thumbstick matching reference image */}
        <div
          ref={stickRef}
          role="application"
          aria-label="Movement thumbstick"
          onPointerDown={(e) => {
            if (stickPointerId.current !== null) return;
            stickPointerId.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStickFromEvent(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            updateStickFromEvent(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            resetStick();
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            resetStick();
          }}
          className="touch-only pointer-events-auto relative w-[124px] h-[124px] sm:w-[150px] sm:h-[150px] [@media(max-height:500px)]:w-[108px]! [@media(max-height:500px)]:h-[108px]! rounded-full flex items-center justify-center touch-none select-none cursor-pointer backdrop-blur-[2px]"
          style={{
            background:
              'radial-gradient(circle, rgba(20,28,44,0.28) 0%, rgba(20,28,44,0.5) 70%, rgba(20,28,44,0.58) 100%)',
            boxShadow: 'inset 0 0 0 2px rgba(232,238,248,0.32), 0 4px 18px rgba(0,0,0,0.25)',
          }}
        >
          {/* Directional chevrons */}
          <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden="true">
            <g fill="rgba(226,233,244,0.6)">
              <path d="M50 7 L57 16 L43 16 Z" />
              <path d="M50 93 L57 84 L43 84 Z" />
              <path d="M7 50 L16 43 L16 57 Z" />
              <path d="M93 50 L84 43 L84 57 Z" />
            </g>
          </svg>
          {/* Movable thumb puck */}
          <div
            className="w-12 h-12 sm:w-[60px] sm:h-[60px] [@media(max-height:500px)]:w-11! [@media(max-height:500px)]:h-11! rounded-full shadow-lg"
            style={{
              background: 'radial-gradient(circle at 40% 35%, rgba(240,244,250,0.85), rgba(176,188,206,0.7))',
              boxShadow: '0 3px 10px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.5)',
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>

        {/* Bottom-Center: Brief Contextual Onboarding Hint */}
        <div className="flex-1 flex flex-col items-center justify-end pb-2 max-w-md mx-auto">
          {hud.onboardingHint && (
            <div
              className="rounded-lg px-3.5 py-2 border border-[#f0c778]/25 text-xs sm:text-[13px] text-[#f3ece0] text-center"
              style={{ backgroundColor: 'rgba(13, 21, 34, 0.84)' }}
            >
              {hud.onboardingHint}
            </div>
          )}
        </div>

        {/* Bottom-Right: Context Action + Sneak + Sniff circular buttons */}
        <div className="pointer-events-auto flex items-end gap-2.5 sm:gap-3">
          {/* Keyboard legend replaces the touch buttons on mouse + keyboard screens */}
          <div
            className="desktop-only flex-col items-end gap-1.5 text-[13px] text-[#e9e2d6] hud-text-shadow"
            aria-label="Keyboard controls"
          >
            {(
              [
                ['Shift', 'Sneak', hud.sneaking],
                ['Q', 'Sniff', hud.sniffing],
                ['Space', 'Jump', false],
                ['WASD', 'Move', false],
              ] as const
            ).map(([key, label, active]) => (
              <div key={label} className="flex items-center gap-2">
                <span className={active ? 'text-[#f6c873] font-medium' : ''}>{label}</span>
                <kbd
                  className="min-w-[44px] text-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] transition-colors"
                  style={{
                    backgroundColor: active ? 'rgba(229, 164, 78, 0.9)' : 'rgba(13, 21, 34, 0.78)',
                    borderColor: active ? 'rgba(255, 220, 160, 0.9)' : 'rgba(230, 223, 209, 0.22)',
                    color: active ? '#101622' : '#ece6dc',
                  }}
                >
                  {key}
                </kbd>
              </div>
            ))}
          </div>
          {/* Context Action Button (Eat / Rest / Jump) when reachable */}
          {hud.interaction && (
            <button
              type="button"
              tabIndex={-1}
              disabled={Boolean(hud.interaction.blockedReason)}
              onClick={(e) => {
                e.currentTarget.blur();
                onInteract();
              }}
              aria-label={hud.interaction.label}
              className="px-4 h-12 sm:h-14 rounded-full border font-semibold text-xs sm:text-sm tracking-tight flex items-center gap-2 transition-transform active:scale-95 cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              style={{
                backgroundColor: hud.interaction.blockedReason
                  ? 'rgba(46, 28, 28, 0.9)'
                  : 'rgba(217, 140, 58, 0.94)',
                borderColor: hud.interaction.blockedReason
                  ? 'rgba(235, 118, 95, 0.5)'
                  : 'rgba(255, 228, 175, 0.75)',
                color: hud.interaction.blockedReason ? '#f7c5b8' : '#101622',
              }}
            >
              <span>{hud.interaction.label}</span>
              {!hud.interaction.blockedReason && (
                <span className="text-[11px] font-mono opacity-80">
                  {hud.interaction.kind === 'jump' ? '[Space]' : '[E]'}
                </span>
              )}
            </button>
          )}

          {/* Sneak Hold Button (bespoke crouching cat icon matching reference image) */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Sneak (Hold Shift)"
            aria-pressed={hud.sneaking}
            onPointerDown={(e) => {
              sneakPointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              onSneakChange(true);
            }}
            onPointerUp={(e) => {
              if (sneakPointerId.current === e.pointerId) {
                sneakPointerId.current = null;
                onSneakChange(false);
              }
            }}
            onPointerCancel={() => {
              sneakPointerId.current = null;
              onSneakChange(false);
            }}
            className="touch-only w-[80px] h-[80px] sm:w-[104px] sm:h-[104px] [@media(max-height:500px)]:w-[74px]! [@media(max-height:500px)]:h-[74px]! rounded-full border-2 flex flex-col items-center justify-center gap-1 touch-none select-none transition-colors cursor-pointer backdrop-blur-[2px] shadow-[0_4px_18px_rgba(0,0,0,0.3)]"
            style={{
              backgroundColor: hud.sneaking
                ? 'rgba(217, 140, 58, 0.88)'
                : 'rgba(14, 20, 34, 0.55)',
              borderColor: hud.sneaking
                ? 'rgba(255, 232, 184, 0.9)'
                : 'rgba(232, 238, 248, 0.6)',
              color: hud.sneaking ? '#101622' : '#f2ede4',
            }}
          >
            <svg viewBox="0 0 32 20" className="w-9 h-6 sm:w-12 sm:h-8 [@media(max-height:500px)]:w-8! [@media(max-height:500px)]:h-5!" aria-hidden="true">
              <path
                d="M3 13 C6 11, 10 9, 17 10 C21 10.5, 24 8.5, 26 7 L27 4 L29 7 C30.5 8, 30.5 11, 28 12 L25 13 L25 17 L22 17 L21 13.5 L12 13.5 L10 17 L7 17 L8 13 C5.5 13, 3.5 14.5, 2 14 Z"
                fill="currentColor"
              />
            </svg>
            <span className="text-xs sm:text-[15px] [@media(max-height:500px)]:text-xs! font-medium leading-none">Sneak</span>
          </button>

          {/* Sniff Hold Button (bespoke scent wisps icon matching reference image) */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Sniff food scents (Hold Q)"
            aria-pressed={hud.sniffing}
            onPointerDown={(e) => {
              sniffPointerId.current = e.pointerId;
              e.currentTarget.setPointerCapture(e.pointerId);
              onSniffChange(true);
            }}
            onPointerUp={(e) => {
              if (sniffPointerId.current === e.pointerId) {
                sniffPointerId.current = null;
                onSniffChange(false);
              }
            }}
            onPointerCancel={() => {
              sniffPointerId.current = null;
              onSniffChange(false);
            }}
            className="touch-only w-[80px] h-[80px] sm:w-[104px] sm:h-[104px] [@media(max-height:500px)]:w-[74px]! [@media(max-height:500px)]:h-[74px]! rounded-full border-2 flex flex-col items-center justify-center gap-1 touch-none select-none transition-colors cursor-pointer backdrop-blur-[2px] shadow-[0_4px_18px_rgba(0,0,0,0.3)]"
            style={{
              backgroundColor: hud.sniffing
                ? 'rgba(235, 190, 92, 0.9)'
                : 'rgba(14, 20, 34, 0.55)',
              borderColor: hud.sniffing
                ? 'rgba(255, 238, 185, 0.9)'
                : 'rgba(232, 238, 248, 0.6)',
              color: hud.sniffing ? '#101622' : '#f2ede4',
            }}
          >
            <svg viewBox="0 0 28 20" className="w-8 h-6 sm:w-11 sm:h-8 [@media(max-height:500px)]:w-7! [@media(max-height:500px)]:h-5!" aria-hidden="true">
              <path
                d="M3 10 H17 C20 10 21 6 18 5 C15.5 4.2 14.5 6.5 15.5 7.5 M5 14 H21 C24 14 25 10.5 22.5 9.5 M6 6 H11.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-xs sm:text-[15px] [@media(max-height:500px)]:text-xs! font-medium leading-none">Sniff</span>
          </button>
        </div>
      </div>

      {/* Compact Mobile Portrait Rotate Prompt (CSS media query: small portrait phones only) */}
      <div className="hidden max-sm:portrait:flex fixed inset-0 z-40 pointer-events-auto items-center justify-center p-6 bg-[#0d1524]/95 text-center">
        <div className="max-w-xs space-y-3">
          <RotateCw className="w-8 h-8 mx-auto text-[#e5a44e]" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold text-[#f5efe4]">
            Rotate to Landscape
          </h2>
          <p className="text-sm text-[#c5d1e2]">
            Forgotten Feline plays best sideways so you can see the alley, shadows, and touch controls together.
          </p>
        </div>
      </div>
    </div>
  );
}
