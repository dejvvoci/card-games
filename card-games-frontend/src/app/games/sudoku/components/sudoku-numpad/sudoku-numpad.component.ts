import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-sudoku-numpad',
  standalone: true,
  template: `
    <div class="numpad" role="group" aria-label="Numrat">
      @for (n of digits; track n) {
        <button
          type="button"
          [class.note]="notesMode()"
          [attr.aria-label]="(notesMode() ? 'Shënim ' : 'Vendos ') + n"
          (click)="digit.emit(n)"
        >
          {{ n }}
        </button>
      }
      <button type="button" aria-label="Fshi qelizën" (click)="erase.emit()">⌫</button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
      .numpad {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 6px;
      }
      button {
        min-height: 46px;
        border: 1.5px solid var(--color-border-strong);
        border-radius: var(--radius-sm);
        background: var(--color-surface);
        color: var(--color-quaternary-deep);
        font-family: var(--font-body);
        font-size: 21px;
        font-weight: var(--weight-semibold);
        cursor: pointer;
        touch-action: manipulation;
      }
      button.note {
        border-style: dashed;
        font-weight: var(--weight-regular);
        font-size: 16px;
      }
      button:active {
        background: var(--color-quaternary-soft);
      }
    `,
  ],
})
export class SudokuNumpadComponent {
  readonly notesMode = input(false);
  readonly digit = output<number>();
  readonly erase = output<void>();
  readonly digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
}
