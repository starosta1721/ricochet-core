import type {
  GameState,
  ThemeConfig,
  ThemeId,
  ViewportTransform,
  Block,
  Ball,
  Particle,
  Shockwave,
  LightningArc,
  FloatingText,
  PerkId
} from '../types/game';
import { THEMES } from '../config/themes';
import { Physics } from '../core/physics';
import { Spawner } from '../core/spawner';
import { PERK_CATALOG } from '../core/perks';
import type { WarpGrid } from '../core/warpGrid';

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
    { id: 'CYBER_NEON', label: 'NEON', x: 16, y: 58, width: 130, height: 26 },
    { id: 'MINIMAL_GOLD', label: 'GOLD', x: 154, y: 58, width: 130, height: 26 },
    { id: 'RETRO_ARCADE', label: 'RETRO', x: 292, y: 58, width: 130, height: 26 }
  ];

  private static readonly MUTE_BUTTON: ButtonRect = {
    x: 432,
    y: 58,
    width: 92,
    height: 26
  };

  private static readonly PERK_CARDS: readonly ButtonRect[] = [
    { x: 34, y: 248, width: 472, height: 132 },
    { x: 34, y: 400, width: 472, height: 132 },
    { x: 34, y: 552, width: 472, height: 132 }
  ];

  private static readonly RESTART_BUTTON: ButtonRect = {
    x: 150,
    y: 565,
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

  public hitTestMuteButton(logicalX: number, logicalY: number): boolean {
    return this.pointInRect(logicalX, logicalY, Renderer.MUTE_BUTTON);
  }

  public hitTestPerkCard(logicalX: number, logicalY: number): number {
    for (let i = 0; i < Renderer.PERK_CARDS.length; i++) {
      if (this.pointInRect(logicalX, logicalY, Renderer.PERK_CARDS[i])) {
        return i;
      }
    }
    return -1;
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

  private drawSpeakerIcon(x: number, y: number, enabled: boolean, color: string): void {
    this.ctx.save();
    this.ctx.strokeStyle = color;
    this.ctx.fillStyle = color;
    this.ctx.lineWidth = 1.6;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    this.ctx.beginPath();
    this.ctx.moveTo(x, y - 3);
    this.ctx.lineTo(x + 3.5, y - 3);
    this.ctx.lineTo(x + 7.5, y - 6.5);
    this.ctx.lineTo(x + 7.5, y + 6.5);
    this.ctx.lineTo(x + 3.5, y + 3);
    this.ctx.lineTo(x, y + 3);
    this.ctx.closePath();
    this.ctx.fill();

    if (enabled) {
      this.ctx.beginPath();
      this.ctx.arc(x + 8.5, y, 3.5, -Math.PI / 3, Math.PI / 3);
      this.ctx.stroke();

      this.ctx.beginPath();
      this.ctx.arc(x + 8.5, y, 6.5, -Math.PI / 3.2, Math.PI / 3.2);
      this.ctx.stroke();
    } else {
      this.ctx.beginPath();
      this.ctx.moveTo(x + 10.5, y - 3.5);
      this.ctx.lineTo(x + 16, y + 3.5);
      this.ctx.moveTo(x + 16, y - 3.5);
      this.ctx.lineTo(x + 10.5, y + 3.5);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  public beginWorldShake(offsetX: number, offsetY: number): void {
    this.ctx.save();
    if (offsetX !== 0 || offsetY !== 0) {
      this.ctx.translate(offsetX, offsetY);
    }
  }

  public endWorldShake(): void {
    this.ctx.restore();
  }

  public clear(theme: ThemeConfig): void {
    this.ctx.fillStyle = theme.background;
    this.ctx.fillRect(0, 0, this.transform.logicalWidth, this.transform.logicalHeight);
  }

  /**
   * Renders the reactive spring-mass background Warp Grid.
   * Calm lines stay ultra-subtle; energized displaced segments glow additively.
   */
  public drawWarpGrid(grid: WarpGrid, theme: ThemeConfig): void {
    const { cols, rows } = grid;

    this.ctx.save();

    // Base deformed grid mesh
    this.ctx.strokeStyle = theme.wallColor;
    this.ctx.globalAlpha = 0.08;
    this.ctx.lineWidth = 1;
    this.ctx.beginPath();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = grid.getVertex(r, c);
        if (c === 0) {
          this.ctx.moveTo(v.x, v.y);
        } else {
          this.ctx.lineTo(v.x, v.y);
        }
      }
    }

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const v = grid.getVertex(r, c);
        if (r === 0) {
          this.ctx.moveTo(v.x, v.y);
        } else {
          this.ctx.lineTo(v.x, v.y);
        }
      }
    }
    this.ctx.stroke();

    // Additive glow highlight on actively displaced energy ripples
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.lineWidth = 1.4;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const v = grid.getVertex(r, c);
        const disp = Math.hypot(v.x - v.baseX, v.y - v.baseY);
        if (disp < 1.8) continue;

        const intensity = Math.min(1, (disp - 1.8) / 10);
        this.ctx.strokeStyle = intensity > 0.55 ? theme.coreColor : theme.wallColor;
        this.ctx.globalAlpha = intensity * 0.42;
        this.ctx.beginPath();

        if (c + 1 < cols) {
          const right = grid.getVertex(r, c + 1);
          this.ctx.moveTo(v.x, v.y);
          this.ctx.lineTo(right.x, right.y);
        }
        if (r + 1 < rows) {
          const down = grid.getVertex(r + 1, c);
          this.ctx.moveTo(v.x, v.y);
          this.ctx.lineTo(down.x, down.y);
        }
        this.ctx.stroke();
      }
    }

    this.ctx.restore();
  }

  public drawArena(theme: ThemeConfig): void {
    const w = this.transform.logicalWidth;
    const topY = Physics.TOP_BOUNDARY;
    const floorY = Physics.BOTTOM_THRESHOLD;
    const dangerY = Spawner.DANGER_LINE;

    this.ctx.save();

    // Side wall borders
    this.ctx.strokeStyle = theme.wallColor;
    this.ctx.globalAlpha = 0.24;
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
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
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

    // Row 1: SCORE (left), WAVE/TURN (center), BALLS (right)
    this.ctx.textBaseline = 'top';

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    this.ctx.font = `600 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'left';
    this.ctx.fillText('SCORE', 18, 10);

    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(`${state.score}`, 18, 24);

    const isBossWave = state.round % 10 === 0;
    this.ctx.fillStyle = isBossWave ? '#ff2a55' : 'rgba(255, 255, 255, 0.55)';
    this.ctx.font = `700 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.fillText(isBossWave ? 'BOSS WAVE' : 'WAVE', w / 2, 10);

    this.ctx.fillStyle = isBossWave ? '#ff2a55' : theme.wallColor;
    this.ctx.font = `700 22px ${theme.fontFamily}`;
    this.ctx.fillText(`${state.round}`, w / 2, 24);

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

    // Row 2 Right: Sound Mute/Unmute Toggle
    const muteBtn = Renderer.MUTE_BUTTON;
    this.drawRoundedRect(muteBtn.x, muteBtn.y, muteBtn.width, muteBtn.height, 6);
    if (state.soundEnabled) {
      this.ctx.fillStyle = 'rgba(0, 255, 136, 0.14)';
      this.ctx.fill();
      this.ctx.strokeStyle = '#00ff88';
      this.ctx.lineWidth = 1.2;
      this.ctx.stroke();
    } else {
      this.ctx.fillStyle = 'rgba(255, 42, 85, 0.16)';
      this.ctx.fill();
      this.ctx.strokeStyle = 'rgba(255, 42, 85, 0.7)';
      this.ctx.lineWidth = 1.2;
      this.ctx.stroke();
    }

    const iconColor = state.soundEnabled ? '#00ff88' : '#ff4d6d';
    this.drawSpeakerIcon(muteBtn.x + 11, muteBtn.y + muteBtn.height / 2, state.soundEnabled, iconColor);

    this.ctx.fillStyle = iconColor;
    this.ctx.font = `700 11px ${theme.fontFamily}`;
    this.ctx.textAlign = 'left';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(
      state.soundEnabled ? 'SFX' : 'MUTE',
      muteBtn.x + 34,
      muteBtn.y + muteBtn.height / 2 + 0.5
    );

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    this.ctx.font = `600 9px ${theme.fontFamily}`;
    this.ctx.textAlign = 'right';
    this.ctx.fillText('M', muteBtn.x + muteBtn.width - 7, muteBtn.y + muteBtn.height / 2 + 0.5);

    // Compact owned-perks indicator strip right under the HUD bar
    const ownedIds = (Object.keys(state.perks) as PerkId[]).filter(
      (id) => (state.perks[id] ?? 0) > 0
    );
    if (ownedIds.length > 0) {
      let cursorX = w - 12;
      this.ctx.font = `700 9px ${theme.fontFamily}`;
      this.ctx.textBaseline = 'middle';
      for (const id of ownedIds) {
        const def = PERK_CATALOG.find((p) => p.id === id);
        if (!def) continue;
        const stacks = state.perks[id] ?? 0;
        const tag = stacks > 1 ? `${def.shortLabel} x${stacks}` : def.shortLabel;
        const tagW = this.ctx.measureText(tag).width + 10;
        cursorX -= tagW;

        this.drawRoundedRect(cursorX, topY + 3, tagW, 13, 4);
        this.ctx.fillStyle = 'rgba(7, 9, 19, 0.75)';
        this.ctx.fill();
        this.ctx.strokeStyle = def.accentColor;
        this.ctx.lineWidth = 1;
        this.ctx.stroke();

        this.ctx.fillStyle = def.accentColor;
        this.ctx.textAlign = 'center';
        this.ctx.fillText(tag, cursorX + tagW / 2, topY + 9.5);
        cursorX -= 5;
      }
    }

    // Real-time combo counter during SHOOTING
    if (state.phase === 'SHOOTING' && state.combo >= 3) {
      const pulseScale = 1 + Math.min(0.28, state.combo * 0.008);
      this.ctx.save();
      this.ctx.translate(16, topY + 11);
      this.ctx.scale(pulseScale, pulseScale);
      this.ctx.font = `900 13px ${theme.fontFamily}`;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillStyle = state.combo >= 15 ? '#facc15' : theme.coreColor;
      this.ctx.shadowColor = state.combo >= 15 ? '#facc15' : theme.coreGlow;
      this.ctx.shadowBlur = 10;
      this.ctx.fillText(`${state.combo}x COMBO`, 0, 0);
      this.ctx.restore();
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

  /**
   * Draws laser sight with true obstacle/wall raycast + reflected trajectory preview.
   */
  public drawAimGuide(state: GameState, blocks: Block[], theme: ThemeConfig): void {
    const { x, y } = state.launchPos;

    this.ctx.save();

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

    // Laser raycast sight with bounce prediction
    if (state.isAiming) {
      const ray = Physics.raycastAim(state.launchPos, state.aimVector, blocks, 8);

      this.ctx.save();
      this.ctx.globalCompositeOperation = 'lighter';

      // Primary laser beam
      this.ctx.strokeStyle = theme.ballColor;
      this.ctx.shadowColor = theme.ballGlow;
      this.ctx.shadowBlur = 10;
      this.ctx.lineWidth = 2.5;
      this.ctx.setLineDash([8, 6]);
      this.ctx.beginPath();
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(ray.hitPoint.x, ray.hitPoint.y);
      this.ctx.stroke();

      // Reflected bounce segment
      if (ray.reflectedEnd) {
        this.ctx.globalAlpha = 0.65;
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([5, 7]);
        this.ctx.beginPath();
        this.ctx.moveTo(ray.hitPoint.x, ray.hitPoint.y);
        this.ctx.lineTo(ray.reflectedEnd.x, ray.reflectedEnd.y);
        this.ctx.stroke();
      }

      this.ctx.setLineDash([]);

      // Target impact reticle
      if (ray.hitObstacle) {
        this.ctx.globalAlpha = 0.95;
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(ray.hitPoint.x, ray.hitPoint.y, 7, 0, Math.PI * 2);
        this.ctx.stroke();

        this.ctx.fillStyle = theme.ballColor;
        this.ctx.beginPath();
        this.ctx.arc(ray.hitPoint.x, ray.hitPoint.y, 3, 0, Math.PI * 2);
        this.ctx.fill();
      }

      this.ctx.restore();
    }

    // Ready launcher orb + count badge
    this.ctx.fillStyle = theme.ballColor;
    this.ctx.shadowColor = theme.ballGlow;
    this.ctx.shadowBlur = 14;
    this.ctx.beginPath();
    this.ctx.arc(x, y, 8.5, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = '#ffffff';
    this.ctx.globalAlpha = 0.8;
    this.ctx.beginPath();
    this.ctx.arc(x, y, 3.6, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.globalAlpha = 1;

    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 13px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'bottom';
    this.ctx.fillText(`x${state.ballsCount}`, x, y - 14);

    this.ctx.restore();
  }

  public drawBlocks(blocks: Block[], theme: ThemeConfig, timeMs: number = 0): void {
    this.ctx.save();

    for (const block of blocks) {
      if (block.type === 'GRAVITY_WELL') {
        this.drawGravityWell(block, theme, timeMs);
        continue;
      }

      if (block.type === 'BONUS_BALL') {
        this.drawBonusBall(block, theme, timeMs);
        continue;
      }

      if (block.type === 'REACTOR') {
        this.drawReactorBlock(block, theme, timeMs);
        continue;
      }

      if (block.type === 'BOSS') {
        this.drawBossBlock(block, theme, timeMs);
        continue;
      }

      this.drawStandardOrStrongBlock(block, theme);
    }

    this.ctx.restore();
  }

  private drawBonusBall(block: Block, theme: ThemeConfig, timeMs: number): void {
    const cx = block.x + block.width / 2;
    const cy = block.y + block.height / 2;
    const pulse = 1 + Math.sin(timeMs * 0.006) * 0.12;
    const baseR = Math.min(block.width, block.height) / 2;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.strokeStyle = '#00ff88';
    this.ctx.shadowColor = '#00ff88';
    this.ctx.shadowBlur = 12;
    this.ctx.lineWidth = 2;
    this.ctx.globalAlpha = 0.55;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, (baseR + 4) * pulse, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.restore();

    this.ctx.fillStyle = 'rgba(0, 255, 136, 0.22)';
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.strokeStyle = '#00ff88';
    this.ctx.lineWidth = 2.5;
    this.ctx.stroke();

    this.ctx.fillStyle = '#ffffff';
    this.ctx.font = `800 13px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('+1', cx, cy + 0.5);
  }

  private drawGravityWell(block: Block, theme: ThemeConfig, timeMs: number): void {
    const cx = block.x + block.width / 2;
    const cy = block.y + block.height / 2;
    const angle = timeMs * 0.003;
    const pulse = 1 + Math.sin(timeMs * 0.005) * 0.08;

    this.ctx.save();

    // Subtle 120px orbital influence field ring
    this.ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
    this.ctx.lineWidth = 1.2;
    this.ctx.setLineDash([6, 8]);
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, Physics.GRAVITY_WELL_RADIUS, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.setLineDash([]);

    // Additive swirling orbital arcs
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.strokeStyle = '#a855f7';
    this.ctx.shadowColor = '#a855f7';
    this.ctx.shadowBlur = 14;
    this.ctx.lineWidth = 2.2;

    for (let ring = 0; ring < 3; ring++) {
      const r = (14 + ring * 9) * pulse;
      const start = angle * (ring % 2 === 0 ? 1 : -1.3) + ring * 2.1;
      this.ctx.globalAlpha = 0.85 - ring * 0.2;
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, r, start, start + Math.PI * 1.15);
      this.ctx.stroke();
    }
    this.ctx.restore();

    // Dark singularity core with neon rim
    this.ctx.fillStyle = '#090414';
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    this.ctx.fill();
    this.ctx.strokeStyle = '#e879f9';
    this.ctx.lineWidth = 2;
    this.ctx.stroke();

    // TTL label (remaining turns)
    this.ctx.fillStyle = '#f5d0fe';
    this.ctx.font = `700 10px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(`${block.ttl ?? 1}T`, cx, cy + 0.5);

    this.ctx.restore();
  }

  private drawReactorBlock(block: Block, theme: ThemeConfig, timeMs: number): void {
    const cx = block.x + block.width / 2;
    const cy = block.y + block.height / 2;
    const flash = Math.max(0, Math.min(1, block.hitFlash ?? 0));
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.01);
    const scale = 1 + flash * 0.06;

    this.ctx.save();
    if (flash > 0) {
      this.ctx.translate(cx, cy);
      this.ctx.scale(scale, scale);
      this.ctx.translate(-cx, -cy);
    }

    this.drawRoundedRect(block.x, block.y, block.width, block.height, 8);
    this.ctx.fillStyle = `rgba(255, 85, 0, ${0.22 + pulse * 0.14})`;
    this.ctx.fill();

    if (flash > 0) {
      this.ctx.save();
      this.ctx.globalAlpha = flash * 0.72;
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fill();
      this.ctx.restore();
    }

    // Glowing fiery orange-red border
    this.ctx.strokeStyle = flash > 0.35 ? '#ffffff' : '#ff6b00';
    this.ctx.shadowColor = '#ff3b00';
    this.ctx.shadowBlur = 12 + pulse * 8 + flash * 10;
    this.ctx.lineWidth = 2.5;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    // Pulsing reactor core ring inside
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.strokeStyle = '#ffb703';
    this.ctx.lineWidth = 2;
    this.ctx.globalAlpha = 0.55 + pulse * 0.35;
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 15 + pulse * 3, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.restore();

    // Corner hazard notches
    this.ctx.strokeStyle = '#ffba08';
    this.ctx.lineWidth = 1.6;
    const m = 6;
    const l = 7;
    this.ctx.beginPath();
    this.ctx.moveTo(block.x + m, block.y + m + l);
    this.ctx.lineTo(block.x + m, block.y + m);
    this.ctx.lineTo(block.x + m + l, block.y + m);
    this.ctx.moveTo(block.x + block.width - m - l, block.y + block.height - m);
    this.ctx.lineTo(block.x + block.width - m, block.y + block.height - m);
    this.ctx.lineTo(block.x + block.width - m, block.y + block.height - m - l);
    this.ctx.stroke();

    // HP text
    this.ctx.fillStyle = flash > 0.55 ? '#070913' : '#fff7ed';
    this.ctx.font = `900 ${block.hp >= 100 ? 15 : 18}px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(block.hp.toString(), cx, cy + 1);

    this.ctx.restore();
  }

  private drawBossBlock(block: Block, theme: ThemeConfig, timeMs: number): void {
    const cx = block.x + block.width / 2;
    const cy = block.y + block.height / 2;
    const flash = Math.max(0, Math.min(1, block.hitFlash ?? 0));
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.007);
    const scale = 1 + flash * 0.03;
    const hpRatio = Math.max(0, Math.min(1, block.hp / Math.max(1, block.maxHp)));

    this.ctx.save();
    if (flash > 0) {
      this.ctx.translate(cx, cy);
      this.ctx.scale(scale, scale);
      this.ctx.translate(-cx, -cy);
    }

    // Armored boss hull
    this.drawRoundedRect(block.x, block.y, block.width, block.height, 10);
    this.ctx.fillStyle = 'rgba(255, 20, 75, 0.28)';
    this.ctx.fill();

    if (flash > 0) {
      this.ctx.save();
      this.ctx.globalAlpha = flash * 0.65;
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fill();
      this.ctx.restore();
    }

    // High-energy double outer frame
    this.ctx.strokeStyle = flash > 0.35 ? '#ffffff' : '#ff1e56';
    this.ctx.shadowColor = '#ff1e56';
    this.ctx.shadowBlur = 16 + pulse * 8;
    this.ctx.lineWidth = 3;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    this.drawRoundedRect(block.x + 5, block.y + 5, block.width - 10, block.height - 10, 6);
    this.ctx.strokeStyle = 'rgba(255, 200, 87, 0.65)';
    this.ctx.lineWidth = 1.4;
    this.ctx.stroke();

    // Boss HP bar at bottom interior
    const barX = block.x + 14;
    const barY = block.y + block.height - 13;
    const barW = block.width - 28;
    const barH = 5;
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    this.ctx.fillRect(barX, barY, barW, barH);
    this.ctx.fillStyle = '#ffbe0b';
    this.ctx.fillRect(barX, barY, barW * hpRatio, barH);

    // Label & HP
    this.ctx.fillStyle = '#ffbe0b';
    this.ctx.font = `800 10px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'top';
    this.ctx.fillText('ARMORED CORE BOSS', cx, block.y + 8);

    this.ctx.fillStyle = flash > 0.55 ? '#070913' : '#ffffff';
    this.ctx.font = `900 22px ${theme.fontFamily}`;
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText(block.hp.toString(), cx, cy + 4);

    this.ctx.restore();
  }

  private drawStandardOrStrongBlock(block: Block, theme: ThemeConfig): void {
    const isStrong = block.type === 'strong';
    const flash = Math.max(0, Math.min(1, block.hitFlash ?? 0));
    const strokeColor = isStrong ? theme.coreColor : block.color || theme.wallColor;
    const glowColor = isStrong ? theme.coreGlow : block.glowColor || theme.wallGlow;

    const cx = block.x + block.width / 2;
    const cy = block.y + block.height / 2;
    const scale = 1 + flash * 0.05;

    this.ctx.save();
    if (flash > 0) {
      this.ctx.translate(cx, cy);
      this.ctx.scale(scale, scale);
      this.ctx.translate(-cx, -cy);
    }

    this.drawRoundedRect(block.x, block.y, block.width, block.height, 8);
    this.ctx.fillStyle = isStrong ? 'rgba(255, 0, 85, 0.22)' : 'rgba(255, 255, 255, 0.07)';
    this.ctx.fill();

    if (flash > 0) {
      this.ctx.save();
      this.ctx.globalAlpha = flash * 0.68;
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fill();
      this.ctx.restore();
    }

    this.ctx.strokeStyle = flash > 0.35 ? '#ffffff' : strokeColor;
    this.ctx.shadowColor = flash > 0.35 ? '#ffffff' : glowColor;
    this.ctx.shadowBlur = (isStrong ? 12 : 7) + flash * 12;
    this.ctx.lineWidth = isStrong ? 2.5 : 2;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    if (isStrong) {
      this.drawRoundedRect(block.x + 4, block.y + 4, block.width - 8, block.height - 8, 5);
      this.ctx.strokeStyle = strokeColor;
      this.ctx.globalAlpha = 0.45;
      this.ctx.lineWidth = 1;
      this.ctx.stroke();
      this.ctx.globalAlpha = 1;
    }

    if (block.hp > 0) {
      this.ctx.fillStyle = flash > 0.55 ? '#070913' : theme.textColor;
      this.ctx.font = `800 ${block.hp >= 100 ? 16 : 19}px ${theme.fontFamily}`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(block.hp.toString(), cx, cy + 1);
    }

    this.ctx.restore();
  }

  /**
   * Renders active balls and neon motion trails using additive ('lighter') blending.
   */
  public drawBalls(balls: Ball[], theme: ThemeConfig): void {
    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';

    for (const ball of balls) {
      if (!ball.active) continue;

      const ballColor = ball.isClone ? '#c084fc' : ball.color || theme.ballColor;
      const glowColor = ball.isClone ? '#a855f7' : theme.ballGlow;

      // Additive neon trail
      const trailLen = ball.trail.length;
      if (trailLen > 1) {
        for (let i = 0; i < trailLen; i++) {
          const pt = ball.trail[i];
          const ratio = (i + 1) / (trailLen + 1);
          const radius = Math.max(1.5, ball.radius * ratio * 0.88);

          this.ctx.fillStyle = ballColor;
          this.ctx.globalAlpha = ratio * ratio * (ball.isClone ? 0.38 : 0.48);
          this.ctx.beginPath();
          this.ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
          this.ctx.fill();
        }
        this.ctx.globalAlpha = 1;
      }

      // Main ball body
      this.ctx.fillStyle = ballColor;
      this.ctx.shadowColor = glowColor;
      this.ctx.shadowBlur = ball.isClone ? 14 : 12;
      this.ctx.globalAlpha = ball.isClone ? 0.82 : 1;
      this.ctx.beginPath();
      this.ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.shadowBlur = 0;

      // Holographic clone outer ring vs bright real core
      if (ball.isClone) {
        this.ctx.strokeStyle = '#f5d0fe';
        this.ctx.lineWidth = 1.5;
        this.ctx.beginPath();
        this.ctx.arc(ball.x, ball.y, ball.radius + 2.5, 0, Math.PI * 2);
        this.ctx.stroke();
      } else {
        this.ctx.fillStyle = '#ffffff';
        this.ctx.globalAlpha = 0.85;
        this.ctx.beginPath();
        this.ctx.arc(ball.x, ball.y, ball.radius * 0.44, 0, Math.PI * 2);
        this.ctx.fill();
      }

      this.ctx.globalAlpha = 1;
    }

    this.ctx.restore();
  }

  public drawShockwaves(shockwaves: Shockwave[]): void {
    if (shockwaves.length === 0) return;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';

    for (const sw of shockwaves) {
      const alpha = Math.max(0, Math.min(1, sw.alpha));
      if (alpha <= 0) continue;

      this.ctx.globalAlpha = alpha;
      this.ctx.strokeStyle = sw.color;
      this.ctx.shadowColor = sw.color;
      this.ctx.shadowBlur = 14;
      this.ctx.lineWidth = Math.max(1, sw.lineWidth * alpha);
      this.ctx.beginPath();
      this.ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  public drawLightningArcs(arcs: LightningArc[]): void {
    if (arcs.length === 0) return;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    for (const arc of arcs) {
      if (arc.points.length < 2) continue;
      const alpha = Math.max(0, Math.min(1, arc.alpha));
      if (alpha <= 0) continue;

      // Outer neon plasma glow
      this.ctx.globalAlpha = alpha * 0.9;
      this.ctx.strokeStyle = arc.color;
      this.ctx.shadowColor = arc.color;
      this.ctx.shadowBlur = 16;
      this.ctx.lineWidth = 4.5;
      this.ctx.beginPath();
      this.ctx.moveTo(arc.points[0].x, arc.points[0].y);
      for (let i = 1; i < arc.points.length; i++) {
        this.ctx.lineTo(arc.points[i].x, arc.points[i].y);
      }
      this.ctx.stroke();

      // Inner hot white electric core
      this.ctx.globalAlpha = alpha;
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.shadowBlur = 4;
      this.ctx.lineWidth = 1.6;
      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  public drawParticles(particles: Particle[]): void {
    if (particles.length === 0) return;

    this.ctx.save();
    this.ctx.globalCompositeOperation = 'lighter';

    for (const p of particles) {
      const alpha = Math.max(0, Math.min(1, p.alpha));
      if (alpha <= 0) continue;

      this.ctx.globalAlpha = alpha;
      this.ctx.fillStyle = p.color;
      this.ctx.shadowColor = p.color;
      this.ctx.shadowBlur = p.shape === 'shard' ? 6 : 9;

      if (p.shape === 'shard') {
        this.ctx.save();
        this.ctx.translate(p.x, p.y);
        this.ctx.rotate(p.rotation ?? 0);
        const w = p.size * 2.2;
        const h = p.size * 0.95;
        this.ctx.fillRect(-w / 2, -h / 2, w, h);
        this.ctx.restore();
      } else {
        this.ctx.beginPath();
        this.ctx.arc(p.x, p.y, Math.max(0.8, p.size * (0.4 + 0.6 * alpha)), 0, Math.PI * 2);
        this.ctx.fill();
      }
    }

    this.ctx.restore();
  }

  public drawFloatingTexts(texts: FloatingText[], theme: ThemeConfig): void {
    if (texts.length === 0) return;

    this.ctx.save();
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';

    for (const ft of texts) {
      const alpha = Math.max(0, Math.min(1, ft.alpha));
      if (alpha <= 0) continue;

      const progress = 1 - Math.max(0, ft.life / Math.max(0.01, ft.maxLife));
      const popScale = progress < 0.15 ? 0.7 + (progress / 0.15) * 0.45 : 1.15 - progress * 0.15;
      const fontSize = ft.fontSize ?? 16;

      this.ctx.save();
      this.ctx.translate(ft.x, ft.y);
      this.ctx.scale(popScale, popScale);
      this.ctx.globalAlpha = alpha;
      this.ctx.font = `800 ${fontSize}px ${theme.fontFamily}`;

      this.ctx.strokeStyle = 'rgba(7, 9, 19, 0.9)';
      this.ctx.lineWidth = 3.5;
      this.ctx.strokeText(ft.text, 0, 0);

      this.ctx.fillStyle = ft.color;
      this.ctx.shadowColor = ft.color;
      this.ctx.shadowBlur = 8;
      this.ctx.fillText(ft.text, 0, 0);
      this.ctx.restore();
    }

    this.ctx.restore();
  }

  /**
   * Renders the Roguelite PERK_SELECT overlay with 3 interactive upgrade cards.
   */
  public drawPerkSelect(state: GameState, theme: ThemeConfig, timeMs: number): void {
    if (state.phase !== 'PERK_SELECT' || state.perkChoices.length === 0) return;

    const w = this.transform.logicalWidth;
    const h = this.transform.logicalHeight;
    const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.005);

    this.ctx.save();

    // Dark glass backdrop below HUD
    this.ctx.fillStyle = 'rgba(5, 7, 15, 0.88)';
    this.ctx.fillRect(0, Physics.TOP_BOUNDARY, w, h - Physics.TOP_BOUNDARY);

    // Header title
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillStyle = theme.wallColor;
    this.ctx.shadowColor = theme.wallGlow;
    this.ctx.shadowBlur = 14 + pulse * 6;
    this.ctx.font = `900 30px ${theme.fontFamily}`;
    this.ctx.fillText('CORE UPGRADE', w / 2, 162);
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    this.ctx.font = `600 13px ${theme.fontFamily}`;
    this.ctx.fillText(
      `WAVE ${state.completedWaves} CLEARED  •  TAP A CARD OR PRESS [1] [2] [3]`,
      w / 2,
      202
    );

    // 3 Upgrade Cards
    for (let i = 0; i < state.perkChoices.length && i < Renderer.PERK_CARDS.length; i++) {
      const perk = state.perkChoices[i];
      const card = Renderer.PERK_CARDS[i];
      const currentStacks = state.perks[perk.id] ?? 0;

      // Card container
      this.drawRoundedRect(card.x, card.y, card.width, card.height, 14);
      this.ctx.fillStyle = 'rgba(13, 18, 34, 0.96)';
      this.ctx.fill();

      this.ctx.strokeStyle = perk.accentColor;
      this.ctx.shadowColor = perk.accentColor;
      this.ctx.shadowBlur = 12;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
      this.ctx.shadowBlur = 0;

      // Left accent bar
      this.drawRoundedRect(card.x + 12, card.y + 16, 6, card.height - 32, 3);
      this.ctx.fillStyle = perk.accentColor;
      this.ctx.fill();

      // Key badge [1] / [2] / [3]
      const keySize = 32;
      const keyX = card.x + 30;
      const keyY = card.y + 20;
      this.drawRoundedRect(keyX, keyY, keySize, keySize, 8);
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      this.ctx.fill();
      this.ctx.strokeStyle = perk.accentColor;
      this.ctx.lineWidth = 1.5;
      this.ctx.stroke();

      this.ctx.fillStyle = perk.accentColor;
      this.ctx.font = `900 16px ${theme.fontFamily}`;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(`${i + 1}`, keyX + keySize / 2, keyY + keySize / 2 + 1);

      // Perk Name
      this.ctx.fillStyle = '#ffffff';
      this.ctx.font = `800 19px ${theme.fontFamily}`;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText(perk.name, keyX + keySize + 14, keyY + keySize / 2 + 1);

      // Stack / NEW badge on top right
      const badgeLabel = currentStacks > 0 ? `LVL ${currentStacks} -> ${currentStacks + 1}` : 'NEW';
      this.ctx.font = `700 11px ${theme.fontFamily}`;
      const badgeW = this.ctx.measureText(badgeLabel).width + 16;
      const badgeX = card.x + card.width - badgeW - 18;
      const badgeY = card.y + 24;
      this.drawRoundedRect(badgeX, badgeY, badgeW, 22, 6);
      this.ctx.fillStyle = perk.accentColor;
      this.ctx.globalAlpha = 0.2;
      this.ctx.fill();
      this.ctx.globalAlpha = 1;
      this.ctx.strokeStyle = perk.accentColor;
      this.ctx.lineWidth = 1;
      this.ctx.stroke();

      this.ctx.fillStyle = perk.accentColor;
      this.ctx.textAlign = 'center';
      this.ctx.fillText(badgeLabel, badgeX + badgeW / 2, badgeY + 11.5);

      // Wrapped description text
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      this.ctx.font = `500 14px ${theme.fontFamily}`;
      this.ctx.textAlign = 'left';
      this.ctx.textBaseline = 'top';
      this.drawWrappedText(
        perk.description,
        card.x + 30,
        card.y + 66,
        card.width - 54,
        20
      );
    }

    this.ctx.restore();
  }

  private drawWrappedText(
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ): void {
    const words = text.split(' ');
    let line = '';
    let currentY = y;

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (this.ctx.measureText(candidate).width > maxWidth && line) {
        this.ctx.fillText(line, x, currentY);
        line = word;
        currentY += lineHeight;
      } else {
        line = candidate;
      }
    }

    if (line) {
      this.ctx.fillText(line, x, currentY);
    }
  }

  public drawGameOver(state: GameState, theme: ThemeConfig): void {
    if (state.phase !== 'GAME_OVER') return;

    const w = this.transform.logicalWidth;
    const h = this.transform.logicalHeight;
    const btn = Renderer.RESTART_BUTTON;

    this.ctx.save();

    this.ctx.fillStyle = 'rgba(5, 7, 15, 0.88)';
    this.ctx.fillRect(0, Physics.TOP_BOUNDARY, w, h - Physics.TOP_BOUNDARY);

    const cardX = 66;
    const cardY = 285;
    const cardW = w - 132;
    const cardH = 370;
    this.drawRoundedRect(cardX, cardY, cardW, cardH, 16);
    this.ctx.fillStyle = 'rgba(14, 18, 32, 0.96)';
    this.ctx.fill();
    this.ctx.strokeStyle = theme.coreColor;
    this.ctx.shadowColor = theme.coreGlow;
    this.ctx.shadowBlur = 18;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = '#ff2a55';
    this.ctx.shadowColor = '#ff2a55';
    this.ctx.shadowBlur = 14;
    this.ctx.font = `900 42px ${theme.fontFamily}`;
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('GAME OVER', w / 2, 348);
    this.ctx.shadowBlur = 0;

    this.ctx.fillStyle = theme.textColor;
    this.ctx.font = `700 24px ${theme.fontFamily}`;
    this.ctx.fillText(`SCORE: ${state.score}`, w / 2, 416);

    const totalPerkLevels = (Object.values(state.perks) as Array<number | undefined>).reduce<number>(
      (acc, val) => acc + (val ?? 0),
      0
    );

    this.ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
    this.ctx.font = `600 16px ${theme.fontFamily}`;
    this.ctx.fillText(`BEST: ${state.highScore}`, w / 2, 456);
    this.ctx.fillText(`WAVE REACHED: ${state.round}`, w / 2, 488);
    this.ctx.fillText(`UPGRADES COLLECTED: ${totalPerkLevels}`, w / 2, 520);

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
