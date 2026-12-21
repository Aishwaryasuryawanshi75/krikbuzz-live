import type { MatchConfig, TeamConfig } from './data.js';

export type PredictionBucket = '0-5' | '6-10' | '11+';
export type DeliveryOutcome = '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'WD' | 'NB';
export type ExtraType = 'WD' | 'NB' | null;

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  onStrike: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  dots: number;
  extras: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  batter: string;
  bowler: string;
  kind: string;
}

export interface OverSummary {
  innings: number;
  overNumber: number;
  runs: number;
  wickets: number;
  complete: boolean;
  bucket: PredictionBucket;
  balls: string[];
}

export interface InningsState {
  inningsNumber: 1 | 2;
  battingTeam: TeamConfig;
  bowlingTeam: TeamConfig;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
  };
  fours: number;
  sixes: number;
  dots: number;
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  currentBowlerIdx: number;
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
  fallOfWickets: FallOfWicket[];
  overTotals: Record<number, OverSummary>;
  completed: boolean;
  completeReason: string | null;
}

export interface BallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number; // 1-indexed over number (e.g. 1 = overs 0.1..0.6)
  ballInOver: number; // 1..6 for legal balls (or current count for extras)
  displayOver: string; // e.g. "0.3"
  isLegal: boolean;
  outcome: DeliveryOutcome;
  label: string; // "0", "1", "2", "3", "4", "6", "W", "WD", "NB"
  runsTotal: number;
  runsBat: number;
  runsExtra: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketKind: string | null;
  dismissedBatter: string | null;
  batter: string;
  nonStriker: string;
  bowler: string;
  battingTeam: string;
  bowlingTeam: string;
  overCompleted: boolean;
  overRuns: number | null;
  inningsCompleted: boolean;
  matchCompleted: boolean;
  score: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
    target: number | null;
    requiredRuns: number | null;
    requiredBalls: number | null;
    requiredRunRate: number | null;
  };
  commentary: string | null;
  commentarySource: string | null;
  timestamp: string;
}

export interface MatchRuntimeState {
  match: MatchConfig;
  cycle: number;
  lastSeq: number;
  currentInnings: 1 | 2;
  phase: 'live' | 'innings_break' | 'completed';
  innings1: InningsState;
  innings2: InningsState | null;
  target: number | null;
  resultText: string | null;
  winnerCode: string | null;
  recentBalls: BallEvent[];
  updatedAt: string;
}

export interface PublicScoreboard {
  matchId: string;
  title: string;
  shortTitle: string;
  series: string;
  venue: string;
  format: string;
  oversLimit: number;
  cycle: number;
  lastSeq: number;
  phase: 'live' | 'innings_break' | 'completed';
  currentInnings: 1 | 2;
  activeOver: number; // 1-indexed over currently being bowled (locked for predictions)
  nextOpenOver: number | null; // earliest over open for predictions
  battingTeam: { code: string; name: string; color: string; accent: string };
  bowlingTeam: { code: string; name: string; color: string; accent: string };
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  winnerCode: string | null;
  currentOverBalls: string[];
  currentOverRuns: number;
  currentBatters: BatterStats[];
  currentBowler: BowlerStats | null;
  inningsSummaryCards: Array<{
    innings: 1 | 2;
    teamCode: string;
    teamName: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  }>;
  battingCard: BatterStats[];
  bowlingCard: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  extras: { total: number; wides: number; noBalls: number };
  updatedAt: string;
}

