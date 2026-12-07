import type { Ball, Block, GameState } from '../types/game';

export interface PhysicsCallbacks {
  onBlockHit?: (block: Block, destroyed: boolean) => void;
  onBonusCollected?: (block: Block) => void;
}

export class Physics {
  public static readonly LOGICAL_WIDTH = 540;
  public static readonly TOP_BOUNDARY = 96;
  public static readonly BOTTOM_THRESHOLD = 918;
  public static readonly LAUNCH_MARGIN_X = 24;

  private static readonly BASE_SUB_STEPS = 4;
  private static readonly MIN_VY = 50;

  public static update(
    balls: Ball[],
    blocks: Block[],
    state: GameState,
    deltaTime: number,
    speedMultiplier: number = 1,
    callbacks?: PhysicsCallbacks
  ): void {
    if (deltaTime <= 0 || speedMultiplier <= 0) return;

    const clampedDt = Math.min(deltaTime, 0.05);
    const effectiveDt = clampedDt * speedMultiplier;
    const subSteps = Math.max(
      this.BASE_SUB_STEPS,
      Math.ceil(this.BASE_SUB_STEPS * speedMultiplier)
    );
    const subDelta = effectiveDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      for (const ball of balls) {
        if (!ball.active) continue;

        ball.x += ball.vx * subDelta;
        ball.y += ball.vy * subDelta;

        this.checkWallCollisions(ball);
        this.checkBlockCollisions(ball, blocks, state, callbacks);
        this.checkBottomBoundary(ball, state);
      }
    }
  }

  private static checkWallCollisions(ball: Ball): void {
    let bounced = false;

    // Left & Right walls
    if (ball.x - ball.radius < 0) {
      ball.x = ball.radius;
      ball.vx = Math.abs(ball.vx);
      bounced = true;
    } else if (ball.x + ball.radius > this.LOGICAL_WIDTH) {
      ball.x = this.LOGICAL_WIDTH - ball.radius;
      ball.vx = -Math.abs(ball.vx);
      bounced = true;
    }

    // Top playfield wall (below HUD)
    if (ball.y - ball.radius < this.TOP_BOUNDARY) {
      ball.y = this.TOP_BOUNDARY + ball.radius;
      ball.vy = Math.abs(ball.vy);
      bounced = true;
    }

    if (bounced) {
      this.preventHorizontalStall(ball);
    }
  }

  private static preventHorizontalStall(ball: Ball): void {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0 && Math.abs(ball.vy) < this.MIN_VY) {
      const signY = ball.vy >= 0 ? 1 : -1;
      const signX = ball.vx >= 0 ? 1 : -1;
      ball.vy = signY * this.MIN_VY;
      ball.vx = signX * Math.sqrt(Math.max(1, speed * speed - ball.vy * ball.vy));
    }
  }

  private static checkBlockCollisions(
    ball: Ball,
    blocks: Block[],
    state: GameState,
    callbacks?: PhysicsCallbacks
  ): void {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];

      // BONUS_BALL pickup: collect without deflecting the ball
      if (block.type === 'BONUS_BALL') {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        const bonusRadius = Math.min(block.width, block.height) / 2;
        const dx = ball.x - cx;
        const dy = ball.y - cy;
        const hitDist = ball.radius + bonusRadius;

        if (dx * dx + dy * dy <= hitDist * hitDist) {
          state.pendingBalls++;
          blocks.splice(i, 1);
          callbacks?.onBonusCollected?.(block);
        }
        continue;
      }

      // Solid block circle-vs-AABB collision
      const closestX = Math.max(block.x, Math.min(ball.x, block.x + block.width));
      const closestY = Math.max(block.y, Math.min(ball.y, block.y + block.height));

      const distanceX = ball.x - closestX;
      const distanceY = ball.y - closestY;
      const distanceSquared = distanceX * distanceX + distanceY * distanceY;

      if (distanceSquared < ball.radius * ball.radius) {
        this.resolveBlockCollision(ball, block, distanceX, distanceY);

        block.hp--;
        state.score += 10;

        const destroyed = block.hp <= 0;
        if (destroyed) {
          blocks.splice(i, 1);
          state.score += block.value;
        }

        if (state.score > state.highScore) {
          state.highScore = state.score;
        }

        callbacks?.onBlockHit?.(block, destroyed);
        break;
      }
    }
  }

  private static resolveBlockCollision(
    ball: Ball,
    block: Block,
    distanceX: number,
    distanceY: number
  ): void {
    const absDistX = Math.abs(distanceX);
    const absDistY = Math.abs(distanceY);

    if (absDistX > 0.0001 || absDistY > 0.0001) {
      if (absDistX > absDistY) {
        ball.vx = distanceX > 0 ? Math.abs(ball.vx) : -Math.abs(ball.vx);
        ball.x = distanceX > 0 ? block.x + block.width + ball.radius : block.x - ball.radius;
      } else {
        ball.vy = distanceY > 0 ? Math.abs(ball.vy) : -Math.abs(ball.vy);
        ball.y = distanceY > 0 ? block.y + block.height + ball.radius : block.y - ball.radius;
      }
      return;
    }

    // Fallback when ball center is inside the block
    const dx = ball.x - (block.x + block.width / 2);
    const dy = ball.y - (block.y + block.height / 2);
    const normDx = Math.abs(dx) / (block.width / 2);
    const normDy = Math.abs(dy) / (block.height / 2);

    if (normDx > normDy) {
      ball.vx = dx > 0 ? Math.abs(ball.vx) : -Math.abs(ball.vx);
      ball.x = dx > 0 ? block.x + block.width + ball.radius : block.x - ball.radius;
    } else {
      ball.vy = dy > 0 ? Math.abs(ball.vy) : -Math.abs(ball.vy);
      ball.y = dy > 0 ? block.y + block.height + ball.radius : block.y - ball.radius;
    }
  }

  private static checkBottomBoundary(ball: Ball, state: GameState): void {
    if (ball.vy > 0 && ball.y + ball.radius >= this.BOTTOM_THRESHOLD) {
      ball.active = false;
      ball.vx = 0;
      ball.vy = 0;
      ball.y = this.BOTTOM_THRESHOLD - ball.radius;

      if (state.nextLaunchX === null) {
        state.nextLaunchX = Math.max(
          this.LAUNCH_MARGIN_X,
          Math.min(this.LOGICAL_WIDTH - this.LAUNCH_MARGIN_X, ball.x)
        );
      }

      state.ballsInFlight = Math.max(0, state.ballsInFlight - 1);
      state.ballsReady++;
      ball.x = state.nextLaunchX;
    }
  }
}
