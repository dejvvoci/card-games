import {
  Component,
  ElementRef,
  InjectionToken,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../auth/auth.service';
import { RandomInt, cryptoRandomInt } from '../../engine/deck';
import { applyAction, getPublicState, getValidActions, isGameOver } from '../../engine/table';
import { Action, Table } from '../../engine/types';
import { PokerResultsService } from '../../services/poker-results.service';
import {
  DEFAULT_SETUP,
  HUMAN_ID,
  PokerSession,
  PokerSetup,
  autoStep,
  chipsWon,
  newSession,
  nextHand,
  pendingStep,
  withTable,
} from '../../state/poker-session';
import { loadSession, saveSession } from '../../state/poker-storage';
import { LEVEL_NAME, TABLE_TEXT, TERMS, formatChips } from '../../state/poker-terms';
import { ResultLine, displayName, logText, resultLines } from '../../state/poker-text';
import { PokerActionsComponent } from '../poker-actions/poker-actions.component';
import { PokerRankingsComponent } from '../poker-rankings/poker-rankings.component';
import { PokerSetupComponent } from '../poker-setup/poker-setup.component';
import { PokerTableComponent } from '../poker-table/poker-table.component';

export interface PokerTiming {
  botMinMs: number;
  botMaxMs: number;
  /** Pushimi para se të hapet letra ose raundi tjetër */
  streetMs: number;
  /** Koha më e gjatë që një bot mund të llogarisë shanset */
  thinkMs: number;
}

/** Ritmi i lojës dhe rastësia; testet i zëvendësojnë që dora të luhet menjëherë dhe njësoj */
export const POKER_TIMING = new InjectionToken<PokerTiming>('POKER_TIMING', {
  providedIn: 'root',
  factory: () => ({ botMinMs: 600, botMaxMs: 1200, streetMs: 900, thinkMs: 60 }),
});
export const POKER_RANDOM = new InjectionToken<RandomInt>('POKER_RANDOM', {
  providedIn: 'root',
  factory: () => cryptoRandomInt,
});

@Component({
  selector: 'app-poker-board',
  standalone: true,
  imports: [
    PokerActionsComponent,
    PokerRankingsComponent,
    PokerSetupComponent,
    PokerTableComponent,
  ],
  templateUrl: './poker-board.component.html',
  styleUrls: ['./poker-board.component.css'],
})
export class PokerBoardComponent {
  private readonly router = inject(Router);
  private readonly results = inject(PokerResultsService);
  private readonly timing = inject(POKER_TIMING);
  private readonly random = inject(POKER_RANDOM);
  private readonly user = inject(AuthService).username() ?? 'anonim';

  /** Brenda hyrjes së Pokerit: "mbrapa" kthen te menuja e saj, jo te lista e lojërave */
  readonly embedded = input(false);
  readonly left = output<void>();

  readonly session = signal<PokerSession | null>(loadSession(this.user));
  /** true = ekrani i zgjedhjeve; loja ndalet derisa të kthehesh */
  readonly choosing = signal(this.session() === null);
  /** Cili pot i ka theksuar letrat fituese */
  readonly shownPot = signal(0);
  readonly saveFailed = signal(false);
  /** Paneli "Hand Rankings" */
  readonly rankingsOpen = signal(false);

  /** Tekstet vijnë nga fjalori i vetëm i pokerit */
  readonly terms = TERMS;
  readonly text = TABLE_TEXT;
  readonly fmt = formatChips;

  /** Ndërfaqja sheh vetëm gjendjen publike, kurrë tavolinën e plotë */
  readonly view = computed(() => {
    const session = this.session();
    return session ? getPublicState(session.table, HUMAN_ID) : null;
  });
  readonly valid = computed(() => {
    const session = this.session();
    return session ? getValidActions(session.table, HUMAN_ID) : null;
  });
  readonly pot = computed(() => this.view()?.players.reduce((sum, p) => sum + p.committed, 0) ?? 0);
  readonly setup = computed(() => this.session()?.setup ?? DEFAULT_SETUP);
  readonly levelName = computed(() => LEVEL_NAME[this.setup().level]);
  readonly over = computed(() => {
    const session = this.session();
    return !!session && isGameOver(session.table);
  });
  readonly canResume = computed(() => !!this.session() && !this.over());
  readonly humanWonGame = computed(
    () => this.over() && this.view()!.players.some((p) => p.id === HUMAN_ID && p.stack > 0),
  );

  private readonly names = computed<Record<string, string>>(() =>
    Object.fromEntries(
      this.view()?.players.map((p) => [p.id, displayName(p.id, p.name, HUMAN_ID)]) ?? [],
    ),
  );

  /** Historia e dorës, më e reja sipër */
  readonly log = computed(() => {
    const view = this.view();
    if (!view) return [];
    const context = {
      names: this.names(),
      viewerId: HUMAN_ID,
      potCount: view.result?.pots.length ?? 1,
    };
    return view.log.map((entry, i) => ({ i, text: logText(entry, context) })).reverse();
  });

  readonly waiting = computed(() => {
    const view = this.view();
    if (!view || view.toAct === null) return TABLE_TEXT.dealing;
    return TABLE_TEXT.thinking(this.names()[view.players[view.toAct].id]);
  });

  readonly announcement = computed(() => {
    const last = this.log()[0]?.text ?? '';
    return this.valid() ? `${last}. ${TABLE_TEXT.yourTurn}.` : last;
  });

  /** Një rresht për çdo pot: kush fitoi, sa dhe me çfarë dore */
  readonly potLines = computed<ResultLine[]>(() => {
    const result = this.view()?.result;
    return result ? resultLines(result, { names: this.names(), viewerId: HUMAN_ID }) : [];
  });

  /** 5 letrat e fituesit të pot-it të zgjedhur; null kur s'u hap asnjë letër */
  readonly highlight = computed(() => {
    const result = this.view()?.result;
    if (!result?.showdown) return null;
    const pot = result.pots[this.shownPot()] ?? result.pots[0];
    return pot.winners.flatMap((id) => result.hands[id].cards);
  });

  private readonly actionPanel = viewChild<ElementRef<HTMLElement>>('actionPanel');
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');
  private readonly rankingsButton = viewChild<ElementRef<HTMLButtonElement>>('rankingsButton');

  constructor() {
    // bot-et dhe hapja e letrave ecin vetë, me pushim mes tyre
    effect((onCleanup) => {
      const session = this.choosing() ? null : this.session();
      if (!session) return;
      const pending = pendingStep(session.table);
      if (pending !== 'bot' && pending !== 'advance') return;
      const { botMinMs, botMaxMs, streetMs, thinkMs } = this.timing;
      const delay = pending === 'bot' ? botMinMs + this.random(botMaxMs - botMinMs + 1) : streetMs;
      const step = () => autoStep(session, this.random, { budgetMs: thinkMs });
      const timer = setTimeout(() => this.commit(step()), delay);
      onCleanup(() => clearTimeout(timer));
    });

    // tastiera: kur vjen radha ose mbaron dora, fokusi shkon te paneli që sapo u shfaq
    effect(() => this.focus(this.actionPanel()?.nativeElement));
    effect(() => this.focus(this.nextButton()?.nativeElement));

    void this.results.flush(this.user);
  }

  start(setup: PokerSetup): void {
    // stili im ruhet edhe në ndeshjen tjetër
    const session = newSession(setup, this.random, this.session()?.profile);
    this.session.set(session);
    saveSession(this.user, session);
    this.shownPot.set(0);
    this.saveFailed.set(false);
    this.choosing.set(false);
  }

  act(action: Action): void {
    const table = this.session()?.table;
    if (table && pendingStep(table) === 'human') {
      this.commit(applyAction(table, HUMAN_ID, action));
    }
  }

  deal(): void {
    const table = this.session()?.table;
    if (!table || table.street !== 'HAND_END' || this.over()) return;
    this.shownPot.set(0);
    this.commit(nextHand(table, this.random));
  }

  openSetup(): void {
    this.choosing.set(true);
  }

  closeRankings(): void {
    this.rankingsOpen.set(false);
    // tastiera: fokusi kthehet te butoni që e hapi panelin
    this.focus(this.rankingsButton()?.nativeElement);
  }

  back(): void {
    if (this.embedded()) this.left.emit();
    else void this.router.navigateByUrl('/');
  }

  private commit(table: Table): void {
    const before = this.session()!;
    const session = withTable(before, table);
    this.session.set(session);
    if (table.street === 'HAND_END' && before.table.street !== 'HAND_END') this.record(session);
    saveSession(this.user, session);
  }

  private async record({ id, table }: PokerSession): Promise<void> {
    const saved = await this.results.submit(this.user, {
      clientId: `${id}:${table.handNumber}`,
      potWon: chipsWon(table, HUMAN_ID),
    });
    this.saveFailed.set(!saved);
  }

  private focus(element: HTMLElement | undefined): void {
    element?.focus({ preventScroll: true });
  }
}
