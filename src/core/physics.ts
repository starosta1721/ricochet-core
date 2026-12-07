import type { Ball, Block, GameState, Vector2D } from '../types/game';
import { getPerkStacks, hasPerk } from './perks';
import { Spawner } from './spawner';

export interface LightningHit {
  block: Block;
  damage: number;
  destroyed: boolean;
}

export interface PhysicsCallbacks {
  onWallBounce?: (x: number, y: number) => void;
  onBlockHit?: (
    block: Block,
    hitX: number,
    hitY: number,
    damage: number,
    destroyed: boolean,
    isCrit: boolean,
    earnedScore: number
  ) => void;
  onReactorDetonate?: (
    reactor: Block,
    blastRadius: number,
    chainDepth: number,
    destroyedBlocks: Block[]
  ) => void;
  onChainLightning?: (fromX: number, fromY: number, hits: LightningHit[]) => void;
  onCloneSpawned?: (clone: Ball) => void;
  onBonusCollected?: (block: Block) => void;
}

export interface AimRaycastResult {
  hitPoint: Vector2D;
  reflectedEnd: Vector2D | null;
  hitObstacle: boolean;
}

export class Physics {
  public static readonly LOGICAL_WIDTH = 540;
  public static readonly TOP_BOUNDARY = 96;
  public static readonly BOTTOM_THRESHOLD = 918;
  public static readonly LAUNCH_MARGIN_X = 24;
  public static readonly REACTOR_BLAST_RADIUS = 135;
  public static readonly GRAVITY_WELL_RADIUS = 120;

  private static readonly BASE_SUB_STEPS = 4;
  private static readonly MIN_VY = 50;
  private static readonly MAX_TRAIL_LENGTH = 11;
  private static readonly GRAVITY_STRENGTH = 1950;
  private static readonly MAX_ACTIVE_CLONES = 24;

