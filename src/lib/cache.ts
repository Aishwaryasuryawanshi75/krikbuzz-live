import type { BallEvent, InningsSummary, Scoreboard } from '../types';

const SCORE_PREFIX = 'krikbuzz_cache_score_';
const BALLS_PREFIX = 'krikbuzz_cache_balls_';
const SUMMARIES_PREFIX = 'krikbuzz_cache_summaries_';

export function saveCachedSnapshot(
  matchId: string,
  scoreboard: Scoreboard,
  balls: BallEvent[],
  summaries: InningsSummary[]
): void {
  try {
    localStorage.setItem(`${SCORE_PREFIX}${matchId}`, JSON.stringify(scoreboard));
    localStorage.setItem(`${BALLS_PREFIX}${matchId}`, JSON.stringify(balls.slice(0, 40)));
    localStorage.setItem(`${SUMMARIES_PREFIX}${matchId}`, JSON.stringify(summaries));
  } catch {
    // Ignore quota errors
  }
}

export function loadCachedSnapshot(matchId: string): {
  scoreboard: Scoreboard | null;
  balls: BallEvent[];
  summaries: InningsSummary[];
} {
  try {
    const scoreRaw = localStorage.getItem(`${SCORE_PREFIX}${matchId}`);
    const ballsRaw = localStorage.getItem(`${BALLS_PREFIX}${matchId}`);
    const sumRaw = localStorage.getItem(`${SUMMARIES_PREFIX}${matchId}`);
    return {
      scoreboard: scoreRaw ? (JSON.parse(scoreRaw) as Scoreboard) : null,
      balls: ballsRaw ? (JSON.parse(ballsRaw) as BallEvent[]) : [],
      summaries: sumRaw ? (JSON.parse(sumRaw) as InningsSummary[]) : [],
    };
  } catch {
    return { scoreboard: null, balls: [], summaries: [] };
  }
}
