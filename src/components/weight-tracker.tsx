"use client";

import { useRef, useState, type FormEvent } from "react";
import { weightHistorySchema, type PlannerData } from "@/lib/planner";

type WeightHistory = PlannerData["weightHistory"];

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function weekStart(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

const dateFormatter = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const chartDateFormatter = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
const weightFormatter = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 10 });
const axisFormatter = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2 });
const differenceFormatter = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
const displayDate = (value: string) => dateFormatter.format(new Date(`${value}T00:00:00Z`));

export function WeightTracker({ history, onChange }: { history: WeightHistory; onChange: (history: WeightHistory) => void }) {
  const [date, setDate] = useState(localDate);
  const weightInput = useRef<HTMLInputElement>(null);
  const [weight, setWeight] = useState(() => {
    const entry = history.find(item => item.date === localDate());
    return entry ? String(entry.weight) : "";
  });
  const [error, setError] = useState("");
  const [chartDate, setChartDate] = useState<string | null>(null);
  const week = weekStart(date);
  const selected = history.find(entry => entry.date === date);
  const today = localDate();
  const currentWeek = weekStart(today);
  const previousDate = currentWeek ? new Date(`${currentWeek}T00:00:00Z`) : null;
  previousDate?.setUTCDate(previousDate.getUTCDate() - 7);
  const previousWeek = previousDate?.toISOString().slice(0, 10);
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const current = sorted.filter(entry => entry.date <= today && weekStart(entry.date) === currentWeek).at(-1);
  const previous = sorted.filter(entry => weekStart(entry.date) === previousWeek).at(-1);
  const chartEntries = sorted;
  const min = chartEntries.length ? Math.min(...chartEntries.map(entry => entry.weight)) : 0;
  const max = chartEntries.length ? Math.max(...chartEntries.map(entry => entry.weight)) : 0;
  const rawStep = Math.max((max - min) / 4, .25);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= rawStep) ?? 10) * magnitude;
  const lower = Math.max(0, (Math.floor(min / step) - 1) * step);
  const upper = (Math.ceil(max / step) + 1) * step;
  const ticks = chartEntries.length ? Array.from({ length: Math.round((upper - lower) / step) + 1 }, (_, index) => upper - index * step) : [];
  const firstTime = chartEntries.length ? Date.parse(`${chartEntries[0].date}T00:00:00Z`) : 0;
  const lastTime = chartEntries.length ? Date.parse(`${chartEntries[chartEntries.length - 1].date}T00:00:00Z`) : 0;
  const points = chartEntries.map(entry => ({
    ...entry,
    x: firstTime === lastTime ? 50 : 100 * (Date.parse(`${entry.date}T00:00:00Z`) - firstTime) / (lastTime - firstTime),
    y: 100 * (upper - entry.weight) / (upper - lower),
  }));
  const selectedPoint = points.find(point => point.date === chartDate) ?? points.at(-1);
  const markerInterval = Math.ceil(points.length / 80);
  const markers = points.filter((_, index) => index % markerInterval === 0 || index === points.length - 1);

  function chooseDate(value: string) {
    setDate(value);
    const entry = history.find(item => item.date === value);
    setWeight(entry ? String(entry.weight) : "");
    setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(weight);
    if (!week || !weight.trim() || !Number.isFinite(value) || value <= 0 || value > 1000) {
      setError("Podaj prawidłową datę i wagę większą od 0, nieprzekraczającą 1000 kg.");
      return;
    }
    if (!selected && history.length >= 10000) {
      setError("Osiągnięto limit zapisanych pomiarów.");
      return;
    }
    onChange([...history.filter(entry => entry.date !== date), { date, weight: value }]);
    setError("");
  }

  function remove(entryDate: string) {
    if (!window.confirm(`Usunąć pomiar z ${displayDate(entryDate)}?`)) return;
    onChange(history.filter(entry => entry.date !== entryDate));
    if (date === entryDate) setWeight("");
  }

  async function importHistory(file: File) {
    if (file.size > 500000) {
      setError("Plik jest zbyt duży.");
      return;
    }
    let input: unknown;
    try {
      input = JSON.parse(await file.text());
    } catch {
      setError("Nie udało się odczytać historii wagi. Sprawdź format pliku.");
      return;
    }
    const parsed = weightHistorySchema.safeParse(input);
    if (!parsed.success) {
      setError("Nieprawidłowy format historii wagi.");
      return;
    }
    if (window.confirm("Zastąpić całą historię wagi pomiarami z pliku? Posiłki i ustawienia pozostaną bez zmian.")) {
      onChange(parsed.data);
      const entry = parsed.data.find(item => item.date === date);
      setWeight(entry ? String(entry.weight) : "");
      setError("");
    }
  }

  return <section className="panel weight-panel" aria-label="Monitorowanie wagi">
    <div className="panel-title"><h2>Monitorowanie wagi</h2><span>historia pomiarów</span><label className="button weight-import">Importuj historię<input type="file" accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void importHistory(file); }} /></label></div>
    <div className="weight-current"><span>Ten tydzień</span><strong>{current ? `${weightFormatter.format(current.weight)} kg` : "Brak pomiaru"}</strong></div>
    {current && <p className="weight-hint">{previous ? `Zmiana od poprzedniego tygodnia: ${differenceFormatter.format(current.weight - previous.weight)} kg` : "Brak pomiaru w poprzednim tygodniu."}</p>}
    <form className="weight-form" onSubmit={submit}>
      <label>Data pomiaru<input type="date" min="1900-01-01" max="9999-12-31" required value={date} onChange={event => chooseDate(event.target.value)} /></label>
      <label>Waga (kg)<input ref={weightInput} type="number" min="0" max="1000" step="any" required placeholder="np. 75,5" value={weight} onChange={event => setWeight(event.target.value)} /></label>
      <button className="primary">{selected ? "Zaktualizuj" : "Zapisz pomiar"}</button>
    </form>
    {week && <p className="weight-hint">Tydzień od {displayDate(week)}{selected ? " · pomiar z tej daty już istnieje" : ""}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {points.length ? <>
      <div className="weight-chart-heading"><b>Zmiana wagi</b><span>cała historia · liczba pomiarów: {points.length}</span></div>
      <div className="weight-chart-reading"><span>Wybrany pomiar</span><strong>{selectedPoint && `${displayDate(selectedPoint.date)} · ${weightFormatter.format(selectedPoint.weight)} kg`}</strong></div>
      <div className="weight-chart-wrap">
        <div className="weight-axis" aria-hidden="true">{ticks.map((tick, index) => <span key={index} style={{ top: `${100 * index / (ticks.length - 1)}%` }}>{axisFormatter.format(tick)} kg</span>)}</div>
        <div className="weight-chart-plot" role="group" aria-label="Wykres wagi. Wybierz punkt, aby zobaczyć datę i wagę.">
          {ticks.map((_, index) => <i key={index} className="weight-chart-grid" style={{ top: `${100 * index / (ticks.length - 1)}%` }} />)}
          <svg className="weight-chart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {points.length > 1 && <polyline points={points.map(point => `${point.x},${point.y}`).join(" ")} className="weight-chart-line" />}
          </svg>
          {markers.map(point => <button key={point.date} type="button" className="weight-chart-point" style={{ left: `${point.x}%`, top: `${point.y}%` }} aria-label={`${displayDate(point.date)}: ${weightFormatter.format(point.weight)} kg`} aria-pressed={selectedPoint?.date === point.date} onMouseEnter={() => setChartDate(point.date)} onFocus={() => setChartDate(point.date)} onClick={() => setChartDate(point.date)} />)}
        </div>
        <div className={`weight-chart-labels${points.length === 1 ? " single" : ""}`} aria-hidden="true"><span>{chartDateFormatter.format(firstTime)}</span>{points.length > 1 && <><span>{chartDateFormatter.format((firstTime + lastTime) / 2)}</span><span>{chartDateFormatter.format(lastTime)}</span></>}</div>
      </div>
      <details className="weight-history"><summary>Historia pomiarów ({history.length})</summary><p className="weight-hint">Różnica względem poprzedniego pomiaru.</p><ul>{sorted.map((entry, index) => ({ entry, previous: sorted[index - 1] })).reverse().map(({ entry, previous }) => <li key={entry.date}><span>{displayDate(entry.date)} <b>{weightFormatter.format(entry.weight)} kg</b>{previous && <span className="weight-difference">{differenceFormatter.format(entry.weight - previous.weight)} kg</span>}</span><div><button type="button" onClick={() => { chooseDate(entry.date); weightInput.current?.focus(); }} aria-label={`Edytuj pomiar z ${displayDate(entry.date)}`}>Edytuj</button><button type="button" onClick={() => remove(entry.date)} aria-label={`Usuń pomiar z ${displayDate(entry.date)}`}>Usuń</button></div></li>)}</ul></details>
    </> : <p className="empty-bench">Dodaj pierwszy pomiar, aby rozpocząć śledzenie wagi.</p>}
  </section>;
}
