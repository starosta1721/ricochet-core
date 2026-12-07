import './style.css';
import type { GameState, Ball, Block, Particle, FloatingText, ThemeId } from './types/game';
import { THEMES } from './config/themes';
import { Renderer } from './ui/renderer';
import { Physics } from './core/physics';
import { Spawner } from './core/spawner';

const BALL_RADIUS = 8;
const BALL_SPEED = 780;
const LAUNCH_INTERVAL = 0.075;
const SPEED_UP_MULTIPLIER = 2.5;
const MIN_AIM_ANGLE = (12 * Math.PI) / 180;
const HIGH_SCORE_KEY = 'ricochet_core_high_score';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas element not found');
}

const renderer = new Renderer(canvas);

function loadHighScore(): number {
  try {
    const saved = window.localStorage.getItem(HIGH_SCORE_KEY);
    const parsed = saved ? Number.parseInt(saved, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_KEY, String(score));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

const state: GameState = {
  phase: 'AIMING',
  score: 0,
  highScore: loadHighScore(),
  round: 1,
  ballsCount: 1,
  ballsReady: 1,
  ballsInFlight: 0,
  pendingBalls: 0,
  launchPos: { x: 270, y: Physics.BOTTOM_THRESHOLD - BALL_RADIUS },
  nextLaunchX: null,
  aimVector: { x: 0, y: -1 },
  isAiming: false,
  theme: 'CYBER_NEON',
  soundEnabled: true,
  musicEnabled: true,
  isSpeedUp: false,
  speedMultiplier: 1,
  launchTimer: 0,
  ballsToLaunch: 0
};

let balls: Ball[] = [];
let blocks: Block[] = [];
let particles: Particle[] = [];
let floatingTexts: FloatingText[] = [];
let isPointerDown = false;
let activePointerId: number | null = null;

function syncBalls(): void {
  const targetPoolSize = Math.max(state.ballsCount + 5, 10);
  while (balls.length < targetPoolSize) {
    balls.push({
      id: balls.length,
      x: state.launchPos.x,
      y: state.launchPos.y,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      active: false
    });
  }
}

function initGame(): void {
  state.score = 0;
  state.round = 1;
  state.ballsCount = 1;
  state.ballsReady = 1;
  state.ballsInFlight = 0;
  state.pendingBalls = 0;
  state.ballsToLaunch = 0;
  state.launchTimer = 0;
  state.isSpeedUp = false;
  state.speedMultiplier = 1;
  state.isAiming = false;
  state.nextLaunchX = null;
  state.launchPos = { x: 270, y: Physics.BOTTOM_THRESHOLD - BALL_RADIUS };
  state.aimVector = { x: 0, y: -1 };
  state.phase = 'AIMING';

  balls = [];
  blocks = [];
  particles = [];
  floatingTexts = [];
  isPointerDown = false;
  activePointerId = null;

  syncBalls();
  Spawner.spawnRow(blocks, state.round);
}

function spawnHitParticles(x: number, y: number, color: string, count: number): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 70 + Math.random() * 170;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      size: 2 + Math.random() * 2.5,
      alpha: 1,
      decay: 2.2 + Math.random() * 1.4
    });
  }
}

function spawnFloatingText(x: number, y: number, text: string, color: string): void {
  floatingTexts.push({
    id: `ft_${Date.now()}_${Math.random()}`,
    x,
    y,
    text,
    color,
    alpha: 1,
    vy: -55,
    life: 0.85
  });
}

function updateEffects(dt: number): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.alpha -= p.decay * dt;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
    }
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.life -= dt;
    ft.alpha = Math.max(0, ft.life / 0.85);
    if (ft.life <= 0) {
      floatingTexts.splice(i, 1);
    }
  }
}

function updateAimFromLogical(lx: number, ly: number): void {
  const dx = lx - state.launchPos.x;
  const dy = ly - state.launchPos.y;

  // Cancel aim if pointer is dragged below the launch line
  if (dy >= -18) {
    state.isAiming = false;
    return;
  }

  const rawAngle = Math.atan2(dy, dx);
  const minAngle = -Math.PI + MIN_AIM_ANGLE;
  const maxAngle = -MIN_AIM_ANGLE;
  const clampedAngle = Math.max(minAngle, Math.min(maxAngle, rawAngle));

  state.aimVector = {
    x: Math.cos(clampedAngle),
    y: Math.sin(clampedAngle)
  };
  state.isAiming = true;
}

function startShooting(): void {
  state.phase = 'SHOOTING';
  state.ballsReady = 0;
  state.ballsToLaunch = state.ballsCount;
  state.nextLaunchX = null;
  state.launchTimer = LAUNCH_INTERVAL; // Launch first ball immediately
  syncBalls();
}

function launchSingleBall(): void {
  const ball = balls.find((b) => !b.active);
  if (!ball) return;

  ball.x = state.launchPos.x;
  ball.y = state.launchPos.y;
  ball.vx = state.aimVector.x * BALL_SPEED;
  ball.vy = state.aimVector.y * BALL_SPEED;
  ball.active = true;

  state.ballsInFlight++;
  state.ballsToLaunch--;
}

