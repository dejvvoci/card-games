/** Pot-i kryesor, side pot-et dhe ndarja e tyre. */
import { Pot } from './types';

export interface Contribution {
  id: string;
  amount: number;
  /** Ka bërë fold (ose s'merr pjesë): çipat mbeten në pot, por s'ka të drejtë mbi të */
  folded: boolean;
}

/** Çdo nivel all-in hap një pot të ri, vetëm për ata që e kanë arritur atë nivel */
export function buildPots(contributions: readonly Contribution[]): Pot[] {
  const levels = [
    ...new Set(contributions.filter((c) => !c.folded && c.amount > 0).map((c) => c.amount)),
  ].sort((a, b) => a - b);

  const pots: Pot[] = [];
  let previous = 0;
  for (const level of levels) {
    let amount = 0;
    for (const c of contributions) amount += Math.max(0, Math.min(c.amount, level) - previous);
    const eligible = contributions.filter((c) => !c.folded && c.amount >= level).map((c) => c.id);
    pots.push({ amount, eligible });
    previous = level;
  }
  // çipat e dikujt që bëri fold mbi nivelin më të lartë mbeten te pot-i i fundit
  const rest = contributions.reduce((sum, c) => sum + Math.max(0, c.amount - previous), 0);
  if (rest && pots.length) pots[pots.length - 1].amount += rest;
  return pots;
}

/** Ndan pot-in; çipat tek u shkojnë fituesve të parë në radhën e dhënë (majtas butonit) */
export function splitPot(amount: number, winners: readonly string[]): Record<string, number> {
  const base = Math.floor(amount / winners.length);
  const odd = amount - base * winners.length;
  return Object.fromEntries(winners.map((id, i) => [id, base + (i < odd ? 1 : 0)]));
}
