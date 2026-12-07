import type { ThemeConfig, ThemeId } from '../types/game';

export const THEMES: Record<ThemeId, ThemeConfig> = {
  CYBER_NEON: {
    id: 'CYBER_NEON',
    name: 'Cyber Neon',
    background: '#070913',
    gridColor: 'rgba(0, 243, 255, 0.04)',
    wallColor: '#00f3ff',
    wallGlow: '#00f3ff',
    coreColor: '#ff0055',
    coreGlow: '#ff0055',
    ballColor: '#00ffff',
    ballGlow: '#00f3ff',
    textColor: '#ffffff',
    fontFamily: 'system-ui, -apple-system, sans-serif'
  },
  MINIMAL_GOLD: {
    id: 'MINIMAL_GOLD',
    name: 'Minimal Gold',
    background: '#0d0d0d',
    gridColor: 'rgba(212, 175, 55, 0.04)',
    wallColor: '#d4af37',
    wallGlow: '#aa8c2c',
    coreColor: '#f39c12',
    coreGlow: '#e67e22',
    ballColor: '#f1c40f',
    ballGlow: '#f39c12',
    textColor: '#ecf0f1',
    fontFamily: 'system-ui, -apple-system, sans-serif'
  },
  RETRO_ARCADE: {
    id: 'RETRO_ARCADE',
    name: 'Retro Arcade',
    background: '#120428',
    gridColor: 'rgba(255, 0, 255, 0.05)',
    wallColor: '#ff00ff',
    wallGlow: '#ff00aa',
    coreColor: '#00ff66',
    coreGlow: '#00cc44',
    ballColor: '#ffff00',
    ballGlow: '#ffaa00',
    textColor: '#00ffff',
    fontFamily: 'system-ui, -apple-system, sans-serif'
  }
};
