import { z } from "zod";

const number = z.number().finite().min(0).max(100000);
export const slots = [
  { key: "breakfast", label: "Śniadanie" },
  { key: "lunch", label: "Obiad" },
  { key: "dinner", label: "Kolacja" },
  { key: "extras", label: "Dodatki" },
] as const;
export const slotSchema = z.enum(["breakfast", "lunch", "dinner", "extras"]);
export type Slot = z.infer<typeof slotSchema>;
const nutritionSchema = z.object({
  protein: number,
  carbs: number,
  fat: number,
  calories: number,
});
export const ingredientSchema = nutritionSchema.extend({
  name: z.string().trim().min(1).max(120),
  grams: z.number().finite().gt(0).max(100000).optional(),
  per100: nutritionSchema.optional(),
}).refine(item => (item.grams === undefined) === (item.per100 === undefined), {
  message: "Gramatura i wartości na 100 g muszą występować razem.",
});
const ingredientsSchema = z.array(ingredientSchema).max(50);
export const mealSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(120),
  note: z.string().max(200),
  favorite: z.boolean().default(false),
  protein: number,
  carbs: number,
  fat: number,
  calories: number,
  slot: slotSchema.default("extras"),
  ingredients: ingredientsSchema.default([]),
});
const mealUpdateSchema = mealSchema.extend({ ingredients: ingredientsSchema });
export const defaultGoals = { calories: 2800, protein: 160, carbs: 360, fat: 80 };
const goalsSchema = z.object({ calories: number, protein: number, carbs: number, fat: number });
const goalTemplatesSchema = z.object({ training: goalsSchema, rest: goalsSchema });
const goalModeSchema = z.enum(["custom", "training", "rest"]);
const weightValue = z.number().finite().gt(0).max(1000);
export const weightGoalSchema = z.object({
  weight: weightValue,
  targetDate: z.iso.date().nullable(),
});
const weightEntrySchema = z.union([
  z.object({ date: z.iso.date(), weight: weightValue }),
  z.object({ week: z.iso.date().refine(date => new Date(`${date}T00:00:00Z`).getUTCDay() === 1), weight: weightValue })
    .transform(({ week, weight }) => ({ date: week, weight })),
]);
export const weightHistorySchema = z.array(weightEntrySchema).max(10000).superRefine((entries, context) => {
  const dates = new Set<string>();
  for (const entry of entries) {
    if (dates.has(entry.date)) context.addIssue({ code: "custom", message: "Dzień może mieć tylko jeden pomiar wagi." });
    dates.add(entry.date);
  }
});
const plannerStateSchema = z.object({
  days: z.array(z.object({ type: z.enum(["training", "rest"]), meals: z.array(mealSchema).max(200) })).length(7),
  bench: z.array(mealSchema).max(200),
  theme: z.enum(["light", "dark"]),
  goals: goalsSchema.default(defaultGoals),
  dailyGoals: z.array(goalsSchema).length(7).optional(),
  goalTemplates: goalTemplatesSchema.optional(),
  goalModes: z.array(goalModeSchema).length(7).optional(),
  ingredientFormatVersion: z.literal(2).optional(),
  weightHistory: weightHistorySchema.default([]),
  weightGoal: weightGoalSchema.nullable().default(null),
});
export const plannerSchema = plannerStateSchema.transform(data => ({
  ...data,
  dailyGoals: data.dailyGoals ?? Array.from({ length: 7 }, () => ({ ...data.goals })),
  goalTemplates: data.goalTemplates ?? { training: { ...data.goals }, rest: { ...data.goals } },
  goalModes: data.goalModes ?? Array.from({ length: 7 }, () => "custom" as const),
  ingredientFormatVersion: 2 as const,
}));
export const plannerUpdateSchema = plannerStateSchema.extend({
  days: z.array(z.object({ type: z.enum(["training", "rest"]), meals: z.array(mealUpdateSchema).max(200) })).length(7),
  bench: z.array(mealUpdateSchema).max(200),
  dailyGoals: z.array(goalsSchema).length(7),
  goalTemplates: goalTemplatesSchema,
  goalModes: z.array(goalModeSchema).length(7),
  ingredientFormatVersion: z.literal(2),
});
export type Meal = z.infer<typeof mealSchema>;
export type Ingredient = z.infer<typeof ingredientSchema>;
export type IngredientDraft = { name: string; protein: string; carbs: string; fat: string; calories: string; grams: string; legacy: boolean; manual100?: boolean };
export type PlannerData = z.infer<typeof plannerSchema>;
export type GoalMode = z.infer<typeof goalModeSchema>;
export type MealRef = { location: number | "bench"; id: string };
export type MealCopyTarget = { location: number | "bench"; meal: Meal };
export const dayNames = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
export const emptyPlanner = (): PlannerData => ({
  days: dayNames.map(() => ({ type: "rest", meals: [] })),
  bench: [],
  theme: "light",
  goals: { ...defaultGoals },
  dailyGoals: dayNames.map(() => ({ ...defaultGoals })),
  goalTemplates: { training: { ...defaultGoals }, rest: { ...defaultGoals } },
  goalModes: dayNames.map(() => "custom"),
  ingredientFormatVersion: 2,
  weightHistory: [],
  weightGoal: null,
});
export function setGoalMode(data: PlannerData, index: number, mode: GoalMode): PlannerData {
  return {
    ...data,
    goalModes: data.goalModes.map((current, i) => i === index ? mode : current),
    days: data.days.map((day, i) => i === index && mode !== "custom" ? { ...day, type: mode } : day),
  };
}
export function effectiveGoal(data: PlannerData, index: number) {
  const mode = data.goalModes[index];
  return mode === "custom" ? data.dailyGoals[index] : data.goalTemplates[mode];
}
export function updateDayGoal(data: PlannerData, index: number, field: keyof PlannerData["dailyGoals"][number], value: number): PlannerData {
  const mode = data.goalModes[index];
  if (mode === "custom") {
    return { ...data, dailyGoals: data.dailyGoals.map((goal, i) => i === index ? { ...goal, [field]: value } : goal) };
  }
  return { ...data, goalTemplates: { ...data.goalTemplates, [mode]: { ...data.goalTemplates[mode], [field]: value } } };
}
export function goalProgress(actual: number, goal: number) {
  const difference = goal - actual;
  return { percent: goal > 0 ? Math.round(actual / goal * 1000) / 10 : null, difference: Math.abs(difference) < 1e-8 ? 0 : difference };
}
export function totals(meals: Pick<Meal, "calories" | "protein" | "carbs" | "fat">[]) {
  return meals.reduce((sum, meal) => ({
    calories: sum.calories + meal.calories,
    protein: sum.protein + meal.protein,
    carbs: sum.carbs + meal.carbs,
    fat: sum.fat + meal.fat,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
}

export function ingredientFromDraft(item: IngredientDraft): Ingredient {
  const protein = Number(item.protein || 0), carbs = Number(item.carbs || 0), fat = Number(item.fat || 0);
  const calories = Number(item.calories || 0);
  if (item.legacy) return { name: item.name, protein, carbs, fat, calories };
  const grams = Number(item.grams);
  const per100 = { protein, carbs, fat, calories: calories === 0 ? Math.round(4 * protein + 4 * carbs + 9 * fat) : calories };
  return {
    name: item.name, grams, per100,
    protein: per100.protein * grams / 100, carbs: per100.carbs * grams / 100,
    fat: per100.fat * grams / 100, calories: per100.calories * grams / 100,
  };
}

export function convertLegacyIngredient(item: IngredientDraft): IngredientDraft {
  const grams = Number(item.grams);
  return {
    ...item, legacy: false,
    protein: String(Number(item.protein) * 100 / grams),
    carbs: String(Number(item.carbs) * 100 / grams),
    fat: String(Number(item.fat) * 100 / grams),
    calories: String(Number(item.calories) * 100 / grams),
  };
}

export function prepareIngredientDraft(item: IngredientDraft): { draft: IngredientDraft; error?: never } | { draft?: never; error: string } {
  if (!item.legacy || item.grams === "") return { draft: item };
  const grams = Number(item.grams);
  if (!Number.isFinite(grams) || grams <= 0 || grams > 100000 || !ingredientSchema.safeParse(ingredientFromDraft(item)).success) {
    return { error: "Podaj poprawną gramaturę poprzedniej porcji i wartości starszego składnika." };
  }
  if (Number(item.calories) === 0 && (Number(item.protein) > 0 || Number(item.carbs) > 0 || Number(item.fat) > 0)) {
    return { error: "Podaj kalorie dla zapisanej porcji starszego składnika przed przeliczeniem." };
  }
  const draft = convertLegacyIngredient(item);
  if (!ingredientSchema.safeParse(ingredientFromDraft(draft)).success) {
    return { error: "Wartości starszego składnika po przeliczeniu przekraczają dopuszczalny zakres." };
  }
  return { draft };
}

export function formatIngredientValue(value: string): string {
  if (value === "" || !Number.isFinite(Number(value))) return value;
  const number = Number(value);
  const rounded = Number(number.toFixed(2));
  return rounded === 0 && number !== 0 ? value : String(rounded);
}

export function mealGroupKey({ name, slot, calories, protein, carbs, fat }: Meal): string {
  return JSON.stringify([name, slot, calories, protein, carbs, fat]);
}

export function groupMeals<T extends { meal: Meal }>(entries: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const key = mealGroupKey(entry.meal);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.values()];
}

export function updateMealCopies(data: PlannerData, targets: readonly MealCopyTarget[], meal: Meal): PlannerData | null {
  const byLocation = new Map<number | "bench", Set<string>>();
  for (const { location, meal: original } of targets) {
    const list = location === "bench" ? data.bench : data.days[location]?.meals;
    const matches = list?.filter(item => item.id === original.id);
    if (!matches || matches.length !== 1 || JSON.stringify(matches[0]) !== JSON.stringify(original)) return null;
    const ids = byLocation.get(location) ?? new Set<string>();
    if (ids.has(original.id)) return null;
    ids.add(original.id);
    byLocation.set(location, ids);
  }
  if (!targets.length) return null;
  const update = (list: Meal[], location: number | "bench") => list.map(item =>
    byLocation.get(location)?.has(item.id) ? { ...meal, id: item.id } : item,
  );
  return {
    ...data,
    bench: update(data.bench, "bench"),
    days: data.days.map((day, i) => ({ ...day, meals: update(day.meals, i) })),
  };
}

export function plural(count: number, one: string, few: string, many: string) {
  if (count === 1) return one;
  const lastTwo = count % 100;
  return count % 10 >= 2 && count % 10 <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
}

// A meal waiting in the bench is moved into the day; a meal already planned elsewhere is copied.
export function placeMeal(data: PlannerData, source: MealRef, day: number, slot: Slot, newId: string): PlannerData | null {
  const sourceList = source.location === "bench" ? data.bench : data.days[source.location]?.meals;
  const meal = sourceList?.find(item => item.id === source.id);
  const target = data.days[day];
  if (!meal || !target || target.meals.length >= 200) return null;
  const placed = { ...meal, slot, id: source.location === "bench" ? meal.id : newId };
  return {
    ...data,
    bench: source.location === "bench" ? data.bench.filter(item => item.id !== meal.id) : data.bench,
    days: data.days.map((current, i) => i === day ? { ...current, meals: [...current.meals, placed] } : current),
  };
}

export function knownIngredients(data: PlannerData): Ingredient[] {
  const known = new Map<string, Ingredient>();
  for (const meal of [...data.bench, ...data.days.flatMap(day => day.meals)]) {
    for (const ingredient of meal.ingredients) {
      if (ingredient.per100) known.set(ingredient.name.toLocaleLowerCase("pl-PL"), ingredient);
    }
  }
  return [...known.values()].sort((a, b) => a.name.localeCompare(b.name, "pl-PL"));
}

export function macroShares({ protein, carbs, fat }: Pick<Meal, "protein" | "carbs" | "fat">) {
  const energy = protein * 4 + carbs * 4 + fat * 9;
  return energy ? [protein * 4 / energy * 100, carbs * 4 / energy * 100, fat * 9 / energy * 100] : [0, 0, 0];
}
