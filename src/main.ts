import './style.css';
import type { GameState, Ball, Block, Particle, FloatingText, ThemeId } from './types/game';
import { THEMES } from './config/themes';
import { Renderer } from './ui/renderer';
import { Physics } from './core/physics';
import { Spawner } from './core/spawner';
import { SoundEngine } from './audio/sound';

const BALL_RADIUS = 8;
const BALL_SPEED = 780;
const LAUNCH_INTERVAL = 0.075;
const SPEED_UP_MULTIPLIER = 2.5;
const MIN_AIM_ANGLE = (12 * Math.PI) / 180;
const HIGH_SCORE_KEY = 'ricochet_core_high_score';
const MAX_PARTICLES = 260;
const MAX_FLOATING_TEXTS = 32;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas element not found');
}

const renderer = new Renderer(canvas);
const sound = new SoundEngine();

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
  combo: 0,
  ballsCount: 1,
  ballsReady: 1,
  ballsInFlight: 0,
  pendingBalls: 0,
  launchPos: { x: 270, y: Physics.BOTTOM_THRESHOLD - BALL_RADIUS },
  nextLaunchX: null,
  aimVector: { x: 0, y: -1 },
  isAiming: false,
  theme: 'CYBER_NEON',
  soundEnabled: sound.isEnabled(),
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
let shakeIntensity = 0;

function triggerShake(amount: number): void {
  shakeIntensity = Math.min(11, Math.max(shakeIntensity, amount));
}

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
      active: false,
      trail: []
    });
  }
}

function initGame(): void {
  state.score = 0;
  state.round = 1;
  state.combo = 0;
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
  shakeIntensity = 0;

  syncBalls();
  Spawner.spawnRow(blocks, state.round);
}

function pushParticle(p: Particle): void {
  if (particles.length >= MAX_PARTICLES) {
    particles.shift();
  }
  particles.push(p);
}

function spawnSparkBurst(
  x: number,
  y: number,
  colors: string[],
  count: number,
  speedMin: number,
  speedMax: number
): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    const color = colors[Math.floor(Math.random() * colors.length)];
    pushParticle({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      size: 2 + Math.random() * 2.4,
      alpha: 1,
      decay: 2.3 + Math.random() * 1.4,
      shape: 'circle',
      drag: 0.94
    });
  }
}

function spawnBlockExplosion(block: Block, colors: string[], isStrong: boolean): void {
  const cx = block.x + block.width / 2;
  const cy = block.y + block.height / 2;
  const shardCount = isStrong ? 14 : 9;
  const sparkCount = isStrong ? 10 : 6;

  // Spinning debris shards from across the block surface
  for (let i = 0; i < shardCount; i++) {
    const px = block.x + Math.random() * block.width;
    const py = block.y + Math.random() * block.height;
    const angle = Math.atan2(py - cy, px - cx) + (Math.random() - 0.5) * 0.8;
    const speed = (isStrong ? 130 : 95) + Math.random() * 210;
    const color = colors[Math.floor(Math.random() * colors.length)];

    pushParticle({
      x: px,
      y: py,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      size: (isStrong ? 3.2 : 2.5) + Math.random() * 2.2,
      alpha: 1,
      decay: 1.5 + Math.random() * 1.1,
      shape: 'shard',
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 14,
      drag: 0.95
    });
  }

  // Bright core flash sparks
  spawnSparkBurst(cx, cy, [...colors, '#ffffff'], sparkCount, 90, isStrong ? 290 : 220);
}

function spawnFloatingText(
  x: number,
  y: number,
  text: string,
  color: string,
  fontSize: number = 16,
  life: number = 0.85
): void {
  if (floatingTexts.length >= MAX_FLOATING_TEXTS) {
    floatingTexts.shift();
  }
  floatingTexts.push({
    id: `ft_${Date.now()}_${Math.random()}`,
    x,
    y,
    text,
    color,
    alpha: 1,
    vy: -62,
    life,
    maxLife: life,
    fontSize
  });
}

function updateEffects(dt: number): void {
  // Decay block hit-flash
  for (const block of blocks) {
    if (block.hitFlash && block.hitFlash > 0) {
      block.hitFlash = Math.max(0, block.hitFlash - dt * 8);
    }
  }

  // Decay screen shake smoothly
  if (shakeIntensity > 0) {
    shakeIntensity *= Math.exp(-14 * dt);
    if (shakeIntensity < 0.15) {
      shakeIntensity = 0;
    }
  }

  // Update particles with subtle velocity drag & shard spin
  const dragScale = dt * 60;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.drag !== undefined) {
      const damping = Math.pow(p.drag, dragScale);
      p.vx *= damping;
      p.vy *= damping;
    }
    if (p.vRot !== undefined) {
      p.rotation = (p.rotation ?? 0) + p.vRot * dt;
    }
    p.alpha -= p.decay * dt;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
    }
  }

  // Update floating texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.vy *= Math.pow(0.96, dragScale);
    ft.life -= dt;
    ft.alpha = Math.max(0, ft.life / Math.max(0.01, ft.maxLife));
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
  state.combo = 0;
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
  ball.trail = [{ x: ball.x, y: ball.y }];

  state.ballsInFlight++;
  state.ballsToLaunch--;

  sound.playLaunch();
}

