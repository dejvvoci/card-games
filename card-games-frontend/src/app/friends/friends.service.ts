import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService, GameStats } from '../auth/auth.service';
import { MinesweeperStats } from '../games/minesweeper/services/minesweeper-results.service';
import { PokerStats } from '../games/poker/services/poker-results.service';
import { SudokuStats } from '../games/sudoku/services/sudoku-results.service';

export interface FriendRef {
  /** id e miqësisë (ose e kërkesës), jo e përdoruesit */
  id: number;
  username: string;
}

export interface FriendsOverview {
  friends: FriendRef[];
  incoming: FriendRef[];
  outgoing: FriendRef[];
}

export interface PlayerStats {
  games: Record<'PESEKATESH' | 'PESEQINDSH' | 'DERR', GameStats>;
  sudoku: SudokuStats;
  /** Mungon derisa backend-i i ri të jetë vendosur */
  poker?: PokerStats;
  minesweeper?: MinesweeperStats;
}

export interface Comparison {
  username: string;
  me: PlayerStats;
  friend: PlayerStats;
}

@Injectable({ providedIn: 'root' })
export class FriendsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly url = `${environment.apiBaseUrl}/friends`;

  readonly overview = signal<FriendsOverview | null>(null);
  /** Kërkesat që presin përgjigjen time (për numrin te skeda "Miqtë") */
  readonly incomingCount = computed(() => this.overview()?.incoming.length ?? 0);

  async refresh(): Promise<void> {
    const user = this.auth.username();
    const overview = await firstValueFrom(
      this.http.get<FriendsOverview>(this.url, this.options()),
    );
    // përdoruesi mund të ketë dalë ose ndërruar llogari ndërkohë
    if (this.auth.username() === user) this.overview.set(overview);
  }

  clear(): void {
    this.overview.set(null);
  }

  /** accepted = true kur tjetri ma kishte dërguar tashmë kërkesën, pra u bëmë miq menjëherë */
  sendRequest(username: string): Promise<{ accepted: boolean }> {
    return firstValueFrom(
      this.http.post<{ accepted: boolean }>(`${this.url}/requests`, { username }, this.options()),
    );
  }

  accept(id: number): Promise<unknown> {
    return firstValueFrom(this.http.post(`${this.url}/requests/${id}/accept`, {}, this.options()));
  }

  /** Refuzon, anulon ose heq mikun */
  remove(id: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`${this.url}/${id}`, this.options()));
  }

  compare(id: number): Promise<Comparison> {
    return firstValueFrom(this.http.get<Comparison>(`${this.url}/${id}/compare`, this.options()));
  }

  private options() {
    return { headers: { Authorization: `Bearer ${this.auth.getToken()}` } };
  }
}
