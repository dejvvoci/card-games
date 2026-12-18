import { Card } from '../../../models/card.model';
import { evaluate } from '../engine/evaluator';
import { splitPot } from '../engine/pots';
import { HandResult, LogEntry, PotResult, ShownHand } from '../engine/types';
import { formatChips } from './poker-terms';
import {
  cardName,
  cardsText,
  displayName,
  listNames,
  logText,
  potName,
  resultLines,
} from './poker-text';

const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({
    rank: '23456789TJQKA'.indexOf(t[0]) + 2,
    suit: SUIT[t[1] as keyof typeof SUIT],
  }));
const hand = (text: string): ShownHand => {
  const { category, cards: best } = evaluate(cards(text));
  return { category, cards: best };
};
const pot = (amount: number, eligible: string[], winners: string[]): PotResult => ({
  amount,
  eligible,
  winners,
  shares: splitPot(amount, winners),
});

const names = { a: 'Alex', b: 'Ben', c: 'Cara' };
const context = { names, viewerId: 'me' };
const lines = (result: HandResult, ctx = context) => resultLines(result, ctx).map((l) => l.text);

// duart që përdoren poshtë
const FULL_HOUSE = 'Ks Kd Kh 7c 7s 3d 2h';
const TRIPS = '8s 8d 8h Kc 5s 3d 2h';
const TWO_PAIR = 'Js Jd 4h 4c 9s 3d 2h';
const PAIR = 'Qs Qd 9h 7c 5s 3d 2h';
const STRAIGHT_A = '2s 3d 6h 7c 8d 9s Th';
const STRAIGHT_B = '2h 4c 6h 7c 8d 9s Th';

