import type { BallEvent } from '../cricket/engine.js';
import { callLlm, type AiProviderName } from './providers.js';

function pickVariant(seq: number, options: string[]): string {
  return options[Math.abs(seq) % options.length];
}

/**
 * Deterministic one-line commentary strictly derived from the BallEvent fields only.
 */
export function buildGroundedCommentary(ball: BallEvent): string {
  const { batter, bowler, displayOver, label, score, wicketKind, dismissedBatter, seq } = ball;
  const scoreStr = `${ball.battingTeam} ${score.runs}/${score.wickets}`;

  if (ball.isWicket) {
    const kind = wicketKind || 'out';
    const who = dismissedBatter || batter;
    return pickVariant(seq, [
      `WICKET! ${bowler} strikes — ${who} is ${kind} at ${displayOver}! ${scoreStr}.`,
      `GONE! Huge breakthrough for ${ball.bowlingTeam} as ${bowler} sends back ${who} (${kind}). ${scoreStr}.`,
      `OUT! ${who} departs (${kind}) off ${bowler} at ${displayOver} — game opens up! ${scoreStr}.`,
    ]);
  }

  if (ball.extraType === 'WD') {
    return pickVariant(seq, [
      `Wide ball from ${bowler} — 1 extra run added, ball to be re-bowled. ${scoreStr}.`,
      `Strays outside the line! ${bowler} concedes a wide (+1 extra). ${scoreStr}.`,
    ]);
  }

  if (ball.extraType === 'NB') {
    return pickVariant(seq, [
      `No-ball called against ${bowler}! 1 extra run to ${ball.battingTeam}. ${scoreStr}.`,
      `Overstepping! ${bowler} bowls a no-ball — extra run added, ${displayOver} stands. ${scoreStr}.`,
    ]);
  }

  switch (label) {
    case '6':
      return pickVariant(seq, [
        `SIX! ${batter} launches ${bowler} into the stands at ${displayOver}! ${scoreStr}.`,
        `MASSIVE! Clean strike from ${batter} off ${bowler} for 6 maximum! ${scoreStr}.`,
        `BOOM! ${batter} deposits ${bowler} way over the rope for six. ${scoreStr}.`,
      ]);
    case '4':
      return pickVariant(seq, [
        `FOUR! ${batter} threads the gap off ${bowler} for a crisp boundary. ${scoreStr}.`,
        `CRUNCHED! ${batter} punches ${bowler} to the fence for 4 at ${displayOver}. ${scoreStr}.`,
        `RACING AWAY! Lovely timing from ${batter} off ${bowler} — four runs! ${scoreStr}.`,
      ]);
    case '3':
      return `${batter} places ${bowler} into the deep and sprints back for 3 runs. ${scoreStr}.`;
    case '2':
      return pickVariant(seq, [
        `Good running! ${batter} works ${bowler} into space for 2 runs. ${scoreStr}.`,
        `Two taken cleanly by ${batter} off ${bowler} at ${displayOver}. ${scoreStr}.`,
      ]);
    case '1':
      return pickVariant(seq, [
        `${batter} rotates strike with a tidy single off ${bowler}. ${scoreStr}.`,
        `Smart cricket — ${batter} nudges ${bowler} for 1 run. ${scoreStr}.`,
      ]);
    default:
      return pickVariant(seq, [
        `Dot ball! Tight line from ${bowler} keeps ${batter} quiet at ${displayOver}. ${scoreStr}.`,
        `No run. ${bowler} beats the bat of ${batter} with good discipline. ${scoreStr}.`,
        `Defended back to ${bowler} by ${batter} — valuable dot ball. ${scoreStr}.`,
      ]);
  }
}

export function extractNumbers(text: string): string[] {
  return text.match(/\d+(?:\.\d+)?/g) ?? [];
}

function buildAllowedNumbers(ball: BallEvent): Set<string> {
  const allowed = new Set<string>([
    '0', '1', '2', '3', '4', '6',
    String(ball.runsTotal),
    String(ball.runsBat),
    String(ball.runsExtra),
    String(ball.score.runs),
    String(ball.score.wickets),
    ball.score.overs,
    String(ball.score.runRate),
    ball.displayOver,
    String(ball.over),
    String(ball.ballInOver),
  ]);
  // Allow individual components of overs like "1.2" -> "1", "2"
  for (const part of ball.displayOver.split('.')) allowed.add(part);
  for (const part of ball.score.overs.split('.')) allowed.add(part);
  if (ball.score.target !== null) allowed.add(String(ball.score.target));
  if (ball.score.requiredRuns !== null) allowed.add(String(ball.score.requiredRuns));
  if (ball.score.requiredBalls !== null) allowed.add(String(ball.score.requiredBalls));
  return allowed;
}

/**
 * Generates one crisp commentary line from the ball data only.
 * Never throws; always falls back to grounded deterministic commentary if LLM is absent, slow, or invents a number.
 */
export async function generateBallCommentary(ball: BallEvent): Promise<{ text: string; source: AiProviderName }> {
  const ballFact = {
    over: ball.displayOver,
    battingTeam: ball.battingTeam,
    bowlingTeam: ball.bowlingTeam,
    batter: ball.batter,
    bowler: ball.bowler,
    outcome: ball.label,
    runsTotal: ball.runsTotal,
    isWicket: ball.isWicket,
    wicketKind: ball.wicketKind,
    dismissedBatter: ball.dismissedBatter,
    extraType: ball.extraType,
    score: `${ball.score.runs}/${ball.score.wickets}`,
    overs: ball.score.overs,
    target: ball.score.target,
  };

  const llmResult = await callLlm({
    systemPrompt:
      'You are an energetic live cricket commentator. Write EXACTLY ONE short punchy sentence (max 22 words) describing ONLY the given ball JSON. Do not invent any speed, distance, player history, or number not in the JSON.',
    userPrompt: `Ball event JSON:\n${JSON.stringify(ballFact)}`,
    temperature: 0.45,
    maxTokens: 60,
    timeoutMs: 3500,
  });

  if (!llmResult) {
    return { text: buildGroundedCommentary(ball), source: 'grounded-engine' };
  }

  const line = llmResult.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  const allowed = buildAllowedNumbers(ball);
  const nums = extractNumbers(line);
  const hasInventedNumber = nums.some((n) => !allowed.has(n));

  if (!line || line.length > 220 || hasInventedNumber) {
    return { text: buildGroundedCommentary(ball), source: 'grounded-engine' };
  }

  return { text: line, source: llmResult.provider };
}
