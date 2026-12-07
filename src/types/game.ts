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

export type GamePhase =
  | 'IDLE'
  | 'AIMING'
  | 'SHOOTING'
  | 'ROUND_END'
  | 'PERK_SELECT'
  | 'GAME_OVER';

export type PerkId =
  | 'CHAIN_LIGHTNING'
  | 'PHANTOM_SPLIT'
  | 'OVERKILL_PIERCE'
  | 'PLASMA_CRIT'
  | 'MAGNET_CORE';

export interface PerkDefinition {
  id: PerkId;
  name: string;
  shortLabel: string;
  description: string;
  accentColor: string;
  maxStacks: number;
}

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
  isClone: boolean;
  ricochetCount: number;
  color?: string;
}

export type BlockType =
  | 'standard'
  | 'strong'
  | 'BONUS_BALL'
  | 'REACTOR'
  | 'GRAVITY_WELL'
  | 'BOSS';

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
  ttl?: number;
  colSpan?: number;
  detonated?: boolean;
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

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  lineWidth: number;
}

export interface LightningArc {
  points: Vector2D[];
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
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
  completedWaves: number;
  combo: number;
  ballsCount: number;
  ballsReady: number;
  ballsInFlight: number;
  clonesInFlight: number;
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
  perks: Partial<Record<PerkId, number>>;
  perkChoices: PerkDefinition[];
}
