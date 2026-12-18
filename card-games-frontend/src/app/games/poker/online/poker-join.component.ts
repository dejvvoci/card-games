import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../../../auth/auth.service';
import { ONLINE_TEXT, settingsRows } from './online-text';
import { PublicTableInfo, SeatTicket } from './online-types';
import { normalizeCode, problemOf } from './online-view';
import { PokerOnlineService } from './poker-online.service';

/** "Join Table": kodi (ose linku i ftesës), pastaj nofka për mysafirët; përdoruesi i loguar hyn me llogarinë */
@Component({
  selector: 'app-poker-join',
  standalone: true,
  template: `
    <form class="panel" (submit)="submit($event)" novalidate>
      <button type="button" class="back-btn" data-action="back" (click)="left.emit()">
        ← {{ text.back }}
      </button>
      <p class="eyebrow">{{ text.playWithFriends }}</p>
      <h2>{{ text.joinTable }}</h2>

      <label>
        {{ text.tableCode }}
        <input
          class="wide code"
          type="text"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="24"
          data-field="code"
          [placeholder]="text.tableCodePlaceholder"
          [value]="code()"
          [disabled]="!!info()"
          (input)="code.set(clean($any($event.target).value))"
        />
      </label>

      @if (info(); as table) {
        <div class="info" data-field="info">
          <strong>{{ text.seatedNow(table.seated, table.settings.maxPlayers) }}</strong>
          @if (table.players.length) {
            <span>{{ table.players.join(', ') }}</span>
          }
          @for (row of rows(); track row.label) {
            <span>{{ row.label }}: {{ row.value }}</span>
          }
        </div>

        @if (!table.joinable && !username()) {
          <p class="error" role="alert" data-field="closed">
            {{ table.phase === 'LOBBY' ? text.tableFull : text.tableStarted }}
          </p>
        }

        @if (!username()) {
          <label>
            {{ text.nickname }}
            <input
              class="wide"
              type="text"
              maxlength="20"
              autocomplete="nickname"
              data-field="nickname"
              [value]="nickname()"
              (input)="nickname.set($any($event.target).value)"
            />
          </label>
        }
        <button type="submit" class="primary" data-action="join" [disabled]="!canJoin()">
          {{ busy() ? text.joining : username() ? text.joinAs(username()!) : text.joinAsGuest }}
        </button>
        <button type="button" class="secondary" (click)="other()">{{ text.back }}</button>
      } @else {
        <button type="submit" class="primary" data-action="lookup" [disabled]="!code() || busy()">
          {{ busy() ? text.lookingUp : text.lookUp }}
        </button>
      }

      @if (problem()) {
        <p class="error" role="alert" data-field="problem">{{ problem() }}</p>
      }
      <p class="note">{{ text.virtualOnly }}</p>
    </form>
  `,
  styleUrl: './poker-form.css',
})
export class PokerJoinComponent implements OnInit {
  private readonly service = inject(PokerOnlineService);
  /** Kodi nga linku i ftesës (?room=…); kur ka vlerë, tavolina kërkohet menjëherë */
  readonly initialCode = input('');
  readonly joined = output<SeatTicket>();
  readonly left = output<void>();

  readonly text = ONLINE_TEXT;
  readonly username = inject(AuthService).username;
  readonly code = signal('');
  readonly nickname = signal('');
  readonly info = signal<PublicTableInfo | null>(null);
  readonly busy = signal(false);
  readonly problem = signal<string | null>(null);

  readonly rows = computed(() => {
    const info = this.info();
    return info ? settingsRows(info.settings) : [];
  });

  readonly canJoin = computed(() => {
    const info = this.info();
    if (!info || this.busy()) return false;
    // përdoruesi i loguar mund të kthehet te ulësja e vet edhe kur loja ka nisur; serveri vendos
    if (this.username()) return true;
    return info.joinable && this.nickname().trim().length > 0;
  });

  ngOnInit(): void {
    const initial = normalizeCode(this.initialCode());
    if (initial) {
      this.code.set(initial);
      void this.lookup();
    }
  }

  clean(value: string): string {
    return normalizeCode(value);
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.info()) void this.join();
    else void this.lookup();
  }

  /** Kthehu te fusha e kodit për të provuar një tavolinë tjetër */
  other(): void {
    this.info.set(null);
    this.problem.set(null);
  }

  async lookup(): Promise<void> {
    if (!this.code() || this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      this.info.set(await this.service.tableInfo(this.code()));
    } catch (error) {
      this.problem.set(problemOf(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  async join(): Promise<void> {
    if (!this.canJoin()) return;
    this.busy.set(true);
    this.problem.set(null);
    try {
      this.joined.emit(await this.service.joinTable(this.code(), this.nickname().trim()));
    } catch (error) {
      this.problem.set(problemOf(error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
