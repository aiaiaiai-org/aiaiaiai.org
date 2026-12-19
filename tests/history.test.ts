// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';

// Minimal browser surface for the history adapter: deterministic clock,
// timers and frames, so teardown can be checked without a real page.
let now = 0;
const timers = new Map<number, { at: number; run: () => void }>();
const frames = new Map<number, (time: number) => void>();
let nextId = 1;
let writes = 0;

Object.assign(globalThis, {
  window: {
    setTimeout: (run: () => void, ms: number) => {
      timers.set(nextId, { at: now + ms, run });
      return nextId++;
    },
  },
  clearTimeout: (id: number) => timers.delete(id),
  requestAnimationFrame: (run: (time: number) => void) => {
    frames.set(nextId, run);
    return nextId++;
  },
  cancelAnimationFrame: (id: number) => frames.delete(id),
  performance: { now: () => now },
  document: {
    hidden: false,
    addEventListener: () => {},
    createElement: () => ({
      textContent: '',
      dataset: {},
      setAttribute: () => {},
    }),
  },
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
});

function row(stage: string) {
  return {
    dataset: { stage } as Record<string, string>,
    hidden: true,
    replaceChildren: () => {},
    getBoundingClientRect: () => ({ height: 21 }),
  };
}

function fakeList() {
  const rows = ['downloading', 'initializing', 'awakening', 'study'].map(row);
  let scrollTop = 0;
  return {
    tabIndex: -1,
    querySelectorAll: () => rows,
    addEventListener: () => {},
    get scrollTop() {
      return scrollTop;
    },
    set scrollTop(value: number) {
      writes++;
      scrollTop = value;
    },
  };
}

function advance(ms: number) {
  now += ms;
  for (const [id, timer] of [...timers])
    if (timer.at <= now) {
      timers.delete(id);
      timer.run();
    }
  for (const [id, frame] of [...frames]) {
    frames.delete(id);
    frame(now);
  }
}

const { StageHistory } = await import('../src/star-awakening/history.ts');
const reduced = {
  matches: false,
  addEventListener: () => {},
} as unknown as MediaQueryList;

const rows = [
  {
    id: 'downloading',
    status: 'complete',
    visible: true,
    label: 'downloaded',
    retirable: true,
  },
  {
    id: 'initializing',
    status: 'active',
    visible: true,
    label: 'initializing',
    retirable: false,
  },
] as const;

test('a retired row scrolls away after its hold', () => {
  const controller = new AbortController();
  const list = fakeList();
  new StageHistory(
    list as unknown as HTMLElement,
    reduced,
    controller.signal,
  ).render(rows);
  advance(1999);
  assert.equal(list.scrollTop, 0);
  for (let i = 0; i < 120; i++) advance(1000 / 120);
  assert.equal(list.scrollTop, 21);
  controller.abort();
});

test('teardown during the hold leaves no timers, frames or writes', () => {
  const controller = new AbortController();
  const list = fakeList();
  new StageHistory(
    list as unknown as HTMLElement,
    reduced,
    controller.signal,
  ).render(rows);
  controller.abort();
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 0);
  const before = writes;
  advance(5000);
  assert.equal(frames.size, 0);
  assert.equal(writes, before);
});
