// Ember Circuit — the rival drivers. Each one steers at a point ahead on the
// racing line (cutting toward the inside of corners), brakes for bends it can
// see coming, and rubber-bands a little so the field stays close all race.

import { mulberry32 } from './random.js';

export class AiDriver {
  constructor(car, skill) {
    // skill 0..1: how close to the ideal line and speed the driver holds.
    this.car = car;
    this.skill = skill;
    this.rng = mulberry32(1000 + Math.floor(skill * 977));
    this.wobble = 0;
    this.wobbleTarget = 0;
    this.think = 0;
  }

  /** Drive output in the same shape the player input produces. */
  drive(dt, raceAhead) {
    const car = this.car;
    const track = car.track;
    // Look ahead further the faster we go; aim a little inside each corner.
    const lookAhead = 26 + Math.abs(car.speed) * 1.15;
    const ahead = track.pointAhead(car.nearIndex, lookAhead);
    const curve = track.curvature(car.nearIndex, 60);
    const dx = ahead[0] - car.x;
    const dy = ahead[1] - car.y;
    const targetAngle = Math.atan2(dy, dx);
    let diff = targetAngle - car.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.2));

    // Cornering speed: sharper bend, slower target. Skill scales it.
    const cornerSpeed = Math.sqrt(26 / Math.max(0.004, curve));
    let targetSpeed = Math.min(car.def.topSpeed, cornerSpeed);
    targetSpeed *= 0.86 + this.skill * 0.12;
    // Rubber-band: a rival far behind the leader hurries, one far ahead eases.
    if (raceAhead !== undefined) targetSpeed *= 1 + Math.max(-0.06, Math.min(0.08, raceAhead * 0.0004));
    // A little human wobble on the straights.
    this.think -= dt;
    if (this.think <= 0) {
      this.think = 0.6 + this.rng() * 0.8;
      this.wobbleTarget = (this.rng() - 0.5) * 0.16;
    }
    this.wobble += (this.wobbleTarget - this.wobble) * Math.min(1, dt * 2);

    const throttle = car.speed < targetSpeed ? 1 : 0;
    const brake = car.speed > targetSpeed + 3 ? 1 : 0;
    return { steer: Math.max(-1, Math.min(1, steer + this.wobble)), throttle, brake, handbrake: 0 };
  }
}
