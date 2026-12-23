"use client";

import { createAuthClient } from "@neondatabase/auth/next";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { emptyPlanner, formatIngredientValue, groupMeals, ingredientFromDraft, ingredientSchema, mealSchema, placeMeal, plannerSchema, prepareIngredientDraft, slots, totals, updateMealCopies, type Ingredient, type IngredientDraft, type Meal, type MealCopyTarget, type MealRef, type PlannerData, type Slot } from "@/lib/planner";
import { clearSavedMeals, markMealsPending } from "@/lib/pending-meals";
import { Dashboard } from "./planner-dashboard";

const client = createAuthClient();
type Location = number | "bench";
type Editing = { location: Location; meal?: Meal; slot?: Slot; allCopies?: boolean; copies?: MealCopyTarget[] };

export function Planner({ userId, email }: { userId: string; email: string }) {
  const [data, setData] = useState<PlannerData | null>(null);
  const [conflict, setConflict] = useState(false);
  const [undo, setUndo] = useState<{ message: string; snapshot: PlannerData } | null>(null);
  const [selectedDay, setSelectedDay] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [status, setStatus] = useState("Wczytywanie danych…");
  const [recovery, setRecovery] = useState<PlannerData | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [pendingMeals, setPendingMeals] = useState<ReadonlyMap<string, number>>(() => new Map());
  const revision = useRef(0);
  const editVersion = useRef(0);
  const dirty = useRef(false);
  const saving = useRef(false);
  const latest = useRef<PlannerData | null>(null);
  const backupKey = `macro-bench:${userId}:pending`;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/planner", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        const parsed = plannerSchema.parse(result.data);
        if (!active) return;
        revision.current = result.revision;
        latest.current = parsed;
        setData(parsed);
        const saved = localStorage.getItem(backupKey);
        if (saved) {
          try {
            const backup = plannerSchema.safeParse(JSON.parse(saved));
            if (backup.success) { setRecovery(backup.data); setStatus("Znaleziono niezapisaną kopię lokalną."); }
            else setStatus("Nie można odczytać lokalnej kopii. Dane z bazy są bezpieczne.");
          } catch { setStatus("Nie można odczytać lokalnej kopii. Dane z bazy są bezpieczne."); }
        } else setStatus("Zapisano w chmurze");
      } catch (error) {
        if (active) setStatus(error instanceof Error ? error.message : "Nie udało się wczytać danych.");
      }
    }
    void load();
    return () => { active = false; };
  }, [backupKey]);

  const save = useCallback(async () => {
    if (saving.current || !dirty.current || !latest.current || blocked || recovery) return;
    saving.current = true;
    const snapshot = latest.current;
    const snapshotVersion = editVersion.current;
    setStatus("Zapisywanie…");
    try {
      const response = await fetch("/api/planner", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: snapshot, revision: revision.current }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) { setBlocked(true); setConflict(true); }
        throw new Error(result.error);
      }
      revision.current = result.revision;
      setPendingMeals(pending => clearSavedMeals(pending, snapshotVersion));
      if (latest.current === snapshot) {
        dirty.current = false;
        localStorage.removeItem(backupKey);
        setStatus("Zapisano w chmurze");
      } else setStatus("Oczekiwanie na zapis…");
    } catch (error) {
      setBlocked(true);
      setStatus(error instanceof Error ? error.message : "Błąd zapisu. Kopia pozostaje w przeglądarce.");
    } finally { saving.current = false; }
  }, [backupKey, blocked, recovery]);

  useEffect(() => {
    if (!data || !dirty.current || blocked || recovery) return;
    const timer = setTimeout(() => { void save(); }, 600);
    return () => clearTimeout(timer);
  }, [data, status, save, blocked, recovery]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(timer);
  }, [undo]);

  function change(next: PlannerData, mealIds: readonly string[] = []) {
    // Any newer edit makes the undo snapshot stale.
    setUndo(null);
    const normalized = next.ingredientFormatVersion && next.dailyGoals && next.goalTemplates && next.goalModes && next.weightGoal !== undefined
      && next.bench.every(meal => meal.ingredients && typeof meal.favorite === "boolean")
      && next.days.every(day => day.meals.every(meal => meal.ingredients && typeof meal.favorite === "boolean"))
      ? next : plannerSchema.parse(next);
    const version = ++editVersion.current;
    if (mealIds.length) setPendingMeals(pending => markMealsPending(pending, mealIds, version));
    latest.current = normalized;
    dirty.current = true;
    setData(normalized);
    if (!blocked && !recovery) setStatus(current => current === "Zapisano w chmurze" ? "Oczekiwanie na zapis…" : current);
    try { localStorage.setItem(backupKey, JSON.stringify(normalized)); }
    catch { setStatus("Nie udało się zapisać kopii w przeglądarce. Nie zamykaj strony przed zapisem w chmurze."); }
  }
  function list(location: Location) {
    return location === "bench" ? data!.bench : data!.days[location].meals;
  }
  function replaceList(draft: PlannerData, location: Location, meals: Meal[]) {
    if (location === "bench") draft.bench = meals;
    else draft.days[location].meals = meals;
  }
  function move(item: MealRef, target: Location, slot?: Slot, before?: string) {
    const current = latest.current;
    if (!current || (item.location === target && item.id === before)) return;
    const next = structuredClone(current);
    const from = item.location === "bench" ? next.bench : next.days[item.location].meals;
    const index = from.findIndex(m => m.id === item.id);
    if (index < 0) return;
    const [meal] = from.splice(index, 1);
    if (slot) meal.slot = slot;
    const to = target === "bench" ? next.bench : next.days[target].meals;
    const targetIndex = before ? to.findIndex(m => m.id === before) : -1;
    to.splice(targetIndex < 0 ? to.length : targetIndex, 0, meal);
    change(next, [meal.id]);
  }
  function remove(location: Location, id: string) {
    const current = latest.current;
    if (!current) return;
    const next = structuredClone(current);
    const meals = location === "bench" ? next.bench : next.days[location].meals;
    const removed = meals.find(m => m.id === id);
    if (!removed) return;
    replaceList(next, location, meals.filter(m => m.id !== id));
    change(next);
    setUndo({ message: `Usunięto: ${removed.name}`, snapshot: current });
  }
  function reset() {
    const current = latest.current;
    if (!current || !window.confirm("Usunąć wszystkie posiłki i przywrócić domyślne cele? Historia i cel wagi zostaną zachowane.")) return;
    change({ ...emptyPlanner(), theme: current.theme, weightHistory: current.weightHistory, weightGoal: current.weightGoal });
    setUndo({ message: "Planer wyzerowany", snapshot: current });
  }
  function place(source: MealRef, day: number, slot: Slot) {
    const current = latest.current;
    if (!current) return;
    const id = crypto.randomUUID();
    const next = placeMeal(current, source, day, slot, id);
    if (!next) { setStatus("Nie można dodać posiłku do tego dnia."); return; }
    change(next, [source.location === "bench" ? source.id : id]);
  }
  function duplicate(location: Location, meal: Meal) {
    if (!data) return;
    if (list(location).length >= 200) { setStatus("Nie można powielić posiłku: osiągnięto limit 200 pozycji."); return; }
    const next = structuredClone(data);
    const copy = { ...meal, id: crypto.randomUUID() };
    replaceList(next, location, [...list(location), copy]);
    change(next, [copy.id]);
  }
  function openEditing(value: Editing | null) {
    if (!value?.meal || !latest.current) { setEditing(value); return; }
    const entries = [
      ...latest.current.bench.map(meal => ({ location: "bench" as const, meal })),
      ...latest.current.days.flatMap((day, location) => day.meals.map(meal => ({ location, meal }))),
    ];
    const group = groupMeals(entries).find(items => items.some(item => item.location === value.location && item.meal.id === value.meal?.id));
    setEditing({ ...value, copies: group && structuredClone(group) });
  }
  function saveMeal(location: Location, meal: Meal, original?: Meal, copies?: readonly MealCopyTarget[]) {
    if (!data) return "Nie można zapisać posiłku: dane nie zostały wczytane.";
    if (copies) {
      const updated = updateMealCopies(latest.current ?? data, copies, meal);
      if (!updated) return "Nie można zapisać wszystkich kopii: niektóre pozycje zmieniły się lub nie są jednoznaczne.";
      change(updated, copies.map(copy => copy.meal.id));
      setEditing(null);
      return;
    }
    if (!original && list(location).length >= 200) return "Nie można dodać posiłku: osiągnięto limit 200 pozycji.";
    const next = structuredClone(data);
    replaceList(next, location, original ? list(location).map(m => m.id === original.id ? meal : m) : [...list(location), meal]);
    change(next, [meal.id]); setEditing(null);
  }
  function setFavorite(entries: readonly MealRef[], favorite: boolean) {
    const current = latest.current;
    if (!current) return;
    const next = structuredClone(current);
    let changed = false;
    for (const { location, id } of entries) {
      const meals = location === "bench" ? next.bench : next.days[location]?.meals;
      const meal = meals?.find(item => item.id === id);
      if (meal && meal.favorite !== favorite) {
        meal.favorite = favorite;
        changed = true;
      }
    }
    if (changed) change(next);
  }
  function importFile(file: File) {
    void file.text().then(text => {
      const parsed = plannerSchema.safeParse(JSON.parse(text));
      if (!parsed.success) throw new Error("Nieprawidłowy format pliku.");
      if (window.confirm("Zastąpić bieżący planer i historię wagi danymi z pliku?")) change(parsed.data);
    }).catch(() => setStatus("Nie udało się zaimportować pliku. Sprawdź jego format."));
  }
  function exportFile() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "macrolytics.json"; anchor.click(); URL.revokeObjectURL(url);
  }
  async function logout() {
    if (dirty.current && !window.confirm("Zmiany nie zostały zapisane w chmurze. Wylogować się?")) return;
    const result = await client.signOut();
    if (result.error) setStatus(result.error.message || "Nie udało się wylogować.");
    else window.location.reload();
  }
  if (!data) return <main className="setup"><h1>Macrolytics</h1><p role="status">{status}</p></main>;
  return <Dashboard MealForm={MealForm} data={data} email={email} status={status} blocked={blocked} conflict={conflict} recovery={recovery} selectedDay={selectedDay} pendingMeals={pendingMeals}
    editing={editing} undoMessage={undo?.message ?? null}
    onChange={change} onSelectDay={setSelectedDay} onEdit={openEditing}
    onMove={move} onPlace={place} onRemove={remove} onDuplicate={duplicate} onSaveMeal={saveMeal} onToggleFavorite={setFavorite}
    onUndo={() => { if (undo) change(undo.snapshot); }} onReset={reset}
    onRetry={() => { setBlocked(false); setStatus("Ponawianie zapisu…"); }}
    onRecover={() => { if (recovery && window.confirm("Zastąpić dane z chmury lokalną kopią?")) { setRecovery(null); change(recovery); } }}
    onDiscard={() => { if (window.confirm("Odrzucić lokalną kopię?")) { localStorage.removeItem(backupKey); setRecovery(null); setStatus("Zapisano w chmurze"); } }}
    onImport={importFile} onExport={exportFile} onLogout={() => void logout()} />;
}

