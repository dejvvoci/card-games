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
import { CELLS, PEERS, colOf, findConflicts, indexOf, rowOf } from '../../engine/board';
import { DIFFICULTIES, DIFFICULTY_LABEL, Difficulty } from '../../engine/generator';
import { formatTime } from '../../format-time';
import { SudokuResultsService } from '../../services/sudoku-results.service';
import * as state from '../../state/sudoku-game';
import { loadGame, loadShowConflicts, saveGame, saveShowConflicts } from '../../state/sudoku-storage';
import { CellView, SudokuGridComponent } from '../sudoku-grid/sudoku-grid.component';
import { SudokuNumpadComponent } from '../sudoku-numpad/sudoku-numpad.component';

const TICK_MS = 250;
const AUTOSAVE_MS = 5000;

@Component({
  selector: 'app-sudoku-board',
  standalone: true,
  imports: [SudokuGridComponent, SudokuNumpadComponent],
  templateUrl: './sudoku-board.component.html',
  styleUrls: ['./sudoku-board.component.css'],
  host: {
    '(document:keydown)': 'onKeydown($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(window:pagehide)': 'persist()',
  },
})
export class SudokuBoardComponent {
  private readonly router = inject(Router);
  private readonly results = inject(SudokuResultsService);
  private readonly user = inject(AuthService).username() ?? 'anonim';

  readonly difficulties = DIFFICULTIES;
  readonly labels = DIFFICULTY_LABEL;
  readonly formatTime = formatTime;
  readonly hintsLeft = state.hintsLeft;

  readonly game = signal<state.SudokuGame | null>(loadGame(this.user));
  /** true = ekrani i zgjedhjes së nivelit */
  readonly choosing = signal(false);
  readonly selected = signal<number | null>(null);
  readonly notesMode = signal(false);
  readonly paused = signal(false);
  readonly showConflicts = signal(loadShowConflicts());
  readonly elapsedMs = signal(this.game()?.elapsedMs ?? 0);
  readonly winOpen = signal(false);
  readonly saveFailed = signal(false);
  readonly announcement = signal('');

  /** Butoni kryesor i dritares së pauzës ose fitores: merr fokusin sapo shfaqet */
  private readonly dialogButton = viewChild<ElementRef<HTMLButtonElement>>('dialogButton');

  private lastTick = performance.now();
  private sinceSave = 0;

  readonly rows = computed<CellView[][]>(() => {
    const game = this.game();
    if (!game) return [];
    const selected = this.selected();
    const conflicts = this.showConflicts() ? findConflicts(game.values) : new Set<number>();
    const selectedValue = selected === null ? 0 : game.values[selected];

    const cells = Array.from({ length: CELLS }, (_, i): CellView => {
      const value = game.values[i];
      const notes = state.noteValues(game.notes[i]);
      const given = state.isGiven(game, i);
      const conflict = conflicts.has(i);
      let content = value ? String(value) : notes.length ? `shënime ${notes.join(', ')}` : 'bosh';
      if (given) content += ', e dhënë';
      if (conflict) content += ', konflikt';
      return {
        index: i,
        value,
        notes,
        given,
        conflict,
        selected: i === selected,
        related: selected !== null && PEERS[selected].includes(i),
        sameNumber: selectedValue !== 0 && value === selectedValue,
        label: `Rreshti ${rowOf(i) + 1}, kolona ${colOf(i) + 1}, ${content}`,
      };
    });
    return Array.from({ length: 9 }, (_, r) => cells.slice(r * 9, r * 9 + 9));
  });

  constructor() {
    effect(() => this.dialogButton()?.nativeElement.focus());
    const timer = setInterval(() => this.tick(), TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.persist();
    });
    const saved = this.game();
    if (!saved || saved.completed) this.choosing.set(true);
    void this.results.flush(this.user);
  }

  // ---- Nisja ----

  start(difficulty: Difficulty, seed?: number): void {
    this.game.set(state.newGame(difficulty, seed));
    this.elapsedMs.set(0);
    this.selected.set(null);
    this.notesMode.set(false);
    this.paused.set(false);
    this.winOpen.set(false);
    this.saveFailed.set(false);
    this.choosing.set(false);
    this.lastTick = performance.now();
    this.persist();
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

  // ---- Veprimet ----

  select(index: number): void {
    this.selected.set(index);
  }

  enter(value: number): void {
    const i = this.selected();
    if (i === null) return;
    this.apply((g) => (this.notesMode() ? state.toggleNote(g, i, value) : state.setValue(g, i, value)));
  }

  erase(): void {
    const i = this.selected();
    if (i !== null) this.apply((g) => state.erase(g, i));
  }

  undo(): void {
    this.apply(state.undo);
  }

  redo(): void {
    this.apply(state.redo);
  }

  hint(): void {
    this.apply((g) => {
      const result = state.hint(g, this.selected());
      if (result.index !== null) {
        this.selected.set(result.index);
        this.announcement.set(
          `Hint: u zbulua rreshti ${rowOf(result.index) + 1}, kolona ${colOf(result.index) + 1}`,
        );
      }
      return result.game;
    });
  }

  restart(): void {
    this.apply(state.restart);
  }

  togglePause(): void {
    if (this.game()?.completed) return;
    this.tick();
    this.paused.update((p) => !p);
    this.persist();
  }

  toggleConflicts(show: boolean): void {
    this.showConflicts.set(show);
    saveShowConflicts(show);
  }

  private apply(action: (game: state.SudokuGame) => state.SudokuGame): void {
    const before = this.game();
    if (!before || this.paused() || this.choosing()) return;
    const after = action(before);
    if (after === before) return;
    this.tick();
    this.game.set(after);
    this.persist();
    if (after.completed && !before.completed) void this.onWin();
  }

  private async onWin(): Promise<void> {
    const game = this.game()!;
    this.winOpen.set(true);
    this.announcement.set('Urime, e zgjidhe Sudoku-n');
    const saved = await this.results.submit(this.user, {
      clientId: game.id,
      difficulty: game.difficulty,
      timeMs: Math.max(1, Math.round(game.elapsedMs)),
      hints: game.hints,
    });
    this.saveFailed.set(!saved);
  }

  // ---- Koha ----

  private tick(): void {
    const now = performance.now();
    const delta = now - this.lastTick;
    this.lastTick = now;
    const game = this.game();
    if (!game || game.completed || this.paused() || this.choosing() || document.hidden) return;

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
    if (!this.game() || this.choosing() || this.winOpen()) return;
    const key = event.key.toLowerCase();

    if (event.ctrlKey || event.metaKey) {
      if (key === 'z') event.shiftKey ? this.redo() : this.undo();
      else if (key === 'y') this.redo();
      else return;
      event.preventDefault();
      return;
    }
    if (event.altKey) return;

    if (/^[1-9]$/.test(key)) this.enter(Number(key));
    else if (key === 'backspace' || key === 'delete' || key === '0') this.erase();
    else if (key === 'n') this.notesMode.update((on) => !on);
    else if (key.startsWith('arrow') && !this.paused()) this.move(key);
    else return;
    event.preventDefault();
  }

  private move(key: string): void {
    const current = this.selected();
    if (current === null) {
      this.selected.set(0);
      return;
    }
    let r = rowOf(current);
    let c = colOf(current);
    if (key === 'arrowup') r = (r + 8) % 9;
    if (key === 'arrowdown') r = (r + 1) % 9;
    if (key === 'arrowleft') c = (c + 8) % 9;
    if (key === 'arrowright') c = (c + 1) % 9;
    this.selected.set(indexOf(r, c));
  }
}
