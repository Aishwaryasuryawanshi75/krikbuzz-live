import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { AuthUser, ChatMessage } from '../types';
import { api, ApiError } from '../lib/api';

interface FanChatProps {
  matchId: string;
  user: AuthUser | null;
  messages: ChatMessage[];
  onOpenAuth: () => void;
}

export function FanChat({ matchId, user, messages, onOpenAuth }: FanChatProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ status?: number; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      await api.sendChat(matchId, trimmed);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError({
            status: 422,
            text: `Blocked by AI moderation: ${err.reason || err.message}`,
          });
        } else {
          setError({ status: err.status, text: err.message });
        }
      } else {
        setError({ text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card-glass flex h-[430px] flex-col rounded-2xl overflow-hidden lg:h-[460px]">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Live Fan Chat</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          AI Moderated · 5/10s
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5" aria-live="polite" aria-label="Chat messages">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400">
            <MessageSquare className="mb-2 h-7 w-7 text-slate-600" aria-hidden="true" />
            <p className="font-medium text-slate-300">No messages yet</p>
            <p className="mt-0.5 text-[11px] text-slate-500">Cheer for your team — keep it friendly!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`animate-pop flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">{m.userName}</span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1 py-px text-[9px] font-bold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                  <span>
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed break-words ${
                    isMe
                      ? 'rounded-tr-sm bg-emerald-500/20 border border-emerald-500/35 text-emerald-50'
                      : 'rounded-tl-sm bg-slate-800/80 border border-slate-700/70 text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
            error.status === 422
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="border-t border-slate-800/80 p-2.5 shrink-0">
        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-slate-800"
          >
            Sign in to join the live chat
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={280}
              placeholder="Say something about the match..."
              aria-label="Chat message"
              className="flex-1 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Send chat message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
