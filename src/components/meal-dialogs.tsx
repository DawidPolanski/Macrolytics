"use client";

import { useState, type ReactNode } from "react";
import { dayNames, slots, type Meal, type MealRef, type PlannerData, type Slot } from "@/lib/planner";

type Location = number | "bench";
const fmt = (n: number) => Math.round(n * 10) / 10;

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <div className="overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={event => { if (event.key === "Escape") onClose(); }}>
    <section className="modal dialog-body" role="dialog" aria-modal="true" aria-label={title}>
      <div className="section-heading"><h2>{title}</h2><button type="button" autoFocus onClick={onClose} aria-label="Zamknij">×</button></div>
      {children}
    </section>
  </div>;
}

export function AddMealDialog({ data, day, slot, onPick, onNew, onClose }: { data: PlannerData; day: number; slot: Slot; onPick: (source: MealRef) => void; onNew: () => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase("pl-PL");
  const entries = [
    ...data.bench.map(meal => ({ meal, location: "bench" as Location })),
    ...data.days.flatMap((current, location) => current.meals.map(meal => ({ meal, location: location as Location }))),
  ];
  // One row per meal regardless of slot. Bench entries come first, so picking one moves it instead of copying a planned meal.
  const unique = new Map<string, { meal: Meal; location: Location; favorite: boolean }>();
  for (const entry of entries) {
    const { name, calories, protein, carbs, fat, favorite } = entry.meal;
    const key = JSON.stringify([name, calories, protein, carbs, fat]);
    const known = unique.get(key);
    if (known) known.favorite ||= favorite;
    else unique.set(key, { ...entry, favorite });
  }
  const options = [...unique.values()]
    .filter(({ meal }) => !query || meal.name.toLocaleLowerCase("pl-PL").includes(query))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.meal.name.localeCompare(b.meal.name, "pl-PL"));

  return <Dialog title={`${dayNames[day]} · ${slots.find(item => item.key === slot)?.label}`} onClose={onClose}>
    <button type="button" className="primary" onClick={onNew}>Nowy posiłek</button>
    {entries.length > 0 && <>
      <label className="dialog-field">Albo wybierz z zapisanych<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Szukaj po nazwie" /></label>
      <ul className="picker-list">{options.map(({ meal, location, favorite }) => <li key={`${location}:${meal.id}`}>
        <button type="button" onClick={() => onPick({ location, id: meal.id })}><span>{favorite && <span aria-label="Ulubiony">★ </span>}{meal.name}</span><small>{fmt(meal.calories)} kcal</small></button>
      </li>)}</ul>
      {!options.length && <p className="dialog-note">Brak posiłków o takiej nazwie.</p>}
    </>}
  </Dialog>;
}
