// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import { observationLost, type RuntimeFailure } from './runtime-session.ts';
import type { StageEvent, StageId, StageSnapshot, StageStatus } from './stages';

export type StageRow = {
  readonly id: StageId;
  readonly status: StageStatus;
  readonly visible: boolean;
  readonly label: string;
  // A completed row may leave the viewport only when a later row replaces it,
  // so the list never empties while the runtime is still working.
  readonly retirable: boolean;
};

export interface StagePresentation {
  rows(snapshots: readonly StageSnapshot[]): StageRow[];
  announcement(event: StageEvent): string | null;
  failureMessage(
    failure: RuntimeFailure,
    snapshots: readonly StageSnapshot[],
  ): string;
}

const completedLabels: Record<Exclude<StageId, 'study'>, string> = {
  downloading: 'downloaded',
  initializing: 'initialized',
  awakening: 'ready',
};

// Internal stages drive their sphere but are named only when they fail.
const internalStages: ReadonlySet<StageId> = new Set(['awakening']);

// Pure mapping from runtime snapshots to what the user reads. No DOM, no timers.
export class StagePresenter implements StagePresentation {
  rows(snapshots: readonly StageSnapshot[]) {
    const visible = snapshots.map((stage) => this.visible(stage));
    return snapshots.map((stage, index) => ({
      id: stage.id,
      status: stage.status,
      visible: visible[index]!,
      label: this.label(stage),
      retirable:
        stage.status === 'complete' && visible.slice(index + 1).includes(true),
    }));
  }

  announcement(event: StageEvent) {
    if (event.type === 'start')
      return event.stage === 'awakening'
        ? 'Checking readiness.'
        : event.stage + ' started.';
    if (event.type === 'complete')
      return event.stage === 'awakening'
        ? 'Runtime ready. Study remains active.'
        : event.stage + ' complete.';
    // Failures are announced by failureMessage; progress is never announced.
    return null;
  }

  failureMessage(failure: RuntimeFailure, snapshots: readonly StageSnapshot[]) {
    if (failure.cause === 'stage')
      return failure.stage + ' failed. Reload to try again.';
    if (failure.cause === 'unsupported')
      return 'This device cannot run the model. Try a WebGPU-capable browser and device over HTTPS. No model was downloaded.';
    if (failure.cause === 'start')
      return 'Model runtime could not start. Reload to try again.';
    const nothingDownloaded = snapshots.every(
      (stage) => stage.id !== 'downloading' || stage.status === 'pending',
    );
    return (
      'The graphics context was lost. Reload to restore the preview.' +
      (nothingDownloaded ? ' No model was downloaded.' : '')
    );
  }

  private visible(stage: StageSnapshot) {
    if (stage.status === 'pending') return false;
    return !internalStages.has(stage.id) || stage.status === 'failed';
  }

  private label(stage: StageSnapshot) {
    if (stage.status === 'complete' && stage.id !== 'study')
      return completedLabels[stage.id];
    if (stage.status === 'failed')
      return (
        stage.id +
        (stage.error === observationLost ? ' interrupted' : ' failed')
      );
    return stage.id;
  }
}
