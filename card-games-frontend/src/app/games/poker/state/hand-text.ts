/**
 * Përshkrimi i një dore në anglisht, i gjeneruar nga rezultati i evaluator-it:
 * "Full House, Kings full of Sevens", "Flush, Ace high", "One Pair, Queens, Ace kicker".
 */
import { CATEGORY, evaluate } from '../engine/evaluator';
import { ShownHand } from '../engine/types';
import { HAND_NAME, ROYAL_FLUSH, rankName, rankPlural } from './poker-terms';

/** Letrat që formojnë kombinimin dhe kicker-at, sipas renditjes që jep evaluator-i */
interface Breakdown {
  made: number[];
  kickers: number[];
}

function breakdown({ category, cards }: ShownHand): Breakdown {
  const r = cards.map((c) => c.rank);
  switch (category) {
    case CATEGORY.QUADS:
      return { made: [r[0]], kickers: r.slice(4) };
    case CATEGORY.TRIPS:
      return { made: [r[0]], kickers: r.slice(3) };
    case CATEGORY.TWO_PAIR:
      return { made: [r[0], r[2]], kickers: r.slice(4) };
    case CATEGORY.PAIR:
      return { made: [r[0]], kickers: r.slice(2) };
    default:
      return { made: r, kickers: [] };
  }
}

/** Emri i kategorisë pa detaje: "Full House", "Royal Flush" */
export function categoryName({ category, cards }: ShownHand): string {
  const royal = category === CATEGORY.STRAIGHT_FLUSH && cards[0].rank === 14;
  return royal ? ROYAL_FLUSH : HAND_NAME[category];
}

/** Dora pa kicker: "Two Pair, Aces and Fives" */
function baseText(hand: ShownHand): string {
  const name = categoryName(hand);
  const r = hand.cards.map((c) => c.rank);
  switch (hand.category) {
    case CATEGORY.HIGH_CARD:
      return `${name}, ${rankName(r[0])}`;
    case CATEGORY.PAIR:
    case CATEGORY.TRIPS:
    case CATEGORY.QUADS:
      return `${name}, ${rankPlural(r[0])}`;
    case CATEGORY.TWO_PAIR:
      return `${name}, ${rankPlural(r[0])} and ${rankPlural(r[2])}`;
    case CATEGORY.FULL_HOUSE:
      return `${name}, ${rankPlural(r[0])} full of ${rankPlural(r[3])}`;
    case CATEGORY.STRAIGHT:
    case CATEGORY.FLUSH:
      return `${name}, ${rankName(r[0])} high`;
    default:
      // te 5-4-3-2-A letra e parë është 5, ndaj shkalla me ngjyrë del "Five high"
      return name === ROYAL_FLUSH ? name : `${name}, ${rankName(r[0])} high`;
  }
}

/**
 * Letra që e vendos fituesin kur dy duar kanë të njëjtin kombinim, ose null.
 * Kicker-i i vlefshëm është i pari ku fituesi ka letër më të madhe se kundërshtari më i mirë.
 */
function decidingKicker(hand: ShownHand, rival: ShownHand | null): number | null {
  if (!rival || rival.category !== hand.category) return null;
  const mine = breakdown(hand);
  const theirs = breakdown(rival);
  if (mine.made.some((rank, i) => rank !== theirs.made[i])) return null;
  for (let i = 0; i < mine.kickers.length; i++) {
    if (mine.kickers[i] !== theirs.kickers[i]) {
      return mine.kickers[i] > theirs.kickers[i] ? mine.kickers[i] : null;
    }
  }
  return null;
}

/**
 * Përshkrimi i plotë i dorës. `rival` = dora më e mirë që humbi në të njëjtin pot;
 * kicker-i shtohet vetëm kur ai vendos fituesin.
 */
export function describeHand(hand: ShownHand, rival: ShownHand | null = null): string {
  const kicker = decidingKicker(hand, rival);
  const text = baseText(hand);
  return kicker === null ? text : `${text}, ${rankName(kicker)} kicker`;
}

/** Forca e dorës së hapur; duar të barabarta kanë të njëjtin numër */
export const handScore = (hand: ShownHand): number => evaluate(hand.cards).score;
