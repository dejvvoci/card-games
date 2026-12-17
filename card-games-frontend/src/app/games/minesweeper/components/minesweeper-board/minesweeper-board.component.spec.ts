import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { boardWithMines } from '../../engine/board';
import { LEVEL_SIZE } from '../../engine/levels';
import { MinesweeperGame, newGame } from '../../state/minesweeper-game';
import { loadGame, loadZoom } from '../../state/minesweeper-storage';
import { MinesweeperBoardComponent } from './minesweeper-board.component';

const STATS = {
  beginner: { solved: 2, bestTimeMs: 65_000 },
  intermediate: { solved: 0, bestTimeMs: null },
  expert: { solved: 0, bestTimeMs: null },
};

/**
 * Falsifikon vetëm orën e lojës (setInterval, performance, Date). setTimeout dhe rAF mbeten të vërtetë,
 * se me to punon planifikuesi i Angular-it dhe `whenStable()`.
 */
const fakeClock = () =>
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });

/** Pas një përgjigjeje HTTP, premtimet zinxhir mbarojnë dhe pamja rifreskohet */
const later = async (fixture: ComponentFixture<unknown>) => {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
};

describe('MinesweeperBoardComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 't', username: 'ana' }));
    TestBed.configureTestingModule({
      imports: [MinesweeperBoardComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function create(): Promise<{
    fixture: ComponentFixture<MinesweeperBoardComponent>;
    component: MinesweeperBoardComponent;
    el: HTMLElement;
  }> {
    const fixture = TestBed.createComponent(MinesweeperBoardComponent);
    await fixture.whenStable();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement };
  }

  const cell = (el: HTMLElement, i: number) =>
    el.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)!;
  const text = (el: HTMLElement, selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const stats = () => http.match((r) => r.url.endsWith('/minesweeper/stats'));

  /** Lojë e gatshme (me mina të njohura) që hapet pa pritur klikimin e parë */
  async function playOn(
    component: MinesweeperBoardComponent,
    fixture: ComponentFixture<MinesweeperBoardComponent>,
    patch: Partial<MinesweeperGame> & { mines: number[]; rows?: number; cols?: number },
  ): Promise<void> {
    const { mines, rows = 9, cols = 9, ...rest } = patch;
    component.game.set({
      ...newGame('beginner', LEVEL_SIZE.beginner),
      ...rest,
      board: boardWithMines(rows, cols, mines),
    });
    component.choosing.set(false);
    await fixture.whenStable();
  }

  it('asks for the level first, with the size and mines of each', async () => {
    const { el } = await create();
    expect(el.querySelectorAll('[data-level]')).toHaveLength(4);
    expect(text(el, '[data-level="beginner"]')).toContain('9×9 · 10 mina');
    expect(text(el, '[data-level="expert"]')).toContain('30×16 · 99 mina');
  });

  it('shows the record on a level once the stats arrive, and works without them', async () => {
    const { fixture, el } = await create();
    stats().forEach((r) => r.flush(STATS));
    await later(fixture);
    expect(text(el, '[data-level="beginner"]')).toContain('rekordi 1:05');
    expect(text(el, '[data-level="intermediate"]')).not.toContain('rekordi');

    const second = TestBed.createComponent(MinesweeperBoardComponent);
    await second.whenStable();
    stats().forEach((r) => r.flush('gabim', { status: 500, statusText: 'Server Error' }));
    await later(second);
    expect(second.nativeElement.textContent).not.toContain('rekordi');
    expect(second.nativeElement.querySelectorAll('[data-level]')).toHaveLength(4);
  });

  it('draws an empty board with a mine counter and no time running', async () => {
    const { fixture, component, el } = await create();
    component.start('beginner', 1);
    await fixture.whenStable();

    expect(el.querySelectorAll('[role="gridcell"]')).toHaveLength(81);
    expect(text(el, '[data-role="mines"]')).toContain('10');
    expect(text(el, '[role="timer"]')).toContain('0:00');
    expect(text(el, '[data-action="restart"]')).toBe('🙂');
  });

  it('puts the mines down only on the first click, and starts the timer then', async () => {
    fakeClock();
    const { fixture, component, el } = await create();
    component.start('beginner', 5);
    await fixture.whenStable();
    expect(component.game()!.board.armed).toBe(false);

    vi.advanceTimersByTime(3000);
    expect(component.elapsedMs()).toBe(0);

    cell(el, 40).click();
    await fixture.whenStable();
    const { board } = component.game()!;
    expect(board.armed).toBe(true);
    expect(board.mine.filter(Boolean)).toHaveLength(10);
    expect(board.cells[40]).toBe('open');
    expect(board.mine[40]).toBe(false);

    vi.advanceTimersByTime(3000);
    await fixture.whenStable();
    expect(component.elapsedMs()).toBeGreaterThanOrEqual(2500);
    expect(component.elapsedMs()).toBeLessThanOrEqual(3500);
    expect(text(el, '[role="timer"]')).toMatch(/0:0[23]/);
  });

  it('flags on right click, counting the mines left and naming the cell', async () => {
    const { fixture, component, el } = await create();
    component.start('beginner', 1);
    await fixture.whenStable();

    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    cell(el, 0).dispatchEvent(event);
    await fixture.whenStable();

    expect(event.defaultPrevented).toBe(true);
    expect(text(el, '[data-role="mines"]')).toContain('9');
    expect(cell(el, 0).getAttribute('aria-label')).toBe(
      'Rreshti 1, kolona 1, e mbyllur, me flamur',
    );
    // flamuri s'e nis kohën dhe s'e vendos minat
    expect(component.game()!.board.armed).toBe(false);
    expect(el.querySelector('.sr-only[aria-live]')?.textContent).toContain('me flamur');

    cell(el, 0).click();
    expect(component.game()!.board.armed).toBe(false);
  });

  it('flags a tap in flag mode, and turns the counter negative past the mine count', async () => {
    const { fixture, component, el } = await create();
    component.start('beginner', 1);
    await fixture.whenStable();

    const toggle = el.querySelector<HTMLButtonElement>('[data-action="flag-mode"]')!;
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    for (let i = 0; i < 11; i++) cell(el, i).click();
    await fixture.whenStable();
    expect(component.game()!.board.armed).toBe(false);
    expect(text(el, '[data-role="mines"]')).toContain('-1');

    toggle.click();
    cell(el, 40).click();
    await fixture.whenStable();
    expect(component.game()!.board.cells[40]).toBe('open');
  });

  it('can mark a cell with ? once the setting is on, and not before', async () => {
    const { fixture, component, el } = await create();
    component.start('beginner', 1);
    await fixture.whenStable();
    const rightClick = () => {
      cell(el, 3).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      return component.game()!.board.cells[3];
    };

    expect(el.querySelector<HTMLInputElement>('.setting input')!.checked).toBe(false);
    expect([rightClick(), rightClick()]).toEqual(['flag', 'closed']);

    el.querySelector<HTMLInputElement>('.setting input')!.click();
    await fixture.whenStable();
    expect([rightClick(), rightClick(), rightClick()]).toEqual(['flag', 'question', 'closed']);
    expect(localStorage.getItem('card-games-settings:minesweeper-question')).toBe('true');
  });

  it('restarts with F2 and with one click on the face', async () => {
    const { fixture, component, el } = await create();
    component.start('intermediate', 4);
    await fixture.whenStable();
    cell(el, 100).click();
    const played = component.game()!;
    expect(played.board.armed).toBe(true);

    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    const second = component.game()!;
    expect(second.id).not.toBe(played.id);
    expect(second.level).toBe('intermediate');
    expect(second.board.armed).toBe(false);
    expect(second.board.rows).toBe(16);
    expect(component.elapsedMs()).toBe(0);

    cell(el, 100).click();
    el.querySelector<HTMLButtonElement>('[data-action="restart"]')!.click();
    await fixture.whenStable();
    expect(component.game()!.board.armed).toBe(false);
    expect(component.game()!.id).not.toBe(second.id);
  });

  it('ignores F2 while choosing the level', async () => {
    const { component } = await create();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(component.game()).toBeNull();
  });

  describe('winning', () => {
    it('opens the area, shows the win and sends the time of a ranked level', async () => {
      const { fixture, component, el } = await create();
      stats().forEach((r) => r.flush(STATS));
      await playOn(component, fixture, { mines: [0] });

      cell(el, 80).click();
      await fixture.whenStable();

      expect(component.status()).toBe('won');
      expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Urime');
      expect(component.game()!.board.cells[0]).toBe('flag');
      expect(text(el, '[data-role="mines"]')).toContain('0');
      expect(text(el, '[data-action="restart"]')).toBe('😎');

      const request = http.expectOne((r) => r.url.endsWith('/minesweeper/results'));
      expect(request.request.body).toMatchObject({ level: 'beginner' });
      expect(request.request.body.timeMs).toBeGreaterThanOrEqual(1);
      expect(request.request.body).toHaveProperty('clientId');
      request.flush({});
      await later(fixture);
      expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Rekord i ri');
      expect(el.querySelector('[role="dialog"]')?.textContent).not.toContain(
        'u ruajt në këtë pajisje',
      );
      stats().forEach((r) => r.flush(STATS));
    });

    it('warns when the result could only be kept on this device', async () => {
      const { fixture, component, el } = await create();
      await playOn(component, fixture, { mines: [0] });
      cell(el, 80).click();
      await fixture.whenStable();

      http
        .expectOne((r) => r.url.endsWith('/minesweeper/results'))
        .flush('gabim', { status: 500, statusText: 'Server Error' });
      await later(fixture);
      expect(el.querySelector('[role="dialog"]')?.textContent).toContain('u ruajt në këtë pajisje');
    });

    it('sends nothing for a custom board', async () => {
      const { fixture, component, el } = await create();
      await playOn(component, fixture, { level: 'custom', mines: [0], rows: 5, cols: 5 });
      cell(el, 24).click();
      await fixture.whenStable();

      expect(component.status()).toBe('won');
      expect(el.querySelector('[role="dialog"]')).not.toBeNull();
      http.expectNone((r) => r.url.endsWith('/minesweeper/results'));
    });

    it('stops the clock and offers a new game from the win window', async () => {
      fakeClock();
      const { fixture, component, el } = await create();
      await playOn(component, fixture, { mines: [0] });
      cell(el, 80).click();
      await fixture.whenStable();
      const stopped = component.elapsedMs();
      vi.advanceTimersByTime(5000);
      expect(component.elapsedMs()).toBe(stopped);

      el.querySelector<HTMLButtonElement>('[role="dialog"] .primary')!.click();
      await fixture.whenStable();
      expect(component.status()).toBe('ready');
      expect(el.querySelector('[role="dialog"]')).toBeNull();
    });
  });

  describe('losing', () => {
    it('shows every mine, marks the stepped one and the wrong flags, and stops the clock', async () => {
      fakeClock();
      const { fixture, component, el } = await create();
      await playOn(component, fixture, { mines: [0, 1, 80] });
      // flamujt vihen para se hapja e (4,4) të çelë gjithë tabelën: 1 është minë, 20 jo
      const rightClick = (i: number) =>
        cell(el, i).dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
        );
      rightClick(20);
      rightClick(1);
      cell(el, 40).click();
      expect(component.status()).toBe('playing');
      vi.advanceTimersByTime(1000);
      cell(el, 0).click();
      await fixture.whenStable();

      expect(component.status()).toBe('lost');
      expect(cell(el, 0).dataset['kind']).toBe('exploded');
      expect(cell(el, 80).dataset['kind']).toBe('mine');
      expect(cell(el, 1).dataset['kind']).toBe('flag');
      expect(cell(el, 20).dataset['kind']).toBe('wrong');
      expect(text(el, '[data-action="restart"]')).toBe('😵');
      expect(el.querySelector('.banner')?.textContent).toContain('Shkele një minë');

      const stopped = component.elapsedMs();
      vi.advanceTimersByTime(5000);
      expect(component.elapsedMs()).toBe(stopped);
      http.expectNone((r) => r.url.endsWith('/minesweeper/results'));

      el.querySelector<HTMLButtonElement>('.banner .primary')!.click();
      await fixture.whenStable();
      expect(component.status()).toBe('ready');
      expect(el.querySelector('.banner')).toBeNull();
    });
  });

  describe('custom board', () => {
    const fill = (el: HTMLElement, name: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('checks the numbers before it allows the game to start', async () => {
      const { fixture, component, el } = await create();
      el.querySelector<HTMLButtonElement>('[data-level="custom"]')!.click();
      await fixture.whenStable();
      const submit = el.querySelector<HTMLButtonElement>('form button[type="submit"]')!;
      expect(submit.disabled).toBe(false);

      fill(el, 'rows', '5');
      fill(el, 'cols', '5');
      fill(el, 'mines', '16');
      await fixture.whenStable();
      expect(submit.disabled).toBe(true);
      expect(el.querySelector('form .warning')?.textContent).toContain('1 deri në 15');

      fill(el, 'mines', '');
      await fixture.whenStable();
      expect(submit.disabled).toBe(true);
      fill(el, 'rows', '3');
      await fixture.whenStable();
      expect(el.querySelector('form .warning')?.textContent).toContain('nga 5 deri në 40');

      fill(el, 'rows', '6');
      fill(el, 'cols', '7');
      fill(el, 'mines', '12');
      await fixture.whenStable();
      expect(submit.disabled).toBe(false);
      expect(el.querySelector('form .warning')).toBeNull();

      submit.click();
      await fixture.whenStable();
      expect(component.game()).toMatchObject({ level: 'custom' });
      expect(component.game()!.board).toMatchObject({ rows: 6, cols: 7, mines: 12 });
      expect(el.querySelectorAll('[role="gridcell"]')).toHaveLength(42);
      expect(text(el, '.level-name')).toBe('Custom · 7×6');
    });

    it('does not start with impossible numbers even if submitted', async () => {
      const { fixture, component, el } = await create();
      el.querySelector<HTMLButtonElement>('[data-level="custom"]')!.click();
      await fixture.whenStable();
      fill(el, 'mines', '500');
      component.startCustom();
      expect(component.game()).toBeNull();
    });
  });

  describe('expert on a narrow portrait phone', () => {
    const stubMedia = (matches: boolean) =>
      vi.stubGlobal('matchMedia', () => ({
        matches,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));

    it('is turned to 16 columns by 30 rows, with the same game inside', async () => {
      stubMedia(true);
      const { fixture, component, el } = await create();
      component.start('expert', 3);
      await fixture.whenStable();

      expect(el.querySelectorAll('[role="row"]')).toHaveLength(30);
      expect(el.querySelectorAll('[role="row"]:first-child [role="gridcell"]')).toHaveLength(16);
      expect(component.game()!.board).toMatchObject({ rows: 16, cols: 30, mines: 99 });
      expect(text(el, '.level-name')).toBe('Ekspert · 30×16');
    });

    it('keeps its natural 30 columns by 16 rows otherwise', async () => {
      stubMedia(false);
      const { fixture, component, el } = await create();
      component.start('expert', 3);
      await fixture.whenStable();
      expect(el.querySelectorAll('[role="row"]')).toHaveLength(16);
      expect(el.querySelectorAll('[role="gridcell"]')).toHaveLength(480);
    });
  });

  it('lets the cells be zoomed and remembers it', async () => {
    const { fixture, component, el } = await create();
    component.start('beginner', 1);
    await fixture.whenStable();
    const grid = () => el.querySelector<HTMLElement>('.grid')!;
    const zoomIn = el.querySelector<HTMLButtonElement>('[data-action="zoom-in"]')!;
    const zoomOut = el.querySelector<HTMLButtonElement>('[data-action="zoom-out"]')!;

    expect(zoomOut.disabled).toBe(true);
    expect(grid().style.getPropertyValue('--zoom')).toBe('1');
    zoomIn.click();
    await fixture.whenStable();
    expect(grid().style.getPropertyValue('--zoom')).toBe('1.25');
    expect(el.querySelector('.zoom')?.textContent).toBe('125%');
    expect(loadZoom()).toBe(1.25);

    zoomIn.click();
    zoomIn.click();
    await fixture.whenStable();
    expect(zoomIn.disabled).toBe(true);
    zoomOut.click();
    await fixture.whenStable();
    expect(zoomIn.disabled).toBe(false);
  });

  describe('saved game', () => {
    it('is restored after a reload with its time, flags and open cells', async () => {
      fakeClock();
      const first = await create();
      first.component.start('beginner', 8);
      await first.fixture.whenStable();
      first.el.querySelector<HTMLElement>('[data-index="40"]')!.click();
      cell(first.el, 0).dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
      );
      vi.advanceTimersByTime(4000);
      first.fixture.destroy();

      const saved = loadGame('ana')!;
      expect(saved.elapsedMs).toBeGreaterThanOrEqual(3500);

      const again = await create();
      expect(again.component.choosing()).toBe(false);
      expect(again.component.game()!.board).toEqual(saved.board);
      expect(again.component.elapsedMs()).toBe(saved.elapsedMs);
      expect(cell(again.el, 0).getAttribute('aria-label')).toContain('me flamur');
      expect(cell(again.el, 40).dataset['kind']).not.toBe('closed');
    });

    it('goes back to the level choice when the saved game was already finished', async () => {
      const first = await create();
      await playOn(first.component, first.fixture, { mines: [0] });
      cell(first.el, 0).click();
      await first.fixture.whenStable();
      first.fixture.destroy();

      const again = await create();
      expect(again.component.choosing()).toBe(true);
      expect(again.el.querySelector('[data-action="resume"]')).toBeNull();
    });

    it('offers to continue a game in progress from the level choice', async () => {
      const first = await create();
      first.component.start('intermediate', 2);
      await first.fixture.whenStable();
      cell(first.el, 100).click();
      first.component.openLevels();
      await first.fixture.whenStable();
      expect(text(first.el, '[data-action="resume"]')).toContain('Vazhdo lojën (Mesatar');

      first.el.querySelector<HTMLButtonElement>('[data-action="resume"]')!.click();
      await first.fixture.whenStable();
      expect(first.component.choosing()).toBe(false);
    });
  });
});
