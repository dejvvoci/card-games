import { TestBed } from '@angular/core/testing';
import { CODE, THREE, member, snapshot } from './online-fixtures';
import { Snapshot } from './online-types';
import { PokerLobbyComponent } from './poker-lobby.component';

const ALBANIAN = /\b(tavolin|lojtar|ulës|gati|nis|kodi|ftes|dhoma|pritje)/i;

describe('PokerLobbyComponent', () => {
  function render(snap: Snapshot) {
    const fixture = TestBed.createComponent(PokerLobbyComponent);
    fixture.componentRef.setInput('snapshot', snap);
    fixture.componentRef.setInput('link', `https://games.example/poker?room=${CODE}`);
    fixture.componentRef.setInput('connection', 'connected');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const events = { ready: [] as boolean[], moved: [] as number[], started: 0, left: 0, retry: 0 };
    const c = fixture.componentInstance;
    c.ready.subscribe((v) => events.ready.push(v));
    c.moved.subscribe((v) => events.moved.push(v));
    c.started.subscribe(() => events.started++);
    c.left.subscribe(() => events.left++);
    c.retry.subscribe(() => events.retry++);
    const click = (selector: string) => {
      el.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    const text = (selector: string) =>
      el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
    return { fixture, el, events, click, text };
  }

  const readyAll = THREE.map((p) => ({ ...p, ready: true }));
  const asGuest = (players = THREE) =>
    snapshot({ players, table: { ...snapshot().table, youId: 'u2' } });

  it('shows the table code, the invite link, the connection and who sits where', () => {
    const { el, text } = render(snapshot({ players: THREE.slice(0, 2) }));
    expect(text('[data-field="code"]')).toBe(CODE);
    expect(el.querySelector<HTMLInputElement>('[data-field="link"]')!.value).toBe(
      `https://games.example/poker?room=${CODE}`,
    );
    expect(el.querySelector('app-poker-connection')?.textContent).toContain('Connected');
    const seats = [...el.querySelectorAll('.seat')].map((s) =>
      [...s.querySelectorAll('.nick, .tag, .empty, .sit')].map((n) => n.textContent?.trim()),
    );
    expect(seats[0]).toEqual(['Host (you)', 'Host', 'Ready']);
    expect(seats[1]).toEqual(['Ana', 'Not ready']);
    expect(seats[2]).toEqual(['Empty seat', 'Sit here']);
  });

  it('shows the settings of the table', () => {
    const { el } = render(snapshot());
    const rows = [...el.querySelectorAll('.settings div')].map(
      (d) => `${d.querySelector('dt')?.textContent}: ${d.querySelector('dd')?.textContent}`,
    );
    expect(rows).toEqual([
      'Starting Stack: 1,000',
      'Blinds: 5 / 10',
      'Players (max): 3',
      'Turn timer: 30s',
      'Time Bank: 60s',
      'Blinds Up: Never',
    ]);
  });

  it('marks a player who is not connected', () => {
    const players = [THREE[0], member('u2', 'Ana', 1, { connected: false })];
    const { text } = render(snapshot({ players }));
    expect(text('[data-slot="1"]')).toContain('Offline');
  });

  describe('as the host', () => {
    it('cannot start alone and says why', () => {
      const { text, el } = render(snapshot({ players: [THREE[0]] }));
      expect(text('[data-field="blocker"]')).toBe('At least 2 players are needed to start.');
      expect(el.querySelector<HTMLButtonElement>('[data-action="start"]')!.disabled).toBe(true);
    });

    it('waits for the others to be ready', () => {
      const { text, el } = render(snapshot());
      expect(text('[data-field="blocker"]')).toBe('Everyone has to be connected and ready.');
      expect(text('[data-field="readycount"]')).toBe('1 of 3 ready');
      expect(el.querySelector<HTMLButtonElement>('[data-action="start"]')!.disabled).toBe(true);
    });

    it('starts the game once everyone is ready', () => {
      const { el, events, click, text } = render(snapshot({ players: readyAll }));
      expect(el.querySelector('[data-field="blocker"]')).toBeNull();
      expect(text('[data-field="readycount"]')).toBe('3 of 3 ready');
      click('[data-action="start"]');
      expect(events.started).toBe(1);
      expect(el.querySelector<HTMLButtonElement>('[data-action="start"]')!.disabled).toBe(true);
    });

    it('has no Ready button', () => {
      expect(render(snapshot()).el.querySelector('[data-action="ready"]')).toBeNull();
    });
  });

  describe('as a guest', () => {
    it('toggles Ready and sees that the host starts the game', () => {
      const { el, events, click, text } = render(asGuest());
      expect(el.querySelector('[data-action="start"]')).toBeNull();
      expect(text('[data-action="ready"]')).toBe('I’m Ready');
      expect(text('.note:last-of-type')).toBe('Waiting for the host to start the game…');
      click('[data-action="ready"]');
      expect(events.ready).toEqual([true]);
    });

    it('can say Not Ready again', () => {
      const players = THREE.map((p) => (p.id === 'u2' ? { ...p, ready: true } : p));
      const { events, click, text } = render(asGuest(players));
      expect(text('[data-action="ready"]')).toBe('Not Ready');
      click('[data-action="ready"]');
      expect(events.ready).toEqual([false]);
    });

    it('highlights my own seat', () => {
      const { el } = render(asGuest());
      expect(el.querySelector('.seat.mine')?.textContent).toContain('Ana (you)');
    });
  });

  it('lets me move to an empty seat', () => {
    const { events, click } = render(asGuest(THREE.slice(0, 2)));
    click('[data-action="sit"]');
    expect(events.moved).toEqual([2]);
  });

  it('asks before leaving, and Stay keeps me at the table', () => {
    const { el, events, click } = render(snapshot());
    click('[data-action="leave"]');
    expect(el.querySelector('[role="alertdialog"]')?.textContent).toContain('Leave this table?');
    expect(events.left).toBe(0);
    click('.confirm .secondary');
    expect(el.querySelector('[role="alertdialog"]')).toBeNull();
    click('[data-action="leave"]');
    click('[data-action="confirm-leave"]');
    expect(events.left).toBe(1);
  });

  describe('Copy Invite Link', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('copies the link and says so', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { fixture, el, text } = render(snapshot());
      el.querySelector<HTMLButtonElement>('[data-action="copy"]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(writeText).toHaveBeenCalledWith(`https://games.example/poker?room=${CODE}`);
      expect(text('.note[role="status"]')).toBe('Link copied');
    });

    it('explains how to copy by hand when the browser refuses', async () => {
      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) },
      });
      const { fixture, el, text } = render(snapshot());
      el.querySelector<HTMLButtonElement>('[data-action="copy"]')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(text('.note[role="status"]')).toMatch(/Select it and copy it by hand/);
    });
  });

  it('is written in English', () => {
    const { el } = render(snapshot());
    expect(el.textContent).not.toMatch(ALBANIAN);
  });
});
