import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../../auth/auth.service';
import { ONLINE_TEXT } from '../../online/online-text';
import { SeatTicket, TableSettings } from '../../online/online-types';
import { loadSeat, savedSeats } from '../../online/online-storage';
import { normalizeCode, problemOf } from '../../online/online-view';
import { PokerCreateComponent } from '../../online/poker-create.component';
import { PokerJoinComponent } from '../../online/poker-join.component';
import { PokerOnlineComponent } from '../../online/poker-online.component';
import { PokerOnlineService } from '../../online/poker-online.service';
import { PokerBoardComponent } from '../poker-board/poker-board.component';

type Mode = 'menu' | 'bots' | 'friends' | 'create' | 'join' | 'table';

/**
 * Hyrja e Pokerit: "Play vs Bots" (si më parë) ose "Play with Friends" (tavolinë private online).
 * Linku i ftesës (/poker?room=KODI) çon drejt e te hyrja në tavolinë, ose te ulësja e ruajtur nëse jam ulur më parë.
 */
@Component({
  selector: 'app-poker-home',
  standalone: true,
  imports: [PokerBoardComponent, PokerCreateComponent, PokerJoinComponent, PokerOnlineComponent],
  template: `
    @switch (mode()) {
      @case ('menu') {
        <div class="panel menu">
          <button type="button" class="back-btn" data-action="games" (click)="toGames()">
            ← Lojërat
          </button>
          <p class="eyebrow">Poker · Texas Hold’em</p>
          <h2>Poker</h2>
          <button type="button" class="mode" data-action="bots" (click)="mode.set('bots')">
            <strong>{{ text.playVsBots }}</strong>
            <span>{{ text.playVsBotsHint }}</span>
          </button>
          <button type="button" class="mode" data-action="friends" (click)="mode.set('friends')">
            <strong>{{ text.playWithFriends }}</strong>
            <span>{{ text.playWithFriendsHint }}</span>
          </button>
        </div>
      }
      @case ('bots') {
        <app-poker-board [embedded]="true" (left)="mode.set('menu')" />
      }
      @case ('friends') {
        <div class="panel menu">
          <button type="button" class="back-btn" data-action="back" (click)="mode.set('menu')">
            ← {{ text.back }}
          </button>
          <p class="eyebrow">{{ text.playWithFriends }}</p>
          <h2>{{ text.playWithFriends }}</h2>
          @if (loggedIn()) {
            <button type="button" class="primary" data-action="create" (click)="mode.set('create')">
              {{ text.createTable }}
            </button>
          } @else {
            <p class="note">{{ text.loginToCreate }}</p>
          }
          <button type="button" class="secondary" data-action="join" (click)="mode.set('join')">
            {{ text.joinTable }}
          </button>

          @if (saved().length) {
            <h3>{{ text.yourTables }}</h3>
            <ul class="saved">
              @for (seat of saved(); track seat.code) {
                <li>
                  <span class="code">{{ seat.code }}</span>
                  <button
                    type="button"
                    class="secondary"
                    data-action="rejoin"
                    [attr.data-code]="seat.code"
                    (click)="enter(seat)"
                  >
                    {{ text.rejoin }}
                  </button>
                </li>
              }
            </ul>
          }
        </div>
      }
      @case ('create') {
        <app-poker-create
          [busy]="busy()"
          [serverError]="problem()"
          (created)="create($event)"
          (left)="mode.set('friends')"
        />
      }
      @case ('join') {
        <app-poker-join [initialCode]="room" (joined)="enter($event)" (left)="leaveJoin()" />
      }
      @case ('table') {
        <app-poker-online (exited)="exitTable()" />
      }
    }
  `,
  styleUrls: ['../../online/poker-form.css', './poker-home.component.css'],
})
export class PokerHomeComponent {
  private readonly router = inject(Router);
  private readonly service = inject(PokerOnlineService);
  private readonly auth = inject(AuthService);

  readonly text = ONLINE_TEXT;
  /** Kodi nga linku i ftesës, ose '' */
  readonly room = normalizeCode(inject(ActivatedRoute).snapshot.queryParamMap.get('room') ?? '');
  readonly mode = signal<Mode>('menu');
  readonly busy = signal(false);
  readonly problem = signal<string | null>(null);
  readonly saved = signal<SeatTicket[]>(savedSeats());
  readonly loggedIn = computed(() => !!this.auth.username());

  constructor() {
    if (!this.room) return;
    // nëse jam ulur më parë këtu, rikthehem te ulësja; përndryshe hyj me kodin e ftesës
    const seat = loadSeat(this.room);
    if (seat) this.enter(seat);
    else this.mode.set('join');
  }

  async create(settings: TableSettings): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      this.enter(await this.service.createTable(settings));
    } catch (error) {
      this.problem.set(problemOf(error).message);
    } finally {
      this.busy.set(false);
    }
  }

  /** Ulet te tavolina: lidhet dhe e vendos kodin në adresë, që rifreskimi ta kthejë këtu */
  enter(ticket: SeatTicket): void {
    this.service.connect(ticket);
    this.mode.set('table');
    void this.router.navigate([], { queryParams: { room: ticket.code }, replaceUrl: true });
  }

  exitTable(): void {
    this.service.reset();
    this.saved.set(savedSeats());
    // mysafiri s'ka çfarë tjetër të bëjë në Poker (s'ka llogari për bot-et)
    if (!this.loggedIn()) return void this.toGames();
    this.mode.set('friends');
    void this.router.navigate([], { queryParams: {}, replaceUrl: true });
  }

  leaveJoin(): void {
    if (this.loggedIn()) {
      this.mode.set('friends');
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    } else this.toGames();
  }

  toGames(): void {
    void this.router.navigateByUrl('/');
  }
}
