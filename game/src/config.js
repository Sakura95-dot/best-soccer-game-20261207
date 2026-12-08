// Every tuning number, team identity and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. Harbour Rovers (teal, attack right) host the Ember Foxes (orange).
export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle; the stands and the scoreboard live outside it. */
export const PITCH = { x: 76, y: 118, width: 1128, height: 540 };
export const GOAL = { mouth: 132, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A real match lasts this long; the scoreboard clock maps it onto a 90-minute game. */
export const MATCH = { seconds: 120, minutes: 90 };

export const TEAMS = {
  home: { key: 'home', name: 'Harbour Rovers', short: 'HAR', colour: '#17a398', dark: '#0e6e66', number: '#eafaf7' },
  away: { key: 'away', name: 'Ember Foxes', short: 'EMB', colour: '#e8722a', dark: '#a34d16', number: '#fff3e8' },
};

export const PLAYER = {
  radius: 15,
  walk: 205,
  sprint: 315,
  accel: 1500,
  staminaMax: 100,
  staminaDrain: 34,
  staminaRegen: 16,
  staminaMinSprint: 12,
};

export const BALL = {
  radius: 9,
  friction: 1.35,
  stopSpeed: 12,
  shootSpeed: 760,
  passSpeed: 520,
  clearSpeed: 620,
};

export const GOALKEEPER = { rushDistance: 130, lineOffset: 34 };

export const PALETTE = {
  backdrop: '#0b1524',
  stand: '#12233a',
  standLine: '#1d3454',
  pitchA: '#2f9e4f',
  pitchB: '#2a8f47',
  line: '#eef6ee',
  goalFrame: '#f4f7f4',
  net: 'rgba(244, 247, 244, 0.55)',
  ball: '#f8f8f2',
  ballMark: '#22262b',
  panel: '#101d31',
  panelEdge: '#2a4368',
  text: '#eef3f8',
  muted: '#9db0c4',
  accent: '#f2c94c',
  banner: '#f2c94c',
  shadow: 'rgba(0, 0, 0, 0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Crowd dots drawn in the stands, seeded so the same seed draws the same crowd. */
export const CROWD = { top: 260, bottom: 260, left: 90, right: 90, spacing: 17 };