const emptyIngredient = (): IngredientDraft => ({ name: "", protein: "", carbs: "", fat: "", calories: "", grams: "100", legacy: false });
const ingredientFields = [["protein", "Białko (g)"], ["carbs", "Węgle (g)"], ["fat", "Tłuszcze (g)"], ["calories", "Kalorie (kcal)"]] as const;
const displayValue = (value: number) => Math.round(value * 10) / 10;

function IngredientValueInput({ value, onChange, required = false }: { value: string; onChange: (value: string) => void; required?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  return <input type="number" min="0" max="100000" step="any" placeholder="0" required={required}
    value={editing ? input : formatIngredientValue(value)}
    onFocus={() => { setInput(formatIngredientValue(value)); setEditing(true); }}
    onChange={event => { setInput(event.target.value); onChange(event.target.value); }}
    onBlur={() => setEditing(false)} />;
}

export function MealForm({ meal, onCancel, onSave, inline = false, copiesCount = 1, defaultAllCopies = false, initialSlot, submitLabel, knownIngredients = [] }: { meal?: Meal; onCancel: () => void; onSave: (meal: Meal, allCopies?: boolean) => string | void; inline?: boolean; copiesCount?: number; defaultAllCopies?: boolean; initialSlot?: Slot; submitLabel?: string; knownIngredients?: readonly Ingredient[] }) {
  const [error, setError] = useState("");
  const [allCopies, setAllCopies] = useState(defaultAllCopies);
  const [slot, setSlot] = useState<Slot>(meal?.slot ?? initialSlot ?? "breakfast");
  const [macros, setMacros] = useState({ protein: meal?.protein ?? 0, carbs: meal?.carbs ?? 0, fat: meal?.fat ?? 0 });
  const [useIngredients, setUseIngredients] = useState(!!meal?.ingredients?.length);
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(() => meal?.ingredients?.length ? meal.ingredients.map(item => {
    const values = item.per100 ?? item;
    return { name: item.name, protein: String(values.protein), carbs: String(values.carbs), fat: String(values.fat), calories: String(values.calories), grams: item.grams === undefined ? "" : String(item.grams), legacy: !item.per100 };
  }) : [emptyIngredient()]);
  const ingredientValues = ingredients.map(ingredientFromDraft);
  const ingredientListId = useId();
  const ingredientTotals = totals(ingredientValues);

  function changeIngredient(index: number, field: "name" | "protein" | "carbs" | "fat" | "calories" | "grams", value: string) {
    // Picking a remembered name fills its per-100 g values, but never overwrites typed ones.
    const known = field === "name" ? knownIngredients.find(item => item.name.toLocaleLowerCase("pl-PL") === value.trim().toLocaleLowerCase("pl-PL")) : undefined;
    setIngredients(current => current.map((item, i) => {
      if (i !== index) return item;
      const next = { ...item, [field]: value };
      if (!known?.per100 || item.legacy || [item.protein, item.carbs, item.fat, item.calories].some(entry => entry !== "")) return next;
      return { ...next, protein: String(known.per100.protein), carbs: String(known.per100.carbs), fat: String(known.per100.fat), calories: String(known.per100.calories) };
    }));
  }

  function convertIngredient(index: number) {
    const result = prepareIngredientDraft(ingredients[index]);
    if (!result.draft) { setError(result.error); return; }
    const draft = result.draft;
    setIngredients(current => current.map((entry, i) => i === index ? draft : entry));
    setError("");
  }

  function submit(form: FormData) {
    const protein = Number(form.get("protein") || 0), carbs = Number(form.get("carbs") || 0), fat = Number(form.get("fat") || 0);
    const calories = Number(form.get("calories") || 0);
    const values: ReturnType<typeof ingredientFromDraft>[] = [];
    if (useIngredients) for (const item of ingredients) {
      if (item.manual100 && [item.protein, item.carbs, item.fat].some(value => value.trim() === "")) {
        setError("Podaj białko, węglowodany i tłuszcze na 100 g; wpisz 0, jeśli składnik ich nie zawiera."); return;
      }
      const prepared = prepareIngredientDraft(item);
      if (!prepared.draft) { setError(prepared.error); return; }
      values.push(ingredientFromDraft(prepared.draft));
    }
    if (useIngredients && !values.every(item => ingredientSchema.safeParse(item).success)) { setError("Sprawdź nazwy, gramatury i wartości składników. Gramatura musi być większa od zera; liczby nie mogą przekraczać 100 000."); return; }
    const result = mealSchema.safeParse({
      id: meal?.id ?? crypto.randomUUID(), name: form.get("name"), note: form.get("note"), slot, favorite: meal?.favorite ?? false,
      ...(useIngredients ? totals(values) : { protein, carbs, fat, calories: calories || Math.round(4 * protein + 4 * carbs + 9 * fat) }),
      ingredients: values,
    });
    if (!result.success) { setError("Sprawdź nazwę i wartości posiłku. Każda suma musi być nieujemna i nie większa niż 100 000."); return; }
    const saveError = onSave(result.data, allCopies);
    if (saveError) setError(saveError);
  }
  const form = <section className={inline ? "panel meal-form" : "modal"} role={inline ? undefined : "dialog"} aria-modal={inline ? undefined : true} aria-labelledby="modal-title">
    <div className="section-heading"><h2 id="modal-title">{meal ? "Edytuj posiłek" : "Nowy posiłek"}</h2>{!inline && <button onClick={onCancel} aria-label="Zamknij">×</button>}</div>
    <form onSubmit={event => { event.preventDefault(); submit(new FormData(event.currentTarget)); }} className="form"><label>Nazwa<input name="name" required maxLength={120} placeholder="np. Ryż z kurczakiem" defaultValue={meal?.name} /></label>
      <label>Porcja / notatka<input name="note" maxLength={200} defaultValue={meal?.note ?? ""} /></label>
      <div><span className="form-label">Typ posiłku</span><div className="slot-pills">{slots.map(s => <button key={s.key} type="button" aria-pressed={slot === s.key} onClick={() => setSlot(s.key)}>{s.label}</button>)}</div></div>
      <label className="ingredient-toggle"><input type="checkbox" checked={useIngredients} onChange={e => setUseIngredients(e.target.checked)} /> Sumuj posiłek ze składników</label>
      <div hidden={useIngredients}>
        <div className="form-grid">{ingredientFields.map(([name, label]) => <label key={name} className={name}>{label}<input type="number" min="0" max="100000" step="any" name={name} disabled={useIngredients} placeholder={name === "calories" ? String(Math.round(4 * macros.protein + 4 * macros.carbs + 9 * macros.fat)) : "0"} defaultValue={meal?.[name] ?? ""} onChange={e => { if (name !== "calories") setMacros({ ...macros, [name]: Number(e.target.value) || 0 }); }} /></label>)}</div>
        <p>Puste kalorie lub 0 = liczone z makro: <b>{Math.round(4 * macros.protein + 4 * macros.carbs + 9 * macros.fat)} kcal</b> (4·B + 4·W + 9·T).</p>
        {!!meal?.ingredients?.length && <p>Zapis w trybie ręcznym usunie składniki {allCopies ? "ze wszystkich wybranych kopii" : "z tej kopii posiłku"}.</p>}
      </div>
      {useIngredients && <div className="ingredients">
        <p>Podaj gramaturę porcji i poprawne wartości na 100 g. Zmiana gramatury przelicza porcję z tych wartości. Puste kalorie lub 0 są liczone z makro na 100 g. Wartości w polach są wyświetlane z zaokrągleniem, ale obliczenia zachowują pełną dokładność.</p>
        <datalist id={ingredientListId}>{knownIngredients.map(item => <option key={item.name} value={item.name} />)}</datalist>
        {ingredients.map((item, index) => <fieldset className="ingredient" key={index}>
          <legend>Składnik {index + 1}</legend>
          <label>Nazwa<input required maxLength={120} list={ingredientListId} value={item.name} onChange={e => changeIngredient(index, "name", e.target.value)} placeholder="np. ryż" /></label>
          {item.legacy && <p>Nie zapisano gramatury wcześniejszej porcji ani wartości na 100 g. Podaj wagę wcześniejszej porcji (nie nową wagę), aby je obliczyć. Potem możesz zmienić gramaturę porcji.</p>}
          <label>{item.legacy ? "Gramatura wcześniejszej porcji (g)" : "Gramatura porcji (g)"}<input type="number" min="0" max="100000" step="any" required={!item.legacy} value={item.grams} onChange={e => changeIngredient(index, "grams", e.target.value)} onBlur={() => { if (item.legacy && item.grams !== "") convertIngredient(index); }} placeholder="np. 250" /></label>
          {item.legacy && <button type="button" onClick={() => { setIngredients(current => current.map((entry, i) => i === index ? { ...entry, grams: "", protein: "", carbs: "", fat: "", calories: "", legacy: false, manual100: true } : entry)); setError(""); }}>Nie znam poprzedniej wagi — wpisz wartości na 100 g</button>}
          <div className="ingredient-values-title">{item.legacy ? "Wartości zapisanej porcji" : "Wartości na 100 g"}</div>
          <div className="form-grid">{ingredientFields.map(([name, label]) => <label key={name} className={name}>{label}<IngredientValueInput value={item[name]} required={!!item.manual100 && name !== "calories"} onChange={value => changeIngredient(index, name, value)} /></label>)}</div>
          {!item.legacy && Number(item.grams) > 0 && <p>Porcja: {displayValue(ingredientValues[index].calories)} kcal · B {displayValue(ingredientValues[index].protein)} g · W {displayValue(ingredientValues[index].carbs)} g · T {displayValue(ingredientValues[index].fat)} g</p>}
          {ingredients.length > 1 && <button type="button" onClick={() => setIngredients(current => current.filter((_, i) => i !== index))}>Usuń składnik</button>}
        </fieldset>)}
        <button type="button" disabled={ingredients.length >= 50} onClick={() => setIngredients(current => [...current, emptyIngredient()])}>Dodaj składnik</button>
        <p className="ingredient-total"><b>Razem:</b> {displayValue(ingredientTotals.calories)} kcal · B {displayValue(ingredientTotals.protein)} g · W {displayValue(ingredientTotals.carbs)} g · T {displayValue(ingredientTotals.fat)} g</p>
      </div>}
      {copiesCount > 1 && <div className="copy-edit-option"><label className="ingredient-toggle"><input type="checkbox" checked={allCopies} onChange={e => setAllCopies(e.target.checked)} /> Zapisz we wszystkich kopiach ({copiesCount})</label><p>Kopie mają tę samą nazwę, typ i wartości odżywcze.</p>{allCopies && <p>Wszystkie kopie otrzymają te same wartości, typ, notatkę i składniki. Pozostaną w swoich dniach lub w sekcji „Do rozplanowania”.</p>}</div>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="modal-actions">{!inline && <button type="button" onClick={onCancel}>Anuluj</button>}<button className="primary">{meal ? "Zapisz posiłek" : submitLabel ?? "Dodaj do rozplanowania"}</button></div>
    </form></section>;
  return inline ? form : <div className="overlay">{form}</div>;
}