describe('poker log text', () => {
  const log = (entry: LogEntry, potCount = 1) => logText(entry, { ...context, potCount });

  it('writes the actions the way a poker room does', () => {
    const act = (playerId: string, action: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allIn') =>
      ({ type: 'action', playerId, action, amount: 0, allIn: false }) as const;
    expect(log({ ...act('b', 'raise'), amount: 400 })).toBe('Ben raises to 400');
    expect(log({ ...act('a', 'call'), amount: 200 })).toBe('Alex calls 200');
    expect(log({ ...act('a', 'bet'), amount: 300 })).toBe('Alex bets 300');
    expect(log(act('a', 'fold'))).toBe('Alex folds');
    expect(log(act('a', 'check'))).toBe('Alex checks');
    expect(log({ ...act('b', 'allIn'), amount: 1250, allIn: true })).toBe('Ben is all-in (1,250)');
    expect(log({ ...act('a', 'call'), amount: 200, allIn: true })).toBe('Alex calls 200 (all-in)');
  });

  it('speaks to the viewer in the second person', () => {
    const act = (action: 'fold' | 'call' | 'allIn', amount = 0, allIn = false) =>
      ({ type: 'action', playerId: 'me', action, amount, allIn }) as const;
    expect(log(act('fold'))).toBe('You fold');
    expect(log(act('call', 200))).toBe('You call 200');
    expect(log(act('allIn', 1250, true))).toBe('You are all-in (1,250)');
    expect(log({ type: 'blind', playerId: 'me', amount: 10, blind: 'big' })).toBe(
      'You post Big Blind 10',
    );
    expect(log({ type: 'win', playerId: 'me', amount: 90, pot: 0 })).toBe('You win 90');
    expect(log({ type: 'return', playerId: 'me', amount: 50 })).toBe(
      'Uncalled bet of 50 returned to you',
    );
  });

  it('names the blinds, the streets, the returns and the wins', () => {
    expect(log({ type: 'blind', playerId: 'a', amount: 5, blind: 'small' })).toBe(
      'Alex posts Small Blind 5',
    );
    expect(log({ type: 'blind', playerId: 'b', amount: 10, blind: 'big' })).toBe(
      'Ben posts Big Blind 10',
    );
    expect(log({ type: 'street', street: 'FLOP', cards: cards('Ks 7d 2c') })).toBe(
      'Flop: K♠ 7♦ 2♣',
    );
    expect(log({ type: 'street', street: 'TURN', cards: cards('9h') })).toBe('Turn: 9♥');
    expect(log({ type: 'street', street: 'RIVER', cards: cards('Ac') })).toBe('River: A♣');
    expect(log({ type: 'return', playerId: 'a', amount: 400 })).toBe(
      'Uncalled bet of 400 returned to Alex',
    );
    expect(log({ type: 'win', playerId: 'a', amount: 1200, pot: 0 })).toBe('Alex wins 1,200');
  });

  it('names the pot only when there is more than one', () => {
    expect(log({ type: 'win', playerId: 'b', amount: 90, pot: 0 }, 2)).toBe(
      'Ben wins 90 (Main Pot)',
    );
    expect(log({ type: 'win', playerId: 'b', amount: 90, pot: 1 }, 2)).toBe(
      'Ben wins 90 (Side Pot 1)',
    );
  });
});

describe('win messages', () => {
  it('says only how much when everyone else folded, without showing any hand', () => {
    const result: HandResult = { showdown: false, pots: [pot(300, ['a'], ['a'])], hands: {} };
    expect(lines(result)).toEqual(['Alex wins 300']);
    expect(lines(result, { ...context, viewerId: 'a' })).toEqual(['You win 300']);
  });

  it('names the winning hand at a showdown', () => {
    const result: HandResult = {
      showdown: true,
      pots: [pot(1200, ['a', 'b'], ['a'])],
      hands: { a: hand(FULL_HOUSE), b: hand(PAIR) },
    };
    expect(lines(result)).toEqual(['Alex wins 1,200 with Full House, Kings full of Sevens']);
    expect(lines(result, { ...context, viewerId: 'a' })).toEqual([
      'You win 1,200 with Full House, Kings full of Sevens',
    ]);
  });

  it('says it is a Split Pot, who has the hand and how much each gets', () => {
    const hands = { a: hand(STRAIGHT_A), b: hand(STRAIGHT_B), c: hand(PAIR) };
    expect(
      lines({ showdown: true, pots: [pot(1200, ['a', 'b', 'c'], ['a', 'b'])], hands }),
    ).toEqual(['Split Pot: Alex and Ben both have Straight, Ten high (600 each)']);
    expect(
      lines({ showdown: true, pots: [pot(900, ['a', 'b', 'c'], ['a', 'b', 'c'])], hands }),
    ).toEqual(['Split Pot: Alex, Ben and Cara all have Straight, Ten high (300 each)']);
  });

  it('shows both amounts when the odd chip makes the split uneven', () => {
    const hands = { a: hand(STRAIGHT_A), b: hand(STRAIGHT_B) };
    expect(lines({ showdown: true, pots: [pot(1001, ['a', 'b'], ['a', 'b'])], hands })).toEqual([
      'Split Pot: Alex and Ben both have Straight, Ten high (501 / 500)',
    ]);
  });

  it('writes one line for every pot when there are side pots', () => {
    const result: HandResult = {
      showdown: true,
      pots: [pot(900, ['a', 'b', 'c'], ['a']), pot(400, ['b', 'c'], ['b'])],
      hands: { a: hand(TRIPS), b: hand(TWO_PAIR), c: hand(PAIR) },
    };
    expect(lines(result)).toEqual([
      'Main Pot (900): Alex, Three of a Kind, Eights',
      'Side Pot 1 (400): Ben, Two Pair, Jacks and Fours',
    ]);
    expect(resultLines(result, context).map((l) => l.pot)).toEqual([0, 1]);
  });

  it('handles a split inside a side pot and a second side pot', () => {
    const result: HandResult = {
      showdown: true,
      pots: [
        pot(900, ['a', 'b', 'c'], ['a', 'b']),
        pot(400, ['b', 'c'], ['b']),
        pot(100, ['c'], ['c']),
      ],
      hands: { a: hand(STRAIGHT_A), b: hand(STRAIGHT_B), c: hand(PAIR) },
    };
    expect(lines(result)).toEqual([
      'Main Pot (900): Alex and Ben split, Straight, Ten high (450 each)',
      'Side Pot 1 (400): Ben, Straight, Ten high',
      'Side Pot 2 (100): Cara, One Pair, Queens',
    ]);
  });

  it('adds the kicker only when it decides the pot', () => {
    const decided: HandResult = {
      showdown: true,
      pots: [pot(400, ['a', 'b', 'c'], ['a'])],
      hands: {
        a: hand('Qs Qd Ah 9c 5s 3d 2h'),
        b: hand('Qh Qc Kh 9d 5d 3c 2d'),
        c: hand('Js Jd Kd 9h 5c 3s 2s'),
      },
    };
    // kundërshtari që mat kicker-in është më i miri që humbi, jo i fundit
    expect(lines(decided)).toEqual(['Alex wins 400 with One Pair, Queens, Ace kicker']);

    const byPair: HandResult = {
      ...decided,
      hands: { ...decided.hands, b: hand('Js Jd Kh 9d 5d 3c 2d') },
    };
    expect(lines(byPair)).toEqual(['Alex wins 400 with One Pair, Queens']);
  });

  it('keeps the kicker in a split pot when a third player lost to it', () => {
    const result: HandResult = {
      showdown: true,
      pots: [pot(600, ['a', 'b', 'c'], ['a', 'b'])],
      hands: {
        a: hand('Qs Qd Ah 9c 5s 3d 2h'),
        b: hand('Qh Qc As 9d 5d 3c 2d'),
        c: hand('Qd Qs Kh 9h 5h 3s 2c'),
      },
    };
    expect(lines(result)).toEqual([
      'Split Pot: Alex and Ben both have One Pair, Queens, Ace kicker (300 each)',
    ]);
  });
});

describe('poker words and numbers', () => {
  it('names the pots', () => {
    expect(potName(0, 1)).toBe('Pot');
    expect(potName(0, 3)).toBe('Main Pot');
    expect(potName(1, 3)).toBe('Side Pot 1');
    expect(potName(2, 3)).toBe('Side Pot 2');
  });

  it('puts commas in the thousands', () => {
    expect(['0', '999', '1250', '1000000'].map((n) => formatChips(Number(n)))).toEqual([
      '0',
      '999',
      '1,250',
      '1,000,000',
    ]);
  });

  it('names the cards for screen readers and for the log', () => {
    expect(cardName({ rank: 14, suit: 'MAC' })).toBe('Ace of Spades');
    expect(cardName({ rank: 10, suit: 'ZEMER' })).toBe('Ten of Hearts');
    expect(cardName({ rank: 12, suit: 'ROMB' })).toBe('Queen of Diamonds');
    expect(cardName({ rank: 2, suit: 'SPATHI' })).toBe('Two of Clubs');
    expect(cardsText(cards('Ks 7d 2c'))).toBe('K♠ 7♦ 2♣');
  });

  it('lists names and always calls the viewer "You"', () => {
    expect(listNames(['Alex'])).toBe('Alex');
    expect(listNames(['Alex', 'Ben'])).toBe('Alex and Ben');
    expect(listNames(['Alex', 'Ben', 'Cara'])).toBe('Alex, Ben and Cara');
    expect(displayName('ti', 'Ti', 'ti')).toBe('You');
    expect(displayName('b', 'Arta', 'ti')).toBe('Arta');
  });
});
