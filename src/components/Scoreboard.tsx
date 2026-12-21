import { Flame, MapPin, Trophy } from 'lucide-react';
import type { BallEvent, Scoreboard as ScoreboardData } from '../types';

interface ScoreboardProps {
  scoreboard: ScoreboardData;
  lastBall: BallEvent | null;
  isOffline: boolean;
  flashKey: number;
  flashType: 'normal' | 'wicket' | 'boundary';
}

export function outcomeBadgeClass(outcome: string): string {
  switch (outcome) {
    case '6':
      return 'bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-sm shadow-violet-900/60 border-violet-400/50';
    case '4':
      return 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-900/60 border-sky-400/50';
    case 'W':
      return 'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-sm shadow-rose-900/60 border-rose-400/50';
    case 'WD':
    case 'NB':
      return 'bg-amber-500/20 text-amber-300 border-amber-400/40';
    case '0':
      return 'bg-slate-800/90 text-slate-400 border-slate-700';
    default:
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35';
  }
}

export function Scoreboard({ scoreboard, lastBall, isOffline, flashKey, flashType }: ScoreboardProps) {
  const isBreak = scoreboard.phase === 'innings_break';
  const isCompleted = scoreboard.phase === 'completed';

  const statusBadge = isCompleted
    ? { label: 'FINAL', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' }
    : isBreak
      ? { label: 'INNINGS BREAK', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' }
      : { label: `INNINGS ${scoreboard.currentInnings}`, cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' };

  const flashClass =
    flashType === 'wicket' ? 'animate-flash-wicket' : flashType === 'boundary' ? 'animate-flash-score' : '';

  return (
    <section
      key={flashKey > 0 ? undefined : 'sb'}
      aria-label="Live scoreboard"
      className={`card-glass relative overflow-hidden rounded-2xl p-4 sm:p-5 ${flashClass}`}
    >
      {/* Subtle accent glow strip */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1"
        style={{
          background: `linear-gradient(90deg, ${scoreboard.battingTeam.color}, #10b981, ${scoreboard.bowlingTeam.color})`,
        }}
      />

      {isOffline && (
        <div
          role="status"
          className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200"
        >
          Offline mode — showing your last cached scorecard. Live updates will resume automatically when back online.
        </div>
      )}

      {/* Top metadata row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2 text-slate-400">
          <span className="font-semibold text-slate-200">{scoreboard.series}</span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3 text-slate-500" aria-hidden="true" />
            {scoreboard.venue}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-medium text-slate-300">
            {scoreboard.format} · Match #{scoreboard.cycle}
          </span>
          <span className={`rounded-full border px-2 py-0.5 font-semibold tracking-wide ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
        </div>
      </div>

      {/* Main score display */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold text-white shadow-inner"
              style={{ backgroundColor: scoreboard.battingTeam.color }}
            >
              {scoreboard.battingTeam.code.slice(0, 2)}
            </span>
            <div>
              <p className="text-xs font-medium text-slate-400">
                {scoreboard.battingTeam.name} vs {scoreboard.bowlingTeam.code}
              </p>
              <div className="flex items-baseline gap-2.5" aria-live="polite" aria-atomic="true">
                <span className="font-display text-4xl font-bold tracking-tight text-white tabular-nums sm:text-5xl">
                  {scoreboard.runs}/{scoreboard.wickets}
                </span>
                <span className="font-display text-lg font-semibold text-slate-300 tabular-nums sm:text-xl">
                  ({scoreboard.overs})
                </span>
              </div>
            </div>
          </div>

          {/* 1st innings summary chip when in 2nd innings */}
          {scoreboard.inningsSummaryCards.length > 1 && (
            <p className="mt-1.5 text-xs text-slate-400">
              1st Inn:{' '}
              <span className="font-semibold text-slate-200">
                {scoreboard.inningsSummaryCards[0].teamCode} {scoreboard.inningsSummaryCards[0].runs}/
                {scoreboard.inningsSummaryCards[0].wickets} ({scoreboard.inningsSummaryCards[0].overs})
              </span>
            </p>
          )}
        </div>

        {/* Metrics & Last ball callout */}
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 px-3 py-2 text-center min-w-[72px]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</p>
            <p className="font-display text-base font-bold text-white tabular-nums">
              {scoreboard.runRate.toFixed(2)}
            </p>
          </div>

          {scoreboard.target !== null && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-center min-w-[76px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">Target</p>
              <p className="font-display text-base font-bold text-white tabular-nums">{scoreboard.target}</p>
            </div>
          )}

          {scoreboard.requiredRunRate !== null && !isCompleted && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center min-w-[72px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">RRR</p>
              <p className="font-display text-base font-bold text-amber-100 tabular-nums">
                {scoreboard.requiredRunRate.toFixed(2)}
              </p>
            </div>
          )}

          {lastBall && (
            <div
              className={`flex h-12 min-w-[48px] flex-col items-center justify-center rounded-xl border px-2.5 font-display font-bold animate-pop ${outcomeBadgeClass(
                lastBall.label
              )}`}
            >
              <span className="text-[9px] uppercase opacity-80">Last</span>
              <span className="text-base leading-none">{lastBall.label}</span>
            </div>
          )}
        </div>
      </div>

      {/* Chase / Result banner */}
      {isCompleted && scoreboard.resultText ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-500/35 bg-sky-500/12 px-3 py-2 text-xs font-semibold text-sky-200 sm:text-sm">
          <Trophy className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{scoreboard.resultText} — Next match starts shortly!</span>
        </div>
      ) : scoreboard.currentInnings === 2 && scoreboard.requiredRuns !== null && scoreboard.requiredBalls !== null ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200">
          <Flame className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
          <span>
            {scoreboard.battingTeam.code} need{' '}
            <strong className="font-bold text-white">{scoreboard.requiredRuns} runs</strong> from{' '}
            <strong className="font-bold text-white">{scoreboard.requiredBalls} balls</strong>
          </span>
        </div>
      ) : isBreak ? (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200">
          Innings break — {scoreboard.bowlingTeam.name} will chase soon. Target is{' '}
          <strong className="text-white">{(scoreboard.runs ?? 0) + 1}</strong>!
        </div>
      ) : null}

      {/* Batters & Bowler strip */}
      <div className="mt-4 grid gap-2.5 border-t border-slate-800/80 pt-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">At the crease</p>
          {scoreboard.currentBatters.length === 0 ? (
            <p className="text-xs text-slate-500">Waiting for batters to walk out...</p>
          ) : (
            scoreboard.currentBatters.map((b) => (
              <div
                key={b.name}
                className="flex items-center justify-between rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-xs"
              >
                <span className={`font-medium ${b.onStrike ? 'text-white' : 'text-slate-300'}`}>
                  {b.name}
                  {b.onStrike && <span className="ml-1 text-emerald-400 font-bold">*</span>}
                </span>
                <span className="tabular-nums text-slate-300">
                  <strong className="text-white font-bold">{b.runs}</strong>
                  <span className="text-slate-400"> ({b.balls})</span>
                  <span className="ml-2 hidden text-[11px] text-slate-500 sm:inline">SR {b.strikeRate}</span>
                </span>
              </div>
            ))
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Bowling</p>
          {scoreboard.currentBowler ? (
            <div className="flex items-center justify-between rounded-lg bg-slate-900/60 px-2.5 py-1.5 text-xs">
              <span className="font-medium text-white">{scoreboard.currentBowler.name}</span>
              <span className="tabular-nums text-slate-300">
                <strong className="text-white font-bold">
                  {scoreboard.currentBowler.wickets}/{scoreboard.currentBowler.runs}
                </strong>
                <span className="text-slate-400"> ({scoreboard.currentBowler.overs})</span>
                <span className="ml-2 hidden text-[11px] text-slate-500 sm:inline">
                  Econ {scoreboard.currentBowler.economy.toFixed(1)}
                </span>
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">No active bowler</p>
          )}

          {/* Current over ribbon */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">This Over</span>
            {scoreboard.currentOverBalls.length === 0 ? (
              <span className="text-[11px] text-slate-500">Waiting for first ball...</span>
            ) : (
              scoreboard.currentOverBalls.map((b, i) => (
                <span
                  key={`${scoreboard.activeOver}-${i}`}
                  className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${outcomeBadgeClass(b)}`}
                >
                  {b}
                </span>
              ))
            )}
            {scoreboard.currentOverBalls.length > 0 && (
              <span className="ml-auto text-[11px] font-semibold text-slate-400 tabular-nums">
                {scoreboard.currentOverRuns} runs
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
