/**
 * Ruajtja lokale (localStorage, i njëjti mekanizëm dhe prefiks si te game-session-store),
 * e ndarë sipas përdoruesit që dy llogari në të njëjtën pajisje të mos ndajnë progresin.
 */
import { CELLS } from '../engine/board';
import { SudokuGame } from './sudoku-game';

const gameKey = (user: string) => `card-games-session:sudoku:${user}`;
const CONFLICTS_KEY = 'card-games-settings:sudoku-conflicts';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function saveGame(user: string, game: SudokuGame): void {
  localStorage.setItem(gameKey(user), JSON.stringify(game));
}

export function loadGame(user: string): SudokuGame | null {
  const game = read(gameKey(user)) as SudokuGame | null;
  const lists = [game?.puzzle, game?.solution, game?.values, game?.notes];
  return game && lists.every((list) => Array.isArray(list) && list.length === CELLS) ? game : null;
}

export const loadShowConflicts = (): boolean => read(CONFLICTS_KEY) !== false;

export const saveShowConflicts = (show: boolean): void =>
  localStorage.setItem(CONFLICTS_KEY, JSON.stringify(show));
