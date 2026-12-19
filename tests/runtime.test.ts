// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import test from 'node:test';
import { StagePresenter } from '../src/star-awakening/presentation.ts';
import {
  RuntimeSession,
  type RuntimeFailure,
} from '../src/star-awakening/runtime-session.ts';
import { CriticalSpring } from '../src/star-awakening/spring.ts';
import {
  StageTimeline,
  type RuntimeStageSource,
  type StageEvent,
} from '../src/star-awakening/stages.ts';

class FakeSource implements RuntimeStageSource {
  listener: ((event: StageEvent) => void) | null = null;
  started = 0;
  unsubscribed = 0;
  result: Promise<void> = new Promise(() => {});

  subscribe(listener: (event: StageEvent) => void) {
    this.listener = listener;
    return () => {
      this.unsubscribed++;
      this.listener = null;
    };
  }

  start() {
    this.started++;
    return this.result;
  }

  emit(event: StageEvent) {
    this.listener?.(event);
  }
}

function harness(source?: FakeSource) {
  const changes: StageEvent[] = [];
  const failures: RuntimeFailure[] = [];
  const logged: unknown[] = [];
  const session = new RuntimeSession({
    timeline: new StageTimeline(),
    source,
    logger: { error: (_message, cause) => logged.push(cause) },
    observer: {
      stagesChanged: (_snapshots, event) => changes.push(event),
      failed: (failure) => failures.push(failure),
    },
  });
  return { session, changes, failures, logged };
}

const run = (stage: StageEvent['stage']): StageEvent[] => [
  { type: 'start', stage },
  { type: 'complete', stage },
];

test('session ignores runtime events before activation and starts once', () => {
  const source = new FakeSource();
  const { session, changes } = harness(source);
  assert.equal(session.accept({ type: 'start', stage: 'downloading' }), false);
  session.start();
  session.start();
  assert.equal(source.started, 1);
  source.emit({ type: 'start', stage: 'downloading' });
  assert.deepEqual(changes, [{ type: 'start', stage: 'downloading' }]);
});

test('losing observation fails the active stage instead of freezing it', () => {
  const source = new FakeSource();
  const { session, failures } = harness(source);
  session.start();
  source.emit({ type: 'start', stage: 'downloading' });
  assert.equal(session.lose(), true);
  assert.equal(source.unsubscribed, 1);
  assert.deepEqual(failures, [{ cause: 'lost', stage: 'downloading' }]);
  assert.equal(session.snapshots()[0]!.status, 'failed');
  // Late events from a runtime nobody observes change nothing.
  source.emit({ type: 'complete', stage: 'downloading' });
  assert.equal(session.snapshots()[0]!.status, 'failed');
  assert.equal(session.lose(), false);
});

test('runtime crashes are logged and surfaced on the active stage', async () => {
  const source = new FakeSource();
  const error = new Error('provider secret');
  let reject!: (reason: unknown) => void;
  source.result = new Promise((_, fail) => (reject = fail));
  const { session, failures, logged } = harness(source);
  session.start();
  source.emit({ type: 'start', stage: 'downloading' });
  reject(error);
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(logged, [error]);
  assert.deepEqual(failures, [{ cause: 'stage', stage: 'downloading' }]);
  assert.equal(session.snapshots()[0]!.error, 'Runtime stopped');
});

test('a throwing unsubscribe neither hides the failure nor breaks teardown', () => {
  const source = new FakeSource();
  source.subscribe = (listener) => {
    source.listener = listener;
    return () => {
      throw new Error('cleanup');
    };
  };
  const { session, failures, logged } = harness(source);
  session.start();
  source.emit({ type: 'start', stage: 'downloading' });
  assert.equal(session.lose(), true);
  assert.deepEqual(failures, [{ cause: 'lost', stage: 'downloading' }]);
  assert.equal(logged.length, 1);
  assert.doesNotThrow(() => session.dispose());
  assert.doesNotThrow(() => session.dispose());
  assert.equal(session.lose(), false);
  assert.equal(failures.length, 1);
});

test('a failing subscribe never starts the runtime', () => {
  const source = new FakeSource();
  source.subscribe = () => {
    throw new Error('no adapter');
  };
  const { session, failures, logged } = harness(source);
  session.start();
  assert.equal(source.started, 0);
  assert.equal(logged.length, 1);
  assert.deepEqual(failures, [{ cause: 'start' }]);
});

test('presenter keeps a visible row while warmup runs and names results', () => {
  const presenter = new StagePresenter();
  const timeline = new StageTimeline();
  const visible = () =>
    presenter
      .rows(timeline.snapshots())
      .filter((row) => row.visible)
      .map(({ label, retirable }) => [label, retirable]);
  assert.deepEqual(visible(), []);
  for (const event of [
    ...run('downloading'),
    ...run('initializing'),
    { type: 'start', stage: 'awakening' } as const,
  ])
    timeline.apply(event);
  // Awakening stays internal; the last result holds its place meanwhile.
  assert.deepEqual(visible(), [
    ['downloaded', true],
    ['initialized', false],
  ]);
  timeline.apply({ type: 'complete', stage: 'awakening' });
  assert.deepEqual(visible(), [
    ['downloaded', true],
    ['initialized', true],
    ['study', false],
  ]);
});

test('presenter tells failures apart and never claims an untrue download', () => {
  const presenter = new StagePresenter();
  const timeline = new StageTimeline();
  const lost = presenter.failureMessage(
    { cause: 'lost' },
    timeline.snapshots(),
  );
  assert.match(lost, /No model was downloaded/);
  timeline.apply({ type: 'start', stage: 'downloading' });
  assert.doesNotMatch(
    presenter.failureMessage({ cause: 'lost' }, timeline.snapshots()),
    /No model was downloaded/,
  );
  timeline.apply({
    type: 'fail',
    stage: 'downloading',
    error: 'Observation lost',
  });
  assert.equal(
    presenter.rows(timeline.snapshots())[0]!.label,
    'downloading interrupted',
  );
  assert.equal(
    presenter.announcement({ type: 'start', stage: 'awakening' }),
    'Checking readiness.',
  );
});

test('the spring keeps its velocity when the target moves mid-flight', () => {
  const spring = new CriticalSpring();
  for (let i = 0; i < 6; i++) spring.step(21, 1 / 120);
  const velocity = spring.velocity;
  spring.step(42, 1 / 120);
  assert.ok(velocity > 0 && spring.velocity > 0);
  for (let i = 0; i < 240; i++) spring.step(42, 1 / 120);
  assert.ok(spring.settled(42));
});
