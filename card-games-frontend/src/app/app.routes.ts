import { Routes } from '@angular/router';
import { GameSelectorComponent } from './game-selector/game-selector.component';
import { authGuard } from './auth/auth.guard';

// Shto këtu route-n e çdo loje të re që krijon në vazhdim (me authGuard, si te lojërat ekzistuese).
// loadComponent (jo import statik) -> kodi i çdo loje shkarkohet vetëm kur hyn në të, jo që në ngarkimin fillestar.
export const routes: Routes = [
  { path: '', component: GameSelectorComponent },
  {
    path: 'pesekatesh',
    loadComponent: () => import('./games/pesekatesh/components/game-board/game-board.component')
      .then((m) => m.GameBoardComponent),
    canActivate: [authGuard],
    data: { guestInvite: true },
  },
  {
    path: 'peseqindsh',
    loadComponent: () => import('./games/peseqindsh/components/peseqindsh-board/peseqindsh-board.component')
      .then((m) => m.PeseqindshBoardComponent),
    canActivate: [authGuard],
    data: { guestInvite: true },
  },
  {
    path: 'derr',
    loadComponent: () => import('./games/derr/components/derr-board/derr-board.component')
      .then((m) => m.DerrBoardComponent),
    canActivate: [authGuard],
    data: { guestInvite: true },
  },
  {
    path: 'sudoku',
    loadComponent: () => import('./games/sudoku/components/sudoku-board/sudoku-board.component')
      .then((m) => m.SudokuBoardComponent),
    canActivate: [authGuard],
  },
  {
    path: 'poker',
    loadComponent: () => import('./games/poker/components/poker-home/poker-home.component')
      .then((m) => m.PokerHomeComponent),
    canActivate: [authGuard],
    // linku i ftesës (/poker?room=KODI) lejon mysafirët të hyjnë në një tavolinë online
    data: { guestInvite: true },
  },
  {
    path: 'minesweeper',
    loadComponent: () => import('./games/minesweeper/components/minesweeper-board/minesweeper-board.component')
      .then((m) => m.MinesweeperBoardComponent),
    canActivate: [authGuard],
  },
];
