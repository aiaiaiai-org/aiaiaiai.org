// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import { expect, test } from '@playwright/test';

type Snapshot = {
  phase: string;
  star: number[];
  satellites: { id: string; position: number[] }[];
  calls: number;
};
const inspect = () =>
  (
    window as unknown as Window & { __awakening: { inspect: () => Snapshot } }
  ).__awakening.inspect();

test('real meshes exchange depth on activation without runtime requests', async ({
  page,
  isMobile,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:4321'))
      external.push(request.url());
  });
  await page.goto('/');
  const target = page.getByRole('button', { name: 'Awaken the star' });
  await expect(target).toBeEnabled();
  await expect
    .poll(() => page.evaluate(inspect).then((s) => s.calls))
    .toBeGreaterThan(0);
  const before = await page.evaluate(inspect);
  expect(before.satellites).toHaveLength(4);
  expect(before.satellites.every((s) => s.position[2]! < before.star[2]!)).toBe(
    true,
  );
  if (isMobile) await target.tap();
  else await target.click();
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-phase',
    'settled',
  );
  const after = await page.evaluate(inspect);
  await expect(page.locator('.cue')).toHaveCSS('opacity', '0');
  expect(after.star[2]).toBeLessThan(before.star[2]!);
  expect(after.satellites.every((s) => s.position[2]! > after.star[2]!)).toBe(
    true,
  );
  expect(external).toEqual([]);
  await expect(page.getByRole('status')).toContainText(
    'no download has started',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('pointer cancellation returns to idle; keyboard activation remains available', async ({
  page,
}) => {
  await page.goto('/');
  const target = page.getByRole('button', { name: 'Awaken the star' });
  await expect(target).toBeEnabled();
  const box = await target.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-phase',
    'pressing',
  );
  await target.dispatchEvent('pointercancel');
  await page.mouse.up();
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-phase',
    'idle',
  );
  await target.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-phase',
    'settled',
  );
});

test('reduced motion freezes orbit, supports Enter, and context loss is recoverable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const target = page.getByRole('button', { name: 'Awaken the star' });
  await expect(target).toBeEnabled();
  await target.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-phase',
    'settled',
  );
  const before = await page.evaluate(inspect);
  await page.waitForTimeout(120);
  expect(await page.evaluate(inspect)).toEqual(before);
  await page.locator('canvas').dispatchEvent('webglcontextlost');
  await expect(page.getByRole('status')).toContainText(
    'graphics context was lost',
  );
  await expect(
    page.getByRole('button', { name: 'Reload preview' }),
  ).toBeVisible();
});

test('unsupported WebGL exposes an honest fallback', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (String(args[0]).startsWith('webgl')) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('3D is unavailable');
  await expect(
    page.getByRole('button', { name: 'Awaken the star' }),
  ).toBeHidden();
});

test('mobile pull fades the status and restores it on release', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Touch-only interaction');
  await page.goto('/');
  // Wait for mount() so pull listeners and preview CSS are attached.
  await expect(
    page.getByRole('button', { name: 'Awaken the star' }),
  ).toBeEnabled();
  const scene = page.locator('.scene');
  const status = page.getByRole('status');
  await expect(status).toHaveCSS('opacity', '1');

  const touch = async (type: string, y: number) =>
    scene.evaluate(
      (element, { type, y }) => {
        const ended = type === 'touchend' || type === 'touchcancel';
        const point = new Touch({
          identifier: 1,
          target: element,
          clientX: 100,
          clientY: y,
        });
        const active = ended ? [] : [point];
        const changed = [point];
        element.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: active,
            targetTouches: active,
            changedTouches: changed,
          }),
        );
      },
      { type, y },
    );

  await touch('touchstart', 200);
  await touch('touchmove', 220);
  await expect(status).toHaveCSS('opacity', '0.5');
  await touch('touchmove', 260);
  await expect(status).toHaveCSS('opacity', '0');
  await touch('touchend', 260);
  await expect(status).toHaveCSS('opacity', '1');

  await touch('touchstart', 200);
  await touch('touchmove', 180);
  await expect(status).toHaveCSS('opacity', '1');
  await touch('touchcancel', 180);
  await expect(status).toHaveCSS('opacity', '1');
});

test('scene long-press region disables selection without blanking status text', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Awaken the star' }),
  ).toBeEnabled();
  await expect(page.locator('.scene')).toHaveCSS('user-select', 'none');
  await expect(page.getByRole('button', { name: 'Awaken the star' })).toHaveCSS(
    'user-select',
    'none',
  );
  // Status and preview note stay selectable; selection is scoped to the 3D region.
  await expect(page.getByRole('status')).not.toHaveCSS('user-select', 'none');
  await expect(page.locator('.preview-note')).not.toHaveCSS(
    'user-select',
    'none',
  );
});

