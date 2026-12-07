import type {
  GameState,
  ThemeConfig,
  ThemeId,
  ViewportTransform,
  Block,
  Ball,
  Particle,
  FloatingText
} from '../types/game';
import { THEMES } from '../config/themes';
import { Physics } from '../core/physics';
import { Spawner } from '../core/spawner';

interface ButtonRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ThemeButton extends ButtonRect {
  id: ThemeId;
  label: string;
}

export class Renderer {
  private static readonly LOGICAL_WIDTH = 540;
  private static readonly LOGICAL_HEIGHT = 960;

  private static readonly THEME_BUTTONS: readonly ThemeButton[] = [
    { id: 'CYBER_NEON', label: 'CYBER NEON', x: 16, y: 58, width: 162, height: 26 },
    { id: 'MINIMAL_GOLD', label: 'MINIMAL GOLD', x: 189, y: 58, width: 162, height: 26 },
    { id: 'RETRO_ARCADE', label: 'RETRO ARCADE', x: 362, y: 58, width: 162, height: 26 }
  ];

  private static readonly RESTART_BUTTON: ButtonRect = {
    x: 150,
    y: 550,
    width: 240,
    height: 56
  };

  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private transform: ViewportTransform;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not get 2D context from canvas');
    }
    this.ctx = ctx;
    this.transform = {
      logicalWidth: Renderer.LOGICAL_WIDTH,
      logicalHeight: Renderer.LOGICAL_HEIGHT,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      dpr: window.devicePixelRatio || 1
    };
    this.resize();
  }

  public resize(): void {
    const dpr = window.devicePixelRatio || 1;
    this.transform.dpr = dpr;

    const parent = this.canvas.parentElement;
    const parentWidth = parent ? parent.clientWidth : window.innerWidth;
    const parentHeight = parent ? parent.clientHeight : window.innerHeight;

    const logicalWidth = Renderer.LOGICAL_WIDTH;
    const logicalHeight = Renderer.LOGICAL_HEIGHT;

    const scaleX = parentWidth / logicalWidth;
    const scaleY = parentHeight / logicalHeight;
    const scale = Math.min(scaleX, scaleY);

    this.transform.scale = scale;
    this.transform.logicalWidth = logicalWidth;
    this.transform.logicalHeight = logicalHeight;

    const cssWidth = logicalWidth * scale;
    const cssHeight = logicalHeight * scale;

    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;

    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);

    this.transform.offsetX = 0;
    this.transform.offsetY = 0;

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr * scale, dpr * scale);
  }

  public screenToLogical(screenX: number, screenY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const clientX = screenX - rect.left;
    const clientY = screenY - rect.top;
    return {
      x: clientX / this.transform.scale,
      y: clientY / this.transform.scale
    };
  }

  public hitTestThemeButton(logicalX: number, logicalY: number): ThemeId | null {
    for (const btn of Renderer.THEME_BUTTONS) {
      if (this.pointInRect(logicalX, logicalY, btn)) {
        return btn.id;
      }
    }
    return null;
  }

  public hitTestRestartButton(logicalX: number, logicalY: number): boolean {
    return this.pointInRect(logicalX, logicalY, Renderer.RESTART_BUTTON);
  }

  private pointInRect(x: number, y: number, rect: ButtonRect): boolean {
    return (
      x >= rect.x &&
      x <= rect.x + rect.width &&
      y >= rect.y &&
      y <= rect.y + rect.height
    );
  }

  private drawRoundedRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
  ): void {
    const r = Math.min(radius, width / 2, height / 2);
    this.ctx.beginPath();
    this.ctx.moveTo(x + r, y);
    this.ctx.lineTo(x + width - r, y);
    this.ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    this.ctx.lineTo(x + width, y + height - r);
    this.ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    this.ctx.lineTo(x + r, y + height);
    this.ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    this.ctx.lineTo(x, y + r);
    this.ctx.quadraticCurveTo(x, y, x + r, y);
    this.ctx.closePath();
  }

  public clear(theme: ThemeConfig): void {
    this.ctx.fillStyle = theme.background;
    this.ctx.fillRect(0, 0, this.transform.logicalWidth, this.transform.logicalHeight);
  }

  public drawArena(theme: ThemeConfig): void {
    const w = this.transform.logicalWidth;
    const topY = Physics.TOP_BOUNDARY;
    const floorY = Physics.BOTTOM_THRESHOLD;
    const dangerY = Spawner.DANGER_LINE;

    this.ctx.save();

    // Subtle side wall borders
    this.ctx.strokeStyle = theme.wallColor;
    this.ctx.globalAlpha = 0.2;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(1, topY);
    this.ctx.lineTo(1, floorY);
    this.ctx.moveTo(w - 1, topY);
    this.ctx.lineTo(w - 1, floorY);
    this.ctx.stroke();

    // Launch floor line
    this.ctx.globalAlpha = 0.35;
    this.ctx.beginPath();
    this.ctx.moveTo(0, floorY);
    this.ctx.lineTo(w, floorY);
    this.ctx.stroke();

    // Red Danger Line (y = 860)
    this.ctx.globalAlpha = 0.85;
    this.ctx.strokeStyle = '#ff2a55';
    this.ctx.shadowColor = '#ff2a55';
    this.ctx.shadowBlur = 8;
    this.ctx.lineWidth = 2;
    this.ctx.setLineDash([8, 6]);
    this.ctx.beginPath();
    this.ctx.moveTo(8, dangerY);
    this.ctx.lineTo(w - 8, dangerY);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
    this.ctx.shadowBlur = 0;

    // Subtle danger zone label
    this.ctx.fillStyle = 'rgba(255, 42, 85, 0.55)';
    this.ctx.font = `600 10px ${theme.fontFamily}`;
    this.ctx.textAlign = 'right';
    this.ctx.textBaseline = 'bottom';
    this.ctx.fillText('DANGER LINE', w - 12, dangerY - 4);

    this.ctx.restore();
  }

  public drawUI(state: GameState, theme: ThemeConfig): void {
    const w = this.transform.logicalWidth;
    const topY = Physics.TOP_BOUNDARY;

    this.ctx.save();

    // HUD top panel backdrop
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    this.ctx.fillRect(0, 0, w, topY);

    // Top playfield divider line
    this.ctx.strokeStyle = theme.wallColor;
    this.ctx.shadowColor = theme.wallGlow;
    this.ctx.shadowBlur = 10;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.moveTo(0, topY);
    this.ctx.lineTo(w, topY);
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    // Row 1: SCORE (left), TURN (center), BALLS (right)
    this.ctx.textBaseline = 'top';

    // Score
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    this.ctx.font = `600 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'left';
    this.ctx.fillText('SCORE', 18, 10);

    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(`${state.score}`, 18, 24);

    // Turn
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    this.ctx.font = `600 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.fillText('TURN', w / 2, 10);

    this.ctx.fillStyle = theme.wallColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(`${state.round}`, w / 2, 24);

    // Balls
    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    this.ctx.font = `600 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'right';
    this.ctx.fillText('BALLS', w - 18, 10);

    const ballsLabel =
      state.pendingBalls > 0
        ? `${state.ballsCount} (+${state.pendingBalls})`
        : `${state.ballsCount}`;
    this.ctx.fillStyle = state.pendingBalls > 0 ? '#00ff88' : theme.ballColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(ballsLabel, w - 18, 24);

    // Row 2: 3-Theme Switcher Pills
    for (const btn of Renderer.THEME_BUTTONS) {
      const btnTheme = THEMES[btn.id];
      const isActive = state.theme === btn.id;

      this.drawRoundedRect(btn.x, btn.y, btn.width, btn.height, 6);
      if (isActive) {
        this.ctx.fillStyle = btnTheme.wallColor;
        this.ctx.shadowColor = btnTheme.wallGlow;
        this.ctx.shadowBlur = 8;
        this.ctx.fill();
        this.ctx.shadowBlur = 0;
      } else {
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        this.ctx.fill();
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        this.ctx.lineWidth = 1;
        this.ctx.stroke();
      }

      this.ctx.fillStyle = isActive ? '#070913' : 'rgba(255, 255, 255, 0.72)';
      this.ctx.font = `700 11px ${theme.fontFamily}`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(btn.label, btn.x + btn.width / 2, btn.y + btn.height / 2 + 0.5);
    }

    // Bottom status bar (below launch floor)
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    if (state.phase === 'SHOOTING') {
      if (state.isSpeedUp) {
        this.ctx.fillStyle = '#ffcc00';
        this.ctx.shadowColor = '#ffcc00';
        this.ctx.shadowBlur = 10;
        this.ctx.font = `800 14px ${theme.fontFamily}`;
        this.ctx.fillText('>> 2.5x SPEED ACTIVE <<', w / 2, 940);
        this.ctx.shadowBlur = 0;
      } else {
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        this.ctx.font = `600 12px ${theme.fontFamily}`;
        this.ctx.fillText('HOLD SCREEN FOR 2.5x SPEED', w / 2, 940);
      }
    } else if (state.phase === 'AIMING') {
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      this.ctx.font = `600 12px ${theme.fontFamily}`;
      this.ctx.fillText('DRAG TO AIM  •  RELEASE TO SHOOT', w / 2, 940);
    }

    this.ctx.restore();
  }

  public drawAimGuide(state: GameState, theme: ThemeConfig): void {
    const { x, y } = state.launchPos;

    this.ctx.save();

    // During SHOOTING, show remaining launcher count and landing marker
    if (state.phase === 'SHOOTING') {
      if (state.ballsToLaunch > 0) {
        this.ctx.fillStyle = theme.ballColor;
        this.ctx.globalAlpha = 0.65;
        this.ctx.beginPath();
        this.ctx.arc(x, y, 7, 0, Math.PI * 2);
        this.ctx.fill();

        this.ctx.globalAlpha = 0.9;
        this.ctx.font = `700 12px ${theme.fontFamily}`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'bottom';
        this.ctx.fillText(`x${state.ballsToLaunch}`, x, y - 12);
      }

      if (state.nextLaunchX !== null) {
        this.ctx.globalAlpha = 0.85;
        this.ctx.strokeStyle = theme.ballColor;
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(state.nextLaunchX, y, 8, 0, Math.PI * 2);
        this.ctx.stroke();
      }

      this.ctx.restore();
      return;
    }

    if (state.phase !== 'AIMING') {
      this.ctx.restore();
      return;
    }

    // Draw trajectory guide with wall-bounce preview while dragging
    if (state.isAiming) {
      const dx = state.aimVector.x;
      const dy = state.aimVector.y;
      const len = Math.hypot(dx, dy);

      if (len > 0) {
        const dirX = dx / len;
        const dirY = dy / len;
        const ballRadius = 8;
        const maxLength = 420;

        // Calculate distance to side/top walls
        let tWall = maxLength;
        let hitVertical = false;
        let hitTop = false;

        if (dirX < -0.0001) {
          const tLeft = (ballRadius - x) / dirX;
          if (tLeft > 0 && tLeft < tWall) {
            tWall = tLeft;
            hitVertical = true;
          }
        } else if (dirX > 0.0001) {
          const tRight = (Renderer.LOGICAL_WIDTH - ballRadius - x) / dirX;
          if (tRight > 0 && tRight < tWall) {
            tWall = tRight;
            hitVertical = true;
          }
        }

        if (dirY < -0.0001) {
          const tTop = (Physics.TOP_BOUNDARY + ballRadius - y) / dirY;
          if (tTop > 0 && tTop < tWall) {
            tWall = tTop;
            hitVertical = false;
            hitTop = true;
          }
        }

        const hitX = x + dirX * tWall;
        const hitY = y + dirY * tWall;

        this.ctx.strokeStyle = theme.ballColor;
        this.ctx.shadowColor = theme.ballGlow;
        this.ctx.shadowBlur = 6;
        this.ctx.lineWidth = 3;
        this.ctx.setLineDash([7, 7]);
        this.ctx.beginPath();
        this.ctx.moveTo(x, y);
        this.ctx.lineTo(hitX, hitY);

        // Short reflected preview segment
        const remaining = Math.min(140, maxLength - tWall);
        if (remaining > 10 && (hitVertical || hitTop)) {
          const rDirX = hitVertical ? -dirX : dirX;
          const rDirY = hitTop ? -dirY : dirY;
          this.ctx.lineTo(hitX + rDirX * remaining, hitY + rDirY * remaining);
        }

        this.ctx.stroke();
        this.ctx.setLineDash([]);
        this.ctx.shadowBlur = 0;
      }
    }

    // Draw ready launcher ball + count badge
    this.ctx.fillStyle = theme.ballColor;
    this.ctx.shadowColor = theme.ballGlow;
    this.ctx.shadowBlur = 12;
    this.ctx.beginPath();
    this.ctx.arc(x, y, 8, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 13px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.fillText(`x${state.ballsCount}`, x, y - 13);

    this.ctx.restore();
  }

  public drawBlocks(blocks: Block[], theme: ThemeConfig, timeMs: number = 0): void {
    this.ctx.save();

    for (const block of blocks) {
      if (block.type === 'BONUS_BALL') {
        const cx = block.x + block.width / 2;
        const cy = block.y + block.height / 2;
        const pulse = 1 + Math.sin(timeMs * 0.006) * 0.12;
        const baseR = Math.min(block.width, block.height) / 2;

        // Pulsing outer ring
        this.ctx.strokeStyle = '#00ff88';
        this.ctx.shadowColor = '#00ff88';
        this.ctx.shadowBlur = 12;
        this.ctx.lineWidth = 2;
        this.ctx.globalAlpha = 0.55;
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, (baseR + 4) * pulse, 0, Math.PI * 2);
        this.ctx.stroke();

        // Inner pickup orb
        this.ctx.globalAlpha = 1;
        this.ctx.fillStyle = 'rgba(0, 255, 136, 0.2)';
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.strokeStyle = '#00ff88';
        this.ctx.lineWidth = 2.5;
        this.ctx.stroke();
        this.ctx.shadowBlur = 0;

        // "+1" label
        this.ctx.fillStyle = '#ffffff';
        this.ctx.font = `800 13px ${theme.fontFamily}`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText('+1', cx, cy + 0.5);
        continue;
      }

      const isStrong = block.type === 'strong';
      const strokeColor = isStrong ? theme.coreColor : block.color || theme.wallColor;
      const glowColor = isStrong ? theme.coreGlow : block.glowColor || theme.wallGlow;

      // Dark translucent body with subtle theme tint
      this.drawRoundedRect(block.x, block.y, block.width, block.height, 8);
      this.ctx.fillStyle = isStrong ? 'rgba(255, 0, 85, 0.22)' : 'rgba(255, 255, 255, 0.07)';
      this.ctx.fill();

      // Glowing border
      this.ctx.strokeStyle = strokeColor;
      this.ctx.shadowColor = glowColor;
      this.ctx.shadowBlur = isStrong ? 12 : 7;
      this.ctx.lineWidth = isStrong ? 2.5 : 2;
      this.ctx.stroke();
      this.ctx.shadowBlur = 0;

      // Inner reinforced frame for strong (2x HP) blocks
      if (isStrong) {
        this.drawRoundedRect(block.x + 4, block.y + 4, block.width - 8, block.height - 8, 5);
        this.ctx.strokeStyle = strokeColor;
        this.ctx.globalAlpha = 0.45;
        this.ctx.lineWidth = 1;
        this.ctx.stroke();
        this.ctx.globalAlpha = 1;
      }

      // HP number
      if (block.hp > 0) {
        this.ctx.fillStyle = theme.textColor;
        this.ctx.font = `800 ${block.hp >= 100 ? 16 : 19}px ${theme.fontFamily}`;
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';
        this.ctx.fillText(
          block.hp.toString(),
          block.x + block.width / 2,
          block.y + block.height / 2 + 1
        );
      }
    }

    this.ctx.restore();
  }

  public drawBalls(balls: Ball[], theme: ThemeConfig): void {
    this.ctx.save();

    for (const ball of balls) {
      if (!ball.active) continue;

      this.ctx.fillStyle = ball.color || theme.ballColor;
      this.ctx.shadowColor = theme.ballGlow;
      this.ctx.shadowBlur = 10;
      this.ctx.beginPath();
      this.ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.shadowBlur = 0;

      // Bright inner core
      this.ctx.fillStyle = '#ffffff';
      this.ctx.globalAlpha = 0.7;
      this.ctx.beginPath();
      this.ctx.arc(ball.x, ball.y, ball.radius * 0.42, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.globalAlpha = 1;
    }

    this.ctx.restore();
  }

  public drawParticles(particles: Particle[]): void {
    this.ctx.save();
    for (const p of particles) {
      this.ctx.fillStyle = p.color;
      this.ctx.globalAlpha = Math.max(0, p.alpha);
      this.ctx.beginPath();
      this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      this.ctx.fill();
    }
    this.ctx.restore();
  }

  public drawFloatingTexts(texts: FloatingText[], theme: ThemeConfig): void {
    this.ctx.save();
    this.ctx.font = `800 16px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    for (const ft of texts) {
      this.ctx.fillStyle = ft.color;
      this.ctx.globalAlpha = Math.max(0, ft.alpha);
      this.ctx.fillText(ft.text, ft.x, ft.y);
    }
    this.ctx.restore();
  }

  public drawGameOver(state: GameState, theme: ThemeConfig): void {
    if (state.phase !== 'GAME_OVER') return;

    const w = this.transform.logicalWidth;
    const h = this.transform.logicalHeight;
    const btn = Renderer.RESTART_BUTTON;

    this.ctx.save();

    // Dim overlay (leave top HUD visible so themes can still be toggled)
    this.ctx.fillStyle = 'rgba(5, 7, 15, 0.86)';
    this.ctx.fillRect(0, Physics.TOP_BOUNDARY, w, h - Physics.TOP_BOUNDARY);

    // Center modal card
    const cardX = 70;
    const cardY = 290;
    const cardW = w - 140;
    const cardH = 350;
    this.drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    this.ctx.fillStyle = 'rgba(14, 18, 32, 0.96)';
    this.ctx.fill();
    this.ctx.strokeStyle = theme.coreColor;
    this.ctx.shadowColor = theme.coreGlow;
    this.ctx.shadowBlur = 18;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    // Title
    this.ctx.fillStyle = '#ff2a55';
    this.ctx.shadowColor = '#ff2a55';
    this.ctx.shadowBlur = 14;
    this.ctx.font = `900 42px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('GAME OVER', w / 2, 355);
    this.ctx.shadowBlur = 0;

    // Stats
    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(`SCORE: ${state.score}`, w / 2, 425);

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    this.ctx.font = `600 17px ${theme.fontFamily}`;
    this.ctx.fillText(`BEST: ${state.highScore}`, w / 2, 465);
    this.ctx.fillText(`TURN REACHED: ${state.round}`, w / 2, 498);

    // Restart button
    this.drawRoundedRect(btn.x, btn.y, btn.width, btn.height, 12);
    this.ctx.fillStyle = theme.ballColor;
    this.ctx.shadowColor = theme.ballGlow;
    this.ctx.shadowBlur = 14;
    this.ctx.fill();
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = '#070913';
    this.ctx.font = `800 20px ${theme.fontFamily}`;
    this.ctx.fillText('RESTART', btn.x + btn.width / 2, btn.y + btn.height / 2 + 1);

    this.ctx.restore();
  }
}
