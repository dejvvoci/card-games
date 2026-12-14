import { Card } from '../../../models/card.model';
import { RandomInt, fullDeck, seededRandomInt, shuffledDeck } from '../engine/deck';
import {
  advance,
  applyAction,
  createTable,
  getPublicState,
  getValidActions,
  isGameOver,
  startHand,
} from '../engine/table';
import { Action, Table, ValidActions } from '../engine/types';
import { chooseAction } from './bot';
import { estimateEquity } from './equity';
import { chenScore, findDraws, madeStrength, scoreForTop } from './hand-strength';
import { EMPTY_PROFILE, PlayerProfile, readMoves, recordHand, tendencies } from './profile';
import { BOT_LEVELS, BotLevel } from './types';

const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
/** "As Th 2c" → letrat përkatëse */
const cards = (text: string): Card[] =>
  text
    .split(' ')
    .filter(Boolean)
    .map((t) => ({
      rank: '23456789TJQKA'.indexOf(t[0]) + 2,
      suit: SUIT[t[1] as keyof typeof SUIT],
    }));

/** Dorë e sapondarë: butoni te ulësja 0, me letrat e dhëna për çdo ulëse dhe këtë tavolinë */
function deal(holes: string[], board = '', human = 0): Table {
  const n = holes.length;
  const order = holes.map((_, i) => cards(holes[(i + 1) % n]));
  const top = [...order.map((h) => h[0]), ...order.map((h) => h[1]), ...cards(board)];
  const used = new Set(top.map((c) => `${c.suit}${c.rank}`));
  const deck = [...top, ...fullDeck().filter((c) => !used.has(`${c.suit}${c.rank}`))];
  const seats = holes.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isHuman: i === human }));
  const config = { smallBlind: 5, bigBlind: 10, startingStack: 1000 };
  return startHand(createTable(seats, config, 0), deck);
}

/** Kryen veprimet me radhë; kur raundi mbyllet, hapet letra tjetër */
function play(table: Table, ...actions: Action[]): Table {
  for (const action of actions) {
    while (table.toAct === null) table = advance(table);
    table = applyAction(table, table.players[table.toAct].id, action);
  }
  while (table.toAct === null && table.street !== 'HAND_END') table = advance(table);
  return table;
}

function decide(
  level: BotLevel,
  table: Table,
  random: RandomInt,
  human: PlayerProfile = EMPTY_PROFILE,
  simulations = 200,
): Action {
  const { id } = table.players[table.toAct!];
  return chooseAction(level, {
    view: getPublicState(table, id),
    valid: getValidActions(table, id)!,
    random,
    human,
    effort: { simulations, budgetMs: Infinity },
  });
}

/** Sa shpesh zgjedh secilin veprim në të njëjtën situatë, me rastësi të ndryshme */
function mix(level: BotLevel, table: Table, human?: PlayerProfile, runs = 200) {
  const share = { fold: 0, check: 0, call: 0, bet: 0, raise: 0, allIn: 0 };
  for (let seed = 1; seed <= runs; seed++) {
    share[decide(level, table, seededRandomInt(seed), human).type] += 1 / runs;
  }
  return { ...share, aggressive: share.bet + share.raise + share.allIn };
}

/** Flop heads-up pas një limp-i: vepron i pari ulësja 1 */
const flop = (bot: string, board: string) =>
  play(deal(['Ah Kc', bot], board), { type: 'call' }, { type: 'check' });

describe('hand strength', () => {
  it('ranks starting hands with the Chen formula', () => {
    const scores = ['As Ad', 'Ks Kd', 'As Ks', 'Js Ts', '5s 5d', '7s 2d'].map((h) =>
      chenScore(cards(h)),
    );
    expect(scores).toEqual([20, 16, 12, 9, 5, -1]);
    expect(chenScore(cards('As Ad'))).toBeGreaterThanOrEqual(scoreForTop(0.01));
    expect(chenScore(cards('7s 2d'))).toBeLessThan(scoreForTop(0.5));
    expect(scoreForTop(1)).toBe(-Infinity);
  });

  it('sees flush and straight draws that use my own cards', () => {
    const draws = (hole: string, board: string) => findDraws(cards(hole), cards(board));
    expect(draws('Ah 5h', 'Kh 9h 2c').flush).toBe(true);
    expect(draws('9s 8d', '7h 6c 2s').straight).toBe('open');
    expect(draws('9s 8d', '6h 5c 2s').straight).toBe('gutshot');
    expect(draws('As Kd', '9h 7h 5h 2h').flush).toBe(false);
    expect(draws('Ah 5h', 'Kh 9h 2c 3d 4s')).toEqual({ flush: false, straight: null });
  });

  it('does not count what the whole table already has', () => {
    const made = (hole: string) => madeStrength(cards(hole), cards('8h 8c 3s'));
    expect(made('Ks 2d')).toBe('nothing');
    expect(made('As Ad')).toBe('pair');
    expect(made('8d 2s')).toBe('strong');
    expect(madeStrength(cards('Ks 2d'), cards('Kh 9c 4s'))).toBe('pair');
  });
});

