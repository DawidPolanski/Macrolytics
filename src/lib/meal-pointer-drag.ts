type Point = { x: number; y: number };
type Handlers = {
  onStart: (point: Point) => void;
  onMove: (point: Point) => void;
  onDrop: (point: Point) => void;
  onFinish: (wasDragging: boolean) => void;
};

export function startMealPointerDrag(event: PointerEvent, element: HTMLElement, handlers: Handlers) {
  const start = { x: event.clientX, y: event.clientY };
  let point = start;
  let active = false;
  let finished = false;
  const pointerId = event.pointerId;

  function activate() {
    if (active || finished) return;
    active = true;
    element.setPointerCapture(pointerId);
    handlers.onStart(point);
    handlers.onMove(point);
  }
  function finish(drop: boolean) {
    if (finished) return;
    finished = true;
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerup", up, true);
    document.removeEventListener("pointercancel", cancelPointer, true);
    document.removeEventListener("keydown", keydown, true);
    window.removeEventListener("blur", cancel);
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
    if (active && drop) handlers.onDrop(point);
    handlers.onFinish(active);
  }
  function move(next: PointerEvent) {
    if (next.pointerId !== pointerId) return;
    point = { x: next.clientX, y: next.clientY };
    if (!active && Math.hypot(point.x - start.x, point.y - start.y) < 6) return;
    next.preventDefault();
    if (active) handlers.onMove(point);
    else activate();
  }
  function up(next: PointerEvent) {
    if (next.pointerId !== pointerId) return;
    point = { x: next.clientX, y: next.clientY };
    finish(true);
  }
  function cancelPointer(next: PointerEvent) {
    if (next.pointerId === pointerId) finish(false);
  }
  function keydown(next: KeyboardEvent) {
    if (next.key === "Escape" && active) { next.preventDefault(); finish(false); }
  }
  function cancel() { finish(false); }

  document.addEventListener("pointermove", move, true);
  document.addEventListener("pointerup", up, true);
  document.addEventListener("pointercancel", cancelPointer, true);
  document.addEventListener("keydown", keydown, true);
  window.addEventListener("blur", cancel);
  return { activate, cancel, isDragging: () => active && !finished, position: () => point };
}
