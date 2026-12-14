/** Deku me 52 letra dhe përzierja Fisher–Yates me RNG të injektueshëm. */
import { Card, Suit } from '../../../models/card.model';
import { createRng } from '../../sudoku/engine/rng';

export const SUITS: readonly Suit[] = ['MAC', 'ZEMER', 'ROMB', 'SPATHI'];

/** Numër i plotë i rastësishëm në [0, max) */
export type RandomInt = (max: number) => number;

/** crypto.getRandomValues me "rejection sampling", që çdo vlerë të ketë të njëjtën mundësi */
export const cryptoRandomInt: RandomInt = (max) => {
  const limit = Math.floor(0x100000000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
};

/** Për testet: i njëjti seed jep të njëjtën radhë letrash */
export function seededRandomInt(seed: number): RandomInt {
  const rng = createRng(seed);
  return (max) => Math.floor(rng() * max);
}

export function fullDeck(): Card[] {
  return SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 2 })));
}

export function shuffledDeck(random: RandomInt = cryptoRandomInt): Card[] {
  const deck = fullDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