test('stage spheres only advance from explicit runtime signals', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const target = page.getByRole('button', { name: 'Awaken the star' });
  if (isMobile) await target.tap();
  else await target.click();
  const stage = (id: string) =>
    page.locator(`.stage-track [data-stage="${id}"]`);
  await expect(stage('downloading')).toHaveAttribute('data-status', 'pending');
  await page.evaluate(() =>
    (
      window as unknown as Window & {
        __awakening: {
          emitStage: (event: { type: string; stage: string }) => void;
        };
      }
    ).__awakening.emitStage({ type: 'start', stage: 'study' }),
  );
  await expect(stage('study')).toHaveAttribute('data-status', 'pending');
  for (const id of ['downloading', 'initializing', 'awakening']) {
    await page.evaluate((stageId) => {
      const api = (
        window as unknown as Window & {
          __awakening: {
            emitStage: (event: { type: string; stage: string }) => void;
          };
        }
      ).__awakening;
      api.emitStage({ type: 'start', stage: stageId });
    }, id);
    await expect(stage(id)).toHaveAttribute('data-status', 'active');
    await page.evaluate((stageId) => {
      const api = (
        window as unknown as Window & {
          __awakening: {
            emitStage: (event: { type: string; stage: string }) => void;
          };
        }
      ).__awakening;
      api.emitStage({ type: 'complete', stage: stageId });
    }, id);
    await expect(stage(id)).toHaveAttribute('data-status', 'complete');
  }
  // Genuine awakening completion enters persistent Study automatically.
  await expect(stage('study')).toHaveAttribute('data-status', 'active');
  await expect(page.getByRole('status')).toHaveText(
    'Runtime ready. Study remains active.',
  );
  await page.evaluate(() => {
    const api = (
      window as unknown as Window & {
        __awakening: {
          emitStage: (event: { type: string; stage: string }) => void;
        };
      }
    ).__awakening;
    api.emitStage({ type: 'complete', stage: 'study' });
    api.emitStage({ type: 'start', stage: 'study' });
  });
  await expect(stage('study')).toHaveAttribute('data-status', 'active');
  await expect(stage('study')).toContainText('study');
  // Rejected complete/start must leave Study active (no invented completion).
  await expect(stage('study')).toHaveAttribute('data-status', 'active');
  await page.evaluate(() =>
    (
      window as unknown as Window & {
        __awakening: {
          emitStage: (event: {
            type: string;
            stage: string;
            error: string;
          }) => void;
        };
      }
    ).__awakening.emitStage({
      type: 'fail',
      stage: 'study',
      error: 'runtime stopped',
    }),
  );
  await expect(stage('study')).toHaveAttribute('data-status', 'failed');
  await expect(stage('study')).toHaveText('study failed');
  await expect(page.locator('#awakening')).toHaveAttribute(
    'data-failed',
    'true',
  );
  await expect(
    page.getByRole('button', { name: 'Awaken the star' }),
  ).toBeDisabled();
});

test('rapid cache hits preserve scrollable history without replaying stages', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const list = page.locator('.stage-track');
  await expect(list).toBeHidden();
  const star = page.getByRole('button', { name: 'Awaken the star' });
  if (isMobile) await star.tap();
  else await star.click();
  await expect(list).toBeHidden();
  await page.evaluate(() => {
    const { emitStage } = (
      window as unknown as Window & {
        __awakening: {
          emitStage: (event: { stage: string; type: string }) => void;
        };
      }
    ).__awakening;
    for (const stage of ['downloading', 'initializing', 'awakening']) {
      emitStage({ stage, type: 'start' });
      emitStage({ stage, type: 'complete' });
    }
  });
  const study = list.locator('[data-stage="study"]');
  await expect(list.locator('li:visible')).toHaveText([
    'downloaded',
    'initialized',
    'study',
  ]);
  await expect(study).toHaveCSS('opacity', '0.4');
  const offset = () => list.evaluate((el) => el.scrollTop);
  await expect.poll(offset).toBeGreaterThan(39);
  if (isMobile) {
    const session = await page.context().newCDPSession(page);
    const box = (await list.boundingBox())!;
    for (const dy of [0, 10, 30, 55, 75]) {
      await session.send('Input.dispatchTouchEvent', {
        type: dy ? 'touchMove' : 'touchStart',
        touchPoints: [{ x: box.x + 12, y: box.y + 6 + dy }],
      });
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await list.hover();
    await page.mouse.wheel(0, -100);
  }
  await expect.poll(offset).toBe(0);
  await expect(list.locator('li').first()).toBeInViewport();
  await expect(study).toHaveAttribute('data-status', 'active');
  await expect.poll(offset).toBeGreaterThan(39);
  await list.press('Home');
  await expect.poll(offset).toBe(0);
});

