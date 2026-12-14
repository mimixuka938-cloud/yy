import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makePlayers,
  eligiblePlayers,
  normalizeWeightsForPool,
  advanceDraw,
  applyMultiplier,
  settleTurn,
  resetPlayers,
} from '../core.mjs';

function one() {
  return makePlayers(['Nguyễn Minh An']);
}

function turn(players, correctIds, questionIds, extra = {}) {
  return settleTurn(players, players[0].id, {
    correct: correctIds.length,
    total: questionIds.length,
    correctQuestionIds: correctIds,
    questionIds,
    ...extra,
  });
}

function pool(count) {
  return makePlayers(Array.from({ length: count }, (_, i) => 'Bạn ' + (i + 1)));
}

test('exactly half is unsafe, earns no bonus and does not consume future credit', () => {
  const failed = turn(one(), ['q1'], ['q1', 'q2']);
  assert.equal(failed.safe, false);
  assert.equal(failed.reward, 0);
  assert.equal(failed.delta, -1);
  assert.equal(failed.players[0].score, 9);
  assert.equal(failed.players[0].cooldown, 1);
  assert.deepEqual(failed.players[0].creditedQuestionIds, []);
  const passed = turn(failed.players, ['q1', 'q2'], ['q1', 'q2']);
  assert.equal(passed.safe, true);
  assert.equal(passed.reward, 4);
  assert.equal(passed.players[0].score, 13);
  assert.deepEqual(passed.players[0].creditedQuestionIds, ['q1', 'q2']);
});

test('repeated 1/2 failures cannot farm points, including waived-risk turns', () => {
  let players = one();
  for (let i = 0; i < 5; i += 1) players = turn(players, ['q1'], ['q1', 'q2']).players;
  assert.equal(players[0].score, 5);
  assert.equal(players[0].safe, false);
  assert.deepEqual(players[0].creditedQuestionIds, []);
  const waived = turn(players, ['q1'], ['q1', 'q2'], { multiplier: 2, waiveWrongPenalty: true });
  assert.equal(waived.delta, 0);
  assert.equal(waived.reward, 0);
  assert.equal(waived.players[0].weight, 2);
  assert.deepEqual(waived.players[0].creditedQuestionIds, []);
});

test('a successful turn rewards each correct question once, including after revival', () => {
  const first = turn(one(), ['q1', 'q2'], ['q1', 'q2']);
  const revived = first.players.map(p => ({ ...p, safe: false, revived: p.revived + 1 }));
  const repeated = turn(revived, ['q1', 'q2'], ['q1', 'q2']);
  assert.equal(repeated.safe, true);
  assert.equal(repeated.reward, 0);
  assert.equal(repeated.delta, 0);
  assert.equal(repeated.players[0].score, 14);
  assert.deepEqual(repeated.newlyCreditedQuestionIds, []);
  assert.deepEqual(repeated.players[0].creditedQuestionIds, ['q1', 'q2']);
});

test('a later successful turn rewards only newly correct IDs in a mixed pack', () => {
  const first = turn(one(), ['q1', 'q3'], ['q1', 'q2', 'q3']);
  assert.equal(first.players[0].score, 13);
  const next = turn(first.players, ['q1', 'q2', 'q3'], ['q1', 'q2', 'q3']);
  assert.equal(next.reward, 2);
  assert.equal(next.delta, 2);
  assert.deepEqual(next.newlyCreditedQuestionIds, ['q2']);
  assert.deepEqual(next.players[0].creditedQuestionIds, ['q1', 'q3', 'q2']);
});

test('a supplied credit ledger supplements rather than overwrites saved credits', () => {
  const players = one();
  players[0].creditedQuestionIds = ['q1'];
  const result = turn(players, ['q1', 'q2', 'q3'], ['q1', 'q2', 'q3'], {
    creditedQuestionIds: ['q2', 'q2'],
  });
  assert.equal(result.reward, 2);
  assert.deepEqual(result.players[0].creditedQuestionIds, ['q1', 'q2', 'q3']);
  assert.deepEqual(players[0].creditedQuestionIds, ['q1']);
});

test('a shield can block a multiplier without restoring the wrong-answer penalty', () => {
  const baseline = one();
  const risk = turn(baseline, ['q1', 'q2'], ['q1', 'q2', 'q3'], {
    multiplier: 4, waiveWrongPenalty: true,
  });
  const shield = turn(baseline, ['q1', 'q2'], ['q1', 'q2', 'q3'], {
    multiplier: 1, waiveWrongPenalty: true,
  });
  assert.equal(risk.players[0].score, 14);
  assert.equal(shield.players[0].score, 14);
  assert.equal(shield.deduction, 0);
  const failedShield = turn(baseline, [], ['q1'], { multiplier: 1, waiveWrongPenalty: true });
  assert.equal(failedShield.delta, 0);
  assert.equal(failedShield.players[0].weight, 1);
});

test('an explicit waiver setting overrides legacy multiplier inference; hints stay payable', () => {
  const result = turn(one(), [], ['q1', 'q2'], {
    multiplier: 4, waiveWrongPenalty: false, hintCost: 2,
  });
  assert.equal(result.deduction, 3);
  assert.equal(result.delta, -3);
  assert.equal(result.players[0].weight, 4);
  const waived = turn(one(), [], ['q1', 'q2'], {
    multiplier: 1, waiveWrongPenalty: true, hintCost: 2,
  });
  assert.equal(waived.deduction, 2);
  assert.equal(waived.delta, -2);
});

