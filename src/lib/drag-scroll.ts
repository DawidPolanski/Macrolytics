export function edgeScrollSpeed(y: number, top: number, bottom: number): number {
  const edge = Math.min(64, (bottom - top) / 2);
  if (edge <= 0 || y < top || y > bottom) return 0;
  if (y < top + edge) return -Math.max(120, 600 * (top + edge - y) / edge);
  if (y > bottom - edge) return Math.max(120, 600 * (y - (bottom - edge)) / edge);
  return 0;
}

export function startDaysAutoScroll(days: HTMLElement, options: { wheelAnywhere?: boolean; isActive?: () => boolean; onWheel?: () => void; onScroll?: () => void } = {}): () => void {
  let pointer: { x: number; y: number } | null = null;
  let frame: number | null = null;
  let lastTime: number | null = null;

  function stop() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    lastTime = null;
    pointer = null;
  }

  function scrollTarget(): Element | null {
    const root = document.scrollingElement;
    for (let element: HTMLElement | null = days; element && element !== root; element = element.parentElement) {
      const overflow = window.getComputedStyle(element).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && element.scrollHeight > element.clientHeight) return element;
    }
    return root;
  }

  function bounds(target: Element) {
    const rect = days.getBoundingClientRect();
    const targetRect = target === document.scrollingElement ? null : target.getBoundingClientRect();
    return {
      left: Math.max(0, rect.left, targetRect?.left ?? 0),
      right: Math.min(window.innerWidth, rect.right, targetRect?.right ?? window.innerWidth),
      top: Math.max(0, rect.top, targetRect?.top ?? 0),
      bottom: Math.min(window.innerHeight, rect.bottom, targetRect?.bottom ?? window.innerHeight),
    };
  }

  function step(time: number) {
    frame = null;
    if (!pointer) return;
    const target = scrollTarget();
    if (!target) return;
    const area = bounds(target);
    if (pointer.x < area.left || pointer.x > area.right) return;
    const speed = edgeScrollSpeed(pointer.y, area.top, area.bottom);
    if (!speed) return;
    const elapsed = lastTime === null ? 16 : Math.min(time - lastTime, 50);
    lastTime = time;
    const before = target.scrollTop;
    target.scrollTop += speed * elapsed / 1000;
    if (target.scrollTop !== before) { options.onScroll?.(); frame = window.requestAnimationFrame(step); }
  }

  function trackPointer(event: MouseEvent) {
    if (options.isActive && !options.isActive()) return;
    pointer = { x: event.clientX, y: event.clientY };
    if (frame === null) {
      lastTime = null;
      frame = window.requestAnimationFrame(step);
    }
  }

  function wheel(event: WheelEvent) {
    const target = scrollTarget();
    if (!target) return;
    if (!options.wheelAnywhere) {
      const { left, right, top, bottom } = bounds(target);
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) return;
    }
    const amount = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? target.clientHeight : 1);
    if (!amount) return;
    if (options.wheelAnywhere) { event.preventDefault(); options.onWheel?.(); }
    const before = target.scrollTop;
    target.scrollTop += amount;
    if (target.scrollTop !== before) { event.preventDefault(); options.onScroll?.(); }
  }

  function dragLeave(event: DragEvent) {
    if (!event.relatedTarget && (event.clientX <= 0 || event.clientY <= 0 || event.clientX >= window.innerWidth || event.clientY >= window.innerHeight)) stop();
  }

  document.addEventListener("dragover", trackPointer, true);
  document.addEventListener("pointermove", trackPointer, true);
  document.addEventListener("dragleave", dragLeave, true);
  document.addEventListener("drop", stop, true);
  document.addEventListener("dragend", stop, true);
  document.addEventListener("wheel", wheel, { capture: true, passive: false });
  window.addEventListener("blur", stop);
  return () => {
    stop();
    document.removeEventListener("dragover", trackPointer, true);
    document.removeEventListener("pointermove", trackPointer, true);
    document.removeEventListener("dragleave", dragLeave, true);
    document.removeEventListener("drop", stop, true);
    document.removeEventListener("dragend", stop, true);
    document.removeEventListener("wheel", wheel, true);
    window.removeEventListener("blur", stop);
  };
}
