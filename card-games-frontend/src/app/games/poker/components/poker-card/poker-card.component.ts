import { Component, computed, input } from '@angular/core';
import { Card } from '../../../../models/card.model';
import { PlayingCardComponent } from '../../../../shared/playing-card/playing-card.component';
import { TABLE_TEXT } from '../../state/poker-terms';
import { cardName } from '../../state/poker-text';

/** Letra e përbashkët me emër (anglisht) për lexuesit e ekranit; madhësinë ia jep prindi me `width` */
@Component({
  selector: 'app-poker-card',
  standalone: true,
  imports: [PlayingCardComponent],
  template: `
    <app-playing-card
      aria-hidden="true"
      backFill="#7A2436"
      [suit]="card()?.suit ?? null"
      [rank]="card()?.rank ?? null"
      [faceDown]="!card()"
      [dimmed]="dimmed()"
    />
  `,
  host: {
    role: 'img',
    '[attr.aria-label]': 'label()',
    '[class.winning]': 'winning()',
  },
  styles: [
    `
      :host {
        display: block;
        border-radius: 7px;
        animation: deal 0.3s ease-out backwards;
      }
      app-playing-card {
        display: block;
      }
      :host ::ng-deep .playing-card {
        width: 100%;
        height: auto;
      }
      :host.winning {
        transform: translateY(-4px);
        box-shadow:
          0 0 0 3px var(--color-tertiary),
          0 0 14px 3px rgba(166, 121, 30, 0.7);
      }
      @keyframes deal {
        from {
          opacity: 0;
          transform: translateY(-16px) scale(0.8);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        :host {
          animation: none;
        }
        :host ::ng-deep .playing-card {
          transition: none;
        }
      }
    `,
  ],
})
export class PokerCardComponent {
  /** null = letër e mbyllur */
  readonly card = input<Card | null>(null);
  readonly winning = input(false);
  readonly dimmed = input(false);

  readonly label = computed(() => {
    const card = this.card();
    if (!card) return TABLE_TEXT.faceDownCard;
    return this.winning() ? `${cardName(card)}, ${TABLE_TEXT.inWinningHand}` : cardName(card);
  });
}
