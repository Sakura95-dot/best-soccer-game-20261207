// The game's rules and state, with no drawing and no browser in it: two 5-a-side teams
// (a goalkeeper and four outfielders each), ball physics, the match clock, stamina, the
// simple AI that runs the Foxes and the Rovers' off-ball players, goals, kickoffs and
// full time. step() advances one fixed step and returns what happened as bit flags, so
// the caller can react (sounds, banners) without the world knowing about screens.
import { BALL, FIELD, GOAL, GOALKEEPER, MATCH, PITCH, PLAYER, TEAMS } from './config.js';
import { clamp, distance } from './random.js';

export const EVENT_GOAL = 1;
export const EVENT_KICK = 2;
export const EVENT_FULLTIME = 4;
export const EVENT_BOUNCE = 8;
export const EVENT_KICKOFF = 16;

export const TEAM_HOME = 'home';
export const TEAM_AWAY = 'away';

/** Formation spots, as fractions of the pitch, for a team attacking right. */
const SPOTS = [
  { x: 0.05, y: 0.5 }, // goalkeeper
  { x: 0.28, y: 0.22 },
  { x: 0.28, y: 0.78 },
  { x: 0.52, y: 0.3 },
  { x: 0.52, y: 0.7 },
];

function spotFor(team, index, flip) {
  const spot = SPOTS[index];
  const x = flip ? 1 - spot.x : spot.x;
  return { x: PITCH.x + x * PITCH.width, y: PITCH.y + spot.y * PITCH.height };
}

function makePlayer(team, index, flip) {
  const spot = spotFor(team, index, flip);
  return {
    team,
    index,
    number: index + 1,
    keeper: index === 0,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    homeX: spot.x,
    homeY: spot.y,
    // The goalkeeper is deliberately the slowest player on the pitch: a well-hit
    // shot from inside the box beats him, which is what makes goals possible.
    maxSpeed: index === 0 ? 135 : PLAYER.walk,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    // Seconds until this player may kick again: one press is one kick, and the
    // autopilot holding "shoot" cannot machine-gun the ball (or the shot count).
    kickCooldown: 0,
    // Seconds until the AI will shoot again: without it, a forward standing on
    // a rebound shoots every kick cycle and the shot count goes absurd.
    shootCooldown: 0,
    moveTarget: null,
  };
}

