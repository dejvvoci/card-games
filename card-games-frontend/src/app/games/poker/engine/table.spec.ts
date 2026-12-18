import { Card } from '../../../models/card.model';
import { RandomInt, cryptoRandomInt, fullDeck, seededRandomInt, shuffledDeck } from './deck';
import { CATEGORY } from './evaluator';
import {
  advance,
  applyAction,
  createTable,
  getPublicState,
  getValidActions,
  isGameOver,
  startHand,
} from './table';
import { Action, Table } from './types';

const CONFIG = { smallBlind: 5, bigBlind: 10, startingStack: 1000 };
const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
const cards = (text: string): Card[] =>
  text.split(' ').map((t) => ({
    rank: '23456789TJQKA'.indexOf(t[0]) + 2,
    suit: SUIT[t[1] as keyof typeof SUIT],
  }));

const fold: Action = { type: 'fold' };
const check: Action = { type: 'check' };
const call: Action = { type: 'call' };
const allIn: Action = { type: 'allIn' };
const bet = (amount: number): Action => ({ type: 'bet', amount });
const raise = (amount: number): Action => ({ type: 'raise', amount });

/** Tavolinë me n lojtarë (p0 është njeriu); stacks i mbishkruan stack-et fillestare */
function table(n: number, stacks: number[] = []): Table {
  const seats = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    isHuman: i === 0,
  }));
  const t = createTable(seats, CONFIG);
  stacks.forEach((stack, i) => (t.players[i].stack = stack));
  return t;
}

const current = (t: Table) => t.players[t.toAct!].id;
const act = (t: Table, ...actions: Action[]) =>
  actions.reduce((state, action) => applyAction(state, current(state), action), t);
const valid = (t: Table) => getValidActions(t, current(t))!;
const stacks = (t: Table) => t.players.map((p) => p.stack);
const positions = (t: Table) => [t.button, t.smallBlindSeat, t.bigBlindSeat, t.toAct];

/** Luan deri në fund të dorës vetëm me check ose call, duke shënuar kush veproi në çdo raund */
function playOut(start: Table): { t: Table; order: Record<string, number[]> } {
  let t = start;
  const order: Record<string, number[]> = {};
  while (t.street !== 'HAND_END') {
    if (t.toAct === null) {
      t = advance(t);
    } else {
      (order[t.street] ??= []).push(t.toAct);
      t = act(t, valid(t).check ? check : call);
    }
  }
  return { t, order };
}

/** Dek i përgatitur për dorën e parë (butoni te ulësja 0): letrat ndahen nga ulësja 1 */
function stacked(holes: string[], board: string): Card[] {
  const dealt = [...holes.slice(1), holes[0]].map(cards);
  return [...dealt.map((h) => h[0]), ...dealt.map((h) => h[1]), ...cards(board)];
}

