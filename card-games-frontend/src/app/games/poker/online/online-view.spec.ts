import { HttpErrorResponse } from '@angular/common/http';
import { DEFAULT_SETTINGS, Turn } from './online-types';
import { member, playing, snapshot, THREE } from './online-fixtures';
import {
  clock,
  inviteLink,
  normalizeCode,
  problemOf,
  seatInfo,
  seatTimer,
  settingsError,
  startBlocker,
  tableView,
} from './online-view';

describe('online view helpers', () => {
  it('cleans up the table code the way people type it', () => {
    expect(normalizeCode(' abcd-efgh jk ')).toBe('ABCDEFGHJK');
    expect(normalizeCode('')).toBe('');
  });

  it('builds the invite link from the table code', () => {
    expect(inviteLink('https://games.example', 'ABC123')).toBe(
      'https://games.example/poker?room=ABC123',
    );
  });

  describe('settingsError', () => {
    it('accepts the defaults', () => {
      expect(settingsError(DEFAULT_SETTINGS)).toBeNull();
    });

    it.each([
      ['stack too small', { startingStack: 50 }],
      ['stack too large', { startingStack: 2_000_000 }],
      ['big blind smaller than small blind', { smallBlind: 20, bigBlind: 10 }],
      ['stack under 10 big blinds', { startingStack: 100, bigBlind: 20, smallBlind: 10 }],
      ['one player', { maxPlayers: 1 }],
      ['seven players', { maxPlayers: 7 }],
      ['turn timer too short', { turnSeconds: 5 }],
      ['turn timer too long', { turnSeconds: 500 }],
      ['negative time bank', { timeBankSeconds: -1 }],
      ['time bank too large', { timeBankSeconds: 301 }],
      ['blinds up every 2 hands', { blindsUpEveryHands: 2 }],
      ['blinds up every 51 hands', { blindsUpEveryHands: 51 }],
      ['a fraction', { startingStack: 1000.5 }],
      ['an empty field (NaN)', { turnSeconds: NaN }],
    ])('refuses %s', (_name, change) => {
      expect(settingsError({ ...DEFAULT_SETTINGS, ...change })).toEqual(expect.any(String));
    });

    it('accepts blinds-up off and the boundaries', () => {
      expect(settingsError({ ...DEFAULT_SETTINGS, blindsUpEveryHands: 0 })).toBeNull();
      expect(
        settingsError({ ...DEFAULT_SETTINGS, blindsUpEveryHands: 3, timeBankSeconds: 300 }),
      ).toBeNull();
      expect(
        settingsError({ ...DEFAULT_SETTINGS, startingStack: 100, bigBlind: 10, smallBlind: 5 }),
      ).toBeNull();
    });
  });

  describe('problemOf', () => {
    it('reads the code and message the server sent', () => {
      const error = new HttpErrorResponse({
        status: 409,
        error: { code: 'full', message: 'The table is full.' },
      });
      expect(problemOf(error)).toEqual({ code: 'full', message: 'The table is full.' });
    });

    it('explains a missing connection and rate limiting in plain words', () => {
      expect(problemOf(new HttpErrorResponse({ status: 0 })).message).toMatch(
        /Cannot reach the server/,
      );
      expect(problemOf(new HttpErrorResponse({ status: 429, error: '' })).code).toBe(
        'rate_limited',
      );
      expect(problemOf(new HttpErrorResponse({ status: 401, error: null })).code).toBe(
        'unauthorized',
      );
    });

    it('never shows a very long or unexpected server body', () => {
      const long = new HttpErrorResponse({ status: 500, error: { message: 'x'.repeat(500) } });
      expect(problemOf(long).message).toBe('Something went wrong. Try again.');
      expect(problemOf(new Error('boom')).message).toBe('Something went wrong. Try again.');
    });
  });

  it('marks only my own seat as the big human seat', () => {
    const view = tableView(playing('actor').game!);
    const mine = view.players.filter((p) => p.isHuman).map((p) => p.id);
    expect(mine).toEqual([view.viewerId]);
  });

  describe('seatTimer', () => {
    const turn: Turn = {
      playerId: 'u2',
      remainingMs: 90_000,
      baseRemainingMs: 30_000,
      timeBankMs: 60_000,
    };

    it('counts the base time down first and keeps the bank aside', () => {
      const timer = seatTimer(turn, 10_000, 30);
      expect(timer).toMatchObject({ seconds: 20, usingBank: false, bankSeconds: 60, low: false });
      expect(timer.fraction).toBeCloseTo(20 / 30);
    });

    it('rounds up, so the last second still shows 1', () => {
      expect(seatTimer(turn, 29_100, 30).seconds).toBe(1);
    });

    it('moves to the Time Bank when the base time is gone', () => {
      const timer = seatTimer(turn, 50_000, 30);
      expect(timer).toMatchObject({ seconds: 40, usingBank: true, bankSeconds: 40, low: false });
      expect(timer.fraction).toBeCloseTo(40 / 60);
    });

    it('warns in the last 5 seconds and never goes below zero', () => {
      expect(seatTimer(turn, 87_000, 30)).toMatchObject({ seconds: 3, low: true });
      expect(seatTimer(turn, 500_000, 30)).toMatchObject({ seconds: 0, fraction: 0 });
    });

    it('has no bank to count when the table has none', () => {
      const noBank: Turn = { ...turn, remainingMs: 30_000, timeBankMs: 0 };
      expect(seatTimer(noBank, 0, 30)).toMatchObject({ usingBank: false, bankSeconds: 0 });
      expect(seatTimer(noBank, 30_000, 30)).toMatchObject({
        usingBank: true,
        seconds: 0,
        fraction: 0,
      });
    });
  });

  it('writes the clock as m:ss', () => {
    expect(clock(83)).toBe('1:23');
    expect(clock(9)).toBe('0:09');
    expect(clock(-3)).toBe('0:00');
  });

  describe('seatInfo', () => {
    const game = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }];

    it('says who is Sitting Out and who is also offline', () => {
      const roster = [
        THREE[0],
        member('u2', 'Ana', 1, { sittingOut: true }),
        member('u3', 'Ben', 2, { sittingOut: true, connected: false }),
      ];
      const info = seatInfo(roster, game, null, null);
      expect(info['u1']).toBeUndefined();
      expect(info['u2']).toEqual({ status: 'Sitting Out' });
      expect(info['u3']).toEqual({ status: 'Sitting Out · Offline' });
    });

    it('marks players who left, or who are gone from the roster, as Left', () => {
      const roster = [THREE[0], member('u2', 'Ana', 1, { leaving: true })];
      const info = seatInfo(roster, game, null, null);
      expect(info['u2']).toEqual({ status: 'Left' });
      expect(info['u3']).toEqual({ status: 'Left' });
    });

    it('puts the timer on the seat that has the turn and drops the "Thinking…" text', () => {
      const timer = seatTimer(
        { playerId: 'u2', remainingMs: 5000, baseRemainingMs: 5000, timeBankMs: 0 },
        0,
        30,
      );
      const info = seatInfo(THREE, game, 'u2', timer);
      expect(info['u2']).toEqual({ status: '', timer });
    });
  });

  describe('startBlocker', () => {
    it('needs two players', () => {
      expect(startBlocker(snapshot({ players: [THREE[0]] }))).toMatch(/At least 2 players/);
    });

    it('waits for everyone to be connected and ready', () => {
      expect(startBlocker(snapshot())).toMatch(/connected and ready/);
      const ready = THREE.map((p) => ({ ...p, ready: true }));
      expect(startBlocker(snapshot({ players: ready }))).toBeNull();
      const offline = ready.map((p, i) => (i === 2 ? { ...p, connected: false } : p));
      expect(startBlocker(snapshot({ players: offline }))).toMatch(/connected and ready/);
    });

    it('ignores players who already left', () => {
      const players = [THREE[0], { ...THREE[1], ready: true }, { ...THREE[2], leaving: true }];
      expect(startBlocker(snapshot({ players }))).toBeNull();
    });
  });
});
