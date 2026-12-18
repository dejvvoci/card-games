import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Action, ValidActions } from '../../engine/types';
import { TABLE_TEXT, TERMS, formatChips } from '../../state/poker-terms';

/** Paneli i veprimeve: shfaq vetëm atë që lejon motori, me shumat brenda kufijve të tij */
@Component({
  selector: 'app-poker-actions',
  standalone: true,
  templateUrl: './poker-actions.component.html',
  styleUrls: ['./poker-actions.component.css'],
})
export class PokerActionsComponent {
  readonly valid = input.required<ValidActions>();
  /** Gjithë çipat në tavolinë, përfshirë bastet e këtij raundi */
  readonly pot = input.required<number>();
  readonly currentBet = input.required<number>();
  /** Online: veprimi u dërgua dhe pritet konfirmimi i serverit; asgjë s'ndryshon para tij */
  readonly disabled = input(false);
  readonly acted = output<Action>();

  /** Tekstet vijnë nga fjalori i vetëm i pokerit */
  readonly terms = TERMS;
  readonly text = TABLE_TEXT;

  readonly range = computed(() => this.valid().bet ?? this.valid().raise);
  readonly amount = linkedSignal(() => this.range()?.min ?? 0);

  readonly callIsAllIn = computed(() => {
    const { call, allIn } = this.valid();
    return call !== null && call === allIn;
  });

  /** "Call 200", ose "All-in 200" kur call-i të le pa çipa */
  readonly callLabel = computed(() => {
    const name = this.callIsAllIn() ? TERMS.allIn : TERMS.call;
    return `${name} ${formatChips(this.valid().call ?? 0)}`;
  });

  /** "Bet 300", "Raise to 600", "All-in 1,250" */
  readonly raiseLabel = computed(() => {
    const amount = this.amount();
    const shown = formatChips(amount);
    if (amount === this.range()?.max) return `${TERMS.allIn} ${shown}`;
    return this.valid().bet ? `${TERMS.bet} ${shown}` : `${TERMS.raiseTo} ${shown}`;
  });

  readonly presets = [
    { label: `½ ${TERMS.pot}`, fraction: 0.5 },
    { label: `¾ ${TERMS.pot}`, fraction: 0.75 },
    { label: TERMS.pot, fraction: 1 },
  ];

  set(value: number): void {
    const range = this.range();
    if (!range) return;
    const whole = Number.isFinite(value) ? Math.round(value) : range.min;
    this.amount.set(Math.min(range.max, Math.max(range.min, whole)));
  }

  /** "Pot" = sa do të kishte pot-i pasi të paguaj, i shtuar mbi bastin aktual */
  preset(fraction: number): void {
    const call = this.valid().call ?? 0;
    this.set(this.currentBet() + fraction * (this.pot() + call));
  }

  /** Fusha numerike: korrigjohet brenda kufijve sapo mbaron shkrimi */
  typed(input: HTMLInputElement): void {
    this.set(input.value === '' ? NaN : Number(input.value));
    input.value = String(this.amount());
  }

  raise(): void {
    this.acted.emit({ type: this.valid().bet ? 'bet' : 'raise', amount: this.amount() });
  }
}
