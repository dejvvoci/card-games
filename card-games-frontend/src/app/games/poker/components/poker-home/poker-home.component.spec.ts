import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { CODE, fakeSockets, snapshot } from '../../online/online-fixtures';
import { loadSeat, saveSeat } from '../../online/online-storage';
import { DEFAULT_SETTINGS, SeatTicket } from '../../online/online-types';
import {
  POKER_ONLINE_TIMING,
  POKER_SOCKET,
  PokerOnlineService,
} from '../../online/poker-online.service';
import { PokerHomeComponent } from './poker-home.component';

const TICKET: SeatTicket = { code: CODE, playerId: 'u1', seatSecret: 'secret-secret-secret' };

describe('PokerHomeComponent', () => {
  let sockets: ReturnType<typeof fakeSockets>;
  let http: HttpTestingController;
  let router: Router;
  let service: PokerOnlineService;

  function setup(options: { login?: boolean; room?: string } = {}) {
    const { login = true, room } = options;
    localStorage.clear();
    if (login)
      localStorage.setItem('card-games-auth', JSON.stringify({ token: 'tok', username: 'maria' }));
    sockets = fakeSockets();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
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
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(room ? { room } : {}) } },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    service = TestBed.inject(PokerOnlineService);
  }

  function render() {
    const fixture = TestBed.createComponent(PokerHomeComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = (selector: string) => el.querySelector<HTMLElement>(selector);
    const click = (selector: string) => {
      q(selector)!.click();
      fixture.detectChanges();
    };
    /** Pret që përgjigja e HTTP të përpunohet (promesat) dhe pastaj vizaton */
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    return { fixture, el, q, click, settle };
  }

  afterEach(() => {
    service.reset();
    http.verify();
  });

  it('starts with the two ways to play', () => {
    setup();
    const { q, el } = render();
    expect(q('[data-action="bots"] strong')?.textContent).toBe('Play vs Bots');
    expect(q('[data-action="friends"] strong')?.textContent).toBe('Play with Friends');
    expect(el.querySelector('app-poker-board')).toBeNull();
  });

  it('goes back to the list of games', () => {
    setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const { click } = render();
    click('[data-action="games"]');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  describe('Play vs Bots', () => {
    it('opens the game against bots as before, and its back button returns to this menu', () => {
      setup();
      const { q, click, el } = render();
      click('[data-action="bots"]');
      expect(el.querySelector('app-poker-board')).not.toBeNull();
      expect(el.querySelector('app-poker-setup')).not.toBeNull();
      click('app-poker-setup .back-btn');
      expect(q('[data-action="friends"]')).not.toBeNull();
      expect(el.querySelector('app-poker-board')).toBeNull();
    });
  });

  describe('Play with Friends', () => {
    it('offers Create Table to people with an account', () => {
      setup();
      const { q, click } = render();
      click('[data-action="friends"]');
      expect(q('[data-action="create"]')?.textContent?.trim()).toBe('Create Table');
      expect(q('[data-action="join"]')?.textContent?.trim()).toBe('Join Table');
    });

    it('does not offer Create Table to a guest, and says why', () => {
      setup({ login: false });
      const { q, click } = render();
      click('[data-action="friends"]');
      expect(q('[data-action="create"]')).toBeNull();
      expect(q('.note')?.textContent).toContain('Log in to create a table');
      expect(q('[data-action="join"]')).not.toBeNull();
    });

    it('creates a table, gets the seat from the server and connects with its secret', async () => {
      setup();
      const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      const { q, click, el, fixture, settle } = render();
      click('[data-action="friends"]');
      click('[data-action="create"]');
      expect(q('app-poker-create')).not.toBeNull();
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();

      const request = http.expectOne((r) => r.method === 'POST' && r.url.endsWith('/poker/tables'));
      expect(request.request.body).toEqual(DEFAULT_SETTINGS);
      request.flush(TICKET);
      await settle();

      expect(sockets.last.hooks.secret).toBe(TICKET.seatSecret);
      expect(q('app-poker-online')).not.toBeNull();
      expect(loadSeat(CODE)).toEqual(TICKET);
      expect(navigate).toHaveBeenCalledWith([], { queryParams: { room: CODE }, replaceUrl: true });
    });

    it('shows the server’s reason when the table cannot be created', async () => {
      setup();
      const { q, click, el, fixture, settle } = render();
      click('[data-action="friends"]');
      click('[data-action="create"]');
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
      http
        .expectOne((r) => r.method === 'POST')
        .flush(
          { code: 'rate_limited', message: 'You created too many tables. Wait a few minutes.' },
          { status: 429, statusText: 'Too Many Requests' },
        );
      await settle();
      expect(q('app-poker-create [role="alert"]')?.textContent).toBe(
        'You created too many tables. Wait a few minutes.',
      );
      expect(q('app-poker-online')).toBeNull();
    });

    it('opens the join form from the menu', () => {
      setup();
      const { q, click } = render();
      click('[data-action="friends"]');
      click('[data-action="join"]');
      expect(q('app-poker-join')).not.toBeNull();
      expect((q('[data-field="code"]') as HTMLInputElement).value).toBe('');
    });

    it('lists the tables I sat at and rejoins one with its saved secret', () => {
      setup();
      saveSeat(TICKET);
      const { q, click } = render();
      click('[data-action="friends"]');
      expect(q('.saved .code')?.textContent).toBe(CODE);
      click('[data-action="rejoin"]');
      expect(sockets.last.hooks.secret).toBe(TICKET.seatSecret);
      expect(q('app-poker-online')).not.toBeNull();
    });
  });

  describe('opened from an invite link (?room=CODE)', () => {
    it('goes straight to the join form with the code filled in and looked up', async () => {
      setup({ login: false, room: CODE.toLowerCase() });
      const { q, settle } = render();
      http
        .expectOne((r) => r.method === 'GET' && r.url.endsWith(`/poker/tables/${CODE}`))
        .flush({
          code: CODE,
          phase: 'LOBBY',
          settings: DEFAULT_SETTINGS,
          seated: 1,
          joinable: true,
          players: ['Host'],
        });
      await settle();
      expect(q('app-poker-join')).not.toBeNull();
      expect((q('[data-field="code"]') as HTMLInputElement).value).toBe(CODE);
      expect(q('[data-field="nickname"]')).not.toBeNull();
      expect(q('[data-action="bots"]')).toBeNull();
    });

    it('returns me to my seat if I already sat at this table on this device', () => {
      setup({ login: false, room: CODE });
      saveSeat(TICKET);
      const { q } = render();
      http.expectNone((r) => r.method === 'GET');
      expect(sockets.last.hooks.secret).toBe(TICKET.seatSecret);
      expect(q('app-poker-online')).not.toBeNull();
    });

    it('a guest who leaves the table goes back to the list of games', () => {
      setup({ login: false, room: CODE });
      saveSeat(TICKET);
      const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      const { click } = render();
      sockets.last.open();
      sockets.last.receive(snapshot());
      TestBed.tick();
      click('[data-action="leave"]');
      click('[data-action="confirm-leave"]');
      expect(navigate).toHaveBeenCalledWith('/');
      expect(loadSeat(CODE)).toBeNull();
    });
  });

  it('an account that leaves a table lands on the Play with Friends menu, with the seat forgotten', () => {
    setup({ room: CODE });
    saveSeat(TICKET);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const { q, click, fixture } = render();
    sockets.last.open();
    sockets.last.receive(snapshot());
    fixture.detectChanges();
    click('[data-action="leave"]');
    click('[data-action="confirm-leave"]');
    expect(q('[data-action="create"]')).not.toBeNull();
    expect(q('app-poker-online')).toBeNull();
    expect(q('.saved')).toBeNull();
  });
});
