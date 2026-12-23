import assert from "node:assert/strict";
import test from "node:test";
import { edgeScrollSpeed, startDaysAutoScroll } from "../src/lib/drag-scroll.ts";
import { startMealPointerDrag } from "../src/lib/meal-pointer-drag.ts";

test("edge speed scrolls in the correct direction only within the visible list", () => {
  assert.equal(edgeScrollSpeed(50, 100, 300), 0);
  assert.equal(edgeScrollSpeed(200, 100, 300), 0);
  assert.ok(edgeScrollSpeed(105, 100, 300) < 0);
  assert.ok(edgeScrollSpeed(295, 100, 300) > 0);
  assert.equal(edgeScrollSpeed(301, 100, 300), 0);
  assert.equal(edgeScrollSpeed(100, 100, 100), 0);
});

function fakeBrowser({ innerScroll }) {
  const documentHandlers = new Map(), windowHandlers = new Map(), frames = new Map();
  function add(map, type, handler) {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(handler);
  }
  function remove(map, type, handler) {
    const handlers = map.get(type);
    handlers?.delete(handler);
    if (!handlers?.size) map.delete(type);
  }
  let nextFrame = 0;
  const rect = { left: 100, right: 400, top: 100, bottom: 300 };
  const root = { scrollTop: 0, scrollHeight: 2000, clientHeight: 600, parentElement: null };
  const days = {
    parentElement: root, scrollTop: 100, clientHeight: 200,
    scrollHeight: innerScroll ? 1000 : 200,
    getBoundingClientRect: () => rect,
  };
  const doc = {
    scrollingElement: root,
    addEventListener: (type, handler) => add(documentHandlers, type, handler),
    removeEventListener: (type, handler) => remove(documentHandlers, type, handler),
  };
  const win = {
    innerWidth: 800, innerHeight: 600,
    getComputedStyle: () => ({ overflowY: innerScroll ? "auto" : "visible" }),
    requestAnimationFrame: (fn) => { const id = ++nextFrame; frames.set(id, fn); return id; },
    cancelAnimationFrame: (id) => frames.delete(id),
    addEventListener: (type, handler) => add(windowHandlers, type, handler),
    removeEventListener: (type, handler) => remove(windowHandlers, type, handler),
  };
  return {
    days, root, doc, win, documentHandlers, windowHandlers, frames,
    emit(type, event = {}) { for (const handler of [...documentHandlers.get(type) ?? []]) handler(event); },
    tick(time) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(time)); },
  };
}

