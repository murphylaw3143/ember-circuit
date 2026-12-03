// Ember Circuit — car physics and race progress. One arcade model drives the
// player and the AI alike: accelerate, steer, brake, drift, and the road itself
// (grass slows you, the edge pushes you back). Laps are measured by distance
// travelled along the centreline, so cutting a corner cannot fake a lap.

import { RACE } from './config.js';

export class Car {
  constructor(def, track, slot) {
    this.def = def;
    this.track = track;
    this.name = def.name;
    this.color = def.color;
    this.dark = def.dark;
    const pose = track.startPose(slot);
    this.x = pose.x;
    this.y = pose.y;
    this.angle = pose.angle;
    this.speed = 0;
    this.steerVis = 0;
    this.drifting = false;
    this.offTrack = false;
    this.nearIndex = 0;
    this.progress = 0; // metres along the loop, unwrapped
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.lapStart = 0;
    this.lastLapMs = null;
    this.bestLapMs = null;
    this.wrongWay = false;
    this.skid = 0; // 0..1, how hard the tyres are sliding
    this.shake = 0;
    this.lateral = 0;
  }

  reset(track, slot) {
    const fresh = new Car(this.def, track, slot);
    Object.assign(this, fresh);
    this.track = track;
  }
}

/**
 * Advance one car by `dt` seconds. `drive` is { steer (-1..1), throttle (0..1),
 * brake (0..1), handbrake (0..1) }. `nowMs` is the race clock, used for lap times.
 */
export function stepCar(car, drive, dt, nowMs) {
  const t = car.def;
  const grip = t.grip * (car.offTrack ? 0.55 : 1);
  const hand = drive.handbrake > 0;
  car.drifting = hand && Math.abs(car.speed) > 8;

  // Longitudinal: throttle, braking, drag, and grass drag.
  if (drive.throttle > 0) {
    const falloff = Math.max(0, 1 - car.speed / t.topSpeed);
    car.speed += t.accel * falloff * drive.throttle * dt;
  }
  if (drive.brake > 0) {
    if (car.speed > 0.5) car.speed -= 34 * drive.brake * dt;
    else car.speed -= 12 * drive.brake * dt; // reverse, capped below
    if (car.speed < -12) car.speed = -12;
  }
  car.speed -= car.speed * (car.offTrack ? 0.9 : 0.12) * dt;
  if (car.drifting) car.speed -= car.speed * 0.25 * dt;
  if (!drive.throttle && car.speed > 0) car.speed -= 4 * dt;
  if (Math.abs(car.speed) < 0.05 && !drive.throttle) car.speed = 0;

  // Steering: less bite at very low and very high speed, more while drifting.
  const spd = Math.abs(car.speed);
  const steerAuthority = Math.min(1, spd / 8) * (1 - Math.min(0.55, spd / t.topSpeed) * 0.45);
  const turnRate = t.turn * steerAuthority * (car.drifting ? 1.7 : 1) * grip;
  car.angle += drive.steer * turnRate * dt * Math.sign(car.speed || 1);
  car.steerVis += (drive.steer - car.steerVis) * Math.min(1, dt * 10);

  // Drift slides the car sideways a little instead of gripping the turn.
  const slide = car.drifting ? 0.35 : 0.06;
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const velX = forwardX * car.speed;
  const velY = forwardY * car.speed;
  const sideX = -forwardY;
  const sideY = forwardX;
  const sideSpeed = (car.prevVx ?? velX) * sideX + (car.prevVy ?? velY) * sideY;
  const keptSide = sideSpeed * slide;
  car.x += (velX + sideX * keptSide * (1 - slide)) * dt;
  car.y += (velY + sideY * keptSide * (1 - slide)) * dt;
  car.prevVx = velX + sideX * keptSide * (1 - slide);
  car.prevVy = velY + sideY * keptSide * (1 - slide);
  car.skid = Math.min(1, Math.max(0, Math.abs(keptSide) / 14 + (car.drifting ? 0.5 : 0)));

  // The road: find the nearest centreline point and keep the car on it.
  const near = car.track.nearest(car.x, car.y, car.nearIndex);
  car.nearIndex = near.index;
  car.lateral = signedLateral(car, near);
  const half = car.track.halfWidth;
  car.offTrack = Math.abs(car.lateral) > half;
  if (Math.abs(car.lateral) > half + 16) {
    // Soft wall: push back onto the road and scrub speed.
    const d = car.track.direction(near.index);
    const nx = -d[1] * Math.sign(car.lateral);
    const ny = d[0] * Math.sign(car.lateral);
    car.x += nx * (Math.abs(car.lateral) - half - 16);
    car.y += ny * (Math.abs(car.lateral) - half - 16);
    car.speed *= 0.82;
    car.shake = Math.min(1, car.shake + 0.5);
  }
  car.shake = Math.max(0, car.shake - dt * 2.2);

  // Progress along the loop, unwrapped so laps count only from real distance.
  const rawAlong = near.along;
  let delta = rawAlong - (car.lastAlong ?? rawAlong);
  const halfLen = car.track.length / 2;
  if (delta > halfLen) delta -= car.track.length;
  if (delta < -halfLen) delta += car.track.length;
  if (Math.abs(delta) < 30) {
    car.progress += delta;
    car.wrongWay = delta < -0.5 && car.speed > 3;
  }
  car.lastAlong = rawAlong;

  // Lap timing.
  const lapLen = car.track.length;
  const lapNow = Math.floor(car.progress / lapLen) + 1;
  if (lapNow > car.lap && !car.finished) {
    const lapMs = nowMs - car.lapStart;
    car.lastLapMs = lapMs;
    if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lap = lapNow;
    car.lapStart = nowMs;
    if (car.lap > RACE.laps) {
      car.finished = true;
      car.finishTime = nowMs;
    }
  }
}

/** Signed distance from the centreline: negative is left of the road direction. */
function signedLateral(car, near) {
  const d = car.track.direction(near.index);
  const dx = car.x - near.point[0];
  const dy = car.y - near.point[1];
  return dx * -d[1] + dy * d[0];
}

/** Rank racers by laps completed, then distance along the loop. */
export function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.progress - a.progress;
  });
}

/** Push two overlapping cars apart so the field cannot drive through itself. */
export function separateCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = 26;
      if (dist > 0.01 && dist < min) {
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed = avg;
        b.speed = avg;
        a.shake = Math.min(1, a.shake + 0.3);
        b.shake = Math.min(1, b.shake + 0.3);
      }
    }
  }
}