export function createWorld(random, matchSeconds) {
  const state = {
    players: [],
    ball: { x: 0, y: 0, vx: 0, vy: 0 },
    scoreHome: 0,
    scoreAway: 0,
    elapsed: 0,
    matchSeconds: matchSeconds ?? MATCH.seconds,
    over: false,
    celebrate: 0,
    celebrateScorer: null,
    celebrateText: '',
    kickoffTeam: TEAM_HOME,
    controlled: 3,
    shotsHome: 0,
    shotsAway: 0,
    lastTouch: null,
  };

  function pitchCentreY() {
    return PITCH.y + PITCH.height / 2;
  }

  function resetPositions(kickoffTeam) {
    state.players = [];
    for (let i = 0; i < 5; i += 1) state.players.push(makePlayer(TEAM_HOME, i, false));
    for (let i = 0; i < 5; i += 1) state.players.push(makePlayer(TEAM_AWAY, i, true));
    // The kickoff team's striker starts on the ball; the other striker waits outside
    // the centre circle.
    const striker = state.players.find((p) => p.team === kickoffTeam && p.index === 3);
    striker.x = PITCH.x + PITCH.width / 2 - (kickoffTeam === TEAM_HOME ? 26 : -26);
    striker.y = pitchCentreY();
    const other = state.players.find((p) => p.team !== kickoffTeam && p.index === 3);
    other.x = PITCH.x + PITCH.width / 2 + (kickoffTeam === TEAM_HOME ? 90 : -90);
    state.ball.x = PITCH.x + PITCH.width / 2;
    state.ball.y = pitchCentreY();
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.kickoffTeam = kickoffTeam;
    state.controlled = striker.index + (kickoffTeam === TEAM_HOME ? 0 : 5);
    for (const p of state.players) p.moveTarget = null;
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.elapsed = 0;
    state.over = false;
    state.celebrate = 0;
    state.celebrateScorer = null;
    state.celebrateText = '';
    state.shotsHome = 0;
    state.shotsAway = 0;
    state.lastTouch = null;
    resetPositions(TEAM_HOME);
  }

  function goalMouthTop() {
    return pitchCentreY() - GOAL.mouth / 2;
  }

  function goalMouthBottom() {
    return pitchCentreY() + GOAL.mouth / 2;
  }

  function attackGoalX(team) {
    return team === TEAM_HOME ? PITCH.x + PITCH.width : PITCH.x;
  }

  function ownGoalX(team) {
    return team === TEAM_HOME ? PITCH.x : PITCH.x + PITCH.width;
  }

  function nearestToBall(team, excludeKeeper) {
    let best = null;
    let bestDist = Infinity;
    for (const p of state.players) {
      if (p.team !== team) continue;
      if (excludeKeeper && p.keeper) continue;
      const d = distance(p.x, p.y, state.ball.x, state.ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return { player: best, dist: bestDist };
  }

  function steer(player, tx, ty, dt, sprint) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) {
      player.vx *= Math.max(0, 1 - 8 * dt);
      player.vy *= Math.max(0, 1 - 8 * dt);
      player.sprinting = false;
      return;
    }
    const wantSprint = sprint && player.stamina > PLAYER.staminaMinSprint && d > 60;
    const speed = wantSprint ? PLAYER.sprint : player.maxSpeed;
    const targetVx = (dx / d) * speed;
    const targetVy = (dy / d) * speed;
    player.vx += clamp(targetVx - player.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.vy += clamp(targetVy - player.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.sprinting = wantSprint;
    if (wantSprint) player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }

  function movePlayer(player, dt) {
    player.x = clamp(player.x + player.vx * dt, PITCH.x - 4, PITCH.x + PITCH.width + 4);
    player.y = clamp(player.y + player.vy * dt, PITCH.y - 4, PITCH.y + PITCH.height + 4);
  }

  /** Kick the ball from `player` towards (tx, ty) with the given speed. */
  function kickBall(player, tx, ty, speed) {
    if (player.kickCooldown > 0) return 0;
    player.kickCooldown = 0.45;
    let dx = tx - state.ball.x;
    let dy = ty - state.ball.y;
    // A kick aimed at the ball itself (a click right on it) goes away from the
    // kicker instead of nowhere.
    if (Math.hypot(dx, dy) < 1) {
      dx = state.ball.x - player.x;
      dy = state.ball.y - player.y;
    }
    const d = Math.hypot(dx, dy) || 1;
    state.ball.vx = (dx / d) * speed;
    state.ball.vy = (dy / d) * speed;
    state.lastTouch = player.team;
    return EVENT_KICK;
  }

  function shoot(player) {
    const goalX = attackGoalX(player.team);
    const cy = pitchCentreY();
    // Aim at the far post, with a little seeded wobble so not every shot is identical.
    const aimY = cy + (player.y < cy ? 1 : -1) * (GOAL.mouth / 2 - 14) + (random() - 0.5) * 24;
    const kicked = kickBall(player, goalX, aimY, BALL.shootSpeed);
    if (kicked !== 0) {
      if (player.team === TEAM_HOME) state.shotsHome += 1;
      else state.shotsAway += 1;
    }
    return kicked;
  }

  function pass(player) {
    let best = null;
    let bestScore = -Infinity;
    // Prefer a forward pass; if every teammate is behind the ball, pass back to
    // the nearest one rather than standing on it.
    for (const round of [true, false]) {
      for (const mate of state.players) {
        if (mate.team !== player.team || mate === player) continue;
        const forward = player.team === TEAM_HOME ? mate.x - player.x : player.x - mate.x;
        if (round && forward < -40) continue;
        const d = distance(player.x, player.y, mate.x, mate.y);
        const score = forward * 1.4 - d * 0.4 + (mate.index >= 3 ? 60 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = mate;
        }
      }
      if (best !== null) break;
    }
    if (best === null) return 0;
    // Lead the receiver slightly in the direction they are moving.
    return kickBall(player, best.x + best.vx * 0.25, best.y + best.vy * 0.25, BALL.passSpeed);
  }

  /** The AI mind for one player: chase the ball, hold shape, or guard the goal. */
  function aiTarget(player) {
    const ball = state.ball;
    const { player: closest, dist } = nearestToBall(player.team, true);
    const isClosest = closest === player;
    if (player.keeper) {
      const gx = ownGoalX(player.team) + (player.team === TEAM_HOME ? GOALKEEPER.lineOffset : -GOALKEEPER.lineOffset);
      const ballNear = distance(ball.x, ball.y, gx, player.y) < GOALKEEPER.rushDistance + 60;
      if (ballNear && dist < 110) return { x: ball.x, y: ball.y, sprint: true };
      return { x: gx, y: clamp(ball.y, goalMouthTop() - 30, goalMouthBottom() + 30), sprint: false };
    }
    if (isClosest) {
      // Press the ball; when close enough, shoot if the goal is near, else dribble on.
      if (dist < PLAYER.radius + BALL.radius + 6) {
        const goalDist = Math.abs(attackGoalX(player.team) - ball.x);
        if (goalDist < 340 && player.shootCooldown <= 0) return { shoot: true };
        // Dribble towards the goal: run at the ball and let contact carry it.
        return { x: ball.x + (attackGoalX(player.team) > ball.x ? 30 : -30), y: ball.y, sprint: dist > 120 };
      }
      return { x: ball.x, y: ball.y, sprint: dist > 140 };
    }
    // Off the ball: hold a shape that drifts a little towards the play.
    const drift = clamp((ball.x - (PITCH.x + PITCH.width / 2)) * 0.18, -90, 90);
    const driftY = clamp((ball.y - pitchCentreY()) * 0.12, -50, 50);
    return { x: player.homeX + drift, y: player.homeY + driftY, sprint: false };
  }

  function stepBall(dt) {
    const ball = state.ball;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.max(0, 1 - BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
      ball.vx = 0;
      ball.vy = 0;
    }
    let bounced = false;
    const top = PITCH.y + BALL.radius;
    const bottom = PITCH.y + PITCH.height - BALL.radius;
    if (ball.y < top) {
      ball.y = top;
      ball.vy = Math.abs(ball.vy) * 0.55;
      bounced = true;
    } else if (ball.y > bottom) {
      ball.y = bottom;
      ball.vy = -Math.abs(ball.vy) * 0.55;
      bounced = true;
    }
    const inMouth = ball.y > goalMouthTop() && ball.y < goalMouthBottom();
    const leftLine = PITCH.x - BALL.radius;
    const rightLine = PITCH.x + PITCH.width + BALL.radius;
    if (ball.x < leftLine) {
      if (inMouth) {
        // Inside the mouth the ball rolls into the net; the goal counts once it is
        // a goal's depth past the line, and the back of the net stops it.
        if (ball.x < PITCH.x - GOAL.depth) return 'goal-away';
        if (ball.x < PITCH.x - GOAL.depth - BALL.radius) {
          ball.x = PITCH.x - GOAL.depth - BALL.radius;
          ball.vx = Math.abs(ball.vx) * 0.3;
        }
      } else {
        ball.x = leftLine;
        ball.vx = Math.abs(ball.vx) * 0.55;
        bounced = true;
      }
    } else if (ball.x > rightLine) {
      if (inMouth) {
        if (ball.x > PITCH.x + PITCH.width + GOAL.depth) return 'goal-home';
        if (ball.x > PITCH.x + PITCH.width + GOAL.depth + BALL.radius) {
          ball.x = PITCH.x + PITCH.width + GOAL.depth + BALL.radius;
          ball.vx = -Math.abs(ball.vx) * 0.3;
        }
      } else {
        ball.x = rightLine;
        ball.vx = -Math.abs(ball.vx) * 0.55;
        bounced = true;
      }
    }
    // The goal frame: outside the mouth the ball bounces off the goal line.
    if (!inMouth) {
      if (ball.x < PITCH.x + BALL.radius && ball.vx < 0) {
        ball.x = PITCH.x + BALL.radius;
        ball.vx = Math.abs(ball.vx) * 0.55;
        bounced = true;
      } else if (ball.x > PITCH.x + PITCH.width - BALL.radius && ball.vx > 0) {
        ball.x = PITCH.x + PITCH.width - BALL.radius;
        ball.vx = -Math.abs(ball.vx) * 0.55;
        bounced = true;
      }
    }
    return bounced ? 'bounce' : null;
  }

  function stepPlayers(dt, control, shootPressed, passPressed) {
    let events = 0;
    // The controlled Rover is whoever is nearest the ball among the home outfielders,
    // with hysteresis: control only switches when another Rover is clearly nearer
    // (40px) or the current one is far from the ball, so the ring does not jump
    // between players in the middle of a scramble.
    const { player: nearest, dist: nearestDist } = nearestToBall(TEAM_HOME, true);
    if (nearest !== null) {
      const current = state.players[state.controlled];
      const currentDist = current === undefined ? Infinity : distance(current.x, current.y, state.ball.x, state.ball.y);
      if (nearest !== current && (nearestDist < currentDist - 40 || currentDist > 150)) {
        state.controlled = state.players.indexOf(nearest);
      }
    }
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      p.kickCooldown = Math.max(0, p.kickCooldown - dt);
      p.shootCooldown = Math.max(0, p.shootCooldown - dt);
      const isControlled = i === state.controlled;
      if (p.team === TEAM_HOME && isControlled) {
        let moved = false;
        if (control.keys !== null) {
          const sprint = control.sprint && p.stamina > PLAYER.staminaMinSprint;
          // Steer towards a point well ahead of the player, so the sprint check
          // inside steer() (which needs a distant target) can engage.
          const tx = p.x + control.keys.x * 120;
          const ty = p.y + control.keys.y * 120;
          steer(p, tx, ty, dt, sprint);
          p.moveTarget = null;
          moved = true;
        } else if (p.moveTarget !== null) {
          steer(p, p.moveTarget.x, p.moveTarget.y, dt, false);
          if (distance(p.x, p.y, p.moveTarget.x, p.moveTarget.y) < 10) p.moveTarget = null;
          moved = true;
        }
        if (!moved) {
          p.vx *= Math.max(0, 1 - 8 * dt);
          p.vy *= Math.max(0, 1 - 8 * dt);
          p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
          p.sprinting = false;
        }
        const ballDist = distance(p.x, p.y, state.ball.x, state.ball.y);
        if (ballDist < PLAYER.radius + BALL.radius + 8) {
          if (shootPressed) events |= shoot(p);
          else if (passPressed) events |= pass(p);
        }
      } else {
        // A Rover you clicked still runs to the click even after control has
        // switched to a teammate nearer the ball: an order is an order.
        if (p.team === TEAM_HOME && p.moveTarget !== null) {
          steer(p, p.moveTarget.x, p.moveTarget.y, dt, false);
          if (distance(p.x, p.y, p.moveTarget.x, p.moveTarget.y) < 10) p.moveTarget = null;
        } else {
          const mind = aiTarget(p);
          if (mind.shoot) {
            p.shootCooldown = 2.5;
            events |= shoot(p);
          } else steer(p, mind.x, mind.y, dt, mind.sprint);
        }
      }
      movePlayer(p, dt);
      // Contact: the ball stays glued just ahead of a running player, in the
      // direction they are running, so dribbling carries it where the player is
      // going instead of wherever the first touch sent it. A loose ball rolling
      // into a still player is trapped rather than bounced away.
      const overlap = distance(p.x, p.y, state.ball.x, state.ball.y) < PLAYER.radius + BALL.radius;
      if (overlap) {
        const dx = state.ball.x - p.x;
        const dy = state.ball.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const runSpeed = Math.hypot(p.vx, p.vy);
        const dirX = runSpeed > 40 ? p.vx / runSpeed : dx / d;
        const dirY = runSpeed > 40 ? p.vy / runSpeed : dy / d;
        state.ball.x = p.x + dirX * (PLAYER.radius + BALL.radius);
        state.ball.y = p.y + dirY * (PLAYER.radius + BALL.radius);
        state.ball.vx = p.vx * 1.15 + dirX * 30;
        state.ball.vy = p.vy * 1.15 + dirY * 30;
        state.lastTouch = p.team;
      }
    }
    return events;
  }

  function goalScored(team) {
    if (team === TEAM_HOME) state.scoreHome += 1;
    else state.scoreAway += 1;
    state.celebrate = 2.6;
    state.celebrateScorer = team;
    const name = team === TEAM_HOME ? TEAMS.home.name : TEAMS.away.name;
    const score = `${state.scoreHome} – ${state.scoreAway}`;
    state.celebrateText = `GOAL! ${name} — ${score}`;
    return EVENT_GOAL;
  }

  /**
   * One fixed step. `control` carries the human's keys ({keys, sprint}), a click shot
   * target, and the one-shot shoot/pass flags. Returns EVENT_* flags.
   */
  function step(dt, control) {
    if (state.over) return 0;
    let events = 0;
    if (state.celebrate > 0) {
      state.celebrate = Math.max(0, state.celebrate - dt);
      if (state.celebrate === 0) {
        resetPositions(state.celebrateScorer === TEAM_HOME ? TEAM_AWAY : TEAM_HOME);
        events |= EVENT_KICKOFF;
      }
      // The ball sits still in the net while the crowd cheers; players jog back.
      for (const p of state.players) {
        steer(p, p.homeX, p.homeY, dt, false);
        movePlayer(p, dt);
      }
      return events;
    }
    state.elapsed += dt;
    if (control.clickShot !== null && control.clickShot !== undefined) {
      const controlled = state.players[state.controlled];
      if (controlled !== undefined) {
        const d = distance(controlled.x, controlled.y, state.ball.x, state.ball.y);
        const clickToBall = distance(control.clickShot.x, control.clickShot.y, state.ball.x, state.ball.y);
        // Clicking on the ball kicks it towards the click; clicking anywhere else
        // sends your player running there. (Space always shoots at the goal.)
        if (d < PLAYER.radius + BALL.radius + 10 && clickToBall < 90) {
          events |= kickBall(controlled, control.clickShot.x, control.clickShot.y, BALL.shootSpeed * 0.85);
        } else {
          controlled.moveTarget = control.clickShot;
        }
      }
    }
    events |= stepPlayers(dt, control, control.shoot, control.pass);
    const ballResult = stepBall(dt);
    if (ballResult === 'goal-home') events |= goalScored(TEAM_HOME);
    else if (ballResult === 'goal-away') events |= goalScored(TEAM_AWAY);
    else if (ballResult === 'bounce' && Math.hypot(state.ball.vx, state.ball.vy) > 120) events |= EVENT_BOUNCE;
    if (state.elapsed >= state.matchSeconds) {
      state.over = true;
      state.elapsed = state.matchSeconds;
      events |= EVENT_FULLTIME;
    }
    return events;
  }

  /** Match clock in minutes:seconds of the 90-minute game the scoreboard shows. */
  function clockText() {
    const minutes = Math.floor((state.elapsed / state.matchSeconds) * MATCH.minutes);
    const seconds = Math.floor((((state.elapsed / state.matchSeconds) * MATCH.minutes) % 1) * 60);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function halfText() {
    if (state.over) return 'FULL TIME';
    const minutes = (state.elapsed / state.matchSeconds) * MATCH.minutes;
    return minutes < 45 ? '1ST HALF' : '2ND HALF';
  }

  function resultText() {
    if (state.scoreHome > state.scoreAway) return `${TEAMS.home.name} win it ${state.scoreHome}–${state.scoreAway}!`;
    if (state.scoreAway > state.scoreHome) return `${TEAMS.away.name} win it ${state.scoreAway}–${state.scoreHome}!`;
    return `Honours even at ${state.scoreHome}–${state.scoreAway}.`;
  }

  reset();
  return {
    state,
    reset,
    step,
    shoot,
    pass,
    clockText,
    halfText,
    resultText,
    goalMouthTop,
    goalMouthBottom,
    pitchCentreY,
    attackGoalX,
  };
}
