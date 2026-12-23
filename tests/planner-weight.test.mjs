import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlanner, plannerSchema, plannerUpdateSchema } from "../src/lib/planner.ts";
import { weightChartScale, weightGoalStatus } from "../src/lib/weight-chart.ts";

test("existing planner data gains an empty weight history", () => {
  const { weightHistory, weightGoal, ...oldData } = emptyPlanner();
  assert.deepEqual(plannerSchema.parse(oldData).weightHistory, []);
  assert.equal(plannerSchema.parse(oldData).weightGoal, null);
  assert.deepEqual(weightHistory, []);
  assert.equal(weightGoal, null);
});

test("weight goals support an optional date and survive serialization", () => {
  const planner = { ...emptyPlanner(), weightGoal: { weight: 72.5, targetDate: "2027-06-01" } };
  assert.deepEqual(plannerSchema.parse(JSON.parse(JSON.stringify(planner))).weightGoal, planner.weightGoal);
  assert.equal(plannerSchema.parse({ ...planner, weightGoal: { weight: 72.5, targetDate: null } }).weightGoal.targetDate, null);
  assert.equal(plannerUpdateSchema.safeParse(planner).success, true);
});

test("invalid weight goals are rejected", () => {
  for (const weightGoal of [
    { weight: 0, targetDate: null },
    { weight: 1001, targetDate: null },
    { weight: 72.5, targetDate: "2027-02-30" },
  ]) {
    assert.equal(plannerSchema.safeParse({ ...emptyPlanner(), weightGoal }).success, false);
  }
});

test("multiple measurements in one week retain their dates", () => {
  const history = [{ date: "2026-06-01", weight: 75.5 }, { date: "2026-06-07", weight: 75.1 }];
  assert.deepEqual(plannerSchema.parse({ ...emptyPlanner(), weightHistory: history }).weightHistory, history);
});

test("older weekly entries migrate to their recorded Monday", () => {
  assert.deepEqual(plannerSchema.parse({ ...emptyPlanner(), weightHistory: [{ week: "2026-12-28", weight: 75 }] }).weightHistory, [{ date: "2026-12-28", weight: 75 }]);
});

test("invalid dates, duplicate dates and invalid weights are rejected", () => {
  for (const weightHistory of [
    [{ week: "2026-12-29", weight: 75 }],
    [{ date: "2026-02-30", weight: 75 }],
    [{ date: "2026-12-28", weight: 75 }, { week: "2026-12-28", weight: 76 }],
    [{ date: "2026-12-28", weight: 0 }],
    [{ date: "2026-12-28", weight: 1001 }],
  ]) {
    assert.equal(plannerSchema.safeParse({ ...emptyPlanner(), weightHistory }).success, false);
  }
});

test("weight chart scale includes the goal and gives a single measurement useful context", () => {
  const scale = weightChartScale([74.75]);
  assert.ok(scale);
  assert.ok(scale.lower <= 74.75);
  assert.ok(scale.upper >= 74.75);
  assert.ok(scale.upper - scale.lower >= 6);

  const withGoal = weightChartScale([74.75, 62]);
  assert.ok(withGoal);
  assert.ok(withGoal.lower <= 62);
  assert.ok(withGoal.upper >= 74.75);
});

test("weight chart scale is absent when there are no measurements to plot", () => {
  assert.equal(weightChartScale([]), null);
});

test("weight goal status follows the direction from the latest measurement", () => {
  assert.equal(weightGoalStatus(80, 75), "Do zrzucenia 5 kg");
  assert.equal(weightGoalStatus(70, 75.5), "Do przybrania 5,5 kg");
  assert.equal(weightGoalStatus(75.001, 75), "Cel osiągnięty");
});
