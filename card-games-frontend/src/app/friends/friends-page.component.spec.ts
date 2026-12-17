import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Comparison, FriendsOverview, PlayerStats } from './friends.service';
import { FriendsPageComponent } from './friends-page.component';

const stats = (
  wins: number,
  bestEasy: number | null,
  handsWon?: number,
  bestMines?: number | null,
): PlayerStats => {
  const games = { gamesPlayed: 4, wins, second: 0, third: 0, fourth: 0 };
  const level = { solved: 0, bestTimeMs: null };
  return {
    games: { PESEKATESH: games, PESEQINDSH: games, DERR: games },
    sudoku: { easy: { solved: 1, bestTimeMs: bestEasy }, medium: level, hard: level },
    // mungon kur backend-i është ende i vjetri
    poker: handsWon === undefined ? undefined : { handsPlayed: 10, handsWon, biggestPot: 300 },
    minesweeper:
      bestMines === undefined
        ? undefined
        : {
            beginner: { solved: 5, bestTimeMs: bestMines },
            intermediate: level,
            expert: level,
          },
  };
};

const lists: FriendsOverview = {
  friends: [{ id: 1, username: 'beni' }],
  incoming: [{ id: 2, username: 'cara' }],
  outgoing: [],
};

describe('FriendsPageComponent', () => {
  let http: HttpTestingController;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 't', username: 'ana' }));
    TestBed.configureTestingModule({
      imports: [FriendsPageComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function open() {
    const fixture = TestBed.createComponent(FriendsPageComponent);
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
    await settle();
    http.expectOne((r) => r.url.endsWith('/friends')).flush(lists);
    await settle();
    await fixture.whenStable();
    return { fixture, el, button };
  }

  it('shows the lists and compares stats with a friend', async () => {
    const { fixture, el, button } = await open();
    expect(el.textContent).toContain('cara');
    expect(el.textContent).toContain('beni');

    button('Krahaso').click();
    const comparison: Comparison = {
      username: 'beni',
      me: stats(1, 90_000, 6, 41_000),
      friend: stats(3, 120_000, 2, 52_000),
    };
    http.expectOne((r) => r.url.endsWith('/friends/1/compare')).flush(comparison);
    await settle();
    http.expectOne((r) => r.url.endsWith('/friends')).flush(lists);
    await fixture.whenStable();

    const rows = [...el.querySelectorAll('tbody tr')];
    const cells = (label: string) =>
      [...rows.find((r) => r.querySelector('th')!.textContent === label)!.querySelectorAll('td')];
    expect(cells('Vend i 1-rë').map((c) => c.classList.contains('best'))).toEqual([false, true]);
    // koha më e shkurtër fiton
    expect(cells('Lehtë: koha më e mirë').map((c) => c.classList.contains('best'))).toEqual([true, false]);
    expect(cells('Duar të fituara').map((c) => c.classList.contains('best'))).toEqual([true, false]);
    // edhe te Minesweeper koha më e shkurtër fiton; pa kohë ("—") nuk fiton kurrë
    expect(cells('Fillestar: koha më e mirë').map((c) => c.textContent!.trim())).toEqual([
      '0:41★',
      '0:52',
    ]);
    expect(cells('Fillestar: koha më e mirë').map((c) => c.classList.contains('best'))).toEqual([
      true,
      false,
    ]);
    expect(cells('Ekspert: koha më e mirë').map((c) => c.textContent!.trim())).toEqual(['—', '—']);
  });

  it('still compares the other games when the server has no poker stats yet', async () => {
    const { fixture, el, button } = await open();
    button('Krahaso').click();
    http
      .expectOne((r) => r.url.endsWith('/friends/1/compare'))
      .flush({ username: 'beni', me: stats(1, null), friend: stats(3, null) });
    await settle();
    http.expectOne((r) => r.url.endsWith('/friends')).flush(lists);
    await fixture.whenStable();

    const titles = [...el.querySelectorAll('caption')].map((c) => c.textContent);
    expect(titles).toContain('Sudoku');
    expect(titles).not.toContain('Poker');
    expect(titles).not.toContain('Minesweeper');
  });

  it('shows the server message when a request fails', async () => {
    const { fixture, el, button } = await open();
    const input = el.querySelector('input')!;
    input.value = 'askush';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    button('Shto mik').click();
    http
      .expectOne((r) => r.url.endsWith('/friends/requests'))
      .flush('Ky përdorues nuk u gjet.', { status: 404, statusText: 'Not Found' });
    await settle();
    http.expectOne((r) => r.url.endsWith('/friends')).flush(lists);
    await settle();
    await fixture.whenStable();

    expect(el.querySelector('[role="status"]')?.textContent).toContain('nuk u gjet');
  });
});
