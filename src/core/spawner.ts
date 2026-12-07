import type { Block } from '../types/game';

export class Spawner {
  public static readonly COLS = 7;
  public static readonly BLOCK_WIDTH = 68;
  public static readonly BLOCK_HEIGHT = 60;
  public static readonly PADDING = 8;
  public static readonly MARGIN_X = 8;
  public static readonly START_Y = 112;
  public static readonly ROW_STEP = 68;
  public static readonly DANGER_LINE = 860;

  private static readonly STRONG_BLOCK_CHANCE = 0.2;
  private static readonly BLOCK_FILL_CHANCE = 0.58;
  private static readonly REACTOR_WAVE_CHANCE = 0.35;
  private static readonly GRAVITY_WELL_CHANCE = 0.32;
  private static readonly BONUS_SIZE = 32;
  private static readonly GRAVITY_WELL_SIZE = 44;

  private static idCounter = 0;

  private static nextId(prefix: string, turn: number, col: number): string {
    this.idCounter += 1;
    return `${prefix}_${turn}_${col}_${this.idCounter}`;
  }

  public static isSolidBlock(block: Block): boolean {
    return block.type !== 'BONUS_BALL' && block.type !== 'GRAVITY_WELL';
  }

  /**
   * Shifts all active blocks down by 1 row, decrements TTL on GRAVITY_WELLs,
   * and removes expired wells or BONUS_BALL pickups crossing the danger line.
   * Returns true if any solid block reached the danger line (y >= 860).
   */
  public static shiftBlocksDown(blocks: Block[]): boolean {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];
      block.y += this.ROW_STEP;

      if (block.type === 'GRAVITY_WELL') {
        const remaining = (block.ttl ?? 2) - 1;
        block.ttl = remaining;
        if (remaining <= 0 || block.y + block.height >= this.DANGER_LINE) {
          blocks.splice(i, 1);
        }
        continue;
      }