test("dragging scrolls the days container, supports wheel, and stops on drop and cleanup", () => {
  const browser = fakeBrowser({ innerScroll: true });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = browser.doc; globalThis.window = browser.win;
  try {
    const cleanup = startDaysAutoScroll(browser.days);
    browser.emit("dragover", { clientX: 200, clientY: 295 });
    browser.tick(16);
    const afterFirst = browser.days.scrollTop;
    browser.tick(32);
    assert.ok(afterFirst > 100 && browser.days.scrollTop > afterFirst);
    assert.equal(browser.root.scrollTop, 0);
    const beforeReverse = browser.days.scrollTop;
    browser.emit("dragover", { clientX: 200, clientY: 105 });
    browser.tick(48);
    assert.ok(browser.days.scrollTop < beforeReverse);
    browser.emit("dragover", { clientX: 200, clientY: 200 });
    browser.tick(64);
    assert.equal(browser.frames.size, 0);
    let prevented = false;
    browser.emit("wheel", { clientX: 200, clientY: 200, deltaY: 2, deltaMode: 1, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    const afterWheel = browser.days.scrollTop;
    browser.emit("wheel", { clientX: 500, clientY: 200, deltaY: 40, deltaMode: 0, preventDefault() { assert.fail("outside list"); } });
    assert.equal(browser.days.scrollTop, afterWheel);
    browser.emit("dragover", { clientX: 200, clientY: 295 });
    browser.emit("drop");
    assert.equal(browser.frames.size, 0);
    browser.emit("dragover", { clientX: 200, clientY: 295 });
    cleanup();
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.documentHandlers.size, 0);
    assert.equal(browser.windowHandlers.size, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test("holding a meal and using the wheel starts a drag, scrolls days and can drop afterward", () => {
  const browser = fakeBrowser({ innerScroll: true });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = browser.doc; globalThis.window = browser.win;
  let captured = false, started = 0, dropped = null, finished = null, stoppedScroll = () => {};
  const element = {
    setPointerCapture() { captured = true; },
    hasPointerCapture() { return captured; },
    releasePointerCapture() { captured = false; },
  };
  try {
    const session = startMealPointerDrag({ pointerId: 1, clientX: 600, clientY: 200 }, element, {
      onStart() { started++; }, onMove() {}, onDrop(point) { dropped = point; },
      onFinish(wasDragging) { finished = wasDragging; stoppedScroll(); },
    });
    stoppedScroll = startDaysAutoScroll(browser.days, { wheelAnywhere: true, isActive: session.isDragging, onWheel: session.activate });
    let prevented = false;
    browser.emit("wheel", { clientX: 600, clientY: 200, deltaY: 50, deltaMode: 0, preventDefault() { prevented = true; } });
    assert.equal(browser.days.scrollTop, 150);
    assert.ok(prevented && captured && session.isDragging());
    assert.equal(started, 1);
    browser.emit("pointermove", { pointerId: 1, clientX: 200, clientY: 220, preventDefault() {} });
    browser.emit("pointerup", { pointerId: 1, clientX: 220, clientY: 230 });
    assert.deepEqual(dropped, { x: 220, y: 230 });
    assert.equal(finished, true);
    assert.equal(captured, false);
    assert.equal(browser.frames.size, 0);
    assert.equal(browser.documentHandlers.size, 0);
    assert.equal(browser.windowHandlers.size, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test("ordinary clicks do not drag, and Escape cancels a pointer drag without dropping", () => {
  const browser = fakeBrowser({ innerScroll: true });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = browser.doc; globalThis.window = browser.win;
  let captured = false, drops = 0, moves = 0;
  const results = [];
  const element = {
    setPointerCapture() { captured = true; },
    hasPointerCapture() { return captured; },
    releasePointerCapture() { captured = false; },
  };
  const handlers = { onStart() {}, onMove() { moves++; }, onDrop() { drops++; }, onFinish(active) { results.push(active); } };
  try {
    startMealPointerDrag({ pointerId: 1, clientX: 200, clientY: 200 }, element, handlers);
    browser.emit("pointerup", { pointerId: 1, clientX: 200, clientY: 200 });
    startMealPointerDrag({ pointerId: 2, clientX: 200, clientY: 200 }, element, handlers);
    browser.emit("pointermove", { pointerId: 2, clientX: 220, clientY: 200, preventDefault() {} });
    assert.equal(moves, 1);
    browser.emit("keydown", { key: "Escape", preventDefault() {} });
    assert.deepEqual(results, [false, true]);
    assert.equal(drops, 0);
    assert.equal(captured, false);
    assert.equal(browser.documentHandlers.size, 0);
    assert.equal(browser.windowHandlers.size, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test("wheel at the scroll limit still starts a drag instead of acting as a click", () => {
  const browser = fakeBrowser({ innerScroll: true });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = browser.doc; globalThis.window = browser.win;
  Object.defineProperty(browser.days, "scrollTop", { get: () => 0, set() {} });
  let captured = false, started = 0, stoppedScroll = () => {}, prevented = false;
  const element = {
    setPointerCapture() { captured = true; },
    hasPointerCapture() { return captured; },
    releasePointerCapture() { captured = false; },
  };
  try {
    const session = startMealPointerDrag({ pointerId: 1, clientX: 600, clientY: 200 }, element, {
      onStart() { started++; }, onMove() {}, onDrop() {},
      onFinish() { stoppedScroll(); },
    });
    stoppedScroll = startDaysAutoScroll(browser.days, { wheelAnywhere: true, isActive: session.isDragging, onWheel: session.activate });
    browser.emit("wheel", { clientX: 600, clientY: 200, deltaY: -30, deltaMode: 0, preventDefault() { prevented = true; } });
    assert.ok(prevented && session.isDragging());
    assert.equal(started, 1);
    browser.emit("pointerup", { pointerId: 1, clientX: 600, clientY: 200 });
    assert.equal(browser.documentHandlers.size, 0);
    assert.equal(browser.windowHandlers.size, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test("dragging scrolls the page when the days list is not independently scrollable", () => {
  const browser = fakeBrowser({ innerScroll: false });
  const oldDocument = globalThis.document, oldWindow = globalThis.window;
  globalThis.document = browser.doc; globalThis.window = browser.win;
  try {
    const cleanup = startDaysAutoScroll(browser.days);
    browser.emit("dragover", { clientX: 200, clientY: 295 });
    browser.tick(16);
    assert.ok(browser.root.scrollTop > 0);
    assert.equal(browser.days.scrollTop, 100);
    browser.emit("dragend");
    assert.equal(browser.frames.size, 0);
    cleanup();
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});
