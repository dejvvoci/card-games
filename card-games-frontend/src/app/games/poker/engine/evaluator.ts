/** Dora më e mirë me 5 letra nga 5 deri në 7 letra. */
import { Card } from '../../../models/card.model';
import { SUITS } from './deck';
import { HandCategory } from './types';

export const CATEGORY = {
  HIGH_CARD: 0,
  PAIR: 1,
  TWO_PAIR: 2,
  TRIPS: 3,
  STRAIGHT: 4,
  FLUSH: 5,
  FULL_HOUSE: 6,
  QUADS: 7,
  STRAIGHT_FLUSH: 8,
} as const;

const NAMES = [
  'Letra e lartë',
  'Një çift',
  'Dy çifte',
  'Tris',
  'Shkallë',
  'Ngjyrë',
  'Full',
  'Poker',
  'Shkallë me ngjyrë',
];

export interface Hand {
  category: HandCategory;
  /** Sa më i lartë, aq më e fortë dora; duar të barabarta kanë të njëjtin numër */
  score: number;
  /** 5 letrat që formojnë dorën, nga më e rëndësishmja */
  cards: Card[];
}

export function handName(hand: Hand): string {
  const royal = hand.category === CATEGORY.STRAIGHT_FLUSH && hand.cards[0].rank === 14;
  return royal ? 'Royal flush' : NAMES[hand.category];
}

function toHand(category: HandCategory, cards: Card[]): Hand {
  // te 5-4-3-2-A asi vlen si 1
  const wheel =
    (category === CATEGORY.STRAIGHT || category === CATEGORY.STRAIGHT_FLUSH) && cards[0].rank === 5;
  let score: number = category;
  for (let i = 0; i < cards.length; i++) {
    score = score * 15 + (wheel && i === 4 ? 1 : cards[i].rank);
  }
  return { category, score, cards };
}

/** Shkalla më e lartë te letra të renditura nga më e madhja, ose null */
function straightIn(sorted: readonly Card[]): Card[] | null {
  const byRank: Card[] = [];
  for (const card of sorted) byRank[card.rank] ??= card;
  if (byRank[14]) byRank[1] = byRank[14];

  let run: Card[] = [];
  for (let rank = 14; rank >= 1; rank--) {
    const card = byRank[rank];
    if (!card) {
      run = [];
      continue;
    }
    run.push(card);
    if (run.length === 5) return run;
  }
  return null;
}

export function evaluate(input: readonly Card[]): Hand {
  const cards = [...input].sort((a, b) => b.rank - a.rank);

  let flush: Card[] | null = null;
  for (const suit of SUITS) {
    const same = cards.filter((c) => c.suit === suit);
    if (same.length >= 5) flush = same;
  }
  if (flush) {
    const straightFlush = straightIn(flush);
    if (straightFlush) return toHand(CATEGORY.STRAIGHT_FLUSH, straightFlush);
  }

  // grupet e së njëjtës vlerë: më të mëdhatë së pari, pastaj vlera më e lartë
  const groups: Card[][] = [];
  for (const card of cards) {
    const last = groups[groups.length - 1];
    if (last && last[0].rank === card.rank) last.push(card);
    else groups.push([card]);
  }
  groups.sort((a, b) => b.length - a.length || b[0].rank - a[0].rank);
  const [first, second] = groups;
  const withKickers = (category: HandCategory, made: Card[]) =>
    toHand(category, [...made, ...cards.filter((c) => !made.includes(c))].slice(0, 5));

  if (first.length === 4) return withKickers(CATEGORY.QUADS, first);
  if (first.length === 3 && second && second.length >= 2) {
    return toHand(CATEGORY.FULL_HOUSE, [...first, second[0], second[1]]);
  }
  if (flush) return toHand(CATEGORY.FLUSH, flush.slice(0, 5));
  const straight = straightIn(cards);
  if (straight) return toHand(CATEGORY.STRAIGHT, straight);
  if (first.length === 3) return withKickers(CATEGORY.TRIPS, first);
  if (first.length === 2 && second?.length === 2) {
    return withKickers(CATEGORY.TWO_PAIR, [...first, ...second]);
  }
  if (first.length === 2) return withKickers(CATEGORY.PAIR, first);
  return toHand(CATEGORY.HIGH_CARD, cards.slice(0, 5));
}
