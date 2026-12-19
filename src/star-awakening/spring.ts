// © 2026 aiaiaiai · aiaiaiai.org
// SPDX-License-Identifier: MPL-2.0

const defaultRate = 14;

// Exact critically damped solution of F = -kx - cv with c = 2√k. Stable for any
// dt, so 60 Hz, 120 Hz and throttled frames converge on the same curve.
export function advanceScroll(
  position: number,
  velocity: number,
  target: number,
  dt: number,
  rate = defaultRate,
) {
  const offset = position - target;
  const impulse = velocity + rate * offset;
  const decay = Math.exp(-rate * dt);
  return {
    position: target + (offset + impulse * dt) * decay,
    velocity: (velocity - rate * impulse * dt) * decay,
  };
}

// Retargeting keeps position and velocity, so an interrupted move continues
// from where the element actually is.
export class CriticalSpring {
  position = 0;
  velocity = 0;
  private readonly rate: number;

  constructor(rate = defaultRate) {
    this.rate = rate;
  }

  reset(position: number) {
    this.position = position;
    this.velocity = 0;
  }

  step(target: number, dt: number) {
    const next = advanceScroll(
      this.position,
      this.velocity,
      target,
      dt,
      this.rate,
    );
    this.position = next.position;
    this.velocity = next.velocity;
  }

  settled(target: number) {
    return (
      Math.abs(this.position - target) < 0.25 && Math.abs(this.velocity) < 2
    );
  }
}
