import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { routes } from '../app.routes';
import { authGuard } from './auth.guard';

const ROOM_GAMES = ['pesekatesh', 'peseqindsh', 'derr'];

describe('authGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
  });

  /** Ekzekuton guard-in me `data` e route-it real nga app.routes */
  const open = (path: string, query: Record<string, string> = {}) => {
    const route = {
      data: routes.find((r) => r.path === path)!.data ?? {},
      queryParamMap: convertToParamMap(query),
    } as unknown as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => authGuard(route, {} as RouterStateSnapshot));
  };

  it('lets a guest into a room game through an invite link', () => {
    for (const path of ROOM_GAMES) expect(open(path, { room: 'ABC' })).toBe(true);
  });

  it('requires an account without an invite link', () => {
    for (const path of ROOM_GAMES) expect(open(path)).toBeInstanceOf(UrlTree);
  });

  it('never lets a guest into Sudoku, even with ?room=', () => {
    expect(open('sudoku', { room: 'ABC' })).toBeInstanceOf(UrlTree);
    expect(open('sudoku')).toBeInstanceOf(UrlTree);
  });

  it('lets a logged-in user into every game', () => {
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 't', username: 'ana' }));
    for (const path of [...ROOM_GAMES, 'sudoku']) expect(open(path)).toBe(true);
  });
});
