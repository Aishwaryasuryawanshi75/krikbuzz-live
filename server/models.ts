import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const userSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan', required: true },
    createdAt: { type: Date, default: () => new Date(), required: true },
  },
  { versionKey: false, collection: 'users' }
);

const matchSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    shortTitle: { type: String, required: true },
    series: { type: String, required: true },
    venue: { type: String, required: true },
    format: { type: String, required: true },
    oversLimit: { type: Number, required: true },
    status: { type: String, enum: ['live', 'upcoming', 'completed'], default: 'live', required: true },
    teamA: { type: Schema.Types.Mixed, required: true },
    teamB: { type: Schema.Types.Mixed, required: true },
    currentCycle: { type: Number, default: 1, required: true },
    lastSeq: { type: Number, default: 0, required: true },
    updatedAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'matches' }
);

const ballSchema = new Schema(
  {
    matchId: { type: String, required: true },
    seq: { type: Number, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    overNumber: { type: Number, required: true },
    ballInOver: { type: Number, required: true },
    displayOver: { type: String, required: true },
    isLegal: { type: Boolean, required: true },
    outcome: { type: String, required: true },
    label: { type: String, required: true },
    runsTotal: { type: Number, required: true },
    runsBat: { type: Number, required: true },
    runsExtra: { type: Number, required: true },
    extraType: { type: String, default: null },
    isWicket: { type: Boolean, required: true },
    wicketKind: { type: String, default: null },
    dismissedBatter: { type: String, default: null },
    batter: { type: String, required: true },
    nonStriker: { type: String, required: true },
    bowler: { type: String, required: true },
    scoreRuns: { type: Number, required: true },
    scoreWickets: { type: Number, required: true },
    scoreLegalBalls: { type: Number, required: true },
    scoreOvers: { type: String, required: true },
    scoreRunRate: { type: Number, required: true },
    target: { type: Number, default: null },
    commentary: { type: String, default: null },
    commentarySource: { type: String, default: null },
    event: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'balls' }
);
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, seq: 1 });

const predictionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    innings: { type: Number, required: true },
    overNumber: { type: Number, required: true },
    bucket: { type: String, enum: ['0-5', '6-10', '11+'], required: true },
    status: { type: String, enum: ['pending', 'exact', 'adjacent', 'missed'], default: 'pending', required: true },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
    pointsAwarded: { type: Number, default: 0, required: true },
    createdAt: { type: String, required: true },
    scoredAt: { type: String, default: null },
  },
  { versionKey: false, collection: 'predictions' }
);
// Enforce one prediction per fan per over per match cycle directly in MongoDB
predictionSchema.index(
  { matchId: 1, cycle: 1, userId: 1, innings: 1, overNumber: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, overNumber: 1, status: 1 });
predictionSchema.index({ matchId: 1, userId: 1 });

const chatMessageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    matchId: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    userRole: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'chat_messages' }
);
chatMessageSchema.index({ matchId: 1, createdAt: -1 });

const inningsSummarySchema = new Schema(
  {
    id: { type: String, required: true, unique: true },
    matchId: { type: String, required: true },
    cycle: { type: Number, required: true },
    innings: { type: Number, required: true },
    battingTeam: { type: String, required: true },
    runs: { type: Number, required: true },
    wickets: { type: Number, required: true },
    overs: { type: String, required: true },
    headline: { type: String, required: true },
    highlights: { type: [String], required: true },
    provider: { type: String, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'innings_summaries' }
);
inningsSummarySchema.index({ matchId: 1, cycle: 1, innings: 1 }, { unique: true });

const pushSubscriptionSchema = new Schema(
  {
    endpoint: { type: String, required: true, unique: true },
    p256dh: { type: String, required: true },
    auth: { type: String, required: true },
    userId: { type: String, default: null },
    matchId: { type: String, default: 'demo' },
    createdAt: { type: String, required: true },
  },
  { versionKey: false, collection: 'push_subscriptions' }
);

export type UserDoc = InferSchemaType<typeof userSchema>;
export type MatchDoc = InferSchemaType<typeof matchSchema>;
export type BallDoc = InferSchemaType<typeof ballSchema>;
export type PredictionDoc = InferSchemaType<typeof predictionSchema>;
export type ChatMessageDoc = InferSchemaType<typeof chatMessageSchema>;
export type InningsSummaryDoc = InferSchemaType<typeof inningsSummarySchema>;
export type PushSubscriptionDoc = InferSchemaType<typeof pushSubscriptionSchema>;

export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);
export const MatchModel = mongoose.models.Match || mongoose.model('Match', matchSchema);
export const BallModel = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
export const PredictionModel = mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
export const ChatMessageModel = mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
export const InningsSummaryModel = mongoose.models.InningsSummary || mongoose.model('InningsSummary', inningsSummarySchema);
export const PushSubscriptionModel = mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema);
