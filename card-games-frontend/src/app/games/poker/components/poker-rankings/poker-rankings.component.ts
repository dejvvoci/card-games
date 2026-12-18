import { Component, ElementRef, effect, output, viewChild } from '@angular/core';
import { RANKINGS_TEXT, RANKING_ROWS, TABLE_TEXT, TERMS } from '../../state/poker-terms';
import { PokerCardComponent } from '../poker-card/poker-card.component';

/** Paneli "Hand Rankings": 10 kategoritë nga më e forta, me shembull letrash, plus kicker dhe split pot */
@Component({
  selector: 'app-poker-rankings',
  standalone: true,
  imports: [PokerCardComponent],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <div
      class="dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rankings-title"
      (keydown.tab)="$event.preventDefault()"
    >
      <header>
        <h2 id="rankings-title">{{ text.title }}</h2>
        <button
          #close
          type="button"
          class="close"
          [attr.aria-label]="table.close"
          (click)="closed.emit()"
        >
          ✕
        </button>
      </header>
      <p class="intro">{{ text.intro }}</p>

      <ol class="rows">
        @for (row of rows; track row.name; let i = $index) {
          <li>
            <span class="rank" aria-hidden="true">{{ i + 1 }}</span>
            <p class="name">
              <strong>{{ row.name }}</strong>
              <span>{{ row.summary }}</span>
            </p>
            <div class="cards" role="group" [attr.aria-label]="row.name">
              @for (card of row.example; track $index; let c = $index) {
                <app-poker-card [card]="card" [dimmed]="c >= row.made" />
              }
            </div>
          </li>
        }
      </ol>

      <section>
        <h3>{{ terms.kicker }}</h3>
        <p>{{ text.kicker }}</p>
      </section>
      <section>
        <h3>{{ terms.splitPot }}</h3>
        <p>{{ text.splitPot }}</p>
      </section>
    </div>
  `,
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: 50;
        display: grid;
        place-items: center;
        padding: 12px;
      }
      .backdrop {
        position: absolute;
        inset: 0;
        background: rgba(20, 16, 12, 0.55);
      }
      .dialog {
        position: relative;
        width: 100%;
        max-width: 460px;
        max-height: 100%;
        overflow-y: auto;
        box-sizing: border-box;
        padding: 16px 16px 20px;
        background: var(--color-surface);
        color: var(--color-text);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-soft-quinary);
      }
      header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      h2 {
        margin: 0;
        font-size: 20px;
        color: var(--color-quinary-deep);
      }
      h3 {
        margin: 0 0 2px;
        font-size: 14px;
        color: var(--color-quinary-deep);
      }
      .close {
        width: 36px;
        height: 36px;
        border: 1.5px solid var(--color-border-strong);
        border-radius: 50%;
        background: var(--color-surface);
        color: var(--color-text);
        font-size: 14px;
        cursor: pointer;
      }
      .intro,
      section p {
        margin: 4px 0 0;
        font-size: 12px;
        color: var(--color-text-muted);
      }
      .rows {
        margin: 10px 0 12px;
        padding: 0;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      li {
        display: grid;
        grid-template-columns: 22px 1fr;
        gap: 3px 8px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--color-border);
      }
      .rank {
        grid-row: 1 / span 2;
        font-size: 13px;
        font-weight: var(--weight-semibold);
        color: var(--color-quinary);
      }
      .name {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        column-gap: 8px;
        font-size: 12px;
        color: var(--color-text-muted);
      }
      .name strong {
        font-size: 13px;
        color: var(--color-text);
      }
      .cards {
        grid-column: 2;
        display: flex;
        gap: 4px;
      }
      .cards app-poker-card {
        width: 36px;
        animation: none;
      }
      section {
        margin-top: 8px;
      }
    `,
  ],
})
export class PokerRankingsComponent {
  readonly closed = output<void>();

  readonly rows = RANKING_ROWS;
  readonly text = RANKINGS_TEXT;
  readonly terms = TERMS;
  readonly table = TABLE_TEXT;

  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('close');

  constructor() {
    // tastiera: fokusi hyn te paneli, dhe Tab s'del jashtë tij (ka vetëm butonin e mbylljes)
    effect(() => this.closeButton()?.nativeElement.focus({ preventScroll: true }));
  }
}