  private static nextCloneId = 10000;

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
      // Iterate over snapshot length so freshly spawned clones start updating on next substep cleanly
      const count = balls.length;
      for (let bIdx = 0; bIdx < count; bIdx++) {
        const ball = balls[bIdx];
        if (!ball.active) continue;

        this.applyGravityWells(ball, blocks, subDelta);

        ball.x += ball.vx * subDelta;
        ball.y += ball.vy * subDelta;

        this.checkWallCollisions(ball, balls, state, callbacks);
        this.checkBlockCollisions(ball, balls, blocks, state, subDelta, callbacks);
        this.checkBottomBoundary(ball, state);
      }
    }

    // Record smooth motion trail sample once per frame for each active ball
    for (const ball of balls) {
      if (!ball.active) continue;
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > this.MAX_TRAIL_LENGTH) {
        ball.trail.shift();
      }
    }

    // Prune inactive clone balls to keep pool lean at 60 FPS
    for (let i = balls.length - 1; i >= 0; i--) {
      if (balls[i].isClone && !balls[i].active) {
        balls.splice(i, 1);
      }
    }
  }

  /**
   * Raycasts from launchPos along aimVector against walls AND all solid blocks,
   * returning the first collision point and a preview of the reflected ray.
   */
  public static raycastAim(
    origin: Vector2D,
    dir: Vector2D,
    blocks: Block[],
    ballRadius: number = 8,
    maxDistance: number = 960,
    reflectLength: number = 155
  ): AimRaycastResult {
    const len = Math.hypot(dir.x, dir.y);
    if (len < 0.0001) {
      return { hitPoint: { x: origin.x, y: origin.y }, reflectedEnd: null, hitObstacle: false };
    }

    const dx = dir.x / len;
    const dy = dir.y / len;

    let bestT = maxDistance;
    let normalX = 0;
    let normalY = 0;
    let hitSomething = false;

    // 1. Arena walls (inset by ballRadius)
    if (dx < -0.0001) {
      const t = (ballRadius - origin.x) / dx;
      if (t > 0.01 && t < bestT) {
        bestT = t;
        normalX = 1;
        normalY = 0;
        hitSomething = true;
      }
    } else if (dx > 0.0001) {
      const t = (this.LOGICAL_WIDTH - ballRadius - origin.x) / dx;
      if (t > 0.01 && t < bestT) {
        bestT = t;
        normalX = -1;
        normalY = 0;
        hitSomething = true;
      }
    }

    if (dy < -0.0001) {
      const t = (this.TOP_BOUNDARY + ballRadius - origin.y) / dy;
      if (t > 0.01 && t < bestT) {
        bestT = t;
        normalX = 0;
        normalY = 1;
        hitSomething = true;
      }
    }

    // 2. Solid blocks (expanded AABB by ballRadius for accurate circle cast)
    for (const block of blocks) {
      if (!Spawner.isSolidBlock(block)) continue;

      const minX = block.x - ballRadius;
      const maxX = block.x + block.width + ballRadius;
      const minY = block.y - ballRadius;
      const maxY = block.y + block.height + ballRadius;

      const hit = this.intersectRayAABB(origin.x, origin.y, dx, dy, minX, maxX, minY, maxY);
      if (hit && hit.t > 0.01 && hit.t < bestT) {
        bestT = hit.t;
        normalX = hit.nx;
        normalY = hit.ny;
        hitSomething = true;
      }
    }

    const hitPoint: Vector2D = {
      x: origin.x + dx * bestT,
      y: origin.y + dy * bestT
    };

    if (!hitSomething) {
      return { hitPoint, reflectedEnd: null, hitObstacle: false };
    }

    // Reflect direction: r = d - 2(d·n)n
    const dot = dx * normalX + dy * normalY;
    const rx = dx - 2 * dot * normalX;
    const ry = dy - 2 * dot * normalY;

    // Clamp reflection preview segment inside arena boundaries
    let rDist = reflectLength;
    if (rx < -0.0001) {
      rDist = Math.min(rDist, Math.max(0, (ballRadius - hitPoint.x) / rx));
    } else if (rx > 0.0001) {
      rDist = Math.min(rDist, Math.max(0, (this.LOGICAL_WIDTH - ballRadius - hitPoint.x) / rx));
    }
    if (ry < -0.0001) {
      rDist = Math.min(rDist, Math.max(0, (this.TOP_BOUNDARY + ballRadius - hitPoint.y) / ry));
    } else if (ry > 0.0001) {
      rDist = Math.min(rDist, Math.max(0, (this.BOTTOM_THRESHOLD - ballRadius - hitPoint.y) / ry));
    }

    const reflectedEnd: Vector2D | null =
      rDist > 8
        ? { x: hitPoint.x + rx * rDist, y: hitPoint.y + ry * rDist }
        : null;

    return { hitPoint, reflectedEnd, hitObstacle: true };
  }

  private static intersectRayAABB(
    ox: number,
    oy: number,
    dx: number,
    dy: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): { t: number; nx: number; ny: number } | null {
    let tMin = -Infinity;
    let tMax = Infinity;
    let nx = 0;
    let ny = 0;

    if (Math.abs(dx) < 0.000001) {
      if (ox < minX || ox > maxX) return null;
    } else {
      const invD = 1 / dx;
      let t1 = (minX - ox) * invD;
      let t2 = (maxX - ox) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        nx = sign;
        ny = 0;
      }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }

    if (Math.abs(dy) < 0.000001) {
      if (oy < minY || oy > maxY) return null;
    } else {
      const invD = 1 / dy;
      let t1 = (minY - oy) * invD;
      let t2 = (maxY - oy) * invD;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        nx = 0;
        ny = sign;
      }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }

    if (tMin < 0) return null;
    return { t: tMin, nx, ny };
  }

  /**
   * Curves active ball trajectories around GRAVITY_WELL lenses within 120px
   * while preserving constant ball speed magnitude (orbital lensing without trapping).
   */
  private static applyGravityWells(ball: Ball, blocks: Block[], subDelta: number): void {
    const maxR = this.GRAVITY_WELL_RADIUS;
    const maxRSq = maxR * maxR;

    for (const block of blocks) {
      if (block.type !== 'GRAVITY_WELL') continue;

      const cx = block.x + block.width / 2;
      const cy = block.y + block.height / 2;
      const dx = cx - ball.x;
      const dy = cy - ball.y;
      const distSq = dx * dx + dy * dy;

      if (distSq >= maxRSq || distSq < 25) continue;

      const dist = Math.sqrt(distSq);
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 1) continue;

      const falloff = 1 - dist / maxR;
      const accel = this.GRAVITY_STRENGTH * (0.35 + falloff * 0.95);
      const nx = dx / dist;
      const ny = dy / dist;
      // Tangential swirl vector creates orbital curve instead of straight capture
      const tx = -ny;
      const ty = nx;

      ball.vx += (nx * 0.72 + tx * 0.55) * accel * subDelta;
      ball.vy += (ny * 0.72 + ty * 0.55) * accel * subDelta;

      const newSpeed = Math.hypot(ball.vx, ball.vy);
      if (newSpeed > 0.001) {
        ball.vx = (ball.vx / newSpeed) * speed;
        ball.vy = (ball.vy / newSpeed) * speed;
      }
    }
  }

  private static checkWallCollisions(
    ball: Ball,
    balls: Ball[],
    state: GameState,
    callbacks?: PhysicsCallbacks
  ): void {
    let bounced = false;
    let hitX = ball.x;
    let hitY = ball.y;

    if (ball.x - ball.radius < 0) {
      ball.x = ball.radius;
      ball.vx = Math.abs(ball.vx);
      hitX = 0;
      hitY = ball.y;
      bounced = true;
    } else if (ball.x + ball.radius > this.LOGICAL_WIDTH) {
      ball.x = this.LOGICAL_WIDTH - ball.radius;
      ball.vx = -Math.abs(ball.vx);
      hitX = this.LOGICAL_WIDTH;
      hitY = ball.y;
      bounced = true;
    }

    if (ball.y - ball.radius < this.TOP_BOUNDARY) {
      ball.y = this.TOP_BOUNDARY + ball.radius;
      ball.vy = Math.abs(ball.vy);
      hitX = ball.x;
      hitY = this.TOP_BOUNDARY;
      bounced = true;
    }

    if (bounced) {
      this.preventHorizontalStall(ball);
      ball.ricochetCount++;
      callbacks?.onWallBounce?.(hitX, hitY);
      this.tryPhantomSplit(ball, balls, state, callbacks);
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

  private static tryPhantomSplit(
    ball: Ball,
    balls: Ball[],
    state: GameState,
    callbacks?: PhysicsCallbacks
  ): void {
    if (ball.isClone) return;
    const stacks = getPerkStacks(state, 'PHANTOM_SPLIT');
    if (stacks <= 0) return;

    const triggerEvery = stacks >= 2 ? 6 : 8;
    if (ball.ricochetCount <= 0 || ball.ricochetCount % triggerEvery !== 0) return;
    if (state.clonesInFlight >= this.MAX_ACTIVE_CLONES) return;

    const speed = Math.hypot(ball.vx, ball.vy);
    const angle = Math.atan2(ball.vy, ball.vx);
    const spread = (Math.random() < 0.5 ? 1 : -1) * 0.32;
    const cloneAngle = angle + spread;

    const clone: Ball = {
      id: ++this.nextCloneId,
      x: ball.x,
      y: ball.y,
      vx: Math.cos(cloneAngle) * speed,
      vy: Math.sin(cloneAngle) * speed,
      radius: Math.max(6, ball.radius - 1),
      active: true,
      trail: [{ x: ball.x, y: ball.y }],
      isClone: true,
      ricochetCount: 0,
      color: '#c084fc'
    };

    balls.push(clone);
    state.clonesInFlight++;
    callbacks?.onCloneSpawned?.(clone);
  }

  private static checkBlockCollisions(
    ball: Ball,
    balls: Ball[],
    blocks: Block[],
    state: GameState,
    subDelta: number,
    callbacks?: PhysicsCallbacks
  ): void {
    const magnetStacks = getPerkStacks(state, 'MAGNET_CORE');

    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];
      if (!block) continue;

      if (block.type === 'GRAVITY_WELL') {
        continue;
      }

      // BONUS_BALL pickup (with MAGNET_CORE expanded attraction & pickup radius)
      if (block.type === 'BONUS_BALL') {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        const baseRadius = Math.min(block.width, block.height) / 2;
        const pickupRadius = baseRadius + magnetStacks * 24;
        const attractRadius = magnetStacks > 0 ? pickupRadius + 55 : 0;

        const dx = ball.x - cx;
        const dy = ball.y - cy;
        const distSq = dx * dx + dy * dy;
        const hitDist = ball.radius + pickupRadius;

        if (distSq <= hitDist * hitDist) {
          state.pendingBalls++;
          blocks.splice(i, 1);
          callbacks?.onBonusCollected?.(block);
          continue;
        }

        if (attractRadius > 0 && distSq < attractRadius * attractRadius && distSq > 1) {
          const dist = Math.sqrt(distSq);
          const pull = 280 * magnetStacks * subDelta;
          block.x += (dx / dist) * pull;
          block.y += (dy / dist) * pull;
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
        // Calculate damage (PLASMA_CRIT: 20% base chance for 3x damage)
        const critStacks = getPerkStacks(state, 'PLASMA_CRIT');
        const critChance = critStacks > 0 ? Math.min(0.5, 0.2 + (critStacks - 1) * 0.1) : 0;
        const isCrit = critChance > 0 && Math.random() < critChance;
        const damage = isCrit ? 3 : 1;

        const willDestroy = block.hp - damage <= 0;
        const shouldPierce = willDestroy && hasPerk(state, 'OVERKILL_PIERCE');

        if (!shouldPierce) {
          this.resolveBlockCollision(ball, block, distanceX, distanceY);
          ball.ricochetCount++;
          this.tryPhantomSplit(ball, balls, state, callbacks);
        }

        block.hp -= damage;
        block.hitFlash = 1;
        state.combo++;

        let earnedScore = damage * 10;
        if (willDestroy) {
          const idxNow = blocks.indexOf(block);
          if (idxNow !== -1) {
            blocks.splice(idxNow, 1);
          }
          earnedScore += block.value;
        }

        state.score += earnedScore;
        if (state.score > state.highScore) {
          state.highScore = state.score;
        }

        callbacks?.onBlockHit?.(block, closestX, closestY, damage, willDestroy, isCrit, earnedScore);

        // Detonate REACTOR if destroyed
        if (willDestroy && block.type === 'REACTOR' && !block.detonated) {
          this.detonateReactor(block, blocks, state, 0, callbacks);
        }

        // CHAIN_LIGHTNING: 30% base chance on hit to arc to 2 nearest solid blocks
        const boltStacks = getPerkStacks(state, 'CHAIN_LIGHTNING');
        const boltChance = boltStacks > 0 ? Math.min(0.6, 0.3 + (boltStacks - 1) * 0.1) : 0;
        if (boltChance > 0 && Math.random() < boltChance) {
          this.triggerChainLightning(
            closestX,
            closestY,
            block,
            blocks,
            state,
            boltStacks,
            callbacks
          );
        }

        if (!shouldPierce) {
          break;
        }
      }
    }
  }

  private static triggerChainLightning(
    originX: number,
    originY: number,
    sourceBlock: Block,
    blocks: Block[],
    state: GameState,
    stacks: number,
    callbacks?: PhysicsCallbacks
  ): void {
    const candidates: Array<{ block: Block; distSq: number }> = [];
    for (const candidate of blocks) {
      if (candidate === sourceBlock || !Spawner.isSolidBlock(candidate)) continue;
      const cx = candidate.x + candidate.width / 2;
      const cy = candidate.y + candidate.height / 2;
      const dx = cx - originX;
      const dy = cy - originY;
      candidates.push({ block: candidate, distSq: dx * dx + dy * dy });
    }

    if (candidates.length === 0) return;

    candidates.sort((a, b) => a.distSq - b.distSq);
    const targets = candidates.slice(0, 2);
    const lightningDamage = Math.max(1, stacks);
    const hits: LightningHit[] = [];
    const reactorsToDetonate: Block[] = [];

    for (const entry of targets) {
      const target = entry.block;
      const idx = blocks.indexOf(target);
      if (idx === -1) continue;

      target.hp -= lightningDamage;
      target.hitFlash = 1;
      const destroyed = target.hp <= 0;

      let earned = lightningDamage * 10;
      if (destroyed) {
        blocks.splice(idx, 1);
        earned += target.value;
        if (target.type === 'REACTOR' && !target.detonated) {
          reactorsToDetonate.push(target);
        }
      }

      state.score += earned;
      if (state.score > state.highScore) {
        state.highScore = state.score;
      }

      hits.push({ block: target, damage: lightningDamage, destroyed });
    }

    if (hits.length > 0) {
      callbacks?.onChainLightning?.(originX, originY, hits);
    }

    for (const reactor of reactorsToDetonate) {
      if (!reactor.detonated) {
        this.detonateReactor(reactor, blocks, state, 0, callbacks);
      }
    }
  }

  /**
   * Queue-based AoE reactor detonation (radius 135px) supporting chain detonations.
   */
  private static detonateReactor(
    initialReactor: Block,
    blocks: Block[],
    state: GameState,
    initialDepth: number,
    callbacks?: PhysicsCallbacks
  ): void {
    const queue: Array<{ reactor: Block; depth: number }> = [
      { reactor: initialReactor, depth: initialDepth }
    ];
    initialReactor.detonated = true;

    const blastRadius = this.REACTOR_BLAST_RADIUS;
    const blastRadiusSq = blastRadius * blastRadius;
    const blastDamage = Math.max(2, Math.ceil(state.round * 1.5));

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;

      const { reactor, depth } = current;
      const rx = reactor.x + reactor.width / 2;
      const ry = reactor.y + reactor.height / 2;
      const destroyedInBlast: Block[] = [];

      for (let i = blocks.length - 1; i >= 0; i--) {
        const target = blocks[i];
        if (!Spawner.isSolidBlock(target)) continue;

        const closestX = Math.max(target.x, Math.min(rx, target.x + target.width));
        const closestY = Math.max(target.y, Math.min(ry, target.y + target.height));
        const dx = rx - closestX;
        const dy = ry - closestY;

        if (dx * dx + dy * dy <= blastRadiusSq) {
          target.hp -= blastDamage;
          target.hitFlash = 1;

          let earned = blastDamage * 10;
          if (target.hp <= 0) {
            blocks.splice(i, 1);
            earned += target.value;
            destroyedInBlast.push(target);

            if (target.type === 'REACTOR' && !target.detonated) {
              target.detonated = true;
              queue.push({ reactor: target, depth: depth + 1 });
            }
          }

          state.score += earned;
          if (state.score > state.highScore) {
            state.highScore = state.score;
          }
        }
      }

      callbacks?.onReactorDetonate?.(reactor, blastRadius, depth, destroyedInBlast);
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
      ball.trail.length = 0;

      if (ball.isClone) {
        state.clonesInFlight = Math.max(0, state.clonesInFlight - 1);
        return;
      }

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
