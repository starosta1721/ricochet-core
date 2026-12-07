export interface WarpVertex {
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/**
 * Lightweight reactive spring-mass background grid.
 * Vertices displace outward on explosions/hits and inward near gravity wells,
 * settling smoothly back to rest at 60 FPS with zero per-frame allocations.
 */
export class WarpGrid {
  public readonly cols: number;
  public readonly rows: number;
  public readonly vertices: WarpVertex[];

  private static readonly STIFFNESS = 140;
  private static readonly DAMPING = 9.5;
  private static readonly MAX_DISPLACEMENT = 22;

  constructor(
    startX: number,
    startY: number,
    width: number,
    height: number,
    spacing: number = 36
  ) {
    this.cols = Math.floor(width / spacing) + 1;
    this.rows = Math.floor(height / spacing) + 1;
    this.vertices = [];

    const stepX = width / (this.cols - 1);
    const stepY = height / (this.rows - 1);

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const bx = startX + c * stepX;
        const by = startY + r * stepY;
        this.vertices.push({
          baseX: bx,
          baseY: by,
          x: bx,
          y: by,
          vx: 0,
          vy: 0
        });
      }
    }
  }

  public reset(): void {
    for (const v of this.vertices) {
      v.x = v.baseX;
      v.y = v.baseY;
      v.vx = 0;
      v.vy = 0;
    }
  }

  /**
   * Applies a radial impulse to vertices within `radius`.
   * Positive strength pushes outward (explosions/impacts); negative pulls inward (gravity wells).
   */
  public applyImpulse(cx: number, cy: number, radius: number, strength: number): void {
    const rSq = radius * radius;
    for (const v of this.vertices) {
      const dx = v.x - cx;
      const dy = v.y - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq >= rSq || distSq < 0.0001) continue;

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      const impulse = strength * falloff * falloff;
      v.vx += (dx / dist) * impulse;
      v.vy += (dy / dist) * impulse;
    }
  }

  public update(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    const dampingFactor = Math.exp(-WarpGrid.DAMPING * clampedDt);

    for (const v of this.vertices) {
      const dx = v.baseX - v.x;
      const dy = v.baseY - v.y;

      v.vx += dx * WarpGrid.STIFFNESS * clampedDt;
      v.vy += dy * WarpGrid.STIFFNESS * clampedDt;

      v.vx *= dampingFactor;
      v.vy *= dampingFactor;

      v.x += v.vx * clampedDt;
      v.y += v.vy * clampedDt;

      // Clamp maximum displacement so grid lines stay sleek and readable
      const ox = v.x - v.baseX;
      const oy = v.y - v.baseY;
      const dispSq = ox * ox + oy * oy;
      const maxD = WarpGrid.MAX_DISPLACEMENT;
      if (dispSq > maxD * maxD) {
        const inv = maxD / Math.sqrt(dispSq);
        v.x = v.baseX + ox * inv;
        v.y = v.baseY + oy * inv;
      }
    }
  }

  public getVertex(row: number, col: number): WarpVertex {
    return this.vertices[row * this.cols + col];
  }
}
