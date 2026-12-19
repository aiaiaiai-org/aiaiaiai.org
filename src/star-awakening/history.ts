// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import type { StageSnapshot } from './stages';

const holdMs = 2000;
const readingPauseMs = 4000;

// Exact critically damped solution. Retargeting preserves velocity, even
// when several stages finish within one frame.
export function advanceScroll(
  position: number,
  velocity: number,
  target: number,
  dt: number,
) {
  const rate = 14;
  const offset = position - target;
  const impulse = velocity + rate * offset;
  const decay = Math.exp(-rate * dt);
  return {
    position: target + (offset + impulse * dt) * decay,
    velocity: (velocity - rate * impulse * dt) * decay,
  };
}

export function createHistory(
  list: HTMLElement,
  reduced: MediaQueryList,
  signal: AbortSignal,
) {
  const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-stage]'));
  const deadlines = new Map<HTMLElement, number>();
  const options = { signal };
  let timer = 0;
  let frame = 0;
  let last = 0;
  let position = 0;
  let velocity = 0;
  let target = 0;
  let reading = false;
  let touching = false;

  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = velocity = 0;
  }

  function tick(now: number) {
    const dt = Math.max(0, now - last) / 1000;
    last = now;
    ({ position, velocity } = advanceScroll(position, velocity, target, dt));
    if (Math.abs(position - target) < 0.25 && Math.abs(velocity) < 2) {
      list.scrollTop = target;
      frame = 0;
      return;
    }
    list.scrollTop = position;
    frame = requestAnimationFrame(tick);
  }

  function follow() {
    if (reading || signal.aborted) return;
    clearTimeout(timer);
    const now = performance.now();
    let distance = 0;
    for (const [row, until] of deadlines) {
      if (until > now) {
        timer = window.setTimeout(follow, Math.ceil(until - now));
        break;
      }
      distance += row.getBoundingClientRect().height;
    }
    target = Math.round(distance);
    if (reduced.matches || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      list.scrollTop = target;
    } else if (!frame && list.scrollTop !== target) {
      position = list.scrollTop;
      velocity = 0;
      last = now;
      frame = requestAnimationFrame(tick);
    }
  }

  // Leave dragging, wheel momentum and keyboard navigation to the browser.
  function browse() {
    stop();
    reading = true;
    if (!touching)
      timer = window.setTimeout(() => {
        reading = false;
        follow();
      }, readingPauseMs);
  }
  function touch(event: TouchEvent) {
    touching = event.targetTouches.length > 0;
    browse();
  }
  for (const name of ['touchstart', 'touchend', 'touchcancel'] as const)
    list.addEventListener(name, touch, { signal, passive: true });
  list.addEventListener('wheel', browse, { signal, passive: true });
  list.addEventListener(
    'scroll',
    () => {
      if (reading) browse();
    },
    options,
  );
  list.addEventListener(
    'keydown',
    (event) => {
      if (
        [
          'ArrowUp',
          'ArrowDown',
          'Home',
          'End',
          'PageUp',
          'PageDown',
          ' ',
        ].includes(event.key)
      )
        browse();
    },
    options,
  );
  reduced.addEventListener('change', follow, options);
  document.addEventListener('visibilitychange', follow, options);
  const observer = new ResizeObserver(follow);
  observer.observe(list);
  signal.addEventListener(
    'abort',
    () => {
      stop();
      observer.disconnect();
    },
    { once: true },
  );

  return (snapshots: readonly StageSnapshot[]) => {
    for (const { id, status } of snapshots) {
      const row = rows.find((item) => item.dataset.stage === id);
      if (!row || row.dataset.status === status) continue;
      row.dataset.status = status;
      // Warmup still drives its sphere. Surface failures even for this hidden step.
      if (id === 'awakening' && status !== 'failed') continue;
      list.tabIndex = 0;
      if (status === 'active') continue;
      const result = document.createElement('span');
      if (status === 'complete') {
        result.textContent =
          id === 'downloading' ? 'downloaded' : 'initialized';
        deadlines.set(row, performance.now() + holdMs);
      } else if (status === 'failed') {
        result.textContent = id + ' failed';
      }
      if (id === 'awakening' || reduced.matches) {
        row.replaceChildren(result);
      } else {
        const previous = document.createElement('span');
        previous.setAttribute('aria-hidden', 'true');
        previous.dataset.previous = id;
        row.replaceChildren(previous, result);
      }
    }
    follow();
  };
}
