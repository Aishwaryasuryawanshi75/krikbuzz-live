export type UserRole = 'fan' | 'admin';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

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

export interface Scoreboard {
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
  activeOver: number;
  nextOpenOver: number | null;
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

export interface MatchListItem {
  id: string;
  title: string;
  shortTitle: string;
  series: string;
  venue: string;
  format: string;
  oversLimit: number;
  status: 'live' | 'upcoming' | 'completed';
  paused: boolean;
  scoreboard: Scoreboard | null;
}

export interface BallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  displayOver: string;
  isLegal: boolean;
  outcome: string;
  label: string;
  runsTotal: number;
  runsBat: number;
  runsExtra: number;
  extraType: 'WD' | 'NB' | null;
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

export interface InningsSummary {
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
  provider: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: string;
  text: string;
  createdAt: string;
}

export interface PredictionRecord {
  id: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'exact' | 'adjacent' | 'missed';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number;
  createdAt: string;
  scoredAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  totalPredictions: number;
  accuracy: number;
}

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';
