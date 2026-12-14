/** Sa e fortë është një dorë: preflop, pas flop-it dhe draw-t. */
import { Card } from '../../../models/card.model';
import { SUITS, fullDeck } from '../engine/deck';
import { CATEGORY, evaluate } from '../engine/evaluator';

/** Forca preflop sipas formulës së Chen-it: nga -1 (7-2) te 20 (AA) */
export function chenScore([a, b]: readonly Card[]): number {
  const high = Math.max(a.rank, b.rank);
  const low = Math.min(a.rank, b.rank);
  const base = high === 14 ? 10 : high === 13 ? 8 : high === 12 ? 7 : high === 11 ? 6 : high / 2;
  if (high === low) return Math.ceil(Math.max(5, base * 2));

  const gap = high - low - 1;
  const penalty = gap >= 4 ? 5 : [0, 1, 2, 4][gap];
  const suited = a.suit === b.suit ? 2 : 0;
  const connector = gap <= 1 && high < 12 ? 1 : 0;
  return Math.ceil(base - penalty + suited + connector);
}

/** Pikët e të 1326 duarve të mundshme, nga më e mira */
const ALL_SCORES: readonly number[] = (() => {
  const deck = fullDeck();
  return deck
    .flatMap((a, i) => deck.slice(i + 1).map((b) => chenScore([a, b])))
    .sort((x, y) => y - x);
})();

/** Pragu që lë brenda pjesën `share` (0–1) të duarve më të mira */
export function scoreForTop(share: number): number {
  if (share >= 1) return -Infinity;
  return ALL_SCORES[Math.max(0, Math.ceil(share * ALL_SCORES.length) - 1)];
}

export interface Draws {
  flush: boolean;
  /** 'open' = dy vlera e mbyllin shkallën, 'gutshot' = vetëm një */
  straight: 'open' | 'gutshot' | null;
}

function hasStraight(ranks: Set<number>): boolean {
  let run = 0;
  for (let rank = 14; rank >= 1; rank--) {
    run = ranks.has(rank === 1 ? 14 : rank) ? run + 1 : 0;
    if (run === 5) return true;
  }
  return false;
}

/** Draw-t që varen nga letrat e mia; ka kuptim vetëm në flop dhe turn */
export function findDraws(hole: readonly Card[], board: readonly Card[]): Draws {
  const none: Draws = { flush: false, straight: null };
  if (board.length !== 3 && board.length !== 4) return none;

  const cards = [...hole, ...board];
  const made = evaluate(cards).category;
  const flush =
    made < CATEGORY.FLUSH &&
    SUITS.some(
      (suit) =>
        cards.filter((c) => c.suit === suit).length === 4 && hole.some((c) => c.suit === suit),
    );
  if (made >= CATEGORY.STRAIGHT) return { flush, straight: null };

  let outs = 0;
  for (let rank = 2; rank <= 14; rank++) {
    const mine = new Set([...cards.map((c) => c.rank), rank]);
    const shared = new Set([...board.map((c) => c.rank), rank]);
    if (hasStraight(mine) && !hasStraight(shared)) outs++;
  }
  return { flush, straight: outs >= 2 ? 'open' : outs === 1 ? 'gutshot' : null };
}

export type MadeStrength = 'strong' | 'pair' | 'draw' | 'nothing';

/** Sa ndihmojnë letrat e mia përtej asaj që e ka gjithë tavolina (pas flop-it) */
export function madeStrength(hole: readonly Card[], board: readonly Card[]): MadeStrength {
  const mine = evaluate([...hole, ...board]).category;
  const shared = evaluate(board).category;
  if (mine > shared) {
    const big = mine >= CATEGORY.STRAIGHT || (mine >= CATEGORY.TWO_PAIR && mine - shared >= 2);
    return big ? 'strong' : 'pair';
  }
  const draws = findDraws(hole, board);
  return draws.flush || draws.straight === 'open' ? 'draw' : 'nothing';
}
