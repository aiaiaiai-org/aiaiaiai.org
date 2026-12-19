// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import type { StageRow } from './presentation';
import { CriticalSpring } from './spring.ts';
import type { StageId, StageStatus } from './stages';

// Presentation timing only. None of these values gate runtime work.
const holdMs = 2000;
const readingPauseMs = 4000;
const browseKeys: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  ' ',
]);

type Retiring = { readonly element: HTMLElement; readonly at: number | null };

// Notices when the user is reading the history and when they stopped.
// Dragging, wheel momentum and keyboard scrolling are left to the browser.
class ReadingIntent {
  reading = false;
  private touching = false;
  private timer = 0;
  private readonly pause: () => void;
  private readonly resume: () => void;

  constructor(
    list: HTMLElement,
    signal: AbortSignal,
    handlers: {
      pause: () => void;
      resume: () => void;
      isOwnScroll: () => boolean;
    },
  ) {
    const { isOwnScroll } = handlers;
    this.pause = handlers.pause;
    this.resume = handlers.resume;
    const touch = (event: TouchEvent) => {
      this.touching = event.targetTouches.length > 0;
      this.browse();
    };
    for (const name of ['touchstart', 'touchend', 'touchcancel'] as const)
      list.addEventListener(name, touch, { signal, passive: true });
    list.addEventListener('wheel', () => this.browse(), {
      signal,
      passive: true,
    });
    // Any scroll the follower did not write is the user's (assistive
    // technology, find-in-page, focus), so it pauses following too.
    list.addEventListener(
      'scroll',
      () => {
        if (this.reading || !isOwnScroll()) this.browse();
      },
      { signal },
    );
    list.addEventListener(
      'keydown',
      (event) => {
        if (browseKeys.has(event.key)) this.browse();
      },
      { signal },
    );
    signal.addEventListener('abort', () => clearTimeout(this.timer), {
      once: true,
    });
  }

  private browse() {
    clearTimeout(this.timer);
    this.reading = true;
    this.pause();
    if (this.touching) return;
    this.timer = window.setTimeout(() => {
      this.reading = false;
      this.resume();
    }, readingPauseMs);
  }
}

// Moves retired rows above the viewport with a critically damped spring.
class HistoryScroller {
  private readonly list: HTMLElement;
  private readonly reduced: MediaQueryList;
  private readonly signal: AbortSignal;
  private readonly spring = new CriticalSpring();
  private readonly intent: ReadingIntent;
  private retiring: readonly Retiring[] = [];
  private target = 0;
  private written = Number.NaN;
  private frame = 0;
  private last = 0;
  private timer = 0;

  constructor(list: HTMLElement, reduced: MediaQueryList, signal: AbortSignal) {
    this.list = list;
    this.reduced = reduced;
    this.signal = signal;
    this.intent = new ReadingIntent(list, signal, {
      pause: () => this.halt(),
      resume: () => this.follow(),
      isOwnScroll: () => Math.abs(list.scrollTop - this.written) <= 1,
    });
    const follow = () => this.follow();
    reduced.addEventListener('change', follow, { signal });
    document.addEventListener('visibilitychange', follow, { signal });
    const observer = new ResizeObserver(follow);
    observer.observe(list);
    signal.addEventListener(
      'abort',
      () => {
        // halt() keeps the hold timer on purpose (reduced motion reschedules
        // through it), so teardown clears it explicitly.
        clearTimeout(this.timer);
        this.halt();
        observer.disconnect();
      },
      { once: true },
    );
  }

  update(retiring: readonly Retiring[]) {
    this.retiring = retiring;
    this.follow();
  }

  private follow() {
    clearTimeout(this.timer);
    if (this.signal.aborted) return;
    if (this.intent.reading) {
      this.halt();
      return;
    }
    const now = performance.now();
    let distance = 0;
    for (const { element, at } of this.retiring) {
      if (at === null) break;
      if (at > now) {
        this.timer = window.setTimeout(
          () => this.follow(),
          Math.ceil(at - now),
        );
        break;
      }
      distance += element.getBoundingClientRect().height;
    }
    this.target = Math.round(distance);
    if (this.reduced.matches || document.hidden) {
      this.halt();
      this.write(this.target);
    } else if (!this.frame && this.list.scrollTop !== this.target) {
      this.spring.reset(this.list.scrollTop);
      this.last = now;
      this.frame = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number) => {
    const dt = Math.max(0, now - this.last) / 1000;
    this.last = now;
    this.spring.step(this.target, dt);
    if (this.spring.settled(this.target)) {
      this.frame = 0;
      this.write(this.target);
      return;
    }
    this.write(this.spring.position);
    this.frame = requestAnimationFrame(this.tick);
  };

  private write(position: number) {
    this.list.scrollTop = position;
    this.written = this.list.scrollTop;
  }

  private halt() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.spring.velocity = 0;
  }
}

// Draws rows the presenter decided on. Knows markup, not runtime rules.
class StageListView {
  private readonly list: HTMLElement;
  private readonly reduced: MediaQueryList;
  private readonly elements: ReadonlyMap<StageId, HTMLElement>;
  private readonly shown = new Map<
    HTMLElement,
    { label: string; status: StageStatus }
  >();
  private readonly completedAt = new Map<HTMLElement, number>();

  constructor(list: HTMLElement, reduced: MediaQueryList) {
    this.list = list;
    this.reduced = reduced;
    this.elements = new Map(
      Array.from(list.querySelectorAll<HTMLElement>('[data-stage]')).map(
        (element) => [element.dataset.stage as StageId, element],
      ),
    );
  }

  render(rows: readonly StageRow[]) {
    const retiring: Retiring[] = [];
    for (const row of rows) {
      const element = this.elements.get(row.id);
      if (!element) continue;
      element.dataset.status = row.status;
      element.hidden = !row.visible;
      if (!row.visible) continue;
      // Revealed only by accepted runtime events.
      this.list.tabIndex = 0;
      this.relabel(element, row);
      if (row.status !== 'complete') continue;
      if (!this.completedAt.has(element))
        this.completedAt.set(element, performance.now());
      retiring.push({
        element,
        at: row.retirable ? this.completedAt.get(element)! + holdMs : null,
      });
    }
    return retiring;
  }

  private relabel(element: HTMLElement, row: StageRow) {
    const previous = this.shown.get(element);
    if (previous?.label === row.label) return;
    this.shown.set(element, { label: row.label, status: row.status });
    const text = document.createElement('span');
    text.textContent = row.label;
    if (!previous || this.reduced.matches) {
      element.replaceChildren(text);
      return;
    }
    // Crossfade from the old wording; the ghost is decorative only.
    const ghost = document.createElement('span');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.dataset.previous = previous.label;
    ghost.dataset.previousStatus = previous.status;
    element.replaceChildren(ghost, text);
  }
}

// Facade used by the composition root.
export class StageHistory {
  private readonly view: StageListView;
  private readonly scroller: HistoryScroller;

  constructor(list: HTMLElement, reduced: MediaQueryList, signal: AbortSignal) {
    this.view = new StageListView(list, reduced);
    this.scroller = new HistoryScroller(list, reduced, signal);
  }

  render(rows: readonly StageRow[]) {
    this.scroller.update(this.view.render(rows));
  }
}
