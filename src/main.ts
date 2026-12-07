import './style.css';
import type {
  GameState,
  Ball,
  Block,
  Particle,
  Shockwave,
  LightningArc,
  FloatingText,
  ThemeId,
  Vector2D
} from './types/game';
import { THEMES } from './config/themes';
import { Renderer } from './ui/renderer';
import { Physics } from './core/physics';
import { Spawner } from './core/spawner';
import { applyPerk, PERK_WAVE_INTERVAL, rollPerkChoices } from './core/perks';
import { WarpGrid } from './core/warpGrid';
import { SoundEngine } from './audio/sound';

const BALL_RADIUS = 8;
const BALL_SPEED = 780;
const LAUNCH_INTERVAL = 0.075;
const SPEED_UP_MULTIPLIER = 2.5;
const MIN_AIM_ANGLE = (12 * Math.PI) / 180;
const HIGH_SCORE_KEY = 'ricochet_core_high_score';
const MAX_PARTICLES = 280;
const MAX_SHOCKWAVES = 24;
const MAX_LIGHTNING_ARCS = 18;
const MAX_FLOATING_TEXTS = 36;
const CRIT_HIT_STOP_SECONDS = 0.025;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas element not found');
}

const renderer = new Renderer(canvas);
const sound = new SoundEngine();
const warpGrid = new WarpGrid(
  0,
  Physics.TOP_BOUNDARY,
  Physics.LOGICAL_WIDTH,
  Physics.BOTTOM_THRESHOLD - Physics.TOP_BOUNDARY,
  36
);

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
  completedWaves: 0,
  combo: 0,
  ballsCount: 1,
  ballsReady: 1,
  ballsInFlight: 0,
  clonesInFlight: 0,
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
  ballsToLaunch: 0,
  perks: {},
  perkChoices: []
};

let balls: Ball[] = [];
let blocks: Block[] = [];
let particles: Particle[] = [];
let shockwaves: Shockwave[] = [];
let lightningArcs: LightningArc[] = [];
let floatingTexts: FloatingText[] = [];
let isPointerDown = false;
let activePointerId: number | null = null;
let shakeIntensity = 0;
let hitStopTimer = 0;

function triggerShake(amount: number): void {
  shakeIntensity = Math.min(13, Math.max(shakeIntensity, amount));
}

function triggerHitStop(seconds: number): void {
  hitStopTimer = Math.max(hitStopTimer, seconds);
}

function syncBalls(): void {
  const realBallsCount = balls.filter((b) => !b.isClone).length;
  const targetPoolSize = Math.max(state.ballsCount + 5, 10);
  let nextId = balls.length;

  for (let i = realBallsCount; i < targetPoolSize; i++) {
    balls.push({
      id: nextId++,
      x: state.launchPos.x,
      y: state.launchPos.y,
      vx: 0,
      vy: 0,
      radius: BALL_RADIUS,
      active: false,
      trail: [],
      isClone: false,
      ricochetCount: 0
    });
  }
}

function initGame(): void {
  state.score = 0;
  state.round = 1;
  state.completedWaves = 0;
  state.combo = 0;
  state.ballsCount = 1;
  state.ballsReady = 1;
  state.ballsInFlight = 0;
  state.clonesInFlight = 0;
  state.pendingBalls = 0;
  state.ballsToLaunch = 0;
  state.launchTimer = 0;
  state.isSpeedUp = false;
  state.speedMultiplier = 1;
  state.isAiming = false;
  state.nextLaunchX = null;
  state.launchPos = { x: 270, y: Physics.BOTTOM_THRESHOLD - BALL_RADIUS };
  state.aimVector = { x: 0, y: -1 };
  state.perks = {};
  state.perkChoices = [];
  state.phase = 'AIMING';

  balls = [];
  blocks = [];
  particles = [];
  shockwaves = [];
  lightningArcs = [];
  floatingTexts = [];
  isPointerDown = false;
  activePointerId = null;
  shakeIntensity = 0;
  hitStopTimer = 0;
  warpGrid.reset();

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
      size: 2 + Math.random() * 2.5,
      alpha: 1,
      decay: 2.3 + Math.random() * 1.4,
      shape: 'circle',
      drag: 0.94
    });
  }
}

