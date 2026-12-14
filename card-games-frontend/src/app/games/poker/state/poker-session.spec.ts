import { seededRandomInt } from '../engine/deck';
import { applyAction, getValidActions, isGameOver } from '../engine/table';
import {
  DEFAULT_SETUP,
  HUMAN_ID,
  autoStep,
  chipsWon,
  newSession,
  nextHand,
  pendingStep,
  setupError,
} from './poker-session';
import { loadSession, saveSession } from './poker-storage';
import { logText } from './poker-text';

const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('poker session', () => {
  it('accepts sensible setups and explains the others', () => {
    expect(setupError(DEFAULT_SETUP)).toBeNull();
    const bad = [
      { bots: 0 },
      { bots: 6 },
      { startingStack: 0 },
      { startingStack: 2_000_000 },
      { smallBlind: 20 },
      { smallBlind: 2.5 },
      { bigBlind: 101 },
    ];
    for (const change of bad) expect(setupError({ ...DEFAULT_SETUP, ...change })).not.toBeNull();
  });

  it('seats me first and deals the first hand', () => {
    const { table } = newSession({ ...DEFAULT_SETUP, bots: 5 }, seededRandomInt(1));
    expect(table.players.map((p) => p.id)[0]).toBe(HUMAN_ID);
    expect(table.players).toHaveLength(6);
    expect(table.players.filter((p) => p.isHuman)).toHaveLength(1);
    expect(table.handNumber).toBe(1);
    expect(table.players.every((p) => p.holeCards.length === 2)).toBe(true);
  });

  it('lets the bots play whole games without ever breaking the chip count', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const random = seededRandomInt(seed);
      const bots = 1 + (seed % 5);
      let { table } = newSession({ ...DEFAULT_SETUP, bots, startingStack: 200 }, random);

      for (let step = 0; step < 4000 && !isGameOver(table); step++) {
        const pending = pendingStep(table);
        if (pending === 'human') {
          const valid = getValidActions(table, HUMAN_ID)!;
          table = applyAction(table, HUMAN_ID, { type: valid.check ? 'check' : 'call' });
        } else if (pending === 'none') {
          table = nextHand(table, random);
        } else {
          table = autoStep(table, random);
        }
        expect(total(table.players.map((p) => p.stack + (table.result ? 0 : p.committed)))).toBe(
          200 * (bots + 1),
        );
      }
    }
  }, 30_000);

  it('counts only the chips won from pots', () => {
    const random = seededRandomInt(3);
    let { table } = newSession({ ...DEFAULT_SETUP, bots: 1 }, random);
    expect(chipsWon(table, HUMAN_ID)).toBe(0);
    while (table.street !== 'HAND_END') {
      table =
        pendingStep(table) === 'human'
          ? applyAction(table, HUMAN_ID, { type: 'fold' })
          : autoStep(table, random);
    }
    const winners = table.players.map((p) => chipsWon(table, p.id));
    expect(total(winners)).toBe(total(table.result!.pots.map((p) => p.amount)));
  });
});

describe('poker storage', () => {
  beforeEach(() => localStorage.clear());

  it('restores a saved game for the same user only', () => {
    const session = newSession(DEFAULT_SETUP, seededRandomInt(2));
    saveSession('ana', session);
    expect(loadSession('ana')).toEqual(session);
    expect(loadSession('beni')).toBeNull();
  });

  it('ignores anything that is not a game', () => {
    const session = newSession(DEFAULT_SETUP, seededRandomInt(2));
    const broken = [
      'jo json',
      '{}',
      JSON.stringify({ ...session, setup: { ...session.setup, bots: 1 } }),
      JSON.stringify({ ...session, table: { ...session.table, deck: null } }),
    ];
    for (const value of broken) {
      localStorage.setItem('card-games-session:poker:ana', value);
      expect(loadSession('ana')).toBeNull();
    }
  });
});

describe('poker log text', () => {
  const context = { names: { ti: 'Ti', b: 'Arta' }, humanId: 'ti', potCount: 2 };

  it('speaks to me in the second person', () => {
    const entry = { type: 'action', action: 'raise', amount: 40, allIn: false } as const;
    expect(logText({ ...entry, playerId: 'ti' }, context)).toBe('Ti rrite në 40');
    expect(logText({ ...entry, playerId: 'b' }, context)).toBe('Arta rriti në 40');
  });

  it('names the pot when there is more than one', () => {
    expect(logText({ type: 'win', playerId: 'b', amount: 90, pot: 1 }, context)).toBe(
      'Arta fitoi 90 (side pot)',
    );
  });
});
