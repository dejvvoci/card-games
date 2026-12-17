import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService, GameStats } from '../auth/auth.service';
import { LEVEL_LABEL, RANKED_LEVELS } from '../games/minesweeper/engine/levels';
import {
  MinesweeperResultsService,
  MinesweeperStats,
} from '../games/minesweeper/services/minesweeper-results.service';
import { PokerResultsService, PokerStats } from '../games/poker/services/poker-results.service';
import { DIFFICULTIES, DIFFICULTY_LABEL } from '../games/sudoku/engine/difficulty';
import { formatTime } from '../games/sudoku/format-time';
import { SudokuResultsService, SudokuStats } from '../games/sudoku/services/sudoku-results.service';

type GameTypeKey = 'PESEKATESH' | 'PESEQINDSH' | 'DERR' | 'SUDOKU' | 'POKER' | 'MINESWEEPER';

interface GameFilterOption {
  key: GameTypeKey;
  label: string;
}

@Component({
  selector: 'app-stats-page',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="stats-page">
      <p class="eyebrow">Historiku yt</p>
      <h2>Statistikat</h2>

      <div class="game-filter">
        <button *ngFor="let g of games" [class.active]="selectedGame===g.key" (click)="selectGame(g.key)">
          {{ g.label }}
        </button>
      </div>

      <div class="stats-grid" *ngIf="selectedGame==='SUDOKU' && sudoku as levels">
        <div class="stat-card" *ngFor="let level of difficulties">
          <span class="stat-value">{{ levels[level].solved }}</span>
          <span class="stat-label">{{ difficultyLabel[level] }} — të zgjidhura</span>
          <span class="stat-label">
            Koha më e mirë: {{ levels[level].bestTimeMs === null ? '—' : formatTime(levels[level].bestTimeMs!) }}
          </span>
        </div>
      </div>

      <div class="stats-grid" *ngIf="selectedGame==='POKER' && poker as p">
        <div class="stat-card">
          <span class="stat-value">{{ p.handsPlayed }}</span>
          <span class="stat-label">Duar të luajtura</span>
        </div>
        <div class="stat-card highlight">
          <span class="stat-value">{{ p.handsWon }}</span>
          <span class="stat-label">Duar të fituara</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{{ p.biggestPot }}</span>
          <span class="stat-label">Pot-i më i madh i fituar</span>
        </div>
      </div>

      <div class="stats-grid" *ngIf="selectedGame==='MINESWEEPER' && minesweeper as levels">
        <div class="stat-card" *ngFor="let level of minesweeperLevels">
          <span class="stat-value">{{ levels[level].solved }}</span>
          <span class="stat-label">{{ minesweeperLabel[level] }} — të fituara</span>
          <span class="stat-label">
            Koha më e mirë: {{ levels[level].bestTimeMs === null ? '—' : formatTime(levels[level].bestTimeMs!) }}
          </span>
        </div>
      </div>

      <div class="stats-grid" *ngIf="selectedGame!=='SUDOKU' && stats as s">
        <div class="stat-card">
          <span class="stat-value">{{ s.gamesPlayed }}</span>
          <span class="stat-label">Ndeshje të luajtura</span>
        </div>
        <div class="stat-card highlight">
          <span class="stat-value">{{ s.wins }}</span>
          <span class="stat-label">Vend i 1-rë</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{{ s.second }}</span>
          <span class="stat-label">Vend i 2-të</span>
        </div>
        <div class="stat-card" *ngIf="selectedGame==='PESEKATESH' || selectedGame==='DERR'">
          <span class="stat-value">{{ s.third }}</span>
          <span class="stat-label">Vend i 3-të</span>
        </div>
        <div class="stat-card" *ngIf="selectedGame==='PESEKATESH' || selectedGame==='DERR'">
          <span class="stat-value">{{ s.fourth }}</span>
          <span class="stat-label">Vend i 4-t</span>
        </div>
      </div>
      <p class="hint" *ngIf="!loadError && !stats && !sudoku && !poker && !minesweeper">Duke ngarkuar...</p>
      <p class="hint error" *ngIf="loadError">{{ loadError }}</p>
    </div>
  `,
  styles: [`
    .stats-page {
      max-width: 640px;
      margin: 0 auto;
      text-align: center;
    }
    .eyebrow {
      font-size: 13px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--color-accent-deep);
      font-weight: var(--weight-semibold);
      margin: 0 0 8px;
    }
    h2 {
      font-family: var(--font-display);
      font-weight: var(--weight-semibold);
      font-size: 30px;
      color: var(--color-primary-deep);
      margin: 0 0 24px;
    }
    .game-filter {
      display: flex;
      justify-content: center;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 28px;
    }
    .game-filter button {
      font-family: var(--font-body);
      font-size: 13px;
      font-weight: var(--weight-semibold);
      padding: 9px 18px;
      border-radius: var(--radius-pill);
      border: 1.5px solid var(--color-border-strong);
      background: var(--color-surface);
      color: var(--color-text);
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .game-filter button.active {
      background: var(--color-primary);
      color: var(--color-text-on-primary);
      border-color: var(--color-primary);
    }
    .stats-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      justify-content: center;
    }
    .stat-card {
      background: var(--color-surface);
      border: 1.5px solid var(--color-border-strong);
      border-radius: var(--radius-lg);
      padding: 20px 26px;
      min-width: 120px;
      box-shadow: var(--shadow-soft);
    }
    .stat-card.highlight { border-color: var(--color-accent); }
    .stat-value {
      display: block;
      font-family: var(--font-display);
      font-weight: var(--weight-semibold);
      font-size: 34px;
      color: var(--color-primary-deep);
    }
    .stat-card.highlight .stat-value { color: var(--color-accent-deep); }
    .stat-label {
      display: block;
      font-size: 12px;
      color: var(--color-text-muted);
      margin-top: 4px;
    }
    .hint { font-size: 13px; color: var(--color-text-muted); }
    .hint.error { color: var(--color-accent-deep); font-weight: var(--weight-semibold); }
  `],
})
export class StatsPageComponent implements OnInit {

  games: GameFilterOption[] = [
    { key: 'PESEKATESH', label: 'Pesëkatësh' },
    { key: 'PESEQINDSH', label: 'Peseqindsh' },
    { key: 'DERR', label: 'Derri në Dorë' },
    { key: 'SUDOKU', label: 'Sudoku' },
    { key: 'POKER', label: 'Poker' },
    { key: 'MINESWEEPER', label: 'Minesweeper' },
  ];

  selectedGame: GameTypeKey = 'PESEKATESH';
  stats: GameStats | null = null;
  loadError: string | null = null;
  sudoku: SudokuStats | null = null;
  poker: PokerStats | null = null;
  minesweeper: MinesweeperStats | null = null;
  readonly minesweeperLevels = RANKED_LEVELS;
  readonly minesweeperLabel = LEVEL_LABEL;
  readonly difficulties = DIFFICULTIES;
  readonly difficultyLabel = DIFFICULTY_LABEL;
  readonly formatTime = formatTime;

  constructor(private auth: AuthService, private cdr: ChangeDetectorRef,
              private sudokuResults: SudokuResultsService,
              private pokerResults: PokerResultsService,
              private minesweeperResults: MinesweeperResultsService) {}

  ngOnInit(): void {
    this.loadStats();
  }

  selectGame(game: GameTypeKey): void {
    if (this.selectedGame === game) return;
    this.selectedGame = game;
    this.loadStats();
  }

  private async loadStats(): Promise<void> {
    const game = this.selectedGame;
    this.stats = null;
    this.sudoku = null;
    this.poker = null;
    this.minesweeper = null;
    this.loadError = null;
    try {
      if (game === 'SUDOKU') {
        const sudoku = await this.sudokuResults.getStats();
        if (this.selectedGame === game) this.sudoku = sudoku;
      } else if (game === 'POKER') {
        const poker = await this.pokerResults.getStats();
        if (this.selectedGame === game) this.poker = poker;
      } else if (game === 'MINESWEEPER') {
        const minesweeper = await this.minesweeperResults.getStats();
        if (this.selectedGame === game) this.minesweeper = minesweeper;
      } else {
        const stats = await this.auth.getStats(game);
        // përdoruesi mund të ketë ndërruar tab ndërkohë
        if (this.selectedGame === game) this.stats = stats;
      }
    } catch (err: any) {
      // Sesioni mund të ketë skaduar (p.sh. pas rindezjes së backend-it) — auth.interceptor.ts
      // e nxjerr automatikisht nga llogaria në atë rast; këtu vetëm shfaqim mesazh në vend
      // të "Duke ngarkuar..." të pafund.
      this.loadError = err?.status === 401
        ? 'Sesioni yt ka skaduar — hyr sërish në llogari.'
        : 'S\'u arritën të ngarkoheshin statistikat. Provo sërish.';
    }
    this.cdr.markForCheck();
  }
}
