// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import type { LocalInferenceRuntime } from '@aiaiaiai/webllm';
import type { RuntimeStageSource, StageEvent } from './stages';
import { UnsupportedDevice } from './runtime-session.ts';

export const modelId = 'Llama-3.2-1B-Instruct-q4f32_1-MLC';

const modelManifest = `https://huggingface.co/mlc-ai/${modelId}/resolve/main/tensor-cache.json`;

type Engine = Pick<
  LocalInferenceRuntime,
  'probe' | 'subscribe' | 'load' | 'stream' | 'interrupt' | 'unload' | 'evict'
>;

async function createEngine(): Promise<Engine> {
  const { LocalInferenceRuntime, WebLlmBrowserHost } =
    await import('@aiaiaiai/webllm');
  return new LocalInferenceRuntime(new WebLlmBrowserHost(), modelId);
}

// One source per scene. RuntimeSession owns its lifetime, including during startup.
export class LocalModel implements RuntimeStageSource {
  private readonly controller = new AbortController();
  private readonly factory: () => Promise<Engine>;
  private engine?: Engine;
  private startup?: Promise<void>;
  private cleanup?: Promise<void>;
  private emit: (event: StageEvent) => void = () => {};

  constructor(factory = createEngine) {
    this.factory = factory;
  }

  subscribe(listener: (event: StageEvent) => void) {
    this.emit = listener;
    return () => {
      this.emit = () => {};
      this.controller.abort();
      this.engine?.interrupt();
      this.cleanup ??= this.release();
      void this.cleanup.catch((error) =>
        console.error('Model cleanup failed', error),
      );
    };
  }

  private async release() {
    await this.startup?.catch(() => {});
    await this.engine?.unload();
  }

  // WebLLM fetches a missing manifest even on eviction. Offer removal
  // only for a local manifest, including partially downloaded models.
  async hasManifest() {
    try {
      return !!(await caches.match(modelManifest, {
        cacheName: 'webllm/model',
      }));
    } catch {
      return false;
    }
  }

  async remove() {
    await this.cleanup;
    const engine = this.engine ?? (await this.factory());
    await engine.evict();
    // 0.2.84 deletes shards but retains this index.
    if (typeof caches !== 'undefined' && (await this.hasManifest()))
      await (await caches.open('webllm/model')).delete(modelManifest);
  }

  start() {
    return (this.startup ??= this.prepare(this.controller.signal));
  }

  private async prepare(signal: AbortSignal) {
    const engine = (this.engine = await this.factory());
    signal.throwIfAborted();
    const capability = await engine.probe();
    signal.throwIfAborted();
    if (capability.kind === 'unavailable') throw new UnsupportedDevice();
    if (capability.kind !== 'supported') throw new Error('Model probe failed');

    this.emit({ type: 'start', stage: 'downloading' });
    let initializing = false;
    const beginInitialization = () => {
      if (initializing) return;
      initializing = true;
      this.emit({ type: 'complete', stage: 'downloading' });
      this.emit({ type: 'start', stage: 'initializing' });
    };
    // WebLLM 0.2.84 only exposes the GPU upload boundary in diagnostics.
    // Never derive bytes from its rounded text or its phase-local ratio.
    const detach = engine.subscribe((state) => {
      if (
        state.kind === 'loading' &&
        state.text?.startsWith('Loading model from cache[')
      )
        beginInitialization();
    });
    try {
      await engine.load({ signal });
    } finally {
      detach();
    }
    signal.throwIfAborted();
    // A successful load also proves both milestones on a silent host.
    beginInitialization();
    this.emit({ type: 'complete', stage: 'initializing' });
    this.emit({ type: 'start', stage: 'awakening' });
    let output = '';
    for await (const chunk of engine.stream(
      [{ role: 'user', content: 'Reply with OK.' }],
      { maxTokens: 4, temperature: 0 },
    )) {
      signal.throwIfAborted();
      output += chunk;
    }
    signal.throwIfAborted();
    if (!output.trim()) throw new Error('Empty warmup response');
    this.emit({ type: 'complete', stage: 'awakening' });
  }
}