function endTurn(): void {
  state.isSpeedUp = false;
  state.speedMultiplier = 1;

  state.ballsCount += state.pendingBalls;
  state.pendingBalls = 0;

  if (state.nextLaunchX !== null) {
    state.launchPos.x = state.nextLaunchX;
    state.nextLaunchX = null;
  }

  state.ballsReady = state.ballsCount;
  state.round++;
  saveHighScore(state.highScore);

  const isGameOver = Spawner.advanceTurn(blocks, state.round);
  syncBalls();

  if (isGameOver) {
    state.phase = 'GAME_OVER';
    isPointerDown = false;
    activePointerId = null;
  } else {
    state.phase = 'AIMING';
  }
}

function cycleTheme(): void {
  const themes: ThemeId[] = ['CYBER_NEON', 'MINIMAL_GOLD', 'RETRO_ARCADE'];
  const currentIndex = themes.indexOf(state.theme);
  state.theme = themes[(currentIndex + 1) % themes.length];
}

function releasePointer(pointerId?: number): void {
  if (pointerId !== undefined && activePointerId !== null && pointerId !== activePointerId) {
    return;
  }
  if (!isPointerDown) return;

  isPointerDown = false;
  activePointerId = null;
  state.isSpeedUp = false;
  state.speedMultiplier = 1;

  if (state.phase === 'AIMING' && state.isAiming) {
    state.isAiming = false;
    startShooting();
  } else {
    state.isAiming = false;
  }
}

// Unified PointerEvents controls (mouse & touch)
canvas.addEventListener('pointerdown', (e: PointerEvent) => {
  const logical = renderer.screenToLogical(e.clientX, e.clientY);

  // Theme switcher pills work in any game phase
  const clickedTheme = renderer.hitTestThemeButton(logical.x, logical.y);
  if (clickedTheme) {
    state.theme = clickedTheme;
    return;
  }

  // Game Over restart button
  if (state.phase === 'GAME_OVER') {
    if (renderer.hitTestRestartButton(logical.x, logical.y)) {
      initGame();
    }
    return;
  }

  isPointerDown = true;
  activePointerId = e.pointerId;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if pointer capture is unavailable
  }

  if (state.phase === 'SHOOTING') {
    state.isSpeedUp = true;
    state.speedMultiplier = SPEED_UP_MULTIPLIER;
    return;
  }

  if (state.phase === 'AIMING') {
    updateAimFromLogical(logical.x, logical.y);
  }
});

canvas.addEventListener('pointermove', (e: PointerEvent) => {
  if (!isPointerDown || (activePointerId !== null && e.pointerId !== activePointerId)) return;
  if (state.phase !== 'AIMING') return;

  const logical = renderer.screenToLogical(e.clientX, e.clientY);
  updateAimFromLogical(logical.x, logical.y);
});

canvas.addEventListener('pointerup', (e: PointerEvent) => {
  releasePointer(e.pointerId);
});

canvas.addEventListener('pointercancel', (e: PointerEvent) => {
  releasePointer(e.pointerId);
});

window.addEventListener('blur', () => {
  isPointerDown = false;
  activePointerId = null;
  state.isSpeedUp = false;
  state.speedMultiplier = 1;
  state.isAiming = false;
});

window.addEventListener('resize', () => {
  renderer.resize();
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 't' || e.key === 'T') {
    cycleTheme();
  } else if (state.phase === 'GAME_OVER' && (e.key === 'Enter' || e.key === ' ')) {
    initGame();
  }
});

initGame();

let lastTime = 0;

function gameLoop(timestamp: number): void {
  const rawDt = lastTime === 0 ? 0 : (timestamp - lastTime) / 1000;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  lastTime = timestamp;

  const currentTheme = THEMES[state.theme];
  const speedMultiplier =
    state.phase === 'SHOOTING' && state.isSpeedUp ? SPEED_UP_MULTIPLIER : 1;
  state.speedMultiplier = speedMultiplier;

  // dt-driven sequential ball launcher (no setTimeout)
  if (state.phase === 'SHOOTING' && state.ballsToLaunch > 0) {
    state.launchTimer += dt * speedMultiplier;
    while (state.launchTimer >= LAUNCH_INTERVAL && state.ballsToLaunch > 0) {
      state.launchTimer -= LAUNCH_INTERVAL;
      launchSingleBall();
    }
  }

  // Physics update with speedMultiplier
  if (state.phase === 'SHOOTING' || state.ballsInFlight > 0) {
    Physics.update(balls, blocks, state, dt, speedMultiplier, {
      onBlockHit: (block, destroyed) => {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        const color =
          block.type === 'strong' ? currentTheme.coreColor : currentTheme.wallColor;
        spawnHitParticles(cx, cy, color, destroyed ? 10 : 3);
      },
      onBonusCollected: (block) => {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        spawnHitParticles(cx, cy, '#00ff88', 10);
        spawnFloatingText(cx, cy - 8, '+1 BALL', '#00ff88');
      }
    });

    if (
      state.phase === 'SHOOTING' &&
      state.ballsToLaunch === 0 &&
      state.ballsInFlight === 0
    ) {
      endTurn();
    }
  }

  updateEffects(dt);

  renderer.clear(currentTheme);
  renderer.drawArena(currentTheme);
  renderer.drawBlocks(blocks, currentTheme, timestamp);
  renderer.drawParticles(particles);
  renderer.drawAimGuide(state, currentTheme);
  renderer.drawBalls(balls, currentTheme);
  renderer.drawFloatingTexts(floatingTexts, currentTheme);
  renderer.drawUI(state, currentTheme);
  renderer.drawGameOver(state, currentTheme);

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
