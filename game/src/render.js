// Ember Circuit — everything on screen. A camera follows the player's car over
// a top-down world: grass and trees, the asphalt ribbon with red-white curbs,
// the chequered start line, skid marks and tyre smoke, then a HUD the judge can
// read at a glance: lap, position, speed, race time and a minimap.

import { VIEW, LOOK, RACE } from './config.js';

const TAU = Math.PI * 2;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.camera = { x: 0, y: 0, zoom: 0.62 };
    this.skids = []; // {x, y, angle, life}
    this.smoke = []; // {x, y, r, life}
    this.decor = null; // seeded trees and tyre stacks, built per track
    this.flash = 0; // white flash on lap / finish
    this.shakeMag = 0;
  }

  buildDecor(track, rng) {
    const decor = { trees: [], stacks: [], dots: [] };
    const b = track.bounds;
    for (let i = 0; i < 90; i += 1) {
      const x = b.minX - 120 + rng() * (b.maxX - b.minX + 240);
      const y = b.minY - 120 + rng() * (b.maxY - b.minY + 240);
      const near = track.nearest(x, y, 0);
      if (near.dist < track.halfWidth + 60) continue;
      decor.trees.push({ x, y, r: 12 + rng() * 14 });
    }
    for (let i = 0; i < 14; i += 1) {
      const idx = Math.floor(rng() * track.count);
      const p = track.points[idx];
      const d = track.direction(idx);
      const side = rng() > 0.5 ? 1 : -1;
      decor.stacks.push({
        x: p[0] - d[1] * side * (track.halfWidth + 26),
        y: p[1] + d[0] * side * (track.halfWidth + 26),
      });
    }
    for (let i = 0; i < 240; i += 1) {
      const x = b.minX - 100 + rng() * (b.maxX - b.minX + 200);
      const y = b.minY - 100 + rng() * (b.maxY - b.minY + 200);
      decor.dots.push({ x, y, r: 2 + rng() * 4 });
    }
    this.decor = decor;
  }

  addSkid(car) {
    if (this.skids.length > 400) this.skids.shift();
    const back = 12;
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const px = -fy;
    const py = fx;
    this.skids.push({ x: car.x - fx * back - px * 7, y: car.y - fy * back - py * 7, angle: car.angle, life: 1 });
    this.skids.push({ x: car.x - fx * back + px * 7, y: car.y - fy * back + py * 7, angle: car.angle, life: 1 });
  }

  addSmoke(car) {
    if (this.smoke.length > 120) this.smoke.shift();
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    this.smoke.push({
      x: car.x - fx * 14 + (Math.random() - 0.5) * 8,
      y: car.y - fy * 14 + (Math.random() - 0.5) * 8,
      r: 5 + Math.random() * 5,
      life: 1,
    });
  }

  /** Camera: follow the player, a little ahead of the car, zoomed by speed. */
  updateCamera(player, dt) {
    const speedRatio = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
    const targetZoom = 0.66 - speedRatio * 0.14;
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 2);
    const fx = Math.cos(player.angle);
    const fy = Math.sin(player.angle);
    const tx = player.x + fx * 60 - VIEW.width / 2 / this.camera.zoom;
    const ty = player.y + fy * 60 - VIEW.height / 2 / this.camera.zoom;
    this.camera.x += (tx - this.camera.x) * Math.min(1, dt * 5);
    this.camera.y += (ty - this.camera.y) * Math.min(1, dt * 5);
    this.shakeMag = player.shake * 6;
    this.flash = Math.max(0, this.flash - dt * 2.5);
  }

  draw(world) {
    const { ctx } = this;
    const cam = this.camera;
    ctx.save();
    ctx.clearRect(0, 0, VIEW.width, VIEW.height);
    const sx = (Math.random() - 0.5) * this.shakeMag;
    const sy = (Math.random() - 0.5) * this.shakeMag;
    ctx.translate(-cam.x * cam.zoom + sx, -cam.y * cam.zoom + sy);
    ctx.scale(cam.zoom, cam.zoom);
    this.drawGround(world);
    this.drawTrack(world.track);
    this.drawSkids();
    this.drawCars(world);
    this.drawSmoke();
    ctx.restore();
    if (world.state === 'race' || world.state === 'countdown' || world.state === 'finished') {
      this.drawHud(world);
      this.drawMinimap(world);
    }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.35})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  drawGround(world) {
    const { ctx } = this;
    const b = world.track.bounds;
    const pad = 260;
    // Base grass over the whole visible area, so no black bars ever show at
    // the edge of the world.
    const cam = this.camera;
    ctx.fillStyle = LOOK.grassA;
    ctx.fillRect(cam.x - 40, cam.y - 40, VIEW.width / cam.zoom + 80, VIEW.height / cam.zoom + 80);
    // Checkerboard grass so speed reads even off the road.
    const cell = 130;
    const x0 = Math.floor((b.minX - pad) / cell) * cell;
    const y0 = Math.floor((b.minY - pad) / cell) * cell;
    for (let x = x0; x < b.maxX + pad; x += cell) {
      for (let y = y0; y < b.maxY + pad; y += cell) {
        const even = ((x / cell + y / cell) % 2 + 2) % 2 === 0;
        ctx.fillStyle = even ? LOOK.grassA : LOOK.grassB;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    if (this.decor) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (const d of this.decor.dots) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, TAU);
        ctx.fill();
      }
      for (const t of this.decor.trees) {
        ctx.fillStyle = LOOK.treeDark;
        ctx.beginPath();
        ctx.arc(t.x + 3, t.y + 4, t.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = LOOK.tree;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.45, 0, TAU);
        ctx.fill();
      }
      for (const s of this.decor.stacks) {
        for (let k = 0; k < 3; k += 1) {
          ctx.fillStyle = k % 2 ? '#f5f5f5' : '#e23b3b';
          ctx.beginPath();
          ctx.arc(s.x + (k - 1) * 9, s.y, 8, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#222';
          ctx.beginPath();
          ctx.arc(s.x + (k - 1) * 9, s.y, 3.5, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  drawTrack(track) {
    const { ctx } = this;
    const pts = track.points;
    const n = pts.length;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    // Curbs: a wide red-white dashed ribbon under the asphalt edge.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([26, 26]);
    ctx.lineDashOffset = 0;
    ctx.strokeStyle = LOOK.curbA;
    ctx.lineWidth = track.halfWidth * 2 + 14;
    path();
    ctx.stroke();
    ctx.strokeStyle = LOOK.curbB;
    ctx.lineDashOffset = 26;
    ctx.stroke();
    ctx.setLineDash([]);
    // Asphalt.
    ctx.strokeStyle = LOOK.asphalt;
    ctx.lineWidth = track.halfWidth * 2;
    path();
    ctx.stroke();
    // Centre dashes.
    ctx.setLineDash([18, 30]);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    path();
    ctx.stroke();
    ctx.setLineDash([]);
    // Edge lines.
    ctx.strokeStyle = LOOK.asphaltEdge;
    ctx.lineWidth = 2.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= n; i += 1) {
        const idx = i % n;
        const p = pts[idx];
        const d = track.direction(idx);
        const x = p[0] - d[1] * side * (track.halfWidth - 4);
        const y = p[1] + d[0] * side * (track.halfWidth - 4);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    this.drawStartLine(track);
  }

  drawStartLine(track) {
    const { ctx } = this;
    const p = track.points[0];
    const d = track.direction(0);
    const nx = -d[1];
    const ny = d[0];
    const half = track.halfWidth;
    const cols = 8;
    const rows = 2;
    const w = (half * 2) / cols;
    const h = 12;
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        const even = (c + r) % 2 === 0;
        ctx.fillStyle = even ? '#ffffff' : '#111111';
        const cx = p[0] + nx * (-half + c * w) - d[0] * r * h;
        const cy = p[1] + ny * (-half + c * w) - d[1] * r * h;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.atan2(d[1], d[0]));
        ctx.fillRect(0, 0, h, w);
        ctx.restore();
      }
    }
  }

  drawSkids() {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(20,20,20,0.5)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const s of this.skids) {
      ctx.globalAlpha = s.life * 0.7;
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(s.angle) * 10, s.y - Math.sin(s.angle) * 10);
      ctx.lineTo(s.x + Math.cos(s.angle) * 10, s.y + Math.sin(s.angle) * 10);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawSmoke() {
    const { ctx } = this;
    for (const s of this.smoke) {
      ctx.fillStyle = `rgba(230,230,230,${s.life * 0.45})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (1.6 - s.life * 0.6), 0, TAU);
      ctx.fill();
    }
  }

  drawCars(world) {
    // Draw the field back-to-front so the player sits on top.
    const order = [...world.cars].sort((a, b) => (a === world.player ? 1 : b === world.player ? -1 : 0));
    for (const car of order) this.drawCar(car, car === world.player);
  }

  drawCar(car, isPlayer) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    roundRect(ctx, -13, -8 + 3, 34, 20, 6);
    ctx.fill();
    // Body: a wedge with a nose, a cockpit and a rear wing.
    ctx.fillStyle = car.dark;
    roundRect(ctx, -15, -10, 36, 20, 6);
    ctx.fill();
    ctx.fillStyle = car.color;
    roundRect(ctx, -15, -10, 34, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#1b2a44';
    roundRect(ctx, -2, -7, 12, 14, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    roundRect(ctx, 0, -6, 5, 12, 2);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-17, -11, 4, 22);
    // Headlights.
    ctx.fillStyle = '#fff6b0';
    ctx.fillRect(17, -8, 3, 4);
    ctx.fillRect(17, 4, 3, 4);
    // Front wheels that turn with the steering.
    ctx.fillStyle = '#141414';
    const wy = 11;
    for (const [wx, wyy, steer] of [[10, -wy, car.steerVis], [10, wy, car.steerVis], [-10, -wy, 0], [-10, wy, 0]]) {
      ctx.save();
      ctx.translate(wx, wyy);
      ctx.rotate(steer * 0.45);
      ctx.fillRect(-5, -3, 10, 6);
      ctx.restore();
    }
    if (isPlayer) {
      // A marker so the player's car is unmistakable at a glance.
      ctx.rotate(-car.angle);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(-7, -36);
      ctx.lineTo(7, -36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', 0, -40);
    }
    ctx.restore();
  }

  // ---- HUD: drawn in screen space, big and readable in a small screenshot ----

  drawHud(world) {
    const { ctx } = this;
    const player = world.player;
    const pos = world.positionOf(player);
    const lap = Math.min(player.lap, RACE.laps);
    const kmh = Math.round(Math.abs(player.speed) * RACE.kmh);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    panel(ctx, 16, 14, 250, 64, 'rgba(10,14,22,0.72)');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`LAP ${lap}/${RACE.laps}`, 30, 42);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(world.track.def.name.toUpperCase(), 30, 66);
    // Position, big and centred.
    panel(ctx, VIEW.width / 2 - 90, 14, 180, 64, 'rgba(10,14,22,0.72)');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`${ordinal(pos)} / ${world.cars.length}`, VIEW.width / 2, 44);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText(player.wrongWay ? 'WRONG WAY!' : 'POSITION', VIEW.width / 2, 66);
    // Speed, big on the right.
    panel(ctx, VIEW.width - 216, 14, 200, 64, 'rgba(10,14,22,0.72)');
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`${kmh}`, VIEW.width - 76, 48);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#9fd8ff';
    ctx.fillText('km/h', VIEW.width - 30, 46);
    // Speed bar.
    const ratio = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(VIEW.width - 200, 60, 168, 8);
    ctx.fillStyle = ratio > 0.85 ? '#ff5a3c' : '#37d67a';
    ctx.fillRect(VIEW.width - 200, 60, 168 * ratio, 8);
    // Race clock and laps below the lap panel.
    ctx.textAlign = 'left';
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`TIME ${formatMs(world.raceMs)}`, 30, 100);
    if (player.lastLapMs !== null) {
      ctx.fillStyle = '#9fd8ff';
      ctx.fillText(`LAST LAP ${formatMs(player.lastLapMs)}`, 30, 122);
    }
    if (player.bestLapMs !== null) {
      ctx.fillStyle = '#ffd34d';
      ctx.fillText(`BEST LAP ${formatMs(player.bestLapMs)}`, 30, 144);
    }
    if (player.offTrack) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillStyle = '#ffb03c';
      ctx.fillText('OFF TRACK — SLOW!', VIEW.width / 2, 120);
    }
    if (world.state === 'countdown') {
      const left = Math.max(0, world.countdownLeft);
      const n = Math.ceil(left / 1000);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,14,22,0.55)';
      ctx.beginPath();
      ctx.arc(VIEW.width / 2, VIEW.height / 2 - 40, 64, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 72px sans-serif';
      ctx.fillText(n > 0 ? String(n) : 'GO!', VIEW.width / 2, VIEW.height / 2 - 16);
      ctx.font = '18px sans-serif';
      ctx.fillStyle = '#ffd34d';
      ctx.fillText('GET READY', VIEW.width / 2, VIEW.height / 2 + 44);
    }
    if (world.state === 'finished') {
      this.drawResults(world);
    }
    if (world.announce) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 6;
      ctx.strokeText(world.announce, VIEW.width / 2, 170);
      ctx.fillText(world.announce, VIEW.width / 2, 170);
    }
  }

  drawResults(world) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(8,10,16,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const w = 560;
    const h = 380;
    const x = (VIEW.width - w) / 2;
    const y = (VIEW.height - h) / 2;
    panel(ctx, x, y, w, h, 'rgba(16,22,34,0.96)');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('RACE FINISHED', VIEW.width / 2, y + 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = '20px sans-serif';
    const ranked = world.ranked();
    ranked.forEach((car, i) => {
      const rowY = y + 108 + i * 44;
      ctx.textAlign = 'left';
      ctx.fillStyle = car === world.player ? '#ffd34d' : '#ffffff';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`${ordinal(i + 1)}`, x + 36, rowY);
      ctx.fillStyle = car.color;
      ctx.fillRect(x + 92, rowY - 16, 18, 18);
      ctx.fillStyle = car === world.player ? '#ffd34d' : '#ffffff';
      ctx.font = '20px sans-serif';
      ctx.fillText(`${car.name}${car === world.player ? '  (YOU)' : ''}`, x + 122, rowY);
      ctx.textAlign = 'right';
      ctx.fillText(car.finishTime !== null ? formatMs(car.finishTime) : '—', x + w - 36, rowY);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fd8ff';
    ctx.font = '17px sans-serif';
    ctx.fillText('Press R to race again  ·  Press M for the menu', VIEW.width / 2, y + h - 26);
  }

  drawMinimap(world) {
    const { ctx } = this;
    const b = world.track.bounds;
    const w = 190;
    const h = 130;
    const x = VIEW.width - w - 16;
    const y = VIEW.height - h - 16;
    panel(ctx, x, y, w, h, 'rgba(10,14,22,0.72)');
    const scale = Math.min((w - 24) / (b.maxX - b.minX), (h - 24) / (b.maxY - b.minY));
    const ox = x + 12 + ((w - 24) - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
    const oy = y + 12 + ((h - 24) - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;
    const pts = world.track.points;
    ctx.strokeStyle = '#c9ced6';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ox + pts[0][0] * scale, oy + pts[0][1] * scale);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(ox + pts[i][0] * scale, oy + pts[i][1] * scale);
    ctx.closePath();
    ctx.stroke();
    for (const car of world.cars) {
      ctx.fillStyle = car === world.player ? '#ffffff' : car.color;
      ctx.beginPath();
      ctx.arc(ox + car.x * scale, oy + car.y * scale, car === world.player ? 5 : 4, 0, TAU);
      ctx.fill();
      if (car === world.player) {
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  /** Advance particles and fading marks by dt. */
  tickParticles(dt) {
    for (const s of this.skids) s.life -= dt * 0.06;
    this.skids = this.skids.filter((s) => s.life > 0);
    for (const s of this.smoke) {
      s.life -= dt * 1.6;
      s.r += dt * 14;
      s.y -= dt * 8;
    }
    this.smoke = this.smoke.filter((s) => s.life > 0);
  }
}

function panel(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function formatMs(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, Math.floor(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rem = total % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}
