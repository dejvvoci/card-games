import { Component, computed, input, output, signal } from '@angular/core';
import { TERMS } from '../state/poker-terms';
import { PokerConnectionComponent } from './poker-connection.component';
import { ONLINE_TEXT, settingsRows } from './online-text';
import { ConnectionState, RosterEntry, Snapshot } from './online-types';
import { startBlocker } from './online-view';

interface SeatRow {
  slot: number;
  player: RosterEntry | null;
  mine: boolean;
}

/** Dhoma e pritjes: kodi dhe linku i ftesës, ulëset, kush është gati, fillimi i lojës */
@Component({
  selector: 'app-poker-lobby',
  standalone: true,
  imports: [PokerConnectionComponent],
  template: `
    <div class="panel">
      <div class="head">
        <button type="button" class="back-btn" data-action="leave" (click)="askLeave()">
          ← {{ text.leaveTable }}
        </button>
        <app-poker-connection [state]="connection()" (retry)="retry.emit()" />
      </div>

      <p class="eyebrow">Poker · Texas Hold’em</p>
      <h2>{{ text.waitingRoom }}</h2>

      <div class="code-box">
        <span class="label">{{ text.tableCode }}</span>
        <strong class="code" data-field="code">{{ snapshot().table.code }}</strong>
      </div>

      <label class="link">
        <span class="sr-only">{{ text.inviteLinkLabel }}</span>
        <input
          #linkBox
          type="text"
          readonly
          data-field="link"
          [value]="link()"
          (focus)="linkBox.select()"
        />
      </label>
      <button type="button" class="secondary" data-action="copy" (click)="copy()">
        {{ text.copyInviteLink }}
      </button>
      <p class="note" role="status">
        @if (copied()) {
          {{ text.linkCopied }}
        } @else if (copyFailed()) {
          {{ text.shareFailed }}
        }
      </p>

      <h3>{{ text.atTheTable }} · {{ text.seatedNow(seated().length, max()) }}</h3>
      <ul class="seats">
        @for (row of rows(); track row.slot) {
          <li class="seat" [class.mine]="row.mine" [attr.data-slot]="row.slot">
            @if (row.player; as p) {
              <span class="who">
                <span class="dot" [class.off]="!p.connected" aria-hidden="true"></span>
                <span class="nick">{{ p.nickname }}{{ row.mine ? ' (you)' : '' }}</span>
                @if (p.host) {
                  <span class="tag host">{{ text.host }}</span>
                }
              </span>
              <span class="state">
                @if (!p.connected) {
                  <span class="tag off">{{ text.offline }}</span>
                }
                <span class="tag" [class.ok]="p.ready">{{
                  p.ready ? text.ready : text.notReady
                }}</span>
              </span>
            } @else {
              <span class="who empty">{{ text.emptySeat }}</span>
              <button
                type="button"
                class="sit"
                data-action="sit"
                [attr.aria-label]="text.sitHere + ' ' + (row.slot + 1)"
                (click)="moved.emit(row.slot)"
              >
                {{ text.sitHere }}
              </button>
            }
          </li>
        }
      </ul>

      <dl class="settings">
        @for (row of settings(); track row.label) {
          <div>
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        }
      </dl>

      @if (confirmingLeave()) {
        <div class="confirm" role="alertdialog" aria-label="Leave table">
          <p>{{ text.confirmLeaveLobby }}</p>
          <div class="row">
            <button type="button" class="secondary" (click)="confirmingLeave.set(false)">
              {{ text.stay }}
            </button>
            <button type="button" class="danger" data-action="confirm-leave" (click)="left.emit()">
              {{ text.confirmLeave }}
            </button>
          </div>
        </div>
      } @else if (isHost()) {
        <p class="note" data-field="readycount">
          {{ text.readyCount(readyCount(), seated().length) }}
        </p>
        @if (blocker(); as why) {
          <p class="hint" data-field="blocker">{{ why }}</p>
        }
        <button
          type="button"
          class="primary"
          data-action="start"
          [disabled]="!!blocker() || starting()"
          (click)="start()"
        >
          {{ starting() ? text.starting : text.startGame }}
        </button>
      } @else {
        <button
          type="button"
          class="primary"
          data-action="ready"
          [attr.aria-pressed]="me()?.ready"
          (click)="ready.emit(!me()?.ready)"
        >
          {{ me()?.ready ? text.imNotReady : text.imReady }}
        </button>
        <p class="note">{{ text.waitingForHost }}</p>
      }
    </div>
  `,
  styleUrl: './poker-lobby.component.css',
})
export class PokerLobbyComponent {
  readonly snapshot = input.required<Snapshot>();
  readonly link = input.required<string>();
  readonly connection = input.required<ConnectionState>();

  readonly ready = output<boolean>();
  readonly moved = output<number>();
  readonly started = output<void>();
  readonly left = output<void>();
  readonly retry = output<void>();

  readonly text = ONLINE_TEXT;
  readonly terms = TERMS;
  readonly copied = signal(false);
  readonly copyFailed = signal(false);
  readonly confirmingLeave = signal(false);
  readonly starting = signal(false);

  readonly seated = computed(() => this.snapshot().players.filter((p) => !p.leaving));
  readonly max = computed(() => this.snapshot().table.settings.maxPlayers);
  readonly me = computed(() => this.seated().find((p) => p.id === this.snapshot().table.youId));
  readonly isHost = computed(() => !!this.me()?.host);
  readonly readyCount = computed(() => this.seated().filter((p) => p.ready).length);
  readonly blocker = computed(() => startBlocker(this.snapshot()));
  readonly settings = computed(() => settingsRows(this.snapshot().table.settings));
  readonly rows = computed<SeatRow[]>(() =>
    Array.from({ length: this.max() }, (_, slot) => {
      const player = this.seated().find((p) => p.slot === slot) ?? null;
      return { slot, player, mine: !!player && player.id === this.snapshot().table.youId };
    }),
  );

  askLeave(): void {
    this.confirmingLeave.set(true);
  }

  start(): void {
    this.starting.set(true);
    this.started.emit();
    // serveri ose nis lojën (ky ekran zhduket) ose kthen gabim; dhe butoni lirohet
    setTimeout(() => this.starting.set(false), 2000);
  }

  async copy(): Promise<void> {
    this.copied.set(false);
    this.copyFailed.set(false);
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
    } catch {
      this.copyFailed.set(true);
    }
  }
}
