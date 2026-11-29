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
  Wind,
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
      return <CloudRain className="w-5 h-5 text-[#9bc4ed] shrink-0" aria-hidden="true" />;
    case 'warning':
      return <Wind className="w-5 h-5 text-[#e5be76] shrink-0" aria-hidden="true" />;
    case 'clearing':
      return <Sun className="w-5 h-5 text-[#f2cd7a] shrink-0" aria-hidden="true" />;
    default:
      return <Cloud className="w-5 h-5 text-[#aebfd4] shrink-0" aria-hidden="true" />;
  }
}

export function GameHud({
  hud,
  muted,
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
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between">
      {/* Subtle cold vignette when Warmth drops dangerously low */}
      {isCold && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(72, 132, 204, 0.38)',
          }}
        />
      )}

      {/* TOP BAR: Stats (left) · Weather & Goal (center) · Utility Icons (right) */}
      <div className="hud-safe-top hud-safe-x flex items-start justify-between gap-4">
        {/* Top-Left: Hunger & Warmth bars matching reference image */}
        <div
          className="pointer-events-auto rounded-lg px-3.5 py-2.5 border border-[#e6dfd1]/15 min-w-[200px] sm:min-w-[235px]"
          style={{ backgroundColor: 'rgba(13, 21, 34, 0.78)' }}
          aria-label="Cat survival status"
        >
          {/* Hunger */}
          <div className="flex items-center gap-2.5 mb-2">
            {/* Custom SVG fish icon */}
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                d="M3 12c3.5-4.5 9.5-5 14-1.5l3.5-2.5v8L17 13.5C12.5 17 6.5 16.5 3 12z"
                fill="#9ab95e"
                stroke="#0f1724"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="8" cy="11.5" r="1.2" fill="#0f1724" />
            </svg>
            <span className="text-xs font-medium text-[#e9e3d7] w-14 shrink-0">
              Hunger
            </span>
            <div className="flex-1 h-2.5 rounded-full bg-[#0a101b] border border-[#dce4ef]/20 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-150"
                style={{
                  width: `${hungerPct}%`,
                  backgroundColor: isHungry ? '#d96b43' : '#8fb352',
                }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#c4d0e0] w-7 text-right">
              {hungerPct}
            </span>
          </div>

          {/* Warmth */}
          <div className="flex items-center gap-2.5">
            {/* Custom SVG ember/hearth icon */}
            <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
              <path
                d="M12 2.5c2.2 3.1 6 6.2 6 11a6 6 0 1 1-12 0c0-2.5 1.3-5.1 3-7 0 1.8 1 2.9 2.2 3.2C11.1 7.2 11.4 4.8 12 2.5z"
                fill={isCold ? '#6cb2eb' : '#e6943c'}
                stroke="#0f1724"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-xs font-medium text-[#e9e3d7] w-14 shrink-0">
              Warmth
            </span>
            <div className="flex-1 h-2.5 rounded-full bg-[#0a101b] border border-[#dce4ef]/20 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-150"
                style={{
                  width: `${warmthPct}%`,
                  backgroundColor: isCold ? '#62a5de' : '#e08b36',
                }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#c4d0e0] w-7 text-right">
              {warmthPct}
            </span>
          </div>

          {/* Stealth Detection Status (Hidden / Caution / Spotted / Visible) */}
          <div
            className="mt-2 pt-2 border-t border-[#e6dfd1]/12 flex items-center justify-between gap-2"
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
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#cad6e5]">
              {shelterWord && <span className="text-[#f0c778]">{shelterWord}</span>}
              {isSoaked && <span className="text-[#88c2f2]">Soaked</span>}
              {isHungry && <span className="text-[#eb865e]">Hungry (slower)</span>}
              {isCold && <span className="text-[#7ec0f7]">Freezing</span>}
            </div>
          )}
        </div>

        {/* Top-Center: Weather Alert & Concise Goal */}
        <div className="flex flex-col items-center text-center pt-0.5 max-w-xs sm:max-w-md">
          <div className="flex items-center gap-2 hud-text-shadow">
            <WeatherIcon phase={hud.weatherPhase} />
            <span className="text-sm sm:text-base font-semibold tracking-tight text-[#f4efe6] whitespace-nowrap">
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
          className="pointer-events-auto relative w-[108px] h-[108px] sm:w-[116px] sm:h-[116px] rounded-full border border-[#e8e2d7]/30 flex items-center justify-center touch-none select-none cursor-pointer"
          style={{ backgroundColor: 'rgba(16, 25, 40, 0.45)' }}
        >
          {/* Directional arrow ticks */}
          <span className="absolute top-2.5 text-[10px] text-[#dce4f0]/55" aria-hidden="true">
            ▲
          </span>
          <span className="absolute bottom-2.5 text-[10px] text-[#dce4f0]/55" aria-hidden="true">
            ▼
          </span>
          <span className="absolute left-3 text-[10px] text-[#dce4f0]/55" aria-hidden="true">
            ◀
          </span>
          <span className="absolute right-3 text-[10px] text-[#dce4f0]/55" aria-hidden="true">
            ▶
          </span>
          {/* Movable thumb puck */}
          <div
            className="w-10 h-10 rounded-full border border-[#f5efe4]/55 shadow-md"
            style={{
              backgroundColor: 'rgba(218, 224, 234, 0.48)',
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
            className="w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-full border flex flex-col items-center justify-center gap-0.5 touch-none select-none transition-colors cursor-pointer"
            style={{
              backgroundColor: hud.sneaking
                ? 'rgba(217, 140, 58, 0.88)'
                : 'rgba(15, 23, 36, 0.72)',
              borderColor: hud.sneaking
                ? 'rgba(255, 232, 184, 0.85)'
                : 'rgba(235, 228, 215, 0.35)',
              color: hud.sneaking ? '#101622' : '#f2ede4',
            }}
          >
            <svg viewBox="0 0 32 20" className="w-8 h-5" aria-hidden="true">
              <path
                d="M3 13 C6 11, 10 9, 17 10 C21 10.5, 24 8.5, 26 7 L27 4 L29 7 C30.5 8, 30.5 11, 28 12 L25 13 L25 17 L22 17 L21 13.5 L12 13.5 L10 17 L7 17 L8 13 C5.5 13, 3.5 14.5, 2 14 Z"
                fill="currentColor"
              />
            </svg>
            <span className="text-[11px] font-medium leading-none">Sneak</span>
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
            className="w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-full border flex flex-col items-center justify-center gap-0.5 touch-none select-none transition-colors cursor-pointer"
            style={{
              backgroundColor: hud.sniffing
                ? 'rgba(235, 190, 92, 0.9)'
                : 'rgba(15, 23, 36, 0.72)',
              borderColor: hud.sniffing
                ? 'rgba(255, 238, 185, 0.9)'
                : 'rgba(235, 228, 215, 0.35)',
              color: hud.sniffing ? '#101622' : '#f2ede4',
            }}
          >
            <svg viewBox="0 0 28 20" className="w-7 h-5" aria-hidden="true">
              <path
                d="M3 10 H17 C20 10 21 6 18 5 C15.5 4.2 14.5 6.5 15.5 7.5 M5 14 H21 C24 14 25 10.5 22.5 9.5 M6 6 H11.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span className="text-[11px] font-medium leading-none">Sniff</span>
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
