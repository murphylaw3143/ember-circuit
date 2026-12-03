// Ember Circuit — the game itself: the state machine (menu, countdown, race,
// finished), the race world, and the wiring between input, physics, AI, sound
// and the renderer. Open game/index.html in a desktop browser and play.

import { VIEW, RACE, CARS, RIVALS, TRACKS } from './config.js';
import { Track } from './tracks.js';
import { Car, stepCar, rankCars, separateCars } from './physics.js';
import { AiDriver } from './ai.js';
import { Renderer, ordinal, formatMs } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { mulberry32 } from './random.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new Sound();
const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '7') || 7;

const world = {
  state: 'menu',
  track: null,
  cars: [],
  drivers: [],
  player: null,
  raceMs: 0,
  countdownLeft: RACE.countdownMs,
  announce: '',
  announceUntil: 0,
  paused: false,
  trackIndex: 0,
  carIndex: 0,
  bestMs: null,
  menuCamSet: false,
};

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

/** Build a fresh race: track, the player's car on the last grid slot, 3 rivals. */
function newRace(trackIndex, carIndex, raceSeed) {
  const rng = mulberry32(raceSeed);
  const trackDef = TRACKS[trackIndex];
  const track = new Track(trackDef);
  const cars = [];
  const drivers = [];
  // Rivals take the front grid slots; the player starts last and fights forward.
  for (let i = 0; i < RIVALS.length; i += 1) {
    const def = {
      id: `rival-${i}`,
      name: RIVALS[i].name,
      color: RIVALS[i].color,
      dark: RIVALS[i].dark,
      accel: 14.2 + rng() * 1.6,
      topSpeed: 55 + rng() * 6,
      grip: 0.95 + rng() * 0.3,
      turn: 2.15 + rng() * 0.25,
    };
    const car = new Car(def, track, i);
    cars.push(car);
    drivers.push(new AiDriver(car, 0.62 + rng() * 0.3));
  }
  const player = new Car(CARS[carIndex], track, RIVALS.length);
  cars.push(player);
  drivers.push(null); // the player drives themselves
  world.track = track;
  world.cars = cars;
  world.drivers = drivers;
  world.player = player;
  world.raceMs = 0;
  world.countdownLeft = RACE.countdownMs;
  world.announce = '';
  world.paused = false;
  world.menuCamSet = false;
  renderer.skids = [];
  renderer.smoke = [];
  renderer.buildDecor(track, mulberry32(raceSeed + 5));
  renderer.camera.x = player.x - VIEW.width / 2 / renderer.camera.zoom;
  renderer.camera.y = player.y - VIEW.height / 2 / renderer.camera.zoom;
  setStatus(`Ember Circuit, ${trackDef.name}. Lap 1 of ${RACE.laps}.`);
}

world.ranked = function ranked() {
  return rankCars(world.cars);
};

world.positionOf = function positionOf(car) {
  return world.ranked().indexOf(car) + 1;
};

function announce(text, ms = 1800) {
  world.announce = text;
  world.announceUntil = performance.now() + ms;
}

function startRace() {
  newRace(world.trackIndex, world.carIndex, seed + Math.floor(Math.random() * 100000));
  world.state = 'countdown';
  world.countdownLeft = RACE.countdownMs;
  sound.unlock();
  sound.countBeep(false);
}

function toMenu() {
  world.state = 'menu';
  world.menuCamSet = false;
  newRace(world.trackIndex, world.carIndex, seed);
}

