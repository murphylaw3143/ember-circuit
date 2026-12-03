// Ember Circuit — track geometry. A track is a closed loop of control points,
// sampled into a dense centreline with a Catmull-Rom spline. Everything the
// physics, the AI and the renderer need comes from this one module: the nearest
// centreline point to a car, the distance along the loop, and how sharp the road
// ahead is.

/** Sample a closed Catmull-Rom spline through `points` into `perSegment` points each. */
export function sampleLoop(points, perSegment = 24) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let t = 0; t < perSegment; t += 1) {
      const u = t / perSegment;
      const u2 = u * u;
      const u3 = u2 * u;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
      ]);
    }
  }
  return out;
}

export class Track {
  constructor(def) {
    this.def = def;
    this.halfWidth = def.halfWidth;
    // The loops are drawn a little smaller than their control points so a lap
    // takes about a minute and the whole track reads in one screenshot.
    const SCALE = 0.78;
    this.points = sampleLoop(def.points.map(([x, y]) => [x * SCALE, y * SCALE]));
    this.count = this.points.length;
    // Cumulative distance along the loop, in metres.
    this.cum = new Array(this.count + 1).fill(0);
    for (let i = 0; i < this.count; i += 1) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.cum[i + 1] = this.cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.cum[this.count];
    // Bounding box, for the minimap and the backdrop.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of this.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    this.bounds = { minX, minY, maxX, maxY };
  }

  /** Direction of the road at sample `i`, as a unit vector. */
  direction(i) {
    const a = this.points[(i - 1 + this.count) % this.count];
    const b = this.points[(i + 1) % this.count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  }

  /** How sharply the road bends `ahead` metres past sample `i` (radians per metre). */
  curvature(i, aheadMetres = 40) {
    const step = Math.max(1, Math.round((aheadMetres / this.length) * this.count));
    const d0 = this.direction(i);
    const d1 = this.direction((i + step) % this.count);
    const cross = d0[0] * d1[1] - d0[1] * d1[0];
    const dot = Math.max(-1, Math.min(1, d0[0] * d1[0] + d0[1] * d1[1]));
    const angle = Math.atan2(cross, dot);
    return Math.abs(angle) / aheadMetres;
  }

  /**
   * Nearest centreline sample to (x, y), searching around a hint index so it
   * stays cheap and never jumps across the loop. Returns { index, dist, along }
   * where `along` is the distance along the loop in metres.
   */
  nearest(x, y, hint = 0) {
    const span = 40;
    let best = hint;
    let bestD = Infinity;
    for (let k = -span; k <= span; k += 1) {
      const i = (((hint + k) % this.count) + this.count) % this.count;
      const p = this.points[i];
      const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // One wider sweep in case the hint was stale (a reset, a big shunt).
    if (bestD > this.halfWidth * this.halfWidth * 4) {
      for (let i = 0; i < this.count; i += 4) {
        const p = this.points[i];
        const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    const p = this.points[best];
    return { index: best, dist: Math.sqrt(bestD), along: this.cum[best], point: p };
  }

  /** Centreline point `metres` ahead of sample `i`, with an optional sideways offset. */
  pointAhead(i, metres, lateral = 0) {
    const step = Math.round((metres / this.length) * this.count);
    const j = (((i + step) % this.count) + this.count) % this.count;
    const p = this.points[j];
    const d = this.direction(j);
    return [p[0] - d[1] * lateral, p[1] + d[0] * lateral];
  }

  /** Where the start/finish line sits: sample 0, across the road. */
  startPose(slot = 0) {
    const p = this.points[0];
    const d = this.direction(0);
    // Grid slots: two columns, staggered backwards from the line.
    const col = slot % 2 === 0 ? -1 : 1;
    const row = Math.floor(slot / 2);
    const back = 26 + row * 30;
    const x = p[0] - d[0] * back - d[1] * col * this.halfWidth * 0.45;
    const y = p[1] - d[1] * back + d[0] * col * this.halfWidth * 0.45;
    return { x, y, angle: Math.atan2(d[1], d[0]) };
  }
}