test('deductions cap at three and actual score changes respect the zero floor', () => {
  const players = one();
  players[0].score = 1;
  const result = turn(players, [], ['q1', 'q2', 'q3', 'q4'], { hintCost: 10 });
  assert.equal(result.deduction, 3);
  assert.equal(result.players[0].score, 0);
  assert.equal(result.delta, -1);
  assert.equal(turn(result.players, [], ['q1']).delta, 0);
});

test('legacy numeric callers remain supported but failed turns no longer get bonuses', () => {
  const players = one();
  delete players[0].creditedQuestionIds;
  const passed = settleTurn(players, players[0].id, { correct: 2, total: 3, multiplier: 4 });
  assert.equal(passed.delta, 4);
  const failed = settleTurn(players, players[0].id, { correct: 1, total: 2 });
  assert.equal(failed.delta, -1);
  assert.deepEqual(failed.players[0].creditedQuestionIds, []);
});

test('ID grading rejects inconsistent, duplicated or unassigned question IDs', () => {
  const players = one(), id = players[0].id;
  assert.throws(() => settleTurn(players, id, { correct: 1, total: 2, questionIds: ['q1', 'q2'] }), /correctQuestionIds/);
  assert.throws(() => turn(players, ['outside'], ['q1']), /phải thuộc/);
  assert.throws(() => turn(players, ['q1'], ['q1', 'q1']), /ID trùng/);
  assert.throws(() => turn(players, ['q1', 'q1'], ['q1', 'q2']), /ID trùng/);
  assert.throws(() => settleTurn(players, id, { correct: 1, total: 2, questionIds: ['q1'], correctQuestionIds: ['q1'] }), /khớp tổng/);
  assert.throws(() => turn(players, [], ['q1'], { waiveWrongPenalty: 'yes' }), /boolean/);
  assert.deepEqual(settleTurn(players, id, { correct: 1, total: 1, questionIds: ['q1'] }).newlyCreditedQuestionIds, ['q1']);
});

test('safe results clear multipliers and preserve the existing credit ledger', () => {
  const players = one();
  players[0] = { ...players[0], weight: 8, remaining: 1, creditedQuestionIds: ['old'] };
  const result = turn(players, ['new'], ['new'], { multiplier: 8 });
  assert.equal(result.players[0].weight, 1);
  assert.equal(result.players[0].remaining, 0);
  assert.equal(result.players[0].cooldown, 0);
  assert.deepEqual(result.players[0].creditedQuestionIds, ['old', 'new']);
});

test('pool threshold uses eligible people: nine downgrades eight; ten retains it', () => {
  const nine = pool(9), ten = pool(10);
  nine[0] = { ...nine[0], weight: 8, remaining: 1 };
  ten[0] = { ...ten[0], weight: 8, remaining: 1 };
  assert.equal(normalizeWeightsForPool(nine)[0].weight, 2);
  assert.equal(normalizeWeightsForPool(ten)[0].weight, 8);
  ten[9].cooldown = 1;
  assert.equal(eligiblePlayers(ten).length, 9);
  assert.equal(normalizeWeightsForPool(ten)[0].weight, 2);
  assert.equal(nine[0].weight, 8);
});

test('stacking into eight is capped at the name-draw snapshot without extending duration', () => {
  let players = pool(5);
  players[0] = applyMultiplier(applyMultiplier(players[0], 4), 2);
  assert.equal(players[0].weight, 8);
  assert.equal(players[0].remaining, 1);
  players = normalizeWeightsForPool(players);
  assert.equal(players[0].weight, 2);
  assert.equal(players[0].remaining, 1);
  players = advanceDraw(players, eligiblePlayers(players).map(p => p.id));
  assert.equal(players[0].weight, 1);
  assert.equal(players[0].remaining, 0);
});

test('an excluded cooldown does not consume or prematurely downgrade its pending effect', () => {
  let players = pool(3);
  players[0] = { ...players[0], weight: 8, remaining: 1, cooldown: 1 };
  players = normalizeWeightsForPool(players);
  assert.equal(players[0].weight, 8);
  players = advanceDraw(players, eligiblePlayers(players).map(p => p.id));
  assert.equal(players[0].remaining, 1);
  assert.equal(players[0].cooldown, 0);
  players = normalizeWeightsForPool(players);
  assert.equal(players[0].weight, 2);
  assert.equal(players[0].remaining, 1);
});

test('all-cooldown fallback still gives a valid capped pool; all-safe pool stays empty', () => {
  const players = pool(2).map(p => ({ ...p, cooldown: 1, weight: 8, remaining: 1 }));
  assert.equal(eligiblePlayers(players).length, 2);
  assert.deepEqual(normalizeWeightsForPool(players).map(p => p.weight), [2, 2]);
  assert.equal(eligiblePlayers(players.map(p => ({ ...p, safe: true }))).length, 0);
});

test('new and reset sessions get independent empty ledgers; settlement is immutable', () => {
  const players = pool(2);
  assert.notEqual(players[0].creditedQuestionIds, players[1].creditedQuestionIds);
  Object.freeze(players[0].creditedQuestionIds);
  Object.freeze(players[0]);
  Object.freeze(players[1].creditedQuestionIds);
  Object.freeze(players[1]);
  Object.freeze(players);
  const result = turn(players, ['q1'], ['q1']);
  assert.equal(players[0].score, 10);
  assert.deepEqual(players[0].creditedQuestionIds, []);
  assert.equal(result.players[0].score, 12);
  const reset = resetPlayers(result.players);
  assert.equal(reset[0].id, players[0].id);
  assert.equal(reset[0].score, 10);
  assert.deepEqual(reset[0].creditedQuestionIds, []);
});
