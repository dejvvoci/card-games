import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../auth/auth.service';

export interface PokerHandResult {
  clientId: string;
  /** Çipat e fituara nga pot-et; 0 kur dora s'u fitua */
  potWon: number;
}

export interface PokerStats {
  handsPlayed: number;
  handsWon: number;
  biggestPot: number;
}

const pendingKey = (user: string) => `card-games-poker-pending:${user}`;

@Injectable({ providedIn: 'root' })
export class PokerResultsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private inFlight: Promise<boolean> | null = null;

  /** Dora ruhet së pari lokalisht, që të mos humbasë nëse serveri s'përgjigjet */
  submit(user: string, result: PokerHandResult): Promise<boolean> {
    this.writePending(user, [...this.readPending(user), result]);
    return this.flush(user);
  }

  /** Dërgon duart në pritje; kthen true kur s'ka mbetur asnjë */
  flush(user: string): Promise<boolean> {
    this.inFlight ??= this.send(user).finally(() => (this.inFlight = null));
    return this.inFlight;
  }

  getStats(): Promise<PokerStats> {
    return firstValueFrom(
      this.http.get<PokerStats>(`${environment.apiBaseUrl}/poker/stats`, this.options()),
    );
  }

  private async send(user: string): Promise<boolean> {
    let next: PokerHandResult | undefined;
    while ((next = this.readPending(user)[0])) {
      if (!this.auth.isLoggedIn()) return false;
      try {
        await firstValueFrom(
          this.http.post(`${environment.apiBaseUrl}/poker/results`, next, this.options()),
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

  private readPending(user: string): PokerHandResult[] {
    try {
      return JSON.parse(localStorage.getItem(pendingKey(user)) ?? '[]') as PokerHandResult[];
    } catch {
      return [];
    }
  }

  private writePending(user: string, results: PokerHandResult[]): void {
    localStorage.setItem(pendingKey(user), JSON.stringify(results));
  }
}
