import test from "node:test";
import assert from "node:assert/strict";
import { calculateDScore, interpretDScore } from "./dscore";

function makeBlockTrials(block: number, rts: number[], error = false) {
  return rts.map((rt_ms) => ({ block, rt_ms, error }));
}

test("congruent_first produces positive D when B6/B7 are slower than B3/B4", () => {
  const trials = [
    ...makeBlockTrials(1, [500, 520]), // ignored
    ...makeBlockTrials(2, [480, 490]), // ignored
    ...makeBlockTrials(3, [500, 550, 600, 650]),
    ...makeBlockTrials(4, [510, 560, 610, 660]),
    ...makeBlockTrials(5, [500, 520]), // ignored
    ...makeBlockTrials(6, [800, 850, 900, 950]),
    ...makeBlockTrials(7, [820, 870, 920, 970]),
  ];

  const result = calculateDScore(trials, "congruent_first", {
    targetA: "Jokowi",
    targetB: "Prabowo",
    attrA: "Positif",
  });

  assert.equal(result.isValid, true);
  assert.ok(result.dScore !== null && result.dScore > 0.65);
  assert.equal(result.preferredSide, "target_a");
  assert.equal(result.strength, "strong");
  assert.equal(result.rawDScore, result.dScore);
  assert.equal(result.criticalTrialCount, 16);
});

test("incongruent_first flips sign so identical preference yields positive D", () => {
  // In incongruent_first, Target A + Attr A is in B6/B7 (faster),
  // while Target B + Attr A is in B3/B4 (slower).
  const trials = [
    ...makeBlockTrials(3, [800, 850, 900, 950]),
    ...makeBlockTrials(4, [820, 870, 920, 970]),
    ...makeBlockTrials(6, [500, 550, 600, 650]),
    ...makeBlockTrials(7, [510, 560, 610, 660]),
  ];

  const result = calculateDScore(trials, "incongruent_first", {
    targetA: "Jokowi",
    targetB: "Prabowo",
    attrA: "Positif",
  });

  assert.equal(result.isValid, true);
  assert.ok(result.rawDScore !== null && result.rawDScore < -0.65);
  assert.ok(result.dScore !== null && result.dScore > 0.65);
  assert.equal(result.dScore, -result.rawDScore);
  assert.equal(result.preferredSide, "target_a");
});

test("excludes trials with rt_ms > 10000 from computation", () => {
  const trials = [
    ...makeBlockTrials(3, [500, 600, 550, 12000]),
    ...makeBlockTrials(4, [500, 600, 550, 15000]),
    ...makeBlockTrials(6, [700, 800, 750]),
    ...makeBlockTrials(7, [700, 800, 750]),
  ];

  const result = calculateDScore(trials, "congruent_first");
  assert.equal(result.excludedSlowCount, 2);
  assert.equal(result.meanLatencyByBlock[3], 550);
  assert.equal(result.meanLatencyByBlock[4], 550);
});

test("marks participant invalid when >10% of critical trials are under 300ms", () => {
  // 2 out of 10 = 20% < 300ms -> invalid
  const invalidTrials = [
    ...makeBlockTrials(3, [200, 250, 600]),
    ...makeBlockTrials(4, [600, 650]),
    ...makeBlockTrials(6, [700, 750, 800]),
    ...makeBlockTrials(7, [700, 750]),
  ];
  const invalidRes = calculateDScore(invalidTrials, "congruent_first");
  assert.equal(invalidRes.isValid, false);
  assert.equal(invalidRes.fastTrialCount, 2);
  assert.equal(invalidRes.fastTrialPct, 20);

  // Exactly 1 out of 10 = 10% < 300ms -> still valid (>10% is excluded)
  const boundaryTrials = [
    ...makeBlockTrials(3, [200, 550, 600]),
    ...makeBlockTrials(4, [600, 650]),
    ...makeBlockTrials(6, [700, 750, 800]),
    ...makeBlockTrials(7, [700, 750]),
  ];
  const boundaryRes = calculateDScore(boundaryTrials, "congruent_first");
  assert.equal(boundaryRes.isValid, true);
  assert.equal(boundaryRes.fastTrialPct, 10);
});

test("computes exact D1, D2, and D values matching manual Greenwald formula", () => {
  const b3 = [500, 700]; // mean 600
  const b6 = [700, 900]; // mean 800
  // pooled [500, 700, 700, 900], mean = 700, var = (40000+0+0+40000)/3 = 26666.6667, sd = 163.299316
  // D1 = 200 / 163.299316 = 1.224745
  const trials = [
    ...makeBlockTrials(3, b3),
    ...makeBlockTrials(4, b3),
    ...makeBlockTrials(6, b6),
    ...makeBlockTrials(7, b6),
  ];

  const expectedSd = Math.sqrt(80000 / 3);
  const expectedD = Math.round((200 / expectedSd) * 10000) / 10000;

  const result = calculateDScore(trials, "congruent_first");
  assert.equal(result.d1, expectedD);
  assert.equal(result.d2, expectedD);
  assert.equal(result.dScore, expectedD);
});

test("handles Indonesian interpretation cutoffs accurately", () => {
  assert.equal(interpretDScore(0.05).strength, "none");
  assert.equal(interpretDScore(-0.14).strength, "none");
  assert.equal(interpretDScore(0.15).strength, "slight");
  assert.equal(interpretDScore(-0.34).strength, "slight");
  assert.equal(interpretDScore(0.35).strength, "moderate");
  assert.equal(interpretDScore(-0.64).strength, "moderate");
  assert.equal(interpretDScore(0.65).strength, "strong");
  assert.equal(interpretDScore(-1.2).strength, "strong");
  assert.equal(interpretDScore(-1.2).preferredSide, "target_b");
});

test("handles empty trials safely without NaN", () => {
  const result = calculateDScore([], "congruent_first");
  assert.equal(result.dScore, null);
  assert.equal(result.isValid, false);
  assert.equal(result.strength, "none");
});