export interface MatchFactSheet {
  matchId: string;
  title: string;
  venue: string;
  format: string;
  oversLimit: number;
  cycle: number;
  phase: string;
  ballsBowledTotal: number;
  currentInnings: 1 | 2;
  battingTeam: string;
  battingTeamCode: string;
  bowlingTeam: string;
  bowlingTeamCode: string;
  score: string;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  requiredBalls: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  innings1Summary: string | null;
  innings2Summary: string | null;
  currentBatters: Array<{ name: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; onStrike: boolean }>;
  currentBowler: { name: string; overs: string; runs: number; wickets: number; economy: number } | null;
  topScorer: { name: string; team: string; runs: number; balls: number; fours: number; sixes: number; strikeRate: number } | null;
  topWicketTaker: { name: string; team: string; wickets: number; runs: number; overs: string; economy: number } | null;
  allBatters: Array<{ name: string; team: string; innings: number; runs: number; balls: number; fours: number; sixes: number; strikeRate: number; isOut: boolean; dismissal: string | null }>;
  allBowlers: Array<{ name: string; team: string; innings: number; overs: string; legalBalls: number; runs: number; wickets: number; economy: number; dots: number; extras: number }>;
  totalFours: number;
  totalSixes: number;
  totalExtras: number;
  totalWides: number;
  totalNoBalls: number;
  lastWicket: { wicketNumber: number; batter: string; bowler: string; kind: string; runs: number; overs: string; innings: number } | null;
  recentBalls: Array<{ seq: number; displayOver: string; innings: number; label: string; batter: string; bowler: string; runsTotal: number }>;
  overByOver: Array<{ innings: number; over: number; runs: number; wickets: number; bucket: PredictionBucket; complete: boolean }>;
  fallOfWickets: Array<{ innings: number; wicketNumber: number; batter: string; bowler: string; kind: string; runs: number; overs: string }>;
}

const WICKET_KINDS = ['caught', 'bowled', 'lbw', 'caught behind', 'stumped'];
const BOWLER_ORDER_ROTATION = [0, 1, 2, 3, 4];

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

export function calcStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs / balls) * 100).toFixed(1));
}

export function calcEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

export function getRunsBucket(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  actualBucket: PredictionBucket;
  points: number;
  status: 'exact' | 'adjacent' | 'missed';
} {
  const actualBucket = getRunsBucket(actualRuns);
  if (predicted === actualBucket) {
    return { actualBucket, points: 10, status: 'exact' };
  }
  const order: PredictionBucket[] = ['0-5', '6-10', '11+'];
  const diff = Math.abs(order.indexOf(predicted) - order.indexOf(actualBucket));
  if (diff === 1) {
    return { actualBucket, points: 3, status: 'adjacent' };
  }
  return { actualBucket, points: 0, status: 'missed' };
}

export function isValidBucket(value: unknown): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

function createInningsState(
  inningsNumber: 1 | 2,
  battingTeam: TeamConfig,
  bowlingTeam: TeamConfig
): InningsState {
  const batters: Record<string, BatterStats> = {};
  const opener0 = battingTeam.batters[0];
  const opener1 = battingTeam.batters[1];
  batters[opener0] = {
    name: opener0,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissal: null,
    onStrike: true,
  };
  batters[opener1] = {
    name: opener1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissal: null,
    onStrike: false,
  };

  const bowlers: Record<string, BowlerStats> = {};
  const firstBowler = bowlingTeam.bowlers[0];
  bowlers[firstBowler] = {
    name: firstBowler,
    legalBalls: 0,
    overs: '0.0',
    runs: 0,
    wickets: 0,
    economy: 0,
    dots: 0,
    extras: 0,
  };

  return {
    inningsNumber,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: { total: 0, wides: 0, noBalls: 0 },
    fours: 0,
    sixes: 0,
    dots: 0,
    strikerIdx: 0,
    nonStrikerIdx: 1,
    nextBatterIdx: 2,
    currentBowlerIdx: 0,
    batters,
    bowlers,
    fallOfWickets: [],
    overTotals: {},
    completed: false,
    completeReason: null,
  };
}

export function createMatchState(match: MatchConfig, cycle = 1, lastSeq = 0): MatchRuntimeState {
  // Alternate who bats first each cycle for variety
  const swapOrder = cycle % 2 === 0;
  const firstBat = swapOrder ? match.teamB : match.teamA;
  const firstBowl = swapOrder ? match.teamA : match.teamB;

  return {
    match,
    cycle,
    lastSeq,
    currentInnings: 1,
    phase: 'live',
    innings1: createInningsState(1, firstBat, firstBowl),
    innings2: null,
    target: null,
    resultText: null,
    winnerCode: null,
    recentBalls: [],
    updatedAt: new Date().toISOString(),
  };
}

