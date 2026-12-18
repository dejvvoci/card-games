import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { BOT_LEVELS, BotLevel } from '../../bots/types';
import { MAX_BOTS, PokerSetup, setupError } from '../../state/poker-session';
import { TERMS } from '../../state/poker-terms';

type NumberField = 'startingStack' | 'smallBlind' | 'bigBlind';

/** Ekrani i zgjedhjeve është jashtë tavolinës, ndaj niveli mbetet në gjuhën e faqes */
const LEVEL_LABEL: Record<BotLevel, string> = {
  easy: 'Lehtë',
  medium: 'Mesatar',
  hard: 'Vështirë',
};

const LEVEL_HINT: Record<BotLevel, string> = {
  easy: 'Luan thjesht, bën call shpesh dhe rrallë bluff-on.',
  medium: 'Llogarit shanset dhe i krahason me pot-in.',
  hard: 'Shikon pozicionin dhe mëson stilin tënd të lojës.',
};

/** Zgjedhjet para lojës: sa bot-e, niveli i tyre, çipat fillestare dhe blinds */
@Component({
  selector: 'app-poker-setup',
  standalone: true,
  template: `
    <div class="panel">
      <button type="button" class="back-btn" (click)="left.emit()">← Kthehu te lojërat</button>
      <p class="eyebrow">Poker · Texas Hold’em</p>
      <h2>Tavolinë e re</h2>

      @if (canResume()) {
        <button type="button" class="primary" data-action="resume" (click)="resumed.emit()">
          Vazhdo lojën
        </button>
      }

      <fieldset>
        <legend>Sa bot-e?</legend>
        <div class="options bots">
          @for (n of botChoices; track n) {
            <button
              type="button"
              class="chip"
              [class.on]="setup().bots === n"
              [attr.aria-pressed]="setup().bots === n"
              (click)="choose(n)"
            >
              {{ n }}
            </button>
          }
        </div>
      </fieldset>

      <fieldset>
        <legend>Niveli i bot-eve</legend>
        <div class="options levels">
          @for (level of levels; track level) {
            <button
              type="button"
              class="chip"
              [attr.data-level]="level"
              [class.on]="setup().level === level"
              [attr.aria-pressed]="setup().level === level"
              (click)="chooseLevel(level)"
            >
              {{ levelName[level] }}
            </button>
          }
        </div>
        <p class="hint">{{ levelHint[setup().level] }}</p>
      </fieldset>

      @for (field of fields; track field.key) {
        <label>
          {{ field.label }}
          <input
            type="number"
            inputmode="numeric"
            min="1"
            [attr.data-field]="field.key"
            [value]="setup()[field.key]"
            (input)="edit(field.key, $any($event.target).value)"
          />
        </label>
      }

      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      <button
        type="button"
        class="primary"
        data-action="start"
        [disabled]="!!error()"
        (click)="started.emit(setup())"
      >
        Nis lojën
      </button>
      <p class="note">Vetëm çipa virtualë — pa para reale, pa blerje.</p>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
      .panel {
        max-width: 380px;
        margin: 4vh auto 0;
        padding: 26px 24px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        background: var(--color-surface);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-soft-quinary);
      }
      .eyebrow {
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--color-quinary);
      }
      h2 {
        color: var(--color-quinary-deep);
      }
      button {
        cursor: pointer;
        touch-action: manipulation;
      }
      button:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .back-btn {
        align-self: flex-start;
        background: transparent;
        border: 0;
        padding: 6px 0;
        color: var(--color-text-muted);
        font-size: 13px;
      }
      fieldset {
        border: 0;
        margin: 0;
        padding: 0;
      }
      legend,
      label {
        font-size: 13px;
        font-weight: var(--weight-semibold);
        color: var(--color-text-muted);
      }
      legend {
        padding: 0 0 6px;
      }
      .hint {
        margin-top: 6px;
        font-size: 12px;
        color: var(--color-text-muted);
      }
      .options {
        display: flex;
        gap: 8px;
      }
      .chip {
        flex: 1;
        min-height: 42px;
        border-radius: var(--radius-pill);
        border: 1.5px solid var(--color-border-strong);
        background: var(--color-surface);
        color: var(--color-text);
        font-weight: var(--weight-semibold);
      }
      .chip.on {
        background: var(--color-quinary);
        border-color: var(--color-quinary);
        color: var(--color-text-on-quinary);
      }
      label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }
      input {
        width: 130px;
        min-height: 40px;
        padding: 6px 12px;
        font: inherit;
        font-size: 16px;
        color: var(--color-text);
        background: var(--color-surface-tint);
        border: 1.5px solid var(--color-border-strong);
        border-radius: var(--radius-sm);
      }
      .primary {
        min-height: 46px;
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--color-quinary);
        color: var(--color-text-on-quinary);
        font-size: 15px;
        font-weight: var(--weight-semibold);
      }
      .error {
        font-size: 13px;
        color: var(--color-quinary);
        font-weight: var(--weight-semibold);
      }
      .note {
        font-size: 12px;
        text-align: center;
        color: var(--color-text-muted);
      }
    `,
  ],
})
export class PokerSetupComponent {
  readonly initial = input.required<PokerSetup>();
  readonly canResume = input(false);
  readonly started = output<PokerSetup>();
  readonly resumed = output<void>();
  readonly left = output<void>();

  readonly botChoices = Array.from({ length: MAX_BOTS }, (_, i) => i + 1);
  readonly fields: { key: NumberField; label: string }[] = [
    { key: 'startingStack', label: `Starting ${TERMS.stack}` },
    { key: 'smallBlind', label: TERMS.smallBlind },
    { key: 'bigBlind', label: TERMS.bigBlind },
  ];

  readonly levels = BOT_LEVELS;
  readonly levelName = LEVEL_LABEL;
  readonly levelHint = LEVEL_HINT;

  readonly setup = linkedSignal<PokerSetup>(() => ({ ...this.initial() }));
  readonly error = computed(() => setupError(this.setup()));

  choose(bots: number): void {
    this.setup.update((s) => ({ ...s, bots }));
  }

  chooseLevel(level: BotLevel): void {
    this.setup.update((s) => ({ ...s, level }));
  }

  edit(field: NumberField, value: string): void {
    this.setup.update((s) => ({ ...s, [field]: Number(value) }));
  }
}
