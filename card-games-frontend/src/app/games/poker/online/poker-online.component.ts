import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Action } from '../engine/types';
import { PokerActionsComponent } from '../components/poker-actions/poker-actions.component';
import { PokerRankingsComponent } from '../components/poker-rankings/poker-rankings.component';
import { PokerTableComponent } from '../components/poker-table/poker-table.component';
import { TABLE_TEXT, TERMS, formatChips } from '../state/poker-terms';
import { ResultLine, displayName, logText, resultLines } from '../state/poker-text';
import { CLOSED_TEXT, ONLINE_TEXT } from './online-text';
import { clock, inviteLink, seatInfo, seatTimer, tableView } from './online-view';
import { PokerConnectionComponent } from './poker-connection.component';
import { PokerLobbyComponent } from './poker-lobby.component';
import { PokerOnlineService } from './poker-online.service';

/** Tavolina online: dhoma e pritjes, loja dhe fundi i ndeshjes. Çdo gjë vjen nga serveri; këtu s'ka rregulla loje. */
@Component({
  selector: 'app-poker-online',
  standalone: true,
  imports: [
    PokerActionsComponent,
    PokerConnectionComponent,
    PokerLobbyComponent,
    PokerRankingsComponent,
    PokerTableComponent,
  ],
  templateUrl: './poker-online.component.html',
  styleUrls: [
    '../components/poker-board/poker-board.component.css',
    './poker-online.component.css',
  ],
})
export class PokerOnlineComponent {
  protected readonly service = inject(PokerOnlineService);
  /** Dola nga tavolina (leave) ose po kthehem te menuja pas mbylljes */
  readonly exited = output<void>();

  readonly text = ONLINE_TEXT;
  readonly closedText = CLOSED_TEXT;
  readonly terms = TERMS;
  readonly table = TABLE_TEXT;
  readonly fmt = formatChips;
  readonly clock = clock;

  /** Cili pot i ka theksuar letrat fituese; çdo dorë e re nis nga i pari */
  readonly shownPot = linkedSignal<number | undefined, number>({
    source: () => this.view()?.handNumber,
    computation: () => 0,
  });
  readonly rankingsOpen = signal(false);
  readonly confirmingLeave = signal(false);
  /** Ora e kësaj pajisjeje; rritet vetëm kur ka çfarë të numërohet mbrapsht */
  private readonly now = signal(Date.now());

  readonly received = this.service.current;
  readonly snap = computed(() => this.received()?.msg ?? null);
  readonly view = computed(() => {
    const game = this.snap()?.game;
    return game ? tableView(game) : null;
  });
  readonly me = computed(() => {
    const snap = this.snap();
    return snap?.players.find((p) => p.id === snap.table.youId) ?? null;
  });
  readonly isHost = computed(() => !!this.me()?.host);
  readonly finished = computed(() => this.snap()?.phase === 'FINISHED');
  readonly link = computed(() => inviteLink(location.origin, this.snap()?.table.code ?? ''));

  readonly pot = computed(() => this.view()?.players.reduce((sum, p) => sum + p.committed, 0) ?? 0);
  readonly names = computed<Record<string, string>>(() => {
    const view = this.view();
    return Object.fromEntries(
      view?.players.map((p) => [p.id, displayName(p.id, p.name, view.viewerId)]) ?? [],
    );
  });
  readonly info = computed(() => {
    const snap = this.snap();
    const game = snap?.game;
    if (!snap || !game) return '';
    const blinds = `${TERMS.blinds} ${formatChips(game.config.smallBlind)}/${formatChips(game.config.bigBlind)}`;
    const up = snap.table.blindsUpAfterHand;
    return `${TABLE_TEXT.hand(game.handNumber)} · ${blinds}${up ? ` · ${ONLINE_TEXT.blindsUpAfter(up)}` : ''}`;
  });

  /** Historia e dorës, më e reja sipër */
  readonly log = computed(() => {
    const view = this.view();
    if (!view) return [];
    const context = {
      names: this.names(),
      viewerId: view.viewerId,
      potCount: view.result?.pots.length ?? 1,
    };
    return view.log.map((entry, i) => ({ i, text: logText(entry, context) })).reverse();
  });
  readonly potLines = computed<ResultLine[]>(() => {
    const view = this.view();
    return view?.result
      ? resultLines(view.result, { names: this.names(), viewerId: view.viewerId })
      : [];
  });
  readonly highlight = computed(() => {
    const result = this.view()?.result;
    if (!result?.showdown) return null;
    const pot = result.pots[this.shownPot()] ?? result.pots[0];
    return pot.winners.flatMap((id) => result.hands[id].cards);
  });

