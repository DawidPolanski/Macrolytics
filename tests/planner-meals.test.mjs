import assert from "node:assert/strict";
import test from "node:test";
import { convertLegacyIngredient, emptyPlanner, formatIngredientValue, groupMeals, ingredientFromDraft, ingredientSchema, knownIngredients, mealSchema, placeMeal, plannerSchema, plannerUpdateSchema, plural, prepareIngredientDraft, totals, updateMealCopies } from "../src/lib/planner.ts";

const meal = (overrides = {}) => mealSchema.parse({
  id: "one", name: "Przykładowy posiłek", note: "", slot: "breakfast",
  calories: 300, protein: 20, carbs: 30, fat: 10, ...overrides,
});

test("placing a bench meal moves it, while a planned meal is copied", () => {
  const planner = emptyPlanner();
  planner.bench = [meal()];
  const moved = placeMeal(planner, { location: "bench", id: "one" }, 2, "dinner", "new");
  assert.deepEqual(moved.bench, []);
  assert.deepEqual(moved.days[2].meals.map(item => [item.id, item.slot]), [["one", "dinner"]]);
  const copied = placeMeal(moved, { location: 2, id: "one" }, 4, "lunch", "new");
  assert.equal(copied.days[2].meals.length, 1);
  assert.deepEqual(copied.days[4].meals.map(item => [item.id, item.slot]), [["new", "lunch"]]);
  assert.equal(placeMeal(planner, { location: "bench", id: "missing" }, 0, "lunch", "new"), null);
  planner.days[0].meals = Array.from({ length: 200 }, (_, i) => meal({ id: `full${i}` }));
  assert.equal(placeMeal(planner, { location: "bench", id: "one" }, 0, "lunch", "new"), null);
});

test("remembered ingredients are unique by name and need per-100 g values", () => {
  const rice = { name: "Ryż", grams: 100, per100: { protein: 7, carbs: 78, fat: 1, calories: 349 }, protein: 7, carbs: 78, fat: 1, calories: 349 };
  const planner = emptyPlanner();
  planner.bench = [meal({ ingredients: [rice, { name: "Stary", protein: 1, carbs: 1, fat: 1, calories: 17 }] })];
  planner.days[0].meals = [meal({ id: "two", ingredients: [{ ...rice, name: "ryż" }] })];
  assert.deepEqual(knownIngredients(planner).map(item => item.name), ["ryż"]);
});

test("Polish plural forms", () => {
  const forms = [1, 2, 5, 12, 22].map(count => plural(count, "pozycja", "pozycje", "pozycji"));
  assert.deepEqual(forms, ["pozycja", "pozycje", "pozycji", "pozycji", "pozycje"]);
});

test("legacy meals default to not favorite and favorite state persists", () => {
  const planner = emptyPlanner();
  planner.bench = [meal()];
  planner.days[0].meals = [meal({ id: "favorite", favorite: true })];
  const parsed = plannerSchema.parse(JSON.parse(JSON.stringify(planner)));
  assert.equal(parsed.bench[0].favorite, false);
  assert.equal(parsed.days[0].meals[0].favorite, true);
  assert.equal(plannerUpdateSchema.safeParse(parsed).success, true);
});

test("meal grouping combines identical values but keeps different types or values separate", () => {
  const entries = [
    { location: 0, meal: meal() },
    { location: 1, meal: meal({ id: "two", note: "inna porcja" }) },
    { location: 2, meal: meal({ id: "three", slot: "lunch" }) },
    { location: "bench", meal: meal({ id: "four", protein: 21 }) },
    { location: "bench", meal: meal({ id: "five", calories: 301 }) },
  ];
  assert.deepEqual(groupMeals(entries).map(group => group.map(entry => entry.meal.id)), [["one", "two"], ["three"], ["four"], ["five"]]);
});

