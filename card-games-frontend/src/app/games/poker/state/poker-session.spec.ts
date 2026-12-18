import { BOT_LEVELS, BotLevel } from '../bots/types';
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
  withTable,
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
      { level: 'impossible' as BotLevel },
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

  it('lets the bots of every level play whole games without breaking the chip count', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const random = seededRandomInt(seed);
      const bots = 1 + (seed % 5);
      const level = BOT_LEVELS[seed % 3];
      let session = newSession({ ...DEFAULT_SETUP, bots, level, startingStack: 200 }, random);

      for (let step = 0; step < 4000 && !isGameOver(session.table); step++) {
        let { table } = session;
        const pending = pendingStep(table);
        if (pending === 'human') {
          const valid = getValidActions(table, HUMAN_ID)!;
          table = applyAction(table, HUMAN_ID, { type: valid.check ? 'check' : 'call' });
        } else if (pending === 'none') {
          table = nextHand(table, random);
        } else {
          // pak simulime: këtu provohet rrjedha, jo cilësia e vendimit
          table = autoStep(session, random, { simulations: 20 });
        }
        session = withTable(session, table);
        expect(total(table.players.map((p) => p.stack + (table.result ? 0 : p.committed)))).toBe(
          200 * (bots + 1),
        );
      }
    }
  }, 60_000);

  it('learns how I play from each finished hand and keeps it for the next game', () => {
    const random = seededRandomInt(4);
    let session = newSession({ ...DEFAULT_SETUP, bots: 1 }, random);
    for (let hands = 0; hands < 6;) {
      let { table } = session;
      const pending = pendingStep(table);
      if (pending === 'none') table = nextHand(table, random);
      else if (pending === 'human') {
        const valid = getValidActions(table, HUMAN_ID)!;
        table = applyAction(table, HUMAN_ID, { type: valid.check ? 'check' : 'call' });
      } else table = autoStep(session, random, { simulations: 20 });
      if (table.street === 'HAND_END' && session.table.street !== 'HAND_END') hands++;
      session = withTable(session, table);
    }

    expect(session.profile.hands).toBeGreaterThan(0);
    expect(session.profile.calls).toBeGreaterThan(0);
    expect(session.profile.raises).toBe(0);
    expect(newSession(session.setup, random, session.profile).profile).toEqual(session.profile);
  });

  it('counts only the chips won from pots', () => {
    const random = seededRandomInt(3);
    const session = newSession({ ...DEFAULT_SETUP, bots: 1 }, random);
    let { table } = session;
    expect(chipsWon(table, HUMAN_ID)).toBe(0);
    while (table.street !== 'HAND_END') {
      table =
        pendingStep(table) === 'human'
          ? applyAction(table, HUMAN_ID, { type: 'fold' })
          : autoStep({ ...session, table }, random);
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
  const context = { names: { ti: 'Ti', b: 'Arta' }, viewerId: 'ti', potCount: 2 };

  it('speaks to me in the second person', () => {
    const entry = { type: 'action', action: 'raise', amount: 40, allIn: false } as const;
    expect(logText({ ...entry, playerId: 'ti' }, context)).toBe('You raise to 40');
    expect(logText({ ...entry, playerId: 'b' }, context)).toBe('Arta raises to 40');
  });

  it('names the pot when there is more than one', () => {
    expect(logText({ type: 'win', playerId: 'b', amount: 90, pot: 1 }, context)).toBe(
      'Arta wins 90 (Side Pot 1)',
    );
  });
});
