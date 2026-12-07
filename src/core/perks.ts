import type { GameState, PerkDefinition, PerkId } from '../types/game';

export const PERK_CATALOG: readonly PerkDefinition[] = [
  {
    id: 'CHAIN_LIGHTNING',
    name: 'CHAIN LIGHTNING',
    shortLabel: 'BOLT',
    description: '30% chance on hit to arc neon lightning to 2 nearest blocks.',
    accentColor: '#38bdf8',
    maxStacks: 3
  },
  {
    id: 'PHANTOM_SPLIT',
    name: 'PHANTOM SPLIT',
    shortLabel: 'CLONE',
    description: 'Every 8th ricochet spawns a holographic clone ball for the turn.',
    accentColor: '#c084fc',
    maxStacks: 2
  },
  {
    id: 'OVERKILL_PIERCE',
    name: 'OVERKILL PIERCE',
    shortLabel: 'PIERCE',
    description: 'Lethal hits pierce straight through destroyed blocks without bouncing.',
    accentColor: '#f43f5e',
    maxStacks: 1
  },
  {
    id: 'PLASMA_CRIT',
    name: 'PLASMA CRIT',
    shortLabel: 'CRIT',
    description: '20% chance to deal 3x damage with a shockwave and 25ms hit-stop.',
    accentColor: '#facc15',
    maxStacks: 3
  },
  {
    id: 'MAGNET_CORE',
    name: 'MAGNET CORE',
    shortLabel: 'MAGNET',
    description: 'Expands bonus pickup magnet radius and grants +2 balls immediately.',
    accentColor: '#34d399',
    maxStacks: 5
  }
];

export const PERK_WAVE_INTERVAL = 3;

export function getPerkDefinition(id: PerkId): PerkDefinition {
  const found = PERK_CATALOG.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown perk id: ${id}`);
  }
  return found;
}

export function getPerkStacks(state: GameState, id: PerkId): number {
  return state.perks[id] ?? 0;
}

export function hasPerk(state: GameState, id: PerkId): boolean {
  return getPerkStacks(state, id) > 0;
}

/**
 * Picks 3 distinct random perk cards, prioritizing perks below maxStacks.
 */
export function rollPerkChoices(
  activePerks: Partial<Record<PerkId, number>>,
  count: number = 3
): PerkDefinition[] {
  const eligible = PERK_CATALOG.filter(
    (perk) => (activePerks[perk.id] ?? 0) < perk.maxStacks
  );
  const pool = eligible.length >= count ? [...eligible] : [...PERK_CATALOG];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, Math.min(count, pool.length));
}

/**
 * Applies the selected perk to GameState.
 */
export function applyPerk(perkId: PerkId, state: GameState): PerkDefinition {
  const def = getPerkDefinition(perkId);
  const current = state.perks[perkId] ?? 0;
  state.perks[perkId] = Math.min(def.maxStacks, current + 1);

  if (perkId === 'MAGNET_CORE') {
    state.ballsCount += 2;
    state.ballsReady += 2;
  }

  return def;
}