test('reduced motion keeps real failures readable and stops the pulse', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Awaken the star' }).click();
  const row = page.locator('[data-stage="downloading"]');
  const emit = (type: string) =>
    page.evaluate((type) => {
      (
        window as unknown as Window & {
          __awakening: {
            emitStage: (event: {
              stage: string;
              type: string;
              error: string;
            }) => void;
          };
        }
      ).__awakening.emitStage({
        type,
        stage: 'downloading',
        error: 'private detail',
      });
    }, type);
  await emit('start');
  await expect(row).toHaveCSS('animation-name', 'none');
  await expect(row).toHaveCSS('opacity', '0.4');
  await emit('fail');
  await emit('complete');
  await expect(row).toHaveText('downloading failed');
  await expect(page.locator('body')).not.toContainText('private detail');
});

test('a lost graphics context ends the active stage instead of freezing it', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Awaken the star' }).click();
  await page.evaluate(() =>
    (
      window as unknown as Window & {
        __awakening: {
          emitStage: (event: { stage: string; type: string }) => void;
        };
      }
    ).__awakening.emitStage({ stage: 'downloading', type: 'start' }),
  );
  const row = page.locator('[data-stage="downloading"]');
  await expect(row).toHaveAttribute('data-status', 'active');
  await page.evaluate(() =>
    document
      .querySelector('canvas')!
      .getContext('webgl2')!
      .getExtension('WEBGL_lose_context')!
      .loseContext(),
  );
  await expect(row).toHaveAttribute('data-status', 'failed');
  await expect(row).toHaveText('downloading interrupted');
  const status = page.getByRole('status');
  await expect(status).toContainText('graphics context was lost');
  // A download had started, so the page must not claim otherwise.
  await expect(status).not.toContainText('No model was downloaded');
});

test('beta requires consent and refuses unsupported devices before any transfer', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', { value: undefined }),
  );
  const external: string[] = [];
  page.on('request', (req) => {
    if (/^https:/.test(req.url())) external.push(req.url());
  });
  await page.goto('/beta/');
  const consent = page.getByRole('button', { name: 'Load Llama 3.2 1B' });
  await expect(consent).toBeHidden();
  const target = page.getByRole('button', { name: 'Awaken the star' });
  await expect(target).toBeEnabled();
  await target.press('Enter');
  await expect(consent).toBeVisible();
  await expect(page.getByRole('status')).toContainText('710 MB');
  await consent.click();
  await expect(page.getByRole('status')).toContainText('WebGPU-capable');
  expect(external).toEqual([]);
  expect(page.workers()).toHaveLength(0);
});

test('beta worker requests the selected model and reports a blocked download', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'gpu', {
      value: { requestAdapter: async () => ({ features: [] }) },
    }),
  );
  // Keep WebLLM's real worker entry point. Replace its network boundary
  // inside the worker so CI never contacts the upstream model host.
  await page.addInitScript(() => {
    const requests = new BroadcastChannel('model-requests');
    requests.onmessage = (event) =>
      (document.documentElement.dataset.request = event.data);
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        const entry = new URL(url, location.href);
        const source = `
          import ${JSON.stringify(entry.href)};
          Cache.prototype.add = async input => {
            new BroadcastChannel('model-requests').postMessage(String(input.url ?? input));
            throw new Error('Offline fixture');
          };
        `;
        super(
          URL.createObjectURL(new Blob([source], { type: 'text/javascript' })),
          options,
        );
      }
    };
  });
  await page.goto('/beta/');
  const target = page.getByRole('button', { name: 'Awaken the star' });
  await expect(target).toBeEnabled();
  await target.press('Enter');
  const load = page.getByRole('button', { name: 'Load Llama 3.2 1B' });
  await expect(load).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-request');
  expect(page.workers()).toHaveLength(0);
  await load.click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-request',
    'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC/resolve/main/mlc-chat-config.json',
  );
  await expect(page.getByRole('status')).toContainText('downloading failed');
});

test('beta can remove a partial cache without a GPU or transfer', async ({
  page,
}) => {
  const manifest =
    'https://huggingface.co/mlc-ai/Llama-3.2-1B-Instruct-q4f32_1-MLC/resolve/main/tensor-cache.json';
  await page.goto('/beta/');
  await page.evaluate(async (url) => {
    const cache = await caches.open('webllm/model');
    await cache.put(
      url,
      Response.json({ records: [{ dataPath: 'shard.bin' }] }),
    );
    await cache.put(new URL('shard.bin', url), new Response('fixture'));
  }, manifest);
  await page.reload();
  const remove = page.getByRole('button', { name: 'Remove cached model' });
  await Promise.all([page.waitForEvent('load'), remove.click()]);
  expect(
    await page.evaluate(
      async () => (await (await caches.open('webllm/model')).keys()).length,
    ),
  ).toBe(0);
  await expect(remove).toBeHidden();
});
