// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time. A goal
// pauses play for a short celebration, then the other team kicks off.
//
// ?seed=N fixes the crowd, the kickoff bounce and the shot wobble. ?shot=kickoff|cover|
// goal|fulltime (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot. ?quick=1 plays a 60-second match,
// for a fast full-time check.
import { MATCH, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT, createInput } from './input.js';
import { EVENT_BOUNCE, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_KICKOFF, createWorld } from './world.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const matchSeconds = params.get('quick') === '1' ? 60 : MATCH.seconds;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), matchSeconds);
const renderer = createRenderer(canvas, seed);
const audio = createAudio();
const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));

let screen = SCREEN_TITLE;
let timeMs = 0;

function announce(message) {
  status.textContent = message;
}

function runShot(name) {
  const scene = stageShot(name, world, createRandom(seed));
  screen = scene.screen;
  let painted = 0;
  function paint(now) {
    renderer.draw(world, screen, now);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    const delta = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    timeMs = now;
    if (screen !== SCREEN_PLAY) accumulator = 0;
    accumulator += delta;
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off' : 'Sound on');
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        audio.whistle(false);
        audio.blip();
        screen = SCREEN_PLAY;
        announce('Kick off! Harbour Rovers against the Ember Foxes.');
      }
    } else if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused');
      } else {
        const control = {
          keys: input.keysVector(),
          sprint: input.sprinting(),
          // Space shoots; a click shoots towards the click instead, so Space only
          // counts as a shot when the click did not already aim one.
          shoot: (actions & ACTION_SHOOT) !== 0 || ((actions & ACTION_CONFIRM) !== 0 && click.shot === null),
          pass: (actions & ACTION_PASS) !== 0,
          clickShot: click.shot,
        };
        while (accumulator >= STEP) {
          accumulator -= STEP;
          const events = world.step(STEP, control);
          control.shoot = false;
          control.pass = false;
          control.clickShot = null;
          if (events & EVENT_KICK) audio.kick(0.7);
          if (events & EVENT_BOUNCE) audio.bounce();
          if (events & EVENT_GOAL) {
            audio.cheer();
            audio.whistle(false);
            announce(world.state.celebrateText);
          }
          if (events & EVENT_KICKOFF) audio.whistle(false);
          if (events & EVENT_FULLTIME) {
            audio.whistle(true);
            screen = SCREEN_OVER;
            announce(`Full time. ${world.resultText()}`);
          }
        }
      }
    } else if (screen === SCREEN_PAUSED) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PLAY;
        announce('Back under way');
      }
    } else if (screen === SCREEN_OVER) {
      if (actions & (ACTION_RESTART | ACTION_CONFIRM)) {
        audio.unlock();
        world.reset();
        screen = SCREEN_PLAY;
        audio.whistle(false);
        announce('Kick off! Harbour Rovers against the Ember Foxes.');
      }
    }
    renderer.draw(world, screen, timeMs);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot !== null) runShot(shot);
else runGame();

// The play-test hook: the live state, the screen and the scoreboard, for automation.
window.__soccer = {
  get state() {
    return world.state;
  },
  get screen() {
    return screen;
  },
  clock() {
    return world.clockText();
  },
  half() {
    return world.halfText();
  },
};
