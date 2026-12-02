'use client';

import React from 'react';
import { FIRST_BLOCK } from '../world/firstBlock';
import type { PlayerSettings } from '../save/progress';
import { formatSimClock } from '../game/weather';

export interface RunSummarySnapshot {
  outcome: 'survived' | 'frozen';
  clearTimeSec: number;
  ateCount: number;
  completedBedName: string | null;
  discoveredCount: number;
  totalLandmarks: number;
}

interface PauseModalProps {
  settings: PlayerSettings;
  discoveredIds: string[];
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onUpdateSettings: (patch: Partial<PlayerSettings>) => void;
}

export function PauseModal({
  settings,
  discoveredIds,
  onResume,
  onRestart,
  onReturnTitle,
  onUpdateSettings,
}: PauseModalProps) {
  return (
    <div
      className="ui-scale fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 14, 24, 0.78)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Game paused"
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#e8dfd1]/18 p-6 text-[#f2ede4] shadow-2xl max-h-[88vh] overflow-y-auto"
        style={{ backgroundColor: 'rgba(17, 26, 41, 0.96)' }}
      >
        <h2 className="font-display text-2xl font-semibold tracking-tight mb-1">
          Paused
        </h2>
        <p className="text-xs text-[#aebccf] mb-5">
          First Rain · Harbour Block
        </p>

        {/* Primary actions */}
        <div className="flex flex-wrap gap-2.5 mb-6">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="flex-1 min-w-[110px] px-4 py-2.5 rounded-lg bg-[#d98c3a] hover:bg-[#e59b49] text-[#101622] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="px-4 py-2.5 rounded-lg bg-[#243248] hover:bg-[#2d3e58] text-[#eef2f7] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Restart
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnTitle();
            }}
            className="px-4 py-2.5 rounded-lg bg-[#1a2538] hover:bg-[#243248] border border-[#dce4ef]/15 text-[#cbd5e4] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Title
          </button>
        </div>

        {/* Settings */}
        <div className="border-t border-[#e8dfd1]/12 pt-4 mb-5 space-y-3">
          <h3 className="text-xs font-semibold text-[#c7d3e3]">Audio &amp; Graphics</h3>
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="ff-master-vol" className="text-[#d7dee8]">
              Master volume
            </label>
            <input
              id="ff-master-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.muted ? 0 : settings.masterVolume}
              onChange={(e) =>
                onUpdateSettings({
                  masterVolume: Number(e.target.value),
                  muted: Number(e.target.value) === 0,
                })
              }
              className="w-36 accent-[#d98c3a]"
            />
          </div>
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="ff-rain-vol" className="text-[#d7dee8]">
              Rain ambience
            </label>
            <input
              id="ff-rain-vol"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.rainVolume}
              onChange={(e) => onUpdateSettings({ rainVolume: Number(e.target.value) })}
              className="w-36 accent-[#d98c3a]"
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-[#d7dee8]">Graphics quality</span>
            <div
              className="inline-flex rounded-lg bg-[#111927] p-0.5 border border-[#dce4ef]/12"
              role="group"
              aria-label="Graphics quality"
            >
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'high', label: 'High' },
                  { id: 'medium', label: 'Med' },
                  { id: 'low', label: 'Low' },
                ] as const
              ).map((opt) => {
                const active = settings.graphicsQuality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-quality-option={opt.id}
                    aria-pressed={active}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onUpdateSettings({ graphicsQuality: opt.id });
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#d98c3a] text-[#101622] font-semibold'
                        : 'text-[#aebccf] hover:text-[#f2ede4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="flex items-center justify-between text-sm cursor-pointer">
            <span className="text-[#d7dee8]">Rain streaks visual effect</span>
            <input
              type="checkbox"
              checked={settings.rainParticlesEnabled}
              onChange={(e) =>
                onUpdateSettings({ rainParticlesEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-[#d98c3a]"
            />
          </label>
        </div>

        {/* Harbour Landmark Journal (Milestone 4 discovery persistence, T12 grouped by area) */}
        <div className="border-t border-[#e8dfd1]/12 pt-4">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-[#c7d3e3]">Harbour Journal</h3>
            <span className="text-xs font-mono tabular-nums text-[#9db0c7]">
              {discoveredIds.length}/{FIRST_BLOCK.landmarks.length}
            </span>
          </div>
          {(() => {
            const areaFor = (lm: (typeof FIRST_BLOCK.landmarks)[number]): string => {
              if (lm.z < -17.0) return "Fisherman's Wharf";
              if (lm.z >= 16.5) return 'Across the Street';
              if (lm.x < -18.0) return 'West End';
              if (lm.x > 22.0) return 'East End';
              return 'Harbour Block';
            };
            const order = ['Harbour Block', "Fisherman's Wharf", 'West End', 'East End', 'Across the Street'];
            return (
              <div className="space-y-3">
                {order.map((area) => {
                  const items = FIRST_BLOCK.landmarks.filter((lm) => areaFor(lm) === area);
                  if (items.length === 0) return null;
                  const areaFound = items.filter((lm) => discoveredIds.includes(lm.id)).length;
                  return (
                    <div key={area}>
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#8fa4bd] mb-1">
                        <span>{area}</span>
                        <span className="font-mono tabular-nums">{areaFound}/{items.length}</span>
                      </div>
                      <ul className="space-y-1.5">
                        {items.map((lm) => {
                          const found = discoveredIds.includes(lm.id);
                          return (
                            <li key={lm.id} className="text-xs">
                              <div className="font-medium text-[#ede7dc]">
                                {found ? lm.name : 'Undiscovered harbour spot'}
                              </div>
                              {found && (
                                <div className="text-[#a4b4c9] leading-snug">{lm.description}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

interface OutcomeModalProps {
  summary: RunSummarySnapshot;
  day?: number;
  onNextDay?: () => void;
  onRetry: () => void;
  onReturnTitle: () => void;
}

export function OutcomeModal({
  summary,
  day = 1,
  onNextDay,
  onRetry,
  onReturnTitle,
}: OutcomeModalProps) {
  const isWin = summary.outcome === 'survived';

  return (
    <div
      className="ui-scale fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 14, 24, 0.8)' }}
      role="dialog"
      aria-modal="true"
      aria-label={isWin ? `Day ${day} completed` : 'Lost to the storm'}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#e8dfd1]/20 p-6 text-[#f2ede4] shadow-2xl"
        style={{ backgroundColor: 'rgba(17, 26, 41, 0.96)' }}
      >
        <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight mb-2">
          {isWin ? `Day ${day} · Sheltered Through the Storm` : 'Lost to the Storm'}
        </h2>
        <p className="text-sm text-[#c6d2e2] leading-relaxed mb-5">
          {isWin
            ? `The rain has passed over the harbour. You stayed warm inside the ${
                summary.completedBedName ?? 'dry bed'
              } and know the block a little better now.`
            : 'The harbour storm soaked through your coat before you could warm up. Use awnings, the parked car, or the side passage to stay dry between shelter spots.'}
        </p>

        {/* Tabular summary stats */}
        <div className="grid grid-cols-3 gap-3 border-y border-[#e8dfd1]/12 py-4 mb-6">
          <div>
            <div className="text-[11px] text-[#9eb0c7]">Time</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-[#f5efe4]">
              {formatSimClock(summary.clearTimeSec)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#9eb0c7]">Food Eaten</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-[#f5efe4]">
              {summary.ateCount}/{FIRST_BLOCK.foods.length}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#9eb0c7]">Landmarks</div>
            <div className="text-lg font-mono font-semibold tabular-nums text-[#f5efe4]">
              {summary.discoveredCount}/{summary.totalLandmarks}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isWin && onNextDay && (
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onNextDay();
              }}
              className="flex-1 px-5 py-2.5 rounded-lg bg-[#d98c3a] hover:bg-[#e59b49] text-[#101622] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              Continue to Day {day + 1}
            </button>
          )}
          <button
            type="button"
            data-start={!isWin || !onNextDay ? 'true' : undefined}
            onClick={(e) => {
              e.currentTarget.blur();
              onRetry();
            }}
            className={
              isWin && onNextDay
                ? 'px-4 py-2.5 rounded-lg bg-[#1a2538] hover:bg-[#243248] border border-[#dce4ef]/15 text-[#cbd5e4] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap'
                : 'flex-1 px-5 py-2.5 rounded-lg bg-[#d98c3a] hover:bg-[#e59b49] text-[#101622] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap'
            }
          >
            {isWin ? 'Play Again' : 'Retry'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onReturnTitle();
            }}
            className="px-4 py-2.5 rounded-lg bg-[#1a2538] hover:bg-[#243248] border border-[#dce4ef]/15 text-[#cbd5e4] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
