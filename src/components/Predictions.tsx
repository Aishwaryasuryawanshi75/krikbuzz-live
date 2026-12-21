import { useState } from 'react';
import { CheckCircle2, Lock, Target, Trophy, XCircle } from 'lucide-react';
import type { AuthUser, PredictionBucket, PredictionRecord, Scoreboard } from '../types';
import { api, ApiError } from '../lib/api';

interface PredictionsProps {
  matchId: string;
  scoreboard: Scoreboard;
  user: AuthUser | null;
  predictions: PredictionRecord[];
  onSubmitted: () => void;
  onOpenAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5', desc: 'Tight over' },
  { value: '6-10', label: '6–10', desc: 'Steady over' },
  { value: '11+', label: '11+', desc: 'Big over!' },
];

export function Predictions({
  matchId,
  scoreboard,
  user,
  predictions,
  onSubmitted,
  onOpenAuth,
}: PredictionsProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const openOver = scoreboard.nextOpenOver;
  const openInnings = scoreboard.currentInnings;

  const alreadyPredictedForOpen =
    openOver !== null &&
    predictions.some(
      (p) => p.cycle === scoreboard.cycle && p.innings === openInnings && p.over === openOver
    );

  async function handlePredict() {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (openOver === null) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.submitPrediction(matchId, openInnings, openOver, selectedBucket);
      setFeedback({
        type: 'ok',
        text: `Locked in! Predicted ${selectedBucket} runs for Innings ${openInnings}, Over ${openOver}.`,
      });
      onSubmitted();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="card-glass rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-white">Predict Next Over Runs</h2>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            Exact = 10 pts · Adjacent = 3 pts
          </span>
        </div>

        {openOver === null ? (
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/70 p-4 text-center text-xs text-slate-300">
            <Lock className="mx-auto mb-1.5 h-5 w-5 text-amber-400" aria-hidden="true" />
            {scoreboard.phase === 'innings_break'
              ? 'Innings break — Over 1 predictions for Innings 2 open in a moment!'
              : scoreboard.phase === 'completed'
                ? 'Match finished — next match predictions open shortly!'
                : 'All overs in this innings have started and are locked.'}
          </div>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between rounded-xl border border-slate-700/70 bg-slate-900/70 px-3 py-2 text-xs">
              <span className="text-slate-300">
                Open target:{' '}
                <strong className="font-bold text-white">
                  Innings {openInnings} · Over {openOver}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Locks at ball 1
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket prediction">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={alreadyPredictedForOpen || submitting}
                    onClick={() => setSelectedBucket(b.value)}
                    className={`rounded-xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-md shadow-emerald-950/60'
                        : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <p className="font-display text-lg font-bold tabular-nums">{b.label}</p>
                    <p className="text-[10px] text-slate-400">{b.desc}</p>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handlePredict}
              disabled={alreadyPredictedForOpen || submitting}
              className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
            >
              {!user
                ? 'Sign in to predict'
                : alreadyPredictedForOpen
                  ? `Already predicted Over ${openOver}`
                  : submitting
                    ? 'Submitting...'
                    : `Lock Prediction (${selectedBucket} runs)`}
            </button>
          </>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Personal history */}
      <div className="card-glass rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Your Predictions</h3>
          <span className="text-[11px] text-slate-400">{predictions.length} total</span>
        </div>

        {!user ? (
          <p className="p-5 text-center text-xs text-slate-400">
            Sign in to save predictions and climb the live leaderboard.
          </p>
        ) : predictions.length === 0 ? (
          <p className="p-5 text-center text-xs text-slate-400">
            No predictions yet — pick a bucket above before the next over starts!
          </p>
        ) : (
          <ul className="divide-y divide-slate-800/60 max-h-64 overflow-y-auto">
            {predictions.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-white">
                    Inn {p.innings} · Over {p.over}{' '}
                    <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      {p.bucket}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {p.status === 'pending'
                      ? 'Waiting for over to finish...'
                      : `Actual: ${p.actualRuns} runs (${p.actualBucket})`}
                  </p>
                </div>
                <div>
                  {p.status === 'exact' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" /> +10
                    </span>
                  )}
                  {p.status === 'adjacent' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                      <Trophy className="h-3.5 w-3.5" /> +3
                    </span>
                  )}
                  {p.status === 'missed' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-400">
                      <XCircle className="h-3.5 w-3.5" /> 0
                    </span>
                  )}
                  {p.status === 'pending' && (
                    <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-semibold text-slate-300">
                      PENDING
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