test("editing a group overwrites every selected copy while preserving location, identity and order", () => {
  const planner = emptyPlanner();
  const bench = meal({ id: "bench", note: "bench note" });
  const first = meal({ id: "first", ingredients: [{ name: "Old", calories: 1, protein: 1, carbs: 1, fat: 1 }] });
  const second = meal({ id: "second" });
  const third = meal({ id: "third" });
  const other = meal({ id: "other", slot: "lunch" });
  const otherValue = meal({ id: "other-value", calories: 301 });
  planner.bench = [other, bench];
  planner.days[0].meals = [first, otherValue, second];
  planner.days[3].meals = [third];
  const entries = [
    ...planner.bench.map(item => ({ location: "bench", meal: item })),
    ...planner.days.flatMap((day, location) => day.meals.map(item => ({ location, meal: item }))),
  ];
  const targets = structuredClone(groupMeals(entries).find(group => group.some(item => item.meal.id === "bench")));
  const changed = meal({ id: "new-id", name: "Zmiana", slot: "dinner", note: "Nowa notatka", calories: 420, ingredients: [{ name: "New", calories: 420, protein: 20, carbs: 30, fat: 10 }] });
  const result = updateMealCopies(planner, targets, changed);
  assert.ok(result);
  for (const target of targets) {
    const list = target.location === "bench" ? result.bench : result.days[target.location].meals;
    assert.deepEqual(list.find(item => item.id === target.meal.id), { ...changed, id: target.meal.id });
  }
  assert.deepEqual(result.bench.map(item => item.id), ["other", "bench"]);
  assert.deepEqual(result.days[0].meals.map(item => item.id), ["first", "other-value", "second"]);
  assert.deepEqual(result.days[3].meals.map(item => item.id), ["third"]);
  assert.deepEqual(result.bench[0], other);
  assert.deepEqual(result.days[0].meals[1], otherValue);
  assert.equal(planner.days[0].meals[0].note, "");
  assert.equal(plannerUpdateSchema.safeParse(result).success, true);
});

test("group edit fails atomically when a selected copy changed, disappeared or is ambiguous", () => {
  const planner = emptyPlanner();
  const first = meal(), second = meal({ id: "two" });
  planner.bench = [first, second];
  const targets = structuredClone([{ location: "bench", meal: first }, { location: "bench", meal: second }]);
  const edited = meal({ name: "Nowa nazwa" });
  assert.equal(updateMealCopies({ ...planner, bench: [first, { ...second, note: "zmieniona" }] }, targets, edited), null);
  assert.equal(updateMealCopies({ ...planner, bench: [first] }, targets, edited), null);
  assert.equal(updateMealCopies({ ...planner, bench: [first, first, second] }, targets, edited), null);
  assert.equal(updateMealCopies(planner, [targets[0], targets[0]], edited), null);
  assert.equal(updateMealCopies(planner, [], edited), null);
  assert.deepEqual(planner.bench, [first, second]);
});

test("legacy meals gain empty ingredients and outdated clients cannot erase ingredients", () => {
  const legacy = { id: "one", name: "Posiłek", note: "", slot: "breakfast", calories: 300, protein: 20, carbs: 30, fat: 10 };
  const planner = emptyPlanner();
  planner.bench = [legacy];
  assert.deepEqual(plannerSchema.parse(planner).bench[0].ingredients, []);
  assert.equal(plannerUpdateSchema.safeParse(planner).success, false);
  assert.equal(plannerUpdateSchema.safeParse(plannerSchema.parse(planner)).success, true);
});

test("ingredients and their summed values survive planner serialization", () => {
  const ingredients = [
    { name: "A", calories: 120, protein: 4, carbs: 20, fat: 2 },
    { name: "B", calories: 80, protein: 10, carbs: 2, fat: 4 },
  ];
  const planner = emptyPlanner();
  planner.days[0].meals = [meal({ ...totals(ingredients), ingredients })];
  const parsed = plannerSchema.parse(JSON.parse(JSON.stringify(planner)));
  assert.deepEqual(parsed.days[0].meals[0].ingredients, ingredients);
  assert.deepEqual(totals(parsed.days[0].meals[0].ingredients), { calories: 200, protein: 14, carbs: 22, fat: 6 });
  assert.equal(plannerUpdateSchema.safeParse(parsed).success, true);
});

test("ingredient drafts scale nutrition per 100 g and sum independently", () => {
  const items = [
    ingredientFromDraft({ name: "A", protein: "10", carbs: "20", fat: "5", calories: "120", grams: "250", legacy: false }),
    ingredientFromDraft({ name: "B", protein: "4", carbs: "", fat: "2", calories: "", grams: "50", legacy: false }),
  ];
  assert.deepEqual(totals(items), { calories: 317, protein: 27, carbs: 50, fat: 13.5 });
  assert.deepEqual(items[0].per100, { calories: 120, protein: 10, carbs: 20, fat: 5 });
  assert.equal(ingredientFromDraft({ name: "A", protein: "10", carbs: "20", fat: "5", calories: "120", grams: "100", legacy: false }).calories, 120);
  assert.equal(ingredientSchema.safeParse(ingredientFromDraft({ name: "A", protein: "1", carbs: "2", fat: "3", calories: "invalid", grams: "100", legacy: false })).success, false);
  assert.equal(ingredientSchema.safeParse(ingredientFromDraft({ name: "A", protein: "1", carbs: "2", fat: "3", calories: "1", grams: "0", legacy: false })).success, false);
});