describe('Monte Carlo equity', () => {
  const equity = (hole: string, opponents: number[], board = '') =>
    estimateEquity({
      hole: cards(hole),
      board: cards(board),
      opponents,
      random: seededRandomInt(7),
      effort: { simulations: 3000, budgetMs: Infinity },
    });

  it('matches the known odds against random hands', () => {
    expect(equity('As Ad', [1])).toBeCloseTo(0.85, 1);
    expect(equity('7s 2d', [1])).toBeCloseTo(0.35, 1);
    expect(equity('As Ad', [1, 1, 1, 1, 1])).toBeCloseTo(0.49, 1);
  });

  it('knows a sure win and a split board', () => {
    expect(equity('As Ks', [1, 1], 'Qs Js Ts 2d 3c')).toBe(1);
    expect(equity('2c 3d', [1, 1, 1], 'As Ks Qs Js Ts')).toBeCloseTo(0.25, 10);
  });

  it('is lower against someone who only holds good hands', () => {
    expect(equity('Ac Jd', [0.08])).toBeLessThan(equity('Ac Jd', [1]) - 0.15);
  });

  it('stops at the time budget so the screen never freezes', () => {
    const result = estimateEquity({
      hole: cards('As Ad'),
      board: [],
      opponents: [1],
      random: seededRandomInt(1),
      effort: { simulations: Number.MAX_SAFE_INTEGER, budgetMs: 0 },
    });
    expect(result).toBeGreaterThan(0.7);
  });
});

describe('player profile', () => {
  const headsUp = () => deal(['As Ad', '7s 2d'], 'Kh 9c 4s 3d 2h');

  it('counts entering the pot, raising and calling', () => {
    const table = play(headsUp(), { type: 'raise', amount: 30 }, { type: 'call' });
    expect(recordHand(EMPTY_PROFILE, table.log, 'p0')).toEqual({
      hands: 1,
      entered: 1,
      raises: 1,
      calls: 0,
    });
    expect(recordHand(EMPTY_PROFILE, table.log, 'p1')).toMatchObject({ entered: 1, calls: 1 });
  });

  it('ignores blinds, free checks and hands where I never had to decide', () => {
    const limped = play(headsUp(), { type: 'call' }, { type: 'check' });
    expect(recordHand(EMPTY_PROFILE, limped.log, 'p1')).toMatchObject({ hands: 1, entered: 0 });

    const walk = play(headsUp(), { type: 'fold' });
    expect(recordHand(EMPTY_PROFILE, walk.log, 'p1')).toEqual(EMPTY_PROFILE);
  });

  it('tells an all-in raise from an all-in call', () => {
    const table = play(headsUp(), { type: 'allIn' }, { type: 'allIn' });
    expect(readMoves(table.log).map((m) => m.kind)).toEqual(['raise', 'call']);
  });

  it('assumes an average player until there is something to go on', () => {
    const average = tendencies(EMPTY_PROFILE);
    expect(average.vpip).toBe(0.5);
    expect(average.aggression).toBeCloseTo(0.35, 10);
    const tight = tendencies({ hands: 40, entered: 4, raises: 0, calls: 10 });
    expect(tight.vpip).toBeLessThan(0.2);
    expect(tight.aggression).toBeLessThan(0.15);
  });
});

