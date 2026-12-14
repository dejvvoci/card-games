/**
 * Ekuiteti me Monte Carlo: sa shpesh fiton dora ime (barazimet ndahen) kur letrat e panjohura
 * shpërndahen rastësisht. Ndalet te numri i simulimeve ose te buxheti kohor, cilido të vijë më parë.
 */
import { Card } from '../../../models/card.model';
import { createRng } from '../../sudoku/engine/rng';
import { RandomInt, fullDeck } from '../engine/deck';
import { evaluate } from '../engine/evaluator';
import { chenScore, scoreForTop } from './hand-strength';
import { Effort } from './types';

export const SIMULATIONS = 800;
export const BUDGET_MS = 60;
/** Edhe në pajisje të ngadalta bëhen të paktën kaq, përndryshe rezultati është zhurmë */
const MIN_SIMULATIONS = 200;

export interface EquityInput {
  hole: readonly Card[];
  board: readonly Card[];
  /** Një numër për çdo kundërshtar: pjesa e duarve më të mira që supozohet se mban (1 = çdo dorë) */
  opponents: readonly number[];
  random: RandomInt;
  effort?: Effort;
}

const key = (card: Card) => `${card.suit}${card.rank}`;

export function estimateEquity({ hole, board, opponents, random, effort }: EquityInput): number {
  const simulations = effort?.simulations ?? SIMULATIONS;
  const budget = effort?.budgetMs ?? BUDGET_MS;
  const now = effort?.now ?? (() => performance.now());
  // RNG i shpejtë për letrat, i mbjellë një herë nga rastësia e lojës
  const rng = createRng(random(0x100000000));

  const known = new Set([...hole, ...board].map(key));
  const rest = fullDeck().filter((card) => !known.has(key(card)));
  // diapazonet e ngushta shpërndahen të parat, sa ka ende letra të mira
  const thresholds = [...opponents].sort((a, b) => a - b).map(scoreForTop);

  const start = now();
  let won = 0;
  let runs = 0;
  while (runs < simulations) {
    if (runs >= MIN_SIMULATIONS && runs % 50 === 0 && now() - start >= budget) break;

    let used = 0;
    const draw = (): Card => {
      const j = used + Math.floor(rng() * (rest.length - used));
      [rest[used], rest[j]] = [rest[j], rest[used]];
      return rest[used++];
    };
    const hands = thresholds.map((threshold) => {
      for (let attempt = 0; ; attempt++) {
        const mark = used;
        const pair = [draw(), draw()];
        if (attempt >= 20 || chenScore(pair) >= threshold) return pair;
        used = mark;
      }
    });
    const community = [...board];
    while (community.length < 5) community.push(draw());

    const mine = evaluate([...hole, ...community]).score;
    let ties = 0;
    let lost = false;
    for (const hand of hands) {
      const theirs = evaluate([...hand, ...community]).score;
      if (theirs > mine) {
        lost = true;
        break;
      }
      if (theirs === mine) ties++;
    }
    if (!lost) won += 1 / (ties + 1);
    runs++;
  }
  return won / runs;
}
