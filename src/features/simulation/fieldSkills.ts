import { buildClub, defenseCard } from './roster.ts';
import type { Game, Team } from './types';

// Adjustments from position defaults, keyed by MLB player ID. Positive is better.
// Example only, not measured ratings:
// 519203: { reaction_ms: 20, speed_pct: 3, range_ft: 0.25, arm_mph: 2 }
export const fieldSkills: Record<number, Partial<{
  reaction_ms: number;
  speed_pct: number;
  range_ft: number;
  arm_mph: number;
}>> = {};

export function lineupSkills(teams: Team[], indices: number[], game: Game) {
  return indices.map((index, side) => {
    const club = buildClub(teams[index]);
    const { order, pitcher } = game.sides[side];
    return defenseCard(club, order, club.arms[pitcher])
      .slice(0, 7).map((player) => fieldSkills[player.id] ?? {});
  });
}
