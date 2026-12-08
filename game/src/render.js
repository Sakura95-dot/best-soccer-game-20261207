// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The pitch has mowing stripes and marked areas, the stands hold a seeded crowd
// that bounces when a goal goes in, and the scoreboard, clock and stamina bar sit in the
// top bar. Flat shapes and canvas text; nothing here allocates per frame.
import { BALL, CROWD, FIELD, FONT, GOAL, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';
import { clamp } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, line: 32, bottom: 76 };
const CROWD_COLOURS = ['#e8d44d', '#e26d5a', '#7fb069', '#5aa9e6', '#f4f1de', '#c77dff', '#ff9f5a'];

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, crowdSeed) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const fonts = new Map();

  // The crowd: one dot per seat in the stands, placed once from the seed.
  const crowd = [];
  {
    let a = crowdSeed | 0;
    const rand = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let x = PITCH.x - 40; x < PITCH.x + PITCH.width + 40; x += CROWD.spacing) {
      for (let y = 8; y < PITCH.y - 14; y += CROWD.spacing) {
        if (rand() < 0.82) crowd.push({ x: x + rand() * 8, y: y + rand() * 6, c: CROWD_COLOURS[Math.floor(rand() * CROWD_COLOURS.length)], p: rand() * Math.PI * 2 });
      }
      for (let y = PITCH.y + PITCH.height + 14; y < FIELD.height - 8; y += CROWD.spacing) {
        if (rand() < 0.82) crowd.push({ x: x + rand() * 8, y: y + rand() * 6, c: CROWD_COLOURS[Math.floor(rand() * CROWD_COLOURS.length)], p: rand() * Math.PI * 2 });
      }
    }
    for (let y = PITCH.y; y < PITCH.y + PITCH.height; y += CROWD.spacing) {
      for (let x = 8; x < PITCH.x - GOAL.depth - 14; x += CROWD.spacing) {
        if (rand() < 0.82) crowd.push({ x: x + rand() * 8, y: y + rand() * 6, c: CROWD_COLOURS[Math.floor(rand() * CROWD_COLOURS.length)], p: rand() * Math.PI * 2 });
      }
      for (let x = PITCH.x + PITCH.width + GOAL.depth + 14; x < FIELD.width - 8; x += CROWD.spacing) {
        if (rand() < 0.82) crowd.push({ x: x + rand() * 8, y: y + rand() * 6, c: CROWD_COLOURS[Math.floor(rand() * CROWD_COLOURS.length)], p: rand() * Math.PI * 2 });
      }
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Map a client (mouse) point to logical 1280x720 coordinates. */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`.trim());
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawStands(cheer) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.strokeStyle = PALETTE.standLine;
    context.lineWidth = 1;
    for (let y = 24; y < FIELD.height; y += 34) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(FIELD.width, y);
      context.stroke();
    }
    for (const dot of crowd) {
      const bounce = cheer > 0 ? Math.abs(Math.sin(dot.p + cheer * 6)) * 7 * cheer : 0;
      context.fillStyle = dot.c;
      context.beginPath();
      context.arc(dot.x, dot.y - bounce, 4.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    const stripeW = PITCH.width / 12;
    for (let i = 0; i < 12; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      context.fillRect(PITCH.x + i * stripeW, PITCH.y, stripeW + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 72, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(x0, x0 + dir * 150), PITCH.y + 108, 150, PITCH.height - 216);
      context.strokeRect(Math.min(x0, x0 + dir * 62), PITCH.y + 192, 62, PITCH.height - 384);
      context.beginPath();
      context.arc(x0 + dir * 108, PITCH.y + PITCH.height / 2, 5, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs.
    for (const [cx, cy, a0] of [
      [PITCH.x, PITCH.y, 0],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 18, a0, a0 + Math.PI / 2);
      context.stroke();
    }
  }

  function drawGoals(world) {
    const top = world.goalMouthTop();
    const bottom = world.goalMouthBottom();
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      // Net: cross-hatched pale fill behind the line.
      context.fillStyle = PALETTE.net;
      context.fillRect(x0, top, GOAL.depth, bottom - top);
      context.strokeStyle = 'rgba(244, 247, 244, 0.35)';
      context.lineWidth = 1;
      for (let y = top + 8; y < bottom; y += 12) {
        context.beginPath();
        context.moveTo(x0, y);
        context.lineTo(x0 + GOAL.depth, y);
        context.stroke();
      }
      // Frame: two posts and the crossbar.
      context.strokeStyle = PALETTE.goalFrame;
      context.lineWidth = 5;
      context.strokeRect(x0, top, GOAL.depth, bottom - top);
      context.fillStyle = PALETTE.goalFrame;
      context.beginPath();
      context.arc(side === 0 ? PITCH.x : PITCH.x + PITCH.width, top, 5, 0, Math.PI * 2);
      context.arc(side === 0 ? PITCH.x : PITCH.x + PITCH.width, bottom, 5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayers(state) {
    for (const p of state.players) {
      const team = p.team === 'home' ? TEAMS.home : TEAMS.away;
      // Shadow.
      context.fillStyle = PALETTE.shadow;
      context.beginPath();
      context.ellipse(p.x + 3, p.y + PLAYER.radius - 3, PLAYER.radius, 6, 0, 0, Math.PI * 2);
      context.fill();
      // Kit: a circle with a darker band and a white number.
      context.fillStyle = team.colour;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = team.dark;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0.15 * Math.PI, 0.85 * Math.PI);
      context.fill();
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      context.stroke();
      text(String(p.number), p.x, p.y + 5, 14, team.number, 'center', '700');
      if (p.keeper) {
        text('GK', p.x, p.y - PLAYER.radius - 6, 11, PALETTE.text, 'center', '700');
      }
    }
    // The controlled Rover gets a white ring and a stamina arc.
    const controlled = state.players[state.controlled];
    if (controlled !== undefined) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(controlled.x, controlled.y, PLAYER.radius + 6, 0, Math.PI * 2);
      context.stroke();
      context.beginPath();
      context.moveTo(controlled.x, controlled.y - PLAYER.radius - 12);
      context.lineTo(controlled.x - 6, controlled.y - PLAYER.radius - 22);
      context.lineTo(controlled.x + 6, controlled.y - PLAYER.radius - 22);
      context.closePath();
      context.fillStyle = '#ffffff';
      context.fill();
      if (controlled.moveTarget !== null) {
        context.strokeStyle = 'rgba(255,255,255,0.6)';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(controlled.moveTarget.x, controlled.moveTarget.y, 8, 0, Math.PI * 2);
        context.stroke();
      }
    }
  }

  function drawBall(state, time) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 260) {
      // A short motion trail so the ball reads at speed.
      context.strokeStyle = 'rgba(248, 248, 242, 0.45)';
      context.lineWidth = 5;
      context.beginPath();
      context.moveTo(ball.x - (ball.vx / speed) * 34, ball.y - (ball.vy / speed) * 34);
      context.lineTo(ball.x, ball.y);
      context.stroke();
    }
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x + 2, ball.y + BALL.radius - 2, BALL.radius, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.ballMark;
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, ball.y, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    // Spinning pentagon marks.
    const spin = time * 0.004 * Math.min(1, speed / 300) + 0.6;
    context.fillStyle = PALETTE.ballMark;
    for (let i = 0; i < 3; i += 1) {
      const a = spin + (i * Math.PI * 2) / 3;
      context.beginPath();
      context.arc(ball.x + Math.cos(a) * 4.5, ball.y + Math.sin(a) * 4.5, 2, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawScoreboard(world, clock) {
    const s = world.state;
    context.fillStyle = 'rgba(11, 21, 36, 0.92)';
    context.fillRect(0, 0, FIELD.width, 64);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 64, FIELD.width, 2);
    text(TEAMS.home.name, 28, 40, 24, TEAMS.home.colour, 'left', '700');
    text(TEAMS.away.name, FIELD.width - 28, 40, 24, TEAMS.away.colour, 'right', '700');
    const score = scoreLabel(`${s.scoreHome} – ${s.scoreAway}`);
    text(score, FIELD.width / 2, 44, 34, PALETTE.text, 'center', '800');
    text(clockLabel(clock), FIELD.width / 2 - 110, 40, 24, PALETTE.accent, 'right', '700');
    text(world.halfText(), FIELD.width / 2 + 110, 40, 20, PALETTE.muted, 'left', '700');
    // Stamina bar for the controlled player, bottom left.
    const controlled = s.players[s.controlled];
    if (controlled !== undefined) {
      text('SPRINT', 28, FIELD.height - 30, 13, PALETTE.muted, 'left', '700');
      context.fillStyle = '#1d3454';
      context.fillRect(100, FIELD.height - 42, 140, 12);
      context.fillStyle = controlled.stamina > 25 ? '#7fd08a' : '#e26d5a';
      context.fillRect(100, FIELD.height - 42, 140 * clamp(controlled.stamina / PLAYER.staminaMax, 0, 1), 12);
      text('WASD move · SHIFT sprint · SPACE shoot · X pass · click ball to shoot, pitch to move', FIELD.width - 28, FIELD.height - 30, 13, PALETTE.muted, 'right');
    }
  }

  function drawGoalBanner(world) {
    const s = world.state;
    if (s.celebrate <= 0) return;
    const alpha = clamp(s.celebrate / 0.4, 0, 1);
    context.save();
    context.globalAlpha = alpha;
    context.fillStyle = 'rgba(11, 21, 36, 0.78)';
    context.fillRect(FIELD.width / 2 - 330, 250, 660, 110);
    context.strokeStyle = PALETTE.banner;
    context.lineWidth = 3;
    context.strokeRect(FIELD.width / 2 - 330, 250, 660, 110);
    text(s.celebrateText, FIELD.width / 2, 305, 40, PALETTE.banner, 'center', '800');
    text('The crowd is on its feet', FIELD.width / 2, 340, 18, PALETTE.text, 'center');
    context.restore();
  }

  function drawPanel(title, lines, prompt) {
    const height = 120 + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 44, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 22, PALETTE.accent, 'center', '700');
  }

  /** Paint one frame: stands, pitch, goals, players, ball, then the HUD or a panel. */
  function draw(world, screen, time) {
    const s = world.state;
    const cheer = s.celebrate > 0 ? clamp(s.celebrate / 2.6, 0, 1) : 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(cheer);
    drawPitch();
    drawGoals(world);
    drawPlayers(s);
    drawBall(s, time);
    if (screen === SCREEN_TITLE) {
      drawPanel('Harbour Cup', [
        'Harbour Rovers host the Ember Foxes in a 5-a-side derby.',
        'You are the ringed Rover. Chase the ball, pass it on,',
        'and shoot when the Foxes’ goal is in range. 90 minutes,',
        'two goals, one winner — or honours even at full time.',
        'Sprint with Shift, but watch the stamina bar.',
      ], 'Press Space or click to kick off');
      return;
    }
    drawScoreboard(world, world.clockText());
    drawGoalBanner(world);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The Rovers and the Foxes wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      drawPanel('Full time', [
        `${TEAMS.home.short} ${s.scoreHome} – ${s.scoreAway} ${TEAMS.away.short}`,
        world.resultText(),
        `Shots: Rovers ${s.shotsHome} · Foxes ${s.shotsAway}`,
      ], 'Press R or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical };
}
