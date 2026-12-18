import { Component, computed, input, output } from '@angular/core';
import { ONLINE_TEXT } from './online-text';
import { ConnectionState } from './online-types';

/** Treguesi i lidhjes: Connected / Reconnecting… / Disconnected (dhe butoni për të provuar sërish) */
@Component({
  selector: 'app-poker-connection',
  standalone: true,
  template: `
    <span class="pill" role="status" [attr.data-state]="state()">
      <span class="dot" aria-hidden="true"></span>
      <span class="label">{{ label() }}</span>
    </span>
    @if (state() === 'disconnected') {
      <button type="button" class="retry" data-action="retry" (click)="retry.emit()">
        {{ text.retryNow }}
      </button>
    }
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: var(--radius-pill);
        background: var(--color-surface);
        border: 1.5px solid var(--color-border-strong);
        font-size: 12px;
        font-weight: var(--weight-semibold);
        white-space: nowrap;
      }
      .dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #2e9d57;
      }
      [data-state='connecting'] .dot,
      [data-state='reconnecting'] .dot {
        background: var(--color-tertiary);
        animation: blink 1s ease-in-out infinite;
      }
      [data-state='disconnected'] .dot {
        background: var(--color-quinary);
      }
      [data-state='disconnected'] {
        border-color: var(--color-quinary);
        color: var(--color-quinary-deep);
      }
      .retry {
        padding: 4px 10px;
        border-radius: var(--radius-pill);
        border: 1.5px solid var(--color-quinary);
        background: transparent;
        color: var(--color-quinary-deep);
        font-size: 12px;
        font-weight: var(--weight-semibold);
        cursor: pointer;
        touch-action: manipulation;
      }
      @keyframes blink {
        50% {
          opacity: 0.35;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .dot {
          animation: none !important;
        }
      }
    `,
  ],
})
export class PokerConnectionComponent {
  readonly state = input.required<ConnectionState>();
  readonly retry = output<void>();

  readonly text = ONLINE_TEXT;
  readonly label = computed(() => ONLINE_TEXT.connection[this.state()]);
}
