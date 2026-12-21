import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_MATCH } from '../server/cricket/data.js';
import { applyDelivery, buildFactSheet, createMatchState } from '../server/cricket/engine.js';
import { answerFromFacts, verifyAnswerNumbers } from '../server/ai/ask.js';
import { buildGroundedCommentary } from '../server/ai/commentary.js';
import { moderateChatMessage } from '../server/ai/moderation.js';

describe('AI Grounding, Guardrails & Moderation (M5 & M6)', () => {
  it('generates accurate one-line commentary strictly from ball data', () => {
    const state = createMatchState(DEMO_MATCH);
    const sixBall = applyDelivery(state, '6');
    const c6 = buildGroundedCommentary(sixBall);
    assert.match(c6, /6|six/i);
    assert.ok(c6.includes(sixBall.batter));
    assert.ok(c6.includes(sixBall.bowler));

    const wktBall = applyDelivery(state, 'W');
    const cw = buildGroundedCommentary(wktBall);
    assert.match(cw, /wicket|out|gone/i);
    assert.ok(cw.includes(wktBall.dismissedBatter!));
  });

  it('answers top scorer accurately from stored facts', () => {
    const state = createMatchState(DEMO_MATCH);
    applyDelivery(state, '6');
    applyDelivery(state, '4');
    applyDelivery(state, '1');
    const facts = buildFactSheet(state);
    const res = answerFromFacts('Who is the top scorer?', facts);
    assert.equal(res.refused, false);
    assert.equal(res.grounded, true);
    assert.ok(res.answer.includes(facts.topScorer!.name));
    assert.ok(res.answer.includes('11'));
  });

  it('refuses unanswerable questions outside match data', () => {
    const state = createMatchState(DEMO_MATCH);
    applyDelivery(state, '4');
    const facts = buildFactSheet(state);

    const weather = answerFromFacts('What is the weather at the stadium?', facts);
    assert.equal(weather.refused, true);
    assert.match(weather.answer, /can't answer|isn't available/i);

    const salary = answerFromFacts('What is Virat Nair salary?', facts);
    assert.equal(salary.refused, true);

    const speed = answerFromFacts('What was the ball speed in kmph?', facts);
    assert.equal(speed.refused, true);

    const prediction = answerFromFacts('Who will win this match?', facts);
    assert.equal(prediction.refused, true);
  });

  it('rejects hallucinated numbers via post-generation numeric verifier', () => {
    const state = createMatchState(DEMO_MATCH);
    applyDelivery(state, '4');
    applyDelivery(state, '2');
    const facts = buildFactSheet(state);

    const good = verifyAnswerNumbers('The team has scored 6 runs in 0.2 overs.', facts, 'score?');
    assert.equal(good.valid, true);

    const hallucinated = verifyAnswerNumbers('The batter scored 147 runs with a speed of 143 kmph.', facts, 'score?');
    assert.equal(hallucinated.valid, false);
    assert.ok(hallucinated.suspiciousNumbers.includes('147'));
    assert.ok(hallucinated.suspiciousNumbers.includes('143'));
  });

  it('moderates abusive chat messages and allows cricket banter', async () => {
    const abusive1 = await moderateChatMessage('You are an idiot bastard!');
    assert.equal(abusive1.allowed, false);

    const abusiveLeet = await moderateChatMessage('f*ck you moron');
    assert.equal(abusiveLeet.allowed, false);

    const banter = await moderateChatMessage('What a massive SIX! Over 3 is going 11+ for sure!');
    assert.equal(banter.allowed, true);
  });
});
