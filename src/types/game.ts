export type ThemeId = 'CYBER_NEON' | 'MINIMAL_GOLD' | 'RETRO_ARCADE';

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  background: string;
  gridColor: string;
  wallColor: string;
  wallGlow: string;
  coreColor: string;
  coreGlow: string;
  ballColor: string;
  ballGlow: string;
  textColor: string;
  fontFamily: string;
}

export type GamePhase = 'IDLE' | 'AIMING' | 'SHOOTING' | 'ROUND_END' | 'GAME_OVER';

export interface Vector2D {
  x: number;
  y: number;
}

export interface Ball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  active: boolean;
  trail: Vector2D[];
  color?: string;
}

export type BlockType = 'standard' | 'strong' | 'BONUS_BALL' | 'explosive' | 'laser';

export interface Block {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  type: BlockType;
  value: number;
  hitFlash?: number;
  color?: string;
  glowColor?: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
  shape?: 'circle' | 'shard';
  rotation?: number;
  vRot?: number;
  drag?: number;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
  vy: number;
  life: number;
  maxLife: number;
  fontSize?: number;
}

export interface ViewportTransform {
  logicalWidth: number;
  logicalHeight: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  dpr: number;
}

export interface GameState {
  phase: GamePhase;
  score: number;
  highScore: number;
  round: number;
  combo: number;
  ballsCount: number;
  ballsReady: number;
  ballsInFlight: number;
  pendingBalls: number;
  launchPos: Vector2D;
  nextLaunchX: number | null;
  aimVector: Vector2D;
  isAiming: boolean;
  theme: ThemeId;
  soundEnabled: boolean;
  musicEnabled: boolean;
  isSpeedUp: boolean;
  speedMultiplier: number;
  launchTimer: number;
  ballsToLaunch: number;
}
