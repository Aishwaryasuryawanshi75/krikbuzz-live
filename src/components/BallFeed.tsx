import { Sparkles, Activity } from 'lucide-react';
import type { BallEvent, InningsSummary } from '../types';
import { outcomeBadgeClass } from './Scoreboard';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummary[];
  loading: boolean;
}

export function BallFeed({ balls, summaries, loading }: BallFeedProps) {
  if (loading && balls.length === 0) {
    return (
      <div className="card-glass rounded-2xl p-5">
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-full bg-slate-800" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-1/3 rounded bg-slate-800" />
                <div className="h-3 w-4/5 rounded bg-slate-800/70" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* G2: Innings AI Summary Highlights */}
      {summaries.map((sum) => (
        <div
          key={sum.id}
          className="animate-pop rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/12 via-slate-900/90 to-slate-950/90 p-4"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Innings {sum.innings} Summary · AI Highlights</span>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300">
              {sum.provider === 'grounded-engine' ? 'Grounded AI' : sum.provider}
            </span>
          </div>
          <p className="font-display text-sm font-bold text-white sm:text-base">{sum.headline}</p>
          <ul className="mt-2.5 space-y-1.5 text-xs text-slate-200">
            {sum.highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-bold text-amber-300">
                  {i + 1}
                </span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="card-glass rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
          </div>
          <span className="text-[11px] font-medium text-slate-400 tabular-nums">
            {balls.length} recent
          </span>
        </div>

        {balls.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Waiting for the next delivery... Stay tuned!
          </div>
        ) : (
          <ul className="divide-y divide-slate-800/60 max-h-[540px] overflow-y-auto" aria-label="Live ball feed">
            {balls.map((ball, idx) => (
              <li
                key={`${ball.matchId}-${ball.seq}`}
                className={`px-4 py-3 transition hover:bg-slate-800/35 ${idx === 0 ? 'animate-pop bg-slate-800/20' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <span
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border text-xs font-extrabold ${outcomeBadgeClass(
                        ball.label
                      )}`}
                    >
                      {ball.label}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                      {ball.displayOver}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span className="font-semibold text-white">
                        {ball.bowler} to {ball.batter}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                        #{ball.seq} · {ball.battingTeam} {ball.score.runs}/{ball.score.wickets}
                      </span>
                    </div>

                    <p className="mt-1 text-xs leading-relaxed text-slate-300">
                      {ball.commentary ? (
                        ball.commentary
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-slate-500 italic">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/60 animate-ping" />
                          Generating grounded commentary...
                        </span>
                      )}
                    </p>

                    {ball.overCompleted && ball.overRuns !== null && (
                      <div className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                        End of Over {ball.over} · {ball.overRuns} runs
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
