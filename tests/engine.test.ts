import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_MATCH } from '../server/cricket/data.js';
import {
  applyDelivery,
  calcRunRate,
  createMatchState,
  formatOvers,
  getRunsBucket,
  isOverLockedForPrediction,
  scorePrediction,
} from '../server/cricket/engine.js';

describe('Cricket Engine (M2 & M4)', () => {
  it('formats overs using legal balls only', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(14), '2.2');
    assert.equal(formatOvers(30), '5.0');
  });

  it('does not count wides or no-balls as legal balls in overs or run rate', () => {
    const state = createMatchState(DEMO_MATCH);
    const b1 = applyDelivery(state, 'WD');
    assert.equal(b1.isLegal, false);
    assert.equal(b1.score.runs, 1);
    assert.equal(b1.score.legalBalls, 0);
    assert.equal(b1.score.overs, '0.0');

    const b2 = applyDelivery(state, 'NB');
    assert.equal(b2.isLegal, false);
    assert.equal(b2.score.runs, 2);
    assert.equal(b2.score.legalBalls, 0);
    assert.equal(b2.score.overs, '0.0');

    const b3 = applyDelivery(state, '4');
    assert.equal(b3.isLegal, true);
    assert.equal(b3.score.runs, 6);
    assert.equal(b3.score.legalBalls, 1);
    assert.equal(b3.score.overs, '0.1');
    assert.equal(b3.score.runRate, calcRunRate(6, 1));
    assert.equal(b3.seq, 3);
  });

  it('tracks wickets, over completion, and innings transition accurately', () => {
    const state = createMatchState(DEMO_MATCH);
    // Complete 1st over with 6 legal deliveries: 4, 0, W, 1, 2, 6 -> 13 runs, 1 wkt
    const outcomes = ['4', '0', 'W', '1', '2', '6'] as const;
    let last;
    for (const o of outcomes) {
      last = applyDelivery(state, o);
    }
    assert.ok(last);
    assert.equal(last.score.runs, 13);
    assert.equal(last.score.wickets, 1);
    assert.equal(last.score.overs, '1.0');
    assert.equal(last.overCompleted, true);
    assert.equal(last.overRuns, 13);
    assert.equal(state.innings1.extras.total, 0);

    // Finish remaining 4 overs (24 legal balls) to trigger innings break
    for (let i = 0; i < 24; i++) {
      last = applyDelivery(state, '1');
    }
    assert.equal(last.inningsCompleted, true);
    assert.equal(state.phase, 'innings_break');
    assert.equal(state.target, 13 + 24 + 1);
  });

  it('enforces prediction locking once an over starts', () => {
    const state = createMatchState(DEMO_MATCH);
    // Before ball 1, Over 1 is open
    assert.equal(isOverLockedForPrediction(state, 1, 1).locked, false);
    assert.equal(isOverLockedForPrediction(state, 1, 2).locked, false);

    // Bowl first ball (even a wide!) -> Over 1 is now locked, Over 2 stays open
    applyDelivery(state, 'WD');
    assert.equal(isOverLockedForPrediction(state, 1, 1).locked, true);
    assert.equal(isOverLockedForPrediction(state, 1, 2).locked, false);

    // Complete Over 1 (6 legal balls) -> Over 1 still locked, Over 2 still open
    for (let i = 0; i < 6; i++) applyDelivery(state, '1');
    assert.equal(isOverLockedForPrediction(state, 1, 1).locked, true);
    assert.equal(isOverLockedForPrediction(state, 1, 2).locked, false);

    // First legal ball of Over 2 locks Over 2
    applyDelivery(state, '0');
    assert.equal(isOverLockedForPrediction(state, 1, 2).locked, true);
    assert.equal(isOverLockedForPrediction(state, 1, 3).locked, false);
  });

  it('scores buckets exactly (10 exact, 3 adjacent, 0 opposite)', () => {
    assert.equal(getRunsBucket(0), '0-5');
    assert.equal(getRunsBucket(5), '0-5');
    assert.equal(getRunsBucket(6), '6-10');
    assert.equal(getRunsBucket(10), '6-10');
    assert.equal(getRunsBucket(11), '11+');

    assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10, status: 'exact' });
    assert.deepEqual(scorePrediction('0-5', 8), { actualBucket: '6-10', points: 3, status: 'adjacent' });
    assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0, status: 'missed' });
    assert.deepEqual(scorePrediction('6-10', 2), { actualBucket: '0-5', points: 3, status: 'adjacent' });
    assert.deepEqual(scorePrediction('6-10', 15), { actualBucket: '11+', points: 3, status: 'adjacent' });
    assert.deepEqual(scorePrediction('11+', 3), { actualBucket: '0-5', points: 0, status: 'missed' });
  });
});
