// Ember Circuit — configuration: cars, tracks, race rules and tuning.
// Every number here is ours: an original arcade racer, no borrowed content.

export const VIEW = { width: 1280, height: 720 };

export const RACE = {
  laps: 3,
  racers: 4,
  countdownMs: 3000,
  // World units are metres; 1 m/s reads as 3.6 km/h on the speedometer.
  kmh: 3.6,
};

// The three cars you can pick. Each plays differently: one launches hard, one is
// fastest on the straights, one holds the road through corners.
export const CARS = [
  {
    id: 'spark',
    name: 'Spark',
    blurb: 'Quick launch, nimble in corners',
    color: '#ff7a1a',
    dark: '#c24e00',
    accel: 17.5,
    topSpeed: 56,
    grip: 1.18,
    turn: 2.5,
  },
  {
    id: 'comet',
    name: 'Comet',
    blurb: 'Fastest on the straights',
    color: '#2f7bff',
    dark: '#174a9e',
    accel: 15.0,
    topSpeed: 64,
    grip: 1.0,
    turn: 2.25,
  },
  {
    id: 'atlas',
    name: 'Atlas',
    blurb: 'Planted grip, forgiving to drive',
    color: '#22b573',
    dark: '#0e7a48',
    accel: 14.0,
    topSpeed: 58,
    grip: 1.38,
    turn: 2.15,
  },
];

// Rival cars the AI drives (colours only; their tuning is in ai.js).
export const RIVALS = [
  { name: 'Vex', color: '#e33e5f', dark: '#8f1d33' },
  { name: 'Pip', color: '#f5c542', dark: '#9c7410' },
  { name: 'Nox', color: '#9b59d0', dark: '#5e2a86' },
];

// Two tracks. Each is a closed loop of control points; tracks.js samples them
// into a smooth centreline with a Catmull-Rom spline.
export const TRACKS = [
  {
    id: 'sunset',
    name: 'Sunset Loop',
    blurb: 'Fast sweepers, one hairpin that rewards braking early',
    halfWidth: 34,
    points: [
      [0, -520], [260, -520], [520, -430], [640, -220], [560, 0],
      [640, 260], [480, 470], [180, 520], [-180, 520], [-480, 470],
      [-640, 260], [-560, 0], [-640, -220], [-520, -430], [-260, -520],
    ],
  },
  {
    id: 'ridge',
    name: 'Ember Ridge',
    blurb: 'Twisty S-curves where grip beats top speed',
    halfWidth: 30,
    points: [
      [0, -480], [300, -500], [560, -380], [620, -140], [380, -40],
      [180, -160], [-40, -260], [-320, -180], [-560, -320], [-640, -80],
      [-420, 120], [-180, 60], [40, 220], [320, 320], [600, 220],
      [620, 430], [300, 520], [-40, 470], [-360, 520], [-620, 380],
      [-560, 120], [-380, -60],
    ],
  },
];

// Look and feel.
export const LOOK = {
  grassA: '#3f9e4d',
  grassB: '#379245',
  asphalt: '#3a3f4a',
  asphaltEdge: '#e8e8e8',
  curbA: '#e23b3b',
  curbB: '#f5f5f5',
  startLine: '#111111',
  tree: '#1f7a33',
  treeDark: '#166127',
  sand: '#e0c98f',
};
