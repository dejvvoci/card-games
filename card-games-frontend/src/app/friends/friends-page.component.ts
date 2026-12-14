import { Component, inject, signal } from '@angular/core';
import { FriendComparisonComponent } from './friend-comparison.component';
import { Comparison, FriendRef, FriendsService } from './friends.service';

@Component({
  selector: 'app-friends-page',
  standalone: true,
  imports: [FriendComparisonComponent],
  templateUrl: './friends-page.component.html',
  styleUrls: ['./friends-page.component.css'],
})
export class FriendsPageComponent {
  private readonly service = inject(FriendsService);

  readonly overview = this.service.overview;
  readonly username = signal('');
  readonly busy = signal(false);
  readonly notice = signal<{ text: string; error: boolean } | null>(null);
  readonly comparison = signal<Comparison | null>(null);
  /** Miku për të cilin pritet konfirmimi i heqjes */
  readonly removing = signal<number | null>(null);

  constructor() {
    void this.run(() => Promise.resolve());
  }

  send(event: Event): void {
    event.preventDefault();
    const username = this.username().trim();
    if (!username) return;
    void this.run(async () => {
      const { accepted } = await this.service.sendRequest(username);
      this.username.set('');
      return accepted ? `Tani je mik me ${username}!` : `Kërkesa iu dërgua ${username}.`;
    });
  }

  accept(request: FriendRef): void {
    void this.run(async () => {
      await this.service.accept(request.id);
      return `Tani je mik me ${request.username}!`;
    });
  }

  remove(ref: FriendRef): void {
    void this.run(async () => {
      await this.service.remove(ref.id);
      this.removing.set(null);
    });
  }

  compare(friend: FriendRef): void {
    void this.run(async () => this.comparison.set(await this.service.compare(friend.id)));
  }

  /** Kryen veprimin, rifreskon listat dhe shfaq mesazhin e suksesit ose të gabimit */
  private async run(action: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.notice.set(null);
    try {
      const text = await action();
      if (typeof text === 'string') this.notice.set({ text, error: false });
    } catch (err: any) {
      // gabimet e serverit vijnë si tekst; status 0 (pa rrjet) sjell një objekt
      const text = typeof err?.error === 'string' && err.error
        ? err.error
        : 'S\'u arrit lidhja me serverin. Provo sërish.';
      this.notice.set({ text, error: true });
    }
    try {
      await this.service.refresh();
    } catch {
      if (!this.notice()) this.notice.set({ text: 'S\'u ngarkua lista e miqve.', error: true });
    }
    this.busy.set(false);
  }
}
