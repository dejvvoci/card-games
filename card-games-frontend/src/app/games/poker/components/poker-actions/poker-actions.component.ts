import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Action, ValidActions } from '../../engine/types';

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
  readonly acted = output<Action>();

  readonly range = computed(() => this.valid().bet ?? this.valid().raise);
  readonly amount = linkedSignal(() => this.range()?.min ?? 0);

  readonly callIsAllIn = computed(() => {
    const { call, allIn } = this.valid();
    return call !== null && call === allIn;
  });

  readonly raiseLabel = computed(() => {
    const amount = this.amount();
    if (amount === this.range()?.max) return `All-in ${amount}`;
    return this.valid().bet ? `Bast ${amount}` : `Rrit në ${amount}`;
  });

  readonly presets = [
    { label: '½ pot', fraction: 0.5 },
    { label: '¾ pot', fraction: 0.75 },
    { label: 'Pot', fraction: 1 },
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
