import type { InningsState } from '../cricket/engine.js';
import { callLlm, type AiProviderName } from './providers.js';

export interface InningsSummaryPayload {
  id: string;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  headline: string;
  highlights: string[];
  provider: AiProviderName;
  createdAt: string;
}

function buildDeterministicSummary(innings: InningsState): { headline: string; highlights: string[] } {
  const batters = Object.values(innings.batters).sort(
    (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate
  );
  const bowlers = Object.values(innings.bowlers).sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  );
  const overs = Object.values(innings.overTotals).sort((a, b) => b.runs - a.runs);

  const topBatter = batters[0];
  const topBowler = bowlers[0];
  const bigOver = overs[0];

  const headline = `${innings.battingTeam.name} finish on ${innings.runs}/${innings.wickets} (${innings.overs} ov, RR ${innings.runRate})`;

  const highlights: string[] = [];

  if (topBatter && topBatter.runs > 0) {
    highlights.push(
      `Top knock: ${topBatter.name} smashed ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours}x4, ${topBatter.sixes}x6, SR ${topBatter.strikeRate}).`
    );
  } else {
    highlights.push(`${innings.battingTeam.code} posted ${innings.runs} runs with ${innings.fours} fours and ${innings.sixes} sixes.`);
  }

  if (topBowler && topBowler.wickets > 0) {
    highlights.push(
      `Pick of the bowlers: ${topBowler.name} returned ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs (econ ${topBowler.economy}).`
    );
  } else if (topBowler) {
    highlights.push(
      `Tightest spell: ${topBowler.name} conceded ${topBowler.runs} in ${topBowler.overs} overs (econ ${topBowler.economy}).`
    );
  }

  if (bigOver) {
    highlights.push(
      `Turning point over: Over ${bigOver.overNumber} yielded ${bigOver.runs} runs (${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}).`
    );
  } else {
    highlights.push(
      `Extras tally: ${innings.extras.total} (${innings.extras.wides} wides, ${innings.extras.noBalls} no-balls).`
    );
  }

  return { headline, highlights: highlights.slice(0, 3) };
}

export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: InningsState
): Promise<InningsSummaryPayload> {
  const det = buildDeterministicSummary(innings);
  const facts = {
    team: innings.battingTeam.name,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: innings.overs,
    runRate: innings.runRate,
    fours: innings.fours,
    sixes: innings.sixes,
    extras: innings.extras,
    topBatters: Object.values(innings.batters)
      .sort((a, b) => b.runs - a.runs)
      .slice(0, 3)
      .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes })),
    topBowlers: Object.values(innings.bowlers)
      .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy)
      .slice(0, 3)
      .map((bw) => ({ name: bw.name, wickets: bw.wickets, runs: bw.runs, overs: bw.overs })),
    oversBreakdown: Object.values(innings.overTotals).map((o) => ({
      over: o.overNumber,
      runs: o.runs,
      wickets: o.wickets,
    })),
  };

  let headline = det.headline;
  let highlights = det.highlights;
  let provider: AiProviderName = 'grounded-engine';

  const llm = await callLlm({
    systemPrompt:
      'Summarize the cricket innings strictly from the JSON. Return ONLY valid JSON: {"headline": "...", "highlights": ["...", "...", "..."]}. Use exactly 3 crisp highlights and NEVER invent numbers not present in the JSON.',
    userPrompt: JSON.stringify(facts),
    temperature: 0.3,
    maxTokens: 200,
    timeoutMs: 5000,
  });

  if (llm) {
    try {
      const m = llm.text.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]) as { headline?: string; highlights?: string[] };
        if (
          typeof parsed.headline === 'string' &&
          parsed.headline.trim().length > 5 &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 5)
        ) {
          headline = parsed.headline.trim();
          highlights = parsed.highlights.map((h) => h.trim());
          provider = llm.provider;
        }
      }
    } catch {
      // Fallback to deterministic grounded summary
    }
  }

  return {
    id: `sum_${matchId}_c${cycle}_i${innings.inningsNumber}`,
    matchId,
    cycle,
    innings: innings.inningsNumber,
    battingTeam: innings.battingTeam.code,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: innings.overs,
    headline,
    highlights,
    provider,
    createdAt: new Date().toISOString(),
  };
}
