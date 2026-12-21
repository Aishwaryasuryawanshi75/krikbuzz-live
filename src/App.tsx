import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ClipboardList,
  MessageSquare,
  Shield,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import type {
  AuthUser,
  BallEvent,
  ChatMessage,
  ConnectionStatus,
  InningsSummary,
  LeaderboardEntry,
  PredictionRecord,
  Scoreboard as ScoreboardData,
} from './types';
import { api, clearAuth, getStoredToken, getStoredUser, storeAuth } from './lib/api';
import { ResilientMatchSocket } from './lib/ws';
import { loadCachedSnapshot, saveCachedSnapshot } from './lib/cache';
import { showLocalWicketNotification, subscribeToWicketAlerts } from './lib/push';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { ScorecardSheet } from './components/ScorecardSheet';
import { Predictions } from './components/Predictions';
import { Leaderboard } from './components/Leaderboard';
import { FanChat } from './components/FanChat';
import { AskMatch } from './components/AskMatch';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ToastStack, type ToastItem } from './components/Toast';

type TabId = 'feed' | 'scorecard' | 'predict' | 'ask' | 'chat' | 'rank' | 'admin';

const MATCH_ID = 'demo';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>('feed');
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [aiProvider, setAiProvider] = useState<string>('grounded-engine');
  const [replayedCount, setReplayedCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const [scoreboard, setScoreboard] = useState<ScoreboardData | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [summaries, setSummaries] = useState<InningsSummary[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [flashKey, setFlashKey] = useState(0);
  const [flashType, setFlashType] = useState<'normal' | 'wicket' | 'boundary'>('normal');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const socketRef = useRef<ResilientMatchSocket | null>(null);
  const alertsEnabledRef = useRef(alertsEnabled);
  alertsEnabledRef.current = alertsEnabled;

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshPredictions = useCallback(async () => {
    if (!getStoredToken()) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(MATCH_ID);
      setMyPredictions(res.predictions);
    } catch {
      // ignore if token invalid
    }
  }, []);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await api.getLeaderboard(MATCH_ID);
      setLeaderboard(res.leaderboard);
    } catch {
      // ignore
    }
  }, []);

  const refreshMatchMeta = useCallback(async () => {
    try {
      const res = await api.getMatch(MATCH_ID);
      setScoreboard(res.match);
      setPaused(res.paused);
      setSummaries(res.summaries);
    } catch {
      // ignore
    }
  }, []);

  // Verify stored token on boot
  useEffect(() => {
    if (!getStoredToken()) return;
    api.me()
      .then((res) => setUser(res.user))
      .catch(() => {
        clearAuth();
        setUser(null);
      });
  }, []);

  // Load predictions whenever auth user changes
  useEffect(() => {
    void refreshPredictions();
  }, [user, refreshPredictions]);

  // Initial hydration + resilient WebSocket connection with seq replay
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      // Hydrate instantly from offline cache so PWA feels instant even on spotty networks
      const cached = loadCachedSnapshot(MATCH_ID);
      if (cached.scoreboard) {
        setScoreboard(cached.scoreboard);
        setBalls(cached.balls);
        setSummaries(cached.summaries);
      }

      let initialSince = 0;

      try {
        const [healthRes, matchRes, chatRes, lbRes, ballsRes] = await Promise.all([
          api.health().catch(() => null),
          api.getMatch(MATCH_ID),
          api.getChat(MATCH_ID),
          api.getLeaderboard(MATCH_ID),
          api.getBalls(MATCH_ID, 0),
        ]);

        if (cancelled) return;

        if (healthRes) setAiProvider(healthRes.aiProvider);
        setScoreboard(matchRes.match);
        setPaused(matchRes.paused);
        setSummaries(matchRes.summaries);
        setChatMessages(chatRes.messages);
        setLeaderboard(lbRes.leaderboard);

        const sortedDesc = [...ballsRes.balls].sort((a, b) => b.seq - a.seq).slice(0, 60);
        setBalls(sortedDesc);
        initialSince = ballsRes.lastSeq;
        setError(null);
        setLoading(false);
        saveCachedSnapshot(MATCH_ID, matchRes.match, sortedDesc, matchRes.summaries);
      } catch (err) {
        if (cancelled) return;
        setLoading(false);
        if (!cached.scoreboard) {
          setError('Unable to reach Krikbuzz Live server. Reconnecting...');
        } else {
          setStatus('offline');
        }
        initialSince = cached.scoreboard?.lastSeq ?? 0;
      }

      if (cancelled) return;

      const socket = new ResilientMatchSocket(MATCH_ID, initialSince, {
        onStatus: (nextStatus) => {
          if (!cancelled) setStatus(nextStatus);
        },
        onConnected: ({ replayedCount: count, scoreboard: snap }) => {
          if (cancelled) return;
          setError(null);
          if (snap) setScoreboard(snap);
          if (count > 0) {
            setReplayedCount(count);
            pushToast({
              variant: 'success',
              title: `Caught up ${count} missed ball${count === 1 ? '' : 's'}!`,
              body: 'Your feed is synchronized live with zero gaps.',
            });
          }
        },
        onBall: (ball, nextScoreboard) => {
          if (cancelled) return;
          setBalls((prev) => {
            if (prev.some((b) => b.seq === ball.seq)) return prev;
            const merged = [ball, ...prev].slice(0, 60);
            if (nextScoreboard) {
              setSummaries((currSum) => {
                saveCachedSnapshot(MATCH_ID, nextScoreboard, merged, currSum);
                return currSum;
              });
            }
            return merged;
          });

          if (nextScoreboard) {
            setScoreboard(nextScoreboard);
          }

          if (ball.isWicket) {
            setFlashType('wicket');
            setFlashKey((k) => k + 1);
            const title = `WICKET! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`;
            const body = `${ball.dismissedBatter || ball.batter} ${ball.wicketKind || 'out'} b ${ball.bowler}`;
            pushToast({ variant: 'wicket', title, body });
            if (alertsEnabledRef.current) {
              showLocalWicketNotification(title, body);
            }
          } else if (ball.label === '4' || ball.label === '6') {
            setFlashType('boundary');
            setFlashKey((k) => k + 1);
          }
        },
        onCommentary: ({ seq, commentary, commentarySource }) => {
          if (cancelled) return;
          setBalls((prev) =>
            prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource } : b))
          );
        },
        onChat: (msg) => {
          if (cancelled) return;
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg].slice(-80);
          });
        },
        onLeaderboard: (entries) => {
          if (!cancelled) setLeaderboard(entries);
        },
        onOverComplete: ({ innings, over, actualRuns, leaderboard: entries }) => {
          if (cancelled) return;
          setLeaderboard(entries);
          void refreshPredictions();
          pushToast({
            variant: 'info',
            title: `Over ${over} complete (Inn ${innings})`,
            body: `${actualRuns} runs scored — predictions updated!`,
          });
        },
        onInningsSummary: (summary) => {
          if (cancelled) return;
          setSummaries((prev) => {
            if (prev.some((s) => s.id === summary.id)) return prev;
            return [...prev, summary];
          });
        },
        onScorecard: (snap) => {
          if (!cancelled) setScoreboard(snap);
        },
        onMatchReset: ({ scoreboard: snap }) => {
          if (cancelled) return;
          setScoreboard(snap);
          setSummaries([]);
          pushToast({
            variant: 'info',
            title: `Match #${snap.cycle} starting!`,
            body: `${snap.battingTeam.name} batting first vs ${snap.bowlingTeam.name}`,
          });
        },
      });

      socketRef.current = socket;
      socket.connect();
    }

    void bootstrap();

    const handleOnline = () => socketRef.current?.reconnectNow();
    const handleOffline = () => setStatus('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      socketRef.current?.dispose();
    };
  }, [pushToast, refreshPredictions]);

  async function handleEnableAlerts() {
    const res = await subscribeToWicketAlerts(MATCH_ID);
    setAlertsEnabled(res.enabled);
    pushToast({
      variant: res.enabled ? 'success' : 'info',
      title: res.enabled ? 'Wicket Alerts Active' : 'Notifications',
      body: res.message,
    });
  }

  function handleAuth(token: string, authedUser: AuthUser) {
    storeAuth(token, authedUser);
    setUser(authedUser);
    pushToast({ variant: 'success', title: `Welcome, ${authedUser.name}!` });
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
    setMyPredictions([]);
    if (activeTab === 'admin') setActiveTab('feed');
    pushToast({ variant: 'info', title: 'Signed out' });
  }

  const lastBall = balls[0] ?? null;
  const isOffline = status === 'offline';

  const navTabs: Array<{ id: TabId; label: string; icon: typeof Activity; mobileOnly?: boolean }> = [
    { id: 'feed', label: 'Feed', icon: Activity },
    { id: 'scorecard', label: 'Card', icon: ClipboardList },
    { id: 'predict', label: 'Predict', icon: Target },
    { id: 'ask', label: 'Ask AI', icon: Sparkles },
    { id: 'chat', label: 'Chat', icon: MessageSquare, mobileOnly: true },
    { id: 'rank', label: 'Rank', icon: Trophy, mobileOnly: true },
    ...(user?.role === 'admin' ? [{ id: 'admin' as TabId, label: 'Admin', icon: Shield }] : []),
  ];

  return (
    <div className="min-h-dvh flex flex-col">
      <Header
        status={status}
        replayedCount={replayedCount}
        user={user}
        alertsEnabled={alertsEnabled}
        aiProvider={aiProvider}
        onEnableAlerts={() => void handleEnableAlerts()}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onReconnect={() => socketRef.current?.reconnectNow()}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-5 sm:py-5 pb-20 lg:pb-8">
        {error && !scoreboard && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Primary column */}
          <div className="space-y-4 lg:col-span-8">
            {scoreboard ? (
              <Scoreboard
                scoreboard={scoreboard}
                lastBall={lastBall}
                isOffline={isOffline}
                flashKey={flashKey}
                flashType={flashType}
              />
            ) : (
              <div className="card-glass h-52 animate-pulse rounded-2xl p-5" aria-label="Loading scoreboard" />
            )}

            {/* Desktop tab bar */}
            <nav
              role="tablist"
              aria-label="Match sections"
              className="hidden sm:flex items-center gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-1.5"
            >
              {navTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`${tab.mobileOnly ? 'lg:hidden' : ''} flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Tab panels */}
            <div role="tabpanel">
              {activeTab === 'feed' && (
                <BallFeed balls={balls} summaries={summaries} loading={loading} />
              )}
              {activeTab === 'scorecard' && scoreboard && (
                <ScorecardSheet scoreboard={scoreboard} />
              )}
              {activeTab === 'predict' && scoreboard && (
                <Predictions
                  matchId={MATCH_ID}
                  scoreboard={scoreboard}
                  user={user}
                  predictions={myPredictions}
                  onSubmitted={() => {
                    void refreshPredictions();
                    void refreshLeaderboard();
                  }}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {activeTab === 'ask' && <AskMatch matchId={MATCH_ID} />}
              {activeTab === 'chat' && (
                <div className="lg:hidden">
                  <FanChat
                    matchId={MATCH_ID}
                    user={user}
                    messages={chatMessages}
                    onOpenAuth={() => setAuthOpen(true)}
                  />
                </div>
              )}
              {activeTab === 'rank' && (
                <div className="lg:hidden">
                  <Leaderboard entries={leaderboard} currentUserId={user?.id} />
                </div>
              )}
              {activeTab === 'admin' && user?.role === 'admin' && (
                <AdminPanel
                  matchId={MATCH_ID}
                  paused={paused}
                  onActionComplete={() => void refreshMatchMeta()}
                />
              )}
            </div>
          </div>

          {/* Desktop side rail: Live Chat + Leaderboard always visible */}
          <aside className="hidden space-y-4 lg:col-span-4 lg:block" aria-label="Chat and leaderboard">
            <FanChat
              matchId={MATCH_ID}
              user={user}
              messages={chatMessages}
              onOpenAuth={() => setAuthOpen(true)}
            />
            <Leaderboard entries={leaderboard} currentUserId={user?.id} />
          </aside>
        </div>
      </main>

      {/* Mobile bottom tab navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-[#060d18]/95 backdrop-blur-xl sm:hidden"
      >
        <div className="flex items-center justify-around px-1 py-1.5">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} onAuth={handleAuth} />
      <ToastStack
        items={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
