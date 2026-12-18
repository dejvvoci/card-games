import { Component, computed, input, output, signal } from '@angular/core';
import { TERMS } from '../state/poker-terms';
import { ONLINE_TEXT } from './online-text';
import { DEFAULT_SETTINGS, TableSettings } from './online-types';
import { settingsError } from './online-view';

type NumberField = Exclude<keyof TableSettings, 'maxPlayers'>;

const PLAYER_CHOICES = [2, 3, 4, 5, 6];

/** "Create Table": cilësimet e tavolinës private; serveri i vlerëson prapë çdo numër */
@Component({
  selector: 'app-poker-create',
  standalone: true,
  template: `
    <form class="panel" (submit)="submit($event)" novalidate>
      <button type="button" class="back-btn" (click)="left.emit()">← {{ text.back }}</button>
      <p class="eyebrow">{{ text.playWithFriends }}</p>
      <h2>{{ text.createTable }}</h2>

      <fieldset>
        <legend>{{ text.maxPlayers }}</legend>
        <div class="options">
          @for (n of playerChoices; track n) {
            <button
              type="button"
              class="chip"
              [class.on]="settings().maxPlayers === n"
              [attr.aria-pressed]="settings().maxPlayers === n"
              (click)="players(n)"
            >
              {{ n }}
            </button>
          }
        </div>
      </fieldset>

      @for (field of fields; track field.key) {
        <label>
          {{ field.label }}
          <input
            type="number"
            inputmode="numeric"
            [attr.data-field]="field.key"
            [min]="field.min"
            [value]="settings()[field.key]"
            (input)="edit(field.key, $any($event.target).value)"
          />
        </label>
      }

      @if (error() || serverError()) {
        <p class="error" role="alert">{{ error() ?? serverError() }}</p>
      }
      <button type="submit" class="primary" data-action="create" [disabled]="!!error() || busy()">
        {{ busy() ? text.creating : text.createTable }}
      </button>
      <p class="note">{{ text.virtualOnly }}</p>
    </form>
  `,
  styleUrl: './poker-form.css',
})
export class PokerCreateComponent {
  readonly busy = input(false);
  readonly serverError = input<string | null>(null);
  readonly created = output<TableSettings>();
  readonly left = output<void>();

  readonly text = ONLINE_TEXT;
  readonly playerChoices = PLAYER_CHOICES;
  readonly settings = signal<TableSettings>({ ...DEFAULT_SETTINGS });
  readonly error = computed(() => settingsError(this.settings()));

  readonly fields: { key: NumberField; label: string; min: number }[] = [
    { key: 'startingStack', label: ONLINE_TEXT.startingStack, min: 100 },
    { key: 'smallBlind', label: TERMS.smallBlind, min: 1 },
    { key: 'bigBlind', label: TERMS.bigBlind, min: 1 },
    { key: 'turnSeconds', label: ONLINE_TEXT.turnTimer, min: 10 },
    { key: 'timeBankSeconds', label: ONLINE_TEXT.timeBank, min: 0 },
    { key: 'blindsUpEveryHands', label: ONLINE_TEXT.blindsUpEvery, min: 0 },
  ];

  players(maxPlayers: number): void {
    this.settings.update((s) => ({ ...s, maxPlayers }));
  }

  edit(field: NumberField, value: string): void {
    // fusha e zbrazët bëhet NaN dhe validimi e refuzon, në vend që të bëhet 0 në heshtje
    this.settings.update((s) => ({ ...s, [field]: value === '' ? NaN : Number(value) }));
  }

  submit(event: Event): void {
    event.preventDefault();
    if (!this.error() && !this.busy()) this.created.emit({ ...this.settings() });
  }
}