      if (block.type === 'BONUS_BALL' && block.y + block.height >= this.DANGER_LINE) {
        blocks.splice(i, 1);
      }
    }

    return this.checkGameOver(blocks);
  }

  /**
   * Checks whether any solid block has reached or crossed the danger line (y >= 860).
   */
  public static checkGameOver(blocks: Block[]): boolean {
    for (const block of blocks) {
      if (!this.isSolidBlock(block)) continue;
      if (block.y >= this.DANGER_LINE || block.y + block.height >= this.DANGER_LINE) {
        return true;
      }
    }
    return false;
  }

  private static colToX(col: number): number {
    return this.MARGIN_X + col * (this.BLOCK_WIDTH + this.PADDING);
  }

  /**
   * Generates a new wave row across 7 columns:
   * - Every 10th wave spawns a 3-column armored BOSS (5x HP) + bonus + tactical flanks
   * - Standard waves spawn 1 guaranteed BONUS_BALL, standard & strong (20%, 2x HP) blocks,
   *   tactical REACTOR blocks (chain-detonating AoE), and temporary GRAVITY_WELL lenses (2 turns).
   */
  public static spawnRow(blocks: Block[], turn: number): void {
    const safeTurn = Math.max(1, Math.floor(turn));

    if (safeTurn % 10 === 0) {
      this.spawnBossRow(blocks, safeTurn);
      return;
    }

    const occupiedCols = new Set<number>();

    // 1. Guaranteed +1 BONUS_BALL pickup
    const bonusCol = Math.floor(Math.random() * this.COLS);
    occupiedCols.add(bonusCol);
    this.pushBonusBall(blocks, safeTurn, bonusCol);

    // 2. Optional GRAVITY_WELL lens (exists for 2 turns, max 1 active at a time, from wave 2+)
    const hasActiveWell = blocks.some((b) => b.type === 'GRAVITY_WELL');
    if (safeTurn >= 2 && !hasActiveWell && Math.random() < this.GRAVITY_WELL_CHANCE) {
      const freeCols = this.getFreeCols(occupiedCols);
      if (freeCols.length > 2) {
        const wellCol = freeCols[Math.floor(Math.random() * freeCols.length)];
        occupiedCols.add(wellCol);
        this.pushGravityWell(blocks, safeTurn, wellCol);
      }
    }

    // 3. Choose columns for solid blocks
    const candidateCols = this.getFreeCols(occupiedCols);
    const chosenBlockCols: number[] = [];
    for (const col of candidateCols) {
      if (Math.random() < this.BLOCK_FILL_CHANCE) {
        chosenBlockCols.push(col);
      }
    }

    // Guarantee at least 2 solid blocks per wave
    while (chosenBlockCols.length < 2 && candidateCols.length > chosenBlockCols.length) {
      const remaining = candidateCols.filter((c) => !chosenBlockCols.includes(c));
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      chosenBlockCols.push(pick);
    }

    // 4. Select tactical REACTOR slot(s) from Wave 2+
    const reactorCols = new Set<number>();
    if (safeTurn >= 2 && chosenBlockCols.length > 0 && Math.random() < this.REACTOR_WAVE_CHANCE) {
      const firstIdx = Math.floor(Math.random() * chosenBlockCols.length);
      reactorCols.add(chosenBlockCols[firstIdx]);

      // Small chance for a 2nd reactor on wave 5+ to encourage chain detonations
      if (safeTurn >= 5 && chosenBlockCols.length > 2 && Math.random() < 0.2) {
        const otherCols = chosenBlockCols.filter((c) => !reactorCols.has(c));
        if (otherCols.length > 0) {
          reactorCols.add(otherCols[Math.floor(Math.random() * otherCols.length)]);
        }
      }
    }

    // 5. Place solid blocks (REACTOR, strong 2x HP, standard)
    for (const col of chosenBlockCols) {
      const x = this.colToX(col);
      const y = this.START_Y;

      if (reactorCols.has(col)) {
        const hp = Math.max(1, Math.ceil(safeTurn * 0.85));
        blocks.push({
          id: this.nextId('reactor', safeTurn, col),
          x,
          y,
          width: this.BLOCK_WIDTH,
          height: this.BLOCK_HEIGHT,
          hp,
          maxHp: hp,
          type: 'REACTOR',
          value: hp * 20
        });
        continue;
      }

      const isStrong = Math.random() < this.STRONG_BLOCK_CHANCE;
      const hp = isStrong ? safeTurn * 2 : safeTurn;
      blocks.push({
        id: this.nextId('block', safeTurn, col),
        x,
        y,
        width: this.BLOCK_WIDTH,
        height: this.BLOCK_HEIGHT,
        hp,
        maxHp: hp,
        type: isStrong ? 'strong' : 'standard',
        value: hp * 10
      });
    }
  }

  private static spawnBossRow(blocks: Block[], turn: number): void {
    const occupiedCols = new Set<number>();
    // Place 3-column armored BOSS in columns 1..3, 2..4, or 3..5
    const bossSpan = 3;
    const bossStartCol = 1 + Math.floor(Math.random() * 3); // 1, 2, or 3
    for (let c = bossStartCol; c < bossStartCol + bossSpan; c++) {
      occupiedCols.add(c);
    }

    const bossWidth = bossSpan * this.BLOCK_WIDTH + (bossSpan - 1) * this.PADDING;
    const bossHp = turn * 5;
    blocks.push({
      id: this.nextId('boss', turn, bossStartCol),
      x: this.colToX(bossStartCol),
      y: this.START_Y,
      width: bossWidth,
      height: this.BLOCK_HEIGHT,
      hp: bossHp,
      maxHp: bossHp,
      type: 'BOSS',
      colSpan: bossSpan,
      value: bossHp * 25
    });

    // Guaranteed BONUS_BALL in one of the remaining columns
    const freeAfterBoss = this.getFreeCols(occupiedCols);
    if (freeAfterBoss.length > 0) {
      const bonusCol = freeAfterBoss[Math.floor(Math.random() * freeAfterBoss.length)];
      occupiedCols.add(bonusCol);
      this.pushBonusBall(blocks, turn, bonusCol);
    }

    // Place a tactical REACTOR flanking the Boss for strategic burst damage
    const flankCols = this.getFreeCols(occupiedCols);
    if (flankCols.length > 0) {
      const reactorCol = flankCols[Math.floor(Math.random() * flankCols.length)];
      occupiedCols.add(reactorCol);
      const reactorHp = Math.max(2, Math.ceil(turn * 0.8));
      blocks.push({
        id: this.nextId('reactor', turn, reactorCol),
        x: this.colToX(reactorCol),
        y: this.START_Y,
        width: this.BLOCK_WIDTH,
        height: this.BLOCK_HEIGHT,
        hp: reactorHp,
        maxHp: reactorHp,
        type: 'REACTOR',
        value: reactorHp * 20
      });
    }

    // Optional escort block
    const remainingCols = this.getFreeCols(occupiedCols);
    if (remainingCols.length > 0 && Math.random() < 0.65) {
      const escortCol = remainingCols[Math.floor(Math.random() * remainingCols.length)];
      const hp = turn;
      blocks.push({
        id: this.nextId('block', turn, escortCol),
        x: this.colToX(escortCol),
        y: this.START_Y,
        width: this.BLOCK_WIDTH,
        height: this.BLOCK_HEIGHT,
        hp,
        maxHp: hp,
        type: 'standard',
        value: hp * 10
      });
    }
  }

  private static pushBonusBall(blocks: Block[], turn: number, col: number): void {
    const colX = this.colToX(col);
    blocks.push({
      id: this.nextId('bonus', turn, col),
      x: colX + (this.BLOCK_WIDTH - this.BONUS_SIZE) / 2,
      y: this.START_Y + (this.BLOCK_HEIGHT - this.BONUS_SIZE) / 2,
      width: this.BONUS_SIZE,
      height: this.BONUS_SIZE,
      hp: 1,
      maxHp: 1,
      type: 'BONUS_BALL',
      value: 0
    });
  }

  private static pushGravityWell(blocks: Block[], turn: number, col: number): void {
    const colX = this.colToX(col);
    blocks.push({
      id: this.nextId('well', turn, col),
      x: colX + (this.BLOCK_WIDTH - this.GRAVITY_WELL_SIZE) / 2,
      y: this.START_Y + (this.BLOCK_HEIGHT - this.GRAVITY_WELL_SIZE) / 2,
      width: this.GRAVITY_WELL_SIZE,
      height: this.GRAVITY_WELL_SIZE,
      hp: 1,
      maxHp: 1,
      ttl: 2,
      type: 'GRAVITY_WELL',
      value: 0
    });
  }

  private static getFreeCols(occupiedCols: Set<number>): number[] {
    const free: number[] = [];
    for (let col = 0; col < this.COLS; col++) {
      if (!occupiedCols.has(col)) {
        free.push(col);
      }
    }
    return free;
  }

  /**
   * Advances the board by one turn: shifts existing entities down, checks for
   * GAME_OVER, and spawns a fresh top row if the game continues.
   * Returns true if GAME_OVER was triggered.
   */
  public static advanceTurn(blocks: Block[], turn: number): boolean {
    const isGameOver = this.shiftBlocksDown(blocks);
    if (isGameOver) {
      return true;
    }

    this.spawnRow(blocks, turn);
    return false;
  }
}