export function getActiveInnings(state: MatchRuntimeState): InningsState {
  if (state.currentInnings === 2 && state.innings2) return state.innings2;
  return state.innings1;
}

/**
 * Returns the 1-indexed over number that has currently STARTED (i.e. is locked).
 * - Before any ball of innings is bowled (legalBalls=0 and no extras in over 1): 0
 * - Once any ball (even a wide/no-ball) of Over 1 is bowled: 1
 * - Right after Over 1 completes (6 legal balls, before Over 2 starts): 1 (so Over 2 is OPEN!)
 * - Once Over 2's first ball is bowled: 2
 */
export function getStartedOver(innings: InningsState): number {
  const startedFromLegal = Math.floor(innings.legalBalls / 6) + (innings.legalBalls % 6 > 0 ? 1 : 0);
  const startedFromExtras = Object.keys(innings.overTotals).reduce((max, k) => Math.max(max, Number(k)), 0);
  return Math.max(startedFromLegal, startedFromExtras);
}

export function isOverLockedForPrediction(
  state: MatchRuntimeState,
  inningsNumber: number,
  overNumber: number
): { locked: boolean; reason?: string } {
  if (overNumber < 1 || overNumber > state.match.oversLimit) {
    return { locked: true, reason: `Over must be between 1 and ${state.match.oversLimit}.` };
  }
  if (state.phase === 'completed') {
    return { locked: true, reason: 'This match has already ended.' };
  }
  if (inningsNumber < state.currentInnings) {
    return { locked: true, reason: `Innings ${inningsNumber} has already finished.` };
  }
  if (inningsNumber === state.currentInnings) {
    const active = getActiveInnings(state);
    if (active.completed) {
      return { locked: true, reason: `Innings ${inningsNumber} has already finished.` };
    }
    const startedOver = getStartedOver(active);
    if (overNumber <= startedOver) {
      return { locked: true, reason: `Over ${overNumber} is locked because it has already started.` };
    }
  }
  if (inningsNumber > 2) {
    return { locked: true, reason: 'Invalid innings number.' };
  }
  return { locked: false };
}

export function pickWeightedOutcome(state: MatchRuntimeState): DeliveryOutcome {
  const active = getActiveInnings(state);
  const totalBalls = state.match.oversLimit * 6;
  const ballsLeft = Math.max(1, totalBalls - active.legalBalls);
  const isChase = state.currentInnings === 2 && state.target !== null;
  const rrr = isChase && state.target !== null ? ((state.target - active.runs) / ballsLeft) * 6 : 10;

  // Dynamic weights make the T5 feel genuinely exciting
  const aggressive = active.legalBalls >= totalBalls - 12 || (isChase && rrr > 11);
  const table: Array<[DeliveryOutcome, number]> = aggressive
    ? [
        ['0', 16],
        ['1', 26],
        ['2', 11],
        ['3', 2],
        ['4', 18],
        ['6', 13],
        ['W', 8],
        ['WD', 4],
        ['NB', 2],
      ]
    : [
        ['0', 24],
        ['1', 31],
        ['2', 10],
        ['3', 2],
        ['4', 14],
        ['6', 7],
        ['W', 6],
        ['WD', 4],
        ['NB', 2],
      ];

  const sum = table.reduce((acc, [, w]) => acc + w, 0);
  let roll = Math.random() * sum;
  for (const [outcome, weight] of table) {
    roll -= weight;
    if (roll <= 0) return outcome;
  }
  return '1';
}

export function startSecondInnings(state: MatchRuntimeState): void {
  if (state.innings2) return;
  state.innings2 = createInningsState(2, state.innings1.bowlingTeam, state.innings1.battingTeam);
  state.currentInnings = 2;
  state.phase = 'live';
  state.updatedAt = new Date().toISOString();
}

export function ensureBatter(innings: InningsState, idx: number): BatterStats {
  const name = innings.battingTeam.batters[idx] ?? `Batter ${idx + 1}`;
  if (!innings.batters[name]) {
    innings.batters[name] = {
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      isOut: false,
      dismissal: null,
      onStrike: false,
    };
  }
  return innings.batters[name];
}

