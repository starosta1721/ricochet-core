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
  private static readonly BLOCK_FILL_CHANCE = 0.6;
  private static readonly BONUS_SIZE = 32;

  /**
   * Shifts all active blocks down by 1 row and removes any uncollected
   * BONUS_BALL pickups that cross the danger line.
   * Returns true if any solid block reached the danger line (y >= 860).
   */
  public static shiftBlocksDown(blocks: Block[]): boolean {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const block = blocks[i];
      block.y += this.ROW_STEP;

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
      if (block.type === 'BONUS_BALL') continue;
      if (block.y >= this.DANGER_LINE || block.y + block.height >= this.DANGER_LINE) {
        return true;
      }
    }
    return false;
  }

  /**
   * Generates a new wave row at the top across 7 columns:
   * - Exactly 1 BONUS_BALL ("+1 ball") pickup in a random column
   * - Remaining columns spawn blocks with HP proportional to turn
   * - 20% of spawned blocks are reinforced ("strong") with 2x HP
   */
  public static spawnRow(blocks: Block[], turn: number): void {
    const safeTurn = Math.max(1, Math.floor(turn));
    const bonusCol = Math.floor(Math.random() * this.COLS);

    const availableCols: number[] = [];
    for (let col = 0; col < this.COLS; col++) {
      if (col !== bonusCol) {
        availableCols.push(col);
      }
    }

    const chosenBlockCols: number[] = [];
    for (const col of availableCols) {
      if (Math.random() < this.BLOCK_FILL_CHANCE) {
        chosenBlockCols.push(col);
      }
    }

    // Guarantee at least 2 blocks per wave so rows never spawn empty
    while (chosenBlockCols.length < 2 && availableCols.length > chosenBlockCols.length) {
      const remaining = availableCols.filter((c) => !chosenBlockCols.includes(c));
      const pick = remaining[Math.floor(Math.random() * remaining.length)];
      chosenBlockCols.push(pick);
    }

    // Place the guaranteed +1 BONUS_BALL pickup
    const bonusColX = this.MARGIN_X + bonusCol * (this.BLOCK_WIDTH + this.PADDING);
    blocks.push({
      id: `bonus_${safeTurn}_${bonusCol}_${Date.now()}`,
      x: bonusColX + (this.BLOCK_WIDTH - this.BONUS_SIZE) / 2,
      y: this.START_Y + (this.BLOCK_HEIGHT - this.BONUS_SIZE) / 2,
      width: this.BONUS_SIZE,
      height: this.BONUS_SIZE,
      hp: 1,
      maxHp: 1,
      type: 'BONUS_BALL',
      value: 0
    });

    // Place solid blocks
    for (const col of chosenBlockCols) {
      const x = this.MARGIN_X + col * (this.BLOCK_WIDTH + this.PADDING);
      const y = this.START_Y;
      const isStrong = Math.random() < this.STRONG_BLOCK_CHANCE;
      const hp = isStrong ? safeTurn * 2 : safeTurn;

      blocks.push({
        id: `block_${safeTurn}_${col}_${Date.now()}`,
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

  /**
   * Advances the board by one turn: shifts existing blocks down, checks for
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
