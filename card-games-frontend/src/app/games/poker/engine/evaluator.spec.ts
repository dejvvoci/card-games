import { Card } from '../../../models/card.model';
import { fullDeck, seededRandomInt, shuffledDeck } from './deck';
import { CATEGORY, evaluate } from './evaluator';

const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
/** "As Th 2c" → letrat përkatëse */
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({
    rank: '23456789TJQKA'.indexOf(t[0]) + 2,
    suit: SUIT[t[1] as keyof typeof SUIT],
  }));
const score = (text: string) => evaluate(cards(text)).score;

/** Të gjitha grupet me 5 letra nga lista e dhënë */
function* fives(list: readonly Card[]): Generator<Card[]> {
  const n = list.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) yield [list[a], list[b], list[c], list[d], list[e]];
}

describe('poker hand evaluator', () => {
  // nga më e dobëta te më e forta
  const hands: [string, number, string][] = [
    ['High Card', CATEGORY.HIGH_CARD, 'As Kd 9h 7c 5s 3d 2h'],
    ['One Pair', CATEGORY.PAIR, 'As Ad 9h 7c 5s 3d 2h'],
    ['Two Pair', CATEGORY.TWO_PAIR, 'As Ad 9h 9c 5s 3d 2h'],
    ['Three of a Kind', CATEGORY.TRIPS, 'As Ad Ah 9c 5s 3d 2h'],
    ['Straight', CATEGORY.STRAIGHT, '9s 8d 7h 6c 5s 2d 2h'],
    ['Flush', CATEGORY.FLUSH, 'As Js 9s 7s 5s 3d 2h'],
    ['Full House', CATEGORY.FULL_HOUSE, 'As Ad Ah 9c 9s 3d 2h'],
    ['Four of a Kind', CATEGORY.QUADS, 'As Ad Ah Ac 5s 3d 2h'],
    ['Straight Flush', CATEGORY.STRAIGHT_FLUSH, '9s 8s 7s 6s 5s Ad Ah'],
    ['Royal Flush', CATEGORY.STRAIGHT_FLUSH, 'As Ks Qs Js Ts 3d 2h'],
  ];

  it.each(hands)('recognises %s', (_name, category, text) => {
    expect(evaluate(cards(text)).category).toBe(category);
  });

  it('ranks the categories in the right order', () => {
    const scores = hands.map(([, , text]) => score(text));
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    expect(new Set(scores).size).toBe(scores.length);
  });

  it('treats the ace as low in A-2-3-4-5', () => {
    const wheel = evaluate(cards('As 2d 3h 4c 5s Kd 9h'));
    expect(wheel.category).toBe(CATEGORY.STRAIGHT);
    expect(wheel.cards.map((c) => c.rank)).toEqual([5, 4, 3, 2, 14]);
    expect(wheel.score).toBeLessThan(score('2d 3h 4c 5s 6h'));
    expect(score('As 2s 3s 4s 5s')).toBeLessThan(score('2s 3s 4s 5s 6s'));
    expect(evaluate(cards('As 2s 3s 4s 5s')).category).toBe(CATEGORY.STRAIGHT_FLUSH);
  });

  it('does not wrap a straight around the ace', () => {
    expect(evaluate(cards('Qs Kd Ah 2c 3s 7d 9h')).category).toBe(CATEGORY.HIGH_CARD);
  });

  it('compares kickers', () => {
    expect(score('Ah Ad Ks 7c 5s')).toBeGreaterThan(score('As Ac Qs Jc 9s'));
    expect(score('Ah Ad Ks Kc Qs')).toBeGreaterThan(score('As Ac Kh Kd Js'));
    expect(score('9h 9d 9s 9c As')).toBeGreaterThan(score('9h 9d 9s 9c Ks'));
    expect(score('Ah Kh Qh 9h 7h')).toBeGreaterThan(score('As Ks Qs 9s 6s'));
    expect(score('Ah Kd 9s 7c 3h')).toBeGreaterThan(score('As Kc 9d 7h 2s'));
  });

  it('uses a third pair as the kicker', () => {
    const hand = evaluate(cards('Ah Ad Ks Kc 5s 5d 2h'));
    expect(hand.cards.map((c) => c.rank)).toEqual([14, 14, 13, 13, 5]);
  });

  it('makes a full house out of two sets of trips', () => {
    const hand = evaluate(cards('Ah Ad As Kh Kd Ks 2c'));
    expect(hand.category).toBe(CATEGORY.FULL_HOUSE);
    expect(hand.cards.map((c) => c.rank)).toEqual([14, 14, 14, 13, 13]);
    expect(hand.score).toBeGreaterThan(score('Ah Ad As 2c 2d'));
  });

  it('ties hands that differ only by suit', () => {
    expect(score('As Kd 9h 7c 5s')).toBe(score('Ah Kc 9s 7d 5h'));
  });

  it('lets the board play when the hole cards cannot improve it', () => {
    const board = 'Ts Jd Qh Kc As';
    expect(score(`2c 3d ${board}`)).toBe(score(board));
    expect(score(`4h 5s ${board}`)).toBe(score(board));
  });

  // prova shteruese: çdo numër duhet të dalë saktësisht si në tabelat e njohura të pokerit
  it('gets every five-card hand right', () => {
    const counts = new Array<number>(9).fill(0);
    const distinct = new Set<number>();
    for (const five of fives(fullDeck())) {
      const hand = evaluate(five);
      counts[hand.category]++;
      distinct.add(hand.score);
    }
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
    expect(distinct.size).toBe(7462);
  }, 60_000);

  it('picks the best five out of seven', () => {
    const random = seededRandomInt(11);
    for (let i = 0; i < 2000; i++) {
      const seven = shuffledDeck(random).slice(0, 7);
      const best = Math.max(...[...fives(seven)].map((five) => evaluate(five).score));
      const hand = evaluate(seven);
      expect(hand.score).toBe(best);
      expect(hand.cards).toHaveLength(5);
      expect(hand.cards.every((c) => seven.includes(c))).toBe(true);
    }
  }, 60_000);
});
