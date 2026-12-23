import assert from "node:assert/strict";
import test from "node:test";
import { defaultGoals, effectiveGoal, emptyPlanner, goalProgress, macroShares, plannerSchema, plannerUpdateSchema, setGoalMode, updateDayGoal } from "../src/lib/planner.ts";

test("macro shares reflect calories from each macro and handle days without macros", () => {
  assert.deepEqual(macroShares({ protein: 25, carbs: 25, fat: 200 / 9 }), [25, 25, 50]);
  assert.deepEqual(macroShares({ protein: 0, carbs: 0, fat: 0 }), [0, 0, 0]);
  assert.deepEqual(macroShares({ protein: 0, carbs: 0, fat: 10 }), [0, 0, 100]);
});

test("default macro targets add up to the default calorie target", () => {
  assert.equal(4 * defaultGoals.protein + 4 * defaultGoals.carbs + 9 * defaultGoals.fat, defaultGoals.calories);
});

test("legacy goals become independent goals for all seven days", () => {
  const legacy = { ...emptyPlanner(), dailyGoals: undefined };
  legacy.goals = { calories: 2400, protein: 160, carbs: 300, fat: 70 };
  const parsed = plannerSchema.parse(legacy);
  assert.equal(parsed.dailyGoals.length, 7);
  assert.deepEqual(parsed.dailyGoals, Array.from({ length: 7 }, () => legacy.goals));
  parsed.dailyGoals[0].calories = 1800;
  assert.equal(parsed.dailyGoals[1].calories, 2400);
  assert.equal(parsed.goals.calories, 2400);
});

test("daily goals survive serialization and do not alter the remaining planner", () => {
  const planner = emptyPlanner();
  planner.days[0].type = "training";
  planner.weightHistory = [{ date: "2026-03-17", weight: 76.4 }];
  planner.dailyGoals[1] = { calories: 2100, protein: 150, carbs: 250, fat: 65 };
  const parsed = plannerSchema.parse(JSON.parse(JSON.stringify(planner)));
  assert.deepEqual(parsed, planner);
  assert.notDeepEqual(parsed.dailyGoals[0], parsed.dailyGoals[1]);
});

test("malformed daily goals are rejected rather than silently replaced", () => {
  const planner = emptyPlanner();
  assert.equal(plannerSchema.safeParse({ ...planner, dailyGoals: [] }).success, false);
  const invalid = structuredClone(planner.dailyGoals);
  invalid[2].fat = -1;
  assert.equal(plannerSchema.safeParse({ ...planner, dailyGoals: invalid }).success, false);
});

test("outdated clients cannot overwrite day-specific goals", () => {
  const { dailyGoals, ...legacy } = emptyPlanner();
  assert.equal(plannerUpdateSchema.safeParse(legacy).success, false);
  assert.equal(plannerUpdateSchema.safeParse({ ...legacy, dailyGoals }).success, true);
});

test("legacy planners gain independent templates without changing daily goals", () => {
  const { goalTemplates, goalModes, ...legacy } = emptyPlanner();
  legacy.goals = { calories: 2400, protein: 160, carbs: 300, fat: 70 };
  legacy.dailyGoals[0].calories = 1900;
  const parsed = plannerSchema.parse(legacy);
  assert.deepEqual(parsed.dailyGoals, legacy.dailyGoals);
  assert.deepEqual(parsed.goalTemplates, { training: legacy.goals, rest: legacy.goals });
  parsed.goalTemplates.training.calories = 2500;
  assert.equal(parsed.goalTemplates.rest.calories, 2400);
  assert.equal(parsed.dailyGoals[0].calories, 1900);
  assert.deepEqual(parsed.goalModes, Array(7).fill("custom"));
  assert.equal(plannerUpdateSchema.safeParse(legacy).success, false);
  assert.equal(plannerUpdateSchema.safeParse({ ...legacy, goalTemplates }).success, false);
  assert.equal(plannerUpdateSchema.safeParse({ ...legacy, goalTemplates, goalModes }).success, true);
});

test("switching goal modes links templates while preserving custom goals", () => {
  const planner = emptyPlanner();
  planner.dailyGoals[1].calories = 2300;
  planner.goalTemplates.training = { calories: 2600, protein: 170, carbs: 300, fat: 75 };
  let updated = setGoalMode(planner, 1, "training");
  updated = setGoalMode(updated, 3, "training");
  assert.equal(updated.days[1].type, "training");
  assert.equal(effectiveGoal(updated, 1).calories, 2600);
  updated = { ...updated, goalTemplates: { ...updated.goalTemplates, training: { ...updated.goalTemplates.training, calories: 2700 } } };
  assert.equal(effectiveGoal(updated, 1).calories, 2700);
  assert.equal(effectiveGoal(updated, 3).calories, 2700);
  assert.equal(effectiveGoal(updated, 0).calories, planner.dailyGoals[0].calories);
  updated = setGoalMode(updated, 1, "rest");
  assert.equal(updated.days[1].type, "rest");
  assert.equal(effectiveGoal(updated, 1).calories, updated.goalTemplates.rest.calories);
  updated = setGoalMode(updated, 1, "custom");
  assert.equal(effectiveGoal(updated, 1).calories, 2300);
  assert.deepEqual(plannerSchema.parse(JSON.parse(JSON.stringify(updated))), updated);
});

test("editing a day's goal updates its shared template or its custom goal only", () => {
  let planner = emptyPlanner();
  planner = setGoalMode(planner, 0, "training");
  planner = setGoalMode(planner, 1, "training");
  planner = setGoalMode(planner, 2, "rest");
  const updated = updateDayGoal(planner, 0, "calories", 2450);
  assert.equal(effectiveGoal(updated, 0).calories, 2450);
  assert.equal(effectiveGoal(updated, 1).calories, 2450);
  assert.equal(effectiveGoal(updated, 2).calories, planner.goalTemplates.rest.calories);
  assert.equal(updated.dailyGoals[0].calories, planner.dailyGoals[0].calories);
  const custom = updateDayGoal(updated, 3, "protein", 175);
  assert.equal(effectiveGoal(custom, 3).protein, 175);
  assert.equal(effectiveGoal(custom, 4).protein, planner.dailyGoals[4].protein);
  assert.deepEqual(plannerSchema.parse(JSON.parse(JSON.stringify(custom))), custom);
});

test("goal progress distinguishes remaining, excess, and unset goals", () => {
  assert.deepEqual(goalProgress(2100, 2400), { percent: 87.5, difference: 300 });
  assert.deepEqual(goalProgress(2500, 2400), { percent: 104.2, difference: -100 });
  assert.deepEqual(goalProgress(2400, 2400), { percent: 100, difference: 0 });
  assert.equal(goalProgress(0.1 + 0.2, 0.3).difference, 0);
  assert.deepEqual(goalProgress(50, 0), { percent: null, difference: -50 });
});

test("invalid templates are rejected", () => {
  const planner = emptyPlanner();
  planner.goalTemplates.rest.fat = -1;
  assert.equal(plannerSchema.safeParse(planner).success, false);
});

test("malformed modes and outdated client updates are rejected", () => {
  const planner = emptyPlanner();
  assert.equal(plannerSchema.safeParse({ ...planner, goalModes: ["training"] }).success, false);
  assert.equal(plannerSchema.safeParse({ ...planner, goalModes: Array(7).fill("other") }).success, false);
  const { goalModes, ...outdated } = planner;
  assert.equal(plannerUpdateSchema.safeParse(outdated).success, false);
  assert.equal(plannerUpdateSchema.safeParse({ ...outdated, goalModes }).success, true);
});
