import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../auth/auth.service';
import { Difficulty } from '../engine/difficulty';

export interface SudokuResult {
  clientId: string;
  difficulty: Difficulty;
  timeMs: number;
  mistakes: number;
  hints: number;
}

export interface SudokuLevelStats {
  solved: number;
  /** Koha më e mirë pa asnjë hint; null nëse s'ka */
  bestTimeMs: number | null;
}

export type SudokuStats = Record<Difficulty, SudokuLevelStats>;

const pendingKey = (user: string) => `card-games-sudoku-pending:${user}`;

@Injectable({ providedIn: 'root' })
export class SudokuResultsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private sending = false;

  /** Rezultati ruhet së pari lokalisht, që të mos humbasë nëse serveri s'përgjigjet ose sesioni ka skaduar */
  async submit(user: string, result: SudokuResult): Promise<boolean> {
    this.writePending(user, [...this.readPending(user), result]);
    return this.flush(user);
  }

  /** Dërgon rezultatet në pritje; kthen true kur s'ka mbetur asnjë */
  async flush(user: string): Promise<boolean> {
    if (this.sending) return false;
    this.sending = true;
    try {
      for (const result of this.readPending(user)) {
        if (!this.auth.isLoggedIn()) return false;
        await firstValueFrom(
          this.http.post(`${environment.apiBaseUrl}/sudoku/results`, result, this.options()),
        );
        this.writePending(
          user,
          this.readPending(user).filter((r) => r.clientId !== result.clientId),
        );
      }
      return true;
    } catch {
      return false;
    } finally {
      this.sending = false;
    }
  }

  getStats(): Promise<SudokuStats> {
    return firstValueFrom(
      this.http.get<SudokuStats>(`${environment.apiBaseUrl}/sudoku/stats`, this.options()),
    );
  }

  private options() {
    return { headers: { Authorization: `Bearer ${this.auth.getToken()}` } };
  }

  private readPending(user: string): SudokuResult[] {
    try {
      return JSON.parse(localStorage.getItem(pendingKey(user)) ?? '[]') as SudokuResult[];
    } catch {
      return [];
    }
  }

  private writePending(user: string, results: SudokuResult[]): void {
    localStorage.setItem(pendingKey(user), JSON.stringify(results));
  }
}
