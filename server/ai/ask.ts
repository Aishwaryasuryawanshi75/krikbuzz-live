import type { MatchFactSheet } from '../cricket/engine.js';
import { callLlm, type AiProviderName } from './providers.js';

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  provider: AiProviderName;
  guardrailNote?: string;
}

const UNANSWERABLE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(weather|rain|temperature|humidity|forecast|wind|dew|cloud)\b/i, reason: 'live weather data' },
  { pattern: /\b(pitch report|pitch moisture|grass|crack|soil|bounce index)\b/i, reason: 'pitch condition reports' },
  { pattern: /\b(crowd|attendance|ticket|stadium capacity|spectator|tv rating|viewership)\b/i, reason: 'attendance or broadcast data' },
  { pattern: /\b(salary|net worth|contract|auction price|age|birthday|wife|height|career|ipl record|world cup|test match|odi|ranking|icc)\b/i, reason: 'off-match biographical or historical career stats' },
  { pattern: /\b(will win|who wins|predict the winner|win probability|betting|odds|next ball|score in next)\b/i, reason: 'future outcome predictions or odds' },
  { pattern: /\b(umpire|referee|coach|owner|sponsor|broadcaster|commentator)\b/i, reason: 'officials, coaches, or broadcast details' },
  { pattern: /\b(president|prime minister|recipe|stock|crypto|bitcoin|python|javascript|movie|song)\b/i, reason: 'non-match topics' },
  { pattern: /\b(ball speed|kmph|km\/h|mph|distance of|meters|metres|launch angle|swing degree|spin rpm|wagon wheel)\b/i, reason: 'ball-tracking telemetry (speed/distance/angles)' },
];

export function collectFactNumbers(facts: MatchFactSheet): Set<string> {
  const nums = new Set<string>(['0', '1', '2', '3', '4', '5', '6', '10']);
  const walk = (val: unknown): void => {
    if (val === null || val === undefined) return;
    if (typeof val === 'number') {
      nums.add(String(val));
      if (Number.isInteger(val)) {
        nums.add(val.toFixed(1));
        nums.add(val.toFixed(2));
      } else {
        nums.add(String(Math.round(val)));
        nums.add(val.toFixed(1));
        nums.add(val.toFixed(2));
      }
      return;
    }
    if (typeof val === 'string') {
      const matches = val.match(/\d+(?:\.\d+)?/g);
      if (matches) {
        for (const m of matches) nums.add(m);
      }
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) walk(item);
      return;
    }
    if (typeof val === 'object') {
      for (const v of Object.values(val as Record<string, unknown>)) walk(v);
    }
  };
  walk(facts);
  return nums;
}

export function verifyAnswerNumbers(answer: string, facts: MatchFactSheet, question: string): {
  valid: boolean;
  suspiciousNumbers: string[];
} {
  const allowed = collectFactNumbers(facts);
  const qNums = question.match(/\d+(?:\.\d+)?/g) ?? [];
  for (const n of qNums) allowed.add(n);

  const ansNums = answer.match(/\d+(?:\.\d+)?/g) ?? [];
  const suspicious = ansNums.filter((n) => !allowed.has(n));
  return { valid: suspicious.length === 0, suspiciousNumbers: suspicious };
}

function normalize(str: string): string {
  return str.toLowerCase().trim();
}