function stepRace(dt) {
  const now = performance.now();
  if (world.state === 'countdown') {
    const prev = Math.ceil(world.countdownLeft / 1000);
    world.countdownLeft -= dt * 1000;
    const next = Math.ceil(world.countdownLeft / 1000);
    if (next !== prev && next > 0) sound.countBeep(false);
    if (world.countdownLeft <= 0) {
      world.state = 'race';
      world.raceMs = 0;
      world.player.lapStart = 0;
      announce('GO!', 900);
      sound.countBeep(true);
      setStatus('Go! Race on.');
    }
    renderer.updateCamera(world.player, dt);
    return;
  }
  if (world.state !== 'race') return;
  world.raceMs += dt * 1000;
  const leader = world.ranked()[0];
  for (let i = 0; i < world.cars.length; i += 1) {
    const car = world.cars[i];
    let drive;
    if (car === world.player) {
      if (car.finished) {
        const auto = world.drivers[i];
        drive = auto ? auto.drive(dt) : { steer: 0, throttle: 0, brake: 1, handbrake: 0 };
      } else {
        drive = {
          steer: input.steer,
          throttle: input.throttle,
          brake: input.brake,
          handbrake: input.handbrake,
        };
      }
    } else {
      const gap = leader === car ? 0 : leader.progress - car.progress;
      drive = world.drivers[i].drive(dt, gap);
    }
    const lapBefore = car.lap;
    stepCar(car, drive, dt, world.raceMs);
    if (car === world.player) {
      if (car.lap > lapBefore && !car.finished) {
        if (car.lap === RACE.laps) announce('FINAL LAP!', 1600);
        else announce(`LAP ${car.lap}/${RACE.laps}`, 1400);
        renderer.flash = 0.6;
        setStatus(`Lap ${Math.min(car.lap, RACE.laps)} of ${RACE.laps}.`);
      }
      if (car.finished && car.finishTime !== null && !world.finishShown) {
        world.finishShown = true;
        announce('FINISH!', 2000);
        sound.finishJingle();
        renderer.flash = 1;
        if (world.bestMs === null || car.finishTime < world.bestMs) world.bestMs = car.finishTime;
        setStatus(`Finished ${ordinal(world.positionOf(car))} in ${formatMs(car.finishTime)}.`);
      }
      if (car.skid > 0.4) {
        renderer.addSkid(car);
        if (Math.random() < 0.6) renderer.addSmoke(car);
      }
    } else if (car.skid > 0.55) {
      renderer.addSkid(car);
    }
  }
  // The player's own autopilot once they have finished (so the results wait
  // for the field instead of freezing the race).
  if (world.player.finished && !world.drivers[world.cars.indexOf(world.player)]) {
    world.drivers[world.cars.indexOf(world.player)] = new AiDriver(world.player, 0.9);
  }
  separateCars(world.cars);
  renderer.tickParticles(dt);
  renderer.updateCamera(world.player, dt);
  sound.update(
    Math.min(1, Math.abs(world.player.speed) / world.player.def.topSpeed),
    world.player.drifting,
    true,
  );
  const allDone = world.cars.every((c) => c.finished);
  const waitOver = world.player.finished && world.raceMs - world.player.finishTime > 12000;
  if (allDone || waitOver) {
    world.state = 'finished';
    sound.update(0, false, false);
  }
}

function fitMenuCamera() {
  const b = world.track.bounds;
  const zx = (VIEW.width - 80) / (b.maxX - b.minX + 160);
  const zy = (VIEW.height - 260) / (b.maxY - b.minY + 160);
  const zoom = Math.min(zx, zy);
  renderer.camera.zoom = zoom;
  renderer.camera.x = (b.minX + b.maxX) / 2 - VIEW.width / 2 / zoom;
  renderer.camera.y = (b.minY + b.maxY) / 2 - VIEW.height / 2 / zoom - 40 / zoom;
}

// ---- Menu: drawn over the track, clickable with the mouse or the keyboard ----

const menuButtons = [];
function menuButton(id, x, y, w, h) {
  menuButtons.push({ id, x, y, w, h });
  return { id, x, y, w, h };
}

