import { ClipboardList } from 'lucide-react';
import type { Scoreboard } from '../types';

interface ScorecardSheetProps {
  scoreboard: Scoreboard;
}

export function ScorecardSheet({ scoreboard }: ScorecardSheetProps) {
  return (
    <div className="space-y-3">
      {/* Batting Card */}
      <div className="card-glass rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">
              {scoreboard.battingTeam.name} Batting
            </h2>
          </div>
          <span className="text-xs font-semibold text-slate-300 tabular-nums">
            {scoreboard.runs}/{scoreboard.wickets} ({scoreboard.overs})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2 font-semibold">Batter</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">B</th>
                <th className="px-2 py-2 text-right font-semibold">4s</th>
                <th className="px-2 py-2 text-right font-semibold">6s</th>
                <th className="px-4 py-2 text-right font-semibold">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {scoreboard.battingCard.map((b) => (
                <tr key={b.name} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <p className={`font-medium ${b.isOut ? 'text-slate-300' : 'text-white'}`}>
                      {b.name}
                      {b.onStrike && <span className="ml-1 text-emerald-400 font-bold">*</span>}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {b.isOut ? b.dismissal : 'not out'}
                    </p>
                  </td>
                  <td className="px-2 py-2.5 text-right font-bold text-white tabular-nums">{b.runs}</td>
                  <td className="px-2 py-2.5 text-right text-slate-300 tabular-nums">{b.balls}</td>
                  <td className="px-2 py-2.5 text-right text-slate-400 tabular-nums">{b.fours}</td>
                  <td className="px-2 py-2.5 text-right text-slate-400 tabular-nums">{b.sixes}</td>
                  <td className="px-4 py-2.5 text-right text-slate-300 tabular-nums">{b.strikeRate.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-800/80 px-4 py-2 text-[11px] text-slate-400 flex items-center justify-between">
          <span>
            Extras: <strong className="text-slate-200">{scoreboard.extras.total}</strong> (w{' '}
            {scoreboard.extras.wides}, nb {scoreboard.extras.noBalls})
          </span>
          <span>CRR {scoreboard.runRate.toFixed(2)}</span>
        </div>
      </div>

      {/* Bowling Card */}
      <div className="card-glass rounded-2xl overflow-hidden">
        <div className="border-b border-slate-800/80 px-4 py-3">
          <h3 className="text-sm font-bold text-white">{scoreboard.bowlingTeam.name} Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/60 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2 font-semibold">Bowler</th>
                <th className="px-2 py-2 text-right font-semibold">O</th>
                <th className="px-2 py-2 text-right font-semibold">R</th>
                <th className="px-2 py-2 text-right font-semibold">W</th>
                <th className="px-2 py-2 text-right font-semibold">Dot</th>
                <th className="px-4 py-2 text-right font-semibold">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {scoreboard.bowlingCard.map((bw) => (
                <tr key={bw.name} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 font-medium text-white">{bw.name}</td>
                  <td className="px-2 py-2.5 text-right text-slate-300 tabular-nums">{bw.overs}</td>
                  <td className="px-2 py-2.5 text-right text-slate-300 tabular-nums">{bw.runs}</td>
                  <td className="px-2 py-2.5 text-right font-bold text-emerald-400 tabular-nums">{bw.wickets}</td>
                  <td className="px-2 py-2.5 text-right text-slate-400 tabular-nums">{bw.dots}</td>
                  <td className="px-4 py-2.5 text-right text-slate-300 tabular-nums">{bw.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {scoreboard.fallOfWickets.length > 0 && (
        <div className="card-glass rounded-2xl p-4">
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Fall of Wickets</h3>
          <div className="flex flex-wrap gap-2">
            {scoreboard.fallOfWickets.map((f) => (
              <span
                key={`${f.wicketNumber}-${f.overs}`}
                className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200"
              >
                <strong>{f.runs}/{f.wicketNumber}</strong> ({f.batter}, {f.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
