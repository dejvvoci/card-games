import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../auth/auth.service';
import { formatTime } from '../../../sudoku/format-time';
import { colOf, rowOf } from '../../engine/board';
import {
  BoardSize,
  LEVELS,
  LEVEL_LABEL,
  LEVEL_SIZE,
  Level,
  MAX_SIDE,
  MIN_SIDE,
  RANKED_LEVELS,
  RankedLevel,
  customError,
  isRanked,
} from '../../engine/levels';
import {
  MinesweeperResultsService,
  MinesweeperStats,
} from '../../services/minesweeper-results.service';
import * as state from '../../state/minesweeper-game';
import {
  ZOOM_LEVELS,
  loadCustom,
  loadGame,
  loadQuestionMarks,
  loadZoom,
  saveCustom,
  saveGame,
  saveQuestionMarks,
  saveZoom,
} from '../../state/minesweeper-storage';
import { buildRows } from '../minesweeper-grid/cell-view';
import { MinesweeperGridComponent } from '../minesweeper-grid/minesweeper-grid.component';

const TICK_MS = 250;
const AUTOSAVE_MS = 5000;
/** Ekrani është "portret i ngushtë" (telefon): atje Eksperti shfaqet i rrotulluar, 16 kolona × 30 rreshta */
const PORTRAIT_QUERY = '(max-width: 679px) and (orientation: portrait)';

@Component({
  selector: 'app-minesweeper-board',
  standalone: true,
  imports: [MinesweeperGridComponent],
  templateUrl: './minesweeper-board.component.html',
  styleUrls: ['./minesweeper-board.component.css'],
  host: {
    '(document:keydown)': 'onKeydown($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(window:pagehide)': 'persist()',
  },
})
export class MinesweeperBoardComponent {
  private readonly router = inject(Router);
  private readonly results = inject(MinesweeperResultsService);
  private readonly user = inject(AuthService).username() ?? 'anonim';

  readonly levels = LEVELS;
  readonly rankedLevels = RANKED_LEVELS;
  readonly labels = LEVEL_LABEL;
  readonly sizes = LEVEL_SIZE;
  readonly formatTime = formatTime;
  readonly limits = { min: MIN_SIDE, max: MAX_SIDE };

  readonly game = signal<state.MinesweeperGame | null>(loadGame(this.user));
  /** true = ekrani i zgjedhjes së nivelit */
  readonly choosing = signal(false);
  readonly elapsedMs = signal(this.game()?.elapsedMs ?? 0);
  /** Mënyra flamur: prekja vë flamur në vend që të hapë (për telefonat) */
  readonly flagMode = signal(false);
  readonly questionMarks = signal(loadQuestionMarks());
  readonly zoom = signal(loadZoom());
  readonly portrait = signal(false);
  readonly winOpen = signal(false);
  readonly saveFailed = signal(false);
  readonly newRecord = signal(false);
  readonly announcement = signal('');
  /** Kohët më të mira; null deri sa të ngarkohen (ose nëse serveri s'përgjigjet) */
  readonly stats = signal<MinesweeperStats | null>(null);

  readonly customForm = signal(false);
  readonly custom = signal<BoardSize>(loadCustom());
  readonly customProblem = computed(() => customError(this.custom()));

  /** Butoni kryesor i dritares së fitores: merr fokusin sapo shfaqet */
  private readonly dialogButton = viewChild<ElementRef<HTMLButtonElement>>('dialogButton');

  private lastTick = performance.now();
  private sinceSave = 0;

  readonly status = computed(() => {
    const game = this.game();
    return game ? state.gameStatus(game) : 'ready';
  });
  readonly minesLeft = computed(() => {
    const game = this.game();
    return game ? state.minesRemaining(game) : 0;
  });
  readonly face = computed(() => {
    const status = this.status();
    return status === 'won' ? '😎' : status === 'lost' ? '😵' : '🙂';
  });
  /** Varet vetëm nga tabela: ruajtja e kohës nuk e rindërton pamjen e qelizave */
  private readonly board = computed(() => this.game()?.board ?? null);
  readonly rows = computed(() => {
    const board = this.board();
    return board ? buildRows(board, this.portrait()) : [];
  });
  readonly zoomIndex = computed(() =>
    ZOOM_LEVELS.indexOf(this.zoom() as (typeof ZOOM_LEVELS)[number]),
  );
  readonly zoomPercent = computed(() => Math.round(this.zoom() * 100));
  readonly canZoomOut = computed(() => this.zoomIndex() > 0);
  readonly canZoomIn = computed(() => this.zoomIndex() < ZOOM_LEVELS.length - 1);
  readonly canContinue = computed(() => {
    const status = this.status();
    return !!this.game() && (status === 'ready' || status === 'playing');
  });

