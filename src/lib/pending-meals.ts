export function markMealsPending(pending: ReadonlyMap<string, number>, ids: readonly string[], version: number) {
  const next = new Map(pending);
  for (const id of ids) next.set(id, version);
  return next;
}

export function clearSavedMeals(pending: ReadonlyMap<string, number>, savedVersion: number) {
  return new Map([...pending].filter(([, version]) => version > savedVersion));
}
