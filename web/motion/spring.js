/** A critically damped spring: it never overshoots, and a new target keeps the speed it has. */
export class Spring {
  constructor(value, seconds) {
    this.value = this.target = value;
    this.speed = 0;
    this.seconds = seconds;
  }

  to(target, seconds = this.seconds) {
    this.target = target;
    this.seconds = seconds;
  }

  set(value) {
    this.value = this.target = value;
    this.speed = 0;
  }

  /** Moves on by `dt` seconds, exactly, however long the frame took. Returns whether it is still moving. */
  step(dt) {
    const rate = (2 * Math.PI) / this.seconds;
    const distance = this.value - this.target;
    const push = this.speed + rate * distance;
    const decay = Math.exp(-rate * dt);
    this.value = this.target + (distance + push * dt) * decay;
    this.speed = (this.speed - rate * push * dt) * decay;
    if (Math.abs(this.value - this.target) > 0.0015 || Math.abs(this.speed) > 0.03) return true;
    this.set(this.target);
    return false;
  }
}