  constructor() {
    effect(() => this.dialogButton()?.nativeElement.focus());

    const timer = setInterval(() => this.tick(), TICK_MS);
    const media = typeof matchMedia === 'function' ? matchMedia(PORTRAIT_QUERY) : null;
    const onMedia = () => this.portrait.set(!!media?.matches);
    onMedia();
    media?.addEventListener?.('change', onMedia);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      media?.removeEventListener?.('change', onMedia);
      this.persist();
    });

    if (!this.canContinue()) this.choosing.set(true);
    void this.results.flush(this.user);
    this.loadStats();
  }

  private loadStats(): void {
    // kohët më të mira janë një shtesë; pa to loja punon njësoj
    this.results
      .getStats()
      .then((stats) => this.stats.set(stats))
      .catch(() => {});
  }

  bestTime(level: RankedLevel): string | null {
    const best = this.stats()?.[level]?.bestTimeMs;
    return typeof best === 'number' ? formatTime(best) : null;
  }

  // ---- Nisja ----

  start(level: RankedLevel, seed?: number): void {
    this.begin(level, LEVEL_SIZE[level], seed);
  }

  startCustom(): void {
    const size = this.custom();
    if (customError(size)) return;
    saveCustom(size);
    this.customForm.set(false);
    this.begin('custom', size);
  }

  private begin(level: Level, size: BoardSize, seed?: number): void {
    this.game.set(state.newGame(level, size, seed));
    this.elapsedMs.set(0);
    this.flagMode.set(false);
    this.winOpen.set(false);
    this.saveFailed.set(false);
    this.newRecord.set(false);
    this.customForm.set(false);
    this.choosing.set(false);
    this.announcement.set('');
    this.lastTick = performance.now();
    this.persist();
  }

  /** Loja e re me të njëjtin nivel (një klik ose F2) */
  restart(): void {
    const game = this.game();
    if (game) this.begin(game.level, state.sizeOf(game));
  }

  resume(): void {
    this.choosing.set(false);
    this.lastTick = performance.now();
  }

  openLevels(): void {
    this.tick();
    this.persist();
    this.winOpen.set(false);
    this.choosing.set(true);
  }

  back(): void {
    this.tick();
    this.persist();
    void this.router.navigateByUrl('/');
  }

  setCustom(field: keyof BoardSize, value: string): void {
    this.custom.update((size) => ({ ...size, [field]: value.trim() === '' ? NaN : Number(value) }));
  }

  // ---- Veprimet ----

  /** Klik, tap ose Enter/Space mbi një qelizë */
  press(index: number): void {
    const game = this.game();
    if (!game || this.choosing()) return;
    const [r, c] = [rowOf(game.board, index), colOf(game.board, index)];
    const open = game.board.cells[index] === 'open';
    this.apply(
      (g) =>
        this.flagMode() && !open
          ? state.flagCell(g, r, c, this.questionMarks())
          : state.openCell(g, r, c),
      index,
    );
  }

  /** Klik i djathtë, prekje e gjatë ose tasti F */
  flag(index: number): void {
    const game = this.game();
    if (!game || this.choosing()) return;
    const [r, c] = [rowOf(game.board, index), colOf(game.board, index)];
    this.apply((g) => state.flagCell(g, r, c, this.questionMarks()), index);
  }

  toggleFlagMode(): void {
    this.flagMode.update((on) => !on);
  }

  toggleQuestionMarks(on: boolean): void {
    this.questionMarks.set(on);
    saveQuestionMarks(on);
  }

  zoomBy(step: 1 | -1): void {
    const next = ZOOM_LEVELS[this.zoomIndex() + step];
    if (next === undefined) return;
    this.zoom.set(next);
    saveZoom(next);
  }

  private apply(
    action: (game: state.MinesweeperGame) => state.MinesweeperGame,
    index: number,
  ): void {
    const before = this.game();
    if (!before || this.choosing()) return;
    // koha e kaluar deri tani numërohet para se gjendja të ndryshojë
    this.tick();
    const after = action(before);
    if (after === before) return;

    this.game.set(after);
    this.persist();

    const was = state.gameStatus(before);
    const now = state.gameStatus(after);
    if (was !== 'won' && now === 'won') void this.onWin();
    else if (was !== 'lost' && now === 'lost')
      this.announcement.set('Shkele një minë. Loja humbi.');
    else
      this.announcement.set(
        this.rows()
          .flat()
          .find((cell) => cell.index === index)?.label ?? '',
      );
  }

  private async onWin(): Promise<void> {
    const game = this.game()!;
    this.winOpen.set(true);
    this.announcement.set('Urime, i hape të gjitha qelizat pa mina!');
    if (!isRanked(game.level)) return;

    const timeMs = Math.max(1, Math.round(game.elapsedMs));
    const best = this.stats()?.[game.level]?.bestTimeMs;
    this.newRecord.set(
      this.stats() !== null && (best === null || best === undefined || timeMs < best),
    );
    const saved = await this.results.submit(this.user, {
      clientId: game.id,
      level: game.level,
      timeMs,
    });
    this.saveFailed.set(!saved);
    if (saved) this.loadStats();
  }

  // ---- Koha ----

  private tick(): void {
    const now = performance.now();
    const delta = now - this.lastTick;
    this.lastTick = now;
    // koha ecën vetëm kur loja është nisur (klikimi i parë) dhe s'ka mbaruar
    if (this.status() !== 'playing' || this.choosing() || document.hidden) return;

    this.elapsedMs.update((ms) => ms + delta);
    this.sinceSave += delta;
    if (this.sinceSave >= AUTOSAVE_MS) this.persist();
  }

  onVisibilityChange(): void {
    // Kur faqja fshihet koha ndalet (tick kontrollon document.hidden); kur kthehet, nis nga tani
    if (document.hidden) this.persist();
    else this.lastTick = performance.now();
  }

  persist(): void {
    this.sinceSave = 0;
    const game = this.game();
    if (!game) return;
    const next = { ...game, elapsedMs: this.elapsedMs() };
    this.game.set(next);
    saveGame(this.user, next);
  }

  // ---- Tastiera ----

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'F2' || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!this.game() || this.choosing()) return;
    event.preventDefault();
    this.restart();
  }
}
