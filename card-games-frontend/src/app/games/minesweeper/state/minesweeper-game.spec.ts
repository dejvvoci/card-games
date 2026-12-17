import { boardWithMines, countFlags, indexOf, neighborsOf } from '../engine/board';
import { LEVEL_SIZE } from '../engine/levels';
import {
  MinesweeperGame,
  flagCell,
  gameStatus,
  minesRemaining,
  newGame,
  openCell,
  sizeOf,
} from './minesweeper-game';

/** Lojë me mina në vendet e dhëna, pa pritur klikimin e parë */
function gameWith(rows: number, cols: number, mines: number[]): MinesweeperGame {
  return {
    ...newGame('custom', { rows: 9, cols: 9, mines: 10 }),
    board: boardWithMines(rows, cols, mines),
  };
}

describe('minesweeper game', () => {
  it('starts on a blank board of the chosen level', () => {
    const game = newGame('expert', LEVEL_SIZE.expert, 7);
    expect(game.level).toBe('expert');
    expect(sizeOf(game)).toEqual({ rows: 16, cols: 30, mines: 99 });
    expect(game.board.armed).toBe(false);
    expect(game.board.mine.some(Boolean)).toBe(false);
    expect(game.elapsedMs).toBe(0);
    expect(gameStatus(game)).toBe('ready');
    expect(newGame('expert', LEVEL_SIZE.expert, 7).id).not.toBe(game.id);
  });

  it('places the mines on the first click, keeping it and its neighbours free', () => {
    for (let seed = 0; seed < 200; seed++) {
      const first = { r: seed % 9, c: (seed * 4) % 9 };
      const game = openCell(newGame('beginner', LEVEL_SIZE.beginner, seed), first.r, first.c);
      const i = indexOf(game.board, first.r, first.c);
      expect(game.board.armed).toBe(true);
      expect(game.board.mine.filter(Boolean)).toHaveLength(10);
      expect([i, ...neighborsOf(game.board, i)].some((n) => game.board.mine[n])).toBe(false);
      expect(game.board.cells[i]).toBe('open');
      expect(gameStatus(game)).not.toBe('lost');
    }
  });

  it('allows flags before the first click without starting the game', () => {
    let game = newGame('beginner', LEVEL_SIZE.beginner, 3);
    game = flagCell(game, 0, 0, false);
    expect(gameStatus(game)).toBe('ready');
    expect(minesRemaining(game)).toBe(9);

    expect(openCell(game, 0, 0)).toBe(game);
    const started = openCell(game, 8, 8);
    expect(started.board.cells[0]).toBe('flag');
    expect(gameStatus(started)).not.toBe('ready');
  });

  it('chords when an open number is pressed', () => {
    let game = gameWith(3, 4, [0]);
    game = openCell(game, 1, 1);
    expect(openCell(game, 1, 1)).toBe(game);

    game = flagCell(game, 0, 0, false);
    const chorded = openCell(game, 1, 1);
    expect(chorded.board.cells[indexOf(game.board, 0, 1)]).toBe('open');
    expect(chorded.board.cells[indexOf(game.board, 1, 0)]).toBe('open');
  });

  it('is lost on a mine and then ignores every action', () => {
    const game = openCell(gameWith(3, 4, [0]), 0, 0);
    expect(gameStatus(game)).toBe('lost');
    expect(openCell(game, 2, 3)).toBe(game);
    expect(flagCell(game, 2, 3, false)).toBe(game);
  });

  it('is won when every safe cell is open, and the counter shows zero', () => {
    let game = gameWith(2, 3, [0]);
    for (const [r, c] of [
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
    ])
      game = openCell(game, r, c);
    expect(gameStatus(game)).toBe('won');
    expect(countFlags(game.board)).toBe(1);
    expect(minesRemaining(game)).toBe(0);
    expect(openCell(game, 0, 0)).toBe(game);
  });

  it('ignores clicks outside the board', () => {
    const game = newGame('beginner', LEVEL_SIZE.beginner, 1);
    expect(openCell(game, -1, 0)).toBe(game);
    expect(openCell(game, 0, 9)).toBe(game);
    expect(flagCell(game, 9, 0, false)).toBe(game);
  });
});