describe('bots', () => {
  it('decide from public information only', () => {
    const board = 'Kh 9c 4s 3d 2h';
    const a = play(deal(['As Ad', 'Qs Jd', '8h 8c'], board), { type: 'call' });
    const b = play(deal(['2c 7d', 'Qs Jd', 'Ah Kd'], board), { type: 'call' });
    expect(getPublicState(a, 'p1')).toEqual(getPublicState(b, 'p1'));
    for (const level of BOT_LEVELS) {
      for (let seed = 1; seed <= 20; seed++) {
        expect(decide(level, a, seededRandomInt(seed))).toEqual(
          decide(level, b, seededRandomInt(seed)),
        );
      }
    }
  });

  it('always make a legal move and never fold when checking is free', () => {
    const anything = (valid: ValidActions, random: RandomInt): Action => {
      const options: Action[] = [{ type: 'fold' }];
      if (valid.check) options.push({ type: 'check' });
      if (valid.call !== null) options.push({ type: 'call' });
      if (valid.allIn !== null) options.push({ type: 'allIn' });
      return options[random(options.length)];
    };

    for (let seed = 1; seed <= 60; seed++) {
      const random = seededRandomInt(seed);
      const level = BOT_LEVELS[seed % 3];
      const players = 2 + (seed % 5);
      const seats = Array.from({ length: players }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
        isHuman: i === 0,
      }));
      let table = createTable(seats, { smallBlind: 5, bigBlind: 10, startingStack: 150 });
      let human = EMPTY_PROFILE;

      for (let hand = 0; hand < 12 && !isGameOver(table); hand++) {
        table = startHand(table, shuffledDeck(random));
        while (table.street !== 'HAND_END') {
          if (table.toAct === null) {
            table = advance(table);
            continue;
          }
          const { id } = table.players[table.toAct];
          const valid = getValidActions(table, id)!;
          // herë-herë veprim i rastësishëm, që të dalin edhe situata të çuditshme
          const action =
            random(4) === 0 ? anything(valid, random) : decide(level, table, random, human, 20);
          if (valid.check && action.type === 'fold') {
            expect(random(1)).toBe(0); // fold-i falas vjen vetëm nga veprimi i rastësishëm
          }
          table = applyAction(table, id, action);
        }
        human = recordHand(human, table.log, 'p0');
      }
    }
  }, 60_000);

  it('bet the nuts and do not give it up', () => {
    const table = flop('As Ks', 'Qs Js Ts 2d 3c');
    for (const level of ['medium', 'hard'] as const) {
      const share = mix(level, table);
      expect(share.fold).toBe(0);
      expect(share.aggressive).toBeGreaterThan(0.6);
    }
  });

  it('fold rubbish and call with aces when someone goes all-in', () => {
    const shove = (bot: string) => play(deal(['Ks Qd', bot]), { type: 'allIn' });
    for (const level of BOT_LEVELS) {
      expect(mix(level, shove('7c 2h')).fold).toBeGreaterThan(0.9);
      expect(mix(level, shove('As Ad')).fold).toBe(0);
    }
  });

  it('bluff now and then: rarely when easy, about one time in ten when medium', () => {
    const table = flop('3c 2d', 'Ks Qd 9h');
    expect(mix('easy', table).aggressive).toBeLessThan(0.1);
    const medium = mix('medium', table, undefined, 400).aggressive;
    expect(medium).toBeGreaterThan(0.05);
    expect(medium).toBeLessThan(0.16);
  });

  it('semi-bluff draws on the hard level', () => {
    const table = flop('6h 5h', 'Kh 9h 2c');
    expect(mix('hard', table).aggressive).toBeGreaterThan(mix('medium', table).aggressive + 0.15);
  });

  it('bluff a player who folds a lot more than one who plays everything, when hard', () => {
    // ulësja 1 është njeriu, boti është në buton
    const table = play(
      deal(['3c 2d', 'Ah Kc'], 'Ks Qd 9h', 1),
      { type: 'call' },
      { type: 'check' },
    );
    const checked = play(table, { type: 'check' });
    const tight = { hands: 40, entered: 4, raises: 5, calls: 5 };
    const station = { hands: 40, entered: 38, raises: 2, calls: 40 };
    expect(mix('hard', checked, tight, 400).aggressive).toBeGreaterThan(
      mix('hard', checked, station, 400).aggressive + 0.08,
    );
  });

  it('respect a raise from a tight player more than one from a wild player, when hard', () => {
    const table = play(deal(['As Ad', 'Kc Qd']), { type: 'raise', amount: 60 });
    const tightPassive = { hands: 60, entered: 5, raises: 1, calls: 30 };
    const wild = { hands: 60, entered: 55, raises: 80, calls: 10 };
    expect(mix('hard', table, tightPassive).fold).toBeGreaterThan(0.9);
    expect(mix('hard', table, wild).fold).toBeLessThan(0.1);
  });
});
