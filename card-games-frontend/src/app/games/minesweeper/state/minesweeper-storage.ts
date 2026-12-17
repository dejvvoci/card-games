/**
 * Ruajtja lokale (localStorage, i njëjti mekanizëm dhe prefiks si te Sudoku), e ndarë sipas
 * përdoruesit që dy llogari në të njëjtën pajisje të mos ndajnë progresin.
 */
import { boardError } from '../engine/board';
import {
  BoardSize,
  DEFAULT_CUSTOM,
  LEVELS,
  LEVEL_SIZE,
  customError,
  isRanked,
} from '../engine/levels';
import { MinesweeperGame } from './minesweeper-game';

const gameKey = (user: string) => `card-games-session:minesweeper:${user}`;
const QUESTION_KEY = 'card-games-settings:minesweeper-question';
const ZOOM_KEY = 'card-games-settings:minesweeper-zoom';
const CUSTOM_KEY = 'card-games-settings:minesweeper-custom';

/** Sa herë zmadhohen qelizat mbi madhësinë bazë (që përshtatet me gjerësinë e ekranit) */
export const ZOOM_LEVELS = [1, 1.25, 1.5, 2] as const;
export const DEFAULT_ZOOM = ZOOM_LEVELS[0];

const STATES = ['closed', 'open', 'flag', 'question'];

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function saveGame(user: string, game: MinesweeperGame): void {
  localStorage.setItem(gameKey(user), JSON.stringify(game));
}

/** null kur s'ka lojë të ruajtur ose të dhënat s'janë ato që presim */
export function loadGame(user: string): MinesweeperGame | null {
  const game = read(gameKey(user)) as MinesweeperGame | null;
  return game && isUsable(game) ? game : null;
}

function isUsable({ id, level, board, elapsedMs }: MinesweeperGame): boolean {
  if (typeof id !== 'string' || !LEVELS.includes(level) || !Number.isFinite(elapsedMs))
    return false;
  if (!board || boardError(board.rows, board.cols, board.mines) !== null) return false;
  // niveli i vendosur duhet të ketë përmasat e veta; përndryshe kohët më të mira s'do të ishin të drejta
  const size: BoardSize = { rows: board.rows, cols: board.cols, mines: board.mines };
  const expected = isRanked(level) ? LEVEL_SIZE[level] : null;
  if (expected ? JSON.stringify(expected) !== JSON.stringify(size) : customError(size) !== null) {
    return false;
  }
  const cells = board.rows * board.cols;
  const sameLength = [board.cells, board.mine, board.adjacent].every(
    (list) => Array.isArray(list) && list.length === cells,
  );
  return (
    sameLength &&
    board.cells.every((state) => STATES.includes(state)) &&
    (board.exploded === null || Number.isInteger(board.exploded)) &&
    (!board.armed || board.mine.filter(Boolean).length === board.mines)
  );
}

export const loadQuestionMarks = (): boolean => read(QUESTION_KEY) === true;
export const saveQuestionMarks = (on: boolean): void =>
  localStorage.setItem(QUESTION_KEY, JSON.stringify(on));

export function loadZoom(): number {
  const zoom = read(ZOOM_KEY);
  return ZOOM_LEVELS.find((z) => z === zoom) ?? DEFAULT_ZOOM;
}
export const saveZoom = (zoom: number): void =>
  localStorage.setItem(ZOOM_KEY, JSON.stringify(zoom));

export function loadCustom(): BoardSize {
  const size = read(CUSTOM_KEY) as BoardSize | null;
  return size && customError(size) === null ? size : { ...DEFAULT_CUSTOM };
}
export const saveCustom = (size: BoardSize): void =>
  localStorage.setItem(CUSTOM_KEY, JSON.stringify(size));