function endTurn(): void {
  state.isSpeedUp = false;
  state.speedMultiplier = 1;
  state.combo = 0;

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
    triggerShake(8);
    sound.playGameOver();
  } else {
    state.phase = 'AIMING';
  }
}

function cycleTheme(): void {
  const themes: ThemeId[] = ['CYBER_NEON', 'MINIMAL_GOLD', 'RETRO_ARCADE'];
  const currentIndex = themes.indexOf(state.theme);
  state.theme = themes[(currentIndex + 1) % themes.length];
  sound.playUiClick();
}

function toggleSound(): void {
  sound.toggleMute();
  state.soundEnabled = sound.isEnabled();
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
  sound.unlock();
  const logical = renderer.screenToLogical(e.clientX, e.clientY);

  // Sound mute/unmute button in top HUD
  if (renderer.hitTestMuteButton(logical.x, logical.y)) {
    toggleSound();
    return;
  }

  // Theme switcher pills work in any game phase
  const clickedTheme = renderer.hitTestThemeButton(logical.x, logical.y);
  if (clickedTheme) {
    state.theme = clickedTheme;
    sound.playUiClick();
    return;
  }

  // Game Over restart button
  if (state.phase === 'GAME_OVER') {
    if (renderer.hitTestRestartButton(logical.x, logical.y)) {
      sound.playUiClick();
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
  sound.unlock();
  if (e.key === 't' || e.key === 'T') {
    cycleTheme();
  } else if (e.key === 'm' || e.key === 'M') {
    toggleSound();
  } else if (state.phase === 'GAME_OVER' && (e.key === 'Enter' || e.key === ' ')) {
    sound.playUiClick();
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

  // Physics update with speedMultiplier and VFX/audio callbacks
  if (state.phase === 'SHOOTING' || state.ballsInFlight > 0) {
    Physics.update(balls, blocks, state, dt, speedMultiplier, {
      onWallBounce: (x, y) => {
        sound.playWallBounce();
        spawnSparkBurst(x, y, [currentTheme.ballColor, '#ffffff'], 3, 40, 120);
      },
      onBlockHit: (block, hitX, hitY, destroyed, earnedScore) => {
        const isStrong = block.type === 'strong';
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        const primaryColor = isStrong ? currentTheme.coreColor : currentTheme.wallColor;
        const themePalette = isStrong
          ? [currentTheme.coreColor, currentTheme.coreGlow, currentTheme.ballColor]
          : [currentTheme.wallColor, currentTheme.wallGlow, currentTheme.ballColor];

        if (destroyed) {
          sound.playBlockDestroy(isStrong, state.combo);
          spawnBlockExplosion(block, themePalette, isStrong);

          // Micro screen shake on strong block destruction or high combos
          if (isStrong) {
            triggerShake(6.5);
          } else {
            triggerShake(2.2);
          }

          // Floating score / combo callout
          const label =
            state.combo >= 6 ? `+${earnedScore} x${state.combo}` : `+${earnedScore}`;
          spawnFloatingText(
            cx,
            cy,
            label,
            isStrong ? currentTheme.coreColor : currentTheme.textColor,
            isStrong ? 18 : 15,
            0.9
          );
        } else {
          sound.playBlockHit(state.combo);
          spawnSparkBurst(hitX, hitY, [primaryColor, '#ffffff'], 5, 65, 190);

          // Micro-shake & combo highlight on big ricochet streaks
          if (state.combo >= 10 && state.combo % 5 === 0) {
            triggerShake(Math.min(5.5, 2 + state.combo * 0.08));
            spawnFloatingText(
              cx,
              block.y - 6,
              `${state.combo}x COMBO!`,
              currentTheme.ballColor,
              17,
              0.95
            );
          }
        }
      },
      onBonusCollected: (block) => {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        sound.playBonusPickup();
        spawnSparkBurst(cx, cy, ['#00ff88', '#80ffbf', '#ffffff'], 12, 70, 210);
        spawnFloatingText(cx, cy - 8, '+1', '#00ff88', 20, 0.95);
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

  const shakeX = shakeIntensity > 0 ? (Math.random() * 2 - 1) * shakeIntensity : 0;
  const shakeY = shakeIntensity > 0 ? (Math.random() * 2 - 1) * shakeIntensity : 0;

  renderer.clear(currentTheme);

  // Shake only the playfield world so the top HUD stays crisp and readable
  renderer.beginWorldShake(shakeX, shakeY);
  renderer.drawArena(currentTheme);
  renderer.drawBlocks(blocks, currentTheme, timestamp);
  renderer.drawParticles(particles);
  renderer.drawAimGuide(state, currentTheme);
  renderer.drawBalls(balls, currentTheme);
  renderer.drawFloatingTexts(floatingTexts, currentTheme);
  renderer.endWorldShake();

  renderer.drawUI(state, currentTheme);
  renderer.drawGameOver(state, currentTheme);

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
