// Ember Circuit — screenshot scenes. Each one plays the real rules forward from
// a fresh race for a fixed amount of time, steered by the same autopilot the
// rivals use, so every screenshot is a real render of the game's own code and
// the same seed always gives the same frame. ?shot=start|action|battle|finish

import { RACE } from './config.js';
import { stepCar, rankCars, separateCars } from './physics.js';
import { AiDriver } from './ai.js';
import { mulberry32 } from './random.js';

const STEP = 1 / 30;

/** Simulate `seconds` of racing with every car driven by an autopilot. */
function simulate(world, seconds, seed) {
  const rng = mulberry32(seed + 99);
  const drivers = world.cars.map((car) => new AiDriver(car, car === world.player ? 0.92 : 0.7 + rng() * 0.2));
  let clock = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    clock += STEP * 1000;
    world.raceMs = clock;
    for (let c = 0; c < world.cars.length; c += 1) {
      const car = world.cars[c];
      if (car.finished) continue;
      const leader = rankCars(world.cars)[0];
      const gap = leader === car ? 0 : leader.progress - car.progress;
      stepCar(car, drivers[c].drive(STEP, gap), STEP, clock);
    }
    separateCars(world.cars);
    if (world.cars.every((c) => c.finished)) break;
  }
  world.raceMs = clock;
}

/**
 * Stage the named scene and return the screen state to draw. `setupRace`
 * builds a fresh race (track index, car index, seed); it lives in main.js so
 * this module stays free of the boot wiring.
 */
export function stageShot(name, world, seed, setupRace) {
  if (name === 'action') {
    setupRace(0, 0, seed);
    world.state = 'race';
    simulate(world, 34, seed);
    world.announce = '';
    return { state: 'race' };
  }
  if (name === 'battle') {
    setupRace(1, 2, seed + 11);
    world.state = 'race';
    simulate(world, 52, seed);
    world.announce = '';
    return { state: 'race' };
  }
  if (name === 'finish') {
    setupRace(0, 0, seed + 23);
    world.state = 'race';
    simulate(world, 320, seed);
    // If the autopilot has not finished yet (a slow seed), keep going: the
    // results screen is the shot, and it must be real.
    let extra = 0;
    while (!world.player.finished && extra < 120) {
      simulate(world, 10, seed);
      extra += 10;
    }
    world.state = 'finished';
    world.announce = '';
    return { state: 'finished' };
  }
  // Default: the start — cars on the grid at the chequered line, countdown on 3.
  setupRace(0, 0, seed);
  world.state = 'countdown';
  world.countdownLeft = 2100;
  world.announce = '';
  return { state: 'countdown' };
}
