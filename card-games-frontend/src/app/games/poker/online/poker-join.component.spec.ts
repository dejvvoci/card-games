import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CODE } from './online-fixtures';
import { PublicTableInfo, SeatTicket } from './online-types';
import { PokerJoinComponent } from './poker-join.component';
import { DEFAULT_SETTINGS } from './online-types';

const INFO: PublicTableInfo = {
  code: CODE,
  phase: 'LOBBY',
  settings: { ...DEFAULT_SETTINGS, maxPlayers: 3 },
  seated: 1,
  joinable: true,
  players: ['Host'],
};
const TICKET: SeatTicket = { code: CODE, playerId: 'u2', seatSecret: 'secret-secret-secret' };

describe('PokerJoinComponent', () => {
  let http: HttpTestingController;

  function setup(options: { login?: boolean; code?: string } = {}) {
    localStorage.clear();
    if (options.login)
      localStorage.setItem('card-games-auth', JSON.stringify({ token: 'tok', username: 'maria' }));
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PokerJoinComponent);
    if (options.code !== undefined) fixture.componentRef.setInput('initialCode', options.code);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const joined: SeatTicket[] = [];
    fixture.componentInstance.joined.subscribe((t) => joined.push(t));
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const q = (selector: string) => el.querySelector<HTMLElement>(selector);
    const type = (name: string, value: string) => {
      const input = q(`[data-field="${name}"]`) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const submit = () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };
    return { fixture, el, joined, settle, q, type, submit };
  }

  afterEach(() => http.verify());

  it('looks the table up by the typed code, written the way the server expects it', async () => {
    const { type, submit, settle, q } = setup();
    expect(q('[data-action="lookup"]')?.hasAttribute('disabled')).toBe(true);
    type('code', ' abcd-efgh jk ');
    expect((q('[data-field="code"]') as HTMLInputElement).value).toBe('ABCDEFGHJK');
    submit();
    http
      .expectOne((r) => r.method === 'GET' && r.url.endsWith(`/poker/tables/${CODE}`))
      .flush(INFO);
    await settle();
    expect(q('[data-field="info"]')?.textContent).toContain('1 of 3 seats taken');
    expect(q('[data-field="info"]')?.textContent).toContain('Host');
  });

  it('opens straight on the table when the invite link already has the code', async () => {
    const { settle, q } = setup({ code: CODE.toLowerCase() });
    http
      .expectOne((r) => r.method === 'GET' && r.url.endsWith(`/poker/tables/${CODE}`))
      .flush(INFO);
    await settle();
    expect(q('[data-field="info"]')).not.toBeNull();
    expect((q('[data-field="code"]') as HTMLInputElement).value).toBe(CODE);
  });

  describe('as a guest', () => {
    async function ready() {
      const view = setup({ code: CODE });
      http.expectOne((r) => r.method === 'GET').flush(INFO);
      await view.settle();
      return view;
    }

    it('needs a nickname before joining', async () => {
      const { q, type } = await ready();
      const join = () => q('[data-action="join"]') as HTMLButtonElement;
      expect(join().textContent?.trim()).toBe('Join as guest');
      expect(join().disabled).toBe(true);
      type('nickname', '   ');
      expect(join().disabled).toBe(true);
      type('nickname', 'Ana');
      expect(join().disabled).toBe(false);
    });

    it('joins with only the nickname and hands back the seat', async () => {
      const { type, submit, settle, joined } = await ready();
      type('nickname', ' Ana ');
      submit();
      const request = http.expectOne(
        (r) => r.method === 'POST' && r.url.endsWith(`/poker/tables/${CODE}/join`),
      );
      expect(request.request.body).toEqual({ nickname: 'Ana' });
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush(TICKET);
      await settle();
      expect(joined).toEqual([TICKET]);
    });

    it('shows what the server says when the nickname is taken', async () => {
      const { type, submit, settle, q, joined } = await ready();
      type('nickname', 'Host');
      submit();
      http
        .expectOne((r) => r.method === 'POST')
        .flush(
          { code: 'nickname_taken', message: 'That nickname is already taken at this table.' },
          { status: 409, statusText: 'Conflict' },
        );
      await settle();
      expect(q('[data-field="problem"]')?.textContent).toBe(
        'That nickname is already taken at this table.',
      );
      expect(joined).toEqual([]);
      expect((q('[data-action="join"]') as HTMLButtonElement).disabled).toBe(false);
    });

    it('cannot join a table that is full or already playing', async () => {
      const view = setup({ code: CODE });
      http
        .expectOne((r) => r.method === 'GET')
        .flush({ ...INFO, phase: 'PLAYING', joinable: false });
      await view.settle();
      view.type('nickname', 'Ana');
      expect(view.q('[data-field="closed"]')?.textContent?.trim()).toBe(
        'This game has already started.',
      );
      expect((view.q('[data-action="join"]') as HTMLButtonElement).disabled).toBe(true);
    });

    it('says the table is full', async () => {
      const view = setup({ code: CODE });
      http.expectOne((r) => r.method === 'GET').flush({ ...INFO, seated: 3, joinable: false });
      await view.settle();
      expect(view.q('[data-field="closed"]')?.textContent?.trim()).toBe('This table is full.');
    });

    it('can go back to type another code', async () => {
      const { q, fixture } = await ready();
      (q('.secondary') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(q('[data-field="info"]')).toBeNull();
      expect((q('[data-field="code"]') as HTMLInputElement).disabled).toBe(false);
    });
  });

  describe('when logged in', () => {
    it('joins with the account, with no nickname to type', async () => {
      const { q, settle, joined, submit } = setup({ login: true, code: CODE });
      http.expectOne((r) => r.method === 'GET').flush(INFO);
      await settle();
      expect(q('[data-field="nickname"]')).toBeNull();
      expect(q('[data-action="join"]')?.textContent?.trim()).toBe('Join as maria');
      submit();
      const request = http.expectOne((r) => r.method === 'POST');
      expect(request.request.headers.get('Authorization')).toBe('Bearer tok');
      expect(request.request.body).toEqual({});
      request.flush(TICKET);
      await settle();
      expect(joined).toEqual([TICKET]);
    });

    it('may try to return to a seat in a game that already started', async () => {
      const { q, settle } = setup({ login: true, code: CODE });
      http
        .expectOne((r) => r.method === 'GET')
        .flush({ ...INFO, phase: 'PLAYING', joinable: false });
      await settle();
      expect((q('[data-action="join"]') as HTMLButtonElement).disabled).toBe(false);
    });
  });

  it('shows the server problem when the code is unknown', async () => {
    const { q, settle } = setup({ code: 'NOSUCHTABLE' });
    http
      .expectOne((r) => r.method === 'GET')
      .flush(
        { code: 'not_found', message: 'No table with that code.' },
        { status: 404, statusText: 'Not Found' },
      );
    await settle();
    expect(q('[data-field="problem"]')?.textContent).toBe('No table with that code.');
    expect(q('[data-field="info"]')).toBeNull();
  });

  it('says so when the server cannot be reached', async () => {
    const { q, settle } = setup({ code: CODE });
    http.expectOne((r) => r.method === 'GET').error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(q('[data-field="problem"]')?.textContent).toMatch(/Cannot reach the server/);
  });
});