function spawnBlockExplosion(block: Block, colors: string[], intensity: 'normal' | 'heavy' | 'boss'): void {
  const cx = block.x + block.width / 2;
  const cy = block.y + block.height / 2;
  const shardCount = intensity === 'boss' ? 28 : intensity === 'heavy' ? 15 : 9;
  const sparkCount = intensity === 'boss' ? 22 : intensity === 'heavy' ? 11 : 6;
  const speedBase = intensity === 'boss' ? 170 : intensity === 'heavy' ? 130 : 95;

  for (let i = 0; i < shardCount; i++) {
    const px = block.x + Math.random() * block.width;
    const py = block.y + Math.random() * block.height;
    const angle = Math.atan2(py - cy, px - cx) + (Math.random() - 0.5) * 0.8;
    const speed = speedBase + Math.random() * 220;
    const color = colors[Math.floor(Math.random() * colors.length)];

    pushParticle({
      x: px,
      y: py,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      size: (intensity === 'boss' ? 4 : intensity === 'heavy' ? 3.2 : 2.5) + Math.random() * 2.2,
      alpha: 1,
      decay: 1.4 + Math.random() * 1.1,
      shape: 'shard',
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 14,
      drag: 0.95
    });
  }

  spawnSparkBurst(cx, cy, [...colors, '#ffffff'], sparkCount, 90, speedBase + 170);
}

function spawnShockwave(
  x: number,
  y: number,
  maxRadius: number,
  color: string,
  lineWidth: number = 4
): void {
  if (shockwaves.length >= MAX_SHOCKWAVES) {
    shockwaves.shift();
  }
  shockwaves.push({
    x,
    y,
    radius: 8,
    maxRadius,
    color,
    alpha: 1,
    lineWidth
  });
}

function spawnLightningArc(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string
): void {
  if (lightningArcs.length >= MAX_LIGHTNING_ARCS) {
    lightningArcs.shift();
  }

  const segments = 6;
  const points: Vector2D[] = [{ x: x1, y: y1 }];
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const perpX = -dy / dist;
  const perpY = dx / dist;
  const jitterScale = Math.min(26, dist * 0.22);

  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const offset = (Math.random() - 0.5) * 2 * jitterScale;
    points.push({
      x: x1 + dx * t + perpX * offset,
      y: y1 + dy * t + perpY * offset
    });
  }
  points.push({ x: x2, y: y2 });

  lightningArcs.push({
    points,
    color,
    alpha: 1,
    life: 0.2,
    maxLife: 0.2
  });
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
  // Subtle continuous gravitational pull on the Warp Grid around active GRAVITY_WELLs
  for (const block of blocks) {
    if (block.hitFlash && block.hitFlash > 0) {
      block.hitFlash = Math.max(0, block.hitFlash - dt * 8);
    }

    if (block.type === 'GRAVITY_WELL') {
      const cx = block.x + block.width / 2;
      const cy = block.y + block.height / 2;
      warpGrid.applyImpulse(cx, cy, Physics.GRAVITY_WELL_RADIUS + 18, -360 * dt);
    }
  }

  warpGrid.update(dt);

  if (shakeIntensity > 0) {
    shakeIntensity *= Math.exp(-14 * dt);
    if (shakeIntensity < 0.15) {
      shakeIntensity = 0;
    }
  }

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

  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    const expandRate = Math.max(260, sw.maxRadius * 3.8);
    sw.radius += expandRate * dt;
    sw.alpha = Math.max(0, 1 - sw.radius / sw.maxRadius);
    if (sw.radius >= sw.maxRadius || sw.alpha <= 0.01) {
      shockwaves.splice(i, 1);
    }
  }

  for (let i = lightningArcs.length - 1; i >= 0; i--) {
    const arc = lightningArcs[i];
    arc.life -= dt;
    arc.alpha = Math.max(0, arc.life / Math.max(0.01, arc.maxLife));
    if (arc.life <= 0) {
      lightningArcs.splice(i, 1);
    }
  }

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
  state.launchTimer = LAUNCH_INTERVAL;
  syncBalls();
}

function launchSingleBall(): void {
  const ball = balls.find((b) => !b.isClone && !b.active);
  if (!ball) return;

  ball.x = state.launchPos.x;
  ball.y = state.launchPos.y;
  ball.vx = state.aimVector.x * BALL_SPEED;
  ball.vy = state.aimVector.y * BALL_SPEED;
  ball.active = true;
  ball.ricochetCount = 0;
  ball.trail = [{ x: ball.x, y: ball.y }];

  state.ballsInFlight++;
  state.ballsToLaunch--;

  sound.playLaunch();
}

