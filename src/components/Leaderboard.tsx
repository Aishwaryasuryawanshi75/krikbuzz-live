import { Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '../types';

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}

export function Leaderboard({ entries, currentUserId }: LeaderboardProps) {
  return (
    <div className="card-glass rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Live Leaderboard</h2>
        </div>
        <span className="text-[11px] text-slate-400">Auto-updates per over</span>
      </div>

      {entries.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-400">
          <Medal className="mx-auto mb-2 h-6 w-6 text-slate-600" aria-hidden="true" />
          No ranked fans yet. Predict an over bucket to take #1!
        </div>
      ) : (
        <ul className="divide-y divide-slate-800/60 max-h-72 overflow-y-auto">
          {entries.map((entry) => {
            const isMe = entry.userId === currentUserId;
            return (
              <li
                key={entry.userId}
                className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                  isMe ? 'bg-emerald-500/10' : ''
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-slate-950'
                          : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {entry.name} {isMe && <span className="text-emerald-400">(You)</span>}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {entry.exactHits} exact · {entry.adjacentHits} close · {entry.totalPredictions} picks
                    </p>
                  </div>
                </div>
                <span className="font-display text-sm font-bold text-emerald-300 tabular-nums shrink-0">
                  {entry.points} pts
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
