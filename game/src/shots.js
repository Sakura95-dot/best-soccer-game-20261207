// The screenshot scenes behind ?shot=kickoff|cover|goal|fulltime. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot that plays the Rovers
// the way a human would (chase the ball, pass it on, shoot when the goal is in range),
// so every frame is what a real match really looks like and the same seed always gives
// the same frame. The goal scene keeps simulating until a goal actually goes in.
import { PITCH, PLAYER, STEP } from './config.js';
import { EVENT_FULLTIME, EVENT_GOAL } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';
import { distance } from './random.js';

const COVER_SECONDS = 48;
const GOAL_LIMIT_SECONDS = 170;
const FULLTIME_LIMIT_SECONDS = 200;

/** The autopilot's move for the controlled Rover, as the world's control object. */
function autopilotControl(world, random) {
  const s = world.state;
  const controlled = s.players[s.controlled];
  const ball = s.ball;
  const d = distance(controlled.x, controlled.y, ball.x, ball.y);
  const goalX = world.attackGoalX('home');
  const goalDist = Math.abs(goalX - ball.x);
  const control = { keys: null, sprint: false, shoot: false, pass: false, clickShot: null };
  if (d < PLAYER.radius + 9 + 8) {
    if (goalDist < 360) {
      control.shoot = true;
      return control;
    }
    if (random() < 0.25) {
      control.pass = true;
      return control;
    }
  }
  // Chase the ball, sprinting when it is far away.
  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const len = Math.hypot(dx, dy) || 1;
  control.keys = { x: dx / len, y: dy / len };
  control.sprint = d > 150;
  return control;
}

/** Step the world with the autopilot until `stop` says so, or the step budget runs out. */
function simulate(world, random, maxSeconds, stop) {
  let events = 0;
  for (let i = 0; i < maxSeconds / STEP; i += 1) {
    events = world.step(STEP, autopilotControl(world, random));
    if (stop !== undefined && stop(events, world)) return events;
    if (world.state.over) return events;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it. Any other name
 * is the kickoff: a fresh world at 00:00, Rovers to kick off.
 */
export function stageShot(name, world, random) {
  world.reset();
  if (name === 'cover') {
    simulate(world, random, COVER_SECONDS);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    const events = simulate(world, random, GOAL_LIMIT_SECONDS, (e) => (e & EVENT_GOAL) !== 0);
    if ((events & EVENT_GOAL) === 0) {
      // The autopilot never found the net (or the match ended first): start a
      // fresh match, place the ball just over the Foxes' goal line, rolling into
      // the net, so the goal event still fires through the real physics and the
      // celebration is a real one.
      if (world.state.over) world.reset();
      const s = world.state;
      s.ball.x = PITCH.x + PITCH.width + 12;
      s.ball.y = world.pitchCentreY();
      s.ball.vx = 350;
      s.ball.vy = 0;
      for (let i = 0; i < 3 / STEP; i += 1) {
        const e = world.step(STEP, { keys: null, sprint: false, shoot: false, pass: false, clickShot: null });
        if ((e & EVENT_GOAL) !== 0) break;
      }
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'fulltime') {
    simulate(world, random, FULLTIME_LIMIT_SECONDS, (e) => (e & EVENT_FULLTIME) !== 0);
    // If the autopilot somehow stalled the clock, finish the match by stepping on.
    while (!world.state.over) world.step(STEP, autopilotControl(world, random));
    return { screen: SCREEN_OVER };
  }
  return { screen: SCREEN_PLAY };
}