function selectPerk(cardIndex: number): void {
  if (state.phase !== 'PERK_SELECT') return;
  const chosen = state.perkChoices[cardIndex];
  if (!chosen) return;

  applyPerk(chosen.id, state);
  syncBalls();
  sound.playPerkSelect();

  spawnShockwave(270, 480, 220, chosen.accentColor, 5);
  spawnSparkBurst(270, 480, [chosen.accentColor, '#ffffff'], 22, 90, 290);
  warpGrid.applyImpulse(270, 480, 260, 460);
  spawnFloatingText(270, 440, `${chosen.name}!`, chosen.accentColor, 22, 1.15);

  state.perkChoices = [];
  state.phase = 'AIMING';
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
  state.completedWaves++;
  state.round++;
  saveHighScore(state.highScore);

  const isGameOver = Spawner.advanceTurn(blocks, state.round);
  syncBalls();

  if (isGameOver) {
    state.phase = 'GAME_OVER';
    isPointerDown = false;
    activePointerId = null;
    triggerShake(9);
    sound.playGameOver();
    return;
  }

  // Trigger Roguelite PERK_SELECT every 3 completed waves
  if (state.completedWaves > 0 && state.completedWaves % PERK_WAVE_INTERVAL === 0) {
    state.perkChoices = rollPerkChoices(state.perks, 3);
    state.phase = 'PERK_SELECT';
    isPointerDown = false;
    activePointerId = null;
    sound.playUiClick();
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

  if (renderer.hitTestMuteButton(logical.x, logical.y)) {
    toggleSound();
    return;
  }

  const clickedTheme = renderer.hitTestThemeButton(logical.x, logical.y);
  if (clickedTheme) {
    state.theme = clickedTheme;
    sound.playUiClick();
    return;
  }

  if (state.phase === 'PERK_SELECT') {
    const cardIdx = renderer.hitTestPerkCard(logical.x, logical.y);
    if (cardIdx !== -1) {
      selectPerk(cardIdx);
    }
    return;
  }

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
    return;
  }
  if (e.key === 'm' || e.key === 'M') {
    toggleSound();
    return;
  }

  if (state.phase === 'PERK_SELECT') {
    if (e.key === '1') selectPerk(0);
    else if (e.key === '2') selectPerk(1);
    else if (e.key === '3') selectPerk(2);
    return;
  }

  if (state.phase === 'GAME_OVER' && (e.key === 'Enter' || e.key === ' ')) {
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

  // Hit-stop micro-freeze (25ms on PLASMA_CRIT / reactor detonation)
  let simDt = dt;
  if (hitStopTimer > 0) {
    hitStopTimer = Math.max(0, hitStopTimer - dt);
    simDt = 0;
  }

  // dt-driven sequential ball launcher
  if (simDt > 0 && state.phase === 'SHOOTING' && state.ballsToLaunch > 0) {
    state.launchTimer += simDt * speedMultiplier;
    while (state.launchTimer >= LAUNCH_INTERVAL && state.ballsToLaunch > 0) {
      state.launchTimer -= LAUNCH_INTERVAL;
      launchSingleBall();
    }
  }

  // Physics update with Roguelite perks & tactical entity callbacks
  if (
    simDt > 0 &&
    (state.phase === 'SHOOTING' || state.ballsInFlight > 0 || state.clonesInFlight > 0)
  ) {
    Physics.update(balls, blocks, state, simDt, speedMultiplier, {
      onWallBounce: (x, y) => {
        sound.playWallBounce();
        spawnSparkBurst(x, y, [currentTheme.ballColor, '#ffffff'], 3, 40, 125);
        warpGrid.applyImpulse(x, y, 65, 85);
      },
      onBlockHit: (block, hitX, hitY, damage, destroyed, isCrit, earnedScore) => {
        const isBoss = block.type === 'BOSS';
        const isStrong = block.type === 'strong';
        const isReactor = block.type === 'REACTOR';
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;

        const primaryColor = isBoss
          ? '#ff1e56'
          : isReactor
            ? '#ff6b00'
            : isStrong
              ? currentTheme.coreColor
              : currentTheme.wallColor;

        const palette = isBoss
          ? ['#ff1e56', '#ffbe0b', '#ffffff']
          : isReactor
            ? ['#ff6b00', '#ffbe0b', '#ff2a55']
            : isStrong
              ? [currentTheme.coreColor, currentTheme.coreGlow, currentTheme.ballColor]
              : [currentTheme.wallColor, currentTheme.wallGlow, currentTheme.ballColor];

        if (isCrit) {
          sound.playCritHit();
          triggerHitStop(CRIT_HIT_STOP_SECONDS);
          triggerShake(5.5);
          spawnShockwave(hitX, hitY, 92, '#facc15', 4);
          warpGrid.applyImpulse(hitX, hitY, 130, 340);
          spawnSparkBurst(hitX, hitY, ['#facc15', '#ffffff', primaryColor], 10, 95, 250);
          spawnFloatingText(hitX, hitY - 12, `CRIT! -${damage}`, '#facc15', 19, 0.9);
        }

        if (destroyed) {
          if (!isReactor) {
            sound.playBlockDestroy(isBoss || isStrong, state.combo);
          }

          spawnBlockExplosion(
            block,
            palette,
            isBoss ? 'boss' : isStrong || isReactor ? 'heavy' : 'normal'
          );

          if (isBoss) {
            triggerShake(11);
            triggerHitStop(0.035);
            spawnShockwave(cx, cy, 185, '#ffbe0b', 6);
            spawnShockwave(cx, cy, 130, '#ff1e56', 4);
            warpGrid.applyImpulse(cx, cy, 240, 720);
            spawnFloatingText(cx, cy - 8, `BOSS DOWN! +${earnedScore}`, '#ffbe0b', 22, 1.25);
          } else {
            triggerShake(isStrong ? 6.5 : 2.4);
            warpGrid.applyImpulse(cx, cy, isStrong ? 140 : 105, isStrong ? 380 : 240);
            if (!isReactor) {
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
            }
          }
        } else if (!isCrit) {
          sound.playBlockHit(state.combo);
          spawnSparkBurst(hitX, hitY, [primaryColor, '#ffffff'], 5, 60, 185);
          warpGrid.applyImpulse(hitX, hitY, 72, 115);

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
          } else if (floatingTexts.length < 18) {
            spawnFloatingText(hitX, hitY - 6, `-${damage}`, 'rgba(255, 255, 255, 0.85)', 12, 0.48);
          }
        }
      },
      onReactorDetonate: (reactor, blastRadius, chainDepth, destroyedBlocks) => {
        const rx = reactor.x + reactor.width / 2;
        const ry = reactor.y + reactor.height / 2;

        sound.playReactorExplosion(chainDepth);
        triggerShake(Math.min(13, 8.5 + chainDepth * 1.6));
        triggerHitStop(0.028);

        spawnShockwave(rx, ry, blastRadius * 1.15, '#ff6b00', 6);
        spawnShockwave(rx, ry, blastRadius * 0.72, '#ffbe0b', 3.5);
        warpGrid.applyImpulse(rx, ry, blastRadius * 1.65, 840);
        spawnSparkBurst(rx, ry, ['#ff6b00', '#ffbe0b', '#ff2a55', '#ffffff'], 24, 120, 360);

        for (const victim of destroyedBlocks) {
          spawnBlockExplosion(
            victim,
            ['#ff6b00', '#ffbe0b', currentTheme.wallColor],
            victim.type === 'BOSS' ? 'boss' : 'normal'
          );
        }

        const blastLabel = chainDepth > 0 ? `CHAIN BLAST x${chainDepth + 1}!` : 'REACTOR BLAST!';
        spawnFloatingText(rx, ry - 10, blastLabel, '#ffbe0b', 20, 1.05);
      },
      onChainLightning: (fromX, fromY, hits) => {
        sound.playLightning();
        for (const hit of hits) {
          const tx = hit.block.x + hit.block.width / 2;
          const ty = hit.block.y + hit.block.height / 2;
          spawnLightningArc(fromX, fromY, tx, ty, '#38bdf8');
          spawnSparkBurst(tx, ty, ['#38bdf8', '#e0f2fe', '#ffffff'], 7, 70, 210);
          warpGrid.applyImpulse(tx, ty, 85, 165);

          if (hit.destroyed) {
            spawnBlockExplosion(hit.block, ['#38bdf8', currentTheme.wallColor], 'normal');
            spawnFloatingText(tx, ty, `+${hit.block.value}`, '#38bdf8', 15, 0.8);
          } else {
            spawnFloatingText(tx, ty - 6, `-${hit.damage}`, '#38bdf8', 13, 0.55);
          }
        }
      },
      onCloneSpawned: (clone) => {
        spawnSparkBurst(clone.x, clone.y, ['#c084fc', '#f5d0fe', '#ffffff'], 8, 60, 180);
        spawnFloatingText(clone.x, clone.y - 12, 'PHANTOM!', '#c084fc', 14, 0.75);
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
      state.ballsInFlight === 0 &&
      state.clonesInFlight === 0
    ) {
      endTurn();
    }
  }

  // Always update visual effects even during hit-stop so flash & shake stay crisp
  updateEffects(dt);

  const shakeX = shakeIntensity > 0 ? (Math.random() * 2 - 1) * shakeIntensity : 0;
  const shakeY = shakeIntensity > 0 ? (Math.random() * 2 - 1) * shakeIntensity : 0;

  renderer.clear(currentTheme);

  // Shake only the playfield world; keep HUD & overlays sharp
  renderer.beginWorldShake(shakeX, shakeY);
  renderer.drawWarpGrid(warpGrid, currentTheme);
  renderer.drawArena(currentTheme);
  renderer.drawBlocks(blocks, currentTheme, timestamp);
  renderer.drawShockwaves(shockwaves);
  renderer.drawLightningArcs(lightningArcs);
  renderer.drawParticles(particles);
  renderer.drawAimGuide(state, blocks, currentTheme);
  renderer.drawBalls(balls, currentTheme);
  renderer.drawFloatingTexts(floatingTexts, currentTheme);
  renderer.endWorldShake();

  renderer.drawUI(state, currentTheme);
  renderer.drawPerkSelect(state, currentTheme, timestamp);
  renderer.drawGameOver(state, currentTheme);

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