export function ensureBowler(innings: InningsState, idx: number): BowlerStats {
  const bowlers = innings.bowlingTeam.bowlers;
  const name = bowlers[idx % bowlers.length];
  if (!innings.bowlers[name]) {
    innings.bowlers[name] = {
      name,
      legalBalls: 0,
      overs: '0.0',
      runs: 0,
      wickets: 0,
      economy: 0,
      dots: 0,
      extras: 0,
    };
  }
  return innings.bowlers[name];
}

/**
 * Pure deterministic delivery transition. Mutates `state` in place and returns the canonical BallEvent.
 */
export function applyDelivery(
  state: MatchRuntimeState,
  outcome: DeliveryOutcome,
  timestamp = new Date().toISOString()
): BallEvent {
  // If we were in innings break and an admin triggers a ball manually, start innings 2 automatically
  if (state.phase === 'innings_break') {
    startSecondInnings(state);
  }
  if (state.phase === 'completed') {
    throw new Error('Cannot apply delivery to a completed match.');
  }

  const innings = getActiveInnings(state);
  const oversLimit = state.match.oversLimit;
  const maxLegalBalls = oversLimit * 6;

  const isWide = outcome === 'WD';
  const isNoBall = outcome === 'NB';
  const isLegal = !isWide && !isNoBall;
  const isWicket = outcome === 'W';

  const overNumber = Math.floor(innings.legalBalls / 6) + 1;
  const currentBallInOver = (innings.legalBalls % 6) + 1;

  const striker = ensureBatter(innings, innings.strikerIdx);
  const nonStriker = ensureBatter(innings, innings.nonStrikerIdx);
  const bowler = ensureBowler(innings, innings.currentBowlerIdx);

  let runsBat = 0;
  let runsExtra = 0;
  let extraType: ExtraType = null;
  let wicketKind: string | null = null;
  let dismissedBatter: string | null = null;

  if (isWide) {
    runsExtra = 1;
    extraType = 'WD';
    innings.extras.wides += 1;
    innings.extras.total += 1;
    bowler.extras += 1;
  } else if (isNoBall) {
    runsExtra = 1;
    extraType = 'NB';
    innings.extras.noBalls += 1;
    innings.extras.total += 1;
    bowler.extras += 1;
    striker.balls += 1;
  } else if (isWicket) {
    striker.balls += 1;
    striker.isOut = true;
    wicketKind = WICKET_KINDS[(state.lastSeq + innings.wickets) % WICKET_KINDS.length];
    striker.dismissal = `${wicketKind} b ${bowler.name}`;
    dismissedBatter = striker.name;
    innings.wickets += 1;
    bowler.wickets += 1;
    bowler.dots += 1;
    innings.dots += 1;
  } else {
    runsBat = Number(outcome);
    striker.runs += runsBat;
    striker.balls += 1;
    if (runsBat === 0) {
      innings.dots += 1;
      bowler.dots += 1;
    } else if (runsBat === 4) {
      striker.fours += 1;
      innings.fours += 1;
    } else if (runsBat === 6) {
      striker.sixes += 1;
      innings.sixes += 1;
    }
  }

  const runsTotal = runsBat + runsExtra;
  innings.runs += runsTotal;
  bowler.runs += runsTotal;

  if (isLegal) {
    innings.legalBalls += 1;
    bowler.legalBalls += 1;
  }

  striker.strikeRate = calcStrikeRate(striker.runs, striker.balls);
  bowler.overs = formatOvers(bowler.legalBalls);
  bowler.economy = calcEconomy(bowler.runs, bowler.legalBalls);
  innings.overs = formatOvers(innings.legalBalls);
  innings.runRate = calcRunRate(innings.runs, innings.legalBalls);

  // Record over summary
  if (!innings.overTotals[overNumber]) {
    innings.overTotals[overNumber] = {
      innings: innings.inningsNumber,
      overNumber,
      runs: 0,
      wickets: 0,
      complete: false,
      bucket: '0-5',
      balls: [],
    };
  }
  const overRec = innings.overTotals[overNumber];
  overRec.runs += runsTotal;
  if (isWicket) overRec.wickets += 1;
  overRec.balls.push(outcome);
  overRec.bucket = getRunsBucket(overRec.runs);

  const displayOver = isLegal
    ? formatOvers(innings.legalBalls)
    : `${Math.floor(innings.legalBalls / 6)}.${innings.legalBalls % 6}`;

  if (isWicket && dismissedBatter && wicketKind) {
    innings.fallOfWickets.push({
      wicketNumber: innings.wickets,
      runs: innings.runs,
      overs: displayOver,
      batter: dismissedBatter,
      bowler: bowler.name,
      kind: wicketKind,
    });
  }

  // Advance seq monotonically
  state.lastSeq += 1;

  // Check over / innings / match completion
  const overCompletedByBalls = isLegal && innings.legalBalls % 6 === 0;
  const allOut = innings.wickets >= 10;
  const oversFinished = innings.legalBalls >= maxLegalBalls;
  const chasedTarget = state.currentInnings === 2 && state.target !== null && innings.runs >= state.target;

  const inningsCompleted = allOut || oversFinished || chasedTarget;
  const overCompleted = overCompletedByBalls || inningsCompleted;
  let overRuns: number | null = null;

  if (overCompleted) {
    overRec.complete = true;
    overRuns = overRec.runs;
  }

  // Rotate strike / bring in new batter
  if (isWicket && !allOut && !inningsCompleted) {
    striker.onStrike = false;
    innings.strikerIdx = innings.nextBatterIdx;
    innings.nextBatterIdx += 1;
    const incoming = ensureBatter(innings, innings.strikerIdx);
    incoming.onStrike = true;
  } else if (runsBat % 2 === 1) {
    const tmp = innings.strikerIdx;
    innings.strikerIdx = innings.nonStrikerIdx;
    innings.nonStrikerIdx = tmp;
  }

  // End-of-over strike rotation & bowler change
  if (overCompletedByBalls && !inningsCompleted) {
    const tmp = innings.strikerIdx;
    innings.strikerIdx = innings.nonStrikerIdx;
    innings.nonStrikerIdx = tmp;

    const nextOverIdx = Math.floor(innings.legalBalls / 6);
    innings.currentBowlerIdx = BOWLER_ORDER_ROTATION[nextOverIdx % BOWLER_ORDER_ROTATION.length];
    ensureBowler(innings, innings.currentBowlerIdx);
  }

  // Sync onStrike flags
  for (const b of Object.values(innings.batters)) {
    b.onStrike = false;
  }
  if (!inningsCompleted) {
    const currS = ensureBatter(innings, innings.strikerIdx);
    currS.onStrike = true;
  }

  let matchCompleted = false;
  if (inningsCompleted) {
    innings.completed = true;
    if (chasedTarget) {
      innings.completeReason = 'target_chased';
    } else if (allOut) {
      innings.completeReason = 'all_out';
    } else {
      innings.completeReason = 'overs_completed';
    }

    if (state.currentInnings === 1) {
      state.target = innings.runs + 1;
      state.phase = 'innings_break';
    } else {
      matchCompleted = true;
      state.phase = 'completed';
      const target = state.target ?? 1;
      if (innings.runs >= target) {
        const wktsLeft = Math.max(1, 10 - innings.wickets);
        const ballsLeft = Math.max(0, maxLegalBalls - innings.legalBalls);
        state.winnerCode = innings.battingTeam.code;
        state.resultText = `${innings.battingTeam.name} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}${ballsLeft > 0 ? ` (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} left)` : ''}`;
      } else if (innings.runs === target - 1) {
        state.winnerCode = null;
        state.resultText = `Match tied! Both teams finished on ${innings.runs}`;
      } else {
        const margin = target - 1 - innings.runs;
        state.winnerCode = innings.bowlingTeam.code;
        state.resultText = `${innings.bowlingTeam.name} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    }
  }

  const requiredRuns =
    state.currentInnings === 2 && state.target !== null
      ? Math.max(0, state.target - innings.runs)
      : null;
  const requiredBalls =
    state.currentInnings === 2 ? Math.max(0, maxLegalBalls - innings.legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Number((requiredRuns / (requiredBalls / 6)).toFixed(2))
      : null;

  const event: BallEvent = {
    type: 'ball',
    matchId: state.match.id,
    seq: state.lastSeq,
    cycle: state.cycle,
    innings: innings.inningsNumber,
    over: overNumber,
    ballInOver: isLegal ? ((innings.legalBalls - 1) % 6) + 1 : currentBallInOver,
    displayOver,
    isLegal,
    outcome,
    label: outcome,
    runsTotal,
    runsBat,
    runsExtra,
    extraType,
    isWicket,
    wicketKind,
    dismissedBatter,
    batter: striker.name,
    nonStriker: nonStriker.name,
    bowler: bowler.name,
    battingTeam: innings.battingTeam.code,
    bowlingTeam: innings.bowlingTeam.code,
    overCompleted,
    overRuns,
    inningsCompleted,
    matchCompleted,
    score: {
      runs: innings.runs,
      wickets: innings.wickets,
      legalBalls: innings.legalBalls,
      overs: innings.overs,
      runRate: innings.runRate,
      target: state.currentInnings === 2 ? state.target : null,
      requiredRuns,
      requiredBalls,
      requiredRunRate,
    },
    commentary: null,
    commentarySource: null,
    timestamp,
  };

  state.recentBalls.unshift(event);
  if (state.recentBalls.length > 60) {
    state.recentBalls.length = 60;
  }
  state.updatedAt = timestamp;
  return event;
}

export function replayBallsToState(match: MatchConfig, cycle: number, rows: Array<{
  seq: number;
  outcome: DeliveryOutcome;
  timestamp: string;
  commentary?: string | null;
  commentarySource?: string | null;
}>): MatchRuntimeState {
  // Start with seq offset so replayed deliveries keep their exact persisted seq values
  const startSeq = rows.length > 0 ? rows[0].seq - 1 : 0;
  const state = createMatchState(match, cycle, startSeq);
  for (const row of rows) {
    state.lastSeq = row.seq - 1;
    const ev = applyDelivery(state, row.outcome, row.timestamp);
    if (row.commentary) {
      ev.commentary = row.commentary;
      ev.commentarySource = row.commentarySource ?? null;
    }
  }
  return state;
}

export function buildPublicScoreboard(state: MatchRuntimeState): PublicScoreboard {
  const active = getActiveInnings(state);
  const maxLegalBalls = state.match.oversLimit * 6;
  const requiredRuns =
    state.currentInnings === 2 && state.target !== null
      ? Math.max(0, state.target - active.runs)
      : null;
  const requiredBalls =
    state.currentInnings === 2 ? Math.max(0, maxLegalBalls - active.legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Number((requiredRuns / (requiredBalls / 6)).toFixed(2))
      : null;

  const startedOver = getStartedOver(active);
  const nextOpenOver =
    state.phase === 'completed' || active.completed
      ? null
      : startedOver < state.match.oversLimit
        ? startedOver + 1
        : null;

  // Show current over ribbon (if an over just completed and next hasn't started, show the completed over)
  const displayOverNum = Math.max(1, startedOver);
  const currentOverRec = active.overTotals[displayOverNum];

  const currentBatters = Object.values(active.batters).filter((b) => !b.isOut);
  currentBatters.sort((a, b) => Number(b.onStrike) - Number(a.onStrike));

  const currentBowlerName = active.bowlingTeam.bowlers[active.currentBowlerIdx % active.bowlingTeam.bowlers.length];
  const currentBowler = active.bowlers[currentBowlerName] ?? null;

  const inningsSummaryCards: PublicScoreboard['inningsSummaryCards'] = [
    {
      innings: 1,
      teamCode: state.innings1.battingTeam.code,
      teamName: state.innings1.battingTeam.name,
      runs: state.innings1.runs,
      wickets: state.innings1.wickets,
      overs: state.innings1.overs,
      runRate: state.innings1.runRate,
    },
  ];
  if (state.innings2) {
    inningsSummaryCards.push({
      innings: 2,
      teamCode: state.innings2.battingTeam.code,
      teamName: state.innings2.battingTeam.name,
      runs: state.innings2.runs,
      wickets: state.innings2.wickets,
      overs: state.innings2.overs,
      runRate: state.innings2.runRate,
    });
  }

  const overSummaries = [
    ...Object.values(state.innings1.overTotals),
    ...(state.innings2 ? Object.values(state.innings2.overTotals) : []),
  ].sort((a, b) => a.innings - b.innings || a.overNumber - b.overNumber);

  return {
    matchId: state.match.id,
    title: state.match.title,
    shortTitle: state.match.shortTitle,
    series: state.match.series,
    venue: state.match.venue,
    format: state.match.format,
    oversLimit: state.match.oversLimit,
    cycle: state.cycle,
    lastSeq: state.lastSeq,
    phase: state.phase,
    currentInnings: state.currentInnings,
    activeOver: startedOver,
    nextOpenOver,
    battingTeam: {
      code: active.battingTeam.code,
      name: active.battingTeam.name,
      color: active.battingTeam.color,
      accent: active.battingTeam.accent,
    },
    bowlingTeam: {
      code: active.bowlingTeam.code,
      name: active.bowlingTeam.name,
      color: active.bowlingTeam.color,
      accent: active.bowlingTeam.accent,
    },
    runs: active.runs,
    wickets: active.wickets,
    legalBalls: active.legalBalls,
    overs: active.overs,
    runRate: active.runRate,
    target: state.currentInnings === 2 ? state.target : null,
    requiredRuns,
    requiredBalls,
    requiredRunRate,
    resultText: state.resultText,
    winnerCode: state.winnerCode,
    currentOverBalls: currentOverRec ? [...currentOverRec.balls] : [],
    currentOverRuns: currentOverRec ? currentOverRec.runs : 0,
    currentBatters: currentBatters.slice(0, 2),
    currentBowler,
    inningsSummaryCards,
    battingCard: Object.values(active.batters),
    bowlingCard: Object.values(active.bowlers),
    fallOfWickets: [...active.fallOfWickets],
    overSummaries,
    extras: { ...active.extras },
    updatedAt: state.updatedAt,
  };
}

export function buildFactSheet(state: MatchRuntimeState): MatchFactSheet {
  const active = getActiveInnings(state);
  const maxLegalBalls = state.match.oversLimit * 6;
  const requiredRuns =
    state.currentInnings === 2 && state.target !== null
      ? Math.max(0, state.target - active.runs)
      : null;
  const requiredBalls =
    state.currentInnings === 2 ? Math.max(0, maxLegalBalls - active.legalBalls) : null;
  const requiredRunRate =
    requiredRuns !== null && requiredBalls !== null && requiredBalls > 0
      ? Number((requiredRuns / (requiredBalls / 6)).toFixed(2))
      : null;

  const allInnings: InningsState[] = [state.innings1];
  if (state.innings2) allInnings.push(state.innings2);

  const allBatters: MatchFactSheet['allBatters'] = [];
  const allBowlers: MatchFactSheet['allBowlers'] = [];
  const fallOfWickets: MatchFactSheet['fallOfWickets'] = [];
  const overByOver: MatchFactSheet['overByOver'] = [];

  let totalFours = 0;
  let totalSixes = 0;
  let totalExtras = 0;
  let totalWides = 0;
  let totalNoBalls = 0;

  for (const inn of allInnings) {
    totalFours += inn.fours;
    totalSixes += inn.sixes;
    totalExtras += inn.extras.total;
    totalWides += inn.extras.wides;
    totalNoBalls += inn.extras.noBalls;

    for (const b of Object.values(inn.batters)) {
      allBatters.push({
        name: b.name,
        team: inn.battingTeam.code,
        innings: inn.inningsNumber,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        isOut: b.isOut,
        dismissal: b.dismissal,
      });
    }
    for (const bw of Object.values(inn.bowlers)) {
      allBowlers.push({
        name: bw.name,
        team: inn.bowlingTeam.code,
        innings: inn.inningsNumber,
        overs: bw.overs,
        legalBalls: bw.legalBalls,
        runs: bw.runs,
        wickets: bw.wickets,
        economy: bw.economy,
        dots: bw.dots,
        extras: bw.extras,
      });
    }
    for (const f of inn.fallOfWickets) {
      fallOfWickets.push({
        innings: inn.inningsNumber,
        wicketNumber: f.wicketNumber,
        batter: f.batter,
        bowler: f.bowler,
        kind: f.kind,
        runs: f.runs,
        overs: f.overs,
      });
    }
    for (const o of Object.values(inn.overTotals).sort((a, b) => a.overNumber - b.overNumber)) {
      overByOver.push({
        innings: o.innings,
        over: o.overNumber,
        runs: o.runs,
        wickets: o.wickets,
        bucket: o.bucket,
        complete: o.complete,
      });
    }
  }

  const sortedBatters = [...allBatters].sort(
    (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate || a.balls - b.balls
  );
  const topB = sortedBatters[0] && sortedBatters[0].runs > 0 ? sortedBatters[0] : null;

  const sortedBowlers = [...allBowlers].sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy || a.runs - b.runs
  );
  const topW = sortedBowlers[0] && sortedBowlers[0].wickets > 0 ? sortedBowlers[0] : null;

  const currentBatters = Object.values(active.batters)
    .filter((b) => !b.isOut)
    .sort((a, b) => Number(b.onStrike) - Number(a.onStrike))
    .slice(0, 2)
    .map((b) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      strikeRate: b.strikeRate,
      onStrike: b.onStrike,
    }));

  const currentBowlerName = active.bowlingTeam.bowlers[active.currentBowlerIdx % active.bowlingTeam.bowlers.length];
  const cb = active.bowlers[currentBowlerName];

  const lastW = fallOfWickets.length > 0 ? fallOfWickets[fallOfWickets.length - 1] : null;

  return {
    matchId: state.match.id,
    title: state.match.title,
    venue: state.match.venue,
    format: state.match.format,
    oversLimit: state.match.oversLimit,
    cycle: state.cycle,
    phase: state.phase,
    ballsBowledTotal: state.innings1.legalBalls + (state.innings2?.legalBalls ?? 0),
    currentInnings: state.currentInnings,
    battingTeam: active.battingTeam.name,
    battingTeamCode: active.battingTeam.code,
    bowlingTeam: active.bowlingTeam.name,
    bowlingTeamCode: active.bowlingTeam.code,
    score: `${active.runs}/${active.wickets} (${active.overs})`,
    runs: active.runs,
    wickets: active.wickets,
    overs: active.overs,
    legalBalls: active.legalBalls,
    runRate: active.runRate,
    target: state.currentInnings === 2 ? state.target : null,
    requiredRuns,
    requiredBalls,
    requiredRunRate,
    resultText: state.resultText,
    innings1Summary: `${state.innings1.battingTeam.code} ${state.innings1.runs}/${state.innings1.wickets} (${state.innings1.overs} ov, RR ${state.innings1.runRate})`,
    innings2Summary: state.innings2
      ? `${state.innings2.battingTeam.code} ${state.innings2.runs}/${state.innings2.wickets} (${state.innings2.overs} ov, RR ${state.innings2.runRate})`
      : null,
    currentBatters,
    currentBowler: cb
      ? { name: cb.name, overs: cb.overs, runs: cb.runs, wickets: cb.wickets, economy: cb.economy }
      : null,
    topScorer: topB
      ? {
          name: topB.name,
          team: topB.team,
          runs: topB.runs,
          balls: topB.balls,
          fours: topB.fours,
          sixes: topB.sixes,
          strikeRate: topB.strikeRate,
        }
      : null,
    topWicketTaker: topW
      ? {
          name: topW.name,
          team: topW.team,
          wickets: topW.wickets,
          runs: topW.runs,
          overs: topW.overs,
          economy: topW.economy,
        }
      : null,
    allBatters,
    allBowlers,
    totalFours,
    totalSixes,
    totalExtras,
    totalWides,
    totalNoBalls,
    lastWicket: lastW,
    recentBalls: state.recentBalls.slice(0, 12).map((b) => ({
      seq: b.seq,
      displayOver: b.displayOver,
      innings: b.innings,
      label: b.label,
      batter: b.batter,
      bowler: b.bowler,
      runsTotal: b.runsTotal,
    })),
    overByOver,
    fallOfWickets,
  };
}
