import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  CODE,
  THREE,
  finished,
  fakeSockets,
  handEnd,
  member,
  playing,
  snapshot,
} from './online-fixtures';
import { Snapshot } from './online-types';
import { PokerOnlineComponent } from './poker-online.component';
import { POKER_ONLINE_TIMING, POKER_SOCKET, PokerOnlineService } from './poker-online.service';

/** Fjalë shqipe që s'duhet të mbeten brenda tavolinës online */
const ALBANIAN =
  /\b(pot-i|hiq|kalo|paguaj|bast|rrit|dora|lojë|historia|letër|letrat|radha|fiton|mendon|jashtë|çipa|tavolin|lojtar|gati|largohu|prit)\b/i;

describe('PokerOnlineComponent', () => {
  let sockets: ReturnType<typeof fakeSockets>;
  let service: PokerOnlineService;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sockets = fakeSockets();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: POKER_SOCKET, useValue: sockets.factory },
        {
          provide: POKER_ONLINE_TIMING,
          useValue: {
            heartbeatMs: 10_000,
            silenceMs: 600_000,
            actionTimeoutMs: 4_000,
            offlineAfterMs: 15_000,
            errorMs: 5_000,
          },
        },
      ],
    });
    service = TestBed.inject(PokerOnlineService);
  });
  afterEach(() => {
    service.reset();
    vi.useRealTimers();
  });

  /** Lidhet, merr gjendjen (nëse jepet) dhe vizaton komponentin */
  function render(snap?: Snapshot) {
    service.connect({ code: CODE, playerId: 'u1', seatSecret: 'secret-secret-secret' });
    sockets.last.open();
    if (snap) sockets.last.receive(snap);
    const fixture = TestBed.createComponent(PokerOnlineComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    let exits = 0;
    fixture.componentInstance.exited.subscribe(() => exits++);
    const q = (selector: string) => el.querySelector<HTMLElement>(selector);
    const text = (selector: string) => q(selector)?.textContent?.replace(/\s+/g, ' ').trim();
    const click = (selector: string) => {
      q(selector)!.click();
      fixture.detectChanges();
    };
    const feed = (message: unknown) => {
      sockets.last.receive(message);
      fixture.detectChanges();
    };
    const tick = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    const cards = (seat: string) =>
      [...el.querySelectorAll(`[data-seat="${seat}"] app-poker-card`)].map((c) =>
        c.getAttribute('aria-label'),
      );
    return { fixture, el, q, text, click, feed, tick, cards, exits: () => exits };
  }

  it('says it is connecting until the first state arrives', () => {
    const { q, text } = render();
    expect(q('[data-state="connecting"]')).not.toBeNull();
    expect(text('[data-state="connecting"]')).toContain('Connecting…');
  });

  it('shows the waiting room while the table has not started', () => {
    const { q } = render(snapshot());
    expect(q('app-poker-lobby')).not.toBeNull();
    expect(q('app-poker-table')).toBeNull();
  });

  describe('during a hand', () => {
    it('shows my two cards and keeps every opponent’s cards face down', () => {
      const snap = playing('actor');
      const { cards, el } = render(snap);
      const me = snap.table.youId;
      expect(el.querySelectorAll('.seat')).toHaveLength(3);
      expect(cards(me)).toHaveLength(2);
      expect(cards(me).every((label) => label !== 'Face-down card')).toBe(true);
      for (const other of THREE.map((p) => p.id).filter((id) => id !== me)) {
        expect(cards(other)).toEqual(['Face-down card', 'Face-down card']);
      }
    });

    it('gives me the action buttons with the amounts the server allows, and focuses them', () => {
      const { q, text } = render(playing('actor'));
      expect(text('[data-action="call"]')).toBe('Call 10');
      expect(text('[data-action="fold"]')).toBe('Fold');
      expect(text('[data-action="raise"]')).toMatch(/^Raise to \d+$/);
      expect(document.activeElement).toBe(q('.turn'));
    });

    it('announces my turn to screen readers', () => {
      const { text } = render(playing('actor'));
      expect(text('.sr-only')).toMatch(/Your turn$/);
    });

    it('says who we are waiting for when it is not my turn, and offers no buttons', () => {
      const snap = playing('other');
      const { q, text } = render(snap);
      const actor = THREE.find((p) => p.id === snap.turn!.playerId)!;
      expect(text('[data-field="waiting"]')).toBe(`Waiting for ${actor.nickname}…`);
      expect(q('app-poker-actions')).toBeNull();
    });

    it('shows the timer at the seat that has the turn and counts it down', () => {
      const snap = playing('other');
      const { q, tick } = render(snap);
      const timer = () => q(`[data-seat="${snap.turn!.playerId}"] .timer`)!;
      expect(timer().getAttribute('aria-label')).toBe('30 seconds left');
      expect(timer().textContent).toContain('0:30');
      expect(timer().textContent).toContain('+1:00');
      tick(12_000);
      expect(timer().getAttribute('aria-label')).toBe('18 seconds left');
      // koha bazë mbaroi: tani shpenzohet Time Bank
      tick(20_000);
      expect(timer().getAttribute('aria-label')).toBe('Time Bank: 58 seconds left');
      expect(timer().classList.contains('bank')).toBe(true);
    });

    it('shows no timer when nobody has the turn', () => {
      const { q } = render(playing('other', { turn: null }));
      expect(q('.timer')).toBeNull();
    });

    it('does not warn about the time of someone else’s turn', () => {
      const { text, tick } = render(playing('other'));
      tick(25_000);
      expect(text('.sr-only')).not.toMatch(/seconds left/);
    });

    it('warns in words at 10 and at 5 seconds, only for my own turn', () => {
      const mine = render(playing('actor'));
      mine.tick(15_000);
      expect(mine.text('.sr-only')).not.toMatch(/seconds left/);
      mine.tick(5_000);
      expect(mine.text('.sr-only')).toMatch(/Your turn\. 10 seconds left$/);
      mine.tick(5_500);
      expect(mine.text('.sr-only')).toMatch(/Your turn\. 5 seconds left$/);
      TestBed.resetTestingModule();
    });

    it('shows the other players who are Sitting Out or have left', () => {
      const snap = playing('actor', {
        players: [
          THREE[0],
          member('u2', 'Ana', 1, { sittingOut: true, connected: false }),
          member('u3', 'Ben', 2, { leaving: true }),
        ],
      });
      const { text } = render({ ...snap, table: { ...snap.table, youId: snap.game!.viewerId } });
      const statuses = ['u1', 'u2', 'u3'].map((id) => text(`[data-seat="${id}"] .status`) ?? '');
      expect(statuses.filter((s) => s.startsWith('Sitting Out'))).toContain(
        'Sitting Out · Offline',
      );
      expect(statuses).toContain('Left');
    });

    it('shows the hand and the blinds, and when the Blinds go up', () => {
      const snap = playing('actor');
      const withUp = { ...snap, table: { ...snap.table, blindsUpAfterHand: 10 } };
      const { text } = render(withUp);
      expect(text('.info')).toBe('Hand 1 · Blinds 5/10 · Blinds Up after hand 10');
    });

    it('is written in English', () => {
      const { el } = render(playing('actor'));
      expect(el.textContent).not.toMatch(ALBANIAN);
    });
  });

  describe('sending an action', () => {
    it('disables every button at once and waits for the server before changing anything', () => {
      const snap = playing('actor');
      const { q, text, click, el } = render(snap);
      click('[data-action="call"]');
      expect(sockets.last.commands('action')).toEqual([
        { type: 'action', version: 3, action: { type: 'call' } },
      ]);
      const controls = [
        ...el.querySelectorAll<HTMLButtonElement | HTMLInputElement>(
          'app-poker-actions button, app-poker-actions input',
        ),
      ];
      expect(controls.length).toBeGreaterThan(3);
      expect(controls.every((c) => c.disabled)).toBe(true);
      expect(text('[data-field="pending"]')).toBe('Waiting for the server…');
      // asgjë s'ka ndryshuar në tavolinë derisa serveri të përgjigjet
      expect(q('.seat.active')).not.toBeNull();
      expect(text('.total')).toBe('Pot: 15');
    });

    it('a second click sends nothing more', () => {
      const { click } = render(playing('actor'));
      click('[data-action="call"]');
      click('[data-action="fold"]');
      expect(sockets.last.commands('action')).toHaveLength(1);
    });

    it('moves on when the server confirms', () => {
      const { click, feed, q } = render(playing('actor'));
      click('[data-action="call"]');
      feed(playing('other', { seq: 6, version: 4 }));
      expect(q('app-poker-actions')).toBeNull();
      expect(q('[data-field="pending"]')).toBeNull();
    });

    it('re-enables the buttons and shows the reason when the server refuses', () => {
      const { click, feed, q, text, el } = render(playing('actor'));
      click('[data-action="raise"]');
      feed({
        type: 'error',
        code: 'invalid_action',
        message: 'That action is not allowed now.',
        version: 3,
      });
      expect(text('[data-field="error"]')).toBe('That action is not allowed now.');
      expect(q('[data-field="error"]')?.getAttribute('role')).toBe('alert');
      expect(
        [...el.querySelectorAll<HTMLButtonElement>('app-poker-actions .buttons button')].every(
          (b) => !b.disabled,
        ),
      ).toBe(true);
    });

    it('sends the raise amount that was set, as one number', () => {
      const { q, fixture, click } = render(playing('actor'));
      const box = q('input[type="number"]') as HTMLInputElement;
      box.value = '60';
      box.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      click('[data-action="raise"]');
      expect(sockets.last.commands('action')[0]).toEqual({
        type: 'action',
        version: 3,
        action: { type: 'raise', amount: 60 },
      });
    });
  });

  describe('Sitting Out', () => {
    const sitting = () =>
      playing('actor', {
        players: [THREE[0], member('u2', 'Ana', 1, { sittingOut: true }), THREE[2]],
      });

    it('tells me, and "I’m Back" puts me back in the game', () => {
      const snap = sitting();
      const me = snap.game!.viewerId;
      const players = THREE.map((p) => (p.id === me ? { ...p, sittingOut: true } : p));
      const { q, text, click } = render({ ...snap, players });
      expect(text('[data-state="sitting-out"] p')).toContain('You are Sitting Out');
      click('[data-action="sit-in"]');
      expect(sockets.last.commands('sitIn')).toHaveLength(1);
      expect(q('[data-state="sitting-out"]')).not.toBeNull();
    });

    it('does not show the banner when I am playing', () => {
      expect(render(playing('actor')).q('[data-state="sitting-out"]')).toBeNull();
    });
  });

  describe('at the end of a hand', () => {
    it('shows who won what, with the next hand counting down by itself', () => {
      const { q, text, tick } = render(handEnd());
      expect(q('[data-state="hand-end"]')).not.toBeNull();
      expect(text('.pot-line')).toMatch(/^You win 10$/);
      expect(text('[data-field="next-hand"]')).toBe('Next hand in 5');
      tick(2_100);
      expect(text('[data-field="next-hand"]')).toBe('Next hand in 3');
      tick(10_000);
      expect(text('[data-field="next-hand"]')).toBe('Next hand in 0');
    });

    it('lets the winner of a hand without a showdown choose to Show', () => {
      const { text, click } = render(handEnd({ canShow: true }));
      expect(text('[data-action="show"]')).toBe('Show');
      click('[data-action="show"]');
      expect(sockets.last.commands('show')).toHaveLength(1);
    });

    it('offers no Show button to anyone else', () => {
      expect(render(handEnd({ canShow: false })).q('[data-action="show"]')).toBeNull();
    });
  });

  describe('at the end of the game', () => {
    it('the winner who is host congratulates themselves and can start a Rematch', () => {
      const { text, click, q } = render(finished('u1'));
      expect(text('[data-state="finished"] .verdict')).toBe(
        'Congratulations, you are the Winner! You have all the chips.',
      );
      expect(q('[data-field="next-hand"]')).toBeNull();
      click('[data-action="rematch"]');
      expect(sockets.last.commands('rematch')).toHaveLength(1);
    });

    it('an eliminated guest is told so and waits for the host', () => {
      const snap = finished('u2');
      const { text, q } = render(snap);
      expect(text('.verdict')).toBe('You are Eliminated. You have no chips left.');
      expect(q('[data-action="rematch"]')).toBeNull();
      expect(text('[data-state="finished"] .waiting')).toBe(
        'Waiting for the host to start a rematch…',
      );
    });

    it('goes back to the waiting room on a rematch', () => {
      const { feed, q } = render(finished('u1'));
      feed(snapshot({ seq: 20, version: 9 }));
      expect(q('app-poker-lobby')).not.toBeNull();
      expect(q('app-poker-table')).toBeNull();
    });
  });

  describe('leaving', () => {
    it('asks first, with Stay focused, and Stay changes nothing', () => {
      const { q, click } = render(playing('actor'));
      click('[data-action="leave"]');
      expect(q('[role="alertdialog"]')?.textContent).toContain(
        'Your chips will be removed from the table',
      );
      expect(document.activeElement).toBe(q('[data-action="stay"]'));
      click('[data-action="stay"]');
      expect(q('[role="alertdialog"]')).toBeNull();
      expect(sockets.last.commands('leave')).toHaveLength(0);
    });

    it('tells the server, forgets the seat and exits', () => {
      const { click, exits } = render(playing('actor'));
      click('[data-action="leave"]');
      click('[data-action="confirm-leave"]');
      expect(sockets.last.commands('leave')).toHaveLength(1);
      expect(exits()).toBe(1);
      expect(service.closed()).toBe('left');
    });
  });

  describe('when the table is closed for me', () => {
    it.each([
      ['expired', /closed after being inactive/],
      ['empty', /Everyone left/],
      ['rejected', /no longer available/],
    ] as const)('explains "%s" and offers the way back', (reason, message) => {
      const { text, click, exits, feed } = render(playing('actor'));
      feed(reason === 'rejected' ? undefined : { type: 'closed', reason });
      if (reason === 'rejected') {
        sockets.last.reject();
      }
      TestBed.tick();
      expect(text('[data-state="closed"]')).toMatch(message);
      click('[data-action="exit"]');
      expect(exits()).toBe(1);
    });

    it('"replaced" offers "Use here" to take the seat back', () => {
      const { fixture, click, q, feed } = render(playing('actor'));
      feed({ type: 'closed', reason: 'replaced' });
      expect(q('[data-state="closed"]')?.textContent).toContain('another device or tab');
      const before = sockets.made.length;
      click('[data-action="resume"]');
      fixture.detectChanges();
      expect(sockets.made.length).toBe(before + 1);
      expect(service.closed()).toBeNull();
    });
  });

  it('shows the connection state next to the table', () => {
    const { q, text, fixture } = render(playing('actor'));
    expect(text('app-poker-connection [role="status"]')).toBe('Connected');
    sockets.last.lose();
    fixture.detectChanges();
    expect(text('app-poker-connection [role="status"]')).toBe('Reconnecting…');
    expect(q('[data-action="retry"]')).toBeNull();
  });
});
