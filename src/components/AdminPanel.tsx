import { useState } from 'react';
import { Pause, Play, RotateCcw, Shield, Zap } from 'lucide-react';
import { api, ApiError } from '../lib/api';

interface AdminPanelProps {
  matchId: string;
  paused: boolean;
  onActionComplete: () => void;
}

const OUTCOMES = ['0', '1', '2', '3', '4', '6', 'W', 'WD', 'NB'];

export function AdminPanel({ matchId, paused, onActionComplete }: AdminPanelProps) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function runAction(payload: { action?: 'ball' | 'pause' | 'resume' | 'reset'; outcome?: string }) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await api.simulate(matchId, payload);
      setStatus(
        res.ball
          ? `Simulated ${res.ball.label} (seq #${res.ball.seq}, ${res.ball.displayOver})`
          : `Action complete: ${res.status}`
      );
      onActionComplete();
    } catch (err) {
      setStatus(err instanceof ApiError ? err.message : 'Admin action failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-glass rounded-2xl border-amber-500/30 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Admin Match Controls</h2>
        </div>
        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
          Role: Admin
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction({ action: paused ? 'resume' : 'pause' })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
        >
          {paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
          {paused ? 'Resume Auto-Sim' : 'Pause Auto-Sim'}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction({ action: 'ball' })}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" />
          Next Ball
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void runAction({ action: 'reset' })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Match Cycle
        </button>
      </div>

      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Inject specific delivery
        </p>
        <div className="flex flex-wrap gap-1.5">
          {OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'ball', outcome: o })}
              className="h-8 min-w-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs font-bold text-white transition hover:border-amber-400 hover:bg-slate-800 disabled:opacity-50"
            >
              {o}
            </button>
          ))}
        </div>
      </div>

      {status && <p className="text-[11px] text-emerald-300">{status}</p>}
    </div>
  );
}
