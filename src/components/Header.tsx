import { Bell, BellRing, LogIn, LogOut, Radio, RefreshCw, Shield, WifiOff } from 'lucide-react';
import type { AuthUser, ConnectionStatus } from '../types';

interface HeaderProps {
  status: ConnectionStatus;
  replayedCount: number;
  user: AuthUser | null;
  alertsEnabled: boolean;
  aiProvider: string;
  onEnableAlerts: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onReconnect: () => void;
}

export function Header({
  status,
  replayedCount,
  user,
  alertsEnabled,
  aiProvider,
  onEnableAlerts,
  onOpenAuth,
  onLogout,
  onReconnect,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060d18]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-950/50">
            <Radio className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
              <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-block">
                {aiProvider === 'grounded-engine' ? 'Grounded AI' : `${aiProvider} AI`}
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-400">
              Real-time match centre · Ball-by-ball replay
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Live / Reconnecting / Offline pill */}
          <button
            type="button"
            onClick={status !== 'live' ? onReconnect : undefined}
            title={
              status === 'live'
                ? replayedCount > 0
                  ? `Connected · Caught up ${replayedCount} missed ball(s)`
                  : 'Connected live via WebSocket'
                : 'Tap to reconnect'
            }
            aria-label={`Connection status: ${status}`}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              status === 'live'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : status === 'reconnecting' || status === 'connecting'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
            }`}
          >
            {status === 'live' && (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                <span>LIVE</span>
              </>
            )}
            {(status === 'reconnecting' || status === 'connecting') && (
              <>
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span className="hidden sm:inline">{status === 'connecting' ? 'SYNCING' : 'RECONNECTING'}</span>
              </>
            )}
            {status === 'offline' && (
              <>
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                <span>OFFLINE</span>
              </>
            )}
          </button>

          {/* Wicket push alerts button */}
          <button
            type="button"
            onClick={onEnableAlerts}
            aria-label={alertsEnabled ? 'Wicket alerts enabled' : 'Enable wicket push notifications'}
            title={alertsEnabled ? 'Wicket alerts enabled' : 'Enable wicket push alerts'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
              alertsEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-slate-600 hover:text-white'
            }`}
          >
            {alertsEnabled ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          </button>

          {/* Auth control */}
          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-200 sm:flex">
                {user.role === 'admin' && <Shield className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />}
                <span className="max-w-[110px] truncate">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                    Admin
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="flex h-8 items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/70 px-2.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
