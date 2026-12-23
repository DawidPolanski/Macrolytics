import assert from "node:assert/strict";
import test from "node:test";
import { clearSavedMeals, markMealsPending } from "../src/lib/pending-meals.ts";

test("a completed save clears only meals included in its snapshot", () => {
  let pending = markMealsPending(new Map(), ["first"], 1);
  pending = markMealsPending(pending, ["second"], 2);
  assert.deepEqual([...clearSavedMeals(pending, 1)], [["second", 2]]);
  assert.equal(clearSavedMeals(pending, 2).size, 0);
});

test("a meal changed again while saving remains pending", () => {
  let pending = markMealsPending(new Map(), ["meal"], 1);
  pending = markMealsPending(pending, ["meal"], 3);
  assert.deepEqual([...clearSavedMeals(pending, 1)], [["meal", 3]]);
  assert.equal(clearSavedMeals(pending, 3).size, 0);
});

test("batch edits keep every copy pending until their shared version is saved", () => {
  let pending = markMealsPending(new Map(), ["first"], 1);
  pending = markMealsPending(pending, ["first", "second", "third"], 2);
  assert.deepEqual([...clearSavedMeals(pending, 1)], [["first", 2], ["second", 2], ["third", 2]]);
  pending = markMealsPending(pending, ["second"], 3);
  assert.deepEqual([...clearSavedMeals(pending, 2)], [["second", 3]]);
  assert.equal(clearSavedMeals(pending, 3).size, 0);
});
