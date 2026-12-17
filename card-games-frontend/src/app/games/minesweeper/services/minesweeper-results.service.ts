import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../auth/auth.service';
import { RankedLevel } from '../engine/levels';

export interface MinesweeperResult {
  clientId: string;
  level: RankedLevel;
  timeMs: number;
}

export interface MinesweeperLevelStats {
  solved: number;
  /** Koha më e mirë; null nëse s'ka asnjë fitore */
  bestTimeMs: number | null;
}

export type MinesweeperStats = Record<RankedLevel, MinesweeperLevelStats>;

const pendingKey = (user: string) => `card-games-minesweeper-pending:${user}`;

@Injectable({ providedIn: 'root' })
export class MinesweeperResultsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private inFlight: Promise<boolean> | null = null;

  /** Rezultati ruhet së pari lokalisht, që të mos humbasë nëse serveri s'përgjigjet ose sesioni ka skaduar */
  submit(user: string, result: MinesweeperResult): Promise<boolean> {
    this.writePending(user, [...this.readPending(user), result]);
    return this.flush(user);
  }

  /** Dërgon rezultatet në pritje; kthen true kur s'ka mbetur asnjë */
  flush(user: string): Promise<boolean> {
    this.inFlight ??= this.send(user).finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  getStats(): Promise<MinesweeperStats> {
    return firstValueFrom(
      this.http.get<MinesweeperStats>(
        `${environment.apiBaseUrl}/minesweeper/stats`,
        this.options(),
      ),
    );
  }

  private async send(user: string): Promise<boolean> {
    let next: MinesweeperResult | undefined;
    while ((next = this.readPending(user)[0])) {
      if (!this.auth.isLoggedIn()) return false;
      try {
        await firstValueFrom(
          this.http.post(`${environment.apiBaseUrl}/minesweeper/results`, next, this.options()),
        );
      } catch (err) {
        // rezultatin që serveri e refuzon si të pavlefshëm s'ka kuptim ta mbajmë në radhë
        if (!(err instanceof HttpErrorResponse) || err.status !== 400) return false;
      }
      const sent = next.clientId;
      this.writePending(
        user,
        this.readPending(user).filter((r) => r.clientId !== sent),
      );
    }
    return true;
  }

  private options() {
    return { headers: { Authorization: `Bearer ${this.auth.getToken()}` } };
  }

  private readPending(user: string): MinesweeperResult[] {
    try {
      return JSON.parse(localStorage.getItem(pendingKey(user)) ?? '[]') as MinesweeperResult[];
    } catch {
      return [];
    }
  }

  private writePending(user: string, results: MinesweeperResult[]): void {
    localStorage.setItem(pendingKey(user), JSON.stringify(results));
  }
}