  /** Koha e radhës te ulësja që vepron, e llogaritur nga ora e kësaj pajisjeje */
  readonly timer = computed(() => {
    const received = this.received();
    const turn = received?.msg.turn;
    if (!received || !turn) return null;
    return seatTimer(turn, this.now() - received.at, received.msg.table.settings.turnSeconds);
  });
  readonly seats = computed(() =>
    seatInfo(
      this.snap()?.players ?? [],
      this.snap()?.game?.players ?? [],
      this.snap()?.turn?.playerId ?? null,
      this.timer(),
    ),
  );
  readonly nextHandSeconds = computed(() => {
    const received = this.received();
    const wait = received?.msg.nextHandInMs;
    if (!received || wait == null) return null;
    return Math.max(0, Math.ceil((wait - (this.now() - received.at)) / 1000));
  });

  readonly myTurn = computed(() => !!this.snap()?.actions);
  readonly waiting = computed(() => {
    const snap = this.snap();
    const owner = snap?.turn?.playerId;
    if (!snap || !owner) return TABLE_TEXT.dealing;
    const name = snap.players.find((p) => p.id === owner)?.nickname ?? '';
    return ONLINE_TEXT.waitingFor(name);
  });
  readonly verdict = computed(() => {
    const snap = this.snap();
    if (!snap?.winnerId) return '';
    if (snap.winnerId === snap.table.youId) return TABLE_TEXT.wonTheGame;
    const mine = this.view()?.players.find((p) => p.id === snap.table.youId);
    if (mine && mine.stack === 0) return TABLE_TEXT.lostTheGame;
    return ONLINE_TEXT.winnerIs(snap.players.find((p) => p.id === snap.winnerId)?.nickname ?? '');
  });

  /** Lexuesit e ekranit: ngjarja e fundit, radha ime dhe paralajmërimi i kohës (vetëm 10 s dhe 5 s) */
  readonly announcement = computed(() => {
    const last = this.log()[0]?.text ?? '';
    const mine = this.myTurn() ? TABLE_TEXT.yourTurn : '';
    const seconds = this.myTurn() ? (this.timer()?.seconds ?? 99) : 99;
    const warning =
      seconds <= 5 ? ONLINE_TEXT.secondsLeft(5) : seconds <= 10 ? ONLINE_TEXT.secondsLeft(10) : '';
    return [last, mine, warning].filter(Boolean).join('. ');
  });

  private readonly actionPanel = viewChild<ElementRef<HTMLElement>>('actionPanel');
  private readonly rankingsButton = viewChild<ElementRef<HTMLButtonElement>>('rankingsButton');
  private readonly stayButton = viewChild<ElementRef<HTMLButtonElement>>('stayButton');

  constructor() {
    // numëron mbrapsht vetëm kur ka një kohëmatës ose pritje për dorën tjetër
    effect((onCleanup) => {
      const snap = this.snap();
      if (!snap || (!snap.turn && snap.nextHandInMs === null)) return;
      this.now.set(Date.now());
      const id = setInterval(() => this.now.set(Date.now()), 250);
      onCleanup(() => clearInterval(id));
    });
    // tastiera: kur vjen radha ime, fokusi shkon te paneli i veprimeve
    effect(() => this.actionPanel()?.nativeElement.focus({ preventScroll: true }));
    effect(() => this.stayButton()?.nativeElement.focus({ preventScroll: true }));
    inject(DestroyRef).onDestroy(() => this.service.disconnect());
  }

  act(action: Action): void {
    this.service.act(action);
  }

  askLeave(): void {
    this.confirmingLeave.set(true);
  }

  leave(): void {
    this.service.leave();
    this.exited.emit();
  }

  closeRankings(): void {
    this.rankingsOpen.set(false);
    this.rankingsButton()?.nativeElement.focus({ preventScroll: true });
  }
}
