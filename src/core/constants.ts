// Fixed logical play area and all gameplay constants.
// Positions, sizes, and speeds are in logical pixels (1280 x 720, origin top-left).

export const FIELD_W = 1280;
export const FIELD_H = 720;

// Paddles: rounded bars 16 x 110, vertical only, clamped so they stay on field.
export const PADDLE_W = 16;
export const PADDLE_H = 110;
export const PADDLE_HALF_H = PADDLE_H / 2; // 55
export const PADDLE_SPEED = 720; // px/s while a movement key is held
export const AI_SPEED = 560; // px/s max for the Solo opponent
export const PADDLE_CLAMP_MIN = PADDLE_HALF_H; // 55
export const PADDLE_CLAMP_MAX = FIELD_H - PADDLE_HALF_H; // 665

// Paddle center x.
export const LEFT_PADDLE_CX = 56; // x in [48, 64]
export const RIGHT_PADDLE_CX = 1224; // x in [1216, 1232]

// Ball.
export const BALL_R = 11;
export const SERVE_SPEED = 520; // px/s
export const SPEED_MULT = 1.04; // per paddle hit
export const SPEED_CAP = 980; // px/s
export const SPIN_GAIN = 0.85; // spin added per (px/s) of paddle velocity
export const SPIN_MAX = 900;
export const SPIN_HALF_LIFE = 0.8; // s, exponential decay toward zero

// Fixed simulation timestep: 120 Hz.
export const DT = 1 / 120;
export const FIXED_HZ = 120;

// Countdown before a serve (seconds).
export const COUNTDOWN_TIME = 1.0;

// Match rules.
export const WIN_SCORE = 11;
export const WIN_MARGIN = 2;

// Serve angle limits (degrees off horizontal).
export const SERVE_MAX_ANGLE = 30;

// Obstacles: rounded bars 20 x 140 -> half-extents (10, 70).
export const OB_HALF_W = 10;
export const OB_HALF_H = 70;
export const OB_A_BASE = { x: 490, y: 220 };
export const OB_B_BASE = { x: 790, y: 500 };
export const OB_AMP = 80; // px vertical oscillation amplitude
export const OB_PERIOD = 3.6; // s
export const OB_ROT_DEG_PER_S = 60; // continuous rotation

// Motion trail: fixed slice of recent travel time.
export const TRAIL_TIME = 0.12; // s

// Palette.
export const COLORS = {
  bg: "#0b0e14",
  p1: "#3ae7c4",
  p2: "#ff5c8a",
  ball: "#f2f5f7",
  obstacle: "#ffb454",
  net: "#243044",
  text: "#e6edf3",
  textDim: "#8a94a6",
} as const;
