export function weightChartScale(values: readonly number[]) {
  if (!values.length) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const rawStep = Math.max((max - min) / 4, 1.5);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= rawStep) ?? 10) * magnitude;
  const lower = Math.max(0, (Math.floor(min / step) - 1) * step);
  const upper = (Math.ceil(max / step) + 1) * step;
  const ticks = Array.from({ length: Math.round((upper - lower) / step) + 1 }, (_, index) => upper - index * step);

  return { lower, upper, ticks };
}

// The goal stores no starting weight, so the direction comes from the latest measurement.
export function weightGoalStatus(current: number, target: number) {
  const difference = current - target;
  if (Math.abs(difference) < 0.005) return "Cel osiągnięty";
  const amount = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 }).format(Math.abs(difference));
  return `${difference > 0 ? "Do zrzucenia" : "Do przybrania"} ${amount} kg`;
}
