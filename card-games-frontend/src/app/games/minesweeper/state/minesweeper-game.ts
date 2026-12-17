/** Një lojë Minesweeper: tabela, niveli dhe koha, me veprimet si funksione të pastra. */
import { randomSeed } from '../../sudoku/engine/rng';
import {
  Board,
  BoardStatus,
  arm,
  blankBoard,
  cellAt,
  chord,
  minesLeft,
  reveal,
  statusOf,
  toggleFlag,
} from '../engine/board';
import { BoardSize, Level } from '../engine/levels';

export interface MinesweeperGame {
  /** Dallon lojën: bëhet id-ja e rezultatit që shkon te serveri */
  id: string;
  level: Level;
  board: Board;
  elapsedMs: number;
}

export function newGame(
  level: Level,
  size: BoardSize,
  seed: number = randomSeed(),
): MinesweeperGame {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    level,
    board: blankBoard(size.rows, size.cols, size.mines, seed),
    elapsedMs: 0,
  };
}

export const gameStatus = (game: MinesweeperGame): BoardStatus => statusOf(game.board);

export const sizeOf = ({ board }: MinesweeperGame): BoardSize => ({
  rows: board.rows,
  cols: board.cols,
  mines: board.mines,
});

export const minesRemaining = (game: MinesweeperGame): number => minesLeft(game.board);

const finished = (game: MinesweeperGame): boolean => {
  const status = gameStatus(game);
  return status === 'won' || status === 'lost';
};

/**
 * Klik i majtë ose tap: hap qelizën; mbi një numër të hapur bën chording.
 * Klikimi i parë vendos minat, duke e lënë atë dhe 8 fqinjët e tij pa mina.
 */
export function openCell(game: MinesweeperGame, r: number, c: number): MinesweeperGame {
  const { board } = game;
  const i = cellAt(board, r, c);
  if (finished(game) || i < 0) return game;

  let next: Board;
  if (!board.armed) {
    if (board.cells[i] === 'flag') return game;
    next = reveal(arm(board, { r, c }), r, c);
  } else if (board.cells[i] === 'open') {
    next = chord(board, r, c);
  } else {
    next = reveal(board, r, c);
  }
  return next === board ? game : { ...game, board: next };
}

/** Klik i djathtë ose shtypje e gjatë: flamur (dhe pikëpyetje, kur është e aktivizuar) */
export function flagCell(
  game: MinesweeperGame,
  r: number,
  c: number,
  withQuestion: boolean,
): MinesweeperGame {
  const board = toggleFlag(game.board, r, c, withQuestion);
  return board === game.board ? game : { ...game, board };
}
