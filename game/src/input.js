// Keyboard and pointer input. Held keys give a move direction; one-shot presses (shoot,
// pass, start, pause, restart) are queued as bit flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. A mouse click on the
// ball is a shot towards the click; a click anywhere else on the pitch is a move target
// for the controlled player. Coordinates arrive in logical 1280x720 space via a scale
// callback the renderer supplies (the canvas is letterboxed, so raw pixels need mapping).
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SHOOT = 4;
export const ACTION_PASS = 8;
export const ACTION_RESTART = 16;
export const ACTION_MUTE = 32;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Space', 'Enter']);
const SHOOT = new Set(['KeyJ']);
const PASS = new Set(['KeyX', 'KeyK']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas, toLogical) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;
  let clickTarget = null;
  let clickShot = null;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SHOOT;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const point = toLogical(event.clientX, event.clientY);
    clickShot = point;
    clickTarget = point;
    actions |= ACTION_CONFIRM;
  });

  return {
    /** Unit move vector from the held keys, or null when no key is held. */
    keysVector() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      if (x === 0 && y === 0) return null;
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    sprinting() {
      return sprint;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click point (logical space), or null; consumed by the loop. */
    takeClick() {
      const shot = clickShot;
      const target = clickTarget;
      clickShot = null;
      clickTarget = null;
      return { shot, target };
    },
    clearClickTarget() {
      clickTarget = null;
    },
  };
}