function drawMenu() {
  const { ctx } = renderer;
  ctx.fillStyle = 'rgba(8,12,20,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  menuButtons.length = 0;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('EMBER CIRCUIT', VIEW.width / 2, 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = '22px sans-serif';
  ctx.fillText('An original top-down arcade racer  ·  3 laps, 4 cars, 2 tracks', VIEW.width / 2, 142);
  // Track cards.
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('CHOOSE A TRACK  (← →)', 200, 190);
  TRACKS.forEach((t, i) => {
    const x = 200 + i * 450;
    const y = 200;
    const w = 430;
    const h = 92;
    const selected = i === world.trackIndex;
    ctx.fillStyle = selected ? 'rgba(255,211,77,0.92)' : 'rgba(16,22,34,0.9)';
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.fillStyle = selected ? '#1a1200' : '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(t.name, x + 20, y + 36);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = selected ? '#4a3400' : '#c8d4e4';
    ctx.fillText(t.blurb, x + 20, y + 64);
    menuButton(`track-${i}`, x, y, w, h);
  });
  // Car cards.
  ctx.font = 'bold 18px sans-serif';
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('CHOOSE A CAR  (↑ ↓  or  1-3)', 200, 330);
  CARS.forEach((c, i) => {
    const x = 200 + i * 300;
    const y = 340;
    const w = 280;
    const h = 108;
    const selected = i === world.carIndex;
    ctx.fillStyle = selected ? 'rgba(255,255,255,0.95)' : 'rgba(16,22,34,0.9)';
    roundRectPath(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.fillStyle = c.color;
    ctx.fillRect(x + 20, y + 18, 34, 20);
    ctx.fillStyle = '#1b2a44';
    ctx.fillRect(x + 26, y + 22, 12, 12);
    ctx.fillStyle = selected ? '#111' : '#ffffff';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(c.name, x + 66, y + 36);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = selected ? '#444' : '#c8d4e4';
    ctx.fillText(c.blurb, x + 20, y + 62);
    ctx.fillText(`Top ${Math.round(c.topSpeed * RACE.kmh)} km/h  ·  Grip ${c.grip.toFixed(2)}`, x + 20, y + 86);
    menuButton(`car-${i}`, x, y, w, h);
  });
  // Start button.
  const bx = VIEW.width / 2 - 160;
  const by = 490;
  ctx.fillStyle = '#ff7a1a';
  roundRectPath(ctx, bx, by, 320, 64, 14);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE  ▶', VIEW.width / 2, by + 42);
  menuButton('start', bx, by, 320, 64);
  // Controls and best time.
  ctx.font = '16px sans-serif';
  ctx.fillStyle = '#c8d4e4';
  ctx.fillText('WASD / arrows drive  ·  Space handbrake drift  ·  P pause  ·  R restart  ·  M menu  ·  S sound', VIEW.width / 2, 596);
  if (world.bestMs !== null) {
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(`Best race time: ${formatMs(world.bestMs)}`, VIEW.width / 2, 626);
  }
  ctx.fillStyle = '#8fa3b8';
  ctx.font = '14px sans-serif';
  ctx.fillText('Built for make.fun — “Make the best racing game” bounty', VIEW.width / 2, 660);
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function handleMenuInput() {
  if (input.wasPressed('ArrowLeft')) world.trackIndex = (world.trackIndex + TRACKS.length - 1) % TRACKS.length;
  if (input.wasPressed('ArrowRight')) world.trackIndex = (world.trackIndex + 1) % TRACKS.length;
  if (input.wasPressed('ArrowUp')) world.carIndex = (world.carIndex + CARS.length - 1) % CARS.length;
  if (input.wasPressed('ArrowDown')) world.carIndex = (world.carIndex + 1) % CARS.length;
  if (input.wasPressed('Digit1')) world.carIndex = 0;
  if (input.wasPressed('Digit2')) world.carIndex = 1;
  if (input.wasPressed('Digit3')) world.carIndex = 2;
  if (input.wasPressed('Enter') || input.wasPressed('Space')) startRace();
  if (input.mouse.clicked) {
    sound.unlock();
    for (const b of menuButtons) {
      if (input.mouse.x >= b.x && input.mouse.x <= b.x + b.w && input.mouse.y >= b.y && input.mouse.y <= b.y + b.h) {
        if (b.id === 'start') startRace();
        else if (b.id.startsWith('track-')) world.trackIndex = Number(b.id.slice(6));
        else if (b.id.startsWith('car-')) world.carIndex = Number(b.id.slice(4));
      }
    }
  }
}

function handleRaceKeys() {
  if (input.wasPressed('KeyP')) {
    world.paused = !world.paused;
    announce(world.paused ? 'PAUSED' : '', 10);
  }
  if (input.wasPressed('KeyR')) startRace();
  if (input.wasPressed('KeyM')) toMenu();
  if (input.wasPressed('KeyS')) sound.toggle();
  if (world.state === 'finished' && (input.wasPressed('Enter') || input.wasPressed('KeyR'))) startRace();
  if (world.state === 'finished' && input.wasPressed('KeyM')) toMenu();
}

// ---- Main loop ----

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (world.announce && now > world.announceUntil) world.announce = '';
  if (world.state === 'menu') {
    if (!world.menuCamSet) {
      fitMenuCamera();
      world.menuCamSet = true;
    }
    handleMenuInput();
    renderer.draw(world);
    drawMenu();
  } else if (world.paused) {
    renderer.draw(world);
    const { ctx } = renderer;
    ctx.fillStyle = 'rgba(8,10,16,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, VIEW.height / 2);
    ctx.font = '18px sans-serif';
    ctx.fillText('P resume  ·  R restart  ·  M menu', VIEW.width / 2, VIEW.height / 2 + 40);
    handleRaceKeys();
  } else {
    handleRaceKeys();
    stepRace(dt);
    renderer.draw(world);
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

// ---- Boot ----

function boot() {
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  toMenu();
  if (shotName) {
    // Screenshot mode: stage one deterministic scene from the real simulation
    // and draw exactly one frame (?shot=start|action|battle|finish&seed=N).
    const shot = stageShot(shotName, world, seed, (ti, ci, s) => newRace(ti, ci, s));
    world.state = shot.state;
    if (shot.state === 'race' || shot.state === 'countdown' || shot.state === 'finished') {
      renderer.updateCamera(world.player, 1);
      renderer.camera.x = world.player.x - VIEW.width / 2 / renderer.camera.zoom;
      renderer.camera.y = world.player.y - VIEW.height / 2 / renderer.camera.zoom;
    }
    renderer.draw(world);
    if (shot.state === 'menu') drawMenu();
    document.title = `Ember Circuit — shot ${shotName}`;
    return;
  }
  requestAnimationFrame(frame);
}

boot();
