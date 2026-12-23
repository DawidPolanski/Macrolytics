import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlanner, plannerSchema } from "../src/lib/planner.ts";

test("existing planner data gains an empty weight history", () => {
  const { weightHistory, ...oldData } = emptyPlanner();
  assert.deepEqual(plannerSchema.parse(oldData).weightHistory, []);
  assert.deepEqual(weightHistory, []);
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
