// Win rate as the site shows it: byes count as wins, and the rate is wins
// (byes included) over every round played.
import type { PlayerStats } from "@/types";

/** Every round played, byes included. */
export const roundsOf = (s: PlayerStats) => s.wins + s.byes + s.losses + s.draws;

/** Wins with byes added: the first number of the record. */
export const winsOf = (s: PlayerStats) => s.wins + s.byes;

/** Wins (byes included) over rounds, 0..1; 0 when no rounds were played. */
export const winRateOf = (s: PlayerStats) => (roundsOf(s) > 0 ? winsOf(s) / roundsOf(s) : 0);

/** 95% Wilson interval of a win rate: how far the true rate could plausibly
    be from the measured one. Wide with few rounds, narrow with many. */
export function winRateInterval(s: PlayerStats): [number, number] {
  const n = roundsOf(s);
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = winsOf(s) / n;
  const centre = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}
