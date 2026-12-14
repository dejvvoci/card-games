import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { loadGame } from '../../state/sudoku-storage';
import { SudokuBoardComponent } from './sudoku-board.component';

describe('SudokuBoardComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 't', username: 'ana' }));
    TestBed.configureTestingModule({
      imports: [SudokuBoardComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('plays a whole game to victory with the numpad and the keyboard', async () => {
    const fixture = TestBed.createComponent(SudokuBoardComponent);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('[data-level="easy"]')!.click();
    await fixture.whenStable();
    expect(el.querySelectorAll('[role="gridcell"]').length).toBe(81);

    const { values, solution } = fixture.componentInstance.game()!;
    const empty = values.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    const numpad = el.querySelectorAll<HTMLButtonElement>('app-sudoku-numpad button');

    empty.forEach((i, n) => {
      el.querySelector<HTMLButtonElement>(`[data-index="${i}"]`)!.click();
      if (n === 0) numpad[solution[i] - 1].click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: String(solution[i]) }));
    });
    await fixture.whenStable();

    expect(el.querySelector('[role="dialog"]')?.textContent).toContain('Urime');
    const request = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/sudoku/results'));
    expect(request.request.body).toMatchObject({ difficulty: 'easy', hints: 0, mistakes: 0 });
    request.flush({});
  });

  it('hides the grid while paused and restores progress after a reload', async () => {
    const fixture = TestBed.createComponent(SudokuBoardComponent);
    const component = fixture.componentInstance;
    component.start('easy', 7);
    const i = component.game()!.values.indexOf(0);
    const answer = component.game()!.solution[i];
    component.select(i);
    component.enter(answer);
    component.togglePause();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('app-sudoku-grid').classList).toContain('concealed');
    expect(loadGame('ana')!.values[i]).toBe(answer);

    fixture.destroy();
    const again = TestBed.createComponent(SudokuBoardComponent).componentInstance;
    expect(again.choosing()).toBe(false);
    expect(again.game()!.values[i]).toBe(answer);
  });
});