describe('poker deck', () => {
  it('has 52 different cards after shuffling', () => {
    const deck = shuffledDeck();
    expect(new Set(deck.map((c) => `${c.rank}${c.suit}`)).size).toBe(52);
    expect(deck).toHaveLength(fullDeck().length);
  });

  it('repeats the same order for the same seed', () => {
    expect(shuffledDeck(seededRandomInt(5))).toEqual(shuffledDeck(seededRandomInt(5)));
    expect(shuffledDeck(seededRandomInt(5))).not.toEqual(shuffledDeck(seededRandomInt(6)));
  });

  it('draws crypto numbers inside the range', () => {
    const seen = new Set(Array.from({ length: 600 }, () => cryptoRandomInt(6)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('poker blinds and turn order', () => {
  it('heads-up: the dealer posts the small blind, acts first preflop and last postflop', () => {
    let t = startHand(table(2));
    expect(positions(t)).toEqual([0, 0, 1, 0]);
    expect(t.players.map((p) => p.bet)).toEqual([5, 10]);

    t = act(t, call);
    // big blind-i ka ende të drejtën të rrisë
    expect(t.toAct).toBe(1);
    expect(valid(t)).toMatchObject({ check: true, bet: null, raise: { min: 20, max: 1000 } });
    t = act(t, check);
    expect(t.toAct).toBeNull();

    t = advance(t);
    expect([t.street, t.toAct]).toEqual(['FLOP', 1]);
    t = act(t, check);
    expect(t.toAct).toBe(0);
  });

  it('heads-up: the button and the blinds swap on the next hand', () => {
    const { t } = playOut(startHand(table(2)));
    expect(positions(startHand(t))).toEqual([1, 1, 0, 1]);
  });

  it('six players: under the gun starts preflop, the small blind starts postflop', () => {
    const first = startHand(table(6));
    expect(positions(first)).toEqual([0, 1, 2, 3]);

    const { t, order } = playOut(first);
    expect(order['PREFLOP']).toEqual([3, 4, 5, 0, 1, 2]);
    expect(order['FLOP']).toEqual([1, 2, 3, 4, 5, 0]);
    expect(order['RIVER']).toEqual([1, 2, 3, 4, 5, 0]);
    expect(positions(startHand(t))).toEqual([1, 2, 3, 4]);
  });

  it('skips eliminated players', () => {
    const t = startHand(table(3, [1000, 0, 1000]));
    expect(t.players[1].holeCards).toEqual([]);
    expect(positions(t)).toEqual([0, 0, 2, 0]);
  });

  it('runs the hand out when a short big blind leaves nothing to decide', () => {
    let t = startHand(table(2, [1000, 3]));
    expect(t.toAct).toBeNull();
    expect(t.players.map((p) => p.bet)).toEqual([3, 3]);
    t = playOut(t).t;
    expect(stacks(t).reduce((a, b) => a + b)).toBe(1003);
  });
});

describe('poker actions', () => {
  it('rejects a check facing a bet and anything out of turn', () => {
    const t = startHand(table(3));
    expect(valid(t)).toMatchObject({ fold: true, check: false, call: 10 });
    expect(() => act(t, check)).toThrow();
    expect(() => applyAction(t, 'p1', fold)).toThrow();
    expect(getValidActions(t, 'p1')).toBeNull();
  });

  it('requires a raise at least as large as the previous one', () => {
    let t = startHand(table(3));
    expect(valid(t)).toMatchObject({ bet: null, raise: { min: 20, max: 1000 } });
    expect(() => act(t, raise(19))).toThrow();

    t = act(t, raise(50));
    expect(valid(t)).toMatchObject({ call: 45, raise: { min: 90 } });
    t = act(t, raise(200));
    expect(valid(t)).toMatchObject({ call: 190, raise: { min: 350 } });
  });

  it('requires an opening bet of at least one big blind', () => {
    let t = act(startHand(table(3)), call, call, check);
    t = advance(t);
    expect(valid(t)).toMatchObject({ check: true, raise: null, bet: { min: 10, max: 990 } });
    expect(() => act(t, bet(9))).toThrow();
    expect(() => act(t, raise(20))).toThrow();
  });

  it('does not reopen the betting after an all-in smaller than a full raise', () => {
    let t = advance(act(startHand(table(3, [160])), call, call, check));
    t = act(t, bet(100), call, allIn); // all-in 150: vetëm 50 mbi bastin
    expect(t.toAct).toBe(1);
    expect(valid(t)).toMatchObject({ call: 50, raise: null, allIn: null });
    expect(() => act(t, raise(300))).toThrow();
    t = act(t, call);
    expect(valid(t)).toMatchObject({ call: 50, raise: null, allIn: null });
    expect(act(t, call).toAct).toBeNull();
  });

  it('still lets a player who has not acted yet raise over a short all-in', () => {
    let t = advance(act(startHand(table(3, [1000, 1000, 160])), call, call, check));
    t = act(t, bet(100), allIn);
    expect(valid(t)).toMatchObject({ call: 150, raise: { min: 250 } });
    t = act(t, call);
    expect(valid(t)).toMatchObject({ call: 50, raise: null });
  });

  it('refuses a raise when nobody is left who could answer it', () => {
    let t = startHand(table(4, [1000, 1000, 160, 230]));
    t = advance(act(t, call, call, call, check));
    t = act(t, bet(100), allIn, allIn, fold);
    expect(valid(t)).toMatchObject({ call: 120, raise: null, allIn: null });
  });

  it('reopens the betting when short all-ins add up to a full raise', () => {
    let t = startHand(table(4, [1000, 1000, 160, 230]));
    t = advance(act(t, call, call, call, check));
    t = act(t, bet(100), allIn, allIn, call); // all-in 150 dhe 220; p0 mbetet në lojë
    expect(t.toAct).toBe(1);
    expect(valid(t)).toMatchObject({ call: 120, raise: { min: 320 } });
  });

  it('gives the pot to the last player standing without showing any card', () => {
    const t = act(startHand(table(3)), raise(60), fold, fold);
    expect(t.street).toBe('HAND_END');
    expect(t.result!.showdown).toBe(false);
    expect(t.result!.hands).toEqual({});
    expect(stacks(t)).toEqual([1015, 995, 990]);
    expect(t.log).toContainEqual({ type: 'return', playerId: 'p0', amount: 50 });
    for (const viewer of ['p1', 'p2']) {
      expect(getPublicState(t, viewer).players[0].holeCards).toBeNull();
    }
  });
});

describe('poker showdown', () => {
  it('pays three all-in stacks from the right pots', () => {
    const deck = stacked(['Ah Ad', 'Kh Kd', 'Qh Qd', '8s 3c'], '2c 7d 9h Js 4s');
    let t = startHand(table(4, [100, 300, 600, 1000]), deck);
    t = act(t, allIn, allIn, allIn, allIn);
    expect(t.toAct).toBeNull();
    // 400 që s'i barazoi askush i kthehen menjëherë p3-shit
    expect(t.players[3].stack).toBe(400);

    while (t.street !== 'SHOWDOWN') {
      expect(getPublicState(t, 'p0').players[1].holeCards).toBeNull();
      t = advance(t);
    }
    expect(getPublicState(t, 'p0').players[1].holeCards).toEqual(cards('Kh Kd'));
    t = advance(t);

    expect(t.result!.pots.map((p) => [p.amount, p.eligible, p.winners])).toEqual([
      [400, ['p0', 'p1', 'p2', 'p3'], ['p0']],
      [600, ['p1', 'p2', 'p3'], ['p1']],
      [600, ['p2', 'p3'], ['p2']],
    ]);
    expect(stacks(t)).toEqual([400, 600, 600, 400]);
    expect(t.result!.hands['p0'].category).toBe(CATEGORY.PAIR);
    expect(t.result!.hands['p0'].cards).toHaveLength(5);
  });

  it('splits the pot when the board plays, odd chip first left of the button', () => {
    const deck = stacked(['2c 3d', '4h 5d', '6c 7d'], 'Ts Js Qs Ks As');
    const t = playOut(act(startHand(table(3), deck), call, fold)).t;
    expect(t.result!.pots[0].winners).toEqual(['p2', 'p0']);
    expect(t.result!.pots[0].shares).toEqual({ p2: 13, p0: 12 });
    expect(stacks(t)).toEqual([1002, 995, 1003]);
  });

  it('ends the game when the human is out or one player has everything', () => {
    const humanOut = table(3, [0, 1500, 1500]);
    expect(isGameOver(table(3))).toBe(false);
    expect(isGameOver(humanOut)).toBe(true);
    expect(isGameOver(table(3, [3000, 0, 0]))).toBe(true);
    expect(() => startHand(humanOut)).toThrow();
  });
});

describe('poker public state', () => {
  it('never carries the deck and is a copy', () => {
    const t = startHand(table(3));
    const view = getPublicState(t, 'p0');
    expect(view).not.toHaveProperty('deck');
    expect(view.players[0].holeCards).toHaveLength(2);
    expect(view.players[1].holeCards).toBeNull();
    view.players[0].stack = 0;
    view.players[0].holeCards![0].rank = 0;
    expect(t.players[0].stack).toBe(1000);
    expect(t.players[0].holeCards[0].rank).toBeGreaterThan(1);
  });
});

/** Zgjedh rastësisht një nga veprimet e lejuara */
function randomAction(t: Table, random: RandomInt): Action {
  const v = valid(t);
  const options: Action[] = [v.check ? check : fold];
  if (v.call !== null) options.push(call, call);
  const range = v.bet ?? v.raise;
  if (range) {
    const amount = range.min + random(range.max - range.min + 1);
    options.push(
      v.bet ? bet(random(2) ? range.min : amount) : raise(random(2) ? range.min : amount),
    );
  }
  if (v.allIn !== null && random(3) === 0) options.push(allIn);
  return options[random(options.length)];
}

describe('poker random play', () => {
  it('keeps the chips constant and hides the cards over 1000 hands', () => {
    const random = seededRandomInt(2024);
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    let t = table(6);
    let sidePotHands = 0;
    let showdowns = 0;

    for (let hand = 0; hand < 1000; hand++) {
      if (isGameOver(t)) t = table(2 + random(5));
      const total = sum(stacks(t));
      t = startHand(t, shuffledDeck(random));

      const dealt = [...t.deck, ...t.players.flatMap((p) => p.holeCards)];
      expect(new Set(dealt.map((c) => `${c.rank}${c.suit}`)).size).toBe(52);

      for (let step = 0; t.street !== 'HAND_END'; step++) {
        expect(step).toBeLessThan(300);
        expect(sum(t.players.map((p) => p.stack + p.committed))).toBe(total);
        if (t.street !== 'SHOWDOWN') {
          const viewer = t.players[random(t.players.length)].id;
          const others = getPublicState(t, viewer).players.filter((p) => p.id !== viewer);
          expect(others.every((p) => p.holeCards === null)).toBe(true);
        }
        t = t.toAct === null ? advance(t) : act(t, randomAction(t, random));
        expect(t.players.every((p) => p.stack >= 0)).toBe(true);
      }

      expect(sum(stacks(t))).toBe(total);
      expect(sum(t.result!.pots.map((p) => p.amount))).toBe(sum(t.players.map((p) => p.committed)));
      if (t.result!.showdown) showdowns++;
      if (t.result!.pots.length > 1) sidePotHands++;
    }

    // që prova të ketë kuptim, duhet të kenë ndodhur shpesh edhe showdown-et edhe side pot-et
    expect(showdowns).toBeGreaterThan(200);
    expect(sidePotHands).toBeGreaterThan(50);
  }, 60_000);
});
