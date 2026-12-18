import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CODE, fakeSockets, playing, snapshot } from './online-fixtures';
import { loadSeat } from './online-storage';
import { POKER_ONLINE_TIMING, POKER_SOCKET, PokerOnlineService } from './poker-online.service';
import { DEFAULT_SETTINGS, SeatTicket } from './online-types';

const TICKET: SeatTicket = { code: CODE, playerId: 'u1', seatSecret: 'secret-secret-secret' };
const TIMING = {
  heartbeatMs: 10_000,
  silenceMs: 30_000,
  actionTimeoutMs: 4_000,
  offlineAfterMs: 15_000,
  errorMs: 5_000,
};

describe('PokerOnlineService', () => {
  let sockets: ReturnType<typeof fakeSockets>;
  let service: PokerOnlineService;
  let http: HttpTestingController;

  function setup(login = true) {
    localStorage.clear();
    if (login)
      localStorage.setItem('card-games-auth', JSON.stringify({ token: 'tok', username: 'host' }));
    sockets = fakeSockets();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: POKER_SOCKET, useValue: sockets.factory },
        { provide: POKER_ONLINE_TIMING, useValue: TIMING },
      ],
    });
    service = TestBed.inject(PokerOnlineService);
    http = TestBed.inject(HttpTestingController);
  }

  /** Lidhet dhe e hap lidhjen; kthen lidhjen e rreme */
  function connected() {
    service.connect(TICKET);
    sockets.last.open();
    return sockets.last;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    setup();
  });
  afterEach(() => {
    service.reset();
    vi.useRealTimers();
  });

  describe('REST', () => {
    it('creates a table with my token and the chosen settings', async () => {
      const created = service.createTable(DEFAULT_SETTINGS);
      const request = http.expectOne((r) => r.url.endsWith('/poker/tables') && r.method === 'POST');
      expect(request.request.headers.get('Authorization')).toBe('Bearer tok');
      expect(request.request.body).toEqual(DEFAULT_SETTINGS);
      request.flush(TICKET);
      expect(await created).toEqual(TICKET);
    });

    it('joins as the account when logged in: no nickname is sent, only the token', () => {
      void service.joinTable(CODE, 'ignored');
      const request = http.expectOne((r) => r.url.endsWith(`/poker/tables/${CODE}/join`));
      expect(request.request.headers.get('Authorization')).toBe('Bearer tok');
      expect(request.request.body).toEqual({});
      request.flush(TICKET);
    });

    it('joins as a guest with only the nickname and no token', () => {
      TestBed.resetTestingModule();
      setup(false);
      void service.joinTable(CODE, 'Ana');
      const request = http.expectOne((r) => r.url.endsWith(`/poker/tables/${CODE}/join`));
      expect(request.request.headers.has('Authorization')).toBe(false);
      expect(request.request.body).toEqual({ nickname: 'Ana' });
      request.flush(TICKET);
    });

    it('looks up a table by its code without sending any secret', () => {
      void service.tableInfo('AB 12');
      const request = http.expectOne(
        (r) => r.method === 'GET' && r.url.includes('/poker/tables/AB%2012'),
      );
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({});
    });
  });

  describe('connection', () => {
    it('opens a socket with the seat secret, remembers the seat and asks for the state', () => {
      service.connect(TICKET);
      expect(sockets.last.hooks.secret).toBe(TICKET.seatSecret);
      expect(sockets.last.active).toBe(true);
      expect(service.connection()).toBe('connecting');
      expect(loadSeat(CODE)).toEqual(TICKET);

      sockets.last.open();
      expect(service.connection()).toBe('connected');
      expect(sockets.last.sent).toEqual([{ type: 'sync' }]);
    });

    it('keeps the latest state and ignores anything older than what it already has', () => {
      const socket = connected();
      socket.receive(snapshot({ seq: 5, version: 2 }));
      socket.receive(snapshot({ seq: 4, version: 99 }));
      expect(service.current()?.msg.version).toBe(2);
      // i njëjti seq = përgjigje e "sync": pranohet (sjell kohët e freskëta)
      socket.receive(snapshot({ seq: 5, version: 2, nextHandInMs: 3000 }));
      expect(service.current()?.msg.nextHandInMs).toBe(3000);
      socket.receive(snapshot({ seq: 6, version: 3 }));
      expect(service.current()?.msg.version).toBe(3);
    });

    it('ignores messages that are not valid JSON or have an unknown type', () => {
      const socket = connected();
      socket.receive('{not json');
      socket.receive({ type: 'mystery' });
      socket.receive(null);
      expect(service.current()).toBeNull();
      expect(service.closed()).toBeNull();
    });

    it('goes Reconnecting… as soon as the connection drops, then Disconnected, and back to Connected', () => {
      const socket = connected();
      socket.lose();
      expect(service.connection()).toBe('reconnecting');
      vi.advanceTimersByTime(14_000);
      expect(service.connection()).toBe('reconnecting');
      // provat e dështuara të rilidhjes s'e rifillojnë kohëmatësin
      socket.lose();
      vi.advanceTimersByTime(2_000);
      expect(service.connection()).toBe('disconnected');

      socket.open();
      expect(service.connection()).toBe('connected');
      expect(socket.commands('sync')).toHaveLength(2);
    });

    it('does not reconnect on its own after a deliberate disconnect', () => {
      const socket = connected();
      service.disconnect();
      expect(socket.active).toBe(false);
      socket.lose();
      expect(service.connection()).toBe('disconnected');
    });

    it('asks for the state every 10 seconds to keep the seat alive', () => {
      const socket = connected();
      socket.receive(snapshot());
      vi.advanceTimersByTime(10_000);
      expect(socket.commands('sync')).toHaveLength(2);
      socket.receive(snapshot({ seq: 2 }));
      vi.advanceTimersByTime(10_000);
      expect(socket.commands('sync')).toHaveLength(3);
    });

    it('drops a connection that has been silent for too long so a new one opens', () => {
      const socket = connected();
      socket.receive(snapshot());
      vi.advanceTimersByTime(30_000);
      expect(socket.dropped).toBe(0);
      vi.advanceTimersByTime(10_000);
      expect(socket.dropped).toBeGreaterThan(0);
    });

    it('drops the connection when the browser goes offline', () => {
      const socket = connected();
      window.dispatchEvent(new Event('offline'));
      expect(socket.dropped).toBe(1);
    });

    it('refreshes the state when the tab becomes visible again', () => {
      const socket = connected();
      const before = socket.commands('sync').length;
      document.dispatchEvent(new Event('visibilitychange'));
      expect(socket.commands('sync')).toHaveLength(before + 1);
    });
  });

  describe('actions (the server decides; nothing is optimistic)', () => {
    it('sends only the type, the amount and the version I saw', () => {
      const socket = connected();
      const turn = playing('actor');
      socket.receive(turn);
      service.act({ type: 'raise', amount: 40 });
      expect(socket.commands('action')).toEqual([
        { type: 'action', version: 3, action: { type: 'raise', amount: 40 } },
      ]);
    });

    it('leaves the amount out for fold, check, call and all-in', () => {
      for (const type of ['fold', 'check', 'call', 'allIn'] as const) {
        service.reset();
        const socket = connected();
        socket.receive(playing('actor'));
        service.act({ type });
        expect(socket.commands('action')[0]).toEqual({
          type: 'action',
          version: 3,
          action: { type },
        });
      }
    });

    it('does not send an extra field even if the caller adds one', () => {
      const extra = { playerId: 'u2', cards: ['As'], stack: 99999 };
      const cases = [
        [
          { type: 'bet', amount: 20, ...extra },
          { type: 'bet', amount: 20 },
        ],
        [{ type: 'fold', ...extra }, { type: 'fold' }],
        [{ type: 'call', ...extra }, { type: 'call' }],
        [{ type: 'allIn', ...extra }, { type: 'allIn' }],
      ] as const;
      for (const [given, sent] of cases) {
        service.reset();
        const socket = connected();
        socket.receive(playing('actor'));
        service.act(given as never);
        expect(socket.commands('action')[0]).toEqual({ type: 'action', version: 3, action: sent });
      }
    });

    it('sends nothing when it is not my turn, or before any state arrived', () => {
      const socket = connected();
      service.act({ type: 'fold' });
      socket.receive(playing('other'));
      service.act({ type: 'fold' });
      expect(socket.commands('action')).toHaveLength(0);
      expect(service.pending()).toBe(false);
    });

    it('waits for the server after sending: a second click sends nothing', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      expect(service.pending()).toBe(true);
      service.act({ type: 'fold' });
      expect(socket.commands('action')).toHaveLength(1);
    });

    it('stays pending through a refresh of the same hand, and is released by the confirmation', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      socket.receive(playing('actor', { seq: 6 }));
      expect(service.pending()).toBe(true);
      socket.receive(playing('other', { seq: 7, version: 4 }));
      expect(service.pending()).toBe(false);
    });

    it('is released when the turn moved on even with the same version', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      socket.receive({ ...playing('other', { seq: 6 }) });
      expect(service.pending()).toBe(false);
    });

    it('is released by an error, shows it for a few seconds and asks for the real state', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      socket.receive({ type: 'error', code: 'stale_version', message: 'Too late.', version: 4 });
      expect(service.pending()).toBe(false);
      expect(service.error()?.message).toBe('Too late.');
      expect(socket.commands('sync')).toHaveLength(2);
      vi.advanceTimersByTime(5_000);
      expect(service.error()).toBeNull();
    });

    it('gives up waiting after a few seconds and refreshes the state', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      vi.advanceTimersByTime(4_000);
      expect(service.pending()).toBe(false);
      expect(socket.commands('sync')).toHaveLength(2);
    });

    it('releases a pending action when the connection drops', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      service.act({ type: 'call' });
      socket.lose();
      expect(service.pending()).toBe(false);
    });

    it('cannot send while disconnected', () => {
      const socket = connected();
      socket.receive(playing('actor'));
      socket.lose();
      service.act({ type: 'call' });
      expect(socket.commands('action')).toHaveLength(0);
    });
  });

  describe('table commands', () => {
    it('sends the lobby and end-of-hand commands exactly as the server expects them', () => {
      const socket = connected();
      service.ready(true);
      service.move(2);
      service.start();
      service.show();
      service.sitIn();
      service.rematch();
      expect(socket.sent.slice(1)).toEqual([
        { type: 'ready', ready: true },
        { type: 'move', slot: 2 },
        { type: 'start' },
        { type: 'show' },
        { type: 'sitIn' },
        { type: 'rematch' },
      ]);
    });

    it('leaving tells the server, forgets the seat and closes the connection', () => {
      const socket = connected();
      service.leave();
      expect(socket.commands('leave')).toHaveLength(1);
      expect(loadSeat(CODE)).toBeNull();
      expect(socket.active).toBe(false);
      expect(service.closed()).toBe('left');
    });
  });

  describe('being closed by the server', () => {
    it.each(['expired', 'empty', 'error'] as const)(
      '"%s" ends the connection and forgets the seat',
      (reason) => {
        const socket = connected();
        socket.receive({ type: 'closed', reason });
        expect(service.closed()).toBe(reason);
        expect(service.connection()).toBe('disconnected');
        expect(socket.active).toBe(false);
        expect(loadSeat(CODE)).toBeNull();
      },
    );

    it('"replaced" stops reconnecting (so two tabs do not fight) but keeps the seat to take it back', () => {
      const socket = connected();
      socket.receive({ type: 'closed', reason: 'replaced' });
      expect(service.closed()).toBe('replaced');
      expect(socket.active).toBe(false);
      expect(loadSeat(CODE)).toEqual(TICKET);

      service.resume();
      expect(service.closed()).toBeNull();
      expect(sockets.made).toHaveLength(2);
      expect(sockets.last.active).toBe(true);
    });

    it('a refused seat (server restarted, table gone) is forgotten and not retried', () => {
      const socket = connected();
      socket.reject();
      expect(service.closed()).toBe('rejected');
      expect(loadSeat(CODE)).toBeNull();
      expect(socket.active).toBe(false);
      socket.lose();
      expect(service.connection()).toBe('disconnected');
    });
  });

  it('reset forgets the table so the next one starts clean', () => {
    const socket = connected();
    socket.receive(snapshot());
    service.reset();
    expect(service.current()).toBeNull();
    expect(service.code()).toBeNull();
    expect(service.connection()).toBe('disconnected');
    expect(socket.active).toBe(false);
  });
});
