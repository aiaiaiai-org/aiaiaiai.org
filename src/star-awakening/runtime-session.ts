// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0
import type {
  RuntimeStageSource,
  StageEvent,
  StageId,
  StageSnapshot,
  StageTimeline,
} from './stages';
import { UnsupportedDevice } from './stages.ts';

// Recorded on the active stage when the page can no longer observe the runtime.
export const observationLost = 'Observation lost';

export type RuntimeFailure =
  | { cause: 'unsupported'; stage?: undefined }
  | { cause: 'stage'; stage: StageId }
  | { cause: 'start'; stage?: undefined }
  | { cause: 'lost'; stage?: StageId };

export interface RuntimeObserver {
  stagesChanged(snapshots: readonly StageSnapshot[], event: StageEvent): void;
  failed(failure: RuntimeFailure): void;
}

export interface RuntimeLogger {
  error(message: string, cause?: unknown): void;
}

type SessionState = 'idle' | 'running' | 'ended';

// Owns the subscription to the runtime and the failure policy. It reports
// structured outcomes; wording and DOM belong to presentation adapters.
export class RuntimeSession {
  private readonly timeline: StageTimeline;
  private readonly observer: RuntimeObserver;
  private readonly logger: RuntimeLogger;
  private readonly source: RuntimeStageSource | undefined;
  private state: SessionState = 'idle';
  private unsubscribe: (() => void) | null = null;

  constructor(options: {
    timeline: StageTimeline;
    observer: RuntimeObserver;
    logger: RuntimeLogger;
    source?: RuntimeStageSource;
  }) {
    this.timeline = options.timeline;
    this.observer = options.observer;
    this.logger = options.logger;
    this.source = options.source;
  }

  get ended() {
    return this.state === 'ended';
  }

  snapshots() {
    return this.timeline.snapshots();
  }

  // Idempotent. No assets or compute are requested before this call.
  start() {
    if (this.state !== 'idle') return;
    this.state = 'running';
    if (!this.source) return;
    try {
      this.unsubscribe = this.source.subscribe((event) => this.accept(event));
      // A synchronous failure during subscribe has already ended the session.
      if (this.ended) {
        this.detach();
        return;
      }
      this.source.start().catch((error: unknown) => this.crash(error));
    } catch (error) {
      this.crash(error);
    }
  }

  // Only runtime evidence reaches the timeline; rejected events change nothing.
  accept(event: StageEvent) {
    if (this.state !== 'running' || !this.timeline.apply(event)) return false;
    // Progress bytes are recorded, not converted into invented percentages.
    if (event.type === 'progress') return true;
    this.observer.stagesChanged(this.timeline.snapshots(), event);
    if (event.type === 'fail') this.end({ cause: 'stage', stage: event.stage });
    return true;
  }

  // The page stopped observing (for example, the graphics context was lost).
  // The active stage must not keep claiming activity nobody can confirm.
  lose() {
    if (this.ended) return false;
    const stage = this.state === 'running' ? this.activeStage() : undefined;
    if (stage) {
      const event: StageEvent = {
        type: 'fail',
        stage,
        error: observationLost,
      };
      if (this.timeline.apply(event))
        this.observer.stagesChanged(this.timeline.snapshots(), event);
    }
    this.end({ cause: 'lost', stage });
    return true;
  }

  // Silent teardown on page exit: no failure is reported.
  dispose() {
    this.state = 'ended';
    this.detach();
  }

  private crash(error: unknown) {
    if (this.state !== 'running') return;
    if (error instanceof UnsupportedDevice)
      return this.end({ cause: 'unsupported' });
    // Details stay in developer tools; the page shows a sanitized message.
    this.logger.error('Model runtime stopped', error);
    const stage = this.activeStage();
    if (stage) this.accept({ type: 'fail', stage, error: 'Runtime stopped' });
    else this.end({ cause: 'start' });
  }

  private end(failure: RuntimeFailure) {
    this.state = 'ended';
    this.detach();
    this.observer.failed(failure);
  }

  // A throwing adapter cleanup must not hide the original failure or stop
  // page teardown, so it is logged and contained here.
  private detach() {
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = null;
    try {
      unsubscribe?.();
    } catch (error) {
      this.logger.error('Model runtime unsubscribe failed', error);
    }
  }

  private activeStage() {
    return this.timeline.snapshots().find((stage) => stage.status === 'active')
      ?.id;
  }
}
