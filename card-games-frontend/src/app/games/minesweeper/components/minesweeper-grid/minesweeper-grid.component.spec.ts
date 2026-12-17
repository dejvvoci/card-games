import { TestBed } from '@angular/core/testing';
import { boardWithMines, reveal } from '../../engine/board';
import { buildRows } from './cell-view';
import { LONG_PRESS_MS, MinesweeperGridComponent } from './minesweeper-grid.component';

const BOARD = boardWithMines(3, 3, [0]);

function setup(board = BOARD) {
  const fixture = TestBed.createComponent(MinesweeperGridComponent);
  fixture.componentRef.setInput('rows', buildRows(board, false));
  fixture.detectChanges();
  const pressed: number[] = [];
  const flagged: number[] = [];
  fixture.componentInstance.pressed.subscribe((i) => pressed.push(i));
  fixture.componentInstance.flagged.subscribe((i) => flagged.push(i));
  const el = fixture.nativeElement as HTMLElement;
  const cell = (i: number) => el.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)!;
  return { fixture, el, cell, pressed, flagged };
}

function pointer(type: string, target: Element, pointerType: string, x = 0, y = 0): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  target.dispatchEvent(event);
}

const key = (target: Element, name: string) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
  );

describe('MinesweeperGridComponent', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (navigator as { vibrate?: unknown }).vibrate;
  });

  it('is a grid of labelled cells with a single tab stop', () => {
    const { el, cell } = setup();
    expect(el.querySelector('[role="grid"]')).not.toBeNull();
    expect(el.querySelectorAll('[role="row"]')).toHaveLength(3);
    expect(el.querySelectorAll('[role="gridcell"]')).toHaveLength(9);
    expect(cell(4).getAttribute('aria-label')).toBe('Rreshti 2, kolona 2, e mbyllur');
    expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it('reports a click on the cell, with its logical index', () => {
    const { cell, pressed, flagged } = setup();
    cell(5).click();
    expect(pressed).toEqual([5]);
    expect(flagged).toEqual([]);
  });

  it('flags on right click and never lets the browser menu appear', () => {
    const { cell, pressed, flagged } = setup();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    cell(7).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(flagged).toEqual([7]);
    expect(pressed).toEqual([]);
  });

  describe('long press on touch screens', () => {
    it('flags after the long press, with a short vibration, and swallows the click that follows', () => {
      vi.useFakeTimers();
      const vibrate = vi.fn();
      Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
      const { cell, pressed, flagged } = setup();

      pointer('pointerdown', cell(3), 'touch', 10, 10);
      vi.advanceTimersByTime(LONG_PRESS_MS - 1);
      expect(flagged).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(flagged).toEqual([3]);
      expect(vibrate).toHaveBeenCalledTimes(1);

      // gishti lëshohet: shfletuesi dërgon "click" dhe "contextmenu", asnjëra s'duhet të ndryshojë gjë
      pointer('pointerup', cell(3), 'touch');
      cell(3).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      cell(3).click();
      expect(pressed).toEqual([]);
      expect(flagged).toEqual([3]);

      // prekja tjetër e shkurtër hap normalisht
      pointer('pointerdown', cell(4), 'touch');
      pointer('pointerup', cell(4), 'touch');
      cell(4).click();
      expect(pressed).toEqual([4]);
    });

    it('treats a quick tap as an open, not a flag', () => {
      vi.useFakeTimers();
      const { cell, pressed, flagged } = setup();
      pointer('pointerdown', cell(2), 'touch');
      vi.advanceTimersByTime(120);
      pointer('pointerup', cell(2), 'touch');
      cell(2).click();
      vi.advanceTimersByTime(1000);
      expect(pressed).toEqual([2]);
      expect(flagged).toEqual([]);
    });

    it('gives up when the finger moves, because that is scrolling', () => {
      vi.useFakeTimers();
      const { cell, pressed, flagged } = setup();
      pointer('pointerdown', cell(2), 'touch', 100, 100);
      pointer('pointermove', cell(2), 'touch', 100, 130);
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
      expect(flagged).toEqual([]);

      pointer('pointercancel', cell(2), 'touch');
      cell(2).click();
      expect(pressed).toEqual([2]);
    });

    it('allows a tiny wobble of the finger', () => {
      vi.useFakeTimers();
      const { cell, flagged } = setup();
      pointer('pointerdown', cell(2), 'touch', 100, 100);
      pointer('pointermove', cell(2), 'touch', 103, 102);
      vi.advanceTimersByTime(LONG_PRESS_MS);
      expect(flagged).toEqual([2]);
    });

    it('does not start a long press for the mouse', () => {
      vi.useFakeTimers();
      const { cell, flagged } = setup();
      pointer('pointerdown', cell(2), 'mouse');
      vi.advanceTimersByTime(LONG_PRESS_MS * 3);
      expect(flagged).toEqual([]);
    });
  });

  describe('keyboard', () => {
    it('moves with the arrows, never off the board, and keeps one tab stop', () => {
      const { fixture, el, cell } = setup();
      cell(0).focus();
      key(cell(0), 'ArrowLeft');
      key(cell(0), 'ArrowUp');
      expect(document.activeElement).toBe(cell(0));

      key(cell(0), 'ArrowRight');
      expect(document.activeElement).toBe(cell(1));
      key(cell(1), 'ArrowDown');
      expect(document.activeElement).toBe(cell(4));
      key(cell(4), 'ArrowDown');
      key(cell(7), 'ArrowDown');
      expect(document.activeElement).toBe(cell(7));

      fixture.detectChanges();
      expect(el.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
      expect(cell(7).tabIndex).toBe(0);
    });

    it('flags with F, in either case, and leaves other keys alone', () => {
      const { cell, flagged, pressed } = setup();
      cell(4).focus();
      key(cell(4), 'f');
      key(cell(4), 'F');
      key(cell(4), 'x');
      expect(flagged).toEqual([4, 4]);
      expect(pressed).toEqual([]);
    });

    it('opens with Enter and Space through the native button click', () => {
      // të dyja tastet bëjnë "click" mbi <button>; këtu kontrollojmë që kjo rrugë mbërrin te dëgjuesi
      const { cell, pressed } = setup();
      expect(cell(4).tagName).toBe('BUTTON');
      cell(4).click();
      expect(pressed).toEqual([4]);
    });
  });

  it('updates cells in place instead of rebuilding them', () => {
    const { fixture, el, cell } = setup();
    const before = Array.from(el.querySelectorAll('button'));
    fixture.componentRef.setInput('rows', buildRows(reveal(BOARD, 2, 2), false));
    fixture.detectChanges();

    expect(Array.from(el.querySelectorAll('button'))).toEqual(before);
    expect(cell(8).dataset['kind']).toBe('empty');
    expect(cell(4).dataset['kind']).toBe('number');
    expect(cell(4).textContent?.trim()).toBe('1');
  });

  it('shows flags, mines and wrong flags as icons, not only by colour', () => {
    const lost = reveal(boardWithMines(3, 3, [0, 8]), 0, 0);
    const { el } = setup(lost);
    expect(el.querySelectorAll('[data-kind="exploded"] svg')).toHaveLength(1);
    expect(el.querySelectorAll('[data-kind="mine"] svg')).toHaveLength(1);
  });
});