test("legacy portion values remain unchanged until a known weight is supplied", () => {
  const legacy = { name: "A", protein: "25", carbs: "50", fat: "12.5", calories: "300", grams: "250", legacy: true };
  const original = ingredientFromDraft(legacy);
  assert.equal(original.grams, undefined);
  const legacyPlanner = emptyPlanner();
  legacyPlanner.bench = [meal({ ...totals([original]), ingredients: [original] })];
  assert.deepEqual(plannerSchema.parse(JSON.parse(JSON.stringify(legacyPlanner))).bench[0].ingredients[0], original);
  const converted = ingredientFromDraft(convertLegacyIngredient(legacy));
  assert.equal(converted.grams, 250);
  assert.deepEqual(converted.per100, { protein: 10, carbs: 20, fat: 5, calories: 120 });
  assert.deepEqual(totals([converted]), totals([original]));
  const planner = emptyPlanner();
  planner.bench = [meal({ ...totals([converted]), ingredients: [converted] })];
  assert.deepEqual(plannerSchema.parse(JSON.parse(JSON.stringify(planner))).bench[0].ingredients[0], converted);
  const { ingredientFormatVersion, ...oldClient } = planner;
  assert.equal(plannerUpdateSchema.safeParse(oldClient).success, false);
  assert.equal(plannerUpdateSchema.safeParse({ ...oldClient, ingredientFormatVersion }).success, true);
  assert.equal(ingredientSchema.safeParse({ ...original, grams: 250 }).success, false);
});

test("legacy portion values use the previous weight before a different serving is calculated", () => {
  const legacy = { name: "A", protein: "50", carbs: "20", fat: "10", calories: "370", grams: "", legacy: true };
  assert.deepEqual(prepareIngredientDraft(legacy).draft, legacy);
  const converted = prepareIngredientDraft({ ...legacy, grams: "270" }).draft;
  assert.ok(converted);
  assert.equal(converted.legacy, false);
  assert.equal(formatIngredientValue(converted.protein), "18.52");
  assert.equal(formatIngredientValue("0.001"), "0.001");
  assert.equal(formatIngredientValue(""), "");
  const serving = ingredientFromDraft(converted);
  assert.ok(Math.abs(serving.protein - 50) < 1e-10);
  assert.ok(Math.abs(serving.calories - 370) < 1e-10);
  const updatedServing = ingredientFromDraft({ ...converted, grams: "135" });
  assert.ok(Math.abs(updatedServing.protein - 25) < 1e-10);
  assert.equal(updatedServing.per100.protein, serving.per100.protein);
  assert.deepEqual(prepareIngredientDraft(converted).draft, converted);
});

test("a new serving weight changes the meal and daily totals without changing values per 100 g", () => {
  const legacy = { name: "A", protein: "50", carbs: "20", fat: "10", calories: "370", grams: "250", legacy: true };
  const converted = prepareIngredientDraft(legacy).draft;
  assert.ok(converted);
  const before = ingredientFromDraft(converted);
  const after = ingredientFromDraft({ ...converted, grams: "150" });
  assert.deepEqual(after.per100, before.per100);
  assert.equal(after.calories, 222);
  assert.equal(after.protein, 30);
  const planner = emptyPlanner();
  const originalMeal = meal({ ...totals([before]), ingredients: [before] });
  const otherMeal = meal({ id: "other", calories: 100 });
  planner.days[0].meals = [originalMeal, otherMeal];
  const editedMeal = { ...originalMeal, ...totals([after]), ingredients: [after] };
  const updated = updateMealCopies(planner, [{ location: 0, meal: originalMeal }], editedMeal);
  assert.ok(updated);
  assert.equal(totals(updated.days[0].meals).calories, 322);
  assert.equal(totals(planner.days[0].meals).calories, 470);
  assert.deepEqual(updated.days[0].meals[1], otherMeal);
});

test("invalid legacy conversions report errors without altering the portion", () => {
  const legacy = { name: "A", protein: "10", carbs: "0", fat: "0", calories: "100", grams: "0", legacy: true };
  assert.ok(prepareIngredientDraft(legacy).error);
  assert.ok(prepareIngredientDraft({ ...legacy, grams: "100", calories: "0" }).error);
  assert.ok(prepareIngredientDraft({ ...legacy, grams: "0.01", protein: "100000" }).error);
  assert.equal(ingredientFromDraft(legacy).protein, 10);
});
