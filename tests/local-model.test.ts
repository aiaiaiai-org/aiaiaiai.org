// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalModel, modelId } from '../src/star-awakening/local-model.ts';
import {
  RuntimeSession,
  type RuntimeFailure,
} from '../src/star-awakening/runtime-session.ts';
import {
  StageTimeline,
  type StageEvent,
} from '../src/star-awakening/stages.ts';
import type {
  LocalInferenceRuntime,
  LocalInferenceState,
} from '@aiaiaiai/webllm';

function fixture(
  overrides: Partial<
    Pick<LocalInferenceRuntime, 'probe' | 'load' | 'stream'>
  > = {},
) {
  const calls: string[] = [];
  const events: StageEvent[] = [];
  const failures: RuntimeFailure[] = [];
  let notify: (state: LocalInferenceState) => void = () => {};
  const model = new LocalModel(async () => ({
    async probe() {
      return { kind: 'supported' as const, cached: false, modelId };
    },
    subscribe(listener) {
      notify = listener;
      return () => {
        calls.push('detach');
      };
    },
    async load() {
      calls.push('load');
      for (const text of [
        'Fetching param cache[1/2]',
        'Loading model from cache[1/2]',
        'Loading model from cache[2/2]',
      ])
        notify({
          kind: 'loading',
          modelId,
          text,
          cachedBeforeLoad: false,
          progress: 0.5,
          timeElapsed: 1,
        });
    },
    async *stream() {
      calls.push('warmup');
      yield 'OK';
    },
    interrupt() {
      calls.push('interrupt');
    },
    async unload() {
      calls.push('unload');
    },
    async evict() {
      calls.push('evict');
    },
    ...overrides,
  }));
  const session = new RuntimeSession({
    timeline: new StageTimeline(),
    source: model,
    logger: { error() {} },
    observer: {
      stagesChanged(_, event) {
        events.push(event);
      },
      failed(f) {
        failures.push(f);
      },
    },
  });
  return { model, session, calls, events, failures };
}

test('one load, one GPU boundary and a real warmup before study', async () => {
  const { model, session, calls, events } = fixture();
  assert.deepEqual(calls, []);
  session.start();
  await model.start();
  assert.deepEqual(
    events.map((e) => e.type + ' ' + e.stage),
    [
      'start downloading',
      'complete downloading',
      'start initializing',
      'complete initializing',
      'start awakening',
      'complete awakening',
    ],
  );
  assert.equal(session.snapshots()[3]?.status, 'active');
  session.dispose();
  await model.remove();
  assert.deepEqual(calls, [
    'load',
    'detach',
    'warmup',
    'interrupt',
    'unload',
    'evict',
  ]);
});
test('an unsupported device never enters downloading', async () => {
  const { session, model, events, failures } = fixture({
    async probe() {
      return { kind: 'unavailable', modelId, reason: 'webgpu_missing' };
    },
  });
  session.start();
  await assert.rejects(model.start());
  assert.deepEqual(events, []);
  assert.deepEqual(failures, [{ cause: 'unsupported' }]);
});
test('a silent load followed by empty inference cannot unlock study', async () => {
  const { session, model, failures } = fixture({
    async load() {},
    async *stream() {
      yield ' ';
    },
  });
  session.start();
  await assert.rejects(model.start());
  assert.deepEqual(failures, [{ cause: 'stage', stage: 'awakening' }]);
  assert.equal(session.snapshots()[3]?.status, 'pending');
});
test('teardown aborts an in-flight transfer and ignores its rejection', async () => {
  const started = Promise.withResolvers<void>();
  const { session, model, events, failures } = fixture({
    async load(options) {
      started.resolve();
      await new Promise((_, reject) =>
        options?.signal?.addEventListener('abort', () =>
          reject(new Error('aborted')),
        ),
      );
    },
  });
  session.start();
  await started.promise;
  session.dispose();
  await assert.rejects(model.start(), /aborted/);
  assert.deepEqual(events, [{ type: 'start', stage: 'downloading' }]);
  assert.deepEqual(failures, []);
});