export function answerFromFacts(question: string, facts: MatchFactSheet): AskResult {
  const q = normalize(question);

  // Check explicit out-of-scope patterns first
  for (const rule of UNANSWERABLE_PATTERNS) {
    if (rule.pattern.test(q)) {
      return {
        answer: `I can't answer that because ${rule.reason} isn't available in the stored match data for ${facts.title}. Ask me about the live score, top scorer, wickets, overs, run rate, extras, boundaries, or a specific player's stats in this match.`,
        grounded: true,
        refused: true,
        provider: 'grounded-engine',
      };
    }
  }

  // Player-specific lookup
  const matchedBatter = facts.allBatters.find((b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.toLowerCase().split(' ')[0]));
  const matchedBowler = facts.allBowlers.find((bw) => q.includes(bw.name.toLowerCase()) || q.includes(bw.name.toLowerCase().split(' ')[0]));

  if (matchedBatter && (q.includes('stat') || q.includes('how many') || q.includes('run') || q.includes('score') || q.includes('strike') || q.includes('doing') || q.includes('out') || !matchedBowler)) {
    const status = matchedBatter.isOut ? `out (${matchedBatter.dismissal})` : 'not out';
    return {
      answer: `${matchedBatter.name} (${matchedBatter.team}, innings ${matchedBatter.innings}) has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, SR ${matchedBatter.strikeRate}) and is ${status}.`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  if (matchedBowler && (q.includes('bowl') || q.includes('wicket') || q.includes('economy') || q.includes('over') || q.includes('figure'))) {
    return {
      answer: `${matchedBowler.name} (${matchedBowler.team}, innings ${matchedBowler.innings}) has bowling figures of ${matchedBowler.wickets}/${matchedBowler.runs} in ${matchedBowler.overs} overs (economy ${matchedBowler.economy}, ${matchedBowler.dots} dots, ${matchedBowler.extras} extras).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Top scorer / highest runs
  if (/(top scorer|highest scorer|most runs|leading scorer|orange cap|who.*batting best)/.test(q)) {
    if (!facts.topScorer) {
      return {
        answer: `No batter has scored runs yet in ${facts.title} (current score ${facts.score}).`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    const ts = facts.topScorer;
    return {
      answer: `${ts.name} (${ts.team}) is the top scorer so far with ${ts.runs} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Top wicket taker / best bowler
  if (/(top wicket|most wicket|best bowler|leading bowler|purple cap|who.*most wickets|wicket.?taker)/.test(q)) {
    if (!facts.topWicketTaker) {
      return {
        answer: `No wickets have fallen yet in ${facts.title} (${facts.score}).`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    const tw = facts.topWicketTaker;
    return {
      answer: `${tw.name} (${tw.team}) leads the wicket-takers with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runs} runs in ${tw.overs} overs (economy ${tw.economy}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Over-specific lookup
  const overMatch = q.match(/over\s+(\d+)/);
  if (overMatch) {
    const overNum = Number(overMatch[1]);
    const matching = facts.overByOver.filter((o) => o.over === overNum);
    if (matching.length === 0) {
      return {
        answer: `Over ${overNum} hasn't been bowled yet in the current match data.`,
        grounded: true,
        refused: true,
        provider: 'grounded-engine',
      };
    }
    const summary = matching
      .map((o) => `Innings ${o.innings} Over ${o.over}: ${o.runs} runs, ${o.wickets} wicket${o.wickets === 1 ? '' : 's'} (bucket ${o.bucket}, ${o.complete ? 'complete' : 'in progress'})`)
      .join('; ');
    return {
      answer: `${summary}.`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Boundaries: sixes / fours
  if (/(six|sixes|6s|maximum)/.test(q)) {
    return {
      answer: `There have been ${facts.totalSixes} six${facts.totalSixes === 1 ? '' : 'es'} hit across the match so far (${facts.score}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }
  if (/(four|fours|4s|boundar)/.test(q)) {
    return {
      answer: `There have been ${facts.totalFours} four${facts.totalFours === 1 ? '' : 's'} and ${facts.totalSixes} six${facts.totalSixes === 1 ? '' : 'es'} hit so far in ${facts.title}.`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Extras
  if (/(extra|wide|no.?ball)/.test(q)) {
    return {
      answer: `Total extras in this match so far: ${facts.totalExtras} (${facts.totalWides} wide${facts.totalWides === 1 ? '' : 's'}, ${facts.totalNoBalls} no-ball${facts.totalNoBalls === 1 ? '' : 's'}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Last wicket / fall of wickets
  if (/(last wicket|fall of wicket|who got out|recent wicket|dismissed)/.test(q)) {
    if (!facts.lastWicket) {
      return {
        answer: `No wickets have fallen yet in ${facts.title} (${facts.score}).`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    const lw = facts.lastWicket;
    return {
      answer: `Last wicket: ${lw.batter} was ${lw.kind} by ${lw.bowler} in innings ${lw.innings} at ${lw.runs}/${lw.wicketNumber} (${lw.overs} overs).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Target / chase / required run rate
  if (/(target|need|require|chase|rrr)/.test(q)) {
    if (facts.currentInnings === 1 || facts.target === null) {
      return {
        answer: `We're still in innings 1 — ${facts.battingTeam} are ${facts.score} (run rate ${facts.runRate}). No target has been set yet.`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    if (facts.resultText) {
      return {
        answer: `${facts.resultText}. Target was ${facts.target}.`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    return {
      answer: `${facts.battingTeam} need ${facts.requiredRuns} runs from ${facts.requiredBalls} balls to reach the target of ${facts.target} (required run rate ${facts.requiredRunRate}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Current batters / crease / bowler
  if (/(who.*batting|at the crease|current batter|striker|on strike)/.test(q)) {
    if (facts.currentBatters.length === 0) {
      return {
        answer: `The innings is currently complete (${facts.score}).`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    const list = facts.currentBatters
      .map((b) => `${b.name}${b.onStrike ? '*' : ''} ${b.runs}(${b.balls})`)
      .join(' and ');
    return {
      answer: `Currently batting for ${facts.battingTeam}: ${list}.`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  if (/(who.*bowling|current bowler)/.test(q)) {
    if (!facts.currentBowler) {
      return {
        answer: `No active bowler at the moment (${facts.score}).`,
        grounded: true,
        refused: false,
        provider: 'grounded-engine',
      };
    }
    const bw = facts.currentBowler;
    return {
      answer: `Current bowler: ${bw.name} (${bw.wickets}/${bw.runs} in ${bw.overs} overs, economy ${bw.economy}).`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Live score / run rate / summary / status
  if (/(score|run rate|crr|over|status|summary|what.*happening|update|innings|result|who.*lead|match)/.test(q)) {
    let msg = `${facts.battingTeam} are ${facts.score} with a run rate of ${facts.runRate}`;
    if (facts.currentInnings === 2 && facts.target !== null) {
      msg += facts.resultText
        ? `. ${facts.resultText}`
        : `, needing ${facts.requiredRuns} runs from ${facts.requiredBalls} balls (target ${facts.target}, RRR ${facts.requiredRunRate})`;
    }
    if (facts.topScorer) {
      msg += `. Top scorer: ${facts.topScorer.name} ${facts.topScorer.runs}(${facts.topScorer.balls})`;
    }
    return {
      answer: `${msg}.`,
      grounded: true,
      refused: false,
      provider: 'grounded-engine',
    };
  }

  // Default honest refusal when question doesn't match verifiable match data
  return {
    answer: `I don't have enough match data to answer "${question.trim()}" without guessing. I can answer questions about the live score (${facts.score}), run rate, target, top scorer, wicket-takers, overs, boundaries, extras, last wicket, or players in ${facts.title}.`,
    grounded: true,
    refused: true,
    provider: 'grounded-engine',
  };
}

export async function askTheMatch(question: string, facts: MatchFactSheet): Promise<AskResult> {
  const cleaned = question.trim();
  if (!cleaned) {
    return {
      answer: 'Please enter a question about the match.',
      grounded: true,
      refused: true,
      provider: 'grounded-engine',
    };
  }

  // Deterministic pre-guardrail: immediately refuse clearly unanswerable/off-topic questions
  for (const rule of UNANSWERABLE_PATTERNS) {
    if (rule.pattern.test(cleaned)) {
      return answerFromFacts(cleaned, facts);
    }
  }

  const llm = await callLlm({
    systemPrompt: `You are Krikbuzz Live's strictly grounded cricket analyst.
Rules:
1. Answer ONLY using the exact JSON facts provided below.
2. NEVER invent, guess, estimate, or extrapolate ANY statistic or number.
3. If the JSON does not contain the answer, politely refuse and explain what IS available in the match data.
4. Keep answers concise (1-3 sentences) and accurate.`,
    userPrompt: `Match Facts JSON:\n${JSON.stringify(facts)}\n\nFan Question: ${cleaned}`,
    temperature: 0.1,
    maxTokens: 160,
    timeoutMs: 5500,
  });

  if (!llm) {
    return answerFromFacts(cleaned, facts);
  }

  const verification = verifyAnswerNumbers(llm.text, facts, cleaned);
  if (!verification.valid) {
    const fallback = answerFromFacts(cleaned, facts);
    return {
      ...fallback,
      guardrailNote: `Rejected unverified LLM figure(s): ${verification.suspiciousNumbers.join(', ')}`,
    };
  }

  const refused = /\b(don't have|do not have|not available|cannot answer|can't answer|isn't in|no data)\b/i.test(llm.text);
  return {
    answer: llm.text,
    grounded: true,
    refused,
    provider: llm.provider,
  };
}
