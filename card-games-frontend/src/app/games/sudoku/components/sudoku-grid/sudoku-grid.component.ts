import { Component, ElementRef, effect, inject, input, output } from '@angular/core';

export interface CellView {
  index: number;
  value: number;
  notes: number[];
  given: boolean;
  selected: boolean;
  /** Në të njëjtin rresht, kolonë ose kuti me qelizën e zgjedhur */
  related: boolean;
  sameNumber: boolean;
  conflict: boolean;
  label: string;
}

@Component({
  selector: 'app-sudoku-grid',
  standalone: true,
  templateUrl: './sudoku-grid.component.html',
  styleUrls: ['./sudoku-grid.component.css'],
})
export class SudokuGridComponent {
  readonly rows = input.required<CellView[][]>();
  /** Qeliza që merr fokusin e tastierës (roving tabindex) */
  readonly focusIndex = input.required<number>();
  readonly picked = output<number>();

  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // Kur fokusi është brenda rrjetës, ai ndjek qelizën e zgjedhur (shigjetat)
    effect(() => {
      const index = this.focusIndex();
      const root = this.host.nativeElement;
      if (!root.contains(document.activeElement)) return;
      root.querySelector<HTMLElement>(`[data-index="${index}"]`)?.focus();
    });
  }
}
