// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import { LocalModel } from './local-model';
import { mount } from './mount';

// Composition root for /beta/: connects the local model adapter to the scene and
// wires cache removal. It holds no stage rules.
export function start(root: HTMLElement) {
  const remove = root.querySelector<HTMLButtonElement>('.remove-model')!;
  const status = root.querySelector<HTMLElement>('[role=status]')!;
  const model = new LocalModel();
  const refreshCache = async () => {
    remove.hidden = !(await model.hasManifest());
  };
  void refreshCache();
  const dispose = mount(root, {
    subscribe: (listener) => model.subscribe(listener),
    start: () => model.start().finally(refreshCache),
  });
  remove.addEventListener('click', async () => {
    remove.disabled = true;
    dispose?.();
    root.querySelectorAll('button').forEach((button) => (button.hidden = true));
    status.textContent = 'Removing cached model…';
    try {
      await model.remove();
      location.reload();
    } catch {
      status.textContent = 'Removal failed. Reload to retry.';
    }
  });
}
