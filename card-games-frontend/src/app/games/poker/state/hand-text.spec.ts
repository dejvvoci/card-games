import { Card } from '../../../models/card.model';
import { evaluate } from '../engine/evaluator';
import { ShownHand } from '../engine/types';
import { categoryName, describeHand } from './hand-text';
import { RANKING_ROWS } from './poker-terms';

const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({
    rank: '23456789TJQKA'.indexOf(t[0]) + 2,
    suit: SUIT[t[1] as keyof typeof SUIT],
  }));

/** Dora më e mirë e këtyre letrave, siç del te rezultati i një dore */
const shown = (text: string): ShownHand => {
  const { category, cards: best } = evaluate(cards(text));
  return { category, cards: best };
};
const say = (text: string, rival?: string) =>
  describeHand(shown(text), rival ? shown(rival) : null);

describe('hand descriptions', () => {
  it.each([
    ['High Card', 'As Kd 9h 7c 5s 3d 2h', 'High Card, Ace'],
    ['One Pair', 'Qs Qd 9h 7c 5s 3d 2h', 'One Pair, Queens'],
    ['Two Pair', 'As Ad 5h 5c 9s 3d 2h', 'Two Pair, Aces and Fives'],
    ['Three of a Kind', '8s 8d 8h Kc 5s 3d 2h', 'Three of a Kind, Eights'],
    ['Straight', '9s 8d 7h 6c 5s 2d Kh', 'Straight, Nine high'],
    ['Flush', 'As Js 9s 7s 5s 3d 2h', 'Flush, Ace high'],
    ['Full House', 'Ks Kd Kh 7c 7s 3d 2h', 'Full House, Kings full of Sevens'],
    ['Four of a Kind', 'Js Jd Jh Jc 5s 3d 2h', 'Four of a Kind, Jacks'],
    ['Straight Flush', '9s 8s 7s 6s 5s Ad Ah', 'Straight Flush, Nine high'],
    ['Royal Flush', 'As Ks Qs Js Ts 3d 2h', 'Royal Flush'],
  ])('describes %s', (_name, text, expected) => {
    expect(say(text)).toBe(expected);
  });

  it('calls the wheel "Five high", for both Straight and Straight Flush', () => {
    expect(say('As 2d 3h 4c 5s Kd 9h')).toBe('Straight, Five high');
    expect(say('As 2s 3s 4s 5s Kd 9h')).toBe('Straight Flush, Five high');
  });

  it('picks the better of two full houses and pairs from seven cards', () => {
    expect(say('Ks Kd Kh 7c 7s 7d 2h')).toBe('Full House, Kings full of Sevens');
    // tre çifte: dy më të mëdhenjtë, dhe kicker-i është çifti i tretë
    expect(say('As Ad 9h 9c 5s 5d 2h')).toBe('Two Pair, Aces and Nines');
  });

  it('spells every plural correctly', () => {
    const plurals = [
      ['2', 'Twos'],
      ['3', 'Threes'],
      ['4', 'Fours'],
      ['5', 'Fives'],
      ['6', 'Sixes'],
      ['7', 'Sevens'],
      ['8', 'Eights'],
      ['9', 'Nines'],
      ['T', 'Tens'],
      ['J', 'Jacks'],
      ['Q', 'Queens'],
      ['K', 'Kings'],
      ['A', 'Aces'],
    ];
    // letrat anësore s'bëjnë çift, shkallë apo ngjyrë me asnjë çift
    const sides = ['Kc', 'Jh', '8d', '5s', '3c'];
    for (const [rank, plural] of plurals) {
      const side = sides.filter((card) => card[0] !== rank);
      const text = [`${rank}s`, `${rank}d`, ...side].join(' ');
      expect(say(text)).toBe(`One Pair, ${plural}`);
    }
    expect(say('6s 6d 6h 6c 2s 3d 9h')).toBe('Four of a Kind, Sixes');
    expect(say('6s 6d 6h 6c 2s 3d 9h')).not.toContain('Sixs');
  });
});

describe('kickers', () => {
  it('shows the kicker only when it decides the winner', () => {
    // dy çifte Queens: A kundër K vendos
    expect(say('Qs Qd Ah 9c 5s 3d 2h', 'Qh Qc Kh 9d 5d 3c 2d')).toBe(
      'One Pair, Queens, Ace kicker',
    );
    // pa kundërshtar, ose kundërshtari ka çift tjetër: pa kicker
    expect(say('Qs Qd Ah 9c 5s 3d 2h')).toBe('One Pair, Queens');
    expect(say('Qs Qd Ah 9c 5s 3d 2h', 'Js Jd Kh 9d 5d 3c 2d')).toBe('One Pair, Queens');
  });

  it('shows the first kicker that differs, not simply the highest one', () => {
    // të dy kanë çift Queens dhe A, por i dyti kicker ndryshon: 9 kundër 7
    expect(say('Qs Qd Ah 9c 5s 3d 2h', 'Qh Qc Ad 7d 5d 3c 2d')).toBe(
      'One Pair, Queens, Nine kicker',
    );
  });

  it('shows no kicker for a split, where nothing decides', () => {
    // bordi luan: të dyve u del e njëjta dorë
    expect(say('2s 3d Ah Ac 9c 9d 5s', '2h 4s Ah Ac 9c 9d 5s')).toBe('Two Pair, Aces and Nines');
  });

  it('works for Two Pair, Three of a Kind and Four of a Kind', () => {
    expect(say('As Ad 5h 5c Ks 3d 2h', 'Ah Ac 5d 5s Qh 3c 2c')).toBe(
      'Two Pair, Aces and Fives, King kicker',
    );
    expect(say('8s 8d 8h Kc As 3d 2h', 'Ah 8c 8h 8d Qh 3c 2c')).toBe(
      'Three of a Kind, Eights, King kicker',
    );
    expect(say('8s 8d 8h 8c As 3d 2h', '8s 8d 8h 8c Qd 3c 2c')).toBe(
      'Four of a Kind, Eights, Ace kicker',
    );
  });

  it('never shows a kicker for hands where all five cards are the hand', () => {
    expect(say('As Js 9s 7s 5s 3d 2h', 'Ad Jd 9d 7d 4d 3c 2c')).toBe('Flush, Ace high');
    expect(say('As Kd 9h 7c 5s 3d 2h', 'Ah Qd 9c 7d 5d 3c 2c')).toBe('High Card, Ace');
  });
});

describe('terms', () => {
  it('lists the ten categories from the strongest, with an example for each', () => {
    expect(RANKING_ROWS.map((row) => row.name)).toEqual([
      'Royal Flush',
      'Straight Flush',
      'Four of a Kind',
      'Full House',
      'Flush',
      'Straight',
      'Three of a Kind',
      'Two Pair',
      'One Pair',
      'High Card',
    ]);
    for (const row of RANKING_ROWS) expect(row.example).toHaveLength(5);
  });

  it('each example really is the category it is listed under', () => {
    for (const row of RANKING_ROWS) {
      const hand = evaluate(row.example);
      expect(categoryName(hand)).toBe(row.name);
    }
  });
});
