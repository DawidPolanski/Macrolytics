"use client";

import { useEffect, useRef, useState, type ComponentType, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import Image from "next/image";
import { dayNames, effectiveGoal, goalProgress, groupMeals, knownIngredients, macroShares, mealGroupKey, plural, setGoalMode, slots, totals, updateDayGoal, type Ingredient, type Meal, type MealCopyTarget, type MealRef, type PlannerData, type Slot } from "@/lib/planner";
import { startDaysAutoScroll } from "@/lib/drag-scroll";
import { startMealPointerDrag } from "@/lib/meal-pointer-drag";
import { AddMealDialog } from "./meal-dialogs";
import { WeightTracker } from "./weight-tracker";

type Location = number | "bench";
type Editing = { location: Location; meal?: Meal; slot?: Slot; allCopies?: boolean; copies?: MealCopyTarget[] };
type Props = {
  MealForm: ComponentType<{ meal?: Meal; onCancel: () => void; onSave: (meal: Meal, allCopies?: boolean) => string | void; inline?: boolean; copiesCount?: number; defaultAllCopies?: boolean; initialSlot?: Slot; submitLabel?: string; knownIngredients?: readonly Ingredient[] }>;
  data: PlannerData; email: string; status: string; blocked: boolean; conflict: boolean; recovery: PlannerData | null;
  pendingMeals: ReadonlyMap<string, number>;
  selectedDay: number; editing: Editing | null; undoMessage: string | null;
  onChange: (data: PlannerData) => void;
  onSelectDay: (day: number) => void; onEdit: (editing: Editing | null) => void;
  onMove: (meal: MealRef, target: Location, slot?: Slot, before?: string) => void;
  onPlace: (source: MealRef, day: number, slot: Slot) => void;
  onRemove: (location: Location, id: string) => void; onDuplicate: (location: Location, meal: Meal) => void;
  onSaveMeal: (location: Location, meal: Meal, original?: Meal, copies?: readonly MealCopyTarget[]) => string | void;
  onToggleFavorite: (meals: readonly MealRef[], favorite: boolean) => void;
  onUndo: () => void; onReset: () => void;
  onRetry: () => void; onRecover: () => void; onDiscard: () => void;
  onImport: (file: File) => void; onExport: () => void; onLogout: () => void;
};
const fmt = (n: number) => Math.round(n * 10) / 10;
const shortDays = ["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"];
const slotName = (slot: Slot) => slots.find(s => s.key === slot)?.label ?? "";
const weekDate = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short" });
const formatDate = (date: Date) => weekDate.format(date).replace(".", "");
const fields = [
  { key: "calories", label: "Kalorie", unit: "kcal", color: "calories" },
  { key: "protein", label: "Białko", unit: "g", color: "protein" },
  { key: "carbs", label: "Węgle", unit: "g", color: "carbs" },
  { key: "fat", label: "Tłuszcze", unit: "g", color: "fat" },
] as const;

type MealDropTarget = { location: "trash" } | { location: "bench"; before?: string } | { location: number; slot: Slot; before?: string };

function mealDropTarget(element: EventTarget | null): MealDropTarget | null {
  if (!(element instanceof Element)) return null;
  const zone = element.closest<HTMLElement>("[data-drop-zone]");
  if (!zone) return null;
  const { dropZone, dropSlot } = zone.dataset;
  if (dropZone === "trash") return { location: "trash" };

  const before = element.closest<HTMLElement>("[data-drop-before]")?.dataset.dropBefore;
  if (dropZone === "bench") return { location: "bench", before };

  const day = Number(dropZone);
  const slot = slots.find(({ key }) => key === dropSlot);
  return Number.isInteger(day) && day >= 0 && day < dayNames.length && slot
    ? { location: day, slot: slot.key, before }
    : null;
}

function dropZoneKey(target: MealDropTarget | null) {
  if (!target) return "";
  return "slot" in target ? `${target.location}:${target.slot}` : target.location;
}

function Icon({ name }: { name: "return" | "copy" | "trash" | "edit" | "plus" | "sun" | "moon" | "menu" | "star" }) {
  const paths = {
    return: <><path d="M9 14 5 10l4-4" /><path d="M5 10h9a5 5 0 0 1 0 10h-2" /></>,
    copy: <><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
    trash: <><path d="M4 7h16M9 7V4h6v3m-9 0 1 13h10l1-13M10 11v5m4-5v5" /></>,
    edit: <><path d="m4 20 4-.8L19 8.2 15.8 5 4.8 16 4 20Z" /><path d="m13.5 7.3 3.2 3.2" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    moon: <path d="M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z" />,
    menu: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.2 5.9-.9L12 3.5Z" />,
  };
  return <svg className="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function Dashboard(p: Props) {
  const { data } = p;
  const { MealForm } = p;
  const [view, setView] = useState<"planner" | "meals">("planner");
  const [adding, setAdding] = useState<{ day: number; slot: Slot } | null>(null);
  const [hover, setHover] = useState("");
  const [mealSearch, setMealSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [nativeDrag, setNativeDrag] = useState<MealRef | null>(null);
  const [dragVisual, setDragVisual] = useState<{ name: string; x: number; y: number } | null>(null);
  const [formKey, setFormKey] = useState(0);
  const daysScroll = useRef<HTMLDivElement>(null);
  const dragGhost = useRef<HTMLDivElement>(null);
  const cancelPointerDrag = useRef<(() => void) | null>(null);
  const suppressClick = useRef(false);
  useEffect(() => {
    if (!nativeDrag || !daysScroll.current) return;
    return startDaysAutoScroll(daysScroll.current);
  }, [nativeDrag, view]);
  useEffect(() => () => { cancelPointerDrag.current?.(); }, [view]);
  const mealGroups = view === "meals" ? groupMeals([
    ...data.bench.map(meal => ({ meal, location: "bench" as const })),
    ...data.days.flatMap((day, location) => day.meals.map(meal => ({ meal, location }))),
  ]) : [];
  const normalizedSearch = mealSearch.trim().toLocaleLowerCase("pl-PL");
  const visibleMealGroups = mealGroups.filter(group => {
    const matchesSearch = !normalizedSearch || group.some(({ meal }) => [meal.name, meal.note, ...meal.ingredients.map(item => item.name)]
      .join(" ").toLocaleLowerCase("pl-PL").includes(normalizedSearch));
    return matchesSearch && (!favoritesOnly || group.some(entry => entry.meal.favorite));
  });
  const active = data.days.filter(day => day.meals.length > 0);
  const dayTotals = data.days.map(day => totals(day.meals));
  const week = totals(data.days.flatMap(day => day.meals));
  // Fast Refresh can retain planner state created before these fields were introduced.
  const dailyGoals = data.dailyGoals ?? dayNames.map(() => ({ ...data.goals }));
  const goalTemplates = data.goalTemplates ?? { training: { ...data.goals }, rest: { ...data.goals } };
  const goalModes = data.goalModes ?? dayNames.map(() => "custom" as const);
  const goalData = { ...data, dailyGoals, goalTemplates, goalModes };
  const selectedMode = goalModes[p.selectedDay];
  const selectedTotals = dayTotals[p.selectedDay];
  const selectedGoals = effectiveGoal(goalData, p.selectedDay);
  const maxChart = Math.max(...dayNames.map((_, i) => effectiveGoal(goalData, i).calories * 1.12), ...dayTotals.map(day => day.calories), 1);
  const shares = macroShares(selectedTotals);
  const now = new Date();
  const today = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - today);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);

  function changeGoalMode(index: number, value: string) {
    if (value === "custom" || value === "training" || value === "rest") {
      p.onSelectDay(index);
      p.onChange(setGoalMode(goalData, index, value));
    }
  }

  function goalModeSelect(index: number) {
    return <select className="day-goal-select" aria-label={`Cel: ${dayNames[index]}`} value={goalModes[index]} onChange={event => changeGoalMode(index, event.target.value)}>
      <option value="custom">Niestandardowy</option><option value="training">Treningowy</option><option value="rest">Odpoczynek</option>
    </select>;
  }

  function mealIndicator(meal: Meal) {
    const pending = p.pendingMeals.has(meal.id);
    const paused = p.blocked || !!p.recovery;
    return <span className="meal-indicator">{pending && <span role="status" title={paused ? "Sprawdź komunikat zapisu i ponów zapis" : "Zapisywanie posiłku"} aria-label={paused ? "Posiłek nie został zapisany. Sprawdź komunikat zapisu." : "Zapisywanie posiłku"}>{paused ? <span className="meal-save-error">Nie zapisano</span> : <span className="meal-spinner" aria-hidden="true" />}</span>}</span>;
  }

  function applyDrop(item: MealRef, target: MealDropTarget) {
    if (target.location === "trash") p.onRemove(item.location, item.id);
    else p.onMove(item, target.location, "slot" in target ? target.slot : undefined, target.before);
  }

  function finishNativeDrag() {
    setNativeDrag(null);
    setHover("");
  }

  function handleNativeDragOver(event: DragEvent) {
    if (!nativeDrag) return;
    const target = mealDropTarget(event.target);
    setHover(dropZoneKey(target));
    if (!target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }

  function handleNativeDragLeave(event: DragEvent) {
    if (nativeDrag && dropZoneKey(mealDropTarget(event.target)) !== dropZoneKey(mealDropTarget(event.relatedTarget))) {
      setHover("");
    }
  }

  function handleNativeDrop(event: DragEvent) {
    if (!nativeDrag) return;
    const target = mealDropTarget(event.target);
    if (target) {
      event.preventDefault();
      applyDrop(nativeDrag, target);
    }
    finishNativeDrag();
  }

  function startPointerDrag(event: ReactPointerEvent<HTMLElement>, meal: Meal, location: Location) {
    event.currentTarget.draggable = event.pointerType !== "mouse";
    if (event.pointerType !== "mouse" || event.button !== 0 || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest("button:not(.chip-name)")) return;
    const days = daysScroll.current;
    if (!days) return;
    cancelPointerDrag.current?.();
    const item = { location, id: meal.id };
    let stopScroll = () => {};
    function update(point: { x: number; y: number }) {
      if (dragGhost.current) {
        dragGhost.current.style.left = `${point.x}px`;
        dragGhost.current.style.top = `${point.y}px`;
      }
      setHover(dropZoneKey(mealDropTarget(document.elementFromPoint(point.x, point.y))));
    }
    const session = startMealPointerDrag(event.nativeEvent, event.currentTarget, {
      onStart: point => setDragVisual({ name: meal.name, ...point }),
      onMove: update,
      onDrop: point => {
        const target = mealDropTarget(document.elementFromPoint(point.x, point.y));
        if (target) applyDrop(item, target);
      },
      onFinish: wasDragging => {
        stopScroll();
        cancelPointerDrag.current = null;
        if (wasDragging) suppressClick.current = true;
        setDragVisual(null);
        setHover("");
      },
    });
    stopScroll = startDaysAutoScroll(days, {
      wheelAnywhere: true, isActive: session.isDragging,
      onWheel: session.activate,
      onScroll: () => update(session.position()),
    });
    cancelPointerDrag.current = session.cancel;
  }

  function chip(meal: Meal, location: Location) {
    const full = (location === "bench" ? data.bench : data.days[location].meals).length >= 200;
    return <article className="meal-chip" draggable onPointerDown={event => startPointerDrag(event, meal, location)}
      onDragStart={event => {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", meal.id);
        setNativeDrag({ id: meal.id, location });
      }}
      onDragEnd={finishNativeDrag}>
      <div className="chip-content">
        {location === "bench" && <span className="slot-label">{slotName(meal.slot)}</span>}
        <div className="meal-name-row"><button className="chip-name" onClick={() => p.onEdit({ location, meal })} title="Edytuj posiłek">{meal.name}</button>{mealIndicator(meal)}</div>
        {meal.note && <small className="chip-note">{meal.note}</small>}
        <span className="chip-kcal">{fmt(meal.calories)} <small>kcal</small></span>
        <span className="chip-macros"><b className="protein">B {fmt(meal.protein)}</b><b className="carbs">W {fmt(meal.carbs)}</b><b className="fat">T {fmt(meal.fat)}</b></span>
      </div>
      <div className="chip-actions">
        {location !== "bench" && <button className="icon-btn" aria-label={`Przenieś ${meal.name} do rozplanowania`} title="Przenieś do rozplanowania" onClick={() => p.onMove({ location, id: meal.id }, "bench")}><Icon name="return" /></button>}
        <button className="icon-btn" aria-label={full ? `Nie można powielić ${meal.name}: osiągnięto limit 200 posiłków` : `Powiel ${meal.name}`} title={full ? "Osiągnięto limit 200 posiłków" : "Powiel"} disabled={full} onClick={() => p.onDuplicate(location, meal)}><Icon name="copy" /></button>
        <button className="icon-btn" aria-label={`Usuń ${meal.name}`} title="Usuń" onClick={() => p.onRemove(location, meal.id)}><Icon name="trash" /></button>
      </div>
    </article>;
  }
  return <main className={`app ${data.theme === "dark" ? "dark" : ""}`}
    onDragOver={handleNativeDragOver}
    onDragLeave={handleNativeDragLeave}
    onDrop={handleNativeDrop}
    onPointerDownCapture={() => { suppressClick.current = false; }}
    onClickCapture={event => {
      if (suppressClick.current && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick.current = false;
      }
    }}>
    <header className="header">
      <div className="brand"><Image src="/macrolytics-logo.png" alt="" width={38} height={38} className="brand-icon" />
        <div><h1>Macrolytics</h1><p>Tydzień {formatDate(monday)} – {formatDate(sunday)} {sunday.getFullYear()}</p></div></div>
      <nav className="tabs" aria-label="Widok aplikacji"><button aria-pressed={view === "planner"} onClick={() => setView("planner")}>Planer</button><button aria-pressed={view === "meals"} onClick={() => setView("meals")}>Posiłki</button></nav>
      <button className="theme-button" onClick={() => p.onChange({ ...data, theme: data.theme === "light" ? "dark" : "light" })} aria-label="Przełącz motyw jasny i ciemny"><Icon name={data.theme === "light" ? "sun" : "moon"} />{data.theme === "light" ? "Jasny" : "Ciemny"}</button>
      <div className={`trash-drop ${nativeDrag || dragVisual ? "drag-active" : ""} ${hover === "trash" ? "hovered" : ""}`}
        data-drop-zone="trash" aria-label="Kosz na posiłki — przeciągnij posiłek tutaj" title="Przeciągnij posiłek tutaj, aby go usunąć">
        <Icon name="trash" /><span>Kosz</span>
      </div>
      <details className="account-menu"><summary aria-label="Konto i dane"><Icon name="menu" /></summary><div><span>{p.email}</span><span role="status">{p.status}</span><button onClick={p.onExport}>Eksport danych</button><label className="button">Import danych<input type="file" accept=".json,application/json" hidden onChange={e => { if (e.target.files?.[0]) p.onImport(e.target.files[0]); e.target.value = ""; }} /></label><button onClick={p.onReset}>Reset planera</button><button onClick={p.onLogout}>Wyloguj</button></div></details>
    </header>
    <div className="legend"><span><b className="protein">B</b> białko (g)</span><span><b className="carbs">W</b> węglowodany (g)</span><span><b className="fat">T</b> tłuszcze (g)</span><span>Trzymając posiłek, przewijaj dni kółkiem myszy lub przy krawędzi listy.</span></div>
    <div className="sync-notices">
      {p.undoMessage && <div className="notice" role="status">{p.undoMessage}<button onClick={p.onUndo}>Cofnij</button></div>}
      {(p.blocked || !["Zapisano w chmurze", "Zapisywanie…", "Oczekiwanie na zapis…", "Ponawianie zapisu…", "Znaleziono niezapisaną kopię lokalną."].includes(p.status)) && <div className="notice" role="status">{p.status}{p.conflict ? <button onClick={() => window.location.reload()}>Odśwież stronę</button> : p.blocked && <button onClick={p.onRetry}>Ponów zapis</button>}</div>}
      {p.recovery && <div className="notice">Znaleziono niezapisaną lokalną kopię. Przywrócenie zastąpi aktualny stan z chmury. <button onClick={p.onRecover}>Przywróć kopię</button><button onClick={p.onDiscard}>Odrzuć</button></div>}
    </div>
    {view === "planner" ? <div className="workspace">
      <div className="days">
        <div className="days-scroll" ref={daysScroll} tabIndex={0} role="region" aria-label="Dni tygodnia">
        {data.days.map((day, index) => <section className={`panel day ${today === index ? "today" : ""} ${p.selectedDay === index ? "selected" : ""}`} key={dayNames[index]} aria-label={dayNames[index]} onClick={() => p.onSelectDay(index)}>
          <div className="day-head"><button className="day-title" aria-pressed={p.selectedDay === index}>{dayNames[index]}</button>{today === index && <span className="today-badge">dziś</span>}{goalModeSelect(index)}
            <div className="day-macros"><strong>{fmt(dayTotals[index].calories)}<small> kcal</small></strong><span className="protein">B {fmt(dayTotals[index].protein)}</span><span className="carbs">W {fmt(dayTotals[index].carbs)}</span><span className="fat">T {fmt(dayTotals[index].fat)}</span></div></div>
          <div className="slots">{slots.map(slot => {
            const meals = day.meals.filter(meal => meal.slot === slot.key);
            const key = `${index}:${slot.key}`;
            const addLabel = `Dodaj posiłek: ${dayNames[index]}, ${slot.label}`;
            return <div key={slot.key} data-drop-zone={index} data-drop-slot={slot.key} className={`slot ${hover === key ? "hovered" : ""}`}>
              <div className="slot-heading"><span>{slot.label}</span><span>{meals.length > 0 && `${fmt(totals(meals).calories)} kcal`}</span></div>
              {meals.map(meal => <div key={meal.id} data-drop-before={meal.id}>{chip(meal, index)}</div>)}
              {meals.length > 0 && <button className="icon-btn slot-add" aria-label={addLabel} title="Dodaj posiłek" onClick={() => setAdding({ day: index, slot: slot.key })}><Icon name="plus" /></button>}
              {!meals.length && <button className="slot-empty" aria-label={addLabel} onClick={() => setAdding({ day: index, slot: slot.key })}><Icon name="plus" /> Dodaj</button>}
            </div>;
          })}</div>
        </section>)}
        </div>
        <section className="panel week-summary"><div className="panel-title"><h2>Podsumowanie tygodnia</h2><span>średnia z dni z posiłkami: {active.length} z 7</span></div><div className="summary-grid">{fields.map(f => <div className="summary-card" key={f.key}><span>Średnio: {f.label.toLowerCase()}</span><strong className={f.color}>{active.length ? Math.round(week[f.key] / active.length) : 0} <small>{f.unit}</small></strong><span>suma tygodnia: {fmt(week[f.key])} {f.unit}</span></div>)}</div>
          <details className="day-settings"><summary>Typy aktywności i podsumowanie dnia</summary><p>Typ aktywności nie zmienia celu. Wybór szablonu przy dniu ustawia również jego typ aktywności.</p><div className="day-settings-grid">{data.days.map((day, i) => <label key={dayNames[i]}>{dayNames[i]}<select value={day.type} onChange={e => { const next = structuredClone(data); next.days[i].type = e.target.value === "training" ? "training" : "rest"; p.onChange(next); }}><option value="training">Treningowy</option><option value="rest">Odpoczynek</option></select></label>)}</div><p>{dayNames[p.selectedDay]}: {fmt(dayTotals[p.selectedDay].calories)} kcal · B {fmt(dayTotals[p.selectedDay].protein)} · W {fmt(dayTotals[p.selectedDay].carbs)} · T {fmt(dayTotals[p.selectedDay].fat)}</p>{(["training", "rest"] as const).map(type => { const days = data.days.filter(day => day.type === type && day.meals.length); return <p key={type}>{type === "training" ? "Dni treningowe" : "Dni odpoczynku"}: {days.length ? `${fmt(totals(days.flatMap(day => day.meals)).calories / days.length)} kcal średnio` : "brak danych"}</p>; })}</details>
        </section>
      </div>
      <div className="center-column">
        <section className="panel chart-panel"><div className="panel-title"><h2>Kalorie dzień po dniu</h2><span>podział na makro</span></div>
          <div className="chart" aria-label="Kalorie według dni tygodnia"><div className="chart-goal" aria-hidden="true" style={{ bottom: `calc(26px + ${100 * selectedGoals.calories / maxChart}% - ${70 * selectedGoals.calories / maxChart}px)` }} /><div className="chart-columns">{dayTotals.map((t, i) => {
            const [protein, carbs, fat] = macroShares(t);
            const hasMacros = t.protein + t.carbs + t.fat > 0;
            const ratio = t.calories / maxChart;
            const macroDescription = hasMacros ? `Białko ${fmt(t.protein)} g (${Math.round(protein)}%), węglowodany ${fmt(t.carbs)} g (${Math.round(carbs)}%), tłuszcze ${fmt(t.fat)} g (${Math.round(fat)}%)` : "Brak danych o makroskładnikach";
            return <button key={dayNames[i]} onClick={() => p.onSelectDay(i)} aria-label={`${dayNames[i]}: ${fmt(t.calories)} kcal. ${macroDescription}`} aria-pressed={p.selectedDay === i}>
              <span className="chart-tooltip" aria-hidden="true"><strong>{dayNames[i]} · {fmt(t.calories)} kcal</strong>{hasMacros ? <span><b><i className="bg-protein" />Białko {fmt(t.protein)} g · {Math.round(protein)}%</b><b><i className="bg-carbs" />Węgle {fmt(t.carbs)} g · {Math.round(carbs)}%</b><b><i className="bg-fat" />Tłuszcze {fmt(t.fat)} g · {Math.round(fat)}%</b></span> : <span>Brak danych o makroskładnikach</span>}<small>Procent kalorii z makroskładników</small></span>
              <span className="bar-label">{data.days[i].meals.length ? fmt(t.calories) : "—"}</span><span className="bar-stack" style={{ height: `calc(${100 * ratio}% - ${70 * ratio}px)` }}>{hasMacros ? ([{ key: "fat", share: fat }, { key: "carbs", share: carbs }, { key: "protein", share: protein }] as const).map(({ key, share }) => {
                const value = String(fmt(t[key]));
                return <i key={key} className={`bar-segment bar-${key}`} style={{ height: `${share}%` }}>{t[key] > 0 && value.length <= 5 && <span className={`bar-value ${value.length > 4 ? "long" : ""}`} aria-hidden="true">{value}</span>}</i>;
              }) : <i className="bar-neutral" style={{ height: "100%" }} />}</span><span className={today === i ? "calories" : ""}>{shortDays[i]}</span>
            </button>;
          })}</div></div>
          <p className="chart-hint">Wybierz słupek, aby zobaczyć makroskładniki.</p>
          <div className="chart-legend"><span><i className="bg-protein" />białko (g)</span><span><i className="bg-carbs" />węgle (g)</span><span><i className="bg-fat" />tłuszcze (g)</span><span><i className="goal-line" />cel: {dayNames[p.selectedDay]} · {fmt(selectedGoals.calories)} kcal</span></div>
        </section>
        <section className="panel goals-panel"><div className="panel-title"><h2>Cele dnia</h2><span>{dayNames[p.selectedDay]}</span></div>
          <div className="goal-day-type"><label>Cel dnia {goalModeSelect(p.selectedDay)}</label><span>{selectedMode === "custom" ? "Własny cel tego dnia" : "Edytujesz wspólny szablon dla wszystkich przypisanych dni"}</span></div>
          {fields.map(f => {
            const goal = selectedGoals[f.key];
            const { percent, difference } = goalProgress(selectedTotals[f.key], goal);
            const amount = fmt(Math.abs(difference)) || "< 0.1";
            return <div className="goal-row" key={f.key}><div><label htmlFor={`goal-${f.key}`}>{f.label}</label><span>razem <b>{fmt(selectedTotals[f.key])}</b> /</span><input id={`goal-${f.key}`} type="number" min="0" max="100000" step="any" value={goal} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 100000) p.onChange(updateDayGoal(goalData, p.selectedDay, f.key, n)); }} /><span>{f.unit}</span><strong className={f.color}>{percent === null ? "—" : `${percent}%`}</strong></div><div className="progress"><i className={`bg-${f.color}`} style={{ width: `${Math.min(100, percent ?? 0)}%` }} /></div><div className="goal-remaining">{percent === null ? "Cel nieustalony" : difference > 0 ? `Brakuje ${amount} ${f.unit}` : difference < 0 ? `Przekroczono o ${amount} ${f.unit}` : "Cel osiągnięty"}</div></div>;
          })}
          <div className="split"><b>Podział kalorii wybranego dnia</b><div className="split-bar">{shares.map((share, i) => <i key={i} className={["bg-protein", "bg-carbs", "bg-fat"][i]} style={{ width: `${share}%` }} />)}</div><div><span className="protein">B {Math.round(shares[0])}%</span><span className="carbs">W {Math.round(shares[1])}%</span><span className="fat">T {Math.round(shares[2])}%</span><span>(4·B + 4·W + 9·T kcal)</span></div></div>
          <details className="goal-templates"><summary>Szablony celów treningowych i nietreningowych</summary>
            <p>Zmiana szablonu aktualizuje wszystkie dni, w których został wybrany. Cele niestandardowe pozostają bez zmian.</p>
            {(["training", "rest"] as const).map(type => { const label = type === "training" ? "treningowych" : "nietreningowych"; return <div className="goal-template" key={type}>
              <b>Cel dla dni {label}</b>
              <div className="goal-template-fields">{fields.map(f => <label key={f.key}>{f.label} ({f.unit})<input type="number" min="0" max="100000" step="any" value={goalTemplates[type][f.key]} onChange={event => { const n = Number(event.target.value); if (Number.isFinite(n) && n >= 0 && n <= 100000) p.onChange({ ...data, goalTemplates: { ...goalTemplates, [type]: { ...goalTemplates[type], [f.key]: n } } }); }} /></label>)}</div>
            </div>; })}
          </details>
        </section>
      </div>
      <div className="right-column">
        <section className={`panel bench ${hover === "bench" ? "hovered" : ""}`} data-drop-zone="bench" aria-label="Do rozplanowania">
          <div className="panel-title"><h2>Do rozplanowania</h2><span className="count">{data.bench.length}</span><button className="primary add-meal" onClick={() => setView("meals")}><Icon name="plus" /> Nowy posiłek</button></div>
          <p>Posiłki tutaj nie są jeszcze przypisane do dnia i nie liczą się do podsumowań.</p>
          <div className="bench-grid">{data.bench.map(meal => <div key={meal.id} data-drop-before={meal.id}>{chip(meal, "bench")}</div>)}</div>
          {!data.bench.length && <div className="empty-bench">{data.days.every(day => day.meals.length === 0)
            ? <><strong>Zacznij od pierwszego posiłku</strong><span>Utwórz posiłek, a potem przeciągnij go do wybranego dnia i pory albo kliknij „Dodaj” przy dniu.</span><button className="primary" onClick={() => setView("meals")}>Utwórz pierwszy posiłek</button></>
            : <span>Brak posiłków do rozplanowania. Przeciągnij tu posiłek z dnia, aby go odłożyć.</span>}</div>}
        </section>
        <WeightTracker history={data.weightHistory} goal={data.weightGoal} onChange={weightHistory => p.onChange({ ...data, weightHistory })} onGoalChange={weightGoal => p.onChange({ ...data, weightGoal })} />
      </div>
    </div> : <div className="meals-view">
      <MealForm key={formKey} inline knownIngredients={knownIngredients(data)} onCancel={() => setView("planner")} onSave={meal => { const error = p.onSaveMeal("bench", meal); if (error) return error; setFormKey(key => key + 1); }} />
      <section className="panel all-meals"><div className="panel-title"><h2>Wszystkie posiłki</h2><span>{visibleMealGroups.length === mealGroups.length ? mealGroups.length : `${visibleMealGroups.length} z ${mealGroups.length}`} {plural(mealGroups.length, "pozycja", "pozycje", "pozycji")} · nowe trafiają do rozplanowania</span></div>
        <div className="meal-search-controls">
          <label className="meal-search">Szukaj po nazwie, notatce lub składniku<input type="search" value={mealSearch} onChange={event => setMealSearch(event.target.value)} placeholder="np. kurczak" /></label>
          <label className="favorite-filter"><input type="checkbox" checked={favoritesOnly} onChange={event => setFavoritesOnly(event.target.checked)} /> Tylko ulubione</label>
        </div>
        <div className="table-scroll"><table><thead><tr><th>Nazwa</th><th>Typ</th><th>kcal</th><th className="protein">B</th><th className="carbs">W</th><th className="fat">T</th><th>Gdzie</th><th>Akcje</th></tr></thead><tbody>{visibleMealGroups.length ? visibleMealGroups.map(group => {
          const { meal, location } = group[0];
          const pendingMeal = group.find(entry => p.pendingMeals.has(entry.meal.id))?.meal ?? meal;
          const locationName = (where: Location) => where === "bench" ? "Do rozplanowania" : dayNames[where];
          const favorite = group.some(entry => entry.meal.favorite);
          const favoriteTargets = group.map(entry => ({ location: entry.location, id: entry.meal.id }));
          const actions = (entry: typeof group[number], label: string) => <><button className="icon-btn" aria-label={`Edytuj ${meal.name}: ${label}`} title="Edytuj" onClick={() => p.onEdit(entry)}><Icon name="edit" /></button> <button className="icon-btn" aria-label={`Usuń ${meal.name}: ${label}`} title="Usuń" onClick={() => p.onRemove(entry.location, entry.meal.id)}><Icon name="trash" /></button></>;
          return <tr key={mealGroupKey(meal)}>
            <td><div className="meal-table-name"><button type="button" className={`favorite-toggle${favorite ? " is-favorite" : ""}`} aria-label={`${favorite ? "Usuń" : "Dodaj"} ${meal.name} ${favorite ? "z" : "do"} ulubionych`} aria-pressed={favorite} title={favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"} onClick={() => p.onToggleFavorite(favoriteTargets, !favorite)}><Icon name="star" /></button><div className="meal-name-row">{meal.name}{mealIndicator(pendingMeal)}</div></div></td><td>{slotName(meal.slot)}</td><td className="calories">{fmt(meal.calories)}</td><td className="protein">{fmt(meal.protein)}</td><td className="carbs">{fmt(meal.carbs)}</td><td className="fat">{fmt(meal.fat)}</td>
            <td>{group.length === 1 ? locationName(location) : <details className="meal-copies"><summary>{group.length} {plural(group.length, "kopia", "kopie", "kopii")}</summary><ul>{group.map((entry, index) => {
              const label = `${locationName(entry.location)} · ${index + 1}`;
              return <li key={`${entry.location}:${entry.meal.id}`}><div><b>{label}</b>{entry.meal.note && <small>{entry.meal.note}</small>}{!!entry.meal.ingredients?.length && <small>Składniki: {entry.meal.ingredients.map(item => item.name).join(", ")}</small>}</div><span>{actions(entry, label)}</span></li>;
            })}</ul></details>}</td><td>{group.length === 1 ? actions(group[0], locationName(location)) : <><button className="edit-all-copies" onClick={() => p.onEdit({ location, meal, allCopies: true })}>Edytuj wszystkie ({group.length})</button><span className="copies-hint">Pojedynczo: rozwiń kopie</span></>}</td>
          </tr>;
        }) : <tr><td className="empty-meal-results" colSpan={8}>{mealGroups.length ? "Nie znaleziono posiłków. Zmień wyszukiwanie lub wyłącz filtr ulubionych." : "Brak posiłków. Utwórz pierwszy w formularzu obok."}</td></tr>}</tbody></table></div><button onClick={() => setView("planner")}>← Wróć do planera</button>
      </section>
    </div>}
    {dragVisual && <div ref={dragGhost} className="meal-drag-preview" style={{ left: dragVisual.x, top: dragVisual.y }} aria-hidden="true">{dragVisual.name}</div>}
    {adding && <AddMealDialog data={data} day={adding.day} slot={adding.slot} onClose={() => setAdding(null)}
      onPick={source => { p.onPlace(source, adding.day, adding.slot); setAdding(null); }}
      onNew={() => { p.onEdit({ location: adding.day, slot: adding.slot }); setAdding(null); }} />}
    {p.editing && <MealForm meal={p.editing.meal} initialSlot={p.editing.slot} knownIngredients={knownIngredients(data)}
      submitLabel={typeof p.editing.location === "number" ? `Dodaj: ${dayNames[p.editing.location]}` : undefined}
      copiesCount={p.editing.copies?.length ?? 1} defaultAllCopies={p.editing.allCopies} onCancel={() => p.onEdit(null)} onSave={(meal, allCopies) => {
        if (allCopies && (!p.editing?.copies || p.editing.copies.length < 2)) return "Grupa kopii zmieniła się. Zamknij formularz i wybierz posiłek ponownie.";
        return p.onSaveMeal(p.editing!.location, meal, p.editing!.meal, allCopies ? p.editing?.copies : undefined);
      }} />}
  </main>;
}
