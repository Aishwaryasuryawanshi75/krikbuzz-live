import { useRef, useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { api, ApiError } from '../lib/api';

interface AskEntry {
  id: string;
  question: string;
  answer: string;
  refused: boolean;
  provider: string;
  guardrailNote?: string;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'How many sixes and fours so far?',
  'What is the current run rate?',
  'What is the weather at the stadium?',
];

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AskMatch({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [history, setHistory] = useState<AskEntry[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  async function submitQuestion(qText: string) {
    const cleaned = qText.trim();
    if (!cleaned || loading) return;

    setLoading(true);
    setVoiceError(null);
    setQuestion('');

    try {
      const res = await api.askMatch(matchId, cleaned);
      const entry: AskEntry = {
        id: `${Date.now()}`,
        question: cleaned,
        answer: res.answer,
        refused: res.refused,
        provider: res.provider,
        guardrailNote: res.guardrailNote,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 12));

      if (speakEnabled && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: cleaned,
          answer: err instanceof ApiError ? err.message : 'Unable to reach AI analyst right now.',
          refused: true,
          provider: 'error',
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  // Bonus: Voice "Ask the match" via Web Speech API
  function toggleVoice() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError('Voice input is not supported in this browser (try Chrome or Edge).');
      return;
    }

    setVoiceError(null);
    const recognition = new SpeechRec();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recognition.onerror = () => {
      setVoiceError('Could not capture voice — please check mic permission or type your question.');
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    try {
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError('Microphone could not be started.');
    }
  }

  return (
    <div className="card-glass rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-violet-400" aria-hidden="true" />
          <h2 className="text-sm font-bold text-white">Ask the Match (AI + Voice)</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSpeakEnabled((v) => !v)}
            aria-label={speakEnabled ? 'Disable spoken answers' : 'Enable spoken answers'}
            title={speakEnabled ? 'Spoken answers on' : 'Spoken answers off'}
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
              speakEnabled
                ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                : 'border-slate-700 bg-slate-800/70 text-slate-400 hover:text-white'
            }`}
          >
            {speakEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
            <span>{speakEnabled ? 'Voice On' : 'Read Aloud'}</span>
          </button>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Fact-checked
          </span>
        </div>
      </div>

      <p className="text-xs text-slate-400">
        Answers strictly from stored match ball data — never invents stats, and refuses questions outside the scorecard.
      </p>

      {/* Quick prompt chips */}
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(s)}
            className="rounded-full border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:border-violet-400/50 hover:bg-violet-500/15 hover:text-white disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Input row with Voice mic */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={listening ? 'Stop voice listening' : 'Ask using microphone'}
          title={listening ? 'Listening... tap to stop' : 'Ask by voice'}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'border-rose-400 bg-rose-500/25 text-rose-200 animate-pulse'
              : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-violet-400/50 hover:text-white'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder={listening ? 'Listening to your question...' : 'Ask: Who is the top scorer?'}
          aria-label="Ask a question about the match"
          className="flex-1 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-violet-400"
        />

        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white transition hover:bg-violet-400 disabled:bg-slate-700 disabled:text-slate-400"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>

      {voiceError && (
        <p role="alert" className="text-[11px] text-amber-300">
          {voiceError}
        </p>
      )}

      {/* Answers list */}
      <div className="space-y-2.5 max-h-80 overflow-y-auto">
        {loading && (
          <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-3 text-xs text-violet-200 animate-pulse">
            Checking stored ball-by-ball facts...
          </div>
        )}

        {history.length === 0 && !loading ? (
          <div className="rounded-xl border border-dashed border-slate-700/80 p-5 text-center text-xs text-slate-400">
            Try tapping a prompt above or hitting the mic button to ask by voice.
          </div>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="animate-pop rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 space-y-1.5"
            >
              <p className="text-[11px] font-semibold text-violet-300">Q: {item.question}</p>
              <p className="text-xs leading-relaxed text-slate-100">{item.answer}</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] text-slate-400">
                <span
                  className={`rounded-full px-2 py-0.5 font-semibold ${
                    item.refused
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {item.refused ? 'Refused (outside match data)' : 'Grounded in stored stats'}
                </span>
                <span>via {item.provider === 'grounded-engine' ? 'Grounded Fact Engine' : item.provider}</span>
                {item.guardrailNote && (
                  <span className="text-amber-300">({item.guardrailNote})</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
